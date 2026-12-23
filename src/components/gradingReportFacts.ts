// gradingReportFacts.ts
// What a progress report says about the results: the four tests, the remark for
// each one, the skills and the verdict. No screen and no database in here. The
// rules are the ones of the earlier report window.

import { weightFor, isFormative, earnedFor } from './gradingPolicy';
import { PASS_MARK } from './reportEngine';

type Trend = 'up' | 'down' | 'flat';
type TestStatus = 'graded' | 'absent' | 'na' | 'pending';

const SKILLS = [
  { key: 'listening', label: 'Listening' },
  { key: 'grammar',   label: 'Grammar & Vocab' },
  { key: 'reading',   label: 'Reading' },
  { key: 'writing',   label: 'Writing' },
  { key: 'speaking',  label: 'Speaking' },
] as const;

const CANON = ['First Test', 'Midterm', 'Third Test', 'Final Test'] as const;
// Weights come from gradingPolicy.ts, keyed on the term each grade record
// belongs to — never from the number stored inside the record.
const pick = <T,>(arr: T[], seed: number) => arr[((seed % arr.length) + arr.length) % arr.length];

export interface SkillPct { key: string; label: string; raw: number; pct: number }
export interface AnalyzedTest {
  name: string; weight: number; formative: boolean; status: TestStatus;
  maxPoints?: number; per?: number; skills?: SkillPct[];
  totalPoints?: number; mastery?: number; earnedWeight?: number;
  // Display-only: the two halves of Grammar & Vocab when the record has them.
  // It stays ONE column (one part of the exam) with its bar split down the
  // middle. Strengths, focus area and the report use the combined mark.
  gv?: { grammar: number; vocab: number };
}

// Parse the four canonical tests from the grade records (mirrors termSummary).
export function analyzeTests(grades: any[]): AnalyzedTest[] {
  // A test not taken yet has no record to read a term from; use the term of the
  // student's other records (they are all from the same term).
  const termOfSet = grades.find((h: any) => h?.term)?.term;
  return CANON.map((name) => {
    const rec = grades.find((h: any) => h.assessment_name === name);
    const term = rec?.term || termOfSet;
    const weight = weightFor(term, name);
    const formative = isFormative(term, name);
    if (!rec) return { name, status: 'pending', weight, formative };
    let p: any = {};
    try { p = JSON.parse(rec.score) || {}; } catch { /* old plain-text record */ }
    if (p.notApplicable) return { name, status: 'na', weight, formative };
    const maxPoints = Number(p.maxPoints) || 0;
    if (p.isAbsent) return { name, status: 'absent', weight, formative, maxPoints, earnedWeight: 0 };
    const per = maxPoints / 5;
    const skills: SkillPct[] = SKILLS.map((sk) => {
      const raw = Number(p[sk.key]) || 0;
      return { key: sk.key, label: sk.label, raw, pct: per ? Math.round((raw / per) * 100) : 0 };
    });
    const totalPoints = p.totalPoints != null ? Number(p.totalPoints) : skills.reduce((s, x) => s + x.raw, 0);
    const mastery = maxPoints ? (totalPoints / maxPoints) * 100 : 0;
    const earnedWeight = earnedFor(weight, totalPoints, maxPoints);
    const half = per / 2;
    const gv = (p.grammarOnly != null || p.vocab != null) && half
      ? { grammar: Math.round(((Number(p.grammarOnly) || 0) / half) * 100), vocab: Math.round(((Number(p.vocab) || 0) / half) * 100) }
      : undefined;
    return { name, status: 'graded', weight, formative, maxPoints, per, skills, gv, totalPoints, mastery, earnedWeight };
  });
}

