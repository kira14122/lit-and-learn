// GapView.tsx
// Gap-fill: click words in a text to take them out, print it, or do it with the class on the TV. No AI.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActIcon, Preview, QUIET, Frame, SHELL_CSS, useKept } from './activityShell';
import type { Kept, ViewProps } from './activityShell';
import { addGap, bankWord, capital, dropGap, emptyGap, MAX_TEXT, newText, paragraphs, readGap, rebank, rightWord, said, unwrap } from './activityText';
import type { GapDoc, Help } from './activityText';
import { drawGap, GAP_SHEETS, pagesText, printPages } from './activityPaper';
import type { GapSheet } from './activityPaper';

const CSS = `${SHELL_CSS}
.bd .gf-text { font-size: 19px; line-height: 1.8; user-select: none; -webkit-user-select: none; touch-action: pan-y; overflow-wrap: anywhere; } .bd .gf-text p + p { margin-top: 12px; } .bd .gf-text .w { padding: 3px 1px; border-radius: 5px; cursor: pointer; } .bd .gf-text .w:hover { background: #ECEEF5; } .bd .gf-text .w.on { background: #C9C5F5; } .bd .gf-text .g { padding: 3px 7px; border-radius: 7px; background: #4338CA; color: #fff; cursor: pointer; -webkit-box-decoration-break: clone; box-decoration-break: clone; } .bd .gf-text .g:hover { background: #372EB0; }
.bd .gf-caps { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; margin-top: 10px; color: #565D78; font-size: 14px; } .bd .gf-caps button { padding: 4px 11px; border: 1px solid #CDD2E0; border-radius: 8px; background: #fff; color: #14182F; font-size: 15px; font-weight: 600; } .bd .gf-caps button:hover { border-color: #4338CA; }
.bd .gf-h { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 8px 16px; margin-top: 14px; } .bd .gf-h label { display: grid; grid-template-columns: 24px minmax(0,1fr) 112px; align-items: center; gap: 6px; color: #14182F; font-size: 16px; } .bd .gf-h label span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .bd .gf-h label b { color: #565D78; font-weight: 600; } .bd .ac-sec .gf-h .ac-f { height: 38px; margin: 0; padding: 0 10px; }
.bd .gf-play { flex: 1; min-height: 0; display: flex; flex-direction: column; background: #fff; } .bd .gf-acts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 12px 24px; border-bottom: 1px solid #E1E4ED; } .bd .gf-bank { display: flex; flex-wrap: wrap; justify-content: center; gap: 9px; padding: 13px 20px; border-bottom: 1px solid #E1E4ED; background: #F6F7FB; } .bd .gf-bank button { padding: 6px 15px; border: 1px solid #CDD2E0; border-radius: 10px; background: #fff; font-size: clamp(18px, 1.35vw, 27px); font-weight: 600; } .bd .gf-bank button:hover { border-color: #4338CA; } .bd .gf-bank button.used { opacity: .34; text-decoration: line-through; }
.bd .gf-scroll { flex: 1; min-height: 0; overflow: auto; padding: 24px clamp(20px, 5vw, 90px) 60px; } .bd .gf-big { max-width: 1500px; margin: 0 auto; font-size: calc(clamp(20px, 2vw, 40px) * var(--z, 1)); line-height: 1.85; overflow-wrap: break-word; } .bd .gf-big p + p { margin-top: .55em; }
.bd .gf-big button { min-width: 5em; padding: 0 .4em; border: 0; border-bottom: 3px solid #4338CA; border-radius: 6px 6px 0 0; background: #F0EFFC; color: #1D4ED8; font-weight: 700; line-height: 1.35; } .bd .gf-big button.on { background: #FFE45C; } .bd .gf-big button.bad { border-bottom-color: #D92D20; background: #FFDAD6; color: #B42318; text-decoration: line-through; } .bd .gf-big button.ok { border-bottom-color: #00843A; background: #C4F5D3; color: #00521F; } .bd .gf-big button.on.ok, .bd .gf-big button.on.bad { box-shadow: 0 0 0 2px #4338CA; } .bd .gf-big small { display: inline-block; margin-right: .35em; color: #14182F; font-size: .58em; } .bd .gf-big .h { color: #565D78; white-space: nowrap; }
`;
const HELP: [Help, string][] = [['bank', 'Word bank'], ['hint', 'Word in brackets'], ['none', 'No help']];
const KIND = { kind: 'gapfill', one: 'gap-fill', first: 'Gap-fill', start: emptyGap, read: readGap, empty: (d: GapDoc) => !d.gaps.length, filled: (d: GapDoc) => Object.keys(d.ent).length > 0 };

