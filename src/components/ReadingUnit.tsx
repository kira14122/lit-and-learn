// ReadingUnit.tsx
// The two readings of the week: choose what you want, copy the request for your own Gemini or Claude, and paste
// the whole answer. Monday is a short text with grammar. Wednesday is a long text with words for a crossword.
import React, { useEffect, useMemo, useState } from 'react';
import { QUIET } from './activityShell';
import type { Kept } from './activityShell';
import { listBoards } from './boardStore';
import { placeName } from './guidedLesson';
import { countWords, emptyRead, ownLesson, withHeads } from './readingText';
import type { List, ReadDoc } from './readingText';
import { gapsFit, GRAMMAR, KINDS, LONG_PARTS, longAsk, readAnswer, UNIT_PARTS, unitAsk } from './readingAnswer';
import type { Ask, AskPart } from './readingAnswer';

export const UNIT_CSS = `
.bd .ru-row { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 0 14px; } .bd .rs-c textarea.ac-f.ru-a { height: 210px; min-height: 120px; } .bd .rs-c textarea.ac-f.ru-r { height: 150px; min-height: 90px; color: #565D78; font-size: 14px; } .bd .rs-c textarea.ac-f.ru-n { height: 74px; min-height: 60px; font-size: 15px; }
.bd .ru-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; } .bd .ru-chips button { height: 42px; padding: 0 14px; border: 1px solid #CDD2E0; border-radius: 21px; background: #fff; font-size: 15px; font-weight: 600; } .bd .ru-chips button[aria-pressed=true] { border-color: #4338CA; background: #F1F0FD; color: #4338CA; } .bd .ru-note { margin-top: 12px; padding: 10px 14px; border-radius: 10px; background: #F6F7FB; color: #565D78; font-size: 15px; }
.bd .ru-st { display: flex; gap: 12px; margin-top: 18px; } .bd .ru-st > b { flex: none; display: grid; place-items: center; width: 30px; height: 30px; border-radius: 50%; background: #F1F0FD; color: #4338CA; font-weight: 700; } .bd .ru-st > div { flex: 1; } .bd .ru-st h3 { margin: 3px 0 10px; font-size: 17px; font-weight: 600; } .bd .ru-found { margin-top: 10px; padding: 10px 14px; border-radius: 10px; background: #E7F6EF; color: #08764F; font-weight: 600; } .bd .ru-found.no { background: #FFF0CC; color: #6B4100; }
@media (max-width: 560px) { .bd .ru-row { grid-template-columns: minmax(0,1fr); } }
`;
const KEEP = 'reading-monday', KEEP2 = 'reading-wednesday', TOPICS = 'reading-topics', OTHER = 'Another one…';
const USED = 'Happy Accidents (inventions), The Paradox of Choice, The Statue of Liberty, the Abilene Paradox, the Overton Window, the Matthew Effect, Potemkin Villages';
const FIRST: Ask = { how: 'ai', topic: '', kind: KINDS[0], not: USED, gp: GRAMMAR[0], level: 'B1', words: 300, gram: 4, mc: 10, wd: 15, parts: { pre: true, head: true, match: true, tf: true, ng: false, sa: true, talk: true, mc: false, lr: false } };
const LONG: Ask = { ...FIRST, gp: '', words: 500, parts: { pre: false, head: false, match: false, tf: false, ng: false, sa: false, talk: false, mc: true, lr: true } };
/** Your choices of last week, on this computer. */
const kept = (level: string, long: boolean): Ask => {
  const first = long ? LONG : FIRST; let not = USED;
  try {
    const x = JSON.parse(localStorage.getItem(long ? KEEP2 : KEEP) || 'null'), monday = long ? JSON.parse(localStorage.getItem(KEEP) || 'null') : x; not = localStorage.getItem(TOPICS) ?? (typeof monday?.not === 'string' ? monday.not : USED);
    if (x && typeof x === 'object') { if (x.gram > 4) x.gram = 4; return { ...first, ...Object.fromEntries(Object.entries(x).filter(([k, v]) => k in first && k !== 'parts' && k !== 'topic' && k !== 'not' && typeof v === typeof (first as any)[k])), not, parts: { ...first.parts, ...Object.fromEntries(Object.entries(x.parts || {}).filter(([k, v]) => k in first.parts && typeof v === 'boolean')) } } as Ask; }
  } catch { /* a private window */ } return { ...first, not, level };
};
const NAME: Partial<Record<List, [string, string]>> = { match: ['word', 'words'], tf: ['true or false', 'true or false'], sa: ['short answer', 'short answers'], gram: ['grammar sentence', 'grammar sentences'], talk: ['question for the talk', 'questions for the talk'], mc: ['multiple choice', 'multiple choice'], lr: ['long answer', 'long answers'], wd: ['word', 'words'] };

