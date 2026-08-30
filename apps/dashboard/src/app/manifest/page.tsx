import { dateKey } from '@peek/core';
import { getRepository } from '@peek/data';
import { PageHeader } from '@peek/ui';
import { ManifestBoard, type ManifestDeparture } from '@/components/manifest/manifest-board';

export const metadata = { title: 'Manifest' };

/**
 * The day's run-sheet, grouped by departure.
 *
 * Everything a guide needs at handover is denormalized here — party size,
 * waiver state, outstanding balance and the exact gear codes assigned — so the
 * board never has to fetch again while someone is standing in front of them.
 */
export default async function ManifestPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const params = await searchParams;
  const repo = getRepository();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.date ?? '') ? params.date! : dateKey(new Date());

  const departures: ManifestDeparture[] = repo.listDepartures(date).map((departure) => ({
    key: departure.key,
    productName: departure.productName,
    startAt: departure.startAt,
    endAt: departure.endAt,
    locationName: repo.index.locationById.get(departure.locationId)?.name ?? '',
    capacity: departure.capacity,
    participants: departure.participants,
    checkedIn: departure.checkedIn,
    waiversOutstanding: departure.waiversOutstanding,
    staffNames: departure.staffIds
      .map((id) => repo.index.staffById.get(id))
      .filter(Boolean)
      .map((s) => `${s!.firstName} ${s!.lastName}`),
    bookings: departure.bookings.map((booking) => {
      const customer = repo.index.customerById.get(booking.customerId);
      const assignments = repo.data.resourceAssignments.filter((a) => a.bookingId === booking.id);

      return {
        id: booking.id,
        code: booking.code,
        customerName: customer ? `${customer.firstName} ${customer.lastName}` : 'Guest',
        customerPhone: customer?.phone,
        status: booking.status,
        partySize: booking.participants.length || 1,
        balanceDue: booking.totals.balanceDue,
        waiverStatus: booking.waiverStatus,
        // Only pinned notes reach the run-sheet; the rest stay in the record.
        notes: booking.notes.filter((n) => n.pinned).map((n) => n.body),
        resourceCodes: assignments
          .map((a) => repo.index.resourceById.get(a.resourceId)?.code)
          .filter((code): code is string => Boolean(code)),
        participants: booking.participants.map((participant) => ({
          id: participant.id,
          name: `${participant.firstName} ${participant.lastName}`,
          type: participant.type,
          checkedIn: participant.checkedIn,
          waiverSigned: Boolean(participant.waiverSignatureId),
        })),
      };
    }),
  }));

  return (
    <>
      <PageHeader
        title="Manifest"
        description="Check guests in, confirm waivers and hand over the right gear."
      />
      <ManifestBoard date={date} departures={departures} />
    </>
  );
}
