import type {
  AttendanceDayPoint,
  AttendanceSessionRecord,
  ClassAttendanceEntry,
  ExamMarkRecord,
  FeeTransaction,
  LibraryBook,
  SchoolClassRecord,
  SchoolState,
  StudentAttendanceEntry,
  StudentAttendanceStatus,
  StudentRecord,
  TeacherAttendanceRecord,
  TeacherAttendanceStatus,
  TeacherRecord,
  TeacherSalaryRecord,
} from '../types/school';
import {
  formatShortDateLabel,
  getIsoWeekdayLabel,
  getKarachiDateString,
  getKarachiMonthYear,
  shiftIsoDate,
} from '../utils/dateKarachi';

const FIRST_NAMES_BOYS = [
  'Ahmed',
  'Hassan',
  'Usman',
  'Bilal',
  'Hamza',
  'Zain',
  'Saad',
  'Umer',
  'Daniyal',
  'Fahad',
  'Talha',
  'Ahsan',
  'Waqas',
  'Kamran',
  'Salman',
];

const FIRST_NAMES_GIRLS = [
  'Ayesha',
  'Fatima',
  'Zainab',
  'Hira',
  'Sana',
  'Maryam',
  'Amna',
  'Khadija',
  'Laiba',
  'Nimra',
  'Mahnoor',
  'Eman',
  'Iqra',
  'Rida',
  'Areeba',
];

const LAST_NAMES = [
  'Raza',
  'Khan',
  'Ali',
  'Noor',
  'Tariq',
  'Malik',
  'Farooq',
  'Siddiqui',
  'Cheema',
  'Bajwa',
  'Virk',
  'Qureshi',
  'Gill',
  'Jutt',
  'Bhatti',
];

const FAISALABAD_AREAS = [
  "People's Colony No. 1, Faisalabad, Punjab",
  'Madina Town, Block X, Faisalabad, Punjab',
  'Model Town, Street 4, Faisalabad, Punjab',
  'D-Ground Commercial Area, Faisalabad, Punjab',
  'Jinnah Colony, Near Civil Lines, Faisalabad, Punjab',
  'Samanabad, Block B, Faisalabad, Punjab',
  'Gulberg Colony, Faisalabad, Punjab',
  'Satiana Road, Officer Colony, Faisalabad, Punjab',
  'Susan Road, Madina Town, Faisalabad, Punjab',
  'Batala Colony, Faisalabad, Punjab',
];

function buildDemoStudents(): StudentRecord[] {
  const students: StudentRecord[] = [];
  const featured: Array<{ name: string; guardian: string; grade: string; section: string; feeStatus: StudentRecord['feeStatus'] }> = [
    { name: 'Ahmed Raza', guardian: 'Muhammad Raza', grade: 'Grade 10', section: 'A', feeStatus: 'Paid' },
    { name: 'Ayesha Khan', guardian: 'Tariq Mahmood Khan', grade: 'Grade 10', section: 'A', feeStatus: 'Paid' },
    { name: 'Hassan Ali', guardian: 'Shaukat Ali', grade: 'Grade 9', section: 'A', feeStatus: 'Pending' },
    { name: 'Fatima Noor', guardian: 'Noor-ul-Amin', grade: 'Grade 10', section: 'B', feeStatus: 'Paid' },
    { name: 'Bilal Tariq', guardian: 'Tariq Javed', grade: 'Grade 8', section: 'A', feeStatus: 'Overdue' },
    { name: 'Zainab Malik', guardian: 'Asif Malik', grade: 'Grade 9', section: 'B', feeStatus: 'Partial' },
  ];

  // 60 students distributed across Grade 1 to Grade 10 (6 per grade)
  for (let idx = 0; idx < 60; idx++) {
    const gradeNum = (idx % 10) + 1;
    const section = idx % 2 === 0 ? 'A' : 'B';
    const isBoy = idx % 2 === 0;
    const fName = isBoy
      ? FIRST_NAMES_BOYS[idx % FIRST_NAMES_BOYS.length]
      : FIRST_NAMES_GIRLS[idx % FIRST_NAMES_GIRLS.length];
    const lName = LAST_NAMES[(idx * 3 + 1) % LAST_NAMES.length];
    const gFirst = FIRST_NAMES_BOYS[(idx + 4) % FIRST_NAMES_BOYS.length];

    const preset = idx < featured.length ? featured[idx] : null;
    const fullName = preset ? preset.name : `${fName} ${lName}`;
    const guardian = preset ? preset.guardian : `${gFirst} ${lName}`;
    const grade = preset ? preset.grade : `Grade ${gradeNum}`;
    const sec = preset ? preset.section : section;

    const feeCycle: StudentRecord['feeStatus'][] = ['Paid', 'Paid', 'Paid', 'Pending', 'Partial', 'Overdue'];
    const feeStatus = preset ? preset.feeStatus : feeCycle[idx % feeCycle.length];
    const phoneSuffix = String(3001000000 + idx * 13791).slice(0, 10);

    students.push({
      id: `stu-${idx + 1}`,
      rollNo: `FSD-${1001 + idx}`,
      name: fullName,
      grade,
      section: sec,
      guardian,
      phone: `+92 ${phoneSuffix.slice(0, 3)} ${phoneSuffix.slice(3)}`,
      address: FAISALABAD_AREAS[idx % FAISALABAD_AREAS.length],
      attendancePct: 82 + ((idx * 7) % 17),
      feeStatus,
      status: idx === 19 || idx === 41 ? 'On Leave' : 'Active',
      documents: [
        { id: `doc-${idx}-1`, title: 'NADRA B-Form Copy', status: 'Verified', updatedAt: '12 Apr, 2024' },
        { id: `doc-${idx}-2`, title: 'Admission Form', status: 'Verified', updatedAt: '10 Apr, 2024' },
        {
          id: `doc-${idx}-3`,
          title: 'School Leaving Certificate',
          status: idx % 5 === 0 ? 'Pending' : 'Verified',
          updatedAt: '15 Apr, 2024',
        },
      ],
    });
  }

  return students;
}

