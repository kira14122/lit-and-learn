// readingText.ts
// The thinking behind the reading lessons: finding the proof of an answer in the text, what the AI
// is asked, and the checks on what it gives back. A question without proof in the text is thrown away.
import { emptyCross, readCross, shuffle, size, squares, withGrid } from './crosswordGrid';
import type { CrossDoc, XItem } from './crosswordGrid';
import { readAsks, unwrap } from './activityText';
import { ABOUT_MAX, unitOf } from './guidedLesson';

export type Part = 'pre' | 'match' | 'gist' | 'head' | 'tf' | 'mc' | 'sa' | 'wd' | 'lr' | 'gram' | 'talk';
/** The parts that are lists of questions. */
export type List = Exclude<Part, 'pre' | 'head'>;
/** A question. o = choices, a = the right one, s = the answer in words, e = the words of the text that prove it.
 *  k = the second check: 'ok', or what the second check answered. ai = your file had no answer, so this one is
 *  from the AI ('-' = nobody has given one). w = the question is about the whole text, so no sentence proves it.
 *  In "match", t = the meaning and s = the word. In "gram", t = a sentence with the grammar in [brackets] and s = the answer to the task. */
export interface RQ { t: string; o?: string[]; a?: number; s?: string; e?: string; k?: string; ai?: string; w?: 1 }
/** Something in the text that you should check. n = what the page says, u = its address, l = its name. */
export interface Fact { t: string; n: string; u: string; l: string; ok?: 1 }
export type WordUse = 'find' | 'cross' | 'both';
/** unit = the short text of Monday, with grammar. long = the long text of Wednesday, with a crossword. */
export type TextKind = 'unit' | 'long';
/** What a reading is. An older one does not say it, so its parts decide: grammar sentences or a crossword. Undefined = only you know it. */
export const textKind = (rk: unknown, gram: boolean, cross: boolean): TextKind | undefined => rk === 'unit' || rk === 'long' ? rk : gram === cross ? undefined : gram ? 'unit' : 'long';
export const kindOfDoc = (d: ReadDoc): TextKind | undefined => textKind(d.rk, d.on.gram && d.qs.gram.some(q => q.t.trim()), d.on.wd && d.wu !== 'find' && crossWords(d).length > 2);
export interface ReadDoc {
  kind: 'reading'; v: 1; level: string; src: string; text: string; on: Record<Part, boolean>;
  pre: string; keys: { w: string; m: string }[];
  /** One heading for each paragraph, one extra, and the order on paper. hk = the second check of each. */
  heads: string[]; extra: string; order: number[]; hk: string[];
  qs: Record<List, RQ[]>; more: Record<List, RQ[]>;
  /** The grammar of the week, the task for its sentences, and on paper: gaps, or a line for the answer. gl = your grammar lesson. */
  gp: string; task: string; gap: boolean; gl: string; /** The words of the text: to find, in a crossword, or both. */ wu: WordUse; /** The squares of the crossword. Its words and definitions are the words of the lesson. */ grid: CrossDoc | null; /** Before, the crossword was a page of its own. */ cw: string; facts: Fact[]; notes: string;
  /** Only for your list: the unit and the week in it (2.2 is Unit 2, week 2), what the text is about, and the kind of text. */ unit?: string; about?: string; rk?: TextKind;
  /** The grammar sentences are only on the TV, after the other parts: they open the grammar lesson. They are not on paper. */ gv?: 1;
}
/** s = the short name, for the TV. max = how many the AI writes. */
export const PARTS: { k: Part; n: string; s: string; ins: string; max: number }[] = [
  { k: 'pre', n: 'Before reading', s: 'Before reading', ins: 'Talk with a partner. Then look at the words.', max: 1 },
  { k: 'match', n: 'Match the words', s: 'Match the words', ins: 'Write the letter of the right meaning in the box.', max: 6 },
  { k: 'gist', n: 'Main idea', s: 'Main idea', ins: 'Read the text quickly. Choose the best answer.', max: 1 },
  { k: 'head', n: 'Headings', s: 'Headings', ins: 'Match a heading to each paragraph. There is one extra heading.', max: 1 },
  { k: 'tf', n: 'True, false or not given', s: 'True or false', ins: 'Write T (true), F (false) or NG (not given).', max: 5 },
  { k: 'mc', n: 'Multiple choice', s: 'Multiple choice', ins: 'Choose the best answer.', max: 3 },
  { k: 'sa', n: 'Short answers', s: 'Short answers', ins: 'Answer in a few words.', max: 2 },
  { k: 'wd', n: 'Words in the text', s: 'Words', ins: 'Find a word in the text that means:', max: 5 },
  { k: 'lr', n: 'Long answers', s: 'Long answers', ins: 'Answer in full sentences. Use information from the text.', max: 2 },
  { k: 'gram', n: 'Grammar sentences', s: 'Grammar', ins: '', max: 5 },
  { k: 'talk', n: 'After reading', s: 'After reading', ins: 'Talk with a partner.', max: 2 },
];
/** The instruction of a part. Without an extra heading, it does not say that there is one. */
export const insOf = (d: ReadDoc, p: { k: Part; ins: string }): string => p.k === 'head' && !d.extra.trim() ? 'Match a heading to each paragraph.' : p.k === 'gram' ? d.gap ? 'Write the missing words.' : taskOf(d) : p.ins;
/** What the learners do with the grammar sentences. */
export const taskOf = (d: ReadDoc): string => d.task.trim().replace(/\b(words?|parts?|phrases?) (?:in|between) (?:the )?(?:square )?brackets\b/gi, 'underlined $1') || (d.gv ? 'Read these sentences from the text.' : /report|indirect/i.test(d.gp) ? 'What did the person say? Write the words.' : 'Look at the underlined words. What do they tell you?');
export const LISTS: List[] = ['match', 'gist', 'tf', 'mc', 'sa', 'wd', 'lr', 'gram', 'talk'];
export const TFN = ['True', 'False', 'Not given'], ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const lists = <T,>(f: (k: List) => T): Record<List, T> => Object.fromEntries(LISTS.map(k => [k, f(k)])) as Record<List, T>;
export const emptyRead = (): ReadDoc => ({ kind: 'reading', v: 1, level: 'B1', src: '', text: '', on: { pre: true, match: false, gist: true, head: false, tf: true, mc: true, sa: true, wd: true, lr: false, gram: false, talk: true }, pre: '', keys: [], heads: [], extra: '', order: [], hk: [], qs: lists(() => []), more: lists(() => []), gp: '', task: '', gap: false, gl: '', wu: 'find', grid: null, cw: '', facts: [], notes: '' });