export const GapView: React.FC<ViewProps> = props => {
  const s = useKept<GapDoc>(props, KIND), d = s.work?.doc, [sheet, setSheet] = useState<GapSheet>('a'), [zoom, setZoom] = useState(1), title = s.title;
  const print = (v: string) => void printPages(b => { drawGap(b, s.cur.current!.doc, title, v as GapSheet); }, `${title}${v === 'b' ? ', Version B' : v === 'key' ? ', answer key' : ''}`).catch(e => { console.error('Print:', e); props.say('The print window did not open. Try again'); });
  const play = d && (s.filled ? <div className="bd-none" style={{ background: '#fff' }}><h2>This gap-fill already has some answers in it</h2><div><button type="button" className="bd-btn main" onClick={() => s.setFilled(false)}>Continue</button><button type="button" className="bd-btn" onClick={() => { s.doc(x => ({ ...x, ent: {} })); s.setFilled(false); }}>Start again</button></div></div> : <Play s={s} d={d} zoom={zoom} />);
  return <><style>{CSS}</style><Frame s={s} many="Gap-fills" sheets={GAP_SHEETS} now={sheet} onPrint={print} onLeave={props.onLeave} onSignOut={props.onSignOut} play={play}
    tools={<><button type="button" className="bd-tb" title="Smaller text" aria-label="Smaller text" onClick={() => setZoom(z => Math.max(.6, z - .1))}><ActIcon name="small" /></button><button type="button" className="bd-tb" title="Bigger text" aria-label="Bigger text" onClick={() => setZoom(z => Math.min(2, z + .1))}><ActIcon name="big" /></button></>}>
    {d && <><Words s={s} d={d} /><section className="ac-card" aria-label="Printed pages"><div className="ac-tabs"><div className="bd-views" role="group" aria-label="Page">{GAP_SHEETS.map(([v, l]) => <button key={v} type="button" aria-pressed={v === sheet} onClick={() => setSheet(v)}>{l}</button>)}</div>{(d.help === 'bank' || sheet === 'b') && sheet !== 'key' && <button type="button" className="bd-btn" disabled={d.bank.length < 2} onClick={() => s.doc(x => rebank(x, true))}>Shuffle the bank</button>}</div>
      <Preview draw={b => drawGap(b, d, title, sheet)} deps={[d.text, d.gaps, d.help, d.bank, title, sheet]} text={n => !d.text.trim() ? 'Your worksheet appears here.' : pagesText(n)} /></section></>}
  </Frame></>;
};

