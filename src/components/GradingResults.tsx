// GradingResults.tsx
// Results: the whole class in one table, and a page for each student.
import React, { useEffect, useRef, useState } from 'react';
import { TESTS, MAX_OF, kindOf, parseScore, isSent, wasEmailed, fieldsFor, marksOf, isLow, emailFor, emailSubject, isEmail } from './gradingFlowHelpers';
import { weightFor } from './gradingPolicy';
import { recOf, termGrade, classFigures, clsLabel, pct, PASS, type Cls } from './gradingClasses';
import { Icon } from './gradingHomeUi';

export type ByStudent = Map<string, any[]>;
interface Cell { text: string; look: string; dot: boolean; title?: string }

/** What one exam shows for one student. `others`: classmates already have a result for it. */
const cellOf = (rec: any, max: number, others: boolean): Cell => {
  const k = kindOf(rec), p = parseScore(rec), dot = (k === 'graded' || k === 'old') && !isSent(rec);
  if (k === 'none') return others ? { text: 'Missing', look: 'dim small', dot: false, title: 'No mark, 0 or N/A yet' } : { text: '—', look: 'dim', dot: false };
  if (k === 'na') return { text: 'N/A', look: 'dim', dot: false, title: 'Not enrolled at the time of the exam' };
  if (k === 'zero') return { text: '0', look: 'low', dot: false, title: 'Did not take the exam' };
  const own = Number(p?.maxPoints) || 0, total = Number(p?.totalPoints);
  if (!own || !Number.isFinite(total)) return { text: k === 'old' ? String((p ? p.totalPoints : rec.score) ?? '').slice(0, 14) || 'Graded' : 'Graded', look: 'small', dot };
  return { text: own === max ? String(total) : `${total} / ${own}`, look: total / own * 100 < PASS - 1e-9 ? 'low' : '', dot };
};
/** The points of an exam in this class: the number most grades use. */
export const pointsOf = (people: any[], g: ByStudent, test: string): number => {
  const n: Record<string, number> = {};
  people.forEach(p => { const r = recOf(g.get(p.id), test); if (kindOf(r) === 'graded') { const m = String(Number(parseScore(r).maxPoints) || 0); n[m] = (n[m] || 0) + 1; } });
  return Number(Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0]) || MAX_OF[test];
};
const addressOf = (p: any) => (isEmail(p.email) ? String(p.email).trim().toLowerCase() : '');
const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const table = (people: any[], g: ByStudent, term: string) => {
  const heads = TESTS.map(t => { const w = weightFor(term, t), max = pointsOf(people, g, t); return { test: t, max, sub: w ? `${w}%` : `out of ${max}`, any: people.some(p => recOf(g.get(p.id), t)) }; });
  const rows = people.map(p => ({ p, cells: heads.map(h => cellOf(recOf(g.get(p.id), h.test), h.max, h.any)), grade: termGrade(g.get(p.id), term) }));
  const graded = rows.filter(r => r.grade.grade !== null);
  return { heads, rows, allSoFar: graded.length > 0 && graded.every(r => r.grade.soFar) };
};

