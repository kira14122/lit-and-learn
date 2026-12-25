// ExamSend.tsx
// Exam Mode: sends the speaking scores to Grading, after you have checked the names.
//
// Grading keeps unfinished marks on this computer until every skill has a mark, and saves them then.
// The Speaking marks are put in the same place, exactly as if you had typed them there.
// A grade that is already finished is never changed from here.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MAX_OF, TESTS, fieldsFor, kindOf, marksOf, maxFor, parseScore, sameName, termOf, termOptions, tidyName } from './gradingFlowHelpers';
import { classesOf, clsKey, clsLabel, peopleIn, recOf, byStudent, type Cls } from './gradingClasses';
import { allRows, savesDone } from './gradingData';
import { missingOf, tidy, totalOf, type Entry, type Exam } from './examHelpers';
import { Dialog, type Toast } from './examUi';

const read = (k: string): any => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const box = (term: string, test: string): Record<string, any> => read(`ll_flow_${term}_${test}`) || {};
const hasMarks = (l: any) => !!l?.marks && Object.values(l.marks).some(v => v !== '');
const testOf = (label?: string | null) => (label === 'Final' ? 'Final Test' : TESTS.includes(label || '') ? (label as string) : '');
const two = (n: number) => Math.round(n * 100) / 100;

/** What the whole exam is out of in Grading: 100, or 50 or 100 for the First Test. */
const pointsIn = (q: Exam, term: string, test: string, cls: Cls, recs: any[], local: Record<string, any>, ids: string[]) => {
  if (test !== 'First Test') return { points: MAX_OF[test] || 100, choose: false };
  const chosen = (read('ll_flow_points') || {})[`${term}|${cls.level}|${cls.time}`];
  if (chosen) return { points: Number(chosen), choose: false };
  const graded = recs.find(r => kindOf(r) === 'graded'), typed = ids.map(i => local[i]).find(hasMarks);
  const used = Number(parseScore(graded)?.maxPoints) || Number(typed?.points) || 0;
  if (used) return { points: used, choose: false };
  // Nothing in Grading yet: speaking out of 10 belongs to an exam of 50, and out of 20 to an exam of 100.
  const own = Number(q.speaking_total) * 5;
  return own === 50 || own === 100 ? { points: own, choose: true } : { points: MAX_OF[test], choose: false };
};

/** Where this exam was sent, and which scores. It is kept on this computer, like the scores themselves. */
export interface Sent { term: string; test: string; cls: Cls; ids: Record<string, string>; scores: Record<string, number> }
const sentKey = (examId: string) => `ll_exam_sent_${examId}`;
export const readSent = (examId: string): Sent | null => { const s = read(sentKey(examId)); return s?.ids && s?.scores && s?.cls ? s : null; };

type Row = { e: Entry; id: string; from: number; to: number; tone: '' | 'ok' | 'warn' | 'bad'; text: string; can: boolean; on: boolean };

