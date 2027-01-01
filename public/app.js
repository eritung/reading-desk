import { feel, play, move, typewriter } from '/feel.js';
const $ = (s, r = document) => r.querySelector(s);
const app = $('#app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch { /* private mode */ } },
};
const newId = () => crypto.randomUUID().replaceAll('-', '');
const two = (n) => String(n).padStart(2, '0');
const ymd = (ms) => { const d = new Date(ms); return `${d.getFullYear()}.${two(d.getMonth() + 1)}.${two(d.getDate())}`; };
const md = (ms) => ymd(ms).slice(5);
const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${two(d.getMonth() + 1)}`; };

const STATUS = { reading: '在讀', owned: '已購入', want: '想讀', done: '讀完' };
const KIND = { short: '短句', quote: '佳句', essay: '長心得' };
const RATIO = { shelf: 3.5, found: 4.38, year: 3.5, set: 1.74, edit: 3.5, essay: 2.62, scan: 2.62, kshelf: 1.74, kstats: 1.74, note: 3.5, write: 2.62, keep: 3.5, page: 1.74, short: 1.74, quote: 1.74, save: 1.74, merge: 3.5, open: 1.74, wessay: 2.62, desk: 2.62 };
const word = (k, label, h) => `<span class="w" role="img" aria-label="${label}" style="--m:url(/img/w-${k}.webp);--r:${RATIO[k]};--h:${typeof h === 'number' ? `calc(${h}*var(--u))` : h}"></span>`;
const ICON = {
  shelf: '<path d="M3 2h4v13H3zM7 4h4v11H7zM12.5 4.600l3.600-1 3 11-3.600 1zM1 18h18"/>',
  list: '<path d="M1 4h3M7 4h12M1 10h3M7 10h12M1 16h3M7 16h12"/>',
  find: '<circle cx="8.5" cy="8.5" r="5.5"/><path d="M13 13l5 5"/>',
};
const icon = (k) => `<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6">${ICON[k]}</svg>`;

let S = store.get('state', { books: [], notes: [] });
let view = { tab: 'all', mode: store.get('mode', 'shelf'), q: '', find: false, year: 0, sub: {}, top: 0 };
let leave = null; // what the current page must put away when it closes

/* ---------- look ---------- */
// Settings run from -2 to 4; 2 is the standard size.
const SIZES = { '-2': 0.68, '-1': 0.77, 0: 0.86, 1: 0.93, 2: 1, 3: 1.15, 4: 1.32 }, SIZE_NAMES = { '-2': '最小', '-1': '更小', 0: '小', 1: '稍小', 2: '標準', 3: '大', 4: '特大' };
const LEADS = [0.8, 0.9, 1, 1.15, 1.35], LEAD_NAMES = ['緊', '稍緊', '標準', '寬', '特寬'];
const look = { size: store.get('size', 2), lead: store.get('lead', 2), theme: store.get('theme', 'auto') };
const night = matchMedia('(prefers-color-scheme: dark)');
function dress() {
  const dark = look.theme === 'dark' || (look.theme === 'auto' && night.matches);
  document.documentElement.toggleAttribute('data-dark', dark);
  document.documentElement.style.setProperty('--fs', SIZES[look.size] ?? 1);
  document.documentElement.style.setProperty('--lh', LEADS[look.lead] ?? 1);
  $('meta[name=theme-color]').content = dark ? '#1B1A19' : '#EFEDE8';
}
night.addEventListener('change', dress);
dress();
feel.sound = store.get('sound', true); feel.motion = store.get('motion', true);
const still = () => document.documentElement.toggleAttribute('data-still', !feel.motion);
still();

let toastTimer;
function toast(text) {
  const t = $('#toast'); t.textContent = text; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3200);
}

/* ---------- data ---------- */
async function call(path, method = 'GET', data) {
  let res;
  try {
    res = await fetch('/api/' + path, { method, headers: data === undefined ? {} : { 'Content-Type': 'application/json' }, body: data === undefined ? undefined : JSON.stringify(data) });
  } catch { throw new Error('連不上網路'); }
  const out = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== 'login') { S.owner = false; login(); throw new Error('請重新登入'); }
  if (!res.ok) throw Object.assign(new Error(out.error || '出了點問題'), { status: res.status });
  return out;
}
// The little typewriter that types while you wait. Six characters, one for each step of its carriage.
const waiting = (six) => `<div class="ld" role="status" aria-label="${six}"><div class="car"><div class="sheet"><p>${[...six].map((c) => `<span>${c}</span>`).join('')}</p></div><div class="roll art"></div></div><div class="guide"></div><div class="hammer"></div><div class="front"></div></div>`;
const splash = document.getElementById('splash');
// Once the typewriter has begun it is allowed to finish its line (the sixth character lands at 1.5 s).
async function typed(ms = 2000) {
  const run = splash.querySelector('.car')?.getAnimations?.()[0];
  const left = run ? ms - (run.currentTime ?? 0) : 0;
  if (left > 0) await new Promise((ok) => setTimeout(ok, left));
}
// Covers the page while something slow goes on. Quick things finish before it ever shows.
async function during(six, job, after = 250) {
  const t = setTimeout(() => { splash.innerHTML = waiting(six); splash.className = 'on'; }, after);
  try { const out = await job; if (splash.className) await typed(after < 500 ? 2000 : 1000); return out; } finally { clearTimeout(t); splash.className = ''; }
}
const keepState = () => store.set('state', S);
async function refresh() {
  const before = JSON.stringify(S);
  S = await call('state');
  keepState();
  return JSON.stringify(S) !== before;
}
const bookOf = (id) => S.books.find((b) => b.id === id);
const notesOf = (id, kind) => S.notes.filter((n) => n.book_id === id && (!kind || n.kind === kind)).sort((a, b) => b.created_at - a.created_at);
function put(list, item) { const i = list.findIndex((x) => x.id === item.id); if (i < 0) list.push(item); else list[i] = item; }
const mine = () => !!S.owner;
async function saveBook(b) { const saved = await call('books/' + b.id, 'PUT', { ...b, updated_at: Date.now() }); put(S.books, saved); keepState(); return saved; }
async function saveNote(n) { const saved = await call('notes/' + n.id, 'PUT', { ...n, updated_at: Date.now() }); put(S.notes, saved); keepState(); return saved; }
function withStatus(b, status) {
  const next = { ...b, status };
  if (status === 'done' && b.status !== 'done') {
    const m = b.months.split(',').filter(Boolean);
    if (!m.includes(thisMonth())) m.push(thisMonth());
    next.months = m.join(',');
  }
  return next;
}
const plainTitle = (t) => t.toLowerCase().replaceAll('臺', '台').replace(/[\s\p{P}\p{S}]/gu, '');

