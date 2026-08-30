import type {
  AddOn,
  AvailabilityBlock,
  AvailabilityRule,
  DurationPricing,
  Fee,
  ID,
  ISODateTime,
  Policy,
  PolicyWindow,
  PricingRule,
  PricingSchedule,
  Product,
  ProductCategory,
  RatePlan,
  TaxRate,
} from '@peek/core';
import { slugify } from '@peek/core';
import type { Repository } from './repository';
import { audit, fail, nextId, ok } from './mutations';
import type { MutationContext, MutationResult } from './mutations';

/**
 * The configuration write path.
 *
 * Bookings change the world for one guest; configuration changes it for every
 * guest who books afterwards. That difference shows up here as validation:
 * a booking mutation mostly checks that the thing being asked for is still
 * available, whereas these check that the *shape* being saved cannot produce
 * nonsense downstream — a duration ladder that charges less for longer, a
 * policy that refunds more the later you cancel, a tax over 100%.
 *
 * Catching that at the write is the only place it can be caught cheaply. The
 * pricing engine has to assume its inputs are sane; if a ladder is saved
 * inverted, nothing throws — the business just quietly undercharges until
 * somebody reads a report closely.
 */

/* ------------------------------------------------------------------ *
 * Shared validation
 * ------------------------------------------------------------------ */

function touch<T extends { updatedAt: ISODateTime }>(entity: T, now: ISODateTime): T {
  entity.updatedAt = now;
  return entity;
}

function stamp(ctx: MutationContext): ISODateTime {
  return ctx.now ?? new Date().toISOString();
}

/** Non-negative integer cents. Rejects the float that would round badly later. */
function invalidMoney(value: unknown): boolean {
  return typeof value !== 'number' || !Number.isInteger(value) || value < 0;
}

