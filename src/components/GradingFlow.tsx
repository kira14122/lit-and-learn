// GradingFlow.tsx
// The new grading page: exam, students, grades, then feedback and send.
// It sits beside the current Grading Portal and uses the same grades, lessons
// and email, so either page can be used at any time.
//
// Saving: every key you type is kept on this computer at once. When the marks
// are complete they go to the database by themselves. The computer's copy is
// removed only after the database has confirmed the save.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth, useUser } from '@clerk/clerk-react';
import { getSupabaseClient } from '../supabaseClient';
import { LessonsDialog } from './GradingLessons';
import { isFormative, weightFor } from './gradingPolicy';
import { eligibilityFor } from './attendanceEligibility';
import { normaliseSchedule, todayInNewYork } from './attendanceScoring';
import {
  TESTS, MAX_OF, LEVELS, TIMES, termOf, termOptions, kindOf, isSent, parseScore, fieldsFor, marksOf, isComplete,
  scoreJson, outcomeJson, emailFor, emailSubject, isEmail, sameName, examFor, type Lessons, type Marks, type Field,
} from './gradingFlowHelpers';
import { FLOW_CSS, Tick, Arrow } from './gradingFlowUi';
import { allRows, chain, tried, savesDone } from './gradingData';
import { byStudent, classesOf, examStatus, peopleIn, savedClass, clsKey, clsLabel, type Cls } from './gradingClasses';
import { GradesStep } from './GradingFlowGrades';
import { FeedbackStep } from './GradingFlowFeedback';

/** What this computer keeps for one student and exam. */
export interface Local {
  took?: boolean;        // ticked or unticked by hand in step 2
  cls?: Cls;             // the class those marks were typed in
  points?: number;       // what those marks are out of
  marks?: Marks;         // typed, and not yet confirmed by the database
  base?: string;         // the saved score those marks started from
  text?: string;         // feedback not yet confirmed by the database
  ticks?: string[];
  note?: string;
}
export type Attendance = 'eligible' | 'not' | 'later';

/** Everything the steps need. */
export interface Flow {
  term: string; test: string; roster: any[]; out: any[]; sel: any | null; lessons: Lessons;
  fields: (id: string) => Field[];
  rec: (id: string) => any; local: (id: string) => Local; historyOf: (id: string) => any[];
  marks: (id: string) => Marks; full: (id: string) => boolean; text: (id: string) => string;
  setLocal: (id: string, change: Partial<Local>) => void;
  typeMarks: (id: string, m: Marks) => void;
  save: (id: string) => Promise<boolean>; saveState: (id: string) => 'saving' | 'error' | 'ok';
  setOutcome: (id: string, what: 'zero' | 'na' | null) => Promise<void>;
  send: (id: string) => Promise<string | null>;
  setEmail: (id: string, email: string) => Promise<string | null>;
  attendance: Record<string, Attendance>;
  notify: (text: string, ok: boolean) => void;
  pick: (id: string | null) => void; goTo: (step: number) => void; editLessons: () => void;
}

const read = (k: string): any => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const write = (k: string, v: any) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const boxKey = (term: string, test: string) => `ll_flow_${term}_${test}`;

