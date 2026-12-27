// crosswordGrid.ts
// The crossword itself: reading words, placing them in a grid and numbering them.
// This is all done on your computer. At the end: what the AI is asked for the clues,
// and how its answer is checked.

/** A word of the list. alt = more clues the AI already wrote, ready for the "New clue" button. */
export interface XItem { w: string; c: string; alt?: string[] }
/** A word in the grid: which item, where it starts, and if it goes down. */
export interface Placed { i: number; row: number; col: number; down: boolean }
export interface CrossDoc { kind: 'crossword'; v: 1; level: string; items: XItem[]; lay: Placed[]; bank: number[]; firsts: number[]; ent: Record<string, string> }
export const MAX_WORDS = 30;
/** Longer than this, and the squares of the whole crossword get too small to write in. */
const LONGEST = 24;
export const LEVELS = ['A2', 'B1', 'B2', 'C1'];

/** The letters that go in the squares: "café" is CAFE, "check-in" is CHECKIN. */
export const squares = (w: string): string => w.replace(/[æÆ]/g, 'ae').replace(/[œŒ]/g, 'oe').replace(/[øØ]/g, 'o').replace(/[łŁ]/g, 'l').replace(/[đĐ]/g, 'd').replace(/ß/g, 'ss').normalize('NFD').toUpperCase().replace(/[^A-Z]/g, '');
export const shuffle = <T,>(a: T[]): T[] => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
export const at = (p: Placed, n: number): string => `${p.row + (p.down ? n : 0)},${p.col + (p.down ? 0 : n)}`;

/** Reads what you paste: one word on each line, with or without a definition. "apple : a red fruit" */
export const readWords = (text: string): XItem[] => {
  const out: XItem[] = [], tidy = (s: string) => s.replace(/\s+/g, ' ').trim();
  const word = (s: string) => tidy(s.replace(/\((?:n|v|adj|adv|phr|noun|verb|adjective|adverb|phrase|prep|conj)\.?\)/gi, ' ').replace(/^["“”'‘]+|["“”'’.,;:]+$/g, ''));
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:[-*•–—]\s+|\(?\d{1,3}[.)]\s*)/, '').trim(); if (!line) continue;
    // A colon, an equals sign, a tab, or a dash with a space beside it. "check-in" stays one word.
    const m = line.match(/^(.*?)(?:\s*[:：=\t—]\s*|\s+[-–]\s*|[-–]\s+)(.*)$/);
    if (m) { if (word(m[1])) out.push({ w: word(m[1]).slice(0, 60), c: tidy(m[2]).slice(0, 200) }); continue; }
    const parts = line.split(/[,;]/).map(word).filter(Boolean);
    if (parts.length > 1 && parts.every(p => p.split(' ').length < 4)) parts.forEach(w => out.push({ w: w.slice(0, 60), c: '' }));
    else if (word(line)) out.push({ w: word(line).slice(0, 60), c: '' });
  }
  return out;
};

export const size = (items: XItem[], lay: Placed[]): [number, number] => [Math.max(0, ...lay.map(p => p.row + (p.down ? squares(items[p.i].w).length : 1))), Math.max(0, ...lay.map(p => p.col + (p.down ? 1 : squares(items[p.i].w).length)))];
/** The number in the first square of each word, in reading order. */
export const numbers = (lay: Placed[]): Map<Placed, number> => {
  const start = new Map<string, number>(), out = new Map<Placed, number>();
  [...lay].sort((a, b) => a.row - b.row || a.col - b.col).forEach(p => { const k = at(p, 0); if (!start.has(k)) start.set(k, start.size + 1); out.set(p, start.get(k)!); });
  return out;
};

