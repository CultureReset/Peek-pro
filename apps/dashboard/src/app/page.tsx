import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Bot,
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  Clock,
  FileSignature,
  Package,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  dateKey,
  addDays,
  delta,
  filterByRange,
  formatRelative,
  formatTime,
  priorPeriod,
  revenueByProduct,
  revenueBySource,
  revenueSeries,
  summarizeRevenue,
  utilizationByProduct,
} from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Alert,
  Badge,
  BarList,
  Card,
  CardBody,
  CardHeader,
  DonutMeter,
  LineChart,
  PageHeader,
  Progress,
  SectionHeading,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { BookingStatusBadge, utilizationTone } from '@/components/common/status';
import { getSession } from '@/lib/session';
import { money, moneyCompact, count, percent, toBarItems } from '@/lib/format';

export const metadata = { title: 'Dashboard' };

/**
 * The operator's home screen.
 *
 * Answers four questions in order, because that is the order an owner asks
 * them: how are we doing, what is happening today, what needs a decision, and
 * where is the money coming from.
 */
export default async function DashboardPage() {
  const repo = getRepository();
  const session = await getSession();
  const now = new Date().toISOString();
  const today = dateKey(now);

  /* ------------------------- KPI window ------------------------- */

  const range = { from: dateKey(addDays(now, -29)), to: today };
  const prior = priorPeriod(range);

  const current = summarizeRevenue(filterByRange(repo.data.bookings, range));
  const previous = summarizeRevenue(filterByRange(repo.data.bookings, prior));

  const revenueDelta = delta(current.net, previous.net);
  const bookingsDelta = delta(current.bookings, previous.bookings);
  const aovDelta = delta(current.averageOrderValue, previous.averageOrderValue);

  const series = revenueSeries(filterByRange(repo.data.bookings, range), range);
  const priorSeries = revenueSeries(filterByRange(repo.data.bookings, prior), prior);
  const chartData = series.map((point, index) => ({
    label: point.date.slice(5),
    value: point.revenue,
    compare: priorSeries[index]?.revenue,
  }));

  /* --------------------------- today ---------------------------- */

  const departures = repo.listDepartures(today);
  const todaysBookings = repo.listBookings({ range: 'today', limit: 500 }).items;
  const todaysGuests = todaysBookings.reduce((sum, b) => sum + (b.participants.length || 1), 0);
  const checkedIn = todaysBookings.filter((b) =>
    ['checked_in', 'in_progress', 'completed'].includes(b.status),
  ).length;
  const outNow = todaysBookings.filter((b) => b.status === 'in_progress').length;

  const todaysRevenue = todaysBookings.reduce(
    (sum, b) => sum + b.totals.subtotal + b.totals.addOnsTotal - b.totals.discountTotal,
    0,
  );

  const slots = repo.listAvailability({ from: today, to: today });
  const capacity = slots.reduce((sum, s) => sum + s.capacity, 0);
  const booked = slots.reduce((sum, s) => sum + s.booked, 0);
  const todayUtilization = capacity > 0 ? booked / capacity : 0;

  /* ----------------------- needs attention ---------------------- */

  const waiversOutstanding = repo.data.bookings.filter(
    (b) =>
      b.status === 'confirmed' &&
      dateKey(b.startAt) >= today &&
      dateKey(b.startAt) <= dateKey(addDays(now, 2)) &&
      (b.waiverStatus === 'pending' || b.waiverStatus === 'partial'),
  ).length;

  const balanceDue = repo.data.bookings.filter(
    (b) => b.totals.balanceDue > 0 && b.status !== 'cancelled' && b.startAt >= now,
  );
  const balanceDueTotal = balanceDue.reduce((sum, b) => sum + b.totals.balanceDue, 0);

  const pendingApprovals = repo.data.agentTasks.filter((t) => t.status === 'proposed');
  const pendingRecommendations = repo.data.priceRecommendations.filter((r) => r.status === 'pending');
  const projectedLift = pendingRecommendations.reduce((sum, r) => sum + r.projectedRevenueLift, 0);
  const unfilledShifts = repo.data.shifts.filter((s) => s.status === 'open').length;
  const failingChannels = repo.data.channels.filter((c) => c.status === 'error');
  const waitlistWaiting = repo.data.waitlistEntries.filter((w) => w.status === 'waiting').length;
  const abandonedCarts = repo.data.carts.filter((c) => c.status === 'abandoned');
  const abandonedValue = abandonedCarts.reduce((sum, c) => sum + c.estimatedTotal, 0);
  const openDisputes = repo.data.payments.filter((p) => p.state === 'disputed').length;
  const lowStock = repo
    .resourcePoolSummary(now)
    .filter((pool) => pool.total > 0 && pool.available / pool.total < 0.2);

  /* --------------------------- mix ------------------------------ */

  const windowBookings = filterByRange(repo.data.bookings, range);
  const byProduct = revenueByProduct(windowBookings, repo.index.productById).slice(0, 6);
  const bySource = revenueBySource(windowBookings).slice(0, 6);
  const utilization = utilizationByProduct(
    repo.listAvailability({ from: dateKey(addDays(now, -13)), to: today }),
    repo.index.productById,
  ).slice(0, 5);

  const upcoming = departures.filter((d) => d.startAt >= now).slice(0, 6);
  const recentBookings = [...repo.data.bookings]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6);

  const attention = [
    waiversOutstanding > 0 && {
      key: 'waivers',
      icon: <FileSignature className="h-4 w-4" />,
      tone: 'caution' as const,
      title: `${waiversOutstanding} bookings with unsigned waivers`,
      detail: 'Arriving in the next 48 hours',
      href: '/waivers',
      cta: 'Chase waivers',
    },
    pendingApprovals.length > 0 && {
      key: 'approvals',
      icon: <Bot className="h-4 w-4" />,
      tone: 'brand' as const,
      title: `${pendingApprovals.length} agent actions need approval`,
      detail: `From ${new Set(pendingApprovals.map((t) => t.agentId)).size} agents`,
      href: '/workforce/approvals',
      cta: 'Review',
    },
    pendingRecommendations.length > 0 && {
      key: 'pricing',
      icon: <TrendingUp className="h-4 w-4" />,
      tone: 'positive' as const,
      title: `${pendingRecommendations.length} price recommendations`,
      detail: `${money(projectedLift)} projected uplift`,
      href: '/pricing/recommendations',
      cta: 'Review',
    },
    failingChannels.length > 0 && {
      key: 'channels',
      icon: <AlertTriangle className="h-4 w-4" />,
      tone: 'critical' as const,
      title: `${failingChannels.length} channel connection failing`,
      detail: failingChannels.map((c) => c.name).join(', '),
      href: '/channels',
      cta: 'Fix',
    },
    balanceDue.length > 0 && {
      key: 'balance',
      icon: <CircleDollarSign className="h-4 w-4" />,
      tone: 'caution' as const,
      title: `${balanceDue.length} bookings with a balance due`,
      detail: `${money(balanceDueTotal)} outstanding`,
      href: '/bookings?payment=unpaid',
      cta: 'Collect',
    },
    unfilledShifts > 0 && {
      key: 'shifts',
      icon: <Users className="h-4 w-4" />,
      tone: 'caution' as const,
      title: `${unfilledShifts} shifts unfilled`,
      detail: 'Next 14 days',
      href: '/staff/schedule',
      cta: 'Fill',
    },
    lowStock.length > 0 && {
      key: 'stock',
      icon: <Package className="h-4 w-4" />,
      tone: 'caution' as const,
      title: `${lowStock.length} resource pools running low`,
      detail: lowStock.map((p) => p.type.name).slice(0, 3).join(', '),
      href: '/resources',
      cta: 'Check fleet',
    },
    openDisputes > 0 && {
      key: 'disputes',
      icon: <Ban className="h-4 w-4" />,
      tone: 'critical' as const,
      title: `${openDisputes} open dispute`,
      detail: 'Evidence deadline approaching',
      href: '/payments/disputes',
      cta: 'Respond',
    },
  ].filter(Boolean) as {
    key: string;
    icon: React.ReactNode;
    tone: 'brand' | 'positive' | 'caution' | 'critical';
    title: string;
    detail: string;
    href: string;
    cta: string;
  }[];

  const firstName = session.user.name.split(' ')[0];
  const hour = new Date(now).getUTCHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <>
      <PageHeader
        title={`${greeting}, ${firstName}`}
        description={`${count(todaysBookings.length)} bookings today · ${count(todaysGuests)} guests · ${count(departures.length)} departures`}
        actions={
          <>
            <Link
              href="/manifest"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 text-sm font-medium text-ink shadow-sm transition-colors hover:bg-surface-sunken"
            >
              <CalendarDays className="h-4 w-4" />
              Today&apos;s manifest
            </Link>
            <Link
              href="/pos"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-700"
            >
              New booking
            </Link>
          </>
        }
      />

      {/* ------------------------- KPI row ------------------------- */}
      <StatGrid columns={4} className="mb-4">
        <StatCard
          label="Net revenue · 30 days"
          value={moneyCompact(current.net)}
          change={revenueDelta.change}
          icon={<CircleDollarSign className="h-4 w-4" />}
        />
        <StatCard
          label="Bookings · 30 days"
          value={count(current.bookings)}
          change={bookingsDelta.change}
          icon={<CalendarDays className="h-4 w-4" />}
        />
        <StatCard
          label="Average order value"
          value={money(current.averageOrderValue, { compactWhole: true })}
          change={aovDelta.change}
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <StatCard
          label="Booked today"
          value={money(todaysRevenue, { compactWhole: true })}
          hint={`${count(booked)} of ${count(capacity)} spots filled`}
          icon={<Clock className="h-4 w-4" />}
          footer={<Progress value={todayUtilization} tone={utilizationTone(todayUtilization)} showLabel />}
        />
      </StatGrid>

      {/* --------------------- needs attention --------------------- */}
      {attention.length > 0 && (
        <section className="mb-6">
          <SectionHeading
            title="Needs a decision"
            description="Everything waiting on a person, in one place."
          />
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {attention.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                className="group flex items-start gap-3 rounded-card border border-line bg-surface p-3.5 shadow-card transition-shadow hover:shadow-raised"
              >
                <span
                  className={
                    'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ' +
                    (item.tone === 'critical'
                      ? 'bg-critical/10 text-critical'
                      : item.tone === 'caution'
                        ? 'bg-caution/10 text-caution'
                        : item.tone === 'positive'
                          ? 'bg-positive/10 text-positive'
                          : 'bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300')
                  }
                >
                  {item.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium leading-snug text-ink">{item.title}</span>
                  <span className="mt-0.5 block truncate text-xs text-ink-muted">{item.detail}</span>
                </span>
                <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5" />
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* ------------------------- charts -------------------------- */}
      <div className="mb-6 grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card flush>
          <CardHeader
            title="Revenue"
            description="Booked value per day, against the previous 30 days"
            action={<Badge tone={revenueDelta.direction === 'up' ? 'positive' : 'neutral'}>
              {revenueDelta.change != null ? `${revenueDelta.change > 0 ? '+' : ''}${(revenueDelta.change * 100).toFixed(1)}%` : '—'}
            </Badge>}
          />
          <CardBody>
            <LineChart
              data={chartData}
              height={220}
              formatValue={(v) => moneyCompact(v)}
              valueLabel="Last 30 days"
              compareLabel="Prior 30 days"
            />
          </CardBody>
        </Card>

        <Card flush>
          <CardHeader title="Today at a glance" />
          <CardBody className="space-y-4">
            <div className="flex items-center gap-4">
              <DonutMeter
                value={todayUtilization}
                label={percent(todayUtilization)}
                sublabel="capacity"
                tone={utilizationTone(todayUtilization) === 'critical' ? 'critical' : 'brand'}
                size={88}
              />
              <dl className="min-w-0 flex-1 space-y-2">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-xs text-ink-muted">Guests expected</dt>
                  <dd className="tnum text-sm font-semibold text-ink">{count(todaysGuests)}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-xs text-ink-muted">Checked in</dt>
                  <dd className="tnum text-sm font-semibold text-ink">
                    {count(checkedIn)} / {count(todaysBookings.length)}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-xs text-ink-muted">Out on the water now</dt>
                  <dd className="tnum text-sm font-semibold text-ink">{count(outNow)}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-xs text-ink-muted">On waitlists</dt>
                  <dd className="tnum text-sm font-semibold text-ink">{count(waitlistWaiting)}</dd>
                </div>
              </dl>
            </div>

            {abandonedCarts.length > 0 && (
              <Alert tone="caution" title={`${abandonedCarts.length} carts in recovery`}>
                {money(abandonedValue)} of abandoned value is being worked by the recovery ladder.{' '}
                <Link href="/marketing/abandoned" className="font-medium underline underline-offset-2">
                  View campaign
                </Link>
              </Alert>
            )}
          </CardBody>
        </Card>
      </div>

      {/* -------------------- upcoming + recent -------------------- */}
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Card flush>
          <CardHeader
            title="Next departures"
            description="Today, from now"
            action={
              <Link href="/manifest" className="text-xs font-medium text-brand-700 hover:underline dark:text-brand-300">
                Full manifest
              </Link>
            }
          />
          {upcoming.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-positive" />
              <p className="text-sm font-medium text-ink">Everything for today has gone out</p>
              <p className="mt-1 text-xs text-ink-muted">No departures left on the clock.</p>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {upcoming.map((departure) => {
                const fill = departure.capacity > 0 ? departure.participants / departure.capacity : 0;
                return (
                  <li key={departure.key}>
                    <Link
                      href={`/manifest?date=${today}`}
                      className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-sunken/60 sm:px-5"
                    >
                      <div className="tnum w-14 shrink-0 text-sm font-semibold text-ink">
                        {formatTime(departure.startAt)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">{departure.productName}</p>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {count(departure.bookings.length)} bookings · {count(departure.participants)} guests
                          {departure.waiversOutstanding > 0 && (
                            <span className="text-caution"> · {departure.waiversOutstanding} waivers due</span>
                          )}
                        </p>
                      </div>
                      <div className="w-20 shrink-0">
                        <Progress value={fill} tone={utilizationTone(fill)} />
                        <p className="tnum mt-1 text-right text-[10px] text-ink-subtle">
                          {departure.participants}/{departure.capacity}
                        </p>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card flush>
          <CardHeader
            title="Latest bookings"
            action={
              <Link href="/bookings" className="text-xs font-medium text-brand-700 hover:underline dark:text-brand-300">
                All bookings
              </Link>
            }
          />
          <ul className="divide-y divide-line">
            {recentBookings.map((booking) => {
              const customer = repo.index.customerById.get(booking.customerId);
              return (
                <li key={booking.id}>
                  <Link
                    href={`/bookings/${booking.id}`}
                    className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-sunken/60 sm:px-5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">
                        {customer ? `${customer.firstName} ${customer.lastName}` : 'Guest'}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-ink-muted">
                        {booking.items[0]?.productName} · {formatRelative(booking.createdAt, now)}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="tnum text-sm font-medium text-ink">{money(booking.totals.grandTotal)}</p>
                      <div className="mt-0.5 flex justify-end">
                        <BookingStatusBadge status={booking.status} />
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      {/* --------------------------- mix --------------------------- */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card flush>
          <CardHeader title="Revenue by product" description="Last 30 days" />
          <CardBody>
            <BarList items={toBarItems(byProduct)} formatValue={(v) => moneyCompact(v)} />
          </CardBody>
        </Card>

        <Card flush>
          <CardHeader title="Revenue by channel" description="Where the demand came from" />
          <CardBody>
            <BarList items={toBarItems(bySource)} formatValue={(v) => moneyCompact(v)} />
          </CardBody>
        </Card>

        <Card flush>
          <CardHeader title="Utilization" description="Last 14 days, by product" />
          <CardBody className="space-y-3">
            {utilization.map((row) => (
              <div key={row.key}>
                <div className="mb-1 flex items-baseline justify-between gap-3">
                  <span className="truncate text-[13px] text-ink">{row.label}</span>
                  <span className="tnum shrink-0 text-[13px] font-medium text-ink">
                    {percent(row.utilization)}
                  </span>
                </div>
                <Progress value={row.utilization} tone={utilizationTone(row.utilization)} />
              </div>
            ))}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
