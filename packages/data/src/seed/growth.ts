import { buildStatement } from '@peek/core';
import type {
  Affiliate,
  Booking,
  Customer,
  DynamicPricingConfig,
  FlashSale,
  GiftCard,
  ID,
  Membership,
  MembershipPlan,
  Payout,
  PriceRecommendation,
  Product,
  PromoCode,
  RatePlan,
  RecoveryCampaign,
  Segment,
  Session,
  Shift,
  StaffMember,
  Terminal,
  WaitlistConfig,
  WaitlistEntry,
} from '@peek/core';
import {
  addDays,
  addMinutes,
  combine,
  dateKey,
  eachDate,
  recommendPrice,
} from '@peek/core';
import { personName, emailFor, phoneFor, stamps, type SeedContext } from './context';

/**
 * Stage 5 — the growth surface: promotions, waitlists, affiliates, memberships,
 * dynamic pricing, staff rostering and settlement.
 */
export function seedGrowth(
  ctx: SeedContext,
  input: {
    products: Product[];
    ratePlans: RatePlan[];
    sessions: Session[];
    bookings: Booking[];
    customers: Customer[];
    staff: StaffMember[];
  },
) {
  const { orgId, now, rng } = ctx;
  const active = input.products.filter((p) => p.status === 'active');

  /* -------------------------- promotions ----------------------- */

  const promoCodes: PromoCode[] = [
    {
      id: 'pmo_0001', orgId, code: 'LOCALS20', name: 'Santa Cruz locals discount',
      discount: { kind: 'percent', value: 2000, maxDiscount: 5000 },
      productIds: [], maxRedemptionsPerCustomer: 4, redemptionCount: 187,
      sources: [], visibility: 'public', stackable: false, active: true,
      revenueGenerated: 1_284_500, ...stamps(addDays(now, -180)),
    },
    {
      id: 'pmo_0002', orgId, code: 'FIRSTWAVE', name: 'First-time surf lesson',
      discount: { kind: 'fixed', value: 2000 },
      productIds: ['prd_0009'], maxRedemptionsPerCustomer: 1, redemptionCount: 94,
      sources: ['online'], visibility: 'public', stackable: false, active: true,
      revenueGenerated: 743_000, ...stamps(addDays(now, -140)),
    },
    {
      id: 'pmo_0003', orgId, code: 'HARBORVIEW', name: 'Harbor View Inn concierge',
      discount: { kind: 'percent', value: 1500 },
      productIds: [], maxRedemptions: 500, redemptionCount: 212,
      sources: ['affiliate'], visibility: 'hidden', stackable: false, active: true,
      revenueGenerated: 1_910_000, ...stamps(addDays(now, -200)),
    },
    {
      id: 'pmo_0004', orgId, code: 'COMEBACK15', name: 'Abandoned cart recovery — touch 3',
      discount: { kind: 'percent', value: 1500, maxDiscount: 4000 },
      productIds: [], maxRedemptionsPerCustomer: 1, redemptionCount: 63,
      sources: ['online'], visibility: 'hidden', stackable: false, active: true,
      revenueGenerated: 412_800, ...stamps(addDays(now, -75)),
    },
    {
      id: 'pmo_0005', orgId, code: 'SPRING24', name: 'Spring launch (expired)',
      discount: { kind: 'percent', value: 2500 },
      productIds: [], redeemEnd: addDays(now, -60), redemptionCount: 341,
      sources: [], visibility: 'public', stackable: false, active: false,
      revenueGenerated: 2_140_000, ...stamps(addDays(now, -240)),
    },
    {
      id: 'pmo_0006', orgId, code: 'BIGGROUP', name: 'Groups of eight or more',
      discount: { kind: 'percent', value: 1200 },
      productIds: [], minPartySize: 8, redemptionCount: 28,
      sources: [], visibility: 'public', stackable: true, active: true,
      revenueGenerated: 596_400, ...stamps(addDays(now, -90)),
    },
  ];

  const flashSales: FlashSale[] = [
    {
      id: 'fls_0001', orgId, name: 'Midweek e-bike flash — 48 hours only',
      productIds: ['prd_0002', 'prd_0008'],
      discount: { kind: 'percent', value: 2000 },
      startsAt: addDays(now, -1), endsAt: addDays(now, 1),
      travelStart: dateKey(addDays(now, 2)), travelEnd: dateKey(addDays(now, 21)),
      inventoryCap: 120, soldCount: 47, showCountdown: true, status: 'live',
      revenueGenerated: 318_400, ...stamps(addDays(now, -3)),
    },
    {
      id: 'fls_0002', orgId, name: 'Shoulder season paddle sale',
      productIds: ['prd_0004', 'prd_0005', 'prd_0006', 'prd_0007'],
      discount: { kind: 'percent', value: 2500 },
      startsAt: addDays(now, 12), endsAt: addDays(now, 15),
      inventoryCap: 200, soldCount: 0, showCountdown: true, status: 'scheduled',
      revenueGenerated: 0, ...stamps(addDays(now, -5)),
    },
    {
      id: 'fls_0003', orgId, name: 'Labor Day weekend clearance',
      productIds: ['prd_0001', 'prd_0003'],
      discount: { kind: 'fixed', value: 1000 },
      startsAt: addDays(now, -30), endsAt: addDays(now, -27),
      inventoryCap: 150, soldCount: 138, showCountdown: true, status: 'ended',
      revenueGenerated: 654_200, ...stamps(addDays(now, -40)),
    },
  ];

  /* --------------------- abandoned recovery -------------------- */

  const recoveryCampaigns: RecoveryCampaign[] = [
    {
      id: 'rcm_0001',
      orgId,
      name: 'Abandoned bookings — all products',
      productIds: [],
      abandonAfterMinutes: 30,
      stopWithinHoursOfStart: 12,
      active: true,
      touches: [
        { step: 1, channel: 'email', delayMinutes: 60, templateId: 'mtp_0009', subject: 'Still thinking it over?' },
        { step: 2, channel: 'sms', delayMinutes: 1440, templateId: 'mtp_0010' },
        {
          step: 3, channel: 'email', delayMinutes: 4320, templateId: 'mtp_0011',
          subject: 'Here is 15% to finish your booking',
          incentive: { kind: 'percent', value: 1500, maxDiscount: 4000 },
        },
      ],
      stats: {
        triggered: 1_842, delivered: 1_795, opened: 806, clicked: 271,
        recovered: 318, recoveredRevenue: 2_146_900,
      },
      ...stamps(addDays(now, -95)),
    },
    {
      id: 'rcm_0002',
      orgId,
      name: 'Guided tours — high-intent ladder',
      productIds: ['prd_0007', 'prd_0008', 'prd_0009'],
      abandonAfterMinutes: 20,
      stopWithinHoursOfStart: 24,
      active: true,
      touches: [
        { step: 1, channel: 'sms', delayMinutes: 30, templateId: 'mtp_0010' },
        { step: 2, channel: 'email', delayMinutes: 720, templateId: 'mtp_0009', subject: 'Your spot is still open' },
      ],
      stats: {
        triggered: 412, delivered: 401, opened: 233, clicked: 96,
        recovered: 108, recoveredRevenue: 936_400,
      },
      ...stamps(addDays(now, -48)),
    },
  ];

  /* --------------------------- waitlists ----------------------- */

  const waitlistConfigs: WaitlistConfig[] = active
    .filter((p) => p.waitlistEnabled)
    .map((p) => ({
      id: `wlc_${p.id}`,
      orgId,
      productId: p.id,
      enabled: true,
      offerWindowMinutes: p.bookingModel === 'timeslot' ? 45 : 120,
      batchSize: p.bookingModel === 'timeslot' ? 3 : 5,
      autoOfferOnCancellation: true,
      maxEntriesPerSession: 25,
    }));

  const soldOut = input.sessions.filter((s) => s.status === 'sold_out' && s.startAt > now);
  const waitlistEntries: WaitlistEntry[] = [];
  let waitlistIndex = 0;

  for (const session of soldOut.slice(0, 30)) {
    const queue = rng.int(1, 6);
    for (let position = 1; position <= queue; position += 1) {
      const { firstName, lastName } = personName(rng);
      const status = position === 1
        ? rng.weighted<WaitlistEntry['status']>([['waiting', 5], ['offered', 3], ['converted', 2]])
        : rng.weighted<WaitlistEntry['status']>([['waiting', 8], ['expired', 1], ['declined', 1]]);
      const offeredAt = status === 'offered' ? addMinutes(now, -rng.int(5, 40)) : undefined;

      waitlistEntries.push({
        id: `wle_${String(++waitlistIndex).padStart(4, '0')}`,
        orgId,
        productId: session.productId,
        sessionId: session.id,
        firstName,
        lastName,
        email: emailFor(firstName, lastName, rng, waitlistIndex),
        phone: rng.bool(0.7) ? phoneFor(rng) : undefined,
        partySize: rng.int(1, 4),
        status,
        notifyBy: rng.bool(0.6) ? ['email', 'sms'] : ['email'],
        position,
        offeredAt,
        offerExpiresAt: offeredAt ? addMinutes(offeredAt, 45) : undefined,
        ...stamps(addDays(now, -rng.float(0.1, 14))),
      });
    }
  }

  /* -------------------------- affiliates ----------------------- */

  const affiliateSpecs: [ID, string, string, Affiliate['kind'], number][] = [
    ['aff_0001', 'Harbor View Inn', 'concierge@harborviewinn.com', 'hotel', 1500],
    ['aff_0002', 'Dream Inn Concierge Desk', 'desk@dreaminnsc.com', 'concierge', 1200],
    ['aff_0003', 'West Coast Adventures', 'partners@westcoastadv.com', 'reseller', 2000],
    ['aff_0004', 'Coastal Camper Co.', 'hello@coastalcamper.co', 'agency', 1000],
    ['aff_0005', '@santacruzweekender', 'collabs@scweekender.com', 'influencer', 1800],
  ];

  const affiliates: Affiliate[] = affiliateSpecs.map(([id, name, email, kind, bps], index) => {
    // Clicks are the one figure with no source in the dataset — nothing records
    // a click — so they are generated. Everything downstream of a booking is
    // computed, below, from the bookings that actually carry this affiliate id.
    const clicks = rng.int(400, 9000);

    return {
      id,
      orgId,
      name,
      companyName: kind === 'influencer' ? undefined : name,
      email,
      phone: phoneFor(rng),
      kind,
      status: index === 4 ? 'pending' : 'active',
      refCode: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 18),
      commission: { kind: 'percent', value: bps, basis: 'net' },
      productIds: [],
      portalEnabled: index < 3,
      payoutMethod: index < 2 ? 'invoice' : 'ach',
      stats: {
        clicks,
        bookings: 0,
        revenue: 0,
        commissionEarned: 0,
        commissionPaid: 0,
        commissionOwed: 0,
        conversionRate: 0,
      },
      agreementSignedAt: index === 4 ? undefined : addDays(now, -rng.int(30, 400)),
      ...stamps(addDays(now, -rng.int(30, 400))),
    };
  });

  /*
   * Derive every affiliate figure from the real bookings, through the real
   * commission engine.
   *
   * Generating these independently is how a partner portal and an operator's
   * Affiliate Hub end up disagreeing about what is owed — and the partner is
   * always the one who notices. Computing them here means the two screens read
   * the same arithmetic by construction rather than by discipline.
   */
  const ALL_TIME = { from: '2000-01-01', to: '2100-01-01' };
  for (const affiliate of affiliates) {
    const referred = input.bookings.filter((booking) => booking.affiliateId === affiliate.id);
    const statement = buildStatement(affiliate, referred, ALL_TIME);

    // Some of what has accrued has already been settled; the rest is owed.
    const paid = Math.round(statement.accrued * rng.float(0.4, 0.9));

    affiliate.stats = {
      clicks: affiliate.stats.clicks,
      bookings: statement.bookingCount,
      revenue: statement.grossRevenue,
      commissionEarned: statement.accrued + statement.pending,
      commissionPaid: paid,
      commissionOwed: statement.accrued - paid,
      conversionRate: statement.conversionRate,
    };
  }

  /* ------------------------- memberships ----------------------- */

  const membershipPlans: MembershipPlan[] = [
    {
      id: 'mpl_0001', orgId, name: 'Bayside Local Pass',
      description: 'Unlimited 2-hour bike or board hire, midweek. Built for people who live here.',
      price: 4900, billingPeriod: 'monthly',
      benefits: [
        { id: 'mb_1', kind: 'included_bookings', label: '8 midweek 2-hour hires per month', value: 8, resetPeriod: 'monthly' },
        { id: 'mb_2', kind: 'discount', label: '15% off everything else', value: 1500 },
        { id: 'mb_3', kind: 'waived_fee', label: 'No booking fee', value: 0 },
      ],
      productIds: ['prd_0001', 'prd_0003', 'prd_0004'],
      trialDays: 14, active: true, memberCount: 148, mrr: 725_200,
      ...stamps(addDays(now, -210)),
    },
    {
      id: 'mpl_0002', orgId, name: 'Summer Family Pass',
      description: 'One-off seasonal pass covering a family of four all summer.',
      price: 39900, billingPeriod: 'one_time',
      benefits: [
        { id: 'mb_4', kind: 'discount', label: '30% off all rentals', value: 3000 },
        { id: 'mb_5', kind: 'priority_booking', label: 'Book 48 hours before general release', value: 48 },
        { id: 'mb_6', kind: 'free_addon', label: 'Free beach gear set on any booking', value: 1 },
      ],
      productIds: [], trialDays: undefined, active: true, memberCount: 62, mrr: 0,
      ...stamps(addDays(now, -120)),
    },
    {
      id: 'mpl_0003', orgId, name: 'Paddle Club (annual)',
      description: 'Serious paddlers: unlimited kayak and SUP hire plus two guided tours a year.',
      price: 89900, billingPeriod: 'annual',
      benefits: [
        { id: 'mb_7', kind: 'included_bookings', label: 'Unlimited kayak and SUP hire', value: 999, resetPeriod: 'never' },
        { id: 'mb_8', kind: 'included_bookings', label: '2 guided tours per year', value: 2, resetPeriod: 'annual' },
      ],
      productIds: ['prd_0004', 'prd_0005', 'prd_0006', 'prd_0007'],
      active: true, memberCount: 34, mrr: 254_700,
      ...stamps(addDays(now, -160)),
    },
  ];

  const memberships: Membership[] = [];
  const memberCustomers = rng.sample(input.customers, 84);
  memberCustomers.forEach((customer, index) => {
    const plan = rng.weighted(membershipPlans.map((p) => [p, p.memberCount] as const));
    const startedAt = addDays(now, -rng.int(5, 300));
    const status = rng.weighted<Membership['status']>([
      ['active', 76], ['trialing', 8], ['past_due', 6], ['cancelled', 10],
    ]);
    memberships.push({
      id: `mem_${String(index + 1).padStart(4, '0')}`,
      orgId,
      planId: plan.id,
      customerId: customer.id,
      status,
      startedAt,
      renewsAt: plan.billingPeriod === 'one_time' ? undefined : addDays(now, rng.int(1, 30)),
      cancelledAt: status === 'cancelled' ? addDays(now, -rng.int(1, 60)) : undefined,
      benefitUsage: Object.fromEntries(
        plan.benefits
          .filter((b) => b.kind === 'included_bookings')
          .map((b) => [b.id, { used: rng.int(0, Math.min(b.value, 8)), limit: b.value }]),
      ),
      lifetimeValue: plan.price * rng.int(1, 12),
      ...stamps(startedAt),
    });
    customer.membershipId = memberships[memberships.length - 1].id;
  });

  /* ------------------------ gift cards ------------------------- */

  const giftCards: GiftCard[] = [];
  for (let i = 1; i <= 38; i += 1) {
    const initial = rng.pick([2500, 5000, 7500, 10000, 15000, 25000]);
    const spent = rng.bool(0.55) ? rng.int(0, initial) : 0;
    const remaining = initial - spent;
    const { firstName, lastName } = personName(rng);
    giftCards.push({
      id: `gft_${String(i).padStart(4, '0')}`,
      orgId,
      code: `BAY-${rng.int(1000, 9999)}-${rng.int(1000, 9999)}`,
      initialAmount: initial,
      remainingAmount: remaining,
      purchaserCustomerId: rng.pick(input.customers).id,
      recipientName: `${firstName} ${lastName}`,
      recipientEmail: emailFor(firstName, lastName, rng, i),
      message: rng.pick([
        'Happy birthday — go get salty!',
        'Thanks for everything this year.',
        'Enjoy the coast. See you in July.',
      ]),
      deliveredAt: addDays(now, -rng.int(1, 200)),
      expiresAt: addDays(now, rng.int(30, 700)),
      status: remaining === 0 ? 'depleted' : 'active',
      productIds: [],
      redemptions: [],
      ...stamps(addDays(now, -rng.int(1, 220))),
    });
  }

  /* --------------------- dynamic pricing ----------------------- */

  const dynamicPricingConfigs: DynamicPricingConfig[] = active
    .filter((p) => p.dynamicPricingEnabled)
    .map((product) => ({
      id: `dpc_${product.id}`,
      orgId,
      productId: product.id,
      enabled: true,
      floorBps: 8500,
      ceilingBps: 13500,
      aggressiveness: 0.55,
      freezeWithinHours: 6,
      roundToCents: 100,
      autoApply: product.id === 'prd_0007',
      lastRunAt: addMinutes(now, -rng.int(20, 300)),
      signals: [
        { kind: 'demand_pace', enabled: true, weight: 1 },
        { kind: 'remaining_capacity', enabled: true, weight: 0.9 },
        { kind: 'weather', enabled: true, weight: 0.8 },
        { kind: 'lead_time', enabled: true, weight: 0.6 },
        { kind: 'day_of_week', enabled: true, weight: 0.5 },
        { kind: 'local_events', enabled: true, weight: 0.4 },
        { kind: 'historical_demand', enabled: true, weight: 0.5 },
        { kind: 'competitor_rate', enabled: false, weight: 0.3 },
      ],
      ...stamps(addDays(now, -60)),
    }));

  // Run the real recommendation engine over upcoming sessions so the pricing
  // module shows genuine, explainable output rather than canned rows.
  const priceRecommendations: PriceRecommendation[] = [];
  const configByProduct = new Map(dynamicPricingConfigs.map((c) => [c.productId, c]));
  const upcoming = input.sessions
    .filter((s) => s.startAt > now && configByProduct.has(s.productId))
    .sort((a, b) => a.startAt.localeCompare(b.startAt))
    .slice(0, 120);

  for (const session of upcoming) {
    const config = configByProduct.get(session.productId);
    const plan = input.ratePlans.find((p) => p.productId === session.productId && p.active);
    if (!config || !plan) continue;

    const soldRatio = session.capacity > 0 ? session.booked / session.capacity : 0;
    const recommendation = recommendPrice({
      config,
      productId: session.productId,
      sessionId: session.id,
      ratePlanId: plan.id,
      listPrice: plan.basePrice,
      currentPrice: plan.basePrice,
      startAt: session.startAt,
      now,
      signals: {
        soldRatio,
        paceIndex: rng.float(0.6, 1.5),
        leadTimeDays: Math.max(0, (new Date(session.startAt).getTime() - new Date(now).getTime()) / 86_400_000),
        weatherScore: rng.float(0.25, 0.95),
        localEventScore: rng.bool(0.3) ? rng.float(0.3, 0.9) : 0,
        historicalDemandIndex: rng.float(0.35, 0.85),
      },
    });

    if (recommendation) {
      priceRecommendations.push({
        ...recommendation,
        status: config.autoApply
          ? 'auto_applied'
          : rng.weighted<PriceRecommendation['status']>([['pending', 7], ['applied', 2], ['dismissed', 1]]),
      });
    }
  }

  /* ---------------------------- shifts ------------------------- */

  const shifts: Shift[] = [];
  let shiftIndex = 0;
  const shiftDays = eachDate(dateKey(addDays(now, -7)), dateKey(addDays(now, 21)));

  for (const date of shiftDays) {
    const isPast = date < ctx.today;
    for (const member of input.staff) {
      if (member.status !== 'active') continue;
      const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
      const window = member.weeklyAvailability.find((w) => w.weekday === weekday);
      if (!window || !rng.bool(0.72)) continue;

      const onLeave = member.timeOff.some(
        (t) => t.status === 'approved' && date >= t.startDate && date <= t.endDate,
      );
      if (onLeave) continue;

      const startAt = combine(date, window.startTime);
      const endAt = combine(date, window.endTime);
      const status: Shift['status'] = isPast
        ? rng.weighted([['completed', 9], ['no_show', 1]] as const)
        : rng.weighted([['confirmed', 6], ['assigned', 3], ['draft', 1]] as const);

      shifts.push({
        id: `shf_${String(++shiftIndex).padStart(4, '0')}`,
        orgId,
        staffId: member.id,
        locationId: member.locationIds[0] ?? 'loc_0001',
        startAt,
        endAt,
        role: member.title,
        sessionIds: [],
        status,
        openToStaffIds: [],
        clockInAt: status === 'completed' ? addMinutes(startAt, rng.int(-6, 9)) : undefined,
        clockOutAt: status === 'completed' ? addMinutes(endAt, rng.int(-5, 25)) : undefined,
        breakMinutes: 30,
        createdBy: rng.bool(0.35) ? 'agent' : 'manual',
        ...stamps(addDays(startAt, -rng.int(2, 14))),
      });
    }
  }

  // A handful of unfilled shifts, which is what the scheduling agent chases.
  for (let i = 0; i < 6; i += 1) {
    const date = dateKey(addDays(now, rng.int(1, 14)));
    const startAt = combine(date, rng.pick(['08:00', '09:00', '13:00']));
    shifts.push({
      id: `shf_${String(++shiftIndex).padStart(4, '0')}`,
      orgId,
      locationId: rng.pick(['loc_0001', 'loc_0002']),
      startAt,
      endAt: addMinutes(startAt, 480),
      role: rng.pick(['Kayak Guide', 'Surf Instructor', 'Front Desk']),
      sessionIds: [],
      status: 'open',
      openToStaffIds: rng.sample(input.staff.map((s) => s.id), 4),
      breakMinutes: 30,
      createdBy: 'agent',
      ...stamps(addDays(now, -rng.int(1, 5))),
    });
  }

  /* --------------------------- payouts ------------------------- */

  const payouts: Payout[] = [];
  for (let week = 0; week < 12; week += 1) {
    const periodEnd = addDays(now, -week * 7);
    const periodStart = addDays(periodEnd, -6);
    const gross = rng.int(850_000, 3_400_000);
    const refunds = Math.round(gross * rng.float(0.01, 0.06));
    const fees = Math.round(gross * 0.029) + rng.int(2000, 9000);
    const tipsAmount = Math.round(gross * rng.float(0.01, 0.04));
    const chargebacks = rng.bool(0.2) ? rng.int(4000, 30000) : 0;
    payouts.push({
      id: `pot_${String(week + 1).padStart(4, '0')}`,
      orgId,
      amount: gross - refunds - fees - chargebacks,
      currency: 'USD',
      status: week === 0 ? 'in_transit' : week === 1 ? 'pending' : 'paid',
      periodStart: dateKey(periodStart),
      periodEnd: dateKey(periodEnd),
      arrivalDate: dateKey(addDays(periodEnd, 2)),
      grossSales: gross,
      refunds,
      processorFees: fees,
      chargebacks,
      tips: tipsAmount,
      adjustments: 0,
      net: gross - refunds - fees - chargebacks,
      bankLast4: '4417',
      paymentIds: [],
      ...stamps(periodEnd),
    });
  }

  /* -------------------------- terminals ------------------------ */

  const terminals: Terminal[] = [
    { id: 'trm_0001', orgId, locationId: 'loc_0001', label: 'Front counter reader', kind: 'reader', serial: 'WPC-88213', status: 'online', lastSeenAt: addMinutes(now, -2), ...stamps(addDays(now, -110)) },
    { id: 'trm_0002', orgId, locationId: 'loc_0001', label: 'Roaming iPhone (Jonah)', kind: 'tap_to_pay_iphone', status: 'online', lastSeenAt: addMinutes(now, -14), ...stamps(addDays(now, -70)) },
    { id: 'trm_0003', orgId, locationId: 'loc_0002', label: 'Harbor kiosk reader', kind: 'reader', serial: 'WPC-91104', status: 'online', lastSeenAt: addMinutes(now, -6), ...stamps(addDays(now, -95)) },
    { id: 'trm_0004', orgId, locationId: 'loc_0002', label: 'Backup reader', kind: 'reader', serial: 'WPC-77420', status: 'offline', lastSeenAt: addDays(now, -9), ...stamps(addDays(now, -95)) },
  ];

  /* -------------------------- segments ------------------------- */

  const segments: Segment[] = [
    {
      id: 'seg_0001', orgId, name: 'High-value repeat guests',
      description: 'Three or more completed bookings and over $400 lifetime value.',
      filters: [
        { field: 'stats.completedCount', operator: 'gte', value: 3 },
        { field: 'stats.lifetimeValue', operator: 'gte', value: 40000 },
      ],
      memberCount: input.customers.filter((c) => c.stats.completedCount >= 3 && c.stats.lifetimeValue >= 40000).length,
      lastEvaluatedAt: addMinutes(now, -180),
      syncTargets: ['app_0002'],
      ...stamps(addDays(now, -80)),
    },
    {
      id: 'seg_0002', orgId, name: 'Lapsed — no booking in 12 months',
      description: 'Booked before but has gone quiet. Target with a win-back offer.',
      filters: [{ field: 'lastBookedAt', operator: 'lt', value: addDays(now, -365) }],
      memberCount: input.customers.filter((c) => (c.lastBookedAt ?? '') < addDays(now, -365)).length,
      lastEvaluatedAt: addMinutes(now, -180),
      syncTargets: ['app_0001'],
      ...stamps(addDays(now, -60)),
    },
    {
      id: 'seg_0003', orgId, name: 'SMS-consented locals',
      description: 'Opted into SMS and tagged as a local — the flash sale audience.',
      filters: [
        { field: 'marketingOptIn.sms', operator: 'eq', value: true },
        { field: 'tags', operator: 'contains', value: 'local' },
      ],
      memberCount: input.customers.filter((c) => c.marketingOptIn.sms && c.tags.includes('local')).length,
      lastEvaluatedAt: addMinutes(now, -60),
      syncTargets: [],
      ...stamps(addDays(now, -30)),
    },
    {
      id: 'seg_0004', orgId, name: 'Never left a review',
      description: 'Completed at least one trip but has not reviewed. Review-request audience.',
      filters: [
        { field: 'stats.completedCount', operator: 'gte', value: 1 },
        { field: 'stats.reviewsLeft', operator: 'eq', value: 0 },
      ],
      memberCount: input.customers.filter((c) => c.stats.completedCount >= 1 && c.stats.reviewsLeft === 0).length,
      lastEvaluatedAt: addMinutes(now, -240),
      syncTargets: [],
      ...stamps(addDays(now, -20)),
    },
  ];

  return {
    promoCodes,
    flashSales,
    recoveryCampaigns,
    waitlistConfigs,
    waitlistEntries,
    affiliates,
    membershipPlans,
    memberships,
    giftCards,
    dynamicPricingConfigs,
    priceRecommendations,
    shifts,
    payouts,
    terminals,
    segments,
  };
}
