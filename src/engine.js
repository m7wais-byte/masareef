// Budget engine. Pure functions, no DOM.
// Money is stored as integer baisa (1 OMR = 1000). Months are integers: year * 12 + (month - 1).
const Engine = (() => {
  const STEP = { weekly: 1, monthly: 1, quarterly: 3, semiannual: 6, yearly: 12 };
  const SPEND_CATS = ['مطاعم وقهوة', 'بقالة', 'وقود ومواصلات', 'تسوق', 'ترفيه', 'صحة', 'سفر', 'هدايا وعائلة', 'أخرى'];
  const MAX = 1e12;

  const monthOf = d => d.getFullYear() * 12 + d.getMonth();
  const monthOfISO = s => +s.slice(0, 4) * 12 + (+s.slice(5, 7) - 1);
  const daysIn = m => new Date(Math.floor(m / 12), (m % 12) + 1, 0).getDate();

  function parseMoney(text) {
    let s = String(text).trim()
      .replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660)
      .replace(/٫/g, '.').replace(/[٬,\s]/g, '');
    if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;
    const v = Math.round(parseFloat(s) * 1000);
    return v <= MAX ? v : null;
  }

  function newState(now) {
    return {
      version: 1, items: [], spends: [], paid: {}, lastBackup: null,
      settings: { saveMode: 'percent', saveValue: 0, opening: 0, planStart: now },
    };
  }

  // First occurrence at or after month m, or null.
  function nextDue(it, m) {
    let d;
    if (m <= it.start) d = it.start;
    else if (it.freq === 'once') return null;
    else { const s = STEP[it.freq]; d = it.start + Math.ceil((m - it.start) / s) * s; }
    return it.end != null && d > it.end ? null : d;
  }
  const everyMonth = it => STEP[it.freq] === 1;
  // How many times a weekday (0 = Sunday) falls in month m: 4 or 5.
  function weeksIn(weekday, m) {
    const first = 1 + (weekday - new Date(Math.floor(m / 12), m % 12, 1).getDay() + 7) % 7;
    return Math.floor((daysIn(m) - first) / 7) + 1;
  }
  const usual = (it, m) => (it.freq === 'weekly' ? it.amount * weeksIn(it.weekday, m) : it.amount);
  // `overrides` holds month totals that apply to a single month only.
  const amountDue = (it, m) => (nextDue(it, m) === m ? it.overrides?.[m] ?? usual(it, m) : 0);

  // Savings circle (jamiya): `amount` is the total monthly instalment for all shares.
  // Each share pays out once, in its own month: one entry per share in `payouts`.
  const sharePayout = it => it.amount / it.shares * (it.end - it.start + 1);
  const payoutIn = (it, m) => it.payouts.filter(x => x === m).length * sharePayout(it);
  const isSpread = it => it.type === 'commitment' && it.spread && !everyMonth(it);

  // Share of a non-monthly payment to put aside in month m, and the balance held at month end.
  function reserve(it, m) {
    const due = nextDue(it, m);
    if (due == null) return { add: 0, held: 0, due: null };
    const prev = it.freq !== 'once' && due > it.start ? due - STEP[it.freq] : null;
    const from = prev == null ? it.saveFrom : Math.max(it.saveFrom, prev + 1);
    if (from >= due) return { add: m === due ? it.amount : 0, held: 0, due };
    if (m < from) return { add: 0, held: 0, due };
    const n = due - from + 1, base = Math.floor(it.amount / n);
    return m === due
      ? { add: it.amount - base * (n - 1), held: 0, due }
      : { add: base, held: base * (m - from + 1), due };
  }

  function plan(state, m) {
    const { settings } = state;
    let income = 0, toBudget = 0, toSavings = 0, fixed = 0, setAside = 0, held = 0;
    const payments = [];
    for (const it of state.items) {
      const due = amountDue(it, m);
      if (it.type === 'income') { income += due; continue; }
      if (it.type === 'jamiya') {
        if (it.payoutTo === 'budget') toBudget += payoutIn(it, m); else toSavings += payoutIn(it, m);
      }
      if (nextDue(it, m) === m) payments.push({ item: it, amount: due, fromReserve: isSpread(it) });
      if (isSpread(it)) { const r = reserve(it, m); setAside += r.add; held += r.held; }
      else fixed += due;
    }
    // The savings percentage applies to regular income, not to a circle payout.
    const target = settings.saveMode === 'percent'
      ? Math.round(income * settings.saveValue / 100) : settings.saveValue;
    income += toBudget;
    const available = income - fixed - setAside;
    // A shortfall is drawn from savings, so saving can be negative.
    const saving = available < 0 ? available : Math.min(target, available);
    const personal = Math.max(0, available - saving);
    const spends = state.spends.filter(s => monthOfISO(s.date) === m);
    const spent = spends.reduce((a, s) => a + s.amount, 0);
    // Overspending eats into savings. Unspent budget is NOT assumed to be saved.
    const netSaving = saving - Math.max(0, spent - personal);
    return { m, income, toBudget, toSavings, fixed, setAside, held, available, target, saving, personal, spent,
      remaining: personal - spent, netSaving, payments, spends };
  }

  function forecast(state, from, count) {
    let total = state.settings.opening;
    for (let m = state.settings.planStart; m < from; m++) { const p = plan(state, m); total += p.netSaving + p.toSavings; }
    const out = [];
    for (let m = from; m < from + count; m++) {
      const p = plan(state, m);
      total += p.netSaving + p.toSavings;
      out.push({ ...p, total });
    }
    return out;
  }

  // What lies ahead after month `m`, in date order: payments, circle payouts and commitments that end.
  function events(state, m) {
    const out = [];
    for (const it of state.items) {
      if (it.type === 'income') continue;
      if (it.type === 'jamiya') {
        for (const at of new Set(it.payouts)) if (at > m) out.push({ kind: 'get', at, item: it, amount: payoutIn(it, at) });
      } else if (!everyMonth(it)) {
        const at = nextDue(it, m + 1);
        if (at == null) continue;
        const r = isSpread(it) ? reserve(it, m) : null, same = r && r.due === at;
        out.push({ kind: 'pay', at, item: it, amount: amountDue(it, at), add: same ? r.add : 0, held: same ? r.held : 0 });
        continue;
      }
      // An amount change splits an item in two; that is not an ending.
      const goesOn = state.items.some(o => o !== it && o.type === it.type && o.name === it.name && o.start === it.end + 1);
      if (it.end != null && it.end >= m && !goesOn) out.push({ kind: 'end', at: it.end, item: it, amount: it.amount });
    }
    return out.sort((a, b) => a.at - b.at);
  }

  // Applies an edit from month `now` on, leaving earlier months unchanged.
  function splitItem(items, id, next, now, newId) {
    return items.flatMap(it => it.id !== id ? [it]
      : [{ ...it, end: now - 1 }, { ...next, id: newId, start: now, overrides: {} }]);
  }

  // Replaces an item from month `from` on. Earlier months keep the old values and paid ticks follow.
  function changeFrom(state, id, next, from, newId) {
    const it = state.items.find(i => i.id === id);
    if (from <= it.start) return { ...state, items: state.items.map(i => (i.id === id ? { ...next, id, overrides: {} } : i)) };
    const paid = {};
    for (const [m, ids] of Object.entries(state.paid)) paid[m] = +m >= from ? ids.map(x => (x === id ? newId : x)) : ids;
    return { ...state, paid, items: splitItem(state.items, id, next, from, newId) };
  }
  const changeAmount = (state, id, amount, from, newId) =>
    changeFrom(state, id, { ...state.items.find(i => i.id === id), amount }, from, newId);

  function setMonthAmount(state, id, amount, m) {
    return { ...state, items: state.items.map(i => (i.id === id ? { ...i, overrides: { ...i.overrides, [m]: amount } } : i)) };
  }

  // Older data held a single payout month for all shares.
  function payoutList(i, int) {
    const list = Array.isArray(i.payouts) ? i.payouts : Array(i.shares).fill(i.payout);
    if (list.length !== i.shares) throw new Error('invalid');
    return list.map(m => int(m, i.start, i.end));
  }

  // Validates an imported or stored object. Returns a clean state or throws.
  function clean(raw) {
    const bad = () => { throw new Error('invalid'); };
    const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : bad());
    const month = v => int(v, 1990 * 12, 2200 * 12);
    const id = v => (typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : bad());
    const text = v => (typeof v === 'string' ? v.slice(0, 80) : bad());
    if (!raw || typeof raw !== 'object' || raw.version !== 1 || !raw.settings
      || !Array.isArray(raw.items) || !Array.isArray(raw.spends)) bad();
    const s = raw.settings;
    const saveMode = s.saveMode === 'fixed' ? 'fixed' : 'percent';
    if (typeof s.saveValue !== 'number' || !(s.saveValue >= 0) || s.saveValue > (saveMode === 'percent' ? 100 : MAX)) bad();
    const paid = {};
    for (const [k, v] of Object.entries(raw.paid || {})) {
      month(+k); if (!Array.isArray(v)) bad(); paid[+k] = v.map(id);
    }
    return {
      version: 1, paid,
      lastBackup: Number.isFinite(raw.lastBackup) ? raw.lastBackup : null,
      settings: { saveMode, saveValue: s.saveValue, opening: int(s.opening, 0, MAX), planStart: month(s.planStart) },
      items: raw.items.map(i => ({
        id: id(i.id), type: ['income', 'commitment', 'jamiya'].includes(i.type) ? i.type : bad(),
        name: text(i.name), category: text(i.category || ''), amount: int(i.amount, 1, MAX),
        freq: i.freq === 'once' || Object.hasOwn(STEP, i.freq) ? i.freq : bad(),
        start: month(i.start), end: i.end == null ? null : month(i.end),
        ...(i.freq === 'weekly' && { weekday: int(i.weekday, 0, 6) }),
        spread: !!i.spread, saveFrom: month(i.saveFrom),
        overrides: Object.fromEntries(Object.entries(i.overrides || {}).map(([k, v]) => [month(+k), int(v, 0, MAX)])),
        ...(i.type === 'jamiya' && {
          freq: i.freq === 'monthly' ? 'monthly' : bad(), end: int(i.end, i.start, i.start + 599),
          shares: int(i.shares, 1, 100), payouts: payoutList(i, int),
          payoutTo: i.payoutTo === 'budget' ? 'budget' : 'savings',
        }),
      })),
      spends: raw.spends.map(x => ({
        id: id(x.id), amount: int(x.amount, 1, MAX), category: text(x.category), note: text(x.note || ''),
        date: /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(x.date) ? x.date : bad(),
      })),
    };
  }

  return { STEP, SPEND_CATS, monthOf, monthOfISO, daysIn, parseMoney, newState, nextDue,
    amountDue, usual, weeksIn, everyMonth, isSpread, reserve, plan, forecast, events, splitItem, changeFrom, changeAmount, setMonthAmount,
    sharePayout, payoutIn, clean };
})();
if (typeof module !== 'undefined') module.exports = Engine;
