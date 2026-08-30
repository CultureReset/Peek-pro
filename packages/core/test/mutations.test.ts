import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { buildDataset } from '../../data/src/seed';
import { Repository } from '../../data/src/repository';
import {
  addAddOnToBooking,
  addTip,
  cancelBooking,
  checkInBooking,
  completeBooking,
  createBooking,
  joinWaitlist,
  rescheduleBooking,
  signWaiver,
} from '../../data/src/mutations';
import { addDays, dateKey } from '../src/index';

/**
 * Write-path tests.
 *
 * Each one starts from a fresh dataset, because mutations are destructive by
 * design — the whole point is that they change what the next read returns.
 */

const ACTOR = { actorId: 'user_0002', actorName: 'Test Operator', actorType: 'user' as const };

function freshRepo() {
  return new Repository(buildDataset({ seed: 'mutation-tests' }));
}

/** A bookable slot far enough out that no cutoff or freeze applies. */
function futureSlot(repo: Repository, productId: string) {
  const from = dateKey(addDays(new Date().toISOString(), 10));
  const to = dateKey(addDays(new Date().toISOString(), 20));
  const slots = repo.listAvailability({ from, to, productIds: [productId] });
  return slots.find((slot) => slot.remaining > 4)!;
}

describe('createBooking', () => {
  let repo: Repository;
  beforeEach(() => {
    repo = freshRepo();
  });

  it('creates a booking that the read path immediately returns', () => {
    const before = repo.data.bookings.length;
    const slot = futureSlot(repo, 'prd_0001');

    const result = createBooking(
      repo,
      {
        productId: 'prd_0001',
        startAt: slot.startAt,
        durationMinutes: 120,
        lines: [{ ratePlanId: 'rp_0001', quantity: 2 }],
        customer: { firstName: 'Ada', lastName: 'Tester', email: 'ada@example.com' },
        source: 'online',
      },
      ACTOR,
    );

    assert.equal(result.ok, true, result.error);
    const booking = result.data!;

    assert.equal(repo.data.bookings.length, before + 1);
    assert.equal(repo.getBooking(booking.id)?.id, booking.id);
    assert.equal(repo.getBookingByCode(booking.code)?.id, booking.id);
    assert.ok(repo.listBookings({ limit: 500 }).items.some((b) => b.id === booking.id));
  });

  it('prices through the real engine', () => {
    const slot = futureSlot(repo, 'prd_0001');
    const result = createBooking(
      repo,
      {
        productId: 'prd_0001',
        startAt: slot.startAt,
        // 4 hours on the cruiser ladder is $35.
        durationMinutes: 240,
        lines: [{ ratePlanId: 'rp_0001', quantity: 2 }],
        customer: { firstName: 'Ada', lastName: 'Tester', email: 'ada@example.com' },
        source: 'online',
      },
      ACTOR,
    );

    const booking = result.data!;
    const line = booking.items[0].lines[0];

    // The 4-hour rung of the cruiser ladder is $35 before any rule runs.
    assert.equal(line.listUnitPrice, 3500);

    // Whatever the slot, any gap from list must be explained by an adjustment —
    // the seeded schedules include a midweek-morning discount that legitimately
    // fires on some slots.
    if (line.unitPrice !== line.listUnitPrice) {
      assert.ok(line.priceAdjustments.length > 0, 'price moved without an explanation');
      const explained =
        line.listUnitPrice + line.priceAdjustments.reduce((sum, a) => sum + a.deltaPerUnit, 0);
      assert.equal(explained, line.unitPrice);
    }

    assert.equal(booking.totals.subtotal, line.unitPrice * 2);
    assert.ok(booking.totals.feesTotal > 0, 'booking fee applied');
    assert.ok(booking.totals.taxTotal > 0, 'tax applied');
    assert.equal(
      booking.totals.grandTotal,
      booking.totals.subtotal + booking.totals.feesTotal + booking.totals.taxTotal,
    );
  });

  it('authorizes a deposit hold without counting it as revenue', () => {
    const slot = futureSlot(repo, 'prd_0001');
    const booking = createBooking(
      repo,
      {
        productId: 'prd_0001',
        startAt: slot.startAt,
        lines: [{ ratePlanId: 'rp_0001', quantity: 1 }],
        customer: { firstName: 'Ada', lastName: 'Tester', email: 'ada@example.com' },
        source: 'online',
      },
      ACTOR,
    ).data!;

    const hold = repo.data.payments.find(
      (p) => p.bookingId === booking.id && p.intent === 'deposit_hold',
    );

    assert.ok(hold, 'a deposit hold was authorized');
    assert.equal(hold!.state, 'authorized');
    assert.ok(booking.totals.depositTotal > 0);
    // The hold is larger than the booking, and must not be inside the total.
    assert.ok(booking.totals.grandTotal < booking.totals.depositTotal);
  });

  it('decrements remaining capacity for the next reader', () => {
    const slot = futureSlot(repo, 'prd_0007');
    const before = slot.remaining;

    createBooking(
      repo,
      {
        productId: 'prd_0007',
        startAt: slot.startAt,
        lines: [{ ratePlanId: 'rp_0007', quantity: 2 }],
        customer: { firstName: 'Ada', lastName: 'Tester', email: 'ada@example.com' },
        source: 'online',
      },
      ACTOR,
    );

    const after = repo
      .listAvailability({
        from: dateKey(slot.startAt),
        to: dateKey(slot.startAt),
        productIds: ['prd_0007'],
      })
      .find((s) => s.id === slot.id)!;

    assert.equal(after.remaining, before - 2);
  });

  it('refuses to oversell a slot', () => {
    const slot = futureSlot(repo, 'prd_0007');

    const result = createBooking(
      repo,
      {
        productId: 'prd_0007',
        startAt: slot.startAt,
        lines: [{ ratePlanId: 'rp_0007', quantity: slot.remaining + 5 }],
        customer: { firstName: 'Ada', lastName: 'Tester', email: 'ada@example.com' },
        source: 'online',
      },
      ACTOR,
    );

    assert.equal(result.ok, false);
    assert.match(result.error ?? '', /sold out|spots are left|spot is left/i);
  });

  it('reserves concrete resources and marks them busy', () => {
    const slot = futureSlot(repo, 'prd_0001');
    const booking = createBooking(
      repo,
      {
        productId: 'prd_0001',
        startAt: slot.startAt,
        lines: [{ ratePlanId: 'rp_0001', quantity: 2 }],
        customer: { firstName: 'Ada', lastName: 'Tester', email: 'ada@example.com' },
        source: 'online',
      },
      ACTOR,
    ).data!;

    const assignments = repo.data.resourceAssignments.filter((a) => a.bookingId === booking.id);
    assert.equal(assignments.length, 2);
    assert.equal(booking.items[0].assignedResourceIds.length, 2);
    // Distinct physical units.
    assert.equal(new Set(assignments.map((a) => a.resourceId)).size, 2);
  });

  it('reuses an existing guest by email rather than duplicating them', () => {
    const slot = futureSlot(repo, 'prd_0001');
    const existing = repo.data.customers[0];
    const before = repo.data.customers.length;

    const booking = createBooking(
      repo,
      {
        productId: 'prd_0001',
        startAt: slot.startAt,
        lines: [{ ratePlanId: 'rp_0001', quantity: 1 }],
        customer: {
          firstName: existing.firstName,
          lastName: existing.lastName,
          // Deliberately different case — matching must be case-insensitive.
          email: existing.email.toUpperCase(),
        },
        source: 'online',
      },
      ACTOR,
    ).data!;

    assert.equal(repo.data.customers.length, before);
    assert.equal(booking.customerId, existing.id);
  });

  it('refuses a blocked guest', () => {
    const slot = futureSlot(repo, 'prd_0001');
    const blocked = repo.data.customers[0];
    blocked.blocked = true;

    const result = createBooking(
      repo,
      {
        productId: 'prd_0001',
        startAt: slot.startAt,
        lines: [{ ratePlanId: 'rp_0001', quantity: 1 }],
        customer: { firstName: 'X', lastName: 'Y', email: blocked.email },
        source: 'online',
      },
      ACTOR,
    );

    assert.equal(result.ok, false);
    assert.equal(result.fieldErrors?.email, 'blocked');
  });

  it('rejects an unknown promo code instead of silently ignoring it', () => {
    const slot = futureSlot(repo, 'prd_0001');
    const result = createBooking(
      repo,
      {
        productId: 'prd_0001',
        startAt: slot.startAt,
        lines: [{ ratePlanId: 'rp_0001', quantity: 1 }],
        customer: { firstName: 'Ada', lastName: 'Tester', email: 'ada@example.com' },
        source: 'online',
        promoCode: 'NOPE',
      },
      ACTOR,
    );

    assert.equal(result.ok, false);
    assert.equal(result.fieldErrors?.promoCode, 'unknown or expired');
  });

  it('writes an audit event and a notification', () => {
    const slot = futureSlot(repo, 'prd_0001');
    const auditBefore = repo.data.auditEvents.length;
    const notifyBefore = repo.data.notifications.length;

    createBooking(
      repo,
      {
        productId: 'prd_0001',
        startAt: slot.startAt,
        lines: [{ ratePlanId: 'rp_0001', quantity: 1 }],
        customer: { firstName: 'Ada', lastName: 'Tester', email: 'ada@example.com' },
        source: 'online',
      },
      ACTOR,
    );

    assert.equal(repo.data.auditEvents.length, auditBefore + 1);
    assert.equal(repo.data.auditEvents[0].action, 'booking.created');
    assert.equal(repo.data.notifications.length, notifyBefore + 1);
  });

  it('leaves a balance when only a deposit is paid', () => {
    const slot = futureSlot(repo, 'prd_0001');
    const booking = createBooking(
      repo,
      {
        productId: 'prd_0001',
        startAt: slot.startAt,
        lines: [{ ratePlanId: 'rp_0001', quantity: 2 }],
        customer: { firstName: 'Ada', lastName: 'Tester', email: 'ada@example.com' },
        source: 'phone',
        payDepositOnly: true,
      },
      ACTOR,
    ).data!;

    assert.ok(booking.totals.balanceDue > 0);
    assert.equal(booking.paymentStatus, 'deposit_paid');
  });
});

