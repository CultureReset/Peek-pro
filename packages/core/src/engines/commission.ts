import type { Affiliate, CommissionSpec } from '../domain/marketing';
import type { Booking } from '../domain/booking';
import type { Cents, ID, ISODate } from '../primitives';

/**
 * Commission.
 *
 * Small, and worth having in one place because every stakeholder computes it
 * differently and only one of them can be right: the operator's Affiliate Hub,
 * the partner's own portal, the payout statement and the margin column in
 * Reports. When those four disagree, the partner is the one who notices, and
 * the conversation is expensive.
 *
 * The two fields that decide the number are `basis` and `kind`, and both are
 * easy to get wrong in opposite directions:
 *
 * - **gross vs net.** Gross pays commission on taxes and fees the operator
 *   never keeps. A 20% partner on a $100 booking with $9 tax and a $5 service
 *   fee earns $22.80 on gross and $20.00 on net — and the operator is out of
 *   pocket on the difference, forever, quietly.
 * - **tiered.** A tier is the rate for *reaching* that volume, not a retroactive
 *   re-rate of everything below it. Applying it retroactively is a different
 *   contract and a much more expensive one.
 */

export interface CommissionLine {
  bookingId: ID;
  bookingCode: string;
  /** What the commission was calculated against, after the basis is applied. */
  commissionable: Cents;
  rateDescription: string;
  amount: Cents;
  /** Commission is only owed once the booking is actually going to happen. */
  status: 'accrued' | 'pending' | 'void';
  reason?: string;
}

/**
 * The amount a booking earns commission on.
 *
 * `net` strips tax, fees and the security deposit. The deposit is the one
 * people forget: it is an authorization the guest gets back, so paying
 * commission on it means paying out real money against money that was never
 * revenue.
 */
export function commissionableAmount(booking: Booking, basis: CommissionSpec['basis']): Cents {
  if (basis === 'gross') {
    // Even "gross" excludes the deposit — it is not a sale under any reading.
    return Math.max(0, booking.totals.grandTotal - booking.totals.depositTotal);
  }

  return Math.max(
    0,
    booking.totals.subtotal + booking.totals.addOnsTotal - booking.totals.discountTotal,
  );
}

/** The rate that applies at a given lifetime booking count. */
export function rateForVolume(spec: CommissionSpec, bookingsToDate: number): number {
  if (spec.kind !== 'tiered' || !spec.tiers || spec.tiers.length === 0) return spec.value;

  // Highest threshold the partner has actually reached. Ascending order is not
  // guaranteed by the type, so sort rather than trust the array.
  const reached = [...spec.tiers]
    .sort((a, b) => a.minBookings - b.minBookings)
    .filter((tier) => bookingsToDate >= tier.minBookings);

  return reached.length > 0 ? reached[reached.length - 1]!.value : spec.value;
}

export function describeCommission(spec: CommissionSpec, bookingsToDate = 0): string {
  const rate = rateForVolume(spec, bookingsToDate);
  const basis = spec.basis === 'gross' ? 'of the total' : 'of the ticket price';

  switch (spec.kind) {
    case 'percent':
      return `${(rate / 100).toFixed(rate % 100 === 0 ? 0 : 2)}% ${basis}`;
    case 'fixed_per_booking':
      return `${formatMinor(rate)} per booking`;
    case 'fixed_per_participant':
      return `${formatMinor(rate)} per guest`;
    case 'tiered':
      return `${(rate / 100).toFixed(rate % 100 === 0 ? 0 : 2)}% ${basis} at ${bookingsToDate} bookings`;
  }
}

/** Minor units to a plain decimal — this module has no currency context. */
function formatMinor(value: number): string {
  return (value / 100).toFixed(2);
}

/**
 * Commission on one booking.
 *
 * A cancelled or no-show booking is voided rather than omitted, so a partner
 * looking at their statement can see the booking they remember making and why
 * it did not pay, instead of concluding the tracking lost it.
 */
