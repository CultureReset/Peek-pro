import { Bot, Sparkles } from 'lucide-react';
import { addDays, dateKey, formatDateShort, formatTime, WEEKDAY_LABELS } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Alert,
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

export const metadata = { title: 'Schedule' };

const SHIFT_TONES = {
  draft: 'neutral',
  open: 'critical',
  assigned: 'brand',
  confirmed: 'positive',
  in_progress: 'info',
  completed: 'positive',
  no_show: 'critical',
  cancelled: 'neutral',
} as const;

/**
 * Two-week shift plan.
 *
 * Unfilled shifts lead, because an open shift 48 hours out is the single most
 * expensive thing on this page. Shifts created by the scheduling agent are
 * marked so a manager can see how much of the plan they did not have to build.
 */
export default function SchedulePage() {
  const repo = getRepository();
  const now = new Date().toISOString();
  const today = dateKey(now);
  const to = dateKey(addDays(now, 14));

  const shifts = repo.data.shifts
    .filter((s) => dateKey(s.startAt) >= today && dateKey(s.startAt) <= to)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));

  const open = shifts.filter((s) => s.status === 'open');
  const agentBuilt = shifts.filter((s) => s.createdBy === 'agent').length;

  const byDay = new Map<string, typeof shifts>();
  for (const shift of shifts) {
    const key = dateKey(shift.startAt);
    const list = byDay.get(key) ?? [];
    list.push(shift);
    byDay.set(key, list);
  }

  const totalHours = shifts.reduce(
    (sum, s) => sum + (new Date(s.endAt).getTime() - new Date(s.startAt).getTime()) / 3_600_000,
    0,
  );

  return (
    <>
      <PageHeader
        title="Schedule"
        description="The next fourteen days of shifts, and the gaps that still need a person."
      />
      <ModuleChrome moduleKey="staff" />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Shifts scheduled" value={count(shifts.length)} />
        <StatCard
          label="Unfilled"
          value={count(open.length)}
          changeTone={open.length > 0 ? 'critical' : 'positive'}
        />
        <StatCard label="Scheduled hours" value={`${Math.round(totalHours)}h`} />
        <StatCard
          label="Built by the agent"
          value={shifts.length > 0 ? `${Math.round((agentBuilt / shifts.length) * 100)}%` : '—'}
          icon={<Bot className="h-4 w-4" />}
        />
      </StatGrid>

      {open.length > 0 && (
        <Alert tone="caution" className="mb-4" title={`${open.length} shifts still need a guide`}>
          The scheduling agent has offered each one to qualified staff. Anything still open inside 72 hours is
          escalated for manual assignment.
        </Alert>
      )}

      {byDay.size === 0 ? (
        <Card flush>
          <EmptyState title="No shifts scheduled" description="Nothing is on the roster for the next two weeks." />
        </Card>
      ) : (
        <div className="space-y-3">
          {[...byDay.entries()].map(([day, rows]) => (
            <Card key={day} flush>
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    {WEEKDAY_LABELS[new Date(`${day}T12:00:00Z`).getUTCDay() as 0]}
                    <span className="font-normal text-ink-muted">{formatDateShort(day)}</span>
                  </span>
                }
                description={`${count(rows.length)} shifts`}
                action={
                  rows.some((r) => r.status === 'open') && (
                    <Badge tone="critical">{rows.filter((r) => r.status === 'open').length} open</Badge>
                  )
                }
              />
              <ul className="divide-y divide-line">
                {rows.map((shift) => {
                  const member = shift.staffId ? repo.index.staffById.get(shift.staffId) : undefined;
                  const location = repo.index.locationById.get(shift.locationId);

                  return (
                    <li key={shift.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                      <div className="tnum w-28 shrink-0 text-xs text-ink-muted">
                        {formatTime(shift.startAt)} – {formatTime(shift.endAt)}
                      </div>

                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        {member ? (
                          <>
                            <Avatar name={`${member.firstName} ${member.lastName}`} src={member.avatarUrl} size="xs" />
                            <div className="min-w-0">
                              <p className="truncate text-sm text-ink">
                                {member.firstName} {member.lastName}
                              </p>
                              <p className="truncate text-xs text-ink-subtle">
                                {shift.role} · {location?.name}
                              </p>
                            </div>
                          </>
                        ) : (
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-critical">Unfilled — {shift.role}</p>
                            <p className="text-xs text-ink-subtle">
                              {location?.name} · offered to {count(shift.openToStaffIds.length)} qualified staff
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {shift.createdBy === 'agent' && (
                          <Badge tone="brand" size="sm" variant="outline">
                            <Sparkles className="h-3 w-3" />
                            Agent
                          </Badge>
                        )}
                        <Badge tone={SHIFT_TONES[shift.status]} size="sm">
                          {humanize(shift.status)}
                        </Badge>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
