// guidedMarks.tsx
// The tools on top of a grammar or vocabulary lesson in class: highlight, underline, circle, pen, write, cover, eraser and look up.
// The marks belong to the words, so they stay right when the letters get bigger or smaller. Nothing of this is printed.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActIcon } from './activityShell';
import { BoardIcon } from './boardUi';

export type MarkTool = 'hl' | 'ul' | 'ring' | 'pen' | 'type' | 'cover' | 'erase' | 'word';
/** a and z = the numbers of the first and the last word. A pen line and a note hang on the word a, and their points are measured in letters. */
interface Mark { id: number; t: 'hl' | 'ul' | 'ring' | 'cover' | 'pen' | 'type'; a: number; z: number; c: string; open?: boolean; pts?: [number, number][]; s?: string }
/** The marks of one part. sig says which words they belong to. */
interface Page { sig: number; l: Mark[] }
const TOOLS: [MarkTool, string][] = [['hl', 'Highlight'], ['ul', 'Underline'], ['ring', 'Circle'], ['pen', 'Pen'], ['type', 'Write'], ['cover', 'Cover'], ['erase', 'Eraser'], ['word', 'Look up']];
/** Green is not here: a green background is a right answer. */
const SOFT: [string, string][] = [['#FFE770', 'Yellow'], ['#A9D8FF', 'Blue'], ['#FFBFDB', 'Pink'], ['#FFCB8A', 'Orange'], ['#D9CBFF', 'Purple']], INK: [string, string][] = [['#1D4ED8', 'Blue'], ['#C81E1E', 'Red'], ['#08764F', 'Green'], ['#C2540A', 'Orange'], ['#14182F', 'Black']];
const cambridge = (w: string) => `https://dictionary.cambridge.org/search/direct/?datasetsearch=english&q=${encodeURIComponent(w.trim().toLowerCase())}`;

