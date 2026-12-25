// ExamDisplay.tsx
// The projector screen: /exam/display/:code. A clock with the check-in code, or the student whose turn it is.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { getSupabaseClient } from '../supabaseClient';

interface Exam { id: string; code: string; title: string; starts_at: string | null; ends_at: string | null; display_mode: string; current_entry_id: string | null; is_open: boolean; stay_open: boolean; created_at: string }
interface Entry { id: string; name: string; session_label: string | null; status: string; joined_at: string; queue_at: string | null }
const INK = '#14182F', PURPLE = '#4338CA', GREY = '#4A516B';
// Every size is a share of the screen, so it looks the same on any projector.
const u = (n: number) => `calc(var(--u) * ${n})`;
const place = (e: Entry) => new Date(e.queue_at || e.joined_at).getTime();

/** The largest size at which the name fits, on one line or on two. */
const fit = (name: string, width: number, height: number, most: number): { size: number; lines: string[] } => {
  const c = document.createElement('canvas').getContext('2d'); if (!c) return { size: most * 0.6, lines: [name] };
  c.font = '600 100px Fredoka, sans-serif';
  const long = (t: string) => Math.max(1, c.measureText(t).width) / 100, one = Math.min(most, width / long(name)), words = name.split(' ');
  let best = { size: one, lines: [name] };
  for (let i = 1; i < words.length; i++) {
    const l = [words.slice(0, i).join(' '), words.slice(i).join(' ')], size = Math.min(most, width / Math.max(...l.map(long)), height / 2 / 1.04);
    if (size > best.size * (best.lines.length === 1 ? 1.35 : 1)) best = { size, lines: l };
  }
  return best;
};
const Name: React.FC<{ name: string }> = ({ name }) => {
  const box = useRef<HTMLDivElement>(null), [at, setAt] = useState({ size: 100, lines: [name] });
  useLayoutEffect(() => {
    const go = () => { const b = box.current; if (b) setAt(fit(name, b.clientWidth * 0.98, window.innerHeight * 0.42, b.clientWidth * 0.142)); };
    go(); let on = true; document.fonts?.load?.('600 100px Fredoka').then(() => { if (on) go(); }).catch(() => undefined);
    window.addEventListener('resize', go); return () => { on = false; window.removeEventListener('resize', go); };
  }, [name]);
  return <div ref={box} style={{ width: '100%' }}><h1 style={{ margin: `${u(8)} 0 ${u(14)}`, color: INK, fontSize: at.size, fontWeight: 600, lineHeight: 1.04, letterSpacing: '-.02em', whiteSpace: 'nowrap' }}>{at.lines.map(l => <span key={l} style={{ display: 'block' }}>{l}</span>)}</h1></div>;
};

