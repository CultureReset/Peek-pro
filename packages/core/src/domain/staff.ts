import type {
  Cents,
  ID,
  ISODate,
  ISODateTime,
  TenantScoped,
  Timestamped,
  TimeOfDay,
  Weekday,
} from '../primitives';

/**
 * A guide, driver, instructor or front-desk person. Separate from `User`
 * because plenty of staff are scheduled and tipped without ever logging in.
 */
export interface StaffMember extends TenantScoped, Timestamped {
  id: ID;
  userId?: ID;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  avatarUrl?: string;
  title: string;
  locationIds: ID[];
  /** Products this person is signed off to run. Gates auto-assignment. */
  qualifiedProductIds: ID[];
  /** Free-form skills used by smart assignment (Peek Pro 9 "Guide Tags"). */
  tags: string[];
  certifications: Certification[];
  employmentType: 'full_time' | 'part_time' | 'seasonal' | 'contractor';
  payRate?: Cents;
  payBasis: 'hourly' | 'per_trip' | 'salary';
  /** Recurring weekly availability the scheduler fills against. */
  weeklyAvailability: AvailabilityWindow[];
  timeOff: TimeOffRequest[];
  maxHoursPerWeek?: number;
  status: 'active' | 'inactive' | 'on_leave';
  /** Rolled up from tips attributed to this person. */
  tipsYtd: Cents;
  rating?: number;
}

export interface Certification {
  id: ID;
  name: string;
  issuer?: string;
  issuedAt: ISODate;
  expiresAt?: ISODate;
  documentUrl?: string;
}

export interface AvailabilityWindow {
  weekday: Weekday;
  startTime: TimeOfDay;
  endTime: TimeOfDay;
}

export interface TimeOffRequest {
  id: ID;
  startDate: ISODate;
  endDate: ISODate;
  reason: string;
  status: 'pending' | 'approved' | 'denied';
  requestedAt: ISODateTime;
  decidedByUserId?: ID;
}

/** A scheduled block of work. Shifts are what the scheduling AI agent creates. */
export interface Shift extends TenantScoped, Timestamped {
  id: ID;
  staffId?: ID;
  locationId: ID;
  startAt: ISODateTime;
  endAt: ISODateTime;
  role: string;
  /** Sessions this shift is expected to cover. */
  sessionIds: ID[];
  status: ShiftStatus;
  /** Unfilled shifts are offered to qualified staff, first to accept wins. */
  openToStaffIds: ID[];
  clockInAt?: ISODateTime;
  clockOutAt?: ISODateTime;
  breakMinutes: number;
  notes?: string;
  createdBy: 'manual' | 'agent' | 'template';
}

export type ShiftStatus =
  | 'draft'
  | 'open'
  | 'assigned'
  | 'confirmed'
  | 'in_progress'
  | 'completed'
  | 'no_show'
  | 'cancelled';
