import type { Cents, ID, ISODateTime } from '../primitives';
import type { Policy, PolicyWindow } from '../domain/org';
import type {
  Booking,
  BookingStatus,
  CancellationReason,
  PaymentStatus,
} from '../domain/booking';
import { hoursBetween } from './time';

/**
 * Legal transitions for a booking. Encoding this as data rather than scattered
 * `if` statements is what lets the UI grey out impossible actions and the API
 * reject them with one shared check.
 */
export const BOOKING_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  pending: ['confirmed', 'cancelled', 'hold'],
  hold: ['confirmed', 'cancelled', 'pending'],
  confirmed: ['checked_in', 'cancelled', 'no_show', 'completed'],
  checked_in: ['in_progress', 'completed', 'cancelled'],
  in_progress: ['completed', 'cancelled'],
  completed: [],
  no_show: ['completed', 'cancelled'],
  cancelled: [],
};

export function canTransition(from: BookingStatus, to: BookingStatus): boolean {
  return BOOKING_TRANSITIONS[from]?.includes(to) ?? false;
}

export type BookingAction =
  | 'check_in'
  | 'undo_check_in'
  | 'start'
  | 'complete'
  | 'cancel'
  | 'reschedule'
  | 'mark_no_show'
  | 'refund'
  | 'charge_balance'
  | 'issue_store_credit'
  | 'resend_confirmation'
  | 'request_waiver'
  | 'assign_resources'
  | 'release_deposit'
  | 'charge_deposit'
  | 'add_note'
  | 'message_guest'
  | 'request_tip';

export interface ActionAvailability {
  action: BookingAction;
  enabled: boolean;
  /** Shown as a tooltip when disabled, so the operator knows why. */
  reason?: string;
  /** Actions that move money or cancel need a confirm step. */
  destructive?: boolean;
}

/**
 * Which actions the booking detail view should offer right now. Computed from
 * status, payment state and time rather than hardcoded per screen.
 */
export function availableActions(booking: Booking, now: ISODateTime): ActionAvailability[] {
  const started = new Date(booking.startAt).getTime() <= new Date(now).getTime();
  const terminal = booking.status === 'cancelled' || booking.status === 'completed';

  const actions: ActionAvailability[] = [
    {
      action: 'check_in',
      enabled: booking.status === 'confirmed',
      reason:
        booking.status === 'checked_in'
          ? 'Already checked in'
          : booking.status !== 'confirmed'
            ? `Cannot check in a ${booking.status.replace('_', ' ')} booking`
            : undefined,
    },
    {
      action: 'undo_check_in',
      enabled: booking.status === 'checked_in',
      reason: booking.status !== 'checked_in' ? 'Booking is not checked in' : undefined,
    },
    {
      action: 'start',
      enabled: booking.status === 'checked_in',
    },
    {
      action: 'complete',
      enabled: ['checked_in', 'in_progress', 'confirmed'].includes(booking.status) && started,
      reason: !started ? 'Cannot complete before the start time' : undefined,
    },
    {
      action: 'mark_no_show',
      enabled: booking.status === 'confirmed' && started,
      reason: !started ? 'Only after the start time' : undefined,
    },
    {
      action: 'cancel',
      enabled: !terminal,
      destructive: true,
      reason: terminal ? `Booking is already ${booking.status}` : undefined,
    },
    {
      action: 'reschedule',
      enabled: !terminal,
      reason: terminal ? `Booking is already ${booking.status}` : undefined,
    },
    {
      action: 'refund',
      enabled: booking.totals.paidTotal > booking.totals.refundedTotal,
      destructive: true,
      reason:
        booking.totals.paidTotal === 0 ? 'Nothing has been paid yet' : undefined,
    },
    {
      action: 'charge_balance',
      enabled: booking.totals.balanceDue > 0 && !terminal,
      reason: booking.totals.balanceDue === 0 ? 'No balance outstanding' : undefined,
    },
    { action: 'issue_store_credit', enabled: booking.totals.paidTotal > 0 },
    { action: 'resend_confirmation', enabled: booking.status !== 'cancelled' },
    {
      action: 'request_waiver',
      enabled: booking.waiverStatus === 'pending' || booking.waiverStatus === 'partial',
      reason:
        booking.waiverStatus === 'complete'
          ? 'All waivers signed'
          : booking.waiverStatus === 'not_required'
            ? 'No waiver required for this product'
            : undefined,
    },
    { action: 'assign_resources', enabled: !terminal },
    {
      action: 'release_deposit',
      enabled: booking.totals.depositTotal > 0 && booking.status === 'completed',
      reason: booking.totals.depositTotal === 0 ? 'No deposit on this booking' : undefined,
    },
    {
      action: 'charge_deposit',
      enabled: booking.totals.depositTotal > 0 && ['completed', 'in_progress'].includes(booking.status),
      destructive: true,
      reason: booking.totals.depositTotal === 0 ? 'No deposit on this booking' : undefined,
    },
    { action: 'add_note', enabled: true },
    { action: 'message_guest', enabled: true },
    {
      action: 'request_tip',
      enabled: booking.status === 'completed' && booking.totals.tipTotal === 0,
      reason: booking.totals.tipTotal > 0 ? 'A tip has already been left' : undefined,
    },
  ];

  return actions;
}

