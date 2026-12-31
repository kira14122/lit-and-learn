// readingMarks.tsx
// The text of a reading lesson in class, and the tools to work with it: highlight, underline, circle, pen,
// cover, eraser and look up. The marks belong to the words, so they stay right when the letters get bigger.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActIcon } from './activityShell';
import { grow } from './boardBig';
import { BoardIcon } from './boardUi';
import { find, paras, wordIn } from './readingText';
import type { ReadDoc } from './readingText';

export type Tool = 'hl' | 'ul' | 'ring' | 'pen' | 'cover' | 'erase' | 'word';
/** a and z = where the first and the last word begin. A pen line hangs on the word a, and its points are measured in letters. */
export interface Mark { id: number; t: 'hl' | 'ul' | 'ring' | 'cover' | 'pen'; a: number; z: number; c: string; open?: boolean; pts?: [number, number][] }
const TOOLS: [Tool, string][] = [['hl', 'Highlight'], ['ul', 'Underline'], ['ring', 'Circle'], ['pen', 'Pen'], ['cover', 'Cover'], ['erase', 'Eraser'], ['word', 'Look up']];
/** Yellow is not here: yellow is the place of the answer. */
const SOFT: [string, string][] = [['#A8EFC0', 'Green'], ['#A9D8FF', 'Blue'], ['#FFBFDB', 'Pink'], ['#FFCB8A', 'Orange'], ['#D9CBFF', 'Purple']], INK: [string, string][] = [['#C81E1E', 'Red'], ['#1D4ED8', 'Blue'], ['#08764F', 'Green'], ['#C2540A', 'Orange'], ['#14182F', 'Black']];
const cambridge = (w: string) => `https://dictionary.cambridge.org/search/direct/?datasetsearch=english&q=${encodeURIComponent(w.trim().toLowerCase())}`;

