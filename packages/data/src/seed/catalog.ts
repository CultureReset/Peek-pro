import type {
  AddOn,
  AvailabilityRule,
  ID,
  Product,
  ProductCategory,
  PricingSchedule,
  RatePlan,
  Weekday,
} from '@peek/core';
import { addDays, dateKey } from '@peek/core';
import { stamps, type SeedContext } from './context';

const ALL_DAYS: Weekday[] = [0, 1, 2, 3, 4, 5, 6];
const WEEKEND: Weekday[] = [0, 6];

/**
 * Stage 2 — the sellable catalog.
 *
 * Deliberately covers all four booking models so the dashboard is exercised
 * end-to-end: hourly gear rentals (`duration`), guided departures with fixed
 * capacity (`timeslot`), week-long hires (`multi_day`) and an all-day pass
 * (`open_checkin`).
 */
export function seedCatalog(ctx: SeedContext) {
  const { orgId, now } = ctx;
  const created = addDays(now, -117);

  const categories: ProductCategory[] = [
    { id: 'cat_0001', orgId, name: 'Bikes', slug: 'bikes', description: 'Cruisers and e-bikes for the coastal trail.', sortOrder: 1, ...stamps(created) },
    { id: 'cat_0002', orgId, name: 'Water sports', slug: 'water-sports', description: 'Boards, kayaks and everything wet.', sortOrder: 2, ...stamps(created) },
    { id: 'cat_0003', orgId, name: 'Guided tours', slug: 'guided-tours', description: 'Small-group departures with a local guide.', sortOrder: 3, ...stamps(created) },
    { id: 'cat_0004', orgId, name: 'Lessons', slug: 'lessons', description: 'Learn to surf and paddle with certified instructors.', sortOrder: 4, ...stamps(created) },
    { id: 'cat_0005', orgId, name: 'Beach gear', slug: 'beach-gear', description: 'Chairs, umbrellas and day passes.', sortOrder: 5, ...stamps(created) },
  ];

  const products: Product[] = [];
  const ratePlans: RatePlan[] = [];

  /* ---------------------- duration rentals --------------------- */

  products.push(
    rentalProduct(ctx, {
      id: 'prd_0001',
      name: 'Beach Cruiser Bike',
      slug: 'beach-cruiser-bike',
      headline: 'Single-speed cruiser, basket and lock included',
      categoryId: 'cat_0001',
      resourceTypeId: 'rt_0001',
      capacity: 40,
      durationMinutes: 60,
      deposit: 7500,
      tags: ['bike', 'easy', 'family'],
      sortOrder: 1,
    }),
    rentalProduct(ctx, {
      id: 'prd_0002',
      name: 'Electric Bike',
      slug: 'electric-bike',
      headline: 'Class 1 pedal-assist, 40-mile range',
      categoryId: 'cat_0001',
      resourceTypeId: 'rt_0002',
      capacity: 18,
      durationMinutes: 60,
      deposit: 20000,
      tags: ['bike', 'electric', 'popular'],
      sortOrder: 2,
    }),
    rentalProduct(ctx, {
      id: 'prd_0003',
      name: 'Surfboard',
      slug: 'surfboard',
      headline: 'Soft-tops and performance shapes, leash included',
      categoryId: 'cat_0002',
      resourceTypeId: 'rt_0003',
      capacity: 35,
      durationMinutes: 60,
      deposit: 10000,
      tags: ['surf', 'water'],
      sortOrder: 3,
    }),
    rentalProduct(ctx, {
      id: 'prd_0004',
      name: 'Stand-Up Paddleboard',
      slug: 'stand-up-paddleboard',
      headline: 'Stable all-round SUPs with paddle and vest',
      categoryId: 'cat_0002',
      resourceTypeId: 'rt_0004',
      capacity: 24,
      durationMinutes: 60,
      deposit: 12500,
      tags: ['sup', 'water', 'beginner-friendly'],
      sortOrder: 4,
    }),
    rentalProduct(ctx, {
      id: 'prd_0005',
      name: 'Single Kayak',
      slug: 'single-kayak',
      headline: 'Sit-on-top kayak, paddle and PFD included',
      categoryId: 'cat_0002',
      resourceTypeId: 'rt_0005',
      capacity: 20,
      durationMinutes: 60,
      deposit: 12500,
      tags: ['kayak', 'water'],
      sortOrder: 5,
    }),
    rentalProduct(ctx, {
      id: 'prd_0006',
      name: 'Tandem Kayak',
      slug: 'tandem-kayak',
      headline: 'Two-seat kayak for pairs and parents with kids',
      categoryId: 'cat_0002',
      resourceTypeId: 'rt_0006',
      capacity: 12,
      durationMinutes: 60,
      deposit: 15000,
      tags: ['kayak', 'water', 'tandem'],
      sortOrder: 6,
    }),
  );

  // Duration rate plans: the hourly ladder that defines rental pricing.
  const rentalLadders: Record<ID, { name: string; tiers: [number, number, string][]; overage: number; cap: number; multiDayBps?: number }> = {
    prd_0001: { name: 'Cruiser', tiers: [[60, 1500, '1 hour'], [120, 2500, '2 hours'], [240, 3500, '4 hours']], overage: 800, cap: 4500 },
    prd_0002: { name: 'E-bike', tiers: [[60, 3500, '1 hour'], [120, 5500, '2 hours'], [240, 8500, '4 hours']], overage: 1800, cap: 11500 },
    prd_0003: { name: 'Surfboard', tiers: [[60, 2000, '1 hour'], [120, 3000, '2 hours'], [240, 4000, '4 hours']], overage: 900, cap: 5500, multiDayBps: 2000 },
    prd_0004: { name: 'Paddleboard', tiers: [[60, 2800, '1 hour'], [120, 4200, '2 hours'], [240, 6000, '4 hours']], overage: 1200, cap: 7500, multiDayBps: 1500 },
    prd_0005: { name: 'Single kayak', tiers: [[60, 3000, '1 hour'], [120, 4500, '2 hours'], [240, 6500, '4 hours']], overage: 1300, cap: 8000 },
    prd_0006: { name: 'Tandem kayak', tiers: [[60, 4500, '1 hour'], [120, 6500, '2 hours'], [240, 9000, '4 hours']], overage: 1800, cap: 11000 },
  };

  let planIndex = 1;
  for (const [productId, ladder] of Object.entries(rentalLadders)) {
    ratePlans.push({
      id: `rp_${String(planIndex++).padStart(4, '0')}`,
      orgId,
      productId,
      name: ladder.name,
      unitType: 'unit',
      basePrice: ladder.tiers[0][1],
      cost: Math.round(ladder.tiers[0][1] * 0.18),
      durationPricing: {
        tiers: ladder.tiers.map(([minutes, price, label]) => ({ minutes, price, label })),
        overageIncrementMinutes: 30,
        overagePrice: ladder.overage,
        dailyCap: ladder.cap,
        multiDayDiscountBps: ladder.multiDayBps,
        multiDayDiscountFromDay: ladder.multiDayBps ? 3 : undefined,
      },
      minQuantity: 1,
      maxQuantity: 10,
      consumesCapacity: true,
      sortOrder: 1,
      active: true,
      ...stamps(created),
    });
  }

  /* ------------------------ guided tours ----------------------- */

  products.push({
    id: 'prd_0007',
    orgId,
    name: 'Sunset Kayak Tour',
    slug: 'sunset-kayak-tour',
    headline: 'Paddle the Monterey Bay marine sanctuary at golden hour',
    description:
      'A two-hour guided paddle from the harbor out along the cliffs, timed so you are on the water for sunset. Sea otters and sea lions are near-daily sightings. No experience needed — we start with a 15-minute land briefing.',
    status: 'active',
    bookingModel: 'timeslot',
    capacityModel: 'per_participant',
    categoryId: 'cat_0003',
    locationIds: ['loc_0002'],
    images: [],
    defaultCapacity: 12,
    minParticipants: 2,
    maxParticipants: 12,
    minUnits: 1,
    maxUnits: 12,
    durationMinutes: 120,
    turnaroundMinutes: 45,
    cutoffMinutes: 180,
    bookingWindowDays: 120,
    ratePlanIds: [],
    addOnIds: ['add_0001', 'add_0004'],
    feeIds: ['fee_0001'],
    policyId: 'pol_0002',
    waiverTemplateId: 'wvt_0001',
    resourceRequirements: [
      { resourceTypeId: 'rt_0005', quantityPer: 1, basis: 'per_participant', required: true },
      { resourceTypeId: 'rt_0008', quantityPer: 1, basis: 'per_participant', required: true },
    ],
    whatsIncluded: ['Certified guide', 'Kayak, paddle and PFD', 'Dry bag', 'Post-paddle hot chocolate'],
    whatToBring: ['Clothes that can get wet', 'Sunglasses with a strap', 'Reef-safe sunscreen'],
    requirements: ['Minimum age 8', 'Must be able to swim 50m unaided'],
    meetingPoint: 'Blue kiosk, west dock, Santa Cruz Harbor',
    channelsEnabled: true,
    dynamicPricingEnabled: true,
    waitlistEnabled: true,
    tippingEnabled: true,
    sortOrder: 7,
    tags: ['tour', 'guided', 'sunset', 'bestseller'],
    ...stamps(created),
  });

  products.push({
    id: 'prd_0008',
    orgId,
    name: 'Coastal E-Bike Tour',
    slug: 'coastal-e-bike-tour',
    headline: 'Three hours along West Cliff Drive with a local guide',
    description:
      'Ride the coastal trail from the wharf out to Natural Bridges with stops at the surfing museum and the lighthouse. Pedal-assist means the hills disappear, so all fitness levels are welcome.',
    status: 'active',
    bookingModel: 'timeslot',
    capacityModel: 'per_participant',
    categoryId: 'cat_0003',
    locationIds: ['loc_0001'],
    images: [],
    defaultCapacity: 10,
    minParticipants: 2,
    maxParticipants: 10,
    minUnits: 1,
    maxUnits: 10,
    durationMinutes: 180,
    turnaroundMinutes: 60,
    cutoffMinutes: 240,
    bookingWindowDays: 120,
    ratePlanIds: [],
    addOnIds: ['add_0003', 'add_0004'],
    feeIds: ['fee_0001'],
    policyId: 'pol_0002',
    waiverTemplateId: 'wvt_0001',
    resourceRequirements: [
      { resourceTypeId: 'rt_0002', quantityPer: 1, basis: 'per_participant', required: true },
      { resourceTypeId: 'rt_0007', quantityPer: 1, basis: 'per_participant', required: true },
    ],
    whatsIncluded: ['Local guide', 'E-bike and helmet', 'Water bottle', 'Photo stops'],
    whatToBring: ['Closed-toe shoes', 'Layers — the coast is cool'],
    requirements: ['Minimum age 12', 'Minimum height 150cm'],
    meetingPoint: 'Beach Street Shop, outside the roll-up door',
    channelsEnabled: true,
    dynamicPricingEnabled: true,
    waitlistEnabled: true,
    tippingEnabled: true,
    sortOrder: 8,
    tags: ['tour', 'guided', 'bike', 'popular'],
    ...stamps(created),
  });

  products.push({
    id: 'prd_0009',
    orgId,
    name: 'Beginner Surf Lesson',
    slug: 'beginner-surf-lesson',
    headline: 'Stand up on your first wave, guaranteed',
    description:
      'Two hours at Cowell Beach — the gentlest break in Santa Cruz — with a maximum of four students per instructor. Board, wetsuit and rash guard included.',
    status: 'active',
    bookingModel: 'timeslot',
    capacityModel: 'per_participant',
    categoryId: 'cat_0004',
    locationIds: ['loc_0001'],
    images: [],
    defaultCapacity: 8,
    minParticipants: 1,
    maxParticipants: 8,
    minUnits: 1,
    maxUnits: 8,
    durationMinutes: 120,
    turnaroundMinutes: 30,
    cutoffMinutes: 240,
    bookingWindowDays: 90,
    ratePlanIds: [],
    addOnIds: ['add_0002', 'add_0004'],
    feeIds: ['fee_0001'],
    policyId: 'pol_0002',
    waiverTemplateId: 'wvt_0002',
    resourceRequirements: [
      { resourceTypeId: 'rt_0003', quantityPer: 1, basis: 'per_participant', required: true },
      { resourceTypeId: 'rt_0009', quantityPer: 1, basis: 'per_participant', required: true },
    ],
    whatsIncluded: ['Certified instructor', 'Soft-top board', 'Full wetsuit', 'Rash guard'],
    whatToBring: ['Swimwear to change into', 'Towel', 'Water'],
    requirements: ['Minimum age 7', 'Must be comfortable in waist-deep water'],
    meetingPoint: 'Cowell Beach, by the lifeguard tower',
    channelsEnabled: true,
    dynamicPricingEnabled: false,
    waitlistEnabled: true,
    tippingEnabled: true,
    sortOrder: 9,
    tags: ['lesson', 'surf', 'beginner'],
    ...stamps(created),
  });

  // Per-person rate plans for the guided products.
  const guidedPricing: [ID, [string, 'adult' | 'child' | 'senior', number, number | undefined, number | undefined][]][] = [
    ['prd_0007', [
      ['Adult', 'adult', 8900, 13, undefined],
      ['Child (8–12)', 'child', 6500, 8, 12],
      ['Senior (65+)', 'senior', 7900, 65, undefined],
    ]],
    ['prd_0008', [
      ['Adult', 'adult', 9500, 16, undefined],
      ['Youth (12–15)', 'child', 7500, 12, 15],
    ]],
    ['prd_0009', [
      ['Group lesson', 'adult', 11500, 7, undefined],
      ['Youth lesson', 'child', 9500, 7, 15],
    ]],
  ];

  for (const [productId, plans] of guidedPricing) {
    plans.forEach(([name, participantType, price, minAge, maxAge], index) => {
      ratePlans.push({
        id: `rp_${String(planIndex++).padStart(4, '0')}`,
        orgId,
        productId,
        name,
        unitType: 'person',
        participantType,
        basePrice: price,
        cost: Math.round(price * 0.34),
        minAge,
        maxAge,
        minQuantity: 0,
        maxQuantity: 12,
        consumesCapacity: true,
        sortOrder: index + 1,
        active: true,
        ...stamps(created),
      });
    });
  }

  /* --------------------- multi-day and pass -------------------- */

  products.push({
    id: 'prd_0010',
    orgId,
    name: 'Weekly Surfboard Hire',
    slug: 'weekly-surfboard-hire',
    headline: 'Keep a board for your whole trip',
    description:
      'Take a board for three days or more at a steep discount. Swap shapes any time during your hire at no extra cost.',
    status: 'active',
    bookingModel: 'multi_day',
    capacityModel: 'per_unit',
    categoryId: 'cat_0002',
    locationIds: ['loc_0001'],
    images: [],
    defaultCapacity: 15,
    minParticipants: 1,
    maxParticipants: 8,
    minUnits: 1,
    maxUnits: 6,
    durationMinutes: 4320,
    turnaroundMinutes: 120,
    cutoffMinutes: 120,
    bookingWindowDays: 180,
    ratePlanIds: [],
    addOnIds: ['add_0002'],
    feeIds: ['fee_0001'],
    policyId: 'pol_0001',
    waiverTemplateId: 'wvt_0002',
    resourceRequirements: [
      { resourceTypeId: 'rt_0003', quantityPer: 1, basis: 'per_unit', required: true },
    ],
    whatsIncluded: ['Board of your choice', 'Leash', 'Free shape swaps', 'Soft roof rack loan'],
    whatToBring: ['Photo ID for the deposit'],
    requirements: ['Refundable $150 hold on the card'],
    channelsEnabled: false,
    dynamicPricingEnabled: false,
    waitlistEnabled: false,
    tippingEnabled: false,
    sortOrder: 10,
    tags: ['surf', 'multi-day', 'value'],
    securityDeposit: {
      amount: 15000,
      method: 'hold',
      autoReleaseHours: 48,
      description: 'Refundable hold released 48 hours after the board comes back undamaged.',
    },
    ...stamps(created),
  });

  ratePlans.push({
    id: `rp_${String(planIndex++).padStart(4, '0')}`,
    orgId,
    productId: 'prd_0010',
    name: 'Board (per day)',
    unitType: 'unit',
    basePrice: 4500,
    cost: 700,
    durationPricing: {
      tiers: [{ minutes: 1440, price: 4500, label: '1 day' }],
      overageIncrementMinutes: 1440,
      overagePrice: 4500,
      dailyCap: 4500,
      multiDayDiscountBps: 3500,
      multiDayDiscountFromDay: 3,
    },
    minQuantity: 1,
    maxQuantity: 6,
    consumesCapacity: true,
    sortOrder: 1,
    active: true,
    ...stamps(created),
  });

  products.push({
    id: 'prd_0011',
    orgId,
    name: 'Beach Gear Day Pass',
    slug: 'beach-gear-day-pass',
    headline: 'Two chairs, an umbrella and a cooler, all day',
    description:
      'Turn up any time we are open, show your QR code and walk out with a full beach setup. Return it by close.',
    status: 'active',
    bookingModel: 'open_checkin',
    capacityModel: 'per_unit',
    categoryId: 'cat_0005',
    locationIds: ['loc_0001', 'loc_0002'],
    images: [],
    defaultCapacity: 30,
    minParticipants: 1,
    maxParticipants: 8,
    minUnits: 1,
    maxUnits: 5,
    durationMinutes: 480,
    turnaroundMinutes: 30,
    cutoffMinutes: 0,
    bookingWindowDays: 60,
    ratePlanIds: [],
    addOnIds: ['add_0005'],
    feeIds: ['fee_0001'],
    policyId: 'pol_0001',
    resourceRequirements: [
      { resourceTypeId: 'rt_0010', quantityPer: 1, basis: 'per_unit', required: true },
    ],
    whatsIncluded: ['2 beach chairs', 'Large umbrella', 'Soft cooler', 'Sand anchor'],
    whatToBring: [],
    requirements: [],
    channelsEnabled: false,
    dynamicPricingEnabled: false,
    waitlistEnabled: false,
    tippingEnabled: false,
    sortOrder: 11,
    tags: ['beach', 'day pass', 'family'],
    ...stamps(created),
  });

  ratePlans.push({
    id: `rp_${String(planIndex++).padStart(4, '0')}`,
    orgId,
    productId: 'prd_0011',
    name: 'Day pass set',
    unitType: 'unit',
    basePrice: 4000,
    cost: 400,
    minQuantity: 1,
    maxQuantity: 5,
    consumesCapacity: true,
    sortOrder: 1,
    active: true,
    ...stamps(created),
  });

  // A retired product, so the catalog shows realistic lifecycle states.
  products.push({
    id: 'prd_0012',
    orgId,
    name: 'Whale Watching Charter',
    slug: 'whale-watching-charter',
    headline: 'Retired — boat sold in the off-season',
    description: 'Kept for reporting history. No longer bookable.',
    status: 'archived',
    bookingModel: 'timeslot',
    capacityModel: 'per_participant',
    categoryId: 'cat_0003',
    locationIds: ['loc_0002'],
    images: [],
    defaultCapacity: 24,
    minParticipants: 6,
    maxParticipants: 24,
    minUnits: 1,
    maxUnits: 24,
    durationMinutes: 240,
    turnaroundMinutes: 60,
    cutoffMinutes: 720,
    bookingWindowDays: 180,
    ratePlanIds: [],
    addOnIds: [],
    feeIds: ['fee_0001'],
    policyId: 'pol_0002',
    resourceRequirements: [],
    whatsIncluded: [],
    whatToBring: [],
    requirements: [],
    channelsEnabled: false,
    dynamicPricingEnabled: false,
    waitlistEnabled: false,
    tippingEnabled: false,
    sortOrder: 12,
    tags: ['archived'],
    ...stamps(addDays(now, -300)),
  });

  ratePlans.push({
    id: `rp_${String(planIndex++).padStart(4, '0')}`,
    orgId,
    productId: 'prd_0012',
    name: 'Adult',
    unitType: 'person',
    participantType: 'adult',
    basePrice: 12500,
    minQuantity: 0,
    maxQuantity: 24,
    consumesCapacity: true,
    sortOrder: 1,
    active: false,
    ...stamps(addDays(now, -300)),
  });

  // Wire rate plan ids back onto their products.
  for (const product of products) {
    product.ratePlanIds = ratePlans.filter((p) => p.productId === product.id).map((p) => p.id);
  }

  /* --------------------------- add-ons ------------------------- */

  const addOns: AddOn[] = [
    {
      id: 'add_0001', orgId, name: 'Wetsuit hire', description: 'Full 4/3mm suit — the bay runs cold year round.',
      price: 1500, pricingBasis: 'per_participant', resourceTypeId: 'rt_0009', taxable: true,
      upsellAfterBooking: true, required: false, maxQuantity: 12, sortOrder: 1, active: true, ...stamps(created),
    },
    {
      id: 'add_0002', orgId, name: 'Roof rack loan', description: 'Soft racks and straps so you can drive the board home.',
      price: 1000, pricingBasis: 'per_booking', taxable: true, upsellAfterBooking: true,
      required: false, maxQuantity: 2, sortOrder: 2, active: true, ...stamps(created),
    },
    {
      id: 'add_0003', orgId, name: 'GoPro rental', description: 'Chest-mounted camera with an SD card you keep.',
      price: 2500, pricingBasis: 'per_booking', inventoryPerSession: 4, taxable: true,
      upsellAfterBooking: true, required: false, maxQuantity: 4, sortOrder: 3, active: true, ...stamps(created),
    },
    {
      id: 'add_0004', orgId, name: 'Guided photo package', description: 'Your guide shoots the trip; photos emailed same day.',
      price: 3500, pricingBasis: 'per_booking', taxable: true, upsellAfterBooking: true,
      required: false, maxQuantity: 1, sortOrder: 4, active: true, ...stamps(created),
    },
    {
      id: 'add_0005', orgId, name: 'Cooler restock', description: 'Ice and six bottles of water waiting in the cooler.',
      price: 1200, pricingBasis: 'per_unit', taxable: true, upsellAfterBooking: false,
      required: false, maxQuantity: 5, sortOrder: 5, active: true, ...stamps(created),
    },
    {
      id: 'add_0006', orgId, name: 'Bike lock upgrade', description: 'Heavy U-lock instead of the standard cable.',
      price: 500, pricingBasis: 'per_unit', taxable: true, upsellAfterBooking: false,
      required: false, maxQuantity: 10, sortOrder: 6, active: true, ...stamps(created),
    },
  ];

  for (const product of products) {
    if (product.categoryId === 'cat_0001' && product.bookingModel === 'duration') {
      product.addOnIds = ['add_0006'];
    }
    if (product.categoryId === 'cat_0002' && product.bookingModel === 'duration') {
      product.addOnIds = ['add_0001', 'add_0002'];
    }
  }

  /* ---------------------- pricing schedules -------------------- */

  const year = ctx.today.slice(0, 4);
  const nextYear = String(Number(year) + 1);

  const pricingSchedules: PricingSchedule[] = [
    {
      id: 'psc_0001',
      orgId,
      name: 'Summer peak season',
      description: 'Weekend and peak-month uplift across water sports and tours.',
      productIds: ['prd_0003', 'prd_0004', 'prd_0005', 'prd_0006', 'prd_0007', 'prd_0008'],
      priority: 10,
      active: true,
      rules: [
        {
          id: 'pr_0001',
          name: 'Peak season uplift (Jun–Aug)',
          adjustment: { mode: 'increase_percent', value: 1500 },
          dateRanges: [{ start: `${year}-06-01`, end: `${year}-08-31` }, { start: `${nextYear}-06-01`, end: `${nextYear}-08-31` }],
          weekdays: [],
          timeRanges: [],
          ratePlanIds: [],
          stackable: true,
          priority: 10,
        },
        {
          id: 'pr_0002',
          name: 'Weekend premium',
          adjustment: { mode: 'increase_percent', value: 1000 },
          dateRanges: [],
          weekdays: WEEKEND,
          timeRanges: [],
          ratePlanIds: [],
          stackable: true,
          priority: 20,
        },
      ],
      ...stamps(created),
    },
    {
      id: 'psc_0002',
      orgId,
      name: 'Midweek early-bird',
      description: 'Fill quiet Tuesday-to-Thursday mornings.',
      productIds: [],
      priority: 30,
      active: true,
      rules: [
        {
          id: 'pr_0003',
          name: 'Midweek morning discount',
          adjustment: { mode: 'decrease_percent', value: 1200 },
          dateRanges: [],
          weekdays: [2, 3, 4],
          timeRanges: [{ start: '08:00', end: '11:00' }],
          ratePlanIds: [],
          stackable: true,
          priority: 30,
        },
      ],
      ...stamps(addDays(now, -70)),
    },
    {
      id: 'psc_0003',
      orgId,
      name: 'Last-minute clearance',
      description: 'Discount perishable inventory booked inside 48 hours when a session is still half empty.',
      productIds: ['prd_0007', 'prd_0008', 'prd_0009'],
      priority: 40,
      active: true,
      rules: [
        {
          id: 'pr_0004',
          name: 'Inside 48h with spare capacity',
          adjustment: { mode: 'decrease_percent', value: 1500 },
          dateRanges: [],
          weekdays: [],
          timeRanges: [],
          ratePlanIds: [],
          leadTimeDaysMax: 2,
          remainingCapacityMin: 0.4,
          stackable: false,
          priority: 40,
        },
      ],
      ...stamps(addDays(now, -45)),
    },
    {
      id: 'psc_0004',
      orgId,
      name: 'Group discount',
      description: 'Parties of six or more get a standing 10% off.',
      productIds: [],
      priority: 25,
      active: true,
      rules: [
        {
          id: 'pr_0005',
          name: 'Six or more guests',
          adjustment: { mode: 'decrease_percent', value: 1000 },
          dateRanges: [],
          weekdays: [],
          timeRanges: [],
          ratePlanIds: [],
          minPartySize: 6,
          stackable: true,
          priority: 25,
        },
      ],
      ...stamps(addDays(now, -30)),
    },
  ];

  /* ---------------------- availability rules ------------------- */

  const seasonStart = dateKey(addDays(now, -200));
  const seasonEnd = dateKey(addDays(now, 300));
  let ruleIndex = 1;
  const availabilityRules: AvailabilityRule[] = [];

  const rentalProductIds = ['prd_0001', 'prd_0002', 'prd_0003', 'prd_0004', 'prd_0005', 'prd_0006'];
  for (const productId of rentalProductIds) {
    const isWater = ['prd_0004', 'prd_0005', 'prd_0006'].includes(productId);
    availabilityRules.push({
      id: `avr_${String(ruleIndex++).padStart(4, '0')}`,
      orgId,
      productId,
      locationId: isWater ? 'loc_0002' : 'loc_0001',
      name: 'Daily opening hours',
      startDate: seasonStart,
      endDate: seasonEnd,
      weekdays: ALL_DAYS,
      startTimes: [],
      windowStart: isWater ? '09:00' : '08:00',
      windowEnd: isWater ? '17:00' : '18:00',
      intervalMinutes: 30,
      active: true,
      priority: 100,
      ...stamps(created),
    });
  }

  availabilityRules.push(
    {
      id: `avr_${String(ruleIndex++).padStart(4, '0')}`,
      orgId,
      productId: 'prd_0007',
      locationId: 'loc_0002',
      name: 'Sunset departures',
      startDate: seasonStart,
      endDate: seasonEnd,
      weekdays: [0, 4, 5, 6],
      startTimes: ['17:30'],
      capacity: 12,
      active: true,
      priority: 100,
      ...stamps(created),
    },
    {
      id: `avr_${String(ruleIndex++).padStart(4, '0')}`,
      orgId,
      productId: 'prd_0008',
      locationId: 'loc_0001',
      name: 'Morning and afternoon tours',
      startDate: seasonStart,
      endDate: seasonEnd,
      weekdays: ALL_DAYS,
      startTimes: ['09:30', '13:30'],
      capacity: 10,
      active: true,
      priority: 100,
      ...stamps(created),
    },
    {
      id: `avr_${String(ruleIndex++).padStart(4, '0')}`,
      orgId,
      productId: 'prd_0009',
      locationId: 'loc_0001',
      name: 'Lesson slots',
      startDate: seasonStart,
      endDate: seasonEnd,
      weekdays: ALL_DAYS,
      startTimes: ['08:00', '11:00', '14:00'],
      capacity: 8,
      active: true,
      priority: 100,
      ...stamps(created),
    },
    {
      id: `avr_${String(ruleIndex++).padStart(4, '0')}`,
      orgId,
      productId: 'prd_0010',
      locationId: 'loc_0001',
      name: 'Multi-day pickups',
      startDate: seasonStart,
      endDate: seasonEnd,
      weekdays: ALL_DAYS,
      startTimes: [],
      windowStart: '08:00',
      windowEnd: '16:00',
      intervalMinutes: 60,
      capacity: 15,
      active: true,
      priority: 100,
      ...stamps(created),
    },
    {
      id: `avr_${String(ruleIndex++).padStart(4, '0')}`,
      orgId,
      productId: 'prd_0011',
      locationId: 'loc_0001',
      name: 'Day pass — open check-in',
      startDate: seasonStart,
      endDate: seasonEnd,
      weekdays: ALL_DAYS,
      startTimes: [],
      windowStart: '08:00',
      windowEnd: '10:00',
      intervalMinutes: 120,
      capacity: 30,
      active: true,
      priority: 100,
      ...stamps(created),
    },
  );

  return { categories, products, ratePlans, addOns, pricingSchedules, availabilityRules };
}

