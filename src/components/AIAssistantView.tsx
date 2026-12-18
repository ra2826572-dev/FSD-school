'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  Copy,
  FileBarChart2,
  FileDown,
  History,
  MessageSquarePlus,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { formatPKR } from '../data/initialSchoolData';
import type { AIReportPayload, AIReportType } from '../lib/aiSchoolEngine';
import {
  saveAiChatRecordLocally,
  syncAiChatRecordToSupabase,
} from '../lib/supabaseSync';
import type {
  AIChatRecord,
  SchoolAIConfig,
  SchoolSettings,
  SchoolState,
  UserRole,
} from '../types/school';
import { getKarachiDateString, getKarachiMonthYear } from '../utils/dateKarachi';

interface AIAssistantViewProps {
  state: SchoolState;
  userRole: UserRole;
  userName: string;
  userEmail: string;
  portalMode: 'portal' | 'admn';
  totalStudents: number;
  totalTeachers: number;
  attendanceRate: number;
  todaysPresentStudents: number;
  todaysAbsentStudents: number;
  collectedFees: number;
  pendingFees: number;
  overdueFees: number;
  onOpenReport: (report: AIReportPayload) => void;
  onUpdateSettings?: (patch: Partial<SchoolSettings>) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  report?: AIReportPayload;
}

interface ChatSession {
  id: string;
  title: string;
  updatedAt: string;
  messages: AssistantMessage[];
}

function getChatHistoryStorageKey(userEmail: string, schoolName: string): string {
  const emailPart = encodeURIComponent(userEmail.trim().toLowerCase() || 'guest');
  const schoolPart = encodeURIComponent(schoolName.trim().toLowerCase() || 'school');
  return `fsd_ai_chat_sessions_v1_${emailPart}_${schoolPart}`;
}

