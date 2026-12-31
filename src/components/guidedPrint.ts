// guidedPrint.ts
// Prints a grammar or vocabulary lesson from the list, without opening it. The pages are the same as in the lesson.
import { printPages } from './activityPaper';
import { loadActivity } from './boardStore';
import type { GetToken } from './boardStore';
import { readGuided, readVocab } from './guidedLesson';
import { drawGuided, GUIDED_PAPER, guidedFonts, sheetsOf } from './guidedPaper';

export interface PrintSheet { key: string; name: string; /** With the answers, for the teacher. */ answers: boolean; /** Two sheets in one: not a part of "all". */ both: boolean; draw: (box: HTMLElement) => number }

/** Everything that you can print of one lesson. more = the name of an extra sheet, for example "More practice". */
export const lessonSheets = async (token: GetToken, id: string, kind: 'guided' | 'vocab', more?: string): Promise<PrintSheet[]> => {
  const { board } = await loadActivity(token, id, kind), d = (kind === 'vocab' ? readVocab : readGuided)(board.doc), title = board.name.trim() || (kind === 'vocab' ? 'Vocabulary lesson' : 'Grammar lesson');
  return sheetsOf(d).map(([s, n]) => { const answers = s === 'dk' || s === 'pk'; return { key: `${id}${s}`, name: !more ? n : s === 'p' ? more : s === 'pk' ? `${more} answers` : `${more}: ${n}`, answers, both: s === 'sl', draw: b => drawGuided(b, d, title, s) }; });
};
/** The letters for the pages come early, so the print window opens fast. */
export const warmUp = () => void guidedFonts(document);
/** All these sheets in one print window. Each one begins on a new sheet of paper, also when you print on both sides. */
export const printSheets = async (list: PrintSheet[], name: string): Promise<void> => {
  await guidedFonts(document);
  await printPages(body => {
    const doc = body.ownerDocument, css = doc.createElement('style'); css.textContent = `${GUIDED_PAPER} @media print { .cp.gl { height: 1055px; overflow: hidden; } }`; doc.head.append(css);
    list.forEach((s, i) => { const box = doc.createElement('div'); body.append(box); const n = s.draw(box); if (n % 2 && i < list.length - 1) { const blank = doc.createElement('article'); blank.className = 'cp gl'; box.append(blank); } box.replaceWith(...box.childNodes); });
  }, name, guidedFonts);
};
