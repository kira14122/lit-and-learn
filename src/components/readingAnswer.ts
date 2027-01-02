// readingAnswer.ts
// The two readings of the week, written by your own Gemini or Claude: the requests that you copy, and the code
// that reads the whole answer. The numbers of a list often disappear when you copy it, so nothing here needs them.
import { unwrap } from './activityText';
import { shuffle } from './crosswordGrid';
import { aboutLine, unitLine } from './guidedLesson';
import { bare, find, grammarOf, paras, realProof, unnumber } from './readingText';
import type { Fact, List, RQ, TextKind } from './readingText';

// ── The request ─────────────────────────────────────────────────────────────
export type AskPart = 'pre' | 'head' | 'match' | 'tf' | 'ng' | 'sa' | 'talk' | 'mc' | 'lr';
/** What you choose on the page. mc = how many questions with choices, wd = how many words. */
export interface Ask { how: 'ai' | 'five' | 'own'; topic: string; kind: string; not: string; gp: string; level: string; words: number; gram: number; mc: number; wd: number; parts: Record<AskPart, boolean> }
export const UNIT_PARTS: [AskPart, string][] = [['pre', 'Before reading'], ['match', 'Match the words'], ['head', 'Headings'], ['tf', 'True or false'], ['ng', 'Not given'], ['sa', 'Short answers'], ['talk', 'Talk to a partner']];
export const LONG_PARTS: [AskPart, string][] = [['mc', 'Multiple choice'], ['lr', 'Long answers'], ['ng', 'True, false or not given'], ['talk', 'Talk to a partner']];
export const KINDS = ['Anything interesting', 'How people think and behave', 'Society and work today', 'History', 'Science and inventions', 'Nature and places', 'Technology', 'Culture and art'];
export const GRAMMAR = ['Present simple or continuous', 'Stative verbs', 'Indirect questions', 'Present perfect or past simple', 'Relative clauses (who, which, that, where, whose)', 'Reported speech', 'Adverbs with -ly', 'Past simple: regular and irregular verbs', 'Past continuous and past simple', 'Present perfect', 'Comparatives and superlatives', 'The passive', 'Modal verbs (must, should, can)', 'First conditional', 'Gerunds and infinitives'];
const END = 'each with the page where you found it.';
const one = (s: string) => s.replace(/\s+/g, ' ').trim();
const topicOf = (a: Ask): string => `${a.how === 'own' ? `The topic: ${one(a.topic)}.` : `${a.how === 'five' ? 'First give me 5 ideas for a topic, one line each, and wait. I choose one, and then you write everything.' : 'Choose the topic yourself.'} ${a.kind === KINDS[0] ? 'It can come from anywhere: how people think, society, history, science, nature, technology, culture.' : `Kind of topic: ${a.kind.toLowerCase()}.`} It is something that an adult is glad to know and wants to talk about, with a surprising idea, a true story or a useful question in it. Not a topic that everybody knows already.${one(a.not) ? `
I have used these already, so choose something different: ${one(a.not).replace(/[.,;\s]+$/, '')}.` : ''}`}`;
const ADULTS = `My students are intelligent adults from many countries. The English is simple enough for their level, but the ideas are not childish. The text is educational and informative: they learn something true and new about the world, not only English. Write it like a good short magazine article, with a clear beginning and end.
Use real people, places, dates and numbers that you are sure about, and search the web to check them. Never invent a fact, a study or the words of a real person. When a famous story is not certain, the text says so.`;
const TALK = `Talk to a partner
2 questions that use the ideas of the text to talk about the learners' own opinions and experience. They have no short answer. Nothing about money, health, religion, politics or immigration.
`;
/** Monday: the talk is longer, and it ends with something that the learners make. */
const TASKS = `Talk to a partner
3 short tasks, numbered, that use the ideas of the text. The first two ask about the learners' own opinions and experience, and have no short answer. The last one has a result: they write one sentence, make a list of three things, or decide something together. Nothing about money, health, religion, politics or immigration.
`;
const shows = (names: (string | false)[]): string => { const l = names.filter(Boolean); return l.length ? ` In ${l.join(' and ')}, after each answer, write the sentence of the text that shows it, copied word for word, between "quotation marks".` : ''; };
/** Wednesday: a long text, less direct questions, and words for the crossword. */
export const longAsk = (a: Ask): string => `Write a nonfiction reading test for adults who learn English. Level: ${a.level}. American English.

TOPIC
${topicOf(a)}

THE TEXT
A title, and about ${a.words} words in 5 to 7 paragraphs. It explains one idea or one story well, with a real example, and why it matters today.
${ADULTS}

THEN, WITH THESE TITLES
${a.parts.mc ? `Multiple choice
${a.mc} questions, numbered 1 to ${a.mc}, each with 4 choices, a to d. Most of them ask the learner to think: the main idea of a paragraph, the reason, what the writer suggests, what a person in the text would agree with, the meaning of a word in the text, the best title. The right choice is never copied from the text. All choices look possible and have about the same length. Only one is right. Never "all of the above" or "both a and b", and never a question with NOT.
` : ''}${a.parts.lr ? `Long answers
3 questions that need 3 to 5 sentences and details from the text.
` : ''}${a.parts.ng ? `True, false or not given
8 statements in other words than the text.
` : ''}Vocabulary
${a.wd} useful words from the text for a crossword: single words, no names, exactly as they stand in the text. One line for each, like this:
word (noun): an easy meaning that does not use the word
${a.parts.talk ? TALK : ''}Answer key
All the answers, with the same titles and numbers.${shows([a.parts.mc && 'Multiple choice', a.parts.ng && 'True, false or not given'])}${a.parts.mc ? ' When a question is about a whole paragraph or the whole text, write no sentence.' : ''}${a.parts.lr ? ' For each long answer, write one line that says what a good answer contains.' : ''}

Facts to check
Every name, date and number in the text, ${END}`;
/** Monday: a short text with the grammar of the week. */
export const unitAsk = (a: Ask): string => {
  const gp = one(a.gp), tf = a.parts.tf || a.parts.ng;
  return `Write a reading lesson for adults who learn English. Level: ${a.level}. American English.

TOPIC
${topicOf(a)}

THE TEXT
A title, and about ${a.words} words in 4 or 5 short paragraphs.
${ADULTS}
${gp ? `
GRAMMAR
This week I teach: ${gp}.
The text comes first. Write the best text that you can, as if you did not know the grammar point. Never choose the topic, the story or a dialogue to show the grammar, and never use a sentence that a good writer would not write.
Then look at your text: where this grammar is already natural, or fits with a very small change, use it. One or two examples are enough. None is also fine. A good text without the grammar is better than a strange text with it.
` : ''}
THEN, WITH THESE TITLES
${a.parts.pre ? `Before reading
One question about the learners' own life that gets them ready for the topic. It does not say what the text will tell them, and it is not the same as a question at the end.
` : ''}${a.parts.match ? `Match the words
6 words from the text, numbered 1 to 6, and their easy meanings, a to f, in another order.
` : ''}${a.parts.head ? `Headings
One short heading (2 to 6 words) for each paragraph, numbered, in the order of the paragraphs. Each heading fits only its own paragraph, and does not copy a phrase from it. Then one more line that begins with "Extra:", with a heading that looks possible but fits no paragraph. My website mixes them.
` : ''}${tf ? `${a.parts.ng ? 'True, false or not given' : 'True or false'}
6 statements in other words than the text, in the order of the text. About half are false. Do not use strong words like "all", "only", "always" or "never": they show that a statement is false.
` : ''}${a.parts.sa ? `Short answers
4 questions with a short answer in the text.
` : ''}${a.parts.talk ? TASKS : ''}${gp ? `Grammar sentences
Up to ${a.gram} sentences of the text that show the grammar of the week, numbered, and copied word for word. Put [square brackets] around the words that show the grammar. They are not on paper: I show them on the TV later, to open the grammar lesson. So write no task, no question and no rule, and no new sentences. If the text has no natural example, leave this part out.
` : ''}Answer key
All the answers, with the same titles and numbers.${shows([tf && (a.parts.ng ? 'True, false or not given' : 'True or false'), a.parts.sa && 'Short answers'])}${a.parts.pre || a.parts.head || a.parts.talk || gp ? ` Write nothing here for ${[a.parts.pre && 'Before reading', a.parts.head && 'Headings', a.parts.talk && 'Talk to a partner', gp && 'Grammar sentences'].filter(Boolean).join(', ')}.` : ''}

Facts to check
Every name, date and number in the text, ${END}`;
};

