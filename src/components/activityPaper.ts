// activityPaper.ts
// The printed gap-fills and speaking and writing pages: US Letter, black and white.
// The same code draws the preview on the screen and the pages that go to the printer.
import { PAPER_CSS, PAPER_H, PAPER_W } from './crosswordPaper';
import { bankWord, inB, paragraphs, said, wordsOf } from './activityText';
import type { Ask, GapDoc, TalkDoc } from './activityText';

export type GapSheet = 'a' | 'b' | 'key';
export type TalkSheet = 'a' | 'b' | 's' | 'w';
export const GAP_SHEETS: [GapSheet, string][] = [['a', 'Worksheet'], ['b', 'Version B'], ['key', 'Answer key']];
export const TALK_SHEETS: [TalkSheet, string][] = [['a', 'Worksheet'], ['b', 'Version B'], ['s', 'Speaking only'], ['w', 'Writing only']];
const END = PAPER_H - 46;

export const ACT_CSS = `${PAPER_CSS}
.cp .tx { margin-bottom: .62em; overflow-wrap: break-word; } .cp .tx .gp { white-space: nowrap; } .cp .tx small { margin-right: 3px; font-size: 13px; font-weight: 700; } .cp .tx u { display: inline-block; height: 1.15em; padding: 0 3px; border-bottom: 1.5px solid #000; line-height: 1.15; text-decoration: none; vertical-align: baseline; } .cp .tx.k u { height: auto; padding: 0 6px; font-weight: 700; }
.cp .bank.k { text-align: left; } .cp .bank.k b { margin-right: 5px; font-weight: 700; }
.cp .part { margin: 18px 0 8px; } .cp .q { position: relative; margin-bottom: 9px; padding-left: 30px; overflow-wrap: anywhere; } .cp .q > b.n { position: absolute; left: 0; } .cp .q b { font-weight: 700; } .cp .st { display: flex; align-items: flex-end; gap: 8px; min-height: 36px; margin: 0 0 20px 30px; } .cp .st::after { content: ''; flex: 1; min-width: 90px; border-bottom: 1px solid #000; }
.cp .ln { display: flex; align-items: flex-end; height: 33px; padding-bottom: 2px; border-bottom: 1px solid #000; white-space: nowrap; overflow: hidden; }`;

const tools = (box: HTMLElement) => {
  const doc = box.ownerDocument, mk = (tag: string, cls: string, into: HTMLElement, text?: string) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; into.append(e); return e; };
  const page = () => mk('section', 'cp', box), low = (p: HTMLElement) => { const l = p.lastElementChild as HTMLElement | null; return l ? l.offsetTop + l.offsetHeight : 48; };
  const head = (p: HTMLElement, title: string, name = true) => { if (name) { const n = mk('div', 'nm', p); mk('span', '', n, 'Name'); mk('span', '', n, 'Date'); } mk('h3', '', p, title); };
  const words = (p: HTMLElement, list: string[]) => { if (!list.length) return; const b = mk('div', 'bank', p); list.forEach((w, i) => { if (i) b.append(' '); mk('span', '', b, w); }); };
  return { doc, mk, page, low, head, words };
};

/** The gap-fill. Gives the number of pages. */
export const drawGap = (box: HTMLElement, d: GapDoc, title: string, sheet: GapSheet): number => {
  const { doc, mk, page, low, head, words } = tools(box), key = sheet === 'key', easy = sheet === 'b', hints = d.help === 'hint' && !key, bank = d.help === 'bank' ? true : easy;
  const parts = paragraphs(d.text), wide = Math.max(110, Math.min(180, Math.max(0, ...d.gaps.map(g => said(d, g).length)) * 11));   // all gaps are equal, so the length gives nothing away
  const once = (size: number, high: number): number => {
    box.textContent = ''; let p = page(); if (!parts.length) { head(p, title, !key); return 1; }
    head(p, `${title}${key ? ': answer key' : ''}`, !key);
    if (key && d.gaps.length) { const b = mk('div', 'bank k', p); d.gaps.forEach((g, i) => { if (i) b.append(' '); const s = mk('span', '', b); mk('b', '', s, String(i + 1)); s.append(bankWord(d, g)); }); }
    // Version B: only the words of the text, and the first letter in each gap. With a word in brackets, the words of the bank are enough help.
    if (!key && bank && d.gaps.length) words(p, d.bank.filter(b => !(easy && b.x)).map(b => b.w));
    for (const toks of parts) {
      const nodes: Node[] = [];
      for (const t of toks) {
        const i = d.gaps.findIndex(g => t.a >= g.a && t.a < g.b); if (i < 0) { nodes.push(doc.createTextNode(t.t)); continue; } if (t.a !== d.gaps[i].a) continue;
        const g = d.gaps[i], s = doc.createElement('span'); s.className = 'gp'; mk('small', '', s, String(i + 1)); const u = mk('u', '', s);
        if (key) u.textContent = said(d, g); else { u.style.width = `${wide}px`; if (easy && !hints) u.textContent = said(d, g)[0]; if (hints && g.h.trim()) s.append(` (${g.h.trim()})`); }
        nodes.push(s);
      }
      const block = () => { const e = mk('p', `tx${key ? ' k' : ''}`, p); e.style.fontSize = `${size}px`; e.style.lineHeight = String(high); return e; };
      let e = block(), left = nodes; e.append(...left);
      while (low(p) > END) {   // the paragraph goes on, on the next page
        let a = 0, b = left.length - 1; while (a < b) { const m = Math.ceil((a + b) / 2); e.replaceChildren(...left.slice(0, m)); if (low(p) > END) b = m - 1; else a = m; }
        const line = parseFloat(e.style.fontSize) * high; e.replaceChildren(...left.slice(0, a)); if (e.offsetHeight < line * 1.5) { e.remove(); a = 0; }
        if (!a && !p.querySelector('.tx')) { if (p.querySelector('.bank, h3')) { /* only the bank is on this page */ } else { e = block(); e.append(...left); break; } }
        left = left.slice(a); p = page(); e = block(); e.append(...left);
      }
    }
    return box.children.length;
  };
  // As big as possible on one page. If that is too small to read well, then on both sides of the sheet.
  for (const [s, h] of [[19, 2], [18, 1.95], [17, 1.85]]) if (once(s, h) === 1) return 1;
  for (const [s, h] of [[18, 1.95], [17, 1.85], [16, 1.75], [15, 1.65]]) if (once(s, h) === 2) return 2;
  return once(16, 1.75);
};

