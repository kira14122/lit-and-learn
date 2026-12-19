import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { QRCodeSVG } from 'qrcode.react';
import { getSupabaseClient } from '../supabaseClient';
import {
  normaliseSchedule, testingActive, rulesFor, nowInNewYork, todayInNewYork, DEFAULT_SCHEDULE,
  type ScheduleConfig, type ClassLevels, normaliseLevels, classTitle,
} from './attendanceScoring';
import type { Closure } from './attendanceEligibility';
import { SerifAmp } from './LitLearnLogo';

// Shown on the classroom screen (TV, PC, laptop or your phone).
// Displays a QR code that changes every 5 minutes, so a code texted to
// someone outside the room is dead before it is useful. Keep this open
// in a small window on your laptop for latecomers.
//
// The whole screen is drawn at one fixed size and scaled to fit the window,
// so it never scrolls and looks the same on a TV, a projector or a laptop.
// Your buttons sit at the bottom and hide when the mouse is still.
//
// Teacher-only: mount it behind the same admin gate as the portal.

type ClassType = 'weekday' | 'weekend';
type Session = 'single' | 'morning' | 'afternoon';

interface Arrival { name: string; at: string; section: number; level?: string; }

const INDIGO = '#4F46E5';
const NAVY = '#0F172A';
const PANEL = '#1E293B';
const LINE = '#334155';
const MUTED = '#94A3B8';
// One row of the arrivals list, in screen pixels. The list shows as many rows
// as fit, newest first, and sums up the rest.
const ROW_H = 44;
// An arrival this recent is highlighted and says "just now".
const JUST_NOW_MS = 60_000;
// The check-in time comes from the student's phone, so allow for a phone
// whose clock runs a little fast, but not for one that is hours out.
const isFresh = (iso: string, now: number) => {
  const ago = now - Date.parse(iso);
  return ago > -JUST_NOW_MS && ago < JUST_NOW_MS;
};
// The buttons hide after this long without the mouse moving.
const IDLE_MS = 3000;

