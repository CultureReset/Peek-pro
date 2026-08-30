import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Mail, MessageSquare, Phone } from 'lucide-react';
import { formatDate, formatDateTime, formatRelative } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Alert,
  Avatar,
  Badge,
  Card,
  CardBody,
  CardHeader,
  DataRow,
  EmptyState,
  PageHeader,
  SplitLayout,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { BookingStatusBadge, PaymentStatusBadge } from '@/components/common/status';
import { money, count, humanize } from '@/lib/format';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const customer = getRepository().index.customerById.get(id);
  return { title: customer ? `${customer.firstName} ${customer.lastName}` : 'Customer' };
}

/**
 * A guest's full history — bookings, money, waivers, reviews and conversations
 * in one place, which is what a front-desk person needs when the phone rings.
 */
export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const repo = getRepository();
  const detail = repo.getCustomerDetail(id);
  if (!detail) notFound();

  const { customer, bookings, payments, reviews, waivers, threads, storeCredits, membership } = detail;
  const now = new Date().toISOString();

  const plan = membership ? repo.data.membershipPlans.find((p) => p.id === membership.planId) : undefined;
  const upcoming = bookings.filter((b) => b.startAt >= now && b.status !== 'cancelled');
  const activeCredit = storeCredits.filter((c) => c.status === 'active');

  const productCounts = new Map<string, number>();
  for (const booking of bookings) {
    for (const item of booking.items) {
      productCounts.set(item.productName, (productCounts.get(item.productName) ?? 0) + 1);
    }
  }
  const favourite = [...productCounts.entries()].sort((a, b) => b[1] - a[1])[0];

  return (
    <>
      <PageHeader
        breadcrumb={
          <Link href="/customers" className="inline-flex items-center gap-1 hover:text-ink">
            <ArrowLeft className="h-3 w-3" />
            Customers
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-2.5">
            {customer.firstName} {customer.lastName}
            {customer.blocked && <Badge tone="critical">Blocked</Badge>}
            {plan && <Badge tone="purple">{plan.name}</Badge>}
          </span>
        }
        description={customer.email}
        actions={
          <>
            <a
              href={`mailto:${customer.email}`}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 text-sm font-medium text-ink shadow-sm transition-colors hover:bg-surface-sunken"
            >
              <Mail className="h-4 w-4" />
              Email
            </a>
            <Link
              href="/communications"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-700"
            >
              <MessageSquare className="h-4 w-4" />
              Message
            </Link>
          </>
        }
      />

      {customer.blocked && (
        <Alert tone="critical" className="mb-4" title="This guest is blocked from booking online">
          {customer.blockedReason ?? 'No reason recorded.'}
        </Alert>
      )}

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Lifetime value" value={money(customer.stats.lifetimeValue)} />
        <StatCard
          label="Bookings"
          value={count(customer.stats.bookingCount)}
          hint={`${count(customer.stats.completedCount)} completed`}
        />
        <StatCard label="Average order" value={money(customer.stats.averageOrderValue)} />
        <StatCard
          label="Tips given"
          value={money(customer.stats.totalTips)}
          hint={favourite ? `Favourite: ${favourite[0]}` : undefined}
        />
      </StatGrid>

      <SplitLayout
        aside={
          <>
            <Card flush>
              <CardHeader title="Contact" />
              <CardBody className="space-y-3">
                <div className="flex items-center gap-3">
                  <Avatar name={`${customer.firstName} ${customer.lastName}`} src={customer.avatarUrl} size="lg" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">
                      {customer.firstName} {customer.lastName}
                    </p>
                    <p className="text-xs text-ink-muted">
                      Guest since {customer.firstBookedAt ? formatDate(customer.firstBookedAt) : formatDate(customer.createdAt)}
                    </p>
                  </div>
                </div>
                <dl>
                  <DataRow label="Email" value={customer.email} />
                  <DataRow
                    label="Phone"
                    value={
                      customer.phone ? (
                        <a href={`tel:${customer.phone}`} className="inline-flex items-center gap-1 hover:underline">
                          <Phone className="h-3 w-3" />
                          {customer.phone}
                        </a>
                      ) : (
                        '—'
                      )
                    }
                  />
                  <DataRow label="Source" value={humanize(customer.source)} />
                  <DataRow label="Last booked" value={customer.lastBookedAt ? formatRelative(customer.lastBookedAt, now) : 'Never'} />
                </dl>
                {customer.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {customer.tags.map((tag) => (
                      <Badge key={tag} tone="brand">{tag}</Badge>
                    ))}
                  </div>
                )}
              </CardBody>
            </Card>

            <Card flush>
              <CardHeader title="Marketing consent" />
              <CardBody>
                <dl>
                  <DataRow
                    label="Email"
                    value={<Badge tone={customer.marketingOptIn.email ? 'positive' : 'neutral'}>{customer.marketingOptIn.email ? 'Opted in' : 'No'}</Badge>}
                  />
                  <DataRow
                    label="SMS"
                    value={<Badge tone={customer.marketingOptIn.sms ? 'positive' : 'neutral'}>{customer.marketingOptIn.sms ? 'Opted in' : 'No'}</Badge>}
                  />
                  <DataRow
                    label="WhatsApp"
                    value={<Badge tone={customer.marketingOptIn.whatsapp ? 'positive' : 'neutral'}>{customer.marketingOptIn.whatsapp ? 'Opted in' : 'No'}</Badge>}
                  />
                </dl>
              </CardBody>
            </Card>

            {(activeCredit.length > 0 || membership) && (
              <Card flush>
                <CardHeader title="Balances & membership" />
                <CardBody className="space-y-3">
                  {activeCredit.length > 0 && (
                    <div>
                      <p className="text-xs text-ink-muted">Store credit</p>
                      <p className="tnum text-lg font-semibold text-positive">
                        {money(customer.storeCreditBalance)}
                      </p>
                      {activeCredit[0].expiresAt && (
                        <p className="text-xs text-ink-subtle">
                          Expires {formatDate(activeCredit[0].expiresAt)}
                        </p>
                      )}
                    </div>
                  )}
                  {membership && plan && (
                    <div>
                      <p className="text-xs text-ink-muted">Membership</p>
                      <p className="text-sm font-medium text-ink">{plan.name}</p>
                      <p className="text-xs text-ink-subtle">
                        {humanize(membership.status)}
                        {membership.renewsAt && ` · renews ${formatDate(membership.renewsAt)}`}
                      </p>
                    </div>
                  )}
                </CardBody>
              </Card>
            )}
          </>
        }
        main={
          <div className="space-y-4">
            {upcoming.length > 0 && (
              <Card flush>
                <CardHeader title="Upcoming" description={`${count(upcoming.length)} booked`} />
                <ul className="divide-y divide-line">
                  {upcoming.map((booking) => (
                    <li key={booking.id}>
                      <Link
                        href={`/bookings/${booking.id}`}
                        className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-surface-sunken/60 sm:px-5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink">{booking.items[0]?.productName}</p>
                          <p className="text-xs text-ink-muted">{formatDateTime(booking.startAt)}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="tnum text-sm text-ink">{money(booking.totals.grandTotal)}</span>
                          <BookingStatusBadge status={booking.status} />
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            <Card flush>
              <CardHeader title="Booking history" description={`${count(bookings.length)} all time`} />
              {bookings.length === 0 ? (
                <EmptyState title="No bookings yet" />
              ) : (
                <ul className="divide-y divide-line">
                  {bookings.slice(0, 15).map((booking) => (
                    <li key={booking.id}>
                      <Link
                        href={`/bookings/${booking.id}`}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-surface-sunken/60 sm:px-5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm text-ink">{booking.items[0]?.productName}</p>
                          <p className="tnum text-xs text-ink-subtle">
                            {booking.code} · {formatDate(booking.startAt)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="tnum text-sm text-ink-muted">{money(booking.totals.grandTotal)}</span>
                          <BookingStatusBadge status={booking.status} />
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <div className="grid gap-4 lg:grid-cols-2">
              <Card flush>
                <CardHeader title="Payments" description={`${count(payments.length)} transactions`} />
                {payments.length === 0 ? (
                  <EmptyState title="No payments" />
                ) : (
                  <ul className="divide-y divide-line">
                    {payments.slice(0, 8).map((payment) => (
                      <li key={payment.id} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
                        <div className="min-w-0">
                          <p className="tnum text-sm text-ink">{money(payment.amount)}</p>
                          <p className="truncate text-xs text-ink-subtle">
                            {humanize(payment.method)}
                            {payment.card && ` ···· ${payment.card.last4}`} ·{' '}
                            {formatDate(payment.createdAt)}
                          </p>
                        </div>
                        <Badge
                          tone={
                            payment.state === 'succeeded'
                              ? 'positive'
                              : payment.state === 'refunded' || payment.state === 'failed'
                                ? 'critical'
                                : 'neutral'
                          }
                          size="sm"
                        >
                          {humanize(payment.state)}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card flush>
                <CardHeader title="Waivers" description={`${count(waivers.length)} signed`} />
                {waivers.length === 0 ? (
                  <EmptyState title="No waivers on file" />
                ) : (
                  <ul className="divide-y divide-line">
                    {waivers.slice(0, 8).map((waiver) => {
                      const template = repo.data.waiverTemplates.find((t) => t.id === waiver.templateId);
                      return (
                        <li key={waiver.id} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
                          <div className="min-w-0">
                            <p className="truncate text-sm text-ink">{waiver.signerName}</p>
                            <p className="truncate text-xs text-ink-subtle">
                              {template?.name} v{waiver.templateVersion} · {formatDate(waiver.signedAt)}
                            </p>
                          </div>
                          <Badge tone="positive" size="sm">{humanize(waiver.channel)}</Badge>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
            </div>

            {reviews.length > 0 && (
              <Card flush>
                <CardHeader title="Reviews left" description={`${count(reviews.length)} reviews`} />
                <ul className="divide-y divide-line">
                  {reviews.map((review) => (
                    <li key={review.id} className="px-4 py-3 sm:px-5">
                      <div className="flex items-center gap-2">
                        <span className="text-sm text-caution">{'★'.repeat(review.rating)}<span className="text-ink-subtle">{'★'.repeat(5 - review.rating)}</span></span>
                        <span className="text-sm font-medium text-ink">{review.title}</span>
                      </div>
                      <p className="mt-1 text-sm text-ink-muted">{review.body}</p>
                      <p className="mt-1 text-xs text-ink-subtle">
                        {repo.index.productById.get(review.productId)?.name} · {formatDate(review.createdAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {threads.length > 0 && (
              <Card flush>
                <CardHeader title="Conversations" description={`${count(threads.length)} threads`} />
                <ul className="divide-y divide-line">
                  {threads.map((thread) => (
                    <li key={thread.id} className="px-4 py-3 sm:px-5">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="truncate text-sm text-ink">{thread.subject ?? humanize(thread.channel)}</p>
                        <span className="shrink-0 text-xs text-ink-subtle">
                          {formatRelative(thread.lastMessageAt, now)}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-xs text-ink-muted">{thread.lastMessagePreview}</p>
                      {thread.agentSummary && (
                        <p className="mt-1 rounded-md bg-brand-50 px-2 py-1 text-xs text-brand-800 dark:bg-brand-900/30 dark:text-brand-200">
                          {thread.agentSummary}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        }
      />
    </>
  );
}
