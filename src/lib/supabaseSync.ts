import { supabase } from './supabase';
import type { AuthUser } from '../components/SignInPage';
import type {
  AIChatRecord,
  Announcement,
  AttendanceSessionRecord,
  BookIssueDetails,
  ExamMarkRecord,
  ExamSchedule,
  FeeTransaction,
  LibraryBook,
  SchoolClassRecord,
  SchoolSettings,
  SchoolState,
  StudentAttendanceEntry,
  StudentAttendanceStatus,
  StudentDocument,
  StudentRecord,
  SubjectMarks,
  TeacherAttendanceRecord,
  TeacherAttendanceStatus,
  TeacherRecord,
  TeacherSalaryRecord,
  TimetableSlot,
  UserRole,
} from '../types/school';
import { getKarachiDateString } from '../utils/dateKarachi';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value?: string | null): boolean {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

export function toIsoDate(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  // Handle formats like "15 Feb, 2025" or "08 Feb 2025"
  const humanMatch = trimmed.match(/^(\d{1,2})\s+([A-Za-z]{3}),?\s+(\d{4})$/);
  if (humanMatch) {
    const day = humanMatch[1].padStart(2, '0');
    const month = MONTH_MAP[humanMatch[2].toLowerCase()];
    const year = humanMatch[3];
    if (month) return `${year}-${month}-${day}`;
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  return null;
}

function getRoleLabel(role: UserRole): string {
  switch (role) {
    case 'teacher':
      return 'Teacher';
    case 'student':
      return 'Student';
    case 'parent':
      return 'Parent';
    default:
      return 'Admin';
  }
}

export interface SyncUserResult {
  user: AuthUser;
  error: string | null;
}

/**
 * Saves or retrieves a portal user in public.users (`id`, `email`, `name`, `role`, `linked_student_id`, `linked_teacher_id`).
 * Uses `email` as the natural conflict key so Postgres auto-generates a valid UUID `id`.
 */
export async function syncUserToSupabase(
  user: AuthUser,
  options?: { overwriteProfile?: boolean }
): Promise<SyncUserResult> {
  const normalizedEmail = user.email.trim().toLowerCase();
  if (!normalizedEmail) {
    return { user, error: 'Missing email address.' };
  }

  try {
    if (!options?.overwriteProfile) {
      const { data: existing, error: fetchError } = await supabase
        .from('users')
        .select('id, email, name, role, linked_student_id, linked_teacher_id')
        .eq('email', normalizedEmail)
        .maybeSingle();

      if (fetchError) {
        console.error('[Supabase] Failed to check existing user:', fetchError.message);
      }

      if (existing) {
        const dbRole = (existing.role as UserRole) || user.role;
        const mergedUser: AuthUser = {
          name: existing.name || user.name,
          email: existing.email || normalizedEmail,
          role: dbRole,
          roleLabel: getRoleLabel(dbRole),
          linkedStudentId: existing.linked_student_id || user.linkedStudentId,
          linkedTeacherId: existing.linked_teacher_id || user.linkedTeacherId,
        };
        return { user: mergedUser, error: null };
      }
    }

    const payload = {
      email: normalizedEmail,
      name: user.name.trim() || 'School User',
      role: user.role,
      linked_student_id: user.linkedStudentId ?? null,
      linked_teacher_id: user.linkedTeacherId ?? null,
    };

    const { data, error } = await supabase
      .from('users')
      .upsert(payload, { onConflict: 'email' })
      .select('id, email, name, role, linked_student_id, linked_teacher_id')
      .single();

    if (error) {
      console.error('[Supabase] User upsert failed:', error.message);
      const friendlyError =
        error.code === '42501'
          ? 'Supabase RLS policy is blocking writes to the "users" table. Please run the RLS policy SQL in Supabase SQL Editor.'
          : error.message;
      return { user: { ...user, email: normalizedEmail }, error: friendlyError };
    }

    const savedRole = (data?.role as UserRole) || user.role;
    return {
      user: {
        name: data?.name || payload.name,
        email: data?.email || normalizedEmail,
        role: savedRole,
        roleLabel: getRoleLabel(savedRole),
        linkedStudentId: data?.linked_student_id ?? user.linkedStudentId,
        linkedTeacherId: data?.linked_teacher_id ?? user.linkedTeacherId,
      },
      error: null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to reach Supabase.';
    console.error('[Supabase] Unexpected user sync error:', message);
    return { user: { ...user, email: normalizedEmail }, error: message };
  }
}

export async function canEmailSyncWithSupabase(userEmail?: string | null): Promise<{
  allowed: boolean;
  ownerEmail: string | null;
}> {
  const normalized = userEmail?.trim().toLowerCase() || '';
  if (!normalized) return { allowed: false, ownerEmail: null };
  try {
    const [settingsRes, studentsRes, teachersRes] = await Promise.all([
      supabase.from('school_settings').select('contact_email, is_registered').limit(1).maybeSingle(),
      supabase.from('students').select('id').limit(1),
      supabase.from('teachers').select('id').limit(1),
    ]);

    if (settingsRes.error) {
      return { allowed: false, ownerEmail: null };
    }

    const row = settingsRes.data;
    const ownerEmail = row?.contact_email?.trim().toLowerCase() || null;
    const hasRows =
      Boolean(row?.is_registered) ||
      (studentsRes.data?.length ?? 0) > 0 ||
      (teachersRes.data?.length ?? 0) > 0;

    if (!hasRows) {
      return { allowed: true, ownerEmail };
    }

    if (ownerEmail) {
      return { allowed: ownerEmail === normalized, ownerEmail };
    }

    return { allowed: false, ownerEmail: null };
  } catch {
    return { allowed: false, ownerEmail: null };
  }
}

export async function syncSchoolSettingsToSupabase(settings: SchoolSettings): Promise<void> {
  try {
    const { data: existing } = await supabase
      .from('school_settings')
      .select('id')
      .limit(1)
      .maybeSingle();

    const payload = {
      school_name: settings.schoolName,
      school_logo_url: settings.schoolLogoUrl || null,
      contact_phone: settings.contactPhone,
      contact_email: settings.contactEmail,
      address: settings.address,
      academic_year: settings.academicYear,
      is_registered: settings.isRegistered,
      updated_at: new Date().toISOString(),
    };

    if (existing?.id) {
      const { error } = await supabase
        .from('school_settings')
        .update(payload)
        .eq('id', existing.id);
      if (error) console.error('[Supabase] school_settings update error:', error.message);
    } else {
      const { error } = await supabase.from('school_settings').insert(payload);
      if (error) console.error('[Supabase] school_settings insert error:', error.message);
    }
  } catch (err) {
    console.error('[Supabase] school_settings sync error:', err);
  }
}

const STUDENT_META_DOC_ID = '__school_meta__';
let studentsTableSupportsSchoolName = true;
let teachersTableSupportsSchoolName = true;

function isMissingColumnError(
  error: { code?: string; message?: string } | null | undefined,
  columnName: string
): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    (msg.includes(columnName.toLowerCase()) &&
      (msg.includes('does not exist') || msg.includes('schema cache') || msg.includes('could not find')))
  );
}

export function slugifySchoolScope(value?: string | null): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function parseCloudScopeKey(raw?: string | null): {
  displayId: string;
  cloudKey: string;
  scopeSlug: string;
} {
  const clean = String(raw ?? '').trim();
  const idx = clean.lastIndexOf('@@');
  if (idx > 0) {
    return {
      displayId: clean.slice(0, idx),
      cloudKey: clean,
      scopeSlug: clean.slice(idx + 2),
    };
  }
  return {
    displayId: clean,
    cloudKey: clean,
    scopeSlug: '',
  };
}

export function buildCloudScopeKey(
  baseId: string,
  schoolName?: string | null,
  sourceEmail?: string | null,
  useRawForPrimary = false
): string {
  const cleanBase = parseCloudScopeKey(baseId).displayId;
  if (!cleanBase) return '';
  if (useRawForPrimary) return cleanBase;
  const slug = slugifySchoolScope(schoolName) || slugifySchoolScope(sourceEmail);
  return slug ? `${cleanBase}@@${slug}` : cleanBase;
}

function encodeStudentDocumentsForDb(
  docs: StudentDocument[] | undefined,
  schoolName?: string,
  sourceEmail?: string
): StudentDocument[] {
  const cleanDocs = Array.isArray(docs)
    ? docs.filter((d) => d && d.id !== STUDENT_META_DOC_ID)
    : [];
  const cleanSchool = (schoolName || '').trim();
  const cleanEmail = (sourceEmail || '').trim().toLowerCase();
  if (cleanSchool || cleanEmail) {
    cleanDocs.push({
      id: STUDENT_META_DOC_ID,
      title: cleanSchool,
      status: 'Verified',
      updatedAt: cleanEmail,
    });
  }
  return cleanDocs;
}

function encodeTeacherDesignationWithMeta(
  designation?: string,
  schoolName?: string,
  sourceEmail?: string
): string {
  const stripped = String(designation || 'Teacher')
    .replace(/\s*\[\[school=[^\]]+\]\]\s*$/i, '')
    .trim() || 'Teacher';
  const cleanSchool = (schoolName || '').trim();
  const cleanEmail = (sourceEmail || '').trim().toLowerCase();
  if (!cleanSchool && !cleanEmail) return stripped;
  const parts = [`school=${encodeURIComponent(cleanSchool)}`];
  if (cleanEmail) parts.push(`email=${encodeURIComponent(cleanEmail)}`);
  return `${stripped} [[${parts.join('&')}]]`;
}

