'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  BarChart3,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  History,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  AttendanceDayPoint,
  AttendanceSessionRecord,
  ClassAttendanceEntry,
  ExamMarkRecord,
  ExamSchedule,
  SchoolClassRecord,
  StudentAttendanceEntry,
  StudentAttendanceStatus,
  StudentRecord,
  SubjectMarks,
  TimetableSlot,
  UserRole,
} from '../types/school';
import {
  formatDisplayDatePK,
  getKarachiDateString,
  getKarachiMonthYear,
  MONTH_NAMES,
} from '../utils/dateKarachi';
import { ConfirmDialog } from './ConfirmDialog';
import { AttendanceOverviewChart, MonthlyAttendanceBarChart } from './DashboardCharts';
import { calculateGrade, exportToExcelCSV, formatOrdinal } from './Printables';

interface AttendanceViewProps {
  students: StudentRecord[];
  classes: SchoolClassRecord[];
  attendanceSessions: AttendanceSessionRecord[];
  attendanceRecords: StudentAttendanceEntry[];
  classAttendance: ClassAttendanceEntry[];
  attendanceHistory30d: AttendanceDayPoint[];
  attendanceRate: number;
  monthlyAttendanceBars: Array<{
    month: string;
    monthKey: string;
    present: number;
    absent: number;
    total: number;
    percentage: number;
  }>;
  schoolName?: string;
  userRole: UserRole;
  userName: string;
  linkedStudentId?: string;
  onAddSchoolClass: (payload: { className: string; classTeacher: string }) => void;
  onSaveAttendanceSession: (payload: {
    classId: string;
    className: string;
    classTeacher: string;
    attendanceDate: string;
    markedBy: string;
    entries: Array<{
      studentId: string;
      studentName: string;
      rollNumber: string;
      status: StudentAttendanceStatus;
    }>;
  }) => void;
  onUpdateAttendanceRecord: (recordId: string, status: StudentAttendanceStatus) => void;
  onAddClassAttendance: (entry: Omit<ClassAttendanceEntry, 'id'>) => void;
  onUpdateClassAttendance: (id: string, presentToday: number) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function AttendanceView({
  students,
  classes,
  attendanceSessions,
  attendanceRecords,
  classAttendance,
  attendanceHistory30d,
  attendanceRate,
  monthlyAttendanceBars,
  schoolName = 'Fsd Public School',
  userRole,
  userName,
  linkedStudentId,
  onAddSchoolClass,
  onSaveAttendanceSession,
  onUpdateAttendanceRecord,
  onAddClassAttendance,
  onUpdateClassAttendance,
  onNotify,
}: AttendanceViewProps) {
  const todayIso = getKarachiDateString();
  const currentMY = getKarachiMonthYear();
  const canEdit = userRole === 'admin' || userRole === 'teacher';
  const isStudentOrParent = userRole === 'student' || userRole === 'parent';

  const studentSchoolMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of students) {
      const resolved = s.schoolName || schoolName;
      if (s.id) map.set(s.id, resolved);
      if (s.rollNo) map.set(s.rollNo, resolved);
    }
    return map;
  }, [students, schoolName]);

  const [activeTab, setActiveTab] = useState<'daily' | 'monthly' | 'history'>(
    isStudentOrParent ? 'history' : 'daily'
  );

  // Build available class list from registered classes + distinct student grades
  const availableClasses = useMemo(() => {
    const map = new Map<string, SchoolClassRecord>();
    for (const c of classes) {
      map.set(c.className, c);
    }
    for (const stu of students) {
      if (!map.has(stu.grade)) {
        map.set(stu.grade, {
          id: `cls-${stu.grade.toLowerCase().replace(/\s+/g, '-')}`,
          className: stu.grade,
          classTeacher: 'Class Teacher',
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      const na = Number(a.className.replace(/\D/g, '')) || 0;
      const nb = Number(b.className.replace(/\D/g, '')) || 0;
      return na - nb || a.className.localeCompare(b.className);
    });
  }, [classes, students]);

  // Daily attendance selection state (Pakistan Asia/Karachi timezone)
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [selectedClassKey, setSelectedClassKey] = useState<string>('');
  const [classTeacherInput, setClassTeacherInput] = useState('');
  const [studentDraftMap, setStudentDraftMap] = useState<Record<string, StudentAttendanceStatus>>({});

  // Quick class register modal/form state
  const [showAddClass, setShowAddClass] = useState(false);
  const [selectedGraphClassId, setSelectedGraphClassId] = useState<string | null>(null);
  const [gradeSection, setGradeSection] = useState('Grade 10');
  const [classTeacher, setClassTeacher] = useState('');
  const [totalStudents, setTotalStudents] = useState(35);
  const [presentToday, setPresentToday] = useState(33);

  // Monthly attendance tab filters
  const [monthlyMonth, setMonthlyMonth] = useState<number>(currentMY.month);
  const [monthlyYear, setMonthlyYear] = useState<number>(currentMY.year);
  const [monthlyClassFilter, setMonthlyClassFilter] = useState<string>('All');

  // Attendance history tab filters
  const [histDate, setHistDate] = useState<string>('');
  const [histMonth, setHistMonth] = useState<string>(String(currentMY.month));
  const [histYear, setHistYear] = useState<string>(String(currentMY.year));
  const [histClass, setHistClass] = useState<string>('All');
  const [histStatus, setHistStatus] = useState<'All' | StudentAttendanceStatus>('All');
  const [histSearch, setHistSearch] = useState<string>('');

  const activeClassObj = useMemo(() => {
    if (selectedClassKey) {
      const found = availableClasses.find((c) => c.id === selectedClassKey);
      if (found) return found;
    }
    return availableClasses[0] ?? null;
  }, [availableClasses, selectedClassKey]);

  // Students belonging to the active class
  const activeClassStudents = useMemo(() => {
    if (!activeClassObj) return [];
    return students
      .filter(
        (s) =>
          s.grade === activeClassObj.className ||
          `${s.grade} - ${s.section}` === activeClassObj.className
      )
      .sort((a, b) => a.rollNo.localeCompare(b.rollNo));
  }, [students, activeClassObj]);

  // Existing session for (activeClassObj, selectedDate) — prevents duplicates
  const existingDailySession = useMemo(() => {
    if (!activeClassObj) return undefined;
    return attendanceSessions.find(
      (s) => s.classId === activeClassObj.id && s.attendanceDate === selectedDate
    );
  }, [attendanceSessions, activeClassObj, selectedDate]);

  // Sync draft statuses whenever class or date changes
  useEffect(() => {
    if (!activeClassObj) return;
    setClassTeacherInput(existingDailySession?.classTeacher || activeClassObj.classTeacher || '');
    const nextDraft: Record<string, StudentAttendanceStatus> = {};
    for (const stu of activeClassStudents) {
      const saved = attendanceRecords.find(
        (r) =>
          r.classId === activeClassObj.id &&
          r.attendanceDate === selectedDate &&
          r.studentId === stu.id
      );
      nextDraft[stu.id] = saved?.status ?? 'Present';
    }
    setStudentDraftMap(nextDraft);
  }, [activeClassObj, selectedDate, activeClassStudents, attendanceRecords, existingDailySession]);

  const draftCounts = useMemo(() => {
    let present = 0;
    let absent = 0;
    let leave = 0;
    for (const stu of activeClassStudents) {
      const st = studentDraftMap[stu.id] ?? 'Present';
      if (st === 'Present') present++;
      else if (st === 'Leave') leave++;
      else absent++;
    }
    const total = activeClassStudents.length;
    const pct = total > 0 ? Math.round((present / total) * 100) : 0;
    return { total, present, absent, leave, pct };
  }, [activeClassStudents, studentDraftMap]);

  const handleSaveStudentRegister = () => {
    if (!activeClassObj) {
      onNotify('error', 'Please select or add a class first.');
      return;
    }
    if (activeClassStudents.length === 0) {
      onNotify('error', `No students enrolled in ${activeClassObj.className} yet.`);
      return;
    }
    onSaveAttendanceSession({
      classId: activeClassObj.id,
      className: activeClassObj.className,
      classTeacher: classTeacherInput.trim() || activeClassObj.classTeacher || 'Class Teacher',
      attendanceDate: selectedDate,
      markedBy: userName || 'Admin',
      entries: activeClassStudents.map((stu) => ({
        studentId: stu.id,
        studentName: stu.name,
        rollNumber: stu.rollNo,
        status: studentDraftMap[stu.id] ?? 'Present',
      })),
    });
    onNotify(
      'success',
      existingDailySession
        ? `Updated ${activeClassObj.className} attendance for ${selectedDate} (duplicate prevented).`
        : `Saved ${activeClassObj.className} attendance for ${selectedDate} (${draftCounts.present}/${draftCounts.total} present).`
    );
  };

  // Graph selection for Overview / Class-specific trend
  const selectedGraphClass = useMemo(
    () => classAttendance.find((c) => c.id === selectedGraphClassId) ?? null,
    [classAttendance, selectedGraphClassId]
  );

  const selectedGraphPct = selectedGraphClass
    ? selectedGraphClass.totalStudents > 0
      ? Math.round((selectedGraphClass.presentToday / selectedGraphClass.totalStudents) * 100)
      : 0
    : attendanceRate;

  const chartData = useMemo(() => {
    if (!selectedGraphClass) return attendanceHistory30d;
    const classSessions = attendanceSessions
      .filter((s) => s.classId === selectedGraphClass.id || s.className === selectedGraphClass.gradeSection)
      .sort((a, b) => a.attendanceDate.localeCompare(b.attendanceDate));

    if (classSessions.length > 0) {
      return classSessions.slice(-30).map((s) => ({
        day: s.attendanceDate.slice(5),
        dateLabel: formatDisplayDatePK(s.attendanceDate),
        isoDate: s.attendanceDate,
        percentage: s.totalStudents > 0 ? Math.round((s.presentCount / s.totalStudents) * 100) : 0,
        presentCount: s.presentCount,
        absentCount: s.absentCount + s.leaveCount,
        totalCount: s.totalStudents,
      }));
    }

    const baseRate = attendanceRate > 0 ? attendanceRate : selectedGraphPct;
    return attendanceHistory30d.map((pt, idx) => {
      const isLast = idx === attendanceHistory30d.length - 1;
      if (isLast) {
        return {
          ...pt,
          percentage: selectedGraphPct,
          presentCount: selectedGraphClass.presentToday,
          totalCount: selectedGraphClass.totalStudents,
        };
      }
      const scaledPct = Math.max(
        0,
        Math.min(100, Math.round((pt.percentage / Math.max(1, baseRate)) * selectedGraphPct))
      );
      return {
        ...pt,
        percentage: scaledPct,
        presentCount: Math.round((scaledPct / 100) * selectedGraphClass.totalStudents),
        totalCount: selectedGraphClass.totalStudents,
      };
    });
  }, [attendanceHistory30d, attendanceRate, attendanceSessions, selectedGraphClass, selectedGraphPct]);

  // Monthly student attendance aggregation (Jan - Dec)
  const monthlyKeyPrefix = `${monthlyYear}-${String(monthlyMonth).padStart(2, '0')}`;
  const monthlyStudentRows = useMemo(() => {
    const scopedStudents = students.filter((s) => {
      if (isStudentOrParent && linkedStudentId && s.id !== linkedStudentId) return false;
      if (monthlyClassFilter !== 'All' && s.grade !== monthlyClassFilter) return false;
      return true;
    });

    const monthRecords = attendanceRecords.filter((r) =>
      r.attendanceDate.startsWith(monthlyKeyPrefix)
    );

    return scopedStudents.map((stu) => {
      const recs = monthRecords.filter((r) => r.studentId === stu.id);
      const present = recs.filter((r) => r.status === 'Present').length;
      const absent = recs.filter((r) => r.status === 'Absent').length;
      const leave = recs.filter((r) => r.status === 'Leave').length;
      const totalDays = recs.length;
      const pct = totalDays > 0 ? Math.round((present / totalDays) * 100) : 0;
      return {
        student: stu,
        totalDays,
        present,
        absent,
        leave,
        pct,
      };
    });
  }, [students, attendanceRecords, monthlyKeyPrefix, monthlyClassFilter, isStudentOrParent, linkedStudentId]);

  const monthlySummaryTotals = useMemo(() => {
    const present = monthlyStudentRows.reduce((s, r) => s + r.present, 0);
    const absent = monthlyStudentRows.reduce((s, r) => s + r.absent, 0);
    const leave = monthlyStudentRows.reduce((s, r) => s + r.leave, 0);
    const total = present + absent + leave;
    const pct = total > 0 ? Math.round((present / total) * 100) : 0;
    return { present, absent, leave, total, pct };
  }, [monthlyStudentRows]);

  // History filtering
  const historyRows = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    return attendanceRecords
      .filter((rec) => {
        if (isStudentOrParent && linkedStudentId && rec.studentId !== linkedStudentId) {
          return false;
        }
        if (histDate && rec.attendanceDate !== histDate) return false;
        if (!histDate) {
          if (histYear !== 'All' && !rec.attendanceDate.startsWith(`${histYear}-`)) return false;
          if (histMonth !== 'All') {
            const mm = String(Number(histMonth)).padStart(2, '0');
            if (rec.attendanceDate.slice(5, 7) !== mm) return false;
          }
        }
        if (histClass !== 'All' && rec.className !== histClass) return false;
        if (histStatus !== 'All' && rec.status !== histStatus) return false;
        if (
          q &&
          !rec.studentName.toLowerCase().includes(q) &&
          !rec.rollNumber.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.attendanceDate.localeCompare(a.attendanceDate));
  }, [
    attendanceRecords,
    histDate,
    histMonth,
    histYear,
    histClass,
    histStatus,
    histSearch,
    isStudentOrParent,
    linkedStudentId,
  ]);

  const handleCreateRegister = (e: React.FormEvent) => {
    e.preventDefault();
    if (!gradeSection.trim()) {
      onNotify('error', 'Please enter the class & section name.');
      return;
    }
    const cleanName = gradeSection.trim();
    const teacherName = classTeacher.trim() || 'Class Teacher';
    onAddSchoolClass({ className: cleanName, classTeacher: teacherName });
    const total = Math.max(1, totalStudents);
    const present = Math.max(0, Math.min(total, presentToday));
    onAddClassAttendance({
      gradeSection: cleanName,
      classTeacher: teacherName,
      totalStudents: total,
      presentToday: present,
      absentToday: total - present,
      status: 'Marked',
    });
    setClassTeacher('');
    setShowAddClass(false);
    onNotify('success', `Class register saved for ${cleanName}.`);
  };

  const handleExportMonthlyCsv = () => {
    exportToExcelCSV(
      `student-monthly-attendance-${monthlyKeyPrefix}.csv`,
      ['Roll No', 'Student Name', 'School Name', 'Class', 'Month', 'Marked Days', 'Present', 'Absent', 'Leave', 'Attendance %'],
      monthlyStudentRows.map((r) => [
        r.student.rollNo,
        r.student.name,
        r.student.schoolName || schoolName,
        `${r.student.grade} - ${r.student.section}`,
        `${MONTH_NAMES[monthlyMonth - 1]} ${monthlyYear}`,
        r.totalDays,
        r.present,
        r.absent,
        r.leave,
        `${r.pct}%`,
      ])
    );
    onNotify('success', `Exported monthly attendance report for ${MONTH_NAMES[monthlyMonth - 1]} ${monthlyYear}.`);
  };

  const handleExportHistoryCsv = () => {
    exportToExcelCSV(
      `student-attendance-history-${todayIso}.csv`,
      ['Date', 'Roll No', 'Student Name', 'School Name', 'Class', 'Status', 'Updated At'],
      historyRows.map((r) => [
        r.attendanceDate,
        r.rollNumber,
        r.studentName,
        studentSchoolMap.get(r.studentId) || studentSchoolMap.get(r.rollNumber) || schoolName,
        r.className,
        r.status,
        r.updatedAt,
      ])
    );
    onNotify('success', `Exported ${historyRows.length} attendance history records to Excel CSV.`);
  };

  return (
    <div className="space-y-5">
      {/* Top Trend Chart */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {selectedGraphClass
                ? `Student Attendance Trend — ${selectedGraphClass.gradeSection} (${selectedGraphClass.classTeacher})`
                : 'Student Attendance Trend (7 & 30 Days)'}
            </h2>
            <p className="text-xs text-slate-500">
              {selectedGraphClass ? (
                <>
                  Selected class attendance:{' '}
                  <span className="font-mono font-semibold text-[#1D599F] tabular-nums">
                    {selectedGraphPct}%
                  </span>{' '}
                  ({selectedGraphClass.presentToday}/{selectedGraphClass.totalStudents} present ·{' '}
                  {selectedGraphClass.absentToday} absent)
                </>
              ) : (
                <>
                  Campus attendance average (PKT):{' '}
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {attendanceRate}%
                  </span>
                  {classAttendance.length > 0 && ' · Click any class row below to view its graph'}
                </>
              )}
            </p>
          </div>
          {selectedGraphClass && (
            <button
              type="button"
              onClick={() => setSelectedGraphClassId(null)}
              className="self-start sm:self-auto px-3 py-1.5 text-xs font-semibold text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-lg transition-colors whitespace-nowrap"
            >
              Show Campus Average ({attendanceRate}%)
            </button>
          )}
        </div>
        {chartData.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            Mark daily student attendance below to generate dynamic 7-day and 30-day trend curves.
          </div>
        ) : (
          <AttendanceOverviewChart data={chartData} />
        )}
      </div>

      {/* Main Module Card with Tabs */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Student Attendance Management
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {schoolName} · Pakistan Timezone (Asia/Karachi) · Per-student marking, monthly reports &amp; searchable history
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {activeTab === 'monthly' && (
              <>
                <button
                  type="button"
                  onClick={handleExportMonthlyCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-lg whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Excel
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Export PDF
                </button>
              </>
            )}
            {activeTab === 'history' && (
              <>
                <button
                  type="button"
                  onClick={handleExportHistoryCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-lg whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Excel
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Export PDF
                </button>
              </>
            )}
            {canEdit && activeTab === 'daily' && (
              <button
                type="button"
                onClick={() => setShowAddClass((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {showAddClass ? 'Hide Class Form' : 'Add Class Register'}
              </button>
            )}
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-2 overflow-x-auto print:hidden">
          {!isStudentOrParent && (
            <button
              type="button"
              onClick={() => setActiveTab('daily')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
                activeTab === 'daily'
                  ? 'bg-[#083463] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Daily Attendance
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('monthly')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
              activeTab === 'monthly'
                ? 'bg-[#083463] text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Monthly Attendance (Jan–Dec)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
              activeTab === 'history'
                ? 'bg-[#083463] text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Attendance History
          </button>
        </div>

        {/* TAB 1: DAILY ATTENDANCE */}
        {activeTab === 'daily' && !isStudentOrParent && (
          <div className="mt-5 space-y-6">
            {canEdit && showAddClass && (
              <form
                onSubmit={handleCreateRegister}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end rounded-xl border border-slate-200 bg-slate-50 p-4"
              >
                <div>
                  <label
                    htmlFor="att-grade-section"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Class / Section *
                  </label>
                  <input
                    id="att-grade-section"
                    type="text"
                    required
                    value={gradeSection}
                    onChange={(e) => setGradeSection(e.target.value)}
                    placeholder="e.g. Grade 10"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="att-class-teacher"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Class Teacher
                  </label>
                  <input
                    id="att-class-teacher"
                    type="text"
                    value={classTeacher}
                    onChange={(e) => setClassTeacher(e.target.value)}
                    placeholder="Teacher name"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="att-total-students"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Total Strength *
                  </label>
                  <input
                    id="att-total-students"
                    type="number"
                    min={1}
                    value={totalStudents}
                    onChange={(e) => setTotalStudents(Number(e.target.value) || 1)}
                    placeholder="35"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="att-present-today"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Present Today *
                  </label>
                  <input
                    id="att-present-today"
                    type="number"
                    min={0}
                    max={totalStudents}
                    value={presentToday}
                    onChange={(e) => setPresentToday(Number(e.target.value) || 0)}
                    placeholder="33"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <button
                  type="submit"
                  className="h-[38px] px-4 py-2 text-xs font-semibold text-white bg-[#083463] rounded-lg hover:bg-[#0D4480] whitespace-nowrap"
                >
                  Save Register
                </button>
              </form>
            )}

            {/* Date Picker + Class Selector + Per-Student Roll Call */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Attendance Date (Asia/Karachi) *
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value || todayIso)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 tabular-nums"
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Select Class *
                  </label>
                  <select
                    aria-label="Select class for attendance"
                    value={activeClassObj?.id || ''}
                    onChange={(e) => setSelectedClassKey(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900"
                  >
                    {availableClasses.length === 0 && <option value="">No classes yet</option>}
                    {availableClasses.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.className}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Class Teacher
                  </label>
                  <input
                    type="text"
                    value={classTeacherInput}
                    onChange={(e) => setClassTeacherInput(e.target.value)}
                    placeholder="Class teacher name"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg bg-white border border-slate-200 px-3 py-2">
                  <div className="text-xs">
                    <span className="text-slate-500">Summary: </span>
                    <strong className="text-[#16A34A] tabular-nums">{draftCounts.present}P</strong>
                    {' · '}
                    <strong className="text-[#DC2626] tabular-nums">{draftCounts.absent}A</strong>
                    {' · '}
                    <strong className="text-[#D97706] tabular-nums">{draftCounts.leave}L</strong>
                  </div>
                  <span className="font-mono text-xs font-bold text-[#083463] tabular-nums">
                    {draftCounts.pct}%
                  </span>
                </div>
              </div>

              {existingDailySession && (
                <div className="flex items-center gap-2 rounded-lg border border-[#BFD9FA] bg-[#EAF3FF] px-3 py-2 text-xs text-[#083463]">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    Attendance already saved for <strong>{activeClassObj?.className}</strong> on{' '}
                    <strong>{selectedDate}</strong>. Editing existing records prevents duplicates.
                  </span>
                </div>
              )}

              {activeClassStudents.length === 0 ? (
                <div className="py-8 text-center bg-white rounded-xl border border-slate-200/80">
                  <Users className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="mt-2 text-sm font-medium text-slate-700">
                    No students enrolled in {activeClassObj?.className || 'selected class'} yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Enroll students in the Students Directory to mark per-student Present, Absent, or Leave records.
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-800">
                      {activeClassObj?.className} Roll Call · {activeClassStudents.length} Students ({selectedDate})
                    </p>
                    {canEdit && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const allPresent: Record<string, StudentAttendanceStatus> = {};
                            for (const s of activeClassStudents) allPresent[s.id] = 'Present';
                            setStudentDraftMap(allPresent);
                          }}
                          className="px-2.5 py-1.5 text-xs font-semibold text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-md"
                        >
                          Mark All Present
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveStudentRegister}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-md"
                        >
                          <Save className="w-3.5 h-3.5" />
                          {existingDailySession ? 'Update Attendance' : 'Save Attendance'}
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/50">
                          <th className="py-2.5 px-4">Roll No</th>
                          <th className="py-2.5 px-4">Student Name</th>
                          <th className="py-2.5 px-4">School Name</th>
                          <th className="py-2.5 px-4">Section</th>
                          <th className="py-2.5 px-4">Status</th>
                          {canEdit && <th className="py-2.5 px-4 text-right">Mark</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {activeClassStudents.map((stu) => {
                          const currentSt = studentDraftMap[stu.id] ?? 'Present';
                          return (
                            <tr key={stu.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                                {stu.rollNo}
                              </td>
                              <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                                {stu.name}
                              </td>
                              <td className="py-2.5 px-4 text-xs font-medium text-[#083463] whitespace-nowrap">
                                {stu.schoolName || schoolName}
                              </td>
                              <td className="py-2.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                                Section {stu.section}
                              </td>
                              <td className="py-2.5 px-4 whitespace-nowrap">
                                <span
                                  className={`inline-flex px-2 py-0.5 rounded text-xs font-semibold ${
                                    currentSt === 'Present'
                                      ? 'bg-emerald-50 text-[#16A34A]'
                                      : currentSt === 'Leave'
                                      ? 'bg-amber-50 text-[#D97706]'
                                      : 'bg-red-50 text-[#DC2626]'
                                  }`}
                                >
                                  {currentSt}
                                </span>
                              </td>
                              {canEdit && (
                                <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1">
                                    {(['Present', 'Absent', 'Leave'] as const).map((opt) => (
                                      <button
                                        key={opt}
                                        type="button"
                                        onClick={() =>
                                          setStudentDraftMap((prev) => ({
                                            ...prev,
                                            [stu.id]: opt,
                                          }))
                                        }
                                        className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                                          currentSt === opt
                                            ? opt === 'Present'
                                              ? 'bg-[#16A34A] text-white'
                                              : opt === 'Leave'
                                              ? 'bg-[#D97706] text-white'
                                              : 'bg-[#DC2626] text-white'
                                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                        }`}
                                      >
                                        {opt}
                                      </button>
                                    ))}
                                  </div>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Class Overview Table (clickable for graph) */}
            {classAttendance.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-slate-900 mb-3">
                  Class Attendance Summary (Click any class row to plot in graph)
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                        <th className="py-2.5 pr-4">Class</th>
                        <th className="py-2.5 px-4">Class Teacher</th>
                        <th className="py-2.5 px-4 text-right">Strength</th>
                        <th className="py-2.5 px-4 text-right">Present</th>
                        <th className="py-2.5 px-4 text-right">Absent</th>
                        <th className="py-2.5 px-4">Register</th>
                        {canEdit && <th className="py-2.5 pl-4 text-right">Adjust Present</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {classAttendance.map((row) => {
                        const pct =
                          row.totalStudents > 0
                            ? Math.round((row.presentToday / row.totalStudents) * 100)
                            : 0;
                        const isSelected = selectedGraphClassId === row.id;
                        return (
                          <tr
                            key={row.id}
                            onClick={() =>
                              setSelectedGraphClassId((prev) => (prev === row.id ? null : row.id))
                            }
                            className={`cursor-pointer transition-colors ${
                              isSelected ? 'bg-[#EAF3FF]/80' : 'hover:bg-slate-50/70'
                            }`}
                          >
                            <td className="py-3 pr-4 font-medium text-slate-900 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`h-2 w-2 rounded-full shrink-0 ${
                                    isSelected ? 'bg-[#1D599F]' : 'bg-transparent'
                                  }`}
                                  aria-hidden="true"
                                />
                                <span>{row.gradeSection}</span>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                              {row.classTeacher}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums">
                              {row.totalStudents}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-[#16A34A] tabular-nums">
                              {row.presentToday} ({pct}%)
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs text-[#DC2626] tabular-nums">
                              {row.absentToday}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 text-xs font-semibold ${
                                  row.status === 'Marked' ? 'text-[#16A34A]' : 'text-[#D97706]'
                                }`}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                {row.status}
                              </span>
                            </td>
                            {canEdit && (
                              <td
                                className="py-3 pl-4 text-right whitespace-nowrap"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedGraphClassId(row.id);
                                      onUpdateClassAttendance(row.id, row.presentToday - 1);
                                    }}
                                    aria-label={`Decrease present count for ${row.gradeSection}`}
                                    className="h-7 w-7 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 flex items-center justify-center"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedGraphClassId(row.id);
                                      onUpdateClassAttendance(row.id, row.presentToday + 1);
                                    }}
                                    aria-label={`Increase present count for ${row.gradeSection}`}
                                    className="h-7 w-7 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 flex items-center justify-center"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: MONTHLY ATTENDANCE (JAN-DEC) */}
        {activeTab === 'monthly' && (
          <div className="mt-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 print:hidden">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Month (Jan–Dec)
                  </label>
                  <select
                    aria-label="Select attendance month"
                    value={monthlyMonth}
                    onChange={(e) => setMonthlyMonth(Number(e.target.value))}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
                  >
                    {MONTH_NAMES.map((m, idx) => (
                      <option key={m} value={idx + 1}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Year</label>
                  <select
                    aria-label="Select attendance year"
                    value={monthlyYear}
                    onChange={(e) => setMonthlyYear(Number(e.target.value))}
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
                {!isStudentOrParent && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Class
                    </label>
                    <select
                      aria-label="Filter monthly attendance by class"
                      value={monthlyClassFilter}
                      onChange={(e) => setMonthlyClassFilter(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
                    >
                      <option value="All">All Classes</option>
                      {availableClasses.map((c) => (
                        <option key={c.id} value={c.className}>
                          {c.className}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <div className="text-xs text-slate-500">
                Organized for{' '}
                <strong className="text-slate-900">
                  {MONTH_NAMES[monthlyMonth - 1]} {monthlyYear}
                </strong>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-xl border border-[#D4E6FC] bg-[#F8FBFF] p-4">
                <p className="text-xs font-medium text-slate-500">Monthly Attendance %</p>
                <p className="mt-1 text-2xl font-bold text-[#083463] tabular-nums">
                  {monthlySummaryTotals.pct}%
                </p>
              </div>
              <div className="rounded-xl border border-[#CEEED8] bg-emerald-50/40 p-4">
                <p className="text-xs font-medium text-slate-500">Present Entries</p>
                <p className="mt-1 text-2xl font-bold text-[#16A34A] tabular-nums">
                  {monthlySummaryTotals.present}
                </p>
              </div>
              <div className="rounded-xl border border-[#FAD7D2] bg-red-50/40 p-4">
                <p className="text-xs font-medium text-slate-500">Absent Entries</p>
                <p className="mt-1 text-2xl font-bold text-[#DC2626] tabular-nums">
                  {monthlySummaryTotals.absent}
                </p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4">
                <p className="text-xs font-medium text-slate-500">Leave Entries</p>
                <p className="mt-1 text-2xl font-bold text-[#D97706] tabular-nums">
                  {monthlySummaryTotals.leave}
                </p>
              </div>
            </div>

            {/* Yearly Jan-Dec Monthly Attendance Bar Chart */}
            <div className="rounded-xl border border-slate-200/80 p-4">
              <p className="text-xs font-semibold text-slate-700 mb-2">
                Annual Monthly Attendance Overview (Jan–Dec)
              </p>
              <MonthlyAttendanceBarChart data={monthlyAttendanceBars} />
            </div>

            {monthlyStudentRows.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                No students found for this class filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <th className="py-2.5 pr-4">Roll No</th>
                      <th className="py-2.5 px-4">Student Name</th>
                      <th className="py-2.5 px-4">School Name</th>
                      <th className="py-2.5 px-4">Class</th>
                      <th className="py-2.5 px-4 text-right">Marked Days</th>
                      <th className="py-2.5 px-4 text-right">Present</th>
                      <th className="py-2.5 px-4 text-right">Absent</th>
                      <th className="py-2.5 px-4 text-right">Leave</th>
                      <th className="py-2.5 pl-4 text-right">Attendance %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {monthlyStudentRows.map((row) => (
                      <tr key={row.student.id} className="hover:bg-slate-50/70">
                        <td className="py-3 pr-4 font-mono text-xs text-slate-600 tabular-nums">
                          {row.student.rollNo}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                          {row.student.name}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-[#083463] whitespace-nowrap">
                          {row.student.schoolName || schoolName}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {row.student.grade} · {row.student.section}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                          {row.totalDays}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-[#16A34A] tabular-nums">
                          {row.present}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-[#DC2626] tabular-nums">
                          {row.absent}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-[#D97706] tabular-nums">
                          {row.leave}
                        </td>
                        <td className="py-3 pl-4 text-right font-mono text-xs font-bold text-[#083463] tabular-nums">
                          {row.pct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: ATTENDANCE HISTORY */}
        {activeTab === 'history' && (
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end print:hidden">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Exact Date
                </label>
                <input
                  type="date"
                  value={histDate}
                  onChange={(e) => setHistDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Month
                </label>
                <select
                  aria-label="Filter history by month"
                  value={histMonth}
                  disabled={Boolean(histDate)}
                  onChange={(e) => setHistMonth(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs disabled:bg-slate-100"
                >
                  <option value="All">All Months</option>
                  {MONTH_NAMES.map((m, idx) => (
                    <option key={m} value={String(idx + 1)}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Year
                </label>
                <select
                  aria-label="Filter history by year"
                  value={histYear}
                  disabled={Boolean(histDate)}
                  onChange={(e) => setHistYear(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs disabled:bg-slate-100"
                >
                  <option value="All">All Years</option>
                  {[currentMY.year - 2, currentMY.year - 1, currentMY.year, currentMY.year + 1].map(
                    (yr) => (
                      <option key={yr} value={String(yr)}>
                        {yr}
                      </option>
                    )
                  )}
                </select>
              </div>

              {!isStudentOrParent && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Class
                  </label>
                  <select
                    aria-label="Filter history by class"
                    value={histClass}
                    onChange={(e) => setHistClass(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                  >
                    <option value="All">All Classes</option>
                    {availableClasses.map((c) => (
                      <option key={c.id} value={c.className}>
                        {c.className}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Status
                </label>
                <select
                  aria-label="Filter history by status"
                  value={histStatus}
                  onChange={(e) => setHistStatus(e.target.value as 'All' | StudentAttendanceStatus)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                >
                  <option value="All">All (Present/Absent/Leave)</option>
                  <option value="Present">Present</option>
                  <option value="Absent">Absent</option>
                  <option value="Leave">Leave</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Search Student / Roll No
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={histSearch}
                    onChange={(e) => setHistSearch(e.target.value)}
                    placeholder="Name or FSD-1001"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-8 pr-2.5 py-2 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>
                Showing <strong className="text-slate-900 tabular-nums">{historyRows.length}</strong>{' '}
                attendance record(s)
              </span>
              {(histDate || histClass !== 'All' || histStatus !== 'All' || histSearch) && (
                <button
                  type="button"
                  onClick={() => {
                    setHistDate('');
                    setHistMonth(String(currentMY.month));
                    setHistYear(String(currentMY.year));
                    setHistClass('All');
                    setHistStatus('All');
                    setHistSearch('');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D599F] hover:underline"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset Filters
                </button>
              )}
            </div>

            {historyRows.length === 0 ? (
              <div className="py-12 text-center">
                <History className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="mt-2 text-sm font-medium text-slate-700">
                  No attendance history records match your filters
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Mark daily attendance in the Daily Attendance tab or adjust your date/month filters.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <th className="py-2.5 pr-4">Date</th>
                      <th className="py-2.5 px-4">Roll No</th>
                      <th className="py-2.5 px-4">Student Name</th>
                      <th className="py-2.5 px-4">School Name</th>
                      <th className="py-2.5 px-4">Class</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4">Updated</th>
                      {canEdit && <th className="py-2.5 pl-4 text-right print:hidden">Edit Status</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {historyRows.slice(0, 150).map((rec) => (
                      <tr key={rec.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pr-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                          {rec.attendanceDate}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {rec.rollNumber}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                          {rec.studentName}
                        </td>
                        <td className="py-2.5 px-4 text-xs font-medium text-[#083463] whitespace-nowrap">
                          {studentSchoolMap.get(rec.studentId) ||
                            studentSchoolMap.get(rec.rollNumber) ||
                            schoolName}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {rec.className}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-xs font-semibold ${
                              rec.status === 'Present'
                                ? 'bg-emerald-50 text-[#16A34A]'
                                : rec.status === 'Leave'
                                ? 'bg-amber-50 text-[#D97706]'
                                : 'bg-red-50 text-[#DC2626]'
                            }`}
                          >
                            {rec.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-[11px] text-slate-400 whitespace-nowrap">
                          {rec.updatedAt}
                        </td>
                        {canEdit && (
                          <td className="py-2.5 pl-4 text-right whitespace-nowrap print:hidden">
                            <div className="inline-flex items-center gap-1">
                              {(['Present', 'Absent', 'Leave'] as const).map((opt) => (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() => {
                                    onUpdateAttendanceRecord(rec.id, opt);
                                    onNotify(
                                      'success',
                                      `Updated ${rec.studentName} (${rec.attendanceDate}) to ${opt}.`
                                    );
                                  }}
                                  className={`px-2 py-1 text-[11px] font-semibold rounded transition-colors ${
                                    rec.status === opt
                                      ? 'bg-[#083463] text-white'
                                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                  }`}
                                >
                                  {opt}
                                </button>
                              ))}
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
        )}
      </div>
    </div>
  );
}

interface ExamsViewProps {
  exams: ExamSchedule[];
  students: StudentRecord[];
  examMarks: ExamMarkRecord[];
  userRole: UserRole;
  linkedStudentId?: string;
  onAddExam: (exam: Omit<ExamSchedule, 'id'>) => void;
  onDeleteExam: (id: string) => void;
  onSaveStudentMarks: (payload: {
    examId: string;
    studentId: string;
    studentName: string;
    rollNo: string;
    grade: string;
    subjects: SubjectMarks;
  }) => void;
  onOpenReportCard: (
    markRecord: ExamMarkRecord,
    exam: ExamSchedule,
    position: number,
    totalInClass: number,
    student?: StudentRecord
  ) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function ExamsView({
  exams,
  students,
  examMarks,
  userRole,
  linkedStudentId,
  onAddExam,
  onDeleteExam,
  onSaveStudentMarks,
  onOpenReportCard,
  onNotify,
}: ExamsViewProps) {
  const canManage = userRole === 'admin' || userRole === 'teacher';
  const [activeTab, setActiveTab] = useState<'schedules' | 'marks' | 'reports'>(
    canManage ? 'schedules' : 'reports'
  );
  const [showModal, setShowModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ExamSchedule | null>(null);

  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [grades, setGrades] = useState('Grades 1–10');
  const [venue, setVenue] = useState('Main Academic Block');
  const [totalSubjects, setTotalSubjects] = useState(6);

  // Marks entry state
  const [selectedExamId, setSelectedExamId] = useState(exams[0]?.id || '');
  const [selectedStudentId, setSelectedStudentId] = useState(students[0]?.id || '');
  const [subjectsForm, setSubjectsForm] = useState<SubjectMarks>({
    english: 82,
    urdu: 85,
    mathematics: 88,
    science: 80,
    islamiat: 90,
    computer: 86,
  });

  // Report Cards grade filter
  const [reportGradeFilter, setReportGradeFilter] = useState('All');

  const activeExamId = selectedExamId || exams[0]?.id || '';
  const activeStudent = students.find((s) => s.id === selectedStudentId) || students[0];

  const handleLoadStudentMarks = (examId: string, studentId: string) => {
    setSelectedExamId(examId);
    setSelectedStudentId(studentId);
    const existing = examMarks.find((m) => m.examId === examId && m.studentId === studentId);
    if (existing) {
      setSubjectsForm(existing.subjects);
    }
  };

  const handleSubmitExam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !date.trim()) {
      onNotify('error', 'Exam title and date are required.');
      return;
    }
    onAddExam({
      title: title.trim(),
      date: date.trim(),
      grades: grades.trim() || 'All Grades',
      totalSubjects,
      venue: venue.trim() || 'Examination Hall',
      status: 'Scheduled',
    });
    setTitle('');
    setDate('');
    setShowModal(false);
    onNotify('success', 'Examination scheduled successfully.');
  };

  const handleSaveMarks = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeExamId || !activeStudent) {
      onNotify('error', 'Please ensure an exam and student are selected.');
      return;
    }
    const clamped: SubjectMarks = {
      english: Math.max(0, Math.min(100, subjectsForm.english)),
      urdu: Math.max(0, Math.min(100, subjectsForm.urdu)),
      mathematics: Math.max(0, Math.min(100, subjectsForm.mathematics)),
      science: Math.max(0, Math.min(100, subjectsForm.science)),
      islamiat: Math.max(0, Math.min(100, subjectsForm.islamiat)),
      computer: Math.max(0, Math.min(100, subjectsForm.computer)),
    };
    onSaveStudentMarks({
      examId: activeExamId,
      studentId: activeStudent.id,
      studentName: activeStudent.name,
      rollNo: activeStudent.rollNo,
      grade: activeStudent.grade,
      subjects: clamped,
    });
    onNotify('success', `Marks saved for ${activeStudent.name}.`);
  };

  const liveTotal =
    subjectsForm.english +
    subjectsForm.urdu +
    subjectsForm.mathematics +
    subjectsForm.science +
    subjectsForm.islamiat +
    subjectsForm.computer;
  const livePct = Math.round((liveTotal / 600) * 1000) / 10;
  const liveGrade = calculateGrade(livePct);

  const rankedResults = useMemo(() => {
    const getTotal = (m: ExamMarkRecord) =>
      m.subjects.english +
      m.subjects.urdu +
      m.subjects.mathematics +
      m.subjects.science +
      m.subjects.islamiat +
      m.subjects.computer;

    const forExam = examMarks.filter((m) => !activeExamId || m.examId === activeExamId);
    const byGrade =
      reportGradeFilter === 'All'
        ? forExam
        : forExam.filter((m) => m.grade === reportGradeFilter);

    const roleFiltered =
      (userRole === 'student' || userRole === 'parent') && linkedStudentId
        ? byGrade.filter((m) => m.studentId === linkedStudentId)
        : byGrade;

    const sortedAllForRank = [...byGrade].sort((a, b) => getTotal(b) - getTotal(a));

    return roleFiltered
      .map((m) => {
        const total = getTotal(m);
        const pct = Math.round((total / 600) * 1000) / 10;
        const posIdx = sortedAllForRank.findIndex((r) => r.id === m.id);
        return {
          record: m,
          total,
          pct,
          gradeLetter: calculateGrade(pct),
          position: posIdx >= 0 ? posIdx + 1 : 1,
          totalInCohort: Math.max(1, sortedAllForRank.length),
        };
      })
      .sort((a, b) => a.position - b.position);
  }, [examMarks, activeExamId, reportGradeFilter, userRole, linkedStudentId]);

  const activeExamObj = exams.find((e) => e.id === activeExamId) ?? {
    id: activeExamId || 'exm-1',
    title: 'Term Examination',
    date: 'Feb 2025',
    grades: 'Grades 1–10',
    totalSubjects: 6,
    venue: 'Main Block',
    status: 'Scheduled' as const,
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200/80 bg-white p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Exams, Marks &amp; Report Cards</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Manage exam schedules, enter subject marks, and print official student report cards.
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#083463] rounded-lg hover:bg-[#0D4480] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Schedule Exam
            </button>
          )}
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('schedules')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
              activeTab === 'schedules'
                ? 'bg-[#083463] text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            Exam Schedules
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => setActiveTab('marks')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
                activeTab === 'marks'
                  ? 'bg-[#083463] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              Marks Entry
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
              activeTab === 'reports'
                ? 'bg-[#083463] text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            Results &amp; Report Cards
          </button>
        </div>

        {/* Tab 1: Exam Schedules */}
        {activeTab === 'schedules' && (
          <div className="mt-5">
            {exams.length === 0 ? (
              <div className="py-10 text-center">
                <Calendar className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium text-slate-700">No examinations scheduled</p>
                <p className="mt-1 text-xs text-slate-500">
                  Schedule your first assessment to publish dates and start entering marks.
                </p>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => setShowModal(true)}
                    className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Schedule First Exam
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <th className="py-2.5 pr-4">Examination</th>
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-4">Grades</th>
                      <th className="py-2.5 px-4 text-right">Subjects</th>
                      <th className="py-2.5 px-4">Venue</th>
                      <th className="py-2.5 px-4">Status</th>
                      {canManage && <th className="py-2.5 pl-4 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {exams.map((exam) => (
                      <tr key={exam.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 pr-4 font-semibold text-slate-900 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <Calendar className="w-4 h-4 text-[#1D599F]" aria-hidden="true" />
                            {exam.title}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-slate-600 tabular-nums whitespace-nowrap">
                          {exam.date}
                        </td>
                        <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">{exam.grades}</td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                          {exam.totalSubjects}
                        </td>
                        <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">{exam.venue}</td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              exam.status === 'Scheduled' ? 'text-[#16A34A]' : 'text-[#D97706]'
                            }`}
                          >
                            {exam.status}
                          </span>
                        </td>
                        {canManage && (
                          <td className="py-3.5 pl-4 text-right">
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(exam)}
                              aria-label={`Delete ${exam.title}`}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-[#DC2626] hover:bg-red-50 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Marks Entry (Teacher / Admin) */}
        {activeTab === 'marks' && canManage && (
          <div className="mt-5 space-y-5">
            {exams.length === 0 || students.length === 0 ? (
              <div className="py-10 text-center">
                <ClipboardList className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="mt-2 text-sm font-medium text-slate-700">
                  Add students and schedule an exam first
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Marks entry requires at least one scheduled examination and enrolled student.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSaveMarks} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Select Examination
                    </label>
                    <select
                      value={activeExamId}
                      onChange={(e) => handleLoadStudentMarks(e.target.value, activeStudent?.id || '')}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {exams.map((ex) => (
                        <option key={ex.id} value={ex.id}>
                          {ex.title} ({ex.date})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Select Student
                    </label>
                    <select
                      value={activeStudent?.id || ''}
                      onChange={(e) => handleLoadStudentMarks(activeExamId, e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {students.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.rollNo} — {st.name} ({st.grade})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {(
                    [
                      ['english', 'English'],
                      ['urdu', 'Urdu'],
                      ['mathematics', 'Mathematics'],
                      ['science', 'Science'],
                      ['islamiat', 'Islamiat'],
                      ['computer', 'Computer'],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key} className="rounded-xl border border-slate-200 p-3">
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        {label} ( / 100)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={subjectsForm[key]}
                        onChange={(e) =>
                          setSubjectsForm((prev) => ({
                            ...prev,
                            [key]: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-mono font-semibold tabular-nums"
                      />
                    </div>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl bg-[#EAF3FF] border border-[#BFD9FA] px-4 py-3">
                  <div className="flex flex-wrap items-center gap-5 text-sm">
                    <span>
                      Total: <strong className="font-mono tabular-nums">{liveTotal} / 600</strong>
                    </span>
                    <span>
                      Percentage: <strong className="font-mono tabular-nums">{livePct}%</strong>
                    </span>
                    <span>
                      Auto Grade: <strong className="text-[#083463]">{liveGrade}</strong>
                    </span>
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save Student Marks
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* Tab 3: Results & Report Cards */}
        {activeTab === 'reports' && (
          <div className="mt-5 space-y-4">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Select examination"
                  value={activeExamId}
                  onChange={(e) => setSelectedExamId(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
                >
                  {exams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.title}
                    </option>
                  ))}
                </select>
                {canManage && (
                  <select
                    aria-label="Filter by grade"
                    value={reportGradeFilter}
                    onChange={(e) => setReportGradeFilter(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
                  >
                    <option value="All">All Grades</option>
                    {Array.from({ length: 10 }, (_, i) => `Grade ${i + 1}`).map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {rankedResults.length === 0 ? (
              <div className="py-10 text-center">
                <Award className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="mt-2 text-sm font-medium text-slate-700">No exam results published yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  {canManage
                    ? 'Use the Marks Entry tab to enter scores and generate printable report cards.'
                    : 'Report cards will appear once your teacher publishes marks.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <th className="py-2.5 pr-4">Position</th>
                      <th className="py-2.5 px-4">Roll No</th>
                      <th className="py-2.5 px-4">Student</th>
                      <th className="py-2.5 px-4">Class</th>
                      <th className="py-2.5 px-4 text-right">Total / 600</th>
                      <th className="py-2.5 px-4 text-right">Percentage</th>
                      <th className="py-2.5 px-4 text-right">Grade</th>
                      <th className="py-2.5 pl-4 text-right">Report Card</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {rankedResults.map(({ record, total, pct, gradeLetter, position, totalInCohort }) => {
                      const stu = students.find((s) => s.id === record.studentId);
                      return (
                        <tr key={record.id} className="hover:bg-slate-50/70">
                          <td className="py-3 pr-4 font-semibold text-[#083463] tabular-nums">
                            {formatOrdinal(position)}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">
                            {record.rollNo}
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                            {record.studentName}
                          </td>
                          <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{record.grade}</td>
                          <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums">
                            {total} / 600
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums">
                            {pct}%
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-[#083463]">
                            {gradeLetter}
                          </td>
                          <td className="py-3 pl-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() =>
                                onOpenReportCard(record, activeExamObj, position, totalInCohort, stu)
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              Download Report Card
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add Exam Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-exam-title"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 shadow-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 id="add-exam-title" className="text-base font-semibold text-slate-900">
                Schedule Examination
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Close modal"
                className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitExam} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Exam Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Second Term Assessment"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date *</label>
                  <input
                    type="text"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    placeholder="e.g. 25 Mar, 2025"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Subjects</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={totalSubjects}
                    onChange={(e) => setTotalSubjects(Number(e.target.value) || 6)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Grades Covered</label>
                <input
                  type="text"
                  value={grades}
                  onChange={(e) => setGrades(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Venue</label>
                <input
                  type="text"
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg"
                >
                  Save Schedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Examination Schedule"
        description={`Are you sure you want to delete "${deleteTarget?.title}"?`}
        confirmLabel="Delete Exam"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onDeleteExam(deleteTarget.id);
            onNotify('success', `"${deleteTarget.title}" removed.`);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}

interface TimetableViewProps {
  slots: TimetableSlot[];
  userRole: UserRole;
  onAddSlot: (slot: Omit<TimetableSlot, 'id'>) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const DAYS: Array<TimetableSlot['day']> = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function TimetableView({ slots, userRole, onAddSlot, onNotify }: TimetableViewProps) {
  const [selectedDay, setSelectedDay] = useState<'All' | TimetableSlot['day']>('All');
  const [subject, setSubject] = useState('');
  const [teacher, setTeacher] = useState('');
  const [gradeSection, setGradeSection] = useState('Grade 10 - A');
  const [time, setTime] = useState('10:15 – 11:00');
  const [room, setRoom] = useState('Room 201');
  const [day, setDay] = useState<TimetableSlot['day']>('Mon');
  const [showForm, setShowForm] = useState(false);

  const canEdit = userRole === 'admin' || userRole === 'teacher';

  const visibleSlots =
    selectedDay === 'All' ? slots : slots.filter((s) => s.day === selectedDay);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !teacher.trim()) {
      onNotify('error', 'Please provide both subject and teacher name.');
      return;
    }
    onAddSlot({
      day,
      time,
      subject: subject.trim(),
      teacher: teacher.trim(),
      gradeSection,
      room,
    });
    setSubject('');
    setTeacher('');
    setShowForm(false);
    onNotify('success', `Period added to ${day} timetable.`);
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200/80 bg-white p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Class Timetable</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Weekly lecture schedule across classrooms and laboratories.
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#083463] rounded-lg hover:bg-[#0D4480] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              {showForm ? 'Hide Form' : 'Add Period'}
            </button>
          )}
        </div>

        {canEdit && showForm && (
          <form
            onSubmit={handleSubmit}
            className="mb-5 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
          >
            <select
              value={day}
              onChange={(e) => setDay(e.target.value as TimetableSlot['day'])}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {DAYS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              placeholder="Time slot"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={teacher}
              onChange={(e) => setTeacher(e.target.value)}
              placeholder="Teacher"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={gradeSection}
              onChange={(e) => setGradeSection(e.target.value)}
              placeholder="Class"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                placeholder="Room"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#083463] rounded-lg hover:bg-[#0D4480] shrink-0"
              >
                Add
              </button>
            </div>
          </form>
        )}

        <div className="flex items-center gap-1.5 overflow-x-auto pb-2">
          {(['All', ...DAYS] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setSelectedDay(d)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                selectedDay === d
                  ? 'bg-[#083463] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              {d === 'All' ? 'All Days' : d}
            </button>
          ))}
        </div>

        {visibleSlots.length === 0 ? (
          <div className="py-10 text-center">
            <Clock className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-700">No timetable periods added yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Add weekly subject slots to organize class periods and room allocations.
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={() => setShowForm(true)}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Add First Period
              </button>
            )}
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 pr-4">Day</th>
                  <th className="py-2.5 px-4">Time</th>
                  <th className="py-2.5 px-4">Subject</th>
                  <th className="py-2.5 px-4">Faculty</th>
                  <th className="py-2.5 px-4">Class</th>
                  <th className="py-2.5 pl-4 text-right">Room</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {visibleSlots.map((slot) => (
                  <tr key={slot.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 pr-4 font-semibold text-[#083463] whitespace-nowrap">
                      {slot.day}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                        {slot.time}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {slot.subject}
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{slot.teacher}</td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{slot.gradeSection}</td>
                    <td className="py-3 pl-4 text-right text-slate-500 whitespace-nowrap">{slot.room}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
