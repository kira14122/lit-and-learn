// GuidedPlay.tsx
// The grammar or vocabulary lesson on the TV. First the class works on paper: alone, then with a partner. Then you correct together:
// the same parts and numbers as on the worksheet, one answer at a time.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { boxName, forNotes, guidedFonts, lettered, longest, talkLine } from './guidedPaper';
import { markOf, plainOf, ready, sentence, sheetName, SHEETS, timeSvg, timeWord, WHICH, wholeOf, wordOf } from './guidedLesson';
import type { Cell, GuidedDoc, Ready, Which } from './guidedLesson';
import { MarkBar, MarkLayer } from './guidedMarks';
import type { GuidedMarks } from './guidedMarks';

export const GUIDED_PLAY = `
.bd .gp { flex: 1; min-height: 0; display: grid; grid-template-rows: minmax(0,1fr) auto; background: #fff; } .bd .gp-s { min-height: 0; overflow: auto; padding: 22px max(24px, 3.4vw); } .bd .gp-b { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 11px 22px; border-top: 1px solid #E1E4ED; } .bd .gp-b .bd-btn { min-width: 122px; height: 50px; font-size: 18px; } .bd .gp-b .quiet { border-color: transparent; color: #565D78; font-weight: 500 !important; }
.bd .gp-n { display: flex; gap: 4px; margin-left: 10px; } .bd .gp-n button { flex: none; width: 40px; height: 40px; padding: 0; border: 0; border-radius: 50%; background: none; color: #565D78; font-size: 17px; font-weight: 600; } .bd .gp-n button:hover { background: #ECEEF5; } .bd .gp-n button[aria-current] { background: #14182F; color: #fff; } .bd .gp-n button.ok::after { content: ''; display: block; width: 5px; height: 5px; margin: -2px auto -3px; border-radius: 50%; background: #08764F; } .bd .gp-n button.ok[aria-current]::after { background: #7FE0B6; }
.bd .gp-w { display: grid; gap: 1.4em; justify-items: center; align-content: center; min-height: 100%; font-size: clamp(20px, 1.9vw, 38px); } .bd .gp-w h1 { font-size: 1.5em; text-align: center; } .bd .gp-w ol { display: grid; gap: .3em; margin: 0; padding: 0; list-style: none; } .bd .gp-w li button { display: flex; align-items: center; gap: .7em; width: 100%; padding: .32em 1em .32em .5em; border: 2px solid transparent; border-radius: .6em; background: none; color: #565D78; font-weight: 500; text-align: left; } .bd .gp-w li b { display: grid; place-items: center; width: 1.75em; height: 1.75em; border-radius: 50%; background: #ECEEF5; font-size: .82em; font-weight: 600; } .bd .gp-w li.on button { border-color: #4338CA; color: #14182F; font-weight: 700; } .bd .gp-w li.on b { background: #4338CA; color: #fff; }
.bd .gp-t { display: flex; align-items: center; gap: .5em; } .bd .gp-t button { width: 1.9em; height: 1.9em; padding: 0; border: 1.5px solid #CDD2E0; border-radius: .5em; background: #fff; font-size: .85em; } .bd .gp-t button:hover { background: #F6F7FB; } .bd .gp-t .t { width: auto; height: auto; padding: .08em .5em; font-size: 1.8em; font-weight: 700; font-variant-numeric: tabular-nums; } .bd .gp-t .t.end { border-color: #B42318; color: #B42318; } .bd .gp-t small { margin-left: .5em; color: #565D78; font-size: .4em; font-weight: 600; vertical-align: middle; }
.bd .gp-p { display: grid; gap: 1em; align-content: start; max-width: 62em; margin: 0 auto; line-height: 1.4; } .bd .gp-p > h2 { font-size: 1.25em; } .bd .gp-p > div { display: grid; gap: .75em; align-content: start; } .bd .gp-p.two { grid-template-columns: repeat(2, minmax(0,1fr)); column-gap: 2.4em; max-width: none; } .bd .gp-p.two > h2 { grid-column: 1 / -1; } .bd .gp-p .qs, .bd .gp-p .ls { gap: .42em; } .bd .gp-p.two .rl { grid-template-columns: minmax(0,1fr); gap: .3em; } .bd .gp-p.two .ps { gap: .6em 1.2em; } .bd .gp-p .ps > div { grid-template-columns: minmax(0,1fr); gap: .2em; } .bd .gp-p .wr > li { gap: .5em; } .bd .gp-p .wr > li > i { border-color: #B9BECB; } .bd .gp-p .ta td { height: 2.2em; }
.bd .gp-p b.b { color: #6426C2; } .bd .gp-p b.s { color: #AE4406; } .bd .gp-p button { font-size: inherit; line-height: 1.25; } .bd .gp-o { display: inline-flex; flex-wrap: wrap; gap: .3em; margin: 0 .12em; vertical-align: baseline; } .bd .gp-o button { padding: .04em .55em; border: 1.5px solid #B9BECB; border-radius: .45em; background: #fff; font-weight: 700; } .bd .gp-o button:hover { border-color: #111; } .bd .gp-o .yes, .bd .gp-o .yes:hover { border-color: var(--a3); background: var(--a1); color: var(--a2); } .bd .gp-o .yes.now, .bd .gp-o .yes.now:hover { border-color: var(--n3); background: var(--n1); color: var(--n2); } .bd .gp-o .no, .bd .gp-o .no:hover { border-color: #D92D20; background: #FFDAD6; color: #B42318; font-style: normal; text-decoration: line-through; } .bd .gp-o .off { opacity: .35; }
.bd .gp-g { max-width: 100%; padding: 0 .3em; border: 0; border-bottom: 2px solid #111; background: none; color: var(--a2); font-weight: 700; text-align: center; } .bd .gp-g:hover { background: #F1F3F8; }
.bd { --a1: #C4F5D3; --a2: #00521F; --a3: #00843A; --n1: #006B2E; --n2: #fff; --n3: #006B2E; }
/* Green is right, red is wrong. The colors of the right answers: a = shown before, n = shown last (1 background, 2 letters, 3 line). The last one is the strongest, so the class sees where you are. */
.bd .gp-g.on, .bd .gp-g.on:hover { border-radius: .18em .18em 0 0; border-bottom-color: var(--a3); background: var(--a1); } .bd .gp-g.now, .bd .gp-g.now:hover { border-bottom-color: var(--n3); background: var(--n1); color: var(--n2); } .bd .gp-g > span.h { visibility: hidden; }
.bd .gp-p .abc { display: flex; flex-wrap: wrap; gap: .3em .7em; margin-top: .2em; } .bd .gp-p .abc button { max-width: 100%; text-align: left; display: flex; align-items: center; gap: .45em; padding: .05em .7em .05em .35em; border: 1.5px solid #CDD2E0; border-radius: .45em; background: #fff; font-weight: 600; } .bd .gp-p .abc button:hover { border-color: #111; } .bd .gp-p .abc i { min-width: 1.1em; color: #565D78; font-size: .85em; font-style: normal; text-align: center; } .bd .gp-p .abc .yes, .bd .gp-p .abc .yes:hover { border-color: var(--a3); background: var(--a1); color: var(--a2); } .bd .gp-p .abc .yes.now, .bd .gp-p .abc .yes.now:hover { border-color: var(--n3); background: var(--n1); color: var(--n2); } .bd .gp-p .abc .yes i { color: inherit; } .bd .gp-p .abc .no, .bd .gp-p .abc .no:hover { border-color: #D92D20; background: #FFDAD6; color: #B42318; text-decoration: line-through; } .bd .gp-p .abc .off { opacity: .4; }
.bd .gp-p .qs.c2, .bd .gp-p .qs.ab3 { gap: .55em 2.2em; } .bd .gp-p .qs.c2 { grid-template-columns: repeat(2, minmax(0,1fr)); grid-auto-flow: column; } .bd .gp-p .qs.tq { gap: .8em; } .bd .gp-p .tq2 { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 2.2em; } .bd .gp-p .fl > span:last-child > .gp-g { display: block; margin-top: .12em; text-align: left; }
.bd .gp-p .sw button { padding: 0 .1em; border: 0; border-radius: .3em; background: none; font-weight: 700; } .bd .gp-p .sw button:hover { background: #E4E3FB; } .bd .gp-p .sw button.x { opacity: .3; text-decoration: line-through; } .bd .gp-p .gst .gp-g { display: block; width: 100%; margin: .18em 0 .3em; text-align: left; }
.bd .gp-p .wl .gp-g { min-width: 100% !important; text-align: left; font-weight: 600; } .bd .gp-p .wl a { color: #111; text-decoration: underline; text-decoration-color: #B9BECB; text-decoration-thickness: 2px; text-underline-offset: .2em; } .bd .gp-p .wl a:hover { color: #4338CA; text-decoration-color: #4338CA; }
.bd .gp-p .bk { display: grid; gap: .75em; align-content: start; } .bd .gp-p .bk.off, .bd .gp-p > div.off { display: none; } .bd .gp-p.two.fo, .bd .gp-p.two[data-one] { grid-template-columns: minmax(0,1fr); } .bd .gp-p.fo .ps { max-width: 27em; } .bd .gp-p[data-one] .ps { max-width: 22em; } .bd .gp-p[data-slim] :is(.tq2, .mt, .qs.c2) { grid-template-columns: minmax(0,1fr); } .bd .gp-p[data-slim] .qs.c2 { grid-auto-flow: row; grid-template-rows: none !important; } .bd .gp-p[data-slim] .wl td:first-child { width: auto; white-space: normal; }
.bd .gp-s.pick .bk { cursor: zoom-in; border-radius: .2em; } .bd .gp-s.pick .bk *, .bd .gp-s.pick .gt * { pointer-events: none; } .bd .gp-s.pick .bk:hover { outline: 4px solid #4338CA; outline-offset: .3em; background: #F6F5FF; } .bd .gp-h { padding: 9px 18px; border-radius: 10px; background: #F1F0FD; color: #372EB0; font-weight: 600; }
.bd .gp-z { display: flex; align-items: center; } .bd .gp-z .bd-tb { min-width: 42px; justify-content: center; } .bd .gp-z .bd-tb:disabled { opacity: .3; } .bd .gp-z i { font-style: normal; font-weight: 700; line-height: 1; } .bd .gp-z .pc { padding: 0 4px; font-size: 15px; font-variant-numeric: tabular-nums; }
@media (max-width: 1100px) { .bd .gp-z .bd-tb { min-width: 34px; padding: 0 5px; } .bd .gp-n { gap: 0; margin-left: 2px; } .bd .gp-n button { width: 34px; height: 34px; } } @media (max-width: 900px) { .bd .gp-z { display: none; } }
@media (max-width: 820px) { .bd .gp-p.two { grid-template-columns: minmax(0,1fr); } .bd .gp-b .bd-btn { min-width: 84px; padding: 0 12px; } } @media (max-height: 760px) { .bd .gp-b { padding-block: 6px; } .bd .gp-b .bd-btn { height: 42px; } .bd .gp-s { padding-block: 14px; } }
`;
const STEPS = ['Work on your own', 'Compare with your partner', 'Check together'];
type State = { w: Which; /** -1 = the class works on paper. */ at: number; step: number; got: Record<string, number>; /** The answer that you showed last. */ now?: string; /** What the answers of each part looked like. */ was?: Record<string, number> };

