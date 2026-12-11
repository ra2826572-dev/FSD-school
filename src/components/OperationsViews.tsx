'use client';

import { useMemo, useRef, useState } from 'react';
import {
  BellRing,
  BookOpen,
  Calendar,
  Camera,
  Check,
  Database,
  Download,
  ExternalLink,
  Eye,
  Mail,
  Megaphone,
  MessageSquare,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Send,
  User,
  Wallet,
  X,
} from 'lucide-react';
import {
  formatCount,
  formatPKR,
  isCoordinateString,
  validateEmail,
  validatePakistaniPhone,
  validateSchoolPhone,
} from '../data/initialSchoolData';
import type {
  Announcement,
  BookIssueDetails,
  FeeTransaction,
  LibraryBook,
  SchoolSettings,
  SmsLogItem,
  StudentRecord,
  TeacherSalaryRecord,
  UserRole,
} from '../types/school';
import { ConfirmDialog } from './ConfirmDialog';
import { FeeCollectionDonut } from './DashboardCharts';
import { exportToExcelCSV } from './Printables';

interface FeesViewProps {
  transactions: FeeTransaction[];
  students: StudentRecord[];
  collectedFees: number;
  pendingFees: number;
  overdueFees: number;
  totalFees: number;
  userRole: UserRole;
  linkedStudentId?: string;
  onRecordPayment: (id: string, paymentAmount: number, discountAmount: number) => void;
  onAddTransaction: (tx: Omit<FeeTransaction, 'id'>) => void;
  onOpenReceipt: (tx: FeeTransaction) => void;
  onSendReminder: (tx: FeeTransaction) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function FeesView({
  transactions,
  students,
  collectedFees,
  pendingFees,
  overdueFees,
  totalFees,
  userRole,
  linkedStudentId,
  onRecordPayment,
  onAddTransaction,
  onOpenReceipt,
  onSendReminder,
  onNotify,
}: FeesViewProps) {
  const [filter, setFilter] = useState<'All' | 'Collected' | 'Partial' | 'Pending' | 'Overdue'>('All');
  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState('All');
  const [sortBy, setSortBy] = useState<'receiptNo' | 'amount' | 'dueDate' | 'studentName'>('receiptNo');
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Payment modal state (supports partial payment + discount)
  const [paymentTarget, setPaymentTarget] = useState<FeeTransaction | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [discountAmount, setDiscountAmount] = useState(0);

  // New challan modal state
  const [studentName, setStudentName] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [gradeSection, setGradeSection] = useState('Grade 10 - A');
  const [term, setTerm] = useState('Feb 2025 Monthly Fee');
  const [amount, setAmount] = useState(12500);
  const [discount, setDiscount] = useState(0);
  const [status, setStatus] = useState<'Collected' | 'Pending' | 'Overdue'>('Pending');

  const canManage = userRole === 'admin';

  const visibleTransactions = useMemo(() => {
    const base =
      (userRole === 'student' || userRole === 'parent') && linkedStudentId
        ? transactions.filter((t) => t.studentId === linkedStudentId)
        : transactions;

    const q = search.trim().toLowerCase();
    const filtered = base.filter((t) => {
      const matchesStatus =
        filter === 'All'
          ? true
          : filter === 'Pending'
          ? t.status === 'Pending' || t.status === 'Partial' || t.status === 'Overdue'
          : t.status === filter;
      const matchesGrade =
        gradeFilter === 'All' || t.gradeSection.startsWith(gradeFilter);
      const matchesSearch =
        !q ||
        t.studentName.toLowerCase().includes(q) ||
        t.receiptNo.toLowerCase().includes(q) ||
        t.term.toLowerCase().includes(q);
      return matchesStatus && matchesGrade && matchesSearch;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'amount') return b.amount - a.amount;
      if (sortBy === 'studentName') return a.studentName.localeCompare(b.studentName);
      if (sortBy === 'dueDate') return a.dueDate.localeCompare(b.dueDate);
      return b.receiptNo.localeCompare(a.receiptNo);
    });
  }, [transactions, userRole, linkedStudentId, filter, gradeFilter, search, sortBy]);

  const openPaymentModal = (tx: FeeTransaction) => {
    const currentDiscount = tx.discount || 0;
    const net = Math.max(0, tx.amount - currentDiscount);
    const remaining = Math.max(0, net - (tx.paidAmount || 0));
    setPaymentTarget(tx);
    setDiscountAmount(currentDiscount);
    setPayAmount(remaining);
  };

