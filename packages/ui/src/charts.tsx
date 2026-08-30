import * as React from 'react';
import { cn } from './utils';

/**
 * Charts are hand-rolled SVG rather than a charting library.
 *
 * Three reasons: they render on the server with no hydration cost, they inherit
 * the theme tokens directly so light and dark are automatic, and they scale to
 * a 360px phone without a resize observer.
 *
 * Every chart takes a `viewBox` and `preserveAspectRatio="none"` where the
 * x-axis is a fixed unit grid, so the same component works at any width.
 */

export interface SeriesPoint {
  label: string;
  value: number;
  /** Optional comparison value, drawn as a muted line or ghost bar. */
  compare?: number;
}

/* ------------------------------------------------------------------ *
 * Sparkline
 * ------------------------------------------------------------------ */

export function Sparkline({
  values,
  className,
  tone = 'brand',
  height = 32,
  filled = true,
}: {
  values: number[];
  className?: string;
  tone?: 'brand' | 'positive' | 'critical' | 'neutral';
  height?: number;
  filled?: boolean;
}) {
  if (values.length < 2) return <div className={cn('h-8', className)} />;

  const width = 100;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = max - min || 1;

  const points = values.map((value, index) => {
    const x = (index / (values.length - 1)) * width;
    const y = height - ((value - min) / range) * (height - 4) - 2;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });

  const stroke = {
    brand: 'stroke-brand-500',
    positive: 'stroke-positive',
    critical: 'stroke-critical',
    neutral: 'stroke-ink-subtle',
  }[tone];

  const fill = {
    brand: 'fill-brand-500/12',
    positive: 'fill-positive/12',
    critical: 'fill-critical/12',
    neutral: 'fill-ink-subtle/10',
  }[tone];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={cn('w-full', className)}
      style={{ height }}
      aria-hidden="true"
    >
      {filled && (
        <polygon className={fill} points={`0,${height} ${points.join(' ')} ${width},${height}`} />
      )}
      <polyline
        className={stroke}
        points={points.join(' ')}
        fill="none"
        strokeWidth="1.75"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/* ------------------------------------------------------------------ *
 * Bar chart
 * ------------------------------------------------------------------ */

export function BarChart({
  data,
  height = 200,
  formatValue = (v) => String(v),
  className,
  showCompare,
  compareLabel = 'Prior period',
  /** Show at most this many x labels; the rest are thinned out. */
  maxLabels = 7,
}: {
  data: SeriesPoint[];
  height?: number;
  formatValue?: (value: number) => string;
  className?: string;
  showCompare?: boolean;
  compareLabel?: string;
  maxLabels?: number;
}) {
  if (data.length === 0) return null;

  const max = Math.max(...data.map((d) => Math.max(d.value, d.compare ?? 0)), 1);
  const labelStep = Math.max(1, Math.ceil(data.length / maxLabels));
  const ticks = [0, 0.5, 1];

  return (
    <div className={className}>
      <div className="flex gap-2">
        {/* y-axis */}
        <div
          className="tnum relative w-12 shrink-0 text-right text-[10px] text-ink-subtle"
          style={{ height }}
          aria-hidden="true"
        >
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${(1 - t) * 100}%` }}>
              {formatValue(max * t)}
            </span>
          ))}
        </div>

        <div className="relative min-w-0 flex-1">
          {/* gridlines */}
          <div className="absolute inset-0" aria-hidden="true">
            {ticks.map((t) => (
              <div
                key={t}
                className="absolute inset-x-0 border-t border-line"
                style={{ top: `${(1 - t) * 100}%` }}
              />
            ))}
          </div>

          <div className="relative flex items-end gap-[2px]" style={{ height }}>
            {data.map((point, index) => (
              <div key={`${point.label}-${index}`} className="group relative flex h-full flex-1 items-end gap-[1px]">
                {showCompare && point.compare != null && (
                  <div
                    className="w-full rounded-t-[2px] bg-line-strong/50"
                    style={{ height: `${Math.max(1, (point.compare / max) * 100)}%` }}
                    title={`${compareLabel}: ${formatValue(point.compare)}`}
                  />
                )}
                <div
                  className="w-full rounded-t-[2px] bg-brand-500 transition-colors group-hover:bg-brand-600"
                  style={{ height: `${Math.max(1, (point.value / max) * 100)}%` }}
                  title={`${point.label}: ${formatValue(point.value)}`}
                />
              </div>
            ))}
          </div>

          {/* x-axis */}
          <div className="mt-1.5 flex gap-[2px]" aria-hidden="true">
            {data.map((point, index) => (
              <div key={`${point.label}-${index}`} className="min-w-0 flex-1 text-center">
                {index % labelStep === 0 && (
                  <span className="block truncate text-[10px] text-ink-subtle">{point.label}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Line chart with a comparison series
 * ------------------------------------------------------------------ */

export function LineChart({
  data,
  height = 220,
  formatValue = (v) => String(v),
  className,
  compareLabel = 'Prior period',
  valueLabel = 'This period',
}: {
  data: SeriesPoint[];
  height?: number;
  formatValue?: (value: number) => string;
  className?: string;
  compareLabel?: string;
  valueLabel?: string;
}) {
  if (data.length < 2) return null;

  const width = 600;
  const padding = { top: 8, right: 4, bottom: 4, left: 4 };
  const innerH = height - padding.top - padding.bottom;
  const max = Math.max(...data.flatMap((d) => [d.value, d.compare ?? 0]), 1);

  const toPath = (accessor: (d: SeriesPoint) => number | undefined) => {
    const points = data
      .map((d, index) => {
        const value = accessor(d);
        if (value == null) return null;
        const x = padding.left + (index / (data.length - 1)) * (width - padding.left - padding.right);
        const y = padding.top + innerH - (value / max) * innerH;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .filter(Boolean);
    return points.join(' ');
  };

  const hasCompare = data.some((d) => d.compare != null);
  const labelStep = Math.max(1, Math.ceil(data.length / 7));

  return (
    <div className={className}>
      <div className="mb-2 flex items-center gap-4 text-[11px] text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded-full bg-brand-500" />
          {valueLabel}
        </span>
        {hasCompare && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded-full bg-line-strong" />
            {compareLabel}
          </span>
        )}
      </div>

      <div className="flex gap-2">
        <div className="tnum relative w-12 shrink-0 text-right text-[10px] text-ink-subtle" style={{ height }}>
          {[0, 0.5, 1].map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${(1 - t) * 100}%` }}>
              {formatValue(max * t)}
            </span>
          ))}
        </div>

        <div className="relative min-w-0 flex-1">
          <div className="absolute inset-0" aria-hidden="true">
            {[0, 0.5, 1].map((t) => (
              <div key={t} className="absolute inset-x-0 border-t border-line" style={{ top: `${(1 - t) * 100}%` }} />
            ))}
          </div>

          <svg
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio="none"
            className="relative w-full"
            style={{ height }}
            role="img"
            aria-label={`${valueLabel} over time`}
          >
            {hasCompare && (
              <polyline
                points={toPath((d) => d.compare)}
                fill="none"
                className="stroke-line-strong"
                strokeWidth="2"
                strokeDasharray="4 4"
                vectorEffect="non-scaling-stroke"
              />
            )}
            <polyline
              points={toPath((d) => d.value)}
              fill="none"
              className="stroke-brand-500"
              strokeWidth="2.25"
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>

          <div className="mt-1.5 flex" aria-hidden="true">
            {data.map((point, index) => (
              <div key={index} className="min-w-0 flex-1 text-center">
                {index % labelStep === 0 && (
                  <span className="block truncate text-[10px] text-ink-subtle">{point.label}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Share breakdown
 * ------------------------------------------------------------------ */

export function BarList({
  items,
  formatValue = (v) => String(v),
  className,
  maxItems,
}: {
  items: { key: string; label: string; value: number; share: number; meta?: React.ReactNode }[];
  formatValue?: (value: number) => string;
  className?: string;
  maxItems?: number;
}) {
  const rows = maxItems ? items.slice(0, maxItems) : items;
  if (rows.length === 0) return null;
  const max = Math.max(...rows.map((r) => r.value), 1);

  return (
    <ul className={cn('space-y-2', className)}>
      {rows.map((row) => (
        <li key={row.key} className="relative">
          <div className="relative overflow-hidden rounded-md">
            <div
              className="absolute inset-y-0 left-0 bg-brand-500/12"
              style={{ width: `${(row.value / max) * 100}%` }}
              aria-hidden="true"
            />
            <div className="relative flex items-center justify-between gap-3 px-2.5 py-1.5">
              <span className="min-w-0 truncate text-[13px] text-ink">{row.label}</span>
              <span className="flex shrink-0 items-center gap-2.5">
                {row.meta}
                <span className="tnum text-[13px] font-medium text-ink">{formatValue(row.value)}</span>
                <span className="tnum w-10 text-right text-[11px] text-ink-subtle">
                  {(row.share * 100).toFixed(0)}%
                </span>
              </span>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ *
 * Donut meter
 * ------------------------------------------------------------------ */

export function DonutMeter({
  value,
  max = 1,
  size = 96,
  label,
  sublabel,
  tone = 'brand',
  className,
}: {
  value: number;
  max?: number;
  size?: number;
  label?: React.ReactNode;
  sublabel?: React.ReactNode;
  tone?: 'brand' | 'positive' | 'caution' | 'critical';
  className?: string;
}) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const stroke = {
    brand: 'stroke-brand-500',
    positive: 'stroke-positive',
    caution: 'stroke-caution',
    critical: 'stroke-critical',
  }[tone];

  return (
    <div className={cn('relative inline-flex items-center justify-center', className)} style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={radius} className="stroke-line" strokeWidth="9" fill="none" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          className={stroke}
          strokeWidth="9"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {label && <span className="tnum text-base font-semibold leading-none text-ink">{label}</span>}
        {sublabel && <span className="mt-0.5 text-[10px] leading-tight text-ink-subtle">{sublabel}</span>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Funnel
 * ------------------------------------------------------------------ */

export function Funnel({
  stages,
  className,
}: {
  stages: { key: string; label: string; count: number; conversion: number }[];
  className?: string;
}) {
  if (stages.length === 0) return null;
  const max = Math.max(...stages.map((s) => s.count), 1);

  return (
    <ol className={cn('space-y-2', className)}>
      {stages.map((stage, index) => (
        <li key={stage.key}>
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <span className="text-[13px] text-ink">{stage.label}</span>
            <span className="flex items-baseline gap-2">
              <span className="tnum text-[13px] font-medium text-ink">{stage.count.toLocaleString()}</span>
              {index > 0 && (
                <span className="tnum text-[11px] text-ink-subtle">{(stage.conversion * 100).toFixed(1)}%</span>
              )}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-sunken ring-1 ring-inset ring-line">
            <div
              className="h-full rounded-full bg-brand-500"
              style={{ width: `${(stage.count / max) * 100}%`, opacity: 1 - index * 0.15 }}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}

/* ------------------------------------------------------------------ *
 * Heat grid — utilization by day
 * ------------------------------------------------------------------ */

export function HeatGrid({
  cells,
  className,
  formatTooltip,
}: {
  cells: { key: string; label: string; value: number }[];
  className?: string;
  formatTooltip?: (cell: { key: string; label: string; value: number }) => string;
}) {
  const max = Math.max(...cells.map((c) => c.value), 0.0001);
  return (
    <div className={cn('grid grid-cols-7 gap-1', className)}>
      {cells.map((cell) => {
        const intensity = cell.value / max;
        return (
          <div
            key={cell.key}
            title={formatTooltip?.(cell) ?? `${cell.label}: ${cell.value}`}
            className="aspect-square rounded-[3px] ring-1 ring-inset ring-line/60"
            style={{
              backgroundColor:
                intensity <= 0
                  ? 'rgb(var(--surface-sunken))'
                  : `color-mix(in srgb, rgb(var(--brand-500)) ${Math.round(12 + intensity * 78)}%, rgb(var(--surface)))`,
            }}
          />
        );
      })}
    </div>
  );
}
