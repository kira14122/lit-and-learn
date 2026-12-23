// GradingFlowGrades.tsx
// Step 3 of the new grading page: one student at a time.
import React, { useEffect, useRef, useState } from 'react';
import { isFormative, weightFor } from './gradingPolicy';
import {
  cleanMark, outOf, overMax, missing, totalOf, isLow, shareText, skillViews, tickId, kindOf, wasEmailed, type Field,
} from './gradingFlowHelpers';
import { Tick, Arrow, Sums } from './gradingFlowUi';
import type { Flow } from './GradingFlow';

export const GradesStep: React.FC<{ flow: Flow }> = ({ flow }) => {
  const { sel, roster, out, term, test } = flow;
  return (<>
    <div className="gf-g3">
      <section className="gf-list" aria-label="Students">
        <div className="cap gf-grey"><span>Students</span><span>{roster.filter(p => flow.full(p.id)).length} of {roster.length}</span></div>
        {roster.map(p => { const bad = flow.saveState(p.id) === 'error', ok = flow.full(p.id) && !bad; return (
          <button key={p.id} type="button" className="gf-stu" aria-pressed={sel?.id === p.id} onClick={() => flow.pick(p.id)}>
            <span className="n">{p.full_name}</span>{bad && <span className="e">Not saved</span>}<span className="m">{ok ? totalOf(flow.marks(p.id), flow.fields(p.id)) : ''}</span><span className="t">{ok && <Tick color="#0E9F6E" />}</span>
          </button>
        ); })}
        {out.length > 0 && (
          <button type="button" className="gf-stu out" aria-pressed={!sel} onClick={() => flow.pick(null)}>
            <span className="n">Did not take it</span><span className="m">{out.length}</span><span className="t">{out.every(p => ['zero', 'na'].includes(kindOf(flow.rec(p.id)))) && <Tick color="#0E9F6E" />}</span>
          </button>
        )}
      </section>
      {sel ? <OneStudent key={`${term}|${test}|${sel.id}`} flow={flow} /> : <NotTaken flow={flow} />}
    </div>
    {!sel && <div className="gf-foot"><button type="button" className="gf-btn" onClick={() => flow.goTo(2)}>Back</button><span className="gf-msg">No emails are sent to these students.</span><button type="button" className="gf-btn main" onClick={() => flow.goTo(4)}>Continue to feedback<Arrow /></button></div>}
  </>);
};

