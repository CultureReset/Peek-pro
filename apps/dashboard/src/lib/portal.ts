import type { Booking } from '@peek/core';
import { addDays, dateKey, quoteCancellation, quoteReschedule } from '@peek/core';
import type { Repository } from '@peek/data';
import type { PortalBooking } from '@/components/guest/portal-manager';

/**
 * Projects a booking into the shape the customer portal renders.
 *
 * Shared by the portal page (server render) and the portal API (used after
 * every guest action to refresh), so the two can never present different
 * refund quotes for the same booking.
 *
 * Anything the guest should not see — operator cost, margin, internal notes,
 * which physical unit they were assigned — is deliberately absent.
 */
export function buildPortalBooking(repo: Repository, booking: Booking): PortalBooking {
  const now = new Date().toISOString();
  const item = booking.items[0];
  const product = repo.index.productById.get(item?.productId ?? '');
  const policy = product ? repo.index.policyById.get(product.policyId) : undefined;
  const customer = repo.index.customerById.get(booking.customerId);

  const cancellation = policy ? quoteCancellation(booking, policy, now) : null;
  const reschedule = policy ? quoteReschedule(booking, policy, now) : null;

  const alternatives =
    product && booking.status !== 'cancelled' && booking.status !== 'completed'
      ? repo
          .listAvailability({
            from: dateKey(now),
            to: dateKey(addDays(now, 14)),
            productIds: [product.id],
            now,
            includeSoldOut: false,
          })
          .filter((slot) => slot.startAt !== booking.startAt)
          .slice(0, 60)
          .map((slot) => ({ id: slot.id, startAt: slot.startAt, remaining: slot.remaining }))
      : [];

  return {
    code: booking.code,
    status: booking.status,
    startAt: booking.startAt,
    endAt: booking.endAt,
    waiverStatus: booking.waiverStatus,
    productName: item?.productName ?? '',
    durationMinutes: item?.durationMinutes ?? 0,
    totals: {
      subtotal: booking.totals.subtotal,
      addOnsTotal: booking.totals.addOnsTotal,
      feesTotal: booking.totals.feesTotal,
      taxTotal: booking.totals.taxTotal,
      tipTotal: booking.totals.tipTotal,
      protectionTotal: booking.totals.protectionTotal,
      depositTotal: booking.totals.depositTotal,
      grandTotal: booking.totals.grandTotal,
      paidTotal: booking.totals.paidTotal,
      balanceDue: booking.totals.balanceDue,
      feeBreakdown: booking.totals.feeBreakdown,
      taxBreakdown: booking.totals.taxBreakdown,
    },
    protection: booking.protection ? { purchased: booking.protection.purchased } : null,
    guest: customer
      ? { firstName: customer.firstName, lastName: customer.lastName, email: customer.email }
      : null,
    participants: booking.participants.map((participant) => ({
      id: participant.id,
      firstName: participant.firstName,
      lastName: participant.lastName,
      waiverSigned: Boolean(participant.waiverSignatureId),
    })),
    lines: (item?.lines ?? []).map((line) => ({
      id: line.id,
      ratePlanName: line.ratePlanName,
      quantity: line.quantity,
      total: line.total,
    })),
    addOns: (item?.addOns ?? []).map((addOn) => ({
      id: addOn.id,
      name: addOn.name,
      quantity: addOn.quantity,
      total: addOn.total,
    })),
    upsellAddOns: repo.data.addOns
      .filter(
        (addOn) =>
          product?.addOnIds.includes(addOn.id) &&
          addOn.active &&
          addOn.upsellAfterBooking &&
          !item?.addOns.some((existing) => existing.addOnId === addOn.id),
      )
      .map((addOn) => ({
        id: addOn.id,
        name: addOn.name,
        description: addOn.description,
        price: addOn.price,
      })),
    policy: policy
      ? {
          name: policy.name,
          allowSelfReschedule: policy.allowSelfReschedule,
          rescheduleFee: policy.rescheduleFee,
          windows: policy.cancellationWindows.map((window) => ({
            label: window.label,
            refundPercent: window.refundPercent,
          })),
        }
      : null,
    cancellationQuote: cancellation
      ? {
          refundAmount: cancellation.refundAmount,
          storeCreditAmount: cancellation.storeCreditAmount,
          feeRetained: cancellation.feeRetained,
          coveredByProtection: cancellation.coveredByProtection,
          explanation: cancellation.explanation,
          hoursUntilStart: cancellation.hoursUntilStart,
        }
      : null,
    rescheduleQuote: reschedule
      ? { allowed: reschedule.allowed, fee: reschedule.fee, reason: reschedule.reason ?? null }
      : null,
    alternatives,
    tippingEnabled: product?.tippingEnabled ?? false,
    meetingPoint: product?.meetingPoint ?? null,
    whatToBring: product?.whatToBring ?? [],
  };
}
