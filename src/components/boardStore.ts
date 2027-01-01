// boardStore.ts
// Saving for the teaching board. Every change is kept on this computer first,
// then sent to your account. If the internet drops, it is sent when it comes back.
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

// ── What a board is made of ─────────────────────────────────────────────────
export interface Rect { x: number; y: number; w: number; h: number }
export interface Gap { x: number; y: number; w: number; fs: number }
export type Item =
  | { id: string; type: 'text'; x: number; y: number; size: number; color: string; text: string; g?: Gap;
      /** Words with their own color: from, to, color. The rest has the color of the text. */ tint?: [number, number, string][] }
  | { id: string; type: 'hl' | 'ul'; rects: Rect[]; color: string }
  | { id: string; type: 'pen'; pts: [number, number][]; w: number; color: string }
  /** Hides an answer (of = the text it hides) or any part of the page. open = it is showing now. */
  | { id: string; type: 'cover'; x: number; y: number; w: number; h: number; of?: string; open: boolean };
export interface BlankPage { id: string; items: Item[] }
/** Today's word list of a board. */
export interface Words { level: string; list: string[] }
/** A sentence you heard in class, and its correction. No names. */
export interface Heard { a: string; b: string; open: boolean }
export interface Doc { v: 1; view: 'pdf' | 'blank' | 'both'; pdf: Record<string, Item[]>; blank: BlankPage[]; words?: Words; heard?: Heard[] }
export interface PdfRef { sha: string; name: string }
export interface Board { id: string; name: string; pdf: PdfRef | null; doc: Doc; rev: number }
export interface BoardRow { id: string; name: string; pdf: PdfRef | null; updated_at: string; waiting?: boolean;
  /** Grammar lessons and crosswords are kept in the same place: kind is 'lesson', 'crossword', 'gapfill' or 'talk'. base is the ready-made lesson a lesson comes from. */
  kind?: string | null; base?: string | null; unit?: string | null; /** The language that a lesson teaches, for the list. */ about?: string | null;
  /** Grammar and vocabulary: the name of the first part of each worksheet. null = the lesson does not have this worksheet, undefined = we do not know. */
  hd?: string | null; hp?: string | null; hs?: string | null; hl?: string | null;
  /** Readings: the kind of text, what the class does with the words, and if there are grammar sentences and words (on or off, and one of them). */
  rk?: string | null; wu?: string | null; cw?: string | null; og?: string | null; g1?: string | null; ow?: string | null; w3?: string | null }
export interface LibraryPdf { id: string; title: string; skill: string | null; type: string | null; storage_path: string; file_name: string | null; file_size: number | null }

export const newId = (): string => crypto.randomUUID();
export const emptyDoc = (view: 'pdf' | 'blank'): Doc => ({ v: 1, view, pdf: {}, blank: [{ id: newId(), items: [] }] });
/** Reads a saved board safely, also one from an older version. */
const readDoc = (d: any): Doc => d?.kind ? d : ({
  v: 1, view: d?.view === 'blank' || d?.view === 'both' ? d.view : 'pdf',
  pdf: d?.pdf && typeof d.pdf === 'object' ? d.pdf : {},
  blank: Array.isArray(d?.blank) && d.blank.length ? d.blank : [{ id: newId(), items: [] }],
  ...(Array.isArray(d?.words?.list) ? { words: { level: String(d.words.level || 'B1'), list: d.words.list.filter((w: unknown) => typeof w === 'string') } } : {}),
  ...(Array.isArray(d?.heard) ? { heard: d.heard.filter((h: any) => typeof h?.a === 'string').map((h: any) => ({ a: h.a, b: typeof h.b === 'string' ? h.b : '', open: !!h.open })) } : {}),
});

export type GetToken = () => Promise<string | null>;
/** Gives up waiting after a while, so nothing can hang for ever. */
const within = <T,>(ms: number, p: PromiseLike<T>): Promise<T> => new Promise((yes, no) => { const t = setTimeout(() => no(new Error('It took too long')), ms); p.then(v => { clearTimeout(t); yes(v); }, e => { clearTimeout(t); no(e); }); });
const FILES = 'board-files';
const LIBRARY = 'library';