export const GUIDED_MARKS = `
.bd .gp-s { position: relative; } .bd .gt { position: absolute; left: 0; top: 0; overflow: clip; pointer-events: none; } .bd .gt > * { position: absolute; } .bd .gt svg { left: 0; top: 0; width: 100%; height: 100%; overflow: visible; }
.bd .gt .hl { border-radius: .16em; mix-blend-mode: multiply; } .bd .gt .ring { border: .09em solid; border-radius: .42em; } .bd .gt .was { border-radius: .2em; background: #EBE9FD; mix-blend-mode: multiply; } .bd .gt .cov { border-radius: .25em; background: #C9CFDF; cursor: pointer; pointer-events: auto; } .bd .gt .cov:hover { background: #B4BCD2; }
.bd .gt .nt, .bd .gt .ne { padding: .02em .28em; border-radius: .25em; background: #fff; font-weight: 600; line-height: 1.3; white-space: pre-wrap; overflow-wrap: anywhere; } .bd .gp-s.type .gt .nt { cursor: move; pointer-events: auto; } .bd .gp-s.type .gt .nt:hover { box-shadow: 0 0 0 2px #C9C5F5; }
.bd .gt .ne { display: grid; min-width: 5em; box-shadow: 0 0 0 2px #4338CA; pointer-events: auto; } .bd .gt .ne > * { grid-area: 1 / 1; margin: 0; padding: 0; border: 0; background: none; color: inherit; font: inherit; line-height: inherit; white-space: pre-wrap; overflow-wrap: anywhere; } .bd .gt .ne > span { visibility: hidden; } .bd .gt .ne > textarea { width: 100%; height: 100%; overflow: hidden; resize: none; outline: 0; user-select: text; -webkit-user-select: text; }
.bd .gp-s.use { user-select: none; -webkit-user-select: none; touch-action: none; } .bd .gp-s.use, .bd .gp-s.use button, .bd .gp-s.use a { cursor: pointer; } .bd .gp-s.pen, .bd .gp-s.pen button, .bd .gp-s.pen a { cursor: crosshair; } .bd .gp-s.type, .bd .gp-s.type button, .bd .gp-s.type a { cursor: text; } .bd .gp-s.erase, .bd .gp-s.erase button, .bd .gp-s.erase a { cursor: cell; }
.bd .gt-b { flex: 0 1 auto; display: flex; align-items: center; gap: 2px; overflow-x: auto; scrollbar-width: none; } .bd .gt-b > button { flex: none; display: grid; justify-items: center; align-content: center; gap: 1px; min-width: 64px; height: 50px; padding: 0 5px; border: 0; border-radius: 11px; background: none; font-size: 13px; font-weight: 600; line-height: 1.2; } .bd .gt-b > button:hover:not(:disabled) { background: #F1F3F8; } .bd .gt-b > button[aria-pressed=true] { background: #EBE9FD; color: #372EB0; } .bd .gt-b > button:disabled { opacity: .35; }
.bd .gt-b .go2 { min-width: 0; height: 42px; margin-left: 4px; padding: 0 12px; border: 1px solid #CDD2E0; font-size: 15px; } .bd .gt-b hr { flex: none; width: 1px; height: 32px; margin: 0 7px; border: 0; background: #E1E4ED; } .bd .gt-c { flex: none; display: flex; justify-content: center; gap: 7px; min-width: 198px; } .bd .gt-c button { width: 32px; height: 32px; padding: 0; border: 3px solid #fff; border-radius: 50%; box-shadow: 0 0 0 1px #CDD2E0; } .bd .gt-c button[aria-pressed=true] { box-shadow: 0 0 0 3px #4338CA; }
.bd .gt-l { position: fixed; z-index: 40; width: 292px; display: grid; gap: 9px; padding: 14px; border-radius: 16px; background: #fff; box-shadow: 0 0 0 1px #E1E4ED, 0 24px 50px -16px rgba(20,24,47,.45); } .bd .gt-l b { font-size: 26px; font-weight: 700; line-height: 1.2; overflow-wrap: anywhere; } .bd .gt-l div { display: grid; grid-template-columns: auto 1fr; gap: 8px; } .bd .gt-l .bd-btn { font-size: 17px; text-decoration: none; } .bd .gt-l .bd-btn.main { color: #fff !important; }
@media (max-width: 1180px) { .bd .gt-b > button { min-width: 44px; } .bd .gt-b > button:not(.go2) span { display: none; } .bd .gt-b hr { margin: 0 4px; } .bd .gt-c { min-width: 0; gap: 5px; } .bd .gt-c button { width: 28px; height: 28px; } } @media (max-width: 820px) { .bd .gt-b { gap: 0; } .bd .gt-b > button { min-width: 38px; padding: 0 2px; } .bd .gt-b hr { display: none; } .bd .gt-c button { width: 24px; height: 24px; } }
`;

