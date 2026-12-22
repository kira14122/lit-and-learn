import React, { useState, useEffect, useRef } from 'react';
import { getSupabaseClient } from '../supabaseClient';
import { client } from '../sanityClient';

const IconClock = () => (<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>);

const SAVED_KEY = 'litnlearn_live_player';   // remembers PIN + nickname on this phone
const POLL_MS = 5000;                        // safety net if a live update is missed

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

// Teams by join order: 1st Blue, 2nd Red, 3rd Blue... The teacher's screen uses
// the same rule (LiveArena.tsx), so the phone and the board always agree.
const teamByJoinOrder = (rows: { id: any; created_at?: string | null }[], myId: string): 'blue' | 'red' | null => {
  const order = [...rows].sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || String(a.id).localeCompare(String(b.id)));
  const i = order.findIndex(r => String(r.id) === String(myId));
  return i === -1 ? null : i % 2 === 0 ? 'blue' : 'red';
};

const loadSaved = (): { pin: string; nickname: string } | null => {
  try { const v = JSON.parse(localStorage.getItem(SAVED_KEY) || 'null'); return v && v.pin && v.nickname ? v : null; }
  catch { return null; }
};
const save = (pin: string, nickname: string) => { try { localStorage.setItem(SAVED_KEY, JSON.stringify({ pin, nickname })); } catch { /* private mode */ } };

