'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { SegmentedControl } from '@peek/ui';
import { RANGE_OPTIONS, type RangeKey } from '@/lib/report-range';

/**
 * Period selector. Writes to the query string rather than local state so the
 * window survives navigation between reports and is shareable as a link.
 */
export function RangePicker({ value }: { value: RangeKey }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  return (
    <SegmentedControl<RangeKey>
      value={value}
      onChange={(next) => {
        const params = new URLSearchParams(searchParams.toString());
        params.set('range', next);
        router.push(`${pathname}?${params.toString()}`, { scroll: false });
      }}
      options={RANGE_OPTIONS.map((option) => ({
        value: option.value,
        label: option.label.replace('Last ', ''),
      }))}
    />
  );
}
