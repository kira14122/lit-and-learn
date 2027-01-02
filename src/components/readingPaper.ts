// readingPaper.ts
// The printed reading lesson: US Letter, black and white, on one sheet when the text allows it.
// The same code draws the preview on the screen and the pages that go to the printer.
import { parts, size as sizeOf } from './crosswordGrid';
import { cells, PAPER_H, PAPER_W, side } from './crosswordPaper';
import { ABC, crossOf, grammarOf, headList, insOf, matchOf, numbered, paras, PARTS, pieces, TFN, where } from './readingText';
import type { Num, ReadDoc } from './readingText';

/** An order that looks mixed, and is always the same for the same words. */
const mixed = (l: string[]): string[] => { const h = (s: string) => { let x = 7; for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619) >>> 0; return x; }; return [...l].sort((a, b) => h(a) - h(b)); };
export type ReadSheet = 'a' | 'b' | 'key';
export const READ_SHEETS: [ReadSheet, string][] = [['a', 'Worksheet'], ['b', 'Version B'], ['key', 'Answer key']];
export const READ_CSS = `
.cp .rd-p { position: relative; margin-bottom: .55em; padding-left: 26px; line-height: 1.5; overflow-wrap: break-word; } .cp .rd-p > b { position: absolute; left: 0; font-weight: 700; } .cp .rd-src { margin: 2px 0 6px 26px; font-size: 13px; overflow-wrap: anywhere; } .cp .rd-ins { margin-bottom: 6px; font-size: 15px; line-height: 1.4; } .cp .rd-box { margin: 0 0 11px; padding: 8px 14px; border: 1.5px solid #000; font-size: 15px; line-height: 1.5; } .cp .rd-box b { font-weight: 700; } .cp .rd-box span { display: inline-block; margin-right: 22px; }
.cp .rd-box.two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 20px; } .cp.rd-tight { padding-top: 38px; } .cp.rd-tight .nm { margin-bottom: 12px; } .cp.rd-tight h3 { margin-bottom: 10px; font-size: 22px; } .cp.rd-tight .rd-p { margin-bottom: .4em; line-height: 1.4; } .cp.rd-tight h4.rd-h { margin: 8px 0 4px; font-size: 16.5px; } .cp.rd-tight .rd-ins { margin-bottom: 4px; } .cp.rd-tight .rd-q { margin-bottom: 4px; line-height: 1.32; }
.cp h4.rd-h { margin: 11px 0 5px; } .cp .rd-q { position: relative; margin-bottom: 6px; padding-left: 30px; line-height: 1.38; overflow-wrap: anywhere; } .cp .rd-q > b:first-child { position: absolute; top: 0; left: 0; font-weight: 700; } .cp .rd-q.r { display: flex; justify-content: space-between; align-items: flex-end; gap: 20px; } .cp .rd-q em { flex: none; display: flex; align-items: baseline; justify-content: flex-end; max-width: 45%; font-style: normal; } .cp .rd-q em i { display: inline-block; width: 52px; height: .9em; border-bottom: 1px solid #000; font-style: normal; } .cp .rd-q em i.w { width: 170px; } .cp .rd-q strong { font-weight: 700; } .cp .rd-q small { font-size: 14px; font-weight: 700; white-space: nowrap; } .cp .rd-o { display: block; padding-left: 24px; text-indent: -24px; } .cp .rd-c { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0 14px; } .cp .rd-c.x2 { grid-template-columns: 1fr 1fr; } .cp .rd-g { display: block; margin-top: 2px; } .cp .rd-hs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0 34px; } .cp .rd-mt { display: grid; grid-template-columns: auto 24px minmax(0,1fr); gap: 5px 14px; align-items: center; margin-bottom: 6px; line-height: 1.32; } .cp .rd-mt > span:nth-child(3n+1) { padding-right: 16px; } .cp .rd-mt > i { width: 24px; height: 21px; border: 1.2px solid #000; font-style: normal; font-weight: 700; line-height: 19px; text-align: center; } .cp .rd-mt b { display: inline-block; min-width: 18px; font-weight: 700; } .cp .rd-q u { text-decoration: underline; text-underline-offset: 2px; } .cp .rd-gap { display: inline-block; height: .95em; border-bottom: 1px solid #000; } .cp .rd-l { height: 25px; margin-bottom: 4px; border-bottom: 1px solid #000; } .cp .rd-no { position: absolute; top: 24px; left: 58px; right: 58px; display: flex; justify-content: flex-end; gap: 14px; font-size: 12px; line-height: 15px; } .cp .rd-no span { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; } .cp .rd-no b { flex: none; font-weight: 700; } .cp .rd-x.gr { margin: 6px auto 12px; } .cp .rd-x.gr u { left: 2px; top: 1px; } .cp .rd-x.bank { margin: 2px 0 10px; padding: 6px 12px; line-height: 1.55; } .cp .rd-x.cl { gap: 28px; margin-bottom: 4px; } .cp .rd-xs { display: grid; grid-template-columns: max-content minmax(0,1fr); gap: 24px; align-items: start; margin: 6px 0 8px; } .cp .rd-xs .rd-x.gr { margin: 0; } .cp .rd-x.cl.dn { display: block; } .cp .rd-x.cl.dn div { columns: 2; column-gap: 28px; } .cp .rd-x.cl.dn h4 { column-span: all; } .cp .rd-x.cl.dn p { break-inside: avoid; } .cp .rd-x.cl p { margin-bottom: 4px; padding-left: 26px; line-height: 1.3; } .cp .rd-x.cl h4 { font-size: 16px; } .cp .rd-v { margin: -3px 0 8px 30px; font-size: 14px; line-height: 1.35; overflow-wrap: anywhere; }`;

