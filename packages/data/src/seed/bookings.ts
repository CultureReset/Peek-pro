import type {
  AddOn,
  Booking,
  BookingAddOn,
  BookingItem,
  BookingLine,
  BookingSource,
  BookingStatus,
  Cart,
  Customer,
  DamageReport,
  Fee,
  ID,
  ISODateTime,
  Participant,
  Payment,
  Policy,
  PricingSchedule,
  Product,
  RatePlan,
  Resource,
  ResourceAssignment,
  ResourceType,
  Review,
  Session,
  StaffMember,
  StoreCredit,
  TaxRate,
  Tip,
  WaiverSignature,
  WaiverTemplate,
} from '@peek/core';
import {
  addDays,
  addMinutes,
  combine,
  computeTotals,
  dateKey,
  daysBetween,
  derivePaymentStatus,
  eachDate,
  generateBookingCode,
  generatedSessionId,
  minutesBetween,
  resolvePrice,
} from '@peek/core';
import {
  avatarFor,
  emailFor,
  personName,
  phoneFor,
  seasonality,
  stamps,
  weekdayWeight,
  type SeedContext,
} from './context';

export interface BookingSeedInput {
  products: Product[];
  ratePlans: RatePlan[];
  addOns: AddOn[];
  fees: Fee[];
  taxRates: TaxRate[];
  policies: Policy[];
  pricingSchedules: PricingSchedule[];
  resourceTypes: ResourceType[];
  resources: Resource[];
  staff: StaffMember[];
  waiverTemplates: WaiverTemplate[];
}

/**
 * Stage 4 — transactional history.
 *
 * Bookings are generated day by day across a window that straddles today, with
 * volume shaped by seasonality and weekday. Prices come from the real pricing
 * engine and totals from the real totals engine, so every number in the
 * dashboard is internally consistent rather than sprinkled in.
 */
