// VocabMake.tsx
// A new vocabulary lesson: choose the kind, the level and the activities, copy the request for your own Claude or Gemini, and paste the answer.
import React, { useEffect, useMemo, useState } from 'react';
import { QUIET } from './activityShell';
import { copyText, Found, HINT, Step } from './GuidedMake';
import { asVocab, readGuidedAnswer } from './guidedLesson';
import type { Got } from './guidedLesson';
import { ACTS, actOf, BEST, COUNTS, focusOf, kindOf, LEVELS, VOCAB, vocabAsk, vocabName } from './vocabLesson';
import type { VocabAsk } from './vocabLesson';

const KEEP = 'vocab-lesson', OTHER = 'Another one…', MOST = 5;
const CSS = `.bd .vm-a { display: flex; flex-wrap: wrap; gap: 8px; margin: 7px 0 0; } .bd .vm-a button { display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 5px 13px 5px 9px; border: 1px solid #CDD2E0; border-radius: 10px; background: #fff; color: #14182F; font-size: 15px; font-weight: 600; text-align: left; } .bd .vm-a button:hover { background: #F6F7FB; } .bd .vm-a i { display: grid; place-items: center; flex: none; width: 22px; height: 22px; border-radius: 6px; border: 1px solid #CDD2E0; font-size: 13px; font-style: normal; font-weight: 700; } .bd .vm-a [aria-pressed=true] { border-color: #4338CA; background: #F1F0FD; color: #372EB0; } .bd .vm-a [aria-pressed=true] i { border-color: #4338CA; background: #4338CA; color: #fff; } .bd .vm-h { padding-top: 12px; color: #565D78; font-size: 15px; font-weight: 500; }`;
const first = (kind: string): VocabAsk => ({ kind, focus: BEST, level: 'B1', n: '10', acts: kindOf(kind).acts, words: '', from: '', hard: '' });
/** Your choices of last time, on this computer. The words and the text belong to one lesson only. */
const kept = (): VocabAsk => {
  try {
    const x = JSON.parse(localStorage.getItem(KEEP) || 'null'); if (!x || !VOCAB.some(k => k.key === x.kind)) return first('phrasal'); const acts = Array.isArray(x.acts) ? x.acts.filter((k: any) => actOf(k)).slice(0, MOST) : [], f = first(x.kind);
    return { ...f, level: (LEVELS as readonly string[]).includes(x.level) ? x.level : f.level, n: COUNTS.includes(x.n) ? x.n : f.n, focus: typeof x.focus === 'string' ? x.focus : f.focus, hard: typeof x.hard === 'string' ? x.hard : '', acts: acts.length ? acts : f.acts };
  } catch { return first('phrasal'); /* a private window */ }
};