// ── The text ────────────────────────────────────────────────────────────────
export interface Para { t: string; a: number }
export const paras = (text: string): Para[] => [...text.matchAll(/[^\n]+/g)].filter(m => m[0].trim()).map(m => ({ t: m[0].trimEnd(), a: m.index! }));
/** A copied text can have its own numbers (1. 2. 3.) before the paragraphs. The worksheet numbers them already. */
export const unnumber = (text: string): string => {
  const P = paras(text), at = P.map((p, i) => p.t.match(new RegExp(`^[([]?${i + 1}(?:[.)\\]:]+\\s*|\\s+)(?=["“‘'(]?\\p{L})`, 'u'))?.[0].length || 0); if (P.length < 2 || at.some(n => !n)) return text;
  let out = '', from = 0; P.forEach((p, i) => { out += text.slice(from, p.a); from = p.a + at[i]; }); return out + text.slice(from);
};
/** The sentences of a paragraph, to choose one with a click. */
export const sentences = (p: Para): Para[] => { const out: Para[] = []; for (const m of p.t.matchAll(/.+?(?:(?<!\b(?:Mr|Mrs|Ms|Dr|St|vs|etc|e\.g|i\.e|\p{Lu}))[.!?…]+["”’')]*(?=\s+["“‘(]?[\p{Lu}\p{N}])|$)/gu)) { const lead = m[0].length - m[0].trimStart().length; if (m[0].trim()) out.push({ t: m[0].trim(), a: p.a + m.index! + lead }); } return out; };
export const countWords = (text: string): number => (text.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu) || []).length;
/** Letters and numbers only, with the place of each one in the text. Quotation marks, commas and dashes never decide. */
const plain = (s: string): { t: string; at: number[] } => {
  let t = ' '; const at = [-1];
  for (let i = 0; i < s.length; i++) {
    const c = s[i]; if (/['’‘`´]/.test(c) && /\p{L}/u.test(s[i - 1] || '') && /\p{L}/u.test(s[i + 1] || '')) continue;   // didn't
    const n = c.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase(); if (/^\p{M}$/u.test(c)) continue;
    if (/^[\p{L}\p{N}]+$/u.test(n)) for (const x of n) { t += x; at.push(i); } else if (!t.endsWith(' ')) { t += ' '; at.push(i); }
  }
  if (!t.endsWith(' ')) { t += ' '; at.push(s.length); } return { t, at };
};
let last = { text: '', p: plain('') };
/** Where these words are in the text, and in which paragraph. Null when the text does not have them. */
export const find = (text: string, quote: string): { a: number; b: number; p: number } | null => {
  if (last.text !== text) last = { text, p: plain(text) }; const T = last.p;
  // "… she had never gone … her knees": the longest piece decides.
  const piece = quote.split(/…|\.{3,}|\[[^\]]*\]/).sort((x, y) => y.length - x.length)[0] || '', q = plain(piece).t; if (q.trim().length < 2) return null;
  const i = T.t.indexOf(q); if (i < 0) return null; const a = T.at[i + 1], b = T.at[i + q.length - 2] + 1, L = paras(text), p = L.findIndex((x, n) => a >= x.a && (n === L.length - 1 || a < L[n + 1].a));
  return b > L[p].a + L[p].t.length ? null : { a, b, p: p + 1 };   // not over two paragraphs
};
/** The same word with another ending: turns, turned. Never "can" and "can't", "use" and "useless", or another number. */
const root = (w: string): string => w.length < 5 ? w : w.replace(/(?:ing|ed|es|s|d|e)$/, '').replace(/([^aeiouls])\1$/, '$1');
/** The same word in American and British spelling, or with another ending: canceled, cancelled. */
const twin = (a: string, b: string): boolean => { const f = (w: string) => root(w.replace(/our/g, 'or').replace(/(.)\1/g, '$1').replace(/is(?=e|ing|ation)/g, 'iz').replace(/yz/g, 'ys').replace(/tre$/, 'ter').replace(/ogue$/, 'og').replace(/ence$/, 'ense')).replace(/(?<=.{5})e$/, ''); return f(a) === f(b) && f(a).length > 3; };
/** The proof as it really stands in the text. AIs sometimes copy a sentence with one word in another form. */
export const realProof = (text: string, quote: string): string => {
  const f = find(text, quote); if (f) { if (/…|\.{3}|\[/.test(quote)) return quote; let b = f.b; while (b < text.length && /[.!?”"’')]/.test(text[b])) b++; return text.slice(f.a, b); }   // the words as they stand in the text
  const q = plain(quote).t.trim().split(' '), few = q.length >= 14 ? 2 : 1, hits: string[] = []; if (q.length < 6) return '';
  for (const p of paras(text)) {
    const T = plain(p.t), w: { t: string; a: number; b: number }[] = []; for (const m of T.t.matchAll(/\S+/g)) w.push({ t: m[0], a: T.at[m.index!], b: T.at[m.index! + m[0].length - 1] + 1 });
    for (let i = 0; i + q.length <= w.length; i++) { let bad = 0; for (let j = 0; j < q.length && bad <= few; j++) if (w[i + j].t !== q[j]) bad += root(w[i + j].t) === root(q[j]) && !/\d/.test(q[j]) ? 1 : 9; if (bad <= few) hits.push(p.t.slice(w[i].a, w[i + q.length - 1].b)); }
  }
  return hits.length === 1 ? hits[0] : '';
};
/** A word in the text, also with another ending: boil, boiled. */
export const wordIn = (text: string, w: string): { a: number; b: number; p: number } | null => {
  const f = find(text, w); if (f || !w.trim() || /\s/.test(w.trim())) return f; const x = low(w);
  const L = paras(text); for (let i = 0; i < L.length; i++) for (const m of L[i].t.matchAll(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)) { const y = low(m[0]); if (root(y) === root(x) || twin(y, x) || y === `${x}s` || (x.length > 2 && y === `${x}ed`)) return { a: L[i].a + m.index!, b: L[i].a + m.index! + m[0].length, p: i + 1 }; } return null;
};
/** One word in two forms: demolish, demolished. */
const sameWord = (a: string, b: string): boolean => { const x = low(a), y = low(b); return !!x && !/\s/.test(x) && !/\s/.test(y) && (root(x) === root(y) || twin(x, y) || x === `${y}s` || y === `${x}s`); };
/** A grammar sentence without the brackets, and in pieces. on = this piece is the grammar. */
export const bare = (t: string): string => t.replace(/[[\]]/g, '').replace(/ {2,}/g, ' ').trim();
export const pieces = (t: string): { s: string; on: boolean }[] => t.split(/(\[[^[\]]*\])/).filter(Boolean).map(x => /^\[[^[\]]*\]$/.test(x) ? { s: x.slice(1, -1), on: true } : { s: x.replace(/[[\]]/g, ''), on: false }).filter(x => x.s);
export const grammarOf = (t: string): string[] => pieces(t).filter(x => x.on && x.s.trim()).map(x => x.s.trim());
/** The words of the text that belong to a question: its proof, the word, or the sentence. */
export const spot = (d: ReadDoc, k: List, q: RQ): { a: number; b: number; p: number } | null => k === 'match' || k === 'wd' ? wordIn(d.text, q.s || '') : find(d.text, (k === 'gram' ? bare(q.t) : k === 'tf' && q.a === 2 ? '' : q.e) || '');
/** The number of the paragraph with the proof. 0 when there is none. */
export const where = (d: ReadDoc, k: List, q: RQ): number => spot(d, k, q)?.p || 0;
/** The words and their meanings, in another order. The order only depends on the words, so all pages and the board show the same letters. */
export const matchOf = (d: ReadDoc): { words: { w: string; right: number }[]; means: string[] } => {
  const l = d.qs.match.filter(q => q.t.trim() && q.s?.trim()), h = (s: string) => { let x = 7; for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619) >>> 0; return x; };
  let o = l.map((_, i) => i).sort((a, b) => h(l[a].t) - h(l[b].t) || a - b); for (let t = 0; t < o.length && o.filter((x, i) => x === i).length > 1; t++) o = [...o.slice(1), o[0]];
  return { words: l.map((q, i) => ({ w: q.s!.trim(), right: o.indexOf(i) })), means: o.map(i => l[i].t.trim()) };
};

const SMALL = new Set('a an the to of in on at it its he she they we you i was were is are be been his her their him them because so that this these and or for with from by did do does had has have there about as who which when then'.split(' ')), NUMS = new Set('half quarter one two three four five six seven eight nine ten eleven twelve twenty thirty forty fifty sixty hundred thousand million first second third once twice'.split(' '));
/** Two short answers say the same: "To give a talk" and "He came to give a talk." Other numbers, another order or a "not" make another answer. */
export const agree = (mine: string, said: string): boolean => {
  const A = low(mine).split(' ').filter(Boolean), B = low(said).split(' ').filter(Boolean); if (!A.length || !B.length) return false; if (A.join(' ') === B.join(' ')) return true;
  const NOT = /^(?:not|no|never|none|nobody|nothing|cannot|without|(?:ca|wo|do|did|does|is|are|was|were|has|have|had|could|should|would|must|need)nt)$/, no = (l: string[]) => l.some(w => NOT.test(w)), num = (l: string[]) => [...new Set(l.filter(w => NUMS.has(w) || /^\d+$/.test(w) && !/^[12]\d{3}$/.test(w)))].sort().join(), year = (l: string[]) => l.filter(w => /^[12]\d{3}$/.test(w));
  if (no(A) !== no(B) || num(A) !== num(B) || year(A).some(y => !B.includes(y))) return false;
  const words = (l: string[]) => l.filter(w => !SMALL.has(w) && !NOT.test(w)).map(root), a = words(A), b = words(B); if (!a.length) return false;
  const T = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0)); a.forEach((x, i) => b.forEach((y, j) => { T[i + 1][j + 1] = x === y ? T[i][j] + 1 : Math.max(T[i][j + 1], T[i + 1][j]); })); return T[a.length][b.length] >= a.length * .7;
};

// ── Is a question complete? ─────────────────────────────────────────────────
export const needsProof = (k: List, q: RQ): boolean => !q.w && ((k === 'tf' && q.a !== 2) || k === 'mc' || k === 'sa');
/** What you should look at, in one line. Empty when all is well. */
export const doubt = (d: ReadDoc, k: List, q: RQ): string => {
  if (!q.t.trim() || k === 'talk' || k === 'lr') return '';
  if (k === 'gram') return grammarOf(q.t).length ? '' : 'Show the grammar: put [ ] around the words.';
  if (k === 'match' && !q.s?.trim()) return 'This meaning has no word yet.';
  if (q.ai === '-') return 'This question has no answer yet.';
  if (q.o) { const o = q.o.map(x => x.trim()); if (o.some(x => !x)) return 'One of the choices is empty.'; if (new Set(o.map(x => x.toLowerCase())).size < o.length) return 'Two choices are the same.'; }
  if ((k === 'sa' || k === 'wd') && !q.s?.trim()) return 'This question has no answer yet.';
  if (k === 'wd' && !wordIn(d.text, q.s!)) return 'This word is not in the text.';
  if (q.ai === 'y') return 'Your file gives no answer. This one is from the AI. Read it.';
  if (q.k && q.k !== 'ok') return `The second check says: ${q.k.replace(/[.\s]+$/, '')}. Read it again.`;
  if (needsProof(k, q)) { if (!q.e?.trim()) return 'No proof yet. Choose the sentence in the text.'; if (!find(d.text, q.e)) return 'The proof is not in the text any more. Choose the sentence again.'; }
  return '';
};
export const headDoubt = (d: ReadDoc, i: number): string => !d.heads[i]?.trim() ? 'No heading yet.' : d.hk[i] && d.hk[i] !== 'ok' ? `The second check chose: ${d.hk[i]}. Read it again.` : '';
export const count = (d: ReadDoc, k: Part): number => k === 'pre' ? (d.pre.trim() || d.keys.length ? 1 : 0) : k === 'head' ? (d.heads.some(h => h.trim()) ? 1 : 0) : d.qs[k].filter(q => q.t.trim()).length;
export const doubts = (d: ReadDoc, k: Part): number => k === 'pre' ? 0 : k === 'head' ? (count(d, 'head') ? paras(d.text).filter((_, i) => headDoubt(d, i)).length : 0) : d.qs[k].filter(q => doubt(d, k, q)).length;
/** The headings as they stand on paper, and the letter of each paragraph. */
export const headList = (d: ReadDoc): { list: string[]; right: number[] } => { const all = [...d.heads, d.extra], order = d.order.length === all.length ? d.order : all.map((_, i) => i), use = order.filter(i => all[i]?.trim()); return { list: use.map(i => all[i].trim()), right: d.heads.map((_, i) => use.indexOf(i)) }; };
/** Every question that is printed, with its number. The board and all pages use the same numbers. */
export interface Num { k: Exclude<Part, 'pre'>; n: number; q: RQ; i: number }
export const numbered = (d: ReadDoc): Num[] => {
  let n = 0; const out: Num[] = [];
  // Only on the TV: the grammar comes last, with its own numbers, so the numbers on paper have no hole.
  const order = d.gv ? [...PARTS.filter(p => p.k !== 'gram'), ...PARTS.filter(p => p.k === 'gram')] : PARTS;
  for (const { k } of order) { if (d.gv && k === 'gram') n = 0; if (!d.on[k] || k === 'pre' || k === 'match' || (k === 'wd' && d.wu === 'cross')) continue; if (k === 'head') { if (count(d, 'head')) paras(d.text).forEach((_, i) => out.push({ k, n: ++n, i, q: { t: `Paragraph ${i + 1}` } })); } else d.qs[k].forEach((q, i) => { if (q.t.trim()) out.push({ k, n: ++n, i, q }); }); }
  return out;
};
// ── The crossword of the lesson ─────────────────────────────────────────────
/** The words that can stand in a crossword, each one once. */
export const crossWords = (d: ReadDoc): XItem[] => { const seen = new Set<string>(); return d.qs.wd.filter(q => { const k = squares(q.s || ''); if (k.length < 3 || !q.t.trim() || seen.has(k)) return false; seen.add(k); return true; }).slice(0, 30).map(q => ({ w: q.s!.trim().toLowerCase(), c: q.t.trim() })); };
const sameWords = (a: XItem[], b: XItem[]) => a.length === b.length && a.every((x, i) => squares(x.w) === squares(b[i].w));
const wantsCross = (d: ReadDoc) => d.on.wd && d.wu !== 'find';
/** The crossword as it stands now, with the definitions of the lesson. Null when there is none, or when the words changed. */
export const crossOf = (d: ReadDoc): CrossDoc | null => { if (!wantsCross(d) || !d.grid?.lay.length) return null; const items = crossWords(d); return sameWords(items, d.grid.items) ? { ...d.grid, level: d.level, items } : null; };
export const needsGrid = (d: ReadDoc): boolean => wantsCross(d) && crossWords(d).length > 2 && !crossOf(d);
/** The squares for these words. An older crossword of the same words keeps its form. Of a few grids it takes the one with every word that is the least tall: good for the TV and for the paper. */
export const newGrid = (d: ReadDoc, old?: CrossDoc, ms = 300): CrossDoc => {
  const items = crossWords(d); if (old?.lay.length && sameWords(items, old.items)) return { ...old, items, ent: {} };
  let best: CrossDoc | null = null, cost = Infinity; const end = performance.now() + ms;
  do { const g = withGrid({ ...emptyCross(d.level), items }), [h, w] = size(items, g.lay), c = (items.length - g.lay.length) * 1000 + Math.max(h, w * .8) + Math.min(h, w) / 100; if (c < cost) { cost = c; best = g; } } while (performance.now() < end);
  return best!;
};
const sized = (a: string[], n: number) => Array.from({ length: n }, (_, i) => a[i] || '');
const mixed = (n: number): number[] => { const base = Array.from({ length: n }, (_, i) => i); let o = shuffle(base); for (let t = 0; t < 20 && n > 2 && o.some((x, i) => x === i && i < n - 1) && o.filter((x, i) => x === i).length > 1; t++) o = shuffle(base); return o; };
/** You change the text: the headings follow the number of paragraphs, and the answers must be checked again. */
export const setText = (d: ReadDoc, text: string): ReadDoc => { if (text === d.text) return d; const n = paras(text).length, any = d.heads.some(h => h.trim()); return { ...d, text, ...(any && d.heads.length !== n ? { heads: sized(d.heads, n), order: mixed(n + 1) } : {}), ...(plain(text).t === plain(d.text).t ? {} : { hk: any ? sized([], n) : [], qs: lists(k => d.qs[k].map(({ k: _, ...q }) => q)) }) }; };
export const setHead = (d: ReadDoc, i: number, v: string): ReadDoc => { const n = paras(d.text).length, heads = sized(d.heads, n), hk = sized(d.hk, n); if (i === n) return { ...d, heads, hk, extra: v, order: d.order.length === n + 1 ? d.order : mixed(n + 1) }; heads[i] = v; hk[i] = ''; return { ...d, heads, hk, order: d.order.length === n + 1 ? d.order : mixed(n + 1) }; };

const str = (v: any): string => typeof v === 'string' ? v : '';
/** Reads a saved lesson safely. */
export const readRead = (x: any): ReadDoc => {
  const e = emptyRead(), text = str(x?.text), n = paras(text).length;
  const list = (v: any, k: List): RQ[] => (Array.isArray(v) ? v : []).filter((q: any) => typeof q?.t === 'string').map((q: any) => {
    const r: RQ = { t: q.t }; if (k === 'gist' || k === 'mc') { r.o = (Array.isArray(q.o) ? q.o : []).map(str).slice(0, 5); while (r.o!.length < 3) r.o!.push(''); }
    if (k === 'gist' || k === 'mc' || k === 'tf') r.a = Number.isInteger(q.a) && q.a >= 0 && q.a < (r.o?.length || 3) ? q.a : 0;
    if (k === 'sa' || k === 'wd' || k === 'lr' || k === 'match' || k === 'gram') r.s = str(q.s); if (k === 'tf' || k === 'mc' || k === 'sa' || k === 'lr') r.e = str(q.e); if (q.ai === 'y' || q.ai === '-') r.ai = q.ai; if (q.w === 1) r.w = 1; if (typeof q.k === 'string' && q.k) r.k = k === 'sa' && agree(r.s || '', q.k) ? 'ok' : q.k; return r;
  });
  const heads = (Array.isArray(x?.heads) ? x.heads : []).map(str), any = heads.some((h: string) => h.trim()), H = any ? sized(heads, n) : [], order = Array.isArray(x?.order) ? x.order : [];
  return { ...e, level: ['A2', 'B1', 'B2', 'C1'].includes(x?.level) ? x.level : 'B1', src: str(x?.src), text, on: Object.fromEntries(PARTS.map(p => [p.k, typeof x?.on?.[p.k] === 'boolean' ? x.on[p.k] : e.on[p.k]])) as ReadDoc['on'], pre: str(x?.pre), keys: (Array.isArray(x?.keys) ? x.keys : []).filter((w: any) => typeof w?.w === 'string').map((w: any) => ({ w: w.w, m: str(w.m) })), heads: H, extra: str(x?.extra), hk: any ? sized((Array.isArray(x?.hk) ? x.hk : []).map(str), n) : [],
    order: [...order].sort((a, b) => a - b).every((v, i) => v === i) && order.length === H.length + 1 ? order : H.length ? mixed(H.length + 1) : [], qs: lists(k => list(x?.qs?.[k], k)), more: lists(k => list(x?.more?.[k], k)),
    gp: str(x?.gp), task: str(x?.task), gap: x?.gap === true, gl: str(x?.gl), wu: ['find', 'cross', 'both'].includes(x?.wu) ? x.wu : str(x?.cw) ? 'cross' : 'find', grid: x?.grid?.lay?.length ? { ...readCross(x.grid), ent: {} } : null, cw: str(x?.cw), notes: str(x?.notes), facts: (Array.isArray(x?.facts) ? x.facts : []).filter((f: any) => typeof f?.t === 'string').map((f: any): Fact => ({ t: f.t, n: str(f.n), u: /^https?:\/\//i.test(str(f.u)) ? f.u : '', l: str(f.l), ...(f.ok ? { ok: 1 } : {}) })), ...placeOf(x), ...(x?.gv === 1 ? { gv: 1 as const } : {}) };
};
/** Where a reading stands in your list. */
const placeOf = (x: any): Pick<ReadDoc, 'unit' | 'about' | 'rk'> => ({ ...(unitOf(x?.unit)[0] ? { unit: String(x.unit) } : {}), ...(str(x?.about).trim() ? { about: str(x.about).slice(0, ABOUT_MAX) } : {}), ...(x?.rk === 'unit' || x?.rk === 'long' ? { rk: x.rk } : {}) });

// ── What the AI is asked ────────────────────────────────────────────────────
const LEVEL: Record<string, string> = { A2: 'A2 (elementary)', B1: 'B1 (intermediate)', B2: 'B2 (upper intermediate)', C1: 'C1 (advanced)' };
const line = (s: string) => JSON.stringify(s.replace(/\s+/g, ' ').trim());
export type Want = Partial<Record<Part | 'ng', number>>;
/** What is still missing in the parts you ticked. */
export const missing = (d: ReadDoc): Want => { const w: Want = {}; for (const p of PARTS) { if (!d.on[p.k]) continue; const n = p.max - count(d, p.k); if (n > 0 && (p.k !== 'head' || paras(d.text).length > 2 || !d.text.trim()) && (p.k !== 'gram' || d.gp.trim())) w[p.k] = n; } return w; };
const british = (t: string): boolean => (t.match(/\b(?:cancell|travell|labell|modell|colour|favour|behaviour|neighbour|labour|honour|centre|theatre|metre|litre|programme|defence|grey|whilst|organis|realis|recognis|apologis|analys)/gi) || []).length > (t.match(/\b(?:canceled|canceling|traveled|traveling|traveler|labeled|modeled|color|favor|behavior|neighbor|labor\b|honor|center|theater|meter|liter|program\b|programs\b|defense|gray|organiz|realiz|recogniz|apologiz|analyz)/gi) || []).length;
/** One request for everything in "want". Without a text of yours, it also asks for the text. */
export const readPrompt = (d: ReadDoc, title: string, want: Want, topic?: { about: string; words: number; use: string }): string => {
  const P = paras(d.text), spare = (k: Part, x: number) => want[k] ? want[k]! + x : 0, tf = spare('tf', 2), mc = spare('mc', 1), sa = spare('sa', 1), wd = spare('wd', 1), have = LISTS.flatMap(k => [...d.qs[k], ...d.more[k]]).map(q => q.t).filter(t => t.trim());
  const ask: string[] = [], out: string[] = [], roomy = d.text.length < 5900;   // a long text leaves less room for examples
  if (topic) out.push('"title":"…","text":["paragraph 1","paragraph 2"]'); else if (!title.trim() && (want.gist || want.pre)) { ask.push('"title": a short title for the text (2 to 7 words) that makes people want to read it, and does not give the main idea away.'); out.push('"title":"…"'); }
  if (want.pre) { ask.push(`"before": one question that makes the class curious about the topic or guess from the title, and does not give the story or the main idea away. And 3 or 4 words or short phrases that are in the text, that the class needs to understand it and may not know, each with an easy meaning.`); out.push('"before":{"q":"…","words":[{"w":"word as it is in the text","m":"easy meaning"}]}'); }
  if (want.gist) { ask.push('"main": one question about the whole text, such as "Which title fits the whole text?" or "What is the main idea of the text?", with 3 choices. The wrong choices are about a small part of the text, or go too far.'); out.push('"main":{"q":"…","options":["…","…","…"],"answer":"the right choice, copied"}'); }
  if (want.head) { ask.push(`"headings": one short heading (2 to 6 words) for each paragraph, in the order of the paragraphs. Each fits only its own paragraph. And "extra": one more heading that fits no paragraph.`); out.push('"headings":["…"],"extra":"…"'); }
  if (tf) { ask.push(`"tf": ${tf} statements${want.ng ? ', all of them not given (NG)' : tf > 5 ? `: ${tf - 4} true (T), 2 false (F) and 2 not given (NG)` : ': some true (T), some false (F) and at least one not given (NG)'}. Use other words than the text. F: the text clearly says something different. NG: about the topic of the text, but the text says nothing that makes it true or false.${!roomy ? '' : ' Statements are about the topic, never about the text itself ("The text gives…"). Example: the text says "Anna sold her old bike to a neighbor". T: "Anna does not have her old bike now." F: "Anna gave her bike away for free." NG: "Anna wants to buy a new bike."'} Each statement is something that a careless reader could believe: nothing extreme, and no "always", "never", "all" or "only" that gives the answer away. When the text only says what some people think, hope or worry about, the statement also says that they think it.`); out.push('"tf":[{"s":"…","answer":"T","proof":"…"}]'); }
  if (mc) { ask.push(`"mc": ${mc} questions about details, reasons or what the writer suggests, each with 3 choices. All choices have about the same length and look possible, but only one is right by the text. Never ask which one is NOT in the text.${roomy ? ' The wrong choices use words and ideas of the text, so that a quick look is not enough. A choice that is not about the text at all is too easy.' : ''}`); out.push('"mc":[{"q":"…","options":["…","…","…"],"answer":"the right choice, copied","proof":"…"}]'); }
  if (sa) { ask.push(`"short": ${sa} questions with one clear answer of 1 to 10 words. One of them asks for something that you understand from the text, but that it does not say directly. The learner has to read the text closely to answer: never ask for something that the title, the topic or another question tells. They ask about the people and things of the text by name, not about "a person". Every careful reader gives the same answer.`); out.push('"short":[{"q":"…","answer":"…","proof":"…"}]'); }
  if (wd) { ask.push(`"words": ${wd} useful words from the text${want.pre ? ', other than the words in "before"' : ''}. They are words that a learner of level ${d.level} may not know, no easy ones. Give the meaning that the word has in this text as a short explanation of 3 to 10 words, like a learner's dictionary. Good: "revised" is "changed to make it better". Bad: only one word, the same word in another spelling, or a word that is harder. The meaning must be right in the sentence of the text. Choose words that stand alone, not one half of a name or fixed phrase. No other word in the text has this meaning.`); out.push('"words":[{"m":"meaning","w":"one word, exactly as it is in the text"}]'); }
  if (want.match) { ask.push(`"match": ${want.match + 1} useful words from the text that the class matches with their meanings before reading. The meaning is an easy explanation of 3 to 12 words, right for this text, and it does not use the word. No two words have nearly the same meaning.`); out.push('"match":[{"w":"one word, exactly as it is in the text","m":"easy meaning"}]'); }
  if (want.gram && d.gp.trim()) { ask.push(`"grammar": ${want.gram} sentences with this grammar: ${line(d.gp)}. First the sentences of the text that have it, copied word for word. If there are not enough, new natural sentences from the everyday life of adults. In each sentence, the words that show the grammar stand in [brackets].${d.task.trim() ? ` The learners do this: ${line(d.task)}.` : ' "task" is one short line that says what the learners do with every sentence, for example "What did the person say? Write the exact words."'} "a" is the answer.`); out.push(`"grammar":{${d.task.trim() ? '' : '"task":"…",'}"items":[{"s":"…","a":"…"}]}`); }
  if (want.lr) { ask.push(`"long": ${want.lr + 1} questions that need an answer of 3 to 5 sentences: explain, compare or describe something with information from two or more places in the text. "answer" says in 1 to 3 sentences what a good answer contains, by the text alone.`); out.push('"long":[{"q":"…","answer":"…"}]'); }
  if (want.talk) { ask.push(`"after": ${want.talk + 1} questions for a conversation about the topic of the text. They ask for opinions, reasons or advice in general, never only yes or no.`); out.push('"after":["…"]'); }
  const make = (old: string) => `You are an expert writer of reading lessons for a class of adults who learn English. Their level is ${LEVEL[d.level] || LEVEL.B1}.
${topic ? `
First write a text of ${topic.words} to ${topic.words + 40} words, not fewer,${topic.about.trim() ? ` about this: ${line(topic.about)}` : ' about a topic that adults enjoy'}. It has 4 to 6 paragraphs and reads like a good short article or story, with clear facts, natural English of this level, and no headings.${topic.use.trim() ? ` Use these words: ${line(topic.use)}.` : ''} Do not invent facts about real people or places. Use American spelling and words all through.
Then write a reading lesson about your text:` : `
${title.trim() ? `Title: ${line(title)}\n` : ''}Text:
${P.map((p, i) => `[${i + 1}] ${p.t}`).join('\n')}

Write a reading lesson about this text:`}
${ask.map(a => `- ${a}`).join('\n')}

Accuracy comes first:
- Every answer is right by the text alone, not by general knowledge. Only one answer is possible.
- "proof" is copied word for word from the text: the 4 to 25 words that show the answer, from one paragraph. Nothing added, nothing changed. It is the sentence that the question is about, not another one with the same idea. For NG, "proof" is "".
- Before you write an answer, read the proof again and make sure that it really gives this answer.
- The questions of each part follow the order of the text. Two questions of the lesson never have the same answer.
- The language of the questions, choices and meanings is simple and clear, and not harder than ${d.level}. No special words or idioms that the text does not explain. ${british(topic ? '' : d.text) ? 'Use British spelling (cancelled, behaviour, centre), as in the text.' : 'Use American spelling (canceled, behavior, center) everywhere.'}
- Never ask about the learners' own family, money, health, religion, politics or immigration.
${old ? `- The teacher already has these questions. Write different ones: ${old}\n` : ''}Answer with JSON only: {${out.join(',')}}`;
  // With a very long text there is no room for every part. The grammar and the words to match wait for the next click.
  if (Object.keys(want).length > 1 && make('').length > 11800) for (const k of ['gram', 'match'] as const) if (want[k]) return readPrompt(d, title, { ...want, [k]: undefined }, topic);
  // The AI takes 12,000 letters at most. With a long text, the list of old questions is shorter.
  return make(have.map(line).join(', ').slice(0, Math.max(0, Math.min(1200, 11800 - make('').length))));
};

// ── The checks on what comes back ───────────────────────────────────────────
export interface Got { text: string; title: string; pre: string; keys: { w: string; m: string }[]; heads: string[]; extra: string; task: string; qs: Record<List, RQ[]>; /** Questions that the text did not prove. */ out: number }
const clean = (v: any, max = 260): string => { const s = str(v).replace(/\s+/g, ' ').replace(/^\s*(?:\d+|[A-Da-d])[.)]\s+/, '').trim(); return s.length <= max && /[\p{L}\p{N}]/u.test(s) ? s : ''; };
const low = (s: string) => plain(s).t.trim();
const json = (raw: string): any => {
  const s = raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1); if (!s) return null;
  for (const t of [s, s.replace(/,\s*([}\]])/g, '$1'), s.replace(/[\u0000-\u001f]+/g, ' ').replace(/,\s*([}\]])/g, '$1'), /[{,]\s*[“”]/.test(s) ? s.replace(/[“”]/g, '"') : '']) { try { return JSON.parse(t); } catch { /* the next way */ } }
  // An answer that was cut off: close it after the last complete part.
  for (let i = s.length, n = 0; i > 0 && n < 400; n++) { i = Math.max(s.lastIndexOf('}', i - 1), s.lastIndexOf('"', i - 1)); if (i < 1) break; const t = s.slice(0, i + 1), open: string[] = []; let q = false; for (let j = 0; j < t.length; j++) { const c = t[j]; if (q) { if (c === '\\') j++; else if (c === '"') q = false; } else if (c === '"') q = true; else if (c === '{' || c === '[') open.push(c === '{' ? '}' : ']'); else if (c === '}' || c === ']') open.pop(); } if (q) continue; try { return JSON.parse(t + open.reverse().join('')); } catch { /* earlier */ } }
  return null;
};
/** Which choice is meant: its words, or its letter. "A bad start" is not the letter A. */
const rightOne = (o: string[], ans: any): number => {
  const s = str(ans).trim().replace(/^["“'‘]+|["”'’]+$/g, ''), same = (x: string) => o.findIndex(y => !!low(x) && low(y) === low(x)), i = same(s); if (i >= 0) return i;
  const m = s.match(/^\(?([A-Za-z])\)?(?:\s*[.):]|\s+[-–—]|$)\s*(.*)$/); if (!m) return -1; const j = m[2] ? same(m[2]) : -1, n = ABC.indexOf(m[1].toUpperCase()); return j >= 0 ? j : n < o.length ? n : -1;
};
/** Reads the lesson of the AI and keeps only what the text proves. Null when there is nothing in it.
 *  When the whole chat was copied, the last lesson in it counts, and not the example in the request. */
export const readLessonOf = (raw: string, d: ReadDoc): Got | null => {
  const at = [...raw.matchAll(/\{\s*["“](?:title|text|before|match|main|headings|extra|tf|mc|short|words|long|grammar|after)["”]\s*:/g)].map(m => m.index!).filter(i => !/:\s*$/.test(raw.slice(Math.max(0, i - 20), i))).reverse();   // not a part inside the lesson
  for (const i of at) { const g = oneLesson(raw.slice(i), d); if (g) return g; } return null;
};
const oneLesson = (raw: string, d: ReadDoc): Got | null => {
  const j = json(raw); if (!j || typeof j !== 'object') return null;
  // Your own text always stays as it is. The AI only gives a text when you have none.
  const mine = d.text.trim() ? '' : Array.isArray(j.text) ? j.text.map(str).join('\n\n') : str(j.text), text = mine.trim() ? unnumber(unwrap(mine.split(/\n+/).map((p: string) => p.replace(/^\s*\[\d+\]\s*/, '')).join('\n\n'))).slice(0, 6700) : d.text; if (countWords(text) < 12) return null;
  const same = text === d.text, seen = new Set(same ? LISTS.flatMap(k => [...d.qs[k], ...d.more[k]]).map(q => low(q.t)) : []), used = new Set<string>(); let out = 0;
  const arr = (v: any): any[] => Array.isArray(v) ? v : v && typeof v === 'object' ? [v] : [], at = (e: string) => find(text, e)?.a ?? 1e9, proved = (e: string) => { const f = find(text, e); return !!f && low(e).split(' ').length > 1 && !used.has(low(e)); };
  const fresh = (t: string) => { if (t.length < 2 || seen.has(low(t))) return false; seen.add(low(t)); return true; };
  const choice = (x: any, proof: boolean): RQ[] => {
    const t = clean(x?.q ?? x?.question), o = arr(x?.options ?? x?.choices).map(v => clean(v, 160)).filter(Boolean), a = rightOne(o, x?.answer), e = realProof(text, clean(x?.proof, 400));
    if (!t || o.length < 3 || o.length > 5 || a < 0 || new Set(o.map(low)).size < o.length || o.some(v => /^(?:all|none|both) of (?:the|these)/i.test(v)) || (proof && (!proved(e) || /\b(?:NOT|EXCEPT)\b/.test(t))) || !fresh(t)) { out++; return []; }
    if (proof) used.add(low(e)); const mix = shuffle(o.map((_, i) => i)); return [{ t, o: mix.map(i => o[i]), a: mix.indexOf(a), ...(proof ? { e } : {}) }];   // the right choice is not always in the same place
  };
  const keys = arr(j.before?.words).map((w: any) => ({ w: clean(w?.w ?? w?.word, 50), m: clean(w?.m ?? w?.meaning, 160) })).filter(w => w.w && w.m && find(text, w.w)).slice(0, 5);
  const gist = arr(j.main).flatMap(x => choice(x, false)), mc = arr(j.mc).flatMap(x => choice(x, true)).sort((x, y) => at(x.e!) - at(y.e!));
  used.clear();
  const tf = arr(j.tf).flatMap((x: any): RQ[] => {
    const t = clean(x?.s ?? x?.statement ?? x?.q), v = str(x?.answer).trim().toLowerCase(), a = /^(t|true)$/.test(v) || x?.answer === true ? 0 : /^(f|false)$/.test(v) || x?.answer === false ? 1 : /^(ng|not given|not mentioned)$/.test(v) ? 2 : -1, e = realProof(text, clean(x?.proof, 400));
    // A statement that is copied from the text is no reading task.
    if (!t || a < 0 || (a < 2 && !proved(e)) || (a === 0 && find(text, t)) || /\b(?:text|article|passage|author|writer) (?:gives|mentions|says|states|explains|describes|lists|includes|contains|does|provides|names)\b/i.test(t) || !fresh(t)) { out++; return []; } if (a < 2) used.add(low(e)); return [{ t, a, e: a < 2 ? e : '' }];
  });
  used.clear();
  const sa = arr(j.short).flatMap((x: any): RQ[] => { const t = clean(x?.q ?? x?.question), s = clean(x?.answer, 160).replace(/([^.])\.$/, '$1'), e = realProof(text, clean(x?.proof, 400)); if (!t || !s || !proved(e) || !fresh(t)) { out++; return []; } used.add(low(e)); return [{ t, s, e }]; }).sort((x, y) => at(x.e!) - at(y.e!));
  const wd = arr(j.words).flatMap((x: any): RQ[] => { const s = clean(x?.w ?? x?.word, 40), t = clean(x?.m ?? x?.meaning, 160).replace(/([^.])\.$/, '$1'), w = low(s); if (!s || !t || w.split(' ').length > 3 || !find(text, s) || ` ${low(t)} `.includes(` ${w} `) || low(t).split(' ').some(v => twin(v, w)) || keys.some(k => low(k.w).split(' ').includes(w)) || !fresh(t)) { out++; return []; } return [{ t, s }]; }).sort((x, y) => at(x.s!) - at(y.s!));
  const match = arr(j.match).flatMap((x: any): RQ[] => { const s = clean(x?.w ?? x?.word, 40), t = clean(x?.m ?? x?.meaning, 160).replace(/([^.])\.$/, '$1'); if (!s || !t || !wordIn(text, s) || ` ${low(t)} `.includes(` ${low(s)} `) || !fresh(t)) { out++; return []; } return [{ t, s }]; });
  const gram = arr(j.grammar?.items ?? j.grammar).flatMap((x: any): RQ[] => { const t = clean(x?.s ?? x?.sentence, 400), s = clean(x?.a ?? x?.answer, 200); return t && grammarOf(t).length && fresh(bare(t)) ? [{ t, s }] : []; });
  const lr = arr(j.long).flatMap((x: any): RQ[] => { const t = clean(x?.q ?? x?.question, 400), s = clean(x?.answer, 900); return t && s && fresh(t) ? [{ t, s, e: '' }] : []; });
  const talk = readAsks(JSON.stringify({ questions: arr(j.after) }), [], [text]).qs.filter(q => fresh(q.t)).map(q => ({ t: q.t }));
  const n = paras(text).length, h = arr(j.headings).map(v => clean(v, 80)), good = h.length === n && n > 2 && h.every(Boolean) && new Set(h.map(low)).size === n, r: Got = { text, title: clean(j.title, 80), pre: clean(j.before?.q ?? j.before?.question), keys, heads: good ? h : [], extra: good ? clean(j.extra, 80) : '', task: clean(j.grammar?.task, 160), qs: { match, gist, tf: inOrder(tf, at), mc, sa, wd, lr, gram, talk }, out };
  return r.pre || r.heads.length || LISTS.some(k => r.qs[k].length) ? r : null;
};
/** True and false follow the text. "Not given" has no place in it, so it keeps the place that the AI gave it. */
const inOrder = (l: RQ[], at: (e: string) => number): RQ[] => { const s = l.filter(q => q.a !== 2).sort((x, y) => at(x.e!) - at(y.e!)); return l.map(q => q.a === 2 ? q : s.shift()!); };
/** Five statements with a good mix: two true, two false and one not given when there are enough. */
const pickTF = (l: RQ[], n: number, have: RQ[], crowd: Crowd): RQ[] => { let out = [...l]; while (out.length > n) { const easy = out.find(q => q.a !== 0 && /\b(?:all|every|always|never|only|none|no one|nobody|everyone|everybody)\b/i.test(q.t) && out.filter(x => x.a === q.a).length > 1); if (easy) { out = out.filter(q => q !== easy); continue; } const c = [0, 1, 2].map(a => [...have, ...out].filter(q => q.a === a).length), top = Math.max(...[0, 1, 2].filter(a => out.some(q => q.a === a)).map(a => c[a])), most = [2, 0, 1].find(a => c[a] === top && out.some(q => q.a === a)) ?? 0; const go = crowd(out.filter(q => q.a === most), out); out = out.filter(q => q !== go); } return out; };
/** Which of these questions can go? One about a sentence that has a question already. If there is none, the first one of the paragraph that has the most questions, so that the whole text is read. */
type Crowd = (some: RQ[], all: RQ[]) => RQ;
/** Puts the lesson of the AI into your lesson. Your own questions stay. What is too much waits for the "another one" button. */
export const merge = (d: ReadDoc, g: Got, want: Want): ReadDoc => {
  const fresh = g.text !== d.text, b: ReadDoc = fresh ? { ...emptyRead(), ...placeOf(d), level: d.level, src: d.src, on: d.on, gp: d.gp, task: d.task, gl: d.gl, wu: d.wu, text: g.text } : d, r: ReadDoc = { ...b, qs: { ...b.qs }, more: { ...b.more } };
  if (g.task && g.qs.gram.length && !b.task.trim()) r.task = g.task;
  if (want.pre || fresh) { if (g.pre && !b.pre.trim()) r.pre = g.pre; if (g.keys.length && !b.keys.length) r.keys = g.keys; }
  if (g.heads.length && (want.head || fresh) && !b.heads.some(h => h.trim())) { r.heads = g.heads; r.extra = g.extra; r.hk = g.heads.map(() => ''); r.order = mixed(g.heads.length + 1); }
  const L = paras(g.text).flatMap(sentences), line1 = (f: { a: number; b: number }) => L.reduce((best, x, i) => { const n = Math.min(f.b, x.a + x.t.length) - Math.max(f.a, x.a); return n > best[1] ? [i, n] : best; }, [-1, 0])[0];   // the sentence that a proof is about
  const par = (q: RQ) => q.e ? find(g.text, q.e)?.p || 0 : 0, done: RQ[] = [], crowd: Crowd = (some, all) => { const near = (q: RQ, x: RQ) => { const A = q.e && find(g.text, q.e), B = x.e && find(g.text, x.e); return q !== x && !!A && !!B && line1(A) === line1(B); }, busy = (q: RQ) => par(q) ? [...done, ...all].reduce((n, x) => n + (near(q, x) ? 20 : par(x) === par(q) ? 1 : 0), 0) : 0, top = Math.max(...some.map(busy)); return (top ? some.find(q => busy(q) === top) : some[some.length - 1])!; };
  const clear = (l: RQ[], n: number): RQ[] => { const best = [...l].sort((x, y) => +/\s/.test(y.t) - +/\s/.test(x.t)).slice(0, n); return l.filter(q => best.includes(q)); };   // a real explanation comes before one word
  const thin = (l: RQ[], n: number): RQ[] => { let out = [...l]; while (out.length > n) { const go = crowd(out, out); out = out.filter(q => q !== go); } return out; };
  for (const k of LISTS) { const mine = b.qs[k].filter(q => q.t.trim()), room = Math.max(0, PARTS.find(p => p.k === k)!.max - mine.length), take = want[k] || fresh ? k === 'tf' ? pickTF(g.qs.tf, room, mine, crowd) : k === 'mc' || k === 'sa' ? thin(g.qs[k], room) : k === 'wd' ? clear(g.qs.wd, room) : g.qs[k].slice(0, room) : []; r.qs[k] = [...mine, ...take]; done.push(...r.qs[k]); r.more[k] = [...b.more[k], ...g.qs[k].filter(q => !take.includes(q))]; }
  return r;
};

/** The worksheet says "or not given", but the AI wrote no such statement. */
export const needsNG = (d: ReadDoc): boolean => d.on.tf && d.qs.tf.filter(q => q.t.trim()).length > 3 && !d.qs.tf.some(q => q.a === 2);
/** Puts one in the place of a new true or false statement. Your own statements stay. */
export const putNG = (d: ReadDoc, g: Got, before: ReadDoc): ReadDoc => {
  const ng = g.qs.tf.filter(q => q.a === 2), mine = new Set(before.qs.tf.map(q => q.t)), fresh = d.qs.tf.filter(q => !mine.has(q.t)); if (!ng.length || !fresh.length || !needsNG(d)) return d;
  const many = d.qs.tf.filter(q => q.a === 0).length > d.qs.tf.filter(q => q.a === 1).length ? 0 : 1, go = fresh.filter(q => q.a === many).pop() || fresh[fresh.length - 1];
  return { ...d, qs: { ...d.qs, tf: d.qs.tf.map(q => q === go ? ng[0] : q) }, more: { ...d.more, tf: [...d.more.tf, go, ...ng.slice(1)] } };
};

// ── The second check ────────────────────────────────────────────────────────
const sig = (q: RQ) => JSON.stringify([q.t, q.o, q.a, q.s]);
interface Item { k: List | 'head'; i: number; sig: string; ask: string; ok: (v: string) => string }
/** The questions that were not checked yet. The second AI sees the text and the questions, and not your answers. */
export const toCheck = (d: ReadDoc): Item[] => {
  const out: Item[] = [], norm = (v: string) => v.trim().toLowerCase();
  if (d.on.head && count(d, 'head')) { const { list, right } = headList(d); paras(d.text).forEach((_, i) => { if (!d.heads[i]?.trim() || d.hk[i]) return; out.push({ k: 'head', i, sig: d.heads[i], ask: `Which heading fits paragraph ${i + 1} best?`, ok: v => { const n = rightOne(list, v); return n < 0 ? '' : n === right[i] ? 'ok' : `“${list[n]}”`; } }); }); }
  for (const k of LISTS) if (d.on[k] && k !== 'talk' && k !== 'lr' && k !== 'gram') d.qs[k].forEach((q, i) => {
    if (!q.t.trim() || q.k || q.w || doubt(d, k, q)) return; const add = (ask: string, ok: Item['ok']) => out.push({ k, i, sig: sig(q), ask, ok });
    if (k === 'tf') add(`True (T), false (F) or not given (NG): ${q.t}`, v => { const s = norm(v), n = /^(t|true)\b/.test(s) ? 0 : /^(f|false)\b/.test(s) ? 1 : /^(ng|not)\b/.test(s) ? 2 : -1; return n < 0 ? '' : n === q.a ? 'ok' : TFN[n]; });
    else if (k === 'match') { const l = [...new Set(d.qs.match.map(y => y.s?.trim() || '').filter(Boolean))].sort(); add(`Which of these words means “${q.t}”: ${l.join(', ')}? Write the word.`, v => { const w = l.find(y => low(y) === low(v)) || l.find(y => ` ${low(v)} `.includes(` ${low(y)} `)) || l.find(y => sameWord(v, y)); return !w ? '' : low(w) === low(q.s!) ? 'ok' : `“${w}”`; }); }
    else if (q.o) add(`${q.t} ${q.o.map((o, n) => `${ABC[n]}) ${o}`).join('  ')}`, v => { const n = rightOne(q.o!, v); return n < 0 ? '' : n === q.a ? 'ok' : `${ABC[n]}. ${q.o![n]}`; });
    else if (k === 'wd') add(`Which word in paragraph ${where(d, k, q)} means: ${q.t}? Write the word.`, v => !low(v) ? '' : ` ${low(v)} `.includes(` ${low(q.s!)} `) || (low(v).length > 3 && low(q.s!).startsWith(low(v))) || sameWord(v, q.s!) ? 'ok' : `“${v.trim().slice(0, 40)}”`);
    else add(`Question: ${q.t} A student answers: ${line(q.s!)}. Is this a right and complete answer by the text? Write yes, or no and the better answer.`, v => /^yes\b/i.test(v.trim()) ? 'ok' : /^not?\b/i.test(v.trim()) ? v.trim().replace(/^no[\s,.:;–—-]*/i, '').slice(0, 120) || 'no' : '');
  });
  return out;
};
export const checkPrompt = (d: ReadDoc, items: Item[]): string => { const { list } = headList(d); return `Read this text carefully.

${paras(d.text).map((p, i) => `[${i + 1}] ${p.t}`).join('\n')}

Answer the questions by the text alone, not by general knowledge. "Not given" means that the text does not say if it is true or false. For each question, first find the place in the text, then decide.
${items.some(x => x.k === 'head') ? `Headings: ${list.map((h, n) => `${ABC[n]}) ${h}`).join('  ')}\n` : ''}${items.map((x, n) => `${n + 1}. ${x.ask}`).join('\n')}

Answer with JSON only, with every number. For choices and headings write only the letter: {"answers":{"1":"…","2":"…"}}`; };
/** The AI functions of the site take 12,000 letters. What is too much waits for the next check. */
export const fitting = (d: ReadDoc, items: Item[]): Item[] => { let l = items; while (l.length > 1 && checkPrompt(d, l).length > 11800) l = l.slice(0, -1); return l; };
/** Reads the second answers. Null when they are of no use. */
export const readCheck = (raw: string, items: Item[]): string[] | null => {
  const j = json(raw), a = j?.answers ?? j; if (!a || typeof a !== 'object') return null;
  const r = items.map((x, n) => { const v = Array.isArray(a) ? a[n] : a[String(n + 1)], s = typeof v === 'string' ? v : typeof v === 'boolean' ? String(v) : str(v?.answer ?? v?.a); return s ? x.ok(s) : ''; }); return r.some(Boolean) ? r : null;
};
/** Writes the result to each question, if you did not change it in the meantime. */
export const applyCheck = (d: ReadDoc, items: Item[], got: string[]): ReadDoc => {
  const r: ReadDoc = { ...d, qs: { ...d.qs }, hk: [...d.hk] };
  items.forEach((x, n) => { if (!got[n]) return; if (x.k === 'head') { if (r.heads[x.i] === x.sig) r.hk[x.i] = got[n]; return; } const k = x.k, i = r.qs[k][x.i] && sig(r.qs[k][x.i]) === x.sig ? x.i : r.qs[k].findIndex(q => sig(q) === x.sig); if (i >= 0) r.qs[k] = r.qs[k].map((q, m) => m === i ? { ...q, k: got[n] } : q); });
  return r;
};

// ── Your own questions: the proof of each answer ────────────────────────────
/** What the second check answered instead, when it is one of the choices. -1 when it is not. */
export const instead = (k: List, q: RQ): number => !q.k || q.k === 'ok' ? -1 : k === 'tf' ? TFN.indexOf(q.k) : (q.o || []).findIndex((o, i) => `${ABC[i]}. ${o}` === q.k);
interface Seek { k: List; i: number; sig: string; ask: string }
/** Your questions without a proof or without an answer. The AI answers them without seeing your answer, so it also checks yours. */
export const toProve = (d: ReadDoc): Seek[] => LISTS.flatMap(k => !d.on[k] || k === 'talk' || k === 'gist' || k === 'match' || k === 'gram' ? [] : d.qs[k].flatMap((q, i): Seek[] => {
  if (!q.t.trim() || (q.o && q.o.some(o => !o.trim()))) return []; const none = q.ai === '-', lost = needsProof(k, q) && !q.e?.trim();
  if (q.k && q.k !== 'ok') return []; if (k === 'lr' ? q.e || q.k : k === 'wd' ? !none : !none && !lost) return [];
  return [{ k, i, sig: sig(q), ask: k === 'tf' ? `(T, F or NG) ${q.t}` : q.o ? `(choices) ${q.t} ${q.o.map((o, n) => `${ABC[n]}) ${o}`).join('  ')}` : k === 'wd' ? `(word) Which word in the text means: ${q.t}` : k === 'lr' ? `(long) ${q.t}` : none || !q.s?.trim() ? `(short) ${q.t}` : `(short) ${q.t} The teacher's answer: ${line(q.s)}` }];
}));
export const provePrompt = (d: ReadDoc, items: Seek[]): string => `Read this text carefully.

${paras(d.text).map((p, i) => `[${i + 1}] ${p.t}`).join('\n')}

A teacher has questions about this text. For each one, find the place in the text, then give "answer" and "proof". Use the text alone, not general knowledge.
"proof" is copied word for word from one paragraph: the sentence, or the part of it, that shows the answer (4 to 35 words). Nothing added, nothing changed.
- (choices): "answer" is the letter of the right choice. When the question is about the whole text or a whole paragraph (its main idea, its title, the writer's purpose or opinion) and no sentence says it, "proof" is "".
- (T, F or NG): "answer" is T, F, or NG when the text does not say it. For NG, "proof" is "".
- (short): "answer" is a short, complete answer. When there is a teacher's answer and it is right by the text, "answer" is only the word "yes". When it is wrong, "answer" is the right answer.
- (word): "answer" is the word, exactly as it is in the text. "proof" is "".
- (long): "answer" is "". "proof" is the one sentence that helps most to answer it.

${items.map((x, n) => `${n + 1}. ${x.ask}`).join('\n')}

Answer with JSON only, with every number: {"answers":{"1":{"answer":"…","proof":"…"}}}`;
/** As many questions as one request can hold. */
export const batch = (d: ReadDoc, items: Seek[]): Seek[] => { let l = items; while (l.length > 1 && provePrompt(d, l).length > 11600) l = l.slice(0, -1); return l; };
export interface Found { a: string; e: string }
export const readProof = (raw: string, items: Seek[]): Found[] | null => {
  const j = json(raw), a = j?.answers ?? j; if (!a || typeof a !== 'object') return null; let any = false;
  const r = items.map((_, n) => { const v = Array.isArray(a) ? a[n] : a[String(n + 1)]; if (v) any = true; return { a: typeof v === 'string' ? v.trim() : str(v?.answer).trim(), e: str(v?.proof).trim() }; }); return any ? r : null;
};
/** Writes the proofs to your questions. Your questions and your answers stay as they are. */
export const applyProof = (d: ReadDoc, items: Seek[], got: Found[]): ReadDoc => {
  const r: ReadDoc = { ...d, qs: { ...d.qs } };
  items.forEach((x, n) => {
    const { a, e: said } = got[n], i = r.qs[x.k][x.i] && sig(r.qs[x.k][x.i]) === x.sig ? x.i : r.qs[x.k].findIndex(q => sig(q) === x.sig); if (i < 0 || (!a && !said)) return;
    const q = r.qs[x.k][i], none = q.ai === '-', e = said ? realProof(d.text, said.replace(/^["“”]+|["“”]+$/g, '').replace(/^\[\d+\]\s*/, '')) : '', y: RQ = { ...q }; if (e && !q.e?.trim()) y.e = e;
    if (x.k === 'lr') y.k = 'ok';
    else if (x.k === 'wd') { const w = a.replace(/^["“”']+|["“”'.]+$/g, ''); if (w && w.split(/\s+/).length < 4 && find(d.text, w)) { y.s = w; y.ai = 'y'; } }
    else if (x.k === 'sa') { if (none || !q.s?.trim()) { if (a && !/^yes$/i.test(a)) { y.s = a.slice(0, 300); y.ai = 'y'; } } else if (/^yes\b/i.test(a) || agree(q.s, a)) y.k = 'ok'; else if (a) y.k = a.replace(/^no[\s,.:;–—-]+/i, '').slice(0, 160) || 'no'; }
    else {
      const v = a.toLowerCase(), c = x.k === 'tf' ? (/^(t|true)\b/.test(v) ? 0 : /^(f|false)\b/.test(v) ? 1 : /^(ng|not)\b/.test(v) ? 2 : -1) : rightOne(q.o!, a); if (c < 0) { r.qs[x.k] = r.qs[x.k].map((z, m) => m === i ? y : z); return; }
      if (x.k !== 'tf' && !said) y.w = 1;
      if (none) { y.a = c; y.ai = 'y'; } else y.k = c === q.a ? 'ok' : x.k === 'tf' ? TFN[c] : `${ABC[c]}. ${q.o![c]}`;
    }
    r.qs[x.k] = r.qs[x.k].map((z, m) => m === i ? y : z);
  });
  return r;
};
/** One heading for each paragraph, and one extra. Nothing happens when the number is wrong. */
export const withHeads = (d: ReadDoc, heads: string[], extra: string): ReadDoc => heads.length < 3 || heads.length !== paras(d.text).length ? d : { ...d, on: { ...d.on, head: true }, heads: heads.map(h => h.slice(0, 80)), extra: extra.slice(0, 80), hk: heads.map(() => ''), order: mixed(heads.length + 1) };
/** A lesson from your own text and questions. n = the number in your file. */
export const ownLesson = (d: ReadDoc, text: string, qs: { k: List; q: RQ; given: boolean }[]): ReadDoc => {
  const r: ReadDoc = { ...emptyRead(), ...placeOf(d), level: d.level, src: d.src, text }; if (!qs.length) return r;
  r.on = Object.fromEntries(PARTS.map(p => [p.k, qs.some(x => x.k === p.k)])) as ReadDoc['on']; r.qs = lists(k => qs.filter(x => x.k === k).map(({ q, given }): RQ => k === 'talk' ? { t: q.t } : k === 'match' || k === 'gram' ? { t: q.t, s: q.s || '' } : k === 'lr' ? { t: q.t, s: q.s || '', e: '' } : k === 'wd' ? { t: q.t, s: q.s || '', ...(given ? { k: 'ok' } : { ai: '-' }) } : { ...q, ...(q.o || k === 'tf' ? { a: q.a ?? 0 } : { s: q.s || '' }), e: q.e || '', ...(given ? {} : { ai: '-' }) }));
  return r;
};
