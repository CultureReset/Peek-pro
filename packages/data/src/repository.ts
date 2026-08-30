import type {
  Booking,
  BookingStatus,
  Customer,
  ID,
  ISODate,
  ISODateTime,
  Page,
  PaymentStatus,
  Product,
  Resource,
  SessionSlot,
  SortSpec,
} from '@peek/core';
import {
  dateKey,
  expandAvailability,
  addDays,
  overlaps,
} from '@peek/core';
import type { Dataset, DatasetIndex } from './dataset';
import { buildIndex } from './dataset';

/**
 * The repository is the only thing that touches the dataset.
 *
 * Modules and route handlers depend on this interface, never on the raw arrays,
 * so replacing the in-memory store with Postgres is a drop-in change: implement
 * the same methods against SQL and nothing above has to move.
 */
export interface ListOptions<TSort extends string = string> {
  offset?: number;
  limit?: number;
  sort?: SortSpec<TSort>;
  search?: string;
}

export interface BookingFilters extends ListOptions {
  status?: BookingStatus[];
  paymentStatus?: PaymentStatus[];
  productIds?: ID[];
  locationIds?: ID[];
  sources?: string[];
  channelIds?: ID[];
  customerId?: ID;
  /** Filter on travel dates. */
  from?: ISODate;
  to?: ISODate;
  /** Named window applied on top of `from`/`to`. */
  range?: 'today' | 'tomorrow' | 'upcoming' | 'past' | 'next7' | 'all';
  waiverStatus?: Booking['waiverStatus'][];
  hasBalance?: boolean;
}

export interface CustomerFilters extends ListOptions {
  tags?: string[];
  minLifetimeValue?: number;
  hasMembership?: boolean;
  marketingOptIn?: 'email' | 'sms' | 'whatsapp';
}

export interface ResourceFilters extends ListOptions {
  resourceTypeIds?: ID[];
  locationIds?: ID[];
  statuses?: Resource['status'][];
  conditions?: Resource['condition'][];
  tags?: string[];
}

export interface AvailabilityQuery {
  from: ISODate;
  to: ISODate;
  productIds?: ID[];
  locationIds?: ID[];
  includeSoldOut?: boolean;
  now?: ISODateTime;
}

/**
 * In-memory implementation. Deterministic, synchronous and fast enough that the
 * whole dashboard renders server-side without a database round trip.
 */
export class Repository {
  readonly data: Dataset;
  /**
   * Rebuilt after any mutation that adds or removes a row. Reads go through
   * these maps, so a stale index would silently hide freshly written records.
   */
  index: DatasetIndex;

  constructor(data: Dataset) {
    this.data = data;
    this.index = buildIndex(data);
  }

  /** Call after a write that changed the shape of a collection. */
  reindex(): void {
    this.index = buildIndex(this.data);
  }

  get orgId(): ID {
    return this.data.org.id;
  }

  /* --------------------------- bookings ------------------------ */

