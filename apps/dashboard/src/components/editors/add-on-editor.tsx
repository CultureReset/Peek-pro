'use client';

import * as React from 'react';
import { Pencil, Plus } from 'lucide-react';
import type { AddOn } from '@peek/core';
import { Alert, Button, Drawer, Field, Input, Select, Switch, Textarea } from '@peek/ui';
import { saveAddOnAction } from '@/lib/actions';
import { money } from '@/lib/format';
import {
  EditorError,
  EditorFooter,
  MoneyInput,
  MultiSelect,
  NumberField,
  useEditorSubmit,
} from './editor-kit';

/**
 * Add-on editor.
 *
 * The field that matters most is `pricingBasis`, because it silently multiplies:
 * a $12 add-on priced per participant on a family of five is $60, and the
 * operator who typed "12" was often thinking "per booking". So the drawer
 * states the multiplied figure rather than only the unit price.
 *
 * `upsellAfterBooking` is the other one worth understanding — it is what makes
 * the add-on appear in the customer portal after checkout, which is where a
 * meaningful share of add-on revenue actually comes from.
 */

type Draft = {
  id?: string;
  name: string;
  description: string;
  price: number;
  pricingBasis: AddOn['pricingBasis'];
  inventoryPerSession?: number;
  resourceTypeId?: string;
  taxable: boolean;
  upsellAfterBooking: boolean;
  required: boolean;
  maxQuantity: number;
  active: boolean;
  productIds: string[];
};

const BASIS_LABELS: Record<AddOn['pricingBasis'], string> = {
  per_booking: 'Once per booking',
  per_participant: 'Per person',
  per_unit: 'Per unit rented',
  per_day: 'Per day',
};

export function AddOnEditorButton({
  existing,
  products,
  resourceTypes,
  attachedProductIds,
}: {
  existing?: AddOn;
  products: { value: string; label: string }[];
  resourceTypes: { value: string; label: string }[];
  /** Which products currently offer this add-on — the reverse of `product.addOnIds`. */
  attachedProductIds?: string[];
}) {
  const [draft, setDraft] = React.useState<Draft | null>(null);

  const submit = useEditorSubmit((payload: Draft) => saveAddOnAction(payload as never), {
    successMessage: 'Add-on saved',
    onSuccess: () => setDraft(null),
  });

  const update = (patch: Partial<Draft>) =>
    setDraft((current) => (current ? { ...current, ...patch } : current));

  // The multiplication an operator does not do in their head.
  const worked = React.useMemo(() => {
    if (!draft) return null;
    switch (draft.pricingBasis) {
      case 'per_booking':
        return null;
      case 'per_participant':
        return { total: draft.price * 4, blurb: 'a party of 4' };
      case 'per_unit':
        return { total: draft.price * 2, blurb: '2 units' };
      case 'per_day':
        return { total: draft.price * 3, blurb: 'a 3-day rental' };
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
                  price: existing.price,
                  pricingBasis: existing.pricingBasis,
                  inventoryPerSession: existing.inventoryPerSession,
                  resourceTypeId: existing.resourceTypeId,
                  taxable: existing.taxable,
                  upsellAfterBooking: existing.upsellAfterBooking,
                  required: existing.required,
                  maxQuantity: existing.maxQuantity,
                  active: existing.active,
                  productIds: attachedProductIds ?? [],
                }
              : {
                  name: '',
                  description: '',
                  price: 1500,
                  pricingBasis: 'per_participant',
                  taxable: true,
                  upsellAfterBooking: true,
                  required: false,
                  maxQuantity: 10,
                  active: true,
                  productIds: [],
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
            New add-on
          </>
        )}
      </Button>

      <Drawer
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={draft?.id ? `Edit ${draft.name}` : 'New add-on'}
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
              <Field label="Name" required error={submit.fieldErrors.name}>
                <Input
                  value={draft.name}
                  placeholder="Wetsuit hire"
                  invalid={Boolean(submit.fieldErrors.name)}
                  onChange={(event) => update({ name: event.target.value })}
                />
              </Field>

              <Field label="Price" required error={submit.fieldErrors.price}>
                <MoneyInput
                  value={draft.price}
                  invalid={Boolean(submit.fieldErrors.price)}
                  onChange={(price) => update({ price })}
                />
              </Field>

              <Field label="Charged" hint="Decides how the quantity is derived at checkout.">
                <Select
                  value={draft.pricingBasis}
                  options={(Object.keys(BASIS_LABELS) as AddOn['pricingBasis'][]).map((value) => ({
                    value,
                    label: BASIS_LABELS[value],
                  }))}
                  onChange={(event) =>
                    update({ pricingBasis: event.target.value as AddOn['pricingBasis'] })
                  }
                />
              </Field>

              <NumberField
                label="Maximum per booking"
                value={draft.maxQuantity}
                min={1}
                error={submit.fieldErrors.maxQuantity}
                onChange={(maxQuantity) => update({ maxQuantity })}
              />
            </div>

            {worked && (
              <Alert tone="info" title="What a guest is charged">
                {money(draft.price)} {BASIS_LABELS[draft.pricingBasis].toLowerCase()} comes to{' '}
                <strong>{money(worked.total)}</strong> on {worked.blurb}.
              </Alert>
            )}

            <Field label="Description">
              <Textarea
                rows={2}
                value={draft.description}
                onChange={(event) => update({ description: event.target.value })}
              />
            </Field>

            <Field label="Offered on" hint="Which products show this at checkout.">
              <MultiSelect
                options={products}
                selected={draft.productIds}
                onChange={(productIds) => update({ productIds })}
              />
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Draws from a resource pool"
                hint="Lets the add-on sell out when the gear runs out."
                error={submit.fieldErrors.resourceTypeId}
              >
                <Select
                  value={draft.resourceTypeId ?? ''}
                  placeholder="Unlimited — no physical stock"
                  options={resourceTypes}
                  onChange={(event) => update({ resourceTypeId: event.target.value || undefined })}
                />
              </Field>

              <NumberField
                label="Inventory per departure"
                hint="0 for no cap."
                value={draft.inventoryPerSession ?? 0}
                min={0}
                onChange={(inventoryPerSession) =>
                  update({ inventoryPerSession: inventoryPerSession || undefined })
                }
              />
            </div>

            <div className="space-y-3 rounded-lg border border-line p-3">
              <Switch
                checked={draft.upsellAfterBooking}
                onChange={(upsellAfterBooking) => update({ upsellAfterBooking })}
                label="Offer again after booking"
                description="Appears in the confirmation email and the customer portal. This is where much of the add-on revenue lands."
              />
              <Switch
                checked={draft.required}
                onChange={(required) => update({ required })}
                label="Required"
                description="Added to every booking automatically and cannot be removed."
              />
              <Switch
                checked={draft.taxable}
                onChange={(taxable) => update({ taxable })}
                label="Taxable"
              />
              <Switch
                checked={draft.active}
                onChange={(active) => update({ active })}
                label="Available for sale"
              />
            </div>
          </div>
        )}
      </Drawer>
    </>
  );
}
