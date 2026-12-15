'use client';

import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Camera,
  Download,
  Eye,
  Plus,
  Printer,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  formatCount,
  formatPKR,
  isCoordinateString,
  validateEmail,
  validatePakistaniPhone,
} from '../data/initialSchoolData';
import type {
  StudentRecord,
  TeacherRecord,
  UserRole,
} from '../types/school';
import {
  getKarachiMonthYear,
  MONTH_NAMES,
} from '../utils/dateKarachi';
import { ConfirmDialog } from './ConfirmDialog';
import { exportToExcelCSV } from './Printables';

interface StudentsViewProps {
  students: StudentRecord[];
  totalStudents: number;
  schoolName?: string;
  userRole: UserRole;
  onAddStudent: (student: Omit<StudentRecord, 'id'>) => void;
  onDeleteStudent: (id: string) => void;
  onSelectStudent: (id: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function StudentsView({
  students,
  totalStudents,
  schoolName = 'Fsd Public School',
  userRole,
  onAddStudent,
  onDeleteStudent,
  onSelectStudent,
  onNotify,
}: StudentsViewProps) {
  const [query, setQuery] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('All');
  const [gradeFilter, setGradeFilter] = useState('All');
  const [sortBy, setSortBy] = useState<'rollNo' | 'name' | 'attendancePct'>('rollNo');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [showAddModal, setShowAddModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StudentRecord | null>(null);

  const [name, setName] = useState('');
  const [rollNo, setRollNo] = useState('');
  const [studentSchoolName, setStudentSchoolName] = useState(schoolName);
  const [grade, setGrade] = useState('Grade 10');
  const [section, setSection] = useState('A');
  const [guardian, setGuardian] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState("People's Colony No. 1, Faisalabad, Punjab");
  const [feeStatus, setFeeStatus] = useState<'Paid' | 'Pending' | 'Overdue'>('Paid');
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoError, setPhotoError] = useState('');
  const photoInputRef = useRef<HTMLInputElement>(null);

  const canModify = userRole === 'admin';

  const handlePhotoChange = (file: File | undefined) => {
    if (!file) return;
    setPhotoError('');
    if (!['image/png', 'image/jpeg', 'image/jpg'].includes(file.type)) {
      setPhotoError('Please choose a PNG, JPG, or JPEG image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setPhotoError('Image size must be 2MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const schoolOptions = useMemo(() => {
    const unique = Array.from(
      new Set(students.map((s) => (s.schoolName || schoolName).trim()).filter(Boolean))
    );
    unique.sort((a, b) => a.localeCompare(b));
    return ['All', ...unique];
  }, [students, schoolName]);

  const grades = useMemo(() => {
    const unique = Array.from(new Set(students.map((s) => s.grade)));
    unique.sort((a, b) => {
      const na = Number(a.replace(/\D/g, '')) || 0;
      const nb = Number(b.replace(/\D/g, '')) || 0;
      return na - nb;
    });
    return ['All', ...unique];
  }, [students]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = students.filter((s) => {
      const resolvedSchool = (s.schoolName || schoolName).trim();
      const matchesSchool = schoolFilter === 'All' || resolvedSchool === schoolFilter;
      const matchesGrade = gradeFilter === 'All' || s.grade === gradeFilter;
      const matchesQuery =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.rollNo.toLowerCase().includes(q) ||
        s.guardian.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        resolvedSchool.toLowerCase().includes(q);
      return matchesSchool && matchesGrade && matchesQuery;
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'attendancePct') {
        cmp = a.attendancePct - b.attendancePct;
      } else if (sortBy === 'name') {
        cmp = a.name.localeCompare(b.name);
      } else {
        cmp = a.rollNo.localeCompare(b.rollNo);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [students, query, schoolFilter, gradeFilter, sortBy, sortDir, schoolName]);

  const toggleSort = (field: 'rollNo' | 'name' | 'attendancePct') => {
    if (sortBy === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir('asc');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !guardian.trim() || !address.trim()) {
      onNotify('error', 'Student name, guardian name, and address are required.');
      return;
    }
    if (isCoordinateString(address)) {
      onNotify('error', 'Please enter a readable Faisalabad street/colony address.');
      return;
    }
    const phoneCheck = validatePakistaniPhone(phone);
    if (!phoneCheck.valid) {
      onNotify('error', phoneCheck.message || 'Invalid Pakistani phone number.');
      return;
    }

    const targetSchoolName = studentSchoolName.trim() || schoolName;
    const trimmedRoll = rollNo.trim();
    if (
      trimmedRoll &&
      students.some(
        (s) =>
          (s.schoolName || schoolName).trim().toLowerCase() === targetSchoolName.toLowerCase() &&
          s.rollNo.toLowerCase() === trimmedRoll.toLowerCase()
      )
    ) {
      onNotify('error', `Roll number ${trimmedRoll} is already assigned to another student in ${targetSchoolName}.`);
      return;
    }

    const autoRoll = `FSD-${1001 + students.length}`;
    const finalRoll = trimmedRoll || autoRoll;

    onAddStudent({
      rollNo: finalRoll,
      name: name.trim(),
      schoolName: targetSchoolName,
      grade,
      section,
      guardian: guardian.trim(),
      phone: phoneCheck.formatted,
      address: address.trim(),
      attendancePct: 0,
      feeStatus,
      status: 'Active',
      photoUrl: photoUrl || undefined,
    });
    setName('');
    setRollNo('');
    setStudentSchoolName(schoolName);
    setGuardian('');
    setPhone('');
    setAddress("People's Colony No. 1, Faisalabad, Punjab");
    setPhotoUrl('');
    setPhotoError('');
    setShowAddModal(false);
    onNotify('success', `${name.trim()} enrolled successfully (${finalRoll}).`);
  };

  const handleExportExcel = () => {
    exportToExcelCSV(
      'fsd-students-roster.csv',
      ['Roll No', 'Name', 'School Name', 'Grade', 'Section', 'Guardian', 'Phone', 'Address', 'Attendance %', 'Fee Status'],
      filtered.map((s) => [
        s.rollNo,
        s.name,
        s.schoolName || schoolName,
        s.grade,
        s.section,
        s.guardian,
        s.phone,
        s.address,
        `${s.attendancePct}%`,
        s.feeStatus,
      ])
    );
    onNotify('success', `Exported ${filtered.length} student records to Excel CSV.`);
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200/80 bg-white p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Student Directory</h2>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {schoolOptions.length > 2 && schoolFilter === 'All' ? 'All Schools' : schoolFilter !== 'All' ? schoolFilter : schoolName} · {formatCount(totalStudents)} enrolled across Grades 1–10 · Showing {filtered.length} records
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={handleExportExcel}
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
            {canModify && (
              <button
                type="button"
                onClick={() => {
                  setStudentSchoolName(schoolName);
                  setShowAddModal(true);
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#083463] rounded-lg hover:bg-[#0D4480] transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Add Student
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 print:hidden">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, roll no, school, guardian, or phone"
              className="w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-9 pr-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {schoolOptions.length > 2 && (
              <select
                aria-label="Filter by school"
                value={schoolFilter}
                onChange={(e) => setSchoolFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#083463] focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
              >
                {schoolOptions.map((sch) => (
                  <option key={sch} value={sch}>
                    {sch === 'All' ? 'All Schools' : sch}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Filter by grade"
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
            >
              {grades.map((g) => (
                <option key={g} value={g}>
                  {g === 'All' ? 'All Classes' : g}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => toggleSort('name')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
              Name ({sortBy === 'name' ? sortDir.toUpperCase() : 'A–Z'})
            </button>
            <button
              type="button"
              onClick={() => toggleSort('attendancePct')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
              Attendance %
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-12 text-center">
            <Users className="w-9 h-9 text-slate-300 mx-auto" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-700">
              {students.length === 0 ? 'No students enrolled yet' : 'No matching students found'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {students.length === 0
                ? 'Enroll your first student to begin tracking attendance and fees.'
                : 'Try clearing your search or grade filter.'}
            </p>
            {canModify && students.length === 0 && (
              <button
                type="button"
                onClick={() => {
                  setStudentSchoolName(schoolName);
                  setShowAddModal(true);
                }}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Add First Student
              </button>
            )}
          </div>
        ) : (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 pr-4">
                    <button
                      type="button"
                      onClick={() => toggleSort('rollNo')}
                      className="inline-flex items-center gap-1 hover:text-slate-800"
                    >
                      Roll No
                    </button>
                  </th>
                  <th className="py-2.5 px-4">Student Name</th>
                  <th className="py-2.5 px-4">School Name</th>
                  <th className="py-2.5 px-4">Class</th>
                  <th className="py-2.5 px-4">Guardian &amp; Phone</th>
                  <th className="py-2.5 px-4 text-right">Attendance</th>
                  <th className="py-2.5 px-4">Fee Status</th>
                  <th className="py-2.5 pl-4 text-right print:hidden">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((student) => (
                  <tr key={student.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 pr-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {student.rollNo}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectStudent(student.id)}
                        className="flex items-center gap-2.5 text-left hover:text-[#083463]"
                      >
                        {student.photoUrl ? (
                          <img
                            src={student.photoUrl}
                            alt={student.name}
                            className="h-8 w-8 rounded-full object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <span
                            className="h-8 w-8 rounded-full bg-[#EAF3FF] text-[#083463] text-xs font-bold flex items-center justify-center shrink-0"
                            aria-hidden="true"
                          >
                            {student.name
                              .split(' ')
                              .map((part) => part[0])
                              .join('')
                              .slice(0, 2)
                              .toUpperCase()}
                          </span>
                        )}
                        <span className="hover:underline">{student.name}</span>
                      </button>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#EAF3FF] text-[#083463] text-xs font-semibold">
                        {student.schoolName || schoolName}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {student.grade} · {student.section}
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      <div>{student.guardian}</div>
                      <div className="text-xs text-slate-400 tabular-nums">{student.phone}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-slate-800 tabular-nums">
                      {student.attendancePct}%
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          student.feeStatus === 'Paid'
                            ? 'text-[#16A34A]'
                            : student.feeStatus === 'Overdue'
                            ? 'text-[#DC2626]'
                            : 'text-[#D97706]'
                        }`}
                      >
                        {student.feeStatus}
                      </span>
                    </td>
                    <td className="py-3 pl-4 text-right whitespace-nowrap print:hidden">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onSelectStudent(student.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#083463] bg-[#EAF3FF] hover:bg-[#D7E9FF] rounded-md transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Profile
                        </button>
                        {canModify && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(student)}
                            aria-label={`Remove ${student.name}`}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-[#DC2626] hover:bg-red-50 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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

      {/* Add Student Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-student-title"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 shadow-xl p-6 my-4">
            <div className="flex items-center justify-between mb-4">
              <h3 id="add-student-title" className="text-base font-semibold text-slate-900">
                Enroll New Student
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close modal"
                className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Student Photo
                </label>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/jpg"
                  onChange={(e) => handlePhotoChange(e.target.files?.[0])}
                  className="hidden"
                />
                <div className="flex items-center gap-3.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                  {photoUrl ? (
                    <img
                      src={photoUrl}
                      alt="Student preview"
                      className="h-12 w-12 rounded-full object-cover border border-slate-200 bg-white shrink-0"
                    />
                  ) : (
                    <div className="h-12 w-12 rounded-full bg-[#EAF3FF] text-[#1D599F] flex items-center justify-center shrink-0">
                      <Camera className="w-5 h-5" aria-hidden="true" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => photoInputRef.current?.click()}
                        className="px-3 py-1.5 text-xs font-semibold text-[#083463] bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors"
                      >
                        {photoUrl ? 'Change Photo' : 'Upload Image'}
                      </button>
                      {photoUrl && (
                        <button
                          type="button"
                          onClick={() => setPhotoUrl('')}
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
                {photoError && (
                  <p className="mt-1 text-xs font-medium text-[#DC2626]">{photoError}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Ahmed Raza"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Roll Number
                  </label>
                  <input
                    type="text"
                    value={rollNo}
                    onChange={(e) => setRollNo(e.target.value)}
                    placeholder={`FSD-${1001 + students.length}`}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">School Name</label>
                <input
                  type="text"
                  value={studentSchoolName}
                  onChange={(e) => setStudentSchoolName(e.target.value)}
                  placeholder={schoolName}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Grade</label>
                  <select
                    value={grade}
                    onChange={(e) => setGrade(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  >
                    {Array.from({ length: 10 }, (_, i) => `Grade ${i + 1}`).map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Section</label>
                  <select
                    value={section}
                    onChange={(e) => setSection(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  >
                    {['A', 'B', 'C'].map((sec) => (
                      <option key={sec} value={sec}>
                        Section {sec}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Guardian Name *</label>
                <input
                  type="text"
                  required
                  value={guardian}
                  onChange={(e) => setGuardian(e.target.value)}
                  placeholder="e.g. Muhammad Raza"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Contact Phone (+92) *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+92 300 1234567"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Fee Status</label>
                  <select
                    value={feeStatus}
                    onChange={(e) => setFeeStatus(e.target.value as 'Paid' | 'Pending' | 'Overdue')}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  >
                    <option value="Paid">Paid</option>
                    <option value="Pending">Pending</option>
                    <option value="Overdue">Overdue</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Residential Address *
                </label>
                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="e.g. Madina Town, Faisalabad, Punjab"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg"
                >
                  Save Student
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Student Record"
        description={`Are you sure you want to remove ${deleteTarget?.name} (${deleteTarget?.rollNo}) from the school roster?`}
        confirmLabel="Remove Student"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onDeleteStudent(deleteTarget.id);
            onNotify('success', `${deleteTarget.name} removed from directory.`);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}

interface TeachersViewProps {
  teachers: TeacherRecord[];
  totalTeachers: number;
  schoolName?: string;
  userRole: UserRole;
  onAddTeacher: (
    teacher: Omit<TeacherRecord, 'id'>,
    salaryOpts?: { month?: string; allowance?: number; deduction?: number }
  ) => void;
  onDeleteTeacher: (id: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function TeachersView({
  teachers,
  totalTeachers,
  schoolName = 'Fsd Public School',
  userRole,
  onAddTeacher,
  onDeleteTeacher,
  onNotify,
}: TeachersViewProps) {
  const currentMY = getKarachiMonthYear();
  const [query, setQuery] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('All');
  const [deptFilter, setDeptFilter] = useState('All');
  const [sortBy, setSortBy] = useState<'name' | 'subject' | 'salary'>('name');
  const [showAddModal, setShowAddModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TeacherRecord | null>(null);

  const [name, setName] = useState('');
  const [teacherSchoolName, setTeacherSchoolName] = useState(schoolName);
  const [designation, setDesignation] = useState('');
  const [subject, setSubject] = useState('');
  const [department, setDepartment] = useState('Science');
  const [classesAssigned, setClassesAssigned] = useState('Grades 9–10');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [monthlySalary, setMonthlySalary] = useState(55000);
  const [initialAllowance, setInitialAllowance] = useState(0);
  const [initialDeduction, setInitialDeduction] = useState(0);
  const [initialSalaryMonth, setInitialSalaryMonth] = useState<string>(MONTH_NAMES[currentMY.month - 1]);
  const [initialSalaryYear, setInitialSalaryYear] = useState<number>(currentMY.year);
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoError, setPhotoError] = useState('');
  const photoInputRef = useRef<HTMLInputElement>(null);

  const canModify = userRole === 'admin';

  const handlePhotoChange = (file: File | undefined) => {
    if (!file) return;
    setPhotoError('');
    if (!['image/png', 'image/jpeg', 'image/jpg'].includes(file.type)) {
      setPhotoError('Please choose a PNG, JPG, or JPEG image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setPhotoError('Image size must be 2MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const schoolOptions = useMemo(() => {
    const unique = Array.from(
      new Set(teachers.map((t) => (t.schoolName || schoolName).trim()).filter(Boolean))
    );
    unique.sort((a, b) => a.localeCompare(b));
    return ['All', ...unique];
  }, [teachers, schoolName]);

  const departments = useMemo(() => {
    const unique = Array.from(new Set(teachers.map((t) => t.department)));
    return ['All', ...unique.sort()];
  }, [teachers]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = teachers.filter((t) => {
      const resolvedSchool = (t.schoolName || schoolName).trim();
      const matchesSchool = schoolFilter === 'All' || resolvedSchool === schoolFilter;
      const matchesDept = deptFilter === 'All' || t.department === deptFilter;
      const matchesQuery =
        !q ||
        t.name.toLowerCase().includes(q) ||
        (t.designation || '').toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.employeeId.toLowerCase().includes(q) ||
        resolvedSchool.toLowerCase().includes(q);
      return matchesSchool && matchesDept && matchesQuery;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'salary') return b.monthlySalary - a.monthlySalary;
      if (sortBy === 'subject') return a.subject.localeCompare(b.subject);
      return a.name.localeCompare(b.name);
    });
  }, [teachers, query, schoolFilter, deptFilter, sortBy, schoolName]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !subject.trim()) {
      onNotify('error', 'Faculty name and subject are required.');
      return;
    }
    if (!validateEmail(email)) {
      onNotify('error', 'Please enter a valid faculty email address.');
      return;
    }
    const phoneCheck = validatePakistaniPhone(phone);
    if (!phoneCheck.valid) {
      onNotify('error', phoneCheck.message || 'Invalid Pakistani phone number.');
      return;
    }

    const targetSchoolName = teacherSchoolName.trim() || schoolName;
    const sameSchoolIds = new Set(
      teachers
        .filter((t) => (t.schoolName || schoolName).trim().toLowerCase() === targetSchoolName.toLowerCase())
        .map((t) => t.employeeId.toUpperCase())
    );
    let seq = 101 + teachers.length;
    while (sameSchoolIds.has(`EMP-${seq}`)) {
      seq += 1;
    }

    onAddTeacher(
      {
        employeeId: `EMP-${seq}`,
        name: name.trim(),
        schoolName: targetSchoolName,
        designation: designation.trim() || `${subject.trim()} Teacher`,
        subject: subject.trim(),
        department,
        classesAssigned: classesAssigned.trim() || 'Grades 6–10',
        email: email.trim(),
        phone: phoneCheck.formatted,
        status: 'Active',
        monthlySalary: Math.max(0, monthlySalary),
        photoUrl: photoUrl || undefined,
      },
      {
        month: `${initialSalaryMonth} ${initialSalaryYear}`,
        allowance: Math.max(0, initialAllowance),
        deduction: Math.max(0, initialDeduction),
      }
    );
    setName('');
    setTeacherSchoolName(schoolName);
    setDesignation('');
    setSubject('');
    setEmail('');
    setPhone('');
    setMonthlySalary(55000);
    setInitialAllowance(0);
    setInitialDeduction(0);
    setPhotoUrl('');
    setPhotoError('');
    setShowAddModal(false);
    onNotify('success', `${name.trim()} added to faculty directory.`);
  };

  const handleExportExcel = () => {
    exportToExcelCSV(
      'fsd-faculty-roster.csv',
      ['Staff ID', 'Name', 'School Name', 'Subject', 'Department', 'Assigned Classes', 'Phone', 'Email', 'Monthly Salary (PKR)'],
      filtered.map((t) => [
        t.employeeId,
        t.name,
        t.schoolName || schoolName,
        t.subject,
        t.department,
        t.classesAssigned,
        t.phone,
        t.email,
        t.monthlySalary,
      ])
    );
    onNotify('success', `Exported ${filtered.length} faculty records to Excel CSV.`);
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200/80 bg-white p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Faculty Directory</h2>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {schoolOptions.length > 2 && schoolFilter === 'All' ? 'All Schools' : schoolFilter !== 'All' ? schoolFilter : schoolName} · {formatCount(totalTeachers)} faculty members · Subject assignments and monthly salary rates
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={handleExportExcel}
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
            {canModify && (
              <button
                type="button"
                onClick={() => {
                  setTeacherSchoolName(schoolName);
                  setShowAddModal(true);
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#083463] rounded-lg hover:bg-[#0D4480] transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Add Teacher
              </button>
            )}
          </div>
        </div>

        <div className="pt-4 mt-4 border-t border-slate-100">
            <div className="mt-4 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 print:hidden">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by faculty name, school, ID, or subject"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-9 pr-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {schoolOptions.length > 2 && (
                  <select
                    aria-label="Filter teachers by school"
                    value={schoolFilter}
                    onChange={(e) => setSchoolFilter(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#083463]"
                  >
                    {schoolOptions.map((sch) => (
                      <option key={sch} value={sch}>
                        {sch === 'All' ? 'All Schools' : sch}
                      </option>
                    ))}
                  </select>
                )}
                <select
                  aria-label="Filter by department"
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
                >
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d === 'All' ? 'All Departments' : d}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Sort faculty"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'name' | 'subject' | 'salary')}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
                >
                  <option value="name">Sort: Name</option>
                  <option value="subject">Sort: Subject</option>
                  <option value="salary">Sort: Salary (High–Low)</option>
                </select>
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="py-12 text-center">
                <Users className="w-9 h-9 text-slate-300 mx-auto" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium text-slate-700">No teachers added yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  Register faculty members to manage classes, attendance, and monthly salaries.
                </p>
                {canModify && teachers.length === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setTeacherSchoolName(schoolName);
                      setShowAddModal(true);
                    }}
                    className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add First Teacher
                  </button>
                )}
              </div>
            ) : (
              <div className="mt-5 overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <th className="py-2.5 pr-4">Staff ID</th>
                      <th className="py-2.5 px-4">Faculty Name</th>
                      <th className="py-2.5 px-4">School Name</th>
                      <th className="py-2.5 px-4">Subject &amp; Dept</th>
                      <th className="py-2.5 px-4">Assigned Classes</th>
                      <th className="py-2.5 px-4 text-right">Monthly Salary</th>
                      <th className="py-2.5 px-4">Status</th>
                      {canModify && <th className="py-2.5 pl-4 text-right print:hidden">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filtered.map((teacher) => (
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
                              <span
                                className="h-8 w-8 rounded-full bg-[#EAF3FF] text-[#083463] text-xs font-bold flex items-center justify-center shrink-0"
                                aria-hidden="true"
                              >
                                {teacher.name
                                  .split(' ')
                                  .map((part) => part[0])
                                  .join('')
                                  .slice(0, 2)
                                  .toUpperCase()}
                              </span>
                            )}
                            <div>
                              <div className="font-medium text-slate-900">{teacher.name}</div>
                              <div className="text-xs text-slate-400 tabular-nums">
                                {teacher.phone} · {teacher.email}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#EAF3FF] text-[#083463] text-xs font-semibold">
                            {teacher.schoolName || schoolName}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="text-slate-800 font-medium">{teacher.subject}</div>
                          <div className="text-xs text-slate-500">{teacher.department}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                          {teacher.classesAssigned}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatPKR(teacher.monthlySalary)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              teacher.status === 'Active' ? 'text-[#16A34A]' : 'text-[#D97706]'
                            }`}
                          >
                            {teacher.status}
                          </span>
                        </td>
                        {canModify && (
                          <td className="py-3 pl-4 text-right print:hidden">
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(teacher)}
                              aria-label={`Remove ${teacher.name}`}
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
      </div>

      {/* Add Teacher Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-teacher-title"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 shadow-xl p-6 my-4">
            <div className="flex items-center justify-between mb-4">
              <h3 id="add-teacher-title" className="text-base font-semibold text-slate-900">
                Add Faculty Member
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close modal"
                className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Faculty Photo
                </label>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/jpg"
                  onChange={(e) => handlePhotoChange(e.target.files?.[0])}
                  className="hidden"
                />
                <div className="flex items-center gap-3.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                  {photoUrl ? (
                    <img
                      src={photoUrl}
                      alt="Faculty preview"
                      className="h-12 w-12 rounded-full object-cover border border-slate-200 bg-white shrink-0"
                    />
                  ) : (
                    <div className="h-12 w-12 rounded-full bg-[#EAF3FF] text-[#1D599F] flex items-center justify-center shrink-0">
                      <Camera className="w-5 h-5" aria-hidden="true" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => photoInputRef.current?.click()}
                        className="px-3 py-1.5 text-xs font-semibold text-[#083463] bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors"
                      >
                        {photoUrl ? 'Change Photo' : 'Upload Image'}
                      </button>
                      {photoUrl && (
                        <button
                          type="button"
                          onClick={() => setPhotoUrl('')}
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
                {photoError && (
                  <p className="mt-1 text-xs font-medium text-[#DC2626]">{photoError}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Prof. Imran Qureshi"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Designation</label>
                  <input
                    type="text"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="e.g. Senior Lecturer"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">School Name</label>
                <input
                  type="text"
                  value={teacherSchoolName}
                  onChange={(e) => setTeacherSchoolName(e.target.value)}
                  placeholder={schoolName}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Subject *</label>
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g. Mathematics"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                  <select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  >
                    {['Science', 'Mathematics', 'Languages', 'Humanities', 'Technology', 'Islamic Studies', 'Primary'].map(
                      (dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Grades</label>
                  <input
                    type="text"
                    value={classesAssigned}
                    onChange={(e) => setClassesAssigned(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Monthly Salary (Rs)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={monthlySalary}
                    onChange={(e) => setMonthlySalary(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Salary Month</label>
                  <select
                    value={initialSalaryMonth}
                    onChange={(e) => setInitialSalaryMonth(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  >
                    {MONTH_NAMES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Year</label>
                  <select
                    value={initialSalaryYear}
                    onChange={(e) => setInitialSalaryYear(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  >
                    {[currentMY.year - 1, currentMY.year, currentMY.year + 1].map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Allowance</label>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={initialAllowance}
                    onChange={(e) => setInitialAllowance(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Deduction</label>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={initialDeduction}
                    onChange={(e) => setInitialDeduction(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Phone (+92) *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+92 321 4001234"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="faculty@fsdschool.edu.pk"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#1D599F]"
                  />
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg"
                >
                  Save Teacher
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Faculty Member"
        description={`Are you sure you want to remove ${deleteTarget?.name} (${deleteTarget?.employeeId}) from the faculty and payroll list?`}
        confirmLabel="Remove Teacher"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onDeleteTeacher(deleteTarget.id);
            onNotify('success', `${deleteTarget.name} removed from faculty directory.`);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