function decodeTeacherDesignationMeta(rawDesignation?: string | null): {
  designation: string;
  schoolName: string;
  sourceEmail: string;
} {
  const raw = String(rawDesignation ?? '').trim();
  const match = raw.match(/\s*\[\[(school=[^\]]+)\]\]\s*$/i);
  if (!match) {
    return {
      designation: raw,
      schoolName: '',
      sourceEmail: '',
    };
  }
  const cleanDesignation = raw.slice(0, match.index).trim();
  let schoolName = '';
  let sourceEmail = '';
  for (const part of match[1].split('&')) {
    const [k, v = ''] = part.split('=');
    try {
      if (k === 'school') schoolName = decodeURIComponent(v).trim();
      if (k === 'email') sourceEmail = decodeURIComponent(v).trim().toLowerCase();
    } catch {
      // Ignore malformed encoding
    }
  }
  return {
    designation: cleanDesignation || 'Teacher',
    schoolName,
    sourceEmail,
  };
}

function mapStudentFeeStatusToDb(status: StudentRecord['feeStatus']): 'Paid' | 'Pending' | 'Overdue' {
  if (status === 'Paid' || status === 'Overdue') return status;
  return 'Pending';
}

function mapFeeTxStatusToDb(status: FeeTransaction['status']): 'Collected' | 'Pending' | 'Overdue' {
  if (status === 'Collected' || status === 'Overdue') return status;
  return 'Pending';
}

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function isTransientNetworkError(value: unknown): boolean {
  const raw =
    typeof value === 'string'
      ? value
      : value && typeof value === 'object' && 'message' in value
      ? String((value as { message?: unknown }).message ?? '')
      : String(value ?? '');
  const lower = raw.toLowerCase();
  return (
    lower.includes('failed to fetch') ||
    lower.includes('fetch failed') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed') ||
    lower.includes('aborted') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('enotfound')
  );
}

function logSupabaseIssue(label: string, value: unknown): void {
  const message =
    typeof value === 'string'
      ? value
      : value && typeof value === 'object' && 'message' in value
      ? String((value as { message?: unknown }).message ?? '')
      : String(value ?? '');
  if (isTransientNetworkError(message)) {
    console.warn(`[Supabase] ${label} skipped (network unreachable):`, message);
    return;
  }
  console.error(`[Supabase] ${label}:`, message);
}

