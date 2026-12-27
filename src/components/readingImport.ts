// readingImport.ts
// Your own reading with your own questions. This file finds the title, the text, the questions,
// the choices and the answers in what you paste or open. No AI, and it never changes your words.
import type { List, RQ } from './readingText';

/** What was found. n = the number that the question has in your file. */
export interface OwnQ { k: List; n: number; q: RQ; /** Your file gives the answer. */ given: boolean; /** True or false written as choices: what a, b and c are. */ abc?: number[] }
export interface OwnRead { qs: OwnQ[]; /** Lines that are no question, so you can see what was left out. */ left: string[] }

type Sec = List | 'q' | 'key' | 'skip';
const strip = (s: string) => s.replace(/[\u200b\ufeff]/g, '').replace(/[\u00a0\t]/g, ' ').replace(/ {2,}/g, ' ').trim();
const DIR = /^(?:directions?|instructions?)\s*:/i, FORM = /^(?:name|date|class|teacher|student)\b[^.?!]{0,25}[:_].*$/i;
/** A line that opens a new part of the worksheet. */
const sectionOf = (line: string): { sec: Sec; key: boolean; vocab: boolean } | null => {
  const s = line.replace(/^(?:part|section|exercise|task|activity)\s+(?:\d+|[A-Z]|[IVX]+)\s*[:.)–—-]*\s*/i, '').replace(/^[A-Z\d]{1,3}[.)]\s+(?=[A-Z])/, '').trim(), L = s.toLowerCase();
  if (s.length > 95 || /[?]$/.test(s) || !/^[\p{Lu}\d]/u.test(s) || (s.length > 45 && /[,;]$|\b(?:the|a|an|of|and|to|in|is|are|was|were|that|with)$/i.test(s)) || /^\(?[a-e][.)]\s/i.test(s)) return null;
  const vocab = /\b(?:vocab\w*|glossary|word (?:hunt|list|bank))\b|^words? (?:in|from) the text|^find (?:a|the) words?/.test(L), key = /\b(?:answer key|answers? sheet|solutions?)\b|^(?:the )?(?:correct )?answers?\s*:?$|^(?:teacher'?s? )?key\s*:?$/.test(L.replace('’', "'"));
  if (key) return { sec: 'key', key: true, vocab };
  if (/^(?:long|extended|open|essay|written|constructed)[- ]?(?:answer|response|ended)?s?\b.*(?:question|response|answer|guideline|writing)|^essay\b|guidelines? for grading/.test(L)) return { sec: 'lr', key: false, vocab };
  if (/multiple[- ]?choice|choose the (?:best|correct|right) (?:answer|option)|circle the/.test(L)) return { sec: 'mc', key: false, vocab };
  if (/\btrue\b.*\bfalse\b|^t\s*\/\s*f\b/.test(L)) return { sec: 'tf', key: false, vocab };
  if (/^short[- ]?(?:answer|response|question)|^comprehension\b|answer the (?:following )?questions|answer in (?:a few|your own|complete)|^questions?\s*:?$/.test(L)) return { sec: /complete|own/.test(L) ? 'q' : 'sa', key: false, vocab };
  if (vocab) return { sec: 'wd', key: false, vocab };
  if (/^(?:discussion|discuss|after (?:you )?read|speaking|talk with|talk about|conversation|post[- ]?reading|let'?s talk)/.test(L)) return { sec: 'talk', key: false, vocab };
  if (/^(?:matching|gap[- ]?fill|fill in|cloze|put the|order the|sequenc|grammar|writing|homework|crossword|before (?:you )?read|pre[- ]?reading|warm[- ]?up)/.test(L)) return { sec: 'skip', key: false, vocab };
  return null;
};
const NUM = /^(?:\(\s*bonus[^)]*\)\s*|bonus\s*[:.-]?\s*)?(?:q(?:uestion)?\s*)?\(?(\d{1,2})\s*(?:[.):]|[–—-](?=\s))\s*(?:-+>|→|=>)?\s*(?=\S)/i;
const T3 = (s: string): number => /^(?:t|true)$/i.test(s) ? 0 : /^(?:f|false)$/i.test(s) ? 1 : /^(?:ng|n\/g|not given|not mentioned|doesn'?t say)$/i.test(s) ? 2 : -1;

/** Where the questions begin in a whole file. */
export const splitOwn = (raw: string): { title: string; text: string; questions: string } => {
  const L = raw.replace(/\r\n?/g, '\n').split('\n'); 
  // A title of a part has questions under it. A line of the text that only looks like one has not.
  const under = (i: number) => L.slice(i + 1).map(strip).filter(Boolean).slice(0, 5).some(y => NUM.test(y) || /\?$/.test(y));
  let at = L.findIndex((x, i) => i > 0 && !!sectionOf(strip(x)) && under(i));
  if (at < 0) { const q = L.findIndex((x, i) => i > 0 && NUM.test(strip(x)) && strip(x).length < 300 && (/\?/.test(x) || L.slice(i + 1, i + 5).some(y => /^\s*\(?[a-e][.)]\s/i.test(y)))); at = q < 0 ? L.length : q; }
  let dir = false, head = L.slice(0, at).filter(x => { const s = strip(x); if (dir && /^\p{Ll}/u.test(s)) return false; dir = DIR.test(s); return !dir && !(FORM.test(s) && s.length < 90 && /_{3}|:\s*$/.test(s)); }); const first = head.findIndex(x => strip(x)); let title = '';
  if (first >= 0) { const t = strip(head[first]).replace(/^title\s*:\s*/i, ''), body = head.slice(first + 1).some(x => strip(x).length > 80); if (body && t.length < 110 && !/[.!…]$/.test(t)) { title = t.replace(/^(?:non-?fiction |fiction )?reading(?: comprehension)?(?: test| passage| lesson)?\s*[:–—-]\s*/i, '').trim() || t; head = head.slice(first + 1); } }
  return { title: title.slice(0, 80), text: head.join('\n').replace(/\n{3,}/g, '\n\n').trim(), questions: L.slice(at).join('\n').trim() };
};

/** "a. one b. two c. three", on one line or on several. Only when the letters follow each other. */
const choices = (s: string): { t: string; o: string[] } | null => {
  const marks = [...s.matchAll(/(^|\s)\(?([A-Ea-e])[.)]\s+/g)].map(m => ({ i: m.index! + m[1].length, end: m.index! + m[0].length, l: m[2].toLowerCase(), up: m[2] !== m[2].toLowerCase() }));
  for (const a of marks.filter(m => m.l === 'a')) {
    const run = [a]; for (const l of 'bcde') { const n = marks.find(m => m.l === l && m.i > run[run.length - 1].i && m.up === a.up); if (!n) break; run.push(n); }
    if (run.length > 1) return { t: strip(s.slice(0, a.i)), o: run.map((m, n) => strip(s.slice(m.end, run[n + 1]?.i ?? s.length).replace(/\s+/g, ' '))) };
  }
  return null;
};

interface Raw { sec: Sec; n: number; body: string; /** Your file gives it no number. */ free?: boolean }
interface Key { sec: List | ''; n: number; v: string }

/** Finds the questions and the answers. */
export const readOwn = (raw: string): OwnRead => {
  const L = raw.replace(/\r\n?/g, '\n').split('\n').map(strip), items: Raw[] = [], keys: Key[] = [], left: string[] = []; let sec: Sec = 'q', inKey = false, keySec: List | '' = '', cur: Raw | null = null, curKey: Key | null = null, blank = false, dir = false;
  for (const x of L) {
    const s = x.replace(/_{4,}/g, ' ').trim(); if (!s) { blank = true; dir = false; continue; } const gap = blank; blank = false; if (dir && /^[\p{Ll}]/u.test(s)) continue; dir = DIR.test(s); if (dir || (FORM.test(s) && /_{3}/.test(x))) continue;
    // Answers in one line: "Answers: 1 B, 2 C, 3 True"
    const flat = s.replace(/^(?:teacher'?s? )?(?:the )?(?:answer key|answers?|key)\s*:\s*/i, ''), many = [...flat.matchAll(/(?:^|[\s,;|])(\d{1,2})\s*[.):=–—-]?\s*(not given|true|false|ng|[a-e]|t|f)(?=$|[\s,;|.])/gi)];
    if ((many.length > 2 || (many.length > 0 && (flat !== s || inKey))) && many.map(m => m[0]).join('').replace(/\W/g, '').length > flat.replace(/\W/g, '').length * .8) { many.forEach(m => keys.push({ sec: keySec, n: +m[1], v: m[2] })); cur = null; curKey = null; continue; }
    const h = NUM.test(s) && !/multiple|true|vocab|answer key/i.test(s) ? null : sectionOf(s.replace(/:$/, ''));
    if (h) {
      cur = null; curKey = null;
      if (h.key) { inKey = true; keySec = h.vocab ? 'wd' : ''; continue; }
      if (inKey && h.sec !== 'q' && h.sec !== 'skip' && (!h.vocab || items.some(i => i.sec === 'wd'))) { keySec = h.sec as List; continue; }   // "Multiple Choice:" inside the answer key
      inKey = false; sec = h.sec; continue;
    }
    if (inKey) {
      const lr = s.match(/^[^\p{L}\p{N}]{0,4}(?:lr|long(?: response| answer)?|q(?:uestion)?)\s*(\d{1,2})\s*[:.)–—-]\s*/iu), m = lr || s.replace(/^[•*·]\s*/, '').match(NUM); const body = lr ? s.slice(lr[0].length) : m ? s.replace(/^[•*·]\s*/, '').slice(m[0].length) : s.replace(/^[•*·-]\s*/, '');
      if (m) { curKey = { sec: lr && /^\P{L}*l/iu.test(lr[0]) ? 'lr' : keySec, n: +m[1], v: body.trim() }; keys.push(curKey); } else if (curKey) curKey.v += ` ${body}`; continue;
    }
    if (sec === 'skip') { left.push(s); continue; }
    const m = s.match(NUM), opt = /^\(?[A-Ea-e][.)]\s/.test(s);
    // "1." opens a question. Inside the choices, "a." never does.
    if (m && !opt) { cur = { sec, n: +m[1], body: s.slice(m[0].length) }; items.push(cur); }
    else if (cur?.free && /\?$/.test(s) && /^[\p{Lu}"“]/u.test(s)) { cur = { sec, n: cur.n + 1, body: s, free: true }; items.push(cur); }
    else if (cur && (opt || !gap || /^answer\s*:/i.test(s))) cur.body += `\n${s}`;
    else if (cur && gap && /^[a-z(]/.test(s)) cur.body += ` ${s}`;
    else if (/\?$/.test(s) && s.length < 300) { cur = { sec, n: (items.filter(i => i.sec === sec).pop()?.n || 0) + 1, body: s, free: true }; items.push(cur); }   // a question without a number
    else { left.push(s); cur = null; }
  }
  const qs: OwnQ[] = [];
  for (const it of items) {
    let body = it.body, given = ''; const own = body.match(/(?:^|\s)\(?(?:correct )?(?:answer|ans)\s*[:=]\s*([\s\S]+?)\)?$/i); if (own) { given = strip(own[1].replace(/\s+/g, ' ')); body = body.slice(0, own.index); }
    const c = it.sec === 'wd' || it.sec === 'lr' || it.sec === 'talk' ? null : choices(body); let k: List, q: RQ, abc: number[] | undefined, t = strip((c ? c.t : body).replace(/\s*\n\s*/g, ' '));
    if (c && c.o.length <= 3 && c.o.every(o => T3(o.replace(/\.$/, '')) >= 0)) { k = 'tf'; const as = abc = c.o.map(o => T3(o.replace(/\.$/, ''))), a = /^[a-e]$/i.test(given) ? as['abcde'.indexOf(given.toLowerCase())] : T3(given); given = a >= 0 ? ['T', 'F', 'NG'][a] : ''; q = { t }; }
    else if (c) { k = 'mc'; q = { t, o: c.o }; }
    else {
      const end = t.match(/\s*\(?\b(true|false|not given|T|F|NG)\)?\s*$/), slash = t.match(/\s*\(?(?:T|True)\s*\/\s*(?:F|False)(?:\s*\/\s*(?:NG|Not given))?\)?\s*$/i); let stated = it.sec === 'tf';
      if (slash) { stated = true; t = t.slice(0, slash.index).trim(); } else if (it.sec === 'tf' && end && /[.!?"”]\s*\(?\b(?:true|false|not given|T|F|NG)\)?\s*$/.test(t)) { given ||= end[1]; t = t.slice(0, end.index).trim(); }
      k = stated ? 'tf' : it.sec === 'q' || it.sec === 'mc' ? 'sa' : it.sec as List; q = { t };
      if (k === 'wd') q.t = t = t.replace(/^(?:-+>|→)?\s*find (?:the|a) (?:bold(?:ed)? )?word (?:in the text )?(?:that|which) means:?\s*/i, '').trim();
      if (k === 'sa' && /\?\s+\S/.test(t) && !given) { const p = t.lastIndexOf('?') + 1, a = strip(t.slice(p)); if (a.length < 120 && !/\?/.test(a) && !/^\(/.test(a) && it.body.includes('\n')) { given = a; q.t = t = t.slice(0, p); } }
    }
    if (!t || t.length < 3) continue; qs.push({ k, n: it.n, q, given: false, ...(abc ? { abc } : {}) }); if (given) keys.push({ sec: k, n: it.n, v: given });
  }
  // The answers go to their questions: by the name of the part, or by the number and the kind of answer.
  const same = (a: List, b: List | '') => a === b || (a === 'sa' && b === 'lr') || (a === 'lr' && b === 'sa');
  for (const key of keys) {
    const v = strip(key.v), letter = /^\(?([A-Ea-e])\)?(?:[.):\s].*)?$/.exec(v)?.[1]?.toLowerCase(), t3 = T3(v.replace(/[.\s]+$/, '')), fits = (x: OwnQ) => x.k === 'mc' ? !!letter && 'abcde'.indexOf(letter) < x.q.o!.length : x.k === 'tf' ? t3 >= 0 && !(x.abc && /^[a-c]$/i.test(v)) || !!x.abc && !!letter && 'abc'.indexOf(letter) < x.abc.length : x.k !== 'talk' && !(letter && v.length < 2);
    const x = qs.find(x => !x.given && x.n === key.n && same(x.k, key.sec) && fits(x)) || (key.sec ? undefined : qs.find(x => !x.given && x.n === key.n && fits(x))); if (!x) continue;
    if (x.k === 'mc') x.q.a = 'abcde'.indexOf(letter!); else if (x.k === 'tf') x.q.a = x.abc && /^[a-c]$/i.test(v.replace(/\.$/, '')) ? x.abc['abc'.indexOf(letter!)] : t3; else x.q.s = x.k === 'wd' ? v.replace(/\s*[(\[–—-]\s*(?:paragraph|par\.?|para\.?|line)\s*\d+.*$/i, '').replace(/\.$/, '') : v; x.given = true;
  }
  return { qs, left };
};
