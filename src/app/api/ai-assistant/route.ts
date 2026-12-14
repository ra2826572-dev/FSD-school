import {
  type Content,
  type FunctionDeclaration,
  GoogleGenAI,
  ThinkingLevel,
  Type,
} from '@google/genai';
import { NextResponse } from 'next/server';
import {
  type AIReportPayload,
  type AIReportType,
  type AuthorizedSchoolScope,
  buildStructuredReport,
  queryAttendanceIntelligence,
  queryExamIntelligence,
  queryFeesFinanceIntelligence,
  querySchoolAdvisorInsights,
  queryStudentIntelligence,
  queryTeacherIntelligence,
  queryTimetableAndSchoolInfo,
  resolveAuthorizedSchoolScope,
} from '../../../lib/aiSchoolEngine';
import {
  AI_SESSION_COOKIE_NAME,
  readCookieValue,
  verifyPortalSessionToken,
} from '../../../lib/aiSession';
import {
  formatDisplayDatePK,
  getIsoWeekdayLabel,
  getKarachiDateString,
  getKarachiMonthYear,
  getKarachiTimeString,
} from '../../../utils/dateKarachi';

interface ChatMessageInput {
  role: 'user' | 'assistant';
  text: string;
}

function resolveServerGeminiApiKey(): string {
  return (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.API_KEY ||
    ''
  ).trim();
}

