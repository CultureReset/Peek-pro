import Link from 'next/link';
import { ArrowRight, Megaphone, Tag, Timer, Zap } from 'lucide-react';
import { getRepository } from '@peek/data';
import {
  Badge,
  BarList,
  Card,
  CardBody,
  CardHeader,
  PageHeader,
  Progress,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { money, moneyCompact, count, percent } from '@/lib/format';

export const metadata = { title: 'Marketing' };

/**
 * Growth overview.
 *
 * Everything here recovers revenue that was already within reach — abandoned
 * carts, sold-out waitlists, lapsed guests — which is why it is grouped away
 * from acquisition. Recovered revenue is the shared unit of measure.
 */
export default function MarketingPage() {
  const repo = getRepository();

  const campaigns = repo.data.recoveryCampaigns;
  const recovered = campaigns.reduce((sum, c) => sum + c.stats.recoveredRevenue, 0);
  const triggered = campaigns.reduce((sum, c) => sum + c.stats.triggered, 0);
  const recoveredCount = campaigns.reduce((sum, c) => sum + c.stats.recovered, 0);

  const promoRevenue = repo.data.promoCodes.reduce((sum, p) => sum + p.revenueGenerated, 0);
  const flashRevenue = repo.data.flashSales.reduce((sum, f) => sum + f.revenueGenerated, 0);

  const waitlist = repo.data.waitlistEntries;
  const converted = waitlist.filter((w) => w.status === 'converted').length;
  const waitlistConversion = waitlist.length > 0 ? converted / waitlist.length : 0;

  const affiliateRevenue = repo.data.affiliates.reduce((sum, a) => sum + a.stats.revenue, 0);
  const membershipMrr = repo.data.membershipPlans.reduce((sum, p) => sum + p.mrr, 0);

  const channels = [
    { key: 'recovery', label: 'Abandoned booking recovery', value: recovered, href: '/marketing/abandoned' },
    { key: 'promos', label: 'Promo codes', value: promoRevenue, href: '/marketing/promo-codes' },
    { key: 'flash', label: 'Flash sales', value: flashRevenue, href: '/marketing/flash-sales' },
    { key: 'affiliates', label: 'Affiliate partners', value: affiliateRevenue, href: '/affiliates' },
  ];
  const totalAttributed = channels.reduce((sum, c) => sum + c.value, 0);

  const live = repo.data.flashSales.filter((f) => f.status === 'live');

  return (
    <>
      <PageHeader
        title="Marketing"
        description="Recover the revenue you nearly had, and give the guests you already have a reason to come back."
      />
      <ModuleChrome
        moduleKey="marketing"
        badges={{
          abandoned: repo.data.carts.filter((c) => c.status === 'abandoned').length,
          promos: repo.data.promoCodes.filter((p) => p.active).length,
          flash: live.length,
        }}
      />

      <StatGrid columns={4} className="mb-4">
        <StatCard
          label="Revenue recovered"
          value={money(recovered, { compactWhole: true })}
          hint={`${count(recoveredCount)} carts brought back`}
          icon={<Timer className="h-4 w-4" />}
        />
        <StatCard
          label="Promo-driven revenue"
          value={money(promoRevenue, { compactWhole: true })}
          icon={<Tag className="h-4 w-4" />}
        />
        <StatCard
          label="Waitlist conversion"
          value={percent(waitlistConversion)}
          hint={`${count(converted)} of ${count(waitlist.length)} entries`}
        />
        <StatCard
          label="Membership MRR"
          value={money(membershipMrr, { compactWhole: true })}
          icon={<Zap className="h-4 w-4" />}
        />
      </StatGrid>

      <div className="mb-4 grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card flush>
          <CardHeader title="Recovery campaigns" description="Abandoned Bookings 2.0 ladders" />
          <div className="divide-y divide-line">
            {campaigns.map((campaign) => {
              const openRate = campaign.stats.delivered > 0 ? campaign.stats.opened / campaign.stats.delivered : 0;
              const recoveryRate =
                campaign.stats.triggered > 0 ? campaign.stats.recovered / campaign.stats.triggered : 0;

              return (
                <div key={campaign.id} className="px-4 py-3.5 sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-ink">{campaign.name}</p>
                        <Badge tone={campaign.active ? 'positive' : 'neutral'} dot>
                          {campaign.active ? 'Live' : 'Paused'}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {count(campaign.touches.length)} touches · abandons after{' '}
                        {campaign.abandonAfterMinutes} min · stops {campaign.stopWithinHoursOfStart}h before start
                      </p>
                    </div>
                    <p className="tnum shrink-0 text-sm font-semibold text-positive">
                      {money(campaign.stats.recoveredRevenue, { compactWhole: true })}
                    </p>
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {campaign.touches.map((touch) => (
                      <Badge key={touch.step} tone="neutral" size="sm" variant="outline">
                        #{touch.step} {touch.channel} · +{Math.round(touch.delayMinutes / 60)}h
                        {touch.incentive && ` · ${(touch.incentive.value / 100).toFixed(0)}% off`}
                      </Badge>
                    ))}
                  </div>

                  <dl className="mt-3 grid grid-cols-4 gap-2 rounded-lg bg-surface-sunken p-2.5 text-center">
                    <div>
                      <dt className="text-[10px] text-ink-subtle">Triggered</dt>
                      <dd className="tnum text-sm font-semibold text-ink">{count(campaign.stats.triggered)}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] text-ink-subtle">Open rate</dt>
                      <dd className="tnum text-sm font-semibold text-ink">{percent(openRate)}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] text-ink-subtle">Recovered</dt>
                      <dd className="tnum text-sm font-semibold text-ink">{count(campaign.stats.recovered)}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] text-ink-subtle">Recovery rate</dt>
                      <dd className="tnum text-sm font-semibold text-positive">{percent(recoveryRate, 1)}</dd>
                    </div>
                  </dl>
                </div>
              );
            })}
          </div>
        </Card>

        <div className="space-y-4">
          <Card flush>
            <CardHeader title="Attributed revenue" description="By growth lever" />
            <CardBody>
              <BarList
                items={channels.map((c) => ({
                  key: c.key,
                  label: c.label,
                  value: c.value,
                  share: totalAttributed > 0 ? c.value / totalAttributed : 0,
                }))}
                formatValue={(v) => moneyCompact(v)}
              />
            </CardBody>
          </Card>

          {live.length > 0 && (
            <Card flush>
              <CardHeader title="Live now" description="Flash sales currently running" />
              <ul className="divide-y divide-line">
                {live.map((sale) => (
                  <li key={sale.id} className="px-4 py-3">
                    <p className="text-sm font-medium text-ink">{sale.name}</p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {sale.discount.kind === 'percent'
                        ? `${(sale.discount.value / 100).toFixed(0)}% off`
                        : `${money(sale.discount.value)} off`}{' '}
                      · {money(sale.revenueGenerated, { compactWhole: true })} so far
                    </p>
                    {sale.inventoryCap && (
                      <>
                        <Progress className="mt-2" value={sale.soldCount} max={sale.inventoryCap} tone="caution" />
                        <p className="tnum mt-1 text-[10px] text-ink-subtle">
                          {count(sale.soldCount)} of {count(sale.inventoryCap)} sale spots taken
                        </p>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { href: '/marketing/abandoned', icon: <Timer className="h-4 w-4" />, title: 'Abandoned bookings', detail: `${count(repo.data.carts.filter((c) => c.status === 'abandoned').length)} carts in recovery` },
          { href: '/marketing/promo-codes', icon: <Tag className="h-4 w-4" />, title: 'Promo codes', detail: `${count(repo.data.promoCodes.filter((p) => p.active).length)} active` },
          { href: '/marketing/flash-sales', icon: <Zap className="h-4 w-4" />, title: 'Flash sales', detail: `${count(live.length)} live now` },
          { href: '/waitlists', icon: <Megaphone className="h-4 w-4" />, title: 'Waitlists', detail: `${count(waitlist.filter((w) => w.status === 'waiting').length)} waiting` },
        ].map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="group flex items-center gap-3 rounded-card border border-line bg-surface p-3.5 shadow-card transition-shadow hover:shadow-raised"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300">
              {item.icon}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium text-ink">{item.title}</span>
              <span className="block truncate text-xs text-ink-muted">{item.detail}</span>
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5" />
          </Link>
        ))}
      </div>
    </>
  );
}
