// Looks a book up by ISBN: National Central Library (Taiwan) first, then Google Books, then Open Library.
// The way the NCL pages are walked and read is adapted from gitmaruneko/reading-passbook (MIT, see NOTICES.md).

const NCL = 'https://isbn.ncl.edu.tw/NEW_ISBNNet/';
const TIMEOUT = 8000;

export function cleanIsbn(value) {
  let s = String(value || '').toUpperCase().replace(/[^0-9X]/g, '');
  if (/^\d{9}[\dX]$/.test(s)) {
    const base = '978' + s.slice(0, 9);
    s = base + checkDigit(base);
  }
  return /^97[89]\d{10}$/.test(s) && checkDigit(s.slice(0, 12)) === Number(s[12]) ? s : '';
}
function checkDigit(twelve) {
  const sum = [...twelve].reduce((t, c, i) => t + Number(c) * (i % 2 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10;
}

const NAMED = { nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
const plain = (html) => String(html)
  .replace(/<[^>]*>/g, ' ')
  .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, k) => {
    if (k[0] !== '#') return NAMED[k] ?? all;
    const code = k[1].toLowerCase() === 'x' ? parseInt(k.slice(2), 16) : Number(k.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : '';
  })
  .replace(/\s+/g, ' ').trim();
const attr = (tag, name) => {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag || '');
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : '';
};

// One NCL record: a table of two-cell rows (title, author ...) and a table of editions, one ISBN a row.
export function parseNcl(html, isbn) {
  const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) =>
    [...r[1].matchAll(/<t[dh]\b([^>]*)>([\s\S]*?)<\/t[dh]>/gi)].map((c) => ({
      label: attr(c[1], 'aria-label') || attr(c[1], 'data-th'),
      text: plain(c[2]),
      image: attr(/<img\b([^>]*)>/i.exec(c[2])?.[1], 'src').replaceAll('&amp;', '&'),
    })));
  const field = {};
  for (const r of rows) if (r.length === 2 && r[0].label) field[r[0].label] = r[1].text;
  for (const r of rows) {
    const cell = Object.fromEntries(r.map((c) => [c.label, c]));
    const ids = (cell['ISBN(裝訂方式)']?.text || '').match(/97[89][\d-]{10,16}|\d[\d-]{8,12}[\dX]/g) || [];
    if (!ids.some((id) => cleanIsbn(id) === isbn) || !field['書名']) continue;
    const roc = /^(\d{2,3})\/\d{1,2}$/.exec(cell['出版年月']?.text || '');
    const img = cell['封面']?.image || '';
    return {
      title: field['書名'],
      author: (field['作者'] || '').replace(/\s*(著|作|撰)\s*$/, ''),
      publisher: field['出版機構'] || '',
      pub_year: roc ? String(Number(roc[1]) + 1911) : (/\d{4}/.exec(cell['出版年月']?.text || '')?.[0] || ''),
      category: field['主題'] || field['分類'] || field['建議上架分類'] || '',
      summary: field['內容簡介'] || field['簡介'] || '',
      cover: img && !img.includes('no_cover') && !img.startsWith('data:') ? new URL(img, NCL).href : '',
      source: '國家圖書館',
    };
  }
  return null;
}

