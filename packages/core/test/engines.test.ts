import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  addMinutes,
  allocate,
  availableActions,
  billableDays,
  computeTotals,
  discountAmount,
  expandAvailability,
  formatMoney,
  money,
  planAssignment,
  priceForDuration,
  quoteCancellation,
  rankStaff,
  recommendPrice,
  resolvePrice,
  resourceAvailability,
  startTimesForRule,
} from '../src/index';
import type {
  AvailabilityRule,
  Booking,
  BookingItem,
  DurationPricing,
  Fee,
  Policy,
  PricingSchedule,
  Product,
  RatePlan,
  Resource,
  ResourceType,
  StaffMember,
  TaxRate,
} from '../src/index';

/* ------------------------------------------------------------------ *
 * Fixtures
 * ------------------------------------------------------------------ */

const DURATION_PRICING: DurationPricing = {
  tiers: [
    { minutes: 60, price: 1500, label: '1 hour' },
    { minutes: 120, price: 2500, label: '2 hours' },
    { minutes: 240, price: 3500, label: '4 hours' },
  ],
  overageIncrementMinutes: 30,
  overagePrice: 800,
  dailyCap: 4500,
  multiDayDiscountBps: 2000,
  multiDayDiscountFromDay: 3,
};

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'prd_test',
    orgId: 'org_test',
    name: 'Test Rental',
    slug: 'test-rental',
    headline: '',
    description: '',
    status: 'active',
    bookingModel: 'duration',
    capacityModel: 'per_unit',
    locationIds: ['loc_1'],
    images: [],
    defaultCapacity: 10,
    minParticipants: 1,
    maxParticipants: 10,
    minUnits: 1,
    maxUnits: 10,
    durationMinutes: 60,
    turnaroundMinutes: 15,
    cutoffMinutes: 0,
    bookingWindowDays: 90,
    ratePlanIds: ['rp_test'],
    addOnIds: [],
    feeIds: [],
    policyId: 'pol_test',
    resourceRequirements: [],
    whatsIncluded: [],
    whatToBring: [],
    requirements: [],
    channelsEnabled: false,
    dynamicPricingEnabled: false,
    waitlistEnabled: false,
    tippingEnabled: false,
    sortOrder: 1,
    tags: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeRatePlan(overrides: Partial<RatePlan> = {}): RatePlan {
  return {
    id: 'rp_test',
    orgId: 'org_test',
    productId: 'prd_test',
    name: 'Standard',
    unitType: 'unit',
    basePrice: 1500,
    minQuantity: 1,
    maxQuantity: 10,
    consumesCapacity: true,
    sortOrder: 1,
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

/* ------------------------------------------------------------------ *
 * Money
 * ------------------------------------------------------------------ */

describe('money', () => {
  it('allocates without losing or inventing cents', () => {
    const parts = allocate(money(1000), [1, 1, 1]);
    assert.equal(parts.reduce((sum, p) => sum + p.amount, 0), 1000);
    assert.deepEqual(parts.map((p) => p.amount).sort(), [333, 333, 334]);
  });

  it('allocates proportionally to weights', () => {
    const parts = allocate(money(10_000), [3, 1]);
    assert.deepEqual(parts.map((p) => p.amount), [7500, 2500]);
  });

  it('returns zeroes when every weight is zero', () => {
    const parts = allocate(money(500), [0, 0]);
    assert.deepEqual(parts.map((p) => p.amount), [0, 0]);
  });

  it('formats whole amounts compactly when asked', () => {
    assert.equal(formatMoney(4500, 'USD', { compactWhole: true }), '$45');
    assert.equal(formatMoney(4550, 'USD', { compactWhole: true }), '$45.50');
  });
});

/* ------------------------------------------------------------------ *
 * Duration pricing — the core of rental economics
 * ------------------------------------------------------------------ */

describe('priceForDuration', () => {
  const start = '2026-07-04T10:00:00.000Z';

  it('uses the exact tier when the duration matches', () => {
    assert.equal(priceForDuration(DURATION_PRICING, start, addMinutes(start, 120)), 2500);
  });

  it('rounds up to the next tier for an in-between duration', () => {
    assert.equal(priceForDuration(DURATION_PRICING, start, addMinutes(start, 90)), 2500);
  });

  it('charges overage increments past the last tier, capped at the day rate', () => {
    // 300 minutes = last tier (240) + 2 increments of 30 = 3500 + 1600 = 5100,
    // which exceeds the 4500 daily cap.
    assert.equal(priceForDuration(DURATION_PRICING, start, addMinutes(start, 300)), 4500);
  });

  it('never exceeds the daily cap for a single day', () => {
    assert.equal(priceForDuration(DURATION_PRICING, start, addMinutes(start, 600)), 4500);
  });

  it('applies the multi-day discount from the configured day onwards', () => {
    // 4 days: days 1-2 at 4500, days 3-4 at 4500 less 20% = 3600 each.
    const price = priceForDuration(DURATION_PRICING, start, addMinutes(start, 4 * 24 * 60));
    assert.equal(price, 4500 * 2 + 3600 * 2);
  });

  it('counts billable days inclusively with a floor of one', () => {
    assert.equal(billableDays(start, addMinutes(start, 30)), 1);
    assert.equal(billableDays(start, addMinutes(start, 24 * 60)), 1);
    assert.equal(billableDays(start, addMinutes(start, 24 * 60 + 1)), 2);
  });
});

/* ------------------------------------------------------------------ *
 * Pricing rules
 * ------------------------------------------------------------------ */

describe('resolvePrice', () => {
  const product = makeProduct({ bookingModel: 'timeslot' });
  const plan = makeRatePlan({ unitType: 'person', basePrice: 10_000 });

  const schedule: PricingSchedule = {
    id: 'psc_1',
    orgId: 'org_test',
    name: 'Weekend',
    productIds: [],
    priority: 10,
    active: true,
    rules: [
      {
        id: 'pr_weekend',
        name: 'Weekend premium',
        adjustment: { mode: 'increase_percent', value: 1000 },
        dateRanges: [],
        weekdays: [6],
        timeRanges: [],
        ratePlanIds: [],
        stackable: true,
        priority: 10,
      },
      {
        id: 'pr_group',
        name: 'Group discount',
        adjustment: { mode: 'decrease_percent', value: 1000 },
        dateRanges: [],
        weekdays: [],
        timeRanges: [],
        ratePlanIds: [],
        minPartySize: 6,
        stackable: true,
        priority: 20,
      },
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  // 2026-07-04 is a Saturday.
  const saturday = '2026-07-04T10:00:00.000Z';
  const tuesday = '2026-06-30T10:00:00.000Z';

  it('leaves the price alone when no rule matches', () => {
    const result = resolvePrice(plan, product, [schedule], {
      now: '2026-06-01T00:00:00.000Z',
      startAt: tuesday,
      endAt: addMinutes(tuesday, 60),
      partySize: 2,
    });
    assert.equal(result.unitPrice, 10_000);
    assert.equal(result.adjustments.length, 0);
  });

  it('applies a weekday rule and records the adjustment', () => {
    const result = resolvePrice(plan, product, [schedule], {
      now: '2026-06-01T00:00:00.000Z',
      startAt: saturday,
      endAt: addMinutes(saturday, 60),
      partySize: 2,
    });
    assert.equal(result.unitPrice, 11_000);
    assert.equal(result.adjustments.length, 1);
    assert.equal(result.adjustments[0].label, 'Weekend premium');
    assert.equal(result.adjustments[0].deltaPerUnit, 1000);
  });

  it('stacks rules in priority order', () => {
    const result = resolvePrice(plan, product, [schedule], {
      now: '2026-06-01T00:00:00.000Z',
      startAt: saturday,
      endAt: addMinutes(saturday, 60),
      partySize: 8,
    });
    // 10000 → +10% = 11000 → −10% = 9900
    assert.equal(result.unitPrice, 9900);
    assert.equal(result.adjustments.length, 2);
  });

  it('applies the dynamic pricing delta last', () => {
    const result = resolvePrice(plan, product, [], {
      now: '2026-06-01T00:00:00.000Z',
      startAt: saturday,
      endAt: addMinutes(saturday, 60),
      partySize: 2,
      dynamicDeltaBps: 500,
    });
    assert.equal(result.unitPrice, 10_500);
    assert.equal(result.adjustments[0].source, 'dynamic_pricing');
  });

  it('never returns a negative price', () => {
    const heavyDiscount: PricingSchedule = {
      ...schedule,
      id: 'psc_2',
      rules: [
        {
          id: 'pr_free',
          name: 'Impossible discount',
          adjustment: { mode: 'decrease_flat', value: 99_999 },
          dateRanges: [],
          weekdays: [],
          timeRanges: [],
          ratePlanIds: [],
          stackable: false,
          priority: 1,
        },
      ],
    };
    const result = resolvePrice(plan, product, [heavyDiscount], {
      now: '2026-06-01T00:00:00.000Z',
      startAt: saturday,
      endAt: addMinutes(saturday, 60),
      partySize: 1,
    });
    assert.equal(result.unitPrice, 0);
  });
});

/* ------------------------------------------------------------------ *
 * Totals
 * ------------------------------------------------------------------ */

describe('computeTotals', () => {
  const product = makeProduct({
    securityDeposit: {
      amount: 15_000,
      method: 'hold',
      autoReleaseHours: 24,
      description: 'Refundable hold',
    },
  });

  const item: BookingItem = {
    id: 'bit_1',
    productId: product.id,
    productName: product.name,
    startAt: '2026-07-04T10:00:00.000Z',
    endAt: '2026-07-04T12:00:00.000Z',
    durationMinutes: 120,
    lines: [
      {
        id: 'bl_1',
        ratePlanId: 'rp_test',
        ratePlanName: 'Standard',
        unitType: 'unit',
        quantity: 2,
        listUnitPrice: 5000,
        unitPrice: 5000,
        priceAdjustments: [],
        total: 10_000,
      },
    ],
    addOns: [
      {
        id: 'bao_1',
        addOnId: 'add_1',
        name: 'Wetsuit',
        quantity: 2,
        unitPrice: 1500,
        total: 3000,
        addedAfterBooking: false,
      },
    ],
    assignedResourceIds: [],
    assignedStaffIds: [],
    subtotal: 10_000,
    status: 'active',
  };

  const fees: Fee[] = [
    {
      id: 'fee_service',
      orgId: 'org_test',
      name: 'Booking fee',
      kind: 'service',
      calculation: 'percent',
      value: 500,
      payer: 'guest',
      taxable: false,
      productIds: [],
      optional: false,
      active: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  const taxes: TaxRate[] = [
    {
      id: 'tax_1',
      orgId: 'org_test',
      name: 'Sales tax',
      rateBps: 1000,
      inclusive: false,
      appliesTo: ['base', 'addons'],
      locationIds: [],
      active: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  const products = new Map([[product.id, product]]);

  it('builds the total in the documented order', () => {
    const totals = computeTotals({ items: [item], products, fees, taxRates: taxes });

    assert.equal(totals.subtotal, 10_000);
    assert.equal(totals.addOnsTotal, 3000);
    // 5% of (10000 + 3000)
    assert.equal(totals.feesTotal, 650);
    // 10% of (10000 + 3000)
    assert.equal(totals.taxTotal, 1300);
    assert.equal(totals.grandTotal, 10_000 + 3000 + 650 + 1300);
  });

  it('keeps the security deposit out of the total', () => {
    const totals = computeTotals({ items: [item], products, fees, taxRates: taxes });
    // Two units × $150 hold.
    assert.equal(totals.depositTotal, 30_000);
    assert.ok(totals.grandTotal < totals.depositTotal);
  });

  it('reports inclusive tax without adding it again', () => {
    const inclusive: TaxRate[] = [{ ...taxes[0], id: 'tax_inc', inclusive: true }];
    const totals = computeTotals({ items: [item], products, fees, taxRates: inclusive });

    assert.ok(totals.taxTotal > 0, 'inclusive tax is still reported');
    // Grand total is subtotal + add-ons + fee only — the tax was already inside.
    assert.equal(totals.grandTotal, 10_000 + 3000 + 650);
  });

  it('excludes cancelled items', () => {
    const cancelled: BookingItem = { ...item, id: 'bit_2', status: 'cancelled' };
    const totals = computeTotals({ items: [item, cancelled], products, fees, taxRates: taxes });
    assert.equal(totals.subtotal, 10_000);
  });

  it('applies a percentage promo capped at its maximum', () => {
    const totals = computeTotals({
      items: [item],
      products,
      fees: [],
      taxRates: [],
      promo: {
        id: 'pmo_1',
        orgId: 'org_test',
        code: 'SAVE',
        name: 'Save',
        discount: { kind: 'percent', value: 5000, maxDiscount: 2000 },
        productIds: [],
        redemptionCount: 0,
        sources: [],
        visibility: 'public',
        stackable: false,
        active: true,
        revenueGenerated: 0,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    });
    // 50% of 13000 is 6500, capped at 2000.
    assert.equal(totals.discountTotal, 2000);
    assert.equal(totals.grandTotal, 11_000);
  });

  it('never discounts more than the discountable base', () => {
    assert.equal(discountAmount({ kind: 'fixed', value: 99_999 }, 5000, 1), 5000);
  });
});

/* ------------------------------------------------------------------ *
 * Availability
 * ------------------------------------------------------------------ */

describe('availability', () => {
  const product = makeProduct({ bookingModel: 'timeslot', durationMinutes: 120, defaultCapacity: 12 });

  const rule: AvailabilityRule = {
    id: 'avr_1',
    orgId: 'org_test',
    productId: product.id,
    locationId: 'loc_1',
    name: 'Departures',
    startDate: '2026-07-01',
    endDate: '2026-07-07',
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    startTimes: ['09:00', '14:00'],
    active: true,
    priority: 100,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  it('expands one slot per start time per day', () => {
    const slots = expandAvailability({
      product,
      rules: [rule],
      persistedSessions: [],
      blocks: [],
      from: '2026-07-01',
      to: '2026-07-03',
    });
    assert.equal(slots.length, 6);
    assert.equal(slots[0].startAt, '2026-07-01T09:00:00.000Z');
    assert.equal(slots[0].capacity, 12);
    assert.equal(slots[0].remaining, 12);
  });

  it('merges persisted booked counts over generated defaults', () => {
    const [generated] = expandAvailability({
      product,
      rules: [rule],
      persistedSessions: [],
      blocks: [],
      from: '2026-07-01',
      to: '2026-07-01',
    });

    const slots = expandAvailability({
      product,
      rules: [rule],
      persistedSessions: [
        {
          id: generated.id,
          orgId: 'org_test',
          productId: product.id,
          locationId: 'loc_1',
          startAt: generated.startAt,
          endAt: generated.endAt,
          capacity: 8,
          booked: 8,
          held: 0,
          status: 'scheduled',
          assignedStaffIds: [],
          assignedResourceIds: [],
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      blocks: [],
      from: '2026-07-01',
      to: '2026-07-01',
    });

    const merged = slots.find((slot) => slot.id === generated.id)!;
    assert.equal(merged.capacity, 8);
    assert.equal(merged.remaining, 0);
    assert.equal(merged.status, 'sold_out');
    assert.equal(merged.persisted, true);
  });

  it('marks slots covered by a block', () => {
    const slots = expandAvailability({
      product,
      rules: [rule],
      persistedSessions: [],
      blocks: [
        {
          id: 'blk_1',
          orgId: 'org_test',
          resourceIds: [],
          startAt: '2026-07-02T00:00:00.000Z',
          endAt: '2026-07-03T00:00:00.000Z',
          reason: 'Storm',
          createdByUserId: 'user_1',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      from: '2026-07-02',
      to: '2026-07-02',
    });
    assert.ok(slots.every((slot) => slot.status === 'blocked'));
  });

  it('generates a rolling grid for duration products', () => {
    const durationProduct = makeProduct({ bookingModel: 'duration', durationMinutes: 60 });
    const times = startTimesForRule(
      { ...rule, startTimes: [], windowStart: '09:00', windowEnd: '12:00', intervalMinutes: 60 },
      durationProduct,
    );
    // 09:00, 10:00, 11:00 — the last start must leave room for the full hour.
    assert.deepEqual(times, ['09:00', '10:00', '11:00']);
  });

  it('always offers the opening time even when the window is too narrow', () => {
    const longProduct = makeProduct({ bookingModel: 'duration', durationMinutes: 600 });
    const times = startTimesForRule(
      { ...rule, startTimes: [], windowStart: '09:00', windowEnd: '12:00', intervalMinutes: 60 },
      longProduct,
    );
    assert.deepEqual(times, ['09:00']);
  });
});

/* ------------------------------------------------------------------ *
 * Resource availability and assignment
 * ------------------------------------------------------------------ */

describe('resources', () => {
  const resourceType: ResourceType = {
    id: 'rt_1',
    orgId: 'org_test',
    name: 'Kayaks',
    kind: 'watercraft',
    locationIds: ['loc_1'],
    totalUnits: 3,
    turnaroundMinutes: 30,
    trackIndividualUnits: true,
    tags: [],
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  const makeResource = (id: string, overrides: Partial<Resource> = {}): Resource => ({
    id,
    orgId: 'org_test',
    resourceTypeId: 'rt_1',
    locationId: 'loc_1',
    name: id,
    code: id.toUpperCase(),
    status: 'available',
    condition: 'good',
    tags: [],
    attributes: {},
    totalBookings: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  });

  const resources = [
    makeResource('res_1'),
    makeResource('res_2', { tags: ['tandem'] }),
    makeResource('res_3', { status: 'maintenance' }),
  ];

  const start = '2026-07-04T10:00:00.000Z';
  const end = '2026-07-04T12:00:00.000Z';

  it('excludes units that are not available', () => {
    const result = resourceAvailability({
      resourceType,
      resources,
      assignments: [],
      maintenance: [],
      blocks: [],
      startAt: start,
      endAt: end,
    });
    assert.equal(result.totalUnits, 3);
    assert.equal(result.availableUnits, 2);
  });

  it('respects the turnaround buffer when checking overlap', () => {
    // A booking ending at 12:00 keeps its unit until 12:30 for cleaning, so a
    // 12:15 start must not be given the same unit.
    const result = resourceAvailability({
      resourceType,
      resources: [resources[0]],
      assignments: [
        {
          id: 'asg_1',
          orgId: 'org_test',
          resourceId: 'res_1',
          resourceTypeId: 'rt_1',
          startAt: '2026-07-04T08:00:00.000Z',
          endAt: '2026-07-04T12:30:00.000Z',
          source: 'auto',
          status: 'reserved',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      maintenance: [],
      blocks: [],
      startAt: '2026-07-04T12:15:00.000Z',
      endAt: '2026-07-04T13:00:00.000Z',
    });
    assert.equal(result.availableUnits, 0);
    assert.equal(result.unavailable[0].reason, 'assigned');
  });

  it('ignores the booking’s own assignments when re-checking it', () => {
    const result = resourceAvailability({
      resourceType,
      resources: [resources[0]],
      assignments: [
        {
          id: 'asg_1',
          orgId: 'org_test',
          resourceId: 'res_1',
          resourceTypeId: 'rt_1',
          bookingId: 'bkg_1',
          startAt: start,
          endAt: end,
          source: 'auto',
          status: 'reserved',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      maintenance: [],
      blocks: [],
      startAt: start,
      endAt: end,
      excludeBookingId: 'bkg_1',
    });
    assert.equal(result.availableUnits, 1);
  });

  it('reports a shortfall rather than over-assigning', () => {
    const product = makeProduct({
      resourceRequirements: [
        { resourceTypeId: 'rt_1', quantityPer: 1, basis: 'per_unit', required: true },
      ],
    });

    const plan = planAssignment(
      {
        bookingId: 'bkg_1',
        bookingItemId: 'bit_1',
        startAt: start,
        endAt: end,
        participantCount: 5,
        unitCount: 5,
      },
      {
        product,
        resourceTypes: new Map([['rt_1', resourceType]]),
        resources,
        assignments: [],
        maintenance: [],
        blocks: [],
      },
    );

    assert.equal(plan.satisfied, false);
    assert.equal(plan.resourceIds.length, 2);
    assert.equal(plan.shortfalls[0].needed, 5);
    assert.equal(plan.shortfalls[0].available, 2);
  });

  it('only assigns units carrying every required tag', () => {
    const product = makeProduct({
      resourceRequirements: [
        { resourceTypeId: 'rt_1', quantityPer: 1, basis: 'per_unit', required: true },
      ],
    });

    const plan = planAssignment(
      {
        bookingId: 'bkg_1',
        bookingItemId: 'bit_1',
        startAt: start,
        endAt: end,
        participantCount: 1,
        unitCount: 1,
        requiredTags: ['tandem'],
      },
      {
        product,
        resourceTypes: new Map([['rt_1', resourceType]]),
        resources,
        assignments: [],
        maintenance: [],
        blocks: [],
      },
    );

    assert.deepEqual(plan.resourceIds, ['res_2']);
  });
});

/* ------------------------------------------------------------------ *
 * Booking lifecycle
 * ------------------------------------------------------------------ */

describe('booking lifecycle', () => {
  const policy: Policy = {
    id: 'pol_test',
    orgId: 'org_test',
    name: 'Standard',
    description: '',
    cancellationWindows: [
      { hoursBefore: 24, refundPercent: 100, fee: 0, label: 'More than 24 hours before' },
      { hoursBefore: 4, refundPercent: 50, fee: 500, label: '4–24 hours before' },
    ],
    rescheduleWindows: [{ hoursBefore: 12, refundPercent: 100, fee: 0, label: 'More than 12 hours' }],
    allowSelfReschedule: true,
    rescheduleFee: 1000,
    preferStoreCredit: false,
    storeCreditExpiryDays: 365,
    isDefault: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  const makeBooking = (overrides: Partial<Booking> = {}): Booking => ({
    id: 'bkg_1',
    orgId: 'org_test',
    code: 'BK-TEST01',
    customerId: 'cus_1',
    locationId: 'loc_1',
    status: 'confirmed',
    paymentStatus: 'paid',
    source: 'online',
    items: [],
    participants: [],
    totals: {
      listSubtotal: 10_000,
      subtotal: 10_000,
      addOnsTotal: 0,
      discountTotal: 0,
      feesTotal: 0,
      feeBreakdown: [],
      taxTotal: 0,
      taxBreakdown: [],
      tipTotal: 0,
      protectionTotal: 0,
      depositTotal: 0,
      grandTotal: 10_000,
      paidTotal: 10_000,
      refundedTotal: 0,
      balanceDue: 0,
    },
    startAt: '2026-07-04T10:00:00.000Z',
    endAt: '2026-07-04T12:00:00.000Z',
    currency: 'USD',
    giftCardIds: [],
    storeCreditApplied: 0,
    notes: [],
    customFields: {},
    waiverStatus: 'complete',
    rescheduleHistory: [],
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
    ...overrides,
  });

  it('refunds in full well outside the window', () => {
    const quote = quoteCancellation(makeBooking(), policy, '2026-07-01T10:00:00.000Z');
    assert.equal(quote.refundAmount, 10_000);
    assert.equal(quote.feeRetained, 0);
  });

  it('applies the partial window and retains the fee', () => {
    // 6 hours before start falls in the 4–24 hour window.
    const quote = quoteCancellation(makeBooking(), policy, '2026-07-04T04:00:00.000Z');
    assert.equal(quote.refundAmount, 5000 - 500);
    assert.equal(quote.feeRetained, 10_000 - 4500);
  });

  it('refunds nothing outside every window', () => {
    const quote = quoteCancellation(makeBooking(), policy, '2026-07-04T09:00:00.000Z');
    assert.equal(quote.refundAmount, 0);
    assert.equal(quote.nonRefundable, 10_000);
  });

  it('refunds in full for an operator-initiated cancellation, whatever the timing', () => {
    const quote = quoteCancellation(makeBooking(), policy, '2026-07-04T09:59:00.000Z', {
      reason: 'weather',
    });
    assert.equal(quote.refundAmount, 10_000);
    assert.equal(quote.feeRetained, 0);
  });

  it('makes the guest whole via protection without costing the operator', () => {
    const booking = makeBooking({
      protection: { purchased: true, premium: 800, rateBps: 800 },
    });
    const quote = quoteCancellation(booking, policy, '2026-07-04T09:00:00.000Z');
    assert.equal(quote.coveredByProtection, true);
    assert.equal(quote.refundAmount, 10_000);
  });

  it('issues store credit when the policy prefers it', () => {
    const quote = quoteCancellation(
      makeBooking(),
      { ...policy, preferStoreCredit: true },
      '2026-07-01T10:00:00.000Z',
    );
    assert.equal(quote.refundAmount, 0);
    assert.equal(quote.storeCreditAmount, 10_000);
  });

  it('offers only the actions legal for the current status', () => {
    const actions = availableActions(makeBooking({ status: 'cancelled' }), '2026-07-01T10:00:00.000Z');
    const cancel = actions.find((a) => a.action === 'cancel')!;
    assert.equal(cancel.enabled, false);
    assert.match(cancel.reason ?? '', /already cancelled/);

    const checkIn = actions.find((a) => a.action === 'check_in')!;
    assert.equal(checkIn.enabled, false);
  });

  it('enables check-in only on a confirmed booking', () => {
    const actions = availableActions(makeBooking(), '2026-07-01T10:00:00.000Z');
    assert.equal(actions.find((a) => a.action === 'check_in')!.enabled, true);
    assert.equal(actions.find((a) => a.action === 'complete')!.enabled, false);
  });
});

/* ------------------------------------------------------------------ *
 * Dynamic pricing
 * ------------------------------------------------------------------ */

describe('recommendPrice', () => {
  const config = {
    id: 'dpc_1',
    orgId: 'org_test',
    productId: 'prd_test',
    enabled: true,
    floorBps: 8000,
    ceilingBps: 12_000,
    aggressiveness: 1,
    freezeWithinHours: 6,
    roundToCents: 100,
    autoApply: false,
    signals: [
      { kind: 'remaining_capacity' as const, enabled: true, weight: 1 },
      { kind: 'demand_pace' as const, enabled: true, weight: 1 },
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  const base = {
    config,
    productId: 'prd_test',
    sessionId: 'ses_1',
    ratePlanId: 'rp_test',
    listPrice: 10_000,
    currentPrice: 10_000,
    startAt: '2026-07-30T10:00:00.000Z',
    now: '2026-07-01T10:00:00.000Z',
  };

  it('never exceeds the ceiling however hot demand is', () => {
    const recommendation = recommendPrice({
      ...base,
      signals: { soldRatio: 1, paceIndex: 5, leadTimeDays: 29 },
    })!;
    assert.ok(recommendation);
    assert.ok(recommendation.recommendedPrice <= 12_000);
  });

  it('never drops below the floor however cold demand is', () => {
    const recommendation = recommendPrice({
      ...base,
      signals: { soldRatio: 0, paceIndex: 0, leadTimeDays: 29 },
    })!;
    assert.ok(recommendation);
    assert.ok(recommendation.recommendedPrice >= 8000);
  });

  it('refuses to move a price inside the freeze window', () => {
    const recommendation = recommendPrice({
      ...base,
      now: '2026-07-30T06:00:00.000Z',
      signals: { soldRatio: 1, paceIndex: 3, leadTimeDays: 0 },
    });
    assert.equal(recommendation, null);
  });

  it('returns nothing when the config is disabled', () => {
    const recommendation = recommendPrice({
      ...base,
      config: { ...config, enabled: false },
      signals: { soldRatio: 1, paceIndex: 3, leadTimeDays: 29 },
    });
    assert.equal(recommendation, null);
  });

  it('attributes every basis point to a named driver', () => {
    const recommendation = recommendPrice({
      ...base,
      signals: { soldRatio: 0.9, paceIndex: 1.6, leadTimeDays: 29 },
    })!;
    assert.ok(recommendation.drivers.length > 0);
    for (const driver of recommendation.drivers) {
      assert.ok(driver.label.length > 0);
      assert.ok(driver.detail.length > 0);
      assert.notEqual(driver.contributionBps, 0);
    }
  });

  it('rounds to the configured increment', () => {
    const recommendation = recommendPrice({
      ...base,
      signals: { soldRatio: 0.8, paceIndex: 1.4, leadTimeDays: 29 },
    })!;
    assert.equal(recommendation.recommendedPrice % 100, 0);
  });
});

/* ------------------------------------------------------------------ *
 * Staff ranking
 * ------------------------------------------------------------------ */

describe('rankStaff', () => {
  const makeStaff = (overrides: Partial<StaffMember> = {}): StaffMember => ({
    id: 'stf_1',
    orgId: 'org_test',
    firstName: 'Ada',
    lastName: 'Guide',
    title: 'Guide',
    locationIds: ['loc_1'],
    qualifiedProductIds: ['prd_test'],
    tags: [],
    certifications: [],
    employmentType: 'full_time',
    payBasis: 'hourly',
    // 2026-07-04 is a Saturday (weekday 6).
    weeklyAvailability: [{ weekday: 6, startTime: '08:00', endTime: '18:00' }],
    timeOff: [],
    status: 'active',
    tipsYtd: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  });

  const request = {
    productId: 'prd_test',
    locationId: 'loc_1',
    startAt: '2026-07-04T10:00:00.000Z',
    endAt: '2026-07-04T12:00:00.000Z',
    count: 1,
  };

  it('marks a qualified, available guide as eligible', () => {
    const [candidate] = rankStaff(request, [makeStaff()], []);
    assert.equal(candidate.eligible, true);
    assert.deepEqual(candidate.blockers, []);
  });

  it('explains why someone is unavailable rather than hiding them', () => {
    const [candidate] = rankStaff(
      request,
      [
        makeStaff({
          timeOff: [
            {
              id: 'tor_1',
              startDate: '2026-07-03',
              endDate: '2026-07-06',
              reason: 'Holiday',
              status: 'approved',
              requestedAt: '2026-06-01T00:00:00.000Z',
            },
          ],
        }),
      ],
      [],
    );
    assert.equal(candidate.eligible, false);
    assert.ok(candidate.blockers.includes('Approved time off'));
  });

  it('blocks a guide already scheduled at the same time', () => {
    const [candidate] = rankStaff(request, [makeStaff()], [
      { staffId: 'stf_1', startAt: '2026-07-04T11:00:00.000Z', endAt: '2026-07-04T13:00:00.000Z' },
    ]);
    assert.equal(candidate.eligible, false);
    assert.ok(candidate.blockers.includes('Already scheduled at this time'));
  });

  it('sorts eligible candidates ahead of blocked ones', () => {
    const candidates = rankStaff(
      request,
      [makeStaff({ id: 'stf_blocked', status: 'inactive' }), makeStaff({ id: 'stf_ok' })],
      [],
    );
    assert.equal(candidates[0].staff.id, 'stf_ok');
    assert.equal(candidates[0].eligible, true);
    assert.equal(candidates[1].eligible, false);
  });
});
