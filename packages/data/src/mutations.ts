import type {
  AuditEvent,
  Booking,
  BookingAddOn,
  BookingItem,
  BookingLine,
  BookingSource,
  Cart,
  CancellationReason,
  Cents,
  ID,
  ISODateTime,
  Notification,
  Participant,
  Payment,
  Session,
  Tip,
  WaitlistEntry,
  WaiverSignature,
} from '@peek/core';
import {
  addMinutes,
  computeTotals,
  dateKey,
  derivePaymentStatus,
  generateBookingCode,
  generatedSessionId,
  materializeAssignments,
  planAssignment,
  quoteCancellation,
  quoteReschedule,
  resolvePrice,
} from '@peek/core';
import type { Repository } from './repository';

/**
 * The write path.
 *
 * Every mutation runs the same engines the read path does, then keeps the
 * derived state consistent: session counts, resource assignments, customer
 * roll-ups, payment status, the audit log and operator notifications.
 *
 * These are free functions rather than repository methods so the boundary
 * between "reads the dataset" and "changes the dataset" stays visible at the
 * call site — and so porting to SQL means wrapping each one in a transaction
 * rather than untangling a class.
 */

export interface MutationContext {
  /** Who is doing this. `system` for automated work. */
  actorId?: ID;
  actorName: string;
  actorType: AuditEvent['actorType'];
  /** Pinned so a whole request shares one timestamp. */
  now?: ISODateTime;
}

export interface MutationResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  /** Field-level problems, for form rendering. */
  fieldErrors?: Record<string, string>;
}

export function fail<T>(error: string, fieldErrors?: Record<string, string>): MutationResult<T> {
  return { ok: false, error, fieldErrors };
}

export function ok<T>(data: T): MutationResult<T> {
  return { ok: true, data };
}

/* ------------------------------------------------------------------ *
 * Bookkeeping helpers
 * ------------------------------------------------------------------ */

let sequence = 0;
export function nextId(prefix: string): string {
  sequence += 1;
  return `${prefix}_${Date.now().toString(36)}${sequence.toString(36).padStart(3, '0')}`;
}

export function audit(
  repo: Repository,
  ctx: MutationContext,
  event: {
    action: string;
    entityType: string;
    entityId: ID;
    summary: string;
    metadata?: Record<string, unknown>;
  },
): void {
  repo.data.auditEvents.unshift({
    id: nextId('aud'),
    orgId: repo.orgId,
    at: ctx.now ?? new Date().toISOString(),
    actorId: ctx.actorId ?? 'system',
    actorName: ctx.actorName,
    actorType: ctx.actorType,
    ...event,
  });
}

function notify(
  repo: Repository,
  notification: Omit<Notification, 'id' | 'orgId' | 'at' | 'read'> & { at?: ISODateTime },
): void {
  repo.data.notifications.unshift({
    id: nextId('ntf'),
    orgId: repo.orgId,
    at: notification.at ?? new Date().toISOString(),
    read: false,
    ...notification,
  });
}

/** Session rows are lazy — materialize on first write against a slot. */
function ensureSession(
  repo: Repository,
  productId: ID,
  locationId: ID,
  startAt: ISODateTime,
  endAt: ISODateTime,
  now: ISODateTime,
): Session {
  const id = generatedSessionId(productId, startAt);
  const existing = repo.data.sessions.find((session) => session.id === id);
  if (existing) return existing;

  const product = repo.index.productById.get(productId);
  const session: Session = {
    id,
    orgId: repo.orgId,
    productId,
    locationId,
    startAt,
    endAt,
    capacity: product?.defaultCapacity ?? 0,
    booked: 0,
    held: 0,
    status: 'scheduled',
    assignedStaffIds: [],
    assignedResourceIds: [],
    createdAt: now,
    updatedAt: now,
  };
  repo.data.sessions.push(session);
  return session;
}

/** Recompute a customer's lifetime stats from their bookings. */
function refreshCustomerStats(repo: Repository, customerId: ID): void {
  const customer = repo.index.customerById.get(customerId);
  if (!customer) return;

  const bookings = repo.data.bookings.filter((booking) => booking.customerId === customerId);
  const counted = bookings.filter((booking) => booking.status !== 'pending' && booking.status !== 'hold');

  customer.stats.bookingCount = counted.length;
  customer.stats.completedCount = counted.filter((b) => b.status === 'completed').length;
  customer.stats.cancelledCount = counted.filter((b) => b.status === 'cancelled').length;
  customer.stats.noShowCount = counted.filter((b) => b.status === 'no_show').length;
  customer.stats.lifetimeValue = counted.reduce(
    (sum, b) => sum + Math.max(0, b.totals.paidTotal - b.totals.refundedTotal),
    0,
  );
  customer.stats.totalTips = counted.reduce((sum, b) => sum + b.totals.tipTotal, 0);
  customer.stats.averageOrderValue =
    counted.length > 0 ? Math.round(customer.stats.lifetimeValue / counted.length) : 0;

  const dates = counted.map((b) => b.createdAt).sort();
  customer.firstBookedAt = dates[0];
  customer.lastBookedAt = dates[dates.length - 1];

  customer.storeCreditBalance = repo.data.storeCredits
    .filter((credit) => credit.customerId === customerId && credit.status === 'active')
    .reduce((sum, credit) => sum + credit.remainingAmount, 0);
}

/* ------------------------------------------------------------------ *
 * Create a booking
 * ------------------------------------------------------------------ */

export interface CreateBookingInput {
  productId: ID;
  startAt: ISODateTime;
  /** Omit to use the product's own duration. */
  durationMinutes?: number;
  lines: { ratePlanId: ID; quantity: number }[];
  addOns?: { addOnId: ID; quantity: number }[];
  customer: {
    id?: ID;
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    marketingOptIn?: boolean;
  };
  participants?: { firstName: string; lastName: string; type?: Participant['type'] }[];
  source: BookingSource;
  promoCode?: string;
  /** A gift card code to spend against this booking. */
  giftCardCode?: string;
  protection?: boolean;
  tipAmount?: Cents;
  /** How the guest paid. Cash and terminal imply an operator took it. */
  paymentMethod?: Payment['method'];
  /** Pay a deposit only, leaving a balance. */
  payDepositOnly?: boolean;
  notes?: string;
  locationId?: ID;
  attribution?: Booking['attribution'];
  /** Set when this booking came from recovering an abandoned cart. */
  fromCartId?: ID;
}