async function fromNcl(isbn, signal) {
  const jar = new Map();
  const read = async (path) => {
    let url = new URL(path, NCL);
    for (let hop = 0; hop < 6; hop++) {
      if (url.origin !== 'https://isbn.ncl.edu.tw') throw new Error('unexpected host');
      const res = await fetch(url.href, {
        signal, redirect: 'manual',
        headers: { 'User-Agent': 'ReadingDesk/1.0 (personal use)', Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') },
      });
      for (const c of res.headers.getSetCookie()) {
        const pair = c.split(';')[0], i = pair.indexOf('=');
        if (i > 0) jar.set(pair.slice(0, i), pair.slice(i + 1));
      }
      if (res.status >= 300 && res.status < 400) { await res.body?.cancel(); url = new URL(res.headers.get('Location'), url); continue; }
      if (!res.ok) { await res.body?.cancel(); throw new Error('HTTP ' + res.status); }
      return res.text();
    }
    throw new Error('too many redirects');
  };
  const html = await read('H30_SearchBooks.php?' + new URLSearchParams({ Pact: 'Search', Pval: isbn }));
  const links = [...new Set([...html.matchAll(/<a\b([^>]*)>/gi)]
    .map((m) => attr(m[1], 'href').replaceAll('&amp;', '&'))
    .filter((h) => h.startsWith('main_DisplayRecord.php?')))];
  if (!links.length && !/找到\s*0\s*筆/.test(plain(html))) throw new Error('page layout changed');
  for (const link of links.slice(0, 3)) {
    const book = parseNcl(await read(link), isbn);
    if (book) return book;
  }
  return null;
}

async function fromGoogle(isbn, signal, env) {
  const ask = async (country) => {
    const q = new URLSearchParams({ q: 'isbn:' + isbn });
    if (country) q.set('country', country);
    q.set('key', env.GOOGLE_BOOKS_API_KEY);
    const res = await fetch('https://www.googleapis.com/books/v1/volumes?' + q, { signal });
    if (!res.ok) { await res.body?.cancel(); throw new Error('HTTP ' + res.status); }
    const hit = ((await res.json()).items || []).find((i) =>
      i.volumeInfo?.title && i.volumeInfo.industryIdentifiers?.some((d) => cleanIsbn(d.identifier) === isbn));
    return hit?.volumeInfo;
  };
  const v = (await ask('TW')) || (await ask(''));
  return v ? {
    title: v.title + (v.subtitle ? '：' + v.subtitle : ''), author: (v.authors || []).join('、'),
    publisher: v.publisher || '', pub_year: (v.publishedDate || '').slice(0, 4), category: '',
    summary: (v.description || '').slice(0, 1500), cover: (v.imageLinks?.thumbnail || '').replace(/^http:/, 'https:'),
    source: 'Google Books',
  } : null;
}

async function fromOpenLibrary(isbn, signal) {
  const key = 'ISBN:' + isbn;
  const res = await fetch('https://openlibrary.org/api/books?' + new URLSearchParams({ bibkeys: key, jscmd: 'data', format: 'json' }), { signal });
  if (!res.ok) { await res.body?.cancel(); throw new Error('HTTP ' + res.status); }
  const d = (await res.json())[key];
  return d?.title ? {
    title: d.title, author: (d.authors || []).map((a) => a.name).join('、'),
    publisher: (d.publishers || []).map((p) => p.name).join('、'), pub_year: /\d{4}/.exec(d.publish_date || '')?.[0] || '',
    category: '', summary: '', cover: d.cover?.medium || '', source: 'Open Library',
  } : null;
}

// All sources run side by side. The first in the list with a title wins; the others fill its blanks.
export async function lookup(isbn, env) {
  const list = [['國家圖書館', fromNcl]];
  if (env.GOOGLE_BOOKS_API_KEY) list.push(['Google Books', fromGoogle]);
  list.push(['Open Library', fromOpenLibrary]);
  const done = await Promise.allSettled(list.map(([, f]) => f(isbn, AbortSignal.timeout(TIMEOUT), env)));
  const sources = done.map((r, i) => ({
    name: list[i][0],
    result: r.status === 'rejected' ? 'error' : r.value ? 'found' : 'none',
    ...(r.status === 'rejected' ? { detail: String(r.reason?.message || r.reason).slice(0, 80) } : {}),
  }));
  if (!env.GOOGLE_BOOKS_API_KEY) sources.splice(1, 0, { name: 'Google Books', result: 'off' });
  const hits = done.filter((r) => r.status === 'fulfilled' && r.value).map((r) => r.value);
  if (!hits.length) return { book: null, sources };
  const book = { ...hits[0], isbn };
  for (const h of hits.slice(1)) for (const k of ['author', 'publisher', 'pub_year', 'summary', 'cover']) book[k] ||= h[k];
  return { book, sources };
}
