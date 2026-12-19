import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QRCodeSVG } from 'qrcode.react';
import { getSupabaseClient } from '../supabaseClient';
import {
  scoreSession, meetingDays, sessionsOf, rulesFor, type Mark,
  type ScheduleConfig, DEFAULT_SCHEDULE, normaliseSchedule,
  testingActive, todayInNewYork,
  type ClassLevels, DEFAULT_LEVELS, LEVEL_OPTIONS, normaliseLevels, classTitle, levelShort,
} from './attendanceScoring';
import { eligibilityFor, dayAfter, type Exam, type Closure } from './attendanceEligibility';

// Attendance.
// One toolbar. One real table. One control language:
//  - segmented controls for switching (class, view)
//  - 40px-high controls everywhere
//  - indigo = primary action, grey = secondary, red = destructive
// Two classes: a Morning class and a Weekend class. Both are one group each,
// with S1/S2 carried as a label per student. Which level each class is comes
// from Settings (attendance_settings, key 'classes'), so the title is built
// from it rather than written here.

interface ClassDef { id: string; title: string; classType: 'weekday' | 'weekend'; hasSections: boolean; tag: string; }
const CLASSES: ClassDef[] = [
  { id: 'am', title: 'Morning class', classType: 'weekday', hasSections: true, tag: 'AM' },
  { id: 'wk', title: 'Weekend class', classType: 'weekend', hasSections: true, tag: 'WKD' },
];
// A personal code is six digits, shown as "482 917" so it is easy to read out.
const fmtCode = (c: string) => (c && c.length === 6 ? `${c.slice(0, 3)} ${c.slice(3)}` : c || '');

interface Student { id: string; name: string; section: number; joined?: string; enrolledFrom?: string; archivedAt?: string; }
// The New York date of an ISO time, e.g. when a student was archived.
const nyDate = (iso: string): string => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
interface Log { id: string; student_id: string; session: string; check_in: string | null; check_out: string | null; na?: boolean; }
// An exam and the stretch of class days that counts toward it. Stored in
// attendance_settings under 'exams'. Each exam has its own minimum. The type
// and the eligibility maths live in attendanceEligibility.ts.
const newExamId = () => `ex_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const fmtDays = (n: number): string => (n % 1 ? n.toFixed(1) : String(n));
const prettyDay = (iso: string): string => iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : '';

const C = {
  ink: '#0F172A', sub: '#64748B', faint: '#94A3B8',
  line: '#E2E8F0', lineSoft: '#F1F5F9', bgSoft: '#F8FAFC',
  indigo: '#4F46E5', indigoSoft: '#EEF2FF',
  green: '#059669', greenSoft: '#ECFDF5',
  amber: '#B45309', amberSoft: '#FFFBEB',
  red: '#DC2626', redSoft: '#FEF2F2',
};

// Small uppercase label over a form field.
const LABEL = { display: 'block', fontSize: '0.72rem', color: C.faint, fontWeight: 700, textTransform: 'uppercase' as const, letterSpacing: '0.6px', marginBottom: 4 };

const DEFAULTS = { instructor: 'Dr. Chouit Abderraouf' };
// Printed term: you pick the season and year in Settings, and it stays
// until you change it. The date is only used before anything is saved.
const SEASONS = ['Winter', 'Summer', 'Fall'] as const;
type Season = typeof SEASONS[number];
const guessSeason = (d: Date = new Date()): Season => {
  const m = d.getMonth();
  return m >= 8 ? 'Fall' : m >= 4 ? 'Summer' : 'Winter';
};
const remembered = (k: string, f: string) => { try { return localStorage.getItem(`ll_att_${k}`) || f; } catch { return f; } };
const remember = (k: string, v: string) => { try { localStorage.setItem(`ll_att_${k}`, v); } catch { /* ignore */ } };

const sessionEndOf = (sc: ScheduleConfig, se: string): string => rulesFor(se, sc).sessionEnd;
const todayLocal = () => new Date().toLocaleDateString('en-CA');
const nowHM = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'America/New_York', hour12: false, hour: '2-digit', minute: '2-digit' });
const toHM = (iso: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  let h = d.getHours();
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${String(d.getMinutes()).padStart(2, '0')} ${ampm}`;
};
// 24h "HH:MM" for <input type="time"> values, which require it.
const toHM24 = (iso: string | null): string => iso ? `${String(new Date(iso).getHours()).padStart(2, '0')}:${String(new Date(iso).getMinutes()).padStart(2, '0')}` : '';
const hm24To12 = (hm: string): string => {
  if (!hm) return '';
  const [H, M] = hm.split(':').map(Number);
  const ampm = H >= 12 ? 'PM' : 'AM';
  return `${H % 12 || 12}:${String(M).padStart(2, '0')} ${ampm}`;
};
const hmToIso = (date: string, hm: string): string => new Date(`${date}T${hm}:00`).toISOString();

// ---------- the control language ----------
const ui: Record<string, any> = {
  wrap: { fontFamily: '"Fredoka", sans-serif', color: C.ink },

  // every control is 40px tall
  seg: { display: 'inline-flex', background: C.bgSoft, border: `1px solid ${C.line}`, borderRadius: 12, padding: 3, height: 40, boxSizing: 'border-box' as const },
  segBtn: (a: boolean) => ({
    fontFamily: 'inherit', cursor: 'pointer', border: 'none', borderRadius: 9,
    padding: '0 16px', fontWeight: 600, fontSize: '0.9rem', height: 32, margin: 'auto 0',
    background: a ? '#fff' : 'transparent', color: a ? C.ink : C.faint,
    boxShadow: a ? '0 1px 4px rgba(0,0,0,0.08)' : 'none', transition: 'all 0.12s',
  }),
  primary: { fontFamily: 'inherit', cursor: 'pointer', background: C.indigo, color: '#fff', border: 'none', borderRadius: 12, padding: '0 18px', height: 40, fontWeight: 600, fontSize: '0.9rem' },
  secondary: { fontFamily: 'inherit', cursor: 'pointer', background: '#fff', color: C.sub, border: `1px solid ${C.line}`, borderRadius: 12, padding: '0 16px', height: 40, fontWeight: 600, fontSize: '0.9rem' },
  input: { fontFamily: 'inherit', border: `1px solid ${C.line}`, borderRadius: 12, padding: '0 14px', height: 40, fontSize: '0.9rem', color: C.ink, background: '#fff', boxSizing: 'border-box' as const },

  // small in-table controls, all 30px
  tBtn: { fontFamily: 'inherit', cursor: 'pointer', background: '#fff', color: C.sub, border: `1px solid ${C.line}`, borderRadius: 9, padding: '0 12px', height: 30, fontWeight: 600, fontSize: '0.82rem' },
  tDanger: { fontFamily: 'inherit', cursor: 'pointer', background: '#fff', color: C.red, border: `1px solid #FECACA`, borderRadius: 9, padding: '0 12px', height: 30, fontWeight: 600, fontSize: '0.82rem' },
  tInput: { fontFamily: 'inherit', border: `1px solid ${C.line}`, borderRadius: 9, padding: '0 6px', height: 30, width: 118, fontSize: '0.82rem', color: C.ink, background: '#fff', boxSizing: 'border-box' as const },

  chip: (m: Mark) => {
    const c = m === 'P' ? [C.greenSoft, C.green] : m === 'L' ? [C.amberSoft, C.amber] : [C.redSoft, C.red];
    return { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 30, height: 30, background: c[0], color: c[1], borderRadius: 9, fontWeight: 700, fontSize: '0.85rem' };
  },
  sTag: { display: 'inline-block', background: C.bgSoft, border: `1px solid ${C.lineSoft}`, color: C.faint, borderRadius: 6, padding: '1px 7px', fontSize: '0.72rem', fontWeight: 700 },

  table: { background: '#fff', border: `1px solid ${C.lineSoft}`, borderRadius: 16, overflowX: 'auto' as const },
  thead: { display: 'grid', padding: '0 18px', height: 40, alignItems: 'center', background: C.bgSoft, borderBottom: `1px solid ${C.lineSoft}`, fontSize: '0.72rem', textTransform: 'uppercase' as const, letterSpacing: '0.7px', color: C.faint, fontWeight: 700 },
  tr: { display: 'grid', padding: '0 18px', minHeight: 52, alignItems: 'center', borderBottom: `1px solid ${C.lineSoft}` },
  mono: { fontVariantNumeric: 'tabular-nums', color: C.sub, fontSize: '0.9rem' },

  // page header + tabs
  page: { maxWidth: 1080, margin: '0 auto' },
  kicker: { fontSize: '0.72rem', textTransform: 'uppercase' as const, letterSpacing: '0.7px', color: C.faint, fontWeight: 700, marginBottom: 4 },
  h1: { fontSize: '1.35rem', fontWeight: 600, letterSpacing: '-0.3px', margin: 0 },
  tabRow: { display: 'flex', gap: 22, borderBottom: `1px solid ${C.line}`, marginBottom: 16 },
  tab: (a: boolean) => ({
    fontFamily: 'inherit', cursor: 'pointer', background: 'none', border: 'none',
    padding: '10px 2px', fontSize: '0.95rem', fontWeight: 600,
    color: a ? C.ink : C.faint,
    borderBottom: a ? `2px solid ${C.indigo}` : '2px solid transparent',
    marginBottom: -1,
  }),
  iconBtn: { fontFamily: 'inherit', cursor: 'pointer', background: '#fff', color: C.sub, border: `1px solid ${C.line}`, borderRadius: 10, width: 38, height: 38, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '1rem' },
  addCard: { background: C.bgSoft, borderRadius: 14, padding: 14, marginBottom: 16 },
  segSm: { display: 'inline-flex', border: `1px solid ${C.line}`, borderRadius: 8, overflow: 'hidden', height: 28 },
  segSmBtn: (a: boolean) => ({
    fontFamily: 'inherit', cursor: 'pointer', border: 'none', padding: '0 10px', height: 26,
    fontWeight: 600, fontSize: '0.78rem',
    background: a ? C.indigoSoft : '#fff', color: a ? C.indigo : C.faint,
  }),

  // quiet in-table text buttons: "+ Check in", "+ Add", "Start of term"
  qBtn: { fontFamily: 'inherit', cursor: 'pointer', background: 'none', border: 'none', borderRadius: 8, padding: '0 8px', marginLeft: -8, height: 30, fontWeight: 600, fontSize: '0.88rem', color: C.indigo, display: 'inline-flex', alignItems: 'center', gap: 6, justifySelf: 'start' as const },
  qClear: { fontFamily: 'inherit', cursor: 'pointer', background: 'none', border: 'none', borderRadius: 8, padding: '0 8px', height: 30, fontWeight: 600, fontSize: '0.82rem', color: C.faint, justifySelf: 'end' as const },
  navBtn: { fontFamily: 'inherit', cursor: 'pointer', background: '#fff', color: C.sub, border: `1px solid ${C.line}`, borderRadius: 10, width: 38, height: 38, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: 0 },
  status: (tone: 'green' | 'grey' | 'amber') => ({
    display: 'inline-flex', alignItems: 'center', gap: 8, height: 30, padding: '0 12px', borderRadius: 999,
    fontSize: '0.88rem', fontWeight: 600, whiteSpace: 'nowrap' as const,
    background: tone === 'green' ? C.greenSoft : tone === 'amber' ? C.amberSoft : C.lineSoft,
    color: tone === 'green' ? '#047857' : tone === 'amber' ? C.amber : '#475569',
  }),
  dot: (tone: 'green' | 'grey' | 'amber') => ({ width: 8, height: 8, borderRadius: '50%', background: tone === 'green' ? '#10B981' : tone === 'amber' ? '#F59E0B' : C.faint }),

  // one card per section
  card: { background: '#fff', border: `1px solid ${C.line}`, borderRadius: 16, marginBottom: 16 },
  cardHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' as const, padding: '12px 18px', background: C.bgSoft, borderBottom: `1px solid ${C.line}`, borderRadius: '16px 16px 0 0' },
  cardTitle: { margin: 0, fontSize: '1.05rem', fontWeight: 600, color: C.ink },
  cardSub: { fontSize: '0.88rem', color: C.sub },
  colHead: { display: 'grid', padding: '0 18px', height: 34, alignItems: 'center', borderBottom: `1px solid ${C.lineSoft}`, fontSize: '0.72rem', textTransform: 'uppercase' as const, letterSpacing: '0.7px', color: C.faint, fontWeight: 700 },
  tile: { border: `1px solid ${C.line}`, borderRadius: 14, padding: '12px 16px', background: '#fff' },
  menu: { position: 'absolute' as const, right: 0, top: 36, zIndex: 20, width: 176, padding: 6, boxSizing: 'border-box' as const, background: '#fff', border: `1px solid ${C.line}`, borderRadius: 12, boxShadow: '0 12px 32px rgba(15,23,42,0.14)', textAlign: 'left' as const },
  menuItem: { display: 'block', width: '100%', height: 38, padding: '0 12px', border: 'none', background: 'none', borderRadius: 8, textAlign: 'left' as const, fontFamily: 'inherit', fontSize: '0.9rem', fontWeight: 600, color: C.ink, cursor: 'pointer' },
};

// Hover colours the inline styles above cannot express.
const PORTAL_CSS = `
.ap-q:hover { background: ${C.indigoSoft} !important; }
.ap-clear:hover { background: ${C.redSoft} !important; color: ${C.red} !important; }
.ap-item:hover { background: ${C.bgSoft} !important; }
.ap-del:hover { background: ${C.redSoft} !important; }
`;

// A small number badge, so "Section 1 · 5" can never be read as "1.5".
function CountPill({ n, on }: { n: number; on: boolean }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 22, height: 20,
      padding: '0 6px', boxSizing: 'border-box', borderRadius: 999, fontSize: '0.75rem', fontWeight: 700,
      background: on ? C.indigoSoft : C.line, color: on ? '#4338CA' : '#475569',
    }}>{n}</span>
  );
}

const Chevron = ({ dir }: { dir: 'left' | 'right' }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={dir === 'left' ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'} />
  </svg>
);
const PlusIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
);
const DotsIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
);
const GearIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </svg>
);
const CalendarIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={C.sub} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" />
  </svg>
);

// Calendar helpers for the Today tab.
const shiftDay = (iso: string, n: number): string => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString('en-CA');
};
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekdayOf = (iso: string): number => new Date(`${iso}T12:00:00`).getDay();
// [1,2,3,4] -> "Monday to Thursday"; [5,6] -> "Friday and Saturday"
const daysText = (days: number[]): string => {
  const d = [...days].sort((a, b) => a - b);
  if (!d.length) return 'on no days';
  if (d.length === 1) return `on ${DAY_NAMES[d[0]]}s`;
  const run = d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  if (run && d.length > 2) return `${DAY_NAMES[d[0]]} to ${DAY_NAMES[d[d.length - 1]]}`;
  return d.slice(0, -1).map(x => DAY_NAMES[x]).join(', ') + ' and ' + DAY_NAMES[d[d.length - 1]];
};

// "Enrolled from": shows "Start of term" or "From Jan 13", and becomes a date
// box only while you change it, so the list is not a wall of empty date boxes.
function EnrolledCell({ value, onSave }: { value?: string; onSave: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const title = 'Class days before this date are not counted for this student. Leave blank to count from the start of term.';
  if (open) {
    return (
      <input
        type="date" autoFocus style={{ ...ui.tInput, width: 140 }} defaultValue={value || ''} title={title}
        onChange={e => onSave(e.target.value)}
        onBlur={() => setOpen(false)}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur(); }}
      />
    );
  }
  return (
    <button className="ap-q" style={{ ...ui.qBtn, fontWeight: value ? 600 : 500, color: value ? C.ink : C.faint }} onClick={() => setOpen(true)} title={title}>
      {value ? `From ${new Date(`${value}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : 'Start of term'}
    </button>
  );
}

// ---------- one session's cell: the mark, the two times, the clear ----------
// Session and TimeCell live out here on purpose. A component declared inside
// another component gets a fresh identity on every render, so React throws the
// old one away and builds it again — which is why a time box being typed into
// used to lose what was in it.

interface SessionCtx {
  logs: Record<string, Log>;
  markFor: (studentId: string, session: string) => Mark;
  setTime: (log: Log, field: 'check_in' | 'check_out', hm: string) => void;
  setPendingClear: (v: { log: Log; name: string; at: string } | null) => void;
  setPendingIn: (v: { studentId: string; name: string; session: string } | null) => void;
  beginEdit: () => void;
  endEdit: () => void;
}