function buildVerifiedDatabaseFallbackReply(
  scope: AuthorizedSchoolScope,
  userPrompt: string
): { reply: string; report?: AIReportPayload } {
  const raw = userPrompt.trim();
  const q = raw.toLowerCase();
  const schoolName = scope.state.settings.schoolName || 'School';
  const assistantName =
    scope.state.settings.aiConfig?.assistantName?.trim() || `${schoolName} AI`;
  const isRomanUrdu =
    /\b(aj|aaj|kia|kya|ha|hai|hain|ko|ka|ki|ke|kitne|kitni|kaun|batao|dikhao|salam|assalam|haal|tareekh|waqt|bach|ustad|tankhwa|hazri|haazri|chutti|bakaya|paisa|madad)\b/.test(
      q
    );

  // 1. Report / PDF requests
  if (/\b(report|pdf)\b/.test(q)) {
    const type: AIReportType = /\b(fee|fees|challan|collect)\b/.test(q)
      ? 'fee_collection'
      : /\b(exam|result|mark)\b/.test(q)
      ? 'exam_performance'
      : /\b(teacher|staff|faculty).*(attend|hazri|haazri)\b/.test(q)
      ? 'teacher_attendance'
      : /\b(attend|hazri|haazri)\b/.test(q)
      ? 'student_attendance'
      : /\bmonth/.test(q)
      ? 'monthly_school'
      : /\bweek/.test(q)
      ? 'weekly_school'
      : 'daily_school';
    const repRes = buildStructuredReport(scope, { reportType: type });
    if (repRes.authorized === false) {
      return { reply: repRes.message };
    }
    return {
      reply: `Generated **${repRes.report.title}** from verified ${schoolName} records. Click **Download PDF** below to print or save.`,
      report: repRes.report,
    };
  }

  // 2. Date / Time / Day questions
  if (
    /\b(date|tareekh|tarikh|today|aj|aaj|time|waqt|clock|day|din|weekday|month|mahina)\b/.test(q) &&
    !/\b(attend|fee|exam|report|timetable|schedule|student|teacher)\b/.test(q)
  ) {
    const todayIso = getKarachiDateString();
    const timePK = getKarachiTimeString();
    const weekday = getIsoWeekdayLabel(todayIso);
    const { monthLabel } = getKarachiMonthYear();
    const displayDate = formatDisplayDatePK(todayIso);
    const weekdayFull: Record<string, string> = {
      Mon: 'Monday',
      Tue: 'Tuesday',
      Wed: 'Wednesday',
      Thu: 'Thursday',
      Fri: 'Friday',
      Sat: 'Saturday',
      Sun: 'Sunday',
    };
    const dayName = weekdayFull[weekday] || weekday;
    if (isRomanUrdu) {
      return {
        reply: [
          `Aaj ki date **${displayDate}** (${todayIso}) aur din **${dayName}** hai.`,
          `Pakistan Standard Time (Asia/Karachi): **${timePK}** (${monthLabel}).`,
          `School: **${schoolName}** (${scope.state.settings.academicYear}).`,
        ].join('\n'),
      };
    }
    return {
      reply: [
        `Today's date is **${displayDate}** (${todayIso}), **${dayName}**.`,
        `Current Pakistan time (Asia/Karachi): **${timePK}** (${monthLabel}).`,
        `School: **${schoolName}** (${scope.state.settings.academicYear}).`,
      ].join('\n'),
    };
  }

  // 3. Greetings / Identity / Help
  if (
    /^(salam|assalam|assalamu|aoa|hi|hello|hey|salam alaikum|how are you|kya haal|kaise ho|help|madad|who are you|tum kaun ho|ap kaun)\b/.test(
      q
    ) ||
    /\b(who are you|your name|tumhara naam|kya kar sakte|what can you do)\b/.test(q)
  ) {
    if (isRomanUrdu) {
      return {
        reply: [
          `Waalaikum Assalam! Main **${assistantName}** hoon — **${schoolName}** ka private school assistant.`,
          '',
          'Aap mujh se school ke mutabiq kuch bhi pooch sakte hain:',
          '* Students ki list, roll numbers, ya class-wise tadad',
          '* Aaj ya is mahine ki Attendance aur absent students',
          '* Fees collection, pending/overdue dues',
          '* Teachers, salaries, exams/results, timetable, aur PDF reports',
        ].join('\n'),
      };
    }
    return {
      reply: [
        `Hello! I am **${assistantName}**, the dedicated assistant for **${schoolName}**.`,
        '',
        'You can ask me about:',
        '* Student roster, class-wise counts, or student search',
        '* Daily & monthly attendance and absent students',
        '* Fee collection, pending & overdue challans',
        '* Faculty details, exams/results, timetable, school info, and PDF reports',
      ].join('\n'),
    };
  }

  const lines: string[] = [`**${schoolName} — Verified Records**`, ''];

  // 4. Fees / Dues / Collection
  if (/\b(fee|fees|challan|pending|overdue|dues|bakaya|income|collection|paisa)\b/.test(q)) {
    const fees = queryFeesFinanceIntelligence(scope, {});
    if (!fees.authorized) {
      return { reply: fees.message || 'Fee records are restricted for your role.' };
    }
    if (fees.totalsPKR) {
      lines.push(
        `* **Total Billed:** Rs ${fees.totalsPKR.totalBilled.toLocaleString()}`,
        `* **Total Collected:** Rs ${fees.totalsPKR.totalCollected.toLocaleString()} (${fees.totalsPKR.collectionRatePct}%)`,
        `* **Pending Fees:** Rs ${fees.totalsPKR.totalPending.toLocaleString()}`,
        `* **Overdue Fees:** Rs ${fees.totalsPKR.totalOverdue.toLocaleString()}`,
        `* **Today's Collection (${fees.dailyCollectionPKR?.date || ''}):** Rs ${(fees.dailyCollectionPKR?.collected || 0).toLocaleString()}`
      );
      if (fees.studentWisePending && fees.studentWisePending.length > 0) {
        lines.push('', '**Top Pending Fee Accounts:**');
        for (const item of fees.studentWisePending.slice(0, 8)) {
          lines.push(
            `- ${item.studentName} (${item.gradeSection}): Rs ${item.pendingBalancePKR.toLocaleString()} [${item.statuses}]`
          );
        }
      }
    }
    return { reply: lines.join('\n') };
  }

  // 5. Attendance
  if (/\b(attend|present|absent|haazri|hazri|leave|chutti)\b/.test(q)) {
    const att = queryAttendanceIntelligence(scope, {});
    const day = att.studentAttendanceOnDate;
    lines.push(
      `* **Date (${att.date}):** ${day.presentCount} Present, ${day.absentCount} Absent, ${day.leaveCount} Leave (${day.attendanceRatePct}% rate)`,
      `* **Monthly Attendance (${att.monthlyStudentAttendance.month}):** ${att.monthlyStudentAttendance.monthlyAttendancePct}% across ${att.monthlyStudentAttendance.sessionsCount} sessions`
    );
    if (day.absentStudents.length > 0) {
      lines.push('', '**Absent Today:**');
      for (const s of day.absentStudents.slice(0, 10)) {
        lines.push(`- ${s.name} (${s.rollNo}, ${s.className})`);
      }
    }
    if (att.frequentlyAbsentStudents.length > 0) {
      lines.push('', '**Low Attendance Alerts:**');
      for (const s of att.frequentlyAbsentStudents.slice(0, 5)) {
        lines.push(`- ${s.name} (${s.grade}-${s.section}): ${s.attendancePct}%`);
      }
    }
    return { reply: lines.join('\n') };
  }

  // 6. Teachers / Staff / Payroll
  if (/\b(teacher|teachers|ustad|faculty|staff|salary|salaries|payroll|tankhwa)\b/.test(q)) {
    const tch = queryTeacherIntelligence(scope, {});
    if (!tch.authorized) {
      return { reply: tch.message || 'Teacher records are restricted for your role.' };
    }
    lines.push(
      `* **Total Teachers:** ${tch.totalTeachers} (${tch.activeTeachers} Active, ${tch.onLeaveTeachers} On Leave)`,
      `* **Today's Faculty Attendance:** ${tch.todayTeacherAttendance?.present ?? 0} Present, ${tch.todayTeacherAttendance?.absent ?? 0} Absent, ${tch.todayTeacherAttendance?.late ?? 0} Late`
    );
    if (tch.salarySummary && 'totalMonthlyBaseSalaryPKR' in tch.salarySummary) {
      lines.push(
        `* **Monthly Base Payroll:** Rs ${(tch.salarySummary.totalMonthlyBaseSalaryPKR || 0).toLocaleString()}`,
        `* **Paid Payroll:** Rs ${(tch.salarySummary.paidPayrollPKR || 0).toLocaleString()} | **Pending:** Rs ${(tch.salarySummary.pendingPayrollPKR || 0).toLocaleString()}`
      );
    }
    if (tch.teachers.length > 0) {
      lines.push('', '**Teachers List:**');
      for (const t of tch.teachers.slice(0, 10)) {
        lines.push(`- ${t.name} (${t.subject}, ${t.status})`);
      }
    }
    return { reply: lines.join('\n') };
  }

  // 7. Exams / Marks / Results
  if (/\b(exam|exams|paper|marks|result|results|topper|top|fail|pass)\b/.test(q)) {
    const ex = queryExamIntelligence(scope, {});
    lines.push(
      `* **Scheduled Exams:** ${ex.scheduledExams.length}`,
      `* **Evaluated Entries:** ${ex.summary.totalResultEntries} | **Pass Rate:** ${ex.summary.passPercentage}% | **Avg:** ${ex.summary.overallAveragePct}%`
    );
    if (ex.topStudents.length > 0) {
      lines.push('', '**Top Students:**');
      for (const s of ex.topStudents.slice(0, 5)) {
        lines.push(`- #${s.rank} ${s.studentName} (${s.grade}): ${s.percentage}% (${s.gradeLetter})`);
      }
    }
    return { reply: lines.join('\n') };
  }

  // 8. Students (count, list, search by name/roll/class)
  if (/\b(student|students|bachay|bache|roll|admission|name|naam|list|class|classes|grade|section)\b/.test(q)) {
    const stu = queryStudentIntelligence(scope, { includeList: true });
    lines.push(
      `* **Total Students:** ${stu.totalStudentsInSchool} (${stu.statusBreakdown.active} Active, ${stu.statusBreakdown.onLeave} On Leave, ${stu.statusBreakdown.graduated} Graduated)`
    );
    if (stu.classWiseCounts.length > 0) {
      lines.push(
        `* **Classes:** ${stu.classWiseCounts.map((c) => `${c.grade} (${c.total})`).join(', ')}`
      );
    }
    if (stu.students.length > 0) {
      lines.push('', '**Registered Students:**');
      for (const s of stu.students.slice(0, 15)) {
        lines.push(
          `- **${s.name}** (Roll: ${s.rollNo}, ${s.grade}-${s.section}, Attendance: ${s.attendancePct}%, Fee: ${s.feeStatus})`
        );
      }
    } else {
      lines.push('', 'No student records have been added yet.');
    }
    return { reply: lines.join('\n') };
  }

  // 9. Timetable / Principal / School Info / Announcements
  if (
    /\b(timetable|schedule|period|notice|notices|announce|announcement|principal|address|phone|contact|email|school|info)\b/.test(
      q
    )
  ) {
    const tt = queryTimetableAndSchoolInfo(scope, {});
    lines.push(
      `* **School:** ${tt.schoolInformation.schoolName}`,
      `* **Principal:** ${tt.schoolInformation.principalName || 'Not set'} | **Academic Year:** ${tt.schoolInformation.academicYear}`,
      `* **Contact:** ${tt.schoolInformation.contactPhone || '-'} | ${tt.schoolInformation.contactEmail || '-'}`,
      `* **Address:** ${tt.schoolInformation.address || '-'}`,
      `* **Today (${tt.todayWeekday}):** ${tt.timetableSlots.length} scheduled periods | **Upcoming Exams:** ${tt.upcomingExams.length}`
    );
    if (tt.timetableSlots.length > 0) {
      lines.push('', '**Today Timetable:**');
      for (const slot of tt.timetableSlots.slice(0, 8)) {
        lines.push(`- ${slot.time} | ${slot.gradeSection} | ${slot.subject} (${slot.teacher})`);
      }
    }
    if (tt.recentAnnouncements.length > 0) {
      lines.push('', '**Recent Notices:**');
      for (const a of tt.recentAnnouncements.slice(0, 5)) {
        lines.push(`- ${a.title} (${a.date})`);
      }
    }
    return { reply: lines.join('\n') };
  }

  // 10. Advisor / Recommendations
  if (/\b(advise|advisor|insight|insights|suggest|suggestion|improve|problem|issue)\b/.test(q)) {
    const adv = querySchoolAdvisorInsights(scope, 'all');
    for (const ins of adv.insights) {
      lines.push(`* **[${ins.area}]** ${ins.observation} — ${ins.recommendation}`);
    }
    return { reply: lines.join('\n') };
  }

  // 11. Check if the user typed a student or teacher name directly
  const matchingStudent = scope.state.students.find(
    (s) =>
      s.name.toLowerCase().includes(q) ||
      s.rollNo.toLowerCase() === q
  );
  if (matchingStudent) {
    return {
      reply: [
        `**Student Record — ${matchingStudent.name}**`,
        `* **Roll No:** ${matchingStudent.rollNo}`,
        `* **Class:** ${matchingStudent.grade} - ${matchingStudent.section}`,
        `* **Guardian:** ${matchingStudent.guardian} (${matchingStudent.phone})`,
        `* **Status:** ${matchingStudent.status} | **Attendance:** ${matchingStudent.attendancePct}% | **Fee:** ${matchingStudent.feeStatus}`,
      ].join('\n'),
    };
  }

  // 12. Unmatched / general open-ended question when GEMINI_API_KEY is not configured
  if (isRomanUrdu) {
    return {
      reply: [
        `Aap ne poocha: "${raw}"`,
        `Is waqt live server par \`GEMINI_API_KEY\` configured nahi hai, is liye sirf **${schoolName}** ke school records aur date/time wale sawalon ke jawab directly chal rahe hain.`,
        '',
        'Aap yeh sawal pooch sakte hain: **aj date kia ha**, **students list**, **aaj ki attendance**, **pending fees**, **teachers**, **exam results**, **timetable**, ya **PDF report**.',
      ].join('\n'),
    };
  }

  return {
    reply: [
      `You asked: "${raw}"`,
      `Full open-ended AI chat requires \`GEMINI_API_KEY\` in **Settings > Secrets** on this live server. Meanwhile, I can answer verified **${schoolName}** queries directly:`,
      '',
      '* Today\'s date & Pakistan time',
      '* Students, Attendance, Fees, Teachers, Exams, Timetable, School Info, and PDF Reports',
    ].join('\n'),
  };
}

