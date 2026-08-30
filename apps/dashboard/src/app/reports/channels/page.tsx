import { filterByRange, groupBy, revenueBySource } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  BarList,
  Badge,
  Card,
  CardBody,
  CardHeader,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { RangePicker } from '@/components/reports/range-picker';
import { money, moneyCompact, count, percent, toBarItems } from '@/lib/format';
import { resolveRange } from '@/lib/report-range';

export const metadata = { title: 'Channel report' };

/**
 * Where demand comes from, and what it costs.
 *
 * The number that matters is net-of-commission revenue: an OTA booking at 25%
 * commission is not the same revenue as a direct booking, and showing them at
 * face value flatters the channel mix.
 */
export default async function ChannelReportPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const params = await searchParams;
  const repo = getRepository();
  const { key, range, label } = resolveRange(params.range);

  const bookings = filterByRange(repo.data.bookings, range);
  const bySource = revenueBySource(bookings);

  const byChannel = groupBy(bookings, (booking) => {
    if (!booking.channelId) return null;
    const channel = repo.index.channelById.get(booking.channelId);
    return channel ? { key: channel.id, label: channel.name } : null;
  });

  const commission = byChannel.reduce((sum, row) => {
    const channel = repo.index.channelById.get(row.key);
    return sum + Math.round((row.revenue * (channel?.commissionBps ?? 0)) / 10_000);
  }, 0);

  const otaRevenue = byChannel.reduce((sum, r) => sum + r.revenue, 0);
  const totalRevenue = bySource.reduce((sum, r) => sum + r.revenue, 0);
  const directRevenue = totalRevenue - otaRevenue;

  const byAffiliate = groupBy(bookings, (booking) => {
    if (!booking.affiliateId) return null;
    const affiliate = repo.data.affiliates.find((a) => a.id === booking.affiliateId);
    return affiliate ? { key: affiliate.id, label: affiliate.name } : null;
  });

  // Marketing attribution, for the online slice only.
  const byAttribution = groupBy(bookings, (booking) => {
    const source = booking.attribution?.source;
    if (!source) return null;
    return { key: source, label: source };
  });

  return (
    <>
      <PageHeader
        title="Channels"
        description={`Where bookings came from over the ${label.toLowerCase()}, net of commission.`}
        actions={<RangePicker value={key} />}
      />
      <ModuleChrome moduleKey="reports" />

      <StatGrid columns={4} className="mb-4">
        <StatCard
          label="Direct revenue"
          value={money(directRevenue, { compactWhole: true })}
          hint={totalRevenue > 0 ? `${percent(directRevenue / totalRevenue)} of total` : undefined}
        />
        <StatCard label="OTA revenue" value={money(otaRevenue, { compactWhole: true })} />
        <StatCard
          label="Commission paid"
          value={money(commission, { compactWhole: true })}
          changeTone="caution"
        />
        <StatCard
          label="Effective OTA take"
          value={otaRevenue > 0 ? percent(commission / otaRevenue, 1) : '—'}
        />
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card flush>
          <CardHeader title="By source" description="Every booking, grouped by how it arrived" />
          <CardBody>
            <BarList items={toBarItems(bySource)} formatValue={(v) => moneyCompact(v)} />
          </CardBody>
        </Card>

        <Card flush>
          <CardHeader title="By OTA" description="Gross revenue before commission" />
          <CardBody>
            {byChannel.length === 0 ? (
              <p className="py-6 text-center text-sm text-ink-muted">No OTA bookings in this window.</p>
            ) : (
              <ul className="space-y-2.5">
                {byChannel.map((row) => {
                  const channel = repo.index.channelById.get(row.key);
                  const rowCommission = Math.round((row.revenue * (channel?.commissionBps ?? 0)) / 10_000);
                  return (
                    <li key={row.key} className="rounded-lg border border-line p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink">{row.label}</p>
                          <p className="text-xs text-ink-subtle">
                            {count(row.bookings)} bookings · {((channel?.commissionBps ?? 0) / 100).toFixed(0)}%
                            commission
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="tnum text-sm font-medium text-ink">{money(row.revenue)}</p>
                          <p className="tnum text-xs text-critical">−{money(rowCommission)}</p>
                        </div>
                      </div>
                      <p className="tnum mt-1.5 border-t border-line pt-1.5 text-right text-xs text-ink-muted">
                        Net to you {money(row.revenue - rowCommission)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card flush>
          <CardHeader title="By affiliate" description="Referral partners" />
          <CardBody>
            {byAffiliate.length === 0 ? (
              <p className="py-6 text-center text-sm text-ink-muted">No affiliate bookings in this window.</p>
            ) : (
              <BarList items={toBarItems(byAffiliate)} formatValue={(v) => moneyCompact(v)} />
            )}
          </CardBody>
        </Card>

        <Card flush>
          <CardHeader title="Marketing attribution" description="Direct online bookings only" />
          <CardBody>
            {byAttribution.length === 0 ? (
              <p className="py-6 text-center text-sm text-ink-muted">No attribution captured in this window.</p>
            ) : (
              <>
                <BarList items={toBarItems(byAttribution)} formatValue={(v) => moneyCompact(v)} />
                <p className="mt-3 text-xs text-ink-muted">
                  Captured at cart creation from UTM parameters and referrer, then carried onto the booking.
                </p>
              </>
            )}
          </CardBody>
        </Card>
      </div>

      <Card flush className="mt-4">
        <CardHeader title="Source detail" />
        <div className="scroll-x">
          <table className="w-full min-w-[38rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-sunken/80">
                {['Source', 'Revenue', 'Share', 'Bookings', 'Guests', 'Avg order'].map((header, index) => (
                  <th
                    key={header}
                    className={
                      'px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle ' +
                      (index === 0 ? 'text-left' : 'text-right')
                    }
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bySource.map((row) => (
                <tr key={row.key} className="border-b border-line/70 last:border-0">
                  <td className="px-3 py-2.5">
                    <span className="font-medium text-ink">{row.label}</span>
                    {row.key === 'ota' && (
                      <Badge tone="purple" size="sm" className="ml-2">Commission applies</Badge>
                    )}
                  </td>
                  <td className="tnum px-3 py-2.5 text-right font-medium text-ink">{money(row.revenue)}</td>
                  <td className="tnum px-3 py-2.5 text-right text-ink-muted">{percent(row.share, 1)}</td>
                  <td className="tnum px-3 py-2.5 text-right text-ink-muted">{count(row.bookings)}</td>
                  <td className="tnum px-3 py-2.5 text-right text-ink-muted">{count(row.participants)}</td>
                  <td className="tnum px-3 py-2.5 text-right text-ink-muted">
                    {row.bookings > 0 ? money(Math.round(row.revenue / row.bookings)) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