// ── The text and its gaps ───────────────────────────────────────────────────
const Words: React.FC<{ s: Kept<GapDoc>; d: GapDoc }> = ({ s, d }) => {
  const [typing, setTyping] = useState(!d.text.trim()), [drag, setDrag] = useState<[number, number] | null>(null), box = useRef<HTMLDivElement>(null), from = useRef<number | null>(null), parts = useMemo(() => paragraphs(d.text), [d.text]);
  const area = useRef<HTMLTextAreaElement>(null), none = !d.text.trim(), write = typing || none;
  useEffect(() => { if (none) setTyping(true); }, [none]);   // an empty text is there to be written
  // These words start a sentence. Most of them get a small letter in the bank, but a name does not.
  const caps = useMemo(() => d.gaps.flatMap((g, i) => capital(d, g) === null ? [] : [i]), [d.gaps, d.text]);
  // Words are known by the place of their first letter.
  const over = (e: { clientX: number; clientY: number }): number | null => { const w = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest?.<HTMLElement>('.gf-text .w'); return w && box.current?.contains(w) ? Number(w.dataset.a) : null; };
  const cur = useRef({ d, parts, say: s.say, doc: s.doc }); cur.current = { d, parts, say: s.say, doc: s.doc };
  useEffect(() => {
    const move = (e: PointerEvent) => { if (from.current === null) return; const to = over(e); if (to !== null) setDrag([Math.min(from.current, to), Math.max(from.current, to)]); };
    const up = (e: PointerEvent) => {
      if (from.current === null) return; const { parts, say, doc } = cur.current, a0 = from.current, to = e.type === 'pointercancel' ? null : over(e); from.current = null; setDrag(null); if (to === null) return;
      const a = Math.min(a0, to), z = Math.max(a0, to), p = parts.find(q => q.some(t => t.a === a)), last = p?.find(t => t.a === z); if (!p || !last) { say('One gap stays in one paragraph'); return; }
      if (p.filter(t => t.w && t.a >= a && t.a <= z).length > 8) { say('A gap can have up to eight words'); return; }
      doc(x => addGap(x, a, z + last.t.length));
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up); return () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
  }, []);
  const set = (t: string) => { if (t.length > MAX_TEXT) s.say('This text is too long for one worksheet. The end was left out'); s.doc(x => newText(x, t.slice(0, MAX_TEXT)), 'text'); };
  const paste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => { const raw = e.clipboardData.getData('text/plain'); if (!raw) return; e.preventDefault(); const t = e.currentTarget, a = t.selectionStart, b = t.selectionEnd, add = unwrap(raw), v = t.value.slice(0, a) + add + t.value.slice(b); set(v); requestAnimationFrame(() => { const n = Math.min(a + add.length, MAX_TEXT); area.current?.setSelectionRange(n, n); }); };
  return <section className="ac-card" aria-label="Text">
    <div className="ac-sec">{write ? <><label>Text<textarea ref={area} className="ac-f" rows={14} {...QUIET} spellCheck value={d.text} placeholder="Paste or type your text here" onPaste={paste} onChange={e => set(e.target.value)} /></label><button type="button" className="bd-btn main" style={{ marginTop: 12 }} disabled={!d.text.trim()} onClick={() => setTyping(false)}>Choose the gaps</button></>
      : <><div className="ac-bar"><h2>{d.gaps.length ? `${d.gaps.length} ${d.gaps.length === 1 ? 'gap' : 'gaps'}` : 'Click the words to remove'}</h2><div><button type="button" className="bd-btn" disabled={!d.gaps.length} onClick={() => s.doc(x => rebank({ ...x, gaps: [], ent: {} }))}>Clear gaps</button><button type="button" className="bd-btn" onClick={() => setTyping(true)}>Change the text</button></div></div>
        <div className="gf-text" ref={box} onPointerDown={e => { if (e.button) return; const g = (e.target as HTMLElement).closest<HTMLElement>('.g'); if (g) { const i = Number(g.dataset.g); s.doc(x => dropGap(x, i)); return; } from.current = over(e); if (from.current !== null) setDrag([from.current, from.current]); }}>
          {parts.map((p, n) => <p key={n}>{p.map(t => { const i = d.gaps.findIndex(g => t.a >= g.a && t.a < g.b); if (i >= 0) return t.a === d.gaps[i].a ? <span key={t.a} className="g" data-g={i} title="Put it back">{said(d, d.gaps[i])}</span> : null; return t.w ? <span key={t.a} className={`w${drag && t.a >= drag[0] && t.a <= drag[1] ? ' on' : ''}`} data-a={t.a}>{t.t}</span> : t.t; })}</p>)}</div>
        <p className="ac-hint">Click a word to remove it. Drag over several words to make one gap. Click a gap to put it back.</p>
        {caps.length > 0 && <div className="gf-caps"><span>In the bank:</span>{caps.map(i => <button key={i} type="button" title={capital(d, d.gaps[i]) ? 'Make the first letter small' : 'Give it a capital letter'} onClick={() => s.doc(x => rebank({ ...x, gaps: x.gaps.map((g, n) => n === i ? { ...g, c: !capital(x, g) } : g) }))}>{bankWord(d, d.gaps[i])}</button>)}<span>Click a name to give it a capital letter.</span></div>}</>}</div>
    <div className="ac-sec"><span className="ac-lab">Help on the worksheet</span><div className="bd-views ac-seg" role="group" aria-label="Help on the worksheet">{HELP.map(([v, l]) => <button key={v} type="button" aria-pressed={d.help === v} onClick={() => s.doc(x => x.help === v ? x : { ...x, help: v })}>{l}</button>)}</div>
      {d.help === 'bank' && <label style={{ marginTop: 14 }}>Extra words in the bank (optional)<input className="ac-f" maxLength={300} {...QUIET} value={d.extra} placeholder="For a harder worksheet: careful, empty" onChange={e => { const v = e.target.value; s.doc(x => rebank({ ...x, extra: v }), 'extra'); }} /></label>}
      {d.help === 'hint' && (d.gaps.length ? <><div className="gf-h">{d.gaps.map((g, i) => <label key={g.a}><b>{i + 1}</b><span title={said(d, g)}>{said(d, g)}</span><input className="ac-f" aria-label={`Word in brackets for gap ${i + 1}`} maxLength={40} {...QUIET} spellCheck={false} placeholder="nothing" value={g.h} onChange={e => { const h = e.target.value; s.doc(x => ({ ...x, gaps: x.gaps.map((y, n) => n === i ? { ...y, h } : y) }), `h${i}`); }} /></label>)}</div><p className="ac-hint">The word on the right is printed after the gap, for example “______ (go)”. Check each one, and change it if it is not right.</p></> : <p className="ac-hint">For grammar: “She ______ (go) home.” Click the verbs in the text first.</p>)}</div></section>;
};

