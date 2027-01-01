// guidedPaper.ts
// The printed worksheets of a grammar or vocabulary lesson: US Letter, black and white, one sheet printed on both sides.
// The same code draws the preview on the screen and the pages that go to the printer.
import { PAPER_H, PAPER_W } from './crosswordPaper';
import { cellsOf, plainOf, ready, sentence, sheetName, timeSvg, timeWord, WHICH, wholeOf, wordOf } from './guidedLesson';
import type { Cell, GuidedDoc, Ready, Which } from './guidedLesson';

export type GuidedSheet = 'd' | 'p' | 's' | 'l' | 'sl' | 'dk' | 'pk';
/** What you can print of this lesson. */
export const sheetsOf = (d: GuidedDoc): [GuidedSheet, string][] => ([['d', 'Guided discovery'], ['p', sheetName(d.kind, 'p')], ['s', 'Speaking'], ['l', 'Word list'], ...(d.s.length && d.l.length ? [['sl', 'Speaking and word list together']] : []), ['dk', 'Discovery answers'], ['pk', d.kind === 'vocab' ? 'Answers' : 'Practice answers']] as [GuidedSheet, string][]).filter(x => d[x[0][0] as Which].length);
export const GUIDED_FONTS = 'https://fonts.googleapis.com/css2?family=Carlito:ital,wght@0,400;0,700;1,400;1,700&family=Inter:wght@500;600;700&display=swap';
const BODY = "Carlito, Calibri, 'Segoe UI', sans-serif", HEAD = 'Inter, Arial, sans-serif';

