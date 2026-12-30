// boardBig.tsx
// Bigger letters, and one thing alone on the screen: the same buttons for the crossword, the reading lesson, and speaking and writing.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

export const BIG_CSS = `
.bd .bb-z { display: flex; align-items: center; } .bd .bb-z .bd-tb { min-width: 42px; justify-content: center; } .bd .bb-z .bd-tb:disabled { opacity: .3; } .bd .bb-z i { font-style: normal; font-weight: 700; line-height: 1; } .bd .bb-z .pc { padding: 0 4px; font-size: 15px; font-variant-numeric: tabular-nums; }
.bd .bb-h { position: absolute; left: 50%; bottom: 22px; z-index: 28; transform: translateX(-50%); padding: 13px 22px; border-radius: 12px; background: #372EB0; box-shadow: 0 14px 34px -12px rgba(20,24,47,.5); color: #fff; font-size: 18px; font-weight: 600; white-space: nowrap; pointer-events: none; }
/* The crossword: the word that the class is doing, beside the grid. */
.bd .bb-o { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 14px; padding: 18px 26px 20px; } .bd .bb-on { flex: none; align-self: flex-start; padding: .15em .6em; border-radius: 10px; background: #4338CA; color: #fff; font-size: clamp(20px, 1.7vw, 34px); font-weight: 700; } .bd .bb-o.ok .bb-on { background: #006B2E; }
.bd .bb-ot { flex: 1; min-height: 0; overflow: auto; font-size: calc(clamp(20px, 1.6vw, 32px) * var(--f, 1)); font-weight: 600; line-height: 1.28; overflow-wrap: break-word; scrollbar-width: thin; } .bd .bb-ot small { color: #565D78; font-size: .7em; font-weight: 500; white-space: nowrap; }
.bd .bb-ow { flex: none; container-type: inline-size; } .bd .bb-ow > div { display: grid; gap: 1px; grid-template-columns: repeat(var(--n), minmax(0, 86px)); } .bd .bb-ow button { aspect-ratio: 1; display: grid; place-items: center; min-width: 0; padding: 0; border: 2px solid #59607C; border-radius: 5px; background: #fff; color: #14182F; font-size: calc(min(86px, 100cqw / var(--n)) * .62); font-weight: 700; line-height: 1; } .bd .bb-ow button.on { background: #FFE45C; border-color: #4338CA; } .bd .bb-ow button.bad { background: #FFDAD6; color: #B42318; text-decoration: line-through; } .bd .bb-o.ok .bb-ow button { background: #C4F5D3; color: #00521F; border-color: #006B2E; }
@media (max-width: 820px) { .bd .bb-z { display: none; } .bd .bb-h { font-size: 15px; white-space: normal; } }
`;
const SIZES = [1, 1.15, 1.3, 1.5, 1.75, 2, 2.4];
/** The size of the letters. It stays until you close the tab. keys = + and - work too (not where the class types letters). */
export const useSize = (store: string, keys = false) => {
  const [zoom, setZoom] = useState(() => { try { const n = Number(sessionStorage.getItem(store)); return SIZES.includes(n) ? n : 1; } catch { return 1; } });
  useEffect(() => { try { sessionStorage.setItem(store, String(zoom)); } catch { /* a private window */ } }, [zoom, store]);
  const size = (by: 1 | -1 | 0) => setZoom(z => by ? SIZES[Math.max(0, Math.min(SIZES.length - 1, SIZES.indexOf(z) + by))] : 1);
  useEffect(() => {
    if (!keys) return; const f = (e: KeyboardEvent) => { if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.bd-menu, .bd-back, .bd-tpop') || (e.target as HTMLElement)?.matches?.('input, textarea, select')) return; if (e.key === '+' || e.key === '=') size(1); else if (e.key === '-') size(-1); };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  }, [keys]);
  return { zoom, size };
};
export const SizeButtons: React.FC<{ s: ReturnType<typeof useSize> }> = ({ s: { zoom, size } }) => <div className="bb-z" role="group" aria-label="Size of the letters">
  <button type="button" className="bd-tb" disabled={zoom === 1} title="Smaller letters" aria-label="Smaller letters" onClick={e => { e.currentTarget.blur(); size(-1); }}><i style={{ fontSize: 15 }}>A</i></button>
  {zoom > 1 && <button type="button" className="bd-tb pc" title="Back to the normal size" onClick={() => size(0)}>{Math.round(zoom * 100)}%</button>}
  <button type="button" className="bd-tb" disabled={zoom === SIZES[SIZES.length - 1]} title="Bigger letters" aria-label="Bigger letters" onClick={e => { e.currentTarget.blur(); size(1); }}><i style={{ fontSize: 23 }}>A</i></button></div>;

export const Glass: React.FC<{ size?: number }> = ({ size = 22 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM15.500 15.500 20.500 20.500M10.500 8v5M8 10.500h5" /></svg>;
export const FocusButton: React.FC<{ on: boolean; onClick: () => void }> = ({ on, onClick }) => <button type="button" className={`bd-tb${on ? ' on' : ''}`} aria-pressed={on} aria-label="Focus" title={on ? 'Show the whole page again (Esc)' : 'Show one thing in big letters'} onClick={e => { e.currentTarget.blur(); onClick(); }}><Glass /><span className="lb">{on ? 'Whole page' : 'Focus'}</span></button>;
export const Hint: React.FC<{ children: React.ReactNode }> = ({ children }) => <div className="bb-h" role="status">{children}</div>;

/** The biggest letters that still fit in the box: --f says how much bigger. The A buttons then make them bigger than the box, and it scrolls.
    least = never smaller than this: a long list scrolls. */
export const grow = (e: HTMLElement, most: number, least = 0): number => {
  const set = (f: number) => e.style.setProperty('--f', f.toFixed(2)), fits = () => e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1; e.style.setProperty('--z', '1');
  let lo = least || 1, hi = most; set(hi); if (!fits()) { for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; set(m); if (fits()) lo = m; else hi = m; } set(lo); if (!least) for (let f = lo - .04; f > .69 && !fits(); f -= .04) set(f); }
  e.style.removeProperty('--z'); return Number(e.style.getPropertyValue('--f'));
};

/** One definition in very big letters, and its word in big squares. */
export const OneClue: React.FC<{ name: string; clue: React.ReactNode; letters: string[]; at: number; ok: boolean; bad: boolean[]; onPick: (k: number) => void }> = ({ name, clue, letters, at, ok, bad, onPick }) => {
  const box = useRef<HTMLDivElement>(null), [room, setRoom] = useState('');
  useEffect(() => { const e = box.current; if (!e) return; const o = new ResizeObserver(() => setRoom(`${e.clientWidth} ${e.clientHeight}`)); o.observe(e); return () => o.disconnect(); }, []);
  useLayoutEffect(() => { if (box.current) { grow(box.current, 2.8); box.current.scrollTop = 0; } }, [name, letters.length, room]);
  return <div className={`bb-o${ok ? ' ok' : ''}`}><b className="bb-on">{name}</b><div className="bb-ot" ref={box}>{clue}</div>
    <div className="bb-ow" style={{ '--n': letters.length } as React.CSSProperties}><div>{letters.map((c, k) => <button key={k} type="button" tabIndex={-1} aria-label={`Letter ${k + 1}${c ? `, ${c}` : ''}`} className={bad[k] ? 'bad' : k === at && !ok ? 'on' : ''} onClick={() => onPick(k)}>{c}</button>)}</div></div></div>;
};