export const MARK_CSS = `
.bd .rb-t { flex: 1; min-height: 0; overflow: auto; scrollbar-width: thin; scrollbar-color: #CDD2E0 transparent; font-size: calc(clamp(18px, 1.5vw, 31px) * var(--z, 1)); line-height: 1.6; overflow-wrap: break-word; } .bd .rb-t.alone.alone.alone { font-size: calc(clamp(18px, 1.5vw, 31px) * var(--z, 1) * var(--f, 1)); } .bd .rb-t.alone.alone .rb-in { padding: 28px max(28px, 4vw); } .bd .rb-t.alone p { margin: 0 !important; } .bd .rb-t.alone .rb-no { pointer-events: none; } .bd .rb-in { position: relative; padding: clamp(18px, 1.9vw, 38px) clamp(18px, 2.5vw, 54px) 60px clamp(12px, 1.5vw, 30px); } .bd .rb-t p { position: relative; padding-left: 1.75em; border-radius: 10px; } .bd .rb-t p + p { margin-top: .7em; }
.bd .rb-no { position: absolute; left: -.05em; top: .12em; min-width: 1.75em; padding: .1em .3em; border: 0; border-radius: 8px; background: none; color: #6A718B !important; font-size: .8em !important; font-weight: 600 !important; line-height: 1.5; } .bd .rb-no:hover, .bd .rb-no[aria-pressed=true] { background: #EBE9FD; color: #372EB0 !important; }
.bd .rb-t p.one { background: #FFF6C7; box-shadow: 0 0 0 8px #FFF6C7; } .bd .rb-t p.at { background: #F1F0FD; box-shadow: 0 0 0 8px #F1F0FD; }
.bd .rb-two.read .rb-t { font-size: calc(clamp(19px, 1.7vw, 35px) * var(--z, 1)); } .bd .rb-two.read .rb-in { padding-left: max(18px, calc(50% - 22em)); padding-right: max(18px, calc(50% - 21em)); }
.bd .rb-tt { margin: 0 0 .75em !important; padding-left: 1.2em; font-size: 1.45em; } .bd .rb-src { margin-top: 1em; color: #565D78; font-size: .62em; }
.bd .rb-t i { font-style: normal; padding: .1em 0; transition: color .25s; } .bd .rb-t i.ul { text-decoration: underline; text-decoration-thickness: .12em; text-underline-offset: .2em; } .bd .rb-t.look i, .bd .rb-t p.off i { color: #8D94AA; } .bd .rb-t i.mk { background: #FFE45C !important; color: #14182F !important; }
.bd .rb-t i.ring { --r: inset 0 .09em var(--c), inset 0 -.09em var(--c); box-shadow: var(--r); } .bd .rb-t i.ring.from { padding-left: .16em; margin-left: -.16em; } .bd .rb-t i.ring.to { padding-right: .16em; margin-right: -.16em; } .bd .rb-t i.ring.from { border-radius: .4em 0 0 .4em; box-shadow: var(--r), inset .09em 0 var(--c); } .bd .rb-t i.ring.to { border-radius: 0 .4em .4em 0; box-shadow: var(--r), inset -.09em 0 var(--c); } .bd .rb-t i.ring.from.to { border-radius: .4em; box-shadow: var(--r), inset .09em 0 var(--c), inset -.09em 0 var(--c); }
.bd .rb-t i.cov { background: #C9CFDF !important; color: transparent !important; text-decoration-color: transparent; cursor: pointer; user-select: none; -webkit-user-select: none; transition: none; } .bd .rb-t i.cov.from { border-radius: 7px 0 0 7px; } .bd .rb-t i.cov.to { border-radius: 0 7px 7px 0; } .bd .rb-t i.cov.from.to { border-radius: 7px; } .bd .rb-t i.cov:hover { background: #B4BCD2 !important; } .bd .rb-t i.was { background: #EBE9FD; color: #372EB0; }
.bd .rb-t.use { user-select: none; -webkit-user-select: none; touch-action: none; } .bd .rb-t.use i[data-a] { cursor: pointer; } .bd .rb-t.pen { cursor: crosshair; } .bd .rb-t.pen i[data-a] { cursor: crosshair; } .bd .rb-t.erase i[data-a] { cursor: cell; } .bd .rb-t.use:not(.pen) i[data-a]:hover { background: #E9EBF3; } .bd .rb-t svg.ink { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
.bd .rb-bar { flex: none; display: flex; align-items: center; gap: 2px; padding: 9px clamp(8px, 1vw, 18px) 10px; border-top: 1px solid #E8EAF2; background: #fff; overflow-x: auto; scrollbar-width: none; } .bd .rb-bar > button { flex: none; display: grid; justify-items: center; gap: 2px; min-width: 68px; height: 60px; align-content: center; padding: 0 5px; border: 0; border-radius: 12px; background: none; font-size: 13.5px; font-weight: 600; } .bd .rb-bar > button:hover:not(:disabled) { background: #F1F3F8; } .bd .rb-bar > button[aria-pressed=true] { background: #EBE9FD; color: #372EB0; } .bd .rb-bar > button:disabled { opacity: .35; } .bd .rb-bar .go2 { min-width: 0; height: 46px; padding: 0 13px; border: 1px solid #CDD2E0; font-size: 15px; } .bd .rb-bar .go2 + .go2 { margin-left: 5px; } .bd .rb-bar hr { flex: none; width: 1px; height: 34px; margin: 0 8px; border: 0; background: #E1E4ED; } .bd .rb-bar .sp { flex: 1; }
.bd .rb-cols { flex: none; display: flex; gap: 7px; } .bd .rb-cols button { width: 34px; height: 34px; padding: 0; border: 3px solid #fff; border-radius: 50%; box-shadow: 0 0 0 1px #CDD2E0; } .bd .rb-cols button[aria-pressed=true] { box-shadow: 0 0 0 3px #4338CA; }
.bd .rb-look { position: fixed; z-index: 40; width: 292px; display: grid; gap: 9px; padding: 14px; border-radius: 16px; background: #fff; box-shadow: 0 0 0 1px #E1E4ED, 0 24px 50px -16px rgba(20,24,47,.45); } .bd .rb-look b { font-size: 26px; font-weight: 700; line-height: 1.2; overflow-wrap: anywhere; } .bd .rb-look div { display: grid; grid-template-columns: auto 1fr; gap: 8px; } .bd .rb-look .bd-btn { font-size: 17px; text-decoration: none; } .bd .rb-look .bd-btn.main { color: #fff !important; }
@container (max-width: 860px) { .bd .rb-bar > button { min-width: 48px; height: 48px; } .bd .rb-bar > button:not(.go2) span { display: none; } .bd .rb-bar hr { margin: 0 4px; } .bd .rb-cols { gap: 4px; } .bd .rb-cols button { width: 30px; height: 30px; } }
@container (max-width: 700px) { .bd .rb-bar { padding-left: 8px; padding-right: 8px; } .bd .rb-bar > button { min-width: 40px; padding: 0 3px; } .bd .rb-bar .go2 { padding: 0 9px; } .bd .rb-cols button { width: 27px; height: 27px; } }
@container (max-width: 550px) { .bd .rb-bar { gap: 0; } .bd .rb-bar hr { display: none; } .bd .rb-bar > button { min-width: 34px; } .bd .rb-cols button { width: 23px; height: 23px; } }
`;

