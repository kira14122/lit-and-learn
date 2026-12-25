// ExamRun.tsx
// Exam Mode: one open exam. Check-in, Speaking, and Scores and sheet. A make-up exam has only the check-in list.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getSupabaseClient } from '../supabaseClient';
import { LEVEL_OPTIONS } from './attendanceScoring';
import {
  PERIODS, SKILLS, classSheet, clock, downloadCsv, dropDraft, hours, inOrder, isMakeup, isOpen, keepDraft, lastPlace, longDay, makeupSheet, missingOf, must, openSheet, perSkill,
  readDraft, readMark, same, saveMarks, sectionsOf, settled, sheetSections, tidy, totalOf, type Draft, type Entry, type Exam,
} from './examHelpers';
import { SendToGrading, readSent } from './ExamSend';
import { Dialog, Icon, Menu, Question, type Ask, type Toast } from './examUi';

type Tab = 'checkin' | 'speaking' | 'scores';
interface Shared { q: Exam; list: Entry[]; db: () => Promise<any>; toast: Toast; load: () => Promise<void>; put: (e: Entry) => void; peek: (id: string) => Entry | undefined; setAsk: (a: Ask) => void }
const lastTab: Record<string, Tab> = {};
const first = (n: string) => n.split(' ')[0];

export const ExamRun: React.FC<{ q: Exam; onChange: (q: Exam, mine?: boolean) => void; db: () => Promise<any>; toast: Toast; onBack: () => void; onEdit: () => void }> = ({ q, onChange, db, toast, onBack, onEdit }) => {
  const [entries, setEntries] = useState<Entry[] | null>(null), [failed, setFailed] = useState(false), [ask, setAsk] = useState<Ask | null>(null), [, tick] = useState(0);
  const [tab, setTabState] = useState<Tab>(lastTab[q.id] || 'checkin'), [sel, setSel] = useState<string | null>(null);
  const setTab = (t: Tab) => { lastTab[q.id] = t; setTabState(t); };
  const turn = useRef(0), edits = useRef(0), rows = useRef<Entry[]>([]), changed = useRef(onChange); changed.current = onChange;

  // ── The list. Changes arrive at once; a check every 10 seconds finds what a weak connection missed.
  const load = useCallback(async (): Promise<void> => {
    const mine = ++turn.current, at = edits.current;
    try {
      const sb = await db();
      const [e, x] = await Promise.all([sb.from('exam_queue_entries').select('*').eq('queue_id', q.id), sb.from('exam_queues').select('*').eq('id', q.id).maybeSingle()]);
      if (e.error || x.error) throw e.error || x.error;
      if (turn.current !== mine) return;
      if (edits.current !== at) return load();   // something was saved in the meantime: this list is already old
      rows.current = e.data || []; setEntries(rows.current); setFailed(false); if (x.data) changed.current(x.data, false);
    } catch (e) { console.error('ExamRun load:', e); if (turn.current === mine) setFailed(true); }
  }, [db, q.id]);
  useEffect(() => {
    load();
    const live = getSupabaseClient(), look = () => { if (document.visibilityState === 'visible') load(); };
    let wait: ReturnType<typeof setTimeout> | undefined; const soon = () => { clearTimeout(wait); wait = setTimeout(load, 250); };
    const ch = live.channel(`exam_run_${q.id}_${Math.random().toString(36).slice(2)}`).on('postgres_changes', { event: '*', schema: 'public', table: 'exam_queue_entries', filter: `queue_id=eq.${q.id}` }, soon).subscribe();
    const t = setInterval(() => { look(); tick(n => n + 1); }, 10_000);
    document.addEventListener('visibilitychange', look); window.addEventListener('online', look);
    return () => { turn.current++; clearInterval(t); clearTimeout(wait); document.removeEventListener('visibilitychange', look); window.removeEventListener('online', look); live.removeChannel(ch); };
  }, [load, q.id]);
  /** A change made here wins over a list that was asked for before it. */
  const put = useCallback((e: Entry) => { edits.current++; rows.current = rows.current.map(x => (x.id === e.id ? { ...x, ...e } : x)); setEntries(rows.current); }, []);
  const peek = useCallback((id: string) => rows.current.find(x => x.id === id), []);
  const list = useMemo(() => inOrder(entries || []), [entries]);

  // Marks that could not be saved before (no connection, page closed) are saved as soon as the list loads again.
  const ready = !!entries, trying = useRef(new Set<string>());
  useEffect(() => { (entries || []).forEach(e => { const d = readDraft(e.id); if (!d || trying.current.has(e.id)) return; trying.current.add(e.id); saveMarks(db, e.id, d).then(put).catch(() => undefined).finally(() => trying.current.delete(e.id)); }); }, [entries, db, put]);

  const save = async (row: Partial<Exam>, done: string) => {
    try { const [x] = await must((await db()).from('exam_queues').update(row).eq('id', q.id)); edits.current++; onChange(x); if (done) toast(done, 'success'); }
    catch (e: any) { console.error('ExamRun save:', e); toast(`Not changed: ${e?.message || 'try again'}`, 'error'); }
  };
  const makeup = isMakeup(q), shared: Shared = { q, list, db, toast, load, put, peek, setAsk };
  const print = () => { if (!openSheet(makeupSheet(q, list))) toast('The browser blocked the sheet. Allow pop-ups for this site, then try again.', 'error'); };
  return (<>
    <div className="em-bar"><button type="button" className="gh-home" onClick={onBack}><Icon name="back" />{q.title}</button>
      {makeup ? <><nav /><button type="button" className="gf-btn small" onClick={onEdit}>Edit</button><button type="button" className="gf-btn small" disabled={!list.length} onClick={() => downloadCsv(q, list)}>Download for Excel</button><button type="button" className="gf-btn small main" disabled={!ready} onClick={print}>Print the sheet</button></>
        : <><nav aria-label="Exam">{([['checkin', 'Check-in'], ['speaking', 'Speaking'], ['scores', 'Scores and sheet']] as const).map(([k, l]) => <button key={k} type="button" aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>{l}</button>)}</nav>
          <div className="em-proj"><span>Projector shows</span><span className="em-seg" role="group" aria-label="Projector shows">{([['clock', 'Clock'], ['speaking', 'Speaking']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={q.display_mode === k} onClick={() => save({ display_mode: k }, '')}>{l}</button>)}</span>
            <button type="button" className="gf-btn small" onClick={() => window.open(`/exam/display/${q.code}`, '_blank')}>Open projector</button></div></>}
    </div>
    {failed && <div className="em-warn em-off" role="status"><span>No connection. The list may be old. Your marks are kept on this computer until they can be saved.</span><button type="button" className="gf-link" onClick={load}>Try again</button></div>}
    <div className="gf-card" style={{ overflow: 'visible' }}>{!ready ? <div className="gf-body gf-grey">{failed ? 'The list did not load.' : 'Loading…'}</div>
      : makeup || tab === 'checkin' ? <CheckIn {...shared} save={save} />
        : tab === 'speaking' ? <Speaking {...shared} sel={sel} setSel={setSel} onScores={() => setTab('scores')} />
          : <Scores {...shared} onOpen={id => { setSel(id); setTab('speaking'); }} />}</div>
    {ask && <Question ask={ask} onClose={() => setAsk(null)} />}
  </>);
};

// ── Check-in ────────────────────────────────────────────────────────────────
const CheckIn: React.FC<Shared & { save: (row: Partial<Exam>, done: string) => Promise<void> }> = ({ q, list, db, toast, load, put, setAsk, save }) => {
  const [adding, setAdding] = useState(false), makeup = isMakeup(q), open = isOpen(q), ended = !!q.ends_at && Date.now() >= new Date(q.ends_at).getTime();
  const url = `${window.location.origin}/exam/${q.code}`, onList = (e: Entry) => (q.roster || []).some(p => same(p.name, e.name));
  const absent = (q.roster || []).filter(p => !list.some(e => same(e.name, p.name))), known = list.filter(onList).length, extra = list.length - known, news = list.filter(e => e.self_added);
  const update = async (e: Entry, row: Partial<Entry>, done: string) => {
    try { const [x] = await must((await db()).from('exam_queue_entries').update(row).eq('id', e.id)); put(x); if (done) toast(done, 'success'); }
    catch (err: any) { console.error('ExamRun update:', err); toast(`Not changed: ${err?.message || 'try again'}`, 'error'); }
  };
  const remove = (e: Entry) => { const scored = missingOf(e).length < 5 || !!e.score_notes; setAsk({ title: `Remove ${e.name}?`, text: `${scored ? 'The marks and the note are deleted too, and this cannot be undone. ' : ''}The name and the phone can then check in again.`, yes: 'Remove', red: true, onYes: async () => {
    try { await settled(e.id); await must((await db()).from('exam_queue_entries').delete().eq('id', e.id)); dropDraft(e.id); if (q.current_entry_id === e.id) await save({ current_entry_id: null }, ''); await load(); toast(`${e.name} was removed`, 'success'); }
    catch (err: any) { console.error('ExamRun remove:', err); toast(`Not removed: ${err?.message || 'try again'}`, 'error'); }
  } }); };
  const menu = (e: Entry) => <Menu label={`Options for ${e.name}`} items={[...(e.device_id ? [{ text: 'Reset phone', go: () => setAsk({ title: `Reset ${first(e.name)}’s phone?`, text: `${e.name} stays checked in. The phone can then check in one more student.`, yes: 'Reset phone', onYes: () => { update(e, { device_id: null }, 'The phone can be used again'); } }) }] : []), { text: 'Remove from this exam', red: true, go: () => remove(e) }]} />;
  return (
    <div className="em-check">
      <div className="em-qr"><span className={`em-dot ${open ? 'ok' : 'shut'}`}><i />Check-in is {open ? 'open' : 'closed'}</span>
        <p>{makeup ? `${longDay(q.starts_at || q.created_at).replace(/, \d+$/, '')}, ${hours(q)}` : !open ? (ended && q.is_open ? `It closed at ${clock(q.ends_at)}` : 'You closed it') : ended ? 'You opened it again' : q.ends_at ? `Closes by itself at ${clock(q.ends_at)}` : ''}</p>
        <div className={`q ${open ? '' : 'shut'}`}><img src={`https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(url)}`} alt="QR code for check-in" /></div>
        <strong>{q.code}</strong><p>or type this code at {window.location.host}/exam</p>
        <button type="button" className="gf-btn" onClick={() => (open ? save({ is_open: false, stay_open: false }, 'Check-in is closed') : save({ is_open: true, stay_open: ended }, 'Check-in is open again'))}>{open ? 'Close check-in now' : 'Open check-in again'}</button></div>
      <div className="em-in">
        <div className="em-inhead"><h1>{makeup ? `${list.length} student${list.length === 1 ? '' : 's'} checked in` : `${known} of ${q.roster?.length || 0} checked in`}{!makeup && extra > 0 && <small>and {extra} not on your list</small>}</h1><button type="button" className="gf-btn small" onClick={() => setAdding(true)}>Add a student</button></div>
        {news.map(e => <div className="em-warn" key={e.id}><span><b>{e.name}</b> is not on your list. {e.session_label}</span><button type="button" className="gf-btn small" onClick={() => remove(e)}>Remove</button><button type="button" className="gf-btn small main" onClick={() => update(e, { self_added: false }, `${e.name} was accepted`)}>Accept</button></div>)}
        {!list.length ? <p className="em-none">{makeup ? 'Nobody yet. Students scan the code, then add their name, level and period.' : 'Nobody yet. Students scan the code and tap their name.'}</p>
          : makeup ? <table className="em-table"><thead><tr><th style={{ width: '7%' }}>#</th><th style={{ width: '34%' }}>Student</th><th style={{ width: '20%' }}>Level</th><th style={{ width: '15%' }}>Period</th><th style={{ width: '16%' }}>Checked in</th><th><span style={{ position: 'absolute', clip: 'rect(0 0 0 0)' }}>Options</span></th></tr></thead><tbody>{list.map((e, i) => <tr key={e.id}><td>{i + 1}</td><td><b>{e.name.toUpperCase()}</b></td><td>{e.level}</td><td>{e.period}</td><td>{clock(e.joined_at)}</td><td className="r">{menu(e)}</td></tr>)}</tbody></table>
            : <div className="em-people">{list.map((e, i) => <div key={e.id}><span className="no">{i + 1}</span><b>{e.name}</b><small>{clock(e.joined_at)}</small>{menu(e)}</div>)}</div>}
        {!makeup && absent.length > 0 && <div className="em-away">Not here yet<p>{absent.map(p => p.name).join(', ')}</p></div>}
      </div>
      {adding && <AddStudent q={q} list={list} absent={absent.map(p => p.name)} db={db} onClose={() => setAdding(false)} onDone={async n => { setAdding(false); await load(); toast(`${n} was added`, 'success'); }} />}
    </div>
  );
};

const AddStudent: React.FC<{ q: Exam; list: Entry[]; absent: string[]; db: () => Promise<any>; onClose: () => void; onDone: (name: string) => void }> = ({ q, list, absent, db, onClose, onDone }) => {
  const makeup = isMakeup(q), secs = sectionsOf(q);
  const [pick, setPick] = useState(''), [name, setName] = useState(''), [section, setSection] = useState(''), [level, setLevel] = useState(''), [period, setPeriod] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const add = async () => {
    const typed = (pick || name).trim().replace(/\s+/g, ' '), known = (q.roster || []).find(p => same(p.name, typed)), n = known?.name || (makeup ? typed.toUpperCase() : typed), s = known?.session || section;
    if (!n) { setError(absent.length ? 'Choose a student or write a name.' : 'Write the name.'); return; }
    if (list.some(e => same(e.name, n))) { setError(`${n} is already checked in.`); return; }
    if (makeup && (!level || !period)) { setError('Choose the level and the period.'); return; }
    if (!makeup && !s && secs.length) { setError('Choose the section.'); return; }
    setBusy(true);
    try { await must((await db()).from('exam_queue_entries').insert([{ queue_id: q.id, name: n, session_label: makeup ? null : s || null, status: 'waiting', self_added: false, ...(makeup ? { level, period } : {}) }])); onDone(n); }
    catch (e: any) { console.error('ExamRun add:', e); setError(e?.code === '23505' ? `${n} is already checked in.` : `Not added: ${e?.message || 'try again'}`); setBusy(false); }
  };
  return <Dialog label="Add a student" onClose={onClose}><form onSubmit={e => { e.preventDefault(); add(); }}><h2>Add a student</h2>
    {absent.length > 0 && <label className="gf-label">From your list<select className="gf-in" data-first value={pick} onChange={e => { setPick(e.target.value); setError(''); }}><option value="">Someone else</option>{absent.map(n => <option key={n}>{n}</option>)}</select></label>}
    {!pick && <><label className="gf-label">Full name<input className="gf-in" value={name} maxLength={100} autoComplete="off" onChange={e => { setName(e.target.value); setError(''); }} /></label>
      {!makeup && secs.length > 0 && <label className="gf-label">Section<select className="gf-in" value={section} onChange={e => { setSection(e.target.value); setError(''); }}><option value="">Choose</option>{secs.map(s => <option key={s}>{s}</option>)}</select></label>}
      {makeup && <div className="em-two"><label className="gf-label">Level<select className="gf-in" value={level} onChange={e => { setLevel(e.target.value); setError(''); }}><option value="">Choose</option>{(LEVEL_OPTIONS as readonly string[]).map(l => <option key={l} value={l.replace(/^Level /, '')}>{l}</option>)}</select></label><label className="gf-label">Period<select className="gf-in" value={period} onChange={e => { setPeriod(e.target.value); setError(''); }}><option value="">Choose</option>{PERIODS.map(p => <option key={p}>{p}</option>)}</select></label></div>}</>}
    {error && <p className="em-err" role="alert">{error}</p>}<div className="em-btns"><button type="button" className="gf-btn" onClick={onClose}>Cancel</button><button type="submit" className="gf-btn main" disabled={busy}>{busy ? 'Adding…' : 'Add'}</button></div></form></Dialog>;
};

// ── Speaking ────────────────────────────────────────────────────────────────
const Speaking: React.FC<Shared & { sel: string | null; setSel: (id: string | null) => void; onScores: () => void }> = ({ q, list, db, toast, load, put, peek, setAsk, sel, setSel, onScores }) => {
  const [busy, setBusy] = useState(false), [sum, setSum] = useState('–');
  const queue = list.filter(e => e.status !== 'no_show'), away = list.filter(e => e.status === 'no_show'), waiting = list.filter(e => e.status === 'waiting'), now = list.find(e => e.status === 'speaking') || null;
  const cur = list.find(e => e.id === sel) || now || waiting[0] || null, next = waiting.find(e => e.id !== cur?.id || !!now) || null;
  const marker = useRef<{ flush: () => Promise<boolean> } | null>(null);

  /** Ends the current student's turn and calls the next one. Everything is saved together. */
  const turnTo = async (id: string | null, previous: 'done' | 'no_show') => {
    setBusy(true);
    try {
      const { error } = await (await db()).rpc('exam_set_speaker', { p_queue: q.id, p_entry: id, p_previous: previous });
      if (error) throw error;
      setSel(null); watch.reset(); await load();
    } catch (e: any) { console.error('ExamRun call:', e); toast(/exam_set_speaker|schema cache/.test(e?.message || '') ? 'Please run the database step in Supabase first.' : `Not changed: ${e?.message || 'try again'}`, 'error'); } finally { setBusy(false); }
  };
  const call = async (id: string | null) => {
    if (busy) return;
    setBusy(true);
    const ok = !marker.current || await marker.current.flush();
    setBusy(false);
    if (!ok) return;
    if (now) await settled(now.id);
    const e = now ? peek(now.id) || null : null, miss = e ? missingOf(e) : [];
    if (e && miss.length) setAsk({ title: miss.length === 5 ? `${first(e.name)} has no marks yet` : `${miss.map(s => s.name).join(', ')} ${miss.length === 1 ? 'has' : 'have'} no mark`, text: 'You can also add marks later. An empty mark is never counted as 0.', yes: 'Finish anyway', no: 'Go back', onYes: () => { turnTo(id, 'done'); } });
    else await turnTo(id, 'done');
  };
  const update = async (e: Entry, row: Partial<Entry>) => {
    setBusy(true);
    try { const [x] = await must((await db()).from('exam_queue_entries').update(row).eq('id', e.id)); put(x); setSel(null); }
    catch (err: any) { console.error('ExamRun update:', err); toast(`Not changed: ${err?.message || 'try again'}`, 'error'); } finally { setBusy(false); }
  };
  const tag = (e: Entry) => { const t = totalOf(e); return e.status === 'speaking' ? <small className="now">Now</small> : e.status === 'no_show' ? <small>Not here</small> : t !== null ? <small className="ok">{tidy(t)}</small> : e.status === 'done' ? <small>{missingOf(e).length === 5 ? 'No score' : 'Missing'}</small> : e.self_added ? <small>Not on list</small> : null; };
  const item = (e: Entry, n: number | '') => <button key={e.id} type="button" className={`em-stu ${e.status === 'done' || e.status === 'no_show' ? 'dim' : ''}`} aria-pressed={cur?.id === e.id} onClick={() => setSel(e.id)}><span className="no">{n}</span><span className="n">{e.name}</span>{tag(e)}</button>;
  const state = cur && (cur.status === 'speaking' ? ['#08764F', 'Speaking now'] : cur.status === 'waiting' ? ['#565D78', cur.id === waiting[0]?.id ? 'Next in the queue' : 'Waiting'] : cur.status === 'done' ? ['#565D78', 'Finished'] : ['#7A4A00', 'Not here']);
  const end = !cur ? null : cur.status === 'speaking' ? <button type="button" className="gf-btn main" disabled={busy} onClick={() => call(waiting[0]?.id || null)}>{waiting.length ? 'Finish and call next' : 'Finish'}</button>
    : cur.status === 'waiting' ? <button type="button" className="gf-btn main" disabled={busy} onClick={() => call(cur.id)}>{now ? `Finish ${first(now.name)}, call ${first(cur.name)}` : `Call ${first(cur.name)}`}</button>
      : cur.status === 'done' && !now && waiting.length ? <button type="button" className="gf-btn main" disabled={busy} onClick={() => call(waiting[0].id)}>Call {first(waiting[0].name)}</button> : null;
  return (
    <div className="em-speak">
      <div className="em-queue"><p><span>In order of check-in</span><span>{queue.filter(e => e.status === 'done').length} of {queue.length}</span></p><div className="em-qlist"><div>{queue.map((e, i) => item(e, i + 1))}{away.map(e => item(e, ''))}{!list.length && <span className="gf-grey" style={{ padding: '0 14px' }}>Nobody has checked in yet.</span>}</div></div></div>
      {cur && state ? <div className="em-mid">
        <div className="em-who"><div><span style={{ color: state[0], fontSize: 15, fontWeight: 600 }}>{state[1]}</span><h1>{cur.name}</h1><span className="gf-grey">{cur.session_label}</span></div>
          <span>{now && cur.id !== now.id && <button type="button" className="gf-btn small" onClick={() => setSel(null)}>Back to {first(now.name)}</button>}
            {cur.status === 'speaking' && <button type="button" className="gf-btn small" disabled={busy} onClick={async () => { if (!marker.current || await marker.current.flush()) turnTo(null, 'no_show'); }}>Not here</button>}
            {cur.status === 'waiting' && <button type="button" className="gf-btn small" disabled={busy} onClick={() => update(cur, { status: 'no_show' })}>Not here</button>}
            {cur.status === 'done' && !now && <button type="button" className="gf-btn small" disabled={busy} onClick={() => call(cur.id)}>Call again</button>}</span></div>
        {cur.status === 'no_show' ? <><p style={{ margin: 0 }}>{first(cur.name)} was not in the room. If the student arrives, put the name back at the end of the queue.</p><div className="em-end"><button type="button" className="gf-btn main" disabled={busy} onClick={() => update(cur, { status: 'waiting', queue_at: lastPlace(list) })}>Put back in the queue</button></div></>
          : <Marker key={cur.id} ref={marker} e={cur} max={perSkill(q)} db={db} onSaved={put} onSum={setSum} end={end} />}
      </div> : <div className="em-mid"><div style={{ margin: 'auto', textAlign: 'center' }}><h1>{queue.length ? 'Everyone has finished' : 'Nobody to call yet'}</h1><p className="gf-grey" style={{ margin: '8px 0 20px' }}>{queue.length ? 'You can check the scores and print the sheet.' : 'Students appear here when they check in.'}</p>{queue.length > 0 && <button type="button" className="gf-btn main" onClick={onScores}>See the scores</button>}</div></div>}
      <div className="em-side">{cur && cur.status !== 'no_show' && <div><span className="big">{sum}</span>out of {q.speaking_total}</div>}<Timer />{next && <div>Next<span className="nx">{next.name}</span>{next.session_label}</div>}</div>
    </div>
  );
};

/** The five marks and the note. They save by themselves. */
const Marker = React.forwardRef<{ flush: () => Promise<boolean> }, { e: Entry; max: number; db: () => Promise<any>; onSaved: (e: Entry) => void; onSum: (t: string) => void; end: React.ReactNode }>(({ e, max, db, onSaved, onSum, end }, ref) => {
  const [text, setText] = useState<string[]>(() => { const d = readDraft(e.id); return SKILLS.map((s, i) => { const v = d ? d.marks[i] : e[s.key]; return v === null || v === undefined ? '' : tidy(Number(v)); }); });
  const [note, setNote] = useState(() => readDraft(e.id)?.note ?? e.score_notes ?? ''), [state, setState] = useState<'' | 'saving' | 'saved' | 'failed'>('');
  const marks = text.map(t => readMark(t, max)), bad = marks.map(m => Number.isNaN(m as number)), wrong = bad.some(Boolean), missing = SKILLS.filter((_, i) => marks[i] === null);
  // A mark that is not possible is kept out, so the other marks are still saved.
  const d0: Draft = { marks: marks.map((m, i) => (bad[i] ? null : m)), note }, now = useRef({ d: d0, wrong }); now.current = { d: d0, wrong };
  const dirty = useRef(!!readDraft(e.id)), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), alive = useRef(true), told = useRef(onSaved); told.current = onSaved;
  const seen = useRef({ text, note });
  const go = useRef<() => Promise<boolean>>(async () => true);
  go.current = async () => {
    clearTimeout(timer.current);
    if (!dirty.current) return !now.current.wrong;
    const d = now.current.d; dirty.current = false; if (alive.current) setState('saving');
    try { told.current(await saveMarks(db, e.id, d)); if (alive.current && !dirty.current) setState('saved'); return dirty.current ? go.current() : !now.current.wrong; }
    catch (err) { console.error('ExamRun marks:', err); dirty.current = true; if (alive.current) { setState('failed'); timer.current = setTimeout(() => go.current(), 5000); } return false; }
  };
  React.useImperativeHandle(ref, () => ({ flush: () => go.current() }), []);
  useEffect(() => {
    if (seen.current.text === text && seen.current.note === note) { if (dirty.current) go.current(); return; }   // just opened, nothing typed
    seen.current = { text, note };
    dirty.current = true; keepDraft(e.id, now.current.d); setState('saving');
    clearTimeout(timer.current); timer.current = setTimeout(() => go.current(), 600);
  }, [text, note, e.id]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; go.current(); }; }, []);
  const set = (i: number, v: string) => setText(l => l.map((x, n) => (n === i ? v : x)));
  const step = (i: number, by: number) => { const m = marks[i], v = m === null || Number.isNaN(m) ? 0 : m; set(i, tidy(Math.min(max, Math.max(0, Math.round((v + by) * 2) / 2)))); };
  const sum = marks.reduce<number>((n, m) => n + (m === null || Number.isNaN(m) ? 0 : m), 0);
  const total = missing.length === 5 ? '–' : tidy(sum), say = useRef(onSum); say.current = onSum;
  useEffect(() => { say.current(total); }, [total]);
  const msg = wrong ? ['bad', `Write a number from 0 to ${tidy(max)}`] : state === 'failed' ? ['bad', 'Not saved yet. Kept on this computer, trying again.'] : missing.length && missing.length < 5 ? ['warn', `${missing.map(s => s.name).join(', ')} ${missing.length === 1 ? 'has' : 'have'} no mark yet`] : state === 'saving' ? ['', 'Saving…'] : missing.length < 5 && (state === 'saved' || !dirty.current) ? ['ok', 'Saved'] : ['', ''];
  return (<>
    {SKILLS.map((s, i) => <div key={s.key} className={`em-mark ${bad[i] ? 'bad' : ''}`}><label htmlFor={`mark-${s.key}`}>{s.name}</label><button type="button" aria-label={`Less for ${s.name}`} disabled={marks[i] === 0} onClick={() => step(i, -0.5)}>−</button>
      <input id={`mark-${s.key}`} inputMode="decimal" autoComplete="off" value={text[i]} maxLength={5} aria-invalid={bad[i]} onFocus={x => x.target.select()} onChange={x => set(i, x.target.value)} onKeyDown={x => { if (x.key === 'Enter') { x.preventDefault(); (document.getElementById(i < 4 ? `mark-${SKILLS[i + 1].key}` : 'mark-note'))?.focus(); } }} />
      <button type="button" aria-label={`More for ${s.name}`} disabled={marks[i] === max} onClick={() => step(i, 0.5)}>+</button><span>/ {tidy(max)}</span></div>)}
    <label className="em-note"><span className="gf-label">Private note</span><textarea id="mark-note" value={note} maxLength={1000} onChange={x => setNote(x.target.value)} /></label>
    <div className="em-end"><span className={`gf-msg ${msg[0]}`} aria-live="polite">{msg[1]}</span>{end}</div>
  </>);
});

