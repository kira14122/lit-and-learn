// boardEngine.ts
// The pages of the teaching board: typing, gaps, highlighting, underlining, pen,
// eraser, undo and zoom. BoardView draws the buttons around it.
import { blankHeight, BLANK_H, BLANK_W, FONT, fitSize, penPath } from './boardPdf';
import type { PageText, PdfFile, Word } from './boardPdf';
import { newId } from './boardStore';
import type { Doc, Gap, Item, Rect } from './boardStore';

export type Tool = 'type' | 'hl' | 'ul' | 'pen' | 'erase';
export type View = 'pdf' | 'blank';
type TextItem = Extract<Item, { type: 'text' }>;
export const INK: [string, string][] = [['#1D4ED8', 'Blue'], ['#C81E1E', 'Red'], ['#08764F', 'Green'], ['#14182F', 'Black'], ['#7C2CC9', 'Purple'], ['#C2540A', 'Orange']];
export const HL: [string, string][] = [['#FFE45C', 'Yellow'], ['#A8EFC0', 'Green'], ['#A9D8FF', 'Blue'], ['#FFBFDB', 'Pink'], ['#FFCB8A', 'Orange'], ['#D9CBFF', 'Purple']];
export const SIZES = [12, 14, 17, 20, 24, 30, 38, 48, 60, 76];

export interface Ui { tool: Tool; view: View; color: string; size: number; gap: boolean; pen: number; undo: boolean; redo: boolean; zoom: string }
interface Page { key: string; kind: View; w: number; h: number; z: number; el: HTMLElement; sheet: HTMLElement; bg: HTMLElement; ink: SVGSVGElement; txt: HTMLElement; items: Item[]; text: PageText | null; near: boolean; drawn: number; stop: (() => void) | null; hint: HTMLElement | null }
interface Edit { p: Page; t: TextItem; d: HTMLElement; isNew: boolean; old: string; c0: string; s0: number }
type Snap = { pdf: Record<string, Item[]>; blank: { id: string; items: Item[] }[] };

