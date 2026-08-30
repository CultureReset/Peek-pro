import type { Cents, ID } from '../primitives';
import type { Fee, TaxRate } from '../domain/org';
import type { Product } from '../domain/catalog';
import type {
  BookingItem,
  BookingTotals,
  TotalsComponent,
} from '../domain/booking';
import type { DiscountSpec, PromoCode } from '../domain/marketing';
import { allocate } from '../money';
import { billableDays } from './time';

/**
 * The single source of truth for what a booking costs.
 *
 * Order matters and mirrors how a receipt reads:
 *   subtotal → add-ons → discounts → fees → taxes → tip → protection
 * Security deposits sit outside the total because they are authorized, not
 * charged, and must never appear as revenue.
 */
export interface TotalsInput {
  items: BookingItem[];
  products: Map<ID, Product>;
  fees: Fee[];
  taxRates: TaxRate[];
  promo?: PromoCode | null;
  /** Flash-sale or membership discount already resolved to a spec. */
  additionalDiscounts?: { label: string; spec: DiscountSpec }[];
  storeCreditApplied?: Cents;
  giftCardApplied?: Cents;
  tipAmount?: Cents;
  /** Peek Protect premium in basis points of the pre-tax total. */
  protectionRateBps?: number;
  protectionPurchased?: boolean;
  paidTotal?: Cents;
  refundedTotal?: Cents;
}

export function computeTotals(input: TotalsInput): BookingTotals {
  const {
    items,
    products,
    fees,
    taxRates,
    promo,
    additionalDiscounts = [],
    storeCreditApplied = 0,
    giftCardApplied = 0,
    tipAmount = 0,
    protectionRateBps = 0,
    protectionPurchased = false,
    paidTotal = 0,
    refundedTotal = 0,
  } = input;

  const activeItems = items.filter((i) => i.status === 'active');

  let listSubtotal = 0;
  let subtotal = 0;
  let addOnsTotal = 0;
  let participantCount = 0;
  let unitCount = 0;
  let depositTotal = 0;

  for (const item of activeItems) {
    for (const line of item.lines) {
      listSubtotal += line.listUnitPrice * line.quantity;
      subtotal += line.unitPrice * line.quantity;
      if (line.unitType === 'person') participantCount += line.quantity;
      else if (line.unitType === 'group') participantCount += line.quantity;
      if (line.unitType === 'unit') unitCount += line.quantity;
    }
    for (const addOn of item.addOns) {
      addOnsTotal += addOn.total;
    }

    const product = products.get(item.productId);
    if (product?.securityDeposit) {
      // Deposits scale with the number of units taken off the rack.
      const units = Math.max(1, unitsInItem(item));
      depositTotal += product.securityDeposit.amount * units;
    }
  }

  const discountable = subtotal + addOnsTotal;

  let discountTotal = 0;
  if (promo) discountTotal += discountAmount(promo.discount, discountable, participantCount);
  for (const extra of additionalDiscounts) {
    discountTotal += discountAmount(extra.spec, discountable - discountTotal, participantCount);
  }
  discountTotal = Math.min(discountTotal, discountable);

  const netAfterDiscount = discountable - discountTotal;

  /* ---------------------------- fees ---------------------------- */

  const feeBreakdown: TotalsComponent[] = [];
  const productIds = new Set(activeItems.map((i) => i.productId));
  const totalDays = activeItems.reduce(
    (max, item) => Math.max(max, billableDays(item.startAt, item.endAt)),
    1,
  );

  for (const fee of fees) {
    if (!fee.active || fee.payer !== 'guest' || fee.optional) continue;
    if (fee.productIds.length > 0 && ![...productIds].some((id) => fee.productIds.includes(id))) {
      continue;
    }

    let amount = 0;
    switch (fee.calculation) {
      case 'flat':
        amount = fee.value;
        break;
      case 'percent':
        amount = Math.round((netAfterDiscount * fee.value) / 10_000);
        break;
      case 'per_participant':
        amount = fee.value * Math.max(1, participantCount);
        break;
      case 'per_unit_per_day':
        amount = fee.value * Math.max(1, unitCount) * totalDays;
        break;
    }

    if (amount > 0) feeBreakdown.push({ id: fee.id, label: fee.name, amount });
  }

  const feesTotal = feeBreakdown.reduce((sum, f) => sum + f.amount, 0);

  /* ------------------------- protection ------------------------- */

  const protectionTotal = protectionPurchased
    ? Math.round(((netAfterDiscount + feesTotal) * protectionRateBps) / 10_000)
    : 0;

  /* ---------------------------- tax ----------------------------- */

  const taxableFees = feeBreakdown.reduce((sum, component) => {
    const fee = fees.find((f) => f.id === component.id);
    return fee?.taxable ? sum + component.amount : sum;
  }, 0);

  const taxBreakdown: TotalsComponent[] = [];
  for (const rate of taxRates) {
    if (!rate.active) continue;

    let base = 0;
    if (rate.appliesTo.includes('base')) base += subtotal - discountTotal;
    if (rate.appliesTo.includes('addons')) base += addOnsTotal;
    if (rate.appliesTo.includes('fees')) base += taxableFees;
    if (rate.appliesTo.includes('deposits')) base += depositTotal;
    if (base <= 0) continue;

    // Inclusive taxes are already inside the displayed price, so they are
    // reported but not added again.
    const amount = rate.inclusive
      ? Math.round(base - base / (1 + rate.rateBps / 10_000))
      : Math.round((base * rate.rateBps) / 10_000);

    if (amount !== 0) {
      taxBreakdown.push({
        id: rate.id,
        label: rate.inclusive ? `${rate.name} (incl.)` : rate.name,
        amount,
      });
    }
  }

  const addedTax = taxBreakdown.reduce((sum, component) => {
    const rate = taxRates.find((r) => r.id === component.id);
    return rate?.inclusive ? sum : sum + component.amount;
  }, 0);
  const taxTotal = taxBreakdown.reduce((sum, c) => sum + c.amount, 0);

  /* --------------------------- total ---------------------------- */

  const grandTotal = Math.max(
    0,
    netAfterDiscount + feesTotal + addedTax + protectionTotal + tipAmount - storeCreditApplied - giftCardApplied,
  );

  return {
    listSubtotal,
    subtotal,
    addOnsTotal,
    discountTotal: discountTotal + storeCreditApplied + giftCardApplied,
    feesTotal,
    feeBreakdown,
    taxTotal,
    taxBreakdown,
    tipTotal: tipAmount,
    protectionTotal,
    depositTotal,
    grandTotal,
    paidTotal,
    refundedTotal,
    balanceDue: Math.max(0, grandTotal - paidTotal + refundedTotal * 0),
  };
}

