'use client';

import * as React from 'react';
import { Pencil, Plus } from 'lucide-react';
import type { DurationTier, Product, RatePlan } from '@peek/core';
import { formatDuration, resolvePrice } from '@peek/core';
import { Button, Card, CardBody, Drawer, Field, Input, Select, Switch } from '@peek/ui';
import { deactivateRatePlanAction, saveRatePlanAction } from '@/lib/actions';
import { money } from '@/lib/format';
import {
  EditorError,
  EditorFooter,
  MoneyInput,
  NumberField,
  PercentInput,
  RepeatableRows,
  useEditorSubmit,
} from './editor-kit';

/**
 * Rate plan editor.
 *
 * The interesting half is the duration ladder. Rental pricing is not a number,
 * it is a curve — $25 for an hour, $10 each hour after, never more than $60 a
 * day, 15% off from day three — and an operator cannot hold that curve in their
 * head from four separate numeric inputs. So the editor prices the ladder live
 * against the same engine checkout uses and shows what a guest would actually
 * pay at seven durations. Mistakes become visible instead of arithmetic.
 */

type Draft = {
  id?: string;
  name: string;
  unitType: RatePlan['unitType'];
  participantType?: RatePlan['participantType'];
  basePrice: number;
  cost?: number;
  minAge?: number;
  maxAge?: number;
  minQuantity: number;
  maxQuantity: number;
  consumesCapacity: boolean;
  groupSize?: number;
  active: boolean;
  durationPricing?: {
    tiers: DurationTier[];
    overageIncrementMinutes: number;
    overagePrice: number;
    dailyCap?: number;
    multiDayDiscountBps?: number;
    multiDayDiscountFromDay?: number;
  };
};

export interface RatePlanEditorProps {
  productId: string;
  productName: string;
  /** Drives whether the ladder applies, and how the preview prices it. */
  bookingModel: Product['bookingModel'];
  /** Omitted for "add a rate"; supplied to edit one in place. */
  existing?: RatePlan;
}

function toDraft(plan: RatePlan): Draft {
  return {
    id: plan.id,
    name: plan.name,
    unitType: plan.unitType,
    participantType: plan.participantType,
    basePrice: plan.basePrice,
    cost: plan.cost,
    minAge: plan.minAge,
    maxAge: plan.maxAge,
    minQuantity: plan.minQuantity,
    maxQuantity: plan.maxQuantity,
    consumesCapacity: plan.consumesCapacity,
    groupSize: plan.groupSize,
    active: plan.active,
    durationPricing: plan.durationPricing
      ? {
          tiers: plan.durationPricing.tiers.map((tier) => ({ ...tier })),
          overageIncrementMinutes: plan.durationPricing.overageIncrementMinutes,
          overagePrice: plan.durationPricing.overagePrice,
          dailyCap: plan.durationPricing.dailyCap,
          multiDayDiscountBps: plan.durationPricing.multiDayDiscountBps,
          multiDayDiscountFromDay: plan.durationPricing.multiDayDiscountFromDay,
        }
      : undefined,
  };
}

function emptyDraft(usesDuration: boolean): Draft {
  return {
    name: '',
    unitType: usesDuration ? 'unit' : 'person',
    participantType: usesDuration ? undefined : 'adult',
    basePrice: 2500,
    minQuantity: 1,
    maxQuantity: 10,
    consumesCapacity: true,
    active: true,
    durationPricing: usesDuration
      ? {
          tiers: [
            { minutes: 60, price: 2500, label: '1 hour' },
            { minutes: 240, price: 5000, label: 'Half day' },
          ],
          overageIncrementMinutes: 30,
          overagePrice: 800,
          dailyCap: 6500,
        }
      : undefined,
  };
}

/** Durations a guest realistically picks — enough to see the curve's shape. */
const PREVIEW_MINUTES = [30, 60, 120, 240, 480, 1440, 2880];

/**
 * Trigger plus drawer, shipped together so a server page can drop one next to
 * each rate it already renders without owning any open/closed state.
 */
