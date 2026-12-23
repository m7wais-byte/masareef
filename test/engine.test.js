const test = require('node:test'), assert = require('node:assert/strict');
const E = require('../src/engine.js');
const NOW = 2027 * 12; // January 2027
const item = o => ({ id: 'x' + Math.random().toString(36).slice(2), type: 'commitment', name: 'n', category: '',
  amount: 100000, freq: 'monthly', start: NOW, end: null, spread: false, saveFrom: NOW, overrides: {}, ...o });
const state = (items, set = {}, spends = []) => {
  const s = E.newState(NOW); s.items = items; Object.assign(s.settings, set); s.spends = spends; return s;
};
const salary = item({ type: 'income', amount: 1000000 });

test('income always equals commitments + reserve + saving + personal', () => {
  const s = state([salary, item({ amount: 333333 }), item({ freq: 'yearly', amount: 200001, start: NOW + 4, spread: true })],
    { saveValue: 20 });
  for (const p of E.forecast(s, NOW, 40)) assert.equal(p.income, p.fixed + p.setAside + p.saving + p.personal);
});
test('three-year commitment stops after 36 payments', () => {
  const s = state([salary, item({ end: NOW + 35 })]);
  assert.equal(E.plan(s, NOW + 35).fixed, 100000);
  assert.equal(E.plan(s, NOW + 36).fixed, 0);
  assert.equal(E.events(s, NOW).find(e => e.kind === 'end').at, NOW + 35);
});
test('insurance due next month is split over two months, then over twelve', () => {
  const it = item({ freq: 'yearly', amount: 120000, start: NOW + 1, spread: true });
  const s = state([salary, it]);
  assert.equal(E.plan(s, NOW).setAside, 60000);
  assert.equal(E.plan(s, NOW + 1).setAside, 60000);
  assert.equal(E.plan(s, NOW + 2).setAside, 10000);
  assert.equal(E.plan(s, NOW + 13).payments.length, 1);
});
test('reserve sums exactly to the payment, including odd amounts', () => {
  for (const freq of ['quarterly', 'semiannual', 'yearly']) {
    const n = E.STEP[freq], it = item({ freq, amount: 100001, start: NOW + 2, spread: true });
    let sum = 0;
    for (let m = NOW; m <= NOW + 2; m++) sum += E.reserve(it, m).add;
    assert.equal(sum, 100001);
    sum = 0;
    for (let m = NOW + 3; m <= NOW + 2 + n; m++) sum += E.reserve(it, m).add;
    assert.equal(sum, 100001);
  }
});
test('reserve stops once no further payment remains', () => {
  const it = item({ freq: 'yearly', start: NOW + 1, end: NOW + 6, spread: true });
  assert.equal(E.reserve(it, NOW + 2).add, 0);
  assert.equal(E.reserve(item({ freq: 'once', start: NOW + 1, spread: true }), NOW + 2).add, 0);
});
test('unspread payment hits its own month in full', () => {
  const s = state([salary, item({ freq: 'yearly', start: NOW + 1, amount: 300000 })]);
  assert.equal(E.plan(s, NOW).available, 1000000);
  assert.equal(E.plan(s, NOW + 1).available, 700000);
});
test('saving is capped by what is available; shortfall draws savings', () => {
  const a = E.plan(state([salary, item({ amount: 900000 })], { saveValue: 20 }), NOW);
  assert.deepEqual([a.target, a.saving, a.personal], [200000, 100000, 0]);
  const b = E.plan(state([salary, item({ amount: 1100000 })]), NOW);
  assert.deepEqual([b.saving, b.personal], [-100000, 0]);
});
test('overspending reduces savings; unspent budget is not counted as saved', () => {
  const mk = amount => E.plan(state([salary], { saveMode: 'fixed', saveValue: 400000 },
    [{ id: 'a', date: '2027-01-31', amount, category: '', note: '' }]), NOW);
  assert.equal(mk(700000).netSaving, 300000);
  assert.equal(mk(100000).netSaving, 400000);
});
test('forecast total carries opening balance and earlier months', () => {
  const s = state([salary], { saveMode: 'fixed', saveValue: 100000, opening: 50000 });
  assert.equal(E.forecast(s, NOW + 2, 1)[0].total, 350000);
});
test('raise applies from its month without changing history', () => {
  const s = state([salary]);
  s.items = E.splitItem(s.items, salary.id, { ...salary, amount: 1200000 }, NOW + 3, 'new');
  assert.equal(E.plan(s, NOW + 2).income, 1000000);
  assert.equal(E.plan(s, NOW + 3).income, 1200000);
});
test('amount change from a future month keeps earlier months, end date and paid ticks', () => {
  const c = item({ end: NOW + 35 }), s = state([salary, c]);
  s.paid = { [NOW]: [c.id], [NOW + 3]: [c.id] };
  const t = E.changeAmount(s, c.id, 80000, NOW + 3, 'new');
  assert.deepEqual([NOW + 2, NOW + 3, NOW + 35, NOW + 36].map(m => E.plan(t, m).fixed), [100000, 80000, 80000, 0]);
  assert.deepEqual(t.paid, { [NOW]: [c.id], [NOW + 3]: ['new'] });
  assert.equal(E.changeAmount(s, c.id, 80000, NOW, 'new').items.length, 2);
});
const circle = o => item({ type: 'jamiya', amount: 50000, end: NOW + 11, shares: 1, payouts: [NOW + 9], payoutTo: 'savings', ...o });
test('savings circle: instalments every month, payout once into savings', () => {
  const s = state([salary, circle({})], { saveMode: 'fixed', saveValue: 100000 });
  const f = E.forecast(s, NOW, 13);
  assert.deepEqual(f.map(p => p.fixed), [...Array(12).fill(50000), 0]);
  assert.equal(f[8].total, 900000);
  assert.equal(f[9].total, 1000000 + 600000);
  assert.equal(f[9].personal, f[8].personal);
  assert.equal(E.forecast(s, NOW + 12, 1)[0].total, f[12].total);
});
test('savings circle paid to budget raises that month only and not the savings percentage', () => {
  const s = state([salary, circle({ payoutTo: 'budget' })], { saveValue: 20 });
  const p = E.plan(s, NOW + 9);
  assert.deepEqual([p.income, p.saving, p.personal, p.toSavings], [1600000, 200000, 1350000, 0]);
  assert.equal(E.plan(s, NOW + 10).income, 1000000);
});
test('circle already paid out before the plan started only owes instalments', () => {
  const s = state([salary, circle({ start: NOW - 6, end: NOW + 5, payouts: [NOW - 2] })]);
  assert.equal(E.forecast(s, NOW, 12).at(-1).total, 0);
  assert.ok(!E.events(s, NOW).some(e => e.kind === 'get'));
});
test('one-month amount affects that month only, and zero keeps the payment editable', () => {
  const c = item({ end: NOW + 2 }), s = E.setMonthAmount(state([salary, c]), c.id, 130000, NOW + 1);
  assert.deepEqual([0, 1, 2].map(i => E.plan(s, NOW + i).fixed), [100000, 130000, 100000]);
  assert.equal(E.plan(E.setMonthAmount(s, c.id, 0, NOW), NOW).payments.length, 1);
  assert.equal(E.plan(E.changeAmount(s, c.id, 90000, NOW + 1, 'n'), NOW + 1).fixed, 90000);
});
test('clean accepts a circle and older saved data, rejects a payout outside the circle', () => {
  const s = state([circle({})]);
  assert.deepEqual(E.clean(JSON.parse(JSON.stringify(s))), s);
  assert.throws(() => E.clean({ ...s, items: [circle({ payouts: [NOW + 12] })] }));
  const { overrides, ...old } = salary;
  assert.deepEqual(E.clean({ ...s, items: [old] }).items[0].overrides, {});
});
test('three shares pay out in three different months, adding up to everything paid in', () => {
  const c = circle({ amount: 150000, shares: 3, payouts: [NOW + 2, NOW + 6, NOW + 11] }), s = state([salary, c]);
  const f = E.forecast(s, NOW, 12);
  assert.deepEqual(f.map(p => p.toSavings), [0, 0, 600000, 0, 0, 0, 600000, 0, 0, 0, 0, 600000]);
  assert.equal(f.reduce((a, p) => a + p.fixed, 0), 1800000);
  assert.deepEqual(E.events(s, NOW).filter(e => e.kind === 'get').map(e => e.at), [NOW + 2, NOW + 6, NOW + 11]);
  assert.equal(E.plan(state([circle({ amount: 150000, shares: 3, payouts: [NOW, NOW, NOW + 1] })]), NOW).toSavings, 1200000);
});
test('older single-month circles are converted; share count must match', () => {
  const { payouts, ...old } = circle({ amount: 150000, shares: 3 });
  assert.deepEqual(E.clean({ ...state([]), items: [{ ...old, payout: NOW + 9 }] }).items[0].payouts, [NOW + 9, NOW + 9, NOW + 9]);
  assert.throws(() => E.clean({ ...state([]), items: [circle({ shares: 2 })] }));
});
test('a raise is not listed as an ending, and events show the reserve', () => {
  const c = item({ name: 'rent' }), s = E.changeAmount(state([salary, c]), c.id, 120000, NOW + 3, 'n');
  assert.deepEqual(E.events(s, NOW), []);
  const [e] = E.events(state([item({ freq: 'yearly', amount: 120000, start: NOW + 1, spread: true })]), NOW);
  assert.deepEqual([e.kind, e.at, e.add, e.held], ['pay', NOW + 1, 60000, 60000]);
});
test('weekly expense counts the weekdays of each month', () => {
  // January 2027 starts on a Friday: five Fridays, four Thursdays. February has four of each.
  assert.deepEqual([E.weeksIn(5, NOW), E.weeksIn(4, NOW), E.weeksIn(5, NOW + 1)], [5, 4, 4]);
  for (let m = NOW; m < NOW + 60; m++) assert.equal([0, 1, 2, 3, 4, 5, 6].reduce((a, d) => a + E.weeksIn(d, m), 0), E.daysIn(m));
  const c = item({ freq: 'weekly', weekday: 5, amount: 15000 }), s = state([salary, c]);
  assert.deepEqual([E.plan(s, NOW).fixed, E.plan(s, NOW + 1).fixed, E.plan(s, NOW).setAside], [75000, 60000, 0]);
  assert.equal(E.plan(E.setMonthAmount(s, c.id, 50000, NOW), NOW).fixed, 50000);
  assert.deepEqual(E.clean(JSON.parse(JSON.stringify(s))), s);
  assert.throws(() => E.clean({ ...s, items: [{ ...c, weekday: 7 }] }));
});
const sp = (date, amount) => ({ id: 'a' + date + amount, date, amount, category: '', note: '' });
test('unspent daily limit rolls into the next day, overspending is taken from it', () => {
  // 310 over 31 days = 10 a day
  const mk = (...l) => state([item({ type: 'income', amount: 310000 })], { payDay: 1, dailyFrom: '2027-01-01' }, l), at = (s, d) => E.daily(s, d);
  const a = at(mk(sp('2027-01-01', 4000)), '2027-01-01'); assert.deepEqual([a.base, a.limit, a.left], [10000, 10000, 6000]);
  const b = at(mk(sp('2027-01-01', 4000)), '2027-01-02'); assert.deepEqual([b.limit, b.carried], [16000, 6000]);
  const c = at(mk(sp('2027-01-01', 13000)), '2027-01-02'); assert.deepEqual([c.limit, c.carried], [7000, -3000]);
  const z = at(mk(sp('2027-01-01', 13000)), '2027-01-31'); assert.deepEqual([z.limit, z.remaining, z.daysLeft], [297000, 297000, 1]);
});
test('starting mid-month splits what is left over the days left', () => {
  const s = state([item({ type: 'income', amount: 310000 })], { payDay: 1, dailyFrom: '2027-01-22' }, [sp('2027-01-05', 210000)]);
  const d = E.daily(s, '2027-01-22'); assert.deepEqual([d.base, d.limit, d.daysLeft], [10000, 10000, 10]);
  assert.equal(E.daily(s, '2027-01-24').limit, 30000);
});
test('payday sets the budget month; before the first payday nothing is charged', () => {
  const s = state([salary], { payDay: 25, dailyFrom: '2027-01-23' }, [sp('2027-01-23', 5000), sp('2027-02-24', 7000)]);
  const w = E.daily(s, '2027-01-23'); assert.deepEqual([w.waiting, w.start, w.base], [2, '2027-01-25', Math.floor(1000000 / 31)]);
  assert.equal(E.plan(s, NOW).spent, 7000);
  const d = E.daily(s, '2027-01-25'); assert.deepEqual([d.waiting, d.next, d.daysLeft], [0, '2027-02-25', 31]);
  assert.deepEqual([E.cycleOf('2027-02-27', 31), E.cycleOf('2027-02-28', 31), E.cycleOf('2027-03-30', 31)], [NOW, NOW + 1, NOW + 1]);
  // 25 Jan to 24 Feb 2027 holds five Mondays
  assert.deepEqual([1, 2, 3, 4, 5, 6, 0].map(x => E.weeksIn(x, NOW, 25)), [5, 5, 5, 4, 4, 4, 4]);
});
test('money parsing', () => {
  assert.equal(E.parseMoney('1,250.5'), 1250500);
  assert.equal(E.parseMoney('٨٣٫٣٣٣'), 83333);
  for (const x of ['', '-5', 'abc', '1.2.3', '.']) assert.equal(E.parseMoney(x), null);
});
test('clean round-trips valid data and rejects malformed data', () => {
  const s = state([salary], {}, [{ id: 'a', date: '2027-01-05', amount: 5, category: 'c', note: '' }]);
  assert.deepEqual(E.clean(JSON.parse(JSON.stringify(s))), s);
  assert.throws(() => E.clean({}));
  assert.throws(() => E.clean({ ...s, items: [{ ...salary, id: '"><img>' }] }));
  assert.throws(() => E.clean({ ...s, items: [{ ...salary, amount: 'x' }] }));
});
