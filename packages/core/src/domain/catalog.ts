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

/**
 * How a product is sold and scheduled. This single field drives most of the
 * behavioural differences between a kayak rental and a sunset sailing tour.
 *
 * - `timeslot`     fixed departures with shared capacity (a 10:00 tour)
 * - `duration`     guest picks a start time and a length (a 2-hour bike rental)
 * - `open_checkin` valid any time within opening hours (a museum day pass)
 * - `multi_day`    checked out on one date, returned on another (a surfboard week)
 */
export type BookingModel = 'timeslot' | 'duration' | 'open_checkin' | 'multi_day';

export type ProductStatus = 'draft' | 'active' | 'paused' | 'archived';

/** How capacity is consumed — per head, or per physical unit taken off the rack. */
export type CapacityModel = 'per_participant' | 'per_unit';

export interface Product extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  slug: string;
  /** Short line used in list views and the booking flow card. */
  headline: string;
  description: string;
  status: ProductStatus;
  bookingModel: BookingModel;
  capacityModel: CapacityModel;
  categoryId?: ID;
  locationIds: ID[];
  images: ProductImage[];

  /** Shared capacity for the product across all sessions, unless a session overrides. */
  defaultCapacity: number;
  minParticipants: number;
  maxParticipants: number;
  /** Rentals are commonly limited to one unit type per line item. */
  minUnits: number;
  maxUnits: number;

  /** Minutes. For `duration` products this is the shortest bookable block. */
  durationMinutes: number;
  /** Buffer applied after each booking so gear can be cleaned/returned. */
  turnaroundMinutes: number;
  /** Minutes before start that online booking closes. */
  cutoffMinutes: number;
  /** How far ahead guests can book. */
  bookingWindowDays: number;

  ratePlanIds: ID[];
  addOnIds: ID[];
  /** Which fees attach automatically at checkout. */
  feeIds: ID[];
  policyId: ID;
  waiverTemplateId?: ID;
  /** Resource pools a booking must draw from (e.g. 1 kayak + 1 paddle). */
  resourceRequirements: ResourceRequirement[];

  /** Refundable hold placed on the card for rentals (Peek Pro "security deposits"). */
  securityDeposit?: SecurityDeposit;

  /** Guest-facing extras. */
  whatsIncluded: string[];
  whatToBring: string[];
  requirements: string[];
  meetingPoint?: string;

  /** Distribution + growth toggles, read by the relevant modules. */
  channelsEnabled: boolean;
  dynamicPricingEnabled: boolean;
  waitlistEnabled: boolean;
  tippingEnabled: boolean;
  /** Displayed sort weight in the booking flow. */
  sortOrder: number;
  tags: string[];
}

export interface ProductImage {
  id: ID;
  url: string;
  alt: string;
  isPrimary: boolean;
}

export interface ProductCategory extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  slug: string;
  description?: string;
  sortOrder: number;
}

export interface ResourceRequirement {
  resourceTypeId: ID;
  /** Units of this resource type consumed per participant or per booked unit. */
  quantityPer: number;
  /** `per_booking` consumes a fixed count regardless of party size. */
  basis: 'per_participant' | 'per_unit' | 'per_booking';
  /** A soft requirement will not block checkout when the pool is exhausted. */
  required: boolean;
}

export interface SecurityDeposit {
  /** Cents held (authorized, not captured) against the guest's card. */
  amount: Cents;
  /** `hold` authorizes only; `charge` captures and refunds on safe return. */
  method: 'hold' | 'charge';
  /** Hours after the scheduled return the hold is auto-released. */
  autoReleaseHours: number;
  description: string;
}

/* ------------------------------------------------------------------ *
 * Pricing
 * ------------------------------------------------------------------ */

/**
 * A rate plan is one sellable price line on a product — "Adult", "Child",
 * "Single Kayak", "Full Day". Rentals price by duration; activities by head.
 */
export interface RatePlan extends TenantScoped, Timestamped {
  id: ID;
  productId: ID;
  name: string;
  /** Who or what this line counts as. */
  unitType: 'person' | 'unit' | 'group';
  /** Participant category, used for manifests and age validation. */
  participantType?: ParticipantType;
  basePrice: Cents;
  /** Cost basis, used by the margin column in reports. */
  cost?: Cents;
  /** For duration products: how the base price scales with time. */
  durationPricing?: DurationPricing;
  minAge?: number;
  maxAge?: number;
  /** Minimum quantity of this plan required for the booking to be valid. */
  minQuantity: number;
  maxQuantity: number;
  /** Counts against product capacity. A "spectator" plan may not. */
  consumesCapacity: boolean;
  /** Groups let one line cover N heads (e.g. "Family of 4"). */
  groupSize?: number;
  sortOrder: number;
  active: boolean;
}

export type ParticipantType = 'adult' | 'child' | 'infant' | 'senior' | 'student' | 'military';

/**
 * Duration ladders are the core of rental pricing: $25 for the first hour,
 * $10 each additional hour, capped at the $60 day rate.
 */
