import type { ID, ISODateTime, TenantScoped, Timestamped } from '../primitives';

export type MessageChannel = 'email' | 'sms' | 'whatsapp' | 'push' | 'in_app';

/**
 * A reusable message body with merge tags. Templates are versioned by edit,
 * not by row, because sent messages snapshot their rendered body.
 */
export interface MessageTemplate extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  channel: MessageChannel;
  /** What lifecycle moment this template serves. */
  kind: TemplateKind;
  subject?: string;
  /** Body with `{{merge_tags}}`. */
  body: string;
  /** Tags available to this template, surfaced in the editor sidebar. */
  availableMergeTags: string[];
  productIds: ID[];
  /** System templates can be edited but not deleted. */
  system: boolean;
  active: boolean;
  stats?: { sent: number; delivered: number; opened: number; clicked: number };
}

export type TemplateKind =
  | 'booking_confirmation'
  | 'reminder'
  | 'pre_arrival'
  | 'waiver_request'
  | 'cancellation'
  | 'reschedule'
  | 'refund'
  | 'review_request'
  | 'abandoned_cart'
  | 'waitlist_offer'
  | 'tip_request'
  | 'upsell'
  | 'custom';

/**
 * A rule that sends a template at a lifecycle moment. Separate from workflows:
 * automations are single-purpose and configurable by non-technical staff.
 */
export interface Automation extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  templateId: ID;
  channel: MessageChannel;
  trigger: AutomationTrigger;
  /** Minutes relative to the anchor; negative fires before. */
  offsetMinutes: number;
  productIds: ID[];
  active: boolean;
  stats: { sent30d: number; openRate: number; clickRate: number };
}

export type AutomationTrigger =
  | 'booking_created'
  | 'before_start'
  | 'after_end'
  | 'booking_cancelled'
  | 'booking_rescheduled'
  | 'waiver_outstanding'
  | 'payment_failed'
  | 'balance_due'
  | 'cart_abandoned'
  | 'waitlist_spot_open';

/** One sent (or queued) message. The Communication tab reads this. */
export interface Message extends TenantScoped {
  id: ID;
  channel: MessageChannel;
  direction: 'outbound' | 'inbound';
  bookingId?: ID;
  customerId?: ID;
  templateId?: ID;
  automationId?: ID;
  toAddress: string;
  fromAddress: string;
  subject?: string;
  /** Rendered body as it was actually sent. */
  body: string;
  status: MessageStatus;
  queuedAt: ISODateTime;
  sentAt?: ISODateTime;
  deliveredAt?: ISODateTime;
  openedAt?: ISODateTime;
  clickedAt?: ISODateTime;
  failedAt?: ISODateTime;
  failureReason?: string;
  /** Who or what sent it. */
  sentBy: 'system' | 'automation' | 'user' | 'agent';
  sentByUserId?: ID;
  threadId?: ID;
}

export type MessageStatus =
  | 'queued'
  | 'sending'
  | 'sent'
  | 'delivered'
  | 'opened'
  | 'clicked'
  | 'bounced'
  | 'failed'
  | 'received';

/** Groups inbound + outbound messages with one guest into a conversation. */
export interface Thread extends TenantScoped, Timestamped {
  id: ID;
  customerId: ID;
  bookingId?: ID;
  channel: MessageChannel;
  subject?: string;
  lastMessageAt: ISODateTime;
  lastMessagePreview: string;
  unreadCount: number;
  status: 'open' | 'snoozed' | 'closed';
  assignedUserId?: ID;
  /** Populated when the inbox-triage agent has summarized the thread. */
  agentSummary?: string;
  tags: string[];
}

/** In-app operational alert surfaced in the notification bell. */
export interface Notification extends TenantScoped {
  id: ID;
  at: ISODateTime;
  kind: NotificationKind;
  severity: 'info' | 'success' | 'warning' | 'critical';
  title: string;
  body: string;
  /** Deep link into the module that resolves it. */
  href?: string;
  read: boolean;
  userId?: ID;
  entityType?: string;
  entityId?: ID;
}

export type NotificationKind =
  | 'new_booking'
  | 'cancellation'
  | 'payment_failed'
  | 'dispute'
  | 'waiver_outstanding'
  | 'low_inventory'
  | 'channel_error'
  | 'agent_approval'
  | 'price_recommendation'
  | 'shift_unfilled'
  | 'review_received'
  | 'waitlist_offer'
  | 'system';
