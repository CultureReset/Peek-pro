'use client';

import { useRouter } from 'next/navigation';
import { CalendarView, type CalendarBlock, type CalendarSlot } from './calendar-view';

/**
 * Thin client wrapper that pushes the anchor date into the URL, so a calendar
 * position is shareable and survives a refresh.
 */
export function CalendarShell({
  slots,
  blocks,
  products,
  anchorDate,
}: {
  slots: CalendarSlot[];
  blocks: CalendarBlock[];
  products: { id: string; name: string }[];
  anchorDate: string;
}) {
  const router = useRouter();

  return (
    <CalendarView
      slots={slots}
      blocks={blocks}
      products={products}
      anchorDate={anchorDate}
      onNavigate={(date) => router.push(`/calendar?date=${date}`, { scroll: false })}
    />
  );
}
