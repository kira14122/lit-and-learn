// examUi.tsx
// Exam Mode: small shared parts (icons, dialog, menu) and the styles. It uses the same base look as Grading.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { getSupabaseClient } from '../supabaseClient';

export type Toast = (text: string, type: 'success' | 'error') => void;

/** The database, signed in as you. The same connection is used again until the sign-in is renewed. */
export const useDb = () => {
  const { getToken } = useAuth();
  const ask = useRef(getToken); ask.current = getToken;
  const kept = useRef<{ token: string; db: any } | null>(null);
  return useCallback(async () => {
    const token = (await ask.current({ template: 'supabase' })) || '';
    if (kept.current?.token !== token) { kept.current?.db.auth?.stopAutoRefresh?.(); kept.current = { token, db: getSupabaseClient(token) }; }
    return kept.current.db;
  }, []);
};

const PATHS: Record<string, React.ReactNode> = {
  back: <path d="m15 18-6-6 6-6" />, close: <path d="M6 6l12 12M18 6 6 18" />,
  check: <path d="M20 6 9 17l-5-5" />,
  more: <><circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="19" cy="12" r="1.2" /></>,
};
export const Icon: React.FC<{ name: string; size?: number }> = ({ name, size = 18 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>;

export const Dialog: React.FC<{ label: string; onClose: () => void; wide?: boolean; children: React.ReactNode }> = ({ label, onClose, wide, children }) => {
  const ref = useRef<HTMLDivElement>(null), close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null, el = ref.current;
    if (el && !el.contains(document.activeElement)) (el.querySelector<HTMLElement>('[data-first]') || el).focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
      if (e.key !== 'Tab' || !el) return;
      const all = Array.from(el.querySelectorAll<HTMLElement>('button:not(:disabled),input,select,textarea')); if (!all.length) return;
      const edge = e.shiftKey ? all[0] : all[all.length - 1];
      if (document.activeElement === edge || !el.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? all[all.length - 1] : all[0]).focus(); }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); before?.focus?.(); };
  }, []);
  return <div className="gf-back" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className="gf-dlg" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={ref} style={{ outline: 'none', maxHeight: '92vh', overflowY: 'auto', ...(wide ? { width: 'min(900px,100%)' } : {}) }}>{children}</div></div>;
};

export interface Ask { title: string; text?: string; yes: string; no?: string; red?: boolean; onYes: () => void }
/** A question with two buttons. */
export const Question: React.FC<{ ask: Ask; onClose: () => void }> = ({ ask, onClose }) => (
  <Dialog label={ask.title} onClose={onClose}><h2>{ask.title}</h2>{ask.text && <p style={{ margin: '10px 0 0' }}>{ask.text}</p>}
    <div className="em-btns"><button type="button" className="gf-btn" data-first onClick={onClose}>{ask.no || 'Cancel'}</button><button type="button" className={`gf-btn ${ask.red ? 'em-red' : 'main'}`} onClick={() => { onClose(); ask.onYes(); }}>{ask.yes}</button></div></Dialog>
);

export const Menu: React.FC<{ label: string; items: { text: string; red?: boolean; go: () => void }[] }> = ({ label, items }) => {
  const [open, setOpen] = useState(false), ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }, esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('focusin', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('focusin', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return <span className="em-more" ref={ref}><button type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen(o => !o)}><Icon name="more" size={20} /></button>
    {open && <span className="em-menu">{items.map(i => <button key={i.text} type="button" className={i.red ? 'red' : ''} onClick={() => { setOpen(false); i.go(); }}>{i.text}</button>)}</span>}</span>;
};