/* ------------------------------------------------------------------ *
 * Cancellation quoting
 * ------------------------------------------------------------------ */

export interface CancellationQuote {
  /** The policy window that matched, if any. */
  window?: PolicyWindow;
  hoursUntilStart: number;
  /** Cash back to the guest. */
  refundAmount: Cents;
  /** Offered instead of cash when the policy prefers credit. */
  storeCreditAmount: Cents;
  /** Kept by the operator. */
  feeRetained: Cents;
  nonRefundable: Cents;
  /** True when Peek Protect makes the guest whole at no operator cost. */
  coveredByProtection: boolean;
  explanation: string;
}

/**
 * Quote a cancellation without performing it. The booking detail view shows
 * this before the operator confirms, so there are no surprises.
 */
export function quoteCancellation(
  booking: Booking,
  policy: Policy,
  now: ISODateTime,
  options: { reason?: CancellationReason; override?: { refund?: Cents; asCredit?: boolean } } = {},
): CancellationQuote {
  const hoursUntilStart = hoursBetween(now, booking.startAt);
  const paid = booking.totals.paidTotal - booking.totals.refundedTotal;

  // Operator-initiated cancellations (weather, equipment) always refund in full;
  // the guest is not penalised for the operator's call.
  const operatorFault =
    options.reason === 'weather' ||
    options.reason === 'operator_cancelled' ||
    options.reason === 'insufficient_participants' ||
    options.reason === 'equipment_issue';

  if (operatorFault) {
    return {
      hoursUntilStart,
      refundAmount: policy.preferStoreCredit ? 0 : paid,
      storeCreditAmount: policy.preferStoreCredit ? paid : 0,
      feeRetained: 0,
      nonRefundable: 0,
      coveredByProtection: false,
      explanation: 'Operator-initiated cancellation — refunded in full, no fee retained.',
    };
  }

  // Peek Protect: the guest is made whole by the protection product and the
  // operator keeps the revenue.
  if (booking.protection?.purchased) {
    return {
      hoursUntilStart,
      refundAmount: paid,
      storeCreditAmount: 0,
      feeRetained: 0,
      nonRefundable: 0,
      coveredByProtection: true,
      explanation:
        'Covered by Peek Protect — the guest is refunded in full and you keep 100% of the revenue.',
    };
  }

  const window = matchWindow(policy.cancellationWindows, hoursUntilStart);

  if (!window) {
    return {
      hoursUntilStart,
      refundAmount: 0,
      storeCreditAmount: 0,
      feeRetained: paid,
      nonRefundable: paid,
      coveredByProtection: false,
      explanation: `Outside every refund window (${hoursUntilStart.toFixed(1)}h before start) — non-refundable.`,
    };
  }

  const gross = Math.round((paid * window.refundPercent) / 100);
  const afterFee = Math.max(0, gross - window.fee);

  const asCredit = options.override?.asCredit ?? policy.preferStoreCredit;
  const amount = options.override?.refund ?? afterFee;

  return {
    window,
    hoursUntilStart,
    refundAmount: asCredit ? 0 : amount,
    storeCreditAmount: asCredit ? amount : 0,
    feeRetained: paid - amount,
    nonRefundable: paid - gross,
    coveredByProtection: false,
    explanation: `${window.label}: ${window.refundPercent}% refundable${
      window.fee > 0 ? `, less a ${(window.fee / 100).toFixed(2)} cancellation fee` : ''
    }.${asCredit ? ' Issued as store credit.' : ''}`,
  };
}

