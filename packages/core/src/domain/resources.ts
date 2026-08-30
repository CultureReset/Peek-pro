import type {
  Cents,
  ID,
  ISODate,
  ISODateTime,
  TenantScoped,
  Timestamped,
} from '../primitives';

/**
 * A pool of interchangeable physical things — "Single Kayaks", "E-Bikes (M)",
 * "Wetsuits". Products declare requirements against a type; the assignment
 * engine picks concrete units from the pool.
 */
export interface ResourceType extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  /** Drives the icon and the default columns shown in the resource grid. */
  kind: ResourceKind;
  description?: string;
  locationIds: ID[];
  /** Convenience mirror of `resources.length` for pool-level capacity math. */
  totalUnits: number;
  /** Minutes needed between two bookings of the same unit. */
  turnaroundMinutes: number;
  /** When false the pool is capacity-only and individual units are not tracked. */
  trackIndividualUnits: boolean;
  tags: string[];
  active: boolean;
}

export type ResourceKind =
  | 'vehicle'
  | 'watercraft'
  | 'bike'
  | 'equipment'
  | 'room'
  | 'seat'
  | 'guide'
  | 'other';

/** One physical unit with its own identity, condition and service history. */
export interface Resource extends TenantScoped, Timestamped {
  id: ID;
  resourceTypeId: ID;
  locationId: ID;
  name: string;
  /** Asset tag / hull number / serial, scanned at check-out. */
  code: string;
  status: ResourceStatus;
  condition: ResourceCondition;
  /** Free-form labels driving smart assignment (Peek Pro 9 "Resource Tags"). */
  tags: string[];
  /** Only bookings whose party matches every attribute can take this unit. */
  attributes: Record<string, string | number | boolean>;
  purchaseDate?: ISODate;
  purchasePrice?: Cents;
  /** Lifetime rentals, used by the utilization report. */
  totalBookings: number;
  lastServicedAt?: ISODateTime;
  nextServiceDueAt?: ISODateTime;
  notes?: string;
}

export type ResourceStatus =
  | 'available'
  | 'in_use'
  | 'maintenance'
  | 'damaged'
  | 'lost'
  | 'retired';

export type ResourceCondition = 'excellent' | 'good' | 'fair' | 'needs_repair';

/**
 * Binds a resource to a booking for a time window. Overlapping assignments on
 * the same resource are what the availability engine treats as unavailable.
 */
export interface ResourceAssignment extends TenantScoped, Timestamped {
  id: ID;
  resourceId: ID;
  resourceTypeId: ID;
  bookingId?: ID;
  bookingItemId?: ID;
  sessionId?: ID;
  startAt: ISODateTime;
  /** Includes the type's turnaround buffer. */
  endAt: ISODateTime;
  /** `auto` came from the assignment engine, `manual` from an operator override. */
  source: 'auto' | 'manual' | 'bulk';
  status: 'reserved' | 'checked_out' | 'returned' | 'released';
  checkedOutAt?: ISODateTime;
  returnedAt?: ISODateTime;
  /** Condition recorded on return, feeding damage claims. */
  returnCondition?: ResourceCondition;
  assignedByUserId?: ID;
  notes?: string;
}

/** Scheduled downtime that removes a unit from the pool. */
export interface MaintenanceWindow extends TenantScoped, Timestamped {
  id: ID;
  resourceId: ID;
  startAt: ISODateTime;
  endAt: ISODateTime;
  reason: string;
  kind: 'routine' | 'repair' | 'inspection' | 'cleaning';
  cost?: Cents;
  completedAt?: ISODateTime;
  createdByUserId: ID;
}

/** Damage recorded against a rental, optionally charged to the deposit. */
export interface DamageReport extends TenantScoped, Timestamped {
  id: ID;
  resourceId: ID;
  bookingId: ID;
  reportedByUserId: ID;
  description: string;
  severity: 'minor' | 'moderate' | 'severe';
  estimatedCost: Cents;
  chargedAmount: Cents;
  /** Whether the amount was taken from the security deposit hold. */
  chargedToDeposit: boolean;
  photos: string[];
  status: 'open' | 'charged' | 'waived' | 'resolved';
}
