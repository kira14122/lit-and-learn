// CrosswordView.tsx
// One crossword. Two screens: the words and the printed pages, for you, and the
// puzzle to fill in with the class on the TV.
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { askAI, wasRateLimited } from '../aiGenerator';
import { BIG_CSS, FocusButton, grow, Hint, OneClue, SizeButtons, useSize } from './boardBig';
import { BoardIcon } from './boardUi';
import { Timer } from './boardExtras';
import { loadCrossword, newId, Saver, wordLists } from './boardStore';
import type { Board, GetToken, Loaded, SaveState } from './boardStore';
import { at, cluePrompt, emptyCross, LEVELS, MAX_WORDS, parts, problem, readClues, readCross, readWords, size, squares, withGrid } from './crosswordGrid';
import type { CrossDoc, Placed, XItem } from './crosswordGrid';
import { cells, drawPaper, PAPER_CSS, PAPER_H, PAPER_W, printPaper, SHEETS, side } from './crosswordPaper';
import type { Sheet } from './crosswordPaper';

const P: Record<string, string> = {
  grid: 'M4 4h16v16H4zM4 9.300h16M4 14.700h16M9.300 4v16M14.700 4v16', print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z', again: 'M20 11a8 8 0 0 0-14.500-4L3 9.500M3 4v5.500h5.500M4 13a8 8 0 0 0 14.500 4L21 14.500M21 20v-5.500h-5.500', edit: 'm4 20 1-5L16 4l4 4L9 19zM14 6l4 4',
};
export const CrossIcon: React.FC<{ name: string; size?: number }> = ({ name, size: s = 22 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}><path d={P[name]} /></svg>;

const SAID: Record<SaveState, string> = { saved: 'Saved', saving: 'Saving…', offline: 'No internet. Kept on this computer', waiting: 'Not sent yet. Kept on this computer', danger: 'Not saved yet. Keep this page open' };
const CSS = `${BIG_CSS}
.bd .cw-page { flex: 1; min-height: 0; overflow: hidden scroll; background: #F3F6F8; } .bd .cw-cols { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1.05fr); gap: 18px; align-items: start; max-width: 1400px; margin: 0 auto; padding: 20px 20px 70px; }
.bd .cw-card { background: #fff; border: 1px solid #E1E4ED; border-radius: 16px; } .bd .cw-f { width: 100%; height: 44px; padding: 0 12px; border: 1px solid #CDD2E0; border-radius: 10px; background: #fff; color: #14182F; font-size: 16px; font-weight: 500; } .bd .cw-f:focus { outline: 3px solid #DAD8FA; border-color: #4338CA; }
.bd .cw-set { display: grid; grid-template-columns: minmax(0,1fr) 96px; gap: 12px; padding: 18px 22px; border-bottom: 1px solid #E1E4ED; } .bd .cw-set label { font-size: 14px; color: #565D78; } .bd .cw-set .cw-f { margin-top: 5px; }
.bd .cw-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 14px 22px 10px; } .bd .cw-bar h2 { font-size: 21px; }
.bd .cw-rows { padding: 0 22px; } .bd .cw-r { display: grid; grid-template-columns: 160px minmax(0,1fr) 40px 40px; gap: 4px 8px; padding: 7px 0; border-top: 1px solid #EEF0F5; } .bd .cw-r .cw-f { height: 42px; padding: 0 10px; } .bd .cw-r .w { font-weight: 700; } .bd .cw-r .bd-sq { width: 40px; height: 42px; } .bd .cw-turn { display: grid; animation: cw-turn 1s linear infinite; } @keyframes cw-turn { to { transform: rotate(360deg); } }
/* The box of a clue is as tall as its text, so you can read all of it. */
.bd .cw-grow { display: grid; } .bd .cw-grow::after { content: attr(data-v) ' '; visibility: hidden; white-space: pre-wrap; } .bd .cw-grow::after, .bd .cw-r .cw-grow textarea.cw-f { grid-area: 1 / 1; box-sizing: border-box; height: auto; min-height: 42px; margin: 0; padding: 8px 10px; border: 1px solid #CDD2E0; font-size: 16px; font-weight: 500; line-height: 1.45; overflow-wrap: anywhere; overflow: hidden; }
.bd .cw-r p { grid-column: 2 / 5; color: #8A5300; font-size: 14px; }
.bd textarea.cw-f { display: block; resize: none; height: auto; padding: 10px 12px; line-height: 1.4; } .bd .cw-add { padding: 14px 22px 20px; } .bd .cw-add .bd-btn { margin-top: 12px; } .bd .cw-add label { display: block; margin-bottom: 8px; color: #565D78; }
.bd .cw-tabs { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 16px; border-bottom: 1px solid #E1E4ED; } .bd .cw-prev { padding: 18px; border-radius: 0 0 16px 16px; background: #E4E7F0; } .bd .cw-prev > p { color: #565D78; font-size: 14px; text-align: center; }
.bd .cw-paper { position: relative; } .bd .cw-paper .cp { transform-origin: 0 0; box-shadow: 0 2px 12px rgba(20,24,47,.16); } .bd.bd.bd .cw-paper, .bd.bd.bd .cw-paper * { font-family: Arial, Helvetica, sans-serif !important; }
.bd .cw-pop { position: relative; } .bd .cw-pop .bd-menu { right: 0; top: 52px; width: 200px; }
@media (max-width: 900px) { .bd .cw-cols { grid-template-columns: minmax(0,1fr); } } @media (max-width: 1180px) { .bd .cw-r { grid-template-columns: 128px minmax(0,1fr) 36px 36px; } .bd .cw-r .bd-sq { width: 36px; } } @media (max-width: 520px) { .bd .cw-r { grid-template-columns: 100px minmax(0,1fr) 32px 32px; } .bd .cw-r .bd-sq { width: 32px; } }
.bd .cw-play { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0,1.15fr) minmax(0,1fr); background: #fff; } .bd .cw-g { display: grid; place-items: safe center; overflow: auto; padding: 18px; background: #E4E7F0; } .bd .cw-g > div { position: relative; }
.bd .cw-g button { position: absolute; display: flex; align-items: center; justify-content: center; padding: 0; border: 1.5px solid #14182F; border-radius: 0; background: #fff; color: #1D4ED8; font-weight: 700; line-height: 1; } .bd .cw-g button.w { background: #E8E7FB; } .bd .cw-g button.on { background: #FFE45C; } .bd .cw-g button.bad { color: #B42318; text-decoration: line-through; } .bd .cw-g button.bad:not(.on) { background: #FFDAD6; } .bd .cw-g button:focus-visible { outline: none; } .bd .cw-g u { position: absolute; left: 3px; top: 2px; color: #14182F; font-weight: 700; line-height: 1; text-decoration: none; }
.bd .cw-c { flex: 1; min-height: 0; overflow: auto; padding: 16px 24px 30px; } .bd .cw-c h2 { margin: 0 0 6px; font-size: 22px; } .bd .cw-c section + section { margin-top: 18px; } .bd .cw-c button { display: flex; gap: 12px; width: 100%; padding: 7px 10px; border: 0; border-radius: 9px; background: none; font-size: calc(clamp(18px, 1.45vw, 28px) * var(--z, 1) * var(--f, 1)); line-height: 1.35; text-align: left; overflow-wrap: anywhere; } .bd .cw-c button:hover { background: #F6F7FB; } .bd .cw-c button.on { background: #E8E7FB; } .bd .cw-c button.ok:not(.on) { background: #C4F5D3; } .bd .cw-c button.ok span { color: #00521F; } .bd .cw-c b { flex: none; min-width: 1.5em; font-weight: 700; }
.bd .cw-s { display: flex; flex-direction: column; min-height: 0; border-left: 1px solid #E1E4ED; } .bd .cw-a { display: flex; flex-wrap: wrap; gap: 8px; padding: 14px 24px; border-bottom: 1px solid #E1E4ED; }
/* One thing alone: g = the grid, with the word that the class is doing, s = the definitions. */
.bd .cw-play.s { grid-template-columns: minmax(0,1fr); } .bd .cw-play.g { grid-template-columns: minmax(0,1.15fr) minmax(0,1fr); } .bd .cw-play.wide.g { grid-template-columns: minmax(0,1.6fr) minmax(0,1fr); } .bd .cw-play.g .cw-c, .bd .cw-play.s .cw-g { display: none; }
.bd .cw-play.s .cw-s { border: 0; } .bd .cw-play.s .cw-c { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 24em), 1fr)); gap: 0 2em; align-content: start; } .bd .cw-play.s .cw-c section { margin: 0; } .bd .cw-play.s .cw-c h2 { font-size: calc(22px * var(--f, 1)); } .bd .cw-c em { margin-left: .5em; font-style: normal; font-weight: 700; }
.bd .cw-play.pick .cw-g, .bd .cw-play.pick .cw-s { cursor: zoom-in; } .bd .cw-play.pick .cw-g > *, .bd .cw-play.pick .cw-s > * { pointer-events: none; } .bd .cw-play.pick .cw-g:hover, .bd .cw-play.pick .cw-s:hover { outline: 5px solid #4338CA; outline-offset: -5px; background: #F1F0FD; }
@media (max-width: 760px) { .bd .cw-play { grid-template-columns: minmax(0,1fr); overflow: auto; } }
`;
// The browser must not put red lines, or its own ideas, into the words.
const QUIET = { spellCheck: false, autoComplete: 'off', writingsuggestions: 'false', 'data-gramm': 'false', autoCorrect: 'off', autoCapitalize: 'off' } as Record<string, any>;
const FIRST = 'Crossword';
/** Asks the fast AI of the site (Groq) first. Null when it gives no answer in time: then the usual way is tried. */
const askFast = async (prompt: string): Promise<string | null> => {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 12000), key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  try {
    const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ask-groq`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify({ prompt, quick: true }), signal: stop.signal });
    const text = r.ok ? (await r.json())?.text : null; return typeof text === 'string' && text.trim() ? text : null;
  } catch { return null; } finally { clearTimeout(t); }
};
interface Work { name: string; doc: CrossDoc }
interface Props {
  /** 'new' makes one. It is kept from your first change on. */
  id: string; startEdit: boolean; getToken: GetToken; say: (t: string) => void;
  onLeave: () => void; onSignOut: () => void; onMoved: (id: string) => void;
  hold: React.RefObject<(() => Promise<boolean>) | null>;
}

export const CrosswordView: React.FC<Props> = ({ id, startEdit, getToken, say, onLeave, onSignOut, onMoved, hold }) => {
  const [work, setWork] = useState<Work | null>(null), cur = useRef<Work | null>(null), saver = useRef<Saver | null>(null);
  const [state, setState] = useState<SaveState | ''>(''), [phase, setPhase] = useState<'loading' | 'ready' | 'gone' | 'failed'>('loading'), [turn, setTurn] = useState(0);
  const [edit, setEdit] = useState(startEdit || id === 'new'), [menu, setMenu] = useState(false), [pop, setPop] = useState(false), [busy, setBusy] = useState(''), [sheet, setSheet] = useState<Sheet>('a');
  /** The grid or the definitions alone on the screen. */
  const [big, setBig] = useState<Big>(''), text = useSize('ll_cross_zoom');
  const past = useRef<{ w: Work; at: number; tag: string }[]>([]), next = useRef<Work[]>([]), floor = useRef(0), [undo, setUndo] = useState(0);
  // The grid has letters from last time. They could be answers, so the page asks before it shows them.
  const [filled, setFilled] = useState(false), letters = () => Object.keys(cur.current!.doc.ent).length > 0;
  const props = useRef({ say, onMoved, getToken }); props.current = { say, onMoved, getToken };
  const token = useCallback<GetToken>(() => props.current.getToken(), []), alive = useRef(true), here = useRef(id); here.current = id;
  const show = (w: Work) => { cur.current = w; setWork(w); };

  const keepWith = (got: Loaded) => {
    const s = new Saver(got, token, {
      onState: v => { if (alive.current) setState(v); },
      onCopy: c => { if (!alive.current || !cur.current) return; show({ ...cur.current, name: c.name }); props.current.onMoved(c.id); props.current.say('This crossword was also changed on another computer. Your version is now a copy.'); },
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
        if (here.current === 'new') { show({ name: FIRST, doc: emptyCross('B1') }); setState(''); setPhase('ready'); return; }
        const got = await loadCrossword(token, here.current); if (off) return;
        show({ name: got.board.name, doc: readCross(got.board.doc) }); keepWith(got); if (!got.waiting) setState('saved');
        if (!cur.current!.doc.lay.length) setEdit(true); setFilled(letters());
        setPhase('ready');
      } catch (e: any) { if (off) return; console.error('Crossword:', e); setPhase(e?.message === 'gone' ? 'gone' : 'failed'); }
    })();
    hold.current = async () => { const s = saver.current; if (!s) return true; if (s.unsent) { setBusy('Saving…'); await Promise.race([s.send().then(() => s.unsent ? s.send() : undefined), new Promise(r => setTimeout(r, 12000))]); setBusy(''); } return !s.unsent; };
    return () => { off = true; alive.current = false; const s = saver.current; saver.current = null; hold.current = null; void s?.close(); };
    // A new crossword keeps the same open page when it gets its address, so a new id alone does not load again.
  }, [turn, token, hold]);

  // ── Changes ──
  const put = (w: Work) => {
    show(w);
    if (!saver.current) { const b: Board = { id: newId(), name: w.name, pdf: null, doc: w.doc as any, rev: 0 }; keepWith({ board: b, waiting: false, fileSent: true, mine: [] }); props.current.onMoved(b.id); }
    saver.current!.changed();
  };
  /** Typing in one box is one step back. Everything else is a step of its own. */
  const change = (f: (w: Work) => Work, tag = '') => {
    const was = cur.current!, w = f(was); if (w === was) return;
    const p = past.current, last = p[p.length - 1], now = Date.now(); next.current = [];
    if (tag && last?.tag === tag && now - last.at < 1500 && p.length > floor.current) last.at = now; else { p.push({ w: was, at: now, tag }); if (p.length > 200) { p.shift(); floor.current = Math.max(0, floor.current - 1); } }
    setUndo(p.length - floor.current); put(w);
  };
  const doc = (f: (d: CrossDoc) => CrossDoc, tag = '') => change(w => { const d = f(w.doc); return d === w.doc ? w : { ...w, doc: d }; }, tag);
  const back = useCallback(() => { if (past.current.length <= floor.current) return; const p = past.current.pop()!; next.current.push(cur.current!); setUndo(past.current.length - floor.current); put(p.w); }, []);
  const again = useCallback(() => { const w = next.current.pop(); if (w) { past.current.push({ w: cur.current!, at: 0, tag: '' }); setUndo(past.current.length - floor.current); put(w); } }, []);
  /** On the TV you can only go back to what the class did, not to your own preparation. And the other way round. */
  const go = (toEdit: boolean) => { if (toEdit) { past.current.length = Math.min(past.current.length, floor.current); floor.current = 0; } else { floor.current = past.current.length; setFilled(letters()); } next.current = []; setUndo(past.current.length - floor.current); setPop(false); setMenu(false); setBig(''); setEdit(toEdit); };

  const add = (list: XItem[], from?: { name: string; level: string }) => {
    if (!list.length) return false; let twice = 0, over = 0, same = 0;
    change(w => {
      const items = [...w.doc.items]; let fresh = 0;
      for (const it of list) {
        const s = squares(it.w), old = s ? items.findIndex(x => squares(x.w) === s) : -1;
        // The word is there already. Your definition still finds its place when the word has none.
        if (old >= 0) { if (it.c && !items[old].c.trim()) { items[old] = { ...items[old], c: it.c }; same++; } else twice++; continue; }
        if (items.length >= MAX_WORDS) { over++; continue; }
        items.push(it); fresh++;
      }
      if (!fresh && !same) return w;
      const d = { ...w.doc, items, ...(from && !w.doc.items.length && LEVELS.includes(from.level) ? { level: from.level } : {}) };
      return { name: from && w.name.trim() === FIRST && from.name ? from.name : w.name, doc: fresh ? withGrid(d) : d };
    });
    if (over) say(`A crossword takes up to ${MAX_WORDS} words. ${over} ${over === 1 ? 'word was' : 'words were'} left out`); else if (twice) say(twice === 1 ? 'One word was already on the list' : `${twice} words were already on the list`);
    return true;
  };

  const editing = useRef(false); editing.current = edit && phase === 'ready' && !!work;

  // ── Clues from the AI ──
  const [asking, setAsking] = useState(''), askNo = useRef(0);
  const clues = async (only?: number) => {
    if (asking) return; const d = cur.current!.doc, one = only !== undefined;
    if (one) {
      const it = d.items[only]; if (!it.w.trim()) return;
      if (it.alt?.length) { doc(x => ({ ...x, items: x.items.map((y, i) => i === only && y.alt?.length ? { ...y, c: y.alt[0], alt: y.alt.slice(1) } : y) })); return; }
    }
    const list = one ? [only] : d.items.map((_, i) => i).filter(i => !d.items[i].c.trim() && d.lay.some(p => p.i === i));
    if (!list.length) { say(d.items.length ? 'Every word in the grid already has a clue' : 'Add some words first'); return; }
    const words = list.map(i => d.items[i].w), used = d.items.map(i => i.c).filter(Boolean), no = ++askNo.current;
    setAsking(one ? words[0] : '*'); let raw: string | null = null, got: string[][] = [];
    const prompt = cluePrompt(d, cur.current!.name, list, one ? [d.items[only].c].filter(Boolean) : []);
    for (const ask of [askFast, askAI]) {
      try { raw = await ask(prompt) || raw; } catch (e) { console.error('Crossword, clues:', e); }
      got = raw ? readClues(raw, words, used) : [];
      if (!alive.current || no !== askNo.current || got.some(g => g.length)) break;
    }
    if (!alive.current || no !== askNo.current) return; setAsking('');
    let n = 0;
    if (!raw) { say(!navigator.onLine ? 'No internet. You can still type the clues yourself' : wasRateLimited() ? 'The AI is busy. Wait a minute and try again' : 'The AI did not answer. Try again, or type the clues yourself'); return; }
    // You can go on working while the AI writes. A clue goes to its word, and never over a clue you typed in the meantime.
    const before = one ? d.items[only].c : '';
    doc(x => { const items = x.items.map(it => { const k = words.indexOf(it.w); if (k < 0 || !got[k]?.length || it.c !== before) return it; n++; return { ...it, c: got[k][0], alt: got[k].slice(1) }; }); return n ? { ...x, items } : x; });
    if (one) { if (!got[0]?.length) say('The AI has no other clue for this word. Type one yourself'); return; }
    const left = cur.current!.doc.items.filter((it, i) => !it.c.trim() && cur.current!.doc.lay.some(p => p.i === i)).length;
    say(!n ? 'The AI wrote no good clues. Try again' : left ? `${n} ${n === 1 ? 'clue' : 'clues'} written. ${left} still missing: click the button again` : 'Clues written. Read them once before you print');
  };

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && k === 'p' && editing.current) { e.preventDefault(); setPop(cur.current!.doc.lay.length > 0); }
      if (ctrl && k === 's') { e.preventDefault(); if (saver.current?.unsent) void saver.current.send(); }
      if (e.key === 'Escape') { setMenu(false); setPop(false); setBig(''); }
      if (ctrl && (k === 'z' || k === 'y') && !(e.target as HTMLElement).dataset?.own) { e.preventDefault(); if (k === 'y' || e.shiftKey) again(); else back(); }
    };
    addEventListener('keydown', keys); return () => removeEventListener('keydown', keys);
  }, [back, again]);

  const fullScreen = () => { if (document.fullscreenElement) void document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => say('Press F11 for full screen')); };
  const d = work?.doc, ready = phase === 'ready' && !!work && !!d, title = work?.name.trim() || FIRST;
  const print = (s: Sheet) => { setPop(false); const w = cur.current!, no = w.doc.lay.filter(p => !w.doc.items[p.i].c.trim()).length; if (s !== 'key' && no) say(no === 1 ? 'One word has no clue yet' : `${no} words have no clue yet`); void printPaper(w.doc, title, s).catch(e => { console.error('Print:', e); say('The print window did not open. Try again'); }); };

  return <><style>{CSS + PAPER_CSS}</style>
    <header className="bd-top">
      <div className="l"><button type="button" className="bd-tb" onClick={onLeave} title="All crosswords"><BoardIcon name="back" /><span className="lb">Crosswords</span></button>
        {ready && (edit ? <input className="bd-name" aria-label="Title of the crossword" placeholder="Title of the worksheet" style={work.name.trim() ? undefined : { borderColor: '#CDD2E0' }} value={work.name} maxLength={80} {...QUIET} onChange={e => { const v = e.target.value; change(w => ({ ...w, name: v }), 'name'); }} /> : <h2 style={{ fontSize: 20, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</h2>)}
        {ready && state && (edit || (state !== 'saved' && state !== 'saving')) && <span role="status" title={SAID[state]} className={`bd-saved${state === 'saved' || state === 'saving' ? '' : ' warn'}`}>{SAID[state]}</span>}</div>
      <div className="r" style={{ flex: 'none' }}>
        {ready && edit && <><button type="button" className="bd-tb" disabled={!undo} style={undo ? undefined : { opacity: .3 }} title="Undo (Ctrl+Z)" aria-label="Undo" onClick={back}><BoardIcon name="undo" /></button><button type="button" className="bd-tb" disabled={!next.current.length} style={next.current.length ? undefined : { opacity: .3 }} title="Redo (Ctrl+Y)" aria-label="Redo" onClick={again}><BoardIcon name="redo" /></button>
          <div className="cw-pop"><button type="button" className="bd-btn" disabled={!d.lay.length} aria-expanded={pop} onClick={() => setPop(p => !p)}><CrossIcon name="print" />Print</button>
            {pop && <><div style={{ position: 'fixed', inset: 0, zIndex: 29 }} onClick={() => setPop(false)} /><div className="bd-menu">{[...SHEETS].sort((a, b) => +(b[0] === sheet) - +(a[0] === sheet)).map(([s, l]) => <button key={s} type="button" onClick={() => print(s)}>{s === sheet ? <span><b style={{ fontWeight: 600 }}>{l}</b> <small style={{ display: 'block', fontSize: 14, color: '#565D78' }}>on the screen now</small></span> : l}</button>)}</div></>}</div>
          <button type="button" className="bd-btn main" disabled={!d.lay.length} onClick={() => go(false)}>Open on the board</button></>}
        {ready && !edit && <><button type="button" className="bd-tb" onClick={() => go(true)} title="Edit or print" aria-label="Edit or print"><CrossIcon name="edit" /></button>{!filled && d.lay.length > 0 && <><FocusButton on={!!big} onClick={() => setBig(b => b ? '' : 'pick')} /><SizeButtons s={text} /></>}<Timer /><button type="button" className="bd-tb" onClick={fullScreen} title="Full screen (F11)" aria-label="Full screen"><BoardIcon name="full" /></button></>}
        <button type="button" className="bd-tb" onClick={() => setMenu(m => !m)} aria-expanded={menu} title="More" aria-label="More"><BoardIcon name="menu" /></button></div>
    </header>
    {menu && <><div style={{ position: 'absolute', inset: 0, zIndex: 29 }} onClick={() => setMenu(false)} /><div className="bd-menu" onClick={() => setMenu(false)}>
      {ready && !edit && <button type="button" onClick={() => go(true)}><CrossIcon name="edit" />Edit or print</button>}<button type="button" onClick={onLeave}><CrossIcon name="grid" />Open another crossword</button><hr /><button type="button" onClick={onSignOut}><BoardIcon name="out" />Sign out</button></div></>}
    {!ready ? <div className="bd-none" style={{ background: '#fff' }}>{phase === 'failed' ? <><h2>The crossword did not open</h2><p className="bd-grey">Nothing is lost. Check the internet and try again.</p><div><button type="button" className="bd-btn main" onClick={() => setTurn(t => t + 1)}>Try again</button><button type="button" className="bd-btn" onClick={onLeave}>All crosswords</button></div></> : phase === 'gone' ? <><h2>This crossword was deleted</h2><div><button type="button" className="bd-btn main" onClick={onLeave}>All crosswords</button></div></> : <p className="bd-grey">Opening the crossword…</p>}</div>
      : !edit && d.lay.length ? filled ? <div className="bd-none" style={{ background: '#fff' }}><h2>This crossword already has some letters in it</h2><div><button type="button" className="bd-btn main" onClick={() => setFilled(false)}>Continue</button><button type="button" className="bd-btn" onClick={() => { doc(x => ({ ...x, ent: {} })); setFilled(false); }}>Start again</button></div></div> : <Play d={d} doc={doc} say={say} big={big} setBig={setBig} zoom={text.zoom} />
      : <div className="cw-page"><div className="cw-cols">
        <Words d={d} doc={doc} add={add} clues={clues} asking={asking} token={token} />
        <section className="cw-card" aria-label="Printed pages"><div className="cw-tabs"><div className="bd-views" role="group" aria-label="Page">{SHEETS.map(([s, l]) => <button key={s} type="button" aria-pressed={s === sheet} onClick={() => setSheet(s)}>{l}</button>)}</div><button type="button" className="bd-btn" disabled={d.items.length < 2} onClick={() => doc(withGrid)}>New layout</button></div>
          <Paper d={d} title={title} sheet={sheet} /></section></div></div>}
    {busy && <div className="bd-toast" role="status">{busy}</div>}
  </>;
};

// ── The words and their clues ───────────────────────────────────────────────
type Change = (f: (d: CrossDoc) => CrossDoc, tag?: string) => void;
const Words: React.FC<{ d: CrossDoc; doc: Change; add: (l: XItem[], from?: { name: string; level: string }) => boolean; clues: (i?: number) => Promise<void>; asking: string; token: GetToken }> = ({ d, doc, add, clues, asking, token }) => {
  const [text, setText] = useState(''), [lists, setLists] = useState<Awaited<ReturnType<typeof wordLists>> | null>(null), [lost, setLost] = useState(false), empty = !d.items.length;
  useEffect(() => { let off = false; wordLists(token).then(l => { if (!off) setLists(l); }, e => { console.error('Word lists:', e); if (!off) { setLists([]); setLost(true); } }); return () => { off = true; }; }, [token]);
  const take = () => { if (add(readWords(text))) setText(''); };
  const word = (i: number, v: string) => doc(x => { const w = v.replace(/\s+/g, ' ').trim(), it = x.items[i]; if (!it || w === it.w) return x; const items = x.items.map((y, n) => n === i ? { w, c: y.c } : y); return squares(w) === squares(it.w) ? { ...x, items } : withGrid({ ...x, items }); });
  return <section className="cw-card" aria-label="Words">
    <div className="cw-set"><label>Words from a board<select className="cw-f" value="" disabled={!lists?.length} onChange={e => { const l = lists?.find(x => x.id === e.target.value); if (l) add(l.words.list.map(w => ({ w: w.slice(0, 60), c: '' })), { name: l.name, level: l.words.level }); }}><option value="">{!lists ? 'Loading…' : lists.length ? 'Choose a word list' : lost ? 'Did not load' : 'No word lists yet'}</option>{lists?.map(l => <option key={l.id} value={l.id}>{`${l.name || 'No name'} (${l.words.list.length} ${l.words.list.length === 1 ? 'word' : 'words'})`}</option>)}</select></label>
      <label>Level<select className="cw-f" value={d.level} onChange={e => { const level = e.target.value; doc(x => ({ ...x, level })); }}>{LEVELS.map(l => <option key={l}>{l}</option>)}</select></label></div>
    {!empty && <><div className="cw-bar"><h2>{d.lay.length} {d.lay.length === 1 ? 'word' : 'words'} in the grid</h2><button type="button" className="bd-btn" disabled={!!asking} onClick={() => void clues()}>{asking === '*' ? 'Writing the clues…' : 'Write clues with AI'}</button></div>
      <div className="cw-rows">{d.items.map((it, i) => { const p = problem(d, i); return <div className="cw-r" key={i}>
        <Word v={it.w} n={i + 1} on={v => word(i, v)} />
        <div className="cw-grow" data-v={it.c}><textarea className="cw-f" rows={1} aria-label={`Clue for ${it.w}`} placeholder={asking && (asking === it.w || (asking === '*' && d.lay.some(q => q.i === i))) ? 'Writing…' : 'No clue yet'} maxLength={200} {...QUIET} spellCheck value={it.c} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); const all = [...document.querySelectorAll<HTMLElement>('.cw-grow textarea')]; all[all.indexOf(e.currentTarget) + 1]?.focus(); } }} onChange={e => { const c = e.target.value.replace(/\s*\n\s*/g, ' '); doc(x => ({ ...x, items: x.items.map((y, n) => n === i ? { ...y, c } : y) }), `c${i}`); }} /></div>
        <button type="button" className="bd-sq" disabled={!!asking} style={asking ? { opacity: asking === it.w ? 1 : .35 } : undefined} title={it.c.trim() ? 'New clue from the AI' : 'Clue from the AI'} aria-label={`New clue for ${it.w}`} onClick={() => void clues(i)}><span className={asking === it.w ? 'cw-turn' : ''} style={{ display: 'grid' }}><CrossIcon name="again" size={19} /></span></button>
        <button type="button" className="bd-sq" title="Remove" aria-label={`Remove ${it.w}`} onClick={() => doc(x => withGrid({ ...x, items: x.items.filter((_, n) => n !== i) }))}><BoardIcon name="close" size={19} /></button>
        {p && <p>{p}</p>}</div>; })}</div></>}
    <form className="cw-add" onSubmit={e => { e.preventDefault(); take(); }}>
      {empty && <label htmlFor="cw-new">Type or paste your words, one on each line. A definition is optional.</label>}
      <textarea id="cw-new" className="cw-f" data-own="1" rows={empty ? 9 : text.includes('\n') ? 6 : 1} aria-label={empty ? undefined : 'Add a word'} {...QUIET} value={text} placeholder={empty ? 'apple : a round fruit, often red or green\ncheck-in : where you show your ticket at the airport\nneighbour' : 'Add a word, or paste more'} onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && (!empty && !text.includes('\n') || e.ctrlKey || e.metaKey)) { e.preventDefault(); take(); } }} />
      {(empty || text.includes('\n')) && <button type="submit" className="bd-btn main" disabled={!text.trim()}>{empty ? 'Make the crossword' : 'Add these words'}</button>}</form></section>;
};
/** A word is only changed when you leave the box, so the grid does not jump while you type. */
const Word: React.FC<{ v: string; n: number; on: (v: string) => void }> = ({ v, n, on }) => {
  const [t, setT] = useState(v); useEffect(() => setT(v), [v]);
  return <input className="cw-f w" aria-label={`Word ${n}`} maxLength={60} {...QUIET} data-own={t !== v ? '1' : undefined} value={t} onChange={e => setT(e.target.value)} onBlur={() => { if (t.trim()) on(t); else setT(v); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setT(v); } }} />;
};

// ── The printed pages on the screen ─────────────────────────────────────────
const Paper: React.FC<{ d: CrossDoc; title: string; sheet: Sheet }> = ({ d, title, sheet }) => {
  const box = useRef<HTMLDivElement>(null), [pages, setPages] = useState(0), [wide, setWide] = useState(0);
  useLayoutEffect(() => { const b = box.current!, see = () => setWide(b.clientWidth); see(); const o = new ResizeObserver(see); o.observe(b); return () => o.disconnect(); }, []);
  useLayoutEffect(() => { setPages(drawPaper(box.current!, d, title, sheet)); }, [d.items, d.lay, d.bank, d.firsts, title, sheet]);
  useLayoutEffect(() => { const z = wide / PAPER_W; [...box.current!.children].forEach(e => { const s = (e as HTMLElement).style; s.transform = `scale(${z})`; s.marginBottom = `${PAPER_H * z - PAPER_H + 14}px`; }); });
  return <div className="cw-prev"><div className="cw-paper" ref={box} style={{ overflow: 'hidden' }} /><p>{!pages ? 'Your crossword appears here.' : pages === 1 ? 'Fits on one side of US Letter' : pages === 2 ? 'One sheet of US Letter, printed on both sides' : 'Three pages. Shorter clues fit on one sheet.'}</p></div>;
};

// ── With the class, on the TV ───────────────────────────────────────────────
type Big = '' | 'pick' | 'g' | 's';
const Play: React.FC<{ d: CrossDoc; doc: Change; say: (t: string) => void; big: Big; setBig: (b: Big) => void; zoom: number }> = ({ d, doc, say, big, setBig, zoom }) => {
  const across = side(d, false), down = side(d, true), all = [...across, ...down].map(x => x.p), map = cells(d), [H, W] = size(d.items, d.lay);
  const [sel, setSel] = useState({ i: all[0].i, pos: 0 }), [bad, setBad] = useState<Set<string>>(new Set()), [room, setRoom] = useState([0, 0]), box = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null);
  const p = all.find(x => x.i === sel.i) || all[0], word = (x: Placed) => squares(d.items[x.i].w), n = word(p).length, pos = Math.min(sel.pos, n - 1), spot = at(p, pos);
  useLayoutEffect(() => { const b = box.current!, see = () => setRoom([b.offsetWidth, b.offsetHeight]);   // with the scroll bars: a scroll bar must not change the squares
    see(); const o = new ResizeObserver(see); o.observe(b); if (list.current) o.observe(list.current); return () => o.disconnect(); }, []);
  // Alone on the screen, the definitions get the biggest letters that fit.
  useLayoutEffect(() => { const e = list.current; if (!e) return; if (big === 's') grow(e, 3, 1.2); else e.style.removeProperty('--f'); }, [big, d.items, d.ent, room]);
  useEffect(() => { list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }, [p.i, big, zoom]);
  useEffect(() => { if (big === 'g') box.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [spot, big, zoom]);
  const s = Math.max(26, Math.min(big === 'g' ? 130 : 78, Math.floor((room[0] - 40) / W), Math.floor((room[1] - 40) / H))) * (big === 'g' ? zoom : 1), right = (x: Placed) => [...word(x)].every((c, k) => d.ent[at(x, k)] === c);
  const write = (keys: string[], f: (k: string, n: number) => string) => { setBad(b => { const c = new Set(b); keys.forEach(k => c.delete(k)); return c; }); doc(x => { const ent = { ...x.ent }; keys.forEach((k, i) => { const v = f(k, i); if (v) ent[k] = v; else delete ent[k]; }); return { ...x, ent }; }, keys.length === 1 ? 'ent' : ''); };
  const move = (k: number) => setSel({ i: p.i, pos: Math.max(0, Math.min(n - 1, k)) });
  const start = (x: Placed) => { const k = [...word(x)].findIndex((_, q) => !d.ent[at(x, q)]); setSel({ i: x.i, pos: Math.max(0, k) }); };
  /** Goes to a square. A second click on a crossing changes the direction. */
  const pick = (k: string, dir?: boolean) => {
    const m = d.lay.filter(x => [...word(x)].some((_, q) => at(x, q) === k)); if (!m.length) return;
    const to = dir !== undefined ? m.find(x => x.down === dir) || m[0] : k === spot && m.length > 1 ? m.find(x => x.i !== p.i)! : m.find(x => x.i === p.i) || m[0];
    setSel({ i: to.i, pos: [...word(to)].findIndex((_, q) => at(to, q) === k) });
  };
  const letter = () => { write([spot], () => word(p)[pos]); move(pos + 1); };
  const whole = () => write([...word(p)].map((_, k) => at(p, k)), (_, k) => word(p)[k]);
  const check = () => { const b = new Set<string>(); map.forEach((c, k) => { if (d.ent[k] && d.ent[k] !== c.ch) b.add(k); }); setBad(b); say(b.size ? `${b.size} ${b.size === 1 ? 'letter is' : 'letters are'} wrong` : all.every(right) ? 'All correct' : Object.keys(d.ent).length ? 'No mistakes so far' : 'The grid is still empty'); };
  const clear = () => { setBad(new Set()); doc(x => Object.keys(x.ent).length ? { ...x, ent: {} } : x); setSel({ i: all[0].i, pos: 0 }); };
  const key = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.bd-menu, .bd-back, .bd-tpop')) return;
    // The last button you clicked at the top never answers to the space bar or Enter while the class is typing.
    if (/^( |Enter|Tab|Backspace|Delete|Arrow.*|.)$/.test(e.key)) (document.activeElement as HTMLElement | null)?.blur?.();
    if (e.key === ' ') { e.preventDefault(); return; }
    const c = e.key.length === 1 ? squares(e.key) : '', [r, q] = spot.split(',').map(Number);
    if (c.length === 1) { e.preventDefault(); if (!e.repeat) write([spot], () => c), move(pos + 1); }
    else if (e.key === 'Backspace') { e.preventDefault(); const k = d.ent[spot] ? pos : Math.max(0, pos - 1); if (d.ent[at(p, k)]) write([at(p, k)], () => ''); move(k); }
    else if (e.key === 'Delete') { if (d.ent[spot]) write([spot], () => ''); }
    else if (/^Arrow/.test(e.key)) { e.preventDefault(); const v = /Up|Down/.test(e.key), by = /Right|Down/.test(e.key) ? 1 : -1, to = v ? `${r + by},${q}` : `${r},${q + by}`; if (map.has(to)) pick(to, v); }
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); start(all[(all.findIndex(x => x.i === p.i) + (e.shiftKey ? all.length - 1 : 1)) % all.length]); }
  };
  const keyRef = useRef(key); keyRef.current = key;
  useEffect(() => { const k = (e: KeyboardEvent) => keyRef.current(e); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const inWord = new Set([...word(p)].map((_, k) => at(p, k)));
  // Clicks never put the keyboard on a button, so Enter always goes to the next word.
  const clue = (x: Placed) => <>{d.items[x.i].c.trim() || 'No clue yet'}{parts(d.items[x.i].w)}</>, me = [...across, ...down].find(x => x.p === p)!;
  const choose = (e: React.MouseEvent) => { if (big !== 'pick') return; e.stopPropagation(); e.preventDefault(); const t = e.target as HTMLElement; if (t.closest('.cw-g')) setBig('g'); else if (t.closest('.cw-s')) setBig('s'); };
  return <div className={`cw-play ${big}${W > H * 1.25 ? ' wide' : ''}`} style={{ '--z': zoom } as React.CSSProperties} onClickCapture={choose} onMouseDown={e => { if ((e.target as HTMLElement).closest('button')) e.preventDefault(); }}>
    <div className="cw-g" ref={box}><div style={{ width: W * s + 1.5, height: H * s + 1.5 }}>{[...map].map(([k, c]) => { const [r, q] = k.split(',').map(Number); return <button key={k} type="button" tabIndex={-1} aria-label={`Row ${r + 1}, column ${q + 1}${d.ent[k] ? `, ${d.ent[k]}` : ''}`} className={`${inWord.has(k) ? 'w' : ''}${k === spot ? ' on' : ''}${bad.has(k) ? ' bad' : ''}`} style={{ left: q * s, top: r * s, width: s + 1.5, height: s + 1.5, fontSize: s * .56 }} onClick={() => pick(k)}>{d.ent[k] || ''}{c.n && <u style={{ fontSize: Math.max(10, s * .26) }}>{c.n}</u>}</button>; })}</div></div>
    <div className="cw-s">{big === 'g' && <OneClue name={`${me.n} ${p.down ? 'down' : 'across'}`} clue={<>{d.items[p.i].c.trim() || 'No clue yet'} <small>{parts(d.items[p.i].w).trim() || `(${n} letters)`}</small></>} letters={[...word(p)].map((_, k) => d.ent[at(p, k)] || '')} bad={[...word(p)].map((_, k) => bad.has(at(p, k)))} at={pos} ok={right(p)} onPick={k => pick(at(p, k), p.down)} />}
      <div className="cw-a"><button type="button" className="bd-btn" onClick={letter}>Show letter</button><button type="button" className="bd-btn main" onClick={whole}>Show word</button><button type="button" className="bd-btn" onClick={check}>Check</button><button type="button" className="bd-btn" onClick={clear}>Clear</button></div>
      <div className="cw-c" ref={list}>{[across, down].map((l, i) => l.length > 0 && <section key={i}><h2>{i ? 'Down' : 'Across'}</h2>{l.map(x => <button key={x.p.i} type="button" tabIndex={-1} className={`${x.p.i === p.i ? 'on' : ''}${right(x.p) ? ' ok' : ''}`} onClick={() => start(x.p)}><b>{x.n}</b><span>{clue(x.p)}{big === 's' && right(x.p) && <em>{d.items[x.p.i].w}</em>}</span></button>)}</section>)}</div></div>{big === 'pick' && <Hint>Click on the grid or on the definitions</Hint>}</div>;
};
