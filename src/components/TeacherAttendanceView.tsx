'use client';

import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  TeacherAttendanceRecord,
  TeacherAttendanceStatus,
  TeacherRecord,
  UserRole,
} from '../types/school';
import {
  formatDisplayDatePK,
  getKarachiDateString,
  getKarachiMonthYear,
  getWorkingDatesInMonth,
  MONTH_NAMES,
} from '../utils/dateKarachi';
import { exportToExcelCSV } from './Printables';

interface TeacherAttendanceViewProps {
  teachers: TeacherRecord[];
  teacherAttendance: TeacherAttendanceRecord[];
  schoolName?: string;
  userRole: UserRole;
  onUpsertTeacherAttendance: (payload: {
    teacherId: string;
    date: string;
    status: TeacherAttendanceStatus;
    checkIn?: string;
    checkOut?: string;
    remarks?: string;
  }) => void;
  onDeleteTeacherAttendance: (id: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  hideQuickStatusButtons?: boolean;
}

const STATUS_OPTIONS: TeacherAttendanceStatus[] = ['Present', 'Late', 'Half Day', 'Absent'];

function getStatusBadgeClasses(status: TeacherAttendanceStatus | 'Unmarked'): string {
  switch (status) {
    case 'Present':
      return 'bg-emerald-50 text-[#16A34A] border-emerald-200';
    case 'Late':
      return 'bg-amber-50 text-[#D97706] border-amber-200';
    case 'Half Day':
      return 'bg-[#EAF3FF] text-[#1D599F] border-[#BFD9FA]';
    case 'Absent':
      return 'bg-red-50 text-[#DC2626] border-red-200';
    default:
      return 'bg-slate-100 text-slate-500 border-slate-200';
  }
}

export function TeacherAttendanceView({
  teachers,
  teacherAttendance,
  schoolName = 'Fsd Public School',
  userRole,
  onUpsertTeacherAttendance,
  onDeleteTeacherAttendance,
  onNotify,
  hideQuickStatusButtons = false,
}: TeacherAttendanceViewProps) {
  const todayIso = getKarachiDateString();
  const currentMY = getKarachiMonthYear();
  const canEdit = userRole === 'admin';

  const [activeTab, setActiveTab] = useState<'daily' | 'monthly'>('daily');

  // Daily register filters
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [teacherFilter, setTeacherFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'All' | TeacherAttendanceStatus | 'Unmarked'>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Monthly report filters
  const [reportMonth, setReportMonth] = useState<number>(currentMY.month);
  const [reportYear, setReportYear] = useState<number>(currentMY.year);
  const [reportTeacherFilter, setReportTeacherFilter] = useState('All');
  const [expandedTeacherId, setExpandedTeacherId] = useState<string | null>(null);

  // Mark / Edit Attendance Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [formTeacherId, setFormTeacherId] = useState('');
  const [formDate, setFormDate] = useState(todayIso);
  const [formStatus, setFormStatus] = useState<TeacherAttendanceStatus>('Present');
  const [formCheckIn, setFormCheckIn] = useState('08:00');
  const [formCheckOut, setFormCheckOut] = useState('14:00');
  const [formRemarks, setFormRemarks] = useState('');

  // Lookup existing attendance for (teacherId, date)
  const recordByTeacherAndDate = useMemo(() => {
    const map = new Map<string, TeacherAttendanceRecord>();
    for (const rec of teacherAttendance) {
      map.set(`${rec.teacherId}__${rec.date}`, rec);
    }
    return map;
  }, [teacherAttendance]);

  // Daily summary metrics for selectedDate across ALL registered teachers
  const dailySummary = useMemo(() => {
    const total = teachers.length;
    let present = 0;
    let late = 0;
    let halfDay = 0;
    let absent = 0;
    let unmarked = 0;

    for (const t of teachers) {
      const rec = recordByTeacherAndDate.get(`${t.id}__${selectedDate}`);
      if (!rec) {
        unmarked++;
      } else if (rec.status === 'Present') {
        present++;
      } else if (rec.status === 'Late') {
        late++;
      } else if (rec.status === 'Half Day') {
        halfDay++;
      } else {
        absent++;
      }
    }

    const effectivePresent = present + late + halfDay * 0.5;
    const dailyPct = total > 0 ? Math.round((effectivePresent / total) * 100) : 0;

    return { total, present, late, halfDay, absent, unmarked, dailyPct };
  }, [teachers, recordByTeacherAndDate, selectedDate]);

  // Filtered daily rows
  const dailyRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return teachers
      .map((teacher) => {
        const record = recordByTeacherAndDate.get(`${teacher.id}__${selectedDate}`);
        const status: TeacherAttendanceStatus | 'Unmarked' = record?.status ?? 'Unmarked';
        return {
          teacher,
          designation: teacher.designation || `${teacher.subject} · ${teacher.department}`,
          record,
          status,
        };
      })
      .filter((row) => {
        if (teacherFilter !== 'All' && row.teacher.id !== teacherFilter) return false;
        if (statusFilter !== 'All' && row.status !== statusFilter) return false;
        if (
          q &&
          !row.teacher.name.toLowerCase().includes(q) &&
          !row.teacher.employeeId.toLowerCase().includes(q) &&
          !row.designation.toLowerCase().includes(q) &&
          !(row.teacher.schoolName || schoolName).toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
  }, [teachers, recordByTeacherAndDate, selectedDate, teacherFilter, statusFilter, searchQuery, schoolName]);

  // Monthly Teacher Attendance Report calculations
  const reportMonthKey = `${reportYear}-${String(reportMonth).padStart(2, '0')}`;
  const workingDatesInMonth = useMemo(() => {
    const cap = reportMonthKey === todayIso.slice(0, 7) ? todayIso : undefined;
    return getWorkingDatesInMonth(reportYear, reportMonth, cap);
  }, [reportYear, reportMonth, reportMonthKey, todayIso]);

  const monthlyReportRows = useMemo(() => {
    const monthPrefix = reportMonthKey;
    const baseWorkingDays = Math.max(1, workingDatesInMonth.length);

    return teachers
      .filter((t) => reportTeacherFilter === 'All' || t.id === reportTeacherFilter)
      .map((teacher) => {
        const monthRecords = teacherAttendance
          .filter((r) => r.teacherId === teacher.id && r.date.startsWith(monthPrefix))
          .sort((a, b) => b.date.localeCompare(a.date));

        const presentDays = monthRecords.filter((r) => r.status === 'Present').length;
        const lateDays = monthRecords.filter((r) => r.status === 'Late').length;
        const halfDays = monthRecords.filter((r) => r.status === 'Half Day').length;
        const absentDays = monthRecords.filter((r) => r.status === 'Absent').length;
        const recordedDays = monthRecords.length;

        const workingDays = Math.max(baseWorkingDays, recordedDays);
        const attendedEquivalent = presentDays + lateDays + halfDays * 0.5;
        const attendancePct =
          workingDays > 0 ? Math.round((attendedEquivalent / workingDays) * 100) : 0;

        return {
          teacher,
          designation: teacher.designation || `${teacher.subject} · ${teacher.department}`,
          workingDays,
          recordedDays,
          presentDays,
          lateDays,
          halfDays,
          absentDays,
          attendancePct,
          monthRecords,
        };
      });
  }, [teachers, teacherAttendance, reportMonthKey, workingDatesInMonth, reportTeacherFilter]);

  const monthlyAggregate = useMemo(() => {
    const workingDays = workingDatesInMonth.length;
    const totalPresent = monthlyReportRows.reduce(
      (s, r) => s + r.presentDays + r.lateDays,
      0
    );
    const totalHalf = monthlyReportRows.reduce((s, r) => s + r.halfDays, 0);
    const totalAbsent = monthlyReportRows.reduce((s, r) => s + r.absentDays, 0);
    const totalExpected = monthlyReportRows.reduce((s, r) => s + r.workingDays, 0);
    const avgPct =
      totalExpected > 0
        ? Math.round(((totalPresent + totalHalf * 0.5) / totalExpected) * 100)
        : 0;
    return { workingDays, totalPresent, totalHalf, totalAbsent, avgPct };
  }, [monthlyReportRows, workingDatesInMonth]);

  // Duplicate check for modal create mode
  const duplicateExisting = useMemo(() => {
    if (!formTeacherId || !formDate) return undefined;
    return recordByTeacherAndDate.get(`${formTeacherId}__${formDate}`);
  }, [recordByTeacherAndDate, formTeacherId, formDate]);

  const openCreateModal = () => {
    setModalMode('create');
    setFormTeacherId(teachers[0]?.id ?? '');
    setFormDate(selectedDate);
    setFormStatus('Present');
    setFormCheckIn('08:00');
    setFormCheckOut('14:00');
    setFormRemarks('');
    setModalOpen(true);
  };

  const openEditModal = (teacherId: string, date: string) => {
    const existing = recordByTeacherAndDate.get(`${teacherId}__${date}`);
    setModalMode('edit');
    setFormTeacherId(teacherId);
    setFormDate(date);
    setFormStatus(existing?.status ?? 'Present');
    setFormCheckIn(existing?.checkIn || (existing?.status === 'Absent' ? '' : '08:00'));
    setFormCheckOut(existing?.checkOut || '');
    setFormRemarks(existing?.remarks || '');
    setModalOpen(true);
  };

  const handleSaveModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTeacherId || !formDate) {
      onNotify('error', 'Please select a teacher and date.');
      return;
    }
    if (modalMode === 'create' && duplicateExisting) {
      onNotify(
        'error',
        'Duplicate attendance prevented: this teacher already has an attendance record on this date.'
      );
      return;
    }
    const targetTeacher = teachers.find((t) => t.id === formTeacherId);
    onUpsertTeacherAttendance({
      teacherId: formTeacherId,
      date: formDate,
      status: formStatus,
      checkIn: formStatus === 'Absent' ? '' : formCheckIn,
      checkOut: formStatus === 'Absent' ? '' : formCheckOut,
      remarks: formRemarks.trim(),
    });
    setSelectedDate(formDate);
    setModalOpen(false);
    onNotify(
      'success',
      `Attendance ${modalMode === 'edit' ? 'updated' : 'saved'} for ${
        targetTeacher?.name || 'Teacher'
      } (${formDate}).`
    );
  };

  const handleMarkAllPresent = () => {
    if (teachers.length === 0) return;
    for (const t of teachers) {
      const existing = recordByTeacherAndDate.get(`${t.id}__${selectedDate}`);
      if (!existing) {
        onUpsertTeacherAttendance({
          teacherId: t.id,
          date: selectedDate,
          status: 'Present',
          checkIn: '08:00',
          checkOut: '14:00',
        });
      }
    }
    onNotify('success', `Marked remaining teachers Present for ${selectedDate}.`);
  };

  const handleExportCsv = () => {
    if (activeTab === 'daily') {
      exportToExcelCSV(
        `teacher-attendance-${selectedDate}.csv`,
        ['Teacher ID', 'Teacher Name', 'School Name', 'Designation', 'Date', 'Status', 'Check-In', 'Check-Out', 'Remarks'],
        dailyRows.map((r) => [
          r.teacher.employeeId,
          r.teacher.name,
          r.teacher.schoolName || schoolName,
          r.designation,
          selectedDate,
          r.status,
          r.record?.checkIn || '-',
          r.record?.checkOut || '-',
          r.record?.remarks || '',
        ])
      );
      onNotify('success', `Exported daily teacher attendance for ${selectedDate}.`);
    } else {
      exportToExcelCSV(
        `teacher-monthly-attendance-${reportMonthKey}.csv`,
        [
          'Teacher ID',
          'Teacher Name',
          'School Name',
          'Designation',
          'Month',
          'Working Days',
          'Present Days',
          'Late Days',
          'Half Days',
          'Absent Days',
          'Attendance %',
        ],
        monthlyReportRows.map((r) => [
          r.teacher.employeeId,
          r.teacher.name,
          r.teacher.schoolName || schoolName,
          r.designation,
          `${MONTH_NAMES[reportMonth - 1]} ${reportYear}`,
          r.workingDays,
          r.presentDays,
          r.lateDays,
          r.halfDays,
          r.absentDays,
          `${r.attendancePct}%`,
        ])
      );
      onNotify(
        'success',
        `Exported monthly teacher report (${MONTH_NAMES[reportMonth - 1]} ${reportYear}).`
      );
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Teacher Attendance Management
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {schoolName} · Separate faculty register · Check-in/check-out tracking, Pakistan time (PKT), and monthly reports
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export Excel
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Export PDF
            </button>
            {canEdit && teachers.length > 0 && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Mark Attendance
              </button>
            )}
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-2 overflow-x-auto print:hidden">
          <button
            type="button"
            onClick={() => setActiveTab('daily')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
              activeTab === 'daily'
                ? 'bg-[#083463] text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <CalendarCheck2 className="w-3.5 h-3.5" />
            Daily Teacher Register
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('monthly')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
              activeTab === 'monthly'
                ? 'bg-[#083463] text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Monthly Attendance Report
          </button>
        </div>
      </div>

      {/* TAB 1: DAILY TEACHER ATTENDANCE REGISTER */}
      {activeTab === 'daily' && (
        <>
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-[#D4E6FC] bg-white p-4 flex items-center gap-3.5">
              <div className="h-11 w-11 rounded-full bg-[#EAF3FF] text-[#083463] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-2xl font-bold text-[#083463] tabular-nums">
                  {dailySummary.dailyPct}%
                </p>
                <p className="text-xs font-medium text-slate-500 truncate">
                  Daily Attendance Rate
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white p-4 flex items-center gap-3.5">
              <div className="h-11 w-11 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-2xl font-bold text-slate-900 tabular-nums">
                  {dailySummary.total}
                </p>
                <p className="text-xs font-medium text-slate-500 truncate">
                  Registered Teachers
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-[#CEEED8] bg-white p-4 flex items-center gap-3.5">
              <div className="h-11 w-11 rounded-full bg-[#ECFBF0] text-[#16A34A] flex items-center justify-center shrink-0">
                <UserCheck className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-2xl font-bold text-[#16A34A] tabular-nums">
                  {dailySummary.present + dailySummary.late}
                </p>
                <p className="text-xs font-medium text-slate-500 truncate">
                  Present ({dailySummary.present}) · Late ({dailySummary.late})
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-[#FAD7D2] bg-white p-4 flex items-center gap-3.5">
              <div className="h-11 w-11 rounded-full bg-[#FFF1EF] text-[#DC2626] flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-2xl font-bold text-[#DC2626] tabular-nums">
                  {dailySummary.absent}
                </p>
                <p className="text-xs font-medium text-slate-500 truncate">
                  Absent · Half Day ({dailySummary.halfDay})
                </p>
              </div>
            </div>
          </div>

          {/* Filters & Table */}
          <div className="rounded-xl border border-slate-200/80 bg-white p-5">
            <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-3 mb-4 print:hidden">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 flex-1">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Date (Asia/Karachi)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value || todayIso)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                    />
                    {selectedDate !== todayIso && (
                      <button
                        type="button"
                        onClick={() => setSelectedDate(todayIso)}
                        className="px-2.5 py-2 text-[11px] font-semibold text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-lg whitespace-nowrap"
                      >
                        Today
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Filter by Teacher
                  </label>
                  <select
                    aria-label="Filter by teacher"
                    value={teacherFilter}
                    onChange={(e) => setTeacherFilter(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  >
                    <option value="All">All Teachers ({teachers.length})</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.employeeId} — {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Attendance Status
                  </label>
                  <select
                    aria-label="Filter by attendance status"
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(
                        e.target.value as 'All' | TeacherAttendanceStatus | 'Unmarked'
                      )
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  >
                    <option value="All">All Statuses</option>
                    <option value="Present">Present</option>
                    <option value="Late">Late</option>
                    <option value="Half Day">Half Day</option>
                    <option value="Absent">Absent</option>
                    <option value="Unmarked">Unmarked</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Quick Search
                  </label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Name, ID or designation..."
                      className="w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-8 pr-3 py-2 text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {(teacherFilter !== 'All' || statusFilter !== 'All' || searchQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      setTeacherFilter('All');
                      setStatusFilter('All');
                      setSearchQuery('');
                    }}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset
                  </button>
                )}
                {canEdit && teachers.length > 0 && dailySummary.unmarked > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllPresent}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-lg whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Mark Unmarked Present
                  </button>
                )}
              </div>
            </div>

            <div className="mb-3 flex items-center justify-between text-xs text-slate-500">
              <span>
                Showing register for{' '}
                <strong className="text-slate-800">{formatDisplayDatePK(selectedDate)}</strong> (
                {selectedDate})
              </span>
              <span className="tabular-nums">{dailyRows.length} teacher(s)</span>
            </div>

            {teachers.length === 0 ? (
              <div className="py-12 text-center">
                <Users className="w-9 h-9 text-slate-300 mx-auto" />
                <p className="mt-2 text-sm font-medium text-slate-700">
                  No registered teachers yet
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Add teachers in the Teachers directory first to manage daily faculty attendance.
                </p>
              </div>
            ) : dailyRows.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                No teachers match your current date, teacher, or status filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <th className="py-2.5 pr-4">Teacher ID</th>
                      <th className="py-2.5 px-4">Teacher Name</th>
                      <th className="py-2.5 px-4">School Name</th>
                      <th className="py-2.5 px-4">Designation</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4">Check-In</th>
                      <th className="py-2.5 px-4">Check-Out</th>
                      {canEdit && (
                        <th className="py-2.5 pl-4 text-right print:hidden">
                          {hideQuickStatusButtons ? 'Actions' : 'Mark / Edit'}
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {dailyRows.map(({ teacher, designation, record, status }) => (
                      <tr key={teacher.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 pr-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {teacher.employeeId}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            {teacher.photoUrl ? (
                              <img
                                src={teacher.photoUrl}
                                alt={teacher.name}
                                className="h-8 w-8 rounded-full object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <span className="h-8 w-8 rounded-full bg-[#EAF3FF] text-[#083463] text-xs font-bold flex items-center justify-center shrink-0">
                                {teacher.name
                                  .split(' ')
                                  .map((p) => p[0])
                                  .join('')
                                  .slice(0, 2)
                                  .toUpperCase()}
                              </span>
                            )}
                            <div>
                              <p className="font-medium text-slate-900">{teacher.name}</p>
                              {record?.remarks && (
                                <p className="text-[11px] text-slate-400">{record.remarks}</p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-[#083463] whitespace-nowrap">
                          {teacher.schoolName || schoolName}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {designation}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-xs font-semibold ${getStatusBadgeClasses(
                              status
                            )}`}
                          >
                            {status}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {canEdit ? (
                            <input
                              type="time"
                              aria-label={`Check-in time for ${teacher.name}`}
                              disabled={status === 'Absent'}
                              value={record?.checkIn || ''}
                              onChange={(e) =>
                                onUpsertTeacherAttendance({
                                  teacherId: teacher.id,
                                  date: selectedDate,
                                  status: record?.status ?? 'Present',
                                  checkIn: e.target.value,
                                  checkOut: record?.checkOut ?? '',
                                })
                              }
                              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-mono text-slate-700 tabular-nums disabled:bg-slate-100 disabled:text-slate-400"
                            />
                          ) : (
                            <span className="font-mono text-xs text-slate-600 tabular-nums">
                              {record?.checkIn || '—'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {canEdit ? (
                            <input
                              type="time"
                              aria-label={`Check-out time for ${teacher.name}`}
                              disabled={status === 'Absent'}
                              value={record?.checkOut || ''}
                              onChange={(e) =>
                                onUpsertTeacherAttendance({
                                  teacherId: teacher.id,
                                  date: selectedDate,
                                  status: record?.status ?? 'Present',
                                  checkIn: record?.checkIn || '08:00',
                                  checkOut: e.target.value,
                                })
                              }
                              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-mono text-slate-700 tabular-nums disabled:bg-slate-100 disabled:text-slate-400"
                            />
                          ) : (
                            <span className="font-mono text-xs text-slate-600 tabular-nums">
                              {record?.checkOut || '—'}
                            </span>
                          )}
                        </td>
                        {canEdit && (
                          <td className="py-3 pl-4 text-right whitespace-nowrap print:hidden">
                            <div className="inline-flex items-center gap-1">
                              {!hideQuickStatusButtons &&
                                STATUS_OPTIONS.map((opt) => (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() => {
                                      onUpsertTeacherAttendance({
                                        teacherId: teacher.id,
                                        date: selectedDate,
                                        status: opt,
                                        checkIn:
                                          opt === 'Absent'
                                            ? ''
                                            : record?.checkIn || (opt === 'Late' ? '08:30' : '08:00'),
                                        checkOut:
                                          opt === 'Absent'
                                            ? ''
                                            : record?.checkOut || (opt === 'Half Day' ? '12:00' : '14:00'),
                                      });
                                      onNotify('success', `${teacher.name} marked ${opt} (${selectedDate}).`);
                                    }}
                                    className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                                      status === opt
                                        ? 'bg-[#083463] text-white'
                                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                ))}
                              <button
                                type="button"
                                onClick={() => openEditModal(teacher.id, selectedDate)}
                                title="Edit check-in/out & remarks"
                                className="p-1.5 rounded-md text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] ml-1"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              {record && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteTeacherAttendance(record.id);
                                    onNotify('info', `Attendance cleared for ${teacher.name}.`);
                                  }}
                                  title="Clear entry"
                                  className="p-1.5 rounded-md text-slate-400 hover:text-[#DC2626] hover:bg-red-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* TAB 2: MONTHLY TEACHER ATTENDANCE REPORT */}
      {activeTab === 'monthly' && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-[#D4E6FC] bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Total Working Days</p>
              <p className="mt-1 text-2xl font-bold text-[#083463] tabular-nums">
                {monthlyAggregate.workingDays}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {MONTH_NAMES[reportMonth - 1]} {reportYear} (Mon–Sat)
              </p>
            </div>
            <div className="rounded-xl border border-[#CEEED8] bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Total Present Days</p>
              <p className="mt-1 text-2xl font-bold text-[#16A34A] tabular-nums">
                {monthlyAggregate.totalPresent}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Plus {monthlyAggregate.totalHalf} half day(s)
              </p>
            </div>
            <div className="rounded-xl border border-[#FAD7D2] bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Total Absent Days</p>
              <p className="mt-1 text-2xl font-bold text-[#DC2626] tabular-nums">
                {monthlyAggregate.totalAbsent}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">Across filtered teachers</p>
            </div>
            <div className="rounded-xl border border-[#D4E6FC] bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Monthly Staff Rate</p>
              <p className="mt-1 text-2xl font-bold text-[#1D599F] tabular-nums">
                {monthlyAggregate.avgPct}%
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">Overall attendance average</p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-white p-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4 print:hidden">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Month
                  </label>
                  <select
                    aria-label="Report month"
                    value={reportMonth}
                    onChange={(e) => setReportMonth(Number(e.target.value))}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
                  >
                    {MONTH_NAMES.map((name, idx) => (
                      <option key={name} value={idx + 1}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Year
                  </label>
                  <select
                    aria-label="Report year"
                    value={reportYear}
                    onChange={(e) => setReportYear(Number(e.target.value))}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
                  >
                    {[currentMY.year - 2, currentMY.year - 1, currentMY.year, currentMY.year + 1].map(
                      (yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Teacher Filter
                  </label>
                  <select
                    aria-label="Report teacher filter"
                    value={reportTeacherFilter}
                    onChange={(e) => setReportTeacherFilter(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
                  >
                    <option value="All">All Registered Teachers</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.employeeId} — {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="text-xs text-slate-500">
                Showing monthly summary for{' '}
                <strong className="text-slate-900">
                  {MONTH_NAMES[reportMonth - 1]} {reportYear}
                </strong>
              </div>
            </div>

            {monthlyReportRows.length === 0 ? (
              <div className="py-12 text-center">
                <Calendar className="w-9 h-9 text-slate-300 mx-auto" />
                <p className="mt-2 text-sm font-medium text-slate-700">No teachers to report</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <th className="py-2.5 pr-4">Teacher ID</th>
                      <th className="py-2.5 px-4">Teacher Name</th>
                      <th className="py-2.5 px-4">School Name</th>
                      <th className="py-2.5 px-4">Designation</th>
                      <th className="py-2.5 px-4 text-right">Working Days</th>
                      <th className="py-2.5 px-4 text-right">Present</th>
                      <th className="py-2.5 px-4 text-right">Late</th>
                      <th className="py-2.5 px-4 text-right">Half Day</th>
                      <th className="py-2.5 px-4 text-right">Absent</th>
                      <th className="py-2.5 pl-4 text-right">Attendance %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {monthlyReportRows.map((row) => {
                      const isExpanded = expandedTeacherId === row.teacher.id;
                      return (
                        <tr
                          key={row.teacher.id}
                          onClick={() =>
                            setExpandedTeacherId((prev) =>
                              prev === row.teacher.id ? null : row.teacher.id
                            )
                          }
                          className="cursor-pointer hover:bg-slate-50/80 transition-colors"
                        >
                          <td className="py-3 pr-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                            {row.teacher.employeeId}
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                            <div>{row.teacher.name}</div>
                            {isExpanded && row.monthRecords.length > 0 && (
                              <div className="mt-2 space-y-1 border-t border-slate-100 pt-2">
                                {row.monthRecords.map((rec) => (
                                  <div
                                    key={rec.id}
                                    className="flex items-center justify-between gap-3 text-[11px] text-slate-600"
                                  >
                                    <span className="tabular-nums">{rec.date}</span>
                                    <span className="font-semibold">{rec.status}</span>
                                    <span className="font-mono tabular-nums">
                                      {rec.checkIn || '—'} → {rec.checkOut || '—'}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs font-medium text-[#083463] whitespace-nowrap">
                            {row.teacher.schoolName || schoolName}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                            {row.designation}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                            {row.workingDays}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-[#16A34A] tabular-nums">
                            {row.presentDays}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-[#D97706] tabular-nums">
                            {row.lateDays}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-[#1D599F] tabular-nums">
                            {row.halfDays}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-[#DC2626] tabular-nums">
                            {row.absentDays}
                          </td>
                          <td className="py-3 pl-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <div className="hidden sm:block w-16 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className="h-full bg-[#1D599F] rounded-full"
                                  style={{ width: `${Math.min(100, row.attendancePct)}%` }}
                                />
                              </div>
                              <span className="font-mono text-xs font-bold text-[#083463] tabular-nums">
                                {row.attendancePct}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Mark / Edit Teacher Attendance Modal (with Duplicate Prevention) */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="teacher-att-modal-title"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 shadow-xl p-6 my-4">
            <div className="flex items-center justify-between mb-4">
              <h3 id="teacher-att-modal-title" className="text-base font-semibold text-slate-900">
                {modalMode === 'edit' ? 'Edit Teacher Attendance' : 'Mark Teacher Attendance'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveModal} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Teacher *</label>
                <select
                  value={formTeacherId}
                  disabled={modalMode === 'edit'}
                  onChange={(e) => setFormTeacherId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                >
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.employeeId} — {t.name} ({t.designation || t.subject})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    disabled={modalMode === 'edit'}
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status *</label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as TeacherAttendanceStatus)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {modalMode === 'create' && duplicateExisting && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <p>
                      Duplicate Prevented: Attendance is already recorded as{' '}
                      <strong>{duplicateExisting.status}</strong> on {formDate}.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEditModal(formTeacherId, formDate)}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-md"
                  >
                    Edit Existing Record
                  </button>
                </div>
              )}

              {formStatus !== 'Absent' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Check-In Time
                    </label>
                    <input
                      type="time"
                      value={formCheckIn}
                      onChange={(e) => setFormCheckIn(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Check-Out Time
                    </label>
                    <input
                      type="time"
                      value={formCheckOut}
                      onChange={(e) => setFormCheckOut(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Remarks (optional)
                </label>
                <input
                  type="text"
                  value={formRemarks}
                  onChange={(e) => setFormRemarks(e.target.value)}
                  placeholder="e.g. Official meeting / medical leave"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={modalMode === 'create' && Boolean(duplicateExisting)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg"
                >
                  {modalMode === 'edit' ? 'Update Attendance' : 'Save Attendance'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