// Instant, deterministic note for one test. STRUCTURE the teacher asked for:
// overall performance first, then the strength(s), then the area to build on.
// No raw percentage (it's printed beside the note); wording is varied by seed so
// notes don't read word-for-word alike, and the ↻ button re-rolls a single note.
// These deterministic notes are what print and save — the AI writes only the
// back-page report, so the note structure never drifts.
export function detNote(t: AnalyzedTest, seed: number): string {
  if (t.status === 'na') return '';
  if (t.status === 'pending') return 'Not yet taken.';
  if (t.status === 'absent') return 'Absent — no marks recorded.';
  const m = Math.round(t.mastery || 0);
  // Grammar and vocabulary are named separately when they were marked separately.
  const sk = (t.skills || []).flatMap((s) => s.key !== 'grammar' ? [{ name: s.label.toLowerCase(), pct: s.pct }]
    : t.gv ? [{ name: 'grammar', pct: t.gv.grammar }, { name: 'vocabulary', pct: t.gv.vocab }]
    : [{ name: 'grammar and vocabulary', pct: s.pct }]).sort((a, b) => b.pct - a.pct);
  const s1 = sk[0]?.name || '';
  const s2 = sk[1]?.name || '';
  const w1 = sk[sk.length - 1]?.name || '';
  const many = w1.includes(' and ');
  const p0 = sk[0]?.pct || 0;
  const p1 = sk[1]?.pct || 0;
  const gap = p0 - (sk[sk.length - 1]?.pct || 0);

  // 1) OVERALL performance — qualitative, no number
  const overall = pick(
    m >= 90 ? ['An outstanding test overall', 'Exceptional work here', 'A superb result overall'] :
    m >= 80 ? ['A strong test overall', 'A very good showing', 'Performed really well here'] :
    m >= 70 ? ['A solid test overall', 'A good, steady result', 'Did well overall'] :
    m >= 60 ? ['A fair result overall', 'A mixed showing', 'A middling test'] :
    m >= 50 ? ['A challenging test', 'Found this one tough', 'A hard test overall'] :
              ['A difficult test', 'A tough result overall', 'Struggled here'],
    seed,
  );

  // Balanced profile: overall, then note the evenness — no forced weakness.
  if (gap < 10) {
    // "Strong right across the board" is only true of a good result.
    return `${overall}, ` + pick(m < 70 ? [
      'with similar results in every skill.',
      'with no one skill far from the others.',
      'level across the skills, with room to grow in each.',
    ] : [
      'with even, consistent work across the skills.',
      'strong right across the board.',
      'with no real weak spots to flag.',
    ], seed + 1);
  }

  // 2) STRENGTH(S) — one, or two when the top pair are close and both high
  const twoStrong = !!sk[1] && (p0 - p1) <= 6 && p1 >= 75;
  const strength = twoStrong
    ? pick([`${s1} and ${s2} the clear strengths`, `led by ${s1} and ${s2}`, `strongest in ${s1} and ${s2}`], seed + 2)
    : p0 < 70
    ? pick([`best in ${s1}`, `${s1} the best of the skills`], seed + 2)
    : pick([`${s1} the clear strength`, `with ${s1} the standout`, `strongest in ${s1}`, `${s1} particularly good`], seed + 2);

  // 3) WEAKNESS — the area to build on
  const weakness = pick([
    `${w1} ${many ? 'are' : 'is'} the area to build on`,
    `${w1} ${many ? 'need' : 'needs'} the most work`,
    `${w1} ${many ? 'are' : 'is'} where to focus next`,
    `${w1} still ${many ? 'have' : 'has'} the most to gain`,
    `${w1} ${many ? 'trail' : 'trails'} the rest`,
  ], seed + 3);

  const join = pick([`, ${strength}; `, `, ${strength}, while `, ` \u2014 ${strength}, though `], seed + 4);
  return `${overall}${join}${weakness}.`;
}

// Notes that only describe a test's status. If the test has been marked since
// the report was saved, these are out of date and are written again.
export const STATUS_NOTES = ['', 'Not yet taken.', 'Absent — no marks recorded.'];


/** A short text that changes when the marks change. */
export const marksKey = (tests: any): string => (Array.isArray(tests) ? tests.map((t: any) => `${t?.name}:${t?.status}:${t?.status === 'graded' ? (t.skills || []).map((s: any) => s.raw).join('/') + (t.gv ? `/${t.gv.vocab}` : '') : ''}`).join('|') : '');
/** The remarks after the marks changed. One you wrote yourself stays; one that was made from the old marks is made again. */
export const freshNotes = (tests: AnalyzedTest[], notes: string[], before: any): string[] => tests.map((t, i) => {
  const n = notes[i], was: AnalyzedTest | undefined = Array.isArray(before) ? before.find((x: any) => x?.name === t.name) : undefined;
  if (n == null) return detNote(t, i + 1);
  if (was && marksKey([was]) === marksKey([t])) return n;      // also when you emptied the box
  if (STATUS_NOTES.includes(n)) return detNote(t, i + 1);
  if (!was) return n;
  try { for (let s = 0; s < 420; s++) if (detNote(was, s) === n) return detNote(t, i + 1); } catch { /* an older kind of record: the remark stays */ }
  return n;
});

export interface ReadSkill { key: string; label: string; avg: number; trend: Trend }
const mean = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0);
const trendOf = (a: number[]): Trend => { const d = a.length >= 2 ? a[a.length - 1] - a[0] : 0; return d >= 8 ? 'up' : d <= -8 ? 'down' : 'flat'; };
const oneDecimal = (n: number) => Math.round(n * 10) / 10;

