// boardUi.tsx
// The look of the teaching board: icons and styles.
import React from 'react';

const P: Record<string, string> = {
  back: 'm15 18-6-6 6-6', full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', menu: 'M4 7h16M4 12h16M4 17h16', close: 'M6 6l12 12M18 6 6 18',
  pdf: 'M6 3h9l4 4v14H6zM15 3v5h4M9 13h7M9 17h5', page: 'M3 5h18v14H3z', library: 'M12 6c-2-1.500-5-2-9-2v14c4 0 7 .5 9 2 2-1.500 5-2 9-2V4c-4 0-7 .5-9 2zM12 6v14',
  save: 'M12 4v11M7 10l5 5 5-5M4 20h16', out: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9', bin: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  hand: 'M8 12V6a1.700 1.700 0 0 1 3.400 0v5M11.400 11V4.500a1.700 1.700 0 0 1 3.400 0V11M14.800 11V6a1.700 1.700 0 0 1 3.400 0v8.500a6.500 6.500 0 0 1-6.500 6.500c-2.600 0-4-1-5.300-3l-2.700-4.300a1.600 1.600 0 0 1 2.700-1.700L8 14',
  type: 'M5 7V4h14v3M12 4v16M9 20h6', hl: 'm9 13 8-9 4 4-9 8zM9 13l-3 3 2 2 4-2M3 21h9', ul: 'M7 4v7a5 5 0 0 0 10 0V4M5 20h14', pen: 'm4 20 1-5L16 4l4 4L9 19zM14 6l4 4', erase: 'm4 14 9-10 7 6-9 10H7zM8.500 9.500l7 6M11 20h9',
  cover: 'M3 12s3.500-6 9-6 9 6 9 6-3.500 6-9 6-9-6-9-6zM4 20 20 4', word: 'M5 4h14v16H5zM9 15l3-7 3 7M10 13h4', timer: 'M12 6a7.500 7.500 0 1 0 0 15 7.500 7.500 0 0 0 0-15zM12 9.500v4l2.500 1.500M9.500 2.500h5', list: 'M8 6h13M8 12h13M8 18h13M3.500 6h.01M3.500 12h.01M3.500 18h.01',
  undo: 'M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3', redo: 'm16 5 4 4-4 4M20 9H10a6 6 0 0 0 0 12h3',
};
export const BoardIcon: React.FC<{ name: string; size?: number }> = ({ name, size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}><path d={P[name]} /></svg>
);

