import type { BookingStatus } from '@peek/core';
import { getRepository } from '@peek/data';
import { PageHeader } from '@peek/ui';
import { BookingsExplorer, type BookingRow } from '@/components/bookings/bookings-explorer';
import { ModuleChrome } from '@/components/common/module-chrome';

export const metadata = { title: 'Bookings' };

/**
 * Bookings list.
 *
 * The server hands the client a denormalized working set — customer name and
 * email folded onto each row — so filtering and sorting stay instant without a
 * round trip per keystroke.
 */
export default async function BookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; status?: string; payment?: string }>;
}) {
  const params = await searchParams;
  const repo = getRepository();

  const rows: BookingRow[] = repo.data.bookings.map((booking) => {
    const customer = repo.index.customerById.get(booking.customerId);
    return {
      ...booking,
      customerName: customer ? `${customer.firstName} ${customer.lastName}` : 'Unknown guest',
      customerEmail: customer?.email ?? '',
    };
  });

  const products = repo.data.products
    .filter((p) => p.status === 'active')
    .map((p) => ({ id: p.id, name: p.name }));

  const validRanges = ['all', 'today', 'tomorrow', 'next7', 'upcoming', 'past'] as const;
  const range = validRanges.includes(params.range as never)
    ? (params.range as (typeof validRanges)[number])
    : 'all';

  return (
    <>
      <PageHeader
        title="Bookings"
        description="Every reservation across products, channels and locations."
      />
      <ModuleChrome
        moduleKey="bookings"
        badges={{
          today: repo.listBookings({ range: 'today', limit: 1 }).total,
          carts: repo.data.carts.filter((c) => c.status === 'abandoned').length,
          unpaid: repo.data.bookings.filter((b) => b.totals.balanceDue > 0 && b.status !== 'cancelled').length,
        }}
      />
      <BookingsExplorer
        rows={rows}
        products={products}
        initialRange={range}
        initialStatus={params.status as BookingStatus | undefined}
        initialPaymentFilter={params.payment === 'unpaid' ? 'unpaid' : undefined}
      />
    </>
  );
}
