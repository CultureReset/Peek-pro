import type {
  Cents,
  ID,
  ISODate,
  ISODateTime,
  TenantScoped,
  Timestamped,
} from '../primitives';

export type PaymentMethodKind =
  | 'card'
  | 'apple_pay'
  | 'google_pay'
  | 'tap_to_pay'
  | 'cash'
  | 'terminal'
  | 'bank_transfer'
  | 'store_credit'
  | 'gift_card'
  | 'invoice'
  | 'ota_prepaid';

export type PaymentState =
  | 'requires_payment'
  | 'processing'
  | 'authorized'
  | 'succeeded'
  | 'failed'
  | 'refunded'
  | 'partially_refunded'
  | 'disputed'
  | 'voided';

/**
 * A money movement against a booking. Authorizations (security deposits) and
 * captures are both payments; `state` distinguishes them so deposits never
 * leak into revenue reporting.
 */
export interface Payment extends TenantScoped, Timestamped {
  id: ID;
  bookingId?: ID;
  customerId?: ID;
  locationId: ID;
  amount: Cents;
  currency: string;
  method: PaymentMethodKind;
  state: PaymentState;
  /** `sale` captures immediately; `authorization` is a hold. */
  intent: 'sale' | 'authorization' | 'capture' | 'deposit_hold';
  /** Set for deposit holds so the release job can find them. */
  releasesAt?: ISODateTime;
  releasedAt?: ISODateTime;
  processorRef?: string;
  processorFee: Cents;
  netAmount: Cents;
  card?: CardDetails;
  /** Which back-office user or terminal took the payment. */
  takenByUserId?: ID;
  terminalId?: ID;
  refunds: Refund[];
  dispute?: Dispute;
  failureReason?: string;
  receiptUrl?: string;
  /** Tips are tracked separately so payouts can be split to staff. */
  tipAmount: Cents;
  payoutId?: ID;
}

export interface CardDetails {
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
  country?: string;
  wallet?: 'apple_pay' | 'google_pay' | 'none';
}

export interface Refund {
  id: ID;
  amount: Cents;
  reason: string;
  at: ISODateTime;
  byUserId?: ID;
  processorRef?: string;
  state: 'pending' | 'succeeded' | 'failed';
  /** Refunds issued as store credit never leave the processor. */
  asStoreCredit: boolean;
}

export interface Dispute {
  id: ID;
  amount: Cents;
  reason: string;
  openedAt: ISODateTime;
  dueBy: ISODateTime;
  status: 'needs_response' | 'under_review' | 'won' | 'lost';
  evidenceSubmittedAt?: ISODateTime;
}

/** Settlement to the operator's bank account. */
export interface Payout extends TenantScoped, Timestamped {
  id: ID;
  amount: Cents;
  currency: string;
  status: 'pending' | 'in_transit' | 'paid' | 'failed';
  /** Trading window this payout settles. */
  periodStart: ISODate;
  periodEnd: ISODate;
  arrivalDate: ISODate;
  grossSales: Cents;
  refunds: Cents;
  processorFees: Cents;
  chargebacks: Cents;
  /** Tips passed through to staff, excluded from operator net. */
  tips: Cents;
  adjustments: Cents;
  net: Cents;
  bankLast4?: string;
  paymentIds: ID[];
}

/** Gratuity captured pre-experience, in the portal, or at the POS. */
export interface Tip extends TenantScoped, Timestamped {
  id: ID;
  bookingId: ID;
  paymentId: ID;
  amount: Cents;
  /** Where the guest was prompted. */
  context: 'checkout' | 'post_activity' | 'pos' | 'portal' | 'qr';
  /** Percentage the guest picked, when they used a preset. */
  presetPercent?: number;
  /** Staff the tip is attributed to; split evenly when several. */
  staffIds: ID[];
  distributed: boolean;
  distributedAt?: ISODateTime;
}

/** Non-expiring balance issued in place of a cash refund. */
export interface StoreCredit extends TenantScoped, Timestamped {
  id: ID;
  customerId: ID;
  originalAmount: Cents;
  remainingAmount: Cents;
  issuedFromBookingId?: ID;
  reason: string;
  expiresAt?: ISODateTime;
  status: 'active' | 'fully_redeemed' | 'expired' | 'revoked';
  redemptions: CreditRedemption[];
}

export interface CreditRedemption {
  bookingId: ID;
  amount: Cents;
  at: ISODateTime;
}

export interface GiftCard extends TenantScoped, Timestamped {
  id: ID;
  code: string;
  initialAmount: Cents;
  remainingAmount: Cents;
  purchaserCustomerId?: ID;
  recipientName?: string;
  recipientEmail?: string;
  message?: string;
  deliverAt?: ISODateTime;
  deliveredAt?: ISODateTime;
  expiresAt?: ISODateTime;
  status: 'issued' | 'delivered' | 'active' | 'depleted' | 'expired' | 'void';
  /** Restrict which products it can be spent on. */
  productIds: ID[];
  redemptions: CreditRedemption[];
}

/** Card-on-file used for deposits, no-show fees and post-return damage charges. */
export interface SavedPaymentMethod extends TenantScoped, Timestamped {
  id: ID;
  customerId: ID;
  card: CardDetails;
  processorRef: string;
  isDefault: boolean;
  expiredNotified: boolean;
}

/** Physical or mobile card reader registered to a location. */
export interface Terminal extends TenantScoped, Timestamped {
  id: ID;
  locationId: ID;
  label: string;
  kind: 'reader' | 'tap_to_pay_iphone' | 'tap_to_pay_android' | 'virtual';
  serial?: string;
  status: 'online' | 'offline' | 'unpaired';
  lastSeenAt?: ISODateTime;
}
