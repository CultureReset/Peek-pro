import type {
  Cents,
  ID,
  ISODate,
  ISODateTime,
  TenantScoped,
  Timestamped,
  TimeOfDay,
  Weekday,
} from '../primitives';

/* ------------------------------------------------------------------ *
 * Promotions
 * ------------------------------------------------------------------ */

export interface PromoCode extends TenantScoped, Timestamped {
  id: ID;
  code: string;
  name: string;
  discount: DiscountSpec;
  /** Empty means every product. */
  productIds: ID[];
  /** Travel window the discount is valid for. */
  travelStart?: ISODate;
  travelEnd?: ISODate;
  /** Purchase window the code can be redeemed in. */
  redeemStart?: ISODateTime;
  redeemEnd?: ISODateTime;
  maxRedemptions?: number;
  maxRedemptionsPerCustomer?: number;
  redemptionCount: number;
  minPartySize?: number;
  minOrderValue?: Cents;
  /** Restrict to channels — e.g. an affiliate-only code. */
  sources: string[];
  /** Hidden codes never appear in the booking flow's promo list. */
  visibility: 'public' | 'hidden';
  stackable: boolean;
  active: boolean;
  /** Attributed revenue, refreshed nightly. */
  revenueGenerated: Cents;
}

export interface DiscountSpec {
  kind: 'percent' | 'fixed' | 'free_addon' | 'bogo';
  /** Basis points for percent, cents for fixed. */
  value: number;
  /** Cap the absolute discount on percent codes. */
  maxDiscount?: Cents;
  /** For `free_addon`. */
  addOnId?: ID;
}

/**
 * A time-boxed price drop across a set of products. Distinct from a promo code
 * because no code is required — the discount is live in the booking flow.
 */
export interface FlashSale extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  productIds: ID[];
  discount: DiscountSpec;
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  /** Travel dates the sale price applies to. */
  travelStart?: ISODate;
  travelEnd?: ISODate;
  /** Stop selling once N seats have gone at the sale price. */
  inventoryCap?: number;
  soldCount: number;
  /** Show a live countdown in the booking flow. */
  showCountdown: boolean;
  status: 'scheduled' | 'live' | 'ended' | 'cancelled';
  revenueGenerated: Cents;
}

/* ------------------------------------------------------------------ *
 * Abandoned Bookings 2.0
 * ------------------------------------------------------------------ */

/**
 * A recovery campaign: an ordered ladder of email/SMS touches with escalating
 * urgency, segmentable by product.
 */
export interface RecoveryCampaign extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  /** Empty means all products. */
  productIds: ID[];
  touches: RecoveryTouchConfig[];
  /** Minutes of inactivity before a cart is considered abandoned. */
  abandonAfterMinutes: number;
  /** Stop chasing once the departure is this close. */
  stopWithinHoursOfStart: number;
  active: boolean;
  stats: CampaignStats;
}

export interface RecoveryTouchConfig {
  step: number;
  channel: 'email' | 'sms';
  /** Minutes after abandonment this touch fires. */
  delayMinutes: number;
  templateId: ID;
  /** Optional incentive that escalates down the ladder. */
  incentive?: DiscountSpec;
  subject?: string;
}

export interface CampaignStats {
  triggered: number;
  delivered: number;
  opened: number;
  clicked: number;
  recovered: number;
  recoveredRevenue: Cents;
}

/* ------------------------------------------------------------------ *
 * Waitlists
 * ------------------------------------------------------------------ */

/**
 * A guest queued for a sold-out session. When capacity frees up the offer is
 * broadcast in `offerWindowMinutes` waves, first to claim wins.
 */
export interface WaitlistEntry extends TenantScoped, Timestamped {
  id: ID;
  productId: ID;
  sessionId?: ID;
  /** Set when the guest is flexible rather than tied to one departure. */
  desiredDate?: ISODate;
  desiredTimeOfDay?: TimeOfDay;
  customerId?: ID;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  partySize: number;
  status: WaitlistStatus;
  notifyBy: ('email' | 'sms')[];
  position: number;
  offeredAt?: ISODateTime;
  offerExpiresAt?: ISODateTime;
  convertedBookingId?: ID;
  notes?: string;
}

export type WaitlistStatus =
  | 'waiting'
  | 'offered'
  | 'converted'
  | 'expired'
  | 'declined'
  | 'cancelled';

export interface WaitlistConfig extends TenantScoped {
  id: ID;
  productId: ID;
  enabled: boolean;
  /** Minutes a claimed offer is held before rolling to the next in line. */
  offerWindowMinutes: number;
  /** How many people to notify per wave. */
  batchSize: number;
  /** Keep taking names even when the session is far out. */
  autoOfferOnCancellation: boolean;
  maxEntriesPerSession?: number;
}

/* ------------------------------------------------------------------ *
 * Affiliate Hub
 * ------------------------------------------------------------------ */

