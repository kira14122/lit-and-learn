import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '@clerk/clerk-react';
import { QRCodeSVG } from 'qrcode.react';
import { getSupabaseClient } from '../supabaseClient';

// ── Taxonomy ────────────────────────────────────────────────────────────────
const SKILLS = ['Reading', 'Writing', 'Listening', 'Speaking', 'Grammar', 'Vocabulary'];
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

// Stored value (column "type") → labels shown in the app
const MATERIALS: { key: string; one: string; many: string }[] = [
  { key: 'Lesson',       one: 'Lesson',       many: 'Lessons' },
  { key: 'Worksheet',    one: 'Worksheet',    many: 'Worksheets' },
  { key: 'Presentation', one: 'Presentation', many: 'Presentations' },
  { key: 'Quiz',         one: 'Quiz',         many: 'Quizzes' },
];
const matOne = (k?: string | null) => MATERIALS.find(m => m.key === k)?.one || '';

const SKILL_DOT: Record<string, string> = {
  Reading: '#10B981', Writing: '#0EA5E9', Listening: '#EAB308',
  Speaking: '#EC4899', Grammar: '#6366F1', Vocabulary: '#F97316',
};

const QUOTA_BYTES = 1024 * 1024 * 1024; // 1 GB free-tier ceiling — change to 500*1024*1024 if your project is on the 500 MB tier
const QUOTA_LABEL = '1 GB';
const MAX_MB = 50;
const SHARE_DAYS = 7;
const BUCKET = 'library';

// ── Types ───────────────────────────────────────────────────────────────────
interface LibFile {
  id: string;
  title: string;
  skill: string | null;
  level: string | null;
  unit: string | null;
  type: string | null;
  tags: string[] | null;
  storage_path: string;
  file_name: string | null;
  file_size: number | null;
  mime_type: string | null;
  owner_id: string | null;
  created_at: string;
  updated_at?: string | null;
  starred?: boolean | null;
  last_downloaded_at?: string | null;
}
type View = 'all' | 'starred' | 'recent' | 'needs';
type SortKey = 'added' | 'title' | 'size';
interface Pending { key: string; file: File; title: string; dup: boolean }
interface ToastAction { label: string; run: () => void; primary?: boolean }
interface Toast { text: string; type: 'success' | 'error'; actions?: ToastAction[] }
interface Confirm { title: string; body: string; confirmLabel: string; danger?: boolean; onConfirm: () => void }
interface Menu { id: string; top: number; right: number; mode: 'main' | 'move' }