/* ---------- pieces ---------- */
const COLORS = ['red', 'olive', 'navy', 'brown', 'black'];
const colorOf = (id) => COLORS[[...id].reduce((t, c) => (t * 31 + c.charCodeAt(0)) >>> 0, 7) % 5];
// "主標：副標" in two parts. A short first part such as "心流" still stands on its own.
function parts(title) {
  const m = /^(.{2,}?[！？!?]?)\s*[：:]\s*(.+)$/u.exec(title);
  return m && [...title].length > 10 ? [m[1], m[2]] : [title, ''];
}
const titled = (t) => { const [a, z] = parts(t); return `<b>${esc(a)}</b>${z ? `<em>${esc(z)}</em>` : ''}`; };
// How many lines a text takes when one Chinese character is one wide. Words of Latin letters are not broken unless they must be.
function linesOf(text, width) {
  let n = 1, x = 0;
  for (const w of text.match(/[A-Za-z0-9'’.\-]+|\s+|./gu) || []) {
    const len = /^[A-Za-z0-9]/.test(w) ? w.length * 0.62 : /^\s/.test(w) ? 0.4 : 1;
    if (x + len > width && x) { n++; x = 0; }
    if (len > width) { n += Math.ceil(len / width) - 1; x = len % width; } else x += len;
  }
  return n;
}
// The largest lettering with which title and author both fit the label whole; a long pair gets the taller label.
function label(title, author) {
  const t = parts(title)[0], whole = (x, w, big, least) => { for (let k = big; k >= least; k -= 0.5) if (linesOf(x, w / k) === 1) return k; return big; };
  for (const [tall, w, h, sizes] of [[false, 66, 68, [15, 14, 13, 12]], [true, 72, 102, [14, 13, 12, 11, 10, 9, 8]]]) {
    for (const k of sizes) {
      if (k > 13 && linesOf(t, w / k) > linesOf(t, w / 13)) continue; // a little smaller rather than one line more
      const a = whole(author, w, Math.min(10, k * 0.74), 8);
      if (linesOf(t, w / k) * k * 1.3 + (author ? linesOf(author, w / a) * a * 1.3 + 3 : 0) <= h) return [t, k, a, tall];
    }
  }
  return [t, 8, 6, true];
}
function volume(b, text = true) {
  const [t, size, small, tall] = text ? label(b.title, b.author) : [];
  const src = b.cover.startsWith('photo:') ? `/api/cover/${b.id}?${b.cover.slice(6)}` : b.cover;
  const cover = src ? `<img class="cv" src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer"><span class="gut"></span>` : '';
  return `<span class="vol"><span class="art" style="background-image:var(--b-${colorOf(b.id)})"></span>${text ? `<span class="lab${tall ? ' tall' : ''}" style="--t:${size};--a:${small}"><b>${esc(t)}</b><span>${esc(b.author)}</span></span>` : ''}${cover}</span>`;
}
// A cover that will not load gives way to the plain cloth book underneath.
document.addEventListener('error', (e) => { if (e.target.matches?.('img.cv')) { e.target.nextElementSibling?.remove(); e.target.remove(); } }, true);
const paper = (art, inner, cls = '') => `<div class="paper ${cls}"><div class="art" style="background-image:var(--${art})"></div><div class="in">${inner}</div></div>`;
function nav(on) {
  const k = (href, x, w, key, label, h, cur) => `<a class="nkey" href="${href}" ${cur ? 'aria-current="page"' : ''} style="left:calc(${x}*var(--u));width:calc(${w}*var(--u))">${word(key, label, h)}</a>`;
  return `<nav class="nav"><div class="art"></div>${k('#/', 40, 70, 'kshelf', '書櫃', 21, on === 's')}${k('#/scan', 121, 148, 'scan', '掃條碼', 27)}${k('#/year', 280, 70, 'kstats', '統計', 21, on === 't')}</nav>`;
}
const key = (act, k, label, attrs = '') => `<button class="key" data-act="${act}" ${attrs}>${word(k, label, 27)}</button>`;
const boxes = (name, value) => Object.entries(STATUS).map(([k, v]) => `<button type="button" class="ck" data-act="${name}" data-v="${k}" aria-pressed="${k === value}"><span class="bx" aria-hidden="true">${k === value ? 'X' : ''}</span>${v}</button>`).join('');

function ask(html, acts) {
  return new Promise((done) => {
    const d = document.createElement('dialog');
    d.innerHTML = paper('slip', html + `<div class="btns">${acts.map(([v, t]) => `<button class="btn" value="${v}">${t}</button>`).join('')}</div>`);
    d.addEventListener('click', (e) => { const b = e.target.closest('[value]'); if (b) d.close(b.value); else if (e.target === d) d.close(''); });
    d.addEventListener('close', () => { d.remove(); done(d.returnValue); });
    document.body.append(d); d.showModal();
  });
}

/* ---------- shelf ---------- */
const TABS = [['all', '全部'], ['reading', '在讀'], ['owned', '已購入'], ['want', '想讀'], ['done', '讀完']];
const lastMonth = (b) => b.months.split(',').sort().at(-1) || '';
function picked() {
  const q = plainTitle(view.q);
  const rank = { reading: 0, done: 1, owned: 2, want: 3 };
  return S.books
    .filter((b) => view.tab === 'all' || b.status === view.tab)
    .filter((b) => !q || plainTitle([b.title, b.author, b.orig_title, b.orig_author, b.category, b.isbn].join(' ')).includes(q) || S.notes.some((n) => n.book_id === b.id && plainTitle(n.text).includes(q)))
    .sort((a, b) => rank[a.status] - rank[b.status] || (a.status === 'done' ? lastMonth(b).localeCompare(lastMonth(a)) : 0) || b.created_at - a.created_at);
}
function shelfBody() {
  const list = picked();
  if (!list.length) {
    return `<div class="empty">${S.books.length ? (view.q ? '找不到符合的書。' : '這一格還沒有書。') : '書櫃還是空的。' + (mine() ? '掃一本書，或從設定匯入你的 Notion 紀錄。<div class="btns"><a class="btn" href="#/set">去匯入</a></div>' : '')}</div>`;
  }
  if (view.mode === 'list') {
    const lines = list.map((b) => {
      const n = S.notes.filter((x) => x.book_id === b.id).length;
      const when = b.status === 'done' ? lastMonth(b).replace('-', '.') : b.status === 'reading' && b.page ? 'p.' + b.page : '';
      return `<a class="li" href="#/book/${b.id}">${volume(b, false)}<span class="m">${titled(b.title)}<i>${esc(b.author)}${n ? `，${n} 則紀錄` : ''}</i></span><span class="s"><span class="${b.status === 'reading' ? 'red' : ''}">${STATUS[b.status]}</span><i>${when}</i></span></a>`;
    });
    // A dozen to a sheet, so the paper is never stretched out of shape.
    let sheets = '';
    for (let i = 0; i < lines.length; i += 12) sheets += paper('sheet', lines.slice(i, i + 12).join(''), 'ltable');
    return sheets + '<div style="height:60px"></div>';
  }
  let out = '<div style="height:16px"></div>';
  for (let i = 0; i < list.length; i += 3) {
    out += `<div class="row"><div class="plank art"></div><div class="set">${list.slice(i, i + 3).map((b) => `<a class="bk" href="#/book/${b.id}" aria-label="${esc(b.title)}，${esc(b.author)}，${STATUS[b.status]}">${volume(b)}<span class="plate ${b.status}">${STATUS[b.status]}</span></a>`).join('')}</div></div>`;
  }
  return out + '<div style="height:40px"></div>';
}
function shelf() {
  const count = (k) => (k === 'all' ? S.books.length : S.books.filter((b) => b.status === k).length);
  app.innerHTML = `<div class="shelfpage pad"><header class="head"><h1>${word('shelf', '我的書櫃', 44)}</h1>
    <button class="ico" data-act="mode" data-v="shelf" aria-label="書架模式" aria-pressed="${view.mode === 'shelf'}">${icon('shelf')}</button>
    <button class="ico" data-act="mode" data-v="list" aria-label="清單模式" aria-pressed="${view.mode === 'list'}">${icon('list')}</button>
    <a class="ico k" href="#/set" aria-label="設定：字體、深色、匯入" style="font-size:22px;padding-top:4px">Aa</a>
    <button class="ico k" data-act="find" aria-label="搜尋" aria-pressed="${view.find}">${icon('find')}</button></header>
    ${view.find ? `<div class="search"><input type="search" id="q" value="${esc(view.q)}" placeholder="書名、作者、心得裡的字" aria-label="搜尋" autocomplete="off"></div>` : ''}
    <div class="tabs">${TABS.map(([k, t]) => `<button data-act="tab" data-v="${k}" aria-pressed="${view.tab === k}">${t}<small>${count(k)}</small></button>`).join('')}</div>
    <div class="list"><div class="scroll" id="body">${shelfBody()}</div></div>${nav('s')}</div>`;
  const body = $('#body'); body.scrollTop = view.top;
  body.addEventListener('scroll', () => { view.top = body.scrollTop; }, { passive: true });
  $('#q')?.addEventListener('input', (e) => { view.q = e.target.value; body.innerHTML = shelfBody(); body.scrollTop = 0; });
}

/* ---------- one book ---------- */
const postmark = (top, mid, red) => `<svg aria-hidden="true" width="92" height="84" viewBox="0 0 92 84" fill="none" stroke="var(--${red ? 'red' : 'ink'})" stroke-opacity=".62" stroke-width="1.6"><circle cx="46" cy="42" r="37"/><circle cx="46" cy="42" r="26" stroke-width="1"/><path d="M4 32h84M4 52h84"/><g fill="var(--${red ? 'red' : 'ink'})" fill-opacity=".8" stroke="none" text-anchor="middle"><text x="46" y="47.5" font-size="15">${esc(mid)}</text><text x="46" y="28" font-size="11" font-weight="700">${esc(top)}</text></g></svg>`;
const star = (on) => `<svg aria-hidden="true" viewBox="0 0 20 20" fill="${on ? 'var(--ink)' : 'none'}" stroke="var(--ink)" stroke-width="1.3"><path d="M10 1l2.300 6.700h7l-5.600 4.200 2.100 6.900L10 14.700l-5.800 4.100 2.100-6.900L.7 7.700h7z"/></svg>`;
function letter(b) {
  const sub = view.sub[b.id] || (notesOf(b.id, 'short').length || !notesOf(b.id, 'essay').length ? 'short' : 'essay');
  const list = notesOf(b.id, sub);
  let inner;
  if (sub === 'essay') {
    inner = list.length
      ? list.map((n) => `<div class="essay">${esc(n.text)}</div>`).join('') + (b.oneline ? `<div class="one"><span class="dim">AI 整理的一句話</span><br>${esc(b.oneline)}</div>` : '') + `${mine() ? `<div class="btns"><a class="btn" href="#/essay/${b.id}">修改</a></div>` : ''}`
      : (mine() ? `<p class="essay">還沒有長心得。讀完之後，在這裡慢慢寫。</p><div class="btns"><a class="btn" href="#/essay/${b.id}">開始寫</a></div>` : '<p class="essay">這本還沒有長心得。</p>');
  } else {
    inner = list.length
      ? list.map((n) => `<${mine() ? `a href="#/write/${b.id}/${sub}/${n.id}"` : 'div'} class="note ${sub}" style="text-decoration:none"><span class="d">${md(n.created_at)}${n.page ? `  p.${esc(n.page)}` : ''}</span><span class="t">${sub === 'quote' ? '「' + esc(n.text) + '」' : esc(n.text)}</span></${mine() ? 'a' : 'div'}>`).join('')
      : `<p class="essay">${!mine() ? `這本還沒有${KIND[sub]}。` : sub === 'quote' ? '還沒有佳句。讀到想留的句子，就打在這裡。' : '還沒有短句。讀到哪裡有感覺，就記一句。'}</p>`;
  }
  const last = lastMonth(b), mid = b.status === 'done' && last ? last.slice(2).replace('-', '.') : b.status === 'reading' && b.page ? 'p.' + b.page : md(b.created_at);
  const facts = [b.publisher, b.pub_year, b.category].filter(Boolean).join('，');
  return `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px"><div style="min-width:0"><h1 class="${parts(b.title)[0].length > 18 ? 'long' : ''}">${titled(b.title)}</h1><div style="font-size:.92rem;line-height:1.6" class="dim">${esc(b.author)}</div></div>
      <button class="pm" data-act="status" ${mine() ? '' : 'disabled'} aria-label="狀態：${STATUS[b.status]}${mine() ? '，點一下更改' : ''}">${postmark(STATUS[b.status], mid, b.status === 'reading')}</button></div>
    <div class="stars" role="group" aria-label="評分">${[1, 2, 3, 4, 5].map((i) => `<button data-act="rate" ${mine() ? '' : 'disabled'} data-v="${i}" aria-label="${i} 顆星" aria-pressed="${b.rating >= i}">${star(b.rating >= i)}</button>`).join('')}</div>
    ${facts || b.orig_title ? `<div class="meta">${esc(facts)}${facts && b.orig_title ? '<br>' : ''}${esc([b.orig_title, b.orig_author].filter(Boolean).join('，'))}</div>` : ''}
    ${b.summary ? `<details class="sum"><summary><span class="u">簡介</span></summary>${esc(b.summary)}</details>` : ''}
    <div class="tabs" style="padding:0;margin-top:8px">${['short', 'quote', 'essay'].map((k) => `<button data-act="sub" data-v="${k}" aria-pressed="${sub === k}">${KIND[k]}<small>${notesOf(b.id, k).length || ''}</small></button>`).join('')}</div>${inner}`;
}
function book(id) {
  const b = bookOf(id);
  if (!b) return go('#/');
  const sub = view.sub[id];
  app.innerHTML = `<div class="bookpage"><div class="topbar"><a class="link" href="#/">← 書櫃</a>${mine() ? `<a class="link u" href="#/edit/${id}">書籍資料</a>` : ''}</div>
    <div class="env back art"></div><div class="scroll" id="body">${paper('letter', letter(b), 'letter rise')}</div><div class="env front art"></div>
    ${mine() ? '' : '<!--'}<div class="wk"><a class="key" href="${sub === 'essay' ? `#/essay/${id}` : `#/write/${id}/${sub === 'quote' ? 'quote' : 'short'}`}">${sub === 'essay' ? word('wessay', '寫心得', 26) : word('write', '寫一句', 26)}</a></div>${mine() ? '' : '-->'}</div>`;
  const body = $('#body'), page = $('.bookpage');
  body.addEventListener('scroll', () => page.classList.toggle('sunk', body.scrollTop > 50), { passive: true });
}
function redrawBook(id) {
  const body = $('#body'), at = body?.scrollTop || 0;
  book(id); $('.rise')?.classList.remove('rise'); $('#body').scrollTop = at;
}

/* ---------- writing ---------- */
const field = () => { const e = document.activeElement; return e?.matches('textarea,input:not([type=range],[type=file])') ? e : null; };
// iPhone pushes the whole page up to make room for its keyboard and does not always bring it back.
// Nothing here scrolls the page itself, so whenever no field is being typed in, its place is the top.
function settle() {
  for (const t of [0, 80, 300, 700]) setTimeout(() => { if (!field() && (window.scrollY || document.body.scrollTop)) { window.scrollTo(0, 0); document.body.scrollTop = 0; } }, t);
}
document.addEventListener('focusout', settle);
window.visualViewport?.addEventListener('resize', () => { if (!field()) settle(); });
function keyboardWatch(page) {
  const vv = window.visualViewport;
  const fit = () => {
    // Being typed in is decided by the focus first: the height alone can stay wrong after the keyboard has gone.
    const on = vv && page.contains(field()), full = Math.max(window.innerHeight, document.documentElement.clientHeight);
    const up = on && full - vv.height > 120;
    page.style.height = up ? vv.height + 'px' : ''; page.style.top = up ? vv.pageTop + 'px' : '';
    page.classList.toggle('typing', !!up);
    page.dispatchEvent(new Event('fit'));
  };
  const soon = () => setTimeout(fit, 30); // moving from the text to the page number is not leaving
  vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit); fit();
  page.addEventListener('focusin', soon); page.addEventListener('focusout', soon);
  // Pressing a typewriter key must not put the phone keyboard away.
  page.addEventListener('pointerdown', (e) => { if (e.target.closest('.strip button,.mk')) e.preventDefault(); });
  return () => { vv?.removeEventListener('resize', fit); vv?.removeEventListener('scroll', fit); };
}
// After saving, go back to the book instead of opening it again, so the phone's "back" never lands on the writing page.
let here = location.hash, before = '';
addEventListener('hashchange', () => { before = here; here = location.hash; });
function replace(hash) { if (before === hash) history.back(); else { history.replaceState(null, '', hash); here = hash; route(); } }
const CARRIAGE = '<div class="roll art"><span class="knob" style="left:2.9%"></span><span class="knob" style="left:94.5%"></span></div><div class="guide"></div><div class="hammer"></div>';
function write(bookId, kind, noteId) {
  const b = bookOf(bookId), old = noteId && S.notes.find((n) => n.id === noteId);
  if (!b || (noteId && !old)) return go('#/');
  const dk = `draft:${bookId}:${noteId || kind}`, draft = store.get(dk);
  let now = old ? old.kind : kind === 'quote' ? 'quote' : 'short';
  const val = draft?.text ?? old?.text ?? '', pg = draft?.page ?? old?.page ?? '';
  const keys = (cls) => {
    const at = (x, w, act, inner, label) => `<button class="${cls}" data-act="${act}" aria-label="${label}" style="left:calc(${x}*var(--u));width:calc(${w}*var(--u))">${inner}</button>`;
    const s = cls === 'mk';
    return at(s ? 55 : 40, s ? 60 : 70, 'flip', `<span class="flip"></span>`, '切換短句或佳句') + at(s ? 126 : 121, s ? 138 : 148, 'type', word('note', '記下這句', s ? 24 : 25), '記下這句') + at(s ? 275 : 280, s ? 60 : 70, 'topage', word('page', '頁碼', s ? 18 : 20), '填頁碼');
  };
  app.innerHTML = `<div class="write"><div class="topbar pad"><a class="link" href="#/book/${bookId}">← 放回信封</a>${old ? '<button class="link u" data-act="drop">刪掉這則</button>' : ''}</div>
    <div class="mach art"></div>${CARRIAGE}
    <div class="onpaper"><div class="hd"><span>${esc(parts(b.title)[0])}</span><span>${md(old?.created_at || Date.now())}</span></div>
      <label class="pg"><span class="kindname"></span><span style="margin-left:auto">第</span><input id="page" inputmode="numeric" maxlength="6" value="${esc(pg)}" aria-label="頁碼"><span>頁</span></label>
      <textarea id="text" aria-label="內容" autocapitalize="off">${esc(val)}</textarea></div>
    ${keys('mk')}<div class="strip"><div class="art"></div>${keys('nkey')}</div></div>`;
  const text = $('#text'), page = $('#page'), root = $('.write'), fresh = noteId || newId(); // one id, so trying again never files it twice
  const mark = () => {
    $('.kindname').textContent = KIND[now];
    text.placeholder = now === 'quote' ? '把書裡的句子打在這裡' : '讀到哪裡？打一句';
    app.querySelectorAll('.flip').forEach((f, i) => { f.innerHTML = word(now === 'short' ? 'quote' : 'short', now === 'short' ? '換成佳句' : '換成短句', i ? 20 : 18); });
  };
  mark();
  const keep = () => { if (text.value.trim() || page.value) store.set(dk, { text: text.value, page: page.value }); else store.del(dk); };
  text.addEventListener('input', keep); page.addEventListener('input', keep);
  const off = keyboardWatch(root);
  leave = off;
  typewriter(text, $('.onpaper'), root);
  play('feed'); move($('.onpaper'), [{ transform: 'translateY(46px)' }, { transform: 'none' }], { duration: 320, easing: 'steps(7)' });
  app.onact = async (act) => {
    if (act === 'flip') { now = now === 'short' ? 'quote' : 'short'; mark(); return; }
    if (act === 'topage') { page.focus(); page.select(); return; }
    if (act === 'drop') {
      if ((await ask('要刪掉這一則嗎？刪了就找不回來。', [['yes', '刪掉'], ['', '留著']])) !== 'yes') return;
      await call('notes/' + noteId, 'DELETE'); S.notes = S.notes.filter((n) => n.id !== noteId); keepState(); store.del(dk); replace(`#/book/${bookId}`); return;
    }
    if (act === 'type') {
      if (!text.value.trim()) { toast('先打一句話'); text.focus(); return; }
      const p = parseInt(page.value, 10), sheet = $('.onpaper'), sent = text.value;
      document.activeElement?.blur(); root.classList.add('busy');
      play('pull'); move(sheet, [{ transform: 'none' }, { transform: 'translateY(-26px)' }], { duration: 240, fill: 'forwards' });
      try {
        await during('正在收進信封', Promise.all([
          saveNote({ id: fresh, book_id: bookId, kind: now, page: page.value.trim(), text: sent, created_at: old?.created_at || Date.now() }),
          !old && b.status === 'reading' && p > b.page ? saveBook({ ...bookOf(bookId), page: p }).catch(() => {}) : 0,
        ]), 700);
      } catch (x) { root.classList.remove('busy'); sheet.getAnimations().forEach((a) => a.cancel()); throw x; }
      store.del(dk); view.sub[bookId] = now; toast('記下了');
      if (root.isConnected) replace(`#/book/${bookId}`);
    }
  };
}
function essay(id) {
  const b = bookOf(id);
  if (!b) return go('#/');
  const old = notesOf(id, 'essay')[0], dk = `draft:${id}:essay`;
  app.innerHTML = `<div class="write full"><div class="topbar pad"><a class="link" href="#/book/${id}">← 放回信封</a><span class="dim" id="len"></span></div>
    ${CARRIAGE}<div class="paper sheetbox"><div class="art" style="background-image:var(--album)"></div><div class="in"><div style="display:flex;justify-content:space-between;gap:10px;align-items:center;border-bottom:1px solid var(--line);padding-bottom:8px"><span>${esc(parts(b.title)[0])}</span>${word('essay', '長心得', 26)}</div>
    <textarea id="text" aria-label="長心得" placeholder="讀完之後，你在想什麼？">${esc(store.get(dk) ?? old?.text ?? '')}</textarea></div></div>
    <div class="strip"><div class="art"></div><button class="nkey" data-act="type" style="left:calc(121*var(--u));width:calc(148*var(--u))">${word('save', '存檔', 27)}</button></div></div>`;
  const text = $('#text'), len = () => { $('#len').textContent = text.value.trim() ? `${[...text.value.trim()].length} 字` : ''; };
  len();
  text.addEventListener('input', () => { len(); if (text.value === (old?.text ?? '')) store.del(dk); else store.set(dk, text.value); });
  const root = $('.write'), fresh = old?.id || newId();
  leave = keyboardWatch(root);
  typewriter(text, $('.sheetbox'), root);
  app.onact = async (act) => {
    if (act !== 'type') return;
    document.activeElement?.blur();
    if (!text.value.trim()) {
      if (!old) return toast('還沒有內容');
      if ((await ask('內容是空的，要刪掉這篇心得嗎？', [['yes', '刪掉'], ['', '留著']])) !== 'yes') return;
      await call('notes/' + old.id, 'DELETE'); S.notes = S.notes.filter((n) => n.id !== old.id); keepState();
    } else {
      play('pull'); root.classList.add('busy');
      try { await during('正在收進信封', saveNote({ id: fresh, book_id: id, kind: 'essay', page: '', text: text.value, created_at: old?.created_at || Date.now() }), 700); } finally { root.classList.remove('busy'); }
    }
    store.del(dk); view.sub[id] = 'essay'; toast('存好了'); if (root.isConnected) replace(`#/book/${id}`);
  };
}

/* ---------- scanning ---------- */
function isbn13(raw) {
  let s = String(raw).toUpperCase().replace(/[^0-9X]/g, '');
  const digit = (t) => (10 - ([...t].reduce((a, c, i) => a + c * (i % 2 ? 3 : 1), 0) % 10)) % 10;
  if (/^\d{9}[\dX]$/.test(s)) { s = '978' + s.slice(0, 9); s += digit(s); }
  return /^97[89]\d{10}$/.test(s) && digit(s.slice(0, 12)) === +s[12] ? s : '';
}
let reader;
function scannerReady() {
  return (reader ||= new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = '/vendor/zxing-reader.js';
    s.onload = () => { ZXingWASM.prepareZXingModule({ overrides: { locateFile: (f) => '/vendor/' + f }, fireImmediately: true }).then(() => ok(ZXingWASM), no); };
    s.onerror = () => no(new Error('掃碼工具載入失敗')); document.head.append(s);
  }).catch((e) => { reader = null; throw e; }));
}
async function readCode(source, w, h, limit) {
  const k = Math.min(1, limit / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(source, 0, 0, c.width, c.height);
  const hits = await (await scannerReady()).readBarcodes(g.getImageData(0, 0, c.width, c.height), { formats: ['EAN13'], tryHarder: true, maxNumberOfSymbols: 4 });
  for (const r of hits) { const s = isbn13(r.text); if (s) return s; }
  return '';
}
function scan() {
  app.innerHTML = `<div class="scroll" id="body"><div class="cam"><div class="row2"><a class="link" href="#/">取消</a><button class="link u" data-act="manual">手動輸入</button></div>
    <div class="finder off"><video playsinline muted></video><p>正在開相機…</p></div><div class="say" id="say" role="status">對準書背的條碼</div></div>
    <div id="out"><div class="empty">條碼掃不到的話，可以拍一張條碼照片，或直接輸入 ISBN。<div class="btns"><label class="btn">拍條碼照片<input type="file" accept="image/*" id="shot" hidden></label><a class="btn" href="#/new">自己填</a></div></div></div></div>`;
  const video = $('video'), finder = $('.finder'), say = $('#say');
  let stream, live = true, before = '';
  const stop = () => { live = false; stream?.getTracks().forEach((t) => t.stop()); stream = null; };
  leave = stop;
  const got = (isbn) => { stop(); navigator.vibrate?.(60); found(isbn); };
  (async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera');
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      if (!live) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s; video.srcObject = s; await video.play(); await scannerReady();
      finder.classList.remove('off'); $('p', finder).remove();
    } catch (e) {
      if (!live) return;
      $('p', finder).textContent = e.name === 'NotAllowedError' ? '沒有相機權限。請到手機設定允許這個網站使用相機，或改用拍照。' : '相機打不開，請改用拍照或輸入 ISBN。';
      return;
    }
    while (live) {
      if (video.videoWidth) {
        const s = await readCode(video, video.videoWidth, video.videoHeight, 1100).catch(() => '');
        if (!live) return;
        if (s && s === before) return got(s); // two equal readings in a row, to be sure
        before = s;
      }
      await new Promise((r) => setTimeout(r, 110));
    }
  })();
  $('#shot').addEventListener('change', async (e) => {
    if (!e.target.files[0]) return;
    say.textContent = '讀取照片…';
    try {
      const img = await createImageBitmap(e.target.files[0]);
      const s = (await readCode(img, img.width, img.height, 1600)) || (await readCode(img, img.width, img.height, 3200));
      if (s) got(s); else say.textContent = '照片裡找不到書的條碼，靠近一點再拍一張';
    } catch { say.textContent = '這張照片讀不了，換一張試試'; }
  });
  app.onact = async (act) => {
    if (act !== 'manual') return;
    const d = ask('<label class="f">ISBN（書背條碼下面那排數字）<input id="isbn" inputmode="numeric" autocomplete="off" placeholder="978…"></label>', [['go', '查書'], ['', '取消']]);
    const box = $('#isbn'); box.focus(); let typed = ''; box.addEventListener('input', () => { typed = box.value; });
    if ((await d) !== 'go') return;
    const s = isbn13(typed); if (s) got(s); else toast('這組 ISBN 不正確，請再看一次');
  };
}
async function found(isbn) {
  $('.cam').innerHTML = `<div class="row2"><a class="link" href="#/">取消</a><button class="link u" data-act="again">再掃一本</button></div><div style="text-align:center;font-size:1.25rem;letter-spacing:1.5px;padding:10px 0 4px">${isbn}</div>`;
  app.onact = (act) => { if (act === 'again') scan(); };
  const own = S.books.find((b) => b.isbn === isbn);
  if (own) { toast('這本已經在書櫃裡'); return go(`#/book/${own.id}`); }
  const out = $('#out'); out.innerHTML = `<div style="padding-top:34px">${waiting('正在查這本書')}<p class="dim" style="text-align:center;padding-top:14px">國家圖書館有時候要等幾秒</p></div>`;
  let r;
  try { r = await call('lookup?isbn=' + isbn); } catch (e) { r = { book: null, sources: [], error: e.message }; }
  if (!out.isConnected) return;
  const WORD = { found: '有', none: '沒有這本', error: '連不上', off: '還沒設定金鑰' };
  const trail = r.sources.map((s) => `${s.name}：${WORD[s.result]}`).join('<br>');
  if (!r.book) {
    out.innerHTML = `<div class="empty">查不到這本書。${r.error ? esc(r.error) : ''}<p class="dim" style="font-size:1rem;margin-top:10px">${trail}</p><div class="btns"><a class="btn" href="#/new/${isbn}">自己填</a></div></div>`;
    return;
  }
  const d = r.book, p = plainTitle(d.title);
  // Of two copies with the same title, the one with notes is the one to keep.
  const twin = S.books.filter((b) => !b.isbn && (plainTitle(b.title) === p || (p.length > 3 && plainTitle(b.title).startsWith(p))))
    .sort((x, y) => S.notes.some((n) => n.book_id === y.id) - S.notes.some((n) => n.book_id === x.id))[0];
  let status = 'owned';
  const b = { id: newId(), isbn, orig_title: '', orig_author: '', oneline: '', rating: 0, page: 0, months: '', created_at: Date.now(), ...d };
  const fl = (k, v) => (v ? `<div class="fl"><small>${k}</small><span>${esc(v)}</span></div>` : '');
  out.innerHTML = `<h1 style="display:flex;justify-content:center;padding:16px 0 12px">${word('found', '是這本嗎？', 40)}</h1>
    <div class="found">${volume(b)}<div class="wood"><div class="art"></div></div>${paper('slip', fl('書名', d.title) + fl('作者', d.author) + fl('出版', d.publisher) + fl('年份', d.pub_year) + fl('來源', d.source) + '<button class="link u" data-act="fix">修改資料</button>')}</div>
    ${twin ? `<p style="padding:22px calc(24*var(--u)) 0;font-size:1.06rem;line-height:1.7">書櫃裡已經有《${esc(twin.title)}》。要把出版社、封面這些資料補進去嗎？原本的心得和評分都不會動。</p><div style="padding:18px 0 10px">${key('merge', 'merge', '更新這本')}</div><div style="text-align:center"><button class="link u" data-act="keep">當成另一本收進來</button></div>`
      : `<div class="opts">${paper('card', boxes('pick', status))}</div><div style="padding:20px 0">${key('keep', 'keep', '收進書櫃')}</div>`}<p class="dim" style="text-align:center;font-size:.9rem;line-height:1.7;padding:6px 20px 50px">${trail}</p>`;
  app.onact = async (act, v, el) => {
    if (act === 'again') return scan();
    if (act === 'pick') { status = v; $('.opts .in').innerHTML = boxes('pick', status); return; }
    if (act === 'fix') { store.set('prefill', { ...b, status }); return go('#/new/' + isbn); }
    if (act === 'keep') { const s = await saveBook(withStatus({ ...b, status: 'want' }, status)); toast('收進書櫃了'); return go(`#/book/${s.id}`); }
    if (act === 'merge') {
      const add = {}; for (const k of ['author', 'publisher', 'pub_year', 'category', 'summary', 'cover']) add[k] = twin[k] || d[k] || '';
      await saveBook({ ...twin, ...add, isbn }); toast('資料補好了'); return go(`#/book/${twin.id}`);
    }
  };
}

