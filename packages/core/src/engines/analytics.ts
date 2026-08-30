import type { Cents, ID, ISODate, ISODateTime } from '../primitives';
import type { Booking, BookingSource } from '../domain/booking';
import type { Product } from '../domain/catalog';
import type { SessionSlot } from './availability';
import { dateKey, daysBetween, eachDate } from './time';

/**
 * Reporting primitives. Every chart in the Reports module is built from these
 * pure reducers, so the same numbers can be served by the API, rendered in the
 * UI, or exported to CSV without drifting apart.
 */

export interface DateRange {
  from: ISODate;
  to: ISODate;
}

/** Revenue counts only what the operator actually keeps. */
export interface RevenueBreakdown {
  gross: Cents;
  discounts: Cents;
  refunds: Cents;
  fees: Cents;
  taxes: Cents;
  tips: Cents;
  /** Gross less discounts and refunds, excluding pass-through tax and tips. */
  net: Cents;
  bookings: number;
  participants: number;
  averageOrderValue: Cents;
}

const EMPTY_REVENUE: RevenueBreakdown = {
  gross: 0,
  discounts: 0,
  refunds: 0,
  fees: 0,
  taxes: 0,
  tips: 0,
  net: 0,
  bookings: 0,
  participants: 0,
  averageOrderValue: 0,
};

export function summarizeRevenue(bookings: Booking[]): RevenueBreakdown {
  const counted = bookings.filter((b) => b.status !== 'pending' && b.status !== 'hold');

  const totals = counted.reduce<RevenueBreakdown>(
    (acc, booking) => {
      const t = booking.totals;
      acc.gross += t.subtotal + t.addOnsTotal;
      acc.discounts += t.discountTotal;
      acc.refunds += t.refundedTotal;
      acc.fees += t.feesTotal;
      acc.taxes += t.taxTotal;
      acc.tips += t.tipTotal;
      acc.bookings += 1;
      acc.participants += booking.participants.length;
      return acc;
    },
    { ...EMPTY_REVENUE },
  );

  totals.net = totals.gross - totals.discounts - totals.refunds + totals.fees;
  totals.averageOrderValue = totals.bookings > 0 ? Math.round(totals.net / totals.bookings) : 0;
  return totals;
}

export interface TimeSeriesPoint {
  date: ISODate;
  /** Revenue booked on this date (booking date, not travel date). */
  revenue: Cents;
  bookings: number;
  participants: number;
  refunds: Cents;
}

/**
 * Daily series over a range. `basis` chooses between "when it was sold" and
 * "when it happens", which are two very different questions operators ask.
 */
export function revenueSeries(
  bookings: Booking[],
  range: DateRange,
  basis: 'booked' | 'travel' = 'booked',
): TimeSeriesPoint[] {
  const buckets = new Map<ISODate, TimeSeriesPoint>();
  for (const date of eachDate(range.from, range.to)) {
    buckets.set(date, { date, revenue: 0, bookings: 0, participants: 0, refunds: 0 });
  }

  for (const booking of bookings) {
    if (booking.status === 'pending' || booking.status === 'hold') continue;
    const key = dateKey(basis === 'booked' ? booking.createdAt : booking.startAt);
    const bucket = buckets.get(key);
    if (!bucket) continue;

    const t = booking.totals;
    bucket.revenue += t.subtotal + t.addOnsTotal - t.discountTotal;
    bucket.refunds += t.refundedTotal;
    bucket.bookings += 1;
    bucket.participants += booking.participants.length;
  }

  return [...buckets.values()];
}

export interface GroupedMetric {
  key: string;
  label: string;
  revenue: Cents;
  bookings: number;
  participants: number;
  /** Share of total revenue, 0–1. */
  share: number;
}