export function createBooking(
  repo: Repository,
  input: CreateBookingInput,
  ctx: MutationContext,
): MutationResult<Booking> {
  const now = ctx.now ?? new Date().toISOString();

  const product = repo.index.productById.get(input.productId);
  if (!product) return fail('Product not found.', { productId: 'unknown product' });
  if (product.status !== 'active') return fail('This product is not currently on sale.');

  if (input.lines.length === 0) return fail('Add at least one guest or unit.', { lines: 'required' });

  const durationMinutes = input.durationMinutes ?? product.durationMinutes;
  const startAt = input.startAt;
  const endAt = addMinutes(startAt, durationMinutes);
  const locationId = input.locationId ?? product.locationIds[0] ?? repo.data.locations[0].id;

  /* ------------------------- capacity ------------------------- */

  const partySize = input.lines.reduce((sum, line) => sum + line.quantity, 0);
  const session = ensureSession(repo, product.id, locationId, startAt, endAt, now);
  const remaining = session.capacity - session.booked - session.held;

  if (partySize > remaining) {
    return fail(
      remaining <= 0
        ? 'That time is sold out.'
        : `Only ${remaining} ${remaining === 1 ? 'spot is' : 'spots are'} left at that time.`,
      { lines: 'exceeds remaining capacity' },
    );
  }

  if (partySize < product.minParticipants) {
    return fail(`This product needs at least ${product.minParticipants} guests.`, {
      lines: `minimum ${product.minParticipants}`,
    });
  }

  /* -------------------------- pricing ------------------------- */

  const resolvedLines: BookingLine[] = [];
  for (const [index, line] of input.lines.entries()) {
    const plan = repo.index.ratePlanById.get(line.ratePlanId);
    if (!plan || plan.productId !== product.id) {
      return fail(`Rate plan ${line.ratePlanId} does not belong to this product.`);
    }
    if (line.quantity <= 0) continue;

    const resolved = resolvePrice(plan, product, repo.data.pricingSchedules, {
      now,
      startAt,
      endAt,
      partySize,
      remainingCapacityRatio: session.capacity > 0 ? remaining / session.capacity : undefined,
    });

    resolvedLines.push({
      id: nextId(`bl${index}`),
      ratePlanId: plan.id,
      ratePlanName: plan.name,
      unitType: plan.unitType,
      participantType: plan.participantType,
      quantity: line.quantity,
      listUnitPrice: resolved.listUnitPrice,
      unitPrice: resolved.unitPrice,
      priceAdjustments: resolved.adjustments,
      total: resolved.unitPrice * line.quantity,
    });
  }

  if (resolvedLines.length === 0) return fail('Add at least one guest or unit.', { lines: 'required' });

  const resolvedAddOns: BookingAddOn[] = (input.addOns ?? [])
    .filter((entry) => entry.quantity > 0)
    .map((entry) => {
      const addOn = repo.index.addOnById.get(entry.addOnId);
      return {
        id: nextId('bao'),
        addOnId: entry.addOnId,
        name: addOn?.name ?? entry.addOnId,
        quantity: entry.quantity,
        unitPrice: addOn?.price ?? 0,
        total: (addOn?.price ?? 0) * entry.quantity,
        addedAfterBooking: false,
      };
    });

  const promo = input.promoCode
    ? repo.data.promoCodes.find(
        (code) => code.code.toLowerCase() === input.promoCode!.toLowerCase() && code.active,
      )
    : undefined;

  if (input.promoCode && !promo) {
    return fail('That promo code is not valid.', { promoCode: 'unknown or expired' });
  }
  if (promo?.minPartySize && partySize < promo.minPartySize) {
    return fail(`${promo.code} needs a party of ${promo.minPartySize} or more.`, {
      promoCode: `minimum party of ${promo.minPartySize}`,
    });
  }

  const bookingId = nextId('bkg');
  const itemId = nextId('bit');

  const item: BookingItem = {
    id: itemId,
    productId: product.id,
    productName: product.name,
    sessionId: session.id,
    startAt,
    endAt,
    durationMinutes,
    lines: resolvedLines,
    addOns: resolvedAddOns,
    assignedResourceIds: [],
    assignedStaffIds: [],
    subtotal: resolvedLines.reduce((sum, line) => sum + line.total, 0),
    status: 'active',
  };

  /*
   * Gift cards are applied after the rest of the total is known, because a card
   * spends what the basket costs rather than a fixed amount — the balance and
   * the basket both have to be settled before either can be resolved against
   * the other.
   *
   * Priced in two passes: once to learn the total, once with the card applied.
   * Cheaper than threading a placeholder through the engine, and it means the
   * card can never reduce a total the engine has not already agreed.
   */
  const provisional = computeTotals({
    items: [item],
    products: new Map([[product.id, product]]),
    fees: repo.data.fees,
    taxRates: repo.data.taxRates,
    promo: promo ?? null,
    tipAmount: input.tipAmount ?? 0,
    protectionPurchased: input.protection ?? false,
    protectionRateBps: 800,
  });

  let giftCardApplied = 0;
  let giftCard: { code: string } | undefined;

  if (input.giftCardCode) {
    const card = repo.data.giftCards.find(
      (entry) => entry.code.toUpperCase() === input.giftCardCode!.trim().toUpperCase(),
    );

    if (!card) {
      return fail('That gift card code is not valid.', { giftCardCode: 'unknown' });
    }
    if (card.status === 'void' || card.status === 'issued') {
      return fail('That gift card cannot be used yet.', { giftCardCode: 'not available' });
    }
    if (card.expiresAt && card.expiresAt < now) {
      return fail('That gift card has expired.', { giftCardCode: 'expired' });
    }
    if (card.remainingAmount <= 0) {
      return fail('That gift card has already been spent.', { giftCardCode: 'spent' });
    }
    if (card.productIds.length > 0 && !card.productIds.includes(product.id)) {
      return fail('That gift card cannot be used on this experience.', {
        giftCardCode: 'not valid here',
      });
    }

    // Never against the tip: a tip is the guide's money, not the operator's to
    // discount, and a card that swallowed it would quietly cost somebody wages.
    const spendable = provisional.grandTotal - provisional.tipTotal;
    giftCardApplied = Math.min(card.remainingAmount, Math.max(0, spendable));
    giftCard = { code: card.code };
  }

  const totals = giftCardApplied > 0
    ? computeTotals({
        items: [item],
        products: new Map([[product.id, product]]),
        fees: repo.data.fees,
        taxRates: repo.data.taxRates,
        promo: promo ?? null,
        tipAmount: input.tipAmount ?? 0,
        protectionPurchased: input.protection ?? false,
        protectionRateBps: 800,
        giftCardApplied,
      })
    : provisional;

  /* -------------------------- customer ------------------------ */

  const email = input.customer.email.trim().toLowerCase();
  let customer =
    (input.customer.id ? repo.index.customerById.get(input.customer.id) : undefined) ??
    repo.data.customers.find((c) => c.email.toLowerCase() === email);

  if (customer?.blocked) {
    return fail('This guest cannot book online. Contact them directly.', { email: 'blocked' });
  }

  if (!customer) {
    customer = {
      id: nextId('cus'),
      orgId: repo.orgId,
      firstName: input.customer.firstName.trim(),
      lastName: input.customer.lastName.trim(),
      email,
      phone: input.customer.phone?.trim(),
      locale: repo.data.org.locale,
      stats: {
        bookingCount: 0,
        completedCount: 0,
        cancelledCount: 0,
        noShowCount: 0,
        lifetimeValue: 0,
        averageOrderValue: 0,
        totalTips: 0,
        reviewsLeft: 0,
      },
      tags: [],
      marketingOptIn: {
        email: input.customer.marketingOptIn ?? false,
        sms: false,
        whatsapp: false,
      },
      storeCreditBalance: 0,
      blocked: false,
      source: input.source === 'pos' ? 'pos' : input.source === 'ota' ? 'ota' : 'online',
      createdAt: now,
      updatedAt: now,
    };
    repo.data.customers.push(customer);
  }

  /* ------------------------ participants ---------------------- */

  const headcount =
    resolvedLines
      .filter((line) => line.unitType === 'person')
      .reduce((sum, line) => sum + line.quantity, 0) || 1;

  const participants: Participant[] = [];
  for (let index = 0; index < headcount; index += 1) {
    const supplied = input.participants?.[index];
    participants.push({
      id: nextId('par'),
      bookingItemId: itemId,
      firstName: supplied?.firstName ?? (index === 0 ? customer.firstName : `Guest ${index + 1}`),
      lastName: supplied?.lastName ?? customer.lastName,
      type: supplied?.type ?? 'adult',
      email: index === 0 ? customer.email : undefined,
      phone: index === 0 ? customer.phone : undefined,
      customFields: {},
      checkedIn: false,
    });
  }

  /* ------------------------- assignment ----------------------- */

  const plan = planAssignment(
    {
      bookingId,
      bookingItemId: itemId,
      sessionId: session.id,
      startAt,
      endAt,
      participantCount: headcount,
      unitCount: resolvedLines
        .filter((line) => line.unitType === 'unit')
        .reduce((sum, line) => sum + line.quantity, 0),
    },
    {
      product,
      resourceTypes: repo.index.resourceTypeById,
      resources: repo.data.resources,
      assignments: repo.data.resourceAssignments,
      maintenance: repo.data.maintenance,
      blocks: repo.data.availabilityBlocks,
    },
  );

  // A hard shortfall means the gear physically is not there, whatever the
  // seat count says.
  if (!plan.satisfied) {
    return fail(
      plan.shortfalls[0]
        ? `Not enough ${plan.shortfalls[0].resourceTypeName.toLowerCase()} available — ${plan.shortfalls[0].reason.toLowerCase()}.`
        : 'Equipment is not available for that time.',
      { lines: 'insufficient equipment' },
    );
  }

  const assignments = materializeAssignments(plan, {
    bookingId,
    bookingItemId: itemId,
    sessionId: session.id,
    startAt,
    endAt,
    participantCount: headcount,
    unitCount: partySize,
  }, {
    product,
    resourceTypes: repo.index.resourceTypeById,
    resources: repo.data.resources,
    assignments: repo.data.resourceAssignments,
    maintenance: repo.data.maintenance,
    blocks: repo.data.availabilityBlocks,
  }, {
    orgId: repo.orgId,
    source: input.source === 'back_office' || input.source === 'phone' ? 'manual' : 'auto',
    userId: ctx.actorType === 'user' ? ctx.actorId : undefined,
    now,
  });

  item.assignedResourceIds = plan.resourceIds;

  /* -------------------------- payment ------------------------- */

  const paidTotal = input.payDepositOnly
    ? Math.round(totals.grandTotal * 0.3)
    : totals.grandTotal;

  const method = input.paymentMethod ?? 'card';
  const processorFee = method === 'cash' ? 0 : Math.round(paidTotal * 0.029) + 30;

  const payments: Payment[] = [];
  if (paidTotal > 0) {
    payments.push({
      id: nextId('pay'),
      orgId: repo.orgId,
      bookingId,
      customerId: customer.id,
      locationId,
      amount: paidTotal,
      currency: repo.data.org.currency,
      method,
      state: 'succeeded',
      intent: 'sale',
      processorRef: `pi_${nextId('x')}`,
      processorFee,
      netAmount: paidTotal - processorFee,
      card:
        method === 'cash'
          ? undefined
          : { brand: 'visa', last4: '4242', expMonth: 12, expYear: 2029, wallet: 'none' },
      takenByUserId: ctx.actorType === 'user' ? ctx.actorId : undefined,
      refunds: [],
      tipAmount: input.tipAmount ?? 0,
      createdAt: now,
      updatedAt: now,
    });
  }

  // Rentals authorize a refundable hold alongside the charge.
  if (product.securityDeposit && totals.depositTotal > 0) {
    payments.push({
      id: nextId('pay'),
      orgId: repo.orgId,
      bookingId,
      customerId: customer.id,
      locationId,
      amount: totals.depositTotal,
      currency: repo.data.org.currency,
      method: 'card',
      state: 'authorized',
      intent: 'deposit_hold',
      releasesAt: addMinutes(endAt, product.securityDeposit.autoReleaseHours * 60),
      processorRef: `pi_hold_${nextId('x')}`,
      processorFee: 0,
      netAmount: 0,
      refunds: [],
      tipAmount: 0,
      createdAt: now,
      updatedAt: now,
    });
  }

  totals.paidTotal = paidTotal;
  totals.balanceDue = Math.max(0, totals.grandTotal - paidTotal);

  /* -------------------------- commit -------------------------- */

  const booking: Booking = {
    id: bookingId,
    orgId: repo.orgId,
    code: generateBookingCode(repo.data.bookings.length * 7919 + sequence),
    customerId: customer.id,
    locationId,
    status: 'confirmed',
    paymentStatus: derivePaymentStatus(totals.grandTotal, paidTotal, 0, input.payDepositOnly),
    source: input.source,
    items: [item],
    participants,
    totals,
    startAt,
    endAt,
    currency: repo.data.org.currency,
    promoCodeId: promo?.id,
    giftCardIds: [],
    storeCreditApplied: 0,
    protection: input.protection
      ? { purchased: true, premium: totals.protectionTotal, rateBps: 800, claimStatus: 'none' }
      : undefined,
    notes: input.notes
      ? [
          {
            id: nextId('bnt'),
            at: now,
            authorId: ctx.actorId ?? 'system',
            authorName: ctx.actorName,
            body: input.notes,
            visibility: 'internal',
            pinned: false,
          },
        ]
      : [],
    customFields: {},
    waiverStatus: product.waiverTemplateId ? 'pending' : 'not_required',
    rescheduleHistory: [],
    createdByUserId: ctx.actorType === 'user' ? ctx.actorId : undefined,
    attribution: input.attribution,
    createdAt: now,
    updatedAt: now,
  };

  repo.data.bookings.unshift(booking);

  /*
   * Debit the gift card.
   *
   * After the booking exists, so the redemption can name it — and so a failure
   * anywhere earlier leaves the card untouched rather than spent against a
   * booking that never happened. The balance is re-checked because the quote
   * above may be seconds old and the same code may have been used on another
   * device in between.
   */
  if (giftCard && giftCardApplied > 0) {
    const card = repo.data.giftCards.find((entry) => entry.code === giftCard!.code);
    if (card && card.remainingAmount >= giftCardApplied) {
      card.remainingAmount -= giftCardApplied;
      card.redemptions = [
        ...card.redemptions,
        { bookingId: booking.id, amount: giftCardApplied, at: now },
      ];
      card.status = card.remainingAmount === 0 ? 'depleted' : 'active';
      card.updatedAt = now;
      booking.giftCardIds = [card.id];

      audit(repo, ctx, {
        action: 'gift_card.redeemed',
        entityType: 'gift_card',
        entityId: card.id,
        summary: `${(giftCardApplied / 100).toFixed(2)} of ${card.code} spent on ${booking.code}`,
        metadata: { bookingId: booking.id, remaining: card.remainingAmount },
      });
    }
  }
  repo.data.payments.push(...payments);
  repo.data.resourceAssignments.push(...assignments);

  session.booked += partySize;
  session.updatedAt = now;
  if (session.booked >= session.capacity) session.status = 'sold_out';

  for (const resourceId of plan.resourceIds) {
    const resource = repo.index.resourceById.get(resourceId);
    if (resource) resource.totalBookings += 1;
  }

  if (promo) promo.redemptionCount += 1;

  if (input.fromCartId) {
    const cart = repo.data.carts.find((c) => c.id === input.fromCartId);
    if (cart) {
      cart.status = 'converted';
      cart.convertedBookingId = bookingId;
      cart.updatedAt = now;
    }
  }

  repo.reindex();
  refreshCustomerStats(repo, customer.id);

  audit(repo, ctx, {
    action: 'booking.created',
    entityType: 'booking',
    entityId: bookingId,
    summary: `${booking.code} created via ${input.source.replace(/_/g, ' ')} — ${product.name}`,
    metadata: { total: totals.grandTotal, partySize },
  });

  notify(repo, {
    kind: 'new_booking',
    severity: 'success',
    title: `New booking — ${product.name}`,
    body: `${customer.firstName} ${customer.lastName} · ${partySize} ${partySize === 1 ? 'guest' : 'guests'} · ${(totals.grandTotal / 100).toFixed(2)}`,
    href: `/bookings/${bookingId}`,
    entityType: 'booking',
    entityId: bookingId,
    at: now,
  });

  return ok(booking);
}

