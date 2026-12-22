import React, { useMemo, useState } from 'react';

export interface LineSeriesPoint {
  label: string;
  value: number;
  secondaryValue?: number;
  hint?: string;
}

interface SvgLineChartProps {
  data: LineSeriesPoint[];
  primaryLabel?: string;
  secondaryLabel?: string;
  unit?: string;
  height?: number;
  primaryColor?: string;
  secondaryColor?: string;
  formatValue?: (val: number) => string;
}

export function SvgLineChart({
  data,
  primaryLabel = 'Utama',
  secondaryLabel,
  unit = '',
  height = 200,
  primaryColor = 'var(--color-primary-600)',
  secondaryColor = 'var(--color-accent-500)',
  formatValue,
}: SvgLineChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const width = 560;
  const padLeft = 40;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 30;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const { maxVal, minVal, primaryPoints, secondaryPoints, primaryPath, areaPath, secondaryPath } =
    useMemo(() => {
      if (data.length === 0) {
        return {
          maxVal: 100,
          minVal: 0,
          primaryPoints: [],
          secondaryPoints: [],
          primaryPath: '',
          areaPath: '',
          secondaryPath: '',
        };
      }
      const allVals = data.flatMap((d) =>
        d.secondaryValue !== undefined ? [d.value, d.secondaryValue] : [d.value]
      );
      const rawMax = Math.max(...allVals, 1);
      const rawMin = Math.min(...allVals, 0);
      const span = Math.max(1, rawMax - rawMin);

      const getX = (idx: number) =>
        data.length === 1
          ? padLeft + chartW / 2
          : padLeft + (idx / (data.length - 1)) * chartW;
      const getY = (val: number) => padTop + chartH - ((val - rawMin) / span) * chartH;

      const pPts = data.map((d, idx) => ({
        x: getX(idx),
        y: getY(d.value),
        value: d.value,
        label: d.label,
        hint: d.hint,
      }));
      const sPts = data
        .filter((d) => d.secondaryValue !== undefined)
        .map((d, idx) => ({
          x: getX(idx),
          y: getY(d.secondaryValue ?? 0),
          value: d.secondaryValue ?? 0,
          label: d.label,
        }));

      const pPath = pPts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ');
      const aPath =
        pPts.length > 0
          ? `${pPath} L ${pPts[pPts.length - 1].x} ${padTop + chartH} L ${pPts[0].x} ${padTop + chartH} Z`
          : '';
      const sPath =
        sPts.length > 0
          ? sPts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ')
          : '';

      return {
        maxVal: rawMax,
        minVal: rawMin,
        primaryPoints: pPts,
        secondaryPoints: sPts,
        primaryPath: pPath,
        areaPath: aPath,
        secondaryPath: sPath,
      };
    }, [data, chartW, chartH]);

  if (data.length === 0) {
    return (
      <div className="h-44 flex items-center justify-center text-xs text-neutral-500 dark:text-neutral-400">
        Belum ada data grafik untuk ditampilkan.
      </div>
    );
  }

  const fmt = (v: number) => (formatValue ? formatValue(v) : `${v}${unit}`);
  const activePoint = hoveredIdx !== null ? data[hoveredIdx] : null;
  const activeCoord = hoveredIdx !== null ? primaryPoints[hoveredIdx] : null;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: primaryColor }}
            />
            <span>{primaryLabel}</span>
          </span>
          {secondaryLabel && secondaryPoints.length > 0 && (
            <span className="inline-flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: secondaryColor }}
              />
              <span>{secondaryLabel}</span>
            </span>
          )}
        </div>
        {activePoint && (
          <span className="font-mono tabular-nums text-neutral-700 dark:text-neutral-200 bg-surface-subtle px-2 py-0.5 rounded-md border border-border-subtle">
            {activePoint.label}: <strong>{fmt(activePoint.value)}</strong>
            {activePoint.secondaryValue !== undefined && secondaryLabel
              ? ` · ${secondaryLabel}: ${fmt(activePoint.secondaryValue)}`
              : ''}
          </span>
        )}
      </div>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto select-none"
          role="img"
          aria-label={primaryLabel}
        >
          <defs>
            <linearGradient id="educore-line-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={primaryColor} stopOpacity="0.22" />
              <stop offset="100%" stopColor={primaryColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {[0, 0.5, 1].map((step) => {
            const y = padTop + chartH * step;
            const val = Math.round(maxVal - (maxVal - minVal) * step);
            return (
              <g key={step}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="currentColor"
                  className="text-border-subtle"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-neutral-500 text-[10px] font-mono tabular-nums"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {areaPath && <path d={areaPath} fill="url(#educore-line-fill)" />}
          {secondaryPath && (
            <path
              d={secondaryPath}
              fill="none"
              stroke={secondaryColor}
              strokeWidth="2"
              strokeDasharray="4 3"
              strokeLinecap="round"
            />
          )}
          <path
            d={primaryPath}
            fill="none"
            stroke={primaryColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {activeCoord && (
            <line
              x1={activeCoord.x}
              y1={padTop}
              x2={activeCoord.x}
              y2={padTop + chartH}
              stroke={primaryColor}
              strokeOpacity="0.3"
              strokeDasharray="2 2"
            />
          )}

          {primaryPoints.map((pt, idx) => (
            <g
              key={pt.label + idx}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <circle
                cx={pt.x}
                cy={pt.y}
                r={hoveredIdx === idx ? 5.5 : 3.5}
                fill={primaryColor}
                stroke="var(--color-surface-card)"
                strokeWidth="2"
              />
              <rect
                x={pt.x - 16}
                y={padTop}
                width={32}
                height={chartH + 20}
                fill="transparent"
              />
              <text
                x={pt.x}
                y={height - 8}
                textAnchor="middle"
                className="fill-neutral-500 text-[10px] font-mono"
              >
                {pt.label}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}

export interface BarDatum {
  label: string;
  value: number;
  color?: string;
  hint?: string;
}

interface SvgBarChartProps {
  data: BarDatum[];
  height?: number;
  unit?: string;
  formatValue?: (val: number) => string;
}

export function SvgBarChart({
  data,
  height = 190,
  unit = '',
  formatValue,
}: SvgBarChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  if (data.length === 0) {
    return (
      <div className="h-40 flex items-center justify-center text-xs text-neutral-500 dark:text-neutral-400">
        Belum ada data grafik batang.
      </div>
    );
  }

  const width = 520;
  const padLeft = 36;
  const padRight = 14;
  const padTop = 20;
  const padBottom = 30;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const maxVal = Math.max(...data.map((d) => d.value), 1);
  const slotW = chartW / data.length;
  const barW = Math.min(36, Math.max(14, slotW * 0.56));

  const fmt = (v: number) => (formatValue ? formatValue(v) : `${v}${unit}`);
  const activeItem = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="space-y-2">
      {activeItem && (
        <div className="flex justify-end">
          <span className="text-xs font-mono tabular-nums text-neutral-700 dark:text-neutral-200 bg-surface-subtle px-2 py-0.5 rounded-md border border-border-subtle">
            {activeItem.label}: <strong>{fmt(activeItem.value)}</strong>
            {activeItem.hint ? ` (${activeItem.hint})` : ''}
          </span>
        </div>
      )}
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto select-none" role="img">
        {[0, 0.5, 1].map((step) => {
          const y = padTop + chartH * step;
          const val = Math.round(maxVal * (1 - step));
          return (
            <g key={step}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="currentColor"
                className="text-border-subtle"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-neutral-500 text-[10px] font-mono tabular-nums"
              >
                {val}
              </text>
            </g>
          );
        })}

        {data.map((d, idx) => {
          const barH = Math.max(4, (d.value / maxVal) * chartH);
          const x = padLeft + idx * slotW + (slotW - barW) / 2;
          const y = padTop + chartH - barH;
          const fill = d.color || 'var(--color-primary-600)';
          return (
            <g
              key={d.label + idx}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={4}
                fill={fill}
                opacity={hoveredIdx === null || hoveredIdx === idx ? 0.92 : 0.45}
              />
              <text
                x={x + barW / 2}
                y={y - 5}
                textAnchor="middle"
                className="fill-neutral-600 dark:fill-neutral-300 text-[10px] font-mono tabular-nums font-medium"
              >
                {d.value}
              </text>
              <text
                x={x + barW / 2}
                y={height - 8}
                textAnchor="middle"
                className="fill-neutral-500 text-[10px] font-mono"
              >
                {d.label.length > 10 ? `${d.label.slice(0, 9)}…` : d.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

interface SvgDonutChartProps {
  segments: DonutSegment[];
  centerLabel?: string;
  centerValue?: string | number;
  size?: number;
}

export function SvgDonutChart({
  segments,
  centerLabel = 'Total',
  centerValue,
  size = 152,
}: SvgDonutChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const total = segments.reduce((acc, s) => acc + s.value, 0);
  const strokeWidth = 18;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            className="text-neutral-100 dark:text-neutral-800"
            strokeWidth={strokeWidth}
          />
          {total > 0 &&
            segments.map((seg, idx) => {
              const frac = seg.value / total;
              const dashLen = frac * circumference;
              const dashOffset = -cumulativeOffset;
              cumulativeOffset += dashLen;
              return (
                <circle
                  key={seg.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={hoveredIdx === idx ? strokeWidth + 3 : strokeWidth}
                  strokeDasharray={`${dashLen} ${circumference - dashLen}`}
                  strokeDashoffset={dashOffset}
                  transform={`rotate(-90 ${size / 2} ${size / 2})`}
                  className="cursor-pointer transition-all duration-150"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-3">
          <span className="text-xl font-bold font-mono tabular-nums text-neutral-900 dark:text-neutral-100">
            {hoveredIdx !== null
              ? segments[hoveredIdx].value
              : centerValue !== undefined
                ? centerValue
                : total}
          </span>
          <span className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate max-w-full">
            {hoveredIdx !== null ? segments[hoveredIdx].label : centerLabel}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2">
        {segments.map((seg, idx) => {
          const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
          return (
            <div
              key={seg.label}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="flex items-center justify-between gap-3 text-xs rounded-lg px-2 py-1 hover:bg-surface-subtle cursor-default"
            >
              <span className="flex items-center gap-2 text-neutral-700 dark:text-neutral-200 min-w-0">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="truncate">{seg.label}</span>
              </span>
              <span className="font-mono tabular-nums font-semibold text-neutral-900 dark:text-neutral-100 shrink-0">
                {seg.value} ({pct}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
