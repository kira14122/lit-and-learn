// GradingLessons.tsx
// Lessons: what each exam covered, skill by skill. Every change saves by itself,
// to the same records as before (test_lessons).
import React, { useEffect, useRef, useState } from 'react';
import type { LessonKey } from './feedbackEngine';
import { TESTS } from './gradingFlowHelpers';
import { termIndex } from './gradingClasses';
import { chain } from './gradingData';
import { Icon } from './gradingHomeUi';
import { Tick } from './gradingFlowUi';
import { Over } from './GradingResults';

export type LessonMap = Partial<Record<LessonKey, string[]>>;
const SKILLS: { key: LessonKey; label: string; ideas: string[] }[] = [
  { key: 'listening', label: 'Listening', ideas: ['following natural-speed audio', 'taking notes while listening', 'catching specific details and figures', 'getting the main idea on the first listen', 'following conversations with several speakers', 'hearing linking and weak forms', 'picking up attitude and tone'] },
  { key: 'grammar', label: 'Grammar', ideas: ['the passive voice', 'the second and third conditionals', 'articles', 'past simple and present perfect', 'prepositions', 'reported speech', 'relative clauses'] },
  { key: 'vocab', label: 'Vocabulary', ideas: ['phrasal verbs', 'compound adjectives', 'word formation', 'collocations', 'the unit vocabulary', 'synonyms and antonyms', 'idioms and fixed expressions'] },
  { key: 'reading', label: 'Reading', ideas: ['skimming for the main idea', 'scanning for specific information', 'working out meaning from context', 'reference words such as it, this and which', 'telling fact from opinion', 'reading longer texts under time pressure', 'following how a text is organised'] },
  { key: 'writing', label: 'Writing', ideas: ['paragraph structure and topic sentences', 'linking words and cohesion', 'answering the whole question', 'punctuation and capital letters', 'varying sentence length', 'formal and informal register', 'planning before you write', 'spelling of common words'] },
  { key: 'speaking', label: 'Speaking', ideas: ['speaking without long pauses', 'extending answers beyond one sentence', 'word and sentence stress', 'pronunciation of individual sounds', 'using a wider range of vocabulary', 'staying accurate when speaking quickly', 'asking for clarification'] },
];
const clean = (l: any): string[] => (Array.isArray(l) ? l.map(x => String(x || '').trim()).filter(Boolean) : []);
/** Adds without repeating what is there already. */
const join = (a: string[], b: string[]) => { const out = [...a]; b.forEach(x => { if (!out.some(y => y.toLowerCase() === x.toLowerCase())) out.push(x); }); return out; };
export const countOf = (m: LessonMap) => SKILLS.reduce((n, s) => n + clean(m[s.key]).length, 0);
const say = (n: number) => (n ? `${n} lesson${n === 1 ? '' : 's'}` : 'No lessons yet');