// ── The timer. It follows the real clock, so it stays right when you look at another tab. ──
const watch = { len: 120, left: 120, until: 0, rang: false, audio: null as AudioContext | null, reset() { this.left = this.len; this.until = 0; this.rang = false; } };
const ring = () => { const c = watch.audio; if (!c) return; [0, 0.22, 0.44].forEach(d => { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + d; o.frequency.value = 784; o.connect(g); g.connect(c.destination); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.25, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18); o.start(t); o.stop(t + 0.2); }); };
const Timer: React.FC = () => {
  const [, tick] = useState(0), again = () => tick(n => n + 1);
  const left = watch.until ? Math.max(0, Math.ceil((watch.until - Date.now()) / 1000)) : watch.left, over = left === 0;
  useEffect(() => { const t = setInterval(() => { if (watch.until && Date.now() >= watch.until && !watch.rang) { watch.rang = true; if (Date.now() - watch.until < 3000) ring(); } again(); }, 250); return () => clearInterval(t); }, []);
  const start = () => { try { watch.audio = watch.audio || new AudioContext(); watch.audio.resume(); } catch { /* no sound */ } if (over) watch.reset(); watch.until = Date.now() + watch.left * 1000; again(); };
  const pause = () => { watch.left = left; watch.until = 0; again(); }, running = !!watch.until && !over;
  return <div>Timer<span className={`big ${over ? 'over' : ''}`} role="timer">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>{over && <b style={{ color: '#B42318' }}>Time is up</b>}
    <div className="em-len" role="group" aria-label="Length">{[2, 3, 4].map(m => <button key={m} type="button" aria-pressed={watch.len === m * 60} onClick={() => { watch.len = m * 60; watch.reset(); again(); }}>{m} min</button>)}</div>
    <div style={{ display: 'flex', gap: 8 }}><button type="button" className="gf-btn" onClick={running ? pause : start}>{running ? 'Pause' : over || watch.left === watch.len ? 'Start' : 'Continue'}</button>{(watch.until > 0 || watch.left !== watch.len) && <button type="button" className="gf-btn" onClick={() => { watch.reset(); again(); }}>Reset</button>}</div></div>;
};