/* ------------------------------------------------------------------ *
 * Cancel
 * ------------------------------------------------------------------ */

export interface CancelBookingInput {
  reason: CancellationReason;
  note?: string;
  byGuest?: boolean;
  /** Force store credit instead of cash, or vice versa. */
  asStoreCredit?: boolean;
}

export function cancelBooking(
  repo: Repository,
  bookingId: ID,
  input: CancelBookingInput,
  ctx: MutationContext,
): MutationResult<Booking> {
  const now = ctx.now ?? new Date().toISOString();
  const booking = repo.getBooking(bookingId);
  if (!booking) return fail('Booking not found.');
  if (booking.status === 'cancelled') return fail('This booking is already cancelled.');
  if (booking.status === 'completed') return fail('A completed booking cannot be cancelled.');

  const product = repo.index.productById.get(booking.items[0]?.productId ?? '');
  const policy =
    (product && repo.index.policyById.get(product.policyId)) ??
    repo.data.policies.find((p) => p.isDefault);

  if (!policy) return fail('No cancellation policy is attached to this product.');

  const quote = quoteCancellation(booking, policy, now, {
    reason: input.reason,
    override: input.asStoreCredit != null ? { asCredit: input.asStoreCredit } : undefined,
  });

  booking.status = 'cancelled';
  booking.updatedAt = now;
  booking.cancellation = {
    at: now,
    byUserId: input.byGuest ? undefined : ctx.actorId,
    byGuest: input.byGuest ?? false,
    reason: input.reason,
    note: input.note,
    policyWindowLabel: quote.window?.label,
    refundAmount: quote.refundAmount,
    storeCreditAmount: quote.storeCreditAmount,
    feeRetained: quote.feeRetained,
    coveredByProtection: quote.coveredByProtection,
  };

  for (const item of booking.items) item.status = 'cancelled';

  // Cash refund against the original charge.
  if (quote.refundAmount > 0) {
    const payment = repo.data.payments.find(
      (p) => p.bookingId === bookingId && p.intent === 'sale' && p.state === 'succeeded',
    );
    if (payment) {
      payment.refunds.push({
        id: nextId('ref'),
        amount: quote.refundAmount,
        reason: input.reason.replace(/_/g, ' '),
        at: now,
        byUserId: ctx.actorId,
        state: 'succeeded',
        asStoreCredit: false,
      });
      payment.state =
        quote.refundAmount >= payment.amount ? 'refunded' : 'partially_refunded';
      payment.updatedAt = now;
    }
  }

  // Store credit never touches the processor.
  if (quote.storeCreditAmount > 0) {
    repo.data.storeCredits.push({
      id: nextId('stc'),
      orgId: repo.orgId,
      customerId: booking.customerId,
      originalAmount: quote.storeCreditAmount,
      remainingAmount: quote.storeCreditAmount,
      issuedFromBookingId: bookingId,
      reason: 'Cancellation converted to store credit',
      expiresAt: addMinutes(now, policy.storeCreditExpiryDays * 24 * 60),
      status: 'active',
      redemptions: [],
      createdAt: now,
      updatedAt: now,
    });
  }

  booking.totals.refundedTotal = quote.refundAmount;
  booking.paymentStatus = derivePaymentStatus(
    booking.totals.grandTotal,
    booking.totals.paidTotal,
    quote.refundAmount,
  );

  // Free the capacity and the gear.
  releaseHeldCapacity(repo, booking, now);

  repo.reindex();
  refreshCustomerStats(repo, booking.customerId);

  audit(repo, ctx, {
    action: 'booking.cancelled',
    entityType: 'booking',
    entityId: bookingId,
    summary: `${booking.code} cancelled — ${input.reason.replace(/_/g, ' ')}${
      quote.refundAmount > 0 ? `, ${(quote.refundAmount / 100).toFixed(2)} refunded` : ''
    }`,
    metadata: { reason: input.reason, refund: quote.refundAmount, credit: quote.storeCreditAmount },
  });

  // A freed seat on a sold-out departure is what the waitlist agent watches for.
  const sessionId = booking.items[0]?.sessionId;
  if (sessionId) {
    const waiting = repo.data.waitlistEntries.filter(
      (entry) => entry.sessionId === sessionId && entry.status === 'waiting',
    );
    if (waiting.length > 0) {
      notify(repo, {
        kind: 'waitlist_offer',
        severity: 'info',
        title: 'A seat freed up on a waitlisted departure',
        body: `${waiting.length} people are waiting. Offers go out automatically.`,
        href: '/waitlists',
        at: now,
      });
    }
  }

  return ok(booking);
}