export function commissionForBooking(
  affiliate: Affiliate,
  booking: Booking,
  bookingsToDate = affiliate.stats.bookings,
): CommissionLine {
  const base: Omit<CommissionLine, 'amount' | 'status' | 'reason'> = {
    bookingId: booking.id,
    bookingCode: booking.code,
    commissionable: commissionableAmount(booking, affiliate.commission.basis),
    rateDescription: describeCommission(affiliate.commission, bookingsToDate),
  };

  if (booking.status === 'cancelled' || booking.status === 'no_show') {
    return {
      ...base,
      amount: 0,
      status: 'void',
      reason: booking.status === 'cancelled' ? 'Booking cancelled' : 'Guest did not show',
    };
  }

  // Product restrictions apply per booking, not per partner: a partner may be
  // restricted to two products and still send traffic to a third.
  if (affiliate.productIds.length > 0) {
    const eligible = booking.items.some((item) => affiliate.productIds.includes(item.productId));
    if (!eligible) {
      return {
        ...base,
        amount: 0,
        status: 'void',
        reason: 'Product is not in this partner’s agreement',
      };
    }
  }

  const rate = rateForVolume(affiliate.commission, bookingsToDate);
  let amount: Cents;

  switch (affiliate.commission.kind) {
    case 'percent':
    case 'tiered':
      amount = Math.round((base.commissionable * rate) / 10_000);
      break;
    case 'fixed_per_booking':
      amount = rate;
      break;
    case 'fixed_per_participant':
      amount = rate * Math.max(1, booking.participants.length);
      break;
  }

  // Commission can never exceed what the operator actually took, whatever the
  // agreement says — a fixed fee on a heavily discounted booking otherwise
  // pays out more than the sale brought in.
  const capped = Math.min(amount, base.commissionable);

  return {
    ...base,
    amount: capped,
    // Owed only once the trip has happened; before that it can still be cancelled.
    status: booking.status === 'completed' ? 'accrued' : 'pending',
    reason:
      capped < amount
        ? `Capped at the booking value — the agreement would have paid ${formatMinor(amount)}`
        : undefined,
  };
}

export interface CommissionStatement {
  affiliateId: ID;
  from: ISODate;
  to: ISODate;
  lines: CommissionLine[];
  /** Trips that have happened — this is what is actually payable. */
  accrued: Cents;
  /** Booked but not yet travelled; still cancellable. */
  pending: Cents;
  voided: Cents;
  bookingCount: number;
  grossRevenue: Cents;
  conversionRate: number;
}

/**
 * A partner's statement for a period.
 *
 * `accrued` and `pending` are kept apart rather than summed because they mean
 * different things to both sides: one is a payable, the other is a forecast
 * that a cancellation can erase. A single "earned" figure is the number that
 * causes the argument.
 */
export function buildStatement(
  affiliate: Affiliate,
  bookings: Booking[],
  range: { from: ISODate; to: ISODate },
): CommissionStatement {
  const inRange = bookings
    .filter((booking) => {
      const day = booking.createdAt.slice(0, 10);
      return day >= range.from && day <= range.to;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  // Volume for tiering counts from the partner's lifetime total, not the
  // window — a tier reached last season does not reset in January.
  const lifetimeBefore = Math.max(0, affiliate.stats.bookings - inRange.length);

  const lines = inRange.map((booking, index) =>
    commissionForBooking(affiliate, booking, lifetimeBefore + index + 1),
  );

  const sumWhere = (status: CommissionLine['status']) =>
    lines.filter((line) => line.status === status).reduce((sum, line) => sum + line.amount, 0);

  const counted = lines.filter((line) => line.status !== 'void');

  return {
    affiliateId: affiliate.id,
    from: range.from,
    to: range.to,
    lines,
    accrued: sumWhere('accrued'),
    pending: sumWhere('pending'),
    voided: lines.filter((line) => line.status === 'void').length,
    bookingCount: counted.length,
    grossRevenue: counted.reduce((sum, line) => sum + line.commissionable, 0),
    conversionRate: affiliate.stats.clicks > 0 ? counted.length / affiliate.stats.clicks : 0,
  };
}

/**
 * A tracking link.
 *
 * The ref code goes in the path rather than a query parameter so it survives
 * the link being pasted into a booking widget, a QR code, or a hotel's own CMS
 * — all three routinely strip query strings.
 */
export function trackingLink(
  baseUrl: string,
  refCode: string,
  options: { productSlug?: string; campaign?: string } = {},
): string {
  const path = options.productSlug ? `/book/${options.productSlug}` : '/book';
  const url = `${baseUrl.replace(/\/$/, '')}${path}?ref=${encodeURIComponent(refCode)}`;
  return options.campaign ? `${url}&c=${encodeURIComponent(options.campaign)}` : url;
}