function buildDemoTeachers(): TeacherRecord[] {
  const teacherSpecs = [
    { name: 'Prof. Imran Qureshi', designation: 'Senior Physics Lecturer', subject: 'Physics', department: 'Science', classes: 'Grades 9–10', salary: 68000 },
    { name: 'Sadia Cheema', designation: 'Head of Mathematics', subject: 'Mathematics', department: 'Mathematics', classes: 'Grades 8–10', salary: 62000 },
    { name: 'Muhammad Rizwan', designation: 'Senior English Teacher', subject: 'English', department: 'Languages', classes: 'Grades 6–10', salary: 55000 },
    { name: 'Amna Bajwa', designation: 'Urdu Subject Specialist', subject: 'Urdu', department: 'Languages', classes: 'Grades 5–10', salary: 52000 },
    { name: 'Kashif Mehmood', designation: 'IT & Computer Instructor', subject: 'Computer Science', department: 'Technology', classes: 'Grades 6–10', salary: 64000 },
    { name: 'Bushra Virk', designation: 'Chemistry Lecturer', subject: 'Chemistry', department: 'Science', classes: 'Grades 9–10', salary: 60000 },
    { name: 'Tariq Aziz Gill', designation: 'Humanities Teacher', subject: 'Pakistan Studies', department: 'Humanities', classes: 'Grades 7–10', salary: 50000 },
    { name: 'Nadia Farooq', designation: 'Biology Lecturer', subject: 'Biology', department: 'Science', classes: 'Grades 9–10', salary: 58000 },
    { name: 'Hafiz Salman', designation: 'Islamiat & Nazra Teacher', subject: 'Islamiat', department: 'Islamic Studies', classes: 'Grades 1–10', salary: 48000 },
    { name: 'Fariha Siddiqui', designation: 'Middle School Science Teacher', subject: 'General Science', department: 'Science', classes: 'Grades 4–7', salary: 46000 },
    { name: 'Naveed Akhtar', designation: 'Junior Math Teacher', subject: 'Mathematics', department: 'Mathematics', classes: 'Grades 1–5', salary: 45000 },
    { name: 'Zoya Bhatti', designation: 'Primary Class Coordinator', subject: 'Primary English & Arts', department: 'Primary', classes: 'Grades 1–3', salary: 44000 },
  ];

  return teacherSpecs.map((spec, idx) => {
    const num = String(3214000000 + idx * 17231).slice(0, 10);
    return {
      id: `tch-${idx + 1}`,
      employeeId: `EMP-${101 + idx}`,
      name: spec.name,
      designation: spec.designation,
      subject: spec.subject,
      department: spec.department,
      classesAssigned: spec.classes,
      email: `${spec.name.toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.+|\.+$/g, '')}@fsdschool.edu.pk`,
      phone: `+92 ${num.slice(0, 3)} ${num.slice(3)}`,
      status: idx === 6 ? 'On Leave' : 'Active',
      monthlySalary: spec.salary,
    };
  });
}

