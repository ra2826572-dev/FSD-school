'use client';

import { useState } from 'react';
import {
  ArrowLeft,
  CalendarCheck2,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileCheck2,
  FileText,
  MapPin,
  Phone,
  Printer,
  User,
  Wallet,
} from 'lucide-react';
import { formatPKR } from '../data/initialSchoolData';
import type {
  ExamMarkRecord,
  ExamSchedule,
  FeeTransaction,
  SchoolSettings,
  StudentAttendanceEntry,
  StudentRecord,
} from '../types/school';
import { calculateGrade, formatOrdinal } from './Printables';

interface StudentProfileViewProps {
  student: StudentRecord;
  attendanceRecords?: StudentAttendanceEntry[];
  feeTransactions: FeeTransaction[];
  examMarks: ExamMarkRecord[];
  allExamMarks: ExamMarkRecord[];
  exams: ExamSchedule[];
  settings: SchoolSettings;
  canEditDocs: boolean;
  onBack?: () => void;
  onToggleDocument: (studentId: string, docId: string) => void;
  onOpenReceipt: (tx: FeeTransaction) => void;
  onOpenReportCard: (
    markRecord: ExamMarkRecord,
    exam: ExamSchedule,
    position: number,
    totalInClass: number
  ) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

type ProfileTab = 'attendance' | 'fees' | 'results' | 'documents';

export function StudentProfileView({
  student,
  attendanceRecords = [],
  feeTransactions,
  examMarks,
  allExamMarks,
  exams,
  settings,
  canEditDocs,
  onBack,
  onToggleDocument,
  onOpenReceipt,
  onOpenReportCard,
  onNotify,
}: StudentProfileViewProps) {
  const [tab, setTab] = useState<ProfileTab>('attendance');

  const studentFees = feeTransactions.filter(
    (tx) =>
      tx.studentId === student.id ||
      tx.studentName.toLowerCase() === student.name.toLowerCase()
  );

  const studentMarks = examMarks.filter((m) => m.studentId === student.id);

  const studentAttendance = attendanceRecords
    .filter(
      (rec) =>
        rec.studentId === student.id ||
        (Boolean(student.rollNo) &&
          rec.rollNumber.trim().toLowerCase() === student.rollNo.trim().toLowerCase())
    )
    .sort((a, b) => b.attendanceDate.localeCompare(a.attendanceDate));

  const hasAttendanceRecords = studentAttendance.length > 0;
  const presentCount = studentAttendance.filter((r) => r.status === 'Present').length;
  const displayAttendancePct = hasAttendanceRecords
    ? Math.round((presentCount / studentAttendance.length) * 100)
    : 0;

  const formatAttendanceDate = (isoOrRaw: string): string => {
    const parsed = new Date(`${isoOrRaw}T00:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    }
    return isoOrRaw;
  };

  const initials = student.name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const computeRankForMark = (mark: ExamMarkRecord) => {
    const peers = allExamMarks.filter(
      (m) => m.examId === mark.examId && m.grade === mark.grade
    );
    const getSum = (m: ExamMarkRecord) =>
      m.subjects.english +
      m.subjects.urdu +
      m.subjects.mathematics +
      m.subjects.science +
      m.subjects.islamiat +
      m.subjects.computer;
    const sorted = [...peers].sort((a, b) => getSum(b) - getSum(a));
    const idx = sorted.findIndex((m) => m.id === mark.id);
    return {
      position: idx >= 0 ? idx + 1 : 1,
      totalInClass: Math.max(1, sorted.length),
    };
  };

  return (
    <div className="space-y-5">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#083463] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Students Directory
        </button>
      )}

      {/* Profile Header Card */}
      <section className="rounded-xl border border-slate-200/80 bg-white p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4">
            {student.photoUrl ? (
              <img
                src={student.photoUrl}
                alt={student.name}
                className="h-20 w-20 rounded-2xl object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="h-20 w-20 rounded-2xl bg-[#EAF3FF] text-[#083463] font-display text-2xl font-bold flex items-center justify-center shrink-0">
                {initials}
              </div>
            )}
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-xl font-bold text-slate-900">
                  {student.name}
                </h2>
                <span className="font-mono text-xs font-semibold text-[#083463] bg-[#EAF3FF] px-2.5 py-0.5 rounded-md tabular-nums">
                  {student.rollNo}
                </span>
                <span className="text-xs font-semibold text-[#083463] bg-slate-100 px-2.5 py-0.5 rounded-md">
                  {student.schoolName || settings.schoolName}
                </span>
              </div>
              <p className="text-sm font-medium text-slate-700">
                {student.grade} · Section {student.section}
                <span className="mx-2 text-slate-300" aria-hidden="true">
                  |
                </span>
                <span
                  className={
                    student.status === 'Active' ? 'text-[#16A34A]' : 'text-[#D97706]'
                  }
                >
                  {student.status}
                </span>
              </p>
              <div className="pt-1 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-[#1D599F]" aria-hidden="true" />
                  Guardian: <strong className="text-slate-800">{student.guardian}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Phone className="w-3.5 h-3.5 text-[#1D599F]" aria-hidden="true" />
                  {student.phone}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#1D599F]" aria-hidden="true" />
                  {student.address}
                </span>
              </div>
            </div>
          </div>

          <div className="flex sm:flex-row md:flex-col items-start sm:items-center md:items-end gap-3 shrink-0 border-t md:border-t-0 pt-4 md:pt-0 border-slate-100">
            <div className="text-left md:text-right">
              <p className="text-xs text-slate-500">Attendance Rate</p>
              <p className="text-xl font-bold text-[#083463] tabular-nums">
                {hasAttendanceRecords ? `${displayAttendancePct}%` : '0%'}
              </p>
            </div>
            <div className="text-left md:text-right">
              <p className="text-xs text-slate-500">Current Fee Status</p>
              <p
                className={`text-sm font-bold ${
                  student.feeStatus === 'Paid'
                    ? 'text-[#16A34A]'
                    : student.feeStatus === 'Overdue'
                    ? 'text-[#DC2626]'
                    : 'text-[#D97706]'
                }`}
              >
                {student.feeStatus}
              </p>
            </div>
          </div>
        </div>

        {/* 4 Profile Tabs */}
        <div className="mt-6 pt-4 border-t border-slate-100 flex items-center gap-2 overflow-x-auto">
          {(
            [
              { id: 'attendance', label: 'Attendance %', icon: CalendarCheck2 },
              { id: 'fees', label: 'Fees History', icon: Wallet },
              { id: 'results', label: 'Exam Results', icon: ClipboardList },
              { id: 'documents', label: 'Documents', icon: FileText },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#083463] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Tab Content */}
      <section className="rounded-xl border border-slate-200/80 bg-white p-5">
        {tab === 'attendance' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Attendance Breakdown
                </h3>
                <p className="text-xs text-slate-500">
                  Minimum required threshold: {settings.attendanceThreshold}%
                </p>
              </div>
              {hasAttendanceRecords ? (
                <span
                  className={`text-xs font-semibold ${
                    displayAttendancePct >= settings.attendanceThreshold
                      ? 'text-[#16A34A]'
                      : 'text-[#DC2626]'
                  }`}
                >
                  {displayAttendancePct >= settings.attendanceThreshold
                    ? 'Meets Campus Benchmark'
                    : 'Below Threshold — Parent Alert Recommended'}
                </span>
              ) : (
                <span className="text-xs font-medium text-slate-400">
                  No attendance marked yet
                </span>
              )}
            </div>

            <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-[#1D599F] rounded-full transition-all"
                style={{ width: `${Math.min(100, displayAttendancePct)}%` }}
              />
            </div>

            {!hasAttendanceRecords ? (
              <div className="py-10 text-center">
                <CalendarCheck2 className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium text-slate-700">
                  No attendance marked yet
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Daily attendance entries marked for {student.name} will appear here.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <th className="py-2 pr-4">Date</th>
                      <th className="py-2 px-4">Class</th>
                      <th className="py-2 pl-4 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {studentAttendance.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2.5 pr-4 text-slate-700 tabular-nums">
                          {formatAttendanceDate(row.attendanceDate)}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">
                          {row.className || `${student.grade} · ${student.section}`}
                        </td>
                        <td className="py-2.5 pl-4 text-right font-semibold text-xs">
                          <span
                            className={
                              row.status === 'Present'
                                ? 'text-[#16A34A]'
                                : row.status === 'Leave'
                                ? 'text-[#D97706]'
                                : 'text-[#DC2626]'
                            }
                          >
                            {row.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === 'fees' && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Fee Challan &amp; Payment History</h3>
            {studentFees.length === 0 ? (
              <div className="py-10 text-center">
                <Wallet className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium text-slate-700">No fee challans found</p>
                <p className="mt-1 text-xs text-slate-500">
                  Challans issued for {student.name} will appear here.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <th className="py-2.5 pr-4">Receipt No</th>
                      <th className="py-2.5 px-4">Term</th>
                      <th className="py-2.5 px-4 text-right">Fee Amount</th>
                      <th className="py-2.5 px-4 text-right">Discount</th>
                      <th className="py-2.5 px-4 text-right">Paid</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 pl-4 text-right">Challan PDF</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {studentFees.map((tx) => (
                      <tr key={tx.id}>
                        <td className="py-3 pr-4 font-mono text-xs text-slate-600 tabular-nums">
                          {tx.receiptNo}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900">{tx.term}</td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                          {formatPKR(tx.amount)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-[#16A34A] tabular-nums">
                          {formatPKR(tx.discount || 0)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums">
                          {formatPKR(tx.paidAmount || 0)}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`text-xs font-semibold ${
                              tx.status === 'Collected'
                                ? 'text-[#16A34A]'
                                : tx.status === 'Overdue'
                                ? 'text-[#DC2626]'
                                : 'text-[#D97706]'
                            }`}
                          >
                            {tx.status}
                          </span>
                        </td>
                        <td className="py-3 pl-4 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(tx)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-lg whitespace-nowrap"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Receipt PDF
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === 'results' && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Academic Exam Results</h3>
            {studentMarks.length === 0 ? (
              <div className="py-10 text-center">
                <ClipboardList className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium text-slate-700">No exam marks recorded yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  Marks entered by subject teachers will display here with report card PDF downloads.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {studentMarks.map((mark) => {
                  const exam = exams.find((e) => e.id === mark.examId) ?? {
                    id: mark.examId,
                    title: 'Term Assessment',
                    date: 'Feb 2025',
                    grades: mark.grade,
                    totalSubjects: 6,
                    venue: 'Main Block',
                    status: 'Completed' as const,
                  };
                  const total =
                    mark.subjects.english +
                    mark.subjects.urdu +
                    mark.subjects.mathematics +
                    mark.subjects.science +
                    mark.subjects.islamiat +
                    mark.subjects.computer;
                  const pct = Math.round((total / 600) * 1000) / 10;
                  const grade = calculateGrade(pct);
                  const { position, totalInClass } = computeRankForMark(mark);

                  return (
                    <div
                      key={mark.id}
                      className="rounded-xl border border-slate-200 p-4 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <h4 className="text-sm font-semibold text-slate-900">{exam.title}</h4>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {exam.date} · Total: {total}/600 ({pct}%) · Grade{' '}
                            <strong className="text-[#083463]">{grade}</strong> · Position:{' '}
                            <strong className="text-[#083463]">
                              {formatOrdinal(position)} / {totalInClass}
                            </strong>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenReportCard(mark, exam, position, totalInClass)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg whitespace-nowrap shrink-0"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Download Report Card
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                        {[
                          ['English', mark.subjects.english],
                          ['Urdu', mark.subjects.urdu],
                          ['Math', mark.subjects.mathematics],
                          ['Science', mark.subjects.science],
                          ['Islamiat', mark.subjects.islamiat],
                          ['Computer', mark.subjects.computer],
                        ].map(([sub, val]) => (
                          <div
                            key={String(sub)}
                            className="rounded-lg bg-slate-50 border border-slate-200/70 px-3 py-2"
                          >
                            <p className="text-[11px] text-slate-500">{sub}</p>
                            <p className="text-sm font-mono font-bold text-slate-900 tabular-nums">
                              {val}/100
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'documents' && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Admission &amp; Identity Documents</h3>
            {!student.documents || student.documents.length === 0 ? (
              <div className="py-10 text-center">
                <FileText className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium text-slate-700">No documents listed</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {student.documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${
                          doc.status === 'Verified'
                            ? 'bg-emerald-50 text-[#16A34A]'
                            : 'bg-amber-50 text-[#D97706]'
                        }`}
                      >
                        {doc.status === 'Verified' ? (
                          <FileCheck2 className="w-4 h-4" />
                        ) : (
                          <Clock className="w-4 h-4" />
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-slate-900">{doc.title}</p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          Updated: {doc.updatedAt}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span
                        className={`text-xs font-semibold inline-flex items-center gap-1 ${
                          doc.status === 'Verified' ? 'text-[#16A34A]' : 'text-[#D97706]'
                        }`}
                      >
                        {doc.status === 'Verified' && <CheckCircle2 className="w-3.5 h-3.5" />}
                        {doc.status}
                      </span>
                      {canEditDocs && (
                        <button
                          type="button"
                          onClick={() => {
                            onToggleDocument(student.id, doc.id);
                            onNotify(
                              'success',
                              `${doc.title} marked as ${
                                doc.status === 'Verified' ? 'Pending' : 'Verified'
                              }.`
                            );
                          }}
                          className="px-3 py-1.5 text-xs font-semibold text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-lg"
                        >
                          {doc.status === 'Verified' ? 'Mark Pending' : 'Verify Document'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
