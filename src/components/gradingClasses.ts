// gradingClasses.ts
// Which class a student belongs to in a term, the status of each exam, and the
// term grade. No screen and no database in here.
//
// A student's profile holds only the class they are in NOW. Each grade therefore
// keeps the class it was given in (courseLevel and classTime in its score), so a
// past term still shows the class as it was after students change level.

import { weightFor, earnedFor } from './gradingPolicy';
import { TESTS, termOf, kindOf, parseScore, isSent, LEVELS, TIMES } from './gradingFlowHelpers';

export interface Cls { level: string; time: string }
export const clsKey = (c: Cls) => `${c.level}|${c.time}`;
/** "Level 4 · Morning" */
export const clsLabel = (c: Cls) => `${c.level} · ${c.time.replace(/ Class$/, '')}`;

const SEASON: Record<string, number> = { Winter: 0, Summer: 1, Fall: 2 };
export const termIndex = (t: string): number => { const m = t.match(/^(Winter|Summer|Fall) (\d{4})$/); return m ? Number(m[2]) * 3 + SEASON[m[1]] : NaN; };
/** The term before this one. */
export const termBefore = (t: string): string => { const [s, y] = t.split(' '); return s === 'Winter' ? `Fall ${Number(y) - 1}` : s === 'Summer' ? `Winter ${y}` : `Summer ${y}`; };
export const isPast = (term: string, today = new Date()): boolean => termIndex(term) < termIndex(termOf(today));

/** The grades of a term, by student. */
export const byStudent = (rows: any[]): Map<string, any[]> => {
  const m = new Map<string, any[]>();
  rows.forEach(r => { const l = m.get(r.user_id); if (l) l.push(r); else m.set(r.user_id, [r]); });
  return m;
};
/** One student's record for one exam, the newest if there are several. */
export const recOf = (mine: any[] | undefined, test: string): any =>
  (mine || []).filter(r => r.assessment_name === test).sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))[0];

export const savedClass = (rec: any): Cls | null => {
  const p = parseScore(rec);
  return p?.courseLevel && p?.classTime ? { level: p.courseLevel, time: p.classTime } : null;
};

/** The class a student belongs to in this term, or null when they are not part of it. */
export const classIn = (student: any, mine: any[] | undefined, term: string, past = isPast(term)): Cls | null => {
  const now: Cls | null = student.course_level && student.class_time ? { level: student.course_level, time: student.class_time } : null;
  const over = past || !!recOf(mine, 'Final Test');   // the term is finished for this student
  if (over && mine?.length) {
    // The class of the last exam wins: a student can change level during a term.
    for (const t of [...TESTS].reverse()) { const c = savedClass(recOf(mine, t)); if (c) return c; }
    return now;
  }
  return past || student.is_archived === true ? null : now;
};

const byName = (a: any, b: any) => String(a.full_name || '').localeCompare(String(b.full_name || ''));
export const peopleIn = (students: any[], rows: any[], term: string, cls: Cls): any[] => {
  const g = byStudent(rows), past = isPast(term), k = clsKey(cls);
  return students.filter(s => { const c = classIn(s, g.get(s.id), term, past); return !!c && clsKey(c) === k; }).sort(byName);
};
const at = (list: string[], v: string) => { const i = list.indexOf(v); return i < 0 ? 99 : i; };
/** Every class that has students in this term. */
export const classesOf = (students: any[], rows: any[], term: string): Cls[] => {
  const g = byStudent(rows), past = isPast(term), m = new Map<string, Cls>();
  students.forEach(s => { const c = classIn(s, g.get(s.id), term, past); if (c) m.set(clsKey(c), c); });
  return Array.from(m.values()).sort((a, b) => at(LEVELS, a.level) - at(LEVELS, b.level) || at(TIMES, a.time) - at(TIMES, b.time) || clsKey(a).localeCompare(clsKey(b)));
};