export function buildDemoClassesAndAttendance(students: StudentRecord[]): {
  classes: SchoolClassRecord[];
  attendanceSessions: AttendanceSessionRecord[];
  attendanceRecords: StudentAttendanceEntry[];
} {
  const teachers = [
    'Zoya Bhatti',
    'Naveed Akhtar',
    'Fariha Siddiqui',
    'Hafiz Salman',
    'Amna Bajwa',
    'Muhammad Rizwan',
    'Tariq Aziz Gill',
    'Kashif Mehmood',
    'Sadia Cheema',
    'Prof. Imran Qureshi',
  ];
  const classes: SchoolClassRecord[] = Array.from({ length: 10 }, (_, i) => ({
    id: `cls-g${i + 1}`,
    className: `Grade ${i + 1}`,
    classTeacher: teachers[i] || 'Class Teacher',
  }));

  const today = getKarachiDateString();
  const attendanceSessions: AttendanceSessionRecord[] = [];
  const attendanceRecords: StudentAttendanceEntry[] = [];

  for (let offset = 13; offset >= 0; offset--) {
    const dateStr = shiftIsoDate(today, -offset);
    if (getIsoWeekdayLabel(dateStr) === 'Sun') continue;

    classes.forEach((cls, cIdx) => {
      const classStudents = students.filter((s) => s.grade === cls.className);
      if (classStudents.length === 0) return;

      const sessionId = `sess-${cls.id}-${dateStr}`;
      let presentCount = 0;
      let absentCount = 0;
      let leaveCount = 0;

      classStudents.forEach((stu, sIdx) => {
        const seed = (offset * 7 + cIdx * 3 + sIdx * 5) % 19;
        const status: StudentAttendanceStatus =
          seed === 0 ? 'Absent' : seed === 1 ? 'Leave' : 'Present';
        if (status === 'Present') presentCount++;
        else if (status === 'Leave') leaveCount++;
        else absentCount++;

        attendanceRecords.push({
          id: `satt-${cls.id}-${stu.id}-${dateStr}`,
          sessionId,
          classId: cls.id,
          className: cls.className,
          attendanceDate: dateStr,
          studentId: stu.id,
          studentName: stu.name,
          rollNumber: stu.rollNo,
          status,
          updatedAt: `${dateStr} 08:30 PKT`,
        });
      });

      attendanceSessions.push({
        id: sessionId,
        classId: cls.id,
        className: cls.className,
        classTeacher: cls.classTeacher,
        attendanceDate: dateStr,
        markedBy: 'School Admin',
        createdAt: `${dateStr} 08:30 PKT`,
        totalStudents: classStudents.length,
        presentCount,
        absentCount,
        leaveCount,
      });
    });
  }

  return { classes, attendanceSessions, attendanceRecords };
}

export function deriveAttendanceHistory30d(
  sessions: AttendanceSessionRecord[],
  targetEndDate: string = getKarachiDateString()
): AttendanceDayPoint[] {
  if (sessions.length === 0) return [];

  const byDate = new Map<string, { present: number; absent: number; total: number }>();
  for (const sess of sessions) {
    const curr = byDate.get(sess.attendanceDate) ?? { present: 0, absent: 0, total: 0 };
    curr.present += sess.presentCount;
    curr.absent += sess.absentCount + sess.leaveCount;
    curr.total += sess.totalStudents;
    byDate.set(sess.attendanceDate, curr);
  }

  const points: AttendanceDayPoint[] = [];
  for (let offset = 29; offset >= 0; offset--) {
    const iso = shiftIsoDate(targetEndDate, -offset);
    const agg = byDate.get(iso);
    if (!agg && points.length === 0 && offset > 6) continue;
    const totalCount = agg?.total ?? 0;
    const presentCount = agg?.present ?? 0;
    const absentCount = agg?.absent ?? 0;
    const percentage = totalCount > 0 ? Math.round((presentCount / totalCount) * 100) : 0;
    points.push({
      day: getIsoWeekdayLabel(iso),
      dateLabel: formatShortDateLabel(iso),
      isoDate: iso,
      percentage,
      presentCount,
      absentCount,
      totalCount,
    });
  }

  return points.filter((p) => p.totalCount > 0).length > 0 ? points.slice(-30) : [];
}

