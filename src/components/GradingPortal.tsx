import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useAuth, useUser } from '@clerk/clerk-react';
import { draftHasContent, INSIGHT_SKILLS, computeInsights, insightsForAI, buildProgressEmailText, FEEDBACK_TIPS_KEY, DEFAULT_TIPS, PHRASE_CATEGORIES, seededPick, builderPraiseText, computeFocusFlags, focusSkillForEmail } from './gradingHelpers';
import { buildResultEmail, greetingName } from './emailTemplate';
import { TermSummaryCard } from './TermSummaryCard';
import { PerformanceInsightsCard } from './PerformanceInsightsCard';
import { PreviousRecordsCard } from './PreviousRecordsCard';
import { TestLessons } from './TestLessons';
import type { LessonMap } from './TestLessons';
import { buildFeedback } from './feedbackEngine';
import type { LessonKey } from './feedbackEngine';
import { getSupabaseClient } from '../supabaseClient';
import { generateStudentFeedback } from '../aiGenerator';
import { ProgressReport } from './ProgressReport';
import { weightFor, isFormative, earnedFor } from './gradingPolicy';

const IconTrash     = () => (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>);
const IconArchive   = () => (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="21 8 21 21 3 21 3 8"></polyline><rect x="1" y="3" width="22" height="5"></rect><line x1="10" y1="12" x2="14" y2="12"></line></svg>);
const IconRestore   = () => (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 14 4 9 9 4"></polyline><path d="M4 9h11a5 5 0 0 1 0 10h-5"></path></svg>);
const IconSave     = () => (<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><path d="M17 21v-8H7v8M7 3v5h8"></path></svg>);

// Format a duration stored in seconds as "Xm YYs" (or "Ys" under a minute).
// e.g. 90 -> "1m 30s", 65 -> "1m 05s", 45 -> "45s". The stored value keeps its
// decimal for tie-breaking; we only round for display here.
const formatTime = (totalSeconds: any): string => {
  if (totalSeconds == null || isNaN(Number(totalSeconds))) return '0s';
  const s = Math.round(Number(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}m ${String(rem).padStart(2, '0')}s` : `${rem}s`;
};

// The usual total for each test. Used when the test changes and after an edit.
const DEFAULT_MAX: Record<string,string> = { 'First Test':'50', 'Midterm':'100', 'Third Test':'100', 'Final Test':'100' };

// Some students are enrolled with a placeholder instead of an address.
const isEmail = (e: any): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e||'').trim());

// A draft is worth keeping if it has marks (draftHasContent), and also if it only
// has notes, written feedback or a "not applicable" choice.
const hasDraft = (d: any): boolean => !!d && (!!draftHasContent(d) || !!d.notApplicable
  || [d.feedback, d.teacherNotes, d.builderNote].some(v => String(v||'').trim()));

// The records up to and including one test, in exam order. An email about the
// Midterm must not talk about the Final, even if it is sent after the Final.
const TEST_ORDER = ['First Test','Midterm','Third Test','Final Test'];
const upToTest = (rows: any[], name: string): any[] => {
  const at = TEST_ORDER.indexOf(name);
  return at < 0 ? rows : rows.filter(h => { const i = TEST_ORDER.indexOf(h.assessment_name); return i < 0 || i <= at; });
};

export const GradingPortal: React.FC<{
  students:any[]; setStudents:React.Dispatch<React.SetStateAction<any[]>>;
  fetchStudents:()=>Promise<void>; showToast:(t:string,ty:'success'|'error')=>void;
}> = ({ students, setStudents, showToast }) => {
  const { getToken } = useAuth();
  const { user } = useUser();
  const teacherEmail = user?.primaryEmailAddress?.emailAddress || '';
  const [deleteTarget, setDeleteTarget] = useState<{type:'student';id:string;name:string}|{type:'record';id:string}|null>(null);
  const [allGrades, setAllGrades]         = useState<any[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<any|null>(null);
  const [gradingSearchQuery, setGradingSearchQuery] = useState('');
  const [gradingFilterLevel, setGradingFilterLevel] = useState('All Levels');
  const [gradingFilterTime, setGradingFilterTime]   = useState('All Times');
  const [gradingRosterMode, setGradingRosterMode] = useState<'directory'|'archived'|'manual'>('directory');
  const [manualName, setManualName]       = useState('');
  const [manualEmail, setManualEmail]     = useState('');
  const [manualLevel, setManualLevel]     = useState('Level 1');
  const [manualTime, setManualTime]       = useState('Morning Class');
  const [isAddingStudent, setIsAddingStudent] = useState(false);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editProfileName, setEditProfileName]   = useState('');
  const [editProfileEmail, setEditProfileEmail] = useState('');
  const [editProfileLevel, setEditProfileLevel] = useState('');
  const [editProfileTime, setEditProfileTime]   = useState('');
  const [isSavingProfile, setIsSavingProfile]   = useState(false);
  const [draftVersion, setDraftVersion] = useState(0);
  // Re-runs the draft-key reads after a draft is written, loaded or discarded.
  // The three draft handlers called this without it ever being defined.
  const bumpDraft = () => setDraftVersion(v => v + 1);
  const [assessmentName, setAssessmentName]     = useState(() => {
    const t = localStorage.getItem('ll_test') || ''; return DEFAULT_MAX[t] ? t : 'First Test'; // the test graded last time
  });
  const [maxPoints, setMaxPoints]               = useState(() => DEFAULT_MAX[assessmentName] || '50');
  const [isAbsent, setIsAbsent]                 = useState(false);
  const [notApplicable, setNotApplicable]       = useState(false);
  const [scoreListening, setScoreListening]     = useState('');
  // Grammar and Vocabulary are marked separately (half of the section each) but
  // still add up to the one Grammar & Vocab skill that the grade, the trend and
  // the feedback engine work with. `scoreGrammar` is that combined total.
  // Records saved before the split have only the combined mark; for those,
  // legacyGV holds it and the form shows a single Grammar & Vocab box.
  const [scoreGram, setScoreGram]               = useState('');
  const [scoreVocab, setScoreVocab]             = useState('');
  const [legacyGV, setLegacyGV]                 = useState<string|null>(null);
  const scoreGrammar = legacyGV !== null ? legacyGV
    : (scoreGram === '' && scoreVocab === '') ? ''
    : String(Math.round(((Number(scoreGram)||0) + (Number(scoreVocab)||0))*100)/100);
  // Clears (or, for an old record, sets) the whole Grammar & Vocab section.
  const setScoreGrammar = (v: string) => { setScoreGram(''); setScoreVocab(''); setLegacyGV(v === '' ? null : v); };
  // The two parts, stored alongside the combined `grammar` in the score JSON.
  const gvSplit = () => legacyGV !== null ? {} : { grammarOnly: Number(scoreGram)||0, vocab: Number(scoreVocab)||0 };
  // The same two parts read back from a saved record (null if it predates the split).
  const splitOf = (p:any) => (p && (p.grammarOnly != null || p.vocab != null)) ? { grammarOnly: Number(p.grammarOnly)||0, vocab: Number(p.vocab)||0 } : {};
  const [scoreReading, setScoreReading]         = useState('');
  const [scoreWriting, setScoreWriting]         = useState('');
  const [scoreSpeaking, setScoreSpeaking]       = useState('');
  const [teacherNotes, setTeacherNotes]         = useState('');
  const [feedback, setFeedback]                 = useState('');
  const [isSubmitting, setIsSubmitting]         = useState(false);
  const [isGenerating, setIsGenerating]         = useState(false);
  const [showEmailPreview, setShowEmailPreview] = useState(false);
  const [pendingSendRecord, setPendingSendRecord] = useState<any>(null);
  const [showPrevRecords, setShowPrevRecords] = useState(false);
  const [showInsights, setShowInsights] = useState(false);
  // Term summary folds away like the other two analysis panels. During a sitting
  // it is scrolled past on every student; one click when it is wanted.
  const [showTermSummary, setShowTermSummary] = useState(false);


  // Term picker. Records are loaded and saved under the chosen term, and the
  // choice is remembered on this device.
  // Three terms a year: Fall runs Sep–Dec, Winter Jan–Apr, Summer May–Aug.
  const TERM_OF_MONTH = (m:number) => m>=8 ? 'Fall' : m>=4 ? 'Summer' : 'Winter';
  const currentTerm = () => {
    const d = new Date();
    return `${TERM_OF_MONTH(d.getMonth())} ${d.getFullYear()}`;
  };
  const [termLabel, setTermLabelState] = useState<string>(() => localStorage.getItem('ll_term') || currentTerm());
  const setTermLabel = (t:string) => guardLeave(() => { keepUnsavedMarks(); localStorage.setItem('ll_term', t); setTermLabelState(t); });
  const TERM_OPTIONS = (() => {
    const y = new Date().getFullYear(); const out: string[] = [];
    for (const yr of [y-1, y, y+1]) ['Winter','Summer','Fall'].forEach(t=>out.push(`${t} ${yr}`));
    if (!out.includes(termLabel)) out.unshift(termLabel); // an older remembered term
    return out;
  })();

  // The selected student's records, stored with the student and term they belong
  // to. Until they arrive for the student on screen, studentHistory is empty and
  // historyReady is false, so one student's records can never appear, or be
  // emailed, under another student's name.
  const historyKey = selectedStudent ? `${termLabel}|${selectedStudent.id}` : '';
  const [historyStore, setHistoryStore] = useState<{key:string;rows:any[]}>({key:'',rows:[]});
  const [historyErrorKey, setHistoryErrorKey] = useState('');
  const historyReady  = !!historyKey && historyStore.key === historyKey;
  const historyFailed = !!historyKey && historyErrorKey === historyKey;
  const studentHistory = useMemo<any[]>(() => historyReady ? historyStore.rows : [], [historyReady, historyStore]);
  // `key` limits a change to one student's list (needed when adding a record).
  const setStudentHistory = (fn:(rows:any[])=>any[], key?:string) =>
    setHistoryStore(st => (key === undefined || st.key === key) ? { ...st, rows: fn(st.rows) } : st);

  // What is on screen right now, for work that finishes after a wait.
  const historyKeyRef = useRef(''); historyKeyRef.current = historyKey;
  const termRef       = useRef(''); termRef.current = termLabel;
  const testRef       = useRef(''); testRef.current = assessmentName;
  const feedbackRef   = useRef(''); feedbackRef.current = feedback;
  const formVersion   = useRef(0);            // goes up whenever the form is cleared or reloaded
  const lastAutoText  = useRef('');           // last feedback written by a button, not by hand
  const loadedDraftKey = useRef('');          // the draft the form was restored from or saved to
  // Which button is waiting for a second press before it replaces written feedback.
  const [replaceArmed, setReplaceArmed] = useState<''|'ai'|'plan'>('');

  // The weight is no longer chosen by hand: the school's policy fixes it by
  // test and term (see gradingPolicy.ts). From Fall 2026 the First and Third
  // Tests are formative (0%) and the Midterm and Final are 50% each.
  const assessmentWeight = String(weightFor(termLabel, assessmentName));
  const formative = isFormative(termLabel, assessmentName);
  // What a saved record is worth under the policy for its own term. Records
  // saved before the policy change still hold the old weight in their JSON;
  // this is what corrects them wherever they are shown or emailed.
  const policyOf = (rec:any, p:any) => {
    const w = weightFor(rec?.term || termLabel, rec?.assessment_name || '');
    return { weight: w, earned: earnedFor(w, Number(p?.totalPoints)||0, Number(p?.maxPoints)||0, !!p?.isAbsent), formative: isFormative(rec?.term || termLabel, rec?.assessment_name || '') };
  };

  // ── Lesson-based feedback ────────────────────────────────────────────────
  // The lessons this test covered, for this level and term. Fetched once per
  // test rather than per student, since every student sat the same paper.
  const [lessonMap, setLessonMap]   = useState<LessonMap>({});
  const [showLessons, setShowLessons] = useState(false);
  const [tickedLessons, setTickedLessons] = useState<string[] | null>(null);
  // Which areas the feedback names. null = automatic (the weakest); otherwise
  // the areas the teacher picked for this student, e.g. grammar and writing.
  const [focusAreas, setFocusAreas] = useState<string[] | null>(null);
  const currentLevel = selectedStudent?.course_level || '';

  useEffect(() => {
    if (!teacherEmail || !currentLevel) { setLessonMap({}); return; }
    let cancelled = false;
    setLessonMap({}); // never show another level's or test's lessons while loading
    (async () => {
      try {
        const supabase = getSupabaseClient((await getToken({template:'supabase'}))||'');
        const { data } = await supabase.from('test_lessons').select('skill,lessons')
          .eq('teacher_email', teacherEmail).eq('term', termLabel)
          .eq('course_level', currentLevel).eq('assessment_name', assessmentName);
        if (cancelled) return;
        const next: LessonMap = {};
        (data || []).forEach((r:any) => { next[r.skill as LessonKey] = r.lessons || []; });
        setLessonMap(next);
      } catch { if (!cancelled) setLessonMap({}); }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teacherEmail, termLabel, currentLevel, assessmentName]);

  // fresh student, fresh ticks
  useEffect(() => { setTickedLessons(null); setFocusAreas(null); }, [selectedStudent?.id, assessmentName]);

  // Typing from paper: the cursor lands in Listening, Enter walks across the
  // five boxes, and Enter on Speaking moves to the feedback.
  const scoreBoxes = useRef<HTMLDivElement|null>(null);
  const focusFirstScore = () => {
    const el = scoreBoxes.current?.querySelector<HTMLInputElement>('[data-score-box]');
    el?.focus(); el?.select();
  };
  // Marks typed from paper. A mark above the box's maximum is kept as typed and
  // shown in red, and cannot be saved. (It used to be changed to the maximum, so
  // a slip like 15 in a /10 box became a full mark.) A decimal comma is accepted.
  const typeScore = (rawText: string, setter: (v: string) => void) => {
    const raw = rawText.trim().replace(',', '.');
    if (raw === '.') { setter('0.'); return; }
    if (!/^\d*\.?\d*$/.test(raw)) return;          // reject letters, minus signs, e-notation
    setter(raw);
  };

  // The boxes on screen, in the order they are typed: label, value, setter, maximum.
  const scoreFields: { label:string; value:string; set:(v:string)=>void; max:number }[] = (() => {
    const per = Number(maxPoints)/5;
    return [
      { label:'Listening', value:scoreListening, set:setScoreListening, max:per },
      ...(legacyGV === null
        ? [{ label:'Grammar', value:scoreGram, set:setScoreGram, max:per/2 }, { label:'Vocabulary', value:scoreVocab, set:setScoreVocab, max:per/2 }]
        : [{ label:'Grammar & Vocab', value:legacyGV, set:(v:string)=>setLegacyGV(v), max:per }]),
      { label:'Reading', value:scoreReading, set:setScoreReading, max:per },
      { label:'Writing', value:scoreWriting, set:setScoreWriting, max:per },
      { label:'Speaking', value:scoreSpeaking, set:setScoreSpeaking, max:per },
    ];
  })();
  // ── Grading & math ────────────────────────────────────────────────────────
  const calculateTotals = () => {
    if (isAbsent || notApplicable) return {totalPoints:0, earnedWeight:0};
    const sum = (Number(scoreListening)||0)+(Number(scoreGrammar)||0)+(Number(scoreReading)||0)+(Number(scoreWriting)||0)+(Number(scoreSpeaking)||0);
    const tp = Math.round(sum*100)/100; // 8.1+8.2 must not show as 16.299999999999997
    return {totalPoints:tp, earnedWeight:(tp/Number(maxPoints))*Number(assessmentWeight)};
  };

  // Marks above the maximum of their box.
  const overMax = (isAbsent || notApplicable) ? [] : scoreFields.filter(f => Number(f.value) > f.max);

  // Why the marks cannot be used yet, or null when they are complete.
  const marksProblem = (): string | null => {
    if (isAbsent || notApplicable) return null;
    if (overMax.length) return `${overMax[0].label} is out of ${overMax[0].max}`;
    const empty = scoreFields.filter(f => f.value === '').map(f => f.label);
    if (empty.length === scoreFields.length) return 'Enter the marks first';
    if (empty.length) return `No mark for ${empty.join(', ')}. Enter 0 if the student scored 0.`;
    return null;
  };
  // Shows the reason and returns true when the grade must not be saved.
  const cannotSave = (): boolean => {
    const why = !historyReady
      ? (historyFailed ? "This student's records did not load. Press Try again first." : 'Records are still loading. Try again in a moment.')
      : marksProblem();
    if (why) showToast(why, 'error');
    return !!why;
  };
  const cannotEmail = (): boolean => {
    if (isEmail(selectedStudent?.email)) return false;
    showToast(`${selectedStudent?.full_name||'This student'} has no valid email address. Add one with Edit, or use Save grade.`, 'error');
    return true;
  };

  // Written feedback is replaced only after a second press. Text that came from
  // a button and was not edited is replaced straight away.
  const mayReplaceFeedback = (which: 'ai'|'plan'): boolean => {
    if (!feedback.trim() || feedback === lastAutoText.current || replaceArmed === which) { setReplaceArmed(''); return true; }
    setReplaceArmed(which);
    return false;
  };
  const setAutoFeedback = (text: string) => { lastAutoText.current = text; setFeedback(text); };

  // Empties the form for the next piece of work. The test and max points stay:
  // one test is graded across the whole class.
  const clearForm = () => {
    formVersion.current += 1;
    lastAutoText.current = ''; loadedDraftKey.current = '';
    setIsAbsent(false); setNotApplicable(false);
    setScoreListening(''); setScoreGrammar(''); setScoreReading(''); setScoreWriting(''); setScoreSpeaking('');
    setTeacherNotes(''); setFeedback(''); setReplaceArmed('');
    setBuilderNote(''); setBuilderOpen(false); setEmailFocus('auto');
  };

  const scoreKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const boxes = Array.from(scoreBoxes.current?.querySelectorAll<HTMLInputElement>('[data-score-box]') || []);
    const at = boxes.indexOf(e.currentTarget);
    if (at > -1 && at < boxes.length - 1) { boxes[at+1].focus(); boxes[at+1].select(); }
    else document.querySelector<HTMLTextAreaElement>('[data-feedback-box]')?.focus();
  };
  const [focusMode, setFocusMode] = useState(false);
  const [showProgressReport, setShowProgressReport] = useState(false);
  const [builderOpen, setBuilderOpen]       = useState(false);
  const [builderEditing, setBuilderEditing] = useState(false);
  const [builderUseOpening, setBuilderUseOpening] = useState(false); // the email already greets the student and shows the score
  const [builderUseClosing, setBuilderUseClosing] = useState(true);
  const [builderStrengths, setBuilderStrengths]   = useState<Set<string>>(new Set());
  const [builderTipsSel, setBuilderTipsSel]       = useState<Set<string>>(new Set());
  const [builderNote, setBuilderNote]             = useState('');
  const [builderGeneralSel, setBuilderGeneralSel] = useState<Set<string>>(new Set());
  const [builderVaryNonce, setBuilderVaryNonce]   = useState(0);
  const [builderConfirmReplace, setBuilderConfirmReplace] = useState(false);
  const [emailFocus, setEmailFocus] = useState('auto'); // 'auto' | skill key | 'none' — the "focus on next" line in the email
  const [builderExpanded, setBuilderExpanded]     = useState<Set<string>>(new Set());
  const [editingRecordId, setEditingRecordId]   = useState<string|null>(null);
  const [isUpdatingRecord, setIsUpdatingRecord] = useState(false);
  const [feedbackTips, setFeedbackTips] = useState<Record<string,string[]>>(() => {
    try { const r = localStorage.getItem(FEEDBACK_TIPS_KEY); if (r) return { ...DEFAULT_TIPS, ...JSON.parse(r) }; } catch {}
    return DEFAULT_TIPS;
  });
  useEffect(() => { fetchAllGrades(); }, []);
  // Changing term reloads the records and drops the current student, so nothing
  // from the previous term is left on screen against the new one.
  const firstTermRun = useRef(true);
  useEffect(() => {
    if (firstTermRun.current) { firstTermRun.current = false; return; }
    fetchAllGrades();
    setSelectedStudent(null);
    showToast(`Now showing ${termLabel}`, 'success');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [termLabel]);
  useEffect(() => {
    // Clear the previous student's marks whenever we switch students, so each
    // student starts with a clean score form. Assessment name / weight / max
    // points are intentionally KEPT — you grade the same test across the roster.
    // Keyed on the id: saving the profile replaces the student object, and that
    // must not wipe marks already typed.
    clearForm();
    setShowPrevRecords(false);
    setShowInsights(false);
    if (editingRecordId) setMaxPoints(DEFAULT_MAX[assessmentName] || '100'); // the edited record's max was only for that record
    setEditingRecordId(null);
    setIsEditingProfile(false);
    if (selectedStudent) { fetchStudentHistory(selectedStudent.id); setTimeout(focusFirstScore, 0); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStudent?.id]);

  // Keep typed marks as a draft when the page is closed or the portal is left.
  const keepRef = useRef<(quiet?:boolean)=>void>(()=>{});
  useEffect(() => {
    const keep = () => keepRef.current(true);
    window.addEventListener('pagehide', keep);
    return () => { window.removeEventListener('pagehide', keep); keep(); };
  }, []);

  const skipAutoDefaults = useRef(false);
  useEffect(() => { try { localStorage.setItem('ll_test', assessmentName); } catch {} }, [assessmentName]);
  useEffect(() => {
    if (skipAutoDefaults.current) { skipAutoDefaults.current = false; return; }
    if (DEFAULT_MAX[assessmentName]) setMaxPoints(DEFAULT_MAX[assessmentName]);
  }, [assessmentName]);

  const gradingFilteredStudents = useMemo(() => students.filter(s => {
    // Active views show non-archived students; the Archived view shows only archived ones.
    // (Students with no is_archived value yet are treated as active.)
    const matchesArchive = gradingRosterMode==='archived' ? s.is_archived===true : s.is_archived!==true;
    const ms = (s.full_name||'').toLowerCase().includes(gradingSearchQuery.toLowerCase()) || (s.email||'').toLowerCase().includes(gradingSearchQuery.toLowerCase());
    return matchesArchive && ms && (gradingFilterLevel==='All Levels'||s.course_level===gradingFilterLevel) && (gradingFilterTime==='All Times'||s.class_time===gradingFilterTime);
  }), [students, gradingSearchQuery, gradingFilterLevel, gradingFilterTime, gradingRosterMode]);

  // Focus mode: full-width single-student workspace with directory hidden.
  const focused = focusMode && !!selectedStudent;
  const gradingIdx = selectedStudent ? gradingFilteredStudents.findIndex(s=>s.id===selectedStudent.id) : -1;
  // Changes to a saved record are not kept as a draft, so leaving them asks first.
  const [leaveAction, setLeaveAction] = useState<(()=>void)|null>(null);
  const editBaseline = useRef('');
  const formNow = JSON.stringify([maxPoints, isAbsent, notApplicable, ...scoreFields.map(f=>f.value), feedback]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { editBaseline.current = formNow; }, [editingRecordId]);
  const hasUnsavedEdits = !!editingRecordId && formNow !== editBaseline.current;
  const guardLeave = (go:()=>void) => { if (!!editingRecordId && formNow !== editBaseline.current) setLeaveAction(() => go); else go(); };
  useEffect(() => {
    if (!hasUnsavedEdits) return;
    const ask = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [hasUnsavedEdits]);

  // Every move to another student goes through here, so typed marks are kept.
  const selectStudent = (next: any|null, test?: string) => guardLeave(() => {
    if (next?.id !== selectedStudent?.id) { keepUnsavedMarks(); setSelectedStudent(next); }
    if (test) { if (editingRecordId && next?.id === selectedStudent?.id) cancelEdit(); setAssessmentName(test); }
  });
  const goPrevStudent = () => { if (gradingIdx>0) selectStudent(gradingFilteredStudents[gradingIdx-1]); };
  const goNextStudent = () => { if (gradingIdx>=0 && gradingIdx<gradingFilteredStudents.length-1) selectStudent(gradingFilteredStudents[gradingIdx+1]); };

  // Who already has a record for the test being graded (not just any test).
  const doneIds = useMemo(() => new Set(allGrades.filter(g=>g.assessment_name===assessmentName).map(g=>g.user_id)), [allGrades, assessmentName]);
  const doneCount = gradingFilteredStudents.filter(s=>doneIds.has(s.id)).length;
  // Saved for this test but not emailed, or edited since the email went.
  const mailState = useMemo(() => {
    const m: Record<string,'unsent'|'edited'> = {};
    allGrades.forEach(g => {
      if (g.assessment_name !== assessmentName) return;
      try { const p = JSON.parse(g.score)||{}; if (p.notApplicable) return; if (p.emailed === false) m[g.user_id] = 'unsent'; else if (p.editedSinceEmail) m[g.user_id] = 'edited'; } catch {}
    });
    return m;
  }, [allGrades, assessmentName]);
  const unsentCount = gradingFilteredStudents.filter(s=>mailState[s.id]).length;

  // The next student in the list, in order and wrapping round, with no record for
  // this test. Follows the level, time and search filters.
  const nextToGrade = (): any|null => {
    const list = gradingFilteredStudents;
    for (let k = 1; k <= list.length; k++) {
      const st = list[(gradingIdx + k + list.length) % list.length];
      if (st && st.id !== selectedStudent?.id && !doneIds.has(st.id)) return st;
    }
    return null;
  };
  const goNextToGrade = () => {
    const next = nextToGrade();
    if (next) selectStudent(next);
    else showToast(`Everyone else in this list has a ${assessmentName} record.`, 'success');
  };

  // Weight-independent performance trend for the currently selected student.
  const insights = useMemo(() => computeInsights(studentHistory), [studentHistory]);

  // Same trend, but including the test currently being drafted — used for the email
  // and its preview so the student sees their record *after* this grade.
  const projectedInsights = useMemo(() => {
    if (!selectedStudent) return null;
    const nothingTyped = !isAbsent && scoreFields.every(f => f.value === '');
    const tp = isAbsent ? 0 : calculateTotals().totalPoints;
    const score = JSON.stringify({ maxPoints, isAbsent, notApplicable, listening:Number(scoreListening)||0, grammar:Number(scoreGrammar)||0, ...gvSplit(), reading:Number(scoreReading)||0, writing:Number(scoreWriting)||0, speaking:Number(scoreSpeaking)||0, totalPoints: tp });
    // Editing a saved record: use the marks on screen in place of the saved ones.
    if (editingRecordId) return computeInsights(upToTest(studentHistory, assessmentName).map((h:any) => h.id === editingRecordId ? { ...h, score } : h));
    if (notApplicable || nothingTyped) return computeInsights(upToTest(studentHistory, assessmentName));
    if (studentHistory.some((h:any)=>h.assessment_name===assessmentName)) return computeInsights(upToTest(studentHistory, assessmentName));
    const synthetic = { assessment_name: assessmentName, date_recorded: new Date().toISOString(), score };
    return computeInsights([synthetic, ...upToTest(studentHistory, assessmentName)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStudent, studentHistory, assessmentName, maxPoints, isAbsent, notApplicable, editingRecordId, scoreListening, scoreGrammar, scoreGram, scoreVocab, legacyGV, scoreReading, scoreWriting, scoreSpeaking]);

  // Term-at-a-glance: each test's status + the cumulative grade so far.
  // Grade so far = earned weight of tests taken / weight of tests taken (N/A excluded) × 100.
  // Absent counts as 0 earned but fills its slice of the denominator; N/A drops out entirely.
  // Weights come from the policy for this term, not from the stored record, and
  // formative tests (0%) are shown but never move the grade. With only formative
  // tests taken, there is no grade yet (standing is null).
  const termSummary = useMemo(() => {
    const CANON = ['First Test','Midterm','Third Test','Final Test'];
    const tests = CANON.map(name => {
      const weight = weightFor(termLabel, name);
      const formativeTest = isFormative(termLabel, name);
      const rec = studentHistory.find((h:any)=>h.assessment_name===name);
      if (!rec) return { name, status:'pending' as const, weight, formative: formativeTest };
      let p:any={}; try{p=JSON.parse(rec.score)||{};}catch{}
      if (p.notApplicable) return { name, status:'na' as const, weight, formative: formativeTest };
      const maxP = Number(p.maxPoints)||0;
      const totalP = Number(p.totalPoints)||0;
      const earnedWeight = earnedFor(weight, totalP, maxP, !!p.isAbsent);
      const mastery = p.isAbsent ? 0 : (maxP? (totalP/maxP)*100 : 0);
      return { name, status: (p.isAbsent?'absent':'graded') as 'absent'|'graded', weight, formative: formativeTest, mastery, earnedWeight };
    });
    const taken = tests.filter((t:any)=>t.status==='graded'||t.status==='absent');
    const assessedWeight = taken.reduce((s:number,t:any)=>s+(t.weight||0),0);
    const earnedSum = taken.reduce((s:number,t:any)=>s+(t.earnedWeight||0),0);
    const standing = assessedWeight>0 ? (earnedSum/assessedWeight)*100 : null;
    const allDone = tests.filter((t:any)=>t.status!=='na').every((t:any)=>t.status!=='pending') && taken.length>0;
    return { tests, takenCount: taken.length, assessedWeight, earnedSum, standing, allDone };
  }, [studentHistory, termLabel]);

  // Strength/focus for the Quick feedback builder, based ONLY on the test currently
  // being graded (not the trend) — feedback should reflect how they did this time.
  const currentTestSignal = useMemo(() => {
    if (!selectedStudent || isAbsent || notApplicable) return null;
    const per = Number(maxPoints) / 5;
    if (!per) return null;
    const raws: any = { listening: scoreListening, grammar: scoreGrammar, reading: scoreReading, writing: scoreWriting, speaking: scoreSpeaking };
    // Grammar & Vocab is judged by its weak half when one half is below 70 and
    // the other is not — 10/10 vocabulary cannot hide 4/10 grammar.
    const halfPct = (v:string) => Math.round(((Number(v)||0) / (per/2)) * 100);
    const gp = halfPct(scoreGram), vp = halfPct(scoreVocab);
    const weakHalf = legacyGV !== null || (scoreGram === '' && scoreVocab === '') ? null
      : gp < 70 && vp >= 70 ? 'grammar' : vp < 70 && gp >= 70 ? 'vocabulary' : null;
    const skills = INSIGHT_SKILLS.map(sk => {
      const pct = Math.round(((Number(raws[sk.key])||0) / per) * 100);
      if (sk.key !== 'grammar' || !weakHalf) return { ...sk, pct };
      return { ...sk, pct: weakHalf === 'grammar' ? gp : vp, lowReason: `${weakHalf} low this test` };
    });
    if (!skills.some(s => s.pct > 0)) return null; // no scores entered yet
    const strongKeys = new Set(skills.filter(s => s.pct >= 80).map(s => s.key));
    const low = skills.filter(s => s.pct < 70);
    const focusKeys = new Set<string>();
    if (low.length) low.forEach(s => focusKeys.add(s.key));
    else { const weakest = skills.reduce((m,s)=>s.pct<m.pct?s:m, skills[0]); if (weakest.pct < 80) focusKeys.add(weakest.key); }
    return { skills, strongKeys, focusKeys };
  }, [selectedStudent, isAbsent, notApplicable, maxPoints, scoreListening, scoreGrammar, scoreGram, scoreVocab, legacyGV, scoreReading, scoreWriting, scoreSpeaking]);

  // Reasoned Strength/Focus flags for the builder rows — blends the current
  // test with the term trend so the badge can say WHY a skill needs attention.
  const builderFlags = useMemo(() => computeFocusFlags(currentTestSignal, projectedInsights), [currentTestSignal, projectedInsights]);

  // Records as Previous records shows them, with the weight each test has under
  // the policy for its term. Older records still store the old weight.
  const displayRecords = useMemo(() => studentHistory.map((h:any) => {
    try {
      const p = JSON.parse(h.score);
      if (!p || typeof p !== 'object' || !('listening' in p) || p.notApplicable) return h;
      const pol = policyOf(h, p);
      return { ...h, score: JSON.stringify({ ...p, weight: String(pol.weight), earnedWeight: pol.earned }) };
    } catch { return h; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [studentHistory]);

  const formatScoreDisplay = (score: any): string => {
    try {
      const parsed = typeof score === 'string' ? JSON.parse(score) : score;
      if (typeof parsed === 'object' && parsed !== null && 'listening' in parsed) {
        const pps = Number(parsed.maxPoints) / 5;
        if (parsed.notApplicable) {
          return `Status: NOT APPLICABLE — excluded from grade & trend\nThis test did not apply to the student (enrolled later).`;
        }
        if (parsed.isAbsent) {
          return `Weight: ${parsed.weight}%\nMax Points: ${parsed.maxPoints}\nStatus: ABSENT (0%)\nEarned Weight Contribution: 0.0% / ${parsed.weight}%`;
        }
        return `Weight: ${parsed.weight}%\nMax Points: ${parsed.maxPoints}\nTotal Raw Score: ${parsed.totalPoints}/${parsed.maxPoints}\nEarned Weight Contribution: ${Number(parsed.earnedWeight).toFixed(1)}% / ${parsed.weight}%\n\nSkill Breakdown:\nListening: ${parsed.listening||0}/${pps}\nGrammar & Vocab: ${parsed.grammar||0}/${pps}\nReading: ${parsed.reading||0}/${pps}\nWriting: ${parsed.writing||0}/${pps}\nSpeaking: ${parsed.speaking||0}/${pps}`;
      }
    } catch {}
    // Fallback: return as-is for old plain-text records
    return typeof score === 'string' ? score : JSON.stringify(score);
  };

  // ── Fetchers ──────────────────────────────────────────────────────────────
  const fetchAllGrades = async () => {
    const term = termLabel;
    setAllGrades([]);
    try {
      const supabase = getSupabaseClient((await getToken({template:'supabase'}))||'');
      const {data,error} = await supabase.from('student_grades').select('*').eq('term',term).order('created_at',{ascending:false});
      if (error) throw error;
      if (termRef.current === term) setAllGrades(data||[]);
    } catch (err) {
      console.error('fetchAllGrades error:', err);
      showToast(`Could not load the grades for ${term}. Refresh the page.`, 'error');
    }
  };
  const fetchStudentHistory = async (id:string) => {
    const key = `${termLabel}|${id}`;
    setHistoryErrorKey('');
    setHistoryStore({key:'',rows:[]});
    try {
      const supabase = getSupabaseClient((await getToken({template:'supabase'}))||'');
      const {data,error} = await supabase.from('student_grades').select('*').eq('user_id',id).eq('term',termLabel).order('created_at',{ascending:false});
      if (error) throw error;
      if (historyKeyRef.current === key) setHistoryStore({key,rows:data||[]}); // ignore a reply for a student no longer on screen
    } catch (err) {
      console.error('fetchStudentHistory error:', err);
      if (historyKeyRef.current !== key) return;
      setHistoryErrorKey(key);
      showToast("Could not load this student's records.", 'error');
    }
  };

  // ── Draft management (localStorage only) ──────────────────────────────────
  const makeDraftKey = (sid:string, aName:string) => `ll_draft_${termLabel}_${sid}_${aName}`;
  const readDraft = (key:string): any => { try { return JSON.parse(localStorage.getItem(key)||'null'); } catch { return null; } };

  // Writes the form to this student's draft. If an earlier draft exists and was
  // not restored first, boxes left empty keep the earlier marks, so typing one
  // new mark cannot erase the others.
  const writeDraft = (): boolean => {
    const key = makeDraftKey(selectedStudent.id, assessmentName);
    const draft: any = { maxPoints, isAbsent, notApplicable, scoreListening, scoreGram, scoreVocab, legacyGV, scoreReading, scoreWriting, scoreSpeaking, teacherNotes, builderNote, feedback };
    const old = readDraft(key);
    if (old && loadedDraftKey.current !== key) {
      ['scoreListening','scoreReading','scoreWriting','scoreSpeaking','teacherNotes','builderNote','feedback'].forEach(k => { if (!draft[k]) draft[k] = old[k] || ''; });
      if (!scoreGram && !scoreVocab && legacyGV === null) {
        draft.scoreGram = old.scoreGram || ''; draft.scoreVocab = old.scoreVocab || '';
        draft.legacyGV = old.legacyGV ?? (old.scoreGram == null && old.scoreVocab == null && old.scoreGrammar ? old.scoreGrammar : null);
      } else if (legacyGV === null) {
        draft.scoreGram = scoreGram || old.scoreGram || ''; draft.scoreVocab = scoreVocab || old.scoreVocab || '';
      }
    }
    draft.scoreGrammar = draft.legacyGV !== null ? draft.legacyGV
      : (draft.scoreGram === '' && draft.scoreVocab === '') ? '' : String((Number(draft.scoreGram)||0) + (Number(draft.scoreVocab)||0));
    if (old) { const { savedAt: _s, ...rest } = old; if (JSON.stringify(rest) === JSON.stringify(draft)) return true; } // nothing new
    try { localStorage.setItem(key, JSON.stringify({ ...draft, savedAt: new Date().toISOString() })); }
    catch { showToast('This browser could not save the draft.', 'error'); return false; }
    bumpDraft();
    return true;
  };

  const handleSaveDraft = () => {
    if (!selectedStudent || !writeDraft()) return;
    loadedDraftKey.current = makeDraftKey(selectedStudent.id, assessmentName);
    showToast(`Scores saved for ${selectedStudent.full_name}!`, 'success');
  };

  // Called when leaving a student. Anything typed but not saved becomes a draft.
  const keepUnsavedMarks = (quiet?: boolean) => {
    if (!selectedStudent || editingRecordId || hasBeenGraded) return;
    if (![...scoreFields.map(f=>f.value), teacherNotes, builderNote, feedback].some(v => v.trim())) return;
    const before = localStorage.getItem(makeDraftKey(selectedStudent.id, assessmentName));
    if (!writeDraft() || quiet || isSubmitting) return;
    if (localStorage.getItem(makeDraftKey(selectedStudent.id, assessmentName)) !== before) showToast(`Unsaved marks for ${selectedStudent.full_name} kept as a draft.`, 'success');
  };

  const handleLoadDraft = (draft:any) => {
    if (!selectedStudent) return;
    if (draft.maxPoints) setMaxPoints(String(draft.maxPoints));
    setIsAbsent(draft.isAbsent || false);
    setNotApplicable(draft.notApplicable || false);
    setScoreListening(draft.scoreListening || '');
    if (draft.scoreGram != null || draft.scoreVocab != null) {
      setLegacyGV(draft.legacyGV ?? null);
      setScoreGram(draft.scoreGram || ''); setScoreVocab(draft.scoreVocab || '');
    } else setScoreGrammar(draft.scoreGrammar || ''); // draft saved before the split
    setScoreReading(draft.scoreReading   || '');
    setScoreWriting(draft.scoreWriting   || '');
    setScoreSpeaking(draft.scoreSpeaking || '');
    setTeacherNotes(draft.teacherNotes   || '');
    setBuilderNote(draft.builderNote     || '');
    if (draft.feedback) setFeedback(draft.feedback);
    loadedDraftKey.current = makeDraftKey(selectedStudent.id, assessmentName);
    showToast('Draft scores loaded!', 'success');
  };

  const handleDiscardDraft = () => {
    if (!selectedStudent) return;
    localStorage.removeItem(makeDraftKey(selectedStudent.id, assessmentName));
    loadedDraftKey.current = '';
    bumpDraft();
    showToast('Draft discarded.', 'success');
  };

  // Clears ONLY the draft for the test that was just recorded. It used to clear
  // all four, so marking First Test N/A (or saving any test) silently wiped the
  // saved draft for a different test, e.g. the Final.
  const clearDraftAfterSubmit = () => {
    if (!selectedStudent) return;
    localStorage.removeItem(makeDraftKey(selectedStudent.id, assessmentName));
    bumpDraft();
  };

  // ── Add a student ─────────────────────────────────────────────────────────
  const handleAddStudentToRoster = async () => {
    if (isAddingStudent) return;
    if (!manualName.trim()||!manualEmail.trim()){showToast('Please enter Name and Email.','error');return;}
    setIsAddingStudent(true);
    try {
      const supabase = getSupabaseClient((await getToken({template:'supabase'}))||'');
      const {data,error} = await supabase.from('profiles').insert([{id:crypto.randomUUID(),full_name:manualName.trim(),email:manualEmail.trim(),is_admin:false,is_manual:true,course_level:manualLevel,class_time:manualTime}]).select().single();
      if (error) throw error;
      showToast(`${manualName} added!`,'success');
      setStudents(prev=>[...prev,data].sort((a,b)=>(a.full_name||'').localeCompare(b.full_name||'')));
      setGradingRosterMode('directory'); setManualName(''); setManualEmail('');
    } catch {showToast('Failed to add student.','error');} finally {setIsAddingStudent(false);}
  };

  // ── Archive / Restore (non-destructive; hides from Grading Portal only) ─────
  // Optimistic: we flip is_archived in local state immediately, then persist.
  // If the DB write fails, we revert the local change so the UI stays honest.
  const handleArchiveStudent = async (id:string, name:string) => {
    if (selectedStudent?.id===id) { keepUnsavedMarks(); setSelectedStudent(null); } // archived student leaves the active list
    setStudents(prev=>prev.map(s=>s.id===id?{...s,is_archived:true}:s));
    try {
      const supabase = getSupabaseClient((await getToken({template:'supabase'}))||'');
      const {data,error} = await supabase.from('profiles').update({is_archived:true}).eq('id',id).select('id');
      if (error || !data?.length) throw error || new Error('Nothing was updated');
      showToast(`${name} archived.`,'success');
    } catch {
      setStudents(prev=>prev.map(s=>s.id===id?{...s,is_archived:false}:s)); // revert
      showToast('Failed to archive student.','error');
    }
  };

  const handleRestoreStudent = async (id:string, name:string) => {
    setStudents(prev=>prev.map(s=>s.id===id?{...s,is_archived:false}:s));
    try {
      const supabase = getSupabaseClient((await getToken({template:'supabase'}))||'');
      const {data,error} = await supabase.from('profiles').update({is_archived:false}).eq('id',id).select('id');
      if (error || !data?.length) throw error || new Error('Nothing was updated');
      showToast(`${name} restored to active.`,'success');
    } catch {
      setStudents(prev=>prev.map(s=>s.id===id?{...s,is_archived:true}:s)); // revert
      showToast('Failed to restore student.','error');
    }
  };

  const handleOpenProfileEditor = () => {
    if (!selectedStudent) return;
    setEditProfileName(selectedStudent.full_name||''); setEditProfileEmail(selectedStudent.email||'');
    setEditProfileLevel(selectedStudent.course_level||'Level 1'); setEditProfileTime(selectedStudent.class_time||'Morning Class');
    setIsEditingProfile(true);
  };

  const handleSaveProfileUpdate = async () => {
    if (!selectedStudent||!editProfileName.trim()||!editProfileEmail.trim()){showToast('Name and Email required.','error');return;}
    setIsSavingProfile(true);
    try {
      const supabase = getSupabaseClient((await getToken({template:'supabase'}))||'');
      const {data,error} = await supabase.from('profiles').update({full_name:editProfileName.trim(),email:editProfileEmail.trim(),course_level:editProfileLevel,class_time:editProfileTime}).eq('id',selectedStudent.id).select().single();
      if (error) throw error;
      setStudents(prev=>prev.map(s=>s.id===data.id?data:s)); setSelectedStudent((cur:any)=>cur?.id===data.id?data:cur); setIsEditingProfile(false);
      showToast('Profile updated.','success');
    } catch {showToast('Failed to update.','error');} finally {setIsSavingProfile(false);}
  };

  // ── Record management ─────────────────────────────────────────────────────
  // CHANGE 1: No more window.confirm — triggers the custom modal instead
  const handleDeleteRecord = (recordId:string) => {
    setDeleteTarget({type:'record', id:recordId});
  };

  // Loads a saved record back into the main grading panel so it can be edited
  // with the full tools (score fields, Quick builder, AI). Saving updates it.
  const loadRecordToForm = (rec:any) => guardLeave(() => {
    keepUnsavedMarks(); // marks typed for another test are not lost
    let p:any={}; try{p=JSON.parse(rec.score)||{};}catch{}
    clearForm();
    if (rec.assessment_name !== assessmentName) skipAutoDefaults.current = true;
    setAssessmentName(rec.assessment_name);
    setMaxPoints(String(p.maxPoints??'50'));
    setIsAbsent(!!p.isAbsent);
    setNotApplicable(!!p.notApplicable);
    setScoreListening(p.notApplicable||p.isAbsent?'':String(p.listening??''));
    if (p.notApplicable || p.isAbsent) setScoreGrammar('');
    else if (p.grammarOnly != null || p.vocab != null) { setLegacyGV(null); setScoreGram(String(p.grammarOnly ?? '')); setScoreVocab(String(p.vocab ?? '')); }
    else setScoreGrammar(String(p.grammar ?? '')); // saved before the split: edit the combined mark
    setScoreReading(p.notApplicable||p.isAbsent?'':String(p.reading??''));
    setScoreWriting(p.notApplicable||p.isAbsent?'':String(p.writing??''));
    setScoreSpeaking(p.notApplicable||p.isAbsent?'':String(p.speaking??''));
    setFeedback(rec.feedback||'');
    setEditingRecordId(rec.id);
    if (typeof window!=='undefined') window.scrollTo({top:0,behavior:'smooth'});
  });
  const cancelEdit = () => {
    setEditingRecordId(null);
    setMaxPoints(DEFAULT_MAX[assessmentName] || '100');
    clearForm();
  };

  // The marks on screen as the JSON stored in student_grades.score.
  const buildScoreJson = (emailed?: boolean, editedSinceEmail?: boolean): string => {
    const zeros = { listening:0, grammar:0, reading:0, writing:0, speaking:0, totalPoints:0, earnedWeight:0 };
    if (notApplicable) return JSON.stringify({ weight: assessmentWeight, maxPoints, notApplicable: true, isAbsent: false, emailed, ...zeros });
    if (isAbsent)      return JSON.stringify({ weight: assessmentWeight, maxPoints, isAbsent: true, emailed, editedSinceEmail, ...zeros });
    const { totalPoints, earnedWeight } = calculateTotals();
    return JSON.stringify({ weight: assessmentWeight, maxPoints, isAbsent: false, emailed, editedSinceEmail, listening: Number(scoreListening)||0, grammar: Number(scoreGrammar)||0, ...gvSplit(), reading: Number(scoreReading)||0, writing: Number(scoreWriting)||0, speaking: Number(scoreSpeaking)||0, totalPoints, earnedWeight });
  };

  // Saves edits from the main form back onto the existing record (keeps its
  // emailed/unsent state). No email is sent here — use Send afterward if needed.
  const handleSaveRecordUpdate = async (recordId:string) => {
    if (isUpdatingRecord || cannotSave()) return;
    const version = formVersion.current;
    setIsUpdatingRecord(true);
    try {
      const supabase = getSupabaseClient((await getToken({template:'supabase'}))||'');
      const prev = studentHistory.find(h=>h.id===recordId);
      let pPrev:any={}; try{pPrev=JSON.parse(prev?.score||'{}')||{};}catch{}
      // Preserve sent/unsent. Old records have no flag and were emailed; a
      // "not applicable" record has no flag because it never was.
      const wasEmailed = pPrev.notApplicable ? pPrev.emailed === true : pPrev.emailed !== false;
      // The student holds the emailed version. If this edit changes it, say so
      // until it is sent again.
      const now = JSON.parse(buildScoreJson());
      const changed = feedback !== (prev?.feedback||'') || !!now.isAbsent !== !!pPrev.isAbsent
        || ['maxPoints','listening','grammar','grammarOnly','vocab','reading','writing','speaking'].some(k => (Number(now[k])||0) !== (Number(pPrev[k])||0));
      const scoreJson = buildScoreJson(wasEmailed, wasEmailed && (changed || !!pPrev.editedSinceEmail) ? true : undefined);
      const {data,error} = await supabase.from('student_grades').update({score:scoreJson,feedback}).eq('id',recordId).select().single();
      if (error) throw error;
      setAllGrades(prev=>prev.map(g=>g.id===recordId?data:g)); setStudentHistory(prev=>prev.map(g=>g.id===recordId?data:g));
      if (formVersion.current === version) cancelEdit(); // still on this record
      showToast(wasEmailed && changed && !notApplicable ? 'Record updated. The student still has the earlier email.' : 'Record updated.','success');
    } catch {showToast('Failed to update.','error');} finally {setIsUpdatingRecord(false);}
  };

  // ── Feedback plan ─────────────────────────────────────────────────────────
  // The plan for the student on screen: which skill is weakest, which lessons
  // are suggested, and the email that would be written.
  const feedbackPlan = useMemo(() => {
    if (!selectedStudent) return null;
    const mp = Number(maxPoints) || 0;
    if (!mp) return null;
    return buildFeedback({
      studentName: selectedStudent.full_name,
      assessmentName,
      maxPoints: mp,
      earnedWeight: (() => { const t = calculateTotals(); return Number(t?.earnedWeight) || 0; })(),
      formative,
      scores: {
        listening: Number(scoreListening)||0, grammar: Number(scoreGrammar)||0, ...gvSplit(),
        reading: Number(scoreReading)||0, writing: Number(scoreWriting)||0,
        speaking: Number(scoreSpeaking)||0,
      },
      lessonsBySkill: lessonMap,
      // The student's most recent earlier test this term, for the improvement
      // line. studentHistory is already term-scoped and newest first.
      previous: (() => {
        const order = ['First Test','Midterm','Third Test','Final Test'];
        const here = order.indexOf(assessmentName);
        const earlier = (studentHistory||[])
          .filter((h:any)=>{ const i = order.indexOf(h.assessment_name); return i > -1 && (here === -1 || i < here); })
          .sort((a:any,b:any)=>order.indexOf(b.assessment_name)-order.indexOf(a.assessment_name))[0];
        if (!earlier) return null;
        let p:any={}; try{ p = JSON.parse(earlier.score)||{}; }catch{ return null; }
        if (p.isAbsent || p.notApplicable || !p.maxPoints) return null;
        return {
          assessmentName: earlier.assessment_name,
          maxPoints: Number(p.maxPoints)||0,
          scores: {
            listening:Number(p.listening)||0, grammar:Number(p.grammar)||0, ...splitOf(p),
            reading:Number(p.reading)||0, writing:Number(p.writing)||0, speaking:Number(p.speaking)||0,
          },
        };
      })(),
      selectedLessons: tickedLessons,
      focusAreas,
      absent: isAbsent,
      notApplicable,
      teacherNote: null,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStudent, assessmentName, maxPoints, scoreListening, scoreGrammar, scoreGram, scoreVocab, legacyGV, scoreReading,
      scoreWriting, scoreSpeaking, lessonMap, tickedLessons, focusAreas, isAbsent, notApplicable, studentHistory, formative]);


  const getFormattedScores = () => {
    const {totalPoints,earnedWeight} = calculateTotals();
    const pps = Number(maxPoints)/5;
    if (formative) {
      if (isAbsent) return `Formative assessment (feedback only, does not count toward the term grade)\nMax Points: ${maxPoints}\nStatus: ABSENT`;
      return `Formative assessment (feedback only, does not count toward the term grade)\nMax Points: ${maxPoints}\nTotal Raw Score: ${totalPoints}/${maxPoints}\n\nSkill Breakdown:\nListening: ${scoreListening||0}/${pps}\nGrammar & Vocab: ${scoreGrammar||0}/${pps}${legacyGV===null?` (Grammar ${scoreGram||0}/${pps/2}, Vocabulary ${scoreVocab||0}/${pps/2})`:''}\nReading: ${scoreReading||0}/${pps}\nWriting: ${scoreWriting||0}/${pps}\nSpeaking: ${scoreSpeaking||0}/${pps}`;
    }
    if (isAbsent) return `Weight: ${assessmentWeight}%\nMax Points: ${maxPoints}\nStatus: ABSENT (0%)\nEarned Weight Contribution: 0.0% / ${assessmentWeight}%`;
    return `Weight: ${assessmentWeight}%\nMax Points: ${maxPoints}\nTotal Raw Score: ${totalPoints}/${maxPoints}\nEarned Weight Contribution: ${earnedWeight.toFixed(1)}% / ${assessmentWeight}%\n\nSkill Breakdown:\nListening: ${scoreListening||0}/${pps}\nGrammar & Vocab: ${scoreGrammar||0}/${pps}${legacyGV===null?` (Grammar ${scoreGram||0}/${pps/2}, Vocabulary ${scoreVocab||0}/${pps/2})`:''}\nReading: ${scoreReading||0}/${pps}\nWriting: ${scoreWriting||0}/${pps}\nSpeaking: ${scoreSpeaking||0}/${pps}`;
  };

  const handleGenerateFeedback = async () => {
    if (!selectedStudent) return;
    const why = isAbsent || notApplicable ? 'There are no marks to write about.' : marksProblem();
    if (why) { showToast(why, 'error'); return; }
    if (!mayReplaceFeedback('ai')) return;
    const version = formVersion.current, test = assessmentName, textBefore = feedback, who = selectedStudent.full_name;
    setIsGenerating(true);
    try {
      const pm = "Please vary vocabulary and structure. Do not use 'I was particularly impressed'. Be specific about scores.";
      const draft = await generateStudentFeedback(greetingName(selectedStudent.full_name), assessmentName, getFormattedScores(), teacherNotes+'\n\n'+pm+insightsForAI(projectedInsights, assessmentName === 'Final Test'));
      if (formVersion.current !== version || testRef.current !== test) {
        // The teacher moved on while the AI was writing: this text is not for the form now on screen.
        showToast(`The AI draft for ${who} was not used because you moved on.`, 'error');
      } else if (feedbackRef.current !== textBefore) {
        showToast('You typed feedback while the AI was writing, so yours was kept.', 'error');
      } else if (draft && String(draft).trim()) {
        setAutoFeedback(draft);
      } else {
        showToast('AI could not generate feedback right now. Please try again.', 'error');
      }
    } catch (err) {
      console.error('handleGenerateFeedback error:', err);
      showToast('AI feedback failed. Please try again.', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  // ── Quick feedback builder ──
  const saveFeedbackTips = (next: Record<string,string[]>) => {
    setFeedbackTips(next);
    try { localStorage.setItem(FEEDBACK_TIPS_KEY, JSON.stringify(next)); } catch {}
  };
  const openBuilder = () => {
    const sig = currentTestSignal;
    setBuilderStrengths(new Set(sig ? [...sig.strongKeys] : []));
    const amber = Object.entries(builderFlags).filter(([,f]:any)=>f.tone==='amber').map(([k])=>k);
    setBuilderExpanded(new Set(amber.length ? amber : (sig ? [...sig.focusKeys] : [])));
    setBuilderTipsSel(new Set()); // the personal note stays: it may come from a draft
    setBuilderGeneralSel(new Set());
    setBuilderConfirmReplace(false);
    setBuilderUseOpening(false);
    setBuilderUseClosing(true);
    setBuilderEditing(false);
    setBuilderOpen(true);
  };
  const buildFeedbackText = () => {
    // Guard: never silently wipe feedback the teacher already wrote or edited.
    // First press arms the confirmation; the button relabels itself; second
    // press replaces. Any other builder action disarms it.
    if (builderUseOpening) { const why = marksProblem(); if (why) { showToast(why, 'error'); return; } }
    if (feedback.trim() && feedback !== lastAutoText.current && !builderConfirmReplace) { setBuilderConfirmReplace(true); return; }
    setBuilderConfirmReplace(false);
    const parts: string[] = [];
    const first = greetingName(selectedStudent?.full_name||''); // the same name the email uses
    const { totalPoints } = calculateTotals();
    const listJoin = (arr:string[]) => arr.length===1 ? arr[0] : arr.length===2 ? arr.join(' and ') : arr.slice(0,-1).join(', ')+', and '+arr[arr.length-1];
    const seed = `${selectedStudent?.id||''}|${assessmentName}|${builderVaryNonce}`;

    if (builderUseOpening && isAbsent) {
      parts.push(`Hi ${first}, you were absent for the ${assessmentName}.`);
    } else if (builderUseOpening) {
      const tpl = seededPick(feedbackTips['_openers']||[], seed+'|open') || 'Hi {name}, you scored {score} on your {test}.';
      parts.push(tpl.split('{name}').join(first).split('{score}').join(`${totalPoints}/${maxPoints}`).split('{test}').join(assessmentName));
    }

    const praised = INSIGHT_SKILLS.filter(s=>builderStrengths.has(s.key));
    const praiseLine = builderPraiseText(praised, projectedInsights, seed);
    if (praiseLine) parts.push(praiseLine);

    const note = builderNote.trim();
    if (note) parts.push(/[.!?]$/.test(note) ? note : note + '.');

    (feedbackTips['_general']||[]).filter(g=>builderGeneralSel.has(g)).forEach(g=>parts.push(g));

    const groups = INSIGHT_SKILLS
      .map(sk => ({ label: sk.key==='grammar' ? 'grammar and vocabulary' : sk.label.toLowerCase(), tips: (feedbackTips[sk.key]||[]).filter(t=>builderTipsSel.has(`${sk.key}::${t}`)) }))
      .filter(g => g.tips.length);
    if (groups.length === 1) {
      parts.push(`To keep improving your ${groups[0].label}, ${listJoin(groups[0].tips)}.`);
    } else if (groups.length > 1) {
      const clauses = groups.map(g => `for ${g.label}, ${listJoin(g.tips)}`);
      parts.push(`Going forward, here are a few things to focus on: ${clauses.slice(0,-1).join('; ')}; and ${clauses[clauses.length-1]}.`);
    }

    if (builderUseClosing) {
      const bank = assessmentName === 'Final Test' ? (feedbackTips['_closersFinal']||[]) : (feedbackTips['_closers']||[]);
      parts.push(seededPick(bank, seed+'|close') || `Keep up the good work, and let me know if you'd like extra practice on any of this.`);
    }
    setAutoFeedback(parts.join(' '));
    setBuilderOpen(false);
  };
  const toggleSet = (setter:any, value:string) => setter((prev:Set<string>)=>{ const n=new Set(prev); n.has(value)?n.delete(value):n.add(value); return n; });
  const removeTip = (skill:string, i:number) => saveFeedbackTips({...feedbackTips,[skill]:(feedbackTips[skill]||[]).filter((_,j)=>j!==i)});
  const resetTips = () => saveFeedbackTips({...DEFAULT_TIPS});
  const editTip   = (skill:string, i:number, text:string) => { const arr=[...(feedbackTips[skill]||[])]; arr[i]=text; saveFeedbackTips({...feedbackTips,[skill]:arr}); };
  const addTip    = (skill:string) => saveFeedbackTips({...feedbackTips,[skill]:[...(feedbackTips[skill]||[]),'']});

  // Adds one record for the student and test on screen. Returns it, or null after
  // showing the error.
  const insertGrade = async (supabase:any, scoreJson:string, feedbackText:string): Promise<any|null> => {
    const {data:inserted,error} = await supabase.from('student_grades').insert([{user_id:selectedStudent.id,term:termLabel,assessment_name:assessmentName,score:scoreJson,feedback:feedbackText,date_recorded:new Date().toISOString()}]).select().single();
    if (error?.code === '23505') { // the database allows one record per student, term and test
      showToast(`${selectedStudent.full_name} already has a ${assessmentName} record. It has been loaded.`,'error');
      fetchStudentHistory(selectedStudent.id);
      return null;
    }
    if (error || !inserted) { showToast(`DB Error: ${error?.message||'the record was not saved'}`,'error'); return null; }
    if (termRef.current === termLabel) setAllGrades(prev=>[inserted,...prev]);
    setStudentHistory(prev=>[inserted,...prev], historyKey);
    clearDraftAfterSubmit();
    return inserted;
  };

  // Sends through the send-email function. When it refuses, its own reason is
  // passed on instead of "non-2xx status code".
  const sendResultEmail = async (supabase:any, subject:string, html:string, text:string) => {
    const { error } = await supabase.functions.invoke('send-email',{body:{toEmail:String(selectedStudent.email).trim(),studentName:'',subject,html,text,replyTo:'dr.chouit@litnlearn.com'}});
    if (!error) return;
    let why = error.message;
    try { const b = await error.context?.json?.(); if (b?.error) why = b.error; } catch {}
    throw new Error(why || 'unknown reason');
  };

  // Marks a record as emailed, once the email has really gone.
  const markEmailed = async (supabase:any, recordId:string, score:any): Promise<boolean> => {
    const newScore = JSON.stringify({ ...score, emailed: true, editedSinceEmail: undefined });
    setStudentHistory(prev=>prev.map(h=>h.id===recordId?{...h,score:newScore}:h));
    setAllGrades(prev=>prev.map(h=>h.id===recordId?{...h,score:newScore}:h));
    const {data,error} = await supabase.from('student_grades').update({score:newScore}).eq('id',recordId).select('id');
    if (!error && data?.length) return true;
    showToast('The email was sent, but the record could not be marked as sent. Do not send it again.','error');
    return false;
  };

  // Shared start and end of the three save buttons.
  // andNext: then open the next student without a record for this test.
  const runSubmit = async (work:(supabase:any)=>Promise<boolean>, andNext = false) => {
    if (!selectedStudent || !assessmentName || isSubmitting || cannotSave()) return;
    const version = formVersion.current;
    setIsSubmitting(true);
    try {
      const supabase = getSupabaseClient((await getToken({template:'supabase'}))||'');
      const saved = await work(supabase);
      // Clear the form only if it still belongs to the student just saved.
      if (saved && formVersion.current === version) {
        clearForm();
        if (andNext) {
          const next = nextToGrade();
          if (next) setSelectedStudent(next);
          else showToast(`That was the last one: everyone in this list has a ${assessmentName} record.`,'success');
        }
      }
    } catch (err) {
      console.error('save error:', err);
      showToast('The grade was not saved. Please try again.','error');
    } finally { setIsSubmitting(false); }
  };

  // Records a test as "Not applicable" for this student (enrolled later): no scores,
  // no email, excluded from grade and trend. Stored via a flag in the score JSON.
  const recordNotApplicable = (andNext = false) => runSubmit(async (supabase) => {
    if (!await insertGrade(supabase, buildScoreJson(), '')) return false;
    showToast(`${assessmentName} marked not applicable for ${selectedStudent.full_name}.`,'success');
    return true;
  }, andNext);

  // Saves the grade to the database WITHOUT emailing the student. Records with
  // emailed:false so it shows as "not emailed yet" and can be sent later.
  const saveGradeOnly = (andNext = false) => runSubmit(async (supabase) => {
    if (!await insertGrade(supabase, buildScoreJson(false), feedback)) return false;
    showToast(`Grade saved for ${selectedStudent.full_name} — not emailed yet.`,'success');
    return true;
  }, andNext);

  // Saves the grade as "not emailed", sends the email through the shared
  // buildResultEmail() template (same one the preview uses), and only then marks
  // it as emailed. If the email fails, the record offers "Preview & send email".
  const submitGrade = (andNext = false) => runSubmit(async (supabase) => {
    const scoreJson = buildScoreJson(false);
    const inserted = await insertGrade(supabase, scoreJson, feedback);
    if (!inserted) return false;
    try {
      const isFinalSend = assessmentName === 'Final Test';
      // No term review on the Final: students join late, transfer and skip
      // tests, so a whole-term summary is rarely right. Midterm and Third Test
      // still get "Your Progress So Far".
      const narrative = (isAbsent || isFinalSend) ? '' : buildProgressEmailText(projectedInsights, emailFocus);
      const _t = calculateTotals();
      const { html, text } = buildResultEmail({
        studentName: selectedStudent.full_name, assessmentName, weightPct: Number(assessmentWeight)||0,
        isAbsent, isFinal: isFinalSend, formative,
        rawScore: _t.totalPoints, maxPoints: Number(maxPoints)||0, earnedWeight: _t.earnedWeight,
        scores: { listening:Number(scoreListening)||0, grammar:Number(scoreGrammar)||0, ...gvSplit(), reading:Number(scoreReading)||0, writing:Number(scoreWriting)||0, speaking:Number(scoreSpeaking)||0 },
        narrative, feedback: feedback||'',
      });
      await sendResultEmail(supabase, `Your ${assessmentName} results`, html, text);
    } catch (err:any) {
      console.error('submitGrade email error:', err);
      showToast(`Grade saved, but the email to ${selectedStudent.full_name} failed: ${err?.message||'unknown reason'}`,'error');
      return true;
    }
    if (await markEmailed(supabase, inserted.id, JSON.parse(scoreJson))) showToast(`Grade recorded and emailed to ${selectedStudent.email}!`,'success');
    return true;
  }, andNext);

  // Emails a saved record (always after the preview): the first send, a resend,
  // or an updated version after an edit. Marks it as emailed once it has gone.
  const handleSendRecord = async (rec:any) => {
    if (!selectedStudent || isSubmitting || cannotEmail()) return;
    setIsSubmitting(true);
    try {
      const supabase = getSupabaseClient((await getToken({template:'supabase'}))||'');
      let parsed:any={}; try{parsed=JSON.parse(rec.score)||{};}catch{}
      if (parsed.notApplicable) { showToast('This test is marked not applicable, so there is nothing to email.','error'); return; }
      const pol = policyOf(rec, parsed);
      const again = parsed.emailed !== false;
      const isFinalRec = rec.assessment_name === 'Final Test';
      const narrative = (parsed.isAbsent || isFinalRec) ? '' : buildProgressEmailText(computeInsights(upToTest(studentHistory, rec.assessment_name)));
      const { html, text } = buildResultEmail({
        studentName: selectedStudent.full_name, assessmentName: rec.assessment_name, weightPct: pol.weight,
        isAbsent: !!parsed.isAbsent, isFinal: isFinalRec, formative: pol.formative,
        rawScore: Number(parsed.totalPoints)||0, maxPoints: Number(parsed.maxPoints)||0, earnedWeight: pol.earned,
        scores: { listening:Number(parsed.listening)||0, grammar:Number(parsed.grammar)||0, ...splitOf(parsed), reading:Number(parsed.reading)||0, writing:Number(parsed.writing)||0, speaking:Number(parsed.speaking)||0 },
        narrative, feedback: rec.feedback||'',
      });
      await sendResultEmail(supabase, `Your ${rec.assessment_name} results${again ? (parsed.editedSinceEmail ? ' (updated)' : ' (resent)') : ''}`, html, text);
      // A record saved before the policy change still says 10%; store what it
      // is actually worth now, so Previous records shows the right figure.
      parsed.weight = String(pol.weight);
      parsed.earnedWeight = pol.earned;
      if (await markEmailed(supabase, rec.id, parsed)) showToast(`Grade ${again?'resent':'emailed'} to ${selectedStudent.email}!`,'success');
    } catch (err:any) {
      console.error('handleSendRecord error:', err);
      showToast(`The email was not sent: ${err?.message||'unknown reason'}`,'error');
    } finally {setIsSubmitting(false);}
  };

  // ── Delete ────────────────────────────────────────────────────────────────
  // Supabase returns errors instead of throwing them, and a delete blocked by a
  // security rule returns no error and no rows. Both are checked, and the screen
  // changes only after the database has.
  const executeDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      const supabase = getSupabaseClient((await getToken({template:'supabase'}))||'');
      if (target.type === 'student') {
        const g = await supabase.from('student_grades').delete().eq('user_id',target.id);
        if (g.error) throw g.error;
        setAllGrades(prev=>prev.filter(x=>x.user_id!==target.id));
        setStudentHistory(prev=>prev.filter(x=>x.user_id!==target.id));
        const p = await supabase.from('profiles').delete().eq('id',target.id).select('id');
        if (p.error || !p.data?.length) throw p.error || new Error('Nothing was deleted');
        setSelectedStudent((cur:any)=>cur?.id===target.id?null:cur);
        setStudents(prev=>prev.filter(s=>s.id!==target.id));
        showToast(`${target.name} permanently removed.`,'success');
      } else {
        const {data,error} = await supabase.from('student_grades').delete().eq('id',target.id).select('id');
        if (error || !data?.length) throw error || new Error('Nothing was deleted');
        if (editingRecordId === target.id) cancelEdit();
        setAllGrades(prev=>prev.filter(g=>g.id!==target.id));
        setStudentHistory(prev=>prev.filter(g=>g.id!==target.id));
        showToast('Record deleted.','success');
      }
    } catch (err) {console.error('delete error:', err); showToast('Failed to delete.','error');}
  };
  const existingRecord = studentHistory.find(h=>h.assessment_name===assessmentName);
  const hasBeenGraded  = !!existingRecord;
  let existingIsNA = false, existingEmailed = true, existingEdited = false;
  try { const _p = JSON.parse(existingRecord?.score||'{}')||{}; existingIsNA = !!_p.notApplicable; existingEmailed = _p.emailed !== false; existingEdited = existingEmailed && !!_p.editedSinceEmail; } catch {}
  // When a graded test is selected and we're not editing it, show it locked (read-only).
  const gradedLocked = hasBeenGraded && !editingRecordId;
  let lockedData: any = null;
  if (gradedLocked && existingRecord) { try { lockedData = JSON.parse(existingRecord.score)||{}; } catch {} }
  const lockedPer = lockedData ? Number(lockedData.maxPoints)/5 : 0;
  const hasAnyScore    = isAbsent||notApplicable||scoreListening||scoreGrammar||scoreReading||scoreWriting||scoreSpeaking;

  keepRef.current = keepUnsavedMarks;
  const nothingTypedYet = scoreFields.every(f => f.value === '');

  const _dk = (draftVersion>=0 && selectedStudent && historyReady && !hasBeenGraded) ? makeDraftKey(selectedStudent.id, assessmentName) : null;
  let draftData: any = null;
  if (_dk) { const d = readDraft(_dk); if (hasDraft(d)) draftData = d; }

  const PORTAL_CSS = `
    .gp-root { font-family: 'Inter', system-ui, sans-serif; }
    .gp-root h3, .gp-root h4 { font-family: 'Fredoka', system-ui, sans-serif !important; font-weight: 500 !important; }
    .gp-root button { font-family: 'Fredoka', system-ui, sans-serif !important; border-radius: 999px !important; }
    .gp-root button[style*="border-radius: 50%"] { border-radius: 50% !important; }
    .gp-root input, .gp-root textarea { font-family: 'Inter', system-ui, sans-serif !important; border-radius: 12px !important; }

    /* Native selects render an OS menu that ignores the page's design — dark grey
       on macOS, a different grey on Windows. Styling the control itself is the
       only part we own, so make it unmistakably a control: our own chevron, our
       own border, no platform arrow. */
    .gp-root select {
      font-family: 'Fredoka', system-ui, sans-serif !important;
      border-radius: 12px !important;
      -webkit-appearance: none; -moz-appearance: none; appearance: none;
      background-image: url("data:image/svg+xml;charset=UTF-8,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%235A6180' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3e%3cpath d='M6 9l6 6 6-6'/%3e%3c/svg%3e") !important;
      background-repeat: no-repeat !important;
      background-position: right 12px center !important;
      background-size: 16px !important;
      padding-right: 36px !important;
      cursor: pointer;
      color: #1B1F3B !important;
    }
    .gp-root select:hover { border-color: #C9C6F7 !important; }
    .gp-root select:focus { border-color: #4F46E5 !important; box-shadow: 0 0 0 3px #EEEDFE; outline: none; }
    .gp-root select:disabled { background-color: #F7F8FD !important; color: #6C7391 !important; cursor: not-allowed; }
    .gp-root input:focus, .gp-root textarea:focus { border-color: #4F46E5 !important; box-shadow: 0 0 0 3px #EEEDFE; outline: none; }

    /* Section rules: strong enough to read as a division, not as a hairline. */
    .gp-sep { border-top: 1px solid #DDE2EE; }
    .gp-root .gp-row { display:flex; align-items:flex-start; gap:10px; padding:10px 12px; border-radius:12px; cursor:pointer; border:1.5px solid transparent; }
    .gp-root .gp-row:hover { background:#F7F8FD; }
    .gp-root .gp-row.on { background:#EEEDFE; border-color:#4F46E5; }
    .gp-root .gp-pip { width:8px; height:8px; border-radius:50%; flex-shrink:0; margin-top:6px; }
  `;

  return (
    <div style={{maxWidth:'1400px',margin:'0 auto',position:'relative'}}>
      {showEmailPreview && selectedStudent && (()=>{
        const pr = pendingSendRecord;
        let prs:any={}; if(pr){ try{prs=JSON.parse(pr.score)||{};}catch{} }
        const dAssessment = pr ? pr.assessment_name : assessmentName;
        const dPol     = pr ? policyOf(pr, prs) : null;
        const dWeight  = pr ? dPol!.weight : assessmentWeight;
        const dFormative = pr ? dPol!.formative : formative;
        const dMax     = pr ? prs.maxPoints : maxPoints;
        const dAbsent  = pr ? !!prs.isAbsent : isAbsent;
        const dTotal   = pr ? (prs.totalPoints||0) : calculateTotals().totalPoints;
        const dEarned  = pr ? dPol!.earned : calculateTotals().earnedWeight;
        const dSkill   = (k:string, formVal:any) => pr ? (prs[k]||0) : (formVal||0);
        const dFeedback= pr ? (pr.feedback||'') : feedback;
        const dInsights= pr ? computeInsights(upToTest(studentHistory, pr.assessment_name)) : projectedInsights;
        const dIsFinal = dAssessment === 'Final Test';
        // Build the preview from the SAME template the send path uses, so preview == sent.
        const dScores = { listening:Number(dSkill('listening',scoreListening))||0, grammar:Number(dSkill('grammar',scoreGrammar))||0, reading:Number(dSkill('reading',scoreReading))||0, writing:Number(dSkill('writing',scoreWriting))||0, speaking:Number(dSkill('speaking',scoreSpeaking))||0 , ...(pr ? splitOf(prs) : gvSplit()) };
        const dNarrative = (dAbsent || dIsFinal || !dInsights) ? '' : buildProgressEmailText(dInsights, pr ? 'auto' : emailFocus);
        const previewHtml = buildResultEmail({
          studentName: selectedStudent.full_name, assessmentName: dAssessment, weightPct: Number(dWeight)||0,
          isAbsent: dAbsent, isFinal: dIsFinal, formative: dFormative,
          rawScore: Number(dTotal)||0, maxPoints: Number(dMax)||0, earnedWeight: Number(dEarned)||0,
          scores: dScores, narrative: dNarrative, feedback: dFeedback||'',
        }).html;
        return (
  <div style={{position:'fixed',top:0,left:0,right:0,bottom:0,background:'rgba(15,23,42,0.5)',backdropFilter:'blur(4px)',zIndex:9999,display:'flex',alignItems:'center',justifyContent:'center',padding:'20px'}}>
    <div style={{background:'#fff',borderRadius:'24px',width:'100%',maxWidth:'640px',maxHeight:'85vh',display:'flex',flexDirection:'column',boxShadow:'0 20px 40px rgba(0,0,0,0.15)'}}>
      <div style={{padding:'24px 28px',borderBottom:'1px solid #E2E8F0',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
        <div>
          <h3 style={{margin:'0 0 4px',fontSize:'1.3rem',color:'#0F172A',fontWeight:'700'}}>Email Preview</h3>
          <p style={{margin:0,fontSize:'0.85rem',color:'#64748B'}}>{pr && prs.emailed!==false ? 'Sending again to' : 'Sending to'}: {selectedStudent.email}</p>
        </div>
        <button onClick={()=>{setShowEmailPreview(false);setPendingSendRecord(null);}} style={{background:'#F1F5F9',border:'none',width:'36px',height:'36px',borderRadius:'50%',cursor:'pointer',fontSize:'1.1rem',color:'#64748B'}}>✕</button>
      </div>
      {/* The email is a full HTML document. In its own frame the portal's fonts
          and styles cannot reach it, so this shows what the student will see.
          The sandbox stops any script inside the email from running here. */}
      <iframe title="Email preview" sandbox="" srcDoc={previewHtml} style={{flexGrow:1,width:'100%',height:'62vh',border:'none',display:'block',background:'#fff'}} />
      <div style={{padding:'20px 28px',borderTop:'1px solid #E2E8F0',display:'flex',gap:'12px',justifyContent:'flex-end'}}>
        <button onClick={()=>{setShowEmailPreview(false);setPendingSendRecord(null);}} style={{padding:'12px 24px',background:'#F1F5F9',color:'#475569',border:'none',borderRadius:'12px',fontWeight:'600',cursor:'pointer'}}>Cancel</button>
        <button onClick={()=>{const _p=pr;setShowEmailPreview(false);setPendingSendRecord(null);_p?handleSendRecord(_p):submitGrade();}} disabled={isSubmitting} style={{padding:'12px 24px',background:'#10B981',color:'#fff',border:'none',borderRadius:'12px',fontWeight:'600',cursor:'pointer',boxShadow:'0 4px 12px rgba(16,185,129,0.2)'}}>
          {isSubmitting?'Sending...':'✓ Confirm & Send'}
        </button>
        {!pr && (
          <button onClick={()=>{setShowEmailPreview(false);submitGrade(true);}} disabled={isSubmitting} style={{padding:'12px 24px',background:'#4F46E5',color:'#fff',border:'none',borderRadius:'12px',fontWeight:'600',cursor:'pointer'}}>Send & next student</button>
        )}
      </div>
    </div>
  </div>
        );
      })()}
      {leaveAction && (
        <div style={{position:'fixed',top:0,left:0,right:0,bottom:0,background:'rgba(15,23,42,0.4)',backdropFilter:'blur(4px)',zIndex:9999,display:'flex',alignItems:'center',justifyContent:'center'}}>
          <div role="dialog" aria-modal="true" style={{background:'#fff',borderRadius:'24px',padding:'32px',width:'90%',maxWidth:'400px',boxShadow:'0 20px 40px rgba(0,0,0,0.1)',textAlign:'center'}}>
            <h3 style={{margin:'0 0 12px',color:'#0F172A',fontSize:'1.4rem'}}>Leave without saving?</h3>
            <p style={{color:'#64748B',margin:'0 0 24px',lineHeight:'1.5'}}>You changed {selectedStudent?.full_name}'s {assessmentName} record and have not saved it.</p>
            <div style={{display:'flex',gap:'12px'}}>
              <button onClick={()=>setLeaveAction(null)} style={{flex:1,padding:'12px',background:'#4F46E5',color:'#fff',borderRadius:'12px',fontWeight:'600',border:'none',cursor:'pointer'}}>Keep editing</button>
              <button onClick={()=>{const go=leaveAction;setLeaveAction(null);go();}} style={{flex:1,padding:'12px',background:'#F1F5F9',color:'#475569',borderRadius:'12px',fontWeight:'600',border:'none',cursor:'pointer'}}>Discard changes</button>
            </div>
          </div>
        </div>
      )}
      {deleteTarget && (
        <div style={{position:'fixed',top:0,left:0,right:0,bottom:0,background:'rgba(15,23,42,0.4)',backdropFilter:'blur(4px)',zIndex:9999,display:'flex',alignItems:'center',justifyContent:'center',animation:'fadeIn 0.2s ease-out'}}>
          <div style={{background:'#fff',borderRadius:'24px',padding:'32px',width:'90%',maxWidth:'400px',boxShadow:'0 20px 40px rgba(0,0,0,0.1)',textAlign:'center'}}>
            <div style={{width:'64px',height:'64px',background:'#FEF2F2',color:'#EF4444',borderRadius:'50%',display:'flex',alignItems:'center',justifyContent:'center',margin:'0 auto 20px'}}><IconTrash/></div>
            <h3 style={{margin:'0 0 12px',color:'#0F172A',fontSize:'1.4rem'}}>
              {deleteTarget.type==='student'?'Remove Student?':'Delete Grade Record?'}
            </h3>
            <p style={{color:'#64748B',margin:'0 0 24px',lineHeight:'1.5'}}>
              {deleteTarget.type==='student'
                ?`This will permanently remove ${deleteTarget.name} and all their grade records. This cannot be undone.`
                :'This will permanently delete this grade record. This cannot be undone.'}
            </p>
            <div style={{display:'flex',gap:'12px'}}>
              <button onClick={()=>setDeleteTarget(null)} style={{flex:1,padding:'12px',background:'#F1F5F9',color:'#475569',borderRadius:'12px',fontWeight:'600',border:'none',cursor:'pointer'}}>Cancel</button>
              <button onClick={executeDelete} style={{flex:1,padding:'12px',background:'#EF4444',color:'#fff',borderRadius:'12px',fontWeight:'600',border:'none',cursor:'pointer'}}>Yes, Delete</button>
            </div>
          </div>
        </div>
      )}

        <style>{PORTAL_CSS}</style>
        <div className="gp-root" style={{display:'grid',gridTemplateColumns:focused?'1fr':'minmax(300px, 380px) minmax(0, 1fr)',gap:'20px',alignItems:'start'}}>

          {/* ═══ Students ═══ */}
          {!focused && (
          <div style={{background:'#fff',borderRadius:'18px',boxShadow:'0 2px 8px rgba(27,31,59,0.05)',padding:'18px',position:'sticky',top:'20px'}}>

            <div style={{display:'flex',gap:'4px',background:'#EEF0F8',padding:'4px',borderRadius:'999px',marginBottom:'16px'}}>
              {([['directory','Active'],['archived','Archived'],['manual','Add']] as any[]).map(([k,lbl])=>(
                <button key={k} onClick={()=>setGradingRosterMode(k)} style={{flex:1,padding:'7px 0',border:'none',borderRadius:'999px',fontSize:'0.8rem',fontWeight:500,cursor:'pointer',whiteSpace:'nowrap',background:gradingRosterMode===k?'#fff':'transparent',color:gradingRosterMode===k?'#4F46E5':'#5A6180',boxShadow:gradingRosterMode===k?'0 2px 8px rgba(27,31,59,0.05)':'none'}}>{lbl}</button>
              ))}
            </div>

            {gradingRosterMode!=='manual' ? (
              <>
                <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'10px',marginBottom:'12px'}}>
                  <h3 style={{margin:0,fontSize:'1.05rem',color:'#1B1F3B'}}>{gradingRosterMode==='archived'?'Archived':'Students'}</h3>
                  <span style={{fontSize:'0.78rem',color:'#6C7391'}}>{gradingFilteredStudents.length}</span>
                </div>

                <select value={termLabel} onChange={e=>setTermLabel(e.target.value)} title="Term — shows this term's records only" style={{width:'100%',padding:'9px 12px',border:'1.5px solid #DDE2EE',outline:'none',fontSize:'0.85rem',color:'#1B1F3B',background:'#fff',marginBottom:'8px'}}>
                  {TERM_OPTIONS.map(t=><option key={t} value={t}>{t}</option>)}
                </select>
                {termLabel!==currentTerm() && (
                  <div style={{fontSize:'0.76rem',lineHeight:1.45,color:'#8A5A12',background:'#FDF6E7',borderRadius:'10px',padding:'8px 11px',marginBottom:'8px'}}>
                    It is now {currentTerm()}. Grades you save go to {termLabel}.{' '}
                    <button onClick={()=>setTermLabel(currentTerm())} style={{background:'transparent',border:'none',padding:0,color:'#4F46E5',fontSize:'0.76rem',fontWeight:500,cursor:'pointer',textDecoration:'underline'}}>Switch</button>
                  </div>
                )}

                <div style={{display:'flex',gap:'8px',marginBottom:'8px'}}>
                  <select value={gradingFilterLevel} onChange={e=>setGradingFilterLevel(e.target.value)} style={{flex:1,minWidth:0,padding:'9px 10px',border:'1.5px solid #DDE2EE',outline:'none',fontSize:'0.82rem',color:'#1B1F3B',background:'#fff'}}>
                    <option value="All Levels">All levels</option>
                    {['Level 1','Level 2','Level 3','Level 4','Level 5','Level 6','Level 7','Level 8','Business English'].map(l=><option key={l}>{l}</option>)}
                  </select>
                  <select value={gradingFilterTime} onChange={e=>setGradingFilterTime(e.target.value)} style={{flex:1,minWidth:0,padding:'9px 10px',border:'1.5px solid #DDE2EE',outline:'none',fontSize:'0.82rem',color:'#1B1F3B',background:'#fff'}}>
                    <option value="All Times">All times</option>
                    {['Morning Class','Evening Class','Weekend Class'].map(t=><option key={t}>{t}</option>)}
                  </select>
                </div>

                <input type="text" placeholder="Search" value={gradingSearchQuery} onChange={e=>setGradingSearchQuery(e.target.value)} style={{width:'100%',boxSizing:'border-box',padding:'10px 12px',border:'1.5px solid #DDE2EE',outline:'none',fontSize:'0.88rem',color:'#1B1F3B',marginBottom:'10px'}}/>

                {gradingFilteredStudents.length===0
                  ? <div style={{padding:'28px 12px',textAlign:'center',color:'#6C7391',fontSize:'0.85rem'}}>{gradingRosterMode==='archived'?'No archived students.':'No students match.'}</div>
                  : <div style={{display:'flex',flexDirection:'column',gap:'2px',maxHeight:'52vh',overflowY:'auto',margin:'0 -6px',padding:'0 6px'}}>
                      {gradingFilteredStudents.map(student=>{
                        const studentGrades = allGrades.filter(g=>g.user_id===student.id);
                        const isDone = doneIds.has(student.id);
                        const gradedNames = new Set(studentGrades.map(g=>g.assessment_name));
                        const isSel = selectedStudent?.id===student.id;
                        const draftedAssessments = (draftVersion >= 0 ? ['First Test','Midterm','Third Test','Final Test'] : []).filter(a=>{
                          if (gradedNames.has(a)) return false;
                          return hasDraft(readDraft(makeDraftKey(student.id,a)));
                        });
                        const hasDraftBadge = draftedAssessments.length > 0;
                        const isArchivedRow = gradingRosterMode==='archived';
                        return (
                          <div key={student.id} className={`gp-row${isSel?' on':''}`} onClick={isArchivedRow?undefined:()=>selectStudent(student)}>
                            <span className="gp-pip" style={{background: isDone ? '#0E9F6E' : draftedAssessments.includes(assessmentName) ? '#B7791F' : '#E4E7F2'}}/>
                            <div style={{flexGrow:1,minWidth:0}}>
                              <div style={{fontWeight:500,fontSize:'0.9rem',color:isSel?'#4F46E5':'#1B1F3B',lineHeight:1.3,overflowWrap:'anywhere'}}>{student.full_name}</div>
                              <div style={{fontSize:'0.73rem',color:'#6C7391',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>
                                {[student.course_level,student.class_time].filter(Boolean).join(' \u00B7 ')||'\u2014'}
                                {mailState[student.id] && <span style={{color:'#B7791F'}}> {'\u00B7'} {mailState[student.id]==='unsent'?'not emailed':'edited, not resent'}</span>}
                                {hasDraftBadge && <span onClick={isArchivedRow?undefined:e=>{e.stopPropagation();selectStudent(student, draftedAssessments[0]);}} style={{color:'#B7791F',cursor:'pointer'}}> {'\u00B7'} draft</span>}
                              </div>
                            </div>
                            <div style={{display:'flex',alignItems:'center',gap:'2px',flexShrink:0,marginTop:'2px'}}>
                              {isArchivedRow
                                ? <button onClick={e=>{e.stopPropagation();handleRestoreStudent(student.id,student.full_name);}} title="Restore student" style={{width:'26px',height:'26px',display:'flex',alignItems:'center',justifyContent:'center',background:'transparent',border:'none',color:'#4F46E5',cursor:'pointer',padding:0}}>&#8630;</button>
                                : <button onClick={e=>{e.stopPropagation();const go=()=>handleArchiveStudent(student.id,student.full_name);student.id===selectedStudent?.id?guardLeave(go):go();}} title="Archive student" style={{width:'26px',height:'26px',display:'flex',alignItems:'center',justifyContent:'center',background:'transparent',border:'none',color:'#6C7391',cursor:'pointer',padding:0}}><IconArchive/></button>
                              }
                              {/* Active students are removed from their Edit panel, not from here. */}
                              {isArchivedRow && <button onClick={e=>{e.stopPropagation();setDeleteTarget({type:'student',id:student.id,name:student.full_name});}} title="Remove student" style={{width:'26px',height:'26px',display:'flex',alignItems:'center',justifyContent:'center',background:'transparent',border:'none',color:'#E02424',cursor:'pointer',padding:0}}><IconTrash/></button>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                }

                <div style={{display:'flex',alignItems:'center',gap:'14px',flexWrap:'wrap',fontSize:'0.75rem',color:'#5A6180',marginTop:'12px',paddingTop:'12px',borderTop:'1px solid #DDE2EE'}}>
                  <span style={{fontWeight:500}}>{assessmentName}</span>
                  <span><span className="gp-pip" style={{background:'#0E9F6E',display:'inline-block',marginRight:'5px'}}/>{doneCount} graded</span>
                  <span><span className="gp-pip" style={{background:'#E4E7F2',display:'inline-block',marginRight:'5px'}}/>{gradingFilteredStudents.length-doneCount} to do</span>
                  {unsentCount>0 && <span style={{color:'#B7791F'}}>{unsentCount} to email</span>}
                </div>
              </>
            ) : (
              <div>
                <h3 style={{margin:'0 0 14px',color:'#1B1F3B',fontSize:'1.02rem'}}>Enroll new student</h3>
                <div style={{display:'flex',flexDirection:'column',gap:'12px'}}>
                  <div><label style={{display:'block',fontSize:'0.8rem',fontWeight:500,marginBottom:'5px',color:'#5A6180'}}>Full name</label><input type="text" value={manualName} onChange={e=>setManualName(e.target.value)} style={{width:'100%',boxSizing:'border-box',padding:'10px 12px',border:'1.5px solid #DDE2EE',outline:'none',fontSize:'0.9rem'}}/></div>
                  <div><label style={{display:'block',fontSize:'0.8rem',fontWeight:500,marginBottom:'5px',color:'#5A6180'}}>Email address</label><input type="email" value={manualEmail} onChange={e=>setManualEmail(e.target.value)} style={{width:'100%',boxSizing:'border-box',padding:'10px 12px',border:'1.5px solid #DDE2EE',outline:'none',fontSize:'0.9rem'}}/></div>
                  <div style={{display:'flex',gap:'10px'}}>
                    <div style={{flex:1,minWidth:0}}><label style={{display:'block',fontSize:'0.8rem',fontWeight:500,marginBottom:'5px',color:'#5A6180'}}>Level</label><select value={manualLevel} onChange={e=>setManualLevel(e.target.value)} style={{width:'100%',padding:'10px',border:'1.5px solid #DDE2EE',outline:'none',fontSize:'0.85rem',background:'#fff'}}>{['Level 1','Level 2','Level 3','Level 4','Level 5','Level 6','Level 7','Level 8','Business English'].map(l=><option key={l}>{l}</option>)}</select></div>
                    <div style={{flex:1,minWidth:0}}><label style={{display:'block',fontSize:'0.8rem',fontWeight:500,marginBottom:'5px',color:'#5A6180'}}>Class time</label><select value={manualTime} onChange={e=>setManualTime(e.target.value)} style={{width:'100%',padding:'10px',border:'1.5px solid #DDE2EE',outline:'none',fontSize:'0.85rem',background:'#fff'}}>{['Morning Class','Evening Class','Weekend Class'].map(t=><option key={t}>{t}</option>)}</select></div>
                  </div>
                  <button onClick={handleAddStudentToRoster} disabled={isAddingStudent} style={{background:'#4F46E5',color:'#fff',padding:'12px',border:'none',fontWeight:500,cursor:'pointer',marginTop:'4px'}}>{isAddingStudent?'Adding…':'Add student'}</button>
                </div>
              </div>
            )}
          </div>
          )}

          {/* ═══ The work ═══ */}
          <div style={{minWidth:0,display:'flex',flexDirection:'column',gap:'14px'}}
            onKeyDown={e=>{ // Ctrl+Enter (Cmd+Enter on a Mac): save and open the next student
              if (e.key!=='Enter' || !(e.ctrlKey||e.metaKey) || !selectedStudent || editingRecordId || hasBeenGraded) return;
              e.preventDefault();
              notApplicable ? recordNotApplicable(true) : saveGradeOnly(true);
            }}>
            {selectedStudent ? (
              <>
                <div style={{display:'flex',justifyContent:'flex-end',alignItems:'center',gap:'8px',flexWrap:'wrap'}}>
                  {focused && <>
                    <span style={{fontSize:'0.75rem',color:'#6C7391',marginRight:'2px'}}>{gradingIdx>=0?gradingIdx+1:'–'} / {gradingFilteredStudents.length}</span>
                    <button onClick={goPrevStudent} disabled={gradingIdx<=0} style={{width:'32px',height:'32px',border:'1.5px solid #DDE2EE',background:'#fff',color:'#5A6180',cursor:gradingIdx<=0?'not-allowed':'pointer',opacity:gradingIdx<=0?0.4:1}}>&#8249;</button>
                    <button onClick={goNextStudent} disabled={gradingIdx<0||gradingIdx>=gradingFilteredStudents.length-1} style={{width:'32px',height:'32px',border:'1.5px solid #DDE2EE',background:'#fff',color:'#5A6180',cursor:'pointer',opacity:(gradingIdx<0||gradingIdx>=gradingFilteredStudents.length-1)?0.4:1}}>&#8250;</button>
                  </>}
                  <button onClick={()=>{if(!historyReady){showToast(historyFailed?"This student's records did not load.":'Records are still loading. Try again in a moment.','error');return;}setShowProgressReport(true);}} style={{background:'#fff',color:'#4F46E5',border:'1.5px solid #DDE2EE',fontSize:'0.82rem',fontWeight:500,padding:'8px 14px',cursor:'pointer'}}>Progress report</button>
                  <button onClick={()=>setFocusMode(!focused)} style={{background:focused?'#4F46E5':'#fff',color:focused?'#fff':'#4F46E5',border:'1px solid '+(focused?'#4F46E5':'#E4E7F2'),fontSize:'0.82rem',fontWeight:500,padding:'8px 14px',cursor:'pointer'}}>{focused?'Exit focus':'Focus'}</button>
                </div>

                <div style={{background:'#fff',borderRadius:'18px',boxShadow:'0 2px 8px rgba(27,31,59,0.05)',overflow:'hidden'}}>

                  <div style={{padding:'20px 24px',borderBottom:'1px solid #DDE2EE',display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:'14px',flexWrap:'wrap'}}>
                    <div style={{minWidth:0}}>
                      <h3 style={{margin:0,fontSize:'1.5rem',color:'#1B1F3B',lineHeight:1.2}}>{selectedStudent.full_name}</h3>
                      <div style={{fontSize:'0.85rem',color:'#6C7391',marginTop:'2px'}}>{selectedStudent.email||'No email on file'}{selectedStudent.course_level?` \u00B7 ${selectedStudent.course_level}`:''}{` \u00B7 ${termLabel}`}</div>
                    </div>
                    <div style={{display:'flex',alignItems:'center',gap:'8px',flexShrink:0}}>
                      <span style={{fontSize:'0.72rem',fontWeight:500,padding:'4px 11px',borderRadius:'999px',background:hasBeenGraded?(existingEmailed&&!existingEdited?'#E6F7F0':'#FDF6E7'):'#EEF0F8',color:hasBeenGraded?(existingEmailed&&!existingEdited?'#0E9F6E':'#B7791F'):'#5A6180'}}>
                        {!historyReady?(historyFailed?'Not loaded':'Loading…'):hasBeenGraded?(existingIsNA?'Not applicable':existingEdited?'Edited, not resent':existingEmailed?'Sent':'Saved, not sent'):draftData?'Draft saved':'Not started'}
                      </span>
                      <button onClick={handleOpenProfileEditor} title="Edit profile" style={{background:'#fff',border:'1.5px solid #DDE2EE',padding:'6px 12px',color:'#5A6180',cursor:'pointer',fontSize:'0.8rem'}}>Edit</button>
                      <button onClick={()=>selectStudent(null)} title="Close" style={{background:'#EEF0F8',border:'none',width:'30px',height:'30px',borderRadius:'50%',color:'#5A6180',cursor:'pointer'}}>&#10005;</button>
                    </div>
                  </div>

                  {isEditingProfile && (
                    <div style={{padding:'18px 24px',borderBottom:'1px solid #DDE2EE',background:'#F7F8FD'}}>
                      <div style={{display:'flex',flexDirection:'column',gap:'10px'}}>
                        <input type="text" value={editProfileName} onChange={e=>setEditProfileName(e.target.value)} placeholder="Full name" style={{padding:'10px 12px',border:'1.5px solid #DDE2EE',outline:'none',fontSize:'0.9rem'}}/>
                        <input type="email" value={editProfileEmail} onChange={e=>setEditProfileEmail(e.target.value)} placeholder="Email" style={{padding:'10px 12px',border:'1.5px solid #DDE2EE',outline:'none',fontSize:'0.9rem'}}/>
                        <div style={{display:'flex',gap:'10px'}}>
                          <select value={editProfileLevel} onChange={e=>setEditProfileLevel(e.target.value)} style={{flex:1,padding:'10px',border:'1.5px solid #DDE2EE',outline:'none',fontSize:'0.85rem',background:'#fff'}}>{['Level 1','Level 2','Level 3','Level 4','Level 5','Level 6','Level 7','Level 8','Business English'].map(l=><option key={l}>{l}</option>)}</select>
                          <select value={editProfileTime} onChange={e=>setEditProfileTime(e.target.value)} style={{flex:1,padding:'10px',border:'1.5px solid #DDE2EE',outline:'none',fontSize:'0.85rem',background:'#fff'}}>{['Morning Class','Evening Class','Weekend Class'].map(t=><option key={t}>{t}</option>)}</select>
                        </div>
                        <div style={{display:'flex',gap:'8px'}}>
                          <button onClick={()=>setIsEditingProfile(false)} style={{flex:1,padding:'10px',background:'#fff',border:'1.5px solid #DDE2EE',color:'#5A6180',fontWeight:500,cursor:'pointer'}}>Cancel</button>
                          <button onClick={handleSaveProfileUpdate} disabled={isSavingProfile} style={{flex:1,padding:'10px',background:'#4F46E5',border:'none',color:'#fff',fontWeight:500,cursor:'pointer'}}>{isSavingProfile?'Saving…':'Save'}</button>
                        </div>
                        <button onClick={()=>setDeleteTarget({type:'student',id:selectedStudent.id,name:selectedStudent.full_name})} title="Remove student" style={{alignSelf:'flex-start',display:'inline-flex',alignItems:'center',gap:'6px',background:'transparent',border:'none',color:'#E02424',fontSize:'0.8rem',cursor:'pointer',padding:'4px 0'}}><IconTrash/> Remove this student and all their grades</button>
                      </div>
                    </div>
                  )}

                  <div style={{padding:'22px 24px',display:'flex',flexDirection:'column',gap:'16px'}} ref={scoreBoxes}>
                    {historyFailed && (
                      <div style={{background:'#FDECEC',borderRadius:'12px',padding:'14px 18px',display:'flex',justifyContent:'space-between',alignItems:'center',gap:'12px',flexWrap:'wrap',color:'#B42318',fontSize:'0.88rem'}}>
                        <span>This student's records did not load, so saving is off.</span>
                        <button onClick={()=>fetchStudentHistory(selectedStudent.id)} style={{background:'#fff',color:'#B42318',border:'1.5px solid #F5C2C2',padding:'8px 14px',fontWeight:500,cursor:'pointer',fontSize:'0.82rem'}}>Try again</button>
                      </div>
                    )}
                    {draftData && !hasBeenGraded && (
                      <div style={{background:'#FDF6E7',border:'2px solid #F0C060',borderRadius:'12px',padding:'16px 18px',display:'flex',justifyContent:'space-between',alignItems:'center',gap:'12px',flexWrap:'wrap'}}>
                        <div>
                          <div style={{color:'#8A5A12',fontWeight:600,fontSize:'0.95rem'}}>You have saved scores for this test</div>
                          {draftData.savedAt && <div style={{color:'#B7791F',fontSize:'0.75rem',marginTop:'2px'}}>Saved {new Date(draftData.savedAt).toLocaleDateString('en-GB',{day:'numeric',month:'short'})}</div>}
                        </div>
                        <div style={{display:'flex',gap:'8px',flexShrink:0}}>
                          <button onClick={()=>handleLoadDraft(draftData)} style={{background:'#B7791F',color:'#fff',border:'none',padding:'11px 20px',fontWeight:600,cursor:'pointer',fontSize:'0.9rem',display:'inline-flex',alignItems:'center',gap:'7px'}}><IconRestore/> Restore scores</button>
                          <button onClick={handleDiscardDraft} title="Discard this draft" style={{background:'#fff',color:'#E02424',border:'1.5px solid #DDE2EE',padding:'8px 13px',fontWeight:500,cursor:'pointer',fontSize:'0.82rem'}}>Discard</button>
                        </div>
                      </div>
                    )}
                                        <div style={{display:'flex',gap:'14px',alignItems:'flex-end'}}>
                                          <div style={{flex:2}}>
                                            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'8px',gap:'10px',flexWrap:'wrap'}}>
                                              <label style={{fontSize:'0.85rem',fontWeight:'500',color:'#5A6180'}}>Assessment name</label>
                                              {gradedLocked ? (
                                                <span style={{display:'inline-flex',alignItems:'center',gap:'6px',background:'#EEF0F8',color:'#5A6180',fontSize:'0.76rem',fontWeight:'600',padding:'7px 13px',borderRadius:'9px'}}>{lockedData?.notApplicable?'Not applicable':lockedData?.isAbsent?(formative?'Absent':'Absent · 0%'):'Graded'} · locked</span>
                                              ) : (
                                              <div style={{display:'flex',gap:'4px',background:'#EEF0F8',padding:'4px',borderRadius:'11px'}}>
                                                {([['graded','Graded'],['absent','Absent'],['na','Not applicable']] as any).map(([val,lbl]:any)=>{
                                                  const active = val==='graded' ? (!isAbsent&&!notApplicable) : val==='absent' ? isAbsent : notApplicable;
                                                  return <button key={val} onClick={()=>{ setIsAbsent(val==='absent'); setNotApplicable(val==='na'); }} style={{padding:'7px 14px',borderRadius:'999px',border:'none',cursor:'pointer',fontSize:'0.8rem',fontWeight:active?600:500,background:active?'#fff':'transparent',boxShadow:active?'0 1px 3px rgba(27,31,59,0.12)':'none',color:active?(val==='absent'?'#E02424':val==='na'?'#5A6180':'#4F46E5'):'#5A6180'}}>{lbl}</button>;
                                                })}
                                              </div>
                                              )}
                                            </div>
                                            <select value={assessmentName} onChange={e=>setAssessmentName(e.target.value)} disabled={!!editingRecordId} title={editingRecordId?'Save or cancel your changes before moving to another test':undefined} style={{width:'100%',boxSizing:'border-box',padding:'13px 15px',borderRadius:'12px',border:'1.5px solid #DDE2EE',background:'#fff',color:'#1B1F3B',fontSize:'1rem',fontWeight:600,outline:'none',cursor:'pointer',boxShadow:'0 1px 2px rgba(16,24,40,0.12)'}}>
                                              <option>First Test</option><option>Midterm</option><option>Third Test</option><option>Final Test</option>
                                            </select>
                                          </div>
                                          <div style={{flex:1}}>
                                            <label style={{display:'block',fontSize:'0.85rem',fontWeight:'500',color:'#5A6180',marginBottom:'8px'}}>Weight</label>
                                            {/* Fixed by the school's policy for this test and term — not editable. */}
                                            <div title={formative?'Formative assessment — marked for feedback, no weight in the term grade':`Counts for ${assessmentWeight}% of the term grade`} style={{width:'100%',boxSizing:'border-box',padding:'13px 15px',borderRadius:'12px',border:'1.5px solid transparent',background:'#EEF0F8',color:'#5A6180',fontSize:'1rem',fontWeight:'600',whiteSpace:'nowrap'}}>{formative?'Formative':`${assessmentWeight}%`}</div>
                                          </div>
                                          <div style={{flex:1}}>
                                            <label style={{display:'block',fontSize:'0.85rem',fontWeight:'500',color:'#5A6180',marginBottom:'8px'}}>Max points</label>
                                            {gradedLocked ? (
                                              <div style={{width:'100%',boxSizing:'border-box',padding:'13px 15px',borderRadius:'12px',border:'1.5px solid transparent',background:'#EEF0F8',color:'#5A6180',fontSize:'1rem',fontWeight:'600'}}>{lockedData?.maxPoints} pts</div>
                                            ) : (
                                            <select value={maxPoints} onChange={e=>setMaxPoints(e.target.value)} style={{width:'100%',boxSizing:'border-box',padding:'13px 15px',borderRadius:'12px',border:'1.5px solid #DDE2EE',background:'#fff',color:'#1B1F3B',fontSize:'1rem',fontWeight:600,outline:'none',cursor:'pointer',boxShadow:'0 1px 2px rgba(16,24,40,0.12)'}}>
                                              <option value="50">50 pts</option><option value="100">100 pts</option>
                                            </select>
                                            )}
                                          </div>
                                        </div>

                                        {gradedLocked ? (
                                        <div style={{background:'#fff',border:'1.5px solid #DDE2EE',borderRadius:'16px',padding:'20px'}}>
                                          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'16px',paddingBottom:'11px',borderBottom:'1.5px solid #DDE2EE'}}>
                                            <span style={{fontSize:'0.9rem',fontWeight:'600'}}>Recorded scores</span>
                                            <button onClick={()=>loadRecordToForm(existingRecord)} style={{background:'#fff',color:'#4F46E5',border:'none',fontSize:'0.8rem',fontWeight:'700',padding:'7px 13px',borderRadius:'9px',cursor:'pointer',boxShadow:'0 1px 2px rgba(16,24,40,0.12)'}}>Edit scores</button>
                                          </div>
                                          {lockedData?.notApplicable ? (
                                            <div style={{background:'#F7F8FD',borderRadius:'12px',padding:'16px',textAlign:'center',fontSize:'0.92rem',fontWeight:'500'}}>Not applicable — excluded from the grade and trend.</div>
                                          ) : lockedData?.isAbsent ? (
                                            <div style={{background:'#F7F8FD',borderRadius:'12px',padding:'16px',textAlign:'center',fontSize:'0.92rem',fontWeight:'500'}}>{formative?'Absent — formative test, no effect on the grade.':'Absent — recorded as 0%.'}</div>
                                          ) : (
                                          <div style={{borderTop:'1px solid #DDE2EE'}}>
                                            {([['Listening','listening'],['Grammar & Vocab','grammar'],['Reading','reading'],['Writing','writing'],['Speaking','speaking']] as any).map(([lbl,key]:any,i:number)=>(
                                              <div key={key} style={{borderTop:i===0?'none':'1px solid #DDE2EE',padding:'13px 16px',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                                                <span style={{fontSize:'0.85rem',color:'#5A6180'}}>
                                                  {lbl}
                                                  {key==='grammar' && (lockedData?.grammarOnly!=null||lockedData?.vocab!=null) && (
                                                    <span style={{display:'block',fontSize:'0.75rem',color:'#6C7391',marginTop:'2px'}}>Grammar {lockedData?.grammarOnly??0}/{lockedPer/2} · Vocabulary {lockedData?.vocab??0}/{lockedPer/2}</span>
                                                  )}
                                                </span>
                                                <span style={{fontWeight:'700',fontSize:'0.98rem'}}>{lockedData?.[key]??0}<span style={{opacity:0.6,fontWeight:'500'}}> / {lockedPer}</span></span>
                                              </div>
                                            ))}
                                          </div>
                                          )}
                                          <div style={{marginTop:'16px',paddingTop:'14px',borderTop:'1.5px solid #DDE2EE',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                                            <span style={{fontSize:'0.85rem',fontWeight:'500',color:'#5A6180'}}>{lockedData?.notApplicable?'Excluded':`Total: ${lockedData?.totalPoints??0} / ${lockedData?.maxPoints} pts`}</span>
                                            <span style={{fontSize:'1rem',fontWeight:'700',color:formative?'#5A6180':'#0E9F6E'}}>{lockedData?.notApplicable?'No grade effect':formative?'Formative · no grade weight':`Earns: ${earnedFor(Number(assessmentWeight), Number(lockedData?.totalPoints)||0, Number(lockedData?.maxPoints)||0, !!lockedData?.isAbsent).toFixed(1)}% / ${assessmentWeight}%`}</span>
                                          </div>
                                        </div>
                                        ) : (
                                        <div style={{background:'#fff',border:'1.5px solid #DDE2EE',borderRadius:'16px',padding:'22px',opacity:(isAbsent||notApplicable)?0.5:1,pointerEvents:(isAbsent||notApplicable)?'none':'auto'}}>
                                          <div style={{fontSize:'0.9rem',fontWeight:600,marginBottom:'16px',paddingBottom:'12px',borderBottom:'2px solid #DDE2EE'}}>Raw score breakdown <span style={{color:'#6C7391',fontWeight:400}}>&mdash; each skill out of {Number(maxPoints)/5}{legacyGV===null?`; grammar and vocabulary ${Number(maxPoints)/10} each`:''}</span></div>
                                          <div style={{display:'grid',gridTemplateColumns:`repeat(${legacyGV===null?6:5}, 1fr)`,gap:'10px'}}>
                                            {scoreFields.map(f=>{
                                              const over = overMax.some(o=>o.label===f.label);
                                              return (
                                                <div key={f.label}><label style={{display:'block',fontSize:'0.85rem',fontWeight:600,color:'#1B1F3B',textAlign:'center',marginBottom:'6px'}}>{f.label} <span style={{color:over?'#E02424':'#6C7391',fontWeight:over?600:400}}>/{f.max}</span></label><input data-score-box aria-label={`${f.label}, out of ${f.max}`} aria-invalid={over} onKeyDown={scoreKeyDown} type="text" inputMode="decimal" autoComplete="off" value={(isAbsent||notApplicable)?0:f.value} onChange={e=>typeScore(e.target.value, f.set)} style={{width:'100%',boxSizing:'border-box',padding:'12px 10px',borderRadius:'12px',border:`1.5px solid ${over?'#E02424':'#DDE2EE'}`,background:over?'#FDECEC':'#fff',color:'#1B1F3B',fontSize:'1.05rem',fontWeight:600,textAlign:'center',outline:'none'}}/></div>
                                              );
                                            })}
                                          </div>
                                          {overMax.length>0 && (
                                            <div role="alert" style={{marginTop:'12px',fontSize:'0.84rem',color:'#B42318'}}>
                                              {overMax.map(f=>`${f.label} is out of ${f.max}`).join('. ')}. Correct it before saving.
                                            </div>
                                          )}
                                          <div style={{marginTop:'18px',background:'#F7F8FD',borderRadius:'13px',padding:'13px 16px',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                                            <span style={{fontSize:'0.85rem',fontWeight:'500',color:'#5A6180'}}>Total: {calculateTotals().totalPoints} / {maxPoints} pts</span>
                                            <span style={{fontSize:'1rem',fontWeight:'700',color:formative?'#5A6180':'#0E9F6E'}}>{formative?'Formative · no grade weight':`Earns: ${calculateTotals().earnedWeight.toFixed(1)}% / ${assessmentWeight}%`}</span>
                                          </div>
                                        </div>
                                        )}

                                        {notApplicable && (
                                          <div style={{background:'#fff',borderRadius:'14px',padding:'13px 16px',color:'#475569',fontSize:'0.85rem',lineHeight:'1.5',border:'1.5px solid #DDE2EE'}}>
                                            <strong style={{color:'#0F172A'}}>Not applicable</strong> — this test didn't apply to {selectedStudent?.full_name?.split(' ')[0]||'this student'} (enrolled later). It will be recorded as excluded, with no email and no effect on the grade or trend.
                                          </div>
                                        )}
                                        {isAbsent && (
                                          <div style={{background:'#fff',borderRadius:'14px',padding:'13px 16px',color:'#92400E',fontSize:'0.85rem',lineHeight:'1.5',border:'1px solid #F59E0B'}}>
                                            {formative
                                              ? <><strong>Absent</strong> — noted on the record. This is a formative test, so it has no effect on the grade. The student still gets an email.</>
                                              : <><strong>Absent</strong> — recorded as 0% and counts toward the final grade. The student still gets an email.</>}
                                          </div>
                                        )}

                                        {!hasBeenGraded && (
                                          <button onClick={handleSaveDraft} disabled={!hasAnyScore} title={!hasAnyScore?'Enter at least one score to save a draft':'Save scores now, add feedback later'} style={{width:'100%',background:hasAnyScore?'#FDF6E7':'#fff',border:`1.5px solid ${hasAnyScore?'#B7791F':'#DDE2EE'}`,color:hasAnyScore?'#B7791F':'#6C7391',padding:'14px',fontWeight:600,fontSize:'0.95rem',cursor:hasAnyScore?'pointer':'not-allowed',display:'flex',alignItems:'center',justifyContent:'center',gap:'8px',opacity:hasAnyScore?1:0.6}}>
                                            <IconSave/> Save scores as draft
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    {/* ── Feedback ── */}
                                    <div style={{background:'#fff',border:'1px solid rgba(15,23,42,0.06)',borderRadius:'22px',padding:'26px',boxShadow:'0 1px 2px rgba(16,24,40,0.04), 0 14px 30px -12px rgba(16,24,40,0.16)',flexShrink:0}}>
                                      <div style={{marginBottom:'18px'}}>
                                        <h4 style={{margin:'0 0 3px',fontSize:'1.15rem',fontWeight:'600',color:'#0F172A'}}>Feedback</h4>
                                        <p style={{margin:0,fontSize:'0.82rem',color:'#68738A'}}>Notes stay private. Feedback is emailed to the student.</p>
                                      </div>

                                      <div style={{marginBottom:'18px'}}>
                                        <div style={{display:'flex',alignItems:'center',gap:'8px',marginBottom:'8px'}}>
                                          <span style={{fontSize:'0.88rem',fontWeight:'600',color:'#475569'}}>Diagnostic notes</span>
                                          <span style={{background:'#F1F5F9',color:'#64748B',fontSize:'0.7rem',fontWeight:'600',padding:'2px 9px',borderRadius:'999px'}}>Hidden from student</span>
                                        </div>
                                        <textarea value={teacherNotes} onChange={e=>setTeacherNotes(e.target.value)} placeholder="e.g., struggled with present continuous; speaking fluency improving but hesitant..." rows={2} style={{width:'100%',boxSizing:'border-box',padding:'13px 14px',borderRadius:'13px',border:'1.5px solid #DDE2EE',background:'#FAFBFD',color:'#334155',fontSize:'0.98rem',outline:'none',resize:'vertical',lineHeight:'1.55'}}/>
                                      </div>

                                      <div style={{marginBottom:'20px'}}>
                                        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'8px',gap:'8px',flexWrap:'wrap'}}>
                                          <span style={{fontSize:'0.88rem',fontWeight:'600',color:'#475569'}}>Official feedback</span>
                                          <div style={{display:'flex',gap:'8px'}}>
                                            <button onClick={()=>builderOpen?setBuilderOpen(false):openBuilder()} disabled={hasBeenGraded&&!editingRecordId} style={{display:'flex',alignItems:'center',gap:'6px',background:builderOpen?'#4F46E5':'#EEF2FF',border:'none',color:builderOpen?'#fff':'#4F46E5',padding:'8px 14px',borderRadius:'10px',fontSize:'0.85rem',fontWeight:'600',cursor:(hasBeenGraded&&!editingRecordId)?'not-allowed':'pointer',opacity:(hasBeenGraded&&!editingRecordId)?0.6:1}}>Quick build</button>
                                            <button onClick={handleGenerateFeedback} disabled={isGenerating||(hasBeenGraded&&!editingRecordId)} style={{display:'flex',alignItems:'center',gap:'7px',background:'#4F46E5',border:'none',color:'#fff',padding:'8px 15px',borderRadius:'10px',fontSize:'0.85rem',fontWeight:'600',cursor:(isGenerating||(hasBeenGraded&&!editingRecordId))?'not-allowed':'pointer',opacity:(isGenerating||(hasBeenGraded&&!editingRecordId))?0.6:1,boxShadow:'0 6px 14px -5px rgba(79,70,229,0.5)'}}>
                                              {isGenerating?'Analyzing...':replaceArmed==='ai'?'Replace current text?':'Draft with AI'}
                                            </button>
                                          </div>
                                        </div>
                                        {builderOpen && (!hasBeenGraded || editingRecordId) && (
                                          <div style={{background:'#FAFBFD',border:'1px solid #E7EAF1',borderRadius:'14px',padding:'16px',marginBottom:'14px'}}>
                                            {builderEditing ? (
                                              <>
                                                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'8px'}}>
                                                  <span style={{fontSize:'0.82rem',fontWeight:'700',color:'#0F172A'}}>Edit recommendation phrases</span>
                                                  <button onClick={()=>setBuilderEditing(false)} style={{background:'#4F46E5',border:'none',color:'#fff',fontSize:'0.75rem',fontWeight:'600',cursor:'pointer',padding:'6px 12px',borderRadius:'8px'}}>Done</button>
                                                </div>
                                                <p style={{margin:'0 0 12px',fontSize:'0.72rem',color:'#68738A'}}>Lowercase phrases work best — they slot into "for reading, …". Saved on this device.</p>
                                                {INSIGHT_SKILLS.map(sk=>(
                                                  <div key={sk.key} style={{marginBottom:'14px'}}>
                                                    <div style={{fontSize:'0.78rem',fontWeight:'600',color:'#475569',marginBottom:'6px'}}>{sk.label}</div>
                                                    <div style={{display:'flex',flexDirection:'column',gap:'6px'}}>
                                                      {(feedbackTips[sk.key]||[]).map((tip,i)=>(
                                                        <div key={i} style={{display:'flex',gap:'6px',alignItems:'center'}}>
                                                          <input value={tip} onChange={e=>editTip(sk.key,i,e.target.value)} style={{flex:1,boxSizing:'border-box',padding:'8px 10px',borderRadius:'9px',border:'1.5px solid #DDE2EE',background:'#fff',fontSize:'0.8rem',color:'#334155',outline:'none'}}/>
                                                          <button onClick={()=>removeTip(sk.key,i)} title="Remove phrase" style={{flexShrink:0,width:'28px',height:'28px',borderRadius:'8px',border:'none',background:'#FEF2F2',color:'#EF4444',cursor:'pointer'}}>✕</button>
                                                        </div>
                                                      ))}
                                                      <button onClick={()=>addTip(sk.key)} style={{alignSelf:'flex-start',background:'#EEF2FF',color:'#4F46E5',border:'none',padding:'6px 12px',borderRadius:'8px',fontSize:'0.78rem',fontWeight:'600',cursor:'pointer'}}>+ Add phrase</button>
                                                    </div>
                                                  </div>
                                                ))}
                                                <div style={{borderTop:'1px solid #DDE2EE',margin:'4px 0 12px'}}/>
                                                {PHRASE_CATEGORIES.map(cat=>(
                                                  <div key={cat.key} style={{marginBottom:'14px'}}>
                                                    <div style={{fontSize:'0.78rem',fontWeight:'600',color:'#475569',marginBottom:'2px'}}>{cat.label}</div>
                                                    <div style={{fontSize:'0.68rem',color:'#68738A',marginBottom:'6px'}}>{cat.hint}</div>
                                                    <div style={{display:'flex',flexDirection:'column',gap:'6px'}}>
                                                      {(feedbackTips[cat.key]||[]).map((tip,i)=>(
                                                        <div key={i} style={{display:'flex',gap:'6px',alignItems:'center'}}>
                                                          <input value={tip} onChange={e=>editTip(cat.key,i,e.target.value)} style={{flex:1,boxSizing:'border-box',padding:'8px 10px',borderRadius:'9px',border:'1.5px solid #DDE2EE',background:'#fff',fontSize:'0.8rem',color:'#334155',outline:'none'}}/>
                                                          <button onClick={()=>removeTip(cat.key,i)} title="Remove phrase" style={{flexShrink:0,width:'28px',height:'28px',borderRadius:'8px',border:'none',background:'#FEF2F2',color:'#EF4444',cursor:'pointer'}}>✕</button>
                                                        </div>
                                                      ))}
                                                      <button onClick={()=>addTip(cat.key)} style={{alignSelf:'flex-start',background:'#EEF2FF',color:'#4F46E5',border:'none',padding:'6px 12px',borderRadius:'8px',fontSize:'0.78rem',fontWeight:'600',cursor:'pointer'}}>+ Add phrase</button>
                                                    </div>
                                                  </div>
                                                ))}
                                                <button onClick={resetTips} style={{background:'transparent',border:'1.5px solid #DDE2EE',color:'#64748B',padding:'8px 14px',borderRadius:'9px',fontSize:'0.78rem',fontWeight:'500',cursor:'pointer'}}>Reset to starter phrases</button>
                                              </>
                                            ) : (
                                              <>
                                                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'10px'}}>
                                                  <span style={{fontSize:'0.82rem',fontWeight:'700',color:'#0F172A'}}>Quick feedback builder</span>
                                                  <button onClick={()=>{setBuilderTipsSel(new Set());setBuilderEditing(true);}} style={{background:'transparent',border:'none',color:'#4F46E5',fontSize:'0.75rem',fontWeight:'600',cursor:'pointer'}}>Edit phrases</button>
                                                </div>
                                                <label style={{display:'flex',alignItems:'center',gap:'8px',fontSize:'0.85rem',color:'#334155',cursor:'pointer',marginBottom:'10px'}}>
                                                  <input type="checkbox" checked={builderUseOpening} onChange={e=>setBuilderUseOpening(e.target.checked)}/> Open with a greeting and the score <span style={{color:'#68738A'}}>(the email already shows both)</span>
                                                </label>
                                                <div style={{fontSize:'0.72rem',fontWeight:'600',color:'#64748B',textTransform:'uppercase',letterSpacing:'0.4px',margin:'4px 0 7px'}}>Praise a strength</div>
                                                <div style={{display:'flex',gap:'7px',flexWrap:'wrap',marginBottom:'12px'}}>
                                                  {INSIGHT_SKILLS.map(sk=>{
                                                    const on=builderStrengths.has(sk.key);
                                                    return <button key={sk.key} onClick={()=>toggleSet(setBuilderStrengths,sk.key)} style={{display:'inline-flex',alignItems:'center',gap:'5px',padding:'6px 12px',borderRadius:'999px',fontSize:'0.8rem',fontWeight:'500',cursor:'pointer',border:on?'1.5px solid #A7F3D0':'1.5px solid #E3E7EF',background:on?'#ECFDF5':'#fff',color:on?'#047857':'#475569'}}>{on?'✓ ':''}{sk.label}</button>;
                                                  })}
                                                </div>
                                                <div style={{fontSize:'0.72rem',fontWeight:'600',color:'#64748B',textTransform:'uppercase',letterSpacing:'0.4px',margin:'4px 0 7px'}}>Personal note</div>
                                                <textarea value={builderNote} onChange={e=>{setBuilderNote(e.target.value);setBuilderConfirmReplace(false);}} placeholder="Something specific to this student — a class moment, particular praise, anything…" rows={2} style={{width:'100%',boxSizing:'border-box',padding:'9px 11px',borderRadius:'10px',border:'1.5px solid #DDE2EE',background:'#fff',color:'#334155',fontSize:'0.82rem',outline:'none',resize:'vertical',lineHeight:'1.5',marginBottom:'12px'}}/>
                                                {(feedbackTips['_general']||[]).filter(g=>g.trim()).length>0 && (<>
                                                  <div style={{fontSize:'0.72rem',fontWeight:'600',color:'#64748B',textTransform:'uppercase',letterSpacing:'0.4px',margin:'4px 0 7px'}}>General remarks</div>
                                                  <div style={{display:'flex',flexDirection:'column',gap:'6px',marginBottom:'12px'}}>
                                                    {(feedbackTips['_general']||[]).filter(g=>g.trim()).map((g,i)=>(
                                                      <label key={i} style={{display:'flex',alignItems:'flex-start',gap:'8px',fontSize:'0.82rem',color:'#475569',cursor:'pointer',lineHeight:'1.4'}}><input type="checkbox" checked={builderGeneralSel.has(g)} onChange={()=>{toggleSet(setBuilderGeneralSel,g);setBuilderConfirmReplace(false);}} style={{marginTop:'3px'}}/> {g}</label>
                                                    ))}
                                                  </div>
                                                </>)}
                                                <div style={{fontSize:'0.72rem',fontWeight:'600',color:'#64748B',textTransform:'uppercase',letterSpacing:'0.4px',margin:'4px 0 7px'}}>Recommendations</div>
                                                {INSIGHT_SKILLS.map(sk=>{
                                                  const expanded=builderExpanded.has(sk.key);
                                                  const f=builderFlags[sk.key];
                                                  const tag=f?{t:`${f.t} · ${f.reason}`,c:f.tone==='green'?'#047857':'#C2410C',b:f.tone==='green'?'#ECFDF5':'#FFF7ED'}:null;
                                                  return (
                                                    <div key={sk.key} style={{borderTop:'1px solid #DDE2EE'}}>
                                                      <div onClick={()=>toggleSet(setBuilderExpanded,sk.key)} style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'9px 0',cursor:'pointer'}}>
                                                        <span style={{display:'flex',alignItems:'center',gap:'8px',fontSize:'0.85rem',fontWeight:'500',color:'#334155'}}>{sk.label}{tag&&<span style={{background:tag.b,color:tag.c,fontSize:'0.65rem',fontWeight:'700',padding:'1px 7px',borderRadius:'999px'}}>{tag.t}</span>}</span>
                                                        <span style={{color:'#68738A',fontSize:'0.8rem'}}>{expanded?'▾':'▸'}</span>
                                                      </div>
                                                      {expanded && (
                                                        <div style={{paddingBottom:'8px',display:'flex',flexDirection:'column',gap:'6px'}}>
                                                          {(feedbackTips[sk.key]||[]).filter(t=>t.trim()).map((tip,i)=>{
                                                            const id=`${sk.key}::${tip}`; const on=builderTipsSel.has(id);
                                                            return <label key={i} style={{display:'flex',alignItems:'flex-start',gap:'8px',fontSize:'0.82rem',color:'#475569',cursor:'pointer',lineHeight:'1.4'}}><input type="checkbox" checked={on} onChange={()=>toggleSet(setBuilderTipsSel,id)} style={{marginTop:'3px'}}/> {tip}</label>;
                                                          })}
                                                        </div>
                                                      )}
                                                    </div>
                                                  );
                                                })}
                                                <label style={{display:'flex',alignItems:'center',gap:'8px',fontSize:'0.85rem',color:'#334155',cursor:'pointer',margin:'12px 0 14px',borderTop:'1px solid #DDE2EE',paddingTop:'12px'}}>
                                                  <input type="checkbox" checked={builderUseClosing} onChange={e=>setBuilderUseClosing(e.target.checked)}/> Close with encouragement
                                                </label>
                                                <div style={{display:'flex',gap:'8px'}}>
                                                  <button onClick={()=>{setBuilderVaryNonce(n=>n+1);setBuilderConfirmReplace(false);}} title="Cycle to a different opener, praise phrasing, and closer" style={{flexShrink:0,background:'#EEF2FF',color:'#4F46E5',border:'none',padding:'12px 14px',borderRadius:'11px',fontSize:'0.88rem',fontWeight:'600',cursor:'pointer'}}>↻ Vary</button>
                                                  <button onClick={buildFeedbackText} style={{flex:1,background:builderConfirmReplace?'#C2410C':'#4F46E5',color:'#fff',border:'none',padding:'12px',borderRadius:'11px',fontSize:'0.88rem',fontWeight:'600',cursor:'pointer',boxShadow:'0 8px 18px -8px rgba(79,70,229,0.5)'}}>{builderConfirmReplace?'Replace existing feedback text?':'↓ Build feedback'}</button>
                                                </div>
                                              </>
                                            )}
                                          </div>
                                        )}
                                        {/* ── Feedback from the lessons this test covered ──────────
                                            Names the weakest area by default; the chips let you name
                                            others as well (or instead). It can only list lessons
                                            recorded for this test, so nothing is invented. */}
                                        {(!hasBeenGraded || editingRecordId) && feedbackPlan && !isAbsent && !notApplicable && (
                                          <div style={{border:'1.5px solid #DDE2EE',borderRadius:'14px',padding:'16px',marginBottom:'14px',background:'#fff'}}>
                                            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:'10px',flexWrap:'wrap',marginBottom:'10px'}}>
                                              <span style={{fontSize:'0.86rem',fontWeight:600,color:'#1B1F3B'}}>
                                                {nothingTypedYet ? 'Lesson feedback' : feedbackPlan.weakest ? 'Needs review' : 'Nothing below the review line'}
                                                <span style={{fontWeight:400,color:'#6C7391'}}>{nothingTypedYet?' — enter the marks to see what needs review':' — choose what the feedback names'}</span>
                                              </span>
                                              <button onClick={()=>setShowLessons(true)} disabled={!currentLevel}
                                                title={currentLevel?`Edit the lessons for the ${assessmentName}`:'Select a student first'}
                                                style={{background:'#fff',border:'1.5px solid #DDE2EE',color:'#5A6180',padding:'6px 14px',fontSize:'0.8rem',cursor:'pointer'}}>
                                                Lessons for this test
                                              </button>
                                            </div>

                                            {/* One chip per area. Filled = named in the feedback. An amber
                                                outline marks an area below 70% that is not yet named. */}
                                            <div style={{display:nothingTypedYet?'none':'flex',flexWrap:'wrap',gap:'6px',marginBottom:'12px',alignItems:'center'}}>
                                              {feedbackPlan.areas.map((a:any)=>(
                                                <button key={a.id} type="button" aria-pressed={a.selected}
                                                  title={a.selected?`Stop naming ${a.label.toLowerCase()}`:`Also name ${a.label.toLowerCase()}`}
                                                  onClick={()=>{
                                                    const cur = feedbackPlan.areas.filter((x:any)=>x.selected).map((x:any)=>x.id);
                                                    const next = a.selected ? cur.filter((id:string)=>id!==a.id) : [...cur, a.id];
                                                    setFocusAreas(next.length ? next : null);
                                                    setTickedLessons(null);
                                                  }}
                                                  style={{padding:'6px 12px',borderRadius:'999px',fontSize:'0.8rem',fontWeight:a.selected?600:500,cursor:'pointer',
                                                    background:a.selected?'#4F46E5':'#fff',
                                                    color:a.selected?'#fff':a.flagged?'#8A5A00':'#5A6180',
                                                    border:`1.5px solid ${a.selected?'#4F46E5':a.flagged?'#E0A93B':'#DDE2EE'}`}}>
                                                  {a.label} <span style={{fontWeight:400,opacity:0.85}}>{a.value}/{a.max}</span>
                                                </button>
                                              ))}
                                              {focusAreas && (
                                                <button type="button" onClick={()=>{ setFocusAreas(null); setTickedLessons(null); }}
                                                  style={{background:'transparent',border:'none',color:'#4F46E5',fontSize:'0.8rem',cursor:'pointer',padding:'6px 4px',textDecoration:'underline'}}>
                                                  Reset to automatic
                                                </button>
                                              )}
                                            </div>

                                            {nothingTypedYet ? null : feedbackPlan.weakest ? (
                                              <div style={{display:'flex',flexDirection:'column',gap:'10px',marginBottom:'12px'}}>
                                                {feedbackPlan.areas.filter((a:any)=>a.selected).map((a:any, _i:number, sel:any[])=>(
                                                  <div key={a.id} style={{display:'flex',flexDirection:'column',gap:'6px'}}>
                                                    {sel.length > 1 && <div style={{fontSize:'0.76rem',fontWeight:600,color:'#6C7391',textTransform:'uppercase',letterSpacing:'0.06em'}}>{a.label}</div>}
                                                    {a.lessons.length ? a.lessons.map((lesson:string)=>{
                                                      const list = tickedLessons ?? feedbackPlan.suggestedLessons;
                                                      const on = list.includes(lesson);
                                                      return (
                                                        <label key={lesson} style={{display:'flex',alignItems:'flex-start',gap:'8px',fontSize:'0.86rem',color:'#1B1F3B',cursor:'pointer'}}>
                                                          <input type="checkbox" checked={on} style={{marginTop:'3px',accentColor:'#4F46E5'}}
                                                            onChange={()=>{
                                                              const base = tickedLessons ?? feedbackPlan.suggestedLessons;
                                                              setTickedLessons(on ? base.filter((l:string)=>l!==lesson) : [...base, lesson]);
                                                            }}/>
                                                          <span>{lesson}</span>
                                                        </label>
                                                      );
                                                    }) : (
                                                      <div style={{fontSize:'0.82rem',color:'#8A5A00'}}>
                                                        No lessons recorded for {a.label.toLowerCase()} on this test — the feedback will name it without listing lessons.
                                                      </div>
                                                    )}
                                                  </div>
                                                ))}
                                                {feedbackPlan.lessonPool.length>3 && <div style={{fontSize:'0.76rem',color:'#6C7391'}}>The feedback lists at most 3 lessons per area.</div>}
                                              </div>
                                            ) : (
                                              <div style={{fontSize:'0.82rem',color:'#6C7391',marginBottom:'12px'}}>
                                                Every skill is at or above 70%, so the feedback will say nothing needs reviewing. Pick a skill above to name one anyway.
                                              </div>
                                            )}

                                            <button onClick={()=>{
                                                const why = marksProblem();
                                                if (why) { showToast(why,'error'); return; }
                                                if (!mayReplaceFeedback('plan')) return;
                                                setAutoFeedback(feedbackPlan.text); showToast('Feedback written','success');
                                              }}
                                              style={{width:'100%',background:'#4F46E5',border:'none',color:'#fff',padding:'11px',fontWeight:600,fontSize:'0.9rem',cursor:'pointer'}}>
                                              {replaceArmed==='plan'?'Replace the current feedback?':'Write the feedback'}
                                            </button>
                                          </div>
                                        )}

                                        {gradedLocked ? (
                                          <div style={{width:'100%',boxSizing:'border-box',padding:'13px 15px',borderRadius:'13px',border:'1.5px solid #DDE2EE',background:'#F8FAFC',color:'#334155',fontSize:'0.98rem',lineHeight:'1.6',whiteSpace:'pre-wrap',minHeight:'80px'}}>{existingRecord?.feedback || <span style={{color:'#68738A'}}>No written feedback was saved for this test.</span>}</div>
                                        ) : (
                                        <textarea data-feedback-box value={feedback} onChange={e=>{setFeedback(e.target.value);setReplaceArmed('');setBuilderConfirmReplace(false);}} placeholder="Generate a draft with AI, then edit — or write your own..." rows={4} style={{width:'100%',boxSizing:'border-box',padding:'13px 14px',borderRadius:'13px',border:'1.5px solid #DDE2EE',background:'#FAFBFD',color:'#334155',fontSize:'0.98rem',outline:'none',resize:'vertical',lineHeight:'1.6'}}/>
                                        )}
                                        {insights && <div style={{display:'inline-flex',alignItems:'center',gap:'6px',marginTop:'10px',background:'#F5F5FF',border:'1px solid #E5E4FB',color:'#4F46E5',fontSize:'0.75rem',fontWeight:'600',padding:'5px 11px',borderRadius:'999px'}}>AI uses this student's performance insights</div>}
                                        {projectedInsights && projectedInsights.count > 1 && assessmentName !== 'Final Test' && (!hasBeenGraded || editingRecordId) && (
                                          <div style={{display:'flex',alignItems:'center',gap:'8px',marginTop:'10px',flexWrap:'wrap'}}>
                                            <span style={{fontSize:'0.78rem',fontWeight:'600',color:'#475569'}}>Email “focus on next” area:</span>
                                            <select value={emailFocus} onChange={e=>setEmailFocus(e.target.value)} style={{padding:'6px 10px',borderRadius:'9px',border:'1.5px solid #DDE2EE',background:'#fff',color:'#334155',fontSize:'0.8rem',outline:'none',cursor:'pointer'}}>
                                              <option value="auto">Auto{(()=>{const f=focusSkillForEmail(projectedInsights);return f?` (${f.label})`:' (balanced — no focus line)';})()}</option>
                                              {INSIGHT_SKILLS.map(sk=><option key={sk.key} value={sk.key}>{sk.label}</option>)}
                                              <option value="none">Don't include the line</option>
                                            </select>
                                          </div>
                                        )}
                  </div>

                  <div style={{padding:'16px 24px',borderTop:'1px solid #DDE2EE',background:'#F7F8FD'}}>

                                      {editingRecordId ? (
                                        <div style={{display:'flex',gap:'10px'}}>
                                          <button onClick={cancelEdit} disabled={isUpdatingRecord} style={{flex:1,background:'#F1F5F9',color:'#475569',border:'none',padding:'16px',borderRadius:'14px',fontWeight:'600',fontSize:'1rem',cursor:'pointer'}}>Cancel</button>
                                          <button onClick={()=>handleSaveRecordUpdate(editingRecordId)} disabled={isUpdatingRecord} style={{flex:2,background:'linear-gradient(135deg,#10B981,#059669)',color:'#fff',border:'none',padding:'16px',borderRadius:'14px',fontWeight:'600',fontSize:'1rem',cursor:isUpdatingRecord?'wait':'pointer',boxShadow:'0 12px 24px -8px rgba(16,185,129,0.5)'}}>{isUpdatingRecord?'Saving...':'Save changes'}</button>
                                        </div>
                                      ) : hasBeenGraded ? (
                                        existingIsNA ? (
                                          <div style={{background:'#F1F5F9',color:'#475569',padding:'14px',borderRadius:'13px',fontWeight:'600',fontSize:'0.98rem',textAlign:'center',border:'1px solid #E2E8F0'}}>{assessmentName} marked not applicable · excluded</div>
                                        ) : !existingEmailed ? (
                                        <div style={{display:'flex',flexDirection:'column',gap:'12px'}}>
                                          <div style={{background:'#FFF7ED',color:'#C2410C',padding:'14px',borderRadius:'13px',fontWeight:'700',fontSize:'1rem',textAlign:'center',border:'1px solid #FED7AA'}}>{assessmentName} saved · not emailed yet</div>
                                          <button onClick={()=>{if(cannotEmail())return;setPendingSendRecord(existingRecord);setShowEmailPreview(true);}} disabled={isSubmitting} style={{width:'100%',background:'linear-gradient(135deg,#10B981,#059669)',color:'#fff',border:'none',padding:'14px',borderRadius:'13px',fontWeight:'600',fontSize:'0.98rem',cursor:isSubmitting?'wait':'pointer',boxShadow:'0 8px 18px -8px rgba(16,185,129,0.5)'}}>
                                            {isSubmitting?'Sending...':'✉ Preview & send email'}
                                          </button>
                                        </div>
                                        ) : (
                                        <div style={{display:'flex',flexDirection:'column',gap:'12px'}}>
                                          {existingEdited
                                            ? <div style={{background:'#FFF7ED',color:'#C2410C',padding:'14px',borderRadius:'13px',fontWeight:'700',fontSize:'1rem',textAlign:'center',border:'1px solid #FED7AA'}}>{assessmentName} edited · the student has the earlier version</div>
                                            : <div style={{background:'#ECFDF5',color:'#047857',padding:'14px',borderRadius:'13px',fontWeight:'700',fontSize:'1rem',textAlign:'center',border:'1px solid #A7F3D0'}}>✓ {assessmentName} recorded · emailed</div>}
                                          <button onClick={()=>{if(cannotEmail())return;setPendingSendRecord(existingRecord);setShowEmailPreview(true);}} disabled={isSubmitting} style={{width:'100%',background:'#F1F5F9',color:'#475569',border:'none',padding:'14px',borderRadius:'13px',fontWeight:'600',fontSize:'0.98rem',cursor:isSubmitting?'wait':'pointer'}}>
                                            {isSubmitting?'Sending...':existingEdited?'✉ Preview & send the updated email':'Preview & resend email'}
                                          </button>
                                        </div>
                                        )
                                      ) : notApplicable ? (
                                        <button onClick={()=>recordNotApplicable()} disabled={isSubmitting} style={{width:'100%',background:'#475569',color:'#fff',border:'none',padding:'16px',borderRadius:'14px',fontWeight:'600',fontSize:'1rem',cursor:isSubmitting?'wait':'pointer',boxShadow:'0 12px 24px -8px rgba(71,85,105,0.45)'}}>
                                          {isSubmitting?'Recording...':'Mark as not applicable (no email)'}
                                        </button>
                                      ) : (
                                        <>
                                          <div style={{display:'flex',gap:'10px'}}>
                                            <button onClick={()=>saveGradeOnly()} disabled={isSubmitting} style={{flex:1,background:'#fff',color:'#4F46E5',border:'1.5px solid #C9C6F7',padding:'16px',borderRadius:'14px',fontWeight:'600',fontSize:'1rem',cursor:isSubmitting?'wait':'pointer'}}>
                                              {isSubmitting?'Saving...':'Save grade'}
                                            </button>
                                            <button onClick={()=>saveGradeOnly(true)} disabled={isSubmitting} title="Ctrl+Enter, or Cmd+Enter on a Mac" style={{flex:1,background:'#4F46E5',color:'#fff',border:'none',padding:'16px',borderRadius:'14px',fontWeight:'600',fontSize:'1rem',cursor:isSubmitting?'wait':'pointer',boxShadow:'0 12px 24px -8px rgba(79,70,229,0.5)'}}>
                                              {isSubmitting?'Saving...':'Save & next student'}
                                            </button>
                                            <button onClick={()=>{if(cannotSave()||cannotEmail())return;setPendingSendRecord(null);setShowEmailPreview(true);}} disabled={isSubmitting} style={{flex:1,background:'linear-gradient(135deg,#10B981,#059669)',color:'#fff',border:'none',padding:'16px',borderRadius:'14px',fontWeight:'600',fontSize:'1rem',cursor:isSubmitting?'wait':'pointer',boxShadow:'0 12px 24px -8px rgba(16,185,129,0.5)'}}>
                                              {isSubmitting?'Submitting...':'Save & email student'}
                                            </button>
                                          </div>
                                          <p style={{margin:'10px 2px 0',fontSize:'0.78rem',color:'#6C7391',textAlign:'center'}}>The first two save without emailing; you can email later. Next opens the next student in the list with no {assessmentName} record.</p>
                                        </>
                                      )}
                                      {hasBeenGraded && !editingRecordId && (
                                        <button onClick={goNextToGrade} disabled={isSubmitting} style={{width:'100%',marginTop:'12px',background:'transparent',color:'#4F46E5',border:'1.5px solid #C9C6F7',padding:'12px',fontWeight:500,fontSize:'0.92rem',cursor:'pointer'}}>Next student to grade</button>
                                      )}
                  </div>
                </div>

                                {/* ── Term summary (collapsible, like the two panels below) ── */}
                                <div style={{flexShrink:0}}>
                                  <button onClick={()=>setShowTermSummary(v=>!v)} style={{width:'100%',display:'flex',alignItems:'center',justifyContent:'space-between',background:'#fff',border:'1px solid rgba(15,23,42,0.06)',borderRadius:'16px',padding:'14px 18px',cursor:'pointer',boxShadow:'0 1px 2px rgba(16,24,40,0.04)',gap:'12px'}}>
                                    <span style={{display:'flex',alignItems:'center',gap:'10px',flexWrap:'wrap'}}>
                                      <span style={{color:'#0F172A',fontSize:'1.02rem',fontWeight:'600'}}>Term summary</span>
                                      {termSummary?.standing!=null && (
                                        <span style={{background:'#EEF2FF',color:'#4F46E5',fontSize:'0.72rem',fontWeight:'700',padding:'2px 9px',borderRadius:'999px'}}>
                                          {Math.round(termSummary.standing)}%
                                        </span>
                                      )}
                                    </span>
                                    <span style={{color:'#68738A',fontSize:'0.85rem',fontWeight:'500',whiteSpace:'nowrap'}}>{showTermSummary?'Hide':'Show'}</span>
                                  </button>
                                  {showTermSummary && <div style={{marginTop:'14px'}}><TermSummaryCard summary={termSummary} /></div>}
                                </div>

                                {/* ── Performance insights ── */}
                                <PerformanceInsightsCard insights={insights} show={showInsights} onToggle={()=>setShowInsights(v=>!v)} />
                                {/* ── Previous records ── */}
                                <PreviousRecordsCard
                                  records={displayRecords}
                                  show={showPrevRecords}
                                  onToggle={()=>setShowPrevRecords(v=>!v)}
                                  editingRecordId={editingRecordId}
                                  onCancelEdit={cancelEdit}
                                  onSend={(hist:any)=>{if(cannotEmail())return;setPendingSendRecord(hist);setShowEmailPreview(true);}}
                                  isSubmitting={isSubmitting}
                                  onEdit={loadRecordToForm}
                                  onDelete={handleDeleteRecord}
                                  formatScoreDisplay={formatScoreDisplay}
                                />
              </>
            ) : (
              <div style={{background:'#fff',borderRadius:'18px',padding:'56px 40px',textAlign:'center',boxShadow:'0 2px 8px rgba(27,31,59,0.05)'}}>
                <h3 style={{margin:'0 0 8px',color:'#1B1F3B',fontSize:'1.3rem'}}>Select a student</h3>
                <p style={{margin:0,color:'#6C7391',fontSize:'0.95rem'}}>Choose someone from the list to record a grade.</p>
              </div>
            )}
          </div>
        </div>

      <TestLessons
        open={showLessons}
        onClose={()=>setShowLessons(false)}
        term={termLabel}
        courseLevel={currentLevel}
        assessmentName={assessmentName}
        teacherEmail={teacherEmail}
        getSupabase={async()=>getSupabaseClient((await getToken({template:'supabase'}))||'')}
        onSaved={(m:LessonMap)=>{ setLessonMap(m); setTickedLessons(null); showToast('Lessons saved','success'); }}
      />

      {showProgressReport && selectedStudent && (
        <ProgressReport
          student={selectedStudent}
          grades={studentHistory}
          onClose={()=>setShowProgressReport(false)}
          showToast={showToast}
          getToken={getToken}
          term={termLabel}
          onStudentUpdated={(st:any)=>{ setStudents(prev=>prev.map(x=>x.id===st.id?{...x,pronoun:st.pronoun}:x)); setSelectedStudent((cur:any)=>cur?.id===st.id?{...cur,pronoun:st.pronoun}:cur); }}
        />
      )}

    </div>
  );
};