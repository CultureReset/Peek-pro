import type { Cents, CurrencyCode, Money } from './primitives';

const CURRENCY_LOCALE: Record<CurrencyCode, string> = {
  USD: 'en-US',
  CAD: 'en-CA',
  EUR: 'en-IE',
  GBP: 'en-GB',
  AUD: 'en-AU',
  NZD: 'en-NZ',
  MXN: 'es-MX',
};

export function money(amount: Cents, currency: CurrencyCode = 'USD'): Money {
  return { amount: Math.round(amount), currency };
}

export function addMoney(...values: Money[]): Money {
  if (values.length === 0) return money(0);
  const currency = values[0].currency;
  let total = 0;
  for (const v of values) {
    if (v.currency !== currency) {
      throw new Error(`Cannot add ${v.currency} to ${currency}`);
    }
    total += v.amount;
  }
  return money(total, currency);
}

export function subtractMoney(a: Money, b: Money): Money {
  return addMoney(a, { ...b, amount: -b.amount });
}

export function multiplyMoney(value: Money, factor: number): Money {
  return money(Math.round(value.amount * factor), value.currency);
}

/** Percentage helper that rounds half-up on the minor unit. */
export function percentOf(value: Money, percent: number): Money {
  return money(Math.round((value.amount * percent) / 100), value.currency);
}

export function isZero(value: Money): boolean {
  return value.amount === 0;
}

export function maxMoney(a: Money, b: Money): Money {
  return a.amount >= b.amount ? a : b;
}

export function minMoney(a: Money, b: Money): Money {
  return a.amount <= b.amount ? a : b;
}

export function clampMoney(value: Money, floor: Money, ceiling: Money): Money {
  return minMoney(maxMoney(value, floor), ceiling);
}

export interface FormatMoneyOptions {
  /** Drop the decimal part when the amount is a whole unit. Default false. */
  compactWhole?: boolean;
  /** Render as `-$12.00` rather than the locale default `($12.00)`. */
  signDisplay?: 'auto' | 'always' | 'never';
}

export function formatMoney(
  value: Money | Cents,
  currency: CurrencyCode = 'USD',
  options: FormatMoneyOptions = {},
): string {
  const resolved: Money = typeof value === 'number' ? money(value, currency) : value;
  const whole = resolved.amount % 100 === 0;
  const fractionDigits = options.compactWhole && whole ? 0 : 2;
  return new Intl.NumberFormat(CURRENCY_LOCALE[resolved.currency] ?? 'en-US', {
    style: 'currency',
    currency: resolved.currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
    signDisplay: options.signDisplay ?? 'auto',
  }).format(resolved.amount / 100);
}

/** `$12.4k` / `$1.2M` — used on dashboard stat tiles where space is tight. */
export function formatMoneyCompact(value: Money | Cents, currency: CurrencyCode = 'USD'): string {
  const resolved: Money = typeof value === 'number' ? money(value, currency) : value;
  return new Intl.NumberFormat(CURRENCY_LOCALE[resolved.currency] ?? 'en-US', {
    style: 'currency',
    currency: resolved.currency,
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(resolved.amount / 100);
}

export function formatPercent(ratio: number, digits = 1): string {
  return `${(ratio * 100).toFixed(digits)}%`;
}

/**
 * Split an amount across n recipients without losing or inventing cents.
 * Used when a discount applies to a multi-line booking.
 */
export function allocate(value: Money, weights: number[]): Money[] {
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  if (totalWeight <= 0) return weights.map(() => money(0, value.currency));

  const raw = weights.map((w) => (value.amount * w) / totalWeight);
  const floored = raw.map((r) => Math.floor(r));
  let remainder = value.amount - floored.reduce((sum, f) => sum + f, 0);

  // Hand the leftover cents to the largest fractional parts first.
  const order = raw
    .map((r, index) => ({ index, fraction: r - Math.floor(r) }))
    .sort((a, b) => b.fraction - a.fraction);

  for (const { index } of order) {
    if (remainder <= 0) break;
    floored[index] += 1;
    remainder -= 1;
  }

  return floored.map((amount) => money(amount, value.currency));
}