interface BoardProps {
  term: string; level: string; test: string; teacherEmail: string; db: () => Promise<any>;
  map: LessonMap; onMap: (m: LessonMap) => void; title: React.ReactNode; foot: React.ReactNode;
}
/** The six skills of one exam. Give it a `key` for each exam. */
export const LessonBoard: React.FC<BoardProps> = ({ term, level, test, teacherEmail, db, map, onMap, title, foot }) => {
  const now = useRef(map); now.current = map;
  const [state, setState] = useState<'ok' | 'saving' | 'bad'>('ok'), [why, setWhy] = useState('');
  const todo = useRef<LessonMap>({}), busy = useRef(false), here = useRef(true);
  const flush = () => {
    if (busy.current || !Object.keys(todo.current).length) return;
    busy.current = true; if (here.current) setState('saving');
    chain[`lessons|${term}|${level}|${test}`] = (async () => {
      let bad = '';
      try {
        const sb = await db();
        // One list after another, always the newest version of it.
        for (let k = Object.keys(todo.current)[0] as LessonKey; k; k = Object.keys(todo.current)[0] as LessonKey) {
          const lessons = todo.current[k]!; delete todo.current[k];
          const { error } = await sb.from('test_lessons').upsert([{ teacher_email: teacherEmail, term, course_level: level, assessment_name: test, skill: k, lessons }], { onConflict: 'teacher_email,term,course_level,assessment_name,skill' });
          if (error) { if (!todo.current[k]) todo.current[k] = lessons; throw error; }
        }
      } catch (e: any) { console.error('GradingLessons save:', e); bad = e?.message || 'try again'; }
      busy.current = false;
      if (here.current) { setState(bad ? 'bad' : 'ok'); setWhy(bad); }
    })();
  };
  const flushRef = useRef(flush); flushRef.current = flush;
  useEffect(() => {
    here.current = true;
    const again = () => flushRef.current(), t = setInterval(again, 8000);
    window.addEventListener('online', again);
    return () => { here.current = false; clearInterval(t); window.removeEventListener('online', again); flushRef.current(); };
  }, []);
  const set = (k: LessonKey, list: string[]) => { const m = { ...now.current, [k]: list }; now.current = m; todo.current[k] = list; onMap(m); flush(); };

  const [draft, setDraft] = useState<Partial<Record<LessonKey, string>>>({}), [more, setMore] = useState<string>('');
  const add = (k: LessonKey, text: string) => {
    const l = text.split(/\r?\n/).map(x => x.replace(/^\s*(?:[•*–-]|\d+[.)])\s*/, '').trim()).filter(Boolean), had = clean(now.current[k]), next = join(had, l);
    setDraft(d => ({ ...d, [k]: '' })); if (next.length > had.length) set(k, next);
  };
  const change = (k: LessonKey, i: number, text: string) => { const l = clean(now.current[k]), v = text.trim(); if (l[i] === undefined || v === l[i]) return; set(k, v ? l.map((x, j) => (j === i ? v : x)) : l.filter((_, j) => j !== i)); };

  // ── Copy from another exam ────────────────────────────────────────────────
  const [menu, setMenu] = useState<{ name: string; map: LessonMap }[] | 'wait' | null>(null), box = useRef<HTMLSpanElement>(null);
  const openMenu = async () => {
    if (menu) { setMenu(null); return; }
    setMenu('wait');
    try {
      const { data, error } = await (await db()).from('test_lessons').select('term,assessment_name,skill,lessons').eq('teacher_email', teacherEmail).eq('course_level', level);
      if (error) throw error;
      const all = new Map<string, { term: string; test: string; map: LessonMap }>();
      (data || []).forEach((r: any) => { const k = `${r.term}|${r.assessment_name}`, o = all.get(k) || { term: r.term, test: r.assessment_name, map: {} as LessonMap }; o.map[r.skill as LessonKey] = clean(r.lessons); all.set(k, o); });
      setMenu(m => (m ? Array.from(all.values()).filter(o => countOf(o.map) && !(o.term === term && o.test === test))
        .sort((a, b) => termIndex(b.term) - termIndex(a.term) || TESTS.indexOf(a.test) - TESTS.indexOf(b.test)).slice(0, 12).map(o => ({ name: o.term === term ? o.test : `${o.test}, ${o.term}`, map: o.map })) : m));
    } catch (e) { console.error('GradingLessons copy:', e); setMenu(null); setWhy('the other exams did not load'); }
  };
  useEffect(() => {
    if (!menu) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setMenu(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setMenu(null); } };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc, true); };
  }, [menu]);
  const copy = (from: LessonMap) => { setMenu(null); SKILLS.forEach(({ key }) => { const had = clean(now.current[key]), next = join(had, clean(from[key])); if (next.length > had.length) set(key, next); }); };

  return (<>
    <div className="gl-top"><div>{title}<p className="gf-grey">What did this exam cover? These lessons appear when you write the feedback.</p></div>
      <span className="gh-cls" ref={box}><button type="button" className="gf-btn" aria-expanded={!!menu} onClick={openMenu}>Copy from another exam</button>
        {menu && <span className="gh-menu">{menu === 'wait' ? <span className="gl-none">Loading…</span> : !menu.length ? <span className="gl-none">No other {level} exam has lessons yet.</span>
          : menu.map(o => <button key={o.name} type="button" onClick={() => copy(o.map)}><span><b>{o.name}</b><small className="grey">{say(countOf(o.map))}</small></span></button>)}</span>}</span></div>
    <div className="gl-grid">{SKILLS.map(s => { const list = clean(map[s.key]), ideas = s.ideas.filter(x => !list.some(y => y.toLowerCase() === x.toLowerCase())), few = list.length ? 2 : 3; return (
      <section key={s.key} className="gl-skill" aria-label={s.label}>
        <div className="gl-name"><i aria-hidden="true">{s.label[0]}</i><h2>{s.label}</h2>{list.length > 0 && <span className="gf-grey">{list.length}</span>}</div>
        {list.map((x, i) => <div key={`${i}|${x}`} className="gl-row"><input aria-label={`${s.label} lesson ${i + 1}`} defaultValue={x} title={x} onBlur={e => change(s.key, i, e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
          <button type="button" className="gs-x" aria-label={`Remove ${x}`} onMouseDown={e => e.preventDefault()} onClick={() => set(s.key, clean(now.current[s.key]).filter((_, j) => j !== i))}><Icon name="close" size={14} /></button></div>)}
        <input className="gl-add" aria-label={`Add a ${s.label.toLowerCase()} lesson`} placeholder="Add a lesson" value={draft[s.key] || ''} onChange={e => { const v = e.target.value; setDraft(d => ({ ...d, [s.key]: v })); }}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); add(s.key, e.currentTarget.value); } }} onBlur={e => add(s.key, e.target.value)}
          onPaste={e => { const t = e.clipboardData.getData('text'); if (/\S\r?\n\s*\S/.test(t)) { e.preventDefault(); add(s.key, t); } }} autoComplete="off" />
        <div className="gl-ideas">{ideas.slice(0, more === s.key ? 99 : few).map(x => <button key={x} type="button" onMouseDown={e => e.preventDefault()} onClick={() => add(s.key, x)}><b>+</b>{x}</button>)}
          {ideas.length > few && <button type="button" className="all" onClick={() => setMore(more === s.key ? '' : s.key)}>{more === s.key ? 'Fewer' : 'More ideas'}</button>}</div>
      </section>); })}</div>
    <div className="gf-foot"><span role="status" className={`gf-msg ${state === 'ok' ? 'ok' : state === 'bad' ? 'bad' : ''}`}>{state === 'saving' ? 'Saving…' : state === 'bad' ? (/check constraint/i.test(why) ? 'Not saved: the lessons table does not accept vocabulary yet.' : 'Not saved yet. Trying again…') : countOf(map) ? 'Saved' : ''}</span>{foot}</div>
  </>);
};

