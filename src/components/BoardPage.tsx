// BoardPage.tsx
// The teaching board at /board. A page of its own, only for the teacher. It never
// loads or shows anything from the dashboard: no Inbox, no names, no grades.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SignInButton, useAuth, useClerk, useUser } from '@clerk/clerk-react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { BOARD_CSS, BoardIcon } from './boardUi';
import { BoardView } from './BoardView';
import { LessonView } from './LessonView';
import { BoardHome, BoardList } from './BoardHome';
import type { HomeItem, HomeTool } from './BoardHome';
import { CrosswordView } from './CrosswordView';
import { GapView } from './GapView';
import { TalkView } from './TalkView';
import { ReadingView } from './ReadingView';
import { GuidedView, VocabView } from './GuidedView';
import { LESSON_CSS } from './lessonParts';
import { copyOf, LESSONS, readLesson } from './lessonData';
import { SHEETS, unitOf } from './guidedLesson';
import { startWith } from './GuidedPlay';
import { lessonSheets, printSheets, warmUp } from './guidedPrint';
import { placeReading, printReading, readingSheets } from './readingPrint';
import { startAt } from './ReadingPlay';
import { textKind } from './readingText';
import type { TextKind } from './readingText';
import type { PrintSheet } from './guidedPrint';
import type { LessonDoc } from './lessonData';
import { PdfFile } from './boardPdf';
import { cleanComputer, deleteBoard, emptyDoc, forgetPdfs, keepPdf, keepsWork, libraryPdfs, listBoards, loadLesson, newId, readLibraryPdf, sendWaiting, waitingBoards } from './boardStore';
import type { Board, BoardRow, GetToken, LibraryPdf, PdfRef } from './boardStore';

