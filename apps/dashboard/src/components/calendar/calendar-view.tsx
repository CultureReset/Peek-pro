'use client';

import * as React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { SessionSlot } from '@peek/core';
import { formatDate, formatDateShort, formatTime, WEEKDAY_LABELS } from '@peek/core';
import { Badge, Button, Card, EmptyState, Progress, SegmentedControl, Select, cn } from '@peek/ui';
import { utilizationTone } from '@/components/common/status';
import { count, percent } from '@/lib/format';

export interface CalendarSlot extends SessionSlot {
  productName: string;
  locationName: string;
}

export interface CalendarBlock {
  id: string;
  startAt: string;
  endAt: string;
  reason: string;
}

type ViewMode = 'day' | 'week' | 'month';

/**
 * Calendar.
 *
 * A single slot list is projected three ways rather than three separate data
 * paths: a timeline for one day, a seven-column grid for a week, and a density
 * grid for a month. Below `sm` the week and month views collapse to a scrollable
 * agenda, because a 7×24 grid is unusable on a phone.
 */
export function CalendarView({
  slots,
  blocks,
  products,
  anchorDate,
  onNavigate,
}: {
  slots: CalendarSlot[];
  blocks: CalendarBlock[];
  products: { id: string; name: string }[];
  anchorDate: string;
  onNavigate: (date: string, view: ViewMode) => void;
}) {
  const [view, setView] = React.useState<ViewMode>('week');
  const [productId, setProductId] = React.useState('all');
  const [showSoldOut, setShowSoldOut] = React.useState(true);

  const visible = React.useMemo(
    () =>
      slots.filter((slot) => {
        if (productId !== 'all' && slot.productId !== productId) return false;
        if (!showSoldOut && slot.remaining === 0) return false;
        return true;
      }),
    [slots, productId, showSoldOut],
  );

  const byDate = React.useMemo(() => {
    const map = new Map<string, CalendarSlot[]>();
    for (const slot of visible) {
      const key = slot.startAt.slice(0, 10);
      const list = map.get(key) ?? [];
      list.push(slot);
      map.set(key, list);
    }
    for (const list of map.values()) list.sort((a, b) => a.startAt.localeCompare(b.startAt));
    return map;
  }, [visible]);

  const dates = React.useMemo(() => {
    const out: string[] = [];
    const anchor = new Date(`${anchorDate}T12:00:00Z`);

    if (view === 'day') return [anchorDate];

    if (view === 'week') {
      const day = anchor.getUTCDay();
      const monday = new Date(anchor);
      monday.setUTCDate(anchor.getUTCDate() - (day === 0 ? 6 : day - 1));
      for (let i = 0; i < 7; i += 1) {
        const d = new Date(monday);
        d.setUTCDate(monday.getUTCDate() + i);
        out.push(d.toISOString().slice(0, 10));
      }
      return out;
    }

    // Month view pads to whole weeks so the grid never has ragged edges.
    const first = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1, 12));
    const startDay = first.getUTCDay();
    const gridStart = new Date(first);
    gridStart.setUTCDate(first.getUTCDate() - (startDay === 0 ? 6 : startDay - 1));
    for (let i = 0; i < 42; i += 1) {
      const d = new Date(gridStart);
      d.setUTCDate(gridStart.getUTCDate() + i);
      out.push(d.toISOString().slice(0, 10));
    }
    return out;
  }, [anchorDate, view]);

  const shift = (direction: -1 | 1) => {
    const anchor = new Date(`${anchorDate}T12:00:00Z`);
    if (view === 'day') anchor.setUTCDate(anchor.getUTCDate() + direction);
    else if (view === 'week') anchor.setUTCDate(anchor.getUTCDate() + direction * 7);
    else anchor.setUTCMonth(anchor.getUTCMonth() + direction);
    onNavigate(anchor.toISOString().slice(0, 10), view);
  };

  const today = new Date().toISOString().slice(0, 10);
  const currentMonth = anchorDate.slice(0, 7);

  const rangeLabel =
    view === 'day'
      ? formatDate(anchorDate)
      : view === 'week'
        ? `${formatDateShort(dates[0])} – ${formatDateShort(dates[6])}`
        : new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
            new Date(`${anchorDate}T12:00:00Z`),
          );

  return (
    <>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex items-center gap-1.5">
          <Button size="icon" variant="secondary" onClick={() => shift(-1)} aria-label="Previous">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button size="icon" variant="secondary" onClick={() => shift(1)} aria-label="Next">
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button variant="secondary" onClick={() => onNavigate(today, view)}>
            Today
          </Button>
          <p className="ml-2 text-sm font-semibold text-ink">{rangeLabel}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          <Select
            aria-label="Product"
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            options={[{ value: 'all', label: 'All products' }, ...products.map((p) => ({ value: p.id, label: p.name }))]}
            className="w-full sm:w-52"
          />
          <Button
            variant={showSoldOut ? 'secondary' : 'primary'}
            onClick={() => setShowSoldOut((v) => !v)}
          >
            {showSoldOut ? 'Hide sold out' : 'Sold out hidden'}
          </Button>
          <SegmentedControl<ViewMode>
            value={view}
            onChange={setView}
            options={[
              { value: 'day', label: 'Day' },
              { value: 'week', label: 'Week' },
              { value: 'month', label: 'Month' },
            ]}
          />
        </div>
      </div>

      {blocks.length > 0 && view !== 'month' && (
        <div className="mb-3 flex flex-wrap gap-2">
          {blocks
            .filter((block) => dates.includes(block.startAt.slice(0, 10)))
            .map((block) => (
              <Badge key={block.id} tone="critical" variant="soft">
                {formatDateShort(block.startAt)} — {block.reason}
              </Badge>
            ))}
        </div>
      )}

      {/* --------------------------- day --------------------------- */}
      {view === 'day' && <AgendaList slots={byDate.get(anchorDate) ?? []} showDate={false} />}

      {/* -------------------------- week --------------------------- */}
      {view === 'week' && (
        <>
          <div className="hidden gap-2 sm:grid sm:grid-cols-7">
            {dates.map((date) => {
              const daySlots = byDate.get(date) ?? [];
              const capacity = daySlots.reduce((sum, s) => sum + s.capacity, 0);
              const booked = daySlots.reduce((sum, s) => sum + s.booked, 0);
              const fill = capacity > 0 ? booked / capacity : 0;

              return (
                <div
                  key={date}
                  className={cn(
                    'flex min-h-[16rem] flex-col rounded-xl border bg-surface',
                    date === today ? 'border-brand-400 ring-1 ring-brand-200' : 'border-line',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onNavigate(date, 'day')}
                    className="border-b border-line px-2.5 py-2 text-left transition-colors hover:bg-surface-sunken"
                  >
                    <p className="text-[10px] uppercase tracking-wide text-ink-subtle">
                      {WEEKDAY_LABELS[new Date(`${date}T12:00:00Z`).getUTCDay() as 0]}
                    </p>
                    <p className={cn('tnum text-sm font-semibold', date === today ? 'text-brand-700 dark:text-brand-300' : 'text-ink')}>
                      {Number(date.slice(8))}
                    </p>
                    {capacity > 0 && (
                      <div className="mt-1">
                        <Progress value={fill} tone={utilizationTone(fill)} />
                        <p className="tnum mt-0.5 text-[10px] text-ink-subtle">
                          {booked}/{capacity}
                        </p>
                      </div>
                    )}
                  </button>

                  <div className="flex-1 space-y-1 overflow-y-auto p-1.5">
                    {daySlots.slice(0, 8).map((slot) => (
                      <SlotChip key={slot.id} slot={slot} />
                    ))}
                    {daySlots.length > 8 && (
                      <button
                        type="button"
                        onClick={() => onNavigate(date, 'day')}
                        className="w-full rounded-md px-1.5 py-1 text-left text-[11px] text-ink-subtle hover:bg-surface-sunken"
                      >
                        +{daySlots.length - 8} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Phones get an agenda instead of a grid. */}
          <div className="space-y-4 sm:hidden">
            {dates.map((date) => {
              const daySlots = byDate.get(date) ?? [];
              if (daySlots.length === 0) return null;
              return (
                <div key={date}>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                    {formatDateShort(date)}
                  </p>
                  <AgendaList slots={daySlots} showDate={false} />
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* -------------------------- month -------------------------- */}
      {view === 'month' && (
        <Card flush className="overflow-hidden">
          <div className="grid grid-cols-7 border-b border-line bg-surface-sunken">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label) => (
              <div key={label} className="px-2 py-1.5 text-center text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">
                {label}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {dates.map((date) => {
              const daySlots = byDate.get(date) ?? [];
              const capacity = daySlots.reduce((sum, s) => sum + s.capacity, 0);
              const booked = daySlots.reduce((sum, s) => sum + s.booked, 0);
              const fill = capacity > 0 ? booked / capacity : 0;
              const outsideMonth = date.slice(0, 7) !== currentMonth;

              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => onNavigate(date, 'day')}
                  className={cn(
                    'flex aspect-square flex-col items-start gap-1 border-b border-r border-line p-1.5 text-left transition-colors hover:bg-surface-sunken sm:aspect-auto sm:min-h-[6rem]',
                    outsideMonth && 'bg-surface-sunken/40',
                  )}
                >
                  <span
                    className={cn(
                      'tnum text-xs font-medium',
                      date === today
                        ? 'flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-white'
                        : outsideMonth
                          ? 'text-ink-subtle'
                          : 'text-ink',
                    )}
                  >
                    {Number(date.slice(8))}
                  </span>
                  {capacity > 0 && (
                    <>
                      <span className="hidden w-full sm:block">
                        <Progress value={fill} tone={utilizationTone(fill)} />
                      </span>
                      <span className="tnum text-[10px] text-ink-subtle">
                        <span className="hidden sm:inline">{booked}/{capacity} · </span>
                        {percent(fill)}
                      </span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </Card>
      )}
    </>
  );
}

function SlotChip({ slot }: { slot: CalendarSlot }) {
  const fill = slot.capacity > 0 ? (slot.booked + slot.held) / slot.capacity : 0;
  const tone = utilizationTone(fill);

  return (
    <div
      className={cn(
        'rounded-md px-1.5 py-1 text-[11px] leading-tight',
        slot.status === 'blocked'
          ? 'bg-critical/10 text-critical'
          : tone === 'critical'
            ? 'bg-critical/10 text-critical'
            : tone === 'caution'
              ? 'bg-caution/10 text-caution'
              : 'bg-brand-50 text-brand-800 dark:bg-brand-900/40 dark:text-brand-200',
      )}
      title={`${slot.productName} · ${slot.booked}/${slot.capacity}`}
    >
      <span className="tnum block font-medium">{formatTime(slot.startAt)}</span>
      <span className="block truncate">{slot.productName}</span>
      <span className="tnum block opacity-75">
        {slot.booked}/{slot.capacity}
      </span>
    </div>
  );
}

function AgendaList({ slots, showDate }: { slots: CalendarSlot[]; showDate: boolean }) {
  if (slots.length === 0) {
    return (
      <Card flush>
        <EmptyState
          title="Nothing scheduled"
          description="No departures or bookable slots for this day with the current filters."
        />
      </Card>
    );
  }

  return (
    <Card flush>
      <ul className="divide-y divide-line">
        {slots.map((slot) => {
          const fill = slot.capacity > 0 ? (slot.booked + slot.held) / slot.capacity : 0;
          return (
            <li key={slot.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
              <div className="tnum w-16 shrink-0 text-sm font-semibold text-ink">{formatTime(slot.startAt)}</div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-ink">{slot.productName}</p>
                <p className="truncate text-xs text-ink-muted">
                  {slot.locationName}
                  {showDate && ` · ${formatDateShort(slot.startAt)}`}
                </p>
              </div>
              <div className="w-24 shrink-0">
                <Progress value={fill} tone={utilizationTone(fill)} />
                <p className="tnum mt-0.5 text-right text-[10px] text-ink-subtle">
                  {count(slot.booked)}/{count(slot.capacity)}
                </p>
              </div>
              {slot.status !== 'scheduled' && (
                <Badge tone={slot.status === 'sold_out' ? 'caution' : 'critical'} size="sm">
                  {slot.status.replace('_', ' ')}
                </Badge>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
