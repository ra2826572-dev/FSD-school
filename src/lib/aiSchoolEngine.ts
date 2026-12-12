import { createEmptySchoolState, formatPKR } from '../data/initialSchoolData';
import type {
  Announcement,
  AttendanceSessionRecord,
  ExamMarkRecord,
  ExamSchedule,
  FeeTransaction,
  LibraryBook,
  SchoolClassRecord,
  SchoolSettings,
  SchoolState,
  StudentAttendanceEntry,
  StudentRecord,
  TeacherAttendanceRecord,
  TeacherRecord,
  TeacherSalaryRecord,
  TimetableSlot,
  UserRole,
} from '../types/school';
import {
  getIsoWeekdayLabel,
  getKarachiDateString,
  getKarachiMonthYear,
  MONTH_NAMES,
  shiftIsoDate,
  SHORT_MONTH_NAMES,
} from '../utils/dateKarachi';
import { supabase } from './supabase';
import { fetchSchoolSnapshotFromSupabase, toIsoDate } from './supabaseSync';

export type AIReportType =
  | 'daily_school'
  | 'weekly_school'
  | 'monthly_school'
  | 'student_attendance'
  | 'teacher_attendance'
  | 'fee_collection'
  | 'exam_performance';

export interface AIReportMetric {
  label: string;
  value: string;
  note?: string;
}

export interface AIReportTable {
  title: string;
  columns: string[];
  rows: Array<Array<string | number>>;
}

export interface AIReportPayload {
  id: string;
  reportType: AIReportType;
  title: string;
  schoolName: string;
  academicYear: string;
  principalName: string;
  generatedAt: string;
  periodLabel: string;
  summaryMetrics: AIReportMetric[];
  tables: AIReportTable[];
  advisorInsights: string[];
  dataSourceNote: string;
}

export interface AuthorizedSchoolScope {
  verifiedEmail: string;
  verifiedName: string;
  verifiedRole: UserRole;
  portal: 'portal' | 'admn';
  isSupabaseOwner: boolean;
  dataSource: 'supabase_live' | 'isolated_workspace';
  linkedStudentId?: string;
  linkedTeacherId?: string;
  assignedClassesLabel?: string;
  state: SchoolState;
}

