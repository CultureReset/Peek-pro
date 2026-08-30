import { formatDate, formatDateTime, formatRelative } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Progress,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { money, count } from '@/lib/format';

export const metadata = { title: 'Flash sales' };

const STATUS_TONES = { scheduled: 'info', live: 'positive', ended: 'neutral', cancelled: 'critical' } as const;

/**
 * Time-boxed price drops.
 *
 * Unlike a promo code these need no code — the price is simply lower in the
 * booking flow for the window. That makes them powerful and dangerous, which is
 * why the inventory cap is shown as prominently as the discount.
 */
export default function FlashSalesPage() {
  const repo = getRepository();
  const now = new Date().toISOString();

  const sales = [...repo.data.flashSales].sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  const live = sales.filter((s) => s.status === 'live');
  const scheduled = sales.filter((s) => s.status === 'scheduled');
  const revenue = sales.reduce((sum, s) => sum + s.revenueGenerated, 0);
  const unitsSold = sales.reduce((sum, s) => sum + s.soldCount, 0);

  return (
    <>
      <PageHeader
        title="Flash sales"
        description="Short, capped price drops that need no code — the price is simply lower for the window."
      />
      <ModuleChrome moduleKey="marketing" badges={{ flash: live.length }} />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Live now" value={count(live.length)} changeTone={live.length > 0 ? 'positive' : 'neutral'} />
        <StatCard label="Scheduled" value={count(scheduled.length)} />
        <StatCard label="Revenue generated" value={money(revenue, { compactWhole: true })} />
        <StatCard label="Spots sold at sale price" value={count(unitsSold)} />
      </StatGrid>

      {sales.length === 0 ? (
        <Card flush>
          <EmptyState title="No flash sales" description="Schedule one to move quiet inventory." />
        </Card>
      ) : (
        <div className="space-y-3">
          {sales.map((sale) => {
            const products = sale.productIds
              .map((id) => repo.index.productById.get(id)?.name)
              .filter(Boolean);
            const discount =
              sale.discount.kind === 'percent'
                ? `${(sale.discount.value / 100).toFixed(0)}% off`
                : `${money(sale.discount.value)} off`;

            return (
              <Card key={sale.id} flush>
                <CardHeader
                  title={sale.name}
                  description={`${formatDateTime(sale.startsAt)} → ${formatDateTime(sale.endsAt)}`}
                  action={
                    <div className="flex items-center gap-2">
                      <Badge tone="brand">{discount}</Badge>
                      <Badge tone={STATUS_TONES[sale.status]} dot>
                        {sale.status}
                      </Badge>
                    </div>
                  }
                />
                <div className="px-4 pb-4 sm:px-5">
                  <div className="mb-3 flex flex-wrap gap-1">
                    {products.map((name) => (
                      <Badge key={name} tone="neutral" size="sm" variant="outline">{name}</Badge>
                    ))}
                  </div>

                  <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div>
                      <dt className="text-[11px] text-ink-subtle">Revenue</dt>
                      <dd className="tnum text-sm font-semibold text-ink">
                        {money(sale.revenueGenerated, { compactWhole: true })}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-ink-subtle">Spots sold</dt>
                      <dd className="tnum text-sm font-semibold text-ink">{count(sale.soldCount)}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-ink-subtle">Travel window</dt>
                      <dd className="text-sm text-ink">
                        {sale.travelStart && sale.travelEnd
                          ? `${formatDate(sale.travelStart)} – ${formatDate(sale.travelEnd)}`
                          : 'Any date'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-ink-subtle">
                        {sale.status === 'live' ? 'Ends' : sale.status === 'scheduled' ? 'Starts' : 'Ended'}
                      </dt>
                      <dd className="text-sm text-ink">
                        {formatRelative(sale.status === 'scheduled' ? sale.startsAt : sale.endsAt, now)}
                      </dd>
                    </div>
                  </dl>

                  {sale.inventoryCap != null && (
                    <div className="mt-3">
                      <Progress
                        value={sale.soldCount}
                        max={sale.inventoryCap}
                        tone={sale.soldCount / sale.inventoryCap > 0.85 ? 'critical' : 'caution'}
                      />
                      <p className="tnum mt-1 text-[11px] text-ink-subtle">
                        {count(sale.soldCount)} of {count(sale.inventoryCap)} capped spots taken — the sale price
                        stops once the cap is hit, even if the window is still open.
                      </p>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