/* ---------- book facts ---------- */
async function shrink(file) {
  const img = await createImageBitmap(file), k = Math.min(1, 720 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82);
}
function edit(id, isbn) {
  const pre = !id && store.get('prefill'); store.del('prefill');
  const old = id && bookOf(id);
  if (id && !old) return go('#/');
  const b = old || { id: newId(), isbn: isbn || '', title: '', author: '', orig_title: '', orig_author: '', publisher: '', pub_year: '', category: '', summary: '', oneline: '', status: 'owned', rating: 0, page: 0, months: '', cover: '', created_at: Date.now(), ...(pre && pre.isbn === isbn ? pre : {}) };
  let status = b.status, cover = b.cover, image = null;
  const cats = [...new Set(S.books.map((x) => x.category).filter(Boolean))].sort();
  const f = (k, label, extra = '') => `<label class="f">${label}<input name="${k}" value="${esc(b[k] || '')}" autocomplete="off" ${extra}></label>`;
  app.innerHTML = `<div class="scroll pad"><div class="topbar"><a class="link" href="${old ? `#/book/${id}` : '#/'}">← 返回</a></div><h1 style="padding:2px calc(20*var(--u)) 0;line-height:0">${word('edit', '書籍資料', 44)}</h1>
    <form id="form">${paper('album', `<div style="display:flex;gap:18px;align-items:center"><div id="pic" style="position:relative;width:calc(112*var(--u));height:calc(160*var(--u));flex:none"></div><div><label class="link u" style="cursor:pointer">拍封面或選圖<input type="file" accept="image/*" id="cover" hidden></label><br><button type="button" class="link u" data-act="nocover">拿掉封面</button></div></div>
      ${f('title', '書名', 'required maxlength="300"')}${f('author', '作者')}<div class="f">狀態</div><div style="display:flex;flex-wrap:wrap;border-bottom:1px solid var(--line)" id="st">${boxes('pick', status)}</div>
      ${f('page', '讀到第幾頁', 'inputmode="numeric"')}${f('months', '讀完的月份（可以多個，用逗號隔開）', 'placeholder="2026-05"')}${f('category', '類別', 'list="cats"')}<datalist id="cats">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
      ${f('publisher', '出版社')}${f('pub_year', '出版年', 'inputmode="numeric"')}${f('orig_title', '原文書名')}${f('orig_author', '原文作者')}${f('isbn', 'ISBN', 'inputmode="numeric"')}
      <label class="f">簡介<textarea name="summary">${esc(b.summary)}</textarea></label>${b.oneline || old ? `<label class="f">AI 整理的一句話<textarea name="oneline" style="min-height:70px">${esc(b.oneline)}</textarea></label>` : ''}
      ${old ? '<div class="btns"><button type="button" class="link u red" data-act="burn">刪除這本書</button></div>' : ''}`, 'form')}</form><div style="padding:0 0 50px">${key('save', 'save', '存檔')}</div></div>`;
  const pic = () => { $('#pic').innerHTML = image ? `<span class="vol"><span class="art" style="background-image:var(--b-${colorOf(b.id)})"></span><img class="cv" src="${image}" alt=""><span class="gut"></span></span>` : volume({ ...b, cover }); };
  pic();
  $('#cover').addEventListener('change', async (e) => { if (!e.target.files[0]) return; try { image = await shrink(e.target.files[0]); pic(); } catch { toast('這張圖讀不了，換一張試試'); } });
  const save = async () => {
    const v = Object.fromEntries(new FormData($('#form')));
    if (!v.title.trim()) { toast('請填書名'); $('[name=title]').focus(); return; }
    if (v.isbn.trim() && !isbn13(v.isbn)) { toast('ISBN 不正確，可以先留空'); return; }
    const months = v.months.split(/[,，、]/).map((m) => m.trim().replace(/^(\d{4})[./](\d{1,2})$/, (_, y, m2) => `${y}-${two(m2)}`)).filter(Boolean).join(',');
    let next = { ...b, ...v, months };
    next = status === b.status && old ? next : withStatus({ ...next, status: b.status === status ? 'want' : b.status }, status);
    if (months && next.status === 'done') next.months = months;
    next.status = status; next.cover = image ? 'photo:' + Date.now() : cover;
    if (image) await call('cover/' + b.id, 'PUT', { image }); else if (!cover && b.cover.startsWith('photo:')) await call('cover/' + b.id, 'DELETE');
    await saveBook(next); toast('存好了'); go(`#/book/${b.id}`);
  };
  $('#form').addEventListener('submit', (e) => { e.preventDefault(); save().catch((x) => toast(x.message)); });
  app.onact = async (act, v) => {
    if (act === 'pick') { status = v; $('#st').innerHTML = boxes('pick', status); return; }
    if (act === 'nocover') { image = null; cover = ''; pic(); return; }
    if (act === 'save') return save();
    if (act === 'burn') {
      const n = S.notes.filter((x) => x.book_id === id).length;
      if ((await ask(`要刪除《${esc(b.title)}》嗎？${n ? `裡面的 ${n} 則紀錄也會一起刪掉。` : ''}刪了就找不回來。`, [['yes', '刪除'], ['', '留著']])) !== 'yes') return;
      await call('books/' + id, 'DELETE'); S.books = S.books.filter((x) => x.id !== id); S.notes = S.notes.filter((x) => x.book_id !== id); keepState(); toast('刪除了'); go('#/');
    }
  };
}