// ── With the class, on the TV ───────────────────────────────────────────────
const Play: React.FC<{ s: Kept<GapDoc>; d: GapDoc; zoom: number }> = ({ s, d, zoom }) => {
  const parts = useMemo(() => paragraphs(d.text), [d.text]), [sel, setSel] = useState(0), [checked, setChecked] = useState<Set<number>>(new Set()), fresh = useRef(true), body = useRef<HTMLDivElement>(null), n = d.gaps.length, at = Math.min(sel, n - 1);
  const right = (i: number) => rightWord(d.ent[i] || '', said(d, d.gaps[i])), pick = (i: number) => { fresh.current = true; setSel(i); };
  const put = (i: number, v: string, tag = '') => { setChecked(c => { const x = new Set(c); x.delete(i); return x; }); s.doc(x => { const ent = { ...x.ent }; if (v) ent[i] = v; else delete ent[i]; return { ...x, ent }; }, tag); };
  const on = () => { for (let k = 1; k <= n; k++) if (!d.ent[(at + k) % n]) { pick((at + k) % n); return; } };   // to the next empty gap
  const check = () => { const done = d.gaps.map((_, i) => i).filter(i => d.ent[i]), bad = done.filter(i => !right(i)).length; setChecked(new Set(done)); s.say(bad ? `${bad} ${bad === 1 ? 'answer is' : 'answers are'} wrong` : done.length === n ? 'All correct' : done.length ? 'No mistakes so far' : 'The gaps are still empty'); };
  useEffect(() => { body.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }, [at, zoom]);
  const key = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.bd-menu, .bd-back, .bd-tpop')) return; const v = d.ent[at] || '';
    if (/^( |Enter|Tab|Backspace|Arrow(?:Left|Right)|.)$/.test(e.key)) (document.activeElement as HTMLElement | null)?.blur?.();   // the last button you clicked never answers to the keys
    if (e.key.length === 1 && /[\p{L}\p{N}'’.,:$£€% \-]/u.test(e.key)) { e.preventDefault(); if (e.key === ' ' && (!v || fresh.current)) return; if (v.length < 60 || fresh.current) put(at, (fresh.current ? '' : v) + e.key, `t${at}`); fresh.current = false; }
    else if (e.key === 'Backspace') { e.preventDefault(); if (v) put(at, v.slice(0, -1), `t${at}`); fresh.current = false; }
    else if (e.key === 'Enter' || e.key === 'Tab' || e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); pick((at + (e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey) ? n - 1 : 1)) % n); }
  };
  const keyRef = useRef(key); keyRef.current = key;
  useEffect(() => { const k = (e: KeyboardEvent) => keyRef.current(e); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const left = Object.values(d.ent), bank = d.bank.map(b => { const i = left.findIndex(v => rightWord(v, b.w)); if (i >= 0) left.splice(i, 1); return { w: b.w, used: i >= 0 }; }), cap = (i: number, v: string) => /^\p{Lu}/u.test(said(d, d.gaps[i])) && v ? v[0].toUpperCase() + v.slice(1) : v;
  return <div className="gf-play" onMouseDown={e => { if ((e.target as HTMLElement).closest('button')) e.preventDefault(); }}>
    <div className="gf-acts"><button type="button" className="bd-btn main" onClick={() => { put(at, bankWord(d, d.gaps[at])); on(); }}>Show answer</button><button type="button" className="bd-btn" onClick={check}>Check</button><button type="button" className="bd-btn" onClick={() => { setChecked(new Set()); s.doc(x => Object.keys(x.ent).length ? { ...x, ent: {} } : x); pick(0); }}>Clear</button><span className="bd-grey" style={{ marginLeft: 8 }}>{d.help === 'bank' ? 'Click a word in the bank, or type' : 'Type the answer, then press Enter'}</span></div>
    {d.help === 'bank' && <div className="gf-bank">{bank.map((b, i) => <button key={i} type="button" tabIndex={-1} className={b.used ? 'used' : ''} onClick={() => { put(at, b.w); on(); }}>{b.w}</button>)}</div>}
    <div className="gf-scroll" ref={body}><div className="gf-big" style={{ '--z': zoom } as React.CSSProperties}>{parts.map((p, k) => <p key={k}>{p.map(t => {
      const i = d.gaps.findIndex(g => t.a >= g.a && t.a < g.b); if (i < 0) return t.t; if (t.a !== d.gaps[i].a) return null; const v = d.ent[i] || '', h = d.help === 'hint' ? d.gaps[i].h.trim() : '';
      return <React.Fragment key={t.a}><button type="button" tabIndex={-1} aria-label={`Gap ${i + 1}${v ? `, ${v}` : ''}`} className={`${i === at ? 'on' : ''}${checked.has(i) ? right(i) ? ' ok' : ' bad' : ''}`} onClick={() => pick(i)}><small>{i + 1}</small>{cap(i, v) || '\u00a0'}</button>{h && <span className="h">{` (${h})`}</span>}</React.Fragment>; })}</p>)}</div></div></div>;
};
