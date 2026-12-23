// gradingFlowHelpers.ts
// The rules of the new grading page, with no screen and no database in them:
// marks, low skills, the quick note, the AI note and its checks, the email, and
// matching the class to the attendance list.
//
// The marks are stored exactly as the current portal stores them, so both pages
// can open each other's grades.

import { weightFor, isFormative, earnedFor } from './gradingPolicy';
import { buildFeedback, REVIEW_THRESHOLD, type LessonKey } from './feedbackEngine';
import { computeInsights, buildProgressEmailText } from './gradingHelpers';
import { buildResultEmail, greetingName } from './emailTemplate';

export const TESTS = ['First Test', 'Midterm', 'Third Test', 'Final Test'];
export const MAX_OF: Record<string, number> = { 'First Test': 50, 'Midterm': 100, 'Third Test': 100, 'Final Test': 100 };
export const LEVELS = ['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5', 'Level 6', 'Level 7', 'Level 8', 'Business English'];
export const TIMES = ['Morning Class', 'Evening Class', 'Weekend Class'];

export type Lessons = Partial<Record<LessonKey, string[]>>;
export type Marks = Record<string, string>;
export interface Field { key: string; label: string; max: number; lessonKeys: LessonKey[] }

const round = (n: number) => Math.round(n * 100) / 100;
export const isEmail = (e: any): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || '').trim());

// ── Terms ───────────────────────────────────────────────────────────────────
export const termOf = (d: Date): string => {
  const m = d.getMonth();
  return `${m >= 8 ? 'Fall' : m >= 4 ? 'Summer' : 'Winter'} ${d.getFullYear()}`;
};
export const termOptions = (current: string): string[] => {
  const y = new Date().getFullYear(), out: string[] = [];
  for (const yr of [y - 1, y, y + 1]) ['Winter', 'Summer', 'Fall'].forEach(t => out.push(`${t} ${yr}`));
  if (!out.includes(current)) out.unshift(current);
  return out;
};

// ── A saved grade ───────────────────────────────────────────────────────────
export const parseScore = (rec: any): any => {
  if (!rec) return null;
  try { const p = typeof rec.score === 'string' ? JSON.parse(rec.score) : rec.score; return p && typeof p === 'object' ? p : null; }
  catch { return null; }
};
export type Kind = 'none' | 'graded' | 'zero' | 'na' | 'old';
/** none: no record. zero / na: recorded without marks. old: a record from before marks were stored by skill. */
export const kindOf = (rec: any): Kind => {
  if (!rec) return 'none';
  const p = parseScore(rec);
  if (!p) return 'old';
  if (p.notApplicable) return 'na';
  if (p.isAbsent) return 'zero';
  return 'listening' in p ? 'graded' : 'old';
};
/** Records with no "emailed" mark are older ones, and those were always emailed. */
export const wasEmailed = (rec: any): boolean => {
  const p = parseScore(rec);
  return !!rec && (!p || (p.notApplicable ? p.emailed === true : p.emailed !== false));
};
/** The student already has exactly this version. */
export const isSent = (rec: any): boolean => wasEmailed(rec) && !parseScore(rec)?.editedSinceEmail;

/** Grammar & Vocab saved as one mark, before the two were separate. */
export const isCombined = (rec: any): boolean => {
  const p = parseScore(rec);
  return kindOf(rec) === 'graded' && p.grammarOnly == null && p.vocab == null;
};

/** A saved grade keeps its own points. A new one uses `points`, or the usual number for the test. */
export const maxFor = (rec: any, test: string, points?: number): number => {
  const saved = Number(parseScore(rec)?.maxPoints) || 0;
  return kindOf(rec) === 'graded' && saved ? saved : points || MAX_OF[test] || 100;
};

export const fieldsFor = (rec: any, test: string, points?: number): Field[] => {
  const per = maxFor(rec, test, points) / 5;
  return [
    { key: 'listening', label: 'Listening', max: per, lessonKeys: ['listening'] },
    ...(isCombined(rec)
      ? [{ key: 'grammar', label: 'Grammar & Vocab', max: per, lessonKeys: ['grammar', 'vocab'] as LessonKey[] }]
      : [{ key: 'grammarOnly', label: 'Grammar', max: per / 2, lessonKeys: ['grammar'] as LessonKey[] },
         { key: 'vocab', label: 'Vocabulary', max: per / 2, lessonKeys: ['vocab'] as LessonKey[] }]),
    { key: 'reading', label: 'Reading', max: per, lessonKeys: ['reading'] },
    { key: 'writing', label: 'Writing', max: per, lessonKeys: ['writing'] },
    { key: 'speaking', label: 'Speaking', max: per, lessonKeys: ['speaking'] },
  ];
};

