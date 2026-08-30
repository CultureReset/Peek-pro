import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildDataset } from '../../data/src/seed';
import { Repository } from '../../data/src/repository';
import {
  buildStatement,
  commissionForBooking,
  commissionableAmount,
  rateForVolume,
  trackingLink,
  type Affiliate,
  type Booking,
} from '../src/index';

/**
 * Commission tests.
 *
 * The cases that matter are the ones where two reasonable readings of an
 * agreement give different money: gross versus net, whether a tier is
 * retroactive, and what happens to a booking that cancels.
 */

function affiliateWith(overrides: Partial<Affiliate> = {}): Affiliate {
  return {
    id: 'aff_test',
    orgId: 'org',
    name: 'Harbour View Hotel',
    email: 'concierge@example.com',
    kind: 'hotel',
    status: 'active',
    refCode: 'HARBOURVIEW',
    commission: { kind: 'percent', value: 2000, basis: 'net' },
    productIds: [],
    portalEnabled: true,
    payoutMethod: 'invoice',
    stats: {
      clicks: 1000,
      bookings: 10,
      revenue: 100_000,
      commissionEarned: 20_000,
      commissionPaid: 10_000,
      commissionOwed: 10_000,
      conversionRate: 0.01,
    },
    createdAt: '',
    updatedAt: '',
    ...overrides,
  };
}

function bookingWith(overrides: Partial<Booking> = {}): Booking {
  return {
    id: 'bkg_test',
    code: 'BK-TEST01',
    orgId: 'org',
    status: 'completed',
    createdAt: '2026-06-01T10:00:00.000Z',
    startAt: '2026-06-10T09:00:00.000Z',
    endAt: '2026-06-10T11:00:00.000Z',
    customerId: 'cus_1',
    items: [{ productId: 'prd_1', productName: 'Kayak Tour' }],
    participants: [{ id: 'p1' }, { id: 'p2' }],
    totals: {
      subtotal: 10_000,
      addOnsTotal: 2_000,
      discountTotal: 1_000,
      feeTotal: 500,
      taxTotal: 900,
      depositTotal: 15_000,
      grandTotal: 27_400,
      paidTotal: 27_400,
      refundedTotal: 0,
      tipTotal: 0,
    },
    ...overrides,
  } as unknown as Booking;
}

describe('commissionableAmount', () => {
  it('excludes tax and fees on a net agreement', () => {
    // 10,000 ticket + 2,000 add-ons − 1,000 discount = 11,000
    assert.equal(commissionableAmount(bookingWith(), 'net'), 11_000);
  });

  it('includes tax and fees on a gross agreement but never the deposit', () => {
    // 27,400 grand total − 15,000 refundable deposit = 12,400
    assert.equal(commissionableAmount(bookingWith(), 'gross'), 12_400);
  });

  it('never pays commission on a refundable hold under either basis', () => {
    const booking = bookingWith();
    assert.ok(commissionableAmount(booking, 'gross') < booking.totals.grandTotal);
    assert.ok(commissionableAmount(booking, 'net') < booking.totals.grandTotal);
  });
});

describe('rateForVolume', () => {
  const tiered = {
    kind: 'tiered' as const,
    value: 1000,
    basis: 'net' as const,
    tiers: [
      { minBookings: 10, value: 1500 },
      { minBookings: 50, value: 2000 },
    ],
  };

  it('uses the base rate below the first tier', () => {
    assert.equal(rateForVolume(tiered, 5), 1000);
  });

  it('steps up at each threshold reached', () => {
    assert.equal(rateForVolume(tiered, 10), 1500);
    assert.equal(rateForVolume(tiered, 49), 1500);
    assert.equal(rateForVolume(tiered, 50), 2000);
  });

  it('picks the highest tier reached even when the tiers are stored out of order', () => {
    const scrambled = {
      ...tiered,
      tiers: [
        { minBookings: 50, value: 2000 },
        { minBookings: 10, value: 1500 },
      ],
    };
    assert.equal(rateForVolume(scrambled, 60), 2000);
  });
});

