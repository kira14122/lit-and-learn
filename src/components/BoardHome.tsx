// BoardHome.tsx
// The start page of the board, and the list behind each tool.
// It only shows things. What a click does comes from BoardPage.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BoardIcon } from './boardUi';
import type { PrintSheet } from './guidedPrint';
import { LessonIcon } from './lessonParts';

export interface HomeTool { key: string; name: string; icon: string; /** Not ready yet. */ soon?: boolean; /** Two places wide, for a long name. */ wide?: boolean; open: () => void }
export interface HomeGroup { name: string; tools: HomeTool[] }
type Part = 'd' | 'p' | 's' | 'l';
export interface HomeItem { id: string; icon: string; name: string; /** What it is, for the Continue list. */ kind: string; when: string; warn?: boolean; /** A heading over it in the list of its tool. */ under?: string; /** The number of the lesson in its unit, in the place of the icon. */ no?: number; /** The language that it teaches, under its name in the list. */ about?: string; /** The worksheets in it, to open one of them at once: d = guided discovery, p = practice or activities, s = speaking, l = word list. */ parts?: { w: Part; open: () => void }[]; open: () => void; edit?: () => void; copy?: () => void; /** What you can print of it. more = the name of an extra sheet. */ sheets?: (more?: string) => Promise<PrintSheet[]>; remove?: () => void; removeName?: string; back?: boolean;
  /** A reading: the short text of Monday or the long one of Wednesday (null = you did not say it yet), its unit (0 = none) and its week. */ text?: { kind: 'unit' | 'long' | null; unit: number; week: number }; /** Opens a reading at one part. */ go?: { name: string; open: () => void }[] }