export const marksOf = (rec: any, fields: Field[]): Marks => {
  const p = kindOf(rec) === 'graded' ? parseScore(rec) : null;
  const out: Marks = {};
  fields.forEach(f => { out[f.key] = p && p[f.key] != null ? String(p[f.key]) : ''; });
  return out;
};

/** What was typed, or null when it is not a number. A decimal comma is accepted. */
export const cleanMark = (typed: string): string | null => {
  const v = typed.trim().replace(',', '.');
  if (v === '.') return '0.';
  return /^\d*\.?\d*$/.test(v) ? v : null;
};
export const overMax = (m: Marks, fields: Field[]) => fields.filter(f => Number(m[f.key]) > f.max);
export const missing = (m: Marks, fields: Field[]) => fields.filter(f => !m[f.key]);
export const isComplete = (m: Marks, fields: Field[]) => !missing(m, fields).length && !overMax(m, fields).length;
export const totalOf = (m: Marks, fields: Field[]) => round(fields.reduce((a, f) => a + (Number(m[f.key]) || 0), 0));
/** What the whole test is out of. */
export const outOf = (fields: Field[]) => round(fields.reduce((a, f) => a + f.max, 0));
export const isLow = (value: string, f: Field) => value !== '' && Number(value) / f.max < REVIEW_THRESHOLD - 1e-9;
/** 36.5 -> "36.5%", 36 -> "36%" */
export const shareText = (n: number) => `${String(Math.round(n * 10) / 10)}%`;

// ── What is written to the database ─────────────────────────────────────────
/** The class a grade was given in. It stays with the grade when the student changes level. */
export const classFields = (cls?: { level: string; time: string } | null) => (cls ? { courseLevel: cls.level, classTime: cls.time } : {});
const ZEROS = { listening: 0, grammar: 0, reading: 0, writing: 0, speaking: 0, totalPoints: 0, earnedWeight: 0 };

/** The score column for a graded exam. `changed`: the marks or the feedback differ from the saved record. */
export const scoreJson = (m: Marks, fields: Field[], term: string, test: string, rec: any, changed: boolean, cls?: { level: string; time: string }): string => {
  const old = parseScore(rec), sent = kindOf(rec) !== 'none' && wasEmailed(rec);
  const max = outOf(fields), weight = weightFor(term, test), total = totalOf(m, fields);
  const n = (k: string) => Number(m[k]) || 0;
  const combined = fields.some(f => f.key === 'grammar');
  return JSON.stringify({
    weight: String(weight), maxPoints: String(max), isAbsent: false,
    emailed: sent, editedSinceEmail: sent && (changed || old?.editedSinceEmail) ? true : undefined,
    listening: n('listening'),
    ...(combined ? { grammar: n('grammar') } : { grammar: round(n('grammarOnly') + n('vocab')), grammarOnly: n('grammarOnly'), vocab: n('vocab') }),
    reading: n('reading'), writing: n('writing'), speaking: n('speaking'),
    totalPoints: total, earnedWeight: (total / max) * weight, ...classFields(cls),
  });
};

/** A 0 (did not take it) or N/A (not enrolled at the time). Neither is emailed from this page. */
export const outcomeJson = (what: 'zero' | 'na', term: string, test: string, rec: any, points?: number, cls?: { level: string; time: string }): string => {
  const base = { ...classFields(cls), weight: String(weightFor(term, test)), maxPoints: String(points || MAX_OF[test] || 100) };
  if (what === 'na') return JSON.stringify({ ...base, notApplicable: true, isAbsent: false, ...ZEROS });
  const sent = kindOf(rec) !== 'none' && wasEmailed(rec);
  return JSON.stringify({ ...base, isAbsent: true, emailed: sent, editedSinceEmail: sent && kindOf(rec) !== 'zero' ? true : undefined, ...ZEROS });
};