interface Kept { all: Record<string, Page>; past: Record<string, Mark[][]> }
/** The marks of every part of this lesson, with a way back. They stay until you close the browser or start again. */
export const useGuidedMarks = (id: string, k: string) => {
  const KEY = `ll_gmarks_${id}`, [kept, setKept] = useState<Kept>(() => { try { const x = id && JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (x && typeof x === 'object') return { all: x, past: {} }; } catch { /* a private window */ } return { all: {}, past: {} }; });
  useEffect(() => { if (id) try { sessionStorage.setItem(KEY, JSON.stringify(kept.all)); } catch { /* a private window */ } }, [kept.all, KEY, id]);
  const [bar, setBar] = useState(false), [tool, setTool] = useState<MarkTool>('hl'), [soft, setSoft] = useState(SOFT[0][0]), [ink, setInk] = useState(INK[0][0]), sig = useRef(0);
  // Several things can happen before the page is drawn again, so each step begins with the newest marks and not with the ones on the screen.
  const last = useRef(kept), put = (x: Kept) => { last.current = x; setKept(x); }, list = () => last.current.all[k]?.l ?? NONE;
  const set = (f: (l: Mark[]) => Mark[]) => { const was = list(), l = f(was); if (l !== was) put({ ...last.current, all: { ...last.current.all, [k]: { sig: sig.current, l } } }); };
  const log = (was: Mark[]) => put({ ...last.current, past: { ...last.current.past, [k]: [...(last.current.past[k] ?? []).slice(-60), was] } });
  return { page: kept.all[k], marks: kept.all[k]?.l ?? NONE, list, set, log, change: (f: (l: Mark[]) => Mark[]) => { const was = list(); if (f(was) === was) return; log(was); set(f); }, can: (kept.past[k] ?? []).length > 0,
    undo: () => { const p = last.current.past[k] ?? []; if (!p.length) return; set(() => p[p.length - 1]); put({ ...last.current, past: { ...last.current.past, [k]: p.slice(0, -1) } }); },
    /** The words of this part are new: its marks and the way back to them go away. */
    wipe: () => put({ all: { ...last.current.all, [k]: { sig: sig.current, l: NONE } }, past: { ...last.current.past, [k]: [] } }),
    id: () => { const x = last.current, n = [...list(), ...(x.past[k] ?? []).flat()].map(m => m.id); return Math.max(0, ...n) + 1; },
    bar, setBar, tool, setTool, soft, setSoft, ink, setInk, sig, clear: () => { put({ all: {}, past: {} }); setBar(false); } };
};
const NONE: Mark[] = [];
export type GuidedMarks = ReturnType<typeof useGuidedMarks>;

/** A note that you are writing is kept before anything else happens. */
const done = () => (document.activeElement as HTMLElement | null)?.closest?.('.gt') && (document.activeElement as HTMLElement).blur();
/** The button that opens the tools. */
export const MarkButton: React.FC<{ m: GuidedMarks }> = ({ m }) => <button type="button" className={`bd-tb${m.bar ? ' on' : ''}`} title="Highlight, underline, circle, write, cover, look up" aria-label="Text tools" aria-pressed={m.bar} onClick={() => { done(); m.setBar(b => !b); }}><ActIcon name="mark" /><span className="lb">Text tools</span></button>;

export const MarkBar: React.FC<{ m: GuidedMarks }> = ({ m }) => {
  const { tool, marks } = m, soft = tool === 'hl', cols = soft ? SOFT : ['ul', 'ring', 'pen', 'type'].includes(tool) ? INK : [], on = soft ? m.soft : m.ink, covers = marks.filter(x => x.t === 'cover'), shut = covers.filter(x => !x.open).sort((a, b) => a.a - b.a), open = (f: (x: Mark) => boolean, to: boolean) => m.set(l => l.map(x => x.t === 'cover' && f(x) ? { ...x, open: to } : x));
  return <div className="gt-b" role="toolbar" aria-label="Text tools" onMouseDown={e => e.preventDefault()}>
    {TOOLS.map(([t, l]) => <button key={t} type="button" title={l} aria-label={l} aria-pressed={tool === t} onClick={() => { done(); m.setTool(t); }}>{t === 'ring' ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><ellipse cx="12" cy="12" rx="9.5" ry="6.5" /></svg> : <BoardIcon name={t} size={20} />}<span>{l}</span></button>)}
    <hr />{cols.length > 0 && <div className="gt-c">{cols.map(([v, l]) => <button key={v} type="button" title={l} aria-label={l} aria-pressed={on === v} style={{ background: v }} onClick={() => (soft ? m.setSoft : m.setInk)(v)} />)}</div>}
    {tool === 'cover' && (shut.length > 0 ? <><button type="button" className="go2" onClick={() => open(x => x.id === shut[0].id, true)}>Show next</button><button type="button" className="go2" onClick={() => open(() => true, true)}>Show all</button></> : covers.length > 0 && <button type="button" className="go2" onClick={() => open(() => true, false)}>Cover again</button>)}
    {(cols.length > 0 || covers.length > 0 && tool === 'cover') && <hr />}<button type="button" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!m.can} onClick={() => { done(); m.undo(); }}><BoardIcon name="undo" size={20} /><span>Undo</span></button><button type="button" title="Take away the marks on this page" aria-label="Clear all" disabled={!marks.length} onClick={() => { done(); m.change(l => l.length ? NONE : l); }}><BoardIcon name="bin" size={20} /><span>Clear all</span></button></div>;
};

