import type { ID, ISODate, ISODateTime, TimeOfDay } from '../primitives';
import type {
  AvailabilityBlock,
  AvailabilityRule,
  Product,
  Session,
} from '../domain/catalog';
import type {
  MaintenanceWindow,
  Resource,
  ResourceAssignment,
  ResourceType,
} from '../domain/resources';
import {
  addMinutes,
  combine,
  dateKey,
  eachDate,
  hoursBetween,
  minutesToTime,
  overlaps,
  timeToMinutes,
  weekdayOf,
} from './time';

/**
 * The availability engine answers one question in several shapes: *what can be
 * sold, when, and how much of it is left?*
 *
 * Sessions are generated from recurring rules on demand. Only sessions that
 * have been booked, blocked or capacity-overridden are persisted, so a season
 * of daily departures costs nothing to store.
 */

export interface SessionSlot {
  /** Deterministic id so a generated slot and its persisted twin agree. */
  id: ID;
  productId: ID;
  locationId: ID;
  ruleId?: ID;
  startAt: ISODateTime;
  endAt: ISODateTime;
  capacity: number;
  booked: number;
  held: number;
  remaining: number;
  status: Session['status'];
  /** True when this slot is materialized in the database. */
  persisted: boolean;
  assignedStaffIds: ID[];
  assignedResourceIds: ID[];
}

/**
 * Deterministic id for a generated slot. Persisting a generated session later
 * keeps the same id, so links and assignments made against it stay valid.
 */
export function generatedSessionId(productId: ID, startAt: ISODateTime): ID {
  return `ses_gen_${productId}_${startAt.replace(/[-:.TZ]/g, '').slice(0, 12)}`;
}

export interface ExpandOptions {
  product: Product;
  rules: AvailabilityRule[];
  /** Sessions already in the database, keyed by their id. */
  persistedSessions: Session[];
  blocks: AvailabilityBlock[];
  from: ISODate;
  to: ISODate;
  /** Hide slots whose booking cutoff has passed, relative to this instant. */
  now?: ISODateTime;
  /** Include slots at zero remaining capacity. Default true for the back office. */
  includeSoldOut?: boolean;
}

/** Expand recurring rules into concrete slots and merge in persisted state. */
export function expandAvailability(options: ExpandOptions): SessionSlot[] {
  const {
    product,
    rules,
    persistedSessions,
    blocks,
    from,
    to,
    now,
    includeSoldOut = true,
  } = options;

  const persistedById = new Map(persistedSessions.map((s) => [s.id, s]));
  const slots = new Map<ID, SessionSlot>();

  const activeRules = rules
    .filter((r) => r.productId === product.id && r.active)
    .sort((a, b) => a.priority - b.priority);

  for (const date of eachDate(from, to)) {
    for (const rule of activeRules) {
      if (date < rule.startDate || date > rule.endDate) continue;
      if (!rule.weekdays.includes(weekdayOf(date))) continue;

      for (const time of startTimesForRule(rule, product)) {
        const startAt = combine(date, time);
        const endAt = addMinutes(startAt, product.durationMinutes);
        const id = generatedSessionId(product.id, startAt);
        const persisted = persistedById.get(id);

        const capacity = persisted?.capacity ?? rule.capacity ?? product.defaultCapacity;
        const booked = persisted?.booked ?? 0;
        const held = persisted?.held ?? 0;

        const blocked = blocks.some(
          (b) =>
            (!b.productId || b.productId === product.id) &&
            (!b.locationId || b.locationId === rule.locationId) &&
            overlaps(startAt, endAt, b.startAt, b.endAt),
        );

        const remaining = Math.max(0, capacity - booked - held);
        let status: Session['status'] = persisted?.status ?? 'scheduled';
        if (blocked) status = 'blocked';
        else if (status === 'scheduled' && remaining === 0) status = 'sold_out';

        slots.set(id, {
          id,
          productId: product.id,
          locationId: persisted?.locationId ?? rule.locationId,
          ruleId: rule.id,
          startAt,
          endAt,
          capacity,
          booked,
          held,
          remaining,
          status,
          persisted: Boolean(persisted),
          assignedStaffIds: persisted?.assignedStaffIds ?? [],
          assignedResourceIds: persisted?.assignedResourceIds ?? [],
        });
      }
    }
  }

  // One-off sessions created by hand have no rule and must be merged in.
  for (const session of persistedSessions) {
    if (slots.has(session.id)) continue;
    if (session.productId !== product.id) continue;
    const day = dateKey(session.startAt);
    if (day < from || day > to) continue;
    const remaining = Math.max(0, session.capacity - session.booked - session.held);
    slots.set(session.id, {
      id: session.id,
      productId: session.productId,
      locationId: session.locationId,
      ruleId: session.ruleId,
      startAt: session.startAt,
      endAt: session.endAt,
      capacity: session.capacity,
      booked: session.booked,
      held: session.held,
      remaining,
      status: session.status,
      persisted: true,
      assignedStaffIds: session.assignedStaffIds,
      assignedResourceIds: session.assignedResourceIds,
    });
  }

  let result = [...slots.values()].sort((a, b) => a.startAt.localeCompare(b.startAt));

  if (now) {
    result = result.filter(
      (slot) => hoursBetween(now, slot.startAt) * 60 >= product.cutoffMinutes,
    );
  }
  if (!includeSoldOut) {
    result = result.filter((slot) => slot.remaining > 0 && slot.status === 'scheduled');
  }

  return result;
}

/**
 * Timeslot products list explicit departure times; duration and open-check-in
 * products expose a rolling grid across the bookable window.
 */
