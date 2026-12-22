import type { ReportInput, ReportResult, ReportSkill } from './reportEngine';
import { REPORT_SKILLS, TRAITS, reportName } from './reportEngine';
import { askAI } from '../aiGenerator';

// ─────────────────────────────────────────────────────────────────────────────
// refineReport — vary the wording, never the facts.
//
// The eight structures in reportEngine rearrange clauses but keep the same
// vocabulary, so across a class they still read as one voice. A model varies
// word choice in a way templates cannot, and it is safe to use HERE — unlike
// the old generator — because it is not being asked to work anything out. The
// traits, the strengths, the weaknesses and the verdict are already decided.
// It only chooses how to say them.
//
// The danger is different, and it is quiet: a rephrasing model will happily
// promote "good at reading" to "excels at reading", drop the verdict sentence,
// or mention a skill nobody listed. So every result is checked against the
// facts before it is shown, and anything that fails is discarded in favour of
// the engine's own text. The teacher is told which one they are looking at.
//
// Calls the AI the same way as the rest of the app: Gemini first, then Groq.
// ─────────────────────────────────────────────────────────────────────────────

// Two of Raouf's own reports, as the style to match. Real examples beat any
// amount of description about tone.
const STYLE_EXAMPLES = `
Jennifer is a hardworking, motivated, disciplined, and respectful student. She tends to excel at listening, reading, and speaking tasks. She just needs to focus on refining her grammar and writing skills. Jennifer does not meet the requirements to pass.

Iury is a motivated and enthusiastic student who works hard in class and has a genuine desire to learn and improve. He is good at reading tasks but needs to work on his grammar, listening, and pronunciation. Iury does not meet the requirements to pass.

Mahrijemal is a hardworking and disciplined student. Her reading and grammar skills are improving, but she needs to dedicate more time to strengthen her other skills, mainly listening, speaking, and writing. Mahrijemal does not meet the requirements to pass.
`.trim();

export interface RefineResult {
  text: string;
  usedAI: boolean;
  reason?: string;          // why the model's version was rejected, if it was
}

const labelFor = (k: ReportSkill) => REPORT_SKILLS.find(s => s.key === k)?.label || k;

export function buildRefinePrompt(input: ReportInput, plan: ReportResult): string {
  const first = reportName(input.studentName);
  const verdict = `${first} ${plan.passes ? 'meets' : 'does not meet'} the requirements to pass.`;
  return `You are rewriting one end-of-term progress report for an adult English student.

Write it in the voice of these examples:

${STYLE_EXAMPLES}

The facts, which you must not change, add to, or leave out:
- Name to use: ${first}
- Pronoun: ${input.pronoun || 'they'}
- Character traits the teacher chose: ${input.traits.join(', ') || '(none)'}
- Skills the student is good at: ${plan.strengths.map(labelFor).join(', ') || '(none)'}
- Skills the student must work on: ${plan.needs.map(labelFor).join(', ') || '(none)'}
${input.attendanceConcern ? '- Attendance needs improving\n' : ''}${input.missedAllTests ? '- The student missed their tests\n' : ''}
Rules:
- 40 to 55 words. Three or four sentences. One paragraph, no line breaks.
- The LAST sentence must be exactly: ${verdict}
- Name only the skills listed above, and only on the side they are listed.
- Do not invent scores, percentages, lesson names, websites, or study advice.
- ${plan.allStrong ? 'The good skills are excellent.' : 'The good skills are GOOD, not excellent: say "good at", never "excels", "excellent" or "outstanding".'}
- Use every trait and every skill listed. Do not add other traits or skills, such as pronunciation.
- Do not add encouragement beyond what the examples show.
- Vary the sentence construction. Do not copy the examples word for word.

Write only the report.`;
}

