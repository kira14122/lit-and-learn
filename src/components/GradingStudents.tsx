// GradingStudents.tsx
// Students: the list, editing one student, adding one or many, archiving, and
// moving a class to another level. The same student records as before.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LEVELS, TIMES, isEmail, parseScore, classFields, sameName, termOf, tidyName } from './gradingFlowHelpers';
import { byStudent, clsLabel, recOf, savedClass, type Cls } from './gradingClasses';
import { allRows, savesDone } from './gradingData';
import { Icon } from './gradingHomeUi';
import { Over } from './GradingResults';

interface Common {
  students: any[]; setStudents: React.Dispatch<React.SetStateAction<any[]>>;
  showToast: (t: string, ty: 'success' | 'error') => void;
  db: () => Promise<any>;
}
const bare = (n: any) => String(n || '').toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();   // "Dr. Chouit" is "Dr Chouit"
const mailOf = (s: any) => (isEmail(s.email) ? String(s.email).trim() : '');
const noMail = () => `no-email-${crypto.randomUUID().slice(0, 8)}`;      // the database wants a different text for each student
const byName = (a: any, b: any) => String(a.full_name || '').localeCompare(String(b.full_name || ''));
const classOf = (s: any): Cls | null => (s.course_level && s.class_time ? { level: s.course_level, time: s.class_time } : null);
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const count = (n: number) => `${n} student${n === 1 ? '' : 's'}`;
const opts = (list: string[], now: string) => (list.includes(now) ? list : [now, ...list]).map(o => <option key={o} value={o}>{o || 'Choose'}</option>);

/** Before anyone changes class: their older grades are linked to the class they are in now, so past results stay there. */
const keepClass = async (sb: any, who: any[]) => {
  const list = who.filter(classOf);
  if (!list.length) return;
  await savesDone();
  const rows = await allRows((a, b) => sb.from('student_grades').select('id,user_id,score').in('user_id', list.map(s => s.id)).order('id', { ascending: true }).range(a, b));
  const todo = rows.filter(r => parseScore(r) && !savedClass(r));
  for (let i = 0; i < todo.length; i += 6) {
    const done = await Promise.all(todo.slice(i, i + 6).map(r => sb.from('student_grades')
      .update({ score: JSON.stringify({ ...parseScore(r), ...classFields(classOf(list.find(s => s.id === r.user_id))) }) }).eq('id', r.id).eq('score', r.score).select('id')));
    if (done.some((d: any) => d.error || !d.data?.length)) throw new Error('the older grades could not be linked to their class. Nobody was moved. Please try again');
  }
};

/** Names in the attendance list of this class time that are not here yet. */
const useAttendance = (db: Common['db'], time: string, students: any[]): string[] => {
  const [list, setList] = useState<{ time: string; names: string[] }>({ time: '', names: [] });
  const type = ({ 'Morning Class': 'weekday', 'Weekend Class': 'weekend' } as Record<string, string>)[time];
  useEffect(() => {
    let off = false;
    if (type) (async () => {
      try {
        const { data, error } = await (await db()).from('attendance_students').select('name').eq('class_type', type).eq('active', true);
        if (error) throw error;
        if (!off) setList({ time, names: (data || []).map((r: any) => String(r.name || '').trim()).filter(Boolean) });
      } catch (e) { console.error('GradingStudents attendance:', e); }
    })();
    return () => { off = true; };
  }, [db, type, time]);
  return useMemo(() => (list.time !== time ? [] : list.names.filter(n => !students.some(s => sameName(n, [{ name: String(s.full_name || '') }])))), [list, time, students]);
};

