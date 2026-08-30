import Link from 'next/link';
import { CalendarOff } from 'lucide-react';
import {
  addDays,
  dateKey,
  formatDate,
  formatDateShort,
  formatTime,
  hasPermission,
  WEEKDAY_LABELS,
} from '@peek/core';
import { getRepository } from '@peek/data';
import { AvailabilityRuleEditorButton } from '@/components/editors/availability-editor';
import { getSession } from '@/lib/session';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  HeatGrid,
  PageHeader,
  Progress,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { utilizationTone } from '@/components/common/status';
import { count, percent } from '@/lib/format';

export const metadata = { title: 'Availability' };

/**
 * Recurring schedules, seasons and blocks.
 *
 * Rules are the source of truth — sessions are only materialized once something
 * is booked against them — so this page edits the generator rather than the
 * generated rows, which is what keeps a season of daily departures cheap.
 */
export default async function AvailabilityPage() {
  const repo = getRepository();
  const session = await getSession();
  const canEdit = hasPermission(session.permissions, 'availability:edit');

  const editorProducts = repo.data.products.map((p) => ({
    id: p.id,
    name: p.name,
    bookingModel: p.bookingModel,
    defaultCapacity: p.defaultCapacity,
  }));
  const editorLocations = repo.data.locations.map((l) => ({ value: l.id, label: l.name }));
  const now = new Date().toISOString();
  const today = dateKey(now);
  const horizon = dateKey(addDays(now, 41));

  const rules = [...repo.data.availabilityRules].sort((a, b) => a.productId.localeCompare(b.productId));
  const blocks = [...repo.data.availabilityBlocks]
    .filter((b) => b.endAt >= now)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));

  const slots = repo.listAvailability({ from: today, to: horizon });
  const capacity = slots.reduce((sum, s) => sum + s.capacity, 0);
  const booked = slots.reduce((sum, s) => sum + s.booked, 0);
  const soldOut = slots.filter((s) => s.remaining === 0).length;

  // 42-cell density grid — six weeks, mirroring the month view.
  const byDate = new Map<string, { capacity: number; booked: number }>();
  for (const slot of slots) {
    const key = dateKey(slot.startAt);
    const entry = byDate.get(key) ?? { capacity: 0, booked: 0 };
    entry.capacity += slot.capacity;
    entry.booked += slot.booked;
    byDate.set(key, entry);
  }
  const cells = Array.from({ length: 42 }, (_, index) => {
    const date = dateKey(addDays(now, index));
    const entry = byDate.get(date);
    return {
      key: date,
      label: formatDateShort(date),
      value: entry && entry.capacity > 0 ? entry.booked / entry.capacity : 0,
    };
  });

  const byProduct = new Map<string, typeof rules>();
  for (const rule of rules) {
    const list = byProduct.get(rule.productId) ?? [];
    list.push(rule);
    byProduct.set(rule.productId, list);
  }

  return (
    <>
      <PageHeader
        title="Availability"
        description="The recurring rules that generate every bookable slot, plus the blocks that take capacity away."
        actions={
          canEdit ? (
            <AvailabilityRuleEditorButton products={editorProducts} locations={editorLocations} />
          ) : undefined
        }
      />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Active rules" value={count(rules.filter((r) => r.active).length)} />
        <StatCard label="Slots · next 6 weeks" value={count(slots.length)} />
        <StatCard
          label="Forward utilization"
          value={capacity > 0 ? percent(booked / capacity) : '—'}
          footer={capacity > 0 ? <Progress value={booked / capacity} tone={utilizationTone(booked / capacity)} /> : undefined}
        />
        <StatCard label="Sold-out slots" value={count(soldOut)} />
      </StatGrid>

      <div className="mb-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card flush>
          <CardHeader title="Rules by product" description="What generates your calendar" />
          <div className="divide-y divide-line">
            {[...byProduct.entries()].map(([productId, productRules]) => {
              const product = repo.index.productById.get(productId);
              return (
                <div key={productId} className="px-4 py-3 sm:px-5">
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <Link
                      href={`/catalog/${productId}`}
                      className="text-sm font-semibold text-ink hover:underline"
                    >
                      {product?.name ?? productId}
                    </Link>
                    <div className="flex items-center gap-2">
                      <Badge tone="neutral" size="sm" variant="outline">
                        {product?.bookingModel.replace('_', ' ')}
                      </Badge>
                      {canEdit && (
                        <AvailabilityRuleEditorButton
                          products={editorProducts}
                          locations={editorLocations}
                          defaultProductId={productId}
                        />
                      )}
                    </div>
                  </div>
                  <ul className="space-y-2">
                    {productRules.map((rule) => (
                      <li key={rule.id} className="rounded-lg bg-surface-sunken p-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[13px] font-medium text-ink">{rule.name}</p>
                          <div className="flex items-center gap-1.5">
                            <Badge tone={rule.active ? 'positive' : 'neutral'} size="sm">
                              {rule.active ? 'Active' : 'Paused'}
                            </Badge>
                            {rule.capacity != null && (
                              <Badge tone="neutral" size="sm" variant="outline">
                                cap {rule.capacity}
                              </Badge>
                            )}
                            {canEdit && (
                              <AvailabilityRuleEditorButton
                                products={editorProducts}
                                locations={editorLocations}
                                existing={rule}
                              />
                            )}
                          </div>
                        </div>
                        <p className="mt-1 text-xs text-ink-muted">
                          {formatDate(rule.startDate)} → {formatDate(rule.endDate)}
                        </p>
                        <div className="mt-1.5 flex items-center gap-1">
                          {([0, 1, 2, 3, 4, 5, 6] as const).map((day) => (
                            <span
                              key={day}
                              className={
                                'flex h-5 w-6 items-center justify-center rounded text-[10px] font-medium ' +
                                (rule.weekdays.includes(day)
                                  ? 'bg-brand-100 text-brand-800 dark:bg-brand-900/50 dark:text-brand-200'
                                  : 'bg-surface text-ink-subtle')
                              }
                            >
                              {WEEKDAY_LABELS[day].slice(0, 1)}
                            </span>
                          ))}
                          <span className="ml-2 text-xs text-ink-subtle">
                            {rule.startTimes.length > 0
                              ? rule.startTimes.join(' · ')
                              : `${rule.windowStart}–${rule.windowEnd} every ${rule.intervalMinutes}m`}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </Card>

        <div className="space-y-4">
          <Card flush>
            <CardHeader title="Density" description="Next six weeks, darker is fuller" />
            <CardBody>
              <HeatGrid
                cells={cells}
                formatTooltip={(cell) => `${cell.label}: ${percent(cell.value)} booked`}
              />
              <div className="mt-3 flex items-center justify-between text-[10px] text-ink-subtle">
                <span>Empty</span>
                <span>Full</span>
              </div>
            </CardBody>
          </Card>

          <Card flush>
            <CardHeader
              title="Blocks"
              description="Capacity removed without a booking"
              action={<Badge tone="critical">{count(blocks.length)}</Badge>}
            />
            {blocks.length === 0 ? (
              <EmptyState
                icon={<CalendarOff className="h-5 w-5" />}
                title="No blocks"
                description="Nothing is being held back."
              />
            ) : (
              <ul className="divide-y divide-line">
                {blocks.map((block) => (
                  <li key={block.id} className="px-4 py-2.5">
                    <p className="text-[13px] text-ink">{block.reason}</p>
                    <p className="mt-0.5 text-xs text-ink-subtle">
                      {formatDateShort(block.startAt)} {formatTime(block.startAt)} –{' '}
                      {formatTime(block.endAt)}
                      {block.productId && ` · ${repo.index.productById.get(block.productId)?.name}`}
                      {block.locationId && ` · ${repo.index.locationById.get(block.locationId)?.name}`}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
