'use client';

import { useMemo, useState } from 'react';
import { Banknote, CheckCircle2, Download, Plus, Search, Trash2, Wallet } from 'lucide-react';
import { formatPKR } from '../data/initialSchoolData';
import type { TeacherRecord, TeacherSalaryRecord } from '../types/school';
import { getKarachiMonthYear } from '../utils/dateKarachi';
import { ConfirmDialog } from './ConfirmDialog';
import { exportToExcelCSV } from './Printables';

interface AdminPayrollViewProps {
  teachers: TeacherRecord[];
  teacherSalaries: TeacherSalaryRecord[];
  onAddSalary: (payload: Omit<TeacherSalaryRecord, 'id' | 'netSalary'>) => void;
  onUpdateSalary: (
    salaryId: string,
    patch: Partial<
      Pick<
        TeacherSalaryRecord,
        | 'teacherId'
        | 'teacherName'
        | 'month'
        | 'basicSalary'
        | 'allowance'
        | 'deduction'
        | 'status'
        | 'paidDate'
      >
    >
  ) => void;
  onMarkSalaryPaid: (salaryId: string) => void;
  onDeleteSalary: (salaryId: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function AdminPayrollView({
  teachers,
  teacherSalaries,
  onAddSalary,
  onUpdateSalary,
  onMarkSalaryPaid,
  onDeleteSalary,
  onNotify,
}: AdminPayrollViewProps) {
  const { monthLabel } = getKarachiMonthYear();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Paid' | 'Pending'>('all');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('');
  const [salaryMonth, setSalaryMonth] = useState(monthLabel);
  const [basicInput, setBasicInput] = useState('');
  const [allowanceInput, setAllowanceInput] = useState('0');
  const [deductionInput, setDeductionInput] = useState('0');
  const [statusInput, setStatusInput] = useState<'Pending' | 'Paid'>('Pending');
  const [deleteTarget, setDeleteTarget] = useState<TeacherSalaryRecord | null>(null);

  const summary = useMemo(() => {
    let totalNet = 0;
    let totalPaid = 0;
    let totalPending = 0;
    for (const sal of teacherSalaries) {
      totalNet += sal.netSalary;
      if (sal.status === 'Paid') totalPaid += sal.netSalary;
      else totalPending += sal.netSalary;
    }
    return { totalNet, totalPaid, totalPending };
  }, [teacherSalaries]);

  const filteredSalaries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teacherSalaries.filter((sal) => {
      const matchesStatus = statusFilter === 'all' || sal.status === statusFilter;
      const matchesQuery =
        !q ||
        sal.teacherName.toLowerCase().includes(q) ||
        sal.month.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [teacherSalaries, search, statusFilter]);

  const handleTeacherChange = (tid: string) => {
    setSelectedTeacherId(tid);
    const found = teachers.find((t) => t.id === tid);
    if (found) {
      setBasicInput(String(found.monthlySalary));
    }
  };

  const handleCreateSalarySlip = (e: React.FormEvent) => {
    e.preventDefault();
    const chosenTeacher = teachers.find((t) => t.id === selectedTeacherId) ?? teachers[0];
    if (!chosenTeacher) {
      onNotify('error', 'Please add at least one teacher in Faculty first.');
      return;
    }
    const basicSalary = Math.max(0, Number(basicInput || chosenTeacher.monthlySalary) || 0);
    const allowance = Math.max(0, Number(allowanceInput) || 0);
    const deduction = Math.max(0, Number(deductionInput) || 0);
    if (!salaryMonth.trim()) {
      onNotify('error', 'Please enter salary month.');
      return;
    }

    onAddSalary({
      teacherId: chosenTeacher.id,
      teacherName: chosenTeacher.name,
      month: salaryMonth.trim(),
      basicSalary,
      allowance,
      deduction,
      status: statusInput,
    });
    setAllowanceInput('0');
    setDeductionInput('0');
    onNotify('success', `Salary slip saved for ${chosenTeacher.name} (${salaryMonth.trim()}).`);
  };

  const handleExportCsv = () => {
    exportToExcelCSV(
      'fsd-faculty-payroll.csv',
      ['Teacher', 'Month', 'Basic (PKR)', 'Allowance (PKR)', 'Deduction (PKR)', 'Net Salary (PKR)', 'Status', 'Paid Date'],
      filteredSalaries.map((sal) => [
        sal.teacherName,
        sal.month,
        sal.basicSalary,
        sal.allowance,
        sal.deduction,
        sal.netSalary,
        sal.status,
        sal.paidDate || '—',
      ])
    );
    onNotify('success', 'Faculty payroll exported to Excel CSV.');
  };

  return (
    <div className="space-y-5">
      {/* Payroll KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Payroll Billed</p>
          <p className="mt-1 text-2xl font-bold text-[#083463] tabular-nums">
            {formatPKR(summary.totalNet)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Paid Out</p>
          <p className="mt-1 text-2xl font-bold text-[#16A34A] tabular-nums">
            {formatPKR(summary.totalPaid)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Pending Salaries</p>
          <p className="mt-1 text-2xl font-bold text-[#D97706] tabular-nums">
            {formatPKR(summary.totalPending)}
          </p>
        </div>
      </div>

      {/* Add Salary Slip Form */}
      <section className="rounded-xl border border-slate-200/80 bg-white p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Issue Teacher Salary Slip</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Generate monthly PKR salary slips with allowances, deductions, and payment status.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3.5 py-2 text-xs font-semibold text-[#083463] whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export Payroll CSV
          </button>
        </div>

        <form onSubmit={handleCreateSalarySlip} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-slate-700 mb-1">Teacher</label>
            <select
              value={selectedTeacherId || teachers[0]?.id || ''}
              onChange={(e) => handleTeacherChange(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            >
              {teachers.length === 0 ? (
                <option value="">No teachers added yet</option>
              ) : (
                teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({formatPKR(t.monthlySalary)})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Month</label>
            <input
              type="text"
              required
              value={salaryMonth}
              onChange={(e) => setSalaryMonth(e.target.value)}
              placeholder="Feb 2025"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Basic (PKR)</label>
            <input
              type="number"
              min={0}
              value={
                basicInput ||
                String((teachers.find((t) => t.id === selectedTeacherId) ?? teachers[0])?.monthlySalary ?? 0)
              }
              onChange={(e) => setBasicInput(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 tabular-nums"
            />
          </div>

          <div className="sm:col-span-1">
            <label className="block text-xs font-medium text-slate-700 mb-1">Bonus</label>
            <input
              type="number"
              min={0}
              value={allowanceInput}
              onChange={(e) => setAllowanceInput(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-900 tabular-nums"
            />
          </div>

          <div className="sm:col-span-1">
            <label className="block text-xs font-medium text-slate-700 mb-1">Deduct</label>
            <input
              type="number"
              min={0}
              value={deductionInput}
              onChange={(e) => setDeductionInput(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-900 tabular-nums"
            />
          </div>

          <div className="sm:col-span-1">
            <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
            <select
              value={statusInput}
              onChange={(e) => setStatusInput(e.target.value as 'Pending' | 'Paid')}
              className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs text-slate-900"
            >
              <option value="Pending">Pending</option>
              <option value="Paid">Paid</option>
            </select>
          </div>

          <div className="sm:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={teachers.length === 0}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#083463] hover:bg-[#0D4480] disabled:opacity-50 px-3 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Save Slip
            </button>
          </div>
        </form>
      </section>

      {/* Salary Records Ledger */}
      <section className="rounded-xl border border-slate-200/80 bg-white p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-xs">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search teacher or month..."
              className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-1.5 text-xs text-slate-900 focus:border-[#1D599F] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'Pending', 'Paid'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {filteredSalaries.length === 0 ? (
          <div className="py-12 text-center">
            <Wallet className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-700">No salary records found</p>
            <p className="mt-1 text-xs text-slate-500">
              Add a teacher or issue a salary slip above to manage monthly payroll.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 pr-4">Teacher</th>
                  <th className="py-2.5 px-4">Month</th>
                  <th className="py-2.5 px-4">Basic</th>
                  <th className="py-2.5 px-4">Allowance</th>
                  <th className="py-2.5 px-4">Deduction</th>
                  <th className="py-2.5 px-4">Net Salary</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 pl-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredSalaries.map((sal) => (
                  <tr key={sal.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-4 font-semibold text-slate-900 whitespace-nowrap">
                      {sal.teacherName}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">{sal.month}</td>
                    <td className="py-2.5 px-4 text-slate-700 tabular-nums whitespace-nowrap">
                      {formatPKR(sal.basicSalary)}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 tabular-nums whitespace-nowrap">
                      {formatPKR(sal.allowance)}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 tabular-nums whitespace-nowrap">
                      {formatPKR(sal.deduction)}
                    </td>
                    <td className="py-2.5 px-4 font-bold text-[#083463] tabular-nums whitespace-nowrap">
                      {formatPKR(sal.netSalary)}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          sal.status === 'Paid' ? 'text-[#16A34A]' : 'text-[#D97706]'
                        }`}
                      >
                        {sal.status}
                        {sal.paidDate ? ` · ${sal.paidDate}` : ''}
                      </span>
                    </td>
                    <td className="py-2.5 pl-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {sal.status === 'Pending' ? (
                          <button
                            type="button"
                            onClick={() => {
                              onMarkSalaryPaid(sal.id);
                              onNotify('success', `Marked ${sal.teacherName} (${sal.month}) Paid.`);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#EAF3FF] hover:bg-[#D7E9FF] px-2.5 py-1 text-xs font-semibold text-[#083463]"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Mark Paid
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateSalary(sal.id, { status: 'Pending' });
                              onNotify('info', `Reverted ${sal.teacherName} (${sal.month}) to Pending.`);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                          >
                            <Banknote className="w-3.5 h-3.5" aria-hidden="true" />
                            Set Pending
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(sal)}
                          aria-label={`Delete salary slip for ${sal.teacherName}`}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#DC2626] hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Salary Slip"
        description={
          deleteTarget
            ? `Delete ${deleteTarget.month} salary slip for ${deleteTarget.teacherName}?`
            : ''
        }
        confirmLabel="Delete Slip"
        onConfirm={() => {
          if (deleteTarget) {
            onDeleteSalary(deleteTarget.id);
            onNotify('info', `Removed salary slip for ${deleteTarget.teacherName}.`);
            setDeleteTarget(null);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
