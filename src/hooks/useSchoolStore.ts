'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createDemoSchoolState,
  createEmptySchoolState,
  deriveAttendanceHistory30d,
  deriveClassAttendanceEntries,
  formatPKR,
} from '../data/initialSchoolData';
import type {
  ActivityLogItem,
  Announcement,
  AttendanceSessionRecord,
  BookIssueDetails,
  ClassAttendanceEntry,
  ExamMarkRecord,
  ExamSchedule,
  FeeTransaction,
  LibraryBook,
  SchoolClassRecord,
  SchoolSettings,
  SchoolState,
  SmsLogItem,
  StudentAttendanceEntry,
  StudentAttendanceStatus,
  StudentRecord,
  SubjectMarks,
  TeacherAttendanceRecord,
  TeacherAttendanceStatus,
  TeacherRecord,
  TeacherSalaryRecord,
  TimetableSlot,
} from '../types/school';
import {
  getKarachiDateString,
  getKarachiMonthYear,
  getKarachiTimeString,
  SHORT_MONTH_NAMES,
} from '../utils/dateKarachi';
import {
  buildCloudScopeKey,
  clearSchoolDataInSupabase,
  canEmailSyncWithSupabase,
  deleteExamFromSupabase,
  deleteStudentFromSupabase,
  deleteTeacherAttendanceFromSupabase,
  deleteTeacherFromSupabase,
  deleteTeacherSalaryFromSupabase,
  fetchAllSchoolsPeopleFromSupabase,
  fetchSchoolSnapshotFromSupabase,
  markAllAnnouncementsReadInSupabase,
  pushFullStateToSupabase,
  syncAnnouncementToSupabase,
  syncAttendanceSessionToSupabase,
  syncClassToSupabase,
  syncExamMarkToSupabase,
  syncExamToSupabase,
  syncFeeTransactionToSupabase,
  syncLibraryBookToSupabase,
  syncSchoolSettingsToSupabase,
  syncStudentToSupabase,
  syncTeacherAttendanceToSupabase,
  syncTeacherSalaryToSupabase,
  syncTeacherToSupabase,
  syncTimetableSlotToSupabase,
} from '../lib/supabaseSync';

const GUEST_EMPTY_STORAGE_KEY = '__fsd_guest_empty__';
const STORAGE_V5_PREFIX = 'fsd_school_workspace_v5_';
const ADMIN_MASTER_STUDENTS_KEY = 'fsd_admin_master_students_v1';
const ADMIN_MASTER_TEACHERS_KEY = 'fsd_admin_master_teachers_v1';
const ADMIN_DELETED_KEYS_KEY = 'fsd_admin_deleted_keys_v1';

export function getStorageKey(userEmail?: string): string {
  const normalized = userEmail?.trim().toLowerCase() || '';
  if (!normalized) return GUEST_EMPTY_STORAGE_KEY;
  return `${STORAGE_V5_PREFIX}email_${encodeURIComponent(normalized)}`;
}

export function hasRegisteredSchoolForEmail(userEmail?: string): boolean {
  if (typeof window === 'undefined') return false;
  const key = getStorageKey(userEmail);
  if (key === GUEST_EMPTY_STORAGE_KEY) return false;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<SchoolState> | null;
    return Boolean(parsed?.settings?.isRegistered);
  } catch {
    return false;
  }
}

function safeKey(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function compactArray<T>(rawList: unknown): T[] {
  if (!Array.isArray(rawList)) return [];
  return rawList.filter((item): item is T => Boolean(item && typeof item === 'object'));
}

function mergeByKey<T>(primary: T[], secondary: T[], getKey: (item: T) => string): T[] {
  const map = new Map<string, T>();
  for (const item of primary) {
    if (!item || typeof item !== 'object') continue;
    const key = getKey(item);
    if (key) map.set(key, item);
  }
  for (const item of secondary) {
    if (!item || typeof item !== 'object') continue;
    const key = getKey(item);
    if (key && !map.has(key)) {
      map.set(key, item);
    }
  }
  return Array.from(map.values());
}

function normalizeTeacherAttendance(rawList: unknown): TeacherAttendanceRecord[] {
  if (!Array.isArray(rawList)) return [];
  const map = new Map<string, TeacherAttendanceRecord>();
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<TeacherAttendanceRecord> & { status?: string };
    if (!rec.teacherId || !rec.date) continue;
    const mappedStatus: TeacherAttendanceStatus =
      rec.status === 'Present' ||
      rec.status === 'Absent' ||
      rec.status === 'Late' ||
      rec.status === 'Half Day'
        ? rec.status
        : 'Absent';
    const key = `${rec.teacherId}__${rec.date}`;
    map.set(key, {
      id: rec.id || `tatt-${rec.teacherId}-${rec.date}`,
      teacherId: String(rec.teacherId),
      date: String(rec.date),
      status: mappedStatus,
      checkIn: String(rec.checkIn ?? ''),
      checkOut: String(rec.checkOut ?? ''),
      remarks: String(rec.remarks ?? ''),
      updatedAt: rec.updatedAt,
    });
  }
  return Array.from(map.values());
}

function recalculateStudentPcts(
  students: StudentRecord[],
  records: StudentAttendanceEntry[]
): StudentRecord[] {
  if (records.length === 0) return students;
  const stats = new Map<string, { total: number; present: number }>();
  for (const rec of records) {
    const curr = stats.get(rec.studentId) ?? { total: 0, present: 0 };
    curr.total += 1;
    if (rec.status === 'Present') curr.present += 1;
    stats.set(rec.studentId, curr);
  }
  return students.map((stu) => {
    const st = stats.get(stu.id);
    if (!st || st.total === 0) return stu;
    return {
      ...stu,
      attendancePct: Math.round((st.present / st.total) * 100),
    };
  });
}

function normalizeParsedSchoolState(
  rawParsed: Partial<SchoolState> | null | undefined,
  emptyDefaults: SchoolState
): SchoolState {
  const parsed: Partial<SchoolState> = isRecord(rawParsed) ? rawParsed : {};
  const students = compactArray<StudentRecord>(parsed.students);
  const teachers = compactArray<TeacherRecord>(parsed.teachers);
  const teacherSalaries = compactArray<TeacherSalaryRecord>(parsed.teacherSalaries);
  const classes = compactArray<SchoolClassRecord>(parsed.classes);
  const attendanceSessions = compactArray<AttendanceSessionRecord>(parsed.attendanceSessions);
  const attendanceRecords = compactArray<StudentAttendanceEntry>(parsed.attendanceRecords);
  const feeTransactions = compactArray<FeeTransaction>(parsed.feeTransactions);
  const exams = compactArray<ExamSchedule>(parsed.exams);
  const examMarks = compactArray<ExamMarkRecord>(parsed.examMarks);
  const announcements = compactArray<Announcement>(parsed.announcements);
  const timetable = compactArray<TimetableSlot>(parsed.timetable);
  const libraryBooks = compactArray<LibraryBook>(parsed.libraryBooks);
  const smsLogs = compactArray<SmsLogItem>(parsed.smsLogs);
  const activityLog = compactArray<ActivityLogItem>(parsed.activityLog);
  const today = getKarachiDateString();
  const parsedSettings = isRecord(parsed.settings) ? parsed.settings : {};

  return {
    ...emptyDefaults,
    ...parsed,
    students,
    teachers,
    teacherAttendance: normalizeTeacherAttendance(parsed.teacherAttendance),
    teacherSalaries,
    classes,
    attendanceSessions,
    attendanceRecords,
    feeTransactions,
    exams,
    examMarks,
    announcements,
    timetable,
    libraryBooks,
    smsLogs,
    activityLog,
    attendanceHistory30d:
      attendanceSessions.length > 0
        ? deriveAttendanceHistory30d(attendanceSessions, today)
        : compactArray(parsed.attendanceHistory30d),
    classAttendance:
      classes.length > 0
        ? deriveClassAttendanceEntries(classes, attendanceSessions, students, today)
        : compactArray<ClassAttendanceEntry>(parsed.classAttendance),
    settings: {
      ...emptyDefaults.settings,
      ...parsedSettings,
    },
  };
}

function getStudentMergeKey(s: StudentRecord): string {
  const school = safeKey(s.schoolName);
  const roll = safeKey(s.rollNo);
  if (school && roll) return `${school}::${roll}`;
  const cloud = safeKey(s.cloudKey);
  if (cloud) return cloud;
  return roll || String(s.id ?? '');
}

function getTeacherMergeKey(t: TeacherRecord): string {
  const school = safeKey(t.schoolName);
  const emp = safeKey(t.employeeId);
  if (school && emp) return `${school}::${emp}`;
  const cloud = safeKey(t.cloudKey);
  if (cloud) return cloud;
  return emp || String(t.id ?? '');
}

function mergeStudentLists(primary: StudentRecord[], secondary: StudentRecord[]): StudentRecord[] {
  const secondaryByKey = new Map<string, StudentRecord>();
  for (const s of secondary) {
    if (!s || typeof s !== 'object') continue;
    const k = getStudentMergeKey(s);
    if (k) secondaryByKey.set(k, s);
  }
  return mergeByKey(primary, secondary, getStudentMergeKey).map((s) => {
    const k = getStudentMergeKey(s);
    const sec = k ? secondaryByKey.get(k) : undefined;
    if (!sec) return s;
    return {
      ...s,
      schoolName: s.schoolName || sec.schoolName,
      sourceEmail: s.sourceEmail || sec.sourceEmail,
      cloudKey: s.cloudKey || sec.cloudKey,
    };
  });
}

function mergeTeacherLists(primary: TeacherRecord[], secondary: TeacherRecord[]): TeacherRecord[] {
  const secondaryByKey = new Map<string, TeacherRecord>();
  for (const t of secondary) {
    if (!t || typeof t !== 'object') continue;
    const k = getTeacherMergeKey(t);
    if (k) secondaryByKey.set(k, t);
  }
  return mergeByKey(primary, secondary, getTeacherMergeKey).map((t) => {
    const k = getTeacherMergeKey(t);
    const sec = k ? secondaryByKey.get(k) : undefined;
    if (!sec) return t;
    return {
      ...t,
      schoolName: t.schoolName || sec.schoolName,
      sourceEmail: t.sourceEmail || sec.sourceEmail,
      cloudKey: t.cloudKey || sec.cloudKey,
    };
  });
}

function readLocalJsonArray<T>(key: string): T[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    return compactArray<T>(JSON.parse(raw));
  } catch {
    return [];
  }
}

function readDeletedKeys(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(ADMIN_DELETED_KEYS_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.map((x) => safeKey(x)).filter(Boolean)) : new Set();
  } catch {
    return new Set();
  }
}