// ── The list ────────────────────────────────────────────────────────────────
export const Students: React.FC<Common & { cls: Cls | null; openId?: string; onResults: (s: any) => void; onChanged: () => void }> = ({ students, setStudents, showToast, db, cls, openId, onResults, onChanged }) => {
  const first = openId ? students.find(s => s.id === openId) : null;
  const [arch, setArch] = useState(first?.is_archived === true);
  const [level, setLevel] = useState<string>(first ? first.course_level || '' : cls?.level || ''), [time, setTime] = useState<string>(first ? first.class_time || '' : cls?.time || '');
  const [q, setQ] = useState(''), [sel, setSel] = useState<string | null>(first?.id || null);
  const [form, setForm] = useState<{ name: string; email: string; level: string; time: string } | null>(null);
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [saved, setSaved] = useState(false);
  const [adding, setAdding] = useState<string[] | null>(null), [moving, setMoving] = useState(false), [asking, setAsking] = useState<number | null>(null);
  const missing = useAttendance(db, time, students);

  const inClass = students.filter(s => (!level || s.course_level === level) && (!time || s.class_time === time));
  const isOld = (s: any) => s.is_archived === true, active = inClass.filter(s => !isOld(s)).sort(byName), old = inClass.filter(isOld).sort(byName);
  // A search looks in every class.
  const word = q.trim().toLowerCase();
  const rows = word ? students.filter(s => isOld(s) === arch && `${s.full_name || ''} ${mailOf(s)}`.toLowerCase().includes(word)).sort(byName) : arch ? old : active;
  const cur = students.find(s => s.id === sel) || null;
  const was = cur && { name: String(cur.full_name || ''), email: mailOf(cur), level: String(cur.course_level || ''), time: String(cur.class_time || '') };
  const f = form || was, dirty = !!form && !!was && (form.name.trim() !== was.name.trim() || form.email.trim() !== was.email || form.level !== was.level || form.time !== was.time);
  const set = (p: Partial<NonNullable<typeof form>>) => { if (f) { setForm({ ...f, ...p }); setError(''); setSaved(false); } };
  /** Typed changes are never lost by a click somewhere else. */
  const leave = (then: () => void) => { if (busy) return; if (dirty) { setError('Save your changes first, or press Cancel.'); return; } setForm(null); setError(''); setSaved(false); then(); };
  const patch = (ids: string[], p: any) => setStudents(all => all.map(s => (ids.includes(s.id) ? { ...s, ...p } : s)));
  const usedBy = (email: string, not: string) => { const s = students.find(x => x.id !== not && same(mailOf(x), email)); return s ? `This email address already belongs to ${s.full_name}${isOld(s) ? ' (archived)' : ''}.` : 'This email address already belongs to another account on the site.'; };

  const save = async () => {
    if (!cur || !form || !was || !dirty || busy) return;
    const name = form.name.trim(), email = form.email.trim();
    if (!name) { setError('Enter the name.'); return; }
    if (email && !isEmail(email)) { setError('This email address is not complete.'); return; }
    if (email && students.some(x => x.id !== cur.id && same(mailOf(x), email))) { setError(usedBy(email, cur.id)); return; }
    setBusy(true); setError('');
    try {
      const sb = await db(), moved = form.level !== was.level || form.time !== was.time;
      if (moved) await keepClass(sb, [cur]);
      const p: any = {};
      if (name !== was.name) p.full_name = name;
      if (email !== was.email) p.email = email || noMail();
      if (moved) { p.course_level = form.level; p.class_time = form.time; }
      const { data, error: e } = await sb.from('profiles').update(p).eq('id', cur.id).select('id');
      if (e) throw e;
      if (!data?.length) throw new Error('refresh the page and try again');
      patch([cur.id], p); setForm(null); setSaved(true); showToast('Saved', 'success');
      if (moved) { setLevel(form.level); setTime(form.time); onChanged(); }
    } catch (e: any) { console.error('GradingStudents save:', e); setError(e?.code === '23505' ? usedBy(email, cur.id) : `Not saved: ${e?.message || 'try again'}.`); } finally { setBusy(false); }
  };
  const archive = async (on: boolean) => {
    if (!cur || busy) return;
    setBusy(true); setError('');
    try {
      const { data, error: e } = await (await db()).from('profiles').update({ is_archived: on }).eq('id', cur.id).select('id');
      if (e) throw e;
      if (!data?.length) throw new Error('refresh the page and try again');
      patch([cur.id], { is_archived: on }); setSel(null); setForm(null); showToast(`${cur.full_name} ${on ? 'archived' : 'restored'}`, 'success');
    } catch (e: any) { console.error('GradingStudents archive:', e); setError(`Not done: ${e?.message || 'try again'}.`); } finally { setBusy(false); }
  };
  const askDelete = async () => {
    if (!cur || busy) return;
    setBusy(true); setError('');
    try {
      const { data, error: e } = await (await db()).from('student_grades').select('id').eq('user_id', cur.id);
      if (e) throw e;
      setAsking((data || []).length);
    } catch (e: any) { setError(`Could not check the grades: ${e?.message || 'try again'}.`); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!cur || busy) return;
    setBusy(true);
    try {
      const sb = await db(), g = await sb.from('student_grades').delete().eq('user_id', cur.id);
      if (g.error) throw g.error;
      const r = await sb.from('progress_reports').delete().eq('student_id', cur.id);
      if (r.error) throw r.error;
      const p = await sb.from('profiles').delete().eq('id', cur.id).select('id');
      if (p.error) throw p.error;
      if (!p.data?.length) throw new Error('refresh the page and try again');
      setStudents(all => all.filter(s => s.id !== cur.id)); setSel(null); setForm(null); showToast(`${cur.full_name} deleted`, 'success');
    } catch (e: any) { console.error('GradingStudents delete:', e); setError(`Not deleted: ${e?.message || 'try again'}.`); } finally { setBusy(false); setAsking(null); onChanged(); }
  };

  if (adding) return <AddStudents students={students} setStudents={setStudents} showToast={showToast} db={db} names={adding} cls={{ level: level || cls?.level || 'Level 4', time: time || cls?.time || 'Morning Class' }}
    onClose={c => { setAdding(null); if (c) { setLevel(c.level); setTime(c.time); setArch(false); setQ(''); } }} />;
  const here: Cls | null = level && time ? { level, time } : null;
  return (
    <div className="gf-card">
      <div className="gh-filters" style={{ paddingBottom: 14 }}>
        <span className="gs-find"><Icon name="search" size={18} /><input aria-label="Search students" placeholder="Search by name or email" value={q} onChange={e => { const v = e.target.value; leave(() => { setQ(v); setSel(null); }); }} autoComplete="off" /></span>
        <span className="gh-sel"><select aria-label="Level" value={level} onChange={e => { const v = e.target.value; leave(() => { setLevel(v); setSel(null); }); }}><option value="">All levels</option>{opts(LEVELS, level || LEVELS[0])}</select>
          <select aria-label="Class time" value={time} onChange={e => { const v = e.target.value; leave(() => { setTime(v); setSel(null); }); }}><option value="">All times</option>{opts(TIMES, time || TIMES[0])}</select></span>
        <span style={{ flex: 1 }} />
        {here && !arch && !word && active.length > 0 && <button type="button" className="gf-btn" onClick={() => leave(() => setMoving(true))}>Move class</button>}
        <button type="button" className="gf-btn main" onClick={() => leave(() => setAdding([]))}><Icon name="plus" size={18} />Add students</button>
      </div>
      <div className="gs-tabs">{([['Active', false, active.length], ['Archived', true, old.length]] as const).map(([l, a, n]) => <button key={l} type="button" aria-pressed={arch === a} onClick={() => leave(() => { setArch(a); setSel(null); })}>{l} <span>{n}</span></button>)}
        {!arch && !word && missing.length > 0 && <button type="button" className="gs-att" onClick={() => leave(() => setAdding(missing))}>Add {missing.length} from Attendance</button>}</div>
      <div className={`gs-body${cur ? ' open' : ''}`}>
        <section aria-label="Students" className={`gs-list${here && !word ? ' one' : ''}`}>
          <div className="gs-row gs-head"><span>Name</span><span>Email</span><span>Class</span><span /></div>
          {rows.map(s => { const c = classOf(s), m = mailOf(s); return (
            <button key={s.id} type="button" className="gs-row" aria-pressed={s.id === sel} onClick={() => { if (s.id !== sel) leave(() => setSel(s.id)); }}><b>{s.full_name || 'No name'}</b><span style={m ? undefined : { color: '#8A5300' }}>{m.toLowerCase() || 'No email address'}</span><span>{c ? clsLabel(c) : 'No class'}</span><Icon name="next" size={18} /></button>); })}
          {!rows.length && <p className="gf-grey" style={{ padding: '22px 12px' }}>{word ? `Nobody found in ${arch ? 'Archived' : 'Active'}.` : arch ? 'Nobody is archived here.' : 'No students here yet.'}</p>}
        </section>
        {cur && f && <form className="gs-side" aria-label="Details" onSubmit={e => { e.preventDefault(); save(); }}>
          <div className="gs-title"><h2>{cur.full_name || 'No name'}</h2><button type="button" className="gs-x" aria-label="Close" onClick={() => leave(() => setSel(null))}><Icon name="close" size={16} /></button></div>
          <button type="button" className="gf-link" style={{ alignSelf: 'flex-start' }} onClick={() => leave(() => onResults(cur))}>See results</button>
          <label className="gf-label">Full name<input className="gf-in" value={f.name} onChange={e => set({ name: e.target.value })} autoComplete="off" /></label>
          <label className="gf-label">Email<input className="gf-in" value={f.email} onChange={e => set({ email: e.target.value })} autoComplete="off" /></label>
          <div className="gs-two"><label className="gf-label">Level<select className="gf-in" value={f.level} onChange={e => set({ level: e.target.value })}>{opts(LEVELS, f.level)}</select></label>
            <label className="gf-label">Class time<select className="gf-in" value={f.time} onChange={e => set({ time: e.target.value })}>{opts(TIMES, f.time)}</select></label></div>
          {error && <p role="alert" className="gs-err">{error}</p>}
          <div className="gs-save">{dirty && <button type="button" className="gf-btn" disabled={busy} onClick={() => { setForm(null); setError(''); }}>Cancel</button>}
            <button type="submit" className={`gf-btn ${dirty ? 'main' : saved ? 'ok' : ''}`} disabled={!dirty || busy}>{busy ? 'Working…' : saved && !dirty ? 'Saved' : 'Save changes'}</button></div>
          <div className="gs-ends"><button type="button" className="gf-link" style={{ color: '#14182F' }} disabled={busy} onClick={() => leave(() => archive(!isOld(cur)))}>{isOld(cur) ? 'Restore student' : 'Archive student'}</button>
            <button type="button" className="gf-link red" disabled={busy} onClick={() => leave(askDelete)}>Delete student</button></div>
        </form>}
      </div>
      {asking !== null && cur && <Over label="Delete student" onClose={() => { if (!busy) setAsking(null); }}>
        <h2>Delete {cur.full_name}?</h2>
        <p style={{ margin: '10px 0 0' }}>{asking ? `This also deletes ${asking} grade${asking === 1 ? '' : 's'}, from every term. ` : ''}Progress reports are deleted too. This cannot be undone. To keep the record, archive the student instead.</p>
        <div className="gs-btns"><button type="button" className="gf-btn" disabled={busy} onClick={() => setAsking(null)}>Cancel</button><button type="button" className="gf-btn red" disabled={busy} onClick={remove}>{busy ? 'Deleting…' : 'Delete student'}</button></div>
      </Over>}
      {moving && here && <MoveClass from={here} people={active} db={db} onClose={() => setMoving(false)}
        onMoved={(ids, to) => { patch(ids, { course_level: to.level, class_time: to.time }); setMoving(false); setLevel(to.level); setTime(to.time); setSel(null); showToast(`${count(ids.length)} moved to ${clsLabel(to)}`, 'success'); onChanged(); }} />}
    </div>
  );
};

