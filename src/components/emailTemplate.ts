// Shared result-email template — ONE source of truth.
// The grading-portal preview and the send-email path both call buildResultEmail(),
// so the student receives exactly what the teacher previewed.
// Returns { html, text }:
//   • html — a complete email document (table layout, inline styles, web-safe
//            fonts) that already includes the signature.
//   • text — the plain-text alternative (better inbox placement).
//
// The narrative (Term in Review / Progress So Far) is the text gradingHelpers
// already produces, so its wording lives in ONE place; this file only styles
// it. **bold** becomes <strong>, and lines starting "• " become a list.
//
// ── Design: "Modern" (Dec 2026) ──────────────────────────────────────────────
// Minimal and confident: all sans-serif, a very large score, near-black bars,
// fine rules between sections. Indigo appears only in the links and in the
// accent line beside the signature.
//
// ── Built for every inbox ────────────────────────────────────────────────────
// • A full HTML document with a viewport tag, so phones lay it out at their own
//   width instead of shrinking a desktop page.
// • One column. Skill rows put the label and the score on one line and the bar
//   underneath at full width, so nothing is squeezed on a phone. This needs no
//   media query, so it holds in Outlook and Hotmail too.
// • A small <style> block only tightens spacing on narrow screens; clients that
//   ignore it (Outlook desktop) still get a correct, slightly roomier email.
// • Class names start with "llm-" so the styles can never touch the portal page
//   when the preview is shown inside it.
// • Colours live in this file: email needs fixed hex values, and keeping them
//   here means a change to the portal's look can never break the email.
//
// ── Formative tests (from Fall 2026) ─────────────────────────────────────────
// The First and Third Tests are formative: marked for feedback, no weight in
// the term grade. Their email shows the score and the breakdown and says
// plainly that the test does not count. The Midterm and Final show their share.

export interface ResultEmailData {
  studentName: string;
  assessmentName: string;
  weightPct: number;                 // this assessment's % of the final grade
  formative?: boolean;               // marked for feedback only; defaults to weightPct === 0
  isAbsent: boolean;
  isFinal: boolean;
  rawScore: number;                  // totalPoints
  maxPoints: number;
  earnedWeight: number;              // weighted contribution, in points of the term grade
  // grammar is the combined Grammar & Vocab mark. grammarOnly and vocab are its
  // two halves, present on records saved after the split.
  scores: { listening: number; grammar: number; reading: number; writing: number; speaking: number; grammarOnly?: number; vocab?: number };
  narrative: string;                 // buildTermReviewEmailText / buildProgressEmailText output; '' to omit
  feedback: string;
}

// ── The signature. Change the words here. ───────────────────────────────────
const SIGNATURE = {
  name: 'Dr. Chouit Abderraouf',
  role: 'English Language Instructor',
  credentials: 'PhD · CELTA · TESOL',
  email: 'dr.chouit@litnlearn.com',
  site: 'litnlearn.com',
};

// ── Palette ──────────────────────────────────────────────────────────────────
const K = {
  page:   '#FFFFFF',
  ink:    '#0B0D17',   // headings, numbers, bars
  body:   '#3F4354',   // body text
  muted:  '#8A8D9C',   // labels and captions
  line:   '#E9EAEF',   // section rules
  track:  '#EDEEF2',   // empty part of a bar
  accent: '#4F46E5',   // links and the signature line
  warn:   '#B45309',   // the word "Absent" label
};

const SANS  = `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`;
const SERIF = `Georgia, 'Times New Roman', Times, serif`;   // only the ampersand in the letterhead

const esc = (s: any): string => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Escape first, then turn **bold** into <strong>.
const boldMd = (s: string): string =>
  esc(s).replace(/\*\*(.+?)\*\*/g, `<strong style="color:${K.ink}; font-weight:600;">$1</strong>`);

const pct = (score: number, max: number) => (max > 0 ? Math.round((score / max) * 100) : 0);
// 31 -> "31", 31.25 -> "31.3"
const num = (n: number) => { const r = Math.round((n || 0) * 10) / 10; return r % 1 ? r.toFixed(1) : String(r); };