// ── This computer (IndexedDB) ───────────────────────────────────────────────
interface Draft extends Board { at: number; fileSent: boolean; mine: string[] }
let opening: Promise<IDBDatabase> | null = null;
const local = (): Promise<IDBDatabase> => {
  opening ??= new Promise<IDBDatabase>((yes, no) => {
    const r = indexedDB.open('ll_board', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('drafts', { keyPath: 'id' }); r.result.createObjectStore('files'); };
    r.onsuccess = () => { r.result.onclose = () => { opening = null; }; yes(r.result); };
    r.onerror = () => no(r.error);
    r.onblocked = () => no(new Error('blocked'));
  }).catch(e => { opening = null; throw e; });
  return opening;
};
const run = async <T,>(store: 'drafts' | 'files', mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  return within(mode === 'readonly' ? 5000 : 8000, local().then(d => new Promise<T>((yes, no) => {
    const t = d.transaction(store, mode), r = ask(t.objectStore(store));
    t.oncomplete = () => yes(r.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error);
  })));
};
const drafts = async (): Promise<Draft[]> => { try { return await run('drafts', 'readonly', s => s.getAll() as IDBRequest<Draft[]>); } catch { return []; } };
const getFile = async (sha: string): Promise<ArrayBuffer | null> => { try { return (await run('files', 'readonly', s => s.get(sha) as IDBRequest<ArrayBuffer | undefined>)) || null; } catch { return null; } };
const putFile = async (sha: string, data: ArrayBuffer): Promise<boolean> => { try { await run('files', 'readwrite', s => s.put(data, sha)); return true; } catch { return false; } };

/** Removes everything the board kept on this computer, except work that was not sent yet. */
export const cleanComputer = async (): Promise<void> => {
  const waiting = await drafts();
  try {
    if (!waiting.length) { await run('files', 'readwrite', s => s.clear()); return; }
    const keep = new Set(waiting.map(d => d.pdf?.sha));
    for (const k of await run('files', 'readonly', s => s.getAllKeys())) if (!keep.has(String(k))) await run('files', 'readwrite', s => s.delete(k));
  } catch { /* nothing was kept here */ }
};
/** At home you may never sign out. Then only the PDFs of unsent boards and the last few stay in this browser. */
const tidyComputer = async (): Promise<void> => {
  try {
    const keys = (await run('files', 'readonly', s => s.getAllKeys())).map(String); if (keys.length <= 30) return;
    const keep = new Set((await drafts()).map(d => d.pdf?.sha));
    for (const k of keys) if (!keep.has(k) && !held.has(k)) await run('files', 'readwrite', s => s.delete(k));
  } catch { /* it tries again next time */ }
};
/** False when this browser refuses to keep anything. */
export let keepsWork = true;
export const waitingBoards = async (): Promise<number> => (await drafts()).length;

// ── Your account (Supabase) ─────────────────────────────────────────────────
// One connection for the whole visit. The board saves often, and a new connection
// for every save would slowly fill the memory during a long lesson.
let client: SupabaseClient | null = null, tokenOf: GetToken = async () => null;
const db = async (getToken: GetToken): Promise<SupabaseClient> => {
  tokenOf = getToken;
  if (!await within(15000, getToken())) throw new Error('You are not signed in');
  client ??= createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, { accessToken: () => tokenOf() });
  return client;
};
// A board that is just closing is saved first, before the list or the same board is read again.
const closing = new Set<Promise<void>>();
const settled = () => within(5000, Promise.all(closing)).catch(() => {});
const soon = (ms: number) => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };

const first = (l: any): string | null => Array.isArray(l) && l.length ? String(l[0]?.name ?? '') : null;
const about = (d: any) => ({ kind: d?.kind, base: d?.base, unit: d?.unit, about: d?.about, ...(d?.kind === 'guided' || d?.kind === 'vocab' ? { hd: first(d.d), hp: first(d.p), hs: first(d.s), hl: first(d.l) } : {}), ...(d?.kind === 'reading' ? { rk: d.rk, wu: d.wu, cw: d.cw, og: String(!!d.on?.gram), g1: d.qs?.gram?.[0]?.t, ow: String(!!d.on?.wd), w3: d.qs?.wd?.[2]?.t } : {}) });
const ROW = 'id,name,pdf,updated_at,kind:doc->>kind,base:doc->>base,unit:doc->>unit', SHEET = 'about:doc->>about,hd:doc->d->0->>name,hp:doc->p->0->>name,hs:doc->s->0->>name,hl:doc->l->0->>name,rk:doc->>rk,wu:doc->>wu,cw:doc->>cw,og:doc->on->>gram,g1:doc->qs->gram->0->>t,ow:doc->on->>wd,w3:doc->qs->wd->2->>t';