/* ---------- year ---------- */
function year() {
  const reads = S.books.filter((b) => b.status === 'done').flatMap((b) => b.months.split(',').filter(Boolean).map((m) => ({ b, y: +m.slice(0, 4), m: m.slice(5) })));
  const years = [...new Set([new Date().getFullYear(), ...reads.map((r) => r.y)])].sort((a, b) => b - a);
  const y = view.year || reads.reduce((t, r) => Math.max(t, r.y), 0) || years[0];
  const mine = reads.filter((r) => r.y === y), ids = new Set(mine.map((r) => r.b.id));
  const c = (k) => S.notes.filter((n) => n.kind === k && ids.has(n.book_id)).length;
  const lost = S.books.filter((b) => b.status === 'done' && !b.months).length;
  const cell = (m, label) => {
    const r = mine.filter((x) => x.m === m), n = r.length, ov = n > 1 ? Math.max(18, (n * 45 - 98) / (n - 1)) : 0;
    const fan = `<span class="fan">${r.map((x, i) => `<span class="st art" style="--ov:${i < n - 1 ? ov : 0};background-image:var(--s${(x.b.id.charCodeAt(5) + i) % 3 + 1});transform:rotate(${[-3, 2, 4][i % 3]}deg)"></span>`).join('')}</span>`;
    return `<div class="mo"><small>${label}</small>${n ? `<button class="in2" data-act="month" data-v="${m}" aria-label="${label}讀完 ${n} 本">${fan}</button>` : ''}</div>`;
  };
  app.innerHTML = `<div class="shelfpage pad"><header class="head"><h1>${word('year', '年度回顧', 46)}</h1><label><select id="yr" aria-label="年份" class="u" style="border:0;background:none;font-size:1.45rem;min-height:44px">${years.map((v) => `<option ${v === y ? 'selected' : ''}>${v}</option>`).join('')}</select></label></header>
    <div class="list"><div class="scroll">${paper('album', `<div style="display:flex;justify-content:space-between;align-items:center"><div><div style="display:flex;align-items:baseline;gap:8px;font-size:1.13rem"><span>讀完</span><span class="red" style="font-size:3.5rem;line-height:1">${ids.size}</span><span>本</span></div><div class="dim" style="font-size:.95rem;margin-top:4px">短句 ${c('short')}、佳句 ${c('quote')}、長心得 ${c('essay')}</div></div><span class="pm">${postmark('讀完', y)}</span></div>
      <div class="grid">${Array.from({ length: 12 }, (_, i) => cell(two(i + 1), i + 1 + ' 月')).join('')}${mine.some((r) => r.m === '未知') ? cell('未知', '月份不記得') : ''}</div>${lost ? `<p class="dim" style="font-size:.95rem;line-height:1.7;margin-top:16px">另外有 ${lost} 本讀完的書沒有填月份。</p>` : ''}`, 'yr')}</div></div>${nav('t')}</div>`;
  $('#yr').addEventListener('change', (e) => { view.year = +e.target.value; year(); });
  app.onact = async (act, v) => {
    if (act !== 'month') return;
    const r = mine.filter((x) => x.m === v);
    const to = await ask(r.map((x) => `<button class="opt" value="${x.b.id}"><span class="bx" style="border:0" aria-hidden="true"></span><span>${esc(x.b.title)}</span></button>`).join(''), [['', '關上']]);
    if (to) go('#/book/' + to);
  };
}

