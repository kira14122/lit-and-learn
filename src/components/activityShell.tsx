// activityShell.tsx
// What the gap-fill and the speaking and writing page share: opening, saving, undo,
// the bar at the top, the printed pages on the screen, and asking the AI.
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { askAI, wasRateLimited } from '../aiGenerator';
import { BoardIcon } from './boardUi';
import { Timer } from './boardExtras';
import { loadActivity, newId, Saver } from './boardStore';
import type { Board, GetToken, Loaded, SaveState } from './boardStore';
import { PAPER_H, PAPER_W } from './crosswordPaper';
import { ACT_CSS } from './activityPaper';

const P: Record<string, string> = {
  file2: 'M8 3h11v14H8zM5 7v14h11M11 7.500h5M11 11h5', read: 'M5 4h14v16H5zM8.500 8.500h7M8.500 12h7M8.500 15.500h4', gap: 'M4 6h16M4 12h4M16 12h4M4 18h9M10 13.500h4', talk: 'M4 5h12v8H9l-3 3v-3H4zM19 9h1v8h-2v3l-3-3H11', print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z', edit: 'm4 20 1-5L16 4l4 4L9 19zM14 6l4 4',
  again: 'M20 11a8 8 0 0 0-14.500-4L3 9.500M3 4v5.500h5.500M4 13a8 8 0 0 0 14.500 4L21 14.500M21 20v-5.500h-5.500', small: 'M5 12h14', big: 'M5 12h14M12 5v14', side: 'M4 5h16v14H4zM12 5v14', mark: 'm5 15 9-10 5 4.500-9 10H5zM4 21h16', next: 'm9 5 7 7-7 7', file: 'M12 3v11m-4-4 4 4 4-4M5 17v4h14v-4', idea: 'M12 3a6 6 0 0 0-4 10.500V17h8v-3.500A6 6 0 0 0 12 3zM9 21h6', text: 'M6 3h9l4 4v14H6zM9 11h7M9 15h7', unit: 'M4 5h7a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-5a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h5zM7 9h3M7 13h3', long: 'M5 3h14v18H5zM8.500 7.500h7M8.500 11h7M8.500 14.500h7M8.500 18h4', done: 'm5 13 4 4L19 7',
};
export const ActIcon: React.FC<{ name: string; size?: number }> = ({ name, size: s = 22 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}><path d={P[name]} /></svg>;
const SAID: Record<SaveState, string> = { saved: 'Saved', saving: 'Saving…', offline: 'No internet. Kept on this computer', waiting: 'Not sent yet. Kept on this computer', danger: 'Not saved yet. Keep this page open' };
/** The browser must not put red lines, or its own ideas, into the words. */
export const QUIET = { autoComplete: 'off', writingsuggestions: 'false', 'data-gramm': 'false', autoCorrect: 'off' } as Record<string, any>;

export const SHELL_CSS = `${ACT_CSS}
.bd .ac-page { flex: 1; min-height: 0; overflow: hidden scroll; background: #F3F6F8; } .bd .ac-cols { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1.05fr); gap: 18px; align-items: start; max-width: 1400px; margin: 0 auto; padding: 20px 20px 70px; } .bd .ac-card { background: #fff; border: 1px solid #E1E4ED; border-radius: 16px; }
.bd .ac-f { display: block; width: 100%; height: 44px; padding: 0 12px; border: 1px solid #CDD2E0; border-radius: 10px; background: #fff; color: #14182F; font-size: 16px; font-weight: 500; } .bd .ac-f:focus { outline: 3px solid #DAD8FA; border-color: #4338CA; } .bd textarea.ac-f { height: auto; padding: 10px 12px; resize: none; line-height: 1.45; }
.bd .ac-sec { padding: 18px 22px; border-bottom: 1px solid #E1E4ED; } .bd .ac-sec:last-child { border: 0; } .bd .ac-sec label, .bd .ac-lab { display: block; color: #565D78; font-size: 14px; } .bd .ac-sec label .ac-f, .bd .ac-lab + * { margin-top: 6px; } .bd .ac-two { display: grid; grid-template-columns: minmax(0,1fr) 96px; gap: 12px; }
.bd .ac-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; } .bd .ac-bar h2 { font-size: 21px; } .bd .ac-bar > div { display: flex; flex-wrap: wrap; gap: 8px; } .bd .ac-hint { margin-top: 10px; color: #565D78; font-size: 14px; }
.bd .ac-tabs { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 16px; border-bottom: 1px solid #E1E4ED; } .bd .ac-prev { padding: 18px; border-radius: 0 0 16px 16px; background: #E4E7F0; } .bd .ac-prev > p { color: #565D78; font-size: 14px; text-align: center; }
.bd .ac-paper { position: relative; overflow: hidden; } .bd .ac-paper .cp { transform-origin: 0 0; box-shadow: 0 2px 12px rgba(20,24,47,.16); } .bd.bd.bd .ac-paper, .bd.bd.bd .ac-paper * { font-family: Arial, Helvetica, sans-serif !important; }
.bd .ac-pop { position: relative; } .bd .ac-pop .bd-menu { right: 0; top: 52px; width: 200px; } .bd .ac-seg { flex-wrap: wrap; width: max-content; max-width: 100%; }
/* A box that is as tall as its text, so you can read all of it. */
.bd .ac-grow { display: grid; } .bd .ac-grow::after { content: attr(data-v) ' '; visibility: hidden; white-space: pre-wrap; } .bd .ac-grow::after, .bd .ac-grow textarea.ac-f { grid-area: 1 / 1; box-sizing: border-box; height: auto; min-height: 42px; margin: 0; padding: 8px 10px; border: 1px solid #CDD2E0; font-size: 16px; font-weight: 500; line-height: 1.45; overflow-wrap: anywhere; overflow: hidden; }
.bd .ac-turn { display: grid; animation: ac-turn 1s linear infinite; } @keyframes ac-turn { to { transform: rotate(360deg); } }
@media (max-width: 900px) { .bd .ac-cols { grid-template-columns: minmax(0,1fr); } }
`;
export const Grow: React.FC<{ v: string; label: string; ph: string; max?: number; on: (v: string) => void }> = ({ v, label, ph, max = 300, on }) => <div className="ac-grow" data-v={v}><textarea className="ac-f" rows={1} aria-label={label} placeholder={ph} maxLength={max} {...QUIET} value={v} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} onChange={e => on(e.target.value.replace(/\s*\n\s*/g, ' '))} /></div>;