const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'get_student_intelligence',
    description:
      'Query authorized school student records: total count, class-wise and section-wise breakdown, active/inactive status, enrollment documents, and individual student details.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        classFilter: {
          type: Type.STRING,
          description: 'Optional class/grade filter (e.g. "Grade 10", "Grade 5").',
        },
        sectionFilter: {
          type: Type.STRING,
          description: 'Optional section filter (e.g. "A", "B").',
        },
        statusFilter: {
          type: Type.STRING,
          description: 'Optional status filter: "Active", "On Leave", "Graduated", or "All".',
        },
        searchQuery: {
          type: Type.STRING,
          description: 'Optional student name, roll number, or guardian search query.',
        },
        includeList: {
          type: Type.BOOLEAN,
          description: 'Whether to return individual student rows (default true).',
        },
      },
    },
  },
  {
    name: 'get_teacher_intelligence',
    description:
      'Query authorized faculty/teacher records: total teachers, active/on-leave counts, teacher details, teacher attendance (today or by month), and teacher salary/payroll records (when authorized).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        searchQuery: {
          type: Type.STRING,
          description: 'Optional teacher name, employee ID, subject, or department filter.',
        },
        statusFilter: {
          type: Type.STRING,
          description: 'Optional status filter: "Active", "On Leave", or "All".',
        },
        month: {
          type: Type.STRING,
          description: 'Optional month filter in YYYY-MM format or month name (e.g. "2026-12" or "December").',
        },
        includeSalaries: {
          type: Type.BOOLEAN,
          description: 'Whether to include payroll/salary breakdown when authorized.',
        },
      },
    },
  },
  {
    name: 'get_attendance_intelligence',
    description:
      'Query student and teacher attendance analytics: today or specific date attendance, present/absent student lists, class-wise attendance, monthly attendance %, and frequently absent students.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: {
          type: Type.STRING,
          description: 'Optional target date ("today", "yesterday", or YYYY-MM-DD). Defaults to today in Asia/Karachi.',
        },
        month: {
          type: Type.STRING,
          description: 'Optional month ("current" or YYYY-MM) for monthly attendance percentage.',
        },
        classFilter: {
          type: Type.STRING,
          description: 'Optional class/grade filter.',
        },
        absentThresholdPct: {
          type: Type.NUMBER,
          description: 'Threshold percentage to flag frequently absent students (defaults to school setting, e.g. 85).',
        },
      },
    },
  },
  {
    name: 'get_fees_finance_intelligence',
    description:
      'Query fee collection and school finance: total collected, pending, overdue fees, student-wise pending fees, daily/monthly collection, and income vs faculty payroll summary (admin/student-scoped).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: {
          type: Type.STRING,
          description: 'Optional target date (YYYY-MM-DD) for daily collection.',
        },
        month: {
          type: Type.STRING,
          description: 'Optional month (YYYY-MM or month name) for monthly collection.',
        },
        statusFilter: {
          type: Type.STRING,
          description: 'Optional status: "All", "Collected", "Partial", "Pending", "Overdue".',
        },
        studentQuery: {
          type: Type.STRING,
          description: 'Optional student name, roll no, or receipt no filter.',
        },
      },
    },
  },
  {
    name: 'get_exam_intelligence',
    description:
      'Query examination schedules and results: student exam results, class-wise results, top 10 students, lowest-performing students, pass/fail percentages, and subject-wise performance.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        examQuery: {
          type: Type.STRING,
          description: 'Optional exam title keyword (e.g. "Mid-Term", "Final").',
        },
        gradeFilter: {
          type: Type.STRING,
          description: 'Optional class/grade filter.',
        },
        studentQuery: {
          type: Type.STRING,
          description: 'Optional student name or roll number.',
        },
        topN: {
          type: Type.NUMBER,
          description: 'Number of top students to return (default 10).',
        },
      },
    },
  },
  {
    name: 'get_timetable_and_school_info',
    description:
      'Query today timetable, class schedules, teacher schedules, school profile info, available classes/sections, upcoming exams, and school announcements/events.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        day: {
          type: Type.STRING,
          description: 'Optional day: "Today", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", or "All".',
        },
        gradeFilter: {
          type: Type.STRING,
          description: 'Optional class/grade filter.',
        },
        teacherFilter: {
          type: Type.STRING,
          description: 'Optional teacher name filter.',
        },
      },
    },
  },
  {
    name: 'get_school_advisor_insights',
    description:
      'Analyze real authorized school records to produce data-backed advisor suggestions for attendance improvement, fee recovery, student academic performance, and issues needing attention.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        focus: {
          type: Type.STRING,
          description: 'Optional focus area: "all", "attendance", "fees", "academics", or "staff".',
        },
      },
    },
  },
  {
    name: 'generate_school_report',
    description:
      'Generate a structured downloadable PDF report payload for daily school, weekly school, monthly school, student attendance, teacher attendance, fee collection, or exam performance.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reportType: {
          type: Type.STRING,
          description:
            'Report type: "daily_school", "weekly_school", "monthly_school", "student_attendance", "teacher_attendance", "fee_collection", or "exam_performance".',
        },
        date: {
          type: Type.STRING,
          description: 'Optional reference date (YYYY-MM-DD).',
        },
        month: {
          type: Type.STRING,
          description: 'Optional reference month (YYYY-MM or month name).',
        },
        classFilter: {
          type: Type.STRING,
          description: 'Optional class/grade filter.',
        },
      },
      required: ['reportType'],
    },
  },
];

