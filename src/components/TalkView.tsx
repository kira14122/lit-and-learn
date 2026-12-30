// TalkView.tsx
// Speaking and writing: discussion questions and writing tasks from a word list. The AI
// writes them, and you can change everything. To print, or to show one by one on the TV.
import React, { useEffect, useRef, useState } from 'react';
import { BIG_CSS, SizeButtons, useSize } from './boardBig';
import { ActIcon, askFor, Grow, Preview, QUIET, Frame, SHELL_CSS, useKept } from './activityShell';
import type { Kept, ViewProps } from './activityShell';
import { BoardIcon } from './boardUi';
import { wordLists } from './boardStore';
import { emptyTalk, inB, QUESTIONS, readAsks, readTalk, talkPrompt, TASKS, wordsOf } from './activityText';
import type { Ask, TalkDoc } from './activityText';
import { drawTalk, pagesText, printPages, TALK_SHEETS } from './activityPaper';
import type { TalkSheet } from './activityPaper';

const CSS = `${SHELL_CSS}${BIG_CSS}
.bd .tk-r { display: grid; grid-template-columns: 26px minmax(0,1fr) 40px 40px; gap: 4px 6px; padding: 7px 0; border-top: 1px solid #EEF0F5; } .bd .tk-r > b { padding-top: 9px; color: #565D78; font-weight: 600; } .bd .tk-r .bd-sq { width: 40px; height: 42px; } .bd .tk-b { grid-column: 2 / 5; display: grid; grid-template-columns: 128px minmax(0,1fr); gap: 8px; align-items: center; padding-bottom: 4px; } .bd .tk-b label { display: flex; align-items: center; gap: 8px; margin: 0; color: #14182F; font-size: 15px; } .bd .tk-b input[type=checkbox] { width: 19px; height: 19px; margin: 0; accent-color: #4338CA; }
.bd .tk-add { margin-top: 8px; padding: 8px 0; border: 0; background: none; color: #4338CA; font-weight: 600; } .bd .tk-add:hover { text-decoration: underline; }
.bd .tk-play { flex: 1; min-height: 0; overflow: auto; background: #fff; } .bd .tk-one { min-height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: safe center; gap: clamp(16px, 3.4vh, 38px); padding: 24px 5vw; text-align: center; } .bd .tk-one small { color: #565D78; font-size: calc(clamp(17px, 1.4vw, 28px) * var(--z, 1)); font-weight: 500; } .bd .tk-one p { max-width: 24em; font-size: calc(clamp(28px, 3.5vw, 68px) * var(--z, 1)); font-weight: 600; line-height: 1.3; text-wrap: balance; overflow-wrap: anywhere; } .bd .tk-one p.long { max-width: 34em; font-size: calc(clamp(24px, 2.5vw, 48px) * var(--z, 1)); } .bd .tk-one p.s { color: #4338CA; font-size: calc(clamp(22px, 2.3vw, 44px) * var(--z, 1)); font-weight: 500; }
.bd .tk-all { max-width: 1400px; margin: 0 auto; padding: 22px 5vw 40px; font-size: calc(clamp(20px, 1.8vw, 36px) * var(--z, 1)); line-height: 1.4; } .bd .tk-all h2 { margin: 14px 0 6px; font-size: 1.05em; } .bd .tk-all div { display: flex; gap: .7em; padding: .34em 0; } .bd .tk-all b { flex: none; min-width: 1.3em; color: #565D78; font-weight: 600; } .bd .tk-all span { overflow-wrap: anywhere; }
`;
const KIND = { kind: 'talk', one: 'page', first: 'Speaking and writing', start: () => emptyTalk(), read: readTalk, empty: (d: TalkDoc) => ![...d.qs, ...d.ts].some(q => q.t.trim()) };
type Part = 'qs' | 'ts';