const FLAT = (w: Which) => w === 's' || w === 'l';
/** From the list: the lesson opens with this worksheet. If the class was already in it, it goes on where it was. The answers stay. */
export const startWith = (id: string, w: Which): void => {
  const KEY = `ll_guided_${id}`;
  try { const x = JSON.parse(sessionStorage.getItem(KEY) || 'null') as State | null; if (x?.w === w && Number.isInteger(x.at)) return; sessionStorage.setItem(KEY, JSON.stringify({ ...x, got: x?.got ?? {}, now: undefined, w, at: FLAT(w) ? 0 : -1, step: 0 })); } catch { /* a private window: the lesson opens at the beginning */ }
};
export const useGuided = (d: GuidedDoc | undefined, id: string) => {
  const KEY = `ll_guided_${id}`, has = (v: Which) => !!d && d[v].length > 0, one = (): Which => SHEETS.find(has) ?? 'd', first = (): State => ({ w: one(), at: -1, step: 0, got: {} });
  const [s, set] = useState<State>(() => { try { const x = id && JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (x && SHEETS.includes(x.w) && Number.isInteger(x.at) && x.got) return { ...first(), ...x }; } catch { /* a private window */ } return first(); });
  useEffect(() => { if (id) try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch { /* a private window */ } }, [s, KEY, id]);
  const w: Which = d && !has(s.w) ? one() : s.w, parts = d ? d[w] : [], at = Math.min(FLAT(w) ? Math.max(0, s.at) : s.at, parts.length - 1);
  const all = useMemo(() => d ? { d: d.d.map((_, i) => ready(d, 'd', i)), p: d.p.map((_, i) => ready(d, 'p', i)), s: d.s.map((_, i) => ready(d, 's', i)), l: d.l.map((_, i) => ready(d, 'l', i)) } : { d: [], p: [], s: [], l: [] }, [d]);
  // You changed a part after class: its old marks go away, the others stay.
  useEffect(() => {
    if (!d) return; const is: Record<string, number> = {}; for (const v of SHEETS) all[v].forEach((r, i) => { is[`${v}${i}`] = markOf(r); });
    set(x => { const was = x.was, keys = Object.keys(is); if (was && keys.length === Object.keys(was).length && keys.every(k => was[k] === is[k])) return x; return { ...x, was: is, got: was ? Object.fromEntries(Object.entries(x.got).filter(([k]) => { const p = k.split('.')[0]; return p in is && was[p] === is[p]; })) : x.got }; });
  }, [all]);
  const P: Ready | null = at < 0 ? null : all[w][at], right = (p: Ready, n: number) => { const a = p.ans[n]; return 'gap' in a ? 1 : a.a; }, left = (v: Which, i: number) => all[v][i].ans.findIndex((_, n) => s.got[`${v}${i}.${n}`] !== right(all[v][i], n));
  const [time, setTime] = useState(WHICH[w].mins[0] * 60), [run, setRun] = useState(false), end = useRef(0);
  const clock = (v: Which, step: number) => { setRun(false); setTime((WHICH[v].mins[step] ?? 0) * 60); };
  useEffect(() => { if (!run) return; end.current = Date.now() + time * 1000; const t = setInterval(() => { const n = Math.max(0, Math.round((end.current - Date.now()) / 1000)); setTime(n); if (!n) setRun(false); }, 250); return () => clearInterval(t); }, [run]);
  const more = (n: number) => { end.current += n * 1000; setTime(t => Math.max(0, Math.min(5940, t + n))); };
  /** Speaking and the word list have no work on paper first. */
  const open = (v: Which, i = FLAT(v) ? 0 : -1, step = 0) => { set(x => ({ ...x, now: undefined, w: v, at: i, step: i < 0 ? step : 2 })); clock(v, i < 0 ? step : 0); };
  const tap = (n: number, v = 1) => set(x => { const got = { ...x.got }, k = `${w}${at}.${n}`; const off = got[k] === v; if (off) delete got[k]; else got[k] = v; return { ...x, got, now: off ? undefined : k }; });
  const show = (on: boolean) => P && set(x => { const got = { ...x.got }; P.ans.forEach((_, n) => { if (on) got[`${w}${at}.${n}`] = right(P, n); else delete got[`${w}${at}.${n}`]; }); return { ...x, got, now: undefined }; });
  const todo = P ? left(w, at) : -1, other: Which | null = SHEETS.slice(SHEETS.indexOf(w) + 1).find(has) ?? null, before: Which | null = SHEETS.slice(0, SHEETS.indexOf(w)).filter(has).pop() ?? null, last = at === parts.length - 1 && todo < 0 && !other;
  const next = () => { if (!P) { if (s.step === 0) open(w, -1, 1); else open(w, 0); } else if (todo >= 0) tap(todo, right(P, todo)); else if (at < parts.length - 1) open(w, at + 1); else if (other) open(other); };
  const back = () => {
    if (!P) { if (s.step) open(w); else if (before) open(before, d![before].length - 1); return; }
    const done = P.ans.map((_, n) => n).filter(n => s.got[`${w}${at}.${n}`] !== undefined).pop(); if (done !== undefined && todo >= 0) { set(x => { const got = { ...x.got }; delete got[`${w}${at}.${done}`]; return { ...x, got, now: undefined }; }); return; }
    if (at) open(w, at - 1); else if (!FLAT(w)) open(w, -1, 1); else if (before) open(before, d![before].length - 1);
  };
  return { d, s, w, at, P, parts, near: (i: number): Ready | undefined => all[w][i], todo, last, start: !P && !s.step && !before, none: FLAT(w) && !at && !before, time, run, setRun, more, clock, open, tap, show, next, back, done: (i: number) => all[w][i].ans.length > 0 && left(w, i) < 0, restart: () => { set(x => ({ ...first(), was: x.was })); clock(first().w, 0); } };
};
export type Guided = ReturnType<typeof useGuided>;

