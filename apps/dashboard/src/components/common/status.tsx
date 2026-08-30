import type {
  BookingSource,
  BookingStatus,
  PaymentStatus,
  ResourceStatus,
  SessionStatus,
} from '@peek/core';
import { paymentStatusLabel, statusLabel } from '@peek/core';
import { Badge, type Tone } from '@peek/ui';
import { humanize } from '@/lib/format';

/**
 * One mapping from domain state to visual tone, shared by every module.
 *
 * Keeping this central is what stops "confirmed" being green on one screen and
 * blue on the next — a small thing that badly erodes trust in an ops tool.
 */
const BOOKING_TONES: Record<BookingStatus, Tone> = {
  pending: 'caution',
  hold: 'caution',
  confirmed: 'brand',
  checked_in: 'info',
  in_progress: 'purple',
  completed: 'positive',
  no_show: 'critical',
  cancelled: 'neutral',
};

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  return (
    <Badge tone={BOOKING_TONES[status]} dot>
      {statusLabel(status)}
    </Badge>
  );
}

const PAYMENT_TONES: Record<PaymentStatus, Tone> = {
  unpaid: 'critical',
  deposit_paid: 'caution',
  partially_paid: 'caution',
  paid: 'positive',
  refunded: 'neutral',
  partially_refunded: 'neutral',
  disputed: 'critical',
};

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return <Badge tone={PAYMENT_TONES[status]}>{paymentStatusLabel(status)}</Badge>;
}

const RESOURCE_TONES: Record<ResourceStatus, Tone> = {
  available: 'positive',
  in_use: 'info',
  maintenance: 'caution',
  damaged: 'critical',
  lost: 'critical',
  retired: 'neutral',
};

export function ResourceStatusBadge({ status }: { status: ResourceStatus }) {
  return (
    <Badge tone={RESOURCE_TONES[status]} dot>
      {humanize(status)}
    </Badge>
  );
}

const SESSION_TONES: Record<SessionStatus, Tone> = {
  scheduled: 'brand',
  sold_out: 'caution',
  cancelled: 'critical',
  completed: 'positive',
  blocked: 'neutral',
};

export function SessionStatusBadge({ status }: { status: SessionStatus }) {
  return <Badge tone={SESSION_TONES[status]}>{humanize(status)}</Badge>;
}

const SOURCE_LABELS: Record<BookingSource, string> = {
  online: 'Online',
  pos: 'POS',
  back_office: 'Back office',
  phone: 'Phone',
  ota: 'OTA',
  affiliate: 'Affiliate',
  api: 'API',
  kiosk: 'Kiosk',
  agent: 'AI agent',
};

export function SourceBadge({ source }: { source: BookingSource }) {
  const tone: Tone =
    source === 'ota' ? 'purple' : source === 'affiliate' ? 'info' : source === 'agent' ? 'brand' : 'neutral';
  return (
    <Badge tone={tone} variant="outline">
      {SOURCE_LABELS[source]}
    </Badge>
  );
}

export function WaiverBadge({ status }: { status: 'not_required' | 'pending' | 'partial' | 'complete' }) {
  const map: Record<typeof status, { tone: Tone; label: string }> = {
    not_required: { tone: 'neutral', label: 'Not required' },
    pending: { tone: 'critical', label: 'Unsigned' },
    partial: { tone: 'caution', label: 'Partial' },
    complete: { tone: 'positive', label: 'Signed' },
  };
  const { tone, label } = map[status];
  return <Badge tone={tone}>{label}</Badge>;
}

/** Colour band for capacity fill — the calendar and manifest both use it. */
export function utilizationTone(ratio: number): Tone {
  if (ratio >= 1) return 'critical';
  if (ratio >= 0.8) return 'caution';
  if (ratio >= 0.35) return 'positive';
  return 'neutral';
}
