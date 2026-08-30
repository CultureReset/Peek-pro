import { formatDateTime, formatRelative } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { count, humanize, percent } from '@/lib/format';

export const metadata = { title: 'Sync log' };

const STATUS_TONES = { success: 'positive', partial: 'caution', failed: 'critical' } as const;

/**
 * Channel sync log.
 *
 * Availability pushes are the heartbeat of a connected channel — if they stop,
 * you keep selling inventory you no longer have. Failures therefore lead, and
 * every row carries the payload size and duration for debugging.
 */
export default function SyncLogPage() {
  const repo = getRepository();
  const now = new Date().toISOString();

  const events = [...repo.data.syncEvents].sort((a, b) => b.at.localeCompare(a.at));
  const failures = events.filter((e) => e.status === 'failed');
  const successRate = events.length > 0 ? events.filter((e) => e.status === 'success').length / events.length : 0;
  const averageDuration =
    events.length > 0 ? Math.round(events.reduce((sum, e) => sum + e.durationMs, 0) / events.length) : 0;
  const records = events.reduce((sum, e) => sum + e.recordCount, 0);

  return (
    <>
      <PageHeader
        title="Sync log"
        description="Every availability push and booking pull, with what failed and why."
      />
      <ModuleChrome moduleKey="channels" badges={{ sync: failures.length }} />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Sync events" value={count(events.length)} />
        <StatCard label="Success rate" value={percent(successRate, 1)} />
        <StatCard
          label="Failures"
          value={count(failures.length)}
          changeTone={failures.length > 0 ? 'critical' : 'positive'}
        />
        <StatCard label="Records synced" value={count(records)} hint={`${averageDuration}ms average`} />
      </StatGrid>

      {failures.length > 0 && (
        <Card flush className="mb-4">
          <CardHeader
            title="Recent failures"
            description="These need attention before they cause an overbooking"
            action={<Badge tone="critical">{count(failures.length)}</Badge>}
          />
          <ul className="divide-y divide-line">
            {failures.slice(0, 8).map((event) => {
              const channel = repo.index.channelById.get(event.channelId);
              return (
                <li key={event.id} className="px-4 py-3 sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">
                        {channel?.name} — {humanize(event.kind)} {event.direction}
                      </p>
                      {event.message && <p className="mt-0.5 text-xs text-critical">{event.message}</p>}
                    </div>
                    <span className="shrink-0 text-xs text-ink-subtle">{formatRelative(event.at, now)}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Card flush>
        <CardHeader title="All events" description="Newest first" />
        {events.length === 0 ? (
          <EmptyState title="No sync activity" description="Connect a channel to start syncing." />
        ) : (
          <div className="scroll-x">
            <table className="w-full min-w-[44rem] border-collapse text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-sunken/80">
                  {['Channel', 'Kind', 'Direction', 'Records', 'Duration', 'Status', 'When'].map((header, index) => (
                    <th
                      key={header}
                      className={
                        'whitespace-nowrap px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle ' +
                        (index === 0 || index === 1 || index === 2 ? 'text-left' : 'text-right')
                      }
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {events.slice(0, 60).map((event) => {
                  const channel = repo.index.channelById.get(event.channelId);
                  return (
                    <tr key={event.id} className="border-b border-line/70 last:border-0">
                      <td className="px-3 py-2 font-medium text-ink">{channel?.name}</td>
                      <td className="px-3 py-2 text-ink-muted">{humanize(event.kind)}</td>
                      <td className="px-3 py-2">
                        <Badge tone={event.direction === 'push' ? 'brand' : 'info'} size="sm" variant="outline">
                          {event.direction}
                        </Badge>
                      </td>
                      <td className="tnum px-3 py-2 text-right text-ink-muted">{count(event.recordCount)}</td>
                      <td className="tnum px-3 py-2 text-right text-ink-muted">{event.durationMs}ms</td>
                      <td className="px-3 py-2 text-right">
                        <Badge tone={STATUS_TONES[event.status]} size="sm">{event.status}</Badge>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right text-xs text-ink-subtle">
                        {formatDateTime(event.at)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