describe('commissionForBooking', () => {
  it('pays a percentage of the net amount', () => {
    const line = commissionForBooking(affiliateWith(), bookingWith());
    assert.equal(line.amount, 2_200, '20% of 11,000');
    assert.equal(line.status, 'accrued');
  });

  it('pays gross agreements more, on money the operator never keeps', () => {
    const net = commissionForBooking(affiliateWith(), bookingWith());
    const gross = commissionForBooking(
      affiliateWith({ commission: { kind: 'percent', value: 2000, basis: 'gross' } }),
      bookingWith(),
    );
    assert.ok(gross.amount > net.amount, 'this difference is why the field matters');
  });

  it('voids a cancelled booking but still shows it, with a reason', () => {
    const line = commissionForBooking(affiliateWith(), bookingWith({ status: 'cancelled' } as never));
    assert.equal(line.amount, 0);
    assert.equal(line.status, 'void');
    assert.match(line.reason!, /cancelled/i);
  });

  it('voids a no-show', () => {
    const line = commissionForBooking(affiliateWith(), bookingWith({ status: 'no_show' } as never));
    assert.equal(line.status, 'void');
  });

  it('marks a booking that has not travelled as pending, not payable', () => {
    const line = commissionForBooking(affiliateWith(), bookingWith({ status: 'confirmed' } as never));
    assert.equal(line.status, 'pending');
    assert.ok(line.amount > 0, 'the money is real, it is just not owed yet');
  });

  it('pays nothing on a product outside the agreement', () => {
    const line = commissionForBooking(
      affiliateWith({ productIds: ['prd_other'] }),
      bookingWith(),
    );
    assert.equal(line.amount, 0);
    assert.equal(line.status, 'void');
    assert.match(line.reason!, /agreement/i);
  });

  it('pays per participant when that is the agreement', () => {
    const line = commissionForBooking(
      affiliateWith({ commission: { kind: 'fixed_per_participant', value: 500, basis: 'net' } }),
      bookingWith(),
    );
    assert.equal(line.amount, 1_000, '$5 for each of two guests');
  });

  it('never pays more than the booking was worth', () => {
    const line = commissionForBooking(
      affiliateWith({ commission: { kind: 'fixed_per_booking', value: 999_999, basis: 'net' } }),
      bookingWith(),
    );
    assert.equal(line.amount, 11_000, 'capped at the commissionable amount');
    assert.match(line.reason!, /capped/i);
  });
});

describe('buildStatement', () => {
  it('keeps payable and forecast money apart', () => {
    const statement = buildStatement(
      affiliateWith(),
      [
        bookingWith({ id: 'a', code: 'BK-A', status: 'completed' } as never),
        bookingWith({ id: 'b', code: 'BK-B', status: 'confirmed' } as never),
        bookingWith({ id: 'c', code: 'BK-C', status: 'cancelled' } as never),
      ],
      { from: '2026-05-01', to: '2026-07-01' },
    );

    assert.equal(statement.accrued, 2_200, 'only the trip that happened');
    assert.equal(statement.pending, 2_200, 'the one still to travel');
    assert.equal(statement.voided, 1);
    assert.equal(statement.bookingCount, 2, 'the cancelled one does not count towards volume');
  });

  it('excludes bookings outside the window', () => {
    const statement = buildStatement(
      affiliateWith(),
      [bookingWith({ createdAt: '2025-01-01T00:00:00.000Z' } as never)],
      { from: '2026-05-01', to: '2026-07-01' },
    );
    assert.equal(statement.lines.length, 0);
  });

  it('counts tier volume from the partner’s lifetime total, not the window', () => {
    const affiliate = affiliateWith({
      stats: { ...affiliateWith().stats, bookings: 60 },
      commission: {
        kind: 'tiered',
        value: 1000,
        basis: 'net',
        tiers: [{ minBookings: 50, value: 2000 }],
      },
    });

    const statement = buildStatement(affiliate, [bookingWith()], {
      from: '2026-05-01',
      to: '2026-07-01',
    });

    // A tier reached last season does not reset in January.
    assert.equal(statement.lines[0]!.amount, 2_200, '20% because 60 lifetime bookings clears the tier');
  });
});

describe('trackingLink', () => {
  it('puts the ref code in the query and the product in the path', () => {
    const link = trackingLink('https://book.example.com', 'HARBOURVIEW', {
      productSlug: 'sunset-kayak',
    });
    assert.equal(link, 'https://book.example.com/book/sunset-kayak?ref=HARBOURVIEW');
  });

  it('falls back to the general page with no product', () => {
    assert.equal(
      trackingLink('https://book.example.com/', 'HARBOURVIEW'),
      'https://book.example.com/book?ref=HARBOURVIEW',
    );
  });

  it('escapes a code that would otherwise break the URL', () => {
    assert.match(trackingLink('https://x.com', 'A B&C'), /ref=A%20B%26C/);
  });
});

describe('against the seeded tenant', () => {
  it('produces a statement for every affiliate with a portal', () => {
    const repo = new Repository(buildDataset({ seed: 'commission-tests' }));
    const range = { from: '2000-01-01', to: '2100-01-01' };

    for (const affiliate of repo.data.affiliates) {
      const referred = repo.data.bookings.filter((booking) => booking.affiliateId === affiliate.id);
      const statement = buildStatement(affiliate, referred, range);

      assert.equal(statement.lines.length, referred.length, 'every referral is accounted for');
      assert.ok(statement.accrued >= 0);
      assert.ok(statement.pending >= 0);

      // The invariant that makes the portal trustworthy: nothing pays more than
      // the booking was worth.
      for (const line of statement.lines) {
        assert.ok(
          line.amount <= line.commissionable,
          `${affiliate.name}: ${line.bookingCode} paid more than it earned`,
        );
      }
    }
  });
});
