'use client';

import * as React from 'react';
import { Check, CreditCard, Minus, Plus, Smartphone, Trash2, Wallet } from 'lucide-react';
import type {
  AddOn,
  BookingItem,
  Fee,
  ID,
  PaymentMethodKind,
  PricingSchedule,
  Product,
  RatePlan,
  TaxRate,
} from '@peek/core';
import {
  addMinutes,
  computeTotals,
  describeRatePlanPrice,
  formatDuration,
  formatTime,
  resolvePrice,
} from '@peek/core';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  DataRow,
  EmptyState,
  Input,
  Modal,
  SegmentedControl,
  Select,
  useToast,
  cn,
} from '@peek/ui';
import { money, count } from '@/lib/format';

export interface PosData {
  products: Product[];
  ratePlans: RatePlan[];
  addOns: AddOn[];
  fees: Fee[];
  taxRates: TaxRate[];
  pricingSchedules: PricingSchedule[];
  terminals: { id: string; label: string; kind: string; status: string }[];
  /** Live availability for the selected day, keyed by product. */
  availability: Record<ID, { remaining: number; capacity: number }>;
}

interface CartLine {
  ratePlanId: ID;
  quantity: number;
}

const DURATION_OPTIONS = [
  { value: '60', label: '1 hour' },
  { value: '120', label: '2 hours' },
  { value: '240', label: '4 hours' },
  { value: '480', label: 'Full day' },
  { value: '1440', label: '24 hours' },
  { value: '4320', label: '3 days' },
];

/**
 * Point of sale.
 *
 * The whole point of a walk-up till is speed, so pricing is resolved locally
 * with the same engine the booking flow uses — every duration change and
 * quantity tap re-prices instantly, taxes and fees included, with no round trip.
 */