  const handleConfirmPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentTarget) return;
    if (payAmount < 0 || discountAmount < 0) {
      onNotify('error', 'Payment and discount cannot be negative.');
      return;
    }
    onRecordPayment(paymentTarget.id, payAmount, discountAmount);
    onNotify('success', `Recorded ${formatPKR(payAmount)} for ${paymentTarget.studentName}.`);
    setPaymentTarget(null);
  };

  const handleCreateChallan = (e: React.FormEvent) => {
    e.preventDefault();
    const chosenStudent = students.find((s) => s.id === selectedStudentId);
    const finalName = chosenStudent ? chosenStudent.name : studentName.trim();
    const finalClass = chosenStudent
      ? `${chosenStudent.grade} - ${chosenStudent.section}`
      : gradeSection.trim();

    if (!finalName || amount <= 0) {
      onNotify('error', 'Please select or enter a student and valid PKR fee amount.');
      return;
    }

    const net = Math.max(0, amount - discount);
    onAddTransaction({
      receiptNo: `CH-${2501 + transactions.length}`,
      studentId: chosenStudent?.id,
      studentName: finalName,
      gradeSection: finalClass,
      term: term.trim() || 'Monthly Tuition Fee',
      amount,
      discount,
      paidAmount: status === 'Collected' ? net : 0,
      dueDate: '25 Feb, 2025',
      paidDate: status === 'Collected' ? 'Today' : undefined,
      status,
    });
    setStudentName('');
    setSelectedStudentId('');
    setDiscount(0);
    setShowCreateModal(false);
    onNotify('success', `Fee challan created for ${finalName}.`);
  };

  const handleExportExcel = () => {
    exportToExcelCSV(
      'fsd-fee-ledger.csv',
      ['Receipt No', 'Student', 'Class', 'Term', 'Amount (Rs)', 'Discount (Rs)', 'Paid (Rs)', 'Due Date', 'Status'],
      visibleTransactions.map((tx) => [
        tx.receiptNo,
        tx.studentName,
        tx.gradeSection,
        tx.term,
        tx.amount,
        tx.discount || 0,
        tx.paidAmount || 0,
        tx.dueDate,
        tx.status,
      ])
    );
    onNotify('success', `Exported ${visibleTransactions.length} fee challans to Excel CSV.`);
  };

  return (
    <div className="space-y-5">
      {canManage && (
        <div className="rounded-xl border border-slate-200/80 bg-white p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Fee Collection Summary (PKR)</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Supports full payments, partial installments, fee discounts, and printable PDF challans.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <button
                type="button"
                onClick={handleExportExcel}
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
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#083463] rounded-lg hover:bg-[#0D4480] transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                New Fee Challan
              </button>
            </div>
          </div>

          <FeeCollectionDonut
            collected={collectedFees}
            pending={pendingFees}
            overdue={overdueFees}
            total={totalFees}
          />
        </div>
      )}

      <div className="rounded-xl border border-slate-200/80 bg-white p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {canManage ? 'Fee Challans & Pending Fees' : 'My Fee Challans & Receipts'}
            </h3>
            <p className="text-xs text-slate-500 tabular-nums">
              Showing {visibleTransactions.length} challan records
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 print:hidden">
            {(['All', 'Collected', 'Partial', 'Pending', 'Overdue'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  filter === tab
                    ? 'bg-[#083463] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {tab === 'Pending' ? 'Pending Fees' : tab}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 print:hidden">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search receipt no, student, or term"
              className="w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-9 pr-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canManage && (
              <select
                aria-label="Filter by class"
                value={gradeFilter}
                onChange={(e) => setGradeFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
              >
                <option value="All">All Classes</option>
                {Array.from({ length: 10 }, (_, i) => `Grade ${i + 1}`).map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label="Sort fee challans"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'receiptNo' | 'amount' | 'dueDate' | 'studentName')
              }
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
            >
              <option value="receiptNo">Sort: Receipt No</option>
              <option value="amount">Sort: Highest Amount</option>
              <option value="studentName">Sort: Student Name</option>
              <option value="dueDate">Sort: Due Date</option>
            </select>
          </div>
        </div>

        {visibleTransactions.length === 0 ? (
          <div className="py-10 text-center">
            <Wallet className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-700">No fee challans found</p>
            <p className="mt-1 text-xs text-slate-500">
              {transactions.length === 0
                ? 'Issue your first fee challan to start tracking collections.'
                : 'Try adjusting your filter or search query.'}
            </p>
            {canManage && transactions.length === 0 && (
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Create First Fee Challan
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 pr-4">Receipt</th>
                  <th className="py-2.5 px-4">Student</th>
                  <th className="py-2.5 px-4">Class</th>
                  <th className="py-2.5 px-4">Term</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  <th className="py-2.5 px-4 text-right">Paid</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 pl-4 text-right print:hidden">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {visibleTransactions.map((tx) => {
                  const net = Math.max(0, tx.amount - (tx.discount || 0));
                  const paid = Math.min(net, tx.paidAmount || 0);
                  const balance = Math.max(0, net - paid);
                  return (
                    <tr key={tx.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 pr-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {tx.receiptNo}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {tx.studentName}
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {tx.gradeSection}
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        <div>{tx.term}</div>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          Due: {tx.dueDate}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{formatPKR(net)}</div>
                        {(tx.discount || 0) > 0 && (
                          <div className="text-[11px] text-[#16A34A]">
                            Disc: {formatPKR(tx.discount)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-[#083463] tabular-nums whitespace-nowrap">
                        {formatPKR(paid)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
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
                      <td className="py-3 pl-4 text-right whitespace-nowrap print:hidden">
                        <div className="inline-flex items-center gap-1.5">
                          {canManage && balance > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={() => openPaymentModal(tx)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#16A34A] bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Pay / Partial
                              </button>
                              <button
                                type="button"
                                onClick={() => onSendReminder(tx)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#D97706] bg-amber-50 hover:bg-amber-100 rounded-md transition-colors"
                              >
                                <Send className="w-3 h-3" />
                                Send Reminder
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(tx)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-md transition-colors"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            PDF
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
      </div>

      {/* Partial Payment & Discount Modal */}
      {paymentTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="record-payment-title"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 shadow-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 id="record-payment-title" className="text-base font-semibold text-slate-900">
                Record Payment ({paymentTarget.receiptNo})
              </h3>
              <button
                type="button"
                onClick={() => setPaymentTarget(null)}
                aria-label="Close modal"
                className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmPayment} className="space-y-4">
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
                <p className="font-semibold text-slate-900">{paymentTarget.studentName}</p>
                <p className="text-slate-600">
                  Gross Fee: {formatPKR(paymentTarget.amount)} · Already Paid:{' '}
                  {formatPKR(paymentTarget.paidAmount || 0)}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Discount / Concession (Rs)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={paymentTarget.amount}
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Payment Received (Rs)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={payAmount}
                    onChange={(e) => setPayAmount(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentTarget(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg"
                >
                  Confirm Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Fee Challan Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-fee-title"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 shadow-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 id="add-fee-title" className="text-base font-semibold text-slate-900">
                Create Fee Challan
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Close modal"
                className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateChallan} className="space-y-3.5">
              {students.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Select Enrolled Student
                  </label>
                  <select
                    value={selectedStudentId}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">-- Or type student name below --</option>
                    {students.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.rollNo} — {st.name} ({st.grade} {st.section})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {!selectedStudentId && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Student Name *
                    </label>
                    <input
                      type="text"
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      placeholder="e.g. Ahmed Raza"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Class</label>
                    <input
                      type="text"
                      value={gradeSection}
                      onChange={(e) => setGradeSection(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Amount (Rs) *
                  </label>
                  <input
                    type="number"
                    min={500}
                    step={500}
                    value={amount}
                    onChange={(e) => setAmount(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Discount (Rs)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={discount}
                    onChange={(e) => setDiscount(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Fee Term</label>
                  <input
                    type="text"
                    value={term}
                    onChange={(e) => setTerm(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) =>
                      setStatus(e.target.value as 'Collected' | 'Pending' | 'Overdue')
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="Pending">Pending</option>
                    <option value="Collected">Collected (Paid)</option>
                    <option value="Overdue">Overdue</option>
                  </select>
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg"
                >
                  Create Challan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

interface NotificationsViewProps {
  schoolName: string;
  students: StudentRecord[];
  announcements: Announcement[];
  smsLogs: SmsLogItem[];
  userRole: UserRole;
  onAddAnnouncement: (ann: Omit<Announcement, 'id'>) => void;
  onSendSmsAlert: (log: Omit<SmsLogItem, 'id' | 'sentAt' | 'status'>) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function NotificationsView({
  schoolName,
  students,
  announcements,
  smsLogs,
  userRole,
  onAddAnnouncement,
  onSendSmsAlert,
  onNotify,
}: NotificationsViewProps) {
  const canSend = userRole === 'admin' || userRole === 'teacher';
  const canPostNotice = userRole === 'admin';

  const [channel, setChannel] = useState<'WhatsApp' | 'SMS'>('WhatsApp');
  const [templateType, setTemplateType] = useState<SmsLogItem['templateType']>('Absent Alert');
  const [targetStudentId, setTargetStudentId] = useState(students[0]?.id || '');
  const [phoneInput, setPhoneInput] = useState(students[0]?.phone || '+92 300 1000000');
  const [recipientName, setRecipientName] = useState(
    students[0] ? `${students[0].guardian} (Parent of ${students[0].name})` : 'Parent / Guardian'
  );
  const [messageBody, setMessageBody] = useState(
    students[0]
      ? `Assalam-o-Alaikum, ${students[0].name} (${students[0].grade}) was marked absent today. Please inform the ${schoolName} office if on leave.`
      : `Assalam-o-Alaikum, your child was marked absent today at ${schoolName}.`
  );
  const [lastWhatsAppLaunch, setLastWhatsAppLaunch] = useState<{
    url: string;
    phone: string;
    recipient: string;
  } | null>(null);

  // Notice Board composer
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeAudience, setNoticeAudience] = useState('Teachers & Parents');
  const [noticePhone, setNoticePhone] = useState('');
  const [noticeEmail, setNoticeEmail] = useState('');
  const [noticeDeliveryMode, setNoticeDeliveryMode] = useState<'WhatsApp' | 'Email' | 'Both'>(
    'WhatsApp'
  );
  const [noticeDetails, setNoticeDetails] = useState('');
  const [lastNoticeDispatch, setLastNoticeDispatch] = useState<{
    title: string;
    phone?: string;
    email?: string;
    waUrl?: string;
    mailtoUrl?: string;
  } | null>(null);
  const [noticeContacts, setNoticeContacts] = useState<
    Record<string, { phone?: string; email?: string; waUrl?: string; mailtoUrl?: string }>
  >({});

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

  const launchExternalLink = (url: string, newTab: boolean) => {
    const anchor = document.createElement('a');
    anchor.href = url;
    if (newTab) {
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
    }
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  const buildTemplateMessage = (
    tpl: SmsLogItem['templateType'],
    stu?: StudentRecord
  ): string => {
    const sName = stu?.name || 'Student';
    const sClass = stu ? `${stu.grade} - ${stu.section}` : 'Class';
    if (tpl === 'Absent Alert') {
      return `Assalam-o-Alaikum, ${sName} (${sClass}) was marked absent today. Please inform the ${schoolName} office if on leave.`;
    }
    if (tpl === 'Fee Reminder') {
      return `Assalam-o-Alaikum, gentle reminder from ${schoolName}: monthly fee challan for ${sName} (${sClass}) is pending. Kindly clear dues before due date.`;
    }
    if (tpl === 'Exam Notice') {
      return `Assalam-o-Alaikum, ${schoolName} examination schedule for ${sClass} has been published. Please ensure ${sName} attends on time.`;
    }
    return `Assalam-o-Alaikum, important update from ${schoolName} Faisalabad.`;
  };

  const handleSelectStudent = (stuId: string) => {
    setTargetStudentId(stuId);
    const stu = students.find((s) => s.id === stuId);
    if (stu) {
      setPhoneInput(stu.phone);
      setRecipientName(`${stu.guardian} (Parent of ${stu.name})`);
      setMessageBody(buildTemplateMessage(templateType, stu));
    }
  };

  const handleSelectTemplate = (tpl: SmsLogItem['templateType']) => {
    setTemplateType(tpl);
    const stu = students.find((s) => s.id === targetStudentId);
    setMessageBody(buildTemplateMessage(tpl, stu));
  };

  const phoneCheck = validateSchoolPhone(phoneInput);
  const liveWhatsAppUrl =
    phoneCheck.valid && messageBody.trim()
      ? buildWhatsAppUrl(phoneCheck.formatted, messageBody.trim())
      : '#';

  const handleWhatsAppAnchorClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const check = validateSchoolPhone(phoneInput);
    if (!check.valid) {
      e.preventDefault();
      onNotify('error', check.message || 'Valid phone number is required.');
      return;
    }
    const trimmedMessage = messageBody.trim();
    if (!trimmedMessage) {
      e.preventDefault();
      onNotify('error', 'Message text cannot be empty.');
      return;
    }

    const recipientLabel = recipientName.trim() || 'Parent / Guardian';
    const waUrl = buildWhatsAppUrl(check.formatted, trimmedMessage);

    onSendSmsAlert({
      channel: 'WhatsApp',
      templateType,
      recipient: recipientLabel,
      phone: check.formatted,
      message: trimmedMessage,
    });

    setLastWhatsAppLaunch({
      url: waUrl,
      phone: check.formatted,
      recipient: recipientLabel,
    });
    onNotify('success', `Opening WhatsApp for ${check.formatted}.`);
  };

  const handleDispatchAlert = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateSchoolPhone(phoneInput);
    if (!check.valid) {
      onNotify('error', check.message || 'Valid phone number is required.');
      return;
    }
    const trimmedMessage = messageBody.trim();
    if (!trimmedMessage) {
      onNotify('error', 'Message text cannot be empty.');
      return;
    }

    const recipientLabel = recipientName.trim() || 'Parent / Guardian';

    onSendSmsAlert({
      channel,
      templateType,
      recipient: recipientLabel,
      phone: check.formatted,
      message: trimmedMessage,
    });

    if (channel === 'WhatsApp') {
      const waUrl = buildWhatsAppUrl(check.formatted, trimmedMessage);
      setLastWhatsAppLaunch({
        url: waUrl,
        phone: check.formatted,
        recipient: recipientLabel,
      });
      launchExternalLink(waUrl, true);
      onNotify('success', `Opening WhatsApp for ${check.formatted}.`);
    } else {
      setLastWhatsAppLaunch(null);
      const smsUrl = `sms:${check.formatted.replace(/\s+/g, '')}?body=${encodeURIComponent(
        trimmedMessage
      )}`;
      launchExternalLink(smsUrl, false);
      onNotify('success', `Opening SMS app for ${check.formatted}.`);
    }
  };

  const handleCreateNotice = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = noticeTitle.trim();
    if (!trimmedTitle) {
      onNotify('error', 'Please enter an announcement title.');
      return;
    }

    const rawPhone = noticePhone.trim();
    const rawEmail = noticeEmail.trim();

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

    const resolvedDetails =
      noticeDetails.trim() || 'Official notice from school administration.';

    onAddAnnouncement({
      title: trimmedTitle,
      date: formattedDate,
      audience: noticeAudience,
      details: resolvedDetails,
    });

    const noticeBody = `${schoolName} — ${trimmedTitle}\nAudience: ${noticeAudience}\n\n${resolvedDetails}`;
    const waUrl = formattedPhone ? buildWhatsAppUrl(formattedPhone, noticeBody) : undefined;
    const mailtoUrl = validEmail
      ? buildMailtoUrl(validEmail, `${schoolName}: ${trimmedTitle}`, noticeBody)
      : undefined;

    if (formattedPhone) {
      onSendSmsAlert({
        channel: 'WhatsApp',
        templateType: 'Custom',
        recipient: validEmail ? `${noticeAudience} (${validEmail})` : noticeAudience,
        phone: formattedPhone,
        message: `${trimmedTitle}: ${resolvedDetails}`,
      });
    }

    if (waUrl || mailtoUrl) {
      setLastNoticeDispatch({
        title: trimmedTitle,
        phone: formattedPhone,
        email: validEmail,
        waUrl,
        mailtoUrl,
      });
      setNoticeContacts((prev) => ({
        ...prev,
        [`${trimmedTitle}::${formattedDate}`]: {
          phone: formattedPhone,
          email: validEmail,
          waUrl,
          mailtoUrl,
        },
      }));

      const shouldOpenWhatsApp =
        Boolean(waUrl) &&
        (!mailtoUrl || noticeDeliveryMode === 'WhatsApp' || noticeDeliveryMode === 'Both');
      const shouldOpenEmail =
        Boolean(mailtoUrl) &&
        (!waUrl || noticeDeliveryMode === 'Email' || noticeDeliveryMode === 'Both');

      if (shouldOpenWhatsApp && waUrl) {
        launchExternalLink(waUrl, true);
      }
      if (shouldOpenEmail && mailtoUrl) {
        launchExternalLink(mailtoUrl, true);
      }

      if (shouldOpenWhatsApp && shouldOpenEmail) {
        onNotify('success', 'Notice posted and prepared for WhatsApp & Email.');
      } else if (shouldOpenWhatsApp) {
        onNotify('success', `Notice posted & opening WhatsApp for ${formattedPhone}.`);
      } else if (shouldOpenEmail) {
        onNotify('success', `Notice posted & opening Email for ${validEmail}.`);
      }
    } else {
      setLastNoticeDispatch(null);
      onNotify('success', 'Notice published to Notice Board.');
    }

    setNoticeTitle('');
    setNoticeDetails('');
    setNoticePhone('');
    setNoticeEmail('');
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* WhatsApp / SMS Alert Sender */}
        {canSend && (
          <div className="lg:col-span-6 rounded-xl border border-slate-200/80 bg-white p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-[#083463]" aria-hidden="true" />
                  WhatsApp &amp; SMS Alerts
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Write a message or choose a template and click send to open WhatsApp or SMS directly.
                </p>
              </div>
              <div className="flex rounded-lg border border-slate-200 overflow-hidden shrink-0">
                {(['WhatsApp', 'SMS'] as const).map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => setChannel(ch)}
                    className={`px-3 py-1.5 text-xs font-semibold ${
                      channel === ch
                        ? 'bg-[#083463] text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {ch}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {(['Absent Alert', 'Fee Reminder', 'Exam Notice', 'Custom'] as const).map((tpl) => (
                <button
                  key={tpl}
                  type="button"
                  onClick={() => handleSelectTemplate(tpl)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    templateType === tpl
                      ? 'bg-[#EAF3FF] text-[#083463] border border-[#BFD9FA]'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tpl}
                </button>
              ))}
            </div>

            <form onSubmit={handleDispatchAlert} className="space-y-3">
              {students.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Recipient Student / Guardian
                  </label>
                  <select
                    value={targetStudentId}
                    onChange={(e) => handleSelectStudent(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {students.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} ({st.grade}) — Guardian: {st.guardian} ({st.phone})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Guardian Name
                  </label>
                  <input
                    type="text"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Phone (+92)
                  </label>
                  <input
                    type="tel"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="+92 300 1234567"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Message Template
                </label>
                <textarea
                  rows={3}
                  value={messageBody}
                  onChange={(e) => setMessageBody(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                {lastWhatsAppLaunch && channel === 'WhatsApp' ? (
                  <a
                    href={lastWhatsAppLaunch.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#16A34A] hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Open WhatsApp ({lastWhatsAppLaunch.phone})</span>
                  </a>
                ) : (
                  <span />
                )}
                {channel === 'WhatsApp' ? (
                  <a
                    href={liveWhatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={handleWhatsAppAnchorClick}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Send WhatsApp Alert</span>
                  </a>
                ) : (
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Send SMS Alert</span>
                  </button>
                )}
              </div>
            </form>
          </div>
        )}

        {/* Notice Board */}
        <div
          className={`${
            canSend ? 'lg:col-span-6' : 'lg:col-span-12'
          } rounded-xl border border-slate-200/80 bg-white p-5 space-y-4`}
        >
          <div className="flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-[#083463]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">School Notice Board</h2>
          </div>

          {canPostNotice && (
            <form
              onSubmit={handleCreateNotice}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={noticeTitle}
                  onChange={(e) => setNoticeTitle(e.target.value)}
                  placeholder="Notice title"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                />
                <select
                  value={noticeAudience}
                  onChange={(e) => setNoticeAudience(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="Teachers & Parents">Teachers &amp; Parents</option>
                  <option value="All Students & Parents">All Students &amp; Parents</option>
                  <option value="Teachers Only">Teachers Only</option>
                  <option value="Entire School">Entire School</option>
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="relative">
                  <Phone
                    className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="tel"
                    value={noticePhone}
                    onChange={(e) => setNoticePhone(e.target.value)}
                    placeholder="Phone for WhatsApp (e.g. +92 300 1234567)"
                    className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div className="relative">
                  <Mail
                    className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="email"
                    value={noticeEmail}
                    onChange={(e) => setNoticeEmail(e.target.value)}
                    placeholder="Email address (optional)"
                    className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-2 text-sm"
                  />
                </div>
              </div>
              <textarea
                rows={2}
                value={noticeDetails}
                onChange={(e) => setNoticeDetails(e.target.value)}
                placeholder="Write circular or announcement details..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                {noticePhone.trim() && noticeEmail.trim() ? (
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium text-slate-600 mr-1">Send via:</span>
                    {(['WhatsApp', 'Email', 'Both'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setNoticeDeliveryMode(mode)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                          noticeDeliveryMode === mode
                            ? 'bg-[#083463] text-white'
                            : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    Add a phone number or email to send this notice via WhatsApp or Email.
                  </p>
                )}
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {noticePhone.trim() && noticeEmail.trim()
                    ? `Post & Send (${noticeDeliveryMode})`
                    : noticePhone.trim()
                    ? 'Post & Send WhatsApp'
                    : noticeEmail.trim()
                    ? 'Post & Send Email'
                    : 'Post Notice'}
                </button>
              </div>
              {lastNoticeDispatch && (
                <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600">
                    Ready to send <span className="font-semibold text-slate-800">{lastNoticeDispatch.title}</span>:
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    {lastNoticeDispatch.waUrl && (
                      <a
                        href={lastNoticeDispatch.waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#16A34A] hover:underline"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Open WhatsApp ({lastNoticeDispatch.phone})</span>
                      </a>
                    )}
                    {lastNoticeDispatch.mailtoUrl && (
                      <a
                        href={lastNoticeDispatch.mailtoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#1D599F] hover:underline"
                      >
                        <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Send Email ({lastNoticeDispatch.email})</span>
                      </a>
                    )}
                  </div>
                </div>
              )}
            </form>
          )}

          {announcements.length === 0 ? (
            <div className="py-10 text-center">
              <BellRing className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="mt-2 text-sm font-medium text-slate-700">No notices posted yet</p>
              <p className="mt-1 text-xs text-slate-500">
                School circulars and holiday updates will appear here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
              {announcements.map((ann) => {
                const contact = noticeContacts[`${ann.title}::${ann.date}`];
                return (
                  <div key={ann.id} className="py-3.5">
                    <div className="flex items-center justify-between gap-4">
                      <p className="text-sm font-semibold text-slate-900">{ann.title}</p>
                      <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {ann.date}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs font-medium text-[#1D599F]">{ann.audience}</p>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">{ann.details}</p>
                    {contact && (contact.waUrl || contact.mailtoUrl) && (
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                        {contact.waUrl && (
                          <a
                            href={contact.waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#16A34A] hover:underline"
                          >
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            <span>WhatsApp ({contact.phone})</span>
                          </a>
                        )}
                        {contact.mailtoUrl && (
                          <a
                            href={contact.mailtoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#1D599F] hover:underline"
                          >
                            <Mail className="w-3 h-3" aria-hidden="true" />
                            <span>Email ({contact.email})</span>
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Sent Alert Logs */}
      {canSend && (
        <div className="rounded-xl border border-slate-200/80 bg-white p-5">
          <h3 className="text-base font-semibold text-slate-900 mb-3">
            Sent WhatsApp / SMS Log
          </h3>
          {smsLogs.length === 0 ? (
            <div className="py-8 text-center">
              <MessageSquare className="w-7 h-7 text-slate-300 mx-auto" />
              <p className="mt-2 text-sm font-medium text-slate-700">No alerts sent yet</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th className="py-2 pr-4">Channel</th>
                    <th className="py-2 px-4">Template</th>
                    <th className="py-2 px-4">Recipient</th>
                    <th className="py-2 px-4">Message</th>
                    <th className="py-2 pl-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {smsLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 pr-4 font-semibold text-[#083463] whitespace-nowrap">
                        {log.channel}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                        {log.templateType}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-900">{log.recipient}</div>
                        <div className="text-slate-400 tabular-nums">{log.phone}</div>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 max-w-md">{log.message}</td>
                      <td className="py-2.5 pl-4 text-right text-[#16A34A] font-semibold whitespace-nowrap">
                        <div className="inline-flex items-center gap-2 justify-end">
                          <span>
                            {log.status} · {log.sentAt}
                          </span>
                          {log.channel === 'WhatsApp' && (
                            <a
                              href={buildWhatsAppUrl(log.phone, log.message)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[#1D599F] hover:underline"
                              aria-label={`Open WhatsApp chat with ${log.recipient}`}
                            >
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface LibraryViewProps {
  books: LibraryBook[];
  students: StudentRecord[];
  userRole: UserRole;
  onAddBook: (book: Omit<LibraryBook, 'id'>) => void;
  onToggleIssue: (id: string, issueInput?: string | BookIssueDetails) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function LibraryView({
  books,
  students,
  userRole,
  onAddBook,
  onToggleIssue,
  onNotify,
}: LibraryViewProps) {
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'catalog' | 'issued'>('catalog');
  const [showAddBook, setShowAddBook] = useState(false);

  // Add Book modal form state
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [isbn, setIsbn] = useState('');
  const [category, setCategory] = useState('Science');
  const [copiesTotal, setCopiesTotal] = useState(5);
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [coverError, setCoverError] = useState('');
  const coverInputRef = useRef<HTMLInputElement>(null);

  // Issue Book modal state
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [issueBookId, setIssueBookId] = useState('');
  const [manualBookTitle, setManualBookTitle] = useState('');
  const [manualBookAuthor, setManualBookAuthor] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [borrowerName, setBorrowerName] = useState('');
  const [borrowerRollNo, setBorrowerRollNo] = useState('');
  const [borrowerGrade, setBorrowerGrade] = useState('');
  const [borrowerPhone, setBorrowerPhone] = useState('');
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(() =>
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  );
  const [issueNotes, setIssueNotes] = useState('');

  // Borrower Detail inspection modal
  const [detailBook, setDetailBook] = useState<LibraryBook | null>(null);

  const canManage = userRole === 'admin' || userRole === 'teacher';

  const issuedBooks = useMemo(() => books.filter((b) => Boolean(b.issuedTo)), [books]);
  const availableBooks = useMemo(
    () => books.filter((b) => !b.issuedTo && b.copiesAvailable > 0),
    [books]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const source = activeTab === 'issued' ? issuedBooks : books;
    if (!q) return source;
    return source.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.isbn.toLowerCase().includes(q) ||
        (b.issuedTo && b.issuedTo.toLowerCase().includes(q)) ||
        (b.issueDetails?.rollNo && b.issueDetails.rollNo.toLowerCase().includes(q))
    );
  }, [books, issuedBooks, activeTab, query]);

  const handleCoverSelect = (file: File | undefined) => {
    if (!file) return;
    setCoverError('');
    if (!['image/png', 'image/jpeg', 'image/jpg'].includes(file.type)) {
      setCoverError('Please choose a PNG, JPG, or JPEG image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setCoverError('Book image size must be 2MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const rawDataUrl = reader.result;
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 240;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, w, h);
            const compressed = canvas.toDataURL('image/jpeg', 0.85);
            setCoverImageUrl(compressed.length < rawDataUrl.length ? compressed : rawDataUrl);
            return;
          }
        } catch {
          // Fallback to raw data URL
        }
        setCoverImageUrl(rawDataUrl);
      };
      img.onerror = () => setCoverImageUrl(rawDataUrl);
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleCreateBook = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !author.trim()) {
      onNotify('error', 'Book title and author are required.');
      return;
    }
    const total = Math.max(1, copiesTotal);
    onAddBook({
      isbn: isbn.trim() || `978-969-${Math.floor(1000 + Math.random() * 8999)}`,
      title: title.trim(),
      author: author.trim(),
      category,
      copiesTotal: total,
      copiesAvailable: total,
      coverImageUrl: coverImageUrl || undefined,
    });
    setTitle('');
    setAuthor('');
    setIsbn('');
    setCoverImageUrl('');
    setCoverError('');
    setShowAddBook(false);
    onNotify('success', `"${title.trim()}" added to library catalog.`);
  };

  const openIssueModal = (book?: LibraryBook) => {
    setShowIssueModal(true);
    setIssueBookId(book ? book.id : availableBooks[0]?.id || 'manual');
    setManualBookTitle('');
    setManualBookAuthor('');
    setSelectedStudentId('');
    setBorrowerName('');
    setBorrowerRollNo('');
    setBorrowerGrade('');
    setBorrowerPhone('');
    setIssueDate(new Date().toISOString().slice(0, 10));
    setDueDate(new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
    setIssueNotes('');
  };

  const handleSelectRosterStudent = (stuId: string) => {
    setSelectedStudentId(stuId);
    const stu = students.find((s) => s.id === stuId);
    if (stu) {
      setBorrowerName(stu.name);
      setBorrowerRollNo(stu.rollNo);
      setBorrowerGrade(`${stu.grade} - Section ${stu.section}`);
      setBorrowerPhone(stu.phone);
    }
  };

  const handleConfirmIssue = (e: React.FormEvent) => {
    e.preventDefault();
    if (!borrowerName.trim()) {
      onNotify('error', 'Please enter or select the student name.');
      return;
    }

    const details: BookIssueDetails = {
      studentId: selectedStudentId || undefined,
      studentName: borrowerName.trim(),
      rollNo: borrowerRollNo.trim() || undefined,
      gradeSection: borrowerGrade.trim() || undefined,
      phone: borrowerPhone.trim() || undefined,
      issueDate,
      dueDate,
      notes: issueNotes.trim() || undefined,
    };

    if (issueBookId && issueBookId !== 'manual') {
      const target = books.find((b) => b.id === issueBookId);
      if (!target) {
        onNotify('error', 'Please select a valid book.');
        return;
      }
      onToggleIssue(target.id, details);
      onNotify('success', `"${target.title}" issued to ${borrowerName.trim()}.`);
    } else {
      if (!manualBookTitle.trim()) {
        onNotify('error', 'Please enter the book title.');
        return;
      }
      onAddBook({
        isbn: `978-969-${Math.floor(1000 + Math.random() * 8999)}`,
        title: manualBookTitle.trim(),
        author: manualBookAuthor.trim() || 'School Library',
        category: 'General',
        copiesTotal: 1,
        copiesAvailable: 0,
        issuedTo: details.studentName,
        issueDetails: details,
      });
      onNotify('success', `"${manualBookTitle.trim()}" issued and saved for ${borrowerName.trim()}.`);
    }

    setShowIssueModal(false);
    setActiveTab('issued');
  };

  const renderBookThumbnail = (book: LibraryBook) => {
    if (book.coverImageUrl) {
      return (
        <img
          src={book.coverImageUrl}
          alt={book.title}
          className="h-10 w-8 rounded-md object-cover border border-slate-200 bg-white shrink-0"
        />
      );
    }
    return (
      <div className="h-10 w-8 rounded-md bg-[#EAF3FF] text-[#1D599F] flex items-center justify-center shrink-0">
        <BookOpen className="w-4 h-4" aria-hidden="true" />
      </div>
    );
  };

  return (
    <div className="rounded-xl border border-slate-200/80 bg-white p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Library Catalog</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Track textbooks, Urdu &amp; English references, and student circulation.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative w-full sm:w-72">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title, author, ISBN, or student"
              className="w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-9 pr-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
            />
          </div>
          {canManage && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openIssueModal()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-lg transition-colors whitespace-nowrap"
              >
                <User className="w-4 h-4" />
                Issue Book to Student
              </button>
              <button
                type="button"
                onClick={() => setShowAddBook(true)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#083463] rounded-lg hover:bg-[#0D4480] transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Add Book
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Catalog vs Issued Student Details Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('catalog')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
            activeTab === 'catalog'
              ? 'bg-[#083463] text-white'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
          <span>All Books ({books.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('issued')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
            activeTab === 'issued'
              ? 'bg-[#083463] text-white'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <User className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Issued Student Details ({issuedBooks.length})</span>
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="py-12 text-center">
          <BookOpen className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-slate-700">
            {activeTab === 'issued'
              ? 'No books currently issued to students'
              : 'No books in catalog yet'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {activeTab === 'issued'
              ? 'Issue a book to save and track full student borrower details here.'
              : 'Add school textbooks and reference books, or issue a book directly to a student.'}
          </p>
          {canManage && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {activeTab === 'catalog' && books.length === 0 && (
                <button
                  type="button"
                  onClick={() => setShowAddBook(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add First Book
                </button>
              )}
              <button
                type="button"
                onClick={() => openIssueModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-lg"
              >
                <User className="w-3.5 h-3.5" />
                Issue Book to Student
              </button>
            </div>
          )}
        </div>
      ) : activeTab === 'issued' ? (
        /* Issued Student Details Dedicated Table */
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                <th className="py-2.5 pr-4">Book</th>
                <th className="py-2.5 px-4">Student Name &amp; Roll No</th>
                <th className="py-2.5 px-4">Class / Section</th>
                <th className="py-2.5 px-4">Phone</th>
                <th className="py-2.5 px-4">Issued / Due Date</th>
                <th className="py-2.5 pl-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.map((book) => {
                const details = book.issueDetails;
                return (
                  <tr key={book.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 pr-4 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        {renderBookThumbnail(book)}
                        <div>
                          <p className="font-medium text-slate-900">{book.title}</p>
                          <p className="text-[11px] font-mono text-slate-400">{book.isbn}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-semibold text-slate-900">
                        {details?.studentName || book.issuedTo}
                      </p>
                      <p className="text-xs font-mono text-slate-500 tabular-nums">
                        {details?.rollNo || 'Roll No not recorded'}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {details?.gradeSection || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {details?.phone || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs tabular-nums whitespace-nowrap">
                      <div className="text-slate-700">Issued: {details?.issueDate || 'Today'}</div>
                      <div className="text-[#D97706] font-medium">
                        Due: {details?.dueDate || '14 Days'}
                      </div>
                    </td>
                    <td className="py-3 pl-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailBook(book)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#083463] bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Details
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => {
                              onToggleIssue(book.id);
                              onNotify('success', `"${book.title}" marked returned.`);
                            }}
                            className="px-3 py-1.5 text-xs font-semibold text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-md transition-colors"
                          >
                            Mark Returned
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        /* All Books Catalog Table */
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                <th className="py-2.5 pr-4">ISBN</th>
                <th className="py-2.5 px-4">Book</th>
                <th className="py-2.5 px-4">Author</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4 text-right">Available</th>
                <th className="py-2.5 px-4">Circulation</th>
                {canManage && <th className="py-2.5 pl-4 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.map((book) => (
                <tr key={book.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 pr-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    {book.isbn}
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                    <div className="flex items-center gap-2.5">
                      {renderBookThumbnail(book)}
                      <span>{book.title}</span>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{book.author}</td>
                  <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{book.category}</td>
                  <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-slate-800 tabular-nums">
                    {book.copiesAvailable} / {book.copiesTotal}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {book.issuedTo ? (
                      <button
                        type="button"
                        onClick={() => setDetailBook(book)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D97706] hover:underline"
                      >
                        <span>
                          Issued to {book.issuedTo}
                          {book.issueDetails?.rollNo ? ` (${book.issueDetails.rollNo})` : ''}
                        </span>
                      </button>
                    ) : (
                      <span className="text-xs font-medium text-[#16A34A]">On Shelf</span>
                    )}
                  </td>
                  {canManage && (
                    <td className="py-3 pl-4 text-right whitespace-nowrap">
                      {book.issuedTo ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailBook(book)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#083463] bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Student Details
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onToggleIssue(book.id);
                              onNotify('success', `"${book.title}" marked returned.`);
                            }}
                            className="px-3 py-1.5 text-xs font-semibold text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-md transition-colors"
                          >
                            Mark Returned
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openIssueModal(book)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-md transition-colors"
                        >
                          Issue Book
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add Library Book Modal with Book Image Upload */}
      {showAddBook && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-book-title"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 shadow-xl p-6 my-4">
            <div className="flex items-center justify-between mb-4">
              <h3 id="add-book-title" className="text-base font-semibold text-slate-900">
                Add Library Book
              </h3>
              <button
                type="button"
                onClick={() => setShowAddBook(false)}
                aria-label="Close modal"
                className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateBook} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Book Cover Image
                </label>
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/jpg"
                  onChange={(e) => handleCoverSelect(e.target.files?.[0])}
                  className="hidden"
                />
                <div className="flex items-center gap-3.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                  {coverImageUrl ? (
                    <img
                      src={coverImageUrl}
                      alt="Book cover preview"
                      className="h-14 w-11 rounded-md object-cover border border-slate-200 bg-white shrink-0"
                    />
                  ) : (
                    <div className="h-14 w-11 rounded-md bg-[#EAF3FF] text-[#1D599F] flex items-center justify-center shrink-0">
                      <Camera className="w-5 h-5" aria-hidden="true" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => coverInputRef.current?.click()}
                        className="px-3 py-1.5 text-xs font-semibold text-[#083463] bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors"
                      >
                        {coverImageUrl ? 'Change Image' : 'Upload Book Image'}
                      </button>
                      {coverImageUrl && (
                        <button
                          type="button"
                          onClick={() => setCoverImageUrl('')}
                          className="text-xs font-medium text-[#DC2626] hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      PNG, JPG or JPEG (Max 2MB, optional)
                    </p>
                  </div>
                </div>
                {coverError && (
                  <p className="mt-1 text-xs font-medium text-[#DC2626]">{coverError}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Book Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Physics for Matriculation"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Author *</label>
                  <input
                    type="text"
                    required
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    placeholder="Author name"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <input
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ISBN</label>
                  <input
                    type="text"
                    value={isbn}
                    onChange={(e) => setIsbn(e.target.value)}
                    placeholder="Optional ISBN"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Copies</label>
                  <input
                    type="number"
                    min={1}
                    value={copiesTotal}
                    onChange={(e) => setCopiesTotal(Number(e.target.value) || 1)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddBook(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg"
                >
                  Save Book
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Issue Book to Student Modal */}
      {showIssueModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="issue-book-title"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 shadow-xl p-6 my-4">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 id="issue-book-title" className="text-base font-semibold text-slate-900">
                  Issue Book &amp; Save Student Details
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Record the book and details of the student borrowing it.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIssueModal(false)}
                aria-label="Close modal"
                className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmIssue} className="space-y-3.5">
              {availableBooks.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Select Book
                  </label>
                  <select
                    value={issueBookId}
                    onChange={(e) => setIssueBookId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {availableBooks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.title} ({b.copiesAvailable} available)
                      </option>
                    ))}
                    <option value="manual">+ Enter another book title manually</option>
                  </select>
                </div>
              )}

              {(availableBooks.length === 0 || issueBookId === 'manual') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Book Title *
                    </label>
                    <input
                      type="text"
                      required
                      value={manualBookTitle}
                      onChange={(e) => setManualBookTitle(e.target.value)}
                      placeholder="e.g. Urdu Class 9"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Author
                    </label>
                    <input
                      type="text"
                      value={manualBookAuthor}
                      onChange={(e) => setManualBookAuthor(e.target.value)}
                      placeholder="Author (optional)"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}

              {students.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Select Enrolled Student (auto-fills details)
                  </label>
                  <select
                    value={selectedStudentId}
                    onChange={(e) => handleSelectRosterStudent(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">-- Choose student or enter manually below --</option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.rollNo} · {s.grade})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Student Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={borrowerName}
                    onChange={(e) => setBorrowerName(e.target.value)}
                    placeholder="e.g. Ahmed Raza"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Roll No</label>
                  <input
                    type="text"
                    value={borrowerRollNo}
                    onChange={(e) => setBorrowerRollNo(e.target.value)}
                    placeholder="FSD-1001"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Class / Section
                  </label>
                  <input
                    type="text"
                    value={borrowerGrade}
                    onChange={(e) => setBorrowerGrade(e.target.value)}
                    placeholder="e.g. Grade 10 - A"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Phone (+92)
                  </label>
                  <input
                    type="tel"
                    value={borrowerPhone}
                    onChange={(e) => setBorrowerPhone(e.target.value)}
                    placeholder="+92 300 1234567"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Issue Date</label>
                  <input
                    type="date"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Return Due Date
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Remarks / Condition Notes
                </label>
                <input
                  type="text"
                  value={issueNotes}
                  onChange={(e) => setIssueNotes(e.target.value)}
                  placeholder="Optional note (e.g. New copy, exam prep)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowIssueModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg"
                >
                  Save Issued Details
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Issued Student Details Modal */}
      {detailBook && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="borrower-detail-title"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 shadow-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {detailBook.coverImageUrl ? (
                  <img
                    src={detailBook.coverImageUrl}
                    alt={detailBook.title}
                    className="h-14 w-11 rounded-md object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="h-14 w-11 rounded-md bg-[#EAF3FF] text-[#1D599F] flex items-center justify-center shrink-0">
                    <BookOpen className="w-5 h-5" aria-hidden="true" />
                  </div>
                )}
                <div className="min-w-0">
                  <h3 id="borrower-detail-title" className="text-base font-semibold text-slate-900 truncate">
                    {detailBook.title}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {detailBook.author} · ISBN {detailBook.isbn}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailBook(null)}
                aria-label="Close student details"
                className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-[#F8FBFF] p-4 space-y-2.5 text-xs">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1D599F]">
                Issued Student Details
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="text-slate-500 block">Student Name</span>
                  <span className="font-semibold text-slate-900 text-sm">
                    {detailBook.issueDetails?.studentName || detailBook.issuedTo}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Roll Number</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {detailBook.issueDetails?.rollNo || 'Not specified'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Class / Section</span>
                  <span className="font-medium text-slate-800">
                    {detailBook.issueDetails?.gradeSection || 'Not specified'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Contact Phone</span>
                  <span className="inline-flex items-center gap-1 font-medium text-slate-800 tabular-nums">
                    <Phone className="w-3 h-3 text-slate-400" aria-hidden="true" />
                    {detailBook.issueDetails?.phone || 'Not specified'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Issue Date</span>
                  <span className="inline-flex items-center gap-1 font-medium text-slate-800 tabular-nums">
                    <Calendar className="w-3 h-3 text-slate-400" aria-hidden="true" />
                    {detailBook.issueDetails?.issueDate || 'Today'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Return Due Date</span>
                  <span className="font-semibold text-[#D97706] tabular-nums">
                    {detailBook.issueDetails?.dueDate || '14 Days'}
                  </span>
                </div>
              </div>
              {detailBook.issueDetails?.notes && (
                <div className="pt-2 border-t border-slate-200/70">
                  <span className="text-slate-500 block">Remarks</span>
                  <span className="text-slate-700">{detailBook.issueDetails.notes}</span>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2">
              {canManage && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleIssue(detailBook.id);
                    onNotify('success', `"${detailBook.title}" marked returned.`);
                    setDetailBook(null);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-lg"
                >
                  Mark Returned
                </button>
              )}
              <button
                type="button"
                onClick={() => setDetailBook(null)}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface ReportsViewProps {
  students: StudentRecord[];
  teacherSalaries: TeacherSalaryRecord[];
  totalStudents: number;
  totalTeachers: number;
  attendanceRate: number;
  collectedFees: number;
  pendingFees: number;
  overdueFees: number;
  totalFees: number;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function ReportsView({
  students,
  teacherSalaries,
  totalStudents,
  totalTeachers,
  attendanceRate,
  collectedFees,
  pendingFees,
  overdueFees,
  totalFees,
  onNotify,
}: ReportsViewProps) {
  const handleExportStudents = () => {
    exportToExcelCSV(
      'fsd-students-roster.csv',
      ['Roll No', 'Name', 'Grade', 'Section', 'Guardian', 'Phone', 'Address', 'Attendance %', 'Fee Status'],
      students.map((s) => [
        s.rollNo,
        s.name,
        s.grade,
        s.section,
        s.guardian,
        s.phone,
        s.address,
        `${s.attendancePct}%`,
        s.feeStatus,
      ])
    );
    onNotify('success', 'Student roster exported to Excel CSV.');
  };

  const handleExportFinancials = () => {
    exportToExcelCSV(
      'fsd-fee-summary.csv',
      ['Category', 'Amount (PKR)'],
      [
        ['Collected', collectedFees],
        ['Pending', pendingFees],
        ['Overdue', overdueFees],
        ['Total Billed', totalFees],
      ]
    );
    onNotify('success', 'Financial reconciliation report exported to Excel CSV.');
  };

  const handleExportPayroll = () => {
    exportToExcelCSV(
      'fsd-teacher-payroll.csv',
      ['Teacher', 'Month', 'Basic (Rs)', 'Allowance (Rs)', 'Deduction (Rs)', 'Net (Rs)', 'Status'],
      teacherSalaries.map((sal) => [
        sal.teacherName,
        sal.month,
        sal.basicSalary,
        sal.allowance,
        sal.deduction,
        sal.netSalary,
        sal.status,
      ])
    );
    onNotify('success', 'Teacher payroll report exported to Excel CSV.');
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200/80 bg-white p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Administrative Reports</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Export live Pakistani school enrollment, attendance compliance, payroll, and PKR fee reconciliation.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg print:hidden"
          >
            <Printer className="w-3.5 h-3.5" />
            Export PDF Summary
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-200/80 p-4 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Enrollment &amp; Faculty</p>
              <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                {formatCount(totalStudents)} Students · {formatCount(totalTeachers)} Teachers
              </p>
              <p className="mt-1 text-xs text-slate-600 tabular-nums">
                Student-to-teacher ratio: {Math.round(totalStudents / Math.max(1, totalTeachers))}:1
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportStudents}
              className="mt-4 inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-lg transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Export Students (Excel)
            </button>
          </div>

          <div className="rounded-xl border border-slate-200/80 p-4 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Fee Reconciliation (PKR)</p>
              <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                {formatPKR(collectedFees)} Collected
              </p>
              <p className="mt-1 text-xs text-slate-600 tabular-nums">
                Pending/Overdue: {formatPKR(pendingFees + overdueFees)} (
                {Math.round(((pendingFees + overdueFees) / Math.max(1, totalFees)) * 100)}%)
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportFinancials}
              className="mt-4 inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-lg transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Export Fee Ledger (Excel)
            </button>
          </div>

          <div className="rounded-xl border border-slate-200/80 p-4 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">Attendance &amp; Payroll</p>
              <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                {attendanceRate}% Campus Average
              </p>
              <p className="mt-1 text-xs text-slate-600">
                {teacherSalaries.length} faculty payroll records ready for export.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportPayroll}
              className="mt-4 inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-lg transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Export Payroll (Excel)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface SettingsViewProps {
  settings: SchoolSettings;
  onUpdateSettings: (next: Partial<SchoolSettings>) => void;
  onClearAllData: () => void;
  onLoadDemoData: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function SettingsView({
  settings,
  onUpdateSettings,
  onClearAllData,
  onLoadDemoData,
  onNotify,
}: SettingsViewProps) {
  const [form, setForm] = useState(settings);
  const [confirmClear, setConfirmClear] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.schoolName.trim() || !form.address.trim()) {
      onNotify('error', 'School name and campus address are required.');
      return;
    }
    if (isCoordinateString(form.address)) {
      onNotify('error', 'Address must be readable (e.g. Faisalabad, Punjab), not coordinates.');
      return;
    }
    if (!validateEmail(form.contactEmail)) {
      onNotify('error', 'Please enter a valid admin email address.');
      return;
    }
    const phoneCheck = validatePakistaniPhone(form.contactPhone);
    if (!phoneCheck.valid) {
      onNotify('error', phoneCheck.message || 'Invalid Pakistani phone number.');
      return;
    }

    onUpdateSettings({
      ...form,
      schoolName: form.schoolName.trim(),
      contactPhone: phoneCheck.formatted,
      address: form.address.trim(),
    });
    onNotify('success', 'Institution settings saved successfully.');
  };

  return (
    <div className="max-w-3xl space-y-5">
      <div className="rounded-xl border border-slate-200/80 bg-white p-6">
        <div className="flex items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Institution Settings</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Configure your school name, Faisalabad campus contact info, and attendance threshold.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">School Name *</label>
              <input
                type="text"
                required
                value={form.schoolName}
                onChange={(e) => setForm({ ...form, schoolName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Academic Year</label>
              <input
                type="text"
                value={form.academicYear}
                onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Principal Name</label>
              <input
                type="text"
                value={form.principalName}
                onChange={(e) => setForm({ ...form, principalName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Min. Attendance Alert (%)
              </label>
              <input
                type="number"
                min={50}
                max={100}
                value={form.attendanceThreshold}
                onChange={(e) =>
                  setForm({ ...form, attendanceThreshold: Number(e.target.value) || 85 })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Admin Email *</label>
              <input
                type="email"
                required
                value={form.contactEmail}
                onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Office Phone (+92) *
              </label>
              <input
                type="text"
                required
                value={form.contactPhone}
                onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Campus Address *</label>
            <input
              type="text"
              required
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="e.g. People's Colony No. 1, Faisalabad, Punjab"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="pt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#DC2626] bg-red-50 hover:bg-red-100 rounded-lg transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Clear All Data
              </button>
              <button
                type="button"
                onClick={() => {
                  onLoadDemoData();
                  onNotify('success', 'Loaded 60 Faisalabad students, 12 teachers & full demo data.');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-lg transition-colors"
              >
                <Database className="w-3.5 h-3.5" />
                Load Demo Data
              </button>
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg transition-colors"
            >
              Save Settings
            </button>
          </div>
        </form>
      </div>

      <ConfirmDialog
        open={confirmClear}
        title="Clear All School Data"
        description="This will remove all students, teachers, attendance registers, fee challans, exams, and library records so you can test empty states or start fresh. You can restore sample data anytime."
        confirmLabel="Clear All Data"
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          onClearAllData();
          setConfirmClear(false);
          onNotify('info', 'All school records cleared. Empty states are now active.');
        }}
      />
    </div>
  );
}