/** Only these have a unit in the list. */
const planned = (r: BoardRow) => r.kind === 'guided' || r.kind === 'vocab', inUnit = (r: BoardRow) => planned(r) || r.kind === 'reading';
/** What is in a reading: grammar sentences, a crossword. */
const partsOf = (r: BoardRow) => ({ gram: r.og === 'true' && !!r.g1?.trim(), cross: r.ow === 'true' && !!r.w3?.trim() && (r.wu || (r.cw ? 'cross' : 'find')) !== 'find' });
/** The worksheets of a lesson. When the list does not know them, the two usual ones. */
const sheetsIn = (r: BoardRow) => SHEETS.filter(w => { const x = { d: r.hd, p: r.hp, s: r.hs, l: r.hl }[w]; return x === undefined ? w === 'p' || w === (r.kind === 'vocab' ? 's' : 'd') : x !== null; });
const TEACHER = 'kira14122@gmail.com';
const MAX_MB = 50;
// Files whose titles the class should not see.
const TESTS = /\b(quiz|quizzes|test|tests|exam|exams|midterm|final|answers?|answer key)\b/i;
const day = (iso: string): string => {
  const d = new Date(iso), now = new Date(), days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 864e5);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 7 ? d.toLocaleDateString('en-US', { weekday: 'long' }) : d.toLocaleDateString('en-US', { day: 'numeric', month: 'long', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
};
const Shell: React.FC<{ children: React.ReactNode }> = ({ children }) => <div className="bd" translate="no"><style>{BOARD_CSS + LESSON_CSS}</style>{children}</div>;

export default function BoardPage() {
  const { isLoaded, isSignedIn, user } = useUser();
  if (!isLoaded) return <Shell><div className="bd-screen"><div className="bd-mid bd-grey">Loading…</div></div></Shell>;
  if (!isSignedIn) return <Shell><div className="bd-screen"><div className="bd-mid"><h1>Board</h1><p>Sign in to open your boards.</p><SignInButton mode="modal" forceRedirectUrl="/board"><button type="button" className="bd-btn main">Sign in</button></SignInButton></div></div></Shell>;
  if (user.primaryEmailAddress?.emailAddress !== TEACHER) return <Navigate to="/" replace />;
  return <Shell><Boards /></Shell>;
}

type Use = (ref: PdfRef) => void;
// All the tools work in the same way: ?c=all is the list of crosswords, ?c=new makes one, ?c=… is one.
// r is for reading, w for grammar, v for vocabulary, g for gap-fills, t for speaking and writing. ?b=all is the list of your boards.
const MAKERS = [
  { p: 'r', kind: 'reading', name: 'Reading', many: 'Readings', icon: 'read', add: 'New reading', none: 'Your reading lessons appear here.', the: 'reading lesson', gone: 'Reading lesson deleted', View: ReadingView },
  { p: 'w', kind: 'guided', name: 'Grammar', many: 'Grammar', icon: 'grammar', add: 'New lesson', none: 'Your grammar lessons appear here.', the: 'grammar lesson', gone: 'Grammar lesson deleted', View: GuidedView },
  { p: 'v', kind: 'vocab', name: 'Vocabulary', many: 'Vocabulary', icon: 'words', add: 'New lesson', none: 'Your vocabulary lessons appear here.', the: 'vocabulary lesson', gone: 'Vocabulary lesson deleted', View: VocabView },
  { p: 'c', kind: 'crossword', name: 'Crossword', many: 'Crosswords', icon: 'cross', add: 'New crossword', none: 'Your crosswords appear here.', the: 'crossword', gone: 'Crossword deleted', View: CrosswordView },
  { p: 'g', kind: 'gapfill', name: 'Gap-fill', many: 'Gap-fills', icon: 'gap', add: 'New gap-fill', none: 'Your gap-fills appear here.', the: 'gap-fill', gone: 'Gap-fill deleted', View: GapView },
  { p: 't', kind: 'talk', name: 'Speaking and writing', many: 'Speaking and writing', icon: 'talk', add: 'New page', none: 'Your questions and tasks appear here.', the: 'page', gone: 'Page deleted', View: TalkView },
];
const Boards: React.FC = () => {
  const { getToken } = useAuth(), clerk = useClerk(), [params, setParams] = useSearchParams(), bid = params.get('b'), id = bid === 'all' ? null : bid, lid = params.get('l'), from = params.get('from'), maker = MAKERS.find(m => params.get(m.p)), cid = maker ? params.get(maker.p) : null;
  const tokenRef = useRef(getToken); tokenRef.current = getToken;
  const token = useCallback<GetToken>(() => tokenRef.current({ template: 'supabase' }), []);
  const [rows, setRows] = useState<BoardRow[] | null>(null), [failed, setFailed] = useState(false), [toast, setToast] = useState(''), [busy, setBusy] = useState(''), [ask, setAsk] = useState<BoardRow | null>(null), [leaving, setLeaving] = useState(false);
  const [library, setLibrary] = useState<{ use: Use } | null>(null), use = useRef<Use | null>(null), picker = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState<{ key: string; id: string; fresh: Board | null } | null>(id ? { key: id, id, fresh: null } : null);
  // The first grammar lessons, with a timeline: ?l=… is one lesson. They stand in the list of Grammar.
  const [lesson, setLesson] = useState<{ key: string; id: string; fresh: Board | null; edit: boolean } | null>(lid && lid !== 'all' ? { key: lid, id: lid, fresh: null, edit: false } : null);
  const [made, setMade] = useState<{ key: string; p: string; id: string; edit: boolean } | null>(maker && cid && cid !== 'all' ? { key: newId(), p: maker.p, id: cid, edit: false } : null), wantEdit = useRef(false);
  const hold = useRef<(() => Promise<boolean>) | null>(null), timer = useRef(0);
  const say = useCallback((t: string) => { setToast(t); clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(''), 4500); }, []);

  const asked = useRef(0);
  // Only the newest answer counts. A slow old one never comes over it.
  const load = useCallback(async () => { const n = ++asked.current; try { const all = await listBoards(token); if (n === asked.current) { setRows(all); setFailed(false); } } catch (e) { console.error('Boards:', e); if (n === asked.current) setFailed(true); } }, [token]);
  // The address decides what is open, so Back, Forward and Refresh work as usual.
  useEffect(() => { setOpen(o => id ? (o?.id === id ? o : { key: id, id, fresh: null }) : null); }, [id]);
  useEffect(() => { setLesson(o => lid && lid !== 'all' ? (o?.id === lid ? o : { key: lid, id: lid, fresh: null, edit: false }) : null); }, [lid]);
  useEffect(() => { const edit = wantEdit.current; wantEdit.current = false; setMade(o => maker && cid && cid !== 'all' ? (o?.id === cid && o.p === maker.p ? o : { key: newId(), p: maker.p, id: cid, edit }) : null); }, [maker?.p, cid]);
  useEffect(() => {
    if (open || lesson || made) return; let off = false; setRows(null);
    void load().then(async () => { if (!off && navigator.onLine && await waitingBoards()) { await sendWaiting(token); if (!off) await load(); } });
    // The internet is back while you look at the list: send what was waiting.
    const back = () => void sendWaiting(token).then(() => { if (!off) return load(); });
    addEventListener('online', back);
    return () => { off = true; removeEventListener('online', back); };
  }, [open === null, lesson === null, made === null, load, token]);

  /** Board, December 28. A second one on the same day is Board, December 28 (2). */
  const newName = () => { const n = `Board, ${new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'long' })}`, has = new Set((rows || []).map(r => r.name)); let i = 1; while (has.has(i > 1 ? `${n} (${i})` : n)) i++; return i > 1 ? `${n} (${i})` : n; };
  const start = (b: Board) => { setOpen({ key: b.id, id: b.id, fresh: b }); setParams({ b: b.id }); };
  const blank = () => start({ id: newId(), name: newName(), pdf: null, doc: emptyDoc('blank'), rev: 0 });
  const withPdf: Use = ref => start({ id: newId(), name: ref.name, pdf: ref, doc: emptyDoc('pdf'), rev: 0 });

  const startLesson = (name: string, doc: LessonDoc, edit = true) => { const b: Board = { id: newId(), name, pdf: null, doc: doc as any, rev: 0 }; setLesson({ key: b.id, id: b.id, fresh: b, edit }); setParams({ l: b.id }); };
  const copyLesson = async (name: string, at: string) => {
    const own = LESSONS.find(l => l.key === at); setBusy('Copying…');
    try { const doc = copyOf(own ? own.doc : readLesson((await loadLesson(token, at)).board.doc)); delete doc.base; startLesson(`${name} (my copy)`, doc); }
    catch (e) { console.error('Lesson, copy:', e); say('Not copied. Check the internet and try again'); }
    setBusy('');
  };

  /** Checks that the PDF opens before it goes on a board. */
  const take = async (read: () => Promise<ArrayBuffer>, name: string, then: Use) => {
    setBusy(`Opening ${name}…`);
    try { const data = await read(); (await PdfFile.open(data)).close(); const ref = await keepPdf(data, name); setLibrary(null); then(ref); }
    catch (e: any) { console.error('Board, PDF:', e); say(e?.name === 'PasswordException' ? 'This PDF has a password, so the board cannot open it' : e?.name === 'InvalidPDFException' ? 'This file is damaged or is not a PDF' : 'The PDF did not open. Check the internet and try again'); }
    setBusy('');
  };
  const choose = (where: 'library' | 'computer', then: Use) => { if (where === 'library') setLibrary({ use: then }); else { use.current = then; if (picker.current) { picker.current.value = ''; picker.current.click(); } } };
  const picked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0], then = use.current; if (!f || !then) return;
    if (f.size > MAX_MB * 1048576) { say(`This PDF is too big. The limit is ${MAX_MB} MB`); return; }
    void take(() => f.arrayBuffer(), f.name.replace(/\.pdf$/i, ''), then);
  };
  const remove = async (r: BoardRow) => { setAsk(null); try { await deleteBoard(token, r); setRows(all => (all || []).filter(x => x.id !== r.id)); say(MAKERS.find(m => m.kind === r.kind)?.gone ?? (r.kind === 'lesson' ? (back(r) ? 'The original lesson is back' : 'Lesson deleted') : 'Board deleted')); } catch (e) { console.error('Board, delete:', e); say('Not deleted. Check the internet and try again'); } };
  // After a copy was made on two computers, there can be two versions. The original is only back when the last one goes.
  const back = (r: BoardRow) => LESSONS.some(l => l.key === r.base) && (rows || []).filter(x => x.kind === 'lesson' && x.base === r.base).length < 2;
  const signOut = async (sure = false) => {
    if (outing.current) return; outing.current = true; try { await out(sure); } finally { outing.current = false; }
  };
  const outing = useRef(false);
  const out = async (sure: boolean) => {
    if (!sure) {
      // The open board says itself if something was not sent, also when this browser keeps nothing.
      if (hold.current && !await hold.current()) { setLeaving(true); return; }
      if (await waitingBoards()) { setBusy('Saving…'); await sendWaiting(token).catch(() => {}); setBusy(''); if (await waitingBoards()) { setLeaving(true); return; } }
    }
    setLeaving(false); setBusy('Signing out…'); asked.current++; setOpen(null); setLesson(null); setMade(null); setParams({}, { replace: true });
    await cleanComputer(); forgetPdfs();
    try { await clerk.signOut({ redirectUrl: '/board' }); } catch (e) { console.error('Sign out:', e); setBusy(''); say('Not signed out. Check the internet and try again'); }
  };

  // One print window at a time.
  const printing = useRef(false), print = async (l: PrintSheet[], name: string, how = printSheets) => { if (printing.current) return; printing.current = true; say('Opening the print window…'); try { await how(l, name); setToast(''); } catch (e) { console.error('Print:', e); say('The print window did not open. Try again'); } finally { printing.current = false; } };
  const Made = made && MAKERS.find(m => m.p === made.p), askMade = ask && MAKERS.find(m => m.kind === ask.kind), mine = (rows || []).filter(r => r.kind === 'lesson');
  const dayOf = (r: BoardRow) => { const has = partsOf(r); return textKind(r.rk, has.gram, has.cross); };
  /** A reading goes to a unit. When this day of the week has a reading already, it goes to the next week that is free. */
  const moving = useRef(false), move = async (r: BoardRow, unit: number, k: TextKind | null) => {
    if (moving.current) return; moving.current = true; setBusy('Saving…');
    const full = new Set((rows || []).filter(x => x.kind === 'reading' && x.id !== r.id && dayOf(x) === k).map(x => unitOf(x.unit)).filter(([u]) => u === unit).map(([, w]) => w || 1)); let week = 1; while (k && full.has(week)) week++;
    const at = unit ? `${unit}${week > 1 ? `.${week}` : ''}` : '';
    try {
      const sent = await placeReading(token, r.id, at, k); setRows(all => (all || []).map(x => x.id === r.id ? { ...x, unit: at || null, rk: k ?? x.rk, waiting: !sent } : x));
      say(!unit ? 'It has no unit now' : `It is in Unit ${unit} now${week > 1 ? `, in week ${week}. Week ${week - 1} has its ${k === 'long' ? 'Wednesday' : 'Monday'} text already` : ''}`);
    } catch (e) { console.error('Reading, unit:', e); say('Not saved. Check the internet and try again'); }
    setBusy(''); moving.current = false;
  };
  /** One line in a list. */
  const item = (r: BoardRow): HomeItem | null => {
    const m = MAKERS.find(x => x.kind === r.kind), same = { id: r.id, when: r.waiting ? 'Not sent yet' : day(r.updated_at), warn: r.waiting, remove: () => setAsk(r) };
    if (m) { const [u, no] = inUnit(r) ? unitOf(r.unit) : [0, 0], has = partsOf(r), openAt = (k: 'gram' | 'cross') => () => { startAt(r.id, k); setParams({ r: r.id }); }; return { ...same, icon: m.icon, name: r.name || m.name, kind: u ? `${m.name}, Unit ${u}` : m.name, under: u ? `Unit ${u}` : undefined, no: no || undefined, about: (inUnit(r) && r.about?.trim()) || undefined, ...(r.kind === 'reading' ? { text: { kind: textKind(r.rk, has.gram, has.cross) ?? null, unit: u, week: no || 1 }, go: [...(has.gram ? [{ name: 'Grammar', open: openAt('gram') }] : []), ...(has.cross ? [{ name: 'Crossword', open: openAt('cross') }] : [])], sheets: () => readingSheets(token, r.id), move: (unit: number, k: TextKind | null) => void move(r, unit, k) } : {}), open: () => setParams({ [m.p]: r.id }), edit: () => { wantEdit.current = true; setParams({ [m.p]: r.id }); }, ...(planned(r) ? { parts: sheetsIn(r).map(w => ({ w, open: () => { startWith(r.id, w); setParams({ [m.p]: r.id }); } })), sheets: (more?: string) => { warmUp(); return lessonSheets(token, r.id, r.kind as 'guided' | 'vocab', more); } } : {}) }; }
    if (r.kind === 'lesson') return { ...same, icon: 'grammar', name: r.name || 'No name', kind: 'Grammar', under: 'Older lessons', open: () => setParams({ l: r.id }), copy: () => void copyLesson(r.name, r.id), ...(back(r) ? { back: true, removeName: 'Go back to the original' } : {}) };
    return r.kind ? null : { ...same, icon: r.pdf ? 'pdf' : 'page', name: r.name || 'No name', kind: r.pdf ? 'PDF' : 'Board', open: () => setParams({ b: r.id }) };
  };
  /** Unit 1, Unit 2 and so on, and in each unit your own order. Lessons without a unit stand after them. */
  const byUnit = (kind: string): HomeItem[] => {
    const all = (rows || []).filter(r => r.kind === kind).map((r, i) => { const [u, l] = unitOf(r.unit), read = kind === 'reading', has = partsOf(r), k = read ? textKind(r.rk, has.gram, has.cross) : undefined; return { r, i, u: u || 99, l: l || (read ? 1 : 99), k: !read ? 0 : k === 'unit' ? 1 : k === 'long' ? 2 : 3 }; }), any = kind === 'reading' || all.some(x => x.u < 99);
    return all.sort((a, b) => a.u - b.u || (a.u < 99 ? a.l - b.l || a.k - b.k || (a.r.name || '').localeCompare(b.r.name || '', 'en', { numeric: true }) : 0) || a.i - b.i).flatMap(x => { const y = item(x.r); return y ? [{ ...y, under: y.under ?? (any ? 'No unit yet' : undefined) }] : []; });
  };
  const items = (keep: (r: BoardRow) => boolean) => (rows || []).filter(keep).flatMap(r => item(r) ?? []);
  // Your own version of a ready-made lesson takes its place.
  const older = (): HomeItem[] => [...LESSONS.filter(l => !mine.some(r => r.base === l.key)).map(l => ({ id: l.key, icon: 'grammar', name: l.name, kind: 'Grammar', when: '', under: 'Older lessons', open: () => setParams({ l: l.key }), copy: () => void copyLesson(l.name, l.key) })), ...items(r => r.kind === 'lesson')];
  const grammar = maker?.p === 'w' || lid === 'all', list = grammar ? MAKERS[1] : maker, state = { failed, retry: () => void load() };
  const tool = (p: string, more: Partial<HomeTool> = {}): HomeTool => { const m = MAKERS.find(x => x.p === p)!; return { key: p, name: m.name, icon: m.icon, open: () => setParams({ [p]: 'all' }), ...more }; };

  return (<>
    {open ? <BoardView key={open.key} id={open.id} fresh={open.fresh} getToken={token} say={say} hold={hold} addPdf={choose} onSignOut={() => void signOut()}
      onLeave={() => setParams({})} onMoved={n => { setOpen(o => o && { ...o, id: n, fresh: null }); setParams({ b: n }, { replace: true }); }} />
      : lesson ? <LessonView key={lesson.key} id={lesson.id} fresh={lesson.fresh} startEdit={lesson.edit} getToken={token} say={say} hold={hold} onSignOut={() => void signOut()}
        onReading={from ? () => setParams({ r: from }) : undefined} onLeave={() => setParams({ w: 'all' })} onMoved={n => { setLesson(o => o && { ...o, id: n, fresh: null }); setParams(from ? { l: n, from } : { l: n }, { replace: true }); }} />
      : made && Made ? <Made.View key={made.key} id={made.id} startEdit={made.edit} getToken={token} say={say} hold={hold} onSignOut={() => void signOut()}
        onLeave={() => setParams({ [Made.p]: 'all' })} onMoved={n => { setMade(o => o && { ...o, id: n }); setParams({ [Made.p]: n }, { replace: true }); }} />
      : list ? <BoardList key={list.p} name={list.many} add={list.add} none={list.none} onAdd={() => setParams({ [list.p]: 'new' })} onBack={() => setParams({})} units={grammar || list.p === 'v' ? print : list.p === 'r' ? (l, name) => print(l, name, printReading) : undefined} onText={(unit, week, as) => setParams({ r: 'new', as, unit: `${unit}${week > 1 ? `.${week}` : ''}` })} {...state}
        items={grammar ? rows || failed ? [...byUnit('guided'), ...older()] : null : rows && (list.p === 'v' || list.p === 'r' ? byUnit(list.kind) : items(r => r.kind === list.kind))} />
      : bid ? <BoardList key="b" name="Saved boards" add="Blank page" none="Your boards appear here, ready for another day." onAdd={blank} onBack={() => setParams({})} {...state} items={rows && items(r => !r.kind)} />
      : <BoardHome {...state} signOut={() => void signOut()} items={rows && items(() => true)}
        board={[{ key: 'blank', name: 'Blank page', icon: 'page', open: blank }, { key: 'library', name: 'PDF from My Library', icon: 'shelf', open: () => choose('library', withPdf) }, { key: 'computer', name: 'PDF from computer', icon: 'pdf', open: () => choose('computer', withPdf) }, { key: 'boards', name: 'Saved boards', icon: 'boards', open: () => setParams({ b: 'all' }) }]}
        groups={[{ name: 'Lessons', tools: [tool('r'), tool('w'), tool('v'), { key: 'listening', name: 'Listening', icon: 'listen', soon: true, open: () => say('Listening is not ready yet') }] }, { name: 'Practice', tools: [tool('c'), tool('g'), tool('t', { wide: true })] }]} />}
    <input ref={picker} type="file" accept="application/pdf,.pdf" onChange={picked} style={{ display: 'none' }} />
    {library && <Library token={token} busy={!!busy} onClose={() => setLibrary(null)} onPick={f => void take(() => readLibraryPdf(token, f), f.title || f.file_name || 'PDF', library.use)} />}
    {ask && ask.kind === 'lesson' && <Dialog title={back(ask) ? 'Go back to the original lesson?' : 'Delete this lesson?'} onClose={() => setAsk(null)}><p>{back(ask) ? `Your changes in “${ask.name}” will be deleted for good.` : `“${ask.name}” will be deleted for good.`}</p><div className="bd-ends"><button type="button" className="bd-btn" onClick={() => setAsk(null)}>Cancel</button><button type="button" className="bd-btn red" onClick={() => void remove(ask)}>{back(ask) ? 'Delete my changes' : 'Delete lesson'}</button></div></Dialog>}
    {ask && askMade && <Dialog title={`Delete this ${askMade.the}?`} onClose={() => setAsk(null)}><p>“{ask.name || askMade.name}” will be deleted for good.</p><div className="bd-ends"><button type="button" className="bd-btn" onClick={() => setAsk(null)}>Cancel</button><button type="button" className="bd-btn red" onClick={() => void remove(ask)}>Delete {askMade.the}</button></div></Dialog>}
    {ask && !ask.kind && <Dialog title="Delete this board?" onClose={() => setAsk(null)}><p>“{ask.name}” and your notes on it will be deleted for good.{ask.pdf ? ' If the PDF is in My Library, it stays there.' : ''}</p><div className="bd-ends"><button type="button" className="bd-btn" onClick={() => setAsk(null)}>Cancel</button><button type="button" className="bd-btn red" onClick={() => void remove(ask)}>Delete board</button></div></Dialog>}
    {leaving && <Dialog title="Some work is not in your account yet" onClose={() => setLeaving(false)}><p>Wait for the internet if you can. {keepsWork ? 'If you sign out now, that work stays on this computer, and it is sent the next time you open the board here.' : 'This browser cannot keep it, so that work is lost if you sign out now.'}</p><div className="bd-ends"><button type="button" className="bd-btn" onClick={() => void signOut(true)}>Sign out anyway</button><button type="button" className="bd-btn main" onClick={() => setLeaving(false)}>Stay here</button></div></Dialog>}
    {(busy || toast) && <div className="bd-toast" role="status">{busy || toast}</div>}
  </>);
};