/** Everything that you did to the text, with a way back. */
export const useMarks = (text: string | undefined) => {
  const [marks, setMarks] = useState<Mark[]>([]), [past, setPast] = useState<Mark[][]>([]), [bar, setBar] = useState(false), [tool, setTool] = useState<Tool>('hl'), [soft, setSoft] = useState(SOFT[0][0]), [ink, setInk] = useState(INK[0][0]), [focus, setFocus] = useState(-1), next = useRef(1);
  const was = useRef(text); useEffect(() => { if (was.current && was.current !== text) { setMarks([]); setPast([]); setFocus(-1); } was.current = text; }, [text]);   // the marks belong to the old text
  const change = (m: Mark[]) => { if (m === marks) return; setPast(p => [...p.slice(-60), marks]); setMarks(m); }, undo = () => { if (!past.length) return; setMarks(past[past.length - 1]); setPast(past.slice(0, -1)); };
  /** The marks changed step by step, as with the eraser: remember how it was before. */
  const log = (was: Mark[]) => setPast(p => [...p.slice(-60), was]);
  /** The marks from before, when you come back to the lesson. */
  const load = (m: Mark[]) => { next.current = Math.max(0, ...m.map(x => x.id)) + 1; setMarks(m); setPast([]); setFocus(-1); };
  return { marks, load, setMarks, change, log, undo, can: past.length > 0, bar, setBar, tool, setTool, soft, setSoft, ink, setInk, focus, setFocus, id: () => next.current++ };
};
export type Marks = ReturnType<typeof useMarks>;

