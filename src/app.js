(() => {
  const E = Engine, KEY = 'masareef.v1';
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const FREQ = { monthly: 'شهري', quarterly: 'كل 3 أشهر', semiannual: 'كل 6 أشهر', yearly: 'سنوي', once: 'مرة واحدة' };
  const TABS = { home: 'لوحة الشهر', items: 'الدخل والالتزامات', spends: 'المصروف الشخصي', forecast: 'التوقعات', settings: 'الإعدادات' };
  const SHORT = { home: 'الشهر', items: 'الالتزامات', spends: 'المصروف' };
  const SERIES = [['fixed', 'التزامات الشهر', '--c-fixed'], ['setAside', 'تجنيب لدفعات قادمة', '--c-reserve'],
    ['saving', 'ادخار', '--c-save'], ['personal', 'مصروف شخصي', '--c-spend']];

  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const now = () => E.monthOf(new Date());
  const today = () => { const d = new Date(); return iso(now(), d.getDate()); };
  const pad = n => String(n).padStart(2, '0');
  const iso = (m, d) => `${Math.floor(m / 12)}-${pad(m % 12 + 1)}-${pad(d)}`;
  const mName = m => `${MONTHS[m % 12]} ${Math.floor(m / 12)}`;
  const plain = v => (v / 1000).toLocaleString('en-US', { minimumFractionDigits: v % 1000 ? 3 : 0, maximumFractionDigits: 3 }).replace('-', '\u2212');
  const money = v => `<span class="num"><bdi dir="ltr">${plain(v)}</bdi><span class="cur">ر.ع.</span></span>`;
  // Arabic count agreement: 1, 2, 3-10, 11+.
  const count = (n, one, two, few, many) => (n === 1 ? one : n === 2 ? two : n % 100 >= 3 && n % 100 <= 10 ? `${n} ${few}` : `${n} ${many}`);
  const months = n => count(n, 'شهر واحد', 'شهران', 'أشهر', 'شهرًا');
  const days = n => count(n, 'يوم واحد', 'يومان', 'أيام', 'يومًا');

  let state, demo = false, broken = false, tab = 'home', month = now(), span = 12, undo = null, toastTimer;

  function load() {
    broken = false;
    try {
      const raw = localStorage.getItem(KEY);
      state = raw ? E.clean(JSON.parse(raw)) : E.newState(now());
    } catch { broken = true; state = E.newState(now()); }
  }
  function save() {
    if (demo) return true;
    if (broken) { toast('لم يُحفظ. استعد نسخة احتياطية أو امسح البيانات أولًا'); return false; }
    try { localStorage.setItem(KEY, JSON.stringify(state)); Sync.touch(); return true; }
    catch { toast('تعذّر الحفظ في هذا المتصفح. نزّل نسخة احتياطية الآن'); return false; }
  }
  function commit(msg, canUndo) {
    const ok = save(); render();
    if (ok && msg) toast(msg, canUndo);
  }
  function toast(msg, canUndo) {
    clearTimeout(toastTimer);
    $('#toast').innerHTML = `<div><span>${esc(msg)}</span>${canUndo ? '<button data-act="undo">تراجع</button>' : ''}</div>`;
    toastTimer = setTimeout(() => { $('#toast').innerHTML = ''; }, canUndo ? 8000 : 4500);
  }
  const snapshot = () => { undo = JSON.stringify(state); };

  /* ---------- views ---------- */
  const arrow = d => `<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const monthNav = () => `<div class="month">
    <button class="btn icon" data-act="prev" aria-label="الشهر السابق" ${month <= state.settings.planStart ? 'disabled' : ''}>${arrow('M7 4l6 6-6 6')}</button>
    <h1>${mName(month)}</h1>
    <button class="btn icon" data-act="next" aria-label="الشهر التالي">${arrow('M13 4l-6 6 6 6')}</button>
    ${month !== now() ? '<button class="link" data-act="today">الشهر الحالي</button>' : ''}</div>`;

  function welcome() {
    return `<section class="card start"><h1>اعرف كم تقدر تصرف وكم تدّخر كل شهر</h1>
      <ol><li>أضف راتبك وأي دخل آخر.</li>
      <li>أضف التزاماتك: الأقساط الشهرية ومدتها، والدفعات المتباعدة مثل تأمين السيارة.</li>
      <li>حدد هدف الادخار من الإعدادات.</li></ol>
      <div class="end"><button class="btn main" data-act="add-income">أضف الراتب</button>
      <button class="btn" data-act="demo">شاهد مثالًا ببيانات تجريبية</button></div>
      ${Sync.repo() ? '' : '<p class="sub" style="margin-top:16px">بياناتك تُحفظ في هذا المتصفح. لحفظها في GitHub أو لفتح بيانات حفظتها من جهاز آخر: <button class="link" data-act="go-github">اربط GitHub</button></p>'}</section>`;
  }

  // Whole percentages that always total 100 (largest remainder).
  function shares(vals) {
    const sum = vals.reduce((a, b) => a + b, 0); if (!sum) return vals.map(() => 0);
    const raw = vals.map(v => v / sum * 100), out = raw.map(Math.floor);
    let left = 100 - out.reduce((a, b) => a + b, 0);
    raw.map((v, i) => [v - out[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
    return out;
  }

  function home() {
    if (!state.items.length) return welcome();
    const p = E.plan(state, month), cur = now();
    const left = month === cur ? E.daysIn(month) - new Date().getDate() + 1 : 0;
    const used = p.personal ? Math.min(100, p.spent / p.personal * 100) : p.spent ? 100 : 0;
    const paid = state.paid[month] || [];
    const unpaid = p.payments.filter(x => !paid.includes(x.item.id)).reduce((a, x) => a + x.amount, 0);
    const up = E.upcoming(state, month, 12).filter(u => u.due > month), end = E.ending(state, month);
    let alert = '';
    if (!p.income) alert = `<div class="alert"><b>لا يوجد دخل مسجل في هذا الشهر.</b> <button class="link" data-act="add-income">أضف دخلًا</button></div>`;
    else if (p.available < 0) alert = `<div class="alert bad"><b>عجز ${money(-p.available)}</b><span>التزامات هذا الشهر أكبر من دخله، والفرق محسوب من مدخراتك.</span></div>`;
    else if (p.saving < p.target) alert = `<div class="alert"><b>هدف الادخار لا يتحقق هذا الشهر.</b><span>المتاح بعد الالتزامات ${money(p.available)} والهدف ${money(p.target)}.</span></div>`;
    const shown = SERIES.map(([k, n, c]) => ({ n, c, v: Math.max(0, p[k]) }));
    shares(shown.map(s => s.v)).forEach((pct, i) => { shown[i].pct = pct; });
    const whole = shown.reduce((a, s) => a + s.v, 0);
    return `<div class="head">${monthNav()}<button class="btn main" data-act="go-spend">سجّل مصروفًا</button></div>${alert}${E.circles(state, month).filter(c => c.until === 0).map(c => `<div class="alert good"><b>تستلم هذا الشهر ${money(c.payout)} من «${esc(c.item.name)}»</b><span>${c.item.payoutTo === 'budget' ? 'أُضيف المبلغ إلى ميزانية الشهر.' : 'أُضيف المبلغ إلى رصيد مدخراتك.'}</span></div>`).join('')}
    <div class="hero">
      <section class="card"><h2>${p.remaining < 0 ? 'تجاوزت مصروفك الشخصي بمقدار' : 'باقي لك للمصروف الشخصي'}</h2>
        <div class="big ${p.remaining < 0 ? 'neg' : ''}">${money(Math.abs(p.remaining))}</div>
        <div class="meter ${p.spent > p.personal ? 'over' : ''}" role="img" aria-label="صُرف ${Math.round(used)}% من المصروف الشخصي"><i style="width:${used}%"></i></div>
        <div class="pair"><span class="sub">الميزانية <b>${money(p.personal)}</b></span><span class="sub">صرفت <b>${money(p.spent)}</b></span></div>
        ${left && p.remaining > 0 ? `<p style="margin-top:12px">تقريبًا <b>${money(Math.floor(p.remaining / left))}</b> في اليوم، باقي على نهاية الشهر ${days(left)}.</p>` : ''}
        ${p.remaining < 0 ? '<p style="margin-top:12px">الزيادة محسوبة من ادخار هذا الشهر.</p>' : ''}
      </section>
      <section class="card"><h2>حساب الشهر</h2><div class="sum">
        <div><span>الدخل</span>${money(p.income)}</div>
        ${p.toBudget ? `<div><span class="sub">منه استلام جمعية</span>${money(p.toBudget)}</div>` : ''}
        <div><span class="k" style="--c:var(--c-fixed)">التزامات الشهر</span>${money(p.fixed)}</div>
        <div><span class="k" style="--c:var(--c-reserve)">تجنيب لدفعات قادمة</span>${money(p.setAside)}</div>
        <div><span class="k" style="--c:var(--c-save)">الادخار</span><span class="${p.netSaving < 0 ? 'neg' : ''}">${money(p.netSaving)}</span></div>
        <div><span class="k" style="--c:var(--c-spend)">المصروف الشخصي</span>${money(p.personal)}</div></div>
        ${p.spent > p.personal ? `<p class="sub">الادخار المخطط ${money(p.saving)} قبل خصم التجاوز.</p>` : ''}
      </section></div>
    ${whole ? `<section class="card"><h2>أين يذهب دخلك</h2><div class="split" role="img" aria-label="${shown.map(s => `${s.n} ${s.pct}%`).join('، ')}">
      ${shown.filter(s => s.v).map(s => { const pc = s.v / whole * 100; return `<span style="--c:var(${s.c});flex:${pc} 0 0" title="${s.n}: ${plain(s.v)} ر.ع.">${pc >= 12 ? s.pct + '%' : ''}</span>`; }).join('')}</div>
      <div class="legend">${shown.map(s => `<span class="k" style="--c:var(${s.c})">${s.n} ${s.pct}%</span>`).join('')}</div></section>` : ''}
    <div class="cols">
      <section class="card"><h2>دفعات هذا الشهر</h2><p class="sub">${p.payments.length ? (unpaid ? `باقي للدفع ${money(unpaid)}` : 'دفعت كل التزامات الشهر') : ''}</p>
        ${p.payments.length ? `<ul class="list">${p.payments.map(x => { const d = paid.includes(x.item.id); return `<li class="${d ? 'done' : ''}"><label><input type="checkbox" data-paid="${x.item.id}" ${d ? 'checked' : ''}>
          <span class="grow"><span class="nm">${esc(x.item.name)}</span>${x.fromReserve ? '<br><span class="sub">من المبلغ المجنّب</span>' : x.item.type === 'jamiya' ? '<br><span class="sub">قسط جمعية</span>' : x.amount !== x.item.amount ? `<br><span class="sub">المعتاد ${money(x.item.amount)}</span>` : ''}</span></label>${money(x.amount)}${x.item.type === 'commitment' && !x.fromReserve ? `<button class="link" data-pay="${x.item.id}" aria-label="تعديل مبلغ ${esc(x.item.name)}">تعديل</button>` : ''}</li>`; }).join('')}</ul>`
          : '<p class="empty">لا توجد دفعات في هذا الشهر.</p><button class="btn" data-act="add-commitment">أضف التزامًا</button>'}</section>
      <section class="card"><h2>دفعات كبيرة قادمة</h2><p class="sub">خلال 12 شهرًا</p>
        ${up.length ? `<ul class="list">${up.map(u => `<li><span class="grow">${esc(u.item.name)}<br><span class="sub">${mName(u.due)}، ${u.item.spread ? (u.add ? `جنّب ${money(u.add)} هذا الشهر، المجموع ${money(u.held)}` : 'التجنيب يبدأ لاحقًا') : 'تُدفع كاملة من دخل شهرها'}</span></span>${money(u.item.amount)}</li>`).join('')}</ul>`
          : '<p class="empty">أضف هنا الدفعات المتباعدة مثل تأمين السيارة أو تجديد الملكية.</p><button class="btn" data-act="add-big">أضف دفعة قادمة</button>'}</section>
    </div>
    ${circlesCard()}
    ${end.length ? `<section class="card"><h2>متى تنتهي التزاماتك</h2><ul class="list">${end.map(e => `<li><span class="grow">${esc(e.item.name)}<br><span class="sub">آخر دفعة ${mName(e.item.end)}، باقي ${count(e.left, 'دفعة واحدة', 'دفعتان', 'دفعات', 'دفعة')} بمجموع ${money(e.owed)}</span></span><span>يتوفر ${money(e.item.amount)} شهريًا</span></li>`).join('')}</ul></section>` : ''}`;
  }

  const untilText = c => (c.until > 0 ? `بعد ${c.until === 2 ? 'شهرين' : months(c.until)}` : c.until === 0 ? 'هذا الشهر' : 'استلمتها');
  const shareText = it => (it.shares === 1 ? 'سهم واحد' : `${count(it.shares, '', 'سهمان', 'أسهم', 'سهمًا')}، السهم ${money(it.amount / it.shares)}`);
  function circlesCard() {
    const list = E.circles(state, month); if (!list.length) return '';
    return `<section class="card"><h2>الجمعيات</h2><ul class="list">${list.map(c => `<li><span class="grow">${esc(c.item.name)}<br><span class="sub">${c.until < 0 ? `استلمتها في ${mName(c.item.payout)}` : `الاستلام ${mName(c.item.payout)}، ${untilText(c)}`}. باقي عليك ${count(c.left, 'قسط واحد', 'قسطان', 'أقساط', 'قسطًا')} بمجموع ${money(c.left * c.item.amount)}</span></span><span>${c.until < 0 ? 'استلمت' : 'تستلم'} ${money(c.payout)}</span></li>`).join('')}</ul></section>`;
  }
  function circlesTable() {
    const list = state.items.filter(i => i.type === 'jamiya').sort((a, b) => (a.end < now()) - (b.end < now()) || a.payout - b.payout);
    if (!list.length) return '<p class="empty">أضف كل جمعية بقيمة سهمها ومدتها وشهر استلامك.</p>';
    const active = list.filter(i => i.start <= now() && i.end >= now());
    return `<p class="sub">${active.length ? `أنت الآن في ${count(active.length, 'جمعية واحدة', 'جمعيتين', 'جمعيات', 'جمعية')}، وتدفع ${money(active.reduce((a, i) => a + i.amount, 0))} شهريًا` : 'لا توجد جمعية جارية هذا الشهر'}</p>
      <table class="items"><thead><tr><th>الجمعية</th><th>القسط الشهري</th><th>المدة</th><th>الاستلام</th><th></th></tr></thead><tbody>
      ${list.map(i => `<tr><td class="wrap"><b>${esc(i.name)}</b><br><span class="sub">${shareText(i)}</span></td><td>${money(i.amount)}</td>
      <td class="wrap">${months(i.end - i.start + 1)}<br><span class="sub">${mName(i.start)} إلى ${mName(i.end)}</span></td>
      <td class="wrap">${i.payout < now() ? 'استلمت' : 'تستلم'} ${money(E.payoutOf(i))}<br><span class="sub">${mName(i.payout)}، ${untilText({ until: i.payout - now() })}</span></td>
      <td class="acts"><button class="link" data-edit="${i.id}" aria-label="تعديل ${esc(i.name)}">تعديل</button><button class="link" data-del="${i.id}" aria-label="حذف ${esc(i.name)}">حذف</button></td></tr>`).join('')}</tbody></table>`;
  }

  function period(it) {
    if (it.freq === 'once') return mName(it.start);
    const step = it.end != null ? `حتى ${mName(it.end)}` : 'مستمر';
    if (it.start > now()) return `من ${mName(it.start)}، ${step}`;
    if (it.end != null && it.end < now()) return `انتهى في ${mName(it.end)}`;
    const due = E.nextDue(it, now());
    return it.freq === 'monthly' || due == null ? step : `القادم ${mName(due)}، ${step}`;
  }
  function itemTable(type) {
    const over = it => (it.freq === 'once' ? it.start : it.end ?? Infinity) < now();
    const list = state.items.filter(i => i.type === type).sort((a, b) => over(a) - over(b) || b.amount - a.amount);
    if (!list.length) return `<p class="empty">${type === 'income' ? 'لم تضف دخلًا بعد.' : 'لم تضف التزامات بعد.'}</p>`;
    return `<table class="items"><thead><tr><th>الاسم</th><th>المبلغ</th><th>التكرار</th><th>المدة</th><th></th></tr></thead><tbody>
      ${list.map(i => `<tr><td class="wrap"><b>${esc(i.name)}</b>${i.category ? `<br><span class="sub">${esc(i.category)}</span>` : ''}</td><td>${money(i.amount)}</td><td>${FREQ[i.freq]}</td><td class="wrap">${period(i)}</td>
      <td class="acts"><button class="link" data-edit="${i.id}" aria-label="تعديل ${esc(i.name)}">تعديل</button><button class="link" data-del="${i.id}" aria-label="حذف ${esc(i.name)}">حذف</button></td></tr>`).join('')}</tbody></table>`;
  }
  const itemsView = () => `<h1>الدخل والالتزامات</h1>
    <section class="card"><div class="head"><h2>الدخل</h2><button class="btn main" data-act="add-income">أضف دخلًا</button></div>${itemTable('income')}</section>
    <section class="card"><div class="head"><h2>الالتزامات</h2><button class="btn main" data-act="add-commitment">أضف التزامًا</button></div>${itemTable('commitment')}</section>
    <section class="card"><div class="head"><h2>الجمعيات</h2><button class="btn main" data-act="add-jamiya">أضف جمعية</button></div>${circlesTable()}</section>`;

  function spendsView() {
    const p = E.plan(state, month), list = [...p.spends].sort((a, b) => b.date.localeCompare(a.date));
    const cats = {};
    for (const s of list) cats[s.category] = (cats[s.category] || 0) + s.amount;
    const rows = Object.entries(cats).sort((a, b) => b[1] - a[1]), top = rows[0]?.[1];
    const day = month === now() ? today() : iso(month, 1);
    return `<div class="head">${monthNav()}<span>باقي <b class="${p.remaining < 0 ? 'neg' : ''}">${money(p.remaining)}</b> من ${money(p.personal)}</span></div>
    <section class="card"><h2>سجّل مصروفًا</h2><form class="quick" id="spend" novalidate>
      <label class="f">المبلغ (ر.ع.)<input name="amount" inputmode="decimal" autocomplete="off"></label>
      <label class="f">الفئة<select name="category">${E.SPEND_CATS.map(c => `<option>${c}</option>`).join('')}</select></label>
      <label class="f">التاريخ<input type="date" name="date" value="${day}" min="${iso(state.settings.planStart, 1)}"></label>
      <label class="f note">ملاحظة (اختياري)<input name="note" maxlength="80" autocomplete="off"></label>
      <button class="btn main">أضف</button></form><p class="err" id="spend-err" role="alert"></p>
      <p class="sub" style="margin-top:8px">لا تسجّل هنا الالتزامات، فهي مخصومة مسبقًا.</p></section>
    <div class="cols"><section class="card"><h2>مصاريف الشهر</h2>${list.length ? `<ul class="list">${list.map(s => `<li><span class="grow">${esc(s.category)}<br><span class="sub">${+s.date.slice(8)} ${MONTHS[month % 12]}${s.note ? '، ' + esc(s.note) : ''}</span></span>${money(s.amount)}<button class="link" data-delspend="${s.id}" aria-label="حذف مصروف ${esc(s.category)}">حذف</button></li>`).join('')}</ul>` : '<p class="empty">لا توجد مصاريف مسجلة في هذا الشهر.</p>'}</section>
    <section class="card"><h2>حسب الفئة</h2>${rows.length ? `<ul class="list">${rows.map(([c, v]) => `<li style="flex-wrap:wrap;gap:6px 12px"><span class="grow">${esc(c)}</span>${money(v)}<span class="meter" style="flex:0 0 100%;margin:0"><i style="width:${v / top * 100}%"></i></span></li>`).join('')}</ul>` : '<p class="empty">تظهر الفئات بعد تسجيل أول مصروف.</p>'}</section></div>`;
  }

  function forecastView() {
    if (!state.items.length) return welcome();
    const rows = E.forecast(state, now(), span), last = rows.at(-1);
    const pay = r => r.toBudget + r.toSavings, circ = rows.some(pay);
    const tight = rows.reduce((a, r) => (r.available < a.available ? r : a));
    return `<div class="head"><h1>التوقعات</h1><label class="f">المدة<select id="span">${[12, 24, 36, 60].map(n => `<option value="${n}" ${n === span ? 'selected' : ''}>${n === 12 ? 'سنة' : n === 24 ? 'سنتان' : n / 12 + ' سنوات'}</option>`).join('')}</select></label></div>
    <div class="cols"><section class="card"><h2>المدخرات في ${mName(last.m)}</h2><div class="big ${last.total < 0 ? 'neg' : ''}" style="font-size:36px">${money(last.total)}</div><p class="sub">إذا التزمت بالخطة، شاملة رصيدك الافتتاحي ${money(state.settings.opening)}</p></section>
    <section class="card"><h2>أضيق شهر: ${mName(tight.m)}</h2><div class="big ${tight.available < 0 ? 'neg' : ''}" style="font-size:36px">${money(tight.available)}</div><p class="sub">المتاح للادخار والمصروف الشخصي بعد الالتزامات</p></section></div>
    <section class="card"><h2>توزيع الدخل كل شهر</h2><p class="sub">ر.ع. شهريًا</p><div class="legend" style="margin-top:8px">${SERIES.map(s => `<span class="k" style="--c:var(${s[2]})">${s[1]}</span>`).join('')}</div><div class="chart" id="c1"></div></section>
    <section class="card"><h2>نمو المدخرات</h2><p class="sub">الرصيد المتوقع في نهاية كل شهر، ر.ع.</p><div class="chart" id="c2"></div></section>
    <section class="card"><h2>تفاصيل الأشهر</h2><div class="scroll" tabindex="0" role="region" aria-label="جدول تفاصيل الأشهر"><table><thead><tr><th>الشهر</th><th>الدخل</th><th>الالتزامات</th><th>التجنيب</th><th>الادخار</th><th>المصروف الشخصي</th>${circ ? '<th>استلام جمعيات</th>' : ''}<th>رصيد المدخرات</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td>${mName(r.m)}</td>${[r.income, r.fixed, r.setAside, r.netSaving, r.personal, ...(circ ? [pay(r)] : []), r.total].map(v => `<td class="${v < 0 ? 'neg' : ''}"><span class="num"><bdi dir="ltr">${plain(v)}</bdi></span></td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`;
  }

  const editable = () => state.items.filter(i => i.type !== 'jamiya' && i.freq === 'monthly' && (i.end == null || i.end >= now()))
    .sort((a, b) => (b.type === 'income') - (a.type === 'income') || a.start - b.start);
  function amountsCard() {
    const list = editable();
    const group = (type, title) => {
      const l = list.filter(i => i.type === type);
      return l.length ? `<h3>${title}</h3>${l.map(i => `<label class="amt"><span class="grow">${esc(i.name)}<br><span class="sub">${period(i)}</span></span><input name="a_${i.id}" inputmode="decimal" autocomplete="off" value="${i.amount / 1000}"><span class="sub">ر.ع.</span></label>`).join('')}` : '';
    };
    return `<section class="card"><h2>الراتب والمبالغ الشهرية</h2>${list.length ? `<p class="sub">عدّل أي رقم تغيّر، وحدد من أي شهر يبدأ التغيير. الأشهر التي قبله لا تتغير.</p>
      <form id="amounts" novalidate>${group('income', 'الدخل')}${group('commitment', 'الالتزامات')}
      <div class="f" style="max-width:520px;margin-top:6px"><span>يبدأ التغيير من</span>${monthPick('from', now())}</div>
      <p class="err" role="alert"></p><div><button class="btn main">احفظ المبالغ</button></div></form>`
      : '<p class="empty">أضف راتبك أولًا، وبعدها تقدر تعدّله من هنا.</p><button class="btn main" data-act="add-income">أضف الراتب</button>'}</section>`;
  }
  function submitAmounts(f) {
    const from = +f.fromY.value * 12 + +f.fromM.value;
    if (from < state.settings.planStart) return fail(f, `اختر ${mName(state.settings.planStart)} أو شهرًا بعده.`, f.fromM);
    const changes = [];
    for (const it of editable()) {
      const box = f['a_' + it.id], amount = E.parseMoney(box.value);
      if (!amount) return fail(f, `اكتب مبلغًا أكبر من صفر لـ «${it.name}». لإيقافه، حدد نهايته من الدخل والالتزامات.`, box);
      if (amount === it.amount) continue;
      if (it.end != null && from > it.end) return fail(f, `«${it.name}» ينتهي في ${mName(it.end)}، قبل الشهر الذي اخترته.`, box);
      changes.push([it.id, amount]);
    }
    if (!changes.length) return fail(f, 'لم تغيّر أي مبلغ.');
    snapshot();
    for (const [id, amount] of changes) state = E.changeAmount(state, id, amount, from, uid());
    commit(`حُفظ التغيير من ${mName(from)}`, true);
  }

  const SYNC_TEXT = { off: '', busy: 'جارٍ الحفظ', ok: 'محفوظ في GitHub', offline: 'لم يُرفع بعد', conflict: 'نسختان مختلفتان', auth: 'المفتاح منتهٍ', denied: 'لا توجد صلاحية', badfile: 'ملف غير سليم', public: 'توقف الحفظ' };
  const SYNC_HELP = {
    offline: 'تعذّر الوصول إلى GitHub. تعديلاتك محفوظة هنا وسترفع عند عودة الاتصال.',
    auth: 'GitHub رفض المفتاح. قد يكون منتهيًا أو غير صحيح. أنشئ مفتاحًا جديدًا واربطه من الإعدادات.',
    denied: 'المفتاح لا يملك صلاحية على هذا الـ repository. تأكد من الاسم ومن صلاحية Contents: Read and write.',
    badfile: 'ملف البيانات في GitHub غير سليم، ولم نغيّره. ارجع إلى نسخة سابقة منه من سجل GitHub.',
    public: 'هذا الـ repository عام أو منشور كموقع. لن تُرفع بياناتك المالية إليه. اجعله خاصًا أولًا.',
  };
  function githubCard() {
    const repo = Sync.repo();
    if (repo) return `<section class="card" id="gh"><h2>الحفظ في GitHub</h2><p class="sub">بياناتك تُحفظ تلقائيًا في <bdi dir="ltr">${esc(repo)}</bdi>، في الملف <bdi dir="ltr">data/masareef.json</bdi>. كل حفظ يبقى في سجل الـ repository.</p>
      <div class="end" style="flex-wrap:wrap"><button class="btn main" data-act="sync-now">زامن الآن</button><button class="btn" data-act="sync-off">افصل هذا الجهاز</button></div></section>`;
    return `<section class="card" id="gh"><h2>الحفظ في GitHub</h2><p class="sub">احفظ بياناتك في repository خاص بك، وافتحها من أي جهاز تربطه.</p>
      <ol class="steps"><li>افتح <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">صفحة إنشاء المفتاح</a> في GitHub.</li>
      <li>في Repository access اختر Only select repositories، ثم الـ repository الخاص بك فقط.</li>
      <li>في Permissions أضف Contents، واختر Read and write.</li><li>أنشئ المفتاح والصقه هنا.</li></ol>
      <form id="ghf" novalidate style="display:grid;gap:14px;max-width:520px"><label class="f">اسم الـ repository<input name="repo" dir="ltr" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="owner/repository"></label>
      <label class="f">المفتاح<input name="key" type="password" dir="ltr" autocomplete="off"></label>
      <p class="sub">المفتاح يبقى في هذا المتصفح فقط. لا ترسله لأي شخص ولا تكتبه في محادثة.</p>
      <p class="err" role="alert"></p><div><button class="btn main">اربط واحفظ</button></div></form></section>`;
  }
  async function submitGithub(f) {
    const repo = f.repo.value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/(\.git)?\/?$/, ''), key = f.key.value.trim();
    if (demo) return fail(f, 'هذه بيانات تجريبية. اخرج منها أولًا.');
    if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/.test(repo)) return fail(f, 'اكتب الاسم بهذا الشكل: owner/repository', f.repo);
    if (!/^[\x21-\x7e]{20,}$/.test(key)) return fail(f, 'الصق المفتاح كاملًا.', f.key);
    const b = f.querySelector('button'); b.disabled = true; b.textContent = 'جارٍ الربط';
    try { await Sync.connect(repo, key, !broken && (state.items.length > 0 || state.spends.length > 0)); render(); }
    catch (e) { b.disabled = false; b.textContent = 'اربط واحفظ'; fail(f, SYNC_HELP[e.code === 401 ? 'auth' : e.code === 403 || e.code === 404 ? 'denied' : e.code === 'public' ? 'public' : 'offline'].replace('تعديلاتك محفوظة هنا وسترفع عند عودة الاتصال.', 'تأكد من الاتصال وحاول مرة أخرى.')); }
  }

  function settingsView() {
    const s = state.settings, pc = s.saveMode === 'percent';
    return `<h1>الإعدادات</h1>${amountsCard()}
    <section class="card"><h2>هدف الادخار</h2><form id="goal" novalidate style="display:grid;gap:14px;max-width:520px;margin-top:12px">
      <div class="two"><label class="f">طريقة الحساب<select name="mode"><option value="percent" ${pc ? 'selected' : ''}>نسبة من الدخل %</option><option value="fixed" ${pc ? '' : 'selected'}>مبلغ ثابت كل شهر</option></select></label>
      <label class="f"><span id="goal-unit">${pc ? 'النسبة %' : 'المبلغ (ر.ع.)'}</span><input name="value" inputmode="decimal" autocomplete="off" value="${pc ? s.saveValue : s.saveValue / 1000}"></label></div>
      <label class="f">مدخراتك في بداية ${mName(s.planStart)} (ر.ع.)<input name="opening" inputmode="decimal" autocomplete="off" value="${s.opening / 1000}"></label>
      <p class="err" role="alert"></p><div><button class="btn main">احفظ الهدف</button></div></form></section>
    ${githubCard()}
    <section class="card"><h2>النسخة الاحتياطية</h2><p class="sub">${Sync.repo() ? 'بياناتك محفوظة في GitHub وفي هذا المتصفح. النسخة هنا ملف إضافي تحتفظ به.' : 'بياناتك محفوظة في هذا المتصفح فقط. مسح بيانات المتصفح يحذفها، ولنقلها إلى جهاز آخر نزّل نسخة واستعدها هناك.'}</p>
      <p style="margin-top:8px">${state.lastBackup ? `آخر نسخة: ${new Date(state.lastBackup).getDate()} ${mName(E.monthOf(new Date(state.lastBackup)))}` : 'لم تنزّل نسخة بعد.'}</p>
      <div class="end" style="flex-wrap:wrap"><button class="btn main" data-act="export">نزّل نسخة احتياطية</button><button class="btn" data-act="import">استعد من ملف</button><button class="btn" data-act="wipe">امسح كل البيانات</button></div>
      <input type="file" id="file" accept=".json,application/json" hidden></section>
    <section class="card"><h2>كيف تُحسب الأرقام</h2><ul style="margin:8px 0 0;padding-inline-start:20px">
      <li>المتاح = الدخل − التزامات الشهر − التجنيب لدفعات قادمة.</li><li>الادخار = هدفك، أو المتاح كله إذا كان أقل من الهدف.</li><li>المصروف الشخصي = المتاح − الادخار.</li>
      <li>الدفعة المتباعدة تُقسّم على الأشهر الباقية حتى موعدها.</li><li>قسط الجمعية يُحسب التزامًا كل شهر. مبلغ الاستلام = القسط × عدد أشهر الجمعية، ويذهب حيث تحدد: المدخرات أو ميزانية الشهر.</li><li>إذا تجاوزت مصروفك الشخصي يُخصم الفرق من الادخار. وإذا بقي منه شيء فلا يُضاف تلقائيًا إلى المدخرات.</li></ul></section>`;
  }

  /* ---------- charts (time runs left to right, so growth reads as rising) ---------- */
  function niceMax(v) { const p = 10 ** Math.floor(Math.log10(v || 1)); return [1, 2, 4, 5, 8, 10].find(k => k * p >= v) * p; }
  function frame(el, rows, lo, hi, draw) {
    const W = Math.max(280, el.clientWidth), H = 260, L0 = 52, T = 14, B = 30, iw = W - L0 - 4, ih = H - T - B;
    const band = iw / rows.length, x = i => L0 + (i + .5) * band, y = v => T + (hi - v) / (hi - lo) * ih;
    const every = Math.ceil(rows.length / Math.max(2, Math.floor(iw / 74)));
    let g = '';
    const step = Math.max(hi, -lo) / 4;
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-6; v += step) g += `<line x1="${L0}" x2="${W - 4}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L0 - 8}" text-anchor="end" y="${y(v) + 4}">${Math.round(v / 10) / 100 >= 10000 ? (v / 1e6).toLocaleString('en-US') + 'K' : (v / 1000).toLocaleString('en-US').replace('-', '\u2212')}</text>`;
    rows.forEach((r, i) => { if (i % every === 0) g += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${MONTHS[r.m % 12]}${rows.length > 12 || r.m % 12 === 0 ? ' ' + String(Math.floor(r.m / 12)).slice(2) : ''}</text>`; });
    g += draw(x, y, band);
    rows.forEach((r, i) => { g += `<rect class="hit" data-tip="${r.m}" tabindex="${i ? -1 : 0}" role="img" aria-label="${mName(r.m)}، المدخرات ${plain(r.total)}" x="${x(i) - band / 2}" y="${T}" width="${band}" height="${ih}"/>`; });
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}">${g}</svg>`;
  }
  function drawCharts() {
    if (tab !== 'forecast' || !$('#c1')) return;
    const rows = E.forecast(state, now(), span);
    const top = Math.max(1000, ...rows.map(r => SERIES.reduce((a, [k]) => a + Math.max(0, r[k]), 0)));
    frame($('#c1'), rows, 0, niceMax(top), (x, y, band) => rows.map((r, i) => {
      const w = Math.min(24, band * .68); let acc = 0, out = '';
      const parts = SERIES.filter(([k]) => r[k] > 0);
      parts.forEach(([k, , c], j) => {
        const isTop = j === parts.length - 1, y0 = y(acc), y1 = y(acc += r[k]), gap = isTop ? 0 : 2, h = Math.max(1, y0 - y1 - gap), t = y0 - h;
        const q = isTop ? Math.min(4, h, w / 2) : 0, L = x(i) - w / 2;
        out += `<path fill="var(${c})" d="M${L} ${y0}V${t + q}q0 ${-q} ${q} ${-q}h${w - 2 * q}q${q} 0 ${q} ${q}V${y0}z"/>`;
      });
      return out;
    }).join(''));
    const lo = Math.min(0, ...rows.map(r => r.total)), hi = Math.max(0, ...rows.map(r => r.total));
    frame($('#c2'), rows, lo < 0 ? -niceMax(-lo) : 0, hi > 0 ? niceMax(hi) : lo < 0 ? 0 : 1000, (x, y) => {
      const pts = rows.map((r, i) => `${x(i)} ${y(r.total)}`), n = rows.length - 1;
      return `<path fill="var(--c-save)" fill-opacity=".1" d="M${x(0)} ${y(0)}L${pts.join('L')}L${x(n)} ${y(0)}z"/><path fill="none" stroke="var(--c-save)" stroke-width="2" stroke-linejoin="round" d="M${pts.join('L')}"/><circle cx="${x(n)}" cy="${y(rows[n].total)}" r="5" fill="var(--c-save)" stroke="var(--card)" stroke-width="2"/>`;
    });
  }
  function showTip(el) {
    const m = +el.dataset.tip, r = E.forecast(state, m, 1)[0], t = $('#tip'), b = el.getBoundingClientRect();
    t.innerHTML = `<b>${mName(m)}</b>${SERIES.map(([k, n, c]) => `<div><span class="k" style="--c:var(${c})">${n}</span>${money(k === 'saving' ? r.netSaving : r[k])}</div>`).join('')}${r.toBudget + r.toSavings ? `<div><span>استلام جمعيات</span>${money(r.toBudget + r.toSavings)}</div>` : ''}<div><span>رصيد المدخرات</span>${money(r.total)}</div>`;
    t.hidden = false;
    t.style.left = Math.max(8, Math.min(innerWidth - t.offsetWidth - 8, b.left + b.width / 2 - t.offsetWidth / 2)) + 'px';
    t.style.top = Math.max(8, b.top - t.offsetHeight - 8) + 'px';
  }

  /* ---------- item dialog ---------- */
  function monthPick(name, m) {
    const y = Math.floor(m / 12), y0 = Math.min(y, new Date().getFullYear() - 10);
    return `<div class="two"><select name="${name}M" aria-label="الشهر">${MONTHS.map((n, i) => `<option value="${i}" ${i === m % 12 ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <select name="${name}Y" aria-label="السنة">${Array.from({ length: Math.max(y, new Date().getFullYear() + 30) - y0 + 1 }, (_, i) => `<option ${y0 + i === y ? 'selected' : ''}>${y0 + i}</option>`).join('')}</select></div>`;
  }
  function openItem(type, it, preset) {
    const inc = type === 'income';
    const v = it || { name: inc ? 'الراتب' : '', category: E.COMMIT_CATS[0], amount: 0, freq: 'monthly', start: now(), end: null, spread: true, ...preset };
    const d = $('#dlg');
    d.innerHTML = `<form id="item" data-type="${type}" data-id="${it ? it.id : ''}" novalidate>
      <h2>${it ? 'تعديل' : 'إضافة'} ${inc ? 'دخل' : 'التزام'}</h2>
      <label class="f">الاسم<input name="name" maxlength="80" autocomplete="off" value="${esc(v.name)}" ${inc ? '' : 'placeholder="مثال: قسط السيارة"'}></label>
      <div class="two"><label class="f">المبلغ (ر.ع.)<input name="amount" inputmode="decimal" autocomplete="off" value="${v.amount ? v.amount / 1000 : ''}"></label>
      <label class="f">التكرار<select name="freq">${Object.entries(FREQ).map(([k, n]) => `<option value="${k}" ${k === v.freq ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
      ${inc ? '' : `<label class="f">الفئة<select name="category">${[...new Set([...E.COMMIT_CATS, v.category])].map(c => `<option ${c === v.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>`}
      <div class="f"><span id="start-l"></span>${monthPick('start', v.start)}</div>
      <label class="f" data-end>المدة<select name="until"><option value="open">مستمر بدون نهاية</option><option value="count">عدد الدفعات الباقية</option><option value="date" ${v.end != null ? 'selected' : ''}>ينتهي في شهر محدد</option></select></label>
      <label class="f" data-count>عدد الدفعات الباقية من هذا الشهر<input name="count" inputmode="numeric" autocomplete="off" placeholder="مثال: 36 لثلاث سنوات"></label>
      <div class="f" data-date><span>آخر دفعة</span>${monthPick('end', v.end ?? now() + 35)}</div>
      <label class="check" data-spread><input type="checkbox" name="spread" ${v.spread ? 'checked' : ''}><span>جنّب لها جزءًا كل شهر<br><span class="sub">يوزّع المبلغ على الأشهر الباقية بدل أن يُخصم كاملًا من شهر واحد.</span></span></label>
      <label class="check" data-split><input type="checkbox" name="split" checked><span>طبّق المبلغ الجديد من ${mName(now())} فقط<br><span class="sub">تبقى حسابات الأشهر السابقة كما هي.</span></span></label>
      <p class="err" role="alert"></p>
      <div class="end"><button class="btn main">احفظ</button><button type="button" class="btn" data-act="close">إلغاء</button></div></form>`;
    syncItem(); d.showModal();
    const first = d.querySelector(inc && !it ? '[name=amount]' : '[name=name]'); first.focus();
  }
  function openCircle(it) {
    const v = it || { name: '', amount: 0, shares: 1, start: now(), end: now() + 11, payout: now() + 11, payoutTo: 'savings' };
    const d = $('#dlg');
    d.innerHTML = `<form id="jam" data-id="${it ? it.id : ''}" novalidate><h2>${it ? 'تعديل' : 'إضافة'} جمعية</h2>
      <label class="f">اسم الجمعية<input name="name" maxlength="80" autocomplete="off" value="${esc(v.name)}" placeholder="مثال: جمعية العمل"></label>
      <div class="two"><label class="f">قيمة السهم شهريًا (ر.ع.)<input name="share" inputmode="decimal" autocomplete="off" value="${v.amount ? v.amount / v.shares / 1000 : ''}"></label>
      <label class="f">عدد أسهمك<input name="shares" inputmode="numeric" autocomplete="off" value="${v.shares}"></label></div>
      <div class="f"><span>بداية الجمعية</span>${monthPick('start', v.start)}</div>
      <label class="f">مدة الجمعية بالأشهر<input name="count" inputmode="numeric" autocomplete="off" value="${v.end - v.start + 1}"></label>
      <div class="f"><span>شهر استلامك</span>${monthPick('payout', v.payout)}</div>
      <label class="f">أين يذهب مبلغ الاستلام<select name="to"><option value="savings">المدخرات</option><option value="budget" ${v.payoutTo === 'budget' ? 'selected' : ''}>ميزانية شهر الاستلام</option></select></label>
      <p id="jam-sum" aria-live="polite"></p><p class="err" role="alert"></p>
      <div class="end"><button class="btn main">احفظ</button><button type="button" class="btn" data-act="close">إلغاء</button></div></form>`;
    syncCircle(); d.showModal(); d.querySelector('[name=name]').focus();
  }
  const whole = (text, max) => { const n = E.parseMoney(text) / 1000; return Number.isInteger(n) && n >= 1 && n <= max ? n : null; };
  function readCircle(f) {
    const pick = n => +f[n + 'Y'].value * 12 + +f[n + 'M'].value;
    return { share: E.parseMoney(f.share.value), shares: whole(f.shares.value, 100), n: whole(f.count.value, 600), start: pick('start'), payout: pick('payout') };
  }
  function syncCircle() {
    const f = $('#jam'); if (!f) return;
    const c = readCircle(f);
    $('#jam-sum').innerHTML = c.share && c.shares && c.n ? `تستلم <b>${money(c.share * c.shares * c.n)}</b>. آخر قسط ${mName(c.start + c.n - 1)}.` : '';
  }
  function submitCircle(f) {
    const c = readCircle(f), name = f.name.value.trim();
    if (!name) return fail(f, 'اكتب اسم الجمعية.', f.name);
    if (!c.share) return fail(f, 'اكتب قيمة السهم.', f.share);
    if (!c.shares) return fail(f, 'اكتب عدد الأسهم كرقم صحيح.', f.shares);
    if (!c.n) return fail(f, 'اكتب المدة بالأشهر كرقم صحيح.', f.count);
    const end = c.start + c.n - 1;
    if (c.payout < c.start || c.payout > end) return fail(f, `شهر الاستلام يجب أن يكون بين ${mName(c.start)} و${mName(end)}.`, f.payoutM);
    const next = { id: f.dataset.id || uid(), type: 'jamiya', name, category: '', amount: c.share * c.shares, shares: c.shares, freq: 'monthly',
      start: c.start, end, payout: c.payout, payoutTo: f.to.value, spread: false, saveFrom: now(), overrides: {} };
    state.items = f.dataset.id ? state.items.map(i => (i.id === next.id ? next : i)) : [...state.items, next];
    $('#dlg').close(); commit('حُفظت الجمعية');
  }

  function openPay(it) {
    const d = $('#dlg');
    d.innerHTML = `<form id="pay" data-id="${it.id}" novalidate><h2>مبلغ ${esc(it.name)}</h2>
      <label class="f">المبلغ في ${mName(month)} (ر.ع.)<input name="amount" inputmode="decimal" autocomplete="off" value="${E.amountDue(it, month) / 1000}"></label>
      <label class="check"><input type="radio" name="scope" value="one" checked><span>هذا الشهر فقط</span></label>
      ${it.freq === 'monthly' ? `<label class="check"><input type="radio" name="scope" value="on"><span>من ${mName(month)} وكل الأشهر بعده</span></label>` : ''}
      <p class="err" role="alert"></p><div class="end"><button class="btn main">احفظ</button><button type="button" class="btn" data-act="close">إلغاء</button></div></form>`;
    d.showModal(); d.querySelector('[name=amount]').select();
  }
  function submitPay(f) {
    const amount = E.parseMoney(f.amount.value), all = f.querySelector('[name=scope]:checked').value === 'on';
    if (amount == null) return fail(f, 'اكتب مبلغًا صحيحًا، أو 0 إذا لا توجد دفعة هذا الشهر.', f.amount);
    if (all && !amount) return fail(f, 'لإيقاف الالتزام، حدد نهايته من صفحة الدخل والالتزامات.', f.amount);
    snapshot();
    state = all ? E.changeAmount(state, f.dataset.id, amount, month, uid()) : E.setMonthAmount(state, f.dataset.id, amount, month);
    $('#dlg').close(); commit('حُفظ المبلغ', true);
  }

  function syncItem() {
    const f = $('#item'); if (!f) return;
    const q = f.freq.value, set = (s, on) => { const e = f.querySelector(s); if (e) e.hidden = !on; };
    f.querySelector('#start-l').textContent = q === 'monthly' ? 'يبدأ من' : q === 'once' ? 'شهر الدفع' : 'موعد أقرب دفعة';
    set('[data-end]', q !== 'once');
    set('[data-count]', q !== 'once' && f.until.value === 'count');
    set('[data-date]', q !== 'once' && f.until.value === 'date');
    set('[data-spread]', f.dataset.type === 'commitment' && q !== 'monthly');
    const old = state.items.find(i => i.id === f.dataset.id);
    set('[data-split]', canSplit(old, f));
  }
  const canSplit = (old, f) => !!old && old.freq === 'monthly' && f.freq.value === 'monthly' && old.start < now()
    && (old.end == null || old.end >= now()) && E.parseMoney(f.amount.value) !== old.amount;
  function fail(form, msg, field) {
    form.querySelectorAll('[aria-invalid]').forEach(e => e.removeAttribute('aria-invalid'));
    (form.querySelector('.err') || $('#spend-err')).textContent = msg;
    if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); }
  }
  function submitItem(f) {
    const pick = n => +f[n + 'Y'].value * 12 + +f[n + 'M'].value;
    const name = f.name.value.trim(), amount = E.parseMoney(f.amount.value), freq = f.freq.value, start = pick('start');
    // f.name resolves to the input because it shadows the form attribute.
    if (!name) return fail(f, 'اكتب اسمًا.', f.name);
    if (!amount) return fail(f, 'اكتب مبلغًا أكبر من صفر.', f.amount);
    let end = null;
    if (freq !== 'once' && f.until.value === 'date') end = pick('end');
    if (freq !== 'once' && f.until.value === 'count') {
      const n = E.parseMoney(f.count.value) / 1000;
      if (!Number.isInteger(n) || n < 1 || n > 600) return fail(f, 'اكتب عدد الدفعات كرقم صحيح.', f.count);
      const step = E.STEP[freq], first = E.nextDue({ start, freq, end: null }, Math.max(start, now()));
      end = first + (n - 1) * step;
    }
    if (end != null && end < start) return fail(f, 'آخر دفعة يجب أن تكون بعد البداية.');
    const old = state.items.find(i => i.id === f.dataset.id), type = f.dataset.type;
    const next = { id: old ? old.id : uid(), type, name, category: type === 'income' ? '' : f.category.value, amount, freq, start, end,
      spread: type === 'commitment' && freq !== 'monthly' && f.spread.checked, saveFrom: old && old.freq === freq ? old.saveFrom : now(),
      overrides: old && old.freq === freq ? old.overrides : {} };
    if (canSplit(old, f) && f.split.checked) {
      const id = uid();
      state.items = E.splitItem(state.items, old.id, next, now(), id);
      for (const m of Object.keys(state.paid)) if (+m >= now()) state.paid[m] = state.paid[m].map(x => (x === old.id ? id : x));
    } else state.items = old ? state.items.map(i => (i.id === old.id ? next : i)) : [...state.items, next];
    $('#dlg').close(); commit('حُفظ');
  }

  /* ---------- render & events ---------- */
  function renderNotice() {
    const sync = Sync.status();
    $('#sync').textContent = demo ? '' : SYNC_TEXT[sync];
    const stale = !demo && !Sync.repo() && state.items.length && Date.now() - (state.lastBackup || 0) > 30 * 864e5;
    $('#notice').innerHTML = demo ? '<div class="alert"><b>هذه بيانات تجريبية وليست بياناتك.</b><button class="link" data-act="exit-demo">اخرج وابدأ ببياناتي</button></div>'
      : sync === 'conflict' ? '<div class="alert bad"><b>البيانات في GitHub تختلف عن بيانات هذا الجهاز.</b><span>اختر النسخة التي تريد الاحتفاظ بها، وستحل محل الأخرى.</span><button class="btn" data-act="use-remote">استخدم نسخة GitHub</button><button class="btn" data-act="use-local">استخدم نسخة هذا الجهاز</button></div>'
      : broken ? '<div class="alert bad"><b>تعذّرت قراءة بياناتك المحفوظة.</b><span>لم نغيّرها. استعد نسخة احتياطية من الإعدادات.</span></div>'
      : SYNC_HELP[sync] ? `<div class="alert ${sync === 'offline' ? '' : 'bad'}"><span>${SYNC_HELP[sync]}</span><button class="link" data-act="sync-now">حاول الآن</button></div>`
      : stale && tab === 'home' ? `<div class="alert"><span>${state.lastBackup ? 'مر أكثر من 30 يومًا على آخر نسخة احتياطية.' : 'بياناتك محفوظة في هذا المتصفح فقط.'}</span><button class="link" data-act="go-github">احفظها في GitHub</button><button class="link" data-act="export">نزّل نسخة احتياطية</button></div>` : '';
  }
  function render() {
    $('#tabs').innerHTML = Object.entries(TABS).map(([k, n]) => `<button data-tab="${k}" ${k === tab ? 'aria-current="page"' : ''}>${SHORT[k] ? `<span class="long">${n}</span><span class="short">${SHORT[k]}</span>` : n}</button>`).join('');
    renderNotice();
    $('#view').innerHTML = { home, items: itemsView, spends: spendsView, forecast: forecastView, settings: settingsView }[tab]();
    $('#tip').hidden = true;
    drawCharts();
  }
  function go(t) { tab = t; render(); scrollTo(0, 0); $('#view').focus({ preventScroll: true }); }

  function loadDemo() {
    const n = now(), mk = (type, name, amount, freq, start, end, category = '') => ({ id: uid(), type, name, amount: amount * 1000, freq, start, end, category, spread: freq !== 'monthly' && type === 'commitment', saveFrom: n });
    $('#toast').innerHTML = ''; demo = true; state = E.newState(n);
    state.settings.saveValue = 20; state.settings.opening = 500000;
    state.items = [mk('income', 'الراتب', 1000, 'monthly', n, null), mk('commitment', 'قسط السيارة', 150, 'monthly', n, n + 35, 'قرض أو قسط'),
      mk('commitment', 'إيجار', 200, 'monthly', n, null, 'سكن'), mk('commitment', 'هاتف وإنترنت', 35, 'monthly', n, null, 'فواتير'),
      mk('commitment', 'تأمين السيارة', 180, 'yearly', n + 1, null, 'تأمين'),
      { ...mk('jamiya', 'جمعية العمل', 50, 'monthly', n, n + 11), shares: 1, payout: n + 9, payoutTo: 'savings' }];
    state.spends = [['مطاعم وقهوة', 12.5], ['وقود ومواصلات', 15], ['بقالة', 38.25]].map(([category, a]) => ({ id: uid(), category, amount: a * 1000, date: today(), note: '' }));
    month = n; go('home');
  }
  function exportData() {
    if (demo) return toast('هذه بيانات تجريبية. اخرج منها أولًا');
    if (broken) return toast('لا توجد بيانات سليمة لتنزيلها');
    state.lastBackup = Date.now();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
    a.download = `masareef-backup-${today()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    commit('نُزّلت النسخة الاحتياطية');
  }
  async function importData(file) {
    let next;
    try { next = E.clean(JSON.parse(await file.text())); } catch { return toast('الملف ليس نسخة احتياطية صالحة. لم يتغير شيء'); }
    if (!demo && (state.items.length || broken) && !confirm('سيحل الملف محل بياناتك الحالية. هل تريد المتابعة؟')) return;
    demo = false; broken = false; state = next; month = Math.max(now(), state.settings.planStart); commit('استُعيدت بياناتك');
  }

  const ACT = {
    prev() { month--; render(); }, next() { month++; render(); }, today() { month = now(); render(); },
    'add-income': () => openItem('income'), 'add-commitment': () => openItem('commitment'),
    'add-jamiya': () => openCircle(),
    'add-big': () => openItem('commitment', null, { freq: 'yearly', start: now() + 1, category: 'تأمين' }),
    'go-spend'() { go('spends'); $('#spend').amount.focus(); },
    close: () => $('#dlg').close(), demo: loadDemo,
    'exit-demo'() { demo = false; load(); month = Math.max(now(), state.settings.planStart); go('home'); Sync.run(); },
    'go-github'() { go('settings'); $('#gh').scrollIntoView(); },
    'sync-now': () => Sync.run(),
    'sync-off'() { if (confirm('سيُحذف المفتاح من هذا الجهاز ويتوقف الحفظ في GitHub. بياناتك تبقى هنا وفي GitHub. هل تريد المتابعة؟')) { Sync.disconnect(); render(); } },
    'use-remote': () => Sync.resolve(true), 'use-local': () => Sync.resolve(false),
    export: exportData, import: () => $('#file').click(),
    wipe() {
      if (demo) return toast('هذه بيانات تجريبية. اخرج منها أولًا');
      if (!confirm(Sync.repo() ? 'سيُحذف كل دخلك والتزاماتك ومصاريفك من هذا الجهاز ومن ملف GitHub الحالي. النسخ السابقة تبقى في سجل GitHub. هل تريد المتابعة؟' : 'سيُحذف كل دخلك والتزاماتك ومصاريفك من هذا المتصفح ولا يمكن التراجع. هل تريد المتابعة؟')) return;
      broken = false; state = E.newState(now()); month = now(); commit('مُسحت البيانات');
    },
    undo() { if (undo) { state = JSON.parse(undo); undo = null; $('#toast').innerHTML = ''; commit(); } },
  };

  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.tab) go(d.tab);
    else if (d.act) ACT[d.act]();
    else if (d.edit) { const it = state.items.find(i => i.id === d.edit); it.type === 'jamiya' ? openCircle(it) : openItem(it.type, it); }
    else if (d.pay) openPay(state.items.find(i => i.id === d.pay));
    else if (d.del) { snapshot(); state.items = state.items.filter(i => i.id !== d.del); commit('حُذف البند', true); }
    else if (d.delspend) { snapshot(); state.spends = state.spends.filter(s => s.id !== d.delspend); commit('حُذف المصروف', true); }
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.paid) {
      const set = new Set(state.paid[month] || []); t.checked ? set.add(t.dataset.paid) : set.delete(t.dataset.paid);
      state.paid[month] = [...set]; const id = t.dataset.paid; commit(); document.querySelector(`[data-paid="${id}"]`)?.focus({ preventScroll: true });
    } else if (t.id === 'span') { span = +t.value; render(); $('#span').focus(); }
    else if (t.id === 'file' && t.files[0]) { importData(t.files[0]); t.value = ''; }
    else if (t.form?.id === 'goal' && t.name === 'mode') { $('#goal-unit').textContent = t.value === 'percent' ? 'النسبة %' : 'المبلغ (ر.ع.)'; t.form.value.value = ''; }
    else { syncItem(); syncCircle(); }
  });
  document.addEventListener('input', e => {
    const f = e.target.form; if (!f) return;
    if (e.target.hasAttribute('aria-invalid')) { e.target.removeAttribute('aria-invalid'); (f.querySelector('.err') || $('#spend-err')).textContent = ''; }
    if (f.id === 'item') syncItem();
    if (f.id === 'jam') syncCircle();
  });
  document.addEventListener('submit', e => {
    e.preventDefault(); const f = e.target;
    if (f.id === 'item') submitItem(f);
    if (f.id === 'ghf') submitGithub(f);
    if (f.id === 'jam') submitCircle(f);
    if (f.id === 'pay') submitPay(f);
    if (f.id === 'amounts') submitAmounts(f);
    if (f.id === 'spend') {
      const amount = E.parseMoney(f.amount.value), date = f.date.value;
      if (!amount) return fail(f, 'اكتب مبلغًا أكبر من صفر.', f.amount);
      if (!date || E.monthOfISO(date) < state.settings.planStart) return fail(f, `اختر تاريخًا من ${mName(state.settings.planStart)} أو بعده.`, f.date);
      state.spends.push({ id: uid(), amount, category: f.category.value, date, note: f.note.value.trim() });
      month = E.monthOfISO(date); commit('أُضيف المصروف'); $('#spend').amount.focus();
    }
    if (f.id === 'goal') {
      const mode = f.mode.value, v = E.parseMoney(f.value.value), opening = E.parseMoney(f.opening.value);
      if (v == null || (mode === 'percent' && v > 100000)) return fail(f, mode === 'percent' ? 'اكتب نسبة بين 0 و100.' : 'اكتب مبلغًا صحيحًا.', f.value);
      if (opening == null) return fail(f, 'اكتب رصيد المدخرات، أو 0.', f.opening);
      Object.assign(state.settings, { saveMode: mode, saveValue: mode === 'percent' ? v / 1000 : v, opening }); commit('حُفظ الهدف');
    }
  });
  const tipOn = e => { const h = e.target.closest?.('[data-tip]'); if (h) showTip(h); else $('#tip').hidden = true; };
  document.addEventListener('pointerover', tipOn); document.addEventListener('focusin', tipOn);
  document.addEventListener('scroll', () => { $('#tip').hidden = true; }, true);
  document.addEventListener('keydown', e => {
    const h = e.target.closest?.('[data-tip]'); if (!h) return;
    const s = e.key === 'ArrowRight' ? 'nextElementSibling' : e.key === 'ArrowLeft' ? 'previousElementSibling' : null;
    if (s && h[s]?.dataset.tip) { e.preventDefault(); h[s].focus(); }
  });
  addEventListener('storage', e => { if (e.key === KEY && !demo) { load(); if (!$('#dlg').open) render(); } });
  let rt, rw = innerWidth; addEventListener('resize', () => { if (innerWidth === rw) return; rw = innerWidth; clearTimeout(rt); rt = setTimeout(drawCharts, 120); });

  // Text typed but not yet saved must survive a background sync.
  const typing = () => $('#dlg').open || [...document.querySelectorAll('#view form:not(#ghf) input')].some(i => i.type !== 'date' && i.value !== i.defaultValue);
  load(); month = Math.max(now(), state.settings.planStart); render();
  Sync.init({
    get: () => state, paused: () => demo, canApply: () => !typing(), status: renderNotice,
    apply(next) {
      state = next; broken = false; undo = null; month = Math.max(month, state.settings.planStart);
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { toast('تعذّر الحفظ في هذا المتصفح'); }
      render();
    },
  });
})();