function uniqueSlug(existing: { id: ID; slug: string }[], desired: string, selfId?: ID): string {
  const base = slugify(desired) || 'item';
  let candidate = base;
  let suffix = 2;
  while (existing.some((entry) => entry.slug === candidate && entry.id !== selfId)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

/* ------------------------------------------------------------------ *
 * Products
 * ------------------------------------------------------------------ */

export interface ProductDraft {
  name: string;
  headline: string;
  description: string;
  status: Product['status'];
  bookingModel: Product['bookingModel'];
  capacityModel: Product['capacityModel'];
  categoryId?: ID;
  locationIds: ID[];
  defaultCapacity: number;
  minParticipants: number;
  maxParticipants: number;
  minUnits: number;
  maxUnits: number;
  durationMinutes: number;
  turnaroundMinutes: number;
  cutoffMinutes: number;
  bookingWindowDays: number;
  policyId: ID;
  waiverTemplateId?: ID;
  feeIds: ID[];
  meetingPoint?: string;
  whatsIncluded: string[];
  whatToBring: string[];
  requirements: string[];
  securityDeposit?: Product['securityDeposit'];
  channelsEnabled: boolean;
  dynamicPricingEnabled: boolean;
  waitlistEnabled: boolean;
  tippingEnabled: boolean;
  tags: string[];
}

function validateProduct(
  repo: Repository,
  draft: Partial<ProductDraft>,
): Record<string, string> {
  const errors: Record<string, string> = {};

  if (draft.name !== undefined && draft.name.trim().length < 2) {
    errors.name = 'Give the product a name guests will recognise.';
  }
  if (draft.defaultCapacity !== undefined && draft.defaultCapacity < 1) {
    errors.defaultCapacity = 'Capacity must be at least 1.';
  }
  if (
    draft.minParticipants !== undefined &&
    draft.maxParticipants !== undefined &&
    draft.minParticipants > draft.maxParticipants
  ) {
    errors.minParticipants = 'Minimum party size cannot exceed the maximum.';
  }
  if (draft.durationMinutes !== undefined && draft.durationMinutes < 5) {
    errors.durationMinutes = 'Duration must be at least 5 minutes.';
  }
  if (draft.bookingWindowDays !== undefined && draft.bookingWindowDays < 1) {
    errors.bookingWindowDays = 'Guests need at least one day of booking window.';
  }
  if (draft.policyId !== undefined && !repo.index.policyById.get(draft.policyId)) {
    errors.policyId = 'That cancellation policy no longer exists.';
  }
  if (draft.locationIds !== undefined) {
    if (draft.locationIds.length === 0) {
      errors.locationIds = 'A product has to run from at least one location.';
    } else {
      const missing = draft.locationIds.find((id) => !repo.index.locationById.get(id));
      if (missing) errors.locationIds = 'One of the selected locations no longer exists.';
    }
  }
  if (draft.securityDeposit && invalidMoney(draft.securityDeposit.amount)) {
    errors.securityDeposit = 'The deposit must be a whole amount.';
  }

  // A cutoff longer than the booking window closes sales before they open.
  const cutoffDays = (draft.cutoffMinutes ?? 0) / (60 * 24);
  if (draft.bookingWindowDays !== undefined && cutoffDays > draft.bookingWindowDays) {
    errors.cutoffMinutes = 'The booking cutoff is longer than the booking window — nothing would ever be sellable.';
  }

  return errors;
}

export function createProduct(
  repo: Repository,
  draft: ProductDraft,
  ctx: MutationContext,
): MutationResult<Product> {
  const errors = validateProduct(repo, draft);
  if (Object.keys(errors).length > 0) return fail('Please fix the highlighted fields.', errors);

  const now = stamp(ctx);
  const product: Product = {
    id: nextId('prd'),
    orgId: repo.orgId,
    slug: uniqueSlug(repo.data.products, draft.name),
    images: [],
    ratePlanIds: [],
    addOnIds: [],
    resourceRequirements: [],
    sortOrder: repo.data.products.length + 1,
    createdAt: now,
    updatedAt: now,
    ...draft,
  };

  repo.data.products.push(product);
  repo.reindex();

  audit(repo, ctx, {
    action: 'product.created',
    entityType: 'product',
    entityId: product.id,
    summary: `Created product “${product.name}”`,
  });

  return ok(product);
}

export function updateProduct(
  repo: Repository,
  productId: ID,
  patch: Partial<ProductDraft>,
  ctx: MutationContext,
): MutationResult<Product> {
  const product = repo.index.productById.get(productId);
  if (!product) return fail('That product no longer exists.');

  const errors = validateProduct(repo, patch);
  if (Object.keys(errors).length > 0) return fail('Please fix the highlighted fields.', errors);

  // Publishing has prerequisites that a draft does not. Enforce them here
  // rather than letting an unsellable product reach the storefront.
  const nextStatus = patch.status ?? product.status;
  if (nextStatus === 'active') {
    const plans = repo.index.ratePlansByProduct.get(productId) ?? [];
    if (plans.filter((plan) => plan.active).length === 0) {
      return fail('Add at least one active rate plan before publishing.', {
        status: 'Nothing is priced, so nobody could buy this.',
      });
    }
    const rules = repo.data.availabilityRules.filter(
      (rule) => rule.productId === productId && rule.active,
    );
    if (rules.length === 0) {
      return fail('Add an availability rule before publishing.', {
        status: 'With no availability rule this product never generates a bookable slot.',
      });
    }
  }

  const before = { ...product };
  Object.assign(product, patch);
  if (patch.name && patch.name !== before.name) {
    product.slug = uniqueSlug(repo.data.products, patch.name, product.id);
  }
  touch(product, stamp(ctx));
  repo.reindex();

  const changed = Object.keys(patch).filter(
    (key) =>
      JSON.stringify((before as Record<string, unknown>)[key]) !==
      JSON.stringify((product as unknown as Record<string, unknown>)[key]),
  );

  audit(repo, ctx, {
    action: 'product.updated',
    entityType: 'product',
    entityId: product.id,
    summary:
      changed.length > 0
        ? `Updated ${changed.join(', ')} on “${product.name}”`
        : `Saved “${product.name}” with no changes`,
    metadata: { changed },
  });

  return ok(product);
}

/**
 * Archiving is deliberately not deletion. A product with historical bookings
 * is referenced by every one of those records; removing the row would leave
 * reports unable to name what was sold.
 */
export function archiveProduct(
  repo: Repository,
  productId: ID,
  ctx: MutationContext,
): MutationResult<Product> {
  const product = repo.index.productById.get(productId);
  if (!product) return fail('That product no longer exists.');

  const now = stamp(ctx);
  const future = repo.data.bookings.filter(
    (booking) =>
      booking.startAt > now &&
      (booking.status === 'confirmed' || booking.status === 'pending') &&
      booking.items.some((item) => item.productId === productId),
  );
  if (future.length > 0) {
    return fail(
      `${future.length} upcoming booking${future.length === 1 ? '' : 's'} still reference this product. Cancel or move them first.`,
    );
  }

  product.status = 'archived';
  touch(product, now);

  // Stop generating slots for something nobody can buy.
  for (const rule of repo.data.availabilityRules) {
    if (rule.productId === productId) rule.active = false;
  }
  repo.reindex();

  audit(repo, ctx, {
    action: 'product.archived',
    entityType: 'product',
    entityId: product.id,
    summary: `Archived “${product.name}” and paused its availability rules`,
  });

  return ok(product);
}

/* ------------------------------------------------------------------ *
 * Rate plans
 * ------------------------------------------------------------------ */

export interface RatePlanDraft {
  name: string;
  unitType: RatePlan['unitType'];
  participantType?: RatePlan['participantType'];
  basePrice: number;
  cost?: number;
  durationPricing?: DurationPricing;
  minAge?: number;
  maxAge?: number;
  minQuantity: number;
  maxQuantity: number;
  consumesCapacity: boolean;
  groupSize?: number;
  active: boolean;
}

/**
 * A duration ladder that is not monotonic is the single most damaging thing an
 * operator can save by accident: two hours cheaper than one means every guest
 * who reads the price list books the longer slot.
 */
function validateDurationPricing(pricing: DurationPricing): Record<string, string> {
  const errors: Record<string, string> = {};

  if (pricing.tiers.length === 0) {
    errors.tiers = 'A duration ladder needs at least one tier.';
    return errors;
  }

  const sorted = [...pricing.tiers].sort((a, b) => a.minutes - b.minutes);
  for (let i = 0; i < sorted.length; i += 1) {
    const tier = sorted[i]!;
    if (tier.minutes <= 0) {
      errors.tiers = 'Every tier needs a positive duration.';
      break;
    }
    if (invalidMoney(tier.price)) {
      errors.tiers = 'Tier prices must be whole amounts.';
      break;
    }
    const previous = sorted[i - 1];
    if (previous && tier.price < previous.price) {
      errors.tiers = `“${tier.label}” costs less than the shorter “${previous.label}”. Longer rentals must not get cheaper.`;
      break;
    }
    if (previous && tier.minutes === previous.minutes) {
      errors.tiers = 'Two tiers share the same duration.';
      break;
    }
  }

  if (pricing.overageIncrementMinutes <= 0) {
    errors.overageIncrementMinutes = 'The overage increment must be positive.';
  }
  if (invalidMoney(pricing.overagePrice)) {
    errors.overagePrice = 'The overage price must be a whole amount.';
  }

  const longest = sorted[sorted.length - 1]!;
  if (pricing.dailyCap !== undefined) {
    if (invalidMoney(pricing.dailyCap)) {
      errors.dailyCap = 'The daily cap must be a whole amount.';
    } else if (pricing.dailyCap < longest.price) {
      errors.dailyCap = `The cap is below the “${longest.label}” tier, so that tier could never be charged.`;
    }
  }
  if (pricing.multiDayDiscountBps !== undefined) {
    if (pricing.multiDayDiscountBps < 0 || pricing.multiDayDiscountBps > 10_000) {
      errors.multiDayDiscountBps = 'A discount has to sit between 0% and 100%.';
    }
    if ((pricing.multiDayDiscountFromDay ?? 0) < 2) {
      errors.multiDayDiscountFromDay = 'Multi-day discounts start on day 2 at the earliest.';
    }
  }

  return errors;
}

function validateRatePlan(draft: Partial<RatePlanDraft>): Record<string, string> {
  const errors: Record<string, string> = {};

  if (draft.name !== undefined && draft.name.trim().length < 1) {
    errors.name = 'Name this rate.';
  }
  if (draft.basePrice !== undefined && invalidMoney(draft.basePrice)) {
    errors.basePrice = 'Enter a whole amount.';
  }
  if (draft.cost !== undefined && invalidMoney(draft.cost)) {
    errors.cost = 'Enter a whole amount.';
  }
  if (
    draft.cost !== undefined &&
    draft.basePrice !== undefined &&
    draft.cost > draft.basePrice
  ) {
    // Not fatal — loss leaders exist — but the operator should be told.
    errors.cost = 'Cost is above price, so every sale loses money. Save again to confirm.';
  }
  if (
    draft.minQuantity !== undefined &&
    draft.maxQuantity !== undefined &&
    draft.minQuantity > draft.maxQuantity
  ) {
    errors.minQuantity = 'Minimum quantity cannot exceed the maximum.';
  }
  if (draft.minAge !== undefined && draft.maxAge !== undefined && draft.minAge > draft.maxAge) {
    errors.minAge = 'Minimum age cannot exceed the maximum.';
  }
  if (draft.unitType === 'group' && (draft.groupSize ?? 0) < 2) {
    errors.groupSize = 'A group rate has to cover at least two people.';
  }
  if (draft.durationPricing) {
    Object.assign(errors, validateDurationPricing(draft.durationPricing));
  }

  return errors;
}

export function upsertRatePlan(
  repo: Repository,
  productId: ID,
  draft: RatePlanDraft & { id?: ID },
  ctx: MutationContext,
  options: { confirmed?: boolean } = {},
): MutationResult<RatePlan> {
  const product = repo.index.productById.get(productId);
  if (!product) return fail('That product no longer exists.');

  const errors = validateRatePlan(draft);
  // The cost warning is advisory: it blocks the first save and clears on the second.
  if (options.confirmed) delete errors.cost;
  if (Object.keys(errors).length > 0) return fail('Please fix the highlighted fields.', errors);

  const now = stamp(ctx);
  const existing = draft.id ? repo.index.ratePlanById.get(draft.id) : undefined;

  if (existing) {
    const before = existing.basePrice;
    Object.assign(existing, draft);
    touch(existing, now);
    repo.reindex();

    audit(repo, ctx, {
      action: 'rate_plan.updated',
      entityType: 'rate_plan',
      entityId: existing.id,
      summary:
        before === existing.basePrice
          ? `Updated rate “${existing.name}” on ${product.name}`
          : `Repriced “${existing.name}” on ${product.name}`,
      metadata: { fromPrice: before, toPrice: existing.basePrice },
    });
    return ok(existing);
  }

  const plans = repo.index.ratePlansByProduct.get(productId) ?? [];
  const plan: RatePlan = {
    id: nextId('rpl'),
    orgId: repo.orgId,
    productId,
    sortOrder: plans.length + 1,
    createdAt: now,
    updatedAt: now,
    ...draft,
  };

  repo.data.ratePlans.push(plan);
  product.ratePlanIds = [...product.ratePlanIds, plan.id];
  touch(product, now);
  repo.reindex();

  audit(repo, ctx, {
    action: 'rate_plan.created',
    entityType: 'rate_plan',
    entityId: plan.id,
    summary: `Added rate “${plan.name}” to ${product.name}`,
  });

  return ok(plan);
}

/**
 * Rate plans are deactivated rather than deleted once they have been sold, for
 * the same reason products are archived: booking lines point at them.
 */
export function deactivateRatePlan(
  repo: Repository,
  ratePlanId: ID,
  ctx: MutationContext,
): MutationResult<RatePlan> {
  const plan = repo.index.ratePlanById.get(ratePlanId);
  if (!plan) return fail('That rate no longer exists.');

  const product = repo.index.productById.get(plan.productId);
  const siblings = (repo.index.ratePlansByProduct.get(plan.productId) ?? []).filter(
    (entry) => entry.id !== plan.id && entry.active,
  );
  if (siblings.length === 0 && product?.status === 'active') {
    return fail('This is the only active rate on a live product. Pause the product first.');
  }

  plan.active = false;
  touch(plan, stamp(ctx));
  repo.reindex();

  audit(repo, ctx, {
    action: 'rate_plan.deactivated',
    entityType: 'rate_plan',
    entityId: plan.id,
    summary: `Deactivated rate “${plan.name}”`,
  });

  return ok(plan);
}

/* ------------------------------------------------------------------ *
 * Add-ons
 * ------------------------------------------------------------------ */

export interface AddOnDraft {
  name: string;
  description: string;
  price: number;
  pricingBasis: AddOn['pricingBasis'];
  inventoryPerSession?: number;
  resourceTypeId?: ID;
  taxable: boolean;
  upsellAfterBooking: boolean;
  required: boolean;
  maxQuantity: number;
  active: boolean;
  /** Products this add-on is offered on. */
  productIds: ID[];
}

export function upsertAddOn(
  repo: Repository,
  draft: AddOnDraft & { id?: ID },
  ctx: MutationContext,
): MutationResult<AddOn> {
  const errors: Record<string, string> = {};
  if (draft.name.trim().length < 1) errors.name = 'Name the add-on.';
  if (invalidMoney(draft.price)) errors.price = 'Enter a whole amount.';
  if (draft.maxQuantity < 1) errors.maxQuantity = 'Guests need to be able to buy at least one.';
  if (draft.required && draft.maxQuantity < 1) {
    errors.required = 'A required add-on must be purchasable.';
  }
  if (draft.resourceTypeId && !repo.index.resourceTypeById.get(draft.resourceTypeId)) {
    errors.resourceTypeId = 'That resource pool no longer exists.';
  }
  if (Object.keys(errors).length > 0) return fail('Please fix the highlighted fields.', errors);

  const now = stamp(ctx);
  const { productIds, ...fields } = draft;
  const existing = draft.id ? repo.index.addOnById.get(draft.id) : undefined;

  const addOn: AddOn = existing
    ? Object.assign(existing, fields)
    : {
        id: nextId('add'),
        orgId: repo.orgId,
        sortOrder: repo.data.addOns.length + 1,
        createdAt: now,
        ...fields,
        updatedAt: now,
      };

  if (!existing) repo.data.addOns.push(addOn);
  touch(addOn, now);

  // Attachment lives on the product, so reconcile both directions.
  for (const product of repo.data.products) {
    const shouldHave = productIds.includes(product.id);
    const has = product.addOnIds.includes(addOn.id);
    if (shouldHave && !has) {
      product.addOnIds = [...product.addOnIds, addOn.id];
      touch(product, now);
    } else if (!shouldHave && has) {
      product.addOnIds = product.addOnIds.filter((id) => id !== addOn.id);
      touch(product, now);
    }
  }

  repo.reindex();

  audit(repo, ctx, {
    action: existing ? 'add_on.updated' : 'add_on.created',
    entityType: 'add_on',
    entityId: addOn.id,
    summary: `${existing ? 'Updated' : 'Created'} add-on “${addOn.name}” on ${productIds.length} product${productIds.length === 1 ? '' : 's'}`,
  });

  return ok(addOn);
}

/* ------------------------------------------------------------------ *
 * Categories
 * ------------------------------------------------------------------ */

export function upsertCategory(
  repo: Repository,
  draft: { id?: ID; name: string; description?: string; sortOrder?: number },
  ctx: MutationContext,
): MutationResult<ProductCategory> {
  if (draft.name.trim().length < 1) {
    return fail('Please fix the highlighted fields.', { name: 'Name the category.' });
  }

  const now = stamp(ctx);
  const existing = draft.id
    ? repo.data.categories.find((category) => category.id === draft.id)
    : undefined;

  if (existing) {
    existing.name = draft.name;
    existing.description = draft.description;
    existing.slug = uniqueSlug(repo.data.categories, draft.name, existing.id);
    if (draft.sortOrder !== undefined) existing.sortOrder = draft.sortOrder;
    touch(existing, now);
    audit(repo, ctx, {
      action: 'category.updated',
      entityType: 'category',
      entityId: existing.id,
      summary: `Renamed category to “${existing.name}”`,
    });
    return ok(existing);
  }

  const category: ProductCategory = {
    id: nextId('cat'),
    orgId: repo.orgId,
    name: draft.name,
    slug: uniqueSlug(repo.data.categories, draft.name),
    description: draft.description,
    sortOrder: draft.sortOrder ?? repo.data.categories.length + 1,
    createdAt: now,
    updatedAt: now,
  };
  repo.data.categories.push(category);

  audit(repo, ctx, {
    action: 'category.created',
    entityType: 'category',
    entityId: category.id,
    summary: `Created category “${category.name}”`,
  });

  return ok(category);
}

/* ------------------------------------------------------------------ *
 * Availability rules
 * ------------------------------------------------------------------ */

export interface AvailabilityRuleDraft {
  productId: ID;
  locationId: ID;
  name: string;
  startDate: string;
  endDate: string;
  weekdays: AvailabilityRule['weekdays'];
  startTimes: string[];
  windowStart?: string;
  windowEnd?: string;
  intervalMinutes?: number;
  capacity?: number;
  active: boolean;
  priority?: number;
}

function minutesOfDay(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

export function upsertAvailabilityRule(
  repo: Repository,
  draft: AvailabilityRuleDraft & { id?: ID },
  ctx: MutationContext,
): MutationResult<AvailabilityRule> {
  const errors: Record<string, string> = {};
  const product = repo.index.productById.get(draft.productId);

  if (!product) errors.productId = 'That product no longer exists.';
  if (!repo.index.locationById.get(draft.locationId)) {
    errors.locationId = 'That location no longer exists.';
  }
  if (draft.name.trim().length < 1) errors.name = 'Name the rule so it is recognisable in the list.';
  if (draft.endDate < draft.startDate) errors.endDate = 'The season ends before it starts.';
  if (draft.weekdays.length === 0) errors.weekdays = 'Pick at least one day of the week.';
  if (draft.capacity !== undefined && draft.capacity < 1) {
    errors.capacity = 'Capacity must be at least 1.';
  }

  // The two shapes a rule can take, each with its own requirements.
  const isTimeslot = product?.bookingModel === 'timeslot';
  if (isTimeslot) {
    if (draft.startTimes.length === 0) {
      errors.startTimes = 'A timeslot product needs at least one departure time.';
    } else if (new Set(draft.startTimes).size !== draft.startTimes.length) {
      errors.startTimes = 'Two departures share the same time.';
    }
  } else {
    if (!draft.windowStart || !draft.windowEnd) {
      errors.windowStart = 'Set the opening window guests can start within.';
    } else if (minutesOfDay(draft.windowEnd) <= minutesOfDay(draft.windowStart)) {
      errors.windowEnd = 'The window closes before it opens.';
    }
    if (!draft.intervalMinutes || draft.intervalMinutes < 5) {
      errors.intervalMinutes = 'Slot granularity must be at least 5 minutes.';
    }
  }

  if (Object.keys(errors).length > 0) return fail('Please fix the highlighted fields.', errors);

  const now = stamp(ctx);
  const existing = draft.id
    ? repo.data.availabilityRules.find((rule) => rule.id === draft.id)
    : undefined;

  if (existing) {
    Object.assign(existing, draft);
    touch(existing, now);
    audit(repo, ctx, {
      action: 'availability_rule.updated',
      entityType: 'availability_rule',
      entityId: existing.id,
      summary: `Updated availability “${existing.name}” on ${product!.name}`,
    });
    return ok(existing);
  }

  const rule: AvailabilityRule = {
    id: nextId('avr'),
    orgId: repo.orgId,
    priority: draft.priority ?? 10,
    createdAt: now,
    updatedAt: now,
    ...draft,
  };
  repo.data.availabilityRules.push(rule);

  audit(repo, ctx, {
    action: 'availability_rule.created',
    entityType: 'availability_rule',
    entityId: rule.id,
    summary: `Added availability “${rule.name}” to ${product!.name}`,
  });

  return ok(rule);
}

/**
 * Deleting a rule stops future slots being generated. Sessions already
 * materialized by a booking are untouched — those seats are sold.
 */
export function deleteAvailabilityRule(
  repo: Repository,
  ruleId: ID,
  ctx: MutationContext,
): MutationResult<{ id: ID; keptSessions: number }> {
  const index = repo.data.availabilityRules.findIndex((rule) => rule.id === ruleId);
  if (index === -1) return fail('That rule no longer exists.');

  const rule = repo.data.availabilityRules[index]!;
  const kept = repo.data.sessions.filter(
    (session) => session.ruleId === ruleId && session.booked > 0,
  ).length;

  repo.data.availabilityRules.splice(index, 1);

  audit(repo, ctx, {
    action: 'availability_rule.deleted',
    entityType: 'availability_rule',
    entityId: ruleId,
    summary: `Deleted availability “${rule.name}”${kept > 0 ? `; ${kept} already-booked departure${kept === 1 ? '' : 's'} kept` : ''}`,
  });

  return ok({ id: ruleId, keptSessions: kept });
}

export function createAvailabilityBlock(
  repo: Repository,
  draft: {
    productId?: ID;
    locationId?: ID;
    resourceIds: ID[];
    startAt: ISODateTime;
    endAt: ISODateTime;
    reason: string;
  },
  ctx: MutationContext,
): MutationResult<AvailabilityBlock> {
  const errors: Record<string, string> = {};
  if (draft.endAt <= draft.startAt) errors.endAt = 'The block ends before it starts.';
  if (draft.reason.trim().length < 2) errors.reason = 'Say why, so the team knows.';
  if (Object.keys(errors).length > 0) return fail('Please fix the highlighted fields.', errors);

  // Warn about what the block would strand rather than silently orphaning it.
  const affected = repo.data.bookings.filter(
    (booking) =>
      (booking.status === 'confirmed' || booking.status === 'pending') &&
      booking.startAt < draft.endAt &&
      booking.endAt > draft.startAt &&
      (!draft.productId || booking.items.some((item) => item.productId === draft.productId)),
  );
  if (affected.length > 0) {
    return fail(
      `${affected.length} booking${affected.length === 1 ? '' : 's'} already sits inside that window. Move them before blocking it.`,
    );
  }

  const now = stamp(ctx);
  const block: AvailabilityBlock = {
    id: nextId('blk'),
    orgId: repo.orgId,
    createdByUserId: ctx.actorId ?? 'system',
    createdAt: now,
    updatedAt: now,
    ...draft,
  };
  repo.data.availabilityBlocks.push(block);

  audit(repo, ctx, {
    action: 'availability_block.created',
    entityType: 'availability_block',
    entityId: block.id,
    summary: `Blocked ${draft.startAt.slice(0, 10)} — ${draft.reason}`,
  });

  return ok(block);
}

export function deleteAvailabilityBlock(
  repo: Repository,
  blockId: ID,
  ctx: MutationContext,
): MutationResult<{ id: ID }> {
  const index = repo.data.availabilityBlocks.findIndex((block) => block.id === blockId);
  if (index === -1) return fail('That block no longer exists.');

  const block = repo.data.availabilityBlocks[index]!;
  repo.data.availabilityBlocks.splice(index, 1);

  audit(repo, ctx, {
    action: 'availability_block.deleted',
    entityType: 'availability_block',
    entityId: blockId,
    summary: `Removed the block on ${block.startAt.slice(0, 10)} — capacity is back on sale`,
  });

  return ok({ id: blockId });
}

/* ------------------------------------------------------------------ *
 * Policies
 * ------------------------------------------------------------------ */

/**
 * Policy windows are evaluated from the largest `hoursBefore` downwards, so
 * the refund percentages must not increase as the window narrows. Saving them
 * out of order does not error at quote time — it silently refunds people who
 * cancelled late, which nobody notices until the month closes.
 */
function validatePolicyWindows(windows: PolicyWindow[], field: string): Record<string, string> {
  const errors: Record<string, string> = {};
  if (windows.length === 0) {
    errors[field] = 'Add at least one window, even if it is “no refund”.';
    return errors;
  }

  const sorted = [...windows].sort((a, b) => b.hoursBefore - a.hoursBefore);
  for (let i = 0; i < sorted.length; i += 1) {
    const window = sorted[i]!;
    if (window.hoursBefore < 0) {
      errors[field] = 'Windows are measured in hours before the start — they cannot be negative.';
      break;
    }
    if (window.refundPercent < 0 || window.refundPercent > 100) {
      errors[field] = 'Refund percentages sit between 0 and 100.';
      break;
    }
    if (invalidMoney(window.fee)) {
      errors[field] = 'Retained fees must be whole amounts.';
      break;
    }
    const previous = sorted[i - 1];
    if (previous && window.hoursBefore === previous.hoursBefore) {
      errors[field] = 'Two windows start at the same hour.';
      break;
    }
    if (previous && window.refundPercent > previous.refundPercent) {
      errors[field] = `“${window.label}” refunds more than the earlier “${previous.label}”. Cancelling later must not pay better.`;
      break;
    }
  }

  return errors;
}

export interface PolicyDraft {
  name: string;
  description: string;
  cancellationWindows: PolicyWindow[];
  rescheduleWindows: PolicyWindow[];
  allowSelfReschedule: boolean;
  rescheduleFee: number;
  preferStoreCredit: boolean;
  storeCreditExpiryDays: number;
  isDefault: boolean;
}

export function upsertPolicy(
  repo: Repository,
  draft: PolicyDraft & { id?: ID },
  ctx: MutationContext,
): MutationResult<Policy> {
  const errors: Record<string, string> = {};
  if (draft.name.trim().length < 1) errors.name = 'Name the policy.';
  if (invalidMoney(draft.rescheduleFee)) errors.rescheduleFee = 'Enter a whole amount.';
  if (draft.storeCreditExpiryDays < 0) {
    errors.storeCreditExpiryDays = 'Expiry cannot be negative. Use 0 for “never expires”.';
  }
  Object.assign(errors, validatePolicyWindows(draft.cancellationWindows, 'cancellationWindows'));
  Object.assign(errors, validatePolicyWindows(draft.rescheduleWindows, 'rescheduleWindows'));
  if (Object.keys(errors).length > 0) return fail('Please fix the highlighted fields.', errors);

  const now = stamp(ctx);
  const existing = draft.id ? repo.index.policyById.get(draft.id) : undefined;

  // Windows are stored sorted so the quoting engine never has to.
  const normalized = {
    ...draft,
    cancellationWindows: [...draft.cancellationWindows].sort((a, b) => b.hoursBefore - a.hoursBefore),
    rescheduleWindows: [...draft.rescheduleWindows].sort((a, b) => b.hoursBefore - a.hoursBefore),
  };

  const policy: Policy = existing
    ? Object.assign(existing, normalized)
    : {
        id: nextId('pol'),
        orgId: repo.orgId,
        createdAt: now,
        ...normalized,
        updatedAt: now,
      };

  if (!existing) repo.data.policies.push(policy);
  touch(policy, now);

  // Exactly one default, always.
  if (policy.isDefault) {
    for (const other of repo.data.policies) {
      if (other.id !== policy.id) other.isDefault = false;
    }
  } else if (!repo.data.policies.some((entry) => entry.isDefault)) {
    policy.isDefault = true;
  }

  repo.reindex();

  const attached = repo.data.products.filter((product) => product.policyId === policy.id).length;
  audit(repo, ctx, {
    action: existing ? 'policy.updated' : 'policy.created',
    entityType: 'policy',
    entityId: policy.id,
    summary: `${existing ? 'Updated' : 'Created'} policy “${policy.name}”, applying to ${attached} product${attached === 1 ? '' : 's'}`,
  });

  return ok(policy);
}

/* ------------------------------------------------------------------ *
 * Taxes and fees
 * ------------------------------------------------------------------ */

export function upsertTaxRate(
  repo: Repository,
  draft: {
    id?: ID;
    name: string;
    rateBps: number;
    inclusive: boolean;
    appliesTo: TaxRate['appliesTo'];
    locationIds: ID[];
    active: boolean;
  },
  ctx: MutationContext,
): MutationResult<TaxRate> {
  const errors: Record<string, string> = {};
  if (draft.name.trim().length < 1) errors.name = 'Name the tax as it should appear on receipts.';
  if (!Number.isInteger(draft.rateBps) || draft.rateBps < 0 || draft.rateBps > 10_000) {
    errors.rateBps = 'Rate must sit between 0% and 100%.';
  }
  if (draft.appliesTo.length === 0) {
    errors.appliesTo = 'Pick at least one thing for this tax to apply to.';
  }
  if (draft.appliesTo.includes('deposits')) {
    // A refundable hold is not revenue; taxing it is almost always a mistake.
    errors.appliesTo = 'Security deposits are refundable holds, not revenue — they should not be taxed.';
  }
  if (Object.keys(errors).length > 0) return fail('Please fix the highlighted fields.', errors);

  const now = stamp(ctx);
  const existing = draft.id ? repo.data.taxRates.find((tax) => tax.id === draft.id) : undefined;

  const tax: TaxRate = existing
    ? Object.assign(existing, draft)
    : { id: nextId('tax'), orgId: repo.orgId, createdAt: now, ...draft, updatedAt: now };

  if (!existing) repo.data.taxRates.push(tax);
  touch(tax, now);

  audit(repo, ctx, {
    action: existing ? 'tax.updated' : 'tax.created',
    entityType: 'tax',
    entityId: tax.id,
    summary: `${existing ? 'Updated' : 'Created'} ${tax.name} at ${(tax.rateBps / 100).toFixed(2)}%`,
  });

  return ok(tax);
}

export function upsertFee(
  repo: Repository,
  draft: {
    id?: ID;
    name: string;
    description?: string;
    kind: Fee['kind'];
    calculation: Fee['calculation'];
    value: number;
    payer: Fee['payer'];
    taxable: boolean;
    productIds: ID[];
    optional: boolean;
    active: boolean;
  },
  ctx: MutationContext,
): MutationResult<Fee> {
  const errors: Record<string, string> = {};
  if (draft.name.trim().length < 1) errors.name = 'Name the fee as guests will see it.';
  if (!Number.isInteger(draft.value) || draft.value < 0) {
    errors.value = 'Enter a whole number.';
  } else if (draft.calculation === 'percent' && draft.value > 10_000) {
    errors.value = 'A percentage fee cannot exceed 100%.';
  }
  if (Object.keys(errors).length > 0) return fail('Please fix the highlighted fields.', errors);

  const now = stamp(ctx);
  const existing = draft.id ? repo.data.fees.find((fee) => fee.id === draft.id) : undefined;

  const fee: Fee = existing
    ? Object.assign(existing, draft)
    : { id: nextId('fee'), orgId: repo.orgId, createdAt: now, ...draft, updatedAt: now };

  if (!existing) repo.data.fees.push(fee);
  touch(fee, now);

  // `feeIds` on the product is what checkout reads; keep it in step.
  for (const product of repo.data.products) {
    const shouldHave = draft.productIds.length === 0 || draft.productIds.includes(product.id);
    const has = product.feeIds.includes(fee.id);
    if (shouldHave && !has && fee.active) {
      product.feeIds = [...product.feeIds, fee.id];
      touch(product, now);
    } else if ((!shouldHave || !fee.active) && has) {
      product.feeIds = product.feeIds.filter((id) => id !== fee.id);
      touch(product, now);
    }
  }

  repo.reindex();

  const shown =
    fee.calculation === 'percent' ? `${(fee.value / 100).toFixed(2)}%` : `${fee.value} minor units`;
  audit(repo, ctx, {
    action: existing ? 'fee.updated' : 'fee.created',
    entityType: 'fee',
    entityId: fee.id,
    summary: `${existing ? 'Updated' : 'Created'} fee “${fee.name}” at ${shown}`,
  });

  return ok(fee);
}

/* ------------------------------------------------------------------ *
 * Pricing schedules
 * ------------------------------------------------------------------ */

export function upsertPricingSchedule(
  repo: Repository,
  draft: {
    id?: ID;
    name: string;
    description?: string;
    productIds: ID[];
    rules: PricingRule[];
    priority: number;
    active: boolean;
  },
  ctx: MutationContext,
): MutationResult<PricingSchedule> {
  const errors: Record<string, string> = {};
  if (draft.name.trim().length < 1) errors.name = 'Name the schedule.';
  if (draft.productIds.length === 0) errors.productIds = 'Attach the schedule to at least one product.';
  if (draft.rules.length === 0) errors.rules = 'A schedule with no rules changes nothing.';

  for (const rule of draft.rules) {
    const { mode, value } = rule.adjustment;
    if (!Number.isInteger(value) || value < 0) {
      errors.rules = `“${rule.name}” has a non-whole adjustment.`;
      break;
    }
    if ((mode === 'increase_percent' || mode === 'decrease_percent') && value > 10_000) {
      errors.rules = `“${rule.name}” adjusts by more than 100%.`;
      break;
    }
    if (mode === 'decrease_percent' && value === 10_000) {
      errors.rules = `“${rule.name}” would make the product free.`;
      break;
    }
    for (const range of rule.dateRanges) {
      if (range.end < range.start) {
        errors.rules = `“${rule.name}” has a date range that ends before it starts.`;
        break;
      }
    }
    if (
      rule.remainingCapacityMin !== undefined &&
      rule.remainingCapacityMax !== undefined &&
      rule.remainingCapacityMin > rule.remainingCapacityMax
    ) {
      errors.rules = `“${rule.name}” has an inverted capacity band.`;
      break;
    }
  }

  // Two stackable rules at the same priority apply in array order, which is not
  // something an operator can see or reason about.
  const priorities = draft.rules.filter((rule) => rule.stackable).map((rule) => rule.priority);
  if (new Set(priorities).size !== priorities.length) {
    errors.rules = 'Two stackable rules share a priority, so the order they apply in is arbitrary.';
  }

  if (Object.keys(errors).length > 0) return fail('Please fix the highlighted fields.', errors);

  const now = stamp(ctx);
  const existing = draft.id
    ? repo.data.pricingSchedules.find((schedule) => schedule.id === draft.id)
    : undefined;

  const schedule: PricingSchedule = existing
    ? Object.assign(existing, draft)
    : { id: nextId('psc'), orgId: repo.orgId, createdAt: now, ...draft, updatedAt: now };

  if (!existing) repo.data.pricingSchedules.push(schedule);
  touch(schedule, now);

  audit(repo, ctx, {
    action: existing ? 'pricing_schedule.updated' : 'pricing_schedule.created',
    entityType: 'pricing_schedule',
    entityId: schedule.id,
    summary: `${existing ? 'Updated' : 'Created'} schedule “${schedule.name}” with ${schedule.rules.length} rule${schedule.rules.length === 1 ? '' : 's'}`,
  });

  return ok(schedule);
}