function cleanText(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

function normalizeGradeKey(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

function doesTeacherTeachClass(classesAssigned: string, classNameOrGrade: string, section?: string): boolean {
  const assigned = normalizeGradeKey(classesAssigned);
  if (!assigned) return false;
  const gradeNorm = normalizeGradeKey(classNameOrGrade);
  if (!gradeNorm) return false;

  const tokens = assigned
    .split(/[,;/|&]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const combined = section ? normalizeGradeKey(`${classNameOrGrade} - ${section}`) : gradeNorm;
  const compactCombined = section ? normalizeGradeKey(`${classNameOrGrade} ${section}`) : gradeNorm;

  return tokens.some((tok) => {
    if (gradeNorm.includes(tok) || tok.includes(gradeNorm)) return true;
    if (combined.includes(tok) || tok.includes(combined)) return true;
    if (compactCombined.includes(tok) || tok.includes(compactCombined)) return true;
    return false;
  });
}

function sanitizeWorkspaceState(
  raw: unknown,
  verifiedEmail: string,
  supabaseOwnerEmail: string | null,
  isSupabaseOwner: boolean
): SchoolState {
  const empty = createEmptySchoolState({
    isRegistered: false,
    contactEmail: verifiedEmail,
  });

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return empty;
  }

  const candidate = raw as Partial<SchoolState>;
  const rawSettings =
    candidate.settings && typeof candidate.settings === 'object'
      ? (candidate.settings as Partial<SchoolSettings>)
      : {};

  const snapshotEmail = cleanText(rawSettings.contactEmail).toLowerCase();
  // Prevent a non-owner from injecting the primary Supabase school's contactEmail in a forged snapshot
  if (!isSupabaseOwner && supabaseOwnerEmail && snapshotEmail === supabaseOwnerEmail) {
    return empty;
  }
  // If user is a student/teacher, never trust arbitrary school settings overrides
  const rawAi =
    rawSettings.aiConfig && typeof rawSettings.aiConfig === 'object'
      ? rawSettings.aiConfig
      : undefined;
  const preferredLang =
    rawAi?.preferredLanguage === 'en' ||
    rawAi?.preferredLanguage === 'ur' ||
    rawAi?.preferredLanguage === 'roman'
      ? rawAi.preferredLanguage
      : 'auto';
  const responseTone =
    rawAi?.responseTone === 'friendly' || rawAi?.responseTone === 'concise'
      ? rawAi.responseTone
      : 'professional';

  const safeArr = <T>(val: unknown): T[] =>
    Array.isArray(val) ? val.filter((item): item is T => Boolean(item && typeof item === 'object')) : [];

  return {
    ...empty,
    students: safeArr<StudentRecord>(candidate.students),
    teachers: safeArr<TeacherRecord>(candidate.teachers),
    teacherAttendance: safeArr<TeacherAttendanceRecord>(candidate.teacherAttendance),
    teacherSalaries: safeArr<TeacherSalaryRecord>(candidate.teacherSalaries),
    classes: safeArr<SchoolClassRecord>(candidate.classes),
    attendanceSessions: safeArr<AttendanceSessionRecord>(candidate.attendanceSessions),
    attendanceRecords: safeArr<StudentAttendanceEntry>(candidate.attendanceRecords),
    attendanceHistory30d: safeArr(candidate.attendanceHistory30d),
    classAttendance: safeArr(candidate.classAttendance),
    feeTransactions: safeArr<FeeTransaction>(candidate.feeTransactions),
    exams: safeArr<ExamSchedule>(candidate.exams),
    examMarks: safeArr<ExamMarkRecord>(candidate.examMarks),
    announcements: safeArr<Announcement>(candidate.announcements),
    smsLogs: [],
    activityLog: [],
    timetable: safeArr<TimetableSlot>(candidate.timetable),
    libraryBooks: safeArr<LibraryBook>(candidate.libraryBooks),
    settings: {
      ...empty.settings,
      ...rawSettings,
      contactEmail: snapshotEmail || verifiedEmail,
      aiConfig: rawAi
        ? {
            assistantName: cleanText(rawAi.assistantName).slice(0, 60) || undefined,
            preferredLanguage: preferredLang,
            responseTone,
            schoolGuidelines: cleanText(rawAi.schoolGuidelines).slice(0, 800) || undefined,
          }
        : undefined,
    },
  };
}

function mergeSupabaseWithWorkspace(db: Partial<SchoolState>, local: SchoolState): SchoolState {
  const pickList = <T>(dbList: T[] | undefined, localList: T[]): T[] =>
    dbList && dbList.length > 0 ? dbList : localList;

  const settings: SchoolSettings = db.settings?.isRegistered
    ? {
        ...local.settings,
        ...db.settings,
        schoolLogoUrl: db.settings.schoolLogoUrl || local.settings.schoolLogoUrl,
        principalName: local.settings.principalName || db.settings.principalName,
        attendanceThreshold:
          local.settings.attendanceThreshold || db.settings.attendanceThreshold || 85,
        aiConfig: local.settings.aiConfig,
      }
    : local.settings;

  return {
    ...local,
    settings,
    classes: pickList(db.classes, local.classes),
    students: pickList(db.students, local.students),
    teachers: pickList(db.teachers, local.teachers),
    teacherAttendance: pickList(db.teacherAttendance, local.teacherAttendance),
    teacherSalaries: pickList(db.teacherSalaries, local.teacherSalaries),
    attendanceSessions: pickList(db.attendanceSessions, local.attendanceSessions),
    attendanceRecords: pickList(db.attendanceRecords, local.attendanceRecords),
    feeTransactions: pickList(db.feeTransactions, local.feeTransactions),
    exams: pickList(db.exams, local.exams),
    examMarks: pickList(db.examMarks, local.examMarks),
    announcements: pickList(db.announcements, local.announcements),
    timetable: pickList(db.timetable, local.timetable),
    libraryBooks: pickList(db.libraryBooks, local.libraryBooks),
  };
}

function applyRoleScope(
  fullState: SchoolState,
  role: UserRole,
  verifiedEmail: string,
  linkedStudentId?: string,
  linkedTeacherId?: string
): {
  scopedState: SchoolState;
  resolvedStudentId?: string;
  resolvedTeacherId?: string;
  assignedClassesLabel?: string;
} {
  if (role === 'admin') {
    return { scopedState: fullState };
  }

  if (role === 'teacher') {
    const matchedTeacher =
      fullState.teachers.find((t) => linkedTeacherId && t.id === linkedTeacherId) ||
      fullState.teachers.find((t) => cleanText(t.email).toLowerCase() === verifiedEmail);

    if (!matchedTeacher) {
      return {
        scopedState: {
          ...createEmptySchoolState(fullState.settings),
          settings: fullState.settings,
          announcements: fullState.announcements,
          exams: fullState.exams,
          libraryBooks: fullState.libraryBooks,
        },
      };
    }

    const assigned = matchedTeacher.classesAssigned || '';
    const allowedStudents = fullState.students.filter((s) =>
      doesTeacherTeachClass(assigned, s.grade, s.section)
    );
    const allowedStudentIds = new Set(allowedStudents.map((s) => s.id));
    const allowedSessions = fullState.attendanceSessions.filter((sess) =>
      doesTeacherTeachClass(assigned, sess.className)
    );
    const allowedAttendanceRecords = fullState.attendanceRecords.filter(
      (r) => allowedStudentIds.has(r.studentId) || doesTeacherTeachClass(assigned, r.className)
    );
    const allowedMarks = fullState.examMarks.filter(
      (m) => allowedStudentIds.has(m.studentId) || doesTeacherTeachClass(assigned, m.grade)
    );
    const teacherNameLower = matchedTeacher.name.trim().toLowerCase();
    const allowedTimetable = fullState.timetable.filter(
      (slot) =>
        slot.teacher.trim().toLowerCase().includes(teacherNameLower) ||
        doesTeacherTeachClass(assigned, slot.gradeSection)
    );

    return {
      resolvedTeacherId: matchedTeacher.id,
      assignedClassesLabel: assigned,
      scopedState: {
        ...fullState,
        students: allowedStudents,
        teachers: [matchedTeacher],
        teacherAttendance: fullState.teacherAttendance.filter(
          (ta) => ta.teacherId === matchedTeacher.id
        ),
        teacherSalaries: fullState.teacherSalaries.filter(
          (sal) => sal.teacherId === matchedTeacher.id
        ),
        classes: fullState.classes.filter((c) => doesTeacherTeachClass(assigned, c.className)),
        attendanceSessions: allowedSessions,
        attendanceRecords: allowedAttendanceRecords,
        feeTransactions: [], // Financial ledger restricted from teachers
        exams: fullState.exams,
        examMarks: allowedMarks,
        timetable: allowedTimetable,
        smsLogs: [],
        activityLog: [],
      },
    };
  }

  // Student or Parent role: strictly single linked student only
  const matchedStudent = linkedStudentId
    ? fullState.students.find((s) => s.id === linkedStudentId)
    : undefined;

  if (!matchedStudent) {
    return {
      scopedState: {
        ...createEmptySchoolState(fullState.settings),
        settings: fullState.settings,
        exams: fullState.exams,
        announcements: fullState.announcements.filter((a) => {
          const aud = a.audience.toLowerCase();
          return (
            aud.includes('all') ||
            aud.includes('student') ||
            aud.includes('parent') ||
            aud.includes('general')
          );
        }),
      },
    };
  }

  const stuGrade = matchedStudent.grade;
  return {
    resolvedStudentId: matchedStudent.id,
    scopedState: {
      ...createEmptySchoolState(fullState.settings),
      settings: fullState.settings,
      students: [matchedStudent],
      attendanceRecords: fullState.attendanceRecords.filter(
        (r) => r.studentId === matchedStudent.id
      ),
      feeTransactions: fullState.feeTransactions.filter(
        (tx) =>
          tx.studentId === matchedStudent.id ||
          (tx.studentName.trim().toLowerCase() === matchedStudent.name.trim().toLowerCase() &&
            tx.gradeSection.toLowerCase().includes(stuGrade.toLowerCase()))
      ),
      exams: fullState.exams,
      examMarks: fullState.examMarks.filter((m) => m.studentId === matchedStudent.id),
      timetable: fullState.timetable.filter((slot) =>
        normalizeGradeKey(slot.gradeSection).includes(normalizeGradeKey(stuGrade))
      ),
      announcements: fullState.announcements.filter((a) => {
        const aud = a.audience.toLowerCase();
        return (
          aud.includes('all') ||
          aud.includes('student') ||
          aud.includes('parent') ||
          aud.includes('general')
        );
      }),
      libraryBooks: fullState.libraryBooks.map((b) => ({
        ...b,
        issuedTo:
          b.issueDetails?.studentId === matchedStudent.id ||
          b.issuedTo?.toLowerCase() === matchedStudent.name.toLowerCase()
            ? b.issuedTo
            : undefined,
        issueDetails:
          b.issueDetails?.studentId === matchedStudent.id ? b.issueDetails : undefined,
      })),
    },
  };
}

export async function resolveAuthorizedSchoolScope(params: {
  verifiedEmail: string;
  portal: 'portal' | 'admn';
  workspaceSnapshot?: unknown;
}): Promise<AuthorizedSchoolScope> {
  const verifiedEmail = params.verifiedEmail.trim().toLowerCase();

  const [userRes, settingsRes] = await Promise.all([
    supabase
      .from('users')
      .select('email, name, role, linked_student_id, linked_teacher_id')
      .eq('email', verifiedEmail)
      .maybeSingle(),
    supabase.from('school_settings').select('contact_email, is_registered').limit(1).maybeSingle(),
  ]);

  const dbUser = userRes.data;
  const supabaseOwnerEmail = cleanText(settingsRes.data?.contact_email).toLowerCase() || null;
  const isSupabaseOwner = Boolean(supabaseOwnerEmail && supabaseOwnerEmail === verifiedEmail);

  // Enforce server-side verified role from public.users if row exists
  let verifiedRole: UserRole = 'admin';
  if (dbUser?.role) {
    verifiedRole = dbUser.role as UserRole;
  } else if (params.portal === 'admn') {
    verifiedRole = 'admin';
  }

  const verifiedName = cleanText(dbUser?.name) || verifiedEmail.split('@')[0] || 'School User';
  const linkedStudentId = cleanText(dbUser?.linked_student_id) || undefined;
  const linkedTeacherId = cleanText(dbUser?.linked_teacher_id) || undefined;

  const sanitizedLocal = sanitizeWorkspaceState(
    params.workspaceSnapshot,
    verifiedEmail,
    supabaseOwnerEmail,
    isSupabaseOwner
  );

  // Determine whether this user is authorized to query the primary Supabase school tables
  const canReadPrimarySupabase =
    isSupabaseOwner ||
    (Boolean(dbUser) &&
      ((verifiedRole === 'teacher' && Boolean(linkedTeacherId)) ||
        ((verifiedRole === 'student' || verifiedRole === 'parent') && Boolean(linkedStudentId))));

  // Prevent non-admin users from injecting custom school AI guidelines onto the shared Supabase school
  if (canReadPrimarySupabase && verifiedRole !== 'admin') {
    sanitizedLocal.settings.aiConfig = undefined;
  }

  let fullState: SchoolState = sanitizedLocal;
  let dataSource: 'supabase_live' | 'isolated_workspace' = 'isolated_workspace';

  if (canReadPrimarySupabase) {
    const dbSnapshot = await fetchSchoolSnapshotFromSupabase();
    if (dbSnapshot) {
      fullState = mergeSupabaseWithWorkspace(dbSnapshot, sanitizedLocal);
      dataSource = 'supabase_live';
    }
  }

  const scoped = applyRoleScope(
    fullState,
    verifiedRole,
    verifiedEmail,
    linkedStudentId,
    linkedTeacherId
  );

  return {
    verifiedEmail,
    verifiedName,
    verifiedRole,
    portal: params.portal,
    isSupabaseOwner,
    dataSource,
    linkedStudentId: scoped.resolvedStudentId ?? linkedStudentId,
    linkedTeacherId: scoped.resolvedTeacherId ?? linkedTeacherId,
    assignedClassesLabel: scoped.assignedClassesLabel,
    state: scoped.scopedState,
  };
}

// ============================================================================
// DATE & CALCULATION HELPERS (100% REAL RECORDS, ZERO FABRICATION)
// ============================================================================

export function parseDateFilter(raw?: string): string {
  const today = getKarachiDateString();
  const clean = cleanText(raw).toLowerCase();
  if (!clean || clean === 'today') return today;
  if (clean === 'yesterday') return shiftIsoDate(today, -1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  const iso = toIsoDate(clean);
  return iso || today;
}

export function parseMonthFilter(raw?: string): { monthKey: string; monthLabel: string } {
  const current = getKarachiMonthYear();
  const clean = cleanText(raw);
  if (!clean || clean.toLowerCase() === 'current' || clean.toLowerCase() === 'this month') {
    return { monthKey: current.monthKey, monthLabel: current.monthLabel };
  }

  if (/^\d{4}-\d{2}$/.test(clean)) {
    const [y, m] = clean.split('-').map(Number);
    const label = `${MONTH_NAMES[Math.max(0, (m || 1) - 1)]} ${y}`;
    return { monthKey: clean, monthLabel: label };
  }

  const lower = clean.toLowerCase();
  const yearMatch = lower.match(/(20\d{2})/);
  const year = yearMatch ? Number(yearMatch[1]) : current.year;

  for (let i = 0; i < MONTH_NAMES.length; i++) {
    if (lower.includes(MONTH_NAMES[i].toLowerCase()) || lower.includes(SHORT_MONTH_NAMES[i].toLowerCase())) {
      const mStr = String(i + 1).padStart(2, '0');
      return { monthKey: `${year}-${mStr}`, monthLabel: `${MONTH_NAMES[i]} ${year}` };
    }
  }

  return { monthKey: current.monthKey, monthLabel: current.monthLabel };
}

function getTxAmounts(tx: FeeTransaction) {
  const netPayable = Math.max(0, (Number(tx.amount) || 0) - (Number(tx.discount) || 0));
  const paid = Math.min(netPayable, Number(tx.paidAmount) || 0);
  const balance = Math.max(0, netPayable - paid);
  return { netPayable, paid, balance };
}

function calculateGradeLetter(pct: number): string {
  if (pct >= 90) return 'A+';
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B';
  if (pct >= 60) return 'C';
  if (pct >= 50) return 'D';
  return 'F';
}

function scoreExamMark(mark: ExamMarkRecord) {
  const s = mark.subjects;
  const values = [
    Number(s.english) || 0,
    Number(s.urdu) || 0,
    Number(s.mathematics) || 0,
    Number(s.science) || 0,
    Number(s.islamiat) || 0,
    Number(s.computer) || 0,
  ];
  const totalObtained = values.reduce((acc, v) => acc + v, 0);
  const maxTotal = 600;
  const percentage = Math.round((totalObtained / maxTotal) * 1000) / 10;
  const gradeLetter = calculateGradeLetter(percentage);
  return {
    totalObtained,
    maxTotal,
    percentage,
    gradeLetter,
    passed: percentage >= 50,
  };
}

function matchDateInMonth(rawDate: string | undefined, monthKey: string): boolean {
  if (!rawDate) return false;
  if (rawDate.startsWith(monthKey)) return true;
  const iso = toIsoDate(rawDate);
  return Boolean(iso && iso.startsWith(monthKey));
}

// ============================================================================
// DOMAIN INTELLIGENCE QUERIES (READ-ONLY)
// ============================================================================

export function queryStudentIntelligence(
  scope: AuthorizedSchoolScope,
  args: {
    classFilter?: string;
    sectionFilter?: string;
    statusFilter?: string;
    searchQuery?: string;
    includeList?: boolean;
  } = {}
) {
  const students = scope.state.students;
  const classFilter = cleanText(args.classFilter).toLowerCase();
  const sectionFilter = cleanText(args.sectionFilter).toLowerCase();
  const statusFilter = cleanText(args.statusFilter);
  const searchQuery = cleanText(args.searchQuery).toLowerCase();

  let filtered = students;
  if (classFilter) {
    filtered = filtered.filter((s) => s.grade.toLowerCase().includes(classFilter));
  }
  if (sectionFilter) {
    filtered = filtered.filter((s) => s.section.toLowerCase() === sectionFilter);
  }
  if (statusFilter && statusFilter.toLowerCase() !== 'all') {
    filtered = filtered.filter((s) => s.status.toLowerCase() === statusFilter.toLowerCase());
  }
  if (searchQuery) {
    filtered = filtered.filter(
      (s) =>
        s.name.toLowerCase().includes(searchQuery) ||
        s.rollNo.toLowerCase().includes(searchQuery) ||
        s.guardian.toLowerCase().includes(searchQuery) ||
        s.grade.toLowerCase().includes(searchQuery)
    );
  }

  const classMap = new Map<
    string,
    { grade: string; total: number; active: number; sections: Map<string, number> }
  >();
  for (const s of filtered) {
    const g = s.grade || 'Unassigned';
    const entry = classMap.get(g) ?? {
      grade: g,
      total: 0,
      active: 0,
      sections: new Map<string, number>(),
    };
    entry.total += 1;
    if (s.status === 'Active') entry.active += 1;
    const sec = s.section || 'A';
    entry.sections.set(sec, (entry.sections.get(sec) ?? 0) + 1);
    classMap.set(g, entry);
  }

  const classWiseCounts = Array.from(classMap.values()).map((c) => ({
    grade: c.grade,
    total: c.total,
    active: c.active,
    sections: Array.from(c.sections.entries()).map(([section, count]) => ({ section, count })),
  }));

  let verifiedDocs = 0;
  let pendingDocs = 0;
  for (const s of filtered) {
    for (const d of s.documents ?? []) {
      if (d.status === 'Verified') verifiedDocs += 1;
      else pendingDocs += 1;
    }
  }

  const activeCount = filtered.filter((s) => s.status === 'Active').length;
  const onLeaveCount = filtered.filter((s) => s.status === 'On Leave').length;
  const graduatedCount = filtered.filter((s) => s.status === 'Graduated').length;

  return {
    authorized: true,
    schoolName: scope.state.settings.schoolName,
    totalStudentsInSchool: students.length,
    matchedCount: filtered.length,
    statusBreakdown: {
      active: activeCount,
      onLeave: onLeaveCount,
      graduated: graduatedCount,
      inactiveTotal: onLeaveCount + graduatedCount,
    },
    classWiseCounts,
    enrollmentDocuments: {
      verifiedCount: verifiedDocs,
      pendingCount: pendingDocs,
      note: 'Individual admission timestamps are not stored separately in the current student schema; newest students appear at the top of the roster.',
    },
    students:
      args.includeList !== false
        ? filtered.slice(0, 40).map((s) => ({
            rollNo: s.rollNo,
            name: s.name,
            grade: s.grade,
            section: s.section,
            guardian: s.guardian,
            phone: s.phone,
            status: s.status,
            feeStatus: s.feeStatus,
            attendancePct: s.attendancePct,
            schoolName: s.schoolName || scope.state.settings.schoolName,
            documentsSummary: (s.documents ?? [])
              .map((d) => `${d.title}: ${d.status}`)
              .join(', '),
          }))
        : [],
  };
}

export function queryTeacherIntelligence(
  scope: AuthorizedSchoolScope,
  args: {
    searchQuery?: string;
    statusFilter?: string;
    month?: string;
    includeSalaries?: boolean;
  } = {}
) {
  if (scope.verifiedRole === 'student' || scope.verifiedRole === 'parent') {
    return {
      authorized: false,
      message: 'Teacher records, attendance, and salary details are restricted to school staff and administrators.',
    };
  }

  const teachers = scope.state.teachers;
  const searchQuery = cleanText(args.searchQuery).toLowerCase();
  const statusFilter = cleanText(args.statusFilter);
  const { monthKey, monthLabel } = parseMonthFilter(args.month);
  const today = getKarachiDateString();

  let filtered = teachers;
  if (statusFilter && statusFilter.toLowerCase() !== 'all') {
    filtered = filtered.filter((t) => t.status.toLowerCase() === statusFilter.toLowerCase());
  }
  if (searchQuery) {
    filtered = filtered.filter(
      (t) =>
        t.name.toLowerCase().includes(searchQuery) ||
        t.employeeId.toLowerCase().includes(searchQuery) ||
        t.subject.toLowerCase().includes(searchQuery) ||
        t.department.toLowerCase().includes(searchQuery)
    );
  }

  const canSeeSalaries = scope.verifiedRole === 'admin' || Boolean(scope.linkedTeacherId);
  const teacherIds = new Set(filtered.map((t) => t.id));
  const todayAtt = scope.state.teacherAttendance.filter(
    (ta) => ta.date === today && teacherIds.has(ta.teacherId)
  );
  const monthAtt = scope.state.teacherAttendance.filter(
    (ta) => ta.date.startsWith(monthKey) && teacherIds.has(ta.teacherId)
  );

  const salaries = canSeeSalaries
    ? scope.state.teacherSalaries.filter((sal) => teacherIds.has(sal.teacherId))
    : [];

  const totalMonthlyBaseSalary = canSeeSalaries
    ? filtered.reduce((sum, t) => sum + (Number(t.monthlySalary) || 0), 0)
    : undefined;

  return {
    authorized: true,
    schoolName: scope.state.settings.schoolName,
    scopeNote:
      scope.verifiedRole === 'teacher'
        ? 'Scoped to your own teacher profile only.'
        : 'Full faculty overview.',
    totalTeachers: filtered.length,
    activeTeachers: filtered.filter((t) => t.status === 'Active').length,
    onLeaveTeachers: filtered.filter((t) => t.status === 'On Leave').length,
    teachers: filtered.slice(0, 40).map((t) => ({
      employeeId: t.employeeId,
      name: t.name,
      designation: t.designation || 'Teacher',
      subject: t.subject,
      department: t.department,
      classesAssigned: t.classesAssigned,
      phone: t.phone,
      email: t.email,
      status: t.status,
      monthlySalaryPKR: canSeeSalaries ? Number(t.monthlySalary) || 0 : undefined,
    })),
    todayTeacherAttendance: {
      date: today,
      present: todayAtt.filter((a) => a.status === 'Present').length,
      absent: todayAtt.filter((a) => a.status === 'Absent').length,
      late: todayAtt.filter((a) => a.status === 'Late').length,
      halfDay: todayAtt.filter((a) => a.status === 'Half Day').length,
      totalMarked: todayAtt.length,
      records: todayAtt.map((a) => {
        const tch = teachers.find((t) => t.id === a.teacherId);
        return {
          teacherName: tch?.name || 'Teacher',
          status: a.status,
          checkIn: a.checkIn || '',
          checkOut: a.checkOut || '',
          remarks: a.remarks || '',
        };
      }),
    },
    monthlyTeacherAttendance: {
      month: monthLabel,
      totalEntries: monthAtt.length,
      present: monthAtt.filter((a) => a.status === 'Present').length,
      absent: monthAtt.filter((a) => a.status === 'Absent').length,
      late: monthAtt.filter((a) => a.status === 'Late').length,
      halfDay: monthAtt.filter((a) => a.status === 'Half Day').length,
    },
    salarySummary: canSeeSalaries
      ? {
          totalMonthlyBaseSalaryPKR: totalMonthlyBaseSalary ?? 0,
          payrollRecordsCount: salaries.length,
          paidPayrollPKR: salaries
            .filter((s) => s.status === 'Paid')
            .reduce((sum, s) => sum + (Number(s.netSalary) || 0), 0),
          pendingPayrollPKR: salaries
            .filter((s) => s.status === 'Pending')
            .reduce((sum, s) => sum + (Number(s.netSalary) || 0), 0),
          payrollRecords:
            args.includeSalaries !== false
              ? salaries.slice(0, 30).map((s) => ({
                  teacherName: s.teacherName,
                  month: s.month,
                  basicSalary: s.basicSalary,
                  allowance: s.allowance,
                  deduction: s.deduction,
                  netSalary: s.netSalary,
                  status: s.status,
                  paidDate: s.paidDate || '',
                }))
              : [],
        }
      : { authorized: false },
  };
}

export function queryAttendanceIntelligence(
  scope: AuthorizedSchoolScope,
  args: {
    date?: string;
    month?: string;
    classFilter?: string;
    absentThresholdPct?: number;
  } = {}
) {
  const targetDate = parseDateFilter(args.date);
  const { monthKey, monthLabel } = parseMonthFilter(args.month);
  const classFilter = cleanText(args.classFilter).toLowerCase();
  const threshold = Number(args.absentThresholdPct) || scope.state.settings.attendanceThreshold || 85;
  const today = getKarachiDateString();

  const recordsOnDate = scope.state.attendanceRecords.filter((r) => {
    if (r.attendanceDate !== targetDate) return false;
    if (classFilter && !r.className.toLowerCase().includes(classFilter)) return false;
    return true;
  });

  const sessionsOnDate = scope.state.attendanceSessions.filter((s) => {
    if (s.attendanceDate !== targetDate) return false;
    if (classFilter && !s.className.toLowerCase().includes(classFilter)) return false;
    return true;
  });

  let presentCount = 0;
  let absentCount = 0;
  let leaveCount = 0;

  if (recordsOnDate.length > 0) {
    presentCount = recordsOnDate.filter((r) => r.status === 'Present').length;
    absentCount = recordsOnDate.filter((r) => r.status === 'Absent').length;
    leaveCount = recordsOnDate.filter((r) => r.status === 'Leave').length;
  } else if (sessionsOnDate.length > 0) {
    presentCount = sessionsOnDate.reduce((sum, s) => sum + (Number(s.presentCount) || 0), 0);
    absentCount = sessionsOnDate.reduce((sum, s) => sum + (Number(s.absentCount) || 0), 0);
    leaveCount = sessionsOnDate.reduce((sum, s) => sum + (Number(s.leaveCount) || 0), 0);
  } else if (targetDate === today && scope.state.classAttendance.length > 0) {
    const filteredCa = classFilter
      ? scope.state.classAttendance.filter((ca) =>
          ca.gradeSection.toLowerCase().includes(classFilter)
        )
      : scope.state.classAttendance;
    presentCount = filteredCa
      .filter((ca) => ca.status === 'Marked')
      .reduce((sum, ca) => sum + (Number(ca.presentToday) || 0), 0);
    absentCount = filteredCa
      .filter((ca) => ca.status === 'Marked')
      .reduce((sum, ca) => sum + (Number(ca.absentToday) || 0), 0);
  }

  const totalMarked = presentCount + absentCount + leaveCount;
  const dayRatePct = totalMarked > 0 ? Math.round((presentCount / totalMarked) * 100) : 0;

  // Class-wise breakdown on targetDate
  const classBreakdownMap = new Map<
    string,
    { className: string; present: number; absent: number; leave: number; total: number }
  >();
  for (const sess of sessionsOnDate) {
    classBreakdownMap.set(sess.className, {
      className: sess.className,
      present: sess.presentCount,
      absent: sess.absentCount,
      leave: sess.leaveCount,
      total: sess.totalStudents,
    });
  }
  for (const rec of recordsOnDate) {
    if (!classBreakdownMap.has(rec.className)) {
      classBreakdownMap.set(rec.className, {
        className: rec.className,
        present: 0,
        absent: 0,
        leave: 0,
        total: 0,
      });
    }
    if (sessionsOnDate.length === 0) {
      const b = classBreakdownMap.get(rec.className)!;
      b.total += 1;
      if (rec.status === 'Present') b.present += 1;
      else if (rec.status === 'Absent') b.absent += 1;
      else b.leave += 1;
    }
  }

  // Monthly student attendance
  const monthSessions = scope.state.attendanceSessions.filter((s) => {
    if (!s.attendanceDate.startsWith(monthKey)) return false;
    if (classFilter && !s.className.toLowerCase().includes(classFilter)) return false;
    return true;
  });
  const monthRecords = scope.state.attendanceRecords.filter((r) => {
    if (!r.attendanceDate.startsWith(monthKey)) return false;
    if (classFilter && !r.className.toLowerCase().includes(classFilter)) return false;
    return true;
  });

  let monthPresent = 0;
  let monthTotal = 0;
  if (monthSessions.length > 0) {
    monthPresent = monthSessions.reduce((sum, s) => sum + (Number(s.presentCount) || 0), 0);
    monthTotal = monthSessions.reduce((sum, s) => sum + (Number(s.totalStudents) || 0), 0);
  } else if (monthRecords.length > 0) {
    monthPresent = monthRecords.filter((r) => r.status === 'Present').length;
    monthTotal = monthRecords.length;
  }
  const monthlyAttendancePct = monthTotal > 0 ? Math.round((monthPresent / monthTotal) * 100) : 0;

  // Frequently absent students (calculated from real attendanceRecords + stored attendancePct)
  const absentCountByStudent = new Map<string, { absent: number; total: number }>();
  for (const rec of scope.state.attendanceRecords) {
    const stat = absentCountByStudent.get(rec.studentId) ?? { absent: 0, total: 0 };
    stat.total += 1;
    if (rec.status === 'Absent') stat.absent += 1;
    absentCountByStudent.set(rec.studentId, stat);
  }

  const frequentlyAbsentStudents = scope.state.students
    .map((s) => {
      const stat = absentCountByStudent.get(s.id);
      const pct =
        stat && stat.total > 0
          ? Math.round(((stat.total - stat.absent) / stat.total) * 100)
          : s.attendancePct;
      return {
        rollNo: s.rollNo,
        name: s.name,
        grade: s.grade,
        section: s.section,
        attendancePct: pct,
        absentDaysRecorded: stat?.absent ?? 0,
        totalDaysRecorded: stat?.total ?? 0,
      };
    })
    .filter(
      (s) =>
        (s.totalDaysRecorded > 0 && s.attendancePct < threshold) ||
        s.absentDaysRecorded >= 2
    )
    .sort((a, b) => a.attendancePct - b.attendancePct || b.absentDaysRecorded - a.absentDaysRecorded)
    .slice(0, 20);

  // Teacher attendance on targetDate (staff/admin only)
  const includeTeacherAtt = scope.verifiedRole === 'admin' || scope.verifiedRole === 'teacher';
  const teacherAttOnDate = includeTeacherAtt
    ? scope.state.teacherAttendance.filter((ta) => ta.date === targetDate)
    : [];

  return {
    authorized: true,
    schoolName: scope.state.settings.schoolName,
    date: targetDate,
    studentAttendanceOnDate: {
      totalMarked,
      presentCount,
      absentCount,
      leaveCount,
      attendanceRatePct: dayRatePct,
      sessionsMarked: sessionsOnDate.length,
      presentStudents: recordsOnDate
        .filter((r) => r.status === 'Present')
        .slice(0, 40)
        .map((r) => ({ name: r.studentName, rollNo: r.rollNumber, className: r.className })),
      absentStudents: recordsOnDate
        .filter((r) => r.status === 'Absent')
        .slice(0, 40)
        .map((r) => ({ name: r.studentName, rollNo: r.rollNumber, className: r.className })),
      leaveStudents: recordsOnDate
        .filter((r) => r.status === 'Leave')
        .slice(0, 20)
        .map((r) => ({ name: r.studentName, rollNo: r.rollNumber, className: r.className })),
      classWiseBreakdown: Array.from(classBreakdownMap.values()),
    },
    monthlyStudentAttendance: {
      month: monthLabel,
      sessionsCount: monthSessions.length,
      recordsCount: monthRecords.length,
      monthlyAttendancePct,
    },
    frequentlyAbsentStudents,
    teacherAttendanceOnDate: includeTeacherAtt
      ? {
          totalMarked: teacherAttOnDate.length,
          present: teacherAttOnDate.filter((a) => a.status === 'Present').length,
          absent: teacherAttOnDate.filter((a) => a.status === 'Absent').length,
          late: teacherAttOnDate.filter((a) => a.status === 'Late').length,
          halfDay: teacherAttOnDate.filter((a) => a.status === 'Half Day').length,
          absentTeachers: teacherAttOnDate
            .filter((a) => a.status === 'Absent')
            .map((a) => {
              const t = scope.state.teachers.find((tch) => tch.id === a.teacherId);
              return t ? `${t.name} (${t.subject})` : a.teacherId;
            }),
        }
      : { authorized: false },
  };
}

export function queryFeesFinanceIntelligence(
  scope: AuthorizedSchoolScope,
  args: {
    date?: string;
    month?: string;
    statusFilter?: string;
    studentQuery?: string;
  } = {}
) {
  if (scope.verifiedRole === 'teacher') {
    return {
      authorized: false,
      message: 'School fee collection and financial ledger records are restricted to Administrators and Accounts.',
    };
  }

  const transactions = scope.state.feeTransactions;
  const targetDate = args.date ? parseDateFilter(args.date) : getKarachiDateString();
  const { monthKey, monthLabel } = parseMonthFilter(args.month);
  const statusFilter = cleanText(args.statusFilter);
  const studentQuery = cleanText(args.studentQuery).toLowerCase();

  let filtered = transactions;
  if (statusFilter && statusFilter.toLowerCase() !== 'all') {
    filtered = filtered.filter((tx) => tx.status.toLowerCase() === statusFilter.toLowerCase());
  }
  if (studentQuery) {
    filtered = filtered.filter(
      (tx) =>
        tx.studentName.toLowerCase().includes(studentQuery) ||
        tx.receiptNo.toLowerCase().includes(studentQuery) ||
        tx.gradeSection.toLowerCase().includes(studentQuery)
    );
  }

  let totalBilled = 0;
  let totalCollected = 0;
  let totalPending = 0;
  let totalOverdue = 0;
  let dailyCollection = 0;
  let monthlyCollection = 0;

  const studentPendingMap = new Map<
    string,
    {
      studentName: string;
      gradeSection: string;
      challansCount: number;
      totalBalancePKR: number;
      statuses: Set<string>;
      latestDueDate: string;
    }
  >();

  for (const tx of filtered) {
    const { netPayable, paid, balance } = getTxAmounts(tx);
    totalBilled += netPayable;
    if (tx.status === 'Collected' || tx.status === 'Partial') {
      totalCollected += paid;
    }
    if (tx.status === 'Pending' || tx.status === 'Partial') {
      totalPending += balance;
    } else if (tx.status === 'Overdue') {
      totalOverdue += balance;
    }

    const paidDateIso = toIsoDate(tx.paidDate) || tx.paidDate || '';
    if (paid > 0 && paidDateIso === targetDate) {
      dailyCollection += paid;
    }
    if (paid > 0 && (matchDateInMonth(tx.paidDate, monthKey) || (!tx.paidDate && matchDateInMonth(tx.dueDate, monthKey)))) {
      monthlyCollection += paid;
    }

    if (balance > 0) {
      const key = `${tx.studentName.trim().toLowerCase()}__${tx.gradeSection.trim().toLowerCase()}`;
      const existing = studentPendingMap.get(key) ?? {
        studentName: tx.studentName,
        gradeSection: tx.gradeSection,
        challansCount: 0,
        totalBalancePKR: 0,
        statuses: new Set<string>(),
        latestDueDate: tx.dueDate,
      };
      existing.challansCount += 1;
      existing.totalBalancePKR += balance;
      existing.statuses.add(tx.status);
      existing.latestDueDate = tx.dueDate;
      studentPendingMap.set(key, existing);
    }
  }

  const studentWisePending = Array.from(studentPendingMap.values())
    .map((item) => ({
      studentName: item.studentName,
      gradeSection: item.gradeSection,
      challansCount: item.challansCount,
      pendingBalancePKR: item.totalBalancePKR,
      statuses: Array.from(item.statuses).join(', '),
      dueDate: item.latestDueDate,
    }))
    .sort((a, b) => b.pendingBalancePKR - a.pendingBalancePKR)
    .slice(0, 35);

  const isAdmin = scope.verifiedRole === 'admin';
  const payrollPaid = isAdmin
    ? scope.state.teacherSalaries
        .filter((s) => s.status === 'Paid')
        .reduce((sum, s) => sum + (Number(s.netSalary) || 0), 0)
    : 0;
  const payrollPending = isAdmin
    ? scope.state.teacherSalaries
        .filter((s) => s.status === 'Pending')
        .reduce((sum, s) => sum + (Number(s.netSalary) || 0), 0)
    : 0;
  const baseTeacherSalaryMonthly = isAdmin
    ? scope.state.teachers.reduce((sum, t) => sum + (Number(t.monthlySalary) || 0), 0)
    : 0;

  return {
    authorized: true,
    schoolName: scope.state.settings.schoolName,
    totalChallans: filtered.length,
    totalsPKR: {
      totalBilled,
      totalCollected,
      totalPending,
      totalOverdue,
      totalOutstanding: totalPending + totalOverdue,
      collectionRatePct: totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 0,
    },
    dailyCollectionPKR: {
      date: targetDate,
      collected: dailyCollection,
    },
    monthlyCollectionPKR: {
      month: monthLabel,
      collected: monthlyCollection,
    },
    studentWisePending,
    expensesAndIncome: isAdmin
      ? {
          feeIncomeCollectedPKR: totalCollected,
          teacherPayrollPaidPKR: payrollPaid,
          teacherPayrollPendingPKR: payrollPending,
          monthlyTeacherSalaryCommitmentPKR: baseTeacherSalaryMonthly,
          netPositionAfterPaidPayrollPKR: totalCollected - payrollPaid,
          note: 'General non-payroll operating expenses are not stored in a separate expenses table in this system.',
        }
      : undefined,
  };
}

export function queryExamIntelligence(
  scope: AuthorizedSchoolScope,
  args: {
    examQuery?: string;
    gradeFilter?: string;
    studentQuery?: string;
    topN?: number;
  } = {}
) {
  const exams = scope.state.exams;
  const examQuery = cleanText(args.examQuery).toLowerCase();
  const gradeFilter = cleanText(args.gradeFilter).toLowerCase();
  const studentQuery = cleanText(args.studentQuery).toLowerCase();
  const topN = Math.min(20, Math.max(1, Number(args.topN) || 10));

  const matchedExams = examQuery
    ? exams.filter((e) => e.title.toLowerCase().includes(examQuery))
    : exams;
  const matchedExamIds = new Set(matchedExams.map((e) => e.id));

  let marks = scope.state.examMarks.filter((m) =>
    examQuery && matchedExamIds.size > 0 ? matchedExamIds.has(m.examId) : true
  );

  if (gradeFilter) {
    marks = marks.filter((m) => m.grade.toLowerCase().includes(gradeFilter));
  }
  if (studentQuery) {
    marks = marks.filter(
      (m) =>
        m.studentName.toLowerCase().includes(studentQuery) ||
        m.rollNo.toLowerCase().includes(studentQuery)
    );
  }

  const enriched = marks.map((m) => {
    const exam = exams.find((e) => e.id === m.examId);
    const scored = scoreExamMark(m);
    return {
      examTitle: exam?.title || 'Exam',
      studentName: m.studentName,
      rollNo: m.rollNo,
      grade: m.grade,
      subjects: m.subjects,
      ...scored,
    };
  });

  const sortedDesc = [...enriched].sort((a, b) => b.percentage - a.percentage);
  const sortedAsc = [...enriched].sort((a, b) => a.percentage - b.percentage);

  const passedCount = enriched.filter((e) => e.passed).length;
  const failedCount = enriched.length - passedCount;
  const avgPct =
    enriched.length > 0
      ? Math.round((enriched.reduce((s, e) => s + e.percentage, 0) / enriched.length) * 10) / 10
      : 0;

  // Class-wise aggregation
  const classAgg = new Map<
    string,
    { grade: string; count: number; totalPct: number; passed: number; highest: number; lowest: number }
  >();
  for (const item of enriched) {
    const curr = classAgg.get(item.grade) ?? {
      grade: item.grade,
      count: 0,
      totalPct: 0,
      passed: 0,
      highest: 0,
      lowest: 100,
    };
    curr.count += 1;
    curr.totalPct += item.percentage;
    if (item.passed) curr.passed += 1;
    curr.highest = Math.max(curr.highest, item.percentage);
    curr.lowest = Math.min(curr.lowest, item.percentage);
    classAgg.set(item.grade, curr);
  }

  const classWiseResults = Array.from(classAgg.values()).map((c) => ({
    grade: c.grade,
    studentsEvaluated: c.count,
    averagePct: Math.round((c.totalPct / c.count) * 10) / 10,
    passPct: Math.round((c.passed / c.count) * 100),
    highestPct: c.highest,
    lowestPct: c.lowest,
  }));

  // Subject-wise aggregation
  const subjectKeys = [
    { key: 'english' as const, label: 'English' },
    { key: 'urdu' as const, label: 'Urdu' },
    { key: 'mathematics' as const, label: 'Mathematics' },
    { key: 'science' as const, label: 'Science' },
    { key: 'islamiat' as const, label: 'Islamiat' },
    { key: 'computer' as const, label: 'Computer' },
  ];

  const subjectWisePerformance =
    enriched.length > 0
      ? subjectKeys.map(({ key, label }) => {
          const scores = enriched.map((e) => Number(e.subjects[key]) || 0);
          const avg = Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10;
          const passCnt = scores.filter((sc) => sc >= 50).length;
          return {
            subject: label,
            averageMarksOutOf100: avg,
            passPct: Math.round((passCnt / scores.length) * 100),
            highest: Math.max(...scores),
            lowest: Math.min(...scores),
          };
        })
      : [];

  return {
    authorized: true,
    schoolName: scope.state.settings.schoolName,
    passCriterion: '50% overall (Grade D or above; below 50% is F)',
    scheduledExams: matchedExams.map((e) => ({
      title: e.title,
      date: e.date,
      grades: e.grades,
      totalSubjects: e.totalSubjects,
      venue: e.venue,
      status: e.status,
    })),
    summary: {
      totalResultEntries: enriched.length,
      passedCount,
      failedCount,
      passPercentage: enriched.length > 0 ? Math.round((passedCount / enriched.length) * 1000) / 10 : 0,
      failPercentage: enriched.length > 0 ? Math.round((failedCount / enriched.length) * 1000) / 10 : 0,
      overallAveragePct: avgPct,
    },
    topStudents: sortedDesc.slice(0, topN).map((s, idx) => ({
      rank: idx + 1,
      studentName: s.studentName,
      rollNo: s.rollNo,
      grade: s.grade,
      examTitle: s.examTitle,
      totalObtained: s.totalObtained,
      maxTotal: s.maxTotal,
      percentage: s.percentage,
      gradeLetter: s.gradeLetter,
    })),
    lowestPerformingStudents: sortedAsc.slice(0, 10).map((s) => ({
      studentName: s.studentName,
      rollNo: s.rollNo,
      grade: s.grade,
      examTitle: s.examTitle,
      totalObtained: s.totalObtained,
      maxTotal: s.maxTotal,
      percentage: s.percentage,
      gradeLetter: s.gradeLetter,
      passed: s.passed,
    })),
    classWiseResults,
    subjectWisePerformance,
    matchedStudentResults: studentQuery ? sortedDesc.slice(0, 15) : undefined,
  };
}

export function queryTimetableAndSchoolInfo(
  scope: AuthorizedSchoolScope,
  args: {
    day?: string;
    gradeFilter?: string;
    teacherFilter?: string;
  } = {}
) {
  const todayIso = getKarachiDateString();
  const todayWeekday = getIsoWeekdayLabel(todayIso);
  const rawDay = cleanText(args.day);
  const targetDay =
    !rawDay || rawDay.toLowerCase() === 'today' ? todayWeekday : rawDay;

  const gradeFilter = cleanText(args.gradeFilter).toLowerCase();
  const teacherFilter = cleanText(args.teacherFilter).toLowerCase();

  let slots = scope.state.timetable;
  if (targetDay && targetDay.toLowerCase() !== 'all') {
    slots = slots.filter((s) => s.day.toLowerCase() === targetDay.toLowerCase());
  }
  if (gradeFilter) {
    slots = slots.filter((s) => s.gradeSection.toLowerCase().includes(gradeFilter));
  }
  if (teacherFilter) {
    slots = slots.filter((s) => s.teacher.toLowerCase().includes(teacherFilter));
  }

  const classSet = new Set<string>();
  for (const c of scope.state.classes) {
    if (c.className) classSet.add(c.className);
  }
  for (const s of scope.state.students) {
    if (s.grade) classSet.add(s.section ? `${s.grade} - ${s.section}` : s.grade);
  }

  const settings = scope.state.settings;

  return {
    authorized: true,
    todayDateKarachi: todayIso,
    todayWeekday,
    isSundayHoliday: targetDay.toLowerCase() === 'sun',
    schoolInformation: {
      schoolName: settings.schoolName,
      principalName: settings.principalName,
      academicYear: settings.academicYear,
      contactEmail: settings.contactEmail,
      contactPhone: settings.contactPhone,
      address: settings.address,
      attendanceThresholdPct: settings.attendanceThreshold,
    },
    availableClassesAndSections: Array.from(classSet),
    timetableSlots: slots.slice(0, 60).map((s) => ({
      day: s.day,
      time: s.time,
      subject: s.subject,
      teacher: s.teacher,
      gradeSection: s.gradeSection,
      room: s.room,
    })),
    upcomingExams: scope.state.exams
      .filter((e) => e.status !== 'Completed')
      .slice(0, 10)
      .map((e) => ({
        title: e.title,
        date: e.date,
        grades: e.grades,
        venue: e.venue,
        status: e.status,
      })),
    recentAnnouncements: scope.state.announcements.slice(0, 10).map((a) => ({
      title: a.title,
      date: a.date,
      audience: a.audience,
      details: a.details,
    })),
  };
}

export function querySchoolAdvisorInsights(
  scope: AuthorizedSchoolScope,
  focus: string = 'all'
) {
  const insights: Array<{ area: string; severity: 'high' | 'medium' | 'info'; observation: string; recommendation: string }> = [];
  const today = getKarachiDateString();
  const threshold = scope.state.settings.attendanceThreshold || 85;
  const students = scope.state.students;
  const teachers = scope.state.teachers;

  if (students.length === 0 && teachers.length === 0 && scope.state.feeTransactions.length === 0) {
    return {
      authorized: true,
      schoolName: scope.state.settings.schoolName,
      insights: [
        {
          area: 'Onboarding',
          severity: 'info',
          observation: 'No student, teacher, attendance, or fee records are currently stored in this school workspace.',
          recommendation: 'Add students, faculty, and fee challans in the portal so the AI Advisor can analyze live performance and trends.',
        },
      ],
    };
  }

  // 1. Attendance advisor
  if (focus === 'all' || focus === 'attendance') {
    const att = queryAttendanceIntelligence(scope, { date: today });
    if (att.studentAttendanceOnDate.totalMarked === 0 && students.length > 0 && getIsoWeekdayLabel(today) !== 'Sun') {
      insights.push({
        area: 'Attendance',
        severity: 'high',
        observation: `Today's (${today}) student attendance has not been marked yet for ${students.length} enrolled students.`,
        recommendation: 'Remind class teachers to submit today’s attendance register before mid-day.',
      });
    } else if (att.studentAttendanceOnDate.totalMarked > 0 && att.studentAttendanceOnDate.attendanceRatePct < threshold) {
      insights.push({
        area: 'Attendance',
        severity: 'high',
        observation: `Today's attendance rate is ${att.studentAttendanceOnDate.attendanceRatePct}% (${att.studentAttendanceOnDate.absentCount} absent), below the ${threshold}% target.`,
        recommendation: 'Send WhatsApp absent alerts from Notifications to parents of absent students.',
      });
    }

    if (att.frequentlyAbsentStudents.length > 0) {
      const names = att.frequentlyAbsentStudents
        .slice(0, 5)
        .map((s) => `${s.name} (${s.grade}: ${s.attendancePct}%)`)
        .join(', ');
      insights.push({
        area: 'Attendance',
        severity: 'medium',
        observation: `${att.frequentlyAbsentStudents.length} student(s) are below the ${threshold}% attendance threshold or have repeated absences: ${names}.`,
        recommendation: 'Schedule parent counseling or follow-up calls for chronic absenteeism.',
      });
    }
  }

  // 2. Fees advisor (admin only)
  if ((focus === 'all' || focus === 'fees') && scope.verifiedRole === 'admin') {
    const fees = queryFeesFinanceIntelligence(scope, {});
    if (fees.authorized && fees.totalsPKR) {
      const outstanding = fees.totalsPKR.totalOutstanding;
      if (fees.totalsPKR.totalOverdue > 0) {
        const topOverdue = fees.studentWisePending
          .slice(0, 3)
          .map((s) => `${s.studentName} (${formatPKR(s.pendingBalancePKR)})`)
          .join(', ');
        insights.push({
          area: 'Fees & Recovery',
          severity: 'high',
          observation: `${formatPKR(fees.totalsPKR.totalOverdue)} is overdue and ${formatPKR(outstanding)} total is outstanding across ${fees.studentWisePending.length} student account(s). Top balances: ${topOverdue}.`,
          recommendation: 'Prioritize WhatsApp fee reminders and partial payment installment plans for overdue challans.',
        });
      } else if (fees.totalsPKR.totalPending > 0) {
        insights.push({
          area: 'Fees & Recovery',
          severity: 'medium',
          observation: `${formatPKR(fees.totalsPKR.totalPending)} in pending fees remains to be collected (current collection rate: ${fees.totalsPKR.collectionRatePct}%).`,
          recommendation: 'Send due-date reminders 3 days ahead of challan deadlines to boost timely collection.',
        });
      }
    }
  }

  // 3. Academics / Exam advisor
  if (focus === 'all' || focus === 'academics') {
    const ex = queryExamIntelligence(scope, {});
    if (ex.summary.totalResultEntries > 0) {
      if (ex.summary.failedCount > 0) {
        insights.push({
          area: 'Academics',
          severity: ex.summary.failPercentage > 25 ? 'high' : 'medium',
          observation: `${ex.summary.failedCount} out of ${ex.summary.totalResultEntries} exam entries scored below 50% (Pass rate: ${ex.summary.passPercentage}%).`,
          recommendation: 'Arrange remedial coaching and parent review meetings for students scoring below 50%.',
        });
      }
      const weakSubject = [...ex.subjectWisePerformance].sort(
        (a, b) => a.averageMarksOutOf100 - b.averageMarksOutOf100
      )[0];
      if (weakSubject && weakSubject.averageMarksOutOf100 < 65) {
        insights.push({
          area: 'Academics',
          severity: 'medium',
          observation: `${weakSubject.subject} has the lowest average score at ${weakSubject.averageMarksOutOf100}/100 (${weakSubject.passPct}% pass rate).`,
          recommendation: `Review ${weakSubject.subject} lesson pacing and assign extra weekly practice worksheets.`,
        });
      }
    }
  }

  // 4. Staff advisor (admin only)
  if ((focus === 'all' || focus === 'staff') && scope.verifiedRole === 'admin') {
    const tch = queryTeacherIntelligence(scope, {});
    if (tch.authorized && 'onLeaveTeachers' in tch && (tch.onLeaveTeachers ?? 0) > 0) {
      insights.push({
        area: 'Staffing',
        severity: 'info',
        observation: `${tch.onLeaveTeachers} teacher(s) are currently marked On Leave.`,
        recommendation: 'Verify substitute coverage in the Timetable module so classes are not left unattended.',
      });
    }
    if (
      tch.authorized &&
      'salarySummary' in tch &&
      tch.salarySummary &&
      'pendingPayrollPKR' in tch.salarySummary &&
      (tch.salarySummary.pendingPayrollPKR ?? 0) > 0
    ) {
      insights.push({
        area: 'Payroll',
        severity: 'medium',
        observation: `${formatPKR(tch.salarySummary.pendingPayrollPKR ?? 0)} in teacher payroll records is currently marked Pending.`,
        recommendation: 'Review Faculty Payroll before month-end disbursement.',
      });
    }
  }

  if (insights.length === 0) {
    insights.push({
      area: 'Overall Status',
      severity: 'info',
      observation: 'All tracked school metrics in your workspace are within healthy ranges with no urgent alerts detected.',
      recommendation: 'Continue regular attendance marking and timely fee/exam updates.',
    });
  }

  return {
    authorized: true,
    schoolName: scope.state.settings.schoolName,
    insights,
  };
}

// ============================================================================
// STRUCTURED REPORT GENERATOR (FOR IN-CHAT PREVIEW & PDF DOWNLOAD)
// ============================================================================

export function buildStructuredReport(
  scope: AuthorizedSchoolScope,
  args: {
    reportType: AIReportType;
    date?: string;
    month?: string;
    classFilter?: string;
  }
): { authorized: true; report: AIReportPayload } | { authorized: false; message: string } {
  const { reportType } = args;
  const settings = scope.state.settings;
  const today = parseDateFilter(args.date);
  const { monthKey, monthLabel } = parseMonthFilter(args.month);
  const generatedAt = `${today} PKT`;
  const sourceNote =
    scope.dataSource === 'supabase_live'
      ? `Verified live database records for ${settings.schoolName} (${scope.verifiedEmail})`
      : `Verified isolated school workspace for ${settings.schoolName} (${scope.verifiedEmail})`;

  if (
    (scope.verifiedRole === 'teacher' && reportType === 'fee_collection') ||
    ((scope.verifiedRole === 'student' || scope.verifiedRole === 'parent') &&
      reportType === 'teacher_attendance')
  ) {
    return {
      authorized: false,
      message: `Your role (${scope.verifiedRole}) does not have permission to generate ${reportType.replace('_', ' ')} reports.`,
    };
  }

  const advisor = querySchoolAdvisorInsights(scope, 'all');
  const advisorStrings = advisor.insights.map(
    (i) => `[${i.area}] ${i.observation} Recommended action: ${i.recommendation}`
  );

  if (reportType === 'daily_school') {
    const att = queryAttendanceIntelligence(scope, { date: today, classFilter: args.classFilter });
    const fees =
      scope.verifiedRole === 'admin'
        ? queryFeesFinanceIntelligence(scope, { date: today })
        : null;
    const tt = queryTimetableAndSchoolInfo(scope, { day: getIsoWeekdayLabel(today) });

    return {
      authorized: true,
      report: {
        id: `rep-daily-${Date.now()}`,
        reportType,
        title: `Daily School Operations Report (${today})`,
        schoolName: settings.schoolName,
        academicYear: settings.academicYear,
        principalName: settings.principalName,
        generatedAt,
        periodLabel: today,
        summaryMetrics: [
          { label: 'Total Students', value: String(scope.state.students.length) },
          {
            label: 'Student Attendance',
            value: `${att.studentAttendanceOnDate.attendanceRatePct}%`,
            note: `${att.studentAttendanceOnDate.presentCount} P / ${att.studentAttendanceOnDate.absentCount} A`,
          },
          ...(scope.verifiedRole === 'admin' && fees?.authorized && fees.totalsPKR
            ? [
                {
                  label: "Today's Fee Collection",
                  value: formatPKR(fees.dailyCollectionPKR?.collected ?? 0),
                },
                {
                  label: 'Total Outstanding Fees',
                  value: formatPKR(fees.totalsPKR.totalOutstanding),
                },
              ]
            : [
                {
                  label: 'Scheduled Classes Today',
                  value: String(tt.timetableSlots.length),
                },
              ]),
        ],
        tables: [
          {
            title: `Class-Wise Student Attendance (${today})`,
            columns: ['Class', 'Present', 'Absent', 'Leave', 'Total Marked'],
            rows:
              att.studentAttendanceOnDate.classWiseBreakdown.length > 0
                ? att.studentAttendanceOnDate.classWiseBreakdown.map((c) => [
                    c.className,
                    c.present,
                    c.absent,
                    c.leave,
                    c.total,
                  ])
                : [['No attendance sessions marked for this date', '-', '-', '-', '-']],
          },
          {
            title: `Absent Students (${today})`,
            columns: ['Roll No', 'Student Name', 'Class'],
            rows:
              att.studentAttendanceOnDate.absentStudents.length > 0
                ? att.studentAttendanceOnDate.absentStudents.map((s) => [
                    s.rollNo,
                    s.name,
                    s.className,
                  ])
                : [['None recorded', '-', '-']],
          },
        ],
        advisorInsights: advisorStrings,
        dataSourceNote: sourceNote,
      },
    };
  }

  if (reportType === 'weekly_school') {
    const startDate = shiftIsoDate(today, -6);
    const weekSessions = scope.state.attendanceSessions.filter(
      (s) => s.attendanceDate >= startDate && s.attendanceDate <= today
    );
    const weekPresent = weekSessions.reduce((s, r) => s + (Number(r.presentCount) || 0), 0);
    const weekTotal = weekSessions.reduce((s, r) => s + (Number(r.totalStudents) || 0), 0);
    const weekAttPct = weekTotal > 0 ? Math.round((weekPresent / weekTotal) * 100) : 0;

    const weekCollected =
      scope.verifiedRole === 'admin'
        ? scope.state.feeTransactions.reduce((sum, tx) => {
            const pDate = toIsoDate(tx.paidDate) || tx.paidDate || '';
            if (pDate >= startDate && pDate <= today) {
              return sum + getTxAmounts(tx).paid;
            }
            return sum;
          }, 0)
        : 0;

    return {
      authorized: true,
      report: {
        id: `rep-weekly-${Date.now()}`,
        reportType,
        title: `Weekly School Summary Report (${startDate} to ${today})`,
        schoolName: settings.schoolName,
        academicYear: settings.academicYear,
        principalName: settings.principalName,
        generatedAt,
        periodLabel: `${startDate} to ${today}`,
        summaryMetrics: [
          { label: 'Total Students', value: String(scope.state.students.length) },
          { label: 'Weekly Attendance Rate', value: `${weekAttPct}%`, note: `${weekSessions.length} sessions` },
          ...(scope.verifiedRole === 'admin'
            ? [
                { label: 'Weekly Fee Collection', value: formatPKR(weekCollected) },
                { label: 'Active Teachers', value: String(scope.state.teachers.filter((t) => t.status === 'Active').length) },
              ]
            : []),
        ],
        tables: [
          {
            title: 'Attendance Sessions Recorded This Week',
            columns: ['Date', 'Class', 'Present', 'Absent', 'Leave', 'Total'],
            rows:
              weekSessions.length > 0
                ? weekSessions.slice(0, 25).map((s) => [
                    s.attendanceDate,
                    s.className,
                    s.presentCount,
                    s.absentCount,
                    s.leaveCount,
                    s.totalStudents,
                  ])
                : [['No attendance sessions found in this 7-day range', '-', '-', '-', '-', '-']],
          },
        ],
        advisorInsights: advisorStrings,
        dataSourceNote: sourceNote,
      },
    };
  }

  if (reportType === 'monthly_school') {
    const stuIntel = queryStudentIntelligence(scope, { includeList: false });
    const att = queryAttendanceIntelligence(scope, { month: monthKey });
    const fees =
      scope.verifiedRole === 'admin'
        ? queryFeesFinanceIntelligence(scope, { month: monthKey })
        : null;
    const ex = queryExamIntelligence(scope, {});

    return {
      authorized: true,
      report: {
        id: `rep-monthly-${Date.now()}`,
        reportType,
        title: `Monthly School Performance Report — ${monthLabel}`,
        schoolName: settings.schoolName,
        academicYear: settings.academicYear,
        principalName: settings.principalName,
        generatedAt,
        periodLabel: monthLabel,
        summaryMetrics: [
          {
            label: 'Enrolled Students',
            value: String(stuIntel.totalStudentsInSchool),
            note: `${stuIntel.statusBreakdown.active} Active`,
          },
          {
            label: `${monthLabel} Attendance`,
            value: `${att.monthlyStudentAttendance.monthlyAttendancePct}%`,
            note: `${att.monthlyStudentAttendance.sessionsCount} sessions`,
          },
          ...(scope.verifiedRole === 'admin' && fees?.authorized && fees.totalsPKR
            ? [
                {
                  label: `${monthLabel} Fee Collected`,
                  value: formatPKR(fees.monthlyCollectionPKR?.collected ?? 0),
                },
                {
                  label: 'Total Pending + Overdue',
                  value: formatPKR(fees.totalsPKR.totalOutstanding),
                },
              ]
            : [
                {
                  label: 'Exam Pass Rate',
                  value: `${ex.summary.passPercentage}%`,
                },
              ]),
        ],
        tables: [
          {
            title: 'Class-Wise Enrollment Breakdown',
            columns: ['Class / Grade', 'Total Students', 'Active', 'Sections'],
            rows:
              stuIntel.classWiseCounts.length > 0
                ? stuIntel.classWiseCounts.map((c) => [
                    c.grade,
                    c.total,
                    c.active,
                    c.sections.map((sec) => `${sec.section}(${sec.count})`).join(', '),
                  ])
                : [['No student records found', 0, 0, '-']],
          },
          ...(scope.verifiedRole === 'admin' && fees?.authorized && fees.studentWisePending
            ? [
                {
                  title: 'Top Outstanding Fee Accounts',
                  columns: ['Student Name', 'Class', 'Status', 'Due Date', 'Balance (PKR)'],
                  rows:
                    fees.studentWisePending.length > 0
                      ? fees.studentWisePending
                          .slice(0, 15)
                          .map((f) => [
                            f.studentName,
                            f.gradeSection,
                            f.statuses,
                            f.dueDate,
                            formatPKR(f.pendingBalancePKR),
                          ])
                      : [['All fee accounts settled or no challans issued', '-', '-', '-', formatPKR(0)]],
                },
              ]
            : []),
        ],
        advisorInsights: advisorStrings,
        dataSourceNote: sourceNote,
      },
    };
  }

  if (reportType === 'student_attendance') {
    const att = queryAttendanceIntelligence(scope, {
      date: today,
      month: monthKey,
      classFilter: args.classFilter,
    });
    return {
      authorized: true,
      report: {
        id: `rep-stu-att-${Date.now()}`,
        reportType,
        title: `Student Attendance Report (${monthLabel} · As of ${today})`,
        schoolName: settings.schoolName,
        academicYear: settings.academicYear,
        principalName: settings.principalName,
        generatedAt,
        periodLabel: `${monthLabel} (Date: ${today})`,
        summaryMetrics: [
          { label: `Rate on ${today}`, value: `${att.studentAttendanceOnDate.attendanceRatePct}%` },
          { label: 'Present / Absent', value: `${att.studentAttendanceOnDate.presentCount} / ${att.studentAttendanceOnDate.absentCount}` },
          { label: `${monthLabel} Average`, value: `${att.monthlyStudentAttendance.monthlyAttendancePct}%` },
          { label: 'Frequently Absent', value: String(att.frequentlyAbsentStudents.length) },
        ],
        tables: [
          {
            title: `Class-Wise Attendance (${today})`,
            columns: ['Class', 'Present', 'Absent', 'Leave', 'Total'],
            rows:
              att.studentAttendanceOnDate.classWiseBreakdown.length > 0
                ? att.studentAttendanceOnDate.classWiseBreakdown.map((c) => [
                    c.className,
                    c.present,
                    c.absent,
                    c.leave,
                    c.total,
                  ])
                : [['No sessions marked on this date', '-', '-', '-', '-']],
          },
          {
            title: `Students Below ${settings.attendanceThreshold}% Attendance / Repeated Absences`,
            columns: ['Roll No', 'Name', 'Class', 'Attendance %', 'Absences Recorded'],
            rows:
              att.frequentlyAbsentStudents.length > 0
                ? att.frequentlyAbsentStudents.map((s) => [
                    s.rollNo,
                    s.name,
                    `${s.grade} ${s.section}`,
                    `${s.attendancePct}%`,
                    s.absentDaysRecorded,
                  ])
                : [['No chronic absenteeism flagged', '-', '-', '-', '-']],
          },
        ],
        advisorInsights: advisorStrings,
        dataSourceNote: sourceNote,
      },
    };
  }

  if (reportType === 'teacher_attendance') {
    const tch = queryTeacherIntelligence(scope, { month: monthKey, includeSalaries: false });
    if (!tch.authorized || !('todayTeacherAttendance' in tch)) {
      return { authorized: false, message: 'Teacher attendance report is restricted.' };
    }
    return {
      authorized: true,
      report: {
        id: `rep-tch-att-${Date.now()}`,
        reportType,
        title: `Teacher Attendance Report — ${monthLabel}`,
        schoolName: settings.schoolName,
        academicYear: settings.academicYear,
        principalName: settings.principalName,
        generatedAt,
        periodLabel: `${monthLabel} (Today: ${today})`,
        summaryMetrics: [
          { label: 'Total Faculty', value: String(tch.totalTeachers) },
          { label: 'Present Today', value: String(tch.todayTeacherAttendance.present) },
          { label: 'Absent / Late Today', value: `${tch.todayTeacherAttendance.absent} / ${tch.todayTeacherAttendance.late}` },
          { label: `${monthLabel} Records`, value: String(tch.monthlyTeacherAttendance.totalEntries) },
        ],
        tables: [
          {
            title: `Teacher Attendance Log (${today})`,
            columns: ['Teacher', 'Status', 'Check-In', 'Check-Out', 'Remarks'],
            rows:
              tch.todayTeacherAttendance.records.length > 0
                ? tch.todayTeacherAttendance.records.map((r) => [
                    r.teacherName,
                    r.status,
                    r.checkIn || '—',
                    r.checkOut || '—',
                    r.remarks || '—',
                  ])
                : [['No teacher attendance marked on this date', '-', '-', '-', '-']],
          },
        ],
        advisorInsights: advisorStrings,
        dataSourceNote: sourceNote,
      },
    };
  }

  if (reportType === 'fee_collection') {
    const fees = queryFeesFinanceIntelligence(scope, { month: monthKey, date: today });
    if (!fees.authorized || !fees.totalsPKR) {
      return { authorized: false, message: 'Fee collection reports are restricted to administrators.' };
    }
    return {
      authorized: true,
      report: {
        id: `rep-fees-${Date.now()}`,
        reportType,
        title: `Fee Collection & Financial Summary — ${monthLabel}`,
        schoolName: settings.schoolName,
        academicYear: settings.academicYear,
        principalName: settings.principalName,
        generatedAt,
        periodLabel: monthLabel,
        summaryMetrics: [
          { label: 'Total Collected', value: formatPKR(fees.totalsPKR.totalCollected), note: `${fees.totalsPKR.collectionRatePct}% recovery` },
          { label: `${monthLabel} Collection`, value: formatPKR(fees.monthlyCollectionPKR?.collected ?? 0) },
          { label: 'Pending Fees', value: formatPKR(fees.totalsPKR.totalPending) },
          { label: 'Overdue Fees', value: formatPKR(fees.totalsPKR.totalOverdue) },
        ],
        tables: [
          {
            title: 'Student-Wise Pending & Overdue Fees',
            columns: ['Student Name', 'Class / Section', 'Challans', 'Status', 'Due Date', 'Balance Remaining'],
            rows:
              fees.studentWisePending.length > 0
                ? fees.studentWisePending.map((s) => [
                    s.studentName,
                    s.gradeSection,
                    s.challansCount,
                    s.statuses,
                    s.dueDate,
                    formatPKR(s.pendingBalancePKR),
                  ])
                : [['No pending or overdue fees', '-', '-', '-', '-', formatPKR(0)]],
          },
          ...(fees.expensesAndIncome
            ? [
                {
                  title: 'Income vs Faculty Payroll Summary',
                  columns: ['Category', 'Amount (PKR)'],
                  rows: [
                    ['Total Fee Income Collected', formatPKR(fees.expensesAndIncome.feeIncomeCollectedPKR)],
                    ['Teacher Payroll Paid', formatPKR(fees.expensesAndIncome.teacherPayrollPaidPKR)],
                    ['Teacher Payroll Pending', formatPKR(fees.expensesAndIncome.teacherPayrollPendingPKR)],
                    ['Net After Paid Payroll', formatPKR(fees.expensesAndIncome.netPositionAfterPaidPayrollPKR)],
                  ],
                },
              ]
            : []),
        ],
        advisorInsights: advisorStrings,
        dataSourceNote: sourceNote,
      },
    };
  }

  // exam_performance
  const ex = queryExamIntelligence(scope, { gradeFilter: args.classFilter, topN: 10 });
  return {
    authorized: true,
    report: {
      id: `rep-exam-${Date.now()}`,
      reportType: 'exam_performance',
      title: `Examination Performance Report${args.classFilter ? ` (${args.classFilter})` : ''}`,
      schoolName: settings.schoolName,
      academicYear: settings.academicYear,
      principalName: settings.principalName,
      generatedAt,
      periodLabel: settings.academicYear,
      summaryMetrics: [
        { label: 'Students Evaluated', value: String(ex.summary.totalResultEntries) },
        { label: 'Pass Rate (>=50%)', value: `${ex.summary.passPercentage}%`, note: `${ex.summary.passedCount} Passed` },
        { label: 'Fail Rate (<50%)', value: `${ex.summary.failPercentage}%`, note: `${ex.summary.failedCount} Failed` },
        { label: 'Average Score', value: `${ex.summary.overallAveragePct}%` },
      ],
      tables: [
        {
          title: 'Top 10 Performing Students',
          columns: ['Rank', 'Student', 'Roll No', 'Class', 'Exam', 'Marks', 'Percentage', 'Grade'],
          rows:
            ex.topStudents.length > 0
              ? ex.topStudents.map((s) => [
                  s.rank,
                  s.studentName,
                  s.rollNo,
                  s.grade,
                  s.examTitle,
                  `${s.totalObtained}/${s.maxTotal}`,
                  `${s.percentage}%`,
                  s.gradeLetter,
                ])
              : [['No exam marks recorded yet', '-', '-', '-', '-', '-', '-', '-']],
        },
        {
          title: 'Subject-Wise Performance',
          columns: ['Subject', 'Average (/100)', 'Pass %', 'Highest', 'Lowest'],
          rows:
            ex.subjectWisePerformance.length > 0
              ? ex.subjectWisePerformance.map((sub) => [
                  sub.subject,
                  sub.averageMarksOutOf100,
                  `${sub.passPct}%`,
                  sub.highest,
                  sub.lowest,
                ])
              : [['No subject marks recorded yet', '-', '-', '-', '-']],
        },
      ],
      advisorInsights: advisorStrings,
      dataSourceNote: sourceNote,
    },
  };
}
