'use client';

import { Printer, School, X } from 'lucide-react';
import { formatPKR } from '../data/initialSchoolData';
import type {
  ExamMarkRecord,
  ExamSchedule,
  FeeTransaction,
  SchoolSettings,
  StudentRecord,
} from '../types/school';

export function exportToExcelCSV(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvLines = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))];
  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function calculateGrade(pct: number): string {
  if (pct >= 90) return 'A+';
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B';
  if (pct >= 60) return 'C';
  if (pct >= 50) return 'D';
  return 'F';
}

export function formatOrdinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

interface FeeReceiptModalProps {
  transaction: FeeTransaction;
  settings: SchoolSettings;
  onClose: () => void;
}

export function FeeReceiptModal({ transaction, settings, onClose }: FeeReceiptModalProps) {
  const netPayable = Math.max(0, transaction.amount - (transaction.discount || 0));
  const paid = Math.min(netPayable, transaction.paidAmount || 0);
  const balance = Math.max(0, netPayable - paid);
  const isPaid = transaction.status === 'Collected' || balance === 0;

  return (
    <div
      className="fixed inset-0 z-[65] bg-slate-950/50 print:bg-white flex items-center justify-center p-4 print:p-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fee-receipt-title"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl print:shadow-none print:border-0 overflow-hidden">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between print:hidden">
          <h3 id="fee-receipt-title" className="text-sm font-semibold text-slate-900">
            Fee Receipt / Challan Preview
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Challan / Receipt Sheet */}
        <div className="p-6 sm:p-8 relative bg-white">
          <div className="flex items-start justify-between gap-4 pb-5 border-b-2 border-[#083463]">
            <div className="flex items-center gap-3">
              {settings.schoolLogoUrl ? (
                <img
                  src={settings.schoolLogoUrl}
                  alt={settings.schoolName}
                  className="h-12 w-12 rounded-lg object-contain border border-slate-200 p-0.5"
                />
              ) : (
                <div className="h-12 w-12 rounded-lg bg-[#EAF3FF] text-[#083463] flex items-center justify-center">
                  <School className="w-6 h-6" aria-hidden="true" />
                </div>
              )}
              <div>
                <h4 className="font-display text-lg font-bold text-[#083463]">
                  {settings.schoolName}
                </h4>
                <p className="text-xs text-slate-600">{settings.address}</p>
                <p className="text-xs text-slate-500 tabular-nums">{settings.contactPhone}</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-xs font-semibold text-slate-500">RECEIPT / CHALLAN</p>
              <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                {transaction.receiptNo}
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                Date: {transaction.paidDate || transaction.dueDate}
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-xs text-slate-500">Student Name</p>
              <p className="font-semibold text-slate-900">{transaction.studentName}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Class / Section</p>
              <p className="font-semibold text-slate-900">{transaction.gradeSection}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Fee Term</p>
              <p className="font-medium text-slate-800">{transaction.term}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Due Date</p>
              <p className="font-medium text-slate-800 tabular-nums">{transaction.dueDate}</p>
            </div>
          </div>

          <div className="mt-5 rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="px-4 py-2.5 text-slate-600">Tuition &amp; Term Fee</td>
                  <td className="px-4 py-2.5 text-right font-mono font-medium text-slate-900 tabular-nums">
                    {formatPKR(transaction.amount)}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-slate-600">Scholarship / Discount</td>
                  <td className="px-4 py-2.5 text-right font-mono font-medium text-[#16A34A] tabular-nums">
                    - {formatPKR(transaction.discount || 0)}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-slate-600">Net Payable</td>
                  <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                    {formatPKR(netPayable)}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-slate-600">Amount Paid</td>
                  <td className="px-4 py-2.5 text-right font-mono font-bold text-[#083463] tabular-nums">
                    {formatPKR(paid)}
                  </td>
                </tr>
                <tr className="bg-slate-50">
                  <td className="px-4 py-2.5 font-semibold text-slate-900">Balance Remaining</td>
                  <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900 tabular-nums">
                    {formatPKR(balance)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Official Stamp */}
          <div className="mt-6 flex items-center justify-between">
            <div className="text-xs text-slate-500">
              <p>Authorized Accounts Officer</p>
              <p className="mt-5 border-t border-slate-300 pt-1 w-40">Signature &amp; Stamp</p>
            </div>

            <div
              className={`border-2 rounded-lg px-4 py-1.5 font-display text-sm font-bold tracking-wider -rotate-6 select-none ${
                isPaid
                  ? 'border-[#16A34A] text-[#16A34A] bg-emerald-50/70'
                  : transaction.status === 'Partial'
                  ? 'border-[#D97706] text-[#D97706] bg-amber-50/70'
                  : 'border-[#DC2626] text-[#DC2626] bg-red-50/70'
              }`}
            >
              {isPaid ? 'PAID' : transaction.status === 'Partial' ? 'PARTIAL PAID' : 'UNPAID CHALLAN'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ReportCardModalProps {
  markRecord: ExamMarkRecord;
  exam: ExamSchedule;
  student?: StudentRecord;
  position: number;
  totalInClass: number;
  settings: SchoolSettings;
  onClose: () => void;
}

export function ReportCardModal({
  markRecord,
  exam,
  student,
  position,
  totalInClass,
  settings,
  onClose,
}: ReportCardModalProps) {
  const subjectEntries: Array<{ label: string; score: number }> = [
    { label: 'English', score: markRecord.subjects.english },
    { label: 'Urdu', score: markRecord.subjects.urdu },
    { label: 'Mathematics', score: markRecord.subjects.mathematics },
    { label: 'General Science / Physics', score: markRecord.subjects.science },
    { label: 'Islamiat', score: markRecord.subjects.islamiat },
    { label: 'Computer Science', score: markRecord.subjects.computer },
  ];

  const totalObtained = subjectEntries.reduce((s, item) => s + item.score, 0);
  const maxMarks = subjectEntries.length * 100;
  const percentage = Math.round((totalObtained / maxMarks) * 1000) / 10;
  const overallGrade = calculateGrade(percentage);

  return (
    <div
      className="fixed inset-0 z-[65] bg-slate-950/50 print:bg-white flex items-center justify-center p-4 print:p-0 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-card-title"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-white border border-slate-200 shadow-2xl print:shadow-none print:border-0 overflow-hidden my-4">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between print:hidden">
          <h3 id="report-card-title" className="text-sm font-semibold text-slate-900">
            Student Academic Report Card
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg"
            >
              <Printer className="w-3.5 h-3.5" />
              Download Report Card (PDF)
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close report card"
              className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-8 bg-white">
          {/* School Header */}
          <div className="flex items-center justify-between gap-4 pb-5 border-b-2 border-[#083463]">
            <div className="flex items-center gap-3.5">
              {settings.schoolLogoUrl ? (
                <img
                  src={settings.schoolLogoUrl}
                  alt={settings.schoolName}
                  className="h-14 w-14 rounded-xl object-contain border border-slate-200 p-0.5"
                />
              ) : (
                <div className="h-14 w-14 rounded-xl bg-[#EAF3FF] text-[#083463] flex items-center justify-center">
                  <School className="w-7 h-7" aria-hidden="true" />
                </div>
              )}
              <div>
                <h4 className="font-display text-xl font-bold text-[#083463]">
                  {settings.schoolName}
                </h4>
                <p className="text-xs text-slate-600">{settings.address}</p>
                <p className="text-xs font-semibold text-[#1D599F] mt-0.5">
                  {exam.title} · Academic Session {settings.academicYear}
                </p>
              </div>
            </div>

            {student?.photoUrl && (
              <img
                src={student.photoUrl}
                alt={markRecord.studentName}
                className="h-14 w-14 rounded-xl object-cover border border-slate-200 shrink-0"
              />
            )}
          </div>

          {/* Student Info */}
          <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-slate-50 border border-slate-200/80 p-4 text-xs">
            <div>
              <p className="text-slate-500">Student Name</p>
              <p className="mt-0.5 font-semibold text-slate-900">{markRecord.studentName}</p>
            </div>
            <div>
              <p className="text-slate-500">Roll Number</p>
              <p className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
                {markRecord.rollNo}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Class</p>
              <p className="mt-0.5 font-semibold text-slate-900">
                {markRecord.grade} {student ? `· ${student.section}` : ''}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Class Position</p>
              <p className="mt-0.5 font-semibold text-[#083463] tabular-nums">
                {formatOrdinal(position)} of {totalInClass}
              </p>
            </div>
          </div>

          {/* Marks Table */}
          <div className="mt-5 overflow-hidden rounded-xl border border-slate-200">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Subject</th>
                  <th className="px-4 py-2.5 text-right">Max Marks</th>
                  <th className="px-4 py-2.5 text-right">Obtained</th>
                  <th className="px-4 py-2.5 text-right">Grade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjectEntries.map((sub) => (
                  <tr key={sub.label}>
                    <td className="px-4 py-2.5 font-medium text-slate-800">{sub.label}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-500 tabular-nums">
                      100
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                      {sub.score}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-[#083463]">
                      {calculateGrade(sub.score)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-[#EAF3FF]/60 border-t border-slate-200 font-semibold text-slate-900">
                <tr>
                  <td className="px-4 py-3">Grand Total</td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                    {maxMarks}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{totalObtained}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {percentage}% ({overallGrade})
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Signatures */}
          <div className="mt-8 flex items-end justify-between text-xs text-slate-500">
            <div>
              <p className="border-t border-slate-300 pt-1.5 w-36">Class Teacher</p>
            </div>
            <div className="text-center">
              <p className="font-semibold text-slate-800">
                Result: {overallGrade === 'F' ? 'Needs Improvement' : 'Promoted / Passed'}
              </p>
            </div>
            <div className="text-right">
              <p className="border-t border-slate-300 pt-1.5 w-36">
                Principal ({settings.principalName})
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