export interface DurationPricing {
  /** Ordered tiers, cheapest duration first. */
  tiers: DurationTier[];
  /** Price applied per extra increment beyond the last tier. */
  overageIncrementMinutes: number;
  overagePrice: Cents;
  /** Never charge more than this for a single day, regardless of hours. */
  dailyCap?: Cents;
  /** Discount applied from day N onwards on multi-day rentals, in bps. */
  multiDayDiscountBps?: number;
  multiDayDiscountFromDay?: number;
}

export interface DurationTier {
  minutes: number;
  price: Cents;
  label: string;
}

/**
 * Reusable pricing template ("Pricing Schedules App" in Peek Pro 9). Attach one
 * schedule to many products so a seasonal change is made once.
 */
export interface PricingSchedule extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  description?: string;
  productIds: ID[];
  rules: PricingRule[];
  priority: number;
  active: boolean;
}

/**
 * A price adjustment scoped by date, weekday, time and lead time. Rules stack
 * by ascending `priority`; `stackable: false` stops evaluation.
 */
export interface PricingRule {
  id: ID;
  name: string;
  adjustment: PriceAdjustment;
  /** Empty arrays mean "no constraint on this dimension". */
  dateRanges: { start: ISODate; end: ISODate }[];
  weekdays: Weekday[];
  timeRanges: { start: TimeOfDay; end: TimeOfDay }[];
  ratePlanIds: ID[];
  /** Only apply when the booking is made N..M days before start. */
  leadTimeDaysMin?: number;
  leadTimeDaysMax?: number;
  /** Only apply when remaining capacity is inside this band, as a ratio 0–1. */
  remainingCapacityMin?: number;
  remainingCapacityMax?: number;
  minPartySize?: number;
  stackable: boolean;
  priority: number;
}

export interface PriceAdjustment {
  /** `set` replaces the price, the others adjust it. */
  mode: 'set' | 'increase_percent' | 'decrease_percent' | 'increase_flat' | 'decrease_flat';
  /** Basis points for percent modes, cents otherwise. */
  value: number;
}

/* ------------------------------------------------------------------ *
 * Add-ons
 * ------------------------------------------------------------------ */

export interface AddOn extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  description: string;
  price: Cents;
  /** How the quantity is derived at checkout. */
  pricingBasis: 'per_booking' | 'per_participant' | 'per_unit' | 'per_day';
  /** Optional inventory cap per session. */
  inventoryPerSession?: number;
  /** Drawing from a resource pool means the add-on can sell out. */
  resourceTypeId?: ID;
  imageUrl?: string;
  taxable: boolean;
  /** Surfaces the add-on in the post-booking upsell email and portal. */
  upsellAfterBooking: boolean;
  required: boolean;
  maxQuantity: number;
  sortOrder: number;
  active: boolean;
}

/* ------------------------------------------------------------------ *
 * Availability
 * ------------------------------------------------------------------ */

/**
 * Recurring rule that generates bookable sessions. Materialized sessions are
 * only persisted once they are modified or booked; everything else is computed
 * on the fly by the availability engine.
 */
export interface AvailabilityRule extends TenantScoped, Timestamped {
  id: ID;
  productId: ID;
  locationId: ID;
  name: string;
  /** Season this rule is live for. */
  startDate: ISODate;
  endDate: ISODate;
  weekdays: Weekday[];
  /** Explicit departure times for `timeslot` products. */
  startTimes: TimeOfDay[];
  /** For `duration`/`open_checkin`: the bookable window and slot granularity. */
  windowStart?: TimeOfDay;
  windowEnd?: TimeOfDay;
  intervalMinutes?: number;
  /** Overrides the product default when set. */
  capacity?: number;
  active: boolean;
  priority: number;
}

/**
 * A concrete bookable instance. Persisted when capacity is overridden, when it
 * is cancelled, or as soon as the first booking lands on it.
 */
export interface Session extends TenantScoped, Timestamped {
  id: ID;
  productId: ID;
  locationId: ID;
  ruleId?: ID;
  startAt: ISODateTime;
  endAt: ISODateTime;
  capacity: number;
  /** Seats or units already sold. Maintained by the booking service. */
  booked: number;
  /** Seats held by carts mid-checkout or by manual blocks. */
  held: number;
  status: SessionStatus;
  /** Guides / drivers assigned to run this departure. */
  assignedStaffIds: ID[];
  assignedResourceIds: ID[];
  notes?: string;
  /** Price snapshot after dynamic pricing ran, for audit. */
  priceOverrides?: Record<ID, Cents>;
}

export type SessionStatus = 'scheduled' | 'cancelled' | 'sold_out' | 'completed' | 'blocked';

/** A manual block that removes capacity without a booking (maintenance, private hire). */
export interface AvailabilityBlock extends TenantScoped, Timestamped {
  id: ID;
  productId?: ID;
  locationId?: ID;
  resourceIds: ID[];
  startAt: ISODateTime;
  endAt: ISODateTime;
  reason: string;
  createdByUserId: ID;
}
