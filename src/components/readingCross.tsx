// readingCross.tsx
// The crossword as a step of the reading lesson: the grid, the clue that the class is doing, and the list of the clues.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActIcon } from './activityShell';
import { grow, OneClue } from './boardBig';
import { at, parts, size, squares } from './crosswordGrid';
import type { CrossDoc, Placed } from './crosswordGrid';
import { cells, side } from './crosswordPaper';

export const CROSS_CSS = `
.bd .rc { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0,1.12fr) minmax(0,1fr); } .bd .rc-r .rb-t { font-size: calc(clamp(18px, 1.35vw, 28px) * var(--z, 1)); line-height: 1.5; } .bd .rc-r .rb-in > h2:first-child { display: none; } .bd .rc-r .rb-in { padding: clamp(12px, 1.1vw, 22px) clamp(14px, 1.6vw, 32px) 40px clamp(10px, 1.1vw, 22px); } .bd .rc-r { container-type: inline-size; min-height: 0; display: flex; flex-direction: column; border-left: 1px solid #EEF0F6; } .bd .rc-r .rc-now { padding: 14px clamp(14px, 1.6vw, 32px) 12px; border-bottom: 1px solid #EEF0F6; } .bd .rc-l { min-height: 0; display: flex; flex-direction: column; }
.bd .rc-now { flex: none; display: flex; align-items: center; gap: .6em; min-height: 3.9em; padding: 14px clamp(18px, 2.3vw, 46px) 0; font-size: calc(clamp(19px, 1.5vw, 31px) * var(--z, 1)); font-weight: 600; line-height: 1.28; text-wrap: pretty; overflow-wrap: anywhere; } .bd .rc-now b { flex: none; padding: .18em .6em; border-radius: 10px; background: #4338CA; color: #fff; font-size: .8em; font-weight: 700; white-space: nowrap; } .bd .rc-now.ok b { background: #006B2E; } .bd .rc-now small { color: #565D78; font-size: .8em; font-weight: 500; white-space: nowrap; }
.bd .rc-g { flex: 1; min-height: 0; display: grid; place-items: safe center; overflow: auto; padding: 14px; } .bd .rc-g > div { position: relative; }
.bd .rc-g button { position: absolute; display: grid; place-items: center; padding: 0; border: 1.5px solid #59607C; border-radius: 0; background: #fff; color: #14182F; font-weight: 700; line-height: 1; } .bd .rc-g button.ok { color: #00521F; background: #C4F5D3; } .bd .rc-g button.w { background: #E3E0FC; } .bd .rc-g button.on { z-index: 1; background: #FFE45C; box-shadow: 0 0 0 2px #4338CA; } .bd .rc-g button.bad { background: #FFDAD6; color: #B42318; text-decoration: line-through; } .bd .rc-g button:focus-visible { outline: none; } .bd .rc-g u { position: absolute; left: 3px; top: 2px; color: #454B66; font-weight: 700; line-height: 1; text-decoration: none; }
.bd .rc-c { flex: 1; min-height: 0; overflow: auto; padding: 14px clamp(12px, 1.4vw, 26px) 20px; font-size: calc(clamp(17px, 1.2vw, 25px) * var(--z, 1) * var(--f, 1)); line-height: 1.3; scrollbar-width: thin; scrollbar-color: #CDD2E0 transparent; } .bd .rc-c h3 { margin: 0 0 .15em; padding: 0 .55em; color: #372EB0; font-size: 1em; font-weight: 700; } .bd .rc-c section + section { margin-top: .7em; } .bd .rc-c button { display: flex; gap: .5em; width: 100%; padding: .3em .55em; border: 0; border-radius: 10px; background: none; font-size: 1em; line-height: inherit; text-align: left; overflow-wrap: anywhere; } .bd .rc-c button:hover { background: #F6F7FB; } .bd .rc-c button.on { background: #EBE9FD; } .bd .rc-c b { flex: none; min-width: 1.5em; font-weight: 700; } .bd .rc-c span { flex: 1; } .bd .rc-c button.ok { color: #00521F; } .bd .rc-c svg { flex: none; margin-top: .1em; }
/* One thing alone: g = the grid, with the word that the class is doing, s = the definitions or the text. */
.bd .rc.s { grid-template-columns: minmax(0,1fr); grid-template-rows: minmax(0,1fr); } .bd .rc.s .rc-l { display: none; } .bd .rc.s .rc-r { border: 0; } .bd .rc.wide.g { grid-template-columns: minmax(0,1.6fr) minmax(0,1fr); } .bd .rc-k { flex: none; display: flex; align-items: center; flex-wrap: wrap; gap: 6px 14px; padding: 0 26px 16px; } .bd .rc.s .rc-now { font-size: calc(clamp(22px, 2.1vw, 42px) * var(--z, 1)); }
.bd .rc.s .rc-c { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 22em), 1fr)); gap: 0 1.6em; align-content: start; } .bd .rc.s .rc-c section { margin: 0; } .bd .rc.s .rb-t { font-size: calc(clamp(20px, 1.9vw, 38px) * var(--z, 1)); } .bd .rc-c em { margin-left: .5em; font-style: normal; font-weight: 700; }
.bd .pick .rc-l, .bd .pick .rc-r { cursor: zoom-in; } .bd .pick .rc-l > *, .bd .pick .rc-r > * { pointer-events: none; } .bd .pick .rc-l:hover, .bd .pick .rc-r:hover { outline: 5px solid #4338CA; outline-offset: -5px; background: #F1F0FD; }
@media (max-width: 820px) { .bd .rc { grid-template-columns: minmax(0,1fr); grid-template-rows: minmax(0,1.3fr) minmax(0,1fr); } .bd .rc-r { border-left: 0; border-top: 1px solid #EEF0F6; } }
`;