const BODY  = `font-family:${SANS}; font-size:15px; line-height:24px; color:${K.body};`;
const LABEL = `font-family:${SANS}; font-size:12px; line-height:16px; font-weight:600; color:${K.muted};`;
const SMALL = `font-family:${SANS}; font-size:13px; line-height:20px; color:${K.muted};`;

const SKILL_ROWS = [
  { key: 'listening', label: 'Listening' },
  { key: 'grammar',   label: 'Grammar & Vocab' },
  { key: 'reading',   label: 'Reading' },
  { key: 'writing',   label: 'Writing' },
  { key: 'speaking',  label: 'Speaking' },
] as const;

// A table with no spacing, used for every block.
const T = (inner: string, extra = '') =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:separate;${extra}">${inner}</table>`;
const gap = (h: number) => `<div style="height:${h}px; line-height:${h}px; font-size:0;">&nbsp;</div>`;

// A progress bar. Table cells, not divs, so Outlook draws it too.
const bar = (p: number, h = 4) => {
  const w = Math.max(0, Math.min(100, p));
  const cell = (width: string, colour: string) =>
    `<td${width ? ` width="${width}"` : ''} bgcolor="${colour}" style="background:${colour}; height:${h}px; line-height:${h}px; font-size:0;">&nbsp;</td>`;
  return T(`<tr>${w > 0 ? cell(`${w}%`, K.ink) : ''}${w < 100 ? cell('', K.track) : ''}</tr>`,
    ` border-radius:${h}px; overflow:hidden;`);
};

// A section: a fine rule, a small grey label, then the content.
const section = (label: string, inner: string) => `
  ${gap(30)}
  <p style="margin:0; border-top:1px solid ${K.line}; font-size:0; line-height:0;">&nbsp;</p>
  ${gap(22)}
  ${label ? `<p style="margin:0 0 16px; ${LABEL}">${label}</p>` : ''}
  ${inner}`;

