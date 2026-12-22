import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '@clerk/clerk-react';
import { QRCodeSVG } from 'qrcode.react';
import { getSupabaseClient } from '../supabaseClient';
import { client } from '../sanityClient';

// ── Settings ─────────────────────────────────────────────────────────────────
const JOIN_HOST = 'litnlearn.com/play';
const JOIN_URL = `https://${JOIN_HOST}`;
const TIME_OPTIONS: (number | null)[] = [20, 30, 60, null];
const POLL_MS = 5000;              // safety net if a live update is missed
const RESTORE_HOURS = 24;          // a running game is found again after a page refresh
const COUNTDOWN_MS = 3500;         // 3, 2, 1 before the first question
const NEW_MS = 6000;               // how long a new name is marked "New"
const BIG_CLASS = 25;              // from this many students the lobby tiles get smaller
const TOP_KEY = 'litnlearn_arena_top5';
const CATEGORY_ORDER = ['grammar', 'vocabulary', 'pronunciation', 'reading'];

type GameMode = 'standard' | 'tug-of-war-all';
type Team = 'blue' | 'red';
type Key = 'A' | 'B' | 'C';
interface Props { showToast: (text: string, type: 'success' | 'error') => void }
interface QuizQuestion { no: number; key: string; question: string; options: Record<Key, string>; correctAnswer: string; explanation: string }
interface Answer { participant_id: any; question_no: number; question_key: string; chosen: string | null; is_correct: boolean; time_ms: number | null }
interface QStat { q: QuizQuestion; answered: number; correct: number; timeouts: number; avgMs: number; counts: Record<Key, number>; who: Record<Key | 'time', string[]> }

// ── Look ─────────────────────────────────────────────────────────────────────
const HEAD = "'Fredoka', sans-serif";
const BODY = "'Nunito', system-ui, -apple-system, sans-serif";
const C = {
  ink: '#0F172A', sub: '#334155', text: '#475569', muted: '#64748B', line: '#E5E9F0', soft: '#EEF1F5', bg: '#F4F6FA', tint: '#F8FAFC',
  amber: '#F59E0B', amberText: '#B45309', amberSoft: '#FFF4E5', amberTint: '#FFFBF2',
  green: '#059669', greenText: '#047857', greenSoft: '#ECFDF5',
  blue: '#2563EB', blueText: '#1D4ED8', blueSoft: '#F7F9FF', blueLine: '#D6E2FF',
  red: '#E5484D', redText: '#C2333A', redSoft: '#FFF8F8', redLine: '#FBD3D3', danger: '#B91C1C',
};
const TEAM = {
  blue: { main: C.blue, text: C.blueText, soft: C.blueSoft, line: C.blueLine, chip: '#DBE6FF', name: 'Blue' },
  red:  { main: C.red, text: C.redText, soft: C.redSoft, line: C.redLine, chip: '#FDE2E2', name: 'Red' },
};
const CAT_COLOR: Record<string, [string, string]> = {
  grammar: ['#EEF2FF', '#4338CA'], vocabulary: ['#FFF4E5', '#B45309'], pronunciation: ['#ECFDF5', '#047857'], reading: ['#F0F9FF', '#0369A1'],
};
const MEDALS: [string, string][] = [['#FCD34D', '#5A3A00'], ['#CBD5E1', '#1E293B'], ['#EBC09A', '#5A2E0E']];

const CSS = `
@keyframes la-pulse{0%,100%{opacity:1}50%{opacity:.35}}
@keyframes la-pop{from{transform:translateY(6px);opacity:.3}to{transform:none;opacity:1}}
@keyframes la-count{0%{transform:scale(.7);opacity:0}60%{transform:scale(1.06);opacity:1}100%{transform:scale(1)}}
@keyframes la-rise{from{transform:translateY(24px);opacity:.2}to{transform:none;opacity:1}}
.la-root button{font-family:inherit}
.la-root button:focus-visible,.la-overlay button:focus-visible,.la-root input:focus-visible{outline:3px solid #F59E0B;outline-offset:2px}
.la-tile .la-x{width:0 !important;opacity:0;overflow:hidden;transition:opacity .15s}
.la-tile:hover .la-x,.la-tile:focus-within .la-x,.la-tile.la-open .la-x{width:32px !important;opacity:1}
.la-row:hover{background:#FFFBF2 !important}
@media (prefers-reduced-motion: reduce){.la-root *,.la-overlay *{animation:none !important;transition:none !important}}
`;
const useFonts = () => useEffect(() => {
  if (document.getElementById('la-fonts')) return;
  const l = document.createElement('link');
  l.id = 'la-fonts'; l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600&family=Nunito:wght@400;600;700;800&display=swap';
  document.head.appendChild(l);
}, []);