export interface ViewProps {
  /** 'new' makes one. It is kept from your first change on. */
  id: string; startEdit: boolean; getToken: GetToken; say: (t: string) => void;
  onLeave: () => void; onSignOut: () => void; onMoved: (id: string) => void;
  hold: React.RefObject<(() => Promise<boolean>) | null>;
}
interface Work<T> { name: string; doc: T }
interface Kind<T> { kind: string; one: string; first: string; start: () => T; read: (d: any) => T;
  /** Nothing to show to the class yet: the page opens for editing. */ empty: (d: T) => boolean;
  /** There are answers from last time. */ filled?: (d: T) => boolean }

/** Opens one activity, saves every change, and remembers the steps for Undo. */
export const useKept = <T,>({ id, startEdit, getToken, say, onMoved, hold }: ViewProps, k: Kind<T>) => {
  const [work, setWork] = useState<Work<T> | null>(null), cur = useRef<Work<T> | null>(null), saver = useRef<Saver | null>(null), kind = useRef(k); kind.current = k;
  const [state, setState] = useState<SaveState | ''>(''), [phase, setPhase] = useState<'loading' | 'ready' | 'gone' | 'failed'>('loading'), [turn, setTurn] = useState(0);
  const [edit, setEdit] = useState(startEdit || id === 'new'), [pop, setPop] = useState(false), [busy, setBusy] = useState(''), [filled, setFilled] = useState(false);
  const past = useRef<{ w: Work<T>; at: number; tag: string }[]>([]), next = useRef<Work<T>[]>([]), floor = useRef(0), [undo, setUndo] = useState(0);
  const props = useRef({ say, onMoved, getToken }); props.current = { say, onMoved, getToken };
  const token = useCallback<GetToken>(() => props.current.getToken(), []), alive = useRef(true), here = useRef(id); here.current = id;
  const show = (w: Work<T>) => { cur.current = w; setWork(w); }, full = () => !!kind.current.filled?.(cur.current!.doc);

  const keepWith = (got: Loaded) => {
    const s = new Saver(got, token, {
      onState: v => { if (alive.current) setState(v); },
      onCopy: c => { if (!alive.current || !cur.current) return; show({ ...cur.current, name: c.name }); props.current.onMoved(c.id); props.current.say(`This ${kind.current.one} was also changed on another computer. Your version is now a copy.`); },
      onNewer: () => { if (!alive.current) return; props.current.say('Updated with your latest changes'); setTurn(t => t + 1); },
    });
    s.read = () => ({ name: cur.current!.name, pdf: null, doc: cur.current!.doc as any }); saver.current = s; return s;
  };
  useEffect(() => {
    let off = false; alive.current = true; setPhase('loading');
    (async () => {
      try {
        await null; if (off) return;   // while you develop, React starts everything twice
        past.current = []; next.current = []; floor.current = 0; setUndo(0);
        if (here.current === 'new') { show({ name: kind.current.first, doc: kind.current.start() }); setState(''); setPhase('ready'); return; }
        const got = await loadActivity(token, here.current, kind.current.kind); if (off) return;
        show({ name: got.board.name, doc: kind.current.read(got.board.doc) }); keepWith(got); if (!got.waiting) setState('saved');
        if (kind.current.empty(cur.current!.doc)) setEdit(true); setFilled(full()); setPhase('ready');
      } catch (e: any) { if (off) return; console.error('Activity:', e); setPhase(e?.message === 'gone' ? 'gone' : 'failed'); }
    })();
    hold.current = async () => { const s = saver.current; if (!s) return true; if (s.unsent) { setBusy('Saving…'); await Promise.race([s.send().then(() => s.unsent ? s.send() : undefined), new Promise(r => setTimeout(r, 12000))]); setBusy(''); } return !s.unsent; };
    return () => { off = true; alive.current = false; const s = saver.current; saver.current = null; hold.current = null; void s?.close(); };
    // A new one keeps the same open page when it gets its address, so a new id alone does not load again.
  }, [turn, token, hold]);

  const put = (w: Work<T>) => {
    show(w);
    if (!saver.current) { const b: Board = { id: newId(), name: w.name, pdf: null, doc: w.doc as any, rev: 0 }; keepWith({ board: b, waiting: false, fileSent: true, mine: [] }); props.current.onMoved(b.id); }
    saver.current!.changed();
  };
  /** Typing in one box is one step back. Everything else is a step of its own. */
  const change = (f: (w: Work<T>) => Work<T>, tag = '') => {
    const was = cur.current!, w = f(was); if (w === was) return;
    const p = past.current, last = p[p.length - 1], now = Date.now(); next.current = [];
    if (tag && last?.tag === tag && now - last.at < 1500 && p.length > floor.current) last.at = now; else { p.push({ w: was, at: now, tag }); if (p.length > 200) { p.shift(); floor.current = Math.max(0, floor.current - 1); } }
    setUndo(p.length - floor.current); put(w);
  };
  const doc = (f: (d: T) => T, tag = '') => change(w => { const d = f(w.doc); return d === w.doc ? w : { ...w, doc: d }; }, tag);
  /** A change that the page makes by itself. It is saved, but it is no step for Undo. */
  const quiet = (f: (d: T) => T) => { const w = cur.current!, d = f(w.doc); if (d !== w.doc) put({ ...w, doc: d }); };
  const back = useCallback(() => { if (past.current.length <= floor.current) return; const p = past.current.pop()!; next.current.push(cur.current!); setUndo(past.current.length - floor.current); put(p.w); }, []);
  const again = useCallback(() => { const w = next.current.pop(); if (w) { past.current.push({ w: cur.current!, at: 0, tag: '' }); setUndo(past.current.length - floor.current); put(w); } }, []);
  /** On the TV you can only go back to what the class did, not to your own preparation. And the other way round. */
  const go = (toEdit: boolean) => { if (toEdit) { past.current.length = Math.min(past.current.length, floor.current); floor.current = 0; } else { floor.current = past.current.length; setFilled(full()); } next.current = []; setUndo(past.current.length - floor.current); setPop(false); setEdit(toEdit); };

  const editing = useRef(false); editing.current = edit && phase === 'ready' && !!work;
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const c = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey; if (document.querySelector('.bd-back')) return;   // a window is open: its boxes have their own undo
      if (ctrl && c === 'p' && editing.current) { e.preventDefault(); setPop(!kind.current.empty(cur.current!.doc)); }
      if (ctrl && c === 's') { e.preventDefault(); if (saver.current?.unsent) void saver.current.send(); }
      if (e.key === 'Escape') setPop(false);
      if (ctrl && (c === 'z' || c === 'y')) { e.preventDefault(); if (c === 'y' || e.shiftKey) again(); else back(); }
    };
    addEventListener('keydown', keys); return () => removeEventListener('keydown', keys);
  }, [back, again]);
  return { work, cur, state, phase, edit, pop, setPop, busy, filled, setFilled, undo, redo: next.current.length, change, doc, quiet, back, again, go, alive, token, say, retry: () => setTurn(t => t + 1), title: work?.name.trim() || k.first, k };
};
export type Kept<T> = ReturnType<typeof useKept<T>>;

