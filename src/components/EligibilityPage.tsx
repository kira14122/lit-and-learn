import React, { useState, useEffect, useCallback } from 'react';
import { getSupabaseClient } from '../supabaseClient';
import {
  normaliseSchedule, normaliseLevels, classTitle, todayInNewYork,
  type ClassLevels, type ClassType,
} from './attendanceScoring';
import { eligibilityFor, currentExam, type Exam, type Closure } from './attendanceEligibility';
import { SerifAmp } from './LitLearnLogo';

// Public, no-login page where a student checks their own exam eligibility.
// Mounted at /eligibility, outside the app chrome and any Clerk gate, like
// /checkin. Works in class and at home.
//
// A student picks their name and types their private 6-digit code. Supabase
// checks the code (attendance_my_eligibility) and only then returns that one
// student's attendance. Five wrong codes lock the name for an hour.
//
// The code slip's QR opens /eligibility?s=<student>&k=<code>, which goes
// straight to the result. The phone then remembers the student (unless they
// untick "Remember me"), and the code is taken out of the address bar.
//
// The answer comes from eligibilityFor(), the same calculation as the
// teacher's Exams tab, so the two can never disagree.

const INDIGO = '#4F46E5';
// A computer with a mouse or trackpad (not a phone or tablet).
function onComputer(): boolean {
  try { return window.matchMedia('(hover: hover) and (pointer: fine)').matches; } catch { return false; }
}
const STORE_KEY = 'll_eligibility_me';           // { s: studentId, k: code } on this device

interface RosterRow { id: string; name: string; section: number; classType: ClassType; }
interface Result {
  name: string; classType: ClassType; section: number;
  exam: Exam | null;
  credited: number; short: number; eligible: boolean; ended: boolean;
  daysLeft: number; notStarted: boolean;
}

const fmtDays = (n: number) => (n % 1 ? n.toFixed(1) : String(n));
const plural = (n: number, one: string, many: string) => `${fmtDays(n)} ${n === 1 ? one : many}`;
const prettyDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

function readStore(): { s: string; k: string } | null {
  try { const r = localStorage.getItem(STORE_KEY); const v = r ? JSON.parse(r) : null; return v?.s && v?.k ? v : null; } catch { return null; }
}
function writeStore(v: { s: string; k: string } | null) {
  try { v ? localStorage.setItem(STORE_KEY, JSON.stringify(v)) : localStorage.removeItem(STORE_KEY); } catch { /* ignore */ }
}

