import type {
  Cents,
  ID,
  ISODateTime,
  TenantScoped,
  Timestamped,
} from '../primitives';

/* ------------------------------------------------------------------ *
 * Distribution channels (OTAs / resellers)
 * ------------------------------------------------------------------ */

/**
 * A sales channel the operator distributes inventory to. Most modern OTAs
 * connect over OCTO (Open Connectivity for Tours & Activities), which is why
 * the connection carries a protocol discriminator.
 */
export interface Channel extends TenantScoped, Timestamped {
  id: ID;
  key: ChannelKey;
  name: string;
  logoUrl?: string;
  protocol: 'octo' | 'native_api' | 'ical' | 'csv' | 'manual';
  status: ChannelStatus;
  /** Commission the channel takes, in basis points. */
  commissionBps: number;
  /** Who collects the guest's money. */
  paymentModel: 'ota_collects' | 'operator_collects' | 'mixed';
  connectedAt?: ISODateTime;
  lastSyncAt?: ISODateTime;
  syncErrors: number;
  /** Availability push cadence in minutes. */
  syncIntervalMinutes: number;
  credentials?: Record<string, string>;
  settings: ChannelSettings;
  stats: ChannelStats;
}

export type ChannelKey =
  | 'viator'
  | 'getyourguide'
  | 'expedia'
  | 'klook'
  | 'airbnb_experiences'
  | 'tripadvisor'
  | 'civitatis'
  | 'musement'
  | 'google_things_to_do'
  | 'direct'
  | 'custom';

export type ChannelStatus =
  | 'not_connected'
  | 'pending_review'
  | 'connected'
  | 'paused'
  | 'error'
  | 'disconnected';

export interface ChannelSettings {
  /** Push only a slice of capacity to this channel. */
  allocationPercent: number;
  /** Uplift applied to the direct rate before publishing, in basis points. */
  rateUpliftBps: number;
  /** Stop selling on the channel this many hours before departure. */
  cutoffHours: number;
  autoAcceptBookings: boolean;
  /** Product ids published here; empty means all channel-enabled products. */
  productIds: ID[];
  /** Push availability whenever it changes rather than on the interval. */
  realtimeAvailability: boolean;
}

export interface ChannelStats {
  bookings30d: number;
  revenue30d: Cents;
  commission30d: Cents;
  cancellationRate: number;
  averageLeadTimeDays: number;
}

/** Per-product mapping between our catalog and the channel's product ids. */
export interface ChannelListing extends TenantScoped, Timestamped {
  id: ID;
  channelId: ID;
  productId: ID;
  externalProductId?: string;
  externalOptionIds: Record<ID, string>;
  status: 'draft' | 'submitted' | 'live' | 'rejected' | 'paused';
  rejectionReason?: string;
  lastPushedAt?: ISODateTime;
}

/** An availability/rate push or a booking pull. Rendered in the sync log. */
export interface SyncEvent extends TenantScoped {
  id: ID;
  channelId: ID;
  at: ISODateTime;
  direction: 'push' | 'pull';
  kind: 'availability' | 'rates' | 'booking' | 'cancellation' | 'product';
  status: 'success' | 'partial' | 'failed';
  recordCount: number;
  durationMs: number;
  message?: string;
}

/* ------------------------------------------------------------------ *
 * App Store (Universal Connectivity)
 * ------------------------------------------------------------------ */

/** A listing in the Peek Pro App Store. */
export interface AppListing {
  key: string;
  name: string;
  publisher: string;
  category: AppCategory;
  tagline: string;
  description: string;
  logoUrl?: string;
  /** What the app is allowed to read/write once installed. */
  scopes: string[];
  /** Which of our objects it reads or writes, shown on the install screen. */
  dataObjects: string[];
  pricing: 'free' | 'included' | 'paid' | 'usage_based';
  /** Some apps are configured entirely through the workflow builder. */
  setupKind: 'oauth' | 'api_key' | 'workflow' | 'native';
  docsUrl?: string;
  popular: boolean;
  new: boolean;
}

export type AppCategory =
  | 'marketing'
  | 'accounting'
  | 'crm'
  | 'distribution'
  | 'operations'
  | 'payments'
  | 'reviews'
  | 'automation'
  | 'analytics'
  | 'communication';

/** A tenant's installation of an app. */
export interface AppInstall extends TenantScoped, Timestamped {
  id: ID;
  appKey: string;
  status: 'installed' | 'needs_auth' | 'error' | 'paused';
  installedByUserId: ID;
  config: Record<string, unknown>;
  /** Never rendered to the client; masked by the API layer. */
  credentialRef?: string;
  lastRunAt?: ISODateTime;
  runCount: number;
  errorCount: number;
  lastError?: string;
}

/* ------------------------------------------------------------------ *
 * Developer Hub
 * ------------------------------------------------------------------ */

export interface ApiKey extends TenantScoped, Timestamped {
  id: ID;
  label: string;
  /** Only the prefix is ever returned after creation. */
  prefix: string;
  scopes: string[];
  environment: 'live' | 'sandbox';
  lastUsedAt?: ISODateTime;
  expiresAt?: ISODateTime;
  createdByUserId: ID;
  revokedAt?: ISODateTime;
  /** Requests in the trailing 24h, for the usage sparkline. */
  requests24h: number;
}

export interface WebhookEndpoint extends TenantScoped, Timestamped {
  id: ID;
  url: string;
  description?: string;
  events: string[];
  status: 'active' | 'paused' | 'failing';
  secretPrefix: string;
  /** Rolling delivery health shown in the dev hub. */
  successCount24h: number;
  failureCount24h: number;
  lastDeliveryAt?: ISODateTime;
  lastFailureReason?: string;
}

export interface WebhookDelivery extends TenantScoped {
  id: ID;
  endpointId: ID;
  event: string;
  at: ISODateTime;
  statusCode?: number;
  durationMs: number;
  attempt: number;
  success: boolean;
  responseBody?: string;
}