const MATERIAL = ['story', 'list', 'table', 'time'], TASKS = ['q', 'abc', 'rule', 'match', 'sort', 'write'];
/** The page in pieces: an instruction with the thing that belongs to it. two = what students read stands on the left, what they answer on the right. */
const layoutOf = (P: Ready, w: Which): { asks: number; two: boolean; groups: number[][] } => {
  // The instruction stands above its questions, not at the end of the other column.
  let asks = P.b.findIndex(b => b.l.some(l => l.some(c => c.some(x => x.t === 'a')))); while (asks > 1 && P.b[asks - 1].k === 'say') asks--;
  const two = w !== 's' && asks > 0 && P.b.slice(0, asks).some(b => MATERIAL.includes(b.k) && b.l.length + (b.k === 'time' ? 2 : 0) > 1), groups: number[][] = [];
  P.b.forEach((b, i) => { const g = groups[groups.length - 1], full = !!g?.some(j => !['say', 'help', 'note'].includes(P.b[j].k)), after = !!g && b.k === 'say' && P.b[i - 1].k !== 'say'; if (!g || after || TASKS.includes(b.k) && full || two && i === asks) groups.push([i]); else g.push(i); });
  return { asks, two, groups };
};
/** The group with this answer. */
const groupWith = (P: Ready, groups: number[][], n: number) => groups.findIndex(g => g.some(i => P.b[i].l.some(l => l.some(c => c.some(x => x.t === 'a' && x.n === n)))));