// The name to greet: the first name ("Camila Lascano" -> "Camila"), but a
// title keeps the name after it ("Dr Chouit" -> "Dr Chouit"), and a name typed
// in capitals is written normally ("CAMILA" -> "Camila").
const TITLES = /^(dr|mr|mrs|ms|miss|mx|prof|professor)\.?$/i;
const tidy = (w: string) => (w.length > 1 && w === w.toUpperCase() && w !== w.toLowerCase())
  // also after a hyphen or apostrophe: "ANNE-MARIE" -> "Anne-Marie", "O'NEIL" -> "O'Neil"
  ? w.toLowerCase().replace(/(^|[-'’])(\p{L})/gu, (_m, before, letter) => before + letter.toUpperCase()) : w;
export function greetingName(full: string): string {
  const parts = String(full || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'there';
  if (parts.length > 1 && TITLES.test(parts[0])) return `${tidy(parts[0])} ${tidy(parts[1])}`;
  return tidy(parts[0]);
}

export function buildResultEmail(data: ResultEmailData): { html: string; text: string } {
  const {
    studentName, assessmentName, weightPct, isAbsent,
    rawScore, maxPoints, earnedWeight, scores, narrative, feedback,
  } = data;
  const formative = data.formative ?? !(weightPct > 0);
  const perMax = maxPoints / 5;
  const hasSplit = scores.grammarOnly != null || scores.vocab != null;
  const firstName = greetingName(studentName);
  const weight = num(weightPct);
  const earned = num(earnedWeight);
  // The greeting is its own line, larger; the sentence sits under it.
  const greeting = `Hello ${firstName},`;
  const intro = isAbsent
    ? `You were absent for the ${assessmentName}.`
    : `Thank you for your work on the ${assessmentName}. Here are your results.`;

  // ── PREHEADER: the grey line the inbox shows beside the subject ─────────
  const preheader = isAbsent
    ? `${assessmentName}: recorded as absent.`
    : `${assessmentName}: ${rawScore} out of ${maxPoints}.`;
  const preheaderHtml =
    `<div style="display:none; max-height:0; overflow:hidden; mso-hide:all; font-size:1px; line-height:1px; color:${K.page};">${esc(preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>`;

  // ── THE RESULT ──────────────────────────────────────────────────────────
  const tag = formative ? `${assessmentName} · Practice test` : assessmentName;
  const heroHtml = isAbsent ? `
    <p style="margin:0 0 6px; ${LABEL} color:${K.warn};">${esc(tag)}</p>
    <p class="llm-big" style="margin:0; font-family:${SANS}; font-size:60px; line-height:64px; font-weight:700; letter-spacing:-0.03em; color:${K.ink};">Absent</p>
    ${gap(14)}
    <p style="margin:0; ${BODY}">${formative
      ? `This was a practice test, so it does not count toward your term grade.`
      : `This test is worth <strong style="color:${K.ink};">${esc(weight)}%</strong> of your term grade. Because you were absent, it counts as 0%.`}</p>`
  : formative ? `
    <p style="margin:0 0 6px; ${LABEL}">${esc(tag)}</p>
    <p class="llm-big" style="margin:0; font-family:${SANS}; font-size:84px; line-height:84px; font-weight:700; letter-spacing:-0.04em; color:${K.ink};">${esc(rawScore)}<span style="font-size:28px; letter-spacing:0; font-weight:500; color:${K.muted};">&nbsp;/${esc(maxPoints)}</span></p>
    ${gap(14)}
    <p style="margin:0; ${BODY}">This test is for practice and feedback. It does not count toward your term grade, so use the breakdown below to see where to focus.</p>`
  // A graded test: two figures side by side. The test score, and the share
  // of the term grade it earned out of the share it is worth (31% / 50%).
  : `
    ${T(`<tr>
      <td width="50%" valign="top" style="padding:0 12px 0 0;">
        <p class="llm-two" style="margin:0; font-family:${SANS}; font-size:56px; line-height:58px; font-weight:700; letter-spacing:-0.03em; color:${K.ink}; white-space:nowrap;">${esc(rawScore)}<span style="font-size:22px; letter-spacing:0; font-weight:500; color:${K.muted};">&nbsp;/${esc(maxPoints)}</span></p>
        <p style="margin:8px 0 0; ${BODY} font-size:14px; line-height:20px;">Your test score</p>
      </td>
      <td width="50%" valign="top" style="padding:0 0 0 16px; border-left:1px solid ${K.line};">
        <p class="llm-two" style="margin:0; font-family:${SANS}; font-size:56px; line-height:58px; font-weight:700; letter-spacing:-0.03em; color:${K.ink}; white-space:nowrap;">${esc(earned)}%<span style="font-size:22px; letter-spacing:0; font-weight:500; color:${K.muted};">&nbsp;/${esc(weight)}%</span></p>
        <p style="margin:8px 0 0; ${BODY} font-size:14px; line-height:20px;">Of your term grade</p>
      </td>
    </tr>`)}`;

  // ── SKILL BREAKDOWN ─────────────────────────────────────────────────────
  // Label left, score right, bar underneath. Grammar & Vocab is one part of
  // the exam (one score), shown with its two halves side by side below.
  const half = (label: string, val: number, max: number) => `
    <td width="48%" valign="top">
      ${bar(pct(val, max))}
      <p style="margin:6px 0 0; ${LABEL} font-weight:500;">${esc(label)} <span style="color:${K.ink};">${esc(val)}/${esc(max)}</span></p>
    </td>`;
  const skillsHtml = isAbsent ? '' : section('Skill breakdown', T(SKILL_ROWS.map((row, i) => {
    const val = (scores as any)[row.key] || 0;
    const under = row.key === 'grammar' && hasSplit
      ? T(`<tr>
          ${half('Grammar', Number(scores.grammarOnly) || 0, perMax / 2)}
          <td width="4%" style="font-size:0; line-height:0;">&nbsp;</td>
          ${half('Vocabulary', Number(scores.vocab) || 0, perMax / 2)}
        </tr>`)
      : bar(pct(val, perMax));
    return `<tr><td style="padding:0 0 ${i === SKILL_ROWS.length - 1 ? 0 : 18}px;">
      ${T(`<tr>
        <td style="${BODY} color:${K.ink};">${esc(row.label)}</td>
        <td align="right" style="${BODY} color:${K.ink}; font-weight:700; white-space:nowrap;">${esc(val)}<span style="color:${K.muted}; font-weight:500;">/${esc(perMax)}</span></td>
      </tr>`)}
      ${gap(8)}
      ${under}
    </td></tr>`;
  }).join('')));

  // ── NARRATIVE (Term in Review / Progress So Far) ────────────────────────
  let narrativeHtml = '';
  const narrTrim = (narrative || '').trim();
  if (narrTrim) {
    const lines = narrTrim.split('\n').map(l => l.trim()).filter(Boolean);
    const headingRaw = lines[0] ? lines[0].replace(/\*\*/g, '') : '';
    // Group the lines: plain lines are paragraphs, "• " lines form a list.
    const groups: { list: boolean; lines: string[] }[] = [];
    lines.slice(1).forEach(l => {
      const isItem = /^[•·]\s+/.test(l);
      const text = isItem ? l.replace(/^[•·]\s+/, '') : l;
      const prev = groups[groups.length - 1];
      if (isItem && prev && prev.list) prev.lines.push(text);
      else groups.push({ list: isItem, lines: [text] });
    });
    // Space between blocks, none after the last.
    const inner = groups.map((g, gi) => {
      const mb = gi === groups.length - 1 ? 0 : 14;
      if (!g.list) return `<p style="margin:0 0 ${mb}px; ${BODY}">${boldMd(g.lines[0])}</p>`;
      return `<div style="padding:0 0 ${mb}px;">${T(g.lines.map((l, i) => {
        const pad = i === g.lines.length - 1 ? 0 : 6;
        return `<tr>
          <td width="16" valign="top" style="${BODY} color:${K.ink}; padding:0 0 ${pad}px;">&bull;</td>
          <td valign="top" style="${BODY} padding:0 0 ${pad}px;">${boldMd(l)}</td>
        </tr>`;
      }).join(''))}</div>`;
    }).join('');
    narrativeHtml = section(esc(headingRaw), inner);
  }

  // ── INSTRUCTOR FEEDBACK ─────────────────────────────────────────────────
  const feedbackTrim = (feedback || '').trim();
  const feedbackHtml = feedbackTrim
    ? section('A note from your instructor', `<p style="margin:0; ${BODY}">${boldMd(feedbackTrim).replace(/\n/g, '<br>')}</p>`)
    : '';

  // ── SIGNATURE: the accent line ──────────────────────────────────────────
  const signatureHtml = section('Best regards', T(`<tr>
    <td width="3" bgcolor="${K.accent}" style="background:${K.accent}; font-size:0; line-height:0;">&nbsp;</td>
    <td style="padding:2px 0 2px 16px;">
      <p style="margin:0; font-family:${SANS}; font-size:16px; line-height:22px; font-weight:700; color:${K.ink};">${esc(SIGNATURE.name)}</p>
      <p style="margin:2px 0 0; font-family:${SANS}; font-size:14px; line-height:20px; color:${K.body};">${esc(SIGNATURE.role)}</p>
      <p style="margin:2px 0 8px; ${SMALL}">${esc(SIGNATURE.credentials)}</p>
      <p style="margin:0; ${SMALL}">
        <a href="mailto:${esc(SIGNATURE.email)}" style="color:${K.accent}; text-decoration:none;">${esc(SIGNATURE.email)}</a>&nbsp;&nbsp;&middot;&nbsp;&nbsp;<a href="https://${esc(SIGNATURE.site)}" style="color:${K.accent}; text-decoration:none;">${esc(SIGNATURE.site)}</a>
      </p>
    </td>
  </tr>`) + `
    ${gap(26)}
    <p style="margin:0; ${SMALL} font-size:12px;">Questions about your results? Just reply to this email.</p>`);

  // ── LETTERHEAD ──────────────────────────────────────────────────────────
  // The logo rebuilt in text: bold "Lit" and "Learn", an indigo italic serif
  // ampersand, and a short indigo underline. No image, so nothing can be
  // blocked, it is sharp on every screen, and there is no file to host.
  const letterheadHtml = `
    ${T(`<tr><td align="center">
      <p style="margin:0; font-family:${SANS}; font-size:26px; line-height:32px; font-weight:800; letter-spacing:-0.01em; color:#141A33;">Lit <span style="font-family:${SERIF}; font-style:italic; font-weight:normal; font-size:30px; color:${K.accent};">&amp;</span> Learn</p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:6px auto 0;"><tr>
        <td width="132" height="3" bgcolor="${K.accent}" style="background:${K.accent}; width:132px; height:3px; line-height:3px; font-size:0; border-radius:3px;">&nbsp;</td>
      </tr></table>
    </td></tr>`)}
    ${gap(24)}
    <p style="margin:0; border-top:1px solid ${K.line}; font-size:0; line-height:0;">&nbsp;</p>
    ${gap(30)}`;

  // ── THE DOCUMENT ────────────────────────────────────────────────────────
  const css = `
    body { margin:0 !important; padding:0 !important; width:100% !important; }
    a { color:${K.accent}; }
    @media only screen and (max-width:480px) {
      .llm-pad { padding:28px 20px 36px !important; }
      .llm-big { font-size:68px !important; line-height:70px !important; }
      .llm-two { font-size:40px !important; line-height:44px !important; }
    }`;

  const html = `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(assessmentName)} results</title>
<style>${css}</style>
</head>
<body style="margin:0; padding:0; background:${K.page};">
${preheaderHtml}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="${K.page}" style="background:${K.page};">
  <tr><td class="llm-pad" align="center" style="padding:40px 16px 48px;">
    <!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px; border-collapse:separate;">
      <tr><td align="left">
        ${letterheadHtml}
        <p style="margin:0 0 6px; font-family:${SANS}; font-size:22px; line-height:28px; font-weight:700; color:${K.ink};">${esc(greeting)}</p>
        <p style="margin:0 0 22px; ${BODY}">${esc(intro)}</p>
        ${heroHtml}
        ${skillsHtml}
        ${narrativeHtml}
        ${feedbackHtml}
        ${signatureHtml}
      </td></tr>
    </table>
    <!--[if mso]></td></tr></table><![endif]-->
  </td></tr>
</table>
</body>
</html>`;

  // ── PLAIN-TEXT ALTERNATIVE ──────────────────────────────────────────────
  const stripMd = (s: string) => s.replace(/\*\*/g, '');
  const t: string[] = [];
  t.push(greeting, '', intro, '');
  if (isAbsent) {
    t.push(formative
      ? `${assessmentName} (practice test): Absent. This test does not count toward your term grade.`
      : `${assessmentName}: Absent. This test is worth ${weight}% of your term grade and counts as 0%.`, '');
  } else {
    t.push(formative
      ? `${assessmentName} (practice test): ${rawScore}/${maxPoints}. This test does not count toward your term grade.`
      : `${assessmentName}: ${rawScore}/${maxPoints}. ${earned}% of your term grade, out of ${weight}%.`, '', 'Skill breakdown:');
    SKILL_ROWS.forEach(row => {
      const val = (scores as any)[row.key] || 0;
      const halves = row.key === 'grammar' && hasSplit
        ? ` (Grammar ${Number(scores.grammarOnly) || 0}/${perMax / 2}, Vocabulary ${Number(scores.vocab) || 0}/${perMax / 2})` : '';
      t.push(`  ${row.label}: ${val}/${perMax}${halves}`);
    });
    t.push('');
  }
  if (narrTrim) t.push(stripMd(narrTrim), '');
  if (feedbackTrim) t.push('A note from your instructor:', stripMd(feedbackTrim), '');
  t.push('Best regards,', SIGNATURE.name, SIGNATURE.role, SIGNATURE.credentials.replace(/ · /g, ', '),
    `${SIGNATURE.email} · ${SIGNATURE.site}`, '', 'Questions about your results? Just reply to this email.');
  const text = t.join('\n');

  return { html, text };
}