interface Unit { s: string; /** An answer that the class does not see yet. */ no: boolean; /** The line or the cell that it stands in. */ in: Element | null; r: () => DOMRect[] }
interface Box { x: number; y: number; w: number; h: number }
/** All the words on the page, in order. A timeline counts as one word. */
const unitsOf = (root: HTMLElement): Unit[] => {
  const out: Unit[] = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: n => n.nodeType === 3 || (n as Element).tagName.toLowerCase() === 'svg' ? NodeFilter.FILTER_ACCEPT : (n as Element).closest('svg') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP });
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType !== 3) { const e = n as Element; out.push({ s: '', no: false, in: e, r: () => [e.getBoundingClientRect()].filter(b => b.width > .5) }); continue; }
    if (n.parentElement?.closest('svg')) continue; const at = n.parentElement?.closest('td, th, li, p, h2') ?? null, no = !!n.parentElement?.closest('.h');
    for (const x of (n.textContent || '').matchAll(/\S+/g)) { const r = document.createRange(); r.setStart(n, x.index!); r.setEnd(n, x.index! + x[0].length); out.push({ s: x[0], no, in: at, r: () => [...r.getClientRects()].filter(b => b.width > .5) }); }
  }
  return out;
};
/** From one row of a table to another: only the columns between the first and the last word, so you can cover one column. */
const columns = (a?: Element | null, z?: Element | null): ((c: Element | null) => boolean) | null => {
  const p = a?.closest('td, th') as HTMLTableCellElement | null | undefined, q = z?.closest('td, th') as HTMLTableCellElement | null | undefined, t = p?.closest('table'); if (!p || !q || !t || q.closest('table') !== t || p.parentElement === q.parentElement) return null;
  const lo = Math.min(p.cellIndex, q.cellIndex), hi = Math.max(p.cellIndex, q.cellIndex); return c => { const i = (c?.closest('td, th') as HTMLTableCellElement | null)?.cellIndex ?? -1; return i >= lo && i <= hi; };
};
const sigOf = (u: Unit[]) => { let h = 7; for (const c of u.map(x => x.s).join(' ')) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0; return h; };
const says = (w: string) => { try { const u = new SpeechSynthesisUtterance(w); u.lang = 'en-US'; u.rate = .9; const v = speechSynthesis.getVoices().filter(x => x.lang.replace('_', '-') === 'en-US'); u.voice = v.find(x => /natural|google|samantha/i.test(x.name)) || v[0] || null; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch { /* no voice on this computer */ } };
const near = (b: Box, x: number, y: number, more = 4) => x > b.x - more && x < b.x + b.w + more && y > b.y - more && y < b.y + b.h + more;

/** Lies on top of the page and draws the marks. It listens to the page under it. */
export const MarkLayer: React.FC<{ m: GuidedMarks; body: React.RefObject<HTMLDivElement | null>; /** Changes when the page looks different. */ v: string; /** Another tool has the mouse now. */ off: boolean }> = ({ m, body, v, off }) => {
  const layer = useRef<HTMLDivElement>(null), [live, setLive] = useState<Mark | null>(null), drawing = useRef<Mark | null>(null), draw = (x: Mark | null) => { drawing.current = x; setLive(x); }, [look, setLook] = useState<{ w: string; x: number; y: number } | null>(null), [edit, setEdit] = useState<{ id: number; x: number; y: number; s: string } | null>(null);
  const [geo, setGeo] = useState<{ fs: number; w: number; h: number; m: Record<number, Box[]> }>({ fs: 20, w: 0, h: 0, m: {} }), list = live ? [...m.marks.filter(x => x.id !== live.id), live] : m.marks;
  // Where the words of the marks are now. The letters or the page can change, and then the marks move with them.
  const place = () => {
    const e = body.current, o = layer.current, box = e?.parentElement; if (!e || !o || !box) return; const fs = parseFloat(getComputedStyle(e).fontSize), w = box.clientWidth, h = Math.max(box.clientHeight, e.offsetTop + e.offsetHeight + 10), n: Record<number, Box[]> = {};
    const u = unitsOf(e), sig = sigOf(u); m.sig.current = sig; if (m.marks.length && m.page.sig !== sig) { m.wipe(); return; }   // the lesson was changed: the marks belong to the old words
    const q = o.getBoundingClientRect();
    for (const x of list) {
      const out: Box[] = []; let was: Element | null = null; const cols = columns(u[x.a]?.in, u[x.z]?.in); let from = Math.max(0, x.a), to = Math.min(x.z, u.length - 1);
      if (cols) { while (from > 0 && u[from - 1].in === u[from].in) from--; while (to < u.length - 1 && u[to + 1].in === u[to].in) to++; }   // whole cells
      for (let i = from; i <= to; i++) if (!cols || cols(u[i].in)) for (const r of u[i].r()) {
        const b = { x: r.left - q.left, y: r.top - q.top, w: r.width, h: r.height }, l = out[out.length - 1];
        if (l && was === u[i].in && Math.abs(l.y + l.h / 2 - b.y - b.h / 2) < Math.min(l.h, b.h) / 2 && b.x - l.x - l.w < fs * 1.2 && b.x >= l.x) { const y = Math.min(l.y, b.y); l.h = Math.max(l.y + l.h, b.y + b.h) - y; l.y = y; l.w = b.x + b.w - l.x; } else out.push(b); was = u[i].in;
      }
      n[x.id] = out;
    }
    const next = { fs, w, h, m: n }; setGeo(g => JSON.stringify(g) === JSON.stringify(next) ? g : next);
  };
  const placer = useRef(place); placer.current = place; useLayoutEffect(() => placer.current()); useEffect(() => placer.current(), [v]);
  useEffect(() => { const o = new ResizeObserver(() => placer.current()), e = body.current; if (e) { o.observe(e); if (e.parentElement) o.observe(e.parentElement); } let on = true; void document.fonts.ready.then(() => on && placer.current()); return () => { on = false; o.disconnect(); }; }, [body]);
  useEffect(() => { if (!look) return; const shut = (e: Event) => { if (e.type === 'keydown' && (e as KeyboardEvent).key === 'Escape') e.stopPropagation();   // Esc closes only this window
    if (e.type === 'keydown' ? (e as KeyboardEvent).key === 'Escape' : !(e.target as HTMLElement)?.closest?.('.gt-l')) setLook(null); }; addEventListener('pointerdown', shut, true); addEventListener('keydown', shut, true); addEventListener('resize', shut); addEventListener('scroll', shut, true); return () => { removeEventListener('scroll', shut, true); removeEventListener('pointerdown', shut, true); removeEventListener('keydown', shut, true); removeEventListener('resize', shut); }; }, [look]);

  /** A place on the page, measured from the nearest word. */
  const hang = (pts: [number, number][]): { a: number; pts: [number, number][] } | null => {
    const e = body.current; if (!e) return null; const q = layer.current!.getBoundingClientRect(), cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length; let best = Infinity, a = -1, at: DOMRect | null = null;
    unitsOf(e).forEach((u, i) => { const r = u.r()[0]; if (!r) return; const d = Math.hypot((r.left + r.right) / 2 - q.left - cx, ((r.top + r.bottom) / 2 - q.top - cy) * 2); if (d < best) { best = d; a = i; at = r; } });
    if (!at) return null; const o = at as DOMRect; return { a, pts: pts.map(([x, y]) => [(x + q.left - o.left) / geo.fs, (y + q.top - o.top) / geo.fs]) };
  };
  const spot = (x: Mark): [number, number][] => { const b = geo.m[x.id]?.[0]; return b ? x.pts!.map(([u, v]) => [b.x + u * geo.fs, b.y + v * geo.fs]) : []; };
  const keep = () => { if (!edit) return; const s = edit.s.replace(/\s+$/, ''), old = m.list().find(x => x.id === edit.id); setEdit(null); if (!s) { if (old) m.change(l => l.filter(x => x !== old)); return; } if (old) { if (old.s !== s || old.c !== m.ink) m.change(l => l.map(x => x === old ? { ...x, s, c: m.ink } : x)); return; } const g = hang([[edit.x, edit.y]]); const id = m.id(); if (g) m.change(l => [...l, { id, t: 'type', a: g.a, z: g.a, c: m.ink, pts: g.pts, s }]); };

  const hand = useRef<{ a: number; was: Mark[]; units: Unit[]; pts?: [number, number][]; note?: Mark; from?: [number, number]; at?: [number, number] } | null>(null), eat = useRef(false);
  const point = (e: PointerEvent): [number, number] => { const q = layer.current!.getBoundingClientRect(); return [e.clientX - q.left, e.clientY - q.top]; };
  const wordAt = (u: Unit[], e: PointerEvent) => u.findIndex(x => x.r().some(r => e.clientX >= r.left - 3 && e.clientX <= r.right + 5 && e.clientY >= r.top - 2 && e.clientY <= r.bottom + 2));
  const rub = (p: [number, number]) => m.set(l => { const n = l.filter(x => x.t === 'pen' ? !spot(x).some(([u, v]) => Math.hypot(u - p[0], v - p[1]) < 16) : x.t === 'type' ? !([...layer.current!.querySelectorAll<HTMLElement>(`[data-n="${x.id}"]`)].some(n => near({ x: n.offsetLeft, y: n.offsetTop, w: n.offsetWidth, h: n.offsetHeight }, ...p))) : !(geo.m[x.id] || []).some(b => near(b, ...p))); return n.length === l.length ? l : n; });
  const down = (e: PointerEvent) => {
    eat.current = false; if (off) return; const t = e.target as HTMLElement, { tool } = m, cov = t.closest?.<HTMLElement>('.cov'); if (e.button || t.closest?.('.ne, .gt-l')) return;   // a note that you are writing, or the Look up window
    if (cov && !(m.bar && tool === 'erase')) { eat.current = true; m.set(l => l.map(x => x.id === +cov.dataset.c! ? { ...x, open: true } : x)); return; }   // a click on a cover opens it, with every tool
    if (!m.bar) return; if (edit) { eat.current = true; const some = edit.s.trim(); done(); if (some) return; }
    const units = body.current ? unitsOf(body.current) : [], p = point(e), begin = (x: Partial<NonNullable<typeof hand.current>>) => { eat.current = true; hand.current = { a: -1, was: m.list(), units, ...x }; try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* it works without */ } };
    if (tool === 'erase') { begin({}); rub(p); return; }
    if (tool === 'pen') { begin({ pts: [p] }); draw({ id: 0, t: 'pen', a: -1, z: -1, c: m.ink, pts: [p] }); return; }
    if (tool === 'type') { const n = t.closest?.<HTMLElement>('.nt'), note = n && m.list().find(x => x.id === +n.dataset.n!); if (note) { begin({ note, from: p, at: spot(note)[0] }); return; } eat.current = true; setEdit({ id: 0, x: Math.max(4, Math.min(p[0] - geo.fs * .28, geo.w - geo.fs * 6)), y: Math.max(2, p[1] - geo.fs * .62), s: '' }); return; }
    // An answer that is still hidden opens with a click, as always. After that you can mark it.
    const b = t.closest?.('button'); if (b && !['on', 'yes', 'no', 'off', 'x'].some(c => b.classList.contains(c))) return;
    const a = wordAt(units, e); if (a < 0) return; begin({ a }); draw({ id: 0, t: tool === 'word' ? 'hl' : tool, a, z: a, c: tool === 'word' ? '#DAD8FA' : tool === 'hl' ? m.soft : m.ink });
  };
  const move = (e: PointerEvent) => {
    const g = hand.current; if (!g) return; const p = point(e);
    if (m.tool === 'erase') { rub(p); return; }
    if (g.pts) { const l = g.pts[g.pts.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) < 2.5) return; g.pts.push(p); draw({ id: 0, t: 'pen', a: -1, z: -1, c: m.ink, pts: [...g.pts] }); return; }
    if (g.note) { if (!g.from || !g.at || Math.hypot(p[0] - g.from[0], p[1] - g.from[1]) < 5 && !drawing.current) return; const at: [number, number] = [Math.max(2, Math.min(geo.w - geo.fs * 2, g.at[0] + p[0] - g.from[0])), Math.max(0, Math.min(geo.h - geo.fs, g.at[1] + p[1] - g.from[1]))], h = hang([at]); if (h) draw({ ...g.note, a: h.a, z: h.a, pts: h.pts }); return; }
    const a = wordAt(g.units, e); const l = drawing.current; if (a >= 0 && l) draw({ ...l, a: Math.min(g.a, a), z: Math.max(g.a, a) });
  };
  const up = () => {
    const g = hand.current; hand.current = null; setTimeout(() => { eat.current = false; }, 60); if (!g) return; const l = drawing.current; draw(null);
    if (m.tool === 'erase') { if (m.list() !== g.was) m.log(g.was); return; }
    if (g.note) { const n = g.note, at = spot(n)[0]; if (l) m.change(k => k.map(x => x.id === n.id ? { ...x, a: l.a, z: l.z, pts: l.pts } : x)); else if (at) { m.setInk(n.c); setEdit({ id: n.id, x: at[0], y: at[1], s: n.s! }); } return; }
    if (!l) return; if (l.t === 'pen') { if (l.pts!.length < 2) return; const h = hang(l.pts!), id = m.id(); if (h) m.change(k => [...k, { ...l, id, a: h.a, z: h.a, pts: h.pts }]); return; }
    if (m.tool === 'word') {   // one word, or a few words such as "look into"
      const w = g.units.slice(l.a, l.z + 1).filter(x => !x.no).map(x => x.s).join(' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/['’]s$/, '').slice(0, 60), r = g.units[l.a].r()[0]; if (w && r) setLook({ w, x: Math.max(10, Math.min(innerWidth - 302, r.left - 14)), y: r.bottom + 150 > innerHeight ? r.top - 142 : r.bottom + 8 }); return;
    }
    const id = m.id(), same = l.a === l.z && m.list().find(x => x.t === l.t && (l.t === 'cover' || x.c === l.c) && l.a >= x.a && l.a <= x.z);   // a second click takes the mark away
    m.change(k => same ? k.filter(x => x !== same) : [...k, { ...l, id }]);
  };
  // The page under the marks sends every click here first. A click that made a mark does not also press the button under it.
  const now = useRef({ down, move, up }); now.current = { down, move, up };
  useEffect(() => {
    const e = layer.current?.parentElement; if (!e) return; const d = (x: PointerEvent) => now.current.down(x), mv = (x: PointerEvent) => now.current.move(x), u = () => now.current.up(), stop = () => { hand.current = null; eat.current = false; drawing.current = null; setLive(null); }, c = (x: MouseEvent) => { if (eat.current) { eat.current = false; x.stopPropagation(); x.preventDefault(); } }, still = (x: MouseEvent) => { if (eat.current && !(x.target as HTMLElement).closest?.('.ne')) x.preventDefault(); };
    e.addEventListener('pointerdown', d); e.addEventListener('pointermove', mv); e.addEventListener('pointerup', u); e.addEventListener('pointercancel', stop); e.addEventListener('click', c, true); e.addEventListener('mousedown', still);
    return () => { e.removeEventListener('pointerdown', d); e.removeEventListener('pointermove', mv); e.removeEventListener('pointerup', u); e.removeEventListener('pointercancel', stop); e.removeEventListener('click', c, true); e.removeEventListener('mousedown', still); };
  }, []);
  const undo = useRef(m); undo.current = m;
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && undo.current.bar && !(e.target as HTMLElement)?.matches?.('input, textarea')) { e.preventDefault(); undo.current.undo(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);

  const path = (p: [number, number][]) => 'M' + p.map(x => `${x[0].toFixed(1)} ${x[1].toFixed(1)}`).join('L'), { fs } = geo;
  return <><div className="gt" ref={layer} style={{ width: geo.w || '100%', height: geo.h || '100%', fontSize: fs }}>
    {list.flatMap(x => x.t === 'pen' || x.t === 'type' ? [] : (geo.m[x.id] || []).map((b, i) => { const more = x.t === 'ring' ? fs * .12 : x.t === 'cover' ? 3 : x.t === 'hl' ? 1.5 : 0, at = { left: b.x - more, top: b.y - (x.t === 'ring' ? fs * .02 : 0), width: b.w + more * 2, height: b.h + (x.t === 'ring' ? fs * .04 : 0) };
      return x.t === 'ul' ? <div key={`${x.id}.${i}`} style={{ left: b.x, top: b.y + b.h - fs * .06, width: b.w, height: Math.max(3, fs * .1), background: x.c }} /> : <div key={`${x.id}.${i}`} data-c={x.t === 'cover' ? x.id : undefined} className={x.t === 'cover' ? x.open ? 'was' : 'cov' : x.t} style={{ ...at, ...(x.t === 'hl' ? { background: x.c } : x.t === 'ring' ? { borderColor: x.c } : {}) }} />; }))}
    <svg aria-hidden="true">{list.map(x => { if (x.t !== 'pen') return null; const p = x.id ? spot(x) : x.pts!; return p.length > 0 && <path key={x.id} d={path(p)} fill="none" stroke={x.c} strokeWidth={Math.max(3, fs * .1)} strokeLinecap="round" strokeLinejoin="round" />; })}</svg>
    {list.map(x => { const p = x.t === 'type' && x.id !== edit?.id ? spot(x)[0] : null; return p && <div key={x.id} className="nt" data-n={x.id} style={{ left: p[0], top: p[1], maxWidth: Math.max(fs * 5, geo.w - p[0] - 8), color: x.c }}>{x.s}</div>; })}
    {edit && <div className="ne" style={{ left: edit.x, top: edit.y, maxWidth: Math.max(fs * 5, geo.w - edit.x - 8), color: m.ink }}><span>{edit.s}&nbsp;</span><textarea autoFocus rows={1} value={edit.s} maxLength={300} aria-label="Your note" autoComplete="off" spellCheck={false} onFocus={e => { const n = e.target.value.length; e.target.setSelectionRange(n, n); }} onChange={e => { const s = e.target.value; setEdit(x => x && { ...x, s }); }} onBlur={keep} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape' || e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); } }} /></div>}</div>
    {look && <div className="gt-l" role="dialog" aria-label={look.w} style={{ left: look.x, top: look.y }}><b>{look.w}</b><div><button type="button" className="bd-btn" onClick={() => says(look.w)}>Listen</button><a className="bd-btn main" href={cambridge(look.w)} target="_blank" rel="noopener noreferrer">Dictionary</a></div></div>}</>;
};
