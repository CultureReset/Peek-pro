import { delta, filterByRange, revenueSeries, summarizeRevenue } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  BarChart,
  Card,
  CardBody,
  CardHeader,
  DataRow,
  LineChart,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { RangePicker } from '@/components/reports/range-picker';
import { money, moneyCompact, count } from '@/lib/format';
import { resolveRange } from '@/lib/report-range';

export const metadata = { title: 'Revenue report' };

/**
 * Revenue in detail, on both bases.
 *
 * Booked-date revenue answers "how is sales doing"; travel-date revenue answers
 * "how busy will we be". Operators need both and they diverge badly in a
 * seasonal business, so both are shown rather than one being picked for them.
 */
export default async function RevenueReportPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const params = await searchParams;
  const repo = getRepository();
  const { key, range, prior, label } = resolveRange(params.range);

  const current = filterByRange(repo.data.bookings, range);
  const previous = filterByRange(repo.data.bookings, prior);
  const travelWindow = filterByRange(repo.data.bookings, range, 'travel');

  const summary = summarizeRevenue(current);
  const priorSummary = summarizeRevenue(previous);
  const travelSummary = summarizeRevenue(travelWindow);

  const bookedSeries = revenueSeries(current, range, 'booked');
  const travelSeries = revenueSeries(travelWindow, range, 'travel');
  const priorSeries = revenueSeries(previous, prior, 'booked');

  const bookedChart = bookedSeries.map((point, index) => ({
    label: point.date.slice(5),
    value: point.revenue,
    compare: priorSeries[index]?.revenue,
  }));

  const travelChart = travelSeries.map((point) => ({
    label: point.date.slice(5),
    value: point.revenue,
  }));

  // Weekday shape is one of the most actionable cuts for a rental operator.
  const byWeekday = [0, 1, 2, 3, 4, 5, 6].map((day) => {
    const label = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][day];
    const value = travelWindow
      .filter((b) => new Date(b.startAt).getUTCDay() === day)
      .reduce((sum, b) => sum + b.totals.subtotal + b.totals.addOnsTotal - b.totals.discountTotal, 0);
    return { label, value };
  });

  return (
    <>
      <PageHeader
        title="Revenue"
        description={`${label}, on both booked and travel dates.`}
        actions={<RangePicker value={key} />}
      />
      <ModuleChrome moduleKey="reports" />

      <StatGrid columns={4} className="mb-4">
        <StatCard
          label="Net revenue booked"
          value={money(summary.net, { compactWhole: true })}
          change={delta(summary.net, priorSummary.net).change}
        />
        <StatCard label="Revenue travelling" value={money(travelSummary.net, { compactWhole: true })} />
        <StatCard
          label="Refunds"
          value={money(summary.refunds, { compactWhole: true })}
          changeTone={summary.refunds > priorSummary.refunds ? 'critical' : 'positive'}
          change={delta(summary.refunds, priorSummary.refunds).change}
        />
        <StatCard
          label="Discount rate"
          value={summary.gross > 0 ? `${((summary.discounts / summary.gross) * 100).toFixed(1)}%` : '—'}
        />
      </StatGrid>

      <Card flush className="mb-4">
        <CardHeader
          title="Booked-date revenue"
          description="When the money was committed — this is your sales performance"
        />
        <CardBody>
          <LineChart
            data={bookedChart}
            height={220}
            formatValue={(v) => moneyCompact(v)}
            valueLabel={label}
            compareLabel="Prior period"
          />
        </CardBody>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card flush>
          <CardHeader
            title="Travel-date revenue"
            description="When the experience actually happens — this is your operational load"
          />
          <CardBody>
            <BarChart data={travelChart} height={200} formatValue={(v) => moneyCompact(v)} />
          </CardBody>
        </Card>

        <div className="space-y-4">
          <Card flush>
            <CardHeader title="By weekday" description="Travel date" />
            <CardBody>
              <BarChart data={byWeekday} height={150} formatValue={(v) => moneyCompact(v)} maxLabels={7} />
            </CardBody>
          </Card>

          <Card flush>
            <CardHeader title="Reconciliation" description={label} />
            <CardBody>
              <dl>
                <DataRow label="Gross product revenue" value={money(summary.gross)} mono />
                <DataRow label="Discounts" value={`−${money(summary.discounts)}`} mono />
                <DataRow label="Refunds" value={`−${money(summary.refunds)}`} mono />
                <DataRow label="Fees collected" value={money(summary.fees)} mono />
                <div className="mt-1 border-t border-line pt-1.5">
                  <DataRow
                    label={<span className="font-medium text-ink">Net revenue</span>}
                    value={<span className="text-base font-semibold">{money(summary.net)}</span>}
                    mono
                  />
                </div>
                <DataRow label="Tax collected" value={money(summary.taxes)} mono />
                <DataRow label="Tips" value={money(summary.tips)} mono />
                <DataRow label="Bookings" value={count(summary.bookings)} mono />
                <DataRow label="Guests" value={count(summary.participants)} mono />
                <DataRow
                  label="Revenue per guest"
                  value={
                    summary.participants > 0
                      ? money(Math.round(summary.net / summary.participants))
                      : '—'
                  }
                  mono
                />
              </dl>
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
