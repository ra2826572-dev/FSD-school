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

function getStorageKey(userEmail?: string): string {
  const normalized = userEmail?.trim().toLowerCase();
  return normalized
    ? `fsd_school_workspace_v5_${normalized}`
    : 'fsd_school_workspace_v5_guest';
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
      teacherId: rec.teacherId,
      date: rec.date,
      status: mappedStatus,
      checkIn: rec.checkIn ?? '',
      checkOut: rec.checkOut ?? '',
      remarks: rec.remarks ?? '',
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

function loadSchoolState(storageKey: string, userEmail?: string): SchoolState {
  const emptyDefaults = createEmptySchoolState({
    isRegistered: false,
    contactEmail: userEmail || 'admin@fsdschool.edu.pk',
  });
  if (typeof window === 'undefined') {
    return emptyDefaults;
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SchoolState>;
      const students = Array.isArray(parsed.students) ? parsed.students : [];
      const classes = Array.isArray(parsed.classes) ? parsed.classes : [];
      const attendanceSessions = Array.isArray(parsed.attendanceSessions)
        ? parsed.attendanceSessions
        : [];
      const attendanceRecords = Array.isArray(parsed.attendanceRecords)
        ? parsed.attendanceRecords
        : [];
      const today = getKarachiDateString();

      return {
        ...emptyDefaults,
        ...parsed,
        students,
        teacherAttendance: normalizeTeacherAttendance(parsed.teacherAttendance),
        classes,
        attendanceSessions,
        attendanceRecords,
        attendanceHistory30d:
          attendanceSessions.length > 0
            ? deriveAttendanceHistory30d(attendanceSessions, today)
            : Array.isArray(parsed.attendanceHistory30d)
            ? parsed.attendanceHistory30d
            : [],
        classAttendance:
          classes.length > 0
            ? deriveClassAttendanceEntries(classes, attendanceSessions, students, today)
            : Array.isArray(parsed.classAttendance)
            ? parsed.classAttendance
            : [],
        settings: {
          ...emptyDefaults.settings,
          ...(parsed.settings ?? {}),
        },
      };
    }

    // Preserve school registration settings from prior v4 storage while clearing stale seeded data
    const legacyKey = storageKey.replace('_v5_', '_v4_');
    const legacyRaw = window.localStorage.getItem(legacyKey);
    if (legacyRaw) {
      const legacyParsed = JSON.parse(legacyRaw) as Partial<SchoolState>;
      if (legacyParsed.settings) {
        return {
          ...emptyDefaults,
          settings: {
            ...emptyDefaults.settings,
            ...legacyParsed.settings,
          },
        };
      }
    }

    return emptyDefaults;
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

export function useSchoolStore(userEmail?: string) {
  const storageKey = getStorageKey(userEmail);
  const storageKeyRef = useRef(storageKey);
  storageKeyRef.current = storageKey;
  const userEmailRef = useRef(userEmail);
  userEmailRef.current = userEmail;

  const [store, setStore] = useState<{ key: string; state: SchoolState }>(() => ({
    key: '__ssr_unhydrated__',
    state: createEmptySchoolState({
      isRegistered: false,
      contactEmail: userEmail || 'admin@fsdschool.edu.pk',
    }),
  }));

  const state = store.state;

  useEffect(() => {
    if (store.key !== storageKey) {
      setStore({ key: storageKey, state: loadSchoolState(storageKey, userEmail) });
    }
  }, [storageKey, store.key, userEmail]);

  useEffect(() => {
    if (store.key !== storageKey) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(store.state));
    } catch {
      // Ignore storage quota errors
    }
  }, [storageKey, store]);

  const setState = useCallback(
    (updater: SchoolState | ((prev: SchoolState) => SchoolState)) => {
      const activeKey = storageKeyRef.current;
      const activeEmail = userEmailRef.current;
      setStore((curr) => {
        const base =
          curr.key === activeKey ? curr.state : loadSchoolState(activeKey, activeEmail);
        const next = typeof updater === 'function' ? updater(base) : updater;
        try {
          window.localStorage.setItem(activeKey, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
        return { key: activeKey, state: next };
      });
    },
    []
  );

  const refreshStore = useCallback(() => {
    const activeKey = storageKeyRef.current;
    const activeEmail = userEmailRef.current;
    setStore({ key: activeKey, state: loadSchoolState(activeKey, activeEmail) });
  }, []);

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
      setState((prev) => {
        const newStudent: StudentRecord = {
          ...student,
          id: `stu-${Date.now()}`,
          documents: student.documents ?? [
            {
              id: `doc-${Date.now()}-1`,
              title: 'NADRA B-Form Copy',
              status: 'Pending',
              updatedAt: 'Today',
            },
            {
              id: `doc-${Date.now()}-2`,
              title: 'Admission Form',
              status: 'Verified',
              updatedAt: 'Today',
            },
          ],
        };
        const classExists = prev.classes.some((c) => c.className === student.grade);
        const nextClasses: SchoolClassRecord[] = classExists
          ? prev.classes
          : [
              ...prev.classes,
              {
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
              `${student.name} joined ${student.grade} - ${student.section}`,
              'student'
            ),
            ...prev.activityLog,
          ].slice(0, 12),
        };
      });
    },
    [setState]
  );

  const deleteStudent = useCallback(
    (id: string) => {
      setState((prev) => {
        const target = prev.students.find((s) => s.id === id);
        return {
          ...prev,
          students: prev.students.filter((s) => s.id !== id),
          activityLog: target
            ? [
                makeActivity(
                  'Student Removed',
                  `${target.name} (${target.rollNo}) removed from roster`,
                  'student'
                ),
                ...prev.activityLog,
              ].slice(0, 12)
            : prev.activityLog,
        };
      });
    },
    [setState]
  );

  const toggleStudentDocument = useCallback(
    (studentId: string, docId: string) => {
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
    },
    [setState]
  );

  const addTeacher = useCallback(
    (
      teacher: Omit<TeacherRecord, 'id'>,
      salaryOpts?: { month?: string; allowance?: number; deduction?: number }
    ) => {
      const newId = `tch-${Date.now()}`;
      const today = getKarachiDateString();
      const { monthLabel } = getKarachiMonthYear();
      const allowance = Math.max(0, salaryOpts?.allowance ?? 0);
      const deduction = Math.max(0, salaryOpts?.deduction ?? 0);
      const salaryMonth = salaryOpts?.month?.trim() || monthLabel;
      const netSalary = Math.max(0, teacher.monthlySalary + allowance - deduction);

      setState((prev) => ({
        ...prev,
        teachers: [{ ...teacher, id: newId }, ...prev.teachers],
        teacherAttendance: [
          {
            id: `tatt-${newId}-${today}`,
            teacherId: newId,
            date: today,
            status: 'Present',
            checkIn: getKarachiTimeString(),
            checkOut: '',
            updatedAt: `${today} ${getKarachiTimeString()} PKT`,
          },
          ...prev.teacherAttendance,
        ],
        teacherSalaries: [
          {
            id: `sal-${Date.now()}`,
            teacherId: newId,
            teacherName: teacher.name,
            month: salaryMonth,
            basicSalary: teacher.monthlySalary,
            allowance,
            deduction,
            netSalary,
            status: 'Pending',
          },
          ...prev.teacherSalaries,
        ],
        activityLog: [
          makeActivity(
            'Faculty Added',
            `${teacher.name} assigned to ${teacher.subject}`,
            'student'
          ),
          ...prev.activityLog,
        ].slice(0, 12),
      }));
    },
    [setState]
  );

  const deleteTeacher = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        teachers: prev.teachers.filter((t) => t.id !== id),
        teacherAttendance: prev.teacherAttendance.filter((a) => a.teacherId !== id),
        teacherSalaries: prev.teacherSalaries.filter((s) => s.teacherId !== id),
      }));
    },
    [setState]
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
      setState((prev) => {
        const existingIdx = prev.teacherAttendance.findIndex(
          (a) => a.teacherId === payload.teacherId && a.date === payload.date
        );
        const teacher = prev.teachers.find((t) => t.id === payload.teacherId);
        const defaultCheckIn =
          payload.status === 'Absent'
            ? ''
            : payload.checkIn !== undefined
            ? payload.checkIn
            : existingIdx >= 0
            ? prev.teacherAttendance[existingIdx].checkIn || '08:00'
            : getKarachiTimeString();

        const nextRecord: TeacherAttendanceRecord = {
          id:
            existingIdx >= 0
              ? prev.teacherAttendance[existingIdx].id
              : `tatt-${payload.teacherId}-${payload.date}`,
          teacherId: payload.teacherId,
          date: payload.date,
          status: payload.status,
          checkIn: defaultCheckIn,
          checkOut:
            payload.status === 'Absent'
              ? ''
              : payload.checkOut !== undefined
              ? payload.checkOut
              : existingIdx >= 0
              ? prev.teacherAttendance[existingIdx].checkOut || ''
              : '',
          remarks:
            payload.remarks !== undefined
              ? payload.remarks
              : existingIdx >= 0
              ? prev.teacherAttendance[existingIdx].remarks || ''
              : '',
          updatedAt: timestamp,
        };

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
    },
    [setState]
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
      setState((prev) => ({
        ...prev,
        teacherAttendance: prev.teacherAttendance.filter((a) => a.id !== id),
      }));
    },
    [setState]
  );

  const addTeacherSalary = useCallback(
    (payload: Omit<TeacherSalaryRecord, 'id' | 'netSalary'>) => {
      const netSalary = Math.max(0, payload.basicSalary + payload.allowance - payload.deduction);
      setState((prev) => ({
        ...prev,
        teacherSalaries: [
          {
            ...payload,
            id: `sal-${Date.now()}`,
            netSalary,
          },
          ...prev.teacherSalaries,
        ],
        activityLog: [
          makeActivity(
            'Salary Record Added',
            `${payload.teacherName} — ${payload.month} (${formatPKR(netSalary)})`,
            'fee'
          ),
          ...prev.activityLog,
        ].slice(0, 12),
      }));
    },
    [setState]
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
    },
    [setState]
  );

  const deleteTeacherSalary = useCallback(
    (salaryId: string) => {
      setState((prev) => ({
        ...prev,
        teacherSalaries: prev.teacherSalaries.filter((s) => s.id !== salaryId),
      }));
    },
    [setState]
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
      setState((prev) => {
        const cleanName = payload.className.trim();
        const existing = prev.classes.find(
          (c) => c.className.toLowerCase() === cleanName.toLowerCase()
        );
        if (existing) {
          const updatedClasses = prev.classes.map((c) =>
            c.id === existing.id
              ? { ...c, classTeacher: payload.classTeacher.trim() || c.classTeacher }
              : c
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
        const nextClasses: SchoolClassRecord[] = [
          {
            id: `cls-${Date.now()}`,
            className: cleanName,
            classTeacher: payload.classTeacher.trim() || 'Class Teacher',
          },
          ...prev.classes,
        ];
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
    },
    [setState]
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
      setState((prev) => {
        // Ensure class exists in classes list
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

        // Prevent duplicate session for same class + date
        const existingSession = prev.attendanceSessions.find(
          (s) =>
            s.classId === payload.classId && s.attendanceDate === payload.attendanceDate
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

        const nextSessions = existingSession
          ? prev.attendanceSessions.map((s) => (s.id === sessionId ? nextSession : s))
          : [nextSession, ...prev.attendanceSessions];

        // Prevent duplicate student + class + date records by replacing entries for (classId, attendanceDate)
        const entryStudentIds = new Set(payload.entries.map((e) => e.studentId));
        const filteredOldRecords = prev.attendanceRecords.filter(
          (r) =>
            !(
              r.classId === payload.classId &&
              r.attendanceDate === payload.attendanceDate &&
              entryStudentIds.has(r.studentId)
            ) && r.sessionId !== sessionId
        );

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
              existingSession ? 'Attendance Updated' : 'Attendance Marked',
              `${payload.className} (${payload.attendanceDate}): ${presentCount}/${payload.entries.length} present`,
              'attendance'
            ),
            ...prev.activityLog,
          ].slice(0, 12),
        };
      });
    },
    [setState]
  );

  const updateStudentAttendanceRecord = useCallback(
    (recordId: string, status: StudentAttendanceStatus) => {
      const nowLabel = `${getKarachiDateString()} ${getKarachiTimeString()} PKT`;
      setState((prev) => {
        const target = prev.attendanceRecords.find((r) => r.id === recordId);
        if (!target) return prev;

        const nextRecords = prev.attendanceRecords.map((r) =>
          r.id === recordId ? { ...r, status, updatedAt: nowLabel } : r
        );

        const nextSessions = prev.attendanceSessions.map((sess) => {
          if (sess.id !== target.sessionId) return sess;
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
              `${target.studentName} (${target.attendanceDate}) changed to ${status}`,
              'attendance'
            ),
            ...prev.activityLog,
          ].slice(0, 12),
        };
      });
    },
    [setState]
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
    },
    [setState]
  );

  const addFeeTransaction = useCallback(
    (tx: Omit<FeeTransaction, 'id'>) => {
      setState((prev) => ({
        ...prev,
        feeTransactions: [{ ...tx, id: `fee-${Date.now()}` }, ...prev.feeTransactions],
        activityLog: [
          makeActivity(
            'Fee Challan Created',
            `${tx.receiptNo} for ${tx.studentName} (${formatPKR(tx.amount)})`,
            'fee'
          ),
          ...prev.activityLog,
        ].slice(0, 12),
      }));
    },
    [setState]
  );

  const addExam = useCallback(
    (exam: Omit<ExamSchedule, 'id'>) => {
      setState((prev) => ({
        ...prev,
        exams: [...prev.exams, { ...exam, id: `exm-${Date.now()}` }],
        activityLog: [
          makeActivity('Exam Scheduled', `${exam.title} on ${exam.date}`, 'exam'),
          ...prev.activityLog,
        ].slice(0, 12),
      }));
    },
    [setState]
  );

  const deleteExam = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        exams: prev.exams.filter((e) => e.id !== id),
      }));
    },
    [setState]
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
      setState((prev) => {
        const existingIdx = prev.examMarks.findIndex(
          (m) => m.examId === payload.examId && m.studentId === payload.studentId
        );
        const nextMarks: ExamMarkRecord[] =
          existingIdx >= 0
            ? prev.examMarks.map((m, i) => (i === existingIdx ? { ...m, ...payload } : m))
            : [{ id: `mrk-${Date.now()}`, ...payload }, ...prev.examMarks];

        return {
          ...prev,
          examMarks: nextMarks,
          activityLog: [
            makeActivity('Exam Marks Saved', `Updated scores for ${payload.studentName}`, 'exam'),
            ...prev.activityLog,
          ].slice(0, 12),
        };
      });
    },
    [setState]
  );

  const addAnnouncement = useCallback(
    (announcement: Omit<Announcement, 'id'>) => {
      setState((prev) => ({
        ...prev,
        announcements: [
          { ...announcement, id: `ann-${Date.now()}`, unread: true },
          ...prev.announcements,
        ],
        activityLog: [
          makeActivity('Notice Published', announcement.title, 'notice'),
          ...prev.activityLog,
        ].slice(0, 12),
      }));
    },
    [setState]
  );

  const markAllAnnouncementsRead = useCallback(() => {
    setState((prev) => ({
      ...prev,
      announcements: prev.announcements.map((a) => ({ ...a, unread: false })),
    }));
  }, [setState]);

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
            status: 'Queued (Mock Gateway)',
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
      setState((prev) => ({
        ...prev,
        timetable: [...prev.timetable, { ...slot, id: `tt-${Date.now()}` }],
      }));
    },
    [setState]
  );

  const addLibraryBook = useCallback(
    (book: Omit<LibraryBook, 'id'>) => {
      setState((prev) => ({
        ...prev,
        libraryBooks: [{ ...book, id: `lib-${Date.now()}` }, ...prev.libraryBooks],
      }));
    },
    [setState]
  );

  const toggleLibraryBookIssue = useCallback(
    (id: string, issueInput?: string | BookIssueDetails) => {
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
    },
    [setState]
  );

  const updateSettings = useCallback(
    (nextSettings: Partial<SchoolSettings>) => {
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...nextSettings },
      }));
    },
    [setState]
  );

  const clearAllData = useCallback(() => {
    setState((prev) =>
      createEmptySchoolState({
        schoolName: prev.settings.schoolName,
        schoolLogoUrl: prev.settings.schoolLogoUrl,
        contactPhone: prev.settings.contactPhone,
        address: prev.settings.address,
        contactEmail: prev.settings.contactEmail,
        isRegistered: prev.settings.isRegistered,
      })
    );
  }, [setState]);

  const loadDemoData = useCallback(() => {
    setState((prev) =>
      createDemoSchoolState({
        schoolName: prev.settings.schoolName,
        schoolLogoUrl: prev.settings.schoolLogoUrl,
        contactPhone: prev.settings.contactPhone,
        address: prev.settings.address,
        contactEmail: prev.settings.contactEmail,
        isRegistered: true,
      })
    );
  }, [setState]);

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
  };
}
