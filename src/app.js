(() => {
  const E = Engine, KEY = 'masareef.v1';
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const FREQ = { monthly: 'شهري', weekly: 'أسبوعي', quarterly: 'كل 3 أشهر', semiannual: 'كل 6 أشهر', yearly: 'سنوي', once: 'مرة واحدة' };
  const icon = d => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const TABS = { spend: ['المصروف', 'M12 5v14M5 12h14'], summary: ['الملخص', 'M5 20v-7M12 20V4M19 20v-10'],
    settings: ['الإعدادات', 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5'] };
  const SERIES = [['fixed', 'التزامات الشهر', '--c-fixed'], ['setAside', 'تجنيب لدفعات قادمة', '--c-reserve'],
    ['saving', 'ادخار', '--c-save'], ['personal', 'مصروف شخصي', '--c-spend']];

  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const calMonth = () => E.monthOf(new Date());
  const today = () => iso(calMonth(), new Date().getDate());
  // `cycle` is today's budget month, `now` the same but never before the plan starts.
  const cycle = () => E.cycleOf(today(), state.settings.payDay);
  const now = () => Math.max(cycle(), state.settings.planStart);
  const firstMonth = () => Math.min(cycle(), state.settings.planStart);
  const pad = n => String(n).padStart(2, '0');
  const iso = (m, d) => `${Math.floor(m / 12)}-${pad(m % 12 + 1)}-${pad(d)}`;
  const mName = m => `${MONTHS[m % 12]} ${Math.floor(m / 12)}`;
  const plain = v => (v / 1000).toLocaleString('en-US', { minimumFractionDigits: v % 1000 ? 3 : 0, maximumFractionDigits: 3 }).replace('-', '\u2212');
  const money = v => `<span class="num"><bdi dir="ltr">${plain(v)}</bdi><span class="cur">ر.ع.</span></span>`;
  // Arabic count agreement: 1, 2, 3-10, 11+.
  const count = (n, one, two, few, many) => (n === 1 ? one : n === 2 ? two : n % 100 >= 3 && n % 100 <= 10 ? `${n} ${few}` : `${n} ${many}`);
  const months = n => count(n, 'شهر واحد', 'شهران', 'أشهر', 'شهرًا');
  const days = n => count(n, 'يوم واحد', 'يومان', 'أيام', 'يومًا');

  let state, demo = false, broken = false, tab = 'spend', category = E.SPEND_CATS[0], month, span = 12, opened = new Set(), undo = null, toastTimer;

  function load() {
    broken = false;
    try {
      const raw = localStorage.getItem(KEY);
      state = raw ? E.clean(JSON.parse(raw)) : E.newState(calMonth());
    } catch { broken = true; state = E.newState(calMonth()); }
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
  const monthNav = h => `<div class="month">
    <button class="btn icon" data-act="prev" aria-label="الشهر السابق" ${month <= (tab === 'spend' ? firstMonth() : state.settings.planStart) ? 'disabled' : ''}>${arrow('M7 4l6 6-6 6')}</button>
    <${h}>${mName(month)}</${h}>
    <button class="btn icon" data-act="next" aria-label="الشهر التالي">${arrow('M13 4l-6 6 6 6')}</button>
    ${month !== (tab === 'spend' ? cycle() : now()) ? '<button class="link" data-act="today">الشهر الحالي</button>' : ''}</div>`;
  const fold = (id, title, body) => `<details class="card" id="${id}" ${opened.has(id) ? 'open' : ''}><summary><h2>${title}</h2></summary>${body}</details>`;

  function welcome() {
    return `<section class="card"><h1>ابدأ بثلاثة أشياء</h1>
      <ol class="steps"><li>أضف راتبك.</li><li>أضف التزاماتك وجمعياتك.</li><li>حدد كم تريد أن تدّخر.</li></ol>
      <p>تُدخلها مرة واحدة في الإعدادات، وبعدها تسجّل مصروفك فقط.</p>
      <div class="end" style="flex-wrap:wrap"><button class="btn main" data-act="add-income">أضف الراتب</button><button class="btn" data-act="demo">شاهد مثالًا</button>
      ${Sync.repo() ? '' : '<button class="link" data-act="go-github">عندي بيانات محفوظة في GitHub</button>'}</div></section>`;
  }

  // Whole percentages that always total 100 (largest remainder).
  function shares(vals) {
    const sum = vals.reduce((a, b) => a + b, 0); if (!sum) return vals.map(() => 0);
    const raw = vals.map(v => v / sum * 100), out = raw.map(Math.floor);
    let left = 100 - out.reduce((a, b) => a + b, 0);
    raw.map((v, i) => [v - out[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
    return out;
  }

  const dayName = iso => `${+iso.slice(8)} ${MONTHS[+iso.slice(5, 7) - 1]}`;
  const paydayField = () => `<label class="f" style="margin-top:12px">يوم نزول الراتب<select id="payday"><option value="" ${state.settings.payDay ? 'hidden' : 'selected'}>اختر اليوم</option>${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}" ${state.settings.payDay === i + 1 ? 'selected' : ''}>${i === 30 ? 'آخر يوم في الشهر' : `يوم ${i + 1}`}</option>`).join('')}</select></label>`;
  const range = m => { const pay = state.settings.payDay; return pay > 1 ? `من ${dayName(E.isoOf(E.startOf(m, pay)))} إلى ${dayName(E.isoOf(E.startOf(m + 1, pay) - 1))}` : ''; };
  function todayCard(d) {
    if (d.waiting) return `<section class="card"><h2>راتبك ينزل بعد</h2><div class="big">${d.waiting === 2 ? 'يومين' : days(d.waiting)}</div>
      <p>يوم ${dayName(d.start)}. بعدها يكون حدك اليومي <b>${money(d.base)}</b>.</p><p class="sub" style="margin-top:6px">ما تسجله قبل الراتب لا يُخصم من ميزانيته.</p></section>`;
    const used = d.limit > 0 ? Math.min(100, d.spent / d.limit * 100) : d.spent || d.limit < 0 ? 100 : 0;
    return `<section class="card"><h2>${d.left < 0 ? 'تجاوزت حد اليوم بمقدار' : 'تقدر تصرف اليوم'}</h2>
      <div class="big ${d.left < 0 ? 'neg' : ''}">${money(Math.abs(d.left))}</div>
      <div class="meter ${d.left < 0 ? 'over' : ''}" role="img" aria-label="صُرف ${Math.round(used)}% من حد اليوم"><i style="width:${used}%"></i></div>
      <div class="sum"><div><span>حدك لليوم الواحد</span>${money(d.base)}</div>
      ${Math.abs(d.carried) > 1 ? `<div><span>${d.carried > 0 ? 'باقي من الأيام السابقة' : 'تجاوز من الأيام السابقة'}</span>${money(d.carried)}</div>` : ''}
      <div><span>صرفت اليوم</span>${money(d.spent)}</div>
      <div class="total"><span>${hasIncome() ? 'باقي حتى الراتب القادم' : 'باقي حتى بداية الشهر القادم'}<br><span class="sub" style="font-weight:400">${dayName(d.next)}، ${count(d.daysLeft, 'اليوم آخر يوم', 'يومان مع اليوم', 'أيام مع اليوم', 'يومًا مع اليوم')}</span></span>${money(d.remaining)}</div></div>
      ${d.left < 0 ? '<p class="sub">الزيادة تُخصم من حد الأيام القادمة.</p>' : ''}</section>`;
  }

  /* 1. Spending: the only page needed day to day */
  function spendView() {
    if (!state.items.length) return welcome();
    const t = today(), sum = l => l.reduce((a, s) => a + s.amount, 0), list = E.plan(state, month).spends, byDay = {};
    for (const s of list) (byDay[s.date] ||= []).push(s);
    return `${state.settings.payDay || !hasIncome() ? '' : `<section class="card"><h2>متى ينزل راتبك؟</h2><p class="sub">يبدأ حسابك من هذا اليوم حتى الراتب التالي.</p>${paydayField()}</section>`}
    ${hasIncome() || E.plan(state, cycle()).income ? todayCard(E.daily(state, t)) : `<section class="card"><h2>صرفت اليوم</h2><div class="big">${money(sum(state.spends.filter(s => s.date === t)))}</div>
      <div class="sum"><div class="total"><span>صرفت في ${mName(cycle())}</span>${money(E.plan(state, cycle()).spent)}</div></div><p class="sub">يظهر حدك اليومي بعد إضافة الراتب.</p></section>`}
    <section class="card"><h2>كم صرفت؟</h2><form id="spend" novalidate>
      <label class="f amount"><span class="vh">المبلغ</span><input name="amount" inputmode="decimal" autocomplete="off" placeholder="0"><span aria-hidden="true">ر.ع.</span></label>
      <fieldset class="chips"><legend class="vh">على ماذا</legend>${E.SPEND_CATS.map(c => `<label><input type="radio" name="category" value="${c}" ${c === category ? 'checked' : ''}><span>${c}</span></label>`).join('')}</fieldset>
      <p class="err" id="spend-err" role="alert"></p><button class="btn main wide">سجّل المصروف</button>
      ${state.items.some(i => i.type === 'commitment') ? '<p class="sub">لا تسجّل هنا ما أضفته في الالتزامات والمصاريف الثابتة، فهو مخصوم مسبقًا.</p>' : ''}
      <details class="more" id="more" ${opened.has('more') ? 'open' : ''}><summary>تاريخ آخر أو ملاحظة</summary><div class="two">
        <label class="f">التاريخ<input type="date" name="date" value="${t}" min="${E.isoOf(E.startOf(firstMonth(), state.settings.payDay))}"></label>
        <label class="f">ملاحظة<input name="note" maxlength="80" autocomplete="off"></label></div></details>
      </form></section>
    <section class="card"><div class="head"><h2>مصاريفك كل يوم</h2>${monthNav('h3')}</div><p class="sub">${range(month)}</p>
      ${list.length ? Object.keys(byDay).sort().reverse().map(d => `<div class="day"><h3><span>${d === t ? 'اليوم' : dayName(d)}</span>${money(sum(byDay[d]))}</h3><ul class="list">${byDay[d].map(s => `<li><span class="grow">${esc(s.category)}${s.note ? `<br><span class="sub">${esc(s.note)}</span>` : ''}</span>${money(s.amount)}<button class="link" data-delspend="${s.id}" aria-label="حذف مصروف ${esc(s.category)}">حذف</button></li>`).join('')}</ul></div>`).join('')
        : '<p class="empty">لا توجد مصاريف مسجلة في هذا الشهر.</p>'}</section>`;
  }

  /* 2. Summary: results only */
  function eventRow(e) {
    const n = esc(e.item.name);
    const [title, sub] = e.kind === 'get' ? [`تستلم من «${n}»`, e.item.payoutTo === 'budget' ? 'يدخل ميزانية الشهر' : 'يذهب إلى المدخرات']
      : e.kind === 'pay' ? [`تدفع ${n}`, e.add && E.plan(state, month).income ? `نجنّب لها ${money(e.add)} هذا الشهر، والمجموع ${money(e.held)}` : '']
      : [`ينتهي ${n}`, `يتوفر لك ${money(e.amount)} ${e.item.freq === 'weekly' ? 'أسبوعيًا' : 'شهريًا'}`];
    return `<li><span class="when">${MONTHS[e.at % 12]}<br><span class="sub">${Math.floor(e.at / 12)}</span></span><span class="grow">${title}${sub ? `<br><span class="sub">${sub}</span>` : ''}</span>${e.kind === 'end' ? '' : money(e.amount)}</li>`;
  }
  // A salary is income that repeats. One-off income only counts in its own month.
  const hasIncome = () => state.items.some(i => i.type === 'income' && i.freq !== 'once');
  const dueIn = m => E.plan(state, m).payments.reduce((a, x) => a + x.amount, 0);
  // Twelve months at a time, starting from the current one.
  function yearCard() {
    const from = now() + Math.floor((month - now()) / 12) * 12, all = Array.from({ length: 12 }, (_, i) => from + i).filter(m => m >= state.settings.planStart);
    const gets = m => state.items.some(i => i.type === 'jamiya' && E.payoutIn(i, m));
    return `<section class="card" id="year"><div class="head"><h1>التزاماتك كل شهر</h1><div class="month">
      <button class="btn icon" data-act="prevYear" aria-label="الأشهر السابقة" ${from <= state.settings.planStart ? 'disabled' : ''}>${arrow('M7 4l6 6-6 6')}</button>
      <button class="btn icon" data-act="nextYear" aria-label="الأشهر التالية">${arrow('M13 4l-6 6 6 6')}</button></div></div>
      <p class="sub">اضغط على الشهر لترى تفاصيله. المبالغ بالريال.</p>
      <div class="cal">${all.map(m => `<button data-month="${m}" ${m === month ? 'aria-current="date"' : ''}><span>${MONTHS[m % 12]}</span><b class="num">${plain(dueIn(m))}</b><small>${m === now() ? 'الشهر الحالي' : Math.floor(m / 12)}</small>${gets(m) ? '<i title="تستلم جمعية"></i><span class="vh">، تستلم جمعية</span>' : ''}</button>`).join('')}</div>
      ${all.some(gets) ? '<p class="sub cal-key"><i></i>شهر تستلم فيه جمعية</p>' : ''}</section>`;
  }
  function summaryView() {
    if (!state.items.length) return welcome();
    const p = E.plan(state, month), paid = state.paid[month] || [];
    const unpaid = p.payments.filter(x => !paid.includes(x.item.id)).reduce((a, x) => a + x.amount, 0);
    const total = dueIn(month), ahead = E.events(state, month), got = state.items.filter(i => i.type === 'jamiya' && E.payoutIn(i, month));
    const incomes = state.items.filter(i => i.type === 'income' && E.nextDue(i, month) === month);
    let alert = '';
    if (!hasIncome()) alert = '';
    else if (!p.income) alert = '<div class="alert"><b>لا يوجد دخل مسجل في هذا الشهر.</b> <button class="link" data-act="add-income">أضف دخلًا</button></div>';
    else if (p.available < 0) alert = `<div class="alert bad"><b>عجز ${money(-p.available)}</b><span>التزامات هذا الشهر أكبر من دخله، والفرق محسوب من مدخراتك.</span></div>`;
    else if (p.saving < p.target) alert = `<div class="alert"><b>هدف الادخار لا يتحقق هذا الشهر.</b><span>المتاح بعد الالتزامات ${money(p.available)} والهدف ${money(p.target)}.</span></div>`;
    const shown = SERIES.map(([k, n, c]) => ({ n, c, last: k === (p.setAside ? 'setAside' : 'fixed'), v: Math.max(0, p[k]), real: k === 'saving' ? p.netSaving : p[k] }));
    shares(shown.map(s => s.v)).forEach((pct, i) => { shown[i].pct = pct; });
    const cats = {}; for (const s of p.spends) cats[s.category] = (cats[s.category] || 0) + s.amount;
    const rows = Object.entries(cats).sort((a, b) => b[1] - a[1]);
    return `${yearCard()}${alert}
    ${got.map(i => `<div class="alert good"><b>تستلم هذا الشهر ${money(E.payoutIn(i, month))} من «${esc(i.name)}»</b><span>${i.payoutTo === 'budget' ? 'أُضيف المبلغ إلى ميزانية الشهر.' : 'أُضيف المبلغ إلى رصيد مدخراتك.'}</span></div>`).join('')}
    <section class="card" id="due"><h2>مطلوب منك في ${mName(month)}</h2><p class="sub">${range(month)}</p>
      <div class="big">${money(total)}</div>
      ${p.payments.length ? `<p class="sub">${unpaid === total ? count(p.payments.length, 'دفعة واحدة', 'دفعتان', 'دفعات', 'دفعة') : unpaid ? `باقي للدفع ${money(unpaid)}` : 'دفعت كل التزامات الشهر'}</p><ul class="list">${p.payments.map(x => {
      const d = paid.includes(x.item.id), sub = x.fromReserve ? (p.income ? 'من المبلغ المجنّب' : '') : x.item.type === 'jamiya' ? 'قسط جمعية' : x.amount !== E.usual(x.item, month, state.settings.payDay) ? `المعتاد ${money(E.usual(x.item, month, state.settings.payDay))}` : x.item.freq === 'weekly' ? `${count(E.weeksIn(x.item.weekday, month, state.settings.payDay), '', '', 'مرات', '')} في الشهر، كل مرة ${money(x.item.amount)}` : '';
      return `<li class="${d ? 'done' : ''}"><label><input type="checkbox" data-paid="${x.item.id}" ${d ? 'checked' : ''}><span class="grow"><span class="nm">${esc(x.item.name)}</span>${sub ? `<br><span class="sub">${sub}</span>` : ''}</span></label>${money(x.amount)}${x.item.type === 'commitment' && !x.fromReserve ? `<button class="link" data-pay="${x.item.id}" aria-label="تعديل مبلغ ${esc(x.item.name)}">تعديل</button>` : ''}</li>`;
    }).join('')}</ul>` : '<p class="empty">لا توجد التزامات في هذا الشهر.</p>'}
      <button class="btn wide" style="margin-top:12px" data-act="add-here">أضف التزامًا يبدأ من ${mName(month)}</button>
      ${hasIncome() ? '' : '<p class="sub" style="margin-top:12px">عندما تعرف راتبك، أضفه من الإعدادات ليظهر كم يبقى لك بعد الالتزامات.</p>'}</section>
    ${p.income ? `<section class="card"><h2>أين يذهب دخلك</h2>
      <div class="split" aria-hidden="true">${shown.filter(s => s.v).map(s => `<span style="--c:var(${s.c});flex:${s.pct || 1} 0 0">${s.pct >= 12 ? s.pct + '%' : ''}</span>`).join('')}</div>
      <div class="sum"><div class="total"><span>الدخل${incomes.length === 1 ? ` <button class="link" data-pay="${incomes[0].id}" aria-label="تعديل دخل هذا الشهر">تعديل</button>` : ''}</span>${money(p.income)}</div>${p.toBudget ? `<div><span class="sub">منه استلام جمعية</span>${money(p.toBudget)}</div>` : ''}
      ${shown.filter(s => s.v || s.real || s.c !== '--c-reserve').map(s => `<div><span class="k" style="--c:var(${s.c})">${s.n}</span><span class="${s.real < 0 ? 'neg' : ''}">${money(s.real)}</span></div>${s.last ? `<div class="total"><span>يبقى بعد الالتزامات</span><span class="${p.available < 0 ? 'neg' : ''}">${money(p.available)}</span></div>` : ''}`).join('')}</div>
      ${p.spent > p.personal ? `<p class="sub">تجاوزت مصروفك بمقدار ${money(p.spent - p.personal)}، وخُصم من الادخار.</p>` : ''}</section>` : ''}
    ${ahead.length ? `<section class="card"><h2>القادم</h2><ul class="list">${ahead.slice(0, 5).map(eventRow).join('')}</ul>${ahead.length > 5 ? `<details class="more" id="ahead" ${opened.has('ahead') ? 'open' : ''}><summary>عرض الباقي (${ahead.length - 5})</summary><ul class="list">${ahead.slice(5).map(eventRow).join('')}</ul></details>` : ''}</section>` : ''}
    ${rows.length ? `<section class="card"><h2>على ماذا صرفت</h2><ul class="list">${rows.map(([c, v]) => `<li style="flex-wrap:wrap;gap:6px 12px"><span class="grow">${esc(c)}</span>${money(v)}<span class="meter" style="flex:0 0 100%;margin:0"><i style="width:${v / rows[0][1] * 100}%"></i></span></li>`).join('')}</ul></section>` : ''}
    ${hasIncome() ? '<button class="btn wide" data-act="go-forecast">شاهد مدخراتك في السنوات القادمة</button>' : ''}`;
  }

  function forecastView() {
    const rows = E.forecast(state, now(), span), last = rows.at(-1);
    const pay = r => r.toBudget + r.toSavings, circ = rows.some(pay);
    const tight = rows.reduce((a, r) => (r.available < a.available ? r : a));
    return `<div><button class="link" data-act="back">رجوع إلى الملخص</button></div>
    <div class="head"><h1>السنوات القادمة</h1><label class="f">المدة<select id="span">${[12, 24, 36, 60].map(n => `<option value="${n}" ${n === span ? 'selected' : ''}>${n === 12 ? 'سنة' : n === 24 ? 'سنتان' : n / 12 + ' سنوات'}</option>`).join('')}</select></label></div>
    <section class="card"><h2>مدخراتك في ${mName(last.m)}</h2><div class="big ${last.total < 0 ? 'neg' : ''}">${money(last.total)}</div>
      <p class="sub">إذا التزمت بالخطة. أضيق شهر عليك ${mName(tight.m)}، يبقى فيه ${money(tight.available)} بعد الالتزامات.</p><div class="chart" id="c2"></div></section>
    <section class="card"><h2>توزيع الدخل كل شهر</h2><p class="sub">ر.ع. شهريًا</p><div class="legend" style="margin-top:8px">${SERIES.map(s => `<span class="k" style="--c:var(${s[2]})">${s[1]}</span>`).join('')}</div><div class="chart" id="c1"></div></section>
    ${fold('table', 'الأرقام شهرًا بشهر', `<div class="scroll" tabindex="0" role="region" aria-label="جدول تفاصيل الأشهر"><table><thead><tr><th>الشهر</th><th>الدخل</th><th>الالتزامات</th><th>التجنيب</th><th>الادخار</th><th>المصروف الشخصي</th>${circ ? '<th>استلام جمعيات</th>' : ''}<th>رصيد المدخرات</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td>${mName(r.m)}</td>${[r.income, r.fixed, r.setAside, r.netSaving, r.personal, ...(circ ? [pay(r)] : []), r.total].map(v => `<td class="${v < 0 ? 'neg' : ''}"><span class="num"><bdi dir="ltr">${plain(v)}</bdi></span></td>`).join('')}</tr>`).join('')}</tbody></table></div>`)}`;
  }

  /* 3. Settings: everything entered once */
  function period(it) {
    if (it.freq === 'once') return `مرة واحدة، ${mName(it.start)}`;
    const end = it.end != null ? `حتى ${mName(it.end)}` : '';
    const due = !E.everyMonth(it) ? E.nextDue(it, now()) : it.start > now() ? it.start : null;
    return [it.freq === 'weekly' ? `كل يوم ${DAYS[it.weekday].slice(2)}` : FREQ[it.freq], due != null ? `${E.everyMonth(it) ? 'من' : 'القادم'} ${mName(due)}` : '', end].filter(Boolean).join('، ');
  }
  function circleText(it) {
    const got = it.payouts.filter(m => m < now()).length, next = it.payouts.filter(m => m >= now()).sort((a, b) => a - b)[0];
    const text = it.shares === 1 ? 'سهم واحد' : count(it.shares, '', 'سهمان', 'أسهم', 'سهمًا');
    return `${text}، ${got ? `استلمت ${got} من ${it.shares}${next != null ? '، ' : ''}` : ''}${next != null ? `الاستلام القادم ${mName(next)}` : ''}`;
  }
  const isOver = it => (it.freq === 'once' ? it.start : it.end ?? Infinity) < now();
  const itemRow = i => `<li><button class="row" data-edit="${i.id}"><span class="grow"><b>${esc(i.name)}</b><br><span class="sub">${i.type === 'jamiya' ? circleText(i) : period(i)}</span></span>${money(i.amount)}${arrow('M13 4l-6 6 6 6')}</button></li>`;
  function itemCard(type, title, add, empty) {
    const all = state.items.filter(i => i.type === type).sort((a, b) => a.start - b.start || b.amount - a.amount), list = all.filter(i => !isOver(i)), old = all.filter(isOver);
    return `<section class="card" id="s-${type}"><div class="head"><h2>${title}</h2><button class="btn" data-act="add-${type}">${add}</button></div>
      ${type === 'income' ? paydayField() : ''}
      ${list.length ? `<ul class="list">${list.map(itemRow).join('')}</ul>` : `<p class="empty">${empty}</p>`}
      ${old.length ? `<details class="more" id="old-${type}" ${opened.has('old-' + type) ? 'open' : ''}><summary>المنتهية (${old.length})</summary><ul class="list">${old.map(itemRow).join('')}</ul></details>` : ''}</section>`;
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
    if (repo) return `<p class="sub">بياناتك تُحفظ تلقائيًا في <bdi dir="ltr">${esc(repo)}</bdi>، في الملف <bdi dir="ltr">data/masareef.json</bdi>. كل حفظ يبقى في سجل الـ repository.</p>
      <div class="end" style="flex-wrap:wrap"><button class="btn main" data-act="sync-now">زامن الآن</button><button class="btn" data-act="sync-off">افصل هذا الجهاز</button></div>`;
    return `<p class="sub">احفظ بياناتك في repository خاص بك، وافتحها من أي جهاز تربطه.</p>
      <ol class="steps"><li>افتح <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">صفحة إنشاء المفتاح</a> في GitHub.</li>
      <li>في Repository access اختر Only select repositories، ثم الـ repository الخاص بك فقط.</li>
      <li>في Permissions أضف Contents، واختر Read and write.</li><li>أنشئ المفتاح والصقه هنا.</li></ol>
      <form id="ghf" novalidate style="display:grid;gap:14px;max-width:520px"><label class="f">اسم الـ repository<input name="repo" dir="ltr" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="owner/repository"></label>
      <label class="f">المفتاح<input name="key" type="password" dir="ltr" autocomplete="off"></label>
      <p class="sub">المفتاح يبقى في هذا المتصفح فقط. لا ترسله لأي شخص ولا تكتبه في محادثة.</p>
      <p class="err" role="alert"></p><div><button class="btn main">اربط واحفظ</button></div></form>`;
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
    return `<h1>الإعدادات</h1>
    ${itemCard('income', 'الراتب والدخل', 'أضف دخلًا', 'أضف راتبك الشهري.')}
    ${itemCard('commitment', 'الالتزامات والمصاريف الثابتة', 'أضف', 'الأقساط والإيجار وفاتورة الهاتف وبترول كل أسبوع والتأمين.')}
    ${itemCard('jamiya', 'الجمعيات', 'أضف جمعية', 'كل جمعية بأسهمها وشهر استلام كل سهم.')}
    <section class="card"><h2>هدف الادخار</h2><form id="goal" novalidate style="display:grid;gap:14px;max-width:520px;margin-top:12px">
      <div class="two"><label class="f">كم تدّخر كل شهر<input name="value" inputmode="decimal" autocomplete="off" value="${pc ? s.saveValue : s.saveValue / 1000}"></label>
      <label class="f">الوحدة<select name="mode"><option value="percent" ${pc ? 'selected' : ''}>% من الدخل</option><option value="fixed" ${pc ? '' : 'selected'}>ر.ع. ثابتة</option></select></label></div>
      <label class="f">مدخراتك في بداية ${mName(s.planStart)} (ر.ع.)<input name="opening" inputmode="decimal" autocomplete="off" value="${s.opening / 1000}"></label>
      <p class="err" role="alert"></p><div><button class="btn main">احفظ الهدف</button></div></form></section>
    ${fold('gh', 'الحفظ في GitHub', githubCard())}
    ${fold('backup', 'نسخة احتياطية ومسح البيانات', `<p class="sub">${Sync.repo() ? 'بياناتك محفوظة في GitHub وفي هذا المتصفح. النسخة هنا ملف إضافي تحتفظ به.' : 'بياناتك محفوظة في هذا المتصفح فقط. مسح بيانات المتصفح يحذفها.'}
      ${state.lastBackup ? `آخر نسخة: ${new Date(state.lastBackup).getDate()} ${mName(E.monthOf(new Date(state.lastBackup)))}` : ''}</p>
      <div class="end" style="flex-wrap:wrap"><button class="btn main" data-act="export">نزّل نسخة احتياطية</button><button class="btn" data-act="import">استعد من ملف</button><button class="btn" data-act="wipe">امسح كل البيانات</button></div>
      <input type="file" id="file" accept=".json,application/json" hidden>`)}
    ${fold('how', 'كيف تُحسب الأرقام', `<ul style="margin:8px 0 0;padding-inline-start:20px">
      <li>المصروف الشخصي = الدخل − الالتزامات − التجنيب − الادخار.</li><li>التجنيب: الدفعة المتباعدة مثل التأمين تُقسّم على الأشهر الباقية حتى موعدها.</li>
      <li>إذا لم يكفِ المتاح لهدف الادخار، يذهب المتاح كله للادخار.</li>
      <li>الشهر يبدأ من يوم نزول الراتب حتى اليوم الذي قبل الراتب التالي.</li><li>الحد اليومي = المتبقي ÷ الأيام حتى الراتب القادم. ما لا تصرفه اليوم يُضاف إلى الغد، وما تتجاوزه يُخصم منه.</li>
      <li>كل سهم في الجمعية تستلم عنه: قيمة السهم × عدد أشهر الجمعية.</li><li>إذا تجاوزت مصروفك يُخصم الفرق من الادخار. وإذا بقي منه شيء فلا يُضاف تلقائيًا إلى المدخرات.</li></ul>`)}`;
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
  const del = it => (it ? `<button type="button" class="link danger" data-del="${it.id}">حذف</button>` : '');
  function openItem(type, it, start = now()) {
    const inc = type === 'income';
    const v = it || { name: inc ? 'الراتب' : '', amount: 0, freq: 'monthly', start, end: null, spread: true };
    const d = $('#dlg');
    d.innerHTML = `<form id="item" data-type="${type}" data-id="${it ? it.id : ''}" novalidate>
      <h2>${it ? 'تعديل' : 'إضافة'} ${inc ? 'دخل' : 'التزام أو مصروف ثابت'}</h2>
      <label class="f">الاسم<input name="name" maxlength="80" autocomplete="off" value="${esc(v.name)}" ${inc ? '' : 'placeholder="مثال: فاتورة الهاتف"'}></label>
      <div class="two"><label class="f">المبلغ (ر.ع.)<input name="amount" inputmode="decimal" autocomplete="off" value="${v.amount ? v.amount / 1000 : ''}"></label>
      <label class="f">التكرار<select name="freq">${Object.entries(FREQ).map(([k, n]) => `<option value="${k}" ${k === v.freq ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
      <label class="f" data-day>كل يوم<select name="weekday">${DAYS.map((n, i) => `<option value="${i}" ${i === (v.weekday ?? new Date().getDay()) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <div class="f" data-start><span id="start-l"></span>${monthPick('start', v.start)}</div>
      <label class="f" data-end>المدة<select name="until"><option value="open">مستمر بدون نهاية</option><option value="count">عدد الدفعات الباقية</option><option value="date" ${v.end != null ? 'selected' : ''}>ينتهي في شهر محدد</option></select></label>
      <label class="f" data-count>عدد الدفعات الباقية من هذا الشهر<input name="count" inputmode="numeric" autocomplete="off" placeholder="مثال: 36 لثلاث سنوات"></label>
      <div class="f" data-date><span>آخر دفعة</span>${monthPick('end', v.end ?? now() + 35)}</div>
      <label class="check" data-spread><input type="checkbox" name="spread" ${v.spread ? 'checked' : ''}><span>جنّب لها جزءًا كل شهر<br><span class="sub">يوزّع المبلغ على الأشهر الباقية بدل أن يُخصم كاملًا من شهر واحد.</span></span></label>
      <div class="f" data-split><span>المبلغ الجديد يبدأ من (الأشهر التي قبله لا تتغير)</span>${monthPick('from', now())}</div>
      <p class="err" role="alert"></p>
      <div class="end"><button class="btn main">احفظ</button><button type="button" class="btn" data-act="close">إلغاء</button>${del(it)}</div></form>`;
    syncItem(); d.showModal();
    const first = d.querySelector(inc && !it ? '[name=amount]' : '[name=name]'); first.focus();
  }
  function openCircle(it) {
    const v = it || { name: '', amount: 0, shares: 1, start: now(), end: now() + 11, payouts: [now() + 11], payoutTo: 'savings' };
    const d = $('#dlg');
    d.innerHTML = `<form id="jam" data-id="${it ? it.id : ''}" novalidate><h2>${it ? 'تعديل' : 'إضافة'} جمعية</h2>
      <label class="f">اسم الجمعية<input name="name" maxlength="80" autocomplete="off" value="${esc(v.name)}" placeholder="مثال: جمعية العمل"></label>
      <div class="two"><label class="f">قيمة السهم شهريًا (ر.ع.)<input name="share" inputmode="decimal" autocomplete="off" value="${v.amount ? v.amount / v.shares / 1000 : ''}"></label>
      <label class="f">عدد أسهمك<input name="shares" inputmode="numeric" autocomplete="off" value="${v.shares}"></label></div>
      <div class="f"><span>بداية الجمعية</span>${monthPick('start', v.start)}</div>
      <label class="f">مدة الجمعية بالأشهر<input name="count" inputmode="numeric" autocomplete="off" value="${v.end - v.start + 1}"></label>
      <div id="payouts" class="two" data-was="${v.payouts}"></div>
      <label class="f">أين يذهب مبلغ الاستلام<select name="to"><option value="savings">المدخرات</option><option value="budget" ${v.payoutTo === 'budget' ? 'selected' : ''}>ميزانية شهر الاستلام</option></select></label>
      <p id="jam-sum" aria-live="polite"></p><p class="err" role="alert"></p>
      <div class="end"><button class="btn main">احفظ</button><button type="button" class="btn" data-act="close">إلغاء</button>${del(it)}</div></form>`;
    syncCircle(); d.showModal(); d.querySelector('[name=name]').focus();
  }
  const whole = (text, max) => { const n = E.parseMoney(text) / 1000; return Number.isInteger(n) && n >= 1 && n <= max ? n : null; };
  function readCircle(f) {
    return { share: E.parseMoney(f.share.value), shares: whole(f.shares.value, 60), n: whole(f.count.value, 600), start: +f.startY.value * 12 + +f.startM.value };
  }
  // One payout month per share, limited to the months of the circle.
  function syncCircle() {
    const f = $('#jam'); if (!f) return;
    const c = readCircle(f), box = $('#payouts'), key = [c.shares, c.n, c.start].join();
    if (c.shares && c.n && box.dataset.key !== key) {
      const was = box.dataset.key ? [...box.querySelectorAll('select')].map(x => +x.value) : box.dataset.was.split(',').map(Number), end = c.start + c.n - 1;
      box.dataset.key = key;
      box.innerHTML = Array.from({ length: c.shares }, (_, i) => {
        const v = was[i] >= c.start && was[i] <= end ? was[i] : end;
        return `<label class="f">${c.shares === 1 ? 'شهر استلامك' : `استلام السهم ${i + 1}`}<select name="payout">${Array.from({ length: c.n }, (_, k) => `<option value="${c.start + k}" ${c.start + k === v ? 'selected' : ''}>${mName(c.start + k)}</option>`).join('')}</select></label>`;
      }).join('');
    }
    $('#jam-sum').innerHTML = c.share && c.shares && c.n ? `تدفع <b>${money(c.share * c.shares)}</b> شهريًا، وتستلم <b>${money(c.share * c.n)}</b>${c.shares > 1 ? ' عن كل سهم' : ''}. آخر قسط ${mName(c.start + c.n - 1)}.` : '';
  }
  function submitCircle(f) {
    const c = readCircle(f), name = f.name.value.trim();
    if (!name) return fail(f, 'اكتب اسم الجمعية.', f.name);
    if (!c.share) return fail(f, 'اكتب قيمة السهم.', f.share);
    if (!c.shares) return fail(f, 'اكتب عدد الأسهم كرقم صحيح، حتى 60.', f.shares);
    if (!c.n) return fail(f, 'اكتب المدة بالأشهر كرقم صحيح.', f.count);
    const next = { id: f.dataset.id || uid(), type: 'jamiya', name, category: '', amount: c.share * c.shares, shares: c.shares, freq: 'monthly',
      start: c.start, end: c.start + c.n - 1, payouts: [...f.querySelectorAll('[name=payout]')].map(x => +x.value), payoutTo: f.to.value, spread: false, saveFrom: now(), overrides: {} };
    state.items = f.dataset.id ? state.items.map(i => (i.id === next.id ? next : i)) : [...state.items, next];
    $('#dlg').close(); commit('حُفظت الجمعية');
  }

  function openPay(it) {
    const d = $('#dlg');
    d.innerHTML = `<form id="pay" data-id="${it.id}" novalidate><h2>مبلغ ${esc(it.name)}</h2>
      <label class="f">المبلغ في ${mName(month)} (ر.ع.)<input name="amount" inputmode="decimal" autocomplete="off" value="${E.amountDue(it, month, state.settings.payDay) / 1000}"></label>
      <label class="check"><input type="radio" name="scope" value="one" checked><span>هذا الشهر فقط</span></label>
      ${it.freq === 'monthly' ? `<label class="check"><input type="radio" name="scope" value="on"><span>من ${mName(month)} وكل الأشهر بعده</span></label>` : ''}
      <p class="err" role="alert"></p><div class="end"><button class="btn main">احفظ</button><button type="button" class="btn" data-act="close">إلغاء</button></div></form>`;
    d.showModal(); d.querySelector('[name=amount]').select();
  }
  function submitPay(f) {
    const amount = E.parseMoney(f.amount.value), all = f.querySelector('[name=scope]:checked').value === 'on';
    if (amount == null) return fail(f, 'اكتب مبلغًا صحيحًا، أو 0 إذا لا توجد دفعة هذا الشهر.', f.amount);
    if (all && !amount) return fail(f, 'لإيقاف الالتزام، حدد نهايته من الإعدادات.', f.amount);
    snapshot();
    state = all ? E.changeAmount(state, f.dataset.id, amount, month, uid()) : E.setMonthAmount(state, f.dataset.id, amount, month);
    $('#dlg').close(); commit('حُفظ المبلغ', true);
  }

  function syncItem() {
    const f = $('#item'); if (!f) return;
    const q = f.freq.value, set = (s, on) => { const e = f.querySelector(s); if (e) e.hidden = !on; };
    f.querySelector('#start-l').textContent = E.STEP[q] === 1 ? 'يبدأ من' : q === 'once' ? 'شهر الدفع' : 'موعد أقرب دفعة';
    const cnt = f.until.querySelector('[value=count]'); cnt.hidden = cnt.disabled = q === 'weekly';
    if (q === 'weekly' && f.until.value !== 'date') f.until.value = 'open';
    set('[data-day]', q === 'weekly');
    set('[data-end]', q !== 'once');
    set('[data-count]', q !== 'once' && f.until.value === 'count');
    set('[data-date]', q !== 'once' && f.until.value === 'date');
    set('[data-spread]', f.dataset.type === 'commitment' && E.STEP[q] !== 1);
    const old = state.items.find(i => i.id === f.dataset.id);
    const split = canSplit(old, f); set('[data-split]', split); set('[data-start]', !split);
  }
  const canSplit = (old, f) => !!old && E.everyMonth(old) && f.freq.value === old.freq
    && (old.end == null || old.end >= now()) && ![null, 0, old.amount].includes(E.parseMoney(f.amount.value));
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
    const next = { id: old ? old.id : uid(), type, name, category: old ? old.category : '', amount, freq, start, end,
      spread: type === 'commitment' && E.STEP[freq] !== 1 && f.spread.checked, saveFrom: old && old.freq === freq ? old.saveFrom : now(),
      ...(freq === 'weekly' && { weekday: +f.weekday.value }), overrides: old && old.freq === freq ? old.overrides : {} };
    if (canSplit(old, f)) {
      const from = pick('from');
      if (from < state.settings.planStart) return fail(f, `اختر ${mName(state.settings.planStart)} أو شهرًا بعده.`, f.fromM);
      if (end != null && from > end) return fail(f, `آخر دفعة في ${mName(end)}، قبل الشهر الذي اخترته.`, f.fromM);
      state = E.changeFrom(state, old.id, next, from, uid());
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
      : stale && tab === 'summary' ? `<div class="alert"><span>${state.lastBackup ? 'مر أكثر من 30 يومًا على آخر نسخة احتياطية.' : 'بياناتك محفوظة في هذا المتصفح فقط.'}</span><button class="link" data-act="go-github">احفظها في GitHub</button><button class="link" data-act="export">نزّل نسخة احتياطية</button></div>` : '';
  }
  function render() {
    $('#tabs').innerHTML = Object.entries(TABS).map(([k, [n, d]]) => `<button data-tab="${k}" ${k === tab || (k === 'summary' && tab === 'forecast') ? 'aria-current="page"' : ''}>${icon(d)}<span>${n}</span></button>`).join('');
    renderNotice();
    $('#view').innerHTML = { spend: spendView, summary: summaryView, forecast: forecastView, settings: settingsView }[tab]();
    $('#tip').hidden = true;
    drawCharts();
  }
  function go(t) { tab = t; month = t === 'spend' ? cycle() : Math.max(month, state.settings.planStart); render(); scrollTo(0, 0); $('#view').focus({ preventScroll: true }); }

  function loadDemo() {
    const n = calMonth(), mk = (type, name, amount, freq, start, end, category = '') => ({ id: uid(), type, name, amount: amount * 1000, freq, start, end, category, spread: freq !== 'monthly' && type === 'commitment', saveFrom: n });
    $('#toast').innerHTML = ''; demo = true; state = E.newState(n);
    state.settings.saveValue = 20; state.settings.opening = 500000; state.settings.payDay = 1; state.settings.dailyFrom = today();
    state.items = [mk('income', 'الراتب', 1000, 'monthly', n, null), mk('commitment', 'قسط السيارة', 150, 'monthly', n, n + 35, 'قرض أو قسط'),
      mk('commitment', 'إيجار', 200, 'monthly', n, null, 'سكن'), mk('commitment', 'هاتف وإنترنت', 35, 'monthly', n, null, 'فواتير'),
      mk('commitment', 'تأمين السيارة', 180, 'yearly', n + 1, null, 'تأمين'),
      { ...mk('jamiya', 'جمعية العمل', 60, 'monthly', n, n + 11), shares: 3, payouts: [n + 2, n + 6, n + 11], payoutTo: 'savings' }];
    state.spends = [['مطاعم وقهوة', 12.5], ['وقود ومواصلات', 15], ['بقالة', 38.25]].map(([category, a]) => ({ id: uid(), category, amount: a * 1000, date: today(), note: '' }));
    go('summary');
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
    demo = false; broken = false; state = next; month = now(); commit('استُعيدت بياناتك');
  }

  const ACT = {
    prev() { month--; render(); }, next() { month++; render(); }, today() { month = tab === 'spend' ? cycle() : now(); render(); },
    'add-income': () => openItem('income'), 'add-commitment': () => openItem('commitment'),
    'add-jamiya': () => openCircle(), 'add-here': () => openItem('commitment', null, month),
    prevYear() { month = Math.max(month - 12, state.settings.planStart); render(); }, nextYear() { month += 12; render(); },
    'go-forecast': () => go('forecast'), back: () => go('summary'),
    close: () => $('#dlg').close(), demo: loadDemo,
    'exit-demo'() { demo = false; load(); go('spend'); Sync.run(); },
    'go-github'() { opened.add('gh'); go('settings'); $('#gh').scrollIntoView(); },
    'sync-now': () => Sync.run(),
    'sync-off'() { if (confirm('سيُحذف المفتاح من هذا الجهاز ويتوقف الحفظ في GitHub. بياناتك تبقى هنا وفي GitHub. هل تريد المتابعة؟')) { Sync.disconnect(); render(); } },
    'use-remote': () => Sync.resolve(true), 'use-local': () => Sync.resolve(false),
    export: exportData, import: () => $('#file').click(),
    wipe() {
      if (demo) return toast('هذه بيانات تجريبية. اخرج منها أولًا');
      if (!confirm(Sync.repo() ? 'سيُحذف كل دخلك والتزاماتك ومصاريفك من هذا الجهاز ومن ملف GitHub الحالي. النسخ السابقة تبقى في سجل GitHub. هل تريد المتابعة؟' : 'سيُحذف كل دخلك والتزاماتك ومصاريفك من هذا المتصفح ولا يمكن التراجع. هل تريد المتابعة؟')) return;
      broken = false; state = E.newState(calMonth()); month = now(); commit('مُسحت البيانات');
    },
    undo() { if (undo) { state = JSON.parse(undo); undo = null; $('#toast').innerHTML = ''; commit(); } },
  };

  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.tab) go(d.tab);
    else if (d.month) {
      month = +d.month; render(); $(`[data-month="${month}"]`).focus({ preventScroll: true });
      if (innerWidth <= 820) $('#due').scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    } else if (d.act) ACT[d.act]();
    else if (d.edit) { const it = state.items.find(i => i.id === d.edit); it.type === 'jamiya' ? openCircle(it) : openItem(it.type, it); }
    else if (d.pay) openPay(state.items.find(i => i.id === d.pay));
    else if (d.del) { $('#dlg').close(); snapshot(); state.items = state.items.filter(i => i.id !== d.del); commit('حُذف البند', true); }
    else if (d.delspend) { snapshot(); state.spends = state.spends.filter(s => s.id !== d.delspend); commit('حُذف المصروف', true); }
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.paid) {
      const set = new Set(state.paid[month] || []); t.checked ? set.add(t.dataset.paid) : set.delete(t.dataset.paid);
      state.paid[month] = [...set]; const id = t.dataset.paid; commit(); document.querySelector(`[data-paid="${id}"]`)?.focus({ preventScroll: true });
    } else if (t.id === 'payday') {
      Object.assign(state.settings, { payDay: +t.value, dailyFrom: today() });
      month = tab === 'spend' ? cycle() : now(); commit('حُفظ يوم الراتب');
    } else if (t.id === 'span') { span = +t.value; render(); $('#span').focus(); }
    else if (t.id === 'file' && t.files[0]) { importData(t.files[0]); t.value = ''; }
    else if (t.form?.id === 'goal' && t.name === 'mode') t.form.value.value = '';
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
    if (f.id === 'spend') {
      const amount = E.parseMoney(f.amount.value), date = f.date.value;
      if (!amount) return fail(f, 'اكتب مبلغًا أكبر من صفر.', f.amount);
      if (!date || E.cycleOf(date, state.settings.payDay) < firstMonth()) return fail(f, `اختر تاريخًا من ${dayName(E.isoOf(E.startOf(firstMonth(), state.settings.payDay)))} أو بعده.`, f.date);
      state.spends.push({ id: uid(), amount, category: category = f.category.value, date, note: f.note.value.trim() });
      month = E.cycleOf(date, state.settings.payDay); commit('سُجّل المصروف', false);
    }
    if (f.id === 'goal') {
      const mode = f.mode.value, v = E.parseMoney(f.value.value), opening = E.parseMoney(f.opening.value);
      if (v == null || (mode === 'percent' && v > 100000)) return fail(f, mode === 'percent' ? 'اكتب نسبة بين 0 و100.' : 'اكتب مبلغًا صحيحًا.', f.value);
      if (opening == null) return fail(f, 'اكتب رصيد المدخرات، أو 0.', f.opening);
      Object.assign(state.settings, { saveMode: mode, saveValue: mode === 'percent' ? v / 1000 : v, opening }); commit('حُفظ الهدف');
    }
  });
  document.addEventListener('toggle', e => { const d = e.target; if (d.id) d.open ? opened.add(d.id) : opened.delete(d.id); }, true);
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
  load(); month = cycle(); render();
  // A new day brings a new limit, even if the app was left open.
  let shownDay = today();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && shownDay !== today() && !typing()) { shownDay = today(); go(tab); } });
  Sync.init({
    get: () => state, paused: () => demo, canApply: () => !typing(), status: renderNotice,
    apply(next) {
      state = next; broken = false; undo = null; month = tab === 'spend' ? cycle() : Math.max(month, state.settings.planStart);
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { toast('تعذّر الحفظ في هذا المتصفح'); }
      render();
    },
  });
})();
