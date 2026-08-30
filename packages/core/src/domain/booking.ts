import type {
  Cents,
  ID,
  ISODate,
  ISODateTime,
  TenantScoped,
  Timestamped,
} from '../primitives';
import type { ParticipantType } from './catalog';

/**
 * Booking lifecycle. `pending` covers unfinished carts that the Abandoned
 * Bookings module later chases; `hold` is an operator-placed provisional
 * reservation that expires automatically.
 */
export type BookingStatus =
  | 'pending'
  | 'hold'
  | 'confirmed'
  | 'checked_in'
  | 'in_progress'
  | 'completed'
  | 'no_show'
  | 'cancelled';

export type PaymentStatus =
  | 'unpaid'
  | 'deposit_paid'
  | 'partially_paid'
  | 'paid'
  | 'refunded'
  | 'partially_refunded'
  | 'disputed';

/** Where the booking came from — drives the channel mix report and commissions. */
export type BookingSource =
  | 'online'
  | 'pos'
  | 'back_office'
  | 'phone'
  | 'ota'
  | 'affiliate'
  | 'api'
  | 'kiosk'
  | 'agent';

/**
 * The central transactional record. One booking may span several products and
 * dates (a family renting bikes Saturday and kayaks Sunday), which is why
 * scheduling lives on the items rather than the booking itself.
 */
export interface Booking extends TenantScoped, Timestamped {
  id: ID;
  /** Human reference shown to guests, e.g. "BK-8F3K2A". */
  code: string;
  customerId: ID;
  locationId: ID;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  source: BookingSource;
  /** Set when `source` is `ota` or `affiliate`. */
  channelId?: ID;
  affiliateId?: ID;
  externalRef?: string;

  items: BookingItem[];
  participants: Participant[];
  totals: BookingTotals;

  /** Denormalized for list views and calendar rendering — the earliest item start. */
  startAt: ISODateTime;
  endAt: ISODateTime;

  currency: string;
  promoCodeId?: ID;
  giftCardIds: ID[];
  storeCreditApplied: Cents;

  /** Peek Protect: guest-paid booking protection. */
  protection?: BookingProtection;

  notes: BookingNote[];
  /** Answers to product-level custom questions. */
  customFields: Record<string, string | number | boolean>;

  waiverStatus: 'not_required' | 'pending' | 'partial' | 'complete';
  checkInAt?: ISODateTime;
  checkedInByUserId?: ID;
  completedAt?: ISODateTime;
  cancellation?: Cancellation;
  rescheduleHistory: RescheduleRecord[];

  createdByUserId?: ID;
  /** Marketing attribution captured at cart creation. */
  attribution?: Attribution;
}

export interface BookingItem {
  id: ID;
  productId: ID;
  productName: string;
  sessionId?: ID;
  startAt: ISODateTime;
  endAt: ISODateTime;
  /** Rental length in minutes; equals the session length for timeslot products. */
  durationMinutes: number;
  lines: BookingLine[];
  addOns: BookingAddOn[];
  /** Concrete units handed over, populated by the assignment engine. */
  assignedResourceIds: ID[];
  assignedStaffIds: ID[];
  subtotal: Cents;
  status: 'active' | 'cancelled';
  notes?: string;
}

/** One rate-plan line: quantity × resolved unit price. */
export interface BookingLine {
  id: ID;
  ratePlanId: ID;
  ratePlanName: string;
  unitType: 'person' | 'unit' | 'group';
  participantType?: ParticipantType;
  quantity: number;
  /** Catalogue price before any rule fired, kept for discount reporting. */
  listUnitPrice: Cents;
  /** Price actually charged per unit after pricing rules + dynamic pricing. */
  unitPrice: Cents;
  /** Audit trail of which rules moved the price. */
  priceAdjustments: AppliedAdjustment[];
  total: Cents;
}

export interface AppliedAdjustment {
  source: 'pricing_schedule' | 'dynamic_pricing' | 'promo' | 'manual' | 'flash_sale' | 'membership';
  sourceId?: ID;
  label: string;
  /** Signed delta per unit in cents. */
  deltaPerUnit: Cents;
}

export interface BookingAddOn {
  id: ID;
  addOnId: ID;
  name: string;
  quantity: number;
  unitPrice: Cents;
  total: Cents;
  /** Add-ons bought after the original booking, from the portal upsell. */
  addedAfterBooking: boolean;
}

