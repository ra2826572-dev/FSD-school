'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  CloudUpload,
  Database,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Languages,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  School,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  UserCheck,
  UserCog,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { TRANSLATIONS } from '../data/i18n';
import { formatPKR, validateEmail } from '../data/initialSchoolData';
import { useSchoolStore } from '../hooks/useSchoolStore';
import type { AIReportPayload } from '../lib/aiSchoolEngine';
import {
  type AdminSession,
  clearAdminCredential,
  loadStoredAdminCredential,
  saveAdminCredential,
  verifyAdminCredential,
} from '../lib/adminAuth';
import {
  deletePortalUserFromSupabase,
  fetchAllUsersFromSupabase,
  type PortalUserRecord,
  upsertPortalUserInSupabase,
} from '../lib/supabaseSync';
import type {
  AppLanguage,
  ExamMarkRecord,
  ExamSchedule,
  FeeTransaction,
  SchoolState,
  StudentRecord,
  UserRole,
} from '../types/school';
import { AttendanceView, ExamsView, TimetableView } from './AcademicsViews';
import { AdminPayrollView } from './AdminPayrollView';
import { AIAssistantView } from './AIAssistantView';
import { AIReportModal } from './AIReportModal';
import { ConfirmDialog, PageSkeleton } from './ConfirmDialog';
import { DashboardView } from './DashboardView';
import {
  FeesView,
  LibraryView,
  NotificationsView,
  ReportsView,
  SettingsView,
} from './OperationsViews';
import { StudentsView, TeachersView } from './PeopleViews';
import { FeeReceiptModal, ReportCardModal } from './Printables';
import { PortalErrorBoundary } from './PortalErrorBoundary';
import { PWAInstallButton } from './PWAInstallButton';
import { RegisterSchoolPage } from './RegisterSchoolPage';
import { StudentProfileView } from './StudentProfileView';
import { TeacherAttendanceView } from './TeacherAttendanceView';
import { ToastContainer, type ToastItem } from './Toast';

const LANG_STORAGE_KEY = 'fsd_lang_pref_v1';

function loadSavedLang(): AppLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
    return raw === 'ur' ? 'ur' : 'en';
  } catch {
    return 'en';
  }
}

type AdminNavSection =
  | 'dashboard'
  | 'portal_users'
  | 'students'
  | 'student_profile'
  | 'teachers'
  | 'teacher_attendance'
  | 'attendance'
  | 'fees'
  | 'payroll'
  | 'exams'
  | 'timetable'
  | 'library'
  | 'notifications'
  | 'ai_assistant'
  | 'reports'
  | 'settings';

const ADMIN_NAV_ITEMS: Array<{
  id: AdminNavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Admin Overview', icon: LayoutDashboard },
  { id: 'portal_users', label: 'Users & Security', icon: UserCog },
  { id: 'students', label: 'Students', icon: Users },
  { id: 'teachers', label: 'Faculty', icon: UserCheck },
  { id: 'teacher_attendance', label: 'Teacher Attendance', icon: CalendarCheck2 },
  { id: 'attendance', label: 'Student Attendance', icon: CheckCircle2 },
  { id: 'fees', label: 'Fee Management', icon: Banknote },
  { id: 'payroll', label: 'Faculty Payroll', icon: Wallet },
  { id: 'exams', label: 'Exams & Results', icon: ClipboardList },
  { id: 'timetable', label: 'Timetable', icon: CalendarDays },
  { id: 'library', label: 'Library', icon: BookOpen },
  { id: 'notifications', label: 'Notices & Alerts', icon: MessageSquare },
  { id: 'ai_assistant', label: 'AI Assistant', icon: Bot },
  { id: 'reports', label: 'Reports & Exports', icon: BarChart3 },
  { id: 'settings', label: 'School Settings', icon: Settings },
];

export function AdminPanelApp() {
  return (
    <PortalErrorBoundary portalLabel="Admin Control Panel">
      <AdminPanelContent />
    </PortalErrorBoundary>
  );
}

