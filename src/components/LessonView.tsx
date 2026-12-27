// LessonView.tsx
// One grammar lesson on the TV. Next goes through it step by step. Edit changes everything in it.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BoardIcon } from './boardUi';
import { Timer } from './boardExtras';
import { loadLesson, newId, ownLesson, Saver } from './boardStore';
import type { Board, GetToken, Loaded, SaveState } from './boardStore';
import { copyOf, LESSONS, PICTURES, readLesson } from './lessonData';
import type { LessonDoc, QA, Use } from './lessonData';
import { COLORS, LessonIcon, paint, Picture, plain, readPicture, segs, Timeline, Txt } from './lessonParts';

const STAGES = ['Context', 'Meaning', 'Time markers', 'Form', 'Pronunciation', 'Practice'];
const SAID: Record<SaveState, string> = { saved: 'Saved', saving: 'Saving…', offline: 'No internet. Kept on this computer', waiting: 'Not sent yet. Kept on this computer', danger: 'Not saved yet. Keep this page open' };
const IPA = 'ˈ ˌ ə ɪ iː i e æ ʌ ʊ uː ɑː ɔː ɜː ɚ ɝː eɪ aɪ ɔɪ oʊ əʊ aʊ ŋ θ ð ʃ ʒ tʃ dʒ j r'.split(' ');
const X: React.FC<{ on: () => void; l: string }> = ({ on, l }) => <button type="button" className="ls-del" title={l} aria-label={l} onClick={on}>×</button>;
const Add: React.FC<{ on: () => void; children: React.ReactNode }> = ({ on, children }) => <button type="button" className="ls-add" onClick={on}>+ {children}</button>;
const pieces = (t: string) => t.split(/\s+/).filter(Boolean).flatMap(w => w.split('|').filter(Boolean).map((p, i) => ({ w: p, j: i > 0 })));
/** Which stages have something in them. */
const full = (d: LessonDoc) => [d.ctx.pics.length || d.ctx.intro, d.uses.length, d.quiz.items.length, d.form.rows.length, plain(d.pron.text).trim(), d.prac.items.length || d.prac.ask].map(Boolean);
const stepsOf = (u?: Use): number => !u ? 0 : u.kind === 'compare' ? 2 + (u.foot.some(Boolean) ? 1 : 0) : u.kind === 'sentences' ? Math.max(0, u.ex.length * 2 - 1) : 8;
const questions = (u: Use, mk: number): QA[] => u.kind === 'line' ? u.ex[mk]?.q || u.q : [];

interface Props {
  id: string; fresh: Board | null; startEdit: boolean; getToken: GetToken; say: (t: string) => void;
  onLeave: () => void; /** You came from a reading: the way back to it. */ onReading?: () => void; onSignOut: () => void; onMoved: (id: string) => void;
  hold: React.RefObject<(() => Promise<boolean>) | null>;
}
interface Work { name: string; doc: LessonDoc }

