'use client';

import { useState } from 'react';
import {
  Activity,
  ArrowRight,
  Banknote,
  BarChart3,
  BookOpen,
  Bot,
  Calendar,
  CalendarCheck2,
  ClipboardList,
  Clock,
  CreditCard,
  Database,
  ExternalLink,
  GraduationCap,
  Mail,
  Megaphone,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { TRANSLATIONS } from '../data/i18n';
import {
  formatCount,
  formatPKR,
  validateEmail,
  validateSchoolPhone,
} from '../data/initialSchoolData';
import { ConfirmDialog } from './ConfirmDialog';
import type {
  ActivityLogItem,
  Announcement,
  AppLanguage,
  AttendanceDayPoint,
  ExamSchedule,
  NavSection,
  StudentRecord,
  UserRole,
} from '../types/school';
import {
  AttendanceOverviewChart,
  FeeCollectionDonut,
  MonthlyAttendanceBarChart,
  type MonthlyAttendanceBarPoint,
  MonthlyFeeBarChart,
  StudentsPerClassBarChart,
} from './DashboardCharts';

interface DashboardViewProps {
  lang: AppLanguage;
  userName: string;
  schoolName: string;
  schoolLogoUrl?: string;
  schoolPhone?: string;
  userRole: UserRole;
  linkedStudent?: StudentRecord;
  totalStudents: number;
  totalTeachers: number;
  attendanceRate: number;
  todaysPresentStudents?: number;
  todaysAbsentStudents?: number;
  todaysMarkedTotal?: number;
  collectedFees: number;
  pendingFees: number;
  overdueFees: number;
  totalFees: number;
  attendanceHistory30d: AttendanceDayPoint[];
  monthlyAttendanceBars?: MonthlyAttendanceBarPoint[];
  monthlyFeeBars: Array<{ month: string; collected: number; pending: number }>;
  classCounts: Array<{ grade: string; fullGrade: string; count: number }>;
  activityLog: ActivityLogItem[];
  announcements: Announcement[];
  exams: ExamSchedule[];
  onNavigate: (section: NavSection) => void;
  onAddAnnouncement: (ann: Omit<Announcement, 'id'>) => void;
  onRefresh?: () => void;
  onLoadDemoData?: () => void;
  onClearAllData?: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  hideAttendanceNavigation?: boolean;
}

const ANNOUNCEMENT_DOT_COLORS = [
  'bg-[#10B981]',
  'bg-[#F59E0B]',
  'bg-[#EF4444]',
  'bg-[#3B82F6]',
];

export function DashboardView({
  lang,
  userName,
  schoolName,
  schoolLogoUrl,
  schoolPhone,
  userRole,
  linkedStudent,
  totalStudents,
  totalTeachers,
  attendanceRate,
  todaysPresentStudents = 0,
  todaysAbsentStudents = 0,
  todaysMarkedTotal = 0,
  collectedFees,
  pendingFees,
  overdueFees,
  totalFees,
  attendanceHistory30d,
  monthlyAttendanceBars = [],
  monthlyFeeBars,
  classCounts,
  activityLog,
  announcements,
  exams,
  onNavigate,
  onAddAnnouncement,
  onRefresh,
  onLoadDemoData,
  onClearAllData,
  onNotify,
  hideAttendanceNavigation = false,
}: DashboardViewProps) {
  const t = TRANSLATIONS[lang];
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<Announcement | null>(null);
  const [showAllAnnouncements, setShowAllAnnouncements] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [attendanceChartMode, setAttendanceChartMode] = useState<'daily' | 'monthly'>('daily');
  const [newTitle, setNewTitle] = useState('');
  const [newAudience, setNewAudience] = useState('All Students & Parents');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newDeliveryMode, setNewDeliveryMode] = useState<'WhatsApp' | 'Email' | 'Both'>('WhatsApp');
  const [newDetails, setNewDetails] = useState('');
  const [lastModalNoticeDispatch, setLastModalNoticeDispatch] = useState<{
    title: string;
    phone?: string;
    email?: string;
    waUrl?: string;
    mailtoUrl?: string;
  } | null>(null);

  const canManageNotices = userRole === 'admin';
  const totalPendingAmount = pendingFees + overdueFees;
  const isCleanWorkspace =
    totalStudents === 0 &&
    totalTeachers === 0 &&
    totalFees === 0 &&
    exams.length === 0 &&
    announcements.length === 0;

  const buildWhatsAppUrl = (phone: string, text: string): string => {
    const digits = phone.replace(/\D/g, '');
    const waPhone =
      digits.startsWith('0') && digits.length === 11 ? `92${digits.slice(1)}` : digits;
    return `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`;
  };

  const buildMailtoUrl = (email: string, subject: string, body: string): string =>
    `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(body)}`;

  const launchExternalLink = (url: string) => {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  const handleCreateAnnouncement = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = newTitle.trim();
    if (!trimmedTitle) {
      onNotify('error', 'Please enter a notice title before publishing.');
      return;
    }

    const rawPhone = newPhone.trim();
    const rawEmail = newEmail.trim();

    let formattedPhone: string | undefined;
    if (rawPhone) {
      const phoneValidation = validateSchoolPhone(rawPhone);
      if (!phoneValidation.valid) {
        onNotify('error', phoneValidation.message || 'Please enter a valid phone number.');
        return;
      }
      formattedPhone = phoneValidation.formatted;
    }

    let validEmail: string | undefined;
    if (rawEmail) {
      if (!validateEmail(rawEmail)) {
        onNotify('error', 'Please enter a valid email address.');
        return;
      }
      validEmail = rawEmail;
    }

    const formattedDate = new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date());

    const resolvedAudience = newAudience.trim() || 'Entire School';
    const resolvedDetails =
      newDetails.trim() || 'Official circular issued by School Administration.';

    onAddAnnouncement({
      title: trimmedTitle,
      date: formattedDate,
      audience: resolvedAudience,
      details: resolvedDetails,
    });

    const noticeBody = `${schoolName} — ${trimmedTitle}\nAudience: ${resolvedAudience}\n\n${resolvedDetails}`;
    const waUrl = formattedPhone ? buildWhatsAppUrl(formattedPhone, noticeBody) : undefined;
    const mailtoUrl = validEmail
      ? buildMailtoUrl(validEmail, `${schoolName}: ${trimmedTitle}`, noticeBody)
      : undefined;

    if (waUrl || mailtoUrl) {
      setLastModalNoticeDispatch({
        title: trimmedTitle,
        phone: formattedPhone,
        email: validEmail,
        waUrl,
        mailtoUrl,
      });
      const openWa =
        Boolean(waUrl) &&
        (!mailtoUrl || newDeliveryMode === 'WhatsApp' || newDeliveryMode === 'Both');
      const openMail =
        Boolean(mailtoUrl) &&
        (!waUrl || newDeliveryMode === 'Email' || newDeliveryMode === 'Both');

      if (openWa && waUrl) launchExternalLink(waUrl);
      if (openMail && mailtoUrl) launchExternalLink(mailtoUrl);

      if (openWa && openMail) {
        onNotify('success', 'Announcement published and prepared for WhatsApp & Email.');
      } else if (openWa) {
        onNotify('success', `Announcement published & opening WhatsApp for ${formattedPhone}.`);
      } else if (openMail) {
        onNotify('success', `Announcement published & opening Email for ${validEmail}.`);
      }
    } else {
      setLastModalNoticeDispatch(null);
      onNotify('success', 'Announcement published to Notice Board.');
    }

    setNewTitle('');
    setNewDetails('');
    setNewPhone('');
    setNewEmail('');
  };

  const quickActions: Array<{
    label: string;
    icon: typeof UserPlus;
    section: NavSection;
    roles: UserRole[];
  }> = [
    { label: t.actions.addStudent, icon: UserPlus, section: 'students', roles: ['admin'] },
    { label: t.actions.addTeacher, icon: Users, section: 'teachers', roles: ['admin'] },
    { label: 'Teacher Attendance', icon: UserCheck, section: 'teacher_attendance', roles: ['admin'] },
    { label: 'Daily Attendance', icon: CalendarCheck2, section: 'attendance', roles: ['admin', 'teacher', 'student', 'parent'] },
    { label: 'Collect Fees', icon: CreditCard, section: 'fees', roles: ['admin', 'student', 'parent'] },
    { label: 'Create Exam', icon: ClipboardList, section: 'exams', roles: ['admin', 'teacher'] },
    { label: 'View Reports', icon: BarChart3, section: 'reports', roles: ['admin'] },
    { label: 'Timetable', icon: BookOpen, section: 'timetable', roles: ['teacher', 'student', 'parent'] },
  ];

  const visibleQuickActions = quickActions
    .filter(
      (item) =>
        item.roles.includes(userRole) &&
        (!hideAttendanceNavigation ||
          (item.section !== 'attendance' && item.section !== 'teacher_attendance'))
    )
    .slice(0, 6);

  return (
    <div className="space-y-5">
      {/* Hero Welcome Banner matching modern navy school workspace */}
      <section
        aria-label="Welcome banner"
        className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#072B6C] via-[#0B46A8] to-[#1360D8] text-white shadow-sm"
      >
        <img
          src="/images/greenfield_campus_building_1796726866502.jpg"
          alt="School campus"
          className="absolute inset-y-0 right-0 w-full sm:w-3/5 h-full object-cover object-center opacity-35"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#062763] via-[#08388A]/90 to-[#0B46A8]/45"
          aria-hidden="true"
        />

        <div className="relative z-10 px-5 sm:px-7 py-5 sm:py-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-4">
            {schoolLogoUrl ? (
              <div className="h-12 w-12 rounded-2xl bg-white p-1 border border-white/25 flex items-center justify-center shrink-0 overflow-hidden">
                <img
                  src={schoolLogoUrl}
                  alt={`${schoolName} logo`}
                  className="h-full w-full object-contain rounded-xl"
                />
              </div>
            ) : (
              <div className="h-12 w-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                <GraduationCap className="w-6 h-6 text-white" aria-hidden="true" />
              </div>
            )}
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white">
                Welcome Back, {userName}!
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-blue-100/90">
                Manage <span className="font-semibold text-white">{schoolName}</span>
                {schoolPhone ? (
                  <>
                    {' '}
                    <span aria-hidden="true">·</span>{' '}
                    <span className="tabular-nums text-blue-50">{schoolPhone}</span>
                  </>
                ) : null}{' '}
                efficiently and stay updated.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 md:justify-end">
            <div className="hidden lg:block text-right pr-2">
              <p className="font-display italic text-base font-semibold leading-tight text-white">
                Better Education
              </p>
              <p className="font-display italic text-base font-semibold leading-tight text-amber-300">
                Brighter Future
              </p>
            </div>

            {isCleanWorkspace && userRole === 'admin' && onLoadDemoData && (
              <button
                type="button"
                onClick={() => {
                  onLoadDemoData();
                  onNotify('success', 'Loaded 60 Faisalabad students, 12 teachers & sample records.');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white text-[#083463] hover:bg-blue-50 px-3.5 py-2 text-xs font-semibold shadow-xs transition-colors whitespace-nowrap"
              >
                <Database className="w-3.5 h-3.5" aria-hidden="true" />
                Load Sample Data
              </button>
            )}

            {!isCleanWorkspace && userRole === 'admin' && onClearAllData && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 hover:bg-red-500/80 border border-white/25 px-3 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Clear Dashboard
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate('ai_assistant')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white text-[#083463] hover:bg-blue-50 px-3 py-2 text-xs font-semibold shadow-xs transition-colors whitespace-nowrap"
            >
              <Bot className="w-3.5 h-3.5" aria-hidden="true" />
              AI Assistant
            </button>

            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 px-3 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Refresh
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Role Context Banner for Student / Parent */}
      {(userRole === 'student' || userRole === 'parent') && linkedStudent && (
        <div className="rounded-xl border border-[#D4E6FC] bg-[#EAF3FF] px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#1D599F]">
              {userRole === 'parent' ? 'Parent Portal' : 'Student Portal'} · {linkedStudent.rollNo}
            </p>
            <p className="text-sm font-bold text-[#083463]">
              {linkedStudent.name} ({linkedStudent.grade} - {linkedStudent.section})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('student_profile')}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg transition-colors whitespace-nowrap"
            >
              View Student Profile
            </button>
            <button
              type="button"
              onClick={() => onNavigate('fees')}
              className="px-3.5 py-2 text-xs font-semibold text-[#083463] bg-white border border-[#BFD9FA] hover:bg-blue-50 rounded-lg transition-colors whitespace-nowrap"
            >
              Fee Challans
            </button>
          </div>
        </div>
      )}

      {/* KPI Stat Cards */}
      <section
        aria-label="School key metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4"
      >
        {/* Total Students */}
        <div className="rounded-2xl border border-[#D4E6FC] bg-white p-4 shadow-2xs flex flex-col justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-full bg-[#EAF3FF] text-[#1D599F] flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
                {formatCount(totalStudents)}
              </p>
              <p className="text-xs font-medium text-slate-500 truncate">
                {t.dashboard.totalStudents}
              </p>
            </div>
          </div>
          {(userRole === 'admin' || userRole === 'teacher') && (
            <div className="flex justify-end border-t border-slate-100 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('students')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D599F] hover:text-[#083463] hover:underline whitespace-nowrap"
              >
                <span>View Details</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {/* Total Teachers */}
        <div className="rounded-2xl border border-[#CEEED8] bg-white p-4 shadow-2xs flex flex-col justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-full bg-[#ECFBF0] text-[#1F8A4C] flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
                {formatCount(totalTeachers)}
              </p>
              <p className="text-xs font-medium text-slate-500 truncate">
                {t.dashboard.totalTeachers}
              </p>
            </div>
          </div>
          {(userRole === 'admin' || userRole === 'teacher') && (
            <div className="flex justify-end border-t border-slate-100 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('teachers')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#1F8A4C] hover:text-[#146033] hover:underline whitespace-nowrap"
              >
                <span>View Details</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {/* Today's Attendance % + Present/Absent counts */}
        <div className="rounded-2xl border border-[#E3D7FC] bg-white p-4 shadow-2xs flex flex-col justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-full bg-[#F4EEFF] text-[#6D3EC2] flex items-center justify-center shrink-0">
              <CalendarCheck2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
                {userRole === 'student' || userRole === 'parent'
                  ? `${linkedStudent?.attendancePct ?? attendanceRate}%`
                  : `${attendanceRate}%`}
              </p>
              <p className="text-xs font-medium text-slate-500 truncate">
                {t.dashboard.todaysAttendance}
              </p>
              {userRole !== 'student' && userRole !== 'parent' && (
                <p className="mt-0.5 text-[11px] font-medium tabular-nums truncate">
                  {todaysMarkedTotal > 0 ? (
                    <>
                      <span className="text-[#16A34A]">{formatCount(todaysPresentStudents)} Present</span>
                      <span className="mx-1 text-slate-300">·</span>
                      <span className="text-[#DC2626]">{formatCount(todaysAbsentStudents)} Absent</span>
                    </>
                  ) : (
                    <span className="text-slate-400">No attendance marked yet</span>
                  )}
                </p>
              )}
            </div>
          </div>
          {!hideAttendanceNavigation && (
            <div className="flex justify-end border-t border-slate-100 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#6D3EC2] hover:text-[#4F2896] hover:underline whitespace-nowrap"
              >
                <span>View Details</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {/* Fees Collected (This Month) */}
        <div className="rounded-2xl border border-[#F8E2BA] bg-white p-4 shadow-2xs flex flex-col justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-full bg-[#FFF6E5] text-[#B45309] flex items-center justify-center shrink-0">
              <Banknote className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xl font-bold text-slate-900 tabular-nums tracking-tight truncate">
                {formatPKR(collectedFees)}
              </p>
              <p className="text-xs font-medium text-slate-500 truncate">
                {t.dashboard.feesCollectedMonth}
              </p>
            </div>
          </div>
          <div className="flex justify-end border-t border-slate-100 pt-2">
            <button
              type="button"
              onClick={() => onNavigate(userRole === 'teacher' ? 'exams' : 'fees')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#B45309] hover:text-[#78350F] hover:underline whitespace-nowrap"
            >
              <span>View Details</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Pending Fees */}
        <div className="rounded-2xl border border-[#FAD7D2] bg-white p-4 shadow-2xs flex flex-col justify-between gap-3 sm:col-span-2 lg:col-span-1">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-full bg-[#FFF1EF] text-[#DC2626] flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xl font-bold text-slate-900 tabular-nums tracking-tight truncate">
                {formatPKR(totalPendingAmount)}
              </p>
              <p className="text-xs font-medium text-slate-500 truncate">
                {t.dashboard.pendingFees}
              </p>
            </div>
          </div>
          <div className="flex justify-end border-t border-slate-100 pt-2">
            <button
              type="button"
              onClick={() => onNavigate(userRole === 'teacher' ? 'attendance' : 'fees')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#DC2626] hover:underline whitespace-nowrap"
            >
              <span>View Details</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Middle Row: Attendance Overview + Recent Announcements */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200/80 bg-white p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#1D599F]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">
                {attendanceChartMode === 'daily'
                  ? t.dashboard.attendanceTrend
                  : 'Monthly Student Attendance (Jan – Dec)'}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setAttendanceChartMode('daily')}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                    attendanceChartMode === 'daily'
                      ? 'bg-[#083463] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Daily (7d / 30d)
                </button>
                <button
                  type="button"
                  onClick={() => setAttendanceChartMode('monthly')}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                    attendanceChartMode === 'monthly'
                      ? 'bg-[#083463] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Monthly (Jan–Dec)
                </button>
              </div>

              {!hideAttendanceNavigation && (
                <button
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D599F] hover:text-[#083463] hover:underline whitespace-nowrap shrink-0"
                >
                  <span>View Details</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {attendanceChartMode === 'daily' ? (
            <AttendanceOverviewChart data={attendanceHistory30d} />
          ) : (
            <MonthlyAttendanceBarChart data={monthlyAttendanceBars} />
          )}
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-5 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-3">
            <div className="flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#1D599F]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">
                {t.dashboard.noticeBoard}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowAllAnnouncements(true)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D599F] hover:text-[#083463] hover:underline whitespace-nowrap shrink-0"
            >
              <span>{t.dashboard.viewAll}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="divide-y divide-slate-100 flex-1">
            {announcements.length === 0 ? (
              <div className="py-10 text-center">
                <Megaphone className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium text-slate-700">No announcements yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  Post notices for teachers, students, and parents.
                </p>
                {canManageNotices && (
                  <button
                    type="button"
                    onClick={() => setShowAllAnnouncements(true)}
                    className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add First Notice
                  </button>
                )}
              </div>
            ) : (
              announcements.slice(0, 4).map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedAnnouncement(item)}
                  className="w-full py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 -mx-2 px-2 rounded-lg transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                        ANNOUNCEMENT_DOT_COLORS[idx % ANNOUNCEMENT_DOT_COLORS.length]
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate">{item.title}</p>
                      <p className="text-xs text-slate-500 truncate">{item.audience}</p>
                    </div>
                  </div>
                  <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                    {item.date}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Bottom Primary Row: Fee Collection Donut + Upcoming Exams + Quick Actions */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Fee Collection Donut */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200/80 bg-white p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-4 mb-3">
            <div className="flex items-center gap-2">
              <Wallet className="w-4 h-4 text-[#1D599F]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">Fee Collection</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('fees')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D599F] hover:text-[#083463] hover:underline whitespace-nowrap shrink-0"
            >
              <span>View Details</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <FeeCollectionDonut
            collected={collectedFees}
            pending={pendingFees}
            overdue={overdueFees}
            total={totalFees}
          />
        </div>

        {/* Upcoming Exams */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200/80 bg-white p-5 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-3">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#1D599F]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">
                {t.dashboard.upcomingExams}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('exams')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D599F] hover:text-[#083463] hover:underline whitespace-nowrap shrink-0"
            >
              <span>{t.dashboard.viewAll}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="divide-y divide-slate-100 flex-1">
            {exams.length === 0 ? (
              <div className="py-8 text-center">
                <ClipboardList className="w-7 h-7 text-slate-300 mx-auto" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium text-slate-700">
                  No upcoming exams scheduled
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Schedule tests or term exams to notify classes.
                </p>
                {(userRole === 'admin' || userRole === 'teacher') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('exams')}
                    className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add First Exam
                  </button>
                )}
              </div>
            ) : (
              exams.slice(0, 4).map((exam) => (
                <button
                  key={exam.id}
                  type="button"
                  onClick={() => onNavigate('exams')}
                  className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 -mx-2 px-2 rounded-lg transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-8 w-8 rounded-lg bg-[#EAF3FF] text-[#1D599F] flex items-center justify-center shrink-0">
                      <ClipboardList className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 truncate">{exam.title}</p>
                      <p className="text-xs text-slate-500 tabular-nums">{exam.date}</p>
                    </div>
                  </div>
                  <span className="rounded-md bg-[#EAF3FF] px-2.5 py-1 text-[11px] font-semibold text-[#1D599F] whitespace-nowrap shrink-0">
                    {exam.grades}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Quick Actions */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200/80 bg-white p-5 flex flex-col">
          <div className="flex items-center gap-2 mb-3">
            <Zap className="w-4 h-4 text-[#1D599F]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">Quick Actions</h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-2.5 flex-1">
            {visibleQuickActions.map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.label}
                  type="button"
                  onClick={() => onNavigate(action.section)}
                  className="rounded-xl border border-slate-200/90 bg-[#F8FAFC] hover:bg-[#EAF3FF] hover:border-[#BFD9FA] px-3 py-3.5 flex flex-col items-center justify-center gap-2 text-center transition-colors"
                >
                  <div className="h-9 w-9 rounded-full bg-white border border-slate-200/80 text-[#1D599F] flex items-center justify-center shadow-2xs">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <span className="text-xs font-semibold text-slate-700 leading-tight">
                    {action.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Secondary Analytics & Activity Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 rounded-2xl border border-slate-200/80 bg-white p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-4 mb-2">
            <h2 className="text-base font-semibold text-slate-900">
              {t.dashboard.monthlyFeeCollection}
            </h2>
            <span className="text-xs text-slate-500">Sep – Feb (PKR)</span>
          </div>
          <MonthlyFeeBarChart data={monthlyFeeBars} />
        </div>

        <div className="lg:col-span-4 rounded-2xl border border-slate-200/80 bg-white p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-4 mb-2">
            <h2 className="text-base font-semibold text-slate-900">
              {t.dashboard.studentsPerClass}
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">Grades 1 – 10</span>
          </div>
          <StudentsPerClassBarChart data={classCounts} />
        </div>

        <div className="lg:col-span-4 rounded-2xl border border-slate-200/80 bg-white p-5 flex flex-col">
          <div className="flex items-center gap-2 mb-3">
            <Activity className="w-4 h-4 text-[#083463]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">
              {t.dashboard.recentActivity}
            </h2>
          </div>

          <div className="divide-y divide-slate-100 flex-1">
            {activityLog.length === 0 ? (
              <div className="py-8 text-center">
                <Activity className="w-7 h-7 text-slate-300 mx-auto" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium text-slate-700">No recent activity</p>
                <p className="mt-1 text-xs text-slate-500">
                  Student enrollments, fee receipts, and attendance updates appear here.
                </p>
              </div>
            ) : (
              activityLog.slice(0, 4).map((item) => (
                <div key={item.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800 truncate">{item.title}</p>
                    <p className="text-xs text-slate-500 line-clamp-1">{item.detail}</p>
                  </div>
                  <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                    {item.timestamp}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Selected Announcement Detail Modal */}
      {selectedAnnouncement && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="announcement-modal-title"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 shadow-xl p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500 tabular-nums">
                  {selectedAnnouncement.date} · {selectedAnnouncement.audience}
                </p>
                <h3 id="announcement-modal-title" className="mt-1 text-lg font-semibold text-slate-900">
                  {selectedAnnouncement.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAnnouncement(null)}
                aria-label="Close announcement details"
                className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-slate-600">
              {selectedAnnouncement.details}
            </p>
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedAnnouncement(null)}
                className="px-4 py-2 text-sm font-medium text-white bg-[#083463] rounded-lg hover:bg-[#0D4480] transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* All Announcements & Notice Composer Modal */}
      {showAllAnnouncements && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="all-announcements-title"
        >
          <div className="w-full max-w-xl rounded-xl bg-white border border-slate-200 shadow-xl overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <h3 id="all-announcements-title" className="text-base font-semibold text-slate-900">
                School Notice Board
              </h3>
              <button
                type="button"
                onClick={() => setShowAllAnnouncements(false)}
                aria-label="Close announcements modal"
                className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              {canManageNotices && (
                <form
                  onSubmit={handleCreateAnnouncement}
                  className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200/80"
                >
                  <p className="text-sm font-semibold text-slate-800">Post New Notice</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="Announcement title"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                    />
                    <input
                      type="text"
                      value={newAudience}
                      onChange={(e) => setNewAudience(e.target.value)}
                      placeholder="Target audience"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="relative">
                      <Phone
                        className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="tel"
                        value={newPhone}
                        onChange={(e) => setNewPhone(e.target.value)}
                        placeholder="Phone for WhatsApp (optional)"
                        className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-2 text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                      />
                    </div>
                    <div className="relative">
                      <Mail
                        className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="email"
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        placeholder="Email address (optional)"
                        className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                      />
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={newDetails}
                    onChange={(e) => setNewDetails(e.target.value)}
                    placeholder="Notice details (schedule, venue, instructions)"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {newPhone.trim() && newEmail.trim() ? (
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-medium text-slate-600 mr-1">Send via:</span>
                        {(['WhatsApp', 'Email', 'Both'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setNewDeliveryMode(mode)}
                            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                              newDeliveryMode === mode
                                ? 'bg-[#083463] text-white'
                                : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {mode}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-500">
                        Add phone or email to send directly via WhatsApp or Email.
                      </span>
                    )}
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#083463] rounded-lg hover:bg-[#0D4480] transition-colors whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {newPhone.trim() && newEmail.trim()
                        ? `Publish & Send (${newDeliveryMode})`
                        : newPhone.trim()
                        ? 'Publish & Send WhatsApp'
                        : newEmail.trim()
                        ? 'Publish & Send Email'
                        : 'Publish Notice'}
                    </button>
                  </div>
                  {lastModalNoticeDispatch && (
                    <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-600">
                        Ready to share <span className="font-semibold text-slate-800">{lastModalNoticeDispatch.title}</span>:
                      </span>
                      <div className="flex flex-wrap items-center gap-3">
                        {lastModalNoticeDispatch.waUrl && (
                          <a
                            href={lastModalNoticeDispatch.waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#16A34A] hover:underline"
                          >
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Open WhatsApp ({lastModalNoticeDispatch.phone})</span>
                          </a>
                        )}
                        {lastModalNoticeDispatch.mailtoUrl && (
                          <a
                            href={lastModalNoticeDispatch.mailtoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#1D599F] hover:underline"
                          >
                            <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Send Email ({lastModalNoticeDispatch.email})</span>
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </form>
              )}

              {announcements.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500">
                  No notices published yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {announcements.map((ann) => (
                    <div key={ann.id} className="py-3.5">
                      <div className="flex items-center justify-between gap-4">
                        <p className="text-sm font-semibold text-slate-900">{ann.title}</p>
                        <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                          {ann.date}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{ann.audience}</p>
                      <p className="mt-1.5 text-sm text-slate-600">{ann.details}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmClear}
        title="Clear Dashboard Data"
        description="This resets all students, teachers, fees, attendance, exams, and announcements to zero while keeping your school name and logo intact."
        confirmLabel="Clear Dashboard"
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          onClearAllData?.();
          setConfirmClear(false);
          onNotify('success', 'Dashboard cleared and refreshed.');
        }}
      />
    </div>
  );
}