function createSessionId(): string {
  return `chat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function loadChatSessions(storageKey: string): ChatSession[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ChatSession[] | null;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((s) => Boolean(s && typeof s.id === 'string' && Array.isArray(s.messages)))
      .slice(0, 25);
  } catch {
    return [];
  }
}

function renderInlineBold(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-200/70 px-1 py-0.5 font-mono text-[12px] text-slate-800"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?(\s*:?-+:?\s*\|)+\s*:?-*:?\s*\|?$/.test(trimmed);
}

function parseTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

/**
 * Safe structured Markdown + Table renderer (no dangerouslySetInnerHTML).
 */
function FormattedAssistantMessage({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Markdown table detection
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = parseTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(parseTableRow(lines[i]));
        i += 1;
      }

      blocks.push(
        <div
          key={`tbl-${i}`}
          className="my-2.5 overflow-x-auto rounded-lg border border-slate-200 bg-white"
        >
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-100/90 border-b border-slate-200 text-slate-700 font-semibold">
              <tr>
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="px-3 py-2 whitespace-nowrap">
                    {renderInlineBold(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-50/70">
                  {headers.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      className="px-3 py-2 text-slate-800 tabular-nums whitespace-nowrap"
                    >
                      {renderInlineBold(row[cIdx] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (headingMatch) {
      blocks.push(
        <h4
          key={`h-${i}`}
          dir="auto"
          className="mt-2.5 mb-1 font-display text-sm font-bold text-[#083463]"
        >
          {renderInlineBold(headingMatch[2])}
        </h4>
      );
      i += 1;
      continue;
    }

    // Bullet / Numbered lists
    if (/^[-*•]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      const isOrdered = /^\d+\.\s+/.test(trimmed);
      const items: string[] = [];
      while (
        i < lines.length &&
        (isOrdered
          ? /^\d+\.\s+/.test(lines[i].trim())
          : /^[-*•]\s+/.test(lines[i].trim()))
      ) {
        items.push(lines[i].trim().replace(/^([-*•]|\d+\.)\s+/, ''));
        i += 1;
      }
      const ListTag = isOrdered ? 'ol' : 'ul';
      blocks.push(
        <ListTag
          key={`list-${i}`}
          dir="auto"
          className={`my-1.5 space-y-1 pl-5 text-sm text-slate-800 ${
            isOrdered ? 'list-decimal' : 'list-disc'
          }`}
        >
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineBold(item)}
            </li>
          ))}
        </ListTag>
      );
      continue;
    }

    // Standard paragraph
    blocks.push(
      <p key={`p-${i}`} dir="auto" className="my-1 text-sm leading-relaxed text-slate-800">
        {renderInlineBold(line)}
      </p>
    );
    i += 1;
  }

  return <div className="space-y-1">{blocks}</div>;
}

const REPORT_OPTIONS: Array<{
  type: AIReportType;
  label: string;
  adminOnly?: boolean;
  staffOnly?: boolean;
}> = [
  { type: 'daily_school', label: 'Daily School Report' },
  { type: 'weekly_school', label: 'Weekly School Report' },
  { type: 'monthly_school', label: 'Monthly School Report' },
  { type: 'student_attendance', label: 'Student Attendance Report' },
  { type: 'teacher_attendance', label: 'Teacher Attendance Report', staffOnly: true },
  { type: 'fee_collection', label: 'Fee Collection Report', adminOnly: true },
  { type: 'exam_performance', label: 'Exam Performance Report' },
];

export function AIAssistantView({
  state,
  userRole,
  userName,
  userEmail,
  portalMode,
  totalStudents,
  totalTeachers,
  attendanceRate,
  todaysPresentStudents,
  todaysAbsentStudents,
  collectedFees,
  pendingFees,
  overdueFees,
  onOpenReport,
  onUpdateSettings,
  onNotify,
}: AIAssistantViewProps) {
  const schoolName = state.settings.schoolName?.trim() || 'School';
  const aiConfig = state.settings.aiConfig;
  const assistantName = aiConfig?.assistantName?.trim() || `${schoolName} AI`;

  const storageKey = useMemo(
    () => getChatHistoryStorageKey(userEmail, schoolName),
    [userEmail, schoolName]
  );

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [showReportBar, setShowReportBar] = useState(false);
  const [showAiSettings, setShowAiSettings] = useState(false);

  const [draftAssistantName, setDraftAssistantName] = useState(aiConfig?.assistantName || '');
  const [draftLanguage, setDraftLanguage] = useState<NonNullable<SchoolAIConfig['preferredLanguage']>>(
    aiConfig?.preferredLanguage || 'auto'
  );
  const [draftTone, setDraftTone] = useState<NonNullable<SchoolAIConfig['responseTone']>>(
    aiConfig?.responseTone || 'professional'
  );
  const [draftGuidelines, setDraftGuidelines] = useState(aiConfig?.schoolGuidelines || '');

  const [selectedReportType, setSelectedReportType] = useState<AIReportType>('daily_school');
  const [reportDate, setReportDate] = useState(() => getKarachiDateString());
  const [reportMonth, setReportMonth] = useState(() => getKarachiMonthYear().monthKey);
  const [reportClassFilter, setReportClassFilter] = useState('');

  const threadEndRef = useRef<HTMLDivElement>(null);
  const sessionTokenRef = useRef<string>('');

  useEffect(() => {
    setDraftAssistantName(aiConfig?.assistantName || '');
    setDraftLanguage(aiConfig?.preferredLanguage || 'auto');
    setDraftTone(aiConfig?.responseTone || 'professional');
    setDraftGuidelines(aiConfig?.schoolGuidelines || '');
  }, [aiConfig]);

  // Hydrate per-email & per-school chat history
  useEffect(() => {
    const loaded = loadChatSessions(storageKey);
    if (loaded.length > 0) {
      setSessions(loaded);
      setActiveSessionId(loaded[0].id);
    } else {
      const freshId = createSessionId();
      const freshSession: ChatSession = {
        id: freshId,
        title: 'New Conversation',
        updatedAt: new Date().toISOString(),
        messages: [],
      };
      setSessions([freshSession]);
      setActiveSessionId(freshId);
    }
    setErrorMsg('');
  }, [storageKey]);

  // Persist chat sessions locally under scoped key
  useEffect(() => {
    if (!activeSessionId || sessions.length === 0) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(sessions.slice(0, 25)));
    } catch {
      // Ignore storage errors
    }
  }, [sessions, activeSessionId, storageKey]);

  // Establish signed session token + cookie (Bearer header avoids third-party iframe cookie blocks)
  const ensureServerSession = useCallback(async (): Promise<string> => {
    if (!userEmail) return '';
    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: userEmail, portal: portalMode }),
      });
      if (!res.ok) return '';
      const data = (await res.json()) as { sessionToken?: string };
      if (data.sessionToken) {
        sessionTokenRef.current = data.sessionToken;
        return data.sessionToken;
      }
      return '';
    } catch {
      return '';
    }
  }, [userEmail, portalMode]);

  useEffect(() => {
    sessionTokenRef.current = '';
    void ensureServerSession();
  }, [ensureServerSession]);

  const compactWorkspaceSnapshot = useMemo(
    () => ({
      ...state,
      settings: {
        ...state.settings,
        schoolLogoUrl: undefined,
      },
      students: state.students.map((s) => ({ ...s, photoUrl: undefined })),
      teachers: state.teachers.map((t) => ({ ...t, photoUrl: undefined })),
      libraryBooks: state.libraryBooks.map((b) => ({ ...b, coverImageUrl: undefined })),
      smsLogs: [],
      activityLog: [],
    }),
    [state]
  );

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0],
    [sessions, activeSessionId]
  );

  const messages = activeSession?.messages ?? [];

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isLoading]);

  const availableReports = useMemo(
    () =>
      REPORT_OPTIONS.filter((opt) => {
        if (opt.adminOnly && userRole !== 'admin') return false;
        if (opt.staffOnly && userRole !== 'admin' && userRole !== 'teacher') return false;
        return true;
      }),
    [userRole]
  );

  const suggestedQuestions = useMemo(() => {
    if (userRole === 'admin') {
      return [
        {
          tag: 'Students & Attendance',
          prompt: "How many total students are enrolled class-wise, and what is today's attendance?",
        },
        {
          tag: 'Fees & Finance',
          prompt: 'Show pending and overdue fees student-wise with total collected and monthly summary.',
        },
        {
          tag: 'Roman Urdu',
          prompt: 'Aaj kitne students aur teachers present aur absent hain? Pending fees ki detail bhi batao.',
        },
        {
          tag: 'اردو',
          prompt: 'آج کی حاضری، کل طلبہ، اساتذہ اور بقایا فیس کی مکمل تفصیل بتائیں۔',
        },
        {
          tag: 'Exams & Top 10',
          prompt: 'Show Top 10 students, pass/fail percentages, and subject-wise exam performance.',
        },
        {
          tag: 'AI Advisor & Report',
          prompt: 'Analyze our school records and give attendance, fee recovery, and academic advisor recommendations.',
        },
      ];
    }
    if (userRole === 'teacher') {
      return [
        {
          tag: 'My Classes',
          prompt: 'Show student count and today attendance for my assigned classes.',
        },
        {
          tag: 'Timetable',
          prompt: "What is my teaching schedule in today's timetable?",
        },
        {
          tag: 'Roman Urdu',
          prompt: 'Meri assigned classes ke students aur unke exam results ka summary dikhao.',
        },
        {
          tag: 'Attendance Alert',
          prompt: 'List frequently absent students in my classes who need attention.',
        },
      ];
    }
    return [
      {
        tag: 'Attendance & Fees',
        prompt: 'Show my attendance record and any pending or paid fee challans.',
      },
      {
        tag: 'Exam Results',
        prompt: 'Summarize my exam marks, percentage, and upcoming exam schedule.',
      },
      {
        tag: 'Timetable',
        prompt: "What is my class timetable for today and recent school announcements?",
      },
      {
        tag: 'Roman Urdu',
        prompt: 'Meri attendance percentage, timetable aur upcoming exams ki detail batao.',
      },
    ];
  }, [userRole]);

  const updateActiveSessionMessages = useCallback(
    (updater: (prevMsgs: AssistantMessage[]) => AssistantMessage[], newTitle?: string) => {
      setSessions((prev) =>
        prev.map((sess) => {
          if (sess.id !== activeSessionId) return sess;
          const nextMsgs = updater(sess.messages);
          const resolvedTitle =
            newTitle && sess.title === 'New Conversation'
              ? newTitle.slice(0, 44) + (newTitle.length > 44 ? '…' : '')
              : sess.title;
          return {
            ...sess,
            title: resolvedTitle,
            updatedAt: new Date().toISOString(),
            messages: nextMsgs,
          };
        })
      );
    },
    [activeSessionId]
  );

  const callAssistantEndpoint = async (payload: Record<string, unknown>) => {
    const bodyWithWorkspace = {
      ...payload,
      workspaceSnapshot: compactWorkspaceSnapshot,
    };

    let token = sessionTokenRef.current;
    if (!token) {
      token = await ensureServerSession();
    }

    let response = await fetch('/api/ai-assistant', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(bodyWithWorkspace),
    });

    if (response.status === 401) {
      const freshToken = await ensureServerSession();
      response = await fetch('/api/ai-assistant', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(freshToken ? { Authorization: `Bearer ${freshToken}` } : {}),
        },
        body: JSON.stringify(bodyWithWorkspace),
      });
    }

    return response;
  };

  const persistChatAuditRecord = useCallback(
    (promptText: string, replyText: string, status: 'completed' | 'error') => {
      const record: AIChatRecord = {
        id: `chatlog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        sessionId: activeSessionId || 'default',
        schoolName,
        userName: userName?.trim() || 'Portal User',
        userEmail: userEmail?.trim().toLowerCase() || 'guest',
        userRole,
        portalMode,
        prompt: promptText,
        reply: replyText,
        status,
        createdAt: new Date().toISOString(),
      };
      saveAiChatRecordLocally(record);
      void syncAiChatRecordToSupabase(record);
    },
    [activeSessionId, portalMode, schoolName, userEmail, userName, userRole]
  );

  const handleSend = async (overrideText?: string) => {
    const clean = (overrideText ?? inputText).trim();
    if (!clean || isLoading) return;

    const nowLabel = new Date().toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const userMessage: AssistantMessage = {
      id: `msg-${Date.now()}-u`,
      role: 'user',
      text: clean,
      timestamp: nowLabel,
    };

    const nextHistory = [...messages, userMessage];
    updateActiveSessionMessages(() => nextHistory, clean);
    if (!overrideText) {
      setInputText('');
    }
    setErrorMsg('');
    setIsLoading(true);

    try {
      const response = await callAssistantEndpoint({
        messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
      });

      const data = (await response.json()) as {
        reply?: string;
        report?: AIReportPayload;
        error?: string;
      };

      if (!response.ok || (!data.reply && !data.report)) {
        const errText = data.error || 'Unable to get a response from AI Assistant.';
        setErrorMsg(errText);
        persistChatAuditRecord(clean, errText, 'error');
        onNotify('error', errText);
        return;
      }

      const replyTime = new Date().toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
      });

      const finalReplyText = data.reply || 'Report generated below.';
      const assistantMsg: AssistantMessage = {
        id: `msg-${Date.now()}-a`,
        role: 'assistant',
        text: finalReplyText,
        timestamp: replyTime,
        report: data.report,
      };

      updateActiveSessionMessages((prev) => [...prev, assistantMsg]);
      persistChatAuditRecord(clean, finalReplyText, 'completed');
    } catch {
      const fallbackErr = 'Network error while contacting AI Assistant. Please try again.';
      setErrorMsg(fallbackErr);
      persistChatAuditRecord(clean, fallbackErr, 'error');
      onNotify('error', fallbackErr);
    } finally {
      setIsLoading(false);
    }
  };

  const handleGenerateDirectReport = async (reportTypeOverride?: AIReportType) => {
    if (isLoading) return;
    const typeToGenerate = reportTypeOverride || selectedReportType;
    const label =
      REPORT_OPTIONS.find((o) => o.type === typeToGenerate)?.label || 'School Report';

    const nowLabel = new Date().toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const userMessage: AssistantMessage = {
      id: `msg-${Date.now()}-u`,
      role: 'user',
      text: `Generate ${label}${reportClassFilter ? ` for ${reportClassFilter}` : ''}`,
      timestamp: nowLabel,
    };

    const nextHistory = [...messages, userMessage];
    updateActiveSessionMessages(() => nextHistory, label);
    setErrorMsg('');
    setIsLoading(true);

    try {
      const response = await callAssistantEndpoint({
        directReport: {
          reportType: typeToGenerate,
          date: reportDate || undefined,
          month: reportMonth || undefined,
          classFilter: reportClassFilter.trim() || undefined,
        },
      });

      const data = (await response.json()) as {
        reply?: string;
        report?: AIReportPayload;
        error?: string;
      };

      if (!response.ok || !data.report) {
        const errText = data.error || 'Could not generate report.';
        setErrorMsg(errText);
        persistChatAuditRecord(userMessage.text, errText, 'error');
        onNotify('error', errText);
        return;
      }

      const replyTime = new Date().toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
      });

      const finalReportReply =
        data.reply || `Generated **${data.report!.title}** from verified school records.`;

      updateActiveSessionMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now()}-a`,
          role: 'assistant',
          text: finalReportReply,
          timestamp: replyTime,
          report: data.report,
        },
      ]);
      persistChatAuditRecord(userMessage.text, finalReportReply, 'completed');
      onNotify('success', `${data.report.title} ready for PDF download.`);
    } catch {
      const errText = 'Network error while generating report.';
      setErrorMsg(errText);
      persistChatAuditRecord(userMessage.text, errText, 'error');
      onNotify('error', errText);
    } finally {
      setIsLoading(false);
    }
  };

  const handleNewChat = () => {
    if (isLoading) return;
    const existingEmpty = sessions.find((s) => s.messages.length === 0);
    if (existingEmpty) {
      setActiveSessionId(existingEmpty.id);
      setShowHistoryDrawer(false);
      setErrorMsg('');
      return;
    }
    const newSess: ChatSession = {
      id: createSessionId(),
      title: 'New Conversation',
      updatedAt: new Date().toISOString(),
      messages: [],
    };
    setSessions((prev) => [newSess, ...prev].slice(0, 25));
    setActiveSessionId(newSess.id);
    setShowHistoryDrawer(false);
    setErrorMsg('');
  };

  const handleClearConversation = () => {
    if (isLoading) return;
    setSessions((prev) =>
      prev.map((sess) =>
        sess.id === activeSessionId
          ? { ...sess, title: 'New Conversation', messages: [], updatedAt: new Date().toISOString() }
          : sess
      )
    );
    setErrorMsg('');
    onNotify('info', 'Current conversation cleared.');
  };

  const handleDeleteSession = (id: string) => {
    if (isLoading) return;
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== id);
      if (remaining.length === 0) {
        const fresh: ChatSession = {
          id: createSessionId(),
          title: 'New Conversation',
          updatedAt: new Date().toISOString(),
          messages: [],
        };
        setActiveSessionId(fresh.id);
        return [fresh];
      }
      if (id === activeSessionId) {
        setActiveSessionId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleCopyReply = async (id: string, text: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedId(id);
      onNotify('success', 'Response copied to clipboard.');
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 1800);
    } catch {
      onNotify('error', 'Could not copy text.');
    }
  };

  const handleSaveAiConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateSettings) return;
    const cleanedName = draftAssistantName.trim();
    const cleanedGuidelines = draftGuidelines.trim();
    onUpdateSettings({
      aiConfig: {
        assistantName: cleanedName || undefined,
        preferredLanguage: draftLanguage,
        responseTone: draftTone,
        schoolGuidelines: cleanedGuidelines || undefined,
      },
    });
    setShowAiSettings(false);
    onNotify('success', `${cleanedName || `${schoolName} AI`} settings saved for ${schoolName}.`);
  };

  const handleResetAiConfig = () => {
    if (!onUpdateSettings) return;
    setDraftAssistantName('');
    setDraftLanguage('auto');
    setDraftTone('professional');
    setDraftGuidelines('');
    onUpdateSettings({
      aiConfig: undefined,
    });
    onNotify('info', `Reset AI Assistant to default profile for ${schoolName}.`);
  };

  const roleDisplayLabel =
    userRole === 'admin'
      ? 'Administrator'
      : userRole === 'teacher'
      ? 'Teacher Scope'
      : userRole === 'parent'
      ? 'Parent Scope'
      : 'Student Scope';

  return (
    <div className="space-y-4">
      {/* Assistant Profile Header + Live Status + Controls */}
      <section className="rounded-xl border border-slate-200/80 bg-white p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="relative h-11 w-11 rounded-xl bg-[#083463] text-white flex items-center justify-center shrink-0 overflow-hidden border border-slate-200/70">
            {state.settings.schoolLogoUrl ? (
              <img
                src={state.settings.schoolLogoUrl}
                alt={`${schoolName} AI`}
                className="h-full w-full bg-white object-contain p-1"
              />
            ) : (
              <Bot className="w-5 h-5" aria-hidden="true" />
            )}
            <span
              title={`${assistantName} Online`}
              className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-[#16A34A] ring-2 ring-white"
            />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-bold text-slate-900 truncate max-w-[260px] sm:max-w-none">
                {assistantName}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" aria-hidden="true" />
                Online
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                <ShieldCheck className="w-3 h-3 text-[#083463]" aria-hidden="true" />
                Private AI · {schoolName}
              </span>
              <span className="inline-flex items-center rounded-md bg-[#EAF3FF] px-2 py-0.5 text-[11px] font-semibold text-[#083463]">
                {roleDisplayLabel} · Read-Only
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Dedicated isolated AI for {schoolName}. Ask in English, اردو, or Roman Urdu.
            </p>
            {(userRole === 'admin' || userRole === 'teacher') && (
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 tabular-nums">
                <span>{totalStudents} Students</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>{totalTeachers} Teachers</span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>{attendanceRate}% Attendance ({todaysPresentStudents}P / {todaysAbsentStudents}A)</span>
                {userRole === 'admin' && (
                  <>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span>Collected {formatPKR(collectedFees)}</span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span>Pending {formatPKR(pendingFees + overdueFees)}</span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowHistoryDrawer((prev) => !prev)}
            className="lg:hidden inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
          >
            <History className="w-3.5 h-3.5" aria-hidden="true" />
            History ({sessions.length})
          </button>

          {userRole === 'admin' && onUpdateSettings && (
            <button
              type="button"
              onClick={() => {
                setShowAiSettings((prev) => !prev);
                setShowReportBar(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                showAiSettings
                  ? 'border-[#083463] bg-[#EAF3FF] text-[#083463]'
                  : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              AI Settings
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setShowReportBar((prev) => !prev);
              setShowAiSettings(false);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
              showReportBar
                ? 'border-[#083463] bg-[#EAF3FF] text-[#083463]'
                : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
            }`}
          >
            <FileBarChart2 className="w-3.5 h-3.5" aria-hidden="true" />
            AI Report Generator
          </button>

          <button
            type="button"
            onClick={handleNewChat}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#083463] hover:bg-[#0D4480] disabled:opacity-50 px-3 py-2 text-xs font-semibold text-white transition-colors"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
            New Chat
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearConversation}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-red-50 hover:text-[#DC2626] hover:border-red-200 disabled:opacity-50 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Clear Chat
            </button>
          )}
        </div>
      </section>

      {/* Dedicated Per-School AI Customization Panel */}
      {showAiSettings && userRole === 'admin' && onUpdateSettings && (
        <section className="rounded-xl border border-[#BFD9FA] bg-[#F8FBFF] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#083463]">
                Customize {schoolName}&apos;s Dedicated AI
              </h3>
              <p className="text-[11px] text-slate-600">
                These AI settings apply strictly to {schoolName} and stay completely separate from other schools.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAiSettings(false)}
              aria-label="Close AI settings"
              className="h-7 w-7 rounded-md text-slate-400 hover:text-slate-700 hover:bg-white flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSaveAiConfig} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label htmlFor="school-ai-name" className="block text-[11px] font-medium text-slate-600 mb-1">
                  School AI Assistant Name
                </label>
                <input
                  id="school-ai-name"
                  type="text"
                  maxLength={60}
                  value={draftAssistantName}
                  onChange={(e) => setDraftAssistantName(e.target.value)}
                  placeholder={`${schoolName} AI`}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#1D599F] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="school-ai-lang" className="block text-[11px] font-medium text-slate-600 mb-1">
                  Default Reply Language
                </label>
                <select
                  id="school-ai-lang"
                  value={draftLanguage}
                  onChange={(e) =>
                    setDraftLanguage(e.target.value as NonNullable<SchoolAIConfig['preferredLanguage']>)
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#1D599F] focus:outline-none"
                >
                  <option value="auto">Auto (Match User Language)</option>
                  <option value="en">English</option>
                  <option value="roman">Roman Urdu</option>
                  <option value="ur">Urdu (اردو)</option>
                </select>
              </div>

              <div>
                <label htmlFor="school-ai-tone" className="block text-[11px] font-medium text-slate-600 mb-1">
                  Response Style
                </label>
                <select
                  id="school-ai-tone"
                  value={draftTone}
                  onChange={(e) =>
                    setDraftTone(e.target.value as NonNullable<SchoolAIConfig['responseTone']>)
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#1D599F] focus:outline-none"
                >
                  <option value="professional">Professional &amp; Formal</option>
                  <option value="friendly">Friendly &amp; Helpful</option>
                  <option value="concise">Concise &amp; Executive</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="school-ai-guidelines" className="block text-[11px] font-medium text-slate-600 mb-1">
                {schoolName} Custom Campus Rules &amp; Info (Optional)
              </label>
              <textarea
                id="school-ai-guidelines"
                rows={2}
                maxLength={800}
                dir="auto"
                value={draftGuidelines}
                onChange={(e) => setDraftGuidelines(e.target.value)}
                placeholder="e.g., Campus timings 8:00 AM - 1:30 PM, fee due by 10th of each month, parent office hours 9 AM - 12 PM."
                className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#1D599F] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleResetAiConfig}
                className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                Reset to Default
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#083463] hover:bg-[#0D4480] px-4 py-1.5 text-xs font-semibold text-white"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Save School AI
              </button>
            </div>
          </form>
        </section>
      )}

      {/* AI Report Generator Quick Panel */}
      {showReportBar && (
        <section className="rounded-xl border border-[#BFD9FA] bg-[#F8FBFF] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#083463]">
                AI Report Generator (PDF Ready)
              </h3>
              <p className="text-[11px] text-slate-600">
                Select report type, date/month, or class to compile verified figures and download a PDF.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowReportBar(false)}
              aria-label="Close report generator"
              className="h-7 w-7 rounded-md text-slate-400 hover:text-slate-700 hover:bg-white flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="lg:col-span-2">
              <label htmlFor="ai-report-type" className="block text-[11px] font-medium text-slate-600 mb-1">
                Report Type
              </label>
              <select
                id="ai-report-type"
                value={selectedReportType}
                onChange={(e) => setSelectedReportType(e.target.value as AIReportType)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#1D599F] focus:outline-none"
              >
                {availableReports.map((opt) => (
                  <option key={opt.type} value={opt.type}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ai-report-date" className="block text-[11px] font-medium text-slate-600 mb-1">
                Date (Daily/Weekly)
              </label>
              <input
                id="ai-report-date"
                type="date"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#1D599F] focus:outline-none tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="ai-report-month" className="block text-[11px] font-medium text-slate-600 mb-1">
                Month (Monthly)
              </label>
              <input
                id="ai-report-month"
                type="month"
                value={reportMonth}
                onChange={(e) => setReportMonth(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#1D599F] focus:outline-none tabular-nums"
              />
            </div>

            <div className="flex items-end gap-2">
              <div className="flex-1 min-w-0">
                <label htmlFor="ai-report-class" className="block text-[11px] font-medium text-slate-600 mb-1">
                  Class (Optional)
                </label>
                <input
                  id="ai-report-class"
                  type="text"
                  value={reportClassFilter}
                  onChange={(e) => setReportClassFilter(e.target.value)}
                  placeholder="e.g. Grade 10"
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-[#1D599F] focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={isLoading}
                onClick={() => void handleGenerateDirectReport()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#083463] hover:bg-[#0D4480] disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0"
              >
                <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                Generate
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Main Split Layout: Chat History Sidebar + Chat Thread */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Chat History Rail */}
        <aside
          className={`${
            showHistoryDrawer ? 'block' : 'hidden'
          } lg:block lg:col-span-3 rounded-xl border border-slate-200/80 bg-white p-3 flex flex-col max-h-[680px]`}
        >
          <div className="flex items-center justify-between px-1.5 pb-2.5 border-b border-slate-100">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <History className="w-3.5 h-3.5 text-[#083463]" aria-hidden="true" />
              <span>Chat History</span>
            </div>
            <button
              type="button"
              onClick={handleNewChat}
              className="text-[11px] font-semibold text-[#1D599F] hover:underline"
            >
              + New
            </button>
          </div>

          <div className="mt-2 flex-1 overflow-y-auto space-y-1">
            {sessions.map((sess) => {
              const isSelected = sess.id === activeSession?.id;
              return (
                <div
                  key={sess.id}
                  className={`group flex items-center justify-between gap-1.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                    isSelected
                      ? 'bg-[#EAF3FF] text-[#083463]'
                      : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSessionId(sess.id);
                      setShowHistoryDrawer(false);
                    }}
                    className="flex-1 min-w-0 text-left"
                  >
                    <p className="text-xs font-semibold truncate">{sess.title}</p>
                    <p className="text-[10px] text-slate-400 tabular-nums">
                      {sess.messages.length} msg(s)
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteSession(sess.id)}
                    aria-label={`Delete ${sess.title}`}
                    className="opacity-70 lg:opacity-0 lg:group-hover:opacity-100 h-6 w-6 rounded text-slate-400 hover:text-[#DC2626] hover:bg-red-50 flex items-center justify-center shrink-0 transition-opacity"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 text-[10px] text-slate-400 px-1">
            Isolated chat history for {schoolName} ({userEmail})
          </div>
        </aside>

        {/* Main Conversation Workspace */}
        <section className="lg:col-span-9 rounded-xl border border-slate-200/80 bg-white flex flex-col min-h-[540px] max-h-[680px]">
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            {messages.length === 0 ? (
              <div className="py-4 max-w-2xl mx-auto space-y-5">
                {/* Welcome Card */}
                <div className="rounded-xl border border-slate-200/80 bg-[#F8FBFF] p-5 text-center">
                  <div className="h-12 w-12 rounded-2xl bg-[#083463] text-white flex items-center justify-center mx-auto overflow-hidden border border-slate-200/70">
                    {state.settings.schoolLogoUrl ? (
                      <img
                        src={state.settings.schoolLogoUrl}
                        alt={schoolName}
                        className="h-full w-full bg-white object-contain p-1"
                      />
                    ) : (
                      <Sparkles className="w-6 h-6" aria-hidden="true" />
                    )}
                  </div>
                  <h3 className="mt-3 font-display text-base font-bold text-slate-900">
                    Assalam-o-Alaikum, {userName}!
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
                    I am <strong>{assistantName}</strong>, the dedicated private AI Assistant exclusively for <strong>{schoolName}</strong>.
                    Ask questions about students, faculty, attendance, fee collections, exam results, timetables, or request PDF reports &amp; advisor insights in <strong>English</strong>, <strong>اردو</strong>, or <strong>Roman Urdu</strong>.
                  </p>
                  {aiConfig?.schoolGuidelines && (
                    <div className="mt-3 rounded-lg border border-[#BFD9FA] bg-white px-3 py-2 text-left text-[11px] text-slate-600">
                      <span className="font-semibold text-[#083463]">Active {schoolName} Rules: </span>
                      <span dir="auto">{aiConfig.schoolGuidelines}</span>
                    </div>
                  )}
                </div>

                {/* Suggested Questions Grid */}
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Suggested Questions
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {suggestedQuestions.map((item) => (
                      <button
                        key={item.prompt}
                        type="button"
                        disabled={isLoading}
                        onClick={() => void handleSend(item.prompt)}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-[#EAF3FF]/60 hover:border-[#BFD9FA] px-3.5 py-3 text-left transition-colors group"
                      >
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-[#1D599F]">
                          {item.tag}
                        </span>
                        <span
                          dir="auto"
                          className="mt-1 block text-xs font-medium text-slate-700 group-hover:text-[#083463] leading-snug"
                        >
                          {item.prompt}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    {!isUser && (
                      <div className="h-8 w-8 rounded-lg bg-[#EAF3FF] text-[#083463] flex items-center justify-center shrink-0 mt-0.5">
                        <Bot className="w-4 h-4" aria-hidden="true" />
                      </div>
                    )}

                    <div
                      className={`max-w-[88%] sm:max-w-[80%] rounded-xl px-4 py-3 ${
                        isUser
                          ? 'bg-[#083463] text-white text-sm'
                          : 'bg-slate-50 border border-slate-200/80 text-slate-800'
                      }`}
                    >
                      {isUser ? (
                        <div dir="auto" className="whitespace-pre-wrap break-words leading-relaxed">
                          {msg.text}
                        </div>
                      ) : (
                        <FormattedAssistantMessage text={msg.text} />
                      )}

                      {/* Attached Printable PDF Report Card */}
                      {!isUser && msg.report && (
                        <div className="mt-3 rounded-xl border border-[#BFD9FA] bg-white p-3.5 space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[10px] font-bold uppercase tracking-wider text-[#1D599F]">
                                Printable School Report Ready
                              </p>
                              <p className="text-xs font-bold text-slate-900 truncate">
                                {msg.report.title}
                              </p>
                              <p className="text-[11px] text-slate-500 tabular-nums">
                                Period: {msg.report.periodLabel}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => onOpenReport(msg.report!)}
                              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#083463] hover:bg-[#0D4480] px-3 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                            >
                              <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                              Download PDF
                            </button>
                          </div>

                          {msg.report.summaryMetrics.length > 0 && (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                              {msg.report.summaryMetrics.map((m) => (
                                <div
                                  key={m.label}
                                  className="rounded-lg bg-slate-50 border border-slate-200/70 px-2.5 py-2"
                                >
                                  <p className="text-[10px] text-slate-500 truncate">{m.label}</p>
                                  <p className="text-xs font-bold text-[#083463] tabular-nums truncate">
                                    {m.value}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      <div
                        className={`mt-2 flex items-center justify-between gap-4 text-[11px] tabular-nums ${
                          isUser ? 'text-blue-100/80' : 'text-slate-400'
                        }`}
                      >
                        <span>{msg.timestamp}</span>
                        {!isUser && (
                          <button
                            type="button"
                            onClick={() => void handleCopyReply(msg.id, msg.text)}
                            className="inline-flex items-center gap-1 font-semibold text-[#083463] hover:underline"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3 h-3 text-[#16A34A]" aria-hidden="true" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" aria-hidden="true" />
                                Copy
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {isUser && (
                      <div className="h-8 w-8 rounded-lg bg-[#083463] text-white flex items-center justify-center shrink-0 mt-0.5">
                        <User className="w-4 h-4" aria-hidden="true" />
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {/* Animated Typing Indicator */}
            {isLoading && (
              <div className="flex items-start gap-3">
                <div className="h-8 w-8 rounded-lg bg-[#EAF3FF] text-[#083463] flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-3 flex items-center gap-2.5">
                  <div className="flex items-center gap-1" aria-hidden="true">
                    <span className="h-2 w-2 rounded-full bg-[#1D599F] animate-bounce [animation-delay:0ms]" />
                    <span className="h-2 w-2 rounded-full bg-[#1D599F] animate-bounce [animation-delay:150ms]" />
                    <span className="h-2 w-2 rounded-full bg-[#1D599F] animate-bounce [animation-delay:300ms]" />
                  </div>
                  <span className="text-xs font-medium text-slate-500">
                    {assistantName} is analyzing {schoolName} records...
                  </span>
                </div>
              </div>
            )}

            <div ref={threadEndRef} />
          </div>

          {errorMsg && (
            <div className="mx-4 sm:mx-6 mb-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-[#DC2626]">
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMsg('')}
                className="font-semibold hover:underline whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="border-t border-slate-200/80 p-3 sm:p-4 bg-slate-50/50 rounded-b-xl flex items-end gap-2.5"
          >
            <label htmlFor="ai-assistant-input" className="sr-only">
              Ask {assistantName}
            </label>
            <textarea
              id="ai-assistant-input"
              rows={2}
              dir="auto"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={`Ask ${assistantName} about ${schoolName} in English, اردو, or Roman Urdu...`}
              className="flex-1 resize-none rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1D599F]/30 focus:border-[#1D599F]"
            />
            <button
              type="submit"
              disabled={isLoading || !inputText.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#083463] hover:bg-[#0D4480] disabled:opacity-50 disabled:cursor-not-allowed px-4 py-2.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 min-h-[42px] transition-colors"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>Send</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