// ── Helpers ──────────────────────────────────────────────────────────────────
const formatTime = (totalSeconds: any): string => {
  if (totalSeconds == null || isNaN(Number(totalSeconds))) return '–';
  const s = Math.round(Number(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}m ${String(rem).padStart(2, '0')}s` : `${rem}s`;
};
const num = (n: any) => (Number(n) || 0).toLocaleString('en-US');
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const pctOf = (part: number, whole: number) => whole ? Math.round((part / whole) * 100) : 0;
const isTeamMode = (mode?: string | null) => !!mode && mode !== 'standard';
const missingColumn = (e: any) => e && (e.code === 'PGRST204' || e.code === '42703');
const missingTable = (e: any) => e && (e.code === 'PGRST205' || e.code === '42P01' || e.code === '42501' || /could not find the table|does not exist/i.test(String(e.message || '')));

// Ranking: most correct answers, then most points, then least time.
const rankPlayers = (list: any[]) => [...list].sort((a, b) => {
  const ca = Number(a.correct_answers) || 0, cb = Number(b.correct_answers) || 0;
  if (cb !== ca) return cb - ca;
  const sa = Number(a.score) || 0, sbb = Number(b.score) || 0;
  if (sbb !== sa) return sbb - sa;
  const ta = a.total_time == null ? Infinity : Number(a.total_time);
  const tb = b.total_time == null ? Infinity : Number(b.total_time);
  if (ta !== tb) return ta - tb;
  return String(a.nickname || '').localeCompare(String(b.nickname || ''));
});

// Team strength is the AVERAGE correct answers per player, so a team with one
// extra player does not win just by being bigger.
const teamStats = (players: any[], team: Team) => {
  const members = players.filter(p => p.team === team);
  const correct = members.reduce((s, p) => s + (Number(p.correct_answers) || 0), 0);
  return { count: members.length, correct, avg: members.length ? correct / members.length : 0 };
};

// Join time as digits only. The database and the live updates can write the same
// time slightly differently ("T" or a space, trailing zeros), so both are read the
// same way before sorting. LiveArena.tsx and LivePlayer.tsx must match.
const joinKey = (s?: string | null) => {
  const m = String(s || '').match(/(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d):(\d\d)(?:\.(\d+))?/);
  return m ? m.slice(1, 7).join('') + (m[7] || '').padEnd(6, '0').slice(0, 6) : String(s || '');
};
const byJoinOrder = <T extends { id: any; created_at?: string | null }>(rows: T[]): T[] =>
  [...rows].sort((a, b) => joinKey(a.created_at).localeCompare(joinKey(b.created_at)) || String(a.id).localeCompare(String(b.id)));

// Teams by join order: 1st Blue, 2nd Red, 3rd Blue... Every phone and this screen
// work it out the same way from the same list, so the teams are always even (at
// most one apart) and everyone agrees, even when a whole class joins at once.
// The same rule is in LivePlayer.tsx: change both together.
const teamsByJoinOrder = (rows: { id: any; created_at?: string | null }[]) => {
  const map = new Map<string, Team>();
  byJoinOrder(rows).forEach((r, i) => map.set(String(r.id), i % 2 === 0 ? 'blue' : 'red'));
  return map;
};

// Reads a quiz the same way the phones do (LivePlayer.tsx): change both together.
// "no" is the question's place in the quiz, "key" its text without punctuation.
const parseQuiz = (bulk: any): QuizQuestion[] => {
  if (typeof bulk !== 'string') return [];
  const out: QuizQuestion[] = [];
  const seen = new Set<string>();
  bulk.replace(/\r/g, '').split('\n').filter(r => r.trim() !== '').forEach(row => {
    const cols = row.split('\t').map(c => c.trim());
    if (cols.length < 5 || cols[0] === '' || cols[0].toLowerCase() === 'question') return;
    const key = cols[0].toLowerCase().replace(/[^a-z0-9]/g, '');
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ no: out.length + 1, key, question: cols[0], options: { A: cols[1], B: cols[2], C: cols[3] }, correctAnswer: cols[4].toUpperCase().replace(/[^ABC]/g, ''), explanation: cols[5] || '' });
  });
  return out;
};

const csvCell = (v: any) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@]/.test(s)) s = `'${s}`;                  // never read as a formula
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const safeFileName = (s: string) => s.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim() || 'Quiz';

// ── Small pieces (module level, so React keeps them between renders) ─────────
const Svg: React.FC<{ s?: number; c?: string; w?: number; children: React.ReactNode }> = ({ s = 20, c = 'currentColor', w = 2.4, children }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const IconPlay = ({ s = 18, c = '#fff' }: { s?: number; c?: string }) => <svg width={s} height={s} viewBox="0 0 24 24" fill={c} aria-hidden="true"><path d="M7 4.5v15l12-7.5z" /></svg>;
const IconArrow = ({ c = '#fff', s = 18 }: { c?: string; s?: number }) => <Svg s={s} c={c} w={2.6}><path d="M5 12h14M13 6l6 6-6 6" /></Svg>;
const IconExpand = ({ c = '#FBBF24' }: { c?: string }) => <Svg s={18} c={c}><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></Svg>;
const IconX = ({ c = '#fff', s = 16 }: { c?: string; s?: number }) => <Svg s={s} c={c} w={2.8}><path d="M6 6l12 12M18 6L6 18" /></Svg>;
const IconChevron = ({ up }: { up: boolean }) => <Svg s={16} c={C.sub} w={2.6}><path d={up ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} /></Svg>;
const IconTrophy = ({ c = C.amberText }: { c?: string }) => <Svg s={26} c={c} w={2.2}><path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0z" /><path d="M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3" /></Svg>;

const Caps: React.FC<{ children: React.ReactNode; c?: string; size?: number; style?: React.CSSProperties }> = ({ children, c = C.muted, size = 13, style }) => (
  <div style={{ fontSize: size, fontWeight: 800, letterSpacing: '0.6px', textTransform: 'uppercase', color: c, ...style }}>{children}</div>
);
const Badge: React.FC<{ bg: string; fg: string; dot?: string; children: React.ReactNode }> = ({ bg, fg, dot, children }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 12px', borderRadius: 9999, background: bg, color: fg, fontWeight: 800, fontSize: 13, letterSpacing: '0.6px', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
    {dot && <span style={{ width: 8, height: 8, borderRadius: '50%', background: dot, animation: 'la-pulse 1.6s ease-in-out infinite' }} />}{children}
  </span>
);
const Bar: React.FC<{ pct: number; color: string; track?: string; h?: number }> = ({ pct, color, track = C.line, h = 8 }) => (
  <div style={{ height: h, borderRadius: 9999, background: track, overflow: 'hidden' }}>
    <div style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height: '100%', borderRadius: 9999, background: color, transition: 'width .6s cubic-bezier(.4,0,.2,1)' }} />
  </div>
);
const PinDigits: React.FC<{ pin: string; w: number; h: number; size: number }> = ({ pin, w, h, size }) => (
  <div aria-label={`Game PIN ${pin}`} style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
    {String(pin).split('').map((d, i) => (
      <span key={i} aria-hidden="true" style={{ width: w, height: h, borderRadius: 14, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(148,163,184,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: HEAD, fontWeight: 600, fontSize: size, color: '#fff' }}>{d}</span>
    ))}
  </div>
);
const btn = (kind: 'dark' | 'light' | 'green' | 'amber' | 'dangerLine' | 'text', h = 46): React.CSSProperties => {
  const base: React.CSSProperties = { height: h, padding: '0 20px', borderRadius: 12, fontSize: 16, fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, whiteSpace: 'nowrap' };
  if (kind === 'dark') return { ...base, border: 'none', background: C.ink, color: '#fff' };
  if (kind === 'green') return { ...base, border: 'none', background: C.green, color: '#fff', fontFamily: HEAD, fontWeight: 600, boxShadow: '0 12px 24px -10px rgba(5,150,105,0.6)' };
  if (kind === 'amber') return { ...base, border: 'none', background: C.amber, color: '#1F1300', fontFamily: HEAD, fontWeight: 600 };
  if (kind === 'dangerLine') return { ...base, border: '1px solid #FECACA', background: '#fff', color: C.danger, fontFamily: HEAD, fontWeight: 600, fontSize: 18 };
  if (kind === 'text') return { ...base, border: 'none', background: 'none', color: C.muted, padding: '0 6px' };
  return { ...base, border: '1px solid #DDE3EB', background: '#fff', color: C.ink };
};
const disabledIf = (off: boolean): React.CSSProperties => off ? { opacity: 0.5, cursor: 'default' } : {};

const Rope: React.FC<{ bluePct: number }> = ({ bluePct }) => {
  const b = Math.round(bluePct);
  return (
    <div role="img" aria-label={`Rope: Team Blue ${b} percent, Team Red ${100 - b} percent`} style={{ position: 'relative', height: 84 }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 26, height: 32, borderRadius: 9999, background: '#FDE8E8', overflow: 'hidden' }}>
        <div style={{ width: `${bluePct}%`, height: '100%', background: '#DBE6FF', transition: 'width .6s cubic-bezier(.4,0,.2,1)' }} />
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 36, height: 12, borderRadius: 9999, background: 'repeating-linear-gradient(115deg, #C08A4B 0 9px, #A8743A 9px 18px)', boxShadow: '0 2px 0 rgba(15,23,42,0.12)' }} />
      <div style={{ position: 'absolute', left: '50%', top: 4, bottom: 4, width: 2, marginLeft: -1, background: '#94A3B8', borderRadius: 2 }} />
      <div style={{ position: 'absolute', left: `${bluePct}%`, top: 14, width: 56, height: 56, marginLeft: -28, borderRadius: '50%', background: '#fff', border: `4px solid ${b >= 50 ? C.blue : C.red}`, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 18px -6px rgba(15,23,42,0.4)', transition: 'left .6s cubic-bezier(.4,0,.2,1)' }}>
        <span style={{ width: 18, height: 18, borderRadius: '50%', background: b >= 50 ? C.blue : C.red }} />
      </div>
    </div>
  );
};

// One question on the results screen, closed or opened up
const QuestionCard: React.FC<{
  st: QStat; open: boolean; wide: boolean; hardest: boolean; showNames: boolean; timeLimit: number | null;
  onToggle: () => void; onNames: () => void; onReview: () => void;
}> = ({ st, open, wide, hardest, showNames, timeLimit, onToggle, onNames, onReview }) => {
  const { q } = st;
  const keys = (['A', 'B', 'C'] as Key[]).filter(k => q.options[k]);
  const wrong = keys.filter(k => k !== q.correctAnswer).sort((a, b) => st.counts[b] - st.counts[a])[0];
  const topWrong = wrong && st.counts[wrong] > 0 ? wrong : null;
  const answerText = q.options[q.correctAnswer as Key] || q.correctAnswer;
  const toggle = (
    <button onClick={onToggle} aria-expanded={open} style={{ height: 34, padding: '0 12px', borderRadius: 10, border: '1px solid #DDE3EB', background: open ? C.tint : '#fff', fontSize: 14, fontWeight: 800, color: C.sub, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
      {open ? 'Hide answers' : 'Show answers'}<IconChevron up={open} />
    </button>
  );
  const head = (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
      <Caps>Question {q.no}{hardest ? ' · hardest' : ''}</Caps>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <span style={{ fontSize: 15, fontWeight: 800, color: st.answered === 0 ? C.muted : st.correct === st.answered ? C.greenText : C.danger }}>
          {st.answered === 0 ? 'No answers' : `${st.correct} of ${st.answered} correct`}
        </span>
        {open && toggle}
      </div>
    </div>
  );
  if (!open) return (
    <article style={{ padding: '18px 20px', borderRadius: 18, background: '#fff', border: `1px solid ${C.line}`, gridColumn: wide ? '1 / -1' : undefined, minWidth: 0 }}>
      {head}
      <div style={{ marginTop: 8, fontFamily: HEAD, fontWeight: 500, fontSize: 21, lineHeight: 1.35 }}>{q.question}</div>
      <div style={{ marginTop: 12 }}><Bar pct={pctOf(st.correct, st.answered)} color={C.green} track="#FDE8E8" /></div>
      <div style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <span style={{ padding: '5px 12px', borderRadius: 9999, background: C.greenSoft, color: C.greenText, fontSize: 15, fontWeight: 800 }}>Answer: {answerText}</span>
        {topWrong && <span style={{ padding: '5px 12px', borderRadius: 9999, background: '#F1F4F8', color: C.sub, fontSize: 15, fontWeight: 700 }}>Most chose: {q.options[topWrong]}</span>}
        <span style={{ marginLeft: 'auto' }}>{toggle}</span>
      </div>
    </article>
  );

  const rows: { k: string; text: string; count: number; ok: boolean; names: string[] }[] = keys.map(k => ({ k, text: q.options[k], count: st.counts[k], ok: k === q.correctAnswer, names: st.who[k] }));
  if (st.timeouts > 0) rows.push({ k: '–', text: 'Ran out of time', count: st.timeouts, ok: false, names: st.who.time });
  return (
    <article style={{ gridColumn: '1 / -1', padding: '20px 22px 22px', borderRadius: 18, background: '#fff', border: '1px solid #CBD5E1', boxShadow: '0 12px 28px -18px rgba(15,23,42,0.3)', animation: 'la-pop .25s ease-out' }}>
      {head}
      <div style={{ marginTop: 8, fontFamily: HEAD, fontWeight: 500, fontSize: 26, lineHeight: 1.35 }}>{q.question}</div>
      <div style={{ marginTop: 18, display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'flex-start' }}>
        <div style={{ flex: '1.25 1 340px', minWidth: 0 }}>
          <Caps style={{ marginBottom: 10 }}>What students chose</Caps>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {rows.map(r => (
              <div key={r.k} style={{ padding: '10px 14px', borderRadius: 14, background: r.ok ? C.greenSoft : '#fff', border: `1px solid ${r.ok ? '#A7F3D0' : '#EDF0F5'}` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ width: 32, height: 32, flexShrink: 0, borderRadius: 10, background: r.ok ? C.green : '#F1F4F8', color: r.ok ? '#fff' : C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: HEAD, fontWeight: 600, fontSize: 16 }}>{r.k}</span>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 18, fontWeight: 800, color: r.k === '–' ? C.muted : C.ink }}>
                    {r.text}
                    {r.ok && <span style={{ marginLeft: 8, padding: '2px 8px', borderRadius: 9999, background: C.green, color: '#fff', fontSize: 12, fontWeight: 800, letterSpacing: '0.4px', textTransform: 'uppercase', verticalAlign: 2 }}>Right answer</span>}
                  </span>
                  <span style={{ fontSize: 16, fontWeight: 800, color: C.sub, whiteSpace: 'nowrap' }}>{plural(r.count, 'student')} <span style={{ fontWeight: 700, color: C.muted }}>· {pctOf(r.count, st.answered)}%</span></span>
                </div>
                <div style={{ margin: '8px 0 0 44px' }}><Bar pct={pctOf(r.count, st.answered)} color={r.ok ? C.green : r.k === '–' ? '#94A3B8' : C.red} track="rgba(15,23,42,0.06)" /></div>
                {showNames && r.names.length > 0 && <div style={{ margin: '8px 0 0 44px', fontSize: 15, color: C.text, lineHeight: 1.5 }}>{r.names.join(', ')}</div>}
              </div>
            ))}
          </div>
          <button role="switch" aria-checked={showNames} onClick={onNames} style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 10, border: 'none', background: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}>
            <span style={{ width: 40, height: 24, borderRadius: 9999, background: showNames ? C.green : '#CBD5E1', position: 'relative', flexShrink: 0, transition: 'background .2s' }}>
              <span style={{ position: 'absolute', top: 3, left: showNames ? 19 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 2px rgba(15,23,42,0.3)', transition: 'left .2s' }} />
            </span>
            <span style={{ fontSize: 15, fontWeight: 700, color: C.text }}>Show who chose each answer {!showNames && <span style={{ color: C.muted, fontWeight: 600 }}>(off, so names stay private on the projector)</span>}</span>
          </button>
        </div>
        <div style={{ flex: '1 1 280px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ padding: '16px 18px', borderRadius: 16, background: C.amberTint, border: '1px solid #FCE3B0' }}>
            <Caps c={C.amberText}>Explanation from the quiz</Caps>
            <p style={{ margin: '8px 0 0', fontSize: 17, lineHeight: 1.5, color: '#3B2A0A' }}>{q.explanation || `This quiz has no explanation for this question. The right answer is "${answerText}".`}</p>
          </div>
          {st.answered > 0 && (
            <div style={{ padding: '16px 18px', borderRadius: 16, background: C.tint, border: '1px solid #EDF0F5' }}>
              <Caps>In numbers</Caps>
              {topWrong && <p style={{ margin: '8px 0 0', fontSize: 16, lineHeight: 1.5, color: C.sub }}>{st.counts[topWrong]} of {st.answered} students chose "{q.options[topWrong]}", the most common wrong answer.</p>}
              <div style={{ marginTop: 10, fontSize: 15, color: C.text }}>
                <b style={{ color: C.ink }}>Average time:</b> {Math.round(st.avgMs / 1000)} s{timeLimit ? ` of ${timeLimit}` : ''}
                {st.timeouts > 0 && <> · <b style={{ color: C.ink }}>{st.timeouts}</b> {st.timeouts === 1 ? 'student' : 'students'} ran out of time</>}
              </div>
            </div>
          )}
          <button onClick={onReview} style={{ ...btn('dark', 52), borderRadius: 14, fontFamily: HEAD, fontWeight: 600, fontSize: 18 }}>
            <Svg s={18} c="#FBBF24"><rect x="2" y="4" width="20" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></Svg>
            Go over it with the class
          </button>
        </div>
      </div>
    </article>
  );
};

export const LiveArena: React.FC<Props> = ({ showToast }) => {
  useFonts();
  const { getToken } = useAuth();
  const sb = async () => getSupabaseClient((await getToken({ template: 'supabase' })) || '');

  // Setup
  const [quizzes, setQuizzes]     = useState<{ title: string; category?: string; count: number }[]>([]);
  const [quizTitle, setQuizTitle] = useState('');
  const [mode, setMode]           = useState<GameMode>('standard');
  const [timeLimit, setTimeLimit] = useState<number | null>(20);
  const [quizError, setQuizError] = useState(false);
  const [search, setSearch]       = useState('');
  const [category, setCategory]   = useState('all');
  const [nextFrom, setNextFrom]   = useState<any | null>(null);   // "Next quiz, same players"
  const quizBank = useRef(new Map<string, QuizQuestion[]>());

  // Game
  const [session, setSession]   = useState<any | null>(null);
  const [rawPlayers, setPlayers] = useState<any[]>([]);
  const [busy, setBusy]         = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [bigCode, setBigCode]   = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [fresh, setFresh]       = useState<string[]>([]);
  const [now, setNow]           = useState(Date.now());
  const [topFive, setTopFive]   = useState<boolean>(() => { try { return localStorage.getItem(TOP_KEY) === '1'; } catch { return false; } });
  const statusRef = useRef<string | null>(null);
  statusRef.current = session?.status ?? null;
  const sessionIdRef = useRef<string | null>(null);
  sessionIdRef.current = session?.id ?? null;
  const seenRef = useRef<{ id: string | null; ids: Set<string> }>({ id: null, ids: new Set() });
  const freshTimers = useRef<number[]>([]);
  useEffect(() => () => freshTimers.current.forEach(t => window.clearTimeout(t)), []);

  // Results
  const [answers, setAnswers]   = useState<Answer[]>([]);
  const [answersState, setAnswersState] = useState<'idle' | 'loading' | 'ready' | 'missing' | 'error'>('idle');
  const [resultQuiz, setResultQuiz] = useState<QuizQuestion[]>([]);
  const [openQs, setOpenQs]     = useState<number[] | null>(null);   // null: the hardest one opens by itself
  const [showAll, setShowAll]   = useState(false);
  const [showNames, setShowNames] = useState(false);
  const [review, setReview]     = useState<{ list: number[]; i: number; hidden: boolean; hard: boolean } | null>(null);

  // ── Quizzes from the Practice Hub ──────────────────────────────────────────
  const loadQuizzes = () => {
    setQuizError(false);
    client.fetch('*[_type == "practiceBank" && defined(title)]{ title, category, bulkData } | order(title asc)')
      .then((data: any) => {
        const list = (data || []).filter((d: any) => d.title).map((d: any) => {
          const qs = parseQuiz(d.bulkData);
          quizBank.current.set(d.title, qs);
          return { title: d.title, category: d.category, count: qs.length };
        });
        setQuizzes(list);
        setQuizTitle(prev => prev || (list.find((q: any) => q.count > 0)?.title ?? ''));
      })
      .catch((e: any) => { console.error(e); setQuizError(true); });
  };
  useEffect(() => { loadQuizzes(); }, []);

  const catKey = (c?: string) => (c || '').trim().toLowerCase() || 'other';
  const categories = useMemo(() => {
    const rank = (k: string) => { const i = CATEGORY_ORDER.indexOf(k); return i === -1 ? (k === 'other' ? 999 : 100) : i; };
    return Array.from(new Set(quizzes.map(q => catKey(q.category)))).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  }, [quizzes]);
  const shownQuizzes = useMemo(() => {
    const s = search.trim().toLowerCase();
    return quizzes.filter(q => (category === 'all' || catKey(q.category) === category) && (!s || q.title.toLowerCase().includes(s)));
  }, [quizzes, search, category]);

  // ── Find a running game again after a page refresh ─────────────────────────
  useEffect(() => {
    (async () => {
      try {
        const supabase = await sb();
        const cutoff = new Date(Date.now() - RESTORE_HOURS * 60 * 60 * 1000).toISOString();
        const { data } = await supabase.from('live_sessions').select('*')
          .in('status', ['waiting', 'active']).gte('created_at', cutoff)
          .order('created_at', { ascending: false }).limit(1);
        if (data && data.length) setSession(data[0]);
      } catch (e) { console.error(e); }
      finally { setRestoring(false); }
    })();
  }, []);

  // ── Players: live updates, plus a check every few seconds as a safety net ──
  const loadPlayers = async (sessionId: string) => {
    try {
      const supabase = await sb();
      const { data, error } = await supabase.from('live_participants').select('*').eq('session_id', sessionId);
      if (!error && data && sessionIdRef.current === sessionId) {
        // The first list of a game is not "new": only later arrivals are marked
        if (seenRef.current.id !== sessionId) seenRef.current = { id: sessionId, ids: new Set(data.map((p: any) => String(p.id))) };
        setPlayers(data);
      }
    } catch (e) { console.error(e); }
  };

  useEffect(() => {
    if (!session?.id) return;
    let cancelled = false;
    let supabase: any = null;
    let channel: any = null;
    (async () => {
      supabase = await sb();
      if (cancelled) return;
      await loadPlayers(session.id);
      if (cancelled) return;
      channel = supabase.channel(`arena_${session.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'live_participants', filter: `session_id=eq.${session.id}` }, (payload: any) => {
          if (payload.eventType === 'INSERT') setPlayers(prev => prev.some(p => p.id === payload.new.id) ? prev : [...prev, payload.new]);
          else if (payload.eventType === 'UPDATE') setPlayers(prev => prev.map(p => p.id === payload.new.id ? payload.new : p));
          else if (payload.eventType === 'DELETE') setPlayers(prev => prev.filter(p => p.id !== payload.old?.id));
        })
        .subscribe();
    })();
    const poll = window.setInterval(() => {
      if (statusRef.current === 'waiting' || statusRef.current === 'active') loadPlayers(session.id);
    }, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(poll);
      if (supabase && channel) supabase.removeChannel(channel);
    };
  }, [session?.id]);

  // Mark names that arrive after the first list as "New" for a few seconds
  useEffect(() => {
    if (!session?.id || seenRef.current.id !== session.id) return;
    const added = rawPlayers.map(p => String(p.id)).filter(id => !seenRef.current.ids.has(id));
    if (!added.length) return;
    added.forEach(id => seenRef.current.ids.add(id));
    setFresh(prev => [...prev, ...added]);
    // Not cleared when the list changes again (that happens every few seconds),
    // or the mark would never go away
    freshTimers.current.push(window.setTimeout(() => setFresh(prev => prev.filter(id => !added.includes(id))), NEW_MS));
  }, [rawPlayers, session?.id]);

  // A clock for the countdown
  const countdownEnd = session?.status === 'active' && session?.started_at ? Date.parse(session.started_at) : 0;
  const counting = countdownEnd > now;
  useEffect(() => {
    if (!countdownEnd || countdownEnd <= Date.now()) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= countdownEnd) window.clearInterval(id);   // stop once it is over
    }, 100);
    return () => window.clearInterval(id);
  }, [countdownEnd]);

  // ── Actions ────────────────────────────────────────────────────────────────
  const updateSession = async (patch: Record<string, any>, fallback?: Record<string, any>) => {
    const supabase = await sb();
    let { data, error } = await supabase.from('live_sessions').update(patch).eq('id', session.id).select().single();
    // Before the SQL update is run the new column is missing: carry on without it
    if (error && fallback && missingColumn(error)) ({ data, error } = await supabase.from('live_sessions').update(fallback).eq('id', session.id).select().single());
    if (error) throw error;
    return data;
  };

  const resetResults = () => { setAnswers([]); setAnswersState('idle'); setResultQuiz([]); setOpenQs(null); setShowAll(false); setShowNames(false); setReview(null); };

  const openLobby = async () => {
    const chosen = quizzes.find(q => q.title === quizTitle);
    if (!chosen || chosen.count === 0) return;
    setBusy(true);
    try {
      const supabase = await sb();
      // Close any old game first, so students can't join last class's game by mistake
      await supabase.from('live_sessions').update({ status: 'finished' }).in('status', ['active', 'waiting']);
      // The database may allow each PIN only once, old games included. So a PIN
      // that is taken is simply replaced by another one. "Next quiz, same players"
      // tries the old PIN first; the phones move by the link below, not by the PIN.
      const randomPin = () => Math.floor(1000 + Math.random() * 9000).toString();
      let pin = nextFrom?.pin_code || randomPin();
      let data: any = null;
      for (let attempt = 0; attempt < 12; attempt++) {
        const res = await supabase.from('live_sessions')
          .insert([{ pin_code: pin, quiz_id: quizTitle, status: 'waiting', game_mode: mode, time_limit: timeLimit }])
          .select().single();
        if (!res.error) { data = res.data; break; }
        if (res.error.code !== '23505') throw res.error;   // a real problem, not a taken PIN
        pin = randomPin();
      }
      if (!data) throw new Error('No free PIN found');
      if (nextFrom) {
        const { error: linkError } = await supabase.from('live_sessions').update({ next_session_id: data.id }).eq('id', nextFrom.id);
        if (linkError) showToast(`Students need to join again with PIN ${data.pin_code}.`, 'error');
        else if (data.pin_code !== nextFrom.pin_code) showToast(`New PIN ${data.pin_code}. Students from the last game move to it on their own.`, 'success');
      }
      resetResults(); setNextFrom(null); setPlayers([]); setFresh([]); setSession(data);
    } catch (e: any) { console.error(e); showToast(`Could not open the lobby${e?.code ? ` (error ${e.code})` : ''}.`, 'error'); }
    finally { setBusy(false); }
  };

  const startGame = async () => {
    if (!session) return;
    setBusy(true);
    try {
      const startedAt = new Date(Date.now() + COUNTDOWN_MS).toISOString();
      setSession(await updateSession({ status: 'active', started_at: startedAt }, { status: 'active' }));
      setNow(Date.now());
    }
    catch (e) { console.error(e); showToast('Could not start the game.', 'error'); }
    finally { setBusy(false); }
  };

  const endGame = async () => {
    if (!session) return;
    setConfirmEnd(false); setBusy(true);
    try {
      const data = await updateSession({ status: 'finished' });
      await loadPlayers(session.id);  // final scores for the results screen
      setSession(data);
    } catch (e) { console.error(e); showToast('Could not end the game. Try again.', 'error'); }
    finally { setBusy(false); }
  };

  const cancelLobby = async () => {
    if (!session) return;
    setBusy(true);
    try { await updateSession({ status: 'finished' }); setSession(null); setPlayers([]); }
    catch (e) { console.error(e); showToast('Could not close the lobby.', 'error'); }
    finally { setBusy(false); }
  };

  const removePlayer = async (id: string) => {
    setBusy(true);
    try {
      const supabase = await sb();
      const { data, error } = await supabase.from('live_participants').delete().eq('id', id).select('id');
      if (error && error.code !== '42501') throw error;
      // Without the delete rule from the SQL update, nothing is removed: either no error
      // comes back, or "permission denied" (42501)
      if (error || !data || data.length === 0) { showToast('Could not remove the player. Run the Live Arena SQL update first.', 'error'); return; }
      setPlayers(prev => prev.filter(p => String(p.id) !== String(id)));
      setRemoveId(null);
    } catch (e) { console.error(e); showToast('Could not remove the player.', 'error'); }
    finally { setBusy(false); }
  };

  const newGame = () => { resetResults(); setNextFrom(null); setSearch(''); setCategory('all'); setSession(null); setPlayers([]); };
  const nextQuizSamePlayers = () => {
    setNextFrom(session); setMode(session.game_mode === 'standard' ? 'standard' : 'tug-of-war-all'); setTimeLimit(session.time_limit ?? null);
    resetResults(); setSearch(''); setCategory('all'); setSession(null); setPlayers([]);
  };

  const chooseTopFive = (on: boolean) => { setTopFive(on); try { localStorage.setItem(TOP_KEY, on ? '1' : '0'); } catch { /* private mode */ } };

  // ── Answers for the results screen ─────────────────────────────────────────
  const status = session?.status as 'waiting' | 'active' | 'finished' | undefined;
  useEffect(() => {
    if (status !== 'finished' || !session?.id) return;
    let cancelled = false;
    const sessionId = session.id;
    const load = async (first: boolean) => {
      if (first) setAnswersState('loading');
      try {
        // The quiz as it is now, as the phones loaded it; the copy from the list only if that fails
        let qs: QuizQuestion[] = [];
        try {
          const topic: any = await client.fetch('*[_type == "practiceBank" && title == $title][0]{ bulkData }', { title: session.quiz_id });
          qs = parseQuiz(topic?.bulkData);
        } catch { /* use the copy below */ }
        if (!qs.length) qs = quizBank.current.get(session.quiz_id) || [];
        const supabase = await sb();
        const all: Answer[] = [];
        for (let from = 0; ; from += 1000) {
          const { data, error } = await supabase.from('live_answers').select('participant_id, question_no, question_key, chosen, is_correct, time_ms')
            .eq('session_id', sessionId).order('id', { ascending: true }).range(from, from + 999);
          if (error) throw error;
          all.push(...(data || []));
          if (!data || data.length < 1000) break;
        }
        if (cancelled || sessionIdRef.current !== sessionId) return;
        setResultQuiz(qs); setAnswers(all); setAnswersState('ready');
      } catch (e: any) {
        if (cancelled) return;
        console.error(e);
        if (first) setAnswersState(missingTable(e) ? 'missing' : 'error');
      }
    };
    load(true);
    const again = window.setTimeout(() => load(false), 4000);   // answers still on their way from slow phones
    return () => { cancelled = true; window.clearTimeout(again); };
  }, [status, session?.id]);

  // ── Derived ────────────────────────────────────────────────────────────────
  const players = useMemo(() => {
    const teamOf = teamsByJoinOrder(rawPlayers);
    return rawPlayers.map(p => ({ ...p, team: teamOf.get(String(p.id)) }));
  }, [rawPlayers]);
  const ranked   = useMemo(() => rankPlayers(players), [players]);
  const joined   = useMemo(() => byJoinOrder(players), [players]);
  const teams    = isTeamMode(session?.game_mode);
  const blue     = teamStats(players, 'blue');
  const red      = teamStats(players, 'red');
  const bluePct  = blue.avg + red.avg === 0 ? 50 : (blue.avg / (blue.avg + red.avg)) * 100;
  const blueShown = Math.round(bluePct), redShown = 100 - blueShown;
  const doneCount = players.filter(p => p.finished_at).length;
  const stillPlaying = players.length - doneCount;
  const quizLength = Math.max(0, ...players.map(p => Number(p.total_questions) || 0)) || (quizBank.current.get(session?.quiz_id)?.length ?? 0);
  const nameOf = useMemo(() => new Map(players.map(p => [String(p.id), String(p.nickname)])), [players]);

  const stats: QStat[] = useMemo(() => {
    // Matched by the question's text only: if the quiz was edited, a number could
    // point to a different question
    const byKey = new Map(resultQuiz.map(q => [q.key, q]));
    const map = new Map<number, QStat>();
    resultQuiz.forEach(q => map.set(q.no, { q, answered: 0, correct: 0, timeouts: 0, avgMs: 0, counts: { A: 0, B: 0, C: 0 }, who: { A: [], B: [], C: [], time: [] } }));
    const timeSum = new Map<number, number>();
    answers.forEach(a => {
      const q = byKey.get(a.question_key);
      if (!q) return;
      const st = map.get(q.no)!;
      const name = nameOf.get(String(a.participant_id));
      st.answered++;
      if (a.chosen === q.correctAnswer) st.correct++;
      if (a.chosen === 'A' || a.chosen === 'B' || a.chosen === 'C') { st.counts[a.chosen]++; if (name) st.who[a.chosen].push(name); }
      else { st.timeouts++; if (name) st.who.time.push(name); }
      timeSum.set(q.no, (timeSum.get(q.no) || 0) + (Number(a.time_ms) || 0));
    });
    map.forEach(st => { st.avgMs = st.answered ? (timeSum.get(st.q.no) || 0) / st.answered : 0; });
    return Array.from(map.values());
  }, [answers, resultQuiz, nameOf]);
  const hardest = useMemo(() => stats.filter(s => s.answered > 0 && s.correct < s.answered)
    .sort((a, b) => a.correct / a.answered - b.correct / b.answered || b.answered - a.answered || a.q.no - b.q.no).slice(0, 5), [stats]);
  const openList = openQs ?? (hardest[0] ? [hardest[0].q.no] : []);
  const toggleQ = (no: number) => setOpenQs(openList.includes(no) ? openList.filter(n => n !== no) : [...openList, no]);

  const downloadResults = () => {
    const head = ['Rank', 'Name', ...(teams ? ['Team'] : []), 'Correct', 'Questions answered', 'Questions in quiz', 'Points', 'Time (seconds)', 'Finished'];
    const lines = ranked.map((p, i) => [i + 1, p.nickname, ...(teams ? [p.team ? TEAM[p.team as Team].name : ''] : []), Number(p.correct_answers) || 0, Number(p.answered_count) || 0, p.total_questions ?? quizLength, Number(p.score) || 0, p.total_time ?? '', p.finished_at ? 'Yes' : 'No']);
    const csv = '\uFEFF' + [head, ...lines].map(r => r.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `Live Arena results - ${safeFileName(session.quiz_id)} - ${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Keyboard: Esc closes what is open on top, arrows move through the review
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setBigCode(false); setRemoveId(null); setReview(null); setConfirmEnd(false); }
      if (review && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        setReview(r => r && ({ ...r, hidden: false, i: Math.max(0, Math.min(r.list.length - 1, r.i + (e.key === 'ArrowRight' ? 1 : -1))) }));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [review]);

  // The big code fills the screen; the browser's own full screen is tried too
  const [win, setWin] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    if (!bigCode) return;
    const onResize = () => setWin({ w: window.innerWidth, h: window.innerHeight });
    onResize();
    window.addEventListener('resize', onResize);
    let entered = false;
    const onFull = () => { if (entered && !document.fullscreenElement) setBigCode(false); };   // Esc in full screen
    document.addEventListener('fullscreenchange', onFull);
    try { const p = document.documentElement.requestFullscreen?.(); if (p) p.then(() => { entered = true; }).catch(() => {}); } catch { /* not allowed */ }
    return () => {
      window.removeEventListener('resize', onResize);
      document.removeEventListener('fullscreenchange', onFull);
      try { if (entered && document.fullscreenElement) document.exitFullscreen(); } catch { /* ignore */ }
    };
  }, [bigCode]);

  // ── Layout pieces ──────────────────────────────────────────────────────────
  const shell = (children: React.ReactNode, padded = false) => (
    <div className="la-root" style={{ fontFamily: BODY, color: C.ink }}>
      <style>{CSS}</style>
      <div style={{ maxWidth: 1240, margin: '0 auto', background: '#fff', border: `1px solid ${C.line}`, borderRadius: 28, overflow: 'hidden', boxShadow: '0 1px 2px rgba(15,23,42,0.04), 0 18px 40px -20px rgba(15,23,42,0.18)', ...(padded ? { padding: '40px 44px 44px' } : {}) }}>
        {children}
      </div>
    </div>
  );
  const topBar = (left: React.ReactNode, right: React.ReactNode) => (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: '22px 32px', borderBottom: `1px solid ${C.soft}` }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, minWidth: 0 }}>{left}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginLeft: 'auto' }}>{right}</div>
    </div>
  );
  const quizName = (t: string) => <span style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 22 }}>{t}</span>;
  const settingsText = (s: any, long = false) => `${isTeamMode(s.game_mode) ? 'Tug-of-War' : 'Individual'} · ${s.time_limit ? `${s.time_limit} seconds${long ? ' a question' : ''}` : 'No time limit'}${quizLength ? ` · ${plural(quizLength, 'question')}` : ''}`;
  const qr = (size: number) => <QRCodeSVG value={`${JOIN_URL}?pin=${session.pin_code}`} size={size} level="L" title="Scan to join the game" style={{ display: 'block' }} />;

  const overlay = (children: React.ReactNode, style: React.CSSProperties, label: string) => createPortal(
    <div className="la-overlay" role="dialog" aria-modal="true" aria-label={label} style={{ position: 'fixed', inset: 0, zIndex: 9999, fontFamily: BODY, overflow: 'auto', ...style }}>
      <style>{CSS}</style>{children}
    </div>, document.body);

  // ── Render ─────────────────────────────────────────────────────────────────
  if (restoring) return shell(<div style={{ padding: 80, textAlign: 'center', color: C.muted, fontSize: 18 }}>Loading...</div>);

  // ── Setup ──────────────────────────────────────────────────────────────────
  if (!session) {
    const chosen = quizzes.find(q => q.title === quizTitle);
    const ready = !!chosen && chosen.count > 0;
    const step = (n: number, label: string, on: boolean) => (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
        <span style={{ width: 26, height: 26, borderRadius: '50%', background: on ? C.ink : C.soft, color: on ? '#fff' : C.muted, fontSize: 13, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{n}</span>{label}
      </span>
    );
    const chip = (key: string, label: string) => {
      const on = category === key;
      return <button key={key} onClick={() => setCategory(key)} aria-pressed={on} style={{ height: 36, padding: '0 16px', borderRadius: 9999, border: `1px solid ${on ? C.ink : '#DDE3EB'}`, background: on ? C.ink : '#fff', color: on ? '#fff' : C.sub, fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>{label}</button>;
    };
    const formats: [GameMode, React.ReactNode, string, string][] = [
      ['standard', <IconTrophy />, 'Individual', 'Everyone plays alone. Questions in a different order for each student.'],
      ['tug-of-war-all', <span style={{ display: 'flex', gap: 4 }} aria-hidden="true"><span style={{ width: 14, height: 26, borderRadius: 6, background: C.blue }} /><span style={{ width: 14, height: 26, borderRadius: 6, background: C.red }} /></span>, 'Tug-of-War', 'Two teams, Blue and Red. Every correct answer pulls the rope.'],
    ];
    return shell(<>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, paddingBottom: 28, borderBottom: `1px solid ${C.soft}` }}>
        <div>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 12px 6px 8px', borderRadius: 9999, background: '#FFF7E6', color: C.amberText, fontWeight: 800, fontSize: 13, letterSpacing: '0.6px', textTransform: 'uppercase' }}>
            <span style={{ width: 22, height: 22, borderRadius: '50%', background: C.amber, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><IconPlay s={11} /></span>Live Arena
          </span>
          <h1 style={{ margin: '14px 0 6px', fontFamily: HEAD, fontWeight: 600, fontSize: 40, letterSpacing: '-0.5px', lineHeight: 1.1 }}>{nextFrom ? 'Choose the next quiz' : 'Start a live game'}</h1>
          <p style={{ margin: 0, fontSize: 17, color: C.muted }}>Students join on their phones with a PIN or QR code. You show the board.</p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, color: C.text, fontSize: 15, fontWeight: 600 }}>{step(1, 'Choose', true)}{step(2, 'Students join', false)}{step(3, 'Play', false)}</div>
      </div>

      {nextFrom && (
        <div role="status" style={{ marginTop: 24, display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', padding: '14px 18px', borderRadius: 16, background: C.greenSoft, border: '1px solid #A7F3D0', color: '#065F46', fontSize: 16 }}>
          <b>Same players, new quiz.</b> The students from "{nextFrom.quiz_id}" will move to the new game on their own.
          <button onClick={() => setNextFrom(null)} style={{ ...btn('text', 36), marginLeft: 'auto', color: '#065F46' }}>Start fresh instead</button>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 36, marginTop: 32, alignItems: 'flex-start' }}>
        <section aria-label="Quiz" style={{ flex: '999 1 520px', minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 14 }}>
            <h2 style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 22 }}>1. Choose a quiz</h2>
            <span style={{ fontSize: 14, color: C.muted }}>{quizzes.length ? `${quizzes.length} ${quizzes.length === 1 ? 'quiz' : 'quizzes'}` : ''}</span>
          </div>
          <label style={{ position: 'relative', display: 'block' }}>
            <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Search quizzes</span>
            <span style={{ position: 'absolute', left: 16, top: 15 }}><Svg s={18} c="#94A3B8"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></Svg></span>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search quizzes" type="search"
              style={{ width: '100%', boxSizing: 'border-box', height: 48, padding: '0 16px 0 44px', border: '1px solid #DDE3EB', borderRadius: 14, fontFamily: 'inherit', fontSize: 16, color: C.ink, background: '#fff' }} />
          </label>
          {categories.length > 1 && (
            <div role="group" aria-label="Category" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '14px 0 16px' }}>
              {chip('all', 'All')}{categories.map(k => chip(k, titleCase(k)))}
            </div>
          )}
          {quizError ? (
            <div role="alert" style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '16px 18px', borderRadius: 16, background: '#FEF2F2', color: C.danger, fontWeight: 700 }}>
              The quiz list could not be loaded. Check your internet connection.
              <button onClick={loadQuizzes} style={{ ...btn('light', 38), color: C.danger, borderColor: '#FECACA' }}>Try again</button>
            </div>
          ) : (
            <div role="radiogroup" aria-label="Quizzes" style={{ marginTop: categories.length > 1 ? 0 : 16, border: `1px solid ${C.line}`, borderRadius: 18, overflow: 'hidden', maxHeight: 520, overflowY: 'auto' }}>
              {quizzes.length === 0 && <div style={{ padding: 24, color: C.muted }}>Loading quizzes...</div>}
              {quizzes.length > 0 && shownQuizzes.length === 0 && <div style={{ padding: 24, color: C.muted }}>No quiz matches "{search}".</div>}
              {shownQuizzes.map((q, i) => {
                const on = q.title === quizTitle;
                const [cb, cf] = CAT_COLOR[catKey(q.category)] || ['#F1F4F8', C.text];
                return (
                  <button key={q.title} role="radio" aria-checked={on} onClick={() => setQuizTitle(q.title)} className="la-row"
                    style={{ display: 'flex', alignItems: 'center', gap: 14, width: '100%', padding: '14px 18px', border: 'none', borderTop: i === 0 ? 'none' : `1px solid ${C.soft}`, background: on ? C.amberTint : '#fff', textAlign: 'left', cursor: 'pointer' }}>
                    <span style={{ width: 20, height: 20, flexShrink: 0, borderRadius: '50%', border: on ? `6px solid ${C.amber}` : '2px solid #CBD5E1', boxSizing: 'border-box', background: '#fff' }} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: 16, fontWeight: 700, color: C.ink }}>{q.title}</span>
                      <span style={{ display: 'block', marginTop: 2, fontSize: 13, color: q.count ? C.muted : C.danger }}>{q.count ? plural(q.count, 'question') : 'No questions yet'}</span>
                    </span>
                    {q.category && <span style={{ fontSize: 13, fontWeight: 700, color: cf, background: cb, padding: '4px 10px', borderRadius: 9999 }}>{titleCase(catKey(q.category))}</span>}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <aside aria-label="Game settings" style={{ flex: '1 1 380px', maxWidth: 430, display: 'flex', flexDirection: 'column', gap: 28 }}>
          <div>
            <h2 style={{ margin: '0 0 14px', fontFamily: HEAD, fontWeight: 600, fontSize: 22 }}>2. How students play</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
              {formats.map(([m, icon, name, desc]) => {
                const on = mode === m;
                return (
                  <button key={m} onClick={() => setMode(m)} aria-pressed={on}
                    style={{ textAlign: 'left', padding: 18, borderRadius: 18, border: on ? `2px solid ${C.amber}` : `1px solid ${C.line}`, background: on ? C.amberTint : '#fff', cursor: 'pointer' }}>
                    {icon}
                    <span style={{ display: 'block', marginTop: 10, fontFamily: HEAD, fontWeight: 600, fontSize: 19, color: C.ink }}>{name}</span>
                    <span style={{ display: 'block', marginTop: 4, fontSize: 14, lineHeight: 1.4, color: C.muted }}>{desc}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <h2 style={{ margin: '0 0 14px', fontFamily: HEAD, fontWeight: 600, fontSize: 22 }}>3. Time for each question</h2>
            <div role="radiogroup" aria-label="Time for each question" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', padding: 4, gap: 4, background: '#F1F4F8', borderRadius: 14 }}>
              {TIME_OPTIONS.map(t => {
                const on = timeLimit === t;
                return <button key={t ?? 'none'} role="radio" aria-checked={on} onClick={() => setTimeLimit(t)}
                  style={{ height: 44, border: 'none', borderRadius: 11, background: on ? '#fff' : 'transparent', boxShadow: on ? '0 1px 3px rgba(15,23,42,0.12)' : 'none', fontSize: 15, fontWeight: on ? 800 : 700, color: on ? C.ink : C.text, cursor: 'pointer' }}>{t ? `${t} s` : 'No limit'}</button>;
              })}
            </div>
            <p style={{ margin: '10px 2px 0', fontSize: 14, color: C.muted }}>Faster correct answers earn more points.</p>
          </div>
          <div style={{ padding: 22, borderRadius: 20, background: C.ink, color: '#fff' }}>
            <Caps c="#94A3B8">Ready</Caps>
            <div style={{ marginTop: 6, fontFamily: HEAD, fontWeight: 600, fontSize: 22, lineHeight: 1.25 }}>{chosen ? chosen.title : 'Choose a quiz'}</div>
            <div style={{ marginTop: 4, fontSize: 15, color: '#CBD5E1' }}>
              {mode === 'standard' ? 'Individual' : 'Tug-of-War'} · {timeLimit ? `${timeLimit} seconds` : 'No time limit'}{chosen?.count ? ` · ${plural(chosen.count, 'question')}` : ''}
            </div>
            <button onClick={openLobby} disabled={busy || !ready} style={{ ...btn('amber', 54), marginTop: 18, width: '100%', borderRadius: 14, fontSize: 19, ...disabledIf(busy || !ready) }}>
              {busy ? 'Opening...' : 'Open the lobby'}{!busy && <IconArrow c="#1F1300" />}
            </button>
            {chosen && chosen.count === 0 && <div style={{ marginTop: 10, fontSize: 14, color: '#FCA5A5' }}>This quiz has no questions yet.</div>}
          </div>
        </aside>
      </div>
    </>, true);
  }

  // ── Review a question with the class (full screen) ─────────────────────────
  const reviewOverlay = (() => {
    if (!review) return null;
    const st = stats.find(s => s.q.no === review.list[review.i]);
    if (!st) return null;
    const { q } = st;
    const keys = (['A', 'B', 'C'] as Key[]).filter(k => q.options[k]);
    const answerText = q.options[q.correctAnswer as Key] || '';
    const shown = !review.hidden;
    const parts = q.question.split(/_{2,}/);
    const move = (d: number) => setReview(r => r && ({ ...r, hidden: false, i: Math.max(0, Math.min(r.list.length - 1, r.i + d)) }));
    return overlay(
      <div style={{ minHeight: '100%', boxSizing: 'border-box', padding: '36px 64px 40px', background: C.bg, color: C.ink, display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <Badge bg={C.amberSoft} fg={C.amberText}>Let's go over it</Badge>
            <span style={{ fontSize: 17, fontWeight: 700, color: C.muted }}>{review.hard ? `Hard question ${review.i + 1} of ${review.list.length} · Question ${q.no}` : `Question ${q.no} of ${resultQuiz.length}`}</span>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button onClick={() => setReview({ ...review, hidden: !review.hidden })} style={{ ...btn('light', 48), fontSize: 17, borderRadius: 14 }}>{shown ? 'Hide the answer' : 'Show the answer'}</button>
            <button onClick={() => setReview(null)} style={{ ...btn('light', 48), fontSize: 17, borderRadius: 14 }}>Back to results</button>
          </div>
        </div>
        <h1 style={{ margin: '36px 0 0', fontFamily: HEAD, fontWeight: 500, fontSize: 52, lineHeight: 1.25, textAlign: 'center' }}>
          {parts.length > 1 ? parts.map((p, i) => (
            <React.Fragment key={i}>{p}{i < parts.length - 1 && (shown && i === 0
              ? <span style={{ display: 'inline-block', minWidth: 150, padding: '0 14px', borderRadius: 14, background: C.greenSoft, color: C.greenText, fontWeight: 600 }}>{answerText}</span>
              : <span style={{ display: 'inline-block', minWidth: 150, borderBottom: '4px solid #CBD5E1', margin: '0 6px' }}>&nbsp;</span>)}</React.Fragment>
          )) : q.question}
        </h1>
        <div style={{ margin: '40px auto 0', width: '100%', maxWidth: 1100, display: 'grid', gridTemplateColumns: `repeat(${keys.length}, minmax(0, 1fr))`, gap: 18 }}>
          {keys.map(k => {
            const ok = shown && k === q.correctAnswer;
            const pct = pctOf(st.counts[k], st.answered);
            return (
              <div key={k} style={{ padding: '22px 24px', borderRadius: 22, background: ok ? C.greenSoft : '#fff', border: ok ? '2px solid #34D399' : `1px solid ${C.line}` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <span style={{ width: 46, height: 46, flexShrink: 0, borderRadius: 14, background: ok ? C.green : '#F1F4F8', color: ok ? '#fff' : C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: HEAD, fontWeight: 600, fontSize: 22 }}>{k}</span>
                  <span style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 32, color: ok ? C.greenText : C.ink, minWidth: 0, overflowWrap: 'anywhere' }}>{q.options[k]}</span>
                </div>
                {shown && <>
                  <div style={{ marginTop: 18, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 18, fontWeight: 800, color: ok ? C.greenText : C.muted }}>{ok ? 'Right answer' : plural(st.counts[k], 'student')}</span>
                    <span style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 30 }}>{pct}%</span>
                  </div>
                  <div style={{ marginTop: 8 }}><Bar pct={pct} color={ok ? C.green : C.red} track="rgba(15,23,42,0.07)" h={12} /></div>
                </>}
              </div>
            );
          })}
        </div>
        {shown && q.explanation && (
          <div style={{ margin: '30px auto 0', width: '100%', maxWidth: 1100, boxSizing: 'border-box', padding: '22px 26px', borderRadius: 22, background: '#fff', border: `1px solid ${C.line}`, display: 'flex', gap: 18, alignItems: 'flex-start' }}>
            <span style={{ width: 44, height: 44, flexShrink: 0, borderRadius: 14, background: C.amberSoft, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Svg s={22} c={C.amberText}><path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z" /></Svg></span>
            <p style={{ margin: 0, fontSize: 24, lineHeight: 1.5, color: '#1E293B' }}>{q.explanation}</p>
          </div>
        )}
        <div style={{ marginTop: 'auto', paddingTop: 32, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
          <button onClick={() => move(-1)} disabled={review.i === 0} style={{ ...btn('light', 52), fontSize: 17, borderRadius: 14, ...disabledIf(review.i === 0) }}>Previous</button>
          <span style={{ fontSize: 16, color: C.muted, textAlign: 'center' }}>Names are never shown on this screen.</span>
          <button onClick={() => move(1)} disabled={review.i >= review.list.length - 1} style={{ ...btn('dark', 52), borderRadius: 14, fontFamily: HEAD, fontWeight: 600, fontSize: 19, ...disabledIf(review.i >= review.list.length - 1) }}>Next question<IconArrow c="#FBBF24" s={16} /></button>
        </div>
      </div>, { background: C.bg }, 'Go over a question with the class');
  })();

  // ── Results ────────────────────────────────────────────────────────────────
  if (status === 'finished') {
    const winner: Team | 'draw' | null = !teams ? null : blueShown === redShown ? 'draw' : blue.avg > red.avg ? 'blue' : 'red';
    const avgCorrect = players.length ? Math.round(players.reduce((s, p) => s + (Number(p.correct_answers) || 0), 0) / players.length) : 0;
    const podium = !teams ? ranked.slice(0, 3) : [];
    const rest = teams ? ranked : ranked.slice(3);
    const place = [
      { color: '#B86A06', soft: C.amberSoft, deep: '#92400E', height: 200, avatar: 72, nameSize: 26 },
      { color: '#64748B', soft: '#F1F4F8', deep: '#334155', height: 150, avatar: 62, nameSize: 22 },
      { color: '#9A5426', soft: '#FBF0E6', deep: '#6B3415', height: 116, avatar: 62, nameSize: 22 },
    ];
    const reviewFrom = (no: number) => {
      const hard = hardest.map(s => s.q.no);
      const list = hard.includes(no) ? hard : stats.filter(s => s.answered > 0).map(s => s.q.no);
      setReview({ list, i: Math.max(0, list.indexOf(no)), hidden: false, hard: hard.includes(no) });
    };
    const card = (st: QStat, i: number, hardestFirst: boolean) => (
      <QuestionCard key={st.q.no} st={st} open={openList.includes(st.q.no)} wide={false} hardest={hardestFirst && i === 0} showNames={showNames} timeLimit={session.time_limit ?? null}
        onToggle={() => toggleQ(st.q.no)} onNames={() => setShowNames(v => !v)} onReview={() => reviewFrom(st.q.no)} />
    );
    return <>{shell(<>
      {topBar(<>
        <Badge bg={C.greenSoft} fg={C.greenText}>Game over</Badge>
        {quizName(session.quiz_id)}
        <span style={{ fontSize: 15, color: C.muted }}>{plural(players.length, 'player')}{players.length && quizLength ? ` · class average ${avgCorrect} of ${quizLength} correct` : ''}</span>
      </>, <>
        {players.length > 0 && <button onClick={downloadResults} style={btn('light')}><Svg s={18} c={C.ink}><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></Svg>Download results</button>}
        <button onClick={newGame} style={btn('light')}>New game</button>
        {players.length > 0 && <button onClick={nextQuizSamePlayers} title="Students stay in. No need to scan again." style={btn('dark')}>Next quiz, same players<IconArrow c="#FBBF24" s={16} /></button>}
      </>)}

      {players.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '80px 20px', color: C.muted, fontSize: 19 }}>Nobody joined this game.</div>
      ) : teams ? (
        <section aria-label="Winner" style={{ padding: '36px 40px 24px', background: winner === 'blue' ? 'linear-gradient(180deg, #EFF4FF 0%, #fff 100%)' : winner === 'red' ? 'linear-gradient(180deg, #FFF1F1 0%, #fff 100%)' : 'linear-gradient(180deg, #F4F6FA 0%, #fff 100%)' }}>
          <h1 style={{ margin: 0, textAlign: 'center', fontFamily: HEAD, fontWeight: 600, fontSize: 44, color: winner === 'draw' || !winner ? C.ink : TEAM[winner].text }}>{winner === 'draw' ? "It's a draw!" : `Team ${TEAM[winner as Team].name} wins!`}</h1>
          <div style={{ marginTop: 22, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)', alignItems: 'end', gap: 20 }}>
            {(['blue', 'red'] as Team[]).map((t, i) => {
              const st = t === 'blue' ? blue : red;
              return (
                <div key={t} style={{ textAlign: i === 0 ? 'left' : 'right', order: i === 0 ? 0 : 2 }}>
                  <div style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 26, color: TEAM[t].text }}>Team {TEAM[t].name}</div>
                  <div style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 72, lineHeight: 1, color: TEAM[t].text }}>{t === 'blue' ? blueShown : redShown}%</div>
                  <div style={{ marginTop: 8, fontSize: 16, fontWeight: 700, color: C.text }}>{st.avg.toFixed(1)} correct each <span style={{ fontWeight: 600, color: C.muted }}>· {plural(st.count, 'player')} · {st.correct} correct</span></div>
                </div>
              );
            })}
            <div style={{ order: 1, paddingBottom: 10, fontSize: 15, fontWeight: 800, letterSpacing: 1, color: C.muted }}>VS</div>
          </div>
          <div style={{ marginTop: 24 }}><Rope bluePct={bluePct} /></div>
        </section>
      ) : (
        <section aria-label="Top three" style={{ padding: '36px 40px 0', background: `linear-gradient(180deg, ${C.amberTint} 0%, #fff 100%)` }}>
          <h1 style={{ margin: 0, textAlign: 'center', fontFamily: HEAD, fontWeight: 600, fontSize: 40, letterSpacing: '-0.4px' }}>Well played, everyone!</h1>
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'flex-end', gap: 18, marginTop: 30, flexWrap: 'wrap' }}>
            {[1, 0, 2].filter(i => podium[i]).map(i => {
              const p = podium[i], s = place[i];
              return (
                <div key={p.id} style={{ width: 230, textAlign: 'center', animation: 'la-rise .6s ease-out' }}>
                  <span style={{ display: 'inline-flex', width: s.avatar, height: s.avatar, borderRadius: '50%', background: s.soft, color: s.deep, border: `3px solid ${s.color}`, alignItems: 'center', justifyContent: 'center', fontFamily: HEAD, fontWeight: 600, fontSize: 26 }}>{String(p.nickname || '?').charAt(0).toUpperCase()}</span>
                  <div title={p.nickname} style={{ marginTop: 10, fontFamily: HEAD, fontWeight: 600, fontSize: s.nameSize, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.nickname}</div>
                  <div style={{ marginTop: 2, fontSize: 15, fontWeight: 700, color: C.muted }}>{Number(p.correct_answers) || 0} of {p.total_questions ?? quizLength} correct</div>
                  <div style={{ marginTop: 12, height: s.height, borderRadius: '20px 20px 0 0', background: s.color, color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 18, boxSizing: 'border-box' }}>
                    <span style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 52, lineHeight: 1 }}>{i + 1}</span>
                    <span style={{ marginTop: 6, fontSize: 19, fontWeight: 800 }}>{num(p.score)} pts</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {players.length > 0 && (
        <section aria-label="Questions the class found hardest" style={{ padding: '30px 40px 6px', borderTop: `1px solid ${C.soft}` }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: 14 }}>
            <h2 style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 24 }}>Questions the class found hardest</h2>
            <span style={{ fontSize: 14, color: C.muted }}>Good ones to review next lesson</span>
          </div>
          {answersState === 'loading' || answersState === 'idle' ? (
            <div style={{ padding: '18px 0 24px', color: C.muted }}>Loading the answers...</div>
          ) : answersState === 'missing' ? (
            <div style={{ padding: '16px 18px', marginBottom: 20, borderRadius: 14, background: C.tint, color: C.text }}>Run the Live Arena SQL update to see which questions the class found hardest.</div>
          ) : answersState === 'error' ? (
            <div style={{ padding: '16px 18px', marginBottom: 20, borderRadius: 14, background: '#FEF2F2', color: C.danger }}>The answers could not be loaded. The scores above are still right.</div>
          ) : answers.length === 0 ? (
            <div style={{ padding: '16px 18px', marginBottom: 20, borderRadius: 14, background: C.tint, color: C.text }}>No answers were saved for this game.</div>
          ) : !stats.some(s => s.answered > 0) ? (
            <div style={{ padding: '16px 18px', marginBottom: 20, borderRadius: 14, background: C.tint, color: C.text }}>This quiz was changed or removed after the game, so its questions can't be shown here. The scores are still right.</div>
          ) : hardest.length === 0 ? (
            <div style={{ padding: '16px 18px', marginBottom: 20, borderRadius: 14, background: C.greenSoft, color: '#065F46', fontWeight: 700 }}>Everyone got every question right. Well done!</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 460px), 1fr))', gap: 14 }}>
              {hardest.map((st, i) => card(st, i, true))}
            </div>
          )}
          {answersState === 'ready' && stats.some(s => s.answered > 0) && (
            <>
              <div style={{ margin: '14px 0 10px', textAlign: 'center' }}>
                <button onClick={() => setShowAll(v => !v)} aria-expanded={showAll} style={{ ...btn('text', 42), color: C.blueText }}>{showAll ? 'Hide the other questions' : `See all ${stats.length} questions`}</button>
              </div>
              {showAll && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 460px), 1fr))', gap: 14, marginBottom: 20 }}>
                  {stats.filter(s => !hardest.includes(s)).map((st, i) => card(st, i, false))}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {rest.length > 0 && (
        <section aria-label="Full ranking" style={{ padding: '28px 40px 40px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: 12 }}>
            <h2 style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 24 }}>Everyone</h2>
            <span style={{ fontSize: 14, color: C.muted }}>Ranked by correct answers, then points, then time</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 420px), 1fr))', gap: '8px 24px' }}>
            {rest.map(p => (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '11px 16px', borderRadius: 14, background: C.tint }}>
                <span style={{ width: 30, fontFamily: HEAD, fontWeight: 600, fontSize: 18, color: C.muted }}>{ranked.indexOf(p) + 1}</span>
                {teams && p.team && <span title={`Team ${TEAM[p.team as Team].name}`} style={{ width: 12, height: 12, borderRadius: 4, background: TEAM[p.team as Team].main, flexShrink: 0 }} />}
                <span title={p.nickname} style={{ flex: 1, minWidth: 0, fontSize: 18, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.nickname}</span>
                <span style={{ fontSize: 15, fontWeight: 800, color: C.greenText }}>{Number(p.correct_answers) || 0}/{p.total_questions ?? quizLength}</span>
                <span style={{ width: 82, textAlign: 'right', fontFamily: HEAD, fontWeight: 600, fontSize: 18 }}>{num(p.score)}</span>
              </div>
            ))}
          </div>
          {stillPlaying > 0 && <p style={{ margin: '16px 0 0', fontSize: 14, color: C.muted }}>{plural(stillPlaying, 'student')} had not finished when the game ended. Their scores so far are counted.</p>}
        </section>
      )}
    </>)}{reviewOverlay}</>;
  }

  // ── Lobby ──────────────────────────────────────────────────────────────────
  const bigCodeOverlay = bigCode && overlay(
    <div style={{ minHeight: '100%', boxSizing: 'border-box', padding: '40px 64px', background: C.ink, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 64, flexWrap: 'wrap', position: 'relative' }}>
      <button onClick={() => setBigCode(false)} style={{ position: 'absolute', top: 28, right: 32, ...btn('light', 48), background: 'rgba(255,255,255,0.06)', borderColor: 'rgba(148,163,184,0.35)', color: '#fff', fontSize: 17, borderRadius: 14 }}><IconX />Close</button>
      <div style={{ padding: 28, borderRadius: 32, background: '#fff', flexShrink: 0 }}>{qr(Math.max(240, Math.min(win.h - 160, win.w * 0.55)))}</div>
      <div style={{ maxWidth: 420 }}>
        <Badge bg="rgba(245,158,11,0.14)" fg="#FBBF24" dot={C.amber}>{session.quiz_id}</Badge>
        <h1 style={{ margin: '18px 0 0', fontFamily: HEAD, fontWeight: 600, fontSize: 56, lineHeight: 1.05 }}>Scan to join</h1>
        <p style={{ margin: '16px 0 0', fontSize: 22, lineHeight: 1.45, color: '#CBD5E1' }}>Open your phone camera and point it at the code.</p>
        <div style={{ margin: '36px 0 12px', fontSize: 18, color: '#94A3B8' }}>or go to <span style={{ color: '#FBBF24', fontWeight: 800 }}>{JOIN_HOST}</span> and type</div>
        <div style={{ display: 'flex' }}><PinDigits pin={session.pin_code} w={84} h={104} size={66} /></div>
        <div style={{ marginTop: 36, display: 'flex', alignItems: 'baseline', gap: 10 }}><span style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 40 }}>{players.length}</span><span style={{ fontSize: 18, fontWeight: 800, color: '#94A3B8' }}>{players.length === 1 ? 'player' : 'players'} joined</span></div>
      </div>
    </div>, { background: C.ink }, 'Join code, full screen');

  if (status === 'waiting') {
    const big = players.length >= BIG_CLASS;
    const removing = players.find(p => String(p.id) === removeId);
    const tile = (p: any, tint: { chip: string; text: string } | null, small: boolean) => {
      const isNew = fresh.length > 0 && fresh[fresh.length - 1] === String(p.id);   // only the latest arrival
      const open = removeId === String(p.id);
      return (
        <div key={p.id} style={{ position: 'relative', minWidth: 0 }}>
          <div className={`la-tile${open ? ' la-open' : ''}`} title={p.nickname}
            style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, height: small ? 50 : tint ? 48 : 58, boxSizing: 'border-box', padding: small ? '0 8px 0 12px' : tint ? '0 6px 0 12px' : '0 8px 0 10px', borderRadius: small ? 14 : 16, background: isNew ? C.amberTint : tint ? '#fff' : C.tint, border: `1px solid ${isNew ? '#FCD34D' : open ? '#CBD5E1' : tint ? 'rgba(15,23,42,0.06)' : '#EDF0F5'}`, boxShadow: isNew ? '0 0 0 4px rgba(245,158,11,0.16)' : 'none', animation: 'la-pop .35s ease-out', transition: 'box-shadow .4s, background .4s, border-color .4s' }}>
            {!small && !tint && <span style={{ width: 36, height: 36, flexShrink: 0, borderRadius: '50%', background: C.amberSoft, color: C.amberText, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: HEAD, fontWeight: 600, fontSize: 17 }}>{String(p.nickname || '?').charAt(0).toUpperCase()}</span>}
            <span style={{ flex: 1, minWidth: 0, fontSize: small || tint ? 16 : 19, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.nickname}</span>
            {isNew && <span style={{ flexShrink: 0, padding: '3px 9px', borderRadius: 9999, background: C.amber, color: '#1F1300', fontSize: 12, fontWeight: 800, letterSpacing: '0.4px', textTransform: 'uppercase' }}>New</span>}
            <button className="la-x" aria-label={`Remove ${p.nickname}`} onClick={() => setRemoveId(open ? null : String(p.id))}
              style={{ flexShrink: 0, width: 32, height: 32, borderRadius: '50%', border: 'none', background: '#FEE2E2', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 }}><IconX c={C.danger} s={14} /></button>
          </div>
          {open && (
            <div role="dialog" aria-label={`Remove ${p.nickname}?`} style={{ position: 'absolute', zIndex: 5, top: 'calc(100% + 8px)', left: 0, width: 270, maxWidth: '90vw', boxSizing: 'border-box', padding: '14px 16px', borderRadius: 16, background: '#fff', border: `1px solid ${C.line}`, boxShadow: '0 18px 40px -12px rgba(15,23,42,0.28)' }}>
              <div style={{ fontSize: 16, fontWeight: 800, overflowWrap: 'anywhere' }}>Remove {p.nickname}?</div>
              <div style={{ marginTop: 4, fontSize: 14, lineHeight: 1.4, color: C.muted }}>Their phone will show a button to join again.</div>
              <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button onClick={() => setRemoveId(null)} style={{ ...btn('light', 38), padding: '0 14px', fontSize: 15, color: C.sub }}>Cancel</button>
                <button onClick={() => removePlayer(String(p.id))} disabled={busy} style={{ ...btn('light', 38), padding: '0 14px', fontSize: 15, border: 'none', background: '#DC2626', color: '#fff', ...disabledIf(busy) }}>{busy ? 'Removing...' : 'Remove'}</button>
              </div>
            </div>
          )}
        </div>
      );
    };
    const teamColumn = (t: Team) => {
      const list = joined.filter(p => p.team === t);
      return (
        <section key={t} aria-label={`Team ${TEAM[t].name}`} style={{ borderRadius: 20, background: TEAM[t].soft, border: `1px solid ${TEAM[t].line}`, padding: '16px 16px 14px', minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px 12px' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontFamily: HEAD, fontWeight: 600, fontSize: 22, color: TEAM[t].text }}><span style={{ width: 14, height: 14, borderRadius: 5, background: TEAM[t].main }} />Team {TEAM[t].name}</span>
            <span style={{ fontSize: 15, fontWeight: 800, color: TEAM[t].text }}>{plural(list.length, 'player')}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 150px), 1fr))', gap: 8 }}>{list.map(p => tile(p, TEAM[t], false))}</div>
        </section>
      );
    };
    return <>{shell(
      <div style={{ display: 'flex', flexWrap: 'wrap' }}>
        <section aria-label="How to join" style={{ flex: '1 1 400px', maxWidth: 450, boxSizing: 'border-box', padding: '36px 40px', background: 'linear-gradient(165deg, #0F172A 0%, #172036 100%)', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
          <Badge bg="rgba(245,158,11,0.14)" fg="#FBBF24" dot={C.amber}>Lobby open</Badge>
          <h1 style={{ margin: '14px 0 0', fontFamily: HEAD, fontWeight: 600, fontSize: 30, lineHeight: 1.15 }}>Scan to join</h1>
          <button onClick={() => setBigCode(true)} aria-label="Show the code full screen" style={{ marginTop: 18, padding: 16, borderRadius: 22, background: '#fff', border: 'none', cursor: 'zoom-in' }}>{qr(286)}</button>
          <button onClick={() => setBigCode(true)} style={{ marginTop: 14, ...btn('light', 44), padding: '0 18px', background: 'rgba(255,255,255,0.06)', borderColor: 'rgba(148,163,184,0.35)', color: '#fff' }}><IconExpand />Show it full screen</button>
          <div style={{ alignSelf: 'stretch', margin: '22px 0 18px', display: 'flex', alignItems: 'center', gap: 14, color: '#94A3B8', fontSize: 14, fontWeight: 800, letterSpacing: 1, textTransform: 'uppercase' }}><span style={{ flex: 1, height: 1, background: 'rgba(148,163,184,0.25)' }} />or<span style={{ flex: 1, height: 1, background: 'rgba(148,163,184,0.25)' }} /></div>
          <div style={{ fontSize: 17, color: '#CBD5E1' }}>Go to <span style={{ color: '#FBBF24', fontWeight: 800 }}>{JOIN_HOST}</span> and type</div>
          <div style={{ marginTop: 12 }}><PinDigits pin={session.pin_code} w={58} h={72} size={44} /></div>
        </section>

        <section aria-label="Players" style={{ flex: '999 1 520px', minWidth: 0, boxSizing: 'border-box', padding: '36px 40px 32px', display: 'flex', flexDirection: 'column', minHeight: 640 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, paddingBottom: 22, borderBottom: `1px solid ${C.soft}` }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 26 }}>{session.quiz_id}</div>
              <div style={{ marginTop: 4, fontSize: 15, color: C.muted }}>{settingsText(session, true)}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 52, lineHeight: 0.95 }}>{players.length}</div>
              <Caps size={14}>{players.length === 1 ? 'player ready' : 'players ready'}</Caps>
            </div>
          </div>

          {players.length === 0 ? (
            <div style={{ margin: '22px 0 0', padding: '48px 24px', borderRadius: 20, border: '2px dashed #E2E7EE', textAlign: 'center', color: C.muted, fontSize: 18, lineHeight: 1.5 }}>
              Waiting for the first student.<br />Names appear here as students join.
            </div>
          ) : teams ? (
            <>
              <div style={{ marginTop: 22, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 18 }}>{teamColumn('blue')}{teamColumn('red')}</div>
              <p style={{ margin: '14px 0 0', fontSize: 14, color: C.muted }}>Students go to Blue and Red in turn as they join, so the teams stay even.</p>
            </>
          ) : (
            <>
              <div style={{ marginTop: 22, display: 'grid', gridTemplateColumns: `repeat(${big ? 4 : 3}, minmax(0, 1fr))`, gap: 10 }}>
                {joined.map(p => tile(p, null, big))}
                <div aria-hidden="true" style={{ height: big ? 50 : 58, boxSizing: 'border-box', borderRadius: 16, border: '2px dashed #E2E7EE' }} />
              </div>
              <p style={{ margin: '14px 0 0', fontSize: 14, color: C.muted }}>Point at a name to remove it.</p>
            </>
          )}

          <div style={{ marginTop: 'auto', paddingTop: 28, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
            <button onClick={cancelLobby} disabled={busy} style={btn('text', 44)}>Cancel game</button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <span style={{ fontSize: 15, color: C.muted }}>{players.length === 0 ? 'Start opens when the first student joins' : 'Late students can still join'}</span>
              <button onClick={startGame} disabled={busy || players.length === 0} style={{ ...btn('green', 60), padding: '0 34px', borderRadius: 16, fontSize: 22, gap: 12, ...disabledIf(busy || players.length === 0) }}>
                <IconPlay />{busy && !removing ? 'Starting...' : 'Start game'}
              </button>
            </div>
          </div>
        </section>
      </div>
    )}{bigCodeOverlay}</>;
  }

  // ── Countdown (3, 2, 1) ────────────────────────────────────────────────────
  const countdownOverlay = counting && overlay(
    <div style={{ minHeight: '100%', boxSizing: 'border-box', padding: 24, background: 'radial-gradient(ellipse at 50% 45%, #1E2A46 0%, #0F172A 70%)', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
      <Badge bg="rgba(245,158,11,0.14)" fg="#FBBF24">{session.quiz_id}</Badge>
      <h1 style={{ margin: '22px 0 0', fontFamily: HEAD, fontWeight: 600, fontSize: 56 }}>Get ready!</h1>
      {(() => {
        const left = Math.max(0, countdownEnd - now);
        const n = Math.max(1, Math.min(3, Math.ceil(left / 1000)));
        const frac = Math.min(1, left / COUNTDOWN_MS);
        return (
          <div role="timer" aria-label={`Starting in ${n}`} style={{ marginTop: 34, position: 'relative', width: 300, height: 300 }}>
            <svg width="300" height="300" viewBox="0 0 300 300" aria-hidden="true">
              <circle cx="150" cy="150" r="136" fill="rgba(255,255,255,0.04)" stroke="rgba(148,163,184,0.2)" strokeWidth="12" />
              <circle cx="150" cy="150" r="136" fill="none" stroke={C.amber} strokeWidth="12" strokeLinecap="round" strokeDasharray="854.5" strokeDashoffset={854.5 * (1 - frac)} transform="rotate(-90 150 150)" />
            </svg>
            <span key={n} style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: HEAD, fontWeight: 600, fontSize: 190, lineHeight: 1, animation: 'la-count .6s ease-out' }}>{n}</span>
          </div>
        );
      })()}
      <p style={{ margin: '34px 0 0', fontSize: 24, color: '#CBD5E1' }}>Look at your phone. The first question is coming.</p>
      <p style={{ margin: '10px 0 0', fontSize: 18, color: '#94A3B8' }}>{plural(players.length, 'player')}{quizLength ? ` · ${plural(quizLength, 'question')}` : ''} · {session.time_limit ? `${session.time_limit} seconds each` : 'no time limit'}</p>
    </div>, { background: C.ink }, 'Countdown');

  // ── Live game ──────────────────────────────────────────────────────────────
  const endButton = <button onClick={() => stillPlaying > 0 ? setConfirmEnd(true) : endGame()} disabled={busy} style={{ ...btn('dangerLine', 48), ...disabledIf(busy) }}>{busy ? 'Ending...' : 'End game and show results'}</button>;
  const liveBadge = <Badge bg="#FEF2F2" fg={C.danger} dot="#DC2626">Live</Badge>;
  const progressLabel = (p: any) => {
    const total = Number(p.total_questions) || quizLength;
    const answered = Number(p.answered_count) || 0;
    if (p.finished_at) return { pct: 100, text: 'Done', done: true };
    if (!total) return { pct: 0, text: 'Starting', done: false };
    return { pct: pctOf(answered, total), text: `${answered}/${total}`, done: false };
  };
  const confirmDialog = confirmEnd && overlay(
    <div style={{ minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, boxSizing: 'border-box' }}>
      <div role="alertdialog" aria-modal="true" aria-label="End the game?" style={{ background: '#fff', borderRadius: 24, padding: 32, width: '100%', maxWidth: 440, textAlign: 'center', boxShadow: '0 20px 40px rgba(0,0,0,0.15)', color: C.ink }}>
        <h3 style={{ margin: '0 0 12px', fontFamily: HEAD, fontWeight: 600, fontSize: 26 }}>End the game now?</h3>
        <p style={{ color: C.text, margin: '0 0 24px', lineHeight: 1.5, fontSize: 17 }}>{plural(stillPlaying, 'student')} {stillPlaying === 1 ? 'is' : 'are'} still answering. Their scores so far will count.</p>
        <div style={{ display: 'flex', gap: 12 }}>
          <button onClick={() => setConfirmEnd(false)} style={{ ...btn('light', 50), flex: 1 }}>Keep playing</button>
          <button onClick={endGame} style={{ ...btn('dark', 50), flex: 1, background: '#DC2626' }}>End game</button>
        </div>
      </div>
    </div>, { background: 'rgba(15,23,42,0.45)' }, 'End the game?');

  if (teams) {
    const leader: Team | null = blueShown === redShown ? null : blueShown > redShown ? 'blue' : 'red';
    const teamList = (t: Team) => {
      const list = rankPlayers(players.filter(p => p.team === t));
      return (
        <section aria-label={`Team ${TEAM[t].name} players`} style={{ borderRadius: 20, border: `1px solid ${TEAM[t].line}`, background: TEAM[t].soft, padding: '18px 20px', minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0 4px 10px' }}><Caps c={TEAM[t].text}>Team {TEAM[t].name}</Caps><Caps c={TEAM[t].text}>Correct</Caps></div>
          {list.length === 0 && <div style={{ padding: '9px 4px', color: C.muted }}>No players</div>}
          {list.map((p, i) => {
            const pr = progressLabel(p);
            return (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 4px', borderTop: i === 0 ? 'none' : '1px solid rgba(15,23,42,0.06)' }}>
                <span title={p.nickname} style={{ flex: 1, minWidth: 0, fontSize: 18, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.nickname}</span>
                <span style={{ fontSize: 13, fontWeight: 800, color: pr.done ? C.greenText : C.text, background: pr.done ? '#D1FAE5' : '#fff', padding: '3px 10px', borderRadius: 9999, whiteSpace: 'nowrap' }}>{pr.done ? 'Done' : pr.text === 'Starting' ? 'Starting' : `Q ${Math.min((Number(p.answered_count) || 0) + 1, Number(p.total_questions) || quizLength)}/${Number(p.total_questions) || quizLength}`}</span>
                <span style={{ width: 40, textAlign: 'right', fontFamily: HEAD, fontWeight: 600, fontSize: 20, color: TEAM[t].text }}>{Number(p.correct_answers) || 0}</span>
              </div>
            );
          })}
        </section>
      );
    };
    return <>{shell(<>
      {topBar(<>{liveBadge}{quizName(session.quiz_id)}<span style={{ fontSize: 15, color: C.muted }}>{settingsText(session)} · PIN {session.pin_code}</span></>, <>
        <div style={{ minWidth: 170 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}><Caps>Finished</Caps><span style={{ fontSize: 15, fontWeight: 800 }}><span style={{ fontFamily: HEAD, fontSize: 20 }}>{doneCount}</span> <span style={{ color: C.muted }}>of {players.length}</span></span></div>
          <div style={{ marginTop: 6 }}><Bar pct={pctOf(doneCount, players.length)} color={C.green} /></div>
        </div>
        {endButton}
      </>)}
      <section aria-label="Tug-of-War" style={{ padding: '36px 40px 30px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)', alignItems: 'end', gap: 20 }}>
          {(['blue', 'red'] as Team[]).map((t, i) => {
            const st = t === 'blue' ? blue : red;
            return (
              <div key={t} style={{ textAlign: i === 0 ? 'left' : 'right', order: i === 0 ? 0 : 2, minWidth: 0 }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontFamily: HEAD, fontWeight: 600, fontSize: 30, color: TEAM[t].text, flexDirection: i === 0 ? 'row' : 'row-reverse' }}><span style={{ width: 18, height: 18, borderRadius: 6, background: TEAM[t].main }} />Team {TEAM[t].name}</div>
                <div style={{ marginTop: 6, fontFamily: HEAD, fontWeight: 600, fontSize: 72, lineHeight: 1, color: TEAM[t].text }}>{t === 'blue' ? blueShown : redShown}%</div>
                <div style={{ marginTop: 8, fontSize: 16, fontWeight: 700, color: C.text }}>{st.avg.toFixed(1)} correct each <span style={{ fontWeight: 600, color: C.muted }}>· {plural(st.count, 'player')} · {st.correct} correct</span></div>
              </div>
            );
          })}
          <div style={{ order: 1, paddingBottom: 10, fontSize: 15, fontWeight: 800, letterSpacing: 1, color: C.muted }}>VS</div>
        </div>
        <div style={{ marginTop: 30 }}><Rope bluePct={bluePct} /></div>
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 10 }}>
          <div role="status" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '8px 16px', borderRadius: 9999, background: leader ? (leader === 'blue' ? '#EFF4FF' : '#FFF1F1') : C.tint, border: `1px solid ${leader ? TEAM[leader].line : C.line}`, fontSize: 17, fontWeight: 800, color: leader ? TEAM[leader].text : C.sub }}>
            {leader && <Svg s={16} c={TEAM[leader].text} w={2.8}><path d={leader === 'blue' ? 'M19 12H5M11 6l-6 6 6 6' : 'M5 12h14M13 6l6 6-6 6'} /></Svg>}
            {leader ? `${TEAM[leader].name} is ahead by ${Math.abs(blueShown - redShown)}%` : 'The teams are level'}
          </div>
        </div>
      </section>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 24, padding: '8px 40px 40px' }}>{teamList('blue')}{teamList('red')}</div>
    </>)}{countdownOverlay}{confirmDialog}{bigCodeOverlay}</>;
  }

  const shownRows = topFive ? ranked.slice(0, 5) : ranked;
  const segment = (on: boolean, label: string, onClick: () => void) => (
    <button role="radio" aria-checked={on} onClick={onClick} style={{ height: 36, padding: '0 16px', border: 'none', borderRadius: 9, background: on ? '#fff' : 'transparent', color: on ? C.ink : C.muted, boxShadow: on ? '0 1px 3px rgba(15,23,42,0.15)' : 'none', fontSize: 15, fontWeight: 800, cursor: 'pointer' }}>{label}</button>
  );
  const cols = '56px minmax(0, 1fr) 200px 92px 76px 104px';
  return <>{shell(<>
    {topBar(<>{liveBadge}{quizName(session.quiz_id)}<span style={{ fontSize: 15, color: C.muted }}>{settingsText(session)}</span></>, endButton)}
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 28, padding: '28px 32px 36px', alignItems: 'flex-start' }}>
      <aside aria-label="Game status" style={{ flex: '1 1 250px', maxWidth: 280, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ padding: 22, borderRadius: 20, background: '#F6F8FB', border: `1px solid ${C.line}` }}>
          <Caps>Finished</Caps>
          <div style={{ marginTop: 6, display: 'flex', alignItems: 'baseline', gap: 6 }}><span style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 46, lineHeight: 1 }}>{doneCount}</span><span style={{ fontSize: 18, fontWeight: 700, color: C.muted }}>of {players.length}</span></div>
          <div style={{ marginTop: 14 }}><Bar pct={pctOf(doneCount, players.length)} color={C.green} h={10} /></div>
          <div style={{ marginTop: 10, fontSize: 14, color: C.muted }}>{stillPlaying > 0 ? `${plural(stillPlaying, 'student')} still answering` : 'Everyone has finished'}</div>
        </div>
        <div style={{ padding: 22, borderRadius: 20, background: C.ink, color: '#fff', textAlign: 'center' }}>
          <Caps c="#94A3B8">Join late</Caps>
          <div style={{ marginTop: 6, fontSize: 15, color: '#CBD5E1' }}>{JOIN_HOST}</div>
          <div style={{ marginTop: 4, fontFamily: HEAD, fontWeight: 600, fontSize: 40, letterSpacing: 6 }}>{session.pin_code}</div>
          <button onClick={() => setBigCode(true)} aria-label="Show the code full screen" style={{ margin: '12px auto 0', display: 'block', padding: 10, borderRadius: 14, background: '#fff', border: 'none', cursor: 'zoom-in' }}>{qr(112)}</button>
        </div>
      </aside>

      <section aria-label="Leaderboard" style={{ flex: '999 1 600px', minWidth: 0, overflowX: 'auto' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 28 }}>Leaderboard</h2>
            <div style={{ marginTop: 2, fontSize: 14, color: C.muted }}>Correct answers, then points, then time</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 14, fontWeight: 800, color: C.muted }}>On the board</span>
            <div role="radiogroup" aria-label="Who is shown on the board" style={{ display: 'inline-flex', padding: 4, borderRadius: 12, background: C.soft }}>
              {segment(!topFive, 'Everyone', () => chooseTopFive(false))}{segment(topFive, 'Top 5 only', () => chooseTopFive(true))}
            </div>
          </div>
        </div>
        <div style={{ minWidth: 640 }}>
          <div style={{ display: 'grid', gridTemplateColumns: cols, alignItems: 'center', columnGap: 14, padding: '0 18px 10px', fontSize: 13, fontWeight: 800, letterSpacing: '0.6px', textTransform: 'uppercase', color: C.muted }}>
            <span>Rank</span><span>Student</span><span>Progress</span><span style={{ textAlign: 'right' }}>Correct</span><span style={{ textAlign: 'right' }}>Time</span><span style={{ textAlign: 'right' }}>Points</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {shownRows.map((p, i) => {
              const pr = progressLabel(p);
              const m = MEDALS[i];
              const total = Number(p.total_questions) || quizLength;
              return (
                <div key={p.id} style={{ display: 'grid', gridTemplateColumns: cols, alignItems: 'center', columnGap: 14, padding: '12px 18px', borderRadius: 16, background: i === 0 ? C.amberTint : '#fff', border: `1px solid ${i === 0 ? '#FCD34D' : C.line}` }}>
                  <span style={{ width: 38, height: 38, borderRadius: '50%', background: m ? m[0] : '#F1F4F8', color: m ? m[1] : C.text, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontFamily: HEAD, fontWeight: 600, fontSize: 18 }}>{i + 1}</span>
                  <span title={p.nickname} style={{ minWidth: 0, fontSize: 20, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.nickname}</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ flex: 1 }}><Bar pct={pr.pct} color={pr.done ? C.green : C.amber} /></span>
                    <span style={{ width: 54, fontSize: 14, fontWeight: 800, color: pr.done ? C.greenText : C.text, textAlign: 'right' }}>{pr.text}</span>
                  </span>
                  <span style={{ textAlign: 'right', fontSize: 18, fontWeight: 800, color: C.greenText }}>{Number(p.correct_answers) || 0}{total ? `/${total}` : ''}</span>
                  <span style={{ textAlign: 'right', fontSize: 16, fontWeight: 700, color: C.muted }}>{formatTime(p.total_time)}</span>
                  <span style={{ textAlign: 'right', fontFamily: HEAD, fontWeight: 600, fontSize: 22 }}>{num(p.score)}</span>
                </div>
              );
            })}
            {players.length === 0 && <div style={{ padding: 24, color: C.muted }}>No players yet.</div>}
          </div>
          {topFive && ranked.length > 5 && (
            <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 14, padding: '16px 18px', borderRadius: 16, border: '2px dashed #E2E7EE', color: C.text }}>
              <Svg s={22} c={C.muted} w={2.2}><rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2" /></Svg>
              <span style={{ fontSize: 17 }}><b style={{ color: C.ink }}>{ranked.length - 5} more {ranked.length - 5 === 1 ? 'student is' : 'students are'} playing.</b> Each student sees their own place on their phone when they finish.</span>
            </div>
          )}
        </div>
      </section>
    </div>
  </>)}{countdownOverlay}{confirmDialog}{bigCodeOverlay}</>;
};