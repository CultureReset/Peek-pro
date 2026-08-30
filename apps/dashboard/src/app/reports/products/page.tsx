import Link from 'next/link';
import { filterByRange, revenueByProduct, utilizationByProduct } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Badge,
  Card,
  CardHeader,
  PageHeader,
  Progress,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { RangePicker } from '@/components/reports/range-picker';
import { utilizationTone } from '@/components/common/status';
import { money, count, percent } from '@/lib/format';
import { resolveRange } from '@/lib/report-range';

export const metadata = { title: 'Product report' };

/**
 * Product performance.
 *
 * Revenue alone hides the interesting cases — a product with high revenue and
 * low utilization is under-priced capacity, and one with high utilization and
 * low revenue is over-discounted. Both columns sit side by side for that reason.
 */
export default async function ProductReportPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const params = await searchParams;
  const repo = getRepository();
  const { key, range, label } = resolveRange(params.range);

  const bookings = filterByRange(repo.data.bookings, range);
  const revenue = revenueByProduct(bookings, repo.index.productById);
  const slots = repo.listAvailability({ from: range.from, to: range.to });
  const utilization = utilizationByProduct(slots, repo.index.productById);
  const utilizationByKey = new Map(utilization.map((row) => [row.key, row]));

  // Margin uses the cost recorded on each rate plan.
  const marginByProduct = new Map<string, { revenue: number; cost: number }>();
  for (const booking of bookings) {
    if (booking.status === 'cancelled') continue;
    for (const item of booking.items) {
      const entry = marginByProduct.get(item.productId) ?? { revenue: 0, cost: 0 };
      for (const line of item.lines) {
        entry.revenue += line.total;
        const plan = repo.index.ratePlanById.get(line.ratePlanId);
        entry.cost += (plan?.cost ?? 0) * line.quantity;
      }
      marginByProduct.set(item.productId, entry);
    }
  }

  const totalRevenue = revenue.reduce((sum, r) => sum + r.revenue, 0);
  const best = revenue[0];
  const worstUtilization = [...utilization].filter((u) => u.sessions > 4).sort((a, b) => a.utilization - b.utilization)[0];

  return (
    <>
      <PageHeader
        title="Products"
        description={`Revenue, utilization and margin over the ${label.toLowerCase()}.`}
        actions={<RangePicker value={key} />}
      />
      <ModuleChrome moduleKey="reports" />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Products sold" value={count(revenue.length)} />
        <StatCard label="Total revenue" value={money(totalRevenue, { compactWhole: true })} />
        <StatCard
          label="Top product"
          value={best ? money(best.revenue, { compactWhole: true }) : '—'}
          hint={best?.label}
        />
        <StatCard
          label="Lowest utilization"
          value={worstUtilization ? percent(worstUtilization.utilization) : '—'}
          hint={worstUtilization?.label}
          changeTone="caution"
        />
      </StatGrid>

      <Card flush>
        <CardHeader title="By product" description="Sorted by revenue" />
        <div className="scroll-x">
          <table className="w-full min-w-[52rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-sunken/80">
                {['Product', 'Revenue', 'Share', 'Bookings', 'Guests', 'Utilization', 'Margin'].map((header, index) => (
                  <th
                    key={header}
                    className={
                      'px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle ' +
                      (index === 0 ? 'text-left' : 'text-right')
                    }
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {revenue.map((row) => {
                const util = utilizationByKey.get(row.key);
                const margin = marginByProduct.get(row.key);
                const marginPercent =
                  margin && margin.revenue > 0 ? (margin.revenue - margin.cost) / margin.revenue : null;
                const product = repo.index.productById.get(row.key);

                return (
                  <tr key={row.key} className="border-b border-line/70 last:border-0">
                    <td className="px-3 py-2.5">
                      <Link href={`/catalog/${row.key}`} className="font-medium text-ink hover:underline">
                        {row.label}
                      </Link>
                      {product && (
                        <span className="ml-2 text-xs text-ink-subtle">
                          {product.bookingModel.replace('_', ' ')}
                        </span>
                      )}
                    </td>
                    <td className="tnum px-3 py-2.5 text-right font-medium text-ink">{money(row.revenue)}</td>
                    <td className="tnum px-3 py-2.5 text-right text-ink-muted">{percent(row.share, 1)}</td>
                    <td className="tnum px-3 py-2.5 text-right text-ink-muted">{count(row.bookings)}</td>
                    <td className="tnum px-3 py-2.5 text-right text-ink-muted">{count(row.participants)}</td>
                    <td className="px-3 py-2.5">
                      {util ? (
                        <div className="ml-auto w-24">
                          <Progress value={util.utilization} tone={utilizationTone(util.utilization)} />
                          <p className="tnum mt-0.5 text-right text-[10px] text-ink-subtle">
                            {percent(util.utilization)}
                          </p>
                        </div>
                      ) : (
                        <span className="block text-right text-xs text-ink-subtle">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {marginPercent != null ? (
                        <Badge tone={marginPercent > 0.6 ? 'positive' : marginPercent > 0.4 ? 'caution' : 'critical'}>
                          {percent(marginPercent)}
                        </Badge>
                      ) : (
                        <span className="text-xs text-ink-subtle">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
