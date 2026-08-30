import type {
  AddOn,
  Affiliate,
  Agent,
  AgentRun,
  AgentTask,
  AppInstall,
  AuditEvent,
  Automation,
  AvailabilityBlock,
  AvailabilityRule,
  ApiKey,
  Booking,
  Cart,
  Channel,
  ChannelListing,
  Customer,
  DamageReport,
  DynamicPricingConfig,
  Fee,
  FlashSale,
  GiftCard,
  ID,
  Location,
  MaintenanceWindow,
  Membership,
  MembershipPlan,
  Message,
  MessageTemplate,
  Notification,
  Organization,
  Payment,
  Payout,
  Policy,
  PriceRecommendation,
  PricingSchedule,
  Product,
  ProductCategory,
  PromoCode,
  RatePlan,
  RecoveryCampaign,
  Resource,
  ResourceAssignment,
  ResourceType,
  Review,
  Role,
  Segment,
  Session,
  ShiftStatus,
  Shift,
  StaffMember,
  StoreCredit,
  SyncEvent,
  TaxRate,
  Terminal,
  Thread,
  Tip,
  User,
  WaitlistConfig,
  WaitlistEntry,
  WaiverSignature,
  WaiverTemplate,
  WebhookEndpoint,
  Workflow,
  WorkflowRun,
} from '@peek/core';

/**
 * The complete in-memory shape of one tenant.
 *
 * This mirrors the SQL schema table-for-table. Swapping the in-memory
 * repository for a Postgres-backed one is a matter of implementing the same
 * `Repository` interface — no calling code changes.
 */
export interface Dataset {
  org: Organization;
  locations: Location[];
  roles: Role[];
  users: User[];
  taxRates: TaxRate[];
  fees: Fee[];
  policies: Policy[];

  categories: ProductCategory[];
  products: Product[];
  ratePlans: RatePlan[];
  addOns: AddOn[];
  pricingSchedules: PricingSchedule[];

  availabilityRules: AvailabilityRule[];
  sessions: Session[];
  availabilityBlocks: AvailabilityBlock[];

  resourceTypes: ResourceType[];
  resources: Resource[];
  resourceAssignments: ResourceAssignment[];
  maintenance: MaintenanceWindow[];
  damageReports: DamageReport[];

  customers: Customer[];
  segments: Segment[];
  reviews: Review[];

  bookings: Booking[];
  carts: Cart[];

  waiverTemplates: WaiverTemplate[];
  waiverSignatures: WaiverSignature[];

  payments: Payment[];
  payouts: Payout[];
  tips: Tip[];
  storeCredits: StoreCredit[];
  giftCards: GiftCard[];
  terminals: Terminal[];

  staff: StaffMember[];
  shifts: Shift[];

  promoCodes: PromoCode[];
  flashSales: FlashSale[];
  recoveryCampaigns: RecoveryCampaign[];
  waitlistConfigs: WaitlistConfig[];
  waitlistEntries: WaitlistEntry[];
  affiliates: Affiliate[];
  membershipPlans: MembershipPlan[];
  memberships: Membership[];

  dynamicPricingConfigs: DynamicPricingConfig[];
  priceRecommendations: PriceRecommendation[];

  channels: Channel[];
  channelListings: ChannelListing[];
  syncEvents: SyncEvent[];
  appInstalls: AppInstall[];
  apiKeys: ApiKey[];
  webhooks: WebhookEndpoint[];

  agents: Agent[];
  agentRuns: AgentRun[];
  agentTasks: AgentTask[];
  workflows: Workflow[];
  workflowRuns: WorkflowRun[];

  messageTemplates: MessageTemplate[];
  automations: Automation[];
  threads: Thread[];
  messages: Message[];
  notifications: Notification[];

  auditEvents: AuditEvent[];
}

export type DatasetKey = keyof Dataset;

/** Convenience index built once per dataset so lookups stay O(1). */
export interface DatasetIndex {
  productById: Map<ID, Product>;
  ratePlansByProduct: Map<ID, RatePlan[]>;
  ratePlanById: Map<ID, RatePlan>;
  addOnById: Map<ID, AddOn>;
  customerById: Map<ID, Customer>;
  bookingById: Map<ID, Booking>;
  locationById: Map<ID, Location>;
  resourceById: Map<ID, Resource>;
  resourceTypeById: Map<ID, ResourceType>;
  staffById: Map<ID, StaffMember>;
  policyById: Map<ID, Policy>;
  paymentsByBooking: Map<ID, Payment[]>;
  bookingsByCustomer: Map<ID, Booking[]>;
  assignmentsByResource: Map<ID, ResourceAssignment[]>;
  channelById: Map<ID, Channel>;
  agentById: Map<ID, Agent>;
}

export function buildIndex(data: Dataset): DatasetIndex {
  const ratePlansByProduct = new Map<ID, RatePlan[]>();
  for (const plan of data.ratePlans) {
    const list = ratePlansByProduct.get(plan.productId) ?? [];
    list.push(plan);
    ratePlansByProduct.set(plan.productId, list);
  }

  const paymentsByBooking = new Map<ID, Payment[]>();
  for (const payment of data.payments) {
    if (!payment.bookingId) continue;
    const list = paymentsByBooking.get(payment.bookingId) ?? [];
    list.push(payment);
    paymentsByBooking.set(payment.bookingId, list);
  }

  const bookingsByCustomer = new Map<ID, Booking[]>();
  for (const booking of data.bookings) {
    const list = bookingsByCustomer.get(booking.customerId) ?? [];
    list.push(booking);
    bookingsByCustomer.set(booking.customerId, list);
  }

  const assignmentsByResource = new Map<ID, ResourceAssignment[]>();
  for (const assignment of data.resourceAssignments) {
    const list = assignmentsByResource.get(assignment.resourceId) ?? [];
    list.push(assignment);
    assignmentsByResource.set(assignment.resourceId, list);
  }

  return {
    productById: toMap(data.products),
    ratePlansByProduct,
    ratePlanById: toMap(data.ratePlans),
    addOnById: toMap(data.addOns),
    customerById: toMap(data.customers),
    bookingById: toMap(data.bookings),
    locationById: toMap(data.locations),
    resourceById: toMap(data.resources),
    resourceTypeById: toMap(data.resourceTypes),
    staffById: toMap(data.staff),
    policyById: toMap(data.policies),
    paymentsByBooking,
    bookingsByCustomer,
    assignmentsByResource,
    channelById: toMap(data.channels),
    agentById: toMap(data.agents),
  };
}

function toMap<T extends { id: ID }>(items: T[]): Map<ID, T> {
  return new Map(items.map((item) => [item.id, item]));
}

export type { ShiftStatus };
