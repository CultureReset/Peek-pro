import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { buildDataset } from '../../data/src/seed';
import { Repository } from '../../data/src/repository';
import {
  archiveProduct,
  createAvailabilityBlock,
  createProduct,
  deactivateRatePlan,
  updateProduct,
  upsertAddOn,
  upsertAvailabilityRule,
  upsertFee,
  upsertPolicy,
  upsertPricingSchedule,
  upsertRatePlan,
  upsertTaxRate,
} from '../../data/src/config-mutations';
import { addDays, dateKey, quoteCancellation, resolvePrice } from '../src/index';

/**
 * Configuration write-path tests.
 *
 * These assert the *invariants*, not the plumbing. A config mutation that saves
 * the wrong shape does not throw — it silently changes what every future
 * booking is charged — so the tests that matter are the ones that prove a
 * nonsensical shape is refused, and that a sane one produces the pricing the
 * operator expected when it reaches the engine.
 */

const ACTOR = { actorId: 'user_0002', actorName: 'Test Operator', actorType: 'user' as const };

function freshRepo() {
  return new Repository(buildDataset({ seed: 'config-tests' }));
}

function baseProductDraft(repo: Repository) {
  return {
    name: 'Test Paddleboard',
    headline: 'A board',
    description: '',
    status: 'draft' as const,
    bookingModel: 'duration' as const,
    capacityModel: 'per_unit' as const,
    locationIds: [repo.data.locations[0]!.id],
    defaultCapacity: 10,
    minParticipants: 1,
    maxParticipants: 6,
    minUnits: 1,
    maxUnits: 4,
    durationMinutes: 60,
    turnaroundMinutes: 15,
    cutoffMinutes: 60,
    bookingWindowDays: 90,
    policyId: repo.data.policies[0]!.id,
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

/* ------------------------------------------------------------------ *
 * Products
 * ------------------------------------------------------------------ */

describe('createProduct', () => {
  let repo: Repository;
  beforeEach(() => {
    repo = freshRepo();
  });

  it('creates a product with a unique slug', () => {
    const result = createProduct(repo, baseProductDraft(repo), ACTOR);
    assert.equal(result.ok, true);
    assert.equal(result.data!.slug, 'test-paddleboard');
    assert.ok(repo.index.productById.get(result.data!.id), 'reachable through the index');
  });

  it('disambiguates a slug that collides with an existing product', () => {
    const first = createProduct(repo, baseProductDraft(repo), ACTOR);
    const second = createProduct(repo, baseProductDraft(repo), ACTOR);
    assert.equal(first.data!.slug, 'test-paddleboard');
    assert.equal(second.data!.slug, 'test-paddleboard-2');
  });

  it('refuses a booking cutoff longer than the booking window', () => {
    const result = createProduct(
      repo,
      { ...baseProductDraft(repo), bookingWindowDays: 1, cutoffMinutes: 60 * 24 * 3 },
      ACTOR,
    );
    assert.equal(result.ok, false);
    assert.ok(result.fieldErrors?.cutoffMinutes, 'names the offending field');
  });

  it('refuses a product with no location', () => {
    const result = createProduct(repo, { ...baseProductDraft(repo), locationIds: [] }, ACTOR);
    assert.equal(result.ok, false);
    assert.ok(result.fieldErrors?.locationIds);
  });
});

describe('updateProduct', () => {
  let repo: Repository;
  beforeEach(() => {
    repo = freshRepo();
  });

  it('refuses to publish a product with no rate plan', () => {
    const created = createProduct(repo, baseProductDraft(repo), ACTOR);
    const result = updateProduct(repo, created.data!.id, { status: 'active' }, ACTOR);

    assert.equal(result.ok, false);
    assert.match(result.error!, /rate plan/i);
    assert.equal(repo.index.productById.get(created.data!.id)!.status, 'draft', 'left unpublished');
  });

  it('refuses to publish a product with no availability rule', () => {
    const created = createProduct(repo, baseProductDraft(repo), ACTOR);
    upsertRatePlan(
      repo,
      created.data!.id,
      {
        name: 'Board',
        unitType: 'unit',
        basePrice: 3000,
        minQuantity: 1,
        maxQuantity: 4,
        consumesCapacity: true,
        active: true,
      },
      ACTOR,
    );

    const result = updateProduct(repo, created.data!.id, { status: 'active' }, ACTOR);
    assert.equal(result.ok, false);
    assert.match(result.error!, /availability rule/i);
  });

  it('publishes once it is both priced and scheduled', () => {
    const created = createProduct(repo, baseProductDraft(repo), ACTOR);
    const productId = created.data!.id;

    upsertRatePlan(
      repo,
      productId,
      {
        name: 'Board',
        unitType: 'unit',
        basePrice: 3000,
        minQuantity: 1,
        maxQuantity: 4,
        consumesCapacity: true,
        active: true,
      },
      ACTOR,
    );
    upsertAvailabilityRule(
      repo,
      {
        productId,
        locationId: repo.data.locations[0]!.id,
        name: 'All season',
        startDate: dateKey(new Date().toISOString()),
        endDate: dateKey(addDays(new Date().toISOString(), 120)),
        weekdays: [0, 1, 2, 3, 4, 5, 6],
        startTimes: [],
        windowStart: '09:00',
        windowEnd: '17:00',
        intervalMinutes: 30,
        active: true,
      },
      ACTOR,
    );

    const result = updateProduct(repo, productId, { status: 'active' }, ACTOR);
    assert.equal(result.ok, true, result.error);
    assert.equal(result.data!.status, 'active');
  });

  it('records which fields actually changed in the audit entry', () => {
    const product = repo.data.products[0]!;
    updateProduct(repo, product.id, { headline: 'Brand new headline' }, ACTOR);

    const event = repo.data.auditEvents[0]!;
    assert.equal(event.entityId, product.id);
    assert.deepEqual(event.metadata!.changed, ['headline']);
  });
});

describe('archiveProduct', () => {
  it('refuses while upcoming bookings still reference the product', () => {
    const repo = freshRepo();
    const upcoming = repo.data.bookings.find(
      (booking) => booking.startAt > new Date().toISOString() && booking.status === 'confirmed',
    )!;
    const productId = upcoming.items[0]!.productId;

    const result = archiveProduct(repo, productId, ACTOR);
    assert.equal(result.ok, false);
    assert.match(result.error!, /upcoming booking/i);
  });

  it('pauses the availability rules of a product it does archive', () => {
    const repo = freshRepo();
    const created = createProduct(repo, baseProductDraft(repo), ACTOR);
    const productId = created.data!.id;

    upsertAvailabilityRule(
      repo,
      {
        productId,
        locationId: repo.data.locations[0]!.id,
        name: 'Season',
        startDate: dateKey(new Date().toISOString()),
        endDate: dateKey(addDays(new Date().toISOString(), 60)),
        weekdays: [1, 2, 3],
        startTimes: [],
        windowStart: '09:00',
        windowEnd: '17:00',
        intervalMinutes: 60,
        active: true,
      },
      ACTOR,
    );

    const result = archiveProduct(repo, productId, ACTOR);
    assert.equal(result.ok, true, result.error);
    assert.equal(result.data!.status, 'archived');

    const rules = repo.data.availabilityRules.filter((rule) => rule.productId === productId);
    assert.ok(rules.length > 0);
    assert.ok(
      rules.every((rule) => !rule.active),
      'an archived product must stop generating slots',
    );
  });
});

/* ------------------------------------------------------------------ *
 * Rate plans — the duration ladder
 * ------------------------------------------------------------------ */

describe('upsertRatePlan duration ladders', () => {
  let repo: Repository;
  let productId: string;

  beforeEach(() => {
    repo = freshRepo();
    productId = createProduct(repo, baseProductDraft(repo), ACTOR).data!.id;
  });

  const ladderPlan = (tiers: { minutes: number; price: number; label: string }[], extra = {}) => ({
    name: 'Board',
    unitType: 'unit' as const,
    basePrice: 2500,
    minQuantity: 1,
    maxQuantity: 4,
    consumesCapacity: true,
    active: true,
    durationPricing: {
      tiers,
      overageIncrementMinutes: 30,
      overagePrice: 800,
      ...extra,
    },
  });

  it('refuses a ladder where a longer rental costs less', () => {
    const result = upsertRatePlan(
      repo,
      productId,
      ladderPlan([
        { minutes: 60, price: 3000, label: '1 hour' },
        { minutes: 240, price: 2000, label: 'Half day' },
      ]),
      ACTOR,
    );

    assert.equal(result.ok, false);
    assert.match(result.fieldErrors!.tiers!, /less than the shorter/i);
  });

  it('refuses a daily cap below the longest tier, which would make that tier unreachable', () => {
    const result = upsertRatePlan(
      repo,
      productId,
      ladderPlan(
        [
          { minutes: 60, price: 2500, label: '1 hour' },
          { minutes: 480, price: 6000, label: 'Full day' },
        ],
        { dailyCap: 4000 },
      ),
      ACTOR,
    );

    assert.equal(result.ok, false);
    assert.match(result.fieldErrors!.dailyCap!, /below the/i);
  });

  it('refuses two tiers at the same duration', () => {
    const result = upsertRatePlan(
      repo,
      productId,
      ladderPlan([
        { minutes: 60, price: 2500, label: '1 hour' },
        { minutes: 60, price: 3000, label: 'Also 1 hour' },
      ]),
      ACTOR,
    );

    assert.equal(result.ok, false);
    assert.match(result.fieldErrors!.tiers!, /same duration/i);
  });

  it('refuses a multi-day discount starting on day 1', () => {
    const result = upsertRatePlan(
      repo,
      productId,
      ladderPlan([{ minutes: 60, price: 2500, label: '1 hour' }], {
        multiDayDiscountBps: 1500,
        multiDayDiscountFromDay: 1,
      }),
      ACTOR,
    );

    assert.equal(result.ok, false);
    assert.ok(result.fieldErrors!.multiDayDiscountFromDay);
  });

  /**
   * The point of the whole layer: a ladder that passes validation prices the
   * way the operator described it when the real engine reads it.
   */
  it('produces a monotonic price curve the pricing engine agrees with', () => {
    const saved = upsertRatePlan(
      repo,
      productId,
      ladderPlan(
        [
          { minutes: 60, price: 2500, label: '1 hour' },
          { minutes: 240, price: 5000, label: 'Half day' },
          { minutes: 480, price: 6500, label: 'Full day' },
        ],
        { dailyCap: 7000 },
      ),
      ACTOR,
    );
    assert.equal(saved.ok, true, saved.error);

    const product = repo.index.productById.get(productId)!;
    const start = new Date('2026-06-15T09:00:00.000Z');

    const prices = [60, 120, 240, 480].map((minutes) =>
      resolvePrice(saved.data!, product, [], {
        now: start.toISOString(),
        startAt: start.toISOString(),
        endAt: new Date(start.getTime() + minutes * 60_000).toISOString(),
        partySize: 1,
      }).unitPrice,
    );

    for (let i = 1; i < prices.length; i += 1) {
      assert.ok(
        prices[i]! >= prices[i - 1]!,
        `price fell from ${prices[i - 1]} to ${prices[i]} as duration increased`,
      );
    }
    assert.equal(prices[0], 2500, 'the one-hour tier is charged exactly');
    assert.ok(prices[3]! <= 7000, 'the daily cap holds');
  });

  it('blocks a cost above price once, then saves when confirmed', () => {
    const draft = {
      name: 'Loss leader',
      unitType: 'unit' as const,
      basePrice: 1000,
      cost: 1500,
      minQuantity: 1,
      maxQuantity: 4,
      consumesCapacity: true,
      active: true,
    };

    const first = upsertRatePlan(repo, productId, draft, ACTOR);
    assert.equal(first.ok, false);
    assert.ok(first.fieldErrors!.cost);

    const second = upsertRatePlan(repo, productId, draft, ACTOR, { confirmed: true });
    assert.equal(second.ok, true, second.error);
  });
});

describe('deactivateRatePlan', () => {
  it('refuses to remove the only active rate from a live product', () => {
    const repo = freshRepo();
    const liveProduct = repo.data.products.find((product) => product.status === 'active')!;
    const plans = repo.index.ratePlansByProduct.get(liveProduct.id)!.filter((plan) => plan.active);

    // Strip it down to a single active rate, then try to remove that one too.
    for (const plan of plans.slice(1)) {
      deactivateRatePlan(repo, plan.id, ACTOR);
    }

    const result = deactivateRatePlan(repo, plans[0]!.id, ACTOR);
    assert.equal(result.ok, false);
    assert.match(result.error!, /only active rate/i);
    assert.equal(repo.index.ratePlanById.get(plans[0]!.id)!.active, true);
  });
});

/* ------------------------------------------------------------------ *
 * Policies
 * ------------------------------------------------------------------ */

describe('upsertPolicy', () => {
  let repo: Repository;
  beforeEach(() => {
    repo = freshRepo();
  });

  const policyDraft = (cancellationWindows: unknown[]) => ({
    name: 'Test policy',
    description: '',
    cancellationWindows: cancellationWindows as never,
    rescheduleWindows: [{ hoursBefore: 24, refundPercent: 100, fee: 0, label: 'Early' }],
    allowSelfReschedule: true,
    rescheduleFee: 0,
    preferStoreCredit: false,
    storeCreditExpiryDays: 365,
    isDefault: false,
  });

  it('refuses a policy that refunds more the later you cancel', () => {
    const result = upsertPolicy(
      repo,
      policyDraft([
        { hoursBefore: 48, refundPercent: 50, fee: 0, label: 'Early' },
        { hoursBefore: 2, refundPercent: 100, fee: 0, label: 'Late' },
      ]),
      ACTOR,
    );

    assert.equal(result.ok, false);
    assert.match(result.fieldErrors!.cancellationWindows!, /must not pay better/i);
  });

  it('refuses a refund percentage outside 0–100', () => {
    const result = upsertPolicy(
      repo,
      policyDraft([{ hoursBefore: 48, refundPercent: 150, fee: 0, label: 'Generous' }]),
      ACTOR,
    );
    assert.equal(result.ok, false);
  });

  it('stores windows sorted widest-first so the quoting engine never has to', () => {
    const result = upsertPolicy(
      repo,
      policyDraft([
        { hoursBefore: 0, refundPercent: 0, fee: 0, label: 'Too late' },
        { hoursBefore: 48, refundPercent: 100, fee: 0, label: 'Early' },
        { hoursBefore: 24, refundPercent: 50, fee: 0, label: 'Mid' },
      ]),
      ACTOR,
    );

    assert.equal(result.ok, true, result.error);
    assert.deepEqual(
      result.data!.cancellationWindows.map((window) => window.hoursBefore),
      [48, 24, 0],
    );
  });

  /** A saved policy has to produce a monotonic refund curve at quote time. */
  it('quotes a decreasing refund as the start time approaches', () => {
    const saved = upsertPolicy(
      repo,
      policyDraft([
        { hoursBefore: 48, refundPercent: 100, fee: 0, label: 'Early' },
        { hoursBefore: 24, refundPercent: 50, fee: 0, label: 'Mid' },
        { hoursBefore: 0, refundPercent: 0, fee: 0, label: 'Late' },
      ]),
      ACTOR,
    );
    assert.equal(saved.ok, true, saved.error);

    const now = new Date('2026-06-01T12:00:00.000Z');
    const refunds = [72, 36, 6].map((hours) => {
      const booking = {
        startAt: new Date(now.getTime() + hours * 3_600_000).toISOString(),
        totals: { grandTotal: 20_000, paidTotal: 20_000, refundedTotal: 0 },
      };
      return quoteCancellation(booking as never, saved.data!, now.toISOString()).refundAmount;
    });

    assert.deepEqual(refunds, [20_000, 10_000, 0]);
  });

  it('keeps exactly one default policy', () => {
    const before = repo.data.policies.filter((policy) => policy.isDefault);
    assert.equal(before.length, 1);

    const result = upsertPolicy(
      repo,
      { ...policyDraft([{ hoursBefore: 0, refundPercent: 0, fee: 0, label: 'None' }]), isDefault: true },
      ACTOR,
    );

    assert.equal(result.ok, true, result.error);
    const defaults = repo.data.policies.filter((policy) => policy.isDefault);
    assert.equal(defaults.length, 1);
    assert.equal(defaults[0]!.id, result.data!.id);
  });
});

/* ------------------------------------------------------------------ *
 * Availability
 * ------------------------------------------------------------------ */

describe('upsertAvailabilityRule', () => {
  let repo: Repository;
  beforeEach(() => {
    repo = freshRepo();
  });

  const ruleDraft = (productId: string, overrides = {}) => ({
    productId,
    locationId: repo.data.locations[0]!.id,
    name: 'Season',
    startDate: dateKey(new Date().toISOString()),
    endDate: dateKey(addDays(new Date().toISOString(), 90)),
    weekdays: [1, 2, 3, 4, 5] as never,
    startTimes: ['09:00', '13:00'],
    windowStart: '09:00',
    windowEnd: '17:00',
    intervalMinutes: 30,
    active: true,
    ...overrides,
  });

  it('refuses a season that ends before it starts', () => {
    const productId = repo.data.products[0]!.id;
    const result = upsertAvailabilityRule(
      repo,
      ruleDraft(productId, {
        startDate: dateKey(addDays(new Date().toISOString(), 30)),
        endDate: dateKey(new Date().toISOString()),
      }),
      ACTOR,
    );

    assert.equal(result.ok, false);
    assert.ok(result.fieldErrors?.endDate);
  });

  it('refuses a timeslot product with no departure times', () => {
    const timeslot = repo.data.products.find((product) => product.bookingModel === 'timeslot')!;
    const result = upsertAvailabilityRule(repo, ruleDraft(timeslot.id, { startTimes: [] }), ACTOR);

    assert.equal(result.ok, false);
    assert.ok(result.fieldErrors?.startTimes);
  });

  it('refuses duplicate departure times', () => {
    const timeslot = repo.data.products.find((product) => product.bookingModel === 'timeslot')!;
    const result = upsertAvailabilityRule(
      repo,
      ruleDraft(timeslot.id, { startTimes: ['09:00', '09:00'] }),
      ACTOR,
    );

    assert.equal(result.ok, false);
    assert.match(result.fieldErrors!.startTimes!, /same time/i);
  });

  it('refuses a duration product whose window closes before it opens', () => {
    const duration = repo.data.products.find((product) => product.bookingModel === 'duration')!;
    const result = upsertAvailabilityRule(
      repo,
      ruleDraft(duration.id, { windowStart: '17:00', windowEnd: '09:00' }),
      ACTOR,
    );

    assert.equal(result.ok, false);
    assert.ok(result.fieldErrors?.windowEnd);
  });

  it('refuses a rule with no weekdays', () => {
    const result = upsertAvailabilityRule(
      repo,
      ruleDraft(repo.data.products[0]!.id, { weekdays: [] }),
      ACTOR,
    );
    assert.equal(result.ok, false);
    assert.ok(result.fieldErrors?.weekdays);
  });
});

describe('createAvailabilityBlock', () => {
  it('refuses to block a window that already has bookings in it', () => {
    const repo = freshRepo();
    const booking = repo.data.bookings.find(
      (entry) => entry.status === 'confirmed' && entry.startAt > new Date().toISOString(),
    )!;

    const result = createAvailabilityBlock(
      repo,
      {
        productId: booking.items[0]!.productId,
        resourceIds: [],
        startAt: booking.startAt,
        endAt: booking.endAt,
        reason: 'Private hire',
      },
      ACTOR,
    );

    assert.equal(result.ok, false);
    assert.match(result.error!, /already sits inside/i);
  });

  it('refuses a block that ends before it starts', () => {
    const repo = freshRepo();
    const start = addDays(new Date().toISOString(), 40);
    const result = createAvailabilityBlock(
      repo,
      {
        resourceIds: [],
        startAt: start,
        endAt: addDays(start, -1),
        reason: 'Maintenance',
      },
      ACTOR,
    );

    assert.equal(result.ok, false);
    assert.ok(result.fieldErrors?.endAt);
  });
});

/* ------------------------------------------------------------------ *
 * Taxes, fees and schedules
 * ------------------------------------------------------------------ */

describe('upsertTaxRate', () => {
  let repo: Repository;
  beforeEach(() => {
    repo = freshRepo();
  });

  it('refuses a rate above 100%', () => {
    const result = upsertTaxRate(
      repo,
      { name: 'Absurd', rateBps: 15_000, inclusive: false, appliesTo: ['base'], locationIds: [], active: true },
      ACTOR,
    );
    assert.equal(result.ok, false);
    assert.ok(result.fieldErrors?.rateBps);
  });

  it('refuses to tax security deposits, which are holds rather than revenue', () => {
    const result = upsertTaxRate(
      repo,
      {
        name: 'Deposit tax',
        rateBps: 875,
        inclusive: false,
        appliesTo: ['base', 'deposits'],
        locationIds: [],
        active: true,
      },
      ACTOR,
    );

    assert.equal(result.ok, false);
    assert.match(result.fieldErrors!.appliesTo!, /refundable holds/i);
  });
});

describe('upsertFee', () => {
  it('attaches an active fee to every product when no products are named', () => {
    const repo = freshRepo();
    const result = upsertFee(
      repo,
      {
        name: 'Universal service fee',
        kind: 'service',
        calculation: 'percent',
        value: 500,
        payer: 'guest',
        taxable: true,
        productIds: [],
        optional: false,
        active: true,
      },
      ACTOR,
    );

    assert.equal(result.ok, true, result.error);
    assert.ok(
      repo.data.products.every((product) => product.feeIds.includes(result.data!.id)),
      'every product carries the fee',
    );
  });

  it('detaches the fee from every product when it is deactivated', () => {
    const repo = freshRepo();
    const created = upsertFee(
      repo,
      {
        name: 'Temporary fee',
        kind: 'custom',
        calculation: 'flat',
        value: 300,
        payer: 'guest',
        taxable: false,
        productIds: [],
        optional: false,
        active: true,
      },
      ACTOR,
    );

    upsertFee(
      repo,
      {
        id: created.data!.id,
        name: 'Temporary fee',
        kind: 'custom',
        calculation: 'flat',
        value: 300,
        payer: 'guest',
        taxable: false,
        productIds: [],
        optional: false,
        active: false,
      },
      ACTOR,
    );

    assert.ok(
      repo.data.products.every((product) => !product.feeIds.includes(created.data!.id)),
      'a deactivated fee stops being charged',
    );
  });

  it('refuses a percentage fee above 100%', () => {
    const repo = freshRepo();
    const result = upsertFee(
      repo,
      {
        name: 'Bad fee',
        kind: 'service',
        calculation: 'percent',
        value: 12_000,
        payer: 'guest',
        taxable: true,
        productIds: [],
        optional: false,
        active: true,
      },
      ACTOR,
    );

    assert.equal(result.ok, false);
    assert.ok(result.fieldErrors?.value);
  });
});

describe('upsertPricingSchedule', () => {
  let repo: Repository;
  beforeEach(() => {
    repo = freshRepo();
  });

  const rule = (overrides = {}) => ({
    id: 'rule_test',
    name: 'Weekend uplift',
    adjustment: { mode: 'increase_percent' as const, value: 1500 },
    dateRanges: [],
    weekdays: [],
    timeRanges: [],
    ratePlanIds: [],
    stackable: true,
    priority: 10,
    ...overrides,
  });

  it('refuses two stackable rules sharing a priority, whose order would be arbitrary', () => {
    const result = upsertPricingSchedule(
      repo,
      {
        name: 'Ambiguous',
        productIds: [repo.data.products[0]!.id],
        rules: [rule(), rule({ id: 'rule_test_2', name: 'Holiday uplift' })] as never,
        priority: 5,
        active: true,
      },
      ACTOR,
    );

    assert.equal(result.ok, false);
    assert.match(result.fieldErrors!.rules!, /share a priority/i);
  });

  it('refuses a rule that would make the product free', () => {
    const result = upsertPricingSchedule(
      repo,
      {
        name: 'Free for all',
        productIds: [repo.data.products[0]!.id],
        rules: [rule({ adjustment: { mode: 'decrease_percent', value: 10_000 } })] as never,
        priority: 5,
        active: true,
      },
      ACTOR,
    );

    assert.equal(result.ok, false);
    assert.match(result.fieldErrors!.rules!, /free/i);
  });

  it('refuses an inverted date range', () => {
    const result = upsertPricingSchedule(
      repo,
      {
        name: 'Backwards season',
        productIds: [repo.data.products[0]!.id],
        rules: [rule({ dateRanges: [{ start: '2026-09-01', end: '2026-06-01' }] })] as never,
        priority: 5,
        active: true,
      },
      ACTOR,
    );

    assert.equal(result.ok, false);
    assert.match(result.fieldErrors!.rules!, /ends before it starts/i);
  });

  it('accepts a well-formed schedule and attaches it to the named products', () => {
    const productId = repo.data.products[0]!.id;
    const result = upsertPricingSchedule(
      repo,
      {
        name: 'Peak summer',
        productIds: [productId],
        rules: [rule(), rule({ id: 'rule_test_2', name: 'Late booking', priority: 20 })] as never,
        priority: 5,
        active: true,
      },
      ACTOR,
    );

    assert.equal(result.ok, true, result.error);
    assert.ok(result.data!.productIds.includes(productId));
  });
});

/* ------------------------------------------------------------------ *
 * Add-ons
 * ------------------------------------------------------------------ */

describe('upsertAddOn', () => {
  it('reconciles product attachment in both directions', () => {
    const repo = freshRepo();
    const [first, second] = repo.data.products;

    const created = upsertAddOn(
      repo,
      {
        name: 'Dry bag',
        description: '',
        price: 800,
        pricingBasis: 'per_booking',
        taxable: true,
        upsellAfterBooking: true,
        required: false,
        maxQuantity: 2,
        active: true,
        productIds: [first!.id, second!.id],
      },
      ACTOR,
    );
    assert.equal(created.ok, true, created.error);
    assert.ok(repo.index.productById.get(first!.id)!.addOnIds.includes(created.data!.id));
    assert.ok(repo.index.productById.get(second!.id)!.addOnIds.includes(created.data!.id));

    // Narrowing the attachment has to detach the one that was dropped.
    upsertAddOn(
      repo,
      {
        id: created.data!.id,
        name: 'Dry bag',
        description: '',
        price: 800,
        pricingBasis: 'per_booking',
        taxable: true,
        upsellAfterBooking: true,
        required: false,
        maxQuantity: 2,
        active: true,
        productIds: [first!.id],
      },
      ACTOR,
    );

    assert.ok(repo.index.productById.get(first!.id)!.addOnIds.includes(created.data!.id));
    assert.ok(!repo.index.productById.get(second!.id)!.addOnIds.includes(created.data!.id));
  });
});
