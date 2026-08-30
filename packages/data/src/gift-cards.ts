import type { Cents, GiftCard, ID, ISODateTime, Payment } from '@peek/core';
import { addDays } from '@peek/core';
import type { Repository } from './repository';
import { audit, fail, nextId, ok } from './mutations';
import type { MutationContext, MutationResult } from './mutations';

/**
 * Gift cards.
 *
 * Redemption was already modelled in the totals engine; nothing issued a card
 * or spent one. This is both halves.
 *
 * The thing that makes gift cards different from every other balance in the
 * system is that the money arrives long before the service does, from someone
 * who will never use it. That has two consequences the code has to respect:
 *
 * - **A card is a liability, not revenue.** The sale is cash in hand against a
 *   promise to deliver later. Counting it as revenue on the day it sells
 *   overstates a season and understates the next one.
 * - **The purchaser and the recipient are different people.** The purchaser
 *   needs a receipt; the recipient needs the code, and usually not until a
 *   birthday. Conflating them sends the surprise to the wrong inbox.
 */

/** Unambiguous in both directions — no O/0, I/1, S/5 to mis-read down a phone. */
const CODE_ALPHABET = 'ACDEFGHJKLMNPQRTUVWXY34679';

function generateCode(existing: Set<string>): string {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    let body = '';
    for (let i = 0; i < 12; i += 1) {
      body += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
    const code = `GC-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
    if (!existing.has(code)) return code;
  }
  // 26^12 makes this effectively unreachable; failing loudly beats issuing a
  // duplicate that would let one guest spend another's balance.
  throw new Error('Could not generate a unique gift card code.');
}

export interface PurchaseGiftCardInput {
  amount: Cents;
  purchaserName: string;
  purchaserEmail: string;
  recipientName: string;
  recipientEmail: string;
  message?: string;
  /** When the recipient should receive it. Immediate if omitted. */
  deliverAt?: ISODateTime;
  /** Restrict what it can be spent on. Empty means anything. */
  productIds?: ID[];
}

/** Sensible bounds. Below the floor the fees eat it; above the ceiling it is a wire transfer. */
export const GIFT_CARD_MIN = 2_500;
export const GIFT_CARD_MAX = 100_000;
export const GIFT_CARD_EXPIRY_DAYS = 365 * 3;

export function purchaseGiftCard(
  repo: Repository,
  input: PurchaseGiftCardInput,
  ctx: MutationContext,
): MutationResult<GiftCard> {
  const errors: Record<string, string> = {};

  if (!Number.isInteger(input.amount) || input.amount < GIFT_CARD_MIN) {
    errors.amount = `The smallest gift card is ${GIFT_CARD_MIN / 100}.`;
  } else if (input.amount > GIFT_CARD_MAX) {
    errors.amount = `The largest gift card is ${GIFT_CARD_MAX / 100}. Get in touch for anything bigger.`;
  }
  if (input.purchaserName.trim().length < 2) errors.purchaserName = 'Enter your name.';
  if (!input.purchaserEmail.includes('@')) errors.purchaserEmail = 'Enter a valid email.';
  if (input.recipientName.trim().length < 2) errors.recipientName = 'Who is it for?';
  if (!input.recipientEmail.includes('@')) errors.recipientEmail = 'Enter their email.';
  if (input.message && input.message.length > 500) {
    errors.message = 'Keep the message under 500 characters.';
  }

  const now = ctx.now ?? new Date().toISOString();
  if (input.deliverAt) {
    if (input.deliverAt < now) {
      errors.deliverAt = 'Pick a date in the future, or send it now.';
    } else if (input.deliverAt > addDays(now, 365)) {
      errors.deliverAt = 'We can only schedule delivery up to a year ahead.';
    }
  }

  if (Object.keys(errors).length > 0) return fail('Please fix the highlighted fields.', errors);

  const existingCodes = new Set(repo.data.giftCards.map((card) => card.code));
  const scheduled = Boolean(input.deliverAt && input.deliverAt > now);

  const card: GiftCard = {
    id: nextId('gft'),
    orgId: repo.orgId,
    code: generateCode(existingCodes),
    initialAmount: input.amount,
    remainingAmount: input.amount,
    // Match on email so a card bought by an existing guest lands on their record.
    purchaserCustomerId: repo.data.customers.find(
      (customer) => customer.email.toLowerCase() === input.purchaserEmail.toLowerCase(),
    )?.id,
    recipientName: input.recipientName,
    recipientEmail: input.recipientEmail,
    message: input.message,
    deliverAt: input.deliverAt,
    deliveredAt: scheduled ? undefined : now,
    expiresAt: addDays(now, GIFT_CARD_EXPIRY_DAYS),
    // `issued` means paid for but not yet in the recipient's hands.
    status: scheduled ? 'issued' : 'delivered',
    productIds: input.productIds ?? [],
    redemptions: [],
    createdAt: now,
    updatedAt: now,
  };

  repo.data.giftCards.push(card);

  /*
   * The payment is real; the revenue is not.
   *
   * A gift card sale is cash in hand against a promise to deliver later, so the
   * row carries no `bookingId` — which is what keeps it out of every
   * booking-derived revenue figure until it is actually redeemed against a
   * trip. Counting it on the day it sells overstates one season and understates
   * the next.
   */
  const processorFee = Math.round(input.amount * 0.029) + 30;
  const payment: Payment = {
    id: nextId('pay'),
    orgId: repo.orgId,
    bookingId: undefined,
    customerId: card.purchaserCustomerId,
    locationId: repo.data.locations[0]!.id,
    amount: input.amount,
    currency: repo.data.org.currency,
    method: 'card',
    state: 'succeeded',
    intent: 'sale',
    processorRef: `sim_${card.id}`,
    processorFee,
    netAmount: input.amount - processorFee,
    refunds: [],
    tipAmount: 0,
    createdAt: now,
    updatedAt: now,
  };
  repo.data.payments.unshift(payment);

  audit(repo, ctx, {
    action: 'gift_card.purchased',
    entityType: 'gift_card',
    entityId: card.id,
    summary: `${input.purchaserName} bought a ${input.amount / 100} gift card for ${input.recipientName}`,
    metadata: { scheduled, deliverAt: input.deliverAt },
  });

  repo.data.notifications.unshift({
    id: nextId('ntf'),
    orgId: repo.orgId,
    at: now,
    read: false,
    kind: 'new_booking',
    severity: 'success',
    title: `Gift card sold — ${(input.amount / 100).toFixed(2)}`,
    body: scheduled
      ? `For ${input.recipientName}, delivering ${input.deliverAt!.slice(0, 10)}.`
      : `Sent to ${input.recipientName} now.`,
    href: '/payments/gift-cards',
    entityType: 'gift_card',
    entityId: card.id,
  });

  return ok(card);
}

/* ------------------------------------------------------------------ *
 * Redemption
 * ------------------------------------------------------------------ */

export interface GiftCardQuote {
  cardId: ID;
  code: string;
  /** What is left on the card overall. */
  remaining: Cents;
  /** What can actually be put against this basket. */
  applicable: Cents;
  reason?: string;
}

/**
 * What a card is worth against a specific basket.
 *
 * Separate from redemption because a guest needs to know before committing,
 * and because the answer is rarely just "the balance": a card restricted to
 * two products is worth nothing against a third, and a card larger than the
 * basket only spends what the basket costs.
 */
export function quoteGiftCard(
  repo: Repository,
  code: string,
  basket: { total: Cents; productIds: ID[] },
  now?: ISODateTime,
): MutationResult<GiftCardQuote> {
  const at = now ?? new Date().toISOString();
  const card = repo.data.giftCards.find(
    (entry) => entry.code.toUpperCase() === code.trim().toUpperCase(),
  );

  if (!card) return fail('We do not recognise that gift card code.');
  if (card.status === 'void') return fail('That gift card has been cancelled.');
  if (card.status === 'issued') {
    // Bought as a present and not yet delivered — spending it early would ruin
    // the surprise and, more practically, means somebody has the code who
    // should not.
    return fail('That gift card has not been delivered yet.');
  }
  if (card.expiresAt && card.expiresAt < at) return fail('That gift card has expired.');
  if (card.remainingAmount <= 0) return fail('That gift card has already been spent.');

  const base: Omit<GiftCardQuote, 'applicable' | 'reason'> = {
    cardId: card.id,
    code: card.code,
    remaining: card.remainingAmount,
  };

  if (card.productIds.length > 0) {
    const eligible = basket.productIds.some((productId) => card.productIds.includes(productId));
    if (!eligible) {
      return ok({
        ...base,
        applicable: 0,
        reason: 'This card can only be used on certain experiences, and none are in your basket.',
      });
    }
  }

  const applicable = Math.min(card.remainingAmount, basket.total);
  return ok({
    ...base,
    applicable,
    reason:
      applicable < card.remainingAmount
        ? `${((card.remainingAmount - applicable) / 100).toFixed(2)} will stay on the card.`
        : undefined,
  });
}

/**
 * Spend part or all of a card.
 *
 * Takes the amount rather than deriving it, because the caller has already
 * quoted it and shown the guest a total — recomputing here could disagree with
 * what they agreed to pay.
 */
export function redeemGiftCard(
  repo: Repository,
  code: string,
  amount: Cents,
  bookingId: ID,
  ctx: MutationContext,
): MutationResult<{ cardId: ID; applied: Cents; remaining: Cents }> {
  const now = ctx.now ?? new Date().toISOString();
  const card = repo.data.giftCards.find(
    (entry) => entry.code.toUpperCase() === code.trim().toUpperCase(),
  );

  if (!card) return fail('We do not recognise that gift card code.');
  if (card.status === 'void' || card.status === 'issued') {
    return fail('That gift card cannot be used.');
  }
  if (card.expiresAt && card.expiresAt < now) return fail('That gift card has expired.');

  // Re-check the balance at redemption. The quote may be minutes old and the
  // same card may have been spent on another device in between.
  if (amount > card.remainingAmount) {
    return fail(
      `Only ${(card.remainingAmount / 100).toFixed(2)} is left on that card — it may have been used since you checked.`,
    );
  }

  card.remainingAmount -= amount;
  card.redemptions = [...card.redemptions, { bookingId, amount, at: now }];
  card.status = card.remainingAmount === 0 ? 'depleted' : 'active';
  card.updatedAt = now;

  audit(repo, ctx, {
    action: 'gift_card.redeemed',
    entityType: 'gift_card',
    entityId: card.id,
    summary: `${(amount / 100).toFixed(2)} of ${card.code} spent on booking ${bookingId}`,
    metadata: { bookingId, remaining: card.remainingAmount },
  });

  return ok({ cardId: card.id, applied: amount, remaining: card.remainingAmount });
}

/**
 * Deliver the cards whose scheduled date has arrived.
 *
 * A scheduled card is the whole reason `issued` and `delivered` are separate
 * states. Something has to move them, and in a real deployment it is a cron;
 * here it runs when the gift-card screens are read, which is honest about what
 * it is — the state change is real either way.
 */
export function deliverDueGiftCards(
  repo: Repository,
  ctx: MutationContext,
): MutationResult<{ delivered: number }> {
  const now = ctx.now ?? new Date().toISOString();
  const due = repo.data.giftCards.filter(
    (card) => card.status === 'issued' && card.deliverAt && card.deliverAt <= now,
  );

  for (const card of due) {
    card.status = 'delivered';
    card.deliveredAt = now;
    card.updatedAt = now;

    audit(repo, ctx, {
      action: 'gift_card.delivered',
      entityType: 'gift_card',
      entityId: card.id,
      summary: `${card.code} delivered to ${card.recipientName ?? 'the recipient'}`,
    });
  }

  return ok({ delivered: due.length });
}

/**
 * Outstanding liability.
 *
 * The number an operator's accountant asks for and the dashboard rarely has:
 * money taken for services not yet delivered.
 */
export function giftCardLiability(repo: Repository, now?: ISODateTime): {
  outstanding: Cents;
  cards: number;
  soldAllTime: Cents;
  redeemedAllTime: Cents;
  expiredValue: Cents;
} {
  const at = now ?? new Date().toISOString();
  let outstanding = 0;
  let cards = 0;
  let soldAllTime = 0;
  let redeemedAllTime = 0;
  let expiredValue = 0;

  for (const card of repo.data.giftCards) {
    if (card.status === 'void') continue;
    soldAllTime += card.initialAmount;
    redeemedAllTime += card.initialAmount - card.remainingAmount;

    const expired = Boolean(card.expiresAt && card.expiresAt < at);
    if (expired) {
      expiredValue += card.remainingAmount;
      continue;
    }
    if (card.remainingAmount > 0) {
      outstanding += card.remainingAmount;
      cards += 1;
    }
  }

  return { outstanding, cards, soldAllTime, redeemedAllTime, expiredValue };
}