/** Give back the seats and the units a booking was holding. */
function releaseHeldCapacity(repo: Repository, booking: Booking, now: ISODateTime): void {
  for (const item of booking.items) {
    if (!item.sessionId) continue;
    const session = repo.data.sessions.find((s) => s.id === item.sessionId);
    if (!session) continue;

    const seats = item.lines.reduce((sum, line) => sum + line.quantity, 0);
    session.booked = Math.max(0, session.booked - seats);
    session.updatedAt = now;
    if (session.status === 'sold_out' && session.booked < session.capacity) {
      session.status = 'scheduled';
    }
  }

  for (const assignment of repo.data.resourceAssignments) {
    if (assignment.bookingId === booking.id && assignment.status !== 'returned') {
      assignment.status = 'released';
      assignment.updatedAt = now;
    }
  }
}

/* ------------------------------------------------------------------ *
 * Reschedule
 * ------------------------------------------------------------------ */

export function rescheduleBooking(
  repo: Repository,
  bookingId: ID,
  newStartAt: ISODateTime,
  ctx: MutationContext & { byGuest?: boolean },
): MutationResult<Booking> {
  const now = ctx.now ?? new Date().toISOString();
  const booking = repo.getBooking(bookingId);
  if (!booking) return fail('Booking not found.');

  const item = booking.items[0];
  const product = repo.index.productById.get(item?.productId ?? '');
  if (!item || !product) return fail('This booking has no reschedulable item.');

  const policy =
    repo.index.policyById.get(product.policyId) ?? repo.data.policies.find((p) => p.isDefault);
  if (!policy) return fail('No policy is attached to this product.');

  const quote = quoteReschedule(booking, policy, now);
  if (!quote.allowed) return fail(quote.reason ?? 'This booking cannot be rescheduled.');
  if (ctx.byGuest && !policy.allowSelfReschedule) {
    return fail('This booking has to be rescheduled by our team. Get in touch and we will sort it.');
  }

  const newEndAt = addMinutes(newStartAt, item.durationMinutes);
  const seats = item.lines.reduce((sum, line) => sum + line.quantity, 0);

  const target = ensureSession(repo, product.id, booking.locationId, newStartAt, newEndAt, now);
  if (target.capacity - target.booked - target.held < seats) {
    return fail('That time does not have room for your party.', { startAt: 'sold out' });
  }

  const previousStartAt = booking.startAt;
  releaseHeldCapacity(repo, booking, now);

  // Re-run assignment against the new window — the old units may be busy.
  const plan = planAssignment(
    {
      bookingId,
      bookingItemId: item.id,
      sessionId: target.id,
      startAt: newStartAt,
      endAt: newEndAt,
      participantCount: booking.participants.length || 1,
      unitCount: item.lines
        .filter((line) => line.unitType === 'unit')
        .reduce((sum, line) => sum + line.quantity, 0),
    },
    {
      product,
      resourceTypes: repo.index.resourceTypeById,
      resources: repo.data.resources,
      assignments: repo.data.resourceAssignments.filter((a) => a.bookingId !== bookingId),
      maintenance: repo.data.maintenance,
      blocks: repo.data.availabilityBlocks,
    },
  );

  if (!plan.satisfied) {
    // Put the original capacity back before bailing out.
    target.booked = Math.max(0, target.booked);
    const original = ensureSession(repo, product.id, booking.locationId, previousStartAt, item.endAt, now);
    original.booked += seats;
    return fail('Equipment is not available at that time.', { startAt: 'no equipment' });
  }

  repo.data.resourceAssignments = repo.data.resourceAssignments.filter(
    (a) => a.bookingId !== bookingId,
  );
  repo.data.resourceAssignments.push(
    ...materializeAssignments(
      plan,
      {
        bookingId,
        bookingItemId: item.id,
        sessionId: target.id,
        startAt: newStartAt,
        endAt: newEndAt,
        participantCount: booking.participants.length || 1,
        unitCount: seats,
      },
      {
        product,
        resourceTypes: repo.index.resourceTypeById,
        resources: repo.data.resources,
        assignments: repo.data.resourceAssignments,
        maintenance: repo.data.maintenance,
        blocks: repo.data.availabilityBlocks,
      },
      { orgId: repo.orgId, source: 'auto', userId: ctx.actorId, now },
    ),
  );

  item.startAt = newStartAt;
  item.endAt = newEndAt;
  item.sessionId = target.id;
  item.assignedResourceIds = plan.resourceIds;
  booking.startAt = newStartAt;
  booking.endAt = newEndAt;
  booking.updatedAt = now;
  booking.rescheduleHistory.push({
    at: now,
    byGuest: ctx.byGuest ?? false,
    byUserId: ctx.byGuest ? undefined : ctx.actorId,
    fromStartAt: previousStartAt,
    toStartAt: newStartAt,
    feeCharged: quote.fee,
    reason: ctx.byGuest ? 'Guest self-rescheduled' : 'Rescheduled by staff',
  });

  target.booked += seats;
  target.updatedAt = now;
  if (target.booked >= target.capacity) target.status = 'sold_out';

  repo.reindex();

  audit(repo, ctx, {
    action: 'booking.rescheduled',
    entityType: 'booking',
    entityId: bookingId,
    summary: `${booking.code} moved to ${newStartAt.slice(0, 16).replace('T', ' ')}${
      quote.fee > 0 ? ` (${(quote.fee / 100).toFixed(2)} fee)` : ''
    }`,
    metadata: { from: previousStartAt, to: newStartAt, fee: quote.fee },
  });

  return ok(booking);
}