describe('cancelBooking', () => {
  let repo: Repository;
  beforeEach(() => {
    repo = freshRepo();
  });

  function makeBooking(productId = 'prd_0007', ratePlanId = 'rp_0007', quantity = 2) {
    const slot = futureSlot(repo, productId);
    return {
      slot,
      booking: createBooking(
        repo,
        {
          productId,
          startAt: slot.startAt,
          lines: [{ ratePlanId, quantity }],
          customer: { firstName: 'Ada', lastName: 'Tester', email: 'ada@example.com' },
          source: 'online',
        },
        ACTOR,
      ).data!,
    };
  }

  it('returns the seats to the pool', () => {
    const { slot, booking } = makeBooking();
    const afterBooking = repo
      .listAvailability({ from: dateKey(slot.startAt), to: dateKey(slot.startAt), productIds: ['prd_0007'] })
      .find((s) => s.id === slot.id)!.remaining;

    cancelBooking(repo, booking.id, { reason: 'guest_request' }, ACTOR);

    const afterCancel = repo
      .listAvailability({ from: dateKey(slot.startAt), to: dateKey(slot.startAt), productIds: ['prd_0007'] })
      .find((s) => s.id === slot.id)!.remaining;

    assert.equal(afterCancel, afterBooking + 2);
  });

  it('releases the assigned units', () => {
    const { booking } = makeBooking('prd_0001', 'rp_0001', 2);
    cancelBooking(repo, booking.id, { reason: 'guest_request' }, ACTOR);

    const assignments = repo.data.resourceAssignments.filter((a) => a.bookingId === booking.id);
    assert.ok(assignments.length > 0);
    assert.ok(assignments.every((a) => a.status === 'released'));
  });

  it('makes the guest whole when the operator cancels for weather', () => {
    const { booking } = makeBooking();
    const paid = booking.totals.paidTotal;

    const result = cancelBooking(repo, booking.id, { reason: 'weather' }, ACTOR);
    assert.equal(result.ok, true);

    const cancellation = result.data!.cancellation!;
    // The guided-tour policy prefers store credit, so the money comes back as
    // credit rather than cash — but the guest is whole either way, and the
    // operator retains nothing.
    assert.equal(cancellation.refundAmount + cancellation.storeCreditAmount, paid);
    assert.equal(cancellation.feeRetained, 0);
  });

  it('records a cash refund against the original payment', () => {
    // prd_0001 runs the standard rental policy, which refunds in cash.
    const { booking } = makeBooking('prd_0001', 'rp_0001', 2);
    cancelBooking(repo, booking.id, { reason: 'weather', asStoreCredit: false }, ACTOR);

    const payment = repo.data.payments.find(
      (p) => p.bookingId === booking.id && p.intent === 'sale',
    )!;
    assert.equal(payment.refunds.length, 1);
    assert.equal(payment.state, 'refunded');
    assert.equal(payment.refunds[0].amount, booking.totals.paidTotal);
  });

  it('issues store credit instead of cash when asked', () => {
    const { booking } = makeBooking();
    const creditsBefore = repo.data.storeCredits.length;

    const result = cancelBooking(
      repo,
      booking.id,
      { reason: 'weather', asStoreCredit: true },
      ACTOR,
    );

    assert.equal(result.data!.cancellation!.refundAmount, 0);
    assert.ok(result.data!.cancellation!.storeCreditAmount > 0);
    assert.equal(repo.data.storeCredits.length, creditsBefore + 1);

    // And the guest's balance reflects it.
    const customer = repo.index.customerById.get(booking.customerId)!;
    assert.ok(customer.storeCreditBalance > 0);
  });

  it('refuses to cancel twice', () => {
    const { booking } = makeBooking();
    cancelBooking(repo, booking.id, { reason: 'guest_request' }, ACTOR);
    const second = cancelBooking(repo, booking.id, { reason: 'guest_request' }, ACTOR);
    assert.equal(second.ok, false);
  });
});

