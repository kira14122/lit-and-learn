// GuidedMake.tsx
// A new grammar lesson: choose the point, copy the request for your own Claude or Gemini, and paste the whole answer.
// Later, the other AI can check the finished lesson in the same way.
import React, { useEffect, useMemo, useState } from 'react';
import { QUIET } from './activityShell';
import { ABOUT, asGrammar, asVocab, countAnswers, guidedAsk, guidedCheck, POINTS, readGuidedAnswer, sheetName, SHEETS, wordOf } from './guidedLesson';
import { vocabCheck } from './vocabLesson';
import type { Ask, Got, GuidedDoc, Part } from './guidedLesson';

const KEEP = 'guided-lesson', OTHER = 'Another one…';
const FIRST: Ask = { gp: POINTS[0][1][2], level: 'B1', day: 'first', about: ABOUT[0], from: '', hard: '' };
/** Your choices of last time, on this computer. */
const kept = (): Ask => { try { const x = JSON.parse(localStorage.getItem(KEEP) || 'null'); if (x && typeof x === 'object') return { ...FIRST, ...Object.fromEntries(Object.entries(x).filter(([k, v]) => k in FIRST && k !== 'from' && typeof v === 'string')) } as Ask; } catch { /* a private window */ } return FIRST; };
export const copyText = async (t: string, box: string): Promise<boolean> => {
  try { await navigator.clipboard.writeText(t); return true; } catch { /* the browser does not allow it: the old way */ }
  const e = document.createElement('textarea'); e.value = t; e.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.append(e); e.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* not possible */ } e.remove();
  if (!ok) setTimeout(() => (document.querySelector(box) as HTMLTextAreaElement | null)?.select(), 50); return ok;
};
export const HINT = 'Press Cmd+C or Ctrl+C to copy the request.';
const wordsIn = (g: Got) => g.l.reduce((n, p) => n + p.b.reduce((m, b) => m + (b.k === 'words' ? b.l.filter(l => wordOf(l)[1]).length : 0), 0), 0);
const parts = (g: Got, vocab: boolean) => (vocab ? ['p', 's'] as const : ['d', 'p'] as const).map(w => { const n = g[w].length; return n ? `${sheetName(vocab ? 'vocab' : 'guided', w)}: ${n}${vocab ? '' : n === 1 ? ' part' : ' parts'}` : ''; }).filter(Boolean);
export const Step: React.FC<{ n: number; t?: string; children: React.ReactNode }> = ({ n, t, children }) => <div className="ru-st"><b>{n}</b><div>{t && <h3>{t}</h3>}{children}</div></div>;

export const Found: React.FC<{ g: Got; vocab?: boolean }> = ({ g, vocab = false }) => <><p className="ru-found" role="status">{[g.title, ...parts(g, vocab), `${countAnswers(g.d) + countAnswers(g.p)} answers`, wordsIn(g) ? `Word list: ${wordsIn(g)} words` : ''].filter(Boolean).join('. ').replace(/([?!])\. /g, '$1 ')}</p>
  {(vocab ? !g.p.length || !g.s.length : !g.d.length || !g.p.length) && <p className="ru-found no">I did not find {vocab ? !g.p.length ? 'the activities' : 'the speaking' : !g.d.length ? 'the Guided discovery' : 'the Practice'}. Did you copy the whole answer?</p>}</>;

