// guidedLesson.ts
// A grammar lesson: guided discovery, then practice. A vocabulary lesson: activities, then speaking, and a word list.
// Your own Claude or Gemini writes it.
// Here: the request for grammar, the code that reads the whole answer, and the checks before class.
// The request for vocabulary is in vocabLesson.ts.

// ── The lesson ──────────────────────────────────────────────────────────────
/** Every block is a list of lines. In a line: [answer] is a gap, {right | wrong} is a choice (the right one is always first,
 *  the page mixes them), *word* is bold, ~word~ is bold in the second color, _word_ is italic. */
export const BLOCKS = ['say', 'story', 'list', 'table', 'time', 'q', 'abc', 'rule', 'help', 'match', 'sort', 'words', 'write', 'note'] as const;
export type BlockKind = typeof BLOCKS[number];
export interface Block { k: BlockKind; l: string[] }
export interface Part { name: string; b: Block[] }
export interface GuidedDoc { kind: 'guided' | 'vocab'; v: 1; level: string; gp: string; /** Decides the order of the choices, so the paper and the TV are the same. */ seed: number; /** The other AI has checked it, and nothing was changed after that. */ chk?: boolean; /** Where it stands in the list: 2.1 is Unit 2, Lesson 1. Without a lesson it is only 2. */ unit?: string; /** The language that it teaches, in a few words. Only for your list: it is not on the paper and not in the class view. */ about?: string; d: Part[]; p: Part[]; /** Only in a vocabulary lesson: speaking, and the word list. */ s: Part[]; l: Part[] }
export type Which = 'd' | 'p' | 's' | 'l';
export const SHEETS: Which[] = ['d', 'p', 's', 'l'];
export const WHICH: Record<Which, { name: string; part: string; mins: [number, number] }> = { d: { name: 'Guided discovery', part: 'Part', mins: [15, 4] }, p: { name: 'Practice', part: 'Activity', mins: [20, 5] }, s: { name: 'Speaking', part: 'Part', mins: [10, 5] }, l: { name: 'Word list', part: 'List', mins: [5, 3] } };
/** What a sheet is called in this lesson. */
export const sheetName = (kind: GuidedDoc['kind'], w: Which): string => kind === 'vocab' && w === 'p' ? 'Activities' : WHICH[w].name;
export const emptyGuided = (): GuidedDoc => ({ kind: 'guided', v: 1, level: 'B1', gp: '', seed: 1 + Math.floor(Math.random() * 1e6), d: [], p: [], s: [], l: [] });
/** The longest text under a title in the list. */
export const ABOUT_MAX = 80;
const text = (v: unknown, max: number): string => typeof v === 'string' ? v.slice(0, max) : '';
const partsOf = (v: any): Part[] => (Array.isArray(v) ? v : []).slice(0, 30).map((p: any) => ({ name: text(p?.name, 90), b: (Array.isArray(p?.b) ? p.b : []).filter((b: any) => BLOCKS.includes(b?.k)).slice(0, 60).map((b: any) => ({ k: b.k, l: (Array.isArray(b.l) ? b.l : []).filter((x: unknown) => typeof x === 'string').slice(0, 80).map((x: string) => x.slice(0, 2000)) })) }));
export const readGuided = (x: any): GuidedDoc => ({ ...emptyGuided(), level: text(x?.level, 4) || 'B1', gp: text(x?.gp, 160), ...(Number.isFinite(x?.seed) ? { seed: x.seed } : {}), ...(x?.chk === true ? { chk: true } : {}), ...(unitOf(x?.unit)[0] ? { unit: String(x.unit) } : {}), ...(text(x?.about, ABOUT_MAX).trim() ? { about: text(x.about, ABOUT_MAX) } : {}), d: partsOf(x?.d), p: partsOf(x?.p), s: partsOf(x?.s), l: partsOf(x?.l) });
/** [unit, lesson], and 0 when there is none. */
export const unitOf = (s: unknown): [number, number] => { const m = /^(\d{1,2})(?:\.(\d{1,2}))?$/.exec(String(s ?? '')); return m && +m[1] ? [+m[1], +(m[2] ?? 0)] : [0, 0]; };
/** 2.2 is "Unit 2, week 2" for a reading. A unit of one week is only "Unit 2". */
export const placeName = (s: unknown): string => { const [u, w] = unitOf(s); return u ? `Unit ${u}${w > 1 ? `, week ${w}` : ''}` : ''; };
/** The same from a text file: "2, lesson 1" is 2.1. */
export const unitLine = (s: string): string | undefined => { const u = s.match(/(\d{1,2})(?:\D+(\d{1,2}))?/); return u && +u[1] ? `${+u[1]}${u[2] ? `.${+u[2]}` : ''}` : undefined; };
/** A few words about the lesson, from a text file. A long line is cut after a word. */
export const aboutLine = (s: string): string => { const t = one(bare(s.replace(/^["“](.*)["”]$/, '$1'))); return t.length > ABOUT_MAX ? `${t.slice(0, ABOUT_MAX - 1).replace(/[\s,;:]+\S*$/, '')}…` : t; };
export const emptyVocab = (): GuidedDoc => ({ ...emptyGuided(), kind: 'vocab' });
export const readVocab = (x: any): GuidedDoc => ({ ...readGuided(x), kind: 'vocab' });