describe('rescheduleBooking', () => {
  let repo: Repository;
  beforeEach(() => {
    repo = freshRepo();
  });

  it('moves the seats from the old slot to the new one', () => {
    const slots = repo.listAvailability({
      from: dateKey(addDays(new Date().toISOString(), 10)),
      to: dateKey(addDays(new Date().toISOString(), 20)),
      productIds: ['prd_0007'],
    }).filter((s) => s.remaining > 4);

    const [first, second] = slots;
    const booking = createBooking(
      repo,
      {
        productId: 'prd_0007',
        startAt: first.startAt,
        lines: [{ ratePlanId: 'rp_0007', quantity: 2 }],
        customer: { firstName: 'Ada', lastName: 'Tester', email: 'ada@example.com' },
        source: 'online',
      },
      ACTOR,
    ).data!;

    const result = rescheduleBooking(repo, booking.id, second.startAt, ACTOR);
    assert.equal(result.ok, true, result.error);
    assert.equal(result.data!.startAt, second.startAt);
    assert.equal(result.data!.rescheduleHistory.length, 1);
    assert.equal(result.data!.rescheduleHistory[0].fromStartAt, first.startAt);
  });
});

describe('lifecycle and extras', () => {
  let repo: Repository;
  let bookingId: string;

  beforeEach(() => {
    repo = freshRepo();
    const slot = futureSlot(repo, 'prd_0007');
    bookingId = createBooking(
      repo,
      {
        productId: 'prd_0007',
        startAt: slot.startAt,
        lines: [{ ratePlanId: 'rp_0007', quantity: 2 }],
        customer: { firstName: 'Ada', lastName: 'Tester', email: 'ada@example.com' },
        source: 'online',
      },
      ACTOR,
    ).data!.id;
  });

  it('checks in and marks the gear checked out', () => {
    const result = checkInBooking(repo, bookingId, ACTOR);
    assert.equal(result.ok, true);
    assert.equal(result.data!.status, 'checked_in');
    assert.ok(result.data!.participants.every((p) => p.checkedIn));

    const assignments = repo.data.resourceAssignments.filter((a) => a.bookingId === bookingId);
    assert.ok(assignments.every((a) => a.status === 'checked_out'));
  });

  it('completes and releases the deposit hold', () => {
    checkInBooking(repo, bookingId, ACTOR);
    const result = completeBooking(repo, bookingId, ACTOR);

    assert.equal(result.data!.status, 'completed');
    const holds = repo.data.payments.filter(
      (p) => p.bookingId === bookingId && p.intent === 'deposit_hold',
    );
    assert.ok(holds.every((h) => h.releasedAt), 'holds released on completion');
  });

  it('keeps the deposit when gear comes back needing repair', () => {
    checkInBooking(repo, bookingId, ACTOR);
    completeBooking(repo, bookingId, { ...ACTOR, returnCondition: 'needs_repair' });

    const holds = repo.data.payments.filter(
      (p) => p.bookingId === bookingId && p.intent === 'deposit_hold',
    );
    assert.ok(holds.every((h) => !h.releasedAt), 'hold retained pending a damage decision');
  });

  it('charges a post-booking add-on and raises the total', () => {
    const before = repo.getBooking(bookingId)!.totals.grandTotal;
    const result = addAddOnToBooking(repo, bookingId, 'add_0001', 2, ACTOR);

    assert.equal(result.ok, true, result.error);
    assert.ok(result.data!.totals.grandTotal > before);

    const addOn = result.data!.items[0].addOns.find((a) => a.addOnId === 'add_0001')!;
    assert.equal(addOn.addedAfterBooking, true, 'flagged as an upsell for reporting');
    assert.equal(result.data!.totals.balanceDue, 0, 'charged immediately, not left owing');
  });

  it('records a tip against the booking and the staff on it', () => {
    const result = addTip(repo, bookingId, 2000, 'post_activity', ACTOR);
    assert.equal(result.ok, true);
    assert.equal(result.data!.amount, 2000);
    assert.equal(repo.getBooking(bookingId)!.totals.tipTotal, 2000);
  });

  it('signs a waiver and advances the booking waiver status', () => {
    const booking = repo.getBooking(bookingId)!;
    assert.equal(booking.waiverStatus, 'pending');

    for (const participant of booking.participants) {
      const result = signWaiver(
        repo,
        {
          bookingId,
          participantId: participant.id,
          templateId: 'wvt_0002',
          signerName: `${participant.firstName} ${participant.lastName}`,
          signatureImageUrl: 'data:image/svg+xml;utf8,<svg/>',
          answers: {},
          channel: 'portal',
        },
        { actorName: 'Guest', actorType: 'guest' },
      );
      assert.equal(result.ok, true, result.error);
    }

    assert.equal(repo.getBooking(bookingId)!.waiverStatus, 'complete');
  });

  it('refuses a second signature for the same participant', () => {
    const participant = repo.getBooking(bookingId)!.participants[0];
    const input = {
      bookingId,
      participantId: participant.id,
      templateId: 'wvt_0002',
      signerName: 'Ada Tester',
      signatureImageUrl: 'data:image/svg+xml;utf8,<svg/>',
      answers: {},
      channel: 'portal' as const,
    };

    assert.equal(signWaiver(repo, input, { actorName: 'Guest', actorType: 'guest' }).ok, true);
    assert.equal(signWaiver(repo, input, { actorName: 'Guest', actorType: 'guest' }).ok, false);
  });
});

describe('joinWaitlist', () => {
  it('appends in order and refuses a duplicate email', () => {
    const repo = freshRepo();
    const soldOut = repo.data.sessions.find((s) => s.status === 'sold_out' && s.productId === 'prd_0007');
    const input = {
      productId: 'prd_0007',
      sessionId: soldOut?.id,
      firstName: 'Ada',
      lastName: 'Tester',
      email: 'waitlist@example.com',
      partySize: 2,
    };

    const first = joinWaitlist(repo, input, { actorName: 'Guest', actorType: 'guest' });
    assert.equal(first.ok, true, first.error);

    const duplicate = joinWaitlist(repo, input, { actorName: 'Guest', actorType: 'guest' });
    assert.equal(duplicate.ok, false);
    assert.equal(duplicate.fieldErrors?.email, 'already listed');
  });
});