/** Fully expanded money breakdown. Recomputed by the totals engine, never hand-edited. */
export interface BookingTotals {
  /** Sum of every line at list price. */
  listSubtotal: Cents;
  /** Sum of every line at charged price. */
  subtotal: Cents;
  addOnsTotal: Cents;
  discountTotal: Cents;
  feesTotal: Cents;
  feeBreakdown: TotalsComponent[];
  taxTotal: Cents;
  taxBreakdown: TotalsComponent[];
  tipTotal: Cents;
  protectionTotal: Cents;
  /** Refundable security deposit — authorized, excluded from revenue. */
  depositTotal: Cents;
  /** What the guest owes in total, deposit excluded. */
  grandTotal: Cents;
  paidTotal: Cents;
  refundedTotal: Cents;
  balanceDue: Cents;
}

export interface TotalsComponent {
  id: ID;
  label: string;
  amount: Cents;
}

/** A named person on the booking. Manifests, waivers and check-in key off these. */
export interface Participant {
  id: ID;
  bookingItemId: ID;
  firstName: string;
  lastName: string;
  type: ParticipantType;
  email?: string;
  phone?: string;
  dateOfBirth?: ISODate;
  weightKg?: number;
  heightCm?: number;
  /** Answers to per-participant questions (shoe size, skill level). */
  customFields: Record<string, string | number | boolean>;
  waiverSignatureId?: ID;
  checkedIn: boolean;
  checkedInAt?: ISODateTime;
}

export interface BookingNote {
  id: ID;
  at: ISODateTime;
  authorId: ID;
  authorName: string;
  body: string;
  /** Internal notes never reach the guest. */
  visibility: 'internal' | 'guest_visible';
  pinned: boolean;
}

export interface Cancellation {
  at: ISODateTime;
  byUserId?: ID;
  byGuest: boolean;
  reason: CancellationReason;
  note?: string;
  /** Which policy window matched. */
  policyWindowLabel?: string;
  refundAmount: Cents;
  storeCreditAmount: Cents;
  feeRetained: Cents;
  /** True when Peek Protect covered the guest instead of the operator. */
  coveredByProtection: boolean;
}

export type CancellationReason =
  | 'guest_request'
  | 'weather'
  | 'operator_cancelled'
  | 'insufficient_participants'
  | 'equipment_issue'
  | 'no_show'
  | 'duplicate'
  | 'other';

export interface RescheduleRecord {
  at: ISODateTime;
  byGuest: boolean;
  byUserId?: ID;
  fromStartAt: ISODateTime;
  toStartAt: ISODateTime;
  feeCharged: Cents;
  reason?: string;
}

/**
 * Peek Protect — the guest buys refund protection at checkout; on a covered
 * cancellation the guest is made whole and the operator keeps the revenue.
 */
export interface BookingProtection {
  purchased: boolean;
  premium: Cents;
  /** Basis points of the booking total the premium was priced at. */
  rateBps: number;
  claimStatus?: 'none' | 'submitted' | 'approved' | 'denied' | 'paid';
  claimAmount?: Cents;
}

export interface Attribution {
  source?: string;
  medium?: string;
  campaign?: string;
  term?: string;
  content?: string;
  referrer?: string;
  landingPage?: string;
  deviceType?: 'desktop' | 'mobile' | 'tablet';
}

/**
 * An in-flight cart. Once it goes stale it becomes the input to Abandoned
 * Bookings 2.0, which runs the multi-touch email + SMS recovery campaign.
 */
export interface Cart extends TenantScoped, Timestamped {
  id: ID;
  status: 'active' | 'abandoned' | 'converted' | 'expired';
  customerId?: ID;
  email?: string;
  phone?: string;
  firstName?: string;
  items: BookingItem[];
  estimatedTotal: Cents;
  /** Seats held while the guest checks out; released on expiry. */
  holdExpiresAt?: ISODateTime;
  lastActivityAt: ISODateTime;
  abandonedAt?: ISODateTime;
  convertedBookingId?: ID;
  /** Which recovery touches have fired so far. */
  recoveryTouches: RecoveryTouch[];
  attribution?: Attribution;
}

export interface RecoveryTouch {
  step: number;
  channel: 'email' | 'sms';
  sentAt: ISODateTime;
  openedAt?: ISODateTime;
  clickedAt?: ISODateTime;
}
