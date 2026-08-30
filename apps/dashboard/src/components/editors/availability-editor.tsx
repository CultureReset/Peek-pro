'use client';

import * as React from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { AvailabilityRule, Weekday } from '@peek/core';
import { WEEKDAY_LABELS, expandAvailability } from '@peek/core';
import { Alert, Button, Drawer, Field, Input, Select, Switch } from '@peek/ui';
import { deleteAvailabilityRuleAction, saveAvailabilityRuleAction } from '@/lib/actions';
import { EditorError, EditorFooter, MultiSelect, NumberField, useEditorSubmit } from './editor-kit';

/**
 * Availability rule editor.
 *
 * A rule is a *generator*, not a list of departures: "every Tue–Sun from May to
 * September, at 09:00, 13:00 and 17:00". That indirection is what makes a
 * season editable in one place, and it is also what makes it hard to reason
 * about — nobody can tell at a glance how many departures "weekdays, 30-minute
 * intervals, 08:00–18:00" produces.
 *
 * So the editor expands the draft rule through the real availability engine and
 * reports what it would generate over the next fortnight before it is saved.
 */

type Draft = {
  id?: string;
  productId: string;
  locationId: string;
  name: string;
  startDate: string;
  endDate: string;
  weekdays: Weekday[];
  startTimes: string[];
  windowStart?: string;
  windowEnd?: string;
  intervalMinutes?: number;
  capacity?: number;
  active: boolean;
  priority?: number;
};

export interface AvailabilityEditorProps {
  products: { id: string; name: string; bookingModel: string; defaultCapacity: number }[];
  locations: { value: string; label: string }[];
  existing?: AvailabilityRule;
  /** Preselects the product when launched from a product's own page. */
  defaultProductId?: string;
}

const WEEKDAY_OPTIONS = ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).map((day) => ({
  value: String(day) as string,
  label: WEEKDAY_LABELS[day]!.slice(0, 3),
}));

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function emptyDraft(productId: string, locationId: string): Draft {
  const start = new Date();
  const end = new Date(start.getTime() + 180 * 86_400_000);
  return {
    productId,
    locationId,
    name: 'Main season',
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
    weekdays: [1, 2, 3, 4, 5, 6, 0],
    startTimes: ['09:00', '13:00'],
    windowStart: '09:00',
    windowEnd: '17:00',
    intervalMinutes: 30,
    active: true,
  };
}

function toDraft(rule: AvailabilityRule): Draft {
  return {
    id: rule.id,
    productId: rule.productId,
    locationId: rule.locationId,
    name: rule.name,
    startDate: rule.startDate,
    endDate: rule.endDate,
    weekdays: [...rule.weekdays],
    startTimes: [...rule.startTimes],
    windowStart: rule.windowStart,
    windowEnd: rule.windowEnd,
    intervalMinutes: rule.intervalMinutes,
    capacity: rule.capacity,
    active: rule.active,
    priority: rule.priority,
  };
}