/** The Lessons page: the four exams on the left, one of them open. */
export const LessonsPage: React.FC<{
  filters: React.ReactNode; term: string; level: string; teacherEmail: string; db: () => Promise<any>;
  rows: any[] | null; test: string; onTest: (t: string) => void; onRows: (test: string, m: LessonMap) => void; onGrade: (t: string) => void; onRetry: () => void;
}> = ({ filters, term, level, teacherEmail, db, rows, test, onTest, onRows, onGrade, onRetry }) => {
  const mapOf = (t: string): LessonMap => Object.fromEntries((rows || []).filter(r => r.course_level === level && r.assessment_name === t).map(r => [r.skill, clean(r.lessons)]));
  return (<>
    <style>{LESSONS_CSS}</style>
    <div className="gh-out gh-left">{filters}</div>
    {!rows ? <div className="gf-card fit"><div className="gf-body"><h1>The lessons did not load</h1><p className="gf-grey" style={{ margin: '10px 0 18px' }}>Nothing is lost. Check your connection, then try again.</p><button type="button" className="gf-btn main" onClick={onRetry}>Try again</button></div></div> : (
      <div className="gf-card gl-page">
        <nav aria-label="Exams" className="gl-exams">{TESTS.map(t => { const m = mapOf(t), n = countOf(m); return (
          <button key={t} type="button" aria-pressed={t === test} onClick={() => onTest(t)}><span><b>{t}</b><small>{say(n)}</small></span>{SKILLS.every(s => clean(m[s.key]).length) && <Tick size={16} color="#0E9F6E" />}</button>); })}</nav>
        <section aria-label="Lessons" className="gl-main">
          <LessonBoard key={`${term}|${level}|${test}`} term={term} level={level} test={test} teacherEmail={teacherEmail} db={db} map={mapOf(test)} onMap={m => onRows(test, m)} title={<h1>{test}</h1>}
            foot={<button type="button" className="gf-btn main" onClick={() => onGrade(test)}>Grade this exam</button>} />
        </section>
      </div>)}
  </>);
};

