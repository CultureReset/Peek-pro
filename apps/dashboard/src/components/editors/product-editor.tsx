'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Archive } from 'lucide-react';
import type { Product } from '@peek/core';
import { Alert, Button, Card, CardBody, Drawer, Field, Input, Select, Switch, Textarea } from '@peek/ui';
import { archiveProductAction, saveProductAction } from '@/lib/actions';
import {
  EditorError,
  EditorFooter,
  MoneyInput,
  MultiSelect,
  NumberField,
  useEditorSubmit,
} from './editor-kit';

/**
 * Product editor.
 *
 * Organised by the question each group answers rather than by which table the
 * column lives in — an operator setting up a kayak rental is thinking "how long
 * can they have it?", not "which fields belong to the products row".
 *
 * The booking model sits at the top and visibly changes the form, because it is
 * the field that changes every downstream behaviour: whether departures have
 * fixed times, whether pricing runs on a ladder, whether capacity counts heads
 * or hulls.
 */

type Draft = {
  name: string;
  headline: string;
  description: string;
  status: Product['status'];
  bookingModel: Product['bookingModel'];
  capacityModel: Product['capacityModel'];
  categoryId?: string;
  locationIds: string[];
  defaultCapacity: number;
  minParticipants: number;
  maxParticipants: number;
  minUnits: number;
  maxUnits: number;
  durationMinutes: number;
  turnaroundMinutes: number;
  cutoffMinutes: number;
  bookingWindowDays: number;
  policyId: string;
  waiverTemplateId?: string;
  feeIds: string[];
  meetingPoint?: string;
  whatsIncluded: string[];
  whatToBring: string[];
  requirements: string[];
  securityDeposit?: NonNullable<Product['securityDeposit']>;
  channelsEnabled: boolean;
  dynamicPricingEnabled: boolean;
  waitlistEnabled: boolean;
  tippingEnabled: boolean;
  tags: string[];
};

export interface ProductEditorProps {
  product?: Product;
  open: boolean;
  onClose: () => void;
  options: {
    categories: { value: string; label: string }[];
    locations: { value: string; label: string }[];
    policies: { value: string; label: string }[];
    waivers: { value: string; label: string }[];
    fees: { value: string; label: string }[];
  };
}

const BOOKING_MODELS: { value: Product['bookingModel']; label: string; blurb: string }[] = [
  {
    value: 'timeslot',
    label: 'Fixed departures',
    blurb: 'Guests pick from set times. Everyone on a departure shares its capacity.',
  },
  {
    value: 'duration',
    label: 'Pick a start and a length',
    blurb: 'Priced on a duration ladder with a daily cap. How most rentals work.',
  },
  {
    value: 'open_checkin',
    label: 'Valid any time today',
    blurb: 'No slot at all — a day pass. Capacity is counted per day.',
  },
  {
    value: 'multi_day',
    label: 'Out overnight',
    blurb: 'Collected one day, returned another. Priced per day with a multi-day discount.',
  },
];

function emptyDraft(options: ProductEditorProps['options']): Draft {
  return {
    name: '',
    headline: '',
    description: '',
    status: 'draft',
    bookingModel: 'timeslot',
    capacityModel: 'per_participant',
    locationIds: options.locations[0] ? [options.locations[0].value] : [],
    defaultCapacity: 12,
    minParticipants: 1,
    maxParticipants: 12,
    minUnits: 1,
    maxUnits: 4,
    durationMinutes: 120,
    turnaroundMinutes: 15,
    cutoffMinutes: 120,
    bookingWindowDays: 180,
    policyId: options.policies[0]?.value ?? '',
    feeIds: [],
    whatsIncluded: [],
    whatToBring: [],
    requirements: [],
    channelsEnabled: true,
    dynamicPricingEnabled: false,
    waitlistEnabled: true,
    tippingEnabled: true,
    tags: [],
  };
}