function executeToolCall(
  scope: AuthorizedSchoolScope,
  name: string,
  args: Record<string, unknown>,
  onReportGenerated: (report: AIReportPayload) => void
): Record<string, unknown> {
  switch (name) {
    case 'get_student_intelligence':
      return queryStudentIntelligence(scope, {
        classFilter: typeof args.classFilter === 'string' ? args.classFilter : undefined,
        sectionFilter: typeof args.sectionFilter === 'string' ? args.sectionFilter : undefined,
        statusFilter: typeof args.statusFilter === 'string' ? args.statusFilter : undefined,
        searchQuery: typeof args.searchQuery === 'string' ? args.searchQuery : undefined,
        includeList: typeof args.includeList === 'boolean' ? args.includeList : true,
      });
    case 'get_teacher_intelligence':
      return queryTeacherIntelligence(scope, {
        searchQuery: typeof args.searchQuery === 'string' ? args.searchQuery : undefined,
        statusFilter: typeof args.statusFilter === 'string' ? args.statusFilter : undefined,
        month: typeof args.month === 'string' ? args.month : undefined,
        includeSalaries: typeof args.includeSalaries === 'boolean' ? args.includeSalaries : true,
      });
    case 'get_attendance_intelligence':
      return queryAttendanceIntelligence(scope, {
        date: typeof args.date === 'string' ? args.date : undefined,
        month: typeof args.month === 'string' ? args.month : undefined,
        classFilter: typeof args.classFilter === 'string' ? args.classFilter : undefined,
        absentThresholdPct:
          typeof args.absentThresholdPct === 'number' ? args.absentThresholdPct : undefined,
      });
    case 'get_fees_finance_intelligence':
      return queryFeesFinanceIntelligence(scope, {
        date: typeof args.date === 'string' ? args.date : undefined,
        month: typeof args.month === 'string' ? args.month : undefined,
        statusFilter: typeof args.statusFilter === 'string' ? args.statusFilter : undefined,
        studentQuery: typeof args.studentQuery === 'string' ? args.studentQuery : undefined,
      });
    case 'get_exam_intelligence':
      return queryExamIntelligence(scope, {
        examQuery: typeof args.examQuery === 'string' ? args.examQuery : undefined,
        gradeFilter: typeof args.gradeFilter === 'string' ? args.gradeFilter : undefined,
        studentQuery: typeof args.studentQuery === 'string' ? args.studentQuery : undefined,
        topN: typeof args.topN === 'number' ? args.topN : 10,
      });
    case 'get_timetable_and_school_info':
      return queryTimetableAndSchoolInfo(scope, {
        day: typeof args.day === 'string' ? args.day : undefined,
        gradeFilter: typeof args.gradeFilter === 'string' ? args.gradeFilter : undefined,
        teacherFilter: typeof args.teacherFilter === 'string' ? args.teacherFilter : undefined,
      });
    case 'get_school_advisor_insights':
      return querySchoolAdvisorInsights(
        scope,
        typeof args.focus === 'string' ? args.focus : 'all'
      );
    case 'generate_school_report': {
      const validTypes: AIReportType[] = [
        'daily_school',
        'weekly_school',
        'monthly_school',
        'student_attendance',
        'teacher_attendance',
        'fee_collection',
        'exam_performance',
      ];
      const rawType = typeof args.reportType === 'string' ? args.reportType : 'daily_school';
      const reportType: AIReportType = validTypes.includes(rawType as AIReportType)
        ? (rawType as AIReportType)
        : 'daily_school';
      const res = buildStructuredReport(scope, {
        reportType,
        date: typeof args.date === 'string' ? args.date : undefined,
        month: typeof args.month === 'string' ? args.month : undefined,
        classFilter: typeof args.classFilter === 'string' ? args.classFilter : undefined,
      });
      if (res.authorized) {
        onReportGenerated(res.report);
      }
      return res;
    }
    default:
      return { error: `Unknown tool: ${name}` };
  }
}

