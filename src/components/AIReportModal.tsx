'use client';

import { Printer, School, Sparkles, X } from 'lucide-react';
import type { AIReportPayload } from '../lib/aiSchoolEngine';
import type { SchoolSettings } from '../types/school';

interface AIReportModalProps {
  report: AIReportPayload;
  settings: SchoolSettings;
  onClose: () => void;
}

export function AIReportModal({ report, settings, onClose }: AIReportModalProps) {
  return (
    <div
      className="fixed inset-0 z-[65] bg-slate-950/50 print:bg-white flex items-start justify-center p-4 print:p-0 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-report-modal-title"
    >
      <div className="w-full max-w-4xl rounded-2xl bg-white border border-slate-200 shadow-2xl print:shadow-none print:border-0 overflow-hidden my-4 print:my-0">
        {/* Top Action Bar (Hidden in PDF Print) */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3 print:hidden">
          <div className="min-w-0">
            <h3 id="ai-report-modal-title" className="text-sm font-semibold text-slate-900 truncate">
              {report.title}
            </h3>
            <p className="text-[11px] text-slate-500 truncate">{report.dataSourceNote}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#083463] hover:bg-[#0D4480] rounded-lg transition-colors"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              Download PDF / Print
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close report preview"
              className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Institutional Report Body */}
        <div className="p-6 sm:p-8 bg-white space-y-6">
          {/* School Letterhead */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b-2 border-[#083463]">
            <div className="flex items-center gap-3.5">
              {settings.schoolLogoUrl ? (
                <img
                  src={settings.schoolLogoUrl}
                  alt={settings.schoolName}
                  className="h-14 w-14 rounded-xl object-contain border border-slate-200 p-0.5 shrink-0"
                />
              ) : (
                <div className="h-14 w-14 rounded-xl bg-[#EAF3FF] text-[#083463] flex items-center justify-center shrink-0">
                  <School className="w-7 h-7" aria-hidden="true" />
                </div>
              )}
              <div>
                <h4 className="font-display text-xl font-bold text-[#083463]">
                  {settings.schoolName}
                </h4>
                <p className="text-xs text-slate-600">{settings.address}</p>
                <p className="text-xs text-slate-500 tabular-nums">
                  {settings.contactPhone} · {settings.contactEmail}
                </p>
              </div>
            </div>

            <div className="sm:text-right">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1D599F]">
                Official AI Intelligence Report
              </p>
              <p className="mt-0.5 text-sm font-bold text-slate-900">{report.title}</p>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                Period: {report.periodLabel} · Session {report.academicYear}
              </p>
              <p className="text-[11px] text-slate-400 tabular-nums">
                Generated: {report.generatedAt}
              </p>
            </div>
          </div>

          {/* Summary KPI Grid */}
          {report.summaryMetrics.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {report.summaryMetrics.map((metric) => (
                <div
                  key={metric.label}
                  className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5"
                >
                  <p className="text-[11px] font-medium text-slate-500">{metric.label}</p>
                  <p className="mt-1 font-display text-lg font-bold text-[#083463] tabular-nums">
                    {metric.value}
                  </p>
                  {metric.note && (
                    <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">{metric.note}</p>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Structured Data Tables */}
          {report.tables.map((table) => (
            <div key={table.title} className="space-y-2">
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                {table.title}
              </h5>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      {table.columns.map((col) => (
                        <th key={col} className="px-3.5 py-2.5 whitespace-nowrap">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {table.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50/50">
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className="px-3.5 py-2 text-slate-800 tabular-nums whitespace-nowrap"
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}

          {/* AI School Advisor Insights */}
          {report.advisorInsights.length > 0 && (
            <div className="rounded-xl border border-[#BFD9FA] bg-[#F4F8FF] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#083463]">
                <Sparkles className="w-4 h-4 text-[#1D599F]" aria-hidden="true" />
                <span>AI School Advisor Observations</span>
              </div>
              <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                {report.advisorInsights.map((line, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Footer / Signatures */}
          <div className="pt-4 border-t border-slate-200 flex items-end justify-between text-xs text-slate-500">
            <div>
              <p className="text-[11px] text-slate-400">{report.dataSourceNote}</p>
            </div>
            <div className="text-right">
              <p className="mt-4 border-t border-slate-300 pt-1.5 w-44 font-medium text-slate-700">
                Principal ({settings.principalName})
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
