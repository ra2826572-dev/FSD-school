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
import { getKarachiDateString, getKarachiMonthYear } from '../../../utils/dateKarachi';

interface ChatMessageInput {
  role: 'user' | 'assistant';
  text: string;
}

function resolveServerGeminiApiKey(): string {
  return (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    ''
  ).trim();
}

function buildVerifiedDatabaseFallbackReply(
  scope: AuthorizedSchoolScope,
  userPrompt: string
): { reply: string; report?: AIReportPayload } {
  const q = userPrompt.toLowerCase();
  const schoolName = scope.state.settings.schoolName || 'School';
  const lines: string[] = [`**${schoolName} — Verified Records Answer**`, ''];
  let report: AIReportPayload | undefined;

  if (/\breport\b|\bpdf\b|\bsummary\b/.test(q)) {
    const type: AIReportType = /\bfee|challan|collect/.test(q)
      ? 'fee_collection'
      : /\bexam|result|mark/.test(q)
      ? 'exam_performance'
      : /\bteacher.*attend/.test(q)
      ? 'teacher_attendance'
      : /\battend/.test(q)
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
    report = repRes.report;
    lines.push(`Generated **${repRes.report.title}** from verified ${schoolName} records. Click **Download PDF** below to print or save.`);
    return { reply: lines.join('\n'), report };
  }

  const matchedAnyDomain =
    /\bstudent|roll|admission|class|grade|kitne bach/.test(q) ||
    /\bteacher|faculty|staff|salary|payroll/.test(q) ||
    /\battend|present|absent|haazri|hazri/.test(q) ||
    /\bfee|fees|challan|pending|overdue|dues|income|collection|paisa/.test(q) ||
    /\bexam|marks|result|grade|top|fail|pass/.test(q) ||
    /\btimetable|schedule|period|notice|announce|info|school/.test(q) ||
    /\badvise|advisor|insight|suggest|improve/.test(q);

  if (/\bfee|fees|challan|pending|overdue|dues|income|collection|paisa/.test(q)) {
    const fees = queryFeesFinanceIntelligence(scope, {});
    if (!fees.authorized) {
      lines.push(fees.message || 'Fee records are restricted for your role.');
    } else if (fees.totalsPKR) {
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
  } else if (/\battend|present|absent|haazri|hazri/.test(q)) {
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
  } else if (/\bteacher|faculty|staff|salary|payroll/.test(q)) {
    const tch = queryTeacherIntelligence(scope, {});
    if (!tch.authorized) {
      lines.push(tch.message || 'Teacher records are restricted for your role.');
    } else {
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
    }
  } else if (/\bexam|marks|result|top|fail|pass/.test(q)) {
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
  } else if (/\btimetable|schedule|period|notice|announce|info|school/.test(q)) {
    const tt = queryTimetableAndSchoolInfo(scope, {});
    lines.push(
      `* **Principal:** ${tt.schoolInformation.principalName} | **Academic Year:** ${tt.schoolInformation.academicYear}`,
      `* **Today (${tt.todayWeekday}):** ${tt.timetableSlots.length} scheduled periods`,
      `* **Upcoming Exams:** ${tt.upcomingExams.length} | **Announcements:** ${tt.recentAnnouncements.length}`
    );
    if (tt.timetableSlots.length > 0) {
      lines.push('', '**Today Timetable Sample:**');
      for (const slot of tt.timetableSlots.slice(0, 8)) {
        lines.push(`- ${slot.time} | ${slot.gradeSection} | ${slot.subject} (${slot.teacher})`);
      }
    }
  } else if (/\badvise|advisor|insight|suggest|improve/.test(q)) {
    const adv = querySchoolAdvisorInsights(scope, 'all');
    for (const ins of adv.insights) {
      lines.push(`* **[${ins.area}]** ${ins.observation} — *${ins.recommendation}*`);
    }
  } else {
    const stu = queryStudentIntelligence(scope, { includeList: true });
    const att = queryAttendanceIntelligence(scope, {});
    lines.push(
      `* **Total Students:** ${stu.totalStudentsInSchool} (${stu.statusBreakdown.active} Active)`,
      `* **Today's Student Attendance (${att.date}):** ${att.studentAttendanceOnDate.presentCount} Present / ${att.studentAttendanceOnDate.absentCount} Absent (${att.studentAttendanceOnDate.attendanceRatePct}%)`
    );
    if (scope.verifiedRole === 'admin') {
      const tch = queryTeacherIntelligence(scope, { includeSalaries: false });
      const fees = queryFeesFinanceIntelligence(scope, {});
      if (tch.authorized) {
        lines.push(`* **Teachers:** ${tch.totalTeachers} (${tch.activeTeachers} Active)`);
      }
      if (fees.authorized && fees.totalsPKR) {
        lines.push(
          `* **Fee Collected:** Rs ${fees.totalsPKR.totalCollected.toLocaleString()} | **Outstanding:** Rs ${fees.totalsPKR.totalOutstanding.toLocaleString()}`
        );
      }
    }
    if (!matchedAnyDomain && stu.students.length > 0) {
      lines.push('', `Showing live verified overview for ${schoolName}. Ask about students, attendance, fees, teachers, exams, timetable, or PDF reports.`);
    }
  }

  return { reply: lines.join('\n'), report };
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
        reply: `${fallback.reply}\n\n*(Note: Server \`GEMINI_API_KEY\` is not set in Settings > Secrets yet, so this answer was generated directly from your verified school database.)*`,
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
          reply: `${fallback.reply}\n\n*(Note: ${keyNote})*`,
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
