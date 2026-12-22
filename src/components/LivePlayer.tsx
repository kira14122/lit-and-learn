import React, { useState, useEffect, useMemo, useRef } from 'react';
import { getSupabaseClient } from '../supabaseClient';
import { client } from '../sanityClient';

const SAVED_KEY = 'litnlearn_live_player';   // remembers PIN + nickname on this phone
const POLL_MS = 5000;                        // safety net if a live update is missed
const COUNTDOWN_MS = 3500;                   // the teacher's 3, 2, 1 (LiveArena.tsx)

type Key = 'A' | 'B' | 'C';

// ── Look ─────────────────────────────────────────────────────────────────────
const HEAD = "'Fredoka', sans-serif";
const BODY = "'Nunito', system-ui, -apple-system, sans-serif";
const C = {
  ink: '#0F172A', sub: '#334155', text: '#475569', muted: '#64748B', line: '#E5E9F0', bg: '#F4F6FA',
  amber: '#F59E0B', amberText: '#B45309', indigo: '#4F46E5', green: '#059669', greenText: '#047857', danger: '#B91C1C',
};
const TEAM = {
  blue: { main: '#2563EB', text: '#1D4ED8', bg: '#EFF4FF', line: '#D6E2FF', name: 'Blue' },
  red:  { main: '#E5484D', text: '#C2333A', bg: '#FFF3F3', line: '#FBD3D3', name: 'Red' },
};
const KEY_TONES: Record<Key, [string, string]> = { A: ['#EEF2FF', '#4338CA'], B: ['#FFF4E5', '#B45309'], C: ['#ECFDF5', '#047857'] };
const CSS = `
@keyframes lp-dot{0%,80%,100%{transform:translateY(0);opacity:.4}40%{transform:translateY(-5px);opacity:1}}
@keyframes lp-count{0%{transform:scale(.7);opacity:0}60%{transform:scale(1.06);opacity:1}100%{transform:scale(1)}}
@keyframes lp-up{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}
@keyframes lp-spin{to{transform:rotate(360deg)}}
.lp-root,.lp-page{min-height:100vh;min-height:100dvh}
.lp-root button,.lp-root input{font-family:inherit}
.lp-root button:focus-visible,.lp-root input:focus-visible{outline:3px solid #F59E0B;outline-offset:2px}
@media (prefers-reduced-motion: reduce){.lp-root *{animation:none !important;transition:none !important}}
`;

// ─── FIX 4: Deterministic question order ──────────────────────────────────────
// hashSeed + mulberry32 + Fisher-Yates give a uniform shuffle fully determined by
// (session id + nickname). The same player always gets the same order, on any
// device, for the life of the session, so a rejoin resumes the right question.
const hashSeed = (str: string): number => {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
};

const mulberry32 = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const seededShuffle = (arr: any[], seed: number): any[] => {
  const rand = mulberry32(seed);
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i]; out[i] = out[j]; out[j] = tmp;
  }
  return out;
};

// ─── FIX 5: Writes are not fire-and-forget ────────────────────────────────────
// Three attempts with backoff. finished_at is written exactly once, so a single
// dropped request would otherwise lose the DONE state for good.
const runWrite = async (fn: () => any, attempts = 3): Promise<boolean> => {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fn();
      if (!res || !res.error) return true;
    } catch { /* network throw — fall through and retry */ }
    if (i < attempts - 1) await new Promise(r => setTimeout(r, 400 * (i + 1)));
  }
  return false;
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

// Teams by join order: 1st Blue, 2nd Red, 3rd Blue... The teacher's screen uses
// the same rule (LiveArena.tsx), so the phone and the board always agree.
const teamByJoinOrder = (rows: { id: any; created_at?: string | null }[], myId: string): 'blue' | 'red' | null => {
  const i = byJoinOrder(rows).findIndex(r => String(r.id) === String(myId));
  return i === -1 ? null : i % 2 === 0 ? 'blue' : 'red';
};

// Same ranking as the board (LiveArena.tsx): correct answers, then points, then time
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

const ordinal = (n: number) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] || 'th';
  return `${n}${s}`;
};
const formatTime = (ms: number) => {
  const s = Math.round(ms / 1000), m = Math.floor(s / 60), rem = s % 60;
  return m > 0 ? `${m}m ${String(rem).padStart(2, '0')}s` : `${rem}s`;
};
const num = (n: number) => (Number(n) || 0).toLocaleString('en-US');
const answersOff = (e: any) => e && (e.code === 'PGRST205' || e.code === '42P01' || e.code === '42501');

const loadSaved = (): { pin: string; nickname: string } | null => {
  try { const v = JSON.parse(localStorage.getItem(SAVED_KEY) || 'null'); return v && v.pin && v.nickname ? v : null; }
  catch { return null; }
};
const save = (pin: string, nickname: string) => { try { localStorage.setItem(SAVED_KEY, JSON.stringify({ pin, nickname })); } catch { /* private mode */ } };
const forget = () => { try { localStorage.removeItem(SAVED_KEY); } catch { /* ignore */ } };

// ── Small pieces ─────────────────────────────────────────────────────────────
const Svg: React.FC<{ s?: number; c?: string; w?: number; children: React.ReactNode }> = ({ s = 20, c = 'currentColor', w = 2.4, children }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const Arrow = ({ c = '#fff' }: { c?: string }) => <Svg s={18} c={c} w={2.6}><path d="M5 12h14M13 6l6 6-6 6" /></Svg>;
const Caps: React.FC<{ children: React.ReactNode; c?: string }> = ({ children, c = C.muted }) => (
  <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: '0.6px', textTransform: 'uppercase', color: c }}>{children}</div>
);
const bigBtn: React.CSSProperties = { width: '100%', height: 60, border: 'none', borderRadius: 18, background: C.ink, color: '#fff', fontFamily: HEAD, fontWeight: 600, fontSize: 21, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 10, touchAction: 'manipulation' };
const linkBtn: React.CSSProperties = { height: 48, padding: '0 20px', border: 'none', background: 'none', color: C.text, fontSize: 16, fontWeight: 800, cursor: 'pointer' };
const Dots = ({ c }: { c: string }) => (
  <span aria-hidden="true" style={{ display: 'inline-flex', gap: 5 }}>
    {[0, 0.15, 0.3].map(d => <span key={d} style={{ width: 8, height: 8, borderRadius: '50%', background: c, animation: `lp-dot 1.2s ease-in-out ${d}s infinite` }} />)}
  </span>
);

