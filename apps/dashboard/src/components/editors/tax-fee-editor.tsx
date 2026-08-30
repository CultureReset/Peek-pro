'use client';

import * as React from 'react';
import { Pencil, Plus } from 'lucide-react';
import type { Fee, TaxRate } from '@peek/core';
import { Alert, Button, Drawer, Field, Input, Select, Switch, Textarea } from '@peek/ui';
import { saveFeeAction, saveTaxAction } from '@/lib/actions';
import { money } from '@/lib/format';
import {
  EditorError,
  EditorFooter,
  MoneyInput,
  MultiSelect,
  PercentInput,
  useEditorSubmit,
} from './editor-kit';

/**
 * Tax and fee editors.
 *
 * These two look trivial and are not: the *order* they apply in changes the
 * money. A 10% service fee applied before a $20 discount is not the same charge
 * as one applied after, and a tax that includes fees in its base is not the same
 * as one that does not. Both editors therefore show a worked example on a
 * representative booking rather than only the rate.
 */

const SAMPLE_BASE = 20_000;
const SAMPLE_ADDONS = 3_000;

/* ------------------------------------------------------------------ *
 * Tax
 * ------------------------------------------------------------------ */

type TaxDraft = {
  id?: string;
  name: string;
  rateBps: number;
  inclusive: boolean;
  appliesTo: ('base' | 'addons' | 'fees' | 'deposits')[];
  locationIds: string[];
  active: boolean;
};

export function TaxEditorButton({
  existing,
  locations,
}: {
  existing?: TaxRate;
  locations: { value: string; label: string }[];
}) {
  const [draft, setDraft] = React.useState<TaxDraft | null>(null);

  const submit = useEditorSubmit((payload: TaxDraft) => saveTaxAction(payload), {
    successMessage: 'Tax saved',
    onSuccess: () => setDraft(null),
  });

  const update = (patch: Partial<TaxDraft>) =>
    setDraft((current) => (current ? { ...current, ...patch } : current));

  // What this rate does to a representative booking, both ways round.
  const worked = React.useMemo(() => {
    if (!draft) return null;
    const base =
      (draft.appliesTo.includes('base') ? SAMPLE_BASE : 0) +
      (draft.appliesTo.includes('addons') ? SAMPLE_ADDONS : 0);

    return draft.inclusive
      ? {
          // Inclusive: the displayed price already contains the tax.
          taxable: base,
          tax: Math.round(base - base / (1 + draft.rateBps / 10_000)),
          guestPays: base,
        }
      : {
          taxable: base,
          tax: Math.round((base * draft.rateBps) / 10_000),
          guestPays: base + Math.round((base * draft.rateBps) / 10_000),
        };
  }, [draft]);

  return (
    <>
      <Button
        variant={existing ? 'ghost' : 'secondary'}
        size="sm"
        onClick={() =>
          setDraft(
            existing
              ? {
                  id: existing.id,
                  name: existing.name,
                  rateBps: existing.rateBps,
                  inclusive: existing.inclusive,
                  appliesTo: [...existing.appliesTo],
                  locationIds: [...existing.locationIds],
                  active: existing.active,
                }
              : {
                  name: '',
                  rateBps: 875,
                  inclusive: false,
                  appliesTo: ['base', 'addons'],
                  locationIds: [],
                  active: true,
                },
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
            New tax
          </>
        )}
      </Button>

      <Drawer
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={draft?.id ? `Edit ${draft.name}` : 'New tax rate'}
        footer={
          draft && (
            <EditorFooter
              onCancel={() => setDraft(null)}
              onSave={() => submit.submit(draft)}
              pending={submit.pending}
            />
          )
        }
      >
        {draft && (
          <div className="space-y-5">
            <EditorError error={submit.error} />

            <Field label="Name" required hint="Shown on the receipt." error={submit.fieldErrors.name}>
              <Input
                value={draft.name}
                placeholder="State sales tax"
                invalid={Boolean(submit.fieldErrors.name)}
                onChange={(event) => update({ name: event.target.value })}
              />
            </Field>

            <Field label="Rate" required error={submit.fieldErrors.rateBps}>
              <PercentInput
                valueBps={draft.rateBps}
                invalid={Boolean(submit.fieldErrors.rateBps)}
                onChange={(rateBps) => update({ rateBps })}
              />
            </Field>

            <Field label="Applies to" required error={submit.fieldErrors.appliesTo}>
              <MultiSelect
                options={[
                  { value: 'base', label: 'Ticket price' },
                  { value: 'addons', label: 'Add-ons' },
                  { value: 'fees', label: 'Fees' },
                  { value: 'deposits', label: 'Security deposits' },
                ]}
                selected={draft.appliesTo}
                onChange={(appliesTo) => update({ appliesTo: appliesTo as TaxDraft['appliesTo'] })}
              />
            </Field>

            <Field
              label="Locations"
              hint="None selected means every location."
            >
              <MultiSelect
                options={locations}
                selected={draft.locationIds}
                emptyMeansAll
                onChange={(locationIds) => update({ locationIds })}
              />
            </Field>

            <Switch
              checked={draft.inclusive}
              onChange={(inclusive) => update({ inclusive })}
              label="Tax is included in displayed prices"
              description="Standard in the EU and Australia. In the US it is normally added at checkout."
            />

            <Switch
              checked={draft.active}
              onChange={(active) => update({ active })}
              label="Charging this tax"
            />

            {worked && (
              <Alert tone="info" title="On a sample booking">
                {money(SAMPLE_BASE)} ticket + {money(SAMPLE_ADDONS)} add-ons →{' '}
                {money(worked.taxable)} taxable, {money(worked.tax)} tax,{' '}
                <strong>{money(worked.guestPays)}</strong> charged.
                {draft.inclusive && ' The tax comes out of the displayed price, not on top of it.'}
              </Alert>
            )}
          </div>
        )}
      </Drawer>
    </>
  );
}