/** Everything the report reads from a student's four tests. */
export const factsOf = (tests: AnalyzedTest[]) => {
  const graded = tests.filter(t => t.status === 'graded');
  const profile: ReadSkill[] = SKILLS.map(sk => { const p = graded.map(t => t.skills!.find(s => s.key === sk.key)!.pct); return { key: sk.key, label: sk.label, avg: mean(p), trend: trendOf(p) }; });
  // Grammar and vocabulary are read separately when they were marked separately.
  const split = graded.filter(t => t.gv), g = split.map(t => t.gv!.grammar), v = split.map(t => t.gv!.vocab);
  const read: ReadSkill[] = profile.flatMap(s => (s.key === 'grammar' && split.length
    ? [{ key: 'grammar', label: 'Grammar', avg: mean(g), trend: trendOf(g) }, { key: 'vocab', label: 'Vocabulary', avg: mean(v), trend: trendOf(v) }] : [s]));
  const order = graded.length ? [...read].sort((x, y) => y.avg - x.avg) : [];
  // The latest test can tell a different story from the average of the term.
  const end = graded[graded.length - 1];
  const lastOf = (key: string): number | null => { if (!end) return null; if (key === 'vocab') return end.gv ? end.gv.vocab : null; if (key === 'grammar' && end.gv) return end.gv.grammar; return end.skills!.find(s => s.key === key)?.pct ?? null; };
  const now = order.map(s => ({ s, last: lastOf(s.key) })).filter((x): x is { s: ReadSkill; last: number } => x.last !== null).sort((x, y) => x.last - y.last);
  // The skill to work on is the weakest of the term. When it is good again in the latest test
  // (80% or more), it is the lowest skill of that test instead.
  let weakest: ReadSkill | undefined = order[order.length - 1];
  if (graded.length > 1 && weakest && (lastOf(weakest.key) ?? 0) >= 80 && now[0] && now[0].last < (lastOf(weakest.key) as number) && now[0].s.key !== order[0].key) weakest = now[0].s;
  const dips = order.map(s => ({ ...s, last: lastOf(s.key) })).filter(s => s.last !== null && s.last < 70 && s.key !== weakest?.key).sort((x, y) => x.last! - y.last!).slice(0, 2);
  const strong = order.filter(s => s.avg >= 80 && (lastOf(s.key) ?? 0) >= 75 && s.key !== weakest?.key).slice(0, 3);
  const share = (list: AnalyzedTest[]) => { const w = list.reduce((n, t) => n + (t.weight || 0), 0); return w ? (list.reduce((n, t) => n + (t.earnedWeight || 0), 0) / w) * 100 : null; };
  const applied = tests.filter(t => t.status !== 'na'), whole = share(applied);
  return {
    graded, profile, read,
    strengths: order.filter(s => s.avg >= 80).slice(0, 3).map(s => s.label),
    /** Skills under 70% in the latest test, the lowest first, two at most. Not the weakest of the term, which has its own place. */
    dips: dips.map(s => ({ label: s.label, pct: s.last as number, test: end.name })),
    /** Strong over the term and still strong in the latest test. */
    strong: strong.map(s => ({ label: s.label, trend: s.trend, top: s.avg >= 85 && (lastOf(s.key) ?? 0) >= 85 })),
    best: order[0] || null, weak: weakest || null,
    /** Over the tests taken: "grade so far". */
    standing: share(tests.filter(t => t.status === 'graded' || t.status === 'absent')),
    /** Over the whole term: a test that counts and has no result is a 0. The written verdict uses this. */
    whole: whole === null ? 0 : oneDecimal(whole), passes: whole !== null && oneDecimal(whole) >= PASS_MARK,
    waiting: tests.filter(t => t.status === 'pending' && t.weight > 0).map(t => t.name),
    missedAll: applied.length > 0 && applied.every(t => t.status === 'pending' || t.status === 'absent'),
  };
};

/** The skills of two tests side by side: the Midterm and the Final, or the nearest ones that were taken. */
export const skillLines = (tests: AnalyzedTest[]) => {
  const graded = tests.filter(t => t.status === 'graded'), by = (n: string) => graded.find(t => t.name === n);
  const last = by('Final Test') || graded[graded.length - 1], first = (last !== by('Midterm') && by('Midterm')) || graded.find(t => t !== last);
  if (!last) return null;
  const parts = (t: AnalyzedTest): Record<string, number> => Object.fromEntries(t.skills!.flatMap(s => (s.key === 'grammar' && t.gv ? [['Grammar', t.gv.grammar], ['Vocabulary', t.gv.vocab]] : [[s.label, s.pct]])));
  const b = parts(last), a = first ? parts(first) : {};
  const cap = (n: number) => Math.max(0, Math.min(100, n));
  return { from: first?.name || '', to: last.name, rows: Object.keys(b).map(label => ({ label, now: cap(b[label]), before: a[label] === undefined ? null : cap(a[label]) })) };
};