/** The same lessons, opened over the grading steps. */
export const LessonsDialog: React.FC<Omit<BoardProps, 'title' | 'foot'> & { onClose: () => void }> = ({ onClose, ...p }) => (
  <Over label="Lessons" className="gl-dlg" onClose={onClose}><style>{LESSONS_CSS}</style>
    <LessonBoard {...p} title={<h2>{p.test} lessons</h2>} foot={<button type="button" className="gf-btn main" onClick={onClose}>Done</button>} /></Over>
);

const LESSONS_CSS = `
.gl-page { display: grid; grid-template-columns: 250px minmax(0,1fr); }
.gl-exams { padding: 16px 12px; border-right: 1px solid #E8EBF2; background: #FBFBFD; }
.gl-exams button { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 60px; margin-bottom: 4px; padding: 0 14px; border: 1px solid transparent; border-radius: 12px; background: none; color: #14182F; text-align: left; }
.gl-exams button:hover { background: #F1F2F8; } .gl-exams button[aria-pressed=true] { border-color: #4338CA; background: #fff; }
.gl-exams b { display: block; font-size: 16px; font-weight: 600; } .gl-exams small { display: block; margin-top: 2px; font-size: 14px; color: #565D78; }
.gl-main { display: flex; flex-direction: column; min-width: 0; }
.gl-top { display: flex; align-items: center; gap: 14px; padding: 20px 28px 16px; } .gl-top > div { flex: 1; } .gl-top p { margin: 4px 0 0; } .gf .gl-top h1, .gf .gl-top h2 { font-size: 26px; }
.gl-none { display: block; padding: 12px 14px; color: #565D78; }
.gl-grid { flex: 1; display: grid; grid-template-columns: 1fr 1fr; gap: 16px; align-content: start; padding: 0 28px 24px; }
.gl-skill { min-width: 0; padding: 16px 18px; border: 1px solid #E1E4ED; border-radius: 14px; }
.gl-name { display: flex; align-items: center; gap: 11px; margin-bottom: 8px; } .gf .gl-name h2 { flex: 1; font-size: 18px; } .gl-name i { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 10px; background: #ECEBFB; color: #4338CA; font-style: normal; font-size: 15px; font-weight: 700; }
.gl-row { display: flex; align-items: center; gap: 6px; padding-right: 4px; border-radius: 8px; } .gl-row:hover { background: #F6F7FB; }
.gl-row input { flex: 1; min-width: 0; height: 38px; padding: 0 10px; border: 1px solid transparent; border-radius: 8px; background: none; color: #14182F; font-size: 16px; font-weight: 500; text-overflow: ellipsis; } .gl-row input:focus { background: #fff; } .gl-row .gs-x { width: 32px; height: 32px; }
.gl-add { width: 100%; height: 42px; margin-top: 8px; padding: 0 13px; border: 1px solid #CDD2E0; border-radius: 10px; background: #fff; color: #14182F; font-size: 15px; font-weight: 500; }
.gl-ideas { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 10px; } .gl-ideas button { display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 3px 11px; border: 0; border-radius: 8px; background: #F1F2F8; color: #3B4261; font-size: 14px; font-weight: 500; text-align: left; } .gl-ideas button:hover { background: #E6E5FA; } .gl-ideas b { color: #4338CA; font-weight: 700; } .gl-ideas .all { background: none; color: #4338CA; }
.gf-dlg.gl-dlg { display: flex; flex-direction: column; width: min(980px,100%); max-height: 92vh; padding: 0; overflow: hidden; } .gl-dlg .gl-grid { overflow-y: auto; padding-top: 2px; }
@media (max-width: 1100px) { .gl-page { grid-template-columns: 190px minmax(0,1fr); } .gl-top, .gl-grid { padding-left: 18px; padding-right: 18px; } }
`;
