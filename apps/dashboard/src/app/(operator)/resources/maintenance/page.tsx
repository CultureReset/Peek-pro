import { formatDateShort, formatRelative } from '@peek/core';
import { getRepository } from '@peek/data';
import { Badge, Card, CardHeader, EmptyState, PageHeader, StatCard, StatGrid } from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { money, count, humanize } from '@/lib/format';

export const metadata = { title: 'Maintenance' };

const KIND_TONES = {
  routine: 'brand',
  repair: 'critical',
  inspection: 'info',
  cleaning: 'neutral',
} as const;

/**
 * Workshop schedule and service history.
 *
 * Downtime is inventory you cannot sell, so open windows lead and the cost
 * column is always visible — a fleet that quietly eats 8% of capacity is the
 * kind of thing that only shows up when someone totals it.
 */
export default function MaintenancePage() {
  const repo = getRepository();
  const now = new Date().toISOString();

  const all = [...repo.data.maintenance].sort((a, b) => b.startAt.localeCompare(a.startAt));
  const open = all.filter((m) => !m.completedAt);
  const completed = all.filter((m) => m.completedAt);
  const spend90d = completed
    .filter((m) => m.completedAt! >= new Date(Date.now() - 90 * 86_400_000).toISOString())
    .reduce((sum, m) => sum + (m.cost ?? 0), 0);
  const unitsDown = new Set(open.map((m) => m.resourceId)).size;

  return (
    <>
      <PageHeader
        title="Maintenance"
        description="Scheduled downtime and the service history behind it."
      />
      <ModuleChrome moduleKey="resources" badges={{ maintenance: open.length }} />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Open work orders" value={count(open.length)} />
        <StatCard label="Units out of service" value={count(unitsDown)} />
        <StatCard label="Service spend · 90 days" value={money(spend90d, { compactWhole: true })} />
        <StatCard label="Completed all time" value={count(completed.length)} />
      </StatGrid>

      <Card flush className="mb-4">
        <CardHeader title="Open work orders" description="Units currently unavailable to sell" />
        {open.length === 0 ? (
          <EmptyState title="Nothing in the workshop" description="Every unit is available." />
        ) : (
          <ul className="divide-y divide-line">
            {open.map((window) => {
              const resource = repo.index.resourceById.get(window.resourceId);
              const overdue = window.endAt < now;
              return (
                <li key={window.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="tnum text-sm font-medium text-ink">{resource?.code}</p>
                      <Badge tone={KIND_TONES[window.kind]} size="sm">{humanize(window.kind)}</Badge>
                      {overdue && <Badge tone="critical" size="sm">Overdue</Badge>}
                    </div>
                    <p className="mt-0.5 text-sm text-ink-muted">{window.reason}</p>
                    <p className="mt-0.5 text-xs text-ink-subtle">
                      {formatDateShort(window.startAt)} → {formatDateShort(window.endAt)} ·{' '}
                      {overdue ? `overdue ${formatRelative(window.endAt, now)}` : `back ${formatRelative(window.endAt, now)}`}
                    </p>
                  </div>
                  {window.cost != null && (
                    <p className="tnum shrink-0 text-sm font-medium text-ink">{money(window.cost)}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card flush>
        <CardHeader title="Service history" description="Completed work, newest first" />
        <ul className="divide-y divide-line">
          {completed.slice(0, 25).map((window) => {
            const resource = repo.index.resourceById.get(window.resourceId);
            return (
              <li key={window.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
                <div className="min-w-0">
                  <p className="truncate text-sm text-ink">
                    <span className="tnum font-medium">{resource?.code}</span> — {window.reason}
                  </p>
                  <p className="text-xs text-ink-subtle">
                    Completed {formatDateShort(window.completedAt!)} · {humanize(window.kind)}
                  </p>
                </div>
                {window.cost != null && (
                  <p className="tnum shrink-0 text-sm text-ink-muted">{money(window.cost)}</p>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}
