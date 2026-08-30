import { addDays, dateKey } from '@peek/core';
import { getRepository } from '@peek/data';
import { PageHeader } from '@peek/ui';
import { CalendarShell } from '@/components/calendar/calendar-shell';

export const metadata = { title: 'Calendar' };

/**
 * Availability across a window, expanded on the fly from recurring rules.
 *
 * A generous ±45 day window is fetched once so the user can page through weeks
 * and months without a server round trip per click.
 */
export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const params = await searchParams;
  const repo = getRepository();
  const now = new Date().toISOString();

  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(params.date ?? '') ? params.date! : dateKey(now);

  const from = dateKey(addDays(`${anchor}T12:00:00.000Z`, -45));
  const to = dateKey(addDays(`${anchor}T12:00:00.000Z`, 45));

  const slots = repo.listAvailability({ from, to }).map((slot) => ({
    ...slot,
    productName: repo.index.productById.get(slot.productId)?.name ?? 'Product',
    locationName: repo.index.locationById.get(slot.locationId)?.name ?? '',
  }));

  const blocks = repo.data.availabilityBlocks
    .filter((block) => block.startAt.slice(0, 10) >= from && block.startAt.slice(0, 10) <= to)
    .map((block) => ({
      id: block.id,
      startAt: block.startAt,
      endAt: block.endAt,
      reason: block.reason,
    }));

  const products = repo.data.products
    .filter((p) => p.status === 'active')
    .map((p) => ({ id: p.id, name: p.name }));

  return (
    <>
      <PageHeader
        title="Calendar"
        description="Every bookable slot, its capacity and how full it is."
      />
      <CalendarShell slots={slots} blocks={blocks} products={products} anchorDate={anchor} />
    </>
  );
}