// ── A line, in pieces ───────────────────────────────────────────────────────
export type Piece = { t: 'x' | 'b' | 's' | 'i'; s: string } | { t: 'gap'; s: string } | { t: 'pick'; o: string[] };
const RX = /\[([^[\]]+)\]|\{([^{}]+)\}|\*([^*\s](?:[^*]*[^*\s])?)\*|~([^~\s](?:[^~]*[^~\s])?)~|(?<![\p{L}\p{N}_])_([^_\s](?:[^_]*[^_\s])?)_(?![\p{L}\p{N}_])/gu;
/** An answer without the signs for bold and italic. */
const bare = (s: string): string => s.replace(/[*~]/g, '').replace(/(?<![\p{L}\p{N}_])_([^_]+)_(?![\p{L}\p{N}_])/gu, '$1').trim();
export const options = (s: string): string[] => s.split('|').map(o => bare(o.replace(/^\s*[✓✔=]\s*|\s*[✓✔]\s*$/g, ''))).filter(Boolean).map((o, _, all) => all.some(x => /[^.]\.$/.test(x)) && !/\b[ap]\.m\.$/.test(o) ? o.replace(/\.$/, '') : o);
export const pieces = (line: string): Piece[] => {
  const out: Piece[] = []; let at = 0;
  for (const m of line.matchAll(RX)) {
    if (m.index! > at) out.push({ t: 'x', s: line.slice(at, m.index) }); at = m.index! + m[0].length;
    if (m[1] !== undefined) { const g = bare(m[1]); out.push(g ? { t: 'gap', s: g } : { t: 'x', s: m[0] }); } else if (m[2] !== undefined) { const o = options(m[2]); out.push(o.length ? { t: 'pick', o } : { t: 'x', s: m[0] }); }
    else {
      const t = m[3] !== undefined ? 'b' : m[4] !== undefined ? 's' : 'i', s = m[3] ?? m[4] ?? m[5];
      // *[had] left*: a gap or a choice inside bold words is still a gap.
      if (/[[{]/.test(s)) out.push(...pieces(s).map((p): Piece => p.t === 'x' ? { t, s: p.s } : p)); else out.push({ t, s });
    }
  }
  if (at < line.length) out.push({ t: 'x', s: line.slice(at) }); return out;
};
export const cellsOf = (line: string): string[] => { const out = ['']; let deep = 0; for (const c of line) { if (c === '{') deep++; if (c === '}') deep = Math.max(0, deep - 1); if (c === '|' && !deep) out.push(''); else out[out.length - 1] += c; } return out.map(s => s.trim()); };
export const pairOf = (line: string): [string, string] => { const i = line.indexOf('='); return i < 0 ? [line.trim(), ''] : [line.slice(0, i).trim(), line.slice(i + 1).trim()]; };
/** A group and its words: Verbs = go, come. */
export const groupOf = (line: string): [string, string[]] => { const [h, r] = pairOf(line); return [h, r.split(/\s*[,;|]\s*/).map(bare).filter(Boolean)]; };
/** A word, its meaning, and an example. */
export const wordOf = (line: string): [string, string, string] => { const [w, m = '', ...e] = line.split(/\s*[=|]\s*/).map(s => s.trim()); return [w, m, e.join(' = ')]; };
export const plainOf = (line: string): string => pieces(line).map(p => p.t === 'pick' ? p.o[0] : p.s).join('');

// ── The same order everywhere ───────────────────────────────────────────────
const rand = (seed: number) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const mix = <T,>(a: T[], seed: number): T[] => { const b = [...a], r = rand(seed); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
/** An answer of a part. o = the choices in the order that everybody sees, a = the right one. */
export type Ans = { gap: string } | { o: string[]; a: number };
export interface Ready { name: string; b: { k: BlockKind; /** Each line with its pieces. A table has cells. */ l: Cell[][]; /** The endings a, b, c of a matching activity, or the mixed words that go into groups. */ ends?: string[] }[]; ans: Ans[] }
export type Cell = (Exclude<Piece, { t: 'gap' | 'pick' }> | { t: 'a'; n: number })[];
/** A sentence, and then the questions about it on a new line. The sign for it is //. Without the sign, the page finds the place itself. */
const broken = (l: string): string => {
  if (/\s\/\/\s/.test(l)) return l.replace(/\s+\/\/\s+/g, '\n'); if ((l.match(/\{/g) || []).length < 2) return l;
  const q = l.search(/\?\s*\{/); if (q < 0) return l;
  const at = [...l.slice(0, q).matchAll(/[.!]["”’]?\s+(?=["“‘]?[\p{Lu}\d])/gu)].filter(m => !/(?:\b(?:Mr|Mrs|Ms|Dr|St|No|vs)|\b[ap]\.m|\bU\.S)$/.test(l.slice(0, m.index))).pop();
  return at ? `${l.slice(0, at.index! + at[0].trimEnd().length)}\n${l.slice(at.index! + at[0].length)}` : l;
};
/** The words in a Help box, one by one, also when they stand in one line. */
const helps = (l: string[], words = false): string[] => l.flatMap(x => { if (words && !/[[{(]/.test(x)) { const w = x.split(/\s*,\s*|\s+\/\s+/).map(s => s.trim()).filter(Boolean); if (w.length > 1 && w.every(s => s.split(/\s+/).length < 6)) return w; } const a = x.split(/\s+[·•|]\s+|\s*;\s*/).map(s => s.trim()).filter(Boolean); if (a.length > 1) return a; const c = x.split(/\s*,\s+/); return c.length > 1 && c.every(s => /\s[-–—]\s/.test(s)) ? c : [x]; });
/** In the practice, the words in the Help box are not in the order of the questions. */
const helpOrder = (l: string[], part: Part, seed: number): string[] => {
  if (l.length < 2) return l; const qs = part.b.filter(b => b.k === 'q').flatMap(b => b.l).map(x => ` ${low(pieces(x).map(p => p.t === 'pick' ? p.o.join(' ') : p.s).join(' '))} `);
  // Where is each word needed? Not found: its own place.
  const need = l.map((x, i) => { const f = plainOf(x).split(/\s+[-–—=:]\s+|\s*\/\s*/).map(low).filter(Boolean), at = qs.findIndex(q => f.some(w => q.includes(` ${w} `))); return at < 0 ? i + .5 : at; }), rank = need.map((n, i) => need.filter((m, j) => m < n || m === n && j < i).length), ids = l.map((_, i) => i);
  let best = ids, low1 = Infinity; for (let t = 0; t < 60 && low1 > 0; t++) { const o = mix(ids, seed + t * 7919), bad = o.reduce((n, x, i) => n + (rank[x] === i ? 2 : 0) + (i && rank[x] === rank[o[i - 1]] + 1 ? 1 : 0), 0); if (bad < low1) { low1 = bad; best = o; } }
  return best.map(i => l[i]);
};
/** A part, with a number for each answer and with everything mixed. */
export const ready = (d: GuidedDoc, w: Which, i: number): Ready => {
  const P = d[w][i], ans: Ans[] = [], seed = d.seed * 31 + i * 101 + (w === 'p' ? 5003 : w === 'l' ? 9001 : w === 's' ? 7001 : 0);
  // Half of the right answers stand first, and half second: nobody can guess from the place.
  const two = P.b.reduce((n, b) => n + b.l.reduce((m, l) => m + pieces(l).filter(p => p.t === 'pick' && p.o.length === 2).length, 0), 0), place = mix(Array.from({ length: two }, (_, n) => n % 2), seed); let nth = 0;
  // a, b, c: each letter is right about as often as the others.
  const three = P.b.reduce((n, b) => n + (b.k === 'abc' ? b.l.length : 0), 0), letter = mix(Array.from({ length: three }, (_, n) => (n + seed) % 3), seed + 77); let abc = -1, on = false;
  const cell = (s: string): Cell => pieces(s).map((p, at, all) => {
    if (p.t === 'gap') { ans.push({ gap: /^[-–—]$/.test(p.s) ? 'correct' : p.s }); return { t: 'a', n: ans.length - 1 }; }
    if (p.t === 'pick') { const o = on && p.o.length > 2 ? mix(p.o.slice(1), seed + ans.length * 17) : p.o.length === 2 ? (place[nth++] ? [p.o[1], p.o[0]] : p.o) : mix(p.o, seed + ans.length * 17); if (on && p.o.length > 2) o.splice(Math.min(letter[abc] ?? 0, o.length), 0, p.o[0]); ans.push({ o, a: o.indexOf(p.o[0]) }); return { t: 'a', n: ans.length - 1 }; }
    // Two questions about one sentence: some room between them.
    return p.t === 'x' && at && all[at - 1].t === 'pick' && p.s.includes('?') && /[?.!]\s*$/.test(String((all[at - 2] as { s?: string } | undefined)?.s ?? '')) ? { t: p.t, s: p.s.replace(/^ (?=\p{Lu})/u, '\u2003') } : p;
  });
  const b = P.b.map((b, bi) => {
    if (b.k === 'help') { const l = helps(b.l, d.kind === 'vocab'); return { k: b.k, l: (w === 'p' ? helpOrder(l, P, seed + bi) : l).map(x => [cell(x)]) }; }
    const answer = (s: string): Cell => [{ t: 'a', n: (ans.push({ gap: s }), ans.length - 1) }];
    if (b.k === 'abc') { on = true; const l = b.l.map(l => { abc++; return [cell(l)]; }); on = false; return { k: b.k, l }; }
    if (b.k === 'words') return { k: b.k, l: b.l.map(l => { const [x, m, e] = wordOf(l); return [cell(x), answer(plainOf(m)), cell(e)]; }) };
    if (b.k === 'sort') {
      const g = b.l.map(groupOf), all = g.flatMap(x => x[1]), of = (x: string) => g.findIndex(y => y[1].includes(x)), near = (o: string[]) => o.reduce((n, x, i) => n + (i && of(x) === of(o[i - 1]) ? 1 : 0), 0);
      // The words of one group do not stand together.
      let ends = mix(all, seed + bi); for (let t = 1; t < 40; t++) { const o = mix(all, seed + bi + t * 997); if (near(o) < near(ends)) ends = o; }
      return { k: b.k, l: g.map(([h, x]) => [cell(h), ...x.map(answer)]), ends };
    }
    if (b.k !== 'match') return { k: b.k, l: b.l.map(l => b.k === 'table' ? cellsOf(l).map(cell) : [cell(b.k === 'q' ? broken(l) : l.replace(/\s*\/\/\s*/g, ' '))]) };
    const pairs = b.l.map(pairOf), ids = pairs.map((_, n) => n); let order = mix(ids, seed + bi); for (let t = 1; t < 30 && ids.length > 1 && (ids.length > 3 ? order.some((x, n) => x === n) : order.every((x, n) => x === n)); t++) order = mix(ids, seed + bi + t * 997);
    return { k: b.k, l: pairs.map(([q], n) => [[...cell(q), { t: 'x', s: ' ' }, { t: 'a', n: (ans.push({ gap: 'abcdefghijklmnopqrstuvwxyz'[order.indexOf(n)] ?? '?' }), ans.length - 1) }] as Cell]), ends: order.map(n => plainOf(pairs[n][1])) };
  });
  return { name: P.name, b, ans };
};

// ── The pictures of time ────────────────────────────────────────────────────
export type Time = 'once' | 'unknown' | 'until' | 'now' | 'during' | 'habit' | 'before' | 'future' | 'used';
const TIMES: [Time, string, RegExp][] = [
  ['before', 'before another past action', /before (?:another|a) past|past perfect|earlier past/i], ['during', 'in progress, then a short action', /in progress,? (?:then|when|and)|interrupt|past continuous/i], ['unknown', 'some time before now', /some ?time|unknown|life|experience/i], ['until', 'from the past until now', /until now|up to now|from .*(?:to|until) now|since|for and/i],
  ['now', 'in progress now', /progress|right now|at the moment|around now/i], ['used', 'a past habit', /past habit|used to|not now/i], ['habit', 'a habit', /habit|every day|routine|always/i], ['future', 'in the future', /future|later|after now/i], ['once', 'a finished time', /finish|once|past/i],
];
export const TIME_NAMES = TIMES.map(t => t[1]);
export const timeOf = (s: string): Time | null => TIMES.find(t => t[1] === s.trim().toLowerCase())?.[0] ?? TIMES.find(t => t[2].test(s))?.[0] ?? null;
const SAYS: Record<Time, string> = Object.fromEntries(TIMES.map(t => [t[0], t[1]])) as Record<Time, string>;
/** The name under the drawings. A lesson from before says "Picture 1" in its questions, and then the drawing has that name too. */
export const timeWord = (p: { b: { l: string[] }[] }): string => p.b.some(b => b.l.some(l => /\bpicture \d/i.test(l))) ? 'Picture' : 'Timeline';
/** A black and white timeline. The same one for the TV and the paper. */
export const timeSvg = (s: string): string => {
  const k = timeOf(s) ?? 'once', now = k === 'future' ? 120 : k === 'habit' || k === 'now' ? 170 : 224, ink = 'stroke="#111" fill="none" stroke-linecap="round"', x = (a: number, r = 10) => `<path d="M${a - r} ${31 - r}l${2 * r} ${2 * r}M${a + r} ${31 - r}l${-2 * r} ${2 * r}" stroke-width="4.500" ${ink}/>`, wave = (a: number, b: number) => { let p = `M${a} 31`; for (let i = a; i < b; i += 14) p += `q3.500 -11 7 0t7 0`; return `<path d="${p}" stroke-width="3.500" ${ink}/>`; }, no = (a: number, t: string) => `<text x="${a}" y="11" text-anchor="middle" font-size="14" font-weight="700" fill="#111">${t}</text>`;
  const inside: Record<Time, string> = {
    once: x(143, 11), unknown: `<rect x="8" y="16" width="216" height="30" rx="15" fill="#fff" stroke="#111" stroke-width="2" stroke-dasharray="5 5"/>${[44, 88, 132, 176].map(a => `<text x="${a}" y="38" text-anchor="middle" font-size="19" font-weight="700" fill="#111">?</text>`).join('')}`,
    until: `<circle cx="82" cy="31" r="7" fill="#111"/><path d="M82 31H222" stroke-width="8" stroke="#111"/>`, now: wave(116, 224), during: `${wave(52, 192)}<rect x="111" y="14" width="26" height="34" fill="#fff"/>${x(124, 11)}`, habit: [50, 90, 130, 210, 250].map(a => x(a, 7)).join(''), used: [40, 74, 108, 142].map(a => x(a, 7)).join(''), before: x(88, 9) + x(158, 9) + no(88, '1') + no(158, '2'), future: x(208, 11),
  };
  return `<svg viewBox="0 0 320 74" role="img" aria-label="${SAYS[k]}"><path d="M${k === 'unknown' ? 224 : 8} 31H308M301 25l8 6-8 6" stroke-width="2.500" stroke="#111" fill="none"/>${inside[k]}<path d="M${now} 14v34" stroke="#111" stroke-width="3.500"/><text x="${now}" y="67" text-anchor="middle" font-size="16" font-weight="600" fill="#111">now</text><text x="8" y="67" font-size="15" fill="#111">past</text><text x="312" y="67" text-anchor="end" font-size="15" fill="#111">future</text></svg>`;
};

// ── The request ─────────────────────────────────────────────────────────────
export interface Ask { gp: string; level: string; day: 'first' | 'second'; about: string; from: string; hard: string }
export const POINTS: [string, string[]][] = [
  ['Tenses', ['Present simple or present continuous', 'Past simple or past continuous', 'Present perfect or past simple', 'Present perfect with for and since (how long)', 'Present perfect simple or continuous', 'Past perfect', 'Future: will, going to, present continuous', 'Used to']],
  ['Passive', ['Passive: present and past', 'Passive: present perfect and future']], ['Conditionals', ['Zero and first conditional', 'Second conditional', 'Third conditional']],
  ['Verbs', ['Modal verbs: must, have to, should', 'Modal verbs: may, might, could', 'Verb + -ing or to + verb', 'Reported speech']], ['Other', ['Relative clauses: who, which, that, where', 'Comparatives and superlatives', 'Adjectives with very, extremely, absolutely', 'Articles: a, an, the', 'Indirect questions']],
];
export const ABOUT = ['Choose real situations', 'Work and job interviews', 'Life in a big city', 'Travel', 'Home and neighbors', 'Study and learning', 'Friends and free time'];
export const one = (s: string) => s.replace(/\s+/g, ' ').trim(), END = 'Now write the lesson.';
/** The same form for grammar and for vocabulary. Only some signs, and the example, are different. */
export const formatOf = (x: { keys: string; time: string; help: string; extra: string; bold: string; example: string }): string => `THE FORMAT
Write the whole lesson in ONE code block, as plain text, exactly in this form. My website reads it. Each block begins with one of these words in capital letters and a colon:
${x.keys}

SAY: one short instruction.
STORY: a very short text, or a conversation with one line for each person ("Ana: ...").
LIST: example sentences, one on each line.
TABLE: rows with | between the cells. The first row has the headings.
${x.time}QUESTIONS: one on each line, without numbers. Every question has its answer inside it. When there are two questions about one sentence, keep them in the same line, with // after the sentence: Sam lost his phone. // Did he have it before? {Yes | No} Does he have it now? {No | Yes}
RULE: a rule that the students complete. It always has a gap or a choice.
${x.help}
MATCH: pairs, one on each line: beginning = its ending. My website mixes the endings.
${x.extra}WRITE: beginnings of sentences that students finish about themselves. No answers.
NOTE: a short note.

The answers stand inside the lines:
[answer] is a gap. The answer is between the brackets: I [saw] (see) him yesterday. When two answers are right, write both: [has not / hasn't].
{right | wrong} is a choice. ALWAYS write the right one first. My website mixes them. Inside a choice, write is/are without spaces.
${x.bold}
_words_ are a word that you talk about.

A short example of the format (not of your topic):
${x.example}`;
const FORMAT = formatOf({
  keys: 'TITLE:, SHEET:, PART:, SAY:, STORY:, LIST:, TABLE:, TIME:, QUESTIONS:, RULE:, HELP:, MATCH:, WRITE:, NOTE:', extra: '', help: 'HELP: words that help, for example verb forms.',
  time: `TIME: pictures of time that my website draws, one on each line. Use only these names: ${TIME_NAMES.join('; ')}. They appear as Timeline 1, Timeline 2 and so on, so a question can ask about them. Use them only when a timeline really helps.\n`,
  bold: '*words* are bold. When the lesson compares two forms, use *words* for the first form and ~words~ for the second form.',
  example: `TITLE: The Third Conditional
SHEET: Guided discovery
PART: What does it mean?
SAY: Read Sam's story.
STORY: Yesterday, Sam woke up late. He missed the bus.
SAY: Now read this sentence. Then answer the questions.
LIST: *If Sam had woken up early, he would have caught the bus.*
SAY: Circle the correct answer.
QUESTIONS:
Did Sam wake up early? {No | Yes}
Is the sentence about the past or the future? {the past | the future}
SAY: Circle the correct word to complete the rule.
RULE: We use the third conditional to imagine a different {past | future}.
PART: The "if" part
SAY: Read the sentences. Look at the words in *bold*.
LIST:
If I *had studied*, ...
If we *had left* early, ...
SAY: Write one word.
QUESTIONS: Which word comes before _studied_ and _left_? [had]
SAY: Write the same word to complete the rule.
RULE: If + person + [had] + third form
SHEET: Practice
PART: Match
SAY: Read the beginnings. Find the correct ending. Write the letter on the line.
MATCH:
If Tom had studied, = he would have passed the test.
If it hadn't rained, = the children would have played outside.
PART: Complete the sentences
SAY: Write the verbs in parentheses in the correct form.
SAY: Example: If she *had called* (call) me, I would have answered.
HELP: see - saw - seen
QUESTIONS:
If I [had seen] (see) you, I [would have said] (say) hello.
PART: Speaking
SAY: Ask your partner these questions. Write short notes, not full sentences.
TABLE:
Ask your partner | My partner's answer
Where would you have gone last summer with more time? |` });

const GOOD = `HOW A GOOD LESSON LOOKS
- The students are adults from many countries who live in the United States. Their grammar is weak, so every step is small and clear. The language is simple, but never childish.
- American English. Real sentences that people really say, in real situations. No strange sentences that exist only to show the grammar.
- Simple words for grammar: first form, second form, third form, the "if" part. No difficult terms.
- Before you write a sentence, say it aloud. Would an American really say it like this? Use the small words that people use with this grammar (already, just, yet, ever, for, since...) where they are natural.
- Every sentence is new. Do not use the same sentence twice in the lesson.
- Only one idea in each part. Teach what is most useful and leave out rare uses. Do not write a rule that is only half true.

THE INSTRUCTIONS
- Students never have to guess what to do. Directly before every QUESTIONS, RULE, MATCH, WRITE, and before every TABLE with gaps, there is a SAY that says exactly what to do and where to write: Circle the correct answer. Write one word in each sentence: _do_ or _does_. Write each time word in the correct column. Circle the correct words to complete the rule.
- Each one is one short, simple sentence. Never only "Complete" or "Look at the box".
- In the Practice, an activity where students write words or sentences has an example, in one more SAY after the instruction: Example: She *lives* (live) in Brooklyn.
- A question about a sentence says which one: Look at B. Is she at the bank this week?

THE QUESTIONS ABOUT MEANING
- The story shows the meaning clearly, so that a student who does not know the rule can find it.
- They are short questions about facts in the story: Did he...? Is she there now? Do we know when?
- They never use the grammar that they check, and never its name. For example, do not ask "Has she worked there?" to check the present perfect.
- A student can find each answer in the sentence or the story. There is only one possible answer. No vague questions such as "Is it important?" or "How does he feel?".

THE ANSWERS
- When a gap needs a verb, write the verb after it in parentheses: He [has gone] (go) home.
- When you finish, do the whole worksheet yourself as a student, line by line, before you give it to me. If a second answer is also correct in American English, change the sentence or add a clear time word, so that only one answer is right.
- Check the spelling and all the irregular verbs.
- In MATCH, try every beginning with every ending. Only one combination may be possible.
- Mix the answers: not always yes, not always the first form.
- In the practice, students also need to choose between this grammar and the form that they confuse with it.`;

export const guidedAsk = (a: Ask): string => `Write a grammar lesson for my English class: two worksheets, first Guided discovery, then Practice.

GRAMMAR POINT: ${one(a.gp)}
LEVEL: ${a.level}
${a.day === 'second' ? 'THIS IS THE SECOND LESSON. Yesterday the students learned the main meaning and the form. Today they discover the next useful details (common time words, questions and negatives, typical mistakes, a form that is easy to confuse with it), and they do more activities, with more speaking.\n' : ''}SITUATION: ${a.about === ABOUT[0] ? 'choose one real situation that adults in New York know well, and use it in the first part.' : `${a.about.toLowerCase()}.`} Nothing about money problems, health, religion, politics or immigration.
${one(a.from) ? `MY SENTENCES: my students read a text this morning. Begin the first part with these sentences from it, word for word: ${one(a.from)}\n` : ''}${one(a.hard) ? `DIFFICULT FOR MY STUDENTS: ${one(a.hard)}\n` : ''}
HOW I TEACH IT
I give students the Guided discovery worksheet. They work alone, find the rules themselves, compare with a partner, and then we correct it together on the TV. After that we do the same with the Practice worksheet.

GUIDED DISCOVERY: 5 or 6 parts
1. What does it mean? A very short story or conversation, one or two sentences from it, 4 or 5 questions about meaning, and a rule to complete.
2. to 4. The form, in small steps: examples with the important words in bold, 1 to 3 questions, a rule to complete. Also the negative and the question.
5. How do we say it? The short forms and their sound in American English, in a small table. Use IPA between / /.
6. Check: 5 sentences with a choice.

PRACTICE: 6 or 7 activities, from easy to free. Students need a lot of practice: 6 to 8 sentences in each activity with gaps.
Match. Then a short activity about meaning (a sentence, and two questions about what is true). Then one or two activities with gaps, first with one small word and then with the whole verb. Then "Correct or not?": 6 sentences, each like this: I have seen him yesterday. {No | Yes} [I saw him yesterday.] For a correct sentence, write [-]: We met in 2020. {Yes | No} [-] Then "About you" with WRITE. Last, a speaking activity in pairs with a TABLE for notes, where students need this grammar to talk about their real life.

Each worksheet must fit on one sheet of paper, printed on both sides: no more than 6 lines in a block, short sentences, and no more than 3 verbs in a HELP box in the Guided discovery.

${GOOD}

${FORMAT}

${END}`;

const LOOK = `- a rule that is wrong or only half true
- a question about meaning that is vague, that has two possible answers, or that uses the grammar that it checks`;
/** The other AI reads the finished lesson again. */
export const guidedCheck = (d: GuidedDoc, title: string, v: { what: string; topic: string; look: string; format: string } = { what: 'grammar lesson', topic: 'Grammar point', look: LOOK, format: FORMAT }): string => `Another teacher wrote this ${v.what} for my English class. Level: ${d.level}. American English.${one(d.gp) ? ` ${v.topic}: ${one(d.gp)}.` : ''} Check it carefully. My students will use it tomorrow.

Do every exercise yourself first, as a student. Then look for:
- a wrong answer, or a line where a second answer is also correct in American English
${v.look}
- an unnatural sentence, a spelling mistake, British English
- an instruction that is not clear, or a question, a table or a rule with no instruction above it
Change only what is really wrong. Keep everything else word for word.

${v.format}

After the lesson, still in the code block, write CHANGES: and one short line for each thing that you changed and why. If everything is right, write CHANGES: none.

THE LESSON
${toText(d, title)}

Now write the whole corrected lesson.`;

// ── From a lesson to text, and back ─────────────────────────────────────────
const KEYS: Record<BlockKind, string> = { say: 'SAY', story: 'STORY', list: 'LIST', table: 'TABLE', time: 'TIME', q: 'QUESTIONS', abc: 'CHOOSE', rule: 'RULE', help: 'HELP', match: 'MATCH', sort: 'SORT', words: 'WORDS', write: 'WRITE', note: 'NOTE' };
export function toText(d: GuidedDoc, title: string): string {
  const KEY = { ...KEYS, ...(d.kind === 'vocab' ? { help: 'BOX' } : {}) };
  return [`TITLE: ${title}`, ...SHEETS.flatMap(w => d[w].length ? [`SHEET: ${sheetName(d.kind, w)}`, ...d[w].flatMap(p => [`PART: ${p.name}`, ...p.b.flatMap(b => b.l.length === 1 ? [`${KEY[b.k]}: ${b.l[0]}`] : [`${KEY[b.k]}:`, ...b.l])])] : [])].join('\n');
}
export interface Got { title: string; unit?: string; about?: string; d: Part[]; p: Part[]; s: Part[]; l: Part[]; changes: string[] | null }
const WORDS: [string, RegExp][] = [['title', /^title$/i], ['unit', /^unit$/i], ['about', /^about$/i], ['sheet', /^(?:work)?sheet(?: \d)?$/i], ['part', /^(?:part|activity)(?: \d{1,2})?$/i], ['say', /^(?:say|instructions?)$/i], ['story', /^story$/i], ['list', /^(?:list|sentences|examples?)$/i], ['table', /^table$/i], ['time', /^(?:time|timelines?|pictures?)$/i], ['q', /^questions?$/i], ['abc', /^(?:choose|multiple choice)$/i], ['rule', /^rules?$/i], ['help', /^(?:help|(?:word )?box|help box)$/i], ['match', /^match$/i], ['sort', /^(?:sort|groups?)$/i], ['words', /^(?:words|word list)$/i], ['write', /^write$/i], ['note', /^notes?$/i], ['changes', /^changes?(?: made)?$/i]];
const NONE = /^(?:none|nothing|no changes?|no mistakes?)\b/i;
const NUM = /^(?:\(?\d{1,2}[.)]|[-•·–])\s+/;
/** Reads the whole answer. Works with and without the code block, and when the chat added numbers or stars. Null when there is no lesson. */
export const readGuidedAnswer = (raw: string): Got | null => {
  // The whole chat was copied: the lesson begins after your request.
  for (const e of [END, 'Now write the whole corrected lesson.']) { const at = raw.lastIndexOf(e); if (at >= 0) raw = raw.slice(at + e.length); }
  const out: Got = { title: '', d: [], p: [], s: [], l: [], changes: null }; let w: Which = 'd', part: Part | null = null, block: Block | null = null, inChanges = false, stop = false, gap = false, loose = 0, tail = 0, after: Block | null = null;
  for (const x of raw.replace(/\r\n?/g, '\n').replace(/[\u200b\ufeff]/g, '').replace(/\u00a0/g, ' ').split('\n')) {
    if (/^\s*(?:```|~~~)/.test(x)) { if (part && !inChanges) stop = true; else if (inChanges) break; continue; }
    const s = x.replace(/^\s*(?:>\s*)*(?:#{1,6}\s+)?/, '').replace(/\\([*_[\]#~{}|().-])/g, '$1').trim(); if (!s) { gap = true; continue; } const empty = gap; gap = false; if (/^[-–—_=*]{3,}$/.test(s)) continue;
    // A key word in capital letters, sometimes with ** around it.
    const m = s.match(/^\**\s*([A-Za-z][A-Za-z ]{2,14}?(?: \d{1,2})?)\s*\**\s*[:：]\s*(.*)$/), key = m && (m[1] === m[1].toUpperCase() || /^\**(?:Part|Activity|Sheet|Title|Changes?) ?\d*\**\s*:/.test(s)) ? WORDS.find(z => z[1].test(m[1].trim()))?.[0] : undefined, k = (key === 'unit' || key === 'about') && part ? undefined : key, rest = !m ? '' : (s.startsWith('**') ? m[2].replace(/^\*\*\s*/, '') : m[2]).trim().replace(/\*\*(.+?)\*\*/g, '*$1*');
    if (k === 'changes') { if (!part) continue; out.changes = []; if (NONE.test(rest)) break; inChanges = true; if (rest) out.changes.push(rest); block = null; continue; }
    if (inChanges) { if (!k) { const c = s.replace(NUM, ''); if (NONE.test(c)) break; out.changes!.push(c); continue; } inChanges = false; }
    if (stop && !k) continue; stop = false;   // words of the AI after the lesson
    if (k === 'title') { out.title = rest.replace(/^["“](.*)["”]$/, '$1').replace(/\*/g, '').slice(0, 80); continue; }
    if (k === 'unit') { const u = unitLine(rest); if (u) out.unit = u; continue; }
    if (k === 'about') { const t = aboutLine(rest); if (t) out.about = t; continue; }
    if (k === 'sheet') { w = /word ?list|^words\b/i.test(rest) ? 'l' : /^\W*(?:\d\W*)?(?:speak|talk|discuss|conversation|partner|interview)/i.test(rest) ? 's' : /practi[cs]e|activit/i.test(rest) || !/discovery/i.test(rest) && /^\W*2\b|sheet 2/i.test(`${rest || m![1]}`) ? 'p' : 'd'; part = null; block = null; continue; }
    if (k === 'part') { part = { name: rest.replace(/^(?:(?:part|activity)\s*\d{1,2}\s*[.:)–-]?|\d{1,2}\s*[.:)–-])\s+/i, '').replace(/\*/g, '').replace(/(?<![\p{L}\p{N}_])_([^_]+)_(?![\p{L}\p{N}_])/gu, '$1').slice(0, 90), b: [] }; out[w].push(part); block = null; continue; }
    if (k) { if (!part) { part = { name: '', b: [] }; out[w].push(part); } block = { k: k as BlockKind, l: rest ? [rest] : [] }; part.b.push(block); if (tail) loose++; tail = 0; continue; }
    if (!block) continue; const line = (block.k === 'story' ? s : block.k === 'table' ? s.replace(/^[-•·–]\s+/, '') : s.replace(NUM, '')).replace(/\*\*(.+?)\*\*/g, '*$1*'); if (block.k === 'table' && /^[|\s:-]+$/.test(line) && line.includes('-')) continue;
    // Lines after an empty line, at the very end: perhaps the AI only says something to you there.
    if (empty && block.l.length && !tail && !/[|[{=]/.test(line)) { tail = block.l.length; after = block; } block.l.push(line);
  }
  if (tail && after && !loose) after.l.length = tail;
  for (const v of SHEETS) out[v] = out[v].map(p => ({ ...p, b: p.b.map(b => ({ ...b, l: headed(b.k, b.l.map(l => clean(b.k, l)).filter(Boolean).slice(0, 30)) })).filter(b => b.l.length) })).filter(p => p.b.length).slice(0, 20);
  // Speaking questions have no answers: they are a list.
  for (const p of out.s) for (const b of p.b) if ((b.k === 'q' || b.k === 'abc') && !b.l.some(l => pieces(l).some(x => x.t === 'gap' || x.t === 'pick'))) b.k = 'list';
  // A list with meanings is the word list, wherever it stands. Words without meanings are a box of words.
  for (const v of ['d', 'p', 's'] as const) for (const p of out[v]) { for (const b of p.b) if (b.k === 'words') { if (b.l.filter(l => wordOf(l)[1]).length * 2 > b.l.length) out.l.push({ name: '', b: [{ ...b }] }); b.l = b.l.some(l => wordOf(l)[1]) ? [] : b.l; b.k = 'help'; } p.b = p.b.filter(b => b.l.length); }
  for (const v of ['d', 'p', 's'] as const) out[v] = out[v].filter(p => p.b.length); for (const p of out.l) if (!p.name) p.name = 'Words and meanings';
  return out.d.length || out.p.length || out.s.length ? out : null;
};
/** The first heading is empty and got lost on the way: the headings go back over their columns. */
const headed = (k: BlockKind, l: string[]): string[] => { if (k !== 'table' || l.length < 2) return l; const n = l.map(x => cellsOf(x).length), max = Math.max(...n.slice(1)); return n[0] === max - 1 && n.slice(1).every(x => x === max) && !l.slice(1).every(x => !cellsOf(x)[max - 1]) ? [`| ${l[0]}`, ...l.slice(1)] : l; };
const clean = (k: BlockKind, s: string): string => { s = s.replace(/[ \u2003]{2,}/g, ' ').slice(0, 2000); if (k === 'table') return s.replace(/\t+/g, ' | ').replace(/^\|\s*(.*\S)\s*\|$/, '$1').trim(); if (k === 'match') return s.replace(/\s*(?:=>|→|⇒)\s*/, ' = '); if (k === 'sort') return /=/.test(s) ? s : s.replace(/\s*[:：]\s*/, ' = '); if (k === 'words') { s = s.replace(/^\|\s*|\s*\|$/g, '').replace(/\s*(?:\||=>|→|⇒)\s*/g, ' = '); const [a, ...z] = s.split(' = '), m = a.match(/^(.{1,60}?)\s*(?:\s[-–—]\s|[:：])\s*(.+)$/); return m && z.length < 2 ? [m[1], ...(z.length ? [m[2]] : m[2].split(/\s+[-–—]\s+/)), ...z].join(' = ') : s; } return s; };

// ── The checks before class ─────────────────────────────────────────────────
export interface Doubt { w: Which; p: number; b: number; l: number; t: string }
const low = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, '').replace(/\s+/g, ' ').trim();
const BRITISH = /\b(?:colours?|favourites?|neighbours?|centres?|theatres?|travell(?:ed|ing|er)|organis(?:e|ed|ing)|realis(?:e|ed|ing)|programme|cheque|mum|flatmate|lorry|maths|cinema|petrol|whilst|learnt)\b/i;
/** What a computer can see. The meaning is for you, and for the second AI. */
export const doubtsOf = (d: GuidedDoc): Doubt[] => {
  const out: Doubt[] = [];
  for (const w of SHEETS) d[w].forEach((part, p) => {
    const say = (b: number, l: number, t: string) => out.push({ w, p, b, l, t }), yes: string[] = [];
    part.b.forEach((b, bi) => {
      b.l.forEach((l, li) => {
        const ps = pieces(l), a = ps.filter(x => x.t === 'gap' || x.t === 'pick'), rest = ps.map(x => x.t === 'gap' || x.t === 'pick' ? '' : x.s).join('');
        if (/[[\]{}]/.test(rest)) say(bi, li, 'A bracket is missing here');
        for (const x of ps) if (x.t === 'pick') { if (x.o.length < 2) say(bi, li, 'This choice needs two answers'); else if (new Set(x.o.map(low)).size < x.o.length) say(bi, li, 'Two choices are the same'); if (/^(?:yes|no)$/i.test(x.o[0])) yes.push(x.o[0].toLowerCase()); }
        if ((b.k === 'q' || b.k === 'abc') && !a.length) say(bi, li, 'There is no answer in this line');
        if (b.k === 'abc') { const c = l.match(/\b(an?)\s+\{([^{}]+)\}/i), o = c ? options(c[2]).map(x => /^[aeiou]/i.test(x)) : []; if (c && new Set(o).size > 1) say(bi, li, `“${c[1]}” before the gap gives the answer away`); }
        // "She ____ to work." without a verb has many answers.
        if (w === 'p' && b.k === 'q' && !/[=?]\s*\[/.test(l) && !(/[.!]["”’]?\s*\[[^\]]+[.?!]\]\s*$/.test(l)) && !(d.kind === 'vocab' && (/[.!]["”’]?\s*\[[^\]]+\]\s*$/.test(l) || /_[^_]+_/.test(l))) && !a.some(x => x.t === 'pick') && !/\([^)]+\)/.test(rest) && a.some(x => x.t === 'gap' && x.s.split(' / ')[0].split(/\s+/).length > 1) && !part.b.some(y => y.k === 'help' || y.k === 'say' && a.every(x => x.t !== 'gap' || y.l.some(z => low(plainOf(z)).includes(low(x.s.split(' / ')[0])))))) say(bi, li, d.kind === 'vocab' ? 'How do students know this answer? Add a Words box, or a word in ( )' : 'Which verb goes in the gap? Write it after the gap, in ( )');
        if (b.k === 'match') { const [q, e] = pairOf(l); if (!q || !e) say(bi, li, 'The ending is missing. Write: beginning = ending'); }
        if (b.k === 'sort' && (!pairOf(l)[0] || !groupOf(l)[1].length)) say(bi, li, 'Write: name of the group = word, word, word');
        if (b.k === 'words' && !wordOf(l)[1]) say(bi, li, 'The meaning is missing. Write: word = meaning = example');
        if (b.k === 'time' && !timeOf(l)) say(bi, li, 'I cannot draw this timeline');
        const uk = l.match(BRITISH); if (uk) say(bi, li, `“${uk[0]}” is British English`);
      });
      if (b.k === 'rule' && !b.l.some(l => /\[[^\]]+\]|\{[^}]+\}/.test(l))) say(bi, 0, 'Students have nothing to complete in this rule');
      if (b.k === 'sort') { const x = b.l.flatMap(l => [...new Set(groupOf(l)[1].map(low))]), two = x.find((y, i) => x.indexOf(y) !== i); if (b.l.length < 2) say(bi, 0, 'Two groups or more, please'); else if (two) say(bi, 0, `“${two}” is in two groups`); }
      if (b.k === 'match') { const e = b.l.map(l => low(pairOf(l)[1])); if (new Set(e).size < e.length) say(bi, 0, 'Two endings are the same'); }
    });
    if (yes.length > 3 && new Set(yes).size === 1) say(0, 0, `All the answers in this part are “${yes[0]}”`);
  });
  return out;
};
/** A vocabulary lesson begins with the activities. Older requests also gave guided discovery, and some answers forget the names of the sheets. */
export const asVocab = (g: Got): Got => {
  const all = g.p.length ? g.p : g.d, talk = (p: Part) => /^\W*(?:speaking\b|write down two)|partner interview/i.test(p.name) && !p.b.some(b => b.l.some(l => pieces(l).some(x => x.t === 'gap' || x.t === 'pick'))), move = !g.s.length && all.some(p => !talk(p));
  const list = (p: Part): Part => ({ name: /^speaking$/i.test(p.name) ? 'Partner interview' : p.name, b: p.b.map(b => b.k === 'q' || b.k === 'abc' ? { ...b, k: 'list' as const } : b) });
  return { ...g, d: [], p: move ? all.filter(p => !talk(p)) : all, s: move ? all.filter(talk).map(list) : g.s, l: wordParts(g.l) };
};
/** No more than 8 words at the same time on the TV, so the letters are big. On paper they stand together. */
const wordParts = (l: Part[]): Part[] => {
  const all = l.flatMap(p => p.b.flatMap(b => b.k === 'words' ? b.l : [])), rest = l.flatMap(p => p.b.filter(b => b.k !== 'words')), n = Math.ceil(all.length / 8), size = Math.ceil(all.length / n); if (!all.length) return l;
  const out: Part[] = Array.from({ length: n }, (_, i) => ({ name: 'Words and meanings', b: [{ k: 'words' as const, l: all.slice(i * size, (i + 1) * size) }] })); out[n - 1].b.push(...rest); return out.filter(p => p.b.some(b => b.l.length));
};
/** a, b, c are whole sentences, so there is no gap: only the choices. */
export const wholeOf = (c: Cell): boolean => c.some(p => p.t === 'a') && c.every(p => p.t === 'a' || !/[\p{L}\p{N}]/u.test(p.s));
export const sentence = (o: string): string => /^\p{Lu}.*\s\S+\s.*[^.?!”"]$/u.test(o) ? `${o}.` : o;
/** A grammar lesson has two worksheets. If the AI wrote more, it stands at the end of the practice, so nothing is lost. */
export const asGrammar = (g: Got): Got => ({ ...g, p: [...g.p, ...g.s, ...g.l], s: [], l: [] });
/** A number that changes when the answers of a part change. */
export const markOf = (r: Ready): number => { let h = 7; for (const c of JSON.stringify(r.ans)) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0; return h; };
export const countAnswers = (parts: Part[]): number => parts.reduce((n, p) => n + p.b.reduce((m, b) => m + b.l.reduce((k, l) => k + (b.k === 'match' ? 1 : b.k === 'sort' ? groupOf(l)[1].length : 0) + pieces(l).filter(x => x.t === 'gap' || x.t === 'pick').length, 0), 0), 0);