/* ------------------------------------------------------------------ *
 * Fee
 * ------------------------------------------------------------------ */

type FeeDraft = {
  id?: string;
  name: string;
  description?: string;
  kind: Fee['kind'];
  calculation: Fee['calculation'];
  value: number;
  payer: Fee['payer'];
  taxable: boolean;
  productIds: string[];
  optional: boolean;
  active: boolean;
};

const CALCULATION_LABELS: Record<Fee['calculation'], string> = {
  flat: 'Flat amount per booking',
  percent: 'Percentage of the subtotal',
  per_participant: 'Flat amount per person',
  per_unit_per_day: 'Flat amount per unit, per day',
};

export function FeeEditorButton({
  existing,
  products,
}: {
  existing?: Fee;
  products: { value: string; label: string }[];
}) {
  const [draft, setDraft] = React.useState<FeeDraft | null>(null);

  const submit = useEditorSubmit((payload: FeeDraft) => saveFeeAction(payload), {
    successMessage: 'Fee saved',
    onSuccess: () => setDraft(null),
  });

  const update = (patch: Partial<FeeDraft>) =>
    setDraft((current) => (current ? { ...current, ...patch } : current));

  // Worked on a party of 3, over 2 days — enough to separate the four bases.
  const worked = React.useMemo(() => {
    if (!draft) return null;
    switch (draft.calculation) {
      case 'flat':
        return { amount: draft.value, basis: 'once per booking' };
      case 'percent':
        return {
          amount: Math.round((SAMPLE_BASE * draft.value) / 10_000),
          basis: `of the ${money(SAMPLE_BASE)} subtotal`,
        };
      case 'per_participant':
        return { amount: draft.value * 3, basis: 'for a party of 3' };
      case 'per_unit_per_day':
        return { amount: draft.value * 2 * 2, basis: 'for 2 units over 2 days' };
    }
  }, [draft]);

  return (
    <>
      <Button
        variant={existing ? 'ghost' : 'secondary'}
        size="sm"
        onClick={() =>
          setDraft(
            existing
              ? {
                  id: existing.id,
                  name: existing.name,
                  description: existing.description,
                  kind: existing.kind,
                  calculation: existing.calculation,
                  value: existing.value,
                  payer: existing.payer,
                  taxable: existing.taxable,
                  productIds: [...existing.productIds],
                  optional: existing.optional,
                  active: existing.active,
                }
              : {
                  name: '',
                  kind: 'service',
                  calculation: 'flat',
                  value: 500,
                  payer: 'guest',
                  taxable: true,
                  productIds: [],
                  optional: false,
                  active: true,
                },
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
            New fee
          </>
        )}
      </Button>

      <Drawer
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={draft?.id ? `Edit ${draft.name}` : 'New fee'}
        width="lg"
        footer={
          draft && (
            <EditorFooter
              onCancel={() => setDraft(null)}
              onSave={() => submit.submit(draft)}
              pending={submit.pending}
            />
          )
        }
      >
        {draft && (
          <div className="space-y-5">
            <EditorError error={submit.error} />

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name" required hint="Guests see this." error={submit.fieldErrors.name}>
                <Input
                  value={draft.name}
                  placeholder="Equipment damage waiver"
                  invalid={Boolean(submit.fieldErrors.name)}
                  onChange={(event) => update({ name: event.target.value })}
                />
              </Field>

              <Field label="Kind" hint="Groups the fee in reports.">
                <Select
                  value={draft.kind}
                  options={[
                    'service',
                    'damage_waiver',
                    'cleaning',
                    'delivery',
                    'late_return',
                    'fuel',
                    'processing',
                    'custom',
                  ].map((value) => ({
                    value,
                    label: value.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()),
                  }))}
                  onChange={(event) => update({ kind: event.target.value as Fee['kind'] })}
                />
              </Field>

              <Field label="Charged as">
                <Select
                  value={draft.calculation}
                  options={(Object.keys(CALCULATION_LABELS) as Fee['calculation'][]).map((value) => ({
                    value,
                    label: CALCULATION_LABELS[value],
                  }))}
                  onChange={(event) =>
                    update({ calculation: event.target.value as Fee['calculation'] })
                  }
                />
              </Field>

              <Field label="Amount" required error={submit.fieldErrors.value}>
                {draft.calculation === 'percent' ? (
                  <PercentInput
                    valueBps={draft.value}
                    invalid={Boolean(submit.fieldErrors.value)}
                    onChange={(value) => update({ value })}
                  />
                ) : (
                  <MoneyInput
                    value={draft.value}
                    invalid={Boolean(submit.fieldErrors.value)}
                    onChange={(value) => update({ value })}
                  />
                )}
              </Field>
            </div>

            <Field label="Description" hint="Optional. Shown under the fee at checkout.">
              <Textarea
                rows={2}
                value={draft.description ?? ''}
                onChange={(event) => update({ description: event.target.value || undefined })}
              />
            </Field>

            <Field label="Products" hint="None selected means every product.">
              <MultiSelect
                options={products}
                selected={draft.productIds}
                emptyMeansAll
                onChange={(productIds) => update({ productIds })}
              />
            </Field>

            <div className="space-y-3 rounded-lg border border-line p-3">
              <Field label="Who pays">
                <Select
                  value={draft.payer}
                  options={[
                    { value: 'guest', label: 'Guest — added to the total' },
                    { value: 'operator', label: 'Operator — absorbed, tracked as a cost' },
                  ]}
                  onChange={(event) => update({ payer: event.target.value as Fee['payer'] })}
                />
              </Field>
              <Switch
                checked={draft.taxable}
                onChange={(taxable) => update({ taxable })}
                label="Taxable"
                description="Only applies where a tax rate includes fees in its base."
              />
              <Switch
                checked={draft.optional}
                onChange={(optional) => update({ optional })}
                label="Guest can decline it"
                description="Shown as an opt-out at checkout rather than a mandatory line."
              />
              <Switch
                checked={draft.active}
                onChange={(active) => update({ active })}
                label="Charging this fee"
                description="Turning it off removes it from every product it is attached to."
              />
            </div>

            {worked && draft.payer === 'guest' && (
              <Alert tone="info" title="On a sample booking">
                Adds <strong>{money(worked.amount)}</strong> {worked.basis}.
              </Alert>
            )}
          </div>
        )}
      </Drawer>
    </>
  );
}
