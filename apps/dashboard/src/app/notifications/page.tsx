import Link from 'next/link';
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
  Timeline,
} from '@peek/ui';
import { count, humanize } from '@/lib/format';

export const metadata = { title: 'Notifications' };

const SEVERITY_TONES = { info: 'info', success: 'positive', warning: 'caution', critical: 'critical' } as const;

/**
 * Operational alerts and the audit trail.
 *
 * Notifications are what needs a person; the audit log is what already
 * happened, including everything agents and channels did. Keeping them on one
 * page means "what changed and who changed it" is one scroll, not two screens.
 */
export default function NotificationsPage() {
  const repo = getRepository();
  const now = new Date().toISOString();

  const notifications = [...repo.data.notifications].sort((a, b) => b.at.localeCompare(a.at));
  const unread = notifications.filter((n) => !n.read);
  const critical = notifications.filter((n) => n.severity === 'critical');

  const audit = [...repo.data.auditEvents].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <>
      <PageHeader
        title="Notifications"
        description="What needs your attention, and a record of everything that has already happened."
      />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Unread" value={count(unread.length)} changeTone={unread.length > 0 ? 'caution' : 'positive'} />
        <StatCard
          label="Critical"
          value={count(critical.length)}
          changeTone={critical.length > 0 ? 'critical' : 'positive'}
        />
        <StatCard label="All notifications" value={count(notifications.length)} />
        <StatCard label="Audit events" value={count(audit.length)} />
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card flush>
          <CardHeader
            title="Notifications"
            description="Newest first"
            action={unread.length > 0 ? <Badge tone="brand">{count(unread.length)} unread</Badge> : undefined}
          />
          {notifications.length === 0 ? (
            <EmptyState title="Nothing to report" description="You are all caught up." />
          ) : (
            <ul className="divide-y divide-line">
              {notifications.map((notification) => {
                const body = (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span
                          className={
                            'mt-1.5 h-2 w-2 shrink-0 rounded-full ' +
                            (notification.severity === 'critical'
                              ? 'bg-critical'
                              : notification.severity === 'warning'
                                ? 'bg-caution'
                                : notification.severity === 'success'
                                  ? 'bg-positive'
                                  : 'bg-info')
                          }
                        />
                        <div className="min-w-0">
                          <p
                            className={
                              'text-sm ' + (notification.read ? 'text-ink-muted' : 'font-medium text-ink')
                            }
                          >
                            {notification.title}
                          </p>
                          <p className="mt-0.5 text-xs text-ink-muted">{notification.body}</p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge tone={SEVERITY_TONES[notification.severity]} size="sm" variant="outline">
                          {humanize(notification.kind)}
                        </Badge>
                        <span className="whitespace-nowrap text-[11px] text-ink-subtle">
                          {formatRelative(notification.at, now)}
                        </span>
                      </div>
                    </div>
                  </>
                );

                return (
                  <li key={notification.id}>
                    {notification.href ? (
                      <Link
                        href={notification.href}
                        className="block px-4 py-3 transition-colors hover:bg-surface-sunken/60 sm:px-5"
                      >
                        {body}
                      </Link>
                    ) : (
                      <div className="px-4 py-3 sm:px-5">{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card flush>
          <CardHeader title="Audit log" description="Who changed what, including agents and channels" />
          <div className="p-4 sm:p-5">
            <Timeline
              items={audit.slice(0, 20).map((event) => ({
                id: event.id,
                title: (
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[13px]">{event.summary}</span>
                  </span>
                ),
                description: (
                  <span className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      tone={
                        event.actorType === 'agent'
                          ? 'purple'
                          : event.actorType === 'system'
                            ? 'neutral'
                            : event.actorType === 'channel'
                              ? 'info'
                              : 'brand'
                      }
                      size="sm"
                      variant="outline"
                    >
                      {event.actorName}
                    </Badge>
                    <code className="text-[10px] text-ink-subtle">{event.action}</code>
                  </span>
                ),
                timestamp: formatRelative(event.at, now),
                tone:
                  event.actorType === 'agent'
                    ? 'purple'
                    : event.actorType === 'system'
                      ? 'neutral'
                      : 'brand',
              }))}
            />
          </div>
        </Card>
      </div>
    </>
  );
}