export const listBoards = async (getToken: GetToken): Promise<BoardRow[]> => {
  await settled(); void tidyComputer();
  const mine = (await drafts()).map(d => ({ id: d.id, name: d.name, pdf: d.pdf, updated_at: new Date(d.at).toISOString(), waiting: true, ...about(d.doc) }));
  let rows: BoardRow[] = [];
  try {
    const sb = await db(getToken), ask = (cols: string) => sb.from('boards').select(cols).order('updated_at', { ascending: false }).limit(300).abortSignal(soon(20000));
    let { data, error } = await ask(`${ROW},${SHEET}`);
    // The database did not understand the question about the worksheets: the list is more important.
    if (error?.code) ({ data, error } = await ask(ROW));
    if (error) throw error;
    rows = (data || []) as unknown as BoardRow[];
  } catch (e) { if (!mine.length) throw e; }
  const ids = new Set(mine.map(m => m.id));
  return [...mine, ...rows.filter(r => !ids.has(r.id))].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
};

export interface Loaded { board: Board; waiting: boolean; fileSent: boolean; mine: string[] }
/** Opens one thing, and only if it is of the right kind. */
const loadKind = async (getToken: GetToken, id: string, kind?: string): Promise<Loaded> => { const l = await load(getToken, id); if (((l.board.doc as any).kind || undefined) !== kind) throw new Error('gone'); return l; };
export const loadBoard = (getToken: GetToken, id: string): Promise<Loaded> => loadKind(getToken, id);
export const loadLesson = (getToken: GetToken, id: string): Promise<Loaded> => loadKind(getToken, id, 'lesson');
export const loadCrossword = (getToken: GetToken, id: string): Promise<Loaded> => loadKind(getToken, id, 'crossword');
/** Gap-fills, and speaking and writing pages. */
export const loadActivity = (getToken: GetToken, id: string, kind: string): Promise<Loaded> => loadKind(getToken, id, kind);
/** The word lists of your boards, newest first. */
export const wordLists = async (getToken: GetToken): Promise<{ id: string; name: string; words: Words }[]> => {
  await settled();
  const mine = (await drafts()).filter(d => !(d.doc as any)?.kind).sort((a, b) => b.at - a.at).map(d => ({ id: d.id, name: d.name, words: d.doc.words }));
  let rows: { id: string; name: string; words?: Words }[] = [];
  try {
    const { data, error } = await (await db(getToken)).from('boards').select('id,name,words:doc->words').not('doc->words', 'is', null).order('updated_at', { ascending: false }).limit(100).abortSignal(soon(15000));
    if (error) throw error; rows = (data || []) as any;
  } catch (e) { if (!mine.length) throw e; }
  const ids = new Set(mine.map(m => m.id));
  return [...mine, ...rows.filter(r => !ids.has(r.id))].flatMap(r => { const list = Array.isArray(r.words?.list) ? r.words!.list.filter(w => typeof w === 'string' && w.trim()) : []; return list.length ? [{ id: r.id, name: r.name, words: { level: String(r.words!.level || 'B1'), list } }] : []; });
};
/** Your own version of a ready-made lesson, if you made one. */
export const ownLesson = async (getToken: GetToken, base: string): Promise<string | null> => {
  await settled();
  const d = (await drafts()).filter(x => (x.doc as any)?.base === base).sort((a, b) => b.at - a.at)[0]; if (d) return d.id;
  const { data, error } = await (await db(getToken)).from('boards').select('id').eq('doc->>base', base).order('updated_at', { ascending: false }).limit(1).abortSignal(soon(10000));
  if (error) throw error;
  return data?.[0]?.id || null;
};
const load = async (getToken: GetToken, id: string): Promise<Loaded> => {
  await settled();
  const d = (await drafts()).find(x => x.id === id);
  if (d) return { board: { id, name: d.name, pdf: d.pdf, doc: readDoc(d.doc), rev: d.rev }, waiting: true, fileSent: d.fileSent, mine: d.mine || [] };
  const { data, error } = await (await db(getToken)).from('boards').select('id,name,pdf,doc,rev').eq('id', id).abortSignal(soon(25000)).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('gone');
  return { board: { id, name: data.name, pdf: data.pdf, doc: readDoc(data.doc), rev: data.rev }, waiting: false, fileSent: true, mine: [] };
};