// ── Scores and sheet ────────────────────────────────────────────────────────
const TERM = 'll_exam_term';
const Scores: React.FC<Shared & { onOpen: (id: string) => void }> = ({ q, list, db, toast, onOpen }) => {
  const [sending, setSending] = useState(false), [sent, setSent] = useState(() => readSent(q.id));
  const full = list.filter(e => e.status !== 'no_show' && totalOf(e) !== null), gone = full.filter(e => sent && sent.scores[e.id] !== undefined), changed = gone.filter(e => sent?.scores[e.id] !== totalOf(e)), allSent = !!gone.length && gone.length === full.length && !changed.length;
  const here = list.filter(e => e.status !== 'no_show'), miss = here.filter(e => missingOf(e).length), pages = sheetSections(q, list).length;
  const [term, setTerm] = useState(() => { try { return localStorage.getItem(TERM) || ''; } catch { return ''; } });
  const html = useMemo(() => classSheet(q, list, term, false), [q, list, term]);
  const names = miss.map(e => e.name);
  return (
    <div className="em-fin">
      <div><div className="em-inhead"><h1>Speaking scores</h1><button type="button" className="gf-btn small" disabled={!list.length} onClick={() => downloadCsv(q, list)}>Download for Excel</button><button type="button" className={`gf-btn small ${allSent ? '' : 'main'}`} disabled={miss.length === here.length} onClick={() => setSending(true)}>{allSent ? 'Send again' : 'Send to Grading'}</button></div>
        {sent && gone.length > 0 && <div className="em-sent" role="status"><Icon name="check" /><span><b>{gone.length === full.length ? (full.length === 1 ? 'The score was sent to Grading' : `All ${full.length} scores were sent to Grading`) : `${gone.length} of ${full.length} scores were sent to Grading`}</b><br />{sent.test}, {sent.cls.level}, {sent.term}</span></div>}
        {changed.length > 0 && <div className="em-warn" style={{ marginBottom: 8 }}><span>Changed after you sent {changed.length === 1 ? 'it' : 'them'}: {changed.map(e => e.name).join(', ')}</span></div>}
        {miss.length > 0 && <div className="em-warn"><span>{names.length > 3 ? `${names.length} students have` : `${names.join(' and ')} ${names.length === 1 ? 'has' : 'have'}`} no full score yet.</span></div>}
        {!here.length ? <p className="em-none">The scores appear here when students have checked in.</p> : <table className="em-table scores"><thead><tr><th style={{ width: '29%' }}>Student</th><th style={{ width: '15%' }}>Section</th>{SKILLS.map(s => <th key={s.key} className="r">{s.short}</th>)}<th className="r" style={{ width: '10%' }}>Total</th></tr></thead>
          <tbody>{here.map(e => { const t = totalOf(e); return <tr key={e.id} onClick={() => onOpen(e.id)}><td><button type="button" className="who">{e.name}</button></td><td>{(e.session_label || '').replace(/^Section /, '')}</td>{SKILLS.map(s => <td key={s.key} className="r">{e[s.key] === null ? '–' : tidy(Number(e[s.key]))}</td>)}<td className="r">{t === null ? <span className="miss">Add</span> : <b style={{ fontWeight: 700 }}>{tidy(t)}</b>}</td></tr>; })}</tbody></table>}</div>
      <div className="em-sheet"><h2>Sign-in sheet</h2><label className="em-term">Term<input className="gf-in" value={term} maxLength={40} placeholder="Winter 2027" onChange={e => { setTerm(e.target.value); try { localStorage.setItem(TERM, e.target.value); } catch { /* only this time */ } }} /></label>
        <div className="em-paper"><iframe title="The sign-in sheet" srcDoc={html} tabIndex={-1} /></div><p>{pages === 1 ? 'One section' : `${pages} sections, each on its own page`}</p>
        <button type="button" className="gf-btn" disabled={!list.length && !q.roster?.length} onClick={() => { if (!openSheet(classSheet(q, list, term, true))) toast('The browser blocked the sheet. Allow pop-ups for this site, then try again.', 'error'); }}>Print the sheet</button></div>
      {sending && <SendToGrading q={q} list={list} db={db} toast={toast} onClose={() => setSending(false)} onSent={setSent} />}
    </div>
  );
};
