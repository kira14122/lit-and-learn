import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { GradingPortal } from './GradingPortal';
import { GradingHome } from './GradingHome';
import { allRows } from './gradingData';
import { getSupabaseClient } from '../supabaseClient';
import { ActivityGenerator } from './ActivityGenerator';
import { ExamMode } from './ExamMode';
import { AttendancePortal } from './AttendancePortal';
import { MyLibrary } from './MyLibrary';
import { LiveArena } from './LiveArena';

const IconMail      = () => (<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>);
const IconTrash     = () => (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>);
const IconRefresh   = () => (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>);
const IconUsers     = () => (<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>);
const IconSend      = () => (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>);
const IconReply     = () => (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 17 4 12 9 7"></polyline><path d="M20 18v-2a4 4 0 0 0-4-4H4"></path></svg>);
const IconEdit      = () => (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>);
const IconPaperclip = () => (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path></svg>);
const IconPlay      = () => (<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>);
const IconSparkles  = () => (<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72Z"></path><path d="m14 7 3 3"></path><path d="M5 6v4"></path><path d="M19 14v4"></path><path d="M10 2v2"></path><path d="M7 8H3"></path><path d="M21 16h-4"></path><path d="M11 3H9"></path></svg>);
const IconClipboard = () => (<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect></svg>);
const IconCalendarCheck = () => (<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line><polyline points="9 16 11 18 15 14"></polyline></svg>);
const IconCheckSquare = () => (<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 11 12 14 22 4"></polyline><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>);
const IconExternal  = () => (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>);
const IconLibrary   = () => (<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>);


// The Old Portal. When you no longer need it, change true to false.
const SHOW_OLD_PORTAL: boolean = false;

export const TeacherDashboard: React.FC = () => {
  const { getToken } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Core UI ───────────────────────────────────────────────────────────────
  const [adminTab, setAdminTab] = useState<'inbox'|'grading'|'flow'|'arena'|'studio'|'exam'|'attendance'|'library'>('inbox');
  // The current portal reads the grades again after the new page has been used.
  const [portalKey, setPortalKey] = useState(0);
  const openTab = (tab: typeof adminTab) => { if (adminTab === 'flow' && tab !== 'flow') setPortalKey(k => k + 1); setAdminTab(tab); };
  const [toastMessage, setToastMessage] = useState<{text:string,type:'success'|'error'}|null>(null);
  const showToast = (text:string, type:'success'|'error') => { setToastMessage({text,type}); setTimeout(()=>setToastMessage(null),4000); };

  // CHANGE 1: Added 'record' type to deleteTarget union
  const [deleteTarget, setDeleteTarget] = useState<
    |{type:'message'; id:number}
    |{type:'thread';  email:string}
    |{type:'student'; id:string; name:string}
    |{type:'record';  id:string}
    |null
  >(null);

  // ── Inbox ─────────────────────────────────────────────────────────────────
  const [messages, setMessages]           = useState<any[]>([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState(true);
  const [selectedThreadEmail, setSelectedThreadEmail] = useState<string|null>(null);
  const [replyText, setReplyText]         = useState('');
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [isComposing, setIsComposing]     = useState(false);
  const [composeRecipient, setComposeRecipient] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeText, setComposeText]     = useState('');
  const [composeAttachment, setComposeAttachment] = useState<{filename:string,content:string}|null>(null);
  const [isSendingCompose, setIsSendingCompose] = useState(false);

  // ── Students & Directory ──────────────────────────────────────────────────
  const [students, setStudents]           = useState<any[]>([]);

  // CHANGE 3: Separate filter states for Grading tab


  // ── Profile editor ────────────────────────────────────────────────────────

  // ── Grading form ──────────────────────────────────────────────────────────

  // ── Quick feedback builder ──

  // ── Record editor ─────────────────────────────────────────────────────────

  // ── Effects ───────────────────────────────────────────────────────────────
  useEffect(() => { fetchMessages(); fetchStudents(); }, []);

  // ── Memoized data ─────────────────────────────────────────────────────────
  const threads = useMemo(() => {
    const grouped = new Map<string,any[]>();
    messages.forEach(msg => { if (!grouped.has(msg.email)) grouped.set(msg.email,[]); grouped.get(msg.email)!.push(msg); });
    return Array.from(grouped.entries()).map(([email,msgs]) => {
      const sorted = [...msgs].sort((a,b)=>new Date(a.created_at).getTime()-new Date(b.created_at).getTime());
      return {email, name:sorted[sorted.length-1].name, user_id:sorted[sorted.length-1].user_id, messages:sorted, latestDate:sorted[sorted.length-1].created_at};
    }).sort((a,b)=>new Date(b.latestDate).getTime()-new Date(a.latestDate).getTime());
  }, [messages]);

  // CHANGE 3: Two separate filtered student lists
  useEffect(() => { if (selectedThreadEmail && !threads.find(t=>t.email===selectedThreadEmail)) setSelectedThreadEmail(null); }, [threads, selectedThreadEmail]);

  // ── CHANGE 2: Score display helper — renders JSON scores as the pretty string ──
  // Also handles old plain-text records gracefully (backward compatible)
  const fetchMessages = async () => {
    setIsLoadingMessages(true);
    try {
      const supabase = getSupabaseClient((await getToken({template:'supabase'}))||'');
      const {data,error} = await supabase.from('contact_messages').select('*').order('created_at',{ascending:false});
      if (error) throw error;
      setMessages(data||[]);
    } catch(e){console.error(e);} finally {setIsLoadingMessages(false);}
  };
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
  const executeDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      const supabase = getSupabaseClient((await getToken({template:'supabase'}))||'');
      if (target.type === 'message') {
        setMessages(prev=>prev.filter(m=>m.id!==target.id));
        await supabase.from('contact_messages').delete().eq('id',target.id);
        showToast('Message deleted','success');
      } else if (target.type === 'thread') {
        if (selectedThreadEmail===target.email) setSelectedThreadEmail(null);
        setMessages(prev=>prev.filter(m=>m.email!==target.email));
        await supabase.from('contact_messages').delete().eq('email',target.email);
        showToast('Conversation deleted','success');
      }
    } catch {showToast('Failed to delete.','error'); fetchMessages();}
  };

  // ── Inbox actions ─────────────────────────────────────────────────────────
  const handleSendReply = async () => {
    if (!replyText.trim()||!selectedThreadEmail) return;
    const t = threads.find(t=>t.email===selectedThreadEmail);
    if (!t) return;
    setIsSendingReply(true);
    try {
      const supabase = getSupabaseClient((await getToken({template:'supabase'}))||'');
      const { error: replyError } = await supabase.functions.invoke('send-email',{body:{toEmail:t.email,studentName:'',messageBody:replyText,subject:'Re: Message from Lit & Learn',replyTo:'dr.chouit@litnlearn.com'}});
      if (replyError) throw new Error(replyError.message);
      await supabase.from('contact_messages').insert([{name:'Dr. Chouit (Reply)',email:t.email,message:replyText,user_id:t.user_id}]);
      showToast(`Reply sent to ${t.name}!`,'success'); setReplyText(''); fetchMessages();
    } catch {showToast('Failed to send reply.','error');} finally {setIsSendingReply(false);}
  };

  const handleFileChange = (e:React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    if (file.size>4*1024*1024){showToast('Attachment too large. Limit 4MB.','error'); if(fileInputRef.current)fileInputRef.current.value=''; return;}
    const reader = new FileReader();
    reader.onloadend = () => { setComposeAttachment({filename:file.name,content:(reader.result as string).split(',')[1]}); showToast(`Attached: ${file.name}`,'success'); };
    reader.readAsDataURL(file);
  };
  const removeAttachment = () => { setComposeAttachment(null); if(fileInputRef.current)fileInputRef.current.value=''; };

  const handleSendCompose = async () => {
    if (!composeRecipient||!composeText.trim()) return;
    setIsSendingCompose(true);
    try {
      const supabase = getSupabaseClient((await getToken({template:'supabase'}))||'');
      const { error: composeError } = await supabase.functions.invoke('send-email',{body:{toEmail:composeRecipient,studentName:'',subject:composeSubject||'New Message from Lit & Learn',messageBody:composeText,attachment:composeAttachment,replyTo:'dr.chouit@litnlearn.com'}});
      if (composeError) throw new Error(composeError.message);
      const s = students.find(s=>s.email===composeRecipient);
      await supabase.from('contact_messages').insert([{name:'Dr. Chouit (Sent)',email:composeRecipient,message:composeText+(composeAttachment?`\n\n[Attachment: ${composeAttachment.filename}]`:''),user_id:s?.id||null}]);
      showToast('Message sent!','success'); setComposeText(''); setComposeRecipient(''); setComposeSubject(''); removeAttachment(); setIsComposing(false); fetchMessages();
    } catch {showToast('Failed to send.','error');} finally {setIsSendingCompose(false);}
  };

  // ── Derived values ──
  const activeThread   = threads.find(t=>t.email===selectedThreadEmail);

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div style={{animation:'fadeInDown 0.3s ease-out',maxWidth:'1400px',margin:'0 auto',position:'relative'}}>

      {/* Delete confirmation modal — now handles message, thread, student, AND record */}
      {deleteTarget && (
        <div style={{position:'fixed',top:0,left:0,right:0,bottom:0,background:'rgba(15,23,42,0.4)',backdropFilter:'blur(4px)',zIndex:9999,display:'flex',alignItems:'center',justifyContent:'center',animation:'fadeIn 0.2s ease-out'}}>
          <div style={{background:'#fff',borderRadius:'24px',padding:'32px',width:'90%',maxWidth:'400px',boxShadow:'0 20px 40px rgba(0,0,0,0.1)',textAlign:'center'}}>
            <div style={{width:'64px',height:'64px',background:'#FEF2F2',color:'#EF4444',borderRadius:'50%',display:'flex',alignItems:'center',justifyContent:'center',margin:'0 auto 20px'}}><IconTrash/></div>
            <h3 style={{margin:'0 0 12px',color:'#0F172A',fontSize:'1.4rem'}}>
              {deleteTarget.type==='thread'?'Delete Conversation?':deleteTarget.type==='student'?'Remove Student?':deleteTarget.type==='record'?'Delete Grade Record?':'Delete Message?'}
            </h3>
            <p style={{color:'#64748B',margin:'0 0 24px',lineHeight:'1.5'}}>
              {deleteTarget.type==='student'
                ?`This will permanently remove ${deleteTarget.name} and all their grade records. This cannot be undone.`
                :deleteTarget.type==='record'
                ?'This will permanently delete this grade record. This cannot be undone.'
                :'This action cannot be undone.'}
            </p>
            <div style={{display:'flex',gap:'12px'}}>
              <button onClick={()=>setDeleteTarget(null)} style={{flex:1,padding:'12px',background:'#F1F5F9',color:'#475569',borderRadius:'12px',fontWeight:'600',border:'none',cursor:'pointer'}}>Cancel</button>
              <button onClick={executeDelete} style={{flex:1,padding:'12px',background:'#EF4444',color:'#fff',borderRadius:'12px',fontWeight:'600',border:'none',cursor:'pointer'}}>Yes, Delete</button>
            </div>
          </div>
        </div>
      )}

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
              {icon} {label}
            </button>
          ))}
        </div>
      </div>

      {/* ── INBOX ── */}
      {adminTab==='inbox' && (
        <div style={{backgroundColor:'#fff',borderRadius:'32px',padding:'32px',border:'1px solid #E2E8F0',boxShadow:'0 10px 30px rgba(0,0,0,0.02)'}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'32px',paddingBottom:'20px',borderBottom:'2px solid #F1F5F9'}}>
            <div>
              <h2 style={{margin:'0 0 4px',fontSize:'2rem',color:'#0F172A',fontWeight:'600',letterSpacing:'-0.5px'}}>Admin Inbox</h2>
              <p style={{color:'#64748B',fontSize:'1.05rem',margin:0}}>{threads.length} Conversation{threads.length!==1?'s':''}</p>
            </div>
            <div style={{display:'flex',gap:'12px'}}>
              <button onClick={()=>{setIsComposing(true);setSelectedThreadEmail(null);}} style={{background:'#4F46E5',border:'none',color:'#fff',padding:'10px 20px',borderRadius:'12px',fontWeight:'600',fontSize:'0.95rem',cursor:'pointer',display:'flex',alignItems:'center',gap:'8px',boxShadow:'0 4px 10px rgba(79,70,229,0.2)'}}><IconEdit/> Compose</button>
              <button onClick={fetchMessages} style={{background:'#F8FAFC',border:'2px solid #E2E8F0',color:'#475569',padding:'10px 16px',borderRadius:'12px',fontWeight:'600',fontSize:'0.95rem',cursor:'pointer',display:'flex',alignItems:'center',gap:'8px'}}><IconRefresh/> Refresh</button>
            </div>
          </div>
          <div style={{display:'flex',flexWrap:'wrap',gap:'32px',alignItems:'flex-start'}}>
            {/* Thread list */}
            <div style={{flex:'1 1 350px',maxWidth:'450px',display:'flex',flexDirection:'column',gap:'12px',maxHeight:'700px',overflowY:'auto',paddingRight:'8px'}}>
              {isLoadingMessages ? <div style={{textAlign:'center',padding:'40px',color:'#94A3B8'}}>Loading...</div>
               : threads.length===0 ? <div style={{textAlign:'center',padding:'40px',color:'#94A3B8',background:'#F8FAFC',borderRadius:'16px',border:'2px dashed #E2E8F0'}}>Inbox is empty</div>
               : threads.map(thread=>{
                const isSel=selectedThreadEmail===thread.email&&!isComposing;
                const latest=thread.messages[thread.messages.length-1];
                const snippet=latest.message.length>60?latest.message.substring(0,60)+'...':latest.message;
                const fmtTime=new Date(thread.latestDate).toLocaleDateString('en-US',{month:'short',day:'numeric'});
                return (
                  <div key={thread.email} onClick={()=>{setSelectedThreadEmail(thread.email);setIsComposing(false);}} style={{background:isSel?'#EEF2FF':'#fff',border:`2px solid ${isSel?'#4F46E5':'#E2E8F0'}`,borderRadius:'16px',padding:'16px',cursor:'pointer',transition:'all 0.2s',display:'flex',gap:'16px'}}>
                    <div style={{width:'44px',height:'44px',borderRadius:'50%',background:isSel?'#4F46E5':'#F1F5F9',color:isSel?'#fff':'#475569',display:'flex',alignItems:'center',justifyContent:'center',fontSize:'1.2rem',fontWeight:'700',flexShrink:0}}>{thread.name?thread.name.charAt(0).toUpperCase():'?'}</div>
                    <div style={{overflow:'hidden',flexGrow:1}}>
                      <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline',marginBottom:'4px'}}>
                        <h4 style={{margin:0,fontSize:'1.1rem',color:isSel?'#4F46E5':'#0F172A',fontWeight:'700',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis',display:'flex',alignItems:'center',gap:'6px'}}>
                          {thread.name}
                          {thread.messages.length>1&&<span style={{background:isSel?'#C7D2FE':'#E2E8F0',color:isSel?'#3730A3':'#475569',fontSize:'0.75rem',padding:'2px 8px',borderRadius:'9999px'}}>{thread.messages.length}</span>}
                        </h4>
                        <span style={{fontSize:'0.8rem',color:isSel?'#4F46E5':'#94A3B8',fontWeight:'600'}}>{fmtTime}</span>
                      </div>
                      <p style={{margin:0,fontSize:'0.9rem',color:'#64748B',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{snippet}</p>
                    </div>
                  </div>
                );
              })}
            </div>
            {/* Thread / Compose panel */}
            <div style={{flex:'2 1 500px'}}>
              {isComposing ? (
                <div style={{background:'#F8FAFC',borderRadius:'24px',padding:'32px',border:'1px solid #E2E8F0',minHeight:'500px',display:'flex',flexDirection:'column'}}>
                  <div style={{borderBottom:'2px solid #E2E8F0',paddingBottom:'20px',marginBottom:'24px',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                    <h3 style={{margin:0,color:'#0F172A',fontWeight:'700',display:'flex',alignItems:'center',gap:'12px'}}><IconEdit/> New Message</h3>
                    <button onClick={()=>setIsComposing(false)} style={{background:'transparent',border:'none',color:'#94A3B8',cursor:'pointer',fontSize:'1.2rem',fontWeight:'700'}}>✕</button>
                  </div>
                  <div style={{display:'flex',flexDirection:'column',gap:'20px',flexGrow:1}}>
                    <div>
                      <label style={{display:'block',fontSize:'0.95rem',fontWeight:'600',marginBottom:'8px',color:'#475569'}}>To: Email Address</label>
                      <input type="email" list="enrolled-students" value={composeRecipient} onChange={e=>setComposeRecipient(e.target.value)} placeholder="Select a student or type any email..." style={{width:'100%',padding:'16px',borderRadius:'12px',border:'2px solid #E2E8F0',background:'#fff',color:'#0F172A',fontSize:'1.05rem',outline:'none'}}/>
                      <datalist id="enrolled-students">{students.filter(s=>String(s.email||'').includes('@')).map(s=><option key={s.id} value={s.email}>{s.full_name}</option>)}</datalist>
                    </div>
                    <div>
                      <label style={{display:'block',fontSize:'0.95rem',fontWeight:'600',marginBottom:'8px',color:'#475569'}}>Subject</label>
                      <input type="text" value={composeSubject} onChange={e=>setComposeSubject(e.target.value)} placeholder="Enter email subject..." style={{width:'100%',padding:'16px',borderRadius:'12px',border:'2px solid #E2E8F0',background:'#fff',color:'#0F172A',fontSize:'1.05rem',outline:'none'}}/>
                    </div>
                    <div style={{flexGrow:1,display:'flex',flexDirection:'column'}}>
                      <label style={{display:'block',fontSize:'0.95rem',fontWeight:'600',marginBottom:'8px',color:'#475569'}}>Message</label>
                      <textarea value={composeText} onChange={e=>setComposeText(e.target.value)} placeholder="Draft your message here..." style={{width:'100%',flexGrow:1,minHeight:'150px',padding:'16px',borderRadius:'12px',border:'2px solid #E2E8F0',background:'#fff',color:'#0F172A',fontSize:'1.05rem',outline:'none',resize:'vertical'}}/>
                    </div>
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                      <div style={{display:'flex',alignItems:'center',gap:'12px'}}>
                        <input type="file" ref={fileInputRef} onChange={handleFileChange} style={{display:'none'}}/>
                        <button onClick={()=>fileInputRef.current?.click()} style={{background:'#F1F5F9',border:'1px solid #CBD5E1',color:'#475569',padding:'10px 16px',borderRadius:'12px',fontWeight:'600',cursor:'pointer',display:'flex',alignItems:'center',gap:'8px'}}><IconPaperclip/> Attach</button>
                        {composeAttachment&&<div style={{background:'#EEF2FF',color:'#4F46E5',padding:'8px 16px',borderRadius:'12px',fontSize:'0.9rem',fontWeight:'600',display:'flex',alignItems:'center',gap:'8px'}}><span style={{maxWidth:'150px',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{composeAttachment.filename}</span><button onClick={removeAttachment} style={{background:'transparent',border:'none',color:'#4F46E5',cursor:'pointer',fontWeight:'700'}}>✕</button></div>}
                      </div>
                      <button onClick={handleSendCompose} disabled={isSendingCompose||!composeRecipient||!composeText.trim()} style={{background:'#4F46E5',color:'#fff',border:'none',padding:'14px 32px',borderRadius:'9999px',fontWeight:'600',fontSize:'1.05rem',cursor:(isSendingCompose||!composeRecipient||!composeText.trim())?'not-allowed':'pointer',display:'flex',alignItems:'center',gap:'8px',opacity:(!composeRecipient||!composeText.trim())?0.5:1,boxShadow:'0 4px 15px rgba(79,70,229,0.2)'}}>
                        {isSendingCompose?'Sending...':<><IconSend/> Send Message</>}
                      </button>
                    </div>
                  </div>
                </div>
              ) : activeThread ? (
                <div style={{background:'#F8FAFC',borderRadius:'24px',padding:'32px',border:'1px solid #E2E8F0',maxHeight:'800px',display:'flex',flexDirection:'column'}}>
                  <div style={{borderBottom:'2px solid #E2E8F0',paddingBottom:'20px',marginBottom:'24px',display:'flex',justifyContent:'space-between',alignItems:'flex-start'}}>
                    <div>
                      <h3 style={{margin:'0 0 4px',fontSize:'1.8rem',color:'#0F172A',fontWeight:'700',display:'flex',alignItems:'center',gap:'12px'}}>
                        {activeThread.name}
                        {activeThread.user_id&&<span style={{background:'#D1FAE5',color:'#059669',padding:'4px 10px',borderRadius:'6px',fontSize:'0.75rem',fontWeight:'700',textTransform:'uppercase',letterSpacing:'0.5px'}}>Enrolled</span>}
                      </h3>
                      <div style={{color:'#4F46E5',fontSize:'1.05rem',fontWeight:'600'}}>{activeThread.email}</div>
                    </div>
                    <button onClick={()=>setDeleteTarget({type:'thread',email:activeThread.email})} style={{background:'#fff',color:'#94A3B8',border:'1px solid #E2E8F0',padding:'10px 16px',borderRadius:'12px',cursor:'pointer',display:'flex',alignItems:'center',gap:'8px',fontWeight:'600'}}><IconTrash/> Delete Thread</button>
                  </div>
                  <div style={{flexGrow:1,overflowY:'auto',paddingRight:'12px',display:'flex',flexDirection:'column',gap:'20px',marginBottom:'24px'}}>
                    {activeThread.messages.map((msg:any)=>(
                      <div key={msg.id} style={{background:'#fff',borderRadius:'20px',border:'1px solid #E2E8F0',padding:'24px',boxShadow:'0 4px 15px rgba(0,0,0,0.02)',position:'relative'}}>
                        <button onClick={()=>setDeleteTarget({type:'message',id:msg.id})} style={{position:'absolute',top:'20px',right:'20px',background:'transparent',border:'none',color:'#94A3B8',cursor:'pointer'}}><IconTrash/></button>
                        <div style={{display:'flex',alignItems:'baseline',gap:'8px',marginBottom:'12px'}}>
                          <span style={{color:'#4F46E5',fontWeight:'700',fontSize:'1rem'}}>{msg.name}</span>
                          <span style={{color:'#94A3B8',fontSize:'0.85rem',fontWeight:'600'}}>• {new Date(msg.created_at).toLocaleString('en-US',{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</span>
                        </div>
                        <div style={{color:'#334155',fontSize:'1.1rem',lineHeight:'1.7',whiteSpace:'pre-wrap'}}>{msg.message}</div>
                      </div>
                    ))}
                  </div>
                  <div style={{background:'#fff',borderRadius:'20px',border:'1px solid #E2E8F0',padding:'24px'}}>
                    <div style={{display:'flex',alignItems:'center',gap:'8px',color:'#475569',fontWeight:'700',marginBottom:'16px'}}><IconReply/> Reply to {activeThread.name}</div>
                    <textarea value={replyText} onChange={e=>setReplyText(e.target.value)} placeholder="Type your response..." rows={4} style={{width:'100%',padding:'16px',borderRadius:'12px',border:'2px solid #F1F5F9',background:'#F8FAFC',color:'#0F172A',fontSize:'1.05rem',outline:'none',resize:'vertical',marginBottom:'16px'}}/>
                    <div style={{display:'flex',justifyContent:'flex-end'}}>
                      <button onClick={handleSendReply} disabled={isSendingReply||!replyText.trim()} style={{background:'#4F46E5',color:'#fff',border:'none',padding:'12px 28px',borderRadius:'9999px',fontWeight:'600',fontSize:'1rem',cursor:(isSendingReply||!replyText.trim())?'not-allowed':'pointer',display:'flex',alignItems:'center',gap:'8px',opacity:!replyText.trim()?0.5:1,boxShadow:'0 4px 10px rgba(79,70,229,0.2)'}}>
                        {isSendingReply?'Sending...':<><IconSend/> Send Reply</>}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{background:'#F8FAFC',borderRadius:'24px',border:'2px dashed #E2E8F0',height:'100%',minHeight:'500px',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',color:'#94A3B8'}}>
                  <IconMail/><h3 style={{margin:'16px 0 8px',fontSize:'1.5rem',color:'#475569'}}>Select a conversation</h3>
                  <p style={{margin:0,fontSize:'1.1rem',color:'#64748B'}}>Click a thread to view history or compose a new message.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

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