type Ent = Record<string, string>;
/** What the class wrote, and where it is. */
export const useCross = (d: CrossDoc | null | undefined) => {
  const [tab, setTab] = useState<'defs' | 'text'>('defs'), [lit, setLit] = useState(-1), [ent, setEnt] = useState<Ent>({}), [sel, setSel] = useState({ i: -1, pos: 0 }), [bad, setBad] = useState<Set<string>>(new Set()), [said, setSaid] = useState(''), past = useRef<Ent[]>([]);
  const g = useMemo(() => { if (!d?.lay.length) return null; const across = side(d, false), down = side(d, true); return { d, across, down, words: [...across, ...down], map: cells(d), dim: size(d.items, d.lay) }; }, [d]);
  const form = d ? JSON.stringify([d.lay, d.items.map(x => x.w)]) : '', was = useRef(form);   // another grid: the old letters do not belong there
  useEffect(() => { if (was.current && was.current !== form) { setEnt({}); setBad(new Set()); setSel({ i: -1, pos: 0 }); past.current = []; } was.current = form; }, [form]);
  if (!g) return null;
  const word = (x: Placed) => squares(g.d.items[x.i].w), now = g.words.find(x => x.p.i === sel.i) || g.words[0], p = now.p, w = word(p), pos = Math.min(sel.pos, w.length - 1), spot = at(p, pos);
  const right = (x: Placed, e = ent) => [...word(x)].every((c, k) => e[at(x, k)] === c);
  const write = (keys: string[], f: (n: number) => string) => {
    const n = { ...ent }; keys.forEach((k, i) => { const v = f(i); if (v) n[k] = v; else delete n[k]; }); past.current.push(ent); if (past.current.length > 200) past.current.shift();
    setEnt(n); setSaid(''); setBad(b => { const c = new Set(b); keys.forEach(k => c.delete(k)); return c; });
  };
  const move = (k: number) => setSel({ i: p.i, pos: Math.max(0, Math.min(w.length - 1, k)) });
  /** Goes to a word, to its first empty square. */
  const start = (x: Placed) => { setSaid(''); if (x.i !== p.i) setLit(-1); setSel({ i: x.i, pos: Math.max(0, [...word(x)].findIndex((_, q) => !ent[at(x, q)])) }); };
  /** Goes to a square. A second click on a crossing changes the direction. */
  const pick = (k: string, dir?: boolean) => {
    const m = g.d.lay.filter(x => [...word(x)].some((_, q) => at(x, q) === k)); if (!m.length) return; setSaid('');
    const to = dir !== undefined ? m.find(x => x.down === dir) || m[0] : k === spot && m.length > 1 ? m.find(x => x.i !== p.i)! : m.find(x => x.i === p.i) || m[0]; if (to.i !== p.i) setLit(-1);
    setSel({ i: to.i, pos: [...word(to)].findIndex((_, q) => at(to, q) === k) });
  };
  const step = (by: number) => start(g.words[(g.words.indexOf(now) + by + g.words.length) % g.words.length].p);
  const all = g.words.every(x => right(x.p));
  return {
    ...g, ent, setEnt, bad, said, now, p, w, pos, spot, word, right, start, pick, all, ok: right(p),
    /** Beside the grid: the definitions, or the text. */
    side: lit === p.i ? 'text' as const : tab, open: (t: 'defs' | 'text') => { setTab(t); setLit(-1); },
    /** The word is marked in the text. The definitions come back with the same button, or with the next word. */
    lit: lit === p.i, look: () => { if (lit === p.i) { setLit(-1); setTab('defs'); } else setLit(p.i); },
    /** The first letter that is missing or wrong, beginning where you are. */
    letter: () => { const l = [...w].map((_, k) => k), k = [...l.slice(pos), ...l.slice(0, pos)].find(k => ent[at(p, k)] !== w[k]); if (k === undefined) return; write([at(p, k)], () => w[k]); move(k + 1); }, whole: () => write([...w].map((_, k) => at(p, k)), k => w[k]),
    /** The next word that is not right yet. */
    onward: () => { const i = g.words.indexOf(now), l = [...g.words.slice(i + 1), ...g.words.slice(0, i)].find(x => !right(x.p)); if (l) start(l.p); },
    check: () => { const b = new Set<string>(); g.map.forEach((c, k) => { if (ent[k] && ent[k] !== c.ch) b.add(k); }); setBad(b); setSaid(b.size ? `${b.size} ${b.size === 1 ? 'letter is' : 'letters are'} wrong` : all ? 'All correct' : Object.keys(ent).length ? 'No mistakes so far' : 'The grid is still empty'); },
    clear: () => { past.current = []; setTab('defs'); setLit(-1); setEnt({}); setBad(new Set()); setSaid(''); setSel({ i: -1, pos: 0 }); }, undo: () => { const e = past.current.pop(); if (e) { setEnt(e); setBad(new Set()); setSaid(''); } },
    /** The keyboard writes in the grid. True when the key was for the crossword. */
    key: (e: KeyboardEvent): boolean => {
      const c = e.key.length === 1 && e.key !== ' ' ? squares(e.key) : '', [r, q] = spot.split(',').map(Number);
      if (c.length === 1) { if (!e.repeat) { write([spot], () => c); move(pos + 1); } }
      else if (e.key === 'Backspace') { const k = ent[spot] ? pos : Math.max(0, pos - 1); if (ent[at(p, k)]) write([at(p, k)], () => ''); move(k); }
      else if (e.key === 'Delete') { if (ent[spot]) write([spot], () => ''); }
      else if (/^Arrow/.test(e.key)) { const v = /Up|Down/.test(e.key), by = /Right|Down/.test(e.key) ? 1 : -1, to = v ? `${r + by},${q}` : `${r},${q + by}`; if (g.map.has(to)) pick(to, v); }
      else if (e.key === 'Enter' || e.key === 'Tab') step(e.shiftKey ? -1 : 1);
      else return false; return true;
    },
  };
};
export type CrossState = NonNullable<ReturnType<typeof useCross>>;