export const Bar: React.FC<{ m: Marks; d: ReadDoc }> = ({ m, d }) => {
  const { tool, marks } = m, cols = tool === 'hl' ? SOFT : tool === 'ul' || tool === 'ring' || tool === 'pen' ? INK : [], on = tool === 'hl' ? m.soft : m.ink, shut = marks.filter(x => x.t === 'cover' && !x.open).sort((a, b) => a.a - b.a), words = [...d.qs.match, ...d.qs.wd].flatMap(q => { const f = q.s?.trim() ? wordIn(d.text, q.s) : null; return f ? [f] : []; });
  const coverAll = () => { const news = words.filter((f, i) => words.findIndex(g => g.a === f.a) === i && !marks.some(x => x.t === 'cover' && x.a <= f.a && x.z >= f.a)); m.change([...marks.map(x => x.t === 'cover' ? { ...x, open: false } : x), ...news.map(f => ({ id: m.id(), t: 'cover' as const, a: f.a, z: Math.max(f.a, d.text.slice(0, f.b).search(/\S+$/)), c: '' }))]); };
  return <div className="rb-bar" role="toolbar" aria-label="Text tools" onMouseDown={e => e.preventDefault()}>
    {TOOLS.map(([k, l]) => <button key={k} type="button" title={l} aria-label={l} aria-pressed={tool === k} onClick={() => m.setTool(k)}>{k === 'ring' ? <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><ellipse cx="12" cy="12" rx="9.5" ry="6.5" /></svg> : <BoardIcon name={k} />}<span>{l}</span></button>)}
    {(cols.length > 0 || tool === 'cover') && <hr />}
    {cols.length > 0 && <div className="rb-cols">{cols.map(([v, l]) => <button key={v} type="button" title={l} aria-label={l} aria-pressed={on === v} style={{ background: v }} onClick={() => (tool === 'hl' ? m.setSoft : m.setInk)(v)} />)}</div>}
    {tool === 'cover' && <>{shut.length > 0 ? <><button type="button" className="go2" onClick={() => m.setMarks(marks.map(x => x.id === shut[0].id ? { ...x, open: true } : x))}>Show next</button><button type="button" className="go2" onClick={() => m.setMarks(marks.map(x => x.t === 'cover' ? { ...x, open: true } : x))}>Show all</button></> : words.length > 0 && <button type="button" className="go2" title="Cover the words that the class learned" onClick={coverAll}>Cover the words</button>}</>}
    <span className="sp" /><button type="button" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!m.can} onClick={m.undo}><BoardIcon name="undo" /><span>Undo</span></button><button type="button" title="Take all the marks away" aria-label="Clear all" disabled={!marks.length} onClick={() => m.change([])}><BoardIcon name="bin" /><span>Clear all</span></button></div>;
};