export interface RescheduleQuote {
  allowed: boolean;
  fee: Cents;
  hoursUntilStart: number;
  reason?: string;
  /** Difference in price between the old and new slot, positive means owed. */
  priceDifference: Cents;
}

export function quoteReschedule(
  booking: Booking,
  policy: Policy,
  now: ISODateTime,
  newPriceTotal?: Cents,
): RescheduleQuote {
  const hoursUntilStart = hoursBetween(now, booking.startAt);
  const window = matchWindow(policy.rescheduleWindows, hoursUntilStart);
  const priceDifference =
    newPriceTotal != null ? newPriceTotal - booking.totals.grandTotal : 0;

  if (booking.status === 'cancelled' || booking.status === 'completed') {
    return {
      allowed: false,
      fee: 0,
      hoursUntilStart,
      reason: `Cannot reschedule a ${booking.status} booking.`,
      priceDifference: 0,
    };
  }

  if (!window) {
    return {
      allowed: false,
      fee: policy.rescheduleFee,
      hoursUntilStart,
      reason: 'Outside the reschedule window for this policy.',
      priceDifference,
    };
  }

  return {
    allowed: true,
    fee: window.fee || policy.rescheduleFee,
    hoursUntilStart,
    priceDifference,
  };
}

/** Windows are ordered largest-first; the first one we are still inside wins. */
function matchWindow(windows: PolicyWindow[], hoursUntilStart: number): PolicyWindow | undefined {
  return [...windows]
    .sort((a, b) => b.hoursBefore - a.hoursBefore)
    .find((w) => hoursUntilStart >= w.hoursBefore);
}

/** Derive payment status from the money actually moved. */
export function derivePaymentStatus(
  grandTotal: Cents,
  paid: Cents,
  refunded: Cents,
  depositPaid = false,
): PaymentStatus {
  if (refunded > 0 && refunded >= paid) return 'refunded';
  if (refunded > 0) return 'partially_refunded';
  if (paid <= 0) return 'unpaid';
  if (paid >= grandTotal) return 'paid';
  if (depositPaid) return 'deposit_paid';
  return 'partially_paid';
}

/** Short human label used in list views and badges. */
export function statusLabel(status: BookingStatus): string {
  const labels: Record<BookingStatus, string> = {
    pending: 'Pending',
    hold: 'On hold',
    confirmed: 'Confirmed',
    checked_in: 'Checked in',
    in_progress: 'Out now',
    completed: 'Completed',
    no_show: 'No show',
    cancelled: 'Cancelled',
  };
  return labels[status];
}

export function paymentStatusLabel(status: PaymentStatus): string {
  const labels: Record<PaymentStatus, string> = {
    unpaid: 'Unpaid',
    deposit_paid: 'Deposit paid',
    partially_paid: 'Part paid',
    paid: 'Paid',
    refunded: 'Refunded',
    partially_refunded: 'Part refunded',
    disputed: 'Disputed',
  };
  return labels[status];
}

/** Generate a guest-facing booking reference. */
export function generateBookingCode(seed: number): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let n = Math.abs(Math.floor(seed));
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += alphabet[n % alphabet.length];
    n = Math.floor(n / alphabet.length) + 7;
  }
  return `BK-${out}`;
}
