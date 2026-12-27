// crosswordPaper.ts
// The printed crossword: US Letter, black and white. The same code draws the preview
// on the screen and the pages that go to the printer, so they always look the same.
import { at, numbers, parts, size, squares } from './crosswordGrid';
import type { CrossDoc, Placed } from './crosswordGrid';

export type Sheet = 'a' | 'b' | 'key';
export const SHEETS: [Sheet, string][] = [['a', 'Worksheet'], ['b', 'Version B'], ['key', 'Answer key']];
export const PAPER_W = 816, PAPER_H = 1056;   // US Letter, 96 dots an inch
const END = PAPER_H - 46;

export const PAPER_CSS = `
.cp { position: relative; box-sizing: border-box; width: ${PAPER_W}px; height: ${PAPER_H}px; padding: 48px 58px 0; overflow: hidden; background: #fff; color: #000; font-size: 17px; font-weight: 400; line-height: 1.4; text-align: left; }
.cp * { box-sizing: border-box; min-width: 0; } .cp p, .cp h3, .cp h4 { margin: 0; color: #000; }
.cp .nm { display: flex; gap: 30px; margin-bottom: 20px; font-size: 16px; } .cp .nm span { flex: 2; border-bottom: 1px solid #000; } .cp .nm span + span { flex: 1; }
.cp h3 { margin-bottom: 16px; font-size: 25px; font-weight: 700; line-height: 1.25; text-align: center; overflow-wrap: anywhere; }
.cp .gr { position: relative; margin: 0 auto 22px; } .cp .gr i { position: absolute; display: flex; align-items: center; justify-content: center; border: 1.5px solid #000; font-style: normal; font-weight: 700; line-height: 1; }
/* The letters stay in the middle of their squares. The number is small enough not to touch them. */
.cp .gr u { position: absolute; left: 2px; top: 1.5px; font-size: 11px; font-weight: 700; line-height: 1; text-decoration: none; }
.cp .bank { margin-bottom: 18px; padding: 9px 14px; border: 1.5px solid #000; line-height: 1.7; text-align: center; } .cp .bank span { display: inline-block; margin: 0 11px; }
.cp .cl { display: grid; grid-template-columns: 1fr 1fr; gap: 34px; } .cp .cl.one { grid-template-columns: 1fr; } .cp h4 { margin-bottom: 6px; padding-bottom: 3px; border-bottom: 1.5px solid #000; font-size: 18px; font-weight: 700; }
.cp .cl p { position: relative; margin-bottom: 7px; padding-left: 30px; overflow-wrap: anywhere; } .cp .cl p b { position: absolute; left: 0; font-weight: 700; } .cp .cl.small { font-size: 15px; line-height: 1.32; } .cp .cl.small p { margin-bottom: 5px; }`;

/** The words that go across, or down, in the order of their numbers. */
export const side = (d: CrossDoc, down: boolean): { p: Placed; n: number }[] => { const n = numbers(d.lay); return d.lay.filter(p => p.down === down).map(p => ({ p, n: n.get(p)! })).sort((a, b) => a.n - b.n); };
/** Each square of the grid: its letter, its number, and if Version B shows the letter. */
export const cells = (d: CrossDoc): Map<string, { ch: string; n?: number; first?: boolean }> => {
  const m = new Map<string, { ch: string; n?: number; first?: boolean }>(), num = numbers(d.lay);
  for (const p of d.lay) [...squares(d.items[p.i].w)].forEach((ch, k) => { const c = m.get(at(p, k)) || { ch }; if (!k) { c.n = num.get(p); if (d.firsts.includes(p.i)) c.first = true; } m.set(at(p, k), c); });
  return m;
};

