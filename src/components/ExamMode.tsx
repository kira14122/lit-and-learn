// ExamMode.tsx
// Exam Mode: the start page with today's exam and past exams. ExamSetup makes an exam and ExamRun runs it.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FLOW_CSS } from './gradingFlowUi';
import { dayOf, everyRow, hours, isMakeup, isOpen, must, missingOf, sectionsOf, shortDay, type Entry, type Exam } from './examHelpers';
import { EXAM_CSS, Menu, Question, useDb, type Ask, type Toast } from './examUi';
import { ExamSetup, setupKind } from './ExamSetup';
import { ExamRun } from './ExamRun';

type View = { page: 'home' } | { page: 'new'; kind: 'regular' | 'makeup' } | { page: 'edit' | 'copy' | 'exam'; id: string };
// Refreshing the page, or opening another tab of the dashboard, brings you back to the same exam.
const OPEN = 'll_exam_open';
const firstView = (): View => { try { const id = sessionStorage.getItem(OPEN); if (id) return { page: 'exam', id }; } catch { /* start page */ } return { page: 'home' }; };
/** "Section 1" and "Section 2" become "Sections 1 and 2". */
const underSections = (l: string[]) => { const n = l.map(s => s.match(/^Section (\d+)$/)?.[1]); return l.length > 1 && n.every(Boolean) ? `Sections ${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : l.join(', '); };
const LIST = 'id,queue_id,status,score_fluency,score_grammar,score_vocabulary,score_pronunciation,score_task';

export const ExamMode: React.FC = () => {
  const db = useDb();
  const [note, setNote] = useState<{ text: string; type: 'success' | 'error' } | null>(null), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const toast: Toast = useCallback((text, type) => { clearTimeout(timer.current); setNote({ text, type }); timer.current = setTimeout(() => setNote(null), type === 'error' ? 8000 : 3500); }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  const [view, setView] = useState<View>(firstView);
  const show = useCallback((v: View) => { setView(v); try { if (v.page === 'exam') sessionStorage.setItem(OPEN, v.id); else sessionStorage.removeItem(OPEN); } catch { /* fine without it */ } }, []);
  const [exams, setExams] = useState<Exam[] | null>(null), [entries, setEntries] = useState<Entry[]>([]), [failed, setFailed] = useState(false), [word, setWord] = useState(''), [ask, setAsk] = useState<Ask | null>(null);

  // A list that was asked for before a change must not undo that change: it is asked for again.
  const edits = useRef(0);
  const load = useCallback(async (): Promise<void> => {
    const at = edits.current;
    try {
      const sb = await db();
      const [q, e] = await Promise.all([
        everyRow((a, b) => sb.from('exam_queues').select('*').order('created_at', { ascending: false }).order('id').range(a, b)),
        everyRow((a, b) => sb.from('exam_queue_entries').select(LIST).order('id').range(a, b)),
      ]);
      if (edits.current !== at) return load();
      setExams(q); setEntries(e); setFailed(false);
    } catch (e) { console.error('ExamMode load:', e); setFailed(true); }
  }, [db]);
  const home = view.page === 'home';
  useEffect(() => { load(); }, [load, home]);
  const change = useCallback((q: Exam, mine = true) => { if (mine) edits.current++; setExams(l => (l ? (l.some(x => x.id === q.id) ? l.map(x => (x.id === q.id ? { ...x, ...q } : x)) : [q, ...l]) : l)); }, []);

  const of = useMemo(() => { const m = new Map<string, Entry[]>(); entries.forEach(e => m.set(e.queue_id, [...(m.get(e.queue_id) || []), e])); return m; }, [entries]);
  const [today, setToday] = useState(() => dayOf(new Date()));
  useEffect(() => { const t = setInterval(() => setToday(dayOf(new Date())), 60_000); return () => clearInterval(t); }, []);
  const when = (q: Exam) => q.starts_at || q.created_at, day = (q: Exam) => dayOf(new Date(when(q)));
  const all = [...(exams || [])].sort((a, b) => new Date(when(b)).getTime() - new Date(when(a)).getTime());
  const now = all.filter(q => day(q) === today), next = all.filter(q => day(q) > today).reverse(), before = all.filter(q => day(q) < today);
  const w = word.trim().toLowerCase(), found = before.filter(q => !w || `${q.title} ${q.code} ${shortDay(when(q))}`.toLowerCase().includes(w));

  const remove = (q: Exam) => { const n = (of.get(q.id) || []).length; setAsk({ title: `Delete ${q.title}?`, text: `${shortDay(when(q))}. ${n ? `The ${n} check-in${n === 1 ? '' : 's'}, scores and notes are deleted too. ` : ''}This cannot be undone.`, yes: 'Delete', red: true, onYes: async () => {
    try { await must((await db()).from('exam_queues').delete().eq('id', q.id)); edits.current++; setExams(l => (l || []).filter(x => x.id !== q.id)); toast('Exam deleted', 'success'); }
    catch (e: any) { console.error('ExamMode delete:', e); toast(`Not deleted: ${e?.message || 'try again'}`, 'error'); }
  } }); };
  const menu = (q: Exam) => <Menu label={`Options for ${q.title}`} items={[{ text: 'Edit', go: () => show({ page: 'edit', id: q.id }) }, { text: 'Use again for a new exam', go: () => show({ page: 'copy', id: q.id }) }, { text: 'Delete', red: true, go: () => remove(q) }]} />;
  const under = (q: Exam) => (isMakeup(q) ? 'All levels' : underSections(sectionsOf(q)));
  const status = (q: Exam) => {
    const l = (of.get(q.id) || []).filter(e => e.status !== 'no_show'), miss = l.filter(e => missingOf(e).length).length;
    return isMakeup(q) ? { tone: 'ok', text: 'Finished' } : !l.length ? { tone: '', text: 'No check-ins' } : miss === l.length ? { tone: '', text: 'No scores' } : miss ? { tone: 'todo', text: `${miss} without a score` } : { tone: 'ok', text: 'All scored' };
  };
  const row = (q: Exam, coming = false) => { const s = status(q), n = (of.get(q.id) || []).filter(e => e.status !== 'no_show').length; return (
    <div className="em-row" key={q.id}><span><b>{q.title}</b><small>{under(q)}</small></span><span>{shortDay(when(q))}</span><span>{coming ? hours(q) : `${n} student${n === 1 ? '' : 's'}`}</span>
      {coming ? <span>{isMakeup(q) ? '' : `${q.roster?.length || 0} on the list`}</span> : <span className={`em-dot plain ${s.tone}`} style={{ color: '#14182F' }}><i />{s.text}</span>}
      <span><button type="button" className="gf-btn small" onClick={() => show({ page: 'exam', id: q.id })}>Open</button>{menu(q)}</span></div>); };

  const cur = 'id' in view ? (exams || []).find(q => q.id === view.id) : undefined;
  const lost = 'id' in view && !!exams && !cur;
  useEffect(() => { if (lost) show({ page: 'home' }); }, [lost, show]);

  let body: React.ReactNode;
  if (view.page === 'new') body = <ExamSetup kind={view.kind} db={db} toast={toast} onBack={() => show({ page: 'home' })} onSaved={q => { change(q); show({ page: 'exam', id: q.id }); }} />;
  else if (!exams) body = <div className="gf-card"><div className="gf-body">{failed ? <><h1>The exams did not load</h1><p className="gf-grey" style={{ margin: '10px 0 18px' }}>Nothing is lost. Check your connection, then try again.</p><button type="button" className="gf-btn main" onClick={load}>Try again</button></> : <span className="gf-grey">Loading…</span>}</div></div>;
  else if (cur && view.page === 'exam') body = <ExamRun key={cur.id} q={cur} onChange={change} db={db} toast={toast} onBack={() => show({ page: 'home' })} onEdit={() => show({ page: 'edit', id: cur.id })} />;
  else if (cur) body = <ExamSetup key={`${view.page}${cur.id}`} kind={setupKind(cur)} from={cur} copy={view.page === 'copy'} scored={view.page === 'edit' && (of.get(cur.id) || []).some(e => missingOf(e).length < 5)} db={db} toast={toast} onBack={() => show({ page: 'home' })} onSaved={q => { change(q); show({ page: 'exam', id: q.id }); }} />;
  else body = (<>
    <div className="em-top"><h1>Exam Mode</h1><div><button type="button" className="gf-btn" onClick={() => show({ page: 'new', kind: 'makeup' })}>New make-up exam</button><button type="button" className="gf-btn main" onClick={() => show({ page: 'new', kind: 'regular' })}>New class exam</button></div></div>
    {failed && <div className="em-warn em-off"><span>The newest information did not load.</span><button type="button" className="gf-link" onClick={load}>Try again</button></div>}
    {now.map(q => { const l = (of.get(q.id) || []).filter(e => e.status !== 'no_show'), open = isOpen(q); return (
      <section className="em-today" key={q.id} aria-label={q.title}><div><span className={`em-dot ${open ? 'ok' : ''}`}><i />Today, check-in {open ? 'open' : 'closed'}</span><h2>{q.title}</h2><div className="gf-grey">{[hours(q), under(q)].filter(Boolean).join(' · ')}</div></div>
        <div className="em-figs"><div><b>{l.length}</b><span>{isMakeup(q) ? 'checked in' : `checked in, ${q.roster?.length || 0} on the list`}</span></div>{!isMakeup(q) && <div><b>{l.filter(e => !missingOf(e).length).length}</b><span>scored</span></div>}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><button type="button" className="gf-btn main" onClick={() => show({ page: 'exam', id: q.id })}>{l.length ? 'Continue exam' : 'Open exam'}</button>{menu(q)}</div></section>); })}
    {next.length > 0 && <section className="em-list"><header><h2>Coming up</h2></header>{next.map(q => row(q, true))}</section>}
    <section className="em-list"><header><h2>Past exams</h2>{before.length > 5 && <input className="gf-in" aria-label="Search past exams" placeholder="Search" value={word} onChange={e => setWord(e.target.value)} />}</header>
      {found.map(q => row(q))}{!found.length && <p className="gf-grey" style={{ margin: 0, padding: '4px 32px 26px' }}>{w ? 'Nothing found.' : 'Your finished exams will be here.'}</p>}</section>
  </>);

  return (
    <div className="gf"><style>{FLOW_CSS + EXAM_CSS}</style>
      {note && <div className={`em-toast ${note.type}`} role={note.type === 'error' ? 'alert' : 'status'}>{note.text}</div>}
      {body}{ask && <Question ask={ask} onClose={() => setAsk(null)} />}
    </div>
  );
};