function defaultClass(): ClassType {
  const d = new Date().getDay(); // 5 = Fri, 6 = Sat
  return d === 5 || d === 6 ? 'weekend' : 'weekday';
}
// Students scan once a day; the weekend QR always carries the morning
// session and the teacher marks the afternoon in the portal.
function defaultSession(c: ClassType): Session {
  return c === 'weekend' ? 'morning' : 'single';
}
const toHM = (iso: string) => {
  const d = new Date(iso);
  let h = d.getHours();
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${String(d.getMinutes()).padStart(2, '0')}\u00A0${ampm}`;
};
function hm24To12(hm: string | undefined): string {
  if (!hm) return '';
  const [H, M] = hm.split(':').map(Number);
  return `${H % 12 || 12}:${String(M).padStart(2, '0')}\u00A0${H >= 12 ? 'PM' : 'AM'}`;
}

// ---- small pieces ----

function Brand() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
      <svg width="44" height="42" viewBox="0 0 96 92" aria-hidden="true">
        <path d="M48 4 C49.6 12 51.4 13.8 59.5 15.4 C51.4 17 49.6 18.8 48 27 C46.4 18.8 44.6 17 36.5 15.4 C44.6 13.8 46.4 12 48 4 Z" fill="#A5B4FC" />
        <path d="M46 40 C36 31 20 28 5 32 L5 80 C20 76 36 79 46 87 Z" fill="#fff" />
        <path d="M50 40 C60 31 76 28 91 32 L91 80 C76 76 60 79 50 87 Z" fill="#fff" />
        <path d="M12 42 C23 39.5 35 41.5 41 46" stroke={NAVY} strokeWidth="2.4" strokeLinecap="round" fill="none" opacity="0.55" />
        <path d="M84 42 C73 39.5 61 41.5 55 46" stroke={NAVY} strokeWidth="2.4" strokeLinecap="round" fill="none" opacity="0.55" />
      </svg>
      <span style={{ fontSize: 26, fontWeight: 600, letterSpacing: '-0.5px', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'baseline' }}>
        Lit<span style={{ margin: '0 0.16em', display: 'inline-flex' }}><SerifAmp h="0.82em" color="#A5B4FC" bold /></span>Learn
      </span>
    </div>
  );
}

const Badge = ({ n }: { n: number }) => (
  <span style={{
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 24, height: 22, padding: '0 7px',
    boxSizing: 'border-box', borderRadius: 9999, background: LINE, color: '#E2E8F0', fontSize: 13, fontWeight: 700, letterSpacing: 0,
  }}>{n}</span>
);

type Tone = 'green' | 'amber' | 'grey' | 'red';
const TONES: Record<Tone, { bg: string; fg: string; dot: string }> = {
  green: { bg: '#ECFDF5', fg: '#047857', dot: '#10B981' },
  amber: { bg: '#FFFBEB', fg: '#B45309', dot: '#F59E0B' },
  grey: { bg: '#F1F5F9', fg: '#475569', dot: '#94A3B8' },
  red: { bg: '#FEF2F2', fg: '#B91C1C', dot: '#EF4444' },
};

const Step = ({ n, children }: { n: number; children: React.ReactNode }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 22, fontWeight: 600, whiteSpace: 'nowrap' }}>
    <span style={{ width: 34, height: 34, borderRadius: '50%', background: INDIGO, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>{n}</span>
    {children}
  </div>
);

/** One list of arrivals, newest first, cut to the rows that fit. */
function ArrivalRows({ list, rows, now, empty }: { list: Arrival[]; rows: number; now: number; empty: string }) {
  if (list.length === 0) {
    return <div style={{ height: ROW_H, display: 'flex', alignItems: 'center', padding: '0 12px', color: '#64748B', fontSize: 17 }}>{empty}</div>;
  }
  const cut = list.length > rows;
  const shown = cut ? list.slice(0, Math.max(0, rows - 1)) : list;
  return (
    <>
      {shown.map((a, i) => {
        const fresh = isFresh(a.at, now);
        const last = i === shown.length - 1 && !cut;
        return (
          <div key={`${a.name}-${a.at}`} style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, height: ROW_H, flexShrink: 0,
            padding: '0 12px', fontSize: 18, borderRadius: fresh ? 10 : 0,
            background: fresh ? 'rgba(99,102,241,0.24)' : 'transparent',
            borderBottom: fresh || last ? 'none' : `1px solid ${LINE}`, boxSizing: 'border-box',
          }}>
            <span style={{ fontWeight: fresh ? 600 : 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{a.name}</span>
            <span style={{ color: fresh ? '#C7D2FE' : MUTED, fontSize: 16, flexShrink: 0 }}>{fresh ? 'just now' : toHM(a.at)}</span>
          </div>
        );
      })}
      {cut && (
        <div style={{ height: ROW_H, flexShrink: 0, display: 'flex', alignItems: 'center', padding: '0 12px', color: MUTED, fontSize: 16 }}>
          + {list.length - shown.length} more checked in earlier
        </div>
      )}
    </>
  );
}

export function CheckInDisplay() {
  const { getToken } = useAuth();
  const [classType, setClassType] = useState<ClassType>(defaultClass());
  const [session, setSession] = useState<Session>(defaultSession(defaultClass()));
  const [token, setToken] = useState<string | null>(null);
  const [tokenErr, setTokenErr] = useState<string>('');
  // The saved schedule: the status line and the testing notice follow it.
  const [schedule, setSchedule] = useState<ScheduleConfig>(DEFAULT_SCHEDULE);
  const [closures, setClosures] = useState<Closure[]>([]);
  // Each class's level, from Settings, for the title and buttons. null until loaded.
  const [levels, setLevels] = useState<ClassLevels | null>(null);
  const [arrivals, setArrivals] = useState<Arrival[]>([]);
  const [total, setTotal] = useState(0);
  const [hasSection2, setHasSection2] = useState(true);
  const [visitorArrivals, setVisitorArrivals] = useState<Arrival[]>([]);
  const [showList, setShowList] = useState(true);
  const [now, setNow] = useState(Date.now());

  // Matches the getToken({template:'supabase'}) call used elsewhere in
  // TeacherDashboard / GradingPortal.
  const authed = useCallback(async () => getSupabaseClient((await getToken({ template: 'supabase' })) ?? undefined), [getToken]);

  // --- current code, refreshed well inside the 5-minute slot ---
  const pullToken = useCallback(async () => {
    try {
      const sb = await authed();
      const { data, error } = await sb.rpc('attendance_current_token', { p_class: classType });
      if (error) setTokenErr(error.message);
      else { setTokenErr(''); setToken((data as string) || null); }
      // The settings load either way, so the title and times stay right.
      const { data: schedRow } = await sb.from('attendance_settings').select('value').eq('key', 'schedule').maybeSingle();
      setSchedule(normaliseSchedule(schedRow?.value));
      const { data: clsRow } = await sb.from('attendance_settings').select('value').eq('key', 'classes').maybeSingle();
      setLevels(normaliseLevels(clsRow?.value));
      // No-class days, so the screen can say so instead of "closed".
      const { data: calRow } = await sb.from('attendance_settings').select('value').eq('key', 'calendar').maybeSingle();
      const { data: ncRow } = await sb.from('attendance_settings').select('value').eq('key', 'no_class_days').maybeSingle();
      const cal = (calRow?.value as any) || {};
      const legacy = (((ncRow?.value as any)?.dates as string[]) || []).map(d => ({ from: d, to: d, label: 'No class' }));
      setClosures([...(Array.isArray(cal.closures) ? cal.closures : []), ...legacy]);
    } catch (e: any) {
      setTokenErr(e?.message || 'Could not get the code.');
    }
  }, [authed, classType]);

  useEffect(() => {
    pullToken();
    const t = setInterval(pullToken, 45000);
    return () => clearInterval(t);
  }, [pullToken]);

  // --- who has arrived so far ---
  const pullArrivals = useCallback(async () => {
    const sb = await authed();
    const today = new Date().toLocaleDateString('en-CA');

    const { data: roster } = await sb
      .from('attendance_students')
      .select('id, name, section')
      .eq('class_type', classType)
      .eq('active', true);

    // Visiting students from a combined class, kept in their own list.
    const { data: vRows } = await sb
      .from('attendance_students')
      .select('id, name, section, visitor_level, visitor_class')
      .eq('class_type', 'visitor')
      .eq('active', true)
      .eq('visitor_date', today);
    const visitorRoster = (vRows || []).filter((v: any) => (v.visitor_class || 'weekday') === classType);

    const { data: logs } = await sb
      .from('attendance_logs')
      .select('student_id, check_in')
      .eq('log_date', today)
      .eq('session', session);

    const build = (people: any[]): Arrival[] => {
      const byId = new Map<string, { name: string; level?: string; section: number }>();
      people.forEach((r: any) => byId.set(r.id, { name: r.name, level: r.visitor_level, section: Number(r.section) === 2 ? 2 : 1 }));
      return (logs || [])
        .filter((l: any) => l.check_in && byId.has(l.student_id))
        .map((l: any) => ({ ...byId.get(l.student_id)!, at: l.check_in }))
        .sort((a: Arrival, b: Arrival) => (a.at < b.at ? 1 : -1));
    };

    setArrivals(build(roster || []));
    setTotal((roster || []).length);
    setHasSection2((roster || []).some((r: any) => Number(r.section) === 2));
    setVisitorArrivals(build(visitorRoster));
  }, [authed, classType, session]);

  useEffect(() => {
    pullArrivals();
    const t = setInterval(pullArrivals, 15000);
    return () => clearInterval(t);
  }, [pullArrivals]);

  // --- the clock, every second ---
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // --- fit the screen to the window ---
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  // A screen taller than it is wide (a phone held upright) gets a stacked layout.
  const tall = vp.w / vp.h < 0.9;
  const W = tall ? 720 : 1280;
  const H = tall ? 1280 : 720;
  const scale = Math.min(vp.w / W, vp.h / H);

  // --- your buttons: shown while the mouse moves, hidden when it is still ---
  const [awake, setAwake] = useState(true);
  const overBar = useRef(false);
  useEffect(() => {
    let t: number | undefined;
    const wake = () => {
      setAwake(true);
      window.clearTimeout(t);
      t = window.setTimeout(() => { if (!overBar.current) setAwake(false); }, IDLE_MS);
    };
    wake();
    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'wheel'];
    events.forEach(e => window.addEventListener(e, wake, { passive: true }));
    return () => { window.clearTimeout(t); events.forEach(e => window.removeEventListener(e, wake)); };
  }, []);

  const canFull = typeof document !== 'undefined' && !!document.fullscreenEnabled;
  const [isFull, setIsFull] = useState(typeof document !== 'undefined' && !!document.fullscreenElement);
  useEffect(() => {
    const on = () => setIsFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  const toggleFull = () => {
    if (document.fullscreenElement) Promise.resolve(document.exitFullscreen?.()).catch(() => {});
    else Promise.resolve(document.documentElement.requestFullscreen?.()).catch(() => {});
  };

  const switchClass = (c: ClassType) => { setClassType(c); setSession(defaultSession(c)); };

  const base = typeof window !== 'undefined' ? window.location.origin : '';
  const url = `${base}/checkin?c=${classType}&s=${session}${token ? `&t=${token}` : ''}`;

  // --- what to say about check-in right now ---
  const testing = testingActive(schedule);
  const today = todayInNewYork();
  const hm = nowInNewYork();
  const rules = rulesFor(session, schedule);
  const meetDays = classType === 'weekend' ? schedule.weekend.days : schedule.weekday.days;
  const closure = closures.find(c => today >= c.from && today <= (c.to || c.from));
  const status: { tone: Tone; parts: string[] } =
    testing ? { tone: 'red', parts: ['Testing mode', 'check-in open at any hour'] }
    : closure ? { tone: 'grey', parts: closure.label && closure.label !== 'No class' ? ['No class today', closure.label] : ['No class today'] }
    : !meetDays.includes(new Date(`${today}T12:00:00`).getDay()) ? { tone: 'grey', parts: ['No class today'] }
    : hm < rules.checkinOpen ? { tone: 'grey', parts: [`Check-in opens at ${hm24To12(rules.checkinOpen)}`] }
    : hm > rules.checkinClose ? { tone: 'grey', parts: ['Check-in is closed'] }
    : hm <= rules.graceEnd ? { tone: 'green', parts: ['Check-in open', `on time until ${hm24To12(rules.graceEnd)}`] }
    : { tone: 'amber', parts: [`Check-in open until ${hm24To12(rules.checkinClose)}`, `late after ${hm24To12(rules.graceEnd)}`] };
  const openNow = status.tone === 'green' || status.tone === 'amber';
  const footer = openNow
    ? `Check-in closes at ${hm24To12(rules.checkinClose)}`
    : `Check-in times: ${hm24To12(rules.checkinOpen)} to ${hm24To12(rules.checkinClose)}`;

  // --- sizes inside the fixed screen ---
  const banners = (testing ? 1 : 0) + (tokenErr ? 1 : 0);
  const cardW = tall ? W - 72 : showList ? 520 : 640;
  // Height left for the QR card, less its other lines (status, steps, footer, padding).
  const cardH = tall ? 600 : H - 66 - 60 - 22 - banners * 92;
  const qrSize = Math.max(180, Math.min(tall ? 400 : 360, cardW - 64, cardH - 210));
  const qr = useMemo(
    () => <div role="img" aria-label="Check-in QR code"><QRCodeSVG value={url} size={qrSize} level="M" style={{ display: 'block' }} /></div>,
    [url, qrSize],
  );

  // Rows that fit in the arrivals list: measured, so it is right whatever shows above it.
  const listBox = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState(6);
  useEffect(() => {
    const el = listBox.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setRows(Math.max(2, Math.floor(el.clientHeight / ROW_H))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [showList, tall, hasSection2]);

  const s1 = arrivals.filter(a => a.section === 1);
  const s2 = arrivals.filter(a => a.section === 2);
  // Up to two visitor lines; a third or more are summed up in the second.
  const visitorLines = visitorArrivals.length <= 2 ? visitorArrivals : visitorArrivals.slice(0, 1);
  const visitorsMore = visitorArrivals.length - visitorLines.length;

  // --- the parts of the screen ---
  const topBar = tall ? (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 60 }}>
        <Brand />
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 32, fontWeight: 600, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{hm24To12(hm)}</div>
          <div style={{ fontSize: 16, color: MUTED, marginTop: 6 }}>{new Date(`${today}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</div>
        </div>
      </div>
      <h1 style={{ margin: '14px 0 0', textAlign: 'center', fontSize: 36, fontWeight: 600, letterSpacing: '-0.5px' }}>{classTitle(levels, classType)}</h1>
    </div>
  ) : (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24, height: 60, flexShrink: 0 }}>
      <div style={{ flex: 1 }}><Brand /></div>
      <h1 style={{ flex: 1, margin: 0, textAlign: 'center', fontSize: 36, fontWeight: 600, letterSpacing: '-0.5px', whiteSpace: 'nowrap' }}>{classTitle(levels, classType)}</h1>
      <div style={{ flex: 1, textAlign: 'right' }}>
        <div style={{ fontSize: 36, fontWeight: 600, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{hm24To12(hm)}</div>
        <div style={{ fontSize: 17, color: MUTED, marginTop: 6 }}>{new Date(`${today}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</div>
      </div>
    </div>
  );

  const bannerStyle: React.CSSProperties = { flexShrink: 0, borderRadius: 14, padding: '12px 18px', fontSize: 17, lineHeight: 1.35, fontWeight: 600 };
  const bannerEls = (
    <>
      {testing && (
        <div style={{ ...bannerStyle, background: '#FEF2F2', color: '#B91C1C' }}>
          Testing mode is on: check-in is open at any hour. Turn it off in the portal Settings
          (it also switches itself off after one hour).
        </div>
      )}
      {tokenErr && (
        <div style={{ ...bannerStyle, background: '#FFFBEB', color: '#92400E' }}>
          Could not get the check-in code ({tokenErr}). Students cannot check in until this
          works. Refresh this page, and check that you are signed in.
        </div>
      )}
    </>
  );

  const tone = TONES[status.tone];
  const qrCard = (
    <div style={{
      width: cardW, flexShrink: 0, boxSizing: 'border-box', background: '#fff', color: NAVY, borderRadius: 28,
      padding: '28px 32px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18,
    }}>
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, background: tone.bg, color: tone.fg, borderRadius: 22, padding: '8px 18px', fontSize: 18, fontWeight: 600, maxWidth: '100%', boxSizing: 'border-box' }}>
        <span style={{ width: 10, height: 10, borderRadius: '50%', background: tone.dot, flexShrink: 0 }} />
        <span>{status.parts.map((p, i) => (
          <React.Fragment key={i}>{i > 0 && ' '}<span style={{ whiteSpace: 'nowrap' }}>{p}{i < status.parts.length - 1 ? ' ·' : ''}</span></React.Fragment>
        ))}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 26 }}>
        <Step n={1}>Scan the QR code</Step>
        <Step n={2}>Tap your name</Step>
      </div>
      {qr}
      <div style={{ fontSize: 16, color: '#64748B' }}>{footer}</div>
    </div>
  );

  const sectionHead = (label: string, n: number) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 600, letterSpacing: 1, textTransform: 'uppercase', color: MUTED, marginBottom: 8, flexShrink: 0 }}>
      {label}<Badge n={n} />
    </div>
  );

  const arrivalsPanel = (
    <div style={{
      flex: 1, minWidth: 0, minHeight: 0, boxSizing: 'border-box', background: PANEL, borderRadius: 28, padding: '26px 30px',
      display: 'flex', flexDirection: 'column', gap: 16,
    }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexShrink: 0 }}>
        <span style={{ fontSize: 22, fontWeight: 600, color: '#CBD5E1' }}>Checked in</span>
        <span style={{ fontVariantNumeric: 'tabular-nums' }}>
          <span style={{ fontSize: 46, fontWeight: 700, color: '#fff' }}>{arrivals.length}</span>
          <span style={{ fontSize: 22, color: MUTED }}> of {total}</span>
        </span>
      </div>
      <div style={{ height: 8, borderRadius: 9999, background: LINE, overflow: 'hidden', flexShrink: 0 }}>
        <div style={{ width: `${total ? Math.min(100, (arrivals.length / total) * 100) : 0}%`, height: '100%', borderRadius: 9999, background: '#6366F1', transition: 'width 0.6s ease' }} />
      </div>

      {/* Two columns: one per section; a class with one section fills both. */}
      <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gridTemplateRows: 'minmax(0, 1fr)', gap: 28, marginTop: 4 }}>
        {hasSection2 ? (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
              {sectionHead('Section 1', s1.length)}
              <div ref={listBox} style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                <ArrivalRows list={s1} rows={rows} now={now} empty="Nobody yet" />
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
              {sectionHead('Section 2', s2.length)}
              <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                <ArrivalRows list={s2} rows={rows} now={now} empty="Nobody yet" />
              </div>
            </div>
          </>
        ) : (
          <>
            <div ref={listBox} style={{ minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
              <ArrivalRows list={arrivals.slice(0, rows)} rows={rows} now={now} empty="Nobody yet" />
            </div>
            <div style={{ minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
              {arrivals.length > rows && <ArrivalRows list={arrivals.slice(rows)} rows={rows} now={now} empty="" />}
            </div>
          </>
        )}
      </div>

      {visitorArrivals.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 }}>
          {visitorLines.map(v => (
            <div key={`${v.name}-${v.at}`} style={{ display: 'flex', alignItems: 'center', gap: 12, height: 46, padding: '0 14px', borderRadius: 12, background: '#172033', fontSize: 17, minWidth: 0 }}>
              <span style={{ background: '#422006', color: '#FCD34D', borderRadius: 6, padding: '3px 9px', fontSize: 14, fontWeight: 600, flexShrink: 0 }}>Visiting</span>
              <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{v.name}</span>
              {v.level && <span style={{ color: MUTED, whiteSpace: 'nowrap', flexShrink: 0 }}>{v.level}</span>}
              <span style={{ marginLeft: 'auto', color: MUTED, fontSize: 16, flexShrink: 0 }}>{isFresh(v.at, now) ? 'just now' : toHM(v.at)}</span>
            </div>
          ))}
          {visitorsMore > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, height: 46, padding: '0 14px', borderRadius: 12, background: '#172033', fontSize: 17, color: MUTED }}>
              <span style={{ background: '#422006', color: '#FCD34D', borderRadius: 6, padding: '3px 9px', fontSize: 14, fontWeight: 600 }}>Visiting</span>
              + {visitorsMore} more visiting students
            </div>
          )}
        </div>
      )}
    </div>
  );

  // --- your buttons ---
  const barBtn = (active: boolean): React.CSSProperties => ({
    fontFamily: 'inherit', cursor: 'pointer', borderRadius: 9999, padding: '9px 18px', fontSize: 15, fontWeight: 600, whiteSpace: 'nowrap',
    background: active ? INDIGO : 'transparent', color: active ? '#fff' : '#CBD5E1', border: active ? '1px solid transparent' : `1px solid ${LINE}`,
  });

  return (
    <div style={{
      position: 'fixed', inset: 0, background: NAVY, color: '#F8FAFC', fontFamily: '"Fredoka", sans-serif',
      display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', cursor: awake ? 'default' : 'none',
    }}>
      <div style={{ width: W * scale, height: H * scale, flexShrink: 0 }}>
        <div style={{
          width: W, height: H, transform: `scale(${scale})`, transformOrigin: '0 0', boxSizing: 'border-box',
          padding: tall ? '30px 36px 36px' : '30px 44px 36px', display: 'flex', flexDirection: 'column', gap: 22,
        }}>
          {topBar}
          {bannerEls}
          <div style={{
            flex: 1, minHeight: 0, display: 'flex', gap: 26,
            flexDirection: tall ? 'column' : 'row', justifyContent: showList ? 'flex-start' : 'center', alignItems: !tall && !showList ? 'center' : 'stretch',
          }}>
            {qrCard}
            {showList && arrivalsPanel}
          </div>
        </div>
      </div>

      <div
        onMouseEnter={() => { overBar.current = true; }}
        onMouseLeave={() => { overBar.current = false; }}
        aria-hidden={!awake}
        style={{
          position: 'fixed', left: '50%', bottom: 18, transform: 'translateX(-50%)', zIndex: 10,
          display: 'flex', alignItems: 'center', gap: 8, padding: 6, borderRadius: 9999,
          background: 'rgba(15,23,42,0.94)', border: `1px solid ${LINE}`, boxShadow: '0 10px 30px rgba(0,0,0,0.35)',
          opacity: awake ? 1 : 0, pointerEvents: awake ? 'auto' : 'none', transition: 'opacity 0.3s ease',
          maxWidth: 'calc(100vw - 24px)', flexWrap: 'wrap', justifyContent: 'center',
        }}
      >
        <button style={barBtn(classType === 'weekday')} onClick={() => switchClass('weekday')}>{classTitle(levels, 'weekday')}</button>
        <button style={barBtn(classType === 'weekend')} onClick={() => switchClass('weekend')}>{classTitle(levels, 'weekend')}</button>
        <span style={{ width: 1, height: 24, background: LINE, margin: '0 4px' }} />
        <button style={barBtn(false)} onClick={() => setShowList(v => !v)}>{showList ? 'Hide arrivals' : 'Show arrivals'}</button>
        {canFull && <button style={barBtn(false)} onClick={toggleFull}>{isFull ? 'Exit full screen' : 'Full screen'}</button>}
      </div>
    </div>
  );
}

export default CheckInDisplay;