// ── The answer ──────────────────────────────────────────────────────────────
export interface Answer extends Labels { title: string; text: string; qs: { k: List; q: RQ; given: boolean }[]; task: string; /** The question before the text, and one heading for each paragraph. */ pre: string; heads: string[]; extra: string; facts: Fact[]; notes: string; /** Lines that have no place in the lesson. */ left: string[] }
type Sec = 'match' | 'mc' | 'lr' | 'wd' | 'tf' | 'sa' | 'gram' | 'talk';
type Name = Sec | 'pre' | 'head' | 'key' | 'facts';
const NAMES: [Name, RegExp][] = [
  ['key', /^(?:the )?answer ?key|^answers$/i], ['facts', /^(?:the )?facts? to check|^fact[- ]?check(?:ing)?/i], ['match', /^match (?:the )?words?(?: (?:with|and|to)(?: (?:the|their))? meanings?)?/i], ['tf', /^true(?:,| \/|\/| or)? ?false(?:,? ?(?:\/|or) ?not given)?/i],
  ['pre', /^before (?:you )?read(?:ing)?/i], ['head', /^(?:match the |paragraph )?headings?(?: (?:for|to|with|and) (?:the |each |your )?paragraphs?)?/i],
  ['mc', /^multiple[- ]choice(?: questions?)?/i], ['lr', /^long[- ](?:answers?|responses?)(?: questions?)?/i], ['wd', /^vocabulary(?: (?:words|list))?/i],
  ['sa', /^short[- ]answers?(?: questions?)?/i], ['gram', /^grammar(?: sentences?)?/i], ['talk', /^talk (?:to|with) (?:a|your) partner|^discussion(?: questions?)?|^after (?:you )?read(?:ing)?/i],
];
const soft = (s: string) => s.replace(/[\u200b\ufeff]/g, '').replace(/\u00a0/g, ' ').replace(/ {2,}/g, ' ').trim();
/** Without the signs that come along with a copied chat: # and ** and > */
const plainLine = (s: string) => soft(s.replace(/^\s*(?:>\s*)*(?:#{1,6}\s+)?/, '').replace(/\*\*|__/g, '').replace(/\\([*_[\]#().!-])/g, '$1'));
/** A title of a part, and what stands after it on the same line. */
const nameOf = (raw: string): { k: Name; rest: string } | null => {
  const s = plainLine(raw).replace(/^\*(.+)\*$/, '$1').replace(/^(?:part\s+)?(?:\d{1,2}|[A-Z])[.):]\s+/, ''); if (s.length > 700) return null;
  for (const [k, re] of NAMES) { const m = s.match(re); if (!m) continue; const after = s.slice(m[0].length).match(/^\s*(?:\([^)]*\))?\s*(?:[:–—-]\s*(.*))?$/); if (after) return { k, rest: soft(after[1] || '') }; }
  return null;
};
const NUM = /^(?:[-•·–]\s+|\*\s+)?(?:q(?:uestion)?\s*)?\(?(\d{1,2})\s*[.):]\s*/i, LET = /^(?:[-•·–]\s+|\*\s+)?\(?([a-j])\s*[.)]\s+/i;
/** "[Page](https://…)", or a plain address. */
const LINK = /\[([^\]]{0,300})\]\((https?:\/\/[^\s()]{1,900}(?:\([^\s()]{0,300}\)[^\s()]{0,300}){0,3})\)|(https?:\/\/[^\s<>"|)\]]+)/g;
/** The small signs that show where an AI read something. They are no part of the text. */
const URL_ = String.raw`\[[^\]]{0,300}\]\(https?:[^\s()]{0,900}(?:\([^\s()]{0,300}\)[^\s()]{0,300}){0,3}\)`, IN_PAREN = new RegExp(String.raw`\s*\(\s*${URL_}(?:[,;\s]*${URL_})*\s*\)`, 'g'), AFTER = new RegExp(String.raw`([.!?]["”]?)\s*${URL_}`, 'g'), INSIDE = new RegExp(URL_, 'g');
const noSource = (s: string) => s.replace(IN_PAREN, '').replace(AFTER, '$1').replace(INSIDE, m => m.slice(1, m.indexOf(']('))).replace(/\[cite_start\]|\[cite:[^\]]*\]|【[^】]*】|\s?\[\d{1,2}(?:,\s*\d{1,2})*\](?=\s|$|[.,])/g, '');
const count = (s: string) => (s.match(/[\p{L}\p{N}]+/gu) || []).length;
const quotes = (s: string) => s.replace(/^["“”'‘]+|["“”'’]+$/g, '').trim();

interface Item { n: number; t: string }
/** The lines of a part. When the lines have numbers, the others are only instructions. */
const items = (L: string[], left?: string[]): Item[] => {
  const l = L.map(plainLine).filter(s => s && !/^[-–—_=]{3,}$/.test(s)), has = l.filter(s => NUM.test(s)).length > 1, out: Item[] = [];
  l.forEach((s, i) => {
    const m = s.match(NUM);
    if (has && !m) { left?.push(s); return; }
    if (!has && !i && l.length > 1 && /^(?:write|choose|circle|decide|answer|complete|read|look|find|match|talk|ask|discuss|are|use)\b.*[.:]$/i.test(s) && !/\b(?:true|false)[.:]?\s/i.test(s.slice(0, 8))) { left?.push(s); return; }
    out.push({ n: m ? Number(m[1]) : 0, t: soft(m ? s.slice(m[0].length) : s.replace(/^[-•·–]\s+|^\*\s+/, '')) });
  });
  return out.filter(x => x.t);
};
/** The answers go to their questions by the number, or by the order when the numbers got lost. */
const pair = (qs: Item[], keys: Item[]): string[] => {
  const by = keys.length > 0 && keys.every(k => k.n) && qs.every(q => q.n) && qs.some(q => keys.some(k => k.n === q.n));
  return qs.map((q, i) => (by ? keys.find(k => k.n === q.n) : keys[i])?.t || '');
};
/** An answer, and the sentence of the text that stands after it between quotation marks. */
const proofIn = (s: string, text: string): { a: string; e: string } => {
  // The answer can have quotation marks too, so every pair is tried, from the end, and the longest one first.
  const q = [...s.matchAll(/["“”]/g)].map(m => m.index!).slice(-12);
  for (let j = q.length - 1; j > 0; j--) for (let i = 0; i < j; i++) { if (!q[i] || q[j] - q[i] < 9) continue; const e = realProof(text, s.slice(q[i] + 1, q[j]).trim()); if (e && count(e) > 2) return { a: soft(s.slice(0, q[i]).replace(/[\s([:–—-]+$/, '')), e }; }
  return { a: soft(s), e: '' };
};

/** Some keys write the sentence of the text on a line of its own. It goes back to the answer before it. */
const withProof = (L: string[], text: string, n: number): string[] => {
  const l = L.filter(x => plainLine(x)); if (l.length <= n) return l; const out: string[] = [];
  for (const x of l) { const s = plainLine(x).replace(/^[-•·–*]\s+/, '').replace(/^\(?(?:proof|evidence|text|from the text|sentence|quote)\s*:\s*/i, ''); if (out.length && /^["“]/.test(s) && !NUM.test(s) && proofIn(`x ${s}`, text).e) out[out.length - 1] += ` ${s}`; else out.push(x); }
  return out;
};

/** The first lines of a text file say where the reading belongs. They are no part of the text. */
export interface Labels { unit?: string; about?: string; kind?: TextKind; /** The grammar of the week. */ gp?: string }
export const labelsOf = (raw: string): Labels & { rest: string } => {
  const out: Labels = {}, L = raw.replace(/\r\n?/g, '\n').split('\n'); let seen = false;
  for (let i = 0; i < Math.min(L.length, 40); i++) {
    const s = plainLine(L[i]), m = s.match(/^(UNIT|KIND|ABOUT|GRAMMAR)\s*[:：]\s*(.*)$/); if (!m || (m[1] === 'GRAMMAR' && !seen)) { if (seen && count(s) > 14) break; continue; }
    seen = true; L[i] = ''; if (m[1] === 'UNIT') out.unit ??= unitLine(m[2]); else if (m[1] === 'GRAMMAR') out.gp ??= soft(m[2]).slice(0, 120); else if (m[1] === 'ABOUT') out.about ??= aboutLine(m[2]) || undefined; else out.kind ??= /long|wednesday/i.test(m[2]) ? 'long' : /unit|monday|short/i.test(m[2]) ? 'unit' : undefined;
  }
  return { ...out, rest: seen ? L.join('\n') : raw };
};

/** Finds the title, the text, the questions, the answers and the facts in the whole answer. Null when there is no text in it. */
export const readAnswer = (raw: string): Answer | null => {
  // The whole chat was copied: the lesson begins after your request.
  const at = raw.lastIndexOf(END); if (at >= 0) raw = raw.slice(at + END.length);
  // The signs of a code block are no part of the lesson.
  const { rest, ...labels } = labelsOf(raw.replace(/^[ \t>]*(?:```|~~~)[^\n]*$/gm, '')); raw = rest;
  const L = raw.replace(/\r\n?/g, '\n').split('\n'), head: string[] = [], none = (): Record<Sec | 'pre' | 'head', string[]> => ({ pre: [], head: [], match: [], mc: [], lr: [], wd: [], tf: [], sa: [], gram: [], talk: [] }), part = none(), key = none(), facts: string[] = [], left: string[] = [];
  let now: Sec | 'pre' | 'head' | '' = '', ask = 0, inKey = false, inFacts = false, begun = false;
  for (const x of L) {
    let h = plainLine(x) ? nameOf(x) : null; if (h && (now === 'match' || now === 'wd' || now === 'head') && !inKey && !inFacts && (/^(?:discussion|grammar|vocabulary|answers)$/i.test(plainLine(x).replace(NUM, '').replace(/^[-•·*]\s+/, '')) || (NUM.test(plainLine(x)) && /\sheading$/.test(plainLine(x))) || (!!h.rest && !/^(?:the )?answer ?key/i.test(plainLine(x))))) h = null;   // a word of the text, and no title
    // The question can stand before the text, where the learners need it. It is one line.
    if (h?.k === 'pre' && !begun) { if (h.rest) part.pre.push(h.rest); ask = h.rest ? 0 : 1; continue; }
    if (ask && !h) { if (plainLine(x)) { part.pre.push(x); ask = 0; } continue; }
    if (h) {
      begun = true; if (h.k === 'key') { inKey = true; inFacts = false; now = ''; continue; } if (h.k === 'facts') { inFacts = true; continue; }
      if (inFacts && !inKey) inFacts = false; if (!inFacts) { if (!inKey && part[h.k].length > 1) inKey = true; now = h.k; if (h.rest) (inKey ? key : part)[now].push(h.rest); continue; }
    }
    if (!begun) head.push(x); else if (inFacts) facts.push(x); else if (now) (inKey ? key : part)[now].push(x);
  }

  // ── title and text
  interface Line { s: string; big: boolean }
  const H = head.map((x): Line => ({ s: soft(plainLine(noSource(x)).replace(/^\*(.+)\*$/, '$1')), big: /^\s*(?:#{1,6}\s|\*\*[^*]+\*\*\s*$)/.test(x) })).filter(({ s }) => s && !/^[-–—_=*]{3,}$/.test(s) && !/^\(?(?:about |word count:? ?|total:? ?)?\d{2,4} words\)?\.?$|^\(?(?:word count|words|level|length)\s*:.{0,30}$/i.test(s) && !/^(?:the )?(?:text|topic|title|reading(?: text)?|level:? ?[abc][12])\s*:?$/i.test(s));
  while (H.length > 1 && (/:$/.test(H[0].s) || /^(?:here(?:['’]s| is| are)|sure\b|certainly|of course|great\b|okay|absolutely|i(?:['’]ve| have| wrote| chose| searched| checked|['’]ll) )/i.test(H[0].s))) H.shift();
  const long = H.findIndex(x => count(x.s) > 14); if (long < 0) return null;
  // The title is the heading before the text, or else the first short line. A short first paragraph belongs to the text.
  const before = H.slice(0, long), titled = (x: Line) => x.s.length < 90 && !/[.:]$/.test(x.s); let at1 = -1; before.forEach((x, i) => { if (x.big && titled(x)) at1 = i; }); if (at1 < 0) at1 = before.findIndex(titled);
  const title = at1 < 0 ? '' : before[at1].s.replace(/^(?:title|text)\s*:\s*/i, '').replace(/^["“](.*)["”]$/, '$1'), text = unnumber(unwrap(H.slice(at1 < 0 ? long : at1 + 1).map(x => x.s).join('\n\n')));
  const qs: Answer['qs'] = [], add = (k: List, q: RQ, given = true) => { qs.push({ k, q, given }); };

  // ── match the words
  {
    const cells = (l: string[]) => l.flatMap(x => plainLine(x).split(/\s*\|\s*|\t+/)).map(soft).filter(s => s && !/^[-:]+$/.test(s) && !/^(?:words?|meanings?|letters?)$/i.test(s)), C = cells(part.match).flatMap(s => { const m = s.match(/^(.{2,40}?)\s+((?:\(?[a-j][.)])\s+.{4,})$/); return m && !LET.test(s) ? [m[1], m[2]] : [s]; });
    let means = C.filter(s => LET.test(s)).map(s => soft(s.replace(LET, ''))), words = C.filter(s => !LET.test(s) && count(s) < 5 && !/[.:]$/.test(s)).map(s => soft(s.replace(NUM, '').replace(/^[-•·*]\s+/, '')));
    if (!means.length) { const l = C.map(s => soft(s.replace(NUM, ''))).filter(s => !/^(?:match|write|choose)\b.*[.:]$/i.test(s)), n = l.length / 2; if (Number.isInteger(n)) { words = l.slice(0, n); means = l.slice(n); } }
    const K = cells(key.match), ans: number[] = [], many = [...K.join(' , ').matchAll(/(?:^|[\s,;|(])(\d{1,2})\s*[.):=–—→-]*\s*(?:[\p{L}' -]{2,30}?\s*[–—=→:-]+\s*)?\(?([a-j])(?=\s*(?:$|[,;|.)]|\d))/giu)];
    if (many.length >= words.length) many.forEach(m => { ans[Number(m[1]) - 1] = 'abcdefghij'.indexOf(m[2].toLowerCase()); });
    else K.forEach(s => { const m = s.match(/^\(?([a-j])[.)]?$/i) || s.match(LET) || s.match(/[–—=→:-]\s*\(?([a-j])(?:[.)]|\s*$)/i) || s.match(/\s\(?([a-j])\)?$/i); if (m) ans.push('abcdefghij'.indexOf(m[1].toLowerCase())); });
    // A key that writes the meaning again, without its letter.
    const same = (x: string) => ` ${x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `, KL = K.map(same);
    words.forEach((w, i) => { if (means[ans[i]]) return; const m = means.findIndex(t => KL.some((l, n) => l.includes(same(t)) && (l.startsWith(same(w)) || l.includes(` ${i + 1}${same(w)}`) || (KL[n - 1] || '').endsWith(same(w))))); if (m >= 0) ans[i] = m; });
    words.forEach((w, i) => { const t = means[ans[i]]; if (t) add('match', { t: t.replace(/([^.])\.$/, '$1'), s: w }); });
    if (words.length && !qs.length) left.push(...C);
  }
  // ── true or false
  {
    const q = items(part.tf, left).map(x => ({ ...x, t: x.t.replace(/\s*[([]?\b(?:T\s*\/\s*F(?:\s*\/\s*NG)?|true\s*\/\s*false(?:\s*\/\s*not given)?)[)\]]?\s*$/i, '').replace(/[\s_]+$/, '') })), KT = withProof(key.tf, text, q.length), K = items(KT).filter(x => /^(?:t|f|ng|true|false|not given)\b/i.test(x.t)), flat = K.length < q.length ? [...KT.map(plainLine).join(' , ').matchAll(/(\d{1,2})\s*[.):=–—-]*\s*(not given|true|false|ng|t|f)\b/gi)].map(m => ({ n: Number(m[1]), t: m[2] })) : [], v = pair(q, flat.length >= q.length ? flat : K);
    q.forEach((x, i) => { const m = v[i].match(/^(not given|true|false|ng|t|f)\b/i), a = !m ? -1 : /^t/i.test(m[1]) ? 0 : /^f/i.test(m[1]) ? 1 : 2, e = m && a < 2 ? proofIn(`${v[i]} `, text).e : ''; add('tf', { t: x.t, a: Math.max(0, a), e }, a >= 0); });
  }
  // ── multiple choice. The numbers and the letters can be lost.
  {
    const OPT = /^(?:[-•·–]\s+|\*\s+)?\(?([a-e])\s*[.)]\s+/i, inline = (s: string): string[] => { const at: number[] = []; let from = 0; for (const c of 'abcde') { const m = s.slice(from).match(new RegExp(`(?:^|\\s)\\(?${c}[.)]\\s`, 'i')); if (!m) break; at.push(from + m.index!); from += m.index! + m[0].length; } return at.length < 3 ? [s] : [s.slice(0, at[0]), ...at.map((x, i) => s.slice(x, at[i + 1]))].map(soft).filter(Boolean); };
    const l = part.mc.map(plainLine).filter(s => s && !/^[-–—_=]{3,}$/.test(s)).flatMap(inline), Q: { n: number; t: string; o: string[] }[] = [];
    if (l.some(s => OPT.test(s))) for (const s of l) {
      const q = Q[Q.length - 1], m = s.match(NUM); if (OPT.test(s)) { if (q) q.o.push(soft(s.replace(OPT, ''))); }
      else if (q && !q.o.length && !m) q.t += ` ${s}`; else Q.push({ n: m ? Number(m[1]) : 0, t: soft(m ? s.slice(m[0].length) : s), o: [] });
    } else {
      const w = l.length % 5 === 1 && /[.:]$/.test(l[0]) ? l.slice(1) : l, five = w.length % 5 === 0; let run = 0;   // a question, and four choices without letters
      for (const s of w) { const m = s.match(NUM), q = Q[Q.length - 1], open = m ? true : five ? run % 5 === 0 : /\?$/.test(s) && (!q || q.o.length > 2); run++; if (open) Q.push({ n: m ? Number(m[1]) : 0, t: soft(m ? s.slice(m[0].length) : s), o: [] }); else q?.o.push(s.replace(/^[-•·–*]\s+/, '')); }
    }
    const q = Q.filter(x => x.o.length > 1 && x.t); left.push(...Q.filter(x => !q.includes(x)).map(x => x.t));
    const KM = withProof(key.mc, text, q.length), flat = [...KM.map(plainLine).join(' , ').matchAll(/(?:^|[\s,;|(])(\d{1,2})\s*[.):=–—→-]*\s*\(?([a-e])(?=\s*(?:$|[,;|.)]|\d))/gi)].map(m => ({ n: Number(m[1]), t: m[2] })), K = items(KM).filter(x => /^\(?[a-e]\)?(?=$|[\s.,;:)–—-])/i.test(x.t) || q.some(y => y.o.some(o => x.t.toLowerCase().startsWith(o.toLowerCase()))) ), v = pair(q, K.length >= q.length ? K : flat);
    let deck: number[] = [];   // A, B, C and D come about the same number of times
    q.forEach((x, i) => {
      const said = v[i], m = said.match(/^\(?([a-e])\)?(?=$|[\s.,;:)–—-])/i), words = x.o.findIndex(o => said.toLowerCase().replace(/^\(?[a-e][.):]\s*/i, '').startsWith(o.toLowerCase().replace(/[.\s]+$/, ''))), a = words >= 0 ? words : m ? 'abcde'.indexOf(m[1].toLowerCase()) : -1, ok = a >= 0 && a < x.o.length;
      // The AI likes to put the right choice in the same place. So the choices get another order, unless they speak of each other.
      let mix = x.o.map((_, n) => n); if (!x.o.some(o => /\b(?:above|below|both|neither)\b|\b[a-d] and [a-d]\b/i.test(o))) {
        mix = shuffle(mix); if (ok) { if (!deck.some(n => n < x.o.length)) deck = shuffle(x.o.map((_, n) => n)); const to = deck.splice(deck.findIndex(n => n < x.o.length), 1)[0], from = mix.indexOf(a); [mix[to], mix[from]] = [mix[from], mix[to]]; } }
      add('mc', { t: x.t, o: mix.map(n => x.o[n]), a: ok ? mix.indexOf(a) : 0, e: ok ? proofIn(`${said} `, text).e : '' }, ok);
    });
  }
  // ── long answers, with what a good answer contains
  {
    const q = items(part.lr, left), l = key.lr.map(plainLine).filter(s => s && !/^[-–—_=]{3,}$/.test(s)), K: Item[] = [], has = l.some(s => NUM.test(s)), step = !has && q.length && l.length % q.length === 0 ? l.length / q.length : 1;
    l.forEach((s, i) => { const m = s.match(NUM), t = soft(m ? s.slice(m[0].length) : s.replace(/^[-•·–*]\s+/, '')); if (!K.length || (has ? m : i % step === 0 && K.length < q.length)) K.push({ n: m ? Number(m[1]) : 0, t }); else K[K.length - 1].t += ` ${t}`; });
    const v = pair(q, K); q.forEach((x, i) => add('lr', { t: x.t, s: v[i] }));
  }
  // ── vocabulary: "word (noun): meaning"
  {
    const POS = 'plural noun|noun phrase|noun|phrasal verb|verb phrase|verb|adjective|adverb|adj|adv|n|v|preposition|conjunction|pronoun|phrase|expression|idiom', FULL: Record<string, string> = { adj: 'adjective', adv: 'adverb', n: 'noun', v: 'verb' }, name = (s: string) => { const p = s.toLowerCase().replace(/[().]/g, '').trim(); return p ? `(${FULL[p] || p}) ` : ''; };
    const rows = part.wd.map(x => soft(x.replace(/\t/g, ' | '))).map(plainLine).map(x => x.replace(/(^|[\s(|])\*(?=\S)([^*]+?)\*(?=[\s).,:|]|$)/g, '$1$2')).filter(s => s && !/^[|\s:–—_=-]+$/.test(s)), V: { n: number; w: string; t: string }[] = [];
    for (const x of rows) {
      const m0 = x.replace(/^\|\s*/, '').match(NUM), n = m0 ? Number(m0[1]) : 0, s = soft(x.replace(/^\||\|$/g, '').trim().replace(NUM, '').replace(/^[-•·–*]\s+/, '')).replace(/\s*\((?:paragraph|par\.?) \d+\)\s*\.?$/i, ''), c = s.split(/\s*\|\s*/).filter(Boolean).filter((y, i) => i || !/^\d+$/.test(y));
      if (c.length > 1) { if (/^(?:word|vocabulary)s?$/i.test(c[0])) continue; const pos = c.length > 2 ? c[1] : (c[0].match(/\(([^)]*)\)/)?.[1] || ''); V.push({ n, w: soft(c[0].replace(/\([^)]*\)/, '')), t: name(new RegExp(`^\\(?(?:${POS})\\.?\\)?$`, 'i').test(pos.trim()) ? pos : '') + c[c.length - 1] }); continue; }
      const only = s.match(new RegExp(`^\\((${POS})\\.?\\)\\s*[:–—-]?\\s*(.{4,})$`, 'i')); if (only) { V.push({ n, w: '', t: name(only[1]) + only[2] }); continue; }   // the word is in the key
      const m = s.match(new RegExp(`^([^:()=–—]{2,40}?)\\s*(?:[(\\[]\\s*([^)\\]]{1,25})[)\\]]|,\\s*(${POS})\\.?)?\\s*(?::|=|–|—|\\s-\\s|(?<=[)\\]])\\s)\\s*(.{3,})$`, 'i')); if (!m) { left.push(s); continue; }
      const p2 = m[4].match(new RegExp(`^\\(?(${POS})\\.?\\)?\\s*(?:[,:;–—]|\\s-\\s|(?<=\\))\\s)\\s*(.{3,})$`, 'i')), pos = new RegExp(`^(?:${POS})\\.?$`, 'i').test((m[2] || m[3] || '').trim()) ? (m[2] || m[3]).trim() : ''; V.push({ n, w: soft(m[1]), t: name(pos || p2?.[1] || '') + (pos || !p2 ? m[4] : p2[2]) });
    }
    const K = items(key.wd), lost = V.filter(x => !x.w), kv = pair(lost.map(x => ({ n: x.n, t: x.t })), K); lost.forEach((x, i) => { x.w = soft(kv[i].replace(/\s*[(:–—].*$/, '')); });
    V.forEach(x => { const w = quotes(x.w); add('wd', { t: x.t.replace(/([^.])\.$/, '$1'), s: w }, !!w); });
  }
  // ── short answers
  {
    const q = items(part.sa, left), v = pair(q, items(withProof(key.sa, text, q.length)));
    q.forEach((x, i) => { const { a, e } = proofIn(v[i], text), s = quotes(a).replace(/\s*\((?:paragraph|par\.?) \d+\)\s*\.?$/i, '').replace(/([^.])\.$/, '$1'); add('sa', { t: x.t, s, e }, !!s); });
  }
  // ── grammar: *stars* or [brackets] around the words, and where each sentence comes from
  let task = '';
  {
    const mark = (s: string) => s.replace(/\\([*_[\]])/g, '$1').replace(/\*{1,3}([^*\n]+?)\*{1,3}/g, '[$1]').replace(/(^|[\s"“])_([^_\n]+?)_(?=[\s.,;:!?"”]|$)/g, '$1[$2]').replace(/\[\[+/g, '[').replace(/\]\]+/g, ']');
    const lines = part.gram.map(x => soft(x.replace(/^\s*(?:>\s*)*(?:#{1,6}\s+)?/, ''))).filter(s => { const m = plainLine(s).replace(/^\*|\*$/g, '').match(/^(?:the )?task\s*:\s*(.+)$/i); if (m) task ||= soft(m[1].replace(/[*[\]]/g, '')); return s && !m && !/^[-–—_=*]{3,}$/.test(s); }).map(s => mark(s.replace(/^\*\s+/, '').replace(/^\*\*(\(?\d{1,2}[.):]*)\*\*/, '$1')));
    const q = items(lines, left).map(x => ({ ...x, t: soft(x.t.replace(/\s*[([]*\b(?:from the )?(text|new)(?: sentence)?\b[)\]]*\s*$/i, '')) })).filter(x => count(x.t) > 2), v = pair(q, items(key.gram.filter(x => key.gram.filter(y => plainLine(y)).length <= q.length || !/^\(.*\)$|:$/.test(plainLine(x)))));
    // The key sometimes gives the whole sentence again before the answer.
    q.forEach((x, i) => { const s = soft(bare(mark(v[i])).replace(/^(?:answer|key)\s*:\s*/i, '')); add('gram', { t: x.t, s: s && find(s, bare(x.t)) ? soft(s.slice(find(s, bare(x.t))!.b).replace(/^[\s.!?"”:→–—-]+/, '')) : s }); });
  }
  // ── the question before the text, and the headings. They stand in the order of the paragraphs, or with letters and a key.
  const pre = part.pre.map(plainLine).filter(s => s && !/^[-–—_=]{3,}$/.test(s)).map(s => s.replace(NUM, '').replace(/^[-•·–*]\s+/, '')).join(' ').slice(0, 300);
  let heads: string[] = [], extra = '';
  {
    const P = paras(text).length, EX = /^(?:[-•·–*]\s+)?\(?extra(?: heading)?\)?\s*[:：–—-]\s*/i, H1 = part.head.map(plainLine).filter(s => s && !/^[-–—_=]{3,}$/.test(s) && !(count(s) > 3 && /^(?:match|choose|write|there is)\b.*[.:]$/i.test(s))), tidy = (s: string) => quotes(soft(s.replace(EX, '').replace(/^[-•·–*]\s+/, '').replace(/^paragraph\s+\d+\s*[:：.)–—-]\s*/i, '').replace(NUM, '').replace(LET, '').replace(/\s*\((?:extra|paragraph \d+)\)$/i, ''))).replace(/([^.])\.$/, '$1');
    const by = [...key.head.map(plainLine).join(' ; ').matchAll(/(?:paragraph\s*)?(\d{1,2})\s*[.):=–—→-]*\s*\(?([a-j])\)?(?=\s*(?:$|[;,.)|:–—-]|\d))/gi)], letters = H1.length > P && H1.every(s => LET.test(s)) && by.length >= P;
    if (letters) { const at = (c: string) => H1.findIndex(s => s.match(LET)![1].toLowerCase() === c.toLowerCase()), use = Array.from({ length: P }, (_, i) => at(by.find(m => +m[1] === i + 1)?.[2] || '?')); if (use.every(i => i >= 0) && new Set(use).size === P) { heads = use.map(i => tidy(H1[i])); extra = tidy(H1.find((_, i) => !use.includes(i)) || ''); } }
    else { const e = H1.findIndex(s => EX.test(s) || /\(extra\)$/i.test(s)), l = H1.filter((_, i) => i !== e).map(tidy).filter(Boolean); extra = e >= 0 ? tidy(H1[e]) : ''; heads = l.length === P + 1 && e < 0 ? l.slice(0, P) : l; if (l.length === P + 1 && e < 0) extra = l[P]; }
    if (heads.length !== P || P < 3) { if (H1.length) left.push(...H1); heads = []; extra = ''; }
  }
  items(part.talk, left).forEach(x => add('talk', { t: x.t }));

  // ── facts, each with its page
  const F: Fact[] = [], notes: string[] = [];
  const lines = facts.filter(x => soft(x)), linked = lines.filter(x => /https?:/.test(x)).length, bareLines = linked > 1 && linked <= lines.length * .6 && !lines.some(x => /[|\t]/.test(x));
  for (const x of facts) {
    const s = soft(x.replace(/\*\*|__/g, '').replace(/^\s*(?:>\s*)*(?:#{1,6}\s+)?/, '').replace(/\t/g, ' | ')); if (!s || /^[\s|:–—_-]+$/.test(s)) continue; const links = [...s.matchAll(LINK)], first = links[0];
    const cut = (t: string) => soft(t.replace(LINK, ' ').replace(/\s+([.,;:])/g, '$1')).replace(/(?:[\s:;,–—|(-]|\bsources?\b:?)+$/i, '').replace(/^\(\s*/, ''), cells = s.replace(/^\||\|$/g, '').split(/\s*\|\s*/).map(c => soft(c)).filter(Boolean);
    if (!F.length && cells.length > 1 && !first && /\b(?:page|source|link|where)/i.test(cells.slice(1).join(' '))) continue;   // the names of the columns
    const u = first ? (first[2] || first[3]).replace(/[.,;:]+$/, '') : '', l = !first ? '' : soft(first[1] || '') || u.replace(/^https?:\/\/(?:www\.)?/, '').split('/')[0], t = cut((cells[0] || '').replace(NUM, '').replace(/^[-•·*]\s+/, '')), n = cells.slice(1).map(cut).filter(Boolean).join('. ');
    // A line that is only about the page of the fact before it.
    if (t && u && cells.length < 2 && F.length && !F[F.length - 1].u && !NUM.test(cells[0]) && !/^[-•·*]\s/.test(cells[0]) && F.length > 0 && bareLines) { const f = F[F.length - 1]; f.n = t; f.u = u; f.l = l; continue; }
    if (!t) { if (F.length && u && !F[F.length - 1].u) { F[F.length - 1].u = u; F[F.length - 1].l = l; } continue; }
    if (!first && cells.length < 2 && !NUM.test(cells[0]) && !/^[-•·*]\s/.test(cells[0]) && (t.length > 140 || /^(?:(?:a|one|two|three|some) )?notes?\b|^please\b|^i (?:did|could|used|have|was)\b/i.test(t))) { notes.push(t); continue; }
    F.push({ t, n, u, l });
  }
  return { ...labels, title: title.slice(0, 80), text, qs, task, pre, heads, extra, facts: F.slice(0, 40), notes: notes.join(' ').slice(0, 900), left: left.filter(s => count(s) > 1) };
};
/** On paper: gaps when the grammar is one or two words and there is nothing to answer. */
export const gapsFit = (qs: RQ[]): boolean => qs.length > 0 && !qs.some(q => q.s?.trim()) && qs.every(q => { const g = grammarOf(q.t); return g.length > 0 && g.every(w => count(w) < 4); });