// The Lit & Learn name and mark, as on the rest of the site. The ampersand is
// the site's own outlined one, so it shows even if a web font is blocked.
function Brand() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9 }}>
      <svg width="30" height="29" viewBox="0 0 96 92" aria-hidden="true">
        <path d="M48 4 C49.6 12 51.4 13.8 59.5 15.4 C51.4 17 49.6 18.8 48 27 C46.4 18.8 44.6 17 36.5 15.4 C44.6 13.8 46.4 12 48 4 Z" fill={INDIGO} />
        <path d="M46 40 C36 31 20 28 5 32 L5 80 C20 76 36 79 46 87 Z" fill={INDIGO} />
        <path d="M50 40 C60 31 76 28 91 32 L91 80 C76 76 60 79 50 87 Z" fill={INDIGO} />
        <path d="M12 42 C23 39.5 35 41.5 41 46" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" fill="none" opacity="0.7" />
        <path d="M84 42 C73 39.5 61 41.5 55 46" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" fill="none" opacity="0.7" />
      </svg>
      <span style={{ fontSize: '1.25rem', fontWeight: 600, letterSpacing: '-0.3px', color: '#0F172A', display: 'inline-flex', alignItems: 'baseline' }}>
        Lit<span style={{ margin: '0 0.16em', display: 'inline-flex' }}><SerifAmp h="0.82em" color={INDIGO} bold /></span>Learn
      </span>
    </div>
  );
}
const Chevron = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ marginLeft: 'auto', flexShrink: 0 }}><path d="m9 18 6-6-6-6" /></svg>
);
const SearchIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true" style={{ position: 'absolute', left: 14, top: 15 }}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
);
const s: Record<string, any> = {
  page: { fontFamily: '"Fredoka", sans-serif', background: '#F4F6FA', minHeight: '100vh', color: '#0F172A', padding: '22px 16px 64px', boxSizing: 'border-box' },
  wrap: { maxWidth: 560, margin: '0 auto' },
  head: { textAlign: 'center', marginBottom: 20 },
  title: { fontSize: '1.75rem', fontWeight: 600, letterSpacing: '-0.5px', margin: '0 0 4px' },
  sub: { color: '#3F4C63', fontSize: '0.98rem', margin: 0, lineHeight: 1.5 },
  card: { background: '#fff', borderRadius: 20, padding: '28px 22px', color: '#3F4C63', boxShadow: '0 12px 40px -18px rgba(15,23,42,0.18)' },
  // the name list: the same look as the check-in page
  listCard: { background: '#fff', border: '1px solid #E2E8F0', borderRadius: 20, padding: 14, boxShadow: '0 1px 2px rgba(15,23,42,0.04)' },
  seg: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 4, background: '#F1F5F9', borderRadius: 12, padding: 4 },
  segBtn: (active: boolean) => ({
    height: 40, border: 'none', borderRadius: 9, cursor: 'pointer', fontFamily: 'inherit', fontSize: '1rem', padding: '0 6px',
    fontWeight: active ? 600 : 500, background: active ? '#fff' : 'transparent', color: active ? '#4338CA' : '#64748B',
    boxShadow: active ? '0 1px 3px rgba(15,23,42,0.12)' : 'none', whiteSpace: 'nowrap' as const, overflow: 'hidden', textOverflow: 'ellipsis',
  }),
  search: { fontFamily: 'inherit', width: '100%', boxSizing: 'border-box' as const, height: 48, border: '1px solid #E2E8F0', borderRadius: 12, padding: '0 14px 0 42px', fontSize: '1rem', color: '#0F172A', background: '#fff' },
  row: (last: boolean) => ({
    width: '100%', minHeight: 56, textAlign: 'left' as const, fontFamily: 'inherit', cursor: 'pointer',
    display: 'flex', alignItems: 'center', gap: 12, background: '#fff', border: 'none',
    borderBottom: last ? 'none' : '1px solid #F1F5F9', padding: '8px 6px',
  }),
  rowName: { fontWeight: 600, fontSize: '1.05rem', color: '#0F172A' },
  rowSub: { display: 'block', marginTop: 2, fontSize: '0.85rem', fontWeight: 500, color: '#64748B' },
  bigName: { fontSize: '1.45rem', fontWeight: 600, margin: '0 0 4px', letterSpacing: '-0.3px', textAlign: 'center' as const, color: '#0F172A' },
  codeInput: { fontFamily: 'inherit', width: '100%', boxSizing: 'border-box' as const, border: '2px solid #C7D2FE', borderRadius: 16, padding: '16px', fontSize: '2rem', fontWeight: 600, letterSpacing: '0.35em', textAlign: 'center' as const, color: '#0F172A', background: '#fff', margin: '18px 0 12px' },
  primary: { fontFamily: 'inherit', width: '100%', background: INDIGO, color: '#fff', border: 'none', borderRadius: 14, padding: '17px', fontWeight: 600, fontSize: '1.1rem', cursor: 'pointer', boxShadow: '0 10px 24px -8px rgba(79,70,229,0.5)' },
  secondary: { fontFamily: 'inherit', width: '100%', background: '#fff', color: '#3F4C63', border: '1px solid #E2E8F0', borderRadius: 14, padding: '15px', fontWeight: 600, fontSize: '1rem', cursor: 'pointer', marginTop: 10 },
  error: { background: '#FEF2F2', color: '#B91C1C', borderRadius: 12, padding: '12px 14px', fontSize: '0.95rem', lineHeight: 1.5, marginBottom: 12, textAlign: 'center' as const },
  info: { background: '#EEF2FF', color: '#3730A3', borderRadius: 12, padding: '12px 14px', fontSize: '0.95rem', lineHeight: 1.5, marginBottom: 12, textAlign: 'center' as const },
  small: { fontSize: '0.9rem', color: '#64748B', lineHeight: 1.6, margin: '14px 0 0', textAlign: 'center' as const },
};

const TONE = {
  eligible: { bg: '#ECFDF5', fg: '#047857', bar: '#059669', word: 'Eligible' },
  notYet:   { bg: '#FFFBEB', fg: '#B45309', bar: '#D97706', word: 'Not yet' },
  no:       { bg: '#FEF2F2', fg: '#B91C1C', bar: '#DC2626', word: 'Not eligible' },
};