  listBookings(filters: BookingFilters = {}): Page<Booking> {
    const today = dateKey(new Date());
    let rows = this.data.bookings;

    if (filters.status?.length) {
      const set = new Set(filters.status);
      rows = rows.filter((b) => set.has(b.status));
    }
    if (filters.paymentStatus?.length) {
      const set = new Set(filters.paymentStatus);
      rows = rows.filter((b) => set.has(b.paymentStatus));
    }
    if (filters.productIds?.length) {
      const set = new Set(filters.productIds);
      rows = rows.filter((b) => b.items.some((i) => set.has(i.productId)));
    }
    if (filters.locationIds?.length) {
      const set = new Set(filters.locationIds);
      rows = rows.filter((b) => set.has(b.locationId));
    }
    if (filters.sources?.length) {
      const set = new Set(filters.sources);
      rows = rows.filter((b) => set.has(b.source));
    }
    if (filters.channelIds?.length) {
      const set = new Set(filters.channelIds);
      rows = rows.filter((b) => b.channelId && set.has(b.channelId));
    }
    if (filters.customerId) {
      rows = rows.filter((b) => b.customerId === filters.customerId);
    }
    if (filters.waiverStatus?.length) {
      const set = new Set(filters.waiverStatus);
      rows = rows.filter((b) => set.has(b.waiverStatus));
    }
    if (filters.hasBalance) {
      rows = rows.filter((b) => b.totals.balanceDue > 0);
    }

    switch (filters.range) {
      case 'today':
        rows = rows.filter((b) => dateKey(b.startAt) === today);
        break;
      case 'tomorrow': {
        const tomorrow = dateKey(addDays(`${today}T12:00:00.000Z`, 1));
        rows = rows.filter((b) => dateKey(b.startAt) === tomorrow);
        break;
      }
      case 'upcoming':
        rows = rows.filter((b) => dateKey(b.startAt) >= today);
        break;
      case 'past':
        rows = rows.filter((b) => dateKey(b.startAt) < today);
        break;
      case 'next7': {
        const end = dateKey(addDays(`${today}T12:00:00.000Z`, 7));
        rows = rows.filter((b) => dateKey(b.startAt) >= today && dateKey(b.startAt) <= end);
        break;
      }
      default:
        break;
    }

    if (filters.from) rows = rows.filter((b) => dateKey(b.startAt) >= filters.from!);
    if (filters.to) rows = rows.filter((b) => dateKey(b.startAt) <= filters.to!);

    if (filters.search) {
      const q = filters.search.toLowerCase().trim();
      rows = rows.filter((b) => {
        const customer = this.index.customerById.get(b.customerId);
        return (
          b.code.toLowerCase().includes(q) ||
          b.items.some((i) => i.productName.toLowerCase().includes(q)) ||
          (customer &&
            (`${customer.firstName} ${customer.lastName}`.toLowerCase().includes(q) ||
              customer.email.toLowerCase().includes(q) ||
              (customer.phone ?? '').includes(q))) ||
          (b.externalRef ?? '').toLowerCase().includes(q)
        );
      });
    }

    const sorted = sortRows(rows, filters.sort, (booking, field) => {
      switch (field) {
        case 'startAt': return booking.startAt;
        case 'createdAt': return booking.createdAt;
        case 'total': return booking.totals.grandTotal;
        case 'status': return booking.status;
        case 'code': return booking.code;
        case 'guest': {
          const c = this.index.customerById.get(booking.customerId);
          return c ? `${c.lastName} ${c.firstName}` : '';
        }
        default: return booking.startAt;
      }
    }, 'startAt', 'desc');

    return paginate(sorted, filters.offset, filters.limit);
  }

  getBooking(id: ID): Booking | undefined {
    return this.index.bookingById.get(id);
  }

  getBookingByCode(code: ID): Booking | undefined {
    const normalized = code.toUpperCase();
    return this.data.bookings.find((b) => b.code.toUpperCase() === normalized);
  }

  /** Everything the booking detail view needs, resolved in one call. */
  getBookingDetail(id: ID) {
    const booking = this.getBooking(id);
    if (!booking) return undefined;

    const customer = this.index.customerById.get(booking.customerId);
    const products = booking.items
      .map((i) => this.index.productById.get(i.productId))
      .filter((p): p is Product => Boolean(p));

    return {
      booking,
      customer,
      products,
      location: this.index.locationById.get(booking.locationId),
      payments: this.index.paymentsByBooking.get(id) ?? [],
      waivers: this.data.waiverSignatures.filter((w) => w.bookingId === id),
      assignments: this.data.resourceAssignments.filter((a) => a.bookingId === id),
      messages: this.data.messages.filter((m) => m.bookingId === id),
      tips: this.data.tips.filter((t) => t.bookingId === id),
      damage: this.data.damageReports.filter((d) => d.bookingId === id),
      policy: products[0] ? this.index.policyById.get(products[0].policyId) : undefined,
      resources: this.data.resourceAssignments
        .filter((a) => a.bookingId === id)
        .map((a) => this.index.resourceById.get(a.resourceId))
        .filter((r): r is Resource => Boolean(r)),
      staff: booking.items
        .flatMap((i) => i.assignedStaffIds)
        .map((sid) => this.index.staffById.get(sid))
        .filter(Boolean),
    };
  }

  /* ------------------------- availability ---------------------- */