/* ---------- settings, backup ---------- */
function settings() {
  const THEMES = [['auto', '跟著手機', '手機轉深色時一起轉'], ['light', '淺色', '白底'], ['dark', '深色', '夜間閱讀']];
  app.innerHTML = `<div class="scroll pad"><div class="topbar"><a class="link" href="#/">← 書櫃</a></div><h1 style="padding:2px calc(20*var(--u)) 12px;line-height:0">${word('set', '設定', 46)}</h1>
    ${paper('card', '<div style="padding:20px 26px;min-height:130px"><div class="dim" style="font-size:.94rem">01.02  p.48</div><div class="note" style="border:0;padding:0"><span class="t">寫信給自己，也是種陪伴。讀到喜歡的地方就停下來，記一句，之後翻到還會想起那天。</span></div></div>', 'form').replace('class="paper form"', 'class="paper" style="margin:0 calc(16*var(--u))"')}
    <div style="padding:10px calc(24*var(--u)) 60px"><div class="sec" style="display:flex;justify-content:space-between;border:0;padding:0;margin-top:18px"><label for="fs">字體大小</label><span id="fsn" style="font-weight:500">${SIZE_NAMES[look.size]}</span></div>
    <div style="display:flex;align-items:center;gap:14px"><span aria-hidden="true" style="font-size:15px">字</span><input id="fs" type="range" min="-2" max="4" step="1" value="${look.size}"><span aria-hidden="true" style="font-size:28px">字</span></div>
    <div class="sec" style="display:flex;justify-content:space-between;border:0;padding:0;margin-top:18px"><label for="lh">行距</label><span id="lhn" style="font-weight:500">${LEAD_NAMES[look.lead]}</span></div>
    <div style="display:flex;align-items:center;gap:14px"><span aria-hidden="true" style="font-size:15px">密</span><input id="lh" type="range" min="0" max="4" step="1" value="${look.lead}"><span aria-hidden="true" style="font-size:15px">鬆</span></div>
    <div class="sec" style="margin-top:14px">外觀</div><div id="th">${THEMES.map(([k, t, n]) => `<button class="opt" data-act="theme" data-v="${k}" aria-pressed="${look.theme === k}"><span class="bx" aria-hidden="true">${look.theme === k ? 'X' : ''}</span><span>${t}</span><small>${n}</small></button>`).join('')}</div>
    <div class="sec">手感</div>${[['sound', '打字和按鍵聲', '手機靜音時不會響'], ['motion', '打字和按鍵動畫', '']].map(([k, t, n]) => `<button class="opt" data-act="feel" data-v="${k}" aria-pressed="${feel[k]}"><span class="bx" aria-hidden="true">${feel[k] ? 'X' : ''}</span><span>${t}</span><small>${n}</small></button>`).join('')}
    ${mine() ? '' : '<div class="sec">編輯</div><a class="opt" style="text-decoration:none" href="#/login"><span></span><span>我是書櫃主人</span><small>登入</small></a><!--'}<div class="sec">資料</div><label class="opt" style="cursor:pointer"><span class="bx" style="border:0;width:0;margin-right:-14px"></span><span>匯入備份或 Notion 紀錄</span><small>選檔案</small><input type="file" id="imp" accept=".json,application/json" hidden></label>
    <button class="opt" data-act="export"><span class="bx" style="border:0;width:0;margin-right:-14px"></span><span>匯出備份</span><small>${S.books.length} 本、${S.notes.length} 則</small></button>
    <button class="opt" data-act="out"><span class="bx" style="border:0;width:0;margin-right:-14px"></span><span>登出</span></button>${mine() ? '' : '-->'}</div></div>`;
  $('#lh').addEventListener('input', (e) => { look.lead = +e.target.value; store.set('lead', look.lead); $('#lhn').textContent = LEAD_NAMES[look.lead]; dress(); });
  $('#fs').addEventListener('input', (e) => { look.size = +e.target.value; store.set('size', look.size); $('#fsn').textContent = SIZE_NAMES[look.size]; dress(); });
  $('#imp')?.addEventListener('change', async (e) => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    try {
      let d; try { d = JSON.parse(await file.text()); } catch { throw new Error('這不是備份檔'); }
      if (d?.app !== 'reading' || !Array.isArray(d.books)) throw new Error('這不是讀書桌的備份檔');
      const same = d.books.filter((b) => bookOf(b.id)).length;
      if ((await ask(`檔案裡有 ${d.books.length} 本書、${d.notes.length} 則紀錄。${same ? `<br>其中 ${same} 本書櫃裡已經有，會用檔案裡的內容蓋過去。` : ''}`, [['yes', '匯入'], ['', '取消']])) !== 'yes') return;
      const r = await during('正在收進書櫃', (async () => {
        const done = await call('import', 'POST', { books: d.books, notes: d.notes });
        const c = Object.entries(d.covers || {});
        for (let i = 0; i < c.length; i += 8) await call('import', 'POST', { books: [], notes: [], covers: Object.fromEntries(c.slice(i, i + 8)) });
        await refresh(); return done;
      })());
      toast(`匯入 ${r.books} 本書、${r.notes} 則紀錄`); go('#/');
    } catch (x) { toast(x.message); }
  });
  app.onact = async (act, v) => {
    if (act === 'theme') { look.theme = v; store.set('theme', v); dress(); app.querySelectorAll('[data-act=theme]').forEach((b) => { const on = b.dataset.v === v; b.setAttribute('aria-pressed', on); $('.bx', b).textContent = on ? 'X' : ''; }); return; }
    if (act === 'out') { await call('logout', 'POST', {}).catch(() => {}); S.owner = false; keepState(); toast('登出了，現在只能看'); go('#/'); return; }
    if (act === 'export') {
      toast('準備備份…'); await refresh();
      const covers = {};
      for (const b of S.books.filter((x) => x.cover.startsWith('photo:'))) {
        const res = await fetch('/api/cover/' + b.id); if (!res.ok) continue;
        const blob = await res.blob(); covers[b.id] = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
      }
      const file = new File([JSON.stringify({ app: 'reading', version: 1, books: S.books, notes: S.notes, covers })], `reading-backup-${ymd(Date.now()).replaceAll('.', '')}.json`, { type: 'application/json' });
      if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
      }
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    }
  };
}