/** The bar at the top, and what you see when there is nothing to show. */
export const Frame = <T,>({ s, many, sheets, now, onPrint, onLeave, onSignOut, tools, play, bar, full, more, clock = true, children }: { s: Kept<T>; many: string; sheets: [string, string][]; /** The sheet that you are looking at. */ now: string; onPrint: (sheet: string) => void; onLeave: () => void; onSignOut: () => void; tools?: React.ReactNode; play: React.ReactNode; /** Stands in the place of the title in class. */ bar?: React.ReactNode; /** The page uses the whole window. */ full?: boolean; /** Buttons for the menu, in class. "Edit or print" is then only in the menu. */ more?: React.ReactNode; /** False: this page has its own timer now. */ clock?: boolean; children: React.ReactNode }) => {
  const { work, state, edit, pop, setPop, title, k } = s, ready = s.phase === 'ready' && !!work, none = ready && k.empty(work.doc), [menu, setMenu] = useState(false), first = k.first.toLowerCase();
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  const fullScreen = () => { if (document.fullscreenElement) void document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => s.say('Press F11 for full screen')); };
  return <>
    <header className="bd-top">
      <div className="l"><button type="button" className="bd-tb" onClick={onLeave} title={`All ${many.toLowerCase()}`}><BoardIcon name="back" />{(edit || !bar) && <span className="lb">{many}</span>}</button>
        {ready && (edit ? <input className="bd-name" aria-label="Title" placeholder="Title of the worksheet" style={work.name.trim() ? undefined : { borderColor: '#CDD2E0' }} value={work.name} maxLength={80} {...QUIET} spellCheck={false} onChange={e => { const v = e.target.value; s.change(w => ({ ...w, name: v }), 'name'); }} /> : bar ? bar : <h2 style={{ fontSize: 20, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</h2>)}
        {ready && state && (edit || (state !== 'saved' && state !== 'saving')) && <span role="status" title={SAID[state]} className={`bd-saved${state === 'saved' || state === 'saving' ? '' : ' warn'}`}>{SAID[state]}</span>}</div>
      <div className="r" style={{ flex: 'none' }}>
        {ready && edit && <><button type="button" className="bd-tb" disabled={!s.undo} style={s.undo ? undefined : { opacity: .3 }} title="Undo (Ctrl+Z)" aria-label="Undo" onClick={s.back}><BoardIcon name="undo" /></button><button type="button" className="bd-tb" disabled={!s.redo} style={s.redo ? undefined : { opacity: .3 }} title="Redo (Ctrl+Y)" aria-label="Redo" onClick={s.again}><BoardIcon name="redo" /></button>
          <div className="ac-pop"><button type="button" className="bd-btn" disabled={none} aria-expanded={pop} onClick={() => setPop(p => !p)}><ActIcon name="print" />Print</button>
            {pop && <><div style={{ position: 'fixed', inset: 0, zIndex: 29 }} onClick={() => setPop(false)} /><div className="bd-menu">{[...sheets].sort((a, b) => +(b[0] === now) - +(a[0] === now)).map(([v, l]) => <button key={v} type="button" onClick={() => { setPop(false); onPrint(v); }}>{v === now ? <span><b style={{ fontWeight: 600 }}>{l}</b> <small style={{ display: 'block', fontSize: 14, color: '#565D78' }}>on the screen now</small></span> : l}</button>)}</div></>}</div>
          <button type="button" className="bd-btn main" disabled={none} onClick={() => s.go(false)}>Open on the board</button></>}
        {ready && !edit && <>{!s.filled && tools}{!more && <button type="button" className="bd-tb" onClick={() => s.go(true)} title="Edit or print" aria-label="Edit or print"><ActIcon name="edit" /></button>}{clock && <Timer />}<button type="button" className="bd-tb" onClick={fullScreen} title="Full screen (F11)" aria-label="Full screen"><BoardIcon name="full" /></button></>}
        <button type="button" className="bd-tb" onClick={() => setMenu(m => !m)} aria-expanded={menu} title="More" aria-label="More"><BoardIcon name="menu" /></button></div>
    </header>
    {menu && <><div style={{ position: 'absolute', inset: 0, zIndex: 29 }} onClick={() => setMenu(false)} /><div className="bd-menu" onClick={() => setMenu(false)}>
      {ready && !edit && <button type="button" onClick={() => s.go(true)}><ActIcon name="edit" />Edit or print</button>}{ready && !edit && !none && more}<button type="button" onClick={onLeave}><BoardIcon name="list" />Open another one</button><hr /><button type="button" onClick={onSignOut}><BoardIcon name="out" />Sign out</button></div></>}
    {!ready ? <div className="bd-none" style={{ background: '#fff' }}>{s.phase === 'failed' ? <><h2>The {k.one} did not open</h2><p className="bd-grey">Nothing is lost. Check the internet and try again.</p><div><button type="button" className="bd-btn main" onClick={s.retry}>Try again</button><button type="button" className="bd-btn" onClick={onLeave}>{many}</button></div></> : s.phase === 'gone' ? <><h2>This {k.one} was deleted</h2><div><button type="button" className="bd-btn main" onClick={onLeave}>{many}</button></div></> : <p className="bd-grey">Opening {first}…</p>}</div>
      : !edit && !none ? play : full ? children : <div className="ac-page"><div className="ac-cols">{children}</div></div>}
    {s.busy && <div className="bd-toast" role="status">{s.busy}</div>}
  </>;
};

/** The printed pages on the screen. */
export const Preview: React.FC<{ draw: (box: HTMLElement) => number; deps: unknown[]; text: (pages: number) => string }> = ({ draw, deps, text }) => {
  const box = useRef<HTMLDivElement>(null), [pages, setPages] = useState(0), [wide, setWide] = useState(0);
  useLayoutEffect(() => { const b = box.current!, see = () => setWide(b.clientWidth); see(); const o = new ResizeObserver(see); o.observe(b); return () => o.disconnect(); }, []);
  const fit = () => { const z = (box.current?.clientWidth || 0) / PAPER_W; [...(box.current?.children || [])].forEach(e => { const s = (e as HTMLElement).style; s.transform = `scale(${z})`; s.marginBottom = `${PAPER_H * z - PAPER_H + 14}px`; }); };
  // A very long text takes a moment to lay out. Then the pages wait until you stop typing.
  const slow = useRef(0), now = useRef(draw); now.current = draw;
  useLayoutEffect(() => {
    const go = () => { const t = performance.now(); setPages(now.current(box.current!)); fit(); slow.current = performance.now() - t; };
    if (slow.current < 60) { go(); return; } const t = setTimeout(go, 350); return () => clearTimeout(t);
  }, deps);
  useLayoutEffect(fit, [wide, pages]);
  return <div className="ac-prev"><div className="ac-paper" ref={box} /><p>{text(pages)}</p></div>;
};

// ── The AI ──────────────────────────────────────────────────────────────────
/** The fast AI of the site (Groq) first. Null when it gives no answer in time: then the usual way is tried. */
const askFast = async (prompt: string, ms: number): Promise<string | null> => {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), ms);
  try {
    const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ask-groq`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}` }, body: JSON.stringify({ prompt, quick: true }), signal: stop.signal });
    const text = r.ok ? (await r.json())?.text : null; return typeof text === 'string' && text.trim() ? text : null;
  } catch { return null; } finally { clearTimeout(t); }
};
export type Writer = 'gemini' | 'groq';
/** One of the two AIs, with the time and the room of a whole lesson. The functions stop earlier when the request says "quick". */
const askLong = async (who: Writer, prompt: string): Promise<{ text: string | null; full: boolean }> => {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), who === 'gemini' ? 55000 : 24000);
  try {
    const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ask-${who}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}` }, body: JSON.stringify({ prompt, quick: false }), signal: stop.signal });
    const d = await r.json().catch(() => null), text = r.ok && typeof d?.text === 'string' && d.text.trim() ? d.text : null; return { text, full: r.status === 429 || (!text && /quota|rate.?limit|RESOURCE_EXHAUSTED|\b429\b/i.test(String(d?.error || ''))) };
  } catch { return { text: null, full: false }; } finally { clearTimeout(t); }
};
const nothing = (some: boolean, full: boolean): string => some ? 'The AI gave no useful ideas. Try again' : !navigator.onLine ? 'No internet. You can still type everything yourself' : full ? 'The AI is busy. Wait a minute and try again' : 'The AI did not answer. Try again, or type them yourself';
/** A whole lesson: the better writer (Gemini) first, then Groq. Says who wrote it, so that the other one can check it. */
export const askLesson = async <R,>(prompt: string, read: (raw: string) => R | null): Promise<{ r: R; by: Writer } | string> => {
  let some = false, full = false;
  for (const by of ['gemini', 'groq'] as const) { try { const a = await askLong(by, prompt); if (a.full) full = true; if (a.text) { some = true; const r = read(a.text); if (r) return { r, by }; } } catch (e) { console.error('Activity, AI:', e); } }
  return nothing(some, full);
};
/** Asks, reads the answer, and asks the other AI when the first gave nothing useful. A text instead of a result says what went wrong.
 *  other = starts with the other AI (Gemini), so it can check what the first one wrote. */
export const askFor = async <R,>(prompt: string, read: (raw: string) => R | null, { ms = 14000, other = false } = {}): Promise<R | string> => {
  let some = false; const fast = (p: string) => askFast(p, ms);
  for (const ask of other ? [askAI, fast] : [fast, askAI]) { try { const raw = await ask(prompt), r = raw ? read(raw) : null; if (raw) some = true; if (r) return r; } catch (e) { console.error('Activity, AI:', e); } }
  return nothing(some, wasRateLimited());
};