export function groupBy(
  bookings: Booking[],
  keyOf: (booking: Booking) => { key: string; label: string } | null,
): GroupedMetric[] {
  const map = new Map<string, GroupedMetric>();

  for (const booking of bookings) {
    if (booking.status === 'pending' || booking.status === 'hold') continue;
    const resolved = keyOf(booking);
    if (!resolved) continue;

    const existing = map.get(resolved.key) ?? {
      key: resolved.key,
      label: resolved.label,
      revenue: 0,
      bookings: 0,
      participants: 0,
      share: 0,
    };

    const t = booking.totals;
    existing.revenue += t.subtotal + t.addOnsTotal - t.discountTotal - t.refundedTotal;
    existing.bookings += 1;
    existing.participants += booking.participants.length;
    map.set(resolved.key, existing);
  }

  const rows = [...map.values()].sort((a, b) => b.revenue - a.revenue);
  const total = rows.reduce((sum, r) => sum + r.revenue, 0);
  for (const row of rows) row.share = total > 0 ? row.revenue / total : 0;
  return rows;
}

export function revenueByProduct(bookings: Booking[], products: Map<ID, Product>): GroupedMetric[] {
  // A booking may span products, so split it across the items it contains.
  const map = new Map<string, GroupedMetric>();

  for (const booking of bookings) {
    if (booking.status === 'pending' || booking.status === 'hold') continue;
    for (const item of booking.items) {
      if (item.status !== 'active') continue;
      const product = products.get(item.productId);
      const key = item.productId;
      const existing = map.get(key) ?? {
        key,
        label: product?.name ?? item.productName,
        revenue: 0,
        bookings: 0,
        participants: 0,
        share: 0,
      };
      existing.revenue += item.subtotal + item.addOns.reduce((s, a) => s + a.total, 0);
      existing.bookings += 1;
      existing.participants += item.lines.reduce(
        (s, l) => s + (l.unitType === 'person' ? l.quantity : 0),
        0,
      );
      map.set(key, existing);
    }
  }

  const rows = [...map.values()].sort((a, b) => b.revenue - a.revenue);
  const total = rows.reduce((sum, r) => sum + r.revenue, 0);
  for (const row of rows) row.share = total > 0 ? row.revenue / total : 0;
  return rows;
}

export const SOURCE_LABELS: Record<BookingSource, string> = {
  online: 'Direct online',
  pos: 'Point of sale',
  back_office: 'Back office',
  phone: 'Phone',
  ota: 'OTA / reseller',
  affiliate: 'Affiliate',
  api: 'API',
  kiosk: 'Kiosk',
  agent: 'AI agent',
};

export function revenueBySource(bookings: Booking[]): GroupedMetric[] {
  return groupBy(bookings, (b) => ({ key: b.source, label: SOURCE_LABELS[b.source] }));
}

/* ------------------------------------------------------------------ *
 * Operational metrics
 * ------------------------------------------------------------------ */

export interface UtilizationRow {
  key: string;
  label: string;
  capacity: number;
  booked: number;
  /** 0–1. */
  utilization: number;
  sessions: number;
  soldOutSessions: number;
}

export function utilizationByProduct(
  slots: SessionSlot[],
  products: Map<ID, Product>,
): UtilizationRow[] {
  const map = new Map<string, UtilizationRow>();

  for (const slot of slots) {
    if (slot.status === 'cancelled' || slot.status === 'blocked') continue;
    const product = products.get(slot.productId);
    const row = map.get(slot.productId) ?? {
      key: slot.productId,
      label: product?.name ?? slot.productId,
      capacity: 0,
      booked: 0,
      utilization: 0,
      sessions: 0,
      soldOutSessions: 0,
    };
    row.capacity += slot.capacity;
    row.booked += slot.booked;
    row.sessions += 1;
    if (slot.remaining === 0) row.soldOutSessions += 1;
    map.set(slot.productId, row);
  }

  const rows = [...map.values()];
  for (const row of rows) {
    row.utilization = row.capacity > 0 ? row.booked / row.capacity : 0;
  }
  return rows.sort((a, b) => b.utilization - a.utilization);
}

