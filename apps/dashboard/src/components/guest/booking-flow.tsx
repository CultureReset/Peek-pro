'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Lock,
  Minus,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import type {
  AddOn,
  BookingItem,
  Fee,
  PricingSchedule,
  Product,
  RatePlan,
  TaxRate,
} from '@peek/core';
import {
  addMinutes,
  computeTotals,
  formatDate,
  formatDateShort,
  formatDuration,
  formatTime,
  resolvePrice,
} from '@peek/core';
import { Alert, Badge, Button, Checkbox, Input, cn } from '@peek/ui';
import { money, count } from '@/lib/format';

export interface GuestSlot {
  id: string;
  startAt: string;
  endAt: string;
  remaining: number;
  capacity: number;
}

export interface BookingFlowData {
  product: Product;
  ratePlans: RatePlan[];
  addOns: AddOn[];
  fees: Fee[];
  taxRates: TaxRate[];
  pricingSchedules: PricingSchedule[];
  slots: GuestSlot[];
  policy: {
    name: string;
    windows: { label: string; refundPercent: number }[];
    allowSelfReschedule: boolean;
  } | null;
  locationName: string;
  waitlistEnabled: boolean;
}

type Step = 'when' | 'who' | 'extras' | 'details' | 'pay';

const STEPS: { key: Step; label: string }[] = [
  { key: 'when', label: 'When' },
  { key: 'who', label: 'Guests' },
  { key: 'extras', label: 'Extras' },
  { key: 'details', label: 'Details' },
  { key: 'pay', label: 'Pay' },
];

const DURATION_CHOICES = [
  { minutes: 60, label: '1 hour' },
  { minutes: 120, label: '2 hours' },
  { minutes: 240, label: '4 hours' },
  { minutes: 480, label: 'Full day' },
  { minutes: 1440, label: '24 hours' },
  { minutes: 4320, label: '3 days' },
  { minutes: 10_080, label: '1 week' },
];

/**
 * The guest booking flow.
 *
 * Prices are resolved **in the browser** by the same engine the operator's POS
 * and the server-side quote endpoint use, so the running total updates on every
 * tap with no round trip and cannot disagree with what the server will charge.
 *
 * The only server call before checkout is the final create, which re-prices
 * and re-checks capacity authoritatively — the client is fast, not trusted.
 */