function addDeletedKey(keyValue: string): void {
  if (typeof window === 'undefined' || !keyValue) return;
  try {
    const current = Array.from(readDeletedKeys());
    const clean = safeKey(keyValue);
    if (!clean) return;
    const next = [clean, ...current.filter((k) => k !== clean)].slice(0, 250);
    window.localStorage.setItem(ADMIN_DELETED_KEYS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

function removeDeletedKey(keyValue: string): void {
  if (typeof window === 'undefined' || !keyValue) return;
  try {
    const clean = safeKey(keyValue);
    const next = Array.from(readDeletedKeys()).filter((k) => k !== clean);
    window.localStorage.setItem(ADMIN_DELETED_KEYS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

function upsertStudentIntoMasterRegistry(student: StudentRecord): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = readLocalJsonArray<StudentRecord>(ADMIN_MASTER_STUDENTS_KEY);
    const targetKey = getStudentMergeKey(student);
    removeDeletedKey(targetKey);
    const filtered = existing.filter(
      (s) => s.id !== student.id && getStudentMergeKey(s) !== targetKey
    );
    window.localStorage.setItem(
      ADMIN_MASTER_STUDENTS_KEY,
      JSON.stringify([student, ...filtered])
    );
  } catch {
    // Ignore storage quota errors
  }
}

function upsertTeacherIntoMasterRegistry(teacher: TeacherRecord): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = readLocalJsonArray<TeacherRecord>(ADMIN_MASTER_TEACHERS_KEY);
    const targetKey = getTeacherMergeKey(teacher);
    removeDeletedKey(targetKey);
    const filtered = existing.filter(
      (t) => t.id !== teacher.id && getTeacherMergeKey(t) !== targetKey
    );
    window.localStorage.setItem(
      ADMIN_MASTER_TEACHERS_KEY,
      JSON.stringify([teacher, ...filtered])
    );
  } catch {
    // Ignore storage quota errors
  }
}

function matchesStudentTarget(candidate: StudentRecord, target: StudentRecord): boolean {
  if (candidate.id === target.id) return true;
  if (target.cloudKey && candidate.cloudKey && safeKey(candidate.cloudKey) === safeKey(target.cloudKey)) {
    return true;
  }
  return getStudentMergeKey(candidate) === getStudentMergeKey(target);
}

function matchesTeacherTarget(candidate: TeacherRecord, target: TeacherRecord): boolean {
  if (candidate.id === target.id) return true;
  if (target.cloudKey && candidate.cloudKey && safeKey(candidate.cloudKey) === safeKey(target.cloudKey)) {
    return true;
  }
  return getTeacherMergeKey(candidate) === getTeacherMergeKey(target);
}

function removeStudentFromMasterAndWorkspaces(target: StudentRecord, ownStorageKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    addDeletedKey(getStudentMergeKey(target));
    const master = readLocalJsonArray<StudentRecord>(ADMIN_MASTER_STUDENTS_KEY);
    window.localStorage.setItem(
      ADMIN_MASTER_STUDENTS_KEY,
      JSON.stringify(master.filter((s) => !matchesStudentTarget(s, target)))
    );

    const workspacePrefix = `${STORAGE_V5_PREFIX}email_`;
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(workspacePrefix) || k === ownStorageKey) continue;
      const raw = window.localStorage.getItem(k);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw) as Partial<SchoolState>;
        if (!Array.isArray(parsed?.students)) continue;
        const nextStudents = parsed.students.filter((s) => !matchesStudentTarget(s, target));
        if (nextStudents.length !== parsed.students.length) {
          window.localStorage.setItem(
            k,
            JSON.stringify({ ...parsed, students: nextStudents })
          );
        }
      } catch {
        // Ignore malformed local workspace entry
      }
    }
  } catch {
    // Ignore storage errors
  }
}

function removeTeacherFromMasterAndWorkspaces(target: TeacherRecord, ownStorageKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    addDeletedKey(getTeacherMergeKey(target));
    const master = readLocalJsonArray<TeacherRecord>(ADMIN_MASTER_TEACHERS_KEY);
    window.localStorage.setItem(
      ADMIN_MASTER_TEACHERS_KEY,
      JSON.stringify(master.filter((t) => !matchesTeacherTarget(t, target)))
    );

    const workspacePrefix = `${STORAGE_V5_PREFIX}email_`;
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(workspacePrefix) || k === ownStorageKey) continue;
      const raw = window.localStorage.getItem(k);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw) as Partial<SchoolState>;
        if (!Array.isArray(parsed?.teachers)) continue;
        const nextTeachers = parsed.teachers.filter((t) => !matchesTeacherTarget(t, target));
        if (nextTeachers.length !== parsed.teachers.length) {
          window.localStorage.setItem(
            k,
            JSON.stringify({ ...parsed, teachers: nextTeachers })
          );
        }
      } catch {
        // Ignore malformed local workspace entry
      }
    }
  } catch {
    // Ignore storage errors
  }
}

function collectAllLocalSchoolsDirectory(
  ownState: SchoolState,
  ownStorageKey: string
): { students: StudentRecord[]; teachers: TeacherRecord[] } {
  if (typeof window === 'undefined') {
    return { students: ownState.students, teachers: ownState.teachers };
  }
  const deletedKeys = readDeletedKeys();
  const masterStudents = readLocalJsonArray<StudentRecord>(ADMIN_MASTER_STUDENTS_KEY);
  const masterTeachers = readLocalJsonArray<TeacherRecord>(ADMIN_MASTER_TEACHERS_KEY);

  const scannedStudents: StudentRecord[] = [];
  const scannedTeachers: TeacherRecord[] = [];
  const workspacePrefix = `${STORAGE_V5_PREFIX}email_`;

  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(workspacePrefix) || k === ownStorageKey) continue;
      const raw = window.localStorage.getItem(k);
      if (!raw) continue;
      let emailFromKey = '';
      try {
        emailFromKey = decodeURIComponent(k.slice(workspacePrefix.length)).trim().toLowerCase();
      } catch {
        emailFromKey = '';
      }
      try {
        const parsed = JSON.parse(raw) as Partial<SchoolState>;
        const wsSchoolName =
          typeof parsed?.settings?.schoolName === 'string' && parsed.settings.schoolName.trim()
            ? parsed.settings.schoolName.trim()
            : 'School Portal';
        const wsEmail =
          (typeof parsed?.settings?.contactEmail === 'string' &&
            parsed.settings.contactEmail.trim().toLowerCase()) ||
          emailFromKey;

        for (const s of compactArray<StudentRecord>(parsed?.students)) {
          const tagged: StudentRecord = {
            ...s,
            schoolName: s.schoolName?.trim() || wsSchoolName,
            sourceEmail: s.sourceEmail || wsEmail || undefined,
          };
          if (!deletedKeys.has(getStudentMergeKey(tagged))) {
            scannedStudents.push(tagged);
          }
        }
        for (const t of compactArray<TeacherRecord>(parsed?.teachers)) {
          const tagged: TeacherRecord = {
            ...t,
            schoolName: t.schoolName?.trim() || wsSchoolName,
            sourceEmail: t.sourceEmail || wsEmail || undefined,
          };
          if (!deletedKeys.has(getTeacherMergeKey(tagged))) {
            scannedTeachers.push(tagged);
          }
        }
      } catch {
        // Ignore invalid workspace JSON
      }
    }
  } catch {
    // Ignore storage enumeration errors
  }

  const ownTaggedStudents = ownState.students.map((s) => ({
    ...s,
    schoolName: s.schoolName?.trim() || ownState.settings.schoolName,
  }));
  const ownTaggedTeachers = ownState.teachers.map((t) => ({
    ...t,
    schoolName: t.schoolName?.trim() || ownState.settings.schoolName,
  }));

  const students = mergeStudentLists(
    ownTaggedStudents,
    mergeStudentLists(
      masterStudents.filter((s) => !deletedKeys.has(getStudentMergeKey(s))),
      scannedStudents
    )
  );
  const teachers = mergeTeacherLists(
    ownTaggedTeachers,
    mergeTeacherLists(
      masterTeachers.filter((t) => !deletedKeys.has(getTeacherMergeKey(t))),
      scannedTeachers
    )
  );

  return { students, teachers };
}

function mergeSchoolStates(primary: SchoolState, secondary: SchoolState): SchoolState {
  const today = getKarachiDateString();
  const students = mergeStudentLists(primary.students, secondary.students);
  const teachers = mergeTeacherLists(primary.teachers, secondary.teachers);
  const classes = mergeByKey(
    primary.classes,
    secondary.classes,
    (c) => safeKey(c.className) || String(c.id ?? '')
  );
  const teacherAttendance = mergeByKey(
    primary.teacherAttendance,
    secondary.teacherAttendance,
    (ta) => `${String(ta.teacherId ?? '')}__${String(ta.date ?? '')}`
  );
  const teacherSalaries = mergeByKey(
    primary.teacherSalaries,
    secondary.teacherSalaries,
    (sal) => `${String(sal.teacherId ?? '')}__${safeKey(sal.month)}`
  );
  const attendanceSessions = mergeByKey(
    primary.attendanceSessions,
    secondary.attendanceSessions,
    (sess) => `${String(sess.classId ?? '')}__${String(sess.attendanceDate ?? '')}`
  );
  const attendanceRecords = mergeByKey(
    primary.attendanceRecords,
    secondary.attendanceRecords,
    (r) => `${String(r.classId ?? '')}__${String(r.attendanceDate ?? '')}__${String(r.studentId ?? '')}`
  );
  const feeTransactions = mergeByKey(
    primary.feeTransactions,
    secondary.feeTransactions,
    (tx) => safeKey(tx.receiptNo) || String(tx.id ?? '')
  );
  const exams = mergeByKey(
    primary.exams,
    secondary.exams,
    (ex) => `${safeKey(ex.title)}__${String(ex.date ?? '')}`
  );
  const examMarks = mergeByKey(
    primary.examMarks,
    secondary.examMarks,
    (m) => `${String(m.examId ?? '')}__${String(m.studentId ?? '')}`
  );
  const announcements = mergeByKey(
    primary.announcements,
    secondary.announcements,
    (a) => `${safeKey(a.title)}__${String(a.date ?? '')}`
  );
  const timetable = mergeByKey(
    primary.timetable,
    secondary.timetable,
    (tt) =>
      `${safeKey(tt.day)}__${safeKey(tt.time)}__${safeKey(tt.gradeSection)}__${safeKey(tt.subject)}`
  );
  const libraryBooks = mergeByKey(
    primary.libraryBooks,
    secondary.libraryBooks,
    (b) => `${safeKey(b.title)}__${safeKey(b.author)}`
  );
  const smsLogs = mergeByKey(primary.smsLogs, secondary.smsLogs, (l) => String(l.id ?? ''));
  const activityLog = mergeByKey(
    primary.activityLog,
    secondary.activityLog,
    (a) => String(a.id ?? '')
  ).slice(0, 20);

  const primarySettings = primary.settings;
  const secondarySettings = secondary.settings;
  const chosenSettings: SchoolSettings = primarySettings.isRegistered
    ? {
        ...secondarySettings,
        ...primarySettings,
        schoolLogoUrl: primarySettings.schoolLogoUrl || secondarySettings.schoolLogoUrl,
        isRegistered: true,
      }
    : secondarySettings.isRegistered
    ? {
        ...primarySettings,
        ...secondarySettings,
        schoolLogoUrl: secondarySettings.schoolLogoUrl || primarySettings.schoolLogoUrl,
        isRegistered: true,
      }
    : {
        ...secondarySettings,
        ...primarySettings,
        schoolLogoUrl: primarySettings.schoolLogoUrl || secondarySettings.schoolLogoUrl,
      };

  return {
    ...primary,
    settings: chosenSettings,
    students,
    teachers,
    classes,
    teacherAttendance,
    teacherSalaries,
    attendanceSessions,
    attendanceRecords,
    feeTransactions,
    exams,
    examMarks,
    announcements,
    timetable,
    libraryBooks,
    smsLogs,
    activityLog,
    attendanceHistory30d:
      attendanceSessions.length > 0
        ? deriveAttendanceHistory30d(attendanceSessions, today)
        : primary.attendanceHistory30d.length > 0
        ? primary.attendanceHistory30d
        : secondary.attendanceHistory30d,
    classAttendance:
      classes.length > 0
        ? deriveClassAttendanceEntries(classes, attendanceSessions, students, today)
        : primary.classAttendance.length > 0
        ? primary.classAttendance
        : secondary.classAttendance,
  };
}