export const GuidedMake: React.FC<{ onMade: (g: Got, a: Ask) => void }> = ({ onMade }) => {
  const [a, setA] = useState<Ask>(kept), [other, setOther] = useState(() => { const g = kept().gp; return !POINTS.some(p => p[1].includes(g)); }), [raw, setRaw] = useState(''), [bad, setBad] = useState(''), [copied, setCopied] = useState(false);
  const set = (v: Partial<Ask>) => { setA(x => ({ ...x, ...v })); setBad(''); };
  useEffect(() => { try { localStorage.setItem(KEEP, JSON.stringify({ ...a, from: '' })); } catch { /* a private window */ } }, [a]);
  const ask = useMemo(() => guidedAsk(a), [a]); useEffect(() => setCopied(false), [ask]);
  const got = useMemo(() => { try { const g = raw.trim() ? readGuidedAnswer(raw) : null; return g && asGrammar(g); } catch (e) { console.error('Answer:', e); return null; } }, [raw]);
  const copy = async () => { if (!a.gp.trim()) { setBad('First type your grammar point.'); return; } setBad(''); if (await copyText(ask, '.ru-r')) setCopied(true); else setBad(HINT); };
  return <div className="rs"><div><h1>New grammar lesson</h1><div className="rs-2"><section className="rs-c" aria-label="What do you teach?"><h2>What do you teach?</h2>
    <div className="ru-row gm-r1"><label>Grammar point<select className="ac-f" value={other ? OTHER : a.gp} onChange={e => { const v = e.target.value; setOther(v === OTHER); set({ gp: v === OTHER ? '' : v }); }}>{POINTS.map(([g, l]) => <optgroup key={g} label={g}>{l.map(p => <option key={p}>{p}</option>)}</optgroup>)}<option>{OTHER}</option></select></label>
      <label>Level<select className="ac-f" value={a.level} onChange={e => set({ level: e.target.value })}>{['A2', 'B1', 'B2', 'C1'].map(l => <option key={l}>{l}</option>)}</select></label></div>
    {other && <label>Which grammar point?<input className="ac-f" autoFocus={!a.gp} maxLength={140} {...QUIET} value={a.gp} placeholder="For example: so and such" onChange={e => set({ gp: e.target.value })} /></label>}
    <div className="ru-row"><label>Which lesson?<select className="ac-f" value={a.day} onChange={e => set({ day: e.target.value as Ask['day'] })}><option value="first">First lesson (Monday)</option><option value="second">Second lesson, more details (Tuesday)</option></select></label>
      <label>Situation<select className="ac-f" value={a.about} onChange={e => set({ about: e.target.value })}>{ABOUT.map(l => <option key={l}>{l}</option>)}</select></label></div>
    <label>Sentences from your reading text (optional)<textarea className="ac-f gm-s" {...QUIET} maxLength={900} value={a.from} placeholder="Paste two or three sentences with this grammar. The lesson begins with them." onChange={e => set({ from: e.target.value })} /></label>
    <label>What is difficult for your students? (optional)<textarea className="ac-f gm-s" {...QUIET} maxLength={400} value={a.hard} placeholder="For example: they say “I have seen him yesterday”." onChange={e => set({ hard: e.target.value })} /></label>
    <p className="ru-note">You get two worksheets, Guided discovery and Practice, with all the answers. Each one fits on one sheet, printed on both sides.</p></section>
    <section className="rs-c" aria-label="Write it"><h2>Now write it</h2>
      <Step n={1} t="Give this request to Claude or Gemini"><button type="button" className="bd-btn main" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy the request'}</button><textarea className="ac-f ru-r" readOnly aria-label="Request" value={ask} /></Step>
      <Step n={2} t="Paste its whole answer here"><textarea className="ac-f ru-a" style={{ marginTop: 0 }} aria-label="Answer of your AI" {...QUIET} spellCheck={false} value={raw} placeholder="The lesson is in one box. Click its Copy button, and paste it here." onChange={e => { setRaw(e.target.value); setBad(''); }} />{got && <Found g={got} />}{raw.trim() && !got && <p className="ru-found no">There is no lesson in this answer. Copy the whole box with the lesson.</p>}</Step>
      <Step n={3}><button type="button" className="bd-btn main" disabled={!got} onClick={() => got && onMade(got, a)}>Make the lesson</button>{bad && <p role="alert" style={{ marginTop: 10, color: '#A61B1B', fontWeight: 600 }}>{bad}</p>}</Step></section></div></div></div>;
};

/** The other AI does every exercise, and corrects what is wrong. */
export const GuidedSecond: React.FC<{ d: GuidedDoc; title: string; onUse: (g: Got | null) => void; onClose: () => void }> = ({ d, title, onUse, onClose }) => {
  const [raw, setRaw] = useState(''), [copied, setCopied] = useState(false), [bad, setBad] = useState(''), ask = useMemo(() => d.kind === 'vocab' ? vocabCheck(d, title) : guidedCheck(d, title), [d, title]);
  const got = useMemo(() => { try { const g = raw.trim() ? readGuidedAnswer(raw) : null; return g && (d.kind === 'vocab' ? asVocab(g) : asGrammar(g)); } catch { return null; } }, [raw]), full = (l: Part[]) => l.filter(p => p.b.length).length, half = !!got && SHEETS.some(v => got[v].length < full(d[v]));
  const less = got && !half ? countAnswers(d.d) + countAnswers(d.p) - countAnswers(got.d) - countAnswers(got.p) : 0;
  return <div className="rs-c gm-2"><div className="gm-h"><h2>Check it with the other AI</h2><button type="button" className="bd-tb" onClick={onClose}>Close</button></div><p>If Claude wrote the lesson, ask Gemini. If Gemini wrote it, ask Claude. It does every exercise itself and looks for mistakes.</p>
    <Step n={1} t="Give this to the other AI"><button type="button" className="bd-btn main" onClick={() => void copyText(ask, '.gm-r').then(ok => { setCopied(ok); setBad(ok ? '' : HINT); })}>{copied ? 'Copied' : 'Copy the lesson and the request'}</button>{bad && <><textarea className="ac-f gm-r" readOnly aria-label="Request" value={ask} /><p>{bad}</p></>}</Step>
    <Step n={2} t="Paste its whole answer here"><textarea className="ac-f ru-a" style={{ marginTop: 0, height: 130 }} aria-label="Answer of the other AI" {...QUIET} spellCheck={false} value={raw} onChange={e => setRaw(e.target.value)} />
      {raw.trim() && !got && <p className="ru-found no">There is no lesson in this answer. Copy the whole box with the lesson.</p>}{half && <p className="ru-found no">Some parts are missing in this answer. Copy it again, or keep your lesson as it is.</p>}
      {got && !half && (got.changes?.length ? <div className="ru-found gm-c" role="status"><p>It changed {got.changes.length} {got.changes.length === 1 ? 'thing' : 'things'}:</p><ul>{got.changes.map((c, i) => <li key={i}>{c}</li>)}</ul></div> : <p className="ru-found" role="status">{got.changes ? 'It found no mistakes.' : 'The lesson is here, but without a list of changes.'}</p>)}{less > 0 && (!got?.changes || got.changes.length > 0) && <p className="ru-found no">It has {less} {less === 1 ? 'answer' : 'answers'} less than your lesson. Look at the paper after you use it.</p>}</Step>
    {got && !half && (!got.changes || got.changes.length > 0) && <Step n={3}><button type="button" className="bd-btn main" onClick={() => onUse(got)}>Use the corrected lesson</button></Step>}
    {got && !half && got.changes?.length === 0 && <Step n={3}><button type="button" className="bd-btn main" onClick={() => onUse(null)}>Good, the lesson is checked</button></Step>}</div>;
};