function unitsInItem(item: BookingItem): number {
  return item.lines
    .filter((l) => l.unitType === 'unit')
    .reduce((sum, l) => sum + l.quantity, 0);
}

export function discountAmount(
  spec: DiscountSpec,
  base: Cents,
  participantCount: number,
): Cents {
  switch (spec.kind) {
    case 'percent': {
      const raw = Math.round((base * spec.value) / 10_000);
      return spec.maxDiscount != null ? Math.min(raw, spec.maxDiscount) : raw;
    }
    case 'fixed':
      return Math.min(spec.value, base);
    case 'bogo':
      // Buy-one-get-one halves the price of every second head.
      return Math.round((base / Math.max(1, participantCount)) * Math.floor(participantCount / 2));
    case 'free_addon':
      return 0;
    default:
      return 0;
  }
}

/**
 * Distribute a booking-level discount back onto individual lines so per-product
 * revenue reporting stays accurate.
 */
export function allocateDiscountToItems(
  items: BookingItem[],
  discount: Cents,
  currency: 'USD' = 'USD',
): Map<ID, Cents> {
  const active = items.filter((i) => i.status === 'active');
  const weights = active.map((i) => i.subtotal);
  const parts = allocate({ amount: discount, currency }, weights);
  const out = new Map<ID, Cents>();
  active.forEach((item, index) => out.set(item.id, parts[index].amount));
  return out;
}
