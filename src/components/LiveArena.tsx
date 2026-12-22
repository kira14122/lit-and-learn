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
const CATEGORY_ORDER = ['grammar', 'vocabulary', 'pronunciation'];

type GameMode = 'standard' | 'tug-of-war-all';
type Team = 'blue' | 'red';
interface Props { showToast: (text: string, type: 'success' | 'error') => void }

// ── Helpers ──────────────────────────────────────────────────────────────────
// Seconds as "1m 05s" or "45s". The stored value keeps its decimal for tie-breaking.
const formatTime = (totalSeconds: any): string => {
  if (totalSeconds == null || isNaN(Number(totalSeconds))) return '0s';
  const s = Math.round(Number(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}m ${String(rem).padStart(2, '0')}s` : `${rem}s`;
};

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

const isTeamMode = (mode?: string | null) => !!mode && mode !== 'standard';

// Teams by join order: 1st Blue, 2nd Red, 3rd Blue... Every phone and this screen
// work it out the same way from the same list, so the teams are always even (at
// most one apart) and everyone agrees, even when a whole class joins at once.
// The same rule is in LivePlayer.tsx: change both together.
const teamsByJoinOrder = (rows: { id: any; created_at?: string | null }[]) => {
  const order = [...rows].sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || String(a.id).localeCompare(String(b.id)));
  const map = new Map<string, Team>();
  order.forEach((r, i) => map.set(String(r.id), i % 2 === 0 ? 'blue' : 'red'));
  return map;
};
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ── Icons ────────────────────────────────────────────────────────────────────
const Svg: React.FC<{ s?: number; children: React.ReactNode }> = ({ s = 20, children }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const IconPlay      = () => <Svg s={28}><polygon points="6 4 19 12 6 20 6 4" /></Svg>;
const IconTrophy    = () => <Svg s={22}><path d="M8 21h8M12 17v4M7 4h10M5 4h14v4a7 7 0 01-14 0V4z" /></Svg>;
const IconTeams     = () => <Svg s={22}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></Svg>;
const IconHourglass = () => <Svg s={18}><path d="M5 22h14" /><path d="M5 2h14" /><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22" /><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2" /></Svg>;
const IconInfinity  = () => <Svg s={18}><path d="M12 12c-2-2.67-4-4-6-4a4 4 0 1 0 0 8c2 0 4-1.33 6-4Zm0 0c2 2.67 4 4 6 4a4 4 0 1 0 0-8c-2 0-4 1.33-6 4Z" /></Svg>;

// ── Styles ───────────────────────────────────────────────────────────────────
const card: React.CSSProperties = { backgroundColor: '#fff', borderRadius: '32px', padding: '40px', border: '1px solid #E2E8F0', boxShadow: '0 10px 30px rgba(0,0,0,0.02)', minHeight: '600px', display: 'flex', flexDirection: 'column' };
const label: React.CSSProperties = { display: 'block', fontSize: '1.1rem', fontWeight: 700, color: '#334155', marginBottom: '12px' };
const pill = (bg: string, fg: string): React.CSSProperties => ({ background: bg, color: fg, padding: '8px 14px', borderRadius: '12px', fontWeight: 800, fontSize: '1.05rem', whiteSpace: 'nowrap' });
const TEAM_COLOR: Record<Team, string> = { blue: '#3B82F6', red: '#EF4444' };
const TEAM_SOFT: Record<Team, string> = { blue: '#BFDBFE', red: '#FECACA' };

export const LiveArena: React.FC<Props> = ({ showToast }) => {
  const { getToken } = useAuth();
  const sb = async () => getSupabaseClient((await getToken({ template: 'supabase' })) || '');

  // Setup
  const [quizzes, setQuizzes]     = useState<{ title: string; category?: string }[]>([]);
  const [quizTitle, setQuizTitle] = useState('');
  const [mode, setMode]           = useState<GameMode>('standard');
  const [timeLimit, setTimeLimit] = useState<number | null>(20);
  const [quizError, setQuizError] = useState(false);

  // Game
  const [session, setSession]   = useState<any | null>(null);
  const [rawPlayers, setPlayers] = useState<any[]>([]);
  const [busy, setBusy]         = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const statusRef = useRef<string | null>(null);
  statusRef.current = session?.status ?? null;
  const sessionIdRef = useRef<string | null>(null);
  sessionIdRef.current = session?.id ?? null;

  // ── Quizzes from the Practice Hub ──────────────────────────────────────────
  const loadQuizzes = () => {
    setQuizError(false);
    client.fetch('*[_type == "practiceBank" && defined(title)]{ title, category } | order(title asc)')
      .then((data: any) => {
        const list = (data || []).filter((d: any) => d.title);
        setQuizzes(list);
        setQuizTitle(prev => prev || (list[0]?.title ?? ''));
      })
      .catch((e: any) => { console.error(e); setQuizError(true); });
  };
  useEffect(() => { loadQuizzes(); }, []);

  // Every category gets its own group, so no quiz is hidden from the list
  const quizGroups = useMemo(() => {
    const groups = new Map<string, string[]>();
    quizzes.forEach(q => {
      const key = (q.category || '').trim().toLowerCase() || 'other';
      groups.set(key, [...(groups.get(key) || []), q.title]);
    });
    const rank = (k: string) => { const i = CATEGORY_ORDER.indexOf(k); return i === -1 ? (k === 'other' ? 999 : 100) : i; };
    return Array.from(groups.entries()).sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]));
  }, [quizzes]);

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
      if (!error && data && sessionIdRef.current === sessionId) setPlayers(data);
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

  // ── Actions ────────────────────────────────────────────────────────────────
  const openLobby = async () => {
    if (!quizTitle.trim()) return;
    setBusy(true);
    try {
      const supabase = await sb();
      // Close any old game first, so students can't join last class's game by mistake
      await supabase.from('live_sessions').update({ status: 'finished' }).in('status', ['active', 'waiting']);
      const pin = Math.floor(1000 + Math.random() * 9000).toString();
      const { data, error } = await supabase.from('live_sessions')
        .insert([{ pin_code: pin, quiz_id: quizTitle, status: 'waiting', game_mode: mode, time_limit: timeLimit }])
        .select().single();
      if (error) throw error;
      setPlayers([]); setSession(data);
    } catch (e) { console.error(e); showToast('Could not open the lobby.', 'error'); }
    finally { setBusy(false); }
  };

  const setStatus = async (status: 'active' | 'finished') => {
    const supabase = await sb();
    const { data, error } = await supabase.from('live_sessions').update({ status }).eq('id', session.id).select().single();
    if (error) throw error;
    return data;
  };

  const startGame = async () => {
    if (!session) return;
    setBusy(true);
    try { setSession(await setStatus('active')); }
    catch (e) { console.error(e); showToast('Could not start the game.', 'error'); }
    finally { setBusy(false); }
  };

  const endGame = async () => {
    if (!session) return;
    setConfirmEnd(false); setBusy(true);
    try {
      const data = await setStatus('finished');
      await loadPlayers(session.id);  // final scores for the results screen
      setSession(data);
    } catch (e) { console.error(e); showToast('Could not end the game. Try again.', 'error'); }
    finally { setBusy(false); }
  };

  const cancelLobby = async () => {
    if (!session) return;
    setBusy(true);
    try { await setStatus('finished'); setSession(null); setPlayers([]); }
    catch (e) { console.error(e); showToast('Could not close the lobby.', 'error'); }
    finally { setBusy(false); }
  };

  const newGame = () => { setSession(null); setPlayers([]); };

  // ── Derived ────────────────────────────────────────────────────────────────
  const players = useMemo(() => {
    const teamOf = teamsByJoinOrder(rawPlayers);
    return rawPlayers.map(p => ({ ...p, team: teamOf.get(String(p.id)) }));
  }, [rawPlayers]);
  const ranked   = useMemo(() => rankPlayers(players), [players]);
  const teams    = isTeamMode(session?.game_mode);
  const blue     = teamStats(players, 'blue');
  const red      = teamStats(players, 'red');
  const bluePct  = blue.avg + red.avg === 0 ? 50 : (blue.avg / (blue.avg + red.avg)) * 100;
  const doneCount = players.filter(p => p.finished_at).length;
  const stillPlaying = players.length - doneCount;
  const status = session?.status as 'waiting' | 'active' | 'finished' | undefined;

  // ── Pieces ─────────────────────────────────────────────────────────────────
  const teamBar = (big = false) => (
    <div style={{ padding: '24px', background: '#F8FAFC', borderRadius: '24px', border: '1px solid #E2E8F0', marginBottom: '24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
        {(['blue', 'red'] as Team[]).map((t, i) => {
          const st = t === 'blue' ? blue : red;
          return (
            <div key={t} style={{ textAlign: i === 0 ? 'left' : 'right', order: i === 0 ? 0 : 2 }}>
              <div style={{ fontSize: big ? '1.8rem' : '1.5rem', fontWeight: 800, color: TEAM_COLOR[t] }}>Team {titleCase(t)}</div>
              <div style={{ fontSize: '0.95rem', color: '#64748B', fontWeight: 600 }}>
                {plural(st.count, 'player')} · {st.correct} correct · {st.avg.toFixed(1)} each
              </div>
            </div>
          );
        })}
        <div style={{ order: 1, background: '#E2E8F0', color: '#475569', padding: '6px 16px', borderRadius: '9999px', fontWeight: 800, letterSpacing: '1px' }}>VS</div>
      </div>
      <div style={{ width: '100%', height: big ? '40px' : '32px', background: TEAM_COLOR.red, borderRadius: '9999px', position: 'relative', overflow: 'hidden', boxShadow: 'inset 0 4px 10px rgba(0,0,0,0.1)' }}
        role="img" aria-label={`Team Blue ${Math.round(bluePct)} percent, Team Red ${Math.round(100 - bluePct)} percent`}>
        <div style={{ height: '100%', width: `${bluePct}%`, background: TEAM_COLOR.blue, transition: 'width 0.6s cubic-bezier(0.4,0,0.2,1)' }} />
        <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${bluePct}%`, width: '6px', background: '#fff', transform: 'translateX(-50%)', boxShadow: '0 0 10px rgba(0,0,0,0.5)', transition: 'left 0.6s cubic-bezier(0.4,0,0.2,1)' }} />
      </div>
      <div style={{ marginTop: '10px', fontSize: '0.85rem', color: '#64748B', textAlign: 'center' }}>The rope moves by correct answers per player, so team size doesn't matter.</div>
    </div>
  );

  const playerRow = (p: any, index: number, highlight: boolean) => {
    const total = p.total_questions;
    const answered = Number(p.answered_count) || 0;
    return (
      <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '16px', background: highlight ? '#FEF3C7' : '#fff', padding: '14px 20px', borderRadius: '16px', border: highlight ? '2px solid #F59E0B' : `1px solid ${p.team && teams ? TEAM_SOFT[p.team as Team] : '#E2E8F0'}` }}>
        <div style={{ width: '40px', flexShrink: 0, display: 'flex', justifyContent: 'center', fontSize: '1.2rem', fontWeight: 800, color: '#94A3B8' }}>
          {teams ? <span style={{ width: '16px', height: '16px', borderRadius: '4px', background: TEAM_COLOR[p.team as Team] || '#E2E8F0' }} /> : `#${index + 1}`}
        </div>
        <div style={{ flex: 1, minWidth: 0, fontSize: '1.2rem', fontWeight: 700, color: '#0F172A', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.nickname}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {p.finished_at
            ? <span style={{ ...pill('#10B981', '#fff'), fontSize: '0.85rem', textTransform: 'uppercase' }}>Done</span>
            : status !== 'waiting' && total ? <span style={pill('#F1F5F9', '#475569')} title="Questions answered">Q {Math.min(answered + 1, total)}/{total}</span> : null}
          {total != null && <span style={pill('#ECFDF5', '#059669')}>✓ {Number(p.correct_answers) || 0}/{total}</span>}
          {p.total_time != null && <span style={pill('#F1F5F9', '#64748B')}>{formatTime(p.total_time)}</span>}
          <span style={{ ...pill('#EEF2FF', '#4F46E5'), fontSize: '1.2rem' }}>{Number(p.score) || 0} pts</span>
        </div>
      </div>
    );
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  if (restoring) return <div style={{ ...card, alignItems: 'center', justifyContent: 'center', color: '#64748B' }}>Loading...</div>;

  // Setup
  if (!session) {
    const formats: [GameMode, string, string, React.ReactNode, string, string][] = [
      ['standard', '#4F46E5', '#EEF2FF', <IconTrophy />, 'Individual', 'Each student plays alone.\nQuestions come in a different order for each student.'],
      ['tug-of-war-all', '#D97706', '#FEF3C7', <IconTeams />, 'Tug-of-War', 'Two teams, Blue and Red.\nEvery correct answer pulls the rope.'],
    ];
    return (
      <div style={card}>
        <div style={{ maxWidth: '800px', width: '100%', margin: '0 auto', textAlign: 'center', padding: '24px 0' }}>
          <div style={{ background: '#FEF3C7', color: '#D97706', width: '80px', height: '80px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px' }}><IconPlay /></div>
          <h2 style={{ fontSize: '2.5rem', color: '#0F172A', margin: '0 0 12px', fontWeight: 700 }}>Host a Live Contest</h2>
          <p style={{ color: '#64748B', fontSize: '1.2rem', margin: '0 0 36px', lineHeight: 1.6 }}>Choose a quiz and how your students will play.</p>
          <div style={{ textAlign: 'left', background: '#F8FAFC', padding: '32px', borderRadius: '24px', border: '1px solid #E2E8F0' }}>
            <label style={label} htmlFor="arena-quiz">Quiz</label>
            <select id="arena-quiz" value={quizTitle} onChange={e => setQuizTitle(e.target.value)}
              style={{ width: '100%', padding: '16px', marginBottom: '32px', borderRadius: '12px', border: '2px solid #CBD5E1', fontSize: '1.1rem', backgroundColor: '#fff', cursor: 'pointer', color: '#0F172A', fontFamily: 'inherit' }}>
              {quizzes.length === 0 && <option value="">{quizError ? 'Could not load the quizzes' : 'Loading quizzes...'}</option>}
              {quizGroups.map(([cat, titles]) => (
                <optgroup key={cat} label={titleCase(cat)}>
                  {titles.map(t => <option key={`${cat}-${t}`} value={t}>{t}</option>)}
                </optgroup>
              ))}
            </select>

            {quizError && (
              <div role="alert" style={{ margin: '-20px 0 28px', display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', color: '#B91C1C', fontWeight: 600 }}>
                The quiz list could not be loaded. Check your internet connection.
                <button onClick={loadQuizzes} style={{ padding: '8px 16px', borderRadius: '10px', border: '1px solid #FECACA', background: '#fff', color: '#B91C1C', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Try again</button>
              </div>
            )}

            <span style={label}>How students play</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '32px' }}>
              {formats.map(([m, col, bg, icon, name, desc]) => {
                const on = mode === m;
                return (
                  <button key={m} onClick={() => setMode(m)} aria-pressed={on}
                    style={{ padding: '20px 16px', borderRadius: '16px', border: on ? `2px solid ${col}` : '1px solid #E2E8F0', background: on ? bg : '#fff', color: on ? col : '#64748B', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', cursor: 'pointer', fontFamily: 'inherit' }}>
                    {icon}<div style={{ fontSize: '1.1rem', fontWeight: 700 }}>{name}</div>
                    <div style={{ fontSize: '0.9rem', textAlign: 'center', lineHeight: 1.45, whiteSpace: 'pre-line', color: on ? col : '#64748B' }}>{desc}</div>
                  </button>
                );
              })}
            </div>

            <span style={label}>Time for each question</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginBottom: '32px' }}>
              {TIME_OPTIONS.map(t => {
                const on = timeLimit === t;
                return (
                  <button key={t ?? 'none'} onClick={() => setTimeLimit(t)} aria-pressed={on}
                    style={{ flex: '1 1 120px', padding: '14px', borderRadius: '12px', border: on ? '2px solid #4F46E5' : '1px solid #E2E8F0', background: on ? '#EEF2FF' : '#fff', color: on ? '#4F46E5' : '#64748B', fontWeight: 700, fontSize: '1.1rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontFamily: 'inherit' }}>
                    {t ? <><IconHourglass /> {t} seconds</> : <><IconInfinity /> No limit</>}
                  </button>
                );
              })}
            </div>

            <button onClick={openLobby} disabled={busy || !quizTitle.trim()}
              style={{ width: '100%', padding: '20px', background: '#0F172A', color: '#fff', border: 'none', borderRadius: '12px', fontSize: '1.2rem', fontWeight: 700, cursor: busy || !quizTitle.trim() ? 'default' : 'pointer', opacity: busy || !quizTitle.trim() ? 0.5 : 1, fontFamily: 'inherit' }}>
              {busy ? 'Opening...' : 'Open the lobby'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Results
  if (status === 'finished') {
    const winner = !teams ? null : blue.avg === red.avg ? 'draw' : blue.avg > red.avg ? 'blue' : 'red';
    const podium = ranked.slice(0, 3);
    const order = [1, 0, 2].filter(i => podium[i]);   // 2nd, 1st, 3rd
    const medal = ['#F59E0B', '#94A3B8', '#B45309'];
    return (
      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap', marginBottom: '28px' }}>
          <div>
            <h2 style={{ fontSize: '2.2rem', color: '#0F172A', margin: '0 0 6px', fontWeight: 700 }}>Final results</h2>
            <div style={{ color: '#64748B', fontSize: '1.1rem' }}>{session.quiz_id} · {plural(players.length, 'player')}</div>
          </div>
          <button onClick={newGame} style={{ background: '#0F172A', color: '#fff', border: 'none', padding: '14px 28px', borderRadius: '12px', fontSize: '1.1rem', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>New game</button>
        </div>

        {players.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 20px', color: '#94A3B8', fontSize: '1.2rem' }}>Nobody joined this game.</div>
        ) : teams ? (
          <>
            <div style={{ textAlign: 'center', padding: '28px', borderRadius: '24px', marginBottom: '24px', background: winner === 'draw' ? '#F1F5F9' : winner === 'blue' ? '#EFF6FF' : '#FEF2F2', color: winner === 'draw' ? '#334155' : TEAM_COLOR[winner as Team] }}>
              <div style={{ fontSize: '3rem', fontWeight: 800 }}>{winner === 'draw' ? "It's a draw!" : `Team ${titleCase(winner as string)} wins!`}</div>
            </div>
            {teamBar(true)}
          </>
        ) : (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'flex-end', gap: '16px', marginBottom: '32px', flexWrap: 'wrap' }}>
            {order.map(i => {
              const p = podium[i];
              const h = i === 0 ? 190 : i === 1 ? 150 : 120;
              return (
                <div key={p.id} style={{ width: '200px', textAlign: 'center' }}>
                  <div style={{ fontSize: i === 0 ? '1.6rem' : '1.3rem', fontWeight: 800, color: '#0F172A', marginBottom: '8px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.nickname}</div>
                  <div style={{ height: `${h}px`, borderRadius: '20px 20px 8px 8px', background: medal[i], color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
                    <div style={{ fontSize: i === 0 ? '3rem' : '2.4rem', fontWeight: 800, lineHeight: 1 }}>{i + 1}</div>
                    <div style={{ fontWeight: 700 }}>{Number(p.correct_answers) || 0} correct</div>
                    <div style={{ fontWeight: 600, opacity: 0.9 }}>{Number(p.score) || 0} pts</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {players.length > 0 && (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {ranked.map((p, i) => playerRow(p, i, false))}
            </div>
            <p style={{ margin: '16px 0 0', fontSize: '0.95rem', color: '#64748B' }}>
              Ranked by correct answers, then points, then time.{stillPlaying > 0 ? ` ${plural(stillPlaying, 'student')} had not finished; their scores so far are counted.` : ''}
            </p>
          </>
        )}
      </div>
    );
  }

  // Lobby and game
  const joinUrl = `${JOIN_URL}?pin=${session.pin_code}`;
  const playing = status === 'active';
  return (
    <div style={card}>
      <div style={{ display: 'flex', gap: '32px', alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ flex: playing ? '0 0 260px' : '1 1 340px', background: '#F8FAFC', padding: playing ? '28px 24px' : '40px', borderRadius: '32px', border: '1px solid #E2E8F0', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ fontSize: playing ? '1rem' : '1.3rem', color: '#475569', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '8px' }}>Join at {JOIN_HOST}</div>
          <div style={{ fontSize: playing ? '3.4rem' : '5rem', color: '#0F172A', fontWeight: 800, letterSpacing: '6px', lineHeight: 1.1, marginBottom: '20px' }}>{session.pin_code}</div>
          <div style={{ background: '#fff', padding: playing ? '14px' : '20px', borderRadius: '24px', boxShadow: '0 10px 25px rgba(0,0,0,0.05)', marginBottom: '24px' }}>
            <QRCodeSVG value={joinUrl} size={playing ? 140 : 220} level="M" marginSize={1} title="Scan to join the game" />
          </div>
          <div style={{ fontSize: '0.95rem', color: '#64748B', marginBottom: '20px', lineHeight: 1.5 }}>{session.quiz_id}<br />{teams ? 'Tug-of-War' : 'Individual'} · {session.time_limit ? `${session.time_limit} seconds` : 'No time limit'}</div>
          {status === 'waiting' ? (
            <>
              <button onClick={startGame} disabled={busy || players.length === 0}
                style={{ width: '100%', background: '#10B981', color: '#fff', padding: '16px', fontSize: '1.2rem', fontWeight: 700, borderRadius: '9999px', border: 'none', cursor: busy || players.length === 0 ? 'default' : 'pointer', opacity: busy || players.length === 0 ? 0.5 : 1, boxShadow: '0 10px 20px rgba(16,185,129,0.25)', fontFamily: 'inherit' }}>
                {busy ? 'Starting...' : 'Start game'}
              </button>
              {players.length === 0 && <div style={{ marginTop: '10px', fontSize: '0.9rem', color: '#94A3B8' }}>Start opens when the first student joins.</div>}
              <button onClick={cancelLobby} disabled={busy} style={{ marginTop: '14px', padding: '6px', border: 'none', background: 'none', color: '#64748B', fontWeight: 600, fontSize: '0.95rem', cursor: 'pointer', fontFamily: 'inherit' }}>Cancel this game</button>
            </>
          ) : (
            <button onClick={() => stillPlaying > 0 ? setConfirmEnd(true) : endGame()} disabled={busy}
              style={{ width: '100%', background: '#EF4444', color: '#fff', padding: '16px', fontSize: '1.2rem', fontWeight: 700, borderRadius: '9999px', border: 'none', cursor: 'pointer', boxShadow: '0 10px 20px rgba(239,68,68,0.25)', fontFamily: 'inherit' }}>
              {busy ? 'Ending...' : 'End game and show results'}
            </button>
          )}
        </div>

        <div style={{ flex: '1 1 420px', minWidth: 0, background: '#fff', borderRadius: '32px', border: '1px solid #E2E8F0', padding: '28px', maxHeight: '760px', overflowY: 'auto' }}>
          {teams && playing && teamBar()}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '20px', borderBottom: '1px solid #E2E8F0', paddingBottom: '16px', flexWrap: 'wrap' }}>
            <h3 style={{ fontSize: '1.7rem', color: '#0F172A', margin: 0 }}>{status === 'waiting' ? 'Waiting for players' : 'Live leaderboard'}</h3>
            <span style={pill('#F1F5F9', '#475569')}>{playing ? `${doneCount} of ${players.length} done` : `${plural(players.length, 'player')} joined`}</span>
          </div>

          {players.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '60px 20px', color: '#94A3B8', fontSize: '1.2rem' }}>Students scan the code or go to {JOIN_HOST} and type the PIN.</div>
          ) : status === 'waiting' ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              {[...players].sort((a, b) => String(a.nickname).localeCompare(String(b.nickname))).map(p => (
                <span key={p.id} style={{ padding: '10px 18px', borderRadius: '9999px', fontSize: '1.2rem', fontWeight: 700, background: teams ? (p.team === 'blue' ? '#EFF6FF' : '#FEF2F2') : '#F1F5F9', color: teams ? TEAM_COLOR[p.team as Team] || '#0F172A' : '#0F172A', border: `1px solid ${teams ? TEAM_SOFT[p.team as Team] || '#E2E8F0' : '#E2E8F0'}` }}>{p.nickname}</span>
              ))}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {ranked.map((p, i) => playerRow(p, i, !teams && i === 0))}
            </div>
          )}
        </div>
      </div>

      {confirmEnd && createPortal(
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(15,23,42,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', fontFamily: 'inherit' }}>
          <div role="alertdialog" aria-modal="true" aria-label="End the game?" style={{ background: '#fff', borderRadius: '24px', padding: '32px', width: '100%', maxWidth: '420px', textAlign: 'center', boxShadow: '0 20px 40px rgba(0,0,0,0.15)' }}>
            <h3 style={{ margin: '0 0 12px', color: '#0F172A', fontSize: '1.4rem' }}>End the game now?</h3>
            <p style={{ color: '#475569', margin: '0 0 24px', lineHeight: 1.5 }}>{plural(stillPlaying, 'student')} {stillPlaying === 1 ? 'is' : 'are'} still answering. Their scores so far will count.</p>
            <div style={{ display: 'flex', gap: '12px' }}>
              <button onClick={() => setConfirmEnd(false)} style={{ flex: 1, padding: '14px', background: '#F1F5F9', color: '#475569', borderRadius: '12px', fontWeight: 600, border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: '1rem' }}>Keep playing</button>
              <button onClick={endGame} style={{ flex: 1, padding: '14px', background: '#EF4444', color: '#fff', borderRadius: '12px', fontWeight: 600, border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: '1rem' }}>End game</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};