export interface FunnelStage {
  key: string;
  label: string;
  count: number;
  /** Conversion from the previous stage, 0–1. */
  conversion: number;
}

export function conversionFunnel(input: {
  sessionsStarted: number;
  cartsCreated: number;
  checkoutsStarted: number;
  bookingsCompleted: number;
}): FunnelStage[] {
  const stages = [
    { key: 'visits', label: 'Booking flow visits', count: input.sessionsStarted },
    { key: 'carts', label: 'Cart created', count: input.cartsCreated },
    { key: 'checkout', label: 'Checkout started', count: input.checkoutsStarted },
    { key: 'booked', label: 'Booking completed', count: input.bookingsCompleted },
  ];

  return stages.map((stage, index) => ({
    ...stage,
    conversion:
      index === 0
        ? 1
        : stages[index - 1].count > 0
          ? stage.count / stages[index - 1].count
          : 0,
  }));
}

/**
 * Pacing: how this period's bookings-on-the-books compare with the same point
 * in the prior period. This is the number that tells an operator whether the
 * season is ahead or behind, well before the revenue lands.
 */
export interface PacingPoint {
  daysOut: number;
  current: Cents;
  prior: Cents;
  /** current / prior, or null when there is no prior comparison. */
  index: number | null;
}

export function pacingCurve(
  currentBookings: Booking[],
  priorBookings: Booking[],
  travelWindow: DateRange,
  maxDaysOut = 60,
): PacingPoint[] {
  const bucket = (bookings: Booking[]) => {
    const out = new Array<number>(maxDaysOut + 1).fill(0);
    for (const b of bookings) {
      const travelDate = dateKey(b.startAt);
      if (travelDate < travelWindow.from || travelDate > travelWindow.to) continue;
      const out_ = Math.round(daysBetween(b.createdAt, b.startAt));
      const idx = Math.min(maxDaysOut, Math.max(0, out_));
      out[idx] += b.totals.subtotal + b.totals.addOnsTotal - b.totals.discountTotal;
    }
    // Cumulative from the far end inwards: "revenue on the books N days out".
    for (let i = out.length - 2; i >= 0; i -= 1) out[i] += out[i + 1];
    return out;
  };

  const current = bucket(currentBookings);
  const prior = bucket(priorBookings);

  return current.map((value, daysOut) => ({
    daysOut,
    current: value,
    prior: prior[daysOut],
    index: prior[daysOut] > 0 ? value / prior[daysOut] : null,
  }));
}

export interface KpiDelta {
  value: number;
  previous: number;
  /** Signed relative change; null when there is no baseline. */
  change: number | null;
  direction: 'up' | 'down' | 'flat';
}

export function delta(value: number, previous: number): KpiDelta {
  if (previous === 0) {
    return { value, previous, change: null, direction: value > 0 ? 'up' : 'flat' };
  }
  const change = (value - previous) / Math.abs(previous);
  return {
    value,
    previous,
    change,
    direction: Math.abs(change) < 0.001 ? 'flat' : change > 0 ? 'up' : 'down',
  };
}

/** Shift a range back by its own length, for period-over-period comparisons. */
export function priorPeriod(range: DateRange): DateRange {
  const from = new Date(`${range.from}T00:00:00Z`).getTime();
  const to = new Date(`${range.to}T00:00:00Z`).getTime();
  const span = to - from + 86_400_000;
  return {
    from: dateKey(new Date(from - span)),
    to: dateKey(new Date(to - span)),
  };
}

export function filterByRange(
  bookings: Booking[],
  range: DateRange,
  basis: 'booked' | 'travel' = 'booked',
): Booking[] {
  return bookings.filter((b) => {
    const key = dateKey(basis === 'booked' ? b.createdAt : b.startAt);
    return key >= range.from && key <= range.to;
  });
}
