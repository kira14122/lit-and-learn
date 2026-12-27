// BoardPage.tsx
// The teaching board at /board. A page of its own, only for the teacher. It never
// loads or shows anything from the dashboard: no Inbox, no names, no grades.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SignInButton, useAuth, useClerk, useUser } from '@clerk/clerk-react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { BOARD_CSS, BoardIcon } from './boardUi';
import { BoardView } from './BoardView';
import { LessonView } from './LessonView';
import { CrossIcon, CrosswordView } from './CrosswordView';
import { GapView } from './GapView';
import { TalkView } from './TalkView';
import { ReadingView } from './ReadingView';
import { ActIcon } from './activityShell';
import { LessonIcon, LESSON_CSS } from './lessonParts';
import { copyOf, LESSONS, newLesson, readLesson } from './lessonData';
import type { LessonDoc } from './lessonData';
import { PdfFile } from './boardPdf';
import { cleanComputer, deleteBoard, emptyDoc, forgetPdfs, keepPdf, keepsWork, libraryPdfs, listBoards, loadLesson, newId, readLibraryPdf, sendWaiting, waitingBoards } from './boardStore';
import type { Board, BoardRow, GetToken, LibraryPdf, PdfRef } from './boardStore';

const TEACHER = 'kira14122@gmail.com';
const MAX_MB = 50;
// Files whose titles the class should not see.
const TESTS = /\b(quiz|quizzes|test|tests|exam|exams|midterm|final|answers?|answer key)\b/i;
const day = (iso: string): string => {
  const d = new Date(iso), now = new Date(), days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 864e5);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 7 ? d.toLocaleDateString('en-GB', { weekday: 'long' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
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
// The worksheet makers work in the same way: ?c=all is the list of crosswords, ?c=new makes one, ?c=… is one.
// g is for gap-fills, r for reading, t for speaking and writing.
const MAKERS = [
  { p: 'c', kind: 'crossword', many: 'Crosswords', add: 'New crossword', none: 'Your crosswords appear here.', name: 'Crossword', the: 'crossword', gone: 'Crossword deleted', icon: (size?: number) => <CrossIcon name="grid" size={size} />, View: CrosswordView },
  { p: 'g', kind: 'gapfill', many: 'Gap-fills', add: 'New gap-fill', none: 'Your gap-fills appear here.', name: 'Gap-fill', the: 'gap-fill', gone: 'Gap-fill deleted', icon: (size?: number) => <ActIcon name="gap" size={size} />, View: GapView },
  { p: 'r', kind: 'reading', many: 'Readings', add: 'New reading', none: 'Your reading lessons appear here.', name: 'Reading', the: 'reading lesson', gone: 'Reading lesson deleted', icon: (size?: number) => <ActIcon name="read" size={size} />, View: ReadingView },
  { p: 't', kind: 'talk', many: 'Speaking and writing', add: 'New page', none: 'Your questions and tasks appear here.', name: 'Speaking and writing', the: 'page', gone: 'Page deleted', icon: (size?: number) => <ActIcon name="talk" size={size} />, View: TalkView },
];
const Boards: React.FC = () => {
  const { getToken } = useAuth(), clerk = useClerk(), [params, setParams] = useSearchParams(), id = params.get('b'), lid = params.get('l'), from = params.get('from'), maker = MAKERS.find(m => params.get(m.p)), cid = maker ? params.get(maker.p) : null;
  const tokenRef = useRef(getToken); tokenRef.current = getToken;
  const token = useCallback<GetToken>(() => tokenRef.current({ template: 'supabase' }), []);
  const [rows, setRows] = useState<BoardRow[] | null>(null), [failed, setFailed] = useState(false), [toast, setToast] = useState(''), [busy, setBusy] = useState(''), [ask, setAsk] = useState<BoardRow | null>(null), [leaving, setLeaving] = useState(false);
  const [library, setLibrary] = useState<{ use: Use } | null>(null), use = useRef<Use | null>(null), picker = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState<{ key: string; id: string; fresh: Board | null } | null>(id ? { key: id, id, fresh: null } : null);
  // Grammar lessons: ?l=all is the list, ?l=… is one lesson.
  const [lesson, setLesson] = useState<{ key: string; id: string; fresh: Board | null; edit: boolean } | null>(lid && lid !== 'all' ? { key: lid, id: lid, fresh: null, edit: false } : null), [making, setMaking] = useState<string | null>(null);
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

  const start = (b: Board) => { setOpen({ key: b.id, id: b.id, fresh: b }); setParams({ b: b.id }); };
  const blank = () => start({ id: newId(), name: `Board, ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`, pdf: null, doc: emptyDoc('blank'), rev: 0 });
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

  const mine = (rows || []).filter(r => r.kind === 'lesson'), boards = rows && rows.filter(r => !r.kind), mades = rows && maker && rows.filter(r => r.kind === maker.kind), Made = made && MAKERS.find(m => m.p === made.p), askMade = ask && MAKERS.find(m => m.kind === ask.kind);
  // Your own version of a lesson takes the place of the ready-made one.
  const lessons = [...LESSONS.filter(l => !mine.some(r => r.base === l.key)).map(l => ({ id: l.key, name: l.name, unit: l.doc.unit, row: null as BoardRow | null })), ...mine.map(r => ({ id: r.id, name: r.name, unit: (r.unit || '').trim(), row: r as BoardRow | null }))];
  const order = (l: { id: string; row: BoardRow | null }) => { const n = LESSONS.findIndex(x => x.key === (l.row ? l.row.base : l.id)); return n < 0 ? 999 : n; };
  const units = [...new Set(lessons.map(l => l.unit))].sort((a, b) => a && b ? a.localeCompare(b, 'en', { numeric: true }) : a ? -1 : 1);

  return (<>
    {open ? <BoardView key={open.key} id={open.id} fresh={open.fresh} getToken={token} say={say} hold={hold} addPdf={choose} onSignOut={() => void signOut()}
      onLeave={() => setParams({})} onMoved={n => { setOpen(o => o && { ...o, id: n, fresh: null }); setParams({ b: n }, { replace: true }); }} />
      : lesson ? <LessonView key={lesson.key} id={lesson.id} fresh={lesson.fresh} startEdit={lesson.edit} getToken={token} say={say} hold={hold} onSignOut={() => void signOut()}
        onReading={from ? () => setParams({ r: from }) : undefined} onLeave={() => setParams({ l: 'all' })} onMoved={n => { setLesson(o => o && { ...o, id: n, fresh: null }); setParams(from ? { l: n, from } : { l: n }, { replace: true }); }} />
      : made && Made ? <Made.View key={made.key} id={made.id} startEdit={made.edit} getToken={token} say={say} hold={hold} onSignOut={() => void signOut()}
        onLeave={() => setParams({ [Made.p]: 'all' })} onMoved={n => { setMade(o => o && { ...o, id: n }); setParams({ [Made.p]: n }, { replace: true }); }} />
      : maker ? <main className="bd-screen"><div>
        <div className="bd-sh"><h1>{maker.many}</h1><div style={{ display: 'flex', gap: 10 }}><button type="button" className="bd-btn" onClick={() => setParams({})}><BoardIcon name="back" />Board</button><button type="button" className="bd-btn main" onClick={() => setParams({ [maker.p]: 'new' })}><LessonIcon name="plus" />{maker.add}</button></div></div>
        {failed ? <p className="bd-grey">The list did not load. <button type="button" className="bd-btn" style={{ marginLeft: 10 }} onClick={() => void load()}>Try again</button></p>
          : !mades ? <p className="bd-grey">Loading…</p> : !mades.length ? <p className="bd-grey">{maker.none}</p>
          : mades.map(r => <div className="bd-li" key={r.id}><button type="button" title="Open on the board" onClick={() => setParams({ [maker.p]: r.id })}>{maker.icon()}<span>{r.name || maker.name}</span><small className={r.waiting ? 'warn' : ''}>{r.waiting ? 'Not sent yet' : day(r.updated_at)}</small></button><button type="button" className="bd-btn" style={{ marginRight: 4 }} aria-label={`Edit or print ${r.name}`} onClick={() => { wantEdit.current = true; setParams({ [maker.p]: r.id }); }}>Edit or print</button><button type="button" className="bd-sq" title="Delete" aria-label={`Delete ${r.name}`} onClick={() => setAsk(r)}><BoardIcon name="bin" size={19} /></button></div>)}
      </div></main>
      : lid ? <main className="bd-screen"><div>
        <div className="bd-sh"><h1>Grammar lessons</h1><div style={{ display: 'flex', gap: 10 }}><button type="button" className="bd-btn" onClick={() => setParams({})}><BoardIcon name="back" />Board</button><button type="button" className="bd-btn main" onClick={() => setMaking('')}><LessonIcon name="plus" />New lesson</button></div></div>
        {failed ? <p className="bd-grey">Your changed lessons did not load. <button type="button" className="bd-btn" style={{ marginLeft: 10 }} onClick={() => void load()}>Try again</button></p> : !rows && <p className="bd-grey">Loading…</p>}
        {(rows || failed) && units.map(u => <React.Fragment key={u}><h2>{!u ? 'Other' : /^\d/.test(u) ? `Unit ${u}` : u}</h2>{lessons.filter(l => l.unit === u).sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name)).map(l => <div className="bd-li" key={l.id}><button type="button" onClick={() => setParams({ l: l.id })}><LessonIcon name="lesson" /><span>{l.name || 'No name'}</span><small className={l.row?.waiting ? 'warn' : ''}>{l.row ? l.row.waiting ? 'Not sent yet' : 'Edited' : ''}</small></button>
          <button type="button" className="bd-sq" title="Make a copy" aria-label={`Copy ${l.name}`} onClick={() => void copyLesson(l.name, l.id)}><LessonIcon name="copy" size={19} /></button>{l.row ? <button type="button" className="bd-sq" title={back(l.row) ? 'Go back to the original' : 'Delete'} aria-label={`${back(l.row) ? 'Original of' : 'Delete'} ${l.name}`} onClick={() => setAsk(l.row)}>{back(l.row) ? <LessonIcon name="first" size={19} /> : <BoardIcon name="bin" size={19} />}</button> : <span style={{ width: 46 }} />}</div>)}</React.Fragment>)}
      </div></main>
      : <main className="bd-screen"><div>
        <div className="bd-sh"><h1>Board</h1><button type="button" className="bd-btn" onClick={() => void signOut()}><BoardIcon name="out" />Sign out</button></div>
        <div className="bd-start" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}><button type="button" onClick={blank}><BoardIcon name="page" size={32} />Blank page</button><button type="button" onClick={() => choose('library', withPdf)}><BoardIcon name="library" size={32} />PDF from My Library</button><button type="button" onClick={() => choose('computer', withPdf)}><BoardIcon name="pdf" size={32} />PDF from this computer</button><button type="button" onClick={() => setParams({ l: 'all' })}><LessonIcon name="lesson" size={32} />Grammar lesson</button>{MAKERS.map(m => <button key={m.p} type="button" onClick={() => setParams({ [m.p]: 'all' })}>{m.icon(32)}{m.name}</button>)}</div>
        <h2>Continue</h2>
        {failed ? <p className="bd-grey">Your boards did not load. <button type="button" className="bd-btn" style={{ marginLeft: 10 }} onClick={() => void load()}>Try again</button></p>
          : !boards ? <p className="bd-grey">Loading…</p> : !boards.length ? <p className="bd-grey">Your boards appear here, ready for another day.</p>
          : boards.map(r => <div className="bd-li" key={r.id}><button type="button" onClick={() => setParams({ b: r.id })}><BoardIcon name={r.pdf ? 'pdf' : 'page'} /><span>{r.name || 'No name'}</span><small className={r.waiting ? 'warn' : ''}>{r.waiting ? 'Not sent yet' : day(r.updated_at)}</small></button><button type="button" className="bd-sq" title="Delete" aria-label={`Delete ${r.name}`} onClick={() => setAsk(r)}><BoardIcon name="bin" size={19} /></button></div>)}
      </div></main>}
    <input ref={picker} type="file" accept="application/pdf,.pdf" onChange={picked} style={{ display: 'none' }} />
    {library && <Library token={token} busy={!!busy} onClose={() => setLibrary(null)} onPick={f => void take(() => readLibraryPdf(token, f), f.title || f.file_name || 'PDF', library.use)} />}
    {making !== null && <Dialog title="New lesson" onClose={() => setMaking(null)}><form onSubmit={e => { e.preventDefault(); if (!making.trim()) return; setMaking(null); startLesson(making.trim(), newLesson('')); }}><input className="bd-in" autoFocus autoComplete="off" maxLength={120} value={making} onChange={e => setMaking(e.target.value)} placeholder="Name, for example: Future perfect" aria-label="Name of the lesson" /><p className="bd-grey" style={{ marginTop: 12 }}>To start from a lesson you like, use the copy button in the list.</p><div className="bd-ends"><button type="button" className="bd-btn" onClick={() => setMaking(null)}>Cancel</button><button type="submit" className="bd-btn main" disabled={!making.trim()}>Make lesson</button></div></form></Dialog>}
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
