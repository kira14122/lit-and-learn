// examHelpers.ts
// Exam Mode: the rules (order, marks, open or closed), saving, and the printed sheets.

export interface RosterPerson { name: string; session: string }
export interface Exam {
  id: string; code: string; title: string; examiner_name: string | null; starts_at: string | null; ends_at: string | null;
  roster: RosterPerson[]; display_mode: 'clock' | 'speaking'; current_entry_id: string | null; is_open: boolean; stay_open?: boolean | null;
  speaking_total: number; created_at: string; kind?: string | null; exam_label?: string | null; class_level?: string | null; class_time?: string | null;
}
export interface Entry {
  id: string; queue_id: string; name: string; session_label: string | null; status: 'waiting' | 'speaking' | 'done' | 'no_show'; self_added: boolean;
  joined_at: string; queue_at?: string | null; called_at: string | null; device_id?: string | null; level?: string | null; period?: string | null;
  score_fluency: number | null; score_grammar: number | null; score_vocabulary: number | null; score_pronunciation: number | null; score_task: number | null;
  score_notes: string | null; scored_at: string | null;
}
export type SkillKey = 'score_fluency' | 'score_grammar' | 'score_vocabulary' | 'score_pronunciation' | 'score_task';
export const SKILLS: { key: SkillKey; name: string; short: string }[] = [
  { key: 'score_fluency', name: 'Fluency', short: 'Fluency' }, { key: 'score_grammar', name: 'Grammar', short: 'Grammar' }, { key: 'score_vocabulary', name: 'Vocabulary', short: 'Vocab' },
  { key: 'score_pronunciation', name: 'Pronunciation', short: 'Pron.' }, { key: 'score_task', name: 'Task completion', short: 'Task' },
];
export const EXAMS = ['First Test', 'Midterm', 'Third Test', 'Final'];
export const PERIODS = ['Morning', 'Evening', 'Weekend'];
export const EXAMINER = 'Dr. Chouit Abderraouf';

// ── The exam ────────────────────────────────────────────────────────────────
export const isMakeup = (q: { kind?: string | null }) => q.kind === 'makeup';
export const isOpen = (q: Exam, now = Date.now()) => q.is_open && (!q.ends_at || now < new Date(q.ends_at).getTime() || !!q.stay_open);
const CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no I, L, O, 0, 1
export const newCode = () => { const n = new Uint32Array(6); crypto.getRandomValues(n); return Array.from(n, x => CODE[x % CODE.length]).join(''); };
export const examTitle = (label: string, level: string) => (level ? `${label}, ${level}` : label);
export const sectionsOf = (q: Exam) => Array.from(new Set((q.roster || []).map(p => p.session)));
export const same = (a: string, b: string) => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase();

