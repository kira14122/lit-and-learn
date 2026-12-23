// GradingReports.tsx
// Progress reports: the class on the left, the report in the middle, the writing
// tools on the right. The same saved reports as before (progress_reports).
import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { buildReport, reportName, TRAITS, type Pronoun } from './reportEngine';
import { longReport, refineReport } from './reportRefine';
import { analyzeTests, detNote, factsOf, freshNotes, marksKey, skillLines, type AnalyzedTest } from './gradingReportFacts';
import { recOf, reportLabel, termGrade, type Cls } from './gradingClasses';
import { TESTS } from './gradingFlowHelpers';
import { Tick } from './gradingFlowUi';
import { Icon } from './gradingHomeUi';
import type { ByStudent } from './GradingResults';

interface Draft { traits: string[]; notes: string[]; text: string; attendance: boolean; effort: boolean; variant: number; auto: string;
  tests?: AnalyzedTest[];   // the marks the remarks were made from
  from?: string;            // the marks the text was written from
}
const read = (k: string): Record<string, Draft> => { try { return JSON.parse(localStorage.getItem(k) || 'null') || {}; } catch { return {}; } };
const write = (k: string, v: any) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* the page works without it */ } };
const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const NOT_HERE = 'Not enrolled at the time of this test.';
const markOf = (t: AnalyzedTest) => (t.status === 'graded' ? String(Math.round((t.totalPoints || 0) * 10) / 10) : t.status === 'absent' ? '0' : t.status === 'na' ? 'N/A' : '—');
const outOf = (t: AnalyzedTest) => (t.status === 'graded' && t.maxPoints && t.maxPoints !== 100 ? ` / ${t.maxPoints}` : '');
const when = (n: string) => n.replace(' Test', '');

/** A text box as tall as its text. */
const Grow: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement>> = p => {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const fit = () => { const e = ref.current; if (e) { e.style.height = '0'; e.style.height = `${e.scrollHeight + 2}px`; } };
    fit(); window.addEventListener('resize', fit); document.fonts?.ready?.then(fit);
    return () => window.removeEventListener('resize', fit);
  }, [p.value]);
  return <textarea ref={ref} rows={1} {...p} />;
};

interface Sheet { name: string; cls: Cls; term: string; grade: string; state: 'ok' | 'low' | 'wait'; tests: AnalyzedTest[]; notes: string[]; text: string }
const STATE = { ok: 'Passed', low: 'Not passed yet', wait: 'So far' };

