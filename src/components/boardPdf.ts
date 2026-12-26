// boardPdf.ts
// Reads PDFs for the teaching board (with PDF.js), finds the words and the gaps
// on each page, and makes the "Save as PDF" file (with pdf-lib).
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { Doc, Gap, Item, Rect } from './boardStore';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
// These files are only needed by some PDFs (scans, rare fonts). They are in the public folder.
const HELP = `${location.origin}/pdfjs/`;

export const PAGE_W = 816;               // every PDF page is 816 units wide on the board
export const BLANK_W = 1280, BLANK_H = 720;
export const FONT = "Figtree, system-ui, -apple-system, 'Segoe UI', sans-serif";
export interface Word extends Rect { s: string }
export interface PageText { words: Word[]; gaps: Gap[]; scan: boolean }

export class PdfFile {
  pages: { w: number; h: number }[] = [];
  private doc: any; private texts = new Map<number, Promise<PageText>>();
  private constructor(doc: any) { this.doc = doc; }

  static async open(data: ArrayBuffer): Promise<PdfFile> {
    // The reader uses up the data it gets, so it gets its own copy.
    const doc = await pdfjs.getDocument({ data: new Uint8Array(data.slice(0)), cMapUrl: `${HELP}cmaps/`, cMapPacked: true, standardFontDataUrl: `${HELP}standard_fonts/`, wasmUrl: `${HELP}wasm/`, iccUrl: `${HELP}iccs/` }).promise;
    const f = new PdfFile(doc);
    for (let i = 1; i <= doc.numPages; i++) { const v = (await doc.getPage(i)).getViewport({ scale: 1 }); f.pages.push({ w: PAGE_W, h: v.height * PAGE_W / v.width }); }
    return f;
  }
  /** Draws a page. scale 1 = 816 pixels wide. */
  render(i: number, scale: number): { done: Promise<HTMLCanvasElement>; stop: () => void } {
    let task: any = null, off = false;
    const done = (async () => {
      const page = await this.doc.getPage(i + 1), k = PAGE_W / page.getViewport({ scale: 1 }).width;
      if (off) throw new Error('stopped');
      const h = this.pages[i].h, safe = Math.min(scale, 5000 / Math.max(PAGE_W, h), Math.sqrt(16e6 / (PAGE_W * h)));
      const viewport = page.getViewport({ scale: k * safe }), canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
      task = page.render({ canvas, viewport }); await task.promise;
      return canvas;
    })();
    return { done, stop: () => { off = true; task?.cancel(); } };
  }
  read(i: number): Promise<PageText> {
    let t = this.texts.get(i);
    if (!t) { t = this.scan(i); this.texts.set(i, t); t.catch(() => this.texts.delete(i)); }
    return t;
  }
  close() { void this.doc.loadingTask.destroy(); }

