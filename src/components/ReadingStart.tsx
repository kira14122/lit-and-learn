// ReadingStart.tsx
// How a reading begins: the unit text of the week, a text that you have, a text with your own questions, or only a topic.
import React, { useEffect, useRef, useState } from 'react';
import { ActIcon, askLesson, QUIET } from './activityShell';
import type { Kept } from './activityShell';
import { BoardIcon } from './boardUi';
import { unwrap } from './activityText';
import { labelsOf } from './readingAnswer';
import { readOwn, splitOwn } from './readingImport';
import { fileText } from './readingFile';
import { ReadingUnit, UNIT_CSS } from './ReadingUnit';
import { countWords, ownLesson, PARTS, readLessonOf, readPrompt, setText, unnumber } from './readingText';
import type { Got, ReadDoc, Want } from './readingText';
import type { Writer } from './activityShell';

export const START_CSS = `${UNIT_CSS}
.bd .rs { flex: 1; min-height: 0; overflow: auto; background: #F3F6F8; } .bd .rs > div { width: min(1240px, 100%); margin: 0 auto; padding: 26px 20px 60px; } .bd .rs h1 { margin: 0 0 18px; font-size: 30px; font-weight: 500; } .bd .rs .bk { margin: -8px 0 8px -10px; }
.bd .rs-w { display: grid; gap: 14px; } .bd .rs-w button { display: grid; grid-template-columns: 56px minmax(0,1fr) auto; align-items: center; gap: 18px; width: 100%; padding: 22px; border: 1px solid #E1E4ED; border-radius: 16px; background: #fff; text-align: left; } .bd .rs-w button:hover { border-color: #4338CA; } .bd .rs-w i { display: grid; place-items: center; width: 56px; height: 56px; border-radius: 14px; background: #F1F0FD; color: #4338CA; } .bd .rs-w h2 { font-size: 21px; font-weight: 500; } .bd .rs-w p { margin-top: 3px; color: #565D78; } .bd .rs-w > button > svg { color: #565D78; }
.bd .rs-2 { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 18px; } .bd .rs-c { padding: 20px 22px; border: 1px solid #E1E4ED; border-radius: 16px; background: #fff; } .bd .rs-c h2 { font-size: 21px; font-weight: 500; } .bd .rs-c > p { margin-top: 3px; color: #565D78; font-size: 15px; } .bd .rs-c textarea.ac-f { height: min(48vh, 460px); min-height: 220px; margin-top: 12px; resize: vertical; overflow: auto; } .bd .rs-c label { display: block; margin-top: 14px; color: #565D78; font-size: 14px; } .bd .rs-c label .ac-f { margin-top: 6px; }
.bd .rs-e { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-top: 18px; } .bd .rs-e > div { display: flex; flex-wrap: wrap; gap: 10px; } .bd .rs-e > p { flex: 1 1 280px; color: #565D78; } .bd .rs-e > p.no { color: #A61B1B; font-weight: 600; } .bd .rs-l { max-height: 190px; margin-top: 10px; overflow: auto; padding: 12px 16px; border-radius: 12px; background: #FFF0CC; color: #6B4100; } .bd .rs-l p + p { margin-top: 5px; } .bd .rs-l b { font-weight: 700; }
@media (max-width: 820px) { .bd .rs-2 { grid-template-columns: minmax(0,1fr); } }
`;
export const MAX = 6700;
type Way = '' | 'unit' | 'long' | 'text' | 'own' | 'topic';
const FULL = Object.fromEntries(PARTS.filter(p => p.k !== 'head' && p.k !== 'lr' && p.k !== 'match' && p.k !== 'gram').map(p => [p.k, p.max])) as Want;

interface Props { s: Kept<ReadDoc>; d: ReadDoc; first: string;
  /** The text is ready: the lesson opens. */ onText: (d: ReadDoc, name: string) => void;
  /** Your own questions are in: now the proofs. */ onOwn: (d: ReadDoc, name: string, count: number) => void;
  onWritten: (r: Got, by: Writer) => void; onOwnAI: () => void }

