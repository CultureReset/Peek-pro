import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, TrendingUp } from 'lucide-react';
import {
  addDays,
  buildStatement,
  dateKey,
  describeCommission,
  formatDate,
  trackingLink,
} from '@peek/core';
import { getRepository } from '@peek/data';
import { Alert, Badge, Card, CardBody, CardHeader, StatCard, StatGrid } from '@peek/ui';
import { money, count, percent } from '@/lib/format';
import { PartnerLinks } from '@/components/partner/partner-links';

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const affiliate = getRepository().data.affiliates.find(
    (entry) => entry.refCode.toUpperCase() === code.toUpperCase(),
  );
  return { title: affiliate ? `${affiliate.name} · Partner portal` : 'Partner portal' };
}

/**
 * A partner's own dashboard.
 *
 * Structured around the two questions a partner actually has — what am I owed,
 * and is my link working — rather than around the operator's data model.
 *
 * Commission is computed here by the same `buildStatement` the operator's
 * Affiliate Hub uses. That matters more than it sounds: when a partner's
 * portal and the operator's screen disagree about a number, the partner is
 * always the one who notices, and the conversation is expensive.
 */
export default async function PartnerDashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ days?: string }>;
}) {
  const { code } = await params;
  const { days } = await searchParams;
  const repo = getRepository();

  const affiliate = repo.data.affiliates.find(
    (entry) => entry.refCode.toUpperCase() === code.toUpperCase(),
  );
  if (!affiliate || !affiliate.portalEnabled || affiliate.status === 'terminated') notFound();

  const windowDays = Number(days) || 90;
  const now = new Date().toISOString();
  const range = { from: dateKey(addDays(now, -windowDays)), to: dateKey(now) };

  // Only this partner's bookings ever reach this page. The scoping is the whole
  // security model of the portal, so it happens once, here, at the source.
  const referred = repo.data.bookings.filter((booking) => booking.affiliateId === affiliate.id);
  const statement = buildStatement(affiliate, referred, range);

  const products = repo.data.products.filter(
    (product) =>
      product.status === 'active' &&
      (affiliate.productIds.length === 0 || affiliate.productIds.includes(product.id)),
  );

  const bookingById = new Map(referred.map((booking) => [booking.id, booking]));

  return (
    <>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            href="/partner"
            className="mb-1.5 inline-flex items-center gap-1 text-xs text-ink-subtle transition-colors hover:text-ink"
          >
            <ArrowLeft className="h-3 w-3" />
            Sign out
          </Link>
          <h1 className="text-xl font-semibold tracking-[-0.01em] text-ink">{affiliate.name}</h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            {affiliate.companyName ? `${affiliate.companyName} · ` : ''}
            {describeCommission(affiliate.commission, affiliate.stats.bookings)}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Badge tone={affiliate.status === 'active' ? 'positive' : 'caution'} dot>
            {affiliate.status === 'active' ? 'Active' : 'Paused'}
          </Badge>
          {/* Period switching lives in the URL, so a statement is shareable. */}
          <nav className="flex rounded-lg border border-line p-0.5">
            {[30, 90, 365].map((option) => (
              <Link
                key={option}
                href={`/partner/${affiliate.refCode}?days=${option}`}
                className={
                  windowDays === option
                    ? 'rounded-md bg-ink px-2.5 py-1 text-xs font-medium text-surface'
                    : 'rounded-md px-2.5 py-1 text-xs text-ink-muted transition-colors hover:text-ink'
                }
              >
                {option === 365 ? '1y' : `${option}d`}
              </Link>
            ))}
          </nav>
        </div>
      </div>

      {affiliate.status === 'paused' && (
        <Alert tone="caution" className="mb-4" title="Your account is paused">
          Existing bookings still earn commission, but new referrals will not be tracked until this
          is lifted. Get in touch and we will sort it out.
        </Alert>
      )}

      <StatGrid columns={4} className="mb-5">
        <StatCard
          label="Ready to pay"
          value={money(statement.accrued, { compactWhole: true })}
          hint="Trips that have happened"
        />
        <StatCard
          label="Still to travel"
          value={money(statement.pending, { compactWhole: true })}
          hint="Could still cancel"
        />
        <StatCard label="Bookings" value={count(statement.bookingCount)} />
        <StatCard
          label="Conversion"
          value={affiliate.stats.clicks > 0 ? percent(statement.conversionRate, 1) : '—'}
          hint={`${count(affiliate.stats.clicks)} clicks all time`}
          icon={<TrendingUp className="h-4 w-4" />}
        />
      </StatGrid>

      {/* Conversion is the number a partner can actually act on. */}
      {affiliate.stats.clicks > 200 && statement.conversionRate < 0.01 && (
        <Alert tone="info" className="mb-4" title="Plenty of clicks, few bookings">
          {count(affiliate.stats.clicks)} people have followed your link and{' '}
          {count(statement.bookingCount)} have booked. That usually means the link lands somewhere
          people are not ready to buy — a link straight to a specific experience converts far better
          than one to the general page.
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card flush>
          <CardHeader
            title="Your bookings"
            description={`${formatDate(range.from)} – ${formatDate(range.to)}`}
          />

          {statement.lines.length === 0 ? (
            <CardBody>
              <p className="text-sm text-ink-muted">
                No bookings in this period. Try a longer window, or check that your link carries your
                referral code.
              </p>
            </CardBody>
          ) : (
            <ul className="divide-y divide-line">
              {statement.lines.map((line) => {
                const booking = bookingById.get(line.bookingId);
                return (
                  <li key={line.bookingId} className="px-4 py-3 sm:px-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="tnum text-sm font-medium text-ink">{line.bookingCode}</span>
                          <Badge
                            tone={
                              line.status === 'accrued'
                                ? 'positive'
                                : line.status === 'pending'
                                  ? 'neutral'
                                  : 'caution'
                            }
                            size="sm"
                          >
                            {line.status === 'accrued'
                              ? 'Payable'
                              : line.status === 'pending'
                                ? 'To travel'
                                : 'No commission'}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {booking?.items[0]?.productName ?? 'Booking'}
                          {booking ? ` · ${formatDate(booking.startAt)}` : ''}
                          {' · '}
                          {money(line.commissionable)} commissionable
                        </p>
                        {/* Say why a booking paid nothing rather than hiding it. */}
                        {line.reason && (
                          <p className="mt-0.5 text-xs text-ink-subtle">{line.reason}</p>
                        )}
                      </div>

                      <p className="tnum shrink-0 text-sm font-semibold text-ink">
                        {money(line.amount)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <div className="space-y-4">
          <PartnerLinks
            refCode={affiliate.refCode}
            products={products.map((product) => ({
              slug: product.slug,
              name: product.name,
              link: trackingLink('https://book.example.com', affiliate.refCode, {
                productSlug: product.slug,
              }),
            }))}
            generalLink={trackingLink('https://book.example.com', affiliate.refCode)}
          />

          <Card flush>
            <CardHeader title="Your agreement" />
            <CardBody className="space-y-2 text-xs">
              <p className="text-ink-muted">
                <span className="font-medium text-ink">Rate:</span>{' '}
                {describeCommission(affiliate.commission, affiliate.stats.bookings)}
              </p>
              <p className="text-ink-muted">
                <span className="font-medium text-ink">Calculated on:</span>{' '}
                {affiliate.commission.basis === 'gross'
                  ? 'the total the guest pays, excluding refundable deposits'
                  : 'the ticket price and add-ons, before tax and fees'}
              </p>
              <p className="text-ink-muted">
                <span className="font-medium text-ink">Paid by:</span> {affiliate.payoutMethod}
              </p>
              {affiliate.productIds.length > 0 && (
                <p className="text-ink-muted">
                  <span className="font-medium text-ink">Applies to:</span>{' '}
                  {affiliate.productIds.length} of our experiences
                </p>
              )}
              {affiliate.commission.kind === 'tiered' && affiliate.commission.tiers && (
                <div className="rounded-lg bg-surface-sunken p-2.5">
                  <p className="mb-1 font-medium text-ink">Volume tiers</p>
                  <ul className="space-y-0.5 text-ink-muted">
                    {[...affiliate.commission.tiers]
                      .sort((a, b) => a.minBookings - b.minBookings)
                      .map((tier) => (
                        <li key={tier.minBookings}>
                          From {tier.minBookings} bookings: {(tier.value / 100).toFixed(1)}%
                          {affiliate.stats.bookings >= tier.minBookings && (
                            <span className="ml-1 text-positive">· reached</span>
                          )}
                        </li>
                      ))}
                  </ul>
                  <p className="mt-1.5 text-[11px] text-ink-subtle">
                    A tier applies to bookings from the point you reach it, not retroactively.
                  </p>
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}

export const dynamic = 'force-dynamic';
