import type { Pronoun, ReportInput, ReportResult, ReportSkill } from './reportEngine';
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
    // Two tries: the second one is told what was wrong with the first.
    let reason = '';
    for (let i = 0; i < 2; i++) {
      const prompt = buildRefinePrompt(input, plan);
      const answer = await askAI(reason ? `${prompt}\n\nYour last answer had a mistake: ${reason}. Write it again without this mistake.` : prompt);
      if (!answer) return { text: plan.text, usedAI: false, reason: reason || 'the AI is not available right now' };
      const raw = answer.replace(/\s+/g, ' ').trim().replace(/^["']|["']$/g, '');
      const check = validateRefined(raw, input, plan);
      if (check.ok) return { text: raw, usedAI: true };
      reason = (check as { reason: string }).reason;
    }
    return { text: plan.text, usedAI: false, reason };
  } catch (e: any) {
    return { text: plan.text, usedAI: false, reason: e?.message || 'the request failed' };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// The longer report: two short paragraphs. The same idea as above: the marks
// decide what is said, the AI only words it, and the answer is checked. It gets
// no percentages, so it cannot quote a number that is not on the page, and it is
// told not to guess at reasons: marks never show WHY a skill is low.
// ─────────────────────────────────────────────────────────────────────────────
type Way = 'up' | 'down' | 'flat';
export interface LongInput {
  first: string; pronoun: Pronoun; traits: string[]; passes: boolean; attendance: boolean;
  strong: { label: string; trend: Way; top?: boolean }[]; focus: { label: string; trend: Way } | null; dips: { label: string; test: string }[];
}
const joined = (a: string[]) => (a.length < 3 ? a.join(' and ') : `${a.slice(0, -1).join(', ')}, and ${a[a.length - 1]}`);
const plain = (label: string) => label.toLowerCase().replace(/&/g, 'and').replace(/\bvocab\b/, 'vocabulary');
// One sensible way to practice each skill, so the advice is never empty.
const PRACTICE: Record<string, string[]> = {
  listening: ['listen to a short podcast twice, the second time with the text', 'watch a short video in English and say what it was about'],
  grammar: ['write a few sentences with each new grammar point', 'go back to the corrected tests and write the wrong sentences again'],
  vocabulary: ['keep a small notebook of new words, each one in a sentence', 'use each new word in a sentence of their own'],
  reading: ['read a short article often and tell someone what it says', 'read a short story and underline the main ideas'],
  writing: ['write a short paragraph often and read it again before finishing', 'make a short plan before writing each paragraph'],
  speaking: ['talk with someone in English as often as possible', 'talk about the day in English and record it'],
};
// Two examples at a time, in turn, so the reports of a class do not all sound the same.
const EXAMPLES = [
`Lina is a respectful and curious student, and it is a pleasure to have her in class. She is good at speaking and listening, and her listening has become stronger this term.

Grammar is the next step for Lina. Her reading also needs some attention after the Final Test. Reading a short article often and writing a few sentences about it would help her with both.`,
`It has been a pleasure to teach Omar, who is a serious and punctual student. His best work this term was in reading and grammar, and he should be proud of it.

Next term, I would like Omar to give more time to his speaking. Talking with someone in English as often as he can will make a real difference.`,
`Mei is a disciplined student who has done good work this term. She is good at writing and grammar, and her reading has grown stronger since the start of the term.

What she needs most now is practice in listening. Vocabulary was also harder for her in the Final Test, so a small notebook of new words would be a useful habit to start.`,
];

export function buildLongPrompt(i: LongInput, turn = 0): string {
  const at = <T,>(list: T[], n: number) => list[((n % list.length) + list.length) % list.length];
  // Only one change over the term is worth a sentence. A strength that went down a little is not mentioned.
  const rose = i.strong.find(s => s.trend === 'up');
  const ideas = [i.focus, ...i.dips].filter(Boolean).slice(0, 2).flatMap(x => plain(x!.label).split(' and ')).map((k, n) => PRACTICE[k] && at(PRACTICE[k], turn + n)).filter(Boolean);
  return `You are an experienced English teacher writing the comment on a report card for an adult student. The student will read it. It must sound like a kind teacher who knows the student, not like a list of results.

What you know:
- Name: ${i.first}. Pronoun: ${i.pronoun}.
- Character, chosen by the teacher: ${joined(i.traits) || '(nothing chosen: do not describe the character)'}
- ${i.strong.length && i.strong.every(s => s.top) ? 'Excellent at' : 'Good at'}: ${joined(i.strong.map(s => plain(s.label))) || '(no skill stands out: say this kindly)'}
${rose ? `- Good news, to say once in your own words: ${plain(rose.label)} got better during the term\n` : '- No strong skill went up during the term, so do not speak of progress\n'}${i.focus ? `- Main skill to work on: ${plain(i.focus.label)}${i.focus.trend === 'up' ? ' (it is already getting better)' : ''}\n` : ''}${i.dips.length ? `- Also ${i.dips.length > 1 ? 'need' : 'needs'} practice: ${i.dips.map(x => plain(x.label)).join(' and ')}, low in the ${i.dips[0].test}. Name ${i.dips.length > 1 ? 'both' : 'it'}.\n` : ''}${i.attendance ? '- Attendance needs to improve\n' : ''}${ideas.length ? `- Ways to practice, use one or join them: ${ideas.join('; ')}\n` : ''}
Write two short paragraphs, 45 to 85 words in total, with an empty line between them. Short is good: when the facts are said, stop.
Paragraph 1, two sentences: what kind of student ${i.first} is and what ${i.first} is good at. Do not name the skills to work on here.
Paragraph 2, two or three sentences: the first one says clearly which skills need more work, and names them all. Then how to practice. ${at(['Begin with the name of the skill.', `Begin with "Next term, ${i.first}".`, `Begin with "What ${i.first} needs most now".`, `Begin with "The next step for ${i.first}".`], turn)}

Style:
- Plain, warm, everyday English that a learner understands. No fancy words.
- The sentences must flow and be different from each other. Do not start two sentences in a row with the same word. Join small facts into one sentence.
- Put the facts in your own words. Do not compare tests one by one.

Limits:
- Never give a reason for a result, and never describe mistakes, habits, confidence, or what the student does in class. You have not been told any of this, and the student would notice.
- Write about ${i.first} all the way through. Never give orders: "Writing a short paragraph would help", not "Write a short paragraph".
- ${i.strong.length && i.strong.every(s => s.top) ? 'Praise only the skills named above.' : 'The good skills are good, not excellent: say "good at", never "excels", "excellent" or "outstanding".'}
- American spelling.
- No numbers or percentages, and no lengths of time.
- Use the exact words for the character and the skills. Do not add other character words, and do not judge other skills.
- Do not say whether ${i.first} passed. That sentence is added afterwards.
- No dashes, no headings, no quotation marks.

Two examples of the style, for other students. Do not copy their sentences:

${at(EXAMPLES, turn)}

${at(EXAMPLES, turn + 1)}

Write only the two paragraphs about ${i.first}.`;
}

export function checkLong(text: string, i: LongInput): string {
  const parts = text.split(/\n{2,}/).filter(Boolean), lower = text.toLowerCase(), n = text.split(/\s+/).filter(Boolean).length;
  const has = (w: string, where = lower) => new RegExp(`\\b${w}\\b`).test(where);
  if (parts.length !== 2) return 'it was not two paragraphs';
  if (n < 25 || n > 120) return `it was ${n} words long`;
  if (/[\d%]/.test(text) || /\b(minutes?|hours?|percent)\b/.test(lower)) return 'it added numbers';
  if (/\b(stems?|stemm\w+|due to|caused by|because|result of|rush\w*|careless\w*|nervous\w*|rather than)\b/.test(lower)) return 'it guessed the reason for a result';
  if (/\b(pass|passed|passes|failed|fails|requirements)\b/.test(lower)) return 'it added its own verdict';
  if (/\b(latest|last) test than\b|\bthan in the first\b/.test(lower) || (lower.match(/\b(higher|lower)\b/g) || []).length > 1) return 'it compared the tests one by one, like a list';
  // Things the marks cannot show: confidence, habits, and what happens in class.
  // (Advice may say "every day" or "have conversations", so most of this is for the first paragraph.)
  const without = (x: string) => i.traits.reduce((t, y) => t.split(y.toLowerCase()).join(''), x);
  if (/\b(confiden\w+|(every|each) (class|lesson)|class discussions?)\b/.test(without(lower)) || /\b(always|never|every day|conversations?|participat\w+|when others|asks? questions|catch(es)?)\b/.test(without(parts[0].toLowerCase()))) return 'it described confidence, habits or behaviour in class, which nobody told you about';
  if (/\b(brings?|consistent\w*|energy|dedicat\w+|works? hard)\b/.test(parts[0].toLowerCase())) return 'it described behaviour that nobody told you about';
  const STEMS: [RegExp, string][] = [[/\benthusias\w+/, 'enthusiastic'], [/\bmotivat\w+/, 'motivated'], [/\bdisciplined?\b/, 'disciplined'], [/\bpunctual\w*/, 'punctual'], [/\bcurio\w+/, 'curious']];
  for (const [r, x] of STEMS) if (r.test(lower) && !i.traits.some(y => y.toLowerCase() === x)) return `it added "${x}"`;
  if (!(i.strong.length && i.strong.every(s => s.top)) && /\b(excels?|excelling|excellent|outstanding|superb|shines?|wonderfully)\b/.test(lower)) return 'it called a good skill excellent';
  if (/\b(steady progress|(each|every|all) (area|skill)s?)\b/.test(lower) || (!i.strong.some(s => s.trend === 'up') && /\b(progress|improv\w+|stronger|better|grown|growing|growth)\b/.test(parts[0].toLowerCase()))) return 'it spoke of progress that the marks do not show';
  if (parts[0].split(/[.!?](?:\s|$)/).filter(Boolean).length > 3) return 'the first paragraph was longer than two or three sentences';
  if (/(^|[.!?]\s+|\n)(please |try to |to practi[sc]e, )?(write|draft|read|keep|use|make|listen|watch|talk|speak|record|practi[sc]e|review|go|start|try|focus|work|remember|continue)\b(?! (?:is|in|with|will|would|can)\b| and \w+ing)/i.test(parts[1])) return 'it gave orders instead of writing about the student';
  const starts = text.split(/[.!?]\s+|\n+/).filter(Boolean).map(x => x.trim().split(/\s+/)[0].toLowerCase());
  if (starts.some((x, k) => k > 1 && x === starts[k - 1] && x === starts[k - 2])) return 'three sentences in a row started with the same word';
  const low = [i.focus, ...i.dips].filter(Boolean).map(x => plain(x!.label));
  for (const s of i.strong) if (!has(plain(s.label), parts[0].toLowerCase())) return `it left out ${plain(s.label)}, which is a strength`;
  // "Listening to a podcast" is advice. It does not say that listening needs work.
  const bare = (x: string) => x.replace(/\blistening to\b|\b(writing|reading) (a|an|it|the|short|each|her|his|their|few|some)\b|\bspeaking (with|to|in)\b/g, '');
  const second = bare(parts[1].toLowerCase()), said = bare((parts[1].toLowerCase().match(/[^.!?]+/g) || []).filter(x => /\b(needs?|needed|focus\w*|work on|next|goal|attention|harder|hardest|low|lower|weak\w*|more (time|practice|work)|priority|area|challeng\w+|difficult\w*|would like|to improve)\b/.test(x)).join('. '));
  for (const s of low) { if (!has(s, i.focus && s === low[0] ? said : second)) return `it did not say clearly that ${s} needs work`; if (has(s, parts[0].toLowerCase())) return `it named ${s} among the strengths`; }
  if (has('pronunciation')) return 'it mentions pronunciation, which was not marked';
  const chosen = i.traits.map(x => x.toLowerCase());
  for (const x of chosen) if (!has(x)) return `it left out "${x}"`;
  for (const x of TRAITS) if (has(x) && !chosen.includes(x)) return `it added "${x}"`;
  if (i.attendance !== has('attendance')) return i.attendance ? 'it left out attendance' : 'it added attendance';
  const wrong = { she: /\b(he|him|his)\b/, he: /\b(she|her|hers)\b/, they: /\b(he|him|his|she|her|hers)\b/ }[i.pronoun];
  return wrong.test(lower) ? 'it used the wrong pronoun' : '';
}

export async function longReport(i: LongInput, turn = 0): Promise<RefineResult> {
  let reason = '';
  const began = Date.now();
  // Two tries, and a third when the answers come quickly.
  for (let k = 0; k < 3 && (k < 2 || Date.now() - began < 25_000); k++) {
    const prompt = buildLongPrompt(i, turn), answer = await askAI(reason ? `${prompt}\n\nYour last answer had a mistake: ${reason}. Write it again without this mistake.` : prompt);
    if (!answer) return { text: '', usedAI: false, reason: reason || 'the AI is not available right now' };
    const text = answer.replace(/\r/g, '').replace(/\s*[\u2014\u2013]\s*/g, ', ').replace(/\b(p)ractis(e[ds]?|ing)\b/gi, '$1ractic$2').trim().replace(/^["']|["']$/g, '').split(/\n\s*\n/).map(p => p.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n\n');
    reason = checkLong(text, i);
    if (!reason) return { text: `${text} ${i.first} ${i.passes ? 'meets' : 'does not meet'} the requirements to pass.`, usedAI: true };
  }
  return { text: '', usedAI: false, reason };
}