export const SendToGrading: React.FC<{ q: Exam; list: Entry[]; db: () => Promise<any>; toast: Toast; onClose: () => void; onSent: (s: Sent) => void }> = ({ q, list, db, toast, onClose, onSent }) => {
  const [earlier] = useState(() => readSent(q.id));   // opens where you sent it last time
  const when = new Date(q.starts_at || q.created_at);
  const [term, setTerm] = useState(() => earlier?.term || termOf(when)), [test, setTest] = useState(() => earlier?.test || testOf(q.exam_label));
  const [cls, setCls] = useState<Cls>(() => earlier?.cls || ({ level: q.class_level || q.title.match(/level\s*\d+/i)?.[0].replace(/^level\s*/i, 'Level ') || '', time: `${q.class_time || 'Morning'} Class` }));
  const [data, setData] = useState<{ term: string; students: any[]; rows: any[] } | null>(null), [failed, setFailed] = useState(false), [error, setError] = useState('');
  const [picked, setPicked] = useState<Record<string, string>>(() => earlier?.ids || {}), [ticked, setTicked] = useState<Record<string, boolean>>({});

  const turn = useRef(0);
  const load = useCallback(async () => {
    const mine = ++turn.current; setFailed(false);
    try {
      await savesDone();
      const sb = await db();
      const [students, rows] = await Promise.all([
        allRows((a, b) => sb.from('profiles').select('id,full_name,course_level,class_time,is_archived').eq('is_admin', false).order('id', { ascending: true }).range(a, b)),
        allRows((a, b) => sb.from('student_grades').select('*').eq('term', term).order('id', { ascending: true }).range(a, b)),
      ]);
      if (turn.current === mine) setData({ term, students: students.map(s => ({ ...s, full_name: tidyName(s.full_name) })), rows });
    } catch (e) { console.error('ExamSend load:', e); if (turn.current === mine) setFailed(true); }
  }, [db, term]);
  useEffect(() => { load(); }, [load]);
  const ready = data?.term === term ? data : null;

  const classes = useMemo(() => (ready ? classesOf(ready.students, ready.rows, term) : []), [ready, term]);
  const people = useMemo(() => (ready ? peopleIn(ready.students, ready.rows, term, cls) : []), [ready, term, cls]);
  const scored = useMemo(() => list.filter(e => e.status !== 'no_show' && !missingOf(e).length), [list]);
  const without = list.filter(e => e.status !== 'no_show' && missingOf(e).length);

  // Each name is matched with one student. You can change a match, and the ones not found are left for you.
  const auto = useMemo(() => {
    const names = people.map(p => ({ id: p.id as string, name: p.full_name as string })), out: Record<string, string> = {}, times: Record<string, number> = {};
    scored.forEach(e => { const m = sameName(e.name, names); if (m) { out[e.id] = m.id; times[m.id] = (times[m.id] || 0) + 1; } });
    Object.keys(out).forEach(k => { if (times[out[k]] > 1) delete out[k]; });
    return out;
  }, [scored, people]);

  /** The student for a name: your choice, else the match. Only students of this class count. */
  const idOf = (e: Entry) => { const id = picked[e.id]; return id === '' || people.some(p => p.id === id) ? id : auto[e.id] || ''; };

  const work = (): { rows: Row[]; plan: ReturnType<typeof pointsIn> } => {
    const local = box(term, test), g = byStudent(ready?.rows || []), ids = people.map(p => p.id);
    const plan = pointsIn(q, term, test, cls, ids.map(i => recOf(g.get(i), test)).filter(Boolean), local, ids);
    // Names that were not found come first, so you see them at once.
    const rows = [...scored].sort((a, b) => Number(!!(auto[a.id] || earlier?.ids[a.id])) - Number(!!(auto[b.id] || earlier?.ids[b.id]))).map((e): Row => {
      const id = idOf(e), from = totalOf(e) as number, rec = id ? recOf(g.get(id), test) : undefined, kind = kindOf(rec), l = id ? local[id] : undefined;
      const per = (kind === 'graded' ? maxFor(rec, test) : hasMarks(l) && l.points ? Number(l.points) : plan.points) / 5, to = two(from / Number(q.speaking_total) * per);
      const row = (tone: Row['tone'], text: string, can: boolean, on = can): Row => ({ e, id, from, to, tone, text, can, on: can && (ticked[e.id] ?? on) });
      if (!id) return row('warn', 'Choose the student', false);
      if (scored.some(x => x.id !== e.id && idOf(x) === id)) return row('bad', 'Chosen twice', false);
      if (kind === 'zero') return row('warn', 'Has a 0 in Grading', false);
      if (kind === 'na') return row('warn', 'Has N/A in Grading', false);
      if (kind === 'old') return row('warn', 'Has an older grade', false);
      const typed = hasMarks(l) ? String(l.marks.speaking ?? '') : '', saved = kind === 'graded' ? String(parseScore(rec).speaking ?? '') : '';
      const there = typed !== '' ? typed : saved;
      if (there !== '' && Number(there) === to) return row('ok', 'Already in Grading', false);
      if (kind === 'graded') return row('warn', `Finished with ${there || 0}. Change it in Grading`, false);
      if (there !== '') return row('warn', `Replaces ${there}`, true, false);
      return row('', 'New', true);
    });
    return { rows, plan };
  };
  const { rows, plan } = ready && test ? work() : { rows: [] as Row[], plan: { points: 0, choose: false } };
  const going = rows.filter(r => r.on), per = plan.points / 5, changed = !!plan.points && per !== Number(q.speaking_total);

  const send = () => {
    setError('');
    const now = work(), again = now.rows.filter(r => r.on), key = `ll_flow_${term}_${test}`, all = box(term, test), g = byStudent(ready?.rows || []);
    if (!again.length) return;
    again.forEach(r => {
      const l = all[r.id] || {}, rec = recOf(g.get(r.id), test), points = hasMarks(l) && l.points ? Number(l.points) : now.plan.points;
      const marks = hasMarks(l) ? l.marks : marksOf(rec, fieldsFor(rec, test, points));
      all[r.id] = { ...l, took: true, points, cls: l.cls || cls, marks: { ...marks, speaking: String(r.to) } };
    });
    try {
      localStorage.setItem(key, JSON.stringify(all));
      if (now.plan.choose) localStorage.setItem('ll_flow_points', JSON.stringify({ ...(read('ll_flow_points') || {}), [`${term}|${cls.level}|${cls.time}`]: now.plan.points }));
    } catch (e) { console.error('ExamSend:', e); setError('Not sent: this browser cannot keep the scores. Allow site data for this website, then try again.'); return; }
    // Remembered, so the Scores page can say what has been sent. Those that were already there count too.
    const kept = earlier && earlier.term === term && earlier.test === test && clsKey(earlier.cls) === clsKey(cls) ? earlier : null, sent: Sent = { term, test, cls, ids: { ...kept?.ids }, scores: { ...kept?.scores } };
    now.rows.filter(r => r.on || r.tone === 'ok').forEach(r => { sent.ids[r.e.id] = r.id; sent.scores[r.e.id] = r.from; });
    try { localStorage.setItem(sentKey(q.id), JSON.stringify(sent)); } catch { /* the scores were sent; only the note is missing */ }
    onSent(sent); toast(`${again.length} speaking score${again.length === 1 ? ' is' : 's are'} in Grading. Add the other marks there.`, 'success'); onClose();
  };

  const options = classes.some(c => clsKey(c) === clsKey(cls)) ? classes : [cls, ...classes], again = () => { setTicked({}); setError(''); }, reset = () => { setPicked({}); again(); };
  return (
    <Dialog label="Send to Grading" onClose={onClose} wide><h2>Send to Grading</h2>
      <div className="em-sendtop">
        <label className="gf-label">Exam<select className="gf-in" value={test} onChange={e => { setTest(e.target.value); again(); }}>{!test && <option value="">Choose</option>}{TESTS.map(t => <option key={t}>{t}</option>)}</select></label>
        <label className="gf-label">Class<select className="gf-in" value={clsKey(cls)} onChange={e => { const [level, time] = e.target.value.split('|'); setCls({ level, time }); reset(); }}>{options.map(c => <option key={clsKey(c)} value={clsKey(c)}>{clsLabel(c)}</option>)}</select></label>
        <label className="gf-label">Term<select className="gf-in" value={term} onChange={e => { setTerm(e.target.value); again(); }}>{termOptions(term).map(t => <option key={t}>{t}</option>)}</select></label>
      </div>
      {failed ? <div className="em-warn"><span>The students did not load. Check your connection.</span><button type="button" className="gf-link" onClick={load}>Try again</button></div>
        : !ready ? <p className="gf-grey">Loading the students…</p> : !test ? <p className="gf-grey">Choose the exam.</p>
          : !people.length ? <div className="em-warn"><span>Grading has no students in this class. Choose another class, or add the students in Grading first.</span></div> : <>
            {changed && <div className="em-warn" style={{ marginBottom: 10 }}><span>In Grading, Speaking is out of {tidy(per)} for this exam. The scores are changed to fit: {tidy(Number(q.speaking_total))} becomes {tidy(per)}.</span></div>}
            <div className="em-sendlist"><table className="em-table"><thead><tr><th style={{ width: 44 }}><span className="em-hide">Send</span></th><th style={{ width: '27%' }}>In the exam</th><th style={{ width: '32%' }}>In Grading</th><th className="r" style={{ width: '13%' }}>Speaking</th><th>{' '}</th></tr></thead>
              <tbody>{rows.map(r => <tr key={r.e.id}><td><input type="checkbox" aria-label={`Send ${r.e.name}`} checked={r.on} disabled={!r.can} onChange={() => setTicked(t => ({ ...t, [r.e.id]: !r.on }))} /></td><td><b>{r.e.name}</b></td>
                <td><select className="gf-in" aria-label={`${r.e.name} in Grading`} value={r.id} onChange={e => { setPicked(p => ({ ...p, [r.e.id]: e.target.value })); setTicked(t => { const n = { ...t }; delete n[r.e.id]; return n; }); }}><option value="">Not chosen</option>{people.map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></td>
                <td className="r"><b>{tidy(r.id ? r.to : r.from)}</b></td><td className={`st ${r.tone}`}>{r.text}</td></tr>)}</tbody></table></div>
            {!rows.length && <p className="gf-grey">No student has a full score yet.</p>}</>}
      {without.length > 0 && <p className="gf-grey" style={{ margin: '12px 0 0' }}>No full score, so not sent: {without.map(e => e.name).join(', ')}</p>}
      {error && <p className="em-err" role="alert">{error}</p>}
      <div className="em-btns" style={{ alignItems: 'center' }}><span className="gf-grey" style={{ flex: 1 }}>The scores stay on this computer until you add the other marks.</span><button type="button" className="gf-btn" data-first onClick={onClose}>Cancel</button><button type="button" className="gf-btn main" disabled={!going.length} onClick={send}>{going.length ? `Send ${going.length} score${going.length === 1 ? '' : 's'}` : 'Send'}</button></div>
    </Dialog>
  );
};