function toDraft(product: Product): Draft {
  return {
    name: product.name,
    headline: product.headline,
    description: product.description,
    status: product.status,
    bookingModel: product.bookingModel,
    capacityModel: product.capacityModel,
    categoryId: product.categoryId,
    locationIds: [...product.locationIds],
    defaultCapacity: product.defaultCapacity,
    minParticipants: product.minParticipants,
    maxParticipants: product.maxParticipants,
    minUnits: product.minUnits,
    maxUnits: product.maxUnits,
    durationMinutes: product.durationMinutes,
    turnaroundMinutes: product.turnaroundMinutes,
    cutoffMinutes: product.cutoffMinutes,
    bookingWindowDays: product.bookingWindowDays,
    policyId: product.policyId,
    waiverTemplateId: product.waiverTemplateId,
    feeIds: [...product.feeIds],
    meetingPoint: product.meetingPoint,
    whatsIncluded: [...product.whatsIncluded],
    whatToBring: [...product.whatToBring],
    requirements: [...product.requirements],
    securityDeposit: product.securityDeposit ? { ...product.securityDeposit } : undefined,
    channelsEnabled: product.channelsEnabled,
    dynamicPricingEnabled: product.dynamicPricingEnabled,
    waitlistEnabled: product.waitlistEnabled,
    tippingEnabled: product.tippingEnabled,
    tags: [...product.tags],
  };
}

/** One-per-line editing beats a chip input for prose the guest reads verbatim. */
function LineList({
  label,
  hint,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  hint?: string;
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <Textarea
        rows={3}
        placeholder={placeholder}
        value={value.join('\n')}
        onChange={(event) =>
          onChange(event.target.value.split('\n').map((line) => line.trimStart()).filter((line, index, all) =>
            // Keep interior blanks out but let the operator type a trailing newline.
            line.length > 0 || index === all.length - 1,
          ))
        }
      />
    </Field>
  );
}

/**
 * Server pages cannot hold open/closed state, so the trigger and the drawer
 * ship together as one client island the page can drop in.
 */
export function ProductEditorButton({
  product,
  options,
  label,
  variant = 'secondary',
  children,
}: {
  product?: Product;
  options: ProductEditorProps['options'];
  label?: string;
  variant?: 'primary' | 'secondary';
  children?: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button variant={variant} size="sm" onClick={() => setOpen(true)}>
        {children ?? label ?? (product ? 'Edit' : 'New product')}
      </Button>
      <ProductEditor product={product} open={open} onClose={() => setOpen(false)} options={options} />
    </>
  );
}