/** Students who did not take the exam: a 0, or N/A when they were not enrolled yet. */
const NotTaken: React.FC<{ flow: Flow }> = ({ flow }) => {
  // Attendance knows who joined after the exam. A 0 is never given for you: it lowers the term grade.
  const later = flow.out.filter(p => flow.attendance[p.id] === 'later' && kindOf(flow.rec(p.id)) === 'none');
  return (
    <section className="gf-mid" style={{ gridColumn: '2 / 4' }} aria-label="Did not take it">
      <div className="gf-outs">
        <div className="gf-whorow" style={{ marginBottom: 4 }}><h1 className="gf-who">Did not take it</h1>
          {later.length > 0 && <button type="button" className="gf-btn small" onClick={() => later.forEach(p => flow.setOutcome(p.id, 'na'))}>N/A for the {later.length} who enrolled later</button>}</div>
        <p className="gf-grey" style={{ margin: '0 0 16px' }}>0 if the student was enrolled. N/A if not enrolled yet.</p>
        {flow.out.map(p => {
          const k = kindOf(flow.rec(p.id)), a = flow.attendance[p.id], busy = flow.saveState(p.id) === 'saving';
          return (
            <div key={p.id} className="gf-outrow">
              <span>{p.full_name}</span>{a && a !== 'eligible' && <small>{a === 'not' ? 'Not eligible' : 'Enrolled later'}</small>}
              <span className="gf-pair" style={{ flex: 'none' }} role="group" aria-label={p.full_name}>
                {([['zero', '0'], ['na', 'N/A']] as const).map(([w, t]) => <button key={w} type="button" aria-pressed={k === w} disabled={busy} onClick={() => flow.setOutcome(p.id, k === w && !wasEmailed(flow.rec(p.id)) ? null : w)}>{t}</button>)}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
};

const OneStudent: React.FC<{ flow: Flow }> = ({ flow }) => {
  const { sel, roster, term, test, lessons } = flow, id = sel.id;
  const rec = flow.rec(id), l = flow.local(id), fields = flow.fields(id), m = flow.marks(id), ticks = l.ticks || [];
  const sent = kindOf(rec) === 'graded' && wasEmailed(rec);
  // A grade the student already has by email opens only when you ask, so it cannot be changed by accident.
  const [open, setOpen] = useState(!!l.marks);
  const old = kindOf(rec) === 'old', locked = old || (sent && !open);
  const [typing, setTyping] = useState('');            // its lessons wait until you leave the box
  const root = useRef<HTMLDivElement>(null);
  const boxesIn = () => Array.from(root.current?.querySelectorAll<HTMLInputElement>('[data-mark]') || []);
  useEffect(() => { if (!locked) { const f = boxesIn()[0]; f?.focus(); f?.select(); } /* eslint-disable-next-line */ }, [locked]);

  const over = overMax(m, fields), left = missing(m, fields), full = flow.full(id), max = outOf(fields);
  const sum = totalOf(m, fields), weight = weightFor(term, test), some = left.length < fields.length;
  const views = skillViews(m, fields, lessons, ticks), weak = views.filter(v => v.low && v.field.key !== typing);

  const leave = (f: Field) => {
    if (typing !== f.key) return;
    setTyping('');
    if (isLow(m[f.key], f)) return;
    // The mark is not low any more: its lessons go away, and so do their ticks.
    const gone = f.lessonKeys.flatMap(k => (lessons[k] || []).map(x => tickId(k, x.trim())));
    if (ticks.some(t => gone.includes(t))) flow.setLocal(id, { ticks: ticks.filter(t => !gone.includes(t)) });
  };
  const all = roster.every(p => flow.full(p.id));
  const next = () => {
    if (all) { flow.goTo(4); return; }
    const at = roster.findIndex(p => p.id === id);
    for (let k = 1; k <= roster.length; k++) { const p = roster[(at + k) % roster.length]; if (p.id !== id && !flow.full(p.id)) { flow.pick(p.id); return; } }
    flow.pick(roster[(at + 1) % roster.length].id);
  };
  const at = roster.findIndex(p => p.id === id), state = flow.saveState(id);
  const [msg, tone] = over.length ? [`${over[0].label} is out of ${over[0].max}`, 'bad']
    : state === 'error' ? ['Not saved yet. A copy is safe on this computer, and it will try again.', 'bad']
    : old ? ['This older grade has no marks by skill. To enter them, delete the grade in Results first.', '']
    : !some ? ['', ''] : left.length ? [`Kept on this computer. ${left.length === 1 ? `${left[0].label} has` : `${left.length} skills have`} no mark yet`, '']
    : state === 'saving' || l.marks ? ['Saving…', ''] : [sent ? 'Saved' + (flowEdited(rec) ? '. The student still has the earlier email' : '') : 'Saved', 'ok'];

  return (<>
    <section ref={root} className="gf-mid" aria-label="Grades">
      <div className="gf-whorow"><h1 className="gf-who">{sel.full_name}</h1>{sent && (open ? null : <button type="button" className="gf-btn small" onClick={() => setOpen(true)}>Change marks</button>)}</div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {fields.map((f, i) => {
          const v = m[f.key], bad = Number(v) > f.max, part = Math.min(100, Number(v) / f.max * 100 || 0);
          return (
            <label key={f.key} className={`gf-row${bad ? ' bad' : ''}`}>
              <span className="l">{f.label}</span>
              <span className="gf-bar" aria-hidden="true"><i style={{ width: `${part}%`, background: bad ? '#D92D20' : isLow(v, f) ? '#E39A1B' : '#4338CA' }} /></span>
              <input data-mark value={v} readOnly={locked} inputMode="decimal" autoComplete="off" aria-invalid={bad || undefined}
                onFocus={e => e.currentTarget.select()}
                onChange={e => { const c = cleanMark(e.target.value); if (c === null) return; setTyping(f.key); flow.typeMarks(id, { ...m, [f.key]: c }); }}
                onBlur={() => leave(f)}
                onKeyDown={e => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault(); leave(f);
                  const n = boxesIn()[i + 1]; if (n) n.focus(); else document.querySelector<HTMLInputElement>('[data-flow] [data-note]')?.focus();
                }} />
              <span className="x">/ {f.max}</span>
            </label>
          );
        })}
      </div>
    </section>
    <section className="gf-side" aria-label="Total, lessons and note">
      <Sums sum={over.length ? '—' : String(sum)} max={max} share={over.length ? '—' : shareText(sum / max * (isFormative(term, test) ? 100 : weight))} under={isFormative(term, test) ? 'of this test' : `out of ${weight}%`} />
      <div className="gf-h2row"><h2>Focus on{weak.length > 0 && <span className="gf-grey" style={{ marginLeft: 10, fontFamily: "'Figtree', system-ui, sans-serif" }}>{weak.length} skill{weak.length === 1 ? '' : 's'}</span>}</h2><button type="button" className="gf-link" onClick={flow.editLessons}>Edit lessons</button></div>
      <div className="gf-scroll"><div className={weak.length > 2 ? 'gf-tight' : ''}>
        {weak.map(v => (
          <div key={v.field.key} style={{ paddingBottom: weak.length > 2 ? 5 : 10 }}>
            <div style={{ minHeight: 32, display: 'flex', alignItems: 'center' }}><span className="gf-chip">{v.field.label}</span></div>
            {v.lessons.map(x => <label key={x.id} className={`gf-les${x.on ? ' on' : ''}`}><input type="checkbox" checked={x.on} onChange={() => flow.setLocal(id, { ticks: x.on ? ticks.filter(t => t !== x.id) : [...ticks, x.id] })} /><span>{x.text}</span></label>)}
            {!v.lessons.length && <button type="button" className="gf-link" onClick={flow.editLessons}>Add lessons</button>}
          </div>
        ))}
        {!weak.length && <p style={{ margin: '6px 0', color: '#565D78' }}>{full ? 'No skill is below 70%.' : 'Lessons appear here when a mark is low.'}</p>}
      </div></div>
      <label className="gf-label" style={{ marginTop: 10 }}>Your note
        <input data-note className="gf-in" value={l.note || ''} autoComplete="off" onChange={e => flow.setLocal(id, { note: e.target.value || undefined })} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); next(); } }} /></label>
    </section>
    <div className="gf-foot" style={{ gridColumn: '1 / -1' }}>
      <button type="button" className="gf-btn" onClick={() => flow.goTo(2)}>Back</button>
      <span className={`gf-msg ${tone}`} role="status">{msg}</span>
      {state === 'error' && <button type="button" className="gf-btn" onClick={() => flow.save(id)}>Try again</button>}
      <button type="button" className="gf-btn" disabled={at < 1} onClick={() => flow.pick(roster[at - 1].id)}>Previous student</button>
      <button type="button" className="gf-btn main" onClick={next}>{all ? 'Continue to feedback' : 'Next student'}<Arrow /></button>
    </div>
  </>);
};
const flowEdited = (rec: any) => { try { return !!JSON.parse(rec.score).editedSinceEmail; } catch { return false; } };
