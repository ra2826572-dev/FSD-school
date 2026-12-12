'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Copy,
  GraduationCap,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  RefreshCw,
  School,
  Search,
  Settings,
  User,
  UserCheck,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { TRANSLATIONS } from '../data/i18n';
import { formatPKR } from '../data/initialSchoolData';
import { hasRegisteredSchoolForEmail, useSchoolStore } from '../hooks/useSchoolStore';
import type { AIReportPayload } from '../lib/aiSchoolEngine';
import { syncUserToSupabase } from '../lib/supabaseSync';
import type {
  AppLanguage,
  ExamMarkRecord,
  ExamSchedule,
  FeeTransaction,
  NavSection,
  StudentRecord,
  UserRole,
} from '../types/school';
import { AttendanceView, ExamsView, TimetableView } from './AcademicsViews';
import { AIAssistantView } from './AIAssistantView';
import { AIReportModal } from './AIReportModal';
import { PageSkeleton } from './ConfirmDialog';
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
import { type AuthUser, SignInPage } from './SignInPage';
import { StudentProfileView } from './StudentProfileView';
import { TeacherAttendanceView } from './TeacherAttendanceView';
import { ToastContainer, type ToastItem } from './Toast';

const AUTH_STORAGE_KEY = 'fsd_active_session_v3';
const LANG_STORAGE_KEY = 'fsd_lang_pref_v1';
const PENDING_SETUP_PREFIX = 'fsd_pending_school_setup_email_';
const LEGACY_PENDING_SETUP_STORAGE_KEY = 'fsd_pending_school_setup_v1';
const SETUP_DONE_PREFIX = 'fsd_school_setup_done_';

function getPendingSetupKey(email: string): string {
  return `${PENDING_SETUP_PREFIX}${encodeURIComponent(email.trim().toLowerCase())}`;
}

function getSetupDoneKey(email: string): string {
  return `${SETUP_DONE_PREFIX}${encodeURIComponent(email.trim().toLowerCase())}`;
}

function loadSavedUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthUser> | null;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.email !== 'string' || !parsed.email.trim()) {
      return null;
    }
    return {
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name : 'School User',
      email: parsed.email.trim().toLowerCase(),
      role: parsed.role || 'admin',
      roleLabel: typeof parsed.roleLabel === 'string' && parsed.roleLabel ? parsed.roleLabel : 'Admin',
      linkedStudentId: parsed.linkedStudentId,
      linkedTeacherId: parsed.linkedTeacherId,
    };
  } catch {
    return null;
  }
}

function loadSavedLang(): AppLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
    return raw === 'ur' ? 'ur' : 'en';
  } catch {
    return 'en';
  }
}

const ALL_NAV_ITEMS: Array<{
  id: NavSection;
  icon: typeof LayoutDashboard;
  roles: UserRole[];
}> = [
  { id: 'dashboard', icon: LayoutDashboard, roles: ['admin', 'teacher', 'student', 'parent'] },
  { id: 'student_profile', icon: User, roles: ['student', 'parent'] },
  { id: 'students', icon: Users, roles: ['admin', 'teacher'] },
  { id: 'teachers', icon: UserCheck, roles: ['admin', 'teacher'] },
  { id: 'teacher_attendance', icon: CalendarCheck2, roles: ['admin', 'teacher'] },
  { id: 'attendance', icon: CheckCircle2, roles: ['admin', 'teacher', 'student', 'parent'] },
  { id: 'fees', icon: Banknote, roles: ['admin', 'student', 'parent'] },
  { id: 'exams', icon: ClipboardList, roles: ['admin', 'teacher', 'student', 'parent'] },
  { id: 'timetable', icon: CalendarDays, roles: ['admin', 'teacher', 'student', 'parent'] },
  { id: 'library', icon: BookOpen, roles: ['admin', 'teacher', 'student'] },
  { id: 'notifications', icon: MessageSquare, roles: ['admin', 'teacher', 'student', 'parent'] },
  { id: 'ai_assistant', icon: Bot, roles: ['admin', 'teacher', 'student', 'parent'] },
  { id: 'reports', icon: BarChart3, roles: ['admin'] },
  { id: 'settings', icon: Settings, roles: ['admin'] },
];