export function ProductEditor({ product, open, onClose, options }: ProductEditorProps) {
  const router = useRouter();
  const [draft, setDraft] = React.useState<Draft>(() =>
    product ? toDraft(product) : emptyDraft(options),
  );

  // Reset when the drawer opens onto a different record.
  React.useEffect(() => {
    if (open) setDraft(product ? toDraft(product) : emptyDraft(options));
  }, [open, product, options]);

  const submit = useEditorSubmit(
    (payload: Draft) => saveProductAction(product?.id ?? null, payload as never),
    {
      successMessage: product ? 'Product saved' : 'Product created',
      onSuccess: (data: { id: string; slug: string }) => {
        onClose();
        if (!product) router.push(`/catalog/${data.id}`);
      },
    },
  );

  const archive = useEditorSubmit((id: string) => archiveProductAction(id), {
    successMessage: 'Product archived',
    onSuccess: () => {
      onClose();
      router.push('/catalog');
    },
  });

  const update = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));
  const usesDuration = draft.bookingModel === 'duration' || draft.bookingModel === 'multi_day';
  const errors = submit.fieldErrors;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={product ? `Edit ${product.name}` : 'New product'}
      description={product ? product.slug : 'Draft first, publish when it is priced and scheduled'}
      width="xl"
      footer={
        <EditorFooter
          onCancel={onClose}
          onSave={() => submit.submit(draft)}
          pending={submit.pending}
          saveLabel={product ? 'Save changes' : 'Create product'}
          destructive={
            product && product.status !== 'archived' ? (
              <Button
                variant="danger"
                size="sm"
                disabled={archive.pending}
                onClick={() => archive.submit(product.id)}
              >
                <Archive className="h-3.5 w-3.5" />
                Archive
              </Button>
            ) : undefined
          }
        />
      }
    >
      <div className="space-y-6">
        <EditorError error={submit.error ?? archive.error} />

        {/* ---------------- Identity ---------------- */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-ink">What is it</h3>

          <Field label="Name" required error={errors.name}>
            <Input
              value={draft.name}
              placeholder="Sunset Kayak Tour"
              invalid={Boolean(errors.name)}
              onChange={(event) => update({ name: event.target.value })}
            />
          </Field>

          <Field label="Headline" hint="One line, shown on the storefront card.">
            <Input
              value={draft.headline}
              placeholder="Paddle the bay as the sun goes down"
              onChange={(event) => update({ headline: event.target.value })}
            />
          </Field>

          <Field label="Description">
            <Textarea
              rows={4}
              value={draft.description}
              onChange={(event) => update({ description: event.target.value })}
            />
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Category">
              <Select
                value={draft.categoryId ?? ''}
                placeholder="Uncategorised"
                options={options.categories}
                onChange={(event) => update({ categoryId: event.target.value || undefined })}
              />
            </Field>

            <Field label="Status" error={errors.status}>
              <Select
                value={draft.status}
                options={[
                  { value: 'draft', label: 'Draft — not sellable' },
                  { value: 'active', label: 'Active — on sale' },
                  { value: 'paused', label: 'Paused — hidden, bookings kept' },
                ]}
                onChange={(event) => update({ status: event.target.value as Draft['status'] })}
              />
            </Field>
          </div>

          <Field label="Locations" required error={errors.locationIds}>
            <MultiSelect
              options={options.locations}
              selected={draft.locationIds}
              onChange={(locationIds) => update({ locationIds })}
            />
          </Field>
        </section>

        {/* ---------------- Booking model ---------------- */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-ink">How it is sold</h3>

          <div className="grid gap-2 sm:grid-cols-2">
            {BOOKING_MODELS.map((model) => {
              const active = draft.bookingModel === model.value;
              return (
                <button
                  key={model.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    update({
                      bookingModel: model.value,
                      // Rentals count hulls; tours count heads. Follow the model
                      // rather than leaving a contradictory pair behind.
                      capacityModel:
                        model.value === 'duration' || model.value === 'multi_day'
                          ? 'per_unit'
                          : 'per_participant',
                    })
                  }
                  className={
                    active
                      ? 'rounded-lg border-2 border-brand-500 bg-brand-50 p-3 text-left dark:bg-brand-500/10'
                      : 'rounded-lg border border-line p-3 text-left transition-colors hover:border-line-strong'
                  }
                >
                  <span className="block text-sm font-medium text-ink">{model.label}</span>
                  <span className="mt-0.5 block text-xs text-ink-muted">{model.blurb}</span>
                </button>
              );
            })}
          </div>

          {product && product.bookingModel !== draft.bookingModel && (
            <Alert tone="caution" title="This changes how existing rates are priced">
              Bookings already taken keep the prices they were sold at, but every rate plan on this
              product will be interpreted the new way from now on. Check the ladder afterwards.
            </Alert>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <NumberField
              label={draft.capacityModel === 'per_unit' ? 'Units available' : 'Seats per departure'}
              value={draft.defaultCapacity}
              min={1}
              error={errors.defaultCapacity}
              onChange={(defaultCapacity) => update({ defaultCapacity })}
            />
            <NumberField
              label={usesDuration ? 'Shortest bookable block' : 'Duration'}
              suffix="min"
              value={draft.durationMinutes}
              min={5}
              error={errors.durationMinutes}
              onChange={(durationMinutes) => update({ durationMinutes })}
            />
            <NumberField
              label="Turnaround"
              suffix="min"
              hint="Cleaning and returns time blocked after each booking."
              value={draft.turnaroundMinutes}
              min={0}
              onChange={(turnaroundMinutes) => update({ turnaroundMinutes })}
            />
            <NumberField
              label="Online booking closes"
              suffix="min before"
              value={draft.cutoffMinutes}
              min={0}
              error={errors.cutoffMinutes}
              onChange={(cutoffMinutes) => update({ cutoffMinutes })}
            />
            <NumberField
              label="Booking window"
              suffix="days ahead"
              value={draft.bookingWindowDays}
              min={1}
              error={errors.bookingWindowDays}
              onChange={(bookingWindowDays) => update({ bookingWindowDays })}
            />
            <NumberField
              label="Minimum party"
              value={draft.minParticipants}
              min={1}
              error={errors.minParticipants}
              onChange={(minParticipants) => update({ minParticipants })}
            />
            <NumberField
              label="Maximum party"
              value={draft.maxParticipants}
              min={1}
              onChange={(maxParticipants) => update({ maxParticipants })}
            />
          </div>
        </section>

        {/* ---------------- Money and risk ---------------- */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-ink">Money and risk</h3>

          <Field label="Cancellation policy" required error={errors.policyId}>
            <Select
              value={draft.policyId}
              options={options.policies}
              onChange={(event) => update({ policyId: event.target.value })}
            />
          </Field>

          <Field label="Waiver" hint="Guests are asked to sign before the activity.">
            <Select
              value={draft.waiverTemplateId ?? ''}
              placeholder="No waiver required"
              options={options.waivers}
              onChange={(event) => update({ waiverTemplateId: event.target.value || undefined })}
            />
          </Field>

          <Field label="Fees charged at checkout" hint="Attached automatically to every booking.">
            <MultiSelect
              options={options.fees}
              selected={draft.feeIds}
              onChange={(feeIds) => update({ feeIds })}
            />
          </Field>

          <Card>
            <CardBody className="space-y-3">
              <Switch
                checked={Boolean(draft.securityDeposit)}
                onChange={(on) =>
                  update({
                    securityDeposit: on
                      ? {
                          amount: 15000,
                          method: 'hold',
                          autoReleaseHours: 24,
                          description: 'Refundable damage hold, released on safe return.',
                        }
                      : undefined,
                  })
                }
                label="Take a security deposit"
                description="Standard on anything that leaves the shop."
              />

              {draft.securityDeposit && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Amount" error={errors.securityDeposit}>
                    <MoneyInput
                      value={draft.securityDeposit.amount}
                      invalid={Boolean(errors.securityDeposit)}
                      onChange={(amount) =>
                        update({ securityDeposit: { ...draft.securityDeposit!, amount } })
                      }
                    />
                  </Field>
                  <Field
                    label="Method"
                    hint="A hold never moves money; a charge does and has to be refunded."
                  >
                    <Select
                      value={draft.securityDeposit.method}
                      options={[
                        { value: 'hold', label: 'Authorize only (recommended)' },
                        { value: 'charge', label: 'Charge and refund on return' },
                      ]}
                      onChange={(event) =>
                        update({
                          securityDeposit: {
                            ...draft.securityDeposit!,
                            method: event.target.value as 'hold' | 'charge',
                          },
                        })
                      }
                    />
                  </Field>
                  <NumberField
                    label="Auto-release"
                    suffix="hours after return"
                    value={draft.securityDeposit.autoReleaseHours}
                    min={1}
                    onChange={(autoReleaseHours) =>
                      update({ securityDeposit: { ...draft.securityDeposit!, autoReleaseHours } })
                    }
                  />
                  <Field label="Shown to the guest as">
                    <Input
                      value={draft.securityDeposit.description}
                      onChange={(event) =>
                        update({
                          securityDeposit: { ...draft.securityDeposit!, description: event.target.value },
                        })
                      }
                    />
                  </Field>
                </div>
              )}
            </CardBody>
          </Card>
        </section>

        {/* ---------------- Guest-facing detail ---------------- */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-ink">What the guest is told</h3>

          <Field label="Meeting point">
            <Input
              value={draft.meetingPoint ?? ''}
              placeholder="North dock, beside the boathouse"
              onChange={(event) => update({ meetingPoint: event.target.value || undefined })}
            />
          </Field>

          <LineList
            label="What's included"
            hint="One per line."
            value={draft.whatsIncluded}
            onChange={(whatsIncluded) => update({ whatsIncluded })}
            placeholder={'Kayak and paddle\nBuoyancy aid\nDry bag'}
          />
          <LineList
            label="What to bring"
            value={draft.whatToBring}
            onChange={(whatToBring) => update({ whatToBring })}
            placeholder={'Sunscreen\nWater bottle'}
          />
          <LineList
            label="Requirements"
            hint="Shown before checkout, so nobody books something they cannot do."
            value={draft.requirements}
            onChange={(requirements) => update({ requirements })}
            placeholder={'Must be able to swim\nMinimum age 8'}
          />
        </section>

        {/* ---------------- Distribution ---------------- */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-ink">Distribution and growth</h3>
          <Card>
            <CardBody className="space-y-3">
              <Switch
                checked={draft.channelsEnabled}
                onChange={(channelsEnabled) => update({ channelsEnabled })}
                label="Sell through connected channels"
                description="Pushes availability to every OTA this product is listed on."
              />
              <Switch
                checked={draft.dynamicPricingEnabled}
                onChange={(dynamicPricingEnabled) => update({ dynamicPricingEnabled })}
                label="Dynamic pricing"
                description="Prices move inside the guard rails set in Pricing → Dynamic."
              />
              <Switch
                checked={draft.waitlistEnabled}
                onChange={(waitlistEnabled) => update({ waitlistEnabled })}
                label="Waitlist when sold out"
                description="Turns a cancellation into resold revenue instead of an empty seat."
              />
              <Switch
                checked={draft.tippingEnabled}
                onChange={(tippingEnabled) => update({ tippingEnabled })}
                label="Allow tipping"
                description="Offered in the portal after the activity."
              />
            </CardBody>
          </Card>
        </section>
      </div>
    </Drawer>
  );
}