const SIZES = [1, 1.15, 1.3, 1.5, 1.75, 2, 2.4];
/** Bigger letters for the back of the room, and one thing alone on the screen. k = the part that is open. */
export const useBig = (k: string) => {
  const [zoom, setZoom] = useState(() => { try { const n = Number(sessionStorage.getItem('ll_guided_zoom')); return SIZES.includes(n) ? n : 1; } catch { return 1; } }), [at, setAt] = useState<{ k: string; g: number } | null>(null), on = at?.k === k ? at.g : null;
  useEffect(() => { try { sessionStorage.setItem('ll_guided_zoom', String(zoom)); } catch { /* a private window */ } }, [zoom]);
  // You opened another part with its number: the whole page. After the first screen (k ends with -1), the big letters begin again at the first thing.
  useEffect(() => { setAt(a => !a || a.k === k ? a : k.endsWith('-1') && a.g >= 0 ? a.k[0] === k[0] ? { ...a, g: 0 } : a : null); }, [k]);
  /** -1 = the whole page. pick = you are choosing the thing. */
  return { zoom, size: (by: 1 | -1 | 0) => setZoom(z => by ? SIZES[Math.max(0, Math.min(SIZES.length - 1, SIZES.indexOf(z) + by))] : 1), pick: on === -1, focus: on ?? -1, choose: () => setAt({ k, g: -1 }), set: (g: number, /** Another part, that opens at the same moment. */ part = k) => setAt({ k: part, g }), whole: () => setAt(null) };
};
export type Big = ReturnType<typeof useBig>;
export const BigButtons: React.FC<{ b: Big; p: Guided }> = ({ b, p }) => { const n = p.P ? layoutOf(p.P, p.w).groups.length : 0, on = b.pick || b.focus >= 0 && b.focus < n, one = n < 2;
  return <><button type="button" className={`bd-tb${on ? ' on' : ''}`} aria-pressed={on} aria-label="Focus" title={on ? 'Show the whole page again (Esc)' : 'Show one thing in big letters'} onClick={e => { e.currentTarget.blur(); if (on) b.whole(); else if (one) b.set(0); else b.choose(); }}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM15.500 15.500 20.500 20.500M10.500 8v5M8 10.500h5" /></svg><span className="lb">{on ? 'Whole page' : 'Focus'}</span></button>
    <div className="gp-z" role="group" aria-label="Size of the letters"><button type="button" className="bd-tb" disabled={b.zoom === 1} title="Smaller letters (-)" aria-label="Smaller letters" onClick={e => { e.currentTarget.blur(); b.size(-1); }}><i style={{ fontSize: 15 }}>A</i></button>{b.zoom > 1 && <button type="button" className="bd-tb pc" title="Back to the normal size" onClick={() => b.size(0)}>{Math.round(b.zoom * 100)}%</button>}<button type="button" className="bd-tb" disabled={b.zoom === SIZES[SIZES.length - 1]} title="Bigger letters (+)" aria-label="Bigger letters" onClick={e => { e.currentTarget.blur(); b.size(1); }}><i style={{ fontSize: 23 }}>A</i></button></div></>; };