export function EligibilityPage() {
  const supabase = getSupabaseClient();              // no token -> anonymous/public
  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const askedClass = params.get('c') === 'weekend' ? 'weekend' : params.get('c') === 'weekday' ? 'weekday' : null;

  const [view, setView] = useState<'loading' | 'pick' | 'code' | 'result'>('loading');
  const [levels, setLevels] = useState<ClassLevels | null>(null);
  const [roster, setRoster] = useState<RosterRow[]>([]);
  const [classType, setClassType] = useState<ClassType>(askedClass || 'weekday');
  const [section, setSection] = useState<1 | 2>(1);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<RosterRow | null>(null);
  const [code, setCode] = useState('');
  // Ticked on phones and tablets. Unticked on computers, which may be shared
  // (a library or school PC), so the next person does not see this result.
  const [remember, setRemember] = useState(() => !onComputer());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [me, setMe] = useState<{ s: string; k: string } | null>(null);

  // Asks Supabase. Returns true when the code matched.
  const check = useCallback(async (studentId: string, k: string, keep: boolean, fromMemory = false): Promise<boolean> => {
    setBusy(true); setError('');
    const { data, error: err } = await supabase.rpc('attendance_my_eligibility', { p_student: studentId, p_code: k });
    setBusy(false);
    if (err || !data) { setError('Something went wrong. Please check your internet and try again.'); return false; }
    if (data.status === 'locked') {
      setError('Too many wrong codes. Please wait one hour and try again, or ask your teacher for help.');
      if (fromMemory) { writeStore(null); setView('pick'); }
      return false;
    }
    if (data.status !== 'ok') {
      if (fromMemory) {
        // The teacher has made a new code, or the student was archived.
        writeStore(null); setMe(null);
        setNotice('Your code has changed. Please choose your name and type the code on your new slip.');
        setView('pick');
      } else {
        const left = typeof data.left === 'number' ? data.left : null;
        setError(left === null
          ? 'That code does not match. Please check your slip and try again.'
          : left > 0
          ? `That code does not match. Please check your slip and try again. ${left} ${left === 1 ? 'try' : 'tries'} left.`
          : 'That code does not match. Too many wrong codes: please wait one hour, or ask your teacher for help.');
      }
      return false;
    }

    const settings = data.settings || {};
    const schedule = normaliseSchedule(settings.schedule);
    const cal = settings.calendar || {};
    const legacy = ((settings.no_class_days?.dates as string[]) || []).map(d => ({ from: d, to: d, label: 'No class' }));
    const closures: Closure[] = [...(Array.isArray(cal.closures) ? cal.closures : []), ...legacy];
    const exams: Exam[] = Array.isArray(settings.exams?.list) ? settings.exams.list : [];
    setLevels(normaliseLevels(settings.classes));
    const st = data.student;
    const ct: ClassType = st.classType === 'weekend' ? 'weekend' : 'weekday';
    const today = todayInNewYork();
    const exam = currentExam(exams, ct, today);
    let r: Result = { name: st.name, classType: ct, section: st.section ?? 1, exam, credited: 0, short: 0, eligible: false, ended: false, daysLeft: 0, notStarted: false };
    if (exam) {
      const e = eligibilityFor(exam, [{ id: String(st.id), enrolledFrom: st.enrolledFrom || undefined }], data.logs || [], { classType: ct, schedule, closures, today });
      const row = e.rows[0];
      r = { ...r, credited: row.credited, short: row.short, eligible: row.eligible, ended: e.ended, daysLeft: e.daysLeft.length, notStarted: today < exam.from };
    }
    setResult(r);
    const mine = { s: studentId, k };
    if (keep) writeStore(mine);
    setMe(mine);
    setNotice('');
    setView('result');
    return true;
  }, []);

  // First load: the class names and the list of names, then go straight to
  // the result if this phone (or the slip's QR) already says who it is.
  useEffect(() => {
    (async () => {
      const { data: clsRow } = await supabase.from('attendance_settings').select('value').eq('key', 'classes').maybeSingle();
      setLevels(normaliseLevels(clsRow?.value));
      const { data: rows } = await supabase.from('attendance_students')
        .select('id, name, section, class_type').eq('active', true).in('class_type', ['weekday', 'weekend'])
        .order('name', { ascending: true });
      setRoster((rows || []).map((r: any) => ({ id: String(r.id), name: r.name, section: r.section ?? 1, classType: r.class_type })));

      const qs = params.get('s'), qk = params.get('k');
      if (qs && qk) {
        // From the slip's QR. Take the code out of the address bar at once.
        try { window.history.replaceState(null, '', window.location.pathname + (askedClass ? `?c=${askedClass}` : '')); } catch { /* ignore */ }
        if (await check(qs, qk, !onComputer())) return;
        setView('pick'); return;
      }
      const saved = readStore();
      if (saved && await check(saved.s, saved.k, true, true)) return;
      setView('pick');
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const forget = () => {
    writeStore(null); setMe(null); setResult(null); setPicked(null); setCode(''); setError(''); setNotice(''); setView('pick');
  };

  const hasWeekend = roster.some(r => r.classType === 'weekend');
  const q = query.trim().toLowerCase();
  const visible = roster.filter(r => {
    if (q) return r.name.toLowerCase().includes(q);
    return r.classType === classType && r.section === section;
  });
  const digits = code.replace(/\D/g, '').slice(0, 6);

  const header = (title: string, sub?: string) => (
    <header style={s.head}>
      <Brand />
      <div style={{ margin: '14px 0 6px', fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.8px', textTransform: 'uppercase', color: '#64748B' }}>Exam eligibility</div>
      <h1 style={s.title}>{title}</h1>
      {sub && <p style={s.sub}>{sub}</p>}
    </header>
  );

  return (
    <div style={s.page}>
      <div style={s.wrap}>
        {view === 'loading' && (<>{header('Exam eligibility')}<div style={{ ...s.card, textAlign: 'center' }}>Loading…</div></>)}

        {/* ── 1. Choose your name ─────────────────────────────────────── */}
        {view === 'pick' && (
          <>
            {header('Can I take the exam?', 'Find your name, then type your private code.')}
            {notice && <div style={s.info}>{notice}</div>}
            {error && <div style={s.error}>{error}</div>}
            <div style={s.listCard}>
              {hasWeekend && !askedClass && (
                <div role="group" aria-label="Class" style={{ ...s.seg, marginBottom: 8 }}>
                  {(['weekday', 'weekend'] as const).map(c => (
                    <button key={c} aria-pressed={classType === c && !q}
                      // On a small phone the class name wraps rather than being cut off.
                      style={{ ...s.segBtn(classType === c && !q), height: 'auto', minHeight: 40, padding: '6px', whiteSpace: 'normal', lineHeight: 1.15 }}
                      onClick={() => { setClassType(c); setQuery(''); }}>{classTitle(levels, c)}</button>
                  ))}
                </div>
              )}
              <div role="group" aria-label="Section" style={s.seg}>
                {([1, 2] as const).map(n => (
                  <button key={n} aria-pressed={section === n && !q} style={s.segBtn(section === n && !q)}
                    onClick={() => { setSection(n); setQuery(''); }}>Section {n}</button>
                ))}
              </div>

              <label style={{ position: 'relative', display: 'block', marginTop: 12 }}>
                <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Search your name</span>
                <SearchIcon />
                <input style={s.search} placeholder="Search your name" value={query} onChange={e => setQuery(e.target.value)} />
              </label>

              <div style={{ marginTop: 6 }}>
                {visible.length === 0 && (
                  <div style={{ padding: '22px 10px', color: '#64748B', textAlign: 'center' }}>
                    {q ? 'No match. Try fewer letters.' : `No names in Section ${section}. Try the other section.`}
                  </div>
                )}
                {visible.map((r, i) => (
                  <button key={r.id} style={s.row(i === visible.length - 1)} aria-label={`Choose ${r.name}`}
                    onClick={() => { setPicked(r); setCode(''); setError(''); setNotice(''); setView('code'); }}>
                    <span style={{ minWidth: 0 }}>
                      <span style={s.rowName}>{r.name}</span>
                      {/* A search looks in every class and section, so say which. */}
                      {q && <span style={s.rowSub}>{hasWeekend ? `${classTitle(levels, r.classType)} · ` : ''}Section {r.section}</span>}
                    </span>
                    <Chevron />
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {/* ── 2. Type your code ───────────────────────────────────────── */}
        {view === 'code' && picked && (
          <>
            {header('Type your private code')}
            <div style={s.card}>
              <p style={s.bigName}>{picked.name}</p>
              <p style={{ ...s.sub, textAlign: 'center' }}>{classTitle(levels, picked.classType)} · Section {picked.section}</p>
              <input
                style={s.codeInput} value={digits} autoFocus
                inputMode="numeric" pattern="[0-9]*" autoComplete="off" maxLength={7}
                placeholder="000000" aria-label="Your 6-digit code"
                onChange={e => { setCode(e.target.value); setError(''); }}
                onKeyDown={e => { if (e.key === 'Enter' && digits.length === 6 && !busy) check(picked.id, digits, remember); }}
              />
              {error && <div style={s.error}>{error}</div>}
              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: '0.95rem', color: '#3F4C63', margin: '0 0 16px', cursor: 'pointer' }}>
                <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} style={{ width: 18, height: 18 }} />
                Remember me on this device
              </label>
              <button style={{ ...s.primary, opacity: digits.length === 6 && !busy ? 1 : 0.5 }}
                disabled={digits.length !== 6 || busy}
                onClick={() => check(picked.id, digits, remember)}>
                {busy ? 'Checking…' : 'Check my eligibility'}
              </button>
              <button style={s.secondary} onClick={() => { setPicked(null); setError(''); setView('pick'); }}>That's not me — go back</button>
              <p style={s.small}>Your code is on the paper slip from your teacher. Lost it? Ask your teacher for a new one.</p>
            </div>
          </>
        )}

        {/* ── 3. The answer ───────────────────────────────────────────── */}
        {view === 'result' && result && (
          <>
            {header(result.name, `${classTitle(levels, result.classType)} · Section ${result.section}`)}
            {!result.exam ? (
              <div style={{ ...s.card, textAlign: 'center' }}>
                <p style={{ fontSize: '1.15rem', fontWeight: 600, color: '#0F172A', margin: '0 0 8px' }}>No exam yet</p>
                <p style={{ margin: 0, lineHeight: 1.6 }}>Your teacher has not set up the next exam yet. Please check again later.</p>
              </div>
            ) : (() => {
              const ex = result.exam!;
              const tone = result.eligible ? TONE.eligible : result.ended ? TONE.no : TONE.notYet;
              const pct = Math.min(100, ex.minDays > 0 ? (result.credited / ex.minDays) * 100 : 100);
              const message = result.eligible
                ? <>You have enough attendance to take the <strong>{ex.name}</strong>.</>
                : result.ended
                ? <>You did not reach the minimum attendance for the <strong>{ex.name}</strong>. Please speak to your teacher.</>
                : result.daysLeft >= result.short
                ? <>You need <strong>{plural(result.short, 'more day', 'more days')}</strong>. There {result.daysLeft === 1 ? 'is' : 'are'} {plural(result.daysLeft, 'class day', 'class days')} left before the {ex.name}.</>
                : <>You need <strong>{plural(result.short, 'more day', 'more days')}</strong>, but only {plural(result.daysLeft, 'class day is', 'class days are')} left. Please speak to your teacher about a make-up class.</>;
              return (
                <div style={s.card}>
                  <p style={{ margin: '0 0 10px', fontSize: '0.8rem', fontWeight: 700, letterSpacing: '0.5px', textTransform: 'uppercase', color: '#64748B', textAlign: 'center' }}>{ex.name}</p>
                  <div style={{ background: tone.bg, color: tone.fg, borderRadius: 16, padding: '18px 16px', textAlign: 'center', marginBottom: 16 }}>
                    <div style={{ fontSize: '2rem', fontWeight: 700, lineHeight: 1.1 }}>{tone.word}</div>
                  </div>
                  <p style={{ margin: '0 0 18px', fontSize: '1.05rem', lineHeight: 1.6, color: '#0F172A', textAlign: 'center' }}>{message}</p>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6, fontSize: '0.95rem' }}>
                    <span style={{ color: '#3F4C63' }}>Your attendance</span>
                    <span style={{ fontWeight: 700, color: '#0F172A' }}>{plural(result.credited, 'day', 'days')} · {fmtDays(ex.minDays)} needed</span>
                  </div>
                  <div style={{ height: 12, background: '#EEF0F6', borderRadius: 9999, overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: tone.bar, borderRadius: 9999 }} />
                  </div>

                  <p style={s.small}>
                    {result.notStarted
                      ? <>Counting starts on {prettyDate(ex.from)} and ends on {prettyDate(ex.to)}.</>
                      : <>Counting class days from {prettyDate(ex.from)} to {prettyDate(ex.to)}.</>}
                    <br />A late arrival counts as half a day. A make-up class counts as a full day.
                  </p>
                </div>
              );
            })()}

            {error && <div style={{ ...s.error, marginTop: 12 }}>{error}</div>}
            <button style={{ ...s.secondary, marginTop: 16 }} disabled={busy} onClick={() => me && check(me.s, me.k, Boolean(readStore()))}>
              {busy ? 'Checking…' : 'Check again'}
            </button>
            <button style={s.secondary} onClick={forget}>Not you? Use a different name</button>
            <p style={s.small}>Your code is private. Please do not share it.</p>
          </>
        )}
      </div>
    </div>
  );
}

export default EligibilityPage;