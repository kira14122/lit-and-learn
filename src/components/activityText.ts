// activityText.ts
// The thinking behind the gap-fill and the speaking and writing pages: words, gaps,
// the verb in brackets, and what the AI is asked. Everything except the AI part is done on your computer.
import { shuffle } from './crosswordGrid';

// ── Gap-fill ────────────────────────────────────────────────────────────────
/** A gap: where it starts and ends in the text, and the word in brackets after it. c = you decided about its capital letter in the bank. */
export interface Gap { a: number; b: number; h: string; c?: boolean }
/** What helps the class: a word bank, a word in brackets such as (go), or nothing. */
export type Help = 'bank' | 'hint' | 'none';
export interface GapDoc { kind: 'gapfill'; v: 1; text: string; gaps: Gap[]; help: Help; extra: string; bank: { w: string; x?: 1 }[]; ent: Record<string, string> }
export const MAX_TEXT = 7000;
export const emptyGap = (): GapDoc => ({ kind: 'gapfill', v: 1, text: '', gaps: [], help: 'bank', extra: '', bank: [], ent: {} });

// 1,500 and 7:30 are one word, and so are didn't and check-in.
const WORD = /\d+(?:[.,:]\d+)+\p{L}*|[\p{L}\p{N}\p{M}]+(?:['’\-][\p{L}\p{N}\p{M}]+)*/gu;
export interface Tok { t: string; a: number; w: boolean }
/** The text in paragraphs, and each paragraph in words and what stands between them. */
export const paragraphs = (text: string): Tok[][] => {
  const out: Tok[][] = [];
  for (const m of text.matchAll(/[^\n]+/g)) {
    if (!m[0].trim()) continue; const p: Tok[] = [], s = m[0], from = m.index!; let i = 0;
    for (const w of s.matchAll(WORD)) { if (w.index! > i) p.push({ t: s.slice(i, w.index), a: from + i, w: false }); p.push({ t: w[0], a: from + w.index!, w: true }); i = w.index! + w[0].length; }
    if (i < s.length) p.push({ t: s.slice(i), a: from + i, w: false }); out.push(p);
  }
  return out;
};
export const said = (d: { text: string }, g: { a: number; b: number }): string => d.text.slice(g.a, g.b);
/** True for the first word of a sentence. Its capital letter would give the answer away in the bank. */
const starts = (text: string, a: number): boolean => { const b = text.slice(0, a).replace(/["“”'‘’(\s]+$/, m => m.includes('\n') ? '\n' : ''); return !b || /[.!?…\n]$/.test(b); };
const ALWAYS = /^(?:(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)days?|January|February|April|June|July|August|September|October|November|December|English|American|British|Christmas|Easter|Mrs?|Ms|Dr)\b/;
/** Does this gap keep its capital letter in the bank? Null when there is nothing to decide. */
export const capital = (d: { text: string }, g: Gap): boolean | null => {
  const s = said(d, g); if (!/^\p{Lu}/u.test(s) || !starts(d.text, g.a) || /^I(?:\b|['’])/.test(s) || /^\p{Lu}{2}/u.test(s)) return null;
  if (g.c !== undefined) return g.c; if (ALWAYS.test(s)) return true;
  // A name keeps its capital letter when the text also has it in the middle of a sentence.
  const first = s.match(WORD)?.[0] || s, again = [...d.text.matchAll(WORD)].some(m => m[0] === first && m.index !== g.a && !starts(d.text, m.index!));
  return again;
};
export const bankWord = (d: { text: string }, g: Gap): string => { const s = said(d, g); return capital(d, g) === false ? s[0].toLowerCase() + s.slice(1) : s; };
export const extras = (d: { extra: string }): string[] => [...new Set(d.extra.split(/[,;\n]/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean))].slice(0, 20);
/** Keeps the bank as it is, takes out what is gone, and puts new words in a place of chance. */
export const rebank = (d: GapDoc, mix = false): GapDoc => {
  const want: { w: string; x?: 1 }[] = [...d.gaps.map(g => ({ w: bankWord(d, g) })), ...extras(d).map(w => ({ w, x: 1 as const }))], left = [...want], bank: typeof want = [];
  if (mix) return { ...d, bank: shuffle(want) };
  for (const o of d.bank) { const i = left.findIndex(x => x.w === o.w && !!x.x === !!o.x); if (i >= 0) bank.push(...left.splice(i, 1)); }
  for (const n of left) bank.splice(Math.floor(Math.random() * (bank.length + 1)), 0, n);
  return { ...d, bank };
};
/** Makes one gap from a to b. Gaps that touch it go away. */
export const addGap = (d: GapDoc, a: number, b: number): GapDoc => rebank({ ...d, gaps: [...d.gaps.filter(g => g.b <= a || g.a >= b), { a, b, h: baseForm(d.text.slice(a, b)) }].sort((x, y) => x.a - y.a), ent: {} });
export const dropGap = (d: GapDoc, i: number): GapDoc => rebank({ ...d, gaps: d.gaps.filter((_, n) => n !== i), ent: {} });
/** You change the text, and the gaps stay on their words. A gap goes only when its own words change. */
export const newText = (d: GapDoc, text: string): GapDoc => {
  const old = d.text; if (text === old) return d; let p = 0, s = 0; const max = Math.min(old.length, text.length);
  while (p < max && old[p] === text[p]) p++;
  while (s < max - p && old[old.length - 1 - s] === text[text.length - 1 - s]) s++;
  const by = text.length - old.length, gaps: Gap[] = [], letter = (c?: string) => !!c && /[\p{L}\p{N}]/u.test(c);
  for (const g of d.gaps) {
    const n = g.b <= p ? g : g.a >= old.length - s ? { ...g, a: g.a + by, b: g.b + by } : null;
    if (n && text.slice(n.a, n.b) === old.slice(g.a, g.b) && !letter(text[n.a - 1]) && !letter(text[n.b])) gaps.push(n);
  }
  return rebank({ ...d, text, gaps, ent: {} });
};
/** A text from a PDF has a new line at the end of every printed line. This makes whole paragraphs of it again. */
export const unwrap = (raw: string): string => {
  // The Copy button of an AI chat gives signs such as # and ** with the text.
  const plain = raw.replace(/^[ \t]*#{1,6}[ \t]+/gm, '').replace(/^[ \t]*(?:-{3,}|\*{3,})[ \t]*$/gm, '').replace(/\*\*(?=\S)([^*\n]*?\S)\*\*/g, '$1').replace(/(^|[\s(“"])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?=[\s.,;:!?)”"]|$)/gm, '$1$2');
  const t = plain.normalize('NFC').replace(/[ﬀ-ﬄ]/g, c => ['ff', 'fi', 'fl', 'ffi', 'ffl'][c.charCodeAt(0) - 0xfb00]).replace(/[\u200b\ufeff]/g, '').replace(/\r\n?/g, '\n').replace(/[\u00a0\t]/g, ' ').replace(/\u00ad/g, '').replace(/ +\n/g, '\n').replace(/\n{3,}/g, '\n\n'), blank = /\n\n/.test(t.trim()), L = t.split('\n'); let out = L[0] || '';
  // A page that cuts its words has many lines with a hyphen at the end. One alone is a real hyphen: forward-thinking.
  const cut = L.filter((x, i) => /\p{L}-$/u.test(x) && /^\p{Ll}/u.test(L[i + 1] || '')).length / L.length > .05;
  for (let i = 1; i < L.length; i++) {
    const a = L[i - 1], b = L[i], long = a.trim().length > 30, talk = /^\s*(?:[-–—•*]|\d{1,2}[.)]|\p{Lu}[\p{L} ]{0,14}:)/u.test(b);
    if (/\p{L}-$/u.test(a) && /^\p{Ll}/u.test(b)) out = (cut ? out.slice(0, -1) : out) + b;
    else if (!a.trim() || !b.trim() || !long || talk) out += '\n' + b;
    else if (!/[.!?:;"”’)]$/.test(a.trim()) || blank) out += ' ' + b.trimStart();
    else out += '\n' + b;
  }
  return out.replace(/ {2,}/g, ' ').trim();
};
/** The answer of the class and the right answer, made equal where only the writing is different: don't, do not. */
const same = (s: string): string => s.toLowerCase().replace(/[‘’`]/g, "'").replace(/\bwon't\b/g, 'will not').replace(/\bcan't\b/g, 'can not').replace(/\bcannot\b/g, 'can not').replace(/n't\b/g, ' not').replace(/'ve\b/g, ' have').replace(/'ll\b/g, ' will').replace(/'re\b/g, ' are').replace(/'m\b/g, ' am').replace(/[\s-]+/g, ' ').trim();
export const rightWord = (a: string, b: string): boolean => same(a) === same(b);

// The verb for the brackets: "went" gives "go", "has not finished" gives "not finish".
const ODD: Record<string, string> = {};
('be:am,is,are,was,were,been,being|have:has,had,having|do:does,did,done|go:goes,went,gone|say:said|make:made|take:took,taken|come:came|see:saw,seen|get:got,gotten,getting|know:knew,known|think:thought|give:gave,given|find:found|tell:told|become:became|leave:left|feel:felt|put:putting|bring:brought|begin:began,begun|keep:kept|hold:held|write:wrote,written|stand:stood|hear:heard|let:letting|mean:meant|set:setting|meet:met|run:ran|pay:paid|sit:sat|speak:spoke,spoken|lie:lying|lead:led|read:|grow:grew,grown|lose:lost|fall:fell,fallen|send:sent|build:built|understand:understood|draw:drew,drawn|break:broke,broken|spend:spent|cut:cutting|rise:rose,risen|drive:drove,driven|buy:bought|wear:wore,worn|choose:chose,chosen|eat:ate,eaten|teach:taught|catch:caught|sell:sold|sleep:slept|win:won|fly:flew,flown|forget:forgot,forgotten|forgive:forgave,forgiven|sing:sang,sung|swim:swam,swum|drink:drank,drunk|ring:rang,rung|throw:threw,thrown|fight:fought|hide:hid,hidden|steal:stole,stolen|wake:woke,woken|ride:rode,ridden|shake:shook,shaken|show:shown|hit:hitting|hurt:|cost:|shut:shutting|quit:quitting|bite:bit,bitten|blow:blew,blown|freeze:froze,frozen|dream:dreamt|learn:learnt|burn:burnt|hang:hung|shoot:shot|stick:stuck|dig:dug|feed:fed|lay:laid|lend:lent|light:lit|seek:sought|shine:shone|sweep:swept|swear:swore,sworn|tear:tore,torn|bend:bent|deal:dealt|die:dying|tie:tying|agree:agreed,agreeing|see:seeing|create:created,creating|arrange:arranging|change:changing|challenge:challenging|open:|visit:|happen:|listen:|offer:|enter:|answer:|remember:|discover:|consider:|develop:|travel:travelled,travelling,traveled,traveling|focus:|need:|help:|use:|decide:|believe:|receive:|promise:|practise:|practice:|notice:|continue:|argue:|prepare:|compare:|repair:|explore:|require:|store:|share:|care:|explain:|complain:|contain:|remain:|train:|wait:|speed:|succeed:|wash:|pass:|miss:|discuss:|guess:|press:|call:|tell:|fill:|spell:|smell:|pull:|roll:|add:|end:|depend:|want:|ask:|start:|control:controlled,controlling|cancel:cancelled,cancelling|return:|turn:|order:|gather:|cover:|suffer:|deliver:|wonder:|recover:|collect:|finish:').split('|').forEach(v => { const [base, f] = v.split(':'); ODD[base] ??= base; f.split(',').forEach(x => { if (x) ODD[x] = base; }); });
// Verbs that lose their -e before -ed and -ing.
'invite describe complete encourage manage ignore excite unite include improve provide produce reduce introduce increase cause raise reserve behave hate taste waste save solve serve observe imagine examine damage charge force dance place replace face advise revise exercise advertise apologize apologise realize realise recognize recognise organize organise vote note quote promote escape hope type wipe shape update celebrate educate communicate locate translate donate estimate calculate concentrate cooperate illustrate graduate separate operate generate rate state date relate pollute contribute distribute compete delete invade persuade divide slide decorate inspire hire retire admire fire stare scare ensure measure injure cure figure capture picture manufacture score bore restore analyse analyze replace achieve involve deserve move remove approve prove love live close lose choose please increase purchase chase erase surprise compromise announce pronounce balance influence experience notice reduce advance finance bake smoke joke poke like bike hike strike smile file pile while handle struggle juggle settle bottle battle sample double trouble couple tackle circle recycle cycle engage arrange exchange judge bridge urge merge emerge oblige trade fade grade guide hide ride wide behave carve starve survive revive drive arrive'.split(' ').forEach(v => { ODD[v] ??= v; });
const AUX = new Set('am is are was were be been being have has had having do does did will would shall should can could may might must to going used already just never always ever still also'.split(' '));
const base1 = (w: string): string => {
  const s = w.toLowerCase(); if (ODD[s]) return ODD[s];
  const m = s.match(/^(.{2,}?)(ied|ing|ed)$/);
  if (m) {
    const r = m[1]; if (m[2] === 'ied') return r + 'y'; if (ODD[r]) return r; if (ODD[r + 'e']) return r + 'e';
    if (!/[aeiouy]/.test(r)) return s;   // bring, red
    if (/([^aeiouslz])\1$/.test(r)) return r.slice(0, -1);
    if (/^[^aeiou]*[aeiou][^aeiouwxy]$/.test(r) || /(?:[vcu]|[^aeiou]at|[aeiou]z|iv|[bcdfgkptz]l|dg|rg|[aeiou]s|[^aeiou][aeiou]r|id|[^aeiou]in)$/.test(r) && !/(?:er|or|en|on|et|it)$/.test(r)) return r + 'e';
    return r;
  }
  if (/[^aeiou]ies$/.test(s)) return s.slice(0, -3) + 'y'; if (/(?:ss|x|zz|ch|sh|o)es$/.test(s)) return s.slice(0, -2); if (/[^su]s$/.test(s) && s.length > 3) return s.slice(0, -1);
  return s;
};
export const baseForm = (t: string): string => {
  const w: string[] = t.toLowerCase().replace(/[‘’`]/g, "'").replace(/won't/g, 'will not').replace(/can't|cannot/g, 'can not').replace(/n't/g, ' not').replace(/'(?:ve|ll|re|m|s|d)\b/g, ' ').match(WORD) || [];
  const no = w.includes('not'), main = w.filter(x => x !== 'not' && !AUX.has(x)), v = main[0] || w.filter(x => x !== 'not').at(-1) || '';
  return `${no ? 'not ' : ''}${[v && base1(v), ...main.slice(1)].filter(Boolean).join(' ')}`;
};
const str = (v: any): string => typeof v === 'string' ? v : '';
/** Reads a saved gap-fill safely. */
export const readGap = (x: any): GapDoc => {
  const text = str(x?.text); let end = 0;
  const gaps: Gap[] = (Array.isArray(x?.gaps) ? x.gaps : []).filter((g: any) => Number.isInteger(g?.a) && Number.isInteger(g?.b) && g.a >= 0 && g.b > g.a && g.b <= text.length).sort((p: Gap, q: Gap) => p.a - q.a).filter((g: Gap) => { const ok = g.a >= end; if (ok) end = g.b; return ok; }).map((g: any) => ({ a: g.a, b: g.b, h: str(g.h), ...(typeof g.c === 'boolean' ? { c: g.c } : {}) }));
  const d: GapDoc = { kind: 'gapfill', v: 1, text, gaps, help: ['hint', 'none'].includes(x?.help) ? x.help : 'bank', extra: str(x?.extra), bank: (Array.isArray(x?.bank) ? x.bank : []).filter((b: any) => typeof b?.w === 'string').map((b: any) => b.x ? { w: b.w, x: 1 } : { w: b.w }), ent: x?.ent && typeof x.ent === 'object' ? Object.fromEntries(Object.entries(x.ent).filter(([k, v]) => typeof v === 'string' && +k < gaps.length)) as Record<string, string> : {} };
  return rebank(d);
};

// ── Speaking and writing ────────────────────────────────────────────────────
/** A question or a task. s = the start of an answer, b = you put it in Version B, or took it out. */
export interface Ask { t: string; s: string; b?: boolean }
export interface TalkDoc { kind: 'talk'; v: 1; level: string; words: string; qs: Ask[]; ts: Ask[]; more: { qs: Ask[]; ts: Ask[] } }
export const QUESTIONS = 8, TASKS = 2, IN_B = 4;
/** Until you choose yourself, Version B has the first questions and the first task. */
export const inB = (q: Ask, i: number, task: boolean): boolean => q.b ?? i < (task ? 1 : IN_B);
export const emptyTalk = (level = 'B1'): TalkDoc => ({ kind: 'talk', v: 1, level, words: '', qs: [], ts: [], more: { qs: [], ts: [] } });
export const wordsOf = (d: { words: string }): string[] => [...new Set(d.words.split(/[,;\n]/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean))].slice(0, 40);
export const readTalk = (x: any): TalkDoc => {
  const list = (v: any): Ask[] => (Array.isArray(v) ? v : []).filter((q: any) => typeof q?.t === 'string').map((q: any) => ({ t: q.t, s: str(q.s), ...(typeof q.b === 'boolean' ? { b: q.b } : {}) }));
  return { kind: 'talk', v: 1, level: ['A2', 'B1', 'B2', 'C1'].includes(x?.level) ? x.level : 'B1', words: str(x?.words), qs: list(x?.qs), ts: list(x?.ts), more: { qs: list(x?.more?.qs), ts: list(x?.more?.ts) } };
};
const LEVEL: Record<string, string> = { A2: 'A2 (elementary). Very common words, short simple sentences', B1: 'B1 (intermediate). Common everyday words, clear sentences', B2: 'B2 (upper intermediate). Natural English, more abstract ideas', C1: 'C1 (advanced). Precise, natural English and complex ideas' };
/** nq questions and nt writing tasks, and none of the ones you already have. */
export const talkPrompt = (d: TalkDoc, title: string, nq: number, nt: number): string => {
  const q = (s: string) => JSON.stringify(s.replace(/\s+/g, ' ').trim()), have = [...d.qs, ...d.ts, ...d.more.qs, ...d.more.ts].map(x => x.t).filter(t => t.trim()).slice(0, 30), words = wordsOf(d);
  return `You help a teacher of English. The class is adults from many countries. Their level is ${LEVEL[d.level] || LEVEL.B1}.
${title.trim() ? `Topic: ${q(title)}\n` : ''}${words.length ? `Words of the lesson: ${words.map(q).join(', ')}\n` : ''}
Write ${[nq ? `${nq} discussion ${nq === 1 ? 'question' : 'questions'}` : '', nt ? `${nt} short writing ${nt === 1 ? 'task' : 'tasks'}` : ''].filter(Boolean).join(' and ')} for this topic${words.length ? ' that make the class use the words' : ''}.
${nq ? `
A good question:
- Two people can talk about it for two minutes. There is more than one possible answer, and never only yes or no.
- It asks for opinions, reasons, comparisons, solutions or advice about the topic in general.
- ${words.length ? 'It has one or two of the words in it, in a natural way. Different questions use different words.' : 'The questions look at different sides of the topic.'}
- One sentence, or two short ones. The grammar of the question is correct and natural.
Good: "Why do many people throw away things that still work?"
Good: "What can a company do to keep good employees?"
Bad: "Do you like your job?" (yes or no, and personal)
` : ''}${nt ? `
A good writing task: it says what to write (an email, a review, a short text, instructions, a notice), who reads it, what it must contain, and how many words (60 to 120 for this level).
` : ''}
For everybody in the class to feel comfortable, never ask about a person's own family, money, health, body, religion, politics, age, love life, past in their country, papers or immigration, and do not write about war, crime, death, alcohol or drugs.
"s" is the start of an answer that helps a slower student: 4 to 10 words, ending with "…". Example: "I think people throw things away because …" For a writing task it is the first words of the text.
${have.length ? `The teacher already has these. Write different ones: ${have.map(q).join(', ').slice(0, 5000)}\n` : ''}Use the same spelling, American or British, as the words above.
Answer with JSON only: {${[nq ? '"questions":[{"t":"…","s":"…"}]' : '', nt ? '"tasks":[{"t":"…","s":"…"}]' : ''].filter(Boolean).join(',')}}`;
};
const PRIVATE = /\b(?:religio\w*|church|mosque|pray\w*|politic\w*|president|elections?|immigra\w*|visas?|refugee\w*|deport\w*|asylum|salary|debts?|divorc\w*|girlfriend|boyfriend|sex\w*|pregnan\w*|abortion|suicid\w*|murder\w*|racis\w*|terroris\w*)\b|\byour (?:own )?(?:income|weight|age|illness|disease|marriage|husband|wife|ex)\b/i;
/** Reads the answer of the AI and leaves out what is empty, double or too private for a class. */
export const readAsks = (raw: string, have: string[], words: string[] = []): { qs: Ask[]; ts: Ask[] } => {
  let j: any = null; const seen = new Set(have.map(t => t.trim().toLowerCase())), topic = words.join(' ');
  try { j = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)); }
  catch { // An answer that was cut off: take the parts that did arrive.
    const cut = raw.search(/"tasks"\s*:/), some = (s: string) => (s.match(/\{[^{}]*\}/g) || []).flatMap(t => { try { return [JSON.parse(t)]; } catch { return []; } }); j = { questions: some(cut < 0 ? raw : raw.slice(0, cut)), tasks: cut < 0 ? [] : some(raw.slice(cut)) };
  }
  const list = (v: any, max: number): Ask[] => (Array.isArray(v) ? v : []).flatMap((x: any) => {
    const t = str(typeof x === 'string' ? x : x?.t).replace(/\s+/g, ' ').replace(/^\s*\d+[.)]\s*/, '').trim(), s = str(x?.s).replace(/\s+/g, ' ').replace(/\s*(?:\.{2,}|…|_+)\s*$/, '').trim(), bad = t.match(PRIVATE);
    if (t.length < 12 || t.length > max || seen.has(t.toLowerCase()) || (bad && !new RegExp(`\\b${bad[0].split(' ').pop()}`, 'i').test(topic))) return [];
    seen.add(t.toLowerCase()); return [{ t, s: s ? `${s} …` : '' }];
  });
  return { qs: list(j?.questions, 240), ts: list(j?.tasks, 420) };
};