  /**
   * Expand recurring rules into bookable slots for a window. Persisted sessions
   * are merged in so booked counts and overrides win over generated defaults.
   */
  listAvailability(query: AvailabilityQuery): SessionSlot[] {
    const productIds = query.productIds?.length ? new Set(query.productIds) : null;
    const locationIds = query.locationIds?.length ? new Set(query.locationIds) : null;

    const slots: SessionSlot[] = [];
    for (const product of this.data.products) {
      if (product.status !== 'active') continue;
      if (productIds && !productIds.has(product.id)) continue;

      slots.push(
        ...expandAvailability({
          product,
          rules: this.data.availabilityRules,
          persistedSessions: this.data.sessions,
          blocks: this.data.availabilityBlocks,
          from: query.from,
          to: query.to,
          now: query.now,
          includeSoldOut: query.includeSoldOut ?? true,
        }),
      );
    }

    const filtered = locationIds ? slots.filter((s) => locationIds.has(s.locationId)) : slots;
    return filtered.sort((a, b) => a.startAt.localeCompare(b.startAt));
  }

  /** Departures on a single day, which is what the manifest renders. */
  listDepartures(date: ISODate) {
    const bookings = this.data.bookings.filter(
      (b) => b.status !== 'cancelled' && dateKey(b.startAt) === date,
    );

    const groups = new Map<string, {
      key: string;
      productId: ID;
      productName: string;
      startAt: ISODateTime;
      endAt: ISODateTime;
      locationId: ID;
      bookings: Booking[];
      participants: number;
      capacity: number;
      checkedIn: number;
      waiversOutstanding: number;
      staffIds: ID[];
    }>();

    for (const booking of bookings) {
      for (const item of booking.items) {
        if (item.status !== 'active') continue;
        const key = `${item.productId}|${item.startAt}`;
        const product = this.index.productById.get(item.productId);
        const existing = groups.get(key) ?? {
          key,
          productId: item.productId,
          productName: item.productName,
          startAt: item.startAt,
          endAt: item.endAt,
          locationId: booking.locationId,
          bookings: [],
          participants: 0,
          capacity: product?.defaultCapacity ?? 0,
          checkedIn: 0,
          waiversOutstanding: 0,
          staffIds: [],
        };

        existing.bookings.push(booking);
        existing.participants += booking.participants.length || 1;
        existing.checkedIn += booking.participants.filter((p) => p.checkedIn).length;
        if (booking.waiverStatus === 'pending' || booking.waiverStatus === 'partial') {
          existing.waiversOutstanding += booking.participants.filter((p) => !p.waiverSignatureId).length;
        }
        for (const staffId of item.assignedStaffIds) {
          if (!existing.staffIds.includes(staffId)) existing.staffIds.push(staffId);
        }
        groups.set(key, existing);
      }
    }

    return [...groups.values()].sort((a, b) => a.startAt.localeCompare(b.startAt));
  }

  /* -------------------------- customers ------------------------ */

  listCustomers(filters: CustomerFilters = {}): Page<Customer> {
    let rows = this.data.customers;

    if (filters.search) {
      const q = filters.search.toLowerCase().trim();
      rows = rows.filter(
        (c) =>
          `${c.firstName} ${c.lastName}`.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          (c.phone ?? '').includes(q),
      );
    }
    if (filters.tags?.length) {
      rows = rows.filter((c) => filters.tags!.some((t) => c.tags.includes(t)));
    }
    if (filters.minLifetimeValue != null) {
      rows = rows.filter((c) => c.stats.lifetimeValue >= filters.minLifetimeValue!);
    }
    if (filters.hasMembership != null) {
      rows = rows.filter((c) => Boolean(c.membershipId) === filters.hasMembership);
    }
    if (filters.marketingOptIn) {
      rows = rows.filter((c) => c.marketingOptIn[filters.marketingOptIn!]);
    }

    const sorted = sortRows(rows, filters.sort, (customer, field) => {
      switch (field) {
        case 'name': return `${customer.lastName} ${customer.firstName}`;
        case 'lifetimeValue': return customer.stats.lifetimeValue;
        case 'bookings': return customer.stats.bookingCount;
        case 'lastBooked': return customer.lastBookedAt ?? '';
        default: return customer.stats.lifetimeValue;
      }
    }, 'lifetimeValue', 'desc');

    return paginate(sorted, filters.offset, filters.limit);
  }