export const ExamDisplay: React.FC = () => {
  const { code: raw } = useParams(), code = (raw || '').toUpperCase().trim();
  const db = useRef<any>(null); if (!db.current) db.current = getSupabaseClient();
  const [q, setQ] = useState<Exam | null>(null), [list, setList] = useState<Entry[]>([]), [state, setState] = useState<'loading' | 'none' | 'net' | 'ok'>('loading'), [now, setNow] = useState(() => Date.now());

  // The exam and the list are always read together. Changes arrive at once, and a check every
  // 8 seconds finds what a weak connection missed. The last good screen stays while it is offline.
  const turn = useRef(0);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const x = await db.current.from('exam_queues').select('id,code,title,starts_at,ends_at,display_mode,current_entry_id,is_open,stay_open,created_at').eq('code', code).maybeSingle();
      if (x.error) throw x.error;
      if (!x.data) { if (turn.current === mine) setState('none'); return; }
      const e = await db.current.from('exam_queue_entries').select('id,name,session_label,status,joined_at,queue_at').eq('queue_id', x.data.id);
      if (e.error) throw e.error;
      if (turn.current === mine) { setQ(x.data); setList(e.data || []); setState('ok'); }
    } catch (e) { console.error('ExamDisplay load:', e); if (turn.current === mine) setState(s => (s === 'ok' ? s : 'net')); }
  }, [code]);
  useEffect(() => {
    load(); const t = setInterval(load, 8000), back = () => { if (document.visibilityState === 'visible') load(); };
    window.addEventListener('online', load); document.addEventListener('visibilitychange', back);
    return () => { turn.current++; clearInterval(t); window.removeEventListener('online', load); document.removeEventListener('visibilitychange', back); };
  }, [load]);
  const id = q?.id;
  useEffect(() => {
    if (!id) return;
    let wait: ReturnType<typeof setTimeout> | undefined; const soon = () => { clearTimeout(wait); wait = setTimeout(load, 150); }, c = db.current;
    const ch = c.channel(`exam_show_${id}_${Math.random().toString(36).slice(2)}`).on('postgres_changes', { event: '*', schema: 'public', table: 'exam_queue_entries', filter: `queue_id=eq.${id}` }, soon).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'exam_queues', filter: `id=eq.${id}` }, soon).subscribe();
    return () => { clearTimeout(wait); c.removeChannel(ch); };
  }, [id, load]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  // ── The sound when a student is called ────────────────────────────────────
  const audio = useRef<AudioContext | null>(null), [sound, setSound] = useState(false);
  useEffect(() => {
    const on = () => { try { audio.current = audio.current || new AudioContext(); audio.current.resume(); setSound(true); } catch { /* no sound */ } };
    window.addEventListener('click', on); window.addEventListener('keydown', on);
    return () => { window.removeEventListener('click', on); window.removeEventListener('keydown', on); };
  }, []);
  const before = useRef<string | null | undefined>(undefined), turnId = q ? q.current_entry_id : undefined;
  useEffect(() => {
    if (turnId === undefined) return;
    const c = audio.current;
    if (before.current !== undefined && turnId && turnId !== before.current && c) [[880, 0], [1174.66, 0.16]].forEach(([f, d]) => { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + d; o.frequency.value = f; o.connect(g); g.connect(c.destination); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.22, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55); o.start(t); o.stop(t + 0.6); });
    before.current = turnId;
  }, [turnId]);

  const order = useMemo(() => [...list].sort((a, b) => place(a) - place(b) || a.name.localeCompare(b.name)), [list]);
  const speaker = order.find(e => e.id === q?.current_entry_id) || order.find(e => e.status === 'speaking') || null, next = order.filter(e => e.status === 'waiting');

  const frame = (inside: React.ReactNode, style?: React.CSSProperties) => <div className="xd" style={style}><style>{`@import url('https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600&display=swap'); body { margin: 0; } .xd { --u: min(0.0625vw, 0.11111vh); position: fixed; inset: 0; z-index: 1000; display: flex; flex-direction: column; box-sizing: border-box; overflow: hidden; background: #fff; color: ${INK}; font-family: Fredoka, sans-serif; font-variant-numeric: tabular-nums; line-height: 1.2; } .xd * { box-sizing: border-box; font-family: inherit; } @keyframes xdIn { from { transform: scale(.94); opacity: .3; } } .xd .in { animation: xdIn .5s ease-out; } @media (prefers-reduced-motion: reduce) { .xd .in { animation: none; } }`}</style>{inside}</div>;
  if (state !== 'ok' || !q) return frame(<div style={{ margin: 'auto', textAlign: 'center' }}><div style={{ fontSize: u(80), fontWeight: 600 }}>{state === 'loading' ? 'Loading…' : state === 'net' ? 'No connection' : 'This exam is not available'}</div><div style={{ marginTop: u(14), color: GREY, fontSize: u(34) }}>{state === 'net' ? 'The screen tries again by itself.' : state === 'none' ? `Code ${code}. An exam stays on this screen until one day after it ends.` : ''}</div></div>);

  const d = new Date(now), time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, ''), hm = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '');
  const start = new Date(q.starts_at || q.created_at).getTime(), end = q.ends_at ? new Date(q.ends_at).getTime() : 0, soon = now < start, left = Math.max(0, end - now), min = Math.ceil(left / 60_000);
  const share = !end || soon ? 1 : end > start ? Math.min(1, left / (end - start)) : 0;
  const words = !end ? '' : soon ? `Starts at ${hm(q.starts_at || q.created_at)}` : !left ? 'Time is up' : min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''} left` : `${min} min left`;
  const open = q.is_open && (!end || now < end || q.stay_open), host = window.location.host;
  const qr = `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(`${window.location.origin}/exam/${q.code}`)}`;
  const hint = !sound && <div style={{ position: 'absolute', left: '50%', top: u(16), transform: 'translateX(-50%)', padding: `${u(6)} ${u(18)}`, borderRadius: u(20), background: INK, color: '#fff', fontSize: u(20), whiteSpace: 'nowrap' }}>Click the screen once to turn on the sound</div>;

  if (q.display_mode !== 'speaking') return frame(<>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: u(30), padding: `${u(48)} ${u(72)} 0` }}><div style={{ fontSize: u(48), fontWeight: 600 }}>{q.title}</div><div style={{ color: GREY, fontSize: u(34), whiteSpace: 'nowrap' }}>{d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</div></div>
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: u(150), minHeight: 0, paddingBottom: u(26) }}>
      <div style={{ position: 'relative', width: u(640), height: u(640), flex: 'none' }}><svg viewBox="0 0 640 640" fill="none" strokeWidth="34" aria-hidden="true" style={{ display: 'block', width: '100%', height: '100%' }}><circle cx="320" cy="320" r="296" stroke="#E3E5F1" />{share > 0.003 && <circle cx="320" cy="320" r="296" stroke={PURPLE} strokeLinecap={share < 1 ? 'round' : 'butt'} pathLength={100} strokeDasharray={share < 1 ? `${share * 100} 100` : undefined} transform={`rotate(${-90 + (1 - share) * 360} 320 320)`} />}</svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}><div style={{ fontSize: u(time.length > 4 ? 190 : 220), fontWeight: 600, lineHeight: 0.95, letterSpacing: '-.02em' }}>{time}</div>{words && <div style={{ marginTop: u(18), color: !left && !soon ? '#B42318' : PURPLE, fontSize: u(54), fontWeight: 600 }}>{words}</div>}{end > 0 && <div style={{ marginTop: u(6), color: GREY, fontSize: u(34) }}>{left ? 'Ends' : 'Ended'} {hm(q.ends_at as string)}</div>}</div></div>
      {open && <div style={{ width: u(520), flex: 'none', textAlign: 'center' }}><div style={{ fontSize: u(58), fontWeight: 600, lineHeight: 1.1 }}>Scan to check in</div><div style={{ display: 'inline-block', margin: `${u(24)} 0 ${u(18)}`, padding: u(24), border: `${u(10)} solid ${PURPLE}`, borderRadius: u(34), lineHeight: 0 }}><img src={qr} alt="Scan to check in" style={{ width: u(330), height: u(330) }} /></div>
        <div style={{ color: GREY, fontSize: u(30) }}>{host}/exam</div><div style={{ paddingLeft: u(8), fontSize: u(72), fontWeight: 600, letterSpacing: u(8), lineHeight: 1.1 }}>{q.code}</div><div style={{ marginTop: u(16), fontSize: u(34), fontWeight: 500 }}>Then put your phone away</div></div>}
    </div>{hint}</>);

  const cards = next.slice(0, 3), box: React.CSSProperties = { display: 'flex', flex: 1, flexDirection: 'column', justifyContent: 'center', minWidth: 0, maxWidth: u(600), minHeight: u(196), padding: `${u(12)} ${u(30)}`, borderRadius: u(22) };
  return frame(<>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: u(30), padding: `${u(48)} ${u(72)} 0` }}><div><div style={{ fontSize: u(48), fontWeight: 600 }}>{q.title}</div>{end > 0 && <div style={{ color: GREY, fontSize: u(34) }}>{left ? 'Ends' : 'Ended'} {hm(q.ends_at as string)}</div>}</div><div style={{ fontSize: u(120), fontWeight: 600, lineHeight: 0.9, letterSpacing: '-.02em' }}>{time}</div></div>
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: 0, padding: `0 ${u(72)}`, textAlign: 'center' }}>
      {speaker ? <div className="in" key={speaker.id}><div style={{ color: PURPLE, fontSize: u(50), fontWeight: 600 }}>Your turn</div><Name name={speaker.name} />{speaker.session_label && <div style={{ color: GREY, fontSize: u(46), fontWeight: 500 }}>{speaker.session_label}</div>}</div>
        : <div><div style={{ fontSize: u(130), fontWeight: 600, letterSpacing: '-.02em' }}>{next.length || !order.length ? 'Please wait' : 'Speaking is finished'}</div><div style={{ marginTop: u(8), color: GREY, fontSize: u(42) }}>{next.length ? 'Your name will be on this screen.' : order.length ? 'Thank you' : 'Speaking starts soon.'}</div></div>}
    </div>
    {(cards.length > 0 || open) && <div style={{ display: 'flex', gap: u(28), alignItems: 'stretch', padding: `${u(40)} ${u(72)}`, background: '#E4E3F8' }}>
      {cards.map((e, i) => <div key={e.id} style={{ ...box, background: i ? '#fff' : PURPLE, color: i ? INK : '#fff' }}><div style={{ color: i ? GREY : '#fff', fontSize: u(30), fontWeight: i ? 400 : 500 }}>{['Next', 'Second', 'Third'][i]}</div><div style={{ fontSize: u(e.name.length > 17 ? 38 : 48), fontWeight: i ? 500 : 600, lineHeight: 1.1, overflowWrap: 'anywhere' }}>{e.name}</div></div>)}
      {!cards.length && <div style={{ display: 'flex', flex: 1, alignItems: 'center', justifyContent: 'flex-end', color: GREY, fontSize: u(40), fontWeight: 500 }}>Arrived late? Scan to check in</div>}
      {open && <div style={{ width: u(196), flex: 'none', marginLeft: 'auto', padding: `${u(18)} ${u(18)} ${u(10)}`, borderRadius: u(22), background: '#fff', textAlign: 'center' }}><img src={qr} alt="Scan to check in" style={{ display: 'block', width: u(150), height: u(150), margin: '0 auto' }} /><div style={{ marginTop: u(4), fontSize: u(26), fontWeight: 600, letterSpacing: u(2) }}>{q.code}</div></div>}</div>}
    {hint}</>);
};