export const LivePlayer: React.FC = () => {
  const [pin, setPin] = useState('');
  const [nickname, setNickname] = useState('');
  const [session, setSession] = useState<any | null>(null);
  const [participantId, setParticipantId] = useState<string | null>(null);
  const [team, setTeam] = useState<'blue' | 'red' | null>(null);

  const [error, setError] = useState('');
  const [isJoining, setIsJoining] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [nameTaken, setNameTaken] = useState<{ pin: string; nickname: string } | null>(null);

  const [questions, setQuestions] = useState<any[]>([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [isFinished, setIsFinished] = useState(false);
  const [isLoadingQuestions, setIsLoadingQuestions] = useState(false);
  const [correctCount, setCorrectCount] = useState<number>(0);

  const [feedbackState, setFeedbackState] = useState<{ isCorrect: boolean; selectedKey: string | null; timedOut: boolean } | null>(null);
  const [timer, setTimer] = useState<{ i: number; left: number | null }>({ i: -1, left: null });
  const [totalTimeMs, setTotalTimeMs] = useState<number>(0);

  const answeredRef = useRef<number>(-1);                          // question index already answered
  const pendingRef = useRef<Record<string, any> | null>(null);    // newest totals not yet saved
  const sendingRef = useRef(false);
  const loadingRef = useRef(false);
  const questionStartRef = useRef<number>(Date.now());
  // Nickname used to seed the shuffle, frozen at join time so later edits to the
  // input field can never change a player's question order mid-game.
  const seedNameRef = useRef<string>('');

  const gameEnded = session?.status === 'finished';

  // ── PIN from the QR code, and the PIN + nickname saved on this phone ────────
  // A student who reloads the page, or whose iPhone dropped the page, is put
  // straight back into their game without typing anything.
  useEffect(() => {
    const pinFromUrl = new URLSearchParams(window.location.search).get('pin') || '';
    const saved = loadSaved();
    if (pinFromUrl) setPin(pinFromUrl);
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

  // Safety net: a locked iPhone drops the live connection, so also check every
  // few seconds, and straight away when the student comes back to the page.
  useEffect(() => {
    if (!session?.id || session.status === 'finished') return;
    const check = async () => {
      try {
        const supabase = getSupabaseClient('');
        const { data } = await supabase.from('live_sessions').select('*').eq('id', session.id).limit(1);
        const fresh = data && data[0];
        if (fresh) setSession((prev: any) => prev && prev.status !== fresh.status ? { ...prev, ...fresh } : prev);
        if (participantId && session.game_mode !== 'standard') refreshTeam(session.id, participantId);
      } catch { /* try again next time */ }
    };
    const id = window.setInterval(check, POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', check);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('online', check); };
  }, [session?.id, session?.status, participantId]);

  // When the game starts, everyone has joined: check the team one more time
  useEffect(() => {
    if (session?.status === 'active' && participantId && session.game_mode !== 'standard') refreshTeam(session.id, participantId);
  }, [session?.status, participantId]);

  // ── Load the questions when the game starts ────────────────────────────────
  useEffect(() => {
    if (session?.status !== 'active' || questions.length > 0 || loadingRef.current) return;
    loadingRef.current = true;
    setIsLoadingQuestions(true);

    // FIX 1: exact title match. FIX 11: the title is a query parameter, so quotes
    // or apostrophes in a title can't break the query.
    const query = `*[_type == "practiceBank" && title == $title][0]`;
    const params = { title: session.quiz_id };
    // FIX 10: one automatic retry for a dropped request (phones on mobile data).
    const fetchTopic = () => client.fetch(query, params).catch(() =>
      new Promise(r => setTimeout(r, 1200)).then(() => client.fetch(query, params)));

    fetchTopic().then((topic: any) => {
      if (topic && typeof topic.bulkData === 'string' && topic.bulkData.trim() !== '') {
        const rows = topic.bulkData.replace(/\r/g, '').split('\n').filter((row: string) => row.trim() !== '');
        const rawQuestions = rows.map((row: string) => {
          const cols = row.split('\t').map((c: string) => c.trim());
          if (cols.length >= 5 && cols[0] !== '' && cols[0].toLowerCase() !== 'question') {
            const answer = cols[4].toUpperCase().replace(/[^ABC]/g, '');
            return {
              question: cols[0],
              options: { A: cols[1], B: cols[2], C: cols[3] },
              correctAnswer: answer,
              explanation: cols[5] || `The correct answer is ${answer}.`,
            };
          }
          return null;
        }).filter(Boolean);

        const uniqueQuestions: any[] = [];
        const seen = new Set();
        for (const q of rawQuestions) {
          const cleanQ = q.question.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (!seen.has(cleanQ)) { seen.add(cleanQ); uniqueQuestions.push(q); }
        }

        if (uniqueQuestions.length > 0) {
          // Individual: each player gets their own fixed order (FIX 4).
          // Teams: everyone gets the same order, so teammates can talk about it.
          const deck = session.game_mode === 'standard'
            ? seededShuffle(uniqueQuestions, hashSeed(`${session.id}:${seedNameRef.current || nickname.trim().toLowerCase()}`))
            : uniqueQuestions;
          setQuestions(deck);
          // Lets the teacher see "Q 1/12" before the first answer
          if (participantId) {
            const supabase = getSupabaseClient('');
            runWrite(() => supabase.from('live_participants').update({ total_questions: deck.length }).eq('id', participantId));
          }
        } else { setError("Found the quiz, but couldn't read its questions."); }
      } else { setError('Quiz not found. Tell your teacher.'); }
    }).catch((err: any) => {
      console.error('Live Arena quiz load failed:', err, 'quiz_id:', session.quiz_id);
      const status = err?.statusCode ? ` (${err.statusCode})` : '';
      const detail = err?.details?.description || err?.message || String(err);
      setError(`Could not load the quiz${status}: ${detail}`);
    }).finally(() => { setIsLoadingQuestions(false); loadingRef.current = false; });
  }, [session?.status, session?.id, participantId]);

  // ── Timer ──────────────────────────────────────────────────────────────────
  // Counted from the start time rather than tick by tick: when an iPhone locks,
  // ticks stop, but the clock keeps going, so the time is right when it wakes.
  useEffect(() => {
    if (session?.status !== 'active' || questions.length === 0 || isFinished || feedbackState) return;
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
  }, [currentQuestionIndex, questions.length, session?.status, isFinished, !!feedbackState, session?.time_limit]);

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
  // always correct, and an older save can never land after a newer one.
  const sendLatest = async (id: string | null) => {
    if (!id || sendingRef.current) return;
    sendingRef.current = true;
    try {
      while (pendingRef.current) {
        const update = pendingRef.current;
        const supabase = getSupabaseClient('');
        const ok = await runWrite(() => supabase.from('live_participants').update(update).eq('id', id));
        if (!ok) break;                                    // keep it; try again later
        if (pendingRef.current === update) pendingRef.current = null;
      }
    } finally { sendingRef.current = false; }
  };
  useEffect(() => {
    if (!participantId) return;
    const retry = () => { if (pendingRef.current && document.visibilityState !== 'hidden') sendLatest(participantId); };
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', retry);
    const id = window.setInterval(retry, POLL_MS);
    return () => { window.removeEventListener('online', retry); document.removeEventListener('visibilitychange', retry); window.clearInterval(id); };
  }, [participantId]);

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
      if (!cleanNickname) throw new Error('Please enter a nickname.');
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
    if (answeredRef.current === currentQuestionIndex || isFinished || feedbackState || gameEnded) return;
    const currentQ = questions[currentQuestionIndex];
    if (!currentQ) return;
    answeredRef.current = currentQuestionIndex;

    const isCorrect = selectedKey !== null && selectedKey === currentQ.correctAnswer;
    setFeedbackState({ isCorrect, selectedKey, timedOut: selectedKey === null });

    // answered_count comes from the position in the deck, so it only goes up and
    // can never pass the number of questions; correct_answers is capped too.
    const newAnsweredCount = Math.min(currentQuestionIndex + 1, questions.length);
    const newCorrectCount = Math.min(isCorrect ? correctCount + 1 : correctCount, questions.length);
    if (isCorrect) setCorrectCount(newCorrectCount);

    const maxTimeMs = session?.time_limit ? session.time_limit * 1000 : null;
    const timeTakenMs = selectedKey === null ? (maxTimeMs || 20000) : Math.min(Date.now() - questionStartRef.current, maxTimeMs || Infinity);
    const newTotalTimeMs = totalTimeMs + timeTakenMs;
    setTotalTimeMs(newTotalTimeMs);

    let newScore = score;
    if (isCorrect) {
      if (maxTimeMs) {
        const timeRatio = Math.min(timeTakenMs / maxTimeMs, 1);
        newScore = score + 100 + Math.floor(100 * (1 - timeRatio));
      } else {
        newScore = score + 100;
      }
      setScore(newScore);
    }

    pendingRef.current = {
      score: newScore,
      total_time: parseFloat((newTotalTimeMs / 1000).toFixed(1)),
      correct_answers: newCorrectCount,
      answered_count: newAnsweredCount,
      total_questions: questions.length,
    };
    sendLatest(participantId);
  };

  const handleNextQuestion = () => {
    setFeedbackState(null);
    if (currentQuestionIndex + 1 < questions.length) setCurrentQuestionIndex(currentQuestionIndex + 1);
    else setIsFinished(true);   // the finished_at write lives in the retrying effect above
  };

  const leave = () => {
    try { localStorage.removeItem(SAVED_KEY); } catch { /* ignore */ }
    window.location.href = window.location.pathname;
  };

  const teamMode = !!session && session.game_mode !== 'standard';
  const theme = {
    bg:     teamMode && team === 'blue' ? '#EFF6FF' : teamMode && team === 'red' ? '#FEF2F2' : '#F8FAFC',
    accent: teamMode && team === 'blue' ? '#3B82F6' : teamMode && team === 'red' ? '#EF4444' : '#4F46E5',
    border: teamMode && team === 'blue' ? '#BFDBFE' : teamMode && team === 'red' ? '#FECACA' : '#E2E8F0',
  };
  const box: React.CSSProperties = { textAlign: 'center', background: '#ffffff', padding: '44px 28px', borderRadius: '32px', boxShadow: '0 20px 40px rgba(0,0,0,0.05)', maxWidth: '400px', width: '100%', marginTop: '40px', boxSizing: 'border-box' };
  const scoreBox = (
    <div style={{ background: theme.bg, border: `2px solid ${theme.border}`, color: theme.accent, padding: '20px', borderRadius: '24px' }}>
      <div style={{ fontSize: '0.9rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '4px' }}>Your score</div>
      <div style={{ fontSize: '3rem', fontWeight: 800 }}>{score}</div>
      {questions.length > 0 && <div style={{ fontWeight: 600, color: '#475569' }}>{correctCount} of {questions.length} correct</div>}
    </div>
  );
  const q = questions[currentQuestionIndex];
  const isLast = currentQuestionIndex + 1 >= questions.length;

  return (
    <div style={{ minHeight: '100vh', background: theme.bg, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '20px', boxSizing: 'border-box', fontFamily: '"Fredoka", sans-serif', transition: 'background 0.5s ease' }}>

      {teamMode && team && !gameEnded && (
        <div style={{ position: 'sticky', top: 0, alignSelf: 'stretch', margin: '-20px -20px 0', background: theme.accent, color: '#fff', textAlign: 'center', padding: '14px', fontWeight: 700, letterSpacing: '2px', textTransform: 'uppercase', boxShadow: '0 4px 15px rgba(0,0,0,0.1)', zIndex: 50, fontSize: '0.9rem' }}>
          Team {team === 'blue' ? 'Blue' : 'Red'}
        </div>
      )}

      {!session ? (
        isReconnecting ? (
          <div style={box}>
            <h2 style={{ fontSize: '1.8rem', color: '#0F172A', margin: '0 0 8px' }}>Welcome back, {nickname}</h2>
            <p style={{ color: '#64748B', fontSize: '1.1rem', margin: 0 }}>Putting you back in your game...</p>
          </div>
        ) : (
          <div style={{ ...box, marginTop: 0, padding: '40px 30px' }}>
            <h1 style={{ color: '#0F172A', fontSize: '2.5rem', margin: '0 0 8px', fontWeight: 700, letterSpacing: '-1px' }}>Lit <span style={{ color: '#4F46E5' }}>&</span> Learn</h1>
            <p style={{ color: '#64748B', margin: '0 0 32px', fontSize: '1.1rem' }}>Join the game</p>
            <form onSubmit={handleJoin} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <input type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" placeholder="Game PIN" aria-label="Game PIN"
                value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} required
                style={{ padding: '16px', borderRadius: '16px', border: '2px solid #E2E8F0', fontSize: '1.4rem', textAlign: 'center', fontWeight: 700, letterSpacing: '4px', outline: 'none', fontFamily: 'inherit' }} />
              <input type="text" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go" placeholder="Your name" aria-label="Your name"
                value={nickname} onChange={(e) => { setNickname(e.target.value); setNameTaken(null); }} required maxLength={15}
                style={{ padding: '16px', borderRadius: '16px', border: '2px solid #E2E8F0', fontSize: '1.2rem', textAlign: 'center', outline: 'none', fontFamily: 'inherit' }} />
              {error && <div role="alert" style={{ color: '#B91C1C', fontWeight: 600, fontSize: '0.95rem', background: '#FEF2F2', padding: '10px', borderRadius: '8px' }}>{error}</div>}
              {nameTaken && (
                <div role="alert" style={{ background: '#FFFBEB', border: '1px solid #FDE68A', color: '#78350F', padding: '14px', borderRadius: '12px', fontSize: '1rem', lineHeight: 1.45, textAlign: 'left' }}>
                  <div style={{ fontWeight: 700, marginBottom: '10px' }}>Someone called {nameTaken.nickname} is already in this game.</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <button type="button" onClick={() => joinGame(nameTaken.pin, nameTaken.nickname, false, true)} disabled={isJoining}
                      style={{ padding: '12px', borderRadius: '10px', border: '1px solid #FCD34D', background: '#fff', color: '#78350F', fontWeight: 700, fontSize: '1rem', cursor: 'pointer', fontFamily: 'inherit' }}>That's me, continue</button>
                    <button type="button" onClick={() => { setNameTaken(null); setNickname(''); }}
                      style={{ padding: '12px', borderRadius: '10px', border: 'none', background: '#78350F', color: '#fff', fontWeight: 700, fontSize: '1rem', cursor: 'pointer', fontFamily: 'inherit' }}>It's not me. I'll add a letter to my name</button>
                  </div>
                </div>
              )}
              <button type="submit" disabled={isJoining || !pin || !nickname.trim()}
                style={{ background: '#0F172A', color: '#ffffff', padding: '18px', borderRadius: '16px', border: 'none', fontSize: '1.2rem', fontWeight: 700, cursor: 'pointer', marginTop: '8px', opacity: (isJoining || !pin || !nickname.trim()) ? 0.6 : 1, boxShadow: '0 10px 20px rgba(15, 23, 42, 0.15)', fontFamily: 'inherit' }}>
                {isJoining ? 'Joining...' : 'Join game'}
              </button>
            </form>
          </div>
        )

      ) : gameEnded && !isFinished ? (
        <div style={box}>
          <h2 style={{ fontSize: '2.2rem', color: '#0F172A', margin: '0 0 8px' }}>The game is over</h2>
          <p style={{ color: '#64748B', fontSize: '1.1rem', margin: '0 0 28px' }}>Your teacher ended the game. Look at the board to see the results.</p>
          {scoreBox}
          <button onClick={leave} style={{ marginTop: '24px', background: 'none', border: 'none', color: '#64748B', fontWeight: 600, fontSize: '1rem', cursor: 'pointer', fontFamily: 'inherit' }}>Join another game</button>
        </div>

      ) : session.status === 'waiting' ? (
        <div style={box}>
          <h2 style={{ fontSize: '2.2rem', color: '#0F172A', margin: '0 0 16px' }}>You're in, <span style={{ color: theme.accent }}>{nickname}</span>!</h2>
          <p style={{ color: '#64748B', fontSize: '1.1rem', margin: '0 0 30px' }}>Look at the board to see your name.</p>
          <div style={{ background: '#F8FAFC', color: '#475569', padding: '16px 28px', borderRadius: '9999px', fontSize: '1.1rem', fontWeight: 600, display: 'inline-block', border: '1px solid #E2E8F0' }}>
            Waiting for your teacher to start...
          </div>
        </div>

      ) : isFinished ? (
        <div style={box}>
          <h2 style={{ fontSize: '2.5rem', color: '#0F172A', margin: '0 0 8px' }}>Finished!</h2>
          <p style={{ color: '#64748B', fontSize: '1.1rem', margin: '0 0 30px' }}>{gameEnded ? 'Look at the board to see the final results.' : 'Well done. Wait for your teacher to show the results.'}</p>
          {scoreBox}
          {gameEnded && <button onClick={leave} style={{ marginTop: '24px', background: 'none', border: 'none', color: '#64748B', fontWeight: 600, fontSize: '1rem', cursor: 'pointer', fontFamily: 'inherit' }}>Join another game</button>}
        </div>

      ) : (
        <div style={{ width: '100%', maxWidth: '600px', margin: '40px auto 0' }}>
          {isLoadingQuestions ? (
            <div style={{ textAlign: 'center', fontSize: '1.3rem', color: '#64748B', fontWeight: 600 }}>Loading questions...</div>
          ) : q ? (
            <div style={{ background: '#ffffff', padding: '28px', borderRadius: '32px', boxShadow: '0 20px 40px rgba(0,0,0,0.05)', border: `1px solid ${theme.border}` }}>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', gap: '8px' }}>
                <span style={{ color: '#64748B', fontWeight: 700, fontSize: '1rem', letterSpacing: '1px' }}>{currentQuestionIndex + 1} / {questions.length}</span>
                <span role="timer" aria-live="off" style={{ color: timeLeft !== null && timeLeft <= 5 ? '#DC2626' : '#0F172A', fontWeight: 800, fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <IconClock /> {timeLeft !== null ? `${timeLeft}s` : 'No limit'}
                </span>
                <span style={{ color: theme.accent, fontWeight: 700, fontSize: '1.1rem' }}>{score} pts</span>
              </div>

              {timeLeft !== null && session.time_limit && (
                <div style={{ width: '100%', height: '6px', background: '#F1F5F9', borderRadius: '3px', marginBottom: '24px', overflow: 'hidden' }}>
                  <div style={{ width: `${(timeLeft / session.time_limit) * 100}%`, height: '100%', background: timeLeft > 5 ? '#0F172A' : '#DC2626', transition: 'width 0.25s linear, background 0.3s' }} />
                </div>
              )}

              <h2 style={{ fontSize: '1.6rem', color: '#0F172A', margin: '0 0 32px', lineHeight: 1.5, fontWeight: 600 }}>{q.question}</h2>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {(['A', 'B', 'C'] as const).map((key) => {
                  const optionText = q.options[key];
                  if (!optionText) return null;
                  const isSelected = feedbackState?.selectedKey === key;
                  const isActuallyCorrect = q.correctAnswer === key;
                  let bgColor = '#F8FAFC', borderColor = '#E2E8F0', textColor = '#334155', opacity = 1;
                  if (feedbackState) {
                    if (isActuallyCorrect) { bgColor = '#ECFDF5'; borderColor = '#10B981'; textColor = '#065F46'; }
                    else if (isSelected)   { bgColor = '#FEF2F2'; borderColor = '#EF4444'; textColor = '#991B1B'; }
                    else                   { opacity = 0.4; }
                  }
                  return (
                    <button key={key} onClick={() => handleAnswer(key)} disabled={!!feedbackState}
                      style={{ background: bgColor, border: `2px solid ${borderColor}`, color: textColor, opacity, padding: '18px', borderRadius: '20px', fontSize: '1.15rem', fontWeight: 600, textAlign: 'left', cursor: feedbackState ? 'default' : 'pointer', transition: 'all 0.2s', display: 'flex', alignItems: 'center', gap: '16px', fontFamily: 'inherit', touchAction: 'manipulation' }}>
                      <span style={{ background: '#ffffff', color: '#0F172A', border: '1px solid #CBD5E1', width: '32px', height: '32px', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px', fontWeight: 700, fontSize: '0.95rem' }}>{key}</span>
                      {optionText}
                    </button>
                  );
                })}
              </div>

              {feedbackState && (
                <div role="status" style={{ background: feedbackState.isCorrect ? '#ECFDF5' : '#FEF2F2', padding: '22px', borderRadius: '20px', border: `1px solid ${feedbackState.isCorrect ? '#A7F3D0' : '#FECACA'}`, marginTop: '28px' }}>
                  <h3 style={{ color: feedbackState.isCorrect ? '#047857' : '#B91C1C', margin: '0 0 8px', fontSize: '1.3rem' }}>
                    {feedbackState.isCorrect ? 'Correct!' : feedbackState.timedOut ? "Time's up" : 'Not quite'}
                  </h3>
                  <p style={{ color: '#334155', fontSize: '1.05rem', lineHeight: 1.6, margin: '0 0 22px' }}>{q.explanation}</p>
                  <button onClick={handleNextQuestion} style={{ background: '#0F172A', color: '#fff', border: 'none', padding: '16px 32px', borderRadius: '12px', fontSize: '1.1rem', fontWeight: 700, cursor: 'pointer', width: '100%', boxShadow: '0 4px 10px rgba(15, 23, 42, 0.15)', fontFamily: 'inherit' }}>
                    {isLast ? 'See my score' : 'Next question'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div role="alert" style={{ textAlign: 'center', color: '#B91C1C', fontWeight: 600, fontSize: '1.2rem' }}>
              {error || 'Something went wrong. Tell your teacher.'}
              <div><button onClick={() => window.location.reload()} style={{ marginTop: '18px', background: '#0F172A', color: '#fff', border: 'none', padding: '14px 28px', borderRadius: '12px', fontSize: '1.05rem', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Try again</button></div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};