/** Shared shape for the six duration-priced gear rentals. */
function rentalProduct(
  ctx: SeedContext,
  spec: {
    id: ID;
    name: string;
    slug: string;
    headline: string;
    categoryId: ID;
    resourceTypeId: ID;
    capacity: number;
    durationMinutes: number;
    deposit: number;
    tags: string[];
    sortOrder: number;
  },
): Product {
  const created = addDays(ctx.now, -117);
  const isWater = spec.categoryId === 'cat_0002';

  return {
    id: spec.id,
    orgId: ctx.orgId,
    name: spec.name,
    slug: spec.slug,
    headline: spec.headline,
    description: `${spec.headline}. Pick your start time and how long you want it — we price by the hour with a daily cap, so a full day never costs more than the day rate.`,
    status: 'active',
    bookingModel: 'duration',
    capacityModel: 'per_unit',
    categoryId: spec.categoryId,
    locationIds: isWater ? ['loc_0002', 'loc_0001'] : ['loc_0001'],
    images: [],
    defaultCapacity: spec.capacity,
    minParticipants: 1,
    maxParticipants: 12,
    minUnits: 1,
    maxUnits: 10,
    durationMinutes: spec.durationMinutes,
    turnaroundMinutes: 15,
    cutoffMinutes: 30,
    bookingWindowDays: 120,
    ratePlanIds: [],
    addOnIds: [],
    feeIds: ['fee_0001'],
    policyId: 'pol_0001',
    waiverTemplateId: isWater ? 'wvt_0002' : 'wvt_0001',
    resourceRequirements: [
      { resourceTypeId: spec.resourceTypeId, quantityPer: 1, basis: 'per_unit', required: true },
    ],
    whatsIncluded: isWater ? ['Paddle', 'Personal flotation device'] : ['Helmet', 'Cable lock'],
    whatToBring: ['Photo ID', 'Payment card for the refundable hold'],
    requirements: [`Refundable $${(spec.deposit / 100).toFixed(0)} hold on the card`],
    channelsEnabled: false,
    dynamicPricingEnabled: spec.id === 'prd_0002',
    waitlistEnabled: true,
    tippingEnabled: false,
    sortOrder: spec.sortOrder,
    tags: spec.tags,
    securityDeposit: {
      amount: spec.deposit,
      method: 'hold',
      autoReleaseHours: 24,
      description: 'Authorized at pickup and released automatically once the gear is back.',
    },
    ...stamps(created),
  };
}