export function startTimesForRule(rule: AvailabilityRule, product: Product): TimeOfDay[] {
  if (product.bookingModel === 'timeslot' && rule.startTimes.length > 0) {
    return [...rule.startTimes].sort();
  }

  const windowStart = rule.windowStart ?? '09:00';
  const windowEnd = rule.windowEnd ?? '17:00';
  const interval = rule.intervalMinutes ?? 30;

  const times: TimeOfDay[] = [];
  const endMinutes = timeToMinutes(windowEnd);
  // The last start must leave room for the full duration inside the window.
  const lastStart =
    product.bookingModel === 'multi_day'
      ? endMinutes
      : endMinutes - product.durationMinutes;

  for (let m = timeToMinutes(windowStart); m <= lastStart; m += interval) {
    times.push(minutesToTime(m));
  }

  // A window narrower than the duration still offers the opening time so the
  // product does not silently disappear from the calendar.
  if (times.length === 0) times.push(windowStart);

  return times;
}

/* ------------------------------------------------------------------ *
 * Resource availability
 * ------------------------------------------------------------------ */

export interface ResourceAvailabilityInput {
  resourceType: ResourceType;
  resources: Resource[];
  assignments: ResourceAssignment[];
  maintenance: MaintenanceWindow[];
  blocks: AvailabilityBlock[];
  startAt: ISODateTime;
  endAt: ISODateTime;
  /** Ignore assignments belonging to this booking when re-checking its own slot. */
  excludeBookingId?: ID;
}

export interface ResourceAvailabilityResult {
  totalUnits: number;
  availableUnits: number;
  availableResourceIds: ID[];
  unavailable: { resourceId: ID; reason: 'assigned' | 'maintenance' | 'blocked' | 'status' }[];
}

/**
 * Which concrete units of a pool are free for a window. The type's turnaround
 * is added to the end of the requested window so gear gets its cleaning gap.
 */
export function resourceAvailability(
  input: ResourceAvailabilityInput,
): ResourceAvailabilityResult {
  const {
    resourceType,
    resources,
    assignments,
    maintenance,
    blocks,
    startAt,
    endAt,
    excludeBookingId,
  } = input;

  const windowEnd = addMinutes(endAt, resourceType.turnaroundMinutes);
  const pool = resources.filter((r) => r.resourceTypeId === resourceType.id);

  const availableResourceIds: ID[] = [];
  const unavailable: ResourceAvailabilityResult['unavailable'] = [];

  // Anything not in `available` is off the rack. `in_use` is deliberately not
  // listed: it is a transient display state, and overlapping assignments below
  // are the real test of whether a unit is free.
  const BLOCKING_STATUSES: Resource['status'][] = ['retired', 'lost', 'damaged', 'maintenance'];

  for (const resource of pool) {
    if (BLOCKING_STATUSES.includes(resource.status)) {
      unavailable.push({ resourceId: resource.id, reason: 'status' });
      continue;
    }

    const clash = assignments.some(
      (a) =>
        a.resourceId === resource.id &&
        a.status !== 'released' &&
        // Only skip the exclusion when one was actually asked for — comparing
        // two undefined booking ids would otherwise hide every clash.
        (excludeBookingId == null || a.bookingId !== excludeBookingId) &&
        overlaps(startAt, windowEnd, a.startAt, a.endAt),
    );
    if (clash) {
      unavailable.push({ resourceId: resource.id, reason: 'assigned' });
      continue;
    }

    const inService = maintenance.some(
      (m) => m.resourceId === resource.id && !m.completedAt && overlaps(startAt, windowEnd, m.startAt, m.endAt),
    );
    if (inService) {
      unavailable.push({ resourceId: resource.id, reason: 'maintenance' });
      continue;
    }

    const isBlocked = blocks.some(
      (b) => b.resourceIds.includes(resource.id) && overlaps(startAt, windowEnd, b.startAt, b.endAt),
    );
    if (isBlocked) {
      unavailable.push({ resourceId: resource.id, reason: 'blocked' });
      continue;
    }

    availableResourceIds.push(resource.id);
  }

  return {
    totalUnits: pool.length,
    availableUnits: availableResourceIds.length,
    availableResourceIds,
    unavailable,
  };
}

/**
 * Capacity for a slot is the *lesser* of the declared seat count and what the
 * required resource pools can actually supply. A tour with 12 seats but 8
 * kayaks can only sell 8.
 */
export function effectiveCapacity(
  slot: SessionSlot,
  product: Product,
  pools: Map<ID, ResourceAvailabilityResult>,
): { capacity: number; constrainedBy?: ID } {
  let capacity = slot.capacity;
  let constrainedBy: ID | undefined;

  for (const requirement of product.resourceRequirements) {
    if (!requirement.required) continue;
    const pool = pools.get(requirement.resourceTypeId);
    if (!pool) continue;

    const perUnit = Math.max(1, requirement.quantityPer);
    const supported =
      requirement.basis === 'per_booking'
        ? Number.POSITIVE_INFINITY
        : Math.floor((pool.availableUnits + slot.booked * perUnit) / perUnit);

    if (supported < capacity) {
      capacity = supported;
      constrainedBy = requirement.resourceTypeId;
    }
  }

  return { capacity: Math.max(0, capacity), constrainedBy };
}

/** Utilization ratio for a slot, used by the calendar heat colouring. */
export function utilization(slot: SessionSlot): number {
  if (slot.capacity <= 0) return 0;
  return Math.min(1, (slot.booked + slot.held) / slot.capacity);
}
