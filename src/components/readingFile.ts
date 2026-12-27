// readingFile.ts
// Takes the words out of a Word or PDF file, in the browser. The file is not sent anywhere.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
/** One file out of a .docx, which is a zip file. */
const unzip = async (b: ArrayBuffer, name: string): Promise<string | null> => {
  const v = new DataView(b), u = new Uint8Array(b); let e = u.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('not a docx');
  let p = v.getUint32(e + 16, true);
  for (let n = v.getUint16(e + 10, true); n > 0 && v.getUint32(p, true) === 0x02014b50; n--) {
    const how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), a = v.getUint16(p + 28, true), x = v.getUint16(p + 30, true), c = v.getUint16(p + 32, true), at = v.getUint32(p + 42, true);
    if (new TextDecoder().decode(u.subarray(p + 46, p + 46 + a)) === name) {
      const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), data = u.slice(from, from + size); if (!how) return new TextDecoder().decode(data);
      return await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
    p += 46 + a + x + c;
  }
  return null;
};
const kids = (e: Element, n: string) => [...e.children].filter(x => x.localName === n && x.namespaceURI === NS), val = (e: Element | undefined) => e?.getAttributeNS(NS, 'val') ?? '';
const roman = (n: number) => { let s = ''; for (const [v, r] of [[10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']] as const) while (n >= v) { s += r; n -= v; } return s; };
const fmt = (f: string, n: number) => f === 'upperLetter' ? String.fromCharCode(64 + ((n - 1) % 26) + 1) : f === 'lowerLetter' ? String.fromCharCode(96 + ((n - 1) % 26) + 1) : f === 'lowerRoman' ? roman(n) : f === 'upperRoman' ? roman(n).toUpperCase() : String(n);

/** Word writes the numbers of a list itself. This gives each one the number that you see on the page. */
export const docxText = async (file: ArrayBuffer): Promise<string> => {
  const read = async (n: string) => { const s = await unzip(file, n); return s ? new DOMParser().parseFromString(s, 'application/xml') : null; }, main = await read('word/document.xml'), num = await read('word/numbering.xml'); if (!main) throw new Error('not a docx');
  const abs = new Map<string, Map<string, { f: string; t: string; from: number }>>(), nums = new Map<string, { a: string; over: Map<string, number> }>(), at = new Map<string, number[]>();
  if (num) { for (const a of kids(num.documentElement, 'abstractNum')) abs.set(a.getAttributeNS(NS, 'abstractNumId') || '', new Map(kids(a, 'lvl').map(l => [l.getAttributeNS(NS, 'ilvl') || '0', { f: val(kids(l, 'numFmt')[0]), t: val(kids(l, 'lvlText')[0]), from: Number(val(kids(l, 'start')[0]) || 1) }])));
    for (const n of kids(num.documentElement, 'num')) nums.set(n.getAttributeNS(NS, 'numId') || '', { a: val(kids(n, 'abstractNumId')[0]), over: new Map(kids(n, 'lvlOverride').flatMap(o => kids(o, 'startOverride').map(s => [o.getAttributeNS(NS, 'ilvl') || '0', Number(val(s))] as [string, number]))) }); }
  const words = (e: Element): string => [...e.children].map(c => { const n = c.localName; return n === 't' ? c.textContent || '' : n === 'tab' ? (c.parentElement?.localName === 'r' ? ' ' : '') : n === 'br' || n === 'cr' ? '\n' : n === 'noBreakHyphen' ? '-' : n === 'del' || n === 'Fallback' || n === 'pPr' || n === 'rPr' || n === 'instrText' ? '' : n === 'p' ? `${words(c)}\n` : words(c); }).join('');
  const label = (p: Element): string => {
    const pr = kids(p, 'pPr')[0], np = pr && kids(pr, 'numPr')[0]; if (!np) return ''; const id = val(kids(np, 'numId')[0]), lv = val(kids(np, 'ilvl')[0]) || '0', N = nums.get(id), l = N && abs.get(N.a)?.get(lv); if (!N || !l) return '';
    if (l.f === 'bullet' || l.f === 'none') return l.f === 'none' ? '' : '• ';
    const key = N.over.size ? `n${id}` : `a${N.a}`, c = at.get(key) || []; at.set(key, c); const i = Number(lv); c[i] = c[i] === undefined ? N.over.get(lv) ?? l.from : c[i] + 1; c.length = i + 1;
    return `${l.t.replace(/%(\d)/g, (_, d) => fmt(abs.get(N.a)?.get(String(+d - 1))?.f || 'decimal', c[+d - 1] ?? 1))} `;
  };
  const out: string[] = [], walk = (e: Element) => { for (const c of e.children) { if (c.localName === 'p' && c.namespaceURI === NS) out.push(label(c) + words(c).trimEnd()); else if (c.localName !== 'sectPr') walk(c); } };
  const body = kids(main.documentElement, 'body')[0]; if (!body) throw new Error('not a docx'); walk(body); return out.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
};

/** The words of a PDF, line by line, with an empty line where the page has one. */
export const pdfText = async (file: ArrayBuffer): Promise<string> => {
  const HELP = `${location.origin}/pdfjs/`, pdf: any = await pdfjs.getDocument({ data: new Uint8Array(file.slice(0)), cMapUrl: `${HELP}cmaps/`, cMapPacked: true, standardFontDataUrl: `${HELP}standard_fonts/`, wasmUrl: `${HELP}wasm/` }).promise; const out: string[] = [];
  try {
    for (let n = 1; n <= Math.min(pdf.numPages, 30); n++) {
      const page = await pdf.getPage(n), { items } = await page.getTextContent(), rows: { y: number; h: number; x: number; s: string; end: number }[] = [];
      for (const it of items as any[]) { if (typeof it.str !== 'string' || !it.str) continue; const y = it.transform[5], x = it.transform[4], h = Math.hypot(it.transform[2], it.transform[3]) || 10, r = rows[rows.length - 1]; if (!it.str.trim() && !r) continue; if (r && Math.abs(r.y - y) < h * .5) { r.s += (x - r.end > h * .18 && !/\s$/.test(r.s) && !/^\s/.test(it.str) ? ' ' : '') + it.str; r.end = x + it.width; } else if (it.str.trim()) rows.push({ y, h, x, s: it.str, end: x + it.width }); }
      // The number of the page is not part of the text.
      for (const at of [rows.length - 1, 0]) if (rows.length > 3 && /^(?:page\s*)?[–—-]?\s*\d{1,3}\s*[–—-]?(?:\s*(?:of|\/)\s*\d{1,3})?$/i.test(rows[at].s.trim()) && Math.abs(rows[at].y - rows[at ? at - 1 : 1].y) > rows[at].h * 1.6) rows.splice(at, 1);
      const wide = Math.max(...rows.map(r => r.end), 0), gaps = rows.slice(1).map((r, i) => rows[i].y - r.y).filter(g => g > 0).sort((a, b) => a - b), usual = gaps[Math.floor(gaps.length / 3)] || 14;
      rows.forEach((r, i) => { const last = rows[i - 1]; if (last && last.y - r.y > usual * 1.28) out.push(''); out.push(r.s.trim()); });
      // A sentence that goes on over the page is one paragraph.
      if (n < pdf.numPages && rows.length && /[.!?:"”)]$/.test(rows[rows.length - 1].s.trim()) && rows[rows.length - 1].end < wide * .88) out.push('');
    }
  } finally { void pdf.loadingTask.destroy(); }
  return out.join('\n').trim();
};
export const fileText = async (f: File): Promise<string> => {
  const b = await f.arrayBuffer(), n = f.name.toLowerCase(), sign = new Uint8Array(b.slice(0, 4));
  if (sign[0] === 0x25 && sign[1] === 0x50) { const t = await pdfText(b); if (t.replace(/\s/g, '').length < 40) throw new Error('picture'); return t; }
  if (sign[0] === 0x50 && sign[1] === 0x4b) return docxText(b);
  if (n.endsWith('.txt')) return new TextDecoder().decode(b); throw new Error('kind');
};