/* ------------------------------------------------------------------ *
 * Status transitions
 * ------------------------------------------------------------------ */

export function checkInBooking(
  repo: Repository,
  bookingId: ID,
  ctx: MutationContext,
): MutationResult<Booking> {
  const now = ctx.now ?? new Date().toISOString();
  const booking = repo.getBooking(bookingId);
  if (!booking) return fail('Booking not found.');
  if (booking.status === 'checked_in') return fail('Already checked in.');
  if (booking.status !== 'confirmed') {
    return fail(`Cannot check in a ${booking.status.replace(/_/g, ' ')} booking.`);
  }

  booking.status = 'checked_in';
  booking.checkInAt = now;
  booking.checkedInByUserId = ctx.actorId;
  booking.updatedAt = now;
  for (const participant of booking.participants) {
    participant.checkedIn = true;
    participant.checkedInAt = now;
  }

  for (const assignment of repo.data.resourceAssignments) {
    if (assignment.bookingId === bookingId && assignment.status === 'reserved') {
      assignment.status = 'checked_out';
      assignment.checkedOutAt = now;
      assignment.updatedAt = now;
    }
  }

  audit(repo, ctx, {
    action: 'booking.checked_in',
    entityType: 'booking',
    entityId: bookingId,
    summary: `${booking.code} checked in — ${booking.participants.length || 1} guests`,
  });

  return ok(booking);
}