export const BOARD_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600&family=Figtree:wght@400;500;600;700&display=swap');
.bd { position: fixed; inset: 0; z-index: 0; display: flex; flex-direction: column; overflow: hidden; background: #E4E7F0; color: #14182F; font-weight: 500; font-size: 16px; line-height: 1.4; text-align: left; color-scheme: light; }
.bd *, .bd *::before { box-sizing: border-box; min-width: 0; } .bd [hidden] { display: none !important; }
/* The site sets one round font for everything. On the board it is for titles only. */
.bd.bd.bd, .bd.bd.bd * { font-family: Figtree, system-ui, -apple-system, 'Segoe UI', sans-serif !important; }
.bd.bd.bd h1, .bd.bd.bd h2, .bd.bd.bd .bd-name { font-family: Fredoka, system-ui, sans-serif !important; }
.bd h1, .bd h2 { margin: 0; font-weight: 500; line-height: 1.2; } .bd p { margin: 0; }
.bd button, .bd input { font-size: inherit; font-weight: inherit; color: inherit; letter-spacing: normal; } .bd button { cursor: pointer; }
.bd button:focus-visible { outline: 3px solid #A9A4F0; outline-offset: 1px; } .bd button:disabled { cursor: default; }
.bd-btn { display: inline-flex; align-items: center; justify-content: center; gap: 9px; height: 46px; padding: 0 18px; border: 1px solid #CDD2E0; border-radius: 10px; background: #fff; font-weight: 600 !important; white-space: nowrap; }
.bd-btn:hover:not(:disabled) { background: #F6F7FB; } .bd-btn:disabled { opacity: .55; }
.bd-btn.main { border-color: #4338CA; background: #4338CA; color: #fff !important; } .bd-btn.main:hover:not(:disabled) { background: #372EB0; } .bd-btn.red { border-color: #B42318; background: #B42318; color: #fff !important; } .bd-btn.red:hover:not(:disabled) { background: #93190F; }
.bd-in { width: 100%; height: 46px; padding: 0 14px; border: 1px solid #CDD2E0; border-radius: 10px; background: #fff; } .bd-in:focus, .bd-name:focus { outline: 3px solid #DAD8FA; border-color: #4338CA !important; }

.bd-top { display: flex; align-items: center; gap: 10px; height: 60px; flex: none; padding: 0 14px; background: #fff; border-bottom: 1px solid #E1E4ED; }
.bd-top > .l, .bd-top > .r { flex: 1; display: flex; align-items: center; gap: 8px; } .bd-top > .r { justify-content: flex-end; }
.bd-tb { flex: none; display: inline-flex; align-items: center; gap: 8px; height: 44px; padding: 0 11px; border: 0; border-radius: 10px; background: none; font-weight: 600 !important; white-space: nowrap; } .bd-tb:hover, .bd-tb[aria-expanded=true] { background: #ECEEF5; }
.bd .bd-name { flex: 1 1 200px; min-width: 130px; max-width: 290px; height: 40px; padding: 0 8px; border: 1px solid transparent; border-radius: 9px; background: none; font-size: 19px !important; text-overflow: ellipsis; } .bd-name:hover { border-color: #CDD2E0; }
.bd-saved { flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; font-size: 14px; color: #565D78; white-space: nowrap; } .bd-saved.warn { padding: 4px 10px; border-radius: 8px; background: #FCEFD3; color: #7A4A00; font-weight: 600; }
.bd-views { display: flex; flex: none; padding: 4px; border-radius: 12px; background: #ECEEF5; } .bd-views button { height: 40px; padding: 0 18px; border: 0; border-radius: 9px; background: none; color: #565D78; font-weight: 600; white-space: nowrap; }
.bd-views button[aria-pressed=true] { background: #fff; color: #4338CA; box-shadow: 0 1px 3px rgba(20,24,47,.18); }
.bd-menu { position: absolute; right: 12px; top: 66px; z-index: 30; width: 260px; padding: 8px; border: 1px solid #E1E4ED; border-radius: 14px; background: #fff; box-shadow: 0 24px 50px -16px rgba(20,24,47,.45); }
.bd-menu button { display: flex; align-items: center; gap: 12px; width: 100%; height: 48px; padding: 0 12px; border: 0; border-radius: 10px; background: none; font-weight: 600; text-align: left; } .bd-menu button:hover { background: #ECEEF5; } .bd-menu hr { margin: 6px 0; border: 0; border-top: 1px solid #E1E4ED; }

.bd-work { flex: 1; display: flex; min-height: 0; position: relative; }
.bd-rail { width: 98px; flex: none; display: flex; flex-direction: column; gap: 3px; padding: 10px 8px; background: #fff; border-right: 1px solid #E1E4ED; overflow-y: auto; scrollbar-width: thin; }
.bd-tool { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; flex: none; height: 56px; border: 0; border-radius: 10px; background: none; color: #3A4160 !important; font-size: 13px !important; font-weight: 600 !important; }
.bd-tool:hover { background: #ECEEF5; } .bd-tool[aria-pressed=true] { background: #4338CA; color: #fff !important; }
.bd-rail hr { width: 100%; margin: 6px 0; border: 0; border-top: 1px solid #E1E4ED; flex: none; }
.bd-undo { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; flex: none; } .bd-undo button { display: grid; place-items: center; height: 42px; padding: 0; border: 0; border-radius: 10px; background: none; } .bd-undo button:hover:not(:disabled) { background: #ECEEF5; } .bd-undo button:disabled { opacity: .3; }
.bd-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; justify-items: center; flex: none; } .bd-cols button { width: 36px; height: 36px; padding: 0; border: 3px solid #fff; border-radius: 50%; box-shadow: 0 0 0 1px #CDD2E0; } .bd-cols button[aria-pressed=true] { box-shadow: 0 0 0 3px #4338CA; }
.bd-size { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; margin-top: 8px; text-align: center; flex: none; } .bd-size button { min-height: 42px; padding: 0; border: 1px solid #CDD2E0; border-radius: 9px; background: #fff; font-weight: 700; } .bd-size button:hover { background: #F6F7FB; } .bd-size button[aria-pressed=true] { border-color: #4338CA; color: #4338CA; } .bd-size span { grid-column: 1 / 3; font-size: 14px; color: #565D78; }
.bd-acts { display: grid; gap: 5px; flex: none; } .bd-acts button { min-height: 44px; padding: 4px; border: 1px solid #CDD2E0; border-radius: 9px; background: #fff; font-size: 14px; font-weight: 600; line-height: 1.2; } .bd-acts button:hover:not(:disabled) { background: #F6F7FB; } .bd-acts button:disabled { opacity: .45; } .bd-acts .main { border-color: #4338CA; background: #4338CA; color: #fff; } .bd-acts .main:hover:not(:disabled) { background: #372EB0; }
@media (max-height: 700px) { .bd-rail .bd-tool { height: 38px; gap: 0; } .bd-rail .bd-tool svg { width: 18px; height: 18px; } .bd-rail .bd-cols button { width: 28px; height: 28px; } .bd-rail .bd-undo button { height: 34px; } .bd-rail .bd-acts button { min-height: 38px; } }
@media (max-height: 760px) { .bd-rail { padding: 6px 8px; gap: 1px; } .bd-tool { height: 43px; } .bd-rail hr { margin: 4px 0; } .bd-cols button { width: 32px; height: 32px; } }

.bd-stage { flex: 1; position: relative; display: flex; min-height: 0; } .bd-host { flex: 1; display: flex; min-height: 0; isolation: isolate; }
.bd-scroll { flex: 1; overflow: auto scroll; padding: 16px; }
.bd-page { position: relative; margin: 0 auto 16px; background: #fff; box-shadow: 0 2px 12px rgba(20,24,47,.14); }
.bd-page[data-bad]::after { content: 'This page could not be drawn. Your notes are safe.'; position: absolute; left: 0; right: 0; top: 40px; text-align: center; color: #8A5300; }
.bd-sheet { position: absolute; left: 0; top: 0; transform-origin: 0 0; overflow: hidden; user-select: none; -webkit-user-select: none; touch-action: none; }
.bd-bg, .bd-txt, .bd-ink { position: absolute; inset: 0; pointer-events: none; } .bd-ink { width: 100%; height: 100%; mix-blend-mode: multiply; } .bd-bg canvas { display: block; width: 100%; height: 100%; }
.bd-t { position: absolute; pointer-events: auto; line-height: 1.25; font-weight: 600; white-space: pre-wrap; overflow-wrap: break-word; width: max-content; min-width: 6px !important; }
.bd-t.g { white-space: pre; text-align: left; padding-left: 3px; }
.bd-t.ed { z-index: 3; outline: 2px solid #4338CA; outline-offset: 3px; border-radius: 2px; background: rgba(255,255,255,.92); user-select: text; -webkit-user-select: text; cursor: text; }
.bd-host[data-tool=type] .bd-sheet { cursor: text; } .bd-host[data-tool=type] .bd-t:not(.ed):hover { outline: 1.5px dashed #8E88E6; outline-offset: 3px; cursor: move; } .bd-host[data-tool=type] .bd-t.g:not(.ed):hover { cursor: text; }
.bd-host[data-tool=hl] .bd-sheet, .bd-host[data-tool=ul] .bd-sheet { cursor: text; } .bd-host[data-tool=pen] .bd-sheet { cursor: crosshair; } .bd-host[data-tool=erase] .bd-sheet { cursor: cell; }
.bd-cov { position: absolute; inset: 0; pointer-events: none; } .bd-c { position: absolute; border-radius: 5px; background: #4338CA; pointer-events: auto; cursor: pointer; } .bd-c.open, .bd-c.draft { background: none; box-shadow: 0 0 0 1.5px #A9A4F0; pointer-events: none; } .bd-c.draft { background: rgba(67,56,202,.55); }
/* An open cover is only marked while you use the Cover tool or the eraser. */
.bd-c.open { display: none; } .bd-host[data-tool=cover] .bd-c.open, .bd-host[data-tool=erase] .bd-c.open { display: block; } .bd-host[data-tool=cover] .bd-c.open { pointer-events: auto; }
.bd-host[data-tool=hand] .bd-scroll { cursor: grab; } .bd-host[data-pull] .bd-scroll, .bd-host[data-pull] .bd-c { cursor: grabbing; }
.bd-host[data-tool=cover] .bd-sheet { cursor: crosshair; } .bd-host[data-tool=cover] .bd-t, .bd-host[data-tool=word] .bd-sheet { cursor: pointer; }
.bd-hint { position: absolute; pointer-events: none; border-radius: 4px; background: rgba(67,56,202,.13); }
.bd-more { display: flex; margin: 0 auto 90px; }
.bd-del { position: absolute; right: 10px; top: 10px; z-index: 4; height: 38px; padding: 0 12px; border: 1px solid #CDD2E0; border-radius: 9px; background: #fff; color: #565D78 !important; font-size: 14px !important; font-weight: 600 !important; opacity: 0; } .bd-page:hover .bd-del, .bd-del:focus-visible { opacity: 1; } [data-one] .bd-del { display: none; }
.bd-zoom { position: absolute; z-index: 10; right: 24px; bottom: 18px; display: flex; padding: 3px; border: 1px solid #E1E4ED; border-radius: 12px; background: #fff; box-shadow: 0 6px 20px -6px rgba(20,24,47,.35); } .bd-zoom button { min-width: 42px; height: 40px; padding: 0 8px; border: 0; border-radius: 9px; background: none; font-weight: 600; } .bd-zoom button:hover { background: #ECEEF5; } .bd-zoom .z { min-width: 62px; font-variant-numeric: tabular-nums; }
.bd-word { position: fixed; z-index: 40; width: 300px; display: grid; gap: 8px; padding: 10px; border: 1px solid #E1E4ED; border-radius: 14px; background: #fff; box-shadow: 0 24px 50px -16px rgba(20,24,47,.45); } .bd-word .bd-in { font-size: 20px; font-weight: 600; } .bd-word a { text-decoration: none; }
.bd-count { min-width: 24px; padding: 1px 7px; border-radius: 12px; background: #4338CA; color: #fff; font-size: 14px; text-align: center; }
.bd-side { width: 320px; flex: none; display: flex; flex-direction: column; min-height: 0; background: #fff; border-left: 1px solid #E1E4ED; } .bd-side header { display: flex; align-items: center; justify-content: space-between; padding: 14px 12px 8px 20px; } .bd-side h2 { font-size: 22px; } .bd-side label { display: flex; align-items: center; gap: 10px; padding: 0 20px 12px; color: #565D78; } .bd-side select { height: 40px; padding: 0 10px; border: 1px solid #CDD2E0; border-radius: 10px; background: #fff; color: #14182F; font-size: 16px; font-weight: 600; }
.bd-side .ws { flex: 1; overflow: auto; border-top: 1px solid #E1E4ED; } .bd-side .ws div { display: flex; align-items: center; gap: 4px; padding: 3px 10px 3px 20px; border-bottom: 1px solid #EEF0F5; font-size: 20px; } .bd-side .ws span { flex: 1; overflow-wrap: anywhere; } .bd-side .ws a { padding: 12px 6px; color: #4338CA; font-size: 15px; font-weight: 600; text-decoration: none; } .bd-side .ws p { padding: 16px 20px; color: #565D78; } .bd-side form { display: flex; gap: 8px; padding: 14px 16px; border-top: 1px solid #E1E4ED; }
.bd-timer { position: relative; flex: none; } .bd-timer b { font-size: 23px; font-weight: 700; font-variant-numeric: tabular-nums; } .bd-timer .over, .bd-timer .over:hover { background: #E39A1B; color: #1F1300; }
.bd-tpop { position: absolute; right: 0; top: 52px; z-index: 40; width: 280px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; padding: 10px; border: 1px solid #E1E4ED; border-radius: 14px; background: #fff; box-shadow: 0 24px 50px -16px rgba(20,24,47,.45); } .bd-tpop .bd-btn { padding: 0 6px; } .bd-tpop > div { grid-column: 1 / 4; display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.bd-tpop form { grid-column: 1 / 4; display: flex; align-items: center; gap: 8px; } .bd-tpop form .bd-in { flex: 1; padding: 0 12px; font-size: 18px; } .bd-tpop form span { color: #565D78; } .bd-tpop form .bd-btn { padding: 0 16px; }
.bd-host[data-both] .bd-scroll + .bd-scroll { border-left: 2px solid #C9CEDD; }
.bd-fb { flex: 1; overflow: auto; padding: 26px; background: #fff; } .bd-fb > div { max-width: 1120px; margin: 0 auto; } .bd-fb .bd-sh { margin-bottom: 18px; } .bd-fb .bd-sh h2 { font-size: 30px; } .bd-fb .bd-sh > div { display: flex; gap: 10px; }
.bd-fb .row { display: grid; grid-template-columns: 44px minmax(0, 1fr) 104px 46px; gap: 4px 12px; align-items: center; padding: 14px 0; border-top: 1px solid #E1E4ED; } .bd-fb .n { font-size: 24px; font-weight: 600; color: #565D78; } .bd-fb p { font-size: 27px; line-height: 1.35; overflow-wrap: anywhere; cursor: text; } .bd-fb .fix { grid-column: 2; } .bd-fb .fix b { padding: 0 5px; border-radius: 6px; background: #DDF5EA; color: #08764F; font-weight: 700; }
.bd-fb .bd-in { height: 52px; font-size: 22px; } .bd-fb .bd-in::placeholder { color: #6A718B; font-size: 18px; } .bd-fb .mask { -webkit-text-security: disc; } .bd-fb .mask::placeholder { -webkit-text-security: none; } .bd-fb form { display: flex; gap: 8px; padding: 18px 0 40px; border-top: 1px solid #E1E4ED; } .bd-fb form .bd-btn { height: 52px; }
.bd-none { flex: 1; padding-top: 16vh; text-align: center; } .bd-none div { display: flex; justify-content: center; gap: 10px; margin-top: 20px; }

.bd-screen { flex: 1; overflow: auto; background: #fff; } .bd-screen > div { max-width: 1020px; margin: 0 auto; padding: clamp(24px, 7vh, 70px) 24px; }
.bd-sh { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 26px; } .bd-sh h1 { font-size: 38px; }
.bd-start { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 14px; } .bd-start button { display: flex; flex-direction: column; align-items: flex-start; gap: 16px; padding: 24px; border: 1px solid #CDD2E0; border-radius: 16px; background: #fff; font-size: 20px; font-weight: 600; text-align: left; } .bd-start button:hover { border-color: #4338CA; box-shadow: 0 0 0 1px #4338CA; } .bd-start svg { color: #4338CA; }
.bd-screen h2 { margin: 36px 0 6px; font-size: 23px; } .bd-grey { color: #565D78; }
.bd-li { display: flex; align-items: center; border-top: 1px solid #E1E4ED; } .bd-li:hover { background: #F6F7FB; }
.bd-li > button:first-child { flex: 1; display: flex; align-items: center; gap: 16px; min-height: 60px; padding: 8px 10px; border: 0; background: none; font-size: 18px; font-weight: 600; text-align: left; } .bd-li > button span { flex: 1; overflow-wrap: anywhere; } .bd-li small { flex: none; font-size: 15px; font-weight: 500; color: #565D78; } .bd-li small.warn { color: #8A5300; font-weight: 600; }
.bd-sq { display: inline-grid; place-items: center; flex: none; width: 46px; height: 46px; padding: 0; border: 0; border-radius: 10px; background: none; color: #565D78 !important; } .bd-sq:hover { background: #ECEEF5; }
.bd-back { position: absolute; inset: 0; z-index: 60; display: grid; place-items: center; padding: 20px; background: rgba(20,24,47,.5); }
.bd-dlg { width: min(680px, 100%); max-height: 88vh; overflow: auto; padding: 24px 26px; border-radius: 16px; background: #fff; } .bd-dlg.small { width: min(460px, 100%); } .bd-dlg h2 { font-size: 24px; } .bd-dlg .bd-sh { margin-bottom: 14px; } .bd-dlg .list { margin-top: 14px; min-height: 180px; }
.bd-dlg label { display: flex; align-items: center; gap: 10px; padding-top: 14px; color: #565D78; font-size: 15px; } .bd-dlg input[type=checkbox] { width: 19px; height: 19px; margin: 0; accent-color: #4338CA; }
.bd-ends { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; margin-top: 22px; }
.bd-mid { padding-top: 24vh !important; text-align: center; } .bd-mid p { margin: 10px 0 24px; font-size: 18px; color: #565D78; }
.bd-toast { position: absolute; left: 50%; bottom: 26px; transform: translateX(-50%); z-index: 90; width: max-content; max-width: 90vw; padding: 13px 22px; border-radius: 12px; background: #14182F; color: #fff; font-weight: 600; }
@media (max-width: 1420px) { .bd-views button { padding: 0 13px; } .bd-name { max-width: 220px; } }
@media (max-width: 1180px) { .bd-top .lb { display: none; } .bd-name { max-width: 190px; } .bd-views button { padding: 0 12px; } }
`;
