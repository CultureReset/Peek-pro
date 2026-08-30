import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { buildDataset } from '../../data/src/seed';
import { Repository } from '../../data/src/repository';
import { createBooking } from '../../data/src/mutations';
import {
  GIFT_CARD_MAX,
  GIFT_CARD_MIN,
  deliverDueGiftCards,
  giftCardLiability,
  purchaseGiftCard,
  quoteGiftCard,
  redeemGiftCard,
} from '../../data/src/gift-cards';
import { addDays, dateKey } from '../src/index';

/**
 * Gift card tests.
 *
 * A gift card is money taken now for a service delivered later, by someone who
 * will never use it. Most of what can go wrong follows from that: spending a
 * card before it is delivered, spending it twice, counting it as revenue on the
 * day it sells, or letting it swallow a tip that belongs to a guide.
 */

const ACTOR = { actorId: 'user_0002', actorName: 'Test Operator', actorType: 'user' as const };

function freshRepo() {
  return new Repository(buildDataset({ seed: 'gift-card-tests' }));
}

const VALID = {
  amount: 8_500,
  purchaserName: 'Alex Morgan',
  purchaserEmail: 'alex@example.com',
  recipientName: 'Sam Rivera',
  recipientEmail: 'sam@example.com',
};

describe('purchaseGiftCard', () => {
  let repo: Repository;
  beforeEach(() => {
    repo = freshRepo();
  });

  it('issues a card with the full amount available', () => {
    const result = purchaseGiftCard(repo, VALID, ACTOR);
    assert.equal(result.ok, true, result.error);
    assert.equal(result.data!.initialAmount, 8_500);
    assert.equal(result.data!.remainingAmount, 8_500);
    assert.equal(result.data!.status, 'delivered', 'sent immediately when no date is set');
  });

  it('generates codes with no ambiguous characters', () => {
    const result = purchaseGiftCard(repo, VALID, ACTOR);
    // O/0, I/1 and S/5 are all mis-read down a phone.
    assert.doesNotMatch(result.data!.code.replace('GC-', ''), /[OI S015]/);
    assert.match(result.data!.code, /^GC-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  });

  it('generates a unique code every time', () => {
    const codes = new Set<string>();
    for (let i = 0; i < 40; i += 1) {
      codes.add(purchaseGiftCard(repo, VALID, ACTOR).data!.code);
    }
    assert.equal(codes.size, 40);
  });

  it('holds a scheduled card back until its delivery date', () => {
    const deliverAt = addDays(new Date().toISOString(), 30);
    const result = purchaseGiftCard(repo, { ...VALID, deliverAt }, ACTOR);

    assert.equal(result.ok, true, result.error);
    assert.equal(result.data!.status, 'issued');
    assert.equal(result.data!.deliveredAt, undefined);
  });

  it('rejects amounts outside the sensible band', () => {
    assert.equal(purchaseGiftCard(repo, { ...VALID, amount: GIFT_CARD_MIN - 1 }, ACTOR).ok, false);
    assert.equal(purchaseGiftCard(repo, { ...VALID, amount: GIFT_CARD_MAX + 1 }, ACTOR).ok, false);
  });

  it('rejects a delivery date in the past', () => {
    const result = purchaseGiftCard(
      repo,
      { ...VALID, deliverAt: addDays(new Date().toISOString(), -1) },
      ACTOR,
    );
    assert.equal(result.ok, false);
    assert.ok(result.fieldErrors?.deliverAt);
  });

  it('records a payment that is not attached to any booking', () => {
    const before = repo.data.payments.length;
    purchaseGiftCard(repo, VALID, ACTOR);

    const payment = repo.data.payments[0]!;
    assert.equal(repo.data.payments.length, before + 1);
    assert.equal(payment.amount, 8_500);
    assert.equal(
      payment.bookingId,
      undefined,
      'a gift card sale is a liability, not booking revenue — it must not join a booking',
    );
  });

  it('links the card to an existing guest when the email matches', () => {
    const existing = repo.data.customers[0]!;
    const result = purchaseGiftCard(repo, { ...VALID, purchaserEmail: existing.email }, ACTOR);
    assert.equal(result.data!.purchaserCustomerId, existing.id);
  });
});

describe('quoteGiftCard', () => {
  let repo: Repository;
  beforeEach(() => {
    repo = freshRepo();
  });

  const basket = { total: 20_000, productIds: [] as string[] };

  it('quotes the balance when the basket is larger', () => {
    const card = purchaseGiftCard(repo, VALID, ACTOR).data!;
    const quote = quoteGiftCard(repo, card.code, basket);

    assert.equal(quote.ok, true, quote.error);
    assert.equal(quote.data!.applicable, 8_500);
  });

  it('quotes only what the basket costs when the card is larger', () => {
    const card = purchaseGiftCard(repo, { ...VALID, amount: 50_000 }, ACTOR).data!;
    const quote = quoteGiftCard(repo, card.code, { total: 12_000, productIds: [] });

    assert.equal(quote.data!.applicable, 12_000);
    assert.match(quote.data!.reason!, /stay on the card/i);
  });

  it('refuses a card that has not been delivered yet', () => {
    const card = purchaseGiftCard(
      repo,
      { ...VALID, deliverAt: addDays(new Date().toISOString(), 20) },
      ACTOR,
    ).data!;

    const quote = quoteGiftCard(repo, card.code, basket);
    assert.equal(quote.ok, false);
    assert.match(quote.error!, /not been delivered/i);
  });

  it('refuses an expired card', () => {
    const card = purchaseGiftCard(repo, VALID, ACTOR).data!;
    card.expiresAt = addDays(new Date().toISOString(), -1);

    const quote = quoteGiftCard(repo, card.code, basket);
    assert.equal(quote.ok, false);
    assert.match(quote.error!, /expired/i);
  });

  it('is worth nothing against products it does not cover', () => {
    const card = purchaseGiftCard(repo, { ...VALID, productIds: ['prd_0001'] }, ACTOR).data!;
    const quote = quoteGiftCard(repo, card.code, { total: 20_000, productIds: ['prd_0009'] });

    assert.equal(quote.ok, true, 'a restricted card is not an error, it is just worth nothing here');
    assert.equal(quote.data!.applicable, 0);
    assert.match(quote.data!.reason!, /certain experiences/i);
  });

  it('is case-insensitive about the code', () => {
    const card = purchaseGiftCard(repo, VALID, ACTOR).data!;
    assert.equal(quoteGiftCard(repo, card.code.toLowerCase(), basket).ok, true);
  });
});

describe('redeemGiftCard', () => {
  let repo: Repository;
  beforeEach(() => {
    repo = freshRepo();
  });

  it('draws down the balance and records the booking', () => {
    const card = purchaseGiftCard(repo, VALID, ACTOR).data!;
    const result = redeemGiftCard(repo, card.code, 3_000, 'bkg_x', ACTOR);

    assert.equal(result.ok, true, result.error);
    assert.equal(result.data!.remaining, 5_500);
    assert.equal(card.redemptions.length, 1);
    assert.equal(card.redemptions[0]!.bookingId, 'bkg_x');
    assert.equal(card.status, 'active');
  });

  it('marks a fully spent card as depleted', () => {
    const card = purchaseGiftCard(repo, VALID, ACTOR).data!;
    redeemGiftCard(repo, card.code, 8_500, 'bkg_x', ACTOR);
    assert.equal(card.status, 'depleted');
  });

  it('refuses to overdraw, even if the quote said otherwise a moment ago', () => {
    const card = purchaseGiftCard(repo, VALID, ACTOR).data!;
    redeemGiftCard(repo, card.code, 8_000, 'bkg_a', ACTOR);

    const second = redeemGiftCard(repo, card.code, 8_000, 'bkg_b', ACTOR);
    assert.equal(second.ok, false);
    assert.match(second.error!, /left on that card/i);
    assert.equal(card.remainingAmount, 500, 'the balance is untouched by the failed attempt');
  });

  it('refuses an undelivered card', () => {
    const card = purchaseGiftCard(
      repo,
      { ...VALID, deliverAt: addDays(new Date().toISOString(), 10) },
      ACTOR,
    ).data!;
    assert.equal(redeemGiftCard(repo, card.code, 1_000, 'bkg_x', ACTOR).ok, false);
  });
});

describe('deliverDueGiftCards', () => {
  it('delivers only the cards whose date has arrived', () => {
    const repo = freshRepo();
    const now = new Date().toISOString();

    const dueCard = purchaseGiftCard(repo, { ...VALID, deliverAt: addDays(now, 5) }, ACTOR).data!;
    const laterCard = purchaseGiftCard(repo, { ...VALID, deliverAt: addDays(now, 60) }, ACTOR).data!;

    const result = deliverDueGiftCards(repo, { ...ACTOR, now: addDays(now, 10) });

    assert.equal(result.data!.delivered, 1);
    assert.equal(dueCard.status, 'delivered');
    assert.equal(laterCard.status, 'issued');
  });

  it('is idempotent — a second pass delivers nothing', () => {
    const repo = freshRepo();
    const now = new Date().toISOString();
    purchaseGiftCard(repo, { ...VALID, deliverAt: addDays(now, 5) }, ACTOR);

    const later = { ...ACTOR, now: addDays(now, 10) };
    assert.equal(deliverDueGiftCards(repo, later).data!.delivered, 1);
    assert.equal(deliverDueGiftCards(repo, later).data!.delivered, 0);
  });
});

describe('giftCardLiability', () => {
  it('counts unspent balances as outstanding and excludes expired ones', () => {
    const repo = freshRepo();
    // Ignore whatever the seed carries; measure the delta from these three.
    const before = giftCardLiability(repo);

    purchaseGiftCard(repo, { ...VALID, amount: 10_000 }, ACTOR);
    const partly = purchaseGiftCard(repo, { ...VALID, amount: 10_000 }, ACTOR).data!;
    redeemGiftCard(repo, partly.code, 4_000, 'bkg_x', ACTOR);
    const expired = purchaseGiftCard(repo, { ...VALID, amount: 10_000 }, ACTOR).data!;
    expired.expiresAt = addDays(new Date().toISOString(), -1);

    const after = giftCardLiability(repo);

    assert.equal(after.outstanding - before.outstanding, 16_000, '10,000 + 6,000; the expired one is not owed');
    assert.equal(after.expiredValue - before.expiredValue, 10_000);
    assert.equal(after.soldAllTime - before.soldAllTime, 30_000);
    assert.equal(after.redeemedAllTime - before.redeemedAllTime, 4_000);
  });
});

/* ------------------------------------------------------------------ *
 * Against a real booking
 * ------------------------------------------------------------------ */

describe('spending a gift card at checkout', () => {
  let repo: Repository;
  beforeEach(() => {
    repo = freshRepo();
  });

  function futureSlot(productId: string) {
    const from = dateKey(addDays(new Date().toISOString(), 10));
    const to = dateKey(addDays(new Date().toISOString(), 20));
    return repo.listAvailability({ from, to, productIds: [productId] }).find((slot) => slot.remaining > 2)!;
  }

  function book(giftCardCode?: string) {
    const product = repo.data.products.find((entry) => entry.status === 'active')!;
    const plan = repo.index.ratePlansByProduct.get(product.id)!.find((entry) => entry.active)!;
    const slot = futureSlot(product.id);

    return createBooking(
      repo,
      {
        productId: product.id,
        startAt: slot.startAt,
        lines: [{ ratePlanId: plan.id, quantity: 2 }],
        customer: { firstName: 'Gift', lastName: 'Tester', email: 'gift@example.com' },
        source: 'web',
        giftCardCode,
      },
      ACTOR,
    );
  }

  it('reduces what the guest owes by exactly what the card covers', () => {
    const card = purchaseGiftCard(repo, { ...VALID, amount: 5_000 }, ACTOR).data!;

    const without = book();
    assert.equal(without.ok, true, without.error);
    const fullPrice = without.data!.totals.grandTotal;

    const withCard = book(card.code);
    assert.equal(withCard.ok, true, withCard.error);

    // A card spends what the basket costs, capped at its own balance — so the
    // reduction is the smaller of the two, whichever way round they happen to be.
    const expectedApplied = Math.min(5_000, fullPrice);
    assert.equal(withCard.data!.totals.grandTotal, fullPrice - expectedApplied);
    assert.equal(card.initialAmount - card.remainingAmount, expectedApplied);

    assert.deepEqual(withCard.data!.giftCardIds, [card.id]);
    assert.equal(card.redemptions[0]!.bookingId, withCard.data!.id);
    assert.equal(card.status, card.remainingAmount === 0 ? 'depleted' : 'active');
  });

  it('leaves change on a card larger than the booking', () => {
    const card = purchaseGiftCard(repo, { ...VALID, amount: GIFT_CARD_MAX }, ACTOR).data!;
    const result = book(card.code);

    assert.equal(result.ok, true, result.error);
    assert.equal(result.data!.totals.grandTotal, 0, 'the whole booking is covered');
    assert.ok(card.remainingAmount > 0, 'the rest stays on the card');
    assert.equal(card.status, 'active');
  });

  it('rejects an unknown code rather than silently ignoring it', () => {
    const result = book('GC-XXXX-XXXX-XXXX');
    assert.equal(result.ok, false);
    assert.ok(result.fieldErrors?.giftCardCode);
  });

  it('rejects a card that has not been delivered', () => {
    const card = purchaseGiftCard(
      repo,
      { ...VALID, deliverAt: addDays(new Date().toISOString(), 30) },
      ACTOR,
    ).data!;

    const result = book(card.code);
    assert.equal(result.ok, false);
    assert.match(result.error!, /cannot be used yet/i);
    assert.equal(card.remainingAmount, card.initialAmount, 'the card is untouched');
  });

  it('will not spend a card twice on two bookings', () => {
    const card = purchaseGiftCard(repo, { ...VALID, amount: GIFT_CARD_MAX }, ACTOR).data!;

    const first = book(card.code);
    assert.equal(first.ok, true, first.error);
    const spentFirst = card.initialAmount - card.remainingAmount;

    const second = book(card.code);
    assert.equal(second.ok, true, second.error);
    const spentTotal = card.initialAmount - card.remainingAmount;

    assert.ok(spentTotal > spentFirst, 'the second booking drew down further');
    assert.ok(card.remainingAmount >= 0, 'the balance never goes negative');
    assert.equal(
      card.redemptions.reduce((sum, entry) => sum + entry.amount, 0),
      spentTotal,
      'the redemption log accounts for every cent',
    );
  });
});