export function deriveClassAttendanceEntries(
  classes: SchoolClassRecord[],
  sessions: AttendanceSessionRecord[],
  students: StudentRecord[],
  targetDate: string = getKarachiDateString()
): ClassAttendanceEntry[] {
  return classes.map((cls) => {
    const session = sessions.find(
      (s) => s.classId === cls.id && s.attendanceDate === targetDate
    );
    if (session) {
      return {
        id: cls.id,
        gradeSection: cls.className,
        classTeacher: session.classTeacher || cls.classTeacher,
        totalStudents: session.totalStudents,
        presentToday: session.presentCount,
        absentToday: session.absentCount + session.leaveCount,
        status: 'Marked' as const,
      };
    }
    const matchingStudents = students.filter(
      (st) => `${st.grade} - ${st.section}` === cls.className || st.grade === cls.className
    ).length;
    return {
      id: cls.id,
      gradeSection: cls.className,
      classTeacher: cls.classTeacher,
      totalStudents: matchingStudents,
      presentToday: 0,
      absentToday: 0,
      status: 'Pending' as const,
    };
  });
}

function buildDemoFees(students: StudentRecord[]): FeeTransaction[] {
  return students.slice(0, 24).map((stu, idx) => {
    const baseFee = stu.grade === 'Grade 10' || stu.grade === 'Grade 9' ? 12500 : 9500;
    const discount = idx % 6 === 0 ? 1500 : 0;
    const netPayable = baseFee - discount;

    let status: FeeTransaction['status'] = 'Collected';
    let paidAmount = netPayable;
    if (stu.feeStatus === 'Pending') {
      status = 'Pending';
      paidAmount = 0;
    } else if (stu.feeStatus === 'Overdue') {
      status = 'Overdue';
      paidAmount = 0;
    } else if (stu.feeStatus === 'Partial') {
      status = 'Partial';
      paidAmount = Math.round(netPayable / 2);
    }

    return {
      id: `fee-${idx + 1}`,
      receiptNo: `CH-${2501 + idx}`,
      studentId: stu.id,
      studentName: stu.name,
      gradeSection: `${stu.grade} - ${stu.section}`,
      term: 'Feb 2025 Monthly Fee',
      amount: baseFee,
      discount,
      paidAmount,
      dueDate: status === 'Overdue' ? '05 Feb, 2025' : '15 Feb, 2025',
      paidDate: paidAmount > 0 ? '08 Feb, 2025' : undefined,
      status,
    };
  });
}

function buildDemoMarks(students: StudentRecord[]): ExamMarkRecord[] {
  return students.slice(0, 15).map((stu, idx) => ({
    id: `mrk-${idx + 1}`,
    examId: 'exm-1',
    studentId: stu.id,
    studentName: stu.name,
    rollNo: stu.rollNo,
    grade: stu.grade,
    subjects: {
      english: 72 + ((idx * 5) % 24),
      urdu: 75 + ((idx * 3) % 21),
      mathematics: 68 + ((idx * 7) % 29),
      science: 74 + ((idx * 4) % 22),
      islamiat: 82 + ((idx * 2) % 16),
      computer: 76 + ((idx * 6) % 21),
    },
  }));
}

