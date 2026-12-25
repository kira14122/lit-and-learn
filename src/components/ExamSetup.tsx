// ExamSetup.tsx
// Exam Mode: the form for a new class exam or make-up exam. It also edits an exam, and starts a new one from an old one.
import React, { useEffect, useRef, useState } from 'react';
import { getSupabaseClient } from '../supabaseClient';
import { LEVEL_OPTIONS, normaliseLevels } from './attendanceScoring';
import { EXAMINER, EXAMS, PERIODS, atTime, dayOf, examTitle, isMakeup, must, newCode, perSkill, same, shortDay, timeOf, type Exam, type RosterPerson } from './examHelpers';
import { Icon, Question, type Ask, type Toast } from './examUi';

type Section = { label: string; names: string };
const START = '14:45', END = '16:45';   // make-up exams
const split = (t: string) => t.split('\n').map(n => n.trim().replace(/\s+/g, ' ')).filter(Boolean);
const levelIn = (t: string) => t.match(/level\s*\d+/i)?.[0].replace(/\s+/, ' ') || (/business/i.test(t) ? 'Business English' : '');

export const ExamSetup: React.FC<{ kind: 'regular' | 'makeup'; from?: Exam; copy?: boolean; scored?: boolean; db: () => Promise<any>; toast: Toast; onBack: () => void; onSaved: (q: Exam) => void }> = ({ kind, from, copy, scored, db, toast, onBack, onSaved }) => {
  const editing = !!from && !copy, makeup = kind === 'makeup';
  const start = from?.starts_at ? new Date(from.starts_at) : null, end = from?.ends_at ? new Date(from.ends_at) : null;
  const [label, setLabel] = useState(from?.exam_label || EXAMS.find(x => from?.title.toLowerCase().includes(x.toLowerCase())) || '');
  const [level, setLevel] = useState(from ? from.class_level || levelIn(from.title) : ''), [time, setTime] = useState(from?.class_time || 'Morning');
  const [day, setDay] = useState(editing && start ? dayOf(start) : dayOf(new Date())), [a, setA] = useState(start ? timeOf(start) : '09:00'), [b, setB] = useState(end ? timeOf(end) : '11:00');
  const [examiner, setExaminer] = useState(from?.examiner_name || EXAMINER), [outOf, setOutOf] = useState(from?.speaking_total || 20);
  const [sections, setSections] = useState<Section[]>(() => {
    const m = new Map<string, string[]>(); (from?.roster || []).forEach(p => m.set(p.session, [...(m.get(p.session) || []), p.name]));
    return m.size ? Array.from(m, ([l, n]) => ({ label: l, names: n.join('\n') })) : [{ label: 'Section 1', names: '' }, { label: 'Section 2', names: '' }];
  });
  const [levels, setLevels] = useState<any>(null), [busy, setBusy] = useState(false), [filling, setFilling] = useState(false), [error, setError] = useState(''), [ask, setAsk] = useState<Ask | null>(null);
  const dbRef = useRef(db); dbRef.current = db;

  // The level of each class comes from the Attendance settings.
  useEffect(() => { (async () => { try { const { data } = await (await dbRef.current()).from('attendance_settings').select('value').eq('key', 'classes').maybeSingle(); setLevels(normaliseLevels(data?.value)); } catch { /* you can still choose the level */ } })(); }, []);
  const usual = time === 'Weekend' ? levels?.weekend : time === 'Morning' ? levels?.weekday : '';
  const shown = level || usual || '';
  const options = Array.from(new Set([...(LEVEL_OPTIONS as readonly string[]), ...(shown ? [shown] : [])]));

  const change = (i: number, names: string) => { setSections(l => l.map((s, n) => (n === i ? { ...s, names } : s))); setError(''); };
  /** Copies the names from Attendance. Attendance itself is only read. */
  const fill = async () => {
    setFilling(true);
    try {
      const get = (c: any) => c.from('attendance_students').select('name,section').eq('class_type', time === 'Weekend' ? 'weekend' : 'weekday').eq('active', true).order('name', { ascending: true });
      let { data, error: bad } = await get(await db());
      if (bad || !data?.length) ({ data, error: bad } = await get(getSupabaseClient()));   // the same list the check-in page reads
      if (bad) throw bad;
      if (!data?.length) { toast(`Attendance has no students in the ${time.toLowerCase()} class yet.`, 'error'); return; }
      const rows = data as { name: string; section: number | null }[], nos = Array.from(new Set(rows.map(r => r.section ?? 1))).sort((x, y) => x - y);
      setSections(nos.map(n => ({ label: `Section ${n}`, names: rows.filter(r => (r.section ?? 1) === n).map(r => r.name).join('\n') }))); setError('');
      toast(`${rows.length} students copied from Attendance`, 'success');
    } catch (e) { console.error('ExamSetup fill:', e); toast('The student list did not load. Please try again.', 'error'); } finally { setFilling(false); }
  };

  const save = async () => {
    if (!label) { setError('Choose the exam.'); return; }
    if (!day) { setError('Choose the date.'); return; }
    const from1 = atTime(day, makeup ? START : a), to1 = atTime(day, makeup ? END : b);
    if (Number.isNaN(from1.getTime()) || Number.isNaN(to1.getTime())) { setError('Fill in both times.'); return; }
    if (to1 <= from1) { setError('The exam must end after it starts.'); return; }
    let roster: RosterPerson[] = [];
    if (!makeup) {
      if (!shown) { setError('Choose the level.'); return; }
      roster = sections.flatMap(s => split(s.names).map(name => ({ name, session: s.label })));
      if (!roster.length) { setError('Add the students first.'); return; }
      const twice = roster.find((p, i) => roster.findIndex(x => same(x.name, p.name)) !== i);
      if (twice) { setError(`${twice.name} is on the list twice. If they are two students, add something to one name, such as a middle name.`); return; }
    }
    setBusy(true); setError('');
    const row: Record<string, unknown> = {
      title: makeup ? `Make-up exam, ${label}` : examTitle(label, shown), exam_label: label, kind, examiner_name: examiner.trim() || null,
      starts_at: from1.toISOString(), ends_at: to1.toISOString(), stay_open: false, roster,
      ...(makeup ? {} : { class_level: shown, class_time: time, speaking_total: outOf }),
    };
    try {
      const sb = await db();
      if (editing) { const [q] = await must(sb.from('exam_queues').update(row).eq('id', from!.id)); toast('Changes saved', 'success'); onSaved(q as Exam); return; }
      for (let n = 0; n < 5; n++) {
        const { data, error: bad } = await sb.from('exam_queues').insert([{ ...row, code: newCode(), display_mode: 'clock', is_open: true }]).select().single();
        if (data) { toast('Exam created', 'success'); onSaved(data as Exam); return; }
        if (bad?.code !== '23505') throw bad || new Error('try again');
      }
      throw new Error('try again');
    } catch (e: any) { console.error('ExamSetup save:', e); setError(/class_level|class_time|stay_open|schema cache/.test(e?.message || '') ? 'Not saved. Please run the database step in Supabase first.' : `Not saved: ${e?.message || 'try again'}`); } finally { setBusy(false); }
  };

  const past = day && atTime(day, makeup ? END : b) < new Date();
  return (<>
    <div className="em-bar"><button type="button" className="gh-home" disabled={busy} onClick={onBack}><Icon name="back" />{editing ? 'Edit exam' : makeup ? 'New make-up exam' : 'New class exam'}</button></div>
    <form className="gf-card" onSubmit={e => { e.preventDefault(); save(); }} style={makeup ? { minHeight: 0, maxWidth: 620 } : undefined}>
      <div className="em-form" style={makeup ? { gridTemplateColumns: 'minmax(0,1fr)' } : undefined}>
        <div className="set">
          <div><span className="gf-label">{makeup ? 'Make-up for' : 'Exam'}</span><div className="em-pick" role="group" aria-label="Exam">{EXAMS.map(x => <button key={x} type="button" aria-pressed={label === x} onClick={() => { setLabel(x); setError(''); }}>{x}</button>)}</div></div>
          {!makeup && <div className="em-two"><label className="gf-label">Level<select className="gf-in" value={shown} onChange={e => { setLevel(e.target.value); setError(''); }}><option value="">Choose</option>{options.map(o => <option key={o}>{o}</option>)}</select></label>
            <label className="gf-label">Class time<select className="gf-in" value={time} onChange={e => setTime(e.target.value)}>{PERIODS.map(p => <option key={p}>{p}</option>)}</select></label></div>}
          <label className="gf-label">Date<input type="date" className="gf-in" value={day} onChange={e => { setDay(e.target.value); setError(''); }} /></label>
          {!makeup && <div className="em-two"><label className="gf-label">Starts<input type="time" className="gf-in" value={a} onChange={e => { setA(e.target.value); setError(''); }} /></label><label className="gf-label">Ends<input type="time" className="gf-in" value={b} onChange={e => { setB(e.target.value); setError(''); }} /></label></div>}
          <label className="gf-label">Examiner<input className="gf-in" value={examiner} maxLength={80} onChange={e => setExaminer(e.target.value)} /></label>
          {!makeup && <div><span className="gf-label">Speaking is out of</span><div className="em-out"><div className="em-pick" role="group" aria-label="Speaking is out of">{Array.from(new Set([10, 20, outOf])).map(n => <button key={n} type="button" aria-pressed={outOf === n} disabled={scored && outOf !== n} onClick={() => setOutOf(n)}>{n}</button>)}</div><span className="gf-grey">{scored ? 'Fixed, because there are scores' : `Each skill is out of ${perSkill({ speaking_total: outOf } as Exam)}`}</span></div></div>}
        </div>
        {!makeup && <div>
          <div className="gf-h2row" style={{ margin: '0 0 12px' }}><h2>Students</h2><button type="button" className="gf-btn small ai" disabled={filling || time === 'Evening'} title={time === 'Evening' ? 'Attendance has a morning and a weekend class' : undefined} onClick={() => { if (sections.some(s => split(s.names).length)) setAsk({ title: 'Replace the names?', text: 'The names in the boxes will be replaced by your Attendance list.', yes: 'Replace', onYes: fill }); else fill(); }}>{filling ? 'Copying…' : 'Fill from Attendance'}</button></div>
          <div className="em-secs">{sections.map((s, i) => { const n = split(s.names).length; return <label key={i}><span><b>{s.label}</b><span className="gf-grey">{n} student{n === 1 ? '' : 's'}</span></span><textarea aria-label={`Students in ${s.label}`} value={s.names} onChange={e => change(i, e.target.value)} /></label>; })}</div>
          <div className="gf-h2row" style={{ margin: '10px 0 0' }}><span className="gf-grey">One name on each line. You can also paste a list.</span><span style={{ display: 'flex', gap: 18 }}>
            {sections.length > 1 && !split(sections[sections.length - 1].names).length && <button type="button" className="gf-link" onClick={() => setSections(l => l.slice(0, -1))}>Remove {sections[sections.length - 1].label}</button>}
            <button type="button" className="gf-link" onClick={() => setSections(l => { let n = l.length + 1; while (l.some(s => s.label === `Section ${n}`)) n++; return [...l, { label: `Section ${n}`, names: '' }]; })}>Add a section</button></span></div>
        </div>}
      </div>
      <div className="gf-foot"><span className={`gf-msg ${error ? 'bad' : past ? 'warn' : ''}`} role={error ? 'alert' : undefined}>{error || (past ? `This exam is in the past (${shortDay(atTime(day, '12:00').toISOString())}).` : makeup ? 'Always 2:45 to 4:45 PM. Students add their own names.' : 'Check-in closes by itself when the exam ends.')}</span>
        <button type="button" className="gf-btn" disabled={busy} onClick={onBack}>Cancel</button><button type="submit" className="gf-btn main" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Create exam'}</button></div>
    </form>
    {ask && <Question ask={ask} onClose={() => setAsk(null)} />}
  </>);
};
export const setupKind = (q: Exam) => (isMakeup(q) ? 'makeup' : 'regular') as 'regular' | 'makeup';
