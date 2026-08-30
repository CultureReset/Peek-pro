import type {
  Address,
  Cents,
  ID,
  ISODate,
  ISODateTime,
  TenantScoped,
  Timestamped,
} from '../primitives';

/** A guest record. Deduplicated on email, then phone, at booking time. */
export interface Customer extends TenantScoped, Timestamped {
  id: ID;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  dateOfBirth?: ISODate;
  address?: Address;
  avatarUrl?: string;
  locale: string;
  /** Rolled-up lifetime stats, refreshed whenever a booking closes. */
  stats: CustomerStats;
  tags: string[];
  /** Segment membership is computed, not stored per-customer. */
  marketingOptIn: { email: boolean; sms: boolean; whatsapp: boolean };
  storeCreditBalance: Cents;
  membershipId?: ID;
  notes?: string;
  /** Blocked guests cannot complete an online booking. */
  blocked: boolean;
  blockedReason?: string;
  source: 'online' | 'pos' | 'import' | 'ota' | 'manual';
  firstBookedAt?: ISODateTime;
  lastBookedAt?: ISODateTime;
}

export interface CustomerStats {
  bookingCount: number;
  completedCount: number;
  cancelledCount: number;
  noShowCount: number;
  lifetimeValue: Cents;
  averageOrderValue: Cents;
  totalTips: Cents;
  reviewsLeft: number;
  averageRating?: number;
}

/**
 * Saved audience definition. Filters are declarative so the same segment can be
 * evaluated in-app for a list view and pushed to Klaviyo/Mailchimp by the
 * integrations module.
 */
export interface Segment extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  description?: string;
  filters: SegmentFilter[];
  /** Cached count, recomputed on a schedule. */
  memberCount: number;
  lastEvaluatedAt?: ISODateTime;
  /** Which connected apps this segment syncs to. */
  syncTargets: ID[];
}

export interface SegmentFilter {
  field: string;
  operator:
    | 'eq'
    | 'neq'
    | 'gt'
    | 'gte'
    | 'lt'
    | 'lte'
    | 'contains'
    | 'in'
    | 'not_in'
    | 'between'
    | 'is_set'
    | 'is_not_set';
  value: string | number | boolean | (string | number)[];
}

/** Post-experience review, requested automatically after completion. */
export interface Review extends TenantScoped, Timestamped {
  id: ID;
  bookingId: ID;
  customerId: ID;
  productId: ID;
  rating: number;
  title?: string;
  body?: string;
  /** Where the guest ultimately posted it, when routed off-platform. */
  destination: 'internal' | 'google' | 'tripadvisor' | 'yelp';
  published: boolean;
  respondedAt?: ISODateTime;
  response?: string;
  staffMentioned: ID[];
}
