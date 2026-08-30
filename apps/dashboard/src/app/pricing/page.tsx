import { Layers } from 'lucide-react';
import { formatDate, WEEKDAY_LABELS } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { money, count } from '@/lib/format';

export const metadata = { title: 'Pricing schedules' };

/**
 * Pricing schedules — reusable rule templates attached to many products.
 *
 * Rules evaluate in ascending priority and stack unless one is marked
 * non-stackable, so priority is shown on every rule: it is the difference
 * between a 15% seasonal uplift compounding with a weekend premium and
 * replacing it.
 */
export default function PricingSchedulesPage() {
  const repo = getRepository();

  const schedules = [...repo.data.pricingSchedules].sort((a, b) => a.priority - b.priority);
  const ruleCount = schedules.reduce((sum, s) => sum + s.rules.length, 0);

  const describeAdjustment = (mode: string, value: number) => {
    switch (mode) {
      case 'increase_percent': return `+${(value / 100).toFixed(0)}%`;
      case 'decrease_percent': return `−${(value / 100).toFixed(0)}%`;
      case 'increase_flat': return `+${money(value)}`;
      case 'decrease_flat': return `−${money(value)}`;
      case 'set': return `set to ${money(value)}`;
      default: return '—';
    }
  };

  return (
    <>
      <PageHeader
        title="Pricing"
        description="Seasonal, weekday, time-of-day and demand rules — written once, attached to many products."
      />
      <ModuleChrome
        moduleKey="pricing"
        badges={{ recommendations: repo.data.priceRecommendations.filter((r) => r.status === 'pending').length }}
      />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Schedules" value={count(schedules.length)} icon={<Layers className="h-4 w-4" />} />
        <StatCard label="Rules" value={count(ruleCount)} />
        <StatCard label="Active schedules" value={count(schedules.filter((s) => s.active).length)} />
        <StatCard
          label="Products with dynamic pricing"
          value={count(repo.data.dynamicPricingConfigs.filter((c) => c.enabled).length)}
        />
      </StatGrid>

      {schedules.length === 0 ? (
        <Card flush>
          <EmptyState title="No pricing schedules" description="Everything sells at its list price." />
        </Card>
      ) : (
        <div className="space-y-3">
          {schedules.map((schedule) => {
            const products =
              schedule.productIds.length === 0
                ? ['All products']
                : schedule.productIds
                    .map((id) => repo.index.productById.get(id)?.name)
                    .filter((name): name is string => Boolean(name));

            return (
              <Card key={schedule.id} flush>
                <CardHeader
                  title={
                    <span className="flex items-center gap-2">
                      <span className="tnum flex h-5 min-w-5 items-center justify-center rounded bg-surface-sunken px-1 text-[11px] text-ink-subtle">
                        {schedule.priority}
                      </span>
                      {schedule.name}
                    </span>
                  }
                  description={schedule.description}
                  action={
                    <Badge tone={schedule.active ? 'positive' : 'neutral'} dot>
                      {schedule.active ? 'Active' : 'Paused'}
                    </Badge>
                  }
                />
                <CardBody className="space-y-3">
                  <div className="flex flex-wrap gap-1">
                    {products.slice(0, 6).map((name) => (
                      <Badge key={name} tone="neutral" size="sm" variant="outline">{name}</Badge>
                    ))}
                    {products.length > 6 && (
                      <Badge tone="neutral" size="sm" variant="outline">+{products.length - 6} more</Badge>
                    )}
                  </div>

                  <ul className="divide-y divide-line rounded-xl border border-line">
                    {schedule.rules.map((rule) => (
                      <li key={rule.id} className="p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-medium text-ink">{rule.name}</p>
                          <div className="flex items-center gap-1.5">
                            {!rule.stackable && (
                              <Badge tone="caution" size="sm">Stops evaluation</Badge>
                            )}
                            <Badge
                              tone={
                                rule.adjustment.mode.startsWith('increase') ? 'positive' : 'info'
                              }
                            >
                              {describeAdjustment(rule.adjustment.mode, rule.adjustment.value)}
                            </Badge>
                          </div>
                        </div>

                        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
                          {rule.dateRanges.length > 0 && (
                            <span>
                              {rule.dateRanges
                                .map((r) => `${formatDate(r.start)} – ${formatDate(r.end)}`)
                                .join(', ')}
                            </span>
                          )}
                          {rule.weekdays.length > 0 && (
                            <span>{rule.weekdays.map((d) => WEEKDAY_LABELS[d]).join(', ')}</span>
                          )}
                          {rule.timeRanges.length > 0 && (
                            <span>{rule.timeRanges.map((r) => `${r.start}–${r.end}`).join(', ')}</span>
                          )}
                          {rule.leadTimeDaysMax != null && (
                            <span>Booked within {rule.leadTimeDaysMax} days of travel</span>
                          )}
                          {rule.leadTimeDaysMin != null && (
                            <span>Booked {rule.leadTimeDaysMin}+ days ahead</span>
                          )}
                          {rule.remainingCapacityMin != null && (
                            <span>
                              When {Math.round(rule.remainingCapacityMin * 100)}%+ capacity remains
                            </span>
                          )}
                          {rule.minPartySize != null && <span>Parties of {rule.minPartySize}+</span>}
                        </div>
                      </li>
                    ))}
                  </ul>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
