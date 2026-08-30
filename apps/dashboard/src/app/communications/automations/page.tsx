import { formatDuration } from '@peek/core';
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

export const metadata = { title: 'Automations' };

const TRIGGER_LABELS: Record<string, string> = {
  booking_created: 'when a booking is made',
  before_start: 'before the experience starts',
  after_end: 'after the experience ends',
  booking_cancelled: 'when a booking is cancelled',
  booking_rescheduled: 'when a booking is rescheduled',
  waiver_outstanding: 'while a waiver is unsigned',
  payment_failed: 'when a payment fails',
  balance_due: 'while a balance is outstanding',
  cart_abandoned: 'when a cart is abandoned',
  waitlist_spot_open: 'when a waitlist spot opens',
};

/**
 * Lifecycle automations.
 *
 * Deliberately simpler than the workflow builder: one trigger, one template,
 * one offset. Anything more complicated belongs in Workflows, and keeping the
 * line clear is what lets front-desk staff safely edit these.
 */
export default function AutomationsPage() {
  const repo = getRepository();

  const automations = [...repo.data.automations].sort((a, b) => a.offsetMinutes - b.offsetMinutes);
  const active = automations.filter((a) => a.active);
  const sent30d = automations.reduce((sum, a) => sum + a.stats.sent30d, 0);
  const weightedOpen =
    sent30d > 0
      ? automations.reduce((sum, a) => sum + a.stats.openRate * a.stats.sent30d, 0) / sent30d
      : 0;

  const describeTiming = (offsetMinutes: number, trigger: string) => {
    if (offsetMinutes === 0) return 'immediately';
    const magnitude = formatDuration(Math.abs(offsetMinutes));
    if (trigger === 'before_start' || offsetMinutes < 0) return `${magnitude} before`;
    return `${magnitude} after`;
  };

  return (
    <>
      <PageHeader
        title="Automations"
        description="Messages that fire on their own at each lifecycle moment."
      />
      <ModuleChrome moduleKey="communications" />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Active automations" value={count(active.length)} hint={`${count(automations.length)} configured`} />
        <StatCard label="Messages sent · 30 days" value={count(sent30d)} />
        <StatCard label="Weighted open rate" value={percent(weightedOpen)} />
        <StatCard
          label="Paused"
          value={count(automations.length - active.length)}
          changeTone={automations.length - active.length > 0 ? 'caution' : 'neutral'}
        />
      </StatGrid>

      <Card flush>
        <CardHeader title="All automations" description="Ordered by when they fire relative to the trip" />
        {automations.length === 0 ? (
          <EmptyState title="No automations" description="Nothing sends automatically yet." />
        ) : (
          <ul className="divide-y divide-line">
            {automations.map((automation) => {
              const template = repo.data.messageTemplates.find((t) => t.id === automation.templateId);
              const products =
                automation.productIds.length === 0
                  ? 'All products'
                  : automation.productIds
                      .map((id) => repo.index.productById.get(id)?.name)
                      .filter(Boolean)
                      .join(', ');

              return (
                <li key={automation.id} className="px-4 py-3.5 sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-ink">{automation.name}</p>
                        <Badge tone="neutral" size="sm" variant="outline">
                          {humanize(automation.channel)}
                        </Badge>
                        <Badge tone={automation.active ? 'positive' : 'neutral'} dot>
                          {automation.active ? 'Active' : 'Paused'}
                        </Badge>
                      </div>
                      <p className="mt-1 text-sm text-ink-muted">
                        Sends{' '}
                        <span className="font-medium text-ink">
                          {describeTiming(automation.offsetMinutes, automation.trigger)}
                        </span>{' '}
                        {TRIGGER_LABELS[automation.trigger] ?? humanize(automation.trigger)}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-subtle">
                        Template: {template?.name ?? automation.templateId} · {products}
                      </p>
                    </div>

                    <dl className="flex shrink-0 gap-4 text-right">
                      <div>
                        <dt className="text-[10px] text-ink-subtle">Sent · 30d</dt>
                        <dd className="tnum text-sm font-semibold text-ink">{count(automation.stats.sent30d)}</dd>
                      </div>
                      <div>
                        <dt className="text-[10px] text-ink-subtle">Open</dt>
                        <dd className="tnum text-sm font-semibold text-ink">
                          {percent(automation.stats.openRate)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] text-ink-subtle">Click</dt>
                        <dd className="tnum text-sm font-semibold text-ink">
                          {percent(automation.stats.clickRate)}
                        </dd>
                      </div>
                    </dl>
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