export function RatePlanEditorButton({
  productId,
  productName,
  bookingModel,
  existing,
}: RatePlanEditorProps) {
  const usesDuration = bookingModel === 'duration' || bookingModel === 'multi_day';
  const [draft, setDraft] = React.useState<Draft | null>(null);
  // The cost-above-price warning blocks once, then lets the operator through.
  const [confirmed, setConfirmed] = React.useState(false);

  const submit = useEditorSubmit(
    (payload: { draft: Draft; confirmed: boolean }) =>
      saveRatePlanAction(productId, payload.draft as never, payload.confirmed),
    { successMessage: 'Rate saved', onSuccess: () => setDraft(null) },
  );

  const deactivate = useEditorSubmit((id: string) => deactivateRatePlanAction(id), {
    successMessage: 'Rate deactivated',
    onSuccess: () => setDraft(null),
  });

  const update = (patch: Partial<Draft>) => setDraft((current) => (current ? { ...current, ...patch } : current));
  const updateLadder = (patch: Partial<NonNullable<Draft['durationPricing']>>) =>
    setDraft((current) =>
      current?.durationPricing
        ? { ...current, durationPricing: { ...current.durationPricing, ...patch } }
        : current,
    );

  /**
   * Price the in-progress ladder through the real engine. This is the whole
   * reason `@peek/core` has no dependencies: the same `resolvePrice` that runs
   * at checkout runs here, in the browser, against an unsaved draft.
   */
  const preview = React.useMemo(() => {
    if (!draft?.durationPricing) return null;

    const plan = {
      ...draft,
      id: draft.id ?? 'preview',
      orgId: 'preview',
      productId,
      sortOrder: 0,
      createdAt: '',
      updatedAt: '',
    } as unknown as RatePlan;

    // Only the fields the ladder actually reads. Passing schedules would fold
    // seasonal rules into the preview and hide the shape of the ladder itself.
    const product = { id: productId, bookingModel } as unknown as Parameters<typeof resolvePrice>[1];
    const start = new Date();
    start.setHours(9, 0, 0, 0);

    return PREVIEW_MINUTES.map((minutes) => {
      const end = new Date(start.getTime() + minutes * 60_000);
      const priced = resolvePrice(plan, product, [], {
        now: start.toISOString(),
        startAt: start.toISOString(),
        endAt: end.toISOString(),
        partySize: 1,
      });
      return {
        minutes,
        total: priced.unitPrice,
        perHour: Math.round(priced.unitPrice / (minutes / 60)),
      };
    });
  }, [draft, productId, bookingModel]);

  // A curve that dips is the error the preview exists to catch.
  const inversion = React.useMemo(() => {
    if (!preview) return null;
    for (let i = 1; i < preview.length; i += 1) {
      if (preview[i]!.total < preview[i - 1]!.total) {
        return `${formatDuration(preview[i]!.minutes)} costs less than ${formatDuration(preview[i - 1]!.minutes)}.`;
      }
    }
    return null;
  }, [preview]);

  return (
    <>
      <Button
        variant={existing ? 'ghost' : 'secondary'}
        size="sm"
        onClick={() => {
          setConfirmed(false);
          setDraft(existing ? toDraft(existing) : emptyDraft(usesDuration));
        }}
      >
        {existing ? (
          <>
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </>
        ) : (
          <>
            <Plus className="h-3.5 w-3.5" />
            Add a rate
          </>
        )}
      </Button>

      <Drawer
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={draft?.id ? `Edit ${draft.name || 'rate'}` : 'New rate'}
        description={productName}
        width="lg"
        footer={
          draft && (
            <EditorFooter
              onCancel={() => setDraft(null)}
              onSave={() => submit.submit({ draft, confirmed })}
              pending={submit.pending}
              destructive={
                draft.id && draft.active ? (
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={deactivate.pending}
                    onClick={() => deactivate.submit(draft.id!)}
                  >
                    Deactivate
                  </Button>
                ) : undefined
              }
            />
          )
        }
      >
        {draft && (
          <div className="space-y-5">
            <EditorError error={submit.error ?? deactivate.error} />

            {/* The cost warning is advisory — offer the override rather than blocking. */}
            {submit.fieldErrors.cost && !confirmed && (
              <div className="rounded-lg border border-caution/40 bg-caution/10 px-3 py-2.5">
                <p className="text-xs text-ink">{submit.fieldErrors.cost}</p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-2"
                  onClick={() => {
                    setConfirmed(true);
                    submit.submit({ draft, confirmed: true });
                  }}
                >
                  Save anyway
                </Button>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name" required error={submit.fieldErrors.name}>
                <Input
                  value={draft.name}
                  placeholder={usesDuration ? 'Single kayak' : 'Adult'}
                  invalid={Boolean(submit.fieldErrors.name)}
                  onChange={(event) => update({ name: event.target.value })}
                />
              </Field>

              <Field
                label={draft.durationPricing ? 'Base price (before the ladder)' : 'Price'}
                required
                error={submit.fieldErrors.basePrice}
                hint={draft.durationPricing ? 'Used when no tier matches.' : undefined}
              >
                <MoneyInput
                  value={draft.basePrice}
                  invalid={Boolean(submit.fieldErrors.basePrice)}
                  onChange={(basePrice) => update({ basePrice })}
                />
              </Field>

              <Field label="Counts as" hint="Drives manifests and capacity.">
                <Select
                  value={draft.unitType}
                  options={[
                    { value: 'person', label: 'A person' },
                    { value: 'unit', label: 'A physical unit' },
                    { value: 'group', label: 'A group' },
                  ]}
                  onChange={(event) => update({ unitType: event.target.value as Draft['unitType'] })}
                />
              </Field>

              {draft.unitType === 'person' && (
                <Field label="Participant type" hint="Used for age checks and waiver routing.">
                  <Select
                    value={draft.participantType ?? 'adult'}
                    options={['adult', 'child', 'infant', 'senior', 'student', 'military'].map((value) => ({
                      value,
                      label: value[0]!.toUpperCase() + value.slice(1),
                    }))}
                    onChange={(event) =>
                      update({ participantType: event.target.value as Draft['participantType'] })
                    }
                  />
                </Field>
              )}

              {draft.unitType === 'group' && (
                <NumberField
                  label="People per group"
                  value={draft.groupSize ?? 4}
                  min={2}
                  error={submit.fieldErrors.groupSize}
                  onChange={(groupSize) => update({ groupSize })}
                />
              )}

              <Field
                label="Cost"
                hint="Optional. Feeds the margin column in Reports."
                error={confirmed ? undefined : submit.fieldErrors.cost}
              >
                <MoneyInput value={draft.cost ?? 0} onChange={(cost) => update({ cost })} />
              </Field>

              <NumberField
                label="Minimum quantity"
                value={draft.minQuantity}
                min={0}
                error={submit.fieldErrors.minQuantity}
                onChange={(minQuantity) => update({ minQuantity })}
              />
              <NumberField
                label="Maximum quantity"
                value={draft.maxQuantity}
                min={1}
                onChange={(maxQuantity) => update({ maxQuantity })}
              />

              {draft.unitType === 'person' && (
                <>
                  <NumberField
                    label="Minimum age"
                    value={draft.minAge ?? 0}
                    min={0}
                    error={submit.fieldErrors.minAge}
                    onChange={(minAge) => update({ minAge })}
                  />
                  <NumberField
                    label="Maximum age"
                    value={draft.maxAge ?? 120}
                    min={0}
                    onChange={(maxAge) => update({ maxAge })}
                  />
                </>
              )}
            </div>

            <div className="space-y-3 rounded-lg border border-line p-3">
              <Switch
                checked={draft.consumesCapacity}
                onChange={(consumesCapacity) => update({ consumesCapacity })}
                label="Consumes capacity"
                description="Turn off for spectators or non-participating companions."
              />
              <Switch
                checked={draft.active}
                onChange={(active) => update({ active })}
                label="Available for sale"
                description="Inactive rates stay on historical bookings but cannot be sold."
              />
            </div>

            {/* ---------------- Duration ladder ---------------- */}
            {draft.durationPricing && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-ink">Duration ladder</h3>
                  <span className="text-xs text-ink-subtle">Cheapest duration first</span>
                </div>

                {submit.fieldErrors.tiers && (
                  <p className="rounded-lg border border-critical/40 bg-critical/10 px-3 py-2 text-xs text-critical">
                    {submit.fieldErrors.tiers}
                  </p>
                )}

                <RepeatableRows
                  rows={draft.durationPricing.tiers}
                  minRows={1}
                  addLabel="Add a tier"
                  onChange={(tiers) => updateLadder({ tiers })}
                  makeEmpty={() => ({ minutes: 60, price: 1000, label: 'New tier' })}
                  renderRow={(tier, updateTier) => (
                    <div className="grid gap-2 sm:grid-cols-3">
                      <Field label="Label">
                        <Input
                          value={tier.label}
                          onChange={(event) => updateTier({ label: event.target.value })}
                        />
                      </Field>
                      <Field label="Minutes">
                        <Input
                          type="number"
                          value={String(tier.minutes)}
                          min={1}
                          onChange={(event) =>
                            updateTier({ minutes: Number.parseInt(event.target.value, 10) || 0 })
                          }
                        />
                      </Field>
                      <Field label="Price">
                        <MoneyInput value={tier.price} onChange={(price) => updateTier({ price })} />
                      </Field>
                    </div>
                  )}
                />

                <div className="grid gap-3 sm:grid-cols-2">
                  <NumberField
                    label="Overage increment"
                    suffix="min"
                    value={draft.durationPricing.overageIncrementMinutes}
                    min={5}
                    hint="Charged beyond the longest tier."
                    error={submit.fieldErrors.overageIncrementMinutes}
                    onChange={(overageIncrementMinutes) => updateLadder({ overageIncrementMinutes })}
                  />
                  <Field label="Price per increment" error={submit.fieldErrors.overagePrice}>
                    <MoneyInput
                      value={draft.durationPricing.overagePrice}
                      onChange={(overagePrice) => updateLadder({ overagePrice })}
                    />
                  </Field>
                  <Field
                    label="Daily cap"
                    hint="Never charge more than this for one day."
                    error={submit.fieldErrors.dailyCap}
                  >
                    <MoneyInput
                      value={draft.durationPricing.dailyCap ?? 0}
                      invalid={Boolean(submit.fieldErrors.dailyCap)}
                      onChange={(dailyCap) => updateLadder({ dailyCap })}
                    />
                  </Field>
                  <Field label="Multi-day discount" error={submit.fieldErrors.multiDayDiscountBps}>
                    <div className="flex gap-2">
                      <PercentInput
                        valueBps={draft.durationPricing.multiDayDiscountBps ?? 0}
                        onChange={(multiDayDiscountBps) => updateLadder({ multiDayDiscountBps })}
                      />
                      <Input
                        type="number"
                        min={2}
                        className="w-28"
                        leading="day"
                        value={String(draft.durationPricing.multiDayDiscountFromDay ?? 2)}
                        onChange={(event) =>
                          updateLadder({
                            multiDayDiscountFromDay: Number.parseInt(event.target.value, 10) || 2,
                          })
                        }
                      />
                    </div>
                  </Field>
                </div>

                {/* Live preview through the real engine. */}
                {preview && (
                  <Card>
                    <CardBody className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                          What a guest pays
                        </h4>
                        <span className="text-[11px] text-ink-subtle">Priced by the checkout engine</span>
                      </div>

                      {inversion && (
                        <p className="rounded-md border border-critical/40 bg-critical/10 px-2.5 py-1.5 text-xs text-critical">
                          {inversion} Longer rentals getting cheaper means every guest books the longer slot.
                        </p>
                      )}

                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="text-left text-ink-subtle">
                              <th className="py-1 pr-3 font-medium">Duration</th>
                              <th className="py-1 pr-3 font-medium">Total</th>
                              <th className="py-1 font-medium">Effective / hour</th>
                            </tr>
                          </thead>
                          <tbody>
                            {preview.map((row) => (
                              <tr key={row.minutes} className="border-t border-line">
                                <td className="py-1.5 pr-3 text-ink-muted">{formatDuration(row.minutes)}</td>
                                <td className="py-1.5 pr-3 font-medium tabular-nums text-ink">
                                  {money(row.total)}
                                </td>
                                <td className="py-1.5 tabular-nums text-ink-subtle">{money(row.perHour)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </CardBody>
                  </Card>
                )}
              </div>
            )}
          </div>
        )}
      </Drawer>
    </>
  );
}