export function seedBookings(ctx: SeedContext, input: BookingSeedInput) {
  const { orgId, now, rng } = ctx;

  const sellable = input.products.filter((p) => p.status === 'active');
  const plansByProduct = new Map<ID, RatePlan[]>();
  for (const plan of input.ratePlans) {
    if (!plan.active) continue;
    const list = plansByProduct.get(plan.productId) ?? [];
    list.push(plan);
    plansByProduct.set(plan.productId, list);
  }
  const productById = new Map(sellable.map((p) => [p.id, p]));
  const addOnById = new Map(input.addOns.map((a) => [a.id, a]));
  const policyById = new Map(input.policies.map((p) => [p.id, p]));

  /* -------------------------- customers ------------------------ */

  const customers: Customer[] = [];
  for (let i = 1; i <= 220; i += 1) {
    const { firstName, lastName } = personName(rng);
    const createdAt = addDays(now, -rng.int(1, 900));
    customers.push({
      id: `cus_${String(i).padStart(4, '0')}`,
      orgId,
      firstName,
      lastName,
      email: emailFor(firstName, lastName, rng, i),
      phone: rng.bool(0.82) ? phoneFor(rng) : undefined,
      avatarUrl: avatarFor(firstName, lastName),
      locale: 'en-US',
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
      tags: rng.bool(0.18) ? [rng.pick(['vip', 'local', 'repeat', 'corporate', 'hotel_guest'])] : [],
      marketingOptIn: {
        email: rng.bool(0.72),
        sms: rng.bool(0.41),
        whatsapp: rng.bool(0.12),
      },
      storeCreditBalance: 0,
      blocked: rng.bool(0.01),
      blockedReason: undefined,
      source: rng.weighted<Customer['source']>([
        ['online', 62], ['pos', 18], ['ota', 12], ['manual', 5], ['import', 3],
      ]),
      ...stamps(createdAt),
    });
  }

  /* --------------------------- bookings ------------------------ */

  const bookings: Booking[] = [];
  const payments: Payment[] = [];
  const sessionMap = new Map<ID, Session>();
  const assignments: ResourceAssignment[] = [];
  const waiverSignatures: WaiverSignature[] = [];
  const tips: Tip[] = [];
  const reviews: Review[] = [];
  const damageReports: DamageReport[] = [];
  const storeCredits: StoreCredit[] = [];

  let bookingIndex = 0;
  let paymentIndex = 0;
  let assignmentIndex = 0;
  let signatureIndex = 0;
  let tipIndex = 0;
  let reviewIndex = 0;
  let damageIndex = 0;
  let creditIndex = 0;

  // Track which units are already committed so assignments never overlap.
  const busyUntil = new Map<ID, number>();

  const from = dateKey(addDays(now, -150));
  const to = dateKey(addDays(now, 75));

  for (const travelDate of eachDate(from, to)) {
    const isFuture = travelDate > ctx.today;
    const daysAhead = daysBetween(now, `${travelDate}T12:00:00.000Z`);

    // Future days only hold the bookings made so far, so volume tapers with
    // how far out we look — this is what makes the pacing report meaningful.
    const futureFill = isFuture ? Math.max(0.12, 1 - daysAhead / 90) : 1;
    const expected = 7 * seasonality(travelDate) * weekdayWeight(travelDate) * futureFill;
    const count = Math.max(0, Math.round(rng.normal(expected, expected * 0.35)));

    for (let n = 0; n < count; n += 1) {
      const product = rng.weighted<Product>(
        sellable.map((p) => [p, popularityWeight(p.id)] as const),
      );
      const plans = plansByProduct.get(product.id) ?? [];
      if (plans.length === 0) continue;

      const startAt = pickStart(ctx, product, travelDate);
      const durationMinutes = pickDuration(ctx, product);
      const endAt = addMinutes(startAt, durationMinutes);

      // Bookings are made some time before travel; lead time varies by channel.
      const source = rng.weighted<BookingSource>([
        ['online', 48], ['pos', 20], ['ota', 14], ['phone', 7],
        ['back_office', 5], ['affiliate', 4], ['kiosk', 2],
      ]);
      const leadDays = source === 'pos' || source === 'kiosk' ? 0 : rng.int(0, Math.min(60, 45));
      const createdAt = clampCreatedAt(addDays(startAt, -leadDays), now, startAt);

      const customer = rng.pick(customers);
      const locationId = product.locationIds[0] ?? 'loc_0001';

      /* ----------------------- lines ------------------------- */

      const partySize = pickPartySize(ctx, product);
      const lines: BookingLine[] = [];

      if (product.capacityModel === 'per_unit') {
        const plan = plans[0];
        const resolved = resolvePrice(plan, product, input.pricingSchedules, {
          now: createdAt,
          startAt,
          endAt,
          partySize,
        });
        lines.push({
          id: `bl_${bookingIndex}_0`,
          ratePlanId: plan.id,
          ratePlanName: plan.name,
          unitType: plan.unitType,
          quantity: partySize,
          listUnitPrice: resolved.listUnitPrice,
          unitPrice: resolved.unitPrice,
          priceAdjustments: resolved.adjustments,
          total: resolved.unitPrice * partySize,
        });
      } else {
        // Split the party across the per-person rate plans (adults + children).
        let remaining = partySize;
        plans.forEach((plan, index) => {
          if (remaining <= 0) return;
          const isLast = index === plans.length - 1;
          const qty = isLast
            ? remaining
            : plan.participantType === 'adult'
              ? Math.max(1, Math.ceil(remaining * rng.float(0.55, 1)))
              : rng.int(0, Math.max(0, remaining - 1));
          if (qty <= 0) return;
          remaining -= qty;

          const resolved = resolvePrice(plan, product, input.pricingSchedules, {
            now: createdAt,
            startAt,
            endAt,
            partySize,
          });
          lines.push({
            id: `bl_${bookingIndex}_${index}`,
            ratePlanId: plan.id,
            ratePlanName: plan.name,
            unitType: plan.unitType,
            participantType: plan.participantType,
            quantity: qty,
            listUnitPrice: resolved.listUnitPrice,
            unitPrice: resolved.unitPrice,
            priceAdjustments: resolved.adjustments,
            total: resolved.unitPrice * qty,
          });
        });
      }

      if (lines.length === 0) continue;

      /* ---------------------- add-ons ------------------------ */

      const bookingAddOns: BookingAddOn[] = [];
      for (const addOnId of product.addOnIds) {
        const addOn = addOnById.get(addOnId);
        if (!addOn || !rng.bool(0.22)) continue;
        const qty =
          addOn.pricingBasis === 'per_participant'
            ? partySize
            : addOn.pricingBasis === 'per_unit'
              ? partySize
              : 1;
        bookingAddOns.push({
          id: `bao_${bookingIndex}_${addOnId}`,
          addOnId,
          name: addOn.name,
          quantity: qty,
          unitPrice: addOn.price,
          total: addOn.price * qty,
          addedAfterBooking: rng.bool(0.18),
        });
      }

      const itemSubtotal = lines.reduce((sum, l) => sum + l.total, 0);
      const bookingId = `bkg_${String(++bookingIndex).padStart(5, '0')}`;
      const itemId = `bit_${String(bookingIndex).padStart(5, '0')}`;

      /* ---------------------- session ------------------------ */

      let sessionId: ID | undefined;
      if (product.bookingModel === 'timeslot') {
        sessionId = generatedSessionId(product.id, startAt);
        const seatsUsed = lines
          .filter((l) => l.unitType === 'person' || l.unitType === 'group')
          .reduce((sum, l) => sum + l.quantity, 0);

        const existing = sessionMap.get(sessionId);
        if (existing) {
          if (existing.booked + seatsUsed > existing.capacity) continue;
          existing.booked += seatsUsed;
          if (existing.booked >= existing.capacity) existing.status = 'sold_out';
        } else {
          sessionMap.set(sessionId, {
            id: sessionId,
            orgId,
            productId: product.id,
            locationId,
            startAt,
            endAt,
            capacity: product.defaultCapacity,
            booked: seatsUsed,
            held: 0,
            status: seatsUsed >= product.defaultCapacity ? 'sold_out' : 'scheduled',
            assignedStaffIds: [],
            assignedResourceIds: [],
            ...stamps(createdAt),
          });
        }
      }

      /* ----------------------- status ------------------------ */

      const status = pickStatus(ctx, startAt, endAt, now);

      const item: BookingItem = {
        id: itemId,
        productId: product.id,
        productName: product.name,
        sessionId,
        startAt,
        endAt,
        durationMinutes,
        lines,
        addOns: bookingAddOns,
        assignedResourceIds: [],
        assignedStaffIds: [],
        subtotal: itemSubtotal,
        status: status === 'cancelled' ? 'cancelled' : 'active',
      };

      /* -------------------- assignments ---------------------- */

      if (status !== 'cancelled') {
        const requirement = product.resourceRequirements.find((r) => r.required);
        if (requirement) {
          const type = input.resourceTypes.find((t) => t.id === requirement.resourceTypeId);
          const pool = input.resources.filter(
            (r) => r.resourceTypeId === requirement.resourceTypeId && r.status === 'available',
          );
          const needed = Math.min(
            partySize,
            product.capacityModel === 'per_unit' ? partySize : partySize,
          );
          const startMs = new Date(startAt).getTime();
          const endMs = new Date(endAt).getTime() + (type?.turnaroundMinutes ?? 0) * 60_000;

          const free = pool.filter((r) => (busyUntil.get(r.id) ?? 0) <= startMs);
          for (const resource of free.slice(0, needed)) {
            busyUntil.set(resource.id, endMs);
            item.assignedResourceIds.push(resource.id);
            assignments.push({
              id: `asg_${String(++assignmentIndex).padStart(5, '0')}`,
              orgId,
              resourceId: resource.id,
              resourceTypeId: resource.resourceTypeId,
              bookingId,
              bookingItemId: itemId,
              sessionId,
              startAt,
              endAt: addMinutes(endAt, type?.turnaroundMinutes ?? 0),
              source: rng.bool(0.88) ? 'auto' : 'manual',
              status:
                status === 'completed' ? 'returned' : status === 'in_progress' || status === 'checked_in' ? 'checked_out' : 'reserved',
              checkedOutAt: ['checked_in', 'in_progress', 'completed'].includes(status) ? startAt : undefined,
              returnedAt: status === 'completed' ? endAt : undefined,
              returnCondition: status === 'completed' ? rng.weighted<Resource['condition']>([['good', 70], ['excellent', 20], ['fair', 8], ['needs_repair', 2]]) : undefined,
              assignedByUserId: rng.bool(0.2) ? 'user_0004' : undefined,
              ...stamps(createdAt),
            });
          }
        }

        // Guided departures also get a rostered guide.
        if (product.bookingModel === 'timeslot') {
          const qualified = input.staff.filter(
            (s) => s.status === 'active' && s.qualifiedProductIds.includes(product.id),
          );
          if (qualified.length > 0) {
            const guide = rng.pick(qualified);
            item.assignedStaffIds.push(guide.id);
            const session = sessionId ? sessionMap.get(sessionId) : undefined;
            if (session && !session.assignedStaffIds.includes(guide.id)) {
              session.assignedStaffIds.push(guide.id);
            }
          }
        }
      }

      /* ------------------- participants ---------------------- */

      const participants: Participant[] = [];
      const headcount = lines
        .filter((l) => l.unitType === 'person')
        .reduce((sum, l) => sum + l.quantity, 0) || Math.min(partySize, 4);

      for (let p = 0; p < headcount; p += 1) {
        const isLead = p === 0;
        const person = isLead
          ? { firstName: customer.firstName, lastName: customer.lastName }
          : personName(rng);
        participants.push({
          id: `par_${bookingIndex}_${p}`,
          bookingItemId: itemId,
          firstName: person.firstName,
          lastName: isLead ? customer.lastName : person.lastName,
          type: p === 0 ? 'adult' : rng.weighted([['adult', 6], ['child', 3], ['senior', 1]] as const),
          email: isLead ? customer.email : undefined,
          phone: isLead ? customer.phone : undefined,
          customFields: {},
          checkedIn: ['checked_in', 'in_progress', 'completed'].includes(status) && rng.bool(0.94),
          checkedInAt: ['checked_in', 'in_progress', 'completed'].includes(status) ? startAt : undefined,
        });
      }

      /* ---------------------- waivers ------------------------ */

      const templateId = product.waiverTemplateId;
      let waiverStatus: Booking['waiverStatus'] = templateId ? 'pending' : 'not_required';

      if (templateId && status !== 'cancelled') {
        const template = input.waiverTemplates.find((t) => t.id === templateId);
        const signedCount = rng.bool(0.72)
          ? participants.length
          : rng.bool(0.5)
            ? Math.max(0, participants.length - 1)
            : 0;

        for (let s = 0; s < signedCount; s += 1) {
          const participant = participants[s];
          const signatureId = `wsg_${String(++signatureIndex).padStart(5, '0')}`;
          participant.waiverSignatureId = signatureId;
          waiverSignatures.push({
            id: signatureId,
            orgId,
            templateId,
            templateVersion: template?.version ?? 1,
            bookingId,
            participantId: participant.id,
            customerId: customer.id,
            signerName: `${participant.firstName} ${participant.lastName}`,
            signerEmail: participant.email,
            signatureImageUrl: signatureSvg(`${participant.firstName} ${participant.lastName}`),
            answers: {
              'Emergency contact name': `${personName(rng).firstName} ${personName(rng).lastName}`,
              'Emergency contact phone': phoneFor(rng),
            },
            signedAt: addMinutes(createdAt, rng.int(5, 2880)),
            ipAddress: `${rng.int(24, 209)}.${rng.int(0, 255)}.${rng.int(0, 255)}.${rng.int(1, 254)}`,
            userAgent: rng.pick([
              'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15',
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
              'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36',
            ]),
            channel: rng.weighted([
              ['pre_arrival_email', 5], ['portal', 3], ['kiosk', 2], ['staff_device', 2], ['qr', 1],
            ] as const),
            ...stamps(createdAt),
          });
        }

        waiverStatus =
          signedCount === 0
            ? 'pending'
            : signedCount >= participants.length
              ? 'complete'
              : 'partial';
      }

      /* ----------------------- totals ------------------------ */

      // Protection is bought at checkout, so it exists on cancelled bookings
      // too — that is precisely when the guest makes a claim on it.
      const protectionPurchased = rng.bool(0.24);
      const tipAmount =
        product.tippingEnabled && status === 'completed' && rng.bool(0.46)
          ? Math.round((itemSubtotal * rng.pick([15, 18, 20, 25])) / 100 / 100) * 100
          : 0;

      const totals = computeTotals({
        items: [item],
        products: productById,
        fees: input.fees,
        taxRates: input.taxRates,
        tipAmount,
        protectionPurchased,
        protectionRateBps: 800,
      });

      /* ---------------------- payments ----------------------- */

      const paidInFull = status !== 'cancelled' ? rng.bool(0.9) : rng.bool(0.95);
      const paidTotal = paidInFull ? totals.grandTotal : Math.round(totals.grandTotal * 0.3);

      const method = source === 'pos' || source === 'kiosk'
        ? rng.weighted<Payment['method']>([['tap_to_pay', 4], ['terminal', 3], ['cash', 2], ['card', 3]])
        : source === 'ota'
          ? 'ota_prepaid'
          : rng.weighted<Payment['method']>([['card', 7], ['apple_pay', 3], ['google_pay', 1]]);

      if (paidTotal > 0) {
        const processorFee = method === 'cash' ? 0 : Math.round(paidTotal * 0.029) + 30;
        const paymentId = `pay_${String(++paymentIndex).padStart(5, '0')}`;
        payments.push({
          id: paymentId,
          orgId,
          bookingId,
          customerId: customer.id,
          locationId,
          amount: paidTotal,
          currency: 'USD',
          method,
          state: status === 'cancelled' && rng.bool(0.7) ? 'refunded' : 'succeeded',
          intent: 'sale',
          processorRef: `pi_${rng.int(100000, 999999)}${rng.int(1000, 9999)}`,
          processorFee,
          netAmount: paidTotal - processorFee,
          card: method === 'cash' ? undefined : {
            brand: rng.pick(['visa', 'mastercard', 'amex', 'discover']),
            last4: String(rng.int(1000, 9999)),
            expMonth: rng.int(1, 12),
            expYear: 2027 + rng.int(0, 3),
            wallet: method === 'apple_pay' ? 'apple_pay' : method === 'google_pay' ? 'google_pay' : 'none',
          },
          takenByUserId: ['pos', 'kiosk', 'back_office', 'phone'].includes(source) ? rng.pick(['user_0004', 'user_0005']) : undefined,
          refunds: [],
          tipAmount,
          ...stamps(createdAt),
        });

        if (tipAmount > 0) {
          tips.push({
            id: `tip_${String(++tipIndex).padStart(5, '0')}`,
            orgId,
            bookingId,
            paymentId,
            amount: tipAmount,
            context: rng.weighted([['post_activity', 5], ['portal', 3], ['pos', 2], ['checkout', 2], ['qr', 1]] as const),
            presetPercent: rng.pick([15, 18, 20, 25]),
            staffIds: item.assignedStaffIds,
            distributed: rng.bool(0.7),
            distributedAt: rng.bool(0.7) ? addDays(endAt, 7) : undefined,
            ...stamps(endAt),
          });
        }

        // Rentals authorize a refundable hold on top of the charge.
        if (product.securityDeposit && status !== 'cancelled') {
          const released = status === 'completed' && rng.bool(0.86);
          payments.push({
            id: `pay_${String(++paymentIndex).padStart(5, '0')}`,
            orgId,
            bookingId,
            customerId: customer.id,
            locationId,
            amount: product.securityDeposit.amount,
            currency: 'USD',
            method: 'card',
            state: released ? 'voided' : 'authorized',
            intent: 'deposit_hold',
            releasesAt: addMinutes(endAt, product.securityDeposit.autoReleaseHours * 60),
            releasedAt: released ? addMinutes(endAt, rng.int(30, 2880)) : undefined,
            processorRef: `pi_hold_${rng.int(100000, 999999)}`,
            processorFee: 0,
            netAmount: 0,
            refunds: [],
            tipAmount: 0,
            ...stamps(startAt),
          });
        }
      }

      /* -------------------- cancellation --------------------- */

      let cancellation: Booking['cancellation'];
      let refundedTotal = 0;

      if (status === 'cancelled') {
        const policy = policyById.get(product.policyId);
        const byGuest = rng.bool(0.72);
        const reason = byGuest
          ? rng.weighted([['guest_request', 6], ['duplicate', 1], ['other', 1]] as const)
          : rng.weighted([['weather', 5], ['operator_cancelled', 2], ['insufficient_participants', 2], ['equipment_issue', 1]] as const);

        const operatorFault = !byGuest;
        const refundPercent = operatorFault ? 100 : rng.pick([100, 100, 50, 0]);
        refundedTotal = Math.round((paidTotal * refundPercent) / 100);
        const asCredit = policy?.preferStoreCredit && rng.bool(0.55);

        cancellation = {
          at: addMinutes(createdAt, rng.int(60, 20000)),
          byGuest,
          byUserId: byGuest ? undefined : rng.pick(['user_0002', 'user_0003', 'user_0004']),
          reason,
          policyWindowLabel: policy?.cancellationWindows[0]?.label,
          refundAmount: asCredit ? 0 : refundedTotal,
          storeCreditAmount: asCredit ? refundedTotal : 0,
          feeRetained: paidTotal - refundedTotal,
          coveredByProtection: protectionPurchased,
        };

        if (asCredit && refundedTotal > 0) {
          storeCredits.push({
            id: `stc_${String(++creditIndex).padStart(4, '0')}`,
            orgId,
            customerId: customer.id,
            originalAmount: refundedTotal,
            remainingAmount: rng.bool(0.4) ? 0 : refundedTotal,
            issuedFromBookingId: bookingId,
            reason: 'Cancellation converted to store credit',
            expiresAt: addDays(now, policy?.storeCreditExpiryDays ?? 365),
            status: rng.bool(0.4) ? 'fully_redeemed' : 'active',
            redemptions: [],
            ...stamps(cancellation.at),
          });
        }

        const payment = payments.find((p) => p.bookingId === bookingId && p.intent === 'sale');
        if (payment && refundedTotal > 0 && !asCredit) {
          payment.refunds.push({
            id: `ref_${bookingId}`,
            amount: refundedTotal,
            reason: reason.replace(/_/g, ' '),
            at: cancellation.at,
            byUserId: cancellation.byUserId,
            state: 'succeeded',
            asStoreCredit: false,
          });
          payment.state = refundedTotal >= paidTotal ? 'refunded' : 'partially_refunded';
        }
      }

      totals.paidTotal = paidTotal;
      totals.refundedTotal = refundedTotal;
      totals.balanceDue = Math.max(0, totals.grandTotal - paidTotal);

      /* ---------------------- booking ------------------------ */

      const booking: Booking = {
        id: bookingId,
        orgId,
        code: generateBookingCode(bookingIndex * 7919),
        customerId: customer.id,
        locationId,
        status,
        paymentStatus: derivePaymentStatus(totals.grandTotal, paidTotal, refundedTotal),
        source,
        channelId: source === 'ota' ? rng.pick(['chn_0001', 'chn_0002', 'chn_0003']) : undefined,
        affiliateId: source === 'affiliate' ? rng.pick(['aff_0001', 'aff_0002', 'aff_0003', 'aff_0004']) : undefined,
        externalRef: source === 'ota' ? `OTA-${rng.int(100000, 999999)}` : undefined,
        items: [item],
        participants,
        totals,
        startAt,
        endAt,
        currency: 'USD',
        giftCardIds: [],
        storeCreditApplied: 0,
        protection: protectionPurchased
          ? { purchased: true, premium: totals.protectionTotal, rateBps: 800, claimStatus: status === 'cancelled' ? 'approved' : 'none' }
          : undefined,
        notes: rng.bool(0.16)
          ? [
              {
                id: `bnt_${bookingIndex}`,
                at: addMinutes(createdAt, rng.int(10, 500)),
                authorId: 'user_0004',
                authorName: 'Jonah Byrne',
                body: rng.pick([
                  'Guest called ahead — running about 15 minutes late, hold the gear.',
                  'Requested the step-through frame, noted on the assignment.',
                  'Celebrating an anniversary — worth a small upgrade if we have one spare.',
                  'Card on file declined once, retried successfully on the second attempt.',
                  'Repeat guest from last season, knows the harbor route well.',
                ]),
                visibility: 'internal',
                pinned: rng.bool(0.2),
              },
            ]
          : [],
        customFields: {},
        waiverStatus,
        checkInAt: ['checked_in', 'in_progress', 'completed'].includes(status) ? startAt : undefined,
        checkedInByUserId: ['checked_in', 'in_progress', 'completed'].includes(status) ? rng.pick(['user_0004', 'user_0005']) : undefined,
        completedAt: status === 'completed' ? endAt : undefined,
        cancellation,
        rescheduleHistory: rng.bool(0.07)
          ? [
              {
                at: addMinutes(createdAt, rng.int(120, 5000)),
                byGuest: rng.bool(0.7),
                fromStartAt: addDays(startAt, -1),
                toStartAt: startAt,
                feeCharged: rng.bool(0.4) ? 1000 : 0,
                reason: 'Guest requested a different day',
              },
            ]
          : [],
        createdByUserId: ['pos', 'back_office', 'phone'].includes(source) ? rng.pick(['user_0004', 'user_0005']) : undefined,
        attribution:
          source === 'online'
            ? {
                source: rng.pick(['google', 'instagram', 'direct', 'tripadvisor', 'newsletter']),
                medium: rng.pick(['cpc', 'organic', 'social', 'email', 'referral']),
                campaign: rng.bool(0.4) ? rng.pick(['summer-2026', 'brand-always-on', 'retarget-cart']) : undefined,
                deviceType: rng.weighted([['mobile', 6], ['desktop', 3], ['tablet', 1]] as const),
                landingPage: '/book',
              }
            : undefined,
        ...stamps(createdAt),
      };

      bookings.push(booking);

      /* ---------------- reviews and damage ------------------- */

      if (status === 'completed' && rng.bool(0.34)) {
        const rating = rng.weighted([[5, 62], [4, 24], [3, 8], [2, 4], [1, 2]] as const);
        reviews.push({
          id: `rvw_${String(++reviewIndex).padStart(4, '0')}`,
          orgId,
          bookingId,
          customerId: customer.id,
          productId: product.id,
          rating,
          title: rating >= 4 ? rng.pick(['Perfect afternoon', 'Better than expected', 'Do this first', 'Highlight of the trip']) : rng.pick(['Mixed experience', 'Fine, but crowded', 'Gear was tired']),
          body:
            rating >= 4
              ? rng.pick([
                  'Gear was in great shape and the handover took two minutes. Straight out on the water.',
                  'Our guide knew every cove and made sure the slower paddlers were never left behind.',
                  'Booked on my phone that morning and the QR check-in just worked. Would do again.',
                  'Great value for the day rate — we had the boards out for six hours.',
                ])
              : rng.pick([
                  'Kit worked but one of the boards had a soft patch on the rail.',
                  'Long queue at pickup on a Saturday. The staff were doing their best.',
                  'Fine overall, but the wetsuit sizing ran small and there were no spares.',
                ]),
          destination: rng.weighted([['internal', 5], ['google', 3], ['tripadvisor', 2]] as const),
          published: rating >= 4 || rng.bool(0.4),
          respondedAt: rating <= 3 ? addDays(endAt, 1) : undefined,
          response: rating <= 3 ? 'Thanks for the honest feedback — we have pulled that board for repair and added spare sizes to the Saturday prep list.' : undefined,
          staffMentioned: item.assignedStaffIds,
          ...stamps(addDays(endAt, rng.int(1, 6))),
        });
        customer.stats.reviewsLeft += 1;
        customer.stats.averageRating = rating;
      }

      if (status === 'completed' && item.assignedResourceIds.length > 0 && rng.bool(0.035)) {
        const severity = rng.weighted([['minor', 6], ['moderate', 3], ['severe', 1]] as const);
        const estimated = severity === 'minor' ? rng.int(1500, 6000) : severity === 'moderate' ? rng.int(6000, 25000) : rng.int(25000, 90000);
        const charged = rng.bool(0.55) ? Math.min(estimated, product.securityDeposit?.amount ?? estimated) : 0;
        damageReports.push({
          id: `dmg_${String(++damageIndex).padStart(4, '0')}`,
          orgId,
          resourceId: item.assignedResourceIds[0],
          bookingId,
          reportedByUserId: rng.pick(['user_0004', 'user_0005', 'user_0002']),
          description: rng.pick([
            'Deep gouge along the rail, foam exposed.',
            'Bent derailleur hanger, shifts poorly under load.',
            'Cracked seat mount — unsafe to reissue.',
            'Torn wetsuit seam at the shoulder.',
            'Missing paddle leash and one fin.',
          ]),
          severity,
          estimatedCost: estimated,
          chargedAmount: charged,
          chargedToDeposit: charged > 0,
          photos: [],
          status: charged > 0 ? 'charged' : rng.bool(0.5) ? 'waived' : 'open',
          ...stamps(addMinutes(endAt, rng.int(10, 240))),
        });
      }

      /* ----------------- customer roll-up -------------------- */

      customer.stats.bookingCount += 1;
      if (status === 'completed') customer.stats.completedCount += 1;
      if (status === 'cancelled') customer.stats.cancelledCount += 1;
      if (status === 'no_show') customer.stats.noShowCount += 1;
      customer.stats.lifetimeValue += Math.max(0, paidTotal - refundedTotal);
      customer.stats.totalTips += tipAmount;
      if (!customer.firstBookedAt || createdAt < customer.firstBookedAt) customer.firstBookedAt = createdAt;
      if (!customer.lastBookedAt || createdAt > customer.lastBookedAt) customer.lastBookedAt = createdAt;
    }
  }

  for (const customer of customers) {
    customer.stats.averageOrderValue =
      customer.stats.bookingCount > 0
        ? Math.round(customer.stats.lifetimeValue / customer.stats.bookingCount)
        : 0;
    customer.storeCreditBalance = storeCredits
      .filter((c) => c.customerId === customer.id && c.status === 'active')
      .reduce((sum, c) => sum + c.remainingAmount, 0);
  }

  /* ---------------------- abandoned carts ---------------------- */

  const carts: Cart[] = [];
  for (let i = 1; i <= 46; i += 1) {
    const product = rng.pick(sellable);
    const plans = plansByProduct.get(product.id) ?? [];
    if (plans.length === 0) continue;
    const plan = plans[0];
    const startAt = pickStart(ctx, product, dateKey(addDays(now, rng.int(1, 40))));
    const durationMinutes = pickDuration(ctx, product);
    const qty = rng.int(1, 4);
    const lastActivityAt = addDays(now, -rng.float(0.02, 21));
    const converted = rng.bool(0.19);
    const { firstName, lastName } = personName(rng);

    const touchCount = rng.int(0, 3);
    carts.push({
      id: `crt_${String(i).padStart(4, '0')}`,
      orgId,
      status: converted ? 'converted' : rng.bool(0.86) ? 'abandoned' : 'active',
      email: rng.bool(0.8) ? emailFor(firstName, lastName, rng, i) : undefined,
      phone: rng.bool(0.45) ? phoneFor(rng) : undefined,
      firstName,
      items: [
        {
          id: `cit_${i}`,
          productId: product.id,
          productName: product.name,
          startAt,
          endAt: addMinutes(startAt, durationMinutes),
          durationMinutes,
          lines: [
            {
              id: `cln_${i}`,
              ratePlanId: plan.id,
              ratePlanName: plan.name,
              unitType: plan.unitType,
              quantity: qty,
              listUnitPrice: plan.basePrice,
              unitPrice: plan.basePrice,
              priceAdjustments: [],
              total: plan.basePrice * qty,
            },
          ],
          addOns: [],
          assignedResourceIds: [],
          assignedStaffIds: [],
          subtotal: plan.basePrice * qty,
          status: 'active',
        },
      ],
      estimatedTotal: Math.round(plan.basePrice * qty * 1.14),
      lastActivityAt,
      abandonedAt: converted ? undefined : addMinutes(lastActivityAt, 30),
      convertedBookingId: converted ? rng.pick(bookings).id : undefined,
      recoveryTouches: Array.from({ length: touchCount }, (_, step) => ({
        step: step + 1,
        channel: step === 0 ? ('email' as const) : rng.bool(0.5) ? ('sms' as const) : ('email' as const),
        sentAt: addMinutes(lastActivityAt, 60 * (step + 1) * 4),
        openedAt: rng.bool(0.55) ? addMinutes(lastActivityAt, 60 * (step + 1) * 4 + 40) : undefined,
        clickedAt: rng.bool(0.22) ? addMinutes(lastActivityAt, 60 * (step + 1) * 4 + 90) : undefined,
      })),
      attribution: {
        source: rng.pick(['google', 'instagram', 'direct']),
        medium: rng.pick(['cpc', 'organic', 'social']),
        deviceType: rng.weighted([['mobile', 7], ['desktop', 2], ['tablet', 1]] as const),
      },
      ...stamps(lastActivityAt),
    });
  }

  return {
    customers,
    bookings,
    payments,
    sessions: [...sessionMap.values()],
    resourceAssignments: assignments,
    waiverSignatures,
    tips,
    reviews,
    damageReports,
    storeCredits,
    carts,
  };
}

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */

/** Bikes and boards move far more volume than a niche multi-day hire. */
function popularityWeight(productId: ID): number {
  const weights: Record<string, number> = {
    prd_0001: 18, prd_0002: 14, prd_0003: 13, prd_0004: 11,
    prd_0005: 9, prd_0006: 6, prd_0007: 10, prd_0008: 8,
    prd_0009: 7, prd_0010: 3, prd_0011: 5,
  };
  return weights[productId] ?? 4;
}

function pickStart(ctx: SeedContext, product: Product, travelDate: string): ISODateTime {
  const { rng } = ctx;
  if (product.bookingModel === 'timeslot') {
    const times: Record<string, string[]> = {
      prd_0007: ['17:30'],
      prd_0008: ['09:30', '13:30'],
      prd_0009: ['08:00', '11:00', '14:00'],
    };
    return combine(travelDate, rng.pick(times[product.id] ?? ['10:00']));
  }
  if (product.bookingModel === 'open_checkin') return combine(travelDate, '08:00');
  // Duration and multi-day products cluster around late morning.
  const slot = rng.weighted([
    ['09:00', 3], ['09:30', 3], ['10:00', 5], ['10:30', 5], ['11:00', 6],
    ['11:30', 5], ['12:00', 4], ['13:00', 4], ['14:00', 3], ['15:00', 2],
  ] as const);
  return combine(travelDate, slot);
}

