import Link from 'next/link';
import { addDays, dateKey, formatDateTime, formatRelative } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Alert,
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { count, humanize, percent } from '@/lib/format';

export const metadata = { title: 'Waivers' };

/**
 * Signed waivers, and the ones still outstanding.
 *
 * The outstanding list is scoped to the next 72 hours because that is the
 * actionable window — chasing a signature for a booking three weeks out just
 * trains guests to ignore the email.
 */
export default function WaiversPage() {
  const repo = getRepository();
  const now = new Date().toISOString();
  const today = dateKey(now);
  const soon = dateKey(addDays(now, 3));

  const signatures = [...repo.data.waiverSignatures].sort((a, b) => b.signedAt.localeCompare(a.signedAt));

  const outstanding = repo.data.bookings.filter(
    (booking) =>
      booking.status === 'confirmed' &&
      dateKey(booking.startAt) >= today &&
      dateKey(booking.startAt) <= soon &&
      (booking.waiverStatus === 'pending' || booking.waiverStatus === 'partial'),
  );

  const requiredBookings = repo.data.bookings.filter((b) => b.waiverStatus !== 'not_required');
  const completed = requiredBookings.filter((b) => b.waiverStatus === 'complete');
  const completionRate = requiredBookings.length > 0 ? completed.length / requiredBookings.length : 0;

  const channelCounts = signatures.reduce<Record<string, number>>((acc, signature) => {
    acc[signature.channel] = (acc[signature.channel] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <>
      <PageHeader
        title="Waivers"
        description="Digital liability releases — signed, outstanding, and where guests signed them."
      />
      <ModuleChrome moduleKey="waivers" />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Signatures on file" value={count(signatures.length)} />
        <StatCard
          label="Outstanding · next 72h"
          value={count(outstanding.length)}
          changeTone={outstanding.length > 0 ? 'caution' : 'positive'}
        />
        <StatCard label="Completion rate" value={percent(completionRate)} />
        <StatCard label="Active templates" value={count(repo.data.waiverTemplates.filter((t) => t.status === 'active').length)} />
      </StatGrid>

      {outstanding.length > 0 && (
        <Alert tone="caution" className="mb-4" title={`${outstanding.length} bookings arriving with unsigned waivers`}>
          An automation chases these 36 hours out. Anything still unsigned at check-in has to be done on a staff
          device, which slows the handover queue.
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          {outstanding.length > 0 && (
            <Card flush>
              <CardHeader
                title="Outstanding"
                description="Arriving in the next 72 hours"
                action={<Badge tone="critical">{count(outstanding.length)}</Badge>}
              />
              <ul className="divide-y divide-line">
                {outstanding.slice(0, 20).map((booking) => {
                  const customer = repo.index.customerById.get(booking.customerId);
                  const unsigned = booking.participants.filter((p) => !p.waiverSignatureId).length;
                  return (
                    <li key={booking.id}>
                      <Link
                        href={`/bookings/${booking.id}`}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-surface-sunken/60 sm:px-5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm text-ink">
                            {customer ? `${customer.firstName} ${customer.lastName}` : 'Guest'}
                            <span className="tnum ml-2 text-xs text-ink-subtle">{booking.code}</span>
                          </p>
                          <p className="truncate text-xs text-ink-muted">
                            {booking.items[0]?.productName} · {formatRelative(booking.startAt, now)}
                          </p>
                        </div>
                        <Badge tone={booking.waiverStatus === 'partial' ? 'caution' : 'critical'} size="sm">
                          {unsigned} unsigned
                        </Badge>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}

          <Card flush>
            <CardHeader title="Recently signed" description="Newest first" />
            {signatures.length === 0 ? (
              <EmptyState title="No signatures yet" />
            ) : (
              <ul className="divide-y divide-line">
                {signatures.slice(0, 30).map((signature) => {
                  const template = repo.data.waiverTemplates.find((t) => t.id === signature.templateId);
                  const booking = signature.bookingId ? repo.getBooking(signature.bookingId) : undefined;

                  return (
                    <li key={signature.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                      {/* The stored signature image is an inline SVG, so it renders offline. */}
                      <img
                        src={signature.signatureImageUrl}
                        alt=""
                        className="h-8 w-24 shrink-0 rounded border border-line bg-white object-contain"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-ink">{signature.signerName}</p>
                        <p className="truncate text-xs text-ink-subtle">
                          {template?.name} v{signature.templateVersion} · {formatDateTime(signature.signedAt)}
                          {booking && ` · ${booking.code}`}
                        </p>
                      </div>
                      <Badge tone="neutral" size="sm" variant="outline">
                        {humanize(signature.channel)}
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        <Card flush className="lg:sticky lg:top-[4.5rem] lg:self-start">
          <CardHeader title="Where guests sign" description="All signatures on file" />
          <ul className="divide-y divide-line">
            {Object.entries(channelCounts)
              .sort((a, b) => b[1] - a[1])
              .map(([channel, n]) => (
                <li key={channel} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="text-sm text-ink">{humanize(channel)}</span>
                  <span className="tnum text-sm font-medium text-ink">
                    {count(n)}
                    <span className="ml-1.5 text-xs font-normal text-ink-subtle">
                      {percent(n / Math.max(1, signatures.length))}
                    </span>
                  </span>
                </li>
              ))}
          </ul>
          <div className="border-t border-line p-4">
            <p className="text-xs text-ink-muted">
              Pre-arrival email is the cheapest channel — every signature collected there is one less minute in the
              handover queue.
            </p>
          </div>
        </Card>
      </div>
    </>
  );
}