/** A plain black and white page, printed from a hidden frame. */
const printClass = (people: any[], g: ByStudent, term: string, cls: Cls) => {
  const t = table(people, g, term), f = classFigures(people, g, term);
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(clsLabel(cls))} ${esc(term)}</title><style>
@page{margin:16mm}body{margin:0;font:12pt/1.35 Arial,Helvetica,sans-serif;color:#000}h1{margin:0;font-size:18pt}p{margin:4pt 0 14pt}table{width:100%;border-collapse:collapse}thead{display:table-header-group}tr{break-inside:avoid}
th,td{padding:6pt 5pt;border-bottom:.75pt solid #000;text-align:right}th:first-child,td:first-child{text-align:left}th{font-size:10.5pt;border-bottom-width:1.5pt}th small{display:block;font-weight:400;font-size:10pt}td:last-child{font-weight:700}</style></head><body>
<h1>${esc(clsLabel(cls))}</h1><p>${esc(term)}${f.n ? ` · Class average ${pct(f.average as number)} · ${f.passed} of ${f.n} ${f.soFar ? 'at 70% or above so far' : 'passed'}` : ''}</p>
<table><thead><tr><th>Student</th>${t.heads.map(h => `<th>${h.test}<small>${h.sub}</small></th>`).join('')}<th>Term grade${t.allSoFar ? '<small>so far</small>' : ''}</th></tr></thead><tbody>
${t.rows.map(r => `<tr><td>${esc(r.p.full_name)}</td>${r.cells.map(c => `<td>${esc(c.text)}</td>`).join('')}<td>${r.grade.grade === null ? '—' : pct(r.grade.grade) + (r.grade.soFar && !t.allSoFar ? ' so far' : '')}</td></tr>`).join('')}
</tbody></table></body></html>`;
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true'); frame.title = 'Print'; frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  frame.onload = () => { const w = frame.contentWindow; if (!w) return; w.onafterprint = () => setTimeout(() => frame.remove(), 0); w.focus(); w.print(); };
  frame.srcdoc = html;
  document.querySelectorAll('iframe[title="Print"]').forEach(x => x.remove());
  document.body.appendChild(frame);
};

/** A list Excel opens directly. */
export const csvOf = (people: any[], g: ByStudent, term: string): string => {
  const t = table(people, g, term);
  // A name that starts like a formula must not run as one.
  const q = (v: any) => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
  const lines = [['Student', 'Email', ...t.heads.map(h => `${h.test} (out of ${h.max})`), 'Term grade %', 'Status'], ...t.rows.map(r => [
    r.p.full_name, addressOf(r.p), ...r.cells.map(c => (c.text === '—' || c.text === 'Missing' ? '' : c.text)), r.grade.grade ?? '', r.grade.grade === null ? '' : r.grade.soFar ? 'So far' : r.grade.grade >= PASS ? 'Passed' : 'Below 70%',
  ])];
  return '\uFEFF' + lines.map(l => l.map(q).join(',')).join('\r\n');
};
const downloadClass = (people: any[], g: ByStudent, term: string, cls: Cls) => {
  const url = URL.createObjectURL(new Blob([csvOf(people, g, term)], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a');
  a.href = url; a.download = `${clsLabel(cls).replace(' · ', ' ')} ${term}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
};

// ── The whole class ─────────────────────────────────────────────────────────
const ORDER = ['Listening', 'Grammar & Vocab', 'Grammar', 'Vocabulary', 'Reading', 'Writing', 'Speaking'];
/** The class average in each skill of one exam, in percent. */
export const skillsOf = (people: any[], g: ByStudent, test: string): { label: string; pct: number }[] => {
  const sum: Record<string, [number, number]> = {};
  people.forEach(p => {
    const r = recOf(g.get(p.id), test); if (kindOf(r) !== 'graded') return;
    const fields = fieldsFor(r, test), m = marksOf(r, fields);
    fields.forEach(f => { if (m[f.key] === '' || !(f.max > 0) || !Number.isFinite(Number(m[f.key]))) return; const s = sum[f.label] || (sum[f.label] = [0, 0]); s[0] += Number(m[f.key]) / f.max; s[1]++; });
  });
  return ORDER.filter(l => sum[l]).map(label => ({ label, pct: Math.round(sum[label][0] / sum[label][1] * 100) }));
};
const initials = (n: any) => { const w = String(n || '').replace(/[^\p{L}\s-]/gu, '').split(/[\s-]+/).filter(Boolean); return ((w[0]?.[0] || '') + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase(); };
type Show = 'all' | 'low' | 'gaps' | 'mail';

export const ClassResults: React.FC<{
  filters: React.ReactNode; note?: React.ReactNode; people: any[]; g: ByStudent; term: string; cls: Cls;
  onOpen: (id: string) => void;
  /** Opens the first exam with a result to email. */
  onSend: (test: string) => void;
  /** Enter the marks of a student who has none for this exam. */
  onMarks: (id: string, test: string) => void;
  /** Gives a 0 or N/A. True when it was saved. */
  onOutcome: (id: string, test: string, what: 'zero' | 'na') => Promise<boolean>;
}> = ({ filters, note, people, g, term, cls, onOpen, onSend, onMarks, onOutcome }) => {
  const t = table(people, g, term), f = classFigures(people, g, term);
  const [show, setShow] = useState<Show>('all'), [by, setBy] = useState<'name' | 'grade'>('name'), [exam, setExam] = useState('');
  const [add, setAdd] = useState<{ p: any; test: string } | null>(null), [busy, setBusy] = useState('');
  const is: Record<Show, (r: (typeof t.rows)[number]) => boolean> = {
    all: () => true, low: r => r.grade.grade !== null && r.grade.grade < PASS, gaps: r => r.cells.some(c => c.text === 'Missing'), mail: r => r.cells.some(c => c.dot),
  };
  const rows = t.rows.filter(is[show]);
  if (by === 'grade') rows.sort((a, b) => (a.grade.grade ?? 999) - (b.grade.grade ?? 999));
  const sent = t.rows.reduce((n, r) => n + TESTS.filter(x => ['graded', 'old'].includes(kindOf(recOf(g.get(r.p.id), x)))).length, 0), gaps = t.rows.reduce((n, r) => n + r.cells.filter(c => c.text === 'Missing').length, 0);
  const done = TESTS.filter(x => people.some(p => kindOf(recOf(g.get(p.id), x)) === 'graded')), at = done.includes(exam) ? exam : done[done.length - 1], skills = at ? skillsOf(people, g, at) : [];
  const mailTest = TESTS.find((_, i) => t.rows.some(r => r.cells[i].dot));
  const tiles: [string, string, string, number, string][] = [
    [f.soFar ? 'Passing so far' : 'Passed', f.n ? String(f.passed) : '—', f.n ? `of ${f.n}` : '', f.n ? f.passed / f.n : 0, '#0E9F6E'],
    ['Below 70%', f.n ? String(f.n - f.passed) : '—', f.n ? (f.n - f.passed === 1 ? 'student' : 'students') : '', f.n ? 1 - f.passed / f.n : 0, '#E39A1B'],
    ['Class average', f.average === null ? '—' : `${f.average.toFixed(1)}%`, '', (f.average || 0) / 100, '#4338CA'],
    ['Results emailed', sent ? String(sent - f.toEmail) : '—', sent ? `of ${sent}` : '', sent ? 1 - f.toEmail / sent : 0, '#4338CA'],
  ];
  const outcome = async (what: 'zero' | 'na') => { if (!add || busy) return; setBusy(what); const ok = await onOutcome(add.p.id, add.test, what); setBusy(''); if (ok) setAdd(null); };
  return (<>
    <style>{RESULTS_CSS}</style>
    <div className="gh-out gh-left">{filters}<span style={{ flex: 1 }} />
      <button type="button" className="gf-btn" disabled={!people.length} onClick={() => printClass(people, g, term, cls)}>Print</button>
      <button type="button" className="gf-btn" disabled={!people.length} onClick={() => downloadClass(people, g, term, cls)}>Download</button></div>
    {note && <div className="gf-card fit" style={{ marginBottom: 16, padding: 0 }}>{note}</div>}
    {!people.length ? <div className="gf-card fit"><p className="gf-grey" style={{ padding: '26px 32px' }}>No students in this class for {term}.</p></div> : (<>
      <div className="gq-tiles">{tiles.map(([l, v, s, w, c]) => <section key={l} className="gq-box"><span>{l}</span><p><b>{v}</b>{s && <em>{s}</em>}</p><i><u style={{ width: `${Math.max(0, Math.min(1, w)) * 100}%`, background: c }} /></i></section>)}</div>
      <div className="gq-two">
        <section className="gq-box gq-main" aria-label="Results">
          <div className="gq-tabs">{([['all', 'All'], ['low', 'Below 70%'], ['gaps', 'Missing marks'], ['mail', 'To email']] as [Show, string][]).map(([k, l]) => <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)}>{l} <span>{t.rows.filter(is[k]).length}</span></button>)}
            <button type="button" className="by" onClick={() => setBy(by === 'name' ? 'grade' : 'name')}>Sorted by {by}</button></div>
          <table className="gq-table">
            <thead><tr><th scope="col">Student</th>{t.heads.map(h => <th key={h.test} scope="col">{h.test}<small>{h.sub}</small></th>)}<th scope="col">Term grade{t.allSoFar && <small>so far</small>}</th></tr></thead>
            <tbody>{rows.map(({ p, cells, grade }) => (
              <tr key={p.id} onClick={() => onOpen(p.id)}>
                <td><span className="nm"><i aria-hidden="true">{initials(p.full_name)}</i><button type="button" className="who">{p.full_name || 'No name'}</button></span></td>
                {cells.map((c, i) => <td key={i}>{c.text === 'Missing'
                  ? <button type="button" className="add" aria-label={`Add the ${TESTS[i]} for ${p.full_name}`} onClick={e => { e.stopPropagation(); setAdd({ p, test: TESTS[i] }); }}>Add</button>
                  : <span className={`c ${c.look}`} title={c.title}>{c.text}{c.dot && <i role="img" aria-label="Not emailed yet" title="Not emailed yet" />}</span>}</td>)}
                <td>{grade.grade === null ? <span className="c dim">—</span> : <span className="tg">{grade.soFar && !t.allSoFar && <small>so far</small>}<b className={grade.grade < PASS ? 'low' : ''}>{grade.grade.toFixed(1)}%</b></span>}</td>
              </tr>))}</tbody>
          </table>
          {!rows.length && <p className="gf-grey" style={{ padding: '18px 20px 22px' }}>{show === 'low' ? 'Nobody is below 70%.' : show === 'gaps' ? 'No marks are missing.' : 'Every result has been emailed.'}</p>}
        </section>
        <div className="gq-side">
          <section className="gq-box"><h2>To finish</h2>
            {!mailTest && !gaps ? <p className="gf-grey" style={{ margin: '8px 0 2px' }}>{sent ? 'Nothing left to do.' : 'No exams graded yet.'}</p> : <>
              {mailTest && <p className="do"><span>{f.toEmail} result{f.toEmail === 1 ? '' : 's'} to email</span><button type="button" className="gf-btn main" onClick={() => onSend(mailTest)}>Send</button></p>}
              {gaps > 0 && <p className="do"><span>{gaps} mark{gaps === 1 ? '' : 's'} missing</span><button type="button" className="gf-btn" onClick={() => setShow('gaps')}>Show</button></p>}</>}</section>
          {at && <section className="gq-box"><div className="hd"><h2>Class by skill</h2><select aria-label="Exam" value={at} onChange={e => setExam(e.target.value)}>{done.map(x => <option key={x}>{x}</option>)}</select></div>
            {skills.map(s => <div key={s.label} className="sk"><p><span>{s.label}</span><b style={s.pct < PASS ? { color: '#8A5300' } : undefined}>{s.pct}%</b></p><i><u style={{ width: `${Math.min(100, s.pct)}%`, background: s.pct < PASS ? '#E39A1B' : '#4338CA' }} /></i></div>)}</section>}
        </div>
      </div></>)}
    {add && <Over label="Add a result" onClose={() => { if (!busy) setAdd(null); }}>
      <h2>{add.p.full_name}</h2><p className="gf-grey" style={{ margin: '4px 0 18px' }}>{add.test}</p>
      <div className="gq-add"><button type="button" disabled={!!busy} onClick={() => onMarks(add.p.id, add.test)}><b>Enter the marks</b><span>Took the exam</span></button>
        <button type="button" disabled={!!busy} onClick={() => outcome('zero')}><b>{busy === 'zero' ? 'Saving…' : 'Give a 0'}</b><span>Enrolled, but did not take it</span></button>
        <button type="button" disabled={!!busy} onClick={() => outcome('na')}><b>{busy === 'na' ? 'Saving…' : 'Mark as N/A'}</b><span>Not enrolled yet. It does not count</span></button></div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}><button type="button" className="gf-btn" disabled={!!busy} onClick={() => setAdd(null)}>Cancel</button></div></Over>}
  </>);
};
const RESULTS_CSS = `
.gq-box { border: 1px solid #E1E4ED; border-radius: 16px; background: #fff; box-shadow: 0 1px 2px rgba(20,24,47,.04); }
.gq-tiles { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 16px; margin-bottom: 16px; } .gq-tiles .gq-box { padding: 16px 20px 18px; } .gq-tiles span, .gq-tiles em { color: #565D78; font-size: 15px; font-style: normal; } .gq-tiles p { display: flex; align-items: baseline; gap: 8px; margin: 4px 0 12px; } .gq-tiles b { font-size: 30px; font-weight: 700; letter-spacing: -.5px; line-height: 1.15; }
.gq-tiles .gq-box > i, .gq-side .sk > i { display: block; height: 6px; border-radius: 6px; background: #ECEEF4; overflow: hidden; } .gq-tiles u, .gq-side u { display: block; height: 100%; border-radius: 6px; }
.gq-two { display: grid; grid-template-columns: minmax(0,1fr) 300px; gap: 16px; align-items: start; } .gq-main { overflow: hidden; }
.gq-tabs { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 12px 16px; border-bottom: 1px solid #E8EBF2; } .gq-tabs button { height: 38px; padding: 0 13px; border: 0; border-radius: 10px; background: none; color: #565D78; font-size: 15px; font-weight: 600; white-space: nowrap; } .gq-tabs button:hover { background: #F6F7FB; } .gq-tabs button[aria-pressed=true] { background: #ECEBFB; color: #4338CA; } .gq-tabs span { margin-left: 4px; font-weight: 500; } .gq-tabs .by { margin-left: auto; font-weight: 500; }
.gq-table { width: 100%; border-collapse: collapse; table-layout: fixed; } .gq-table th { height: 54px; padding: 0 6px; color: #565D78; font-size: 14px; font-weight: 600; text-align: center; } .gq-table th small { display: block; font-size: 14px; font-weight: 500; } .gq-table th:first-child { width: 31%; padding-left: 20px; text-align: left; } .gq-table th:last-child { width: 19%; padding-right: 20px; text-align: right; }
.gq-table td { height: 52px; padding: 5px 6px; border-top: 1px solid #EEF0F5; text-align: center; } .gq-table td:first-child { padding-left: 20px; } .gq-table td:last-child { padding-right: 20px; text-align: right; } .gq-table tbody tr { cursor: pointer; } .gq-table tbody tr:hover { background: #F8F9FC; }
.gq-table .nm { display: flex; align-items: center; gap: 12px; } .gq-table .nm i { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 34px; height: 34px; border-radius: 50%; background: #ECEBFB; color: #4338CA; font-size: 13px; font-style: normal; font-weight: 700; } .gq-table .who { min-height: 40px; padding: 0; border: 0; background: none; color: #14182F; font-size: 16px; font-weight: 600; line-height: 1.25; text-align: left; overflow-wrap: anywhere; } .gq-table tr:hover .who { color: #4338CA; }
.gq-table .c { position: relative; display: inline-block; min-width: 46px; padding: 4px 9px; border-radius: 8px; font-size: 16px; font-weight: 600; } .gq-table .c.low { background: #FCEFD3; color: #7A4A00; } .gq-table .c.dim { color: #6A718B; font-weight: 500; } .gq-table .c.small { font-size: 14px; } .gq-table .c i { position: absolute; top: -3px; right: -3px; width: 10px; height: 10px; border: 2px solid #fff; border-radius: 50%; background: #4338CA; }
.gq-table .add { height: 32px; min-width: 50px; padding: 0 10px; border: 1px dashed #B9B5EE; border-radius: 8px; background: #fff; color: #4338CA; font-size: 15px; font-weight: 600; } .gq-table .add:hover { border-style: solid; background: #F3F2FD; }
.gq-table .tg { display: inline-flex; align-items: center; gap: 9px; white-space: nowrap; } .gq-table .tg small { color: #565D78; font-size: 14px; } .gq-table .tg b { min-width: 74px; padding: 5px 10px; border-radius: 8px; background: #E4F6EE; color: #08664A; font-size: 16px; font-weight: 700; text-align: center; } .gq-table .tg b.low { background: #FCEFD3; color: #7A4A00; }
.gq-side { display: flex; flex-direction: column; gap: 16px; position: sticky; top: 16px; } .gq-side .gq-box { padding: 18px 20px 20px; } .gf .gq-side h2 { font-size: 20px; } .gq-side p { margin: 0; }
.gq-side .do { display: flex; align-items: center; justify-content: space-between; min-height: 56px; } .gq-side .do + .do { border-top: 1px solid #EEF0F5; } .gq-side .do:last-child { margin-bottom: -8px; } .gq-side .do .gf-btn { height: 36px; padding: 0 14px; font-size: 15px; }
.gq-side .hd { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; } .gf.gf .gq-side select { height: 36px; padding: 0 32px 0 11px; border: 1px solid #CDD2E0; border-radius: 10px; font-size: 14px; font-weight: 600; background-position: right 9px center; } .gq-side .sk { padding: 9px 0; } .gq-side .sk p { display: flex; justify-content: space-between; margin-bottom: 7px; font-size: 15px; } .gq-side .sk b { font-weight: 700; }
.gq-add { display: grid; gap: 10px; } .gq-add button { padding: 13px 16px; border: 1px solid #CDD2E0; border-radius: 12px; background: #fff; color: #14182F; text-align: left; } .gq-add button:hover:not(:disabled) { border-color: #4338CA; background: #F8F8FE; } .gq-add b { display: block; font-size: 16px; font-weight: 600; } .gq-add span { display: block; margin-top: 2px; color: #565D78; font-size: 15px; }
@media (max-width: 1200px) { .gq-two { grid-template-columns: minmax(0,1fr) 250px; gap: 12px; } .gq-table .nm i { display: none; } .gq-table .tg { flex-direction: column; align-items: flex-end; gap: 1px; } }
`;