function pickDuration(ctx: SeedContext, product: Product): number {
  const { rng } = ctx;
  if (product.bookingModel === 'timeslot' || product.bookingModel === 'open_checkin') {
    return product.durationMinutes;
  }
  if (product.bookingModel === 'multi_day') return rng.pick([3, 4, 5, 7]) * 1440;
  return rng.weighted([[60, 4], [120, 6], [180, 3], [240, 4], [480, 2]] as const);
}

function pickPartySize(ctx: SeedContext, product: Product): number {
  const { rng } = ctx;
  const size = rng.weighted([[1, 3], [2, 8], [3, 4], [4, 5], [5, 2], [6, 2], [8, 1]] as const);
  return Math.min(size, product.maxUnits, product.maxParticipants);
}

/** Status is a function of where the booking sits relative to now. */
function pickStatus(
  ctx: SeedContext,
  startAt: ISODateTime,
  endAt: ISODateTime,
  now: ISODateTime,
): BookingStatus {
  const { rng } = ctx;
  const nowMs = new Date(now).getTime();
  const startMs = new Date(startAt).getTime();
  const endMs = new Date(endAt).getTime();

  if (endMs < nowMs) {
    return rng.weighted<BookingStatus>([
      ['completed', 84], ['cancelled', 11], ['no_show', 5],
    ]);
  }
  if (startMs <= nowMs && endMs >= nowMs) {
    return rng.weighted<BookingStatus>([['in_progress', 7], ['checked_in', 2], ['confirmed', 1]]);
  }
  // Same-day upcoming bookings are often already checked in at the counter.
  if (startMs - nowMs < 4 * 3_600_000) {
    return rng.weighted<BookingStatus>([['confirmed', 8], ['checked_in', 2], ['cancelled', 1]]);
  }
  return rng.weighted<BookingStatus>([['confirmed', 92], ['cancelled', 6], ['hold', 2]]);
}

function clampCreatedAt(candidate: ISODateTime, now: ISODateTime, startAt: ISODateTime): ISODateTime {
  const ms = Math.min(
    new Date(candidate).getTime(),
    new Date(now).getTime(),
    new Date(startAt).getTime(),
  );
  return new Date(ms).toISOString();
}

/** Inline SVG "signature" so the waiver record renders with no asset hosting. */
function signatureSvg(name: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="70" viewBox="0 0 260 70">` +
    `<text x="12" y="46" font-family="Segoe Script, Brush Script MT, cursive" font-size="30" ` +
    `fill="#1f2937">${escapeXml(name)}</text>` +
    `<path d="M10 56 C 70 62, 150 48, 250 58" stroke="#1f2937" stroke-width="1.4" fill="none" opacity="0.55"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (c) =>
    ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);
}

export { minutesBetween };