export const deleteBoard = async (getToken: GetToken, row: BoardRow): Promise<void> => {
  const sb = await db(getToken);
  const { error } = await sb.from('boards').delete().eq('id', row.id);
  if (error) throw error;
  try { await run('drafts', 'readwrite', s => s.delete(row.id)); } catch { /* it was not kept here */ }
  if (!row.pdf) return;
  // The board's own copy of the PDF goes too, unless another board uses it. My Library is never touched.
  const { data, error: e2 } = await sb.from('boards').select('id').eq('pdf->>sha', row.pdf.sha).limit(1);
  if (!e2 && data && !data.length && !(await drafts()).some(d => d.pdf?.sha === row.pdf!.sha)) await sb.storage.from(FILES).remove([`${row.pdf.sha}.pdf`]);
};

export const libraryPdfs = async (getToken: GetToken): Promise<LibraryPdf[]> => {
  const all: LibraryPdf[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await (await db(getToken)).from('library_files').select('id,title,skill,type,storage_path,file_name,file_size').order('created_at', { ascending: false }).range(from, from + 999);
    if (error) throw error;
    all.push(...((data || []) as LibraryPdf[]));
    if (!data || data.length < 1000) break;
  }
  return all.filter(f => /\.pdf$/i.test(f.file_name || f.storage_path));
};
/** Reads a file from My Library. The file there is only read, never changed. */
export const readLibraryPdf = async (getToken: GetToken, f: LibraryPdf): Promise<ArrayBuffer> => {
  const { data, error } = await within(90000, (await db(getToken)).storage.from(LIBRARY).download(f.storage_path));
  if (error || !data) throw error || new Error('No file');
  return data.arrayBuffer();
};

/** Keeps the board's own copy of a PDF. The same file is only kept once. */
export const keepPdf = async (data: ArrayBuffer, name: string): Promise<PdfRef> => {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  const sha = Array.from(hash, b => b.toString(16).padStart(2, '0')).join('');
  held.set(sha, data); await putFile(sha, data);
  return { sha, name };
};
const held = new Map<string, ArrayBuffer>();   // PDFs of this visit, also when the browser keeps nothing
export const readPdf = async (getToken: GetToken, ref: PdfRef): Promise<ArrayBuffer> => {
  const near = held.get(ref.sha) || await getFile(ref.sha);
  if (near) { held.set(ref.sha, near); return near; }
  const { data, error } = await within(90000, (await db(getToken)).storage.from(FILES).download(`${ref.sha}.pdf`));
  if (error || !data) throw error || new Error('No file');
  const buf = await data.arrayBuffer();
  held.set(ref.sha, buf); await putFile(ref.sha, buf);
  return buf;
};
export const forgetPdfs = () => held.clear();

const sendFile = async (getToken: GetToken, sha: string) => {
  const data = held.get(sha) || await getFile(sha);
  if (!data) throw new Error('The PDF is no longer on this computer');
  const { error } = await within(180000, (await db(getToken)).storage.from(FILES).upload(`${sha}.pdf`, new Blob([data], { type: 'application/pdf' }), { contentType: 'application/pdf', upsert: false }));
  // "Already there" is fine: it is the same file.
  if (error && !/already exists|duplicate/i.test(error.message)) throw error;
};

// ── The saver of an open board ──────────────────────────────────────────────
export type SaveState = 'saved' | 'saving' | 'offline' | 'waiting' | 'danger';
interface Hooks { onState: (s: SaveState) => void; onCopy: (b: Board) => void; onNewer: () => void }

export class Saver {
  private board: Board; private getToken: GetToken; private hooks: Hooks;
  private fileSent: boolean; private dirty = false; private turn = 0;
  /** The marks of the saves this computer sent. They show whether a newer version is really from another computer. */
  private mine: string[]; private unlock: () => void = () => {};
  private sending: Promise<void> | null = null; private keepT = 0; private sendT = 0; private first = 0; private tries = 0; private kept = true; private closed = false;
  read: (() => Pick<Board, 'name' | 'pdf' | 'doc'>) | null = null;