const mk = (tag: string, cls = '', parent?: Node): HTMLElement => { const e = document.createElement(tag); if (cls) e.className = cls; parent?.appendChild(e); return e; };
const f1 = (n: number) => Math.round(n * 10) / 10;
const inside = (r: Rect, x: number, y: number, m = 0) => x >= r.x - m && x <= r.x + r.w + m && y >= r.y - m && y <= r.y + r.h + m;
const EDGE = /^[.,;:!?()[\]{}"'“”‘’«»…]+|[.,;:!?()[\]{}"'“”‘’«»…]+$/g;

export class Engine {
  private host: HTMLElement; private pdf: PdfFile | null; private onUi: (u: Ui) => void; private onChange: () => void;
  private pages: Page[] = []; private undo: Snap[] = []; private redo: Snap[] = []; private edit: Edit | null = null;
  private tool: Tool = 'type'; private view: View; private dead = false; private last: Doc | null = null;
  private color: Record<'type' | 'hl' | 'ul' | 'pen', string> = { type: INK[0][0], hl: HL[0][0], ul: INK[1][0], pen: INK[1][0] };
  private size: Record<View, number> = { pdf: 3, blank: 6 }; private pen = 3; private zoomed: Record<View, number | null> = { pdf: null, blank: null }; private z: Record<View, number> = { pdf: 1, blank: 1 };
  private box: Record<View, HTMLElement>; private ro: ResizeObserver; private io: IntersectionObserver; private drawT = 0;
  private cv = document.createElement('canvas').getContext('2d')!;

  constructor(host: HTMLElement, doc: Doc, pdf: PdfFile | null, onUi: (u: Ui) => void, onChange: () => void) {
    this.host = host; this.pdf = pdf; this.onUi = onUi; this.onChange = onChange; this.view = doc.view;
    host.textContent = '';
    this.box = { pdf: mk('div', 'bd-scroll', host), blank: mk('div', 'bd-scroll', host) };
    this.io = new IntersectionObserver(es => es.forEach(e => { const p = this.pages.find(q => q.el === e.target); if (p && this.view === 'pdf') { p.near = e.isIntersecting; void this.paper(p); } }), { root: this.box.pdf, rootMargin: '120% 0px' });
    pdf?.pages.forEach((s, i) => this.add('pdf', String(i), s.w, s.h, doc.pdf[i] || []));
    doc.blank.forEach(b => this.add('blank', b.id, BLANK_W, BLANK_H, b.items));
    const more = mk('button', 'bd-btn bd-more', this.box.blank) as HTMLButtonElement; more.type = 'button'; more.textContent = 'Add a page';
    more.onclick = () => { this.commit(); this.push(); const p = this.add('blank', newId(), BLANK_W, BLANK_H, []); this.layout(); this.done(); p.el.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
    for (const v of ['pdf', 'blank'] as const) this.box[v].addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); this.zoom(e.deltaY < 0 ? 1.08 : 1 / 1.08); } }, { passive: false });
    this.ro = new ResizeObserver(() => this.layout()); this.ro.observe(host);
    addEventListener('keydown', this.keys);
    this.setView(this.view);
    // The board's font may arrive a moment later. Then the answers are fitted again.
    void document.fonts?.load(`600 20px Figtree`).then(() => { if (!this.dead && !this.edit) this.pages.forEach(p => this.draw(p)); }).catch(() => {});
  }
  destroy() { this.last = this.getDoc(); this.dead = true; clearTimeout(this.drawT); this.ro.disconnect(); this.io.disconnect(); removeEventListener('keydown', this.keys); this.pages.forEach(p => p.stop?.()); if (this.edit) this.edit.d.onblur = null; this.edit = null; this.host.textContent = ''; }

  /** The board as it is now, with the text you are still typing. */
  getDoc(): Doc {
    if (this.dead && this.last) return this.last;
    const live = (p: Page): Item[] => {
      const e = this.edit; if (!e || e.p !== p) return p.items;
      const text = this.typed(e.d), t: TextItem = { ...e.t, text };
      if (e.isNew) return text.trim() ? [...p.items, t] : p.items;
      return p.items.flatMap(x => x.id === t.id ? (text.trim() ? [t] : []) : [x]);
    };
    const pdf: Record<string, Item[]> = {}; this.of('pdf').forEach(p => { const i = live(p); if (i.length) pdf[p.key] = i; });
    return { v: 1, view: this.view, pdf, blank: this.of('blank').map(p => ({ id: p.key, items: live(p) })) };
  }
  private of(v: View) { return this.pages.filter(p => p.kind === v); }
  private typed(d: HTMLElement) { return d.innerText.replace(/\u00a0/g, ' ').replace(/\n+$/, ''); }

  // ── Buttons ───────────────────────────────────────────────────────────────
  private tell() {
    const e = this.edit, k = this.tool === 'erase' ? 'type' : this.tool, i = this.size[this.view];
    this.onUi({ tool: this.tool, view: this.view, color: e && k === 'type' ? e.t.color : this.color[k], size: e ? e.t.size : SIZES[i], gap: !!e?.t.g, pen: this.pen, undo: !!this.undo.length, redo: !!this.redo.length, zoom: this.zoomed[this.view] ? `${Math.round(this.z[this.view] * 100)}%` : 'Fit' });
  }
  setTool(t: Tool) { this.commit(); this.tool = t; this.host.dataset.tool = t; this.tell(); }
  setColor(c: string) { if (this.tool !== 'erase') this.color[this.tool] = c; if (this.edit) { this.edit.t.color = c; this.edit.d.style.color = c; this.onChange(); } this.tell(); }
  setPen(w: number) { this.pen = w; this.tell(); }
  bigger(by: number) {
    const e = this.edit; if (e?.t.g) return;
    let i = e ? SIZES.findIndex(s => s >= e.t.size) : this.size[this.view]; i = Math.max(0, Math.min(SIZES.length - 1, i + by)); this.size[this.view] = i;
    if (e) { e.t.size = SIZES[i]; this.room(e.t, e.d.textContent || '', e.p); this.place(e.d, e.t, e.p); this.onChange(); } this.tell();
  }
  setView(v: View) {
    const was = this.view; this.commit(); this.view = v; this.box.pdf.hidden = v !== 'pdf'; this.box.blank.hidden = v !== 'blank'; this.host.dataset.tool = this.tool; this.layout(); this.tell(); if (was !== v) this.onChange();
  }
  zoom(f: number) {
    const v = this.view, sc = this.box[v], old = this.z[v], mid = (sc.scrollTop + sc.clientHeight / 2) / old, side = (sc.scrollLeft + sc.clientWidth / 2) / old;
    this.zoomed[v] = f ? Math.min(4, Math.max(.4, old * f)) : null; this.layout();
    sc.scrollTop = mid * this.z[v] - sc.clientHeight / 2; sc.scrollLeft = side * this.z[v] - sc.clientWidth / 2; this.tell();
  }

  // ── Undo ──────────────────────────────────────────────────────────────────
  // A list of items is never changed, only replaced. So a step back is just the old lists.
  private snap(): Snap { return { pdf: Object.fromEntries(this.of('pdf').map(p => [p.key, p.items])), blank: this.of('blank').map(p => ({ id: p.key, items: p.items })) }; }
  private push() { this.undo.push(this.snap()); if (this.undo.length > 200) this.undo.shift(); this.redo = []; }
  private done(p?: Page) { (p ? [p] : this.pages).forEach(q => this.draw(q)); this.onChange(); this.tell(); }
  step(back: boolean) {
    this.commit(); const from = back ? this.undo : this.redo, to = back ? this.redo : this.undo, s = from.pop(); if (!s) return;
    to.push(this.snap()); this.of('pdf').forEach(p => { p.items = s.pdf[p.key] || []; });
    for (const p of this.of('blank')) if (!s.blank.some(b => b.id === p.key)) this.drop(p);
    s.blank.forEach((b, i) => { const p = this.of('blank').find(q => q.key === b.id); if (p) p.items = b.items; else this.add('blank', b.id, BLANK_W, BLANK_H, b.items, i); });
    this.layout(); this.done();
  }
  private keys = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || (e.target as HTMLElement).closest?.('input,textarea,[contenteditable]')) return;
    const k = e.key.toLowerCase(); if (k !== 'z' && k !== 'y') return;
    e.preventDefault(); this.step(!(k === 'y' || e.shiftKey));
  };

  // ── Pages ─────────────────────────────────────────────────────────────────
  private add(kind: View, key: string, w: number, h: number, items: Item[], at?: number): Page {
    const el = mk('div', 'bd-page'), sheet = mk('div', 'bd-sheet', el), bg = mk('div', 'bd-bg', sheet);
    const ink = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); ink.setAttribute('class', 'bd-ink'); sheet.appendChild(ink);
    const p: Page = { key, kind, w, h, z: 1, el, sheet, bg, ink, txt: mk('div', 'bd-txt', sheet), items, text: kind === 'blank' ? { words: [], gaps: [], scan: false } : null, near: false, drawn: 0, stop: null, hint: null };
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
  private layout() {
    if (this.dead) return;
    const v = this.view, sc = this.box[v], mine = this.of(v); if (!sc.clientWidth || !mine.length) return;
    const wide = (sc.clientWidth - 32) / mine[0].w, auto = v === 'blank' ? Math.min(wide, Math.max((sc.clientHeight - 32) / BLANK_H, wide * .6)) : Math.min(wide, 1.6), z = this.zoomed[v] || auto;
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
    p.txt.querySelectorAll('.bd-t').forEach(t => { const n = t.firstChild; if (n?.nodeType !== 3) return; for (const m of (n as Text).data.matchAll(/\S+/g)) { r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); const b = r.getBoundingClientRect(); if (b.width) out.push({ s: m[0], x: (b.left - r0.left) / z, y: (b.top - r0.top) / z, w: b.width / z, h: b.height / z }); } });
    return out;
  }
  private words(p: Page): Word[] { return [...(p.text?.words || []), ...this.typedWords(p)]; }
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
    if (t.type === 'text') return '';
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
    for (const t of items) if (t.type === 'text') { const d = mk('div', `bd-t${t.g ? ' g' : ''}`, p.txt); d.dataset.id = t.id; d.textContent = t.text; this.place(d, t, p); }
    if (p.kind === 'blank') this.grow(p, this.reach(p, items));
  }
  /** How far down a blank page is used. */
  private reach(p: Page, items: Item[]): number {
    if (!p.txt.offsetParent) return blankHeight(items);   // the page is not on the screen now
    let low = blankHeight(items.filter(t => t.type !== 'text'));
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
    d.classList.add('ed'); d.contentEditable = 'true'; try { d.contentEditable = 'plaintext-only'; } catch { d.onpaste = e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData?.getData('text/plain') || ''); }; }
    // No spelling lines, corrections or suggestions from the browser on the TV.
    d.spellcheck = false; for (const [k, v] of [['writingsuggestions', 'false'], ['autocorrect', 'off'], ['autocapitalize', 'off'], ['data-gramm', 'false']]) d.setAttribute(k, v);
    d.setAttribute('role', 'textbox'); d.setAttribute('aria-label', t.g ? 'Answer' : 'Text');
    const me: Edit = { p, t, d, isNew, old: isNew ? '' : t.text, c0: t.color, s0: t.size }; this.edit = me; this.place(d, t, p);
    d.oninput = () => { this.room(t, d.textContent || '', p); this.place(d, t, p);
      // At the end of a PDF page the text moves up, so its last line stays on the page.
      if (!t.g && p.kind === 'pdf' && t.y + d.offsetHeight > p.h - 4) { t.y = f1(Math.max(0, p.h - 4 - d.offsetHeight)); this.place(d, t, p); }
      if (!t.g && p.kind === 'blank' && t.y + d.offsetHeight + 24 > p.h) this.grow(p, t.y + d.offsetHeight + 24); this.onChange(); };
    d.onblur = () => { if (this.edit === me) this.commit(); };
    d.onkeydown = e => {
      if (e.isComposing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') return;   // BoardView saves
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); this.commit(); }
      else if (t.g && (e.key === 'Tab' || e.key === 'Enter')) { e.preventDefault(); void this.nextGap(p, t.g, e.shiftKey ? -1 : 1); }
      else if (e.key === 'Tab') e.preventDefault();
    };
    d.focus({ preventScroll: true }); const s = getSelection(), r = document.createRange(); r.selectNodeContents(d); r.collapse(false);
    if (ev && !isNew) { const c = (document as any).caretRangeFromPoint?.(ev.clientX, ev.clientY) as Range | null; if (c && d.contains(c.startContainer)) { s?.removeAllRanges(); s?.addRange(c); this.tell(); return; } }
    s?.removeAllRanges(); s?.addRange(r); this.tell();
  }
  commit() {
    const e = this.edit; if (!e) return; this.edit = null; e.d.onblur = null;
    const { p, t, isNew, old, c0, s0 } = e, text = this.typed(e.d), full = !!text.trim();
    if (isNew ? full : text !== old || t.color !== c0 || t.size !== s0) {
      this.push(); const now: TextItem = { ...t, text };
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

  // ── Mouse ─────────────────────────────────────────────────────────────────
  private hover(e: PointerEvent, p: Page) {
    p.hint?.remove(); if (this.tool !== 'type' || this.edit || e.buttons) return;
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
    if (e.button) return; p.hint?.remove(); const el = e.target as HTMLElement;
    if (this.edit?.d.contains(el)) return;
    const [x, y] = this.pt(e, p), T = this.tool, id = el.dataset?.id;
    if (T === 'type') {
      const item = p.items.find((t): t is TextItem => t.type === 'text' && t.id === id);
      if (item) return this.grab(e, p, item, x, y);
      e.preventDefault(); const g = this.gapAt(p, x, y); if (g) return this.openGap(p, g);
      const size = SIZES[this.size[this.view]];
      return this.open(p, { id: newId(), type: 'text', x: f1(Math.min(x, p.w - 40)), y: f1(Math.max(0, y - size * .65)), size, color: this.color.type, text: '' }, true);
    }
    this.commit();
    if (T === 'pen') {
      const pts: [number, number][] = [[f1(x), f1(y)]], t: Item = { id: newId(), type: 'pen', pts, w: p.kind === 'blank' ? this.pen * 1.6 : this.pen, color: this.color.pen };
      p.ink.insertAdjacentHTML('beforeend', this.svg(t)); const line = p.ink.lastElementChild!;
      return this.drag(e, p, (a, b) => { const l = pts[pts.length - 1]; if (Math.hypot(a - l[0], b - l[1]) < 1.2) return; pts.push([f1(a), f1(b)]); line.setAttribute('d', penPath(pts)); }, () => { this.push(); p.items = [...p.items, t]; this.done(p); });
    }
    if (T === 'erase') return this.rub(e, p, x, y);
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
      const hit = p.items.filter(t => t.type === T && t.rects.some(r => over(r, cur[0]))); this.push();
      if (!moved && hit.length && hit[hit.length - 1].color === this.color[T]) p.items = p.items.filter(t => !hit.includes(t));   // a second click takes it away
      else p.items = [...p.items.filter(t => !(t.type === T && t.rects.every(q => cur.some(r => over(r, q))))), { id: newId(), type: T, rects: cur, color: this.color[T] }];
      this.done(p);
    });
  }
  private rub(e: PointerEvent, p: Page, x: number, y: number) {
    const start = p.items; let now = start, lx = x, ly = y;
    const touch = (t: Item, a: number, b: number): boolean => {
      if (t.type === 'text') { const el = p.txt.querySelector<HTMLElement>(`[data-id="${t.id}"]`); return !!el && inside({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }, a, b); }
      if (t.type !== 'pen') return t.rects.some(r => inside(r, a, b));
      return t.pts.some((q, i) => { const o = t.pts[i - 1] || q, L = (q[0] - o[0]) ** 2 + (q[1] - o[1]) ** 2, k = L ? Math.max(0, Math.min(1, ((a - o[0]) * (q[0] - o[0]) + (b - o[1]) * (q[1] - o[1])) / L)) : 0; return Math.hypot(a - o[0] - k * (q[0] - o[0]), b - o[1] - k * (q[1] - o[1])) < 8 + t.w / 2; });
    };
    const go = (a: number, b: number) => {   // also between two quick mouse positions
      const n = Math.max(1, Math.ceil(Math.hypot(a - lx, b - ly) / 6)); let left = now;
      for (let i = 1; i <= n; i++) left = left.filter(t => !touch(t, lx + (a - lx) * i / n, ly + (b - ly) * i / n));
      lx = a; ly = b; if (left.length !== now.length) { now = left; const h = p.h; this.draw(p, now); if (p.h !== h) this.grow(p, h); }
    };
    go(x, y); this.drag(e, p, go, () => { if (now !== start) { this.push(); p.items = now; this.done(p); } });
  }
}
