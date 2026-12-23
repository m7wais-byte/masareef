// Optional browser check: node test/ui.check.js [screenshot-dir] (needs Playwright).
const { chromium } = require('playwright'), assert = require('node:assert/strict'), path = require('path');
const out = process.argv[2];
(async () => {
  const b = await chromium.launch(), errors = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
  p.on('dialog', d => d.accept());
  await p.clock.setFixedTime(new Date(2027, 0, 10, 12));
  await p.goto('file://' + path.join(__dirname, '../index.html'));
  const shot = (n, q = p) => out && q.screenshot({ path: `${out}/${n}.png`, fullPage: true });
  const has = async t => assert.ok((await p.locator('main').innerText()).replace(/\s+/g, ' ').includes(t), 'missing: ' + t);
  await shot('0-welcome');
  await p.click('text=أضف الراتب'); await p.fill('[name=amount]', '٩٠٠'); await p.click('dialog >> text=احفظ');
  await p.click('[data-tab=items]'); await p.click('[data-act=add-commitment]');
  await p.click('dialog >> text=احفظ'); assert.ok(await p.locator('dialog .err').innerText());
  await p.fill('[name=name]', '<img src=x onerror=alert(1)>'); await p.fill('[name=amount]', '150');
  await p.selectOption('[name=until]', 'count'); await p.fill('[name=count]', '36'); await shot('1-dialog'); await p.click('dialog >> text=احفظ');
  await has('حتى ديسمبر 2029');
  await p.click('[data-act=add-commitment]'); await p.fill('[name=name]', 'تأمين'); await p.fill('[name=amount]', '120');
  await p.selectOption('[name=freq]', 'yearly'); await p.selectOption('[name=startM]', '1'); await p.click('dialog >> text=احفظ');
  await p.click('[data-tab=settings]'); await p.fill('[name=value]', '20'); await p.click('text=احفظ الهدف');
  // 900 - 150 - 60 = 690 available; 180 saving; 510 personal
  await p.click('[data-tab=home]'); await has('510'); await has('180');
  await p.click('[data-act=go-spend]'); await p.fill('#spend [name=amount]', '10.500'); await p.keyboard.press('Enter');
  await p.reload(); await has('499.500'); await has('22.704'); // 499.5 over 22 days
  await p.locator('[data-paid]').first().check(); await has('دفعت كل التزامات الشهر');
  await p.click('[data-act=next]'); await has('من المبلغ المجنّب');
  // raise in a later month keeps history
  await p.clock.setFixedTime(new Date(2027, 2, 5, 12)); await p.reload(); await p.click('[data-tab=items]');
  await p.locator('[data-edit]').first().click(); await p.fill('[name=amount]', '1000'); assert.ok(await p.locator('[data-split]').isVisible());
  await p.click('dialog >> text=احفظ'); await p.click('[data-tab=home]'); await has('مارس 2027'); await has('1,000');
  await p.click('[data-act=prev]'); await has('900');
  // change salary from settings, starting next month
  await p.click('[data-tab=settings]'); await p.click('text=احفظ المبالغ'); assert.ok(await p.locator('#amounts .err').innerText());
  await p.locator('#amounts input').first().fill('1100'); await p.selectOption('[name=fromM]', '3'); await p.click('text=احفظ المبالغ');
  await p.click('[data-tab=home]'); await p.click('[data-act=today]'); await has('1,000'); await p.click('[data-act=next]'); await has('أبريل 2027'); await has('1,100');
  // one-month amount, then a savings circle
  await p.click('[data-act=today]'); await p.locator('[data-pay]').first().click(); await p.fill('#pay [name=amount]', '170'); await p.click('dialog >> text=احفظ'); await has('المعتاد 150');
  await p.click('[data-act=next]'); assert.ok(!(await p.locator('main').innerText()).includes('المعتاد')); await p.click('[data-act=today]');
  await p.click('[data-tab=items]'); await p.click('[data-act=add-jamiya]'); await p.fill('#jam [name=name]', 'جمعية'); await p.fill('#jam [name=share]', '50'); await p.fill('#jam [name=shares]', '2');
  await p.selectOption('#jam [name=payoutY]', '2030'); await p.click('dialog >> text=احفظ'); assert.match(await p.locator('#jam .err').innerText(), /بين/);
  await p.selectOption('#jam [name=payoutY]', '2027'); await p.selectOption('#jam [name=payoutM]', '3'); assert.match(await p.locator('#jam-sum').innerText(), /1,200/); await shot('2-jam');
  await p.click('dialog >> text=احفظ'); await has('جمعية واحدة'); await p.reload(); await p.click('[data-act=next]'); await has('تستلم هذا الشهر 1,200');
  // delete + undo, backup round trip
  await p.click('[data-tab=items]'); const n = await p.locator('[data-del]').count();
  await p.locator('[data-del]').first().click(); await p.click('[data-act=undo]'); assert.equal(await p.locator('[data-del]').count(), n);
  await p.click('[data-tab=settings]'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act=export]')]);
  const file = await dl.path(); await p.click('[data-act=wipe]'); await p.setInputFiles('#file', file);
  await p.click('[data-tab=items]'); assert.equal(await p.locator('[data-del]').count(), n);
  await p.click('[data-tab=settings]'); await p.click('[data-act=wipe]');
  // demo is never stored
  await p.click('[data-tab=home]'); const before = await p.evaluate(() => localStorage['masareef.v1']);
  await p.click('[data-act=demo]'); 
  for (const [w, tag] of [[1280, 'd'], [390, 'm']]) {
    await p.setViewportSize({ width: w, height: 850 });
    for (const t of ['home', 'items', 'spends', 'forecast', 'settings']) {
      await p.click(`[data-tab=${t}]`); await p.waitForTimeout(250);
      if (t === 'forecast') { await p.locator('#c1').scrollIntoViewIfNeeded(); await p.waitForTimeout(150); await p.locator('#c1 .hit').nth(1).hover(); assert.ok(await p.locator('#tip').isVisible()); if (tag === 'd' && out) await p.screenshot({ path: `${out}/tip.png` }); await p.mouse.move(1, 1); }
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow ${t} ${w}`);
      await shot(`${tag}-${t}`);
    }
  }
  assert.equal(await p.evaluate(() => localStorage['masareef.v1']), before);
  await p.emulateMedia({ colorScheme: 'dark' }); await p.setViewportSize({ width: 1280, height: 850 }); await p.click('[data-tab=forecast]'); await p.waitForTimeout(250); await shot('dark');
  assert.deepEqual(errors, []); await b.close(); console.log('ui ok');
})().catch(e => { console.error(e); process.exit(1); });