  constructor(got: Loaded, getToken: GetToken, hooks: Hooks, lock = true) {
    const { waiting } = got; this.board = got.board; this.getToken = getToken; this.hooks = hooks; this.fileSent = got.fileSent; this.mine = got.mine;
    // While a board is open here, the start page in another tab leaves it alone.
    if (lock) void navigator.locks?.request(`ll-board-${got.board.id}`, { mode: 'shared' }, () => new Promise<void>(done => { this.unlock = done; if (this.closed) done(); })).catch(() => {});
    addEventListener('online', this.online); addEventListener('offline', this.offline);
    addEventListener('beforeunload', this.leaving); addEventListener('pagehide', this.hide);
    document.addEventListener('visibilitychange', this.seen); addEventListener('focus', this.seen);
    if (waiting) { this.dirty = true; this.tell(); this.sendT = window.setTimeout(() => void this.send(), 200); }
  }
  /** Something changed: keep it here at once, send it a moment later. */
  changed = (newFile = false) => {
    if (this.closed) return;
    if (newFile) this.fileSent = false;
    this.dirty = true; this.turn++;
    clearTimeout(this.keepT); this.keepT = window.setTimeout(() => void this.keep(), 200);
    this.first ||= Date.now();
    clearTimeout(this.sendT); this.sendT = window.setTimeout(() => void this.send(), Date.now() - this.first > 6000 ? 0 : 1200);
    this.tell();
  };
  get unsent() { return this.dirty; }
  private pull() { if (this.read) Object.assign(this.board, this.read()); }
  private tell(s?: SaveState) { if (!this.closed) this.hooks.onState(s || (!this.dirty ? 'saved' : !this.kept ? 'danger' : !navigator.onLine ? 'offline' : this.tries ? 'waiting' : 'saving')); }
  private async keep() {
    if (!this.dirty) return;
    this.pull();
    try { await run('drafts', 'readwrite', s => s.put({ ...this.board, at: Date.now(), fileSent: this.fileSent, mine: this.mine } satisfies Draft)); this.kept = keepsWork = true; }
    catch (e) { console.error('Board, this computer:', e); this.kept = keepsWork = false; }
    // A send that finished in the meantime has nothing left to keep.
    if (!this.dirty) await this.drop();
    this.tell();
  }
  private async drop() { try { await run('drafts', 'readwrite', s => s.delete(this.board.id)); } catch { /* nothing kept */ } }

