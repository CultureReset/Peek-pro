import { formatDate } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Progress,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { money, count, humanize } from '@/lib/format';

export const metadata = { title: 'Promo codes' };

/**
 * Discount codes.
 *
 * Attributed revenue is shown against each code so an operator can see which
 * ones actually drove incremental bookings rather than just handing money back
 * to people who were going to book anyway.
 */
export default function PromoCodesPage() {
  const repo = getRepository();
  const today = new Date().toISOString();

  const codes = [...repo.data.promoCodes].sort((a, b) => b.revenueGenerated - a.revenueGenerated);
  const active = codes.filter((c) => c.active);
  const totalRevenue = codes.reduce((sum, c) => sum + c.revenueGenerated, 0);
  const totalRedemptions = codes.reduce((sum, c) => sum + c.redemptionCount, 0);

  const describe = (code: (typeof codes)[number]) => {
    switch (code.discount.kind) {
      case 'percent':
        return `${(code.discount.value / 100).toFixed(0)}% off${
          code.discount.maxDiscount ? ` (max ${money(code.discount.maxDiscount, { compactWhole: true })})` : ''
        }`;
      case 'fixed':
        return `${money(code.discount.value)} off`;
      case 'bogo':
        return 'Buy one get one';
      case 'free_addon':
        return 'Free add-on';
      default:
        return '—';
    }
  };

  return (
    <>
      <PageHeader
        title="Promo codes"
        description="Discount codes, where they can be used, and what they brought in."
      />
      <ModuleChrome moduleKey="marketing" badges={{ promos: active.length }} />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Active codes" value={count(active.length)} hint={`${count(codes.length)} total`} />
        <StatCard label="Redemptions" value={count(totalRedemptions)} />
        <StatCard label="Attributed revenue" value={money(totalRevenue, { compactWhole: true })} />
        <StatCard
          label="Revenue per redemption"
          value={totalRedemptions > 0 ? money(Math.round(totalRevenue / totalRedemptions)) : '—'}
        />
      </StatGrid>

      <Card flush>
        <CardHeader title="All codes" description="Sorted by attributed revenue" />
        {codes.length === 0 ? (
          <EmptyState title="No promo codes" description="Create one to run a targeted offer." />
        ) : (
          <ul className="divide-y divide-line">
            {codes.map((code) => {
              const expired = code.redeemEnd != null && code.redeemEnd < today;
              const products =
                code.productIds.length === 0
                  ? 'All products'
                  : code.productIds
                      .map((id) => repo.index.productById.get(id)?.name)
                      .filter(Boolean)
                      .join(', ');

              return (
                <li key={code.id} className="px-4 py-3.5 sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="rounded bg-surface-sunken px-2 py-0.5 text-sm font-semibold tracking-wide text-ink">
                          {code.code}
                        </code>
                        <Badge tone="brand">{describe(code)}</Badge>
                        {code.visibility === 'hidden' && (
                          <Badge tone="neutral" size="sm" variant="outline">Hidden</Badge>
                        )}
                        {code.stackable && (
                          <Badge tone="info" size="sm" variant="outline">Stackable</Badge>
                        )}
                        <Badge tone={expired ? 'neutral' : code.active ? 'positive' : 'neutral'} dot>
                          {expired ? 'Expired' : code.active ? 'Active' : 'Paused'}
                        </Badge>
                      </div>
                      <p className="mt-1 text-sm text-ink-muted">{code.name}</p>
                      <p className="mt-0.5 text-xs text-ink-subtle">
                        {products}
                        {code.sources.length > 0 && ` · ${code.sources.map(humanize).join(', ')} only`}
                        {code.minPartySize && ` · parties of ${code.minPartySize}+`}
                        {code.maxRedemptionsPerCustomer &&
                          ` · ${code.maxRedemptionsPerCustomer} per guest`}
                        {code.redeemEnd && ` · redeemable until ${formatDate(code.redeemEnd)}`}
                      </p>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="tnum text-sm font-semibold text-ink">
                        {money(code.revenueGenerated, { compactWhole: true })}
                      </p>
                      <p className="tnum text-xs text-ink-subtle">
                        {count(code.redemptionCount)} redemptions
                      </p>
                    </div>
                  </div>

                  {code.maxRedemptions != null && (
                    <div className="mt-2">
                      <Progress value={code.redemptionCount} max={code.maxRedemptions} />
                      <p className="tnum mt-0.5 text-[10px] text-ink-subtle">
                        {count(code.redemptionCount)} of {count(code.maxRedemptions)} allowed
                      </p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