async function sleepMs(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function syncStudentToSupabase(
  student: StudentRecord,
  options?: { isPrimaryOwner?: boolean }
): Promise<boolean> {
  if (isBrowserOffline()) return false;
  try {
    const cloudRollNumber =
      student.cloudKey ||
      buildCloudScopeKey(
        student.rollNo,
        student.schoolName,
        student.sourceEmail,
        Boolean(options?.isPrimaryOwner)
      );
    const baseRow = {
      name: student.name?.trim() || 'Student',
      roll_number: cloudRollNumber,
      grade: student.grade?.trim() || 'Grade 1',
      section: student.section?.trim() || 'A',
      guardian: student.guardian?.trim() || 'Parent / Guardian',
      phone: student.phone?.trim() || 'N/A',
      address: student.address?.trim() || 'N/A',
      fee_status: mapStudentFeeStatusToDb(student.feeStatus),
      attendance_percentage: Math.round(student.attendancePct ?? 100),
      photo_url: student.photoUrl || null,
      documents: encodeStudentDocumentsForDb(
        student.documents,
        student.schoolName,
        student.sourceEmail
      ),
    };

    const runUpsert = async (withSchoolName: boolean) => {
      const payload: Record<string, unknown> = withSchoolName
        ? { ...baseRow, school_name: student.schoolName?.trim() || '' }
        : { ...baseRow };
      return supabase.from('students').upsert(payload, { onConflict: 'roll_number' });
    };

    if (studentsTableSupportsSchoolName) {
      let { error } = await runUpsert(true);
      if (error && isTransientNetworkError(error)) {
        await sleepMs(600);
        ({ error } = await runUpsert(true));
      }
      if (!error) return true;
      if (!isMissingColumnError(error, 'school_name')) {
        logSupabaseIssue('student upsert error', error);
        return false;
      }
      studentsTableSupportsSchoolName = false;
    }

    let { error } = await runUpsert(false);
    if (error && isTransientNetworkError(error)) {
      await sleepMs(600);
      ({ error } = await runUpsert(false));
    }
    if (error) {
      logSupabaseIssue('student upsert error', error);
      return false;
    }
    return true;
  } catch (err) {
    logSupabaseIssue('student sync error', err);
    return false;
  }
}

export async function deleteStudentFromSupabase(
  rollNo?: string,
  id?: string,
  cloudKey?: string
): Promise<void> {
  try {
    const targetRoll = cloudKey || rollNo;
    if (targetRoll) {
      await supabase.from('students').delete().eq('roll_number', targetRoll);
    } else if (isUuid(id)) {
      await supabase.from('students').delete().eq('id', id!);
    }
  } catch (err) {
    console.error('[Supabase] student delete error:', err);
  }
}

export async function syncTeacherToSupabase(
  teacher: TeacherRecord,
  options?: { isPrimaryOwner?: boolean }
): Promise<boolean> {
  if (isBrowserOffline()) return false;
  try {
    const cloudEmployeeId =
      teacher.cloudKey ||
      buildCloudScopeKey(
        teacher.employeeId,
        teacher.schoolName,
        teacher.sourceEmail,
        Boolean(options?.isPrimaryOwner)
      );
    const cleanDesignation =
      decodeTeacherDesignationMeta(teacher.designation).designation || 'Teacher';
    const baseRow = {
      employee_id: cloudEmployeeId,
      name: teacher.name?.trim() || 'Teacher',
      subject: teacher.subject?.trim() || 'General',
      department: teacher.department?.trim() || teacher.subject?.trim() || 'General',
      classes_assigned: teacher.classesAssigned?.trim() || 'General',
      email: teacher.email?.trim() || 'staff@school.edu.pk',
      phone: teacher.phone?.trim() || 'N/A',
      status: teacher.status,
      monthly_salary: Number(teacher.monthlySalary) || 0,
      photo_url: teacher.photoUrl || null,
    };

    const runUpsert = async (withSchoolName: boolean) => {
      const payload: Record<string, unknown> = withSchoolName
        ? {
            ...baseRow,
            designation: cleanDesignation,
            school_name: teacher.schoolName?.trim() || '',
          }
        : {
            ...baseRow,
            designation: encodeTeacherDesignationWithMeta(
              cleanDesignation,
              teacher.schoolName,
              teacher.sourceEmail
            ),
          };
      return supabase.from('teachers').upsert(payload, { onConflict: 'employee_id' });
    };

    if (teachersTableSupportsSchoolName) {
      let { error } = await runUpsert(true);
      if (error && isTransientNetworkError(error)) {
        await sleepMs(600);
        ({ error } = await runUpsert(true));
      }
      if (!error) return true;
      if (!isMissingColumnError(error, 'school_name')) {
        logSupabaseIssue('teacher upsert error', error);
        return false;
      }
      teachersTableSupportsSchoolName = false;
    }

    let { error } = await runUpsert(false);
    if (error && isTransientNetworkError(error)) {
      await sleepMs(600);
      ({ error } = await runUpsert(false));
    }
    if (error) {
      logSupabaseIssue('teacher upsert error', error);
      return false;
    }
    return true;
  } catch (err) {
    logSupabaseIssue('teacher sync error', err);
    return false;
  }
}

export async function deleteTeacherFromSupabase(
  employeeId?: string,
  teacherId?: string,
  cloudKey?: string
): Promise<void> {
  try {
    const targetEmployeeId = cloudKey || employeeId;
    if (targetEmployeeId) {
      await supabase.from('teachers').delete().eq('employee_id', targetEmployeeId);
    } else if (isUuid(teacherId)) {
      await supabase.from('teachers').delete().eq('id', teacherId!);
    }
    if (teacherId) {
      await supabase.from('teacher_attendance').delete().eq('teacher_id', teacherId);
      await supabase.from('teacher_salaries').delete().eq('teacher_id', teacherId);
    }
  } catch (err) {
    console.error('[Supabase] teacher delete error:', err);
  }
}

export async function syncTeacherAttendanceToSupabase(
  record: TeacherAttendanceRecord
): Promise<void> {
  try {
    const isoDate = toIsoDate(record.date) || getKarachiDateString();
    const { error } = await supabase.from('teacher_attendance').upsert(
      {
        teacher_id: record.teacherId,
        date: isoDate,
        status: record.status,
        check_in: record.checkIn || '',
        check_out: record.checkOut || '',
        remarks: record.remarks || '',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'teacher_id,date' }
    );
    if (error) console.error('[Supabase] teacher_attendance upsert error:', error.message);
  } catch (err) {
    console.error('[Supabase] teacher_attendance sync error:', err);
  }
}

export async function deleteTeacherAttendanceFromSupabase(
  record?: TeacherAttendanceRecord
): Promise<void> {
  if (!record) return;
  try {
    if (isUuid(record.id)) {
      await supabase.from('teacher_attendance').delete().eq('id', record.id);
    } else {
      await supabase
        .from('teacher_attendance')
        .delete()
        .eq('teacher_id', record.teacherId)
        .eq('date', toIsoDate(record.date) || record.date);
    }
  } catch (err) {
    console.error('[Supabase] teacher_attendance delete error:', err);
  }
}

export async function syncTeacherSalaryToSupabase(salary: TeacherSalaryRecord): Promise<void> {
  try {
    const payload = {
      teacher_id: salary.teacherId,
      teacher_name: salary.teacherName,
      month: salary.month,
      basic_salary: Number(salary.basicSalary) || 0,
      allowance: Number(salary.allowance) || 0,
      deduction: Number(salary.deduction) || 0,
      status: salary.status,
      paid_date: salary.status === 'Paid' ? toIsoDate(salary.paidDate) || getKarachiDateString() : null,
    };

    if (isUuid(salary.id)) {
      const { error } = await supabase
        .from('teacher_salaries')
        .update(payload)
        .eq('id', salary.id);
      if (error) console.error('[Supabase] teacher_salaries update error:', error.message);
      return;
    }

    const { data: existing } = await supabase
      .from('teacher_salaries')
      .select('id')
      .eq('teacher_id', salary.teacherId)
      .eq('month', salary.month)
      .maybeSingle();

    if (existing?.id) {
      await supabase.from('teacher_salaries').update(payload).eq('id', existing.id);
    } else {
      await supabase.from('teacher_salaries').insert(payload);
    }
  } catch (err) {
    console.error('[Supabase] teacher_salaries sync error:', err);
  }
}

export async function deleteTeacherSalaryFromSupabase(salary?: TeacherSalaryRecord): Promise<void> {
  if (!salary) return;
  try {
    if (isUuid(salary.id)) {
      await supabase.from('teacher_salaries').delete().eq('id', salary.id);
    } else {
      await supabase
        .from('teacher_salaries')
        .delete()
        .eq('teacher_id', salary.teacherId)
        .eq('month', salary.month);
    }
  } catch (err) {
    console.error('[Supabase] teacher_salaries delete error:', err);
  }
}

export async function syncClassToSupabase(cls: SchoolClassRecord): Promise<void> {
  try {
    const { data: existing } = await supabase
      .from('classes')
      .select('id')
      .eq('class_name', cls.className)
      .maybeSingle();

    if (existing?.id) {
      await supabase
        .from('classes')
        .update({ class_teacher: cls.classTeacher })
        .eq('id', existing.id);
    } else {
      await supabase.from('classes').insert({
        class_name: cls.className,
        class_teacher: cls.classTeacher,
      });
    }
  } catch (err) {
    console.error('[Supabase] classes sync error:', err);
  }
}

export async function syncAttendanceSessionToSupabase(
  session: AttendanceSessionRecord,
  entries: StudentAttendanceEntry[]
): Promise<void> {
  try {
    const isoDate = toIsoDate(session.attendanceDate) || getKarachiDateString();
    const { data: savedSession, error: sessError } = await supabase
      .from('attendance_sessions')
      .upsert(
        {
          class_id: session.classId,
          class_name: session.className,
          class_teacher: session.classTeacher,
          attendance_date: isoDate,
          marked_by: session.markedBy,
          present_count: session.presentCount,
          absent_count: session.absentCount,
          leave_count: session.leaveCount,
          total_students: session.totalStudents,
        },
        { onConflict: 'class_id,attendance_date' }
      )
      .select('id')
      .single();

    if (sessError || !savedSession?.id) {
      console.error('[Supabase] attendance_sessions upsert error:', sessError?.message);
      return;
    }

    await supabase.from('attendance_records').delete().eq('session_id', savedSession.id);

    if (entries.length > 0) {
      const { error: recError } = await supabase.from('attendance_records').insert(
        entries.map((e) => ({
          session_id: savedSession.id,
          student_id: e.studentId,
          student_name: e.studentName,
          roll_number: e.rollNumber,
          status: e.status,
          updated_at: new Date().toISOString(),
        }))
      );
      if (recError) console.error('[Supabase] attendance_records insert error:', recError.message);
    }
  } catch (err) {
    console.error('[Supabase] attendance session sync error:', err);
  }
}

export async function syncFeeTransactionToSupabase(tx: FeeTransaction): Promise<void> {
  try {
    const dueDateIso = toIsoDate(tx.dueDate) || getKarachiDateString();
    const paidDateIso = toIsoDate(tx.paidDate);
    const { error } = await supabase.from('fee_transactions').upsert(
      {
        receipt_no: tx.receiptNo,
        student_id: tx.studentId || tx.receiptNo,
        student_name: tx.studentName,
        grade: tx.gradeSection,
        term: tx.term,
        amount: Number(tx.amount) || 0,
        discount: Number(tx.discount) || 0,
        paid_amount: Number(tx.paidAmount) || 0,
        status: mapFeeTxStatusToDb(tx.status),
        due_date: dueDateIso,
        paid_date: paidDateIso,
        payment_method: 'Cash',
      },
      { onConflict: 'receipt_no' }
    );
    if (error) console.error('[Supabase] fee_transactions upsert error:', error.message);
  } catch (err) {
    console.error('[Supabase] fee_transactions sync error:', err);
  }
}

export async function syncExamToSupabase(exam: ExamSchedule): Promise<string | null> {
  try {
    const isoDate = toIsoDate(exam.date) || getKarachiDateString();
    const payload = {
      title: exam.title,
      date: isoDate,
      grades: exam.grades,
      subject: `${exam.totalSubjects} Subjects (${exam.venue})`,
      total_marks: exam.totalSubjects * 100,
    };

    if (isUuid(exam.id)) {
      const { error } = await supabase.from('exams').update(payload).eq('id', exam.id);
      if (!error) return exam.id;
    }

    const { data: existing } = await supabase
      .from('exams')
      .select('id')
      .eq('title', exam.title)
      .eq('date', isoDate)
      .maybeSingle();

    if (existing?.id) return existing.id;

    const { data: inserted, error } = await supabase
      .from('exams')
      .insert(payload)
      .select('id')
      .single();
    if (error) {
      console.error('[Supabase] exams insert error:', error.message);
      return null;
    }
    return inserted?.id ?? null;
  } catch (err) {
    console.error('[Supabase] exams sync error:', err);
    return null;
  }
}

export async function deleteExamFromSupabase(exam?: ExamSchedule): Promise<void> {
  if (!exam) return;
  try {
    if (isUuid(exam.id)) {
      await supabase.from('exams').delete().eq('id', exam.id);
    } else {
      const isoDate = toIsoDate(exam.date) || exam.date;
      await supabase.from('exams').delete().eq('title', exam.title).eq('date', isoDate);
    }
  } catch (err) {
    console.error('[Supabase] exams delete error:', err);
  }
}

export async function syncExamMarkToSupabase(
  mark: ExamMarkRecord,
  exam?: ExamSchedule
): Promise<void> {
  try {
    let examUuid: string | null = isUuid(mark.examId) ? mark.examId : null;
    if (!examUuid && exam) {
      examUuid = await syncExamToSupabase(exam);
    }
    if (!examUuid) return;

    const scores = Object.values(mark.subjects).map((n) => Number(n) || 0);
    const totalObtained = scores.reduce((a, b) => a + b, 0);
    const maxTotal = scores.length * 100 || 600;
    const percentage = Number(((totalObtained / maxTotal) * 100).toFixed(2));
    const gradeLetter =
      percentage >= 90
        ? 'A+'
        : percentage >= 80
        ? 'A'
        : percentage >= 70
        ? 'B'
        : percentage >= 60
        ? 'C'
        : percentage >= 50
        ? 'D'
        : 'F';

    const { data: existing } = await supabase
      .from('exam_marks')
      .select('id')
      .eq('exam_id', examUuid)
      .eq('student_id', mark.studentId)
      .maybeSingle();

    const payload = {
      exam_id: examUuid,
      student_id: mark.studentId,
      student_name: mark.studentName,
      roll_no: mark.rollNo,
      grade: mark.grade,
      subject_marks: mark.subjects,
      total_obtained: totalObtained,
      max_total: maxTotal,
      percentage,
      grade_letter: gradeLetter,
    };

    if (existing?.id) {
      await supabase.from('exam_marks').update(payload).eq('id', existing.id);
    } else {
      await supabase.from('exam_marks').insert(payload);
    }
  } catch (err) {
    console.error('[Supabase] exam_marks sync error:', err);
  }
}

export async function syncAnnouncementToSupabase(ann: Announcement): Promise<void> {
  try {
    const { data: existing } = await supabase
      .from('announcements')
      .select('id')
      .eq('title', ann.title)
      .eq('date', ann.date)
      .maybeSingle();

    const payload = {
      title: ann.title,
      date: ann.date,
      audience: ann.audience,
      details: ann.details,
      unread: ann.unread ?? true,
    };

    if (existing?.id) {
      await supabase.from('announcements').update(payload).eq('id', existing.id);
    } else {
      await supabase.from('announcements').insert(payload);
    }
  } catch (err) {
    console.error('[Supabase] announcements sync error:', err);
  }
}

const AI_CHAT_LOG_AUDIENCE = '__ai_chat_record__';
const AI_CHAT_LOG_TITLE_PREFIX = '[AI_CHAT_LOG] ';
const ADMIN_MASTER_AI_CHATS_KEY = 'fsd_admin_ai_chat_records_v1';
let aiChatRecordsTableSupported = true;

export async function markAllAnnouncementsReadInSupabase(): Promise<void> {
  try {
    await supabase
      .from('announcements')
      .update({ unread: false })
      .eq('unread', true)
      .neq('audience', AI_CHAT_LOG_AUDIENCE);
  } catch (err) {
    console.error('[Supabase] mark announcements read error:', err);
  }
}

export async function syncTimetableSlotToSupabase(slot: TimetableSlot): Promise<void> {
  try {
    const { data: existing } = await supabase
      .from('timetable_slots')
      .select('id')
      .eq('day', slot.day)
      .eq('period_time', slot.time)
      .eq('grade', slot.gradeSection)
      .eq('subject', slot.subject)
      .maybeSingle();

    if (existing?.id) {
      await supabase
        .from('timetable_slots')
        .update({
          teacher: slot.teacher,
          room: slot.room,
        })
        .eq('id', existing.id);
      return;
    }

    const { error } = await supabase.from('timetable_slots').insert({
      day: slot.day,
      period_time: slot.time,
      subject: slot.subject,
      teacher: slot.teacher,
      grade: slot.gradeSection,
      room: slot.room,
    });
    if (error) console.error('[Supabase] timetable_slots insert error:', error.message);
  } catch (err) {
    console.error('[Supabase] timetable_slots sync error:', err);
  }
}

export async function syncLibraryBookToSupabase(book: LibraryBook): Promise<void> {
  try {
    const payload = {
      title: book.title,
      author: book.author,
      category: book.category,
      isbn: book.isbn || null,
      copies_total: book.copiesTotal,
      copies_available: book.copiesAvailable,
      issued_to: book.issuedTo || null,
      issue_details: book.issueDetails || null,
    };

    if (isUuid(book.id)) {
      const { error } = await supabase.from('library_books').update(payload).eq('id', book.id);
      if (!error) return;
    }

    const { data: existing } = await supabase
      .from('library_books')
      .select('id')
      .eq('title', book.title)
      .eq('author', book.author)
      .maybeSingle();

    if (existing?.id) {
      await supabase.from('library_books').update(payload).eq('id', existing.id);
    } else {
      await supabase.from('library_books').insert(payload);
    }
  } catch (err) {
    console.error('[Supabase] library_books sync error:', err);
  }
}

export async function clearSchoolDataInSupabase(): Promise<void> {
  try {
    const tables = [
      'attendance_records',
      'attendance_sessions',
      'exam_marks',
      'exams',
      'teacher_attendance',
      'teacher_salaries',
      'fee_transactions',
      'library_books',
      'announcements',
      'timetable_slots',
      'students',
      'teachers',
      'classes',
    ];
    for (const table of tables) {
      if (table === 'announcements') {
        await supabase
          .from('announcements')
          .delete()
          .not('id', 'is', null)
          .neq('audience', AI_CHAT_LOG_AUDIENCE);
      } else {
        await supabase.from(table).delete().not('id', 'is', null);
      }
    }
  } catch (err) {
    console.error('[Supabase] clear tables error:', err);
  }
}

export async function pushFullStateToSupabase(
  state: SchoolState
): Promise<{ ok: boolean; error: string | null }> {
  try {
    await syncSchoolSettingsToSupabase(state.settings);

    if (state.classes.length > 0) {
      for (const cls of state.classes) {
        await syncClassToSupabase(cls);
      }
    }
    if (state.students.length > 0) {
      const ownerSchool = state.settings.schoolName?.trim() || '';
      const studentRows = state.students.map((s) => {
        const stuSchool = s.schoolName?.trim() || ownerSchool;
        const isPrimaryMatch =
          !s.cloudKey?.includes('@@') &&
          (!ownerSchool || stuSchool.toLowerCase() === ownerSchool.toLowerCase());
        return {
          name: s.name?.trim() || 'Student',
          roll_number:
            s.cloudKey || buildCloudScopeKey(s.rollNo, stuSchool, s.sourceEmail, isPrimaryMatch),
          grade: s.grade?.trim() || 'Grade 1',
          section: s.section?.trim() || 'A',
          guardian: s.guardian?.trim() || 'Parent / Guardian',
          phone: s.phone?.trim() || 'N/A',
          address: s.address?.trim() || 'N/A',
          fee_status: mapStudentFeeStatusToDb(s.feeStatus),
          attendance_percentage: Math.round(s.attendancePct ?? 100),
          photo_url: s.photoUrl || null,
          documents: encodeStudentDocumentsForDb(s.documents, stuSchool, s.sourceEmail),
        };
      });

      let bulkStuError: { code?: string; message?: string } | null = null;
      if (studentsTableSupportsSchoolName) {
        const res = await supabase.from('students').upsert(
          studentRows.map((row, idx) => ({
            ...row,
            school_name: state.students[idx]?.schoolName?.trim() || ownerSchool,
          })),
          { onConflict: 'roll_number' }
        );
        bulkStuError = res.error;
        if (isMissingColumnError(bulkStuError, 'school_name')) {
          studentsTableSupportsSchoolName = false;
          const retry = await supabase
            .from('students')
            .upsert(studentRows, { onConflict: 'roll_number' });
          bulkStuError = retry.error;
        }
      } else {
        const res = await supabase
          .from('students')
          .upsert(studentRows, { onConflict: 'roll_number' });
        bulkStuError = res.error;
      }

      if (bulkStuError) {
        console.error('[Supabase] bulk students upsert error:', bulkStuError.message);
        return { ok: false, error: bulkStuError.message || 'Failed to sync students.' };
      }
    }
    if (state.teachers.length > 0) {
      const ownerSchool = state.settings.schoolName?.trim() || '';
      const buildTeacherRows = (includeSchoolCol: boolean) =>
        state.teachers.map((t) => {
          const tchSchool = t.schoolName?.trim() || ownerSchool;
          const isPrimaryMatch =
            !t.cloudKey?.includes('@@') &&
            (!ownerSchool || tchSchool.toLowerCase() === ownerSchool.toLowerCase());
          const cleanDesig = decodeTeacherDesignationMeta(t.designation).designation || 'Teacher';
          const row = {
            employee_id:
              t.cloudKey ||
              buildCloudScopeKey(t.employeeId, tchSchool, t.sourceEmail, isPrimaryMatch),
            name: t.name?.trim() || 'Teacher',
            designation: includeSchoolCol
              ? cleanDesig
              : encodeTeacherDesignationWithMeta(cleanDesig, tchSchool, t.sourceEmail),
            subject: t.subject?.trim() || 'General',
            department: t.department?.trim() || t.subject?.trim() || 'General',
            classes_assigned: t.classesAssigned?.trim() || 'General',
            email: t.email?.trim() || 'staff@school.edu.pk',
            phone: t.phone?.trim() || 'N/A',
            status: t.status,
            monthly_salary: Number(t.monthlySalary) || 0,
            photo_url: t.photoUrl || null,
          };
          return includeSchoolCol ? { ...row, school_name: tchSchool } : row;
        });

      let bulkTchError: { code?: string; message?: string } | null = null;
      if (teachersTableSupportsSchoolName) {
        const res = await supabase
          .from('teachers')
          .upsert(buildTeacherRows(true), { onConflict: 'employee_id' });
        bulkTchError = res.error;
        if (isMissingColumnError(bulkTchError, 'school_name')) {
          teachersTableSupportsSchoolName = false;
          const retry = await supabase
            .from('teachers')
            .upsert(buildTeacherRows(false), { onConflict: 'employee_id' });
          bulkTchError = retry.error;
        }
      } else {
        const res = await supabase
          .from('teachers')
          .upsert(buildTeacherRows(false), { onConflict: 'employee_id' });
        bulkTchError = res.error;
      }

      if (bulkTchError) {
        console.error('[Supabase] bulk teachers upsert error:', bulkTchError.message);
        return { ok: false, error: bulkTchError.message || 'Failed to sync teachers.' };
      }
    }
    if (state.teacherAttendance.length > 0) {
      const { error } = await supabase.from('teacher_attendance').upsert(
        state.teacherAttendance.map((ta) => ({
          teacher_id: ta.teacherId,
          date: toIsoDate(ta.date) || getKarachiDateString(),
          status: ta.status,
          check_in: ta.checkIn || '',
          check_out: ta.checkOut || '',
          remarks: ta.remarks || '',
          updated_at: new Date().toISOString(),
        })),
        { onConflict: 'teacher_id,date' }
      );
      if (error) {
        console.error('[Supabase] bulk teacher_attendance upsert error:', error.message);
        return { ok: false, error: error.message };
      }
    }
    for (const sess of state.attendanceSessions) {
      const entries = state.attendanceRecords.filter((r) => r.sessionId === sess.id);
      await syncAttendanceSessionToSupabase(sess, entries);
    }
    if (state.feeTransactions.length > 0) {
      const { error } = await supabase.from('fee_transactions').upsert(
        state.feeTransactions.map((tx) => ({
          receipt_no: tx.receiptNo,
          student_id: tx.studentId || tx.receiptNo,
          student_name: tx.studentName,
          grade: tx.gradeSection,
          term: tx.term,
          amount: Number(tx.amount) || 0,
          discount: Number(tx.discount) || 0,
          paid_amount: Number(tx.paidAmount) || 0,
          status: mapFeeTxStatusToDb(tx.status),
          due_date: toIsoDate(tx.dueDate) || getKarachiDateString(),
          paid_date: toIsoDate(tx.paidDate),
          payment_method: 'Cash',
        })),
        { onConflict: 'receipt_no' }
      );
      if (error) {
        console.error('[Supabase] bulk fees upsert error:', error.message);
        return { ok: false, error: error.message };
      }
    }
    for (const sal of state.teacherSalaries) {
      await syncTeacherSalaryToSupabase(sal);
    }
    for (const ex of state.exams) {
      await syncExamToSupabase(ex);
    }
    for (const mark of state.examMarks) {
      const parentExam = state.exams.find((e) => e.id === mark.examId);
      await syncExamMarkToSupabase(mark, parentExam);
    }
    for (const ann of state.announcements) {
      await syncAnnouncementToSupabase(ann);
    }
    for (const book of state.libraryBooks) {
      await syncLibraryBookToSupabase(book);
    }
    for (const slot of state.timetable) {
      await syncTimetableSlotToSupabase(slot);
    }
    return { ok: true, error: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to sync to Supabase.';
    console.error('[Supabase] pushFullState error:', message);
    return { ok: false, error: message };
  }
}

function normalizeDocumentsFromDb(rawDocs: unknown): StudentDocument[] {
  if (Array.isArray(rawDocs)) {
    return rawDocs as StudentDocument[];
  }
  if (rawDocs && typeof rawDocs === 'object') {
    const obj = rawDocs as Record<string, boolean>;
    return [
      {
        id: 'doc-bform',
        title: 'NADRA B-Form Copy',
        status: obj.bForm ? 'Verified' : 'Pending',
        updatedAt: 'Synced',
      },
      {
        id: 'doc-tc',
        title: 'School Leaving Certificate',
        status: obj.transferCert ? 'Verified' : 'Pending',
        updatedAt: 'Synced',
      },
      {
        id: 'doc-vac',
        title: 'Vaccination Card',
        status: obj.vaccination ? 'Verified' : 'Pending',
        updatedAt: 'Synced',
      },
    ];
  }
  return [];
}

function extractStudentMetaAndDocs(rawDocs: unknown): {
  documents: StudentDocument[];
  schoolName: string;
  sourceEmail: string;
} {
  const normalized = normalizeDocumentsFromDb(rawDocs);
  let schoolName = '';
  let sourceEmail = '';
  const visibleDocs: StudentDocument[] = [];
  for (const doc of normalized) {
    if (doc && doc.id === STUDENT_META_DOC_ID) {
      schoolName = String(doc.title ?? '').trim();
      sourceEmail = String(doc.updatedAt ?? '').trim().toLowerCase();
    } else if (doc) {
      visibleDocs.push(doc);
    }
  }
  return {
    documents: visibleDocs,
    schoolName,
    sourceEmail,
  };
}

function mapStudentRowFromDb(
  s: Record<string, unknown>,
  fallbackSchoolName = ''
): StudentRecord {
  const parsedId = parseCloudScopeKey(String(s.roll_number ?? ''));
  const { documents, schoolName: metaSchoolName, sourceEmail } = extractStudentMetaAndDocs(
    s.documents
  );
  const colSchoolName = typeof s.school_name === 'string' ? s.school_name.trim() : '';
  const resolvedSchool = colSchoolName || metaSchoolName || fallbackSchoolName;

  return {
    id: String(s.id ?? ''),
    rollNo: parsedId.displayId,
    cloudKey: parsedId.cloudKey || undefined,
    name: String(s.name ?? 'Student'),
    grade: String(s.grade ?? 'Grade 1'),
    section: String(s.section ?? 'A'),
    guardian: String(s.guardian ?? ''),
    phone: String(s.phone ?? ''),
    address: String(s.address ?? ''),
    attendancePct: Number(s.attendance_percentage ?? 100),
    feeStatus: (s.fee_status as StudentRecord['feeStatus']) || 'Paid',
    status: 'Active',
    schoolName: resolvedSchool || undefined,
    sourceEmail: sourceEmail || undefined,
    photoUrl: (typeof s.photo_url === 'string' && s.photo_url) || undefined,
    documents,
  };
}

function mapTeacherRowFromDb(
  t: Record<string, unknown>,
  fallbackSchoolName = ''
): TeacherRecord {
  const parsedId = parseCloudScopeKey(String(t.employee_id ?? ''));
  const decodedDesig = decodeTeacherDesignationMeta(
    typeof t.designation === 'string' ? t.designation : ''
  );
  const colSchoolName = typeof t.school_name === 'string' ? t.school_name.trim() : '';
  const resolvedSchool = colSchoolName || decodedDesig.schoolName || fallbackSchoolName;

  return {
    id: String(t.id ?? ''),
    employeeId: parsedId.displayId,
    cloudKey: parsedId.cloudKey || undefined,
    name: String(t.name ?? 'Teacher'),
    designation: decodedDesig.designation || undefined,
    subject: String(t.subject ?? ''),
    department: String(t.department ?? ''),
    classesAssigned: String(t.classes_assigned ?? ''),
    email: String(t.email ?? ''),
    phone: String(t.phone ?? ''),
    status: (t.status as TeacherRecord['status']) || 'Active',
    monthlySalary: Number(t.monthly_salary ?? 55000),
    schoolName: resolvedSchool || undefined,
    sourceEmail: decodedDesig.sourceEmail || undefined,
    photoUrl: (typeof t.photo_url === 'string' && t.photo_url) || undefined,
  };
}

function belongsToPrimarySchool(
  record: { schoolName?: string; sourceEmail?: string; cloudKey?: string },
  ownerSchoolName: string,
  ownerEmail: string
): boolean {
  const rowSchool = (record.schoolName || '').trim().toLowerCase();
  const rowEmail = (record.sourceEmail || '').trim().toLowerCase();
  const cleanOwnerSchool = ownerSchoolName.trim().toLowerCase();
  const cleanOwnerEmail = ownerEmail.trim().toLowerCase();

  if (rowEmail && cleanOwnerEmail) {
    return rowEmail === cleanOwnerEmail;
  }
  if (rowSchool && cleanOwnerSchool) {
    return rowSchool === cleanOwnerSchool;
  }
  return !record.cloudKey?.includes('@@');
}

export async function fetchAllSchoolsPeopleFromSupabase(): Promise<{
  students: StudentRecord[];
  teachers: TeacherRecord[];
}> {
  try {
    const [settingsRes, studentsRes, teachersRes] = await Promise.all([
      supabase.from('school_settings').select('school_name').limit(1).maybeSingle(),
      supabase.from('students').select('*').order('created_at', { ascending: false }),
      supabase.from('teachers').select('*').order('created_at', { ascending: false }),
    ]);

    const fallbackSchool = String(settingsRes.data?.school_name || '').trim();
    const students = (studentsRes.data ?? [])
      .filter((s): s is Record<string, unknown> => Boolean(s))
      .map((s) => mapStudentRowFromDb(s, fallbackSchool));

    const teachers = (teachersRes.data ?? [])
      .filter((t): t is Record<string, unknown> => Boolean(t))
      .map((t) => mapTeacherRowFromDb(t, fallbackSchool));

    return { students, teachers };
  } catch (err) {
    console.error('[Supabase] fetch all schools directory error:', err);
    return { students: [], teachers: [] };
  }
}

export async function fetchSchoolSnapshotFromSupabase(): Promise<Partial<SchoolState> | null> {
  try {
    const [
      settingsRes,
      classesRes,
      studentsRes,
      teachersRes,
      teacherAttRes,
      salariesRes,
      sessionsRes,
      recordsRes,
      feesRes,
      examsRes,
      marksRes,
      booksRes,
      annRes,
      timetableRes,
    ] = await Promise.all([
      supabase.from('school_settings').select('*').limit(1).maybeSingle(),
      supabase.from('classes').select('*').order('created_at', { ascending: false }),
      supabase.from('students').select('*').order('created_at', { ascending: false }),
      supabase.from('teachers').select('*').order('created_at', { ascending: false }),
      supabase.from('teacher_attendance').select('*').order('date', { ascending: false }),
      supabase.from('teacher_salaries').select('*').order('created_at', { ascending: false }),
      supabase.from('attendance_sessions').select('*').order('attendance_date', { ascending: false }),
      supabase.from('attendance_records').select('*').order('updated_at', { ascending: false }),
      supabase.from('fee_transactions').select('*').order('created_at', { ascending: false }),
      supabase.from('exams').select('*').order('date', { ascending: true }),
      supabase.from('exam_marks').select('*').order('created_at', { ascending: false }),
      supabase.from('library_books').select('*').order('created_at', { ascending: false }),
      supabase.from('announcements').select('*').order('created_at', { ascending: false }),
      supabase.from('timetable_slots').select('*').order('created_at', { ascending: true }),
    ]);

    const ownerSchoolName = settingsRes.data?.school_name || 'Fsd Public School';
    const ownerEmail = String(settingsRes.data?.contact_email || '').trim().toLowerCase();

    const mappedStudents = (studentsRes.data ?? [])
      .filter((s): s is Record<string, unknown> => Boolean(s))
      .map((s) => mapStudentRowFromDb(s, ''))
      .filter((s) => belongsToPrimarySchool(s, ownerSchoolName, ownerEmail))
      .map((s) => ({ ...s, schoolName: s.schoolName || ownerSchoolName }));

    const mappedTeachers = (teachersRes.data ?? [])
      .filter((t): t is Record<string, unknown> => Boolean(t))
      .map((t) => mapTeacherRowFromDb(t, ''))
      .filter((t) => belongsToPrimarySchool(t, ownerSchoolName, ownerEmail))
      .map((t) => ({ ...t, schoolName: t.schoolName || ownerSchoolName }));

    const visibleAnnouncements = (annRes.data ?? []).filter(
      (a) =>
        Boolean(a) &&
        a.audience !== AI_CHAT_LOG_AUDIENCE &&
        !String(a.title ?? '').startsWith(AI_CHAT_LOG_TITLE_PREFIX)
    );

    const hasAnyDbData =
      Boolean(settingsRes.data) ||
      mappedStudents.length > 0 ||
      mappedTeachers.length > 0 ||
      (classesRes.data?.length ?? 0) > 0 ||
      (teacherAttRes.data?.length ?? 0) > 0 ||
      (feesRes.data?.length ?? 0) > 0 ||
      (examsRes.data?.length ?? 0) > 0 ||
      (booksRes.data?.length ?? 0) > 0 ||
      visibleAnnouncements.length > 0;

    if (!hasAnyDbData) return null;

    const partial: Partial<SchoolState> = {};

    if (settingsRes.data) {
      partial.settings = {
        schoolName: ownerSchoolName,
        schoolLogoUrl: settingsRes.data.school_logo_url || '',
        isRegistered: Boolean(settingsRes.data.is_registered),
        academicYear: settingsRes.data.academic_year || '2025–2026',
        principalName: 'Prof. Tariq Mahmood',
        contactEmail: settingsRes.data.contact_email || 'admin@fsdschool.edu.pk',
        contactPhone: settingsRes.data.contact_phone || '+92 300 1234567',
        address: settingsRes.data.address || "People's Colony No. 1, Faisalabad, Punjab",
        attendanceThreshold: 85,
        currencySymbol: 'Rs',
      };
    }

    if (classesRes.data && classesRes.data.length > 0) {
      partial.classes = classesRes.data
        .filter((c) => Boolean(c && c.class_name))
        .map((c) => ({
          id: String(c.id ?? ''),
          className: String(c.class_name ?? ''),
          classTeacher: String(c.class_teacher ?? 'Class Teacher'),
        }));
    }

    if (mappedStudents.length > 0) {
      partial.students = mappedStudents;
    }

    if (mappedTeachers.length > 0) {
      partial.teachers = mappedTeachers;
    }

    if (teacherAttRes.data && teacherAttRes.data.length > 0) {
      partial.teacherAttendance = teacherAttRes.data
        .filter((a) => Boolean(a && a.teacher_id && a.date))
        .map((a) => ({
          id: String(a.id ?? `tatt-${a.teacher_id}-${a.date}`),
          teacherId: String(a.teacher_id ?? ''),
          date: String(a.date ?? ''),
          status: (a.status as TeacherAttendanceStatus) || 'Present',
          checkIn: String(a.check_in ?? ''),
          checkOut: String(a.check_out ?? ''),
          remarks: String(a.remarks ?? ''),
          updatedAt: a.updated_at || undefined,
        }));
    }

    if (salariesRes.data && salariesRes.data.length > 0) {
      partial.teacherSalaries = salariesRes.data
        .filter((sal) => Boolean(sal))
        .map((sal) => ({
          id: String(sal.id ?? ''),
          teacherId: String(sal.teacher_id ?? ''),
          teacherName: String(sal.teacher_name ?? 'Teacher'),
          month: String(sal.month ?? ''),
          basicSalary: Number(sal.basic_salary ?? 0),
          allowance: Number(sal.allowance ?? 0),
          deduction: Number(sal.deduction ?? 0),
          netSalary: Number(
            sal.net_salary ?? Number(sal.basic_salary ?? 0) + Number(sal.allowance ?? 0) - Number(sal.deduction ?? 0)
          ),
          status: (sal.status as TeacherSalaryRecord['status']) || 'Pending',
          paidDate: sal.paid_date || undefined,
        }));
    }

    if (sessionsRes.data && sessionsRes.data.length > 0) {
      const sessionMetaMap = new Map<string, { classId: string; className: string; date: string }>();
      partial.attendanceSessions = sessionsRes.data
        .filter((s) => Boolean(s))
        .map((s) => {
          const sid = String(s.id ?? '');
          const classId = String(s.class_id ?? '');
          const className = String(s.class_name ?? '');
          const attendanceDate = String(s.attendance_date ?? getKarachiDateString());
          sessionMetaMap.set(sid, {
            classId,
            className,
            date: attendanceDate,
          });
          return {
            id: sid,
            classId,
            className,
            classTeacher: String(s.class_teacher ?? 'Class Teacher'),
            attendanceDate,
            markedBy: String(s.marked_by ?? 'Admin'),
            createdAt: s.created_at ? String(s.created_at) : attendanceDate,
            totalStudents: Number(s.total_students ?? 0),
            presentCount: Number(s.present_count ?? 0),
            absentCount: Number(s.absent_count ?? 0),
            leaveCount: Number(s.leave_count ?? 0),
          };
        });

      if (recordsRes.data && recordsRes.data.length > 0) {
        partial.attendanceRecords = recordsRes.data
          .filter((r) => Boolean(r))
          .map((r) => {
            const sid = String(r.session_id ?? '');
            const meta = sessionMetaMap.get(sid);
            return {
              id: String(r.id ?? ''),
              sessionId: sid,
              classId: meta?.classId || '',
              className: meta?.className || '',
              attendanceDate: meta?.date || getKarachiDateString(),
              studentId: String(r.student_id ?? ''),
              studentName: String(r.student_name ?? 'Student'),
              rollNumber: String(r.roll_number ?? ''),
              status: (r.status as StudentAttendanceStatus) || 'Present',
              updatedAt: r.updated_at ? String(r.updated_at) : getKarachiDateString(),
            };
          });
      }
    }

    if (feesRes.data && feesRes.data.length > 0) {
      partial.feeTransactions = feesRes.data
        .filter((f) => Boolean(f))
        .map((f) => ({
          id: String(f.id ?? ''),
          receiptNo: String(f.receipt_no ?? ''),
          studentId: String(f.student_id ?? ''),
          studentName: String(f.student_name ?? 'Student'),
          gradeSection: String(f.grade ?? ''),
          term: String(f.term ?? ''),
          amount: Number(f.amount ?? 0),
          discount: Number(f.discount ?? 0),
          paidAmount: Number(f.paid_amount ?? 0),
          dueDate: String(f.due_date ?? getKarachiDateString()),
          paidDate: f.paid_date ? String(f.paid_date) : undefined,
          status: (f.status as FeeTransaction['status']) || 'Pending',
        }));
    }

    if (examsRes.data && examsRes.data.length > 0) {
      partial.exams = examsRes.data
        .filter((ex) => Boolean(ex))
        .map((ex) => ({
          id: String(ex.id ?? ''),
          title: String(ex.title ?? 'Exam'),
          date: String(ex.date ?? getKarachiDateString()),
          grades: String(ex.grades ?? 'All Grades'),
          totalSubjects: Math.max(1, Math.round(Number(ex.total_marks ?? 600) / 100)),
          venue: 'Main Academic Block',
          status: 'Scheduled',
        }));
    }

    if (marksRes.data && marksRes.data.length > 0) {
      partial.examMarks = marksRes.data
        .filter((m) => Boolean(m))
        .map((m) => ({
          id: String(m.id ?? ''),
          examId: String(m.exam_id ?? ''),
          studentId: String(m.student_id ?? ''),
          studentName: String(m.student_name ?? 'Student'),
          rollNo: String(m.roll_no ?? ''),
          grade: String(m.grade ?? ''),
          subjects: (m.subject_marks as SubjectMarks) || {
            english: 0,
            urdu: 0,
            mathematics: 0,
            science: 0,
            islamiat: 0,
            computer: 0,
          },
        }));
    }

    if (booksRes.data && booksRes.data.length > 0) {
      partial.libraryBooks = booksRes.data
        .filter((b) => Boolean(b))
        .map((b) => ({
          id: String(b.id ?? ''),
          isbn: String(b.isbn ?? ''),
          title: String(b.title ?? 'Untitled Book'),
          author: String(b.author ?? ''),
          category: String(b.category ?? 'General'),
          copiesTotal: Number(b.copies_total ?? 5),
          copiesAvailable: Number(b.copies_available ?? 5),
          issuedTo: b.issued_to || undefined,
          issueDetails: (b.issue_details as BookIssueDetails | undefined) || undefined,
        }));
    }

    if (visibleAnnouncements.length > 0) {
      partial.announcements = visibleAnnouncements.map((a) => ({
        id: String(a.id ?? ''),
        title: String(a.title ?? 'Announcement'),
        date: String(a.date ?? getKarachiDateString()),
        audience: String(a.audience ?? 'Entire School'),
        details: String(a.details ?? ''),
        unread: Boolean(a.unread),
      }));
    }

    if (timetableRes.data && timetableRes.data.length > 0) {
      partial.timetable = timetableRes.data
        .filter((tt) => Boolean(tt))
        .map((tt) => ({
          id: String(tt.id ?? ''),
          day: (tt.day as TimetableSlot['day']) || 'Mon',
          time: String(tt.period_time ?? ''),
          subject: String(tt.subject ?? ''),
          teacher: String(tt.teacher ?? ''),
          gradeSection: String(tt.grade ?? ''),
          room: String(tt.room ?? 'Room 101'),
        }));
    }

    return partial;
  } catch (err) {
    console.error('[Supabase] snapshot fetch error:', err);
    return null;
  }
}

export interface PortalUserRecord {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  linkedStudentId?: string | null;
  linkedTeacherId?: string | null;
  createdAt?: string;
}

export async function fetchAllUsersFromSupabase(): Promise<{
  users: PortalUserRecord[];
  error: string | null;
}> {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('id, email, name, role, linked_student_id, linked_teacher_id, created_at')
      .order('created_at', { ascending: false });

    if (error) {
      return { users: [], error: error.message };
    }

    return {
      users: (data ?? [])
        .filter((row) => Boolean(row && row.email))
        .map((row) => ({
          id: String(row.id ?? ''),
          email: String(row.email ?? ''),
          name: String(row.name ?? 'School User'),
          role: (row.role as UserRole) || 'admin',
          linkedStudentId: row.linked_student_id ?? null,
          linkedTeacherId: row.linked_teacher_id ?? null,
          createdAt: row.created_at ? String(row.created_at) : undefined,
        })),
      error: null,
    };
  } catch (err) {
    return {
      users: [],
      error: err instanceof Error ? err.message : 'Unable to load users from Supabase.',
    };
  }
}

export async function upsertPortalUserInSupabase(payload: {
  email: string;
  name: string;
  role: UserRole;
  linkedStudentId?: string | null;
  linkedTeacherId?: string | null;
}): Promise<{ user: PortalUserRecord | null; error: string | null }> {
  try {
    const normalizedEmail = payload.email.trim().toLowerCase();
    const upsertRow: {
      email: string;
      name: string;
      role: UserRole;
      linked_student_id?: string | null;
      linked_teacher_id?: string | null;
    } = {
      email: normalizedEmail,
      name: payload.name.trim() || 'School User',
      role: payload.role,
    };

    if (payload.linkedStudentId !== undefined) {
      upsertRow.linked_student_id = payload.linkedStudentId || null;
    }
    if (payload.linkedTeacherId !== undefined) {
      upsertRow.linked_teacher_id = payload.linkedTeacherId || null;
    }

    const { data, error } = await supabase
      .from('users')
      .upsert(upsertRow, { onConflict: 'email' })
      .select('id, email, name, role, linked_student_id, linked_teacher_id, created_at')
      .single();

    if (error) {
      const msg =
        error.code === '42501'
          ? 'Supabase RLS policy is blocking writes on the "users" table.'
          : error.message;
      return { user: null, error: msg };
    }

    return {
      user: {
        id: String(data.id),
        email: String(data.email),
        name: String(data.name),
        role: (data.role as UserRole) || payload.role,
        linkedStudentId: data.linked_student_id ?? null,
        linkedTeacherId: data.linked_teacher_id ?? null,
        createdAt: data.created_at ? String(data.created_at) : undefined,
      },
      error: null,
    };
  } catch (err) {
    return {
      user: null,
      error: err instanceof Error ? err.message : 'Unable to save user.',
    };
  }
}

export async function deletePortalUserFromSupabase(
  userId: string
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.from('users').delete().eq('id', userId);
    if (error) return { error: error.message };
    return { error: null };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Unable to delete user.' };
  }
}