// ── One student ─────────────────────────────────────────────────────────────
/** A window over the page. Escape and a click outside close it. */
export const Over: React.FC<{ label: string; className?: string; onClose: () => void; children: React.ReactNode }> = ({ label, className = '', onClose, children }) => {
  const ref = useRef<HTMLDivElement>(null), close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); before?.focus?.(); };
  }, []);
  return <div className="gf-back" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><div ref={ref} tabIndex={-1} style={{ outline: 'none' }} className={`gf-dlg ${className}`} role="dialog" aria-modal="true" aria-label={label}>{children}</div></div>;
};

export const StudentResults: React.FC<{
  who: any; mine: any[]; term: string; cls: Cls; test?: string; others: (test: string) => boolean;
  onBack: () => void; onTest: (test: string) => void; onGrade: (test: string, step: number, sel: string | null) => void;
  onReport: () => void; onEdit: () => void; onDelete: (test: string) => Promise<boolean>;
}> = ({ who, mine, term, cls, test, others, onBack, onTest, onGrade, onReport, onEdit, onDelete }) => {
  const [mail, setMail] = useState(false), [asking, setAsking] = useState(false), [busy, setBusy] = useState(false);
  // Opens on the newest exam that has a result.
  const sel = test || [...TESTS].reverse().find(t => recOf(mine, t)) || TESTS[0];
  const cols = TESTS.map(t => {
    const rec = recOf(mine, t), k = kindOf(rec), fields = k === 'graded' ? fieldsFor(rec, t) : [];
    return { t, rec, k, fields, marks: marksOf(rec, fields), cell: cellOf(rec, Number(parseScore(rec)?.maxPoints) || MAX_OF[t], others(t)) };
  });
  const used = new Set(cols.flatMap(c => c.fields.map(f => f.label)));
  const skills = ORDER.filter(l => (used.size ? used.has(l) : l !== 'Grammar & Vocab'));
  const { rec, k } = cols.find(c => c.t === sel)!, tg = termGrade(mine, term), text = String(rec?.feedback || '').trim(), first = String(who.full_name || 'This student').split(' ')[0];
  const tag = k === 'graded' || k === 'old' ? (isSent(rec) ? ['ok', 'Email sent'] : wasEmailed(rec) ? ['warn', 'Changed after the email'] : ['warn', 'Not emailed yet']) : k === 'none' ? null : ['', 'No email needed'];
  const letter = mail && k === 'graded' ? emailFor({ name: who.full_name, test: sel, term, rec, history: mine }) : null;
  return (
    <div className="gf-card">
      <div className="gh-shead">
        <button type="button" className="gf-btn gh-sq" aria-label="Back to results" onClick={onBack}><Icon name="back" size={18} /></button>
        <div style={{ flex: 1, minWidth: 0 }}><h1>{who.full_name || 'No name'}</h1><p className="gf-grey">{addressOf(who) || 'No email address'} · {clsLabel(cls)} · {term}</p></div>
        <button type="button" className="gf-btn" onClick={onEdit}>Edit details</button>
        <button type="button" className="gf-btn main" disabled={!mine.length} onClick={onReport}>Progress report</button>
      </div>
      <div className="gh-stu">
        <section className="gh-marks" aria-label="Marks">
          <div className="gh-mrow"><span />{cols.map(c => { const p = parseScore(c.rec), word = !/^[\d.]/.test(c.cell.text) && c.cell.text !== '—'; return (
            <button key={c.t} type="button" className="gh-x" aria-pressed={c.t === sel} onClick={() => onTest(c.t)}>{c.t}<b className={word ? 'w' : ''} style={c.k === 'none' && word ? { color: '#565D78' } : undefined}>{c.cell.text}</b>
              {c.k === 'graded' ? `out of ${Number(p.maxPoints) || MAX_OF[c.t]}` : c.k === 'zero' ? 'Did not take it' : c.k === 'na' ? 'Not enrolled' : '\u00A0'}</button>); })}</div>
          {skills.map(l => <div key={l} className="gh-mrow"><span className="n">{l}</span>{cols.map(c => { const f = c.fields.find(x => x.label === l), v = f ? c.marks[f.key] : ''; return (
            <span key={c.t} className={`v${c.t === sel ? ' on' : ''}`}>{f && v !== '' ? <span className={isLow(v, f) ? 'low' : ''}>{v}<small> / {f.max}</small></span> : <span style={{ color: '#6A718B' }}>—</span>}</span>); })}</div>)}
        </section>
        <section className="gh-det" aria-label="Exam details">
          <div className="gh-tgrow"><span className="gf-grey">Term grade{tg.soFar ? ' so far' : ''}</span><b style={{ color: tg.grade !== null && tg.grade < PASS ? '#8A5300' : undefined }}>{tg.grade === null ? '—' : pct(tg.grade)}</b></div>
          <div className="gh-exrow"><h2>{sel}</h2>{tag && <span className={`gh-tag ${tag[0]}`}>{tag[1]}</span>}</div>
          {k === 'graded' || k === 'old' ? <p className="gh-fb" style={text ? undefined : { color: '#565D78' }}>{text || 'No feedback written yet.'}</p>
            : <p className="gh-fb" style={{ color: '#565D78' }}>{k === 'none' ? `${first} has no result for this exam yet.` : k === 'na' ? 'Not enrolled at the time of the exam. It does not count in the term grade.' : 'Did not take the exam. It counts as 0.'}</p>}
          {k === 'none' ? <button type="button" className="gf-btn main" onClick={() => onGrade(sel, 2, who.id)}>Grade this exam</button> : (<>
            <div className="gh-two">
              {k === 'graded' || k === 'old' ? <><button type="button" className="gf-btn" onClick={() => onGrade(sel, 3, who.id)}>Change marks</button><button type="button" className="gf-btn" onClick={() => onGrade(sel, 4, who.id)}>Edit feedback</button></>
                : <button type="button" className="gf-btn" onClick={() => onGrade(sel, 3, null)}>Change result</button>}
            </div>
            <div className="gh-ends">{k === 'graded' ? <button type="button" className="gf-link" onClick={() => setMail(true)}>See the email</button> : <span />}<button type="button" className="gf-link red" onClick={() => setAsking(true)}>Delete grade</button></div>
          </>)}
        </section>
      </div>

      {letter && <Over label="Email" className="gh-mail" onClose={() => setMail(false)}><header><div><b>{emailSubject(sel, rec).replace(/ \((updated|resent)\)$/, '')}</b><div className="gf-grey">{isSent(rec) ? 'To' : 'Not sent yet. To'} {addressOf(who) || 'no address'}</div></div><button type="button" className="gf-btn small" onClick={() => setMail(false)}>Close</button></header><iframe title="Email" sandbox="" srcDoc={letter.html} /></Over>}
      {asking && <Over label="Delete grade" onClose={() => { if (!busy) setAsking(false); }}>
        <h2>Delete this grade?</h2><p style={{ margin: '10px 0 0' }}>{who.full_name}, {sel}. The marks and the feedback will be removed for good.{wasEmailed(rec) && (k === 'graded' || k === 'old') ? ' The email already sent stays with the student.' : ''}</p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 24 }}><button type="button" className="gf-btn" disabled={busy} onClick={() => setAsking(false)}>Cancel</button>
          <button type="button" className="gf-btn red" disabled={busy} onClick={async () => { setBusy(true); const ok = await onDelete(sel); setBusy(false); if (ok) setAsking(false); }}>{busy ? 'Deleting…' : 'Delete grade'}</button></div>
      </Over>}
    </div>
  );
};