/** The printed page. The same look as on the screen, one page for each student. */
const sheetHtml = (s: Sheet) => {
  const sk = skillLines(s.tests);
  return `<section class="rs"><div class="rs-top"><span class="rs-logo">Lit <b>&amp;</b> Learn</span><span>Progress report · ${esc(s.term)}</span></div>
<div class="rs-head"><div><h1>${esc(s.name)}</h1><p>${esc(s.cls.level)} · ${esc(s.cls.time)}</p></div><div class="rs-grade"><b>${esc(s.grade)}</b><span class="${s.state}">${STATE[s.state]}</span></div></div>
${s.tests.map((t, i) => `<div class="rs-test"><span>${t.name}</span><b>${markOf(t)}<small>${outOf(t)}</small></b><p>${esc(t.status === 'na' ? NOT_HERE : s.notes[i])}</p></div>`).join('')}
${sk ? `<div class="rs-sub"><h2>Skills</h2><span>${sk.from ? `<i class="a"></i>${when(sk.from)}` : ''}<i class="b"></i>${when(sk.to)}</span></div>${sk.rows.map(r => `<div class="rs-skill"><span>${esc(r.label)}</span><em>${r.before === null ? '' : `<u style="left:${Math.min(r.before, r.now)}%;width:${Math.abs(r.before - r.now)}%"></u><i class="a" style="left:${r.before}%"></i>`}<i class="b" style="left:${r.now}%"></i></em><b>${r.now}%</b></div>`).join('')}` : ''}
<div class="rs-sub"><h2>Teacher’s report</h2></div><div class="rs-text">${esc(s.text)}</div>
<div class="rs-sign"><div><b>Dr. Chouit Abderraouf</b><span>Instructor</span></div><span>litnlearn.com</span></div></section>`;
};
export const printSheets = (list: Sheet[]) => {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true'); frame.title = 'Print'; frame.style.cssText = 'position:fixed;left:-9999px;top:0;width:696px;height:940px;border:0';
  frame.onload = async () => {
    const w = frame.contentWindow, d = frame.contentDocument; if (!w || !d) return;
    // The fonts first (two seconds at most), then a page that is a little too long is tightened.
    try { await Promise.race([Promise.all(['500 20px Fredoka', '500 16px Figtree', '700 16px Figtree'].map(f => d.fonts.load(f))), new Promise(done => setTimeout(done, 2000))]); } catch { /* prints in the ordinary font */ }
    d.querySelectorAll<HTMLElement>('.rs').forEach(s => { if (s.scrollHeight > 935) s.classList.add('tight'); });
    w.onafterprint = () => setTimeout(() => frame.remove(), 0); w.focus(); w.print();
  };
  frame.srcdoc = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(list.length === 1 ? `Progress report ${list[0].name}` : 'Progress reports')}</title><style>${FONTS}@page{size:letter;margin:15mm 16mm}body{margin:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}${SHEET_CSS}.rs{break-after:page}.rs:last-child{break-after:auto}.rs-test,.rs-skill,.rs-sign{break-inside:avoid}</style></head><body>${list.map(sheetHtml).join('')}</body></html>`;
  document.querySelectorAll('iframe[title="Print"]').forEach(x => x.remove());
  document.body.appendChild(frame);
};

export const ReportsPage: React.FC<{
  filters: React.ReactNode; note: React.ReactNode; people: any[]; g: ByStudent; term: string; cls: Cls; rows: any[] | null; author: string; db: () => Promise<any>;
  sel?: string; onSel: (id: string) => void; onSaved: (row: any) => void; onPronoun: (id: string, v: Pronoun) => void; onRetry: () => void;
  showToast: (t: string, ty: 'success' | 'error') => void;
}> = ({ filters, note, people, g, term, cls, rows, author, db, sel, onSel, onSaved, onPronoun, onRetry, showToast }) => {
  const box = `ll_reports_${term}`;
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => read(box));
  const live = useRef(drafts); live.current = drafts;
  const keep = (fn: (d: Record<string, Draft>) => Record<string, Draft>) => { const n = fn(live.current); live.current = n; write(box, n); setDrafts(n); };
  const again = useRef(0); // each try, and each student, gets other examples to follow
  const [busy, setBusy] = useState<'' | 'save' | 'ai' | 'long'>(''), [ask, setAsk] = useState('');

  const savedOf = (id: string) => (rows || []).find(r => r.student_id === id);
  const testsOf = (id: string) => analyzeTests(TESTS.map(t => recOf(g.get(id), t)).filter(Boolean));
  const baseOf = (id: string, tests: AnalyzedTest[]): Draft => {
    const r = savedOf(id), old: any[] = Array.isArray(r?.test_notes) ? r.test_notes : [];
    const was = r?.results_snapshot?.tests, notes = freshNotes(tests, tests.map(t => { const n = old.find(x => x?.name === t.name)?.note; return n == null ? n : String(n); }), was);
    return { traits: Array.isArray(r?.traits) ? r.traits : [], notes, text: Array.isArray(r?.report_paragraphs) ? r.report_paragraphs.join('\n\n') : '', attendance: false, effort: true, variant: 0, auto: '', tests, from: Array.isArray(was) ? marksKey(was) : undefined };
  };
  /** What you are writing, with its remarks brought up to date when a mark was added or changed since. */
  const draftOf = (x: string, list: AnalyzedTest[]): Draft => { const m = drafts[x]; return m ? { ...m, notes: freshNotes(list, m.notes, m.tests), tests: list } : baseOf(x, list); };
  const has = (id: string) => (g.get(id) || []).length > 0;
  const who = people.find(p => p.id === sel) || people.find(p => has(p.id) && !savedOf(p.id)) || people[0];
  const id: string = who?.id || '';
  const tests = useMemo(() => testsOf(id), [g, id]); // eslint-disable-line react-hooks/exhaustive-deps
  const facts = useMemo(() => factsOf(tests), [tests]);
  const d = draftOf(id, tests), now = marksKey(tests), first = reportName(who?.full_name || 'Student'), pronoun = (['she', 'he', 'they'].includes(who?.pronoun) ? who.pronoun : null) as Pronoun | null;
  const edit = (p: Partial<Draft>) => { setAsk(''); keep(all => ({ ...all, [id]: { ...d, ...all[id], notes: d.notes, tests, ...(p.text !== undefined ? { from: now } : {}), ...p } })); };
  const open = (x: string) => { setAsk(''); onSel(x); };

  const sheetOf = (p: any, from: Draft, list: AnalyzedTest[]): Sheet => { const t = termGrade(g.get(p.id), term), f = factsOf(list); return { name: p.full_name || 'No name', cls, term, grade: t.grade === null ? '—' : `${t.grade.toFixed(1)}%`, state: t.grade === null || f.waiting.length ? 'wait' : f.passes ? 'ok' : 'low', tests: list, notes: from.notes, text: from.text }; };
  const written = people.filter(p => savedOf(p.id));
  const sheet = who ? sheetOf(who, d, tests) : null, chart = skillLines(tests);

  // ── Writing ───────────────────────────────────────────────────────────────
  const ready = !!who && has(id) && !!pronoun && !busy;
  const input = (variant: number) => ({
    studentName: who.full_name, pronoun, traits: d.traits, skillPct: Object.fromEntries(facts.read.map(s => [s.key, s.avg])) as any, skillTrend: Object.fromEntries(facts.read.map(s => [s.key, s.trend])) as any,
    standing: facts.whole, missedAllTests: facts.missedAll, attendanceConcern: d.attendance, effortClause: d.effort, variant,
  });
  /** Text you changed yourself is replaced only after a second press. */
  const sure = (what: string) => { if (!d.text.trim() || d.text === d.auto || ask === what) { setAsk(''); return true; } setAsk(what); return false; };
  const compose = () => { if (!ready || !sure('write')) return; const v = d.text.trim() ? d.variant + 1 : d.variant, t = buildReport(input(v)).text; edit({ text: t, auto: t, variant: v }); };
  const improve = async (long: boolean) => {
    if (!ready || !sure(long ? 'long' : 'ai')) return;
    const at = id, start = d, from = now; setBusy(long ? 'long' : 'ai');
    try {
      const i = input(d.variant), out = long
        ? await longReport({ first, pronoun: pronoun!, traits: d.traits, passes: facts.passes, attendance: d.attendance, strong: facts.strong, focus: facts.weak, dips: facts.dips }, people.indexOf(who) + again.current++)
        : await refineReport(i, buildReport(i));
      if (!out.usedAI) { showToast(/not available/.test(out.reason || '') ? 'The AI did not answer. Please try again in a minute.' : `The AI version was not used: ${out.reason || 'it did not match the results'}. Try again.`, 'error'); return; }
      const text = out.text;
      keep(all => ({ ...all, [at]: { ...(all[at] || start), text, auto: text, from } }));
    } catch (e: any) { console.error('GradingReports AI:', e); showToast('The AI is not available right now. "Write the report" works without it.', 'error'); } finally { setBusy(''); }
  };
  const choose = async (v: Pronoun) => {
    if (v === pronoun) return;
    const at = id; onPronoun(at, v);
    try { const { data, error } = await (await db()).from('profiles').update({ pronoun: v }).eq('id', at).select('id'); if (error || !data?.length) throw error || new Error('Nothing was updated'); }
    catch (e) { console.error('GradingReports pronoun:', e); showToast(`"${v}" is used now, but it was not saved for next time.`, 'error'); }
  };

  // ── Saving ────────────────────────────────────────────────────────────────
  const changed = !!drafts[id], full = !!d.text.trim();
  // The text can be older than the marks, or say the opposite of the result.
  const says = /does not meet the requirements/i.test(d.text) ? false : /meets the requirements/i.test(d.text) ? true : null;
  const stale = full && facts.graded.length > 0 && ((says !== null && says !== facts.passes) || (!!d.from && d.from !== now));
  const save = async () => {
    if (!who || busy || !rows) return;
    const after = [...people.slice(people.indexOf(who) + 1), ...people.slice(0, people.indexOf(who))].filter(p => has(p.id) && !savedOf(p.id))[0];
    const go = () => { if (after) open(after.id); else showToast('Every report is written', 'success'); };
    if (!full) return;
    if (!changed && savedOf(id) && !stale) { go(); return; }
    setBusy('save');
    try {
      const row = {
        student_id: id, student_name: who.full_name, student_email: who.email, level: cls.level, class_time: cls.time, term: reportLabel(term),
        test_notes: tests.map((t, i) => ({ name: t.name, note: d.notes[i] || '' })), report_paragraphs: d.text.split(/\n{2,}/).map(s => s.trim()).filter(Boolean), traits: d.traits, strengths: facts.strengths, focus_skill: facts.weak?.label ?? null,
        include_progression: false, results_snapshot: { tests, profile: facts.profile, standing: facts.standing }, standing: facts.standing === null ? null : Number(facts.standing.toFixed(2)), author_email: author || null,
      };
      const { error } = await (await db()).from('progress_reports').upsert(row, { onConflict: 'student_id,term' });
      if (error) throw error;
      onSaved(row);
      // Only if nothing was typed while it was being saved.
      keep(all => { if (all[id] !== drafts[id]) return all; const n = { ...all }; delete n[id]; return n; });
      showToast(`${first}’s report is saved`, 'success'); go();
    } catch (e: any) { console.error('GradingReports save:', e); showToast(/type uuid/i.test(e?.message || '') ? 'Not saved: students with a website account need the one-line fix in Supabase first.' : `Not saved: ${e?.message || 'try again'}`, 'error'); } finally { setBusy(''); }
  };

  return (<>
    <style>{FONTS + SHEET_CSS + REPORTS_CSS}</style>
    <div className="gh-out gh-left">{filters}<span style={{ flex: 1 }} />{written.length > 0 && <button type="button" className="gf-btn" onClick={() => printSheets(written.map(p => { const t = testsOf(p.id); return sheetOf(p, baseOf(p.id, t), t); }))}>Print all {written.length} written</button>}</div>
    {note && <div className="gf-card fit" style={{ marginBottom: 16, padding: 0 }}>{note}</div>}
    {!who || !sheet ? <div className="gf-card fit"><p className="gf-grey" style={{ padding: '26px 32px' }}>No students in this class for {term}.</p></div> : (
      <div className="gf-card gr-page">
        <nav aria-label="Students" className="gr-list">
          <div className="gr-count"><span>Reports written</span><span>{rows ? `${written.length} of ${people.length}` : ''}</span><i><b style={{ width: `${written.length / people.length * 100}%` }} /></i></div>
          {people.map(p => { const t = termGrade(g.get(p.id), term), mine = drafts[p.id]; return (
            <button key={p.id} type="button" aria-pressed={p.id === id} onClick={() => open(p.id)}><span title={p.full_name}>{p.full_name}</span><small>{t.grade === null ? '' : `${t.grade.toFixed(1)}%`}</small>{mine?.text.trim() ? <i title="Not saved yet" role="img" aria-label="Not saved yet" /> : savedOf(p.id) ? <Tick size={15} color="#0E9F6E" /> : <s />}</button>); })}
        </nav>
        <div className="gr-desk"><article aria-label="The report" className="rs">
          <div className="rs-top"><span className="rs-logo">Lit <b>&amp;</b> Learn</span><span>Progress report · {term}</span></div>
          <div className="rs-head"><div><h1>{sheet.name}</h1><p>{cls.level} · {cls.time}</p></div><div className="rs-grade"><b>{sheet.grade}</b><span className={sheet.state}>{STATE[sheet.state]}</span></div></div>
          {tests.map((t, i) => <div key={t.name} className="rs-test"><span>{t.name}</span><b>{markOf(t)}<small>{outOf(t)}</small></b>{t.status === 'na' ? <p>{NOT_HERE}</p> : <Grow aria-label={`Remark for the ${t.name}`} value={d.notes[i] || ''} onChange={e => edit({ notes: d.notes.map((n, k) => (k === i ? e.target.value : n)) })} />}
            {t.status === 'graded' && <button type="button" className="gs-x" title="Another remark" aria-label={`Another remark for the ${t.name}`} onClick={() => { let n = d.notes[i]; for (let s = 1; s < 60 && n === d.notes[i]; s++) n = detNote(t, i + 1 + (Date.now() % 97) + s); edit({ notes: d.notes.map((x, k) => (k === i ? n : x)) }); }}><Icon name="again" size={15} /></button>}</div>)}
          {chart && <><div className="rs-sub"><h2>Skills</h2><span>{chart.from && <><i className="a" />{when(chart.from)}</>}<i className="b" />{when(chart.to)}</span></div>
            {chart.rows.map(r => <div key={r.label} className="rs-skill"><span>{r.label}</span><em>{r.before !== null && <><u style={{ left: `${Math.min(r.before, r.now)}%`, width: `${Math.abs(r.before - r.now)}%` }} /><i className="a" style={{ left: `${r.before}%` }} /></>}<i className="b" style={{ left: `${r.now}%` }} /></em><b>{r.now}%</b></div>)}</>}
          <div className="rs-sub"><h2>Teacher’s report</h2></div>
          <Grow className="rs-write" aria-label="Teacher’s report" placeholder={has(id) ? `Choose a few words about ${first} on the right, then press Write the report.` : `${first} has no results in ${term} yet.`} value={d.text} disabled={!has(id)} onChange={e => edit({ text: e.target.value })} />
          <div className="rs-sign"><div><b>Dr. Chouit Abderraouf</b><span>Instructor</span></div><span>litnlearn.com</span></div>
        </article></div>
        <section aria-label="Write" className="gr-tools"><div className="gr-in">
          <h2>About {first}</h2>
          <div className="gr-seg" role="group" aria-label="Pronoun">{(['she', 'he', 'they'] as Pronoun[]).map(v => <button key={v} type="button" aria-pressed={pronoun === v} onClick={() => choose(v)}>{v}</button>)}</div>
          <div className="gr-traits">{Array.from(new Set([...TRAITS, 'curious', ...d.traits])).map(t => { const on = d.traits.includes(t); return <button key={t} type="button" aria-pressed={on} onClick={() => edit({ traits: on ? d.traits.filter(x => x !== t) : [...d.traits, t] })}>{t}</button>; })}</div>
          <div className="gr-lines">{([['attendance', 'Attendance needs work'], ['effort', 'Effort and attitude']] as const).map(([k, l]) => <button key={k} type="button" role="switch" aria-checked={d[k]} onClick={() => edit({ [k]: !d[k] })}><span>{l}</span><i /></button>)}</div>
          {facts.best && facts.weak && facts.best.avg > facts.weak.avg && <div className="gr-facts"><p><span>Strongest</span><b>{facts.strong[0]?.label || facts.best.label}</b></p><p><span>To work on</span><b style={{ color: '#8A5300' }}>{facts.weak.label}</b></p>{facts.dips.length > 0 && <p><span>Low in the {when(facts.dips[0].test)}</span><b style={{ color: '#8A5300', textAlign: 'right' }}>{facts.dips.map(s => s.label).join(', ')}</b></p>}</div>}
          {facts.waiting.length > 0 && has(id) && <p className="gr-warn">No result yet: {facts.waiting.join(' and ')}. The report counts it as 0.</p>}
          {stale && <p className="gr-warn">{says !== null && says !== facts.passes ? `The text says ${first} ${says ? 'meets' : 'does not meet'} the requirements, but the marks say the opposite.` : 'The marks changed after this text was written.'} Please write it again.</p>}
          {!pronoun && has(id) && <p className="gr-warn">Choose she, he or they first.</p>}
          <button type="button" className="gf-btn main" disabled={!ready} onClick={compose}>{ask === 'write' ? 'Replace your changes?' : full ? 'Write it another way' : 'Write the report'}</button>
          <button type="button" className="gf-btn" disabled={!ready} onClick={() => improve(false)}>{busy === 'ai' ? 'Writing…' : ask === 'ai' ? 'Replace your changes?' : 'Improve with AI'}</button>
          <button type="button" className="gf-link" disabled={!ready || !facts.graded.length} onClick={() => improve(true)}>{busy === 'long' ? 'Writing…' : ask === 'long' ? 'Replace your changes?' : 'Write a longer one with AI'}</button>
        </div>
          <div className="gf-foot">{!rows ? <><span className="gf-msg bad">Saved reports did not load.</span><button type="button" className="gf-btn" onClick={onRetry}>Try again</button></> : <><button type="button" className="gf-btn" disabled={!full} onClick={() => printSheets([sheet])}>Print</button>
            <button type="button" className="gf-btn main" disabled={!full || !!busy} onClick={save}>{busy === 'save' ? 'Saving…' : !changed && savedOf(id) && !stale ? 'Next student' : 'Save and next'}</button></>}</div>
        </section>
      </div>)}
  </>);
};

const FONTS = `@import url('https://fonts.googleapis.com/css2?family=Fredoka:wght@500&family=Figtree:wght@500;600;700&display=swap');`;
const SHEET_CSS = `
.rs { box-sizing: border-box; background: #fff; color: #14182F; font: 500 15px/1.35 'Figtree', system-ui, sans-serif; font-variant-numeric: tabular-nums; } .rs * { box-sizing: border-box; }
.rs h1, .rs h2, .rs-logo { margin: 0; font-family: 'Fredoka', system-ui, sans-serif; font-weight: 500; line-height: 1.2; } .rs p { margin: 0; }
.rs-top { display: flex; align-items: center; justify-content: space-between; color: #565D78; font-size: 14px; } .rs-logo { color: #14182F; font-size: 19px; } .rs-logo b { color: #4338CA; font-weight: 500; }
.rs-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; margin: 24px 0 8px; padding-bottom: 20px; border-bottom: 2px solid #14182F; } .rs-head h1, .gf .rs-head h1 { font-size: 32px; overflow-wrap: anywhere; } .rs-head p { margin-top: 5px; color: #565D78; }
.rs-grade { text-align: right; } .rs-grade b { display: block; font-size: 34px; font-weight: 700; letter-spacing: -.5px; line-height: 1; } .rs-grade span { display: block; margin-top: 7px; font-weight: 600; white-space: nowrap; } .rs-grade .ok { color: #08764F; } .rs-grade .low { color: #8A5300; } .rs-grade .wait { color: #565D78; }
.rs-test { display: grid; grid-template-columns: 88px 78px minmax(0,1fr); align-items: center; gap: 12px; min-height: 52px; padding: 5px 0; border-bottom: 1px solid #E8EBF2; position: relative; } .rs-test > span { color: #565D78; } .rs-test > b { font-size: 20px; font-weight: 700; } .rs-test small { font-size: 14px; font-weight: 500; color: #565D78; } .rs-test > p { color: #3B4261; }
.rs-sub { display: flex; align-items: baseline; justify-content: space-between; margin: 24px 0 8px; } .rs-sub h2, .gf .rs-sub h2 { font-size: 18px; } .rs-sub > span { display: inline-flex; align-items: center; gap: 6px; color: #565D78; font-size: 14px; } .rs-sub .b { margin-left: 8px; }
.rs i.a, .rs i.b { display: inline-block; width: 11px; height: 11px; border: 2.5px solid #A5A0EA; border-radius: 50%; background: #fff; } .rs i.b { border-color: #4338CA; background: #4338CA; }
.rs-skill { display: grid; grid-template-columns: 128px minmax(0,1fr) 48px; align-items: center; gap: 14px; min-height: 30px; } .rs-skill > b { font-weight: 700; text-align: right; } .rs-skill em { position: relative; height: 12px; } .rs-skill em::before { content: ''; position: absolute; left: 0; right: 0; top: 5px; height: 2px; background: #E1E4ED; }
.rs-skill u { position: absolute; top: 4px; height: 4px; background: #C9C6F3; } .rs-skill em i { position: absolute; top: .5px; margin-left: -5.5px; }
.rs-text { white-space: pre-line; font-size: 16px; line-height: 1.6; overflow-wrap: anywhere; }
.rs-sign { display: flex; align-items: flex-end; justify-content: space-between; margin-top: 26px; color: #565D78; font-size: 14px; } .rs-sign b { display: block; color: #14182F; font-size: 15px; font-weight: 600; }
.rs.tight .rs-head { margin-top: 14px; padding-bottom: 12px; } .rs.tight .rs-test { min-height: 44px; padding: 2px 0; } .rs.tight .rs-sub { margin: 14px 0 4px; } .rs.tight .rs-skill { min-height: 25px; } .rs.tight .rs-text { font-size: 15px; line-height: 1.45; } .rs.tight .rs-sign { margin-top: 16px; }
`;
const REPORTS_CSS = `
.gr-page { display: grid; grid-template-columns: 284px minmax(0,1fr) 300px; }
.gr-list { padding: 18px 10px; border-right: 1px solid #E8EBF2; background: #FBFBFD; min-width: 0; }
.gr-count { display: grid; grid-template-columns: 1fr auto; gap: 9px 0; padding: 0 12px 14px; color: #565D78; font-size: 15px; } .gr-count i { grid-column: 1 / 3; height: 6px; border-radius: 6px; background: #E4E7F0; overflow: hidden; } .gr-count i b { display: block; height: 6px; border-radius: 6px; background: #0E9F6E; }
.gr-list button { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 42px; padding: 4px 11px; border: 1px solid transparent; border-radius: 10px; background: none; color: #14182F; font-size: 15px; font-weight: 500; line-height: 1.25; text-align: left; } .gr-list button:hover { background: #F1F2F8; } .gr-list button[aria-pressed=true] { border-color: #4338CA; background: #fff; font-weight: 600; }
.gr-list button span { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .gr-list small { color: #565D78; font-size: 14px; font-weight: 500; } .gr-list button > s, .gr-list button > svg { flex: none; width: 15px; } .gr-list button > i { flex: none; width: 8px; height: 8px; margin: 0 4px 0 3px; border-radius: 50%; background: #E39A1B; }
.gr-desk { min-width: 0; padding: 24px 24px 30px; background: #E9EBF2; } .gr-desk .rs { max-width: 736px; margin: 0 auto; padding: 34px 38px 32px; border-radius: 4px; box-shadow: 0 10px 34px -16px rgba(20,24,47,.35); }
.gr-desk textarea { display: block; width: calc(100% + 16px); margin: 0 -8px; padding: 6px 8px; border: 1px solid transparent; border-radius: 8px; background: none; color: #3B4261; font-size: 15px; font-weight: 500; line-height: 1.35; resize: none; overflow: hidden; } .gr-desk textarea:hover { background: #F6F7FB; } .gr-desk textarea:focus { background: #fff; }
.gr-desk .rs-test .gs-x { position: absolute; right: -36px; top: 50%; width: 32px; height: 32px; margin-top: -16px; opacity: 0; } .gr-desk .rs-test:hover .gs-x, .gr-desk .rs-test .gs-x:focus-visible, .gr-desk .rs-test:focus-within .gs-x { opacity: 1; }
.gr-desk textarea.rs-write { width: calc(100% + 28px); min-height: 150px; margin: 0 -14px; padding: 12px 14px; border-color: #E1E4ED; border-radius: 10px; background: #FBFBFD; color: #14182F; font-size: 16px; line-height: 1.6; } .gr-desk textarea.rs-write:focus { background: #fff; }
.gr-tools { display: flex; flex-direction: column; min-width: 0; border-left: 1px solid #E8EBF2; } .gr-in { flex: 1; display: flex; flex-direction: column; padding: 22px 22px 16px; } .gf .gr-in h2 { margin-bottom: 14px; font-size: 20px; overflow-wrap: anywhere; } .gr-in > .gf-btn { margin-top: 9px; } .gr-in > .gf-btn.main { margin-top: 16px; } .gr-in > .gf-link { margin-top: 6px; }
.gr-seg { display: grid; grid-template-columns: repeat(3,1fr); gap: 4px; padding: 4px; border-radius: 11px; background: #ECEEF4; } .gr-seg button { height: 36px; border: 0; border-radius: 8px; background: none; color: #565D78; font-size: 15px; font-weight: 600; } .gr-seg button[aria-pressed=true] { background: #fff; color: #4338CA; box-shadow: 0 1px 2px rgba(20,24,47,.12); }
.gr-traits { display: flex; flex-wrap: wrap; gap: 7px; margin: 18px 0 16px; } .gr-traits button { min-height: 34px; padding: 0 12px; border: 1px solid #D9DDE8; border-radius: 9px; background: #fff; color: #3B4261; font-size: 15px; font-weight: 500; } .gr-traits button:hover { border-color: #A5A0EA; } .gr-traits button[aria-pressed=true] { border-color: #4338CA; background: #ECEBFB; color: #4338CA; }
.gr-lines { padding: 6px 0; border-top: 1px solid #E8EBF2; } .gr-lines button { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 42px; padding: 0; border: 0; background: none; color: #14182F; font-size: 15px; font-weight: 500; text-align: left; } .gr-lines i { position: relative; width: 38px; height: 22px; border-radius: 22px; background: #C5CADA; } .gr-lines i::after { content: ''; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: left .12s; } .gr-lines button[aria-checked=true] i { background: #4338CA; } .gr-lines button[aria-checked=true] i::after { left: 19px; }
.gr-facts { padding-top: 12px; border-top: 1px solid #E8EBF2; } .gr-facts p { display: flex; justify-content: space-between; gap: 14px; min-height: 30px; margin: 0; font-size: 15px; } .gr-facts span { color: #565D78; white-space: nowrap; } .gr-facts b { font-weight: 600; } .gr-warn { margin: 12px 0 0; padding: 10px 13px; border-radius: 9px; background: #FEF6E3; color: #7A4A00; font-size: 14px; line-height: 1.4; }
.gr-tools .gf-foot { gap: 9px; padding: 14px 22px; } .gr-tools .gf-foot .gf-btn { padding: 0 16px; } .gr-tools .gf-foot .main { flex: 1; }
@media (max-width: 1240px) { .gr-page { grid-template-columns: 210px minmax(0,1fr) 270px; } .gr-list small { display: none; } .gr-desk { padding: 18px 14px; } .gr-desk .rs { padding: 26px 24px; } .gr-in { padding: 20px 16px 14px; } .gr-tools .gf-foot { padding: 12px 16px; } .gr-desk .rs-test .gs-x { right: -24px; } }
`;
