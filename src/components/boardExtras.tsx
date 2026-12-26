// boardExtras.tsx
// Two small helpers for the class: the timer and the feedback page.
import React, { useEffect, useRef, useState } from 'react';
import { BoardIcon } from './boardUi';
import type { Heard } from './boardStore';

// ── Timer ───────────────────────────────────────────────────────────────────
// The clock lives outside the page, so it goes on when you open another board or a lesson.
const clock = { left: 0, end: 0, run: false, on: false };
const face = (): string => { if (!clock.on) return ''; const s = Math.ceil((clock.run ? Math.max(0, clock.end - Date.now()) : clock.left) / 1000); return s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'Time'; };

/** Reads your own time: 7, 1.5 or 1:30. In minutes, or 0 when it is not a time. */
const minutes = (t: string): number => {
  const v = t.trim().replace(',', '.'), c = v.match(/^(\d{1,3}):([0-5]\d)$/), n = c ? Number(c[1]) + Number(c[2]) / 60 : /^(\d{1,3}(\.\d*)?|\.\d+)$/.test(v) ? Number(v) : 0;
  return n >= 1 / 60 && n <= 180 ? n : 0;
};
let lastOwn = '';   // your last own time is ready again the next time you open the timer

export const Timer: React.FC = () => {
  const [own, setOwn] = useState(''), [now, setNow] = useState(face), [open, setOpen] = useState(false), [, turn] = useState(0), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // It asks the real time, so it is right also after this tab was in the background.
    const tick = () => { if (clock.run && Date.now() >= clock.end) { clock.run = false; clock.left = 0; } setNow(face()); };
    const t = setInterval(tick, 200); document.addEventListener('visibilitychange', tick); return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); };
  }, []);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); setOpen(false); } };
    addEventListener('pointerdown', away, true); addEventListener('keydown', esc, true);
    return () => { removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc, true); };
  }, [open]);
  const show = () => { setNow(face()); turn(n => n + 1); };
  const start = (min: number) => { clock.left = min * 60000; clock.end = Date.now() + clock.left; clock.run = clock.on = true; setOpen(false); show(); };
  const pause = () => { if (clock.run) { clock.left = Math.max(0, clock.end - Date.now()); clock.run = false; } else { clock.end = Date.now() + clock.left; clock.run = true; } show(); };
  const over = now === 'Time';
  return <div className="bd-timer" ref={box}>
    <button type="button" className={`bd-tb${over ? ' over' : ''}`} title="Timer" aria-label={now ? `Timer, ${now}` : 'Timer'} aria-expanded={open} onClick={() => { setOwn(lastOwn); setOpen(o => !o); }}><BoardIcon name="timer" />{now && <b>{now}</b>}</button>
    {open && <div className="bd-tpop">{[1, 2, 3, 5, 10, 15].map(m => <button key={m} type="button" className="bd-btn" onClick={() => start(m)}>{m} min</button>)}
      <form onSubmit={e => { e.preventDefault(); const m = minutes(own); if (m) { lastOwn = own.trim(); start(m); } }}>
        {/* The keys you press here never move the lesson or the board behind it. */}
        <input className="bd-in" aria-label="Your own time in minutes" placeholder="7 or 1:30" inputMode="text" autoComplete="off" maxLength={6} value={own} onFocus={e => e.target.select()} onChange={e => setOwn(e.target.value)} onKeyDown={e => e.stopPropagation()} /><span>min</span><button type="submit" className="bd-btn main" disabled={!minutes(own)}>Start</button></form>
      {now && <div>{over ? <button type="button" className="bd-btn main" onClick={() => start(1)}>1 more min</button> : <button type="button" className="bd-btn main" onClick={pause}>{clock.run ? 'Pause' : 'Continue'}</button>}<button type="button" className="bd-btn" onClick={() => { clock.on = clock.run = false; setOpen(false); show(); }}>Remove</button></div>}</div>}
  </div>;
};