const Dialog: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  return <div className="bd-back" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className="bd-dlg small" role="dialog" aria-modal="true" aria-label={title}><h2 style={{ marginBottom: 10 }}>{title}</h2>{children}</div></div>;
};

const Library: React.FC<{ token: GetToken; busy: boolean; onClose: () => void; onPick: (f: LibraryPdf) => void }> = ({ token, busy, onClose, onPick }) => {
  const [files, setFiles] = useState<LibraryPdf[] | null>(null), [failed, setFailed] = useState(false), [q, setQ] = useState(''), [all, setAll] = useState(false), [turn, setTurn] = useState(0);
  useEffect(() => { let off = false; setFailed(false); libraryPdfs(token).then(f => { if (!off) setFiles(f); }, e => { console.error('Board, library:', e); if (!off) setFailed(true); }); return () => { off = true; }; }, [token, turn]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  const secret = (f: LibraryPdf) => f.type === 'Quiz' || TESTS.test(f.title || '');
  const words = q.trim().toLowerCase(), list = (files || []).filter(f => (all || !secret(f)) && `${f.title} ${f.skill || ''}`.toLowerCase().includes(words));
  return <div className="bd-back" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className="bd-dlg" role="dialog" aria-modal="true" aria-label="My Library">
    <div className="bd-sh"><h2>My Library</h2><button type="button" className="bd-sq" aria-label="Close" onClick={onClose}><BoardIcon name="close" /></button></div>
    <input className="bd-in" autoFocus autoComplete="off" value={q} onChange={e => setQ(e.target.value)} placeholder="Search your PDFs" aria-label="Search your PDFs" />
    <div className="list">{failed ? <p className="bd-grey">My Library did not load. <button type="button" className="bd-btn" style={{ marginLeft: 10 }} onClick={() => setTurn(t => t + 1)}>Try again</button></p> : !files ? <p className="bd-grey">Loading…</p> : !list.length ? <p className="bd-grey">No PDF matches.</p>
      : list.slice(0, 200).map(f => <div className="bd-li" key={f.id}><button type="button" disabled={busy} onClick={() => onPick(f)}><BoardIcon name="pdf" /><span>{f.title}</span><small>{f.skill || ''}</small></button></div>)}</div>
    <label><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} />Show quizzes, tests and answer keys too (hidden so the class can’t see their titles)</label>
  </div></div>;
};
