// boardEngine.ts
// The pages of the teaching board: typing, gaps, highlighting, underlining, pen,
// eraser, undo and zoom. BoardView draws the buttons around it.
import { blankHeight, BLANK_H, BLANK_W, colorsOf, FONT, fitSize, penPath } from './boardPdf';
import type { PageText, PdfFile, Word } from './boardPdf';
import { newId } from './boardStore';
import type { Doc, Gap, Item, Rect } from './boardStore';

export type Tool = 'hand' | 'type' | 'hl' | 'ul' | 'pen' | 'erase' | 'cover' | 'word';
type Pane = 'pdf' | 'blank';
export type View = Pane | 'both';
type TextItem = Extract<Item, { type: 'text' }>;
type Cover = Extract<Item, { type: 'cover' }>;
/** What the board asks the screen around it to show. */
export interface Hooks { word: (w: string, at: DOMRect) => void; say: (t: string) => void }
export const INK: [string, string][] = [['#1D4ED8', 'Blue'], ['#C81E1E', 'Red'], ['#08764F', 'Green'], ['#14182F', 'Black'], ['#7C2CC9', 'Purple'], ['#C2540A', 'Orange']];
export const HL: [string, string][] = [['#FFE45C', 'Yellow'], ['#A8EFC0', 'Green'], ['#A9D8FF', 'Blue'], ['#FFBFDB', 'Pink'], ['#FFCB8A', 'Orange'], ['#D9CBFF', 'Purple']];
export const SIZES = [12, 14, 17, 20, 24, 30, 38, 48, 60, 76];

export interface Ui { tool: Tool; view: View; color: string; size: number; gap: boolean; pen: number; undo: boolean; redo: boolean; zoom: Record<Pane, string>; covers: number; closed: number }
interface Page { key: string; kind: Pane; w: number; h: number; z: number; el: HTMLElement; sheet: HTMLElement; bg: HTMLElement; ink: SVGSVGElement; txt: HTMLElement; cov: HTMLElement; items: Item[]; text: PageText | null; near: boolean; drawn: number; stop: (() => void) | null; hint: HTMLElement | null }
/** A text while you type: its letters, the color of each letter, and the selection. */
interface Typing { text: string; c: string[]; a: number; b: number }
interface Edit { p: Page; t: TextItem; d: HTMLElement; isNew: boolean; old: string; s0: number; back: Typing[]; fore: Typing[]; now: Typing; when: number; next: { color: string; at: number } | null }
type Snap = { pdf: Record<string, Item[]>; blank: { id: string; items: Item[] }[] };

