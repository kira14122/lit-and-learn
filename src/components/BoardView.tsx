// BoardView.tsx
// One open board: the bar at the top, the tools on the left and the pages.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BoardIcon } from './boardUi';
import { Feedback, Timer } from './boardExtras';
import { Engine, HL, INK } from './boardEngine';
import type { Tool, Ui, View } from './boardEngine';
import { makePdf, PdfFile } from './boardPdf';
import { loadBoard, readPdf, Saver } from './boardStore';
import type { Board, Doc, GetToken, Heard, Loaded, PdfRef, SaveState, Words } from './boardStore';

const TOOLS: [Tool, string][] = [['hand', 'Hand'], ['type', 'Type'], ['hl', 'Highlight'], ['ul', 'Underline'], ['pen', 'Pen'], ['erase', 'Eraser'], ['cover', 'Cover'], ['word', 'Look up']];
const SAID: Record<SaveState, string> = { saved: 'Saved', saving: 'Saving…', offline: 'No internet. Kept on this computer', waiting: 'Not sent yet. Kept on this computer', danger: 'Not saved yet. Keep this page open' };
// No suggestions from the browser on the TV.
const QUIET = { writingsuggestions: 'false', 'data-gramm': 'false' } as Record<string, string>;
const START: Ui = { tool: 'type', view: 'pdf', color: INK[0][0], size: 20, gap: false, pen: 3, undo: false, redo: false, zoom: { pdf: 'Fit', blank: 'Fit' }, covers: 0, closed: 0 };
const LEVELS = ['A2', 'B1', 'B2', 'C1'];
// The dictionary's own search. It also finds forms like "went" and "studying".
const cambridge = (w: string) => `https://dictionary.cambridge.org/search/direct/?datasetsearch=english&q=${encodeURIComponent(w.trim().toLowerCase())}`;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const lastLevel = () => { try { const l = localStorage.getItem('ll_board_level'); return l && LEVELS.includes(l) ? l : 'B1'; } catch { return 'B1'; } };

interface Props {
  id: string; fresh: Board | null; getToken: GetToken; say: (t: string) => void;
  onLeave: () => void; onSignOut: () => void; onMoved: (id: string) => void;
  /** Lets the page around it save this board before you leave or sign out. */
  hold: React.RefObject<(() => Promise<boolean>) | null>;
  addPdf: (where: 'library' | 'computer', use: (ref: PdfRef) => void) => void;
}