/** Draws the pages into a box. Gives the number of pages. */
export const drawRead = (box: HTMLElement, d: ReadDoc, title: string, sheet: ReadSheet): number => {
  const doc = box.ownerDocument, key = sheet === 'key', easy = sheet === 'b', P = paras(d.text), { list: heads, right } = headList(d);
  const mk = (tag: string, cls: string, into: HTMLElement, text?: string) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; into.append(e); return e; };
  // Version B: the same numbers, so two students can work together. Without headings and "not given".
  const all = numbered(d).filter(x => !(key && x.k === 'talk') && !(d.gv && x.k === 'gram') && !(easy && (x.k === 'head' || (x.k === 'tf' && x.q.a === 2))));
  const M = d.on.match ? matchOf(d) : { words: [], means: [] };
  const keys = d.on.pre || (easy && !M.words.length) ? d.keys.filter(w => w.w.trim() && w.m.trim()) : [];

  const item = (box: HTMLElement, x: Num): HTMLElement[] => {
    const { k, q } = x, G = k === 'gram' ? pieces(q.t) : [], e = mk('div', `rd-q${k === 'tf' || k === 'head' || k === 'wd' ? ' r' : ''}`, box), out = [e]; mk('b', '', e, String(x.n)); const t = mk('span', '', e, k === 'gram' ? '' : q.t); G.forEach(g => { if (!g.on) t.append(g.s); else if (!d.gap) mk('u', '', t, g.s); else if (key) mk('strong', '', t, g.s); else mk('i', 'rd-gap', t).style.width = `${Math.min(260, Math.max(80, g.s.length * 13))}px`; }); const p = k === 'head' || k === 'talk' || k === 'gist' || k === 'lr' || (k === 'gram' && (d.gap ? !easy : true)) ? 0 : where(d, k, q);
    if (easy && p) { t.append(' '); mk('small', '', t, `(paragraph ${p})`); }
    if (key) {
      const a = k === 'gram' && d.gap ? '' : k === 'tf' ? TFN[q.a ?? 0] : k === 'head' ? right[x.i] < 0 ? '' : `${ABC[right[x.i]]}. ${heads[right[x.i]]}` : q.o ? `${ABC[q.a ?? 0]}. ${q.o[q.a ?? 0]}` : q.s || '';
      if (e.classList.contains('r')) mk('strong', '', mk('em', '', e), a); else if (a) mk(k === 'lr' ? 'span' : 'strong', k === 'lr' ? 'rd-g' : 'rd-o', e, a);
      if (q.e?.trim() && k !== 'lr' && (k !== 'tf' || q.a !== 2)) out.push(mk('p', 'rd-v', box, `${p ? `Paragraph ${p}: ` : ''}“${q.e.trim().replace(/^["“”]+|["“”]+$/g, '')}”`));
    } else if (k === 'tf' || k === 'head') mk('i', '', mk('em', '', e));
    else if (k === 'wd') { const m = mk('em', '', e); if (easy && q.s) m.append(`${q.s.trim()[0]} `); mk('i', 'w', m); }
    else if (q.o) {   // short choices stand side by side, which saves two lines
      const most = Math.max(...q.o.map(o => o.length)), wide = most < 25 && q.o.length === 3 ? mk('span', 'rd-c', e) : most < 40 && q.o.length === 4 ? mk('span', 'rd-c x2', e) : e; q.o.forEach((o, i) => mk('span', 'rd-o', wide, `${ABC[i]}. ${o}`));
    }
    else if (k === 'sa' || (k === 'gram' && !d.gap)) { const l = mk('div', 'rd-l', e); if (easy && k === 'gram' && q.s?.trim()) l.textContent = `${q.s.trim().split(/\s+/)[0]} `; }
    else if (k === 'lr') for (let i = 0; i < 5; i++) mk('div', 'rd-l', e);
    return out;
  };

  // The crossword stands after the long answers, so that the class has the words for the talk.
  const X = crossOf(d), [XH, XW] = X ? sizeOf(X.items, X.lay) : [0, 0], MIN = key ? 15 : 28, TOP = key ? 20 : 38;   // the squares: big enough to write in
  /** While the pages find their form, only the size counts. The squares are drawn once, at the end. */
  const squaresOf = (grid: HTMLElement, s: number) => { grid.dataset.s = String(s); grid.style.width = `${XW * s + 1.5}px`; grid.style.height = `${XH * s + 1.5}px`; };
  const fill = () => {
    const grid = box.querySelector<HTMLElement>('.rd-x.gr'); if (!grid || !X) return; const s = Number(grid.dataset.s);
    cells(X).forEach((c, k) => { const [r, q] = k.split(',').map(Number), e = mk('i', '', grid, key || (easy && c.first) ? c.ch : ''); e.style.cssText = `left:${q * s}px;top:${r * s}px;width:${s + 1.5}px;height:${s + 1.5}px;font-size:${s * .5}px`; if (c.n && s > 21) mk('u', '', e, String(c.n)).style.fontSize = `${Math.max(6.5, Math.min(10.5, s * .28))}px`; });
  };

  const once = (size: number, small: number, together: boolean, tight = false): number => {
    const END = PAPER_H - (tight ? 36 : 44);
    box.textContent = ''; const page = () => { const p = mk('section', `cp${tight ? ' rd-tight' : ''}`, box); p.style.fontSize = `${small}px`; return p; };
    let p = page(); const lowOf = (x: HTMLElement) => { const l = x.lastElementChild as HTMLElement | null; return l ? l.offsetTop + l.offsetHeight : 48; }, low = () => lowOf(p);
    /** Moves what does not fit to a new page. */
    const next = (l: HTMLElement[]) => { if (low() <= END || p.firstElementChild === l[0]) return; p = page(); p.append(...l); };
    if (!key) { const n = mk('div', 'nm', p); mk('span', '', n, 'Name'); mk('span', '', n, 'Date'); }
    mk('h3', '', p, `${title}${key ? ': answer key' : ''}`);
    if (easy && keys.length) { const g = mk('div', `rd-box${keys.every(w => (w.w + w.m).trim().length < 38) ? ' two' : ''}`, p); keys.forEach(w => { const l = mk('div', '', g); mk('b', '', l, `${w.w.trim()}: `); l.append(w.m.trim()); }); }
    // The words come before the text. In Version B two of them are done.
    // The question before reading is the first thing on the paper, as on the board.
    const ask = () => { if (!key && d.on.pre && d.pre.trim()) mk('p', 'rd-ins', p, `Before you read: ${d.pre.trim()}`); };
    if (M.words.length) {
      ask(); mk('h4', 'rd-h', p, 'Match the words'); if (!key) mk('p', 'rd-ins', p, `Write the letter of the right meaning in the box.${easy && M.words.length > 3 ? ' Two are done for you.' : ''}`);
      const g = mk('div', 'rd-mt', p); M.words.forEach((w, i) => { const a = mk('span', '', g); mk('b', '', a, String(i + 1)); a.append(` ${w.w}`); mk('i', '', g, key || (easy && M.words.length > 3 && i < 2) ? ABC[w.right].toLowerCase() : ''); const m = mk('span', '', g); mk('b', '', m, ABC[i].toLowerCase()); m.append(` ${M.means[i]}`); });
      if (!key) mk('h4', 'rd-h', p, 'Read the text');
    }
    if (!key) {
      if (!M.words.length) ask();
      P.forEach((x, i) => {
        const block = (t: string, first: boolean) => { const e = mk('p', 'rd-p', p); e.style.fontSize = `${size}px`; if (first) mk('b', '', e, String(i + 1)); e.append(t); return e; };
        let e = block(x.t, true), left = x.t, first = true;
        while (low() > END) {   // the paragraph goes on, on the next page, but never with one line alone
          const words = left.split(/(?<=\s)/); let a = 0, b = words.length - 1; const put = (n: number) => { e.remove(); e = block(words.slice(0, n).join(''), first); };
          while (a < b) { const m = Math.ceil((a + b) / 2); put(m); if (low() > END) b = m - 1; else a = m; } put(a);
          if (!a || e.offsetHeight < size * 1.5 * 1.6) { e.remove(); if (p.childElementCount) { p = page(); e = block(left, first); if (low() <= END) break; continue; } e = block(left, first); break; }
          left = words.slice(a).join(''); first = false; p = page(); e = block(left, false);
        }
      });
      if (d.src.trim() && P.length) next([mk('p', 'rd-src', p, `Source: ${d.src.trim()}`)]);
    }
    /** The crossword stays in one piece: its title, the squares and the definitions. */
    let after: (() => void) | null = null;
    const cross = () => {
      const had = p.childElementCount > 0, all: HTMLElement[] = [mk('h4', 'rd-h', p, 'Crossword')]; if (!key) all.push(mk('p', 'rd-ins', p, 'Find the words in the text. Then write them in the crossword.'));
      if (easy) { const b = mk('div', 'rd-x bank', p); X!.bank.forEach((i, n) => { if (n) b.append(' '); mk('span', '', b, X!.items[i].w); }); all.push(b); }
      const grid = mk('div', 'rd-x gr', p); all.push(grid); let clues: HTMLElement, side2: HTMLElement[] = [];
      if (key) { clues = mk('p', 'rd-ins', p); for (const down of [false, true]) { const l = side(X!, down); if (!l.length) continue; if (down) clues.append('  '); mk('b', '', clues, down ? 'Down: ' : 'Across: '); clues.append(`${l.map(x => `${x.n} ${X!.items[x.p.i].w}`).join(', ')}. `); } }
      else { clues = mk('div', 'rd-x cl', p); clues.style.fontSize = `${Math.min(small, 15.5)}px`; for (const down of [false, true]) { const l = side(X!, down), c = mk('div', '', clues); if (!l.length) continue; mk('h4', '', c, down ? 'Down' : 'Across'); for (const x of l) { const it = X!.items[x.p.i], e = mk('p', '', c); mk('b', '', e, String(x.n)); e.append(it.c + parts(it.w)); } } if (!side(X!, true).length || !side(X!, false).length) clues.classList.add('one'); }
      all.push(clues); grid.style.height = '1px';
      /** The other form, which saves a lot of room: one list beside the squares, and the other one under them. */
      const beside = (home: HTMLElement, most: number, need: number): boolean => {
        if (key || clues.classList.contains('one')) return false; const lists = [...clues.children] as HTMLElement[], w = PAPER_W - 118, row = mk('div', 'rd-xs', home), one = mk('div', 'rd-x cl one', row), two = mk('div', 'rd-x cl dn', home); for (const x of [one, two]) x.style.fontSize = clues.style.fontSize; one.append(lists[0]); two.append(lists[1]); row.prepend(grid); clues.before(row, two); clues.remove();
        for (let q = Math.min(most, Math.floor((w - 24 - 205) / XW)); q >= MIN; q--) { squaresOf(grid, q); if (lowOf(home) + need <= END) { side2 = [row, two]; return true; } }
        row.before(grid); two.after(clues); clues.append(...lists); row.remove(); two.remove(); grid.style.height = '1px'; return false;
      };
      const room = () => Math.min(TOP, Math.floor((PAPER_W - 118) / XW), Math.floor((END - low() - 3) / XH)); let s = room();
      if (s < MIN && had) { p = page(); p.append(...all); s = room(); }
      if (s < MIN && beside(p, TOP, 0)) s = TOP;
      else if (s < MIN) { clues.style.fontSize = '14px'; s = room(); }
      if (s < MIN) { clues.remove(); s = Math.max(12, room()); squaresOf(grid, s); p = page(); p.append(clues);   // a very big one: the definitions on the next page
        for (let f = 13.5; f > 11.9 && low() > END; f -= .5) clues.style.fontSize = `${f}px`; if (low() > END && clues.children[1]) { const rest = clues.cloneNode(false) as HTMLElement; rest.append(clues.children[1]); for (const c of [clues, rest]) { c.classList.add('one'); c.style.fontSize = '14px'; } p = page(); p.append(rest); } return; }
      if (!side2.length) squaresOf(grid, s); const home = p, own = [...box.children].indexOf(home);
      // Only the questions for the talk went to the next page: smaller squares make room for them.
      after = () => {
        if (box.children.length !== own + 2 || home === p || side2.length) return; const more = [...p.children] as HTMLElement[], need = low() - 30, t = Math.min(s, Math.floor((END - lowOf(home) + XH * s - need) / XH));
        const back = () => { home.append(...more); if (lowOf(home) <= END) { p.remove(); p = home; return true; } p.append(...more); return false; };
        if (t >= MIN) { squaresOf(grid, t); if (back()) return; }
        if (beside(home, TOP, need)) { if (!back()) squaresOf(grid, MIN); return; } squaresOf(grid, s);
      };
    };
    const two = easy || !d.qs.tf.some(q => q.a === 2 && q.t.trim());   // no "not given" on this sheet
    for (const part of PARTS) {
      if (part.k === 'gram' && X) cross();
      const its = all.filter(x => x.k === part.k); if (!its.length) continue; const from = p, at = p.childElementCount;
      const top = [mk('h4', 'rd-h', p, two && part.k === 'tf' ? 'True or false' : part.k === 'gram' ? 'Grammar' : part.n)];
      if (!key) { top.push(mk('p', 'rd-ins', p, two && part.k === 'tf' ? 'Write T (true) or F (false).' : insOf(d, part))); if (part.k === 'head') { const g = mk('div', 'rd-box', p); heads.forEach((h, i) => { if (i) g.append(' '); const s = mk('span', '', g); mk('b', '', s, `${ABC[i]}. `); s.append(h); }); top.push(g); }
        if (part.k === 'gram' && d.gap) { const g = mk('div', 'rd-box', p); mixed(its.flatMap(x => grammarOf(x.q.t))).forEach((h, i) => { if (i) g.append(' '); mk('span', '', g, h); }); g.style.textAlign = 'center'; top.push(g); } }
      if (part.k === 'head' && !key) { const g = mk('div', 'rd-hs', p); its.forEach(x => item(g, x)); next([...top, g]); }
      else its.forEach((x, i) => { const l = item(p, x); next(i ? l : [...top, ...l]); });
      if (together && p !== from && at) {   // the whole part on the next page, if it fits there
        const mine = [...from.children].slice(at) as HTMLElement[], second = box.children[[...box.children].indexOf(from) + 1] as HTMLElement;
        if (mine.length && second === p) { p.prepend(...mine); if (low() > END) from.append(...mine); }
      }
    }
    if (after) (after as () => void)();
    return box.children.length;
  };
  const layout = (): number => {
  const sizes: [number, number][] = [[17.5, 16.5], [17, 16], [16.5, 16], [16, 15.5], [15.5, 15.5], [15, 15]];
  if (key) { for (const q of [15.5, 14.7]) if (once(q, q, true) === 1) return 1; const few = once(14.7, 14.7, false); for (const q of [15.5, 14.7]) for (const whole of [true, false]) if (once(q, q, whole) <= few) return few; return once(14.7, 14.7, false); }
  // How bad the page breaks are: the text on two pages (worse when only its last lines are there), or one question away from the others.
  const ugly = (size: number): number => {
    let n = 0; const pages = [...box.children];
    pages.forEach((c, i) => {
      const l = [...c.children] as HTMLElement[]; if (!i) return; const ps = l.filter(e => e.matches('.rd-p')); if (l[0]?.matches('.rd-p')) n += ps.length === 1 && !ps[0].querySelector('b') && ps[0].offsetHeight < size * 1.5 * 3.4 ? 4 : 2;
      let run = 0; while (l[run]?.matches('.rd-q')) run++; if (run === 1 && !!l[1]) n += 2;
      const before = [...pages[i - 1].children], h = before.map(e => e.matches('h4')).lastIndexOf(true); if (run > 1 && h >= 0 && before.slice(h).filter(e => e.matches('.rd-q')).length === 1) n += 1;
    });
    return n;
  };
  /** The layout with the best letters and page breaks that fits on so many pages. Big letters first, then a little less white between the lines. */
  const best = (most: number): number => {
    let top: [number, number, boolean, boolean] | null = null, cost = Infinity;
    for (const tight of [false, true]) for (const [s, q] of sizes) { const base = (17.5 - s) + (tight ? 1.2 : 0); if (base >= cost) continue; for (const whole of [true, false]) if (once(s, q, whole, tight) <= most) { const c = base + ugly(s); if (c < cost) { cost = c; top = [s, q, whole, tight]; } } }
    return top ? once(...top) : 0;
  };
  const one = best(2); if (one) return one;
  // A long reading: as few sheets of paper as possible.
  const long = best(2 * Math.ceil(once(15, 15, false, true) / 2)); if (long) return long;
  return once(15, 15, false, true);
  };
  const pages = layout(); fill();
  // Loose sheets of paper: the title and the number of the page, above everything else.
  if (pages > 1) [...box.children].forEach((c, i) => { const e = mk('div', 'rd-no', c as HTMLElement); if (i) mk('span', '', e, `${title}${key ? ' (answer key)' : ''}`); mk('b', '', e, `Page ${i + 1} of ${pages}`); });
  return pages;
};