// ── Lessons ─────────────────────────────────────────────────────────────────
// A tick is stored as "skill|lesson", so the same words under two skills stay apart.
export const tickId = (k: LessonKey, lesson: string) => `${k}|${lesson}`;
export interface SkillView { field: Field; value: string; low: boolean; lessons: { id: string; text: string; on: boolean }[] }

export const skillViews = (m: Marks, fields: Field[], lessons: Lessons, ticks: string[]): SkillView[] =>
  fields.map(field => ({
    field, value: m[field.key] || '', low: isLow(m[field.key] || '', field),
    lessons: field.lessonKeys.flatMap(k => Array.from(new Set((lessons[k] || []).map(l => l.trim()).filter(Boolean)))
      .map(text => ({ id: tickId(k, text), text, on: ticks.includes(tickId(k, text)) }))),
  }));

// ── Quick note (no AI) ──────────────────────────────────────────────────────
const TEST_AT = (name: string) => TESTS.indexOf(name);

/** The same note the current portal writes, listing exactly the lessons that are ticked. */
export const quickNote = (o: { name: string; test: string; term: string; rec: any; marks: Marks; fields: Field[]; lessons: Lessons; ticks: string[]; history: any[] }): string => {
  const views = skillViews(o.marks, o.fields, o.lessons, o.ticks);
  const picked = views.map(v => ({ v, on: v.lessons.filter(l => l.on) })).filter(x => x.on.length);
  const n = (k: string) => Number(o.marks[k]) || 0;
  const combined = o.fields.some(f => f.key === 'grammar');
  const areaId = (f: Field) => (f.key === 'grammarOnly' ? 'grammar' : f.key);
  const earlier = o.history
    .filter(h => TEST_AT(h.assessment_name) > -1 && TEST_AT(h.assessment_name) < TEST_AT(o.test) && kindOf(h) === 'graded')
    .sort((a, b) => TEST_AT(b.assessment_name) - TEST_AT(a.assessment_name))[0];
  const pv = parseScore(earlier);
  const text = buildFeedback({
    studentName: o.name, assessmentName: o.test, maxPoints: outOf(o.fields), earnedWeight: 0, formative: isFormative(o.term, o.test),
    scores: { listening: n('listening'), grammar: combined ? n('grammar') : n('grammarOnly') + n('vocab'), ...(combined ? {} : { grammarOnly: n('grammarOnly'), vocab: n('vocab') }), reading: n('reading'), writing: n('writing'), speaking: n('speaking') },
    lessonsBySkill: o.lessons, selectedLessons: picked.flatMap(x => x.on.map(l => l.text)),
    focusAreas: picked.length ? picked.map(x => areaId(x.v.field)) : null,
    previous: pv ? { assessmentName: earlier.assessment_name, maxPoints: Number(pv.maxPoints) || 0, scores: { listening: Number(pv.listening) || 0, grammar: Number(pv.grammar) || 0, reading: Number(pv.reading) || 0, writing: Number(pv.writing) || 0, speaking: Number(pv.speaking) || 0 } } : null,
    absent: false, notApplicable: false, teacherNote: null,
  } as any).text;
  if (!picked.length) return text;
  // The note builder keeps at most three lessons per skill. Every tick counts
  // here, so its list is replaced with the full one.
  const lines = text.split('\n');
  let end = 0;
  lines.forEach((l, i) => { if (l.startsWith('• ')) end = i; });
  const list = picked.length > 1
    ? picked.flatMap(x => [`${x.v.field.label}:`, ...x.on.map(l => `• ${l.text}`)])
    : picked[0].on.map(l => `• ${l.text}`);
  return [lines[0], ...list, ...lines.slice(end + 1)].join('\n');
};

// ── AI note ─────────────────────────────────────────────────────────────────
export interface Facts { name: string; test: string; views: SkillView[]; note: string }