// ── Dates ───────────────────────────────────────────────────────────────────
const two = (n: number) => String(n).padStart(2, '0');
export const dayOf = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const timeOf = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`;
export const atTime = (day: string, time: string) => new Date(`${day}T${time}:00`);
export const clock = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '');
export const shortDay = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
export const longDay = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
export const hours = (q: Exam) => [clock(q.starts_at), clock(q.ends_at)].filter(Boolean).join(' to ');

// ── The queue ───────────────────────────────────────────────────────────────
// The scan time is never changed. A student who is put back gets a separate place at the end.
const place = (e: Entry) => new Date(e.queue_at || e.joined_at).getTime();
export const inOrder = (l: Entry[]) => [...l].sort((a, b) => place(a) - place(b) || a.name.localeCompare(b.name));
export const lastPlace = (l: Entry[]) => new Date(Math.max(0, ...l.map(place)) + 1000).toISOString();

// ── Marks ───────────────────────────────────────────────────────────────────
export const perSkill = (q: Exam) => (Number(q.speaking_total) || 10) / 5;
export const tidy = (n: number) => String(Math.round(n * 100) / 100);
export const missingOf = (e: Entry) => SKILLS.filter(s => e[s.key] === null || e[s.key] === undefined);
/** The total, or null while a mark is missing. A missing mark is never counted as 0. */
export const totalOf = (e: Entry): number | null => (missingOf(e).length ? null : SKILLS.reduce((n, s) => n + Number(e[s.key]), 0));
/** "3", "3.5" or "3,5" as a number; null when empty; NaN when it is not a possible mark. */
export const readMark = (t: string, max: number): number | null => {
  const v = t.trim().replace(',', '.'); if (!v) return null;
  return /^\d*\.?\d{0,2}$/.test(v) && v !== '.' && Number(v) <= max ? Number(v) : NaN;
};

export interface Draft { marks: (number | null)[]; note: string }
const box = (id: string) => `ll_exam_marks_${id}`;
export const readDraft = (id: string): Draft | null => { try { const d = JSON.parse(localStorage.getItem(box(id)) || 'null'); return d && Array.isArray(d.marks) && d.marks.length === 5 ? d : null; } catch { return null; } };
/** A copy on this computer, kept until the database has the marks. */
export const keepDraft = (id: string, d: Draft) => { try { localStorage.setItem(box(id), JSON.stringify(d)); } catch { /* saving still works without it */ } };
export const dropDraft = (id: string) => { try { localStorage.removeItem(box(id)); } catch { /* nothing to remove */ } };

/** Supabase answers a refused change with no error and no rows. This makes sure it is never reported as saved. */
export const must = async (q: any): Promise<any[]> => { const { data, error } = await q.select(); if (error) throw error; if (!data?.length) throw new Error('nothing was changed'); return data; };
const lines: Record<string, Promise<unknown>> = {};
/** Saves one student's marks. Two saves for the same student never overtake each other. */
export const saveMarks = (db: () => Promise<any>, id: string, d: Draft): Promise<Entry> => {
  const go = async () => {
    const row: Record<string, unknown> = { score_notes: d.note.trim() || null, scored_at: d.marks.some(m => m !== null) ? new Date().toISOString() : null };
    SKILLS.forEach((s, i) => { row[s.key] = d.marks[i]; });
    const [saved] = await must((await db()).from('exam_queue_entries').update(row).eq('id', id));
    const kept = readDraft(id); if (kept && JSON.stringify(kept) === JSON.stringify(d)) dropDraft(id);
    return saved as Entry;
  };
  const run = (lines[id] || Promise.resolve()).then(go, go);
  lines[id] = run.catch(() => undefined);
  return run;
};
export const settled = (id: string) => lines[id] || Promise.resolve();

/** Every row, also when there are more than 1000. */
export const everyRow = async (ask: (a: number, b: number) => PromiseLike<any>): Promise<any[]> => {
  const all: any[] = [];
  for (let i = 0; ; i += 1000) { const { data, error } = await ask(i, i + 999); if (error) throw error; all.push(...(data || [])); if (!data || data.length < 1000) return all; }
};

// ── The printed sheets: Times New Roman, 12 pt, Letter paper ────────────────
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const page = (title: string, body: string, print: boolean) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page { size: letter; margin: 0.65in; } * { box-sizing: border-box; }
body { font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; margin: 0; background: #fff; }
.sheet + .sheet { page-break-before: always; } /* The exam name is in the exact centre, and the block on the right ends where the table ends. */
.head { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); column-gap: 14pt; align-items: start; margin-bottom: 12pt; line-height: 1.5; } .head > :last-child { justify-self: end; }
.grid { width: calc(100% - 2px); margin-left: 1px; border-collapse: collapse; table-layout: fixed; } .grid th, .grid td { border: 1px solid #000; padding: var(--p, 4pt) 7pt; text-align: left; overflow-wrap: anywhere; } .grid .c { text-align: center; }
.grid thead { display: table-header-group; } .grid tbody tr { height: var(--h, 26pt); page-break-inside: avoid; } .foot { margin-top: 34pt; page-break-inside: avoid; }
@media screen { body { padding: 0.65in; max-width: 8.5in; } .sheet { min-height: 11in; } }</style></head><body>${body}${print ? '<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script>' : ''}</body></html>`;
const LINE = '______________________________________';