function isMissingTableError(error: { message?: string; code?: string } | null, tableName: string): boolean {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  const code = String(error.code || '').toUpperCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes(`could not find the table 'public.${tableName.toLowerCase()}'`) ||
    msg.includes(`relation "public.${tableName.toLowerCase()}"`)
  );
}

function normalizeAiChatRecord(raw: unknown): AIChatRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = String(obj.id ?? '').trim();
  const prompt = String(obj.prompt ?? '').trim();
  if (!id || !prompt) return null;
  const rawRole = String(obj.userRole ?? obj.user_role ?? 'admin').toLowerCase();
  const userRole: UserRole =
    rawRole === 'teacher' || rawRole === 'student' || rawRole === 'parent' ? rawRole : 'admin';
  const portalMode = obj.portalMode === 'admn' || obj.portal_mode === 'admn' ? 'admn' : 'portal';
  const status = obj.status === 'error' ? 'error' : 'completed';
  return {
    id,
    sessionId: String(obj.sessionId ?? obj.session_id ?? id),
    schoolName: String(obj.schoolName ?? obj.school_name ?? 'School').trim() || 'School',
    userName: String(obj.userName ?? obj.user_name ?? 'Portal User').trim() || 'Portal User',
    userEmail: String(obj.userEmail ?? obj.user_email ?? 'guest').trim().toLowerCase() || 'guest',
    userRole,
    portalMode,
    prompt,
    reply: String(obj.reply ?? ''),
    status,
    createdAt: String(obj.createdAt ?? obj.created_at ?? new Date().toISOString()),
  };
}

