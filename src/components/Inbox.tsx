// Inbox.tsx
// Messages from students, your answers, and messages to one person or a whole class.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { getSupabaseClient } from '../supabaseClient';
import { isEmail, tidyName, LEVELS, TIMES } from './gradingFlowHelpers';
import { clsKey, clsLabel, type Cls } from './gradingClasses';
import { allRows } from './gradingData';
import { FLOW_CSS } from './gradingFlowUi';
import { HOME_CSS, Icon } from './gradingHomeUi';
import { Over } from './GradingResults';
import { MINE, keyOf, keepMessage, longDate, packText, sendEmail, shortDate, threadsOf, type FileIn, type Msg, type Thread } from './inboxHelpers';

type Toast = (t: string, ty: 'success' | 'error') => void;
const BOX = 'll_inbox_drafts';
const readDrafts = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(BOX) || '{}') || {}; } catch { return {}; } };
const initials = (n: string) => { const w = n.replace(/[^\p{L}\s-]/gu, '').split(/[\s-]+/).filter(Boolean); return ((w[0]?.[0] || '?') + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase(); };
const Clip = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m21 11-9 9a5.5 5.5 0 0 1-8-8l9-9a3.700 3.700 0 0 1 5.300 5.300l-9 9a1.800 1.800 0 0 1-2.600-2.600L15 6.500" /></svg>;
const Bin = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>;

/** Attach a file, or see and remove the one that is attached. */
const Attach: React.FC<{ file: FileIn | null; onFile: (f: FileIn | null) => void; onBad: (t: string) => void; disabled?: boolean }> = ({ file, onFile, onBad, disabled }) => {
  const pick = useRef<HTMLInputElement>(null);
  const read = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (f.size > 4 * 1024 * 1024) { onBad('This file is too large. The limit is 4 MB.'); return; }
    const r = new FileReader();
    r.onload = () => onFile({ filename: f.name, content: String(r.result).split(',')[1] || '' });
    r.onerror = () => onBad('This file could not be read.');
    r.readAsDataURL(f);
  };
  return file ? <span className="ib-file"><Clip /><b title={file.filename}>{file.filename}</b><button type="button" className="gs-x" aria-label={`Remove ${file.filename}`} disabled={disabled} onClick={() => onFile(null)}><Icon name="close" size={14} /></button></span>
    : <><input ref={pick} type="file" hidden onChange={read} aria-label="File" /><button type="button" className="ib-clip" disabled={disabled} onClick={() => pick.current?.click()}><Clip />Attach a file</button></>;
};

