// GradingFlowFeedback.tsx
// Step 4 of the new grading page: choose the lessons, write the feedback, review
// the real email, send it, and go to the next student.
import React, { useEffect, useRef, useState } from 'react';
import { askAI } from '../aiGenerator';
import {
  outOf, totalOf, shareText, readsLikeAForm, skillViews, quickNote, notePrompt, changePrompt, tidyNote, noteProblem, mentions, emailFor, isEmail, isSent, wasEmailed, kindOf, type Facts,
} from './gradingFlowHelpers';
import { isFormative, weightFor } from './gradingPolicy';
import { Tick, Arrow, Sums } from './gradingFlowUi';
import type { Flow } from './GradingFlow';

export const FeedbackStep: React.FC<{ flow: Flow }> = ({ flow }) => {
  const list = flow.roster, sel = flow.sel || list[0];
  const sent = (id: string) => isSent(flow.rec(id)) && flow.local(id).text === undefined && !flow.local(id).marks;
  // The last thing that happened, shown under the next student after a send.
  const [last, setLast] = useState('');
  return (
    <div className="gf-g4">
      <section className="gf-list" aria-label="Students">
        <div className="cap gf-grey"><span>Sent</span><span>{list.filter(p => sent(p.id)).length} of {list.length}</span></div>
        {list.map(p => (
          <button key={p.id} type="button" className="gf-stu" aria-pressed={p.id === sel.id} onClick={() => { setLast(''); flow.pick(p.id); }}>
            <span className="n">{p.full_name}</span>{sent(p.id) && <span className="s">Sent</span>}<span className="t">{sent(p.id) && <Tick color="#0E9F6E" />}</span>
          </button>
        ))}
      </section>
      <One key={`${flow.term}|${flow.test}|${sel.id}`} flow={flow} who={sel} sent={sent} last={last} setLast={setLast} />
    </div>
  );
};