  /** Sends the board. Resolves when it is in your account, or when it could not be sent. */
  send = (): Promise<void> => {
    clearTimeout(this.sendT);
    const now: Promise<void> = this.sending || this.push().catch((e: unknown) => {
      console.error('Board, saving:', e); this.tries++; this.tell();
      if (!this.closed) this.sendT = window.setTimeout(() => void this.send(), Math.min(60000, 2500 * 2 ** Math.min(this.tries, 5)));
    }).finally(() => { this.sending = null; if (this.dirty && !this.tries && !this.closed) this.sendT = window.setTimeout(() => void this.send(), 1200); });
    this.sending = now; return now;
  };
  private async push(): Promise<void> {
    if (!this.dirty) return;
    if (!navigator.onLine) throw new Error('No internet');
    this.pull(); this.first = 0;
    const b = this.board, turn = this.turn;
    if (b.pdf && !this.fileSent) { await sendFile(this.getToken, b.pdf.sha); this.fileSent = true; }
    // The database refuses a zero character and half an emoji in a text.
    const body = JSON.parse(JSON.stringify({ name: b.name, pdf: b.pdf, doc: b.doc }, (_k, v) => typeof v === 'string' ? v.replace(/\0|\p{Surrogate}/gu, '') : v));
    const sb = await db(this.getToken), stamp = newId();
    // Remembered before it is sent, so it also counts when this page is closed before the answer comes.
    this.mine = [...this.mine.slice(-19), stamp]; await this.keep();
    let ok = false;
    if (b.rev) {
      const { data, error } = await sb.from('boards').update({ ...body, rev: b.rev + 1, stamp }).eq('id', b.id).eq('rev', b.rev).select('rev').abortSignal(soon(20000));
      if (error) throw error;
      ok = !!data?.length;
    } else {
      const { error } = await sb.from('boards').insert({ id: b.id, ...body, rev: 1, stamp }).abortSignal(soon(20000));
      if (error && error.code !== '23505') throw error;
      ok = !error;
    }
    if (!ok) {
      const { data, error } = await sb.from('boards').select('rev,stamp').eq('id', b.id).abortSignal(soon(20000)).maybeSingle();
      if (error) throw error;
      if (!data) { b.rev = 0; return this.push(); }   // it was deleted on another computer: this work is kept
      if (!this.mine.includes(data.stamp)) return this.copy();
      // Our own save did arrive, only its answer was lost on the way. That is not another computer.
      if (data.stamp !== stamp) { b.rev = data.rev; return this.push(); }
      b.rev = data.rev - 1;
    }
    b.rev += 1; this.tries = 0;
    if (turn === this.turn) { this.dirty = false; await this.drop(); if (this.dirty) await this.keep(); }
    else await this.keep();
    this.tell();
  }
  /** The board was changed on another computer too. Nothing is overwritten: this version becomes a copy. */
  private async copy(): Promise<void> {
    await this.drop();
    this.board = { ...this.board, id: newId(), name: `${this.board.name} (copy)`, rev: 0 }; this.mine = [];
    this.hooks.onCopy(this.board);
    await this.keep(); return this.push();
  }
  private online = () => { this.tries = 0; this.tell(); if (this.dirty) void this.send(); };
  private offline = () => this.tell();
  private leaving = (e: BeforeUnloadEvent) => { if (this.dirty) { void this.keep(); void this.send(); e.preventDefault(); } };
  private hide = () => { if (this.dirty) { void this.keep(); void this.send(); } };
  /** Back on this tab: if the board was changed on another computer, show the newest version. */
  private seen = async () => {
    if (document.hidden) { this.hide(); return; }
    if (this.dirty) { if (this.tries) { this.tries = 0; void this.send(); } return; }
    if (!this.board.rev || !navigator.onLine) return;
    try {
      const turn = this.turn, { data } = await (await db(this.getToken)).from('boards').select('rev').eq('id', this.board.id).abortSignal(soon(10000)).maybeSingle();
      if (data && data.rev > this.board.rev && !this.dirty && turn === this.turn && !this.closed) this.hooks.onNewer();
    } catch { /* it asks again next time */ }
  };
  /** Closes the board. What is not sent yet stays on this computer and is sent later. */
  close = (): Promise<void> => {
    if (this.closed) return Promise.resolve();
    const p = this.finish(); closing.add(p); void p.finally(() => closing.delete(p)); return p;
  };
  /** Closes the board without sending, and gives everything to the saver that takes over. */
  handOver = async (): Promise<Loaded> => {
    clearTimeout(this.keepT); clearTimeout(this.sendT); if (this.sending) await this.sending;
    await this.keep(); this.stop(); return { board: this.board, waiting: true, fileSent: this.fileSent, mine: this.mine };
  };
  private async finish() {
    clearTimeout(this.keepT); clearTimeout(this.sendT);
    if (this.dirty) { await this.keep(); await (this.sending ? this.sending.then(() => this.send()) : this.send()); }
    this.stop();
  }
  private stop() {
    this.closed = true; clearTimeout(this.keepT); clearTimeout(this.sendT); this.unlock();
    removeEventListener('online', this.online); removeEventListener('offline', this.offline);
    removeEventListener('beforeunload', this.leaving); removeEventListener('pagehide', this.hide);
    document.removeEventListener('visibilitychange', this.seen); removeEventListener('focus', this.seen);
  }
}

/** Sends boards that stayed on this computer, for example after a lost connection. */
let sendingAll: Promise<void> | null = null;
export const sendWaiting = (getToken: GetToken): Promise<void> => { sendingAll ??= sendEach(getToken).finally(() => { sendingAll = null; }); return sendingAll; };
const sendEach = async (getToken: GetToken): Promise<void> => {
  for (const d of await drafts()) {
    const go = async () => { const s = new Saver({ board: { id: d.id, name: d.name, pdf: d.pdf, doc: d.doc, rev: d.rev }, waiting: true, fileSent: d.fileSent, mine: d.mine || [] }, getToken, { onState: () => {}, onCopy: () => {}, onNewer: () => {} }, false); await s.close(); };
    // Not while the board is open in another tab: that tab sends it itself.
    if (navigator.locks) await navigator.locks.request(`ll-board-${d.id}`, { ifAvailable: true }, async l => { if (l) await go(); });
    else await go();
  }
};
