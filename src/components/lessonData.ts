// lessonData.ts
// The ready-made grammar lessons, and what a lesson is made of.
// You can change every lesson on the site itself with the Edit button. This file stays as the original.
//
// Colors inside a sentence: {s|pink} {c|blue} {t|orange} {b|purple} {k|bold} {x|crossed out} {a|answer in a gap}

/** One thing on a timeline. The line goes from 0 to 1000, and "Now" is at 640. */
export interface Shape {
  k: 'long' | 'dots' | 'many' | 'short' | 'point' | 'span' | 'start' | 'arrow';
  a: number; b?: number; t?: string;
  /** Where the words are, if you moved them. */ lx?: number;
  /** Words above the line. */ up?: boolean;
  /** A second action, drawn above the line. */ row?: boolean;
}
export type QA = [string, string];
export interface LineEx { b: string; s: string; shapes: Shape[]; q?: QA[] }
export type Use =
  | { n: string; kind: 'line'; ex: LineEx[]; q: QA[] }
  | { n: string; kind: 'compare'; cards: { s: string; a: string; b: string }[]; foot: string[] }
  | { n: string; kind: 'sentences'; ex: { s: string; n: string }[] };
export interface LessonDoc {
  kind: 'lesson'; v: 1; base?: string; unit: string;
  ctx: { intro: string; pics: { p: string; cap: string }[]; task: string };
  uses: Use[];
  quiz: { ask: string; items: { w: string; a: { k: string; s: string }[] }[] };
  form: { cols: string[]; rows: { h: string; c: string[] }[]; notes: string[] };
  pron: { text: string; marks: { w: string; on?: boolean; weak?: string }[]; us: string; uk: string; back: string[]; ends: { p: string; w: string }[] };
  prac: { items: string[]; ask: string };
}
export interface Lesson { key: string; name: string; doc: LessonDoc }

const long = (a: number, b: number, t: string, o: Partial<Shape> = {}): Shape => ({ k: 'long', a, b, t, ...o });
const many = (a: number, b: number, t: string): Shape => ({ k: 'many', a, b, t });
const short = (a: number, t: string, o: Partial<Shape> = {}): Shape => ({ k: 'short', a, t, ...o });
const dots = (a: number, b: number): Shape => ({ k: 'dots', a, b });
const point = (a: number, t: string): Shape => ({ k: 'point', a, t });
const span = (a: number, b: number, t: string): Shape => ({ k: 'span', a, b, t });

/** What a new, empty lesson starts with. */
export const newLesson = (unit: string): LessonDoc => ({
  kind: 'lesson', v: 1, unit,
  ctx: { intro: 'Write one sentence to start the story.', pics: [{ p: 'wood', cap: 'Before' }, { p: 'frame', cap: 'Now' }], task: 'Tell your partner the story.' },
  uses: [{ n: 'Meaning', kind: 'line', ex: [{ b: 'for two years', s: 'He’s been {c|building} a boat {t|for two years}.', shapes: [long(280, 640, '’s been building'), dots(660, 730), span(280, 640, 'for two years')] }], q: [['Did he start in the past?', 'Yes'], ['Is the boat finished?', 'No']] }],
  quiz: { ask: 'Which form can you use?', items: [] },
  form: { cols: ['Form'], rows: [{ h: '+', c: ['He {b|has been} build{c|ing}'] }], notes: [] },
  pron: { text: '', marks: [], us: '', uk: '', back: [], ends: [] },
  prac: { items: ['He {a|has been building} (build) a boat for two years.'], ask: '' },
});

