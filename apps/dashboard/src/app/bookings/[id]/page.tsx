import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, MapPin, Package, Users } from 'lucide-react';
import {
  availableActions,
  formatDateTime,
  formatDuration,
  formatRelative,
  quoteCancellation,
} from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Alert,
  Avatar,
  Badge,
  Card,
  CardBody,
  CardHeader,
  DataRow,
  DefinitionList,
  EmptyState,
  PageHeader,
  SplitLayout,
  Timeline,
} from '@peek/ui';
import {
  BookingStatusBadge,
  PaymentStatusBadge,
  SourceBadge,
  WaiverBadge,
} from '@/components/common/status';
import { BookingActions } from '@/components/bookings/booking-actions';
import { money, humanize, count } from '@/lib/format';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const booking = getRepository().getBooking(id);
  return { title: booking ? `Booking ${booking.code}` : 'Booking' };
}

/**
 * The full booking record — the screen a front-desk person lives in when a
 * guest is standing at the counter with a question.
 */
export default async function BookingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const repo = getRepository();
  const detail = repo.getBookingDetail(id);
  if (!detail) notFound();

  const { booking, customer, location, payments, waivers, messages, resources, staff, policy, damage, tips } = detail;
  const now = new Date().toISOString();
  const actions = availableActions(booking, now);
  const cancelQuote = policy ? quoteCancellation(booking, policy, now) : null;

  /* Assemble the activity feed from every source that touches a booking. */
  const timeline = [
    {
      id: 'created',
      title: `Booking created via ${humanize(booking.source)}`,
      timestamp: formatRelative(booking.createdAt, now),
      tone: 'neutral' as const,
    },
    ...payments
      .filter((p) => p.intent === 'sale')
      .map((p) => ({
        id: p.id,
        title: `${money(p.amount)} paid by ${humanize(p.method)}`,
        description: p.card ? `${p.card.brand.toUpperCase()} ···· ${p.card.last4}` : undefined,
        timestamp: formatRelative(p.createdAt, now),
        tone: 'positive' as const,
      })),
    ...payments
      .filter((p) => p.intent === 'deposit_hold')
      .map((p) => ({
        id: `${p.id}-hold`,
        title: `${money(p.amount)} security hold ${p.releasedAt ? 'released' : 'authorized'}`,
        timestamp: formatRelative(p.releasedAt ?? p.createdAt, now),
        tone: 'info' as const,
      })),
    ...waivers.map((w) => ({
      id: w.id,
      title: `Waiver signed by ${w.signerName}`,
      description: `via ${humanize(w.channel)}`,
      timestamp: formatRelative(w.signedAt, now),
      tone: 'positive' as const,
    })),
    ...booking.rescheduleHistory.map((r, index) => ({
      id: `resched-${index}`,
      title: `Rescheduled ${r.byGuest ? 'by the guest' : 'by staff'}`,
      description: `${formatDateTime(r.fromStartAt)} → ${formatDateTime(r.toStartAt)}${r.feeCharged ? ` · ${money(r.feeCharged)} fee` : ''}`,
      timestamp: formatRelative(r.at, now),
      tone: 'caution' as const,
    })),
    ...(booking.checkInAt
      ? [{
          id: 'checkin',
          title: 'Guests checked in',
          timestamp: formatRelative(booking.checkInAt, now),
          tone: 'info' as const,
        }]
      : []),
    ...tips.map((t) => ({
      id: t.id,
      title: `${money(t.amount)} tip left`,
      description: `via ${humanize(t.context)}`,
      timestamp: formatRelative(t.createdAt, now),
      tone: 'positive' as const,
    })),
    ...damage.map((d) => ({
      id: d.id,
      title: `Damage reported — ${d.severity}`,
      description: `${d.description}${d.chargedAmount > 0 ? ` · ${money(d.chargedAmount)} charged` : ''}`,
      timestamp: formatRelative(d.createdAt, now),
      tone: 'critical' as const,
    })),
    ...(booking.completedAt
      ? [{
          id: 'completed',
          title: 'Booking completed',
          timestamp: formatRelative(booking.completedAt, now),
          tone: 'positive' as const,
        }]
      : []),
    ...(booking.cancellation
      ? [{
          id: 'cancelled',
          title: `Cancelled — ${humanize(booking.cancellation.reason)}`,
          description: booking.cancellation.byGuest ? 'By the guest' : 'By staff',
          timestamp: formatRelative(booking.cancellation.at, now),
          tone: 'critical' as const,
        }]
      : []),
    ...booking.notes.map((n) => ({
      id: n.id,
      title: `Note from ${n.authorName}`,
      description: n.body,
      timestamp: formatRelative(n.at, now),
      tone: 'neutral' as const,
    })),
  ].sort((a, b) => (a.timestamp ?? '').localeCompare(b.timestamp ?? ''));

  return (
    <>
      <PageHeader
        breadcrumb={
          <Link href="/bookings" className="inline-flex items-center gap-1 hover:text-ink">
            <ArrowLeft className="h-3 w-3" />
            Bookings
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-2.5">
            {booking.code}
            <BookingStatusBadge status={booking.status} />
          </span>
        }
        description={`${booking.items.map((i) => i.productName).join(', ')} · ${formatDateTime(booking.startAt)}`}
        actions={<BookingActions bookingId={booking.id} bookingCode={booking.code} actions={actions} />}
      />

      <SplitLayout
        aside={
          <>
            <Card flush>
              <CardHeader title="Guest" />
              <CardBody className="space-y-3">
                {customer ? (
                  <>
                    <Link href={`/customers/${customer.id}`} className="flex items-center gap-3 hover:opacity-80">
                      <Avatar name={`${customer.firstName} ${customer.lastName}`} src={customer.avatarUrl} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-ink">
                          {customer.firstName} {customer.lastName}
                        </span>
                        <span className="block truncate text-xs text-ink-muted">{customer.email}</span>
                      </span>
                    </Link>
                    <dl>
                      <DataRow label="Phone" value={customer.phone ?? '—'} />
                      <DataRow label="Lifetime value" value={money(customer.stats.lifetimeValue)} mono />
                      <DataRow label="Bookings" value={customer.stats.bookingCount} mono />
                      {customer.storeCreditBalance > 0 && (
                        <DataRow label="Store credit" value={money(customer.storeCreditBalance)} mono />
                      )}
                    </dl>
                    {customer.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {customer.tags.map((tag) => (
                          <Badge key={tag} tone="brand">{tag}</Badge>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-ink-muted">Guest record unavailable.</p>
                )}
              </CardBody>
            </Card>

            <Card flush>
              <CardHeader title="Payment" />
              <CardBody>
                <div className="mb-3 flex flex-wrap gap-2">
                  <PaymentStatusBadge status={booking.paymentStatus} />
                  <SourceBadge source={booking.source} />
                  {booking.protection?.purchased && <Badge tone="purple">Peek Protect</Badge>}
                </div>
                <dl>
                  <DataRow label="Subtotal" value={money(booking.totals.subtotal)} mono />
                  {booking.totals.addOnsTotal > 0 && (
                    <DataRow label="Add-ons" value={money(booking.totals.addOnsTotal)} mono />
                  )}
                  {booking.totals.discountTotal > 0 && (
                    <DataRow label="Discounts" value={`−${money(booking.totals.discountTotal)}`} mono />
                  )}
                  {booking.totals.feeBreakdown.map((fee) => (
                    <DataRow key={fee.id} label={fee.label} value={money(fee.amount)} mono />
                  ))}
                  {booking.totals.taxBreakdown.map((tax) => (
                    <DataRow key={tax.id} label={tax.label} value={money(tax.amount)} mono />
                  ))}
                  {booking.totals.tipTotal > 0 && (
                    <DataRow label="Tip" value={money(booking.totals.tipTotal)} mono />
                  )}
                  <div className="mt-1 border-t border-line pt-1.5">
                    <DataRow
                      label={<span className="font-medium text-ink">Total</span>}
                      value={<span className="text-base font-semibold">{money(booking.totals.grandTotal)}</span>}
                      mono
                    />
                    <DataRow label="Paid" value={money(booking.totals.paidTotal)} mono />
                    {booking.totals.refundedTotal > 0 && (
                      <DataRow label="Refunded" value={money(booking.totals.refundedTotal)} mono />
                    )}
                    {booking.totals.balanceDue > 0 && (
                      <DataRow
                        label={<span className="text-critical">Balance due</span>}
                        value={<span className="text-critical">{money(booking.totals.balanceDue)}</span>}
                        mono
                      />
                    )}
                  </div>
                </dl>

                {booking.totals.depositTotal > 0 && (
                  <Alert tone="info" className="mt-3" title={`${money(booking.totals.depositTotal)} security hold`}>
                    {payments.some((p) => p.intent === 'deposit_hold' && p.releasedAt)
                      ? 'Released after the gear came back.'
                      : 'Authorized on the card, not captured. Releases automatically after return.'}
                  </Alert>
                )}
              </CardBody>
            </Card>

            {policy && (
              <Card flush>
                <CardHeader title="Policy" description={policy.name} />
                <CardBody>
                  <ul className="space-y-1.5 text-xs text-ink-muted">
                    {policy.cancellationWindows.map((window) => (
                      <li key={window.label} className="flex justify-between gap-3">
                        <span>{window.label}</span>
                        <span className="tnum shrink-0 font-medium text-ink">{window.refundPercent}%</span>
                      </li>
                    ))}
                    {policy.cancellationWindows.length === 0 && <li>Non-refundable — reschedule only.</li>}
                  </ul>
                  {cancelQuote && booking.status !== 'cancelled' && (
                    <Alert tone="neutral" className="mt-3">
                      Cancelling now: <strong>{money(cancelQuote.refundAmount || cancelQuote.storeCreditAmount)}</strong>{' '}
                      back to the guest.
                    </Alert>
                  )}
                </CardBody>
              </Card>
            )}
          </>
        }
        main={
          <div className="space-y-4">
            {booking.totals.balanceDue > 0 && (
              <Alert tone="caution" title={`${money(booking.totals.balanceDue)} outstanding`}>
                Collect before the guest arrives, or the front desk will have to chase it at handover.
              </Alert>
            )}

            <Card flush>
              <CardHeader title="Items" description={`${booking.items.length} product${booking.items.length === 1 ? '' : 's'}`} />
              <div className="divide-y divide-line">
                {booking.items.map((item) => (
                  <div key={item.id} className="p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          href={`/catalog/${item.productId}`}
                          className="text-sm font-semibold text-ink hover:underline"
                        >
                          {item.productName}
                        </Link>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {formatDateTime(item.startAt)} · {formatDuration(item.durationMinutes)}
                        </p>
                      </div>
                      <p className="tnum shrink-0 text-sm font-semibold text-ink">{money(item.subtotal)}</p>
                    </div>

                    <dl className="mt-3 rounded-lg bg-surface-sunken p-3">
                      {item.lines.map((line) => (
                        <div key={line.id}>
                          <DataRow
                            label={`${line.quantity} × ${line.ratePlanName}`}
                            value={money(line.total)}
                            mono
                          />
                          {line.priceAdjustments.length > 0 && (
                            <ul className="mb-1 ml-3 space-y-0.5">
                              {line.priceAdjustments.map((adjustment, index) => (
                                <li key={index} className="flex justify-between text-[11px] text-ink-subtle">
                                  <span>{adjustment.label}</span>
                                  <span className="tnum">
                                    {adjustment.deltaPerUnit > 0 ? '+' : ''}
                                    {money(adjustment.deltaPerUnit)} / unit
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ))}
                      {item.addOns.map((addOn) => (
                        <DataRow
                          key={addOn.id}
                          label={
                            <span>
                              {addOn.quantity} × {addOn.name}
                              {addOn.addedAfterBooking && (
                                <Badge tone="brand" size="sm" className="ml-1.5">Upsell</Badge>
                              )}
                            </span>
                          }
                          value={money(addOn.total)}
                          mono
                        />
                      ))}
                    </dl>

                    {(resources.length > 0 || staff.length > 0) && (
                      <div className="mt-3 flex flex-wrap gap-4 text-xs">
                        {resources.length > 0 && (
                          <div className="flex items-center gap-1.5">
                            <Package className="h-3.5 w-3.5 text-ink-subtle" />
                            <span className="text-ink-muted">
                              {resources.map((r) => r.code).join(', ')}
                            </span>
                          </div>
                        )}
                        {staff.length > 0 && (
                          <div className="flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5 text-ink-subtle" />
                            <span className="text-ink-muted">
                              {staff.map((s) => `${s!.firstName} ${s!.lastName}`).join(', ')}
                            </span>
                          </div>
                        )}
                        {location && (
                          <div className="flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5 text-ink-subtle" />
                            <span className="text-ink-muted">{location.name}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Card>

            <Card flush>
              <CardHeader
                title="Participants"
                description={`${count(booking.participants.length)} on this booking`}
                action={<WaiverBadge status={booking.waiverStatus} />}
              />
              {booking.participants.length === 0 ? (
                <EmptyState title="No named participants" description="This product does not collect participant details." />
              ) : (
                <ul className="divide-y divide-line">
                  {booking.participants.map((participant) => {
                    const signature = waivers.find((w) => w.participantId === participant.id);
                    return (
                      <li key={participant.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                        <div className="flex min-w-0 items-center gap-3">
                          <Avatar name={`${participant.firstName} ${participant.lastName}`} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate text-sm text-ink">
                              {participant.firstName} {participant.lastName}
                            </p>
                            <p className="text-xs capitalize text-ink-subtle">{participant.type}</p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {signature ? (
                            <Badge tone="positive">Signed {formatRelative(signature.signedAt, now)}</Badge>
                          ) : (
                            <Badge tone="critical">Waiver outstanding</Badge>
                          )}
                          {participant.checkedIn && <Badge tone="info">Checked in</Badge>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            <Card flush>
              <CardHeader title="Activity" description="Everything that happened to this booking" />
              <CardBody>
                <Timeline items={timeline} />
              </CardBody>
            </Card>

            {messages.length > 0 && (
              <Card flush>
                <CardHeader title="Messages" description={`${count(messages.length)} sent to this guest`} />
                <ul className="divide-y divide-line">
                  {messages.slice(0, 8).map((message) => (
                    <li key={message.id} className="px-4 py-3 sm:px-5">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="text-sm font-medium text-ink">
                          {message.subject ?? `${humanize(message.channel)} message`}
                        </p>
                        <span className="shrink-0 text-xs text-ink-subtle">
                          {formatRelative(message.queuedAt, now)}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-ink-muted">{message.body}</p>
                      <div className="mt-1.5 flex gap-1.5">
                        <Badge tone="neutral" size="sm">{humanize(message.channel)}</Badge>
                        <Badge tone={message.status === 'failed' || message.status === 'bounced' ? 'critical' : 'positive'} size="sm">
                          {humanize(message.status)}
                        </Badge>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            <Card flush>
              <CardHeader title="Booking detail" />
              <CardBody>
                <DefinitionList
                  columns={3}
                  items={[
                    { label: 'Reference', value: booking.code },
                    { label: 'Source', value: humanize(booking.source) },
                    { label: 'Location', value: location?.name ?? '—' },
                    { label: 'Created', value: formatDateTime(booking.createdAt) },
                    { label: 'Starts', value: formatDateTime(booking.startAt) },
                    { label: 'Ends', value: formatDateTime(booking.endAt) },
                    ...(booking.externalRef ? [{ label: 'External reference', value: booking.externalRef }] : []),
                    ...(booking.attribution?.source
                      ? [{
                          label: 'Attribution',
                          value: `${booking.attribution.source} / ${booking.attribution.medium ?? '—'}${booking.attribution.campaign ? ` / ${booking.attribution.campaign}` : ''}`,
                          span: true,
                        }]
                      : []),
                  ]}
                />
              </CardBody>
            </Card>
          </div>
        }
      />
    </>
  );
}