function buildLibraryBooks(): LibraryBook[] {
  const catalog: Array<[string, string, string]> = [
    ['Physics for Matriculation', 'Prof. M. Sharif', 'Science'],
    ['Oxford Progressive English 9', 'Rachel Redford', 'Languages'],
    ['Caravan Urdu Kitab 10', 'Dr. Tariq Mehmood', 'Languages'],
    ['Punjab Textbook Mathematics 10', 'Dr. Karamat H. Dar', 'Mathematics'],
    ['Chemistry Made Clear', 'A. R. Chughtai', 'Science'],
    ['Computer Science & C Basics', 'Tariq Mahmood', 'Technology'],
    ['Pakistan Studies Heritage', 'Ikram Rabbani', 'Humanities'],
    ['Islamiat Lazmi Complete', 'Maulana M. Idrees', 'Islamic Studies'],
    ['Biology Foundation Grade 9', 'Dr. Zahid Saleem', 'Science'],
    ['English Grammar & Composition', 'Wren & Martin', 'Languages'],
    ['General Science Explorer 7', 'S. M. Qureshi', 'Science'],
    ['Algebra & Geometry Workbook', 'Asadullah Khan', 'Mathematics'],
    ['Seerat-un-Nabi (PBUH)', 'Shibli Nomani', 'Islamic Studies'],
    ['Introduction to Python Coding', 'Kashif Mehmood', 'Technology'],
    ['History of Faisalabad & Lyallpur', 'Dr. Riaz Ahmad', 'Humanities'],
    ['Primary Mathematics Book 4', 'Nadia Farooq', 'Mathematics'],
    ['Urdu Adab aur Qawaid', 'Amna Bajwa', 'Languages'],
    ['Everyday Science Quiz Bank', 'Fariha Siddiqui', 'Science'],
    ['Atlas of Pakistan & World', 'Oxford Press', 'Geography'],
    ['Creative Writing for Juniors', 'Zoya Bhatti', 'Languages'],
  ];

  return catalog.map(([title, author, category], idx) => ({
    id: `lib-${idx + 1}`,
    isbn: `978-969-${1040 + idx * 17}`,
    title,
    author,
    category,
    copiesTotal: 10 + (idx % 6) * 2,
    copiesAvailable: 8 + (idx % 5) * 2,
    issuedTo: idx === 1 ? 'Ahmed Raza' : idx === 4 ? 'Ayesha Khan' : undefined,
  }));
}