export function PosTerminal({ data }: { data: PosData }) {
  const toast = useToast();

  const [productId, setProductId] = React.useState<ID | null>(null);
  const [lines, setLines] = React.useState<CartLine[]>([]);
  const [selectedAddOns, setSelectedAddOns] = React.useState<Record<ID, number>>({});
  const [durationMinutes, setDurationMinutes] = React.useState(120);
  const [startAt, setStartAt] = React.useState(() => new Date().toISOString());
  const [guestName, setGuestName] = React.useState('');
  const [guestEmail, setGuestEmail] = React.useState('');
  const [guestPhone, setGuestPhone] = React.useState('');
  const [tipPercent, setTipPercent] = React.useState(0);
  const [payOpen, setPayOpen] = React.useState(false);
  const [method, setMethod] = React.useState<PaymentMethodKind>('tap_to_pay');
  const [done, setDone] = React.useState(false);

  const product = data.products.find((p) => p.id === productId) ?? null;
  const plans = React.useMemo(
    () => data.ratePlans.filter((plan) => plan.productId === productId && plan.active),
    [data.ratePlans, productId],
  );
  const availableAddOns = React.useMemo(
    () => data.addOns.filter((addOn) => product?.addOnIds.includes(addOn.id) && addOn.active),
    [data.addOns, product],
  );

  const selectProduct = (next: Product) => {
    setProductId(next.id);
    setLines([]);
    setSelectedAddOns({});
    setDurationMinutes(
      next.bookingModel === 'timeslot' || next.bookingModel === 'open_checkin'
        ? next.durationMinutes
        : 120,
    );
  };

  const setQuantity = (ratePlanId: ID, quantity: number) => {
    setLines((current) => {
      const next = current.filter((line) => line.ratePlanId !== ratePlanId);
      if (quantity > 0) next.push({ ratePlanId, quantity });
      return next;
    });
  };

  const quantityOf = (ratePlanId: ID) => lines.find((l) => l.ratePlanId === ratePlanId)?.quantity ?? 0;
  const partySize = lines.reduce((sum, line) => sum + line.quantity, 0);
  const endAt = addMinutes(startAt, durationMinutes);

  /* ------------------------- live pricing ------------------------ */

  const bookingItem: BookingItem | null = React.useMemo(() => {
    if (!product || lines.length === 0) return null;
    const now = new Date().toISOString();

    const resolvedLines = lines.map((line, index) => {
      const plan = plans.find((p) => p.id === line.ratePlanId)!;
      const resolved = resolvePrice(plan, product, data.pricingSchedules, {
        now,
        startAt,
        endAt,
        partySize,
      });
      return {
        id: `pos_line_${index}`,
        ratePlanId: plan.id,
        ratePlanName: plan.name,
        unitType: plan.unitType,
        participantType: plan.participantType,
        quantity: line.quantity,
        listUnitPrice: resolved.listUnitPrice,
        unitPrice: resolved.unitPrice,
        priceAdjustments: resolved.adjustments,
        total: resolved.unitPrice * line.quantity,
      };
    });

    const resolvedAddOns = Object.entries(selectedAddOns)
      .filter(([, qty]) => qty > 0)
      .map(([addOnId, qty]) => {
        const addOn = data.addOns.find((a) => a.id === addOnId)!;
        return {
          id: `pos_addon_${addOnId}`,
          addOnId,
          name: addOn.name,
          quantity: qty,
          unitPrice: addOn.price,
          total: addOn.price * qty,
          addedAfterBooking: false,
        };
      });

    return {
      id: 'pos_item',
      productId: product.id,
      productName: product.name,
      startAt,
      endAt,
      durationMinutes,
      lines: resolvedLines,
      addOns: resolvedAddOns,
      assignedResourceIds: [],
      assignedStaffIds: [],
      subtotal: resolvedLines.reduce((sum, l) => sum + l.total, 0),
      status: 'active',
    };
  }, [product, lines, plans, selectedAddOns, data, startAt, endAt, durationMinutes, partySize]);

  const totals = React.useMemo(() => {
    if (!bookingItem || !product) return null;
    const preTip = computeTotals({
      items: [bookingItem],
      products: new Map([[product.id, product]]),
      fees: data.fees,
      taxRates: data.taxRates,
    });
    const tip = Math.round((preTip.grandTotal * tipPercent) / 100);
    return computeTotals({
      items: [bookingItem],
      products: new Map([[product.id, product]]),
      fees: data.fees,
      taxRates: data.taxRates,
      tipAmount: tip,
    });
  }, [bookingItem, product, data.fees, data.taxRates, tipPercent]);

  const availability = product ? data.availability[product.id] : undefined;
  const overCapacity = availability != null && partySize > availability.remaining;

  const reset = () => {
    setProductId(null);
    setLines([]);
    setSelectedAddOns({});
    setGuestName('');
    setGuestEmail('');
    setGuestPhone('');
    setTipPercent(0);
    setDone(false);
  };

  const complete = () => {
    setDone(true);
    toast.push({
      title: 'Payment taken',
      description: `${money(totals?.grandTotal ?? 0)} charged. Gear assigned and receipt sent.`,
      tone: 'positive',
    });
  };

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {/* ----------------------- catalog ----------------------- */}
        <div className="space-y-4">
          <Card flush>
            <CardHeader title="What are they taking?" description="Tap a product to start the sale" />
            <CardBody>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                {data.products.map((item) => {
                  const stock = data.availability[item.id];
                  const soldOut = stock != null && stock.remaining <= 0;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={soldOut}
                      onClick={() => selectProduct(item)}
                      className={cn(
                        'flex min-h-[5.5rem] flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors',
                        productId === item.id
                          ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-300 dark:bg-brand-900/30'
                          : 'border-line bg-surface hover:border-line-strong hover:bg-surface-sunken',
                        soldOut && 'cursor-not-allowed opacity-50',
                      )}
                    >
                      <span className="text-[13px] font-medium leading-tight text-ink">{item.name}</span>
                      <span className="mt-auto text-[11px] text-ink-subtle">
                        {soldOut
                          ? 'Sold out'
                          : stock
                            ? `${count(stock.remaining)} left today`
                            : 'Available'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </CardBody>
          </Card>

          {product && (
            <>
              <Card flush>
                <CardHeader
                  title={product.name}
                  description={product.headline}
                  action={<Badge tone="brand">{product.bookingModel.replace('_', ' ')}</Badge>}
                />
                <CardBody className="space-y-4">
                  {(product.bookingModel === 'duration' || product.bookingModel === 'multi_day') && (
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-ink-muted">How long?</p>
                      <div className="flex flex-wrap gap-1.5">
                        {DURATION_OPTIONS.map((option) => (
                          <Button
                            key={option.value}
                            size="sm"
                            variant={durationMinutes === Number(option.value) ? 'primary' : 'secondary'}
                            onClick={() => setDurationMinutes(Number(option.value))}
                          >
                            {option.label}
                          </Button>
                        ))}
                      </div>
                      <p className="mt-2 text-xs text-ink-subtle">
                        Out at {formatTime(startAt)}, back by {formatTime(endAt)} ·{' '}
                        {formatDuration(durationMinutes)}
                      </p>
                    </div>
                  )}

                  <div>
                    <p className="mb-1.5 text-xs font-medium text-ink-muted">How many?</p>
                    <ul className="divide-y divide-line rounded-xl border border-line">
                      {plans.map((plan) => (
                        <li key={plan.id} className="flex items-center gap-3 px-3 py-2.5">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm text-ink">{plan.name}</p>
                            <p className="text-xs text-ink-subtle">{describeRatePlanPrice(plan)}</p>
                          </div>
                          <Stepper
                            value={quantityOf(plan.id)}
                            onChange={(next) => setQuantity(plan.id, next)}
                            max={plan.maxQuantity}
                          />
                        </li>
                      ))}
                    </ul>
                  </div>

                  {availableAddOns.length > 0 && (
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-ink-muted">Anything else?</p>
                      <div className="flex flex-wrap gap-1.5">
                        {availableAddOns.map((addOn) => {
                          const active = (selectedAddOns[addOn.id] ?? 0) > 0;
                          return (
                            <Button
                              key={addOn.id}
                              size="sm"
                              variant={active ? 'primary' : 'secondary'}
                              onClick={() =>
                                setSelectedAddOns((current) => ({
                                  ...current,
                                  [addOn.id]: active
                                    ? 0
                                    : addOn.pricingBasis === 'per_participant' || addOn.pricingBasis === 'per_unit'
                                      ? Math.max(1, partySize)
                                      : 1,
                                }))
                              }
                            >
                              {active && <Check className="h-3.5 w-3.5" />}
                              {addOn.name} · {money(addOn.price, { compactWhole: true })}
                            </Button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </CardBody>
              </Card>

              <Card flush>
                <CardHeader title="Guest details" description="Optional at the counter, but needed for the waiver and receipt" />
                <CardBody className="grid gap-3 sm:grid-cols-3">
                  <Input placeholder="Name" value={guestName} onChange={(e) => setGuestName(e.target.value)} />
                  <Input placeholder="Email" type="email" value={guestEmail} onChange={(e) => setGuestEmail(e.target.value)} />
                  <Input placeholder="Phone" type="tel" value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} />
                </CardBody>
              </Card>
            </>
          )}
        </div>

        {/* ------------------------- cart ------------------------- */}
        <div className="lg:sticky lg:top-[4.5rem] lg:self-start">
          <Card flush>
            <CardHeader
              title="Sale"
              action={
                lines.length > 0 && (
                  <Button size="sm" variant="ghost" onClick={reset}>
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear
                  </Button>
                )
              }
            />

            {!bookingItem || !totals ? (
              <EmptyState title="Nothing in the sale yet" description="Pick a product and a quantity to start." />
            ) : (
              <>
                <CardBody className="space-y-3">
                  {overCapacity && (
                    <Alert tone="critical" title="Over capacity">
                      Only {availability?.remaining} left today. Reduce the quantity or pick another slot.
                    </Alert>
                  )}

                  <dl>
                    {bookingItem.lines.map((line) => (
                      <div key={line.id}>
                        <DataRow label={`${line.quantity} × ${line.ratePlanName}`} value={money(line.total)} mono />
                        {line.priceAdjustments.map((adjustment, index) => (
                          <p key={index} className="mb-1 pl-3 text-[11px] text-ink-subtle">
                            {adjustment.label} {adjustment.deltaPerUnit > 0 ? '+' : ''}
                            {money(adjustment.deltaPerUnit)}/unit
                          </p>
                        ))}
                      </div>
                    ))}
                    {bookingItem.addOns.map((addOn) => (
                      <DataRow key={addOn.id} label={`${addOn.quantity} × ${addOn.name}`} value={money(addOn.total)} mono />
                    ))}

                    <div className="mt-1 border-t border-line pt-1.5">
                      <DataRow label="Subtotal" value={money(totals.subtotal + totals.addOnsTotal)} mono />
                      {totals.feeBreakdown.map((fee) => (
                        <DataRow key={fee.id} label={fee.label} value={money(fee.amount)} mono />
                      ))}
                      {totals.taxBreakdown.map((tax) => (
                        <DataRow key={tax.id} label={tax.label} value={money(tax.amount)} mono />
                      ))}
                      {totals.tipTotal > 0 && <DataRow label="Tip" value={money(totals.tipTotal)} mono />}
                    </div>

                    <div className="mt-1 border-t border-line pt-1.5">
                      <DataRow
                        label={<span className="font-semibold text-ink">Total</span>}
                        value={<span className="text-lg font-semibold">{money(totals.grandTotal)}</span>}
                        mono
                      />
                      {totals.depositTotal > 0 && (
                        <DataRow
                          label="Refundable hold"
                          value={money(totals.depositTotal)}
                          mono
                        />
                      )}
                    </div>
                  </dl>

                  {product?.tippingEnabled && (
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-ink-muted">Add a tip?</p>
                      <SegmentedControl
                        size="sm"
                        value={String(tipPercent)}
                        onChange={(v) => setTipPercent(Number(v))}
                        options={[
                          { value: '0', label: 'None' },
                          { value: '15', label: '15%' },
                          { value: '18', label: '18%' },
                          { value: '20', label: '20%' },
                        ]}
                      />
                    </div>
                  )}
                </CardBody>

                <div className="border-t border-line p-4">
                  <Button block variant="primary" size="lg" disabled={overCapacity} onClick={() => setPayOpen(true)}>
                    Take payment · {money(totals.grandTotal)}
                  </Button>
                </div>
              </>
            )}
          </Card>
        </div>
      </div>

      <Modal
        open={payOpen}
        onClose={() => {
          setPayOpen(false);
          if (done) reset();
        }}
        title={done ? 'Payment complete' : 'Take payment'}
        description={done ? undefined : money(totals?.grandTotal ?? 0)}
        footer={
          done ? (
            <Button
              variant="primary"
              onClick={() => {
                setPayOpen(false);
                reset();
              }}
            >
              Start a new sale
            </Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setPayOpen(false)}>
                Back
              </Button>
              <Button variant="primary" onClick={complete}>
                Charge {money(totals?.grandTotal ?? 0)}
              </Button>
            </>
          )
        }
      >
        {done ? (
          <div className="py-6 text-center">
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-positive/10 text-positive">
              <Check className="h-6 w-6" />
            </span>
            <p className="text-sm font-medium text-ink">{money(totals?.grandTotal ?? 0)} charged</p>
            <p className="mt-1 text-xs text-ink-muted">
              Receipt sent{guestEmail ? ` to ${guestEmail}` : ''}. Waiver link texted. Gear assigned from the pool.
            </p>
            {totals && totals.depositTotal > 0 && (
              <p className="mt-2 text-xs text-ink-subtle">
                {money(totals.depositTotal)} authorized as a refundable hold — released automatically on return.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { value: 'tap_to_pay', label: 'Tap to Pay', icon: <Smartphone className="h-4 w-4" /> },
                  { value: 'terminal', label: 'Card reader', icon: <CreditCard className="h-4 w-4" /> },
                  { value: 'card', label: 'Manual card', icon: <CreditCard className="h-4 w-4" /> },
                  { value: 'cash', label: 'Cash', icon: <Wallet className="h-4 w-4" /> },
                ] as const
              ).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setMethod(option.value)}
                  className={cn(
                    'flex items-center gap-2 rounded-xl border p-3 text-sm transition-colors',
                    method === option.value
                      ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-brand-900/30 dark:text-brand-100'
                      : 'border-line hover:bg-surface-sunken',
                  )}
                >
                  {option.icon}
                  {option.label}
                </button>
              ))}
            </div>

            {(method === 'terminal' || method === 'tap_to_pay') && (
              <Select
                aria-label="Terminal"
                options={data.terminals.map((t) => ({
                  value: t.id,
                  label: `${t.label}${t.status === 'offline' ? ' (offline)' : ''}`,
                  disabled: t.status === 'offline',
                }))}
              />
            )}

            {totals && totals.depositTotal > 0 && (
              <Alert tone="info" title={`${money(totals.depositTotal)} security hold`}>
                Authorized on the same card alongside the charge. Not captured unless gear comes back damaged.
              </Alert>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}

function Stepper({
  value,
  onChange,
  max = 20,
}: {
  value: number;
  onChange: (next: number) => void;
  max?: number;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <button
        type="button"
        disabled={value === 0}
        onClick={() => onChange(Math.max(0, value - 1))}
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink-muted transition-colors hover:bg-surface-sunken disabled:opacity-40"
        aria-label="Decrease"
      >
        <Minus className="h-4 w-4" />
      </button>
      <span className="tnum w-8 text-center text-sm font-semibold text-ink">{value}</span>
      <button
        type="button"
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink-muted transition-colors hover:bg-surface-sunken disabled:opacity-40"
        aria-label="Increase"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}
