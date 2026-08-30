import type { ID, ISODateTime } from '../primitives';
import type { Product, ResourceRequirement } from '../domain/catalog';
import type {
  MaintenanceWindow,
  Resource,
  ResourceAssignment,
  ResourceType,
} from '../domain/resources';
import type { AvailabilityBlock } from '../domain/catalog';
import type { StaffMember } from '../domain/staff';
import { addMinutes, overlaps, timeToMinutes, weekdayOf, timeKey } from './time';
import { resourceAvailability } from './availability';

/**
 * Resource and staff assignment.
 *
 * Peek Pro 9 exposes three modes and all three are supported here: automatic
 * assignment at booking time, bulk assignment across hundreds of bookings, and
 * manual override. Tag matching is what makes auto-assignment usable — a
 * "tandem" booking should not be handed a single kayak.
 */

export interface AssignmentRequest {
  bookingId: ID;
  bookingItemId: ID;
  sessionId?: ID;
  startAt: ISODateTime;
  endAt: ISODateTime;
  /** Heads on this item, for `per_participant` requirements. */
  participantCount: number;
  /** Units booked, for `per_unit` requirements. */
  unitCount: number;
  /** Tags the booking needs, e.g. `["large_frame", "electric"]`. */
  requiredTags?: string[];
  /** Prefer these units when otherwise equal, e.g. the guest's usual board. */
  preferredResourceIds?: ID[];
}

export interface AssignmentContext {
  product: Product;
  resourceTypes: Map<ID, ResourceType>;
  resources: Resource[];
  assignments: ResourceAssignment[];
  maintenance: MaintenanceWindow[];
  blocks: AvailabilityBlock[];
}

export interface AssignmentPlan {
  requirementResults: RequirementResult[];
  /** Flat list of every unit that would be reserved. */
  resourceIds: ID[];
  /** True when every hard requirement is fully satisfied. */
  satisfied: boolean;
  shortfalls: Shortfall[];
}

export interface RequirementResult {
  resourceTypeId: ID;
  resourceTypeName: string;
  needed: number;
  assigned: ID[];
  /** Units short of what was needed. */
  short: number;
  required: boolean;
}

export interface Shortfall {
  resourceTypeId: ID;
  resourceTypeName: string;
  needed: number;
  available: number;
  reason: string;
}

/**
 * Build an assignment plan without committing it. The UI renders this as a
 * preview so the operator can see exactly which units will be pulled.
 */
export function planAssignment(
  request: AssignmentRequest,
  ctx: AssignmentContext,
): AssignmentPlan {
  const requirementResults: RequirementResult[] = [];
  const shortfalls: Shortfall[] = [];
  const claimed = new Set<ID>();

  for (const requirement of ctx.product.resourceRequirements) {
    const resourceType = ctx.resourceTypes.get(requirement.resourceTypeId);
    if (!resourceType) continue;

    const needed = quantityFor(requirement, request);
    if (needed <= 0) continue;

    const pool = resourceAvailability({
      resourceType,
      resources: ctx.resources,
      assignments: ctx.assignments,
      maintenance: ctx.maintenance,
      blocks: ctx.blocks,
      startAt: request.startAt,
      endAt: request.endAt,
      excludeBookingId: request.bookingId,
    });

    const candidates = ctx.resources
      .filter((r) => pool.availableResourceIds.includes(r.id) && !claimed.has(r.id))
      .filter((r) => matchesTags(r, request.requiredTags))
      .sort((a, b) => score(b, request) - score(a, request));

    const assigned = candidates.slice(0, needed).map((r) => r.id);
    assigned.forEach((id) => claimed.add(id));

    const short = needed - assigned.length;
    requirementResults.push({
      resourceTypeId: resourceType.id,
      resourceTypeName: resourceType.name,
      needed,
      assigned,
      short,
      required: requirement.required,
    });

    if (short > 0 && requirement.required) {
      shortfalls.push({
        resourceTypeId: resourceType.id,
        resourceTypeName: resourceType.name,
        needed,
        available: assigned.length,
        reason:
          candidates.length === 0 && pool.availableUnits > 0
            ? 'No units match the required tags'
            : `Only ${pool.availableUnits} of ${pool.totalUnits} units free in this window`,
      });
    }
  }

  return {
    requirementResults,
    resourceIds: requirementResults.flatMap((r) => r.assigned),
    satisfied: shortfalls.length === 0,
    shortfalls,
  };
}

function quantityFor(requirement: ResourceRequirement, request: AssignmentRequest): number {
  switch (requirement.basis) {
    case 'per_participant':
      return Math.ceil(request.participantCount * requirement.quantityPer);
    case 'per_unit':
      return Math.ceil(Math.max(request.unitCount, 1) * requirement.quantityPer);
    case 'per_booking':
      return Math.ceil(requirement.quantityPer);
    default:
      return 0;
  }
}

function matchesTags(resource: Resource, requiredTags?: string[]): boolean {
  if (!requiredTags || requiredTags.length === 0) return true;
  return requiredTags.every((tag) => resource.tags.includes(tag));
}

