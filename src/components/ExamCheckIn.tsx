// ExamCheckIn.tsx
// The page students see on their phones: /exam and /exam/:code. No account is needed.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getSupabaseClient } from '../supabaseClient';
import { SerifAmp } from './LitLearnLogo';

interface Phone {
  id: string; title: string; kind: string; open: boolean; ends_at: string | null; roster: { name: string; session: string }[]; taken: string[];
  me: { name: string; section: string | null; level: string | null; period: string | null; at: string } | null;
}
const LEVELS = ['1', '2', '3', '4', '5', '6', '7', '8', 'Business English'], PERIODS = ['Morning', 'Evening', 'Weekend'];
const low = (t: string) => t.trim().replace(/\s+/g, ' ').toLowerCase();
// "José" is found when a student types "jose".
const plain = (t: string) => low(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

// This phone's ID: the same random number that the Attendance check-in uses.
let idNow = '';
const phoneId = () => {
  if (idNow) return idNow;
  const make = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().replace(/-/g, '') : Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join(''));
  try { idNow = localStorage.getItem('ll_checkin_device') || ''; if (idNow.length < 16) { idNow = make(); localStorage.setItem('ll_checkin_device', idNow); } } catch { idNow = make(); }
  return idNow;
};

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600&display=swap');
.xp { box-sizing: border-box; min-height: 100vh; padding: 26px 16px 60px; background: #F4F6FA; color: #0F172A; font-family: "Fredoka", sans-serif; font-size: 17px; line-height: 1.45; text-align: center; } .xp * { box-sizing: border-box; font-family: inherit; } .xp > div { max-width: 480px; margin: 0 auto; }
.xp .brand { display: inline-flex; align-items: baseline; font-size: 20px; font-weight: 600; letter-spacing: -.3px; } .xp .brand span { display: inline-flex; margin: 0 .16em; } .xp h1 { margin: 14px 0 4px; color: #0F172A; font-size: 28px; font-weight: 600; letter-spacing: -.5px; line-height: 1.2; overflow-wrap: anywhere; } .xp .sub { margin: 0 0 18px; color: #5B677B; }
.xp .card { padding: 34px 22px 26px; border: 1px solid #E2E8F0; border-radius: 20px; background: #fff; } .xp .card.list { padding: 14px; text-align: left; } .xp .card h2 { margin: 0 0 10px; color: #0F172A; font-size: 25px; font-weight: 600; line-height: 1.25; } .xp .card p { margin: 0; color: #3F4C63; font-size: 18px; } .xp .card p b { color: #0F172A; font-weight: 600; }
.xp button { cursor: pointer; } .xp button:disabled { cursor: default; } .xp button:focus-visible { outline: 3px solid #A5B4FC; outline-offset: 2px; }
.xp .main, .xp .second { display: block; width: 100%; min-height: 56px; padding: 8px 14px; border: 0; border-radius: 14px; background: #4F46E5; color: #fff; font-size: 18px; font-weight: 600; } .xp .main:disabled { opacity: .6; } .xp .second { min-height: 52px; margin-top: 10px; border: 1px solid #CBD5E1; background: #fff; color: #0F172A; font-size: 17px; }
.xp .seg { display: grid; grid-auto-columns: minmax(0,1fr); grid-auto-flow: column; gap: 4px; margin-bottom: 12px; padding: 4px; border-radius: 12px; background: #F1F5F9; } .xp .seg button { min-height: 44px; padding: 4px; border: 0; border-radius: 9px; background: none; color: #5B677B; font-size: 16px; font-weight: 500; } .xp .seg button[aria-pressed=true] { background: #fff; color: #4338CA; font-weight: 600; box-shadow: 0 1px 3px rgba(15,23,42,.12); }
.xp input { width: 100%; height: 50px; padding: 0 14px; border: 1px solid #CBD5E1; border-radius: 12px; background: #fff; color: #0F172A; font-size: 17px; } .xp input:focus { outline: 3px solid #C7D2FE; border-color: #4F46E5; }
.xp .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-height: 56px; padding: 8px 6px; border: 0; border-bottom: 1px solid #F1F5F9; background: #fff; color: #0F172A; font-size: 17px; font-weight: 600; text-align: left; } .xp .row:last-child { border-bottom: 0; } .xp .row:disabled { color: #5B677B; } .xp .row small { flex: none; color: #047857; font-size: 14px; } .xp .row svg { flex: none; }
.xp .lb { display: block; margin: 20px 0 7px; color: #3F4C63; font-size: 16px; font-weight: 600; text-align: left; } .xp .lb:first-child { margin-top: 0; } .xp .pick { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 8px; } .xp .pick.three { grid-template-columns: repeat(3,minmax(0,1fr)); } .xp .pick.two { grid-template-columns: repeat(2,minmax(0,1fr)); } .xp .pick button { min-height: 50px; padding: 4px; border: 1px solid #CBD5E1; border-radius: 12px; background: #fff; color: #0F172A; font-size: 17px; font-weight: 600; } .xp .pick .wide { grid-column: 1 / -1; } .xp .pick button[aria-pressed=true] { border-color: #4F46E5; background: #4F46E5; color: #fff; }
.xp .err { margin: 0 0 14px; padding: 13px 16px; border-radius: 13px; background: #FEF2F2; color: #B42318; font-weight: 600; } .xp .foot { margin: 16px 12px 0; color: #5B677B; font-size: 16px; } .xp .box { margin-top: 24px; padding: 18px 16px; border-radius: 14px; background: #F1F5F9; color: #3F4C63; } .xp .box b { display: block; margin-bottom: 4px; color: #0F172A; font-size: 20px; font-weight: 600; } .xp .tick { display: flex; align-items: center; justify-content: center; width: 88px; height: 88px; margin: 0 auto 16px; border-radius: 50%; background: #ECFDF5; } .xp .big { color: #0F172A; font-size: 30px; font-weight: 600; letter-spacing: -.5px; line-height: 1.2; overflow-wrap: anywhere; }
`;
const Next = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#5B677B" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>;

type Step = 'list' | 'confirm' | 'new';
export const ExamCheckIn: React.FC = () => {
  const { code: raw } = useParams(), navigate = useNavigate(), code = (raw || '').toUpperCase().trim();
  const db = useRef<any>(null); if (!db.current) db.current = getSupabaseClient();
  const [q, setQ] = useState<Phone | null>(null), [problem, setProblem] = useState<'' | 'none' | 'net'>(''), [step, setStep] = useState<Step>('list'), [used, setUsed] = useState(false);
  const [section, setSection] = useState(''), [word, setWord] = useState(''), [name, setName] = useState(''), [level, setLevel] = useState(''), [period, setPeriod] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [typed, setTyped] = useState('');

  // The newest answer from the database: is check-in open, which names are taken, and has this phone checked in?
  const load = useCallback(async (): Promise<Phone | null> => {
    if (!code) return null;
    try {
      const { data, error: bad } = await db.current.rpc('exam_phone', { p_code: code, p_device: phoneId() });
      if (bad) throw bad;
      setQ(data || null); setProblem(data ? '' : 'none'); return data;
    } catch (e) { console.error('ExamCheckIn load:', e); setProblem('net'); return null; }
  }, [code]);
  useEffect(() => {
    setQ(null); setProblem(''); setStep('list'); setError(''); setUsed(false); setName(''); setWord('');
    if (!code) return;
    load();
    const look = () => { if (document.visibilityState === 'visible') load(); }, t = setInterval(look, 20_000);
    document.addEventListener('visibilitychange', look); window.addEventListener('online', look);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', look); window.removeEventListener('online', look); };
  }, [code, load]);

  // Your teacher removed this student or reset the phone: start again from the list.
  const had = useRef(false), has = !!q?.me;
  useEffect(() => { if (had.current && !has) { setStep('list'); setName(''); setWord(''); setLevel(''); setPeriod(''); setError(''); setUsed(false); } had.current = has; }, [has]);

  const makeup = q?.kind === 'makeup', sections = Array.from(new Set((q?.roster || []).map(p => p.session))), at = sections.includes(section) ? section : '';
  const taken = new Set((q?.taken || []).map(low)), inList = (q?.roster || []).find(p => low(p.name) === low(name));
  const w = plain(word), shown = (q?.roster || []).filter(p => (w ? plain(p.name).includes(w) : p.session === (at || sections[0])));
  const go = (s: Step) => { setStep(s); setError(''); window.scrollTo(0, 0); };

  const checkIn = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const { data, error: bad } = await db.current.rpc('exam_check_in', { p_code: code, p_device: phoneId(), p_name: name, p_section: inList?.session || at || (sections.length === 1 ? sections[0] : null), p_level: makeup ? level : null, p_period: makeup ? period : null });
      if (bad) throw bad;
      const now = await load();
      if (data === 'ok' && now && !now.me) setError('Please try again.');
      else if (data === 'phone_used') setUsed(true);
      else if (data === 'name_taken') { setStep(makeup ? 'new' : 'list'); setError(makeup ? 'This name is already checked in. If it was not you, add your middle name.' : `${name} is already checked in. If it was not you, tell your teacher.`); }
      else if (data === 'try_again') { setStep('new'); setError('Check your name and your answers, then try again.'); }
    } catch (e) {
      console.error('ExamCheckIn:', e);
      const now = await load();   // the check-in may have arrived although the answer did not
      if (!now?.me) setError('No connection. You are NOT checked in yet. Please try again.');
    } finally { setBusy(false); }
  };
  const forward = () => {
    if (low(name).length < 2) { setError('Write your full name.'); return; }
    if (makeup && !level) { setError('Choose your level.'); return; }
    if (makeup && !period) { setError('Choose your period.'); return; }
    if (!makeup && !inList && sections.length > 1 && !at) { setError('Choose your section.'); return; }
    if (taken.has(low(name))) { setError(makeup ? 'This name is already checked in. If it was not you, add your middle name.' : 'This name is already checked in. If it was not you, tell your teacher.'); return; }
    if (inList) setName(inList.name);
    go('confirm');
  };
  const card = (title: string, text: React.ReactNode, more?: React.ReactNode) => <div className="card"><h2>{title}</h2><p>{text}</p>{more}</div>;
  const under = (l: string | null, p: string | null, s: string | null) => (makeup ? `${/^\d/.test(l || '') ? `Level ${l}` : l}, ${p}` : s || '');

  let body: React.ReactNode, sub = '';
  if (!code) body = <form className="card" onSubmit={e => { e.preventDefault(); const c = typed.replace(/[^a-z0-9]/gi, '').toUpperCase(); if (c) navigate(`/exam/${c}`); }}><label className="lb" htmlFor="xp-code" style={{ textAlign: 'center' }}>Write the code from the screen</label>
    <input id="xp-code" value={typed} maxLength={10} autoCapitalize="characters" autoCorrect="off" autoComplete="off" spellCheck={false} onChange={e => setTyped(e.target.value.toUpperCase())} style={{ height: 64, marginBottom: 14, fontSize: 28, fontWeight: 600, letterSpacing: 5, textAlign: 'center' }} /><button className="main" disabled={!typed.trim()}>Continue</button></form>;
  else if (!q) body = problem === 'net' ? card('No connection', 'Check your internet, then try again.', <button type="button" className="main" style={{ marginTop: 22 }} onClick={() => { setProblem(''); load(); }}>Try again</button>)
    : problem ? card('This code does not work', <>Look at the screen at the front and check the code <b>{code}</b>.</>, <button type="button" className="main" style={{ marginTop: 22 }} onClick={() => navigate('/exam')}>Write the code again</button>) : <div className="card"><p>Loading…</p></div>;
  else if (q.me && used) body = <div className="card"><h2>This phone is already used</h2><p>It checked in <b>{q.me.name}</b>. Each phone can check in one student.</p><div className="box"><b style={{ margin: 0, fontSize: 18 }}>If this is a mistake, tell your teacher.</b></div></div>;
  else if (q.me) body = <><div className="card"><div className="tick"><svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg></div>
    <h2 style={{ marginBottom: 6, fontSize: 28 }}>You’re checked in</h2><div style={{ fontSize: 20, fontWeight: 600, overflowWrap: 'anywhere' }}>{q.me.name}</div><div style={{ color: '#5B677B' }}>{[under(q.me.level, q.me.period, q.me.section), clock(q.me.at)].filter(Boolean).join(' · ')}</div>
    <div className="box"><b>Put your phone away</b>{makeup ? 'Wait for the examiner. You will sign a sheet before the exam.' : 'Watch the screen at the front. It shows your name when it is your turn.'}</div></div><p className="foot">Wrong name? Tell your teacher.</p></>;
  else if (!q.open) body = card('Check-in is closed', 'Please speak to your teacher.');
  else if (step === 'confirm') body = <>{error && <p className="err" role="alert">{error}</p>}<div className="card"><p>Is this you?</p><div className="big" style={{ margin: '8px 0 4px' }}>{makeup ? name.trim().toUpperCase() : name}</div><div style={{ color: '#5B677B' }}>{under(level, period, inList?.session || at || sections[0] || null)}</div>
    <button type="button" className="main" style={{ marginTop: 32 }} disabled={busy} onClick={checkIn}>{busy ? 'Checking you in…' : 'Yes, check me in'}</button><button type="button" className="second" disabled={busy} onClick={() => go(makeup || !inList ? 'new' : 'list')}>No, go back</button></div><p className="foot">Check your name carefully. This phone can check in one student only.</p></>;
  else if (makeup || step === 'new' || !q.roster.length) body = <>{error && <p className="err" role="alert">{error}</p>}<form className="card" style={{ paddingTop: 24 }} onSubmit={e => { e.preventDefault(); forward(); }}><label className="lb" htmlFor="xp-name">Your full name</label><input id="xp-name" value={name} maxLength={100} autoComplete="name" autoCapitalize="words" autoCorrect="off" onChange={e => { setName(e.target.value); setError(''); }} />
    {makeup ? <><span className="lb">Your level</span><div className="pick" role="group" aria-label="Your level">{LEVELS.map(l => <button key={l} type="button" className={l.length > 1 ? 'wide' : ''} aria-pressed={level === l} onClick={() => { setLevel(l); setError(''); }}>{l}</button>)}</div><span className="lb">Your period</span><div className="pick three" role="group" aria-label="Your period">{PERIODS.map(p => <button key={p} type="button" aria-pressed={period === p} onClick={() => { setPeriod(p); setError(''); }}>{p}</button>)}</div></>
      : sections.length > 1 && <><span className="lb">Your section</span><div className="pick two" role="group" aria-label="Your section">{sections.map(s => <button key={s} type="button" aria-pressed={at === s} onClick={() => { setSection(s); setError(''); }}>{s}</button>)}</div></>}
    <button className="main" style={{ marginTop: 26 }}>Continue</button>{!makeup && q.roster.length > 0 && <button type="button" className="second" onClick={() => { setName(''); go('list'); }}>Back to the list</button>}</form></>;
  else { sub = 'Tap your name to check in'; body = <>{error && <p className="err" role="alert">{error}</p>}<div className="card list">
    {sections.length > 1 && <div className="seg" role="group" aria-label="Section">{sections.map(s => <button key={s} type="button" aria-pressed={!w && (at || sections[0]) === s} onClick={() => { setSection(s); setWord(''); }}>{s}</button>)}</div>}
    <input aria-label="Search your name" placeholder="Search your name" value={word} autoComplete="off" autoCorrect="off" onChange={e => setWord(e.target.value)} />
    <div style={{ marginTop: 6 }}>{shown.map(p => { const inn = taken.has(low(p.name)); return <button key={p.name} type="button" className="row" disabled={inn} onClick={() => { setName(p.name); go('confirm'); }}><span style={{ overflowWrap: 'anywhere', minWidth: 0 }}>{p.name}</span>{inn ? <small>Checked in</small> : <Next />}</button>; })}{!shown.length && <p style={{ padding: '22px 8px', textAlign: 'center' }}>No name found. Try fewer letters.</p>}</div></div>
    <button type="button" className="second" onClick={() => { setName(''); setSection(''); go('new'); }}>My name is not here</button></>; }
  return <div className="xp"><style>{CSS}</style><div><div className="brand">Lit<span><SerifAmp h="0.82em" color="#4F46E5" bold /></span>Learn</div><h1 style={sub ? undefined : { marginBottom: 18 }}>{q ? q.title : 'Exam check-in'}</h1>{sub && <p className="sub">{sub}</p>}{body}</div></div>;
};