function loadSchoolState(storageKey: string, userEmail?: string): SchoolState {
  const normalizedEmail = userEmail?.trim().toLowerCase() || '';
  const emptyDefaults = createEmptySchoolState({
    isRegistered: false,
    contactEmail: normalizedEmail,
  });
  if (typeof window === 'undefined' || storageKey === GUEST_EMPTY_STORAGE_KEY) {
    return emptyDefaults;
  }
  try {
    const rawEmailState = window.localStorage.getItem(storageKey);
    if (!rawEmailState) {
      return emptyDefaults;
    }
    return normalizeParsedSchoolState(
      JSON.parse(rawEmailState) as Partial<SchoolState>,
      emptyDefaults
    );
  } catch {
    return emptyDefaults;
  }
}

function makeActivity(
  title: string,
  detail: string,
  category: ActivityLogItem['category']
): ActivityLogItem {
  return {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    detail,
    timestamp: `${getKarachiTimeString()} PKT`,
    category,
  };
}

function stateHasRecords(st: SchoolState): boolean {
  return (
    st.settings.isRegistered ||
    st.students.length > 0 ||
    st.teachers.length > 0 ||
    st.teacherAttendance.length > 0 ||
    st.teacherSalaries.length > 0 ||
    st.attendanceSessions.length > 0 ||
    st.feeTransactions.length > 0 ||
    st.exams.length > 0 ||
    st.libraryBooks.length > 0 ||
    st.announcements.length > 0 ||
    st.timetable.length > 0
  );
}

export interface UseSchoolStoreOptions {
  includeAllSchoolsDirectory?: boolean;
}