export const GradingFlow: React.FC<{
  students: any[]; setStudents: React.Dispatch<React.SetStateAction<any[]>>;
  showToast: (t: string, ty: 'success' | 'error') => void;
  /** Where to open: the class, the exam and the step. */
  open?: Partial<{ term: string; level: string; time: string; test: string; step: number; sel: string | null }>;
  onClass?: (term: string, cls: Cls) => void;
}> = ({ students, setStudents, showToast, open, onClass }) => {
  const { getToken } = useAuth();
  const { user } = useUser();
  const teacherEmail = user?.primaryEmailAddress?.emailAddress || '';
  const tokenRef = useRef(getToken); tokenRef.current = getToken;
  const db = useCallback(async () => getSupabaseClient((await tokenRef.current({ template: 'supabase' })) || ''), []);

  // ── Where you are ─────────────────────────────────────────────────────────
  const start = useRef<any>(null);
  if (!start.current) {
    const s = read('ll_flow_place') || {};
    let oldTerm = '', oldTest = '';
    try { oldTerm = localStorage.getItem('ll_term') || ''; oldTest = localStorage.getItem('ll_test') || ''; } catch { /* use the defaults */ }
    start.current = {
      term: s.term || oldTerm || termOf(new Date()), level: LEVELS.includes(s.level) ? s.level : 'Level 4', time: TIMES.includes(s.time) ? s.time : TIMES[0],
      test: TESTS.includes(s.test) ? s.test : TESTS.includes(oldTest) ? oldTest : TESTS[0], step: [1, 2, 3, 4].includes(s.step) ? s.step : 1, sel: s.sel === null ? null : s.sel || '',
      ...open,
    };
  }
  const [place, setPlace] = useState<{ term: string; level: string; time: string; test: string; step: number; sel: string | null }>(start.current);
  const { term, level, time, test, step } = place;
  useEffect(() => { write('ll_flow_place', place); }, [place]);
  const onClassRef = useRef(onClass); onClassRef.current = onClass;
  useEffect(() => { onClassRef.current?.(term, { level, time }); }, [term, level, time]);
  const cls = useMemo<Cls>(() => ({ level, time }), [level, time]);

  // ── Grades and this computer's copy. Refs hold the newest values, because a
  //    save can finish after the screen has moved on. ─────────────────────────
  const [grades, setGradesState] = useState<{ term: string; rows: any[] } | null>(null);
  const gradesRef = useRef(grades);
  const setGrades = (fn: (g: { term: string; rows: any[] } | null) => { term: string; rows: any[] } | null) => { gradesRef.current = fn(gradesRef.current); setGradesState(gradesRef.current); };
  const [loadError, setLoadError] = useState(false);
  const boxes = useRef<Record<string, Record<string, Local>>>({});
  const [, redraw] = useState(0);
  const box = (t: string, x: string) => { const k = boxKey(t, x); return (boxes.current[k] ||= read(k) || {}); };
  const fullWarned = useRef(false);
  const kept = (t: string, x: string): Record<string, Local> => (fullWarned.current ? box(t, x) : read(boxKey(t, x)) || {});
  const putLocal = (t: string, x: string, id: string, change: Partial<Local>) => {
    // Starts from what is on the computer now: a save that ends after you left the page writes here too.
    const k = boxKey(t, x), all = kept(t, x), next: any = { ...all[id], ...change };
    Object.keys(next).forEach(f => next[f] === undefined && delete next[f]);
    boxes.current[k] = { ...all, [id]: next };
    if (!Object.keys(next).length) delete boxes.current[k][id];
    if (!write(k, boxes.current[k]) && !fullWarned.current) { fullWarned.current = true; showToast('This browser cannot keep a copy of your typing. Finish each student before you leave.', 'error'); }
    redraw(v => v + 1);
  };

  const termRef = useRef(term); termRef.current = term;
  const loadGrades = useCallback(async () => {
    const t = termRef.current;
    setLoadError(false);
    try {
      // Saves still running from a moment ago finish first, so the list is never older than they are.
      await savesDone();
      const sb = await db();
      const rows = await allRows((a, b) => sb.from('student_grades').select('*').eq('term', t).order('id', { ascending: true }).range(a, b));
      if (termRef.current === t) setGrades(() => ({ term: t, rows }));
    } catch (e) { console.error('GradingFlow load:', e); if (termRef.current === t) setLoadError(true); }
  }, [db]);
  useEffect(() => { setGrades(() => null); loadGrades(); }, [term, loadGrades]);
  const ready = grades?.term === term;

  const findRec = (t: string, x: string, id: string) => {
    const g = gradesRef.current;
    return g?.term === t ? g.rows.filter(r => r.user_id === id && r.assessment_name === x).sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))[0] : undefined;
  };
  const putRec = (t: string, r: any) => setGrades(g => (g?.term === t ? { term: t, rows: [r, ...g.rows.filter(x => x.id !== r.id)] } : g));

  // ── The class ─────────────────────────────────────────────────────────────
  const rows = ready ? grades!.rows : null;
  const classes = useMemo(() => (rows ? classesOf(students, rows, term) : []), [students, rows, term]);
  const [added, setAdded] = useState<string[]>([]);      // added here: shown even in a past term
  const people = useMemo(() => {
    if (!rows) return [];
    const list = peopleIn(students, rows, term, cls), more = students.filter(s => added.includes(s.id) && s.course_level === level && s.class_time === time && !list.some(p => p.id === s.id));
    return more.length ? [...list, ...more].sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '')) : list;
  }, [students, rows, term, cls, added, level, time]);

  // ── Lessons ───────────────────────────────────────────────────────────────
  const [lessons, setLessons] = useState<Lessons>({});
  const [lessonsReady, setLessonsReady] = useState(false), [lessonTry, setLessonTry] = useState(0);
  /** Opens the lessons. If they did not load before, they are loaded again. */
  const openLessons = () => { setShowLessons(true); if (!lessonsReady) setLessonTry(n => n + 1); };
  const [showLessons, setShowLessons] = useState(false);
  useEffect(() => {
    let off = false; setLessons({}); setLessonsReady(false);
    if (!teacherEmail) return;
    (async () => {
      try {
        const sb = await db();
        const { data, error } = await sb.from('test_lessons').select('skill,lessons').eq('teacher_email', teacherEmail).eq('term', term).eq('course_level', level).eq('assessment_name', test);
        if (error) throw error;
        if (!off) setLessons(Object.fromEntries((data || []).map((r: any) => [r.skill, r.lessons || []])));
        if (!off) setLessonsReady(true);
      } catch (e) { console.error('GradingFlow lessons:', e); if (!off) showToast('The lessons for this exam did not load. Refresh the page.', 'error'); }
    })();
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teacherEmail, term, level, test, db, lessonTry]);

  // ── Attendance: who was eligible. Morning class only, like the Exams tab. ──
  const [att, setAtt] = useState<{ key: string; state: 'loading' | 'none' | 'error' | 'ok'; by: Record<string, Attendance> }>({ key: '', state: 'none', by: {} });
  const names = people.map(p => `${p.id}:${p.full_name}`).join('|');
  const attKey = `${term}|${test}|${level}|${time}|${names}`;
  useEffect(() => {
    if (time !== 'Morning Class' || !people.length) { setAtt({ key: attKey, state: 'none', by: {} }); return; }
    let off = false; setAtt({ key: attKey, state: 'loading', by: {} });
    (async () => {
      try {
        const sb = await db();
        const { data: set, error } = await sb.from('attendance_settings').select('key,value').in('key', ['exams', 'schedule', 'calendar', 'no_class_days']);
        if (error) throw error;
        const val = (k: string) => (set || []).find((r: any) => r.key === k)?.value;
        const exam = examFor((val('exams')?.list || []) as any[], test, term);
        if (!exam) { if (!off) setAtt({ key: attKey, state: 'none', by: {} }); return; }
        const cal = val('calendar') || {};
        const closures = [...(cal.closures || []), ...((val('no_class_days')?.dates || []) as string[]).map(d => ({ from: d, to: d, label: 'No class' }))];
        const { data: list, error: e2 } = await sb.from('attendance_students').select('id,name,section,active,archived_at,enrolled_from').eq('class_type', 'weekday');
        if (e2) throw e2;
        // A class archived after the exam still counts for it.
        const roster = (list || []).filter((r: any) => r.active || (r.archived_at && String(r.archived_at) >= exam.from))
          .map((r: any) => ({ id: r.id, name: r.name, section: r.section ?? 1, enrolledFrom: r.enrolled_from || undefined }));
        const logs = await allRows((a, b) => sb.from('attendance_logs').select('id, student_id, session, check_in, check_out, log_date, na').gte('log_date', exam.from).lte('log_date', exam.to).order('id', { ascending: true }).range(a, b));
        const res: any = eligibilityFor(exam as any, roster as any, logs as any, { classType: 'weekday', schedule: normaliseSchedule(val('schedule')), closures, today: todayInNewYork() } as any);
        const by: Record<string, Attendance> = {};
        people.forEach(p => {
          const who: any = sameName(p.full_name, roster), row = who && res.rows.find((r: any) => r.stu.id === who.id);
          if (!row) return;
          if (who.enrolledFrom && who.enrolledFrom > exam.to) by[p.id] = 'later';
          else if (row.eligible) by[p.id] = 'eligible';
          else if (res.ended) by[p.id] = 'not';
        });
        if (!off) setAtt({ key: attKey, state: 'ok', by });
      } catch (e) { console.error('GradingFlow attendance:', e); if (!off) setAtt({ key: attKey, state: 'error', by: {} }); }
    })();
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attKey, db]);
  const attNow = att.key === attKey ? att : { key: attKey, state: 'loading' as const, by: {} as Record<string, Attendance> };

  // The First Test can be out of 50 or 100. Your choice is kept for this class; on another
  // computer it is read from the grades already saved.
  const [chosen, setChosen] = useState<Record<string, number>>(() => read('ll_flow_points') || {});
  const pointsKey = `${term}|${level}|${time}`;
  const pointsFor = (x: string): number => {
    if (x !== 'First Test') return MAX_OF[x];
    if (chosen[pointsKey]) return chosen[pointsKey];
    const done = people.map(p => findRec(term, x, p.id)).find(r => kindOf(r) === 'graded');
    return Number(parseScore(done)?.maxPoints) || MAX_OF[x];
  };
  const choosePoints = (n: number) => {
    const next = { ...chosen, [pointsKey]: n };
    setChosen(next); write('ll_flow_points', next);
    // Marks typed but not finished follow the new choice.
    people.forEach(p => { if (box(term, 'First Test')[p.id]?.marks) putLocal(term, 'First Test', p.id, { points: n }); });
  };
  const points = pointsFor(test);
  const fieldsOf = (id: string) => fieldsFor(findRec(term, test, id), test, points);

  const local = (id: string): Local => box(term, test)[id] || {};
  const rec = (id: string) => findRec(term, test, id);
  /** Marks win, then your own tick, then attendance. */
  const took = (id: string): boolean => {
    const k = kindOf(rec(id));
    if (k === 'graded' || k === 'old') return true;
    const l = local(id);
    if (l.took !== undefined) return l.took;
    if (k !== 'none') return false;
    return !!l.marks || attNow.by[id] === 'eligible';
  };
  // Until attendance has loaded, some students are neither in nor out.
  const undecided = attNow.state === 'loading' && people.some(p => kindOf(rec(p.id)) === 'none' && local(p.id).took === undefined && !local(p.id).marks);
  const roster = people.filter(p => took(p.id)), out = people.filter(p => !took(p.id));
  const sel = roster.find(p => p.id === place.sel) || (place.sel === null && out.length ? null : roster[0]) || null;

  // ── Saving ────────────────────────────────────────────────────────────────
  // One save at a time for each student, so a slow one can never overwrite a newer one.
  const [state, setState] = useState<Record<string, 'saving' | 'error'>>({});
  const mark = (k: string, s?: 'saving' | 'error') => setState(o => { const n = { ...o }; if (s) n[k] = s; else delete n[k]; return n; });
  const queue = <T,>(k: string, work: () => Promise<T>): Promise<T> => {
    const next = (chain[k] || Promise.resolve()).then(work, work);
    chain[k] = next.catch(() => undefined);
    return next;
  };

  const putGrade = async (t: string, x: string, id: string, old: any, score: string, feedback: string): Promise<any> => {
    const sb = await db(), k = `${t}|${x}|${id}`;
    if (old) {
      const { data, error } = await sb.from('student_grades').update({ score, feedback }).eq('id', old.id).select().single();
      if (error || !data) throw error || new Error('Nothing was updated');
      putRec(t, data); return data;
    }
    // If the reply to an earlier try was lost, this shows that the record found now is ours.
    const before = tried[k]; tried[k] = score;
    const { data, error } = await sb.from('student_grades').insert([{ user_id: id, term: t, assessment_name: x, score, feedback, date_recorded: new Date().toISOString() }]).select().single();
    if (error?.code === '23505') {
      const { data: there } = await sb.from('student_grades').select('*').eq('user_id', id).eq('term', t).eq('assessment_name', x).order('id', { ascending: true }).range(0, 0);
      if (there?.[0]) { putRec(t, there[0]); throw Object.assign(new Error('exists'), { exists: true, rec: there[0], ours: there[0].score === before || there[0].score === score }); }
    }
    if (error || !data) throw error || new Error('The grade was not saved');
    putRec(t, data); return data;
  };

  const profileClass = (id: string): Cls | undefined => { const s = studentsRef.current.find(p => p.id === id); return s?.course_level && s?.class_time ? { level: s.course_level, time: s.class_time } : undefined; };
  const nameOf = (id: string) => studentsRef.current.find(s => s.id === id)?.full_name || 'This student';
  const studentsRef = useRef(students); studentsRef.current = students;
  /** Writes one student's marks and feedback, if there is anything new and the marks are complete. */
  const saveIn = (t: string, x: string, id: string): Promise<boolean> => {
    const k = `${t}|${x}|${id}`;
    const work = async (): Promise<boolean> => {
      const old = findRec(t, x, id), l = box(t, x)[id] || {};
      if (gradesRef.current?.term !== t || (l.marks === undefined && l.text === undefined)) return !box(t, x)[id]?.marks;
      const fields = fieldsFor(old, x, l.points), had = marksOf(old, fields), m = l.marks || had;
      if (!isComplete(m, fields)) { mark(k); return false; }
      const newMarks = kindOf(old) !== 'graded' || fields.some(f => Number(m[f.key]) !== Number(had[f.key]));
      const text = l.text ?? old?.feedback ?? '', newText = text !== (old?.feedback || '');
      // Clears only what was saved: anything typed since then stays and is saved next.
      const settle = (saved: any) => {
        const now = kept(t, x)[id] || {}, same = (a: any, b: any) => JSON.stringify(a) === JSON.stringify(b);
        putLocal(t, x, id, { ...(same(now.marks, l.marks) ? { marks: undefined, base: undefined, points: undefined, cls: undefined } : { base: saved?.score }), ...(now.text === l.text ? { text: undefined } : {}) });
      };
      if (!newMarks && !newText) { settle(old); mark(k); return true; }
      mark(k, 'saving');
      try {
        settle(await putGrade(t, x, id, old, scoreJson(m, fields, t, x, old, true, l.cls || savedClass(old) || profileClass(id)), text));
        mark(k); return true;
      } catch (e: any) {
        // Our own save, whose reply never arrived: go on from it.
        if (e?.exists && e.ours && findRec(t, x, id)) return work();
        if (e?.exists) { putLocal(t, x, id, { marks: undefined, base: undefined, points: undefined }); mark(k); showToast(`${nameOf(id)} already has a ${x} grade. It has been loaded.`, 'error'); return false; }
        console.error('GradingFlow save:', e); mark(k, 'error'); return false;
      }
    };
    return queue(k, work);
  };
  const timers = useRef<Record<string, any>>({});
  const saveSoon = (t: string, x: string, id: string) => {
    const k = `${t}|${x}|${id}`; clearTimeout(timers.current[k]);
    timers.current[k] = setTimeout(() => { delete timers.current[k]; saveRef.current(t, x, id); }, 700);
  };
  const saveRef = useRef(saveIn); saveRef.current = saveIn;
  const save = (id: string) => saveIn(term, test, id);
  // A save that failed is tried again by itself, also after you have moved to another student.
  const failed = Object.keys(state).filter(k => state[k] === 'error').join('\n');
  useEffect(() => {
    if (!failed) return;
    const again = () => failed.split('\n').forEach(k => { const [t, x, id] = k.split('|'); saveRef.current(t, x, id); });
    const timer = setInterval(again, 8000);
    window.addEventListener('online', again);
    return () => { clearInterval(timer); window.removeEventListener('online', again); };
  }, [failed]);

  // When an exam opens: finish any save that did not reach the database last time.
  useEffect(() => {
    if (!ready) return;
    const all = box(term, test);
    Object.keys(all).forEach(id => {
      const l = all[id], r = findRec(term, test, id);
      if (l.marks) {
        const f = fieldsFor(r, test, l.points), had = marksOf(r, f);
        const same = kindOf(r) === 'graded' && isComplete(l.marks, f) && f.every(x => Number(l.marks![x.key]) === Number(had[x.key]));
        // The grade was changed somewhere else since these marks were typed: keep the saved one.
        if (same || (kindOf(r) === 'graded' && l.base !== r.score)) putLocal(term, test, id, { marks: undefined, base: undefined, points: undefined });
      }
      if (box(term, test)[id]?.marks || box(term, test)[id]?.text !== undefined) saveRef.current(term, test, id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, term, test]);
  // Leaving the page: save now instead of in a moment.
  const placeRef = useRef(place); placeRef.current = place;
  useEffect(() => () => { Object.values(timers.current).forEach(clearTimeout); const p = placeRef.current; Object.keys(boxes.current[boxKey(p.term, p.test)] || {}).forEach(id => saveRef.current(p.term, p.test, id)); }, []);

  const setOutcome = async (id: string, what: 'zero' | 'na' | null) => {
    const k = `${term}|${test}|${id}`, t = term, x = test;
    await queue(k, async () => {
      const old = findRec(t, x, id), kind = kindOf(old);
      if (kind === 'graded' || kind === 'old' || what === kind || (!what && !old)) return;
      mark(k, 'saving');
      try {
        if (what) await putGrade(t, x, id, old, outcomeJson(what, t, x, old, points, cls), old?.feedback || '');
        else {
          const { data, error } = await (await db()).from('student_grades').delete().eq('id', old.id).select('id');
          if (error || !data?.length) throw error || new Error('Nothing was deleted');
          setGrades(g => g && ({ ...g, rows: g.rows.filter(r => r.id !== old.id) }));
        }
        mark(k);
      } catch (e: any) { console.error('GradingFlow outcome:', e); mark(k); showToast(e?.exists ? `${nameOf(id)} already has a ${x} record. It has been loaded.` : `Not saved for ${nameOf(id)}. Try again.`, 'error'); }
    });
  };

  // ── Sending ───────────────────────────────────────────────────────────────
  const sending = useRef(false);
  /** Sends the reviewed email. Returns null when it has gone, or the reason it has not. */
  const send = async (id: string): Promise<string | null> => {
    if (sending.current) return 'An email is already being sent';
    sending.current = true;
    // In line with the saves of this student, so leaving the page now still shows the email as sent afterwards.
    return queue(`${term}|${test}|${id}`, () => sendNow(id));
  };
  const sendNow = async (id: string): Promise<string | null> => {
    try {
      const who = studentsRef.current.find(s => s.id === id), r = findRec(term, test, id), l = box(term, test)[id] || {};
      if (!who || !isEmail(who.email)) return 'This student has no email address';
      if (kindOf(r) !== 'graded' || l.marks || l.text !== undefined) return 'The latest changes are not saved yet';
      const { html, text } = emailFor({ name: who.full_name, test, term, rec: r, history: historyOf(id) });
      const sb = await db();
      const { error } = await sb.functions.invoke('send-email', { body: { toEmail: String(who.email).trim(), studentName: '', subject: emailSubject(test, r), html, text, replyTo: 'dr.chouit@litnlearn.com' } });
      if (error) { let why = error.message; try { const b = await error.context?.json?.(); if (b?.error) why = b.error; } catch { /* keep the first reason */ } return why || 'unknown reason'; }
      const score = JSON.stringify({ ...parseScore(r), emailed: true, editedSinceEmail: undefined });
      putRec(term, { ...r, score });
      const { data, error: e2 } = await sb.from('student_grades').update({ score }).eq('id', r.id).select('id');
      if (e2 || !data?.length) showToast(`The email to ${who.full_name} was sent, but it could not be marked as sent. Do not send it again.`, 'error');
      return null;
    } catch (e: any) { console.error('GradingFlow send:', e); return e?.message || 'unknown reason'; } finally { sending.current = false; }
  };
  const historyOf = (id: string) => (gradesRef.current?.term === term ? gradesRef.current.rows.filter(r => r.user_id === id) : []);

  /** The database keeps one record for each email address. */
  const usedBy = (email: string, except = '') => {
    const who = studentsRef.current.find(s => s.id !== except && String(s.email || '').trim().toLowerCase() === email.toLowerCase());
    return who ? `This email address already belongs to ${who.full_name}${who.is_archived ? ' (archived)' : ''}, ${who.course_level || 'no level'}.` : 'This email address already belongs to another account on the site.';
  };
  const setEmail = async (id: string, email: string) => {
    try {
      const { data, error } = await (await db()).from('profiles').update({ email }).eq('id', id).select('id');
      if (error) throw error;
      if (!data?.length) return 'Not saved: the database did not allow the change.';
      setStudents(p => p.map(s => (s.id === id ? { ...s, email } : s))); return null;
    } catch (e: any) { console.error('GradingFlow email:', e); return e?.code === '23505' ? usedBy(email, id) : `Not saved: ${e?.message || 'try again'}`; }
  };

  const headRef = useRef<HTMLDivElement>(null);
  const firstUnsent = () => (roster.find(p => !isSent(rec(p.id))) || roster[0])?.id;
  // Opened on step 3 or 4 without a student: take the first one with something left to do.
  const settled = ready && !undecided;
  useEffect(() => {
    if (!settled || step < 3 || place.sel !== '' || !people.length) return;
    const waiting = out.some(p => kindOf(rec(p.id)) === 'none'), next = roster.find(p => !isComplete(marks(p.id), fieldsOf(p.id)));
    setPlace(p => ({ ...p, sel: step === 4 ? firstUnsent() || null : next?.id ?? (waiting || !roster.length ? null : roster[0].id) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settled, step, place.sel, people]);
  const go = (change: Partial<typeof place>) => {
    if (sel && step > 2) save(sel.id);
    // Leaving step 2 fixes the list, so a later change in Attendance cannot move anyone.
    if (step === 2 && (change.step || 0) > 2) people.forEach(p => { if (local(p.id).took === undefined) putLocal(term, test, p.id, { took: took(p.id) }); });
    // Step 4 is always about one student: the first who still needs an email.
    if (change.step === 4 && !change.sel && !sel) change = { ...change, sel: firstUnsent() };
    setPlace(p => ({ ...p, ...change }));
    // The screen stays where it is, unless the top of this page has scrolled out of view.
    if (change.step && change.step !== step) setTimeout(() => { const h = headRef.current; if (h && h.getBoundingClientRect().top < 0) h.scrollIntoView?.({ block: 'start' }); }, 0);
  };
  const marks = (id: string): Marks => local(id).marks || marksOf(rec(id), fieldsOf(id));
  const flow: Flow = {
    term, test, roster, out, sel, lessons, rec, local, historyOf, marks, attendance: attNow.by,
    fields: fieldsOf,
    full: id => isComplete(marks(id), fieldsOf(id)),
    text: id => local(id).text ?? rec(id)?.feedback ?? '',
    setLocal: (id, c) => putLocal(term, test, id, c),
    typeMarks: (id, m) => {
      // Every box empty again, and nothing saved: the same as never having typed.
      if (kindOf(rec(id)) !== 'graded' && Object.values(m).every(v => v === '')) { putLocal(term, test, id, { marks: undefined, base: undefined, points: undefined, cls: undefined, took: true }); return; }
      putLocal(term, test, id, { marks: m, points, cls, base: local(id).marks ? local(id).base : rec(id)?.score }); saveSoon(term, test, id); },
    save, saveState: id => state[`${term}|${test}|${id}`] || 'ok', setOutcome, send, setEmail,
    notify: (text, ok) => showToast(text, ok ? 'success' : 'error'),
    pick: id => go({ sel: id }), goTo: s => go(s === 4 ? { step: 4, sel: firstUnsent() } : { step: s }), editLessons: openLessons,
  };

  // ── Add a student ─────────────────────────────────────────────────────────
  const [adding, setAdding] = useState<{ name: string; email: string; level: string; time: string; busy?: boolean; error?: string } | null>(null);
  const bareName = (n: string) => String(n || '').toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();   // "Dr. Chouit" is "Dr Chouit"
  const addStudent = async () => {
    if (!adding || adding.busy) return;
    const name = adding.name.trim(), email = adding.email.trim();
    if (!name) { setAdding({ ...adding, error: 'Enter the name.' }); return; }
    if (email && !isEmail(email)) { setAdding({ ...adding, error: 'This email address is not complete.' }); return; }
    const here = adding.level === level && adding.time === time;
    if (students.some(p => p.is_archived !== true && p.course_level === adding.level && p.class_time === adding.time && bareName(p.full_name) === bareName(name))) { setAdding({ ...adding, error: 'This name is already in the class.' }); return; }
    setAdding({ ...adding, busy: true, error: '' });
    try {
      // Without an address, a short unique text goes in its place, so two such students never clash.
      const { data, error } = await (await db()).from('profiles').insert([{ id: crypto.randomUUID(), full_name: name, email: email || `no-email-${crypto.randomUUID().slice(0, 8)}`, is_admin: false, is_manual: true, course_level: adding.level, class_time: adding.time }]).select().single();
      if (error || !data) throw error || new Error('Not added');
      setStudents(p => [...p, data].sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '')));
      if (here) { setAdded(a => [...a, data.id]); putLocal(term, test, data.id, { took: true }); }
      showToast(`${name} added to ${clsLabel({ level: adding.level, time: adding.time })}`, 'success'); setAdding(null);
    } catch (e: any) { console.error('GradingFlow add:', e); setAdding({ ...adding, error: e?.code === '23505' ? usedBy(email) : `Not added: ${e?.message || 'try again'}` }); }
  };

  const setTook = (id: string, on: boolean) => {
    const k = kindOf(rec(id));
    if (!on && (k === 'graded' || k === 'old' || local(id).marks)) {
      showToast(k === 'graded' || k === 'old' ? `${nameOf(id)} already has a grade for this exam. To remove it, delete the grade in Results.` : `${nameOf(id)} has marks. Clear them in step 3 first.`, 'error'); return;
    }
    putLocal(term, test, id, { took: on });
  };
  const otherPoints = people.filter(p => { const r = findRec(term, test, p.id); return kindOf(r) === 'graded' && Number(parseScore(r).maxPoints) !== points; }).length;
  const lessonCount = Object.values(lessons).reduce((n, l) => n + (l || []).filter(x => x.trim()).length, 0);
  const everyone = roster.length === people.length;
  const all = byStudent(grades?.rows || []);
  const examCard = (x: string) => {
    const st = examStatus(people, all, x);
    return {
      info: isFormative(term, x) ? `Formative · ${pointsFor(x)} points` : `${weightFor(term, x)}% · ${MAX_OF[x]} points`,
      state: ready ? st.text : 'Loading', dot: !ready || st.state === 'none' ? '#A9B0C7' : st.state === 'done' ? '#0E9F6E' : '#E39A1B',
    };
  };
  const label = { eligible: '', not: 'Not eligible', later: 'Enrolled later' };
  const STEPS = ['Exam', 'Students', 'Grades', 'Feedback and send'];

  return (
    <div className="gf" data-flow>
      <style>{FLOW_CSS}</style>
      <div className="gf-head" ref={headRef}>
        {step > 1 && <div><span className="gf-title">{test}</span><span className="gf-grey">{level} · {time.replace(' Class', '')} · {term}</span></div>}
        <nav className="gf-steps" aria-label="Steps">
          {STEPS.map((s, i) => (
            <React.Fragment key={s}>
              {i > 0 && <i aria-hidden="true" />}
              <button type="button" className={`gf-step${step === i + 1 ? ' on' : step > i + 1 ? ' done' : ''}`} aria-current={step === i + 1 ? 'step' : undefined}
                disabled={i > 0 && (!ready || (i > 1 && (!roster.length || undecided)))} onClick={() => go({ step: i + 1 })}><b>{step > i + 1 ? <Tick size={13} /> : i + 1}</b>{s}</button>
            </React.Fragment>
          ))}
        </nav>
      </div>

      <div className="gf-card">
        {loadError ? (
          <div className="gf-body"><h1>The grades for {term} did not load</h1><p className="gf-grey" style={{ margin: '10px 0 18px' }}>Nothing is lost. Check your connection, then try again.</p><button type="button" className="gf-btn main" onClick={loadGrades}>Try again</button></div>
        ) : step === 1 ? (<>
          <div className="gf-body">
            <h1>Class</h1>
            <div className="gf-three" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', maxWidth: 560 }}>
              <label className="gf-label">Term<select className="gf-in" value={term} onChange={e => setPlace(p => ({ ...p, term: e.target.value, sel: '' }))}>{termOptions(term).map(o => <option key={o}>{o}</option>)}</select></label>
              <label className="gf-label">Class<select className="gf-in" value={clsKey(cls)} onChange={e => { const [l, t] = e.target.value.split('|'); setPlace(p => ({ ...p, level: l, time: t, sel: '' })); }}>
                {(classes.some(c => clsKey(c) === clsKey(cls)) ? classes : [cls, ...classes]).map(c => <option key={clsKey(c)} value={clsKey(c)}>{clsLabel(c)}</option>)}</select></label>
            </div>
            <h2 style={{ marginTop: 42 }}>Exam</h2>
            <div className="gf-exams" role="group" aria-label="Exam">
              {TESTS.map(x => { const c = examCard(x); return (
                <button key={x} type="button" className="gf-exam" aria-pressed={x === test} onClick={() => setPlace(p => ({ ...p, test: x, sel: '' }))}>
                  <span className="top"><span><span className="nm">{x}</span><span className="in">{c.info}</span></span><span className="radio" /></span>
                  <span className="st"><i style={{ background: c.dot }} />{c.state}</span>
                </button>
              ); })}
            </div>
            <div className="gf-points"><span className="cap">Lessons covered</span>
              <button type="button" className="gf-btn small" onClick={openLessons}>{lessonCount ? 'Edit lessons' : 'Add lessons'}</button>
              <span>{!lessonsReady ? '' : lessonCount ? `${lessonCount} saved for the ${test}` : `None yet for the ${test}`}</span>
            </div>
            {test === 'First Test' && ready && (
              <div className="gf-points"><span className="cap">First Test is out of</span>
                <span className="gf-pair" role="group" aria-label="Points">{[50, 100].map(n => <button key={n} type="button" aria-pressed={points === n} onClick={() => choosePoints(n)}>{n}</button>)}</span>
                {otherPoints > 0 && <span style={{ color: '#7A4A00' }}>{otherPoints} saved grade{otherPoints === 1 ? ' is' : 's are'} out of {points === 50 ? 100 : 50} and will not change.</span>}
              </div>
            )}
          </div>
          <div className="gf-foot"><span className="gf-msg">{ready ? `${people.length} student${people.length === 1 ? '' : 's'} in this class` : ''}</span><button type="button" className="gf-btn main" disabled={!ready} onClick={() => go({ step: 2 })}>Continue<Arrow /></button></div>
        </>) : !ready || (undecided && step > 2) ? <div className="gf-body gf-grey">Loading the grades…</div>
        : step === 2 ? (<>
          <div className="gf-body">
            <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
              <h1 style={{ flex: 1 }}>Who took the exam?</h1>
              {people.length > 0 && <><span className="gf-grey">{roster.length} of {people.length}</span>
                <button type="button" className="gf-btn small" onClick={() => people.forEach(p => { if (!everyone || !(['graded', 'old'].includes(kindOf(rec(p.id))) || local(p.id).marks)) putLocal(term, test, p.id, { took: !everyone }); })}>{everyone ? 'Untick all' : 'Tick all'}</button></>}
            </div>
            {people.length ? (
              <div className="gf-names">
                {people.map(p => { const on = took(p.id), a = attNow.by[p.id]; return (
                  <label key={p.id} className={`gf-name${on ? ' on' : ''}`}><input type="checkbox" checked={on} onChange={() => setTook(p.id, !on)} /><span>{p.full_name}</span>{!on && a && <small>{label[a]}</small>}</label>
                ); })}
              </div>
            ) : <p className="gf-grey" style={{ marginTop: 18 }}>There are no {level} students in the {time.toLowerCase()}. Go back to choose another class, or add a student.</p>}
          </div>
          <div className="gf-foot">
            <button type="button" className="gf-btn" onClick={() => go({ step: 1 })}>Back</button>
            <button type="button" className="gf-btn" onClick={() => setAdding({ name: '', email: '', level, time })}>Add student</button>
            <span className="gf-msg" style={{ paddingLeft: 8 }}>{attNow.state === 'loading' ? 'Checking attendance…' : attNow.state === 'ok' && Object.keys(attNow.by).length ? 'Eligible students are ticked from Attendance.' : attNow.state === 'error' ? 'Attendance did not load, so tick the names yourself.' : ''}</span>
            <button type="button" className="gf-btn main" disabled={!roster.length || undecided} onClick={() => go({ step: 3, sel: (roster.find(p => p.id === place.sel) || roster.find(p => !flow.full(p.id)) || roster[0])?.id })}>Continue<Arrow /></button>
          </div>
        </>) : step === 3 ? <GradesStep flow={flow} />
        : !roster.length ? <div className="gf-body gf-grey">Nobody has marks for this exam yet. <button type="button" className="gf-link" onClick={() => go({ step: 2 })}>Choose who took it</button></div>
        : <FeedbackStep flow={flow} />}
      </div>

      {adding && (
        <div className="gf-back" onMouseDown={e => { if (e.target === e.currentTarget && !adding.busy) setAdding(null); }}>
          <form className="gf-dlg" role="dialog" aria-label="Add student" onSubmit={e => { e.preventDefault(); addStudent(); }}>
            <h2>Add student</h2>
            <label className="gf-label">Full name<input className="gf-in" autoFocus value={adding.name} onChange={e => setAdding({ ...adding, name: e.target.value, error: '' })} /></label>
            <label className="gf-label">Email<input className="gf-in" type="text" inputMode="email" value={adding.email} onChange={e => setAdding({ ...adding, email: e.target.value, error: '' })} /></label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 12 }}>
              <label className="gf-label">Level<select className="gf-in" value={adding.level} onChange={e => setAdding({ ...adding, level: e.target.value, error: '' })}>{LEVELS.map(o => <option key={o}>{o}</option>)}</select></label>
              <label className="gf-label">Class time<select className="gf-in" value={adding.time} onChange={e => setAdding({ ...adding, time: e.target.value, error: '' })}>{TIMES.map(o => <option key={o}>{o}</option>)}</select></label>
            </div>
            {adding.error && <p className="gf-msg bad" style={{ margin: '12px 0 0' }}>{adding.error}</p>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 24 }}>
              <button type="button" className="gf-btn" onClick={() => setAdding(null)}>Cancel</button>
              <button type="submit" className="gf-btn main" disabled={adding.busy}>{adding.busy ? 'Adding…' : 'Add student'}</button>
            </div>
          </form>
        </div>
      )}
      {showLessons && lessonsReady && <LessonsDialog key={`${term}|${level}|${test}`} term={term} level={level} test={test} teacherEmail={teacherEmail} db={db} map={lessons} onMap={setLessons} onClose={() => setShowLessons(false)} />}
    </div>
  );
};