/** The text, word by word, so that every word can be marked. */
export const Text: React.FC<{ title: string; d: ReadDoc; quote: string; para: number; /** The question is about this whole paragraph. */ one: number; m: Marks; /** Only this paragraph, in the biggest letters that fit. The first one is 0. */ alone?: number }> = ({ title, d, quote, para, one, m, alone = -1 }) => {
  const box = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null), P = useMemo(() => paras(d.text).map(p => ({ ...p, w: [...p.t.matchAll(/\s+|\S+/g)].map(x => ({ s: x[0], a: p.a + x.index!, word: /\S/.test(x[0]) })) })), [d.text]), found = quote ? find(d.text, quote) : null, mineP = alone >= 0 ? P[alone] : undefined, hit = found && (!mineP || (found.a < mineP.a + mineP.t.length && found.b > mineP.a)) ? found : null;   // the place is in another paragraph: this one stays as it is
  const [size, setSize] = useState(''); useEffect(() => { const e = box.current; if (!e) return; const o = new ResizeObserver(() => setSize(`${e.clientWidth} ${e.clientHeight}`)); o.observe(e); return () => o.disconnect(); }, []);
  const [live, setLive] = useState<Mark | null>(null), [look, setLook] = useState<{ w: string; x: number; y: number } | null>(null), [spot, setSpot] = useState<Record<number, [number, number, number]>>({}), use = m.bar, tool = m.tool, list = live ? [...m.marks, live] : m.marks;
  /** Where the text was, the paragraph that filled the screen, and: we come from it, so no slow scrolling. */
  const kept = useRef(0), was = useRef(-1), jump = useRef(false);
  /** The place of the answer was on the screen: with bigger letters or another window it stays there. If you moved the text away yourself, nothing moves. */
  const near = useRef(false), aim = () => box.current?.querySelector('.mk') ?? box.current?.querySelector('p.one'), sees = (e: Element) => { const b = box.current!.getBoundingClientRect(), r = e.getBoundingClientRect(); return r.top >= b.top - 1 && r.top < b.bottom - 40; }, whole = (e: Element) => { const b = box.current!.getBoundingClientRect(), r = e.getBoundingClientRect(); return r.top >= b.top - 1 && r.bottom <= b.bottom + 1; };
  // The browser moves the text by itself when the letters change, before the observer below runs. That is not you: held = the size at the last look.
  const held = useRef(''), shape = () => `${box.current?.clientWidth} ${box.current?.clientHeight} ${inner.current?.offsetHeight}`, look1 = () => { if (held.current && held.current !== shape()) return; const e = aim(); near.current = !!e && sees(e); }, hold = () => { held.current = shape(); const e = aim(); if (e && alone < 0 && near.current && !whole(e)) e.scrollIntoView({ block: 'center' }); }, holder = useRef(hold); holder.current = hold;
  useEffect(() => { const now = jump.current; jump.current = false; const e = box.current?.querySelector(hit ? '.mk' : one ? 'p.one' : 'p.at'); if (!e || !(hit || para || one)) return; const b = box.current!.getBoundingClientRect(), r = e.getBoundingClientRect(); if (r.top < b.top + 10 || r.bottom > b.bottom - 90) e.scrollIntoView({ block: 'center', behavior: now || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); near.current = alone < 0; }, [hit?.a, hit?.b, para, one, alone < 0]);
  // Where the words of the pen lines are now. The letters or the page can change, and then the lines move with them.
  const place = () => { const e = inner.current; if (!e) return; const o = e.getBoundingClientRect(), n: typeof spot = {}; m.marks.forEach(x => { if (x.t !== 'pen' || n[x.a]) return; const w = e.querySelector(`i[data-a="${x.a}"]`); const r = w?.getClientRects()[0]; if (w && r) { n[x.a] = [r.left - o.left, r.top - o.top, parseFloat(getComputedStyle(w).fontSize)]; } }); setSpot(n); };
  const placer = useRef(place); placer.current = place; useLayoutEffect(() => { const e = box.current; if (!e) return; if (alone >= 0) { grow(e, 3.4); e.scrollTop = 0; } else {
    // The whole text again: where you were, and the paragraph that you just saw is there.
    e.style.removeProperty('--f'); const w = was.current >= 0 ? e.querySelector(`p[data-p="${was.current}"]`) : null; if (w) { jump.current = true; e.scrollTop = kept.current; const b = e.getBoundingClientRect(), r = w.getBoundingClientRect(); if (r.bottom < b.top + 60 || r.top > b.bottom - 90) e.scrollTop += r.top - b.top - 20; }
  } was.current = alone; }, [alone, d.text, size]); useLayoutEffect(() => placer.current(), [m.marks, alone, size]); useEffect(() => { const o = new ResizeObserver(() => { placer.current(); holder.current(); }); if (inner.current) o.observe(inner.current); if (box.current) o.observe(box.current); return () => o.disconnect(); }, []);
  useEffect(() => { if (!look) return; const shut = (e: Event) => { if (e.type === 'keydown' && (e as KeyboardEvent).key === 'Escape') e.stopPropagation();   // Esc closes only this window
    if (e.type === 'keydown' ? (e as KeyboardEvent).key === 'Escape' : !(e.target as HTMLElement)?.closest?.('.rb-look')) setLook(null); }; addEventListener('pointerdown', shut, true); addEventListener('keydown', shut, true); addEventListener('resize', shut); return () => { removeEventListener('pointerdown', shut, true); removeEventListener('keydown', shut, true); removeEventListener('resize', shut); }; }, [look]);
  const from = useRef<{ a: number; was: Mark[]; pts?: [number, number][] } | null>(null);
  const wordAt = (x: number, y: number): number => { const t = document.elementFromPoint(x, y) as HTMLElement | null, a = t?.closest?.('.rb-in') === inner.current ? t?.dataset?.a : undefined; return a === undefined ? -1 : +a; }, point = (e: React.PointerEvent): [number, number] => { const o = inner.current!.getBoundingClientRect(); return [e.clientX - o.left, e.clientY - o.top]; };
  const rub = (e: React.PointerEvent) => { const a = wordAt(e.clientX, e.clientY), [x, y] = point(e); m.setMarks(l => { const n = l.filter(k => k.t === 'pen' ? !(spot[k.a] && k.pts!.some(([u, v]) => Math.hypot(spot[k.a][0] + u * spot[k.a][2] - x, spot[k.a][1] + v * spot[k.a][2] - y) < 16)) : !(a >= k.a && a <= k.z)); return n.length === l.length ? l : n; }); };
  const down = (e: React.PointerEvent) => {
    if (e.button || (e.target as HTMLElement).closest('.rb-no')) return; const a = wordAt(e.clientX, e.clientY), c = m.marks.find(x => x.t === 'cover' && !x.open && a >= x.a && a <= x.z);
    if (c && !(use && tool === 'erase')) { m.setMarks(m.marks.map(x => x === c ? { ...x, open: true } : x)); return; }   // a click on a cover opens it, with every tool
    if (!use) return; box.current?.setPointerCapture?.(e.pointerId);
    if (tool === 'word') { const t = a < 0 ? '' : P.flatMap(p => p.w).find(w => w.a === a)!.s.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/['’]s$/, ''), r = inner.current?.querySelector(`i[data-a="${a}"]`)?.getBoundingClientRect(); if (t && r) setLook({ w: t, x: Math.max(10, Math.min(innerWidth - 302, r.left - 14)), y: r.bottom + 150 > innerHeight ? r.top - 142 : r.bottom + 8 }); return; }
    if (tool === 'erase') { from.current = { a, was: m.marks }; rub(e); return; }
    if (tool === 'pen') { const p = point(e); from.current = { a: -1, was: m.marks, pts: [p] }; setLive({ id: 0, t: 'pen', a: -1, z: -1, c: m.ink, pts: [p] }); return; }
    if (a < 0) return; from.current = { a, was: m.marks }; setLive({ id: 0, t: tool, a, z: a, c: tool === 'hl' ? m.soft : m.ink });
  };
  const move = (e: React.PointerEvent) => {
    const g = from.current; if (!g) return; if (tool === 'erase') { rub(e); return; }
    if (g.pts) { const p = point(e), l = g.pts[g.pts.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) < 2.5) return; g.pts.push(p); setLive({ id: 0, t: 'pen', a: -1, z: -1, c: m.ink, pts: [...g.pts] }); return; }
    const a = wordAt(e.clientX, e.clientY); if (a >= 0) setLive(l => l && { ...l, a: Math.min(g.a, a), z: Math.max(g.a, a) });
  };
  const up = () => {
    const g = from.current; from.current = null; if (!g) return; const l = live; setLive(null);
    if (tool === 'erase') { if (m.marks !== g.was) m.log(g.was); return; } if (!l) return;
    if (l.t === 'pen') {   // the line hangs on the nearest word
      if (l.pts!.length < 2) return; const o = inner.current!.getBoundingClientRect(), n = l.pts!.length, cx = l.pts!.reduce((s, p) => s + p[0], 0) / n + o.left, cy = l.pts!.reduce((s, p) => s + p[1], 0) / n + o.top; let best = Infinity, w: HTMLElement | null = null;
      inner.current!.querySelectorAll<HTMLElement>('i[data-a]').forEach(e => { const r = e.getBoundingClientRect(); if (!r.width) return; const k = Math.hypot((r.left + r.right) / 2 - cx, ((r.top + r.bottom) / 2 - cy) * 2); if (k < best) { best = k; w = e; } }); if (!w) return;
      const r = (w as HTMLElement).getClientRects()[0], f = parseFloat(getComputedStyle(w).fontSize), a = +(w as HTMLElement).dataset.a!; m.change([...m.marks, { ...l, id: m.id(), a, z: a, pts: l.pts!.map(([x, y]) => [(x - (r.left - o.left)) / f, (y - (r.top - o.top)) / f]) }]); return;
    }
    const same = l.a === l.z && m.marks.find(x => x.t === l.t && (l.t === 'cover' || x.c === l.c) && l.a >= x.a && l.a <= x.z);   // a second click takes the mark away
    m.change(same ? m.marks.filter(x => x !== same) : [...m.marks, { ...l, id: m.id() }]);
  };
  const says = (w: string) => { try { const u = new SpeechSynthesisUtterance(w); u.lang = 'en-US'; u.rate = .9; const v = speechSynthesis.getVoices().filter(x => x.lang.replace('_', '-') === 'en-US'); u.voice = v.find(x => /natural|google|samantha/i.test(x.name)) || v[0] || null; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch { /* no voice on this computer */ } };
  const path = (p: [number, number][]) => 'M' + p.map(x => `${x[0].toFixed(1)} ${x[1].toFixed(1)}`).join('L'), focus = hit ? -1 : one ? one - 1 : m.focus;
  return <div className={`rb-t${use ? ` use ${tool}` : ''}${hit ? ' look' : ''}${alone >= 0 ? ' alone' : ''}`} ref={box} tabIndex={0} aria-label="Text" onScroll={e => { if (alone < 0) { kept.current = e.currentTarget.scrollTop; look1(); } }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { from.current = null; setLive(null); }}><div className="rb-in" ref={inner}>
    {title && alone < 0 && <h2 className="rb-tt">{title}</h2>}{P.map((p, n) => <p key={p.a} data-p={n} hidden={alone >= 0 && alone !== n} className={alone >= 0 ? undefined : one === n + 1 ? 'one' : para === n + 1 ? 'at' : focus >= 0 && focus !== n ? 'off' : undefined}><button type="button" className="rb-no" title={focus === n ? 'Show the whole text' : 'Look only at this paragraph'} aria-label={`Paragraph ${n + 1}`} aria-pressed={focus === n} onClick={() => m.setFocus(focus === n ? -1 : n)}>{n + 1}</button>{p.w.map(w => {
      let cls = !!hit && w.a < hit.b && w.a + w.s.length > hit.a ? 'mk' : ''; const st: Record<string, string> = {};
      for (const x of list) { if (x.t === 'pen' || w.a < x.a || w.a > x.z) continue; if (x.t === 'hl') st.background = x.c; else if (x.t === 'ul') { cls += ' ul'; st.textDecorationColor = x.c; } else { cls += ` ${x.t === 'ring' ? 'ring' : x.open ? 'was' : 'cov'}${w.a === x.a ? ' from' : ''}${w.a === x.z ? ' to' : ''}`; if (x.t === 'ring') st['--c'] = x.c; } }
      return <i key={w.a} data-a={w.word ? w.a : undefined} className={cls || undefined} style={st as React.CSSProperties}>{w.s}</i>; })}</p>)}{d.src.trim() && alone < 0 && <p className="rb-src">Source: {d.src.trim()}</p>}
    <svg className="ink" aria-hidden="true">{list.map(x => { if (x.t !== 'pen') return null; const s = spot[x.a]; if (x.id && !s) return null; return <path key={x.id} d={path(x.id ? x.pts!.map(([u, v]) => [s[0] + u * s[2], s[1] + v * s[2]]) : x.pts!)} fill="none" stroke={x.c} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />; })}</svg></div>
    {look && <div className="rb-look" role="dialog" aria-label={look.w} style={{ left: look.x, top: look.y }} onPointerDown={e => e.stopPropagation() /* the text must not catch this click */}><b>{look.w}</b><div><button type="button" className="bd-btn" onClick={() => says(look.w)}>Listen</button><a className="bd-btn main" href={cambridge(look.w)} target="_blank" rel="noopener noreferrer">Dictionary</a></div></div>}</div>;
};
/** The button that opens the tools. */
export const BarButton: React.FC<{ m: Marks; onOpen: () => void }> = ({ m, onOpen }) => <button type="button" className={`bd-tb${m.bar ? ' on' : ''}`} title="Highlight, underline, circle, cover, look up" aria-label="Text tools" aria-pressed={m.bar} onClick={() => { if (!m.bar) onOpen(); m.setBar(b => !b); }}><ActIcon name="mark" /><span className="lb">Text tools</span></button>;
