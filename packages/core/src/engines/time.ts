import type { ISODate, ISODateTime, TimeOfDay, Weekday } from '../primitives';

/**
 * Deliberately dependency-free date helpers.
 *
 * Everything the engines do is UTC-instant arithmetic plus calendar-date string
 * manipulation, so the domain layer stays portable between the server, the
 * browser and tests without pulling in a date library.
 */

export const MINUTE_MS = 60_000;
export const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;

export function toDate(value: ISODateTime | Date | number): Date {
  return value instanceof Date ? value : new Date(value);
}

export function iso(value: Date | number): ISODateTime {
  return new Date(value).toISOString();
}

/** `2026-08-30` from an instant. */
export function dateKey(value: ISODateTime | Date | number): ISODate {
  return toDate(value).toISOString().slice(0, 10);
}

/** `14:30` from an instant. */
export function timeKey(value: ISODateTime | Date | number): TimeOfDay {
  return toDate(value).toISOString().slice(11, 16);
}

export function weekdayOf(value: ISODateTime | ISODate | Date): Weekday {
  const d = typeof value === 'string' && value.length === 10 ? new Date(`${value}T00:00:00Z`) : toDate(value as ISODateTime);
  return d.getUTCDay() as Weekday;
}

export function addMinutes(value: ISODateTime | Date, minutes: number): ISODateTime {
  return iso(toDate(value).getTime() + minutes * MINUTE_MS);
}

export function addDays(value: ISODateTime | Date, days: number): ISODateTime {
  return iso(toDate(value).getTime() + days * DAY_MS);
}

export function addDaysToDate(value: ISODate, days: number): ISODate {
  return dateKey(new Date(`${value}T00:00:00Z`).getTime() + days * DAY_MS);
}

/** Combine a calendar date and a wall-clock time into an instant. */
export function combine(date: ISODate, time: TimeOfDay): ISODateTime {
  return `${date}T${time.length === 5 ? `${time}:00` : time}.000Z`;
}

export function startOfDay(value: ISODateTime | Date): ISODateTime {
  return `${dateKey(value)}T00:00:00.000Z`;
}

export function endOfDay(value: ISODateTime | Date): ISODateTime {
  return `${dateKey(value)}T23:59:59.999Z`;
}

/** Monday-based week start, matching how operators read a schedule. */
export function startOfWeek(value: ISODateTime | Date): ISODateTime {
  const d = toDate(value);
  const day = d.getUTCDay();
  const diff = day === 0 ? 6 : day - 1;
  return startOfDay(iso(d.getTime() - diff * DAY_MS));
}

export function startOfMonth(value: ISODateTime | Date): ISODateTime {
  const d = toDate(value);
  return `${d.toISOString().slice(0, 7)}-01T00:00:00.000Z`;
}

export function endOfMonth(value: ISODateTime | Date): ISODateTime {
  const d = toDate(value);
  const next = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  return iso(next.getTime() - 1);
}

export function minutesBetween(a: ISODateTime | Date, b: ISODateTime | Date): number {
  return Math.round((toDate(b).getTime() - toDate(a).getTime()) / MINUTE_MS);
}

export function hoursBetween(a: ISODateTime | Date, b: ISODateTime | Date): number {
  return (toDate(b).getTime() - toDate(a).getTime()) / HOUR_MS;
}

export function daysBetween(a: ISODateTime | Date, b: ISODateTime | Date): number {
  return (toDate(b).getTime() - toDate(a).getTime()) / DAY_MS;
}

/** Calendar days a rental spans, minimum 1. Used by per-day pricing. */
export function billableDays(start: ISODateTime, end: ISODateTime): number {
  const spanMinutes = minutesBetween(start, end);
  return Math.max(1, Math.ceil(spanMinutes / (24 * 60)));
}

/** Half-open overlap test — the basis of every capacity and resource check. */
export function overlaps(
  aStart: ISODateTime,
  aEnd: ISODateTime,
  bStart: ISODateTime,
  bEnd: ISODateTime,
): boolean {
  return toDate(aStart).getTime() < toDate(bEnd).getTime() &&
    toDate(bStart).getTime() < toDate(aEnd).getTime();
}

export function isWithin(
  value: ISODateTime,
  start: ISODateTime,
  end: ISODateTime,
): boolean {
  const t = toDate(value).getTime();
  return t >= toDate(start).getTime() && t < toDate(end).getTime();
}

/** Inclusive list of calendar dates between two dates. */
export function eachDate(start: ISODate, end: ISODate): ISODate[] {
  const out: ISODate[] = [];
  let cursor = start;
  let guard = 0;
  while (cursor <= end && guard < 1000) {
    out.push(cursor);
    cursor = addDaysToDate(cursor, 1);
    guard += 1;
  }
  return out;
}

/** `09:30` → 570. */
export function timeToMinutes(time: TimeOfDay): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function minutesToTime(total: number): TimeOfDay {
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/* ------------------------------------------------------------------ *
 * Presentation helpers
 * ------------------------------------------------------------------ */

export function formatTime(value: ISODateTime, timezone = 'UTC'): string {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: timezone,
  }).format(toDate(value));
}

export function formatDate(value: ISODateTime | ISODate, timezone = 'UTC'): string {
  const d = typeof value === 'string' && value.length === 10 ? new Date(`${value}T12:00:00Z`) : toDate(value as ISODateTime);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: timezone,
  }).format(d);
}

export function formatDateShort(value: ISODateTime | ISODate, timezone = 'UTC'): string {
  const d = typeof value === 'string' && value.length === 10 ? new Date(`${value}T12:00:00Z`) : toDate(value as ISODateTime);
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: timezone,
  }).format(d);
}

export function formatDateTime(value: ISODateTime, timezone = 'UTC'): string {
  return `${formatDate(value, timezone)} · ${formatTime(value, timezone)}`;
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  const parts: string[] = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (mins) parts.push(`${mins}m`);
  return parts.join(' ');
}

/** "in 2 hours" / "3 days ago", relative to `now`. */
export function formatRelative(value: ISODateTime, now: ISODateTime = iso(Date.now())): string {
  const diffMs = toDate(value).getTime() - toDate(now).getTime();
  const formatter = new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' });
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 365 * DAY_MS],
    ['month', 30 * DAY_MS],
    ['day', DAY_MS],
    ['hour', HOUR_MS],
    ['minute', MINUTE_MS],
  ];
  for (const [unit, ms] of units) {
    if (Math.abs(diffMs) >= ms) {
      return formatter.format(Math.round(diffMs / ms), unit);
    }
  }
  return 'just now';
}