const G = 256, MID = 128;   // room enough for the longest list
interface Try { row: number; col: number; down: boolean; score: number }
/** Places as many words as possible, in a shape that prints big on one page. */
export const makeGrid = (items: XItem[], ms = 220): Placed[] => {
  const seen = new Set<string>(), words: { i: number; s: string }[] = [];
  items.forEach((it, i) => { const s = squares(it.w); if (s.length > 2 && s.length <= LONGEST && !seen.has(s)) { seen.add(s); words.push({ i, s }); } });
  if (!words.length) return [];
  // A short list shares its page with the clues, so the grid is wide. A long one has the page for itself.
  const long = words.length > 13, tall = long ? 740 : 470, shape = long ? 1 : 1.45;
  let best: Placed[] = [], bestScore = -Infinity; const end = Date.now() + ms, grid = new Uint8Array(G * G);
  for (let turn = 0; turn < 12 || (turn < 900 && Date.now() < end); turn++) {
    grid.fill(0); let top = G, left = G, low = 0, right = 0, crossings = 0; const done: { i: number; s: string; row: number; col: number; down: boolean }[] = [];
    // The number of crossings, or -1 when the word may not go there.
    const fits = (s: string, row: number, col: number, down: boolean): number => {
      const dr = down ? 1 : 0, dc = down ? 0 : 1, n = s.length; if (row < 2 || col < 2 || row + dr * n > G - 3 || col + dc * n > G - 3) return -1;
      if (grid[(row - dr) * G + col - dc] || grid[(row + dr * n) * G + col + dc * n]) return -1;
      let hits = 0;
      for (let k = 0; k < n; k++) {
        const o = (row + dr * k) * G + col + dc * k, here = grid[o];
        if (here) { if (here !== s.charCodeAt(k) || (k > 0 && grid[o - (down ? G : 1)]) || (k < n - 1 && grid[o + (down ? G : 1)])) return -1; hits++; }
        else if (grid[o - (down ? 1 : G)] || grid[o + (down ? 1 : G)]) return -1;   // no other word right beside it
      }
      return hits;
    };
    const put = (w: { i: number; s: string }, row: number, col: number, down: boolean) => {
      for (let k = 0; k < w.s.length; k++) grid[(row + (down ? k : 0)) * G + col + (down ? 0 : k)] = w.s.charCodeAt(k);
      top = Math.min(top, row); left = Math.min(left, col); low = Math.max(low, row + (down ? w.s.length : 1)); right = Math.max(right, col + (down ? 1 : w.s.length)); done.push({ ...w, row, col, down });
    };
    let wait = turn ? words.map(w => ({ w, k: w.s.length * (turn % 3 ? .55 : .2) + Math.random() * 6 })).sort((a, b) => b.k - a.k).map(x => x.w) : [...words].sort((a, b) => b.s.length - a.s.length);
    put(wait[0], MID, MID, turn % 4 === 3); wait = wait.slice(1);
    for (let more = true; more && wait.length;) {   // a word that did not fit may fit later
      more = false; const later: typeof wait = [];
      for (const w of wait) {
        let pick: Try | null = null, hitsBest = 0;
        for (const p of done) for (let a = 0; a < p.s.length; a++) for (let b = 0; b < w.s.length; b++) {
          if (p.s[a] !== w.s[b]) continue;
          const down = !p.down, row = p.row + (p.down ? a : 0) - (down ? b : 0), col = p.col + (p.down ? 0 : a) - (down ? 0 : b), hits = fits(w.s, row, col, down); if (hits < 1) continue;
          const H = Math.max(low, row + (down ? w.s.length : 1)) - Math.min(top, row), W = Math.max(right, col + (down ? 1 : w.s.length)) - Math.min(left, col);
          const score = hits * 5 - Math.max(W / shape, H) * 1.6 - (W + H) * .1 + Math.random() * 2;
          if (!pick || score > pick.score) { pick = { row, col, down, score }; hitsBest = hits; }
        }
        if (pick) { put(w, pick.row, pick.col, pick.down); crossings += hitsBest; more = true; } else later.push(w);
      }
      wait = later;
    }
    // First all words, then big squares on paper, then many crossings.
    const cell = Math.min(42, 696 / (right - left), tall / (low - top)), score = done.length * 10000 + cell * 60 + crossings * 25;
    if (score > bestScore) { bestScore = score; best = done.map(p => ({ i: p.i, row: p.row - top, col: p.col - left, down: p.down })); }
  }
  return best;
};

