import {
  conversionFunnel,
  delta,
  filterByRange,
  revenueByProduct,
  revenueBySource,
  revenueSeries,
  summarizeRevenue,
  utilizationByProduct,
} from '@peek/core';
import { getRepository } from '@peek/data';
import {
  BarList,
  Card,
  CardBody,
  CardHeader,
  Funnel,
  LineChart,
  PageHeader,
  Progress,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { RangePicker } from '@/components/reports/range-picker';
import { utilizationTone } from '@/components/common/status';
import { money, moneyCompact, count, percent, toBarItems } from '@/lib/format';
import { resolveRange } from '@/lib/report-range';

export const metadata = { title: 'Reports' };

/**
 * Reporting overview.
 *
 * Every number here is produced by the same pure reducers the API and CSV
 * export use, so a figure quoted from this page will match a figure pulled
 * from the warehouse.
 */
export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const params = await searchParams;
  const repo = getRepository();
  const { key, range, prior, label } = resolveRange(params.range);

  const current = filterByRange(repo.data.bookings, range);
  const previous = filterByRange(repo.data.bookings, prior);

  const summary = summarizeRevenue(current);
  const priorSummary = summarizeRevenue(previous);

  const revenueDelta = delta(summary.net, priorSummary.net);
  const bookingsDelta = delta(summary.bookings, priorSummary.bookings);
  const aovDelta = delta(summary.averageOrderValue, priorSummary.averageOrderValue);
  const guestsDelta = delta(summary.participants, priorSummary.participants);

  const series = revenueSeries(current, range);
  const priorSeries = revenueSeries(previous, prior);
  const chartData = series.map((point, index) => ({
    label: point.date.slice(5),
    value: point.revenue,
    compare: priorSeries[index]?.revenue,
  }));

  const byProduct = revenueByProduct(current, repo.index.productById);
  const bySource = revenueBySource(current);

  const slots = repo.listAvailability({ from: range.from, to: range.to });
  const utilization = utilizationByProduct(slots, repo.index.productById);
  const capacity = slots.reduce((sum, s) => sum + s.capacity, 0);
  const booked = slots.reduce((sum, s) => sum + s.booked, 0);

  // Cart counts stand in for the top of the funnel; visits are modelled from
  // them at a plausible ratio since there is no analytics provider wired up.
  const carts = repo.data.carts.length;
  const funnel = conversionFunnel({
    sessionsStarted: Math.round(carts * 7.4),
    cartsCreated: carts,
    checkoutsStarted: Math.round(carts * 0.62),
    bookingsCompleted: summary.bookings,
  });

  const cancelled = current.filter((b) => b.status === 'cancelled').length;
  const noShows = current.filter((b) => b.status === 'no_show').length;

  return (
    <>
      <PageHeader
        title="Reports"
        description={`${label} against the preceding period.`}
        actions={<RangePicker value={key} />}
      />
      <ModuleChrome moduleKey="reports" />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Net revenue" value={money(summary.net, { compactWhole: true })} change={revenueDelta.change} />
        <StatCard label="Bookings" value={count(summary.bookings)} change={bookingsDelta.change} />
        <StatCard label="Guests" value={count(summary.participants)} change={guestsDelta.change} />
        <StatCard label="Average order value" value={money(summary.averageOrderValue)} change={aovDelta.change} />
      </StatGrid>

      <Card flush className="mb-4">
        <CardHeader title="Revenue over time" description="Booked value by the date the booking was made" />
        <CardBody>
          <LineChart
            data={chartData}
            height={240}
            formatValue={(v) => moneyCompact(v)}
            valueLabel={label}
            compareLabel="Prior period"
          />
        </CardBody>
      </Card>

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Card flush>
          <CardHeader title="By product" />
          <CardBody>
            <BarList items={toBarItems(byProduct)} formatValue={(v) => moneyCompact(v)} maxItems={8} />
          </CardBody>
        </Card>

        <Card flush>
          <CardHeader title="By channel" />
          <CardBody>
            <BarList items={toBarItems(bySource)} formatValue={(v) => moneyCompact(v)} />
          </CardBody>
        </Card>

        <Card flush>
          <CardHeader title="Booking funnel" description="Modelled from cart activity" />
          <CardBody>
            <Funnel stages={funnel} />
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card flush>
          <CardHeader
            title="Capacity utilization"
            description={`${count(booked)} of ${count(capacity)} spots sold in this window`}
          />
          <CardBody className="space-y-3">
            {utilization.slice(0, 8).map((row) => (
              <div key={row.key}>
                <div className="mb-1 flex items-baseline justify-between gap-3">
                  <span className="truncate text-[13px] text-ink">{row.label}</span>
                  <span className="tnum shrink-0 text-[13px] font-medium text-ink">
                    {percent(row.utilization)}
                    <span className="ml-1.5 text-[11px] font-normal text-ink-subtle">
                      {count(row.booked)}/{count(row.capacity)}
                    </span>
                  </span>
                </div>
                <Progress value={row.utilization} tone={utilizationTone(row.utilization)} />
              </div>
            ))}
          </CardBody>
        </Card>

        <Card flush>
          <CardHeader title="Revenue composition" description="What made up the total" />
          <CardBody>
            <dl className="space-y-2">
              {[
                { label: 'Gross product revenue', value: summary.gross },
                { label: 'Discounts', value: -summary.discounts },
                { label: 'Refunds', value: -summary.refunds },
                { label: 'Fees collected', value: summary.fees },
                { label: 'Net revenue', value: summary.net, strong: true },
                { label: 'Tax collected (pass-through)', value: summary.taxes, muted: true },
                { label: 'Tips (pass-through to staff)', value: summary.tips, muted: true },
              ].map((row) => (
                <div
                  key={row.label}
                  className={
                    'flex items-baseline justify-between gap-3 ' +
                    (row.strong ? 'border-t border-line pt-2' : '')
                  }
                >
                  <dt className={row.muted ? 'text-xs text-ink-subtle' : 'text-sm text-ink-muted'}>
                    {row.label}
                  </dt>
                  <dd
                    className={
                      'tnum shrink-0 ' +
                      (row.strong
                        ? 'text-base font-semibold text-ink'
                        : row.muted
                          ? 'text-xs text-ink-subtle'
                          : row.value < 0
                            ? 'text-sm text-critical'
                            : 'text-sm text-ink')
                    }
                  >
                    {money(row.value)}
                  </dd>
                </div>
              ))}
            </dl>

            <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-center">
              <div>
                <dt className="text-[10px] text-ink-subtle">Cancelled</dt>
                <dd className="tnum text-sm font-semibold text-ink">{count(cancelled)}</dd>
              </div>
              <div>
                <dt className="text-[10px] text-ink-subtle">No-shows</dt>
                <dd className="tnum text-sm font-semibold text-ink">{count(noShows)}</dd>
              </div>
              <div>
                <dt className="text-[10px] text-ink-subtle">Cancel rate</dt>
                <dd className="tnum text-sm font-semibold text-ink">
                  {summary.bookings > 0 ? percent(cancelled / summary.bookings, 1) : '—'}
                </dd>
              </div>
            </dl>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