export function createDemoSchoolState(overrides?: Partial<SchoolState['settings']>): SchoolState {
  const students = buildDemoStudents();
  const teachers = buildDemoTeachers();
  const today = getKarachiDateString();
  const { monthLabel } = getKarachiMonthYear();

  const teacherAttendance: TeacherAttendanceRecord[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const dateStr = shiftIsoDate(today, -offset);
    if (getIsoWeekdayLabel(dateStr) === 'Sun') continue;
    teachers.forEach((t, idx) => {
      const seed = (offset * 3 + idx) % 13;
      const status: TeacherAttendanceStatus =
        idx === 6 && offset === 0
          ? 'Absent'
          : seed === 0
          ? 'Absent'
          : seed === 4
          ? 'Late'
          : seed === 9
          ? 'Half Day'
          : 'Present';
      teacherAttendance.push({
        id: `tatt-${t.id}-${dateStr}`,
        teacherId: t.id,
        date: dateStr,
        status,
        checkIn: status === 'Absent' ? '' : status === 'Late' ? '08:25' : '07:50',
        checkOut: status === 'Absent' ? '' : status === 'Half Day' ? '11:45' : '14:00',
        remarks: status === 'Late' ? 'Traffic delay' : status === 'Half Day' ? 'Medical leave after noon' : '',
        updatedAt: `${dateStr} 08:30 PKT`,
      });
    });
  }

  const teacherSalaries: TeacherSalaryRecord[] = teachers.map((t, idx) => ({
    id: `sal-${idx + 1}`,
    teacherId: t.id,
    teacherName: t.name,
    month: monthLabel,
    basicSalary: t.monthlySalary,
    allowance: 0,
    deduction: 0,
    netSalary: t.monthlySalary,
    status: idx < 9 ? 'Paid' : 'Pending',
    paidDate: idx < 9 ? today : undefined,
  }));

  const { classes, attendanceSessions, attendanceRecords } = buildDemoClassesAndAttendance(students);

  return {
    students,
    teachers,
    teacherAttendance,
    teacherSalaries,
    classes,
    attendanceSessions,
    attendanceRecords,
    attendanceHistory30d: deriveAttendanceHistory30d(attendanceSessions, today),
    classAttendance: deriveClassAttendanceEntries(classes, attendanceSessions, students, today),
    feeTransactions: buildDemoFees(students),
    exams: [
      {
        id: 'exm-1',
        title: 'Monthly Assessment - Term 2',
        date: '24 Feb, 2025',
        grades: 'Grades 1–10',
        totalSubjects: 6,
        venue: 'Main Academic Block',
        status: 'Scheduled',
      },
      {
        id: 'exm-2',
        title: 'Mid-Term Examination',
        date: '18 Mar, 2025',
        grades: 'Grades 1–10',
        totalSubjects: 6,
        venue: 'Jinnah Examination Hall',
        status: 'Scheduled',
      },
      {
        id: 'exm-3',
        title: 'Annual Final Examination',
        date: '12 May, 2025',
        grades: 'Grades 1–10',
        totalSubjects: 6,
        venue: 'Main Campus Halls A & B',
        status: 'Draft',
      },
    ],
    examMarks: buildDemoMarks(students),
    announcements: [
      {
        id: 'ann-1',
        title: 'Parent-Teacher Meeting on Saturday',
        date: '15 Feb, 2025',
        audience: 'Parents & Teachers',
        details:
          'Progress reports for Monthly Assessment will be reviewed from 9:00 AM to 1:00 PM at the Faisalabad Campus.',
        unread: true,
      },
      {
        id: 'ann-2',
        title: 'Annual Sports Gala Trials',
        date: '12 Feb, 2025',
        audience: 'All Students',
        details:
          'Cricket, badminton, and athletics house trials will begin next Wednesday at 8:30 AM on the main ground.',
        unread: true,
      },
      {
        id: 'ann-3',
        title: 'Winter Uniform & Morning Assembly Timing',
        date: '05 Feb, 2025',
        audience: 'Entire School',
        details:
          'Morning assembly starts at 8:00 AM sharp. Students are requested to maintain full school uniform.',
        unread: false,
      },
    ],
    smsLogs: [
      {
        id: 'sms-1',
        channel: 'WhatsApp',
        templateType: 'Fee Reminder',
        recipient: 'Tariq Javed (Parent of Bilal Tariq)',
        phone: '+92 300 1055164',
        message:
          'Assalam-o-Alaikum, fee challan CH-2505 of Rs 9,500 for Bilal Tariq (Grade 8 - A) is overdue. Please submit at the school office.',
        sentAt: '10:15 AM',
        status: 'Sent',
      },
    ],
    activityLog: [
      {
        id: 'act-1',
        title: 'Fee Receipt Issued',
        detail: 'Ahmed Raza (Grade 10 - A) paid Rs 11,000 for Feb 2025',
        timestamp: '20 mins ago',
        category: 'fee',
      },
      {
        id: 'act-2',
        title: 'Daily Attendance Marked',
        detail: 'Grade 10 - A/B attendance updated (100% present)',
        timestamp: '1 hour ago',
        category: 'attendance',
      },
      {
        id: 'act-3',
        title: 'Assessment Marks Updated',
        detail: 'Prof. Imran Qureshi entered Physics scores for Grade 10',
        timestamp: '3 hours ago',
        category: 'exam',
      },
      {
        id: 'act-4',
        title: 'New Notice Published',
        detail: 'Parent-Teacher Meeting scheduled for Saturday',
        timestamp: 'Yesterday',
        category: 'notice',
      },
    ],
    timetable: [
      {
        id: 'tt-1',
        day: 'Mon',
        time: '08:15 – 09:00',
        subject: 'Mathematics',
        teacher: 'Sadia Cheema',
        gradeSection: 'Grade 10 - A',
        room: 'Room 201',
      },
      {
        id: 'tt-2',
        day: 'Mon',
        time: '09:00 – 09:45',
        subject: 'Physics',
        teacher: 'Prof. Imran Qureshi',
        gradeSection: 'Grade 10 - A',
        room: 'Physics Lab',
      },
      {
        id: 'tt-3',
        day: 'Tue',
        time: '08:15 – 09:00',
        subject: 'English',
        teacher: 'Muhammad Rizwan',
        gradeSection: 'Grade 9 - A',
        room: 'Room 105',
      },
      {
        id: 'tt-4',
        day: 'Wed',
        time: '10:00 – 10:45',
        subject: 'Computer Science',
        teacher: 'Kashif Mehmood',
        gradeSection: 'Grade 10 - B',
        room: 'IT Lab 1',
      },
      {
        id: 'tt-5',
        day: 'Thu',
        time: '11:00 – 11:45',
        subject: 'Chemistry',
        teacher: 'Bushra Virk',
        gradeSection: 'Grade 9 - B',
        room: 'Chem Lab',
      },
      {
        id: 'tt-6',
        day: 'Fri',
        time: '08:15 – 09:00',
        subject: 'Urdu',
        teacher: 'Amna Bajwa',
        gradeSection: 'Grade 8 - A',
        room: 'Room 102',
      },
      {
        id: 'tt-7',
        day: 'Sat',
        time: '09:00 – 10:00',
        subject: 'Islamiat & Quiz',
        teacher: 'Hafiz Salman',
        gradeSection: 'Grades 6–8',
        room: 'Assembly Hall',
      },
    ],
    libraryBooks: buildLibraryBooks(),
    settings: {
      schoolName: overrides?.schoolName || 'Fsd Public School',
      schoolLogoUrl: overrides?.schoolLogoUrl || '',
      isRegistered: overrides?.isRegistered ?? false,
      academicYear: '2024–2025',
      principalName: 'Prof. Tariq Mahmood',
      contactEmail: overrides?.contactEmail || 'admin@fsdschool.edu.pk',
      contactPhone: overrides?.contactPhone || '+92 300 8664210',
      address: overrides?.address || "People's Colony No. 1, Faisalabad, Punjab",
      attendanceThreshold: 85,
      currencySymbol: 'Rs',
    },
  };
}

