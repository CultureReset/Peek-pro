import type { Cents, ID, ISODate, ISODateTime, TimeOfDay } from '../primitives';
import type {
  DurationPricing,
  PriceAdjustment,
  PricingRule,
  PricingSchedule,
  Product,
  RatePlan,
} from '../domain/catalog';
import type { AppliedAdjustment } from '../domain/booking';
import {
  billableDays,
  dateKey,
  timeKey,
  timeToMinutes,
  weekdayOf,
  daysBetween,
} from './time';

/**
 * Everything the price resolver needs to know about the moment of sale.
 * Passing this explicitly (rather than reading a clock) keeps pricing pure and
 * makes historical re-pricing and tests trivial.
 */
export interface PricingContext {
  /** When the guest is booking. */
  now: ISODateTime;
  /** When the experience starts. */
  startAt: ISODateTime;
  /** When it ends — for rentals this is what drives the duration ladder. */
  endAt: ISODateTime;
  /** Total heads or units on the booking, for party-size rules. */
  partySize: number;
  /** Remaining capacity as a ratio 0–1, for scarcity rules. */
  remainingCapacityRatio?: number;
  /** Pre-computed dynamic-pricing delta in basis points, applied last. */
  dynamicDeltaBps?: number;
}

export interface ResolvedPrice {
  ratePlanId: ID;
  /** Catalogue price before any rule ran. */
  listUnitPrice: Cents;
  /** Final price per unit. */
  unitPrice: Cents;
  adjustments: AppliedAdjustment[];
}

/**
 * Resolve the price of one rate plan.
 *
 * Order of operations, which mirrors how operators reason about it:
 *   1. base price (or the duration ladder, for rentals)
 *   2. pricing-schedule rules, ascending priority, stopping on a non-stackable
 *   3. dynamic pricing delta
 */
export function resolvePrice(
  ratePlan: RatePlan,
  product: Product,
  schedules: PricingSchedule[],
  ctx: PricingContext,
): ResolvedPrice {
  const adjustments: AppliedAdjustment[] = [];

  const listUnitPrice =
    ratePlan.durationPricing && isDurationPriced(product)
      ? priceForDuration(ratePlan.durationPricing, ctx.startAt, ctx.endAt)
      : ratePlan.basePrice;

  let price = listUnitPrice;

  const rules = collectApplicableRules(schedules, product.id, ratePlan.id, ctx);
  for (const rule of rules) {
    const next = applyAdjustment(price, rule.adjustment);
    if (next !== price) {
      adjustments.push({
        source: 'pricing_schedule',
        sourceId: rule.id,
        label: rule.name,
        deltaPerUnit: next - price,
      });
    }
    price = next;
    if (!rule.stackable) break;
  }

  if (ctx.dynamicDeltaBps && ctx.dynamicDeltaBps !== 0) {
    const next = Math.round(price * (1 + ctx.dynamicDeltaBps / 10_000));
    adjustments.push({
      source: 'dynamic_pricing',
      label: ctx.dynamicDeltaBps > 0 ? 'Demand-based increase' : 'Demand-based discount',
      deltaPerUnit: next - price,
    });
    price = next;
  }

  return {
    ratePlanId: ratePlan.id,
    listUnitPrice,
    unitPrice: Math.max(0, price),
    adjustments,
  };
}

function isDurationPriced(product: Product): boolean {
  return product.bookingModel === 'duration' || product.bookingModel === 'multi_day';
}

/**
 * Walk the duration ladder. Rentals price as "first block, then increments,
 * capped at the day rate", with an optional multi-day discount beyond day N.
 */
