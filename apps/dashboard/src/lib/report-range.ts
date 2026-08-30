import { addDays, dateKey, priorPeriod, type DateRange } from '@peek/core';

/**
 * Shared reporting window.
 *
 * Every report route accepts `?range=` and resolves it here, so the period
 * selector behaves identically across the module and a link copied from one
 * report lands on the same window in another.
 */
export const RANGE_OPTIONS = [
  { value: '7d', label: 'Last 7 days', days: 7 },
  { value: '30d', label: 'Last 30 days', days: 30 },
  { value: '90d', label: 'Last 90 days', days: 90 },
  { value: '365d', label: 'Last 12 months', days: 365 },
] as const;

export type RangeKey = (typeof RANGE_OPTIONS)[number]['value'];

export function resolveRange(input?: string): {
  key: RangeKey;
  label: string;
  days: number;
  range: DateRange;
  prior: DateRange;
} {
  const option = RANGE_OPTIONS.find((o) => o.value === input) ?? RANGE_OPTIONS[1];
  const now = new Date().toISOString();
  const range: DateRange = {
    from: dateKey(addDays(now, -(option.days - 1))),
    to: dateKey(now),
  };

  return {
    key: option.value,
    label: option.label,
    days: option.days,
    range,
    prior: priorPeriod(range),
  };
}
