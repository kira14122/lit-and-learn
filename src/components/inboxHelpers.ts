// inboxHelpers.ts
// The rules of the Inbox: who wrote a message, which conversations wait for an
// answer, and how a text becomes an email. No screen and no database in here.
import { isEmail, tidyName } from './gradingFlowHelpers';
import { clsLabel } from './gradingClasses';

export const MINE = { reply: 'Dr. Chouit (Reply)', sent: 'Dr. Chouit (Sent)', cls: 'Dr. Chouit (Class)' };
export const isMine = (m: any): boolean => Object.values(MINE).includes(String(m?.name || ''));
export const keyOf = (email: any): string => String(email || '').trim().toLowerCase();

export interface Msg { id: any; mine: boolean; toClass: boolean; text: string; subject: string; file: string; at: string; done: boolean; unsaved?: boolean }
export interface Thread { key: string; email: string; name: string; userId: string | null; student: any | null; info: string; msgs: Msg[]; date: string; wait: boolean }

/** The subject and the file name are kept at the end of the saved text. */
export const packText = (text: string, subject = '', file = ''): string =>
  text + (subject ? `\n\n[Subject: ${subject.replace(/[\r\n]+/g, ' ').trim()}]` : '') + (file ? `\n\n[Attachment: ${file}]` : '');
const unpack = (raw: any): { text: string; subject: string; file: string } => {
  let text = String(raw || ''), file = '', subject = '';
  text = text.replace(/\n\n\[Attachment: ([^\n]*)\]\s*$/, (_, f) => { file = f; return ''; });
  text = text.replace(/\n\n\[Subject: ([^\n]*)\]\s*$/, (_, s) => { subject = s; return ''; });
  return { text: text.trim(), subject, file };
};

/** One conversation for each email address, the newest first. */
export const threadsOf = (rows: any[], students: any[]): Thread[] => {
  const people = new Map<string, any>();
  students.forEach(s => { if (isEmail(s.email)) people.set(keyOf(s.email), s); });
  const m = new Map<string, any[]>();
  rows.forEach(r => { const k = keyOf(r.email); const l = m.get(k); if (l) l.push(r); else m.set(k, [r]); });
  return Array.from(m.entries()).map(([key, list]) => {
    const l = [...list].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    const student = people.get(key) || null, theirs = l.filter(r => !isMine(r)), last = l[l.length - 1];
    const typed = [...theirs].reverse().find(r => String(r.name || '').trim())?.name;
    const msgs: Msg[] = l.map(r => ({ id: r.id, mine: isMine(r), toClass: r.name === MINE.cls, at: r.created_at, done: r.done === true, unsaved: r.unsaved, ...unpack(r.message) }));
    // A message to the whole class does not answer a student's own question.
    const own = msgs.filter(x => !x.toClass), end = own[own.length - 1];
    const cls = student?.course_level && student?.class_time ? clsLabel({ level: student.course_level, time: student.class_time }) : '';
    return {
      key, email: String(last.email || '').trim(), name: tidyName(student?.full_name || typed) || key || 'No name', userId: [...l].reverse().find(r => r.user_id)?.user_id || student?.id || null, student,
      info: cls ? (student.is_archived ? `${cls} (archived)` : cls) : theirs.some(r => r.user_id) || student ? 'Not in a class' : 'No account',
      msgs, date: last.created_at, wait: !!end && !end.mine && !end.done,
    };
  }).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
};

const day = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
export const shortDate = (iso: string, now = new Date()): string => {
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return '';
  return day(d) === day(now) ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
};
export const longDate = (iso: string, now = new Date()): string => {
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return '';
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return day(d) === day(now) ? `Today, ${time}` : `${d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) })}, ${time}`;
};

// ── The email ───────────────────────────────────────────────────────────────
const CODES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\u201C': '&ldquo;', '\u201D': '&rdquo;' };
/**
 * What the send-email function needs. It builds a web page from the text, so signs
 * such as < and " are written in a way that keeps them in the email. It also adds
 * your signature, and drops all that follows "Best regards": a signature typed by
 * hand is taken off here, and the same words anywhere else are protected.
 */
export const emailBody = (typed: string): { messageBody: string; text: string } => {
  const body = typed.replace(/\r\n?/g, '\n').replace(/\n[ \t]*best regards[,.!]?[ \t]*(\n[^\n]{0,40}){0,4}\s*$/i, '').trim() || typed.trim();
  const messageBody = body.replace(/[&<>"\u201C\u201D]/g, c => CODES[c]).replace(/(^|\n)(b)(?=est regards)/gi, (_, n, b) => `${n}&#${b.charCodeAt(0)};`);
  return { messageBody, text: `${body.replace(/\*\*(.*?)\*\*/g, '$1')}\n\nBest regards\nDr. Chouit Abderraouf\ndr.chouit@litnlearn.com\nlitnlearn.com` };
};

export interface FileIn { filename: string; content: string }
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
/** Sends one email. The answer is '' when it was sent, or the reason. */
export const sendEmail = async (sb: any, to: string, subject: string, typed: string, file: FileIn | null): Promise<string> => {
  for (let n = 0; ; n++) {
    let why = '';
    try {
      const { error } = await sb.functions.invoke('send-email', { body: { toEmail: to.trim(), studentName: '', subject, ...emailBody(typed), ...(file ? { attachment: file } : {}), replyTo: 'dr.chouit@litnlearn.com' } });
      if (!error) return '';
      why = error.message; try { const b = await error.context?.json?.(); if (b?.error) why = b.error; } catch { /* keep the first reason */ }
    } catch (e: any) { why = e?.message || ''; }
    // The email service takes only a few each second.
    if (n < 3 && /too many requests|rate limit/i.test(why)) { await wait(1200 * (n + 1)); continue; }
    return why || 'unknown reason';
  }
};
/** Keeps a sent message in the Inbox. The row, or null when it could not be saved. */
export const keepMessage = async (sb: any, row: any): Promise<any | null> => {
  for (let n = 0; n < 2; n++) {
    try { const { data, error } = await sb.from('contact_messages').insert([row]).select().single(); if (error || !data) throw error || new Error('nothing was saved'); return data; }
    catch (e) { console.error('Inbox keep:', e); if (!n) await wait(700); }
  }
  return null;
};