/** Draws the pages into a box. Gives the number of pages. */
export const drawPaper = (box: HTMLElement, d: CrossDoc, title: string, sheet: Sheet): number => {
  const doc = box.ownerDocument, mk = (tag: string, cls: string, into: HTMLElement, text?: string) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; into.append(e); return e; };
  box.textContent = ''; if (!d.lay.length) return 0;
  const page = () => mk('section', 'cp', box), [H, W] = size(d.items, d.lay), first = page(), wide = PAPER_W - 116;
  if (sheet !== 'key') { const n = mk('div', 'nm', first); mk('span', '', n, 'Name'); mk('span', '', n, 'Date'); }
  mk('h3', '', first, `${title}${sheet === 'key' ? ': answer key' : ''}`);
  const grid = mk('div', 'gr', first);
  const draw = (s: number) => {
    grid.textContent = ''; grid.style.width = `${W * s + 1.5}px`; grid.style.height = `${H * s + 1.5}px`;
    cells(d).forEach((c, k) => { const [r, q] = k.split(',').map(Number), e = mk('i', '', grid, sheet === 'key' || (sheet === 'b' && c.first) ? c.ch : ''); e.style.cssText = `left:${q * s}px;top:${r * s}px;width:${s + 1.5}px;height:${s + 1.5}px;font-size:${s * .5}px`; if (!c.n) return; mk('u', '', e, String(c.n)).style.fontSize = `${Math.max(6.5, Math.min(11, s * .27))}px`; });
  };
  const list = (into: HTMLElement, sides: boolean[], small: boolean) => {
    const c = mk('div', `cl${sides.length < 2 ? ' one' : ''}${small ? ' small' : ''}`, into);
    for (const down of sides) { const words = side(d, down), col = mk('div', '', c); if (!words.length) continue; mk('h4', '', col, down ? 'Down' : 'Across'); for (const { p, n } of words) { const it = d.items[p.i], e = mk('p', '', col); mk('b', '', e, String(n)); e.append(sheet === 'key' ? it.w : (it.c.trim() || '______________________') + parts(it.w)); } }
    return c;
  };
  const fits = (e: HTMLElement) => e.offsetTop + e.offsetHeight <= END;
  if (sheet === 'b') { const b = mk('div', 'bank', first); d.bank.forEach((i, n) => { if (n) b.append(' '); mk('span', '', b, d.items[i].w); }); }
  // Everything on one page when the squares stay big enough to write in. If not, a big grid here and the clues on the back.
  const clues = list(first, [false, true], false), rest = clues.offsetTop + clues.offsetHeight - grid.offsetHeight, one = Math.min(42, Math.floor(wide / W), Math.floor((END - rest - 2) / H));
  if (one >= (sheet === 'key' ? 20 : 30)) { draw(one); if (fits(clues)) return 1; }
  const top = clues.offsetTop - grid.offsetHeight; clues.remove();
  draw(Math.max(14, Math.min(46, Math.floor(wide / W), Math.floor((END - top) / H))));
  const second = page(); let c = list(second, [false, true], false); if (fits(c)) return 2;
  c.remove(); c = list(second, [false, true], true); if (fits(c)) return 2;
  c.remove(); list(second, [false], true); list(page(), [true], true); return 3;
};

/** Opens the print window of the browser with only these pages. */
export const printPaper = async (d: CrossDoc, title: string, sheet: Sheet): Promise<void> => {
  document.getElementById('cw-print')?.remove();
  const f = document.createElement('iframe'); f.id = 'cw-print'; f.title = 'Pages to print'; f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
  f.style.cssText = `position:fixed;left:-3000px;top:0;width:${PAPER_W}px;height:${PAPER_H}px;border:0;opacity:0;pointer-events:none`;
  f.srcdoc = '<!DOCTYPE html><html lang="en"><head><title></title></head><body></body></html>';
  await new Promise<void>(done => { f.onload = () => done(); document.body.append(f); });
  const inside = f.contentDocument!, style = inside.createElement('style');
  // No fixed height on paper: a browser that adds its own margins then makes no empty pages.
  style.textContent = `@page { size: 8.5in 11in; margin: 0; } html, body { margin: 0; background: #fff; } body * { font-family: Arial, Helvetica, sans-serif; }${PAPER_CSS} @media print { .cp { height: auto; overflow: visible; } .cp + .cp { break-before: page; } }`;
  inside.head.append(style); drawPaper(inside.body, d, title, sheet);
  const before = document.title, name = `${title}${sheet === 'a' ? '' : `, ${sheet === 'b' ? 'Version B' : 'answer key'}`}`;
  inside.title = document.title = name;   // the name of the file, when you save it as a PDF
  await new Promise(r => setTimeout(r, 60));
  const win = f.contentWindow!; win.addEventListener('afterprint', () => { document.title = before; window.focus(); }, { once: true });   // the keys work on the page again
  setTimeout(() => { if (document.title === name) document.title = before; }, 60000);
  win.focus(); win.print();
};