/** What the paper and the TV share. */
export const GUIDED_CSS = `
.gl.gl.gl.gl.gl, .gl.gl.gl.gl.gl * { font-family: ${BODY} !important; } .gl.gl.gl.gl.gl :is(h1, h2, h2 *, th, .rl > b, .ip, svg text, .kd) { font-family: ${HEAD} !important; }
.gl { color: #111; font-weight: 400; } .gl *, .gl *::before { box-sizing: border-box; } .gl b { font-weight: 700; } .gl p, .gl ol, .gl ul { margin: 0; padding: 0; } .gl h2 { display: flex; align-items: center; gap: .65em; margin: 0; padding-bottom: .28em; border-bottom: .1em solid #111; font-weight: 700; letter-spacing: -.01em; line-height: 1.2; } .gl h2 > span { flex: none; padding: .32em .7em; border-radius: .4em; background: #111; color: #fff; font-size: .62em; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; white-space: nowrap; }
.gl .sy, .gl .hp { border: 1.5px solid #111; border-radius: .45em; padding: .45em .9em; } .gl .sy.tk { display: grid; grid-template-columns: auto minmax(0,1fr); gap: .12em 1em; } .gl .sy p + p { margin-top: .2em; } .gl .hr { display: grid; grid-template-columns: auto minmax(0,1fr); gap: 1em; } .gl .hr > div { text-wrap: balance; } .gl .hr > div > span { display: inline-block; margin-right: 1.5em; } .gl .hr > div > span:last-child { margin-right: 0; } .gl .hp { border-style: dashed; padding: .32em .7em; } .gl .no { padding-left: .7em; border-left: 3px solid #111; } .gl .no em { font-weight: 700; } .gl .nw { white-space: nowrap; }
.gl .rl { display: grid; grid-template-columns: auto minmax(0,1fr); gap: .9em; align-items: baseline; border: 1.5px solid #111; border-left-width: .4em; border-radius: 0 .45em .45em 0; padding: .42em .9em; } .gl .rl > b { font-size: .78em; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; } .gl .rl > div { display: grid; gap: .28em; }
.gl table { width: 100%; border: 1.5px solid #111; border-radius: .45em; border-spacing: 0; border-collapse: separate; } .gl td, .gl th { padding: .3em .8em; text-align: left; vertical-align: middle; } .gl th { border-bottom: 1.5px solid #111; font-size: .82em; font-weight: 600; } .gl tr + tr > td { border-top: 1px solid #111; } .gl td + td, .gl th + th { border-left: 1px solid #111; } .gl td.f { width: 1%; font-weight: 700; white-space: nowrap; }
.gl .ps { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: .5em 1.4em; } .gl .ps > div { display: grid; grid-template-columns: auto minmax(0,1fr); align-items: center; gap: .7em; font-weight: 700; } .gl .ps svg { display: block; width: 100%; height: auto; }
.gl .qs { display: grid; list-style: none; counter-reset: n; align-content: start; } .gl .qs > li { position: relative; padding-left: 1.6em; counter-increment: n; } .gl .qs > li::before { content: counter(n) '.'; position: absolute; left: 0; font-weight: 700; } .gl .ls { display: grid; padding-left: 1.3em; list-style: disc; align-content: start; } .gl .ls.ab { padding-left: .2em; list-style: none; }
.gl .mt { display: grid; grid-template-columns: 1.12fr 1fr; gap: 1.6em; } .gl .mt > .ab { counter-reset: n; } .gl .mt > .ab > li::before { content: counter(n, lower-alpha) '.'; } .gl .wr > li { display: flex; align-items: flex-end; gap: .5em; } .gl .wr > li > i { flex: 1; min-width: 30%; border-bottom: 1.4px solid #111; }
.gl .nn { margin-right: .2em; font-size: .8em; font-weight: 700; }
.gl .gst { table-layout: fixed; } .gl .gst td { border-top: 0; vertical-align: top; } .gl .gst tr + tr > td { border-top: 0; } .gl .wl td { vertical-align: top; } .gl .wl td:first-child { width: 1%; font-weight: 700; white-space: nowrap; } .gl .wl td:last-child { font-style: italic; }
`;
/** Only for the paper. */
export const GUIDED_PAPER = `${GUIDED_CSS}
.cp.gl, .cp.gl * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.cp.gl { width: ${PAPER_W}px; height: ${PAPER_H}px; padding: 38px 58px 26px !important; display: grid; grid-template-rows: auto minmax(0,1fr) auto; line-height: 1.36; background: #fff; overflow: hidden; } .cp.gl > header { display: grid; grid-template-columns: 1.35fr 1fr; gap: 28px; margin-bottom: 10px; border-top: 5px solid #111; padding-top: 9px; } .cp.gl .kd { font-size: 11.5px; font-weight: 600; letter-spacing: .14em; text-transform: uppercase; } .cp.gl h1 { margin: 0; font-size: 23px; font-weight: 700; letter-spacing: -.02em; line-height: 1.2; }
.cp.gl .nd { display: grid; grid-template-columns: auto minmax(0,1fr); gap: 6px 8px; align-content: start; align-items: end; } .cp.gl .nd i { height: 22px; border-bottom: 1.5px solid #111; } .cp.gl > main { grid-row: 2; display: flex; flex-direction: column; min-height: 0; } .cp.gl > footer { grid-row: 3; display: flex; justify-content: space-between; padding-top: 10px; font-size: 12px; }
.cp.gl section { display: grid; gap: .44em; } .cp.gl h2 { font-size: 1.1em; } .cp.gl .qs, .cp.gl .ls { gap: .25em; } .cp.gl .qs { margin-left: .75em; } .cp.gl .qs.lo { gap: .8em; } .cp.gl .fl { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: .4em; } .cp.gl .fl > u { flex: 1; text-align: left; } .cp.gl .wr { gap: .85em; padding-top: .3em; } .cp.gl .c2 { grid-auto-flow: column; grid-template-columns: repeat(2, minmax(0,1fr)); column-gap: 1em; } .cp.gl .sm { width: auto; min-width: 42%; justify-self: start; } .cp.gl .ta td { height: 2.9em; } .cp.gl .sd { display: grid; grid-template-columns: minmax(0,1fr) auto; gap: 1.4em; align-items: start; } .cp.gl .sd.t { grid-template-columns: auto minmax(0,1fr); } .cp.gl .sd.t .sm { min-width: 0; } .cp.gl .sd.t .qs { margin-left: 0; gap: .45em; } .cp.gl .sd.h .hp { min-width: 15em; padding-block: .2em; } .cp.gl.tt section { gap: .34em; } .cp.gl.tt { padding: 32px 58px 22px !important; } .cp.gl.tt .rl { padding-block: .3em; } .cp.gl.tt td, .cp.gl.tt th { padding-block: .2em; } .cp.gl .ps svg { max-height: 62px; }
.cp.gl .gst u { display: block; min-width: 0 !important; margin: .1em 0 .34em; text-align: left; } .cp.gl .wl td { padding-block: .42em; line-height: 1.3; } .cp.gl .abc { display: flex; flex-wrap: wrap; gap: 0 2em; } .cp.gl .abc > span { max-width: 100%; } .cp.gl .abc b { margin-right: .3em; } .cp.gl .qs.ab3 { gap: .38em; } .cp.gl .tq { gap: .62em; } .cp.gl .sy.gp { line-height: 1.62; } .cp.gl .og { display: flex; align-items: flex-end; } .cp.gl td.og { display: table-cell; } .cp.gl .og > .nw { flex: 1; display: flex; align-items: flex-end; } .cp.gl .og .nn { margin-right: .35em; line-height: 1; padding-bottom: .22em; } .cp.gl .og > .nw > u, .cp.gl .og > u { flex: 1; min-width: 0 !important; text-align: left; } .cp.gl td.og > u { display: block; } .cp.gl .ex > u { display: block; margin-top: .55em; text-align: left; }
.cp.gl .hp.sw { font-weight: 700; }
.cp.gl u { display: inline-block; max-width: 100%; border-bottom: 1.4px solid #111; font-weight: 700; line-height: 1.15; text-align: center; text-decoration: none; } .cp.gl .pk { white-space: nowrap; } .cp.gl .pk.w { white-space: normal; } .cp.gl .rg { padding: 0 .4em; border: 1.6px solid #111; border-radius: 1em; font-weight: 700; }
`;
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '<br>');
/** "is / are" in a choice becomes "is/are", because a slash also stands between the choices. */
const tight = (o: string) => o.replace(/\s*\/\s*/g, '/');
/** Sentences that begin with A. and B. need no dots. */
export const lettered = (l: string[]) => l.every(x => /^[A-Z][.)]\s/.test(x));
const isIpa = (c: Cell) => c.length === 1 && c[0].t === 'x' && /^\/.+\/$/.test(c[0].s.trim());
/** A table with an empty last column is for notes. */
export const forNotes = (rows: Cell[][]): boolean => rows.length > 1 && rows.slice(1).every(r => r.length < rows[0].length || !r[r.length - 1].length || r[r.length - 1].every(p => p.t === 'x' && !p.s.trim()));
/** The words in a box stand on one line, and a phrase is never broken. */
export const boxName = (d: GuidedDoc): string => d.kind === 'vocab' ? 'Words:' : 'Help:';
export const talkLine = (l: string): RegExpMatchArray | null => l.match(/^([\p{Lu}][\p{L}.' ]{0,18}):\s+(.+)$/u);
/** All gaps in a block have the same length, so the length gives nothing away. */
export const longest = (P: Ready, b: Ready['b'][number], /** On paper students write only one of two right answers. */ one = false): number => Math.max(0, ...b.l.flat(2).map(p => p.t === 'a' ? P.ans[p.n] : null).map(a => a && 'gap' in a ? Math.max(...(one ? a.gap.split(' / ') : [a.gap]).map(x => x.length)) : 0));

/** "Stative Verbs: Challenge" is the heading "Stative Verbs" with the small word Challenge above it. The same names as in the list. */
export const headOf = (title: string, sheet: string): [string, string] => {
  const m = title.trim().match(/^(.*?)\s*[:,(–—-]?\s*(\bmore\s+practice\b|(?<=[?!:.,(–—-]\s*)challenge\b)\s*(\d*)\)?\s*$/i), t = m?.[1].replace(/[\s:,(–—-]+$/, '');
  return m && t && /^(?:Practice|Activities)$/.test(sheet) ? [t, `${/^c/i.test(m[2]) ? 'Challenge' : 'More practice'}${m[3] ? ` ${m[3]}` : ''}`] : [title, sheet];
};
/** Only a gap and nothing else: the line is as long as the place. */
const onlyGap = (P: Ready, c: Cell | undefined): boolean => { const l = (c || []).filter(p => p.t !== 'x' || p.s.trim()); return l.length === 1 && l[0].t === 'a' && 'gap' in P.ans[l[0].n]; };

const sections = (d: GuidedDoc, w: Which, key: boolean): string[] => d[w].map((raw, i) => {
  const P = ready(d, w, i);
  const boxes: string[] = [], html = P.b.map((b, bi) => {
    const n = longest(P, b, true), wide = b.k === 'match' ? 3 : b.k === 'rule' ? Math.max(7, n + 2) : Math.max(6, n > 18 ? n : Math.round(n * 1.25) + 1);
    let no = 0; const many = b.k === 'story' && b.l.flat(2).filter(p => p.t === 'a').length > 1;
    const cell = (c: Cell): string => c.map(p => {
      if (p.t !== 'a') return p.t === 'x' ? esc(p.s) : p.t === 'i' ? `<em>${esc(p.s)}</em>` : `<b>${esc(p.s)}</b>`; const a = P.ans[p.n];
      if (b.k === 'abc' && 'o' in a) return `<u style="min-width:${Math.max(9, Math.min(16, Math.max(...a.o.map(o => o.length)) + 2))}ch">${key ? esc(a.o[a.a]) : '&nbsp;'}</u>`;
      if ('gap' in a) { const u = `<u style="min-width:min(100%,${wide}ch)">${key ? esc(a.gap) : '&nbsp;'}</u>`; return many && a.gap.length < 24 ? `<span class="nw"><span class="nn">(${++no})</span>${u}</span>` : many ? `<span class="nn">(${++no})</span>${u}` : u; }
      return `<span class="pk${a.o.join('').length > 40 ? ' w' : ''}">(${a.o.map((o, j) => key && j === a.a ? `<span class="rg">${esc(tight(o))}</span>` : esc(tight(o))).join(' / ')})</span>`;
    }).join('');
    const line = (l: Cell[]) => l.map(cell).join(''), src = raw.b[bi].l, short = (m: number) => src.length > 4 && src.every(l => l.length < m) && n < 10;
    switch (b.k) {
      case 'say': return b.l.map(l => `<p>${line(l)}</p>`).join('');
      case 'note': return b.l.map(l => `<p class="no">${line(l)}</p>`).join('');
      case 'help': { const l = b.l.map(line); boxes[bi] = l.map(x => `<div>${x}</div>`).join(''); return `<div class="hp hr"><b>${boxName(d)}</b><div>${l.map(x => `<span>${x}</span>`).join('')}</div></div>`; }
      case 'story': { const t = src.map(talkLine); return t.every(Boolean) ? `<div class="sy tk${many ? ' gp' : ''}">${b.l.map((l, j) => { const who = t[j]![1], first = l[0][0]; const rest: Cell = first && first.t === 'x' ? [{ t: 'x', s: first.s.slice(who.length + 1).trimStart() }, ...l[0].slice(1)] : l[0]; return `<b>${esc(who)}</b><p${onlyGap(P, rest) ? ' class="og"' : ''}>${cell(rest)}</p>`; }).join('')}</div>` : `<div class="sy${many ? ' gp' : ''}">${b.l.map(l => `<p>${line(l)}</p>`).join('')}</div>`; }
      case 'list': if (w === 's' && b.l.length > 2) return `<ol class="qs tq">${b.l.map(l => `<li>${line(l)}</li>`).join('')}</ol>`; return b.l.length === 1 ? `<p>${line(b.l[0])}</p>` : `<ul class="ls${lettered(src) ? ' ab' : ''}${short(46) ? ' c2' : ''}"${short(46) ? ` style="grid-template-rows:repeat(${Math.ceil(src.length / 2)},auto)"` : ''}>${b.l.map(l => `<li>${line(l)}</li>`).join('')}</ul>`;
      case 'q': return `<ol class="qs${n > 18 ? ' lo' : ''}${short(48) ? ' c2' : ''}"${short(48) ? ` style="grid-template-rows:repeat(${Math.ceil(src.length / 2)},auto)"` : ''}>${b.l.map(l => { const c = l[0], end = c[c.length - 1], a = end?.t === 'a' ? P.ans[end.n] : null, far = !!a && 'gap' in a && a.gap.length > 24; if (far && c.some(p => p.t !== 'a' && p.s.includes('\n'))) return `<li class="ex">${cell(c.slice(0, -1))}${cell([end])}</li>`; return n > 18 && a && 'gap' in a && c.length > (d.kind === 'vocab' || far ? 1 : 2) ? `<li class="fl"><span>${cell(c.slice(0, -1))}</span>${cell([end])}</li>` : `<li>${line(l)}</li>`; }).join('')}</ol>`;
      case 'abc': return `<ol class="qs ab3">${b.l.map(l => `<li>${wholeOf(l[0]) ? '' : line(l)}${l[0].map(p => p.t === 'a' ? P.ans[p.n] : null).map(a => a && 'o' in a ? `<div class="abc">${a.o.map((o, j) => `<span><b>${String.fromCharCode(97 + j)})</b>${key && j === a.a ? `<span class="rg">${esc(wholeOf(l[0]) ? sentence(o) : o)}</span>` : esc(wholeOf(l[0]) ? sentence(o) : o)}</span>`).join('')}</div>` : '').join('')}</li>`).join('')}</ol>`;
      case 'rule': return `<div class="rl"><b>Rule</b><div>${b.l.map(l => `<p>${line(l)}</p>`).join('')}</div></div>`;
      case 'time': return `<div class="ps">${src.map((l, j) => `<div><span>${timeWord(raw)} ${j + 1}</span>${timeSvg(l)}</div>`).join('')}</div>`;
      case 'match': return `<div class="mt"><ol class="qs">${b.l.map(l => `<li>${line(l)}</li>`).join('')}</ol><ol class="qs ab">${b.ends!.map(e => `<li>${esc(e)}</li>`).join('')}</ol></div>`;
      case 'sort': { const rows = Math.max(...b.l.map(g => g.length - 1)); return `<div class="hp hr sw"><b>${boxName(d)}</b><div>${b.ends!.map(e => `<span>${esc(e)}</span>`).join('')}</div></div><table class="gst"><thead><tr>${b.l.map(g => `<th>${cell(g[0])}</th>`).join('')}</tr></thead><tbody><tr>${b.l.map(g => `<td>${Array.from({ length: rows }, (_, j) => g[j + 1] ? cell(g[j + 1]) : '<u>&nbsp;</u>').join('')}</td>`).join('')}</tr></tbody></table>`; }
      case 'words': return `<table class="wl"><thead><tr><th>Word</th><th>Meaning</th><th>Example</th></tr></thead><tbody>${b.l.map((l, j) => `<tr><td>${cell(l[0])}</td><td>${esc(plainOf(wordOf(src[j])[1]))}</td><td>${cell(l[2])}</td></tr>`).join('')}</tbody></table>`;
      case 'write': return `<ol class="qs wr">${b.l.map(l => `<li><span>${line(l).replace(/[\s.…_]+$/, '')}</span><i></i></li>`).join('')}</ol>`;
      case 'table': {
        const cols = Math.max(...b.l.map(r => r.length)), notes = forNotes(b.l), ipa = b.l.some(r => r.some(isIpa)), first = cols > 2 && !notes && src.every(l => cellsOf(l)[0].length < 14) && !cellsOf(src[0])[0], at = (r: Cell[], j: number) => r[j] || [];
        return `<table class="${ipa && src.join('').length < 160 ? 'sm' : ''}${notes ? 'ta' : ''}"><thead><tr>${Array.from({ length: cols }, (_, j) => `<th>${cell(at(b.l[0], j))}</th>`).join('')}</tr></thead><tbody>${b.l.slice(1).map(r => `<tr>${Array.from({ length: cols }, (_, j) => `<td class="${j === 0 && first ? 'f' : ''}${isIpa(at(r, j)) ? 'ip' : ''}${onlyGap(P, at(r, j)) ? 'og' : ''}"${notes && j === cols - 1 ? ` style="width:${cols > 2 ? 48 : 58}%"` : ''}>${cell(at(r, j))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      }
    }
  });
  // To save paper: verb forms stand beside their sentences, and questions beside a small table.
  let body = ''; const len = (l: string[]) => Math.max(0, ...l.map(x => plainOf(x).length));
  for (let i = 0; i < html.length; i++) {
    const a = raw.b[i], b = raw.b[i + 1];
    if (b && a.k === 'list' && b.k === 'help' && a.l.length > 1 && P.b[i + 1].l.length > 1 && P.b[i + 1].l.length <= a.l.length + 1 && len(b.l) < 34 && len(a.l) < 74) { body += `<div class="sd h">${html[i].replace(/ c2"[^>]*>/, '">')}<div class="hp">${boxes[i + 1]}</div></div>`; i++; }
    else if (b && b.k === 'q' && html[i].startsWith('<table class="sm"') && b.l.length <= a.l.length && len(b.l) < 100 && longest(P, P.b[i + 1], true) < 16) { body += `<div class="sd t">${html[i]}${html[i + 1].replace(/ c2"[^>]*>/, '">')}</div>`; i++; }
    else body += html[i];
  }
  return `<section>${w === 'l' ? new Set(d.l.map(p => p.name)).size > 1 ? `<h2>${esc(P.name)}</h2>` : '' : `<h2><span>${WHICH[w].part} ${i + 1}</span>${esc(P.name)}</h2>`}${body}</section>`;
});

/** Draws one worksheet, and gives the number of pages. The letters get a little smaller only when it does not fit on one sheet. */
export const drawGuided = (box: HTMLElement, d: GuidedDoc, title: string, sheet: GuidedSheet): number => {
  if (sheet === 'sl') { drawGuided(box, d, title, 'l'); const list = [...box.children]; drawGuided(box, d, title, 's'); box.append(...list); return box.children.length; }
  // The whole word list in one table when it fits on one page with normal letters. If not, it goes on to the next page.
  if (sheet === 'l' && d.l.length > 1 && new Set(d.l.map(p => p.name)).size === 1) {
    const b = d.l.flatMap(p => p.b), n = drawGuided(box, { ...d, l: [{ name: d.l[0].name, b: [{ k: 'words', l: b.flatMap(x => x.k === 'words' ? x.l : []) }, ...b.filter(x => x.k !== 'words')] }] }, title, 'l');
    if (n === 1 && parseFloat((box.firstElementChild as HTMLElement).style.fontSize) >= 14.6) return n;
  }
  const w = sheet[0] as Which, key = sheet.length > 1, doc = box.ownerDocument, secs = sections(d, w, key), [head, name] = headOf(title, sheetName(d.kind, w)); box.textContent = '';
  let tight2 = false; const page = (first: boolean, size: number) => { const p = doc.createElement('article'); p.className = `cp gl${tight2 ? ' tt' : ''}`; p.style.fontSize = `${size}px`; p.innerHTML = `${first ? `<header><div><div class="kd">${name}${key ? ' · Answers' : ''}</div><h1>${esc(head)}</h1></div>${key || w === 'l' ? '' : '<div class="nd"><span>Name:</span><i></i><span>Date:</span><i></i></div>'}</header>` : ''}<main></main><footer><span>${esc(head)} · ${name}</span><span></span></footer>`; box.append(p); return p; };
  const GAP = 10;
  const once = (size: number, max: number): boolean => {
    box.textContent = ''; const probe = page(true, size), main = probe.querySelector('main')!; main.innerHTML = secs.join(''); const high = [...main.children].map(e => (e as HTMLElement).offsetHeight), room1 = main.clientHeight; const p2 = page(false, size), room2 = p2.querySelector('main')!.clientHeight; box.textContent = '';
    const pages: number[][] = [[]]; let left = room1; high.forEach((h, i) => { const need = h + (pages[pages.length - 1].length ? GAP : 0); if (need > left && pages[pages.length - 1].length) { pages.push([i]); left = room2 - h; } else { pages[pages.length - 1].push(i); left -= need; } });
    if (pages.length > max || high.some((h, i) => h > (i ? room2 : room1))) if (max < 9) return false;
    pages.forEach((l, n) => { const p = page(!n, size), m = p.querySelector('main')!; m.innerHTML = l.map(i => secs[i]).join(''); const free = (n ? room2 : room1) - l.reduce((a, i) => a + high[i], 0); let z = size; while (z > 8 && m.scrollHeight > m.clientHeight + 1) { z -= .5; p.style.fontSize = `${z}px`; } m.style.gap = `${Math.max(z < size ? 4 : GAP, Math.min(30, l.length > 1 ? free / (l.length - 1) : GAP))}px`; p.querySelector('footer span:last-child')!.textContent = `Page ${n + 1} of ${pages.length}`; });
    return true;
  };
  for (const s of [16, 15.5]) if (once(s, 2)) return box.children.length; tight2 = true; for (const s of [15.5, 15, 14.6]) if (once(s, 2)) return box.children.length; tight2 = false; once(15.5, 99); return box.children.length;
};
/** The letters must be there before the pages are measured. */
export const guidedFonts = (doc: Document): Promise<unknown> => {
  if (!doc.querySelector('link[data-gl]')) { const l = doc.createElement('link'); l.rel = 'stylesheet'; l.href = GUIDED_FONTS; l.dataset.gl = '1'; doc.head.append(l); return Promise.race([new Promise(r => { l.onload = r; l.onerror = r; }).then(() => letters(doc)), new Promise(r => setTimeout(r, 4000))]); }
  return Promise.race([letters(doc), new Promise(r => setTimeout(r, 4000))]);
};
const letters = (doc: Document) => Promise.all(['16px Carlito', '700 16px Carlito', 'italic 16px Carlito', '600 16px Inter', '700 16px Inter'].map(f => doc.fonts.load(f, 'Aa\u0259\u02c8\u02d0\u0283\u00e6\u2019\u2013\u2026').catch(() => [])));
