// BoardHome.tsx
// The start page of the board, and the list behind each tool.
// It only shows things. What a click does comes from BoardPage.
import React, { useMemo, useState } from 'react';
import { BoardIcon } from './boardUi';
import { LessonIcon } from './lessonParts';

export interface HomeTool { key: string; name: string; icon: string; /** Not ready yet. */ soon?: boolean; /** Two places wide, for a long name. */ wide?: boolean; open: () => void }
export interface HomeGroup { name: string; tools: HomeTool[] }
export interface HomeItem { id: string; icon: string; name: string; /** What it is, for the Continue list. */ kind: string; when: string; warn?: boolean; /** A heading over it in the list of its tool. */ under?: string; /** The number of the lesson in its unit, in the place of the icon. */ no?: number; open: () => void; edit?: () => void; copy?: () => void; remove?: () => void; removeName?: string; back?: boolean }

const P: Record<string, string> = {
  page: 'M3 5h18v14H3z', shelf: 'M4 4h4v16H4zM8 4h4v16H8zM13.500 5.200l3.800-1 4 14.800-3.800 1zM4 8h8', pdf: 'M6 3h9l4 4v14H6zM15 3v5h4M9 13h7M9 17h5', boards: 'M7 8h14v12H7zM17 4H3v12',
  read: 'M12 6c-2-1.500-5-2-9-2v14c4 0 7 .5 9 2 2-1.500 5-2 9-2V4c-4 0-7 .5-9 2zM12 6v14', listen: 'M4 14v-2a8 8 0 0 1 16 0v2M4 14h4v6H5.500A1.500 1.500 0 0 1 4 18.500zM20 14h-4v6h2.500a1.500 1.500 0 0 0 1.500-1.500z', grammar: 'm3 6 1.500 1.500L7 5M3 13l1.500 1.500L7 12M3 20l1.500 1.500L7 19M11 6.500h10M11 13.500h10M11 20.500h6', words: 'M3 17 7.500 6 12 17M4.700 13.500h5.600M20.500 10v7M20.500 13.500a3 3.500 0 1 0-6 0 3 3.500 0 0 0 6 0',
  cross: 'M4 4h16v16H4zM4 9.300h16M4 14.700h16M9.300 4v16M14.700 4v16', gap: 'M4 6h16M4 12h4M16 12h4M4 18h9M10 13.500h4', talk: 'M4 5h12v8H9l-3 3v-3H4zM19 9h1v8h-2v3l-3-3H11', glass: 'M11 4.500a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM16 16l4.500 4.500',
};
const Icon: React.FC<{ name: string; size?: number }> = ({ name, size = 22 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.900" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}><path d={P[name]} /></svg>;

export const HOME_CSS = `
.bd .hm { flex: 1; min-height: 0; overflow: hidden auto; scrollbar-gutter: stable both-edges; background: #fff; } .bd .hm > div { max-width: 1128px; margin: 0 auto; padding: clamp(18px, 4.6vh, 46px) 24px 70px; }
.bd .hm-t { display: flex; align-items: center; gap: 12px; margin-bottom: clamp(16px, 3vh, 26px); } .bd .hm-t h1 { margin-right: auto; font-size: 38px; }
.bd .hm-q { position: relative; width: 290px; } .bd .hm-q svg { position: absolute; left: 14px; top: 13px; color: #565D78; pointer-events: none; } .bd .hm-q .bd-in { padding: 0 14px 0 44px; } .bd .hm-q input::placeholder { color: #565D78; opacity: 1; }
.bd .hm h2 { font-size: 21px; } .bd .hm-g { margin: clamp(20px, 3.6vh, 32px) 0 clamp(8px, 1.3vh, 12px); } .bd .hm-r { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
.bd .hm-r button { position: relative; display: flex; align-items: center; gap: 13px; height: 62px; padding: 0 18px; border: 1px solid #CDD2E0; border-radius: 12px; background: #fff; font-size: 17px; font-weight: 600; line-height: 1.25; text-align: left; } .bd .hm-r svg { color: #4338CA; } .bd .hm-r button:hover { border-color: #4338CA; box-shadow: 0 0 0 1px #4338CA; }
.bd .hm-r.big button { flex-direction: column; align-items: flex-start; justify-content: space-between; height: clamp(98px, 14.6vh, 124px); padding: 19px 20px 17px; border-radius: 16px; font-size: 20px; } .bd .hm-r .w { grid-column: span 2; }
.bd .hm-r em { position: absolute; right: 18px; top: 20px; color: #565D78; font-size: 15px; font-style: normal; font-weight: 500; } .bd .hm-r .soon, .bd .hm-r .soon svg { color: #6A718B; } .bd .hm-r .soon { border-color: #E1E4ED; background: #FAFBFD; }
.bd .hm-l { margin-top: 6px; border-bottom: 1px solid #E1E4ED; } .bd .hm-l .bd-li > button:first-child { min-height: 56px; min-width: 0; font-size: 17px; } .bd .hm-l .bd-li svg { color: #565D78; } .bd .hm-l .k { flex: none; width: 178px; font-size: 16px; font-weight: 500; color: #565D78; } .bd .hm-l .no { flex: none; width: 22px; color: #4338CA; font-size: 18px; font-weight: 700; text-align: center; } .bd .hm-l small { width: 142px; text-align: right; } .bd .hm-l .bd-li .bd-btn { height: 40px; margin-right: 4px; padding: 0 14px; font-size: 16px; }
.bd .hm-m { margin-top: 16px; } .bd .hm-e { padding: 14px 0; color: #565D78; } .bd .hm-e .bd-btn { margin-left: 12px; } .bd .hm-l + .hm-u, .bd .hm-u { margin: 30px 0 0; }
@media (max-width: 820px) { .bd .hm-r { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; } .bd .hm-r button { padding: 0 14px; font-size: 16px; } .bd .hm-r.big button { padding: 15px 14px; font-size: 18px; } .bd .hm-l .k { display: none; } .bd .hm-l small { width: auto; } .bd .hm-t { flex-wrap: wrap; } .bd .hm-q { order: 3; width: 100%; } }
`;
const Row: React.FC<{ x: HomeItem; kind: boolean }> = ({ x, kind }) => <div className="bd-li"><button type="button" onClick={x.open}>{x.no && !kind ? <b className="no" title={`Lesson ${x.no}`}>{x.no}</b> : <Icon name={x.icon} />}<span>{x.name}</span>{kind && <span className="k">{x.kind}</span>}<small className={x.warn ? 'warn' : ''}>{x.when}</small></button>
  {x.edit && !kind && <button type="button" className="bd-btn" aria-label={`Edit or print ${x.name}`} onClick={x.edit}>Edit or print</button>}
  {x.copy && !kind && <button type="button" className="bd-sq" title="Make a copy" aria-label={`Copy ${x.name}`} onClick={x.copy}><LessonIcon name="copy" size={19} /></button>}
  {x.remove ? <button type="button" className="bd-sq" title={x.removeName ?? 'Delete'} aria-label={`${x.removeName ?? 'Delete'} ${x.name}`} onClick={x.remove}>{x.back ? <LessonIcon name="first" size={19} /> : <BoardIcon name="bin" size={19} />}</button> : !kind && <i style={{ width: 46 }} />}</div>;
const State: React.FC<{ failed: boolean; retry: () => void }> = ({ failed, retry }) => failed ? <p className="hm-e">Your work did not load.<button type="button" className="bd-btn" onClick={retry}>Try again</button></p> : <p className="hm-e">Loading…</p>;

const FIRST = 6;
export const BoardHome: React.FC<{ board: HomeTool[]; groups: HomeGroup[]; items: HomeItem[] | null; failed: boolean; retry: () => void; signOut: () => void }> = ({ board, groups, items, failed, retry, signOut }) => {
  const [q, setQ] = useState(''), [more, setMore] = useState(false), words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = useMemo(() => (items || []).filter(x => words.every(w => `${x.name} ${x.kind}`.toLowerCase().includes(w))), [items, q]), list = more || words.length ? found : found.slice(0, FIRST);
  const tools = (all: HomeTool[]) => all.map(t => <button key={t.key} type="button" className={`${t.wide ? 'w' : ''}${t.soon ? ' soon' : ''}`} onClick={t.open}><Icon name={t.icon} size={28} />{t.name}{t.soon && <em>Soon</em>}</button>);
  return <main className="hm"><style>{HOME_CSS}</style><div>
    <header className="hm-t"><h1>Board</h1><div className="hm-q"><Icon name="glass" size={20} /><input className="bd-in" value={q} autoComplete="off" spellCheck={false} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setQ(''); }} placeholder="Search your work" aria-label="Search your work" /></div><button type="button" className="bd-btn" onClick={signOut}><BoardIcon name="out" />Sign out</button></header>
    {!words.length && <><div className="hm-r">{tools(board)}</div>{groups.map(g => <React.Fragment key={g.name}><h2 className="hm-g">{g.name}</h2><div className="hm-r big">{tools(g.tools)}</div></React.Fragment>)}</>}
    <h2 className="hm-g">{words.length ? 'Found' : 'Continue'}</h2>
    {failed && <State failed retry={retry} />}{!items ? !failed && <State failed={false} retry={retry} /> : !list.length ? <p className="hm-e">{words.length ? 'Nothing has this name.' : 'Your lessons and boards appear here, ready for another day.'}</p> : <div className="hm-l">{list.map(x => <Row key={x.id} x={x} kind />)}</div>}
    {list.length < found.length && <button type="button" className="bd-btn hm-m" onClick={() => setMore(true)}>Show all {found.length}</button>}</div></main>;
};

/** Everything you made with one tool. */
export const BoardList: React.FC<{ name: string; add: string; onAdd: () => void; onBack: () => void; none: string; items: HomeItem[] | null; failed: boolean; retry: () => void }> = ({ name, add, onAdd, onBack, none, items, failed, retry }) => {
  const heads = [...new Set((items || []).map(x => x.under || ''))];   // in the order in which they come
  return <main className="hm"><style>{HOME_CSS}</style><div>
    <header className="hm-t"><button type="button" className="bd-btn" onClick={onBack}><BoardIcon name="back" />Board</button><h1 style={{ marginLeft: 8 }}>{name}</h1><button type="button" className="bd-btn main" onClick={onAdd}><LessonIcon name="plus" />{add}</button></header>
    {failed && <State failed retry={retry} />}{!items ? !failed && <State failed={false} retry={retry} /> : !items.length ? <p className="hm-e">{none}</p> : heads.map(h => <React.Fragment key={h}>{h && <h2 className="hm-u">{h}</h2>}<div className="hm-l">{items.filter(x => (x.under || '') === h).map(x => <Row key={x.id} x={x} kind={false} />)}</div></React.Fragment>)}</div></main>;
};