// ── Feedback ────────────────────────────────────────────────────────────────
/** The words of the correction, and which of them are new. */
const changes = (a: string, b: string): [string, boolean][] => {
  const key = (s: string) => s.toLowerCase().replace(/’/g, "'").replace(/[.,!?;:"“”]/g, ''), A = a.split(/\s+/).filter(Boolean), B = b.split(/\s+/).filter(Boolean);
  const L = Array.from({ length: A.length + 1 }, () => new Array<number>(B.length + 1).fill(0));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) L[i][j] = key(A[i]) === key(B[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: [string, boolean][] = []; let i = 0, j = 0;
  while (j < B.length) { if (i < A.length && key(A[i]) === key(B[j])) { out.push([B[j], false]); i++; j++; } else if (i < A.length && L[i + 1][j] >= L[i][j + 1]) i++; else { out.push([B[j], true]); j++; } }
  return out;
};
const QUIET = { writingsuggestions: 'false', 'data-gramm': 'false', autoCorrect: 'off', autoCapitalize: 'off' } as Record<string, string>;

export const Feedback: React.FC<{ rows: Heard[]; onRows: (r: Heard[]) => void; typed: string; setTyped: (t: string) => void }> = ({ rows, onRows, typed, setTyped }) => {
  const [edit, setEdit] = useState<{ i: number; k: 'a' | 'b' } | null>(null), [gone, setGone] = useState<{ i: number; r: Heard } | null>(null), form = useRef<HTMLInputElement>(null);
  const put = (i: number, n: Partial<Heard>) => onRows(rows.map((r, j) => j === i ? { ...r, ...n } : r));
  const next = rows.findIndex(r => r.b.trim() && !r.open), more = () => { if (next >= 0) { put(next, { open: true }); requestAnimationFrame(() => document.getElementById(`bd-fb-${next}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })); } };
  const moreRef = useRef(more); moreRef.current = more;
  // Enter shows the next correction, when you are not typing.
  useEffect(() => { const k = (e: KeyboardEvent) => {
    // Without this, the browser would take back your last typing in a field you are no longer looking at.
    if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key) && !(e.target as HTMLElement).closest?.('input')) { e.preventDefault(); return; }
    if (e.key !== 'Enter' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.('input,button,select,a,[role=dialog]') || document.querySelector('.bd-menu, .bd-back, .bd-tpop')) return; e.preventDefault(); moreRef.current(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const field = (i: number, k: 'a' | 'b') => <input className="bd-in" autoFocus aria-label={k === 'a' ? `Sentence ${i + 1}` : `Correction ${i + 1}`} autoComplete="off" spellCheck={false} maxLength={300} {...QUIET} value={rows[i][k]} onChange={e => put(i, { [k]: e.target.value })} onBlur={() => setEdit(null)} onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); } }} />;
  return <section className="bd-fb"><div>
    <div className="bd-sh"><h2>Feedback</h2><div>{gone && <button type="button" className="bd-btn" onClick={() => { onRows([...rows.slice(0, gone.i), gone.r, ...rows.slice(gone.i)]); setGone(null); }}><BoardIcon name="undo" />Bring back</button>}<button type="button" className="bd-btn main" disabled={next < 0} title="Enter" onClick={more}>Show next correction</button></div></div>
    {rows.map((r, i) => <div className="row" key={i} id={`bd-fb-${i}`}>
      <span className="n">{i + 1}</span>{edit?.i === i && edit.k === 'a' ? field(i, 'a') : <p title="Click to change" onClick={() => setEdit({ i, k: 'a' })}>{r.a}</p>}
      <button type="button" className="bd-btn" disabled={!r.b.trim()} onClick={() => { setEdit(null); put(i, { open: !r.open }); }}>{r.open ? 'Hide' : 'Show'}</button>
      <button type="button" className="bd-sq" aria-label={`Delete sentence ${i + 1}`} onClick={() => { setGone({ i, r }); setEdit(null); onRows(rows.filter((_, j) => j !== i)); }}><BoardIcon name="close" /></button>
      <div className="fix">{r.open ? edit?.i === i && edit.k === 'b' ? field(i, 'b') : <p title="Click to change" onClick={() => setEdit({ i, k: 'b' })}>{changes(r.a, r.b).map(([w, n], k) => <React.Fragment key={k}>{k ? ' ' : ''}{n ? <b>{w}</b> : w}</React.Fragment>)}</p>
        : <input className="bd-in mask" aria-label={`Correction for sentence ${i + 1}`} placeholder="Your correction. The class sees only dots" autoComplete="off" spellCheck={false} maxLength={300} {...QUIET} value={r.b} onChange={e => put(i, { b: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); form.current?.focus(); } }} />}</div>
    </div>)}
    <form onSubmit={e => { e.preventDefault(); const a = typed.trim().replace(/\s+/g, ' '); if (!a) return; setGone(null); onRows([...rows, { a, b: '', open: false }]); setTyped(''); requestAnimationFrame(() => form.current?.scrollIntoView({ block: 'nearest' })); }}><input ref={form} className="bd-in" aria-label="A sentence you hear" placeholder="Type a sentence you hear, then press Enter" autoComplete="off" spellCheck={false} maxLength={300} {...QUIET} value={typed} onChange={e => setTyped(e.target.value)} /><button type="submit" className="bd-btn">Add</button></form>
  </div></section>;
};