export interface Affiliate extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  companyName?: string;
  email: string;
  phone?: string;
  /** Concierge desks, hotels, tour desks and content partners behave differently. */
  kind: 'hotel' | 'concierge' | 'reseller' | 'influencer' | 'agency' | 'other';
  status: 'pending' | 'active' | 'paused' | 'terminated';
  /** Unique tracking slug appended to booking links. */
  refCode: string;
  commission: CommissionSpec;
  /** Restrict which products earn commission. */
  productIds: ID[];
  /** Their own login to the partner portal. */
  portalEnabled: boolean;
  payoutMethod: 'invoice' | 'ach' | 'check' | 'offset';
  stats: AffiliateStats;
  agreementSignedAt?: ISODateTime;
  notes?: string;
}

export interface CommissionSpec {
  kind: 'percent' | 'fixed_per_booking' | 'fixed_per_participant' | 'tiered';
  /** Basis points for percent, cents otherwise. */
  value: number;
  tiers?: { minBookings: number; value: number }[];
  /** Whether commission is calculated before or after fees and taxes. */
  basis: 'gross' | 'net';
}

export interface AffiliateStats {
  clicks: number;
  bookings: number;
  revenue: Cents;
  commissionEarned: Cents;
  commissionPaid: Cents;
  commissionOwed: Cents;
  conversionRate: number;
}

/* ------------------------------------------------------------------ *
 * Memberships
 * ------------------------------------------------------------------ */

export interface MembershipPlan extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  description: string;
  price: Cents;
  billingPeriod: 'monthly' | 'quarterly' | 'annual' | 'one_time';
  benefits: MembershipBenefit[];
  /** Products the membership unlocks or discounts. */
  productIds: ID[];
  trialDays?: number;
  active: boolean;
  memberCount: number;
  mrr: Cents;
}

export interface MembershipBenefit {
  id: ID;
  kind: 'discount' | 'included_bookings' | 'priority_booking' | 'free_addon' | 'waived_fee';
  label: string;
  /** Basis points for discount, counts for included bookings. */
  value: number;
  /** How often the allowance resets. */
  resetPeriod?: 'monthly' | 'annual' | 'never';
}

export interface Membership extends TenantScoped, Timestamped {
  id: ID;
  planId: ID;
  customerId: ID;
  status: 'trialing' | 'active' | 'past_due' | 'cancelled' | 'expired';
  startedAt: ISODateTime;
  renewsAt?: ISODateTime;
  cancelledAt?: ISODateTime;
  /** Remaining allowance per benefit id this period. */
  benefitUsage: Record<ID, { used: number; limit: number }>;
  lifetimeValue: Cents;
}

/* ------------------------------------------------------------------ *
 * Dynamic pricing
 * ------------------------------------------------------------------ */

/**
 * AI Dynamic Pricing config. The operator sets guard rails (floor/ceiling) and
 * chooses which signals may move the price; the engine never leaves the band.
 */
export interface DynamicPricingConfig extends TenantScoped, Timestamped {
  id: ID;
  productId: ID;
  enabled: boolean;
  /** Hard guard rails as a percentage of the list price, in basis points. */
  floorBps: number;
  ceilingBps: number;
  /** How aggressively the model moves inside the band, 0–1. */
  aggressiveness: number;
  signals: PricingSignalConfig[];
  /** Never change a price closer than this to departure. */
  freezeWithinHours: number;
  /** Round the output, e.g. 500 rounds to the nearest $5. */
  roundToCents: number;
  /** Recommendations require a human click when false. */
  autoApply: boolean;
  lastRunAt?: ISODateTime;
}

export type PricingSignalKind =
  | 'weather'
  | 'demand_pace'
  | 'remaining_capacity'
  | 'lead_time'
  | 'local_events'
  | 'competitor_rate'
  | 'historical_demand'
  | 'day_of_week';

export interface PricingSignalConfig {
  kind: PricingSignalKind;
  enabled: boolean;
  /** Relative influence, 0–1. Normalized across enabled signals at run time. */
  weight: number;
}

/** One materialized recommendation for a session, shown in the pricing module. */
export interface PriceRecommendation extends TenantScoped {
  id: ID;
  productId: ID;
  sessionId: ID;
  ratePlanId: ID;
  generatedAt: ISODateTime;
  currentPrice: Cents;
  recommendedPrice: Cents;
  /** Signed delta in basis points against the current price. */
  deltaBps: number;
  confidence: number;
  /** Per-signal contributions, rendered as the "why" breakdown in the UI. */
  drivers: PriceDriver[];
  projectedRevenueLift: Cents;
  status: 'pending' | 'applied' | 'dismissed' | 'expired' | 'auto_applied';
  appliedAt?: ISODateTime;
  appliedByUserId?: ID;
}

export interface PriceDriver {
  kind: PricingSignalKind;
  label: string;
  /** Signed contribution in basis points. */
  contributionBps: number;
  detail: string;
}