/** The class level for the sheet: "Level 4" and "Section 1" become "4 (1)". */
const levelAndSection = (q: Exam, section: string) => {
  const level = (q.class_level || q.title.match(/level\s*\d+/i)?.[0] || '').replace(/^level\s*/i, ''), s = section.match(/\d+/)?.[0] || section;
  return `${level || '________'}${s ? ` (${s})` : ''}`;
};
export const sheetSections = (q: Exam, entries: Entry[]) => {
  const here = inOrder(entries).filter(e => e.status !== 'no_show');
  const names = Array.from(new Set([...sectionsOf(q), ...here.map(e => e.session_label || '')])).filter(s => here.some(e => (e.session_label || '') === s));
  return names.length ? names : [sectionsOf(q)[0] || ''];
};
/** One page for each section, with empty rows for students who arrive late. */
export const classSheet = (q: Exam, entries: Entry[], term: string, print: boolean) => {
  const here = inOrder(entries).filter(e => e.status !== 'no_show'), when = q.starts_at || q.created_at, half = new Date(when).getHours() < 12 ? 'AM' : 'PM';
  const pages = sheetSections(q, entries).map(section => {
    const list = here.filter(e => (e.session_label || '') === section), size = Math.max(list.length + 3, (q.roster || []).filter(p => p.session === section).length);
    const rows = Array.from({ length: size }, (_, i) => { const e = list[i], t = e ? totalOf(e) : null; return `<tr><td class="c">${i + 1}</td><td>${e ? esc(e.name) : ''}</td><td></td><td class="c">${t === null ? '' : tidy(t)}</td></tr>`; }).join('');
    const high = Math.max(19, Math.min(26, Math.floor(1140 / size) / 2));
    return `<div class="sheet"${high < 26 ? ` style="--h:${high}pt;--p:1pt"` : ''}><div class="head"><div><b>${esc(term.trim()) || '&nbsp;'}</b><br><b>Class Level:</b> ${esc(levelAndSection(q, section))} ${half}</div><b>${esc(q.exam_label || '')}</b><div><b>Date:</b> ${esc(longDay(when))}<br><b>Instructor:</b> ${esc(q.examiner_name || '')}</div></div>
<table class="grid"><thead><tr><th class="c" style="width:7%">#</th><th style="width:43%">Student Name</th><th style="width:33%">Signature</th><th class="c" style="width:17%">Result</th></tr></thead><tbody>${rows}</tbody></table>
<div class="foot"><b>Instructor Signature:</b> ${LINE}</div></div>`;
  });
  // A large class gets slightly lower rows, so each section stays on one page (up to 30 rows).
  return page(`${q.exam_label || 'Exam'} sign-in sheet`, pages.join(''), print);
};
export const makeupSheet = (q: Exam, entries: Entry[]) => {
  const here = inOrder(entries).filter(e => e.status !== 'no_show'), name = `Make-up Exam${q.exam_label ? ` – ${q.exam_label}` : ''}`;
  const rows = here.map((e, i) => `<tr><td class="c">${i + 1}</td><td>${esc(e.name.toUpperCase())}</td><td class="c">${esc(e.level)}</td><td class="c">${esc(e.period)}</td><td></td></tr>`).join('') || '<tr><td class="c">1</td><td></td><td></td><td></td><td></td></tr>';
  return page(name, `<div class="head"><div><b>Date:</b> ${esc(longDay(q.starts_at || q.created_at))}</div><b>${esc(name)}</b><div><b>Examiner:</b> ${esc(q.examiner_name || '')}</div></div>
<table class="grid"><thead><tr><th class="c" style="width:6%">#</th><th style="width:35%">Student Name</th><th class="c" style="width:19%">Level</th><th class="c" style="width:13%">Period</th><th>Signature</th></tr></thead><tbody>${rows}</tbody></table><div class="foot"><b>Examiner Signature:</b> ${LINE}</div>`, true);
};
/** Opens the sheet in a new tab. False when the browser blocked it. */
export const openSheet = (html: string) => { const w = window.open('', '_blank'); if (!w) return false; w.document.open(); w.document.write(html); w.document.close(); return true; };

export const downloadCsv = (q: Exam, entries: Entry[]) => {
  const list = inOrder(entries), full = (s: string) => new Date(s).toLocaleString('en-US');
  const rows: unknown[][] = isMakeup(q)
    ? [['#', 'Name', 'Level', 'Period', 'Exam', 'Checked in'], ...list.map((e, i) => [i + 1, e.name.toUpperCase(), e.level, e.period, `Make-up ${q.exam_label || ''}`.trim(), full(e.joined_at)])]
    : [['#', 'Name', 'Section', 'Status', 'Checked in', 'Called', ...SKILLS.map(s => s.name), `Total (out of ${q.speaking_total})`, 'Note'],
      ...list.map((e, i) => { const t = totalOf(e); return [i + 1, e.name, e.session_label, { waiting: 'Waiting', speaking: 'Speaking', done: 'Finished', no_show: 'Not here' }[e.status], full(e.joined_at), e.called_at ? full(e.called_at) : '', ...SKILLS.map(s => e[s.key]), t === null ? '' : tidy(t), e.score_notes]; })];
  const cell = (c: unknown) => { const v = String(c ?? ''); return `"${(/^[=+@-]/.test(v) && Number.isNaN(Number(v)) ? `'${v}` : v).replace(/"/g, '""')}"`; };
  // The first character tells Excel to read accents correctly.
  const url = URL.createObjectURL(new Blob(['\uFEFF' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a');
  a.href = url; a.download = `${q.title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'exam'}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