export const Inbox: React.FC<{ students: any[]; showToast: Toast; shown: boolean; onCount: (n: number) => void; onResults: (student: any) => void }> = ({ students, showToast, shown, onCount, onResults }) => {
  const { getToken } = useAuth();
  const tokenRef = useRef(getToken); tokenRef.current = getToken;
  const db = useCallback(async () => getSupabaseClient((await tokenRef.current({ template: 'supabase' })) || ''), []);

  // ── The messages ──────────────────────────────────────────────────────────
  const [rows, setRows] = useState<any[] | null>(null), [failed, setFailed] = useState(false), [loose, setLoose] = useState<any[]>([]);
  const turn = useRef(0);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const sb = await db(), l = await allRows((a, b) => sb.from('contact_messages').select('*').order('created_at', { ascending: false }).order('id', { ascending: false }).range(a, b));
      if (turn.current === mine) { setRows(l); setFailed(false); }
    } catch (e) { console.error('Inbox load:', e); if (turn.current === mine) setFailed(true); }
  }, [db]);
  /** A change made here wins over a list that was asked for before it. */
  const change = (fn: (l: any[]) => any[]) => { turn.current++; setRows(l => (l ? fn(l) : l)); };
  useEffect(() => {
    load();
    const look = () => { if (document.visibilityState === 'visible') load(); };
    const t = setInterval(look, 60_000);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', look); };
  }, [load]);
  const before = useRef(shown);
  useEffect(() => { if (shown && !before.current) load(); before.current = shown; }, [shown, load]);

  const threads = useMemo(() => threadsOf([...(rows || []), ...loose], students), [rows, loose, students]);
  const waiting = threads.filter(t => t.wait).length;
  const tell = useRef(onCount); tell.current = onCount;
  useEffect(() => { tell.current(waiting); }, [waiting]);

  // ── What is open ──────────────────────────────────────────────────────────
  const [page, setPage] = useState<'list' | 'new'>('list'), [tab, setTab] = useState<'all' | 'wait'>('all'), [q, setQ] = useState(''), [sel, setSel] = useState<string | null>(null);
  const cur = threads.find(t => t.key === sel) || null;
  useEffect(() => { if (!cur && threads.length) setSel((threads.find(t => t.wait) || threads[0]).key); }, [cur, threads]);
  const word = q.trim().toLowerCase();
  const list = threads.filter(t => (tab === 'all' || t.wait) && (!word || `${t.name} ${t.email} ${t.msgs.map(m => `${m.subject} ${m.text}`).join(' ')}`.toLowerCase().includes(word)));

  // ── Answers. Each person has their own draft. ─────────────────────────────
  const [drafts, setDrafts] = useState<Record<string, string>>(readDrafts), [files, setFiles] = useState<Record<string, FileIn | null>>({}), [busy, setBusy] = useState<Record<string, boolean>>({});
  const draft = (k: string, v: string) => setDrafts(d => { const n = { ...d }; if (v) n[k] = v; else delete n[k]; try { localStorage.setItem(BOX, JSON.stringify(n)); } catch { /* the page works without it */ } return n; });
  const reply = async (t: Thread) => {
    const text = (drafts[t.key] || '').trim(), file = files[t.key] || null;
    if (!text || busy[t.key]) return;
    setBusy(b => ({ ...b, [t.key]: true }));
    try {
      const sb = await db(), why = await sendEmail(sb, t.email, 'Re: Message from Lit & Learn', text, file);
      if (why) { showToast(`Not sent to ${t.name}: ${why}`, 'error'); return; }
      const row = { name: MINE.reply, email: t.email, message: packText(text, '', file?.filename), user_id: t.userId }, kept = await keepMessage(sb, row);
      if (kept) change(l => [kept, ...l]); else setLoose(l => [...l, { ...row, id: `loose-${Date.now()}`, created_at: new Date().toISOString(), unsaved: true }]);
      draft(t.key, ''); setFiles(f => ({ ...f, [t.key]: null }));
      if (kept) showToast(`Reply sent to ${t.name}`, 'success'); else showToast('The email was sent, but it could not be kept in the Inbox. Do not send it again.', 'error');
    } catch (e: any) { console.error('Inbox reply:', e); showToast(`Not sent: ${e?.message || 'try again'}`, 'error'); } finally { setBusy(b => ({ ...b, [t.key]: false })); }
  };
  const settle = async (t: Thread) => {
    const ids = t.msgs.filter(m => !m.mine && !m.done).map(m => m.id);
    try {
      const { data, error } = await (await db()).from('contact_messages').update({ done: true }).in('id', ids).select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('not allowed');
      change(l => l.map(r => (ids.includes(r.id) ? { ...r, done: true } : r)));
    } catch (e: any) { console.error('Inbox done:', e); showToast(/done|not allowed|policy/i.test(e?.message || '') ? '"No answer needed" works after the small change in Supabase.' : 'Not saved. Please try again.', 'error'); }
  };

  // ── Deleting ──────────────────────────────────────────────────────────────
  const [asking, setAsking] = useState<{ ids: any[]; title: string } | null>(null), [going, setGoing] = useState(false);
  const remove = async () => {
    if (!asking || going) return;
    setGoing(true);
    const ids = asking.ids.filter(i => !String(i).startsWith('loose-'));
    try {
      if (ids.length) {
        const { data, error } = await (await db()).from('contact_messages').delete().in('id', ids).select('id');
        if (error) throw error;
        if (!data?.length) throw new Error('refresh the page and try again');
      }
      setLoose(l => l.filter(r => !asking.ids.includes(r.id))); change(l => l.filter(r => !ids.includes(r.id)));
      showToast('Deleted', 'success'); setAsking(null);
    } catch (e: any) { console.error('Inbox delete:', e); showToast(`Not deleted: ${e?.message || 'try again'}`, 'error'); } finally { setGoing(false); }
  };

  const pane = useRef<HTMLDivElement>(null), size = cur?.msgs.length || 0;
  useLayoutEffect(() => { if (pane.current) pane.current.scrollTop = pane.current.scrollHeight; }, [sel, size, page, shown]);   // the newest message is in view

  return (
    <div className="gf"><style>{FLOW_CSS + HOME_CSS + INBOX_CSS}</style>
      <div style={{ display: page === 'new' ? undefined : 'none' }}>
        <NewMessage students={students} db={db} showToast={showToast} text={drafts[' new'] || ''} onText={v => draft(' new', v)} onBack={() => setPage('list')}
          onSent={(kept, first) => { if (kept.length) change(l => [...kept, ...l]); if (first) { setQ(''); setTab('all'); setSel(first); } }} />
      </div>
      {page === 'list' && <>
        <div className="gh-top"><h1>Inbox</h1><button type="button" className="gf-btn main" onClick={() => setPage('new')}><Icon name="plus" size={18} />New message</button></div>
        {!rows ? <div className="gf-card"><div className="gf-body">{failed ? <><h1>The messages did not load</h1><p className="gf-grey" style={{ margin: '10px 0 18px' }}>Nothing is lost. Check your connection, then try again.</p><button type="button" className="gf-btn main" onClick={load}>Try again</button></> : <span className="gf-grey">Loading…</span>}</div></div> : (
          <div className="gf-card ib">
            <nav aria-label="Conversations" className="ib-side">
              <div className="ib-find"><span className="gs-find"><Icon name="search" size={18} /><input aria-label="Search messages" placeholder="Search" value={q} onChange={e => setQ(e.target.value)} autoComplete="off" /></span>
                <div className="gq-tabs ib-tabs">{([['all', 'All', threads.length], ['wait', 'To answer', waiting]] as const).map(([k, l, n]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{l} <span>{n}</span></button>)}</div></div>
              {failed && <p className="ib-old" role="status">New messages could not be checked. <button type="button" className="gf-link" onClick={load}>Try again</button></p>}
              <div className="ib-list">{list.map(t => { const m = t.msgs[t.msgs.length - 1], d = drafts[t.key]; return (
                <button key={t.key} type="button" aria-pressed={t.key === sel} className={t.wait ? 'wait' : ''} onClick={() => setSel(t.key)}><i aria-hidden="true">{initials(t.name)}</i>
                  <span><span><b>{t.name}</b><small>{shortDate(t.date)}</small></span><span><em>{d ? `Draft: ${d}` : `${m.mine ? 'You: ' : ''}${m.text || m.subject || m.file}`}</em>{t.wait && <u role="img" aria-label="To answer" title="To answer" />}</span></span></button>); })}
                {!list.length && <p className="gf-grey" style={{ padding: '14px 12px' }}>{word ? 'Nothing found.' : tab === 'wait' ? 'Everything is answered.' : 'No messages yet.'}</p>}</div>
            </nav>
            {cur ? <section aria-label="Conversation" className="ib-talk">
              <header><div><h2>{cur.name}</h2><p className="gf-grey">{cur.info} · {cur.email}</p></div>
                {cur.wait && <button type="button" className="gf-btn small" onClick={() => settle(cur)}>No answer needed</button>}
                {cur.student?.course_level && cur.student?.class_time && !cur.student.is_archived && <button type="button" className="gf-btn small" onClick={() => onResults(cur.student)}>See results</button>}
                <button type="button" className="gf-btn small ib-bin" aria-label="Delete this conversation" title="Delete this conversation" onClick={() => setAsking({ ids: cur.msgs.map(m => m.id), title: `Delete the whole conversation with ${cur.name}?` })}><Bin /></button></header>
              <div className="ib-msgs" ref={pane} tabIndex={0} aria-label="Messages"><div>{cur.msgs.map(m => <Bubble key={m.id} m={m} onDelete={() => setAsking({ ids: [m.id], title: 'Delete this message?' })} />)}</div></div>
              <form className="ib-write" onSubmit={e => { e.preventDefault(); reply(cur); }}>
                <textarea aria-label={`Reply to ${cur.name}`} placeholder={`Write to ${cur.name.split(' ')[0]}`} value={drafts[cur.key] || ''} disabled={busy[cur.key]} onChange={e => draft(cur.key, e.target.value)} />
                <div><Attach file={files[cur.key] || null} disabled={busy[cur.key]} onFile={f => setFiles(x => ({ ...x, [cur.key]: f }))} onBad={t => showToast(t, 'error')} /><span className="to">{isEmail(cur.email) ? `Goes to ${cur.email}` : 'No email address'}</span>
                  <button type="submit" className="gf-btn main small" disabled={!(drafts[cur.key] || '').trim() || busy[cur.key] || !isEmail(cur.email)}>{busy[cur.key] ? 'Sending…' : 'Send reply'}</button></div>
              </form>
            </section> : <section className="ib-talk"><p className="gf-grey" style={{ margin: 'auto' }}>When a student writes to you on the website, the message appears here.</p></section>}
          </div>)}
      </>}
      {asking && <Over label="Delete" onClose={() => { if (!going) setAsking(null); }}><h2>{asking.title}</h2><p style={{ margin: '10px 0 0' }}>This cannot be undone. Emails already sent stay with the student.</p>
        <div className="gs-btns"><button type="button" className="gf-btn" disabled={going} onClick={() => setAsking(null)}>Cancel</button><button type="button" className="gf-btn red" disabled={going} onClick={remove}>{going ? 'Deleting…' : 'Delete'}</button></div></Over>}
    </div>
  );
};