export const TalkView: React.FC<ViewProps> = props => {
  const s = useKept<TalkDoc>(props, KIND), d = s.work?.doc, [sheet, setSheet] = useState<TalkSheet>('a'), [all, setAll] = useState(false), [start, setStart] = useState(false), size = useSize('ll_talk_zoom', !s.edit), title = s.title;
  const print = (v: string) => void printPages(b => { drawTalk(b, s.cur.current!.doc, title, v as TalkSheet); }, `${title}${v === 'b' ? ', Version B' : v === 's' ? ', speaking' : v === 'w' ? ', writing' : ''}`).catch(e => { console.error('Print:', e); props.say('The print window did not open. Try again'); });
  return <><style>{CSS}</style><Frame s={s} many="Speaking and writing" sheets={TALK_SHEETS} now={sheet} onPrint={print} onLeave={props.onLeave} onSignOut={props.onSignOut} play={d && <Play d={d} all={all} start={start} zoom={size.zoom} />}
    tools={<>{d && [...d.qs, ...d.ts].some(q => q.t.trim() && q.s.trim()) && !all && <button type="button" className="bd-btn" aria-pressed={start} onClick={() => setStart(x => !x)}>{start ? 'Hide the start' : 'Show a start'}</button>}<button type="button" className="bd-btn" onClick={() => setAll(a => !a)}>{all ? 'One at a time' : 'Show all'}</button><SizeButtons s={size} /></>}>
    {d && <><Asks s={s} d={d} easy={sheet === 'b'} /><section className="ac-card" aria-label="Printed pages"><div className="ac-tabs"><div className="bd-views ac-seg" role="group" aria-label="Page">{TALK_SHEETS.map(([v, l]) => <button key={v} type="button" aria-pressed={v === sheet} onClick={() => setSheet(v)}>{l}</button>)}</div></div>
      <Preview draw={b => drawTalk(b, d, title, sheet)} deps={[d.qs, d.ts, d.words, title, sheet]} text={n => ![...d.qs, ...d.ts].some(q => q.t.trim()) ? 'Your questions appear here.' : pagesText(n, 'With fewer questions or tasks, it fits on one sheet.')} /></section></>}
  </Frame></>;
};