export function completeBooking(
  repo: Repository,
  bookingId: ID,
  ctx: MutationContext & { returnCondition?: 'excellent' | 'good' | 'fair' | 'needs_repair' },
): MutationResult<Booking> {
  const now = ctx.now ?? new Date().toISOString();
  const booking = repo.getBooking(bookingId);
  if (!booking) return fail('Booking not found.');
  if (booking.status === 'completed') return fail('Already completed.');
  if (booking.status === 'cancelled') return fail('A cancelled booking cannot be completed.');

  booking.status = 'completed';
  booking.completedAt = now;
  booking.updatedAt = now;

  for (const assignment of repo.data.resourceAssignments) {
    if (assignment.bookingId === bookingId && assignment.status !== 'released') {
      assignment.status = 'returned';
      assignment.returnedAt = now;
      assignment.returnCondition = ctx.returnCondition ?? 'good';
      assignment.updatedAt = now;
    }
  }

  // Free the seats — the departure has happened.
  for (const item of booking.items) {
    if (!item.sessionId) continue;
    const session = repo.data.sessions.find((s) => s.id === item.sessionId);
    if (session && session.status === 'scheduled') session.status = 'completed';
  }

  // Release the deposit hold now the gear is back and undamaged.
  if (!ctx.returnCondition || ctx.returnCondition !== 'needs_repair') {
    for (const payment of repo.data.payments) {
      if (payment.bookingId === bookingId && payment.intent === 'deposit_hold' && !payment.releasedAt) {
        payment.releasedAt = now;
        payment.state = 'voided';
        payment.updatedAt = now;
      }
    }
  }

  refreshCustomerStats(repo, booking.customerId);

  audit(repo, ctx, {
    action: 'booking.completed',
    entityType: 'booking',
    entityId: bookingId,
    summary: `${booking.code} completed`,
  });

  return ok(booking);
}

/* ------------------------------------------------------------------ *
 * Post-booking additions
 * ------------------------------------------------------------------ */

export function addAddOnToBooking(
  repo: Repository,
  bookingId: ID,
  addOnId: ID,
  quantity: number,
  ctx: MutationContext,
): MutationResult<Booking> {
  const now = ctx.now ?? new Date().toISOString();
  const booking = repo.getBooking(bookingId);
  if (!booking) return fail('Booking not found.');
  if (booking.status === 'cancelled') return fail('This booking is cancelled.');

  const addOn = repo.index.addOnById.get(addOnId);
  if (!addOn || !addOn.active) return fail('That extra is not available.');
  if (quantity <= 0 || quantity > addOn.maxQuantity) {
    return fail(`Choose between 1 and ${addOn.maxQuantity}.`, { quantity: 'out of range' });
  }

  const item = booking.items.find((i) => i.status === 'active');
  if (!item) return fail('This booking has no active item.');

  const existing = item.addOns.find((entry) => entry.addOnId === addOnId);
  if (existing) {
    existing.quantity += quantity;
    existing.total = existing.unitPrice * existing.quantity;
  } else {
    item.addOns.push({
      id: nextId('bao'),
      addOnId,
      name: addOn.name,
      quantity,
      unitPrice: addOn.price,
      total: addOn.price * quantity,
      addedAfterBooking: true,
    });
  }

  const product = repo.index.productById.get(item.productId)!;
  const previousTotal = booking.totals.grandTotal;

  const recomputed = computeTotals({
    items: booking.items,
    products: new Map([[product.id, product]]),
    fees: repo.data.fees,
    taxRates: repo.data.taxRates,
    tipAmount: booking.totals.tipTotal,
    protectionPurchased: booking.protection?.purchased ?? false,
    protectionRateBps: booking.protection?.rateBps ?? 0,
  });

  const difference = recomputed.grandTotal - previousTotal;

  // The upsell is charged immediately to the card on file.
  if (difference > 0) {
    const processorFee = Math.round(difference * 0.029) + 30;
    repo.data.payments.push({
      id: nextId('pay'),
      orgId: repo.orgId,
      bookingId,
      customerId: booking.customerId,
      locationId: booking.locationId,
      amount: difference,
      currency: booking.currency,
      method: 'card',
      state: 'succeeded',
      intent: 'sale',
      processorRef: `pi_${nextId('x')}`,
      processorFee,
      netAmount: difference - processorFee,
      card: { brand: 'visa', last4: '4242', expMonth: 12, expYear: 2029, wallet: 'none' },
      refunds: [],
      tipAmount: 0,
      createdAt: now,
      updatedAt: now,
    });
  }

  recomputed.paidTotal = booking.totals.paidTotal + Math.max(0, difference);
  recomputed.refundedTotal = booking.totals.refundedTotal;
  recomputed.balanceDue = Math.max(0, recomputed.grandTotal - recomputed.paidTotal);
  booking.totals = recomputed;
  booking.paymentStatus = derivePaymentStatus(
    recomputed.grandTotal,
    recomputed.paidTotal,
    recomputed.refundedTotal,
  );
  booking.updatedAt = now;

  repo.reindex();
  refreshCustomerStats(repo, booking.customerId);

  audit(repo, ctx, {
    action: 'booking.addon_added',
    entityType: 'booking',
    entityId: bookingId,
    summary: `${quantity} × ${addOn.name} added to ${booking.code}`,
    metadata: { addOnId, quantity, charged: difference },
  });

  return ok(booking);
}