const Bubble: React.FC<{ m: Msg; onDelete: () => void }> = ({ m, onDelete }) => (
  <div className={`ib-msg${m.mine ? ' me' : ''}`}><div className="b">{m.subject && <b>{m.subject}{'\n'}</b>}{m.text}{m.file && <span className="f"><Clip />{m.file}</span>}</div>
    <p><span>{m.mine ? (m.toClass ? 'You, to the class · ' : 'You · ') : ''}{longDate(m.at)}{m.unsaved && ' · Sent, but not kept'}</span><button type="button" onClick={onDelete}>Delete</button></p></div>
);

// ── A new message ───────────────────────────────────────────────────────────
const NewMessage: React.FC<{ students: any[]; db: () => Promise<any>; showToast: Toast; text: string; onText: (v: string) => void; onBack: () => void; onSent: (kept: any[], open: string) => void }> = ({ students, db, showToast, text, onText, onBack, onSent }) => {
  const [kind, setKind] = useState<'one' | 'class'>('one'), [subject, setSubject] = useState(''), [file, setFile] = useState<FileIn | null>(null);
  const [name, setName] = useState(''), [pick, setPick] = useState<any | null>(null), [open, setOpen] = useState(false), [key, setKey] = useState('');
  const [at, setAt] = useState<[number, number] | null>(null), [error, setError] = useState(''), [sure, setSure] = useState(false);
  const [left, setLeft] = useState<{ p: any; why: string }[]>([]);      // did not get the email the first time
  const classes = useMemo(() => {
    const m = new Map<string, Cls>(); students.forEach(s => { if (s.is_archived !== true && s.course_level && s.class_time) { const c = { level: s.course_level, time: s.class_time }; m.set(clsKey(c), c); } });
    const n = (l: string[], v: string) => (l.indexOf(v) < 0 ? 99 : l.indexOf(v));
    return Array.from(m.values()).sort((a, b) => n(LEVELS, a.level) - n(LEVELS, b.level) || n(TIMES, a.time) - n(TIMES, b.time));
  }, [students]);
  const cls = classes.find(c => clsKey(c) === key) || classes.find(c => { try { const s = JSON.parse(localStorage.getItem('ll_grading_class') || 'null'); return s && s.level === c.level && s.time === c.time; } catch { return false; } }) || classes[0];
  const inClass = cls ? students.filter(s => s.is_archived !== true && s.course_level === cls.level && s.class_time === cls.time) : [];
  const ready = inClass.filter((s, i) => isEmail(s.email) && inClass.findIndex(x => keyOf(x.email) === keyOf(s.email)) === i), none = inClass.filter(s => !isEmail(s.email));
  const word = name.trim().toLowerCase();
  const found = word && !pick ? students.filter(s => `${s.full_name || ''} ${isEmail(s.email) ? s.email : ''}`.toLowerCase().includes(word)).sort((a, b) => Number(a.is_archived === true) - Number(b.is_archived === true) || String(a.full_name).localeCompare(String(b.full_name))).slice(0, 7) : [];
  const one = pick || (isEmail(name) ? students.find(s => keyOf(s.email) === keyOf(name)) || { id: null, email: name.trim(), full_name: name.trim() } : null);
  const to: any[] = left.length ? left.map(x => x.p) : kind === 'one' ? (one && isEmail(one.email) ? [one] : []) : ready;
  const sending = !!at, full = !!text.trim() && to.length > 0 && !sending;
  /** Anything you change makes it a new message, for everyone chosen. */
  const fresh = () => { setError(''); setLeft([]); };
  useEffect(() => { if (!sending) return; const stay = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; }; window.addEventListener('beforeunload', stay); return () => window.removeEventListener('beforeunload', stay); }, [sending]);

  const send = async () => {
    if (!full) return;
    setSure(false); setError(''); setAt([1, to.length]);
    const all = to, many = kind === 'class', bad: { p: any; why: string }[] = [], kept: any[] = []; let lost = 0;
    const title = subject.trim() || 'New Message from Lit & Learn';
    for (let i = 0; i < all.length; i++) {
      const p = all[i]; setAt([i + 1, all.length]);
      try {
        const sb = await db(), why = await sendEmail(sb, p.email, title, text.trim(), file);
        if (why) { bad.push({ p, why }); if (/daily|quota|sign-in|Unauthorized/i.test(why)) { all.slice(i + 1).forEach(x => bad.push({ p: x, why })); break; } }
        else { const row = await keepMessage(sb, { name: many ? MINE.cls : MINE.sent, email: String(p.email).trim(), message: packText(text.trim(), subject.trim(), file?.filename), user_id: p.id || null }); if (row) kept.push(row); else lost++; }
      } catch (e: any) { bad.push({ p, why: e?.message || 'try again' }); }
      if (many && i < all.length - 1) await new Promise(r => setTimeout(r, 550));
    }
    setAt(null); onSent(kept, bad.length ? '' : keyOf(all[0].email));
    const good = all.length - bad.length;
    if (bad.length) { setLeft(bad); setError(`${good ? `Sent to ${good}. ` : ''}Not sent to ${bad.map(b => tidyName(b.p.full_name)).join(', ')}: ${bad[0].why}`); return; }
    showToast(lost ? 'Sent, but not everything could be kept in the Inbox. Do not send it again.' : many ? `Sent to ${good} student${good === 1 ? '' : 's'}` : `Sent to ${tidyName(all[0].full_name)}`, lost ? 'error' : 'success');
    onText(''); setSubject(''); setFile(null); setName(''); setPick(null); setLeft([]); onBack();
  };
  const label = sending ? (at![1] > 1 ? `Sending ${at![0]} of ${at![1]}…` : 'Sending…') : left.length ? `Try again for ${left.length}` : kind === 'class' ? `Send to ${ready.length} student${ready.length === 1 ? '' : 's'}` : 'Send';
  return (<>
    <div className="gh-top" style={{ justifyContent: 'flex-start' }}><button type="button" className="gf-btn gh-sq" aria-label="Back to the inbox" disabled={sending} onClick={onBack}><Icon name="back" size={18} /></button><h1>New message</h1></div>
    <form className="gf-card ib-new" onSubmit={e => { e.preventDefault(); if (!full) return; if (to.length > 1) setSure(true); else send(); }}>
      <div className="in">
        <div><span className="lb">Send to</span><div className="ib-to"><div className="ib-seg" role="group" aria-label="Send to">{([['one', 'One person'], ['class', 'A class']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={kind === k} disabled={sending} onClick={() => { setKind(k); fresh(); }}>{l}</button>)}</div>
          {kind === 'class' ? <select aria-label="Class" value={cls ? clsKey(cls) : ''} disabled={sending} onChange={e => { setKey(e.target.value); fresh(); }}>{classes.length ? classes.map(c => <option key={clsKey(c)} value={clsKey(c)}>{clsLabel(c)}</option>) : <option value="">No classes yet</option>}</select>
            : <span className="ib-who"><input className="gf-in" aria-label="Person" placeholder="Type a name or an email address" value={name} disabled={sending} autoComplete="off" onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
              onChange={e => { setName(e.target.value); setPick(null); setOpen(true); fresh(); }} onKeyDown={e => { const f = found.find(s => isEmail(s.email)); if (e.key === 'Enter') { e.preventDefault(); if (open && f && !isEmail(name)) { setPick(f); setName(tidyName(f.full_name)); setOpen(false); } } else if (e.key === 'Escape') setOpen(false); }} />
              {open && found.length > 0 && <span className="gh-menu">{found.map(s => <button key={s.id} type="button" disabled={!isEmail(s.email)} onMouseDown={e => e.preventDefault()} onClick={() => { setPick(s); setName(tidyName(s.full_name)); setOpen(false); fresh(); }}><span><b>{tidyName(s.full_name) || 'No name'}{s.is_archived ? ' (archived)' : ''}</b><small className="grey">{isEmail(s.email) ? s.email : 'No email address'}</small></span></button>)}</span>}</span>}</div>
          {kind === 'class' && cls && <p className="gf-grey ib-hint">{ready.length} student{ready.length === 1 ? '' : 's'}. Each one gets a separate email and cannot see the others.</p>}
          {kind === 'class' && none.length > 0 && <p className="ib-warn">{none.length} {none.length === 1 ? 'has' : 'have'} no email address: {none.map(s => tidyName(s.full_name)).join(', ')}</p>}
          {kind === 'one' && one && <p className="gf-grey ib-hint">Goes to {one.email}</p>}{kind === 'one' && word && !one && !found.length && <p className="ib-warn">Nobody with this name. You can type a full email address.</p>}</div>
        <label><span className="lb">Subject</span><input className="gf-in" value={subject} disabled={sending} maxLength={150} placeholder="New Message from Lit & Learn" onChange={e => { setSubject(e.target.value); fresh(); }} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} /></label>
        <label><span className="lb">Message</span><textarea className="gf-in" value={text} disabled={sending} onChange={e => { onText(e.target.value); fresh(); }} /></label>
        {error && <p role="alert" className="gs-err" style={{ margin: 0 }}>{error}</p>}
      </div>
      <div className="gf-foot"><Attach file={file} disabled={sending} onFile={f => { setFile(f); fresh(); }} onBad={t => showToast(t, 'error')} /><span className="gf-msg">{sending && at![1] > 1 ? 'Keep this page open until it is finished.' : 'Your signature is added for you.'}</span><button type="submit" className="gf-btn main" disabled={!full}>{label}</button></div>
    </form>
    {sure && <Over label="Send" onClose={() => setSure(false)}><h2>{left.length ? `Send again to ${to.length} students?` : `Send this to ${to.length} students?`}</h2><p style={{ margin: '10px 0 0' }}>{cls && !left.length ? `${clsLabel(cls)}. ` : ''}An email cannot be taken back.</p>
      <div className="gs-btns"><button type="button" className="gf-btn" onClick={() => setSure(false)}>Cancel</button><button type="button" className="gf-btn main" onClick={send}>Send now</button></div></Over>}
  </>);
};