export const VocabMake: React.FC<{ onMade: (g: Got, level: string, name: string) => void }> = ({ onMade }) => {
  const [a, setA] = useState<VocabAsk>(kept), ideas = focusOf(a.kind, a.level), [other, setOther] = useState(() => a.focus !== BEST && !ideas.includes(a.focus)), [raw, setRaw] = useState(''), [bad, setBad] = useState(''), [copied, setCopied] = useState(false), text = a.kind === 'text';
  // An idea that is not for the new level goes away. What you typed yourself stays at every level. A new kind brings its own activities.
  const set = (v: Partial<VocabAsk>) => { setA(x => { const y = { ...x, ...v }; if (v.kind) { y.acts = kindOf(v.kind).acts; y.focus = BEST; } else if (v.level && !other && !focusOf(y.kind, y.level).includes(y.focus)) y.focus = BEST; return y; }); if (v.kind) setOther(false); setBad(''); };
  useEffect(() => { try { localStorage.setItem(KEEP, JSON.stringify({ ...a, words: '', from: '' })); } catch { /* a private window */ } }, [a]);
  const ask = useMemo(() => vocabAsk(a), [a]); useEffect(() => setCopied(false), [ask]);
  const got = useMemo(() => { try { const g = raw.trim() ? readGuidedAnswer(raw) : null; return g && asVocab(g); } catch (e) { console.error('Answer:', e); return null; } }, [raw]);
  const copy = async () => { const no = text && !a.from.trim() ? 'First paste your reading text.' : other && !a.focus.trim() ? 'First type your focus.' : !a.acts.length ? 'First choose one activity or more.' : ''; if (no) { setBad(no); return; } setBad(''); if (await copyText(ask, '.ru-r')) setCopied(true); else setBad(HINT); };
  const act = (k: string) => { if (a.acts.includes(k)) set({ acts: a.acts.filter(x => x !== k) }); else if (a.acts.length < MOST) set({ acts: [...a.acts, k] }); else setBad(`${MOST} activities are enough for one sheet of paper. Take one away first.`); };
  return <div className="rs"><style>{CSS}</style><div><h1>New vocabulary lesson</h1><div className="rs-2"><section className="rs-c" aria-label="What do you teach?"><h2>What do you teach?</h2>
    <div className="ru-row gm-r1"><label>Kind of lesson<select className="ac-f" value={a.kind} onChange={e => set({ kind: e.target.value })}>{VOCAB.map(k => <option key={k.key} value={k.key}>{k.name}</option>)}</select></label>
      <label>Level<select className="ac-f" value={a.level} onChange={e => set({ level: e.target.value })}>{LEVELS.map(l => <option key={l}>{l}</option>)}</select></label></div>
    <div className="ru-row gm-r1">{text ? <span /> : <label>Focus<select className="ac-f" value={other ? OTHER : a.focus} onChange={e => { const v = e.target.value; setOther(v === OTHER); set({ focus: v === OTHER ? '' : v }); }}><option>{BEST}</option>{ideas.map(f => <option key={f}>{f}</option>)}<option>{OTHER}</option></select></label>}
      <label>Words<select className="ac-f" value={a.n} onChange={e => set({ n: e.target.value })}>{COUNTS.map(n => <option key={n}>{n}</option>)}</select></label></div>
    {!text && other && <label>Which focus?<input className="ac-f" autoFocus={!a.focus} maxLength={140} {...QUIET} value={a.focus} placeholder="For example: phrasal verbs with put" onChange={e => set({ focus: e.target.value })} /></label>}
    <p className="vm-h">Activities, in this order. Click to add one or take it away.</p>
    <div className="vm-a" role="group" aria-label="Activities">{ACTS.map(x => { const n = a.acts.indexOf(x.key); return <button key={x.key} type="button" aria-pressed={n >= 0} onClick={() => act(x.key)}><i>{n >= 0 ? n + 1 : ''}</i>{x.name}</button>; })}</div>
    <p className="vm-h">Then speaking: a partner interview with the new words, and “Write down two…”. And a word list to keep.</p>
    <label>Words that you want (optional)<textarea className="ac-f gm-s" {...QUIET} maxLength={600} value={a.words} placeholder="For example: turn down, pick up, run out of" onChange={e => set({ words: e.target.value })} /></label>
    <label>{text ? 'Your reading text' : 'Your reading text (optional)'}<textarea className="ac-f gm-s" {...QUIET} maxLength={12000} value={a.from} placeholder={text ? 'Paste the text that your students read. The words come from it.' : 'Paste it, and the lesson uses words from it when they fit.'} onChange={e => set({ from: e.target.value })} /></label>
    <label>What is difficult for your students? (optional)<textarea className="ac-f gm-s" {...QUIET} maxLength={400} value={a.hard} placeholder="For example: they say “do a mistake”." onChange={e => set({ hard: e.target.value })} /></label></section>
    <section className="rs-c" aria-label="Write it"><h2>Now write it</h2>
      <Step n={1} t="Give this request to Claude or Gemini"><button type="button" className="bd-btn main" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy the request'}</button><textarea className="ac-f ru-r" readOnly aria-label="Request" value={ask} /></Step>
      <Step n={2} t="Paste its whole answer here"><textarea className="ac-f ru-a" style={{ marginTop: 0 }} aria-label="Answer of your AI" {...QUIET} spellCheck={false} value={raw} placeholder="The lesson is in one box. Click its Copy button, and paste it here." onChange={e => { setRaw(e.target.value); setBad(''); }} />{got && <Found g={got} vocab />}{raw.trim() && !got && <p className="ru-found no">There is no lesson in this answer. Copy the whole box with the lesson.</p>}{got && !got.l.length && <p className="ru-found no">There is no word list in this answer. You can use the lesson without it.</p>}</Step>
      <Step n={3}><button type="button" className="bd-btn main" disabled={!got} onClick={() => got && onMade(got, a.level, vocabName(a))}>Make the lesson</button>{bad && <p role="alert" style={{ marginTop: 10, color: '#A61B1B', fontWeight: 600 }}>{bad}</p>}</Step></section></div></div></div>;
};