export const LessonView: React.FC<Props> = ({ id, fresh, startEdit, getToken, say, onLeave, onReading, onSignOut, onMoved, hold }) => {
  const [work, setWork] = useState<Work | null>(null), cur = useRef<Work | null>(null), saver = useRef<Saver | null>(null);
  const [state, setState] = useState<SaveState | ''>(''), [phase, setPhase] = useState<'loading' | 'ready' | 'gone' | 'failed'>('loading'), [turn, setTurn] = useState(0);
  const [edit, setEdit] = useState(startEdit), [menu, setMenu] = useState(false), [busy, setBusy] = useState(''), [pic, setPic] = useState(-1);
  const [pos, setPos] = useState({ stage: 0, use: 0, step: 0, mk: 0, quiz: 0, shown: false }), [uk, setUk] = useState(false), [open, setOpen] = useState<Set<string>>(new Set());
  const past = useRef<{ w: Work; at: number }[]>([]), next = useRef<Work[]>([]), [undo, setUndo] = useState(0), known = useRef(new Map<string, LessonDoc['pron']['marks'][number]>()), file = useRef<HTMLInputElement>(null), top = useRef<HTMLDivElement>(null);
  const props = useRef({ say, onMoved, getToken }); props.current = { say, onMoved, getToken };
  const token = useCallback<GetToken>(() => props.current.getToken(), []), freshRef = useRef(fresh), alive = useRef(true);
  const show = (w: Work) => { cur.current = w; setWork(w); };

  const keepWith = (got: Loaded) => {
    const s = new Saver(got, token, {
      onState: v => { if (alive.current) setState(v); },
      onCopy: c => { if (!alive.current || !cur.current) return; show({ ...cur.current, name: c.name }); props.current.onMoved(c.id); props.current.say('This lesson was also changed on another computer. Your version is now a copy.'); },
      onNewer: () => { if (!alive.current) return; props.current.say('Updated with your latest changes'); setTurn(t => t + 1); },
    });
    s.read = () => ({ name: cur.current!.name, pdf: null, doc: cur.current!.doc as any }); saver.current = s; return s;
  };
  useEffect(() => {
    let off = false; alive.current = true; setPhase('loading');
    (async () => {
      try {
        await null; if (off) return;   // while you develop, React starts everything twice
        const f = freshRef.current, ready = LESSONS.find(l => l.key === id);
        // A ready-made lesson opens at once. Your own copy of it is only made when you change something.
        if (!f && ready) {
          past.current = []; next.current = []; setUndo(0); show({ name: ready.name, doc: ready.doc }); setPhase('ready');
          // An old address or tab can still point here after you made your own version. Then that one opens.
          const own = await ownLesson(token, id).catch(() => null);
          if (own && !off && !saver.current) { props.current.onMoved(own); setTurn(t => t + 1); }
          return;
        }
        const got: Loaded = f ? { board: f, waiting: false, fileSent: true, mine: [] } : await loadLesson(token, id);
        if (off) return;
        past.current = []; next.current = []; setUndo(0); show({ name: got.board.name, doc: readLesson(got.board.doc) });
        const s = keepWith(got); if (!got.waiting) setState('saved'); if (f) { freshRef.current = null; s.changed(); }
        setPhase('ready');
      } catch (e: any) { if (off) return; console.error('Lesson:', e); setPhase(e?.message === 'gone' ? 'gone' : 'failed'); }
    })();
    hold.current = async () => { const s = saver.current; if (!s) return true; if (s.unsent) { setBusy('Saving…'); await Promise.race([s.send().then(() => s.unsent ? s.send() : undefined), new Promise(r => setTimeout(r, 12000))]); setBusy(''); } return !s.unsent; };
    return () => { off = true; alive.current = false; const s = saver.current; saver.current = null; hold.current = null; void s?.close(); };
    // Your own copy keeps the same open page, so a new id alone does not load again.
  }, [turn, token, hold]);

  // ── Changing the lesson ──
  const put = (w: Work) => {
    show(w);
    if (!saver.current) { const b: Board = { id: newId(), name: w.name, pdf: null, doc: w.doc as any, rev: 0 }; keepWith({ board: b, waiting: false, fileSent: true, mine: [] }); props.current.onMoved(b.id); }
    saver.current!.changed();
  };
  const remember = () => { next.current = []; const p = past.current, now = Date.now(); if (!p.length || now - p[p.length - 1].at > 900) { p.push({ w: cur.current!, at: now }); if (p.length > 200) p.shift(); setUndo(p.length); } else p[p.length - 1].at = now; };
  const set = (f: (d: LessonDoc) => void) => { remember(); const doc = copyOf(cur.current!.doc); f(doc); put({ name: cur.current!.name, doc }); };
  const back = useCallback(() => { const p = past.current.pop(); setUndo(past.current.length); if (p) { next.current.push(cur.current!); put(p.w); } }, []);
  const again = useCallback(() => { const w = next.current.pop(); if (w) { past.current.push({ w: cur.current!, at: 0 }); setUndo(past.current.length); put(w); } }, []);
  const setPicture = async (f?: File) => { if (!f) return; try { const p = await readPicture(f), i = pic; set(d => { if (d.ctx.pics[i]) d.ctx.pics[i].p = p; }); setPic(-1); } catch (e) { console.error('Picture:', e); say('This picture did not open. Try a JPG or PNG'); } };

  // ── Going through the lesson ──
  const d = work?.doc, has = d ? full(d) : [], visible = STAGES.map((_, i) => i).filter(i => edit || has[i]);
  const stage = visible.includes(pos.stage) ? pos.stage : visible[0] ?? 0, use = Math.min(pos.use, Math.max(0, (d?.uses.length || 1) - 1)), U = d?.uses[use];
  const mk = U?.kind === 'line' ? Math.min(pos.mk, Math.max(0, U.ex.length - 1)) : 0, quiz = Math.min(pos.quiz, Math.max(0, (d?.quiz.items.length || 1) - 1)), step = pos.step;
  const lineMax = (u?: Use) => u?.kind === 'line' ? 2 + Math.max(u.q.length, ...u.ex.map(e => e.q?.length || 0)) * 2 : stepsOf(u);
  const max = (s: number, u = use) => !d ? 0 : s === 0 ? Math.max(0, d.ctx.pics.length - (d.ctx.task ? 0 : 1)) : s === 1 ? lineMax(d.uses[u]) : s === 3 ? d.form.rows.length + d.form.notes.length : s === 4 ? 2 + d.pron.back.length + (d.pron.ends.length ? 1 : 0) : 0;
  const enter = (s: number, u = 0, end = false) => setPos({ stage: s, use: u, step: end ? max(s, u) : 0, mk: 0, quiz: end && s === 2 && d ? d.quiz.items.length - 1 : 0, shown: end });
  const go = (n: 1 | -1) => {
    if (!d) return; const i = visible.indexOf(stage), next = visible[i + n];
    const leave = () => { if (next === undefined) return; enter(next, n < 0 && next === 1 ? d.uses.length - 1 : 0, n < 0); };
    if (stage === 2) { if (n > 0) { if (!pos.shown) setPos({ ...pos, stage, quiz, shown: true }); else if (quiz < d.quiz.items.length - 1) setPos({ ...pos, stage, quiz: quiz + 1, shown: false }); else leave(); } else if (pos.shown) setPos({ ...pos, stage, quiz, shown: false }); else if (quiz) setPos({ ...pos, stage, quiz: quiz - 1, shown: true }); else leave(); return; }
    // The questions of the sentence that is open decide where a timeline ends.
    const end = stage === 1 && U?.kind === 'line' ? 2 + questions(U, mk).length * 2 : max(stage), at = Math.min(step, end);
    if (n > 0 ? at < end : at > 0) setPos({ ...pos, stage, use, mk, step: at + n });
    else if (stage === 1 && d.uses[use + n]) enter(1, use + n, n < 0);
    else leave();
  };
  const goRef = useRef(go); goRef.current = go;
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (saver.current?.unsent) void saver.current.send(); }
      if (e.key === 'Escape') { setMenu(false); setPic(-1); }
      if (edit) { const k = e.key.toLowerCase(); if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) { e.preventDefault(); if (k === 'y' || e.shiftKey) again(); else back(); } return; }
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (/^(Arrow(Right|Left)|Page(Down|Up))$/.test(e.key)) (document.activeElement as HTMLElement | null)?.blur?.();   // no frame stays around the last button on the TV
      if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); goRef.current(1); } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); goRef.current(-1); }
    };
    addEventListener('keydown', keys); return () => removeEventListener('keydown', keys);
  }, [edit, back, again]);
  useEffect(() => { top.current?.scrollTo(0, 0); }, [stage, use, edit]);

  const fullScreen = () => { if (document.fullscreenElement) void document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => say('Press F11 for full screen')); };
  const hide = (n: number) => !edit && step < n ? ' ls-hide' : '';
  const i = visible.indexOf(stage), lastStage = i === visible.length - 1;
  const lineEnd = U?.kind === 'line' ? 2 + questions(U, mk).length * 2 : max(1);
  const finished = stage === 2 ? pos.shown && quiz >= (d?.quiz.items.length || 1) - 1 : stage === 1 ? step >= lineEnd && use >= (d?.uses.length || 1) - 1 : step >= max(stage);

  // ── The screens ──
  const Context = (d: LessonDoc) => <>
    {(edit || d.ctx.intro) && <div className="ls-mid ls-grey"><Txt v={d.ctx.intro} ph="First sentence" on={edit && (v => set(x => { x.ctx.intro = v; }))} /></div>}
    <div className="ls-strip" style={{ gridTemplateColumns: `repeat(${Math.max(1, d.ctx.pics.length)}, minmax(0, 1fr))`, maxWidth: d.ctx.pics.length < 3 ? d.ctx.pics.length * 560 : undefined }}>{d.ctx.pics.map((p, n) => <div key={n} className={hide(n)}><Picture p={p.p} label={plain(p.cap) || `Picture ${n + 1}`} /><b><Txt v={p.cap} ph="Words under it" on={edit && (v => set(x => { x.ctx.pics[n].cap = v; }))} /></b>
      {edit && <div className="ls-row"><button type="button" className="ls-add" onClick={() => setPic(n)}>Change picture</button><X l="Remove this picture" on={() => set(x => { x.ctx.pics.splice(n, 1); })} /></div>}</div>)}</div>
    {edit && d.ctx.pics.length < 4 && <Add on={() => set(x => { x.ctx.pics.push({ p: 'wood', cap: '' }); })}>Picture</Add>}
    {(edit || d.ctx.task) && <div className={`ls-big${hide(d.ctx.pics.length)}`}><Txt v={d.ctx.task} ph="Task for the class" on={edit && (v => set(x => { x.ctx.task = v; }))} /></div>}
  </>;

  const Questions = (q: QA[], own: boolean) => { const at = (x: LessonDoc) => { const u = x.uses[use] as Extract<Use, { kind: 'line' }>; return own ? u.ex[mk].q! : u.q; };
    return <div className="ls-mid ls-q">{q.map(([a, b], n) => <div key={n} className={hide(3 + n * 2)}><Txt v={a} ph="Question" on={edit && (v => set(x => { at(x)[n][0] = v; }))} /><span className={`ls-ans${hide(4 + n * 2)}`}><Txt v={b} ph="Answer" on={edit && (v => set(x => { at(x)[n][1] = v; }))} /></span>{edit && <X l="Remove this question" on={() => set(x => { at(x).splice(n, 1); })} />}</div>)}
      {edit && <div className="ls-row"><Add on={() => set(x => { at(x).push(['', '']); })}>Question</Add><button type="button" className="ls-add" onClick={() => set(x => { const u = x.uses[use] as Extract<Use, { kind: 'line' }>; if (own) delete u.ex[mk].q; else u.ex[mk].q = copyOf(u.q); })}>{own ? 'Use the same questions as the other sentences' : 'Different questions for this sentence'}</button></div>}</div>; };
  const Meaning = (d: LessonDoc) => { const u = d.uses[use];
    const tabs = <><div className="ls-seg">{d.uses.map((x, n) => <button key={n} type="button" aria-pressed={n === use} onClick={() => enter(1, n)}>{plain(x.n) || 'No name'}</button>)}</div>
      {edit && <div className="ls-tools">{u && <><input className="bd-in" aria-label="Name of this tab" value={u.n} onChange={e => set(x => { x.uses[use].n = e.target.value; })} />
        <button type="button" className="bd-btn" disabled={!use} onClick={() => { set(x => { const [m] = x.uses.splice(use, 1); x.uses.splice(use - 1, 0, m); }); enter(1, use - 1); }}>Move left</button><button type="button" className="bd-btn" onClick={() => { set(x => { x.uses.splice(use, 1); }); enter(1, Math.max(0, use - 1)); }}>Remove tab</button></>}
        <span>Add a tab:</span>
        <button type="button" className="ls-add" onClick={() => { set(x => { x.uses.push({ n: 'New', kind: 'line', ex: [{ b: '', s: '', shapes: [] }], q: [] }); }); enter(1, d.uses.length); }}>Timeline</button>
        <button type="button" className="ls-add" onClick={() => { set(x => { x.uses.push({ n: 'Compare', kind: 'compare', cards: [{ s: '', a: '', b: '' }, { s: '', a: '', b: '' }], foot: [] }); }); enter(1, d.uses.length); }}>Compare two sentences</button>
        <button type="button" className="ls-add" onClick={() => { set(x => { x.uses.push({ n: 'Extra', kind: 'sentences', ex: [{ s: '', n: '' }] }); }); enter(1, d.uses.length); }}>Sentences with notes</button></div>}</>;
    if (!u) return tabs;
    if (u.kind === 'sentences') { const ex = (x: LessonDoc) => (x.uses[use] as typeof u).ex; return <>{tabs}<div className="ls-q" style={{ gap: 'clamp(18px, 5vh, 56px)' }}>{u.ex.map((e, n) => <div key={n} className={hide(n * 2)}><div className="ls-big"><Txt v={e.s} ph="Sentence" on={edit && (v => set(x => { ex(x)[n].s = v; }))} />{edit && <X l="Remove this sentence" on={() => set(x => { ex(x).splice(n, 1); })} />}</div><div className={`ls-mid ls-grey${hide(n * 2 + 1)}`}><Txt v={e.n} ph="Note" on={edit && (v => set(x => { ex(x)[n].n = v; }))} /></div></div>)}</div>{edit && <Add on={() => set(x => { ex(x).push({ s: '', n: '' }); })}>Sentence</Add>}</>; }
    if (u.kind === 'compare') { const at = (x: LessonDoc) => x.uses[use] as typeof u; return <>{tabs}<div className="ls-two">{u.cards.map((c, n) => <div key={n}><div className="ls-big"><Txt v={c.s} ph="Sentence" on={edit && (v => set(x => { at(x).cards[n].s = v; }))} /></div><div className={`ls-mid${hide(1)}`}><Txt v={c.a} ph="First line" on={edit && (v => set(x => { at(x).cards[n].a = v; }))} /></div><div className={`ls-mid ls-grey${hide(2)}`}><Txt v={c.b} ph="Second line" on={edit && (v => set(x => { at(x).cards[n].b = v; }))} /></div></div>)}</div>
      {(edit ? [0, 1] : u.foot.map((_, n) => n)).map(n => <div key={n} className={`${n ? 'ls-mid ls-grey' : 'ls-big'}${hide(3)}`}><Txt v={u.foot[n] || ''} ph={n ? 'Note under it (optional)' : 'One more sentence (optional)'} on={edit && (v => set(x => { const f = at(x).foot; while (f.length <= n) f.push(''); f[n] = v; while (f.length && !f[f.length - 1]) f.pop(); }))} /></div>)}</>; }
    const e = u.ex[mk], line = (x: LessonDoc) => x.uses[use] as typeof u;
    return <>{tabs}
      {e && <><div className="ls-big"><Txt key={`${use}-${mk}`} v={e.s} ph="Sentence" on={edit && (v => set(x => { line(x).ex[mk].s = v; }))} /></div>
        <Timeline key={`t${use}-${mk}-${edit}`} shapes={e.shapes} show={edit ? 2 : step} on={edit ? s => set(x => { line(x).ex[mk].shapes = s; }) : undefined} /></>}
      <div className={`ls-mk${hide(2)}`}>{(u.ex.length > 1 || edit) && u.ex.map((x, n) => <button key={n} type="button" aria-pressed={n === mk} onClick={() => setPos({ ...pos, stage: 1, use, step, mk: n })}>{plain(x.b) || 'No name'}</button>)}{edit && <Add on={() => { set(x => { const l = line(x), c = l.ex[mk]; l.ex.push(c ? { ...copyOf(c), b: '' } : { b: '', s: '', shapes: [] }); }); setPos({ ...pos, stage: 1, use, mk: u.ex.length }); }}>Sentence</Add>}</div>
      {edit && e && <div className="ls-tools"><span>Button:</span><input className="bd-in" aria-label="Words on the button" placeholder="Time marker" value={e.b} onChange={v => { const t = v.target.value; set(x => { line(x).ex[mk].b = t; }); }} /><button type="button" className="bd-btn" onClick={() => { set(x => { line(x).ex.splice(mk, 1); }); setPos({ ...pos, stage: 1, use, mk: Math.max(0, mk - 1) }); }}>Remove this sentence</button></div>}
      {e && Questions(e.q || u.q, !!e.q)}</>; };

  const Markers = (d: LessonDoc) => { const q = d.quiz.items[quiz], a = (x: LessonDoc) => x.quiz.items[quiz].a; return <>
    <div className="ls-mid ls-grey"><Txt v={d.quiz.ask} ph="Question for the class" on={edit && (v => set(x => { x.quiz.ask = v; }))} /></div>
    {q && <><div className="ls-big ls-word ls-t"><Txt key={quiz} v={q.w} one ph="Time marker" on={edit && (v => set(x => { x.quiz.items[quiz].w = v; }))} /></div>
      <div className="ls-mid ls-q" style={{ minHeight: '4.6em', alignContent: 'start' }}>{(edit || pos.shown) && q.a.map((r, n) => <div key={`${quiz}-${n}`} className="ls-in"><span className="ls-lab"><Txt v={r.k} one ph="Form" on={edit && (v => set(x => { a(x)[n].k = v; }))} /></span><Txt v={r.s} ph="Example" on={edit && (v => set(x => { a(x)[n].s = v; }))} />{edit && <X l="Remove this answer" on={() => set(x => { a(x).splice(n, 1); })} />}</div>)}{edit && <Add on={() => set(x => { a(x).push({ k: '', s: '' }); })}>Answer</Add>}</div></>}
    <div className="ls-mk">{d.quiz.items.map((_, n) => <button key={n} type="button" aria-pressed={n === quiz} aria-label={`Number ${n + 1}`} onClick={() => setPos({ ...pos, stage: 2, quiz: n, shown: false })}>{n + 1}</button>)}{edit && <Add on={() => { set(x => { x.quiz.items.push({ w: '', a: [{ k: '', s: '' }] }); }); setPos({ ...pos, stage: 2, quiz: d.quiz.items.length }); }}>Time marker</Add>}</div>
    {edit && q && <button type="button" className="bd-btn" onClick={() => set(x => { x.quiz.items.splice(quiz, 1); })}>Remove this time marker</button>}</>; };

  const Form = (d: LessonDoc) => <>
    {(d.form.rows.length > 0 || edit) && <div className="ls-big"><table><tbody>
      {(edit || d.form.cols.some(c => c.trim())) && <tr className="ls-mid ls-grey"><td />{d.form.cols.map((c, n) => <td key={n}><Txt v={c} one ph="Heading" on={edit && (v => set(x => { x.form.cols[n] = v; }))} />{edit && d.form.cols.length > 1 && <X l="Remove this column" on={() => set(x => { x.form.cols.splice(n, 1); x.form.rows.forEach(r => r.c.splice(n, 1)); })} />}</td>)}</tr>}
      {d.form.rows.map((r, n) => <tr key={n} className={hide(n + 1)}><td className="ls-grey"><Txt v={r.h} one ph="+" on={edit && (v => set(x => { x.form.rows[n].h = v; }))} /></td>{d.form.cols.map((_, m) => <td key={m}><Txt v={r.c[m] || ''} ph="Example" on={edit && (v => set(x => { x.form.rows[n].c[m] = v; }))} /></td>)}{edit && <td><X l="Remove this row" on={() => set(x => { x.form.rows.splice(n, 1); })} /></td>}</tr>)}</tbody></table></div>}
    {edit && <div className="ls-row"><Add on={() => set(x => { x.form.rows.push({ h: '', c: x.form.cols.map(() => '') }); })}>Row</Add>{d.form.cols.length < 4 && <Add on={() => set(x => { x.form.cols.push(''); x.form.rows.forEach(r => { while (r.c.length < x.form.cols.length) r.c.push(''); }); })}>Column</Add>}</div>}
    {d.form.notes.map((t, n) => <div key={n} className={`ls-mid${hide(d.form.rows.length + 1 + n)}`}><Txt v={t} ph="Note" on={edit && (v => set(x => { x.form.notes[n] = v; }))} />{edit && <X l="Remove this note" on={() => set(x => { x.form.notes.splice(n, 1); })} />}</div>)}
    {edit && <Add on={() => set(x => { x.form.notes.push(''); })}>Note</Add>}</>;

  const Sounds = (d: LessonDoc) => { const p = d.pron, all = pieces(p.text), mark = (n: number) => p.marks[n]?.w === all[n].w ? p.marks[n] : undefined, n0 = p.back.length;
    // The marks follow their word when you change the sentence.
    const text = (v: string) => set(x => { const old = [...x.pron.marks]; for (const m of old) if (m) known.current.set(m.w, m); x.pron.text = v; const now = pieces(v), split = new Set(pieces(p.text).filter((q, i, a) => q.j || a[i + 1]?.j).map(q => q.w));
      const fit = (m: LessonDoc['pron']['marks'][number], i: number) => { if (m.weak !== undefined && (now[i].j || now[i + 1]?.j) && !split.has(m.w)) delete m.weak; return m; };   // "to" is weak, "to" in "to|day" is not
      x.pron.marks = now.map(({ w }, i) => fit((() => { const j = old[i]?.w === w ? i : old.findIndex(o => o?.w === w); if (j >= 0) { const m = old[j]; delete old[j]; return { ...m }; } const k = known.current.get(w); if (k) return { ...k }; return now.length === p.marks.length && old[i] ? { ...old[i], w } : { w }; })(), i)); });
    const change = (n: number, f: (m: LessonDoc['pron']['marks'][number]) => void) => set(x => { x.pron.marks = all.map(({ w }, i) => ({ ...(x.pron.marks[i]?.w === w ? x.pron.marks[i] : {}), w })); f(x.pron.marks[n]); });
    return <>
      {edit ? <div className="ls-row ls-mid"><Txt v={p.text} one ph="Sentence. Put | between syllables: paint|ing" on={text} /></div> : p.us && p.uk && <div className="ls-seg">{['American', 'British'].map((l, n) => <button key={l} type="button" aria-pressed={uk === !!n} onClick={() => setUk(!!n)}>{l}</button>)}</div>}
      <div className="ls-big ls-pron">{all.map(({ w, j }, n) => { const m = mark(n), weak = m?.weak, on = m?.on && (edit || step > 0); return <span key={n} className={`ls-w${j ? ' j' : ''}${on ? ' on' : ''}`}><i /><span className={weak && (edit || step > 1) ? 'ls-b' : ''} style={edit ? { cursor: 'pointer' } : undefined} title={edit ? 'Click for stress' : undefined} onClick={edit ? () => change(n, k => { if (k.on) delete k.on; else k.on = true; }) : undefined}>{w}</span>
        <small>{edit ? (weak !== undefined ? <Txt v={weak} one ph="/ə/" on={v => change(n, k => { k.weak = v; })} /> : null) : weak && step > 1 ? weak : ''}</small></span>; })}</div>
      {edit && all.length > 0 && <div className="ls-tools"><span>Click a word for stress. Weak form:</span><div className="ls-cols">{all.map(({ w }, n) => { const m = mark(n), on = m?.weak !== undefined; return <button key={n} type="button" aria-pressed={on} style={on ? { borderColor: '#7C2CC9', color: '#7C2CC9' } : undefined} onClick={() => change(n, k => { if (k.weak !== undefined) delete k.weak; else k.weak = '//'; })}>{w}</button>; })}</div></div>}
      {edit ? <div className="ls-mid ls-q"><div><span className="ls-grey">American </span><Txt v={p.us} one ph="/ /" on={v => set(x => { x.pron.us = v; })} /></div><div><span className="ls-grey">British </span><Txt v={p.uk} one ph="/ /" on={v => set(x => { x.pron.uk = v; })} /></div></div> : <div className={`ls-mid ls-grey${hide(2)}`}>{(uk ? p.uk : p.us) || p.us || p.uk}</div>}
      {(edit || n0 > 0) && <div className={`ls-q${hide(3)}`}><span className="ls-mid ls-grey">Say it from the end</span>{edit ? <>{p.back.map((b, n) => <div key={n} className="ls-mid ls-c"><Txt v={b} one ph="Part of the sentence" on={v => set(x => { x.pron.back[n] = v; })} /><X l="Remove this line" on={() => set(x => { x.pron.back.splice(n, 1); })} /></div>)}<Add on={() => set(x => { x.pron.back.push(''); })}>Line</Add></> : <span className="ls-big ls-c">{p.back[Math.max(0, Math.min(n0 - 1, step - 3))]}</span>}</div>}
      {(edit || p.ends.length > 0) && <div className={`ls-mid ls-ends${hide(3 + n0)}`}>{p.ends.map((e, n) => <span key={n}><span className="ls-b"><Txt v={e.p} one ph="/s/" on={edit && (v => set(x => { x.pron.ends[n].p = v; }))} /></span>  <Txt v={e.w} ph="Words with this sound" on={edit && (v => set(x => { x.pron.ends[n].w = v; }))} />{edit && <X l="Remove this sound" on={() => set(x => { x.pron.ends.splice(n, 1); })} />}</span>)}{edit && <Add on={() => set(x => { x.pron.ends.push({ p: '', w: '' }); })}>Sound</Add>}</div>}</>; };

  const Practice = (d: LessonDoc) => <>
    <div className="ls-mid ls-pr">{d.prac.items.map((t, n) => <div key={n}>{n + 1}. {edit ? <><Txt v={t} gap ph="Sentence with a gap" on={v => set(x => { x.prac.items[n] = v; })} /><X l="Remove this sentence" on={() => set(x => { x.prac.items.splice(n, 1); })} /></> : segs(t).map((s, m) => { const k = `${n}-${m}`; return s.k === 'a' ? <button key={m} type="button" className={`ls-gap${open.has(k) ? ' o' : ''}`} aria-label={open.has(k) ? s.t : 'Show the answer'} onClick={() => setOpen(o => { const c = new Set(o); if (!c.delete(k)) c.add(k); return c; })}>{s.t}</button> : <span key={m} className={s.k ? `ls-${s.k}` : ''}>{s.t.split(/(\([^)]*\))/).map((q, z) => q.startsWith('(') ? <em key={z}>{q}</em> : q)}</span>; })}</div>)}{edit && <div><Add on={() => set(x => { x.prac.items.push(''); })}>Sentence</Add></div>}</div>
    {(edit || d.prac.ask) && <div className="ls-big" style={{ fontSize: 'clamp(22px, 2.4vw, 42px)' }}><span className="ls-grey">Ask your partner: </span><Txt v={d.prac.ask} ph="Question for pairs" on={edit && (v => set(x => { x.prac.ask = v; }))} /></div>}</>;
  const Screen = [Context, Meaning, Markers, Form, Sounds, Practice][stage];

  const ready = phase === 'ready' && work && d;
  return <>
    <header className="bd-top ls-top">
      <div className="l"><button type="button" className="bd-tb" onClick={onReading || onLeave} title={onReading ? 'Back to the reading' : 'All lessons'}><BoardIcon name="back" /><span className="lb">{onReading ? 'Back to the reading' : 'Lessons'}</span></button>
        {ready && (edit ? <input className="bd-name" aria-label="Lesson name" value={work.name} maxLength={120} autoComplete="off" spellCheck={false} onChange={e => { remember(); put({ name: e.target.value, doc: cur.current!.doc }); }} /> : <h2>{work.name}</h2>)}
        {ready && state && (edit || (state !== 'saved' && state !== 'saving')) && <span role="status" title={SAID[state]} className={`bd-saved${state === 'saved' || state === 'saving' ? '' : ' warn'}`}>{SAID[state]}</span>}</div>
      {ready && visible.length > 1 && <div className="ls-seg" role="group" aria-label="Stages" style={{ flexWrap: 'nowrap', overflowX: 'auto', justifyContent: 'flex-start' }}>{visible.map(s => <button key={s} type="button" aria-pressed={s === stage} onClick={() => enter(s)}>{STAGES[s]}</button>)}</div>}
      <div className="r">{ready && !edit && <button type="button" className="bd-tb" onClick={() => setEdit(true)} title="Edit this lesson" aria-label="Edit"><LessonIcon name="edit" /></button>}<Timer /><button type="button" className="bd-tb" onClick={fullScreen} title="Full screen (F11)" aria-label="Full screen"><BoardIcon name="full" /></button><button type="button" className="bd-tb" onClick={() => setMenu(m => !m)} aria-expanded={menu} title="More" aria-label="More"><BoardIcon name="menu" /></button></div>
    </header>
    {menu && <><div style={{ position: 'absolute', inset: 0, zIndex: 29 }} onClick={() => setMenu(false)} /><div className="bd-menu" onClick={() => setMenu(false)}>
      {ready && !edit && <button type="button" onClick={() => setEdit(true)}><LessonIcon name="edit" />Edit this lesson</button>}{ready && !edit && open.size > 0 && <button type="button" onClick={() => setOpen(new Set())}><BoardIcon name="undo" />Hide the answers again</button>}<button type="button" onClick={onLeave}><LessonIcon name="lesson" />Open another lesson</button><hr /><button type="button" onClick={onSignOut}><BoardIcon name="out" />Sign out</button></div></>}
    {ready ? <div ref={top} className={`ls-st${edit ? ' edit' : ''}`}>{edit && stage === 0 && <label className="ls-unit">Unit<input className="bd-in" value={d.unit} maxLength={20} onChange={e => { const v = e.target.value; set(x => { x.unit = v; }); }} /></label>}{has.some(Boolean) || edit ? Screen(d) : <p className="bd-grey">This lesson is empty.</p>}</div>
      : <div className="ls-st">{phase === 'loading' ? <p className="bd-grey">Opening the lesson…</p> : phase === 'gone' ? <><h2>This lesson was deleted</h2><button type="button" className="bd-btn main" onClick={onLeave}>All lessons</button></> : <><h2>The lesson did not open</h2><p className="bd-grey">Nothing is lost. Check the internet and try again.</p><div className="ls-row"><button type="button" className="bd-btn main" onClick={() => setTurn(t => t + 1)}>Try again</button><button type="button" className="bd-btn" onClick={onLeave}>All lessons</button></div></>}</div>}
    {ready && (edit ? <footer className="ls-foot">
      {/* These buttons never take the cursor out of the text you are changing. */}
      <div className="ls-cols" onMouseDown={e => e.preventDefault()}><button type="button" disabled={!undo} title="Undo (Ctrl+Z)" onClick={back}>Undo</button><button type="button" disabled={!next.current.length} title="Redo (Ctrl+Y)" onClick={again}>Redo</button>
        {stage === 4 && IPA.map(s => <button key={s} type="button" className="ipa" onClick={() => document.execCommand('insertText', false, s)}>{s}</button>)}
        {stage !== 4 && stage !== 2 && <>{stage === 5 && <button type="button" onClick={() => { if (!paint('a')) say('Select the answer in a sentence first'); }}>Make a gap</button>}{COLORS.map(([k, l]) => <button key={k} type="button" onClick={() => { if (!paint(k)) say('Select some words in a sentence first'); }}><span className={`ls-${k}`}>{l}</span></button>)}<button type="button" onClick={() => paint('')}>No color</button></>}</div>
      <button type="button" className="bd-btn main" onClick={() => { setEdit(false); setOpen(new Set()); setPos({ ...pos, stage, use, mk, step: 0, shown: false }); }}>Done</button></footer>
      : <footer className="ls-foot"><button type="button" className="bd-btn" disabled={i <= 0 && !step} onClick={() => go(-1)}>Back</button><span className="bd-grey" role="status">{stage === 5 ? 'Click a gap to show the answer' : stage === 1 && U?.kind === 'line' && U.ex.length > 1 && step >= 2 ? 'Click a time marker to change the sentence' : ''}</span>
        <button type="button" className="bd-btn main" disabled={lastStage && finished} onClick={() => go(1)}>{stage === 2 && !pos.shown ? 'Show' : finished && !lastStage ? STAGES[visible[i + 1]] : 'Next'}</button></footer>)}
    {pic >= 0 && <div className="bd-back" onMouseDown={e => { if (e.target === e.currentTarget) setPic(-1); }}><div className="bd-dlg" role="dialog" aria-modal="true" aria-label="Choose a picture"><div className="bd-sh"><h2>Choose a picture</h2><button type="button" className="bd-sq" aria-label="Close" onClick={() => setPic(-1)}><BoardIcon name="close" /></button></div>
      <button type="button" className="bd-btn main" style={{ marginBottom: 16 }} onClick={() => file.current?.click()}>From this computer</button><div className="ls-pics">{Object.keys(PICTURES).map(k => <button key={k} type="button" aria-label={k} onClick={() => { set(x => { x.ctx.pics[pic].p = k; }); setPic(-1); }}><Picture p={k} label={k} /></button>)}</div></div></div>}
    <input ref={file} type="file" accept="image/*" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void setPicture(f); }} />
    {busy && <div className="bd-toast" role="status">{busy}</div>}
  </>;
};