// ── The questions and tasks ─────────────────────────────────────────────────
const Asks: React.FC<{ s: Kept<TalkDoc>; d: TalkDoc; easy: boolean }> = ({ s, d, easy }) => {
  const [lists, setLists] = useState<Awaited<ReturnType<typeof wordLists>> | null>(null), [lost, setLost] = useState(false), [asking, setAsking] = useState(''), { token } = s, box = useRef<HTMLElement>(null);
  useEffect(() => { let off = false; wordLists(token).then(l => { if (!off) setLists(l); }, e => { console.error('Word lists:', e); if (!off) { setLists([]); setLost(true); } }); return () => { off = true; }; }, [token]);
  const row = (k: Part, i: number, v: Partial<Ask>, tag = '') => s.doc(x => ({ ...x, [k]: x[k].map((q, n) => n === i ? { ...q, ...v } : q) }), tag);
  const have = (x: TalkDoc) => [...x.qs, ...x.ts, ...x.more.qs, ...x.more.ts].map(q => q.t);
  const ask = async (nq: number, nt: number) => { const x = s.cur.current!, r = await askFor(talkPrompt(x.doc, x.name.trim() === KIND.first ? '' : x.name, nq, nt), raw => { const a = readAsks(raw, have(x.doc), [...wordsOf(x.doc), x.name]); return (nq && a.qs.length) || (nt && a.ts.length) ? a : null; }); return s.alive.current ? r : null; };
  const write = async () => {
    if (asking) return; const x = s.cur.current!, q0 = x.doc.qs.filter(q => q.t.trim()).length, t0 = x.doc.ts.filter(q => q.t.trim()).length;
    if (!wordsOf(x.doc).length && (!x.name.trim() || x.name.trim() === KIND.first)) { s.say('Add some words first, or write a title'); return; }
    if (q0 >= QUESTIONS && t0 >= TASKS) { s.say(`You already have ${q0} questions and ${t0} tasks. Remove some to get new ones`); return; }
    setAsking('*'); const r = await ask(q0 < QUESTIONS ? QUESTIONS - q0 + 2 : 0, t0 < TASKS ? TASKS - t0 + 1 : 0); if (r === null) return; setAsking(''); if (typeof r === 'string') { s.say(r); return; }
    // You can go on working while the AI writes. Your own questions stay where they are.
    s.doc(y => { const fill = (k: Part, max: number, got: Ask[]) => { const mine = y[k].filter(q => q.t.trim()), room = Math.max(0, max - mine.length), l = [...mine, ...got.slice(0, room)]; return { l, rest: got.slice(room) }; }, q = fill('qs', QUESTIONS, r.qs), t = fill('ts', TASKS, r.ts); return { ...y, qs: q.l, ts: t.l, more: { qs: [...y.more.qs, ...q.rest], ts: [...y.more.ts, ...t.rest] } }; });
    const y = s.cur.current!.doc; s.say(y.qs.length < QUESTIONS || y.ts.length < TASKS ? 'Some are still missing. Click the button again' : 'Written. Read them once before you print');
  };
  const other = async (k: Part, i: number) => {
    if (asking) return; const was = d[k][i], spare = (x: TalkDoc) => x.more[k][0];
    const swap = (x: TalkDoc, n: Ask): TalkDoc => { const at = x[k][i]?.t === was.t ? i : x[k].findIndex(q => q.t === was.t); return at < 0 ? x : { ...x, [k]: x[k].map((q, m) => m === at ? { ...n, ...(q.b === undefined ? {} : { b: q.b }) } : q), more: { ...x.more, [k]: x.more[k].filter(q => q.t !== n.t) } }; };
    if (spare(d)) { s.doc(x => swap(x, spare(x))); return; }
    if (!wordsOf(d).length && (!s.work!.name.trim() || s.work!.name.trim() === KIND.first)) { s.say('Add some words first, or write a title'); return; }
    setAsking(`${k}${i}`); const r = await ask(k === 'qs' ? 4 : 0, k === 'ts' ? 3 : 0); if (r === null) return; setAsking(''); if (typeof r === 'string') { s.say(r); return; }
    s.doc(x => { const [n, ...rest] = r[k]; return n ? swap({ ...x, more: { ...x.more, [k]: [...x.more[k], ...rest] } }, n) : x; });
  };
  const add = (k: Part) => { s.doc(x => ({ ...x, [k]: [...x[k], { t: '', s: '' }] })); requestAnimationFrame(() => { const l = box.current?.querySelectorAll<HTMLTextAreaElement>(`[data-k=${k}] .tk-q textarea`); l?.[l.length - 1]?.focus(); }); };
  const pick = (id: string) => { const l = lists?.find(x => x.id === id); if (!l) return; s.change(w => { const now = wordsOf(w.doc), words = [...now, ...l.words.list.filter(x => !now.some(y => y.toLowerCase() === x.toLowerCase()))].join(', '); return { name: w.name.trim() === KIND.first && l.name ? l.name : w.name, doc: { ...w.doc, words, ...(!now.length && ['A2', 'B1', 'B2', 'C1'].includes(l.words.level) ? { level: l.words.level } : {}) } }; }); };
  const Rows = (k: Part, one: string) => <div data-k={k}>{d[k].map((q, i) => <div className="tk-r" key={i}><b>{i + 1}</b><div className="tk-q"><Grow v={q.t} max={k === 'qs' ? 240 : 420} label={`${one} ${i + 1}`} ph={`Type a ${one.toLowerCase()}`} on={t => row(k, i, { t }, `${k}${i}`)} /></div>
    <button type="button" className="bd-sq" disabled={!!asking} style={asking && asking !== `${k}${i}` ? { opacity: .35 } : undefined} title="Another idea from the AI" aria-label={`Another idea for ${one.toLowerCase()} ${i + 1}`} onClick={() => void other(k, i)}><span className={asking === `${k}${i}` ? 'ac-turn' : ''} style={{ display: 'grid' }}><ActIcon name="again" size={19} /></span></button>
    <button type="button" className="bd-sq" title="Remove" aria-label={`Remove ${one.toLowerCase()} ${i + 1}`} onClick={() => s.doc(x => ({ ...x, [k]: x[k].filter((_, n) => n !== i) }))}><BoardIcon name="close" size={19} /></button>
    {easy && <div className="tk-b"><label><input type="checkbox" checked={inB(q, i, k === 'ts')} onChange={e => row(k, i, { b: e.target.checked })} />In Version B</label>{inB(q, i, k === 'ts') && <Grow v={q.s} max={120} label={`Start of an answer for ${one.toLowerCase()} ${i + 1}`} ph="Start of an answer (optional)" on={t => row(k, i, { s: t }, `s${k}${i}`)} />}</div>}</div>)}</div>;
  return <section className="ac-card" aria-label="Questions and tasks" ref={box}>
    <div className="ac-sec"><div className="ac-two"><label>Words from a board<select className="ac-f" value="" disabled={!lists?.length} onChange={e => pick(e.target.value)}><option value="">{!lists ? 'Loading…' : lists.length ? 'Choose a word list' : lost ? 'Did not load' : 'No word lists yet'}</option>{lists?.map(l => <option key={l.id} value={l.id}>{`${l.name || 'No name'} (${l.words.list.length} ${l.words.list.length === 1 ? 'word' : 'words'})`}</option>)}</select></label>
      <label>Level<select className="ac-f" value={d.level} onChange={e => { const level = e.target.value; s.doc(x => ({ ...x, level })); }}>{['A2', 'B1', 'B2', 'C1'].map(l => <option key={l}>{l}</option>)}</select></label></div>
      <span className="ac-lab" style={{ marginTop: 14 }}>Words of the lesson</span><Lines v={d.words} on={v => s.doc(x => ({ ...x, words: v }), 'words')} /></div>
    <div className="ac-sec"><div className="ac-bar"><h2>Discussion questions</h2><button type="button" className="bd-btn" disabled={!!asking} onClick={() => void write()}>{asking === '*' ? 'Writing…' : 'Write with AI'}</button></div>{easy && <p className="ac-hint" style={{ margin: '0 0 10px' }}>Version B has the questions you tick, each with the start of an answer.</p>}{Rows('qs', 'Question')}<button type="button" className="tk-add" onClick={() => add('qs')}>+ Question</button></div>
    <div className="ac-sec"><div className="ac-bar"><h2>Writing tasks</h2></div>{Rows('ts', 'Task')}<button type="button" className="tk-add" onClick={() => add('ts')}>+ Writing task</button></div></section>;
};
/** The words. A pasted list with one word on each line becomes one line with commas. */
const Lines: React.FC<{ v: string; on: (v: string) => void }> = ({ v, on }) => <div className="ac-grow" data-v={v}><textarea className="ac-f" rows={1} aria-label="Words of the lesson" placeholder="neighbour, volunteer, look forward to" maxLength={900} {...QUIET} spellCheck={false} value={v} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} onChange={e => on(e.target.value.replace(/\s*[,;]?\s*\n+\s*/g, ', '))} /></div>;