export const ReadingStart: React.FC<Props> = ({ s, d, first, onText, onOwn, onWritten, onOwnAI }) => {
  const [way, setWay] = useState<Way>(d.rk ?? ''), [lab, setLab] = useState<Partial<ReadDoc>>({}), [text, setTextBox] = useState(d.text), [qs, setQs] = useState(''), [name, setName] = useState(''), [busy, setBusy] = useState(''), [bad, setBad] = useState(''), [left, setLeft] = useState<string[] | null>(null), [about, setAbout] = useState(''), [use, setUse] = useState(''), [words, setWords] = useState(300), [level, setLevel] = useState(d.level), pick = useRef<HTMLInputElement>(null), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const go = (w: Way) => { setWay(w); setBad(''); setLeft(null); };
  const tidy = (t: string) => unnumber(unwrap(t)).slice(0, MAX), keep = (n: string) => { const old = s.cur.current!.name.trim(); return n && (!old || old === first) ? n : s.cur.current!.name; };
  /** A whole worksheet goes into its two boxes by itself. */
  const share = (raw: string, all: boolean) => { const { rest, kind, unit, about: topic } = labelsOf(raw), x = splitOwn(rest); setLab({ ...(unit ? { unit } : {}), ...(topic ? { about: topic } : {}), ...(kind ? { rk: kind } : {}) }); if (x.title) setName(x.title); setTextBox(tidy(x.text)); if (x.questions) { setQs(x.questions); if (way === 'text') setWay('own'); } else if (all) setQs(''); return x; };
  const paste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => { const raw = e.clipboardData.getData('text/plain'), t = e.currentTarget; if (!raw || t.value.trim() && !(t.selectionStart === 0 && t.selectionEnd === t.value.length)) return; e.preventDefault(); setBad(''); const x = share(raw, false); if (unwrap(x.text).length > MAX) s.say('This text is too long for one lesson. The end was left out'); else if (x.questions) s.say(way === 'text' ? 'Your text has questions, so they are here too' : 'The questions are in the other box'); else if (x.title) s.say('The first line is now the title'); };
  const file = async (f: File | undefined) => {
    if (!f || busy) return; setBad(''); setLeft(null); setBusy('file');
    try { const x = share(await fileText(f), true); if (!alive.current) return; if (!x.text.trim()) setBad('I found no text in this file.'); else if (unwrap(x.text).length > MAX) setBad('This text is too long for one lesson. The end was left out.'); else if (!x.questions) setBad('This file has a text, but no questions. You can paste them, or use the text and let the AI write them.'); if (way !== 'own') setWay('own'); }
    catch (e: any) { console.error('File:', e); if (alive.current) setBad(e?.message === 'picture' ? 'This PDF is a scan, so there are no words to read in it. Try a Word file, or paste the text.' : e?.name === 'PasswordException' ? 'This PDF has a password.' : /\.doc$/i.test(f.name) ? 'This is an old Word file. Open it in Word, and save it as .docx.' : e?.message === 'kind' ? 'Choose a Word file (.docx) or a PDF.' : 'This file did not open. Try to paste the text instead.'); }
    finally { if (alive.current) setBusy(''); if (pick.current) pick.current.value = ''; }
  };
  const read = (sure = false) => {
    setBad(''); const t = tidy(text); if (countWords(t) < 20) { setBad('First add your text.'); return; } if (!qs.trim()) { onText(setText({ ...d, ...lab }, t), keep(name)); return; }
    const r = readOwn(qs); if (!r.qs.length) { setBad('I found no questions. Each question needs a number, for example “1.”, and each choice a letter, for example “A.”.'); return; }
    if (r.left.length && !sure) { setLeft(r.left); return; } onOwn(ownLesson({ ...d, ...lab }, t, r.qs), keep(name), r.qs.length);
  };
  const write = async () => {
    if (busy) return; if (about.trim().length < 3) { setBad('First type a topic.'); return; } setBad(''); setBusy('*');
    const a = await askLesson(readPrompt({ ...d, level, text: '' }, '', FULL, { about, words, use }), raw => { const g = readLessonOf(raw, { ...d, text: '' }); return g && countWords(g.text) > words * .5 ? g : null; }); if (!alive.current) return; setBusy('');
    if (typeof a === 'string') { setBad(a.replace('. You can still type everything yourself', '').replace(', or type them yourself', '')); return; } if (level !== d.level) s.doc(x => ({ ...x, level })); onWritten(a.r, a.by);
  };
  const Back = <button type="button" className="bd-tb bk" disabled={!!busy} onClick={() => go('')}><BoardIcon name="back" />Back</button>, Bad = (hint: string) => bad ? <p className="no" role="alert">{bad}</p> : <p>{hint}</p>;
  const Box = (v: string, on: (v: string) => void, label: string, ph: string, main = false) => <textarea className="ac-f" aria-label={label} {...QUIET} spellCheck={main} value={v} placeholder={ph} onPaste={main ? paste : undefined} onChange={e => { on(e.target.value); setBad(''); setLeft(null); }} />;
  const n = qs.trim() ? readOwn(qs).qs.length : 0;

  return <div className="rs"><input ref={pick} type="file" hidden accept=".docx,.pdf,.txt,.doc" onChange={e => void file(e.target.files?.[0])} /><div>
    {way === '' && <><h1>New reading</h1><div className="rs-w">{([['unit', 'unit', 'Unit text with grammar', 'Monday. A short text, simple questions, a talk, and your grammar point. Your own Gemini or Claude writes it.'], ['long', 'long', 'Long text with crossword', 'Wednesday. A long text, less direct questions, long answers, and words for a crossword. Your own Gemini or Claude writes it.'], ['text', 'text', 'I have a text', 'Paste it. The AI writes the questions.'], ['own', 'file', 'I have a text and questions', 'Your words stay the same. The AI only finds the answers in the text.'], ['topic', 'idea', 'I only have a topic', 'The AI writes the text and the questions.']] as [Way, string, string, string][]).map(([w, icon, h, p]) => <button key={w} type="button" onClick={() => go(w)}><i><ActIcon name={icon} size={24} /></i><span><h2>{h}</h2><p>{p}</p></span><ActIcon name="next" /></button>)}</div></>}
    {(way === 'unit' || way === 'long') && <>{Back}<ReadingUnit key={way} long={way === 'long'} s={s} d={d} onMade={(x, title, n) => onOwn(x, keep(title), n)} /></>}
    {way === 'text' && <>{Back}<h1>I have a text</h1><div className="rs-c">{Box(text, setTextBox, 'Text', 'Paste your text here', true)}</div><div className="rs-e">{Bad(text.trim() ? `${countWords(text)} words` : 'You can also open a Word file or a PDF.')}<div><button type="button" className="bd-btn" disabled={!!busy} onClick={() => pick.current?.click()}>{busy === 'file' ? 'Opening…' : 'Open a PDF or Word file'}</button><button type="button" className="bd-btn main" disabled={!text.trim() || !!busy} onClick={() => { setQs(''); const t = tidy(text); if (t) onText(setText({ ...d, ...lab }, t), keep(name)); }}>Use this text</button></div></div></>}
    {way === 'own' && <>{Back}<h1>I have a text and questions</h1><div className="rs-2"><div className="rs-c"><h2>{name || 'Your text'}</h2><p>{text.trim() ? `${countWords(text)} words` : 'Paste it, or open a file.'}</p>{Box(text, setTextBox, 'Text', 'Paste your text here. If you paste the whole worksheet, the questions go to the other box.', true)}</div>
      <div className="rs-c"><h2>Your questions</h2><p>{n ? `${n} ${n === 1 ? 'question' : 'questions'} found` : 'With numbers, A B C, and the answers if you have them.'}</p>{Box(qs, setQs, 'Questions', '1. Why did they start the project?\nA. They were bored.\nB. They wanted to help.\nC. They needed money.\n\nAnswers: 1 B')}</div></div>
      {left && <div className="rs-l" role="alert"><p><b>These lines are no question, so they will be left out:</b></p>{left.slice(0, 40).map((l, i) => <p key={i}>{l}</p>)}</div>}
      <div className="rs-e">{Bad('')}<div><button type="button" className="bd-btn" disabled={!!busy} onClick={() => pick.current?.click()}>{busy === 'file' ? 'Opening…' : 'Open a PDF or Word file'}</button><button type="button" className="bd-btn main" disabled={!text.trim() || !!busy} onClick={() => read(!!left)}>{!qs.trim() ? 'Use only the text' : left ? 'Leave them out and go on' : 'Read my questions'}</button></div></div></>}
    {way === 'topic' && <>{Back}<h1>I only have a topic</h1><div className="rs-c" style={{ maxWidth: 760 }}><label style={{ marginTop: 0 }}>What is the text about?<input className="ac-f" autoFocus maxLength={200} {...QUIET} value={about} placeholder="For example: a person who learns something new at sixty" onChange={e => { setAbout(e.target.value); setBad(''); }} /></label><label>Words to use in it (optional)<input className="ac-f" maxLength={300} {...QUIET} spellCheck={false} value={use} placeholder="neighbor, volunteer, look forward to" onChange={e => setUse(e.target.value)} /></label>
      <div style={{ display: 'flex', gap: 12 }}><label style={{ flex: 1 }}>Length<select className="ac-f" value={words} onChange={e => setWords(Number(e.target.value))}>{[150, 200, 250, 300, 350, 400, 500].map(n => <option key={n} value={n}>{n} words</option>)}</select></label><label style={{ flex: 1 }}>Level<select className="ac-f" value={level} onChange={e => setLevel(e.target.value)}>{['A2', 'B1', 'B2', 'C1'].map(l => <option key={l}>{l}</option>)}</select></label></div></div>
      <div className="rs-e" style={{ maxWidth: 760 }}>{Bad(busy ? 'This can take a minute or a little more.' : 'Read the text before class: an AI can make mistakes with facts.')}<div><button type="button" className="bd-btn" disabled={!!busy} onClick={onOwnAI}>Use my own AI</button><button type="button" className="bd-btn main" disabled={!!busy} onClick={() => void write()}>{busy === '*' ? 'Writing…' : 'Write with AI'}</button></div></div></>}
  </div></div>;
};