const markText = (v: SkillView) => `${Number(v.value)}/${v.field.max}`;
const factLines = (f: Facts): string => {
  const low = f.views.filter(v => v.low), top = Math.max(...f.views.map(v => Number(v.value) / v.field.max));
  const best = f.views.filter(v => Math.abs(Number(v.value) / v.field.max - top) < 1e-9);
  const picked = f.views.filter(v => v.lessons.some(l => l.on));
  return [
    `Student: ${greetingName(f.name)}`, `Exam: ${f.test}`,
    `Marks: ${f.views.map(v => `${v.field.label} ${markText(v)}`).join(', ')}`,
    `Best: ${best.map(v => v.field.label).join(', ')}`,
    `Below 70%: ${low.length ? low.map(v => v.field.label).join(', ') : 'none'}`,
    picked.length ? `Lessons to review (use these exact words):\n${picked.map(v => `- ${v.field.label}: ${v.lessons.filter(l => l.on).map(l => l.text).join('; ')}`).join('\n')}` : 'Lessons to review: none chosen',
    f.note.trim() ? `Teacher's private note (use the information, do not quote it): ${f.note.trim()}` : '',
  ].filter(Boolean).join('\n');
};
const RULES = (final: boolean) => `Rules:
- 55 to 75 words. One short paragraph. Plain, simple English for an adult learner. American spelling.
- Speak to the student as "you".
- Begin with honest praise for the best skill and give its mark exactly as written.
- Then say what to work on. Put EVERY lesson from the list inside a normal sentence, keeping its exact words, and say in a few words how to practice it.
- Give each lesson its own small practice task that really fits that lesson and that the student can do alone in a few minutes. Do not use the same kind of task for two lessons.
- Write the way a teacher talks to a student, in full sentences. Never put a colon after the name of a skill or a lesson. Say "you", not "we".
- Do not say only "great job". The praise must fit the marks.
- Use only the facts given. Do not invent mistakes, lessons, marks, websites or apps.
- Do not give the total score or any percentage. The email already shows them.
- No greeting, no signature, no headings, no bullet points, no emojis.
${final ? '- This was the last exam of the course. Do not mention future classes or tests with this teacher.' : '- End with one short, encouraging sentence.'}
Reply with the note only.`;

export const notePrompt = (f: Facts): string =>
  `You write a short note from an ESL teacher to one student about an exam.\n\n${factLines(f)}\n\n${RULES(f.test === 'Final Test')}`;
export const changePrompt = (f: Facts, text: string, ask: string): string =>
  `This is a teacher's note to an ESL student about an exam:\n"""\n${text}\n"""\n\nFacts about the exam:\n${factLines({ ...f, note: '' })}\n\nChange the note as the teacher asks: ${ask}\n\nKeep every mark and every lesson that is in the note exactly as it is, unless the teacher asks you to change it. Keep any list as a list with "•". Do not add facts, marks, lessons, websites, a greeting or a signature. Plain, simple English, American spelling. Reply with the new note only.`;

export const tidyNote = (raw: string): string => raw.trim()
  .replace(/^```\w*\s*|\s*```$/g, '').replace(/^["“]([\s\S]*)["”]$/, '$1').trim()
  .replace(/^(hi|hello|dear)\b[^,!\n]{0,40}[,!]\s*/i, '').replace(/\*\*/g, '').replace(/\n{3,}/g, '\n\n').trim();

const plain = (s: string) => s.toLowerCase().replace(/["“”‘’'«»]/g, '').replace(/[-–—]/g, ' ').replace(/\s+/g, ' ').trim();
const bare = (s: string) => plain(s).replace(/^(the|a|an)\s+/, '').replace(/[.,;:]+$/, '');
export const mentions = (text: string, lesson: string) => plain(text).includes(bare(lesson));

/** "For Vocabulary: phrasal verbs, you can…" reads like a form, not like a teacher. */
export const readsLikeAForm = (text: string) => /\b(for|in|on)\s+(listening|grammar|vocabulary|reading|writing|speaking)\s*:/i.test(text);

/** A mistake in a note about the exam, in words for the teacher, or null. `lessons`: those that must be in it. */
export const noteProblem = (text: string, f: Facts, lessons: string[]): string | null => {
  if (!text) return 'the note was empty';
  // Every mark must be a real one, and belong to a skill named in its sentence.
  const names = (v: SkillView) => (v.field.key === 'grammar' ? ['grammar', 'vocab'] : [v.field.key === 'grammarOnly' ? 'grammar' : v.field.key === 'vocab' ? 'vocab' : v.field.key]);
  // (Split without a lookbehind: iPhones before iOS 16.4 cannot read a file that has one.)
  for (const s of text.replace(/([.!?])\s+/g, '$1\n').split('\n')) {
    const low = s.toLowerCase(), named = f.views.filter(v => names(v).some(n => low.includes(n)));
    for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s*(?:\/|out of)\s*(\d+(?:\.\d+)?)/gi)) {
      const from = named.length ? named : f.views;
      if (!from.some(v => Number(m[1]) === Number(v.value) && Number(m[2]) === v.field.max)) return `it said ${m[1]}/${m[2]}, which is not the mark`;
    }
    if (/\d\s*%|percent/i.test(s) && !/\d\s*%|percent/i.test(f.note)) return 'it added a percentage';
  }
  const lost = lessons.filter(l => !mentions(text, l));
  if (lost.length) return `it left out "${lost[0]}"`;
  return null;
};