const INBOX_CSS = `
.gf-card.ib { display: grid; grid-template-columns: 372px minmax(0,1fr); grid-template-rows: minmax(0,1fr); height: clamp(560px, calc(100vh - 220px), 860px); min-height: 0; }
.ib-side { display: flex; flex-direction: column; min-height: 0; border-right: 1px solid #E8EBF2; background: #FBFBFD; } .ib-find { padding: 16px 16px 10px; } .ib-find .gs-find { display: block; max-width: none; }
.ib-tabs { display: flex; gap: 6px; padding: 12px 0 0; } .ib-tabs button { height: 38px; padding: 0 13px; border: 0; border-radius: 10px; background: none; color: #565D78; font-size: 15px; font-weight: 600; } .ib-tabs button:hover { background: #F1F2F8; } .ib-tabs button[aria-pressed=true] { background: #ECEBFB; color: #4338CA; } .ib-tabs span { margin-left: 4px; font-weight: 500; }
.ib-old { margin: 0; padding: 6px 22px; color: #8A5300; font-size: 15px; }
.ib-list { flex: 1; min-height: 0; overflow-y: auto; padding: 0 10px 12px; }
.ib-list button { display: flex; align-items: center; gap: 13px; width: 100%; min-height: 78px; margin-bottom: 3px; padding: 10px 12px; border: 1px solid transparent; border-radius: 12px; background: none; color: #14182F; text-align: left; } .ib-list button:hover { background: #F1F2F8; } .ib-list button[aria-pressed=true] { border-color: #4338CA; background: #fff; }
.ib-list i { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 42px; height: 42px; border-radius: 50%; background: #ECEBFB; color: #4338CA; font-size: 15px; font-style: normal; font-weight: 700; }
.ib-list button > span { flex: 1; min-width: 0; } .ib-list button > span > span { display: flex; align-items: center; gap: 8px; } .ib-list button > span > span + span { margin-top: 3px; }
.ib-list b, .ib-list em { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .ib-list b { font-size: 16px; font-weight: 500; } .ib-list .wait b { font-weight: 700; } .ib-list em { color: #565D78; font-size: 15px; font-style: normal; } .ib-list small { color: #565D78; font-size: 14px; } .ib-list u { flex: none; width: 10px; height: 10px; border-radius: 50%; background: #E39A1B; }
.ib-talk { display: flex; flex-direction: column; min-width: 0; min-height: 0; } .ib-talk header { display: flex; align-items: center; gap: 10px; min-height: 82px; padding: 12px 24px 12px 28px; border-bottom: 1px solid #E8EBF2; } .ib-talk header div { flex: 1; min-width: 0; } .gf .ib-talk h2 { font-size: 23px; overflow-wrap: anywhere; } .ib-talk header p { margin: 3px 0 0; overflow-wrap: anywhere; } .ib-bin { width: 42px; padding: 0 !important; color: #565D78; }
.ib-msgs { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; } .ib-msgs > div { margin-top: auto; padding: 22px 28px 8px; } .ib-msgs:focus-visible { outline: 2px solid #C7C4F5; outline-offset: -2px; }
.ib-msg { display: flex; flex-direction: column; align-items: flex-start; margin-bottom: 14px; } .ib-msg .b { max-width: 76%; padding: 13px 17px; border: 1px solid #DDE1EB; border-radius: 16px 16px 16px 4px; background: #fff; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; } .ib-msg.me { align-items: flex-end; } .ib-msg.me .b { border-color: #ECEBFB; border-radius: 16px 16px 4px 16px; background: #ECEBFB; } .ib-msg .b b { font-weight: 700; } .ib-msg .f { display: flex; align-items: center; gap: 8px; margin-top: 8px; color: #4338CA; font-weight: 600; }
.ib-msg.me p { flex-direction: row-reverse; } .ib-msg p { display: flex; margin: 5px 6px 0; color: #565D78; font-size: 14px; } .ib-msg p button { margin-left: 10px; padding: 0; border: 0; background: none; color: #B42318; font-size: 14px; font-weight: 600; opacity: 0; } .ib-msg.me p button { margin: 0 10px 0 0; } .ib-msg:hover p button, .ib-msg p button:focus-visible { opacity: 1; } .ib-msg p button:hover { text-decoration: underline; }
.ib-write { margin: 6px 28px 24px; border: 1px solid #CDD2E0; border-radius: 14px; } .ib-write:focus-within { border-color: #4338CA; box-shadow: 0 0 0 3px #DAD8FA; } .ib-write textarea { display: block; width: 100%; height: 96px; padding: 14px 17px 4px; border: 0; border-radius: 14px; background: #fff; color: #14182F; font-size: 16px; font-weight: 500; line-height: 1.5; resize: none; } .gf .ib-write textarea:focus { outline: none; } .ib-write textarea::placeholder { color: #6A718B; opacity: 1; } .ib-write > div { display: flex; align-items: center; gap: 12px; padding: 8px 10px 10px; } .ib-write .to { flex: 1; min-width: 0; color: #565D78; font-size: 14px; text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ib-clip { display: inline-flex; align-items: center; gap: 9px; height: 40px; padding: 0 10px; border: 0; border-radius: 9px; background: none; color: #3B4261; font-size: 15px; font-weight: 600; white-space: nowrap; } .ib-clip:hover:not(:disabled) { background: #F1F2F8; }
.ib-file { display: inline-flex; align-items: center; gap: 8px; min-width: 0; max-width: 300px; height: 40px; padding: 0 4px 0 12px; border-radius: 9px; background: #ECEBFB; color: #4338CA; } .ib-file svg { flex: none; } .ib-file b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; font-weight: 600; } .ib-file .gs-x { width: 32px; height: 32px; color: #4338CA; }
.gf-card.ib-new { width: 100%; max-width: 860px; min-height: 0; margin: 0 auto; overflow: visible; } .ib-new .in { display: flex; flex-direction: column; gap: 22px; padding: 28px 32px 26px; } .ib-new .lb { display: block; margin-bottom: 7px; font-size: 15px; font-weight: 600; } .ib-new .gf-in { width: 100%; margin: 0; font-weight: 500; } .ib-new textarea.gf-in { display: block; height: 210px; padding: 13px 15px; line-height: 1.55; resize: vertical; } .ib-new .gf-foot { justify-content: flex-start; border-radius: 0 0 16px 16px; } .ib-new input::placeholder { color: #6A718B; opacity: 1; }
.ib-to { display: flex; gap: 12px; } .ib-to select { flex: 1; height: 48px; padding: 0 14px; border: 1px solid #CDD2E0; border-radius: 10px; color: #14182F; font-size: 16px; font-weight: 600; } .ib-to .gf-in { height: 48px; } .ib-who { position: relative; flex: 1; } .ib-who .gh-menu { right: auto; left: 0; width: 100%; } .ib-who .gh-menu button { min-height: 56px; }
.ib-seg { display: flex; padding: 4px; border-radius: 12px; background: #ECEEF4; } .ib-seg button { height: 40px; padding: 0 18px; border: 0; border-radius: 9px; background: none; color: #565D78; font-size: 15px; font-weight: 600; white-space: nowrap; } .ib-seg button[aria-pressed=true] { background: #fff; color: #4338CA; box-shadow: 0 1px 3px rgba(20,24,47,.14); }
.ib-hint { margin: 11px 0 0; } .ib-warn { margin: 5px 0 0; color: #8A5300; font-size: 15px; font-weight: 600; }
@media (max-width: 1100px) { .gf-card.ib { grid-template-columns: 290px minmax(0,1fr); } .ib-talk header { flex-wrap: wrap; padding: 12px 16px; } .ib-msgs > div { padding: 18px 16px 8px; } .ib-write { margin: 6px 16px 16px; } }
`;