// A time box that belongs to whoever is typing in it. It holds its own draft
// while focused and writes once, on the way out — so a background refresh can
// never pull a half-typed time out from under you.
function TimeCell({ value, allowBlank, title, onCommit, beginEdit, endEdit }: {
  value: string;
  allowBlank: boolean;
  title: string;
  onCommit: (hm: string) => void;
  beginEdit: () => void;
  endEdit: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const focused = useRef(false);
  // Follow the saved value only while the box is idle.
  useEffect(() => { if (!focused.current) setDraft(value); }, [value]);

  return (
    <input
      type="time" style={ui.tInput} value={draft} title={title}
      onFocus={() => { focused.current = true; beginEdit(); }}
      onChange={e => setDraft(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
      onBlur={() => {
        focused.current = false;
        endEdit();
        // An arrival cannot be blanked — use Clear for that.
        if (!draft && !allowBlank) { setDraft(value); return; }
        if (draft !== value) onCommit(draft);
      }}
    />
  );
}

function Session({ stu, se, ctx }: { stu: Student; se: string; ctx: SessionCtx }) {
  const l = ctx.logs[`${stu.id}:${se}`];

  // Not applicable: shown plainly, counted nowhere.
  if (l?.na) {
    return (
      <>
        <span style={{
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          minWidth: 30, height: 30, borderRadius: 9, background: C.bgSoft,
          border: `1px solid ${C.line}`, color: C.faint, fontWeight: 700, fontSize: '0.72rem',
        }}>N/A</span>
        <span style={{ gridColumn: 'span 2', color: C.faint, fontSize: '0.85rem' }}>not counted</span>
        <button style={ui.tBtn} onClick={() => ctx.setPendingClear({ log: l, name: stu.name, at: 'N/A' })}>Undo</button>
      </>
    );
  }

  const mark = ctx.markFor(stu.id, se);
  return (
    <>
      <span style={ui.chip(mark)}>{mark}</span>
      {l ? (
        <>
          <TimeCell
            value={toHM24(l.check_in)} allowBlank={false}
            title="Arrival time — edit if a student forgot to scan and you know when they arrived"
            beginEdit={ctx.beginEdit} endEdit={ctx.endEdit}
            onCommit={hm => ctx.setTime(l, 'check_in', hm)}
          />
          <TimeCell
            value={toHM24(l.check_out)} allowBlank
            title="Blank = stayed to the end"
            beginEdit={ctx.beginEdit} endEdit={ctx.endEdit}
            onCommit={hm => ctx.setTime(l, 'check_out', hm)}
          />
          <button
            className="ap-clear" style={ui.qClear}
            onClick={() => ctx.setPendingClear({ log: l, name: stu.name, at: toHM(l.check_in) })}
            title="Remove today's check-in — the student goes back to A and drops off the sheet"
          >Clear</button>
        </>
      ) : (
        <>
          <span style={{ gridColumn: 'span 2' }}>
            <button className="ap-q" style={ui.qBtn} onClick={() => ctx.setPendingIn({ studentId: stu.id, name: stu.name, session: se })}
              title="Check this student in yourself, for example if their phone is not working"><PlusIcon />Check in</button>
          </span>
          <span />
        </>
      )}
    </>
  );
}

export function AttendancePortal() {
  const { getToken } = useAuth();
  const [classId, setClassId] = useState('am');
  // Each class's level, from Settings. null until it has loaded.
  const [levels, setLevels] = useState<ClassLevels | null>(null);
  const lv = levels ?? DEFAULT_LEVELS;
  const clsBase = CLASSES.find(c => c.id === classId)!;
  const cls: ClassDef = { ...clsBase, title: classTitle(levels, clsBase.classType) };
  // ---- personal codes (exam eligibility page) ----
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [showCodes, setShowCodes] = useState(false);     // hidden by default, in case the screen is projected
  const [pendingNewCode, setPendingNewCode] = useState<Student | null>(null);
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeMsg, setCodeMsg] = useState('');
  const [codeNote, setCodeNote] = useState('');   // a short "done" message, not an error
  // Students locked out of the eligibility page after 5 wrong codes in an hour.
  const [locked, setLocked] = useState<Record<string, boolean>>({});
  const [view, setView] = useState<'today' | 'manage' | 'records' | 'exams'>('today');
  const monthStart = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).toLocaleDateString('en-CA'); };
  const [rStart, setRStart] = useState<string>(monthStart());
  const [rEnd, setREnd] = useState<string>(todayLocal());
  const [rLogs, setRLogs] = useState<any[]>([]);
  const [rLoading, setRLoading] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [date, setDate] = useState(todayLocal());
  const [allStudents, setAllStudents] = useState<Record<string, Student[]>>({});
  const [logs, setLogs] = useState<Record<string, Log>>({});
  const [newName, setNewName] = useState('');
  const [newSection, setNewSection] = useState<1 | 2>(1);
  const [showBulk, setShowBulk] = useState(false);
  const [query, setQuery] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [loading, setLoading] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  // Section filter, shared by Today and Manage: 0 = all students.
  const [secFilter, setSecFilter] = useState<0 | 1 | 2>(0);
  // A day with no class shows a short note instead of a list of A's.
  const [showAnyway, setShowAnyway] = useState(false);
  // The Manage row whose More menu is open.
  const [menuFor, setMenuFor] = useState<string | null>(null);
  // ---- exam eligibility ----
  const [exams, setExams] = useState<Exam[]>([]);
  const [eLogs, setELogs] = useState<any[]>([]);
  const [eLoading, setELoading] = useState(false);
  const [selExamId, setSelExamId] = useState<string | null>(null);
  const [showAddExam, setShowAddExam] = useState(false);
  const [newExam, setNewExam] = useState<{ name: string; from: string; to: string; minDays: string }>({ name: '', from: '', to: '', minDays: '' });
  const [examEdit, setExamEdit] = useState<{ name: string; from: string; to: string; minDays: string } | null>(null);
  const [examMsg, setExamMsg] = useState('');
  const [pendingDeleteExam, setPendingDeleteExam] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Student | null>(null);
  // ---- archive ----
  // Archived students leave the class list and the check-in page; their
  // attendance stays in the database and can be viewed or restored.
  const [manageMode, setManageMode] = useState<'active' | 'archived'>('active');
  const [archivedStudents, setArchivedStudents] = useState<Record<string, Student[]>>({});
  const [pendingArchive, setPendingArchive] = useState<Student | null>(null);
  const [pendingArchiveAll, setPendingArchiveAll] = useState(false);
  const [archiveView, setArchiveView] = useState<{ stu: Student; logs: any[] } | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [archiveMsg, setArchiveMsg] = useState('');
  const [pendingClear, setPendingClear] = useState<{ log: Log; name: string; at: string } | null>(null);
  const [pendingIn, setPendingIn] = useState<{ studentId: string; name: string; session: string } | null>(null);
  const [pendingClearVisitors, setPendingClearVisitors] = useState(false);
  const [editVisitor, setEditVisitor] = useState<{ id: string; name: string; level: string; section: string } | null>(null);
  const [pendingRemoveVisitor, setPendingRemoveVisitor] = useState<{ id: string; name: string } | null>(null);
  const [promoteVisitor, setPromoteVisitor] = useState<{ id: string; name: string; section: string } | null>(null);
  // Make-ups are taught by another teacher; here we only record that a
  // student attended one, so their percentage is right.
  const [makeupFor, setMakeupFor] = useState<{ id: string; name: string } | null>(null);
  const [makeupDate, setMakeupDate] = useState(todayLocal());
  const [makeupRows, setMakeupRows] = useState<any[]>([]);
  const [makeupMsg, setMakeupMsg] = useState('');

  const [instructor, setInstructor] = useState(() => remembered('instructor', DEFAULTS.instructor));
  // Chosen in Settings, saved to Supabase, shared by every device.
  const [termSeason, setTermSeason] = useState<Season>(guessSeason());
  const [termYear, setTermYear] = useState<number>(new Date().getFullYear());
  const term = `${termSeason} Term ${termYear}`;
  const thisYear = new Date().getFullYear();
  const yearOptions = Array.from(new Set([termYear, thisYear - 1, thisYear, thisYear + 1, thisYear + 2])).sort((a, b) => a - b);
  const [blankTimeOut, setBlankTimeOut] = useState(() => remembered('blankout', '') === '1');
  useEffect(() => { remember('instructor', instructor); }, [instructor]);
  useEffect(() => { try { localStorage.removeItem('ll_att_term'); } catch { /* ignore */ } }, []);
  useEffect(() => { try { localStorage.removeItem('ll_att_level'); } catch { /* ignore */ } }, []);
  useEffect(() => { remember('blankout', blankTimeOut ? '1' : ''); }, [blankTimeOut]);
  const [visitorMode, setVisitorMode] = useState(false);
  const [visitors, setVisitors] = useState<any[]>([]);
  // The school calendar: when the term runs, and every day the class is closed.
  const [termStart, setTermStart] = useState('');
  const [termEnd, setTermEnd] = useState('');
  const [closures, setClosures] = useState<Closure[]>([]);
  const [newClosure, setNewClosure] = useState<Closure>({ from: '', to: '', label: '' });
  const [schedule, setSchedule] = useState<ScheduleConfig>(DEFAULT_SCHEDULE);
  const [schedDraft, setSchedDraft] = useState<ScheduleConfig>(DEFAULT_SCHEDULE);
  const [schedMsg, setSchedMsg] = useState('');

  const authed = useCallback(async () => getSupabaseClient((await getToken({ template: 'supabase' })) ?? undefined), [getToken]);
  const sessionsFor = (c: ClassDef): string[] => sessionsOf(c.classType);

  // How many time boxes are open right now. Above zero, the background
  // refresh stands down.
  const editCount = useRef(0);
  const beginEdit = useCallback(() => { editCount.current += 1; }, []);
  const endEdit = useCallback(() => { editCount.current = Math.max(0, editCount.current - 1); }, []);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    const sb = await authed();
    const { data: roster } = await sb
      .from('attendance_students')
      .select('id, name, section, class_type, created_at, enrolled_from')
      .eq('active', true)
      .order('name', { ascending: true });
    const byClass: Record<string, Student[]> = {};
    CLASSES.forEach(c => {
      byClass[c.id] = (roster || [])
        .filter((r: any) => r.class_type === c.classType)
        .map((r: any) => ({
          id: r.id, name: r.name, section: r.section ?? 1,
          joined: r.created_at ? new Date(r.created_at).toLocaleDateString('en-CA') : undefined,
          enrolledFrom: r.enrolled_from || undefined,
        }));
    });
    // Archived students, newest first. (Fails quietly, and shows none, until
    // the archived_at column has been added in Supabase.)
    const { data: oldRows } = await sb
      .from('attendance_students')
      .select('id, name, section, class_type, created_at, enrolled_from, archived_at')
      .eq('active', false)
      .in('class_type', ['weekday', 'weekend'])
      .order('archived_at', { ascending: false, nullsFirst: false });
    const archivedByClass: Record<string, Student[]> = {};
    CLASSES.forEach(c => {
      archivedByClass[c.id] = (oldRows || [])
        .filter((r: any) => r.class_type === c.classType)
        .map((r: any) => ({
          id: r.id, name: r.name, section: r.section ?? 1,
          joined: r.created_at ? nyDate(r.created_at) : undefined,
          enrolledFrom: r.enrolled_from || undefined,
          archivedAt: r.archived_at || undefined,
        }));
    });
    setArchivedStudents(archivedByClass);

    const { data: logRows } = await sb
      .from('attendance_logs')
      .select('id, student_id, session, check_in, check_out, na')
      .eq('log_date', date);
    const map: Record<string, Log> = {};
    (logRows || []).forEach((l: any) => { map[`${l.student_id}:${l.session}`] = l; });

    const { data: clsRow } = await sb.from('attendance_settings').select('value').eq('key', 'classes').maybeSingle();
    setLevels(normaliseLevels(clsRow?.value));

    // Personal codes. (Fails quietly, and shows none, until the codes table
    // has been added in Supabase.)
    const { data: codeRows } = await sb.from('attendance_codes').select('student_id, code');
    const codeMap: Record<string, string> = {};
    (codeRows || []).forEach((r: any) => { codeMap[r.student_id] = r.code; });
    setCodes(codeMap);

    // Who is locked right now: 5 or more wrong codes in the last hour, the
    // same rule Supabase uses on the student page.
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { data: failRows } = await sb.from('attendance_code_attempts')
      .select('student_id').eq('ok', false).gte('attempted_at', since);
    const fails: Record<string, number> = {};
    (failRows || []).forEach((r: any) => { fails[r.student_id] = (fails[r.student_id] || 0) + 1; });
    const lockMap: Record<string, boolean> = {};
    Object.keys(fails).forEach(id => { if (fails[id] >= 5) lockMap[id] = true; });
    setLocked(lockMap);

    const { data: schedRow } = await sb.from('attendance_settings').select('value').eq('key', 'schedule').maybeSingle();
    const sc = normaliseSchedule(schedRow?.value);
    setSchedule(sc);
    setSchedDraft(sc);

    const { data: muRows } = await sb.from('attendance_logs')
      .select('id, student_id, log_date')
      .eq('session', 'makeup')
      .order('log_date', { ascending: true });
    setMakeupRows(muRows || []);

    const { data: calRow } = await sb.from('attendance_settings').select('value').eq('key', 'calendar').maybeSingle();
    const cal = (calRow?.value as any) || {};
    setTermStart(cal.termStart || '');
    setTermEnd(cal.termEnd || '');
    if (SEASONS.includes(cal.termSeason)) setTermSeason(cal.termSeason);
    if (Number.isInteger(cal.termYear)) setTermYear(cal.termYear);

    // Absorb the older single-date list, if this project still has one.
    const { data: ncRow } = await sb.from('attendance_settings').select('value').eq('key', 'no_class_days').maybeSingle();
    const legacy = (((ncRow?.value as any)?.dates as string[]) || []).map(d => ({ from: d, to: d, label: 'No class' }));
    const saved: Closure[] = Array.isArray(cal.closures) ? cal.closures : [];
    const merged = [...saved];
    legacy.forEach(l => { if (!merged.some(c => c.from === l.from && c.to === l.to)) merged.push(l); });
    setClosures(merged.sort((a, b) => a.from.localeCompare(b.from)));

    const { data: exRow } = await sb.from('attendance_settings').select('value').eq('key', 'exams').maybeSingle();
    const exList = (exRow?.value as any)?.list;
    setExams(Array.isArray(exList) ? exList : []);

    const { data: vmRow } = await sb.from('attendance_settings').select('value').eq('key', 'visitor_mode').maybeSingle();
    // Visitor mode lasts only for the day it was switched on.
    const vm = vmRow?.value as any;
    setVisitorMode(Boolean(vm?.enabled) && vm?.date === todayInNewYork());

    // Today's walk-in visitors for the class currently being viewed.
    const { data: vRows } = await sb.from('attendance_students')
      .select('id, name, visitor_level, visitor_date, visitor_class')
      .eq('class_type', 'visitor').eq('active', true).eq('visitor_date', date)
      .order('name', { ascending: true });
    // Older visitor rows have no visitor_class; treat those as weekday.
    setVisitors((vRows || []).filter((v: any) => (v.visitor_class || 'weekday') === cls.classType));
    setAllStudents(byClass);
    setLogs(map);
    if (!quiet) setLoading(false);
  }, [authed, date, classId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (date !== todayLocal()) return;
    // Hold the refresh while a time box is open — refreshing mid-edit is what
    // used to make a typed time snap back to its old value.
    const t = setInterval(() => { if (editCount.current === 0) load(true); }, 12000);
    return () => clearInterval(t);
  }, [date, load]);

  const allForClass = allStudents[classId] || [];
  const students = query.trim()
    ? allForClass.filter(s0 => s0.name.toLowerCase().includes(query.trim().toLowerCase()))
    : allForClass;
  const sess = sessionsFor(cls);
  const primarySession = cls.classType === 'weekday'
    ? 'single'
    : (nowHM() < schedule.weekend.morning.sessionEnd ? 'morning' : 'afternoon');

  useEffect(() => { setShowAnyway(false); }, [date, classId]);
  // New students go into the section being viewed.
  useEffect(() => { if (secFilter) setNewSection(secFilter); }, [secFilter]);
  // The More menu closes on a click anywhere else, or on Escape.
  useEffect(() => {
    if (!menuFor) return;
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement)?.closest?.('[data-more-menu]')) setMenuFor(null);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuFor(null); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [menuFor]);

  // ---- actions ----
  const addStudent = async () => {
    const name = newName.trim();
    if (!name) return;
    const sb = await authed();
    await sb.from('attendance_students').insert({ name, class_type: cls.classType, section: cls.hasSections ? newSection : 1, active: true });
    setNewName('');
    load(true);
  };
  // Paste a whole class at once: one name per line.
  const addBulk = async () => {
    const names = bulkText.split('\n').map(n => n.trim()).filter(Boolean);
    if (!names.length || bulkBusy) return;
    setBulkBusy(true);
    const sb = await authed();
    await sb.from('attendance_students').insert(
      names.map(name => ({ name, class_type: cls.classType, section: cls.hasSections ? newSection : 1, active: true })),
    );
    setBulkText(''); setShowBulk(false); setBulkBusy(false);
    load(true);
  };

  const saveName = async (id: string) => {
    const name = editName.trim();
    if (!name) { setEditingId(null); return; }
    const sb = await authed();
    await sb.from('attendance_students').update({ name }).eq('id', id);
    setEditingId(null);
    load(true);
  };
  // The first day a student is accountable. Blank = counted from the start.
  const addMakeup = async () => {
    if (!makeupFor || !makeupDate) return;
    const sb = await authed();
    const { error } = await sb.from('attendance_logs').insert({
      student_id: makeupFor.id, session: 'makeup',
      log_date: makeupDate, check_in: hmToIso(makeupDate, '14:45'),
    });
    if (error) {
      // One make-up per student per date: the database enforces it.
      setMakeupMsg(error.code === '23505'
        ? 'A make-up is already recorded for that date.'
        : `Could not save: ${error.message}`);
      return;
    }
    setMakeupMsg('');
    load(true);
  };
  const removeMakeup = async (logId: string) => {
    const sb = await authed();
    await sb.from('attendance_logs').delete().eq('id', logId);
    load(true);
  };
  const makeupsOf = (studentId: string) => makeupRows.filter(m => m.student_id === studentId);

  const setEnrolledFrom = async (id: string, d: string) => {
    const sb = await authed();
    await sb.from('attendance_students').update({ enrolled_from: d || null }).eq('id', id);
    load(true);
  };

  const moveToSection = async (id: string, section: number) => {
    const sb = await authed();
    await sb.from('attendance_students').update({ section }).eq('id', id);
    load(true);
  };
  // ---- archive actions ----
  const archiveStudents = async (ids: string[]): Promise<boolean> => {
    if (!ids.length) return false;
    setArchiveBusy(true);
    const sb = await authed();
    const { error } = await sb.from('attendance_students')
      .update({ active: false, archived_at: new Date().toISOString() })
      .in('id', ids);
    setArchiveBusy(false);
    if (error) { setArchiveMsg(`Could not archive: ${error.message}`); return false; }
    setArchiveMsg('');
    load(true);
    return true;
  };
  const confirmArchive = async () => {
    if (!pendingArchive) return;
    if (await archiveStudents([pendingArchive.id])) setPendingArchive(null);
  };
  // The whole class, never just the search results.
  const confirmArchiveAll = async () => {
    if (await archiveStudents(allForClass.map(s0 => s0.id))) {
      setPendingArchiveAll(false);
      setManageMode('archived');
    }
  };
  const restoreStudent = async (id: string) => {
    const sb = await authed();
    const { error } = await sb.from('attendance_students')
      .update({ active: true, archived_at: null })
      .eq('id', id);
    if (error) { setArchiveMsg(`Could not restore: ${error.message}`); return; }
    setArchiveMsg('');
    setArchiveView(null);
    load(true);
  };
  const studentLogs = async (id: string): Promise<any[]> => {
    const sb = await authed();
    const { data } = await sb.from('attendance_logs')
      .select('id, student_id, session, check_in, check_out, log_date, na')
      .eq('student_id', id)
      .order('log_date', { ascending: true });
    return data || [];
  };
  const openArchived = async (stu: Student) => setArchiveView({ stu, logs: await studentLogs(stu.id) });

  // One archived student's record, over their own time in the class: from
  // when they enrolled (or were added) to the day they were archived.
  const archivedRecord = (stu: Student, logsIn: any[]) => {
    const dates = logsIn.map((l: any) => l.log_date as string).sort();
    const end = stu.archivedAt ? nyDate(stu.archivedAt) : (dates[dates.length - 1] || todayLocal());
    let start = stu.enrolledFrom || stu.joined || dates[0] || end;
    if (dates[0] && dates[0] < start) start = dates[0];
    // Added to the roster before term began? Start at the term, if it covers them.
    if (termStart && termStart > start && termStart <= end) start = termStart;
    const r = summarise([stu], logsIn, start, end, { clampToTerm: false, floorToFirstRecord: false });
    return { row: r.rows[0], start, end };
  };

  const downloadStudentCsv = (stu: Student, logsIn: any[]) => {
    const { row, start, end } = archivedRecord(stu, logsIn);
    const lines: (string | number)[][] = [
      ['Student', stu.name], ['Section', `S${stu.section}`], ['Class', cls.title],
      ['From', start], ['To', end],
      ['Class days', row.days], ['Present', row.P], ['Late', row.L], ['Absent', row.A],
      ['Make-ups', row.makeups], ['Attendance %', row.rate],
      [],
      ['Date', 'Mark', 'Time in', 'Time out', 'Make-up'],
      ...row.daily.map(d => [d.day, d.marks.join(' '), d.in1, d.out1, d.makeup ? 'Yes' : '']),
    ];
    const csv = lines.map(l => l.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url; a.download = `attendance-${stu.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  // ---- class levels ----
  const saveLevels = async (next: ClassLevels) => {
    const sb = await authed();
    const { error } = await sb.from('attendance_settings')
      .upsert({ key: 'classes', value: next, updated_at: new Date().toISOString() });
    if (!error) setLevels(next);
  };

  // ---- personal codes ----
  // Six random digits, never one another student already has.
  const makeCode = (taken: Set<string>): string => {
    const buf = new Uint32Array(1);
    let c = '';
    do { crypto.getRandomValues(buf); c = String(100000 + (buf[0] % 900000)); } while (taken.has(c));
    return c;
  };
  // Gives each student a new code (replacing any old one) and returns the
  // full, updated list. A new code also clears that student's wrong tries,
  // so a student who was locked out can try again straight away.
  const saveCodes = async (ids: string[]): Promise<Record<string, string> | null> => {
    if (!ids.length) return codes;
    setCodeBusy(true);
    const taken = new Set(Object.values(codes));
    const rows = ids.map(id => { const code = makeCode(taken); taken.add(code); return { student_id: id, code, created_at: new Date().toISOString() }; });
    const sb = await authed();
    const { error } = await sb.from('attendance_codes').upsert(rows, { onConflict: 'student_id' });
    if (error) { setCodeBusy(false); setCodeMsg(`Could not save the code: ${error.message}`); return null; }
    await sb.from('attendance_code_attempts').delete().in('student_id', ids);
    const next = { ...codes };
    rows.forEach(r => { next[r.student_id] = r.code; });
    setCodes(next);
    setCodeMsg('');
    setCodeBusy(false);
    return next;
  };
  // Lets a locked student try again with the same code (no new slip needed).
  const unlockCode = async (stu: Student) => {
    setCodeBusy(true); setCodeMsg(''); setCodeNote('');
    const sb = await authed();
    const { error } = await sb.from('attendance_code_attempts').delete().eq('student_id', stu.id);
    setCodeBusy(false);
    if (error) { setCodeMsg(`Could not unlock: ${error.message}`); return; }
    setLocked(prev => { const next = { ...prev }; delete next[stu.id]; return next; });
    setCodeNote(`${stu.name} is unlocked and can try again. The code has not changed.`);
    setTimeout(() => setCodeNote(''), 8000);
  };
  const confirmNewCode = async () => {
    if (!pendingNewCode) return;
    if (await saveCodes([pendingNewCode.id])) setPendingNewCode(null);
  };

  // Printable code slips, cut out and handed to students. Black and white,
  // fifteen to a page. Students without a code get one first. The window is
  // opened straight away (before anything is saved) so the browser does not
  // block it as a pop-up.
  const printSlipsFor = async (list: Student[]) => {
    if (!list.length) return;
    const w = window.open('', '_blank');
    if (!w) { alert('Please allow pop-ups for this site so the slips can open.'); return; }
    w.document.write('<p style="font-family:Arial,sans-serif;padding:24px">Preparing the slips…</p>');
    const missing = list.filter(st => !codes[st.id]).map(st => st.id);
    const all = missing.length ? await saveCodes(missing) : codes;
    if (!all) { w.close(); return; }
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const origin = window.location.origin;
    const host = window.location.host;
    const slips = list.map(st => {
      const code = all[st.id];
      const link = `${origin}/eligibility?s=${encodeURIComponent(st.id)}&k=${code}`;
      const qr = renderToStaticMarkup(<QRCodeSVG value={link} size={92} level="M" />);
      return `<div class="slip">
        <div class="qr">${qr}</div>
        <div class="txt">
          <div class="nm">${esc(st.name)}</div>
          <div class="cl">${esc(cls.title)}${cls.hasSections ? ` · Section ${st.section}` : ''}</div>
          <div class="lb">Your private code</div>
          <div class="code">${fmtCode(code)}</div>
          <div class="how">Scan the QR code to check your exam eligibility, or go to <b>${esc(host)}/eligibility</b></div>
          <div class="keep">Keep this code private.</div>
        </div>
      </div>`;
    }).join('');
    const styles = `
      @page { size: A4; margin: 10mm; }
      * { box-sizing: border-box; }
      body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #000; }
      .grid { display: grid; grid-template-columns: repeat(3, 1fr); }
      .slip { height: 54mm; border: 1px dashed #000; margin: -0.5px 0 0 -0.5px; padding: 4mm; display: flex; gap: 3mm; align-items: flex-start; break-inside: avoid; page-break-inside: avoid; }
      .qr svg { width: 22mm; height: 22mm; display: block; }
      .txt { min-width: 0; }
      .nm { font-size: 10.5pt; font-weight: bold; line-height: 1.2; }
      .cl { font-size: 8pt; margin-top: 1mm; }
      .lb { font-size: 7.5pt; margin-top: 3mm; text-transform: uppercase; letter-spacing: 0.05em; }
      .code { font-family: 'Courier New', Courier, monospace; font-size: 19pt; font-weight: bold; letter-spacing: 1px; margin-top: 0.5mm; white-space: nowrap; }
      .how { font-size: 7.5pt; line-height: 1.3; margin-top: 2mm; }
      .keep { font-size: 7.5pt; font-weight: bold; margin-top: 1mm; }`;
    w.document.open();
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Code slips — ${esc(cls.title)}</title>
      <style>${styles}</style></head><body><div class="grid">${slips}</div></body></html>`);
    w.document.close(); w.focus();
    setTimeout(() => w.print(), 300);
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const sb = await authed();
    await sb.from('attendance_students').delete().eq('id', pendingDelete.id);
    setPendingDelete(null);
    load(true);
  };
  const confirmCheckIn = async () => {
    if (!pendingIn) return;
    const sb = await authed();
    await sb.from('attendance_logs').insert({
      student_id: pendingIn.studentId, session: pendingIn.session,
      log_date: date, check_in: new Date().toISOString(),
    });
    setPendingIn(null);
    load(true);
  };
  // One tap writes the class-end time on every checked-in student who has
  // no departure yet. Individual rows can still be edited afterwards.
  // Weekend, the whole day in one tap. Students scan once in the morning;
  // the normal day is stay to 12:00, come back at 1:00, stay to 4:30. So
  // that is what this writes, and you correct only the people who did
  // something else.
  //
  // The afternoon rows go in already closed. Creating them open was the old
  // trap: "All out" had already run over the rows that existed at the time,
  // so the new afternoons stayed blank and had to be typed by hand.
  //
  // Safe to press again at any point in the day — it only ever fills what is
  // still blank, and never touches a time you have already set.
  const fillWeekendDay = async () => {
    const sb = await authed();
    const amEnd = schedule.weekend.morning.sessionEnd;        // 12:00
    const pmStart = schedule.weekend.afternoon.sessionStart;  // 1:00 — when class
                                                              // begins, not when
                                                              // the QR opens
    const pmEnd = schedule.weekend.afternoon.sessionEnd;      // 4:30
    // The whole class, never just the search results.
    const everyone = [...allForClass, ...visitors];

    // 1. Anyone here this morning is assumed back after lunch — arrival and
    //    departure both written, so nothing is left half-filled.
    const needPm = everyone.filter(stu => {
      const am = logs[`${stu.id}:morning`];
      return am?.check_in && !am.na && !logs[`${stu.id}:afternoon`];
    });
    if (needPm.length) {
      await sb.from('attendance_logs').insert(
        needPm.map(stu => ({
          student_id: stu.id, session: 'afternoon', log_date: date,
          check_in: hmToIso(date, pmStart),
          check_out: hmToIso(date, pmEnd),
        })),
      );
    }

    // 2. Close every session still hanging open at its own end time.
    const open = everyone.flatMap(stu => sess
      .map(se => ({ se, l: logs[`${stu.id}:${se}`] }))
      .filter(x => x.l && x.l.check_in && !x.l.check_out && !x.l.na));
    if (open.length) {
      await Promise.all(open.map(({ se, l }) =>
        sb.from('attendance_logs')
          .update({ check_out: hmToIso(date, se === 'morning' ? amEnd : pmEnd) })
          .eq('id', l!.id)));
    }

    if (!needPm.length && !open.length) return;
    load(true);
  };

  const checkEveryoneOut = async () => {
    const sb = await authed();
    // Everyone present today — roster students and visiting students alike.
    // The whole class, never just the search results.
    const everyone = [...allForClass, ...visitors];
    const targets = everyone.flatMap(stu => sess
      .map(se => ({ se, l: logs[`${stu.id}:${se}`] }))
      .filter(x => x.l && x.l.check_in && !x.l.check_out && !x.l.na));
    await Promise.all(targets.map(({ se, l }) =>
      sb.from('attendance_logs').update({ check_out: hmToIso(date, sessionEndOf(schedule, se)) }).eq('id', l!.id)));
    load(true);
  };

  // Removes today's record for one session — the student returns to A and
  // drops off the export. Used when someone appears briefly then leaves.
  const confirmClear = async () => {
    if (!pendingClear) return;
    const sb = await authed();
    await sb.from('attendance_logs').delete().eq('id', pendingClear.log.id);
    setPendingClear(null);
    load(true);
  };

  const saveCalendar = async (next: { termStart?: string; termEnd?: string; closures?: Closure[]; termSeason?: Season; termYear?: number }) => {
    const sb = await authed();
    const value = {
      termStart: next.termStart ?? termStart,
      termEnd: next.termEnd ?? termEnd,
      closures: next.closures ?? closures,
      termSeason: next.termSeason ?? termSeason,
      termYear: next.termYear ?? termYear,
    };
    const { error } = await sb.from('attendance_settings')
      .upsert({ key: 'calendar', value, updated_at: new Date().toISOString() });
    if (error) return;
    if (next.termStart !== undefined) setTermStart(next.termStart);
    if (next.termEnd !== undefined) setTermEnd(next.termEnd);
    if (next.closures !== undefined) setClosures(next.closures);
    if (next.termSeason !== undefined) setTermSeason(next.termSeason);
    if (next.termYear !== undefined) setTermYear(next.termYear);
  };

  /** Is this date inside any closure? */
  const isClosed = (d: string) => closures.some(c => d >= c.from && d <= (c.to || c.from));
  const closureFor = (d: string) => closures.find(c => d >= c.from && d <= (c.to || c.from));

  // The "No class" button on the day being viewed.
  const toggleNoClass = async () => {
    const existing = closureFor(date);
    if (existing && existing.from === existing.to) {
      await saveCalendar({ closures: closures.filter(c => c !== existing) });
    } else if (!existing) {
      await saveCalendar({
        closures: [...closures, { from: date, to: date, label: 'No class' }]
          .sort((a, b) => a.from.localeCompare(b.from)),
      });
    }
    // A date inside a multi-day holiday is left alone — remove it in Settings.
  };

  const addClosure = async () => {
    const from = newClosure.from;
    if (!from) return;
    const to = newClosure.to || from;
    if (to < from) return;
    await saveCalendar({
      closures: [...closures, { from, to, label: newClosure.label.trim() || 'No class' }]
        .sort((a, b) => a.from.localeCompare(b.from)),
    });
    setNewClosure({ from: '', to: '', label: '' });
  };

  const removeClosure = async (c: Closure) =>
    saveCalendar({ closures: closures.filter(x => x !== c) });

  const setTime = async (log: Log, field: 'check_in' | 'check_out', hm: string) => {
    const sb = await authed();
    await sb.from('attendance_logs').update({ [field]: hm ? hmToIso(date, hm) : null }).eq('id', log.id);
    load(true);
  };
  const toggleVisitorMode = async (on: boolean) => {
    const sb = await authed();
    const { error } = await sb.from('attendance_settings')
      .upsert({ key: 'visitor_mode', value: { enabled: on, date: todayInNewYork() }, updated_at: new Date().toISOString() });
    if (!error) setVisitorMode(on);
  };
  const removeVisitor = async (id: string) => {
    const sb = await authed();
    await sb.from('attendance_students').delete().eq('id', id);
    load(true);
  };
  // A walk-in who turns out to belong here becomes a normal student.
  // Their id does not change, so today's check-in comes with them.
  const confirmPromote = async () => {
    if (!promoteVisitor) return;
    const name = promoteVisitor.name.trim();
    if (!name) return;
    const sb = await authed();
    await sb.from('attendance_students').update({
      name,
      class_type: cls.classType,
      section: cls.hasSections ? Number(promoteVisitor.section) : 1,
      visitor_level: null,
      visitor_date: null,
      visitor_class: null,
    }).eq('id', promoteVisitor.id);
    setPromoteVisitor(null);
    load(true);
  };

  const confirmRemoveVisitor = async () => {
    if (!pendingRemoveVisitor) return;
    await removeVisitor(pendingRemoveVisitor.id);
    setPendingRemoveVisitor(null);
  };
  const saveVisitor = async () => {
    if (!editVisitor) return;
    const name = editVisitor.name.trim();
    if (!name) return;
    const sb = await authed();
    await sb.from('attendance_students').update({
      name,
      visitor_level: `${editVisitor.level} · Section ${editVisitor.section}`,
      section: Number(editVisitor.section),
    }).eq('id', editVisitor.id);
    setEditVisitor(null);
    load(true);
  };

  const removeAllVisitors = async () => {
    const sb = await authed();
    await Promise.all(visitors.map(v => sb.from('attendance_students').delete().eq('id', v.id)));
    setPendingClearVisitors(false);
    load(true);
  };

  // Testing mode lasts one hour, then switches itself off.
  const TESTING_MINUTES = 60;
  const setTesting = (on: boolean) => saveSchedule({
    ...schedule,
    testingMode: on,
    testingUntil: on ? new Date(Date.now() + TESTING_MINUTES * 60000).toISOString() : null,
  });
  const testingOn = testingActive(schedule);
  const markFor = (studentId: string, session: string): Mark => {
    const l = logs[`${studentId}:${session}`];
    // The scoring engine expects 24h "HH:MM" — never the display format.
    const ci = l?.check_in ? toHM24(l.check_in) : null;
    const co = l?.check_out ? toHM24(l.check_out) : null;
    return scoreSession(session, ci, co, schedule);
  };

  // ---- schedule ----
  const saveSchedule = async (next: ScheduleConfig) => {
    const sb = await authed();
    const { error } = await sb.from('attendance_settings')
      .upsert({ key: 'schedule', value: next, updated_at: new Date().toISOString() });
    if (error) { setSchedMsg(`Could not save: ${error.message}`); return; }
    setSchedule(next);
    setSchedDraft(next);
    setSchedMsg('Saved.');
    setTimeout(() => setSchedMsg(''), 2500);
  };
  const editSched = (path: string[], value: any) => {
    setSchedDraft(prev => {
      const next: any = JSON.parse(JSON.stringify(prev));
      let node = next;
      for (let i = 0; i < path.length - 1; i++) node = node[path[i]];
      node[path[path.length - 1]] = value;
      return next;
    });
  };
  const schedDirty = JSON.stringify(schedDraft) !== JSON.stringify(schedule);

  // ---- records ----
  const loadRecords = useCallback(async () => {
    setRLoading(true);
    const sb = await authed();
    const { data } = await sb
      .from('attendance_logs')
      .select('id, student_id, session, check_in, check_out, log_date, na')
      .gte('log_date', rStart)
      .lte('log_date', rEnd)
      .order('log_date', { ascending: true });
    setRLogs(data || []);
    setRLoading(false);
  }, [authed, rStart, rEnd]);

  useEffect(() => { if (view === 'records') loadRecords(); }, [view, loadRecords]);

  // ---- exam eligibility ----
  // Each exam counts only the class days inside its own window (from–to),
  // which you set by hand. P is a full day, L half a day, and every make-up
  // in the window is a full day — no cap, unlike the Records rate.
  const classExams = exams
    .filter(e => e.classType === cls.classType)
    .sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  const todayISO = todayLocal();
  // Default to the exam whose window is running now or comes next.
  const selExam = classExams.find(e => e.id === selExamId)
    || classExams.find(e => e.to >= todayISO)
    || classExams[classExams.length - 1]
    || null;

  useEffect(() => {
    setExamEdit(selExam ? { name: selExam.name, from: selExam.from, to: selExam.to, minDays: String(selExam.minDays) } : null);
    setPendingDeleteExam(false);
  }, [selExam?.id, selExam?.name, selExam?.from, selExam?.to, selExam?.minDays]);

  const examSpan = classExams.length
    ? { from: classExams.reduce((m, e) => (e.from < m ? e.from : m), classExams[0].from),
        to: classExams.reduce((m, e) => (e.to > m ? e.to : m), classExams[0].to) }
    : null;

  const loadExamLogs = useCallback(async () => {
    if (!examSpan) { setELogs([]); return; }
    setELoading(true);
    const sb = await authed();
    const { data } = await sb
      .from('attendance_logs')
      .select('id, student_id, session, check_in, check_out, log_date, na')
      .gte('log_date', examSpan.from)
      .lte('log_date', examSpan.to)
      .order('log_date', { ascending: true });
    setELogs(data || []);
    setELoading(false);
  }, [authed, examSpan?.from, examSpan?.to]);

  useEffect(() => { if (view === 'exams') loadExamLogs(); }, [view, loadExamLogs]);

  const saveExams = async (list: Exam[]): Promise<boolean> => {
    const sb = await authed();
    const { error } = await sb.from('attendance_settings')
      .upsert({ key: 'exams', value: { list }, updated_at: new Date().toISOString() });
    if (error) { setExamMsg(`Could not save: ${error.message}`); return false; }
    setExams(list);
    return true;
  };

  /** Checks an exam form; returns an error message, or null when it is fine. */
  const examProblem = (f: { name: string; from: string; to: string; minDays: string }): string | null => {
    if (!f.name.trim()) return 'Give the exam a name.';
    if (!f.from || !f.to) return 'Pick both the first and the last day that count.';
    if (f.to < f.from) return 'The last day comes before the first day.';
    const n = Number(f.minDays);
    if (!f.minDays || !Number.isFinite(n) || n <= 0) return 'Enter the minimum number of days.';
    return null;
  };

  const openAddExam = () => {
    // Start the new window the day after the latest one ends.
    const last = classExams.reduce<string>((m, e) => (e.to > m ? e.to : m), '');
    setNewExam({ name: '', from: last ? dayAfter(last) : (termStart || ''), to: '', minDays: '' });
    setExamMsg('');
    setShowAddExam(true);
  };

  const addExam = async () => {
    const problem = examProblem(newExam);
    if (problem) { setExamMsg(problem); return; }
    const ex: Exam = {
      id: newExamId(), classType: cls.classType, name: newExam.name.trim(),
      from: newExam.from, to: newExam.to, minDays: Number(newExam.minDays),
    };
    if (await saveExams([...exams, ex])) {
      setSelExamId(ex.id);
      setShowAddExam(false);
      setExamMsg('');
    }
  };

  const saveExamEdit = async () => {
    if (!selExam || !examEdit) return;
    const problem = examProblem(examEdit);
    if (problem) { setExamMsg(problem); return; }
    const updated: Exam = { ...selExam, name: examEdit.name.trim(), from: examEdit.from, to: examEdit.to, minDays: Number(examEdit.minDays) };
    if (await saveExams(exams.map(e => (e.id === selExam.id ? updated : e)))) {
      setExamMsg('Saved.');
      setTimeout(() => setExamMsg(''), 2500);
    }
  };

  const deleteExam = async () => {
    if (!selExam) return;
    if (await saveExams(exams.filter(e => e.id !== selExam.id))) {
      setSelExamId(null);
      setPendingDeleteExam(false);
    }
  };

  const examEditDirty = Boolean(selExam && examEdit && (
    examEdit.name !== selExam.name || examEdit.from !== selExam.from ||
    examEdit.to !== selExam.to || examEdit.minDays !== String(selExam.minDays)));

  // The calculation is shared with the students' eligibility page
  // (attendanceEligibility.ts), so both always give the same answer.
  const buildEligibility = (ex: Exam, roster: Student[] = students) =>
    eligibilityFor(ex, roster, eLogs, { classType: cls.classType, schedule, closures, today: todayLocal() });

  // "Labor Day (Mon, Sep 7)", "Winter break (Mon, Dec 21 – Thu, Dec 31, 6 class days)"
  const skippedText = (sk: { label: string; days: string[] }[]): string =>
    sk.map(c => {
      const span = c.days.length === 1
        ? prettyDay(c.days[0])
        : `${prettyDay(c.days[0])} – ${prettyDay(c.days[c.days.length - 1])}, ${c.days.length} class days`;
      // A closure saved without a real name just shows its dates.
      return c.label && !/^no class$/i.test(c.label) ? `${c.label} (${span})` : span;
    }).join('; ');
  const skippedCount = (sk: { days: string[] }[]) => sk.reduce((n, c) => n + c.days.length, 0);

  // Printable eligibility sheet, in the same paper style as the daily sheet.
  // Always the whole class — the search box never trims a printed record.
  const printExamSheet = () => {
    if (!selExam) return;
    const { rows, heldDays, daysLeft, ended, skipped } = buildEligibility(selExam, allForClass);
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const usDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' });
    const okCount = rows.filter(r => r.eligible).length;
    const bodyHtml = rows.map((r, i) => '<tr' + (r.eligible ? '' : ' class="no"') + '>'
      + `<td class="c">${i + 1}</td><td class="nm">${esc(r.stu.name.toUpperCase())}</td><td class="c">S${r.stu.section}</td>`
      + `<td class="c">${r.held}</td><td class="c">${r.P}</td><td class="c">${r.L}</td><td class="c">${r.A}</td>`
      + `<td class="c">${r.makeups || ''}</td><td class="c cr">${fmtDays(r.credited)}</td>`
      + `<td class="c">${r.eligible ? '' : fmtDays(r.short)}</td>`
      + `<td class="st">${r.eligible ? 'Eligible' : ended ? 'Not eligible' : 'Not yet'}</td></tr>`).join('');

    const styles = `
        @page { size: A4; margin: 14mm 14mm 16mm; }
        * { box-sizing: border-box; }
        body { font-family: "Times New Roman", Times, serif; color:#000; margin:0; font-size:11pt; }
        .hdr { display:flex; justify-content:space-between; align-items:flex-end; gap:20px; }
        .hdr div { line-height:1.8; }
        .term { font-weight:bold; font-size:13pt; }
        .fld { display:inline-block; min-width:120px; border-bottom:1px solid #000; padding:0 4px; }
        h1 { font-size:15pt; margin:12px 0 6px; padding-top:8px; border-top:2px solid #000; }
        .meta { display:flex; flex-wrap:wrap; gap:4px 22px; font-size:10.5pt; margin:0 0 4px; }
        .meta b { font-weight:bold; }
        .skip { font-size:10pt; margin:0 0 8px; }
        table { width:100%; border-collapse:collapse; table-layout:fixed; }
        thead { display:table-header-group; }
        tr { page-break-inside:avoid; break-inside:avoid; }
        th, td { border:1px solid #000; padding:3px 5px; font-size:10.5pt; line-height:1.2; }
        th { background:#EDEDED; font-size:9.5pt; font-weight:bold; text-align:center; white-space:nowrap; }
        th.l, td.nm, td.st { text-align:left; }
        td { height:22px; }
        td.c { text-align:center; white-space:nowrap; }
        td.cr { font-weight:bold; }
        td.st { white-space:nowrap; }
        tr.no td { background:#F2F2F2; }
        tr.no td.st { font-weight:bold; }
        .key { font-size:9.5pt; margin-top:8px; line-height:1.5; }
        .foot { margin-top:48px; display:flex; justify-content:space-between; font-size:11pt; }
        .sigline { display:inline-block; min-width:210px; border-bottom:1px solid #000; }
        @media print { tr.no td { -webkit-print-color-adjust:exact; print-color-adjust:exact; } th { -webkit-print-color-adjust:exact; print-color-adjust:exact; } }`;

    const notOk = rows.length - okCount;
    const sheet = `
      <div class="hdr">
        <div><div class="term">${term}</div><div>Class Level: <span class="fld">${levelShort(lv, cls.classType)} &nbsp; (${cls.tag})</span></div></div>
        <div><div>Date: <span class="fld">${usDate(todayLocal())}</span></div><div>Instructor: <span class="fld">${esc(instructor)}</span></div></div>
      </div>
      <h1>Exam Eligibility — ${esc(selExam.name)}</h1>
      <div class="meta">
        <span>Counting: <b>${usDate(selExam.from)} – ${usDate(selExam.to)}</b></span>
        <span>Minimum: <b>${fmtDays(selExam.minDays)} days</b></span>
        <span>Class days held: <b>${heldDays.length}</b>${daysLeft.length ? ` (${daysLeft.length} left)` : ''}</span>
        <span>Eligible: <b>${okCount} of ${rows.length}</b>${notOk ? ` · Not ${ended ? 'eligible' : 'yet'}: <b>${notOk}</b>` : ''}</span>
      </div>
      ${skipped.length ? `<p class="skip">No class, not counted: ${esc(skippedText(skipped))}</p>` : '<div style="height:6px"></div>'}
      <table>
        <colgroup>
          <col style="width:7mm"><col><col style="width:11mm"><col style="width:11mm">
          <col style="width:9mm"><col style="width:9mm"><col style="width:9mm">
          <col style="width:18mm"><col style="width:17mm"><col style="width:12mm"><col style="width:25mm">
        </colgroup>
        <thead><tr><th></th><th class="l">Student Name</th><th>Sec.</th><th>Days</th><th>P</th><th>L</th><th>A</th><th>Make-ups</th><th>Credited</th><th>Short</th><th class="l">Status</th></tr></thead>
        <tbody>${bodyHtml}</tbody>
      </table>
      <div class="key">
        <b>Days</b> = class days counted for the student · <b>Credited</b>: P = 1 day, L = ½ day, each make-up = 1 day ·
        <b>Short</b> = days still missing to reach the minimum. N/A days and days before a student enrolled are not counted.
      </div>
      <div class="foot">
        <span>Instructor Signature: <span class="sigline">&nbsp;</span></span>
      </div>`;

    const w = window.open('', '_blank');
    if (!w) { alert('Please allow pop-ups for this site so the sheet can open.'); return; }
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Eligibility — ${esc(selExam.name)}</title>
      <style>${styles}</style></head><body>${sheet}</body></html>`);
    w.document.close(); w.focus();
    setTimeout(() => w.print(), 300);
  };

  const downloadExamCsv = () => {
    if (!selExam) return;
    const { rows, ended } = buildEligibility(selExam);
    const head = ['Student', 'Section', 'Class days', 'Present', 'Late', 'Absent', 'Make-ups', 'Days credited', 'Minimum', 'Status'];
    const csv = [head, ...rows.map(r => [
      r.stu.name, `S${r.stu.section}`, r.held, r.P, r.L, r.A, r.makeups, fmtDays(r.credited), selExam.minDays,
      r.eligible ? 'Eligible' : ended ? `Not eligible (short ${fmtDays(r.short)})` : `Needs ${fmtDays(r.short)} more`,
    ])].map(row => row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url; a.download = `exam-eligibility-${selExam.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  // The Records maths, for any list of students over any stretch of days.
  // Records uses it for the class; the archive uses it for one student, with
  // their own dates rather than the current term's.
  const summarise = (
    roster: Student[], logsIn: any[], rangeStart: string, rangeEnd: string,
    opts: { clampToTerm: boolean; floorToFirstRecord: boolean } = { clampToTerm: true, floorToFirstRecord: true },
  ) => {
    const ids = new Set(roster.map(st => st.id));
    const classLogs = logsIn.filter((l: any) => ids.has(l.student_id));
    // Class was held on a day if anyone in this class checked in —
    // holidays and cancelled days never count against a student.
    // Class days come from the meeting pattern (e.g. Mon–Thu), not from
    // who happened to check in — a day when everyone was absent is still a
    // class day. Days marked "no class" are excluded, and nothing before
    // the first record is invented.
    const recorded = classLogs.map((l: any) => l.log_date as string).sort();
    const floor = opts.floorToFirstRecord && recorded.length ? recorded[0] : rangeStart;
    // Start at the later of: range start, term start, first record.
    let from = floor > rangeStart ? floor : rangeStart;
    if (opts.clampToTerm && termStart && termStart > from) from = termStart;
    // End at the earlier of: range end, term end, today.
    const today = todayLocal();
    let to = rangeEnd < today ? rangeEnd : today;
    if (opts.clampToTerm && termEnd && termEnd < to) to = termEnd;

    const meetDays = cls.classType === 'weekday' ? schedule.weekday.days : schedule.weekend.days;
    const heldDays = meetingDays(from, to, meetDays).filter(d => !isClosed(d));
    const byKey = new Map<string, any>();
    classLogs.forEach((l: any) => byKey.set(`${l.student_id}:${l.log_date}:${l.session}`, l));

    const scoreOf = (se: string, ci: string | null, co: string | null): Mark =>
      scoreSession(se, ci, co, schedule);

    // Every student is judged over every day the class was held. Days that
    // genuinely do not apply to someone (joined mid-term, excused) are
    // marked N/A by hand — guessing from their first check-in would hide
    // real absences at the start of term.
    const rows = roster.map(stu => {
      let P = 0, L = 0, A = 0;
      // Days before a student enrolled are not theirs to answer for.
      const myDays = stu.enrolledFrom
        ? heldDays.filter(d => d >= stu.enrolledFrom!)
        : heldDays;
      const daily: { day: string; marks: Mark[]; in1: string; out1: string; outAssumed: boolean; makeup?: boolean }[] = [];
      myDays.forEach(day => {
        // A day marked N/A does not apply to this student: no mark, and it
        // is left out of both the totals and the attendance rate.
        // N/A applies per session: an excused afternoon is left out of the
        // totals on its own, without excusing the morning too.
        const marks: Mark[] = [];
        sess.forEach(se => {
          const l = byKey.get(`${stu.id}:${day}:${se}`);
          if (l?.na) return;                       // this session does not count
          marks.push(scoreOf(se, l?.check_in ? toHM24(l.check_in) : null, l?.check_out ? toHM24(l.check_out) : null));
        });
        if (!marks.length) return;                 // every session excused
        marks.forEach(m => { if (m === 'P') P++; else if (m === 'L') L++; else A++; });
        const first = byKey.get(`${stu.id}:${day}:${sess[0]}`);
        // No recorded departure means "stayed to the end" — the same
        // assumption the mark and the printed sheet use, so show it here
        // too rather than leaving the line looking incomplete.
        const realOut = toHM(first?.check_out || null);
        const assumed = Boolean(first?.check_in) && !realOut;
        daily.push({
          day, marks,
          in1: toHM(first?.check_in || null),
          out1: realOut || (assumed ? hm24To12(sessionEndOf(schedule, sess[0])) : ''),
          outAssumed: assumed,
        });
      });
      // Make-up classes are extra credit: each one adds a P without
      // cancelling the absence it makes up for.
      // Each make-up is worth one mark: a full day for the weekday class,
      // half a weekend day (because a weekend day is two sessions).
      // Make-up classes recover missed time. They do NOT add class days:
      // every student is measured over the same days the class was held.
      // A make-up is worth one mark — a full weekday, or half a weekend day
      // (a weekend day being two sessions) — and nobody can recover more
      // than they missed, so a rate can never exceed 100%. The absences and
      // the make-ups both stay visible in their own columns.
      const makeupLogs = classLogs.filter((l: any) =>
        l.student_id === stu.id && l.session === 'makeup' && !l.na);
      makeupLogs.forEach((l: any) => {
        daily.push({
          day: l.log_date, marks: ['P'], in1: toHM(l.check_in), out1: '', outAssumed: false, makeup: true,
        });
      });
      daily.sort((a, b) => a.day.localeCompare(b.day));

      const makeups = makeupLogs.length;
      const recovered = Math.min(makeups, A);      // cannot recover more than missed
      // P / L / A count SLOTS, not days: a weekend day is two of them.
      // The rate divides slots by slots, so it is a true percentage either
      // way — but the column beside it has to be days, or three Saturdays
      // read as six.
      const total = P + L + A;                      // slots that counted
      const days = daily.filter(d => !d.makeup).length;
      const rate = total ? Math.round((((P + recovered) + 0.5 * L) / total) * 100) : 0;
      return { stu, P, L, A, total, days, rate, makeups, recovered, daily };
    });
    return { rows, heldDays };
  };
  const buildRecords = () => summarise(students, rLogs, rStart, rEnd);

  const downloadRecordsCsv = () => {
    const { rows } = buildRecords();
    const head = ['Student', 'Section', 'Class days', 'Slots', 'Present', 'Late', 'Absent', 'Make-ups', 'Recovered', 'Attendance %'];
    const csv = [head, ...rows.map(r => [r.stu.name, `S${r.stu.section}`, r.days, r.total, r.P, r.L, r.A, r.makeups, r.recovered, r.rate])]
      .map(row => row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url; a.download = `attendance-records-${rStart}-to-${rEnd}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const setPreset = (kind: 'week' | 'month' | 'all') => {
    const now = new Date();
    if (kind === 'week') {
      const d = new Date(now); d.setDate(now.getDate() - ((now.getDay() + 6) % 7)); // Monday
      setRStart(d.toLocaleDateString('en-CA'));
    } else if (kind === 'month') {
      setRStart(monthStart());
    } else {
      setRStart(termStart || '2026-01-01');
    }
    setREnd(todayLocal());
  };

  // ---- export (unchanged school sheet) ----
  const printSheet = () => {
    const pretty = new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' });
    const cols = ['Time in', 'Time out'];

    // The sheet shows ONE arrival and ONE departure, even for the weekend's
    // two sessions: first time in, last time out. The two marks are kept
    // in Records — the paper only needs the day's span.
    const dayTimes = (id: string): [string, string] => {
      const ins: string[] = [], outs: string[] = [];
      sess.forEach(se => {
        const l = logs[`${id}:${se}`];
        if (!l || l.na || !l.check_in) return;
        ins.push(toHM24(l.check_in));
        outs.push(l.check_out ? toHM24(l.check_out) : sessionEndOf(schedule, se));
      });
      if (!ins.length) return ['', ''];
      const firstIn = ins.sort()[0];
      const lastOut = blankTimeOut ? '' : outs.sort()[outs.length - 1];
      return [hm24To12(firstIn), lastOut ? hm24To12(lastOut) : ''];
    };
    // Only students who actually attended appear on the signed sheet —
    // an absent student must never have a signable row.
    const attended = students.filter(stu =>
      sess.some(se => {
        const l = logs[`${stu.id}:${se}`];
        return l?.check_in && !l.na;
      }));
    // Printed in arrival order: the times then run in sequence down the
    // page, and anyone written in by hand belongs naturally at the bottom.
    const firstIn = (stu: Student) => {
      const times = sess.map(se => logs[`${stu.id}:${se}`]?.check_in).filter(Boolean) as string[];
      return times.length ? times.sort()[0] : '';
    };
    const ordered = [...attended].sort((a, b) => firstIn(a).localeCompare(firstIn(b)));
    const bodyHtml = ordered.map((stu, i) => {
      const times = dayTimes(stu.id);
      return '<tr>'
        + `<td class="n">${i + 1}</td><td class="nm">${stu.name.toUpperCase()}</td><td class="sec">S${stu.section}</td>`
        + times.map(t => `<td class="t">${t}</td>`).join('')
        + '<td class="sg"></td></tr>';
    }).join('');
    // --- visitor sheet body (their own page) ---
    const vAttended = visitors
      .filter(v => sess.some(se => logs[`${v.id}:${se}`]?.check_in))
      .sort((a, b) => {
        const t = (x: any) => (sess.map(se => logs[`${x.id}:${se}`]?.check_in).filter(Boolean) as string[]).sort()[0] || '';
        return t(a).localeCompare(t(b));
      });
    const vBody = vAttended.map((v, i) => {
      const times = dayTimes(v.id);
      return '<tr>'
        + `<td class="n">${i + 1}</td><td class="nm">${v.name.toUpperCase()}</td><td class="sec">${(/Section\s*(\d)/.exec(v.visitor_level || '') || [, '—'])[1]}</td>`
        + times.map(t => `<td class="t">${t}</td>`).join('')
        + '<td class="sg"></td></tr>';
    }).join('');

    const styles = `
        @page { size: A4; margin: 15mm; }
        body { font-family: "Times New Roman", Times, serif; color:#000; margin:0; font-size:12pt; }
        .sheet { page-break-after: always; }
        .sheet:last-child { page-break-after: auto; }
        .hdr { display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:14px; }
        .hdr div { line-height:1.9; }
        .term { font-weight:bold; font-size:13pt; }
        .fld { display:inline-block; min-width:150px; border-bottom:1px solid #000; padding:0 4px; }
        table { width:100%; border-collapse:collapse; }
        th, td { border:1px solid #000; padding:2px 6px; font-size:12pt; }
        th { background:#EDEDED; text-align:left; height:26px; font-size:11pt; }
        td { height:28px; }
        td.n { width:32px; text-align:center; } td.sec { width:78px; text-align:center; } td.t { width:78px; text-align:center; } td.sg { width:150px; }
        .foot { margin-top:120px; font-size:12pt; }
        .sigline { display:inline-block; min-width:250px; border-bottom:1px solid #000; }`;

    const classSheet = `
      <div class="sheet">
        <div class="hdr">
          <div><div class="term">${term}</div><div>Class Level: <span class="fld">${levelShort(lv, cls.classType)} &nbsp; (${cls.tag})</span></div></div>
          <div><div>Date: <span class="fld">${pretty}</span></div><div>Instructor: <span class="fld">${instructor}</span></div></div>
        </div>
        <table><thead><tr><th style="width:30px"></th><th>Student Name</th><th style="width:62px">Section</th>${cols.map(c => `<th style="width:78px">${c}</th>`).join('')}<th style="width:150px">Signature</th></tr></thead>
        <tbody>${bodyHtml}</tbody></table>
        <div class="foot">Instructor Signature: <span class="sigline">&nbsp;</span></div>
      </div>`;

    const visitorSheet = vAttended.length ? `
      <div class="sheet">
        <div class="hdr">
          <div><div class="term">${term}</div><div>Level: <span class="fld">&nbsp;</span></div></div>
          <div><div>Date: <span class="fld">${pretty}</span></div><div>Instructor: <span class="fld">${instructor}</span></div></div>
        </div>
        <table><thead><tr><th style="width:30px"></th><th>Student Name</th><th style="width:70px">Section</th>${cols.map(c => `<th style="width:78px">${c}</th>`).join('')}<th style="width:150px">Signature</th></tr></thead>
        <tbody>${vBody}</tbody></table>
        <div class="foot">Instructor Signature: <span class="sigline">&nbsp;</span></div>
      </div>` : '';

    const w = window.open('', '_blank');
    if (!w) { alert('Please allow pop-ups for this site so the sheet can open.'); return; }
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Attendance ${date}</title>
      <style>${styles}</style></head><body>${classSheet}${visitorSheet}</body></html>`;
    w.document.write(html); w.document.close(); w.focus();
    setTimeout(() => w.print(), 300);
  };

  // ---- Today: which days the class meets, and what to say about today ----
  const meetDaysNow = cls.classType === 'weekday' ? schedule.weekday.days : schedule.weekend.days;
  const meetsOn = (d: string) => meetDaysNow.includes(weekdayOf(d));
  const lastClassDayBefore = (d: string): string | null => {
    let x = d;
    for (let i = 0; i < 60; i++) { x = shiftDay(x, -1); if (meetsOn(x) && !isClosed(x)) return x; }
    return null;
  };
  // The line next to the date: is check-in open right now?
  const statusFor = (d: string): { tone: 'green' | 'grey' | 'amber'; text: string } | null => {
    if (d !== todayLocal()) return null;
    if (isClosed(d)) return { tone: 'grey', text: `No class today: ${closureFor(d)?.label || 'No class'}` };
    if (!meetsOn(d)) return { tone: 'grey', text: 'No class today' };
    if (testingOn) return { tone: 'amber', text: 'Testing mode is on: check-in is open at any hour' };
    const r = rulesFor(primarySession, schedule);
    const now = nowHM();
    if (now < r.checkinOpen) return { tone: 'grey', text: `Check-in opens at ${hm24To12(r.checkinOpen)}` };
    if (now <= r.checkinClose) return { tone: 'green', text: `Check-in open until ${hm24To12(r.checkinClose)} · late after ${hm24To12(r.graceEnd)}` };
    return { tone: 'grey', text: `Check-in closed at ${hm24To12(r.checkinClose)}` };
  };
  // One mark per student for the day. The weekend counts the session they
  // checked in to (usually the morning, carried over by "Fill the day").
  const dayMarkOf = (id: string): Mark | 'NA' => {
    const se = sess.find(x => logs[`${id}:${x}`]) || sess[0];
    if (logs[`${id}:${se}`]?.na) return 'NA';
    return markFor(id, se);
  };
  // All students | Section 1 | Section 2, with how many are in each.
  const sectionFilter = cls.hasSections ? (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
      <span style={{ fontSize: '0.88rem', fontWeight: 600, color: C.sub }}>Show</span>
      <div role="group" aria-label="Show students" style={{ ...ui.seg, height: 38 }}>
        {([0, 1, 2] as const).map(n => {
          const count = n ? allForClass.filter(s0 => s0.section === n).length : allForClass.length;
          return (
            <button key={n} aria-pressed={secFilter === n}
              style={{ ...ui.segBtn(secFilter === n), height: 30, display: 'inline-flex', alignItems: 'center', gap: 8 }}
              onClick={() => setSecFilter(n)}>
              {n ? `Section ${n}` : 'All students'}<CountPill n={count} on={secFilter === n} />
            </button>
          );
        })}
      </div>
    </div>
  ) : null;
  const sectionsShown: number[] = cls.hasSections ? [1, 2].filter(n => !secFilter || n === secFilter) : [0];

  // Everything a Session cell needs, handed down as one object.
  const sessionCtx: SessionCtx = {
    logs, markFor, setTime, setPendingClear, setPendingIn, beginEdit, endEdit,
  };

  const cols = 'minmax(0,1fr) 56px 118px 118px 88px';
  const manageCols = cls.hasSections ? 'minmax(0,1fr) 96px 150px 110px 200px 96px' : 'minmax(0,1fr) 150px 110px 200px 96px';
  const archCols = cls.hasSections ? 'minmax(0,1fr) 70px 150px 300px' : 'minmax(0,1fr) 150px 300px';
  const archivedForClass = (archivedStudents[classId] || []).filter(s0 =>
    !query.trim() || s0.name.toLowerCase().includes(query.trim().toLowerCase()));
  const archivedCount = (archivedStudents[classId] || []).length;

  return (
    <div style={{ ...ui.wrap, ...ui.page }}>
      <style>{PORTAL_CSS}</style>
      {/* ---------- header: which class ---------- */}
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
        <div>
          <div style={ui.kicker}>Class</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h2 style={ui.h1}>{cls.title}</h2>
            <div role="group" aria-label="Class" style={{ ...ui.seg, height: 36 }}>
              {CLASSES.map(c => (
                <button key={c.id} aria-pressed={classId === c.id}
                  style={{ ...ui.segBtn(classId === c.id), height: 28, padding: '0 14px' }}
                  onClick={() => setClassId(c.id)}>
                  {c.classType === 'weekday' ? 'Morning' : 'Weekend'}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ position: 'relative' }}>
            <input
              style={{ ...ui.input, height: 38, width: 210, paddingRight: query ? 30 : 14 }}
              placeholder="Search students"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
            {query && (
              <button
                style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'none', cursor: 'pointer', color: C.faint, fontSize: '1rem', fontFamily: 'inherit', padding: 4 }}
                onClick={() => setQuery('')}
                title="Clear search"
              >×</button>
            )}
          </div>
          <button
            style={{
              ...ui.secondary, height: 38, padding: '0 14px', display: 'inline-flex', alignItems: 'center', gap: 8,
              ...(showSettings ? { background: C.indigoSoft, color: C.indigo, borderColor: C.indigo } : {}),
            }}
            onClick={() => setShowSettings(v => !v)}
            aria-pressed={showSettings}
          ><GearIcon />Settings</button>
        </div>
      </div>

      {/* ---------- tabs ---------- */}
      <div style={ui.tabRow}>
        <button style={ui.tab(view === 'today')} onClick={() => setView('today')}>Today</button>
        <button style={ui.tab(view === 'manage')} onClick={() => setView('manage')}>Manage</button>
        <button style={ui.tab(view === 'records')} onClick={() => setView('records')}>Records</button>
        <button style={ui.tab(view === 'exams')} onClick={() => setView('exams')}>Exams</button>
      </div>

      {/* ================= TODAY ================= */}
      {view === 'today' && (() => {
        const isToday = date === todayLocal();
        const closed = isClosed(date);
        const hasActivity = allForClass.some(s0 => sess.some(se => logs[`${s0.id}:${se}`])) || visitors.length > 0;
        // A day the class does not meet, or a holiday: say so, instead of a
        // list of red A's. If anyone did check in that day, show the list.
        const noClassView = !loading && !showAnyway && !hasActivity && (closed || !meetsOn(date));
        const status = statusFor(date);
        const prevDay = lastClassDayBefore(date);
        const inView = (s0: Student) => !secFilter || s0.section === secFilter;
        const tally: Record<Mark, number> = { P: 0, L: 0, A: 0 };
        allForClass.filter(inView).forEach(s0 => { const m = dayMarkOf(s0.id); if (m !== 'NA') tally[m]++; });
        const visitorSection = (v: any): number => { const m = /Section\s*(\d)/.exec(v.visitor_level || ''); return m ? Number(m[1]) : 0; };
        const shownVisitors = visitors.filter(v => !secFilter || !visitorSection(v) || visitorSection(v) === secFilter);
        const tiles: [string, number, string][] = [
          ['On time', tally.P, C.green], ['Late', tally.L, C.amber], ['Absent', tally.A, C.red],
          ...(shownVisitors.length ? [['Visiting', shownVisitors.length, C.ink] as [string, number, string]] : []),
        ];
        return (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button style={ui.navBtn} onClick={() => setDate(shiftDay(date, -1))} aria-label="Previous day" title="Previous day"><Chevron dir="left" /></button>
              <input type="date" style={{ ...ui.input, height: 38 }} value={date} onChange={e => e.target.value && setDate(e.target.value)} aria-label="Date" />
              <button style={ui.navBtn} onClick={() => setDate(shiftDay(date, 1))} aria-label="Next day" title="Next day"><Chevron dir="right" /></button>
              {!isToday && <button style={{ ...ui.secondary, height: 38 }} onClick={() => setDate(todayLocal())}>Back to today</button>}
              {status && <span style={{ ...ui.status(status.tone), marginLeft: 4 }}><span style={ui.dot(status.tone)} />{status.text}</span>}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {cls.classType === 'weekend' && (
                <button
                  style={{ ...ui.secondary, height: 38 }}
                  onClick={fillWeekendDay}
                  title="Writes the normal weekend day for everyone who checked in this morning: out at 12:00, back at 1:00, out at 4:30. Only fills what is blank — press it as often as you like. Correct anyone who left early on their own row."
                >
                  Fill the day · out {hm24To12(schedule.weekend.morning.sessionEnd)} → back {hm24To12(schedule.weekend.afternoon.sessionStart)} → out {hm24To12(schedule.weekend.afternoon.sessionEnd)}
                </button>
              )}
              <button
                style={isClosed(date)
                  ? { ...ui.secondary, height: 38, background: C.amberSoft, color: C.amber, borderColor: C.amber }
                  : { ...ui.secondary, height: 38 }}
                onClick={toggleNoClass}
                title="Holiday or cancelled class — this day counts for nobody"
              >{isClosed(date) ? 'No class ✓' : 'No class'}</button>
              {cls.classType === 'weekday' && (
                <button style={{ ...ui.secondary, height: 38 }} onClick={checkEveryoneOut}
                  title="Writes the class-end time on everyone still checked in.">
                  All out at {hm24To12(schedule.weekday.sessionEnd)}
                </button>
              )}
              <button style={{ ...ui.primary, height: 38 }} onClick={printSheet}>Export sheet</button>
            </div>
          </div>

          {noClassView ? (
            <div style={{ ...ui.card, padding: '44px 24px', textAlign: 'center' }}>
              <div style={{ width: 64, height: 64, margin: '0 auto', borderRadius: '50%', background: C.lineSoft, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><CalendarIcon /></div>
              <h3 style={{ margin: '16px 0 6px', fontSize: '1.25rem', fontWeight: 600 }}>
                {closed ? (closureFor(date)?.label || 'No class') : isToday ? 'No class today' : `No class on ${DAY_NAMES[weekdayOf(date)]}`}
              </h3>
              <p style={{ margin: '0 auto', maxWidth: 540, fontSize: '0.95rem', lineHeight: 1.6, color: C.sub }}>
                {closed
                  ? <>This day is excluded from everyone's attendance{closureFor(date) && closureFor(date)!.from !== closureFor(date)!.to ? <>, as part of {prettyDay(closureFor(date)!.from)} to {prettyDay(closureFor(date)!.to)}</> : null}. Nobody is marked absent.</>
                  : <>The {cls.classType === 'weekday' ? 'Morning' : 'Weekend'} class meets {daysText(meetDaysNow)}. {DAY_NAMES[weekdayOf(date)]} is not a class day, so nobody is marked absent.</>}
              </p>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 20 }}>
                {prevDay && (
                  <button style={{ ...ui.secondary, color: C.indigo, display: 'inline-flex', alignItems: 'center', gap: 8 }} onClick={() => setDate(prevDay)}>
                    <Chevron dir="left" />Go to the last class day: {prettyDay(prevDay)}
                  </button>
                )}
                <button className="ap-q" style={{ ...ui.qBtn, marginLeft: 0, height: 40, padding: '0 12px', color: C.sub }} onClick={() => setShowAnyway(true)}>Show the class list anyway</button>
              </div>
            </div>
          ) : (<>
          {isClosed(date) && (
            <div style={{ background: C.amberSoft, border: `1px solid #FDE68A`, color: C.amber, borderRadius: 12, padding: '10px 14px', marginBottom: 12, fontSize: '0.9rem' }}>
              <strong>{closureFor(date)?.label || 'No class'}</strong> — this day is excluded from everyone's attendance.
              {closureFor(date) && closureFor(date)!.from !== closureFor(date)!.to && (
                <> Part of {closureFor(date)!.from} → {closureFor(date)!.to}; remove it in Settings.</>
              )}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))`, gap: 12, marginBottom: 14 }}>
            {tiles.map(([label, n, color]) => (
              <div key={label} style={ui.tile}>
                <div style={{ fontSize: '0.85rem', fontWeight: 600, color: C.sub }}>{label}</div>
                <div style={{ fontSize: '1.75rem', fontWeight: 700, color, fontVariantNumeric: 'tabular-nums', lineHeight: 1.25 }}>{loading ? '–' : n}</div>
              </div>
            ))}
          </div>

          {sectionFilter}
          {query.trim() && (
            <p style={{ margin: '0 0 10px', fontSize: '0.9rem', color: C.sub }}>
              {students.length} of {allForClass.length} students match “{query.trim()}”.
            </p>
          )}

          {loading ? (
            <div style={{ ...ui.card, padding: 20, color: C.faint }}>Loading…</div>
          ) : students.length === 0 && visitors.length === 0 ? (
            <div style={{ ...ui.card, padding: '26px 20px', color: C.faint }}>
              {query.trim()
                ? <>No student matches “{query.trim()}”.</>
                : <>No students in this class yet. Open <strong style={{ color: C.sub }}>Manage</strong> to add them.</>}
            </div>
          ) : (<>
            {sectionsShown.map(n => {
              const list = students.filter(s0 => !n || s0.section === n);
              if (!list.length) return null;
              const here = list.filter(s0 => sess.some(se => logs[`${s0.id}:${se}`]?.check_in)).length;
              const absent = list.filter(s0 => dayMarkOf(s0.id) === 'A').length;
              return (
                <div key={n} style={{ ...ui.card, overflowX: 'auto' }}>
                  <div style={ui.cardHead}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
                      <h3 style={ui.cardTitle}>{n ? `Section ${n}` : 'Students'}</h3>
                      <span style={ui.cardSub}>{list.length} student{list.length === 1 ? '' : 's'} · {here} here · {absent} absent</span>
                    </div>
                  </div>
                  {cls.classType === 'weekday' ? (
                    <div style={{ ...ui.colHead, gridTemplateColumns: cols, gap: 10 }}>
                      <span>Student</span><span>Mark</span><span>In</span><span>Out</span><span />
                    </div>
                  ) : (
                    <div style={{ ...ui.colHead, display: 'flex' }}>Student · morning and afternoon</div>
                  )}
                  {list.map((stu, i) => (
                    cls.classType === 'weekday' ? (
                      <div key={stu.id} style={{ ...ui.tr, gridTemplateColumns: cols, gap: 10, ...(i === list.length - 1 ? { borderBottom: 'none' } : {}) }}>
                        <span style={{ fontWeight: 600 }}>{stu.name}</span>
                        {sess.map(se => <Session key={se} stu={stu} se={se} ctx={sessionCtx} />)}
                      </div>
                    ) : (
                // Weekend: two sessions, stacked so the row never runs off screen.
                <div key={stu.id} style={{ padding: '10px 14px', borderBottom: `1px solid ${C.lineSoft}` }}>
                  <div style={{ fontWeight: 600, marginBottom: 8 }}>{stu.name}</div>
                  {sess.map(se => (
                    <div key={se} style={{ display: 'grid', gridTemplateColumns: '54px 56px 118px 118px 88px', gap: 10, alignItems: 'center', padding: '4px 0' }}>
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: C.faint, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                        {se === 'morning' ? 'AM' : 'PM'}
                      </span>
                      <Session stu={stu} se={se} ctx={sessionCtx} />
                    </div>
                  ))}
                </div>
                    )
                  ))}
                </div>
              );
            })}

            {shownVisitors.length > 0 && (
              <div style={{ ...ui.card, borderColor: '#FDE68A', overflowX: 'auto' }}>
                <div style={{ ...ui.cardHead, background: '#FFFBEB', borderBottomColor: '#FDE68A' }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
                    <h3 style={{ ...ui.cardTitle, color: '#92400E' }}>Visiting today</h3>
                    <span style={ui.cardSub}>{shownVisitors.length} visiting student{shownVisitors.length === 1 ? '' : 's'}</span>
                  </div>
                  <button style={ui.tDanger} onClick={() => setPendingClearVisitors(true)}>Remove all visitors</button>
                </div>
                {cls.classType === 'weekday' && (
                  <div style={{ ...ui.colHead, gridTemplateColumns: cols, gap: 10 }}>
                    <span>Student</span><span>Mark</span><span>In</span><span>Out</span><span />
                  </div>
                )}
                {shownVisitors.map(v => (
                  cls.classType === 'weekend' ? (
                    <div key={v.id} style={{ padding: '10px 14px', borderBottom: `1px solid ${C.lineSoft}`, background: '#FFFEF9' }}>
                      <div style={{ fontWeight: 600, marginBottom: 8, display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {v.name}
                        <span style={{ ...ui.sTag, background: '#FEF3C7', borderColor: '#FDE68A', color: '#92400E' }}>{v.visitor_level || 'visitor'}</span>
                        <button style={{ ...ui.tBtn, height: 24, padding: '0 8px', fontSize: '0.75rem', color: C.green, borderColor: C.green }}
                          onClick={() => { const m = /Section\s*(\d)/.exec(v.visitor_level || ''); setPromoteVisitor({ id: v.id, name: v.name, section: m ? m[1] : '1' }); }}
                        >Add to class</button>
                        <button style={{ ...ui.tBtn, height: 24, padding: '0 8px', fontSize: '0.75rem' }}
                          onClick={() => { const m = /^(.*?)\s*·\s*Section\s*(\d)/.exec(v.visitor_level || ''); setEditVisitor({ id: v.id, name: v.name, level: m ? m[1].trim() : 'Level 1', section: m ? m[2] : '1' }); }}
                        >Edit</button>
                        <button style={{ ...ui.tDanger, height: 24, padding: '0 8px', fontSize: '0.75rem' }}
                          onClick={() => setPendingRemoveVisitor({ id: v.id, name: v.name })}
                        >Remove</button>
                      </div>
                      {sess.map(se => {
                        const l = logs[`${v.id}:${se}`];
                        return (
                          <div key={se} style={{ display: 'grid', gridTemplateColumns: '54px 56px 118px 118px 88px', gap: 10, alignItems: 'center', padding: '4px 0' }}>
                            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: C.faint, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                              {se === 'morning' ? 'AM' : 'PM'}
                            </span>
                            {l
                              ? <Session stu={{ id: v.id, name: v.name, section: 1 }} se={se} ctx={sessionCtx} />
                              : <>
                                  <span style={{ color: C.faint }}>—</span>
                                  <span style={{ gridColumn: 'span 2', color: C.faint, fontSize: '0.85rem' }}>not this session</span>
                                  <span />
                                </>}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                  <div key={v.id} style={{ ...ui.tr, gridTemplateColumns: cols, gap: 10, background: '#FFFEF9' }}>
                    <span style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      {v.name}
                      <span style={{ ...ui.sTag, background: '#FEF3C7', borderColor: '#FDE68A', color: '#92400E' }}>{v.visitor_level || 'visitor'}</span>
                      <button
                        style={{ ...ui.tBtn, height: 24, padding: '0 8px', fontSize: '0.75rem', color: C.green, borderColor: C.green }}
                        title="This student belongs to my class — move them onto the roster"
                        onClick={() => {
                          const m = /Section\s*(\d)/.exec(v.visitor_level || '');
                          setPromoteVisitor({ id: v.id, name: v.name, section: m ? m[1] : '1' });
                        }}
                      >Add to class</button>
                      <button
                        style={{ ...ui.tBtn, height: 24, padding: '0 8px', fontSize: '0.75rem' }}
                        onClick={() => {
                          const m = /^(.*?)\s*·\s*Section\s*(\d)/.exec(v.visitor_level || '');
                          setEditVisitor({
                            id: v.id,
                            name: v.name,
                            level: m ? m[1].trim() : 'Level 1',
                            section: m ? m[2] : '1',
                          });
                        }}
                      >Edit</button>
                      <button
                        style={{ ...ui.tDanger, height: 24, padding: '0 8px', fontSize: '0.75rem' }}
                        onClick={() => setPendingRemoveVisitor({ id: v.id, name: v.name })}
                      >Remove</button>
                    </span>
                    {sess.map(se => {
                      const l = logs[`${v.id}:${se}`];
                      if (!l) {
                        return (
                          <React.Fragment key={se}>
                            <span style={{ color: C.faint }}>—</span>
                            <span style={{ gridColumn: 'span 2', color: C.faint, fontSize: '0.85rem' }}>not this session</span>
                            <span />
                          </React.Fragment>
                        );
                      }
                      return <Session key={se} stu={{ id: v.id, name: v.name, section: 1 }} se={se} ctx={sessionCtx} />;
                    })}
                  </div>
                  )
                ))}
              </div>
            )}
          </>)}
          </>)}
        </>
        );
      })()}

      {/* ================= MANAGE ================= */}
      {view === 'manage' && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <div style={{ ...ui.seg, height: 36 }}>
              <button aria-pressed={manageMode === 'active'} style={{ ...ui.segBtn(manageMode === 'active'), height: 28, display: 'inline-flex', alignItems: 'center', gap: 8 }} onClick={() => setManageMode('active')}>
                Active<CountPill n={allForClass.length} on={manageMode === 'active'} />
              </button>
              <button aria-pressed={manageMode === 'archived'} style={{ ...ui.segBtn(manageMode === 'archived'), height: 28, display: 'inline-flex', alignItems: 'center', gap: 8 }} onClick={() => setManageMode('archived')}>
                Archived<CountPill n={archivedCount} on={manageMode === 'archived'} />
              </button>
            </div>
            {manageMode === 'active' && allForClass.length > 0 && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button style={{ ...ui.secondary, height: 36 }} onClick={() => setShowCodes(v => !v)}
                  title="Codes are hidden so they are not seen if this screen is shown to the class">
                  {showCodes ? 'Hide codes' : 'Show codes'}
                </button>
                <button style={{ ...ui.secondary, height: 36 }} onClick={() => printSlipsFor(allForClass)} disabled={codeBusy}
                  title="Print a code slip for every student in this class. Students without a code get one first.">
                  Print all code slips
                </button>
                <button style={{ ...ui.secondary, height: 36 }} onClick={() => setPendingArchiveAll(true)}
                  title="End of term: move the whole class to Archived. Their attendance is kept.">
                  Archive whole class
                </button>
              </div>
            )}
          </div>
          {archiveMsg && <div style={{ margin: '0 0 10px', fontSize: '0.88rem', color: C.red }}>{archiveMsg}</div>}
          {codeMsg && <div style={{ margin: '0 0 10px', fontSize: '0.88rem', color: C.red }}>{codeMsg}</div>}
          {codeNote && <div style={{ margin: '0 0 10px', fontSize: '0.88rem', color: C.green }}>{codeNote}</div>}
          {manageMode === 'active' && (() => {
            const lockedNames = allForClass.filter(st => locked[st.id]).map(st => st.name);
            if (!lockedNames.length) return null;
            return (
              <div style={{ background: C.amberSoft, border: '1px solid #FDE68A', color: C.amber, borderRadius: 12, padding: '10px 14px', marginBottom: 12, fontSize: '0.9rem' }}>
                <strong>{lockedNames.length === 1 ? '1 student is' : `${lockedNames.length} students are`} locked</strong> after 5 wrong codes on the eligibility page: {lockedNames.join(', ')}.
                {' '}Press <strong>Unlock</strong> on the row to let them try again with the same code. The lock also ends by itself after an hour.
              </div>
            );
          })()}

          {manageMode === 'active' && (<>
          <div style={ui.addCard}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                style={{ ...ui.input, height: 36, flex: 1, minWidth: 200 }}
                placeholder="New student's name"
                value={newName}
                onChange={e => setNewName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') addStudent(); }}
              />
              {cls.hasSections && (
                <div style={{ ...ui.segSm, height: 36 }}>
                  {[1, 2].map(n => (
                    <button key={n} style={{ ...ui.segSmBtn(newSection === n), height: 34, padding: '0 14px', fontSize: '0.85rem' }}
                      onClick={() => setNewSection(n as 1 | 2)}>S{n}</button>
                  ))}
                </div>
              )}
              <button style={{ ...ui.primary, height: 36 }} onClick={addStudent}>Add student</button>
            </div>

            {!showBulk ? (
              <button
                style={{ background: 'none', border: 'none', padding: '10px 0 0', fontFamily: 'inherit', fontSize: '0.85rem', color: C.indigo, cursor: 'pointer', fontWeight: 600 }}
                onClick={() => setShowBulk(true)}
              >Adding a whole class? Paste a list of names</button>
            ) : (
              <div style={{ marginTop: 12 }}>
                <textarea
                  style={{ ...ui.input, height: 130, width: '100%', padding: '10px 12px', lineHeight: 1.6, resize: 'vertical' as const }}
                  placeholder={'One name per line:\nIris Ramirez\nYoussef Benali\nDaphne Bauer'}
                  value={bulkText}
                  onChange={e => setBulkText(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
                  <button style={{ ...ui.primary, height: 36 }} onClick={addBulk} disabled={bulkBusy}>
                    {bulkBusy ? 'Adding…' : `Add ${bulkText.split('\n').map(n => n.trim()).filter(Boolean).length || ''} students`.trim()}
                  </button>
                  <button style={{ ...ui.secondary, height: 36 }} onClick={() => { setShowBulk(false); setBulkText(''); }}>Cancel</button>
                  {cls.hasSections && <span style={{ fontSize: '0.85rem', color: C.sub }}>All added to Section {newSection}</span>}
                </div>
              </div>
            )}
          </div>

          {sectionFilter}

          {loading ? (
            <div style={{ ...ui.card, padding: 20, color: C.faint }}>Loading…</div>
          ) : students.length === 0 ? (
            <div style={{ ...ui.card, padding: '26px 20px', color: C.faint }}>
              {query.trim() ? `No student matches “${query.trim()}”.` : 'No students yet — add them above.'}
            </div>
          ) : sectionsShown.map(n => {
            const list = students.filter(s0 => !n || s0.section === n);
            const wholeSection = allForClass.filter(s0 => !n || s0.section === n);
            if (!list.length && query.trim()) return null;
            const label = n ? `Section ${n}` : 'Students';
            return (
              <div key={n} style={ui.card}>
                <div style={ui.cardHead}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
                    <h3 style={ui.cardTitle}>{label}</h3>
                    <span style={ui.cardSub}>
                      {query.trim() ? `${list.length} of ${wholeSection.length} students` : `${list.length} student${list.length === 1 ? '' : 's'}`}
                    </span>
                  </div>
                  {n > 0 && wholeSection.length > 0 && (
                    <button style={ui.tBtn} onClick={() => printSlipsFor(wholeSection)} disabled={codeBusy}
                      title={`Print a code slip for every student in ${label}. Students without a code get one first.`}>
                      Print slips for {label}
                    </button>
                  )}
                </div>
                <div style={{ ...ui.colHead, gridTemplateColumns: manageCols, gap: 10 }}>
                  <span>Student</span>
                  {cls.hasSections && <span>Section</span>}
                  <span>Enrolled from</span>
                  <span>Make-ups</span>
                  <span title="The student's private code for the exam eligibility page">Code</span>
                  <span />
                </div>
                {list.length === 0 ? (
                  <div style={{ padding: '18px', color: C.faint, fontSize: '0.9rem' }}>No students in {label} yet.</div>
                ) : list.map((stu, i) => {
                  const editing = editingId === stu.id;
                  const nMakeups = makeupsOf(stu.id).length;
                  return (
                <div key={stu.id} style={{ ...ui.tr, gridTemplateColumns: manageCols, gap: 10, background: editing ? C.bgSoft : '#fff', ...(i === list.length - 1 ? { borderBottom: 'none', borderRadius: '0 0 16px 16px' } : {}) }}>
                  {editing ? (
                    <input
                      style={{ ...ui.tInput, width: '100%', height: 32, fontSize: '0.92rem' }}
                      value={editName} autoFocus
                      onChange={e => setEditName(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') saveName(stu.id); if (e.key === 'Escape') setEditingId(null); }}
                    />
                  ) : (
                    <span style={{ fontWeight: 600 }}>{stu.name}</span>
                  )}

                  {cls.hasSections && (
                    <div style={{ ...ui.segSm, justifySelf: 'start' }} role="group" aria-label={`Section for ${stu.name}`}>
                      {[1, 2].map(k => (
                        <button key={k} aria-pressed={stu.section === k} style={ui.segSmBtn(stu.section === k)}
                          onClick={() => stu.section !== k && moveToSection(stu.id, k)}
                          title={stu.section === k ? `In Section ${k}` : `Move to Section ${k}`}>S{k}</button>
                      ))}
                    </div>
                  )}

                  <EnrolledCell value={stu.enrolledFrom} onSave={v => setEnrolledFrom(stu.id, v)} />

                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, justifySelf: 'start' }}>
                    {nMakeups > 0 && <span style={{ fontWeight: 700, color: C.ink, minWidth: 10 }}>{nMakeups}</span>}
                    <button className="ap-q" style={{ ...ui.qBtn, marginLeft: nMakeups ? 0 : -8 }}
                      onClick={() => { setMakeupFor({ id: stu.id, name: stu.name }); setMakeupDate(todayLocal()); setMakeupMsg(''); }}
                      title="Record a make-up class this student attended"
                    ><PlusIcon />Add</button>
                  </span>

                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    {codes[stu.id] ? (
                      <>
                        {locked[stu.id] ? (
                          <button style={{ ...ui.tBtn, padding: '0 8px', minWidth: 62, background: C.amberSoft, color: C.amber, borderColor: C.amber }}
                            onClick={() => unlockCode(stu)} disabled={codeBusy}
                            title="Locked after 5 wrong codes. Unlock lets the student try again with the same code.">Unlock</button>
                        ) : (
                          <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700, letterSpacing: '0.5px', minWidth: 62, color: showCodes ? C.ink : C.faint }}>
                            {showCodes ? fmtCode(codes[stu.id]) : '••• •••'}
                          </span>
                        )}
                        <button style={{ ...ui.tBtn, padding: '0 8px' }} onClick={() => setPendingNewCode(stu)}
                          title="Make a new code. The old one stops working straight away.">New</button>
                        <button style={{ ...ui.tBtn, padding: '0 8px' }} onClick={() => printSlipsFor([stu])}
                          title="Print this student's code slip">Slip</button>
                      </>
                    ) : (
                      <button style={ui.tBtn} onClick={() => saveCodes([stu.id])} disabled={codeBusy}
                        title="Give this student a private code">Make code</button>
                    )}
                  </span>

                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    {editing ? (
                      <>
                        <button style={{ ...ui.tBtn, color: C.indigo, borderColor: C.indigo }} onClick={() => saveName(stu.id)}>Save</button>
                        <button style={ui.tBtn} onClick={() => setEditingId(null)}>Cancel</button>
                      </>
                    ) : (
                      <div data-more-menu style={{ position: 'relative' }}>
                        <button
                          aria-haspopup="menu" aria-expanded={menuFor === stu.id}
                          style={{ ...ui.tBtn, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0 10px',
                            ...(menuFor === stu.id ? { background: C.indigoSoft, color: '#4338CA', borderColor: '#C7D2FE' } : {}) }}
                          onClick={() => setMenuFor(menuFor === stu.id ? null : stu.id)}
                        ><DotsIcon />More</button>
                        {menuFor === stu.id && (
                          <div role="menu" style={ui.menu}>
                            <button role="menuitem" className="ap-item" style={ui.menuItem}
                              onClick={() => { setMenuFor(null); setEditingId(stu.id); setEditName(stu.name); }}>Rename</button>
                            <button role="menuitem" className="ap-item" style={ui.menuItem}
                              onClick={() => { setMenuFor(null); setPendingArchive(stu); }}
                              title="Move to Archived. Their attendance is kept and they can be restored.">Archive</button>
                            <div style={{ height: 1, margin: '4px 6px', background: C.lineSoft }} />
                            <button role="menuitem" className="ap-del" style={{ ...ui.menuItem, color: C.red }}
                              onClick={() => { setMenuFor(null); setPendingDelete(stu); }}>Delete</button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                  );
                })}
              </div>
            );
          })}
          </>)}

          {manageMode === 'archived' && (
            <>
              <p style={{ margin: '0 0 10px', fontSize: '0.9rem', color: C.sub }}>
                Archived students are not on the class list or the check-in page. Their attendance is kept.
              </p>
              <div style={ui.table}>
                {loading ? (
                  <div style={{ padding: 20, color: C.faint }}>Loading…</div>
                ) : archivedForClass.length === 0 ? (
                  <div style={{ padding: '26px 20px', color: C.faint }}>
                    {query.trim() ? `No archived student matches “${query.trim()}”.` : 'No archived students in this class.'}
                  </div>
                ) : (
                  <>
                    <div style={{ ...ui.thead, gridTemplateColumns: archCols, gap: 10 }}>
                      <span>Student</span>
                      {cls.hasSections && <span>Section</span>}
                      <span>Archived</span>
                      <span style={{ textAlign: 'right' }}>Actions</span>
                    </div>
                    {archivedForClass.map(stu => (
                      <div key={stu.id} style={{ ...ui.tr, gridTemplateColumns: archCols, gap: 10 }}>
                        <span style={{ fontWeight: 600 }}>{stu.name}</span>
                        {cls.hasSections && <span><span style={ui.sTag}>S{stu.section}</span></span>}
                        <span style={ui.mono}>{stu.archivedAt ? prettyDay(nyDate(stu.archivedAt)) : '—'}</span>
                        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                          <button style={ui.tBtn} onClick={() => openArchived(stu)}>View attendance</button>
                          <button style={ui.tBtn} onClick={async () => downloadStudentCsv(stu, await studentLogs(stu.id))}>CSV</button>
                          <button style={{ ...ui.tBtn, color: C.green, borderColor: C.green }} onClick={() => restoreStudent(stu.id)}>Restore</button>
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </>
          )}
        </>
      )}

      {/* ================= RECORDS ================= */}
      {view === 'records' && (
        <>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
            <div style={{ ...ui.seg, height: 36 }}>
              <button style={{ ...ui.segBtn(false), height: 28 }} onClick={() => setPreset('week')}>This week</button>
              <button style={{ ...ui.segBtn(false), height: 28 }} onClick={() => setPreset('month')}>This month</button>
              <button style={{ ...ui.segBtn(false), height: 28 }} onClick={() => setPreset('all')}>Whole term</button>
            </div>
            <input type="date" style={{ ...ui.input, height: 36 }} value={rStart} onChange={e => setRStart(e.target.value)} />
            <span style={{ color: C.faint }}>to</span>
            <input type="date" style={{ ...ui.input, height: 36 }} value={rEnd} onChange={e => setREnd(e.target.value)} />
            <div style={{ flex: 1 }} />
            <button style={{ ...ui.secondary, height: 36 }} onClick={downloadRecordsCsv}>Download CSV</button>
          </div>

          <p style={{ margin: '0 0 10px', fontSize: '0.9rem', color: C.sub }}>
            Every slot is scored on its own: P is full credit, L is half, A is none. A weekend day has two
            slots, morning and afternoon, so a student who comes all morning and skips the afternoon has 100%
            and 0% — half the day. Days counts days; P, L and A count slots. A make-up recovers one missed
            slot. Click a student for their day-by-day record.
          </p>

          <div style={ui.table}>
            {(() => {
              if (rLoading || loading) return <div style={{ padding: 20, color: C.faint }}>Loading…</div>;
              const { rows, heldDays } = buildRecords();
              if (heldDays.length === 0) return <div style={{ padding: '26px 20px', color: C.faint }}>No class days with check-ins in this range yet.</div>;
              const recCols = 'minmax(0,1fr) 80px 52px 52px 52px 74px 130px';
              return (
                <>
                  <div style={{ ...ui.thead, gridTemplateColumns: recCols, gap: 10 }}>
                    <span>Student</span><span>Days</span>
                    <span title={sess.length > 1 ? 'Counted per slot — a weekend day has two' : undefined}>P</span>
                    <span title={sess.length > 1 ? 'Counted per slot — a weekend day has two' : undefined}>L</span>
                    <span title={sess.length > 1 ? 'Counted per slot — a weekend day has two' : undefined}>A</span>
                    <span>Make-up</span><span>Rate</span>
                  </div>
                  {rows.map(r => (
                    <React.Fragment key={r.stu.id}>
                      <div
                        style={{ ...ui.tr, gridTemplateColumns: recCols, gap: 10, cursor: 'pointer', background: expanded === r.stu.id ? C.bgSoft : '#fff' }}
                        onClick={() => setExpanded(expanded === r.stu.id ? null : r.stu.id)}
                      >
                        <span style={{ fontWeight: 600 }}>
                          {r.stu.name}
                          {cls.hasSections && <span style={{ ...ui.sTag, marginLeft: 8 }}>S{r.stu.section}</span>}
                        </span>
                        <span style={ui.mono} title={sess.length > 1 ? `${r.days} days · ${r.total} slots` : undefined}>{r.days}</span>
                        <span style={{ color: C.green, fontWeight: 700 }}>{r.P}</span>
                        <span style={{ color: C.amber, fontWeight: 700 }}>{r.L}</span>
                        <span style={{ color: C.red, fontWeight: 700 }}>{r.A}</span>
                        <span style={{ color: r.makeups ? C.indigo : C.faint, fontWeight: r.makeups ? 700 : 400 }}
                          title={r.makeups && r.recovered < r.makeups
                            ? `${r.makeups} attended, ${r.recovered} counted — no absence left to recover`
                            : undefined}>
                          {r.makeups || '—'}
                          {r.makeups > r.recovered && <span style={{ color: C.faint, fontWeight: 400 }}> ({r.recovered})</span>}
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontWeight: 700, minWidth: 42 }}>{r.rate}%</span>
                          <span style={{ width: 52, height: 6, background: C.lineSoft, borderRadius: 9999, overflow: 'hidden' }}>
                            <span style={{ display: 'block', height: '100%', width: `${r.rate}%`, background: r.rate >= 80 ? C.green : r.rate >= 60 ? '#D97706' : C.red, borderRadius: 9999 }} />
                          </span>
                        </span>
                      </div>
                      {expanded === r.stu.id && (
                        <div style={{ background: C.bgSoft, borderBottom: `1px solid ${C.lineSoft}`, padding: '10px 18px 14px' }}>
                          {r.daily.map((d, di) => (
                            <div key={`${d.day}-${di}`} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '6px 0', fontSize: '0.88rem' }}>
                              <span style={{ ...ui.mono, minWidth: 150 }}>{new Date(`${d.day}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</span>
                              {d.marks.map((m, i) => <span key={i} style={ui.chip(m)}>{m}</span>)}
                              {d.in1 && (
                                <span style={ui.mono}>
                                  in {d.in1}
                                  {d.out1 && <>{' · out '}{d.out1}</>}
                                </span>
                              )}
                              {d.makeup && (
                                <span style={{ background: C.indigoSoft, color: C.indigo, borderRadius: 6, padding: '2px 8px', fontSize: '0.75rem', fontWeight: 700 }}>
                                  MAKE-UP
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </React.Fragment>
                  ))}
                </>
              );
            })()}
          </div>
        </>
      )}

      {/* ================= EXAMS ================= */}
      {view === 'exams' && (
        <>
          {cls.classType !== 'weekday' ? (
            <div style={{ ...ui.table, padding: '26px 20px', color: C.faint }}>
              Exam eligibility is set up for the Morning class for now.
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
                {classExams.length > 0 && (
                  <div style={{ ...ui.seg, height: 36, flexWrap: 'wrap' }}>
                    {classExams.map(e => (
                      <button key={e.id} style={{ ...ui.segBtn(selExam?.id === e.id), height: 28 }}
                        onClick={() => { setSelExamId(e.id); setExamMsg(''); }}>{e.name}</button>
                    ))}
                  </div>
                )}
                <div style={{ flex: 1 }} />
                {selExam && <button style={{ ...ui.secondary, height: 36 }} onClick={downloadExamCsv}>Download CSV</button>}
                {selExam && <button style={{ ...ui.secondary, height: 36 }} onClick={printExamSheet}>Export sheet</button>}
                {!showAddExam && <button style={{ ...ui.primary, height: 36 }} onClick={openAddExam}>+ Add exam</button>}
              </div>

              {showAddExam && (
                <div style={ui.addCard}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                    <div style={{ flex: '1 1 180px' }}>
                      <label style={LABEL}>Exam name</label>
                      <input style={{ ...ui.input, width: '100%' }} placeholder="e.g. Midterm" value={newExam.name}
                        onChange={e => setNewExam({ ...newExam, name: e.target.value })} />
                    </div>
                    <div>
                      <label style={LABEL}>First day that counts</label>
                      <input type="date" style={ui.input} value={newExam.from} onChange={e => setNewExam({ ...newExam, from: e.target.value })} />
                    </div>
                    <div>
                      <label style={LABEL}>Last day that counts</label>
                      <input type="date" style={ui.input} value={newExam.to} onChange={e => setNewExam({ ...newExam, to: e.target.value })} />
                    </div>
                    <div>
                      <label style={LABEL}>Minimum days</label>
                      <input type="number" min={0.5} step={0.5} style={{ ...ui.input, width: 110 }} value={newExam.minDays}
                        onChange={e => setNewExam({ ...newExam, minDays: e.target.value })} />
                    </div>
                    <button style={ui.primary} onClick={addExam}>Add</button>
                    <button style={ui.secondary} onClick={() => { setShowAddExam(false); setExamMsg(''); }}>Cancel</button>
                  </div>
                  {examMsg && <div style={{ marginTop: 8, fontSize: '0.85rem', color: C.red }}>{examMsg}</div>}
                </div>
              )}

              {!selExam ? (
                !showAddExam && (
                  <div style={{ ...ui.table, padding: '26px 20px', color: C.faint }}>
                    No exams yet. Add one with the days that count toward it and the minimum a student needs.
                  </div>
                )
              ) : (() => {
                const { rows, heldDays, daysLeft, ended, skipped } = buildEligibility(selExam);
                const okCount = rows.filter(r => r.eligible).length;
                const cols = 'minmax(0,1fr) 64px 48px 48px 48px 74px 84px 170px';
                return (
                  <>
                    {examEdit && (
                      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 10 }}>
                        <div style={{ flex: '1 1 160px' }}>
                          <label style={LABEL}>Exam name</label>
                          <input style={{ ...ui.input, width: '100%', height: 36 }} value={examEdit.name}
                            onChange={e => setExamEdit({ ...examEdit, name: e.target.value })} />
                        </div>
                        <div>
                          <label style={LABEL}>First day</label>
                          <input type="date" style={{ ...ui.input, height: 36 }} value={examEdit.from}
                            onChange={e => setExamEdit({ ...examEdit, from: e.target.value })} />
                        </div>
                        <div>
                          <label style={LABEL}>Last day</label>
                          <input type="date" style={{ ...ui.input, height: 36 }} value={examEdit.to}
                            onChange={e => setExamEdit({ ...examEdit, to: e.target.value })} />
                        </div>
                        <div>
                          <label style={LABEL}>Minimum</label>
                          <input type="number" min={0.5} step={0.5} style={{ ...ui.input, height: 36, width: 96 }} value={examEdit.minDays}
                            onChange={e => setExamEdit({ ...examEdit, minDays: e.target.value })} />
                        </div>
                        {examEditDirty && <button style={{ ...ui.primary, height: 36 }} onClick={saveExamEdit}>Save</button>}
                        {examEditDirty && selExam && (
                          <button style={{ ...ui.secondary, height: 36 }}
                            onClick={() => { setExamEdit({ name: selExam.name, from: selExam.from, to: selExam.to, minDays: String(selExam.minDays) }); setExamMsg(''); }}>Undo</button>
                        )}
                        {!pendingDeleteExam ? (
                          <button style={{ ...ui.tDanger, height: 36, borderRadius: 12 }} onClick={() => setPendingDeleteExam(true)}>Delete</button>
                        ) : (
                          <>
                            <button style={{ ...ui.tDanger, height: 36, borderRadius: 12, background: C.red, color: '#fff', border: 'none' }} onClick={deleteExam}>Delete exam</button>
                            <button style={{ ...ui.secondary, height: 36 }} onClick={() => setPendingDeleteExam(false)}>Keep</button>
                          </>
                        )}
                      </div>
                    )}
                    {!showAddExam && examMsg && (
                      <div style={{ margin: '0 0 8px', fontSize: '0.85rem', color: examMsg === 'Saved.' ? C.green : C.red }}>{examMsg}</div>
                    )}

                    <p style={{ margin: '0 0 10px', fontSize: '0.9rem', color: C.sub }}>
                      <b style={{ color: C.ink }}>{okCount} of {rows.length}</b> eligible · minimum {fmtDays(selExam.minDays)} days ·
                      counting {prettyDay(selExam.from)} to {prettyDay(selExam.to)} · {heldDays.length} class day{heldDays.length === 1 ? '' : 's'} held
                      {daysLeft.length > 0 && <> so far, {daysLeft.length} left</>}
                      {skipped.length > 0 && <> · {skippedCount(skipped)} no-class day{skippedCount(skipped) === 1 ? '' : 's'} not counted: {skippedText(skipped)}</>}.
                      {' '}P counts a full day, L half a day, and every make-up in the window a full day. Days marked
                      N/A and days before a student's enrolled-from date are left out.
                    </p>

                    <div style={ui.table}>
                      {(eLoading || loading) ? (
                        <div style={{ padding: 20, color: C.faint }}>Loading…</div>
                      ) : rows.length === 0 ? (
                        <div style={{ padding: '26px 20px', color: C.faint }}>No students to show.</div>
                      ) : (
                        <>
                          <div style={{ ...ui.thead, gridTemplateColumns: cols, gap: 10 }}>
                            <span>Student</span><span>Days</span><span>P</span><span>L</span><span>A</span>
                            <span>Make-up</span><span>Credited</span><span>Status</span>
                          </div>
                          {rows.map(r => (
                            <div key={r.stu.id} style={{ ...ui.tr, gridTemplateColumns: cols, gap: 10 }}>
                              <span style={{ fontWeight: 600 }}>
                                {r.stu.name}
                                {cls.hasSections && <span style={{ ...ui.sTag, marginLeft: 8 }}>S{r.stu.section}</span>}
                              </span>
                              <span style={ui.mono}>{r.held}</span>
                              <span style={{ color: C.green, fontWeight: 700 }}>{r.P}</span>
                              <span style={{ color: C.amber, fontWeight: 700 }}>{r.L}</span>
                              <span style={{ color: C.red, fontWeight: 700 }}>{r.A}</span>
                              <span style={{ color: r.makeups ? C.indigo : C.faint, fontWeight: r.makeups ? 700 : 400 }}>{r.makeups || '—'}</span>
                              <span style={{ fontWeight: 700 }}>{fmtDays(r.credited)}<span style={{ color: C.faint, fontWeight: 400 }}> / {fmtDays(selExam.minDays)}</span></span>
                              <span>
                                <span style={{
                                  display: 'inline-block', borderRadius: 8, padding: '4px 10px', fontSize: '0.8rem', fontWeight: 700,
                                  background: r.eligible ? C.greenSoft : ended ? C.redSoft : C.amberSoft,
                                  color: r.eligible ? C.green : ended ? C.red : C.amber,
                                }}>
                                  {r.eligible ? 'Eligible' : ended ? `Not eligible · short ${fmtDays(r.short)}` : `Needs ${fmtDays(r.short)} more`}
                                </span>
                              </span>
                            </div>
                          ))}
                        </>
                      )}
                    </div>
                  </>
                );
              })()}
            </>
          )}
        </>
      )}

      {/* ---------- dialogs ---------- */}
      {editVisitor && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}
          onClick={() => setEditVisitor(null)}>
          <div style={{ background: '#fff', borderRadius: 20, padding: '28px 30px', width: 'min(440px, 92vw)', boxShadow: '0 24px 60px -12px rgba(0,0,0,0.3)', fontFamily: 'inherit' }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 16px', fontSize: '1.25rem', fontWeight: 600 }}>Edit visiting student</h3>

            <label style={{ display: 'block', fontSize: '0.8rem', color: C.faint, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 6 }}>Name</label>
            <input
              style={{ ...ui.input, width: '100%', marginBottom: 14 }}
              value={editVisitor.name}
              onChange={e => setEditVisitor({ ...editVisitor, name: e.target.value.toUpperCase() })}
            />

            <label style={{ display: 'block', fontSize: '0.8rem', color: C.faint, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 6 }}>Their level</label>
            <select
              style={{ ...ui.input, width: '100%', marginBottom: 14, cursor: 'pointer' }}
              value={editVisitor.level}
              onChange={e => setEditVisitor({ ...editVisitor, level: e.target.value })}
            >
              {LEVEL_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
            </select>

            <label style={{ display: 'block', fontSize: '0.8rem', color: C.faint, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 6 }}>Their section</label>
            <div style={{ display: 'flex', gap: 8, marginBottom: 22 }}>
              {['1', '2'].map(n => (
                <button key={n}
                  style={{
                    flex: 1, fontFamily: 'inherit', cursor: 'pointer', borderRadius: 12, padding: '11px',
                    fontWeight: 600, fontSize: '0.95rem',
                    background: editVisitor.section === n ? C.indigo : '#fff',
                    color: editVisitor.section === n ? '#fff' : C.sub,
                    border: editVisitor.section === n ? 'none' : `1px solid ${C.line}`,
                  }}
                  onClick={() => setEditVisitor({ ...editVisitor, section: n })}
                >Section {n}</button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button style={ui.secondary} onClick={() => setEditVisitor(null)}>Cancel</button>
              <button style={ui.primary} onClick={saveVisitor} disabled={!editVisitor.name.trim()}>Save changes</button>
            </div>
          </div>
        </div>
      )}

      {makeupFor && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}
          onClick={() => { setMakeupFor(null); setMakeupMsg(''); }}>
          <div style={{ background: '#fff', borderRadius: 20, padding: '28px 30px', width: 'min(460px, 92vw)', boxShadow: '0 24px 60px -12px rgba(0,0,0,0.3)', fontFamily: 'inherit' }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 6px', fontSize: '1.25rem', fontWeight: 600 }}>Make-up classes — {makeupFor.name}</h3>
            <p style={{ margin: '0 0 18px', color: C.sub, lineHeight: 1.6, fontSize: '0.92rem' }}>
              {cls.classType === 'weekday'
                ? 'Each make-up counts as one full present day.'
                : 'Each make-up counts as half a weekend day — two make-ups make a full day.'}
              {' '}The absence it makes up for stays on the record.
            </p>

            <label style={{ display: 'block', fontSize: '0.8rem', color: C.faint, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 6 }}>Date attended</label>
            <div style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
              <input type="date" style={{ ...ui.input, flex: 1 }} value={makeupDate} onChange={e => setMakeupDate(e.target.value)} />
              <button style={ui.primary} onClick={addMakeup} disabled={!makeupDate}>Add</button>
            </div>
            {makeupMsg && (
              <p style={{ margin: '-8px 0 16px', color: C.amber, fontSize: '0.88rem' }}>{makeupMsg}</p>
            )}

            {makeupsOf(makeupFor.id).length > 0 && (
              <>
                <div style={{ fontSize: '0.8rem', color: C.faint, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 8 }}>
                  Recorded ({makeupsOf(makeupFor.id).length})
                </div>
                <div style={{ border: `1px solid ${C.lineSoft}`, borderRadius: 12, overflow: 'hidden', marginBottom: 18 }}>
                  {makeupsOf(makeupFor.id).map((m, i, arr) => (
                    <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '9px 14px', borderBottom: i < arr.length - 1 ? `1px solid ${C.lineSoft}` : 'none' }}>
                      <span style={{ fontSize: '0.92rem' }}>
                        {new Date(`${m.log_date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
                      </span>
                      <button style={ui.tDanger} onClick={() => removeMakeup(m.id)}>Remove</button>
                    </div>
                  ))}
                </div>
              </>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button style={ui.secondary} onClick={() => { setMakeupFor(null); setMakeupMsg(''); }}>Done</button>
            </div>
          </div>
        </div>
      )}

      {promoteVisitor && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}
          onClick={() => setPromoteVisitor(null)}>
          <div style={{ background: '#fff', borderRadius: 20, padding: '28px 30px', width: 'min(440px, 92vw)', boxShadow: '0 24px 60px -12px rgba(0,0,0,0.3)', fontFamily: 'inherit' }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 8px', fontSize: '1.25rem', fontWeight: 600 }}>Add to {cls.title}</h3>
            <p style={{ margin: '0 0 18px', color: C.sub, lineHeight: 1.6, fontSize: '0.92rem' }}>
              They stop being a visitor and join your roster for the rest of the term.
              Today's check-in stays with them.
            </p>

            <label style={{ display: 'block', fontSize: '0.8rem', color: C.faint, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 6 }}>Name</label>
            <input
              style={{ ...ui.input, width: '100%', marginBottom: cls.hasSections ? 14 : 22 }}
              value={promoteVisitor.name}
              onChange={e => setPromoteVisitor({ ...promoteVisitor, name: e.target.value.toUpperCase() })}
            />

            {cls.hasSections && (
              <>
                <label style={{ display: 'block', fontSize: '0.8rem', color: C.faint, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 6 }}>Section in my class</label>
                <div style={{ display: 'flex', gap: 8, marginBottom: 22 }}>
                  {['1', '2'].map(n => (
                    <button key={n}
                      style={{
                        flex: 1, fontFamily: 'inherit', cursor: 'pointer', borderRadius: 12, padding: '11px',
                        fontWeight: 600, fontSize: '0.95rem',
                        background: promoteVisitor.section === n ? C.indigo : '#fff',
                        color: promoteVisitor.section === n ? '#fff' : C.sub,
                        border: promoteVisitor.section === n ? 'none' : `1px solid ${C.line}`,
                      }}
                      onClick={() => setPromoteVisitor({ ...promoteVisitor, section: n })}
                    >Section {n}</button>
                  ))}
                </div>
              </>
            )}

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button style={ui.secondary} onClick={() => setPromoteVisitor(null)}>Cancel</button>
              <button style={{ ...ui.primary, background: C.green }} onClick={confirmPromote} disabled={!promoteVisitor.name.trim()}>Add to class</button>
            </div>
          </div>
        </div>
      )}

      {pendingRemoveVisitor && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}
          onClick={() => setPendingRemoveVisitor(null)}>
          <div style={{ background: '#fff', borderRadius: 20, padding: '28px 30px', width: 'min(430px, 92vw)', boxShadow: '0 24px 60px -12px rgba(0,0,0,0.3)', fontFamily: 'inherit' }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 8px', fontSize: '1.25rem', fontWeight: 600 }}>Remove {pendingRemoveVisitor.name}?</h3>
            <p style={{ margin: '0 0 22px', color: C.sub, lineHeight: 1.6, fontSize: '0.92rem' }}>
              This visiting student and their check-in are deleted. Your own class is untouched.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button style={ui.secondary} onClick={() => setPendingRemoveVisitor(null)}>Cancel</button>
              <button style={{ ...ui.primary, background: C.red }} onClick={confirmRemoveVisitor}>Remove</button>
            </div>
          </div>
        </div>
      )}

      {pendingClearVisitors && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}
          onClick={() => setPendingClearVisitors(false)}>
          <div style={{ background: '#fff', borderRadius: 20, padding: '28px 30px', width: 'min(430px, 90vw)', boxShadow: '0 24px 60px -12px rgba(0,0,0,0.3)', fontFamily: 'inherit' }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 8px', fontSize: '1.25rem', fontWeight: 600 }}>Remove all {visitors.length} visitor{visitors.length === 1 ? '' : 's'}?</h3>
            <p style={{ margin: '0 0 22px', color: C.sub, lineHeight: 1.6, fontSize: '0.92rem' }}>
              This deletes today's visiting students and their check-ins. Export the visitor sheet first if you still need it. Your own class is untouched.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button style={ui.secondary} onClick={() => setPendingClearVisitors(false)}>Cancel</button>
              <button style={{ ...ui.primary, background: C.red }} onClick={removeAllVisitors}>Remove all</button>
            </div>
          </div>
        </div>
      )}

      {pendingIn && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}
          onClick={() => setPendingIn(null)}>
          <div style={{ background: '#fff', borderRadius: 20, padding: '28px 30px', width: 'min(430px, 90vw)', boxShadow: '0 24px 60px -12px rgba(0,0,0,0.3)', fontFamily: 'inherit' }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 8px', fontSize: '1.25rem', fontWeight: 600 }}>Check in {pendingIn.name}?</h3>
            <p style={{ margin: '0 0 22px', color: C.sub, lineHeight: 1.6, fontSize: '0.92rem' }}>
              Their arrival will be recorded as <strong>{toHM(new Date().toISOString())}</strong>.
              {date !== todayLocal() && <> This is for <strong>{new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</strong>, not today.</>}
              {' '}You can correct the time afterwards in the In box.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button style={ui.secondary} onClick={() => setPendingIn(null)}>Cancel</button>
              <button style={ui.primary} onClick={confirmCheckIn}>Check in</button>
            </div>
          </div>
        </div>
      )}

      {pendingClear && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}
          onClick={() => setPendingClear(null)}>
          <div style={{ background: '#fff', borderRadius: 20, padding: '28px 30px', width: 'min(430px, 90vw)', boxShadow: '0 24px 60px -12px rgba(0,0,0,0.3)', fontFamily: 'inherit' }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 8px', fontSize: '1.25rem', fontWeight: 600 }}>Remove {pendingClear.name}'s check-in?</h3>
            <p style={{ margin: '0 0 22px', color: C.sub, lineHeight: 1.6, fontSize: '0.92rem' }}>
              Their arrival at {pendingClear.at} will be deleted for today. They go back to <strong>A</strong> and
              will not appear on the printed sheet. Their name stays on your roster and their other days are untouched.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button style={ui.secondary} onClick={() => setPendingClear(null)}>Cancel</button>
              <button style={{ ...ui.primary, background: C.red }} onClick={confirmClear}>Remove check-in</button>
            </div>
          </div>
        </div>
      )}

      {pendingNewCode && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}
          onClick={() => setPendingNewCode(null)}>
          <div style={{ background: '#fff', borderRadius: 20, padding: '28px 30px', width: 'min(430px, 90vw)', boxShadow: '0 24px 60px -12px rgba(0,0,0,0.3)', fontFamily: 'inherit' }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 8px', fontSize: '1.25rem', fontWeight: 600 }}>New code for {pendingNewCode.name}?</h3>
            <p style={{ margin: '0 0 22px', color: C.sub, lineHeight: 1.6, fontSize: '0.92rem' }}>
              The old code stops working straight away, and any device that remembered it will ask for the new one.
              Use this when a code is lost or shared. Then print a new slip with <strong>Slip</strong>.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button style={ui.secondary} onClick={() => setPendingNewCode(null)}>Cancel</button>
              <button style={ui.primary} onClick={confirmNewCode} disabled={codeBusy}>{codeBusy ? 'Saving…' : 'Make new code'}</button>
            </div>
          </div>
        </div>
      )}

      {pendingArchive && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}
          onClick={() => setPendingArchive(null)}>
          <div style={{ background: '#fff', borderRadius: 20, padding: '28px 30px', width: 'min(430px, 90vw)', boxShadow: '0 24px 60px -12px rgba(0,0,0,0.3)', fontFamily: 'inherit' }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 8px', fontSize: '1.25rem', fontWeight: 600 }}>Archive {pendingArchive.name}?</h3>
            <p style={{ margin: '0 0 22px', color: C.sub, lineHeight: 1.6, fontSize: '0.92rem' }}>
              They leave the class list and the check-in page. Their attendance is kept. You can view it,
              download it, or restore them from <strong>Archived</strong>.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button style={ui.secondary} onClick={() => setPendingArchive(null)}>Cancel</button>
              <button style={ui.primary} onClick={confirmArchive} disabled={archiveBusy}>{archiveBusy ? 'Archiving…' : 'Archive'}</button>
            </div>
          </div>
        </div>
      )}

      {pendingArchiveAll && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}
          onClick={() => setPendingArchiveAll(false)}>
          <div style={{ background: '#fff', borderRadius: 20, padding: '28px 30px', width: 'min(460px, 90vw)', boxShadow: '0 24px 60px -12px rgba(0,0,0,0.3)', fontFamily: 'inherit' }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 8px', fontSize: '1.25rem', fontWeight: 600 }}>Archive all {allForClass.length} students in {cls.title}?</h3>
            <p style={{ margin: '0 0 22px', color: C.sub, lineHeight: 1.6, fontSize: '0.92rem' }}>
              Use this at the end of term. The class list and the check-in page will be empty, ready for
              new students. Everyone's attendance is kept, and you can restore anyone from <strong>Archived</strong>.
              Visiting students are not affected.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button style={ui.secondary} onClick={() => setPendingArchiveAll(false)}>Cancel</button>
              <button style={ui.primary} onClick={confirmArchiveAll} disabled={archiveBusy}>{archiveBusy ? 'Archiving…' : `Archive ${allForClass.length} students`}</button>
            </div>
          </div>
        </div>
      )}

      {archiveView && (() => {
        const { row, start, end } = archivedRecord(archiveView.stu, archiveView.logs);
        return (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', zIndex: 9999, padding: '40px 16px', overflowY: 'auto' }}
            onClick={() => setArchiveView(null)}>
            <div style={{ background: '#fff', borderRadius: 20, padding: '26px 28px', width: 'min(620px, 100%)', boxSizing: 'border-box', boxShadow: '0 24px 60px -12px rgba(0,0,0,0.3)', fontFamily: 'inherit' }} onClick={e => e.stopPropagation()}>
              <div style={ui.kicker}>Archived · {cls.title}</div>
              <h3 style={{ margin: '0 0 4px', fontSize: '1.3rem', fontWeight: 600 }}>
                {archiveView.stu.name}
                {cls.hasSections && <span style={{ ...ui.sTag, marginLeft: 8, verticalAlign: 'middle' }}>S{archiveView.stu.section}</span>}
              </h3>
              <p style={{ margin: '0 0 16px', color: C.sub, fontSize: '0.9rem' }}>
                {prettyDay(start)} to {prettyDay(end)}
                {archiveView.stu.archivedAt && <> · archived {prettyDay(nyDate(archiveView.stu.archivedAt))}</>}
              </p>

              <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'center', background: C.bgSoft, borderRadius: 12, padding: '12px 16px', marginBottom: 14 }}>
                <span style={{ fontWeight: 700, fontSize: '1.2rem' }}>{row.rate}%</span>
                <span style={ui.mono}>{row.days} class day{row.days === 1 ? '' : 's'}</span>
                <span style={{ color: C.green, fontWeight: 700 }}>P {row.P}</span>
                <span style={{ color: C.amber, fontWeight: 700 }}>L {row.L}</span>
                <span style={{ color: C.red, fontWeight: 700 }}>A {row.A}</span>
                <span style={{ color: row.makeups ? C.indigo : C.faint, fontWeight: 600 }}>Make-ups {row.makeups || '—'}</span>
              </div>

              <div style={{ maxHeight: '45vh', overflowY: 'auto', border: `1px solid ${C.lineSoft}`, borderRadius: 12, padding: '6px 14px', marginBottom: 18 }}>
                {row.daily.length === 0 ? (
                  <div style={{ padding: '14px 0', color: C.faint }}>No class days in this period.</div>
                ) : row.daily.map((d, di) => (
                  <div key={`${d.day}-${di}`} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '6px 0', fontSize: '0.88rem' }}>
                    <span style={{ ...ui.mono, minWidth: 150 }}>{prettyDay(d.day)}</span>
                    {d.marks.map((m, i) => <span key={i} style={ui.chip(m)}>{m}</span>)}
                    {d.in1 && <span style={ui.mono}>in {d.in1}{d.out1 && <>{' · out '}{d.out1}</>}</span>}
                    {d.makeup && (
                      <span style={{ background: C.indigoSoft, color: C.indigo, borderRadius: 6, padding: '2px 8px', fontSize: '0.75rem', fontWeight: 700 }}>MAKE-UP</span>
                    )}
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                <button style={ui.secondary} onClick={() => downloadStudentCsv(archiveView.stu, archiveView.logs)}>Download CSV</button>
                <button style={{ ...ui.secondary, color: C.green, borderColor: C.green }} onClick={() => restoreStudent(archiveView.stu.id)}>Restore to class</button>
                <button style={ui.primary} onClick={() => setArchiveView(null)}>Close</button>
              </div>
            </div>
          </div>
        );
      })()}

      {pendingDelete && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}
          onClick={() => setPendingDelete(null)}>
          <div style={{ background: '#fff', borderRadius: 20, padding: '28px 30px', width: 'min(420px, 90vw)', boxShadow: '0 24px 60px -12px rgba(0,0,0,0.3)', fontFamily: 'inherit' }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 8px', fontSize: '1.25rem', fontWeight: 600 }}>Delete {pendingDelete.name}?</h3>
            <p style={{ margin: '0 0 22px', color: C.sub, lineHeight: 1.6, fontSize: '0.92rem' }}>
              Their attendance history is deleted with them. This cannot be undone. To keep their records, use <strong>Archive</strong> instead.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button style={ui.secondary} onClick={() => setPendingDelete(null)}>Cancel</button>
              <button style={{ ...ui.primary, background: C.red }} onClick={confirmDelete}>Delete student</button>
            </div>
          </div>
        </div>
      )}

      {/* ---------- settings ---------- */}
      {showSettings && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', zIndex: 9998, padding: '40px 16px', overflowY: 'auto' }}
          onClick={() => setShowSettings(false)}
        >
        <div
          style={{ background: '#fff', border: `1px solid ${C.line}`, borderRadius: 18, padding: '22px 24px', boxSizing: 'border-box', width: 'min(720px, 100%)', boxShadow: '0 24px 60px -12px rgba(0,0,0,0.3)', fontFamily: 'inherit' }}
          onClick={e => e.stopPropagation()}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, paddingBottom: 14, borderBottom: `1px solid ${C.lineSoft}` }}>
            <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 600 }}>Settings</h3>
            <button style={ui.iconBtn} onClick={() => setShowSettings(false)} title="Close">×</button>
          </div>

          <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.7px', color: C.faint, fontWeight: 700, margin: '0 0 4px' }}>Classes</div>
          <p style={{ margin: '0 0 10px', color: C.sub, fontSize: '0.86rem', lineHeight: 1.55, maxWidth: 620 }}>
            The level of each class. It is used everywhere: the check-in page, the classroom screen, the
            eligibility page and the printed sheets.
          </p>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 22 }}>
            {(['weekday', 'weekend'] as const).map(k => (
              <label key={k} style={{ fontSize: '0.82rem', color: C.sub }}>{k === 'weekday' ? 'Morning class' : 'Weekend class'}<br />
                <select style={{ ...ui.input, marginTop: 4, width: 200, cursor: 'pointer' }} value={lv[k]}
                  onChange={e => saveLevels({ ...lv, [k]: e.target.value })}>
                  {Array.from(new Set([...LEVEL_OPTIONS, lv[k]])).map(o => <option key={o} value={o}>{o}</option>)}
                </select>
              </label>
            ))}
          </div>

          <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.7px', color: C.faint, fontWeight: 700, margin: '0 0 10px' }}>Printed sheet header</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <select style={{ ...ui.input, width: 120 }} value={termSeason} title="Term"
              onChange={e => saveCalendar({ termSeason: e.target.value as Season })}>
              {SEASONS.map(se => <option key={se} value={se}>{se} Term</option>)}
            </select>
            <select style={{ ...ui.input, width: 100 }} value={termYear} title="Year"
              onChange={e => saveCalendar({ termYear: Number(e.target.value) })}>
              {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
            <input style={{ ...ui.input, width: 220 }} value={instructor} onChange={e => setInstructor(e.target.value)} placeholder="Instructor" />
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.88rem', color: C.sub, cursor: 'pointer', marginTop: 12 }}>
            <input type="checkbox" checked={blankTimeOut} onChange={e => setBlankTimeOut(e.target.checked)} />
            Print Time out blank (students write it when signing)
          </label>
          <div style={{ fontSize: '0.8rem', color: C.faint, marginTop: 6 }}>
            Sheets print as <b>{term}</b> until you change it here.
          </div>

          <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.7px', color: C.faint, fontWeight: 700, margin: '22px 0 4px' }}>Class times</div>
          <p style={{ margin: '0 0 12px', color: C.sub, fontSize: '0.86rem', lineHeight: 1.55, maxWidth: 620 }}>
            These drive the P / L / A marks and decide when the QR code works. Saving applies everywhere at once.
          </p>

          <div style={{ background: '#fff', border: `1px solid ${C.line}`, borderRadius: 14, padding: '14px 16px', marginBottom: 10, boxSizing: 'border-box', maxWidth: '100%' }}>
            <div style={{ fontWeight: 600, marginBottom: 10 }}>{classTitle(levels, 'weekday')}</div>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              <label style={{ fontSize: '0.82rem', color: C.sub }}>Class starts<br />
                <input type="time" style={{ ...ui.input, marginTop: 4, width: 128 }} value={schedDraft.weekday.sessionStart}
                  onChange={e => editSched(['weekday', 'sessionStart'], e.target.value)} /></label>
              <label style={{ fontSize: '0.82rem', color: C.sub }}>On time until<br />
                <input type="time" style={{ ...ui.input, marginTop: 4, width: 128 }} value={schedDraft.weekday.graceEnd}
                  onChange={e => editSched(['weekday', 'graceEnd'], e.target.value)} /></label>
              <label style={{ fontSize: '0.82rem', color: C.sub }}>Class ends<br />
                <input type="time" style={{ ...ui.input, marginTop: 4, width: 128 }} value={schedDraft.weekday.sessionEnd}
                  onChange={e => editSched(['weekday', 'sessionEnd'], e.target.value)} /></label>
              <label style={{ fontSize: '0.82rem', color: C.sub }}>QR opens<br />
                <input type="time" style={{ ...ui.input, marginTop: 4, width: 128 }} value={schedDraft.weekday.checkinOpen}
                  onChange={e => editSched(['weekday', 'checkinOpen'], e.target.value)} /></label>
              <label style={{ fontSize: '0.82rem', color: C.sub }}>QR closes<br />
                <input type="time" style={{ ...ui.input, marginTop: 4, width: 128 }} value={schedDraft.weekday.checkinClose}
                  onChange={e => editSched(['weekday', 'checkinClose'], e.target.value)} /></label>
            </div>
          </div>

          {([['morning', `${classTitle(levels, 'weekend')} — morning`], ['afternoon', `${classTitle(levels, 'weekend')} — afternoon`]] as const).map(([key, title]) => (
            <div key={key} style={{ background: '#fff', border: `1px solid ${C.line}`, borderRadius: 14, padding: '14px 16px', marginBottom: 10, boxSizing: 'border-box', maxWidth: '100%' }}>
              <div style={{ fontWeight: 600, marginBottom: 10 }}>{title}</div>
              <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                <label style={{ fontSize: '0.82rem', color: C.sub }}>Session starts<br />
                  <input type="time" style={{ ...ui.input, marginTop: 4, width: 128 }} value={schedDraft.weekend[key].sessionStart}
                    onChange={e => editSched(['weekend', key, 'sessionStart'], e.target.value)} /></label>
                <label style={{ fontSize: '0.82rem', color: C.sub }}>On time until<br />
                  <input type="time" style={{ ...ui.input, marginTop: 4, width: 128 }} value={schedDraft.weekend[key].graceEnd}
                    onChange={e => editSched(['weekend', key, 'graceEnd'], e.target.value)} /></label>
                <label style={{ fontSize: '0.82rem', color: C.sub }}>Session ends<br />
                  <input type="time" style={{ ...ui.input, marginTop: 4, width: 128 }} value={schedDraft.weekend[key].sessionEnd}
                    onChange={e => editSched(['weekend', key, 'sessionEnd'], e.target.value)} /></label>
                <label style={{ fontSize: '0.82rem', color: C.sub }}>QR opens<br />
                  <input type="time" style={{ ...ui.input, marginTop: 4, width: 128 }} value={schedDraft.weekend[key].checkinOpen}
                    onChange={e => editSched(['weekend', key, 'checkinOpen'], e.target.value)} /></label>
                <label style={{ fontSize: '0.82rem', color: C.sub }}>QR closes<br />
                  <input type="time" style={{ ...ui.input, marginTop: 4, width: 128 }} value={schedDraft.weekend[key].checkinClose}
                    onChange={e => editSched(['weekend', key, 'checkinClose'], e.target.value)} /></label>
              </div>
            </div>
          ))}

          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <button style={{ ...ui.primary, opacity: schedDirty ? 1 : 0.45, cursor: schedDirty ? 'pointer' : 'default' }}
              disabled={!schedDirty} onClick={() => saveSchedule(schedDraft)}>Save times</button>
            {schedDirty && <button style={ui.secondary} onClick={() => setSchedDraft(schedule)}>Discard</button>}
            <button style={ui.secondary} onClick={() => setSchedDraft(normaliseSchedule(null))}>Reset to defaults</button>
            {schedMsg && <span style={{ fontSize: '0.85rem', color: C.sub }}>{schedMsg}</span>}
          </div>

          <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.7px', color: C.faint, fontWeight: 700, margin: '22px 0 4px' }}>Term</div>
          <p style={{ margin: '0 0 10px', color: C.sub, fontSize: '0.86rem', lineHeight: 1.55, maxWidth: 620 }}>
            Attendance is only counted between these dates. Leave blank to count from your first record.
          </p>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 6 }}>
            <label style={{ fontSize: '0.82rem', color: C.sub }}>Term starts<br />
              <input type="date" style={{ ...ui.input, marginTop: 4 }} value={termStart}
                onChange={e => saveCalendar({ termStart: e.target.value })} /></label>
            <label style={{ fontSize: '0.82rem', color: C.sub }}>Term ends<br />
              <input type="date" style={{ ...ui.input, marginTop: 4 }} value={termEnd}
                onChange={e => saveCalendar({ termEnd: e.target.value })} /></label>
            {(termStart || termEnd) && (
              <button style={ui.secondary} onClick={() => saveCalendar({ termStart: '', termEnd: '' })}>Clear</button>
            )}
          </div>

          <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.7px', color: C.faint, fontWeight: 700, margin: '22px 0 4px' }}>Holidays &amp; closures</div>
          <p style={{ margin: '0 0 10px', color: C.sub, fontSize: '0.86rem', lineHeight: 1.55, maxWidth: 620 }}>
            Days here count for nobody. Use a range for a whole holiday week.
          </p>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 12 }}>
            <label style={{ fontSize: '0.82rem', color: C.sub }}>From<br />
              <input type="date" style={{ ...ui.input, marginTop: 4 }} value={newClosure.from}
                onChange={e => setNewClosure({ ...newClosure, from: e.target.value })} /></label>
            <label style={{ fontSize: '0.82rem', color: C.sub }}>To (optional)<br />
              <input type="date" style={{ ...ui.input, marginTop: 4 }} value={newClosure.to}
                onChange={e => setNewClosure({ ...newClosure, to: e.target.value })} /></label>
            <label style={{ fontSize: '0.82rem', color: C.sub, flex: 1, minWidth: 160 }}>Name<br />
              <input style={{ ...ui.input, marginTop: 4, width: '100%' }} placeholder="e.g. National holiday"
                value={newClosure.label}
                onChange={e => setNewClosure({ ...newClosure, label: e.target.value })} /></label>
            <button style={ui.primary} onClick={addClosure} disabled={!newClosure.from}>Add</button>
          </div>

          {closures.length === 0 ? (
            <p style={{ color: C.faint, fontSize: '0.88rem', margin: 0 }}>No holidays added yet.</p>
          ) : (
            <div style={{ border: `1px solid ${C.lineSoft}`, borderRadius: 12, overflow: 'hidden' }}>
              {closures.map((c, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 14px', borderBottom: i < closures.length - 1 ? `1px solid ${C.lineSoft}` : 'none', background: '#fff' }}>
                  <span>
                    <strong style={{ fontWeight: 600 }}>{c.label}</strong>
                    <span style={{ color: C.sub, fontSize: '0.88rem', marginLeft: 10 }}>
                      {c.from === c.to
                        ? new Date(`${c.from}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
                        : `${new Date(`${c.from}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} → ${new Date(`${c.to}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`}
                    </span>
                  </span>
                  <button style={ui.tDanger} onClick={() => removeClosure(c)}>Remove</button>
                </div>
              ))}
            </div>
          )}

          <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.7px', color: C.faint, fontWeight: 700, margin: '22px 0 4px' }}>Days the class meets</div>
          <p style={{ margin: '0 0 10px', color: C.sub, fontSize: '0.86rem', lineHeight: 1.55, maxWidth: 620 }}>
            Records counts every one of these days, whether or not anyone checked in. Holidays are marked
            with the <strong>No class</strong> button on that day.
          </p>
          {(['weekday', 'weekend'] as const).map(k => (
            <div key={k} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
              <span style={{ fontSize: '0.85rem', color: C.sub, width: 150 }}>
                {classTitle(levels, k)}
              </span>
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((lbl, i) => {
                const on = (schedDraft[k].days || []).includes(i);
                return (
                  <button key={i}
                    style={{
                      fontFamily: 'inherit', cursor: 'pointer', borderRadius: 9, padding: '6px 10px',
                      fontWeight: 600, fontSize: '0.8rem',
                      background: on ? C.indigoSoft : '#fff',
                      color: on ? C.indigo : C.faint,
                      border: `1px solid ${on ? C.indigo : C.line}`,
                    }}
                    onClick={() => {
                      const cur = schedDraft[k].days || [];
                      const next = cur.includes(i) ? cur.filter(d => d !== i) : [...cur, i].sort();
                      editSched([k, 'days'], next);
                    }}
                  >{lbl}</button>
                );
              })}
            </div>
          ))}

          <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.7px', color: C.faint, fontWeight: 700, margin: '22px 0 8px' }}>Testing</div>
          <label style={{ display: 'inline-flex', alignItems: 'flex-start', gap: 8, fontSize: '0.88rem', color: C.sub, cursor: 'pointer', lineHeight: 1.5, maxWidth: 620 }}>
            <input type="checkbox" style={{ marginTop: 3 }} checked={testingOn}
              onChange={e => setTesting(e.target.checked)} />
            <span>
              <strong style={{ color: C.ink }}>Accept the QR at any hour</strong> — for testing outside class time.
              Switches itself off after one hour.
              {testingOn && schedule.testingUntil && (
                <span style={{ color: C.red, fontWeight: 600 }}> Currently ON until {toHM(schedule.testingUntil)}.</span>
              )}
            </span>
          </label>

          <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.7px', color: C.faint, fontWeight: 700, margin: '22px 0 8px' }}>Combined class (visitors)</div>
          <label style={{ display: 'inline-flex', alignItems: 'flex-start', gap: 8, fontSize: '0.88rem', color: C.sub, cursor: 'pointer', lineHeight: 1.5, maxWidth: 620 }}>
            <input type="checkbox" style={{ marginTop: 3 }} checked={visitorMode} onChange={e => toggleVisitorMode(e.target.checked)} />
            <span>
              <strong style={{ color: C.ink }}>Let visiting students add themselves</strong> — for days another teacher's class joins yours.
              They type their name and level on the check-in screen and print on a separate sheet.
              Switches itself off at the end of today.
              {visitorMode && <span style={{ color: '#B45309', fontWeight: 600 }}> Currently ON for today.</span>}
            </span>
          </label>

          <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.7px', color: C.faint, fontWeight: 700, margin: '22px 0 8px' }}>Screen code</div>
          <p style={{ margin: 0, fontSize: '0.88rem', color: C.sub, lineHeight: 1.5, maxWidth: 620 }}>
            Students can only check in with the code on the classroom screen. A code works for
            up to 10 minutes. This is always on.
          </p>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 22, paddingTop: 16, borderTop: `1px solid ${C.lineSoft}` }}>
            <button style={ui.primary} onClick={() => setShowSettings(false)}>Done</button>
          </div>
        </div>
        </div>
      )}
    </div>
  );
}

export default AttendancePortal;