/** Checks a saved grid: every letter must agree with the words. */
const sound = (items: XItem[], lay: Placed[]): boolean => {
  const m = new Map<string, string>();
  return lay.every(p => !!items[p.i] && squares(items[p.i].w).length > 2 && p.row >= 0 && p.col >= 0 && [...squares(items[p.i].w)].every((ch, n) => { const k = at(p, n), old = m.get(k); m.set(k, ch); return !old || old === ch; }));
};
/** A new grid, with a new order for the word bank and new first letters for Version B. */
export const withGrid = (d: CrossDoc): CrossDoc => { const lay = makeGrid(d.items), all = lay.map(p => p.i); return { ...d, lay, bank: shuffle(all), firsts: shuffle(all).slice(0, Math.ceil(all.length / 2)), ent: {} }; };
export const emptyCross = (level: string): CrossDoc => ({ kind: 'crossword', v: 1, level, items: [], lay: [], bank: [], firsts: [], ent: {} });
/** Reads a saved crossword safely. */
export const readCross = (d: any): CrossDoc => {
  const text = (v: any) => typeof v === 'string' ? v : '', nums = (v: any): number[] => Array.isArray(v) ? v.filter(n => Number.isInteger(n)) : [];
  const items: XItem[] = (Array.isArray(d?.items) ? d.items : []).filter((x: any) => x && typeof x.w === 'string').map((x: any) => ({ w: x.w, c: text(x.c), ...(Array.isArray(x.alt) ? { alt: x.alt.filter((a: any) => typeof a === 'string') } : {}) }));
  const lay: Placed[] = (Array.isArray(d?.lay) ? d.lay : []).filter((p: any) => p && [p.i, p.row, p.col].every(Number.isInteger)).map((p: any) => ({ i: p.i, row: p.row, col: p.col, down: !!p.down }));
  const doc: CrossDoc = { kind: 'crossword', v: 1, level: LEVELS.includes(d?.level) ? d.level : 'B1', items, lay, bank: nums(d?.bank), firsts: nums(d?.firsts), ent: d?.ent && typeof d.ent === 'object' ? Object.fromEntries(Object.entries(d.ent).filter(([, v]) => typeof v === 'string')) as Record<string, string> : {} };
  const inGrid = new Set(lay.map(p => p.i)), ok = sound(items, lay) && inGrid.size === lay.length && doc.bank.length === lay.length && doc.bank.every(i => inGrid.has(i)) && doc.firsts.every(i => inGrid.has(i)) && (lay.length > 0 || !items.length);
  return ok ? doc : withGrid(doc);
};
/** What is wrong with a word or its clue, in one line. Empty when all is well. */
export const problem = (d: CrossDoc, i: number): string => {
  const it = d.items[i], s = squares(it.w), c = it.c.trim(); if (!it.w.trim()) return 'Type a word here.';
  if (s.length < 3) return 'Too short for a crossword. Left out.';
  if (d.items.findIndex(x => squares(x.w) === s) < i) return 'This word is on the list twice. Left out.';
  if (!d.lay.some(p => p.i === i)) return s.length > LONGEST ? 'Too long for a crossword. Left out.' : 'This word does not fit with the others. Try New layout.';
  if (!c) return '';
  const spell = (t: string) => ` ${t.split(/[\s,.;:!?()"“”/-]+/).map(squares).filter(Boolean).join(' ')}${s.length > 3 ? '' : ' '}`;   // "apple" is in "two apples", but "cat" is not in "catalogue"
  if (`${spell(c)} `.includes(spell(it.w))) return 'The clue contains the answer.';
  if (d.items.some((x, j) => j < i && x.c.trim().toLowerCase() === c.toLowerCase())) return 'Another word has the same clue.';
  return '';
};
/** How many letters each part of "look forward to" has: (4, 7, 2). */
export const parts = (w: string): string => { const p = w.trim().split(/[\s-]+/).map(x => squares(x).length).filter(Boolean); return p.length > 1 ? ` (${p.join(/-/.test(w) && !/\s/.test(w.trim()) ? '-' : ', ')})` : ''; };

// ── The clues from the AI ───────────────────────────────────────────────────
const EASY: Record<string, string> = {
  A2: 'A2 (elementary): very common words and short, simple sentences',
  B1: 'B1 (intermediate): common everyday words and simple grammar',
  B2: 'B2 (upper intermediate): clear, natural English without rare words',
  C1: 'C1 (advanced): precise, natural English',
};
/** One question for all the words. A short list gets two clues for each word, so "New clue" often needs no
 *  new question. A long list gets one, because the AI functions of the site stop an answer that takes too long. */