/** In the bar at the top: the worksheets, and the numbers of the parts. */
export const GuidedBar: React.FC<{ p: Guided }> = ({ p }) => <>{p.d && SHEETS.filter(w => p.d![w].length).length > 1 && <div className="bd-views" role="group" aria-label="Worksheet">{SHEETS.filter(w => p.d![w].length).map(w => <button key={w} type="button" aria-pressed={p.w === w} onClick={() => p.open(w)}>{sheetName(p.d!.kind, w)}</button>)}</div>}
  {(p.parts.length > 1 || p.parts.length === 1 && !FLAT(p.w)) && <nav className="gp-n" aria-label="Parts">{p.parts.map((x, i) => <button key={i} type="button" className={p.done(i) ? 'ok' : ''} title={x.name} aria-label={`${WHICH[p.w].part} ${i + 1}: ${x.name}`} aria-current={i === p.at ? 'step' : undefined} onClick={() => p.open(p.w, i)}>{i + 1}</button>)}</nav>}</>;

const cambridge = (w: string) => `https://dictionary.cambridge.org/search/direct/?datasetsearch=english&q=${encodeURIComponent(w.trim().toLowerCase())}`;
export const GuidedPlay: React.FC<{ p: Guided; title: string; m: GuidedMarks; b: Big }> = ({ p, title, m, b: big }) => {
  const body = useRef<HTMLDivElement>(null), { P, w, at, s } = p, { zoom, focus: seen, pick } = big, L = useMemo(() => P && layoutOf(P, w), [P, w]), focus = L && seen < L.groups.length ? seen : -1, two = !!L?.two && focus < 0;
  /** One thing on the screen: Next and Back go from one thing to the next one, in the order of the page, and then to the next part. The letters stay big and the answers stay. */
  const one = !!P && !!L && focus >= 0, open = P && one ? P.ans.findIndex((a, n) => groupWith(P, L!.groups, n) === focus && s.got[`${w}${at}.${n}`] !== ('gap' in a ? 1 : a.a)) : -1, further = one && focus < L!.groups.length - 1, before = one && (focus > 0 || at > 0), end = p.last && !further;
  const next = () => {
    if (!P || !L || !one) { p.next(); return; } if (open >= 0) { const a = P.ans[open]; p.tap(open, 'gap' in a ? 1 : a.a); return; } if (further) { big.set(focus + 1); return; }
    if (p.todo >= 0) { big.set(groupWith(P, L.groups, p.todo)); return; }   // you began in the middle: something before it is still open
    if (at < p.parts.length - 1) big.set(0, `${w}${at + 1}`); p.next();
  }, back = () => { if (!before) { if (one && !FLAT(w)) p.open(w, -1, 1); else if (!one) p.back(); else big.whole(); return; } if (focus > 0) { big.set(focus - 1); return; } const q = p.near(at - 1); if (q) big.set(layoutOf(q, w).groups.length - 1, `${w}${at - 1}`); p.open(w, at - 1); };
  const now = useRef({ end, p, big, next, back }); now.current = { end, p, big, next, back };
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName) || document.querySelector('.bd-back')) return; const x = now.current, b = x.big;
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); if (e.repeat && e.key === ' ') return; if (!x.end) x.next(); } else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); x.back(); }
      else if (e.key === 'Escape' && (b.pick || b.focus >= 0)) b.whole(); else if (x.p.P && (e.key === '+' || e.key === '=')) b.size(1); else if (x.p.P && e.key === '-') b.size(-1);
    }; addEventListener('keydown', on); return () => removeEventListener('keydown', on);
  }, []);
  /** The biggest letters that still fit, so nothing on the TV needs scrolling. */
  const fit = useCallback(() => {
    // Without a scroll bar while it measures: a bar that comes and goes would change the size again and again.
    const e = body.current; if (!e) return; const box = e.parentElement!; box.style.overflow = 'hidden'; const st = getComputedStyle(box), H = box.clientHeight - parseFloat(st.paddingTop) - parseFloat(st.paddingBottom), W = box.clientWidth - parseFloat(st.paddingLeft) * 2; let lo = 15, hi = focus < 0 ? Math.max(19, Math.min(box.clientWidth / 42, box.clientHeight / 17)) : Math.max(24, Math.min(box.clientWidth / 26, box.clientHeight / 9)); e.removeAttribute('data-one'); e.removeAttribute('data-slim');
    const fits = () => e.offsetHeight <= H && e.scrollWidth <= Math.min(W, e.clientWidth) + 1;
    for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; e.style.fontSize = `${m}px`; if (fits()) lo = m; else hi = m; } e.style.fontSize = `${lo * zoom}px`; 
    if (zoom > 1) {   // Big letters need one wide column. em = how many letters fit next to each other.
      let size = lo * zoom; const em = W / size, out = () => e.scrollWidth > e.clientWidth + 1; if (two && (em < 44 || out())) e.setAttribute('data-one', ''); if (em < 24 || out()) e.setAttribute('data-slim', '');
      while (out() && size > lo) { size = Math.max(lo, size * .95); e.style.fontSize = `${size}px`; }
    }
    if (!fits()) box.style.overflow = 'auto';
  }, [zoom, focus, two]);
  useEffect(() => { const box = body.current?.parentElement; if (box) box.scrollTop = 0; }, [w, at, focus]);
  // With big letters the page is longer than the TV. The answer that you showed last is always in view.
  useEffect(() => { const e = body.current?.querySelector('.now'), box = body.current?.parentElement; if (!e || !box || box.scrollHeight <= box.clientHeight + 1) return; const r = e.getBoundingClientRect(), b = box.getBoundingClientRect(); if (r.top < b.top + 20 || r.bottom > b.bottom - 50) e.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }, [s.now, zoom, focus]);
  useLayoutEffect(() => {
    fit(); let on = true, was = ''; const box = body.current?.parentElement, all = box?.parentElement, o = new ResizeObserver(() => { const now = `${all?.clientWidth} ${all?.clientHeight}`; if (on && now !== was) { was = now; fit(); } }); if (all) o.observe(all);   // the frame around it: its size never depends on the letters
    void guidedFonts(document).then(() => on && fit()); return () => { on = false; o.disconnect(); if (box) box.style.overflow = ''; };
  }, [fit, w, at, p.d]);

  if (!P) return <div className="gp" onMouseUp={blur}><div className="gp-s"><div className="gp-w"><h1>{title}</h1><ol>{STEPS.map((x, i) => <li key={x} className={i === s.step ? 'on' : ''}><button type="button" onClick={() => i < 2 ? p.open(w, -1, i) : p.open(w, 0)}><b>{i + 1}</b>{x}</button></li>)}</ol>
      <div className="gp-t"><button type="button" aria-label="One minute less" onClick={() => p.more(-60)}>−</button><button type="button" className={`t${p.time ? '' : ' end'}`} onClick={() => { if (!p.time) p.clock(w, s.step); else p.setRun(r => !r); }}>{Math.floor(p.time / 60)}:{String(p.time % 60).padStart(2, '0')}<small>{!p.time ? 'Again' : p.run ? 'Stop' : 'Start'}</small></button><button type="button" aria-label="One minute more" onClick={() => p.more(60)}>+</button></div></div></div>
    <div className="gp-b"><button type="button" className="bd-btn" disabled={p.start} onClick={p.back}>Back</button><button type="button" className="bd-btn main" onClick={p.next}>Next</button></div></div>;

  const raw = p.d![w][at], nos = new Map<number, number>(); P.b.forEach(b => { if (b.k !== 'story') return; const a = b.l.flat(2).flatMap(x => x.t === 'a' ? [x.n] : []); if (a.length > 1) a.forEach((n, i) => nos.set(n, i + 1)); });
  const now1 = (n: number) => s.now === `${w}${at}.${n}` ? ' now' : '';
  const cell = (c: Cell, wide: number, abc = false) => c.map((x, i) => {
    if (x.t !== 'a') return x.t === 'x' ? x.s.split('\n').map((t, j) => <React.Fragment key={j}>{j > 0 && <br />}{t}</React.Fragment>) : x.t === 'i' ? <em key={i}>{x.s}</em> : <b key={i} className={x.t}>{x.s}</b>;
    const a = P.ans[x.n], g = s.got[`${w}${at}.${x.n}`];
    if (abc && 'o' in a) return <button key={i} type="button" className={`gp-g${g === a.a ? ` on${now1(x.n)}` : ''}`} style={{ minWidth: `min(100%, ${Math.max(...a.o.map(o => o.length)) + 1}ch)` }} aria-label={g === undefined ? 'Show the answer' : undefined} onClick={() => p.tap(x.n, a.a)}><span className={g === a.a ? '' : 'h'}>{a.o[a.a]}</span></button>;
    if ('gap' in a) return <span key={i} className={nos.has(x.n) && a.gap.length < 24 ? 'nw' : undefined}>{nos.has(x.n) && <span className="nn">({nos.get(x.n)})</span>}<button type="button" className={`gp-g${g === undefined ? '' : ` on${now1(x.n)}`}`} style={{ minWidth: `min(100%, ${wide}ch)` }} aria-label={g === undefined ? 'Show the answer' : undefined} onClick={() => p.tap(x.n)}><span className={g === undefined ? 'h' : ''}>{a.gap}</span></button></span>;
    return <span key={i} className="gp-o">{a.o.map((o, j) => <button key={j} type="button" aria-pressed={g === j} className={g === undefined ? '' : g === a.a ? j === g ? `yes${now1(x.n)}` : 'off' : j === g ? 'no' : ''} onClick={() => p.tap(x.n, j)}>{o}</button>)}</span>;
  });
  const Block = (b: Ready['b'][number], i: number) => {
    const n = longest(P, b), wide = b.k === 'match' ? 3 : Math.max(5, n > 18 ? Math.round(n * .88) : n + 1), line = (l: Cell[]) => l.map((c, j) => <React.Fragment key={j}>{cell(c, wide)}</React.Fragment>), src = raw.b[i].l;
    switch (b.k) {
      case 'say': return <React.Fragment key={i}>{b.l.map((l, j) => <p key={j}>{line(l)}</p>)}</React.Fragment>;
      case 'note': return <React.Fragment key={i}>{b.l.map((l, j) => <p key={j} className="no">{line(l)}</p>)}</React.Fragment>;
      case 'help': return <div key={i} className="hp hr"><b>{boxName(p.d!)}</b><div>{b.l.map((l, j) => <span key={j}>{line(l)}</span>)}</div></div>;
      case 'story': { const t = src.map(talkLine); return t.every(Boolean) ? <div key={i} className="sy tk">{b.l.map((l, j) => { const who = t[j]![1], f = l[0][0], rest: Cell = f?.t === 'x' ? [{ t: 'x', s: f.s.slice(who.length + 1).trimStart() }, ...l[0].slice(1)] : l[0]; return <React.Fragment key={j}><b>{who}</b><p>{cell(rest, wide)}</p></React.Fragment>; })}</div> : <div key={i} className="sy">{b.l.map((l, j) => <p key={j}>{line(l)}</p>)}</div>; }
      case 'list': if (w === 's' && b.l.length > 2) { const half = b.l.length > 5 ? Math.ceil(b.l.length / 2) : b.l.length, col = (from: number, to: number) => <ol className="qs tq" start={from + 1} style={{ counterReset: `n ${from}` }}>{b.l.slice(from, to).map((l, j) => <li key={j}>{line(l)}</li>)}</ol>; return <div key={i} className={half < b.l.length ? 'tq2' : undefined}>{col(0, half)}{half < b.l.length && col(half, b.l.length)}</div>; } return b.l.length === 1 ? <p key={i}>{line(b.l[0])}</p> : <ul key={i} className={`ls${lettered(src) ? ' ab' : ''}`}>{b.l.map((l, j) => <li key={j}>{line(l)}</li>)}</ul>;
      case 'q': return <ol key={i} className="qs">{b.l.map((l, j) => { const end = l[0][l[0].length - 1], a = end?.t === 'a' ? P.ans[end.n] : null, own = n > 18 && !!a && 'gap' in a && /[.?!]["'\u201d\u2019)]*$/.test(l[0].slice(0, -1).map(x => x.t === 'a' ? '' : x.s).join('').trim()); return <li key={j} className={own ? 'fl' : undefined}>{line(l)}</li>; })}</ol>;
      case 'abc': { const rows = b.l.length > 5; return <ol key={i} className={`qs ab3${rows ? ' c2' : ''}`} style={rows ? { gridTemplateRows: `repeat(${Math.ceil(b.l.length / 2)}, auto)` } : undefined}>{b.l.map((l, j) => { const whole = wholeOf(l[0]); return <li key={j}>{!whole && l.map((c, m) => <React.Fragment key={m}>{cell(c, wide, true)}</React.Fragment>)}{l[0].map((x, m) => { if (x.t !== 'a') return null; const a = P.ans[x.n]; if (!('o' in a)) return null; const g = s.got[`${w}${at}.${x.n}`]; return <div key={m} className="abc">{a.o.map((o, q) => <button key={q} type="button" aria-pressed={g === q} className={g === undefined ? '' : g === a.a ? q === g ? `yes${whole ? now1(x.n) : ''}` : 'off' : q === g ? 'no' : ''} onClick={() => p.tap(x.n, q)}><i>{String.fromCharCode(97 + q)}</i>{whole ? sentence(o) : o}</button>)}</div>; })}</li>; })}</ol>; }
      case 'rule': return <div key={i} className="rl"><b>Rule</b><div>{b.l.map((l, j) => <p key={j}>{line(l)}</p>)}</div></div>;
      case 'time': return <div key={i} className="ps">{src.map((l, j) => <div key={j}><span>{timeWord(raw)} {j + 1}</span><span dangerouslySetInnerHTML={{ __html: timeSvg(l) }} /></div>)}</div>;
      case 'match': return <div key={i} className="mt"><ol className="qs">{b.l.map((l, j) => <li key={j}>{line(l)}</li>)}</ol><ol className="qs ab">{b.ends!.map((e, j) => <li key={j}>{e}</li>)}</ol></div>;
      case 'sort': { const at1 = (e: string) => { for (const g of b.l) for (const c of g.slice(1)) { const x = c[0]; if (x.t === 'a' && (P.ans[x.n] as { gap: string }).gap === e) return x.n; } return -1; }; return <React.Fragment key={i}><div className="hp hr sw"><b>{boxName(p.d!)}</b><div>{b.ends!.map((e, j) => { const n = at1(e); return <button key={j} type="button" className={s.got[`${w}${at}.${n}`] === undefined ? '' : 'x'} onClick={() => p.tap(n)}>{e}</button>; })}</div></div>
        <table className="gst"><thead><tr>{b.l.map((g, j) => <th key={j}>{cell(g[0], wide)}</th>)}</tr></thead><tbody><tr>{b.l.map((g, j) => <td key={j}>{g.slice(1).map((c, m) => <React.Fragment key={m}>{cell(c, 1)}</React.Fragment>)}</td>)}</tr></tbody></table></React.Fragment>; }
      case 'words': return <table key={i} className="wl"><thead><tr><th>Word</th><th>Meaning</th><th>Example</th></tr></thead><tbody>{b.l.map((l, j) => <tr key={j}><td><a href={cambridge(plainOf(wordOf(src[j])[0]))} target="_blank" rel="noopener noreferrer" title="Open in Cambridge Dictionary">{cell(l[0], wide)}</a></td><td>{cell(l[1], 1)}</td><td>{cell(l[2], wide)}</td></tr>)}</tbody></table>;
      case 'write': return <ol key={i} className="qs wr">{b.l.map((l, j) => <li key={j}><span>{line(l.map(c => c.map((x, m) => x.t === 'x' && m === c.length - 1 ? { ...x, s: x.s.replace(/[\s.…_]+$/, '') } : x)))}</span><i /></li>)}</ol>;
      case 'table': { const cols = Math.max(...b.l.map(r => r.length)), J = Array.from({ length: cols }, (_, j) => j); return <table key={i} className={forNotes(b.l) ? 'ta' : ''}><thead><tr>{J.map(j => <th key={j}>{cell(b.l[0][j] || [], wide)}</th>)}</tr></thead><tbody>{b.l.slice(1).map((r, m) => <tr key={m}>{J.map(j => <td key={j} className={/^\/.+\/$/.test((r[j] || []).map(x => x.t === 'x' ? x.s : '').join('').trim()) ? 'ip' : ''}>{cell(r[j] || [], wide)}</td>)}</tr>)}</tbody></table>; }
    }
  };
  // On the left what students read, on the right what they answer.
  const { asks, groups } = L!, group = (g: number[], n: number) => <div key={n} className={`bk${focus < 0 || focus === n ? '' : ' off'}`} data-g={n}>{g.map(i => Block(P.b[i], i))}</div>, side = (keep: (g: number[]) => boolean) => <div className={focus >= 0 && !keep(groups[focus]) ? 'off' : undefined}>{groups.map((g, n) => keep(g) ? group(g, n) : null)}</div>;
  const choose = (e: React.MouseEvent) => { if (!pick) return; e.stopPropagation(); e.preventDefault(); const g = (e.target as HTMLElement).closest<HTMLElement>('[data-g]'); if (g) big.set(+g.dataset.g!); };
  return <div className="gp" onMouseUp={blur}><div className={`gp-s${pick ? ' pick' : m.bar ? ` use ${m.tool}` : ''}`} onClickCapture={choose}><div key={`${w}${at}`} ref={body} className={`gl gp-p${L!.two ? ' two' : ''}${focus >= 0 ? ' fo' : ''}`}><h2>{w !== 'l' && <span>{WHICH[w].part} {at + 1}</span>}{P.name}</h2>{L!.two ? <>{side(g => g[0] < asks)}{side(g => g[0] >= asks)}</> : side(() => true)}</div><MarkLayer key={`m${w}${at}`} m={m} body={body} v={`${zoom} ${focus}`} off={pick} /></div>
    <div className="gp-b"><button type="button" className="bd-btn" disabled={p.none && !one} onClick={back}>Back</button>{pick ? <span className="gp-h" role="status">Click on the thing that you want to see in big letters</span> : m.bar ? <MarkBar m={m} /> : P.ans.length > 0 && <button type="button" className="bd-btn quiet" onClick={() => p.show(p.todo >= 0)}>{p.todo < 0 ? 'Hide the answers' : 'Show all the answers'}</button>}<button type="button" className="bd-btn main" disabled={end} onClick={next}>{(one ? open : p.todo) >= 0 ? 'Show' : 'Next'}</button></div></div>;
};
/** No blue frame stays around the last button on the TV, and the space bar goes on. */
const blur = (e: React.MouseEvent) => ((e.target as HTMLElement).closest('button') as HTMLElement | null)?.blur();