export const EXAM_CSS = `
.gf .em-top { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 64px; padding-bottom: 18px; } .gf .em-top h1 { font-size: 30px; } .em-top > div { display: flex; gap: 12px; }
.em-dot { display: inline-flex; align-items: center; gap: 9px; font-weight: 600; font-size: 15px; } .em-dot i { flex: none; width: 8px; height: 8px; border-radius: 50%; background: #A9B0C7; } .em-dot.ok { color: #08764F; } .em-dot.ok i { background: #0E9F6E; } .em-dot.todo i { background: #E39A1B; } .em-dot.plain { font-weight: 500; font-size: 16px; }
.em-today { display: flex; align-items: center; gap: 34px; margin-bottom: 18px; padding: 28px 32px; border: 1px solid #4338CA; border-radius: 16px; background: #fff; box-shadow: 0 14px 30px -20px rgba(20,24,47,.35); } .em-today > div:first-child { flex: 1; min-width: 0; } .gf .em-today h2 { margin: 7px 0 3px; font-size: 27px; overflow-wrap: anywhere; }
.em-figs { display: flex; } .em-figs div { padding: 0 28px; } .em-figs div + div { border-left: 1px solid #E1E4ED; } .em-figs b { display: block; font-size: 32px; font-weight: 700; line-height: 1.1; } .em-figs span { color: #565D78; font-size: 15px; white-space: nowrap; }
.em-list { margin-bottom: 18px; border: 1px solid #E1E4ED; border-radius: 16px; background: #fff; box-shadow: 0 1px 2px rgba(20,24,47,.04); } .em-list > header { display: flex; align-items: center; justify-content: space-between; min-height: 74px; padding: 12px 32px; } .gf .em-list h2 { font-size: 21px; } .em-list > header input { width: 260px; height: 42px; margin: 0; }
.em-row { display: grid; grid-template-columns: minmax(0,1.5fr) 130px minmax(0,1fr) minmax(0,1.1fr) 132px; gap: 20px; align-items: center; min-height: 72px; padding: 8px 22px 8px 32px; border-top: 1px solid #E8EBF2; color: #565D78; } .em-row b { display: block; color: #14182F; font-size: 17px; font-weight: 600; overflow-wrap: anywhere; } .em-row small { font-size: 15px; } .em-row > :last-child { display: flex; justify-content: flex-end; align-items: center; gap: 6px; } .em-row .em-dot { color: #14182F; }
.em-more { position: relative; display: inline-flex; } .em-more > button { display: inline-flex; align-items: center; justify-content: center; width: 42px; height: 42px; padding: 0; border: 0; border-radius: 10px; background: none; color: #565D78; } .em-more > button:hover, .em-more > button[aria-expanded=true] { background: #ECEEF5; color: #14182F; }
.em-menu { position: absolute; right: 0; top: 44px; z-index: 30; display: block; min-width: 250px; padding: 7px; border: 1px solid #E1E4ED; border-radius: 13px; background: #fff; box-shadow: 0 24px 50px -18px rgba(20,24,47,.4); } .em-menu button { display: block; width: 100%; min-height: 44px; padding: 6px 13px; border: 0; border-radius: 9px; background: none; color: #14182F; font-size: 16px; font-weight: 500; text-align: left; } .em-menu button:hover { background: #F1F2F8; } .em-menu .red { color: #B42318; }
.em-btns { display: flex; justify-content: flex-end; gap: 10px; margin-top: 24px; } .gf-btn.em-red { border-color: #B42318; background: #B42318; color: #fff; } .gf-btn.em-red:hover:not(:disabled) { background: #93190F; } .em-err { margin: 14px 0 0; color: #B42318; font-size: 15px; font-weight: 600; }

.em-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 26px; min-height: 60px; padding-bottom: 12px; } .em-bar .gh-home { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0; border: 0; background: none; color: #14182F; font-size: 23px; font-weight: 500; text-align: left; } .em-bar .gh-home:hover { color: #4338CA; }
.em-bar nav { display: flex; gap: 4px; flex: 1; } .em-bar nav button { height: 44px; padding: 0 16px; border: 0; border-radius: 10px; background: none; color: #565D78; font-size: 16px; font-weight: 600; white-space: nowrap; } .em-bar nav button:hover { background: #ECEEF5; } .em-bar nav button[aria-current] { background: #4338CA; color: #fff; }
.em-proj { display: flex; align-items: center; gap: 10px; color: #565D78; font-size: 15px; } .em-seg { display: inline-flex; padding: 3px; border-radius: 11px; background: #E6E8F0; } .em-seg button { height: 36px; padding: 0 13px; border: 0; border-radius: 8px; background: none; color: #565D78; font-size: 15px; font-weight: 600; } .em-seg button[aria-pressed=true] { background: #fff; color: #4338CA; box-shadow: 0 1px 3px rgba(20,24,47,.14); }
.em-warn { display: flex; align-items: center; gap: 14px; padding: 10px 16px; border-radius: 12px; background: #FEF8EA; color: #7A4A00; } .em-warn span { flex: 1; min-width: 0; overflow-wrap: anywhere; } .em-warn + .em-warn { margin-top: 8px; } .em-off { margin-bottom: 12px; }

.em-check { flex: 1; display: grid; grid-template-columns: 372px minmax(0,1fr); min-height: 640px; }
.em-qr { display: flex; flex-direction: column; align-items: center; padding: 28px 34px 30px; border-right: 1px solid #E8EBF2; border-radius: 16px 0 0 16px; background: #FBFBFD; text-align: center; } .em-qr .em-dot { font-size: 16px; } .em-qr .em-dot.shut { color: #B42318; } .em-qr .em-dot.shut i { background: #D92D20; } .em-qr p { margin: 3px 0 0; color: #565D78; font-size: 15px; }
.em-qr .q { margin: 20px 0 14px; padding: 16px; border: 1px solid #E1E4ED; border-radius: 16px; background: #fff; line-height: 0; } .em-qr .q.shut { opacity: .3; } .em-qr img { width: 224px; height: 224px; } .em-qr strong { font-size: 32px; font-weight: 700; letter-spacing: 4px; line-height: 1.2; } .em-qr > .gf-btn { width: 100%; margin-top: auto; }
.em-in { display: flex; flex-direction: column; min-width: 0; padding: 24px 32px 26px; } .em-inhead { display: flex; align-items: center; gap: 12px; padding-bottom: 14px; } .em-inhead h1 { flex: 1; } .em-inhead h1 small { margin-left: 10px; color: #565D78; font-family: inherit; font-size: 16px; }
.em-people { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 0 30px; margin-top: 8px; } .em-people > div { display: flex; align-items: center; gap: 12px; min-height: 52px; border-bottom: 1px solid #EEF0F5; } .em-people .no { width: 24px; flex: none; color: #565D78; font-size: 15px; } .em-people b { flex: 1; min-width: 0; font-weight: 600; overflow-wrap: anywhere; } .em-people small { flex: none; color: #565D78; font-size: 15px; }
.em-none { margin: 40px auto; max-width: 420px; color: #565D78; text-align: center; } .em-away { margin-top: auto; padding-top: 20px; color: #565D78; font-size: 15px; } .em-away p { margin: 3px 0 0; padding-top: 0; color: #14182F; font-size: 16px; }
.em-table { width: 100%; border-collapse: collapse; table-layout: fixed; } .em-table th { height: 42px; padding: 0 10px; border-bottom: 1px solid #E1E4ED; color: #565D78; font-size: 14px; font-weight: 600; text-align: left; } .em-table td { height: 50px; padding: 2px 10px; border-bottom: 1px solid #EEF0F5; font-size: 16px; font-weight: 500; overflow-wrap: anywhere; } .em-table .r { text-align: right; } .em-table td b { font-weight: 600; }
.em-table.scores tbody tr { cursor: pointer; } .em-table.scores tbody tr:hover { background: #F6F7FB; } .em-table .who { min-height: 40px; padding: 0; border: 0; background: none; color: #14182F; font-size: 16px; font-weight: 600; text-align: left; } .em-table tr:hover .who { color: #4338CA; } .em-table .miss { color: #7A4A00; font-weight: 600; }

.em-speak { flex: 1; display: grid; grid-template-columns: 300px minmax(0,1fr) 290px; min-height: 690px; } .em-queue { display: flex; flex-direction: column; min-width: 0; padding: 20px 10px; border-right: 1px solid #E8EBF2; border-radius: 16px 0 0 16px; background: #FBFBFD; } .em-queue > p { display: flex; justify-content: space-between; margin: 0; padding: 0 14px 10px; color: #565D78; font-size: 15px; } .em-qlist { flex: 1; position: relative; min-height: 420px; } .em-qlist > div { position: absolute; inset: 0; overflow-y: auto; }
.em-stu { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 46px; padding: 5px 14px; border: 1px solid transparent; border-radius: 10px; background: none; color: #14182F; font-size: 16px; font-weight: 500; line-height: 1.25; text-align: left; } .em-stu:hover { background: #F1F2F8; } .em-stu[aria-pressed=true] { border-color: #4338CA; background: #fff; font-weight: 600; } .em-stu .no { width: 22px; flex: none; color: #565D78; font-size: 15px; font-weight: 500; } .em-stu .n { flex: 1; min-width: 0; overflow-wrap: anywhere; } .em-stu.dim .n { color: #565D78; } .em-stu small { flex: none; font-size: 14px; font-weight: 600; color: #7A4A00; } .em-stu small.ok { color: #08764F; } .em-stu small.now { color: #4338CA; }
.em-mid { display: flex; flex-direction: column; min-width: 0; padding: 24px 38px 22px; } .em-who { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; margin-bottom: 14px; } .em-who > div { min-width: 0; } .gf .em-who h1 { margin: 2px 0 0; font-size: 30px; overflow-wrap: anywhere; } .em-who > span { display: flex; flex: none; gap: 8px; }
.em-mark { display: grid; grid-template-columns: minmax(0,1fr) 46px 84px 46px 36px; gap: 10px; align-items: center; min-height: 64px; border-top: 1px solid #E8EBF2; } .em-mark label { cursor: default; font-size: 18px; } .em-mark button { height: 46px; border: 1px solid #CDD2E0; border-radius: 10px; background: #fff; color: #14182F; font-size: 22px; line-height: 1; } .em-mark button:hover:not(:disabled) { background: #F1F2F8; } .em-mark input { width: 100%; height: 46px; border: 1px solid #CDD2E0; border-radius: 10px; background: #fff; color: #14182F; font-size: 22px; font-weight: 600; text-align: center; } .em-mark.bad input { border-color: #D92D20; background: #FDECEC; } .em-mark > span { color: #565D78; }
.em-note { display: block; padding-top: 14px; border-top: 1px solid #E8EBF2; } .em-note textarea { display: block; width: 100%; height: 70px; margin-top: 7px; padding: 10px 14px; border: 1px solid #CDD2E0; border-radius: 10px; background: #fff; color: #14182F; font-size: 16px; font-weight: 500; resize: none; }
.em-end { display: flex; align-items: center; justify-content: flex-end; gap: 12px; margin-top: auto; padding-top: 16px; } .em-end .gf-btn.main { height: 52px; padding: 0 24px; font-size: 17px; }
.em-side { min-width: 0; padding: 24px 26px; border-left: 1px solid #E8EBF2; color: #565D78; font-size: 15px; } .em-side > div + div { margin-top: 20px; padding-top: 20px; border-top: 1px solid #E1E4ED; } .em-side .big { display: block; color: #14182F; font-size: 46px; font-weight: 700; letter-spacing: -1px; line-height: 1.08; } .em-side .big.over { color: #B42318; } .em-side .nx { display: block; margin-top: 3px; color: #14182F; font-size: 18px; font-weight: 600; overflow-wrap: anywhere; }
.em-len { display: flex; gap: 8px; margin: 12px 0 10px; } .em-len button { flex: 1; height: 44px; padding: 0; border: 1px solid #CDD2E0; border-radius: 10px; background: #fff; color: #14182F; font-size: 15px; font-weight: 600; } .em-len button[aria-pressed=true] { border-color: #4338CA; background: #ECEBFB; color: #4338CA; } .em-side .gf-btn { width: 100%; }

.em-fin { flex: 1; display: grid; grid-template-columns: minmax(0,1fr) 400px; min-height: 640px; } .em-fin > div { min-width: 0; padding: 24px 28px; } .em-sheet { display: flex; flex-direction: column; border-left: 1px solid #E8EBF2; border-radius: 0 16px 16px 0; background: #E9EBF2; } .gf .em-sheet h2 { font-size: 21px; } .em-term { display: flex; align-items: center; gap: 12px; margin: 12px 0 14px; color: #3B4261; font-size: 15px; } .em-term input { flex: 1; min-width: 0; height: 42px; margin: 0; }
.em-paper { position: relative; width: 344px; height: 445px; margin: 0 auto; overflow: hidden; background: #fff; box-shadow: 0 8px 28px -14px rgba(20,24,47,.35); } .em-paper iframe { width: 816px; height: 1056px; border: 0; transform: scale(.4216); transform-origin: 0 0; pointer-events: none; } .em-sheet > p { margin: 12px 0; color: #4A516B; font-size: 15px; text-align: center; }

.em-form { flex: 1; display: grid; grid-template-columns: 500px minmax(0,1fr); } .em-form > div { display: flex; flex-direction: column; min-width: 0; padding: 30px 38px; } .em-form > div + div { border-left: 1px solid #E8EBF2; } .em-form .set { gap: 22px; } .em-pick { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 7px; } .em-pick button { height: 48px; border: 1px solid #CDD2E0; border-radius: 10px; background: #fff; color: #14182F; font-size: 16px; font-weight: 600; } .em-pick button:hover:not(:disabled) { background: #F6F7FB; } .em-pick button[aria-pressed=true] { border-color: #4338CA; background: #4338CA; color: #fff; opacity: 1; } .em-two { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; } .em-out { display: flex; align-items: center; gap: 10px; margin-top: 7px; } .em-out .em-pick { display: flex; margin: 0; } .em-out .em-pick button { width: 76px; }
.em-secs { flex: 1; display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 18px; } .em-secs label { display: flex; flex-direction: column; min-height: 330px; cursor: default; } .em-secs label > span { display: flex; align-items: center; justify-content: space-between; min-height: 32px; } .em-secs label b { font-weight: 600; } .em-secs textarea { flex: 1; width: 100%; padding: 11px 15px; border: 1px solid #CDD2E0; border-radius: 10px; background: #fff; color: #14182F; font-size: 16px; font-weight: 500; line-height: 1.7; resize: none; }
.em-sent { display: flex; align-items: center; gap: 13px; margin-bottom: 8px; padding: 10px 16px; border-radius: 12px; background: #E8F7F0; color: #08764F; font-size: 15px; } .em-sent svg { flex: none; } .em-sent b { font-size: 16px; font-weight: 600; }
.em-sendtop { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 14px; margin: 4px 0 18px; } .em-sendlist { max-height: 46vh; overflow-y: auto; border: 1px solid #E1E4ED; border-radius: 12px; } .em-sendlist .em-table thead th { position: sticky; top: 0; z-index: 1; background: #FBFBFD; } .em-sendlist select.gf-in { height: 40px; margin: 0; font-size: 15px; } .em-sendlist td { height: 54px; } .em-sendlist .st { padding-left: 18px; color: #565D78; font-size: 15px; } .em-sendlist .ok { color: #08764F; } .em-sendlist .warn { color: #7A4A00; } .em-sendlist .bad { color: #B42318; } .em-hide { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.em-toast { position: fixed; top: 24px; left: 50%; z-index: 9998; transform: translateX(-50%); max-width: min(720px,92vw); padding: 15px 28px; border-radius: 14px; background: #08764F; color: #fff; font-size: 17px; font-weight: 600; box-shadow: 0 14px 34px -8px rgba(20,24,47,.45); } .em-toast.error { background: #B42318; }
@media (max-width: 1240px) { .em-speak { grid-template-columns: 240px minmax(0,1fr) 240px; } .em-mid { padding: 22px 24px; } .em-side { padding: 22px 18px; } .em-check { grid-template-columns: 310px minmax(0,1fr); } .em-qr { padding: 24px 20px; } .em-fin { grid-template-columns: minmax(0,1fr) 380px; } .em-fin > div { padding: 22px 17px; } .em-form { grid-template-columns: 430px minmax(0,1fr); } .em-form > div { padding: 26px 26px; } }
`;