export const BoardView: React.FC<Props> = ({ id, fresh, getToken, say, onLeave, onSignOut, onMoved, hold, addPdf }) => {
  const host = useRef<HTMLDivElement>(null), engine = useRef<Engine | null>(null), saver = useRef<Saver | null>(null), file = useRef<PdfFile | null>(null), nameRef = useRef('');
  const board = useRef<Board | null>(null), wordsRef = useRef<Words>({ level: 'B1', list: [] });
  const heardRef = useRef<Heard[]>([]), [heard, setHeard] = useState<Heard[]>([]), [fb, setFb] = useState(false), [hearing, setHearing] = useState('');   // hearing: a sentence you did not finish yet
  const [words, setWords] = useState<Words>(wordsRef.current), [side, setSide] = useState(false), [look, setLook] = useState<{ w: string; x: number; y: number } | null>(null), [typed, setTyped] = useState(''), list = useRef<HTMLDivElement>(null);
  const [name, setName] = useState(fresh?.name || ''), [pdf, setPdf] = useState<PdfRef | null>(fresh?.pdf || null), [ui, setUi] = useState<Ui>({ ...START, view: fresh?.doc.view || 'pdf' });
  const [state, setState] = useState<SaveState>('saved'), [menu, setMenu] = useState(false), [busy, setBusy] = useState(''), [phase, setPhase] = useState<'loading' | 'ready' | 'gone' | 'failed'>('loading'), [turn, setTurn] = useState(0);
  const props = useRef({ say, onMoved, getToken }); props.current = { say, onMoved, getToken };
  const token = useCallback<GetToken>(() => props.current.getToken(), []);
  const freshRef = useRef<Loaded | null>(fresh && { board: fresh, waiting: false, fileSent: false, mine: [] });

  const withWords = (d: Doc): Doc => ({ ...d, ...(wordsRef.current.list.length ? { words: wordsRef.current } : {}), ...(heardRef.current.length ? { heard: heardRef.current } : {}) });
  const saveHeard = (r: Heard[]) => { heardRef.current = r; setHeard(r); saver.current?.changed(); };
  const saveWords = (w: Words) => { wordsRef.current = w; setWords(w); saver.current?.changed(); };
  const addWord = (v: string): void => { const w = v.trim().replace(/\s+/g, ' ').slice(0, 80); if (!w || wordsRef.current.list.some(x => same(x, w))) return; saveWords({ ...wordsRef.current, list: [...wordsRef.current.list, w] }); requestAnimationFrame(() => list.current?.scrollTo(0, 1e6)); };

  useEffect(() => {
    let off = false; setPhase('loading');
    (async () => {
      try {
        await null; if (off) return;   // while you develop, React starts everything twice
        const f = freshRef.current, got = f || await loadBoard(token, id);
        if (off) return;
        const b = got.board; let pf: PdfFile | null = null;
        if (b.pdf) { pf = await PdfFile.open(await readPdf(token, b.pdf)); if (off) { pf.close(); return; } }
        board.current = b; file.current = pf; nameRef.current = b.name; setName(b.name); setPdf(b.pdf); wordsRef.current = b.doc.words || { level: lastLevel(), list: [] }; setWords(wordsRef.current); setLook(null); heardRef.current = b.doc.heard || []; setHeard(heardRef.current);
        const s = new Saver(got, token, {
          onState: v => { if (!off) setState(v); },
          onCopy: c => { if (off) return; nameRef.current = c.name; setName(c.name); freshRef.current = null; props.current.onMoved(c.id); props.current.say('This board was also changed on another computer. Your version is now a copy.'); },
          onNewer: () => { if (off) return; props.current.say('Updated with your latest changes'); freshRef.current = null; setTurn(t => t + 1); },
        });
        const e = new Engine(host.current!, b.doc, pf, u => { if (!off) setUi(u); }, () => s.changed(), {
          say: t => props.current.say(t),
          word: (w, at) => { if (!off) setLook({ w, x: Math.max(8, Math.min(innerWidth - 312, at.left)), y: at.bottom + 190 > innerHeight ? Math.max(8, at.top - 188) : at.bottom + 8 }); },
        });
        s.read = () => ({ name: nameRef.current, pdf: board.current!.pdf, doc: withWords(e.getDoc()) });
        saver.current = s; engine.current = e;
        if (!got.waiting) setState('saved');
        if (f && f.board.pdf && !f.waiting) s.changed(true);   // a new board with a PDF is saved at once, a blank one when you write on it
        freshRef.current = null; setPhase('ready');
      } catch (e: any) { if (off) return; console.error('Board:', e); setPhase(e?.message === 'gone' ? 'gone' : 'failed'); }
    })();
    hold.current = async () => { engine.current?.commit(); const s = saver.current; if (!s) return true; if (s.unsent) { setBusy('Saving…'); await Promise.race([s.send().then(() => s.unsent ? s.send() : undefined), new Promise(r => setTimeout(r, 12000))]); setBusy(''); } return !s.unsent; };
    return () => { off = true; const s = saver.current, e = engine.current, p = file.current; engine.current = null; saver.current = null; file.current = null; hold.current = null; e?.commit(); e?.destroy(); void s?.close(); p?.close(); };
    // A copy keeps the same open page, so a new id alone does not load again.
  }, [turn, token, hold]);

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (saver.current?.unsent) void saver.current.send(); }
      if (e.key === 'Escape') { if (document.querySelector('.bd-menu, .bd-word')) e.stopImmediatePropagation(); setMenu(false); setLook(null); }   // the first Esc only closes the small window
    };
    // After a click with the mouse, a button lets go of the keyboard. So Enter shows the next answer and does not press the same button again.
    const letGo = (e: MouseEvent) => { if (e.detail) (e.target as HTMLElement).closest?.<HTMLElement>('.bd button, .bd a')?.blur(); };
    addEventListener('keydown', keys); addEventListener('click', letGo); return () => { removeEventListener('keydown', keys); removeEventListener('click', letGo); };
  }, []);

  // The small word window closes when you click or scroll anywhere else.
  useEffect(() => {
    if (!look) return; const shut = (e: Event) => { if (!(e.target as HTMLElement).closest?.('.bd-word')) setLook(null); };
    addEventListener('pointerdown', shut, true); addEventListener('scroll', shut, true); addEventListener('resize', shut);
    return () => { removeEventListener('pointerdown', shut, true); removeEventListener('scroll', shut, true); removeEventListener('resize', shut); };
  }, [look !== null]);

  const rename = (v: string) => { setName(v); nameRef.current = v; saver.current?.changed(); };
  const usePdf = (ref: PdfRef) => {
    const s = saver.current, e = engine.current; if (!s || !e) return;
    e.commit(); const was = e.getDoc(), doc = { ...withWords(was), view: (was.view === 'both' ? 'both' : 'pdf') as View };
    // The board opens again with its PDF. Your blank pages stay.
    setPhase('loading'); s.read = () => ({ name: nameRef.current, pdf: ref, doc }); s.changed(true);
    void s.handOver().then(got => { freshRef.current = got; setTurn(t => t + 1); });
  };
  const savePdf = async () => {
    setMenu(false); const e = engine.current; if (!e) return; e.commit(); setBusy('Making the PDF…');
    try {
      const b = board.current!, blob = await makePdf(nameRef.current || 'Board', e.getDoc(), b.pdf ? await readPdf(token, b.pdf) : null, file.current);
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${(nameRef.current || 'Board').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Board'} with notes.pdf`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      say('The PDF is in your Downloads folder');
    } catch (err) { console.error('Board, PDF:', err); say('The PDF could not be made. Your board is safe.'); }
    setBusy('');
  };
  const full = () => { if (document.fullscreenElement) void document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => say('Press F11 for full screen')); };
  const E = engine, tool = ui.tool, colors = tool === 'hl' ? HL : INK, ready = phase === 'ready';

  return (<>
    <header className="bd-top">
      <div className="l"><button type="button" className="bd-tb" onClick={onLeave} title="All boards"><BoardIcon name="back" /><span className="lb">Boards</span></button>
        {ready && <input className="bd-name" aria-label="Board name" value={name} maxLength={120} autoComplete="off" spellCheck={false} {...QUIET} onChange={e => rename(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />}
        {ready && <span role="status" title={SAID[state]} className={`bd-saved${state === 'saved' || state === 'saving' ? '' : ' warn'}`}>{SAID[state]}</span>}</div>
      {ready && <div className="bd-views" role="group" aria-label="View">{([['pdf', 'PDF'], ['blank', 'Blank page'], ['both', 'Side by side']] as [View, string][]).map(([v, l]) => <button key={v} type="button" aria-pressed={!fb && ui.view === v} onClick={() => { setFb(false); E.current?.setView(v); }}>{l}</button>)}<button type="button" aria-pressed={fb} onClick={() => { E.current?.commit(); setLook(null); setFb(true); }}>Feedback</button></div>}
      <div className="r">{ready && <button type="button" className="bd-tb" title="Today's word list" aria-label="Word list" aria-expanded={side} onClick={() => setSide(s => !s)}><BoardIcon name="list" /><span className="lb">Word list</span>{words.list.length > 0 && <span className="bd-count">{words.list.length}</span>}</button>}<Timer /><button type="button" className="bd-tb" onClick={full} title="Full screen (F11)" aria-label="Full screen"><BoardIcon name="full" /></button><button type="button" className="bd-tb" onClick={() => setMenu(m => !m)} aria-expanded={menu} title="More" aria-label="More"><BoardIcon name="menu" /></button></div>
    </header>
    {menu && <><div style={{ position: 'absolute', inset: 0, zIndex: 29 }} onClick={() => setMenu(false)} /><div className="bd-menu" onClick={() => setMenu(false)}>
      {ready && <button type="button" onClick={savePdf}><BoardIcon name="save" />Save as PDF</button>}<button type="button" onClick={onLeave}><BoardIcon name="pdf" />Open another board</button><hr /><button type="button" onClick={onSignOut}><BoardIcon name="out" />Sign out</button></div></>}
    <div className="bd-work">
      {/* The tools never take the cursor out of the text you are typing. */}
      <nav className="bd-rail" aria-label="Tools" hidden={!ready || fb} onMouseDown={e => e.preventDefault()}>
        {TOOLS.map(([k, l]) => <button key={k} type="button" className="bd-tool" aria-pressed={tool === k} onClick={() => E.current?.setTool(k)}><BoardIcon name={k} />{l}</button>)}
        <hr /><div className="bd-undo"><button type="button" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!ui.undo} onClick={() => E.current?.step(true)}><BoardIcon name="undo" /></button><button type="button" title="Redo (Ctrl+Y)" aria-label="Redo" disabled={!ui.redo} onClick={() => E.current?.step(false)}><BoardIcon name="redo" /></button></div>
        {tool === 'cover' && <><hr /><div className="bd-acts"><button type="button" onClick={() => E.current?.coverAll()}>Cover answers</button><button type="button" className="main" disabled={!ui.closed} title="Show next (Enter)" onClick={() => E.current?.showNext()}>Show next</button><button type="button" disabled={!ui.closed} onClick={() => E.current?.showAll()}>Show all</button></div></>}
        {tool !== 'hand' && tool !== 'erase' && tool !== 'cover' && tool !== 'word' && <><hr /><div className="bd-cols">{colors.map(([v, l]) => <button key={v} type="button" title={l} aria-label={l} aria-pressed={ui.color === v} style={{ background: v }} onClick={() => E.current?.setColor(v)} />)}</div></>}
        {tool === 'type' && !ui.gap && <div className="bd-size"><button type="button" aria-label="Smaller text" style={{ fontSize: 14 }} onClick={() => E.current?.bigger(-1)}>A−</button><button type="button" aria-label="Bigger text" style={{ fontSize: 20 }} onClick={() => E.current?.bigger(1)}>A+</button><span>Size {ui.size}</span></div>}
        {tool === 'pen' && <div className="bd-size">{([[3, 'Thin'], [7, 'Thick']] as [number, string][]).map(([w, l]) => <button key={w} type="button" style={{ fontSize: 13 }} aria-pressed={ui.pen === w} onClick={() => E.current?.setPen(w)}>{l}</button>)}</div>}
      </nav>
      {ready && fb && <Feedback rows={heard} onRows={saveHeard} typed={hearing} setTyped={setHearing} />}
      <div className="bd-stage" hidden={ready && fb}>
        <div ref={host} className="bd-host" data-tool="type" hidden={!ready || (ui.view !== 'blank' && !pdf)} />
        {ready && ui.view !== 'blank' && !pdf && <div className="bd-none"><h2>No PDF on this board yet</h2><div><button type="button" className="bd-btn main" onClick={() => addPdf('library', usePdf)}>From My Library</button><button type="button" className="bd-btn" onClick={() => addPdf('computer', usePdf)}>From this computer</button></div></div>}
        {phase === 'loading' && <div className="bd-none bd-grey">Opening the board…</div>}
        {phase === 'gone' && <div className="bd-none"><h2>This board is empty or was deleted</h2><div><button type="button" className="bd-btn main" onClick={onLeave}>All boards</button></div></div>}
        {phase === 'failed' && <div className="bd-none"><h2>The board did not open</h2><p className="bd-grey" style={{ marginTop: 8 }}>Nothing is lost. Check the internet and try again.</p><div><button type="button" className="bd-btn main" onClick={() => setTurn(t => t + 1)}>Try again</button><button type="button" className="bd-btn" onClick={onLeave}>All boards</button></div></div>}
        {ready && (ui.view === 'blank' || pdf) && (['pdf', 'blank'] as const).filter(v => ui.view === 'both' || ui.view === v).map(v => <div key={v} className="bd-zoom" style={ui.view === 'both' && v === 'pdf' ? { right: 'calc(50% + 24px)' } : undefined} onMouseDown={e => e.preventDefault()}><button type="button" aria-label="Zoom out" onClick={() => E.current?.zoom(1 / 1.15, v)}>−</button><button type="button" className="z" title="Fit to the screen" onClick={() => E.current?.zoom(0, v)}>{ui.zoom[v]}</button><button type="button" aria-label="Zoom in" onClick={() => E.current?.zoom(1.15, v)}>+</button></div>)}
      </div>
      {ready && side && <aside className="bd-side" aria-label="Word list">
        <header><h2>Today’s words</h2><button type="button" className="bd-sq" aria-label="Close word list" onClick={() => setSide(false)}><BoardIcon name="close" /></button></header>
        <label>Level<select value={words.level} onChange={e => { try { localStorage.setItem('ll_board_level', e.target.value); } catch { /* it is only a convenience */ } saveWords({ ...wordsRef.current, level: e.target.value }); e.target.blur(); }}>{LEVELS.map(l => <option key={l}>{l}</option>)}</select></label>
        <div className="ws" ref={list}>{!words.list.length ? <p>No words yet. Use Look up and click a word, or type one below.</p> : words.list.map(w => <div key={w.toLowerCase()}><span>{w}</span><a href={cambridge(w)} target="_blank" rel="noopener noreferrer">Cambridge</a><button type="button" className="bd-sq" aria-label={`Remove ${w}`} onClick={() => saveWords({ ...wordsRef.current, list: wordsRef.current.list.filter(x => x !== w) })}><BoardIcon name="close" size={18} /></button></div>)}</div>
        <form onSubmit={e => { e.preventDefault(); addWord(typed); setTyped(''); }}><input className="bd-in" aria-label="New word" placeholder="Add a word" autoComplete="off" spellCheck={false} maxLength={80} {...QUIET} value={typed} onChange={e => setTyped(e.target.value)} /><button type="submit" className="bd-btn">Add</button></form></aside>}
    </div>
    {ready && look && <form className="bd-word" style={{ left: look.x, top: look.y }} onSubmit={e => { e.preventDefault(); addWord(look.w); }}>
      <input className="bd-in" aria-label="Word" autoComplete="off" spellCheck={false} maxLength={80} {...QUIET} value={look.w} onChange={e => setLook({ ...look, w: e.target.value })} />
      <a className="bd-btn main" href={cambridge(look.w)} target="_blank" rel="noopener noreferrer" onClick={() => setTimeout(() => setLook(null), 100)}>Open in Cambridge Dictionary</a>
      <button type="submit" className="bd-btn" disabled={!look.w.trim() || words.list.some(w => same(w, look.w))}>{words.list.some(w => same(w, look.w)) ? 'On your word list' : 'Add to word list'}</button></form>}
    {busy && <div className="bd-toast" role="status">{busy}</div>}
  </>);
};