export function addTip(
  repo: Repository,
  bookingId: ID,
  amount: Cents,
  context: Tip['context'],
  ctx: MutationContext,
): MutationResult<Tip> {
  const now = ctx.now ?? new Date().toISOString();
  const booking = repo.getBooking(bookingId);
  if (!booking) return fail('Booking not found.');
  if (amount <= 0) return fail('Enter a tip amount.', { amount: 'must be positive' });

  const processorFee = Math.round(amount * 0.029) + 30;
  const payment: Payment = {
    id: nextId('pay'),
    orgId: repo.orgId,
    bookingId,
    customerId: booking.customerId,
    locationId: booking.locationId,
    amount,
    currency: booking.currency,
    method: 'card',
    state: 'succeeded',
    intent: 'sale',
    processorRef: `pi_tip_${nextId('x')}`,
    processorFee,
    netAmount: amount - processorFee,
    refunds: [],
    tipAmount: amount,
    createdAt: now,
    updatedAt: now,
  };

  const tip: Tip = {
    id: nextId('tip'),
    orgId: repo.orgId,
    bookingId,
    paymentId: payment.id,
    amount,
    context,
    staffIds: booking.items.flatMap((item) => item.assignedStaffIds),
    distributed: false,
    createdAt: now,
    updatedAt: now,
  };

  repo.data.payments.push(payment);
  repo.data.tips.push(tip);
  booking.totals.tipTotal += amount;
  booking.totals.paidTotal += amount;
  booking.updatedAt = now;

  repo.reindex();
  refreshCustomerStats(repo, booking.customerId);

  audit(repo, ctx, {
    action: 'tip.received',
    entityType: 'booking',
    entityId: bookingId,
    summary: `${(amount / 100).toFixed(2)} tip on ${booking.code} via ${context.replace(/_/g, ' ')}`,
  });

  return ok(tip);
}

/* ------------------------------------------------------------------ *
 * Waivers
 * ------------------------------------------------------------------ */

export interface SignWaiverInput {
  bookingId: ID;
  participantId: ID;
  templateId: ID;
  signerName: string;
  signerEmail?: string;
  guardianName?: string;
  signatureImageUrl: string;
  answers: Record<string, string | number | boolean>;
  channel: WaiverSignature['channel'];
  ipAddress?: string;
  userAgent?: string;
}

export function signWaiver(
  repo: Repository,
  input: SignWaiverInput,
  ctx: MutationContext,
): MutationResult<WaiverSignature> {
  const now = ctx.now ?? new Date().toISOString();
  const booking = repo.getBooking(input.bookingId);
  if (!booking) return fail('Booking not found.');

  const participant = booking.participants.find((p) => p.id === input.participantId);
  if (!participant) return fail('Participant not found on this booking.');
  if (participant.waiverSignatureId) return fail('This person has already signed.');

  const template = repo.data.waiverTemplates.find((t) => t.id === input.templateId);
  if (!template) return fail('Waiver template not found.');

  if (!input.signerName.trim()) {
    return fail('Enter the signer’s full name.', { signerName: 'required' });
  }
  if (!input.signatureImageUrl) {
    return fail('A signature is required.', { signature: 'required' });
  }

  const signature: WaiverSignature = {
    id: nextId('wsg'),
    orgId: repo.orgId,
    templateId: template.id,
    templateVersion: template.version,
    bookingId: booking.id,
    participantId: participant.id,
    customerId: booking.customerId,
    signerName: input.signerName.trim(),
    signerEmail: input.signerEmail,
    guardianName: input.guardianName,
    signatureImageUrl: input.signatureImageUrl,
    answers: input.answers,
    signedAt: now,
    ipAddress: input.ipAddress ?? '0.0.0.0',
    userAgent: input.userAgent ?? 'unknown',
    channel: input.channel,
    expiresAt: template.validityDays
      ? addMinutes(now, template.validityDays * 24 * 60)
      : undefined,
    createdAt: now,
    updatedAt: now,
  };

  repo.data.waiverSignatures.push(signature);
  participant.waiverSignatureId = signature.id;

  const signed = booking.participants.filter((p) => p.waiverSignatureId).length;
  booking.waiverStatus =
    signed === 0 ? 'pending' : signed >= booking.participants.length ? 'complete' : 'partial';
  booking.updatedAt = now;

  audit(repo, ctx, {
    action: 'waiver.signed',
    entityType: 'waiver_signature',
    entityId: signature.id,
    summary: `Waiver signed by ${signature.signerName} for ${booking.code}`,
    metadata: { channel: input.channel, templateVersion: template.version },
  });

  return ok(signature);
}

/* ------------------------------------------------------------------ *
 * Waitlist
 * ------------------------------------------------------------------ */

export function joinWaitlist(
  repo: Repository,
  input: {
    productId: ID;
    sessionId?: ID;
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    partySize: number;
    notifyBy?: ('email' | 'sms')[];
  },
  ctx: MutationContext,
): MutationResult<WaitlistEntry> {
  const now = ctx.now ?? new Date().toISOString();

  const config = repo.data.waitlistConfigs.find((c) => c.productId === input.productId);
  if (!config?.enabled) return fail('This product does not have a waitlist.');

  const existing = repo.data.waitlistEntries.filter(
    (entry) => entry.sessionId === input.sessionId && entry.status === 'waiting',
  );

  if (config.maxEntriesPerSession && existing.length >= config.maxEntriesPerSession) {
    return fail('The waitlist for this departure is full.');
  }

  const alreadyOn = existing.some(
    (entry) => entry.email.toLowerCase() === input.email.trim().toLowerCase(),
  );
  if (alreadyOn) return fail('You are already on this waitlist.', { email: 'already listed' });

  const entry: WaitlistEntry = {
    id: nextId('wle'),
    orgId: repo.orgId,
    productId: input.productId,
    sessionId: input.sessionId,
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone?.trim(),
    partySize: input.partySize,
    status: 'waiting',
    notifyBy: input.notifyBy ?? ['email'],
    position: existing.length + 1,
    createdAt: now,
    updatedAt: now,
  };

  repo.data.waitlistEntries.push(entry);

  audit(repo, ctx, {
    action: 'waitlist.joined',
    entityType: 'waitlist_entry',
    entityId: entry.id,
    summary: `${entry.firstName} ${entry.lastName} joined the waitlist at position ${entry.position}`,
  });

  return ok(entry);
}

/* ------------------------------------------------------------------ *
 * Operator actions on derived objects
 * ------------------------------------------------------------------ */