export function mergeAiChatRecords(...lists: AIChatRecord[][]): AIChatRecord[] {
  const byId = new Map<string, AIChatRecord>();
  for (const list of lists) {
    for (const item of list) {
      if (!item?.id || !item?.prompt) continue;
      const existing = byId.get(item.id);
      if (!existing || item.createdAt >= existing.createdAt) {
        byId.set(item.id, item);
      }
    }
  }
  return Array.from(byId.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function saveAiChatRecordLocally(record: AIChatRecord): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(ADMIN_MASTER_AI_CHATS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown[]) : [];
    const existing = Array.isArray(parsed)
      ? parsed.map(normalizeAiChatRecord).filter((r): r is AIChatRecord => Boolean(r))
      : [];
    const merged = mergeAiChatRecords([record], existing).slice(0, 600);
    window.localStorage.setItem(ADMIN_MASTER_AI_CHATS_KEY, JSON.stringify(merged));
  } catch {
    // Ignore localStorage quota/private mode errors
  }
}

const ADMIN_DELETED_AI_CHATS_KEY = 'fsd_admin_ai_chat_deleted_v1';

function readDeletedAiChatIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(ADMIN_DELETED_AI_CHATS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown[]) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function deleteAiChatRecordLocally(recordId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(ADMIN_MASTER_AI_CHATS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown[]) : [];
    const filtered = Array.isArray(parsed)
      ? parsed
          .map(normalizeAiChatRecord)
          .filter((r): r is AIChatRecord => Boolean(r) && r.id !== recordId)
      : [];
    window.localStorage.setItem(ADMIN_MASTER_AI_CHATS_KEY, JSON.stringify(filtered));
    const deleted = readDeletedAiChatIds();
    deleted.add(recordId);
    window.localStorage.setItem(ADMIN_DELETED_AI_CHATS_KEY, JSON.stringify(Array.from(deleted).slice(-500)));
  } catch {
    // Ignore storage errors
  }
}

