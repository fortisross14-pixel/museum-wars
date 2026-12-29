/* ============================================================
   VAULT — where saved games live.
   The game reads and writes a copy in memory, at once. Behind it:
     1. a database (IndexedDB) of this game's own, the real home;
     2. localStorage, for the moment the page closes, and when a
        browser has no database at all;
     3. a second copy in Cache Storage, in case the browser clears
        the database.
   A write never lands on top of a newer one from another window:
   the comparison happens inside the write itself.
   ============================================================ */
const DB_NAME = 'museum-wars-saves', STORE = 'files';
const LOCAL = 'museum-wars-file:';                  // this game's own prefix; nothing else is ever touched
const OLD = 'museum-tycoon-';                       // where saves lived before
const SPARE = 'mw-spare-saves', SPARE_URL = './spare-saves.json';
const OPEN_MS = 6000, OP_MS = 5000;
const WINDOW_ID = Math.random().toString(36).slice(2);

interface Rec { key: string; text: string; at: number; rev: number; by: string;
  /** saved while the database could not be reached, so its revision number means nothing */
  apart?: boolean; }
type Merge = (mine: string, theirs: string) => string;

const files = new Map<string, Rec>();
/** last revision this window knows is stored, per file */
const base = new Map<string, number>();
const waiting = new Set<string>();
const merges = new Map<string, Merge>();
let changed: () => void = () => {};

export const vault = {
  /** 'slow' is not empty: the saves could not be read yet */
  state: 'loading' as 'loading' | 'slow' | 'ready',
  home: 'db' as 'db' | 'local',
  lastSaved: 0,
  /** saving is failing right now */
  trouble: false,
  /** another window has saved a newer game over this one */
  conflict: null as string | null,
};
export const onVault = (cb: () => void) => { changed = cb; };
export const mergeWith = (key: string, m: Merge) => { merges.set(key, m); };

const limit = <T>(p: Promise<T>, ms: number) => new Promise<T>((ok, no) => {
  const t = setTimeout(() => no(new Error('no answer')), ms);
  p.then(v => { clearTimeout(t); ok(v); }, e => { clearTimeout(t); no(e); });
});

/* --- the database -------------------------------------------- */
let conn: Promise<IDBDatabase> | null = null;
class NoDatabase extends Error {}
function connect(): Promise<IDBDatabase> {
  return conn ??= new Promise<IDBDatabase>((ok, no) => {
    let req: IDBOpenDBRequest;
    try { req = indexedDB.open(DB_NAME, 1); } catch { no(new NoDatabase()); return; }
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: 'key' }); };
    req.onerror = () => no(new NoDatabase());
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = drop; db.onversionchange = () => { db.close(); drop(); };
      ok(db);
    };
  });
}
/** forget the connection: after a tablet sleeps it may never answer again */
function drop() { const c = conn; conn = null; c?.then(d => d.close(), () => {}); }

async function withDb<T>(mode: IDBTransactionMode, run: (st: IDBObjectStore, done: (v: T) => void) => void): Promise<T> {
  const go = async () => {
    const db = await connect();
    return new Promise<T>((ok, no) => {
      const tx = db.transaction(STORE, mode);
      let out: T;
      run(tx.objectStore(STORE), v => { out = v; });
      tx.oncomplete = () => ok(out);
      tx.onerror = tx.onabort = () => no(tx.error ?? new Error('stopped'));
    });
  };
  try { return await limit(go(), OP_MS); } catch (e) {
    if (e instanceof NoDatabase) throw e;
    drop();
    return limit(go(), OP_MS);
  }
}
const readAll = () => withDb<Rec[]>('readonly', (st, done) => { const r = st.getAll(); r.onsuccess = () => done(r.result as Rec[]); });
const readOne = (key: string) => withDb<Rec | undefined>('readonly', (st, done) => { const r = st.get(key); r.onsuccess = () => done(r.result as Rec | undefined); });

/** store one file, unless another window has stored a newer one */
function store(rec: Rec, force = false) {
  return withDb<{ rev: number; clash?: Rec }>('readwrite', (st, done) => {
    const r = st.get(rec.key);
    r.onsuccess = () => {
      const cur = r.result as Rec | undefined;
      const theirs = cur && cur.by !== WINDOW_ID && cur.rev > (base.get(rec.key) ?? 0);
      if (theirs && !force) { done({ rev: cur.rev, clash: cur }); return; }
      const rev = Math.max(cur?.rev ?? 0, base.get(rec.key) ?? 0) + 1;
      st.put({ ...rec, rev, by: WINDOW_ID });
      done({ rev });
    };
  });
}