/** Reads a saved lesson safely, also one from an older version of this site. */
export const readLesson = (d: any): LessonDoc => {
  const text = (v: any): string => typeof v === 'string' ? v : '', list = (v: any): any[] => Array.isArray(v) ? v.filter(x => x !== null && x !== undefined) : [];
  const qa = (v: any): QA[] => list(v).map(q => [text(q?.[0]), text(q?.[1])]);
  const shapes = (v: any): Shape[] => list(v).filter(s => typeof s.k === 'string' && Number.isFinite(s.a));
  const cols = list(d?.form?.cols).map(text);
  return {
    kind: 'lesson', v: 1, ...(d?.base ? { base: text(d.base) } : {}), unit: text(d?.unit),
    ctx: { intro: text(d?.ctx?.intro), pics: list(d?.ctx?.pics).map(p => ({ p: text(p.p), cap: text(p.cap) })), task: text(d?.ctx?.task) },
    uses: list(d?.uses).map((u): Use => u.kind === 'compare' ? { n: text(u.n), kind: 'compare', cards: [0, 1].map(i => ({ s: text(u.cards?.[i]?.s), a: text(u.cards?.[i]?.a), b: text(u.cards?.[i]?.b) })), foot: list(u.foot).map(text) }
      : u.kind === 'sentences' ? { n: text(u.n), kind: 'sentences', ex: list(u.ex).map(e => ({ s: text(e.s), n: text(e.n) })) }
      : { n: text(u.n), kind: 'line', ex: list(u.ex).map(e => ({ b: text(e.b), s: text(e.s), shapes: shapes(e.shapes), ...(Array.isArray(e.q) ? { q: qa(e.q) } : {}) })), q: qa(u.q) }),
    quiz: { ask: text(d?.quiz?.ask), items: list(d?.quiz?.items).map(q => ({ w: text(q.w), a: list(q.a).map(a => ({ k: text(a.k), s: text(a.s) })) })) },
    form: { cols: cols.length ? cols : [''], rows: list(d?.form?.rows).map(r => ({ h: text(r.h), c: list(r.c).map(text) })), notes: list(d?.form?.notes).map(text) },
    pron: { text: text(d?.pron?.text), marks: list(d?.pron?.marks).map(m => ({ w: text(m.w), ...(m.on ? { on: true } : {}), ...(typeof m.weak === 'string' ? { weak: m.weak } : {}) })), us: text(d?.pron?.us), uk: text(d?.pron?.uk), back: list(d?.pron?.back).map(text), ends: list(d?.pron?.ends).map(e => ({ p: text(e.p), w: text(e.w) })) },
    prac: { items: list(d?.prac?.items).map(text), ask: text(d?.prac?.ask) },
  };
};
/** A copy to change. The pictures are shared, so many steps of Undo stay small. */
export const copyOf = <T,>(x: T): T => Array.isArray(x) ? x.map(copyOf) as T : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, copyOf(v)])) as T : x;

const PAINT: QA[] = [['Did he start before that moment?', 'Yes'], ['Did he finish before that moment?', 'No'], ['Do we know exactly when he started?', 'No']];
const wasPainting = [long(220, 430, 'was painting'), dots(446, 520)];