/* ---------- way in ---------- */
function login() {
  leave?.(); leave = null;
  const first = S.claimed === false;
  app.innerHTML = `<div class="scroll pad" style="display:flex;flex-direction:column;justify-content:center;gap:22px;padding-bottom:10vh"><h1 style="text-align:center;line-height:0">${word('desk', '讀書桌', 58)}</h1>
    <form id="login" style="padding:0 calc(46*var(--u))"><p style="font-size:1.06rem;line-height:1.8;padding-bottom:8px">${first ? '第一次使用，先取一組密碼。之後誰都能看這個書櫃，只有知道密碼的人能新增和修改。' : '看書櫃不用密碼。要新增或修改，請輸入密碼。'}</p>
    <input type="text" name="u" value="reading-desk" autocomplete="username" hidden><label class="f">${first ? '取一組密碼（至少 6 個字）' : '密碼'}<input type="password" name="p" autocomplete="${first ? 'new-password' : 'current-password'}" required ${first ? 'minlength="6"' : ''}></label>
    ${first ? '<label class="f">再打一次<input type="password" name="p2" autocomplete="new-password" required></label>' : ''}<p id="why" class="red" role="alert" style="min-height:2.6em;padding-top:10px;line-height:1.6"></p>${key('enter', 'open', '打開', 'type="submit"')}
    ${first ? '' : '<div style="text-align:center;padding-top:10px"><a class="link u" href="#/">只看看就好</a></div>'}</form></div>`;
  app.onact = null;
  $('#login').addEventListener('submit', async (e) => {
    e.preventDefault(); const k = $('.key'), f = new FormData(e.target);
    if (first && f.get('p') !== f.get('p2')) { $('#why').textContent = '兩次打的不一樣'; return; }
    k.disabled = true;
    try { await during('正在打開書櫃', call(first ? 'setup' : 'login', 'POST', { password: f.get('p') }).then(refresh)); go(/^#\/login/.test(location.hash) ? '#/' : location.hash || '#/'); } catch (x) { k.disabled = false; $('#why').textContent = x.message; if (x.status === 409) await refresh().catch(() => {}); }
  });
}
function go(hash) { if (location.hash === hash || (hash === '#/' && !location.hash)) route(); else location.hash = hash; }
function route() {
  field()?.blur(); settle();
  leave?.(); leave = null; app.onact = null;
  if (S.claimed === false) return login();
  const [page, a, b, c] = location.hash.replace(/^#\/?/, '').split('/');
  if (!mine() && ['write', 'essay', 'scan', 'edit', 'new', 'login'].includes(page)) return login();
  ({ login: () => go('#/'), book: () => book(a), write: () => write(a, b, c), essay: () => essay(a), scan, edit: () => edit(a), new: () => edit('', a), year, set: settings })[page]?.() ?? (page ? 0 : shelf());
}
window.addEventListener('hashchange', route);
app.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
  const { act, v } = el.dataset;
  try {
    if (act === 'enter') return;
    if (act === 'reload') return location.reload();
    if (act === 'feel') { feel[v] = !feel[v]; store.set(v, feel[v]); still(); el.setAttribute('aria-pressed', feel[v]); el.querySelector('.bx').textContent = feel[v] ? 'X' : ''; if (feel[v]) setTimeout(() => play('bell'), 120); return; }
    if (act === 'mode') { view.mode = v; view.top = 0; store.set('mode', v); return shelf(); }
    if (act === 'tab') { view.tab = v; view.top = 0; return shelf(); }
    if (act === 'find') { view.find = !view.find; if (!view.find) view.q = ''; shelf(); return $('#q')?.focus(); }
    const id = location.hash.startsWith('#/book/') && location.hash.slice(7);
    if (id) {
      const b = bookOf(id);
      if (act === 'sub') { view.sub[id] = v; return redrawBook(id); }
      if (act === 'rate') { await saveBook({ ...b, rating: b.rating === +v ? 0 : +v }); redrawBook(id); app.querySelectorAll('[data-act=rate]').forEach((x, i) => { if (i < bookOf(id).rating) move(x, [{ transform: 'scale(.6)' }, { transform: 'scale(1.25)' }, { transform: 'none' }], { duration: 260, delay: i * 45 }); }); return; }
      if (act === 'status') {
        const s = await ask(Object.entries(STATUS).map(([k, t]) => `<button class="opt" value="${k}"><span class="bx" aria-hidden="true">${b.status === k ? 'X' : ''}</span><span>${t}</span></button>`).join(''), [['', '不改']]);
        if (s && s !== b.status) { await saveBook(withStatus(b, s)); redrawBook(id); play('stamp'); move($('[data-act=status]'), [{ transform: 'scale(1.7)', opacity: 0 }, { transform: 'scale(.94)', opacity: 1, offset: 0.7 }, { transform: 'none' }], { duration: 300, easing: 'ease-in' }); }
        return;
      }
    }
    if (app.onact) { el.disabled = true; try { await app.onact(act, v, el); } finally { el.disabled = false; } }
  } catch (x) { toast(x.message + (act === 'type' ? '，草稿還在' : '')); }
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
// The first screen is shown only when it is whole: the latest data, then its lettering, pictures and covers.
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
function picture(src) { return new Promise((ok) => { const i = new Image(); i.onload = i.onerror = ok; i.src = src; }); }
async function whole() {
  await new Promise((ok) => setTimeout(ok, 30)); // let the page ask for what it needs
  const root = getComputedStyle(document.documentElement), seen = (e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };
  const art = ['--wall', '--bar', '--plank', '--sheet', '--b-red', '--b-olive', '--b-navy', '--b-brown', '--b-black'].map((v) => /url\("?([^")]+)/.exec(root.getPropertyValue(v))?.[1]).filter(Boolean);
  const words = [...app.querySelectorAll('.w')].filter(seen).map((e) => { const c = getComputedStyle(e); return /url\("?([^")]+)/.exec(`${c.maskImage} ${c.webkitMaskImage} ${c.backgroundImage}`)?.[1]; }).filter(Boolean);
  const covers = [...app.querySelectorAll('img')].filter((i) => !i.complete && seen(i)).map((i) => new Promise((ok) => { i.addEventListener('load', ok); i.addEventListener('error', ok); }));
  await Promise.all([document.fonts?.ready, ...[...new Set([...art, ...words])].map(picture), ...covers]);
}
(async () => {
  const asked = refresh();
  let late = false;
  try {
    // With an earlier copy on the phone there is something to show when the network is hopeless; without one, wait it out.
    late = S.books.length ? await Promise.race([asked.then(() => false), pause(8000).then(() => true)]) : (await asked, false);
    route();
    if (late) toast('網路有點慢，先看上次的資料');
  } catch (e) {
    if (S.books.length) { route(); toast(e.message + '，先看上次的資料'); }
    else app.innerHTML = `<div class="empty pad">${esc(e.message)}<div class="btns"><button class="btn" data-act="reload">再試一次</button></div></div>`;
  }
  await Promise.all([typed(), Promise.race([whole().catch(() => {}), pause(4000)])]); // one cover on a slow site must not hold up the rest
  splash.className = '';
  if (late) asked.then((fresh) => { if (fresh && !$('#login') && !/#\/(write|essay|edit|new|scan)/.test(location.hash)) route(); }, () => {});
})();