export function loadAllLocalAiChatRecords(): AIChatRecord[] {
  if (typeof window === 'undefined') return [];
  const masterList: AIChatRecord[] = [];
  const legacyList: AIChatRecord[] = [];
  const deletedIds = readDeletedAiChatIds();
  try {
    const rawMaster = window.localStorage.getItem(ADMIN_MASTER_AI_CHATS_KEY);
    if (rawMaster) {
      const parsed = JSON.parse(rawMaster) as unknown[];
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const norm = normalizeAiChatRecord(item);
          if (norm && !deletedIds.has(norm.id)) masterList.push(norm);
        }
      }
    }

    // Also recover any historical per-user/per-school chat sessions stored on this browser
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith('fsd_ai_chat_sessions_v1_')) continue;
      const suffix = key.slice('fsd_ai_chat_sessions_v1_'.length);
      const sepIdx = suffix.indexOf('_');
      const emailPart = sepIdx >= 0 ? decodeURIComponent(suffix.slice(0, sepIdx)) : 'guest';
      const schoolPart = sepIdx >= 0 ? decodeURIComponent(suffix.slice(sepIdx + 1)) : 'School';
      const rawSess = window.localStorage.getItem(key);
      if (!rawSess) continue;
      const sessions = JSON.parse(rawSess) as Array<{
        id?: string;
        updatedAt?: string;
        messages?: Array<{ id?: string; role?: string; text?: string }>;
      }>;
      if (!Array.isArray(sessions)) continue;
      for (const sess of sessions) {
        const msgs = Array.isArray(sess.messages) ? sess.messages : [];
        for (let m = 0; m < msgs.length; m += 1) {
          const msg = msgs[m];
          if (msg?.role !== 'user' || !msg.text?.trim()) continue;
          const nextMsg = msgs[m + 1];
          const replyText = nextMsg?.role === 'assistant' ? String(nextMsg.text || '') : '';
          if (!replyText) continue;
          const recId = `legacy-${sess.id || 'chat'}-${msg.id || m}`;
          if (deletedIds.has(recId)) continue;
          legacyList.push({
            id: recId,
            sessionId: String(sess.id || 'legacy'),
            schoolName: schoolPart || 'School',
            userName: emailPart.split('@')[0] || 'Portal User',
            userEmail: emailPart || 'guest',
            userRole: 'admin',
            portalMode: 'portal',
            prompt: msg.text.trim(),
            reply: replyText,
            status: 'completed',
            createdAt: sess.updatedAt || new Date().toISOString(),
          });
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return mergeAiChatRecords(masterList, legacyList);
}

export async function syncAiChatRecordToSupabase(record: AIChatRecord): Promise<void> {
  if (isBrowserOffline()) return;
  try {
    if (aiChatRecordsTableSupported) {
      const { error } = await supabase.from('ai_chat_records').upsert(
        {
          id: record.id,
          session_id: record.sessionId,
          school_name: record.schoolName,
          user_name: record.userName,
          user_email: record.userEmail,
          user_role: record.userRole,
          portal_mode: record.portalMode,
          prompt: record.prompt,
          reply: record.reply,
          status: record.status,
          created_at: record.createdAt,
        },
        { onConflict: 'id' }
      );
      if (!error) return;
      if (!isMissingTableError(error, 'ai_chat_records')) {
        logSupabaseIssue('ai_chat_records upsert error', error);
        return;
      }
      aiChatRecordsTableSupported = false;
    }

    const logTitle = `${AI_CHAT_LOG_TITLE_PREFIX}${record.id}`;
    const isoDate = record.createdAt.slice(0, 10) || getKarachiDateString();
    const fallbackPayload = {
      title: logTitle,
      date: isoDate,
      audience: AI_CHAT_LOG_AUDIENCE,
      details: JSON.stringify(record),
      unread: false,
    };

    const { data: existing } = await supabase
      .from('announcements')
      .select('id')
      .eq('audience', AI_CHAT_LOG_AUDIENCE)
      .eq('title', logTitle)
      .maybeSingle();

    if (existing?.id) {
      await supabase.from('announcements').update(fallbackPayload).eq('id', existing.id);
    } else {
      const { error } = await supabase.from('announcements').insert(fallbackPayload);
      if (error) logSupabaseIssue('fallback ai_chat_record insert error', error);
    }
  } catch (err) {
    logSupabaseIssue('ai_chat_record sync error', err);
  }
}

export async function fetchAllAiChatRecordsFromSupabase(): Promise<AIChatRecord[]> {
  try {
    const tableRecords: AIChatRecord[] = [];
    const fallbackRecords: AIChatRecord[] = [];

    const fallbackPromise = supabase
      .from('announcements')
      .select('id, title, details, created_at')
      .eq('audience', AI_CHAT_LOG_AUDIENCE)
      .order('created_at', { ascending: false })
      .limit(400);

    const tablePromise = aiChatRecordsTableSupported
      ? supabase
          .from('ai_chat_records')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(400)
      : Promise.resolve({ data: null, error: null });

    const [tableRes, fallbackRes] = await Promise.all([tablePromise, fallbackPromise]);

    if (tableRes.error) {
      if (isMissingTableError(tableRes.error, 'ai_chat_records')) {
        aiChatRecordsTableSupported = false;
      } else {
        console.error('[Supabase] fetch ai_chat_records error:', tableRes.error.message);
      }
    } else if (Array.isArray(tableRes.data)) {
      for (const row of tableRes.data) {
        const norm = normalizeAiChatRecord(row);
        if (norm) tableRecords.push(norm);
      }
    }

    if (!fallbackRes.error && Array.isArray(fallbackRes.data)) {
      for (const row of fallbackRes.data) {
        try {
          const parsed = JSON.parse(String(row.details || '{}')) as unknown;
          const norm = normalizeAiChatRecord(parsed);
          if (norm) fallbackRecords.push(norm);
        } catch {
          // Ignore malformed fallback row
        }
      }
    }

    return mergeAiChatRecords(tableRecords, fallbackRecords);
  } catch (err) {
    console.error('[Supabase] fetchAllAiChatRecords error:', err);
    return [];
  }
}

export async function deleteAiChatRecordFromSupabase(recordId: string): Promise<void> {
  try {
    if (aiChatRecordsTableSupported) {
      const { error } = await supabase.from('ai_chat_records').delete().eq('id', recordId);
      if (error && isMissingTableError(error, 'ai_chat_records')) {
        aiChatRecordsTableSupported = false;
      }
    }
    await supabase
      .from('announcements')
      .delete()
      .eq('audience', AI_CHAT_LOG_AUDIENCE)
      .eq('title', `${AI_CHAT_LOG_TITLE_PREFIX}${recordId}`);
  } catch (err) {
    console.error('[Supabase] delete ai_chat_record error:', err);
  }
}