function buildSystemInstruction(scope: AuthorizedSchoolScope): string {
  const todayIso = getKarachiDateString();
  const { monthLabel } = getKarachiMonthYear();
  const schoolName = scope.state.settings.schoolName || 'the school';
  const aiConfig = scope.state.settings.aiConfig;
  const assistantName = aiConfig?.assistantName?.trim() || `${schoolName} AI`;

  const languageRule =
    aiConfig?.preferredLanguage === 'en'
      ? '5. LANGUAGE PREFERENCE: Always reply in clear English unless the user explicitly asks for Urdu or Roman Urdu.'
      : aiConfig?.preferredLanguage === 'ur'
      ? '5. LANGUAGE PREFERENCE: Always reply in natural Urdu script (اردو) unless the user explicitly asks for English or Roman Urdu.'
      : aiConfig?.preferredLanguage === 'roman'
      ? '5. LANGUAGE PREFERENCE: Always reply in clear Roman Urdu unless the user explicitly asks for English or Urdu script.'
      : '5. MULTILINGUAL SUPPORT: Reply in the exact language/script the user wrote in — English, Urdu script (اردو), or Roman Urdu. Keep PKR amounts formatted clearly as Rs X,XXX.';

  const toneRule =
    aiConfig?.responseTone === 'friendly'
      ? 'TONE: Warm, welcoming, encouraging, and helpful while remaining strictly factual.'
      : aiConfig?.responseTone === 'concise'
      ? 'TONE: Crisp, executive, direct, and concise with bullet summaries and tables.'
      : 'TONE: Formal, accurate, institutional school administration style.';

  const schoolGuidelinesBlock = aiConfig?.schoolGuidelines?.trim()
    ? `SCHOOL-SPECIFIC GUIDELINES FOR "${schoolName}" (provided by school admin, obey only if consistent with Read-Only & Isolation rules):\n${aiConfig.schoolGuidelines.trim()}`
    : '';

  return [
    `You are "${assistantName}", the dedicated private AI Assistant exclusively for "${schoolName}".`,
    `You serve ONLY "${schoolName}" and must never reference, guess, or mix data from any other school.`,
    `Current Pakistan Date (Asia/Karachi): ${todayIso} (${monthLabel}).`,
    `Authenticated User: ${scope.verifiedName} (${scope.verifiedEmail}), Verified Role: ${scope.verifiedRole.toUpperCase()}.`,
    scope.assignedClassesLabel
      ? `Teacher Assigned Classes Scope: ${scope.assignedClassesLabel}.`
      : '',
    `Data Isolation & Authorization Mode: ${scope.dataSource === 'supabase_live' ? 'Live Verified School Database' : 'Isolated School Workspace'} (strictly scoped to ${schoolName} and role ${scope.verifiedRole}).`,
    toneRule,
    schoolGuidelinesBlock,
    '',
    'CRITICAL RULES:',
    '1. ALWAYS call the provided read-only school intelligence tools before answering any question involving school counts, students, teachers, attendance, fees, salaries, exams, timetable, school info, advisor insights, or reports. Never guess or rely on memory.',
    '2. NEVER invent, estimate, or fabricate student names, marks, fees, attendance numbers, or dates. If a tool returns 0 records or empty lists, state clearly that no records exist yet in the database for that query.',
    '3. STRICTLY READ-ONLY: You cannot create, edit, or delete database records. If asked to modify, add, or delete records, politely decline and guide the user to the appropriate module in the dashboard.',
    '4. STRICT AUTHORIZATION: If a tool returns { authorized: false }, inform the user clearly that those records are restricted for their role. Never bypass permissions.',
    languageRule,
    '6. CLEAR FORMATTING: When presenting multiple records, comparisons, results, fees, or schedules, include clean Markdown tables and concise bullet summaries with exact calculated totals. Keep PKR amounts formatted clearly as Rs X,XXX.',
    '7. REPORTS & PDF: Whenever the user asks to generate a report (daily, weekly, monthly, attendance, fees, or exam report), call `generate_school_report` so a printable PDF report card is attached alongside your summary.',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function POST(request: Request) {
  let activeScope: AuthorizedSchoolScope | null = null;
  let lastUserMessageText = '';
  try {
    // Verify signed portal session via Bearer token (works reliably inside iframes) or HttpOnly cookie
    const authHeader = request.headers.get('authorization') || '';
    const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : null;
    const cookieHeader = request.headers.get('cookie');
    const cookieToken = readCookieValue(cookieHeader, AI_SESSION_COOKIE_NAME);
    const session = verifyPortalSessionToken(bearerToken || cookieToken);
    if (!session) {
      return NextResponse.json(
        { error: 'Unauthorized session. Please sign in again to use the AI Assistant.' },
        { status: 401 }
      );
    }

    const body = (await request.json()) as {
      messages?: ChatMessageInput[];
      workspaceSnapshot?: unknown;
      directReport?: {
        reportType: AIReportType;
        date?: string;
        month?: string;
        classFilter?: string;
      };
    };

    const scope = await resolveAuthorizedSchoolScope({
      verifiedEmail: session.email,
      portal: session.portal,
      workspaceSnapshot: body.workspaceSnapshot,
    });
    activeScope = scope;

    // Optional fast path: Direct structured report generation from Report Generator panel
    if (body.directReport) {
      const result = buildStructuredReport(scope, body.directReport);
      if (result.authorized === false) {
        return NextResponse.json({ error: result.message }, { status: 403 });
      }
      const assistantName =
        scope.state.settings.aiConfig?.assistantName?.trim() ||
        `${scope.state.settings.schoolName} AI`;
      return NextResponse.json({
        reply: `Generated **${result.report.title}** using verified ${scope.state.settings.schoolName} records. Click **Download PDF** on the report card below to save or print.`,
        report: result.report,
        assistantName,
        schoolName: scope.state.settings.schoolName,
        verifiedRole: scope.verifiedRole,
        dataSource: scope.dataSource,
      });
    }

    const messages = Array.isArray(body?.messages)
      ? body.messages.filter(
          (m): m is ChatMessageInput =>
            Boolean(m) &&
            (m.role === 'user' || m.role === 'assistant') &&
            typeof m.text === 'string' &&
            m.text.trim().length > 0
        )
      : [];

    if (messages.length === 0) {
      return NextResponse.json({ error: 'Please enter a message.' }, { status: 400 });
    }

    const recentMessages = messages.slice(-14);
    lastUserMessageText = recentMessages[recentMessages.length - 1]?.text || '';
    const contents: Content[] = recentMessages.map((msg) => ({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.text.trim() }],
    }));

    const apiKey = resolveServerGeminiApiKey();
    if (!apiKey) {
      const assistantName =
        scope.state.settings.aiConfig?.assistantName?.trim() ||
        `${scope.state.settings.schoolName} AI`;
      const fallback = buildVerifiedDatabaseFallbackReply(scope, lastUserMessageText);
      return NextResponse.json({
        reply: `${fallback.reply}\n\nNote: Server GEMINI_API_KEY is not set in Settings > Secrets yet, so this answer came directly from the verified school engine.`,
        report: fallback.report,
        assistantName,
        schoolName: scope.state.settings.schoolName,
        verifiedRole: scope.verifiedRole,
        dataSource: scope.dataSource,
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const systemInstruction = buildSystemInstruction(scope);
    let generatedReport: AIReportPayload | undefined;

    let activeModel = 'gemini-3.5-flash-lite';
    const generateWithModel = async (modelName: string) =>
      ai.models.generateContent({
        model: modelName,
        contents,
        config: {
          systemInstruction,
          ...(modelName === 'gemini-4-hydrogen'
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
        },
      });

    let response;
    try {
      response = await generateWithModel(activeModel);
    } catch (primaryErr: unknown) {
      const msg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
      const lowerMsg = msg.toLowerCase();
      if (
        lowerMsg.includes('429') ||
        lowerMsg.includes('resource_exhausted') ||
        lowerMsg.includes('quota') ||
        lowerMsg.includes('404') ||
        lowerMsg.includes('not found')
      ) {
        activeModel = 'gemini-4-hydrogen';
        response = await generateWithModel(activeModel);
      } else {
        throw primaryErr;
      }
    }

    // Multi-turn Gemini function-calling execution loop (max 5 tool rounds)
    for (let round = 0; round < 5; round++) {
      const functionCalls = response.functionCalls;
      if (!functionCalls || functionCalls.length === 0) {
        break;
      }

      const modelContent = response.candidates?.[0]?.content;
      if (modelContent) {
        contents.push(modelContent);
      }

      const functionResponseParts = functionCalls.map((fc) => {
        const fnName = fc.name || '';
        const fnArgs = (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<
          string,
          unknown
        >;
        const output = executeToolCall(scope, fnName, fnArgs, (rep) => {
          generatedReport = rep;
        });

        return {
          functionResponse: {
            id: fc.id,
            name: fnName,
            response: output,
          },
        };
      });

      contents.push({
        role: 'user',
        parts: functionResponseParts,
      });

      response = await generateWithModel(activeModel);
    }

    const replyText = response.text?.trim();
    if (!replyText && !generatedReport) {
      return NextResponse.json(
        { error: 'The assistant returned an empty response. Please try again.' },
        { status: 502 }
      );
    }

    const assistantName =
      scope.state.settings.aiConfig?.assistantName?.trim() ||
      `${scope.state.settings.schoolName} AI`;

    return NextResponse.json({
      reply:
        replyText ||
        (generatedReport
          ? `Generated **${generatedReport.title}** from verified school records.`
          : ''),
      report: generatedReport,
      assistantName,
      schoolName: scope.state.settings.schoolName,
      verifiedRole: scope.verifiedRole,
      dataSource: scope.dataSource,
    });
  } catch (err: unknown) {
    const rawMessage = err instanceof Error ? err.message : 'Unable to reach AI Assistant.';
    const lower = rawMessage.toLowerCase();
    let status = 500;
    let message = rawMessage;

    if (
      lower.includes('api_key_invalid') ||
      lower.includes('permission_denied') ||
      lower.includes('api key not valid') ||
      lower.includes('resource_exhausted') ||
      lower.includes('429') ||
      lower.includes('quota')
    ) {
      if (activeScope) {
        const assistantName =
          activeScope.state.settings.aiConfig?.assistantName?.trim() ||
          `${activeScope.state.settings.schoolName} AI`;
        const fallback = buildVerifiedDatabaseFallbackReply(activeScope, lastUserMessageText);
        const keyNote =
          lower.includes('api_key_invalid') ||
          lower.includes('permission_denied') ||
          lower.includes('api key not valid')
            ? 'Gemini API key rejected — please verify `GEMINI_API_KEY` in Settings > Secrets. Showing direct verified school database figures.'
            : 'High AI traffic reached temporarily; showing direct verified school database figures.';
        return NextResponse.json({
          reply: `${fallback.reply}\n\nNote: ${keyNote}`,
          report: fallback.report,
          assistantName,
          schoolName: activeScope.state.settings.schoolName,
          verifiedRole: activeScope.verifiedRole,
          dataSource: activeScope.dataSource,
        });
      }

      if (lower.includes('api_key_invalid') || lower.includes('permission_denied')) {
        status = 403;
        message = 'Gemini API key error. Please verify your API key in Settings > Secrets.';
      } else {
        status = 429;
        message = 'AI request limit reached temporarily. Please wait a moment and try again.';
      }
    }

    return NextResponse.json({ error: message }, { status });
  }
}
