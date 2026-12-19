import React, { useState, useEffect, useCallback } from 'react';
import { getSupabaseClient } from '../supabaseClient';
import { windowFor, isCheckInOpen, nowInNewYork, todayInNewYork, rulesFor, type ScheduleConfig, DEFAULT_SCHEDULE, normaliseSchedule, type ClassLevels, normaliseLevels, classTitle, LEVEL_OPTIONS } from './attendanceScoring';
import { SerifAmp } from './LitLearnLogo';

// Public, no-login attendance check-in. Students scan the QR on the
// classroom screen, find their name in a list, and CONFIRM before their
// arrival is stamped — a wrong tap can always be backed out of.
// Mounted at /checkin, outside the app chrome and outside any Clerk gate.

type ClassType = 'weekday' | 'weekend';
type Session = 'single' | 'morning' | 'afternoon';

interface Student { id: string; name: string; section: number; }

const INDIGO = '#4F46E5';
const GREEN = '#059669';

// Which classes are split into two sections. Both are, now that the weekend
// has grown. Keep this in step with hasSections in AttendancePortal.
const HAS_SECTIONS: Record<ClassType, boolean> = {
  weekday: true,
  weekend: true,
};
// Under the class name: the sections and today's date. The hours are in the
// status line, which follows the saved schedule.
const classSub = (c: ClassType, today: string): string =>
  `${HAS_SECTIONS[c] ? 'Sections 1 & 2 · ' : ''}${new Date(`${today}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}`;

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
const PlusCircle = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#B45309" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></svg>
);
const BigTick = () => (
  <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke={GREEN} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="Checked in"><path d="M20 6 9 17l-5-5" /></svg>
);

const s: Record<string, any> = {
  page: { fontFamily: '"Fredoka", sans-serif', background: '#F4F6FA', minHeight: '100vh', color: '#0F172A', padding: '22px 16px 64px', boxSizing: 'border-box' },
  wrap: { maxWidth: 560, margin: '0 auto' },

  head: { textAlign: 'center', marginBottom: 18 },
  title: { fontSize: '1.75rem', fontWeight: 600, letterSpacing: '-0.5px', margin: '18px 0 4px' },
  sub: { color: '#64748B', fontSize: '0.95rem', margin: 0 },
  status: (tone: 'green' | 'amber') => ({
    display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 14, borderRadius: 18, padding: '7px 14px', textAlign: 'left',
    fontSize: '0.88rem', fontWeight: 600,
    background: tone === 'green' ? '#ECFDF5' : '#FFFBEB', color: tone === 'green' ? '#047857' : '#B45309',
  }),
  statusDot: (tone: 'green' | 'amber') => ({ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, background: tone === 'green' ? '#10B981' : '#F59E0B' }),

  // the white card that holds the list, and the one for messages
  listCard: { background: '#fff', border: '1px solid #E2E8F0', borderRadius: 20, padding: 14, boxShadow: '0 1px 2px rgba(15,23,42,0.04)' },
  card: { background: '#fff', border: '1px solid #E2E8F0', borderRadius: 20, padding: '36px 24px', textAlign: 'center' as const, color: '#3F4C63', boxShadow: '0 1px 2px rgba(15,23,42,0.04)' },
  cardTitle: { fontSize: '1.15rem', fontWeight: 600, margin: '0 0 8px', color: '#0F172A' },

  seg: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 4, background: '#F1F5F9', borderRadius: 12, padding: 4 },
  segBtn: (active: boolean) => ({
    height: 40, border: 'none', borderRadius: 9, cursor: 'pointer', fontFamily: 'inherit', fontSize: '1rem',
    fontWeight: active ? 600 : 500, background: active ? '#fff' : 'transparent', color: active ? '#4338CA' : '#64748B',
    boxShadow: active ? '0 1px 3px rgba(15,23,42,0.12)' : 'none',
  }),
  search: { fontFamily: 'inherit', width: '100%', boxSizing: 'border-box' as const, height: 48, border: '1px solid #E2E8F0', borderRadius: 12, padding: '0 14px 0 42px', fontSize: '1rem', color: '#0F172A', background: '#fff' },
  input: { fontFamily: 'inherit', width: '100%', boxSizing: 'border-box' as const, height: 48, border: '1px solid #CBD5E1', borderRadius: 12, padding: '0 14px', fontSize: '1.02rem', color: '#0F172A', background: '#fff' },
  label: { display: 'block', marginBottom: 6, fontSize: '0.88rem', fontWeight: 600, color: '#3F4C63' },
  visitorBtn: { width: '100%', display: 'flex', alignItems: 'center', gap: 10, height: 48, margin: '8px 0 2px', padding: '0 14px', border: '1px solid #FDE68A', borderRadius: 12, background: '#FFFBEB', color: '#92400E', fontFamily: 'inherit', fontSize: '0.95rem', fontWeight: 600, cursor: 'pointer', textAlign: 'left' as const },
  row: (done: boolean, last: boolean) => ({
    width: '100%', minHeight: 56, textAlign: 'left' as const, fontFamily: 'inherit', cursor: done ? 'default' : 'pointer',
    display: 'flex', alignItems: 'center', gap: 12,
    background: '#fff', border: 'none', borderBottom: last ? 'none' : '1px solid #F1F5F9',
    padding: '8px 6px',
  }),
  // green check square, shown only once a student is checked in
  avatar: { width: 32, height: 32, borderRadius: 10, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: GREEN, color: '#fff' },
  rowName: { fontWeight: 600, fontSize: '1.05rem', color: '#0F172A' },
  stamp: { marginLeft: 'auto', background: '#ECFDF5', color: GREEN, borderRadius: 9999, padding: '5px 12px', fontWeight: 700, fontSize: '0.82rem', whiteSpace: 'nowrap' as const },
  note: { padding: '12px 14px', margin: '8px 0 2px', background: '#F8FAFC', borderRadius: 12, color: '#3F4C63', fontSize: '0.9rem', textAlign: 'center' as const, lineHeight: 1.5 },

  overlay: { position: 'fixed' as const, inset: 0, background: 'rgba(15,23,42,0.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', zIndex: 999 },
  sheet: { background: '#fff', borderRadius: '24px 24px 0 0', padding: '12px 20px calc(28px + env(safe-area-inset-bottom))', width: 'min(560px, 100vw)', boxSizing: 'border-box' as const, textAlign: 'center' as const },
  grabber: { width: 40, height: 5, borderRadius: 9999, background: '#E2E8F0', margin: '0 auto 18px' },
  bigName: { fontSize: '1.5rem', fontWeight: 600, margin: '0 0 4px', letterSpacing: '-0.4px' },
  confirmBtn: { fontFamily: 'inherit', width: '100%', height: 52, background: INDIGO, color: '#fff', border: 'none', borderRadius: 14, fontWeight: 600, fontSize: '1.05rem', cursor: 'pointer', marginTop: 20 },
  notMeBtn: { fontFamily: 'inherit', width: '100%', height: 48, background: '#fff', color: '#3F4C63', border: '1px solid #E2E8F0', borderRadius: 14, fontWeight: 600, fontSize: '0.98rem', cursor: 'pointer', marginTop: 10 },
  visitingTag: { display: 'inline-block', background: '#FFFBEB', color: '#92400E', border: '1px solid #FDE68A', borderRadius: 9999, padding: '3px 12px', fontSize: '0.8rem', fontWeight: 600 },

  // the link to the exam eligibility page, the same width as the card
  eligLink: { display: 'flex', alignItems: 'center', justifyContent: 'center', height: 52, marginTop: 16, background: '#fff', color: INDIGO, border: '1px solid #E2E8F0', borderRadius: 14, fontWeight: 600, fontSize: '1rem', textDecoration: 'none' },
  footNote: { margin: '14px 0 0', textAlign: 'center' as const, fontSize: '0.88rem', color: '#64748B' },
};

function toHM(iso: string): string {
  const d = new Date(iso);
  let h = d.getHours();
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${String(d.getMinutes()).padStart(2, '0')} ${ampm}`;
}
function hm24To12(hm: string | undefined): string {
  if (!hm) return '';
  const [H, M] = hm.split(':').map(Number);
  const ampm = H >= 12 ? 'PM' : 'AM';
  // A no-break space, so a time never splits across two lines on a small phone.
  return `${H % 12 || 12}:${String(M).padStart(2, '0')}\u00A0${ampm}`;
}
// This phone's ID: a random number made the first time the page opens and
// kept in the browser. Supabase lets one phone check in one student a day.
const DEVICE_KEY = 'll_checkin_device';
const DONE_KEY = 'll_checkin_done';   // { date, name } of this phone's check-in today
function deviceId(): string {
  const make = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto)
    ? crypto.randomUUID().replace(/-/g, '')
    : Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id || id.length < 16) { id = make(); localStorage.setItem(DEVICE_KEY, id); }
    return id;
  } catch {
    return make();   // storage blocked: this page load still gets an ID
  }
}
function readDone(): { date: string; name: string } | null {
  try { const r = localStorage.getItem(DONE_KEY); return r ? JSON.parse(r) : null; } catch { return null; }
}
function saveDone(date: string, name: string) {
  try { localStorage.setItem(DONE_KEY, JSON.stringify({ date, name })); } catch { /* ignore */ }
}
// The database says no: this phone has already checked someone in today.
const isPhoneUsed = (e: any) => String(e?.message || '').includes('attendance_logs_device_day');

