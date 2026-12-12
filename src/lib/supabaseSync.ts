import { supabase } from './supabase';
import type { AuthUser } from '../components/SignInPage';
import type {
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

function mapStudentFeeStatusToDb(status: StudentRecord['feeStatus']): 'Paid' | 'Pending' | 'Overdue' {
  if (status === 'Paid' || status === 'Overdue') return status;
  return 'Pending';
}

function mapFeeTxStatusToDb(status: FeeTransaction['status']): 'Collected' | 'Pending' | 'Overdue' {
  if (status === 'Collected' || status === 'Overdue') return status;
  return 'Pending';
}

export async function syncStudentToSupabase(student: StudentRecord): Promise<void> {
  try {
    const { error } = await supabase.from('students').upsert(
      {
        name: student.name,
        roll_number: student.rollNo,
        grade: student.grade,
        section: student.section,
        guardian: student.guardian,
        phone: student.phone,
        address: student.address,
        fee_status: mapStudentFeeStatusToDb(student.feeStatus),
        attendance_percentage: Math.round(student.attendancePct ?? 100),
        photo_url: student.photoUrl || null,
        documents: student.documents ?? [],
      },
      { onConflict: 'roll_number' }
    );
    if (error) console.error('[Supabase] student upsert error:', error.message);
  } catch (err) {
    console.error('[Supabase] student sync error:', err);
  }
}

export async function deleteStudentFromSupabase(rollNo?: string, id?: string): Promise<void> {
  try {
    if (rollNo) {
      await supabase.from('students').delete().eq('roll_number', rollNo);
    } else if (isUuid(id)) {
      await supabase.from('students').delete().eq('id', id!);
    }
  } catch (err) {
    console.error('[Supabase] student delete error:', err);
  }
}

export async function syncTeacherToSupabase(teacher: TeacherRecord): Promise<void> {
  try {
    const { error } = await supabase.from('teachers').upsert(
      {
        employee_id: teacher.employeeId,
        name: teacher.name,
        designation: teacher.designation || 'Teacher',
        subject: teacher.subject,
        department: teacher.department,
        classes_assigned: teacher.classesAssigned,
        email: teacher.email,
        phone: teacher.phone,
        status: teacher.status,
        monthly_salary: Number(teacher.monthlySalary) || 0,
        photo_url: teacher.photoUrl || null,
      },
      { onConflict: 'employee_id' }
    );
    if (error) console.error('[Supabase] teacher upsert error:', error.message);
  } catch (err) {
    console.error('[Supabase] teacher sync error:', err);
  }
}

export async function deleteTeacherFromSupabase(
  employeeId?: string,
  teacherId?: string
): Promise<void> {
  try {
    if (employeeId) {
      await supabase.from('teachers').delete().eq('employee_id', employeeId);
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

export async function markAllAnnouncementsReadInSupabase(): Promise<void> {
  try {
    await supabase.from('announcements').update({ unread: false }).eq('unread', true);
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
      await supabase.from(table).delete().not('id', 'is', null);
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
      const { error } = await supabase.from('students').upsert(
        state.students.map((s) => ({
          name: s.name,
          roll_number: s.rollNo,
          grade: s.grade,
          section: s.section,
          guardian: s.guardian,
          phone: s.phone,
          address: s.address,
          fee_status: mapStudentFeeStatusToDb(s.feeStatus),
          attendance_percentage: Math.round(s.attendancePct ?? 100),
          photo_url: s.photoUrl || null,
          documents: s.documents ?? [],
        })),
        { onConflict: 'roll_number' }
      );
      if (error) {
        console.error('[Supabase] bulk students upsert error:', error.message);
        return { ok: false, error: error.message };
      }
    }
    if (state.teachers.length > 0) {
      const { error } = await supabase.from('teachers').upsert(
        state.teachers.map((t) => ({
          employee_id: t.employeeId,
          name: t.name,
          designation: t.designation || 'Teacher',
          subject: t.subject,
          department: t.department,
          classes_assigned: t.classesAssigned,
          email: t.email,
          phone: t.phone,
          status: t.status,
          monthly_salary: Number(t.monthlySalary) || 0,
          photo_url: t.photoUrl || null,
        })),
        { onConflict: 'employee_id' }
      );
      if (error) {
        console.error('[Supabase] bulk teachers upsert error:', error.message);
        return { ok: false, error: error.message };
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

    const hasAnyDbData =
      Boolean(settingsRes.data) ||
      (studentsRes.data?.length ?? 0) > 0 ||
      (teachersRes.data?.length ?? 0) > 0 ||
      (classesRes.data?.length ?? 0) > 0 ||
      (teacherAttRes.data?.length ?? 0) > 0 ||
      (feesRes.data?.length ?? 0) > 0 ||
      (examsRes.data?.length ?? 0) > 0 ||
      (booksRes.data?.length ?? 0) > 0 ||
      (annRes.data?.length ?? 0) > 0;

    if (!hasAnyDbData) return null;

    const partial: Partial<SchoolState> = {};

    if (settingsRes.data) {
      partial.settings = {
        schoolName: settingsRes.data.school_name || 'Fsd Public School',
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

    if (studentsRes.data && studentsRes.data.length > 0) {
      partial.students = studentsRes.data
        .filter((s) => Boolean(s))
        .map((s) => ({
          id: String(s.id ?? ''),
          rollNo: String(s.roll_number ?? ''),
          name: String(s.name ?? 'Student'),
          grade: String(s.grade ?? 'Grade 1'),
          section: String(s.section ?? 'A'),
          guardian: String(s.guardian ?? ''),
          phone: String(s.phone ?? ''),
          address: String(s.address ?? ''),
          attendancePct: Number(s.attendance_percentage ?? 100),
          feeStatus: (s.fee_status as StudentRecord['feeStatus']) || 'Paid',
          status: 'Active',
          photoUrl: s.photo_url || undefined,
          documents: normalizeDocumentsFromDb(s.documents),
        }));
    }

    if (teachersRes.data && teachersRes.data.length > 0) {
      partial.teachers = teachersRes.data
        .filter((t) => Boolean(t))
        .map((t) => ({
          id: String(t.id ?? ''),
          employeeId: String(t.employee_id ?? ''),
          name: String(t.name ?? 'Teacher'),
          designation: t.designation || undefined,
          subject: String(t.subject ?? ''),
          department: String(t.department ?? ''),
          classesAssigned: String(t.classes_assigned ?? ''),
          email: String(t.email ?? ''),
          phone: String(t.phone ?? ''),
          status: (t.status as TeacherRecord['status']) || 'Active',
          monthlySalary: Number(t.monthly_salary ?? 55000),
          photoUrl: t.photo_url || undefined,
        }));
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

    if (annRes.data && annRes.data.length > 0) {
      partial.announcements = annRes.data
        .filter((a) => Boolean(a))
        .map((a) => ({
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