// ── With the class, on the TV ───────────────────────────────────────────────
const Play: React.FC<{ d: TalkDoc; all: boolean; start: boolean; zoom: number }> = ({ d, all, start, zoom }) => {
  const z = { '--z': zoom } as React.CSSProperties;
  const Q = d.qs.filter(q => q.t.trim()), T = d.ts.filter(q => q.t.trim()), list = [...Q.map((q, i) => ({ q, l: `Talk with a partner, ${i + 1} of ${Q.length}` })), ...T.map((q, i) => ({ q, l: T.length > 1 ? `Write, ${i + 1} of ${T.length}` : 'Write' }))], [at, setAt] = useState(0), i = Math.max(0, Math.min(at, list.length - 1)), last = list.length - 1;
  const go = (n: number) => setAt(Math.max(0, Math.min(last, i + n))), ref = useRef(go); ref.current = go;
  useEffect(() => { const k = (e: KeyboardEvent) => { if (all || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.bd-menu, .bd-back, .bd-tpop')) return; const n = /^(ArrowRight|PageDown)$/.test(e.key) ? 1 : /^(ArrowLeft|PageUp)$/.test(e.key) ? -1 : 0; if (n) { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur?.(); ref.current(n); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [all]);
  if (all) return <div className="tk-play" style={z}><div className="tk-all">{[[Q, 'Talk with a partner'], [T, 'Write']].map(([l, h]) => (l as Ask[]).length > 0 && <React.Fragment key={h as string}><h2>{h as string}</h2>{(l as Ask[]).map((q, n) => <div key={n}><b>{n + 1}</b><span>{q.t}</span></div>)}</React.Fragment>)}</div></div>;
  const x = list[i];
  return <><div className="tk-play" style={z} key={i}><div className="tk-one"><small>{x.l}</small><p className={x.q.t.length > 110 ? 'long' : ''}>{x.q.t}</p>{start && x.q.s.trim() && <p className="s">{x.q.s}</p>}</div></div>
    <footer className="tk-foot" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 24px', borderTop: '1px solid #E1E4ED', background: '#fff' }}><button type="button" className="bd-btn" disabled={!i} onClick={() => go(-1)}>Back</button><button type="button" className="bd-btn main" disabled={i >= last} onClick={() => go(1)}>Next</button></footer></>;
};