export const ReadingUnit: React.FC<{ s: Kept<ReadDoc>; d: ReadDoc; /** The long text of Wednesday. */ long?: boolean; onMade: (d: ReadDoc, title: string, n: number) => void }> = ({ s, d, long = false, onMade }) => {
  const [a, setA] = useState<Ask>(() => kept(d.level, long)), [other, setOther] = useState(() => { const g = kept('', long).gp; return !!g && !GRAMMAR.includes(g); }), [raw, setRaw] = useState(''), [bad, setBad] = useState(''), [copied, setCopied] = useState(false), [names, setNames] = useState<string[]>([]);
  const set = (v: Partial<Ask>) => { setA(x => ({ ...x, ...v })); setBad(''); };
  useEffect(() => { try { localStorage.setItem(long ? KEEP2 : KEEP, JSON.stringify({ ...a, topic: '' })); localStorage.setItem(TOPICS, a.not); } catch { /* a private window */ } }, [a, long]);
  // The titles of your readings on the site go into the request, so the AI does not choose the same topic again.
  useEffect(() => { let off = false; listBoards(s.token).then(r => { if (!off) setNames([...new Set(r.filter(x => x.kind === 'reading' && x.name.trim() && x.name.trim() !== 'Reading').map(x => x.name.trim()))].slice(0, 40)); }, () => { /* without internet, only your own list */ }); return () => { off = true; }; }, [s.token]);
  const not = useMemo(() => { const have = a.not.toLowerCase(); return [a.not.trim().replace(/[.,;\s]+$/, ''), ...names.filter(n => !have.includes(n.toLowerCase().replace(/^the /, '')))].filter(Boolean).join(', '); }, [a.not, names]);
  const ask = useMemo(() => (long ? longAsk : unitAsk)({ ...a, not }), [a, not, long]); useEffect(() => setCopied(false), [ask]);
  const copy = async () => { if (a.how === 'own' && !a.topic.trim()) { setBad('First type your topic.'); return; } if (other && !a.gp.trim()) { setBad('First type your grammar point.'); return; } try { await navigator.clipboard.writeText(ask); setCopied(true); } catch { (document.querySelector('.ru-r') as HTMLTextAreaElement | null)?.select(); setBad('Press Cmd+C or Ctrl+C to copy the request.'); } };
  const got = useMemo(() => { try { return raw.trim() ? readAnswer(raw) : null; } catch (e) { console.error('Answer:', e); return null; } }, [raw]), n = (k: List) => got?.qs.filter(q => q.k === k).length || 0;
  /** The file says itself what kind of text it is. */
  const far = got?.kind ? got.kind === 'long' : long, place = placeName(got?.unit ?? d.unit);
  const make = () => {
    if (!got) { setBad('There is no reading in this answer yet. Copy the whole answer, from the title to the end.'); return; } const qs = got.qs.filter(q => q.q.t.trim()), gram = qs.filter(q => q.k === 'gram').map(q => q.q);
    const own = ownLesson({ ...emptyRead(), level: a.level }, got.text.slice(0, 6700), qs), base = withHeads({ ...own, pre: got.pre, on: { ...own.on, pre: !!got.pre } }, got.heads, got.extra);
    // Sentences without a task or an answer are only for the TV: they open the grammar lesson.
    const tv = gram.length > 0 && !got.task && !gram.some(q => q.s?.trim());
    onMade({ ...base, ...(tv ? { gv: 1 as const } : {}), unit: got.unit ?? d.unit, about: got.about ?? d.about, rk: far ? 'long' : 'unit', gp: far ? '' : got.gp ?? a.gp.trim(), task: got.task, gap: !tv && gapsFit(gram), facts: got.facts, notes: got.notes, wu: far ? 'cross' : 'find' }, got.title, qs.length);
  };
  const Sel = (label: string, v: string | number, l: (string | number)[], on: (v: string) => void, names?: string[]) => <label>{label}<select className="ac-f" value={v} onChange={e => on(e.target.value)}>{l.map((x, i) => <option key={x} value={x}>{names?.[i] ?? x}</option>)}</select></label>;
  const list = [...(got?.pre ? ['a question before reading'] : []), ...(got?.heads.length ? [`${got.heads.length} headings${got.extra ? ' and an extra one' : ''}`] : []), ...(['match', 'mc', 'lr', 'tf', 'sa', 'gram', 'wd', 'talk'] as List[]).filter(n).map(k => `${n(k)} ${NAME[k]![n(k) === 1 ? 0 : 1]}`)], want: List[] = long ? [...(a.parts.mc ? ['mc'] : []), ...(a.parts.lr ? ['lr'] : []), ...(a.parts.ng ? ['tf'] : []), 'wd', ...(a.parts.talk ? ['talk'] : [])] as List[] : [...(a.parts.match ? ['match'] : []), ...(a.parts.tf || a.parts.ng ? ['tf'] : []), ...(a.parts.sa ? ['sa'] : []), ...(a.gp ? ['gram'] : []), ...(a.parts.talk ? ['talk'] : [])] as List[], gone = got && far === long ? [...(a.parts.pre && !long && !got.pre ? ['the question before reading'] : []), ...(a.parts.head && !long && !got.heads.length ? ['headings (one for each paragraph)'] : []), ...want.filter(k => !n(k)).map(k => NAME[k]![1])] : [];

  return <><h1>{long ? 'Long text' : 'Unit text'}</h1><div className="rs-2"><section className="rs-c" aria-label="What do you teach?"><h2>{long ? 'What do they read about?' : 'What do you teach this week?'}</h2>
    {!long && <div className="ru-row"><label>Grammar point<select className="ac-f" value={other ? OTHER : a.gp} onChange={e => { const v = e.target.value; setOther(v === OTHER); set({ gp: v === OTHER ? '' : v }); }}><option value="">No grammar point</option>{GRAMMAR.map(g => <option key={g}>{g}</option>)}<option>{OTHER}</option></select></label>{Sel('Level', a.level, ['A2', 'B1', 'B2', 'C1'], level => set({ level }))}</div>}
    {other && <label>Which grammar point?<input className="ac-f" autoFocus={!a.gp} maxLength={120} {...QUIET} value={a.gp} placeholder="For example: used to" onChange={e => set({ gp: e.target.value })} /></label>}
    <div className="ru-row">{Sel('Topic', a.how, ['ai', 'five', 'own'], how => set({ how: how as Ask['how'] }), ['The AI chooses a good one', 'Give me 5 ideas first', 'I have a topic'])}{a.how === 'own' ? <label>Your topic<input className="ac-f" maxLength={200} {...QUIET} value={a.topic} placeholder="For example: why we yawn" onChange={e => set({ topic: e.target.value })} /></label> : Sel('What kind of topic?', a.kind, KINDS, kind => set({ kind }))}</div>
    {long ? <><div className="ru-row">{Sel('Level', a.level, ['A2', 'B1', 'B2', 'C1'], level => set({ level }))}{Sel('Length', a.words, [400, 500, 600, 700, 800], v => set({ words: Number(v) }), ['400 words', '500 words', '600 words', '700 words', '800 words'])}</div><div className="ru-row">{Sel('Multiple choice', a.mc, [5, 6, 8, 10], v => set({ mc: Number(v) }))}{Sel('Words for the crossword', a.wd, [10, 12, 15, 18, 20], v => set({ wd: Number(v) }))}</div></>
    : <div className="ru-row">{Sel('Length', a.words, [200, 250, 300, 350, 400], v => set({ words: Number(v) }), ['200 words', '250 words', '300 words', '350 words', '400 words'])}{a.gp || other ? Sel('Grammar sentences', a.gram, [2, 3, 4], v => set({ gram: Number(v) })) : <span />}</div>}
    <label style={{ marginBottom: 0 }}>Parts</label><div className="ru-chips" role="group" aria-label="Parts">{(long ? LONG_PARTS : UNIT_PARTS).map(([k, l]: [AskPart, string]) => <button key={k} type="button" aria-pressed={a.parts[k]} onClick={() => { const v = !a.parts[k]; set({ parts: { ...a.parts, [k]: v, ...(k === 'ng' && v && !long ? { tf: true } : k === 'tf' && !v ? { ng: false } : {}) } }); }}>{l}</button>)}</div>
    {a.how !== 'own' && <label>Topics that you used already<textarea className="ac-f ru-n" {...QUIET} spellCheck={false} maxLength={1200} value={a.not} onChange={e => set({ not: e.target.value })} /></label>}
    {!long && (a.gp || other) && <p className="ru-note">The text comes first. The grammar sentences come from the text and are only on the TV: open them with Grammar when your grammar lesson begins.</p>}</section>
    <section className="rs-c" aria-label="Write it"><h2>Now write it</h2>
      <div className="ru-st"><b>1</b><div><h3>Give this request to Gemini or Claude</h3><button type="button" className="bd-btn main" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy the request'}</button><textarea className="ac-f ru-r" readOnly aria-label="Request" value={ask} /></div></div>
      <div className="ru-st"><b>2</b><div><h3>Paste its whole answer here</h3><textarea className="ac-f ru-a" style={{ marginTop: 0 }} aria-label="Answer of your AI" {...QUIET} spellCheck={false} value={raw} placeholder="From the title to the facts" onChange={e => { setRaw(e.target.value); setBad(''); }} />
        {got && <p className="ru-found" role="status">{[got.title, `${countWords(got.text)} words in the text`, ...list, ...(got.facts.length ? [`${got.facts.length} ${got.facts.length === 1 ? 'fact' : 'facts'} to check`] : [])].filter(Boolean).join(', ')}</p>}
        {got && (place || far !== long) && <p className="ru-found">It goes to {place ? `${place}, as the ${far ? 'long' : 'unit'} text` : `the ${far ? 'long' : 'unit'} texts`}.</p>}{got && gone.length > 0 && <p className="ru-found no">Not found: {gone.join(', ')}</p>}{got && got.text.length > 6700 && <p className="ru-found no">This text is too long for one lesson. The end will be left out.</p>}</div></div>
      <div className="ru-st"><b>3</b><div><button type="button" className="bd-btn main" disabled={!raw.trim()} onClick={make}>Make the lesson</button>{bad && <p role="alert" style={{ marginTop: 10, color: '#A61B1B', fontWeight: 600 }}>{bad}</p>}</div></div></section></div></>;
};
