// GradingHome.tsx
// The Grading section: the start page, the menu at the top, and the pages behind
// it (Grade an exam, Students, Results, Lessons, Progress reports). Grades, lessons and reports are the same records as before.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth, useUser } from '@clerk/clerk-react';
import { getSupabaseClient } from '../supabaseClient';
import { GradingFlow } from './GradingFlow';
import { ClassResults, StudentResults, pointsOf } from './GradingResults';
import { Students } from './GradingStudents';
import { ReportsPage } from './GradingReports';
import { LessonsPage, type LessonMap } from './GradingLessons';
import { allRows, savesDone, tried } from './gradingData';
import { TESTS, termOf, termOptions, tidyName, outcomeJson } from './gradingFlowHelpers';
import { byStudent, classesOf, classIn, classFigures, classLeft, clsKey, examStatus, peopleIn, reportLabel, termBefore, type Cls } from './gradingClasses';
import { FLOW_CSS } from './gradingFlowUi';
import { HOME_CSS, ClassMenu, Icon } from './gradingHomeUi';

type Page = 'home' | 'grade' | 'students' | 'results' | 'student' | 'lessons' | 'reports';
interface View { page: Page; id?: string; test?: string; open?: any; n?: number }
interface Loaded { term: string; rows: any[]; lessons: any[] | null; reports: any[] | null }

const read = (k: string): any => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const write = (k: string, v: any) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* the page works without it */ } };
const extra = async (what: string, ask: PromiseLike<any>): Promise<any[] | null> => {
  try { const { data, error } = await ask; if (error) throw error; return data || []; }
  catch (e) { console.error(`GradingHome ${what}:`, e); return null; }
};
// Another tab of the dashboard closes this page. Coming back opens it where you were.
let last: View = { page: 'home' };
let lastTerm = '';
/** Opens Grading on this student's results. Used by the Inbox. */
export const openStudent = (s: any) => { lastTerm = ''; last = { page: 'student', id: s.id }; write('ll_grading_class', { term: termOf(new Date()), level: s.course_level, time: s.class_time }); };