const One: React.FC<{ flow: Flow; who: any; sent: (id: string) => boolean; last: string; setLast: (s: string) => void }> = ({ flow, who, sent, last, setLast }) => {
  const id = who.id, { term, test, lessons, roster } = flow;
  const rec = flow.rec(id), l = flow.local(id), fields = flow.fields(id), m = flow.marks(id), ticks = l.ticks || [], text = flow.text(id);
  const views = skillViews(m, fields, lessons, ticks), order = [...views.filter(v => v.low), ...views.filter(v => !v.low)];
  const graded = flow.full(id);
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [old, setOld] = useState<string[]>([]);
  const [ask, setAsk] = useState('');
  const [busy, setBusy] = useState<'' | 'ai' | 'send' | 'save'>('');
  const [review, setReview] = useState(false);
  const [note, setNoteMsg] = useState<[string, string]>(['', '']);
  const [address, setAddress] = useState('');
  const [changing, setChanging] = useState(false);   // the email address is open for a correction
  const textRef = useRef(text); textRef.current = text;
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const say = (t = '', tone = '') => { setLast(''); setNoteMsg([t, tone]); };
  const put = (t: string) => { if (t === textRef.current) return; setOld(o => [...o, textRef.current]); flow.setLocal(id, { text: t }); };
  const facts: Facts = { name: who.full_name, test, views, note: l.note || '' };

  // The AI's text is checked before you see it. A wrong mark is never shown.
  const useAI = async (prompt: string, must: string[], f: Facts, fresh = false) => {
    if (busy) return;
    setBusy('ai'); say();
    const before = textRef.current;
    let good = '', problem = 'the AI did not answer';
    for (let i = 0; i < 2 && !good; i++) {
      let raw: string | null = null;
      try { raw = await askAI(i ? `${prompt}\n\nYour last answer had a mistake: ${problem}. Write it again without this mistake.` : prompt); } catch (e) { console.error('GradingFlow AI:', e); }
      if (!raw) break;
      const t = tidyNote(raw), p = noteProblem(t, f, must) || (fresh && !i && readsLikeAForm(t) ? 'it was written like a form, with a skill and a colon, not like a teacher talking' : null);
      if (p) problem = p; else good = t;
    }
    if (!alive.current) return;                       // you moved to another student
    setBusy('');
    if (!good) say(problem === 'the AI did not answer' ? 'The AI did not answer. Try again, or use Quick note.' : `The AI text was not used: ${problem}. Try again, or use Quick note.`, 'warn');
    else if (textRef.current !== before) say('You typed while the AI was writing, so your text was kept.', 'warn');
    else { put(good); say('Please read it before you send it.'); }
  };
  const chosen = views.flatMap(v => v.lessons.filter(x => x.on).map(x => x.text));
  const write = () => useAI(notePrompt(facts), chosen, facts, true);
  const change = (how: string) => {
    if (!text.trim() || !how.trim()) { if (!text.trim()) say('Write the feedback first', 'warn'); return; }
    const inIt = views.flatMap(v => v.lessons.map(x => x.text)).filter(x => mentions(text, x) && !how.toLowerCase().includes(x.toLowerCase()));
    setAsk(''); useAI(changePrompt(facts, text, how), /remove|without|delete|only/i.test(how) ? [] : inIt, { ...facts, note: `${facts.note} ${text} ${how}` });
  };

  const toReview = async () => {
    if (!graded) return;
    if (!text.trim()) { say('Write the feedback first', 'warn'); return; }
    if (busy) return;
    setBusy('save'); say();
    const ok = await flow.save(id);
    if (!alive.current) return;
    setBusy('');
    if (ok) setReview(true); else say('Not saved, so the email is not ready. Try again.', 'bad');
  };
  const send = async () => {
    if (busy) return;
    setBusy('send'); say();
    const why = await flow.send(id);
    if (!alive.current) return;
    setBusy('');
    if (why) { say(`Not sent: ${why}`, 'bad'); flow.notify(`The email to ${who.full_name} was not sent: ${why}`, false); return; }
    const at = roster.findIndex(p => p.id === id);
    let to: any = null;
    for (let k = 1; k < roster.length && !to; k++) { const p = roster[(at + k) % roster.length]; if (!sent(p.id)) to = p; }
    setReview(false); setOld([]);
    setNoteMsg(['', '']); setLast(to ? `Sent to ${who.full_name}` : `Sent to ${who.full_name}. Everyone has their email.`);
    flow.notify(to ? `Email sent to ${who.full_name}` : `Email sent to ${who.full_name}. Everyone has their email.`, true);
    if (to) flow.pick(to.id);
  };

  if (!graded) return (<>
    <section className="gf-mid" style={{ gridColumn: '2 / 4' }}>
      <div className="gf-whorow" style={{ marginBottom: 0 }}><h1 className="gf-who">{who.full_name}</h1></div>
      <p className="gf-grey">{kindOf(rec) === 'old' ? 'This older grade has no marks by skill. You can see it in Results.' : 'The marks are not complete yet.'}</p>
      <div style={{ marginTop: 14 }}><button type="button" className="gf-btn" onClick={() => flow.goTo(3)}>Enter the marks</button></div>
    </section>
    <div className="gf-foot" style={{ gridColumn: '1 / -1' }}><button type="button" className="gf-btn" onClick={() => flow.goTo(3)}>Back</button><span className="gf-msg ok" role="status">{last}</span></div>
  </>);

  const total = totalOf(m, fields), max = outOf(fields), weight = weightFor(term, test), formative = isFormative(term, test);
  const others = roster.some(p => p.id !== id && !sent(p.id)), mail = isEmail(who.email);
  const state = flow.saveState(id);
  const shown: [string, string] = last ? [last, 'ok'] : note[0] ? note : busy === 'ai' ? ['The AI is writing…', ''] : state === 'error' ? ['Not saved yet. A copy is safe on this computer, and it will try again.', 'bad'] : review || !text ? ['', ''] : [sent(id) ? 'Sent' : l.text === undefined ? 'Saved' : 'Kept on this computer', 'ok'];
  return (<>
    {!review ? (<>
      <section className="gf-less" aria-label="Lessons to focus on"><div>
        <div className="gf-h2row" style={{ marginTop: 0 }}><h2>Focus on</h2><button type="button" className="gf-link" onClick={flow.editLessons}>Edit lessons</button></div>
        {order.map(v => { const op = opened[v.field.key] ?? v.low; return (
          <div key={v.field.key} style={{ borderTop: '1px solid #E8EBF2' }}>
            <button type="button" className={`gf-acc${v.low ? ' low' : ''}`} aria-expanded={op} onClick={() => setOpened(o => ({ ...o, [v.field.key]: !op }))}><span>{v.field.label}</span><em>{v.value} / {v.field.max}</em></button>
            {op && <div style={{ paddingBottom: 8 }}>
              {v.lessons.map(x => <label key={x.id} className={`gf-les${x.on ? ' on' : ''}`}><input type="checkbox" checked={x.on} onChange={() => flow.setLocal(id, { ticks: x.on ? ticks.filter(t => t !== x.id) : [...ticks, x.id] })} /><span>{x.text}</span></label>)}
              {!v.lessons.length && <button type="button" className="gf-link" onClick={flow.editLessons}>Add lessons</button>}
            </div>}
          </div>
        ); })}
      </div></section>
      <section className="gf-mid" aria-label="Feedback">
        <div className="gf-fbhead"><div><h1 className="gf-who">{who.full_name}</h1>{sent(id) && <span className="gf-sent"><Tick size={14} />Email sent</span>}</div>
          <Sums sum={String(total)} max={max} share={shareText(total / max * (formative ? 100 : weight))} under={formative ? 'of this test' : `out of ${weight}%`} /></div>
        <label className="gf-label" style={{ marginTop: 16 }}>Your note<input className="gf-in" value={l.note || ''} autoComplete="off" onChange={e => flow.setLocal(id, { note: e.target.value || undefined })} /></label>
        <div className="gf-tools" style={{ marginTop: 20 }}>
          <span className="gf-grey" style={{ marginRight: 'auto' }}>Feedback</span>
          <button type="button" className="gf-btn small" disabled={!!busy} onClick={() => { put(quickNote({ name: who.full_name, test, term, rec, marks: m, fields, lessons, ticks, history: flow.historyOf(id) })); say(); }}>Quick note</button>
          <button type="button" className="gf-btn small ai" disabled={!!busy} onClick={write}>{busy === 'ai' ? 'Writing…' : 'Write with AI'}</button>
        </div>
        <textarea className="gf-text" aria-label="Feedback" value={text} placeholder="Tick the lessons, then choose Quick note or Write with AI. Or just type here." onChange={e => { flow.setLocal(id, { text: e.target.value }); if (note[0] || last) say(); }} onBlur={() => { if (flow.local(id).text !== undefined) flow.save(id); }} />
        <div className="gf-tools">
          <button type="button" className="gf-btn small" disabled={!!busy} onClick={() => change('Make it shorter.')}>Shorter</button>
          <button type="button" className="gf-btn small" disabled={!!busy} onClick={() => change('Make it a little warmer and more encouraging.')}>Warmer</button>
          <input className="gf-in" style={{ flex: '1 1 130px', width: 'auto', minWidth: 0, height: 42, marginTop: 0, fontSize: 15 }} aria-label="Ask for a change" placeholder="Ask for a change" value={ask} autoComplete="off" onChange={e => setAsk(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); change(ask); } }} />
          <button type="button" className="gf-btn small" disabled={!!busy || !old.length} onClick={() => { flow.setLocal(id, { text: old[old.length - 1] }); setOld(o => o.slice(0, -1)); say(); }}>Undo</button>
        </div>
      </section>
    </>) : (
      <section className="gf-mail" aria-label="Email">
        <div className="to">{mail && !changing ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}><span><span style={{ color: '#565D78' }}>To</span> {who.email}</span>
            <button type="button" className="gf-link" disabled={!!busy} onClick={() => { setAddress(String(who.email).trim()); setChanging(true); say(); }}>Change</button></div>
        ) : (
          <form style={{ display: 'flex', alignItems: 'center', gap: 10 }} onSubmit={async e => { e.preventDefault(); if (!isEmail(address)) { say('This email address is not complete', 'warn'); return; } const why = await flow.setEmail(id, address.trim()); if (!why) setChanging(false); say(why || 'Email address saved', why ? 'bad' : 'ok'); }}>
            {mail ? <span style={{ color: '#565D78' }}>To</span> : <span style={{ color: '#7A4A00' }}>No email address</span>}<input className="gf-in" style={{ flex: 1, marginTop: 0, height: 42 }} aria-label="Email address" autoFocus={changing} value={address} onChange={e => setAddress(e.target.value)} /><button type="submit" className="gf-btn small">Save address</button>{mail && <button type="button" className="gf-btn small" onClick={() => { setChanging(false); say(); }}>Cancel</button>}
          </form>
        )}</div>
        <iframe title="The email" sandbox="" srcDoc={emailFor({ name: who.full_name, test, term, rec, history: flow.historyOf(id) }).html} />
      </section>
    )}
    <div className="gf-foot" style={{ gridColumn: '1 / -1' }}>
      {!review && <button type="button" className="gf-btn" disabled={!!busy} onClick={() => flow.goTo(3)}>Back</button>}
      <span className={`gf-msg ${shown[1]}`} role="status">{shown[0]}</span>
      {!review ? <button type="button" className={`gf-btn${sent(id) ? '' : ' main'}`} disabled={!text.trim() || !!busy} onClick={toReview}>{sent(id) ? 'See or send again' : 'Review email'}<Arrow /></button> : (<>
        <button type="button" className="gf-btn" disabled={!!busy} onClick={() => { setReview(false); setChanging(false); say(); }}>Back to edit</button>
        <button type="button" className="gf-btn main" disabled={!mail || changing || !!busy} onClick={send}>{busy === 'send' ? 'Sending…' : `${wasEmailed(rec) ? 'Send again' : 'Send'}${others ? ' and next student' : ''}`}<Arrow /></button>
      </>)}
    </div>
  </>);
};
