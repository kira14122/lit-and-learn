// readingPrint.ts
// What you can do with a reading in the list, without opening it: print it, and put it in a unit. The pages are the same as in the lesson.
import { printPages } from './activityPaper';
import { loadActivity, loadCrossword, Saver } from './boardStore';
import type { GetToken, Loaded } from './boardStore';
import { readCross } from './crosswordGrid';
import type { CrossDoc } from './crosswordGrid';
import type { PrintSheet } from './guidedPrint';
import { drawRead, READ_CSS, READ_SHEETS } from './readingPaper';
import { needsGrid, newGrid, readRead } from './readingText';
import type { ReadDoc, TextKind } from './readingText';

/** Saves a reading. True = it is in your account. False = it waits on this computer until the internet is back. */
const keep = async (token: GetToken, got: Loaded, doc: unknown): Promise<boolean> => {
  const s = new Saver(got, token, { onState: () => {}, onCopy: () => {}, onNewer: () => {} });
  s.read = () => ({ name: got.board.name, pdf: null, doc: doc as any }); s.changed();
  try { await s.send(); return !s.unsent; } finally { void s.close(); }
};
/** Puts a reading in a unit ("2.2" is Unit 2, week 2, and "" is no unit). Nothing else in it changes. */
export const placeReading = async (token: GetToken, id: string, unit: string, rk: TextKind | null): Promise<boolean> => {
  const got = await loadActivity(token, id, 'reading'); return keep(token, got, { ...got.board.doc, unit: unit || undefined, ...(rk ? { rk } : {}) });
};
/** The crossword has no squares yet. They are made and saved before you print, so the paper and the TV are the same. */
const withSquares = async (token: GetToken, got: Loaded, d: ReadDoc): Promise<ReadDoc> => {
  let old: CrossDoc | undefined;
  if (!d.grid && d.cw) try { old = readCross((await loadCrossword(token, d.cw)).board.doc); } catch (e: any) { if (e?.message !== 'gone') throw e; }
  const next = { ...d, grid: newGrid(d, old, 700) }; if (!await keep(token, got, next)) throw new Error('The crossword was not saved');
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