export const GradingHome: React.FC<{
  students: any[]; setStudents: React.Dispatch<React.SetStateAction<any[]>>;
  showToast: (t: string, ty: 'success' | 'error') => void;
}> = ({ students: list, setStudents, showToast }) => {
  // Names typed in capitals are shown in the normal way.
  const students = useMemo(() => list.map(s => ({ ...s, full_name: tidyName(s.full_name) })), [list]);
  const { getToken } = useAuth();
  const { user } = useUser();
  const teacherEmail = user?.primaryEmailAddress?.emailAddress || '';
  const tokenRef = useRef(getToken); tokenRef.current = getToken;
  const db = useCallback(async () => getSupabaseClient((await tokenRef.current({ template: 'supabase' })) || ''), []);

  const [view, setView] = useState<View>(() => (last.page === 'grade' ? { page: 'grade' } : last));
  const show = (v: View) => { last = v; setView(v); };
  const [at, setAt] = useState<{ term: string; cls: Cls | null }>(() => {
    const s = read('ll_grading_class') || read('ll_flow_place') || {};
    // A new visit opens on today's term. The class is the one you used last.
    return { term: lastTerm || termOf(new Date()), cls: s.level && s.time ? { level: s.level, time: s.time } : null };
  });
  const { term } = at;
  const choose = useCallback((t: string, c: Cls | null) => { lastTerm = t; setAt({ term: t, cls: c }); if (c) write('ll_grading_class', { term: t, ...c }); }, []);

  // ── The term's records ────────────────────────────────────────────────────
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const turn = useRef(0);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    setFailed(false);
    try {
      await savesDone();
      const sb = await db();
      const [rows, lessons, reports] = await Promise.all([
        allRows((a, b) => sb.from('student_grades').select('*').eq('term', term).order('id', { ascending: true }).range(a, b)),
        // These two only fill in a line on the start page, so a problem here never hides the grades.
        extra('lessons', sb.from('test_lessons').select('course_level,assessment_name,skill,lessons').eq('teacher_email', teacherEmail).eq('term', term)),
        extra('reports', sb.from('progress_reports').select('*').eq('term', reportLabel(term))),
      ]);
      if (turn.current === mine) setData({ term, rows, lessons, reports });
    } catch (e) { console.error('GradingHome load:', e); if (turn.current === mine) setFailed(true); }
  }, [db, term, teacherEmail]);
  const grading = view.page === 'grade';
  // While you grade, the grading page has its own list. This one is read again when you leave it.
  useEffect(() => { if (grading) { turn.current++; setData(null); } else load(); }, [grading, load]);
  const ready = data?.term === term ? data : null;

  const g = useMemo(() => byStudent(ready?.rows || []), [ready]);
  const classes = useMemo(() => (ready ? classesOf(students, ready.rows, term).map(cls => { const people = peopleIn(students, ready.rows, term, cls); return { cls, people, left: classLeft(people, g) }; }) : []), [students, ready, term, g]);
  // The class you used last, or the first one with something left to do.
  const here = classes.find(c => at.cls && clsKey(c.cls) === clsKey(at.cls)) || classes.find(c => c.left.tone === 'todo') || classes[0];
  const cls = here?.cls || null, people = here?.people || [];

  const grade = (open: any = {}) => { const c = cls || at.cls; show({ page: 'grade', n: (view.n || 0) + 1, open: { term, ...(c || {}), step: 1, sel: '', ...open } }); };
  const goTo = (p: string) => { if (p === 'grade') grade(); else show({ page: p as Page, n: (view.n || 0) + 1 }); };

  // ── Figures for the start page ────────────────────────────────────────────
  const exams = TESTS.map(t => examStatus(people, g, t)), finished = exams.filter(x => x.state === 'done').length, f = classFigures(people, g, term);
  const lessonsOf = (t: string) => (ready?.lessons || []).filter(r => r.course_level === cls?.level && r.assessment_name === t).reduce((n, r) => n + (Array.isArray(r.lessons) ? r.lessons.filter((x: any) => String(x || '').trim()).length : 0), 0);
  const filled = TESTS.filter(lessonsOf).length;
  const written = new Set((ready?.reports || []).map(r => r.student_id)), done = people.filter(p => written.has(p.id)).length;
  const openExam = (x: (typeof exams)[number]) =>
    x.state === 'done' ? show({ page: 'results' }) : grade({ test: x.test, step: x.state === 'none' ? 2 : x.state === 'grading' ? 3 : 4 });

  const remove = async (id: string, test: string): Promise<boolean> => {
    try {
      const { data: gone, error } = await (await db()).from('student_grades').delete().eq('user_id', id).eq('term', term).eq('assessment_name', test).select('id');
      if (error) throw error;
      if (!gone?.length) throw new Error('refresh the page and try again');
      // The copy on this computer goes too, so old marks cannot come back.
      const k = `ll_flow_${term}_${test}`, box = read(k); if (box?.[id]) { delete box[id]; write(k, box); }
      Object.keys(tried).filter(x => x === `${term}|${test}|${id}`).forEach(x => delete tried[x]);
      setData(d => (d ? { ...d, rows: d.rows.filter(r => !(r.user_id === id && r.assessment_name === test)) } : d));
      showToast('Grade deleted', 'success'); return true;
    } catch (e: any) { console.error('GradingHome delete:', e); showToast(`Not deleted: ${e?.message || 'try again'}`, 'error'); return false; }
  };

  /** A 0 or N/A for a student who has no result for this exam. */
  const outcome = async (id: string, test: string, what: 'zero' | 'na'): Promise<boolean> => {
    if (!cls) return false;
    try {
      const { data: row, error } = await (await db()).from('student_grades').insert([{ user_id: id, term, assessment_name: test, score: outcomeJson(what, term, test, null, pointsOf(people, g, test), cls), feedback: '', date_recorded: new Date().toISOString() }]).select().single();
      if (error?.code === '23505') { showToast('This exam already has a result. The list was refreshed.', 'error'); await load(); return true; }
      if (error || !row) throw error || new Error('try again');
      setData(d => (d ? { ...d, rows: [...d.rows, row] } : d)); return true;
    } catch (e: any) { console.error('GradingHome outcome:', e); showToast(`Not saved: ${e?.message || 'try again'}`, 'error'); return false; }
  };
  /** Opens step 3 on a student who has no marks yet: ticked as having taken the exam. */
  const marks = (id: string, test: string) => { const k = `ll_flow_${term}_${test}`, box = read(k) || {}; write(k, { ...box, [id]: { ...box[id], took: true } }); grade({ test, step: 3, sel: id }); };
  const lessonRows = (test: string, m: LessonMap) => setData(d => (d && cls ? { ...d, lessons: [...(d.lessons || []).filter(r => !(r.course_level === cls.level && r.assessment_name === test)), ...Object.entries(m).map(([skill, lessons]) => ({ course_level: cls.level, assessment_name: test, skill, lessons }))] } : d));

  // ── Drawing ───────────────────────────────────────────────────────────────
  const filters = (
    <span className="gh-sel"><select aria-label="Term" value={term} onChange={e => choose(e.target.value, cls || at.cls)}>{termOptions(term).map(o => <option key={o}>{o}</option>)}</select>
      <ClassMenu cls={ready ? cls : at.cls} rows={classes} onPick={c => choose(term, c)} /></span>
  );
  const card = (p: string, title: string, text: string, foot: string) => (
    <button type="button" className="gh-card" onClick={() => goTo(p)}><span className="ic"><Icon name={p} /></span><span className="t">{title}</span><span className="d">{text}</span><span className="f">{ready ? foot : '\u00A0'}</span></button>
  );
  // Nothing in this term yet: say where the last grades are.
  const before = termBefore(term), empty = !!ready && people.length > 0 && !people.some(p => g.has(p.id));
  const note = empty && termOptions(term).includes(before) ? <div className="gh-note"><span>No grades in {term} yet.</span><button type="button" className="gf-btn small" onClick={() => choose(before, cls)}>See {before}</button></div> : null;
  const problem = <div className="gf-card"><div className="gf-body"><h1>The grades for {term} did not load</h1><p className="gf-grey" style={{ margin: '10px 0 18px' }}>Nothing is lost. Check your connection, then try again.</p><button type="button" className="gf-btn main" onClick={load}>Try again</button></div></div>;
  const waiting = <div className="gf-card"><div className="gf-body gf-grey">Loading…</div></div>;
  const who = view.page === 'student' ? people.find(p => p.id === view.id) : null;
  const active = view.page === 'student' ? 'results' : view.page;

  let body: React.ReactNode;
  if (grading) body = <GradingFlow key={view.n || 0} students={students} setStudents={setStudents} showToast={showToast} open={view.open} onClass={choose} />;
  else if (view.page === 'students') body = <Students key={view.n || 0} students={students} setStudents={setStudents} showToast={showToast} db={db} cls={cls || at.cls} openId={view.id} onChanged={load}
    onResults={s => { const c = classIn(s, g.get(s.id), term); if (!ready || !c) { showToast(ready ? `${s.full_name} has no results in ${term}` : 'Still loading. Please try again.', 'error'); return; } choose(term, c); show({ page: 'student', id: s.id }); }} />;
  else if (failed) body = problem;
  else if (view.page === 'home') body = (
    <div className="gh-grid">
      <section className="gh-card" aria-label="Grade an exam"><span className="ic"><Icon name="grade" /></span><h2 className="t">Grade an exam</h2><p className="d">Enter the marks, write the feedback and send it</p>
        <div className="gh-exams">{exams.map(x => (
          <button key={x.test} type="button" className="gh-exam" disabled={!ready} onClick={() => openExam(x)}><span>{x.test}</span><span className={`gh-st ${!ready || x.state === 'none' ? '' : x.state === 'done' ? 'done' : 'todo'}`}><i />{ready ? x.text : 'Loading'}</span></button>))}</div>
        <div className="f" style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 14, paddingTop: 18 }}><span>{ready ? `${finished} of 4 exams finished` : ''}</span>
          <button type="button" className="gf-btn main" disabled={!ready} onClick={() => grade({ test: (exams.find(x => x.state === 'grading' || x.state === 'email') || exams.find(x => x.state === 'none') || exams[3]).test })}>Start grading</button></div>
      </section>
      <div className="gh-four">
        {card('students', 'Students', 'Add, edit or archive students', `${people.length} student${people.length === 1 ? '' : 's'}`)}
        {card('results', 'Results', 'See every student’s marks and term grade', !f.n ? 'No term grades yet' : f.soFar ? `${f.n} of ${people.length} have a grade so far` : `${f.passed} of ${f.n} passed`)}
        {card('lessons', 'Lessons', 'What each exam covered', ready?.lessons ? `${filled} of 4 exams filled in` : 'Did not load')}
        {card('reports', 'Progress reports', 'Write, check and print them', !ready?.reports ? 'Did not load' : done ? `${done} of ${people.length} ready` : 'None written yet')}
      </div>
    </div>
  );
  else if (!ready) body = waiting;
  else if (!cls) body = <div className="gf-card"><div className="gh-filters gh-left">{filters}</div><p className="gf-grey" style={{ padding: '0 32px' }}>There are no classes in {term}. A class appears here when it has students.</p></div>;
  else if (who) body = <StudentResults key={who.id} who={who} mine={g.get(who.id) || []} term={term} cls={cls} test={view.test} others={t => people.some(p => (g.get(p.id) || []).some(r => r.assessment_name === t))}
    onBack={() => show({ page: 'results' })} onTest={t => show({ ...view, test: t })} onGrade={(test, step, sel) => grade({ test, step, sel })} onReport={() => show({ page: 'reports', id: who.id })} onEdit={() => show({ page: 'students', id: who.id, n: (view.n || 0) + 1 })} onDelete={async t => { const ok = await remove(who.id, t); if (ok) show({ ...view, test: t }); return ok; }} />;
  else if (view.page === 'lessons') body = <LessonsPage filters={filters} term={term} level={cls.level} teacherEmail={teacherEmail} db={db} rows={ready.lessons} test={view.test || TESTS.find(t => !lessonsOf(t)) || TESTS[0]}
    onTest={test => show({ ...view, test })} onRows={(test, m) => { if (!view.test) show({ ...view, test }); lessonRows(test, m); }} onGrade={test => grade({ test })} onRetry={load} />;
  else if (view.page === 'reports') body = <ReportsPage key={term} filters={filters} note={note} people={people} g={g} term={term} cls={cls} rows={ready.reports} author={teacherEmail} db={db} sel={view.id} onSel={id => show({ ...view, id })} onRetry={load} showToast={showToast}
    onSaved={row => setData(d => (d ? { ...d, reports: [row, ...(d.reports || []).filter(r => r.student_id !== row.student_id)] } : d))} onPronoun={(id, pronoun) => setStudents(all => all.map(x => (x.id === id ? { ...x, pronoun } : x)))} />;
  else body = <ClassResults filters={filters} note={note} people={people} g={g} term={term} cls={cls} onOpen={id => show({ page: 'student', id })} onSend={test => grade({ test, step: 4 })} onMarks={marks} onOutcome={outcome} />;

  return (
    <div className="gf">
      <style>{FLOW_CSS + HOME_CSS}</style>
      {view.page === 'home' ? <div className="gh-top"><h1>Grading</h1>{filters}</div> : (
        <div className="gh-bar"><button type="button" className="gh-home" onClick={() => show({ page: 'home' })}><Icon name="back" size={18} />Grading</button>
          <nav className="gh-nav" aria-label="Grading">{[['grade', 'Grade an exam'], ['students', 'Students'], ['results', 'Results'], ['lessons', 'Lessons'], ['reports', 'Progress reports']].map(([p, l]) => <button key={p} type="button" aria-current={active === p ? 'page' : undefined} onClick={() => goTo(p)}>{l}</button>)}</nav></div>
      )}
      {body}
    </div>
  );
};