// ── Exams ───────────────────────────────────────────────────────────────────
export interface ExamStatus { test: string; state: 'none' | 'grading' | 'email' | 'done'; text: string; decided: number; unsent: number }
/** Not started, 5 of 9 graded, 2 to email, or All sent. A 0 and an N/A are decided and need no email. */
export const examStatus = (people: any[], g: Map<string, any[]>, test: string): ExamStatus => {
  const recs = people.map(p => recOf(g.get(p.id), test)).filter(Boolean);
  const marked = recs.filter(r => ['graded', 'old'].includes(kindOf(r))), unsent = marked.filter(r => !isSent(r)).length, decided = recs.length;
  const base = { test, decided, unsent };
  if (!decided) return { ...base, state: 'none', text: 'Not started' };
  if (decided < people.length) return { ...base, state: 'grading', text: `${decided} of ${people.length} graded` };
  if (unsent) return { ...base, state: 'email', text: `${unsent} to email` };
  return { ...base, state: 'done', text: marked.length ? 'All sent' : 'Done' };
};

// ── Term grade ──────────────────────────────────────────────────────────────
const one = (n: number) => Math.round(n * 10) / 10;
export interface TermGrade { grade: number | null; soFar: boolean }
/** From the exams that count and are decided. N/A is left out, a 0 is a 0. `soFar`: one that counts has no result yet. */
export const termGrade = (mine: any[] | undefined, term: string): TermGrade => {
  let assessed = 0, earned = 0, waiting = false;
  TESTS.forEach(t => {
    const w = weightFor(term, t);
    if (!w) return;
    const r = recOf(mine, t), k = kindOf(r);
    if (k === 'none' || k === 'old') { waiting = true; return; }
    if (k === 'na') return;
    const p = parseScore(r);
    assessed += w; earned += earnedFor(w, Number(p.totalPoints) || 0, Number(p.maxPoints) || 0, k === 'zero');
  });
  return { grade: assessed ? one(earned / assessed * 100) : null, soFar: !!assessed && waiting };
};
/** An exam that counts has no result yet for this student. */
const isWaiting = (mine: any[] | undefined, term: string) => TESTS.some(t => weightFor(term, t) > 0 && ['none', 'old'].includes(kindOf(recOf(mine, t))));
export const PASS = 70;
export const pct = (n: number) => `${one(n)}%`;

/** The name a progress report is saved under. The same rule as in ProgressReport.tsx: "2026–2027 · Term 1". */
export const reportLabel = (term: string): string => {
  const [season, year] = term.split(' '), start = season === 'Fall' ? Number(year) : Number(year) - 1;
  return `${start}–${start + 1} · Term ${season === 'Fall' ? 1 : season === 'Winter' ? 2 : 3}`;
};

/** What is left in a class, for the class menu. */
export const classLeft = (people: any[], g: Map<string, any[]>): { text: string; tone: 'todo' | 'done' | 'grey' } => {
  const all = TESTS.map(t => examStatus(people, g, t)), open = all.find(x => x.state === 'grading' || x.state === 'email');
  if (open) return { text: `${open.test}: ${open.text}`, tone: 'todo' };
  let last = -1; all.forEach((x, i) => { if (x.state === 'done') last = i; });
  if (last < 0) return { text: 'No exams graded yet', tone: 'grey' };
  const next = all[last + 1];
  return next ? { text: `${next.test}: not started`, tone: 'grey' } : { text: 'Nothing left to do', tone: 'done' };
};

/** Term grades of a class: how many reached 70%, and the average. */
export const classFigures = (people: any[], g: Map<string, any[]>, term: string) => {
  const list = people.map(p => termGrade(g.get(p.id), term)).filter(x => x.grade !== null), n = list.length;
  return {
    n, passed: list.filter(x => (x.grade as number) >= PASS).length, soFar: people.some(p => isWaiting(g.get(p.id), term)),
    average: n ? one(list.reduce((a, x) => a + (x.grade as number), 0) / n) : null,
    toEmail: people.reduce((a, p) => a + TESTS.filter(t => { const r = recOf(g.get(p.id), t); return ['graded', 'old'].includes(kindOf(r)) && !isSent(r); }).length, 0),
  };
};
