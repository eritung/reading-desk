import { lookup, cleanIsbn } from './books.js';

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS books (
    id TEXT PRIMARY KEY, isbn TEXT NOT NULL DEFAULT '', title TEXT NOT NULL, author TEXT NOT NULL DEFAULT '',
    orig_title TEXT NOT NULL DEFAULT '', orig_author TEXT NOT NULL DEFAULT '', publisher TEXT NOT NULL DEFAULT '',
    pub_year TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '', summary TEXT NOT NULL DEFAULT '',
    oneline TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'want', rating INTEGER NOT NULL DEFAULT 0,
    page INTEGER NOT NULL DEFAULT 0, months TEXT NOT NULL DEFAULT '', cover TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY, book_id TEXT NOT NULL, kind TEXT NOT NULL, page TEXT NOT NULL DEFAULT '', text TEXT NOT NULL,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS notes_book ON notes(book_id)`,
  `CREATE TABLE IF NOT EXISTS covers (book_id TEXT PRIMARY KEY, type TEXT NOT NULL, data TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS logins (id INTEGER PRIMARY KEY CHECK (id = 1), fails INTEGER NOT NULL, until INTEGER NOT NULL)`,
];
let ready;
const ensure = (db) => (ready ||= db.batch(SCHEMA.map((s) => db.prepare(s))).catch((e) => { ready = null; throw e; }));

const BOOK = ['id', 'isbn', 'title', 'author', 'orig_title', 'orig_author', 'publisher', 'pub_year', 'category', 'summary', 'oneline', 'status', 'rating', 'page', 'months', 'cover', 'created_at', 'updated_at'];
const NOTE = ['id', 'book_id', 'kind', 'page', 'text', 'created_at', 'updated_at'];
const ID = /^[A-Za-z0-9_-]{4,64}$/;
const MAX_JSON = 4_000_000;

class Bad extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
const str = (v, max) => String(v ?? '').slice(0, max);
const int = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.trunc(Number(v)) || 0));

export function cleanBook(b) {
  if (!ID.test(b?.id)) throw new Bad('書的編號不正確');
  const title = str(b.title, 300).trim();
  if (!title) throw new Bad('請填書名');
  const now = Date.now();
  const cover = str(b.cover, 1000);
  return {
    id: b.id, isbn: cleanIsbn(b.isbn), title, author: str(b.author, 200).trim(), orig_title: str(b.orig_title, 300).trim(),
    orig_author: str(b.orig_author, 200).trim(), publisher: str(b.publisher, 200).trim(), pub_year: str(b.pub_year, 10).trim(),
    category: str(b.category, 60).trim(), summary: str(b.summary, 4000).trim(), oneline: str(b.oneline, 1000).trim(),
    status: ['want', 'owned', 'reading', 'done'].includes(b.status) ? b.status : 'want', rating: int(b.rating, 0, 5), page: int(b.page, 0, 99999),
    months: str(b.months, 200).split(',').map((m) => m.trim()).filter((m) => /^\d{4}-(0[1-9]|1[0-2]|未知)$/.test(m)).join(','),
    cover: /^https:\/\//.test(cover) || /^photo:\d+$/.test(cover) ? cover : '',
    created_at: int(b.created_at, 1, 9e15) || now, updated_at: int(b.updated_at, 1, 9e15) || now,
  };
}
export function cleanNote(n) {
  if (!ID.test(n?.id) || !ID.test(n?.book_id)) throw new Bad('紀錄的編號不正確');
  const text = str(n.text, 60000).trim();
  if (!text) throw new Bad('內容是空的');
  const now = Date.now();
  return { id: n.id, book_id: n.book_id, kind: ['short', 'quote', 'essay'].includes(n.kind) ? n.kind : 'short', page: str(n.page, 12).trim(), text, created_at: int(n.created_at, 1, 9e15) || now, updated_at: int(n.updated_at, 1, 9e15) || now };
}
// Many rows travel as one JSON parameter, so an import is two statements however long it is.
const upsert = (db, table, cols, rows) => db.prepare(
  `INSERT INTO ${table} (${cols.join(',')}) SELECT ${cols.map((c) => `json_extract(value,'$.${c}')`).join(',')} FROM json_each(?1) WHERE true
   ON CONFLICT(id) DO UPDATE SET ${cols.filter((c) => c !== 'id' && c !== 'created_at').map((c) => `${c}=excluded.${c}`).join(',')}`,
).bind(JSON.stringify(rows));

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function sign(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const DAYS = 180;
const cookie = (value, age, url) => `desk=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${url.protocol === 'https:' ? '; Secure' : ''}`;
async function signedIn(req, env) {
  const m = /(?:^|;\s*)desk=(\d+)\.([0-9a-f]{64})/.exec(req.headers.get('Cookie') || '');
  return !!m && Number(m[1]) > Date.now() && same(m[2], await sign(env.APP_PASSWORD, 'desk.' + m[1]));
}

const json = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers } });
async function body(req) {
  if (!(req.headers.get('Content-Type') || '').startsWith('application/json')) throw new Bad('格式不正確', 415);
  if (Number(req.headers.get('Content-Length')) > MAX_JSON) throw new Bad('檔案太大', 413);
  const text = await req.text();
  if (text.length > MAX_JSON) throw new Bad('檔案太大', 413);
  try { return JSON.parse(text); } catch { throw new Bad('格式不正確'); }
}

async function login(req, env, url) {
  const db = env.DB, now = Date.now();
  const row = await db.prepare('SELECT fails, until FROM logins WHERE id = 1').first();
  if (row && row.until > now) throw new Bad(`試太多次了，請 ${Math.ceil((row.until - now) / 60000)} 分鐘後再試`, 429);
  const given = String((await body(req)).password || '');
  if (!same(await sign(env.APP_PASSWORD, 'pw'), await sign(given || ' ', 'pw'))) {
    const fails = (row && row.until === 0 ? row.fails : 0) + 1;
    await db.prepare('INSERT INTO logins (id, fails, until) VALUES (1, ?1, ?2) ON CONFLICT(id) DO UPDATE SET fails = ?1, until = ?2')
      .bind(fails, fails >= 8 ? now + 15 * 60000 : 0).run();
    throw new Bad('密碼不對', 401);
  }
  await db.prepare('DELETE FROM logins').run();
  const until = now + DAYS * 864e5;
  return json({ ok: true }, 200, { 'Set-Cookie': cookie(`${until}.${await sign(env.APP_PASSWORD, 'desk.' + until)}`, DAYS * 86400, url) });
}

async function api(req, env) {
  const url = new URL(req.url), path = url.pathname.slice(5), method = req.method;
  // Without a password nothing is served: an address on workers.dev is open to anyone who finds it.
  if (!env.APP_PASSWORD) throw new Bad('這個 app 還讀不到 APP_PASSWORD。請到 Cloudflare 這個 Worker 的 Settings → Variables and Secrets 新增（不是 Build 裡的變數），名稱要完全一樣，存檔後按 Deploy。', 503);
  if (env.APP_PASSWORD.length < 8) throw new Bad('讀到 APP_PASSWORD 了，但是太短，至少要 8 個字。請改長一點再按 Deploy。', 503);
  await ensure(env.DB);
  const db = env.DB;
  if (path === 'login' && method === 'POST') return login(req, env, url);
  if (path === 'logout' && method === 'POST') return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0, url) });
  if (!(await signedIn(req, env))) throw new Bad('請先登入', 401);

  if (path === 'state' && method === 'GET') {
    const [b, n] = await db.batch([db.prepare(`SELECT ${BOOK.join(',')} FROM books`), db.prepare(`SELECT ${NOTE.join(',')} FROM notes`)]);
    return json({ books: b.results, notes: n.results });
  }
  if (path === 'lookup' && method === 'GET') {
    const isbn = cleanIsbn(url.searchParams.get('isbn'));
    if (!isbn) throw new Bad('ISBN 不正確');
    return json(await lookup(isbn, env));
  }
  if (path === 'import' && method === 'POST') {
    const d = await body(req);
    if (!Array.isArray(d?.books) || !Array.isArray(d?.notes) || d.books.length > 5000 || d.notes.length > 20000) throw new Bad('這不是讀書桌的備份檔');
    const books = d.books.map(cleanBook), notes = d.notes.map(cleanNote), covers = [];
    for (const [id, c] of Object.entries(d.covers || {})) if (ID.test(id)) covers.push({ id, ...photo(c) });
    const run = [];
    if (books.length) run.push(upsert(db, 'books', BOOK, books));
    if (notes.length) run.push(upsert(db, 'notes', NOTE, notes));
    for (const c of covers.slice(0, 40)) run.push(saveCover(db, c.id, c));
    if (run.length) await db.batch(run);
    return json({ books: books.length, notes: notes.length });
  }
  const [kind, id] = path.split('/');
  if (!ID.test(id || '')) throw new Bad('找不到', 404);
  if (kind === 'books') {
    if (method === 'PUT') { const b = cleanBook({ ...(await body(req)), id }); await upsert(db, 'books', BOOK, [b]).run(); return json(b); }
    if (method === 'DELETE') {
      await db.batch([db.prepare('DELETE FROM notes WHERE book_id = ?').bind(id), db.prepare('DELETE FROM covers WHERE book_id = ?').bind(id), db.prepare('DELETE FROM books WHERE id = ?').bind(id)]);
      return json({ ok: true });
    }
  }
  if (kind === 'notes') {
    if (method === 'PUT') {
      const n = cleanNote({ ...(await body(req)), id });
      if (!(await db.prepare('SELECT 1 FROM books WHERE id = ?').bind(n.book_id).first())) throw new Bad('找不到這本書', 404);
      await upsert(db, 'notes', NOTE, [n]).run(); return json(n);
    }
    if (method === 'DELETE') { await db.prepare('DELETE FROM notes WHERE id = ?').bind(id).run(); return json({ ok: true }); }
  }
  if (kind === 'cover') {
    if (method === 'GET') {
      const c = await db.prepare('SELECT type, data FROM covers WHERE book_id = ?').bind(id).first();
      if (!c) throw new Bad('沒有封面', 404);
      return new Response(Uint8Array.from(atob(c.data), (x) => x.charCodeAt(0)), { headers: { 'Content-Type': c.type, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } });
    }
    if (method === 'PUT') { await saveCover(db, id, photo((await body(req)).image)).run(); return json({ ok: true }); }
    if (method === 'DELETE') { await db.prepare('DELETE FROM covers WHERE book_id = ?').bind(id).run(); return json({ ok: true }); }
  }
  throw new Bad('找不到', 404);
}
function photo(image) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(image || ''));
  if (!m || m[2].length > 900000) throw new Bad('封面圖片不正確或太大');
  return { type: m[1], data: m[2] };
}
const saveCover = (db, id, c) => db.prepare('INSERT INTO covers (book_id, type, data) VALUES (?1, ?2, ?3) ON CONFLICT(book_id) DO UPDATE SET type = ?2, data = ?3').bind(id, c.type, c.data);

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try { return await api(req, env); } catch (e) {
      if (e instanceof Bad) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: '伺服器出錯了，請稍後再試' }, 500);
    }
  },
};