/** The questions and the writing tasks. Gives the number of pages. */
export const drawTalk = (box: HTMLElement, d: TalkDoc, title: string, sheet: TalkSheet): number => {
  const { mk, page, low, head, words } = tools(box), easy = sheet === 'b', use = (l: Ask[], task: boolean) => l.filter((x, i) => x.t.trim() && (!easy || inB(x, i, task))), Q = sheet === 'w' ? [] : use(d.qs, false), W = sheet === 's' ? [] : use(d.ts, true), list = wordsOf(d);
  box.textContent = ''; let p = page(); head(p, title); words(p, list);
  const forms = [...list].sort((a, b) => b.length - a.length).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s-]+/g, '[\\s-]')), find = forms.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${forms.join('|')})(?:s|es|d|ed|ing)?(?![\\p{L}\\p{N}])`, 'giu') : null;
  const bold = (e: HTMLElement, t: string) => { let at = 0; if (find) for (const m of t.matchAll(find)) { e.append(t.slice(at, m.index)); mk('b', '', e, m[0]); at = m.index! + m[0].length; } e.append(t.slice(at)); };
  const item = (n: number, t: string) => { const e = mk('div', 'q', p); mk('b', 'n', e, String(n)); bold(e, t); return e; };
  if (Q.length) {
    mk('h4', 'part', p, 'Talk with a partner');
    Q.forEach((q, i) => { const e = item(i + 1, q.t), s = easy && q.s.trim() ? mk('div', 'st', p, q.s.trim().replace(/\s*…$/, '')) : null; if (low(p) > END) { e.remove(); s?.remove(); p = page(); p.append(e); if (s) p.append(s); } });
  }
  for (let i = 0; i < W.length; i += 2) {
    if (i || Q.length) p = page(); mk('h4', 'part', p, 'Write'); const two = W.slice(i, i + 2);
    two.forEach((w, k) => {
      item(i + k + 1, w.t); const stop = two.length > 1 && !k ? low(p) + (END - low(p)) / 2 - 30 : END; let first = easy ? w.s.trim().replace(/\s*…$/, '') : '';
      for (let n = 0; n < 40 && (low(p) + 33 <= stop || n < 3); n++) { mk('div', 'ln', p, first); first = ''; } if (stop !== END) mk('div', '', p).style.height = '16px';
    });
  }
  return box.children.length;
};
export const pagesText = (n: number, long = 'A shorter text fits on one sheet.'): string => n === 1 ? 'Fits on one side of US Letter' : n === 2 ? 'One sheet of US Letter, printed on both sides' : `${n} pages. ${long}`;

/** Opens the print window of the browser with only these pages. */
export const printPages = async (draw: (box: HTMLElement) => void, name: string, /** Something that must be there first, for example letters. */ before?: (doc: Document) => Promise<unknown>): Promise<void> => {
  document.getElementById('ac-print')?.remove();
  const f = document.createElement('iframe'); f.id = 'ac-print'; f.title = 'Pages to print'; f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
  f.style.cssText = `position:fixed;left:-3000px;top:0;width:${PAPER_W}px;height:${PAPER_H}px;border:0;opacity:0;pointer-events:none`;
  f.srcdoc = '<!DOCTYPE html><html lang="en"><head><title></title></head><body></body></html>';
  await new Promise<void>(done => { f.onload = () => done(); document.body.append(f); });
  const inside = f.contentDocument!, style = inside.createElement('style');
  style.textContent = `@page { size: 8.5in 11in; margin: 0; } html, body { margin: 0; background: #fff; } body * { font-family: Arial, Helvetica, sans-serif; }${ACT_CSS} @media print { .cp { height: auto; overflow: visible; } .cp + .cp { break-before: page; } }`;
  inside.head.append(style); await before?.(inside); draw(inside.body);
  const was = document.title; inside.title = document.title = name;   // the name of the file, when you save it as a PDF
  await new Promise(r => setTimeout(r, 60));
  const win = f.contentWindow!; win.addEventListener('afterprint', () => { document.title = was; window.focus(); }, { once: true });
  setTimeout(() => { if (document.title === name) document.title = was; }, 60000);
  win.focus(); win.print();
};