// ── the check ────────────────────────────────────────────────────────────────
// Everything here is a way the model could quietly change a fact.
export function validateRefined(
  text: string, input: ReportInput, plan: ReportResult,
): { ok: true } | { ok: false; reason: string } {
  const t = (text || '').trim();
  if (!t) return { ok: false, reason: 'empty response' };

  const first = reportName(input.studentName);
  const verdict = `${first} ${plan.passes ? 'meets' : 'does not meet'} the requirements to pass.`;
  if (!t.endsWith(verdict)) return { ok: false, reason: 'the pass verdict was changed or dropped' };

  // the opposite verdict must not appear anywhere
  const opposite = plan.passes ? 'does not meet the requirements' : /\bmeets the requirements/;
  if (typeof opposite === 'string' ? t.includes(opposite) : opposite.test(t.replace(verdict, ''))) {
    return { ok: false, reason: 'contradicts the verdict' };
  }

  // "requirements to pass" only belongs in the last sentence
  const body = t.slice(0, -verdict.length);

  const words = t.split(/\s+/).length;
  if (words < 28 || words > 70) return { ok: false, reason: `length was ${words} words` };

  const lower = body.toLowerCase();
  const has = (w: string) => new RegExp(`\\b${w}\\b`).test(lower);

  // every rated skill is there, and no other
  const strengthSet = new Set(plan.strengths.map(labelFor));
  const needSet = new Set(plan.needs.map(labelFor));
  for (const s of REPORT_SKILLS) {
    if (has(s.label) && !strengthSet.has(s.label) && !needSet.has(s.label)) {
      return { ok: false, reason: `it mentions ${s.label}, which was not rated` };
    }
  }
  if (has('pronunciation')) return { ok: false, reason: 'it mentions pronunciation, which was not rated' };
  for (const label of needSet) if (!has(label)) return { ok: false, reason: `it left out ${label}, which needs work` };
  for (const label of strengthSet) if (!has(label)) return { ok: false, reason: `it left out ${label}, which is a strength` };

  // and on the right side: read clause by clause, where the clause says plainly
  // which side it is on
  for (const c of lower.split(/[.;]|,?\s+\b(?:but|however|though|although|while|whereas)\b/)) {
    const praise = /\b(excels?|excellent|good at|good in|strong|strengths?|strongest|skilled|solid|assets?|are good)\b/.test(c);
    const work = /\b(needs? to|must|should|work on|focus on|refine|refining|strengthen\w*|more time|more practice|attention)\b/.test(c);
    if (praise === work) continue;
    for (const label of praise ? needSet : strengthSet) {
      if (new RegExp(`\\b${label}\\b`).test(c)) return { ok: false, reason: `it puts ${label} on the wrong side` };
    }
  }
  if (!plan.allStrong && /\b(excels?|excelling|excellent|outstanding|superb)\b/.test(lower)) {
    return { ok: false, reason: 'it called a good skill excellent' };
  }

  // the traits you ticked, and only those
  const chosen = input.traits.map(x => x.toLowerCase());
  for (const x of chosen) if (!has(x)) return { ok: false, reason: `it left out "${x}"` };
  for (const x of TRAITS) if (has(x) && !chosen.includes(x)) return { ok: false, reason: `it added "${x}"` };

  // attendance, missed tests, pronoun
  const attendance = /\battendance\b/.test(lower);
  if (input.attendanceConcern && !attendance) return { ok: false, reason: 'it left out attendance' };
  if (attendance && !input.attendanceConcern && !input.missedAllTests) return { ok: false, reason: 'it added attendance' };
  if (input.missedAllTests && !/\bmiss/.test(lower)) return { ok: false, reason: 'it left out the missed tests' };
  const wrong = { she: /\b(he|him|his)\b/, he: /\b(she|her|hers)\b/, they: /\b(he|him|his|she|her|hers)\b/ }[input.pronoun || 'they'];
  if (wrong.test(lower)) return { ok: false, reason: 'it used the wrong pronoun' };

  // invented specifics: numbers, percentages, web addresses
  if (/\d/.test(t)) return { ok: false, reason: 'added numbers' };
  if (/\.(com|org|net)\b/i.test(t)) return { ok: false, reason: 'added a website' };

  return { ok: true };
}

export async function refineReport(
  input: ReportInput, plan: ReportResult,
): Promise<RefineResult> {
  try {
    const answer = await askAI(buildRefinePrompt(input, plan));
    if (!answer) return { text: plan.text, usedAI: false, reason: 'the AI is not available right now' };
    const raw = answer.replace(/\s+/g, ' ').trim().replace(/^["']|["']$/g, '');

    const check = validateRefined(raw, input, plan);
    if (check.ok === false) return { text: plan.text, usedAI: false, reason: check.reason };
    return { text: raw, usedAI: true };
  } catch (e: any) {
    return { text: plan.text, usedAI: false, reason: e?.message || 'the request failed' };
  }
}