export const LESSONS: Lesson[] = [
  { key: 'present-simple-continuous', name: 'Present simple or continuous', doc: {
    kind: 'lesson', v: 1, base: 'present-simple-continuous', unit: '1',
    ctx: { intro: 'This is my neighbor Sam.', pics: [{ p: 'bus', cap: 'Every day' }, { p: 'frame', cap: 'This year' }, { p: 'paint', cap: 'Right now' }], task: 'Tell your partner about Sam.' },
    uses: [
      { n: 'Simple', kind: 'line', q: [['Does it happen once or many times?', 'Many times'], ['Is it happening at this moment?', 'We don’t know'], ['Do we think it will continue?', 'Yes']], ex: [
        { b: 'every day', s: 'He {s|drives} a bus {t|every day}.', shapes: [many(140, 860, 'drives'), span(125, 875, 'every day')] },
        { b: 'usually', s: 'He {t|usually} {s|starts} work at six.', shapes: [many(140, 860, 'starts'), span(125, 875, 'usually')] },
        { b: 'often', s: 'He {t|often} {s|works} late.', shapes: [many(140, 860, 'works'), span(125, 875, 'often')] },
        { b: 'nowadays', s: '{t|Nowadays}, he {s|drives} an electric bus.', shapes: [many(440, 860, 'drives'), span(425, 875, 'nowadays')] }] },
      { n: 'Continuous', kind: 'line', q: [['Did he start before now?', 'Yes'], ['Is the boat finished?', 'No'], ['Is this for always, or for a limited time?', 'For a limited time']], ex: [
        { b: 'right now', s: 'He’s {c|building} a boat {t|right now}.', shapes: [long(500, 780, '’s building'), point(640, 'right now')] },
        { b: 'at the moment', s: 'He’s {c|building} a boat {t|at the moment}.', shapes: [long(500, 780, '’s building'), point(640, 'at the moment')] },
        { b: 'this year', s: 'He’s {c|building} a boat {t|this year}.', shapes: [long(500, 780, '’s building'), span(430, 850, 'this year')] },
        { b: 'currently', s: 'He’s {t|currently} {c|building} a boat.', shapes: [long(500, 780, '’s building'), span(500, 780, 'currently')] }] },
      { n: 'Compare', kind: 'compare', cards: [{ s: 'He {s|drives} a bus.', a: 'This is his {k|job}.', b: 'Can you see him on the bus? Maybe not.' }, { s: 'He’s {c|driving} a bus.', a: 'He’s on the bus {k|now}.', b: 'Is it his job? We don’t know.' }], foot: ['The boat {s|belongs} to him.   {x|The boat is belonging to him.}', 'also: know, own, prefer, seem, need'] },
      { n: 'Extra', kind: 'sentences', ex: [{ s: 'He’s {t|always} {c|making} noise!', n: 'It happens a lot, and it annoys me.' }, { s: '{t|More and more} people are {c|building} things at home.', n: 'It is changing.' }] }],
    quiz: { ask: 'Simple or continuous?', items: [
      { w: 'nowadays', a: [{ k: 'Simple', s: 'Nowadays, he drives an electric bus.' }, { k: 'Continuous', s: 'Nowadays, more people are building things at home.' }] },
      { w: 'at the moment', a: [{ k: 'Continuous', s: 'He’s painting the boat at the moment.' }] },
      { w: 'every weekend', a: [{ k: 'Simple', s: 'He works on the boat every weekend.' }] },
      { w: 'this month', a: [{ k: 'Continuous', s: 'He’s working nights this month.' }] },
      { w: 'usually', a: [{ k: 'Simple', s: 'He usually starts work at six.' }] },
      { w: 'currently', a: [{ k: 'Continuous', s: 'He’s currently building a boat.' }, { k: 'Simple', s: 'He currently owns one car.' }] },
      { w: 'generally', a: [{ k: 'Simple', s: 'He generally gets home at four.' }] },
      { w: 'these days', a: [{ k: 'Continuous', s: 'He’s getting up early these days.' }, { k: 'Simple', s: 'He gets up early these days.' }] }] },
    form: { cols: ['Simple', 'Continuous'], rows: [
      { h: '+', c: ['He {s|drives}', 'He {b|is} driv{c|ing}'] }, { h: '–', c: ['He {b|doesn’t} drive', 'He {b|isn’t} driv{c|ing}'] }, { h: '?', c: ['{b|Does} he drive?', '{b|Is} he driv{c|ing}?'] }],
      notes: ['I, you, we, they {s|drive}    he, she, it {s|drives}', 'drive → driv{c|ing}    run → ru{k|nn}{c|ing}    lie → l{k|y}{c|ing}'] },
    pron: { text: 'He’s build|ing a boat at the mo|ment.', marks: [{ w: 'He’s' }, { w: 'build', on: true }, { w: 'ing' }, { w: 'a', weak: '/ə/' }, { w: 'boat', on: true }, { w: 'at', weak: '/ət/' }, { w: 'the', weak: '/ðə/' }, { w: 'mo', on: true }, { w: 'ment.' }],
      us: '/hiz ˈbɪldɪŋ ə ˈboʊt ət ðə ˈmoʊmənt/', uk: '/hiz ˈbɪldɪŋ ə ˈbəʊt ət ðə ˈməʊmənt/', back: ['at the moment', 'a boat at the moment', 'building a boat at the moment', 'He’s building a boat at the moment'],
      ends: [{ p: '/s/', w: 'work{k|s}, start{k|s}' }, { p: '/z/', w: 'drive{k|s}, build{k|s}' }, { p: '/ɪz/', w: 'finish{k|es}, watch{k|es}' }] },
    prac: { items: ['Sam usually {a|starts} (start) work at six.', 'Be quiet! I {a|’m trying} (try) to sleep.', 'He {a|doesn’t drive} (not drive) on Mondays.', 'He {a|’s painting} (paint) the boat this month.', 'The boat {a|belongs} (belong) to Sam.', 'What {a|are} you {a|reading} (read) these days?'], ask: 'What do you usually do on weekends? What are you working on these days?' } } },

  { key: 'past-simple-continuous', name: 'Past simple or continuous', doc: {
    kind: 'lesson', v: 1, base: 'past-simple-continuous', unit: '1',
    ctx: { intro: 'Last night, Sam was in his yard.', pics: [{ p: 'night', cap: '8:00 p.m.' }, { p: 'rain', cap: '8:15 p.m.' }, { p: 'cover', cap: '8:20 p.m.' }], task: 'Tell your partner the story.' },
    uses: [
      { n: 'Simple', kind: 'line', q: [['Is this about now or the past?', 'The past'], ['Is it finished?', 'Yes'], ['Is it one moment, or an action in progress?', 'One moment']], ex: [
        { b: 'two days ago', s: 'He {s|bought} the paint {t|two days ago}.', shapes: [short(400, 'bought'), point(400, 'two days ago')] },
        { b: 'in 2024', s: 'He {s|started} the boat {t|in 2024}.', shapes: [short(200, 'started'), point(200, 'in 2024')] },
        { b: 'last night', s: 'He {s|covered} the boat {t|last night}.', shapes: [short(540, 'covered'), point(540, 'last night')] },
        { b: 'then', s: 'He {s|ran} to the garage. {t|Then} he {s|covered} the boat.', shapes: [short(400, 'ran'), short(520, 'covered'), { k: 'arrow', a: 415, b: 505, t: 'then' }] }] },
      { n: 'Continuous', kind: 'line', q: PAINT, ex: [
        { b: 'at 8 p.m.', s: 'He was {c|painting} the boat {t|at 8 p.m.}', shapes: [...wasPainting, point(360, 'at 8 p.m.')] },
        { b: 'this time last week', s: '{t|This time last week}, he was {c|painting} the boat.', shapes: [...wasPainting, point(360, 'this time last week')] },
        { b: 'at the time', s: 'I called him, but he was {c|painting} {t|at the time}.', shapes: [...wasPainting, point(360, 'at the time')] }] },
      { n: 'Together', kind: 'line', q: [['Which came first: his work or the rain?', 'His work'], ['Which action is long?', 'The first one'], ['Did the rain come before, after or in the middle?', 'In the middle']], ex: [
        { b: 'when', s: 'He was {c|painting} {t|when} it {s|started} to rain.', shapes: [...wasPainting, short(430, 'it started to rain', { up: true })] },
        { b: 'while', s: '{t|While} he was {c|painting}, it {s|started} to rain.', shapes: [...wasPainting, short(430, 'it started to rain', { up: true })] },
        { b: 'while (two long actions)', s: 'He was {c|painting} {t|while} I was {c|cooking}.', shapes: [long(220, 520, 'he was painting'), long(220, 520, 'I was cooking', { row: true })], q: [['One action or two?', 'Two'], ['Are they long or short?', 'Long'], ['Did they happen at the same time?', 'Yes']] },
        { b: 'as (two short actions)', s: '{t|As} he {s|ran} inside, he {s|dropped} the brush.', shapes: [short(430, 'he ran inside'), short(430, 'he dropped the brush', { row: true })], q: [['One action or two?', 'Two'], ['Are they long or short?', 'Short'], ['Did they happen at the same time?', 'Yes']] }] },
      { n: 'Compare', kind: 'compare', cards: [{ s: 'When it {s|started} to rain, he was {c|painting}.', a: 'What came first?', b: '{k|The painting.} The rain came in the middle.' }, { s: 'When it {s|started} to rain, he {s|ran} inside.', a: 'What came first?', b: '{k|The rain.} After that, he ran.' }], foot: [] },
      { n: 'Extra', kind: 'sentences', ex: [{ s: '{t|While} {c|painting}, he listened to music.', n: 'Same person: While {k|he} was painting, {k|he} listened to music.' }, { s: '{t|When} {c|using} paint, always open a window.', n: 'We often use this for instructions.' }] }],
    quiz: { ask: 'Simple or continuous?', items: [
      { w: 'this time last week', a: [{ k: 'Continuous', s: 'This time last week, he was painting.' }] },
      { w: 'two days ago', a: [{ k: 'Simple', s: 'He bought the paint two days ago.' }] },
      { w: 'when I got home', a: [{ k: 'Continuous', s: 'He was painting when I got home. (He started before.)' }, { k: 'Simple', s: 'He stopped when I got home. (He stopped after.)' }] },
      { w: 'at the time', a: [{ k: 'Continuous', s: 'I didn’t hear the phone. I was cooking at the time.' }] },
      { w: 'in 2024', a: [{ k: 'Simple', s: 'He started the boat in 2024.' }] },
      { w: 'while', a: [{ k: 'Continuous', s: 'The phone rang while he was working.' }] },
      { w: 'at 8 p.m. last night', a: [{ k: 'Continuous', s: 'He was painting at 8 p.m. last night.' }, { k: 'Simple', s: 'The rain stopped at 8 p.m. last night.' }] },
      { w: 'then', a: [{ k: 'Simple', s: 'Then he covered the boat.' }] }] },
    form: { cols: ['Simple', 'Continuous'], rows: [
      { h: '+', c: ['He {s|painted}', 'He {b|was} paint{c|ing}'] }, { h: '–', c: ['He {b|didn’t} paint', 'He {b|wasn’t} paint{c|ing}'] }, { h: '?', c: ['{b|Did} he paint?', '{b|Was} he paint{c|ing}?'] }],
      notes: ['I, he, she, it {b|was}    you, we, they {b|were}', '{t|While} he was painting{s|,} it started to rain.    It started to rain {t|while} he was painting.'] },
    pron: { text: 'He was paint|ing when it start|ed to rain.', marks: [{ w: 'He' }, { w: 'was', weak: '/wəz/' }, { w: 'paint', on: true }, { w: 'ing' }, { w: 'when' }, { w: 'it' }, { w: 'start', on: true }, { w: 'ed' }, { w: 'to', weak: '/tə/' }, { w: 'rain.', on: true }],
      us: '/hi wəz ˈpeɪntɪŋ wen ɪt ˈstɑːrtɪd tə ˈreɪn/', uk: '/hi wəz ˈpeɪntɪŋ wen ɪt ˈstɑːtɪd tə ˈreɪn/', back: ['to rain', 'it started to rain', 'when it started to rain', 'He was painting when it started to rain'],
      ends: [{ p: '/t/', w: 'work{k|ed}, stopp{k|ed}' }, { p: '/d/', w: 'rain{k|ed}, cover{k|ed}' }, { p: '/ɪd/', w: 'paint{k|ed}, start{k|ed}' }] },
    prac: { items: ['He {a|was painting} (paint) when it {a|started} (start) to rain.', 'While he was working, I {a|was cooking} (cook).', 'He {a|bought} (buy) the wood two years ago.', 'When the phone rang, he {a|answered} (answer) it.', 'I saw Sam while I {a|was walking} (walk) home.', 'What {a|were} you {a|doing} (do) at 8 p.m. last night?'], ask: 'What were you doing at this time yesterday?' } } },
];