// The QR on the classroom screen carries ?c=class&s=session&t=token
function urlParams() {
  if (typeof window === 'undefined') return { c: null, s: null, t: null };
  const q = new URLSearchParams(window.location.search);
  return { c: q.get('c'), s: q.get('s'), t: q.get('t') };
}
function defaultClass(): ClassType {
  const day = new Date().getDay(); // 5 = Fri, 6 = Sat
  return day === 5 || day === 6 ? 'weekend' : 'weekday';
}
// Weekend students scan once, and it always records the morning session.
// The teacher marks the afternoon in the portal.
function defaultSession(cls: ClassType): Session {
  return cls === 'weekend' ? 'morning' : 'single';
}

export function CheckInPage() {
  const params = urlParams();
  const [classType] = useState<ClassType>(
    params.c === 'weekend' || params.c === 'weekday' ? params.c : defaultClass(),
  );
  // The QR carries the session; otherwise work it out from the clock so a
  // weekend student who scans after lunch lands in the afternoon session.
  const [session] = useState<Session>(
    params.s === 'single' || params.s === 'morning' || params.s === 'afternoon'
      ? params.s
      : defaultSession(params.c === 'weekend' ? 'weekend' : defaultClass()),
  );


  const [students, setStudents] = useState<Student[]>([]);
  const [done, setDone] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState<Student | null>(null);
  const [notice, setNotice] = useState('');
  const [device] = useState<string>(deviceId);
  // Who this phone has already checked in today, if anyone.
  const [phoneDone, setPhoneDone] = useState<string | null>(() => {
    const d = readDone();
    return d && d.date === todayInNewYork() ? d.name : null;
  });
  const [phoneUsed, setPhoneUsed] = useState(false);
  const [section, setSection] = useState<1 | 2>(1);   // split classes only
  const [query, setQuery] = useState('');
  const [schedule, setSchedule] = useState<ScheduleConfig>(DEFAULT_SCHEDULE);
  // Each class's level, from the teacher's Settings. null until loaded.
  const [levels, setLevels] = useState<ClassLevels | null>(null);


  const [visitorMode, setVisitorMode] = useState(false);
  const [showVisitor, setShowVisitor] = useState(false);
  const [vName, setVName] = useState('');
  const [vLevel, setVLevel] = useState('');
  const [vSection, setVSection] = useState('');
  const [vDone, setVDone] = useState<{ name: string; at: string } | null>(null);
  const [vConfirm, setVConfirm] = useState<{ name: string; level: string; section: string } | null>(null);
  // The "You're checked in" screen, shown right after a check-in.
  const [justDone, setJustDone] = useState<{ name: string; detail: string; at: string; late: boolean; visiting?: string } | null>(null);

  const [clock, setClock] = useState<string>(nowInNewYork());
  // The day this page was opened. A page left open overnight is refused, so
  // the student has to scan today's code on the classroom screen.
  const [openedOn] = useState<string>(todayInNewYork());
  const [today, setToday] = useState<string>(todayInNewYork());
  useEffect(() => {
    const t = setInterval(() => { setClock(nowInNewYork()); setToday(todayInNewYork()); }, 20000);
    return () => clearInterval(t);
  }, []);
  const open = isCheckInOpen(session, clock, schedule);
  const staleDay = today !== openedOn;
  const noCode = !params.t;

  const supabase = getSupabaseClient(); // no token -> anonymous/public
  const info = { title: classTitle(levels, classType), sub: classSub(classType, today) };
  // The line under the date: open, and on time until when.
  const rules = rulesFor(session, schedule);
  // Two parts, so on a small phone the line breaks at the dot, not mid-idea.
  const status: { tone: 'green' | 'amber'; parts: [string, string] } | null =
    staleDay || noCode || !open ? null
    : clock <= rules.graceEnd
      ? { tone: 'green', parts: ['Check-in open', `on time until ${hm24To12(rules.graceEnd)}`] }
      : { tone: 'amber', parts: [`Check-in open until ${hm24To12(rules.checkinClose)}`, `late after ${hm24To12(rules.graceEnd)}`] };
  const isLateNow = () => nowInNewYork() > rules.graceEnd;

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    const { data: roster } = await supabase
      .from('attendance_students')
      .select('id, name, section')
      .eq('class_type', classType)
      .eq('active', true)
      .order('name', { ascending: true });

    const { data: logs } = await supabase
      .from('attendance_logs')
      .select('student_id, check_in')
      .eq('session', session)
      .eq('log_date', new Date().toLocaleDateString('en-CA'));

    const map: Record<string, string> = {};
    (logs || []).forEach((l: any) => { if (l.check_in) map[l.student_id] = l.check_in; });

    const { data: schedRow } = await supabase
      .from('attendance_settings')
      .select('value')
      .eq('key', 'schedule')
      .maybeSingle();
    setSchedule(normaliseSchedule(schedRow?.value));

    const { data: clsRow } = await supabase
      .from('attendance_settings').select('value').eq('key', 'classes').maybeSingle();
    setLevels(normaliseLevels(clsRow?.value));

    const { data: vmRow } = await supabase
      .from('attendance_settings').select('value').eq('key', 'visitor_mode').maybeSingle();
    // Visitor mode lasts only for the day the teacher switched it on.
    const vm = vmRow?.value as any;
    setVisitorMode(Boolean(vm?.enabled) && vm?.date === todayInNewYork());

    setStudents((roster || []).map((r: any) => ({ id: r.id, name: r.name, section: r.section ?? 1 })));
    setDone(map);
    if (!quiet) setLoading(false);
  }, [classType, session]);

  useEffect(() => { load(); }, [load]);

  // Keep an already-open page current: if the teacher adds a student, or
  // someone else checks in, this picks it up without anyone refreshing.
  useEffect(() => {
    const t = setInterval(() => load(true), 25000);
    return () => clearInterval(t);
  }, [load]);

  const submitVisitor = async () => {
    const name = (vConfirm?.name || vName).trim();
    const level = vConfirm?.level || vLevel;
    const sectionPick = vConfirm?.section || vSection;
    if (!name || !level || !sectionPick || saving) return;
    setSaving(true);
    const today = new Date().toLocaleDateString('en-CA');
    const label = `${level} · Section ${sectionPick}`;
    // Visitors belong to whichever class page they scanned into, so their
    // check-in uses that class's current session.
    const vClass = classType;
    const { data: created, error: e1 } = await supabase
      .from('attendance_students')
      .insert({ name, class_type: 'visitor', section: Number(sectionPick), active: true, visitor_level: label, visitor_date: today, visitor_class: vClass })
      .select('id').single();
    if (e1 || !created) { setShowVisitor(false); setVConfirm(null); setNotice('Could not add you right now — please tell your teacher.'); setSaving(false); return; }
    const nowIso = new Date().toISOString();
    const { error: e2 } = await supabase.from('attendance_logs')
      .insert({ student_id: created.id, session, check_in: nowIso, token: params.t, device_id: device });
    if (e2 && isPhoneUsed(e2)) {
      setShowVisitor(false); setVConfirm(null); setSaving(false);
      setPhoneUsed(true);
      return;
    }
    if (e2) {
      // The code ran out (or the page is old): do not claim they are checked in.
      setShowVisitor(false); setVConfirm(null); setSaving(false);
      setNotice('That QR code is out of date — please scan the QR code on the classroom screen again.');
      return;
    }
    saveDone(todayInNewYork(), name); setPhoneDone(name);
    setVDone({ name, at: toHM(nowIso) });
    setJustDone({ name, detail: `In ${info.title} · Section ${sectionPick} today`, at: toHM(nowIso), late: isLateNow(), visiting: `Visiting student · ${level}` });
    setShowVisitor(false); setVConfirm(null); setVName(''); setVLevel(''); setVSection(''); setSaving(false);
  };

  const confirmCheckIn = async () => {
    const student = confirming;
    if (!student || saving) return;
    setSaving(true);
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from('attendance_logs')
      .insert({ student_id: student.id, session, check_in: nowIso, token: params.t, device_id: device });

    if (!error) {
      saveDone(todayInNewYork(), student.name); setPhoneDone(student.name);
      setDone(prev => ({ ...prev, [student.id]: nowIso }));
      setJustDone({
        name: student.name,
        detail: `${info.title}${HAS_SECTIONS[classType] ? ` · Section ${student.section}` : ''}`,
        at: toHM(nowIso), late: isLateNow(),
      });
    } else if (isPhoneUsed(error)) {
      setPhoneUsed(true);
    } else if (error.code === '23505') {
      await load(); // already in earlier — keep their first, real time
    } else {
      setNotice('That QR code is out of date — please scan the QR code on the classroom screen again.');
    }
    setSaving(false);
    setConfirming(null);
  };

  // Section chips narrow the list; search narrows it further. A searching
  // student sees matches from either section, so nobody gets stuck on the
  // wrong chip.
  const q = query.trim().toLowerCase();
  const visible = students.filter(st => {
    if (q) return st.name.toLowerCase().includes(q);
    return HAS_SECTIONS[classType] ? st.section === section : true;
  });

  const msgCard = (title: string, body: React.ReactNode) => (
    <div style={s.card}>
      <p style={s.cardTitle}>{title}</p>
      <p style={{ margin: 0, lineHeight: 1.6 }}>{body}</p>
    </div>
  );

  return (
    <div style={s.page}>
      <div style={s.wrap}>
        <header style={s.head}>
          <Brand />
          <h1 style={s.title}>{info.title}</h1>
          <p style={s.sub}>{info.sub}</p>
          {status && !justDone && (
            <span style={s.status(status.tone)}><span style={s.statusDot(status.tone)} />
              <span><span style={{ whiteSpace: 'nowrap' }}>{status.parts[0]} ·</span> <span style={{ whiteSpace: 'nowrap' }}>{status.parts[1]}</span></span>
            </span>
          )}
        </header>

        {justDone ? (
          <>
            <div style={{ ...s.card, padding: '32px 24px 26px' }}>
              <div style={{ width: 88, height: 88, margin: '0 auto', borderRadius: '50%', background: '#ECFDF5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><BigTick /></div>
              <p style={{ fontSize: '1.75rem', fontWeight: 600, letterSpacing: '-0.5px', margin: '18px 0 6px', color: '#0F172A' }}>You're checked in</p>
              <p style={{ fontSize: '1.25rem', fontWeight: 600, margin: 0, color: '#0F172A' }}>{justDone.name}</p>
              {justDone.visiting && <p style={{ margin: '8px 0 0' }}><span style={s.visitingTag}>{justDone.visiting}</span></p>}
              <p style={{ margin: '6px 0 0', fontSize: '0.95rem', color: '#64748B' }}>{justDone.detail}</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12, margin: '20px 0 16px', padding: '14px 16px', background: '#F8FAFC', borderRadius: 14, textAlign: 'left' }}>
                <div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 600, letterSpacing: '0.8px', textTransform: 'uppercase', color: '#64748B' }}>Time</div>
                  <div style={{ marginTop: 4, fontSize: '1.25rem', fontWeight: 600, color: '#0F172A' }}>{justDone.at}</div>
                </div>
                <div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 600, letterSpacing: '0.8px', textTransform: 'uppercase', color: '#64748B' }}>Status</div>
                  <span style={{ display: 'inline-block', marginTop: 6, borderRadius: 9999, padding: '3px 12px', fontSize: '1rem', fontWeight: 600, background: justDone.late ? '#FFFBEB' : '#ECFDF5', color: justDone.late ? '#B45309' : '#047857' }}>
                    {justDone.late ? 'Late' : 'On time'}
                  </span>
                </div>
              </div>
              <p style={{ margin: 0, fontSize: '0.95rem', color: '#64748B' }}>You can close this page now.</p>
            </div>
            {!justDone.visiting && (
              <a href={`/eligibility?c=${classType}`} style={s.eligLink}>Check my exam eligibility</a>
            )}
            <p style={s.footNote}>Wrong name? Please tell your teacher.</p>
          </>
        ) : (
          <>
            {staleDay ? msgCard('Please scan again', <>This page is from an earlier day.<br />Please scan the QR code on the classroom screen again.</>)
            : noCode ? msgCard('Scan the QR code to check in', <>Please scan the QR code on the classroom screen with your phone camera.</>)
            : !open ? msgCard('Check-in is closed', <>It opens at {hm24To12(windowFor(session, schedule)?.open)} and closes at {hm24To12(windowFor(session, schedule)?.close)}.<br />If you are here and it will not open, tell your teacher.</>)
            : phoneUsed ? msgCard('This phone has already checked in today', <>{phoneDone ? <>It checked in <strong>{phoneDone}</strong>. </> : null}Each phone can check in one student a day.<br />If this is a mistake, please tell your teacher.</>)
            : notice ? msgCard('Please scan again', notice)
            : loading ? <div style={s.card}>Loading…</div>
            : students.length === 0 && !visitorMode ? <div style={s.card}>No students on this list yet. Your teacher will add you.</div>
            : (
              <div style={s.listCard}>
                {HAS_SECTIONS[classType] && (
                  <div role="group" aria-label="Section" style={s.seg}>
                    {([1, 2] as const).map(n => (
                      <button key={n} aria-pressed={section === n && !query} style={s.segBtn(section === n && !query)}
                        onClick={() => { setSection(n); setQuery(''); }}>Section {n}</button>
                    ))}
                  </div>
                )}

                <label style={{ position: 'relative', display: 'block', marginTop: HAS_SECTIONS[classType] ? 12 : 0 }}>
                  <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Search your name</span>
                  <SearchIcon />
                  <input style={s.search} placeholder="Search your name" value={query} onChange={e => setQuery(e.target.value)} />
                </label>

                {visitorMode && !vDone && !phoneDone && (
                  <button style={s.visitorBtn} onClick={() => setShowVisitor(true)}><PlusCircle />Not on the list? Add your name</button>
                )}
                {phoneDone && (
                  <div style={s.note}>This phone has checked in <strong>{phoneDone}</strong> today. Each phone can check in one student a day.</div>
                )}
                {vDone && (
                  <div style={{ ...s.note, background: '#F0FDF4', color: '#065F46', fontWeight: 600 }}>{vDone.name} checked in as a visiting student · {vDone.at}</div>
                )}

                <div style={{ marginTop: 6 }}>
                  {visible.length === 0 && (
                    <div style={{ padding: '22px 10px', color: '#64748B', textAlign: 'center' }}>
                      {students.length === 0
                        ? 'No students on this list yet.'
                        : query
                        ? 'No match. Try fewer letters, or the other section.'
                        : `No students in Section ${section}. Try the other section.`}
                    </div>
                  )}
                  {visible.map((st, i) => {
                    const isDone = !!done[st.id];
                    return (
                      <button key={st.id} style={s.row(isDone, i === visible.length - 1)}
                        onClick={() => !isDone && setConfirming(st)} disabled={isDone}
                        aria-label={isDone ? `${st.name}, checked in at ${toHM(done[st.id])}` : `Check in ${st.name}`}>
                        {isDone && <span style={s.avatar}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg></span>}
                        <span style={s.rowName}>{st.name}</span>
                        {isDone ? <span style={s.stamp}>in {toHM(done[st.id])}</span> : <Chevron />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Works in class and at home: it needs the student's own code, not this QR. */}
            <a href={`/eligibility?c=${classType}`} style={s.eligLink}>Check my exam eligibility</a>
          </>
        )}
      </div>

      {/* visitor confirmation — check the details before recording */}
      {vConfirm && (
        <div style={s.overlay} onClick={() => !saving && setVConfirm(null)}>
          <div style={s.sheet} onClick={e => e.stopPropagation()}>
            <div style={s.grabber} />
            <p style={{ color: '#64748B', fontSize: '0.8rem', margin: '0 0 6px', textTransform: 'uppercase', letterSpacing: '0.6px', fontWeight: 700 }}>
              Checking in as
            </p>
            <p style={s.bigName}>{vConfirm.name}</p>
            <p style={{ color: '#3F4C63', fontSize: '0.95rem', fontWeight: 500, margin: 0 }}>
              {vConfirm.level} · Section {vConfirm.section} · {hm24To12(clock)}
            </p>
            <p style={{ color: '#64748B', fontSize: '0.88rem', margin: '10px 0 0' }}>
              Visiting {info.title}
            </p>
            <button style={s.confirmBtn} onClick={submitVisitor} disabled={saving}>
              {saving ? 'Checking you in…' : 'Yes, check me in'}
            </button>
            <button
              style={s.notMeBtn}
              onClick={() => { setVConfirm(null); setShowVisitor(true); }}
              disabled={saving}
            >Go back and change</button>
          </div>
        </div>
      )}

      {/* visitor sheet — walk-ins from a combined class */}
      {showVisitor && (
        <div style={s.overlay} onClick={() => !saving && setShowVisitor(false)}>
          <div style={{ ...s.sheet, textAlign: 'left' }} onClick={e => e.stopPropagation()}>
            <div style={s.grabber} />
            <span style={s.visitingTag}>Visiting student</span>
            <p style={{ ...s.bigName, margin: '10px 0 4px' }}>Add your name</p>
            <p style={{ margin: '0 0 16px', fontSize: '0.95rem', color: '#64748B' }}>Only for students visiting from another class today.</p>

            <label style={{ display: 'block', marginBottom: 12 }}>
              <span style={s.label}>Your full name</span>
              <input style={{ ...s.input, fontWeight: vName ? 600 : 400 }} placeholder="First and last name" value={vName}
                onChange={e => setVName(e.target.value.toUpperCase())} autoComplete="name" />
            </label>

            <label style={{ display: 'block', marginBottom: 12 }}>
              <span style={s.label}>Your level</span>
              <select style={{ ...s.input, cursor: 'pointer', color: vLevel ? '#0F172A' : '#94A3B8' }} value={vLevel} onChange={e => setVLevel(e.target.value)}>
                <option value="">Choose your level</option>
                {LEVEL_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </label>

            <div style={{ marginBottom: 4 }}>
              <span style={s.label} id="visitor-section-label">Your section</span>
              <div role="group" aria-labelledby="visitor-section-label" style={s.seg}>
                {['1', '2'].map(n => (
                  <button key={n} aria-pressed={vSection === n} style={s.segBtn(vSection === n)} onClick={() => setVSection(n)}>Section {n}</button>
                ))}
              </div>
            </div>

            <button
              style={{ ...s.confirmBtn, opacity: (vName.trim() && vLevel && vSection) ? 1 : 0.5 }}
              onClick={() => {
                setVConfirm({ name: vName.trim(), level: vLevel, section: vSection });
                setShowVisitor(false);
              }}
              disabled={!vName.trim() || !vLevel || !vSection}
            >Continue</button>
            <button style={s.notMeBtn} onClick={() => setShowVisitor(false)} disabled={saving}>Cancel</button>
          </div>
        </div>
      )}

      {/* confirm sheet — a wrong tap costs nothing */}
      {confirming && (
        <div style={s.overlay} onClick={() => !saving && setConfirming(null)}>
          <div style={s.sheet} onClick={e => e.stopPropagation()}>
            <div style={s.grabber} />
            <p style={{ color: '#64748B', fontSize: '0.8rem', margin: '0 0 6px', textTransform: 'uppercase', letterSpacing: '0.6px', fontWeight: 700 }}>
              Checking in as
            </p>
            <p style={s.bigName}>{confirming.name}</p>
            <p style={{ color: '#3F4C63', fontSize: '0.95rem', fontWeight: 500, margin: 0 }}>
              {info.title}
              {HAS_SECTIONS[classType] ? ` · Section ${confirming.section}` : ''}
              {' · '}{hm24To12(clock)}
            </p>
            <button style={s.confirmBtn} onClick={confirmCheckIn} disabled={saving}>
              {saving ? 'Checking you in…' : 'Yes, check me in'}
            </button>
            <button style={s.notMeBtn} onClick={() => setConfirming(null)} disabled={saving}>
              That's not me — go back
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default CheckInPage;