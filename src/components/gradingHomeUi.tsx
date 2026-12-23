// gradingHomeUi.tsx
// The look of the Grading start page and Results: icons, the class menu, styles.
import React, { useEffect, useRef, useState } from 'react';
import { Tick } from './gradingFlowUi';
import { clsKey, clsLabel, type Cls } from './gradingClasses';

const PATHS: Record<string, React.ReactNode> = {
  grade: <><path d="m9 11 3 3L21 5" /><path d="M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h10" /></>,
  students: <><circle cx="9" cy="8" r="4" /><path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M17 4.5a4 4 0 0 1 0 7M22 21v-1a6 6 0 0 0-4-5.6" /></>,
  results: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  lessons: <path d="M12 6c-2-1.500-5-2-9-2v14c4 0 7 .5 9 2 2-1.500 5-2 9-2V4c-4 0-7 .5-9 2zM12 6v14" />,
  reports: <><path d="M6 3h9l4 4v14H6z" /><path d="M15 3v5h4M9 12h7M9 16h5" /></>,
  back: <path d="m15 18-6-6 6-6" />,
  next: <path d="m9 18 6-6-6-6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.6-3.6" /></>,
  again: <><path d="M20 11a8 8 0 0 0-14.500-4L3 9.500" /><path d="M3 4v5.500h5.500M4 13a8 8 0 0 0 14.500 4L21 14.500" /><path d="M21 20v-5.500h-5.500" /></>,
  down: <path d="m6 9 6 6 6-6" />,
};
export const Icon: React.FC<{ name: string; size?: number }> = ({ name, size = 30 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>
);

export interface ClassRow { cls: Cls; left: { text: string; tone: 'todo' | 'done' | 'grey' } }
/** The class menu: every class with students, and what is left to do in it. */
export const ClassMenu: React.FC<{ cls: Cls | null; rows: ClassRow[]; onPick: (c: Cls) => void }> = ({ cls, rows, onPick }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null), btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    document.addEventListener('mousedown', away); document.addEventListener('focusin', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('focusin', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <span className="gh-cls" ref={ref}>
      <button ref={btn} type="button" className="gh-pick" aria-expanded={open} aria-label={`Class: ${cls ? clsLabel(cls) : 'none'}`} disabled={!rows.length} onClick={() => setOpen(o => !o)}>{cls ? clsLabel(cls) : 'No classes'}<Icon name="down" size={17} /></button>
      {open && <span className="gh-menu">{rows.map(r => { const on = !!cls && clsKey(cls) === clsKey(r.cls); return (
        <button key={clsKey(r.cls)} type="button" className={on ? 'on' : ''} aria-current={on || undefined} onClick={() => { setOpen(false); onPick(r.cls); btn.current?.focus(); }}>
          <span><b>{clsLabel(r.cls)}</b><small className={r.left.tone}>{r.left.text}</small></span>{on && <Tick size={17} color="#4338CA" />}
        </button>); })}</span>}
    </span>
  );
};

export const HOME_CSS = `
.gh-top { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 64px; padding: 0 0 18px; }
.gf .gh-top h1 { font-size: 30px; }
.gh-sel { display: inline-flex; gap: 10px; }
.gh-sel select, .gh-pick { height: 46px; padding: 0 12px; border: 1px solid #CDD2E0; border-radius: 10px; background: #fff; color: #14182F; font-size: 16px; font-weight: 500; }
.gh-pick { display: inline-flex; align-items: center; justify-content: space-between; gap: 12px; min-width: 215px; padding: 0 14px; }
.gh-cls { position: relative; display: inline-block; }
.gh-menu { position: absolute; right: 0; top: 54px; z-index: 20; display: block; width: 310px; max-height: 420px; overflow-y: auto; padding: 8px; border: 1px solid #E1E4ED; border-radius: 14px; background: #fff; box-shadow: 0 24px 50px -18px rgba(20,24,47,.35); }
.gh-left .gh-menu { right: auto; left: 0; }
.gh-menu button { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 62px; padding: 8px 14px; border: 0; border-radius: 10px; background: none; color: #14182F; text-align: left; }
.gh-menu button:hover { background: #F6F7FB; } .gh-menu button.on { background: #F1F1FB; }
.gh-menu span { flex: 1; } .gh-menu b { display: block; font-size: 16px; font-weight: 600; } .gh-menu small { display: block; margin-top: 2px; font-size: 14px; font-weight: 500; }
.gh-menu .todo { color: #8A5300; } .gh-menu .done { color: #08764F; } .gh-menu .grey { color: #565D78; }

.gh-grid { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1.55fr); gap: 18px; min-height: 440px; }
.gh-four { display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; gap: 18px; }
.gh-card { display: flex; flex-direction: column; align-items: stretch; padding: 24px 26px 20px; border: 1px solid #E1E4ED; border-radius: 16px; background: #fff; color: #14182F; text-align: left; box-shadow: 0 1px 2px rgba(20,24,47,.04); }
.gh-card:hover { border-color: #4338CA; box-shadow: 0 0 0 1px #4338CA, 0 14px 30px -18px rgba(20,24,47,.35); }
.gh-card .ic { color: #4338CA; line-height: 0; }
.gf .gh-card .t { margin: 16px 0 0; font-family: 'Fredoka', system-ui, sans-serif; font-weight: 500; font-size: 23px; line-height: 1.2; }
.gh-card .d { margin: 6px 0 0; font-size: 16px; font-weight: 500; line-height: 1.4; color: #565D78; }
.gh-card .f { margin-top: auto; padding-top: 14px; font-size: 15px; font-weight: 600; }
.gh-exams { margin-top: 22px; border-bottom: 1px solid #E8EBF2; }
.gh-exam { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 58px; padding: 0; border: 0; border-top: 1px solid #E8EBF2; background: none; color: #14182F; font-size: 16px; font-weight: 500; text-align: left; }
.gh-exam:hover:not(:disabled) > span:first-child { color: #4338CA; text-decoration: underline; }
.gh-st { display: inline-flex; align-items: center; gap: 9px; color: #565D78; font-weight: 500; } .gh-st i { width: 8px; height: 8px; border-radius: 50%; background: #A9B0C7; }
.gh-st.todo { color: #14182F; } .gh-st.todo i { background: #E39A1B; } .gh-st.done i { background: #0E9F6E; } .gh-st.ready { color: #08764F; } .gh-st.ready i { background: #0E9F6E; }

.gh-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 24px; min-height: 56px; padding-bottom: 12px; }
.gh-home { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0; border: 0; background: none; color: #14182F; font-family: 'Fredoka', system-ui, sans-serif !important; font-weight: 500; font-size: 23px; }
.gh-home:hover { color: #4338CA; }
.gh-nav { display: flex; flex-wrap: wrap; gap: 4px; }
.gh-nav button { height: 44px; padding: 0 16px; border: 0; border-radius: 10px; background: none; color: #565D78; font-size: 16px; font-weight: 600; white-space: nowrap; }
.gh-nav button:hover { background: #ECEEF5; } .gh-nav button[aria-current] { background: #4338CA; color: #fff; }

.gf-card.fit { min-height: 0; padding-bottom: 8px; }
.gh-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 22px 32px; }
.gh-out { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 16px; }
.gh-figs { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); border-top: 1px solid #E1E4ED; border-bottom: 1px solid #E1E4ED; background: #FBFBFD; }
.gh-figs div { padding: 13px 32px 14px; } .gh-figs div + div { border-left: 1px solid #E1E4ED; }
.gh-figs b { display: block; font-size: 24px; font-weight: 700; letter-spacing: -.5px; line-height: 1.15; } .gh-figs span { font-size: 15px; font-weight: 500; color: #565D78; }
.gh-note { display: flex; align-items: center; gap: 18px; padding: 12px 32px; border-bottom: 1px solid #E1E4ED; background: #FEF8EA; color: #7A4A00; font-size: 15px; font-weight: 500; } .gh-note span { flex: 1; }
.gh-table { width: calc(100% - 40px); margin: 0 20px 16px; border-collapse: collapse; table-layout: fixed; }
.gh-table th { height: 56px; padding: 0 12px; border-bottom: 1px solid #E1E4ED; font-size: 14px; font-weight: 600; color: #565D78; text-align: right; } .gh-table th small { display: block; font-size: 14px; font-weight: 500; }
.gh-table td { height: 46px; padding: 3px 12px; border-bottom: 1px solid #EEF0F5; font-size: 16px; font-weight: 500; text-align: right; }
.gh-table th:first-child, .gh-table td:first-child { width: 25%; text-align: left; } .gh-table .l { text-align: left; }
.gh-table tbody tr:hover { background: #F6F7FB; }
.gh-table .who { width: 100%; min-height: 40px; padding: 0; border: 0; background: none; color: #14182F; font-size: 16px; font-weight: 600; text-align: left; overflow-wrap: anywhere; } .gh-table tr:hover .who { color: #4338CA; }
.gh-c { display: inline-flex; align-items: center; justify-content: flex-end; gap: 8px; } .gh-c i, .gh-key i { flex: none; width: 7px; height: 7px; border-radius: 50%; background: #4338CA; }
.gh-key { display: flex; gap: 28px; margin: 0; padding: 0 32px 22px; color: #565D78; font-size: 14px; } .gh-key span { display: inline-flex; align-items: center; gap: 8px; }
.gh-c.low { color: #8A5300; } .gh-c.dim { color: #6A718B; } .gh-c.small { font-size: 14px; font-weight: 400; }
.gh-table .tg { width: 17%; } .gh-tg { display: flex; align-items: baseline; justify-content: flex-end; gap: 8px; } .gh-tg b.low { color: #8A5300; } .gh-tg b { font-weight: 700; } .gh-tg small { font-size: 13px; font-weight: 500; color: #565D78; white-space: nowrap; }

.gh-shead { display: flex; align-items: center; gap: 12px; padding: 22px 32px; border-bottom: 1px solid #E1E4ED; } .gf .gh-shead h1 { font-size: 30px; overflow-wrap: anywhere; } .gh-shead p { margin: 5px 0 0; overflow-wrap: anywhere; }
.gh-sq { width: 44px; height: 44px; padding: 0 !important; margin-right: 6px; flex: none; }
.gh-stu { flex: 1; display: grid; grid-template-columns: minmax(0,1fr) 410px; }
.gh-marks { padding: 10px 32px 20px; min-width: 0; }
.gh-mrow { display: grid; grid-template-columns: minmax(0,1.2fr) repeat(4,minmax(0,1fr)); align-items: stretch; min-height: 58px; border-bottom: 1px solid #EEF0F5; font-size: 17px; }
.gh-mrow > .n { align-self: center; font-weight: 500; }
.gh-mrow > .v { display: flex; align-items: center; justify-content: center; } .gh-mrow > .on { background: #F3F3FC; }
.gh-mrow .v span { padding: 3px 10px; border-radius: 7px; font-weight: 600; white-space: nowrap; } .gh-mrow .v small { font-size: inherit; font-weight: 500; } .gh-mrow .v .low { background: #FCEFD3; color: #7A4A00; }
.gh-x { min-height: 96px; padding: 10px 6px; border: 0; border-bottom: 3px solid transparent; background: none; color: #565D78; font-size: 15px; font-weight: 500; text-align: center; }
.gh-x:hover { background: #F6F7FB; } .gh-x[aria-pressed=true] { border-color: #4338CA; background: #F3F3FC; }
.gh-x b { display: block; margin: 3px 0 2px; font-size: 28px; font-weight: 700; letter-spacing: -.5px; line-height: 1.3; color: #14182F; } .gh-x b.w { font-size: 18px; line-height: 36px; letter-spacing: 0; }
.gh-det { display: flex; flex-direction: column; min-width: 0; padding: 24px 30px; border-left: 1px solid #E8EBF2; background: #FBFBFD; }
.gh-tgrow { display: flex; align-items: baseline; justify-content: space-between; padding-bottom: 16px; border-bottom: 1px solid #E1E4ED; } .gh-tgrow b { font-size: 32px; font-weight: 700; letter-spacing: -.5px; }
.gh-exrow { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 20px; } .gf .gh-exrow h2 { font-size: 21px; }
.gh-tag { padding: 4px 11px; border-radius: 8px; background: #ECEEF4; color: #565D78; font-size: 14px; font-weight: 600; white-space: nowrap; } .gh-tag.ok { background: #DDF5EA; color: #08764F; } .gh-tag.warn { background: #FCEFD3; color: #7A4A00; }
.gh-fb { flex: 1; margin: 12px 0 18px; line-height: 1.6; white-space: pre-line; overflow-wrap: anywhere; }
.gh-two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .gh-ends { display: flex; align-items: center; justify-content: space-between; margin-top: 14px; }
.gf-link.red { color: #B42318; } .gf-btn.red { border-color: #B42318; background: #B42318; color: #fff; } .gf-btn.red:hover:not(:disabled) { background: #93190F; }
.gh-mail { display: flex; flex-direction: column; width: min(740px,100%); height: min(860px,94vh); padding: 0; overflow: hidden; } .gh-mail header { display: flex; align-items: center; gap: 16px; padding: 14px 24px; border-bottom: 1px solid #E1E4ED; } .gh-mail header div { flex: 1; min-width: 0; overflow-wrap: anywhere; } .gh-mail iframe { flex: 1; width: 100%; border: 0; }
.gs-find { position: relative; flex: 1 1 260px; max-width: 380px; color: #565D78; } .gs-find svg { position: absolute; left: 14px; top: 14px; } .gs-find input { width: 100%; height: 46px; padding: 0 14px 0 42px; border: 1px solid #CDD2E0; border-radius: 10px; background: #fff; color: #14182F; font-size: 16px; font-weight: 500; }
.gs-find input::placeholder { color: #6A718B; opacity: 1; }
.gs-tabs { display: flex; gap: 26px; padding: 0 32px; border-bottom: 1px solid #E1E4ED; } .gs-tabs button { height: 44px; padding: 0 2px; border: 0; border-bottom: 3px solid transparent; background: none; color: #565D78; font-size: 16px; font-weight: 600; } .gs-tabs button[aria-pressed=true] { border-color: #4338CA; color: #14182F; } .gs-tabs .gs-att { margin-left: auto; color: #4338CA; font-size: 15px; } .gs-tabs .gs-att:hover { text-decoration: underline; } .gs-tabs span { font-weight: 500; color: #565D78; }
.gs-body { flex: 1; display: grid; grid-template-columns: minmax(0,1fr); } .gs-body.open { grid-template-columns: minmax(0,1fr) 370px; }
.gs-list { min-width: 0; padding: 0 20px 20px; }
.gs-list.one .gs-row { grid-template-columns: minmax(0,1fr) minmax(0,1.6fr) 24px; } .gs-list.one .gs-row > :nth-child(3) { display: none; }
.gs-row { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1.15fr) 180px 24px; gap: 18px; align-items: center; width: 100%; min-height: 48px; padding: 6px 12px; border: 0; border-bottom: 1px solid #EEF0F5; background: none; color: #565D78; font-size: 16px; font-weight: 500; text-align: left; } .gs-row > * { overflow-wrap: anywhere; } .gs-row b { color: #14182F; font-size: 16px; font-weight: 600; }
button.gs-row:hover { background: #F6F7FB; } button.gs-row[aria-pressed=true] { background: #F1F1FB; } .gs-head { min-height: 44px; border-color: #E1E4ED; font-size: 14px; font-weight: 600; }
.gs-side { display: flex; flex-direction: column; min-width: 0; padding: 22px 28px 24px; border-left: 1px solid #E1E4ED; background: #FBFBFD; } .gs-side > .gf-label { margin-top: 16px; }
.gs-title { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; } .gf .gs-title h2 { font-size: 25px; overflow-wrap: anywhere; }
.gs-x { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 9px; background: none; color: #565D78; } .gs-x:hover { background: #ECEEF5; }
.gs-two { display: grid; grid-template-columns: 1fr 1.25fr; gap: 12px; margin-top: 16px; } .gs-two .gf-label { margin-top: 0; }
.gs-err { margin: 14px 0 0; color: #B42318; font-size: 15px; font-weight: 500; }
.gs-save { display: flex; gap: 10px; margin-top: 22px; } .gs-save button[type=submit] { flex: 1; } .gf-btn.ok:disabled { opacity: 1; border-color: #DDF5EA; background: #DDF5EA; color: #08764F; }
.gs-ends { display: flex; align-items: center; justify-content: space-between; margin-top: auto; padding-top: 22px; } .gs-btns { display: flex; justify-content: flex-end; gap: 10px; margin-top: 24px; }
.gf-dlg.gs-move { width: min(520px,100%); max-height: 94vh; overflow-y: auto; } .gs-ticks { max-height: 260px; overflow-y: auto; border: 1px solid #E1E4ED; border-radius: 10px; } .gs-ticks label { display: flex; align-items: center; gap: 12px; min-height: 42px; padding: 4px 14px; font-weight: 500; } .gs-ticks label + label { border-top: 1px solid #EEF0F5; } .gs-ticks input { width: 18px; height: 18px; accent-color: #4338CA; }
.gs-add { flex: 1; padding: 0 32px 24px; } .gs-hint { display: flex; align-items: center; justify-content: space-between; gap: 20px; min-height: 68px; }
.gs-line { display: grid; grid-template-columns: 34px minmax(0,1fr) minmax(0,1.1fr) 230px 36px; gap: 12px; align-items: center; min-height: 58px; } .gs-line .gf-in { margin: 0; font-weight: 500; } .gs-line .no { padding-right: 6px; color: #6A718B; font-size: 15px; font-weight: 500; text-align: right; } .gs-line .st { color: #8A5300; font-size: 15px; font-weight: 500; } .gs-line .st.ok { color: #08764F; } .gs-lhead { min-height: 38px; color: #565D78; font-size: 14px; font-weight: 600; }
@media (max-width: 1100px) { .gs-body.open { grid-template-columns: minmax(0,1fr) 320px; } .gs-body.open .gs-row { grid-template-columns: minmax(0,1fr) minmax(0,1fr) 24px; } .gs-body.open .gs-row > :nth-child(3) { display: none; }  .gh-stu { grid-template-columns: minmax(0,1fr) 320px; } .gh-marks { padding: 10px 16px 20px; } .gh-det { padding: 22px 18px; } .gh-filters, .gh-shead { padding: 18px 20px; } .gh-nav button { padding: 0 11px; font-size: 15px; } }
`;