export function useSchoolStore(userEmail?: string, options?: UseSchoolStoreOptions) {
  const includeAllSchools = Boolean(options?.includeAllSchoolsDirectory);
  const normalizedEmail = userEmail?.trim().toLowerCase() || '';
  const storageKey = getStorageKey(normalizedEmail);
  const storageKeyRef = useRef(storageKey);
  storageKeyRef.current = storageKey;
  const userEmailRef = useRef(normalizedEmail);
  userEmailRef.current = normalizedEmail;

  const [store, setStore] = useState<{ key: string; state: SchoolState }>(() => ({
    key: '__ssr_unhydrated__',
    state: createEmptySchoolState({
      isRegistered: false,
      contactEmail: normalizedEmail,
    }),
  }));

  const [cloudDirectory, setCloudDirectory] = useState<{
    students: StudentRecord[];
    teachers: TeacherRecord[];
  }>({ students: [], teachers: [] });
  const [localDirectoryTick, setLocalDirectoryTick] = useState(0);

  const rawState = useMemo(() => {
    if (store.key === storageKey) return store.state;
    return createEmptySchoolState({
      isRegistered: false,
      contactEmail: normalizedEmail,
    });
  }, [store.key, store.state, storageKey, normalizedEmail]);

  const rawStateRef = useRef(rawState);
  rawStateRef.current = rawState;

  const state = useMemo(() => {
    if (!includeAllSchools || store.key !== storageKey) {
      return rawState;
    }
    const localAll = collectAllLocalSchoolsDirectory(rawState, storageKey);
    const deletedKeys = readDeletedKeys();
    const mergedStudents = mergeStudentLists(
      localAll.students,
      cloudDirectory.students.filter((s) => !deletedKeys.has(getStudentMergeKey(s)))
    );
    const mergedTeachers = mergeTeacherLists(
      localAll.teachers,
      cloudDirectory.teachers.filter((t) => !deletedKeys.has(getTeacherMergeKey(t)))
    );
    return {
      ...rawState,
      students: mergedStudents,
      teachers: mergedTeachers,
    };
  }, [includeAllSchools, store.key, storageKey, rawState, cloudDirectory, localDirectoryTick]);

  const stateRef = useRef(state);
  stateRef.current = state;
  const syncedUserRef = useRef<string | null>(null);
  const localSettingsDirtyRef = useRef(false);
  const supabaseOwnerCacheRef = useRef<{ email: string; allowed: boolean } | null>(null);

  const checkCloudOwnership = useCallback(async (email: string): Promise<boolean> => {
    const clean = email.trim().toLowerCase();
    if (!clean) return false;
    const cached = supabaseOwnerCacheRef.current;
    if (cached && cached.email === clean) {
      return cached.allowed;
    }
    const { allowed } = await canEmailSyncWithSupabase(clean);
    supabaseOwnerCacheRef.current = { email: clean, allowed };
    return allowed;
  }, []);

  const runIfCloudOwned = useCallback(
    async (task: () => Promise<unknown> | void) => {
      const activeEmail = userEmailRef.current;
      if (!activeEmail) return;
      const allowed = await checkCloudOwnership(activeEmail);
      if (!allowed) return;
      await task();
    },
    [checkCloudOwnership]
  );

  useEffect(() => {
    if (store.key !== storageKey) {
      localSettingsDirtyRef.current = false;
      supabaseOwnerCacheRef.current = null;
      let loaded: SchoolState;
      try {
        loaded = loadSchoolState(storageKey, normalizedEmail);
      } catch {
        loaded = createEmptySchoolState({
          isRegistered: false,
          contactEmail: normalizedEmail,
        });
      }
      rawStateRef.current = loaded;
      stateRef.current = loaded;
      setStore({ key: storageKey, state: loaded });
    }
  }, [storageKey, store.key, normalizedEmail]);

  useEffect(() => {
    if (store.key !== storageKey || storageKey === GUEST_EMPTY_STORAGE_KEY) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(store.state));
    } catch {
      // Ignore storage quota errors
    }
  }, [storageKey, store]);

  // Keep Dashboard (/) and Admin Panel (/admn) synced in real time across tabs
  useEffect(() => {
    const handleStorageChange = (event: StorageEvent) => {
      if (
        includeAllSchools &&
        event.key &&
        (event.key === ADMIN_MASTER_STUDENTS_KEY ||
          event.key === ADMIN_MASTER_TEACHERS_KEY ||
          event.key === ADMIN_DELETED_KEYS_KEY ||
          event.key.startsWith(`${STORAGE_V5_PREFIX}email_`))
      ) {
        setLocalDirectoryTick((n) => n + 1);
      }

      if (
        event.key !== storageKeyRef.current ||
        storageKeyRef.current === GUEST_EMPTY_STORAGE_KEY ||
        !event.newValue
      ) {
        return;
      }
      try {
        const emptyDefaults = createEmptySchoolState({
          isRegistered: false,
          contactEmail: userEmailRef.current,
        });
        const nextParsed = normalizeParsedSchoolState(
          JSON.parse(event.newValue) as Partial<SchoolState>,
          emptyDefaults
        );
        rawStateRef.current = nextParsed;
        setStore({ key: storageKeyRef.current, state: nextParsed });
      } catch {
        // Ignore invalid JSON from external storage updates
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, [includeAllSchools]);

  const setState = useCallback(
    (updater: SchoolState | ((prev: SchoolState) => SchoolState)) => {
      const activeKey = storageKeyRef.current;
      const activeEmail = userEmailRef.current;
      setStore((curr) => {
        const base =
          curr.key === activeKey ? curr.state : loadSchoolState(activeKey, activeEmail);
        const next = typeof updater === 'function' ? updater(base) : updater;
        rawStateRef.current = next;
        if (activeKey !== GUEST_EMPTY_STORAGE_KEY) {
          try {
            window.localStorage.setItem(activeKey, JSON.stringify(next));
          } catch {
            // Ignore storage quota errors
          }
        }
        return { key: activeKey, state: next };
      });
    },
    []
  );

  const applySupabaseSnapshotMerge = useCallback(
    (snapshot: Partial<SchoolState>) => {
      try {
        const activeEmail = userEmailRef.current;
        const emptyDefaults = createEmptySchoolState({
          isRegistered: false,
          contactEmail: activeEmail,
        });
        const snapshotState = normalizeParsedSchoolState(snapshot, emptyDefaults);
        let mergedForPush: SchoolState | null = null;
        let needsPushToCloud = false;

        setState((prev) => {
          try {
            // Prefer Supabase rows where present, while preserving any unsynced local records
            const merged = mergeSchoolStates(snapshotState, prev);
            const finalSettings: SchoolSettings = localSettingsDirtyRef.current
              ? prev.settings
              : snapshot.settings
              ? {
                  ...prev.settings,
                  ...snapshot.settings,
                  contactEmail:
                    prev.settings.contactEmail || snapshot.settings.contactEmail || activeEmail,
                  schoolLogoUrl: snapshot.settings.schoolLogoUrl || prev.settings.schoolLogoUrl,
                  isRegistered: snapshot.settings.isRegistered || prev.settings.isRegistered,
                  aiConfig: prev.settings.aiConfig,
                }
              : prev.settings;

            const finalState: SchoolState = {
              ...merged,
              settings: finalSettings,
            };

            const missingInDb =
              (prev.settings.isRegistered && !snapshot.settings?.isRegistered) ||
              prev.students.length > (snapshot.students?.length ?? 0) ||
              prev.teachers.length > (snapshot.teachers?.length ?? 0) ||
              prev.feeTransactions.length > (snapshot.feeTransactions?.length ?? 0) ||
              prev.attendanceSessions.length > (snapshot.attendanceSessions?.length ?? 0) ||
              prev.teacherSalaries.length > (snapshot.teacherSalaries?.length ?? 0) ||
              prev.exams.length > (snapshot.exams?.length ?? 0) ||
              prev.libraryBooks.length > (snapshot.libraryBooks?.length ?? 0) ||
              prev.announcements.length > (snapshot.announcements?.length ?? 0) ||
              prev.timetable.length > (snapshot.timetable?.length ?? 0);

            if (missingInDb) {
              needsPushToCloud = true;
              mergedForPush = finalState;
            }

            return finalState;
          } catch (mergeErr) {
            console.error('[Store] Failed to merge Supabase snapshot:', mergeErr);
            return prev;
          }
        });

        if (needsPushToCloud && mergedForPush) {
          void pushFullStateToSupabase(mergedForPush).catch(() => undefined);
        }
      } catch (err) {
        console.error('[Store] Snapshot apply error:', err);
      }
    },
    [setState]
  );

  // Hydrate or backfill with Supabase ONLY when the cloud workspace belongs to this exact email;
  // in Admin (/admn) mode, also pull the cross-school students & teachers directory.
  useEffect(() => {
    if (store.key !== storageKey || !normalizedEmail) return;
    const syncKey = `${storageKey}::${normalizedEmail}::${includeAllSchools ? 'admn' : 'school'}`;
    if (syncedUserRef.current === syncKey) return;
    syncedUserRef.current = syncKey;

    let cancelled = false;
    void checkCloudOwnership(normalizedEmail)
      .then(async (allowed) => {
        if (cancelled) return;
        const current = rawStateRef.current;
        if (allowed) {
          const snapshot = await fetchSchoolSnapshotFromSupabase();
          if (cancelled) return;
          if (snapshot) {
            const snapshotOwner = snapshot.settings?.contactEmail?.trim().toLowerCase() || '';
            if (snapshotOwner && snapshotOwner !== normalizedEmail) {
              supabaseOwnerCacheRef.current = { email: normalizedEmail, allowed: false };
            } else {
              applySupabaseSnapshotMerge(snapshot);
            }
          } else if (stateHasRecords(current)) {
            await pushFullStateToSupabase(current);
          }
        } else {
          // Ensure existing local students/teachers from non-primary schools are registered for Admin & synced to Supabase
          let cloudReachable = true;
          for (const s of current.students) {
            const stuSchool = s.schoolName?.trim() || current.settings.schoolName;
            const stuEmail = s.sourceEmail || normalizedEmail;
            const cloudKey =
              s.cloudKey || buildCloudScopeKey(s.rollNo, stuSchool, stuEmail, false);
            const taggedStu: StudentRecord = {
              ...s,
              schoolName: stuSchool,
              sourceEmail: stuEmail,
              cloudKey,
            };
            upsertStudentIntoMasterRegistry(taggedStu);
            if (!cancelled && cloudReachable) {
              cloudReachable = await syncStudentToSupabase(taggedStu, { isPrimaryOwner: false });
            }
          }
          for (const t of current.teachers) {
            const tchSchool = t.schoolName?.trim() || current.settings.schoolName;
            const tchEmail = t.sourceEmail || normalizedEmail;
            const cloudKey =
              t.cloudKey || buildCloudScopeKey(t.employeeId, tchSchool, tchEmail, false);
            const taggedTch: TeacherRecord = {
              ...t,
              schoolName: tchSchool,
              sourceEmail: tchEmail,
              cloudKey,
            };
            upsertTeacherIntoMasterRegistry(taggedTch);
            if (!cancelled && cloudReachable) {
              cloudReachable = await syncTeacherToSupabase(taggedTch, { isPrimaryOwner: false });
            }
          }
        }

        if (includeAllSchools && !cancelled) {
          const dir = await fetchAllSchoolsPeopleFromSupabase();
          if (!cancelled) {
            setCloudDirectory(dir);
            setLocalDirectoryTick((n) => n + 1);
          }
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [
    storageKey,
    store.key,
    normalizedEmail,
    includeAllSchools,
    checkCloudOwnership,
    applySupabaseSnapshotMerge,
  ]);

  // Keep Admin (/admn) cross-school students & teachers synced automatically across browsers/devices
  useEffect(() => {
    if (!includeAllSchools || !normalizedEmail) return;
    let disposed = false;

    const pullAllSchools = async () => {
      const dir = await fetchAllSchoolsPeopleFromSupabase();
      if (disposed) return;
      setCloudDirectory(dir);
      setLocalDirectoryTick((n) => n + 1);
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void pullAllSchools();
      }
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void pullAllSchools();
      }
    }, 10000);

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      disposed = true;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [includeAllSchools, normalizedEmail]);

  const refreshStore = useCallback(() => {
    const activeKey = storageKeyRef.current;
    const activeEmail = userEmailRef.current;
    const loaded = loadSchoolState(activeKey, activeEmail);
    rawStateRef.current = loaded;
    stateRef.current = loaded;
    setStore({ key: activeKey, state: loaded });
    if (includeAllSchools) {
      setLocalDirectoryTick((n) => n + 1);
    }

    if (!activeEmail) return;
    supabaseOwnerCacheRef.current = null;
    void checkCloudOwnership(activeEmail)
      .then(async (allowed) => {
        if (allowed) {
          const snapshot = await fetchSchoolSnapshotFromSupabase();
          if (snapshot) {
            const snapshotOwner = snapshot.settings?.contactEmail?.trim().toLowerCase() || '';
            if (snapshotOwner && snapshotOwner !== activeEmail) {
              supabaseOwnerCacheRef.current = { email: activeEmail, allowed: false };
            } else {
              applySupabaseSnapshotMerge(snapshot);
            }
          } else if (stateHasRecords(rawStateRef.current)) {
            await pushFullStateToSupabase(rawStateRef.current);
          }
        } else {
          const current = rawStateRef.current;
          for (const s of current.students) {
            const stuSchool = s.schoolName?.trim() || current.settings.schoolName;
            const stuEmail = s.sourceEmail || activeEmail;
            const cloudKey =
              s.cloudKey || buildCloudScopeKey(s.rollNo, stuSchool, stuEmail, false);
            const taggedStu: StudentRecord = {
              ...s,
              schoolName: stuSchool,
              sourceEmail: stuEmail,
              cloudKey,
            };
            upsertStudentIntoMasterRegistry(taggedStu);
            await syncStudentToSupabase(taggedStu, { isPrimaryOwner: false });
          }
          for (const t of current.teachers) {
            const tchSchool = t.schoolName?.trim() || current.settings.schoolName;
            const tchEmail = t.sourceEmail || activeEmail;
            const cloudKey =
              t.cloudKey || buildCloudScopeKey(t.employeeId, tchSchool, tchEmail, false);
            const taggedTch: TeacherRecord = {
              ...t,
              schoolName: tchSchool,
              sourceEmail: tchEmail,
              cloudKey,
            };
            upsertTeacherIntoMasterRegistry(taggedTch);
            await syncTeacherToSupabase(taggedTch, { isPrimaryOwner: false });
          }
        }

        if (includeAllSchools) {
          const dir = await fetchAllSchoolsPeopleFromSupabase();
          setCloudDirectory(dir);
          setLocalDirectoryTick((n) => n + 1);
        }
      })
      .catch(() => undefined);
  }, [includeAllSchools, checkCloudOwnership, applySupabaseSnapshotMerge]);

  const metrics = useMemo(() => {
    const totalStudents = state.students.length;
    const totalTeachers = state.teachers.length;
    const todayIso = getKarachiDateString();
    const { year: currentYear } = getKarachiMonthYear();

    // Calculate today's present & absent counts dynamically from real sessions (or classAttendance)
    const todaySessions = state.attendanceSessions.filter((s) => s.attendanceDate === todayIso);
    let todaysPresentStudents = 0;
    let todaysAbsentStudents = 0;
    let todaysMarkedTotal = 0;

    if (todaySessions.length > 0) {
      for (const s of todaySessions) {
        todaysPresentStudents += s.presentCount;
        todaysAbsentStudents += s.absentCount + s.leaveCount;
        todaysMarkedTotal += s.totalStudents;
      }
    } else if (state.attendanceSessions.length > 0) {
      const latestDate = state.attendanceSessions.reduce(
        (max, s) => (s.attendanceDate > max ? s.attendanceDate : max),
        state.attendanceSessions[0].attendanceDate
      );
      const latestSessions = state.attendanceSessions.filter(
        (s) => s.attendanceDate === latestDate
      );
      for (const s of latestSessions) {
        todaysPresentStudents += s.presentCount;
        todaysAbsentStudents += s.absentCount + s.leaveCount;
        todaysMarkedTotal += s.totalStudents;
      }
    } else if (state.classAttendance.length > 0) {
      for (const c of state.classAttendance) {
        todaysPresentStudents += c.presentToday;
        todaysAbsentStudents += c.absentToday;
        todaysMarkedTotal += c.totalStudents;
      }
    }

    const latestDay = state.attendanceHistory30d[state.attendanceHistory30d.length - 1];
    const attendanceRate =
      todaysMarkedTotal > 0
        ? Math.round((todaysPresentStudents / todaysMarkedTotal) * 100)
        : latestDay
        ? latestDay.percentage
        : 0;

    // Monthly Student Attendance trend (Jan - Dec for current year)
    const monthlyAttendanceBars = SHORT_MONTH_NAMES.map((monthLabel, idx) => {
      const monthKey = `${currentYear}-${String(idx + 1).padStart(2, '0')}`;
      const sessionsInMonth = state.attendanceSessions.filter((s) =>
        s.attendanceDate.startsWith(monthKey)
      );
      let present = 0;
      let absent = 0;
      let total = 0;
      for (const s of sessionsInMonth) {
        present += s.presentCount;
        absent += s.absentCount + s.leaveCount;
        total += s.totalStudents;
      }
      const percentage = total > 0 ? Math.round((present / total) * 100) : 0;
      return {
        month: monthLabel,
        monthKey,
        present,
        absent,
        total,
        percentage,
      };
    });

    let collectedFees = 0;
    let pendingFees = 0;
    let overdueFees = 0;

    for (const tx of state.feeTransactions) {
      const netTotal = Math.max(0, tx.amount - (tx.discount || 0));
      const paid = Math.min(netTotal, tx.paidAmount ?? (tx.status === 'Collected' ? netTotal : 0));
      const balance = Math.max(0, netTotal - paid);

      collectedFees += paid;
      if (tx.status === 'Overdue') {
        overdueFees += balance;
      } else if (balance > 0) {
        pendingFees += balance;
      }
    }

    const totalFees = collectedFees + pendingFees + overdueFees;
    const unreadCount = state.announcements.filter((a) => a.unread).length;

    const classCounts = Array.from({ length: 10 }, (_, i) => {
      const gradeLabel = `Grade ${i + 1}`;
      return {
        grade: `G${i + 1}`,
        fullGrade: gradeLabel,
        count: state.students.filter((s) => s.grade === gradeLabel).length,
      };
    });

    const hasFeeData = state.feeTransactions.length > 0;
    const monthlyFeeBars = hasFeeData
      ? [
          { month: 'Sep', collected: 485000, pending: 45000 },
          { month: 'Oct', collected: 512000, pending: 38000 },
          { month: 'Nov', collected: 498000, pending: 52000 },
          { month: 'Dec', collected: 530000, pending: 34000 },
          { month: 'Jan', collected: 545000, pending: 41000 },
          { month: 'Feb', collected: collectedFees, pending: pendingFees + overdueFees },
        ]
      : [
          { month: 'Sep', collected: 0, pending: 0 },
          { month: 'Oct', collected: 0, pending: 0 },
          { month: 'Nov', collected: 0, pending: 0 },
          { month: 'Dec', collected: 0, pending: 0 },
          { month: 'Jan', collected: 0, pending: 0 },
          { month: 'Feb', collected: 0, pending: 0 },
        ];

    return {
      totalStudents,
      totalTeachers,
      attendanceRate,
      todaysPresentStudents,
      todaysAbsentStudents,
      todaysMarkedTotal,
      monthlyAttendanceBars,
      collectedFees,
      pendingFees,
      overdueFees,
      totalFees,
      unreadCount,
      classCounts,
      monthlyFeeBars,
    };
  }, [state]);

  const addStudent = useCallback(
    (student: Omit<StudentRecord, 'id'>) => {
      const ts = Date.now();
      const activeEmail = userEmailRef.current;
      const baseSchoolName = rawStateRef.current.settings.schoolName;
      const resolvedSchoolName = student.schoolName?.trim() || baseSchoolName || 'Fsd Public School';
      const newStudent: StudentRecord = {
        ...student,
        schoolName: resolvedSchoolName,
        sourceEmail: student.sourceEmail || activeEmail || undefined,
        id: `stu-${ts}`,
        documents: student.documents ?? [
          {
            id: `doc-${ts}-1`,
            title: 'NADRA B-Form Copy',
            status: 'Pending',
            updatedAt: 'Today',
          },
          {
            id: `doc-${ts}-2`,
            title: 'Admission Form',
            status: 'Pending',
            updatedAt: 'Today',
          },
        ],
      };
      const prevSnapshot = rawStateRef.current;
      const classExists = prevSnapshot.classes.some((c) => c.className === student.grade);
      const createdClass: SchoolClassRecord | null = classExists
        ? null
        : {
            id: `cls-${student.grade.toLowerCase().replace(/\s+/g, '-')}`,
            className: student.grade,
            classTeacher: 'Class Teacher',
          };

      setState((prev) => {
        const nextClasses: SchoolClassRecord[] = prev.classes.some(
          (c) => c.className === student.grade
        )
          ? prev.classes
          : [
              ...prev.classes,
              createdClass ?? {
                id: `cls-${student.grade.toLowerCase().replace(/\s+/g, '-')}`,
                className: student.grade,
                classTeacher: 'Class Teacher',
              },
            ];
        return {
          ...prev,
          students: [newStudent, ...prev.students],
          classes: nextClasses,
          activityLog: [
            makeActivity(
              'Student Enrolled',
              `${student.name} (${resolvedSchoolName}) joined ${student.grade} - ${student.section}`,
              'student'
            ),
            ...prev.activityLog,
          ].slice(0, 12),
        };
      });

      // Immediately save into the Admin master directory and push to Supabase for ALL schools
      upsertStudentIntoMasterRegistry(newStudent);
      if (includeAllSchools) {
        setLocalDirectoryTick((n) => n + 1);
      }

      void (async () => {
        const isOwner = activeEmail ? await checkCloudOwnership(activeEmail) : false;
        const usePrimaryRaw =
          isOwner &&
          resolvedSchoolName.toLowerCase() === (baseSchoolName || '').trim().toLowerCase();
        const cloudKey =
          newStudent.cloudKey ||
          buildCloudScopeKey(newStudent.rollNo, resolvedSchoolName, activeEmail, usePrimaryRaw);
        const studentForCloud: StudentRecord = { ...newStudent, cloudKey };
        if (cloudKey && cloudKey !== newStudent.cloudKey) {
          setState((prev) => ({
            ...prev,
            students: prev.students.map((s) =>
              s.id === newStudent.id ? { ...s, cloudKey } : s
            ),
          }));
        }
        upsertStudentIntoMasterRegistry(studentForCloud);
        await syncStudentToSupabase(studentForCloud, { isPrimaryOwner: usePrimaryRaw });
        if (createdClass && isOwner) {
          await syncClassToSupabase(createdClass);
        }
      })();
    },
    [setState, checkCloudOwnership, includeAllSchools]
  );

  const deleteStudent = useCallback(
    (id: string) => {
      const target = stateRef.current.students.find((s) => s.id === id);
      setState((prev) => {
        const found = prev.students.find((s) => s.id === id);
        return {
          ...prev,
          students: prev.students.filter((s) => s.id !== id),
          activityLog: found
            ? [
                makeActivity(
                  'Student Removed',
                  `${found.name} (${found.rollNo}) removed from roster`,
                  'student'
                ),
                ...prev.activityLog,
              ].slice(0, 12)
            : prev.activityLog,
        };
      });

      if (target) {
        removeStudentFromMasterAndWorkspaces(target, storageKeyRef.current);
        if (includeAllSchools) {
          setCloudDirectory((prev) => ({
            ...prev,
            students: prev.students.filter((s) => !matchesStudentTarget(s, target)),
          }));
          setLocalDirectoryTick((n) => n + 1);
        }
      }
      void deleteStudentFromSupabase(target?.rollNo, id, target?.cloudKey);
    },
    [setState, includeAllSchools]
  );

  const toggleStudentDocument = useCallback(
    (studentId: string, docId: string) => {
      const existing = stateRef.current.students.find((s) => s.id === studentId);
      const updatedStudent: StudentRecord | null = existing
        ? {
            ...existing,
            documents: (existing.documents ?? []).map((doc) =>
              doc.id === docId
                ? {
                    ...doc,
                    status: doc.status === 'Verified' ? 'Pending' : 'Verified',
                    updatedAt: 'Today',
                  }
                : doc
            ),
          }
        : null;

      setState((prev) => ({
        ...prev,
        students: prev.students.map((stu) => {
          if (stu.id !== studentId) return stu;
          return {
            ...stu,
            documents: (stu.documents ?? []).map((doc) =>
              doc.id === docId
                ? {
                    ...doc,
                    status: doc.status === 'Verified' ? 'Pending' : 'Verified',
                    updatedAt: 'Today',
                  }
                : doc
            ),
          };
        }),
      }));

      if (updatedStudent) {
        upsertStudentIntoMasterRegistry(updatedStudent);
        if (includeAllSchools) {
          setCloudDirectory((prev) => ({
            ...prev,
            students: prev.students.map((s) =>
              matchesStudentTarget(s, updatedStudent) ? updatedStudent : s
            ),
          }));
          setLocalDirectoryTick((n) => n + 1);
        }
        void (async () => {
          const activeEmail = userEmailRef.current;
          const isOwner = activeEmail ? await checkCloudOwnership(activeEmail) : false;
          const usePrimaryRaw = isOwner && !updatedStudent.cloudKey?.includes('@@');
          await syncStudentToSupabase(updatedStudent, { isPrimaryOwner: usePrimaryRaw });
        })();
      }
    },
    [setState, checkCloudOwnership, includeAllSchools]
  );

  const addTeacher = useCallback(
    (
      teacher: Omit<TeacherRecord, 'id'>,
      salaryOpts?: { month?: string; allowance?: number; deduction?: number }
    ) => {
      const ts = Date.now();
      const newId = `tch-${ts}`;
      const today = getKarachiDateString();
      const { monthLabel } = getKarachiMonthYear();
      const allowance = Math.max(0, salaryOpts?.allowance ?? 0);
      const deduction = Math.max(0, salaryOpts?.deduction ?? 0);
      const salaryMonth = salaryOpts?.month?.trim() || monthLabel;
      const netSalary = Math.max(0, teacher.monthlySalary + allowance - deduction);

      const activeEmail = userEmailRef.current;
      const baseSchoolName = rawStateRef.current.settings.schoolName;
      const resolvedSchoolName = teacher.schoolName?.trim() || baseSchoolName || 'Fsd Public School';

      const newTeacher: TeacherRecord = {
        ...teacher,
        schoolName: resolvedSchoolName,
        sourceEmail: teacher.sourceEmail || activeEmail || undefined,
        id: newId,
      };
      const newAttendance: TeacherAttendanceRecord = {
        id: `tatt-${newId}-${today}`,
        teacherId: newId,
        date: today,
        status: 'Present',
        checkIn: getKarachiTimeString(),
        checkOut: '',
        updatedAt: `${today} ${getKarachiTimeString()} PKT`,
      };
      const newSalary: TeacherSalaryRecord = {
        id: `sal-${ts}`,
        teacherId: newId,
        teacherName: teacher.name,
        month: salaryMonth,
        basicSalary: teacher.monthlySalary,
        allowance,
        deduction,
        netSalary,
        status: 'Pending',
      };

      setState((prev) => ({
        ...prev,
        teachers: [newTeacher, ...prev.teachers],
        teacherAttendance: [newAttendance, ...prev.teacherAttendance],
        teacherSalaries: [newSalary, ...prev.teacherSalaries],
        activityLog: [
          makeActivity(
            'Faculty Added',
            `${teacher.name} (${resolvedSchoolName}) assigned to ${teacher.subject}`,
            'student'
          ),
          ...prev.activityLog,
        ].slice(0, 12),
      }));

      // Immediately save into the Admin master directory and push to Supabase for ALL schools
      upsertTeacherIntoMasterRegistry(newTeacher);
      if (includeAllSchools) {
        setLocalDirectoryTick((n) => n + 1);
      }

      void (async () => {
        const isOwner = activeEmail ? await checkCloudOwnership(activeEmail) : false;
        const usePrimaryRaw =
          isOwner &&
          resolvedSchoolName.toLowerCase() === (baseSchoolName || '').trim().toLowerCase();
        const cloudKey =
          newTeacher.cloudKey ||
          buildCloudScopeKey(newTeacher.employeeId, resolvedSchoolName, activeEmail, usePrimaryRaw);
        const teacherForCloud: TeacherRecord = { ...newTeacher, cloudKey };
        if (cloudKey && cloudKey !== newTeacher.cloudKey) {
          setState((prev) => ({
            ...prev,
            teachers: prev.teachers.map((t) =>
              t.id === newTeacher.id ? { ...t, cloudKey } : t
            ),
          }));
        }
        upsertTeacherIntoMasterRegistry(teacherForCloud);
        await syncTeacherToSupabase(teacherForCloud, { isPrimaryOwner: usePrimaryRaw });
        if (isOwner) {
          await syncTeacherAttendanceToSupabase(newAttendance);
          await syncTeacherSalaryToSupabase(newSalary);
        }
      })();
    },
    [setState, checkCloudOwnership, includeAllSchools]
  );

  const deleteTeacher = useCallback(
    (id: string) => {
      const target = stateRef.current.teachers.find((t) => t.id === id);
      setState((prev) => ({
        ...prev,
        teachers: prev.teachers.filter((t) => t.id !== id),
        teacherAttendance: prev.teacherAttendance.filter((a) => a.teacherId !== id),
        teacherSalaries: prev.teacherSalaries.filter((s) => s.teacherId !== id),
      }));
      if (target) {
        removeTeacherFromMasterAndWorkspaces(target, storageKeyRef.current);
        if (includeAllSchools) {
          setCloudDirectory((prev) => ({
            ...prev,
            teachers: prev.teachers.filter((t) => !matchesTeacherTarget(t, target)),
          }));
          setLocalDirectoryTick((n) => n + 1);
        }
      }
      void deleteTeacherFromSupabase(target?.employeeId, id, target?.cloudKey);
    },
    [setState, includeAllSchools]
  );

  const upsertTeacherAttendance = useCallback(
    (payload: {
      teacherId: string;
      date: string;
      status: TeacherAttendanceStatus;
      checkIn?: string;
      checkOut?: string;
      remarks?: string;
    }) => {
      const timestamp = `${getKarachiDateString()} ${getKarachiTimeString()} PKT`;
      const curr = stateRef.current;
      const existing = curr.teacherAttendance.find(
        (a) => a.teacherId === payload.teacherId && a.date === payload.date
      );
      const nextRecord: TeacherAttendanceRecord = {
        id: existing ? existing.id : `tatt-${payload.teacherId}-${payload.date}`,
        teacherId: payload.teacherId,
        date: payload.date,
        status: payload.status,
        checkIn:
          payload.status === 'Absent'
            ? ''
            : payload.checkIn !== undefined
            ? payload.checkIn
            : existing?.checkIn || getKarachiTimeString(),
        checkOut:
          payload.status === 'Absent'
            ? ''
            : payload.checkOut !== undefined
            ? payload.checkOut
            : existing?.checkOut || '',
        remarks:
          payload.remarks !== undefined
            ? payload.remarks
            : existing?.remarks || '',
        updatedAt: timestamp,
      };

      setState((prev) => {
        const existingIdx = prev.teacherAttendance.findIndex(
          (a) => a.teacherId === payload.teacherId && a.date === payload.date
        );
        const teacher = prev.teachers.find((t) => t.id === payload.teacherId);
        const nextList =
          existingIdx >= 0
            ? prev.teacherAttendance.map((a, idx) => (idx === existingIdx ? nextRecord : a))
            : [nextRecord, ...prev.teacherAttendance];

        return {
          ...prev,
          teacherAttendance: nextList,
          activityLog: teacher
            ? [
                makeActivity(
                  'Teacher Attendance Updated',
                  `${teacher.name} marked ${payload.status} for ${payload.date}`,
                  'attendance'
                ),
                ...prev.activityLog,
              ].slice(0, 12)
            : prev.activityLog,
        };
      });

      void runIfCloudOwned(() => syncTeacherAttendanceToSupabase(nextRecord));
    },
    [setState, runIfCloudOwned]
  );

  const setTeacherAttendanceStatus = useCallback(
    (teacherId: string, status: TeacherAttendanceStatus) => {
      upsertTeacherAttendance({
        teacherId,
        date: getKarachiDateString(),
        status,
      });
    },
    [upsertTeacherAttendance]
  );

  const deleteTeacherAttendance = useCallback(
    (id: string) => {
      const target = stateRef.current.teacherAttendance.find((a) => a.id === id);
      setState((prev) => ({
        ...prev,
        teacherAttendance: prev.teacherAttendance.filter((a) => a.id !== id),
      }));
      void runIfCloudOwned(() => deleteTeacherAttendanceFromSupabase(target));
    },
    [setState, runIfCloudOwned]
  );

  const addTeacherSalary = useCallback(
    (payload: Omit<TeacherSalaryRecord, 'id' | 'netSalary'>) => {
      const netSalary = Math.max(0, payload.basicSalary + payload.allowance - payload.deduction);
      const newSalary: TeacherSalaryRecord = {
        ...payload,
        id: `sal-${Date.now()}`,
        netSalary,
      };
      setState((prev) => ({
        ...prev,
        teacherSalaries: [newSalary, ...prev.teacherSalaries],
        activityLog: [
          makeActivity(
            'Salary Record Added',
            `${payload.teacherName} — ${payload.month} (${formatPKR(netSalary)})`,
            'fee'
          ),
          ...prev.activityLog,
        ].slice(0, 12),
      }));
      void runIfCloudOwned(() => syncTeacherSalaryToSupabase(newSalary));
    },
    [setState, runIfCloudOwned]
  );

  const updateTeacherSalary = useCallback(
    (
      salaryId: string,
      patch: Partial<
        Pick<
          TeacherSalaryRecord,
          'teacherId' | 'teacherName' | 'month' | 'basicSalary' | 'allowance' | 'deduction' | 'status' | 'paidDate'
        >
      >
    ) => {
      const existing = stateRef.current.teacherSalaries.find((s) => s.id === salaryId);
      let updatedSalary: TeacherSalaryRecord | null = null;
      if (existing) {
        const basicSalary = patch.basicSalary ?? existing.basicSalary;
        const allowance = patch.allowance ?? existing.allowance;
        const deduction = patch.deduction ?? existing.deduction;
        const nextStatus = patch.status ?? existing.status;
        const paidDate =
          nextStatus === 'Paid'
            ? patch.paidDate || existing.paidDate || getKarachiDateString()
            : undefined;
        updatedSalary = {
          ...existing,
          ...patch,
          basicSalary,
          allowance,
          deduction,
          netSalary: Math.max(0, basicSalary + allowance - deduction),
          status: nextStatus,
          paidDate,
        };
      }

      setState((prev) => ({
        ...prev,
        teacherSalaries: prev.teacherSalaries.map((sal) => {
          if (sal.id !== salaryId) return sal;
          const basicSalary = patch.basicSalary ?? sal.basicSalary;
          const allowance = patch.allowance ?? sal.allowance;
          const deduction = patch.deduction ?? sal.deduction;
          const nextStatus = patch.status ?? sal.status;
          const paidDate =
            nextStatus === 'Paid'
              ? patch.paidDate || sal.paidDate || getKarachiDateString()
              : undefined;
          return {
            ...sal,
            ...patch,
            basicSalary,
            allowance,
            deduction,
            netSalary: Math.max(0, basicSalary + allowance - deduction),
            status: nextStatus,
            paidDate,
          };
        }),
      }));

      if (updatedSalary) {
        void runIfCloudOwned(() => syncTeacherSalaryToSupabase(updatedSalary));
      }
    },
    [setState, runIfCloudOwned]
  );

  const deleteTeacherSalary = useCallback(
    (salaryId: string) => {
      const target = stateRef.current.teacherSalaries.find((s) => s.id === salaryId);
      setState((prev) => ({
        ...prev,
        teacherSalaries: prev.teacherSalaries.filter((s) => s.id !== salaryId),
      }));
      void runIfCloudOwned(() => deleteTeacherSalaryFromSupabase(target));
    },
    [setState, runIfCloudOwned]
  );

  const markTeacherSalaryPaid = useCallback(
    (salaryId: string) => {
      updateTeacherSalary(salaryId, {
        status: 'Paid',
        paidDate: getKarachiDateString(),
      });
    },
    [updateTeacherSalary]
  );

  const addSchoolClass = useCallback(
    (payload: { className: string; classTeacher: string }) => {
      const cleanName = payload.className.trim();
      const teacherName = payload.classTeacher.trim() || 'Class Teacher';
      const existing = stateRef.current.classes.find(
        (c) => c.className.toLowerCase() === cleanName.toLowerCase()
      );
      const classToSync: SchoolClassRecord = existing
        ? { ...existing, classTeacher: teacherName }
        : { id: `cls-${Date.now()}`, className: cleanName, classTeacher: teacherName };

      setState((prev) => {
        const found = prev.classes.find(
          (c) => c.className.toLowerCase() === cleanName.toLowerCase()
        );
        if (found) {
          const updatedClasses = prev.classes.map((c) =>
            c.id === found.id ? { ...c, classTeacher: teacherName } : c
          );
          return {
            ...prev,
            classes: updatedClasses,
            classAttendance: deriveClassAttendanceEntries(
              updatedClasses,
              prev.attendanceSessions,
              prev.students,
              getKarachiDateString()
            ),
          };
        }
        const nextClasses: SchoolClassRecord[] = [classToSync, ...prev.classes];
        return {
          ...prev,
          classes: nextClasses,
          classAttendance: deriveClassAttendanceEntries(
            nextClasses,
            prev.attendanceSessions,
            prev.students,
            getKarachiDateString()
          ),
        };
      });

      void runIfCloudOwned(() => syncClassToSupabase(classToSync));
    },
    [setState, runIfCloudOwned]
  );

  const saveStudentAttendanceSession = useCallback(
    (payload: {
      classId: string;
      className: string;
      classTeacher: string;
      attendanceDate: string; // YYYY-MM-DD (Asia/Karachi)
      markedBy: string;
      entries: Array<{
        studentId: string;
        studentName: string;
        rollNumber: string;
        status: StudentAttendanceStatus;
      }>;
    }) => {
      const nowLabel = `${getKarachiDateString()} ${getKarachiTimeString()} PKT`;
      const curr = stateRef.current;
      const existingSession = curr.attendanceSessions.find(
        (s) => s.classId === payload.classId && s.attendanceDate === payload.attendanceDate
      );
      const sessionId =
        existingSession?.id ?? `sess-${payload.classId}-${payload.attendanceDate}`;
      const presentCount = payload.entries.filter((e) => e.status === 'Present').length;
      const absentCount = payload.entries.filter((e) => e.status === 'Absent').length;
      const leaveCount = payload.entries.filter((e) => e.status === 'Leave').length;

      const nextSession: AttendanceSessionRecord = {
        id: sessionId,
        classId: payload.classId,
        className: payload.className,
        classTeacher: payload.classTeacher || 'Class Teacher',
        attendanceDate: payload.attendanceDate,
        markedBy: payload.markedBy,
        createdAt: existingSession?.createdAt ?? nowLabel,
        totalStudents: payload.entries.length,
        presentCount,
        absentCount,
        leaveCount,
      };
      const newEntries: StudentAttendanceEntry[] = payload.entries.map((entry) => ({
        id: `satt-${payload.classId}-${entry.studentId}-${payload.attendanceDate}`,
        sessionId,
        classId: payload.classId,
        className: payload.className,
        attendanceDate: payload.attendanceDate,
        studentId: entry.studentId,
        studentName: entry.studentName,
        rollNumber: entry.rollNumber,
        status: entry.status,
        updatedAt: nowLabel,
      }));
      const needClassInsert = !curr.classes.some((c) => c.id === payload.classId);

      setState((prev) => {
        let nextClasses = prev.classes;
        if (!nextClasses.some((c) => c.id === payload.classId)) {
          nextClasses = [
            {
              id: payload.classId,
              className: payload.className,
              classTeacher: payload.classTeacher || 'Class Teacher',
            },
            ...nextClasses,
          ];
        }

        const existingPrev = prev.attendanceSessions.find(
          (s) => s.classId === payload.classId && s.attendanceDate === payload.attendanceDate
        );
        const nextSessions = existingPrev
          ? prev.attendanceSessions.map((s) => (s.id === existingPrev.id ? nextSession : s))
          : [nextSession, ...prev.attendanceSessions];

        const entryStudentIds = new Set(payload.entries.map((e) => e.studentId));
        const filteredOldRecords = prev.attendanceRecords.filter(
          (r) =>
            !(
              r.classId === payload.classId &&
              r.attendanceDate === payload.attendanceDate &&
              entryStudentIds.has(r.studentId)
            ) && r.sessionId !== sessionId
        );

        const nextRecords = [...newEntries, ...filteredOldRecords];
        const nextStudents = recalculateStudentPcts(prev.students, nextRecords);
        const today = getKarachiDateString();

        return {
          ...prev,
          classes: nextClasses,
          students: nextStudents,
          attendanceSessions: nextSessions,
          attendanceRecords: nextRecords,
          attendanceHistory30d: deriveAttendanceHistory30d(nextSessions, today),
          classAttendance: deriveClassAttendanceEntries(
            nextClasses,
            nextSessions,
            nextStudents,
            today
          ),
          activityLog: [
            makeActivity(
              existingPrev ? 'Attendance Updated' : 'Attendance Marked',
              `${payload.className} (${payload.attendanceDate}): ${presentCount}/${payload.entries.length} present`,
              'attendance'
            ),
            ...prev.activityLog,
          ].slice(0, 12),
        };
      });

      void runIfCloudOwned(async () => {
        if (needClassInsert) {
          await syncClassToSupabase({
            id: payload.classId,
            className: payload.className,
            classTeacher: payload.classTeacher || 'Class Teacher',
          });
        }
        await syncAttendanceSessionToSupabase(nextSession, newEntries);
      });
    },
    [setState, runIfCloudOwned]
  );

  const updateStudentAttendanceRecord = useCallback(
    (recordId: string, status: StudentAttendanceStatus) => {
      const nowLabel = `${getKarachiDateString()} ${getKarachiTimeString()} PKT`;
      const curr = stateRef.current;
      const target = curr.attendanceRecords.find((r) => r.id === recordId);
      let updatedSessForSync: AttendanceSessionRecord | undefined;
      let updatedRecordsForSync: StudentAttendanceEntry[] = [];

      if (target) {
        const mapped = curr.attendanceRecords.map((r) =>
          r.id === recordId ? { ...r, status, updatedAt: nowLabel } : r
        );
        const sess = curr.attendanceSessions.find((s) => s.id === target.sessionId);
        if (sess) {
          updatedRecordsForSync = mapped.filter((r) => r.sessionId === sess.id);
          updatedSessForSync = {
            ...sess,
            totalStudents: updatedRecordsForSync.length,
            presentCount: updatedRecordsForSync.filter((r) => r.status === 'Present').length,
            absentCount: updatedRecordsForSync.filter((r) => r.status === 'Absent').length,
            leaveCount: updatedRecordsForSync.filter((r) => r.status === 'Leave').length,
          };
        }
      }

      setState((prev) => {
        const found = prev.attendanceRecords.find((r) => r.id === recordId);
        if (!found) return prev;

        const nextRecords = prev.attendanceRecords.map((r) =>
          r.id === recordId ? { ...r, status, updatedAt: nowLabel } : r
        );

        const nextSessions = prev.attendanceSessions.map((sess) => {
          if (sess.id !== found.sessionId) return sess;
          const sessRecords = nextRecords.filter((r) => r.sessionId === sess.id);
          return {
            ...sess,
            totalStudents: sessRecords.length,
            presentCount: sessRecords.filter((r) => r.status === 'Present').length,
            absentCount: sessRecords.filter((r) => r.status === 'Absent').length,
            leaveCount: sessRecords.filter((r) => r.status === 'Leave').length,
          };
        });

        const nextStudents = recalculateStudentPcts(prev.students, nextRecords);
        const today = getKarachiDateString();

        return {
          ...prev,
          students: nextStudents,
          attendanceRecords: nextRecords,
          attendanceSessions: nextSessions,
          attendanceHistory30d: deriveAttendanceHistory30d(nextSessions, today),
          classAttendance: deriveClassAttendanceEntries(
            prev.classes,
            nextSessions,
            nextStudents,
            today
          ),
          activityLog: [
            makeActivity(
              'Attendance Record Edited',
              `${found.studentName} (${found.attendanceDate}) changed to ${status}`,
              'attendance'
            ),
            ...prev.activityLog,
          ].slice(0, 12),
        };
      });

      if (updatedSessForSync) {
        void runIfCloudOwned(() =>
          syncAttendanceSessionToSupabase(updatedSessForSync, updatedRecordsForSync)
        );
      }
    },
    [setState, runIfCloudOwned]
  );

  const addClassAttendance = useCallback(
    (entry: Omit<ClassAttendanceEntry, 'id'>) => {
      setState((prev) => {
        const updatedClasses = [{ ...entry, id: `att-${Date.now()}` }, ...prev.classAttendance];
        const totalPresent = updatedClasses.reduce((s, c) => s + c.presentToday, 0);
        const totalStrength = updatedClasses.reduce((s, c) => s + c.totalStudents, 0);
        const newPct = totalStrength > 0 ? Math.round((totalPresent / totalStrength) * 100) : 0;

        const updatedHistory =
          prev.attendanceHistory30d.length > 0
            ? prev.attendanceHistory30d.map((pt, idx) =>
                idx === prev.attendanceHistory30d.length - 1
                  ? { ...pt, percentage: newPct, presentCount: totalPresent, totalCount: totalStrength }
                  : pt
              )
            : [
                {
                  day: 'Today',
                  dateLabel: getKarachiDateString(),
                  percentage: newPct,
                  presentCount: totalPresent,
                  totalCount: totalStrength,
                },
              ];

        return {
          ...prev,
          classAttendance: updatedClasses,
          attendanceHistory30d: updatedHistory,
          activityLog: [
            makeActivity(
              'Attendance Marked',
              `${entry.gradeSection}: ${entry.presentToday}/${entry.totalStudents} present`,
              'attendance'
            ),
            ...prev.activityLog,
          ].slice(0, 12),
        };
      });
    },
    [setState]
  );

  const updateClassAttendance = useCallback(
    (id: string, presentToday: number) => {
      setState((prev) => {
        const updatedClasses = prev.classAttendance.map((cls) => {
          if (cls.id !== id) return cls;
          const clamped = Math.max(0, Math.min(cls.totalStudents, presentToday));
          return {
            ...cls,
            presentToday: clamped,
            absentToday: cls.totalStudents - clamped,
            status: 'Marked' as const,
          };
        });
        const totalPresent = updatedClasses.reduce((s, c) => s + c.presentToday, 0);
        const totalStrength = updatedClasses.reduce((s, c) => s + c.totalStudents, 0);
        const newPct = totalStrength > 0 ? Math.round((totalPresent / totalStrength) * 100) : 0;

        const updatedHistory = prev.attendanceHistory30d.map((pt, idx) =>
          idx === prev.attendanceHistory30d.length - 1
            ? { ...pt, percentage: newPct, presentCount: totalPresent, totalCount: totalStrength }
            : pt
        );

        return {
          ...prev,
          classAttendance: updatedClasses,
          attendanceHistory30d: updatedHistory,
        };
      });
    },
    [setState]
  );

  const recordFeePayment = useCallback(
    (id: string, paymentAmount: number, discountAmount: number) => {
      const existing = stateRef.current.feeTransactions.find((tx) => tx.id === id);
      let updatedTxForSync: FeeTransaction | null = null;
      if (existing) {
        const discount = Math.max(0, Math.min(existing.amount, discountAmount));
        const netPayable = Math.max(0, existing.amount - discount);
        const nextPaid = Math.min(netPayable, (existing.paidAmount || 0) + Math.max(0, paymentAmount));
        const nextStatus: FeeTransaction['status'] =
          nextPaid >= netPayable ? 'Collected' : nextPaid > 0 ? 'Partial' : existing.status;
        updatedTxForSync = {
          ...existing,
          discount,
          paidAmount: nextPaid,
          paidDate: getKarachiDateString(),
          status: nextStatus,
        };
      }

      setState((prev) => {
        let logEntry: ActivityLogItem | null = null;
        const updatedFees = prev.feeTransactions.map((tx) => {
          if (tx.id !== id) return tx;
          const discount = Math.max(0, Math.min(tx.amount, discountAmount));
          const netPayable = Math.max(0, tx.amount - discount);
          const nextPaid = Math.min(netPayable, (tx.paidAmount || 0) + Math.max(0, paymentAmount));
          const nextStatus: FeeTransaction['status'] =
            nextPaid >= netPayable ? 'Collected' : nextPaid > 0 ? 'Partial' : tx.status;

          logEntry = makeActivity(
            'Fee Payment Recorded',
            `${tx.studentName} paid ${formatPKR(paymentAmount)} (${tx.receiptNo})`,
            'fee'
          );

          return {
            ...tx,
            discount,
            paidAmount: nextPaid,
            paidDate: new Date().toLocaleDateString('en-GB', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            }),
            status: nextStatus,
          };
        });

        return {
          ...prev,
          feeTransactions: updatedFees,
          activityLog: logEntry ? [logEntry, ...prev.activityLog].slice(0, 12) : prev.activityLog,
        };
      });

      if (updatedTxForSync) {
        void runIfCloudOwned(() => syncFeeTransactionToSupabase(updatedTxForSync));
      }
    },
    [setState, runIfCloudOwned]
  );

  const addFeeTransaction = useCallback(
    (tx: Omit<FeeTransaction, 'id'>) => {
      const newTx: FeeTransaction = { ...tx, id: `fee-${Date.now()}` };
      setState((prev) => ({
        ...prev,
        feeTransactions: [newTx, ...prev.feeTransactions],
        activityLog: [
          makeActivity(
            'Fee Challan Created',
            `${tx.receiptNo} for ${tx.studentName} (${formatPKR(tx.amount)})`,
            'fee'
          ),
          ...prev.activityLog,
        ].slice(0, 12),
      }));
      void runIfCloudOwned(() => syncFeeTransactionToSupabase(newTx));
    },
    [setState, runIfCloudOwned]
  );

  const addExam = useCallback(
    (exam: Omit<ExamSchedule, 'id'>) => {
      const newExam: ExamSchedule = { ...exam, id: `exm-${Date.now()}` };
      setState((prev) => ({
        ...prev,
        exams: [...prev.exams, newExam],
        activityLog: [
          makeActivity('Exam Scheduled', `${exam.title} on ${exam.date}`, 'exam'),
          ...prev.activityLog,
        ].slice(0, 12),
      }));
      void runIfCloudOwned(() => syncExamToSupabase(newExam));
    },
    [setState, runIfCloudOwned]
  );

  const deleteExam = useCallback(
    (id: string) => {
      const target = stateRef.current.exams.find((e) => e.id === id);
      setState((prev) => ({
        ...prev,
        exams: prev.exams.filter((e) => e.id !== id),
      }));
      void runIfCloudOwned(() => deleteExamFromSupabase(target));
    },
    [setState, runIfCloudOwned]
  );

  const saveStudentMarks = useCallback(
    (payload: {
      examId: string;
      studentId: string;
      studentName: string;
      rollNo: string;
      grade: string;
      subjects: SubjectMarks;
    }) => {
      const curr = stateRef.current;
      const existingMark = curr.examMarks.find(
        (m) => m.examId === payload.examId && m.studentId === payload.studentId
      );
      const savedMark: ExamMarkRecord = existingMark
        ? { ...existingMark, ...payload }
        : { id: `mrk-${Date.now()}`, ...payload };
      const parentExam = curr.exams.find((e) => e.id === payload.examId);

      setState((prev) => {
        const existingIdx = prev.examMarks.findIndex(
          (m) => m.examId === payload.examId && m.studentId === payload.studentId
        );
        const nextMarks: ExamMarkRecord[] =
          existingIdx >= 0
            ? prev.examMarks.map((m, i) => (i === existingIdx ? { ...m, ...payload } : m))
            : [savedMark, ...prev.examMarks];

        return {
          ...prev,
          examMarks: nextMarks,
          activityLog: [
            makeActivity('Exam Marks Saved', `Updated scores for ${payload.studentName}`, 'exam'),
            ...prev.activityLog,
          ].slice(0, 12),
        };
      });

      void runIfCloudOwned(() => syncExamMarkToSupabase(savedMark, parentExam));
    },
    [setState, runIfCloudOwned]
  );

  const addAnnouncement = useCallback(
    (announcement: Omit<Announcement, 'id'>) => {
      const newAnn: Announcement = { ...announcement, id: `ann-${Date.now()}`, unread: true };
      setState((prev) => ({
        ...prev,
        announcements: [newAnn, ...prev.announcements],
        activityLog: [
          makeActivity('Notice Published', announcement.title, 'notice'),
          ...prev.activityLog,
        ].slice(0, 12),
      }));
      void runIfCloudOwned(() => syncAnnouncementToSupabase(newAnn));
    },
    [setState, runIfCloudOwned]
  );

  const markAllAnnouncementsRead = useCallback(() => {
    setState((prev) => ({
      ...prev,
      announcements: prev.announcements.map((a) => ({ ...a, unread: false })),
    }));
    void runIfCloudOwned(() => markAllAnnouncementsReadInSupabase());
  }, [setState, runIfCloudOwned]);

  const sendSmsAlert = useCallback(
    (log: Omit<SmsLogItem, 'id' | 'sentAt' | 'status'>) => {
      const sentAt = new Date().toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setState((prev) => ({
        ...prev,
        smsLogs: [
          {
            ...log,
            id: `sms-${Date.now()}`,
            sentAt,
            status: 'Sent',
          },
          ...prev.smsLogs,
        ],
        activityLog: [
          makeActivity(
            `${log.channel} Alert Sent`,
            `${log.templateType} to ${log.recipient}`,
            'notice'
          ),
          ...prev.activityLog,
        ].slice(0, 12),
      }));
    },
    [setState]
  );

  const addTimetableSlot = useCallback(
    (slot: Omit<TimetableSlot, 'id'>) => {
      const newSlot: TimetableSlot = { ...slot, id: `tt-${Date.now()}` };
      setState((prev) => ({
        ...prev,
        timetable: [...prev.timetable, newSlot],
      }));
      void runIfCloudOwned(() => syncTimetableSlotToSupabase(newSlot));
    },
    [setState, runIfCloudOwned]
  );

  const addLibraryBook = useCallback(
    (book: Omit<LibraryBook, 'id'>) => {
      const newBook: LibraryBook = { ...book, id: `lib-${Date.now()}` };
      setState((prev) => ({
        ...prev,
        libraryBooks: [newBook, ...prev.libraryBooks],
      }));
      void runIfCloudOwned(() => syncLibraryBookToSupabase(newBook));
    },
    [setState, runIfCloudOwned]
  );

  const toggleLibraryBookIssue = useCallback(
    (id: string, issueInput?: string | BookIssueDetails) => {
      const existing = stateRef.current.libraryBooks.find((b) => b.id === id);
      let updatedBookForSync: LibraryBook | null = null;

      if (existing) {
        if (existing.issuedTo) {
          updatedBookForSync = {
            ...existing,
            issuedTo: undefined,
            issueDetails: undefined,
            copiesAvailable: Math.min(existing.copiesTotal, existing.copiesAvailable + 1),
          };
        } else {
          const todayIso = getKarachiDateString();
          const dueIso = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
          const details: BookIssueDetails =
            typeof issueInput === 'object' && issueInput !== null
              ? issueInput
              : {
                  studentName:
                    typeof issueInput === 'string' && issueInput.trim()
                      ? issueInput.trim()
                      : 'Student Borrower',
                  issueDate: todayIso,
                  dueDate: dueIso,
                };
          updatedBookForSync = {
            ...existing,
            issuedTo: details.studentName,
            issueDetails: details,
            copiesAvailable: Math.max(0, existing.copiesAvailable - 1),
          };
        }
      }

      setState((prev) => ({
        ...prev,
        libraryBooks: prev.libraryBooks.map((book) => {
          if (book.id !== id) return book;
          if (book.issuedTo) {
            return {
              ...book,
              issuedTo: undefined,
              issueDetails: undefined,
              copiesAvailable: Math.min(book.copiesTotal, book.copiesAvailable + 1),
            };
          }

          const todayIso = getKarachiDateString();
          const dueIso = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
          const details: BookIssueDetails =
            typeof issueInput === 'object' && issueInput !== null
              ? issueInput
              : {
                  studentName:
                    typeof issueInput === 'string' && issueInput.trim()
                      ? issueInput.trim()
                      : 'Student Borrower',
                  issueDate: todayIso,
                  dueDate: dueIso,
                };

          return {
            ...book,
            issuedTo: details.studentName,
            issueDetails: details,
            copiesAvailable: Math.max(0, book.copiesAvailable - 1),
          };
        }),
      }));

      if (updatedBookForSync) {
        void runIfCloudOwned(() => syncLibraryBookToSupabase(updatedBookForSync));
      }
    },
    [setState, runIfCloudOwned]
  );

  const updateSettings = useCallback(
    (nextSettings: Partial<SchoolSettings>) => {
      localSettingsDirtyRef.current = true;
      const prevSettings = rawStateRef.current.settings;
      const merged: SchoolSettings = {
        ...prevSettings,
        ...nextSettings,
      };
      const nextSchoolName = merged.schoolName?.trim();
      const prevSchoolName = prevSettings.schoolName?.trim();
      const schoolRenamed = Boolean(nextSchoolName && nextSchoolName !== prevSchoolName);

      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...nextSettings },
        students: schoolRenamed
          ? prev.students.map((s) =>
              !s.schoolName || s.schoolName === prevSchoolName
                ? { ...s, schoolName: nextSchoolName }
                : s
            )
          : prev.students,
        teachers: schoolRenamed
          ? prev.teachers.map((t) =>
              !t.schoolName || t.schoolName === prevSchoolName
                ? { ...t, schoolName: nextSchoolName }
                : t
            )
          : prev.teachers,
      }));

      if (schoolRenamed && nextSchoolName) {
        const activeEmail = userEmailRef.current;
        const renamedStudents = rawStateRef.current.students
          .filter((s) => !s.schoolName || s.schoolName === prevSchoolName)
          .map((s) => ({ ...s, schoolName: nextSchoolName, sourceEmail: s.sourceEmail || activeEmail || undefined }));
        const renamedTeachers = rawStateRef.current.teachers
          .filter((t) => !t.schoolName || t.schoolName === prevSchoolName)
          .map((t) => ({ ...t, schoolName: nextSchoolName, sourceEmail: t.sourceEmail || activeEmail || undefined }));

        for (const s of renamedStudents) {
          upsertStudentIntoMasterRegistry(s);
        }
        for (const t of renamedTeachers) {
          upsertTeacherIntoMasterRegistry(t);
        }
        if (includeAllSchools) {
          setLocalDirectoryTick((n) => n + 1);
        }

        if (renamedStudents.length > 0 || renamedTeachers.length > 0) {
          void (async () => {
            const isOwner = activeEmail ? await checkCloudOwnership(activeEmail) : false;
            for (const s of renamedStudents) {
              const usePrimaryRaw = isOwner && !s.cloudKey?.includes('@@');
              await syncStudentToSupabase(s, { isPrimaryOwner: usePrimaryRaw });
            }
            for (const t of renamedTeachers) {
              const usePrimaryRaw = isOwner && !t.cloudKey?.includes('@@');
              await syncTeacherToSupabase(t, { isPrimaryOwner: usePrimaryRaw });
            }
          })();
        }
      }

      void runIfCloudOwned(() => syncSchoolSettingsToSupabase(merged));
    },
    [setState, runIfCloudOwned, includeAllSchools, checkCloudOwnership]
  );

  const clearAllData = useCallback(() => {
    const curr = rawStateRef.current;
    const empty = createEmptySchoolState({
      schoolName: curr.settings.schoolName,
      schoolLogoUrl: curr.settings.schoolLogoUrl,
      contactPhone: curr.settings.contactPhone,
      address: curr.settings.address,
      contactEmail: curr.settings.contactEmail,
      isRegistered: curr.settings.isRegistered,
    });
    setState(empty);
    if (includeAllSchools && typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(ADMIN_MASTER_STUDENTS_KEY);
        window.localStorage.removeItem(ADMIN_MASTER_TEACHERS_KEY);
        window.localStorage.removeItem(ADMIN_DELETED_KEYS_KEY);
      } catch {
        // Ignore storage errors
      }
      setCloudDirectory({ students: [], teachers: [] });
      setLocalDirectoryTick((n) => n + 1);
    }
    void runIfCloudOwned(() => clearSchoolDataInSupabase());
  }, [setState, runIfCloudOwned, includeAllSchools]);

  const loadDemoData = useCallback(() => {
    const curr = rawStateRef.current;
    const demo = createDemoSchoolState({
      schoolName: curr.settings.schoolName,
      schoolLogoUrl: curr.settings.schoolLogoUrl,
      contactPhone: curr.settings.contactPhone,
      address: curr.settings.address,
      contactEmail: curr.settings.contactEmail,
      isRegistered: true,
    });
    setState(demo);
    void runIfCloudOwned(() => pushFullStateToSupabase(demo));
  }, [setState, runIfCloudOwned]);

  const syncNowToSupabase = useCallback(async () => {
    const activeEmail = userEmailRef.current;
    if (!activeEmail) {
      return { ok: false, error: 'Sign in with an email before syncing to Supabase.' };
    }
    const allowed = await checkCloudOwnership(activeEmail);
    if (!allowed) {
      const targetList = includeAllSchools ? stateRef.current : rawStateRef.current;
      for (const stu of targetList.students) {
        const stuSchool = stu.schoolName?.trim() || targetList.settings.schoolName;
        const stuEmail = stu.sourceEmail || activeEmail;
        const cloudKey =
          stu.cloudKey || buildCloudScopeKey(stu.rollNo, stuSchool, stuEmail, false);
        await syncStudentToSupabase(
          { ...stu, schoolName: stuSchool, sourceEmail: stuEmail, cloudKey },
          { isPrimaryOwner: false }
        );
      }
      for (const tch of targetList.teachers) {
        const tchSchool = tch.schoolName?.trim() || targetList.settings.schoolName;
        const tchEmail = tch.sourceEmail || activeEmail;
        const cloudKey =
          tch.cloudKey || buildCloudScopeKey(tch.employeeId, tchSchool, tchEmail, false);
        await syncTeacherToSupabase(
          { ...tch, schoolName: tchSchool, sourceEmail: tchEmail, cloudKey },
          { isPrimaryOwner: false }
        );
      }
      if (includeAllSchools) {
        return { ok: true, error: null };
      }
      return {
        ok: true,
        error: null,
      };
    }
    return pushFullStateToSupabase(includeAllSchools ? stateRef.current : rawStateRef.current);
  }, [checkCloudOwnership, includeAllSchools]);

  const importFullState = useCallback(
    async (raw: Partial<SchoolState>) => {
      const curr = rawStateRef.current;
      const defaults = createEmptySchoolState({
        schoolName: curr.settings.schoolName,
        schoolLogoUrl: curr.settings.schoolLogoUrl,
        contactPhone: curr.settings.contactPhone,
        address: curr.settings.address,
        contactEmail: userEmailRef.current || curr.settings.contactEmail,
        isRegistered: curr.settings.isRegistered,
      });
      const normalized = normalizeParsedSchoolState(raw, defaults);
      setState(normalized);
      const activeEmail = userEmailRef.current;
      if (!activeEmail) {
        return { ok: false, error: 'Saved locally.' };
      }
      const allowed = await checkCloudOwnership(activeEmail);
      if (!allowed) {
        return { ok: false, error: 'Saved separately for this email in browser storage.' };
      }
      return pushFullStateToSupabase(normalized);
    },
    [setState, checkCloudOwnership]
  );

  return {
    state,
    metrics,
    isStoreReady: store.key === storageKey,
    addStudent,
    deleteStudent,
    toggleStudentDocument,
    addTeacher,
    deleteTeacher,
    upsertTeacherAttendance,
    setTeacherAttendanceStatus,
    deleteTeacherAttendance,
    addTeacherSalary,
    updateTeacherSalary,
    deleteTeacherSalary,
    markTeacherSalaryPaid,
    addSchoolClass,
    saveStudentAttendanceSession,
    updateStudentAttendanceRecord,
    addClassAttendance,
    updateClassAttendance,
    recordFeePayment,
    addFeeTransaction,
    addExam,
    deleteExam,
    saveStudentMarks,
    addAnnouncement,
    markAllAnnouncementsRead,
    sendSmsAlert,
    addTimetableSlot,
    addLibraryBook,
    toggleLibraryBookIssue,
    updateSettings,
    clearAllData,
    loadDemoData,
    refreshStore,
    syncNowToSupabase,
    importFullState,
  };
}