export function releaseDepositHold(
  repo: Repository,
  paymentId: ID,
  ctx: MutationContext,
): MutationResult<Payment> {
  const now = ctx.now ?? new Date().toISOString();
  const payment = repo.data.payments.find((p) => p.id === paymentId);
  if (!payment) return fail('Payment not found.');
  if (payment.intent !== 'deposit_hold') return fail('That payment is not a deposit hold.');
  if (payment.releasedAt) return fail('This hold has already been released.');

  payment.releasedAt = now;
  payment.state = 'voided';
  payment.updatedAt = now;

  audit(repo, ctx, {
    action: 'deposit.released',
    entityType: 'payment',
    entityId: paymentId,
    summary: `Released a ${(payment.amount / 100).toFixed(2)} security hold`,
  });

  return ok(payment);
}

export function applyPriceRecommendation(
  repo: Repository,
  recommendationId: ID,
  ctx: MutationContext,
): MutationResult<{ recommendationId: ID; appliedPrice: Cents }> {
  const now = ctx.now ?? new Date().toISOString();
  const recommendation = repo.data.priceRecommendations.find((r) => r.id === recommendationId);
  if (!recommendation) return fail('Recommendation not found.');
  if (recommendation.status !== 'pending') return fail('This recommendation is no longer pending.');

  const session = repo.data.sessions.find((s) => s.id === recommendation.sessionId);
  if (session) {
    session.priceOverrides = {
      ...session.priceOverrides,
      [recommendation.ratePlanId]: recommendation.recommendedPrice,
    };
    session.updatedAt = now;
  }

  recommendation.status = 'applied';
  recommendation.appliedAt = now;
  recommendation.appliedByUserId = ctx.actorId;

  audit(repo, ctx, {
    action: 'pricing.recommendation_applied',
    entityType: 'price_recommendation',
    entityId: recommendationId,
    summary: `Price moved from ${(recommendation.currentPrice / 100).toFixed(2)} to ${(recommendation.recommendedPrice / 100).toFixed(2)}`,
    metadata: { deltaBps: recommendation.deltaBps },
  });

  return ok({ recommendationId, appliedPrice: recommendation.recommendedPrice });
}

export function decideAgentTask(
  repo: Repository,
  taskId: ID,
  decision: 'approved' | 'rejected',
  ctx: MutationContext,
): MutationResult<{ taskId: ID; status: string }> {
  const now = ctx.now ?? new Date().toISOString();
  const task = repo.data.agentTasks.find((t) => t.id === taskId);
  if (!task) return fail('Task not found.');
  if (task.status !== 'proposed') return fail('This task has already been decided.');

  // Approval records the *decision*, not the outcome. Carrying the action out
  // is `executeApprovedTask` in the agent executor, which re-validates against
  // the world as it is now — the proposal may be hours old, and the shift it
  // wanted to fill may already be covered.
  task.status = decision === 'approved' ? 'approved' : 'rejected';
  task.decidedByUserId = ctx.actorId;
  task.decidedAt = now;

  const agent = repo.index.agentById.get(task.agentId);
  if (agent) {
    agent.stats.tasksAwaitingApproval = Math.max(0, agent.stats.tasksAwaitingApproval - 1);
  }

  audit(repo, ctx, {
    action: `agent.task_${decision}`,
    entityType: 'agent_task',
    entityId: taskId,
    summary: `${decision === 'approved' ? 'Approved' : 'Rejected'} "${task.title}" from ${agent?.name ?? 'an agent'}`,
  });

  return ok({ taskId, status: task.status });
}

/* ------------------------------------------------------------------ *
 * Carts
 * ------------------------------------------------------------------ */

/** Record an in-flight checkout so recovery has something to chase. */
export function upsertCart(
  repo: Repository,
  input: {
    cartId?: ID;
    productId: ID;
    startAt: ISODateTime;
    durationMinutes: number;
    lines: { ratePlanId: ID; quantity: number }[];
    estimatedTotal: Cents;
    email?: string;
    firstName?: string;
    attribution?: Cart['attribution'];
  },
  ctx: MutationContext,
): MutationResult<Cart> {
  const now = ctx.now ?? new Date().toISOString();
  const product = repo.index.productById.get(input.productId);
  if (!product) return fail('Product not found.');

  const existing = input.cartId ? repo.data.carts.find((c) => c.id === input.cartId) : undefined;

  const items: BookingItem[] = [
    {
      id: nextId('cit'),
      productId: product.id,
      productName: product.name,
      startAt: input.startAt,
      endAt: addMinutes(input.startAt, input.durationMinutes),
      durationMinutes: input.durationMinutes,
      lines: input.lines.map((line, index) => {
        const plan = repo.index.ratePlanById.get(line.ratePlanId);
        return {
          id: nextId(`cln${index}`),
          ratePlanId: line.ratePlanId,
          ratePlanName: plan?.name ?? line.ratePlanId,
          unitType: plan?.unitType ?? 'unit',
          quantity: line.quantity,
          listUnitPrice: plan?.basePrice ?? 0,
          unitPrice: plan?.basePrice ?? 0,
          priceAdjustments: [],
          total: (plan?.basePrice ?? 0) * line.quantity,
        };
      }),
      addOns: [],
      assignedResourceIds: [],
      assignedStaffIds: [],
      subtotal: input.estimatedTotal,
      status: 'active',
    },
  ];

  if (existing) {
    existing.items = items;
    existing.estimatedTotal = input.estimatedTotal;
    existing.email = input.email ?? existing.email;
    existing.firstName = input.firstName ?? existing.firstName;
    existing.lastActivityAt = now;
    existing.updatedAt = now;
    return ok(existing);
  }

  const cart: Cart = {
    id: nextId('crt'),
    orgId: repo.orgId,
    status: 'active',
    email: input.email,
    firstName: input.firstName,
    items,
    estimatedTotal: input.estimatedTotal,
    // Seats are held while the guest checks out, then released.
    holdExpiresAt: addMinutes(now, 15),
    lastActivityAt: now,
    recoveryTouches: [],
    attribution: input.attribution,
    createdAt: now,
    updatedAt: now,
  };

  repo.data.carts.push(cart);
  return ok(cart);
}

/* ------------------------------------------------------------------ *
 * Demo reset
 * ------------------------------------------------------------------ */

export function summarizeDataset(repo: Repository) {
  return {
    bookings: repo.data.bookings.length,
    customers: repo.data.customers.length,
    payments: repo.data.payments.length,
    sessions: repo.data.sessions.length,
    assignments: repo.data.resourceAssignments.length,
    waiverSignatures: repo.data.waiverSignatures.length,
    auditEvents: repo.data.auditEvents.length,
  };
}