/* --- localStorage: the closing moment, and the fallback -------- */
function localPut(rec: Rec): boolean {
  try { localStorage.setItem(LOCAL + rec.key, JSON.stringify({ ...rec, rev: (base.get(rec.key) ?? 0) + 1, apart: vault.home === 'local' })); return true; } catch { return false; }
}
function localDrop(key: string, upTo: number) {
  try {
    const raw = localStorage.getItem(LOCAL + key);
    if (raw && (JSON.parse(raw) as Rec).at <= upTo) localStorage.removeItem(LOCAL + key);
  } catch { /* leave it: a later start compares again */ }
}
function localAll(): Rec[] {
  const out: Rec[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (!k.startsWith(LOCAL)) continue;
      try { const r = JSON.parse(localStorage.getItem(k)!) as Rec; if (typeof r.text === 'string') out.push({ ...r, key: k.slice(LOCAL.length) }); } catch { /* skip */ }
    }
  } catch { /* blocked */ }
  return out;
}
function oldAll(): Record<string, string> {
  const out: Record<string, string> = {};
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (k.startsWith(OLD)) out[k] = localStorage.getItem(k)!; } } catch { /* blocked */ }
  return out;
}

/* --- the spare copy ------------------------------------------- */
let spareAt = 0, spareTimer: ReturnType<typeof setTimeout> | null = null;
function keepSpare(now = false) {
  if (typeof caches === 'undefined' || !files.size) return;      // never an empty copy over a full one
  if (spareTimer) { if (!now) return; clearTimeout(spareTimer); }
  const wait = now ? 0 : Math.max(0, spareAt + 20000 - Date.now());
  spareTimer = setTimeout(() => {
    spareTimer = null; spareAt = Date.now();
    const body = JSON.stringify([...files.values()]);
    caches.open(SPARE).then(c => c.put(SPARE_URL, new Response(body, { headers: { 'content-type': 'application/json' } }))).catch(() => {});
  }, wait);
}
async function readSpare(): Promise<Rec[]> {
  if (typeof caches === 'undefined') return [];
  try {
    const hit = await limit(caches.open(SPARE).then(c => c.match(SPARE_URL)), 3000);
    const list = hit ? await hit.json() as Rec[] : [];
    return Array.isArray(list) ? list.filter(r => r && typeof r.key === 'string' && typeof r.text === 'string') : [];
  } catch { return []; }
}

/* --- opening -------------------------------------------------- */
let opening: Promise<void> | null = null;
export function openVault(): Promise<void> { return opening ??= open().finally(() => { opening = null; }); }
async function open() {
  if (vault.state === 'ready') return;
  vault.state = 'loading'; changed();
  let found: Rec[] = [];
  try {
    if (typeof indexedDB === 'undefined') throw new NoDatabase();
    found = await limit(readAll(), OPEN_MS);
  } catch (e) {
    if (!(e instanceof NoDatabase)) { drop(); vault.state = 'slow'; changed(); return; }
    vault.home = 'local';
  }
  const near = localAll(), old = oldAll();
  if (!found.length && !near.length && !Object.keys(old).length) found = await readSpare();
  files.clear(); base.clear();
  for (const r of found) { files.set(r.key, r); if (vault.home === 'db') base.set(r.key, r.rev); }
  // a copy made as the page closed counts only if nothing newer was stored since
  for (const r of near) {
    const cur = files.get(r.key);
    if (cur && r.apart && vault.home === 'db' && r.text !== cur.text) {
      // played while the database was out of reach: the later of the two goes on, the other is kept aside
      const late = r.at > cur.at ? r : cur, early = late === r ? cur : r;
      for (const [k, x] of [[r.key, late], [r.key + '.bak', early]] as const) { files.set(k, { ...x, key: k, apart: false }); waiting.add(k); }
    }
    else if (!cur || r.rev > cur.rev) { files.set(r.key, r); waiting.add(r.key); }
    else localDrop(r.key, r.at);
  }
  // games from before the database existed
  for (const [key, text] of Object.entries(old)) {
    const cur = files.get(key);
    const at = Date.now();
    if (!cur || further(text, cur.text)) { files.set(key, { key, text, at, rev: 0, by: WINDOW_ID }); waiting.add(key); }
    else if (cur.text !== text && !files.has(key + '.bak')) { files.set(key + '.bak', { key: key + '.bak', text, at, rev: 0, by: WINDOW_ID }); waiting.add(key + '.bak'); }
  }
  for (const r of files.values()) vault.lastSaved = Math.max(vault.lastSaved, r.at);
  vault.state = 'ready'; changed();
  if (await flush() && vault.home === 'db') for (const [key, text] of Object.entries(old)) {
    // the old copy goes only once the new one has been read back
    const kept = await readOne(key).catch(() => undefined), bak = await readOne(key + '.bak').catch(() => undefined);
    try { if ((kept?.text === text || bak?.text === text) && localStorage.getItem(key) === text) localStorage.removeItem(key); } catch { /* leave it */ }
  }
}
/** is this older-format save the same museum, further along? */
function further(a: string, b: string): boolean {
  try {
    const x = JSON.parse(a) as { museumName?: string; day?: number }, y = JSON.parse(b) as typeof x;
    return !!x.museumName && x.museumName === y.museumName && (x.day ?? 0) > (y.day ?? 0);
  } catch { return false; }
}
/** the player chose not to wait: play on, keeping saves in the small store */
export function openWithout() { vault.home = 'local'; for (const r of localAll()) files.set(r.key, r); vault.state = 'ready'; changed(); }

