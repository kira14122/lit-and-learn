// gradingFlowUi.tsx
// The look of the new grading page: its styles and three small icons.
import React from 'react';

export const Tick: React.FC<{ size?: number; color?: string }> = ({ size = 15, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
);
export const Arrow: React.FC = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
);

/** The total and its percentage, in the same size. */
export const Sums: React.FC<{ sum: string; max: number; share: string; under: string }> = ({ sum, max, share, under }) => (
  <div className="gf-sums" aria-live="polite"><div><b>{sum}</b><span>out of {max}</span></div><div><b>{share}</b><span>{under}</span></div></div>
);

export const FLOW_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600&family=Figtree:wght@400;500;600;700;800&display=swap');
.gf { font-family: 'Figtree', system-ui, sans-serif; font-variant-numeric: tabular-nums; font-weight: 500; font-size: 16px; line-height: 1.4; color: #14182F; text-align: left; }
.gf *, .gf *::before { box-sizing: border-box; }
/* The site sets one round font for everything. Here it is for titles only: names, marks and tables are easier to read in Figtree. */
.gf.gf.gf, .gf.gf.gf *:not(iframe) { font-family: 'Figtree', system-ui, sans-serif !important; font-variant-numeric: tabular-nums; }
.gf.gf.gf h1, .gf.gf.gf h2, .gf.gf.gf .gf-title, .gf.gf.gf .nm, .gf.gf.gf .gh-home, .gf.gf.gf .gh-card .t, .gf.gf.gf .rs-logo, .gf.gf.gf .rs-logo b { font-family: 'Fredoka', system-ui, sans-serif !important; }
.gf.gf select { appearance: none; -webkit-appearance: none; padding-right: 36px; background: #fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' fill='none' stroke='%23565D78' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m4 6 4 4 4-4'/%3E%3C/svg%3E") no-repeat right 12px center; }
.gf button, .gf input, .gf select, .gf textarea { font-family: inherit; letter-spacing: normal; }
.gf button, .gf select, .gf label { cursor: pointer; }
.gf button:disabled { cursor: default; opacity: .55; }
.gf button:focus-visible, .gf select:focus-visible { outline: 3px solid #C7C4F5; outline-offset: 2px; }
.gf input:not([type=checkbox]):focus, .gf textarea:focus { outline: 3px solid #DAD8FA; border-color: #4338CA; }
.gf h1, .gf h2 { margin: 0; font-family: 'Fredoka', system-ui, sans-serif; font-weight: 500; font-size: 24px; line-height: 1.2; color: #14182F; letter-spacing: normal; }
.gf-grey { color: #565D78; font-weight: 500; font-size: 15px; }

.gf-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 28px; min-height: 64px; padding: 6px 6px 14px; }
.gf-title { font-family: 'Fredoka', system-ui, sans-serif; font-weight: 500; font-size: 24px; margin-right: 14px; }
.gf-steps { display: flex; align-items: center; gap: 12px; }
.gf-steps i { width: 28px; height: 1.5px; background: #D5D9E6; }
.gf-step { display: inline-flex; align-items: center; gap: 9px; min-height: 44px; padding: 0; border: 0; background: none; font-size: 15px; font-weight: 500; color: #565D78; white-space: nowrap; }
.gf-step b { display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px; border-radius: 50%; border: 1.5px solid #B9BFD1; background: #fff; font-size: 14px; font-weight: 600; }
.gf-step.done b { border-color: #4338CA; color: #4338CA; }
.gf-step.on { font-weight: 700; color: #14182F; opacity: 1 !important; }
.gf-step.on b { border-color: #4338CA; background: #4338CA; color: #fff; }

.gf-card { display: flex; flex-direction: column; min-height: 640px; background: #fff; border: 1px solid #E1E4ED; border-radius: 16px; box-shadow: 0 1px 2px rgba(20,24,47,.04), 0 12px 32px -20px rgba(20,24,47,.16); overflow: clip; }
.gf-body { flex: 1; padding: 34px 40px 40px; }
.gf-foot { position: sticky; bottom: 0; z-index: 3; display: flex; align-items: center; justify-content: flex-end; gap: 12px; padding: 14px 32px; border-top: 1px solid #E8EBF2; background: #FBFBFD; }
.gf-msg { flex: 1; font-size: 15px; font-weight: 500; color: #565D78; }
.gf-msg.ok { color: #08764F; } .gf-msg.warn { color: #7A4A00; } .gf-msg.bad { color: #B42318; }

.gf-btn { display: inline-flex; align-items: center; justify-content: center; gap: 10px; height: 46px; padding: 0 22px; border: 1px solid #CDD2E0; border-radius: 10px; background: #fff; color: #14182F; font-size: 16px; font-weight: 600; white-space: nowrap; }
.gf-btn:hover:not(:disabled) { background: #F6F7FB; }
.gf-btn.main { border-color: #4338CA; background: #4338CA; color: #fff; }
.gf-btn.main:hover:not(:disabled) { background: #372EB0; }
.gf-points { display: flex; align-items: center; gap: 12px; margin-top: 18px; color: #565D78; font-size: 15px; font-weight: 500; }
.gf-points .cap { min-width: 142px; } .gf-points + .gf-points { margin-top: 10px; }
.gf-points .gf-pair button { min-width: 58px; height: 38px; }
.gf-fbhead { display: flex; align-items: center; justify-content: space-between; gap: 20px; }
.gf-fbhead .gf-sums { flex: none; padding: 0; border: 0; } .gf-fbhead .gf-sums div { flex: none; } .gf-fbhead .gf-sums span { white-space: nowrap; } .gf-fbhead .gf-sums b { font-size: 32px; } .gf-fbhead .gf-sums div + div { margin-left: 18px; padding-left: 18px; }
.gf-head { scroll-margin-top: 16px; }
.gf-btn.small { height: 42px; padding: 0 15px; font-size: 15px; }
.gf-btn.ai { border-color: #4338CA; color: #4338CA; }
.gf-link { min-height: 36px; padding: 0; border: 0; background: none; color: #4338CA; font-size: 15px; font-weight: 600; }
.gf-link:hover { text-decoration: underline; }

.gf-three { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 18px; margin-top: 18px; }
.gf-label { display: block; font-size: 15px; font-weight: 500; color: #565D78; }
.gf-in { display: block; width: 100%; height: 46px; margin-top: 7px; padding: 0 14px; border: 1px solid #CDD2E0; border-radius: 10px; background: #fff; color: #14182F; font-size: 16px; font-weight: 500; }
select.gf-in { height: 48px; font-weight: 500; }

.gf-exams { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px,1fr)); gap: 18px; margin-top: 18px; }
.gf-exam { padding: 0; border: 1px solid #D9DDE8; border-radius: 14px; background: #fff; color: #14182F; text-align: left; overflow: hidden; }
.gf-exam[aria-pressed=true] { border-color: #4338CA; box-shadow: 0 0 0 1px #4338CA; }
.gf-exam .top { display: flex; justify-content: space-between; padding: 22px 22px 24px; }
.gf-exam .nm { display: block; font-family: 'Fredoka', system-ui, sans-serif; font-weight: 500; font-size: 21px; }
.gf-exam .in { display: block; margin-top: 6px; font-size: 15px; font-weight: 500; color: #565D78; }
.gf-exam .radio { width: 20px; height: 20px; margin-top: 3px; border: 1.5px solid #B9BFD1; border-radius: 50%; }
.gf-exam[aria-pressed=true] .radio { border: 6px solid #4338CA; }
.gf-exam .st { display: flex; align-items: center; gap: 9px; padding: 13px 22px; border-top: 1px solid #E8EBF2; background: #FBFBFD; font-size: 15px; font-weight: 500; }
.gf-exam .st i { width: 8px; height: 8px; border-radius: 50%; }

.gf-names { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px,1fr)); gap: 0 40px; margin-top: 22px; border-top: 1px solid #E1E4ED; }
.gf-name { display: flex; align-items: center; gap: 14px; min-height: 60px; border-bottom: 1px solid #E8EBF2; font-size: 18px; font-weight: 500; color: #6A718B; }
.gf-name.on { color: #14182F; }
.gf-name span { flex: 1; min-width: 0; } .gf-name small { font-size: 14px; font-weight: 500; color: #6A718B; white-space: nowrap; }
.gf input[type=checkbox] { width: 18px; height: 18px; margin: 0; flex-shrink: 0; accent-color: #4338CA; cursor: pointer; }
.gf .gf-name input[type=checkbox] { width: 21px; height: 21px; }

.gf-g3 { flex: 1; display: grid; grid-template-columns: 270px minmax(0,1fr) 390px; grid-template-rows: 1fr auto; }
.gf-g4 { flex: 1; display: grid; grid-template-columns: 284px 340px minmax(0,1fr); grid-template-rows: 1fr auto; }
.gf-list { min-width: 0; padding: 24px 12px 20px; border-right: 1px solid #E8EBF2; background: #FBFBFD; }
.gf-list .cap { display: flex; justify-content: space-between; padding: 0 14px 12px; }
.gf-stu { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 44px; padding: 4px 14px; border: 1px solid transparent; border-radius: 10px; background: none; color: #14182F; font-size: 16px; font-weight: 500; line-height: 1.25; text-align: left; }
.gf-stu:hover { background: #F1F2F8; }
.gf-stu[aria-pressed=true] { border-color: #4338CA; background: #fff; box-shadow: 0 1px 3px rgba(20,24,47,.1); font-weight: 600; }
.gf-stu .n { flex: 1; min-width: 0; overflow-wrap: anywhere; } .gf-stu .m { font-weight: 500; color: #565D78; }
.gf-stu .s { font-size: 13px; font-weight: 600; color: #08764F; }
.gf-sent { display: inline-flex; align-items: center; gap: 8px; margin-top: 8px; padding: 5px 12px; border-radius: 8px; background: #DDF5EA; color: #08764F; font-size: 15px; font-weight: 600; }
.gf-stu .e { font-size: 13px; font-weight: 600; color: #B42318; white-space: nowrap; }
.gf-stu .t { width: 15px; height: 15px; flex-shrink: 0; }
.gf-stu.out { margin-top: 10px; color: #565D78; font-size: 15px; font-weight: 500; }

.gf-mid { min-width: 0; display: flex; flex-direction: column; padding: 24px 40px 16px; }
.gf .gf-who { font-size: 30px; }
.gf-whorow { display: flex; align-items: center; justify-content: space-between; gap: 14px; min-height: 44px; margin-bottom: 14px; }
.gf-row { flex: 1; min-height: 60px; display: grid; grid-template-columns: 124px minmax(0,1fr) 88px 42px; align-items: center; gap: 18px; border-top: 1px solid #E8EBF2; }
.gf-row > .l { font-size: 18px; font-weight: 500; }
.gf-bar { height: 6px; border-radius: 6px; background: #ECEEF4; overflow: hidden; } .gf-bar i { display: block; height: 6px; border-radius: 6px; }
.gf-row input { width: 100%; height: 48px; border: 1px solid #CDD2E0; border-radius: 10px; background: #fff; color: #14182F; font-size: 23px; font-weight: 600; text-align: center; }
.gf-row input, .gf-side input { scroll-margin-bottom: 110px; }
.gf-row input[readonly] { border-color: transparent; background: #F6F7FB; }
.gf-row.bad input { border-color: #D92D20; background: #FDECEC; } .gf-row .x { color: #5A6180; } .gf-row.bad .x { color: #B42318; font-weight: 600; }

.gf-side { min-width: 0; display: flex; flex-direction: column; padding: 20px 30px 18px; border-left: 1px solid #E8EBF2; }
.gf-sums { display: flex; padding-bottom: 13px; border-bottom: 1px solid #E1E4ED; }
.gf-sums div { flex: 1; } .gf-sums div + div { padding-left: 22px; border-left: 1px solid #E1E4ED; }
.gf-sums b { display: block; font-size: 42px; font-weight: 700; letter-spacing: -1px; line-height: 1; white-space: nowrap; }
.gf-sums span { display: block; margin-top: 5px; font-size: 15px; font-weight: 500; color: #565D78; }
.gf-h2row { display: flex; align-items: center; justify-content: space-between; min-height: 36px; margin: 10px 0 2px; }
.gf .gf-h2row h2 { font-size: 20px; }
.gf-scroll { flex: 1; min-height: 190px; position: relative; } .gf-scroll > div { position: absolute; inset: 0; overflow-y: auto; }
.gf-chip { padding: 2px 10px; border-radius: 7px; background: #FCEFD3; color: #7A4A00; font-weight: 600; }
.gf-les { display: flex; align-items: center; gap: 11px; min-height: 31px; padding: 2px 0; line-height: 1.25; } .gf-les.on { font-weight: 600; }
.gf-tight .gf-les { min-height: 26px; padding: 0; } 

.gf-less { position: relative; min-width: 0; border-right: 1px solid #E8EBF2; } .gf-less > div { position: absolute; inset: 0; overflow-y: auto; padding: 20px 26px 10px; }
.gf-acc { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 40px; padding: 0; border: 0; background: none; color: #14182F; font-size: 16px; font-weight: 500; text-align: left; }
.gf-acc em { font-style: normal; font-weight: 600; color: #565D78; padding: 2px 9px; border-radius: 7px; } .gf-acc.low { font-weight: 600; } .gf-acc.low em { background: #FCEFD3; color: #7A4A00; }
.gf-text { flex: 1; min-height: 210px; width: 100%; margin-top: 10px; padding: 16px 18px; border: 1px solid #CDD2E0; border-radius: 12px; background: #fff; color: #14182F; font-size: 17px; font-weight: 500; line-height: 1.6; resize: none; }
.gf textarea::placeholder, .gf input::placeholder { color: #6A718B; opacity: 1; }
.gf-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 12px; }
.gf-mail { grid-column: 2 / 4; min-width: 0; display: flex; flex-direction: column; background: #E9EBF2; }
.gf-mail .to { padding: 14px 24px; background: #fff; border-bottom: 1px solid #E1E4ED; font-weight: 500; overflow-wrap: anywhere; }
.gf-mail iframe { flex: 1; display: block; width: calc(100% - 48px); max-width: 680px; min-height: 540px; margin: 20px auto; border: 0; border-radius: 6px; background: #fff; box-shadow: 0 8px 28px -14px rgba(20,24,47,.35); }

.gf-outs { max-width: 760px; }
.gf-outrow { display: flex; align-items: center; gap: 20px; min-height: 52px; border-top: 1px solid #E8EBF2; font-size: 16px; font-weight: 500; } .gf-outrow > span { flex: 1; min-width: 0; }
.gf-outrow small { flex: none; font-size: 15px; font-weight: 500; color: #565D78; }
.gf-pair { display: inline-flex; gap: 8px; } .gf-pair button { min-width: 56px; height: 38px; border: 1px solid #CDD2E0; border-radius: 10px; background: #fff; color: #14182F; font-size: 16px; font-weight: 600; }
.gf-pair button[aria-pressed=true] { border-color: #4338CA; background: #4338CA; color: #fff; }

.gf-back { position: fixed; inset: 0; z-index: 9000; display: flex; align-items: center; justify-content: center; padding: 20px; background: rgba(20,24,47,.5); }
.gf-dlg { width: min(440px,100%); padding: 28px 30px; border-radius: 16px; background: #fff; box-shadow: 0 24px 60px -12px rgba(0,0,0,.35); }
.gf-dlg .gf-label { margin-top: 16px; }

@media (max-width: 1240px) {
  .gf-g3 { grid-template-columns: 210px minmax(0,1fr) 290px; } .gf-g4 { grid-template-columns: 200px 290px minmax(0,1fr); }
  .gf-mid { padding: 22px 24px 14px; } .gf-side { padding: 20px 18px; } .gf-less > div { padding: 20px 18px 10px; }
  .gf-row { grid-template-columns: 104px minmax(0,1fr) 78px 38px; gap: 12px; } .gf-sums b { font-size: 34px; } .gf-sums div + div { padding-left: 14px; } .gf-steps i { width: 12px; }
}
@media (max-width: 960px) {
  .gf-g3 { grid-template-columns: 165px minmax(0,1fr) 250px; } .gf-g4 { grid-template-columns: 160px 230px minmax(0,1fr); }
  .gf-row { grid-template-columns: minmax(0,1fr) 78px 38px; } .gf-bar { display: none; } .gf-stu { padding: 4px 8px; font-size: 15px; } .gf .gf-who { font-size: 25px; } .gf-body { padding: 24px 20px; }
}
`;