// ── Helpers ─────────────────────────────────────────────────────────────────
const fmtSize = (b: any): string => {
  const n = Number(b) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
};
const fmtDate = (d: any): string => {
  if (!d) return '';
  try { return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
  catch { return ''; }
};
const parseTags = (s: string): string[] => s.split(',').map(t => t.trim()).filter(Boolean);
const stripExt  = (name: string): string => name.replace(/\.[^.]+$/, '');
const safeName  = (name: string): string => name.replace(/[^\w.\-]+/g, '_');
const extOf     = (name?: string | null): string => {
  const m = (name || '').match(/\.([a-z0-9]{1,5})$/i);
  return m ? m[1].toUpperCase() : 'FILE';
};
const unitLabel = (u: any): string => {
  const v = (u || '').toString().trim();
  if (!v) return '';
  const m = v.match(/^unit\s*(.*)$/i);
  return m ? `Unit ${m[1]}`.trim() : `Unit ${v}`;
};
const unitKey = (u: any): string => unitLabel(u).toLowerCase();
const RECENT_DAYS = 30;
const isRecent = (f: { last_downloaded_at?: string | null }) =>
  !!f.last_downloaded_at && Date.now() - new Date(f.last_downloaded_at).getTime() < RECENT_DAYS * 24 * 60 * 60 * 1000;
// Level and unit are optional: a file can suit any level
const needsDetails = (f: LibFile) => !f.skill || !f.type;
const canPreview = (f: LibFile) => {
  const e = extOf(f.file_name);
  return e === 'PDF' || ['PNG', 'JPG', 'JPEG', 'GIF', 'WEBP'].includes(e);
};
const isImage = (f: LibFile) => ['PNG', 'JPG', 'JPEG', 'GIF', 'WEBP'].includes(extOf(f.file_name));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ── Icons ───────────────────────────────────────────────────────────────────
const Svg: React.FC<{ size?: number; color?: string; width?: number; children: React.ReactNode }> = ({ size = 18, color = 'currentColor', width = 2.4, children }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const IconUpload   = (p: { c?: string }) => <Svg color={p.c}><path d="M12 16V4" /><path d="m7 9 5-5 5 5" /><path d="M4 20h16" /></Svg>;
const IconDownload = (p: { c?: string }) => <Svg size={19} width={2.2} color={p.c}><path d="M12 4v11" /><path d="m7 10 5 5 5-5" /><path d="M4 20h16" /></Svg>;
const IconSearch   = () => <Svg color="#94A3B8"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></Svg>;
const IconClose    = (p: { s?: number; c?: string }) => <Svg size={p.s || 18} color={p.c || '#475569'}><path d="M18 6 6 18M6 6l12 12" /></Svg>;
const IconLock     = () => <Svg size={13} width={2.6} color="#475569"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></Svg>;
const IconChevR    = () => <Svg size={16} color="#64748B"><path d="m9 6 6 6-6 6" /></Svg>;
const IconChevL    = () => <Svg size={16} color="#475569"><path d="m15 6-6 6 6 6" /></Svg>;
const IconChevUp   = () => <Svg size={14} width={2.6} color="#CBD5E1"><path d="m6 15 6-6 6 6" /></Svg>;
const IconCheck    = () => <Svg color="#6EE7B7" width={2.6}><path d="M20 6 9 17l-5-5" /></Svg>;
const IconAlert    = () => <Svg color="#FCA5A5" width={2.6}><circle cx="12" cy="12" r="9" /><path d="M12 8v5" /><path d="M12 16.5v.01" /></Svg>;
const IconQr       = () => <Svg size={19} width={2.2} color="#475569"><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><path d="M14 14h2v2h-2z" /><path d="M20 14v.01" /><path d="M14 20h.01" /><path d="M17 17h3v3h-3" /></Svg>;
const IconMore     = () => (<svg width="19" height="19" viewBox="0 0 24 24" fill="#475569" aria-hidden="true"><circle cx="5" cy="12" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="19" cy="12" r="1.9" /></svg>);
const IconStar     = ({ on, small }: { on: boolean; small?: boolean }) => (
  <svg width={small ? 15 : 19} height={small ? 15 : 19} viewBox="0 0 24 24" fill={on ? '#F59E0B' : 'none'} stroke={on ? '#F59E0B' : '#94A3B8'} strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg>
);

// ── Shared styles ───────────────────────────────────────────────────────────
const S = {
  primary: { display: 'inline-flex', alignItems: 'center', gap: '8px', height: '44px', padding: '0 20px', border: 'none', borderRadius: '12px', background: '#4F46E5', color: '#fff', fontFamily: 'inherit', fontSize: '15px', fontWeight: 600, cursor: 'pointer' } as React.CSSProperties,
  secondary: { display: 'inline-flex', alignItems: 'center', gap: '8px', height: '44px', padding: '0 16px', border: '1px solid #E2E8F0', borderRadius: '12px', background: '#fff', color: '#334155', fontFamily: 'inherit', fontSize: '15px', fontWeight: 600, cursor: 'pointer' } as React.CSSProperties,
  danger: { height: '44px', padding: '0 20px', border: 'none', borderRadius: '12px', background: '#DC2626', color: '#fff', fontFamily: 'inherit', fontSize: '15px', fontWeight: 600, cursor: 'pointer' } as React.CSSProperties,
  select: { height: '44px', padding: '0 12px', border: '1px solid #E2E8F0', borderRadius: '12px', fontFamily: 'inherit', fontSize: '15px', color: '#334155', background: '#fff', cursor: 'pointer' } as React.CSSProperties,
  label: { display: 'block', fontSize: '13px', fontWeight: 600, color: '#475569' } as React.CSSProperties,
  field: { display: 'block', width: '100%', boxSizing: 'border-box', marginTop: '5px', height: '42px', padding: '0 10px', border: '1px solid #CBD5E1', borderRadius: '10px', fontFamily: 'inherit', fontSize: '15px', color: '#0F172A', background: '#fff' } as React.CSSProperties,
  th: { padding: '0 12px', height: '46px', background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', textAlign: 'left', fontSize: '13px', fontWeight: 600, color: '#475569', whiteSpace: 'nowrap' } as React.CSSProperties,
  thBtn: { padding: 0, border: 'none', background: 'none', fontFamily: 'inherit', fontSize: '13px', fontWeight: 600, color: '#475569', cursor: 'pointer' } as React.CSSProperties,
  iconBtn: { width: '40px', height: '40px', border: 'none', borderRadius: '10px', background: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', verticalAlign: 'middle' } as React.CSSProperties,
  menuItem: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', height: '40px', padding: '0 12px', border: 'none', borderRadius: '9px', background: 'none', fontFamily: 'inherit', fontSize: '15px', color: '#0F172A', textAlign: 'left', cursor: 'pointer' } as React.CSSProperties,
  barBtn: { height: '40px', padding: '0 14px', border: '1px solid #334155', borderRadius: '10px', background: 'none', fontFamily: 'inherit', fontSize: '15px', fontWeight: 500, color: '#fff', cursor: 'pointer' } as React.CSSProperties,
  srOnly: { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' } as React.CSSProperties,
  overlay: { position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.4)', zIndex: 9990, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '64px 16px', overflowY: 'auto' } as React.CSSProperties,
  dialog: { background: '#fff', borderRadius: '24px', padding: '28px', width: '100%', boxSizing: 'border-box', boxShadow: '0 30px 60px -20px rgba(15,23,42,0.45)', display: 'flex', flexDirection: 'column', gap: '18px' } as React.CSSProperties,
  h2: { margin: 0, fontSize: '22px', fontWeight: 600, color: '#0F172A' } as React.CSSProperties,
};

// Hover and keyboard-focus styles (inline styles can't do these)
const CSS = `
.ml-root button:focus-visible, .ml-root input:focus-visible, .ml-root select:focus-visible { outline: 3px solid #A5B4FC; outline-offset: 2px; }
.ml-row:hover td { background: #F8FAFC; }
.ml-row.ml-sel td, .ml-row.ml-sel:hover td { background: #EEF2FF; }
.ml-icon:hover { background: #F1F5F9 !important; }
.ml-item:hover:not(:disabled) { background: #F1F5F9 !important; }
.ml-nav:hover { background: #F8FAFC; }
.ml-title:hover { color: #4F46E5 !important; text-decoration: underline; }
.ml-bar:hover { background: #1E293B !important; }
.ml-pill:hover { border-color: #A5B4FC !important; }
`;

// ── Component ───────────────────────────────────────────────────────────────
export const MyLibrary: React.FC = () => {
  const { getToken, userId } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const replaceTargetRef = useRef<LibFile | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const rootRef = useRef<HTMLDivElement>(null);
  const [font, setFont] = useState('inherit');
  useEffect(() => { if (rootRef.current) setFont(window.getComputedStyle(rootRef.current).fontFamily); }, []);

  const [files, setFiles]       = useState<LibFile[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  // Filters
  const [view, setView]               = useState<View>('all');
  const [search, setSearch]           = useState('');
  const [skillFilter, setSkillFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [unitFilter, setUnitFilter]   = useState('');
  const [typeFilter, setTypeFilter]   = useState('');
  const [sortKey, setSortKey]         = useState<SortKey>('added');
  const [sortDir, setSortDir]         = useState<'asc' | 'desc'>('desc');

  // Selection, menus
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [menu, setMenu]         = useState<Menu | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);

  // Single edit
  const [editRow, setEditRow] = useState<LibFile | null>(null);
  const [fTitle, setFTitle]   = useState('');
  const [fSkill, setFSkill]   = useState('');
  const [fLevel, setFLevel]   = useState('');
  const [fUnit, setFUnit]     = useState('');
  const [fType, setFType]     = useState('');
  const [fTags, setFTags]     = useState('');
  const [isSaving, setSaving] = useState(false);

  // Upload
  const [uploadOpen, setUploadOpen] = useState(false);
  const [pending, setPending]       = useState<Pending[]>([]);
  const [uSkill, setUSkill] = useState('');
  const [uType, setUType]   = useState('');
  const [uLevel, setULevel] = useState('');
  const [uUnit, setUUnit]   = useState('');
  const [uTags, setUTags]   = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // Bulk edit
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bSkill, setBSkill] = useState('');
  const [bType, setBType]   = useState('');
  const [bLevel, setBLevel] = useState('');
  const [bUnit, setBUnit]   = useState('');
  const [bTags, setBTags]   = useState('');

  // Preview, share, confirm, toast
  const [preview, setPreview]       = useState<LibFile | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [share, setShare]           = useState<{ row: LibFile; url: string; until: Date } | null>(null);
  const [copied, setCopied]         = useState(false);
  const [qrFull, setQrFull]         = useState(false);
  const qrFullRef = useRef<HTMLDivElement>(null);
  const previewIdRef = useRef<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [confirm, setConfirm]       = useState<Confirm | null>(null);
  const [toast, setToast]           = useState<Toast | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success', actions?: ToastAction[]) => {
    window.clearTimeout(toastTimer.current);
    setToast({ text, type, actions });
    toastTimer.current = window.setTimeout(() => setToast(null), actions ? 8000 : 4000);
  };

  const sb = async () => getSupabaseClient((await getToken({ template: 'supabase' })) || '');

  // ── Data ──────────────────────────────────────────────────────────────────
  const fetchFiles = async (showLoading = false) => {
    if (showLoading) setLoading(true);
    try {
      const supabase = await sb();
      const PAGE = 1000;
      const all: LibFile[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase
          .from('library_files')
          .select('*')
          .order('created_at', { ascending: false })
          .range(from, from + PAGE - 1);
        if (error) throw error;
        all.push(...((data || []) as LibFile[]));
        if (!data || data.length < PAGE) break;
      }
      setFiles(all);
      setLoadError(false);
    } catch (e) { console.error(e); setLoadError(true); showToast('Could not load your library.', 'error'); }
    finally { setLoading(false); }
  };
  useEffect(() => { fetchFiles(true); }, []);

  // Patch rows locally (keeps the screen in step without a reload)
  const patchLocal = (ids: string[], patch: (f: LibFile) => Partial<LibFile>) =>
    setFiles(prev => prev.map(f => ids.includes(f.id) ? { ...f, ...patch(f) } : f));

  // Escape closes the top-most layer; scrolling closes the row menu
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirm) setConfirm(null);
      else if (qrFull) closeQrFull();
      else if (share) setShare(null);
      else if (editRow) setEditRow(null);
      else if (bulkOpen) setBulkOpen(false);
      else if (uploadOpen && !progress) setUploadOpen(false);
      else if (preview) setPreview(null);
      else if (menu) setMenu(null);
      else if (moveOpen) setMoveOpen(false);
    };
    const onScroll = () => setMenu(null);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('scroll', onScroll, true); };
  }, [confirm, qrFull, share, editRow, bulkOpen, uploadOpen, progress, preview, menu, moveOpen]);

  const menuOpenerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (menu) menuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
    else if (menuOpenerRef.current) { menuOpenerRef.current.focus({ preventScroll: true }); menuOpenerRef.current = null; }
  }, [menu?.id, menu?.mode]);

  useEffect(() => {
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');
    const stop = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => { window.removeEventListener('dragover', stop); window.removeEventListener('drop', stop); };
  }, []);

  // ── Storage summary ─────────────────────────────────────────────────────────
  const usedBytes = useMemo(() => files.reduce((s, f) => s + (Number(f.file_size) || 0), 0), [files]);
  const usedPct   = (usedBytes / QUOTA_BYTES) * 100;
  const largest   = useMemo(() => files.reduce<LibFile | null>((m, f) => (Number(f.file_size) || 0) > (Number(m?.file_size) || 0) ? f : m, null), [files]);

  const unitOptions = useMemo(
    () => Array.from(new Set(files.map(f => unitLabel(f.unit)).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    [files]);

  // ── Filtering + sorting ─────────────────────────────────────────────────────
  const starredCount = files.filter(f => f.starred).length;
  const recentCount  = files.filter(isRecent).length;
  const needsCount   = files.filter(needsDetails).length;

  // Everything except the material filter (so the material buttons can show counts)
  const base = useMemo(() => {
    const q = search.trim().toLowerCase();
    return files.filter(f => {
      if (view === 'starred' && !f.starred) return false;
      if (view === 'recent' && !isRecent(f)) return false;
      if (view === 'needs' && !needsDetails(f)) return false;
      if (skillFilter && f.skill !== skillFilter) return false;
      if (levelFilter && f.level !== levelFilter) return false;
      if (unitFilter && unitKey(f.unit) !== unitKey(unitFilter)) return false;
      if (q) {
        const hay = `${f.title || ''} ${(f.tags || []).join(' ')} ${f.file_name || ''} ${unitLabel(f.unit)} ${f.skill || ''} ${matOne(f.type)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [files, view, search, skillFilter, levelFilter, unitFilter]);

  const visible = useMemo(() => {
    const out = base.filter(f => !typeFilter || f.type === typeFilter);
    const dir = sortDir === 'asc' ? 1 : -1;
    if (view === 'recent') {
      return [...out].sort((a, b) => (b.last_downloaded_at || '').localeCompare(a.last_downloaded_at || ''));
    }
    return [...out].sort((a, b) => {
      if (sortKey === 'title') return dir * (a.title || '').localeCompare(b.title || '', undefined, { numeric: true, sensitivity: 'base' });
      if (sortKey === 'size') return dir * ((Number(a.file_size) || 0) - (Number(b.file_size) || 0));
      return dir * (new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    });
  }, [base, typeFilter, sortKey, sortDir, view]);

  const sortBy = (k: SortKey) => {
    if (view === 'recent') setView('all');
    if (sortKey === k) setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    else { setSortKey(k); setSortDir(k === 'title' ? 'asc' : 'desc'); }
  };
  const sortOn = (k: SortKey) => view !== 'recent' && sortKey === k;
  const arrow  = (k: SortKey) => sortOn(k) ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '';
  const ariaSort = (k: SortKey): 'ascending' | 'descending' | 'none' => sortOn(k) ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none';

  const chips: { label: string; clear: () => void }[] = [];
  if (view === 'starred') chips.push({ label: 'Starred', clear: () => setView('all') });
  if (view === 'recent')  chips.push({ label: 'Recently used', clear: () => setView('all') });
  if (view === 'needs')   chips.push({ label: 'Needs details', clear: () => setView('all') });
  if (skillFilter) chips.push({ label: skillFilter, clear: () => setSkillFilter('') });
  if (typeFilter)  chips.push({ label: MATERIALS.find(m => m.key === typeFilter)?.many || typeFilter, clear: () => setTypeFilter('') });
  if (levelFilter) chips.push({ label: levelFilter, clear: () => setLevelFilter('') });
  if (unitFilter)  chips.push({ label: unitLabel(unitFilter), clear: () => setUnitFilter('') });
  if (search.trim()) chips.push({ label: `"${search.trim()}"`, clear: () => setSearch('') });
  const resetSort = () => { setSortKey('added'); setSortDir('desc'); };
  const isDefaultSort = view === 'recent' || (sortKey === 'added' && sortDir === 'desc');
  if (!isDefaultSort) {
    const sortLabel = sortKey === 'size' ? (sortDir === 'desc' ? 'Largest first' : 'Smallest first')
      : sortKey === 'title' ? (sortDir === 'asc' ? 'Title A to Z' : 'Title Z to A') : 'Oldest first';
    chips.push({ label: sortLabel, clear: resetSort });
  }
  const clearAll = () => { setView('all'); setSkillFilter(''); setTypeFilter(''); setLevelFilter(''); setUnitFilter(''); setSearch(''); resetSort(); };
  const largestFirst = view !== 'recent' && sortKey === 'size' && sortDir === 'desc';

  // ── Selection (scoped to what's visible) ─────────────────────────────────────
  const visibleSelected = visible.filter(f => selected.has(f.id));
  const selCount = visibleSelected.length;
  const allVisibleSelected = visible.length > 0 && visible.every(f => selected.has(f.id));
  const toggleSelect = (id: string) => setSelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleSelectAll = () => setSelected(prev => {
    const n = new Set(prev);
    if (allVisibleSelected) visible.forEach(f => n.delete(f.id)); else visible.forEach(f => n.add(f.id));
    return n;
  });
  const clearSelection = () => { setSelected(new Set()); setMoveOpen(false); };
  const pickView  = (v: View) => { setView(v); setSkillFilter(''); clearSelection(); setMenu(null); };
  const pickSkill = (k: string) => { setSkillFilter(skillFilter === k ? '' : k); setView('all'); clearSelection(); setMenu(null); };

  // ── Row menu (fixed position so the table's scroll box can't cut it off) ─────
  const openMenu = (e: React.MouseEvent<HTMLButtonElement>, id: string) => {
    if (menu?.id === id) { setMenu(null); return; }
    menuOpenerRef.current = e.currentTarget;
    const r = e.currentTarget.getBoundingClientRect();
    const spaceBelow = window.innerHeight - r.bottom;
    const top = spaceBelow < 300 ? Math.max(8, r.top - 300) : r.bottom + 6;
    setMenu({ id, top, right: Math.max(8, window.innerWidth - r.right), mode: 'main' });
    setMoveOpen(false);
  };
  const menuRow = menu ? files.find(f => f.id === menu.id) || null : null;

  // ── Move to skill ───────────────────────────────────────────────────────────
  const moveFiles = async (ids: string[], skill: string) => {
    if (!ids.length) return;
    const prev = new Map(files.filter(f => ids.includes(f.id)).map(f => [f.id, f.skill]));
    patchLocal(ids, () => ({ skill }));
    setMenu(null); setMoveOpen(false); setSelected(new Set());
    try {
      const supabase = await sb();
      const { error } = await supabase.from('library_files')
        .update({ skill, updated_at: new Date().toISOString() }).in('id', ids);
      if (error) throw error;
      showToast(`Moved ${plural(ids.length, 'file')} to ${skill}`, 'success', [
        { label: `Open ${skill}`, run: () => { setToast(null); setView('all'); setTypeFilter(''); setLevelFilter(''); setUnitFilter(''); setSearch(''); setSkillFilter(skill); } },
        { label: 'Undo', primary: true, run: () => { setToast(null); undoMove(prev); } },
      ]);
    } catch (e) { console.error(e); showToast('Could not move the files. Try again.', 'error'); fetchFiles(); }
  };
  const undoMove = async (prev: Map<string, string | null>) => {
    setFiles(fs => fs.map(f => prev.has(f.id) ? { ...f, skill: prev.get(f.id) ?? null } : f));
    try {
      const supabase = await sb();
      const groups = new Map<string, string[]>();
      prev.forEach((skill, id) => { const k = skill ?? ''; groups.set(k, [...(groups.get(k) || []), id]); });
      for (const [skill, ids] of groups) {
        const { error } = await supabase.from('library_files')
          .update({ skill: skill || null, updated_at: new Date().toISOString() }).in('id', ids);
        if (error) throw error;
      }
      showToast('Move undone');
    } catch (e) { console.error(e); showToast('Could not undo. Try again.', 'error'); fetchFiles(); }
  };
  const moveOptions = (ids: string[]) => {
    const cur = files.filter(f => ids.includes(f.id)).map(f => f.skill);
    const same = cur.length > 0 && cur.every(s => s === cur[0]) ? cur[0] : null;
    return SKILLS.map(k => ({ skill: k, current: k === same }));
  };

  // ── Star ────────────────────────────────────────────────────────────────────
  const setStar = async (ids: string[], value: boolean) => {
    patchLocal(ids, () => ({ starred: value }));
    try {
      const supabase = await sb();
      const { error } = await supabase.from('library_files').update({ starred: value }).in('id', ids);
      if (error) throw error;
    } catch (e) { console.error(e); showToast('Could not save the star.', 'error'); fetchFiles(); }
  };

  // ── Edit (single) ───────────────────────────────────────────────────────────
  const openEdit = (row: LibFile) => {
    setFTitle(row.title || ''); setFSkill(row.skill || ''); setFLevel(row.level || '');
    setFUnit(row.unit || ''); setFType(row.type || ''); setFTags((row.tags || []).join(', '));
    setEditRow(row); setMenu(null);
  };
  const saveEdit = async () => {
    if (!editRow) return;
    if (!fTitle.trim()) { showToast('Give it a title first.', 'error'); return; }
    setSaving(true);
    try {
      const patch = {
        title: fTitle.trim(), skill: fSkill || null, level: fLevel || null, unit: fUnit.trim() || null,
        type: fType || null, tags: parseTags(fTags), updated_at: new Date().toISOString(),
      };
      const supabase = await sb();
      const { error } = await supabase.from('library_files').update(patch).eq('id', editRow.id);
      if (error) throw error;
      patchLocal([editRow.id], () => patch);
      if (preview?.id === editRow.id) setPreview({ ...preview, ...patch });
      setEditRow(null);
      showToast('Saved');
    } catch (e) { console.error(e); showToast('Something went wrong. Try again.', 'error'); }
    finally { setSaving(false); }
  };

  // ── Bulk edit ───────────────────────────────────────────────────────────────
  const openBulk = () => { setBSkill(''); setBType(''); setBLevel(''); setBUnit(''); setBTags(''); setBulkOpen(true); setMoveOpen(false); };
  const saveBulk = async () => {
    const rows = visibleSelected;
    const common: Record<string, any> = {};
    if (bSkill) common.skill = bSkill;
    if (bType) common.type = bType;
    if (bLevel) common.level = bLevel;
    if (bUnit.trim()) common.unit = bUnit.trim();
    const addTags = parseTags(bTags);
    if (!Object.keys(common).length && !addTags.length) { setBulkOpen(false); return; }
    setSaving(true);
    try {
      const supabase = await sb();
      const now = new Date().toISOString();
      if (addTags.length) {
        // Tags are added to each file's own tags, so each file is saved on its own
        const results = await Promise.all(rows.map(r => {
          const tags = Array.from(new Set([...(r.tags || []), ...addTags]));
          return supabase.from('library_files').update({ ...common, tags, updated_at: now }).eq('id', r.id);
        }));
        const failed = results.find(r => r.error);
        if (failed) throw failed.error;
        setFiles(prev => prev.map(f => rows.some(r => r.id === f.id)
          ? { ...f, ...common, tags: Array.from(new Set([...(f.tags || []), ...addTags])) } : f));
      } else {
        const ids = rows.map(r => r.id);
        const { error } = await supabase.from('library_files').update({ ...common, updated_at: now }).in('id', ids);
        if (error) throw error;
        patchLocal(ids, () => common);
      }
      setBulkOpen(false); setSelected(new Set());
      showToast(`Saved ${plural(rows.length, 'file')}`);
    } catch (e) { console.error(e); showToast('Some changes were not saved. Try again.', 'error'); fetchFiles(); }
    finally { setSaving(false); }
  };

  // ── Upload (several files) ──────────────────────────────────────────────────
  const isDuplicate = (file: File) => {
    const n = file.name.toLowerCase(); const t = stripExt(file.name).toLowerCase();
    return files.some(f => (f.file_name || '').toLowerCase() === n || (f.title || '').toLowerCase() === t);
  };
  const addPending = (list: FileList | File[]) => {
    const arr = Array.from(list);
    const tooBig = arr.filter(f => f.size > MAX_MB * 1024 * 1024);
    const ok = arr.filter(f => f.size <= MAX_MB * 1024 * 1024);
    if (tooBig.length) showToast(`${plural(tooBig.length, 'file')} over ${MAX_MB} MB left out.`, 'error');
    setPending(prev => {
      const fresh = ok.filter(file => !prev.some(p => p.file.name === file.name && p.file.size === file.size));
      return [...prev, ...fresh.map(file => ({ key: crypto.randomUUID(), file, title: stripExt(file.name), dup: isDuplicate(file) }))];
    });
  };
  const openUpload = (initial?: FileList | File[]) => {
    setPending([]); setUSkill(skillFilter || ''); setUType(typeFilter || ''); setULevel(levelFilter || ''); setUUnit(unitFilter || ''); setUTags('');
    setUploadOpen(true);
    if (initial && initial.length) addPending(initial);
  };
  const onPickFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files ? Array.from(e.target.files) : [];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!list.length) return;
    if (uploadOpen) addPending(list); else openUpload(list);
  };
  const pendingBytes = pending.reduce((s, p) => s + p.file.size, 0);
  const overQuota = usedBytes + pendingBytes > QUOTA_BYTES;

  const handleUpload = async () => {
    if (!pending.length) return;
    if (pending.some(p => !p.title.trim())) { showToast('Every file needs a title.', 'error'); return; }
    if (overQuota) { showToast(`Not enough space. These files would go over ${QUOTA_LABEL}.`, 'error'); return; }
    let failed = 0;
    const done: string[] = [];
    setProgress({ done: 0, total: pending.length });
    for (let i = 0; i < pending.length; i++) {
      const p = pending[i];
      const path = `${crypto.randomUUID()}-${safeName(p.file.name)}`;
      try {
        const { error: upErr } = await (await sb()).storage.from(BUCKET)
          .upload(path, p.file, { upsert: false, contentType: p.file.type || undefined });
        if (upErr) throw upErr;
        const supabase = await sb();
        const { error: insErr } = await supabase.from('library_files').insert([{
          title: p.title.trim(),
          skill: uSkill || null,
          level: uLevel || null,
          unit: uUnit.trim() || null,
          type: uType || (['PPT', 'PPTX', 'KEY'].includes(extOf(p.file.name)) ? 'Presentation' : null),
          tags: parseTags(uTags),
          storage_path: path,
          file_name: p.file.name,
          file_size: p.file.size,
          mime_type: p.file.type || null,
          owner_id: userId || null,
        }]);
        if (insErr) { await supabase.storage.from(BUCKET).remove([path]); throw insErr; }
        done.push(p.key);
      } catch (e) { console.error(e); failed++; }
      setProgress({ done: i + 1, total: pending.length });
    }
    setProgress(null);
    await fetchFiles();
    if (failed) {
      setPending(prev => prev.filter(p => !done.includes(p.key)));
      showToast(`${plural(done.length, 'file')} added. ${failed} could not be uploaded; they are still in the list.`, 'error');
    } else {
      setUploadOpen(false); setPending([]);
      showToast(`Added ${plural(done.length, 'file')} to your library`, 'success',
        chips.length ? [{ label: 'Show all files', primary: true, run: () => { setToast(null); clearAll(); } }] : undefined);
    }
  };

  // ── Signed links, downloads, share ─────────────────────────────────────────
  const signedUrl = async (row: LibFile, seconds = 60, asDownload = true): Promise<string> => {
    const supabase = await sb();
    const { data, error } = await supabase.storage.from(BUCKET)
      .createSignedUrl(row.storage_path, seconds, asDownload ? { download: row.file_name || true } : undefined);
    if (error || !data) throw error || new Error('No link');
    return data.signedUrl;
  };
  const markDownloaded = async (ids: string[]) => {
    const now = new Date().toISOString();
    patchLocal(ids, () => ({ last_downloaded_at: now }));
    try { const supabase = await sb(); await supabase.from('library_files').update({ last_downloaded_at: now }).in('id', ids); }
    catch (e) { console.error(e); }
  };
  const clickLink = (url: string, name: string) => {
    const a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
  };
  const handleDownload = async (row: LibFile) => {
    setMenu(null);
    try { clickLink(await signedUrl(row), row.file_name || 'download'); markDownloaded([row.id]); }
    catch (e) { console.error(e); showToast('Could not download the file.', 'error'); }
  };
  const handleBulkDownload = async () => {
    if (!visibleSelected.length) return;
    let failed = 0;
    const ok: string[] = [];
    for (const row of visibleSelected) {
      try { clickLink(await signedUrl(row), row.file_name || 'download'); ok.push(row.id); }
      catch (e) { console.error(e); failed++; }
      await new Promise(r => setTimeout(r, 400));
    }
    if (ok.length) markDownloaded(ok);
    if (failed) showToast(`${plural(failed, 'file')} could not be downloaded.`, 'error');
  };
  const openShare = async (row: LibFile) => {
    setMenu(null); setCopied(false); setQrFull(false);
    try {
      const url = await signedUrl(row, SHARE_DAYS * 24 * 60 * 60, false);
      setShare({ row, url, until: new Date(Date.now() + SHARE_DAYS * 24 * 60 * 60 * 1000) });
      markDownloaded([row.id]);
    } catch (e) { console.error(e); showToast('Could not make a link.', 'error'); }
  };
  const openQrFull = () => {
    setQrFull(true);
    // Real full screen where the browser allows it; the white overlay works either way
    setTimeout(() => { qrFullRef.current?.requestFullscreen?.().catch(() => {}); }, 0);
  };
  const closeQrFull = () => {
    setQrFull(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
  useEffect(() => {
    const onFs = () => { if (!document.fullscreenElement) setQrFull(false); };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);
  const copyShare = async () => {
    if (!share) return;
    try { await navigator.clipboard.writeText(share.url); setCopied(true); }
    catch { showToast('Could not copy. Select the link and copy it yourself.', 'error'); }
  };

  // ── Preview ────────────────────────────────────────────────────────────────
  const openPreview = async (row: LibFile) => {
    setMenu(null); setPreview(row); setPreviewUrl(''); previewIdRef.current = row.id;
    if (!canPreview(row)) return;
    try {
      const url = await signedUrl(row, 600, false);
      if (previewIdRef.current === row.id) setPreviewUrl(url);
    }
    catch (e) { console.error(e); }
  };

  // ── Replace file ───────────────────────────────────────────────────────────
  const startReplace = (row: LibFile) => { setMenu(null); replaceTargetRef.current = row; replaceInputRef.current?.click(); };
  const onPickReplace = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (replaceInputRef.current) replaceInputRef.current.value = '';
    const row = replaceTargetRef.current;
    if (!file || !row) return;
    if (file.size > MAX_MB * 1024 * 1024) { showToast(`File too large. Limit ${MAX_MB} MB.`, 'error'); return; }
    setConfirm({
      title: 'Replace this file?',
      body: `"${row.title}" will use ${file.name} (${fmtSize(file.size)}) from now on. The old file is deleted. Title, skill, level, unit, material and tags stay the same.`,
      confirmLabel: 'Replace file',
      onConfirm: () => doReplace(row, file),
    });
  };
  const doReplace = async (row: LibFile, file: File) => {
    setConfirm(null);
    showToast(`Replacing "${row.title}"…`);
    const path = `${crypto.randomUUID()}-${safeName(file.name)}`;
    try {
      const { error: upErr } = await (await sb()).storage.from(BUCKET).upload(path, file, { upsert: false, contentType: file.type || undefined });
      if (upErr) throw upErr;
      const supabase = await sb();
      const patch = { storage_path: path, file_name: file.name, file_size: file.size, mime_type: file.type || null, updated_at: new Date().toISOString() };
      const { error } = await supabase.from('library_files').update(patch).eq('id', row.id);
      if (error) { await supabase.storage.from(BUCKET).remove([path]); throw error; }
      await supabase.storage.from(BUCKET).remove([row.storage_path]);
      patchLocal([row.id], () => patch);
      if (preview?.id === row.id) openPreview({ ...row, ...patch });
      showToast('File replaced');
    } catch (e) { console.error(e); showToast('Could not replace the file.', 'error'); }
  };

  // ── Delete (single + bulk) ─────────────────────────────────────────────────
  const deleteRows = async (rows: LibFile[]) => {
    setConfirm(null);
    if (!rows.length) return;
    const ids = rows.map(r => r.id);
    setFiles(prev => prev.filter(f => !ids.includes(f.id)));
    setSelected(prev => { const n = new Set(prev); ids.forEach(id => n.delete(id)); return n; });
    if (preview && ids.includes(preview.id)) setPreview(null);
    try {
      const supabase = await sb();
      const { error } = await supabase.from('library_files').delete().in('id', ids);
      if (error) throw error;
      const { error: stErr } = await supabase.storage.from(BUCKET).remove(rows.map(r => r.storage_path));
      if (stErr) console.error('Rows deleted, but some stored files were not removed:', stErr);
      showToast(rows.length === 1 ? 'Deleted' : `${plural(rows.length, 'file')} deleted`);
    } catch (e) { console.error(e); showToast('Failed to delete. Try again.', 'error'); fetchFiles(); }
  };
  const askDelete = (row: LibFile) => {
    setMenu(null);
    setConfirm({ title: 'Delete this file?', body: `"${row.title}" will be permanently removed from your library. This cannot be undone.`, confirmLabel: 'Yes, delete', danger: true, onConfirm: () => deleteRows([row]) });
  };
  const askBulkDelete = () => {
    const rows = visibleSelected;
    setConfirm({ title: `Delete ${plural(rows.length, 'file')}?`, body: `The selected ${rows.length === 1 ? 'file' : 'files'} will be permanently removed from your library. This cannot be undone.`, confirmLabel: 'Yes, delete', danger: true, onConfirm: () => deleteRows(rows) });
  };

  // ── Render pieces ──────────────────────────────────────────────────────────
  const navBtn = (on: boolean): React.CSSProperties => ({
    display: 'flex', alignItems: 'center', gap: '10px', width: '100%', height: '42px', padding: '0 12px', border: 'none', borderRadius: '10px',
    background: on ? '#EEF2FF' : 'transparent', color: on ? '#4338CA' : '#334155', fontFamily: 'inherit', fontSize: '15px', fontWeight: on ? 600 : 500, cursor: 'pointer', textAlign: 'left',
  });
  const badge = (on: boolean, warn = false): React.CSSProperties => ({
    minWidth: '24px', height: '22px', padding: '0 7px', boxSizing: 'border-box', borderRadius: '9999px',
    background: warn ? '#FEF3C7' : on ? '#E0E7FF' : '#F1F5F9', color: warn ? '#92400E' : on ? '#4338CA' : '#64748B',
    fontSize: '12px', fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  });

  const views: [View, string, number][] = [['all', 'All files', files.length], ['starred', 'Starred', starredCount], ['recent', 'Recently used', recentCount], ['needs', 'Needs details', needsCount]];

  const materialPills = [{ key: '', many: 'All materials' }, ...MATERIALS].map(m => {
    const on = typeFilter === m.key;
    const count = m.key ? base.filter(f => f.type === m.key).length : base.length;
    return (
      <button key={m.key || 'all'} className="ml-pill" onClick={() => setTypeFilter(on ? '' : m.key)} aria-pressed={on}
        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', height: '36px', padding: '0 10px 0 12px', border: `1px solid ${on ? '#4F46E5' : '#E2E8F0'}`, borderRadius: '9999px', background: on ? '#4F46E5' : '#fff', color: on ? '#fff' : count ? '#334155' : '#94A3B8', fontFamily: 'inherit', fontSize: '14px', fontWeight: on ? 600 : 500, cursor: 'pointer' }}>
        {m.many}
        <span style={{ minWidth: '20px', height: '20px', padding: '0 6px', boxSizing: 'border-box', borderRadius: '9999px', background: on ? 'rgba(255,255,255,0.22)' : '#F1F5F9', color: on ? '#fff' : '#64748B', fontSize: '12px', fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{count}</span>
      </button>
    );
  });

  const missing = (text: string) => <span style={{ color: '#B45309', fontWeight: 600 }}>{text}</span>;

  const selectedIds = visibleSelected.map(f => f.id);

  return (
    <div ref={rootRef} className="ml-root"
      onDragOver={e => { if (Array.from(e.dataTransfer.types).includes('Files')) e.preventDefault(); }}
      onDrop={e => { if (e.dataTransfer.files?.length && !uploadOpen) { e.preventDefault(); openUpload(e.dataTransfer.files); } }}
      style={{ backgroundColor: '#fff', borderRadius: '32px', padding: '28px', border: '1px solid #E2E8F0', boxShadow: '0 10px 30px rgba(0,0,0,0.02)', color: '#0F172A' }}>
      <style>{CSS}</style>
      <input ref={fileInputRef} type="file" multiple onChange={onPickFiles} style={{ display: 'none' }} />
      <input ref={replaceInputRef} type="file" onChange={onPickReplace} style={{ display: 'none' }} />

      {/* Header */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '16px', paddingBottom: '22px', borderBottom: '1px solid #EEF2F7' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <h2 style={{ margin: 0, fontSize: '28px', fontWeight: 600, letterSpacing: '-0.5px' }}>My Library</h2>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', background: '#F1F5F9', color: '#475569', borderRadius: '9999px', padding: '3px 10px 3px 8px', fontSize: '13px', fontWeight: 600 }}><IconLock /> Private</span>
          </div>
          <p style={{ margin: '4px 0 0', fontSize: '15px', color: '#64748B' }}>{isLoading ? 'Only visible to you' : `${plural(files.length, 'file')} · Only visible to you`}</p>
        </div>
        <button onClick={() => openUpload()} style={S.primary}><IconUpload c="#fff" /> Upload files</button>
      </div>

      {isLoading ? (
        <div style={{ textAlign: 'center', padding: '60px', color: '#64748B' }}>Loading...</div>
      ) : loadError && files.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 20px', marginTop: '24px', background: '#FEF2F2', borderRadius: '20px', border: '1px solid #FECACA' }}>
          <h3 style={{ margin: '0 0 6px', fontSize: '20px', fontWeight: 600 }}>Your library could not be loaded</h3>
          <p style={{ color: '#7F1D1D', margin: '0 0 20px' }}>Your files are safe. Check your internet connection and try again.</p>
          <button onClick={() => fetchFiles(true)} style={S.primary}>Try again</button>
        </div>
      ) : files.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 20px', marginTop: '24px', background: '#F8FAFC', borderRadius: '20px', border: '2px dashed #E2E8F0' }}>
          <h3 style={{ margin: '0 0 6px', fontSize: '20px', fontWeight: 600 }}>Your library is empty</h3>
          <p style={{ color: '#64748B', margin: '0 0 20px' }}>Upload your first lesson or activity to get started.</p>
          <button onClick={() => openUpload()} style={S.primary}><IconUpload c="#fff" /> Upload files</button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '28px', marginTop: '24px', alignItems: 'flex-start' }}>

          {/* Sidebar */}
          <nav aria-label="Library" style={{ flex: '1 1 220px', maxWidth: '240px', display: 'flex', flexDirection: 'column', gap: '22px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              {views.map(([v, label, count]) => {
                const on = view === v && !skillFilter;
                return (
                  <button key={v} className={on ? '' : 'ml-nav'} onClick={() => pickView(v)} aria-current={on ? 'page' : undefined} style={{ ...navBtn(on), justifyContent: 'space-between' }}>
                    <span>{label}</span><span style={badge(on, v === 'needs' && count > 0)}>{count}</span>
                  </button>
                );
              })}
            </div>
            <div>
              <div style={{ padding: '0 12px 6px', fontSize: '12px', fontWeight: 700, letterSpacing: '0.8px', textTransform: 'uppercase', color: '#64748B' }}>Skills</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                {SKILLS.map(k => {
                  const on = skillFilter === k;
                  return (
                    <button key={k} className={on ? '' : 'ml-nav'} onClick={() => pickSkill(k)} aria-pressed={on} style={{ ...navBtn(on), height: '40px' }}>
                      <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: SKILL_DOT[k], flexShrink: 0 }} />
                      <span style={{ flex: 1 }}>{k}</span>
                      <span style={{ fontSize: '13px', color: '#64748B' }}>{files.filter(f => f.skill === k).length}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div style={{ border: '1px solid #E2E8F0', borderRadius: '16px', padding: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: '14px', gap: '8px' }}>
                <span style={{ fontWeight: 600 }}>Storage</span>
                <span style={{ color: '#64748B' }}>{fmtSize(usedBytes)} of {QUOTA_LABEL}</span>
              </div>
              <div role="progressbar" aria-label="Storage used" aria-valuenow={Math.round(usedPct)} aria-valuemin={0} aria-valuemax={100} style={{ height: '6px', borderRadius: '9999px', background: '#EEF2F7', margin: '10px 0 12px', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${Math.min(100, Math.max(usedPct, 2))}%`, background: usedPct > 85 ? '#DC2626' : '#4F46E5', borderRadius: '9999px', transition: 'width 0.3s' }} />
              </div>
              <div style={{ fontSize: '13px', color: '#64748B', lineHeight: 1.45 }}>
                {usedPct < 1 ? 'Less than 1%' : `${Math.round(usedPct)}%`} used
                {largest && <><br />Largest: <span style={{ color: '#334155' }}>{largest.title} · {fmtSize(largest.file_size)}</span></>}
              </div>
              <button onClick={() => { if (largestFirst) resetSort(); else { pickView('all'); setSortKey('size'); setSortDir('desc'); } }} style={{ marginTop: '8px', padding: 0, border: 'none', background: 'none', fontFamily: 'inherit', fontSize: '13px', fontWeight: 600, color: '#4F46E5', cursor: 'pointer' }}>{largestFirst ? 'Back to newest first' : 'Show largest files first'}</button>
            </div>
          </nav>

          {/* Main column */}
          <main style={{ flex: '999 1 560px', minWidth: 0, paddingBottom: selCount > 0 ? '84px' : 0 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <label style={{ position: 'relative', flex: '1 1 260px', minWidth: 0 }}>
                <span style={S.srOnly}>Search your files</span>
                <span style={{ position: 'absolute', left: '14px', top: '13px', display: 'flex' }}><IconSearch /></span>
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search titles, tags and units"
                  style={{ width: '100%', boxSizing: 'border-box', height: '44px', padding: '0 14px 0 42px', border: '1px solid #E2E8F0', borderRadius: '12px', fontFamily: 'inherit', fontSize: '15px', color: '#0F172A', background: '#fff' }} />
              </label>
              <select aria-label="Level" value={levelFilter} onChange={e => setLevelFilter(e.target.value)} style={{ ...S.select, flex: '0 0 130px' }}>
                <option value="">All levels</option>
                {LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
              <select aria-label="Unit" value={unitFilter} onChange={e => setUnitFilter(e.target.value)} disabled={!unitOptions.length} style={{ ...S.select, flex: '0 0 130px' }}>
                <option value="">All units</option>
                {unitOptions.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>

            <div role="group" aria-label="Material" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '12px' }}>{materialPills}</div>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', minHeight: '32px', margin: '12px 0' }}>
              <span style={{ fontSize: '15px', fontWeight: 600, marginRight: '4px' }}>{plural(visible.length, 'file')}{selCount > 0 && <span style={{ color: '#4F46E5' }}> · {selCount} selected</span>}</span>
              {chips.map(c => (
                <button key={c.label} onClick={c.clear} aria-label={`Remove filter ${c.label}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', height: '30px', padding: '0 8px 0 12px', border: '1px solid #C7D2FE', borderRadius: '9999px', background: '#EEF2FF', color: '#4338CA', fontFamily: 'inherit', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}>
                  {c.label}<IconClose s={14} c="#4338CA" />
                </button>
              ))}
              {chips.length > 0 && <button onClick={clearAll} style={{ height: '30px', padding: '0 8px', border: 'none', background: 'none', fontFamily: 'inherit', fontSize: '14px', fontWeight: 600, color: '#64748B', cursor: 'pointer' }}>Clear all</button>}
            </div>

            {view === 'needs' && visible.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px', marginBottom: '12px', padding: '14px 16px', background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: '14px', fontSize: '15px', color: '#78350F', lineHeight: 1.45 }}>
                <span style={{ flex: '1 1 360px' }}>These files are missing a skill or a material, so they do not show up when you filter. Select them and choose Edit details.</span>
                <button onClick={() => setSelected(new Set(visible.map(f => f.id)))} style={{ height: '38px', padding: '0 14px', border: '1px solid #FCD34D', borderRadius: '10px', background: '#fff', fontFamily: 'inherit', fontSize: '14px', fontWeight: 600, color: '#78350F', cursor: 'pointer' }}>Select all {visible.length}</button>
              </div>
            )}

            {visible.length === 0 ? (
              <div style={{ padding: '48px 16px', textAlign: 'center', color: '#64748B', fontSize: '15px', background: '#F8FAFC', borderRadius: '16px', border: '2px dashed #E2E8F0' }}>
                {view === 'needs' && chips.length === 1 ? 'Every file has its details. Nice work.'
                  : view === 'starred' && chips.length === 1 ? 'No starred files yet. Press the star next to a file to keep it here.'
                  : view === 'recent' && chips.length === 1 ? `Files you download or share show here for ${RECENT_DAYS} days.`
                  : <>No files match. <button onClick={clearAll} style={{ padding: 0, border: 'none', background: 'none', fontFamily: 'inherit', fontSize: '15px', fontWeight: 600, color: '#4F46E5', cursor: 'pointer' }}>Clear all filters</button></>}
              </div>
            ) : (
              <div style={{ border: '1px solid #E2E8F0', borderRadius: '16px', overflowX: 'auto' }}>
                <table style={{ width: '100%', minWidth: '760px', tableLayout: 'fixed', borderCollapse: 'separate', borderSpacing: 0, fontSize: '15px' }}>
                  <thead>
                    <tr>
                      <th scope="col" style={{ ...S.th, width: '44px', padding: '0 0 0 16px' }}>
                        <input type="checkbox" aria-label="Select all files shown" checked={allVisibleSelected} onChange={toggleSelectAll} style={{ width: '18px', height: '18px', margin: 0, accentColor: '#4F46E5', cursor: 'pointer' }} />
                      </th>
                      <th scope="col" aria-sort={ariaSort('title')} style={S.th}><button onClick={() => sortBy('title')} style={S.thBtn}>Name{arrow('title')}</button></th>
                      <th scope="col" style={{ ...S.th, width: '128px' }}>Skill</th>
                      <th scope="col" style={{ ...S.th, width: '64px' }}>Level</th>
                      <th scope="col" style={{ ...S.th, width: '84px' }}>Unit</th>
                      <th scope="col" aria-sort={ariaSort('size')} style={{ ...S.th, width: '84px' }}><button onClick={() => sortBy('size')} style={S.thBtn}>Size{arrow('size')}</button></th>
                      <th scope="col" aria-sort={ariaSort('added')} style={{ ...S.th, width: '112px' }}><button onClick={() => sortBy('added')} style={S.thBtn}>Added{arrow('added')}</button></th>
                      <th scope="col" style={{ ...S.th, width: '176px', textAlign: 'right', position: 'sticky', right: 0 }}><span style={S.srOnly}>Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((f, i) => {
                      const isSel = selected.has(f.id);
                      const line = i === visible.length - 1 ? 'none' : '1px solid #EEF2F7';
                      const td: React.CSSProperties = { padding: '0 12px', borderBottom: line, background: isSel ? '#EEF2FF' : '#fff' };
                      return (
                        <tr key={f.id} className={`ml-row${isSel ? ' ml-sel' : ''}`}>
                          <td style={{ ...td, padding: '0 0 0 16px', height: '62px' }}>
                            <input type="checkbox" aria-label={`Select ${f.title}`} checked={isSel} onChange={() => toggleSelect(f.id)} style={{ width: '18px', height: '18px', margin: 0, accentColor: '#4F46E5', cursor: 'pointer' }} />
                          </td>
                          <td style={td}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                              <span style={{ width: '40px', height: '40px', flexShrink: 0, borderRadius: '10px', background: '#F1F5F9', color: '#475569', fontSize: '11px', fontWeight: 700, letterSpacing: '0.3px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{extOf(f.file_name)}</span>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                                  <button className="ml-title" onClick={() => openPreview(f)} title={f.title} style={{ display: 'block', minWidth: 0, maxWidth: '100%', padding: 0, border: 'none', background: 'none', fontFamily: 'inherit', fontSize: '15px', fontWeight: 600, color: '#0F172A', cursor: 'pointer', textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.title}</button>
                                </div>
                                <div style={{ marginTop: '2px', fontSize: '13px', color: '#64748B' }}>{f.type ? matOne(f.type) : missing('No material yet')}</div>
                              </div>
                            </div>
                          </td>
                          <td style={{ ...td, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {f.skill
                              ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#334155' }}><span style={{ width: '8px', height: '8px', borderRadius: '50%', background: SKILL_DOT[f.skill] || '#94A3B8' }} />{f.skill}</span>
                              : missing('Missing')}
                          </td>
                          <td style={{ ...td, color: f.level ? '#334155' : '#94A3B8' }}>{f.level || <span title="Any level">—</span>}</td>
                          <td style={{ ...td, color: '#334155', whiteSpace: 'nowrap' }}>{unitLabel(f.unit)}</td>
                          <td style={{ ...td, color: '#64748B', whiteSpace: 'nowrap' }}>{fmtSize(f.file_size)}</td>
                          <td style={{ ...td, color: '#64748B', whiteSpace: 'nowrap' }}>{fmtDate(f.created_at)}</td>
                          <td style={{ ...td, padding: '0 8px', textAlign: 'right', whiteSpace: 'nowrap', position: 'sticky', right: 0 }}>
                            <button className="ml-icon" onClick={() => setStar([f.id], !f.starred)} aria-label={`${f.starred ? 'Remove the star from' : 'Star'} ${f.title}`} aria-pressed={!!f.starred} title={f.starred ? 'Remove star' : 'Star'} style={S.iconBtn}><IconStar on={!!f.starred} /></button>
                            <button className="ml-icon" onClick={() => handleDownload(f)} aria-label={`Download ${f.title}`} title="Download" style={S.iconBtn}><IconDownload c="#4F46E5" /></button>
                            <button className="ml-icon" onClick={() => openShare(f)} aria-label={`Share ${f.title} with a QR code`} title="Share with a QR code" style={S.iconBtn}><IconQr /></button>
                            <button className="ml-icon" onClick={e => openMenu(e, f.id)} aria-label={`More actions for ${f.title}`} title="More" aria-haspopup="menu" aria-expanded={menu?.id === f.id} style={{ ...S.iconBtn, background: menu?.id === f.id ? '#EEF2FF' : 'none' }}><IconMore /></button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Bulk action bar */}
            {selCount > 0 && createPortal(
              <div className="ml-root" role="region" aria-label="Selected files" style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: '20px', zIndex: 9970, width: 'min(940px, calc(100% - 32px))', boxSizing: 'border-box', fontFamily: font, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px', background: '#0F172A', color: '#fff', borderRadius: '16px', padding: '10px 10px 10px 20px', boxShadow: '0 16px 36px -14px rgba(15,23,42,0.6)' }}>
                <span style={{ fontSize: '15px', fontWeight: 600, marginRight: '10px' }}>{selCount} selected</span>
                <button className="ml-bar" onClick={handleBulkDownload} style={S.barBtn}>Download</button>
                <div style={{ position: 'relative' }}>
                  <button className="ml-bar" onClick={() => setMoveOpen(!moveOpen)} aria-expanded={moveOpen} style={{ ...S.barBtn, display: 'inline-flex', alignItems: 'center', gap: '6px', background: moveOpen ? '#1E293B' : 'none', borderColor: moveOpen ? '#64748B' : '#334155' }}>Move to <IconChevUp /></button>
                  {moveOpen && (
                    <>
                      <div onClick={() => setMoveOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 1 }} />
                      <div style={{ position: 'absolute', left: 0, bottom: 'calc(100% + 10px)', zIndex: 2, width: '270px', padding: '8px', boxSizing: 'border-box', background: '#fff', color: '#0F172A', border: '1px solid #E2E8F0', borderRadius: '16px', boxShadow: '0 20px 44px -14px rgba(15,23,42,0.4)' }}>
                        <div style={{ padding: '6px 10px 8px', fontSize: '14px', fontWeight: 600, color: '#475569' }}>Move {plural(selCount, 'file')} to</div>
                        {moveOptions(selectedIds).map(o => (
                          <button key={o.skill} className="ml-item" disabled={o.current} onClick={() => moveFiles(selectedIds, o.skill)} style={{ ...S.menuItem, justifyContent: 'flex-start', gap: '10px', height: '42px', color: o.current ? '#94A3B8' : '#0F172A', cursor: o.current ? 'default' : 'pointer' }}>
                            <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: SKILL_DOT[o.skill], flexShrink: 0 }} />
                            <span style={{ flex: 1 }}>{o.skill}</span>
                            {o.current && <span style={{ fontSize: '13px', color: '#64748B' }}>Now here</span>}
                          </button>
                        ))}
                        <div style={{ margin: '6px 4px 2px', padding: '8px 6px 2px', borderTop: '1px solid #EEF2F7', fontSize: '13px', color: '#64748B', lineHeight: 1.4 }}>Level, unit, material and tags stay the same.</div>
                      </div>
                    </>
                  )}
                </div>
                <button className="ml-bar" onClick={openBulk} style={S.barBtn}>Edit details</button>
                <button className="ml-bar" onClick={askBulkDelete} style={{ ...S.barBtn, color: '#FCA5A5' }}>Delete</button>
                <button onClick={clearSelection} style={{ ...S.barBtn, border: 'none', marginLeft: 'auto', color: '#CBD5E1' }}>Clear selection</button>
              </div>,
              document.body
            )}

          </main>
        </div>
      )}

      {/* Everything drawn on top of the page goes straight into the page body,
          so no layout around My Library (overflow, transforms) can hide or shift it */}
      {createPortal(
        <div className="ml-root" style={{ fontFamily: font, color: '#0F172A' }}>
        {/* Message (above the selection bar when it shows) */}
        {toast && (
          <div role="status" style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: selCount > 0 ? '100px' : '24px', zIndex: 9999, width: 'max-content', maxWidth: 'calc(100% - 32px)', boxSizing: 'border-box', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', background: toast.type === 'success' ? '#0F172A' : '#7F1D1D', color: '#fff', borderRadius: '16px', padding: '10px 10px 10px 20px', boxShadow: '0 16px 36px -14px rgba(15,23,42,0.6)' }}>
            {toast.type === 'success' ? <IconCheck /> : <IconAlert />}
            <span style={{ fontSize: '15px', fontWeight: 500, marginRight: '8px' }}>{toast.text}</span>
            {toast.actions?.map(a => (
              <button key={a.label} className={a.primary ? '' : 'ml-bar'} onClick={a.run} style={a.primary ? { ...S.barBtn, border: 'none', background: '#fff', color: '#0F172A', fontWeight: 600 } : S.barBtn}>{a.label}</button>
            ))}
            <button onClick={() => setToast(null)} aria-label="Close message" style={S.iconBtn}><IconClose s={16} c="#CBD5E1" /></button>
          </div>
        )}

        {/* Row menu */}
        {menu && menuRow && (
          <>
            <div onClick={() => setMenu(null)} style={{ position: 'fixed', inset: 0, zIndex: 9980 }} />
            <div ref={menuRef} role="menu" aria-label={`Actions for ${menuRow.title}`} style={{ position: 'fixed', top: menu.top, right: menu.right, zIndex: 9981, width: '216px', padding: '6px', background: '#fff', border: '1px solid #E2E8F0', borderRadius: '14px', boxShadow: '0 16px 36px -12px rgba(15,23,42,0.28)' }}>
              {menu.mode === 'main' ? (
                <>
                  <button role="menuitem" className="ml-item" onClick={() => openPreview(menuRow)} style={S.menuItem}>Preview</button>
                  <button role="menuitem" className="ml-item" onClick={() => openEdit(menuRow)} style={S.menuItem}>Edit details</button>
                  <button role="menuitem" className="ml-item" onClick={() => setMenu({ ...menu, mode: 'move' })} style={S.menuItem}>Move to skill <IconChevR /></button>
                  <button role="menuitem" className="ml-item" onClick={() => startReplace(menuRow)} style={S.menuItem}>Replace file</button>
                  <div style={{ height: '1px', background: '#EEF2F7', margin: '4px 6px' }} />
                  <button role="menuitem" className="ml-item" onClick={() => askDelete(menuRow)} style={{ ...S.menuItem, color: '#B91C1C' }}>Delete</button>
                </>
              ) : (
                <>
                  <button className="ml-item" onClick={() => setMenu({ ...menu, mode: 'main' })} style={{ ...S.menuItem, justifyContent: 'flex-start', gap: '6px', height: '38px', padding: '0 8px', fontSize: '14px', fontWeight: 600, color: '#475569' }}><IconChevL /> Move to</button>
                  <div style={{ height: '1px', background: '#EEF2F7', margin: '2px 6px 4px' }} />
                  {moveOptions([menuRow.id]).map(o => (
                    <button key={o.skill} role="menuitem" className="ml-item" disabled={o.current} onClick={() => moveFiles([menuRow.id], o.skill)} style={{ ...S.menuItem, justifyContent: 'flex-start', gap: '10px', height: '38px', color: o.current ? '#94A3B8' : '#0F172A', cursor: o.current ? 'default' : 'pointer' }}>
                      <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: SKILL_DOT[o.skill], flexShrink: 0 }} />
                      <span style={{ flex: 1 }}>{o.skill}</span>
                      {o.current && <span style={{ fontSize: '12px', color: '#64748B' }}>Now here</span>}
                    </button>
                  ))}
                </>
              )}
            </div>
          </>
        )}

        {/* Preview drawer */}
        {preview && (
          <div onClick={() => setPreview(null)} style={{ position: 'fixed', inset: 0, zIndex: 9985, background: 'rgba(15,23,42,0.32)' }}>
            <aside aria-label="File preview" onClick={e => e.stopPropagation()} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: 'min(560px, 100%)', boxSizing: 'border-box', background: '#fff', boxShadow: '-24px 0 48px -24px rgba(15,23,42,0.4)', padding: '24px 28px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' }}>
                <div style={{ minWidth: 0 }}>
                  <h3 style={{ margin: 0, fontSize: '22px', fontWeight: 600, letterSpacing: '-0.3px' }}>{preview.title}</h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px', fontSize: '14px', color: '#64748B' }}>
                    {preview.skill && <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: SKILL_DOT[preview.skill] || '#94A3B8' }} />}
                    {[preview.skill, matOne(preview.type), preview.level, unitLabel(preview.unit)].filter(Boolean).join(' · ') || 'No details yet'}
                  </div>
                </div>
                <button onClick={() => setPreview(null)} aria-label="Close preview" style={{ ...S.iconBtn, flexShrink: 0, border: '1px solid #E2E8F0' }}><IconClose /></button>
              </div>

              <div style={{ background: '#F1F5F9', borderRadius: '16px', padding: canPreview(preview) ? '12px' : '40px 16px', textAlign: 'center' }}>
                {!canPreview(preview) ? (
                  <div style={{ fontSize: '15px', color: '#475569', lineHeight: 1.5 }}>No preview for {extOf(preview.file_name)} files.<br />Download it to open it.</div>
                ) : !previewUrl ? (
                  <div style={{ padding: '60px 0', color: '#64748B' }}>Loading preview...</div>
                ) : isImage(preview) ? (
                  <img src={previewUrl} alt={preview.title} style={{ maxWidth: '100%', maxHeight: '520px', borderRadius: '8px' }} />
                ) : (
                  <>
                    <iframe src={previewUrl} title={`Preview of ${preview.title}`} style={{ width: '100%', height: '520px', border: 'none', borderRadius: '8px', background: '#fff' }} />
                    <a href={previewUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', marginTop: '10px', fontSize: '14px', fontWeight: 600, color: '#4F46E5' }}>Open full size</a>
                  </>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '130px minmax(0, 1fr)', rowGap: '10px', columnGap: '12px', fontSize: '15px' }}>
                <span style={{ color: '#64748B' }}>File</span><span style={{ overflowWrap: 'anywhere' }}>{preview.file_name || '—'}</span>
                <span style={{ color: '#64748B' }}>Size</span><span>{fmtSize(preview.file_size)}</span>
                <span style={{ color: '#64748B' }}>Added</span><span>{fmtDate(preview.created_at)}</span>
                <span style={{ color: '#64748B' }}>Last used</span><span>{preview.last_downloaded_at ? fmtDate(preview.last_downloaded_at) : 'Not yet'}</span>
                <span style={{ color: '#64748B' }}>Tags</span>
                <span style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {(preview.tags || []).length ? (preview.tags || []).map(t => <span key={t} style={{ background: '#F1F5F9', color: '#334155', borderRadius: '9999px', padding: '2px 10px', fontSize: '13px', fontWeight: 500 }}>{t}</span>) : <span style={{ color: '#94A3B8' }}>None</span>}
                </span>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                <button onClick={() => handleDownload(preview)} style={S.primary}><IconDownload c="#fff" /> Download</button>
                <button onClick={() => openShare(preview)} style={S.secondary}><IconQr /> Share</button>
                <button onClick={() => { setStar([preview.id], !preview.starred); setPreview({ ...preview, starred: !preview.starred }); }} aria-pressed={!!preview.starred} style={S.secondary}><IconStar on={!!preview.starred} small /> {preview.starred ? 'Starred' : 'Star'}</button>
                <button onClick={() => openEdit(preview)} style={S.secondary}>Edit details</button>
                <button onClick={() => startReplace(preview)} style={S.secondary}>Replace file</button>
              </div>
              <div style={{ marginTop: 'auto', paddingTop: '14px', borderTop: '1px solid #EEF2F7' }}>
                <button onClick={() => askDelete(preview)} style={{ height: '40px', padding: 0, border: 'none', background: 'none', fontFamily: 'inherit', fontSize: '15px', fontWeight: 600, color: '#B91C1C', cursor: 'pointer' }}>Delete this file</button>
              </div>
            </aside>
          </div>
        )}

        {/* Upload dialog */}
        {uploadOpen && (
          <div style={S.overlay} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files?.length && !progress) addPending(e.dataTransfer.files); }}>
            <div role="dialog" aria-modal="true" aria-label="Upload files" style={{ ...S.dialog, maxWidth: '780px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <h2 style={S.h2}>Upload files</h2>
                <button onClick={() => !progress && setUploadOpen(false)} aria-label="Close" style={{ ...S.iconBtn, border: '1px solid #E2E8F0' }}><IconClose /></button>
              </div>

              <div
                onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={e => { e.preventDefault(); e.stopPropagation(); setDragOver(false); if (e.dataTransfer.files?.length && !progress) addPending(e.dataTransfer.files); }}
                style={{ border: `2px dashed ${dragOver ? '#4F46E5' : '#C7D2FE'}`, borderRadius: '16px', background: dragOver ? '#EEF2FF' : '#F8FAFF', padding: '22px', textAlign: 'center' }}>
                <div style={{ fontSize: '16px', fontWeight: 600 }}>Drag files here, or <button onClick={() => fileInputRef.current?.click()} style={{ padding: 0, border: 'none', background: 'none', fontFamily: 'inherit', fontSize: '16px', fontWeight: 600, color: '#4F46E5', cursor: 'pointer', textDecoration: 'underline' }}>choose files</button></div>
                <div style={{ marginTop: '4px', fontSize: '14px', color: '#64748B' }}>Several at once is fine · up to {MAX_MB} MB each</div>
              </div>

              {pending.length > 0 && (
                <div>
                  <div style={{ fontSize: '15px', fontWeight: 600, marginBottom: '8px' }}>{plural(pending.length, 'file')} ready · {fmtSize(pendingBytes)}</div>
                  <div style={{ border: '1px solid #E2E8F0', borderRadius: '14px', maxHeight: '320px', overflowY: 'auto' }}>
                    {pending.map((p, i) => (
                      <div key={p.key} style={{ padding: '10px 12px', borderBottom: i === pending.length - 1 ? 'none' : '1px solid #EEF2F7' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <span style={{ width: '36px', height: '36px', flexShrink: 0, borderRadius: '9px', background: '#F1F5F9', color: '#475569', fontSize: '10px', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{extOf(p.file.name)}</span>
                          <label style={{ flex: 1, minWidth: 0 }}>
                            <span style={S.srOnly}>Title for {p.file.name}</span>
                            <input value={p.title} onChange={e => setPending(prev => prev.map(x => x.key === p.key ? { ...x, title: e.target.value } : x))}
                              style={{ width: '100%', boxSizing: 'border-box', height: '38px', padding: '0 10px', border: '1px solid #E2E8F0', borderRadius: '9px', fontFamily: 'inherit', fontSize: '15px', color: '#0F172A' }} />
                          </label>
                          <span style={{ fontSize: '14px', color: '#64748B', whiteSpace: 'nowrap' }}>{fmtSize(p.file.size)}</span>
                          <button onClick={() => setPending(prev => prev.filter(x => x.key !== p.key))} disabled={!!progress} aria-label={`Remove ${p.file.name}`} style={{ ...S.iconBtn, width: '36px', height: '36px' }}><IconClose s={16} c="#64748B" /></button>
                        </div>
                        {p.dup && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', margin: '10px 0 0 48px', padding: '10px 12px', background: '#FFFBEB', borderRadius: '10px', fontSize: '14px', color: '#92400E' }}>
                            <span style={{ flex: '1 1 260px' }}>You already have a file with this name.</span>
                            <button onClick={() => setPending(prev => prev.filter(x => x.key !== p.key))} style={{ height: '34px', padding: '0 12px', border: '1px solid #FDE68A', borderRadius: '9px', background: '#fff', fontFamily: 'inherit', fontSize: '14px', fontWeight: 600, color: '#92400E', cursor: 'pointer' }}>Skip it</button>
                            <button onClick={() => setPending(prev => prev.map(x => x.key === p.key ? { ...x, dup: false } : x))} style={{ height: '34px', padding: '0 12px', border: '1px solid #FDE68A', borderRadius: '9px', background: '#fff', fontFamily: 'inherit', fontSize: '14px', fontWeight: 600, color: '#92400E', cursor: 'pointer' }}>Upload anyway</button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div style={{ fontSize: '15px', fontWeight: 600, marginBottom: '8px' }}>Details for {pending.length > 1 ? `all ${pending.length} files` : 'this file'}</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                  <label style={S.label}>Skill
                    <select value={uSkill} onChange={e => setUSkill(e.target.value)} style={S.field}>
                      <option value="">Choose later</option>
                      {SKILLS.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </label>
                  <label style={S.label}>Material
                    <select value={uType} onChange={e => setUType(e.target.value)} style={S.field}>
                      <option value="">Choose later</option>
                      {MATERIALS.map(m => <option key={m.key} value={m.key}>{m.one}</option>)}
                    </select>
                  </label>
                  <label style={S.label}>Level <span style={{ color: '#94A3B8', fontWeight: 500 }}>(optional)</span>
                    <select value={uLevel} onChange={e => setULevel(e.target.value)} style={S.field}>
                      <option value="">Any level</option>
                      {LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
                    </select>
                  </label>
                  <label style={S.label}>Unit <span style={{ color: '#94A3B8', fontWeight: 500 }}>(optional)</span>
                    <input value={uUnit} onChange={e => setUUnit(e.target.value)} placeholder="e.g. Unit 6" style={S.field} />
                  </label>
                </div>
                <label style={{ ...S.label, marginTop: '10px' }}>Tags <span style={{ color: '#94A3B8', fontWeight: 500 }}>(optional)</span>
                  <input value={uTags} onChange={e => setUTags(e.target.value)} placeholder="Separate tags with commas" style={S.field} />
                </label>
              </div>

              {overQuota && <div style={{ padding: '10px 12px', background: '#FEF2F2', borderRadius: '10px', fontSize: '14px', color: '#991B1B' }}>These files would go over your {QUOTA_LABEL} of storage. Remove some files first.</div>}

              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                <span style={{ fontSize: '14px', color: '#64748B' }}>{progress ? `Uploading ${progress.done + (progress.done < progress.total ? 1 : 0)} of ${progress.total}…` : "You can change any file's details later."}</span>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button onClick={() => setUploadOpen(false)} disabled={!!progress} style={S.secondary}>Cancel</button>
                  <button onClick={handleUpload} disabled={!pending.length || !!progress || overQuota} style={{ ...S.primary, opacity: !pending.length || progress || overQuota ? 0.55 : 1, cursor: !pending.length || progress || overQuota ? 'default' : 'pointer' }}>
                    {progress ? 'Uploading…' : pending.length > 1 ? `Upload ${pending.length} files` : 'Upload file'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Edit details (one file) */}
        {editRow && (
          <div style={S.overlay}>
            <div role="dialog" aria-modal="true" aria-label="Edit details" style={{ ...S.dialog, maxWidth: '520px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <h2 style={S.h2}>Edit details</h2>
                <button onClick={() => setEditRow(null)} aria-label="Close" style={{ ...S.iconBtn, border: '1px solid #E2E8F0' }}><IconClose /></button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', background: '#F8FAFC', borderRadius: '12px', padding: '12px 14px', border: '1px solid #E2E8F0' }}>
                <span style={{ width: '36px', height: '36px', flexShrink: 0, borderRadius: '9px', background: '#fff', border: '1px solid #E2E8F0', color: '#475569', fontSize: '10px', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{extOf(editRow.file_name)}</span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '14px', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{editRow.file_name || '—'}</div>
                  <div style={{ fontSize: '13px', color: '#64748B' }}>{fmtSize(editRow.file_size)}</div>
                </div>
              </div>
              <label style={S.label}>Title
                <input value={fTitle} onChange={e => setFTitle(e.target.value)} style={S.field} />
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '12px' }}>
                <label style={S.label}>Skill
                  <select value={fSkill} onChange={e => setFSkill(e.target.value)} style={S.field}><option value="">—</option>{SKILLS.map(s => <option key={s} value={s}>{s}</option>)}</select>
                </label>
                <label style={S.label}>Level <span style={{ color: '#94A3B8', fontWeight: 500 }}>(optional)</span>
                  <select value={fLevel} onChange={e => setFLevel(e.target.value)} style={S.field}><option value="">Any level</option>{LEVELS.map(l => <option key={l} value={l}>{l}</option>)}</select>
                </label>
                <label style={S.label}>Material
                  <select value={fType} onChange={e => setFType(e.target.value)} style={S.field}><option value="">—</option>{MATERIALS.map(m => <option key={m.key} value={m.key}>{m.one}</option>)}</select>
                </label>
                <label style={S.label}>Unit <span style={{ color: '#94A3B8', fontWeight: 500 }}>(optional)</span>
                  <input value={fUnit} onChange={e => setFUnit(e.target.value)} placeholder="e.g. Unit 6" style={S.field} />
                </label>
              </div>
              <label style={S.label}>Tags <span style={{ color: '#94A3B8', fontWeight: 500 }}>(optional)</span>
                <input value={fTags} onChange={e => setFTags(e.target.value)} placeholder="Separate tags with commas" style={S.field} />
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button onClick={() => setEditRow(null)} style={S.secondary}>Cancel</button>
                <button onClick={saveEdit} disabled={isSaving} style={{ ...S.primary, opacity: isSaving ? 0.6 : 1 }}>{isSaving ? 'Saving…' : 'Save changes'}</button>
              </div>
            </div>
          </div>
        )}

        {/* Edit details (several files) */}
        {bulkOpen && selCount > 0 && (
          <div style={S.overlay}>
            <div role="dialog" aria-modal="true" aria-label={`Edit details of ${selCount} files`} style={{ ...S.dialog, maxWidth: '600px' }}>
              <div>
                <h2 style={S.h2}>Edit details of {plural(selCount, 'file')}</h2>
                <p style={{ margin: '6px 0 0', fontSize: '15px', color: '#64748B', lineHeight: 1.5 }}>Only what you change is saved. Everything else stays as it is in each file.</p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', maxHeight: '96px', overflowY: 'auto' }}>
                {visibleSelected.map(f => <span key={f.id} style={{ background: '#F1F5F9', color: '#334155', borderRadius: '9999px', padding: '4px 12px', fontSize: '14px' }}>{f.title}</span>)}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '12px' }}>
                {([
                  ['Skill', bSkill, setBSkill, SKILLS.map(s => [s, s])],
                  ['Level', bLevel, setBLevel, LEVELS.map(l => [l, l])],
                  ['Material', bType, setBType, MATERIALS.map(m => [m.key, m.one])],
                ] as [string, string, (v: string) => void, string[][]][]).map(([label, value, setter, opts]) => (
                  <label key={label} style={S.label}>{label}
                    <select value={value} onChange={e => setter(e.target.value)} style={{ ...S.field, color: value ? '#0F172A' : '#64748B', border: value ? '2px solid #4F46E5' : S.field.border }}>
                      <option value="">Keep as it is</option>
                      {opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                    </select>
                  </label>
                ))}
                <label style={S.label}>Unit
                  <input value={bUnit} onChange={e => setBUnit(e.target.value)} placeholder="Keep as it is" style={{ ...S.field, border: bUnit.trim() ? '2px solid #4F46E5' : S.field.border }} />
                </label>
              </div>
              <label style={S.label}>Add tags
                <input value={bTags} onChange={e => setBTags(e.target.value)} placeholder="Separate tags with commas" style={S.field} />
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button onClick={() => setBulkOpen(false)} style={S.secondary}>Cancel</button>
                <button onClick={saveBulk} disabled={isSaving} style={{ ...S.primary, opacity: isSaving ? 0.6 : 1 }}>{isSaving ? 'Saving…' : 'Save changes'}</button>
              </div>
            </div>
          </div>
        )}

        {/* Share: QR code + link */}
        {share && !qrFull && (
          <div style={S.overlay}>
            <div role="dialog" aria-modal="true" aria-label="Share with students" style={{ ...S.dialog, maxWidth: '480px', alignItems: 'center', textAlign: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', width: '100%', textAlign: 'left', gap: '12px' }}>
                <div style={{ minWidth: 0 }}>
                  <h2 style={S.h2}>Share with students</h2>
                  <div style={{ marginTop: '4px', fontSize: '15px', color: '#64748B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{share.row.title}</div>
                </div>
                <button onClick={() => setShare(null)} aria-label="Close" style={{ ...S.iconBtn, flexShrink: 0, border: '1px solid #E2E8F0' }}><IconClose /></button>
              </div>
              <div style={{ padding: '16px', background: '#fff', border: '1px solid #E2E8F0', borderRadius: '16px' }}>
                <QRCodeSVG value={share.url} size={280} level="L" marginSize={2} title={`QR code to open ${share.row.title}`} />
              </div>
              <p style={{ margin: 0, fontSize: '15px', color: '#475569', lineHeight: 1.5 }}>
                Students scan this with their phone camera, then tap the link, and the file opens. It works until <strong>{fmtDate(share.until)}</strong>. Anyone with the code or link can open it, so share it only with your class.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px' }}>
                <button onClick={openQrFull} style={S.primary}>Show full screen</button>
                <button onClick={copyShare} style={S.secondary}>{copied ? 'Link copied' : 'Copy link'}</button>
              </div>
            </div>
          </div>
        )}

        {/* Full-screen QR for the projector */}
        {share && qrFull && (
          <div ref={qrFullRef} role="dialog" aria-modal="true" aria-label="QR code, full screen" onClick={closeQrFull}
            style={{ position: 'fixed', inset: 0, zIndex: 9996, background: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '3vh', padding: '4vh', boxSizing: 'border-box', cursor: 'pointer' }}>
            <div style={{ fontSize: 'clamp(22px, 4vh, 44px)', fontWeight: 600, color: '#0F172A', textAlign: 'center', maxWidth: '90vw' }}>{share.row.title}</div>
            <QRCodeSVG value={share.url} size={512} level="L" marginSize={2} style={{ width: 'min(70vh, 85vw)', height: 'min(70vh, 85vw)' }} title={`QR code to open ${share.row.title}`} />
            <div style={{ fontSize: 'clamp(16px, 2.4vh, 26px)', color: '#475569', textAlign: 'center' }}>Open your phone camera, point it here, and tap the link</div>
            <button onClick={closeQrFull} style={{ ...S.secondary, position: 'absolute', top: '20px', right: '20px' }}>Close</button>
          </div>
        )}

        {/* Confirm (delete, replace) */}
        {confirm && (
          <div style={{ ...S.overlay, zIndex: 9995, alignItems: 'center' }}>
            <div role="alertdialog" aria-modal="true" aria-label={confirm.title} style={{ ...S.dialog, maxWidth: '420px', textAlign: 'center' }}>
              <h2 style={{ ...S.h2, fontSize: '21px' }}>{confirm.title}</h2>
              <p style={{ margin: 0, color: '#475569', lineHeight: 1.5 }}>{confirm.body}</p>
              <div style={{ display: 'flex', gap: '12px' }}>
                <button onClick={() => setConfirm(null)} style={{ ...S.secondary, flex: 1, justifyContent: 'center' }}>Cancel</button>
                <button onClick={confirm.onConfirm} style={{ ...(confirm.danger ? S.danger : S.primary), flex: 1, justifyContent: 'center' }}>{confirm.confirmLabel}</button>
              </div>
            </div>
          </div>
        )}
        </div>,
        document.body
      )}
    </div>
  );
};