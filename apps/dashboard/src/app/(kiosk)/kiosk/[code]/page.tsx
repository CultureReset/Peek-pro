import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { dateKey, formatDate, formatTime } from '@peek/core';
import { getRepository } from '@peek/data';
import { KioskCheckIn, type KioskBooking } from '@/components/kiosk/kiosk-check-in';

export const metadata = { title: 'Check in' };

/**
 * The check-in flow for one booking.
 *
 * Ordered by what blocks a handover, not by what is interesting: waivers,
 * then the balance, then extras. A guest who signs and pays but is never
 * actually checked in is worse than one who does neither — the manifest says
 * they have not arrived.
 *
 * Only bookings for **today** are reachable. Someone checking in for next
 * Tuesday is a mistake worth catching at the kiosk rather than discovering at
 * the dock, and it keeps a public terminal from being a way to browse the
 * forward book.
 */
export default async function KioskBookingPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const repo = getRepository();

  const booking = repo.getBookingByCode(code);
  if (!booking) notFound();

  const today = dateKey(new Date().toISOString());
  const isToday = dateKey(booking.startAt) === today;

  const product = repo.index.productById.get(booking.items[0]?.productId ?? '');
  const customer = repo.index.customerById.get(booking.customerId);
  const location = repo.index.locationById.get(booking.locationId);

  const template = product?.waiverTemplateId
    ? repo.data.waiverTemplates.find((entry) => entry.id === product.waiverTemplateId)
    : undefined;

  // Only the extras the operator flagged for post-booking sale, and only the
  // ones not already on the booking.
  const upsells = repo.data.addOns.filter(
    (addOn) =>
      addOn.active &&
      addOn.upsellAfterBooking &&
      (product?.addOnIds.includes(addOn.id) ?? false) &&
      // Add-ons hang off the item, so an extra already bought on any line
      // counts as present.
      !booking.items.some((item) =>
        item.addOns.some((existing) => existing.addOnId === addOn.id),
      ),
  );

  const data: KioskBooking = {
    code: booking.code,
    status: booking.status,
    guestFirstName: customer?.firstName ?? 'there',
    productName: booking.items[0]?.productName ?? 'your trip',
    startAt: booking.startAt,
    startLabel: `${formatDate(booking.startAt)} at ${formatTime(booking.startAt)}`,
    locationName: location?.name ?? '',
    meetingPoint: product?.meetingPoint,
    whatToBring: product?.whatToBring ?? [],
    isToday,
    balanceDue: booking.totals.balanceDue,
    waiverStatus: booking.waiverStatus,
    participants: booking.participants.map((participant) => ({
      id: participant.id,
      name: `${participant.firstName} ${participant.lastName}`,
      signed: Boolean(participant.waiverSignatureId),
    })),
    template: template
      ? {
          id: template.id,
          name: template.name,
          version: template.version,
          body: template.body,
          fields: template.fields.map((field) => ({
            id: field.id,
            label: field.label,
            kind: field.kind,
            required: field.required,
            options: field.options,
            helpText: field.helpText,
          })),
          requiresGuardianForMinors: template.requiresGuardianForMinors,
          minorAgeThreshold: template.minorAgeThreshold,
        }
      : undefined,
    upsells: upsells.map((addOn) => ({
      id: addOn.id,
      name: addOn.name,
      description: addOn.description,
      price: addOn.price,
      pricingBasis: addOn.pricingBasis,
      maxQuantity: addOn.maxQuantity,
    })),
    companyName: repo.data.org.name,
  };

  return (
    <>
      <Link
        href="/kiosk"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-ink-subtle transition-colors hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" />
        Not you? Start again
      </Link>
      <KioskCheckIn data={data} />
    </>
  );
}

export const dynamic = 'force-dynamic';