export function priceForDuration(
  pricing: DurationPricing,
  startAt: ISODateTime,
  endAt: ISODateTime,
): Cents {
  const totalMinutes = Math.max(
    1,
    Math.round((new Date(endAt).getTime() - new Date(startAt).getTime()) / 60_000),
  );

  const days = billableDays(startAt, endAt);

  // Multi-day rentals bill the day rate per day, so the ladder only resolves
  // the price of a single day.
  if (days > 1 && pricing.dailyCap != null) {
    let total = 0;
    for (let day = 1; day <= days; day += 1) {
      let dayPrice = pricing.dailyCap;
      if (
        pricing.multiDayDiscountBps &&
        pricing.multiDayDiscountFromDay &&
        day >= pricing.multiDayDiscountFromDay
      ) {
        dayPrice = Math.round(dayPrice * (1 - pricing.multiDayDiscountBps / 10_000));
      }
      total += dayPrice;
    }
    return total;
  }

  const tiers = [...pricing.tiers].sort((a, b) => a.minutes - b.minutes);
  if (tiers.length === 0) return pricing.dailyCap ?? 0;

  // Exact or next-largest tier wins outright.
  const covering = tiers.find((t) => totalMinutes <= t.minutes);
  if (covering) {
    return pricing.dailyCap != null ? Math.min(covering.price, pricing.dailyCap) : covering.price;
  }

  // Past the last tier: charge overage increments, rounding up a part increment.
  const last = tiers[tiers.length - 1];
  const extraMinutes = totalMinutes - last.minutes;
  const increments = Math.ceil(extraMinutes / Math.max(1, pricing.overageIncrementMinutes));
  const total = last.price + increments * pricing.overagePrice;

  return pricing.dailyCap != null ? Math.min(total, pricing.dailyCap) : total;
}

/** Rules from every schedule that matches the context, ordered by priority. */
export function collectApplicableRules(
  schedules: PricingSchedule[],
  productId: ID,
  ratePlanId: ID,
  ctx: PricingContext,
): PricingRule[] {
  const rules: PricingRule[] = [];

  for (const schedule of schedules) {
    if (!schedule.active) continue;
    if (schedule.productIds.length > 0 && !schedule.productIds.includes(productId)) continue;
    for (const rule of schedule.rules) {
      if (ruleMatches(rule, ratePlanId, ctx)) rules.push(rule);
    }
  }

  return rules.sort((a, b) => a.priority - b.priority);
}

export function ruleMatches(rule: PricingRule, ratePlanId: ID, ctx: PricingContext): boolean {
  if (rule.ratePlanIds.length > 0 && !rule.ratePlanIds.includes(ratePlanId)) return false;

  const startDate: ISODate = dateKey(ctx.startAt);
  if (rule.dateRanges.length > 0) {
    const inRange = rule.dateRanges.some((r) => startDate >= r.start && startDate <= r.end);
    if (!inRange) return false;
  }

  if (rule.weekdays.length > 0 && !rule.weekdays.includes(weekdayOf(ctx.startAt))) return false;

  if (rule.timeRanges.length > 0) {
    const startMinutes = timeToMinutes(timeKey(ctx.startAt) as TimeOfDay);
    const inWindow = rule.timeRanges.some(
      (r) => startMinutes >= timeToMinutes(r.start) && startMinutes < timeToMinutes(r.end),
    );
    if (!inWindow) return false;
  }

  const leadDays = daysBetween(ctx.now, ctx.startAt);
  if (rule.leadTimeDaysMin != null && leadDays < rule.leadTimeDaysMin) return false;
  if (rule.leadTimeDaysMax != null && leadDays > rule.leadTimeDaysMax) return false;

  if (rule.minPartySize != null && ctx.partySize < rule.minPartySize) return false;

  if (ctx.remainingCapacityRatio != null) {
    if (rule.remainingCapacityMin != null && ctx.remainingCapacityRatio < rule.remainingCapacityMin) {
      return false;
    }
    if (rule.remainingCapacityMax != null && ctx.remainingCapacityRatio > rule.remainingCapacityMax) {
      return false;
    }
  }

  return true;
}

export function applyAdjustment(price: Cents, adjustment: PriceAdjustment): Cents {
  switch (adjustment.mode) {
    case 'set':
      return adjustment.value;
    case 'increase_percent':
      return Math.round(price * (1 + adjustment.value / 10_000));
    case 'decrease_percent':
      return Math.round(price * (1 - adjustment.value / 10_000));
    case 'increase_flat':
      return price + adjustment.value;
    case 'decrease_flat':
      return Math.max(0, price - adjustment.value);
    default:
      return price;
  }
}

/** Human-readable summary of a rate plan's price, used in catalog list views. */
export function describeRatePlanPrice(plan: RatePlan): string {
  if (!plan.durationPricing || plan.durationPricing.tiers.length === 0) {
    return `${(plan.basePrice / 100).toFixed(2)} per ${plan.unitType}`;
  }
  const first = [...plan.durationPricing.tiers].sort((a, b) => a.minutes - b.minutes)[0];
  return `from ${(first.price / 100).toFixed(2)} / ${first.label}`;
}
