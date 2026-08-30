import type {
  Address,
  Cents,
  ContactInfo,
  CurrencyCode,
  ID,
  ISODate,
  ISODateTime,
  TenantScoped,
  Timestamped,
  Timezone,
  TimeOfDay,
  Weekday,
} from '../primitives';

/**
 * The tenant. Everything else in the system hangs off an `orgId`, which is what
 * makes the dashboard a true multi-tenant replica rather than a single-company
 * app: swap the org and every module re-reads its own data, nav, and branding.
 */
export interface Organization extends Timestamped {
  id: ID;
  name: string;
  legalName: string;
  slug: string;
  /** Vertical drives which modules light up by default (see module registry). */
  vertical: OrgVertical;
  currency: CurrencyCode;
  timezone: Timezone;
  locale: string;
  contact: ContactInfo;
  address: Address;
  branding: Branding;
  /** Subscription tier gates premium modules such as Dynamic Pricing. */
  plan: PlanTier;
  /** Per-tenant feature switches consumed by the module registry. */
  features: Record<string, boolean>;
  onboarding: OnboardingState;
}

export type OrgVertical =
  | 'rentals'
  | 'tours'
  | 'activities'
  | 'attractions'
  | 'lessons'
  | 'events'
  | 'transportation';

export type PlanTier = 'starter' | 'growth' | 'pro' | 'enterprise';

export interface Branding {
  primaryColor: string;
  accentColor: string;
  logoUrl?: string;
  faviconUrl?: string;
  /** Controls the guest-facing booking flow skin. */
  bookingFlowTheme: 'classic' | 'imageLed' | 'minimal';
  emailFromName: string;
  emailReplyTo: string;
}

/** Mirrors the "Get Started" checklist an operator sees on first login. */
export interface OnboardingState {
  startedAt: ISODateTime;
  completedAt?: ISODateTime;
  steps: OnboardingStep[];
}

export interface OnboardingStep {
  key: OnboardingStepKey;
  label: string;
  description: string;
  status: 'todo' | 'in_progress' | 'done' | 'skipped';
  /** Deep link into the module that completes this step. */
  href: string;
  completedAt?: ISODateTime;
  /** Estimated minutes, shown next to the step in the checklist. */
  estimateMinutes: number;
}

export type OnboardingStepKey =
  | 'company_profile'
  | 'add_location'
  | 'build_catalog'
  | 'set_availability'
  | 'connect_payments'
  | 'upload_waiver'
  | 'invite_staff'
  | 'embed_booking_flow'
  | 'connect_channels'
  | 'go_live';

/**
 * A physical place inventory lives at. Rental operators frequently run several
 * (a beach shack, a marina kiosk, a downtown shop), and resources, staff and
 * availability are all scoped to one.
 */
export interface Location extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  code: string;
  address: Address;
  timezone: Timezone;
  phone?: string;
  status: 'active' | 'seasonal_closed' | 'archived';
  /** Regular opening hours; overridden by `LocationClosure`. */
  hours: OperatingHours[];
  /** Whether walk-up POS sales are allowed here. */
  posEnabled: boolean;
  /** Free-form directions surfaced on confirmation emails and the portal. */
  meetingInstructions?: string;
}

export interface OperatingHours {
  weekday: Weekday;
  opensAt: TimeOfDay;
  closesAt: TimeOfDay;
  closed?: boolean;
}

export interface LocationClosure extends TenantScoped {
  id: ID;
  locationId: ID;
  date: ISODate;
  reason: string;
  /** A closure can be partial, e.g. a storm cancels afternoon departures. */
  opensAt?: TimeOfDay;
  closesAt?: TimeOfDay;
}

/** Back-office operator account. */
export interface User extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
  roleId: ID;
  status: 'active' | 'invited' | 'suspended';
  lastActiveAt?: ISODateTime;
  /** Empty means every location. */
  locationIds: ID[];
}

/**
 * Roles are data, not code: a permission is a `module:action` string, and the
 * module registry checks membership before rendering nav or actions.
 */
export interface Role extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  description: string;
  /** `*` grants everything; otherwise exact or `module:*` matches. */
  permissions: string[];
  system: boolean;
}

export type PermissionAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'refund'
  | 'export'
  | 'configure';

export interface TaxRate extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  /** Basis points, e.g. 875 === 8.75%. */
  rateBps: number;
  /** Inclusive taxes are baked into the displayed price (common in EU/AU). */
  inclusive: boolean;
  appliesTo: TaxableScope[];
  locationIds: ID[];
  active: boolean;
}

export type TaxableScope = 'base' | 'addons' | 'fees' | 'deposits';

/**
 * Booking fees. Peek operators typically run one platform-style service fee
 * plus optional per-product surcharges (equipment damage waiver, parking).
 */
export interface Fee extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  description?: string;
  kind: FeeKind;
  calculation: 'flat' | 'percent' | 'per_participant' | 'per_unit_per_day';
  /** Flat amount in cents, or basis points when `calculation === 'percent'`. */
  value: number;
  /** Who pays: the guest sees it added, or the operator absorbs it. */
  payer: 'guest' | 'operator';
  taxable: boolean;
  /** Empty means every product. */
  productIds: ID[];
  optional: boolean;
  active: boolean;
}

export type FeeKind =
  | 'service'
  | 'damage_waiver'
  | 'cleaning'
  | 'delivery'
  | 'late_return'
  | 'fuel'
  | 'processing'
  | 'custom';

/**
 * Cancellation / reschedule policy attached to products. Peek Pro 9 added
 * reschedule fees and store-credit-first refunds, both modelled here.
 */
export interface Policy extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  description: string;
  /** Ordered windows, evaluated from the largest `hoursBefore` down. */
  cancellationWindows: PolicyWindow[];
  rescheduleWindows: PolicyWindow[];
  /** When true the guest can self-reschedule from the customer portal. */
  allowSelfReschedule: boolean;
  /** Flat fee charged on a self-reschedule (Peek Pro 9 "Reschedule Fees"). */
  rescheduleFee: Cents;
  /** Offer store credit before cash refund — measurably higher retention. */
  preferStoreCredit: boolean;
  /** Days a store-credit balance stays live. */
  storeCreditExpiryDays: number;
  isDefault: boolean;
}

export interface PolicyWindow {
  /** Hours before start time this window begins to apply. */
  hoursBefore: number;
  /** Portion refundable inside this window, 0–100. */
  refundPercent: number;
  /** Flat fee retained on top of the percentage. */
  fee: Cents;
  label: string;
}

/** Audit trail row. Every mutating action in the dashboard writes one. */
export interface AuditEvent extends TenantScoped {
  id: ID;
  at: ISODateTime;
  actorId: ID;
  actorName: string;
  actorType: 'user' | 'guest' | 'system' | 'agent' | 'channel';
  action: string;
  entityType: string;
  entityId: ID;
  summary: string;
  metadata?: Record<string, unknown>;
}