export const cluePrompt = (d: CrossDoc, title: string, ask: number[], old: string[] = []): string => {
  const q = (s: string) => JSON.stringify(s.replace(/\s+/g, ' ').trim());
  const two = ask.length <= 12, own = d.items.filter((x, i) => x.c.trim() && !x.alt && !ask.includes(i)).slice(0, 4);
  return `You write definitions for a learner's dictionary. They are the clues of a crossword for adults who learn English. Their level is ${EASY[d.level] || EASY.B1}.
${title.trim() && title.trim() !== 'Crossword' ? `Title of the crossword: ${q(title)}. ` : ''}All its words: ${d.items.map(i => q(i.w)).join(', ')}.

Define these words:
${ask.map((i, n) => `${n + 1}. ${q(d.items[i].w)}`).join('\n')}
${own.length ? `\nThe teacher wrote these clues. Yours are in the same style, and at least as exact:\n${own.map(x => `${q(x.w)}: ${q(x.c)}`).join('\n')}\n` : ''}${old.length ? `\nThe teacher does not want this clue again. Write clearly better ones: ${old.map(q).join(', ')}\n` : ''}
What a good definition does:
- It is exact. First it says what kind of thing the word is (a system, a feeling, a person, an action, a quality), then what makes it different from similar words.
- It gives the whole meaning, also when the word is harder than the level. Being exact comes before being short.
- It uses words that are easier than the word itself, and reads like natural English. 6 to 18 words.
Good: "deadline": "The latest time or date by which you must finish something"
Good: "reluctant": "Not wanting to do something, and slow to do it"
Good: "postpone": "To decide that a planned event will happen at a later time"
Bad: "democracy": "A place where people vote" (it is a system, not a place, and the main idea is missing)

Rules:
${two ? '- Two clues for each word. "a" is the best definition you can write. "b" is a second good definition with other words, or a clear situation that shows the meaning.' : '- One clue for each word: the best definition you can write.'}
- The clue has the same part of speech as the word, as in the examples: "To …" for a verb.
- When a word has more than one meaning, use the one that fits the other words of the crossword.
- Never use the word, a part of it, or a word of the same family in its clue. Two words never have the same clue.
- Same spelling, American or British, as the words in the list. No number of letters.
- Neutral, and right for adults of any country and religion.
Answer with JSON only, with every number: {"clues":[{"n":1,"a":"…"${two ? ',"b":"…"' : ''}}]}`;
};
/** True when a clue gives the answer away: it has the word, or one of the same family. */
const tells = (clue: string, w: string): boolean => w.split(/[\s-]+/).map(squares).filter(p => p.length > 3 || squares(w) === p).some(p => {
  const stem = p.length < 5 ? p : p.slice(0, Math.max(4, Math.ceil(p.length * .6)));
  return clue.split(/[\s-]+/).map(squares).some(x => x.length < 5 || p.length < 5 ? x === p || x === p + 'S' : x.startsWith(stem));
});
/** Reads the answer of the AI. Gives the good clues of each word, in the order of the question. */
export const readClues = (raw: string, words: string[], used: string[]): string[][] => {
  const out: string[][] = words.map(() => []), seen = new Set(used.map(c => c.trim().toLowerCase()));
  let list: any[] = [];
  try { const t = raw.slice(raw.search(/[[{]/), Math.max(raw.lastIndexOf('}'), raw.lastIndexOf(']')) + 1), j = JSON.parse(t); list = Array.isArray(j) ? j : Array.isArray(j?.clues) ? j.clues : []; }
  // An answer that was cut off: the clues that did arrive are still good.
  catch { list = (raw.match(/\{[^{}]*\}/g) || []).flatMap(t => { try { return [JSON.parse(t)]; } catch { return []; } }); }
  for (const x of list) {
    const n = Number(x?.n) - 1; if (!out[n]) continue;
    for (const v of [x.a, x.b]) {
      if (typeof v !== 'string') continue;
      const c = v.replace(/\s+/g, ' ').replace(/\s*\(\d+(?:\s*[,-]\s*\d+)*(?:\s*letters?)?\)\s*$/i, '').replace(/^["“]+|["”]+$/g, '').replace(/([^.])\.$/, '$1').trim();
      if (c.length < 4 || c.length > 160 || tells(c, words[n]) || seen.has(c.toLowerCase())) continue;
      seen.add(c.toLowerCase()); out[n].push(c);
    }
  }
  return out;
};