/** The grid never moves. The definition that the class is doing stays at the top of the right side; under it are all the definitions, or the text. */
export const Cross: React.FC<{ x: CrossState; /** The text of the lesson, with the tools. */ children: React.ReactNode; zoom: number; /** The grid (g) or the other side (s) alone. */ big?: 'g' | 's' }> = ({ x, children, zoom, big: one }) => {
  const [room, setRoom] = useState([0, 0]), box = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null), [H, W] = x.dim, text = x.side === 'text', big = one === 'g' && x.lit ? 's' : one;   // a word that is shown in the text: the text comes, then the grid again
  useLayoutEffect(() => { const b = box.current!, see = () => setRoom([b.offsetWidth, b.offsetHeight]);   // with the scroll bars: a scroll bar must not change the squares
    see(); const o = new ResizeObserver(see); o.observe(b); if (b.parentElement?.parentElement) o.observe(b.parentElement.parentElement); return () => o.disconnect(); }, []);
  useLayoutEffect(() => { const e = list.current; if (!e) return; if (big === 's') { grow(e, 3, 1.3); return; } e.style.setProperty('--f', '1'); if (zoom > 1.01) return; for (let f = .96; f > .77 && e.scrollHeight > e.clientHeight + 1; f -= .04) e.style.setProperty('--f', f.toFixed(2)); }, [room, text, zoom, x.d, x.ent, big]);
  useEffect(() => { list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }, [x.p.i, text, big, zoom]);
  useEffect(() => { if (big === 'g') box.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [x.spot, big, zoom]);
  const s = Math.max(22, Math.min(big === 'g' ? 130 : 78, Math.floor((room[0] - 32) / W), Math.floor((room[1] - 32) / H))) * (big === 'g' ? Math.max(1, zoom) : 1), mine = new Set([...x.w].map((_, k) => at(x.p, k))), good = new Set(x.words.flatMap(y => x.right(y.p) ? [...x.word(y.p)].map((_, k) => at(y.p, k)) : []));
  const clue = (i: number) => x.d.items[i].c.trim() || 'No clue yet';
  // Clicks never put the keyboard on a button, so Enter always goes to the next word.
  const many = <small>{parts(x.d.items[x.p.i].w).trim() || `(${x.w.length} letters)`}</small>, Now = <p className={`rc-now${x.ok ? ' ok' : ''}`}><b>{x.now.n} {x.p.down ? 'down' : 'across'}</b><span>{clue(x.p.i)} {many}</span></p>;
  return <div className={`rc ${big ?? ''}${W > H * 1.25 ? ' wide' : ''}`} onMouseDown={e => { if ((e.target as HTMLElement).closest('button')) e.preventDefault(); }}>
    <div className="rc-l">
      <div className="rc-g" ref={box}><div style={{ width: W * s + 1.5, height: H * s + 1.5 }}>{[...x.map].map(([k, c]) => { const [r, q] = k.split(',').map(Number); return <button key={k} type="button" tabIndex={-1} aria-label={`Row ${r + 1}, column ${q + 1}${x.ent[k] ? `, ${x.ent[k]}` : ''}`} className={x.bad.has(k) ? 'bad' : k === x.spot ? 'on' : mine.has(k) ? 'w' : good.has(k) ? 'ok' : ''} style={{ left: q * s, top: r * s, width: s + 1.5, height: s + 1.5, fontSize: s * .56 }} onClick={() => x.pick(k)}>{x.ent[k] || ''}{c.n && <u style={{ fontSize: Math.max(9, s * .26) }}>{c.n}</u>}</button>; })}</div></div></div>
    <div className="rc-r">{big === 'g' ? <><OneClue name={`${x.now.n} ${x.p.down ? 'down' : 'across'}`} clue={<>{clue(x.p.i)} {many}</>} letters={[...x.w].map((_, k) => x.ent[at(x.p, k)] || '')} bad={[...x.w].map((_, k) => x.bad.has(at(x.p, k)))} at={x.pos} ok={x.ok} onPick={k => x.pick(at(x.p, k), x.p.down)} /><div className="rc-k"><button type="button" className="bd-btn" onClick={x.check}>Check the letters</button><span className="rb-said" role="status">{x.said}</span></div></> : <>{(big !== 's' || text) && Now}{text ? children : <div className="rc-c" ref={list} aria-label="Clues">{[x.across, x.down].map((l, i) => l.length > 0 && <section key={i}><h3>{i ? 'Down' : 'Across'}</h3>{l.map(y => { const ok = x.right(y.p); return <button key={y.p.i} type="button" tabIndex={-1} className={`${y.p.i === x.p.i ? 'on' : ''}${ok ? ' ok' : ''}`} onClick={() => x.start(y.p)}><b>{y.n}</b><span>{clue(y.p.i)}{big === 's' && ok && <em>{x.d.items[y.p.i].w}</em>}</span>{ok && <ActIcon name="done" size={20} />}</button>; })}</section>)}</div>}</>}</div>
  </div>;
};