export function createEmptySchoolState(overrides?: Partial<SchoolState['settings']>): SchoolState {
  return {
    students: [],
    teachers: [],
    teacherAttendance: [],
    teacherSalaries: [],
    classes: [],
    attendanceSessions: [],
    attendanceRecords: [],
    attendanceHistory30d: [],
    classAttendance: [],
    feeTransactions: [],
    exams: [],
    examMarks: [],
    announcements: [],
    smsLogs: [],
    activityLog: [],
    timetable: [],
    libraryBooks: [],
    settings: {
      schoolName: overrides?.schoolName || 'Fsd Public School',
      schoolLogoUrl: overrides?.schoolLogoUrl || '',
      isRegistered: overrides?.isRegistered ?? false,
      academicYear: '2025–2026',
      principalName: 'Prof. Tariq Mahmood',
      contactEmail: overrides?.contactEmail || 'admin@fsdschool.edu.pk',
      contactPhone: overrides?.contactPhone || '+92 300 8664210',
      address: overrides?.address || "People's Colony No. 1, Faisalabad, Punjab",
      attendanceThreshold: 85,
      currencySymbol: 'Rs',
    },
  };
}

export const INITIAL_SCHOOL_STATE: SchoolState = createDemoSchoolState();

export function formatPKR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rs ${new Intl.NumberFormat('en-US').format(safe)}`;
}

export function formatCount(count: number): string {
  return new Intl.NumberFormat('en-US').format(count);
}

export function validatePakistaniPhone(raw: string): { valid: boolean; formatted: string; message?: string } {
  const digits = raw.replace(/\D/g, '');
  let local10 = digits;
  if (digits.startsWith('92')) {
    local10 = digits.slice(2);
  } else if (digits.startsWith('0')) {
    local10 = digits.slice(1);
  }
  if (local10.length !== 10) {
    return {
      valid: false,
      formatted: raw,
      message: 'Enter a valid Pakistani phone number with 10 digits after +92 (e.g. 3001234567).',
    };
  }
  return {
    valid: true,
    formatted: `+92 ${local10.slice(0, 3)} ${local10.slice(3)}`,
  };
}

export function validateSchoolPhone(raw: string): { valid: boolean; formatted: string; message?: string } {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return {
      valid: false,
      formatted: raw,
      message: 'Please enter a valid phone number (e.g. 0300 1234567 or +92 300 1234567).',
    };
  }

  let local10 = digits;
  if (digits.startsWith('92') && digits.length === 12) {
    local10 = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 11) {
    local10 = digits.slice(1);
  }

  if (local10.length === 10 && local10.startsWith('3')) {
    return {
      valid: true,
      formatted: `+92 ${local10.slice(0, 3)} ${local10.slice(3)}`,
    };
  }

  return {
    valid: true,
    formatted: trimmed,
  };
}

export function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function isCoordinateString(value: string): boolean {
  return /^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(value.trim());
}
