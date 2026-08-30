import type {
  Fee,
  Location,
  Organization,
  Policy,
  Role,
  TaxRate,
  User,
} from '@peek/core';
import { addDays } from '@peek/core';
import { avatarFor, stamps, type SeedContext } from './context';

/**
 * Stage 1 — the tenant itself.
 *
 * The demo operator is a multi-location coastal rental company: boards, bikes,
 * kayaks and guided tours. It exercises every booking model in the domain
 * (duration, timeslot, multi-day and open check-in) rather than just one.
 */
export function seedFoundation(ctx: SeedContext) {
  const { orgId, now } = ctx;

  const org: Organization = {
    id: orgId,
    name: 'Bayside Board & Bike',
    legalName: 'Bayside Coastal Rentals LLC',
    slug: 'bayside-board-and-bike',
    vertical: 'rentals',
    currency: 'USD',
    timezone: ctx.timezone,
    locale: 'en-US',
    contact: { email: 'hello@baysideboardandbike.com', phone: '+1 (831) 555-0142' },
    address: {
      line1: '210 Beach Street',
      city: 'Santa Cruz',
      region: 'CA',
      postalCode: '95060',
      country: 'US',
      lat: 36.9636,
      lng: -122.0177,
    },
    branding: {
      primaryColor: '#0d7d8f',
      accentColor: '#f0803c',
      bookingFlowTheme: 'imageLed',
      emailFromName: 'Bayside Board & Bike',
      emailReplyTo: 'hello@baysideboardandbike.com',
    },
    plan: 'pro',
    // These switches are read by the module registry; flipping one here removes
    // the module from navigation, routing and the command palette at once.
    features: {
      pos: true,
      waivers: true,
      channels: true,
      waitlists: true,
      affiliates: true,
      memberships: true,
      digital_workforce: true,
      dynamic_pricing: true,
      tipping: true,
      protection: true,
    },
    onboarding: {
      startedAt: addDays(now, -120),
      completedAt: addDays(now, -96),
      steps: [
        step('company_profile', 'Add your company details', 'Name, contact, timezone and branding.', '/settings', 5, 'done', now, -120),
        step('add_location', 'Set up your locations', 'Where guests pick up gear and tours depart from.', '/settings/locations', 8, 'done', now, -119),
        step('build_catalog', 'Build your catalog', 'Create rentals and tours with rates and add-ons.', '/catalog', 25, 'done', now, -117),
        step('set_availability', 'Set availability', 'Opening hours, seasons and departure times.', '/availability', 15, 'done', now, -114),
        step('connect_payments', 'Connect payments', 'Take cards, deposits, tips and payouts.', '/payments', 10, 'done', now, -112),
        step('upload_waiver', 'Add your waiver', 'Guests sign digitally before they arrive.', '/waivers/templates', 12, 'done', now, -110),
        step('invite_staff', 'Invite your team', 'Give guides and front desk the access they need.', '/settings/users', 6, 'done', now, -108),
        step('embed_booking_flow', 'Embed the booking flow', 'Add the booking widget to your website.', '/settings/booking-flow', 10, 'done', now, -104),
        step('connect_channels', 'Connect sales channels', 'Distribute to Viator, GetYourGuide and more.', '/channels', 20, 'done', now, -99),
        step('go_live', 'Go live', 'Take your first real booking.', '/', 2, 'done', now, -96),
      ],
    },
    ...stamps(addDays(now, -120)),
  };

  const locations: Location[] = [
    {
      id: 'loc_0001',
      orgId,
      name: 'Beach Street Shop',
      code: 'BEACH',
      address: {
        line1: '210 Beach Street',
        city: 'Santa Cruz',
        region: 'CA',
        postalCode: '95060',
        country: 'US',
        lat: 36.9636,
        lng: -122.0177,
      },
      timezone: ctx.timezone,
      phone: '+1 (831) 555-0142',
      status: 'active',
      hours: weeklyHours('08:00', '18:00'),
      posEnabled: true,
      meetingInstructions:
        'Check in at the orange container next to the boardwalk entrance. Parking is free for the first hour in Lot 4.',
      ...stamps(addDays(now, -119)),
    },
    {
      id: 'loc_0002',
      orgId,
      name: 'Harbor Kiosk',
      code: 'HARBOR',
      address: {
        line1: '1 Harbor Way',
        city: 'Santa Cruz',
        region: 'CA',
        postalCode: '95062',
        country: 'US',
        lat: 36.9628,
        lng: -121.9905,
      },
      timezone: ctx.timezone,
      phone: '+1 (831) 555-0177',
      status: 'active',
      hours: weeklyHours('09:00', '17:00'),
      posEnabled: true,
      meetingInstructions: 'Meet at the blue kiosk on the west dock, 15 minutes before departure.',
      ...stamps(addDays(now, -95)),
    },
    {
      id: 'loc_0003',
      orgId,
      name: 'Capitola Seasonal Stand',
      code: 'CAPITOLA',
      address: {
        line1: '400 Esplanade',
        city: 'Capitola',
        region: 'CA',
        postalCode: '95010',
        country: 'US',
        lat: 36.9722,
        lng: -121.9531,
      },
      timezone: ctx.timezone,
      status: 'seasonal_closed',
      hours: weeklyHours('10:00', '17:00'),
      posEnabled: false,
      ...stamps(addDays(now, -60)),
    },
  ];

  /* --------------------------- roles --------------------------- */

  const roles: Role[] = [
    {
      id: 'role_0001',
      orgId,
      name: 'Owner',
      description: 'Full access to every module, including billing and developer tools.',
      permissions: ['*'],
      system: true,
      ...stamps(addDays(now, -120)),
    },
    {
      id: 'role_0002',
      orgId,
      name: 'Manager',
      description: 'Runs day-to-day operations; can refund and configure most modules.',
      permissions: [
        'home:*', 'bookings:*', 'calendar:*', 'manifest:*', 'pos:*', 'resources:*',
        'staff:*', 'catalog:*', 'availability:*', 'pricing:*', 'customers:*',
        'waivers:*', 'payments:*', 'reports:*', 'marketing:*', 'waitlists:*',
        'affiliates:*', 'memberships:*', 'communications:*', 'channels:view',
        'apps:view', 'workforce:*', 'settings:view',
      ],
      system: true,
      ...stamps(addDays(now, -120)),
    },
    {
      id: 'role_0003',
      orgId,
      name: 'Front desk',
      description: 'Takes bookings and payments, checks guests in. Cannot change pricing.',
      permissions: [
        'home:view', 'bookings:view', 'bookings:create', 'bookings:edit',
        'calendar:view', 'manifest:*', 'pos:*', 'resources:view', 'customers:view',
        'customers:create', 'customers:edit', 'waivers:view', 'payments:view',
        'communications:view', 'communications:create',
      ],
      system: true,
      ...stamps(addDays(now, -120)),
    },
    {
      id: 'role_0004',
      orgId,
      name: 'Guide',
      description: 'Sees only their own manifests and can check guests in from mobile.',
      permissions: ['home:view', 'manifest:view', 'manifest:edit', 'calendar:view', 'bookings:view'],
      system: true,
      ...stamps(addDays(now, -120)),
    },
    {
      id: 'role_0005',
      orgId,
      name: 'Accountant',
      description: 'Read-only access to money: payments, payouts and reports.',
      permissions: ['home:view', 'payments:view', 'payments:export', 'reports:*', 'bookings:view'],
      system: false,
      ...stamps(addDays(now, -70)),
    },
  ];

  /* --------------------------- users --------------------------- */

  const userSeeds: [string, string, string, string, string][] = [
    ['user_0001', 'Dana Whitfield', 'dana@baysideboardandbike.com', 'role_0001', 'Owner'],
    ['user_0002', 'Marcus Okafor', 'marcus@baysideboardandbike.com', 'role_0002', 'Operations Manager'],
    ['user_0003', 'Priya Ramachandran', 'priya@baysideboardandbike.com', 'role_0002', 'Harbor Manager'],
    ['user_0004', 'Jonah Byrne', 'jonah@baysideboardandbike.com', 'role_0003', 'Front Desk'],
    ['user_0005', 'Camila Rosales', 'camila@baysideboardandbike.com', 'role_0003', 'Front Desk'],
    ['user_0006', 'Theo Lindqvist', 'theo@baysideboardandbike.com', 'role_0004', 'Lead Guide'],
    ['user_0007', 'Nina Sorensen', 'nina@sorensenbooks.com', 'role_0005', 'Bookkeeper'],
  ];

  const users: User[] = userSeeds.map(([id, name, email, roleId], index) => {
    const [firstName, lastName] = name.split(' ');
    return {
      id,
      orgId,
      name,
      email,
      phone: `+1 (831) 555-0${200 + index}`,
      avatarUrl: avatarFor(firstName, lastName),
      roleId,
      status: index === 6 ? 'invited' : 'active',
      lastActiveAt: addDays(now, -ctx.rng.int(0, 6)),
      locationIds: id === 'user_0003' ? ['loc_0002'] : [],
      ...stamps(addDays(now, -110 + index)),
    };
  });

  /* ----------------------- taxes and fees ---------------------- */

  const taxRates: TaxRate[] = [
    {
      id: 'tax_0001',
      orgId,
      name: 'CA sales tax',
      rateBps: 925,
      inclusive: false,
      appliesTo: ['base', 'addons'],
      locationIds: [],
      active: true,
      ...stamps(addDays(now, -118)),
    },
    {
      id: 'tax_0002',
      orgId,
      name: 'Santa Cruz tourism assessment',
      rateBps: 150,
      inclusive: false,
      appliesTo: ['base'],
      locationIds: ['loc_0001', 'loc_0002'],
      active: true,
      ...stamps(addDays(now, -118)),
    },
  ];

  const fees: Fee[] = [
    {
      id: 'fee_0001',
      orgId,
      name: 'Booking fee',
      description: 'Covers payment processing and booking support.',
      kind: 'service',
      calculation: 'percent',
      value: 450,
      payer: 'guest',
      taxable: false,
      productIds: [],
      optional: false,
      active: true,
      ...stamps(addDays(now, -118)),
    },
    {
      id: 'fee_0002',
      orgId,
      name: 'Equipment damage waiver',
      description: 'Optional coverage that caps the guest liability at $50.',
      kind: 'damage_waiver',
      calculation: 'per_unit_per_day',
      value: 700,
      payer: 'guest',
      taxable: true,
      productIds: [],
      optional: true,
      active: true,
      ...stamps(addDays(now, -117)),
    },
    {
      id: 'fee_0003',
      orgId,
      name: 'Beach delivery',
      description: 'We bring the gear to your spot on the sand.',
      kind: 'delivery',
      calculation: 'flat',
      value: 2500,
      payer: 'guest',
      taxable: true,
      productIds: [],
      optional: true,
      active: true,
      ...stamps(addDays(now, -80)),
    },
    {
      id: 'fee_0004',
      orgId,
      name: 'Late return fee',
      description: 'Charged per 30 minutes past the agreed return time.',
      kind: 'late_return',
      calculation: 'flat',
      value: 1500,
      payer: 'guest',
      taxable: false,
      productIds: [],
      optional: true,
      active: true,
      ...stamps(addDays(now, -80)),
    },
  ];

  /* -------------------------- policies ------------------------- */

  const policies: Policy[] = [
    {
      id: 'pol_0001',
      orgId,
      name: 'Standard rental policy',
      description: 'Free cancellation up to 24 hours before pickup.',
      cancellationWindows: [
        { hoursBefore: 24, refundPercent: 100, fee: 0, label: 'More than 24 hours before' },
        { hoursBefore: 4, refundPercent: 50, fee: 0, label: '4–24 hours before' },
        { hoursBefore: 0, refundPercent: 0, fee: 0, label: 'Less than 4 hours before' },
      ],
      rescheduleWindows: [
        { hoursBefore: 12, refundPercent: 100, fee: 0, label: 'More than 12 hours before' },
        { hoursBefore: 2, refundPercent: 100, fee: 1000, label: '2–12 hours before' },
      ],
      allowSelfReschedule: true,
      rescheduleFee: 1000,
      preferStoreCredit: false,
      storeCreditExpiryDays: 365,
      isDefault: true,
      ...stamps(addDays(now, -117)),
    },
    {
      id: 'pol_0002',
      orgId,
      name: 'Guided tour policy',
      description: 'Guided departures need 48 hours notice because guides are rostered.',
      cancellationWindows: [
        { hoursBefore: 48, refundPercent: 100, fee: 0, label: 'More than 48 hours before' },
        { hoursBefore: 24, refundPercent: 75, fee: 500, label: '24–48 hours before' },
        { hoursBefore: 0, refundPercent: 0, fee: 0, label: 'Less than 24 hours before' },
      ],
      rescheduleWindows: [
        { hoursBefore: 24, refundPercent: 100, fee: 0, label: 'More than 24 hours before' },
      ],
      allowSelfReschedule: true,
      rescheduleFee: 1500,
      preferStoreCredit: true,
      storeCreditExpiryDays: 540,
      isDefault: false,
      ...stamps(addDays(now, -117)),
    },
    {
      id: 'pol_0003',
      orgId,
      name: 'Peak season non-refundable',
      description: 'Discounted peak-season rate with no refunds; reschedule only.',
      cancellationWindows: [],
      rescheduleWindows: [
        { hoursBefore: 48, refundPercent: 100, fee: 2500, label: 'More than 48 hours before' },
      ],
      allowSelfReschedule: true,
      rescheduleFee: 2500,
      preferStoreCredit: true,
      storeCreditExpiryDays: 365,
      isDefault: false,
      ...stamps(addDays(now, -60)),
    },
  ];

  return { org, locations, roles, users, taxRates, fees, policies };
}

function weeklyHours(opensAt: string, closesAt: string) {
  return [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    weekday: weekday as 0 | 1 | 2 | 3 | 4 | 5 | 6,
    opensAt,
    closesAt,
    closed: false,
  }));
}

function step(
  key: Organization['onboarding']['steps'][number]['key'],
  label: string,
  description: string,
  href: string,
  estimateMinutes: number,
  status: 'todo' | 'in_progress' | 'done' | 'skipped',
  now: string,
  dayOffset: number,
) {
  return {
    key,
    label,
    description,
    href,
    estimateMinutes,
    status,
    completedAt: status === 'done' ? addDays(now, dayOffset) : undefined,
  };
}
