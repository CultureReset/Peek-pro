/**
 * Shared primitive types used across every domain module.
 *
 * Money is always stored as an integer number of minor units (cents) to avoid
 * float drift; the currency lives on the organization, so amounts inside a
 * single tenant are always directly comparable.
 */

export type ID = string;

/** Integer minor units, e.g. 12345 === $123.45 */
export type Cents = number;

/** ISO-8601 instant, e.g. "2026-08-30T17:30:00.000Z" */
export type ISODateTime = string;

/** Calendar date with no timezone, e.g. "2026-08-30" */
export type ISODate = string;

/** Wall-clock time of day, e.g. "09:30" */
export type TimeOfDay = string;

/** IANA timezone, e.g. "America/Los_Angeles" */
export type Timezone = string;

export type CurrencyCode = 'USD' | 'CAD' | 'EUR' | 'GBP' | 'AUD' | 'NZD' | 'MXN';

export interface Money {
  amount: Cents;
  currency: CurrencyCode;
}

/** Half-open interval [start, end). */
export interface Interval {
  start: ISODateTime;
  end: ISODateTime;
}

/** Day of week, 0 = Sunday, matching `Date.prototype.getDay()`. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const WEEKDAYS: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6];

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  0: 'Sun',
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
};

/** Every persisted record carries provenance so the audit log can be rebuilt. */
export interface Timestamped {
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

/** Rows scoped to a tenant. Every query in the data layer filters on this. */
export interface TenantScoped {
  orgId: ID;
}

export interface Address {
  line1: string;
  line2?: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  lat?: number;
  lng?: number;
}

export interface ContactInfo {
  email?: string;
  phone?: string;
}

/** Generic paged result returned by every repository `list` method. */
export interface Page<T> {
  items: T[];
  total: number;
  offset: number;
  limit: number;
}

export interface SortSpec<TField extends string = string> {
  field: TField;
  direction: 'asc' | 'desc';
}