export function SchoolApp() {
  return (
    <PortalErrorBoundary portalLabel="School Portal">
      <SchoolAppContent />
    </PortalErrorBoundary>
  );
}

function SchoolAppContent() {
  const [isHydrated, setIsHydrated] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [lang, setLang] = useState<AppLanguage>('en');
  const [showSchoolSetup, setShowSchoolSetup] = useState(false);
  const [isFreshSetup, setIsFreshSetup] = useState(false);
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [isLoadingView, setIsLoadingView] = useState(false);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const [headerSearch, setHeaderSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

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

  const notifRef = useRef<HTMLDivElement>(null);
  const adminRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  // Hydrate persisted user session, language, and hash section on client mount
  useEffect(() => {
    let savedUser: AuthUser | null = null;
    try {
      savedUser = loadSavedUser();
      setAuthUser(savedUser);
      setLang(loadSavedLang());
      if (savedUser) {
        try {
          const pendingSetup =
            window.localStorage.getItem(getPendingSetupKey(savedUser.email)) === 'true';
          const hasRegisteredWorkspace = hasRegisteredSchoolForEmail(savedUser.email);
          if (pendingSetup || !hasRegisteredWorkspace) {
            setShowSchoolSetup(true);
            setIsFreshSetup(!hasRegisteredWorkspace);
          }
        } catch {
          // Ignore storage errors
        }
      }
      try {
        const hash = window.location.hash.replace('#', '') as NavSection;
        if (hash && ALL_NAV_ITEMS.some((item) => item.id === hash)) {
          setActiveSection(hash);
        }
      } catch {
        // Ignore invalid hash
      }
    } finally {
      setIsHydrated(true);
    }

    if (savedUser) {
      void fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: savedUser.email, portal: 'portal' }),
      }).catch(() => undefined);

      void syncUserToSupabase(savedUser)
        .then(({ user: syncedUser }) => {
          setAuthUser((curr) => {
            if (!curr || curr.email.toLowerCase() !== syncedUser.email.toLowerCase()) return curr;
            try {
              window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(syncedUser));
            } catch {
              // Ignore storage errors
            }
            return syncedUser;
          });
        })
        .catch(() => undefined);
    }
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
  } = useSchoolStore(authUser?.email);

  const t = TRANSLATIONS[lang];
  const userRole: UserRole = authUser?.role ?? 'admin';

  const notify = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotificationsOpen(false);
      }
      if (adminRef.current && !adminRef.current.contains(event.target as Node)) {
        setAdminMenuOpen(false);
      }
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setSearchFocused(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // Keep signed-in portal & section reflected in the browser URL link until explicit logout
  useEffect(() => {
    if (!isHydrated || !isStoreReady) return;
    try {
      const url = new URL(window.location.href);
      if (authUser && state.settings.isRegistered && !showSchoolSetup) {
        url.searchParams.set('portal', authUser.role);
        url.hash = activeSection;
      } else if (authUser) {
        url.searchParams.set('portal', authUser.role);
        url.hash = 'register';
      } else {
        url.searchParams.delete('portal');
        url.hash = '';
      }
      window.history.replaceState(null, '', url.toString());
    } catch {
      // Ignore history errors in restricted contexts
    }
  }, [isHydrated, isStoreReady, authUser, state.settings.isRegistered, showSchoolSetup, activeSection]);

  const allowedNavItems = useMemo(
    () => ALL_NAV_ITEMS.filter((item) => item.roles.includes(userRole)),
    [userRole]
  );

  // Resolve linked student for student/parent portals or selected profile
  const linkedStudent = useMemo(() => {
    if (authUser?.linkedStudentId) {
      const found = state.students.find((s) => s.id === authUser.linkedStudentId);
      if (found) return found;
    }
    return state.students[0];
  }, [authUser, state.students]);

  const activeProfileStudent = useMemo(() => {
    if (activeSection === 'student_profile' && selectedStudentId) {
      return state.students.find((s) => s.id === selectedStudentId) || linkedStudent;
    }
    return linkedStudent;
  }, [activeSection, selectedStudentId, state.students, linkedStudent]);

  const handleToggleLanguage = () => {
    const next: AppLanguage = lang === 'en' ? 'ur' : 'en';
    setLang(next);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
    notify('info', next === 'ur' ? 'زبان اردو (RTL) میں تبدیل ہو گئی' : 'Switched language to English (LTR).');
  };

  const handleSignIn = async (
    user: AuthUser,
    _rememberMe: boolean,
    authMode: 'signin' | 'signup' = 'signin'
  ) => {
    const { user: syncedUser, error } = await syncUserToSupabase(user, {
      overwriteProfile: authMode === 'signup',
    });

    const normalizedEmail = syncedUser.email.trim().toLowerCase();
    const hasRegisteredWorkspace = hasRegisteredSchoolForEmail(normalizedEmail);
    const needsSetupPage =
      syncedUser.role === 'admin' || !hasRegisteredWorkspace || authMode === 'signup';
    const freshSetup = authMode === 'signup' || !hasRegisteredWorkspace;

    try {
      const pendingKey = getPendingSetupKey(normalizedEmail);
      if (needsSetupPage) {
        window.localStorage.setItem(pendingKey, 'true');
      } else {
        window.localStorage.removeItem(pendingKey);
      }
      window.localStorage.removeItem(LEGACY_PENDING_SETUP_STORAGE_KEY);
      // Persist active session until user explicitly logs out
      window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(syncedUser));
    } catch {
      // Ignore storage errors
    }

    setAuthUser(syncedUser);
    setShowSchoolSetup(needsSetupPage);
    setIsFreshSetup(freshSetup);
    setActiveSection('dashboard');
    setSelectedStudentId(null);
    setHeaderSearch('');
    setNotificationsOpen(false);
    setAdminMenuOpen(false);
    setMobileMenuOpen(false);
    setReceiptTarget(null);
    setReportTarget(null);
    setAiReportTarget(null);

    void fetch('/api/auth/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: normalizedEmail, portal: 'portal' }),
    }).catch(() => undefined);

    if (error) {
      notify('error', `Signed in locally, but Supabase save failed: ${error}`);
    } else if (needsSetupPage) {
      notify('info', 'Add your school name, logo, and phone number to open the dashboard.');
    } else {
      notify('success', `Signed in as ${syncedUser.name} (${t.roles[syncedUser.role]}).`);
    }
  };

  const handleSignOut = () => {
    const currentEmail = authUser?.email;
    setAuthUser(null);
    setShowSchoolSetup(false);
    setIsFreshSetup(false);
    setAdminMenuOpen(false);
    setNotificationsOpen(false);
    setMobileMenuOpen(false);
    setHeaderSearch('');
    setActiveSection('dashboard');
    setSelectedStudentId(null);
    setReceiptTarget(null);
    setReportTarget(null);
    setAiReportTarget(null);
    void fetch('/api/auth/session', { method: 'DELETE' }).catch(() => undefined);
    try {
      window.localStorage.removeItem(AUTH_STORAGE_KEY);
      window.localStorage.removeItem(LEGACY_PENDING_SETUP_STORAGE_KEY);
      if (currentEmail) {
        window.localStorage.removeItem(getPendingSetupKey(currentEmail));
      }
    } catch {
      // Ignore storage errors
    }
  };

  const handleRefreshDashboard = () => {
    setAdminMenuOpen(false);
    setIsLoadingView(true);
    refreshStore();
    window.setTimeout(() => {
      setIsLoadingView(false);
      notify('success', 'Dashboard refreshed.');
    }, 180);
  };

  const handleCopyAdminLink = async () => {
    setAdminMenuOpen(false);
    try {
      const linkText = new URL('/admn', window.location.origin).toString();

      let copied = false;
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(linkText);
          copied = true;
        } catch {
          copied = false;
        }
      }

      if (!copied) {
        const ta = document.createElement('textarea');
        ta.value = linkText;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      }

      if (copied) {
        notify('success', 'Admin portal link copied.');
      } else {
        notify('info', 'Copy the browser address bar link to share your portal.');
      }
    } catch {
      notify('info', 'Copy the browser address bar link to open your portal.');
    }
  };

  const handleSelectSection = (section: NavSection) => {
    setMobileMenuOpen(false);
    setIsLoadingView(true);
    setActiveSection(section);
    if (section !== 'student_profile') {
      setSelectedStudentId(null);
    }
    window.setTimeout(() => setIsLoadingView(false), 120);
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

  if (!isHydrated || !isStoreReady) {
    return (
      <div className="min-h-screen bg-[#083463] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-white">
          <div className="h-12 w-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center">
            <School className="w-6 h-6 text-white" aria-hidden="true" />
          </div>
          <p className="text-xs font-medium text-blue-100/90 tracking-wide">
            Loading school portal...
          </p>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <>
        <SignInPage
          schoolName={state.settings.schoolName}
          schoolLogoUrl={state.settings.schoolLogoUrl}
          defaultEmail={state.settings.contactEmail}
          onSignIn={handleSignIn}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  if (!state.settings.isRegistered || showSchoolSetup) {
    const editingExisting = state.settings.isRegistered && !isFreshSetup;
    return (
      <>
        <RegisterSchoolPage
          key={authUser.email}
          authUser={authUser}
          initialSchoolName={state.settings.schoolName}
          initialLogoUrl={state.settings.schoolLogoUrl}
          initialPhone={state.settings.contactPhone}
          initialAddress={state.settings.address}
          isEditingExisting={editingExisting}
          onSaveAndContinue={(payload) => {
            updateSettings({
              schoolName: payload.schoolName,
              schoolLogoUrl: payload.schoolLogoUrl,
              contactPhone: payload.contactPhone,
              address: payload.address,
              contactEmail: authUser.email,
              isRegistered: true,
            });
            try {
              window.localStorage.removeItem(getPendingSetupKey(authUser.email));
              window.localStorage.removeItem(LEGACY_PENDING_SETUP_STORAGE_KEY);
              window.localStorage.setItem(getSetupDoneKey(authUser.email), '1');
            } catch {
              // Ignore storage errors
            }
            setShowSchoolSetup(false);
            setIsFreshSetup(false);
            setActiveSection('dashboard');
            notify('success', 'School profile saved! Opening dashboard.');
          }}
          onCancelEdit={
            editingExisting
              ? () => {
                  try {
                    window.localStorage.removeItem(getPendingSetupKey(authUser.email));
                    window.localStorage.removeItem(LEGACY_PENDING_SETUP_STORAGE_KEY);
                  } catch {
                    // Ignore storage errors
                  }
                  setShowSchoolSetup(false);
                  setIsFreshSetup(false);
                }
              : undefined
          }
          onSignOut={handleSignOut}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // Ensure current section is permitted or allowed profile view
  const effectiveSection: NavSection =
    activeSection === 'student_profile' || allowedNavItems.some((n) => n.id === activeSection)
      ? activeSection
      : 'dashboard';

  const pageTitle = t.nav[effectiveSection] || 'Dashboard';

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
        <School className="w-5 h-5" aria-hidden="true" />
      </div>
    );
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Consistent School Name & Logo */}
      <div className="px-4 pt-6 pb-5 flex items-center gap-3">
        {renderSidebarLogo()}
        <div className="min-w-0">
          <p className="font-display text-sm font-bold leading-snug text-white truncate">
            {state.settings.schoolName}
          </p>
          <p className="text-[11px] font-medium text-blue-100/80 truncate">
            {t.roles[userRole]} Portal
          </p>
        </div>
      </div>

      {/* Role-Filtered Navigation List */}
      <nav aria-label="Main navigation" className="flex-1 px-3 py-2 space-y-1 overflow-y-auto">
        {allowedNavItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            effectiveSection === item.id ||
            (effectiveSection === 'student_profile' && item.id === 'students');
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
              <span className="truncate">{t.nav[item.id]}</span>
              {item.id === 'ai_assistant' && (
                <span className="ml-auto rounded-md bg-emerald-400/20 border border-emerald-300/35 px-1.5 py-0.5 text-[9px] font-bold tracking-wider uppercase text-emerald-100">
                  NEW
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Sidebar Admin Link & Logout Footer */}
      <div className="px-3 py-3 border-t border-white/10 space-y-2">
        <button
          type="button"
          onClick={() =>
            userRole === 'admin'
              ? handleSelectSection('settings')
              : handleSelectSection('dashboard')
          }
          className="w-full rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 px-3 py-2.5 flex items-center gap-2.5 text-left transition-colors"
        >
          <div className="h-8 w-8 rounded-full bg-white/20 text-white flex items-center justify-center shrink-0">
            <UserCircle2 className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">{authUser.name}</p>
            <p className="text-[11px] text-blue-100/75 truncate">
              {userRole === 'admin' ? 'Administrator' : t.roles[userRole]}
            </p>
          </div>
        </button>

        <div className="px-1 flex items-center justify-between text-[11px] text-blue-100/65">
          <span className="inline-flex items-center gap-1 truncate">
            <GraduationCap className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="tabular-nums">{state.settings.academicYear}</span>
          </span>
          <span className="truncate max-w-[100px]">{state.settings.address}</span>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-blue-100/90 hover:bg-white/10 hover:text-white transition-colors"
        >
          <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{t.actions.signOut}</span>
        </button>
      </div>
    </div>
  );

  const hasPrintableModalOpen = Boolean(receiptTarget || reportTarget || aiReportTarget);

  return (
    <div dir={lang === 'ur' ? 'rtl' : 'ltr'} className="min-h-screen bg-[#F4F6F9] text-slate-900">
      {/* Main App Shell — hidden when printing a Fee Receipt or Report Card modal */}
      <div className={`min-h-screen flex ${hasPrintableModalOpen ? 'print:hidden' : ''}`}>
        {/* Desktop Fixed Sidebar */}
        <aside
          className={`hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 ${
            lang === 'ur' ? 'lg:right-0' : 'lg:left-0'
          } bg-gradient-to-b from-[#083463] to-[#052345] select-none z-30 print:hidden`}
        >
          {renderSidebarContent()}
        </aside>

        {/* Mobile Drawer Overlay */}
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
              {renderSidebarContent()}
            </aside>
          </div>
        )}

        {/* Main Content Area */}
        <div
          className={`flex-1 flex flex-col min-w-0 ${
            lang === 'ur' ? 'lg:pr-60' : 'lg:pl-60'
          } print:px-0`}
        >
          {/* Top Bar */}
          <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200/90 px-4 sm:px-7 flex items-center justify-between gap-4 print:hidden">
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
                <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 truncate">
                  {pageTitle}
                </h1>
                <p className="hidden sm:block text-[11px] text-slate-500 truncate max-w-[300px] tabular-nums">
                  {state.settings.schoolName} · {state.settings.contactPhone}
                </p>
              </div>

              {/* Quick Search Bar */}
              {(userRole === 'admin' || userRole === 'teacher') && (
                <div ref={searchRef} className="relative hidden md:block flex-1 max-w-sm ml-2">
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
                    className="w-full rounded-full border border-slate-200 bg-[#F4F7FB] pl-9 pr-4 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#1D599F] focus:outline-none"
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
                              s.grade.toLowerCase().includes(q)
                          )
                          .slice(0, 4);
                        const matchedTeachers = state.teachers
                          .filter(
                            (tch) =>
                              tch.name.toLowerCase().includes(q) ||
                              tch.subject.toLowerCase().includes(q)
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
                                  {stu.grade} · {stu.rollNo}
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
                                  Teacher · {tch.subject}
                                </span>
                              </button>
                            ))}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              <PWAInstallButton variant="header" />

              {/* Refresh Dashboard Button */}
              <button
                type="button"
                onClick={handleRefreshDashboard}
                title="Refresh Dashboard"
                aria-label="Refresh dashboard"
                className="h-9 w-9 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#083463] flex items-center justify-center transition-colors"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
              </button>

              {/* Language Switch (EN / اردو RTL) */}
              <button
                type="button"
                onClick={handleToggleLanguage}
                aria-label="Toggle English or Urdu language"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-[#083463] transition-colors whitespace-nowrap"
              >
                <Languages className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{lang === 'en' ? 'EN / اردو' : 'اردو / EN'}</span>
              </button>

              {/* Notification Bell Popover */}
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => {
                    setNotificationsOpen((prev) => !prev);
                    setAdminMenuOpen(false);
                  }}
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

              {/* User Profile Dropdown */}
              <div className="relative" ref={adminRef}>
                <button
                  type="button"
                  onClick={() => {
                    setAdminMenuOpen((prev) => !prev);
                    setNotificationsOpen(false);
                  }}
                  aria-expanded={adminMenuOpen}
                  className="flex items-center gap-2 rounded-lg px-2 py-1 text-sm font-medium text-slate-800 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <UserCircle2 className="w-7 h-7 text-[#083463]" aria-hidden="true" />
                  <div className="hidden sm:block text-left leading-tight">
                    <span className="block text-xs font-semibold text-slate-900">
                      {authUser.name}
                    </span>
                    <span className="block text-[10px] text-slate-500">
                      {userRole === 'admin' ? 'Administrator' : t.roles[userRole]}
                    </span>
                  </div>
                  <ChevronDown className="w-4 h-4 text-slate-500" aria-hidden="true" />
                </button>

                {adminMenuOpen && (
                  <div
                    className={`absolute ${
                      lang === 'ur' ? 'left-0' : 'right-0'
                    } mt-2 w-56 rounded-xl border border-slate-200 bg-white shadow-lg py-1.5 z-40`}
                  >
                    <div className="px-4 py-2.5 border-b border-slate-100">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {authUser.name}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">{authUser.email}</p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRefreshDashboard}
                      className="w-full px-4 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                      Refresh Dashboard
                    </button>
                    {userRole === 'admin' && (
                      <>
                        <button
                          type="button"
                          onClick={handleCopyAdminLink}
                          className="w-full px-4 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                        >
                          <Copy className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                          Copy Admin Link
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsFreshSetup(false);
                            setShowSchoolSetup(true);
                            setAdminMenuOpen(false);
                          }}
                          className="w-full px-4 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {t.actions.editSchool}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectSection('settings');
                            setAdminMenuOpen(false);
                          }}
                          className="w-full px-4 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {t.nav.settings}
                        </button>
                      </>
                    )}
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="w-full px-4 py-2 text-left text-xs font-semibold text-[#DC2626] hover:bg-red-50 flex items-center gap-2"
                    >
                      <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                      {t.actions.signOut}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Active Module Viewport */}
          <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-[1400px] w-full mx-auto">
            {isLoadingView ? (
              <PageSkeleton />
            ) : (
              <>
                {effectiveSection === 'dashboard' && (
                  <DashboardView
                    lang={lang}
                    userName={authUser.name}
                    schoolName={state.settings.schoolName}
                    schoolLogoUrl={state.settings.schoolLogoUrl}
                    schoolPhone={state.settings.contactPhone}
                    userRole={userRole}
                    linkedStudent={linkedStudent}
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
                    onNavigate={handleSelectSection}
                    onAddAnnouncement={addAnnouncement}
                    onRefresh={handleRefreshDashboard}
                    onLoadDemoData={loadDemoData}
                    onClearAllData={clearAllData}
                    onNotify={notify}
                  />
                )}

                {effectiveSection === 'students' && (
                  <StudentsView
                    students={state.students}
                    totalStudents={metrics.totalStudents}
                    schoolName={state.settings.schoolName}
                    userRole={userRole}
                    onAddStudent={addStudent}
                    onDeleteStudent={deleteStudent}
                    onSelectStudent={handleOpenStudentProfile}
                    onNotify={notify}
                  />
                )}

                {effectiveSection === 'student_profile' &&
                  (activeProfileStudent ? (
                    <StudentProfileView
                      student={activeProfileStudent}
                      attendanceRecords={state.attendanceRecords}
                      feeTransactions={state.feeTransactions}
                      examMarks={state.examMarks}
                      allExamMarks={state.examMarks}
                      exams={state.exams}
                      settings={state.settings}
                      canEditDocs={userRole === 'admin' || userRole === 'teacher'}
                      onBack={
                        userRole === 'admin' || userRole === 'teacher'
                          ? () => handleSelectSection('students')
                          : undefined
                      }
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
                      <p className="mt-1 text-xs text-slate-500">
                        Student details will appear once records are added by the school office.
                      </p>
                    </div>
                  ))}

                {effectiveSection === 'teachers' && (
                  <TeachersView
                    teachers={state.teachers}
                    totalTeachers={metrics.totalTeachers}
                    schoolName={state.settings.schoolName}
                    userRole={userRole}
                    onAddTeacher={addTeacher}
                    onDeleteTeacher={deleteTeacher}
                    onNotify={notify}
                  />
                )}

                {effectiveSection === 'teacher_attendance' && (
                  <TeacherAttendanceView
                    teachers={state.teachers}
                    teacherAttendance={state.teacherAttendance}
                    schoolName={state.settings.schoolName}
                    userRole={userRole}
                    onUpsertTeacherAttendance={upsertTeacherAttendance}
                    onDeleteTeacherAttendance={deleteTeacherAttendance}
                    onNotify={notify}
                  />
                )}

                {effectiveSection === 'attendance' && (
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
                    userRole={userRole}
                    userName={authUser.name}
                    linkedStudentId={linkedStudent?.id}
                    onAddSchoolClass={addSchoolClass}
                    onSaveAttendanceSession={saveStudentAttendanceSession}
                    onUpdateAttendanceRecord={updateStudentAttendanceRecord}
                    onAddClassAttendance={addClassAttendance}
                    onUpdateClassAttendance={updateClassAttendance}
                    onNotify={notify}
                  />
                )}

                {effectiveSection === 'fees' && (
                  <FeesView
                    transactions={state.feeTransactions}
                    students={state.students}
                    collectedFees={metrics.collectedFees}
                    pendingFees={metrics.pendingFees}
                    overdueFees={metrics.overdueFees}
                    totalFees={metrics.totalFees}
                    userRole={userRole}
                    linkedStudentId={linkedStudent?.id}
                    onRecordPayment={recordFeePayment}
                    onAddTransaction={addFeeTransaction}
                    onOpenReceipt={(tx) => setReceiptTarget(tx)}
                    onSendReminder={handleSendFeeReminder}
                    onNotify={notify}
                  />
                )}

                {effectiveSection === 'exams' && (
                  <ExamsView
                    exams={state.exams}
                    students={state.students}
                    examMarks={state.examMarks}
                    userRole={userRole}
                    linkedStudentId={linkedStudent?.id}
                    onAddExam={addExam}
                    onDeleteExam={deleteExam}
                    onSaveStudentMarks={saveStudentMarks}
                    onOpenReportCard={(markRecord, exam, position, totalInClass, student) =>
                      setReportTarget({ markRecord, exam, position, totalInClass, student })
                    }
                    onNotify={notify}
                  />
                )}

                {effectiveSection === 'timetable' && (
                  <TimetableView
                    slots={state.timetable}
                    userRole={userRole}
                    onAddSlot={addTimetableSlot}
                    onNotify={notify}
                  />
                )}

                {effectiveSection === 'library' && (
                  <LibraryView
                    books={state.libraryBooks}
                    students={state.students}
                    userRole={userRole}
                    onAddBook={addLibraryBook}
                    onToggleIssue={toggleLibraryBookIssue}
                    onNotify={notify}
                  />
                )}

                {effectiveSection === 'notifications' && (
                  <NotificationsView
                    schoolName={state.settings.schoolName}
                    students={state.students}
                    announcements={state.announcements}
                    smsLogs={state.smsLogs}
                    userRole={userRole}
                    onAddAnnouncement={addAnnouncement}
                    onSendSmsAlert={sendSmsAlert}
                    onNotify={notify}
                  />
                )}

                {effectiveSection === 'ai_assistant' && (
                  <AIAssistantView
                    key={`${authUser.email}::${state.settings.schoolName}`}
                    state={state}
                    userRole={userRole}
                    userName={authUser.name}
                    userEmail={authUser.email}
                    portalMode="portal"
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

                {effectiveSection === 'reports' && (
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

                {effectiveSection === 'settings' && (
                  <SettingsView
                    settings={state.settings}
                    onUpdateSettings={updateSettings}
                    onClearAllData={clearAllData}
                    onLoadDemoData={loadDemoData}
                    onNotify={notify}
                  />
                )}
              </>
            )}
          </main>
        </div>
      </div>

      {/* Printable Fee Challan / Receipt Modal */}
      {receiptTarget && (
        <FeeReceiptModal
          transaction={receiptTarget}
          settings={state.settings}
          onClose={() => setReceiptTarget(null)}
        />
      )}

      {/* Printable Student Report Card Modal */}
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

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
