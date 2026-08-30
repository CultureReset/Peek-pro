import { formatDate } from '@peek/core';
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

  const affiliates = [...repo.data.affiliates].sort((a, b) => b.stats.revenue - a.stats.revenue);
  const active = affiliates.filter((a) => a.status === 'active');
  const revenue = affiliates.reduce((sum, a) => sum + a.stats.revenue, 0);
  const owed = affiliates.reduce((sum, a) => sum + a.stats.commissionOwed, 0);
  const paid = affiliates.reduce((sum, a) => sum + a.stats.commissionPaid, 0);
  const bookings = affiliates.reduce((sum, a) => sum + a.stats.bookings, 0);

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
                    <dd className="tnum text-sm font-semibold text-ink">{count(affiliate.stats.bookings)}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-ink-subtle">Conversion</dt>
                    <dd className="tnum text-sm font-semibold text-ink">
                      {percent(affiliate.stats.conversionRate, 1)}
                    </dd>
                  </div>
                </dl>

                <dl>
                  <DataRow label="Revenue referred" value={money(affiliate.stats.revenue)} mono />
                  <DataRow label="Commission earned" value={money(affiliate.stats.commissionEarned)} mono />
                  <DataRow label="Paid to date" value={money(affiliate.stats.commissionPaid)} mono />
                  <div className="mt-1 border-t border-line pt-1.5">
                    <DataRow
                      label={<span className="font-medium text-ink">Owed</span>}
                      value={
                        <span className={affiliate.stats.commissionOwed > 0 ? 'font-semibold text-caution' : 'font-semibold'}>
                          {money(affiliate.stats.commissionOwed)}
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