  getCustomerDetail(id: ID) {
    const customer = this.index.customerById.get(id);
    if (!customer) return undefined;
    const bookings = (this.index.bookingsByCustomer.get(id) ?? []).sort((a, b) =>
      b.startAt.localeCompare(a.startAt),
    );
    return {
      customer,
      bookings,
      payments: this.data.payments.filter((p) => p.customerId === id),
      reviews: this.data.reviews.filter((r) => r.customerId === id),
      waivers: this.data.waiverSignatures.filter((w) => w.customerId === id),
      threads: this.data.threads.filter((t) => t.customerId === id),
      storeCredits: this.data.storeCredits.filter((c) => c.customerId === id),
      membership: this.data.memberships.find((m) => m.customerId === id),
    };
  }

  /* -------------------------- resources ------------------------ */

  listResources(filters: ResourceFilters = {}): Page<Resource> {
    let rows = this.data.resources;

    if (filters.resourceTypeIds?.length) {
      const set = new Set(filters.resourceTypeIds);
      rows = rows.filter((r) => set.has(r.resourceTypeId));
    }
    if (filters.locationIds?.length) {
      const set = new Set(filters.locationIds);
      rows = rows.filter((r) => set.has(r.locationId));
    }
    if (filters.statuses?.length) {
      const set = new Set(filters.statuses);
      rows = rows.filter((r) => set.has(r.status));
    }
    if (filters.conditions?.length) {
      const set = new Set(filters.conditions);
      rows = rows.filter((r) => set.has(r.condition));
    }
    if (filters.tags?.length) {
      rows = rows.filter((r) => filters.tags!.some((t) => r.tags.includes(t)));
    }
    if (filters.search) {
      const q = filters.search.toLowerCase().trim();
      rows = rows.filter((r) => r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q));
    }

    const sorted = sortRows(rows, filters.sort, (resource, field) => {
      switch (field) {
        case 'code': return resource.code;
        case 'status': return resource.status;
        case 'condition': return resource.condition;
        case 'bookings': return resource.totalBookings;
        default: return resource.code;
      }
    }, 'code', 'asc');

    return paginate(sorted, filters.offset, filters.limit);
  }

  /** Live status of every pool at a moment in time. */
  resourcePoolSummary(at: ISODateTime) {
    return this.data.resourceTypes.map((type) => {
      const units = this.data.resources.filter((r) => r.resourceTypeId === type.id);
      const outNow = this.data.resourceAssignments.filter(
        (a) =>
          a.resourceTypeId === type.id &&
          a.status !== 'released' &&
          overlaps(at, at, a.startAt, a.endAt),
      );
      const inService = units.filter((u) => u.status === 'maintenance' || u.status === 'damaged');

      return {
        type,
        total: units.length,
        outNow: outNow.length,
        inService: inService.length,
        available: units.filter((u) => u.status === 'available').length - outNow.length,
        utilization: units.length > 0 ? outNow.length / units.length : 0,
      };
    });
  }

  /* --------------------------- generic ------------------------- */

  /** Escape hatch for modules that only need to read one collection. */
  all<K extends keyof Dataset>(collection: K): Dataset[K] {
    return this.data[collection];
  }
}

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */

function paginate<T>(rows: T[], offset = 0, limit = 50): Page<T> {
  return {
    items: rows.slice(offset, offset + limit),
    total: rows.length,
    offset,
    limit,
  };
}

function sortRows<T>(
  rows: T[],
  sort: SortSpec | undefined,
  valueOf: (row: T, field: string) => string | number,
  defaultField: string,
  defaultDirection: 'asc' | 'desc',
): T[] {
  const field = sort?.field ?? defaultField;
  const direction = sort?.direction ?? defaultDirection;
  const factor = direction === 'asc' ? 1 : -1;

  return [...rows].sort((a, b) => {
    const av = valueOf(a, field);
    const bv = valueOf(b, field);
    if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * factor;
    return String(av).localeCompare(String(bv)) * factor;
  });
}
