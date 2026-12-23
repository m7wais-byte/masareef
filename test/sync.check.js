// Optional browser check of GitHub saving against a fake API: node test/sync.check.js (needs Playwright).
const { chromium } = require('playwright'), assert = require('node:assert/strict'), path = require('path'), fs = require('fs');
const url = 'file://' + path.join(__dirname, '../index.html'), KEY = 'github_pat_' + 'x'.repeat(30);
(async () => {
  const b = await chromium.launch(), errors = [];
  const gh = { file: null, n: 0, puts: 0, private: true, pages: false, code: 0, down: false, race: null };
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*' };
  const store = text => { gh.file = { sha: 's' + ++gh.n, text }; };
  const device = async () => {
    const p = await (await b.newContext()).newPage();
    p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => d.accept());
    await p.route('https://api.github.com/**', async r => {
      const q = r.request(), send = (status, body) => r.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
      if (gh.down) return r.abort();
      assert.equal(q.headers().authorization, 'Bearer ' + KEY);
      if (gh.code) return send(gh.code, {});
      if (!q.url().includes('/contents/')) return send(200, { private: gh.private, has_pages: gh.pages });
      if (q.method() === 'GET') return gh.file ? send(200, { sha: gh.file.sha, content: Buffer.from(gh.file.text).toString('base64').replace(/(.{60})/g, '$1\n') }) : send(404, {});
      if (gh.race) { store(gh.race); gh.race = null; }
      const d = q.postDataJSON();
      if ((gh.file?.sha) !== d.sha) return send(409, {});
      gh.puts++; store(Buffer.from(d.content, 'base64').toString()); return send(200, { content: { sha: gh.file.sha } });
    });
    await p.goto(url); return p;
  };
  const link = async p => { await p.click('[data-tab=settings]'); if (!await p.locator('#gh').evaluate(e => e.open)) await p.click('#gh > summary'); await p.fill('#ghf [name=repo]', 'https://github.com/me/private.git'); await p.fill('#ghf [name=key]', KEY); await p.click('#ghf button'); };
  const st = (p, t) => p.waitForFunction(x => document.querySelector('#sync').textContent === x, t);
  const income = async (p, name, v) => { await p.click('[data-tab=settings]'); await p.click('[data-act=add-income]'); await p.fill('#item [name=name]', name); await p.fill('#item [name=amount]', v); await p.click('dialog >> text=احفظ'); };
  const names = () => JSON.parse(gh.file.text).items.map(i => i.name);
  const saved = async (p, name) => { for (let i = 0; i < 60; i++) { if (gh.file && names().includes(name)) return st(p, 'محفوظ في GitHub'); await p.waitForTimeout(100); } assert.fail('not saved ' + name); };

  const a = await device(); await income(a, 'راتب', '900');
  for (const bad of [{ private: false }, { pages: true }]) { Object.assign(gh, { private: true, pages: false }, bad); await link(a); await a.waitForSelector('#ghf [aria-invalid], #ghf .err:not(:empty)'); assert.equal(gh.puts, 0); }
  Object.assign(gh, { private: true, pages: false });
  gh.code = 401; await link(a); await a.waitForFunction(() => /رفض/.test(document.querySelector('#ghf .err').textContent)); gh.code = 0;
  await link(a); await saved(a, 'راتب'); assert.ok(!gh.file.text.includes(KEY));
  // second, empty device receives the data
  const c = await device(); await link(c); await st(c, 'محفوظ في GitHub'); await c.click('[data-tab=settings]'); assert.match(await c.locator('main').innerText(), /راتب/);
  await income(c, 'من الثاني', '10'); await saved(c, 'من الثاني');
  await a.reload(); await st(a, 'محفوظ في GitHub'); await a.click('[data-tab=settings]'); assert.match(await a.locator('main').innerText(), /من الثاني/);
  // offline edit survives and uploads later
  gh.down = true; await income(a, 'بدون نت', '20'); await st(a, 'لم يُرفع بعد'); gh.down = false; await a.locator('#notice [data-act=sync-now]').click(); await saved(a, 'بدون نت');
  // c edits stale data: must ask, never overwrite
  await income(c, 'متعارض', '30'); await st(c, 'نسختان مختلفتان'); assert.ok(!names().includes('متعارض'));
  await c.click('[data-act=use-remote]'); await st(c, 'محفوظ في GitHub'); await c.click('[data-tab=settings]');
  const t = await c.locator('main').innerText(); assert.match(t, /بدون نت/); assert.ok(!t.includes('متعارض'));
  // write lands between our read and write
  const other = JSON.parse(gh.file.text); other.items[0].name = 'سباق'; gh.race = JSON.stringify(other);
  await income(c, 'محلي', '40'); await st(c, 'نسختان مختلفتان'); assert.ok(names().includes('سباق'));
  await c.click('[data-act=use-local]'); await saved(c, 'محلي');
  // corrupt remote file is left alone
  store('{bad'); await c.reload(); await st(c, 'ملف غير سليم'); await income(c, 'x', '1'); await c.waitForTimeout(3200); assert.equal(gh.file.text, '{bad');
  // backup and disconnect do not leak or keep the key
  await c.click('[data-tab=settings]'); await c.click('#backup > summary'); await c.click('#gh > summary'); const [dl] = await Promise.all([c.waitForEvent('download'), c.click('[data-act=export]')]);
  assert.ok(!fs.readFileSync(await dl.path(), 'utf8').includes(KEY));
  await c.click('[data-act=sync-off]'); assert.ok(!(await c.evaluate(() => JSON.stringify(localStorage))).includes(KEY));
  // demo never uploads
  const puts = gh.puts; await c.click('[data-act=wipe]'); await c.click('[data-tab=spend]'); await c.click('[data-act=demo]'); await c.waitForTimeout(3000); assert.equal(gh.puts, puts);
  assert.deepEqual(errors, []); await b.close(); console.log('sync ok');
})().catch(e => { console.error(e); process.exit(1); });