export function BookingFlow({ data }: { data: BookingFlowData }) {
  const router = useRouter();
  const { product } = data;

  const isDurationPriced = product.bookingModel === 'duration' || product.bookingModel === 'multi_day';

  const [step, setStep] = React.useState<Step>('when');
  const [date, setDate] = React.useState<string | null>(null);
  const [slotId, setSlotId] = React.useState<string | null>(null);
  const [durationMinutes, setDurationMinutes] = React.useState(
    isDurationPriced ? 120 : product.durationMinutes,
  );
  const [quantities, setQuantities] = React.useState<Record<string, number>>({});
  const [addOnQuantities, setAddOnQuantities] = React.useState<Record<string, number>>({});
  const [protection, setProtection] = React.useState(false);
  const [promoInput, setPromoInput] = React.useState('');
  const [promoApplied, setPromoApplied] = React.useState<string | null>(null);
  const [promoError, setPromoError] = React.useState<string | null>(null);
  const [giftInput, setGiftInput] = React.useState('');
  const [giftApplied, setGiftApplied] = React.useState<{ code: string; applicable: number } | null>(
    null,
  );
  const [giftError, setGiftError] = React.useState<string | null>(null);

  const [firstName, setFirstName] = React.useState('');
  const [lastName, setLastName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [marketingOptIn, setMarketingOptIn] = React.useState(true);

  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  /* ------------------------- derived state ------------------------ */

  const dates = React.useMemo(() => {
    const unique = new Map<string, number>();
    for (const slot of data.slots) {
      const day = slot.startAt.slice(0, 10);
      unique.set(day, (unique.get(day) ?? 0) + slot.remaining);
    }
    return [...unique.entries()].map(([day, remaining]) => ({ day, remaining }));
  }, [data.slots]);

  const slotsForDate = React.useMemo(
    () => (date ? data.slots.filter((slot) => slot.startAt.slice(0, 10) === date) : []),
    [data.slots, date],
  );

  const slot = data.slots.find((s) => s.id === slotId) ?? null;
  const partySize = Object.values(quantities).reduce((sum, n) => sum + n, 0);

  const startAt = slot?.startAt ?? null;
  const endAt = startAt ? addMinutes(startAt, durationMinutes) : null;

  /** The live price, recomputed on every change. */
  const priced = React.useMemo(() => {
    if (!startAt || !endAt || partySize === 0) return null;
    const now = new Date().toISOString();

    const lines = Object.entries(quantities)
      .filter(([, quantity]) => quantity > 0)
      .map(([ratePlanId, quantity], index) => {
        const plan = data.ratePlans.find((p) => p.id === ratePlanId)!;
        const resolved = resolvePrice(plan, product, data.pricingSchedules, {
          now,
          startAt,
          endAt,
          partySize,
          remainingCapacityRatio: slot && slot.capacity > 0 ? slot.remaining / slot.capacity : undefined,
        });
        return {
          id: `line_${index}`,
          ratePlanId: plan.id,
          ratePlanName: plan.name,
          unitType: plan.unitType,
          participantType: plan.participantType,
          quantity,
          listUnitPrice: resolved.listUnitPrice,
          unitPrice: resolved.unitPrice,
          priceAdjustments: resolved.adjustments,
          total: resolved.unitPrice * quantity,
        };
      });

    const addOns = Object.entries(addOnQuantities)
      .filter(([, quantity]) => quantity > 0)
      .map(([addOnId, quantity]) => {
        const addOn = data.addOns.find((a) => a.id === addOnId)!;
        return {
          id: `addon_${addOnId}`,
          addOnId,
          name: addOn.name,
          quantity,
          unitPrice: addOn.price,
          total: addOn.price * quantity,
          addedAfterBooking: false,
        };
      });

    const item: BookingItem = {
      id: 'flow_item',
      productId: product.id,
      productName: product.name,
      startAt,
      endAt,
      durationMinutes,
      lines,
      addOns,
      assignedResourceIds: [],
      assignedStaffIds: [],
      subtotal: lines.reduce((sum, line) => sum + line.total, 0),
      status: 'active',
    };

    const totals = computeTotals({
      items: [item],
      products: new Map([[product.id, product]]),
      fees: data.fees,
      taxRates: data.taxRates,
      protectionPurchased: protection,
      protectionRateBps: 800,
    });

    return { item, totals };
  }, [
    startAt,
    endAt,
    partySize,
    quantities,
    addOnQuantities,
    durationMinutes,
    protection,
    data,
    product,
    slot,
  ]);

  const overCapacity = slot != null && partySize > slot.remaining;
  const belowMinimum = partySize > 0 && partySize < product.minParticipants;

  const canAdvance: Record<Step, boolean> = {
    when: Boolean(slot),
    who: partySize > 0 && !overCapacity && !belowMinimum,
    extras: true,
    details: Boolean(firstName.trim() && lastName.trim() && /^\S+@\S+\.\S+$/.test(email)),
    pay: true,
  };

  const stepIndex = STEPS.findIndex((s) => s.key === step);

  const goNext = () => {
    const next = STEPS[stepIndex + 1];
    if (next) setStep(next.key);
  };
  const goBack = () => {
    const previous = STEPS[stepIndex - 1];
    if (previous) setStep(previous.key);
  };

  /* --------------------------- submit ---------------------------- */

  const submit = async () => {
    if (!startAt || !priced) return;
    setSubmitting(true);
    setError(null);
    setFieldErrors({});

    try {
      const response = await fetch('/api/guest/bookings', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          productId: product.id,
          startAt,
          durationMinutes,
          lines: Object.entries(quantities)
            .filter(([, quantity]) => quantity > 0)
            .map(([ratePlanId, quantity]) => ({ ratePlanId, quantity })),
          addOns: Object.entries(addOnQuantities)
            .filter(([, quantity]) => quantity > 0)
            .map(([addOnId, quantity]) => ({ addOnId, quantity })),
          customer: { firstName, lastName, email, phone, marketingOptIn },
          protection,
          promoCode: promoApplied ?? undefined,
          giftCardCode: giftApplied?.code,
        }),
      });

      const payload = await response.json();

      if (!response.ok) {
        setError(payload.detail ?? payload.error ?? 'We could not complete that booking.');
        setFieldErrors(payload.errors ?? {});
        // Capacity and equipment problems belong back on the first step.
        if (payload.errors?.lines || payload.errors?.startAt) setStep('when');
        return;
      }

      router.push(`/booked/${payload.data.code}`);
    } catch {
      setError('Something went wrong reaching the server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------------------------- render --------------------------- */

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0">
        {/* Progress */}
        <ol className="mb-5 flex items-center gap-1.5">
          {STEPS.map((entry, index) => {
            const done = index < stepIndex;
            const current = index === stepIndex;
            return (
              <li key={entry.key} className="flex flex-1 items-center gap-1.5">
                <button
                  type="button"
                  disabled={index > stepIndex}
                  onClick={() => setStep(entry.key)}
                  className={cn(
                    'flex w-full flex-col gap-1 text-left disabled:cursor-default',
                    index > stepIndex && 'opacity-50',
                  )}
                >
                  <span
                    className={cn(
                      'h-1 w-full rounded-full transition-colors',
                      done || current ? 'bg-brand-500' : 'bg-line',
                    )}
                  />
                  <span
                    className={cn(
                      'text-[11px] font-medium',
                      current ? 'text-ink' : 'text-ink-subtle',
                    )}
                  >
                    {entry.label}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        {error && (
          <Alert tone="critical" className="mb-4" title="We could not complete that">
            {error}
          </Alert>
        )}

        {/* ------------------------- WHEN ------------------------- */}
        {step === 'when' && (
          <section className="space-y-5">
            <div>
              <h2 className="text-base font-semibold text-ink">Pick a day</h2>
              <p className="mt-0.5 text-sm text-ink-muted">
                Showing the next {count(dates.length)} days with availability.
              </p>
            </div>

            {dates.length === 0 ? (
              <Alert tone="caution" title="Nothing available right now">
                Everything is booked out for the next fortnight.
                {data.waitlistEnabled && ' Join the waitlist and we will text you the moment a spot opens.'}
              </Alert>
            ) : (
              <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                {dates.map((entry) => (
                  <button
                    key={entry.day}
                    type="button"
                    onClick={() => {
                      setDate(entry.day);
                      setSlotId(null);
                    }}
                    className={cn(
                      'flex min-w-[5.5rem] shrink-0 flex-col items-center gap-0.5 rounded-xl border px-3 py-2.5 transition-colors',
                      date === entry.day
                        ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30'
                        : 'border-line bg-surface hover:border-line-strong',
                    )}
                  >
                    <span className="text-[11px] text-ink-subtle">
                      {formatDateShort(entry.day).split(',')[0]}
                    </span>
                    <span className="tnum text-lg font-semibold text-ink">
                      {Number(entry.day.slice(8))}
                    </span>
                    <span className="text-[10px] text-ink-subtle">{count(entry.remaining)} left</span>
                  </button>
                ))}
              </div>
            )}

            {isDurationPriced && (
              <div>
                <h3 className="mb-2 text-sm font-semibold text-ink">How long do you want it?</h3>
                <div className="flex flex-wrap gap-1.5">
                  {DURATION_CHOICES.filter((choice) =>
                    product.bookingModel === 'multi_day'
                      ? choice.minutes >= 1440
                      : choice.minutes <= 1440,
                  ).map((choice) => (
                    <Button
                      key={choice.minutes}
                      size="sm"
                      variant={durationMinutes === choice.minutes ? 'primary' : 'secondary'}
                      onClick={() => setDurationMinutes(choice.minutes)}
                    >
                      {choice.label}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            {date && (
              <div>
                <h3 className="mb-2 text-sm font-semibold text-ink">
                  {product.bookingModel === 'timeslot' ? 'Pick a departure' : 'Pick a start time'}
                </h3>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {slotsForDate.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      disabled={entry.remaining === 0}
                      onClick={() => setSlotId(entry.id)}
                      className={cn(
                        'flex flex-col items-center gap-0.5 rounded-xl border px-2 py-2.5 transition-colors',
                        slotId === entry.id
                          ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30'
                          : 'border-line bg-surface hover:border-line-strong',
                        entry.remaining === 0 && 'cursor-not-allowed opacity-40',
                      )}
                    >
                      <span className="tnum text-sm font-medium text-ink">
                        {formatTime(entry.startAt)}
                      </span>
                      <span className="text-[10px] text-ink-subtle">
                        {entry.remaining === 0 ? 'Sold out' : `${entry.remaining} left`}
                      </span>
                    </button>
                  ))}
                </div>

                {slot && (
                  <p className="mt-2.5 flex items-center gap-1.5 text-xs text-ink-muted">
                    <Clock className="h-3.5 w-3.5" />
                    Out at {formatTime(slot.startAt)}, back by{' '}
                    {formatTime(addMinutes(slot.startAt, durationMinutes))} ·{' '}
                    {formatDuration(durationMinutes)}
                  </p>
                )}
              </div>
            )}
          </section>
        )}

        {/* -------------------------- WHO -------------------------- */}
        {step === 'who' && (
          <section className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-ink">
                {product.capacityModel === 'per_unit' ? 'How many do you need?' : 'Who is coming?'}
              </h2>
              <p className="mt-0.5 text-sm text-ink-muted">
                {slot && `${formatDate(slot.startAt)} at ${formatTime(slot.startAt)}`}
              </p>
            </div>

            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
              {data.ratePlans.map((plan) => {
                const quantity = quantities[plan.id] ?? 0;
                const livePrice = priced?.item.lines.find((line) => line.ratePlanId === plan.id);

                return (
                  <li key={plan.id} className="flex items-center gap-3 p-3.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-ink">{plan.name}</p>
                      {(plan.minAge != null || plan.maxAge != null) && (
                        <p className="text-xs text-ink-subtle">
                          {plan.maxAge != null
                            ? `Ages ${plan.minAge}–${plan.maxAge}`
                            : `Ages ${plan.minAge}+`}
                        </p>
                      )}
                      <p className="tnum mt-0.5 text-sm text-ink-muted">
                        {livePrice && livePrice.unitPrice !== livePrice.listUnitPrice ? (
                          <>
                            <span className="text-ink-subtle line-through">
                              {money(livePrice.listUnitPrice)}
                            </span>{' '}
                            <span className="font-medium text-positive">
                              {money(livePrice.unitPrice)}
                            </span>
                          </>
                        ) : (
                          money(livePrice?.unitPrice ?? plan.basePrice)
                        )}
                        <span className="text-xs text-ink-subtle"> each</span>
                      </p>
                    </div>

                    <Stepper
                      value={quantity}
                      max={Math.min(plan.maxQuantity, slot?.remaining ?? plan.maxQuantity)}
                      onChange={(next) =>
                        setQuantities((current) => ({ ...current, [plan.id]: next }))
                      }
                    />
                  </li>
                );
              })}
            </ul>

            {overCapacity && (
              <Alert tone="critical" title="That is more than we have left">
                Only {slot?.remaining} available at this time. Reduce the number or pick another slot.
              </Alert>
            )}
            {belowMinimum && (
              <Alert tone="caution" title={`Minimum ${product.minParticipants} guests`}>
                This one needs at least {product.minParticipants} people to run.
              </Alert>
            )}

            {priced?.item.lines.some((line) => line.priceAdjustments.length > 0) && (
              <Alert tone="positive" title="A discount applied automatically">
                {priced.item.lines
                  .flatMap((line) => line.priceAdjustments.map((a) => a.label))
                  .filter((label, index, all) => all.indexOf(label) === index)
                  .join(' · ')}
              </Alert>
            )}
          </section>
        )}

        {/* ------------------------- EXTRAS ------------------------ */}
        {step === 'extras' && (
          <section className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-ink">Anything else?</h2>
              <p className="mt-0.5 text-sm text-ink-muted">All optional — skip if you are set.</p>
            </div>

            {data.addOns.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-ink-muted">
                No extras for this one.
              </p>
            ) : (
              <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
                {data.addOns.map((addOn) => {
                  const quantity = addOnQuantities[addOn.id] ?? 0;
                  return (
                    <li key={addOn.id} className="flex items-center gap-3 p-3.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-ink">{addOn.name}</p>
                        <p className="text-xs text-ink-muted">{addOn.description}</p>
                        <p className="tnum mt-0.5 text-sm text-ink-muted">
                          {money(addOn.price)}
                          <span className="text-xs text-ink-subtle">
                            {addOn.pricingBasis === 'per_participant'
                              ? ' per guest'
                              : addOn.pricingBasis === 'per_unit'
                                ? ' each'
                                : addOn.pricingBasis === 'per_day'
                                  ? ' per day'
                                  : ''}
                          </span>
                        </p>
                      </div>
                      <Stepper
                        value={quantity}
                        max={addOn.maxQuantity}
                        onChange={(next) =>
                          setAddOnQuantities((current) => ({ ...current, [addOn.id]: next }))
                        }
                      />
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="rounded-xl border border-line bg-surface p-3.5">
              <Checkbox
                checked={protection}
                onChange={(event) => setProtection(event.target.checked)}
                label={
                  <span className="flex items-center gap-1.5 font-medium">
                    <ShieldCheck className="h-4 w-4 text-brand-600 dark:text-brand-300" />
                    Add booking protection
                  </span>
                }
                description="Change your mind for any reason and get a full refund, right up to the start time. Adds 8% to your total."
              />
            </div>
          </section>
        )}

        {/* ------------------------ DETAILS ------------------------ */}
        {step === 'details' && (
          <section className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-ink">Your details</h2>
              <p className="mt-0.5 text-sm text-ink-muted">
                We will email your confirmation and the waiver link here.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                placeholder="First name"
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
                invalid={Boolean(fieldErrors.firstName)}
                autoComplete="given-name"
              />
              <Input
                placeholder="Last name"
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
                invalid={Boolean(fieldErrors.lastName)}
                autoComplete="family-name"
              />
              <Input
                type="email"
                placeholder="Email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                invalid={Boolean(fieldErrors.email)}
                autoComplete="email"
                className="sm:col-span-2"
              />
              <Input
                type="tel"
                placeholder="Mobile (for day-of updates)"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                autoComplete="tel"
                className="sm:col-span-2"
              />
            </div>

            {fieldErrors.email && <p className="text-xs text-critical">{fieldErrors.email}</p>}

            <Checkbox
              checked={marketingOptIn}
              onChange={(event) => setMarketingOptIn(event.target.checked)}
              label="Send me occasional offers"
              description="Local discounts and early access to new trips. Unsubscribe any time."
            />

            <div className="rounded-xl border border-line bg-surface p-3.5">
              <p className="mb-2 text-xs font-medium text-ink-muted">Have a promo code?</p>
              <div className="flex gap-2">
                <Input
                  placeholder="Enter code"
                  value={promoInput}
                  onChange={(event) => {
                    setPromoInput(event.target.value.toUpperCase());
                    setPromoError(null);
                  }}
                  className="flex-1"
                />
                <Button
                  variant="secondary"
                  disabled={!promoInput.trim()}
                  onClick={async () => {
                    const response = await fetch(
                      `/api/guest/promo?code=${encodeURIComponent(promoInput.trim())}`,
                    );
                    if (response.ok) {
                      setPromoApplied(promoInput.trim());
                      setPromoError(null);
                    } else {
                      setPromoApplied(null);
                      setPromoError('That code is not valid.');
                    }
                  }}
                >
                  Apply
                </Button>
              </div>
              {promoApplied && (
                <p className="mt-1.5 flex items-center gap-1 text-xs text-positive">
                  <Check className="h-3 w-3" />
                  {promoApplied} applied — the discount shows at checkout.
                </p>
              )}
              {promoError && <p className="mt-1.5 text-xs text-critical">{promoError}</p>}
            </div>

            {/* Gift cards are quoted against this basket rather than just
                validated: a card restricted to other products, or smaller than
                the total, is worth telling the guest about before they pay. */}
            <div className="rounded-xl border border-line bg-surface p-3.5">
              <p className="mb-2 text-xs font-medium text-ink-muted">Paying with a gift card?</p>
              <div className="flex gap-2">
                <Input
                  placeholder="GC-XXXX-XXXX-XXXX"
                  value={giftInput}
                  onChange={(event) => {
                    setGiftInput(event.target.value.toUpperCase());
                    setGiftError(null);
                  }}
                  className="flex-1"
                />
                <Button
                  variant="secondary"
                  disabled={!giftInput.trim()}
                  onClick={async () => {
                    const query = new URLSearchParams({
                      code: giftInput.trim(),
                      total: String(priced?.totals.grandTotal ?? 0),
                      productIds: product.id,
                    });
                    const response = await fetch(`/api/guest/gift-cards?${query}`);
                    const body = await response.json().catch(() => ({}));

                    if (!response.ok) {
                      setGiftApplied(null);
                      setGiftError(body.detail ?? 'That card cannot be used.');
                      return;
                    }
                    if (body.data.applicable === 0) {
                      setGiftApplied(null);
                      setGiftError(body.data.reason ?? 'That card is worth nothing on this booking.');
                      return;
                    }
                    setGiftApplied({ code: giftInput.trim(), applicable: body.data.applicable });
                    setGiftError(null);
                  }}
                >
                  Check
                </Button>
              </div>
              {giftApplied && (
                <p className="mt-1.5 flex items-center gap-1 text-xs text-positive">
                  <Check className="h-3 w-3" />
                  {money(giftApplied.applicable)} will come off this booking.
                </p>
              )}
              {giftError && <p className="mt-1.5 text-xs text-critical">{giftError}</p>}
            </div>
          </section>
        )}

        {/* --------------------------- PAY -------------------------- */}
        {step === 'pay' && (
          <section className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-ink">Payment</h2>
              <p className="mt-0.5 text-sm text-ink-muted">
                Nothing is charged — this is a demonstration checkout.
              </p>
            </div>

            <div className="rounded-xl border border-line bg-surface p-4">
              <div className="mb-3 flex items-center gap-2 text-xs text-ink-muted">
                <Lock className="h-3.5 w-3.5" />
                Card details are handled by the payment provider and never reach our servers.
              </div>
              <div className="grid gap-3">
                <Input placeholder="Card number" defaultValue="4242 4242 4242 4242" readOnly />
                <div className="grid grid-cols-2 gap-3">
                  <Input placeholder="MM / YY" defaultValue="12 / 29" readOnly />
                  <Input placeholder="CVC" defaultValue="123" readOnly />
                </div>
              </div>
            </div>

            {priced && priced.totals.depositTotal > 0 && (
              <Alert tone="info" title={`${money(priced.totals.depositTotal)} refundable hold`}>
                We place a temporary authorization on your card for the gear. It is never charged
                unless something comes back damaged, and it releases automatically after you return.
              </Alert>
            )}

            {data.policy && (
              <div className="rounded-xl border border-line bg-surface p-4">
                <p className="text-sm font-medium text-ink">{data.policy.name}</p>
                <ul className="mt-1.5 space-y-0.5">
                  {data.policy.windows.map((window) => (
                    <li key={window.label} className="flex justify-between text-xs">
                      <span className="text-ink-muted">{window.label}</span>
                      <span className="tnum font-medium text-ink">{window.refundPercent}% back</span>
                    </li>
                  ))}
                  {data.policy.windows.length === 0 && (
                    <li className="text-xs text-ink-muted">
                      Non-refundable — but you can reschedule.
                    </li>
                  )}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* ------------------------ navigation ---------------------- */}
        <div className="mt-6 flex items-center gap-2">
          {stepIndex > 0 && (
            <Button variant="secondary" onClick={goBack} disabled={submitting}>
              <ChevronLeft className="h-4 w-4" />
              Back
            </Button>
          )}

          {step === 'pay' ? (
            <Button
              variant="primary"
              size="lg"
              block
              loading={submitting}
              disabled={submitting || !priced}
              onClick={submit}
            >
              {submitting ? 'Confirming…' : `Confirm and pay ${money(priced?.totals.grandTotal ?? 0)}`}
            </Button>
          ) : (
            <Button
              variant="primary"
              size="lg"
              className="flex-1"
              disabled={!canAdvance[step]}
              onClick={goNext}
            >
              Continue
              <ChevronRight className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      {/* --------------------------- summary --------------------------- */}
      <aside className="lg:sticky lg:top-20 lg:self-start">
        <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
          <div className="border-b border-line p-4">
            <h3 className="text-sm font-semibold text-ink">{product.name}</h3>
            <p className="mt-0.5 text-xs text-ink-muted">{data.locationName}</p>
            {slot && (
              <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                <Badge tone="brand" size="sm">
                  {formatDateShort(slot.startAt)}
                </Badge>
                <Badge tone="neutral" size="sm">
                  {formatTime(slot.startAt)}
                </Badge>
                <Badge tone="neutral" size="sm">
                  {formatDuration(durationMinutes)}
                </Badge>
              </p>
            )}
          </div>

          {priced ? (
            <>
              <dl className="space-y-1.5 p-4 text-sm">
                {priced.item.lines.map((line) => (
                  <div key={line.id} className="flex justify-between gap-3">
                    <dt className="min-w-0 text-ink-muted">
                      {line.quantity} × {line.ratePlanName}
                    </dt>
                    <dd className="tnum shrink-0 text-ink">{money(line.total)}</dd>
                  </div>
                ))}
                {priced.item.addOns.map((addOn) => (
                  <div key={addOn.id} className="flex justify-between gap-3">
                    <dt className="min-w-0 text-ink-muted">
                      {addOn.quantity} × {addOn.name}
                    </dt>
                    <dd className="tnum shrink-0 text-ink">{money(addOn.total)}</dd>
                  </div>
                ))}

                <div className="space-y-1.5 border-t border-line pt-1.5">
                  {priced.totals.feeBreakdown.map((fee) => (
                    <div key={fee.id} className="flex justify-between gap-3 text-xs">
                      <dt className="text-ink-muted">{fee.label}</dt>
                      <dd className="tnum text-ink-muted">{money(fee.amount)}</dd>
                    </div>
                  ))}
                  {priced.totals.taxBreakdown.map((tax) => (
                    <div key={tax.id} className="flex justify-between gap-3 text-xs">
                      <dt className="text-ink-muted">{tax.label}</dt>
                      <dd className="tnum text-ink-muted">{money(tax.amount)}</dd>
                    </div>
                  ))}
                  {priced.totals.protectionTotal > 0 && (
                    <div className="flex justify-between gap-3 text-xs">
                      <dt className="text-ink-muted">Booking protection</dt>
                      <dd className="tnum text-ink-muted">{money(priced.totals.protectionTotal)}</dd>
                    </div>
                  )}
                </div>

                <div className="flex items-baseline justify-between gap-3 border-t border-line pt-2">
                  <dt className="font-semibold text-ink">Total</dt>
                  <dd className="tnum text-lg font-semibold text-ink">
                    {money(priced.totals.grandTotal)}
                  </dd>
                </div>

                {priced.totals.depositTotal > 0 && (
                  <div className="flex justify-between gap-3 text-xs">
                    <dt className="text-ink-subtle">Refundable hold</dt>
                    <dd className="tnum text-ink-subtle">{money(priced.totals.depositTotal)}</dd>
                  </div>
                )}
              </dl>

              {promoApplied && (
                <p className="border-t border-line px-4 py-2 text-xs text-positive">
                  {promoApplied} will be applied when you confirm.
                </p>
              )}
            </>
          ) : (
            <p className="p-4 text-sm text-ink-muted">
              Pick a time and how many, and your total will appear here.
            </p>
          )}
        </div>

        {product.whatsIncluded.length > 0 && (
          <div className="mt-3 rounded-card border border-line bg-surface p-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
              Included
            </p>
            <ul className="space-y-1">
              {product.whatsIncluded.map((entry) => (
                <li key={entry} className="flex items-start gap-1.5 text-xs text-ink-muted">
                  <Check className="mt-0.5 h-3 w-3 shrink-0 text-positive" />
                  {entry}
                </li>
              ))}
            </ul>
          </div>
        )}

        {product.requirements.length > 0 && (
          <div className="mt-3 rounded-card border border-line bg-surface p-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
              Good to know
            </p>
            <ul className="space-y-1">
              {product.requirements.map((entry) => (
                <li key={entry} className="flex items-start gap-1.5 text-xs text-ink-muted">
                  <AlertCircle className="mt-0.5 h-3 w-3 shrink-0 text-caution" />
                  {entry}
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}

function Stepper({
  value,
  onChange,
  max,
}: {
  value: number;
  onChange: (next: number) => void;
  max: number;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <button
        type="button"
        disabled={value === 0}
        onClick={() => onChange(Math.max(0, value - 1))}
        className="flex h-10 w-10 items-center justify-center rounded-lg border border-line text-ink-muted transition-colors hover:bg-surface-sunken disabled:opacity-40"
        aria-label="Remove one"
      >
        <Minus className="h-4 w-4" />
      </button>
      <span className="tnum w-8 text-center text-base font-semibold text-ink">{value}</span>
      <button
        type="button"
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
        className="flex h-10 w-10 items-center justify-center rounded-lg border border-line text-ink-muted transition-colors hover:bg-surface-sunken disabled:opacity-40"
        aria-label="Add one"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}
