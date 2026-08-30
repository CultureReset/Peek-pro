import { notFound } from 'next/navigation';
import { getRepository } from '@peek/data';
import { PortalManager } from '@/components/guest/portal-manager';
import { buildPortalBooking } from '@/lib/portal';

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return { title: `Booking ${code.toUpperCase()}` };
}

/**
 * Manage a booking.
 *
 * Rendered on the server so the refund quote and the alternative slots are
 * fresh on load; the client component takes over for anything that changes
 * them.
 */
export default async function PortalBookingPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const repo = getRepository();

  const booking = repo.getBookingByCode(code);
  if (!booking) notFound();

  return <PortalManager booking={buildPortalBooking(repo, booking)} />;
}