const P: Record<string, string> = {
  page: 'M3 5h18v14H3z', shelf: 'M4 4h4v16H4zM8 4h4v16H8zM13.500 5.200l3.800-1 4 14.800-3.800 1zM4 8h8', pdf: 'M6 3h9l4 4v14H6zM15 3v5h4M9 13h7M9 17h5', boards: 'M7 8h14v12H7zM17 4H3v12',
  read: 'M12 6c-2-1.500-5-2-9-2v14c4 0 7 .5 9 2 2-1.500 5-2 9-2V4c-4 0-7 .5-9 2zM12 6v14', listen: 'M4 14v-2a8 8 0 0 1 16 0v2M4 14h4v6H5.500A1.500 1.500 0 0 1 4 18.500zM20 14h-4v6h2.500a1.500 1.500 0 0 0 1.500-1.500z', grammar: 'm3 6 1.500 1.500L7 5M3 13l1.500 1.500L7 12M3 20l1.500 1.500L7 19M11 6.500h10M11 13.500h10M11 20.500h6', words: 'M3 17 7.500 6 12 17M4.700 13.500h5.600M20.500 10v7M20.500 13.500a3 3.500 0 1 0-6 0 3 3.500 0 0 0 6 0',
  cross: 'M4 4h16v16H4zM4 9.300h16M4 14.700h16M9.300 4v16M14.700 4v16', gap: 'M4 6h16M4 12h4M16 12h4M4 18h9M10 13.500h4', talk: 'M4 5h12v8H9l-3 3v-3H4zM19 9h1v8h-2v3l-3-3H11', down: 'm6 9 6 6 6-6', pencil: 'm4 20 1-5L16 4l4 4L9 19zM14 6l4 4', dots: 'M5 12h.01M12 12h.01M19 12h.01', print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z', glass: 'M11 4.500a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM16 16l4.500 4.500',
};
const Icon: React.FC<{ name: string; size?: number; w?: number }> = ({ name, size = 22, w = 1.9 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}><path d={P[name]} /></svg>;

export const HOME_CSS = `
.bd .hm { flex: 1; min-height: 0; overflow: hidden auto; scrollbar-gutter: stable both-edges; background: #fff; } .bd .hm > div { max-width: 1128px; margin: 0 auto; padding: clamp(18px, 4.6vh, 46px) 24px 70px; }
.bd .hm-t { display: flex; align-items: center; gap: 12px; margin-bottom: clamp(16px, 3vh, 26px); } .bd .hm-t h1 { margin-right: auto; font-size: 38px; }
.bd .hm-q { position: relative; width: 290px; } .bd .hm-q svg { position: absolute; left: 14px; top: 13px; color: #565D78; pointer-events: none; } .bd .hm-q .bd-in { padding: 0 14px 0 44px; } .bd .hm-q input::placeholder { color: #565D78; opacity: 1; }
.bd .hm h2 { font-size: 21px; } .bd .hm-g { margin: clamp(20px, 3.6vh, 32px) 0 clamp(8px, 1.3vh, 12px); } .bd .hm-r { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
.bd .hm-r button { position: relative; display: flex; align-items: center; gap: 13px; height: 62px; padding: 0 18px; border: 1px solid #CDD2E0; border-radius: 12px; background: #fff; font-size: 17px; font-weight: 600; line-height: 1.25; text-align: left; } .bd .hm-r svg { color: #4338CA; } .bd .hm-r button:hover { border-color: #4338CA; box-shadow: 0 0 0 1px #4338CA; }
.bd .hm-r.big button { flex-direction: column; align-items: flex-start; justify-content: space-between; height: clamp(98px, 14.6vh, 124px); padding: 19px 20px 17px; border-radius: 16px; font-size: 20px; } .bd .hm-r .w { grid-column: span 2; }
.bd .hm-r em { position: absolute; right: 18px; top: 20px; color: #565D78; font-size: 15px; font-style: normal; font-weight: 500; } .bd .hm-r .soon, .bd .hm-r .soon svg { color: #6A718B; } .bd .hm-r .soon { border-color: #E1E4ED; background: #FAFBFD; }
.bd .hm-l { margin-top: 6px; border-bottom: 1px solid #E1E4ED; } .bd .hm-l .bd-li > button:first-child { min-height: 56px; min-width: 0; font-size: 17px; } .bd .hm-l .bd-li svg { color: #565D78; } .bd .hm-l .k { flex: none; width: 178px; font-size: 16px; font-weight: 500; color: #565D78; } .bd .hm-l small { width: 142px; text-align: right; } .bd .hm-l .bd-li .bd-btn { height: 40px; margin-right: 4px; padding: 0 14px; font-size: 16px; }
.bd .hm-m { margin-top: 16px; } .bd .hm-e { padding: 14px 0; color: #565D78; } .bd .hm-e .bd-btn { margin-left: 12px; }
/* Grammar and Vocabulary: a card for each unit, and one line for each lesson with its extra practice. */
.bd .un { margin-top: 18px; border: 1px solid #D5D9E6; border-radius: 16px; background: #fff; } .bd .un-h { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 58px; padding: 0 22px 0 18px; border: 0; border-radius: 15px; background: #F5F5FD; text-align: left; } .bd .un-h[aria-expanded=true] { border-radius: 15px 15px 0 0; } .bd .un-h:hover { background: #ECEBFB; }
.bd .un-h svg { color: #4338CA; transition: transform .15s; } .bd .un-h[aria-expanded=false] svg { transform: rotate(-90deg); } .bd .un-h h2 { font-size: 21px; } .bd .un-h span { margin-left: auto; color: #565D78; font-size: 16px; font-weight: 500; } .bd .un.q .un-h { background: #F7F8FB; } .bd .un.q .un-h h2, .bd .un.q .un-h svg { color: #565D78; }
.bd .un-r { position: relative; display: flex; align-items: center; gap: 4px; min-height: 66px; padding: 0 12px 0 0; border-top: 1px solid #E1E4ED; } .bd .un-r:hover { background: #FAFAFE; } .bd .un-r:last-child { border-radius: 0 0 15px 15px; }
.bd .un-r > .o { flex: 1; min-width: 0; align-self: stretch; display: flex; align-items: center; gap: 16px; padding: 10px 8px 10px 18px; border: 0; background: none; font-size: 19px; font-weight: 600; line-height: 1.3; text-align: left; } .bd .un-r > .o > span { overflow-wrap: anywhere; } .bd .un-r .t i { display: block; margin-top: 1px; color: #565D78; font-size: 16px; font-style: normal; font-weight: 500; } .bd .un-r > .o:hover .t > span { color: #372EB0; text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 4px; }
.bd .un-r .no { flex: none; display: grid; place-items: center; width: 38px; height: 38px; border-radius: 10px; background: #E9E7FC; color: #372EB0; font-size: 19px; font-weight: 700; } .bd .un-r .no svg { color: #565D78; } .bd .un-r .no.none { background: #F0F1F6; } .bd .un-r small { flex: none; color: #8A5300; font-size: 15px; font-weight: 600; }
.bd .un-s { flex: none; display: grid; justify-items: stretch; align-items: center; } .bd .un-s > div { display: grid; justify-items: stretch; } .bd .un-s button { height: 44px; padding: 0 6px; border: 0; border-radius: 10px; background: none; color: #372EB0; font-size: 16px; font-weight: 600; white-space: nowrap; } .bd .un-s > .two button { height: 34px; } .bd .un-s button:hover { background: #E9E7FC; } .bd .un-s i { color: #8A90A8; font-style: normal; text-align: center; } .bd .un-r .un-m > .bd-sq { width: 44px; height: 44px; color: #3B4260; } .bd .un-r .un-m > .bd-sq[aria-expanded=true] { background: #E9E7FC; color: #372EB0; } .bd .un-m { position: relative; flex: none; } .bd .un-m .bd-menu { top: 48px; right: 0; width: max-content; min-width: 230px; max-width: min(420px, 80vw); } .bd .un-m .bd-menu button { height: auto; min-height: 46px; padding: 8px 14px; font-size: 16px; } .bd .un-m .bd-menu svg { color: #565D78; } .bd .un-m .bd-menu hr { height: 1px; margin: 6px 8px; border: 0; background: #E1E4ED; } .bd .un-m .bd-menu > b { display: block; padding: 8px 14px 6px; font-size: 16px; font-weight: 600; } .bd .un-m .bd-menu.pr { display: grid; grid-template-columns: auto auto; gap: 0 8px; padding: 10px; } .bd .un-m .bd-menu.pr.one { grid-template-columns: auto; } .bd .un-m .bd-menu.up { top: auto; bottom: 48px; } .bd .un-m .pr b { display: block; padding: 6px 14px 4px; color: #565D78; font-size: 14.500px; font-weight: 600; } .bd .un-m .pr button { min-height: 42px; white-space: nowrap; } .bd .un-m .pr .a { color: #372EB0; background: #F1F0FD; } .bd .un-m .pr .a:hover { background: #E3E0FB; } .bd .un-m .pr p { margin: 0; padding: 12px 14px; font-size: 16px; }
.bd .un-r .kd { flex: none; width: 138px; font-size: 17px; font-weight: 600; line-height: 1.3; } .bd .un-r .kd i { display: block; color: #565D78; font-size: 15px; font-style: normal; font-weight: 500; } .bd .un-r.add { gap: 16px; padding-left: 18px; } .bd .un-r.add:hover { background: none; } .bd .un-r.add .kd { color: #565D78; } .bd .un-r.add .bd-btn { height: 42px; padding: 0 16px 0 12px; border: 1px dashed #8A90A8; color: #372EB0; font-size: 16px; } .bd .un-r.add .bd-btn:hover { border-color: #4338CA; background: #F5F5FD; }
.bd .un-m .bd-menu .red, .bd .un-m .bd-menu .red svg { color: #B42318; }
.bd .un .bd-li { padding: 0 12px 0 10px; } .bd .un .bd-li > button:first-child { min-height: 56px; font-size: 17px; } .bd .un .bd-li svg { color: #565D78; } .bd .un .bd-li:last-child { border-radius: 0 0 15px 15px; }
@media (max-width: 820px) { .bd .un-r { flex-wrap: wrap; padding: 0 12px 12px; } .bd .un-r > .o { flex: 1 0 100%; padding: 12px 0 4px 12px; } .bd .un-s { display: flex !important; flex-wrap: wrap; flex: 1; padding-left: 6px; } .bd .un-s > div:has(> i) { display: none; } .bd .un-s > div { display: flex; flex-wrap: wrap; } .bd .un-s button { flex: none; } .bd .un-m { position: static; } .bd .un-r.add { flex-wrap: nowrap; padding: 10px 12px 10px 24px; } .bd .un-m .bd-menu, .bd .un-m .bd-menu.up { top: calc(100% - 8px); bottom: auto; left: 12px; right: auto; } } @media (max-width: 480px) { .bd .un-r .kd { width: 104px; } .bd .un-r.add { gap: 12px; } .bd .un-m .bd-menu.pr { grid-template-columns: auto; } }
@media (max-width: 820px) { .bd .hm-r { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; } .bd .hm-r button { padding: 0 14px; font-size: 16px; } .bd .hm-r.big button { padding: 15px 14px; font-size: 18px; } .bd .hm-l .k { display: none; } .bd .hm-l small { width: auto; } .bd .hm-t { flex-wrap: wrap; } .bd .hm-q { order: 3; width: 100%; } }
`;
const Row: React.FC<{ x: HomeItem; kind: boolean }> = ({ x, kind }) => <div className="bd-li"><button type="button" onClick={x.open}><Icon name={x.icon} /><span>{x.name}</span>{kind && <span className="k">{x.kind}</span>}<small className={x.warn ? 'warn' : ''}>{x.when}</small></button>
  {x.edit && !kind && <button type="button" className="bd-btn" aria-label={`Edit or print ${x.name}`} onClick={x.edit}>Edit or print</button>}
  {x.copy && !kind && <button type="button" className="bd-sq" title="Make a copy" aria-label={`Copy ${x.name}`} onClick={x.copy}><LessonIcon name="copy" size={19} /></button>}
  {x.remove ? <button type="button" className="bd-sq" title={x.removeName ?? 'Delete'} aria-label={`${x.removeName ?? 'Delete'} ${x.name}`} onClick={x.remove}>{x.back ? <LessonIcon name="first" size={19} /> : <BoardIcon name="bin" size={19} />}</button> : !kind && <i style={{ width: 46 }} />}</div>;
const State: React.FC<{ failed: boolean; retry: () => void }> = ({ failed, retry }) => failed ? <p className="hm-e">Your work did not load.<button type="button" className="bd-btn" onClick={retry}>Try again</button></p> : <p className="hm-e">Loading…</p>;

const FIRST = 6;
export const BoardHome: React.FC<{ board: HomeTool[]; groups: HomeGroup[]; items: HomeItem[] | null; failed: boolean; retry: () => void; signOut: () => void }> = ({ board, groups, items, failed, retry, signOut }) => {
  const [q, setQ] = useState(''), [more, setMore] = useState(false), words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = useMemo(() => (items || []).filter(x => words.every(w => `${x.name} ${x.kind} ${x.about ?? ''}`.toLowerCase().includes(w))), [items, q]), list = more || words.length ? found : found.slice(0, FIRST);
  const tools = (all: HomeTool[]) => all.map(t => <button key={t.key} type="button" className={`${t.wide ? 'w' : ''}${t.soon ? ' soon' : ''}`} onClick={t.open}><Icon name={t.icon} size={28} />{t.name}{t.soon && <em>Soon</em>}</button>);
  return <main className="hm"><style>{HOME_CSS}</style><div>
    <header className="hm-t"><h1>Board</h1><div className="hm-q"><Icon name="glass" size={20} /><input className="bd-in" value={q} autoComplete="off" spellCheck={false} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setQ(''); }} placeholder="Search your work" aria-label="Search your work" /></div><button type="button" className="bd-btn" onClick={signOut}><BoardIcon name="out" />Sign out</button></header>
    {!words.length && <><div className="hm-r">{tools(board)}</div>{groups.map(g => <React.Fragment key={g.name}><h2 className="hm-g">{g.name}</h2><div className="hm-r big">{tools(g.tools)}</div></React.Fragment>)}</>}
    <h2 className="hm-g">{words.length ? 'Found' : 'Continue'}</h2>
    {failed && <State failed retry={retry} />}{!items ? !failed && <State failed={false} retry={retry} /> : !list.length ? <p className="hm-e">{words.length ? 'Nothing has this name.' : 'Your lessons and boards appear here, ready for another day.'}</p> : <div className="hm-l">{list.map(x => <Row key={x.id} x={x} kind />)}</div>}
    {list.length < found.length && <button type="button" className="bd-btn hm-m" onClick={() => setMore(true)}>Show all {found.length}</button>}</div></main>;
};

