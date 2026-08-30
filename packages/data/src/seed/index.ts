import type { AvailabilityBlock } from '@peek/core';
import type { Dataset } from '../dataset';
import { addDays, addMinutes, combine, dateKey } from '@peek/core';
import { createContext, stamps, type SeedContext } from './context';
import { seedFoundation } from './foundation';
import { seedCatalog } from './catalog';
import { seedOperations } from './operations';
import { seedBookings } from './bookings';
import { seedGrowth } from './growth';
import { seedConnect } from './connect';

export { createContext } from './context';
export type { SeedContext } from './context';

/**
 * Compose the full tenant dataset.
 *
 * Stages run in dependency order — you cannot price a booking before the
 * catalog exists, and you cannot recommend a price before there are sessions to
 * recommend against — which is why this is a pipeline rather than a bag of
 * independent generators.
 */
export function buildDataset(options: { seed?: number | string; now?: string; orgId?: string } = {}): Dataset {
  const ctx = createContext(options);

  const foundation = seedFoundation(ctx);
  const catalog = seedCatalog(ctx);
  const operations = seedOperations(ctx);

  const transactional = seedBookings(ctx, {
    products: catalog.products,
    ratePlans: catalog.ratePlans,
    addOns: catalog.addOns,
    fees: foundation.fees,
    taxRates: foundation.taxRates,
    policies: foundation.policies,
    pricingSchedules: catalog.pricingSchedules,
    resourceTypes: operations.resourceTypes,
    resources: operations.resources,
    staff: operations.staff,
    waiverTemplates: operations.waiverTemplates,
  });

  const growth = seedGrowth(ctx, {
    products: catalog.products,
    ratePlans: catalog.ratePlans,
    sessions: transactional.sessions,
    bookings: transactional.bookings,
    customers: transactional.customers,
    staff: operations.staff,
  });

  const connect = seedConnect(ctx, {
    products: catalog.products,
    bookings: transactional.bookings,
    customers: transactional.customers,
  });

  return {
    org: foundation.org,
    locations: foundation.locations,
    roles: foundation.roles,
    users: foundation.users,
    taxRates: foundation.taxRates,
    fees: foundation.fees,
    policies: foundation.policies,

    categories: catalog.categories,
    products: catalog.products,
    ratePlans: catalog.ratePlans,
    addOns: catalog.addOns,
    pricingSchedules: catalog.pricingSchedules,

    availabilityRules: catalog.availabilityRules,
    sessions: transactional.sessions,
    availabilityBlocks: buildBlocks(ctx),

    resourceTypes: operations.resourceTypes,
    resources: operations.resources,
    resourceAssignments: transactional.resourceAssignments,
    maintenance: operations.maintenance,
    damageReports: transactional.damageReports,

    customers: transactional.customers,
    segments: growth.segments,
    reviews: transactional.reviews,

    bookings: transactional.bookings,
    carts: transactional.carts,

    waiverTemplates: operations.waiverTemplates,
    waiverSignatures: transactional.waiverSignatures,

    payments: transactional.payments,
    payouts: growth.payouts,
    tips: transactional.tips,
    storeCredits: transactional.storeCredits,
    giftCards: growth.giftCards,
    terminals: growth.terminals,

    staff: operations.staff,
    shifts: growth.shifts,

    promoCodes: growth.promoCodes,
    flashSales: growth.flashSales,
    recoveryCampaigns: growth.recoveryCampaigns,
    waitlistConfigs: growth.waitlistConfigs,
    waitlistEntries: growth.waitlistEntries,
    affiliates: growth.affiliates,
    membershipPlans: growth.membershipPlans,
    memberships: growth.memberships,

    dynamicPricingConfigs: growth.dynamicPricingConfigs,
    priceRecommendations: growth.priceRecommendations,

    channels: connect.channels,
    channelListings: connect.channelListings,
    syncEvents: connect.syncEvents,
    appInstalls: connect.appInstalls,
    apiKeys: connect.apiKeys,
    webhooks: connect.webhooks,

    agents: connect.agents,
    agentRuns: connect.agentRuns,
    agentTasks: connect.agentTasks,
    workflows: connect.workflows,
    workflowRuns: connect.workflowRuns,

    messageTemplates: connect.messageTemplates,
    automations: connect.automations,
    threads: connect.threads,
    messages: connect.messages,
    notifications: connect.notifications,

    auditEvents: connect.auditEvents,
  } satisfies Dataset;
}

/** A few hand-placed blocks so the calendar shows real operational reality. */
function buildBlocks(ctx: SeedContext): AvailabilityBlock[] {
  const { orgId, now } = ctx;
  return [
    {
      id: 'blk_0001',
      orgId,
      locationId: 'loc_0002',
      resourceIds: [],
      startAt: combine(dateKey(addDays(now, 4)), '06:00'),
      endAt: combine(dateKey(addDays(now, 4)), '20:00'),
      reason: 'Harbor dredging — no launches all day',
      createdByUserId: 'user_0003',
      ...stamps(addDays(now, -6)),
    },
    {
      id: 'blk_0002',
      orgId,
      productId: 'prd_0008',
      locationId: 'loc_0001',
      resourceIds: [],
      startAt: combine(dateKey(addDays(now, 9)), '09:00'),
      endAt: combine(dateKey(addDays(now, 9)), '13:00'),
      reason: 'West Cliff Drive closed for the half marathon',
      createdByUserId: 'user_0002',
      ...stamps(addDays(now, -14)),
    },
    {
      id: 'blk_0003',
      orgId,
      locationId: 'loc_0001',
      resourceIds: [],
      startAt: combine(dateKey(addDays(now, 2)), '08:00'),
      endAt: combine(dateKey(addDays(now, 2)), '10:30'),
      reason: 'Staff training — safety refresher',
      createdByUserId: 'user_0002',
      ...stamps(addDays(now, -3)),
    },
    {
      id: 'blk_0004',
      orgId,
      locationId: 'loc_0001',
      resourceIds: [],
      startAt: addMinutes(now, 60 * 26),
      endAt: addMinutes(now, 60 * 30),
      reason: 'Private hire — corporate offsite, whole e-bike fleet',
      createdByUserId: 'user_0004',
      ...stamps(addDays(now, -1)),
    },
  ];
}
