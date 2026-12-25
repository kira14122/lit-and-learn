import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { GradingPortal } from './GradingPortal';
import { GradingHome, openStudent } from './GradingHome';
import { Inbox } from './Inbox';
import { allRows } from './gradingData';
import { getSupabaseClient } from '../supabaseClient';
import { ActivityGenerator } from './ActivityGenerator';
import { ExamMode } from './ExamMode';
import { AttendancePortal } from './AttendancePortal';
import { MyLibrary } from './MyLibrary';
import { LiveArena } from './LiveArena';

const IconMail      = () => (<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>);
const IconUsers     = () => (<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>);
const IconPlay      = () => (<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>);
const IconSparkles  = () => (<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72Z"></path><path d="m14 7 3 3"></path><path d="M5 6v4"></path><path d="M19 14v4"></path><path d="M10 2v2"></path><path d="M7 8H3"></path><path d="M21 16h-4"></path><path d="M11 3H9"></path></svg>);
const IconClipboard = () => (<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect></svg>);
const IconCalendarCheck = () => (<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line><polyline points="9 16 11 18 15 14"></polyline></svg>);
const IconCheckSquare = () => (<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 11 12 14 22 4"></polyline><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>);
const IconExternal  = () => (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>);
const IconBoard     = () => (<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="13" rx="2"></rect><path d="M8 21l4-4 4 4"></path></svg>);
const IconLibrary   = () => (<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>);


// The Old Portal. When you no longer need it, change true to false.
const SHOW_OLD_PORTAL: boolean = false;

// The dashboard opens on the tab you used last, also after you refresh the page.
type Tab = 'inbox'|'grading'|'flow'|'arena'|'studio'|'exam'|'attendance'|'library';
const TAB_KEY = 'll_admin_tab';
const TABS: Tab[] = ['inbox','flow','arena','studio','exam','attendance','library',...(SHOW_OLD_PORTAL?['grading' as Tab]:[])];
const lastTab = (): Tab => { try { const t = localStorage.getItem(TAB_KEY) as Tab; return TABS.includes(t) ? t : 'inbox'; } catch { return 'inbox'; } };

export const TeacherDashboard: React.FC = () => {
  const { getToken } = useAuth();

  // ── Core UI ───────────────────────────────────────────────────────────────
  const [adminTab, setAdminTab] = useState<Tab>(lastTab);
  // The current portal reads the grades again after the new page has been used.
  const [portalKey, setPortalKey] = useState(0);
  const openTab = (tab: typeof adminTab) => { if (adminTab === 'flow' && tab !== 'flow') setPortalKey(k => k + 1); setAdminTab(tab); try { localStorage.setItem(TAB_KEY, tab); } catch { /* it opens on the Inbox next time */ } };
  const [toastMessage, setToastMessage] = useState<{text:string,type:'success'|'error'}|null>(null);
  const toastTimer = useRef<any>(null);
  const showToast = (text:string, type:'success'|'error') => { clearTimeout(toastTimer.current); setToastMessage({text,type}); toastTimer.current=setTimeout(()=>setToastMessage(null),type==='error'?8000:4000); };

  const [toAnswer, setToAnswer] = useState(0);   // messages that wait for an answer

  // ── Students & Directory ──────────────────────────────────────────────────
  const [students, setStudents]           = useState<any[]>([]);

  useEffect(() => { fetchStudents(); }, []);

  const fetchStudents = async () => {
    // Every student, also when there are more than 1000. A second try follows a problem with the connection.
    for (let n = 0; n < 2; n++) {
      try {
        const supabase = getSupabaseClient((await getToken({template:'supabase'}))||'');
        setStudents(await allRows((a, b) => supabase.from('profiles').select('*').eq('is_admin',false).order('full_name',{ascending:true}).order('id',{ascending:true}).range(a, b)));
        return;
      } catch (e) { console.error('Students did not load:', e); if (!n) await new Promise(done => setTimeout(done, 1500)); }
    }
    showToast('The student list did not load. Refresh the page.','error');
  };
  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div style={{animation:'fadeInDown 0.3s ease-out',maxWidth:'1400px',margin:'0 auto',position:'relative'}}>

      {/* Toast */}
      {toastMessage && (
        <div style={{position:'fixed',top:'24px',left:'50%',transform:'translateX(-50%)',backgroundColor:toastMessage.type==='success'?'#10B981':'#EF4444',color:'#fff',padding:'16px 32px',borderRadius:'9999px',fontWeight:'700',fontSize:'1.1rem',boxShadow:'0 10px 25px rgba(0,0,0,0.2)',zIndex:9998}}>
          {toastMessage.text}
        </div>
      )}

      {/* Nav tabs */}
      <div style={{display:'flex',justifyContent:'center',marginBottom:'40px'}}>
        <div style={{display:'inline-flex',flexWrap:'wrap',justifyContent:'center',backgroundColor:'#fff',padding:'8px',borderRadius:'9999px',boxShadow:'0 10px 30px rgba(0,0,0,0.03)',gap:'8px'}}>
          {([['inbox','#4F46E5',<IconMail/>,'Inbox'],['flow','#4F46E5',<IconCheckSquare/>,'Grading'],...(SHOW_OLD_PORTAL?[['grading','#4F46E5',<IconUsers/>,'Old Portal']]:[]),['arena','#F59E0B',<IconPlay/>,'Live Arena'],['studio','#8B5CF6',<IconSparkles/>,'Content Studio'],['exam','#E11D48',<IconClipboard/>,'Exam Mode'],['attendance','#4F46E5',<IconCalendarCheck/>,'Attendance'],['library','#0EA5E9',<IconLibrary/>,'My Library']] as [string,string,React.ReactNode,string][]).map(([tab,color,icon,label])=>(
            <button key={tab} onClick={()=>openTab(tab as any)} style={{background:adminTab===tab?color:'transparent',color:adminTab===tab?'#fff':'#64748B',border:'none',padding:'14px 18px',borderRadius:'9999px',fontWeight:'600',fontSize:'1.05rem',whiteSpace:'nowrap',cursor:'pointer',transition:'all 0.2s',display:'flex',alignItems:'center',gap:'8px'}}>
              {icon} {label}{tab==='inbox'&&toAnswer>0&&<span title={`${toAnswer} to answer`} style={{minWidth:'24px',padding:'1px 7px',borderRadius:'999px',background:'#E39A1B',color:'#1F1300',fontSize:'0.9rem',fontWeight:'700',lineHeight:'22px',textAlign:'center'}}>{toAnswer}</span>}
            </button>
          ))}
          {/* The teaching board opens in a tab of its own. */}
          <button onClick={()=>{ const w=window.open('/board','_blank'); if(!w){ window.location.href='/board'; } }} title="Opens in a new tab" style={{background:'transparent',color:'#64748B',border:'none',padding:'14px 18px',borderRadius:'9999px',fontWeight:'600',fontSize:'1.05rem',whiteSpace:'nowrap',cursor:'pointer',display:'flex',alignItems:'center',gap:'8px'}}>
            <IconBoard/> Board <IconExternal/>
          </button>
        </div>
      </div>

      {/* ── INBOX ── (kept open, so a text you are writing or sending survives switching tabs) */}
      <div style={{display: adminTab==='inbox' ? undefined : 'none'}}>
        <Inbox students={students} showToast={showToast} shown={adminTab==='inbox'} onCount={setToAnswer} onResults={s=>{ openStudent(s); openTab('flow'); }} />
      </div>

      {/* ── OLD PORTAL ── */}
      {SHOW_OLD_PORTAL && <div style={{display: adminTab==='grading' ? undefined : 'none'}}>
        <GradingPortal key={portalKey} students={students} setStudents={setStudents} fetchStudents={fetchStudents} showToast={showToast} />
      </div>}

      {/* ── GRADING ── (start page, students, results, lessons, progress reports) */}
      {adminTab==='flow' && <GradingHome students={students} setStudents={setStudents} showToast={showToast} />}

      {/* ── LIVE ARENA ── (kept mounted, so a running game survives switching tabs) */}
      <div style={{display: adminTab==='arena' ? undefined : 'none'}}>
        <LiveArena showToast={showToast} />
      </div>

      {/* ── CONTENT STUDIO ── */}
      {adminTab==='studio' && <ActivityGenerator/>}
       {/* ── EXAM MODE ── */}
      {adminTab==='exam' && <ExamMode/>}

      {/* ── ATTENDANCE ── */}
      {adminTab==='attendance' && (
        <div style={{backgroundColor:'#fff',borderRadius:'32px',padding:'32px',border:'1px solid #E2E8F0',boxShadow:'0 10px 30px rgba(0,0,0,0.02)'}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'32px',paddingBottom:'20px',borderBottom:'2px solid #F1F5F9',flexWrap:'wrap',gap:'12px'}}>
            <div>
              <h2 style={{margin:'0 0 4px',fontSize:'2rem',color:'#0F172A',fontWeight:'600',letterSpacing:'-0.5px'}}>Attendance</h2>
              <p style={{color:'#64748B',fontSize:'1.05rem',margin:0}}>Check-in times, roster and printable sheet.</p>
            </div>
            <button
              onClick={()=>{ const w=window.open('/display','_blank'); if(!w){ window.location.href='/display'; } }}
              style={{background:'#4F46E5',border:'none',color:'#fff',padding:'12px 22px',borderRadius:'12px',fontWeight:'600',fontSize:'0.98rem',cursor:'pointer',display:'flex',alignItems:'center',gap:'8px',boxShadow:'0 4px 10px rgba(79,70,229,0.2)'}}
              title="Opens the rotating QR code full screen — put this on the classroom TV."
            >
              <IconExternal/> Open Class Display
            </button>
          </div>
          <AttendancePortal/>
        </div>
      )}

      {/* ── MY LIBRARY ── */}
      {adminTab==='library' && <MyLibrary/>}
    </div>
  );
};