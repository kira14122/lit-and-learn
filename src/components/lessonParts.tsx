// lessonParts.tsx
// The parts a grammar lesson is built from: colored text, the timeline, pictures and styles.
import React, { useLayoutEffect, useRef, useState } from 'react';
import { PICTURES } from './lessonData';
import type { Shape } from './lessonData';

const P: Record<string, string> = {
  lesson: 'M3 17h18M7 13v8M12 5v16M12 5h7l-2 2.500 2 2.500h-7M17 14v6', edit: 'm4 20 1-5L16 4l4 4L9 19zM14 6l4 4', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', first: 'M4 5v5h5M4.500 10a8 8 0 1 1-.5 4', plus: 'M12 5v14M5 12h14',
};
export const LessonIcon: React.FC<{ name: string; size?: number }> = ({ name, size = 22 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}><path d={P[name]} /></svg>;

// ── Colored text ────────────────────────────────────────────────────────────
export const COLORS: [string, string][] = [['s', 'Pink'], ['c', 'Blue'], ['t', 'Orange'], ['b', 'Purple'], ['k', 'Bold'], ['x', 'Cross out']];
interface Seg { k: string; t: string }
export const segs = (v: string): Seg[] => { const out: Seg[] = []; let at = 0; for (const m of v.matchAll(/\{([sctbkxa])\|([^{}]*)\}/g)) { if (m.index > at) out.push({ k: '', t: v.slice(at, m.index) }); if (m[2]) out.push({ k: m[1], t: m[2] }); at = m.index + m[0].length; } if (at < v.length) out.push({ k: '', t: v.slice(at) }); return out; };
export const plain = (v: string): string => segs(v).map(s => s.t).join('');
const join = (all: Seg[]): string => { const m: Seg[] = []; for (const s of all) { if (!s.t) continue; const l = m[m.length - 1]; if (l && l.k === s.k) l.t += s.t; else m.push({ ...s }); } return m.map(s => s.k ? `{${s.k}|${s.t}}` : s.t).join(''); };
const clean = (t: string) => t.replace(/[\n\r\u00a0]/g, ' ').replace(/\{/g, '(').replace(/\}/g, ')').replace(/\u200b/g, '');
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const html = (v: string) => segs(v).map(s => s.k ? `<span data-k="${s.k}" class="ls-${s.k}">${esc(s.t)}</span>` : esc(s.t)).join('');
const read = (el: Node, k = ''): Seg[] => [...el.childNodes].flatMap(n => n.nodeType === 3 ? [{ k, t: clean(n.nodeValue || '') }] : read(n, (n as HTMLElement).dataset?.k || k));

/** Text on the screen. In Edit it can be changed where it stands. */
export const Txt: React.FC<{ v: string; on?: ((v: string) => void) | false; ph?: string; one?: boolean; gap?: boolean; cls?: string }> = ({ v, on, ph = 'Text', one, gap, cls = '' }) => {
  const el = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => { const e = el.current; if (on && e && (join(read(e)) !== v || (!v && e.innerHTML))) { e.innerHTML = html(v); if (v && document.activeElement === e) { const s = getSelection(); s?.selectAllChildren(e); s?.collapseToEnd(); } } });
  if (!on) return <span className={`ls-txt ${cls}`}>{segs(v).map((s, i) => s.k ? <span key={i} className={`ls-${s.k}`}>{s.t}</span> : s.t)}</span>;
  return <span ref={el} className={`ls-txt ls-ed ${cls}`} role="textbox" aria-label={ph} tabIndex={0} contentEditable suppressContentEditableWarning spellCheck={false} data-ph={ph} data-rich={one ? undefined : gap ? 'gap' : 'yes'}
    {...{ writingsuggestions: 'false', 'data-gramm': 'false' } as Record<string, string>}
    onInput={e => on(join(read(e.currentTarget)))}
    onKeyDown={e => { if (e.key === '{' || e.key === '}') { e.preventDefault(); document.execCommand('insertText', false, clean(e.key)); } if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); } if ((e.ctrlKey || e.metaKey) && /^[biu]$/i.test(e.key)) e.preventDefault(); }}
    onDrop={e => e.preventDefault()} onPaste={e => { e.preventDefault(); document.execCommand('insertText', false, clean(e.clipboardData.getData('text/plain')).trim()); }} />;
};
/** Gives the selected words a color, or the word where the cursor is. */
export const paint = (k: string): boolean => {
  const sel = getSelection(), node = sel?.anchorNode, el = (node instanceof HTMLElement ? node : node?.parentElement)?.closest<HTMLElement>('[data-rich]');
  if (!sel || !el || !sel.rangeCount || (k === 'a' && el.dataset.rich !== 'gap')) return false;
  const r = sel.getRangeAt(0); if (!el.contains(r.startContainer) || !el.contains(r.endContainer)) return false;
  const upTo = (n: Node, o: number) => { const x = document.createRange(); x.selectNodeContents(el); x.setEnd(n, o); return x.toString().length; };
  const chars = read(el).flatMap(s => Array.from({ length: s.t.length }, (_, i) => ({ k: s.k, t: s.t[i] })));
  let a = upTo(r.startContainer, r.startOffset), b = upTo(r.endContainer, r.endOffset);
  const word = (i: number) => i >= 0 && i < chars.length && /[\p{L}\p{N}’'-]/u.test(chars[i].t);
  if (a === b) { while (word(a - 1)) a--; while (word(b)) b++; }
  while (a < b && chars[a].t === ' ') a++; while (b > a && chars[b - 1].t === ' ') b--;
  if (a === b) return false;
  const off = !k || chars.slice(a, b).every(c => c.k === k);
  for (let i = a; i < b; i++) chars[i].k = off ? '' : k;
  el.innerHTML = html(join(chars));
  const find = (at: number): [Node, number] => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n = w.nextNode(), left = at; while (n) { const l = n.nodeValue!.length; if (left <= l) return [n, left]; left -= l; n = w.nextNode(); } return [el, el.childNodes.length]; };
  const x = document.createRange(); x.setStart(...find(a)); x.setEnd(...find(b)); sel.removeAllRanges(); sel.addRange(x);
  el.dispatchEvent(new Event('input', { bubbles: true })); return true;
};

