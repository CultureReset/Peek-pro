import { dateKey } from '@peek/core';
import { getRepository } from '@peek/data';
import { Badge, PageHeader } from '@peek/ui';
import { PosTerminal, type PosData } from '@/components/pos/pos-terminal';

export const metadata = { title: 'Point of Sale' };

/**
 * Walk-up sales.
 *
 * The catalog, rate plans, fees, taxes and pricing schedules are shipped to the
 * client so the till re-prices instantly as the operator taps. Today's remaining
 * capacity comes from the availability engine, so the counter can never oversell
 * what the racks can supply.
 */
export default function PosPage() {
  const repo = getRepository();
  const today = dateKey(new Date());

  const slots = repo.listAvailability({ from: today, to: today });

  // Collapse the day's slots into one remaining/capacity figure per product,
  // which is the only granularity a counter sale needs.
  const availability: PosData['availability'] = {};
  for (const slot of slots) {
    const existing = availability[slot.productId] ?? { remaining: 0, capacity: 0 };
    availability[slot.productId] = {
      remaining: Math.max(existing.remaining, slot.remaining),
      capacity: Math.max(existing.capacity, slot.capacity),
    };
  }

  const data: PosData = {
    products: repo.data.products.filter((p) => p.status === 'active'),
    ratePlans: repo.data.ratePlans,
    addOns: repo.data.addOns,
    fees: repo.data.fees,
    taxRates: repo.data.taxRates,
    pricingSchedules: repo.data.pricingSchedules,
    terminals: repo.data.terminals.map((t) => ({
      id: t.id,
      label: t.label,
      kind: t.kind,
      status: t.status,
    })),
    availability,
  };

  const onlineTerminals = repo.data.terminals.filter((t) => t.status === 'online').length;

  return (
    <>
      <PageHeader
        title="Point of Sale"
        description="Take a walk-up booking, hand over the gear and get paid in under a minute."
        actions={
          <Badge tone={onlineTerminals > 0 ? 'positive' : 'critical'} dot>
            {onlineTerminals} terminal{onlineTerminals === 1 ? '' : 's'} online
          </Badge>
        }
      />
      <PosTerminal data={data} />
    </>
  );
}
