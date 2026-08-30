import { formatDate } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Avatar,
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { count, humanize } from '@/lib/format';

export const metadata = { title: 'Time off' };

const TONES = { pending: 'caution', approved: 'positive', denied: 'neutral' } as const;

/**
 * Time-off requests.
 *
 * Approved leave is a hard constraint for the assignment engine — a guide on
 * approved leave is never offered a shift — so this page is where a manager's
 * decision actually changes what the scheduler can do.
 */
export default function TimeOffPage() {
  const repo = getRepository();
  const today = new Date().toISOString().slice(0, 10);

  const requests = repo.data.staff
    .flatMap((member) => member.timeOff.map((request) => ({ member, request })))
    .sort((a, b) => a.request.startDate.localeCompare(b.request.startDate));

  const pending = requests.filter((r) => r.request.status === 'pending');
  const activeNow = requests.filter(
    (r) => r.request.status === 'approved' && today >= r.request.startDate && today <= r.request.endDate,
  );
  const upcoming = requests.filter((r) => r.request.status === 'approved' && r.request.startDate > today);

  return (
    <>
      <PageHeader
        title="Time off"
        description="Leave requests, and who is unavailable to be rostered."
      />
      <ModuleChrome moduleKey="staff" />

      <StatGrid columns={3} className="mb-4">
        <StatCard
          label="Awaiting a decision"
          value={count(pending.length)}
          changeTone={pending.length > 0 ? 'caution' : 'neutral'}
        />
        <StatCard label="Off right now" value={count(activeNow.length)} />
        <StatCard label="Approved upcoming" value={count(upcoming.length)} />
      </StatGrid>

      <Card flush>
        <CardHeader title="Requests" description="Earliest start date first" />
        {requests.length === 0 ? (
          <EmptyState title="No time-off requests" description="Nobody has booked leave." />
        ) : (
          <ul className="divide-y divide-line">
            {requests.map(({ member, request }) => {
              const isNow = today >= request.startDate && today <= request.endDate;
              const days =
                Math.round(
                  (new Date(`${request.endDate}T12:00:00Z`).getTime() -
                    new Date(`${request.startDate}T12:00:00Z`).getTime()) /
                    86_400_000,
                ) + 1;

              return (
                <li key={request.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                  <Avatar name={`${member.firstName} ${member.lastName}`} src={member.avatarUrl} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">
                      {member.firstName} {member.lastName}
                    </p>
                    <p className="truncate text-xs text-ink-muted">
                      {formatDate(request.startDate)} → {formatDate(request.endDate)} · {count(days)}{' '}
                      {days === 1 ? 'day' : 'days'} · {request.reason}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {isNow && request.status === 'approved' && (
                      <Badge tone="info" size="sm">Off now</Badge>
                    )}
                    <Badge tone={TONES[request.status]}>{humanize(request.status)}</Badge>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