// ── Pictures ────────────────────────────────────────────────────────────────
export const Picture: React.FC<{ p: string; label: string }> = ({ p, label }) => p.startsWith('data:image/') ? <img src={p} alt={label} /> : <svg viewBox="0 0 300 200" role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: PICTURES[p] || '<path d="M0 0h300v200H0z" fill="#ECEEF5"/>' }} />;
/** Makes a photo small enough to keep inside the lesson. */
export const readPicture = async (f: File): Promise<string> => {
  const b = await createImageBitmap(f), c = document.createElement('canvas'); c.width = 900; c.height = 600;
  const s = Math.max(900 / b.width, 600 / b.height), g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, 900, 600); g.imageSmoothingQuality = 'high';
  g.drawImage(b, (900 - b.width * s) / 2, (600 - b.height * s) / 3, b.width * s, b.height * s); b.close(); return c.toDataURL('image/jpeg', .8);
};

// ── The timeline ────────────────────────────────────────────────────────────
const NOW = 640, BLUE = '#1D4ED8', PINK = '#BE185D', ORANGE = '#B45309';
export const isMarker = (s: Shape) => s.k === 'point' || s.k === 'span' || s.k === 'start' || s.k === 'arrow';
const two = (s: Shape) => s.b !== undefined;
const colorOf = (s: Shape) => isMarker(s) ? ORANGE : s.k === 'long' || s.k === 'dots' ? BLUE : PINK;
const wave = (a: number, b: number, y: number) => { const n = Math.max(1, Math.round((b - a) / 20)), w = (b - a) / n; let d = `M${a} ${y}`; for (let i = 0; i < n; i++) d += `q${w / 2} ${i % 2 ? 13 : -13} ${w} 0`; return d; };
const cross = (x: number, y: number) => `M${x - 15} ${y - 15}l30 30M${x + 15} ${y - 15}l-30 30`;
/** Where the words of a shape go. Under the line they stay clear of Past, Now and Future. */
const place = (s: Shape): { x: number; y: number; start?: boolean } => {
  const mid = two(s) ? (s.a + s.b!) / 2 : s.a, x = s.lx ?? mid;
  if (s.k === 'point') return { x, y: 84 }; if (s.k === 'arrow') return { x, y: 90 }; if (isMarker(s)) return { x, y: 106 };
  if (s.row) return s.k === 'short' && s.lx === undefined ? { x: s.a + 30, y: 122, start: true } : { x, y: s.k === 'short' ? 84 : 88 };
  if (s.up) return s.k === 'short' && s.lx === undefined ? { x: s.a + 26, y: 138, start: true } : { x, y: 138 };
  if (s.lx !== undefined) return { x, y: 226 };
  const w = (s.t || '').length * 6.3 + 8; let c = mid;
  if (c - w < 676 && c + w > 604) c = c < NOW ? 600 - w : 680 + w;
  if (c + w > 868) c = Math.max(680 + w, 862 - w);
  if (c - w < 118) c = 122 + w;
  return { x: c, y: 226 };
};
const draw = (s: Shape) => {
  const y = s.row ? 112 : 170, b = s.b ?? s.a, base = { fill: 'none', stroke: colorOf(s), strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  switch (s.k) {
    case 'long': return <path d={wave(s.a, b, y)} {...base} strokeWidth="7" />;
    case 'dots': return <path d={`M${s.a} 170H${b}`} {...base} strokeWidth="7" strokeDasharray="1 16" />;
    case 'many': { const n = Math.max(1, Math.round((b - s.a) / 60)); return <path d={Array.from({ length: n + 1 }, (_, i) => cross(s.a + (b - s.a) * i / n, 170)).join('')} {...base} strokeWidth="8" />; }
    case 'short': return <path d={cross(s.a, y)} {...base} strokeWidth="8" />;
    case 'point': return <path d={`M${s.a} 100v92`} {...base} strokeWidth="5" strokeDasharray="3 10" />;
    case 'span': return <path d={`M${s.a} 142v-18H${b}v18`} {...base} strokeWidth="5" />;
    case 'start': return <><circle cx={s.a} cy="170" r="12" fill={ORANGE} /><path d={`M${s.a} 150v-26`} {...base} strokeWidth="5" /></>;
    case 'arrow': return <path d={`M${s.a} 112H${b}M${b - 12} 102l14 10-14 10`} {...base} strokeWidth="5" />;
  }
};
const KINDS: [string, () => Shape][] = [
  ['Long action', () => ({ k: 'long', a: 260, b: 440, t: 'was working' })], ['Short action', () => ({ k: 'short', a: 440, t: 'arrived' })], ['Repeated action', () => ({ k: 'many', a: 200, b: 500, t: 'worked' })], ['May continue', () => ({ k: 'dots', a: 456, b: 530 })],
  ['Moment', () => ({ k: 'point', a: 360, t: 'at 8 p.m.' })], ['Period', () => ({ k: 'span', a: 260, b: 440, t: 'for two years' })], ['Start', () => ({ k: 'start', a: 260, t: 'since 2024' })], ['Next step', () => ({ k: 'arrow', a: 400, b: 500, t: 'then' })],
];
export const Timeline: React.FC<{ shapes: Shape[]; show?: number; on?: (s: Shape[]) => void }> = ({ shapes, show = 2, on }) => {
  const [pick, setPick] = useState(-1), svg = useRef<SVGSVGElement>(null), drag = useRef<{ i: number; what: 'a' | 'b' | 'all' | 'lx'; from: number; s: Shape } | null>(null);
  const at = (e: React.PointerEvent) => { const m = svg.current!.getScreenCTM()!; return (e.clientX - m.e) / m.a; };
  const down = (i: number, what: 'a' | 'b' | 'all' | 'lx') => (e: React.PointerEvent) => { if (!on || e.button) return; e.stopPropagation(); svg.current!.setPointerCapture(e.pointerId); setPick(i); drag.current = { i, what, from: at(e), s: shapes[i] }; };
  const put = (i: number, n: Partial<Shape>) => on?.(shapes.map((s, j) => j === i ? { ...s, ...n } : s));
  const move = (e: React.PointerEvent) => {
    const g = drag.current; if (!g || !on) return;
    const d = Math.round((at(e) - g.from) / 10) * 10, s = g.s, keep = (x: number) => Math.min(950, Math.max(50, x)); if (!d && shapes[g.i] === s) return;
    if (g.what === 'lx') put(g.i, { lx: keep(place(s).x + d) });
    else if (g.what === 'a') put(g.i, { a: two(s) ? Math.min(keep(s.a + d), s.b! - 40) : keep(s.a + d) });
    else if (g.what === 'b') put(g.i, { b: Math.max(keep(s.b! + d), s.a + 40) });
    else { const w = two(s) ? s.b! - s.a : 0, a = Math.min(950 - w, Math.max(50, s.a + d)); put(g.i, { a, ...(two(s) ? { b: a + w } : {}), ...(s.lx === undefined ? {} : { lx: keep(s.lx + a - s.a) }) }); }
  };
  const cur = on ? shapes[pick] : undefined;
  return <div className={`ls-tl${on ? ' ed' : ''}`}>
    <svg ref={svg} viewBox="0 20 1000 220" role="img" aria-label="Timeline" onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onPointerDown={() => on && setPick(-1)}>
      <path d="M40 170H955M940 160l18 10-18 10" fill="none" stroke="#14182F" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /><path d={`M${NOW} 148v44`} stroke="#14182F" strokeWidth="4" />
      <g fontWeight="600" fontSize="26" textAnchor="middle"><text x={NOW} y="226" fill="#14182F">Now</text><text x="76" y="226" fill="#565D78">Past</text><text x="918" y="226" fill="#565D78">Future</text>
        {shapes.map((s, i) => { if (show < (isMarker(s) ? 2 : 1)) return null; const l = place(s), hit = s.k === 'point' || s.k === 'start' ? [s.a - 20, 92, 40, 54] : s.k === 'span' || s.k === 'arrow' ? [s.a - 8, 100, s.b! - s.a + 16, 44] : [s.a - 20, (s.row ? 112 : 170) - 22, (s.b ?? s.a) - s.a + 40, 44];
          return <g key={i} className="ls-in" opacity={cur && pick !== i ? .45 : 1}>
            {on && <rect x={hit[0]} y={hit[1]} width={hit[2]} height={hit[3]} fill="transparent" style={{ cursor: 'move' }} onPointerDown={down(i, 'all')} />}<g pointerEvents="none">{draw(s)}</g>
            {s.t && <text x={l.x} y={l.y} fill={colorOf(s)} textAnchor={l.start ? 'start' : 'middle'} style={on ? { cursor: 'ew-resize' } : undefined} onPointerDown={on ? down(i, 'lx') : undefined}>{s.t}</text>}</g>; })}
        {cur && <g fill="#fff" stroke="#4338CA" strokeWidth="4" style={{ cursor: 'ew-resize' }}>{(two(cur) ? ['a', 'b'] as const : ['a'] as const).map(w => <circle key={w} cx={cur[w]!} cy={cur.k === 'span' ? 124 : cur.k === 'arrow' || cur.row ? 112 : 170} r="11" onPointerDown={down(pick, w)} />)}</g>}
      </g></svg>
    {on && <div className="ls-tools">{cur ? <>
      {cur.k !== 'dots' && <input className="bd-in" aria-label="Words on the timeline" value={cur.t || ''} onChange={e => put(pick, { t: e.target.value })} />}
      {(cur.k === 'long' || cur.k === 'short') && <button type="button" className="bd-btn" onClick={() => put(pick, { row: !cur.row, up: false, lx: undefined })}>{cur.row ? 'Move to the line' : 'Move above the line'}</button>}
      {(cur.k === 'short' || cur.k === 'many' || cur.k === 'long') && !cur.row && <button type="button" className="bd-btn" onClick={() => put(pick, { up: !cur.up, lx: undefined })}>{cur.up ? 'Words below' : 'Words above'}</button>}
      <button type="button" className="bd-btn" onClick={() => { on(shapes.filter((_, j) => j !== pick)); setPick(-1); }}>Remove</button><button type="button" className="bd-btn main" onClick={() => setPick(-1)}>OK</button></>
      : <><span>Click a part to change it, or add:</span>{KINDS.map(([l, make]) => <button key={l} type="button" className="ls-add" onClick={() => { on([...shapes, make()]); setPick(shapes.length); }}>{l}</button>)}</>}</div>}
  </div>;
};

export const LESSON_CSS = `
.bd .ls-st { flex: 1; min-height: 0; overflow: auto; background: #fff; display: flex; flex-direction: column; align-items: center; justify-content: safe center; gap: clamp(10px, 2.6vh, 30px); padding: 14px 4vw; text-align: center; }
.bd .ls-top { gap: 12px; } .bd .ls-top .l { min-width: 0; } .bd .ls-top h2 { flex: 0 1 auto; font-size: 20px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bd .ls-foot { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 70px; padding: 10px 18px; background: #fff; border-top: 1px solid #E1E4ED; } .bd .ls-foot .bd-btn.main { min-width: 130px; }
.bd .ls-seg { display: flex; flex-wrap: wrap; justify-content: center; padding: 4px; border-radius: 12px; background: #ECEEF5; } .bd .ls-seg button { height: 40px; padding: 0 17px; border: 0; border-radius: 9px; background: none; color: #565D78; font-weight: 600; white-space: nowrap; } .bd .ls-seg button[aria-pressed=true] { background: #fff; color: #4338CA; box-shadow: 0 1px 3px rgba(20,24,47,.18); }
.bd .ls-big { font-size: clamp(25px, 3.1vw, 50px); font-weight: 600; line-height: 1.3; } .bd .ls-mid { font-size: clamp(20px, 2.1vw, 34px); line-height: 1.35; } .bd .ls-grey { color: #565D78; } .bd .ls-word { font-size: clamp(34px, 5vw, 84px); }
.bd .ls-txt { white-space: pre-wrap; } .bd .ls-s { color: #BE185D; } .bd .ls-c { color: #1D4ED8; } .bd .ls-t { color: #B45309; } .bd .ls-b { color: #7C2CC9; } .bd .ls-k { font-weight: 800; } .bd .ls-x { color: #B42318; text-decoration: line-through; }
.bd .ls-st > .ls-add, .bd .ls-st > .ls-seg, .bd .ls-st > .bd-btn { flex: none; }
.bd .ls-hide { visibility: hidden; } .bd .ls-in { animation: ls-in .35s ease; } @keyframes ls-in { from { opacity: 0; } }
.bd .ls-tl { width: 100%; max-width: min(1250px, 150vh); } .bd .ls-tl svg { display: block; width: 100%; height: auto; } .bd .ls-tl.ed svg { touch-action: none; user-select: none; -webkit-user-select: none; border-radius: 14px; background: #FAFAFD; }
.bd .ls-mk { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; } .bd .ls-mk button { min-width: 46px; height: 46px; padding: 0 18px; border: 2px solid #E8C48A; border-radius: 23px; background: #FFFBF2; color: #8A4B06; font-weight: 600; font-size: 18px; } .bd .ls-mk button[aria-pressed=true] { background: #B45309; border-color: #B45309; color: #fff; }
.bd .ls-q { display: grid; gap: clamp(6px, 1.2vh, 14px); justify-items: center; } .bd .ls-ans { margin-left: .4em; color: #08764F; font-weight: 700; } .bd .ls-lab { margin-right: .5em; color: #08764F; font-weight: 700; }
.bd .ls-strip { display: grid; gap: 14px; width: min(1400px, 92vw); } .bd .ls-strip > div { display: grid; gap: 8px; align-content: start; } .bd .ls-strip svg, .bd .ls-strip img { display: block; width: 100%; aspect-ratio: 3 / 2; object-fit: cover; border-radius: 12px; } .bd .ls-strip b { font-size: clamp(17px, 1.7vw, 27px); font-weight: 700; }
.bd .ls-two { display: grid; grid-template-columns: 1fr 1fr; gap: clamp(20px, 4vw, 70px); width: min(1300px, 92vw); } .bd .ls-two > div { display: grid; gap: 8px; align-content: start; padding: 18px; border: 1px solid #E1E4ED; border-radius: 16px; } .bd .ls-two .ls-big { font-size: clamp(26px, 3vw, 50px); }
.bd .ls-st table { border-collapse: collapse; } .bd .ls-st td { padding: clamp(5px, 1.1vh, 13px) clamp(10px, 1.8vw, 32px); border-top: 1px solid #E1E4ED; text-align: left; } .bd .ls-st tr:first-child td { border-top: 0; }
.bd .ls-pron { font-size: clamp(28px, 4vw, 66px); } .bd .ls-w { display: inline-flex; flex-direction: column; align-items: center; margin: 0 .13em; vertical-align: bottom; } .bd .ls-w.j { margin-left: -.13em; } .bd .ls-w i { width: .36em; height: .36em; margin-bottom: .12em; border-radius: 50%; } .bd .ls-w.on i { background: #14182F; } .bd .ls-w small { min-height: 1.5em; font-size: .5em; font-weight: 600; color: #7C2CC9; white-space: nowrap; }
.bd .ls-ends { display: flex; flex-wrap: wrap; justify-content: center; gap: clamp(14px, 4vw, 70px); }
.bd .ls-pr { display: grid; gap: clamp(8px, 1.9vh, 22px); text-align: left; } .bd .ls-pr em { font-style: normal; font-size: .8em; color: #565D78; } .bd .ls-gap { min-width: 4.6em; padding: 0 .25em; border: 0; border-bottom: 3px solid #4338CA; border-radius: 6px 6px 0 0; background: #F1F1FB; color: transparent; font-weight: 700; line-height: 1.25; } .bd .ls-gap.o { background: none; color: #08764F; }
.bd .ls-st.edit { justify-content: flex-start; padding-bottom: 60px; } .bd .ls-ed { display: inline-block; min-width: 1.6em; max-width: 100%; outline: 1.5px dashed #B9B5EE; outline-offset: 3px; border-radius: 3px; cursor: text; } .bd .ls-ed:hover { outline-color: #4338CA; } .bd .ls-ed:focus { outline: 2.5px solid #4338CA; } .bd .ls-ed:empty::before { content: attr(data-ph); color: #9AA1B8; font-weight: 500; }
.bd .ls-ed .ls-a { border-bottom: 3px solid #4338CA; background: #F1F1FB; color: #08764F; font-weight: 700; }
.bd .ls-add { display: inline-flex; align-items: center; height: 40px; padding: 0 14px; border: 1.5px dashed #A9A4F0; border-radius: 10px; background: #fff; color: #4338CA; font-size: 16px; font-weight: 600; white-space: nowrap; } .bd .ls-add:hover { background: #F4F3FE; }
.bd .ls-del { display: inline-grid; place-items: center; width: 34px; height: 34px; margin-left: 8px; padding: 0; border: 0; border-radius: 9px; background: none; color: #8A90A8; font-size: 22px; line-height: 1; vertical-align: middle; } .bd .ls-del:hover { background: #FBEAE8; color: #B42318; }
.bd .ls-tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; padding-top: 10px; font-size: 16px; color: #565D78; } .bd .ls-tools .bd-in { width: 260px; } .bd .ls-tools .bd-btn { height: 42px; color: #14182F; }
.bd .ls-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 10px; }
.bd .ls-cols { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; } .bd .ls-cols button { height: 42px; padding: 0 13px; border: 1px solid #CDD2E0; border-radius: 9px; background: #fff; font-size: 16px; font-weight: 600; } .bd .ls-cols button:hover:not(:disabled) { background: #F6F7FB; } .bd .ls-cols button:disabled { opacity: .4; } .bd .ls-cols button.ipa { min-width: 38px; padding: 0 8px; font-size: 19px; font-weight: 500; }
.bd .ls-pics { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 10px; } .bd .ls-pics button { padding: 4px; border: 2px solid transparent; border-radius: 12px; background: none; } .bd .ls-pics button:hover { border-color: #4338CA; } .bd .ls-pics svg { display: block; width: 100%; border-radius: 8px; }
.bd .ls-unit { display: flex; align-items: center; gap: 10px; color: #565D78; font-size: 16px; } .bd .ls-unit .bd-in { width: 90px; }
@media (max-height: 760px) { .bd .ls-tl { max-width: 108vh; } .bd .ls-st { gap: 9px; padding-top: 8px; padding-bottom: 8px; } .bd .ls-foot { min-height: 60px; padding: 7px 14px; } .bd .ls-st > .ls-seg button { height: 34px; } .bd .ls-st > .ls-mid, .bd .ls-st > .ls-ends { font-size: clamp(18px, 1.75vw, 26px); } .bd .ls-mk button { height: 40px; font-size: 16px; } }
@media (max-width: 1250px) { .bd .ls-seg button { padding: 0 11px; } .bd .ls-top .lb { display: none; } } @media (max-width: 800px) { .bd .ls-two { grid-template-columns: 1fr; } .bd .ls-top { height: auto; flex-wrap: wrap; padding: 8px 10px; } .bd .ls-top .ls-seg { order: 5; width: 100%; } }
@media (prefers-reduced-motion: reduce) { .bd .ls-in { animation: none; } }
`;
