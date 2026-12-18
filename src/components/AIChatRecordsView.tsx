'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bot,
  Building2,
  Download,
  Eye,
  History,
  MessageSquare,
  RefreshCw,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  deleteAiChatRecordFromSupabase,
  deleteAiChatRecordLocally,
  fetchAllAiChatRecordsFromSupabase,
  loadAllLocalAiChatRecords,
  mergeAiChatRecords,
} from '../lib/supabaseSync';
import type { AIChatRecord, UserRole } from '../types/school';
import { getKarachiDateString } from '../utils/dateKarachi';
import { ConfirmDialog } from './ConfirmDialog';

interface AIChatRecordsViewProps {
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

function formatRecordTimestamp(iso: string): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    return dt.toLocaleString('en-PK', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function roleBadgeStyle(role: UserRole): string {
  switch (role) {
    case 'admin':
      return 'bg-[#EAF3FF] text-[#083463] border-[#BFD9FA]';
    case 'teacher':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'parent':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export function AIChatRecordsView({ onNotify }: AIChatRecordsViewProps) {
  const [records, setRecords] = useState<AIChatRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [selectedRecord, setSelectedRecord] = useState<AIChatRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AIChatRecord | null>(null);

  const loadRecords = useCallback(async (showSpinner = false) => {
    if (showSpinner) setIsRefreshing(true);
    const localRows = loadAllLocalAiChatRecords();
    if (localRows.length > 0) {
      setRecords((prev) => mergeAiChatRecords(localRows, prev));
    }

    try {
      const cloudRows = await fetchAllAiChatRecordsFromSupabase();
      setRecords(mergeAiChatRecords(cloudRows, loadAllLocalAiChatRecords()));
    } finally {
      setIsLoading(false);
      if (showSpinner) setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadRecords(false);
    const intervalId = window.setInterval(() => {
      void loadRecords(false);
    }, 12000);
    const handleFocus = () => {
      void loadRecords(false);
    };
    window.addEventListener('focus', handleFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
    };
  }, [loadRecords]);

  const schoolOptions = useMemo(() => {
    const names = new Set<string>();
    for (const r of records) {
      const clean = r.schoolName?.trim();
      if (clean) names.add(clean);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (schoolFilter !== 'all' && r.schoolName.trim() !== schoolFilter) return false;
      if (roleFilter !== 'all' && r.userRole !== roleFilter) return false;
      if (!q) return true;
      return (
        r.schoolName.toLowerCase().includes(q) ||
        r.userName.toLowerCase().includes(q) ||
        r.userEmail.toLowerCase().includes(q) ||
        r.prompt.toLowerCase().includes(q) ||
        r.reply.toLowerCase().includes(q)
      );
    });
  }, [records, searchQuery, schoolFilter, roleFilter]);

  const todayIso = getKarachiDateString();
  const todayCount = useMemo(
    () => records.filter((r) => r.createdAt.slice(0, 10) === todayIso).length,
    [records, todayIso]
  );
  const uniqueUserCount = useMemo(
    () => new Set(records.map((r) => r.userEmail.trim().toLowerCase())).size,
    [records]
  );

  const handleExportCsv = () => {
    if (filteredRecords.length === 0) {
      onNotify('info', 'No AI chat records available to export.');
      return;
    }
    const escapeCell = (val: string) => `"${String(val || '').replace(/"/g, '""')}"`;
    const headers = [
      'Date/Time',
      'School Name',
      'User Name',
      'User Email',
      'Role',
      'Portal',
      'Question / Prompt',
      'AI Response',
    ];
    const rows = filteredRecords.map((r) =>
      [
        escapeCell(formatRecordTimestamp(r.createdAt)),
        escapeCell(r.schoolName),
        escapeCell(r.userName),
        escapeCell(r.userEmail),
        escapeCell(r.userRole),
        escapeCell(r.portalMode === 'admn' ? 'Admin Panel' : 'School Portal'),
        escapeCell(r.prompt),
        escapeCell(r.reply),
      ].join(',')
    );
    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ai-chat-records-${todayIso}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify('success', `Exported ${filteredRecords.length} AI chat record(s) to CSV.`);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    deleteAiChatRecordLocally(target.id);
    setRecords((prev) => prev.filter((item) => item.id !== target.id));
    if (selectedRecord?.id === target.id) setSelectedRecord(null);
    await deleteAiChatRecordFromSupabase(target.id);
    onNotify('info', 'AI chat record removed.');
  };

  return (
    <div className="space-y-5">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total AI Chats Saved</p>
          <p className="mt-1 text-2xl font-bold text-[#083463] tabular-nums">{records.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Schools Active</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {schoolOptions.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Unique Users</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{uniqueUserCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Chats Today</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">{todayCount}</p>
        </div>
      </div>

      {/* Main Container */}
      <section className="rounded-xl border border-slate-200/80 bg-white p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              AI Chat Record (All Schools &amp; Users)
            </h2>
            <p className="text-xs text-slate-500">
              Every AI conversation from any school portal or user is automatically saved here with its School Name.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void loadRecords(true);
                onNotify('success', 'AI Chat Records refreshed.');
              }}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-60 px-3 py-1.5 text-xs font-semibold text-[#083463] whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {isRefreshing ? 'Refreshing...' : 'Refresh'}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#083463] hover:bg-[#0D4480] px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export CSV
            </button>
          </div>
        </div>

        {/* Search + School & Role Filters */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search school name, user, email, or chat message..."
              className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs text-slate-900 focus:border-[#1D599F] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={schoolFilter}
              onChange={(e) => setSchoolFilter(e.target.value)}
              aria-label="Filter by School Name"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#1D599F] focus:outline-none"
            >
              <option value="all">All Schools ({schoolOptions.length})</option>
              {schoolOptions.map((school) => (
                <option key={school} value={school}>
                  {school}
                </option>
              ))}
            </select>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
              aria-label="Filter by User Role"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#1D599F] focus:outline-none"
            >
              <option value="all">All Roles</option>
              <option value="admin">Admin</option>
              <option value="teacher">Teacher</option>
              <option value="student">Student</option>
              <option value="parent">Parent</option>
            </select>
          </div>
        </div>

        {/* Records Table */}
        {isLoading ? (
          <div className="py-12 text-center text-xs text-slate-500">
            Loading AI chat records...
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="py-12 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
            <History className="w-9 h-9 text-slate-300 mx-auto" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-slate-700">No AI chat records found</p>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              Whenever any user sends a question to the AI Assistant from any school portal, the full conversation will be saved here with the School Name.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 pr-4 whitespace-nowrap">School Name</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">User</th>
                  <th className="py-2.5 px-3">Question Asked</th>
                  <th className="py-2.5 px-3">AI Response</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Date &amp; Time</th>
                  <th className="py-2.5 pl-3 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/70 align-top">
                    <td className="py-3 pr-4 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-[#BFD9FA] bg-[#EAF3FF] px-2 py-1 text-[11px] font-semibold text-[#083463]">
                        <Building2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                        {rec.schoolName}
                      </span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-slate-900">{rec.userName}</span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold capitalize ${roleBadgeStyle(
                            rec.userRole
                          )}`}
                        >
                          {rec.userRole}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 font-mono">{rec.userEmail}</p>
                    </td>
                    <td className="py-3 px-3 min-w-[200px] max-w-[280px]">
                      <p dir="auto" className="text-slate-900 font-medium line-clamp-2">
                        {rec.prompt}
                      </p>
                    </td>
                    <td className="py-3 px-3 min-w-[240px] max-w-[340px]">
                      <p
                        dir="auto"
                        className={`line-clamp-2 ${
                          rec.status === 'error' ? 'text-[#DC2626]' : 'text-slate-600'
                        }`}
                      >
                        {rec.reply || '—'}
                      </p>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-slate-500 tabular-nums">
                      {formatRecordTimestamp(rec.createdAt)}
                    </td>
                    <td className="py-3 pl-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedRecord(rec)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#083463] hover:bg-[#EAF3FF]"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(rec)}
                          aria-label="Delete AI chat record"
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#DC2626] hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Full Conversation Detail Modal */}
      {selectedRecord && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-record-detail-title"
        >
          <div className="w-full max-w-2xl rounded-xl bg-white border border-slate-200 shadow-xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-[#F8FAFD]">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md border border-[#BFD9FA] bg-[#EAF3FF] px-2 py-0.5 text-[11px] font-semibold text-[#083463]">
                    <Building2 className="w-3 h-3" aria-hidden="true" />
                    {selectedRecord.schoolName}
                  </span>
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold capitalize ${roleBadgeStyle(
                      selectedRecord.userRole
                    )}`}
                  >
                    {selectedRecord.userRole}
                  </span>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {formatRecordTimestamp(selectedRecord.createdAt)}
                  </span>
                </div>
                <h3
                  id="ai-record-detail-title"
                  className="mt-1.5 text-sm font-semibold text-slate-900 truncate"
                >
                  {selectedRecord.userName} ({selectedRecord.userEmail})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                aria-label="Close detail modal"
                className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#083463]">
                  <User className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>User Question</span>
                </div>
                <p dir="auto" className="text-sm text-slate-900 whitespace-pre-wrap leading-relaxed">
                  {selectedRecord.prompt}
                </p>
              </div>

              <div className="rounded-xl border border-[#BFD9FA] bg-[#F8FBFF] p-4 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#083463]">
                  <Bot className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>AI Assistant Response</span>
                </div>
                <p
                  dir="auto"
                  className={`text-sm whitespace-pre-wrap leading-relaxed ${
                    selectedRecord.status === 'error' ? 'text-[#DC2626]' : 'text-slate-800'
                  }`}
                >
                  {selectedRecord.reply || 'No response recorded.'}
                </p>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                {selectedRecord.portalMode === 'admn' ? 'Admin Panel' : 'School Portal'}
              </span>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="rounded-lg bg-[#083463] hover:bg-[#0D4480] px-4 py-1.5 text-xs font-semibold text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete AI Chat Record"
        description={
          deleteTarget
            ? `Remove this AI chat log from ${deleteTarget.schoolName} (${deleteTarget.userName})?`
            : ''
        }
        confirmLabel="Delete Record"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
