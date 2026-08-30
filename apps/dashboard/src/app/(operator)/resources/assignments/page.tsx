import Link from 'next/link';
import { addDays, dateKey, formatDateShort, formatTime, overlaps } from '@peek/core';
import { getRepository } from '@peek/data';
import { Badge, Card, CardHeader, EmptyState, PageHeader, StatCard, StatGrid } from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { count, humanize } from '@/lib/format';

export const metadata = { title: 'Assignments' };

const STATUS_TONES = {
  reserved: 'brand',
  checked_out: 'info',
  returned: 'positive',
  released: 'neutral',
} as const;

/**
 * Which physical unit is committed to which booking, and when.
 *
 * The window is deliberately narrow (yesterday through the next week) because
 * this is an operational view, not an archive — the reporting module answers
 * historical questions about the same rows.
 */
export default function AssignmentsPage() {
  const repo = getRepository();
  const now = new Date().toISOString();
  const from = dateKey(addDays(now, -1));
  const to = dateKey(addDays(now, 7));

  const assignments = repo.data.resourceAssignments
    .filter((a) => dateKey(a.startAt) >= from && dateKey(a.startAt) <= to)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));

  const outNow = assignments.filter(
    (a) => a.status !== 'released' && overlaps(now, now, a.startAt, a.endAt),
  );
  const overdue = assignments.filter((a) => a.status === 'checked_out' && a.endAt < now);
  const autoAssigned = assignments.filter((a) => a.source === 'auto').length;

  const byDay = new Map<string, typeof assignments>();
  for (const assignment of assignments) {
    const key = dateKey(assignment.startAt);
    const list = byDay.get(key) ?? [];
    list.push(assignment);
    byDay.set(key, list);
  }

  return (
    <>
      <PageHeader
        title="Assignments"
        description="Which unit is committed to which booking over the next week."
      />
      <ModuleChrome moduleKey="resources" />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Out right now" value={count(outNow.length)} />
        <StatCard
          label="Overdue returns"
          value={count(overdue.length)}
          changeTone={overdue.length > 0 ? 'critical' : 'neutral'}
        />
        <StatCard label="Assignments this week" value={count(assignments.length)} />
        <StatCard
          label="Auto-assigned"
          value={assignments.length > 0 ? `${Math.round((autoAssigned / assignments.length) * 100)}%` : '—'}
          hint="The rest were manual overrides"
        />
      </StatGrid>

      {overdue.length > 0 && (
        <Card flush className="mb-4">
          <CardHeader
            title="Overdue returns"
            description="Checked out and past the agreed return time"
            action={<Badge tone="critical">{count(overdue.length)}</Badge>}
          />
          <ul className="divide-y divide-line">
            {overdue.slice(0, 8).map((assignment) => {
              const resource = repo.index.resourceById.get(assignment.resourceId);
              const booking = assignment.bookingId ? repo.getBooking(assignment.bookingId) : undefined;
              return (
                <li key={assignment.id} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
                  <div className="min-w-0">
                    <p className="tnum truncate text-sm font-medium text-ink">{resource?.code}</p>
                    <p className="truncate text-xs text-ink-muted">
                      Due back {formatDateShort(assignment.endAt)} at {formatTime(assignment.endAt)}
                    </p>
                  </div>
                  {booking && (
                    <Link
                      href={`/bookings/${booking.id}`}
                      className="tnum shrink-0 text-xs font-medium text-brand-700 hover:underline dark:text-brand-300"
                    >
                      {booking.code}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {byDay.size === 0 ? (
        <Card flush>
          <EmptyState title="No assignments in this window" description="Nothing is committed over the next week." />
        </Card>
      ) : (
        <div className="space-y-4">
          {[...byDay.entries()].map(([day, rows]) => (
            <Card key={day} flush>
              <CardHeader
                title={formatDateShort(day)}
                description={`${count(rows.length)} assignments`}
              />
              <ul className="divide-y divide-line">
                {rows.slice(0, 20).map((assignment) => {
                  const resource = repo.index.resourceById.get(assignment.resourceId);
                  const booking = assignment.bookingId ? repo.getBooking(assignment.bookingId) : undefined;
                  const customer = booking ? repo.index.customerById.get(booking.customerId) : undefined;

                  return (
                    <li key={assignment.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                      <div className="tnum w-24 shrink-0 text-xs text-ink-muted">
                        {formatTime(assignment.startAt)} – {formatTime(assignment.endAt)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="tnum truncate text-sm text-ink">
                          {resource?.code} <span className="text-ink-subtle">{resource?.name}</span>
                        </p>
                        {customer && (
                          <p className="truncate text-xs text-ink-muted">
                            {customer.firstName} {customer.lastName}
                            {booking && ` · ${booking.code}`}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Badge tone="neutral" size="sm" variant="outline">
                          {humanize(assignment.source)}
                        </Badge>
                        <Badge tone={STATUS_TONES[assignment.status]} size="sm">
                          {humanize(assignment.status)}
                        </Badge>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {rows.length > 20 && (
                <p className="border-t border-line px-4 py-2 text-xs text-ink-subtle sm:px-5">
                  +{count(rows.length - 20)} more on this day
                </p>
              )}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