const mk = (tag: string, cls = '', parent?: Node): HTMLElement => { const e = document.createElement(tag); if (cls) e.className = cls; parent?.appendChild(e); return e; };
const f1 = (n: number) => Math.round(n * 10) / 10;
const inside = (r: Rect, x: number, y: number, m = 0) => x >= r.x - m && x <= r.x + r.w + m && y >= r.y - m && y <= r.y + r.h + m;
/** The word itself, without the marks around it: “Studying,” → studying. */
export const bare = (s: string): string => s.replace(/’/g, "'").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/'s$/i, '').toLowerCase();
const EDGE = /^[.,;:!?()[\]{}"'“”‘’«»…]+|[.,;:!?()[\]{}"'“”‘’«»…]+$/g;

// ── Letters and colors in a text field ──────────────────────────────────────
const isBr = (n: Node) => n.nodeName === 'BR';
/** All letters in a text field, in order, with their color. */
const letters = (d: HTMLElement, base: string): { text: string; c: string[] } => {
  let text = ''; const c: string[] = [];
  const add = (s: string, color: string) => { text += s; for (let i = 0; i < s.length; i++) c.push(color); };
  const go = (n: Node, color: string) => n.childNodes.forEach(k => {
    if (k.nodeType === 3) add((k as Text).data.replace(/\u00a0/g, ' ').replace(/\r/g, ''), color);
    else if (isBr(k)) add('\n', color);
    else { if (/^(DIV|P)$/.test(k.nodeName) && text && !text.endsWith('\n')) add('\n', color); go(k, (k as HTMLElement).dataset?.c || color); }
  });
  go(d, base); return { text, c };
};
/** Puts letters with their colors in a text field. */
const fill = (d: HTMLElement, text: string, c: string[], base: string) => {
  d.textContent = '';
  for (let a = 0, b = 0; a < text.length; a = b) {
    while (b < text.length && c[b] === c[a]) b++;
    const n = document.createTextNode(text.slice(a, b)); if (c[a] === base) { d.appendChild(n); continue; }
    const s = document.createElement('span'); s.dataset.c = c[a]; s.style.color = c[a]; s.dataset.s = s.style.color; s.appendChild(n); d.appendChild(s);
  }
};
/** The number of letters before a place in a text field, and the other way round. */
const before = (d: HTMLElement, node: Node, off: number): number => {
  let n = 0, found = false;
  const go = (k: Node) => {
    if (found) return;
    if (k === node && k.nodeType === 3) { n += off; found = true; return; }
    if (k.nodeType === 3) { n += (k as Text).data.length; return; }
    if (isBr(k)) { if (k === node) { found = true; return; } n++; return; }
    const kids = [...k.childNodes]; for (let i = 0; i < kids.length; i++) { if (k === node && i === off) { found = true; return; } go(kids[i]); if (found) return; }
    if (k === node) found = true;
  };
  go(d); return n;
};
const placeOf = (d: HTMLElement, at: number): [Node, number] => {
  const w = document.createTreeWalker(d, NodeFilter.SHOW_ALL, { acceptNode: n => n.nodeType === 3 || isBr(n) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP }); let left = at, last: Text | null = null;
  for (let n = w.nextNode(); n; n = w.nextNode()) { if (isBr(n)) { if (!left) return [n.parentNode!, [...n.parentNode!.childNodes].indexOf(n as ChildNode)]; left--; last = null; continue; } const t = n as Text; if (left <= t.data.length) return [t, left]; left -= t.data.length; last = t; }
  return last ? [last, last.data.length] : [d, d.childNodes.length];
};
/** True when the browser put something of its own into the text, such as another color. */
const strange = (d: HTMLElement): boolean => [...d.querySelectorAll<HTMLElement>('*')].some(n => !isBr(n) && (!n.dataset.c || n.parentElement !== d || n.style.color !== n.dataset.s));
const LETTER = /[\p{L}\p{N}\p{M}’'-]/u;

export class Engine {
  private host: HTMLElement; private pdf: PdfFile | null; private onUi: (u: Ui) => void; private onChange: () => void; private hooks: Hooks;
  private pages: Page[] = []; private undo: Snap[] = []; private redo: Snap[] = []; private edit: Edit | null = null;
  private tool: Tool = 'type'; private view: View; private at: Pane = 'pdf'; private dead = false; private last: Doc | null = null;
  private color: Record<'type' | 'hl' | 'ul' | 'pen', string> = { type: INK[0][0], hl: HL[0][0], ul: INK[1][0], pen: INK[1][0] };
  private size: Record<Pane, number> = { pdf: 3, blank: 6 }; private pen = 3; private zoomed: Record<Pane, number | null> = { pdf: null, blank: null }; private z: Record<Pane, number> = { pdf: 1, blank: 1 };
  private box: Record<Pane, HTMLElement>; private ro: ResizeObserver; private io: IntersectionObserver; private drawT = 0; private floor = BLANK_H;
  private cv = document.createElement('canvas').getContext('2d')!;

  constructor(host: HTMLElement, doc: Doc, pdf: PdfFile | null, onUi: (u: Ui) => void, onChange: () => void, hooks: Hooks) {
    this.host = host; this.hooks = hooks; this.pdf = pdf; this.onUi = onUi; this.onChange = onChange; this.view = doc.view;
    host.textContent = '';
    this.box = { pdf: mk('div', 'bd-scroll', host), blank: mk('div', 'bd-scroll', host) };
    this.io = new IntersectionObserver(es => es.forEach(e => { const p = this.pages.find(q => q.el === e.target); if (p && this.view !== 'blank') { p.near = e.isIntersecting; void this.paper(p); } }), { root: this.box.pdf, rootMargin: '120% 0px' });
    pdf?.pages.forEach((s, i) => this.add('pdf', String(i), s.w, s.h, doc.pdf[i] || []));
    doc.blank.forEach(b => this.add('blank', b.id, BLANK_W, BLANK_H, b.items));
    const more = mk('button', 'bd-btn bd-more', this.box.blank) as HTMLButtonElement; more.type = 'button'; more.textContent = 'Add a page';
    more.onclick = () => { this.commit(); this.push(); const p = this.add('blank', newId(), BLANK_W, BLANK_H, []); this.layout(); this.done(); p.el.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
    for (const v of ['pdf', 'blank'] as const) this.box[v].addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); this.zoom(e.deltaY < 0 ? 1.08 : 1 / 1.08, v); } }, { passive: false });
    for (const v of ['pdf', 'blank'] as const) {
      // Side by side, the half you clicked last is the one the keys move.
      this.box[v].addEventListener('pointerdown', () => { if (this.at !== v) { this.at = v; this.tell(); } }, true);
      this.box[v].addEventListener('pointerdown', e => this.pull(e, this.box[v]));
    }
    this.ro = new ResizeObserver(() => { this.layout(); this.shown().forEach(p => this.drawCovers(p, p.items)); }); this.ro.observe(host);
    addEventListener('keydown', this.keys); document.addEventListener('selectionchange', this.follow);
    this.tidy(); this.setView(this.view);
    // The board's font may arrive a moment later. Then the answers are fitted again.
    void document.fonts?.load(`600 20px Figtree`).then(() => { if (!this.dead && !this.edit) this.pages.forEach(p => this.draw(p)); }).catch(() => {});
  }
  destroy() { this.last = this.getDoc(); this.dead = true; clearTimeout(this.drawT); this.ro.disconnect(); this.io.disconnect(); removeEventListener('keydown', this.keys); document.removeEventListener('selectionchange', this.follow); this.pages.forEach(p => p.stop?.()); if (this.edit) this.edit.d.onblur = null; this.edit = null; this.host.textContent = ''; }

  /** The board as it is now, with the text you are still typing. */
  getDoc(): Doc {
    if (this.dead && this.last) return this.last;
    const live = (p: Page): Item[] => {
      const e = this.edit; if (!e || e.p !== p) return p.items;
      const t = this.value(e), text = t.text;
      if (e.isNew) return text.trim() ? [...p.items, t] : p.items;
      return p.items.flatMap(x => x.id === t.id ? (text.trim() ? [t] : []) : [x]);
    };
    const pdf: Record<string, Item[]> = {}; this.of('pdf').forEach(p => { const i = live(p); if (i.length) pdf[p.key] = i; });
    return { v: 1, view: this.view, pdf, blank: this.of('blank').map(p => ({ id: p.key, items: live(p) })) };
  }
  private panes(): Pane[] { return this.view === 'both' ? ['pdf', 'blank'] : [this.view]; }
  /** The pages you can see or scroll to now. */
  private shown() { return this.panes().flatMap(v => this.of(v)); }
  private of(v: Pane) { return this.pages.filter(p => p.kind === v); }
  /** The text you are typing, as it will be kept. One color for all of it is the color of the text itself. */
  private value(e: Edit): TextItem {
    const { text: raw, c } = letters(e.d, e.t.color), text = raw.replace(/\n+$/, ''), used = c.slice(0, text.length), { tint: _old, ...rest } = e.t;
    const color = used.length && used.every(x => x === used[0]) ? used[0] : e.t.color, tint: [number, number, string][] = [];
    for (let a = 0, b = 0; a < text.length; a = b) { while (b < text.length && used[b] === used[a]) b++; if (used[a] !== color) tint.push([a, b, used[a]]); }
    void _old; return { ...rest, text, color, ...(tint.length ? { tint } : {}) };
  }

  // ── Buttons ───────────────────────────────────────────────────────────────
  private tell() {
    const e = this.edit, k = this.tool in this.color ? this.tool as keyof typeof this.color : 'type', i = this.size[this.at], cs = this.shown().flatMap(p => p.items.filter((t): t is Cover => t.type === 'cover'));
    this.onUi({ tool: this.tool, view: this.view, color: e && k === 'type' ? this.colorNow(e) : this.color[k], size: e ? e.t.size : SIZES[i], gap: !!e?.t.g, pen: this.pen, undo: !!this.undo.length || !!e?.back.length, redo: !!this.redo.length || !!e?.fore.length, zoom: { pdf: this.zoomed.pdf ? `${Math.round(this.z.pdf * 100)}%` : 'Fit', blank: this.zoomed.blank ? `${Math.round(this.z.blank * 100)}%` : 'Fit' }, covers: cs.length, closed: cs.filter(c => !c.open).length });
  }
  setTool(t: Tool) { this.commit(); this.pages.forEach(p => p.hint?.remove()); this.tool = t; this.host.dataset.tool = t; this.tell(); }
  setColor(color: string) {
    const e = this.edit; if (!e) { if (this.tool in this.color) this.color[this.tool as keyof typeof this.color] = color; return this.tell(); }
    const s = this.look0(e); let { a, b } = s;
    // Like in Word: the selected words, or the word the cursor is in. An answer in a gap changes as a whole.
    if (a === b && e.t.g) { a = 0; b = s.text.length; this.color.type = color; }
    else if (a === b && a > 0 && a < s.text.length && LETTER.test(s.text[a - 1]) && LETTER.test(s.text[a])) { while (a > 0 && LETTER.test(s.text[a - 1])) a--; while (b < s.text.length && LETTER.test(s.text[b])) b++; }
    if (a < b) { const c = [...s.c]; c.fill(color, a, b); e.now = s; this.remember(e, true); if (!a && b === s.text.length) { e.t.color = color; e.d.style.color = color; } this.write(e, { ...s, c }); this.onChange(); }
    else {   // nothing is selected: what you type next gets the color
      this.color.type = color;
      if (!s.text) { e.t.color = color; e.d.style.color = color; e.now = this.look0(e); } else e.next = { color, at: a };
    }
    this.tell();
  }
  private colorNow(e: Edit): string { if (e.next) return e.next.color; const s = this.look0(e), i = s.a < s.b ? s.a : s.a > 0 && s.text[s.a - 1] !== '\n' ? s.a - 1 : s.a; return s.c[Math.min(i, s.c.length - 1)] || e.t.color; }
  /** The letters, colors and selection of the open text. */
  private look0(e: Edit): Typing {
    const l = letters(e.d, e.t.color), s = getSelection(); let a = l.text.length, b = a;
    if (s?.rangeCount) { const r = s.getRangeAt(0); if (e.d.contains(r.startContainer) && e.d.contains(r.endContainer)) { a = before(e.d, r.startContainer, r.startOffset); b = before(e.d, r.endContainer, r.endOffset); } }
    return { ...l, a: Math.min(a, l.text.length), b: Math.min(b, l.text.length) };
  }
  /** Shows letters, colors and selection in the open text. */
  private write(e: Edit, s: Typing) {
    fill(e.d, s.text, s.c, e.t.color); const r = document.createRange(), x = getSelection(); r.setStart(...placeOf(e.d, s.a)); r.setEnd(...placeOf(e.d, s.b)); x?.removeAllRanges(); x?.addRange(r);
    e.now = this.look0(e); this.fitOpen(e);
  }
  /** Undo inside a text goes back in small steps, also over colors. */
  private remember(e: Edit, always = false) { const t = Date.now(); if (always || !e.back.length || t - e.when > 900) { e.back.push(e.now); if (e.back.length > 200) e.back.shift(); } e.when = always ? 0 : t; e.fore = []; }
  private stepIn(e: Edit, back: boolean): boolean { const from = back ? e.back : e.fore, s = from.pop(); if (!s) return false; (back ? e.fore : e.back).push(this.look0(e)); e.next = null; e.when = 0; this.write(e, s); this.onChange(); this.tell(); return true; }
  setPen(w: number) { this.pen = w; this.tell(); }
  bigger(by: number) {
    const e = this.edit; if (e?.t.g) return;
    const v = e ? e.p.kind : this.at; let i = e ? SIZES.findIndex(s => s >= e.t.size) : this.size[v]; i = Math.max(0, Math.min(SIZES.length - 1, i + by)); this.size[v] = i;
    if (e) { e.t.size = SIZES[i]; this.fitOpen(e); this.onChange(); } this.tell();
  }
  setView(v: View) {
    const was = this.view; this.commit(); this.view = v; if (v !== 'both') this.at = v; this.box.pdf.hidden = v === 'blank'; this.box.blank.hidden = v === 'pdf'; this.host.toggleAttribute('data-both', v === 'both'); this.host.dataset.tool = this.tool; this.layout();
    // A cover takes its size from the text under it, and that is only known when the page is on the screen.
    this.shown().forEach(p => { if (p.items.some(t => t.type === 'cover')) this.draw(p); }); this.tell(); if (was !== v) this.onChange();
  }
  zoom(f: number, v: Pane) {
    const sc = this.box[v], old = this.z[v], mid = (sc.scrollTop + sc.clientHeight / 2) / old, side = (sc.scrollLeft + sc.clientWidth / 2) / old;
    this.zoomed[v] = f ? Math.min(4, Math.max(.4, old * f)) : null; this.layout();
    sc.scrollTop = mid * this.z[v] - sc.clientHeight / 2; sc.scrollLeft = side * this.z[v] - sc.clientWidth / 2; this.tell();
  }

  // ── Undo ──────────────────────────────────────────────────────────────────
  // A list of items is never changed, only replaced. So a step back is just the old lists.
  private snap(): Snap { return { pdf: Object.fromEntries(this.of('pdf').map(p => [p.key, p.items])), blank: this.of('blank').map(p => ({ id: p.key, items: p.items })) }; }
  private push() { this.undo.push(this.snap()); if (this.undo.length > 200) this.undo.shift(); this.redo = []; }
  /** A cover goes away with the text it hides. */
  private tidy() { for (const p of this.pages) if (p.items.some(t => t.type === 'cover' && t.of)) { const ids = new Set(p.items.map(t => t.id)), left = p.items.filter(t => t.type !== 'cover' || !t.of || ids.has(t.of)); if (left.length < p.items.length) p.items = left; } }
  private done(p?: Page) { this.tidy(); (p ? [p] : this.pages).forEach(q => this.draw(q)); this.onChange(); this.tell(); }
  step(back: boolean) {
    if (this.edit && this.stepIn(this.edit, back)) return;
    this.commit(); const from = back ? this.undo : this.redo, to = back ? this.redo : this.undo, s = from.pop(); if (!s) return;
    to.push(this.snap()); this.of('pdf').forEach(p => { p.items = s.pdf[p.key] || []; });
    for (const p of this.of('blank')) if (!s.blank.some(b => b.id === p.key)) this.drop(p);
    s.blank.forEach((b, i) => { const p = this.of('blank').find(q => q.key === b.id); if (p) p.items = b.items; else this.add('blank', b.id, BLANK_W, BLANK_H, b.items, i); });
    this.layout(); this.done();
  }
  private keys = (e: KeyboardEvent) => {
    if (!this.host.clientWidth) return;   // another page is in front of the board, for example Feedback
    // Enter shows the next answer, with every tool.
    if (e.key === 'Enter' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !this.edit && !(e.target as HTMLElement).closest?.('input,textarea,select,button,a,[contenteditable],[role=dialog]') && !document.querySelector('.bd-menu, .bd-back, .bd-tpop') && this.covers().some(c => !c.t.open)) { e.preventDefault(); this.showNext(); return; }
    const busy = this.edit || (e.target as HTMLElement).closest?.('input,textarea,select,[contenteditable],[role=dialog]') || document.querySelector('.bd-menu, .bd-back, .bd-word, .bd-tpop');
    if (!busy && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // Esc takes the Hand. The page keys and the arrows move the page, also from a clicker.
      if (e.key === 'Escape') { if (this.tool !== 'hand') this.setTool('hand'); return; }
      const sc = this.box[this.at], far = { PageDown: .85, PageUp: -.85, ArrowDown: .12, ArrowUp: -.12 }[e.key];
      if (far) { e.preventDefault(); sc.scrollBy({ top: sc.clientHeight * far, behavior: Math.abs(far) > .5 && !e.repeat ? 'smooth' : 'auto' }); return; }
    }
    if (!(e.ctrlKey || e.metaKey) || e.altKey || (e.target as HTMLElement).closest?.('input,textarea,[contenteditable]')) return;
    const k = e.key.toLowerCase(); if (k !== 'z' && k !== 'y') return;
    e.preventDefault(); this.step(!(k === 'y' || e.shiftKey));
  };

  // ── Pages ─────────────────────────────────────────────────────────────────
  private add(kind: Pane, key: string, w: number, h: number, items: Item[], at?: number): Page {
    const el = mk('div', 'bd-page'), sheet = mk('div', 'bd-sheet', el), bg = mk('div', 'bd-bg', sheet);
    const ink = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); ink.setAttribute('class', 'bd-ink'); sheet.appendChild(ink);
    const p: Page = { key, kind, w, h, z: 1, el, sheet, bg, ink, txt: mk('div', 'bd-txt', sheet), cov: mk('div', 'bd-cov', sheet), items, text: kind === 'blank' ? { words: [], gaps: [], scan: false } : null, near: false, drawn: 0, stop: null, hint: null };
    const same = this.of(kind), before = at === undefined ? null : same[at];
    if (before) { this.box[kind].insertBefore(el, before.el); this.pages.splice(this.pages.indexOf(before), 0, p); }
    else { const more = this.box[kind].querySelector('.bd-more'); this.box[kind].insertBefore(el, more); this.pages.push(p); }
    if (kind === 'blank') {
      const x = mk('button', 'bd-del', el) as HTMLButtonElement; x.type = 'button'; x.textContent = 'Delete page';
      x.onclick = () => { this.commit(); this.push(); this.drop(p); this.layout(); this.done(); };
    }
    // Some browsers move the cursor away after a click on the page. Not while a text is open.
    sheet.addEventListener('mousedown', e => { if (!this.edit?.d.contains(e.target as Node)) e.preventDefault(); });
    sheet.addEventListener('pointerdown', e => this.down(e, p)); sheet.addEventListener('pointermove', e => this.hover(e, p)); sheet.addEventListener('pointerleave', () => p.hint?.remove());
    if (kind === 'pdf') this.io.observe(el);
    this.draw(p); return p;
  }
  private drop(p: Page) { p.el.remove(); this.pages = this.pages.filter(q => q !== p); }
  private layout() { if (!this.dead) this.panes().forEach(v => this.fit(v)); }
  private fit(v: Pane) {
    const sc = this.box[v], mine = this.of(v); if (!sc.clientWidth || !mine.length) return;
    const wide = (sc.clientWidth - 32) / mine[0].w, auto = v === 'blank' ? Math.min(wide, Math.max((sc.clientHeight - 32) / BLANK_H, wide * .6)) : Math.min(wide, 1.6), z = this.zoomed[v] || auto;
    // Side by side, an empty page is as high as its half.
    if (v === 'blank') { const low = this.view === 'both' ? Math.max(BLANK_H, Math.floor((sc.clientHeight - 106) / z)) : BLANK_H; if (low !== this.floor) { this.floor = low; for (const p of mine) p.h = this.reach(p, p.items); } }
    this.z[v] = z; this.host.toggleAttribute('data-one', this.of('blank').length < 2);
    for (const p of mine) { p.z = z; p.el.style.width = `${p.w * z}px`; p.el.style.height = `${p.h * z}px`; Object.assign(p.sheet.style, { width: `${p.w}px`, height: `${p.h}px`, transform: `scale(${z})` }); p.ink.setAttribute('viewBox', `0 0 ${p.w} ${p.h}`); }
    if (v === 'pdf') { clearTimeout(this.drawT); this.drawT = window.setTimeout(() => this.of('pdf').forEach(p => void this.paper(p)), 180); }
  }
  /** Draws the PDF page itself, sharp at this zoom. Pages far away are let go. */
  private async paper(p: Page) {
    if (!this.pdf || p.kind !== 'pdf' || this.dead) return;
    if (!p.near) { p.stop?.(); p.stop = null; p.drawn = 0; p.bg.textContent = ''; return; }
    const want = Math.min(4, p.z * Math.max(1, devicePixelRatio || 1));
    if (Math.abs(p.drawn - want) < .02) return;
    p.stop?.(); p.drawn = want; const job = this.pdf.render(Number(p.key), want); p.stop = job.stop;
    try { const c = await job.done; if (this.dead || !p.near || p.drawn !== want) return; p.bg.replaceChildren(c); p.el.removeAttribute('data-bad'); }
    catch (e: any) { if (p.drawn === want && p.near && !this.dead && !/cancel|stopped/i.test(`${e?.name} ${e?.message}`)) { console.error('Board, page:', e); p.drawn = 0; p.el.dataset.bad = ''; } return; }
    if (!p.text) try { p.text = await this.pdf.read(Number(p.key)); } catch (e) { if (!this.dead) console.error('Board, words:', e); }
  }

  // ── Words and gaps, in page units ─────────────────────────────────────────
  private pt(e: PointerEvent, p: Page): [number, number] { const r = p.sheet.getBoundingClientRect(), z = r.width / p.w; return [(e.clientX - r.left) / z, (e.clientY - r.top) / z]; }
  private typedWords(p: Page): Word[] {
    const r0 = p.sheet.getBoundingClientRect(), z = r0.width / p.w, out: Word[] = [], r = document.createRange();
    p.txt.querySelectorAll<HTMLElement>('.bd-t').forEach(t => { for (const m of letters(t, '').text.matchAll(/\S+/g)) { r.setStart(...placeOf(t, m.index)); r.setEnd(...placeOf(t, m.index + m[0].length)); const b = r.getBoundingClientRect(); if (b.width) out.push({ s: m[0], x: (b.left - r0.left) / z, y: (b.top - r0.top) / z, w: b.width / z, h: b.height / z }); } });
    return out;
  }
  /** The words you can click. A word under a closed cover is not one of them, so it never shows by accident. */
  private words(p: Page): Word[] {
    const shut = p.items.filter((t): t is Cover => t.type === 'cover' && !t.open).map(c => this.spot(p, c)).filter(r => r !== null);
    return [...(p.text?.words || []), ...this.typedWords(p)].filter(w => !shut.some(r => w.x + w.w > r.x + 2 && w.x < r.x + r.w - 2 && inside(r, r.x, w.y + w.h / 2)));
  }
  private gapAt(p: Page, x: number, y: number) { return p.text?.gaps.find(g => x >= g.x - 3 && x <= g.x + g.w + 3 && y >= g.y - g.fs * 1.35 && y <= g.y + 6); }
  private answer(p: Page, g: Gap) { return p.items.find((t): t is TextItem => t.type === 'text' && !!t.g && Math.abs(t.g.y - g.y) < 7 && t.g.x < g.x + g.w * .7 && t.g.x + t.g.w > g.x + g.w * .3); }
  private nearest(ws: Word[], x: number, y: number) { let b = 0, d = Infinity; ws.forEach((w, i) => { const q = Math.max(w.x - x, 0, x - w.x - w.w) + Math.max(w.y - y, 0, y - w.y - w.h) * 8; if (q < d) { d = q; b = i; } }); return b; }
  /** Marks from one word to another: one piece for each line, without the full stop at the end. */
  private lines(ws: Word[]): Rect[] {
    const cut = ws.map((w, i) => { if (i && i < ws.length - 1) return w; const core = w.s.replace(EDGE, ''); if (!core || core === w.s) return w; this.cv.font = '100px sans-serif'; const all = this.cv.measureText(w.s).width || 1, a = w.s.indexOf(core), from = i ? 0 : w.w * this.cv.measureText(w.s.slice(0, a)).width / all, to = i === ws.length - 1 ? w.w * this.cv.measureText(w.s.slice(0, a + core.length)).width / all : w.w; return { ...w, x: w.x + from, w: to - from }; });
    const o: Rect[] = [];
    for (const w of cut) { const l = o[o.length - 1]; if (l && Math.abs(l.y + l.h / 2 - w.y - w.h / 2) < w.h * .5 && w.x >= l.x && w.x - l.x - l.w < w.h * 3) { const low = Math.max(l.y + l.h, w.y + w.h); l.w = w.x + w.w - l.x; l.y = Math.min(l.y, w.y); l.h = low - l.y; } else o.push({ x: w.x, y: w.y, w: w.w, h: w.h }); }
    return o.map(r => ({ x: f1(r.x), y: f1(r.y), w: f1(r.w), h: f1(r.h) }));
  }

  // ── Drawing ───────────────────────────────────────────────────────────────
  private svg(t: Item): string {
    if (t.type === 'pen') return `<path d="${penPath(t.pts)}" fill="none" stroke="${t.color}" stroke-width="${t.w}" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (t.type === 'text' || t.type === 'cover' || !('rects' in t)) return '';
    return t.rects.map(r => t.type === 'hl' ? `<rect x="${f1(r.x - 2)}" y="${f1(r.y)}" width="${f1(r.w + 4)}" height="${f1(r.h)}" rx="3" fill="${t.color}"/>` : `<rect x="${f1(r.x)}" y="${f1(r.y + r.h - 1)}" width="${f1(r.w)}" height="2.6" rx="1.3" fill="${t.color}"/>`).join('');
  }
  private place(d: HTMLElement, t: TextItem, p: Page) {
    d.style.color = t.color;
    if (t.g) { const s = fitSize(d.textContent || '', t.g); Object.assign(d.style, { fontSize: `${s}px`, left: `${t.g.x}px`, width: `${t.g.w}px`, top: `${t.g.y - s * 1.25 + 1}px` }); }
    else Object.assign(d.style, { fontSize: `${t.size}px`, left: `${t.x}px`, top: `${t.y}px`, maxWidth: `${p.w - t.x - 8}px` });
  }
  private draw(p: Page, items = p.items) {
    if (this.dead) return;
    p.ink.innerHTML = [...items].sort((a, b) => Number(b.type === 'hl') - Number(a.type === 'hl')).map(t => this.svg(t)).join('');
    p.txt.textContent = '';
    for (const t of items) if (t.type === 'text') { const d = mk('div', `bd-t${t.g ? ' g' : ''}`, p.txt); d.dataset.id = t.id; fill(d, t.text, colorsOf(t), t.color); this.place(d, t, p); }
    this.drawCovers(p, items);
    if (p.kind === 'blank') this.grow(p, this.reach(p, items));
  }
  // ── Covers ────────────────────────────────────────────────────────────────
  /** Where a cover is. A cover of a text follows that text. */
  private spot(p: Page, c: Cover): Rect | null {
    if (!c.of) return c; const d = p.txt.querySelector<HTMLElement>(`[data-id="${c.of}"]`); if (!d) return null;
    const t = p.items.find(x => x.id === c.of), g = t?.type === 'text' ? t.g : undefined;
    return g ? { x: g.x, y: g.y - g.fs * 1.3, w: Math.max(g.w, d.scrollWidth + 2), h: g.fs * 1.3 + 2 } : { x: d.offsetLeft - 4, y: d.offsetTop - 2, w: d.offsetWidth + 8, h: d.offsetHeight + 4 };
  }
  private drawCovers(p: Page, items: Item[]) {
    p.cov.textContent = '';
    // A cover takes its size from its text, so it is drawn again when the board appears or changes size.
    if (this.dead) return; const typing = this.edit?.p === p ? this.edit.t.id : '';
    for (const c of items) if (c.type === 'cover' && (!c.of || c.of !== typing)) { const r = this.spot(p, c); if (!r) continue; const d = mk('div', `bd-c${c.open ? ' open' : ''}`, p.cov); d.dataset.id = c.id; if (!c.open) d.title = 'Click to show'; Object.assign(d.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` }); }
  }
  /** The covers of this view, in reading order. */
  private covers(): { p: Page; t: Cover; r: Rect }[] {
    return this.shown().flatMap(p => {
      const all = p.items.filter((t): t is Cover => t.type === 'cover').map(t => ({ p, t, r: this.spot(p, t) || t })).sort((a, b) => a.r.y - b.r.y), rows: (typeof all)[] = [];
      for (const c of all) { const row = rows[rows.length - 1]; if (row && c.r.y - row[0].r.y < 9) row.push(c); else rows.push([c]); }
      return rows.flatMap(r => r.sort((a, b) => a.r.x - b.r.x));
    });
  }
  private turn(p: Page, c: Cover, open: boolean) { this.push(); p.items = p.items.map(t => t.id === c.id ? { ...c, open } : t); this.done(p); }
  /** Covers everything you typed on these pages, and closes the covers you opened. */
  coverAll() {
    this.commit(); const mine = this.shown(), can = mine.some(p => p.items.some(t => t.type === 'cover' ? t.open : t.type === 'text' && !p.items.some(c => c.type === 'cover' && c.of === t.id)));
    if (!can) return this.hooks.say(mine.some(p => p.items.some(t => t.type === 'cover')) ? 'Everything is covered already' : 'Type the answers first. Or click a word, or drag a box over any part of the page');
    this.push();
    for (const p of mine) { const has = new Set(p.items.map(t => t.type === 'cover' ? t.of : '')); p.items = [...p.items.map(t => t.type === 'cover' && t.open ? { ...t, open: false } : t), ...p.items.filter(t => t.type === 'text' && !has.has(t.id)).map((t): Item => ({ id: newId(), type: 'cover', of: t.id, x: 0, y: 0, w: 0, h: 0, open: false }))]; }
    this.done();
  }
  showNext() {
    this.commit(); const n = this.covers().find(c => !c.t.open); if (!n) return;
    this.turn(n.p, n.t, true);
    const sc = this.box[n.p.kind], s = n.p.sheet.getBoundingClientRect(), b = sc.getBoundingClientRect(), y = s.top + n.r.y * n.p.z, low = y + n.r.h * n.p.z;
    // Near: the page slides. Far away: it jumps, so the class does not wait.
    if (y < b.top + 20 || low > b.bottom - 20) sc.scrollTo({ top: sc.scrollTop + y - b.top - sc.clientHeight * .35, behavior: Math.abs(y - b.top) > sc.clientHeight * 3 ? 'auto' : 'smooth' });
  }
  showAll() { this.commit(); if (!this.covers().some(c => !c.t.open)) return; this.push(); for (const p of this.shown()) if (p.items.some(t => t.type === 'cover' && !t.open)) p.items = p.items.map(t => t.type === 'cover' ? { ...t, open: true } : t); this.done(); }

  /** How far down a blank page is used. */
  private reach(p: Page, items: Item[]): number {
    if (!p.txt.offsetParent) return Math.max(this.floor, blankHeight(items));   // the page is not on the screen now
    let low = Math.max(this.floor, blankHeight(items.filter(t => t.type !== 'text')));
    p.txt.querySelectorAll<HTMLElement>('.bd-t').forEach(d => { low = Math.max(low, d.offsetTop + d.offsetHeight + 24); }); return Math.ceil(low);
  }
  /** Near the right edge a text moves to the left, so a word is never cut into letters. */
  private room(t: TextItem, text: string, p: Page) {
    if (t.g) return; this.cv.font = `600 ${t.size}px ${FONT}`;
    const word = text.split(/\s+/).reduce((m, w) => Math.max(m, this.cv.measureText(w).width), 0);
    t.x = f1(Math.max(4, Math.min(t.x, p.w - 14 - word))); if (p.kind === 'pdf') t.y = f1(Math.max(0, Math.min(t.y, p.h - t.size * 1.3)));
  }
  private grow(p: Page, h: number) { if (Math.abs(p.h - h) > 1) { p.h = h; this.layout(); } }

  // ── Typing ────────────────────────────────────────────────────────────────
  private open(p: Page, item: TextItem, isNew: boolean, ev?: PointerEvent) {
    this.commit(); const t = { ...item };
    let d = isNew ? null : p.txt.querySelector<HTMLElement>(`[data-id="${t.id}"]`); d ||= mk('div', `bd-t${t.g ? ' g' : ''}`, p.txt);
    d.classList.add('ed');
    // You can still change an answer under its cover. It is covered again when you finish.
    if (p.items.some(c => c.type === 'cover' && c.of === t.id)) queueMicrotask(() => { if (this.edit?.t.id === t.id) this.drawCovers(p, p.items); });
    d.contentEditable = 'true'; try { d.contentEditable = 'plaintext-only'; } catch { d.onpaste = e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData?.getData('text/plain') || ''); }; }
    // No spelling lines, corrections or suggestions from the browser on the TV.
    d.spellcheck = false; for (const [k, v] of [['writingsuggestions', 'false'], ['autocorrect', 'off'], ['autocapitalize', 'off'], ['data-gramm', 'false']]) d.setAttribute(k, v);
    d.setAttribute('role', 'textbox'); d.setAttribute('aria-label', t.g ? 'Answer' : 'Text');
    const me: Edit = { p, t, d, isNew, old: JSON.stringify([isNew ? '' : t.text, t.color, t.tint || 0]), s0: t.size, back: [], fore: [], now: { text: '', c: [], a: 0, b: 0 }, when: 0, next: null }; this.edit = me; this.place(d, t, p);
    d.oninput = () => {
      const had = me.back.length; this.remember(me);
      // The browser may bring its own pieces into the text. Only letters and our colors stay.
      if (!(d as any).composing && strange(d)) this.write(me, this.look0(me)); else { me.now = this.look0(me); this.fitOpen(me); }
      if (!had || me.next) this.tell(); this.onChange();
    };
    d.addEventListener('compositionstart', () => { (d as any).composing = true; }); d.addEventListener('compositionend', () => { (d as any).composing = false; });
    // A color you chose for what comes next.
    d.addEventListener('beforeinput', e => {
      const n = me.next, add = e.inputType === 'insertText' ? e.data : /^insert(LineBreak|Paragraph)$/.test(e.inputType) ? '\n' : null; if (!n || !add || e.isComposing) return;
      const s = this.look0(me); if (s.a !== s.b || s.a !== n.at) { me.next = null; return; }
      e.preventDefault(); this.remember(me);
      const end = s.a === s.text.length && add === '\n' ? '\n\n' : add, at = s.a + add.length;
      this.write(me, { text: s.text.slice(0, s.a) + end + s.text.slice(s.a), c: [...s.c.slice(0, s.a), ...Array.from(end, () => n.color).flatMap((c, i) => new Array<string>([...end][i].length).fill(c)), ...s.c.slice(s.a)], a: at, b: at });
      me.next = { color: n.color, at }; this.onChange(); this.tell();
    });
    d.onblur = () => { if (this.edit === me) this.commit(); };
    d.onkeydown = e => {
      if (e.isComposing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') return;   // BoardView saves
      e.stopPropagation(); const k = e.key.toLowerCase(); if (/^(Arrow|Home|End|Page)/.test(e.key)) me.next = null;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (k === 'z' || k === 'y')) { e.preventDefault(); this.stepIn(me, !(k === 'y' || e.shiftKey)); return; }
      if (e.key === 'Escape') { e.preventDefault(); this.commit(); }
      else if (t.g && (e.key === 'Tab' || e.key === 'Enter')) { e.preventDefault(); void this.nextGap(p, t.g, e.shiftKey ? -1 : 1); }
      else if (e.key === 'Tab') e.preventDefault();
    };
    d.focus({ preventScroll: true }); const s = getSelection(), r = document.createRange(); r.selectNodeContents(d); r.collapse(false);
    if (ev && !isNew) { const c = (document as any).caretRangeFromPoint?.(ev.clientX, ev.clientY) as Range | null; if (c && d.contains(c.startContainer)) { s?.removeAllRanges(); s?.addRange(c); me.now = this.look0(me); this.tell(); return; } }
    s?.removeAllRanges(); s?.addRange(r); me.now = this.look0(me); this.tell();
  }
  /** The open text keeps its place on the page while it grows. */
  private fitOpen(e: Edit) {
    const { d, t, p } = e; this.room(t, d.textContent || '', p); this.place(d, t, p);
    // At the end of a PDF page the text moves up, so its last line stays on the page.
    if (!t.g && p.kind === 'pdf' && t.y + d.offsetHeight > p.h - 4) { t.y = f1(Math.max(0, p.h - 4 - d.offsetHeight)); this.place(d, t, p); }
    if (!t.g && p.kind === 'blank' && t.y + d.offsetHeight + 24 > p.h) this.grow(p, t.y + d.offsetHeight + 24);
  }
  /** The marked color button follows the cursor. */
  private follow = () => { const e = this.edit; if (!e) return; const s = this.look0(e); if (e.next && (s.a !== s.b || s.a !== e.next.at)) e.next = null; e.now = { ...e.now, a: s.a, b: s.b }; const c = this.colorNow(e); if (c !== this.shownColor) { this.shownColor = c; this.tell(); } };
  private shownColor = '';
  commit() {
    const e = this.edit; if (!e) return; this.edit = null; e.d.onblur = null;
    const { p, t, isNew, old, s0 } = e, now = this.value(e), full = !!now.text.trim();
    if (isNew ? full : JSON.stringify([now.text, now.color, now.tint || 0]) !== old || t.size !== s0) {
      this.push();
      p.items = isNew ? [...p.items, now] : p.items.flatMap(x => x.id === t.id ? (full ? [now] : []) : [x]); this.done(p);
    } else { this.draw(p); this.tell(); }
  }
  private openGap(p: Page, g: Gap) {
    const t = this.answer(p, g); this.open(p, t || { id: newId(), type: 'text', x: 0, y: 0, size: 20, g: { x: f1(g.x), y: f1(g.y), w: f1(g.w), fs: f1(g.fs) }, color: this.color.type, text: '' }, !t);
    this.edit?.d.scrollIntoView({ block: 'nearest' });
  }
  private async nextGap(p: Page, g: Gap, dir: number) {
    this.commit(); let q: Page | undefined = p, list = p.text?.gaps || [], i = list.findIndex(x => Math.abs(x.y - g.y) < 7 && Math.abs(x.x - g.x) < 12); if (i < 0) return;
    i += dir;
    while (!list[i]) {   // go on to the next page that has gaps
      const all: Page[] = this.of('pdf'); q = all[all.indexOf(q!) + dir]; if (!q || !this.pdf) return;
      if (!q.text) { try { q.text = await this.pdf.read(Number(q.key)); } catch { return; } if (this.dead || this.edit) return; }
      list = q.text.gaps; i = dir > 0 ? 0 : list.length - 1;
    }
    this.openGap(q!, list[i]);
  }

  // ── Hand ──────────────────────────────────────────────────────────────────
  /** The Hand only moves the page. A click with it opens a cover, and changes nothing else. */
  private pull(e: PointerEvent, sc: HTMLElement) {
    if (this.tool !== 'hand' || e.button || (e.target as HTMLElement).closest('button')) return;
    const b = sc.getBoundingClientRect(); if (e.clientX > b.left + sc.clientWidth || e.clientY > b.top + sc.clientHeight) return;   // the scroll bar
    e.preventDefault(); const id = (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id, x0 = e.clientX, y0 = e.clientY, left = sc.scrollLeft, top = sc.scrollTop; let moved = false;
    try { sc.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    const m = (v: PointerEvent) => { if (v.pointerId !== e.pointerId) return; if (!moved && Math.hypot(v.clientX - x0, v.clientY - y0) < 5) return; moved = true; this.host.dataset.pull = ''; sc.scrollLeft = left + x0 - v.clientX; sc.scrollTop = top + y0 - v.clientY; };
    const u = (v: PointerEvent) => {
      if (v.pointerId !== e.pointerId) return; sc.removeEventListener('pointermove', m); sc.removeEventListener('pointerup', u); sc.removeEventListener('pointercancel', u); delete this.host.dataset.pull;
      if (moved || v.type !== 'pointerup' || this.dead) return;
      for (const p of this.pages) { const c = p.items.find((t): t is Cover => t.type === 'cover' && t.id === id && !t.open); if (c) return this.turn(p, c, true); }
    };
    sc.addEventListener('pointermove', m); sc.addEventListener('pointerup', u); sc.addEventListener('pointercancel', u);
  }

  // ── Mouse ─────────────────────────────────────────────────────────────────
  private hover(e: PointerEvent, p: Page) {
    p.hint?.remove(); if (this.edit || e.buttons || (e.target as HTMLElement).classList.contains('bd-c')) return;
    if (this.tool === 'word') { const w = this.words(p).find(q => inside(q, ...this.pt(e, p), 1)); if (w && bare(w.s)) { p.hint = mk('div', 'bd-hint', p.sheet); Object.assign(p.hint.style, { left: `${w.x - 2}px`, top: `${w.y}px`, width: `${w.w + 4}px`, height: `${w.h}px` }); } return; }
    if (this.tool !== 'type') return;
    const g = this.gapAt(p, ...this.pt(e, p)); if (!g || this.answer(p, g)) return;
    p.hint = mk('div', 'bd-hint', p.sheet); Object.assign(p.hint.style, { left: `${g.x}px`, top: `${g.y - g.fs * 1.3}px`, width: `${g.w}px`, height: `${g.fs * 1.3}px` });
  }
  private drag(e: PointerEvent, p: Page, move: (x: number, y: number) => void, up: (e: PointerEvent) => void) {
    e.preventDefault(); const s = p.sheet; try { s.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    const m = (v: PointerEvent) => { if (v.pointerId === e.pointerId) (v.getCoalescedEvents?.().length ? v.getCoalescedEvents() : [v]).forEach(c => move(...this.pt(c, p))); };
    const u = (v: PointerEvent) => { if (v.pointerId !== e.pointerId) return; s.removeEventListener('pointermove', m); s.removeEventListener('pointerup', u); s.removeEventListener('pointercancel', u); up(v); };
    s.addEventListener('pointermove', m); s.addEventListener('pointerup', u); s.addEventListener('pointercancel', u);
  }
  private down(e: PointerEvent, p: Page) {
    if (e.button || this.tool === 'hand') return; p.hint?.remove(); const el = e.target as HTMLElement;
    if (this.edit?.d.contains(el)) return;
    const [x, y] = this.pt(e, p), T = this.tool, id = el.closest<HTMLElement>('[data-id]')?.dataset.id;   // a colored word is a small piece inside its text
    // One click opens a cover, with every tool. The eraser takes it away.
    const cover = T === 'erase' ? undefined : p.items.find((t): t is Cover => t.type === 'cover' && t.id === id);
    if (cover) { e.preventDefault(); this.commit(); return this.turn(p, cover, !cover.open); }
    if (T === 'type') {
      const item = p.items.find((t): t is TextItem => t.type === 'text' && t.id === id);
      if (item) return this.grab(e, p, item, x, y);
      e.preventDefault(); const g = this.gapAt(p, x, y); if (g) return this.openGap(p, g);
      const size = SIZES[this.size[p.kind]];
      return this.open(p, { id: newId(), type: 'text', x: f1(Math.min(x, p.w - 40)), y: f1(Math.max(0, y - size * .65)), size, color: this.color.type, text: '' }, true);
    }
    this.commit();
    if (T === 'pen') {
      const pts: [number, number][] = [[f1(x), f1(y)]], t: Item = { id: newId(), type: 'pen', pts, w: p.kind === 'blank' ? this.pen * 1.6 : this.pen, color: this.color.pen };
      p.ink.insertAdjacentHTML('beforeend', this.svg(t)); const line = p.ink.lastElementChild!;
      return this.drag(e, p, (a, b) => { const l = pts[pts.length - 1]; if (Math.hypot(a - l[0], b - l[1]) < 1.2) return; pts.push([f1(a), f1(b)]); line.setAttribute('d', penPath(pts)); }, () => { this.push(); p.items = [...p.items, t]; this.done(p); });
    }
    if (T === 'erase') return this.rub(e, p, x, y);
    if (T === 'cover') return this.hide(e, p, x, y, id);
    if (T === 'word') return this.look(e, p, x, y);
    this.mark(e, p, T, x, y);
  }
  /** A text: click to change it, drag to move it. Highlighting on it moves too. */
  private grab(e: PointerEvent, p: Page, item: TextItem, x: number, y: number) {
    this.commit(); const el = p.txt.querySelector<HTMLElement>(`[data-id="${item.id}"]`); if (!el) return;
    const b: Rect = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }, start = p.items, on = new Set(start.filter(t => (t.type === 'hl' || t.type === 'ul') && t.rects.every(r => inside(b, r.x + r.w / 2, r.y + r.h / 2, 2))).map(t => t.id));
    const edge = { ...item, x: p.w }; this.room(edge, item.text, p);   // no further right than its longest word allows
    const maxX = Math.max(edge.x, item.x);
    let now: Item[] | null = null;
    this.drag(e, p, (a, c) => {
      if (item.g || (!now && Math.hypot(a - x, c - y) * p.z < 5)) return;
      const dx = Math.max(0, Math.min(maxX, item.x + a - x)) - item.x, dy = Math.max(0, Math.min(p.h - 20, item.y + c - y)) - item.y;
      now = start.map(t => t.id === item.id ? { ...item, x: f1(item.x + dx), y: f1(item.y + dy) } : (t.type === 'hl' || t.type === 'ul') && on.has(t.id) ? { ...t, rects: t.rects.map(r => ({ ...r, x: f1(r.x + dx), y: f1(r.y + dy) })) } : t); this.draw(p, now);
    }, v => { if (now) { this.push(); p.items = now; this.done(p); } else this.open(p, item, false, v); });
  }
  private mark(e: PointerEvent, p: Page, T: 'hl' | 'ul', x: number, y: number) {
    const ws = this.words(p), first = ws.length ? this.nearest(ws, x, y) : -1, onWord = first >= 0 && inside(ws[first], x, y, 10), high = p.kind === 'blank' ? 44 : 24;
    let cur: Rect[] = [], moved = false;
    const at = (a: number, b: number): Rect[] => { if (onWord) { const n = this.nearest(ws, a, b); return this.lines(ws.slice(Math.min(first, n), Math.max(first, n) + 1)); } return Math.abs(a - x) < 6 ? [] : [{ x: f1(Math.min(a, x)), y: f1(y - high / 2), w: f1(Math.abs(a - x)), h: high }]; };
    const show = () => { this.draw(p); p.ink.insertAdjacentHTML('beforeend', this.svg({ id: '', type: T, rects: cur, color: this.color[T] })); };
    if (onWord) { cur = at(x, y); show(); }
    this.drag(e, p, (a, b) => { if (Math.hypot(a - x, b - y) * p.z > 4) moved = true; if (moved) { cur = at(a, b); show(); } }, () => {
      if (!cur.length) return this.draw(p);
      const over = (r: Rect, q: Rect) => inside(r, q.x + q.w / 2, q.y + q.h / 2);
      const hit = p.items.filter((t): t is Extract<Item, { type: 'hl' | 'ul' }> => t.type === T && t.rects.some(r => over(r, cur[0]))); this.push();
      if (!moved && hit.length && hit[hit.length - 1].color === this.color[T]) p.items = p.items.filter(t => !hit.some(h => h.id === t.id));   // a second click takes it away
      else p.items = [...p.items.filter(t => !(t.type === T && t.rects.every(q => cur.some(r => over(r, q))))), { id: newId(), type: T, rects: cur, color: this.color[T] }];
      this.done(p);
    });
  }
  /** Drag a box to cover a part of the page, or click a word or a text you typed to cover it. */
  private hide(e: PointerEvent, p: Page, x: number, y: number, id?: string) {
    const c = mk('div', 'bd-c draft', p.cov); let r: Rect | null = null; c.hidden = true;
    this.drag(e, p, (a, b) => {
      a = Math.max(0, Math.min(p.w, a)); b = Math.max(0, Math.min(p.h, b)); r = { x: f1(Math.min(a, x)), y: f1(Math.min(b, y)), w: f1(Math.abs(a - x)), h: f1(Math.abs(b - y)) };
      c.hidden = false; Object.assign(c.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    }, () => {
      const add = (n: Partial<Cover>) => { this.push(); p.items = [...p.items, { id: newId(), type: 'cover', x: 0, y: 0, w: 0, h: 0, open: false, ...n }]; this.done(p); };
      if (r && r.w > 8 && r.h > 8) return add(r);
      const t = p.items.find(q => q.type === 'text' && q.id === id); c.remove();
      if (t) { const old = p.items.find((q): q is Cover => q.type === 'cover' && q.of === t.id); if (old) this.turn(p, old, false); else add({ of: t.id }); return; }
      const w = this.words(p).find(q => inside(q, x, y, 2)), b = w && this.lines([w])[0];
      if (b) add({ x: b.x - 3, y: b.y - 1, w: b.w + 6, h: b.h + 2 }); else this.hooks.say(p.text?.scan ? 'This page is a picture. Drag a box to cover a part of it' : 'Click a word to cover it, or drag a box');
    });
  }
  /** Click a word, or drag over a few words, to look them up. */
  private look(e: PointerEvent, p: Page, x: number, y: number) {
    const ws = this.words(p), first = ws.length ? this.nearest(ws, x, y) : -1;
    if (first < 0 || !inside(ws[first], x, y, 8)) { e.preventDefault(); this.hooks.say(p.text?.scan ? 'This page is a picture, so its words cannot be clicked' : 'Click a word to look it up'); return; }
    let part = [ws[first]];
    const show = () => { this.draw(p); p.ink.insertAdjacentHTML('beforeend', this.svg({ id: '', type: 'hl', rects: this.lines(part), color: '#D5D3F8' })); };
    show(); this.drag(e, p, (a, b) => { const n = this.nearest(ws, a, b); part = ws.slice(Math.min(first, n), Math.max(first, n) + 1).slice(0, 8); show(); }, () => {
      const s = part.map(w => w.s).join(' ').replace(/[.,;:!?()[\]{}"“”«»…]+(?=\s|$)|(^|\s)[()[\]{}"“”‘«»…]+/g, '$1').replace(/\s+/g, ' '), word = bare(s); this.draw(p); if (!word) return;
      const l = this.lines(part), q = l[l.length - 1], r = p.sheet.getBoundingClientRect(), z = r.width / p.w;
      this.hooks.word(word, new DOMRect(r.left + q.x * z, r.top + q.y * z, q.w * z, q.h * z));
    });
  }
  private rub(e: PointerEvent, p: Page, x: number, y: number) {
    const start = p.items, safe: Rect[] = []; let now = start, lx = x, ly = y;
    const touch = (t: Item, a: number, b: number): boolean => {
      if (t.type === 'text') { const el = p.txt.querySelector<HTMLElement>(`[data-id="${t.id}"]`); return !!el && inside({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }, a, b); }
      if (t.type === 'cover') { const r = this.spot(p, t); return !!r && inside(r, a, b); }
      if (t.type !== 'pen') return t.rects.some(r => inside(r, a, b));
      return t.pts.some((q, i) => { const o = t.pts[i - 1] || q, L = (q[0] - o[0]) ** 2 + (q[1] - o[1]) ** 2, k = L ? Math.max(0, Math.min(1, ((a - o[0]) * (q[0] - o[0]) + (b - o[1]) * (q[1] - o[1])) / L)) : 0; return Math.hypot(a - o[0] - k * (q[0] - o[0]), b - o[1] - k * (q[1] - o[1])) < 8 + t.w / 2; });
    };
    const go = (a: number, b: number) => {   // also between two quick mouse positions
      const n = Math.max(1, Math.ceil(Math.hypot(a - lx, b - ly) / 6)); let left = now;
      for (let i = 1; i <= n; i++) {
        const u = lx + (a - lx) * i / n, v = ly + (b - ly) * i / n, shut = left.filter((t): t is Cover => t.type === 'cover' && !t.open && touch(t, u, v));
        // Rubbing out a closed cover takes only the cover. What it hides stays.
        if (shut.length) { shut.forEach(c => { const r = this.spot(p, c); if (r) safe.push({ x: r.x, y: r.y, w: r.w, h: r.h }); }); left = left.filter(t => !shut.includes(t as Cover)); }
        else if (!safe.some(r => inside(r, u, v, 3))) left = left.filter(t => !touch(t, u, v));
      }
      lx = a; ly = b; if (left.length !== now.length) { now = left; const h = p.h; this.draw(p, now); if (p.h !== h) this.grow(p, h); }
    };
    go(x, y); this.drag(e, p, go, () => { if (now !== start) { this.push(); p.items = now; this.done(p); } });
  }
}
