'use client';

import { useState } from 'react';
import { formatCount, formatPKR } from '../data/initialSchoolData';
import type { AttendanceDayPoint } from '../types/school';

interface AttendanceOverviewChartProps {
  data: AttendanceDayPoint[];
}

export function AttendanceOverviewChart({ data }: AttendanceOverviewChartProps) {
  const [range, setRange] = useState<'7d' | '30d'>('7d');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const sliced = range === '7d' ? data.slice(-7) : data.slice(-30);
  const width = 460;
  const height = 200;
  const padLeft = 44;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 32;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const points = sliced.map((d, idx) => {
    const x =
      sliced.length > 1 ? padLeft + (idx / (sliced.length - 1)) * plotW : padLeft + plotW / 2;
    const y = padTop + ((100 - d.percentage) / 100) * plotH;
    return { ...d, x, y };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const yTicks = [100, 50, 0];
  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : null;

  return (
    <div className="relative w-full">
      <div className="flex items-center justify-end gap-1 mb-2">
        <button
          type="button"
          onClick={() => setRange('7d')}
          className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
            range === '7d' ? 'bg-[#083463] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          7 Days
        </button>
        <button
          type="button"
          onClick={() => setRange('30d')}
          className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
            range === '30d' ? 'bg-[#083463] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          30 Days
        </button>
      </div>

      {sliced.length === 0 ? (
        <div className="h-48 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 flex flex-col items-center justify-center px-4 text-center">
          <p className="text-sm font-medium text-slate-700">No attendance history recorded yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Save daily class attendance to view dynamic {range === '7d' ? '7-day' : '30-day'} trends.
          </p>
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-48 overflow-visible select-none"
          role="img"
          aria-label="Student attendance trend chart"
        >
          <defs>
            <linearGradient id="attendanceAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1D63B8" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#1D63B8" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {yTicks.map((tick) => {
            const y = padTop + ((100 - tick) / 100) * plotH;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  x2={width - padRight}
                  y1={y}
                  y2={y}
                  stroke={tick === 0 ? '#CBD5E1' : '#E2E8F0'}
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-500 text-[11px] tabular-nums"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {tick}%
                </text>
              </g>
            );
          })}

          <line
            x1={padLeft}
            x2={padLeft}
            y1={padTop}
            y2={padTop + plotH}
            stroke="#E2E8F0"
            strokeWidth="1"
          />

          {areaPath && <path d={areaPath} fill="url(#attendanceAreaGrad)" />}

          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="#1D599F"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {activePoint && (
            <line
              x1={activePoint.x}
              x2={activePoint.x}
              y1={padTop}
              y2={padTop + plotH}
              stroke="#94A3B8"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          )}

          {points.map((pt, idx) => {
            const isActive = hoveredIdx === idx;
            const showLabel =
              range === '7d' ||
              points.length <= 10 ||
              idx % 5 === 0 ||
              idx === points.length - 1;
            return (
              <g key={`${pt.day}-${idx}`}>
                {showLabel && (
                  <text
                    x={pt.x}
                    y={padTop + plotH + 20}
                    textAnchor="middle"
                    className={`text-[10px] font-medium ${
                      isActive ? 'fill-slate-900' : 'fill-slate-500'
                    }`}
                  >
                    {range === '30d' && pt.dateLabel ? pt.dateLabel : pt.day}
                  </text>
                )}

                {(range === '7d' || points.length <= 10 || isActive) && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isActive ? 5.5 : 3.8}
                    fill="#1D599F"
                    stroke="#FFFFFF"
                    strokeWidth="2"
                  />
                )}

                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={14}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
              </g>
            );
          })}
        </svg>
      )}

      {activePoint && (
        <div className="pointer-events-none absolute top-9 right-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 shadow-sm text-xs text-slate-700">
          <span className="font-semibold text-slate-900">
            {activePoint.dateLabel || activePoint.day}
          </span>
          <span className="mx-1.5 text-slate-300" aria-hidden="true">
            ·
          </span>
          <span className="font-mono font-semibold text-[#1D599F] tabular-nums">
            {activePoint.percentage}%
          </span>
          <span className="ml-1.5 text-slate-500 tabular-nums">
            ({formatCount(activePoint.presentCount)} present)
          </span>
        </div>
      )}
    </div>
  );
}

export interface MonthlyAttendanceBarPoint {
  month: string;
  monthKey: string;
  present: number;
  absent: number;
  total: number;
  percentage: number;
}

