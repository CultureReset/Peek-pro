import type { Cents, GroupedMetric } from '@peek/core';
import { formatMoney, formatMoneyCompact } from '@peek/core';

/**
 * App-level formatting helpers.
 *
 * These wrap the core formatters with the tenant's currency so pages never have
 * to thread it through, and give the whole dashboard one voice for numbers.
 */
const CURRENCY = 'USD';

export function money(amount: Cents, options?: { compactWhole?: boolean }): string {
  return formatMoney(amount, CURRENCY, options);
}

export function moneyCompact(amount: Cents): string {
  return formatMoneyCompact(amount, CURRENCY);
}

export function count(value: number): string {
  return value.toLocaleString('en-US');
}

export function percent(ratio: number, digits = 0): string {
  return `${(ratio * 100).toFixed(digits)}%`;
}

/** Title-cases a snake_case enum value for display. */
export function humanize(value: string): string {
  return value
    .replace(/_/g, ' ')
    .replace(/^./, (c) => c.toUpperCase());
}

export function initials(name: string): string {
  return name
    .split(' ')
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

/**
 * Adapt an analytics `GroupedMetric` to the shape `BarList` renders. The
 * reducers speak in `revenue`; the chart speaks in `value`.
 */
export function toBarItems(
  rows: GroupedMetric[],
  metric: 'revenue' | 'bookings' | 'participants' = 'revenue',
): { key: string; label: string; value: number; share: number }[] {
  return rows.map((row) => ({
    key: row.key,
    label: row.label,
    value: row[metric],
    share: row.share,
  }));
}

/** Truncate with an ellipsis at a word boundary where possible. */
export function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  const cut = value.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut}…`;
}