// ── Move a class ────────────────────────────────────────────────────────────
const MoveClass: React.FC<{ from: Cls; people: any[]; db: Common['db']; onClose: () => void; onMoved: (ids: string[], to: Cls) => void }> = ({ from, people, db, onClose, onMoved }) => {
  const i = LEVELS.indexOf(from.level), term = termOf(new Date());
  const [to, setTo] = useState<Cls>({ level: i > -1 && i < 7 ? LEVELS[i + 1] : from.level, time: from.time });
  const [off, setOff] = useState<string[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [open, setOpen] = useState<string[]>([]);     // graded this term, but no Final yet
  useEffect(() => {
    let gone = false;
    (async () => {
      try {
        const sb = await db(), rows = await allRows((a, b) => sb.from('student_grades').select('*').eq('term', term).order('id', { ascending: true }).range(a, b)), g = byStudent(rows);
        if (!gone) setOpen(people.filter(p => g.has(p.id) && !recOf(g.get(p.id), 'Final Test')).map(p => p.id));
      } catch (e) { console.error('GradingStudents move check:', e); }
    })();
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const ids = people.filter(p => !off.includes(p.id)).map(p => p.id), early = ids.filter(x => open.includes(x)).length, still = to.level === from.level && to.time === from.time;
  const move = async () => {
    if (!ids.length || still || busy) return;
    setBusy(true); setError('');
    try {
      const sb = await db();
      await keepClass(sb, people.filter(p => ids.includes(p.id)));
      const { data, error: e } = await sb.from('profiles').update({ course_level: to.level, class_time: to.time }).in('id', ids).select('id');
      if (e) throw e;
      if (!data?.length) throw new Error('refresh the page and try again');
      onMoved(data.map((r: any) => r.id), to);
    } catch (e: any) { console.error('GradingStudents move:', e); setError(`Not moved: ${e?.message || 'try again'}.`); setBusy(false); }
  };
  return (
    <Over label="Move class" className="gs-move" onClose={() => { if (!busy) onClose(); }}>
      <h2>Move {clsLabel(from)}</h2>
      <div className="gs-two"><label className="gf-label">New level<select className="gf-in" value={to.level} onChange={e => setTo({ ...to, level: e.target.value })}>{opts(LEVELS, to.level)}</select></label>
        <label className="gf-label">Class time<select className="gf-in" value={to.time} onChange={e => setTo({ ...to, time: e.target.value })}>{opts(TIMES, to.time)}</select></label></div>
      <p className="gf-grey" style={{ margin: '18px 0 6px' }}>Untick anyone who stays.</p>
      <div className="gs-ticks">{people.map(p => <label key={p.id}><input type="checkbox" checked={!off.includes(p.id)} onChange={() => setOff(o => (o.includes(p.id) ? o.filter(x => x !== p.id) : [...o, p.id]))} />{p.full_name}</label>)}</div>
      <p style={{ margin: '14px 0 0', fontSize: 15, color: early ? '#8A5300' : '#565D78', fontWeight: 600 }}>{early ? `${count(early)} ${early === 1 ? 'has' : 'have'} no Final Test in ${term} yet. Until the term ends, their ${term} grades will show in the new class.` : `Finished results stay with ${clsLabel(from)}.`}</p>
      {error && <p role="alert" className="gs-err">{error}</p>}
      <div className="gs-btns"><button type="button" className="gf-btn" disabled={busy} onClick={onClose}>Cancel</button><button type="button" className="gf-btn main" disabled={!ids.length || still || busy} onClick={move}>{busy ? 'Moving…' : `Move ${count(ids.length)}`}</button></div>
    </Over>
  );
};

// ── Add students ────────────────────────────────────────────────────────────
interface Line { name: string; email: string; error?: string }
const used = (r: Line) => !!(r.name.trim() || r.email.trim());
/** A pasted list: one student on each line, with or without an email. */
export const linesOf = (text: string): Line[] => text.split(/\r?\n/).map(l => {
  const email = (l.match(/[^\s,;<>()"]+@[^\s,;<>()"]+/) || [''])[0];
  const name = l.replace(email, ' ').replace(/^\s*\d+\s*[.)\t]\s*/, '').replace(/[\t,;<>()"]+/g, ' ').replace(/\s+/g, ' ').trim();
  return { name, email };
}).filter(r => used(r) && !(!r.email && /^((student|full|first|last) )*name( (e-?mail|address|last|name))*$/i.test(r.name)));
/** Attendance can hold "SMITH, ANNA". */
const turned = (n: string) => { const [a, b, ...more] = n.split(',').map(x => x.trim()); return tidyName(b && !more.length ? `${b} ${a}` : n); };

const AddStudents: React.FC<Common & { names: string[]; cls: Cls; onClose: (added: Cls | null) => void }> = ({ students, setStudents, showToast, db, names, cls, onClose }) => {
  const [to, setTo] = useState<Cls>(cls), [rows, setRows] = useState<Line[]>(() => names.map(n => ({ name: turned(n), email: '' })));
  const [busy, setBusy] = useState(false), [done, setDone] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const missing = useAttendance(db, to.time, students).filter(n => !rows.some(r => sameName(turned(n), [{ name: r.name }])));
  const shown = [...rows]; while (shown.length < 6 || used(shown[shown.length - 1])) shown.push({ name: '', email: '' });
  useEffect(() => { if (!names.length) list.current?.querySelector('input')?.focus(); }, [names.length]);

  const check = (r: Line, i: number): [string, boolean, boolean?] => {
    const n = bare(r.name), m = r.email.trim();
    if (!used(r)) return ['', false];
    if (r.error) return [r.error, false];
    if (!n) return ['Add the name', false];
    if (students.some(s => s.is_archived !== true && s.course_level === to.level && s.class_time === to.time && bare(s.full_name) === n)) return ['Already in the class', false];
    if (shown.findIndex(x => bare(x.name) === n) < i) return ['Written twice', false];
    if (m && !isEmail(m)) return ['Email is not complete', false];
    const owner = m ? students.find(s => same(mailOf(s), m)) : null;
    if (owner) return [`Email belongs to ${owner.full_name}${owner.is_archived ? ' (archived)' : ''}`, false];
    if (m && shown.findIndex(x => same(x.email, m)) < i) return ['Email written twice', false];
    const twin = students.find(s => bare(s.full_name) === n);
    if (twin?.is_archived && !m) return ['In Archived. Restore them there', false];
    if (twin) return [twin.is_archived ? 'Same name in Archived' : `Also in ${classOf(twin) ? clsLabel(classOf(twin) as Cls) : 'the list'}`, true, true];
    return [m ? 'Ready' : 'Ready, no email yet', true];
  };
  const checks = shown.map(check), good = checks.filter(c => c[1]).length, wrong = shown.filter((r, i) => used(r) && !checks[i][1]).length;
  const set = (i: number, p: Partial<Line>) => { setDone(0); setRows(shown.map((r, k) => (k === i ? { ...r, ...p, error: undefined } : r))); };
  const paste = (e: React.ClipboardEvent, i: number) => {
    const l = linesOf(e.clipboardData.getData('text'));
    if (l.length < 2 && !(l[0]?.name && l[0]?.email)) return;       // one name or one address: an ordinary paste
    e.preventDefault(); setDone(0);
    const next = [...shown];
    l.forEach((x, k) => { const was = next[i + k] || { name: '', email: '' }; next[i + k] = { name: x.name || was.name, email: x.email || was.email }; });
    setRows(next);
  };
  const next = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    e.preventDefault();
    const all = Array.from(list.current?.querySelectorAll('input') || []); all[all.indexOf(e.currentTarget) + 1]?.focus();
  };
  const add = async () => {
    if (!good || busy) return;
    setBusy(true); setDone(0);
    const left: Line[] = [], added: any[] = [];
    try {
      const sb = await db();
      for (let i = 0; i < shown.length; i++) {
        const r = shown[i];
        if (!checks[i][1]) { if (used(r)) left.push(r); continue; }
        // One at a time: a problem with one student does not stop the others.
        try {
          const { data, error } = await sb.from('profiles').insert([{ id: crypto.randomUUID(), full_name: r.name.trim(), email: r.email.trim() || noMail(), is_admin: false, is_manual: true, course_level: to.level, class_time: to.time }]).select().single();
          if (error || !data) throw error || new Error('Not added');
          added.push(data);
        } catch (e: any) { console.error('GradingStudents add:', e); left.push({ ...r, error: e?.code === '23505' ? 'Email used by another account' : 'Not added. Try again' }); }
      }
    } catch (e) { console.error('GradingStudents add:', e); showToast('Nobody was added. Please try again.', 'error'); setBusy(false); return; }
    if (added.length) { setStudents(all => [...all, ...added].sort(byName)); showToast(`${count(added.length)} added to ${clsLabel(to)}`, 'success'); }
    setBusy(false); setRows(left); setDone(added.length);
    if (!left.length) onClose(to);
  };
  return (
    <div className="gf-card">
      <div className="gh-shead">
        <button type="button" className="gf-btn gh-sq" aria-label="Back to students" disabled={busy} onClick={() => onClose(null)}><Icon name="back" size={18} /></button>
        <h1 style={{ flex: 1, fontSize: 25 }}>Add students</h1><span className="gf-grey">Class</span>
        <span className="gh-sel"><select aria-label="Level" value={to.level} disabled={busy} onChange={e => setTo({ ...to, level: e.target.value })}>{opts(LEVELS, to.level)}</select><select aria-label="Class time" value={to.time} disabled={busy} onChange={e => setTo({ ...to, time: e.target.value })}>{opts(TIMES, to.time)}</select></span>
      </div>
      <div className="gs-add">
        <div className="gs-hint"><span className="gf-grey">Type a name, or paste your whole list of names and emails.</span>
          {missing.length > 0 && <button type="button" className="gf-btn" disabled={busy} onClick={() => { setDone(0); setRows([...shown.filter(used), ...missing.map(n => ({ name: turned(n), email: '' }))]); }}>Copy {missing.length} name{missing.length === 1 ? '' : 's'} from Attendance</button>}</div>
        <div className="gs-line gs-lhead"><span /><span>Full name</span><span>Email</span><span /><span /></div>
        <div ref={list}>{shown.map((r, i) => <div key={i} className="gs-line"><span className="no">{i + 1}</span>
          <input className="gf-in" aria-label={`Full name ${i + 1}`} value={r.name} disabled={busy} onChange={e => set(i, { name: e.target.value })} onKeyDown={next} onPaste={e => paste(e, i)} autoComplete="off" />
          <input className="gf-in" aria-label={`Email ${i + 1}`} value={r.email} disabled={busy} onChange={e => set(i, { email: e.target.value })} onKeyDown={next} onPaste={e => paste(e, i)} autoComplete="off" />
          <span className={`st${checks[i][1] && !checks[i][2] ? ' ok' : ''}`}>{checks[i][0]}</span>
          {used(r) ? <button type="button" className="gs-x" aria-label={`Remove line ${i + 1}`} disabled={busy} onClick={() => { setDone(0); setRows(shown.filter((_, k) => k !== i)); }}><Icon name="close" size={16} /></button> : <span />}</div>)}</div>
      </div>
      <div className="gf-foot"><span role="status" style={{ flex: 1, fontSize: 15, fontWeight: 600, color: '#8A5300' }}>{done && wrong ? `${done} added. ` : ''}{wrong ? `${wrong} line${wrong === 1 ? ' needs' : 's need'} a correction${done ? '' : ' and will not be added'}.` : ''}</span>
        <button type="button" className="gf-btn" disabled={busy} onClick={() => onClose(null)}>{done ? 'Close' : 'Cancel'}</button><button type="button" className="gf-btn main" disabled={!good || busy} onClick={add}>{busy ? 'Adding…' : good ? `Add ${count(good)}` : 'Add students'}</button></div>
    </div>
  );
};