/* --- reading and writing --------------------------------------- */
export const readFile = (key: string): string | null => files.get(key)?.text ?? null;
export const allFiles = () => [...files.values()].map(({ key, text, at }) => ({ key, text, at }));
export function writeFile(key: string, text: string) {
  files.set(key, { key, text, at: Date.now(), rev: 0, by: WINDOW_ID });
  waiting.add(key);
  void flush();
}
/** the page is closing: keep a copy that needs no waiting */
export function closing() {
  for (const key of waiting) { const r = files.get(key); if (r && vault.conflict !== key) localPut(r); }
  void flush();
}

let busy: Promise<boolean> | null = null, again: ReturnType<typeof setTimeout> | null = null;
export function flush(): Promise<boolean> {
  if (vault.state !== 'ready') return Promise.resolve(false);      // opening the vault flushes by itself
  return busy ??= drain().then(ok => {
    busy = null;
    if (ok && waiting.size) void flush();
    // a refusal is tried again later, never in a tight circle
    else if (waiting.size && !vault.conflict) again ??= setTimeout(() => { again = null; void flush(); }, 10000);
    return ok;
  });
}
async function drain(): Promise<boolean> {
  let ok = true;
  for (const key of [...waiting]) {
    if (vault.conflict === key) { ok = false; continue; }
    const rec = files.get(key)!;
    waiting.delete(key);
    try {
      if (vault.home === 'local') { if (!localPut(rec)) throw new Error('full'); base.set(key, (base.get(key) ?? 0) + 1); }
      else {
        const res = await store(rec);
        if (res.clash) {
          const m = merges.get(key);
          base.set(key, res.rev);
          if (!m) { base.set(key, res.rev - 1); vault.conflict = key; waiting.add(key); ok = false; continue; }
          files.set(key, { ...rec, text: m(files.get(key)!.text, res.clash.text) });
          waiting.add(key); continue;
        }
        base.set(key, res.rev);
        localDrop(key, rec.at);
      }
      vault.lastSaved = Math.max(vault.lastSaved, rec.at);
      vault.trouble = false;
    } catch {
      waiting.add(key); ok = false;
      // keep it somewhere, and say so only if even that fails
      vault.trouble = !localPut(rec);
    }
  }
  if (ok) keepSpare();
  changed();
  return ok;
}
/** save, then read the save back to be sure */
export async function flushAndCheck(key: string): Promise<boolean> {
  const want = files.get(key)?.text;
  if (busy) await busy;
  waiting.add(key);
  await flush();
  if (vault.conflict) return false;
  try {
    const got = vault.home === 'db' ? (await readOne(key))?.text : (JSON.parse(localStorage.getItem(LOCAL + key) ?? 'null') as Rec | null)?.text;
    keepSpare(true);
    return !!want && got === want;
  } catch { return false; }
}

/* --- two windows, one museum ------------------------------------ */
export async function takeTheirs() {
  const key = vault.conflict; if (!key) return;
  const r = await readOne(key);
  waiting.delete(key); vault.conflict = null;
  if (r) { files.set(key, r); base.set(key, r.rev); }
  changed();
}
export async function keepMine() {
  const key = vault.conflict; if (!key) return;
  const res = await store(files.get(key)!, true);
  base.set(key, res.rev); waiting.delete(key); vault.conflict = null; vault.lastSaved = Date.now();
  changed();
}
