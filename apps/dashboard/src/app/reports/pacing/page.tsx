import { addDays, dateKey, formatDate, pacingCurve } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  LineChart,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { money, moneyCompact, count, percent } from '@/lib/format';

export const metadata = { title: 'Pacing report' };

/**
 * Booking pace.
 *
 * The question this answers is "are we ahead or behind?", long before the
 * revenue lands. Comparing revenue-on-the-books at the same number of days out
 * is the only honest way to do it — raw month-to-date totals always flatter
 * whichever period is further along.
 */
export default function PacingReportPage() {
  const repo = getRepository();
  const now = new Date().toISOString();
  const today = dateKey(now);

  // Next 30 travel days versus the equivalent window a year ago.
  const travelWindow = { from: today, to: dateKey(addDays(now, 29)) };
  const priorTravelWindow = {
    from: dateKey(addDays(now, -365)),
    to: dateKey(addDays(now, -336)),
  };

  const curve = pacingCurve(repo.data.bookings, repo.data.bookings, travelWindow, 60);

  const chartData = curve
    .slice()
    .reverse()
    .filter((_, index) => index % 2 === 0)
    .map((point) => ({
      label: `${point.daysOut}d`,
      value: point.current,
      compare: point.prior,
    }));

  const onTheBooks = repo.data.bookings
    .filter((b) => {
      const day = dateKey(b.startAt);
      return day >= travelWindow.from && day <= travelWindow.to && b.status !== 'cancelled';
    })
    .reduce((sum, b) => sum + b.totals.subtotal + b.totals.addOnsTotal - b.totals.discountTotal, 0);

  const priorOnTheBooks = repo.data.bookings
    .filter((b) => {
      const day = dateKey(b.startAt);
      return day >= priorTravelWindow.from && day <= priorTravelWindow.to && b.status !== 'cancelled';
    })
    .reduce((sum, b) => sum + b.totals.subtotal + b.totals.addOnsTotal - b.totals.discountTotal, 0);

  const paceIndex = priorOnTheBooks > 0 ? onTheBooks / priorOnTheBooks : null;

  // Lead-time distribution: how far ahead people actually book.
  const leadBuckets = [
    { label: 'Same day', min: 0, max: 0 },
    { label: '1–2 days', min: 1, max: 2 },
    { label: '3–7 days', min: 3, max: 7 },
    { label: '8–14 days', min: 8, max: 14 },
    { label: '15–30 days', min: 15, max: 30 },
    { label: '31+ days', min: 31, max: 9999 },
  ];

  const recent = repo.data.bookings.filter(
    (b) => b.createdAt >= addDays(now, -90) && b.status !== 'cancelled',
  );

  const leadDistribution = leadBuckets.map((bucket) => {
    const n = recent.filter((b) => {
      const days = Math.round(
        (new Date(b.startAt).getTime() - new Date(b.createdAt).getTime()) / 86_400_000,
      );
      return days >= bucket.min && days <= bucket.max;
    }).length;
    return { ...bucket, n, share: recent.length > 0 ? n / recent.length : 0 };
  });

  const upcomingByWeek = Array.from({ length: 8 }, (_, week) => {
    const from = dateKey(addDays(now, week * 7));
    const to = dateKey(addDays(now, week * 7 + 6));
    const bookings = repo.data.bookings.filter((b) => {
      const day = dateKey(b.startAt);
      return day >= from && day <= to && b.status !== 'cancelled';
    });
    const slots = repo.listAvailability({ from, to });
    const capacity = slots.reduce((sum, s) => sum + s.capacity, 0);
    const booked = slots.reduce((sum, s) => sum + s.booked, 0);
    return {
      from,
      to,
      revenue: bookings.reduce(
        (sum, b) => sum + b.totals.subtotal + b.totals.addOnsTotal - b.totals.discountTotal,
        0,
      ),
      bookings: bookings.length,
      utilization: capacity > 0 ? booked / capacity : 0,
    };
  });

  return (
    <>
      <PageHeader
        title="Pacing"
        description="Revenue on the books for the next 30 travel days, against the same point last year."
      />
      <ModuleChrome moduleKey="reports" />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="On the books · next 30 days" value={money(onTheBooks, { compactWhole: true })} />
        <StatCard label="Same window last year" value={money(priorOnTheBooks, { compactWhole: true })} />
        <StatCard
          label="Pace index"
          value={paceIndex != null ? `${paceIndex.toFixed(2)}×` : '—'}
          changeTone={paceIndex != null && paceIndex >= 1 ? 'positive' : 'caution'}
          hint={paceIndex != null ? (paceIndex >= 1 ? 'Ahead of last year' : 'Behind last year') : undefined}
        />
        <StatCard
          label="Median lead time"
          value={
            leadDistribution.length > 0
              ? leadDistribution.reduce((best, b) => (b.n > best.n ? b : best)).label
              : '—'
          }
          hint="Most common booking window"
        />
      </StatGrid>

      {paceIndex != null && paceIndex < 0.9 && (
        <Alert tone="caution" className="mb-4" title="Running behind last year">
          You are at {percent(paceIndex)} of last year&apos;s revenue on the books for the same travel window.
          A flash sale or a waitlist push on the weakest weeks would close the gap while there is still time to
          sell them.
        </Alert>
      )}

      <Card flush className="mb-4">
        <CardHeader
          title="Booking curve"
          description="Cumulative revenue on the books, by days before departure"
        />
        <CardBody>
          <LineChart
            data={chartData}
            height={240}
            formatValue={(v) => moneyCompact(v)}
            valueLabel="This period"
            compareLabel="Comparable"
          />
          <p className="mt-3 text-xs text-ink-muted">
            Read right to left: the line rises as departure approaches and late bookings land. A curve sitting
            below the comparison at 30 days out rarely recovers by departure.
          </p>
        </CardBody>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card flush>
          <CardHeader title="Next eight weeks" description="What is already sold, week by week" />
          <ul className="divide-y divide-line">
            {upcomingByWeek.map((week) => (
              <li key={week.from} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-ink">
                    {formatDate(week.from)} – {formatDate(week.to)}
                  </p>
                  <p className="tnum text-xs text-ink-subtle">
                    {count(week.bookings)} bookings · {percent(week.utilization)} of capacity
                  </p>
                </div>
                <span className="tnum shrink-0 text-sm font-medium text-ink">
                  {money(week.revenue, { compactWhole: true })}
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card flush>
          <CardHeader title="Lead time" description="How far ahead guests book — last 90 days" />
          <CardBody>
            <ul className="space-y-2.5">
              {leadDistribution.map((bucket) => (
                <li key={bucket.label}>
                  <div className="mb-1 flex items-baseline justify-between gap-3">
                    <span className="text-[13px] text-ink">{bucket.label}</span>
                    <span className="tnum text-[13px] text-ink-muted">
                      {count(bucket.n)}
                      <span className="ml-1.5 text-[11px] text-ink-subtle">{percent(bucket.share)}</span>
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface-sunken ring-1 ring-inset ring-line">
                    <div
                      className="h-full rounded-full bg-brand-500"
                      style={{ width: `${bucket.share * 100}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-ink-muted">
              A short lead time is not a problem in itself — it just means last-minute discounting and waitlists
              matter more than early-bird pricing.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Badge tone="neutral" size="sm" variant="outline">
                {count(recent.length)} bookings analysed
              </Badge>
            </div>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