// ── Pictures ────────────────────────────────────────────────────────────────
const man = (x: number, y: number) => `<g fill="#14182F"><circle cx="${x}" cy="${y}" r="11"/><path d="M${x - 15} ${y + 58}V${y + 30}q0-16 15-16t15 16v28z"/></g>`;
const room = '<path d="M0 0h300v200H0z" fill="#E9E2D3"/><path d="M0 160h300v40H0z" fill="#BFB5A0"/><path d="M22 24h70M22 28v26M44 28v18M66 28v30M86 28v14" stroke="#8B7F68" stroke-width="5" stroke-linecap="round"/><path d="M130 0h10v30h-10z" fill="#8B7F68"/><circle cx="135" cy="38" r="10" fill="#FFD978"/>';
const boat = '<path d="M104 104h186q-14 46-60 46h-66q-46 0-60-46z" fill="#1D4ED8"/><path d="M104 104h186l-4 12H109z" fill="#fff"/><path d="M136 162l12-14M250 162l-12-14" stroke="#6B5B43" stroke-width="7"/>';
const brush = '<path d="M86 122l24-8" stroke="#14182F" stroke-width="7" stroke-linecap="round"/><path d="M108 108l12 8-4 6-12-7z" fill="#1D4ED8"/>';
const yard = '<path d="M0 0h300v200H0z" fill="#33406B"/><path d="M0 158h300v42H0z" fill="#4E6B52"/><path d="M0 60h52v98H0z" fill="#8A6E57"/><path d="M0 60h58L28 34H0z" fill="#5E4A3B"/><path d="M12 80h22v22H12z" fill="#FFD978"/>';
const cloud = '<path d="M176 52q-22 0-22-18 0-16 18-16 6-14 24-14 20 0 24 16 20 0 20 16t-20 16z" fill="#C7CEE0"/>';
const drops = `<path d="${[90, 122, 150, 182, 214, 246, 278, 104, 136, 168, 200, 232, 264].map((x, i) => `M${x} ${62 + (i % 3) * 22}l-7 18`).join('')}" stroke="#A9D3F0" stroke-width="4" stroke-linecap="round"/>`;
const brush2 = `<g transform="translate(4 0)">${brush}</g>`;
export const PICTURES: Record<string, string> = {
  bus: '<path d="M0 0h300v200H0z" fill="#D8ECF7"/><path d="M0 40h40v110H0zM52 66h36v84H52zM238 30h62v120h-62z" fill="#B9CBD8"/><path d="M0 150h300v50H0z" fill="#7C8494"/><path d="M10 176h50M100 176h50M190 176h50" stroke="#fff" stroke-width="5"/><rect x="60" y="62" width="196" height="96" rx="12" fill="#1D4ED8"/><path d="M76 78h38v34H76zM122 78h38v34h-38zM168 78h30v34h-30zM208 78h48v42h-48z" fill="#E8F3FB"/><circle cx="230" cy="96" r="9" fill="#14182F"/><path d="M216 120q0-14 14-14t14 14z" fill="#14182F"/><path d="M60 128h196v8H60z" fill="#fff"/><circle cx="102" cy="158" r="16" fill="#14182F"/><circle cx="214" cy="158" r="16" fill="#14182F"/><circle cx="102" cy="158" r="6" fill="#fff"/><circle cx="214" cy="158" r="6" fill="#fff"/>',
  wood: room + '<g fill="#B9783F"><path d="M110 152h160v9H110zM120 142h150v8H120zM112 132h140v8H112z"/></g>' + man(70, 98),
  frame: room + '<g fill="none" stroke="#B9783F" stroke-width="7" stroke-linecap="round"><path d="M110 112q80 74 170-4M130 128v-24M160 142v-34M192 145v-36M224 138v-32M254 124v-22"/></g><path d="M126 160l14-22M250 160l-14-24" stroke="#6B5B43" stroke-width="6"/>' + man(66, 98),
  paint: room + boat + man(72, 98) + brush,
  night: yard + '<path d="M256 22a20 20 0 1 0 18 30 17 17 0 0 1-18-30z" fill="#FFE9A8"/>' + boat + man(76, 98) + brush2,
  rain: yard + cloud + boat + man(76, 98) + brush2 + drops,
  cover: yard + cloud + '<path d="M94 152q10-66 100-66t104 66z" fill="#E0A43A"/><path d="M194 86v66M140 100l-14 52M250 100l14 52" stroke="#B57F1F" stroke-width="4"/>' + drops + man(24, 100),
  sail: '<path d="M0 0h300v200H0z" fill="#BFE3F5"/><circle cx="244" cy="40" r="20" fill="#FFD978"/><path d="M150 26v92" stroke="#6B5B43" stroke-width="6"/><path d="M156 30q56 40 50 78h-50z" fill="#fff"/><path d="M144 44q-40 34-38 64h38z" fill="#F3F0E6"/>' + man(208, 70) + '<path d="M84 122h140q-10 34-46 34h-48q-36 0-46-34z" fill="#1D4ED8"/><path d="M0 146q18-10 36 0t36 0 36 0 36 0 36 0 36 0 36 0 36 0 36 0V200H0z" fill="#2C7FA8"/><path d="M84 122h140l-3 9H87z" fill="#fff"/>',
};
