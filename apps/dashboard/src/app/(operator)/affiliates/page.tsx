import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { buildStatement, formatDate } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  DataRow,
  EmptyState,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { money, count, humanize, percent } from '@/lib/format';

export const metadata = { title: 'Affiliate Hub' };

const STATUS_TONES = { pending: 'caution', active: 'positive', paused: 'neutral', terminated: 'critical' } as const;

const KIND_LABELS: Record<string, string> = {
  hotel: 'Hotel',
  concierge: 'Concierge desk',
  reseller: 'Reseller',
  influencer: 'Creator',
  agency: 'Agency',
  other: 'Partner',
};

/**
 * Affiliate Hub.
 *
 * Commission owed is the number partners care about and the one operators
 * forget, so it leads. Conversion rate matters too — a hotel sending 4,000
 * clicks and 12 bookings is a link placement problem, not a demand problem.
 */
export default function AffiliatesPage() {
  const repo = getRepository();

  /*
   * Commission is computed live through the same engine the partner's own
   * portal uses, rather than read from the stored roll-up.
   *
   * The stored figures are correct at seed time and drift the moment a booking
   * is taken or cancelled at runtime. When an operator's screen and a partner's
   * screen disagree about what is owed, the partner is the one who notices —
   * so both sides read the same arithmetic rather than two copies of it.
   */
  const ALL_TIME = { from: '2000-01-01', to: '2100-01-01' };
  const statements = new Map(
    repo.data.affiliates.map((affiliate) => [
      affiliate.id,
      buildStatement(
        affiliate,
        repo.data.bookings.filter((booking) => booking.affiliateId === affiliate.id),
        ALL_TIME,
      ),
    ]),
  );

  const affiliates = [...repo.data.affiliates].sort(
    (a, b) => (statements.get(b.id)?.grossRevenue ?? 0) - (statements.get(a.id)?.grossRevenue ?? 0),
  );
  const active = affiliates.filter((a) => a.status === 'active');
  const revenue = affiliates.reduce((sum, a) => sum + (statements.get(a.id)?.grossRevenue ?? 0), 0);
  // Payable is what has travelled, less what has already been settled.
  const owed = affiliates.reduce(
    (sum, a) => sum + Math.max(0, (statements.get(a.id)?.accrued ?? 0) - a.stats.commissionPaid),
    0,
  );
  const paid = affiliates.reduce((sum, a) => sum + a.stats.commissionPaid, 0);
  const bookings = affiliates.reduce((sum, a) => sum + (statements.get(a.id)?.bookingCount ?? 0), 0);

  return (
    <>
      <PageHeader
        title="Affiliate Hub"
        description="Hotels, concierge desks and creators who send you business — and what you owe them."
      />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Active partners" value={count(active.length)} hint={`${count(affiliates.length)} total`} />
        <StatCard label="Partner revenue" value={money(revenue, { compactWhole: true })} hint={`${count(bookings)} bookings`} />
        <StatCard
          label="Commission owed"
          value={money(owed, { compactWhole: true })}
          changeTone={owed > 0 ? 'caution' : 'positive'}
        />
        <StatCard label="Commission paid" value={money(paid, { compactWhole: true })} />
      </StatGrid>

      {affiliates.length === 0 ? (
        <Card flush>
          <EmptyState title="No partners yet" description="Invite a hotel or concierge desk to start referring." />
        </Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {affiliates.map((affiliate) => (
            <Card key={affiliate.id} flush>
              <CardHeader
                title={affiliate.name}
                description={affiliate.companyName ?? affiliate.email}
                action={
                  <div className="flex items-center gap-1.5">
                    <Badge tone="neutral" size="sm" variant="outline">
                      {KIND_LABELS[affiliate.kind] ?? affiliate.kind}
                    </Badge>
                    <Badge tone={STATUS_TONES[affiliate.status]} dot>
                      {humanize(affiliate.status)}
                    </Badge>
                  </div>
                }
              />
              <CardBody className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <code className="rounded bg-surface-sunken px-2 py-0.5 text-xs text-ink">
                    ?ref={affiliate.refCode}
                  </code>
                  <Badge tone="brand" size="sm">
                    {affiliate.commission.kind === 'percent'
                      ? `${(affiliate.commission.value / 100).toFixed(0)}% of ${affiliate.commission.basis}`
                      : `${money(affiliate.commission.value)} per booking`}
                  </Badge>
                  {affiliate.portalEnabled && (
                    <Link
                      href={`/partner/${affiliate.refCode}`}
                      className="inline-flex items-center gap-1 text-xs text-brand-700 hover:underline dark:text-brand-300"
                    >
                      <ExternalLink className="h-3 w-3" />
                      See their portal
                    </Link>
                  )}
                  {affiliate.portalEnabled && (
                    <Badge tone="info" size="sm" variant="outline">Partner portal</Badge>
                  )}
                </div>

                <dl className="grid grid-cols-3 gap-2 rounded-lg bg-surface-sunken p-2.5 text-center">
                  <div>
                    <dt className="text-[10px] text-ink-subtle">Clicks</dt>
                    <dd className="tnum text-sm font-semibold text-ink">{count(affiliate.stats.clicks)}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-ink-subtle">Bookings</dt>
                    <dd className="tnum text-sm font-semibold text-ink">
                      {count(statements.get(affiliate.id)?.bookingCount ?? 0)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-ink-subtle">Conversion</dt>
                    <dd className="tnum text-sm font-semibold text-ink">
                      {percent(statements.get(affiliate.id)?.conversionRate ?? 0, 1)}
                    </dd>
                  </div>
                </dl>

                <dl>
                  <DataRow
                    label="Revenue referred"
                    value={money(statements.get(affiliate.id)?.grossRevenue ?? 0)}
                    mono
                  />
                  <DataRow
                    label="Commission earned"
                    value={money(
                      (statements.get(affiliate.id)?.accrued ?? 0) +
                        (statements.get(affiliate.id)?.pending ?? 0),
                    )}
                    mono
                  />
                  <DataRow
                    label="Still to travel"
                    value={money(statements.get(affiliate.id)?.pending ?? 0)}
                    mono
                  />
                  <DataRow label="Paid to date" value={money(affiliate.stats.commissionPaid)} mono />
                  <div className="mt-1 border-t border-line pt-1.5">
                    <DataRow
                      label={<span className="font-medium text-ink">Owed</span>}
                      value={
                        <span
                          className={
                            (statements.get(affiliate.id)?.accrued ?? 0) - affiliate.stats.commissionPaid > 0
                              ? 'font-semibold text-caution'
                              : 'font-semibold'
                          }
                        >
                          {money(
                            Math.max(
                              0,
                              (statements.get(affiliate.id)?.accrued ?? 0) - affiliate.stats.commissionPaid,
                            ),
                          )}
                        </span>
                      }
                      mono
                    />
                  </div>
                </dl>

                <p className="text-xs text-ink-subtle">
                  Paid by {humanize(affiliate.payoutMethod)}
                  {affiliate.agreementSignedAt
                    ? ` · agreement signed ${formatDate(affiliate.agreementSignedAt)}`
                    : ' · agreement not yet signed'}
                </p>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
