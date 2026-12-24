// Optional browser check: node test/ui.check.js [screenshot-dir] (needs Playwright).
// Money, dates and screens are checked end to end.
const { chromium } = require('playwright'), assert = require('node:assert/strict'), path = require('path');
const out = process.argv[2];
(async () => {
  const b = await chromium.launch(), errors = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();  p.setDefaultTimeout(5000);
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
  p.on('dialog', d => d.accept());
  await p.clock.setFixedTime(new Date(2027, 0, 10, 12));
  await p.goto('file://' + path.join(__dirname, '../index.html'));
  const shot = (n, q = p) => out && q.screenshot({ path: `${out}/${n}.png`, fullPage: true });
  const has = async t => assert.ok((await p.locator('main').innerText()).replace(/\s+/g, ' ').includes(t), 'missing: ' + t);
  const nav = t => p.click(`[data-tab=${t}]`), ok = () => p.click('dialog >> text=احفظ');
  const goM = (y, m) => p.click(`[data-month="${y * 12 + m}"]`), tile = async (y, m) => (await p.locator(`[data-month="${y * 12 + m}"] b`).innerText());
  await shot('0-welcome');
  await p.click('text=أضف الراتب'); await p.fill('[name=amount]', '٩٠٠'); await ok();
  await nav('settings'); await p.click('[data-act=add-commitment]');
  await ok(); assert.ok(await p.locator('dialog .err').innerText());
  await p.fill('[name=name]', '<img src=x onerror=alert(1)>'); await p.fill('[name=amount]', '150');
  await p.selectOption('[name=until]', 'count'); await p.fill('[name=count]', '36'); await shot('1-dialog'); await ok();
  await has('حتى ديسمبر 2029');
  await p.click('[data-act=add-commitment]'); await p.fill('[name=name]', 'تأمين'); await p.fill('[name=amount]', '120');
  await p.selectOption('[name=freq]', 'yearly'); await p.selectOption('[name=startM]', '1'); await ok();
  await p.fill('#goal [name=value]', '20'); await p.click('text=احفظ الهدف');
  // 900 - 150 - 60 = 690 available; 180 saving; 510 personal; 510 / 22 days
  await nav('summary'); await has('510'); await has('180'); await has('تدفع تأمين');
  await nav('spend'); await has('متى ينزل راتبك'); await p.selectOption('#payday', '1'); await has('510'); await has('23.181');
  await p.click('text=سجّل المصروف'); assert.ok(await p.locator('#spend-err').innerText());
  await p.fill('#spend [name=amount]', '10.500'); await p.locator('.chips [value="بقالة"]').check(); await p.keyboard.press('Enter');
  await p.reload(); await has('499.500'); await has('تقدر تصرف اليوم 12.681'); await has('صرفت اليوم 10.500'); await has('بقالة');
  await p.clock.setFixedTime(new Date(2027, 0, 11, 12)); await p.reload(); await has('تقدر تصرف اليوم 35.863'); await has('باقي من الأيام السابقة 12.68');
  await p.clock.setFixedTime(new Date(2027, 0, 10, 12)); await p.reload();
  // payday later in the month: waiting for the first salary
  await nav('settings'); await p.selectOption('#payday', '25'); await nav('spend'); await has('راتبك ينزل بعد 15 يومًا'); await shot('4-wait');
  await nav('summary'); await has('من 25 يناير إلى 24 فبراير'); await nav('settings'); await p.selectOption('#payday', '1');
  await nav('summary'); await p.locator('[data-paid]').first().check(); await has('دفعت كل التزامات الشهر');
  await goM(2027, 1); await has('من المبلغ المجنّب');
  // a raise from a chosen month keeps the months before it
  await nav('settings'); await p.locator('#s-income [data-edit]').click(); assert.ok(!await p.locator('[data-split]').isVisible());
  await p.fill('#item [name=amount]', '1000'); assert.ok(await p.locator('[data-split]').isVisible()); await p.selectOption('[name=fromM]', '2'); await ok();
  await nav('summary'); await goM(2027, 0); await has('الدخل تعديل 900'); await goM(2027, 1); await has('الدخل تعديل 900'); await goM(2027, 2); await has('الدخل تعديل 1,000');
  assert.ok(!(await p.locator('main').innerText()).includes('ينتهي الراتب'));
  // one-month amount
  await goM(2027, 0); await p.locator('.list [data-pay]').first().click(); await p.fill('#pay [name=amount]', '170'); await ok(); await has('المعتاد 150');
  await goM(2027, 1); assert.ok(!(await p.locator('main').innerText()).includes('المعتاد'));
  // three shares, three payout months
  await nav('settings'); await p.click('[data-act=add-jamiya]'); await p.fill('#jam [name=name]', 'جمعية'); await p.fill('#jam [name=share]', '50'); await p.fill('#jam [name=shares]', '3');
  assert.equal(await p.locator('#jam [name=payout]').count(), 3);
  for (const [i, l] of ['مارس 2027', 'يوليو 2027', 'ديسمبر 2027'].entries()) await p.locator('#jam [name=payout]').nth(i).selectOption({ label: l });
  await p.fill('#jam [name=share]', '60'); assert.equal(await p.locator('#jam [name=payout]').nth(1).evaluate(e => e.selectedOptions[0].text), 'يوليو 2027');
  assert.match(await p.locator('#jam-sum').innerText(), /180[^]*720/); await shot('2-jam'); await ok();
  await p.reload(); await nav('settings'); await has('3 أسهم، الاستلام القادم مارس 2027');
  await p.locator('#s-jamiya [data-edit]').click(); assert.equal(await p.locator('#jam [name=payout]').nth(0).evaluate(e => e.selectedOptions[0].text), 'مارس 2027'); await p.click('[data-act=close]');
  await nav('summary'); for (const x of [2, 6, 11]) { await goM(2027, x); await has('تستلم هذا الشهر 720'); }
  // delete + undo, backup round trip
  await nav('settings'); const rows = () => p.locator('[data-edit]').count(), n = await rows();
  await p.locator('[data-edit]').first().click(); await p.click('dialog [data-del]'); assert.equal(await rows(), n - 1); await p.click('[data-act=undo]'); assert.equal(await rows(), n);
  await p.click('#backup summary'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act=export]')]);
  const file = await dl.path(); await p.click('[data-act=wipe]'); assert.equal(await rows(), 0); await p.setInputFiles('#file', file);
  await p.waitForFunction(x => document.querySelectorAll('[data-edit]').length === x, n);
  await p.click('[data-act=wipe]');
  // weekly fuel and a monthly phone bill
  await p.click('[data-act=add-commitment]'); await p.fill('[name=name]', 'هاتف'); await p.fill('[name=amount]', '15'); await ok();
  await p.click('[data-act=add-commitment]'); await p.fill('[name=name]', 'بترول'); await p.fill('[name=amount]', '15'); await p.selectOption('[name=freq]', 'weekly'); await p.selectOption('[name=weekday]', '5'); await shot('3-week'); await ok(); await has('كل يوم جمعة');
  await nav('summary'); await has('5 مرات في الشهر، كل مرة 15'); await has('مطلوب منك في يناير 2027 90');
  // month calendar without any salary
  assert.deepEqual([await tile(2027, 0), await tile(2027, 1)], ['90', '75']); assert.equal(await p.locator('.cal button').count(), 12);
  assert.ok(!/أين يذهب دخلك|عجز|لا يوجد دخل/.test(await p.locator('main').innerText()));
  await goM(2027, 4); await p.click('[data-act=add-here]'); await p.fill('[name=name]', 'تأمين'); await p.fill('[name=amount]', '200'); await p.selectOption('[name=freq]', 'once'); await ok();
  await has('مطلوب منك في مايو 2027 275'); await p.locator('#due [data-paid]').first().check(); await has('باقي للدفع');
  assert.deepEqual([await tile(2027, 3), await tile(2027, 4), await tile(2027, 5)], ['90', '275', '75']);
  await p.click('[data-act=nextYear]'); await has('مطلوب منك في مايو 2028'); await p.click('[data-act=prevYear]'); await shot('5-nopay');
  await nav('spend'); await has('صرفت اليوم 0'); await p.fill('#spend [name=amount]', '4'); await p.keyboard.press('Enter'); await has('صرفت اليوم 4'); await has('صرفت في يناير 2027 4');
  assert.ok(!/تجاوزت|متى ينزل/.test(await p.locator('main').innerText())); await shot('6-nopay');
  // one-off income counts only in its own month and is not a salary
  await nav('settings'); await p.click('[data-act=add-income]'); await p.fill('[name=amount]', '500'); await p.selectOption('[name=freq]', 'once'); await ok();
  await nav('spend'); await has('تقدر تصرف اليوم'); await has('باقي حتى بداية الشهر القادم'); assert.ok(!/متى ينزل/.test(await p.locator('main').innerText()));
  await nav('summary'); await has('أين يذهب دخلك'); await goM(2027, 1); assert.ok(!/أين يذهب دخلك|عجز|لا يوجد دخل/.test(await p.locator('main').innerText()));
  await nav('settings'); await p.click('[data-edit] >> text=بترول'); assert.equal(await p.inputValue('[name=weekday]'), '5'); await p.click('[data-act=close]'); await p.click('[data-act=wipe]');
  // demo is never stored
  await nav('summary'); const before = await p.evaluate(() => localStorage['masareef.v1']);
  await p.click('[data-act=demo]');
  for (const [w, tag] of [[1280, 'd'], [390, 'm'], [320, 's']]) {
    await p.setViewportSize({ width: w, height: 844 });
    for (const t of ['spend', 'summary', 'forecast', 'settings']) {
      if (t === 'forecast') await p.click('[data-act=go-forecast]'); else await nav(t);
      if (t === 'forecast') { await p.locator('#c1').scrollIntoViewIfNeeded(); await p.waitForTimeout(150); await p.locator('#c1 .hit').nth(1).hover(); assert.ok(await p.locator('#tip').isVisible()); await p.mouse.move(1, 1); }
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow ${t} ${w}`);
      if (tag !== 's') await shot(`${tag}-${t}`);
    }
  }
  assert.equal(await p.evaluate(() => localStorage['masareef.v1']), before);
  await p.emulateMedia({ colorScheme: 'dark' }); await p.setViewportSize({ width: 1280, height: 850 }); await nav('spend'); await shot('dark');
  assert.deepEqual(errors, []); await b.close(); console.log('ui ok');
})().catch(e => { console.error(e); process.exit(1); });
