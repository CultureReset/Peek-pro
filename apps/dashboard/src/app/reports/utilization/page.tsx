import { dateKey, formatDateShort, overlaps, utilizationByProduct } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  BarChart,
  Card,
  CardBody,
  CardHeader,
  HeatGrid,
  PageHeader,
  Progress,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { RangePicker } from '@/components/reports/range-picker';
import { utilizationTone } from '@/components/common/status';
import { count, percent } from '@/lib/format';
import { resolveRange } from '@/lib/report-range';

export const metadata = { title: 'Utilization report' };

/**
 * Capacity and fleet utilization.
 *
 * Two different questions live here: how full are the sessions we published
 * (seat utilization), and how hard is the gear working (asset utilization).
 * A business can be at 90% on one and 40% on the other, and the fix is
 * different in each case.
 */
export default async function UtilizationReportPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const params = await searchParams;
  const repo = getRepository();
  const { key, range, label, days } = resolveRange(params.range);

  const slots = repo.listAvailability({ from: range.from, to: range.to });
  const byProduct = utilizationByProduct(slots, repo.index.productById);

  const capacity = slots.reduce((sum, s) => sum + s.capacity, 0);
  const booked = slots.reduce((sum, s) => sum + s.booked, 0);
  const soldOut = slots.filter((s) => s.remaining === 0).length;

  // Daily seat utilization, for the trend and the heat grid.
  const dayMap = new Map<string, { capacity: number; booked: number }>();
  for (const slot of slots) {
    const day = dateKey(slot.startAt);
    const entry = dayMap.get(day) ?? { capacity: 0, booked: 0 };
    entry.capacity += slot.capacity;
    entry.booked += slot.booked;
    dayMap.set(day, entry);
  }
  const dailySeries = [...dayMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([day, entry]) => ({
      label: day.slice(5),
      value: entry.capacity > 0 ? Math.round((entry.booked / entry.capacity) * 100) : 0,
    }));

  const heatCells = [...dayMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-42)
    .map(([day, entry]) => ({
      key: day,
      label: formatDateShort(day),
      value: entry.capacity > 0 ? entry.booked / entry.capacity : 0,
    }));

  // Asset utilization: hours assigned versus hours the pool could have worked.
  const openHoursPerDay = 10;
  const poolRows = repo.data.resourceTypes.map((type) => {
    const units = repo.data.resources.filter(
      (r) => r.resourceTypeId === type.id && r.status !== 'retired',
    );
    const assignments = repo.data.resourceAssignments.filter(
      (a) =>
        a.resourceTypeId === type.id &&
        dateKey(a.startAt) >= range.from &&
        dateKey(a.startAt) <= range.to,
    );
    const hoursOut = assignments.reduce(
      (sum, a) => sum + (new Date(a.endAt).getTime() - new Date(a.startAt).getTime()) / 3_600_000,
      0,
    );
    const availableHours = units.length * openHoursPerDay * days;
    return {
      key: type.id,
      label: type.name,
      units: units.length,
      hoursOut: Math.round(hoursOut),
      availableHours: Math.round(availableHours),
      utilization: availableHours > 0 ? hoursOut / availableHours : 0,
    };
  }).sort((a, b) => b.utilization - a.utilization);

  const now = new Date().toISOString();
  const outRightNow = repo.data.resourceAssignments.filter(
    (a) => a.status !== 'released' && overlaps(now, now, a.startAt, a.endAt),
  ).length;

  return (
    <>
      <PageHeader
        title="Utilization"
        description={`Seat and asset utilization over the ${label.toLowerCase()}.`}
        actions={<RangePicker value={key} />}
      />
      <ModuleChrome moduleKey="reports" />

      <StatGrid columns={4} className="mb-4">
        <StatCard
          label="Seat utilization"
          value={capacity > 0 ? percent(booked / capacity) : '—'}
          hint={`${count(booked)} of ${count(capacity)} spots`}
        />
        <StatCard label="Sold-out slots" value={count(soldOut)} hint={`of ${count(slots.length)} published`} />
        <StatCard label="Units out right now" value={count(outRightNow)} />
        <StatCard
          label="Best performing pool"
          value={poolRows[0] ? percent(poolRows[0].utilization) : '—'}
          hint={poolRows[0]?.label}
        />
      </StatGrid>

      <Card flush className="mb-4">
        <CardHeader title="Daily seat utilization" description="Percent of published capacity sold" />
        <CardBody>
          <BarChart data={dailySeries} height={180} formatValue={(v) => `${Math.round(v)}%`} />
        </CardBody>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card flush>
          <CardHeader title="By product" description="Seat utilization and sell-out frequency" />
          <div className="scroll-x">
            <table className="w-full min-w-[36rem] border-collapse text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-sunken/80">
                  {['Product', 'Sessions', 'Capacity', 'Booked', 'Sold out', 'Utilization'].map((header, index) => (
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
                {byProduct.map((row) => (
                  <tr key={row.key} className="border-b border-line/70 last:border-0">
                    <td className="px-3 py-2.5 font-medium text-ink">{row.label}</td>
                    <td className="tnum px-3 py-2.5 text-right text-ink-muted">{count(row.sessions)}</td>
                    <td className="tnum px-3 py-2.5 text-right text-ink-muted">{count(row.capacity)}</td>
                    <td className="tnum px-3 py-2.5 text-right text-ink-muted">{count(row.booked)}</td>
                    <td className="tnum px-3 py-2.5 text-right text-ink-muted">{count(row.soldOutSessions)}</td>
                    <td className="px-3 py-2.5">
                      <div className="ml-auto w-24">
                        <Progress value={row.utilization} tone={utilizationTone(row.utilization)} />
                        <p className="tnum mt-0.5 text-right text-[10px] text-ink-subtle">
                          {percent(row.utilization)}
                        </p>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-4">
          <Card flush>
            <CardHeader title="Density" description="Last six weeks in the window" />
            <CardBody>
              <HeatGrid
                cells={heatCells}
                formatTooltip={(cell) => `${cell.label}: ${percent(cell.value)} sold`}
              />
            </CardBody>
          </Card>

          <Card flush>
            <CardHeader
              title="Fleet utilization"
              description={`Hours assigned vs ${openHoursPerDay}h/day available`}
            />
            <CardBody className="space-y-3">
              {poolRows.map((row) => (
                <div key={row.key}>
                  <div className="mb-1 flex items-baseline justify-between gap-3">
                    <span className="truncate text-[13px] text-ink">{row.label}</span>
                    <span className="tnum shrink-0 text-[13px] font-medium text-ink">
                      {percent(row.utilization)}
                    </span>
                  </div>
                  <Progress value={row.utilization} tone={utilizationTone(row.utilization)} />
                  <p className="tnum mt-0.5 text-[10px] text-ink-subtle">
                    {count(row.units)} units · {count(row.hoursOut)}h of {count(row.availableHours)}h
                  </p>
                </div>
              ))}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