/**
 * Ranking heuristic: honour explicit preferences, then favour units in better
 * condition, then even out wear by preferring the least-used unit.
 */
function score(resource: Resource, request: AssignmentRequest): number {
  let value = 0;
  if (request.preferredResourceIds?.includes(resource.id)) value += 1000;

  const condition: Record<Resource['condition'], number> = {
    excellent: 40,
    good: 30,
    fair: 15,
    needs_repair: 0,
  };
  value += condition[resource.condition];

  // Fewer lifetime bookings sorts first, spreading utilization across the fleet.
  value += Math.max(0, 30 - resource.totalBookings / 20);

  return value;
}

/** Materialize a plan into assignment rows. */
export function materializeAssignments(
  plan: AssignmentPlan,
  request: AssignmentRequest,
  ctx: AssignmentContext,
  meta: { orgId: ID; source: ResourceAssignment['source']; userId?: ID; now: ISODateTime },
): ResourceAssignment[] {
  const rows: ResourceAssignment[] = [];

  for (const result of plan.requirementResults) {
    const resourceType = ctx.resourceTypes.get(result.resourceTypeId);
    const turnaround = resourceType?.turnaroundMinutes ?? 0;

    for (const resourceId of result.assigned) {
      rows.push({
        id: `asg_${request.bookingItemId}_${resourceId}`,
        orgId: meta.orgId,
        resourceId,
        resourceTypeId: result.resourceTypeId,
        bookingId: request.bookingId,
        bookingItemId: request.bookingItemId,
        sessionId: request.sessionId,
        startAt: request.startAt,
        endAt: addMinutes(request.endAt, turnaround),
        source: meta.source,
        status: 'reserved',
        assignedByUserId: meta.userId,
        createdAt: meta.now,
        updatedAt: meta.now,
      });
    }
  }

  return rows;
}

/* ------------------------------------------------------------------ *
 * Staff assignment
 * ------------------------------------------------------------------ */

export interface StaffAssignmentRequest {
  productId: ID;
  locationId: ID;
  startAt: ISODateTime;
  endAt: ISODateTime;
  /** How many guides this departure needs. */
  count: number;
  requiredTags?: string[];
}

export interface StaffCandidate {
  staff: StaffMember;
  eligible: boolean;
  /** Ranking score; higher is a better fit. */
  score: number;
  reasons: string[];
  blockers: string[];
}

/**
 * Rank staff for a departure. Returned in full (not filtered) so the scheduling
 * UI can show *why* someone is unavailable rather than silently omitting them.
 */
export function rankStaff(
  request: StaffAssignmentRequest,
  staff: StaffMember[],
  existingAssignments: { staffId: ID; startAt: ISODateTime; endAt: ISODateTime }[],
): StaffCandidate[] {
  const day = weekdayOf(request.startAt);
  const startMin = timeToMinutes(timeKey(request.startAt));
  const endMin = timeToMinutes(timeKey(request.endAt));
  const dateOnly = request.startAt.slice(0, 10);

  return staff
    .map((member) => {
      const blockers: string[] = [];
      const reasons: string[] = [];
      let value = 0;

      if (member.status !== 'active') blockers.push(`Status is ${member.status.replace('_', ' ')}`);

      if (!member.locationIds.includes(request.locationId)) {
        blockers.push('Not assigned to this location');
      }

      if (
        member.qualifiedProductIds.length > 0 &&
        !member.qualifiedProductIds.includes(request.productId)
      ) {
        blockers.push('Not qualified for this product');
      } else {
        value += 40;
        reasons.push('Qualified for this product');
      }

      const availableWindow = member.weeklyAvailability.find(
        (w) =>
          w.weekday === day &&
          timeToMinutes(w.startTime) <= startMin &&
          timeToMinutes(w.endTime) >= endMin,
      );
      if (!availableWindow) blockers.push('Outside declared availability');
      else {
        value += 25;
        reasons.push('Within declared availability');
      }

      const onLeave = member.timeOff.some(
        (t) => t.status === 'approved' && dateOnly >= t.startDate && dateOnly <= t.endDate,
      );
      if (onLeave) blockers.push('Approved time off');

      const clash = existingAssignments.some(
        (a) => a.staffId === member.id && overlaps(request.startAt, request.endAt, a.startAt, a.endAt),
      );
      if (clash) blockers.push('Already scheduled at this time');

      if (request.requiredTags?.length) {
        const missing = request.requiredTags.filter((t) => !member.tags.includes(t));
        if (missing.length > 0) blockers.push(`Missing tags: ${missing.join(', ')}`);
        else {
          value += 20;
          reasons.push('Has all required tags');
        }
      }

      const expiredCert = member.certifications.find(
        (c) => c.expiresAt && c.expiresAt < dateOnly,
      );
      if (expiredCert) blockers.push(`${expiredCert.name} expired`);

      if (member.rating) {
        value += member.rating * 4;
        reasons.push(`Guest rating ${member.rating.toFixed(1)}`);
      }

      return {
        staff: member,
        eligible: blockers.length === 0,
        score: value,
        reasons,
        blockers,
      };
    })
    .sort((a, b) => {
      if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
      return b.score - a.score;
    });
}