  private async scan(i: number): Promise<PageText> {
    const page = await this.doc.getPage(i + 1), k = PAGE_W / page.getViewport({ scale: 1 }).width, view = page.getViewport({ scale: k * 2 });
    const canvas = document.createElement('canvas'); canvas.width = Math.round(view.width); canvas.height = Math.round(view.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    await page.render({ canvas, canvasContext: ctx, viewport: view }).promise;
    const W = canvas.width, H = canvas.height, px = ctx.getImageData(0, 0, W, H).data;
    const under = (x: number, y: number, n: number) => { if (x < 0 || y < 0 || x >= W || y >= H) return false; const p = (y * W + x) * 4; return px[p] + px[p + 1] + px[p + 2] < n; };
    const dark = (x: number, y: number) => under(x, y, 480), grey = (x: number, y: number) => under(x, y, 640);
    canvas.width = 0;
    const text = await page.getTextContent();
    const words: Word[] = [], dots: { x: number; y: number; w: number }[] = [], heights: number[] = [];
    let join: { end: number; base: number } | null = null;
    for (const it of text.items as any[]) {
      if (!it.str) continue;
      const m = pdfjs.Util.transform(view.transform, it.transform), fs = Math.hypot(m[2], m[3]) / 2, x = m[4] / 2, base = m[5] / 2, wide = it.width * k;
      if (!it.str.trim()) { join = null; continue; }
      if (Math.abs(m[1]) > Math.abs(m[0]) * .2 || !wide) { join = null; continue; }   // turned text
      heights.push(fs);
      const fam = String((text.styles as any)[it.fontName]?.fontFamily || ''); pen.font = `100px ${/sans/.test(fam) ? 'sans-serif' : /mono/.test(fam) ? 'monospace' : 'serif'}`;
      const total = pen.measureText(it.str).width || 1, at = (n: number) => x + wide * pen.measureText(it.str.slice(0, n)).width / total;
      // Where a space should be, look for the white space that is really there.
      const white = (from: number, to: number): [number, number] => {
        const c = from + (to - from) / 2, reach = Math.max(fs * .55, (to - from) * .8), a = Math.round((c - reach) * 2), b = Math.round((c + reach) * 2), top = Math.round((base - fs * .72) * 2), low = Math.round((base + fs * .12) * 2);
        let best: [number, number] | null = null, s = -1, far = 1e9;
        for (let xx = a; xx <= b + 1; xx++) {
          let ink = xx > b; for (let yy = top; !ink && yy <= low; yy += 1) ink = dark(xx, yy);
          if (!ink) { if (s < 0) s = xx; } else if (s >= 0) { const w = xx - s, d = Math.abs((s + xx) / 4 - c) - w * .6; if (w >= Math.max(2, fs * .2) && d < far) { far = d; best = [s / 2, xx / 2]; } s = -1; }
        }
        return best || [from, to];
      };
      const parts = [...it.str.matchAll(/[^\s_…]+/g)] as RegExpMatchArray[];
      let left = parts.length ? at(parts[0].index!) : x;
      parts.forEach((q, n) => {
        const end = q.index! + q[0].length, next = parts[n + 1]; let a = left, b = at(end);
        if (next) { const between = it.str.slice(end, next.index); if (/^\s+$/.test(between)) { [b, left] = white(b, at(next.index!)); } else left = at(next.index!); }
        if (/^[.·]{3,}$/.test(q[0]) || b <= a) return;
        const last = words[words.length - 1];
        if (last && join && n === 0 && !/^\s/.test(it.str) && Math.abs(join.base - base) < 2 && Math.abs(a - join.end) < fs * .14) { last.s += q[0]; last.w = b - last.x; }
        else words.push({ s: q[0], x: a, y: base - fs * .92, w: b - a, h: fs * 1.18 });
      });
      join = /[\s_…]$/.test(it.str) ? null : { end: x + wide, base };
      for (const q of it.str.matchAll(/[.…·]{3,}(?:\s*[.…·]{3,})*|…+/g)) { const a = at(q.index!), b = at(q.index! + q[0].length); if (b - a > 24) dots.push({ x: a, y: base + 1, w: b - a }); }
    }
    heights.sort((a, b) => a - b);
    const body = Math.max(13, Math.min(26, (heights[heights.length >> 1] || 15) * 1.12));

    // Answer lines: thin dark lines with nothing written just above them. This also works on scans.
    const found: { x: number; y: number; w: number }[] = [], wide: { x: number; y: number; w: number }[] = [];
    for (let y = 26; y < H - 3; y++) for (let x = 0; x < W;) {
      if (!dark(x, y)) { x++; continue; }
      let e = x, miss = 0; while (e < W && miss < 4) { if (dark(e, y)) miss = 0; else miss++; e++; } e -= miss;
      // A pale line can look broken. Its real ends are where even the grey stops.
      let from = x, to = e; while (from > 0 && grey(from - 1, y)) from--; while (to < W && grey(to, y)) to++;
      const len = to - from;
      if (len > 44 && len < W * .95 && ![...found, ...wide].some(q => y - q.y < 10 && q.x < to && q.x + q.w > from)) {
        let ink = 0, thick = 0; const mid = from + (len >> 1);
        while (thick < 12 && dark(mid, y + thick)) thick++;
        for (let yy = y - 22; yy < y - 4; yy += 2) for (let xx = from + 2; xx < to - 2; xx += 2) if (dark(xx, yy)) ink++;
        // The side of a box or a table goes up or down from the end of the line.
        const side = (cx: number) => { for (let d = -3; d <= 3; d++) { let up = 0, down = 0; while (up < 20 && grey(cx + d, y - 1 - up)) up++; while (down < 20 && grey(cx + d, y + thick + down)) down++; if (up >= 16 || down >= 16) return true; } return false; };
        if (thick < 8 && ink < len * .045 && !side(from) && !side(to - 1)) (len < W * .8 ? found : wide).push({ x: from, y, w: len });
      }
      x = to + 1;
    }
    // A line across the whole page can be a decoration. Two or more of the same, one below the other, are lines to write on.
    for (const q of wide) if (wide.some(o => o !== q && Math.abs(o.x - q.x) < 12 && Math.abs(o.w - q.w) < 24 && Math.abs(o.y - q.y) > 28 && Math.abs(o.y - q.y) < 150)) found.push(q);
    const gaps: Gap[] = found.map(q => ({ x: q.x / 2, y: q.y / 2 + 1, w: q.w / 2, fs: body }));
    for (const d of dots) if (!gaps.some(q => Math.abs(q.y - d.y) < 8 && q.x < d.x + d.w && q.x + q.w > d.x)) gaps.push({ ...d, fs: body });
    gaps.sort((a, b) => Math.abs(a.y - b.y) > 7 ? a.y - b.y : a.x - b.x);
    return { words, gaps, scan: !words.length };
  }
}
const pen = document.createElement('canvas').getContext('2d')!;

// ── Shared drawing ──────────────────────────────────────────────────────────
const n1 = (n: number) => Math.round(n * 10) / 10;
export const penPath = (q: [number, number][]): string => q.length < 2 ? `M${q[0]}l.1 0`
  : `M${q[0].map(n1)}${q.slice(1).map((a, i) => `Q${q[i].map(n1)} ${[(q[i][0] + a[0]) / 2, (q[i][1] + a[1]) / 2].map(n1)}`).join('')}L${q[q.length - 1].map(n1)}`;
type TextOf = Extract<Item, { type: 'text' }>;
/** The color of every letter of a text. */
export const colorsOf = (t: Pick<TextOf, 'text' | 'color' | 'tint'>): string[] => {
  const c = new Array<string>(t.text.length).fill(t.color);
  for (const r of Array.isArray(t.tint) ? t.tint : []) if (Array.isArray(r) && typeof r[2] === 'string') c.fill(r[2], Math.max(0, r[0]), Math.max(0, r[1]));
  return c;
};
/** The text size that fits a gap: the size of the page's own text, smaller for a long answer. */
export const fitSize = (s: string, g: Gap): number => { pen.font = `600 100px ${FONT}`; return Math.max(8, Math.min(g.fs, (g.w - 4) / ((pen.measureText(s || ' ').width || 1) / 100))); };

// ── Save as PDF ─────────────────────────────────────────────────────────────
const LINE = 1.25;
/** The lines of a text as the board shows them, so the saved PDF looks the same. */
interface Line { s: string; x: number; y: number; size: number; c: string[] }
const linesOf = (t: TextOf, width: number): Line[] => {
  const colors = colorsOf(t);
  if (t.g) { const size = fitSize(t.text, t.g); return [{ s: t.text, x: t.g.x + 3, y: t.g.y - size * LINE + 1, size, c: colors }]; }
  const box = document.createElement('div');
  box.style.cssText = `position:fixed;left:0;top:0;visibility:hidden;white-space:pre-wrap;overflow-wrap:break-word;width:max-content;max-width:${width - t.x - 8}px;line-height:${LINE};font-size:${t.size}px;font-weight:600`;
  box.style.setProperty('font-family', FONT, 'important'); box.textContent = t.text; document.body.append(box);
  const out: Line[] = [], node = box.firstChild, r = document.createRange(), step = t.size * LINE;
  if (node) { let last = -1; for (let i = 0; i < t.text.length;) { const n = (t.text.codePointAt(i) || 0) > 65535 ? 2 : 1, ch = t.text.slice(i, i + n); r.setStart(node, i); r.setEnd(node, i + n); const color = colors[i]; i += n; if (ch === '\n') { last = -1; continue; } const b = r.getClientRects()[0]; if (!b) continue; const row = Math.round((b.top + b.height / 2) / step - .5); if (row !== last || !out.length) { out.push({ s: '', x: t.x, y: t.y + row * step, size: t.size, c: [] }); last = row; } const l = out[out.length - 1]; l.s += ch; for (let k = 0; k < n; k++) l.c.push(color); } }
  box.remove(); return out;
};
const paint = async (items: Item[], w: number, h: number, layer: 'ink' | 'text'): Promise<Uint8Array | null> => {
  // Covers are only for the class. The saved PDF shows everything.
  const mine = items.filter(t => t.type !== 'cover' && (t.type === 'text') === (layer === 'text')); if (!mine.length) return null;
  const k = Math.min(3, 4000 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d')!; g.scale(c.width / w, c.height / h);
  for (const t of [...mine].sort((a, b) => Number(b.type === 'hl') - Number(a.type === 'hl'))) {
    if (t.type === 'cover') continue;
    g.fillStyle = g.strokeStyle = t.color;
    if (t.type === 'hl') for (const r of t.rects) { g.beginPath(); g.roundRect(r.x - 2, r.y, r.w + 4, r.h, 3); g.fill(); }
    else if (t.type === 'ul') for (const r of t.rects) g.fillRect(r.x, r.y + r.h - 1, r.w, 2.6);
    else if (t.type === 'pen') { g.lineWidth = t.w; g.lineCap = g.lineJoin = 'round'; g.stroke(new Path2D(penPath(t.pts))); }
    else if (t.type === 'text') { g.textBaseline = 'middle'; for (const l of linesOf(t, w)) { g.font = `600 ${l.size}px ${FONT}`; for (let a = 0, b = 0; a < l.s.length; a = b) { while (b < l.s.length && l.c[b] === l.c[a]) b++; g.fillStyle = l.c[a]; g.fillText(l.s.slice(a, b), l.x + g.measureText(l.s.slice(0, a)).width, l.y + l.size * LINE / 2 + l.size * .03); } } }
  }
  const blob = await new Promise<Blob | null>(done => c.toBlob(done, 'image/png')); c.width = 0;
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
};

export const makePdf = async (name: string, doc: Doc, data: ArrayBuffer | null, file: PdfFile | null): Promise<Blob> => {
  const { PDFDocument, BlendMode, degrees } = await import('pdf-lib');
  await document.fonts.load(`600 20px Figtree`).catch(() => []);
  let out: any = null;
  if (data && file) {
    try { out = await PDFDocument.load(data.slice(0)); if (out.getPageCount() !== file.pages.length) out = null; } catch (e) { console.warn('Board: this PDF is saved as pictures.', e); }
    if (!out) {   // a protected PDF cannot be copied, so its pages are saved as pictures
      out = await PDFDocument.create();
      for (let i = 0; i < file.pages.length; i++) { const { h } = file.pages[i], c = await file.render(i, 2.2).done, img = await out.embedJpg(c.toDataURL('image/jpeg', .9)); c.width = 0; out.addPage([612, h * .75]).drawImage(img, { x: 0, y: 0, width: 612, height: h * .75 }); }
    }
    for (let i = 0; i < file.pages.length; i++) {
      const items = doc.pdf[i] || []; if (!items.length) continue;
      const page = out.getPage(i), box = page.getCropBox(), turn = ((page.getRotation().angle % 360) + 360) % 360, side = turn % 180 !== 0;
      const at = { 0: [box.x, box.y], 90: [box.x + box.width, box.y], 180: [box.x + box.width, box.y + box.height], 270: [box.x, box.y + box.height] }[turn as 0] || [box.x, box.y];
      const where = { x: at[0], y: at[1], width: side ? box.height : box.width, height: side ? box.width : box.height, rotate: degrees(turn) };
      for (const layer of ['ink', 'text'] as const) { const png = await paint(items, file.pages[i].w, file.pages[i].h, layer); if (png) page.drawImage(await out.embedPng(png), { ...where, blendMode: layer === 'ink' ? BlendMode.Multiply : BlendMode.Normal }); }
    }
  }
  out ||= await PDFDocument.create();
  const blanks = doc.blank.filter(b => b.items.some(t => t.type !== 'cover'));
  for (const b of blanks) {
    const h = blankHeight(b.items), page = out.addPage([792, 612]), k = Math.min(744 / BLANK_W, 564 / h), size = { x: (792 - BLANK_W * k) / 2, y: 588 - h * k, width: BLANK_W * k, height: h * k };
    for (const layer of ['ink', 'text'] as const) { const png = await paint(b.items, BLANK_W, h, layer); if (png) page.drawImage(await out.embedPng(png), size); }
  }
  if (!out.getPageCount()) out.addPage([792, 612]);
  out.setTitle(name);
  return new Blob([await out.save()], { type: 'application/pdf' });
};
/** A blank page grows when you write past its end. */
export const blankHeight = (items: Item[]): number => Math.ceil(Math.max(BLANK_H, ...items.map(t => {
  if (t.type === 'text') return Math.max(t.y, ...linesOf(t, BLANK_W).map(l => l.y + l.size * LINE)) + 24;
  if (t.type === 'cover') return t.of ? 0 : t.y + t.h + 24;
  return (t.type === 'pen' ? t.pts.reduce((m, p) => Math.max(m, p[1]), 0) : t.rects.reduce((m, r) => Math.max(m, r.y + r.h), 0)) + 24;
})));
