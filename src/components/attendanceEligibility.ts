// attendanceEligibility.ts
// Exam eligibility, in ONE place. The portal's Exams tab and the students'
// eligibility page both call eligibilityFor(), so a student can never see a
// different answer from the one on your screen.
//
// Each exam counts only the class days inside its own window (from–to).
// P is a full day, L half a day, and every make-up in the window a full day.
// Days marked N/A, closures, and days before a student's enrolled-from date
// are left out. Only days that have happened are scored; the rest are
// "days left".

import { meetingDays, scoreSession, sessionsOf, type ScheduleConfig, type ClassType } from './attendanceScoring';

export interface Exam { id: string; classType: ClassType; name: string; from: string; to: string; minDays: number; }
export interface Closure { from: string; to: string; label: string; }
export interface EligLog { student_id: string; session: string; log_date: string; check_in: string | null; check_out: string | null; na?: boolean; }

export const dayAfter = (iso: string): string => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + 1);
  return d.toLocaleDateString('en-CA');
};

export const isClosedOn = (closures: Closure[], d: string) =>
  closures.some(c => d >= c.from && d <= (c.to || c.from));

// A check-in time as 24h "HH:MM" in New York, which the scoring rules expect.
const hm24 = (iso: string | null): string | null => iso
  ? new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'America/New_York', hour12: false, hour: '2-digit', minute: '2-digit' })
  : null;

/** The exam to show by default: the one running now or coming next, else the last. */
export function currentExam(exams: Exam[], classType: ClassType, today: string): Exam | null {
  const mine = exams.filter(e => e.classType === classType)
    .sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  return mine.find(e => e.to >= today) || mine[mine.length - 1] || null;
}

export interface EligRow<S> {
  stu: S; held: number; P: number; L: number; A: number;
  makeups: number; credited: number; short: number; eligible: boolean;
}

export function eligibilityFor<S extends { id: string; enrolledFrom?: string }>(
  ex: Exam,
  roster: S[],
  logs: EligLog[],
  opts: { classType: ClassType; schedule: ScheduleConfig; closures: Closure[]; today: string },
) {
  const { classType, schedule, closures, today } = opts;
  const sess = sessionsOf(classType);
  const closed = (d: string) => isClosedOn(closures, d);
  const ended = ex.to < today;
  const to = ended ? ex.to : today;
  const meetDays = classType === 'weekday' ? schedule.weekday.days : schedule.weekend.days;
  const heldDays = ex.from <= to ? meetingDays(ex.from, to, meetDays).filter(d => !closed(d)) : [];
  const leftFrom = ex.from > today ? ex.from : dayAfter(today);
  const daysLeft = ended ? [] : meetingDays(leftFrom, ex.to, meetDays).filter(d => !closed(d));
  // Holidays and other closures inside the window that fell on a class day,
  // listed so the page can show why those days are missing from the count.
  const skipped = closures
    .map(c => {
      const from = c.from > ex.from ? c.from : ex.from;
      const end = (c.to || c.from) < ex.to ? (c.to || c.from) : ex.to;
      return { label: (c.label || '').trim(), days: from <= end ? meetingDays(from, end, meetDays) : [] };
    })
    .filter(c => c.days.length > 0);

  const byKey = new Map<string, EligLog>();
  logs.forEach(l => byKey.set(`${l.student_id}:${l.log_date}:${l.session}`, l));

  const rows: EligRow<S>[] = roster.map(stu => {
    let P = 0, L = 0, A = 0, held = 0;
    // Days before a student enrolled are not theirs to answer for.
    const myDays = stu.enrolledFrom ? heldDays.filter(d => d >= stu.enrolledFrom!) : heldDays;
    myDays.forEach(day => {
      let counted = false;
      sess.forEach(se => {
        const l = byKey.get(`${stu.id}:${day}:${se}`);
        if (l?.na) return;                         // excused: not counted
        counted = true;
        const m = scoreSession(se, hm24(l?.check_in ?? null), hm24(l?.check_out ?? null), schedule);
        if (m === 'P') P++; else if (m === 'L') L++; else A++;
      });
      if (counted) held++;
    });
    // Every make-up inside the window counts in full.
    const makeups = logs.filter(l =>
      l.student_id === stu.id && l.session === 'makeup' && !l.na &&
      l.log_date >= ex.from && l.log_date <= ex.to).length;
    // Slots are converted to days (a weekend day is two slots).
    const credited = (P + 0.5 * L + makeups) / sess.length;
    const short = Math.max(0, ex.minDays - credited);
    return { stu, held, P, L, A, makeups, credited, short, eligible: credited >= ex.minDays };
  });
  // With no class days left (e.g. the window ends today), the result is final.
  return { rows, heldDays, daysLeft, ended: ended || daysLeft.length === 0, skipped };
}