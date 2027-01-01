// readingPrint.ts
// Prints a reading from the list, without opening it. The pages are the same as in the lesson.
import { printPages } from './activityPaper';
import { loadActivity, loadCrossword, Saver } from './boardStore';
import type { GetToken, Loaded } from './boardStore';
import { readCross } from './crosswordGrid';
import type { CrossDoc } from './crosswordGrid';
import type { PrintSheet } from './guidedPrint';
import { drawRead, READ_CSS, READ_SHEETS } from './readingPaper';
import { needsGrid, newGrid, readRead } from './readingText';
import type { ReadDoc } from './readingText';

/** The crossword has no squares yet. They are made and saved before you print, so the paper and the TV are the same. */
const withSquares = async (token: GetToken, got: Loaded, d: ReadDoc): Promise<ReadDoc> => {
  let old: CrossDoc | undefined;
  if (!d.grid && d.cw) try { old = readCross((await loadCrossword(token, d.cw)).board.doc); } catch (e: any) { if (e?.message !== 'gone') throw e; }
  const next = { ...d, grid: newGrid(d, old, 700) }, s = new Saver(got, token, { onState: () => {}, onCopy: () => {}, onNewer: () => {} });
  s.read = () => ({ name: got.board.name, pdf: null, doc: next as any }); s.changed();
  try { await s.send(); if (s.unsent) throw new Error('The crossword was not saved'); } finally { void s.close(); }
  return next;
};
/** The worksheet, Version B and the answer key of one reading. */
export const readingSheets = async (token: GetToken, id: string): Promise<PrintSheet[]> => {
  const got = await loadActivity(token, id, 'reading'), title = got.board.name.trim() || 'Reading'; let d = readRead(got.board.doc);
  if (!d.text.trim()) return []; if (needsGrid(d)) d = await withSquares(token, got, d);
  return READ_SHEETS.map(([v, name]) => ({ key: `${id}${v}`, name, answers: v === 'key', both: v === 'b', draw: b => drawRead(b, d, title, v) }));
};
export const printReading = (list: PrintSheet[], name: string): Promise<void> => printPages(b => {
  const css = b.ownerDocument.createElement('style'); css.textContent = READ_CSS; b.ownerDocument.head.append(css); list.forEach(s => s.draw(b));
}, name);