export const LivePlayer: React.FC = () => {
  const [pin, setPin] = useState('');
  const [pinFromQr, setPinFromQr] = useState(false);
  const [pinFocus, setPinFocus] = useState(false);
  const [nickname, setNickname] = useState('');
  const [session, setSession] = useState<any | null>(null);
  const [participantId, setParticipantId] = useState<string | null>(null);
  const [team, setTeam] = useState<'blue' | 'red' | null>(null);

  const [error, setError] = useState('');
  const [isJoining, setIsJoining] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [nameTaken, setNameTaken] = useState<{ pin: string; nickname: string } | null>(null);
  const [removed, setRemoved] = useState(false);
  const [moving, setMoving] = useState(false);
  const [moved, setMoved] = useState(false);
  const [netTrouble, setNetTrouble] = useState(false);
  const [started, setStarted] = useState(false);   // this game was started (not a lobby that was closed)

  const [questions, setQuestions] = useState<any[]>([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [isFinished, setIsFinished] = useState(false);
  const [isLoadingQuestions, setIsLoadingQuestions] = useState(false);
  const [correctCount, setCorrectCount] = useState<number>(0);
  const [place, setPlace] = useState<{ n: number; of: number; blue: number; red: number } | null>(null);

  const [feedbackState, setFeedbackState] = useState<{ isCorrect: boolean; selectedKey: string | null; timedOut: boolean; gain: number } | null>(null);
  const [timer, setTimer] = useState<{ i: number; left: number | null }>({ i: -1, left: null });
  const [totalTimeMs, setTotalTimeMs] = useState<number>(0);
  const [, setTick] = useState(0);

  const answeredRef = useRef<number>(-1);                                          // question index already answered
  const pendingRef = useRef<{ id: string; update: Record<string, any> } | null>(null);   // newest totals not yet saved
  const sendingRef = useRef(false);
  const answersRef = useRef<any[]>([]);                                             // answers not yet saved
  const answersSendingRef = useRef(false);
  const answersOffRef = useRef(false);
  const loadingRef = useRef<string | null>(null);                                  // game whose quiz is loading
  const movingRef = useRef(false);
  const questionStartRef = useRef<number>(Date.now());
  const sessionIdRef = useRef<string | null>(null);
  sessionIdRef.current = session?.id ?? null;
  // Nickname used to seed the shuffle, frozen at join time so later edits to the
  // input field can never change a player's question order mid-game.
  const seedNameRef = useRef<string>('');

  const gameEnded = session?.status === 'finished';

  useEffect(() => {
    if (document.getElementById('la-fonts')) return;
    const l = document.createElement('link');
    l.id = 'la-fonts'; l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600&family=Nunito:wght@400;600;700;800&display=swap';
    document.head.appendChild(l);
  }, []);

  // Everything about one game, back to the start (used when moving to the next quiz)
  const resetGame = () => {
    setQuestions([]); setCurrentQuestionIndex(0); setScore(0); setCorrectCount(0); setTotalTimeMs(0);
    setIsFinished(false); setFeedbackState(null); setTimer({ i: -1, left: null }); setPlace(null); setStarted(false);
    answeredRef.current = -1; loadingRef.current = null;
  };

  // ── PIN from the QR code, and the PIN + nickname saved on this phone ────────
  // A student who reloads the page, or whose iPhone dropped the page, is put
  // straight back into their game without typing anything.
  useEffect(() => {
    const pinFromUrl = (new URLSearchParams(window.location.search).get('pin') || '').replace(/\D/g, '').slice(0, 4);
    const saved = loadSaved();
    if (pinFromUrl) { setPin(pinFromUrl); setPinFromQr(true); }
    if (saved) setNickname(saved.nickname);   // a new game still remembers their name
    if (saved && (!pinFromUrl || pinFromUrl === saved.pin)) {
      setPin(saved.pin);
      setNickname(saved.nickname);
      setIsReconnecting(true);
      joinGame(saved.pin, saved.nickname, true)
        .then(ok => { if (!ok && !pinFromUrl) setPin(''); })
        .finally(() => setIsReconnecting(false));
    }
  }, []);

  // ── Hear when the teacher starts or ends the game ──────────────────────────
  useEffect(() => {
    if (!session?.id) return;
    const supabase = getSupabaseClient('');
    const channel = supabase.channel(`session_${session.id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'live_sessions', filter: `id=eq.${session.id}` }, (payload: any) => {
        setSession((prev: any) => prev && prev.id === payload.new.id ? { ...prev, ...payload.new } : prev);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [session?.id]);

  // Nothing waiting to be saved and the last request worked: hide "Reconnecting"
  const settle = () => { if (!pendingRef.current && !answersRef.current.length) setNetTrouble(false); };

  // Safety net: a locked iPhone drops the live connection, so also check every
  // few seconds, and straight away when the student comes back to the page.
  // It also notices when the teacher removed this player, and when the teacher
  // chose the next quiz for the same players.
  useEffect(() => {
    if (!session?.id) return;
    const sid = session.id;
    const teamGame = session.game_mode !== 'standard';
    const check = async () => {
      try {
        const supabase = getSupabaseClient('');
        const { data, error: e1 } = await supabase.from('live_sessions').select('*').eq('id', sid).limit(1);
        if (e1) throw e1;
        const fresh = data && data[0];
        if (fresh) {
          setSession((prev: any) => prev && prev.id === sid && (prev.status !== fresh.status || prev.started_at !== fresh.started_at || prev.next_session_id !== fresh.next_session_id) ? { ...prev, ...fresh } : prev);
          if (fresh.status === 'finished' && fresh.next_session_id) moveToNext(fresh.next_session_id);
        }
        if (participantId) {
          const { data: me, error: e2 } = await supabase.from('live_participants').select('id').eq('id', participantId).limit(1);
          if (e2) throw e2;
          if (me && me.length === 0 && sessionIdRef.current === sid && fresh?.status !== 'finished') { onRemoved(); return; }
          if (teamGame && fresh?.status !== 'finished') refreshTeam(sid, participantId);
        }
        settle();
      } catch { setNetTrouble(true); }
    };
    const id = window.setInterval(check, POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    const onOffline = () => setNetTrouble(true);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', check);
    window.addEventListener('offline', onOffline);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('online', check); window.removeEventListener('offline', onOffline); };
  }, [session?.id, participantId]);

  useEffect(() => { if (session?.status === 'active') setStarted(true); }, [session?.status, session?.id]);

  // When the game starts, everyone has joined: check the team one more time
  useEffect(() => {
    if (session?.status === 'active' && participantId && session.game_mode !== 'standard') refreshTeam(session.id, participantId);
  }, [session?.status, participantId]);

  // The teacher chose the next quiz: move this phone there with the same name
  useEffect(() => {
    if (session?.status === 'finished' && session.next_session_id) moveToNext(session.next_session_id);
  }, [session?.status, session?.next_session_id]);

  const moveToNext = async (nextId: string) => {
    if (movingRef.current || removed) return;
    movingRef.current = true;
    try {
      const supabase = getSupabaseClient('');
      const { data } = await supabase.from('live_sessions').select('*').eq('id', nextId).limit(1);
      const next = data && data[0];
      if (!next || next.status === 'finished') { setMoving(false); return; }
      setMoving(true);
      resetGame();
      // Same student, same name as in the last game: no "Someone called ... is already in this game" question
      const ok = await joinGame(next.pin_code, nickname, true, true);
      if (ok) { setMoved(true); setMoving(false); }   // if not, the next check tries again
    } catch { /* the next check tries again */ }
    finally { movingRef.current = false; }
  };

  const onRemoved = () => {
    forget();                                 // a reload must not put the removed name back
    pendingRef.current = null; answersRef.current = [];
    resetGame();
    setParticipantId(null); setSession(null); setRemoved(true);
  };

  // ── Load the questions as soon as the student is in ────────────────────────
  // (while waiting, so the game can start straight away)
  useEffect(() => {
    if (!session || (session.status !== 'active' && session.status !== 'waiting') || questions.length > 0 || loadingRef.current === session.id) return;
    const sid = session.id;
    loadingRef.current = sid;
    setIsLoadingQuestions(true);
    setError('');

    // FIX 1: exact title match. FIX 11: the title is a query parameter, so quotes
    // or apostrophes in a title can't break the query.
    const query = `*[_type == "practiceBank" && title == $title][0]`;
    const params = { title: session.quiz_id };
    // FIX 10: one automatic retry for a dropped request (phones on mobile data).
    const fetchTopic = () => client.fetch(query, params).catch(() =>
      new Promise(r => setTimeout(r, 1200)).then(() => client.fetch(query, params)));

    fetchTopic().then((topic: any) => {
      if (sessionIdRef.current !== sid) return;   // moved on to another game meanwhile
      if (topic && typeof topic.bulkData === 'string' && topic.bulkData.trim() !== '') {
        // Read the quiz the same way the teacher's screen does (LiveArena.tsx):
        // "no" is the question's place in the quiz, "key" its text without
        // punctuation, so the teacher can match each saved answer to its question.
        const rows = topic.bulkData.replace(/\r/g, '').split('\n').filter((row: string) => row.trim() !== '');
        const uniqueQuestions: any[] = [];
        const seen = new Set<string>();
        rows.forEach((row: string) => {
          const cols = row.split('\t').map((c: string) => c.trim());
          if (cols.length < 5 || cols[0] === '' || cols[0].toLowerCase() === 'question') return;
          const key = cols[0].toLowerCase().replace(/[^a-z0-9]/g, '');
          if (seen.has(key)) return;
          seen.add(key);
          const answer = cols[4].toUpperCase().replace(/[^ABC]/g, '');
          const options = { A: cols[1], B: cols[2], C: cols[3] } as Record<string, string>;
          uniqueQuestions.push({
            no: uniqueQuestions.length + 1, key,
            question: cols[0], options, correctAnswer: answer,
            explanation: cols[5] || (options[answer] ? `The correct answer is "${options[answer]}".` : `The correct answer is ${answer}.`),
          });
        });

        if (uniqueQuestions.length > 0) {
          // Individual: each player gets their own fixed order (FIX 4).
          // Teams: everyone gets the same order, so teammates can talk about it.
          const deck = session.game_mode === 'standard'
            ? seededShuffle(uniqueQuestions, hashSeed(`${session.id}:${seedNameRef.current || nickname.trim().toLowerCase()}`))
            : uniqueQuestions;
          setQuestions(deck);
          // Lets the teacher see the number of questions before the first answer
          if (participantId) {
            const supabase = getSupabaseClient('');
            runWrite(() => supabase.from('live_participants').update({ total_questions: deck.length }).eq('id', participantId));
          }
        } else { setError("Found the quiz, but couldn't read its questions."); }
      } else { setError('Quiz not found. Tell your teacher.'); }
    }).catch((err: any) => {
      if (sessionIdRef.current !== sid) return;
      console.error('Live Arena quiz load failed:', err, 'quiz_id:', session.quiz_id);
      const status = err?.statusCode ? ` (${err.statusCode})` : '';
      const detail = err?.details?.description || err?.message || String(err);
      setError(`Could not load the quiz${status}: ${detail}`);
    }).finally(() => { if (loadingRef.current === sid) { setIsLoadingQuestions(false); loadingRef.current = null; } });
  }, [session?.status, session?.id, participantId]);

  // ── Countdown: the teacher's 3, 2, 1 ───────────────────────────────────────
  // Never longer than the countdown itself, even if this phone's clock is behind,
  // and none at all for a student who joins after the start.
  const countdownEnd = useMemo(() => {
    if (session?.status !== 'active' || !session.started_at) return 0;
    return Math.min(Date.parse(session.started_at), Date.now() + COUNTDOWN_MS + 300);
  }, [session?.id, session?.status, session?.started_at]);
  const counting = countdownEnd > Date.now();
  useEffect(() => {
    if (!counting) return;
    const id = window.setInterval(() => { setTick(t => t + 1); if (Date.now() >= countdownEnd) window.clearInterval(id); }, 100);
    return () => window.clearInterval(id);
  }, [countdownEnd, counting]);

  // ── Timer ──────────────────────────────────────────────────────────────────
  // Counted from the start time rather than tick by tick: when an iPhone locks,
  // ticks stop, but the clock keeps going, so the time is right when it wakes.
  useEffect(() => {
    if (session?.status !== 'active' || counting || questions.length === 0 || isFinished || feedbackState) return;
    const start = Date.now();
    questionStartRef.current = start;
    const i = currentQuestionIndex;
    if (session.time_limit == null) { setTimer({ i, left: null }); return; }
    const limit = Number(session.time_limit);
    const tick = () => {
      const left = Math.max(0, limit - Math.floor((Date.now() - start) / 1000));
      setTimer(prev => prev.i === i && prev.left === left ? prev : { i, left });
    };
    tick();
    const id = window.setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, [currentQuestionIndex, questions.length, session?.status, counting, isFinished, !!feedbackState, session?.time_limit]);

  // Time's up only for the question the clock was counting
  const timeLeft = timer.i === currentQuestionIndex ? timer.left : null;
  useEffect(() => {
    if (timer.i === currentQuestionIndex && timer.left === 0 && session?.status === 'active' && !isFinished && !feedbackState) handleAnswer(null);
  }, [timer, currentQuestionIndex, session?.status, isFinished, !!feedbackState]);

  // FIX 6: a player who rejoins having answered every question lands past the end
  // of the deck. Send them to the finished screen instead.
  useEffect(() => {
    if (questions.length > 0 && !isFinished && currentQuestionIndex >= questions.length) setIsFinished(true);
  }, [questions.length, currentQuestionIndex, isFinished]);

  // FIX 5: finished_at is stamped by an effect: idempotent (never overwrites an
  // earlier stamp), retried, and tried again when the phone comes back online.
  useEffect(() => {
    if (!isFinished || !participantId) return;
    let cancelled = false;
    const stamp = async () => {
      if (cancelled) return;
      const supabase = getSupabaseClient('');
      await runWrite(() => supabase.from('live_participants')
        .update({ finished_at: new Date().toISOString() })
        .eq('id', participantId).is('finished_at', null));
    };
    stamp();
    window.addEventListener('online', stamp);
    return () => { cancelled = true; window.removeEventListener('online', stamp); };
  }, [isFinished, participantId]);

  // Saves the newest totals. Totals (not "add 1"), so sending the newest one is
  // always correct, and an older save can never land after a newer one. Each
  // save carries its own player id, so it can't land on the next game's row.
  const sendLatest = async () => {
    if (sendingRef.current) return;
    sendingRef.current = true;
    try {
      while (pendingRef.current) {
        const item = pendingRef.current;
        const supabase = getSupabaseClient('');
        const ok = await runWrite(() => supabase.from('live_participants').update(item.update).eq('id', item.id));
        if (!ok) { setNetTrouble(true); break; }            // keep it; try again later
        if (pendingRef.current === item) pendingRef.current = null;
      }
      settle();
    } finally { sendingRef.current = false; }
  };

  // Saves each answer (for the teacher's "hardest questions"). Saving the same
  // answer twice is harmless: the database keeps the first one.
  const sendAnswers = async () => {
    if (answersSendingRef.current || answersOffRef.current) return;
    answersSendingRef.current = true;
    try {
      while (answersRef.current.length && !answersOffRef.current) {
        const batch = answersRef.current.slice(0, 50);
        let res: any;
        try { res = await getSupabaseClient('').from('live_answers').upsert(batch, { onConflict: 'participant_id,question_no', ignoreDuplicates: true }); }
        catch (e) { res = { error: e }; }
        const err = res?.error;
        if (err && answersOff(err)) { answersOffRef.current = true; answersRef.current = []; break; }   // SQL update not run yet
        if (err && err.code !== '23503') { setNetTrouble(true); break; }                                  // try again later
        answersRef.current = answersRef.current.filter(a => !batch.includes(a));                           // saved (or player removed)
      }
      settle();
    } finally { answersSendingRef.current = false; }
  };

  useEffect(() => {
    const retry = () => {
      if (document.visibilityState === 'hidden') return;
      if (pendingRef.current) sendLatest();
      if (answersRef.current.length) sendAnswers();
    };
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', retry);
    const id = window.setInterval(retry, POLL_MS);
    return () => { window.removeEventListener('online', retry); document.removeEventListener('visibilitychange', retry); window.clearInterval(id); };
  }, []);

  // The student's place in the class (and the teams' strength) once they finish
  useEffect(() => {
    if (!session?.id || !participantId || !(isFinished || gameEnded)) return;
    const sid = session.id, me = participantId;
    const look = async () => {
      try {
        const { data } = await getSupabaseClient('').from('live_participants').select('id, nickname, score, correct_answers, total_time, created_at').eq('session_id', sid);
        if (!data || !data.length || sessionIdRef.current !== sid) return;
        const ranked = rankPlayers(data);
        const n = ranked.findIndex((p: any) => String(p.id) === String(me)) + 1;
        const order = byJoinOrder(data);
        const avg = (side: number) => { const m = order.filter((_, i) => i % 2 === side); return m.length ? m.reduce((s, p: any) => s + (Number(p.correct_answers) || 0), 0) / m.length : 0; };
        const b = avg(0), r = avg(1);
        const blue = b + r === 0 ? 50 : Math.round((b / (b + r)) * 100);
        if (n > 0) setPlace({ n, of: data.length, blue, red: 100 - blue });
      } catch { /* the next look tries again */ }
    };
    look();
    const id = window.setInterval(look, POLL_MS);
    return () => window.clearInterval(id);
  }, [session?.id, participantId, isFinished, gameEnded]);

  // Works out this phone's team from the join order, and saves it to the row so
  // the database matches what the board shows.
  const refreshTeam = async (sessionId: string, myId: string) => {
    try {
      const supabase = getSupabaseClient('');
      const { data } = await supabase.from('live_participants').select('id, created_at, team').eq('session_id', sessionId);
      if (!data) return;
      const t = teamByJoinOrder(data, myId);
      if (!t) return;
      setTeam(t);
      const mine = data.find((r: any) => String(r.id) === String(myId));
      if (mine && mine.team !== t) runWrite(() => supabase.from('live_participants').update({ team: t }).eq('id', myId));
    } catch { /* the next check will try again */ }
  };

  // FIX 7: restore position together with the counters, so a rejoin never
  // replays the quiz on top of the old score. Every mode now resumes the
  // player's own position.
  const resumePlayer = (player: any) => {
    setParticipantId(player.id);
    setTeam(player.team);
    setScore(player.score || 0);
    setCorrectCount(Number(player.correct_answers) || 0);
    setTotalTimeMs(player.total_time ? Number(player.total_time) * 1000 : 0);
    setCurrentQuestionIndex(Number(player.answered_count) || 0);
    answeredRef.current = (Number(player.answered_count) || 0) - 1;
  };

  const findPlayer = async (supabase: any, sessionId: string, name: string) => {
    // FIX 8: an ordered .limit(1) cannot fail when two rows match.
    const { data, error: lookupError } = await supabase.from('live_participants').select('*')
      .eq('session_id', sessionId).ilike('nickname', name)
      .order('created_at', { ascending: true }).limit(1);
    if (lookupError) throw lookupError;
    return data && data.length > 0 ? data[0] : null;
  };

  const joinGame = async (pinValue: string, nameValue: string, silent = false, confirmedSame = false): Promise<boolean> => {
    setError('');
    setIsJoining(true);
    try {
      const supabase = getSupabaseClient('');
      const cleanNickname = nameValue.trim();
      const cleanPin = pinValue.trim();
      if (!cleanPin) throw new Error('Please enter the game PIN.');
      if (!cleanNickname) throw new Error('Please enter your name.');
      seedNameRef.current = cleanNickname.toLowerCase();

      // FIX 2: only the newest session with this PIN from the last 24 hours.
      const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { data: sessionRows, error: sessionError } = await supabase.from('live_sessions').select('*')
        .eq('pin_code', cleanPin).in('status', ['waiting', 'active']).gte('created_at', cutoff)
        .order('created_at', { ascending: false }).limit(1);
      const sessionData = sessionRows && sessionRows[0];
      if (sessionError || !sessionData) throw new Error('That PIN is not right, or the game has ended.');

      // FIX 3: the rejoin check looks only at this session.
      const existingPlayer = await findPlayer(supabase, sessionData.id, cleanNickname);
      // The name is already in this game. If this phone joined with it, it's a
      // rejoin. If not, it may be the same student on another phone, or a
      // different student with the same name: ask, instead of sharing one score.
      const savedHere = loadSaved();
      const isThisPhone = !!savedHere && savedHere.pin === cleanPin && savedHere.nickname.toLowerCase() === cleanNickname.toLowerCase();
      if (existingPlayer && !isThisPhone && !confirmedSame) {
        setNameTaken({ pin: cleanPin, nickname: cleanNickname });
        return false;
      }
      if (existingPlayer) {
        resumePlayer(existingPlayer);
      } else {
        // A first guess only: the real team comes from the join order (refreshTeam below)
        const assignedTeam = 'blue';

        const { data: participantData, error: participantError } = await supabase.from('live_participants')
          .insert([{ session_id: sessionData.id, nickname: cleanNickname, team: assignedTeam, answered_count: 0 }])
          .select().single();

        if (participantError) {
          // FIX 9: two taps on Join over a slow connection. The unique index makes
          // the second insert fail with 23505; adopt the row that won.
          if (participantError.code === '23505') {
            const winner = await findPlayer(supabase, sessionData.id, cleanNickname);
            if (winner) resumePlayer(winner); else throw participantError;
          } else { throw participantError; }
        } else {
          setParticipantId(participantData.id);
          setTeam(assignedTeam);
          setCurrentQuestionIndex(0);
        }
      }

      const myRow = existingPlayer || (await findPlayer(supabase, sessionData.id, cleanNickname));
      if (myRow) await refreshTeam(sessionData.id, myRow.id);

      save(cleanPin, cleanNickname);
      setNickname(cleanNickname);
      setNameTaken(null);
      setRemoved(false);
      setSession(sessionData);
      return true;
    } catch (err: any) {
      // A silent rejoin that fails (old game) just leaves the name filled in
      if (!silent) setError(err.message || 'Could not join the game.');
      return false;
    } finally { setIsJoining(false); }
  };

  const handleJoin = (e: React.FormEvent) => { e.preventDefault(); joinGame(pin, nickname); };

  const handleAnswer = (selectedKey: string | null) => {
    // One answer per question. This guard is cleared by moving on, never by the
    // network, so a slow save can't block the next question.
    if (answeredRef.current === currentQuestionIndex || isFinished || feedbackState || gameEnded || counting) return;
    const currentQ = questions[currentQuestionIndex];
    if (!currentQ || !participantId) return;
    answeredRef.current = currentQuestionIndex;

    const isCorrect = selectedKey !== null && selectedKey === currentQ.correctAnswer;

    // answered_count comes from the position in the deck, so it only goes up and
    // can never pass the number of questions; correct_answers is capped too.
    const newAnsweredCount = Math.min(currentQuestionIndex + 1, questions.length);
    const newCorrectCount = Math.min(isCorrect ? correctCount + 1 : correctCount, questions.length);
    if (isCorrect) setCorrectCount(newCorrectCount);

    const maxTimeMs = session?.time_limit ? session.time_limit * 1000 : null;
    const timeTakenMs = selectedKey === null ? (maxTimeMs || 20000) : Math.min(Date.now() - questionStartRef.current, maxTimeMs || Infinity);
    const newTotalTimeMs = totalTimeMs + timeTakenMs;
    setTotalTimeMs(newTotalTimeMs);

    let gain = 0;
    if (isCorrect) gain = maxTimeMs ? 100 + Math.floor(100 * (1 - Math.min(timeTakenMs / maxTimeMs, 1))) : 100;
    const newScore = score + gain;
    if (gain) setScore(newScore);
    setFeedbackState({ isCorrect, selectedKey, timedOut: selectedKey === null, gain });

    pendingRef.current = {
      id: participantId,
      update: {
        score: newScore,
        total_time: parseFloat((newTotalTimeMs / 1000).toFixed(1)),
        correct_answers: newCorrectCount,
        answered_count: newAnsweredCount,
        total_questions: questions.length,
      },
    };
    sendLatest();

    answersRef.current.push({
      session_id: session.id, participant_id: participantId,
      question_no: currentQ.no, question_key: currentQ.key,
      chosen: selectedKey, is_correct: isCorrect, time_ms: Math.round(timeTakenMs),
    });
    sendAnswers();
  };

  const handleNextQuestion = () => {
    setFeedbackState(null);
    if (currentQuestionIndex + 1 < questions.length) setCurrentQuestionIndex(currentQuestionIndex + 1);
    else setIsFinished(true);   // the finished_at write lives in the retrying effect above
  };

  const leave = () => {
    forget();
    window.location.href = window.location.pathname;
  };

  const joinAgain = () => { setRemoved(false); joinGame(pin, nickname); };

  // ── Look for this game ─────────────────────────────────────────────────────
  const teamMode = !!session && session.game_mode !== 'standard';
  const tm = teamMode && team ? TEAM[team] : null;
  const q = questions[currentQuestionIndex];
  const isLast = currentQuestionIndex + 1 >= questions.length;
  const total = questions.length;
  const first = (nickname.trim().charAt(0) || '?').toUpperCase();

  const teamStrip = tm && !gameEnded && (
    <div style={{ height: 48, flexShrink: 0, background: tm.main, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontFamily: HEAD, fontWeight: 600, fontSize: 18, letterSpacing: '0.4px', position: 'sticky', top: 0, zIndex: 5 }}>
      <span style={{ width: 12, height: 12, borderRadius: 4, background: '#fff' }} />Team {tm.name}
    </div>
  );
  const reconnecting = netTrouble && session && (
    <div role="status" style={{ margin: '14px 18px 0', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 16, background: '#FFF7E6', border: '1px solid #FCD9A0' }}>
      <span aria-hidden="true" style={{ width: 20, height: 20, flexShrink: 0, borderRadius: '50%', border: '3px solid #FCD9A0', borderTopColor: C.amberText, boxSizing: 'border-box', animation: 'lp-spin .9s linear infinite' }} />
      <span style={{ fontSize: 15, lineHeight: 1.35, color: '#7C4A03' }}><b>Reconnecting…</b> Keep playing. Your answers are saved.</span>
    </div>
  );
  const scoreCard = (
    <div style={{ marginTop: 28, width: '100%', background: '#fff', border: `1px solid ${C.line}`, borderRadius: 26, padding: '24px 22px', boxSizing: 'border-box', boxShadow: '0 14px 30px -20px rgba(15,23,42,0.3)' }}>
      <Caps>Your score</Caps>
      <div style={{ marginTop: 4, fontFamily: HEAD, fontWeight: 600, fontSize: 58, lineHeight: 1.05, color: C.indigo }}>{num(score)}</div>
      <div style={{ marginTop: 18, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        <div style={{ padding: 14, borderRadius: 16, background: '#ECFDF5' }}>
          <div style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 26, color: C.greenText }}>{correctCount}{total ? <span style={{ fontSize: 17, color: C.green }}> / {total}</span> : null}</div>
          <div style={{ fontSize: 14, fontWeight: 700, color: C.greenText }}>correct</div>
        </div>
        <div style={{ padding: 14, borderRadius: 16, background: '#F1F4F8' }}>
          <div style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 26, color: C.sub }}>{formatTime(totalTimeMs)}</div>
          <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>total time</div>
        </div>
      </div>
      {place && (teamMode
        ? <div style={{ marginTop: 14, fontSize: 16, fontWeight: 800, color: C.sub }}>
            <span style={{ color: TEAM.blue.text }}>Blue {place.blue}%</span> · <span style={{ color: TEAM.red.text }}>Red {place.red}%</span>
          </div>
        : <div style={{ marginTop: 14, fontSize: 17, fontWeight: 800, color: C.sub }}>You're <span style={{ color: C.ink }}>{ordinal(place.n)}</span> of {place.of}</div>)}
    </div>
  );
  const boardPill = (
    <div role="status" style={{ marginTop: 22, display: 'inline-flex', alignItems: 'center', gap: 10, padding: '14px 20px', borderRadius: 9999, background: '#fff', border: `1px solid ${C.line}`, fontSize: 16, fontWeight: 800, color: C.sub }}>
      <Svg s={18} c={C.amberText}><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></Svg>
      Look at the board for the results
    </div>
  );
  const centered = (children: React.ReactNode, bg = C.bg) => (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center', background: bg }}>{children}</div>
  );

  let screen: React.ReactNode;
  let pageBg = C.bg;

  if (removed) {
    screen = <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: 24 }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
        <div style={{ width: 96, height: 96, borderRadius: '50%', background: '#fff', border: `1px solid ${C.line}`, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 12px 28px -16px rgba(15,23,42,0.35)' }}>
          <Svg s={40} c={C.muted} w={2}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M17 8l5 5M22 8l-5 5" /></Svg>
        </div>
        <h1 style={{ margin: '24px 0 8px', fontFamily: HEAD, fontWeight: 600, fontSize: 28, lineHeight: 1.2 }}>You're not in this game now</h1>
        <p style={{ margin: 0, fontSize: 17, lineHeight: 1.5, color: C.text }}>Your teacher removed the name "{nickname}".<br />If this was a mistake, join again.</p>
        {error && <div role="alert" style={{ marginTop: 16, color: C.danger, fontWeight: 700 }}>{error}</div>}
        <button onClick={joinAgain} disabled={isJoining} style={{ ...bigBtn, marginTop: 28, opacity: isJoining ? 0.6 : 1 }}>{isJoining ? 'Joining...' : 'Join again'}</button>
        <button onClick={() => { setRemoved(false); setError(''); }} style={{ ...linkBtn, marginTop: 8 }}>Use a different name</button>
      </div>
      {pin && <p style={{ margin: 0, textAlign: 'center', fontSize: 14, color: C.muted }}>Game PIN {pin}</p>}
    </div>;

  } else if (moving) {
    screen = centered(<>
      <h1 style={{ margin: '0 0 8px', fontFamily: HEAD, fontWeight: 600, fontSize: 30 }}>Next quiz!</h1>
      <p style={{ margin: 0, fontSize: 17, color: C.text }}>Your teacher chose the next quiz. Getting it ready...</p>
      <div style={{ marginTop: 22 }}><Dots c={C.amber} /></div>
      <button onClick={leave} style={{ ...linkBtn, marginTop: 28 }}>Join another game</button>
    </>);

  } else if (!session) {
    if (isReconnecting) {
      screen = centered(<>
        <h1 style={{ margin: '0 0 8px', fontFamily: HEAD, fontWeight: 600, fontSize: 30, overflowWrap: 'anywhere' }}>Welcome back, {nickname}</h1>
        <p style={{ margin: 0, fontSize: 17, color: C.text }}>Putting you back in your game...</p>
        <div style={{ marginTop: 22 }}><Dots c={C.amber} /></div>
      </>);
    } else {
      const boxes = [0, 1, 2, 3];
      const active = Math.min(pin.length, 3);
      screen = <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: '48px 24px 28px' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 30, letterSpacing: '-0.5px' }}>Lit <span style={{ color: C.indigo }}>&amp;</span> Learn</div>
          <div style={{ marginTop: 8, display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 12px 6px 8px', borderRadius: 9999, background: '#FFF7E6', color: C.amberText, fontWeight: 800, fontSize: 12, letterSpacing: '0.6px', textTransform: 'uppercase' }}>
            <span style={{ width: 20, height: 20, borderRadius: '50%', background: C.amber, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><svg width="10" height="10" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" /></svg></span>
            Live game
          </div>
        </div>
        <form onSubmit={handleJoin} style={{ marginTop: 36, background: '#fff', border: `1px solid ${C.line}`, borderRadius: 26, padding: '26px 22px 24px', boxShadow: '0 12px 30px -18px rgba(15,23,42,0.25)', display: 'flex', flexDirection: 'column', gap: 20 }}>
          <h1 style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 28, textAlign: 'center' }}>Join the game</h1>
          <label style={{ display: 'block', fontSize: 14, fontWeight: 800, color: C.text }}>Game PIN
            <span style={{ position: 'relative', display: 'block', marginTop: 8 }}>
              <span aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10 }}>
                {boxes.map(i => (
                  <span key={i} style={{ height: 64, borderRadius: 16, border: `2px solid ${pinFocus && i === active ? C.amber : pin[i] ? C.ink : '#DDE3EB'}`, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: HEAD, fontWeight: 600, fontSize: 34, color: C.ink, boxShadow: pinFocus && i === active ? '0 0 0 4px rgba(245,158,11,0.18)' : 'none' }}>{pin[i] || ''}</span>
                ))}
              </span>
              <input type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" aria-label="Game PIN" value={pin} required
                onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 4)); setPinFromQr(false); }}
                onFocus={() => setPinFocus(true)} onBlur={() => setPinFocus(false)}
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, fontSize: 16, border: 'none', padding: 0, caretColor: 'transparent', cursor: 'text' }} />
            </span>
            {pinFromQr && pin.length === 4 && <span style={{ display: 'block', marginTop: 8, fontSize: 13, fontWeight: 600, color: C.greenText }}>Filled in from the QR code</span>}
          </label>
          <label style={{ display: 'block', fontSize: 14, fontWeight: 800, color: C.text }}>Your name
            <input type="text" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go" placeholder="Your name"
              value={nickname} onChange={(e) => { setNickname(e.target.value); setNameTaken(null); }} required maxLength={15}
              style={{ marginTop: 8, display: 'block', width: '100%', boxSizing: 'border-box', height: 58, padding: '0 18px', border: '2px solid #DDE3EB', borderRadius: 16, fontSize: 20, fontWeight: 700, color: C.ink, background: '#fff', outline: 'none' }} />
            <span style={{ display: 'block', marginTop: 8, fontSize: 13, fontWeight: 600, color: C.muted }}>Use the name your teacher knows you by</span>
          </label>
          {error && <div role="alert" style={{ color: C.danger, fontWeight: 700, fontSize: 15, background: '#FEF2F2', padding: '12px 14px', borderRadius: 12 }}>{error}</div>}
          {nameTaken && (
            <div role="alert" style={{ background: '#FFFBEB', border: '1px solid #FDE68A', color: '#78350F', padding: 14, borderRadius: 14, fontSize: 16, lineHeight: 1.45 }}>
              <div style={{ fontWeight: 800, marginBottom: 10 }}>Someone called {nameTaken.nickname} is already in this game.</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button type="button" onClick={() => joinGame(nameTaken.pin, nameTaken.nickname, false, true)} disabled={isJoining}
                  style={{ padding: 12, borderRadius: 12, border: '1px solid #FCD34D', background: '#fff', color: '#78350F', fontWeight: 800, fontSize: 16, cursor: 'pointer' }}>That's me, continue</button>
                <button type="button" onClick={() => { setNameTaken(null); setNickname(''); }}
                  style={{ padding: 12, borderRadius: 12, border: 'none', background: '#78350F', color: '#fff', fontWeight: 800, fontSize: 16, cursor: 'pointer' }}>It's not me. I'll add a letter to my name</button>
              </div>
            </div>
          )}
          <button type="submit" disabled={isJoining || pin.length < 4 || !nickname.trim()} style={{ ...bigBtn, opacity: isJoining || pin.length < 4 || !nickname.trim() ? 0.55 : 1 }}>
            {isJoining ? 'Joining...' : <>Join game<Arrow /></>}
          </button>
        </form>
        <p style={{ margin: 'auto 0 0', paddingTop: 24, textAlign: 'center', fontSize: 14, color: C.muted }}>No PIN? Look at the board, or ask your teacher.</p>
      </div>;
    }

  } else if (gameEnded && !started && !session.started_at && !isFinished && score === 0 && currentQuestionIndex === 0) {
    screen = centered(<>
      <h1 style={{ margin: '0 0 8px', fontFamily: HEAD, fontWeight: 600, fontSize: 30 }}>This game was closed</h1>
      <p style={{ margin: 0, fontSize: 17, lineHeight: 1.5, color: C.text }}>Your teacher closed the game before it started.<br />Look at the board for a new PIN.</p>
      <button onClick={leave} style={{ ...bigBtn, marginTop: 28 }}>Join another game</button>
    </>);

  } else if (gameEnded && !isFinished) {
    pageBg = '#F4F6FA';
    screen = <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '48px 22px 28px' }}>
      <h1 style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 34 }}>The game is over</h1>
      <p style={{ margin: '6px 0 0', fontSize: 17, color: C.text }}>Your teacher ended the game.</p>
      {scoreCard}{boardPill}
      <button onClick={leave} style={{ ...linkBtn, marginTop: 'auto' }}>Join another game</button>
    </div>;

  } else if (session.status === 'waiting') {
    pageBg = tm ? tm.bg : C.bg;
    const accent = tm ? tm.main : C.amber;
    screen = <>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}>
        {moved && <div style={{ marginBottom: 18, padding: '6px 14px', borderRadius: 9999, background: '#FFF7E6', color: C.amberText, fontWeight: 800, fontSize: 13, letterSpacing: '0.6px', textTransform: 'uppercase' }}>Next quiz</div>}
        <div style={{ width: 112, height: 112, borderRadius: '50%', background: '#fff', border: `4px solid ${accent}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: HEAD, fontWeight: 600, fontSize: 48, color: tm ? tm.text : C.amberText, boxShadow: '0 16px 30px -14px rgba(15,23,42,0.35)' }}>{first}</div>
        <h1 style={{ margin: '24px 0 6px', fontFamily: HEAD, fontWeight: 600, fontSize: 32, lineHeight: 1.15, overflowWrap: 'anywhere' }}>You're in, {nickname}!</h1>
        <p style={{ margin: 0, fontSize: 17, color: C.text, lineHeight: 1.5 }}>Find your name on the board.{tm && <><br />You're on Team {tm.name}.</>}</p>
        <div role="status" style={{ marginTop: 32, display: 'inline-flex', alignItems: 'center', gap: 12, padding: '16px 22px', borderRadius: 9999, background: '#fff', border: `1px solid ${tm ? tm.line : C.line}`, fontSize: 16, fontWeight: 800, color: C.sub }}>
          <Dots c={accent} />Waiting for your teacher to start
        </div>
      </div>
      <div style={{ margin: '0 20px 28px', padding: '16px 18px', borderRadius: 20, background: '#fff', border: `1px solid ${tm ? tm.line : C.line}`, display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left' }}>
        <span style={{ width: 44, height: 44, flexShrink: 0, borderRadius: 14, background: '#FFF7E6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Svg s={22} c={C.amberText} w={2.2}><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /></Svg></span>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 16, fontWeight: 800 }}>{session.quiz_id}</span>
          <span style={{ display: 'block', fontSize: 14, color: C.muted }}>{total ? `${total} questions · ` : ''}{session.time_limit ? `${session.time_limit} seconds each` : 'No time limit'}</span>
        </span>
      </div>
    </>;

  } else if (counting) {
    pageBg = C.ink;
    const left = Math.max(0, countdownEnd - Date.now());
    const n = Math.max(1, Math.min(3, Math.ceil(left / 1000)));
    screen = <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center', color: '#fff' }}>
      <div style={{ fontSize: 14, fontWeight: 800, letterSpacing: '0.8px', textTransform: 'uppercase', color: '#FBBF24' }}>{session.quiz_id}</div>
      <h1 style={{ margin: '12px 0 0', fontFamily: HEAD, fontWeight: 600, fontSize: 34, overflowWrap: 'anywhere' }}>Get ready, {nickname}!</h1>
      <div role="timer" aria-label={`Starting in ${n}`} style={{ marginTop: 36, position: 'relative', width: 200, height: 200 }}>
        <svg width="200" height="200" viewBox="0 0 200 200" aria-hidden="true">
          <circle cx="100" cy="100" r="88" fill="rgba(255,255,255,0.04)" stroke="rgba(148,163,184,0.22)" strokeWidth="10" />
          <circle cx="100" cy="100" r="88" fill="none" stroke={C.amber} strokeWidth="10" strokeLinecap="round" strokeDasharray="552.9" strokeDashoffset={552.9 * (1 - Math.min(1, left / COUNTDOWN_MS))} transform="rotate(-90 100 100)" />
        </svg>
        <span key={n} style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: HEAD, fontWeight: 600, fontSize: 120, lineHeight: 1, animation: 'lp-count .6s ease-out' }}>{n}</span>
      </div>
      <p style={{ margin: '36px 0 0', fontSize: 18, lineHeight: 1.5, color: '#CBD5E1' }}>The first question is coming.<br />Faster answers earn more points.</p>
    </div>;

  } else if (isFinished) {
    pageBg = '#F4F6FA';
    screen = <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '48px 22px 28px', background: 'linear-gradient(180deg, #FFF7E6 0%, #F4F6FA 46%)' }}>
      <div style={{ width: 96, height: 96, borderRadius: '50%', background: C.amber, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 18px 34px -14px rgba(245,158,11,0.8)' }}>
        <Svg s={46} c="#fff" w={2}><path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0z" /><path d="M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3" /></Svg>
      </div>
      <h1 style={{ margin: '22px 0 6px', fontFamily: HEAD, fontWeight: 600, fontSize: 34 }}>Finished!</h1>
      <p style={{ margin: 0, fontSize: 17, color: C.text, overflowWrap: 'anywhere' }}>Great work, {nickname}.</p>
      {scoreCard}
      {gameEnded ? boardPill : <div role="status" style={{ marginTop: 22, fontSize: 16, fontWeight: 700, color: C.text }}>Wait for your teacher to show the results.</div>}
      {gameEnded && <button onClick={leave} style={{ ...linkBtn, marginTop: 'auto' }}>Join another game</button>}
    </div>;

  } else if (isLoadingQuestions || (!q && !error)) {
    screen = centered(<><p style={{ margin: 0, fontSize: 19, fontWeight: 700, color: C.text }}>Loading questions...</p><div style={{ marginTop: 18 }}><Dots c={C.amber} /></div></>);

  } else if (!q) {
    screen = centered(<div role="alert">
      <p style={{ margin: 0, color: C.danger, fontWeight: 700, fontSize: 18, lineHeight: 1.5 }}>{error || 'Something went wrong. Tell your teacher.'}</p>
      <button onClick={() => window.location.reload()} style={{ ...bigBtn, marginTop: 22 }}>Try again</button>
    </div>);

  } else {
    const limit = Number(session.time_limit) || 0;
    const warn = timeLeft !== null && timeLeft <= 5;
    const keys = (['A', 'B', 'C'] as Key[]).filter(k => q.options[k]);
    screen = <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 16, padding: '18px 18px 24px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <Caps>Question</Caps>
          <div style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 22 }}>{currentQuestionIndex + 1} <span style={{ color: C.muted, fontSize: 18 }}>of {total}</span></div>
        </div>
        {!feedbackState && (limit && timeLeft !== null ? (
          <div role="timer" aria-live="off" aria-label={`${timeLeft} seconds left`} style={{ position: 'relative', width: 64, height: 64 }}>
            <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
              <circle cx="32" cy="32" r="27" fill="#fff" stroke={C.line} strokeWidth="6" />
              <circle cx="32" cy="32" r="27" fill="none" stroke={warn ? '#DC2626' : C.ink} strokeWidth="6" strokeLinecap="round" strokeDasharray="169.6" strokeDashoffset={169.6 * (1 - timeLeft / limit)} transform="rotate(-90 32 32)" style={{ transition: 'stroke-dashoffset .25s linear' }} />
            </svg>
            <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: HEAD, fontWeight: 600, fontSize: 22, color: warn ? '#DC2626' : C.ink }}>{timeLeft}</span>
          </div>
        ) : <span style={{ padding: '6px 12px', borderRadius: 9999, background: '#fff', border: `1px solid ${C.line}`, fontSize: 14, fontWeight: 800, color: C.text }}>No time limit</span>)}
        <div style={{ textAlign: 'right' }}>
          <Caps>Points</Caps>
          <div style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 22, color: C.indigo }}>{num(score)}</div>
        </div>
      </div>
      <div role="progressbar" aria-label={`Question ${currentQuestionIndex + 1} of ${total}`} aria-valuenow={currentQuestionIndex + 1} aria-valuemin={1} aria-valuemax={total} style={{ height: 6, borderRadius: 9999, background: C.line, overflow: 'hidden' }}>
        <div style={{ width: `${((currentQuestionIndex + (feedbackState ? 1 : 0)) / Math.max(1, total)) * 100}%`, height: '100%', borderRadius: 9999, background: C.amber, transition: 'width .3s' }} />
      </div>

      <div style={{ background: '#fff', border: `1px solid ${C.line}`, borderRadius: 24, padding: feedbackState ? '20px 22px' : '24px 22px', boxShadow: feedbackState ? 'none' : '0 12px 30px -20px rgba(15,23,42,0.3)' }}>
        <h1 style={{ margin: 0, fontFamily: HEAD, fontWeight: 500, fontSize: feedbackState ? 21 : 25, lineHeight: 1.4, color: feedbackState ? C.sub : C.ink, overflowWrap: 'anywhere' }}>{q.question}</h1>
      </div>

      <div role="group" aria-label="Answers" style={{ display: 'flex', flexDirection: 'column', gap: feedbackState ? 10 : 12 }}>
        {keys.map(key => {
          const optionText = q.options[key];
          const picked = feedbackState?.selectedKey === key;
          const right = q.correctAnswer === key;
          let border = C.line, bg = '#fff', color = C.ink, opacity = 1, badgeBg = KEY_TONES[key][0], badgeFg = KEY_TONES[key][1];
          let badge: React.ReactNode = key;
          if (feedbackState) {
            if (right) { border = C.green; bg = '#ECFDF5'; color = '#065F46'; badgeBg = C.green; badge = <Svg s={18} c="#fff" w={3}><path d="M20 6 9 17l-5-5" /></Svg>; }
            else if (picked) { border = '#EF4444'; bg = '#FEF2F2'; color = '#991B1B'; badgeBg = '#EF4444'; badge = <Svg s={16} c="#fff" w={3}><path d="M6 6l12 12M18 6L6 18" /></Svg>; }
            else { opacity = 0.5; badgeBg = '#F1F4F8'; badgeFg = C.muted; }
          }
          return (
            <button key={key} onClick={() => handleAnswer(key)} disabled={!!feedbackState}
              style={{ display: 'flex', alignItems: 'center', gap: feedbackState ? 14 : 16, minHeight: feedbackState ? 58 : 72, padding: feedbackState ? '12px 16px' : '14px 18px', borderRadius: feedbackState ? 18 : 20, border: `2px solid ${border}`, background: bg, opacity, fontSize: feedbackState ? 18 : 20, fontWeight: picked || right ? 800 : 700, color, textAlign: 'left', cursor: feedbackState ? 'default' : 'pointer', boxShadow: feedbackState ? 'none' : `0 2px 0 ${C.line}`, touchAction: 'manipulation', transition: 'background .2s, border-color .2s, opacity .2s' }}>
              <span style={{ width: feedbackState ? 34 : 40, height: feedbackState ? 34 : 40, flexShrink: 0, borderRadius: feedbackState ? 10 : 12, background: badgeBg, color: badgeFg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: HEAD, fontWeight: 600, fontSize: 19 }}>{badge}</span>
              <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{optionText}</span>
              {picked && <span style={{ marginLeft: 'auto', flexShrink: 0, fontSize: 13, fontWeight: 800, letterSpacing: '0.4px', textTransform: 'uppercase' }}>Your answer</span>}
            </button>
          );
        })}
      </div>

      {feedbackState ? (
        <div role="status" style={{ marginTop: 'auto', background: '#fff', border: `1px solid ${feedbackState.isCorrect ? '#A7F3D0' : '#FECACA'}`, borderRadius: 24, padding: '20px 20px 18px', boxShadow: `0 18px 36px -20px ${feedbackState.isCorrect ? 'rgba(5,150,105,0.5)' : 'rgba(220,38,38,0.4)'}`, animation: 'lp-up .35s ease-out' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <span style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 28, color: feedbackState.isCorrect ? C.greenText : C.danger }}>{feedbackState.isCorrect ? 'Correct!' : feedbackState.timedOut ? "Time's up" : 'Not quite'}</span>
            {feedbackState.gain > 0 && <span style={{ padding: '6px 14px', borderRadius: 9999, background: C.green, color: '#fff', fontFamily: HEAD, fontWeight: 600, fontSize: 18 }}>+{feedbackState.gain}</span>}
          </div>
          <p style={{ margin: '8px 0 18px', fontSize: 16, lineHeight: 1.55, color: C.sub }}>{q.explanation}</p>
          <button onClick={handleNextQuestion} style={{ ...bigBtn, height: 58, borderRadius: 16, fontSize: 20 }}>{isLast ? 'See my score' : 'Next question'}<Arrow /></button>
        </div>
      ) : (
        <p style={{ margin: 'auto 0 0', textAlign: 'center', fontSize: 14, color: C.muted }}>{limit ? 'Tap an answer. Faster answers earn more points.' : 'Tap an answer.'}</p>
      )}
    </div>;
  }

  return (
    <div className="lp-root" style={{ background: pageBg, fontFamily: BODY, color: C.ink, transition: 'background .5s ease' }}>
      <style>{CSS}</style>
      <div className="lp-page" style={{ maxWidth: 480, margin: '0 auto', display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
        {session && !removed && !moving && !counting && teamStrip}
        {reconnecting}
        {screen}
      </div>
    </div>
  );
};