function AdminPanelContent() {
  const [isHydrated, setIsHydrated] = useState(false);
  const [hasExistingAdmin, setHasExistingAdmin] = useState(false);
  const [confirmResetAdmin, setConfirmResetAdmin] = useState(false);
  const [adminSession, setAdminSession] = useState<AdminSession | null>(null);
  const [lang, setLang] = useState<AppLanguage>('en');

  // Login / first-time setup state (both Admin Gmail & Password hidden by default)
  const [adminNameInput, setAdminNameInput] = useState('School Administrator');
  const [emailInput, setEmailInput] = useState('FSD');
  const [passwordInput, setPasswordInput] = useState('FSD');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showEmail, setShowEmail] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showNextEmail, setShowNextEmail] = useState(false);
  const [showNextPassword, setShowNextPassword] = useState(false);
  const [authFieldsEditable, setAuthFieldsEditable] = useState(true);
  const [authError, setAuthError] = useState('');
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);

  // Admin workspace UI state
  const [activeSection, setActiveSection] = useState<AdminNavSection>('dashboard');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [showSchoolSetup, setShowSchoolSetup] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [headerSearch, setHeaderSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [isLoadingView, setIsLoadingView] = useState(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notifRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  // Printable modals
  const [receiptTarget, setReceiptTarget] = useState<FeeTransaction | null>(null);
  const [aiReportTarget, setAiReportTarget] = useState<AIReportPayload | null>(null);
  const [reportTarget, setReportTarget] = useState<{
    markRecord: ExamMarkRecord;
    exam: ExamSchedule;
    position: number;
    totalInClass: number;
    student?: StudentRecord;
  } | null>(null);

  // Portal users management (Supabase public.users)
  const [portalUsers, setPortalUsers] = useState<PortalUserRecord[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | UserRole>('all');
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('admin');
  const [isSavingUser, setIsSavingUser] = useState(false);
  const [deleteUserTarget, setDeleteUserTarget] = useState<PortalUserRecord | null>(null);
  const [editingUser, setEditingUser] = useState<PortalUserRecord | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserRole, setEditUserRole] = useState<UserRole>('admin');
  const [editLinkedStudentId, setEditLinkedStudentId] = useState('');
  const [editLinkedTeacherId, setEditLinkedTeacherId] = useState('');
  const [isUpdatingUserRow, setIsUpdatingUserRow] = useState(false);

  // Admin credential update form (inside authenticated panel)
  const [nextAdminName, setNextAdminName] = useState('');
  const [nextAdminEmail, setNextAdminEmail] = useState('');
  const [nextAdminPassword, setNextAdminPassword] = useState('');
  const [nextAdminConfirm, setNextAdminConfirm] = useState('');
  const [isUpdatingCreds, setIsUpdatingCreds] = useState(false);

  useEffect(() => {
    try {
      const stored = loadStoredAdminCredential();
      setHasExistingAdmin(Boolean(stored));
      setLang(loadSavedLang());
    } finally {
      setIsHydrated(true);
    }
  }, []);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotificationsOpen(false);
      }
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setSearchFocused(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const notify = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    const id = `admn-toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const {
    state,
    metrics,
    isStoreReady,
    addStudent,
    deleteStudent,
    toggleStudentDocument,
    addTeacher,
    deleteTeacher,
    upsertTeacherAttendance,
    deleteTeacherAttendance,
    addTeacherSalary,
    updateTeacherSalary,
    deleteTeacherSalary,
    markTeacherSalaryPaid,
    addSchoolClass,
    saveStudentAttendanceSession,
    updateStudentAttendanceRecord,
    addClassAttendance,
    updateClassAttendance,
    recordFeePayment,
    addFeeTransaction,
    addExam,
    deleteExam,
    saveStudentMarks,
    addAnnouncement,
    markAllAnnouncementsRead,
    sendSmsAlert,
    addTimetableSlot,
    addLibraryBook,
    toggleLibraryBookIssue,
    updateSettings,
    clearAllData,
    loadDemoData,
    refreshStore,
    syncNowToSupabase,
    importFullState,
  } = useSchoolStore(adminSession?.email, { includeAllSchoolsDirectory: true });

  const loadPortalUsers = useCallback(async () => {
    setUsersLoading(true);
    const { users, error } = await fetchAllUsersFromSupabase();
    setPortalUsers(users);
    setUsersError(error);
    setUsersLoading(false);
  }, []);

  useEffect(() => {
    if (!adminSession) return;
    setNextAdminName(adminSession.name);
    setNextAdminEmail('');
    refreshStore();
    void loadPortalUsers();
    void fetch('/api/auth/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminSession.email, portal: 'admn' }),
    }).catch(() => undefined);
  }, [adminSession, loadPortalUsers, refreshStore]);

  const handleToggleLanguage = () => {
    const next: AppLanguage = lang === 'en' ? 'ur' : 'en';
    setLang(next);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
    notify(
      'info',
      next === 'ur' ? 'زبان اردو (RTL) میں تبدیل ہو گئی' : 'Switched language to English (LTR).'
    );
  };

  const handleSyncAllToCloud = async () => {
    if (isSyncingCloud) return;
    setIsSyncingCloud(true);
    const { ok, error } = await syncNowToSupabase();
    await loadPortalUsers();
    setIsSyncingCloud(false);

    if (ok) {
      const nowTime = new Date().toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setLastSyncedAt(nowTime);
      notify('success', 'All dashboard and admin records saved to Supabase.');
    } else {
      notify('error', error || 'Unable to sync all records to Supabase.');
    }
  };

  const handleExportFullBackup = () => {
    try {
      const payload = {
        exportedAt: new Date().toISOString(),
        schoolName: state.settings.schoolName,
        data: state,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `school-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      notify('success', 'Full school backup downloaded (.json).');
    } catch {
      notify('error', 'Failed to export backup file.');
    }
  };

  const handleImportBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { data?: Partial<SchoolState> } & Partial<SchoolState>;
      const candidate = parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
      if (!candidate || typeof candidate !== 'object' || !candidate.settings) {
        notify('error', 'Invalid school backup JSON file.');
        return;
      }
      const { ok, error } = await importFullState(candidate);
      if (ok) {
        notify('success', 'Backup restored and saved across Dashboard, Admin Panel & Supabase.');
      } else {
        notify('info', `Backup restored locally (${error || 'Supabase sync pending'}).`);
      }
    } catch {
      notify('error', 'Could not read backup file. Ensure it is valid JSON.');
    }
  };

  const handleSetupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingAuth) return;
    setAuthError('');

    const trimmedEmail = emailInput.trim().toLowerCase();
    if (!validateEmail(trimmedEmail)) {
      setAuthError('Please enter a valid Admin Gmail address (e.g. yourname@gmail.com).');
      return;
    }
    if (passwordInput.length < 4) {
      setAuthError('Admin password must be at least 4 characters.');
      return;
    }
    if (passwordInput !== confirmPasswordInput) {
      setAuthError('Passwords do not match.');
      return;
    }

    setIsSubmittingAuth(true);
    try {
      const { credential, syncError } = await saveAdminCredential({
        email: trimmedEmail,
        name: adminNameInput,
        password: passwordInput,
      });
      setHasExistingAdmin(true);
      setAdminSession({
        email: credential.email,
        name: credential.name,
        authenticatedAt: new Date().toISOString(),
      });
      setEmailInput('');
      setPasswordInput('');
      setConfirmPasswordInput('');
      setShowEmail(false);
      setShowPassword(false);
      if (syncError) {
        notify('info', `Admin Panel unlocked locally (${syncError})`);
      } else {
        notify('success', 'Admin credentials saved and panel unlocked.');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to save admin credentials.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleLoginAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingAuth) return;
    setAuthError('');

    const trimmedEmail = emailInput.trim().toLowerCase();
    if (!validateEmail(trimmedEmail)) {
      setAuthError('Please enter your registered Admin Gmail address.');
      return;
    }
    if (!passwordInput) {
      setAuthError('Please enter your Admin password.');
      return;
    }

    setIsSubmittingAuth(true);
    try {
      const res = await verifyAdminCredential({
        email: trimmedEmail,
        password: passwordInput,
      });
      if (!res.ok || !res.session) {
        setAuthError(res.error || 'Invalid Admin Gmail or password.');
        return;
      }
      setAdminSession(res.session);
      setEmailInput('');
      setPasswordInput('');
      setShowEmail(false);
      setShowPassword(false);
      notify('success', 'Admin Panel unlocked.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to verify credentials.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleLockAdminPanel = () => {
    setAdminSession(null);
    setShowSchoolSetup(false);
    setEmailInput('');
    setPasswordInput('');
    setConfirmPasswordInput('');
    setShowEmail(false);
    setShowPassword(false);
    setAuthError('');
    setMobileMenuOpen(false);
    setNotificationsOpen(false);
    setAiReportTarget(null);
    setActiveSection('dashboard');
    void fetch('/api/auth/session', { method: 'DELETE' }).catch(() => undefined);
    notify('info', 'Admin Panel locked.');
  };

  const handleAddPortalUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingUser) return;
    const cleanEmail = newUserEmail.trim().toLowerCase();
    if (!validateEmail(cleanEmail)) {
      notify('error', 'Enter a valid email or Gmail address.');
      return;
    }
    if (!newUserName.trim()) {
      notify('error', 'Please enter the user full name.');
      return;
    }

    setIsSavingUser(true);
    const { user, error } = await upsertPortalUserInSupabase({
      email: cleanEmail,
      name: newUserName.trim(),
      role: newUserRole,
    });
    setIsSavingUser(false);

    if (error || !user) {
      notify('error', error || 'Could not save user to Supabase.');
      return;
    }

    setNewUserName('');
    setNewUserEmail('');
    setNewUserRole('admin');
    await loadPortalUsers();
    notify('success', `Saved ${user.name} (${user.email}) to Supabase.`);
  };

  const handleChangeUserRole = async (target: PortalUserRecord, nextRole: UserRole) => {
    const { user, error } = await upsertPortalUserInSupabase({
      email: target.email,
      name: target.name,
      role: nextRole,
      linkedStudentId: target.linkedStudentId,
      linkedTeacherId: target.linkedTeacherId,
    });
    if (error || !user) {
      notify('error', error || 'Failed to update role.');
      return;
    }
    setPortalUsers((prev) => prev.map((u) => (u.id === target.id ? user : u)));
    notify('success', `Updated ${target.name} role to ${nextRole}.`);
  };

  const openEditUserModal = (target: PortalUserRecord) => {
    setEditingUser(target);
    setEditUserName(target.name);
    setEditUserRole(target.role);
    setEditLinkedStudentId(target.linkedStudentId || '');
    setEditLinkedTeacherId(target.linkedTeacherId || '');
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser || isUpdatingUserRow) return;
    if (!editUserName.trim()) {
      notify('error', 'User name is required.');
      return;
    }

    setIsUpdatingUserRow(true);
    const { user, error } = await upsertPortalUserInSupabase({
      email: editingUser.email,
      name: editUserName.trim(),
      role: editUserRole,
      linkedStudentId:
        editUserRole === 'student' || editUserRole === 'parent'
          ? editLinkedStudentId || null
          : null,
      linkedTeacherId: editUserRole === 'teacher' ? editLinkedTeacherId || null : null,
    });
    setIsUpdatingUserRow(false);

    if (error || !user) {
      notify('error', error || 'Failed to save user changes.');
      return;
    }
    setPortalUsers((prev) => prev.map((u) => (u.id === editingUser.id ? user : u)));
    setEditingUser(null);
    notify('success', `Updated ${user.name} (${user.email}) in Supabase.`);
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteUserTarget) return;
    const target = deleteUserTarget;
    setDeleteUserTarget(null);
    const { error } = await deletePortalUserFromSupabase(target.id);
    if (error) {
      notify('error', error);
      return;
    }
    setPortalUsers((prev) => prev.filter((u) => u.id !== target.id));
    notify('success', `Removed ${target.email}.`);
  };

  const handleUpdateAdminCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUpdatingCreds) return;

    const cleanEmail = nextAdminEmail.trim().toLowerCase();
    if (!validateEmail(cleanEmail)) {
      notify('error', 'Please enter a valid Admin Gmail address.');
      return;
    }
    if (nextAdminPassword.length < 4) {
      notify('error', 'New Admin password must be at least 4 characters.');
      return;
    }
    if (nextAdminPassword !== nextAdminConfirm) {
      notify('error', 'New passwords do not match.');
      return;
    }

    setIsUpdatingCreds(true);
    try {
      const { credential, syncError } = await saveAdminCredential({
        email: cleanEmail,
        name: nextAdminName || 'School Administrator',
        password: nextAdminPassword,
      });
      setHasExistingAdmin(true);
      setAdminSession({
        email: credential.email,
        name: credential.name,
        authenticatedAt: new Date().toISOString(),
      });
      setNextAdminEmail('');
      setNextAdminPassword('');
      setNextAdminConfirm('');
      setShowNextEmail(false);
      setShowNextPassword(false);
      await loadPortalUsers();
      if (syncError) {
        notify('info', `Updated local Admin credentials (${syncError})`);
      } else {
        notify('success', 'Admin login credentials updated.');
      }
    } finally {
      setIsUpdatingCreds(false);
    }
  };

  const handleSelectSection = (section: AdminNavSection) => {
    setMobileMenuOpen(false);
    setNotificationsOpen(false);
    setShowSchoolSetup(false);
    setIsLoadingView(true);
    setActiveSection(section);
    if (section !== 'student_profile') {
      setSelectedStudentId(null);
    }
    window.setTimeout(() => setIsLoadingView(false), 110);
  };

  const handleOpenStudentProfile = (studentId: string) => {
    setSelectedStudentId(studentId);
    setActiveSection('student_profile');
    setMobileMenuOpen(false);
  };

  const handleSendFeeReminder = (tx: FeeTransaction) => {
    const student =
      state.students.find(
        (s) => s.id === tx.studentId || s.name.toLowerCase() === tx.studentName.toLowerCase()
      ) ?? state.students[0];
    const phone = student?.phone || state.settings.contactPhone;
    const net = Math.max(0, tx.amount - (tx.discount || 0));
    const balance = Math.max(0, net - (tx.paidAmount || 0));

    sendSmsAlert({
      channel: 'WhatsApp',
      templateType: 'Fee Reminder',
      recipient: `${student?.guardian || 'Parent'} (Parent of ${tx.studentName})`,
      phone,
      message: `Assalam-o-Alaikum, reminder from ${state.settings.schoolName}: Challan ${tx.receiptNo} (${tx.term}) balance of ${formatPKR(balance)} for ${tx.studentName} is due by ${tx.dueDate}.`,
    });
    notify('success', `Fee reminder sent to ${student?.guardian || tx.studentName} (${phone}).`);
  };

  const filteredPortalUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return portalUsers.filter((u) => {
      const matchesRole = userRoleFilter === 'all' || u.role === userRoleFilter;
      const matchesSearch =
        !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
      return matchesRole && matchesSearch;
    });
  }, [portalUsers, userSearch, userRoleFilter]);

  const activeProfileStudent = useMemo(() => {
    if (selectedStudentId) {
      return state.students.find((s) => s.id === selectedStudentId) || state.students[0];
    }
    return state.students[0];
  }, [selectedStudentId, state.students]);

  const t = TRANSLATIONS[lang];

  if (!isHydrated) {
    return (
      <div className="min-h-screen bg-[#083463] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-white">
          <div className="h-12 w-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center">
            <ShieldCheck className="w-6 h-6 text-white" aria-hidden="true" />
          </div>
          <p className="text-xs font-medium text-blue-100/90 tracking-wide">
            Loading Admin Gate...
          </p>
        </div>
      </div>
    );
  }

  // =====================================================================
  // LOCKED GATE: Always requires Admin Gmail & Password before opening
  // =====================================================================
  if (!adminSession) {
    return (
      <>
        <div className="min-h-screen bg-gradient-to-br from-[#002975] via-[#003A96] to-[#001F5C] flex items-center justify-center p-3 sm:p-6">
          <div className="w-full max-w-5xl rounded-3xl bg-[#00338D] border border-white/15 shadow-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
            {/* Left Institutional Security Panel */}
            <section
              aria-label="Admin panel security overview"
              className="lg:col-span-6 relative overflow-hidden flex flex-col justify-between p-6 sm:p-10 text-white min-h-[340px] lg:min-h-[580px]"
            >
              <img
                src="/images/greenfield_campus_building_1796726866502.jpg"
                alt={`${state.settings.schoolName} campus building`}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-center"
              />
              <div
                className="absolute inset-0 bg-gradient-to-b from-[#00246B]/94 via-[#00338D]/72 to-[#001E59]/96"
                aria-hidden="true"
              />

              <div className="relative z-10 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  {state.settings.schoolLogoUrl ? (
                    <img
                      src={state.settings.schoolLogoUrl}
                      alt={`${state.settings.schoolName} logo`}
                      className="w-12 h-12 rounded-xl bg-white p-1 object-contain shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-6 h-6 text-white" aria-hidden="true" />
                    </div>
                  )}
                  <div>
                    <p className="font-display text-xl font-bold text-white leading-tight">
                      {state.settings.schoolName}
                    </p>
                    <p className="text-xs text-blue-100/85">Restricted Route · /admn</p>
                  </div>
                </div>
                <PWAInstallButton variant="ghost" />
              </div>

              <div className="relative z-10 mt-10 lg:mt-auto space-y-4">
                <h1 className="font-display text-3xl sm:text-4xl font-bold leading-tight text-white max-w-md">
                  Administrator
                  <span className="block text-[#38BDF8]">Control Panel</span>
                </h1>
                <p className="text-sm text-blue-50/90 leading-relaxed max-w-md">
                  Full school administration portal synced with the main Dashboard and Supabase across students, faculty, payroll, attendance, fees, exams, and portal users.
                </p>

                <div className="pt-2 flex flex-wrap items-center gap-4 text-xs text-blue-100/90">
                  <span>Gmail + Password Verified</span>
                  <span aria-hidden="true">·</span>
                  <span>Dashboard Live Synced</span>
                  <span aria-hidden="true">·</span>
                  <span>Session Auto-Locks on Exit</span>
                </div>
              </div>
            </section>

            {/* Right White Admin Login / Claim Form */}
            <section
              aria-label="Admin authentication form"
              className="lg:col-span-6 bg-white rounded-2xl m-2.5 sm:m-4 p-6 sm:p-9 flex flex-col justify-center shadow-lg"
            >
              <div className="flex items-center justify-between gap-3 mb-6">
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D599F] hover:text-[#083463] hover:underline whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  Back to School Portal
                </Link>
                <span className="text-xs font-mono text-slate-500 whitespace-nowrap shrink-0">
                  /admn
                </span>
              </div>

              <div className="mb-6">
                <div className="inline-flex h-12 w-12 rounded-xl bg-[#EAF3FF] border border-[#BFD9FA] text-[#083463] items-center justify-center mb-3">
                  <KeyRound className="w-6 h-6" aria-hidden="true" />
                </div>
                <h2 className="font-display text-2xl font-bold text-[#083463]">
                  {hasExistingAdmin ? 'Admin Panel Sign In' : 'Set Up Admin Credentials'}
                </h2>
                <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                  {hasExistingAdmin
                    ? 'Enter your Admin Gmail and password to unlock the Admin Panel.'
                    : 'Create your Admin Gmail and password to secure and open the /admn panel.'}
                </p>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#DC2626]"
                >
                  {authError}
                </div>
              )}

              <form
                onSubmit={hasExistingAdmin ? handleLoginAdmin : handleSetupAdmin}
                autoComplete="off"
                className="space-y-4"
              >
                {!hasExistingAdmin && (
                  <div>
                    <label
                      htmlFor="admn-name"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Admin Full Name
                    </label>
                    <div className="relative">
                      <User
                        className="w-4 h-4 text-[#1D599F] absolute left-3.5 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        id="admn-name"
                        type="text"
                        required
                        value={adminNameInput}
                        onChange={(e) => setAdminNameInput(e.target.value)}
                        placeholder="School Administrator"
                        className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D599F] focus:outline-none focus:ring-2 focus:ring-[#1D599F]/20"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="admn-email"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Admin Gmail
                  </label>
                  <div className="relative">
                    <Mail
                      className="w-4 h-4 text-[#1D599F] absolute left-3.5 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      id="admn-email"
                      name="admin_panel_gmail"
                      type={showEmail ? 'email' : 'password'}
                      autoComplete="off"
                      readOnly={!authFieldsEditable}
                      onFocus={() => setAuthFieldsEditable(true)}
                      onPointerDown={() => setAuthFieldsEditable(true)}
                      required
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="Enter Admin Gmail"
                      className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-11 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D599F] focus:outline-none focus:ring-2 focus:ring-[#1D599F]/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEmail((prev) => !prev)}
                      aria-label={showEmail ? 'Hide Admin Gmail' : 'Show Admin Gmail'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center"
                    >
                      {showEmail ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="admn-password"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Admin Password
                  </label>
                  <div className="relative">
                    <Lock
                      className="w-4 h-4 text-[#1D599F] absolute left-3.5 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      id="admn-password"
                      name="admin_panel_secret"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      readOnly={!authFieldsEditable}
                      onFocus={() => setAuthFieldsEditable(true)}
                      onPointerDown={() => setAuthFieldsEditable(true)}
                      required
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder={hasExistingAdmin ? 'Enter password' : 'Minimum 4 characters'}
                      className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-11 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D599F] focus:outline-none focus:ring-2 focus:ring-[#1D599F]/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {!hasExistingAdmin && (
                  <div>
                    <label
                      htmlFor="admn-confirm-password"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Confirm Password
                    </label>
                    <div className="relative">
                      <Lock
                        className="w-4 h-4 text-[#1D599F] absolute left-3.5 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        id="admn-confirm-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={confirmPasswordInput}
                        onChange={(e) => setConfirmPasswordInput(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D599F] focus:outline-none focus:ring-2 focus:ring-[#1D599F]/20"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmittingAuth}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#062E78] hover:bg-[#093D9E] disabled:opacity-65 disabled:cursor-not-allowed px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D599F]"
                >
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {isSubmittingAuth
                      ? 'Verifying...'
                      : hasExistingAdmin
                      ? 'Open Admin Panel'
                      : 'Save Admin & Open Panel'}
                  </span>
                </button>
              </form>

              {hasExistingAdmin && (
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">Want to set a different Gmail or password?</span>
                  <button
                    type="button"
                    onClick={() => setConfirmResetAdmin(true)}
                    className="font-semibold text-[#1D599F] hover:text-[#083463] hover:underline whitespace-nowrap shrink-0"
                  >
                    Set New Admin Login
                  </button>
                </div>
              )}
            </section>
          </div>
        </div>

        <ConfirmDialog
          open={confirmResetAdmin}
          title="Set New Admin Gmail & Password"
          description="This clears the saved Admin login on this browser so you can register a new Admin Gmail and password for /admn. Your school records remain safe."
          confirmLabel="Continue to Setup"
          onConfirm={() => {
            clearAdminCredential();
            setHasExistingAdmin(false);
            setAuthError('');
            setEmailInput('');
            setPasswordInput('');
            setConfirmPasswordInput('');
            setShowEmail(false);
            setShowPassword(false);
            setConfirmResetAdmin(false);
            notify('info', 'Enter your Admin Gmail and password to complete setup.');
          }}
          onCancel={() => setConfirmResetAdmin(false)}
        />

        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // =====================================================================
  // FULL SCHOOL PROFILE & LOGO REGISTRATION EDITOR INSIDE /admn
  // =====================================================================
  if (showSchoolSetup) {
    return (
      <>
        <RegisterSchoolPage
          authUser={{
            name: adminSession.name,
            email: adminSession.email,
            role: 'admin',
            roleLabel: 'Admin',
          }}
          initialSchoolName={state.settings.schoolName}
          initialLogoUrl={state.settings.schoolLogoUrl}
          initialPhone={state.settings.contactPhone}
          initialAddress={state.settings.address}
          isEditingExisting={true}
          onSaveAndContinue={(payload) => {
            updateSettings({
              schoolName: payload.schoolName,
              schoolLogoUrl: payload.schoolLogoUrl,
              contactPhone: payload.contactPhone,
              address: payload.address,
              isRegistered: true,
            });
            setShowSchoolSetup(false);
            notify('success', 'School profile & logo saved to Dashboard and Supabase.');
          }}
          onCancelEdit={() => setShowSchoolSetup(false)}
          onSignOut={handleLockAdminPanel}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // =====================================================================
  // UNLOCKED ADMIN PANEL WORKSPACE
  // =====================================================================
  const currentNavMeta =
    ADMIN_NAV_ITEMS.find((item) => item.id === activeSection) ?? ADMIN_NAV_ITEMS[0];

  const renderSidebarLogo = () => {
    if (state.settings.schoolLogoUrl) {
      return (
        <img
          src={state.settings.schoolLogoUrl}
          alt={`${state.settings.schoolName} logo`}
          className="w-10 h-10 rounded-lg bg-white p-0.5 object-contain shrink-0"
        />
      );
    }
    return (
      <div className="w-10 h-10 rounded-lg bg-white/15 border border-white/25 text-white flex items-center justify-center shrink-0">
        <ShieldCheck className="w-5 h-5" aria-hidden="true" />
      </div>
    );
  };

  const renderSidebar = () => (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-6 pb-5 flex items-center gap-3">
        {renderSidebarLogo()}
        <div className="min-w-0">
          <p className="font-display text-sm font-bold leading-snug text-white truncate">
            {state.settings.schoolName}
          </p>
          <p className="text-[11px] font-medium text-blue-100/80 truncate">
            Admin Panel · /admn
          </p>
        </div>
      </div>

      <nav aria-label="Admin panel navigation" className="flex-1 px-3 py-2 space-y-1 overflow-y-auto">
        {ADMIN_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            activeSection === item.id ||
            (activeSection === 'student_profile' && item.id === 'students');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectSection(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
                isActive
                  ? 'bg-[#1557A0] text-white shadow-xs'
                  : 'text-blue-100/85 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
              {item.id === 'ai_assistant' && (
                <span className="ml-auto rounded-md bg-emerald-400/20 border border-emerald-300/35 px-1.5 py-0.5 text-[9px] font-bold tracking-wider uppercase text-emerald-100">
                  NEW
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-3 py-3 border-t border-white/10 space-y-2">
        <div className="rounded-xl bg-white/10 border border-white/10 px-3 py-2.5">
          <p className="text-xs font-semibold text-white truncate">{adminSession.name}</p>
          <p className="text-[11px] text-blue-100/75 truncate">Protected Admin Session</p>
        </div>

        <Link
          href="/"
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-blue-100/90 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          <School className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Public School Portal</span>
        </Link>

        <button
          type="button"
          onClick={handleLockAdminPanel}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-red-200 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Lock &amp; Sign Out</span>
        </button>
      </div>
    </div>
  );

  const hasPrintableModalOpen = Boolean(receiptTarget || reportTarget || aiReportTarget);

  return (
    <div dir={lang === 'ur' ? 'rtl' : 'ltr'} className="min-h-screen bg-[#F4F6F9] text-slate-900">
      <input
        ref={backupInputRef}
        type="file"
        accept="application/json,.json"
        onChange={(e) => void handleImportBackupFile(e)}
        className="hidden"
      />

      <div className={`min-h-screen flex ${hasPrintableModalOpen ? 'print:hidden' : ''}`}>
        {/* Desktop Sidebar */}
        <aside
          className={`hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 ${
            lang === 'ur' ? 'lg:right-0' : 'lg:left-0'
          } bg-gradient-to-b from-[#083463] to-[#052345] select-none z-30 print:hidden`}
        >
          {renderSidebar()}
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex print:hidden">
            <div
              className="fixed inset-0 bg-slate-950/50"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative w-64 max-w-[80vw] bg-gradient-to-b from-[#083463] to-[#052345] flex flex-col h-full z-10">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="absolute top-4 right-3 h-8 w-8 rounded-lg text-white/80 hover:text-white hover:bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
              {renderSidebar()}
            </aside>
          </div>
        )}

        {/* Main Content */}
        <div
          className={`flex-1 flex flex-col min-w-0 ${
            lang === 'ur' ? 'lg:pr-60' : 'lg:pl-60'
          } print:px-0`}
        >
          <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200/90 px-4 sm:px-7 flex items-center justify-between gap-3 print:hidden">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden h-10 w-10 -mx-2 rounded-lg text-slate-600 hover:bg-slate-100 flex items-center justify-center shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0 shrink-0">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>Admin Panel</span>
                  <span aria-hidden="true">/</span>
                  <span className="font-medium text-[#083463] truncate">
                    {activeSection === 'student_profile'
                      ? 'Student Profile'
                      : currentNavMeta.label}
                  </span>
                </div>
                <h1 className="font-display text-lg font-bold text-slate-900 truncate">
                  {activeSection === 'student_profile'
                    ? 'Student Profile'
                    : currentNavMeta.label}
                </h1>
              </div>

              {/* Quick Search Bar matching Dashboard */}
              <div ref={searchRef} className="relative hidden md:block flex-1 max-w-xs ml-2">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={headerSearch}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(e) => {
                    setHeaderSearch(e.target.value);
                    setSearchFocused(true);
                  }}
                  placeholder="Search students, teachers..."
                  className="w-full rounded-lg border border-slate-200 bg-[#F4F7FB] pl-9 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#1D599F] focus:outline-none"
                />

                {searchFocused && headerSearch.trim().length > 0 && (
                  <div className="absolute left-0 right-0 mt-1.5 rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden z-40">
                    {(() => {
                      const q = headerSearch.trim().toLowerCase();
                      const matchedStudents = state.students
                        .filter(
                          (s) =>
                            s.name.toLowerCase().includes(q) ||
                            s.rollNo.toLowerCase().includes(q) ||
                            s.grade.toLowerCase().includes(q) ||
                            (s.schoolName || '').toLowerCase().includes(q)
                        )
                        .slice(0, 4);
                      const matchedTeachers = state.teachers
                        .filter(
                          (tch) =>
                            tch.name.toLowerCase().includes(q) ||
                            tch.subject.toLowerCase().includes(q) ||
                            (tch.schoolName || '').toLowerCase().includes(q)
                        )
                        .slice(0, 3);

                      if (matchedStudents.length === 0 && matchedTeachers.length === 0) {
                        return (
                          <p className="px-4 py-3 text-xs text-slate-500">
                            No matching students or teachers found.
                          </p>
                        );
                      }

                      return (
                        <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                          {matchedStudents.map((stu) => (
                            <button
                              key={stu.id}
                              type="button"
                              onClick={() => {
                                setHeaderSearch('');
                                setSearchFocused(false);
                                handleOpenStudentProfile(stu.id);
                              }}
                              className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-2"
                            >
                              <span className="text-xs font-semibold text-slate-800 truncate">
                                {stu.name}
                              </span>
                              <span className="text-[11px] text-slate-500 whitespace-nowrap">
                                {stu.schoolName ? `${stu.schoolName} · ` : ''}{stu.grade} · {stu.rollNo}
                              </span>
                            </button>
                          ))}
                          {matchedTeachers.map((tch) => (
                            <button
                              key={tch.id}
                              type="button"
                              onClick={() => {
                                setHeaderSearch('');
                                setSearchFocused(false);
                                handleSelectSection('teachers');
                              }}
                              className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-2"
                            >
                              <span className="text-xs font-semibold text-slate-800 truncate">
                                {tch.name}
                              </span>
                              <span className="text-[11px] text-[#1D599F] whitespace-nowrap">
                                {tch.schoolName ? `${tch.schoolName} · ` : ''}Teacher · {tch.subject}
                              </span>
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleSelectSection('ai_assistant')}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  activeSection === 'ai_assistant'
                    ? 'border-[#083463] bg-[#083463] text-white'
                    : 'border-[#BFD9FA] bg-[#EAF3FF] hover:bg-[#D7E9FF] text-[#083463]'
                }`}
              >
                <Bot className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">AI Assistant</span>
              </button>

              <PWAInstallButton variant="header" />

              <button
                type="button"
                onClick={handleToggleLanguage}
                aria-label="Toggle English or Urdu language"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-[#083463] whitespace-nowrap shrink-0"
              >
                <Languages className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden xl:inline">{lang === 'en' ? 'EN / اردو' : 'اردو / EN'}</span>
              </button>

              {/* Notifications Popover */}
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => setNotificationsOpen((prev) => !prev)}
                  aria-label="Toggle notifications"
                  aria-expanded={notificationsOpen}
                  className="relative h-9 w-9 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition-colors"
                >
                  <Bell className="w-5 h-5" aria-hidden="true" />
                  {metrics.unreadCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#DC2626] text-[10px] font-bold text-white flex items-center justify-center ring-2 ring-white tabular-nums">
                      {metrics.unreadCount}
                    </span>
                  )}
                </button>

                {notificationsOpen && (
                  <div
                    className={`absolute ${
                      lang === 'ur' ? 'left-0' : 'right-0'
                    } mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden z-40`}
                  >
                    <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900">
                        Notices ({metrics.unreadCount} unread)
                      </span>
                      {metrics.unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllAnnouncementsRead}
                          className="text-xs font-medium text-[#1D599F] hover:underline"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                      {state.announcements.length === 0 ? (
                        <div className="px-4 py-6 text-center text-xs text-slate-500">
                          No notifications yet
                        </div>
                      ) : (
                        state.announcements.map((ann) => (
                          <div
                            key={ann.id}
                            className={`px-4 py-3 text-left ${ann.unread ? 'bg-[#F8FBFF]' : 'bg-white'}`}
                          >
                            <p className="text-xs font-semibold text-slate-900">{ann.title}</p>
                            <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                              {ann.date} · {ann.audience}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => void handleSyncAllToCloud()}
                disabled={isSyncingCloud}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#BFD9FA] bg-[#EAF3FF] hover:bg-[#D7E9FF] disabled:opacity-60 px-3 py-1.5 text-xs font-semibold text-[#083463] whitespace-nowrap shrink-0"
              >
                <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {isSyncingCloud ? 'Saving...' : 'Save All'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  refreshStore();
                  void loadPortalUsers();
                  notify('success', 'Admin Panel refreshed from Dashboard & Supabase.');
                }}
                aria-label="Refresh Admin Panel"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-[#083463] whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden lg:inline">Refresh</span>
              </button>

              <button
                type="button"
                onClick={handleLockAdminPanel}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#083463] hover:bg-[#0D4480] px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0"
              >
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Lock Panel</span>
              </button>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-[1400px] w-full mx-auto">
            {!isStoreReady || isLoadingView ? (
              <PageSkeleton />
            ) : (
              <>
                {activeSection === 'dashboard' && (
                  <div className="space-y-6">
                    {/* Quick Admin Control & Sync Bar */}
                    <section className="rounded-xl border border-slate-200/80 bg-white p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                      <div>
                        <p className="text-xs font-medium text-slate-500">
                          {portalUsers.length} portal user(s) · {state.students.length} students ·{' '}
                          {state.teachers.length} teachers · {state.feeTransactions.length} fee challans
                          {lastSyncedAt ? ` · Saved ${lastSyncedAt}` : ''}
                        </p>
                        <h2 className="mt-0.5 font-display text-lg font-bold text-[#083463]">
                          Master Administrator Control Center
                        </h2>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSyncAllToCloud()}
                          disabled={isSyncingCloud}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#083463] hover:bg-[#0D4480] disabled:opacity-60 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                        >
                          <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                          {isSyncingCloud ? 'Saving All...' : 'Save All to Cloud'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowSchoolSetup(true)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
                        >
                          <School className="w-3.5 h-3.5" aria-hidden="true" />
                          Edit School &amp; Logo
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectSection('portal_users')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
                        >
                          <UserCog className="w-3.5 h-3.5" aria-hidden="true" />
                          Users &amp; Security
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectSection('ai_assistant')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#BFD9FA] bg-[#EAF3FF] hover:bg-[#D7E9FF] px-3.5 py-2 text-xs font-semibold text-[#083463] whitespace-nowrap shrink-0"
                        >
                          <Bot className="w-3.5 h-3.5" aria-hidden="true" />
                          AI Assistant
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectSection('payroll')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
                        >
                          <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                          Payroll
                        </button>
                      </div>
                    </section>

                    <DashboardView
                      lang={lang}
                      userName={adminSession.name}
                      schoolName={state.settings.schoolName}
                      userRole="admin"
                      linkedStudent={state.students[0]}
                      totalStudents={metrics.totalStudents}
                      totalTeachers={metrics.totalTeachers}
                      attendanceRate={metrics.attendanceRate}
                      todaysPresentStudents={metrics.todaysPresentStudents}
                      todaysAbsentStudents={metrics.todaysAbsentStudents}
                      todaysMarkedTotal={metrics.todaysMarkedTotal}
                      collectedFees={metrics.collectedFees}
                      pendingFees={metrics.pendingFees}
                      overdueFees={metrics.overdueFees}
                      totalFees={metrics.totalFees}
                      attendanceHistory30d={state.attendanceHistory30d}
                      monthlyAttendanceBars={metrics.monthlyAttendanceBars}
                      monthlyFeeBars={metrics.monthlyFeeBars}
                      classCounts={metrics.classCounts}
                      activityLog={state.activityLog}
                      announcements={state.announcements}
                      exams={state.exams}
                      onNavigate={(sec) => handleSelectSection(sec as AdminNavSection)}
                      onAddAnnouncement={addAnnouncement}
                      onRefresh={refreshStore}
                      onLoadDemoData={loadDemoData}
                      onClearAllData={clearAllData}
                      onNotify={notify}
                    />
                  </div>
                )}

                {activeSection === 'portal_users' && (
                  <div className="space-y-6">
                    {/* Summary Strip */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="rounded-xl border border-slate-200/80 bg-white p-4">
                        <p className="text-xs font-medium text-slate-500">Registered Portal Users</p>
                        <p className="mt-1 text-2xl font-bold text-[#083463] tabular-nums">
                          {portalUsers.length}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200/80 bg-white p-4">
                        <p className="text-xs font-medium text-slate-500">Admins</p>
                        <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                          {portalUsers.filter((u) => u.role === 'admin').length}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200/80 bg-white p-4">
                        <p className="text-xs font-medium text-slate-500">Teachers</p>
                        <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                          {portalUsers.filter((u) => u.role === 'teacher').length}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200/80 bg-white p-4">
                        <p className="text-xs font-medium text-slate-500">Students &amp; Parents</p>
                        <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                          {
                            portalUsers.filter(
                              (u) => u.role === 'student' || u.role === 'parent'
                            ).length
                          }
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                      {/* Supabase Portal Users Table */}
                      <section className="lg:col-span-8 rounded-xl border border-slate-200/80 bg-white p-5 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div>
                            <h2 className="text-base font-semibold text-slate-900">
                              Portal Users Directory (Supabase)
                            </h2>
                            <p className="text-xs text-slate-500">
                              Manage portal logins, assign roles, and link Student or Teacher profiles.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void loadPortalUsers()}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-[#083463] whitespace-nowrap shrink-0"
                          >
                            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                            Reload Users
                          </button>
                        </div>

                        {/* Search & Role Filter */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="relative flex-1 max-w-xs">
                            <Search
                              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                              aria-hidden="true"
                            />
                            <input
                              type="search"
                              value={userSearch}
                              onChange={(e) => setUserSearch(e.target.value)}
                              placeholder="Search name or email..."
                              className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-1.5 text-xs text-slate-900 focus:border-[#1D599F] focus:outline-none"
                            />
                          </div>

                          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
                            {(['all', 'admin', 'teacher', 'student', 'parent'] as const).map(
                              (roleOpt) => (
                                <button
                                  key={roleOpt}
                                  type="button"
                                  onClick={() => setUserRoleFilter(roleOpt)}
                                  className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 ${
                                    userRoleFilter === roleOpt
                                      ? 'bg-white text-slate-900 shadow-xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  {roleOpt}
                                </button>
                              )
                            )}
                          </div>
                        </div>

                        {/* Add User Form */}
                        <form
                          onSubmit={handleAddPortalUser}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-2 border-t border-slate-100"
                        >
                          <input
                            type="text"
                            required
                            value={newUserName}
                            onChange={(e) => setNewUserName(e.target.value)}
                            placeholder="Full Name"
                            className="sm:col-span-4 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#1D599F] focus:outline-none"
                          />
                          <input
                            type="email"
                            required
                            value={newUserEmail}
                            onChange={(e) => setNewUserEmail(e.target.value)}
                            placeholder="Email / Gmail"
                            className="sm:col-span-4 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#1D599F] focus:outline-none"
                          />
                          <select
                            value={newUserRole}
                            onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                            aria-label="New user role"
                            className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-[#1D599F] focus:outline-none"
                          >
                            <option value="admin">Admin</option>
                            <option value="teacher">Teacher</option>
                            <option value="student">Student</option>
                            <option value="parent">Parent</option>
                          </select>
                          <button
                            type="submit"
                            disabled={isSavingUser}
                            className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-[#083463] hover:bg-[#0D4480] disabled:opacity-60 px-3 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            {isSavingUser ? 'Saving' : 'Add User'}
                          </button>
                        </form>

                        {usersError && (
                          <div
                            role="alert"
                            className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800"
                          >
                            {usersError}
                          </div>
                        )}

                        {usersLoading ? (
                          <div className="py-10 text-center text-xs text-slate-500">
                            Loading portal users...
                          </div>
                        ) : filteredPortalUsers.length === 0 ? (
                          <div className="py-10 text-center">
                            <Users className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
                            <p className="mt-2 text-sm font-medium text-slate-700">
                              No matching portal users found
                            </p>
                            <p className="mt-1 text-xs text-slate-500">
                              Add a user above or sign into the school portal to see accounts here.
                            </p>
                          </div>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                              <thead>
                                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                                  <th className="py-2.5 pr-4">User</th>
                                  <th className="py-2.5 px-4">Role</th>
                                  <th className="py-2.5 px-4">Linked Profile</th>
                                  <th className="py-2.5 px-4">Joined</th>
                                  <th className="py-2.5 pl-4 text-right">Actions</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 text-xs">
                                {filteredPortalUsers.map((u) => {
                                  const linkedStu = u.linkedStudentId
                                    ? state.students.find((s) => s.id === u.linkedStudentId)
                                    : undefined;
                                  const linkedTch = u.linkedTeacherId
                                    ? state.teachers.find((tch) => tch.id === u.linkedTeacherId)
                                    : undefined;
                                  return (
                                    <tr key={u.id} className="hover:bg-slate-50/70">
                                      <td className="py-2.5 pr-4">
                                        <p className="font-semibold text-slate-900">{u.name}</p>
                                        <p className="text-slate-500 font-mono text-[11px]">
                                          {u.email}
                                        </p>
                                      </td>
                                      <td className="py-2.5 px-4">
                                        <select
                                          value={u.role}
                                          onChange={(e) =>
                                            void handleChangeUserRole(u, e.target.value as UserRole)
                                          }
                                          aria-label={`Role for ${u.email}`}
                                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 capitalize"
                                        >
                                          <option value="admin">Admin</option>
                                          <option value="teacher">Teacher</option>
                                          <option value="student">Student</option>
                                          <option value="parent">Parent</option>
                                        </select>
                                      </td>
                                      <td className="py-2.5 px-4 text-slate-600">
                                        {linkedStu
                                          ? `${linkedStu.name} (${linkedStu.rollNo})`
                                          : linkedTch
                                          ? `${linkedTch.name} (${linkedTch.subject})`
                                          : '—'}
                                      </td>
                                      <td className="py-2.5 px-4 text-slate-500 tabular-nums whitespace-nowrap">
                                        {u.createdAt
                                          ? new Date(u.createdAt).toLocaleDateString('en-GB', {
                                              day: '2-digit',
                                              month: 'short',
                                              year: 'numeric',
                                            })
                                          : '—'}
                                      </td>
                                      <td className="py-2.5 pl-4 text-right whitespace-nowrap">
                                        <div className="inline-flex items-center gap-1">
                                          <button
                                            type="button"
                                            onClick={() => openEditUserModal(u)}
                                            aria-label={`Edit ${u.email}`}
                                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#083463] hover:bg-slate-100"
                                          >
                                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                            Edit
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setDeleteUserTarget(u)}
                                            aria-label={`Delete ${u.email}`}
                                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#DC2626] hover:bg-red-50"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                            Remove
                                          </button>
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </section>

                      {/* Update /admn Login Credentials + Backup Control */}
                      <div className="lg:col-span-4 space-y-5">
                        <section className="rounded-xl border border-slate-200/80 bg-white p-5 space-y-4">
                          <div>
                            <h2 className="text-base font-semibold text-slate-900">
                              Admin Login Credentials
                            </h2>
                            <p className="mt-0.5 text-xs text-slate-500">
                              Update the Gmail and password required to unlock the /admn route.
                            </p>
                          </div>

                          <form onSubmit={handleUpdateAdminCredentials} autoComplete="off" className="space-y-3">
                            <div>
                              <label
                                htmlFor="update-admin-name"
                                className="block text-xs font-medium text-slate-700 mb-1"
                              >
                                Admin Display Name
                              </label>
                              <input
                                id="update-admin-name"
                                type="text"
                                required
                                value={nextAdminName}
                                onChange={(e) => setNextAdminName(e.target.value)}
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1D599F] focus:outline-none"
                              />
                            </div>

                            <div>
                              <label
                                htmlFor="update-admin-email"
                                className="block text-xs font-medium text-slate-700 mb-1"
                              >
                                Admin Gmail
                              </label>
                              <div className="relative">
                                <input
                                  id="update-admin-email"
                                  type={showNextEmail ? 'email' : 'password'}
                                  autoComplete="off"
                                  required
                                  value={nextAdminEmail}
                                  onChange={(e) => setNextAdminEmail(e.target.value)}
                                  placeholder="Enter Admin Gmail"
                                  className="w-full rounded-lg border border-slate-300 bg-white pl-3 pr-10 py-2 text-sm text-slate-900 focus:border-[#1D599F] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowNextEmail((prev) => !prev)}
                                  aria-label={showNextEmail ? 'Hide Admin Gmail' : 'Show Admin Gmail'}
                                  className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-md text-slate-400 hover:text-slate-700 flex items-center justify-center"
                                >
                                  {showNextEmail ? (
                                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                                  ) : (
                                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                </button>
                              </div>
                            </div>

                            <div>
                              <label
                                htmlFor="update-admin-pass"
                                className="block text-xs font-medium text-slate-700 mb-1"
                              >
                                New Password
                              </label>
                              <div className="relative">
                                <input
                                  id="update-admin-pass"
                                  type={showNextPassword ? 'text' : 'password'}
                                  autoComplete="off"
                                  required
                                  value={nextAdminPassword}
                                  onChange={(e) => setNextAdminPassword(e.target.value)}
                                  placeholder="Minimum 4 characters"
                                  className="w-full rounded-lg border border-slate-300 bg-white pl-3 pr-10 py-2 text-sm text-slate-900 focus:border-[#1D599F] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowNextPassword((prev) => !prev)}
                                  aria-label={showNextPassword ? 'Hide password' : 'Show password'}
                                  className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-md text-slate-400 hover:text-slate-700 flex items-center justify-center"
                                >
                                  {showNextPassword ? (
                                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                                  ) : (
                                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                </button>
                              </div>
                            </div>

                            <div>
                              <label
                                htmlFor="update-admin-confirm"
                                className="block text-xs font-medium text-slate-700 mb-1"
                              >
                                Confirm New Password
                              </label>
                              <input
                                id="update-admin-confirm"
                                type={showNextPassword ? 'text' : 'password'}
                                autoComplete="off"
                                required
                                value={nextAdminConfirm}
                                onChange={(e) => setNextAdminConfirm(e.target.value)}
                                placeholder="Re-enter new password"
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1D599F] focus:outline-none"
                              />
                            </div>

                            <button
                              type="submit"
                              disabled={isUpdatingCreds}
                              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#083463] hover:bg-[#0D4480] disabled:opacity-65 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                            >
                              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                              {isUpdatingCreds ? 'Updating...' : 'Update Admin Credentials'}
                            </button>
                          </form>
                        </section>

                        {/* Full Backup & Cloud Control */}
                        <section className="rounded-xl border border-slate-200/80 bg-white p-5 space-y-3">
                          <div>
                            <h2 className="text-base font-semibold text-slate-900">
                              Cloud Sync &amp; Full Backup
                            </h2>
                            <p className="mt-0.5 text-xs text-slate-500">
                              Export, restore, or push all Dashboard data directly to Supabase.
                            </p>
                          </div>

                          <div className="grid grid-cols-1 gap-2">
                            <button
                              type="button"
                              onClick={() => void handleSyncAllToCloud()}
                              disabled={isSyncingCloud}
                              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#EAF3FF] hover:bg-[#D7E9FF] px-3.5 py-2 text-xs font-semibold text-[#083463]"
                            >
                              <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                              {isSyncingCloud ? 'Syncing to Supabase...' : 'Save All Data to Cloud'}
                            </button>
                            <button
                              type="button"
                              onClick={handleExportFullBackup}
                              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700"
                            >
                              <Download className="w-3.5 h-3.5" aria-hidden="true" />
                              Download Full Backup (.json)
                            </button>
                            <button
                              type="button"
                              onClick={() => backupInputRef.current?.click()}
                              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700"
                            >
                              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                              Restore from Backup (.json)
                            </button>
                          </div>
                        </section>
                      </div>
                    </div>
                  </div>
                )}

                {activeSection === 'students' && (
                  <StudentsView
                    students={state.students}
                    totalStudents={metrics.totalStudents}
                    schoolName={state.settings.schoolName}
                    userRole="admin"
                    onAddStudent={addStudent}
                    onDeleteStudent={deleteStudent}
                    onSelectStudent={(studentId) => {
                      setSelectedStudentId(studentId);
                      setActiveSection('student_profile');
                    }}
                    onNotify={notify}
                  />
                )}

                {activeSection === 'student_profile' &&
                  (activeProfileStudent ? (
                    <StudentProfileView
                      student={activeProfileStudent}
                      attendanceRecords={state.attendanceRecords}
                      feeTransactions={state.feeTransactions}
                      examMarks={state.examMarks}
                      allExamMarks={state.examMarks}
                      exams={state.exams}
                      settings={state.settings}
                      canEditDocs={true}
                      onBack={() => handleSelectSection('students')}
                      onToggleDocument={toggleStudentDocument}
                      onOpenReceipt={(tx) => setReceiptTarget(tx)}
                      onOpenReportCard={(markRecord, exam, position, totalInClass) =>
                        setReportTarget({
                          markRecord,
                          exam,
                          position,
                          totalInClass,
                          student: activeProfileStudent,
                        })
                      }
                      onNotify={notify}
                    />
                  ) : (
                    <div className="rounded-xl border border-slate-200/80 bg-white py-12 text-center">
                      <User className="w-9 h-9 text-slate-300 mx-auto" aria-hidden="true" />
                      <p className="mt-2 text-sm font-medium text-slate-700">
                        No student profile available yet
                      </p>
                    </div>
                  ))}

                {activeSection === 'teachers' && (
                  <TeachersView
                    teachers={state.teachers}
                    totalTeachers={metrics.totalTeachers}
                    schoolName={state.settings.schoolName}
                    userRole="admin"
                    onAddTeacher={addTeacher}
                    onDeleteTeacher={deleteTeacher}
                    onNotify={notify}
                  />
                )}

                {activeSection === 'teacher_attendance' && (
                  <TeacherAttendanceView
                    teachers={state.teachers}
                    teacherAttendance={state.teacherAttendance}
                    schoolName={state.settings.schoolName}
                    userRole="admin"
                    onUpsertTeacherAttendance={upsertTeacherAttendance}
                    onDeleteTeacherAttendance={deleteTeacherAttendance}
                    onNotify={notify}
                    hideQuickStatusButtons
                  />
                )}

                {activeSection === 'attendance' && (
                  <AttendanceView
                    students={state.students}
                    classes={state.classes}
                    attendanceSessions={state.attendanceSessions}
                    attendanceRecords={state.attendanceRecords}
                    classAttendance={state.classAttendance}
                    attendanceHistory30d={state.attendanceHistory30d}
                    attendanceRate={metrics.attendanceRate}
                    monthlyAttendanceBars={metrics.monthlyAttendanceBars}
                    schoolName={state.settings.schoolName}
                    userRole="admin"
                    userName={adminSession.name}
                    linkedStudentId={state.students[0]?.id}
                    onAddSchoolClass={addSchoolClass}
                    onSaveAttendanceSession={saveStudentAttendanceSession}
                    onUpdateAttendanceRecord={updateStudentAttendanceRecord}
                    onAddClassAttendance={addClassAttendance}
                    onUpdateClassAttendance={updateClassAttendance}
                    onNotify={notify}
                  />
                )}

                {activeSection === 'fees' && (
                  <FeesView
                    transactions={state.feeTransactions}
                    students={state.students}
                    collectedFees={metrics.collectedFees}
                    pendingFees={metrics.pendingFees}
                    overdueFees={metrics.overdueFees}
                    totalFees={metrics.totalFees}
                    userRole="admin"
                    linkedStudentId={state.students[0]?.id}
                    onRecordPayment={recordFeePayment}
                    onAddTransaction={addFeeTransaction}
                    onOpenReceipt={(tx) => setReceiptTarget(tx)}
                    onSendReminder={handleSendFeeReminder}
                    onNotify={notify}
                  />
                )}

                {activeSection === 'payroll' && (
                  <AdminPayrollView
                    teachers={state.teachers}
                    teacherSalaries={state.teacherSalaries}
                    onAddSalary={addTeacherSalary}
                    onUpdateSalary={updateTeacherSalary}
                    onMarkSalaryPaid={markTeacherSalaryPaid}
                    onDeleteSalary={deleteTeacherSalary}
                    onNotify={notify}
                  />
                )}

                {activeSection === 'exams' && (
                  <ExamsView
                    exams={state.exams}
                    students={state.students}
                    examMarks={state.examMarks}
                    userRole="admin"
                    linkedStudentId={state.students[0]?.id}
                    onAddExam={addExam}
                    onDeleteExam={deleteExam}
                    onSaveStudentMarks={saveStudentMarks}
                    onOpenReportCard={(markRecord, exam, position, totalInClass, student) =>
                      setReportTarget({ markRecord, exam, position, totalInClass, student })
                    }
                    onNotify={notify}
                  />
                )}

                {activeSection === 'timetable' && (
                  <TimetableView
                    slots={state.timetable}
                    userRole="admin"
                    onAddSlot={addTimetableSlot}
                    onNotify={notify}
                  />
                )}

                {activeSection === 'library' && (
                  <LibraryView
                    books={state.libraryBooks}
                    students={state.students}
                    userRole="admin"
                    onAddBook={addLibraryBook}
                    onToggleIssue={toggleLibraryBookIssue}
                    onNotify={notify}
                  />
                )}

                {activeSection === 'notifications' && (
                  <NotificationsView
                    schoolName={state.settings.schoolName}
                    students={state.students}
                    announcements={state.announcements}
                    smsLogs={state.smsLogs}
                    userRole="admin"
                    onAddAnnouncement={addAnnouncement}
                    onSendSmsAlert={sendSmsAlert}
                    onNotify={notify}
                  />
                )}

                {activeSection === 'ai_assistant' && (
                  <AIAssistantView
                    key={`${adminSession.email}::${state.settings.schoolName}`}
                    state={state}
                    userRole="admin"
                    userName={adminSession.name}
                    userEmail={adminSession.email}
                    portalMode="admn"
                    totalStudents={metrics.totalStudents}
                    totalTeachers={metrics.totalTeachers}
                    attendanceRate={metrics.attendanceRate}
                    todaysPresentStudents={metrics.todaysPresentStudents}
                    todaysAbsentStudents={metrics.todaysAbsentStudents}
                    collectedFees={metrics.collectedFees}
                    pendingFees={metrics.pendingFees}
                    overdueFees={metrics.overdueFees}
                    onOpenReport={(rep) => setAiReportTarget(rep)}
                    onUpdateSettings={updateSettings}
                    onNotify={notify}
                  />
                )}

                {activeSection === 'reports' && (
                  <ReportsView
                    students={state.students}
                    teacherSalaries={state.teacherSalaries}
                    totalStudents={metrics.totalStudents}
                    totalTeachers={metrics.totalTeachers}
                    attendanceRate={metrics.attendanceRate}
                    collectedFees={metrics.collectedFees}
                    pendingFees={metrics.pendingFees}
                    overdueFees={metrics.overdueFees}
                    totalFees={metrics.totalFees}
                    onNotify={notify}
                  />
                )}

                {activeSection === 'settings' && (
                  <div className="space-y-5">
                    <div className="max-w-3xl rounded-xl border border-slate-200/80 bg-white p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0">
                        {state.settings.schoolLogoUrl ? (
                          <img
                            src={state.settings.schoolLogoUrl}
                            alt={`${state.settings.schoolName} logo`}
                            className="h-12 w-12 rounded-xl border border-slate-200 bg-white p-1 object-contain shrink-0"
                          />
                        ) : (
                          <div className="h-12 w-12 rounded-xl bg-[#EAF3FF] text-[#083463] flex items-center justify-center shrink-0">
                            <School className="w-6 h-6" aria-hidden="true" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <h2 className="text-sm font-semibold text-slate-900 truncate">
                            School Profile &amp; Branding Logo
                          </h2>
                          <p className="text-xs text-slate-500 truncate">
                            Update campus logo, official title, and registration badge across / and /admn.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowSchoolSetup(true)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#083463] hover:bg-[#0D4480] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        {t.actions.editSchool}
                      </button>
                    </div>

                    <SettingsView
                      settings={state.settings}
                      onUpdateSettings={updateSettings}
                      onClearAllData={clearAllData}
                      onLoadDemoData={loadDemoData}
                      onNotify={notify}
                    />

                    {/* Full Backup, Cloud Sync & Reset Controls */}
                    <section className="max-w-3xl rounded-xl border border-slate-200/80 bg-white p-5 space-y-3">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          Database Backup &amp; Cloud Sync Control
                        </h3>
                        <p className="text-xs text-slate-500">
                          All Dashboard modules are saved automatically to shared storage and Supabase. Use these tools for full backups or manual sync.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => void handleSyncAllToCloud()}
                          disabled={isSyncingCloud}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#083463] hover:bg-[#0D4480] disabled:opacity-60 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                        >
                          <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                          {isSyncingCloud ? 'Syncing...' : 'Save All to Cloud'}
                        </button>
                        <button
                          type="button"
                          onClick={handleExportFullBackup}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          Export JSON Backup
                        </button>
                        <button
                          type="button"
                          onClick={() => backupInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
                        >
                          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                          Restore JSON Backup
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            loadDemoData();
                            notify('success', 'Loaded sample students, faculty, fees & timetable.');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#EAF3FF] hover:bg-[#D7E9FF] px-3.5 py-2 text-xs font-semibold text-[#083463] whitespace-nowrap shrink-0"
                        >
                          <Database className="w-3.5 h-3.5" aria-hidden="true" />
                          Load Sample Data
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearAll(true)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 hover:bg-red-100 px-3.5 py-2 text-xs font-semibold text-[#DC2626] whitespace-nowrap shrink-0"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          Clear All Data
                        </button>
                      </div>
                    </section>
                  </div>
                )}
              </>
            )}
          </main>
        </div>
      </div>

      {/* Edit Portal User Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-portal-user-title"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 id="edit-portal-user-title" className="text-base font-semibold text-slate-900">
                  Edit Portal User
                </h3>
                <p className="text-xs text-slate-500 font-mono">{editingUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                aria-label="Close modal"
                className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveUserEdit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={editUserName}
                  onChange={(e) => setEditUserName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                <select
                  value={editUserRole}
                  onChange={(e) => setEditUserRole(e.target.value as UserRole)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="admin">Admin</option>
                  <option value="teacher">Teacher</option>
                  <option value="student">Student</option>
                  <option value="parent">Parent</option>
                </select>
              </div>

              {(editUserRole === 'student' || editUserRole === 'parent') && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Linked Student Profile
                  </label>
                  <select
                    value={editLinkedStudentId}
                    onChange={(e) => setEditLinkedStudentId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="">-- Default (First enrolled student) --</option>
                    {state.students.map((stu) => (
                      <option key={stu.id} value={stu.id}>
                        {stu.name} ({stu.rollNo} · {stu.grade})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {editUserRole === 'teacher' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Linked Teacher Record
                  </label>
                  <select
                    value={editLinkedTeacherId}
                    onChange={(e) => setEditLinkedTeacherId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="">-- None --</option>
                    {state.teachers.map((tch) => (
                      <option key={tch.id} value={tch.id}>
                        {tch.name} ({tch.subject})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingUserRow}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] disabled:opacity-60 rounded-lg"
                >
                  {isUpdatingUserRow ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {receiptTarget && (
        <FeeReceiptModal
          transaction={receiptTarget}
          settings={state.settings}
          onClose={() => setReceiptTarget(null)}
        />
      )}

      {reportTarget && (
        <ReportCardModal
          markRecord={reportTarget.markRecord}
          exam={reportTarget.exam}
          student={reportTarget.student}
          position={reportTarget.position}
          totalInClass={reportTarget.totalInClass}
          settings={state.settings}
          onClose={() => setReportTarget(null)}
        />
      )}

      {aiReportTarget && (
        <AIReportModal
          report={aiReportTarget}
          settings={state.settings}
          onClose={() => setAiReportTarget(null)}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteUserTarget)}
        title="Remove Portal User"
        description={
          deleteUserTarget
            ? `Remove ${deleteUserTarget.name} (${deleteUserTarget.email}) from the database?`
            : ''
        }
        confirmLabel="Remove User"
        onConfirm={() => void handleConfirmDeleteUser()}
        onCancel={() => setDeleteUserTarget(null)}
      />

      <ConfirmDialog
        open={confirmClearAll}
        title="Clear All School Data"
        description="This will remove all students, faculty, attendance, fee challans, payroll, exams, and library records from both Dashboard and Admin Panel."
        confirmLabel="Clear All Data"
        onConfirm={() => {
          clearAllData();
          setConfirmClearAll(false);
          notify('info', 'All school records cleared.');
        }}
        onCancel={() => setConfirmClearAll(false)}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