/** A lesson and its extra practice. */
interface Pair { x: HomeItem; more: HomeItem[] }
const EXTRA = /(?:\bmore\s+practice\b|[?!:.,(–—-]\s*challenge\b\)?)(\s*\d+)?/i, HARD = /[?!:.,(–—-]\s*challenge\b/i, plain = (s: string) => s.replace(EXTRA, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** "Stative Verbs: More Practice" and "Stative Verbs: Challenge" belong to "Stative Verbs": the same unit, and the same number or the same name. Without its lesson it has its own line. */
const pairs = (l: HomeItem[]): Pair[] => {
  const main = l.filter(x => !EXTRA.test(x.name)).map((x): Pair => ({ x, more: [] })), alone: HomeItem[] = [];
  l.filter(x => EXTRA.test(x.name)).forEach(e => { const near = main.filter(m => !!m.x.no && m.x.no === e.no), same = (a: Pair[]) => a.find(m => plain(m.x.name) === plain(e.name)), to = same(near) ?? near[0] ?? same(main.filter(m => !m.x.no || !e.no)); if (to) to.more.push(e); else alone.push(e); });
  main.forEach(p => p.more.sort((a, b) => Number(HARD.test(a.name)) - Number(HARD.test(b.name))));
  const at = (p: Pair) => l.indexOf(p.x); return [...main, ...alone.map((x): Pair => ({ x, more: [] }))].sort((a, b) => at(a) - at(b));
};
/** Print: every sheet of the lesson and of its extra practice, one by one or all together. */
type Print = (list: PrintSheet[], name: string) => Promise<void>;
const PrintMenu: React.FC<{ get: () => Promise<PrintSheet[]>; name: string; up: boolean; onPrint: Print; close: () => void }> = ({ get, name, up, onPrint, close }) => {
  const [l, setL] = useState<PrintSheet[] | null>(null), [bad, setBad] = useState(false), first = useRef(get);
  useEffect(() => { let on = true; first.current().then(x => { if (on) setL(x); }, e => { console.error('Print, loading:', e); if (on) setBad(true); }); return () => { on = false; }; }, []);
  const group = (head: string, all: string, s: PrintSheet[]) => { const every = s.filter(y => !y.both); return s.length > 0 && <div><b>{head}</b>{every.length > 1 && <button type="button" className="a" onClick={() => { close(); void onPrint(every, `${name}, ${all.toLowerCase()}`); }}>{all}</button>}{s.map(y => <button key={y.key} type="button" onClick={() => { close(); void onPrint([y], `${name}, ${y.name}`); }}>{y.name}</button>)}</div>; };
  const work = l?.filter(y => !y.answers) ?? [], keys = l?.filter(y => y.answers) ?? [];
  return <div className={`bd-menu pr${up ? ' up' : ''}${work.length && keys.length ? '' : ' one'}`}>{bad ? <p role="alert">It did not load. Check the internet and try again.</p> : !l ? <p>Loading…</p> : !l.length ? <p>There is nothing to print yet.</p> : <>{group('For the class', 'All the worksheets', work)}{group('For you', 'All the answers', keys)}</>}</div>;
};
/** The columns: the worksheets in the order of a class, then the extra sheets. w = its width. */
type Col = Part | 'more' | 'hard' | 'go';
const COLS: Record<Col, { name: string; full: string; w: number }> = { d: { name: 'Discovery', full: 'Guided discovery', w: 100 }, p: { name: 'Practice', full: 'Practice', w: 88 }, s: { name: 'Speaking', full: 'Speaking', w: 94 }, l: { name: 'Word list', full: 'Word list', w: 94 }, more: { name: 'More practice', full: 'More practice', w: 126 }, hard: { name: 'Challenge', full: 'Challenge', w: 102 }, go: { name: '', full: '', w: 104 } };
const isHard = (x: HomeItem) => HARD.test(x.name);
/** Every lesson of the list has the same columns. A column stands here only when one lesson has something for it. */
const colsOf = (l: Pair[], vocab: boolean): Col[] => l.some(p => p.x.text) ? l.some(p => p.x.go?.length) ? ['go'] : [] : (['d', 'p', 's', 'l', 'more', 'hard'] as Col[]).filter(c => c === 'more' ? l.some(p => p.more.some(y => !isHard(y))) : c === 'hard' ? l.some(p => p.more.some(isHard)) : c === (vocab ? 'p' : 'd') || c === 'p' || l.some(p => p.x.parts?.some(y => y.w === c)));
const colName = (c: Col, vocab: boolean, full = false) => c === 'p' && vocab ? 'Activities' : COLS[c][full ? 'full' : 'name'];

const DAY = { unit: ['Unit text', 'Monday'], long: ['Long text', 'Wednesday'] } as const;
/** What a reading is, and its day. In a unit of two weeks or more, also the week. */
const Kind: React.FC<{ k: 'unit' | 'long' | null; week: number }> = ({ k, week }) => <span className="kd">{k ? DAY[k][0] : 'Text'}{(k || week > 0) && <i>{[week ? `Week ${week}` : '', k ? DAY[k][1] : ''].filter(Boolean).join(', ')}</i>}</span>;
/** The readings of one unit, week by week. When a week has only one of its two texts, there is a place for the other one. */
interface Gap { k: 'unit' | 'long'; unit: number; week: number }
const weeksOf = (l: HomeItem[]): { many: boolean; lines: (HomeItem | Gap)[] } => {
  const weeks = [...new Set(l.map(x => x.text!.week))], many = weeks.length > 1 || weeks.some(w => w > 1);
  return { many, lines: weeks.flatMap((week): (HomeItem | Gap)[] => {
    const a = l.filter(x => x.text!.week === week), unit = a[0].text!.unit, has = (k: string | null) => a.some(x => x.text!.kind === k); if (!unit || has(null) || has('unit') === has('long')) return a;
    return has('unit') ? [...a, { k: 'long', unit, week }] : [{ k: 'unit', unit, week }, ...a];
  }) };
};

const Lesson: React.FC<{ p: Pair; cols: Col[]; vocab: boolean; menu: string; setMenu: (m: string) => void; onPrint: Print; /** Say the week of a reading. */ weeks?: boolean }> = ({ p: { x, more }, cols, vocab, menu, setMenu, onPrint, weeks }) => {
  const [up, setUp] = useState(false);
  const extra = (y: HomeItem) => { const kin = more.filter(z => isHard(z) === isHard(y)); return `${isHard(y) ? 'Challenge' : 'More practice'}${kin.length > 1 ? ` ${kin.indexOf(y) + 1}` : ''}`; }, wait = [x, ...more].find(y => y.warn), all = [x, ...more], key = (k: string) => `${k}${x.id}`, what = (y: HomeItem) => y === x ? x.text ? 'the reading' : 'the lesson' : isHard(y) ? `the ${extra(y).toLowerCase()}` : extra(y).toLowerCase();
  const flip = (k: string, high: number) => (e: React.MouseEvent) => { const r = e.currentTarget.getBoundingClientRect(); setUp(innerHeight - r.bottom < high + 20 && r.top > high + 30); setMenu(menu === key(k) ? '' : key(k)); };
  const sheets = (c: Col) => c === 'go' ? (x.go ?? []).map(y => ({ id: y.name, name: y.name, of: `${x.name}, ${y.name}`, open: y.open })) : c === 'more' || c === 'hard' ? more.filter(y => isHard(y) === (c === 'hard')).map(y => ({ id: y.id, name: extra(y), of: y.name, open: y.open })) : (x.parts ?? []).filter(y => y.w === c).map(y => ({ id: c, name: colName(c, vocab), of: `${x.name}, ${colName(c, vocab, true)}`, open: y.open }));
  return <div className="un-r"><button type="button" className="o" title="Open on the board" onClick={x.open}>{x.text ? <Kind k={x.text.kind} week={weeks ? x.text.week : 0} /> : <b className={`no${x.no ? '' : ' none'}`}>{x.no ? <span aria-label={`Lesson ${x.no}`}>{x.no}</span> : <Icon name={x.icon} size={20} />}</b>}<span className="t"><span>{x.name}</span>{x.about && <i>{x.about}</i>}</span></button>
    {wait && <small>{wait.when}</small>}
    <div className="un-s" style={{ gridTemplateColumns: cols.map(c => `${COLS[c].w}px`).join(' ') }}>{cols.map(c => { const l = sheets(c); return <div key={c} className={l.length > 1 ? 'two' : undefined}>{l.length ? l.map(y => <button key={y.id} type="button" title={`Open on the board: ${y.of}`} onClick={y.open}>{y.name}</button>) : c === 'go' ? null : <i title={`No ${colName(c, vocab, true).toLowerCase()} yet`} aria-label={`No ${colName(c, vocab, true).toLowerCase()} yet`} role="img">–</i>}</div>; })}</div>
    {x.sheets && <div className="un-m"><button type="button" className="bd-sq" title="Print" aria-label={`Print ${x.name}`} aria-haspopup="menu" aria-expanded={menu === key('p')} onClick={flip('p', 110 + 42 * ((x.parts?.length ?? 2) + more.length))}><Icon name="print" size={21} /></button>
      {menu === key('p') && <PrintMenu name={x.name} up={up} onPrint={onPrint} close={() => setMenu('')} get={async () => (await Promise.all([x.sheets!(), ...more.map(y => y.sheets!(extra(y)))])).flat()} />}</div>}
    <div className="un-m"><button type="button" className="bd-sq" title="Edit or delete" aria-label={`Edit or delete ${x.name}`} aria-haspopup="menu" aria-expanded={menu === key('e') || menu === key('d')} onClick={flip(menu === key('d') ? 'd' : 'e', 70 + 50 * all.length)}><Icon name="dots" w={3.4} /></button>
      {menu === key('e') && <div className={`bd-menu${up ? ' up' : ''}`}>{all.map(y => y.edit && <button key={y.id} type="button" onClick={() => { setMenu(''); y.edit!(); }}><Icon name="pencil" size={19} />Edit {what(y)}</button>)}<hr /><button type="button" className="red" onClick={() => { if (more.length) setMenu(key('d')); else { setMenu(''); x.remove?.(); } }}><BoardIcon name="bin" size={19} />Delete{more.length ? '…' : ''}</button></div>}
      {menu === key('d') && <div className={`bd-menu${up ? ' up' : ''}`}><b>What do you want to delete?</b>{all.map(y => <button key={y.id} type="button" className="red" onClick={() => { setMenu(''); y.remove?.(); }}><BoardIcon name="bin" size={19} />Delete {what(y)}</button>)}</div>}</div></div>;
};
const OLD = 'Older lessons', NONE = 'No unit yet';
/** Makes the missing reading of a week. */
export type AddText = (unit: number, week: number, kind: 'unit' | 'long') => void;
/** The units, each in a card that opens and closes. The browser remembers which ones you closed, and with how many sheets: a new lesson opens its unit again. */
const Units: React.FC<{ name: string; items: HomeItem[]; onPrint: Print; onText?: AddText }> = ({ name, items, onPrint, onText }) => {
  const store = `ll_units_${name}`, [shut, setShut] = useState<Record<string, number>>(() => { try { const x = JSON.parse(localStorage.getItem(store) || '{}'); return x && typeof x === 'object' ? x : {}; } catch { return {}; } }), [menu, setMenu] = useState('');
  useEffect(() => { try { localStorage.setItem(store, JSON.stringify(shut)); } catch { /* a private window */ } }, [store, shut]);
  useEffect(() => { if (!menu) return; const off = (e: Event) => { if (e.type === 'keydown' ? (e as KeyboardEvent).key === 'Escape' : !(e.target as HTMLElement)?.closest?.('.un-m')) setMenu(''); }; addEventListener('pointerdown', off); addEventListener('keydown', off); return () => { removeEventListener('pointerdown', off); removeEventListener('keydown', off); }; }, [menu]);
  const vocab = items.some(x => x.kind.startsWith('Vocab')), under = [...new Set(items.map(x => x.under || ''))], cols = colsOf(under.filter(h => h !== OLD).flatMap(h => { const l = items.filter(x => (x.under || '') === h); return l[0].text ? l.map((x): Pair => ({ x, more: [] })) : pairs(l); }), vocab);
  return <>{under.map((h, i) => {
    const l = items.filter(x => (x.under || '') === h), old = h === OLD, texts = !!l[0].text, w = texts ? weeksOf(l) : null, p = old || texts ? [] : pairs(l), n = old || texts ? l.length : p.length, word = texts ? 'text' : 'lesson', was = shut[h], open = typeof was === 'number' ? l.length > was : !(old && items.length > l.length);
    return <section key={h} className={`un${old || h === NONE ? ' q' : ''}`}><button type="button" className="un-h" aria-expanded={open} aria-controls={`un${i}`} onClick={() => { setMenu(''); setShut(s => ({ ...s, [h]: open ? l.length : -1 })); }}><Icon name="down" /><h2>{h || 'Lessons'}</h2><span>{n} {n === 1 ? word : `${word}s`}</span></button>
      {open && <div id={`un${i}`}>{old ? l.map(x => <Row key={x.id} x={x} kind={false} />) : w ? w.lines.map(y => 'k' in y ? <div key={`${y.week}${y.k}`} className="un-r add"><Kind k={y.k} week={w.many ? y.week : 0} /><button type="button" className="bd-btn" onClick={() => onText?.(y.unit, y.week, y.k)}><LessonIcon name="plus" size={18} />Add the {DAY[y.k][0].toLowerCase()}</button></div> : <Lesson key={y.id} p={{ x: y, more: [] }} weeks={w.many} cols={cols} vocab={vocab} menu={menu} setMenu={setMenu} onPrint={onPrint} />) : p.map(y => <Lesson key={y.x.id} p={y} cols={cols} vocab={vocab} menu={menu} setMenu={setMenu} onPrint={onPrint} />)}</div>}</section>;
  })}</>;
};

/** Everything you made with one tool. */
export const BoardList: React.FC<{ name: string; add: string; onAdd: () => void; onBack: () => void; none: string; items: HomeItem[] | null; failed: boolean; retry: () => void; /** The lessons have units, and you can print them here. */ units?: Print; /** Readings: adds the text that a week does not have yet. */ onText?: AddText }> = ({ name, add, onAdd, onBack, none, items, failed, retry, units, onText }) => {
  return <main className="hm"><style>{HOME_CSS}</style><div>
    <header className="hm-t"><button type="button" className="bd-btn" onClick={onBack}><BoardIcon name="back" />Board</button><h1 style={{ marginLeft: 8 }}>{name}</h1><button type="button" className="bd-btn main" onClick={onAdd}><LessonIcon name="plus" />{add}</button></header>
    {failed && <State failed retry={retry} />}{!items ? !failed && <State failed={false} retry={retry} /> : !items.length ? <p className="hm-e">{none}</p> : units ? <Units name={name} items={items} onPrint={units} onText={onText} /> : <div className="hm-l">{items.map(x => <Row key={x.id} x={x} kind={false} />)}</div>}</div></main>;
};
