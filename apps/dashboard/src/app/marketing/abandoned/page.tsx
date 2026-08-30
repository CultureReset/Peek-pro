import Link from 'next/link';
import { formatRelative } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Funnel,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { money, count, percent } from '@/lib/format';

export const metadata = { title: 'Abandoned bookings' };

/**
 * Abandoned Bookings 2.0.
 *
 * The ladder is the product: escalating touches across email and SMS, with the
 * incentive held back until the last step so you never discount someone who
 * would have converted anyway.
 */
export default function AbandonedBookingsPage() {
  const repo = getRepository();
  const now = new Date().toISOString();

  const campaigns = repo.data.recoveryCampaigns;
  const carts = repo.data.carts;
  const abandoned = carts.filter((c) => c.status === 'abandoned');
  const converted = carts.filter((c) => c.status === 'converted');

  const totals = campaigns.reduce(
    (acc, campaign) => {
      acc.triggered += campaign.stats.triggered;
      acc.delivered += campaign.stats.delivered;
      acc.opened += campaign.stats.opened;
      acc.clicked += campaign.stats.clicked;
      acc.recovered += campaign.stats.recovered;
      acc.revenue += campaign.stats.recoveredRevenue;
      return acc;
    },
    { triggered: 0, delivered: 0, opened: 0, clicked: 0, recovered: 0, revenue: 0 },
  );

  const funnel = [
    { key: 'triggered', label: 'Carts abandoned', count: totals.triggered, conversion: 1 },
    {
      key: 'delivered',
      label: 'Messages delivered',
      count: totals.delivered,
      conversion: totals.triggered > 0 ? totals.delivered / totals.triggered : 0,
    },
    {
      key: 'opened',
      label: 'Opened',
      count: totals.opened,
      conversion: totals.delivered > 0 ? totals.opened / totals.delivered : 0,
    },
    {
      key: 'clicked',
      label: 'Clicked through',
      count: totals.clicked,
      conversion: totals.opened > 0 ? totals.clicked / totals.opened : 0,
    },
    {
      key: 'recovered',
      label: 'Booking completed',
      count: totals.recovered,
      conversion: totals.clicked > 0 ? totals.recovered / totals.clicked : 0,
    },
  ];

  const valueAtRisk = abandoned.reduce((sum, c) => sum + c.estimatedTotal, 0);
  const averageRecovered = totals.recovered > 0 ? Math.round(totals.revenue / totals.recovered) : 0;

  // Which step in the ladder is actually doing the work.
  const stepPerformance = [1, 2, 3].map((step) => {
    const touches = carts.flatMap((cart) => cart.recoveryTouches.filter((t) => t.step === step));
    const opened = touches.filter((t) => t.openedAt).length;
    const clicked = touches.filter((t) => t.clickedAt).length;
    return {
      step,
      sent: touches.length,
      opened,
      clicked,
      openRate: touches.length > 0 ? opened / touches.length : 0,
      clickRate: touches.length > 0 ? clicked / touches.length : 0,
    };
  });

  return (
    <>
      <PageHeader
        title="Abandoned bookings"
        description="Multi-touch recovery across email and SMS, escalating only when it has to."
      />
      <ModuleChrome moduleKey="marketing" badges={{ abandoned: abandoned.length }} />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Revenue recovered" value={money(totals.revenue, { compactWhole: true })} />
        <StatCard
          label="Recovery rate"
          value={totals.triggered > 0 ? percent(totals.recovered / totals.triggered, 1) : '—'}
        />
        <StatCard label="Value in flight" value={money(valueAtRisk, { compactWhole: true })} hint={`${count(abandoned.length)} open carts`} />
        <StatCard label="Average recovered booking" value={money(averageRecovered)} />
      </StatGrid>

      <Alert tone="info" className="mb-4" title="Why the incentive comes last">
        Steps one and two carry no discount. Only the third touch offers money off, so guests who would have
        finished on their own are never given a reason not to pay full price.
      </Alert>

      <div className="mb-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card flush>
          <CardHeader title="Recovery funnel" description="All campaigns combined" />
          <CardBody>
            <Funnel stages={funnel} />
          </CardBody>
        </Card>

        <Card flush>
          <CardHeader title="Performance by step" description="Which touch does the work" />
          <CardBody>
            <div className="scroll-x">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-line">
                    {['Step', 'Sent', 'Opened', 'Clicked', 'Click rate'].map((header, index) => (
                      <th
                        key={header}
                        className={
                          'px-2 py-2 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle ' +
                          (index === 0 ? 'text-left' : 'text-right')
                        }
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {stepPerformance.map((row) => (
                    <tr key={row.step} className="border-b border-line/70 last:border-0">
                      <td className="px-2 py-2 font-medium text-ink">
                        Touch {row.step}
                        {row.step === 3 && (
                          <Badge tone="caution" size="sm" className="ml-2">With offer</Badge>
                        )}
                      </td>
                      <td className="tnum px-2 py-2 text-right text-ink-muted">{count(row.sent)}</td>
                      <td className="tnum px-2 py-2 text-right text-ink-muted">{count(row.opened)}</td>
                      <td className="tnum px-2 py-2 text-right text-ink-muted">{count(row.clicked)}</td>
                      <td className="tnum px-2 py-2 text-right font-medium text-ink">
                        {percent(row.clickRate, 1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card flush>
          <CardHeader title="Campaigns" description="Ladders and their configuration" />
          <div className="divide-y divide-line">
            {campaigns.map((campaign) => (
              <div key={campaign.id} className="px-4 py-3.5 sm:px-5">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-ink">{campaign.name}</p>
                  <Badge tone={campaign.active ? 'positive' : 'neutral'} dot>
                    {campaign.active ? 'Live' : 'Paused'}
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {campaign.productIds.length === 0
                    ? 'All products'
                    : campaign.productIds
                        .map((id) => repo.index.productById.get(id)?.name)
                        .filter(Boolean)
                        .join(', ')}
                </p>

                <ol className="mt-2.5 space-y-1.5">
                  {campaign.touches.map((touch) => {
                    const template = repo.data.messageTemplates.find((t) => t.id === touch.templateId);
                    return (
                      <li key={touch.step} className="flex items-start gap-2.5 rounded-lg bg-surface-sunken p-2.5">
                        <span className="tnum flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[11px] font-semibold text-white">
                          {touch.step}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] text-ink">
                            {touch.subject ?? template?.name ?? `${touch.channel} touch`}
                          </span>
                          <span className="block text-[11px] text-ink-subtle">
                            {touch.channel} · fires{' '}
                            {touch.delayMinutes >= 60
                              ? `${Math.round(touch.delayMinutes / 60)}h`
                              : `${touch.delayMinutes}m`}{' '}
                            after abandonment
                            {touch.incentive &&
                              ` · offers ${(touch.incentive.value / 100).toFixed(0)}% off`}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            ))}
          </div>
        </Card>

        <Card flush>
          <CardHeader
            title="Open carts"
            description="Currently being worked"
            action={<Link href="/bookings/carts" className="text-xs font-medium text-brand-700 hover:underline dark:text-brand-300">All carts</Link>}
          />
          {abandoned.length === 0 ? (
            <EmptyState title="No open carts" description="Nothing is in recovery right now." />
          ) : (
            <ul className="divide-y divide-line">
              {abandoned.slice(0, 12).map((cart) => (
                <li key={cart.id} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-ink">
                      {cart.firstName ?? 'Anonymous'}{' '}
                      <span className="text-ink-subtle">{cart.email ?? 'no email'}</span>
                    </p>
                    <p className="truncate text-xs text-ink-muted">
                      {cart.items[0]?.productName} · abandoned{' '}
                      {cart.abandonedAt ? formatRelative(cart.abandonedAt, now) : '—'}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="tnum text-sm font-medium text-ink">{money(cart.estimatedTotal)}</p>
                    <p className="text-[11px] text-ink-subtle">
                      {cart.recoveryTouches.length === 0
                        ? 'no touches yet'
                        : `touch ${cart.recoveryTouches.length}/3`}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