// ── The email ───────────────────────────────────────────────────────────────
/** Built with the same template and the same settings as the current portal. */
export const emailFor = (o: { name: string; test: string; term: string; rec: any; history: any[] }): { html: string; text: string } => {
  const p = parseScore(o.rec) || {}, weight = weightFor(o.term, o.test), isFinal = o.test === 'Final Test';
  const n = (k: string) => Number(p[k]) || 0;
  const upTo = o.history.filter(h => TEST_AT(h.assessment_name) < 0 || TEST_AT(h.assessment_name) <= TEST_AT(o.test));
  return buildResultEmail({
    studentName: o.name, assessmentName: o.test, weightPct: weight, isAbsent: false, isFinal, formative: isFormative(o.term, o.test),
    rawScore: n('totalPoints'), maxPoints: n('maxPoints'), earnedWeight: earnedFor(weight, n('totalPoints'), n('maxPoints')),
    scores: { listening: n('listening'), grammar: n('grammar'), ...(isCombined(o.rec) ? {} : { grammarOnly: n('grammarOnly'), vocab: n('vocab') }), reading: n('reading'), writing: n('writing'), speaking: n('speaking') },
    narrative: isFinal ? '' : buildProgressEmailText(computeInsights(upTo)), feedback: o.rec?.feedback || '',
  });
};
export const emailSubject = (test: string, rec: any): string =>
  `Your ${test} results${wasEmailed(rec) ? (parseScore(rec)?.editedSinceEmail ? ' (updated)' : ' (resent)') : ''}`;

/** "CHARENE ORIGENES" is shown as "Charene Origenes". Names already written normally stay as they are. */
export const tidyName = (name: any): string => {
  const n = String(name || '').replace(/\s+/g, ' ').trim(), whole = n === n.toUpperCase();
  return n.split(' ').map(w => (w === w.toUpperCase() && w !== w.toLowerCase() && !/^(I{2,3}|IV|[A-Z]\.?)$/.test(w) && (whole || w.length > 2)
    ? w.toLowerCase().replace(/(^|[-'’.])(\S)/g, (_, a, b) => a + b.toUpperCase()) : w)).join(' ');
};

// ── Attendance ──────────────────────────────────────────────────────────────
const words = (name: string) => String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\([^)]*\)/g, ' ').replace(/['’`]/g, '').split(/[^a-z\u0600-\u06ff]+/).filter(Boolean);

/** The person in `list` with the same name. Word order, capitals and accents do not matter. A shorter
 *  form ("Maria Lopez" for "Maria Elena Lopez") counts only when it can be one person. */
export const sameName = <T extends { name: string }>(name: string, list: T[]): T | null => {
  const a = words(name), key = [...a].sort().join(' ');
  if (!a.length) return null;
  const exact = list.filter(x => words(x.name).sort().join(' ') === key);
  if (exact.length) return exact.length === 1 ? exact[0] : null;
  const near = list.filter(x => {
    const b = words(x.name), [s, l] = a.length <= b.length ? [a, b] : [b, a];
    return s.length >= 2 && s.every(w => l.includes(w));
  });
  return near.length === 1 ? near[0] : null;
};

/** The attendance exam that goes with this test in this term. */
export const examFor = <T extends { name: string; from: string; to: string; classType: string }>(list: T[], test: string, term: string): T | null => {
  const key = { 'First Test': /first|1st/i, 'Midterm': /mid/i, 'Third Test': /third|3rd/i, 'Final Test': /final/i }[test];
  if (!key) return null;
  return list.filter(e => e.classType === 'weekday' && key.test(e.name) && e.to && termOf(new Date(`${e.to}T12:00:00`)) === term)
    .sort((x, y) => y.to.localeCompare(x.to))[0] || null;
};