export function AvailabilityRuleEditorButton({
  products,
  locations,
  existing,
  defaultProductId,
}: AvailabilityEditorProps) {
  const [draft, setDraft] = React.useState<Draft | null>(null);

  const submit = useEditorSubmit(
    (payload: Draft) => saveAvailabilityRuleAction(payload as never),
    { successMessage: 'Availability saved', onSuccess: () => setDraft(null) },
  );

  const remove = useEditorSubmit((id: string) => deleteAvailabilityRuleAction(id), {
    successMessage: 'Rule deleted',
    onSuccess: () => setDraft(null),
  });

  const update = (patch: Partial<Draft>) =>
    setDraft((current) => (current ? { ...current, ...patch } : current));

  const product = products.find((entry) => entry.id === draft?.productId);
  const isTimeslot = product?.bookingModel === 'timeslot';

  /**
   * Expand the unsaved rule through the availability engine. Two weeks is
   * enough to show the weekday pattern repeating without the count becoming
   * an abstraction again.
   */
  const projection = React.useMemo(() => {
    if (!draft || !product) return null;

    const from = today();
    const to = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);

    try {
      const slots = expandAvailability({
        product: {
          ...product,
          defaultCapacity: draft.capacity ?? product.defaultCapacity,
        } as never,
        rules: [
          {
            ...draft,
            id: draft.id ?? 'preview',
            orgId: 'preview',
            priority: draft.priority ?? 10,
            createdAt: '',
            updatedAt: '',
          } as unknown as AvailabilityRule,
        ],
        // A draft has no persisted state yet — this shows the rule's own output.
        persistedSessions: [],
        blocks: [],
        from,
        to,
      });

      const byDay = new Map<string, number>();
      for (const slot of slots) {
        const day = slot.startAt.slice(0, 10);
        byDay.set(day, (byDay.get(day) ?? 0) + 1);
      }

      return {
        total: slots.length,
        seats: slots.reduce((sum, slot) => sum + slot.capacity, 0),
        days: byDay.size,
        firstTimes: slots.slice(0, 6).map((slot) => slot.startAt.slice(11, 16)),
      };
    } catch {
      return null;
    }
  }, [draft, product]);

  return (
    <>
      <Button
        variant={existing ? 'ghost' : 'secondary'}
        size="sm"
        onClick={() =>
          setDraft(
            existing
              ? toDraft(existing)
              : emptyDraft(defaultProductId ?? products[0]?.id ?? '', locations[0]?.value ?? ''),
          )
        }
      >
        {existing ? (
          <>
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </>
        ) : (
          <>
            <Plus className="h-3.5 w-3.5" />
            New rule
          </>
        )}
      </Button>

      <Drawer
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={draft?.id ? `Edit ${draft.name}` : 'New availability rule'}
        description={product?.name}
        width="lg"
        footer={
          draft && (
            <EditorFooter
              onCancel={() => setDraft(null)}
              onSave={() => submit.submit(draft)}
              pending={submit.pending}
              destructive={
                draft.id ? (
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={remove.pending}
                    onClick={() => remove.submit(draft.id!)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                ) : undefined
              }
            />
          )
        }
      >
        {draft && (
          <div className="space-y-5">
            <EditorError error={submit.error ?? remove.error} />

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name" required error={submit.fieldErrors.name}>
                <Input
                  value={draft.name}
                  placeholder="Summer season"
                  invalid={Boolean(submit.fieldErrors.name)}
                  onChange={(event) => update({ name: event.target.value })}
                />
              </Field>

              <Field label="Product" required error={submit.fieldErrors.productId}>
                <Select
                  value={draft.productId}
                  options={products.map((entry) => ({ value: entry.id, label: entry.name }))}
                  onChange={(event) => update({ productId: event.target.value })}
                />
              </Field>

              <Field label="Location" required error={submit.fieldErrors.locationId}>
                <Select
                  value={draft.locationId}
                  options={locations}
                  onChange={(event) => update({ locationId: event.target.value })}
                />
              </Field>

              <NumberField
                label="Capacity override"
                hint={`Leave 0 to use the product default (${product?.defaultCapacity ?? 0}).`}
                value={draft.capacity ?? 0}
                min={0}
                error={submit.fieldErrors.capacity}
                onChange={(capacity) => update({ capacity: capacity || undefined })}
              />

              <Field label="Season starts" error={submit.fieldErrors.startDate}>
                <Input
                  type="date"
                  value={draft.startDate}
                  onChange={(event) => update({ startDate: event.target.value })}
                />
              </Field>

              <Field label="Season ends" error={submit.fieldErrors.endDate}>
                <Input
                  type="date"
                  value={draft.endDate}
                  invalid={Boolean(submit.fieldErrors.endDate)}
                  onChange={(event) => update({ endDate: event.target.value })}
                />
              </Field>
            </div>

            <Field label="Days it runs" required error={submit.fieldErrors.weekdays}>
              <MultiSelect
                options={WEEKDAY_OPTIONS}
                selected={draft.weekdays.map(String)}
                onChange={(next) => update({ weekdays: next.map(Number) as Weekday[] })}
              />
            </Field>

            {/* Timeslot products list departures; everything else defines a window. */}
            {isTimeslot ? (
              <Field
                label="Departure times"
                required
                hint="One per line, 24-hour."
                error={submit.fieldErrors.startTimes}
              >
                <textarea
                  rows={4}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2 font-mono text-sm text-ink focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
                  value={draft.startTimes.join('\n')}
                  onChange={(event) =>
                    update({
                      startTimes: event.target.value
                        .split('\n')
                        .map((line) => line.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </Field>
            ) : (
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Opens" error={submit.fieldErrors.windowStart}>
                  <Input
                    type="time"
                    value={draft.windowStart ?? '09:00'}
                    onChange={(event) => update({ windowStart: event.target.value })}
                  />
                </Field>
                <Field label="Last start" error={submit.fieldErrors.windowEnd}>
                  <Input
                    type="time"
                    value={draft.windowEnd ?? '17:00'}
                    invalid={Boolean(submit.fieldErrors.windowEnd)}
                    onChange={(event) => update({ windowEnd: event.target.value })}
                  />
                </Field>
                <NumberField
                  label="Slot every"
                  suffix="min"
                  value={draft.intervalMinutes ?? 30}
                  min={5}
                  error={submit.fieldErrors.intervalMinutes}
                  onChange={(intervalMinutes) => update({ intervalMinutes })}
                />
              </div>
            )}

            <Switch
              checked={draft.active}
              onChange={(active) => update({ active })}
              label="Rule is live"
              description="Inactive rules generate nothing. Bookings on already-generated departures stay."
            />

            {/* What this rule actually produces. */}
            {projection && (
              <Alert
                tone={projection.total === 0 ? 'caution' : 'info'}
                title={
                  projection.total === 0
                    ? 'This rule generates no departures'
                    : `${projection.total} departures over the next 14 days`
                }
              >
                {projection.total === 0 ? (
                  'Check the season dates and weekdays — nothing inside the next fortnight matches.'
                ) : (
                  <>
                    Across {projection.days} operating {projection.days === 1 ? 'day' : 'days'}, offering{' '}
                    {projection.seats.toLocaleString()} bookable{' '}
                    {product?.bookingModel === 'timeslot' ? 'seats' : 'units'}. First departures:{' '}
                    {projection.firstTimes.join(', ')}
                    {projection.total > 6 ? '…' : ''}
                  </>
                )}
              </Alert>
            )}
          </div>
        )}
      </Drawer>
    </>
  );
}