export function MonthlyAttendanceBarChart({ data }: { data: MonthlyAttendanceBarPoint[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const hasAnySessions = data.some((d) => d.total > 0);

  if (!hasAnySessions) {
    return (
      <div className="h-48 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 flex flex-col items-center justify-center px-4 text-center">
        <p className="text-sm font-medium text-slate-700">No monthly attendance records yet</p>
        <p className="mt-1 text-xs text-slate-500">
          Monthly Jan–Dec percentages populate automatically as daily attendance is saved.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-end gap-4 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#1D599F]" aria-hidden="true" />
          Attendance %
        </span>
      </div>

      <div className="h-44 flex items-end gap-1.5 sm:gap-2 pt-5 border-b border-slate-200 px-1">
        {data.map((item, idx) => {
          const isHovered = hoveredIdx === idx;
          const barH = item.total > 0 ? Math.max(8, Math.round((item.percentage / 100) * 124)) : 3;
          return (
            <div
              key={item.monthKey}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="flex-1 flex flex-col items-center justify-end gap-1 relative cursor-default"
            >
              {isHovered && item.total > 0 && (
                <div className="absolute -top-10 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1 shadow-md text-[11px] text-slate-700 z-10 tabular-nums">
                  <span className="font-semibold text-[#083463]">{item.month}: {item.percentage}%</span>
                  <span className="text-slate-400 mx-1">·</span>
                  <span className="text-[#16A34A]">{formatCount(item.present)}P</span>
                  <span className="text-slate-400 mx-0.5">/</span>
                  <span className="text-[#DC2626]">{formatCount(item.absent)}A</span>
                </div>
              )}

              <span className="text-[10px] font-mono font-semibold text-slate-600 tabular-nums h-4">
                {item.total > 0 ? `${item.percentage}%` : ''}
              </span>

              <div
                style={{ height: `${barH}px` }}
                title={
                  item.total > 0
                    ? `${item.month}: ${item.percentage}% (${item.present} Present, ${item.absent} Absent)`
                    : `${item.month}: No attendance recorded`
                }
                className={`w-full max-w-[28px] rounded-t-md transition-colors ${
                  item.total > 0
                    ? isHovered
                      ? 'bg-[#083463]'
                      : 'bg-[#1D599F]'
                    : 'bg-slate-200'
                }`}
              />
              <span className="text-[11px] font-medium text-slate-600 pb-1">{item.month}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface MonthlyFeeBarChartProps {
  data: Array<{ month: string; collected: number; pending: number }>;
}

export function MonthlyFeeBarChart({ data }: MonthlyFeeBarChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxVal = Math.max(100000, ...data.map((d) => d.collected + d.pending));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#1D599F]" aria-hidden="true" />
          Collected
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#F59E0B]" aria-hidden="true" />
          Pending
        </span>
      </div>

      <div className="h-48 flex items-end gap-3 pt-4 border-b border-slate-200 px-2">
        {data.map((item, idx) => {
          const collectedH = Math.round((item.collected / maxVal) * 148);
          const pendingH = Math.round((item.pending / maxVal) * 148);
          const isHovered = hoveredIdx === idx;
          return (
            <div
              key={item.month}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="flex-1 flex flex-col items-center justify-end gap-1.5 relative group cursor-default"
            >
              {isHovered && (
                <div className="absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1 shadow-sm text-[11px] text-slate-700 z-10 tabular-nums">
                  {formatPKR(item.collected)} collected
                </div>
              )}
              <div className="w-full max-w-[36px] flex flex-col justify-end rounded-t-md overflow-hidden">
                {item.pending > 0 && (
                  <div
                    style={{ height: `${Math.max(2, pendingH)}px` }}
                    className="w-full bg-[#F59E0B] transition-all"
                  />
                )}
                {item.collected > 0 ? (
                  <div
                    style={{ height: `${Math.max(4, collectedH)}px` }}
                    className={`w-full transition-colors ${
                      isHovered ? 'bg-[#083463]' : 'bg-[#1D599F]'
                    }`}
                  />
                ) : (
                  item.pending === 0 && <div className="h-0.5 w-full bg-slate-200" />
                )}
              </div>
              <span className="text-[11px] font-medium text-slate-600 pb-1">{item.month}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface StudentsPerClassBarChartProps {
  data: Array<{ grade: string; fullGrade: string; count: number }>;
}

export function StudentsPerClassBarChart({ data }: StudentsPerClassBarChartProps) {
  const maxCount = Math.max(5, ...data.map((d) => d.count));

  return (
    <div className="h-44 flex items-end gap-2 sm:gap-3 pt-4 border-b border-slate-200 px-1">
      {data.map((item) => {
        const barH = item.count > 0 ? Math.max(8, Math.round((item.count / maxCount) * 120)) : 2;
        return (
          <div key={item.grade} className="flex-1 flex flex-col items-center justify-end gap-1">
            <span className="text-[11px] font-mono font-semibold text-slate-700 tabular-nums">
              {item.count}
            </span>
            <div
              style={{ height: `${barH}px` }}
              title={`${item.fullGrade}: ${item.count} students`}
              className="w-full max-w-[28px] rounded-t-md bg-[#1D599F] hover:bg-[#083463] transition-colors"
            />
            <span className="text-[11px] font-medium text-slate-500 pb-1">{item.grade}</span>
          </div>
        );
      })}
    </div>
  );
}

interface FeeCollectionDonutProps {
  collected: number;
  pending: number;
  overdue: number;
  total: number;
}

export function FeeCollectionDonut({
  collected,
  pending,
  overdue,
  total,
}: FeeCollectionDonutProps) {
  const [activeKey, setActiveKey] = useState<'collected' | 'pending' | 'overdue' | null>(null);

  const safeTotal = total > 0 ? total : 1;
  const radius = 58;
  const circumference = 2 * Math.PI * radius;

  const segments = [
    { key: 'collected' as const, label: 'Collected', value: collected, color: '#3CA55C' },
    { key: 'pending' as const, label: 'Pending', value: pending, color: '#F5A623' },
    { key: 'overdue' as const, label: 'Overdue', value: overdue, color: '#DC543D' },
  ];

  let cumulativeOffset = 0;
  const arcs = segments.map((seg) => {
    const fraction = seg.value / safeTotal;
    const length = fraction * circumference;
    const offset = cumulativeOffset;
    cumulativeOffset += length;
    return { ...seg, length, offset, pct: total > 0 ? Math.round(fraction * 100) : 0 };
  });

  const activeSegment = arcs.find((a) => a.key === activeKey);

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6 sm:gap-8">
      <div className="relative w-44 h-44 shrink-0 flex items-center justify-center">
        <svg
          viewBox="0 0 160 160"
          className="w-full h-full -rotate-90"
          role="img"
          aria-label="Fee collection distribution donut chart"
        >
          <circle cx="80" cy="80" r={radius} fill="none" stroke="#F1F5F9" strokeWidth="22" />
          {arcs.map((arc) => {
            if (arc.length <= 0) return null;
            const isHighlighted = activeKey === null || activeKey === arc.key;
            return (
              <circle
                key={arc.key}
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                stroke={arc.color}
                strokeWidth={activeKey === arc.key ? 25 : 22}
                strokeDasharray={`${arc.length} ${circumference - arc.length}`}
                strokeDashoffset={-arc.offset}
                strokeLinecap="butt"
                style={{
                  opacity: isHighlighted ? 1 : 0.35,
                  transition: 'opacity 150ms ease, stroke-width 150ms ease',
                }}
                className="cursor-pointer"
                onMouseEnter={() => setActiveKey(arc.key)}
                onMouseLeave={() => setActiveKey(null)}
              />
            );
          })}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
          <span className="text-xs font-medium text-slate-500">
            {activeSegment ? activeSegment.label : 'Total'}
          </span>
          <span className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums tracking-tight">
            {formatPKR(activeSegment ? activeSegment.value : total)}
          </span>
        </div>
      </div>

      <div className="w-full flex-1 space-y-3.5">
        {arcs.map((seg) => (
          <div
            key={seg.key}
            onMouseEnter={() => setActiveKey(seg.key)}
            onMouseLeave={() => setActiveKey(null)}
            className={`flex items-center justify-between gap-4 rounded-lg px-2.5 py-1.5 transition-colors cursor-default ${
              activeKey === seg.key ? 'bg-slate-50' : ''
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="h-2.5 w-5 rounded-full shrink-0"
                style={{ backgroundColor: seg.color }}
                aria-hidden="true"
              />
              <span className="text-sm font-medium text-slate-600">{seg.label}</span>
            </div>
            <div className="text-right shrink-0">
              <div className="text-sm font-bold text-slate-900 tabular-nums">
                {formatPKR(seg.value)}
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">{seg.pct}% of total</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
