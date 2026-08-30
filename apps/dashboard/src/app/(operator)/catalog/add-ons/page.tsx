import { hasPermission } from '@peek/core';
import { getRepository } from '@peek/data';
import { Badge, Card, CardHeader, PageHeader, StatCard, StatGrid } from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { AddOnEditorButton } from '@/components/editors/add-on-editor';
import { getSession } from '@/lib/session';
import { money, count, humanize } from '@/lib/format';

export const metadata = { title: 'Add-ons' };

/**
 * Add-ons across the catalog.
 *
 * Attach rate is the number worth watching: an add-on offered on every product
 * but bought by nobody is either priced wrong or described badly.
 */
export default async function AddOnsPage() {
  const repo = getRepository();
  const session = await getSession();
  const canEdit = hasPermission(session.permissions, 'catalog:edit');

  const productOptions = repo.data.products.map((p) => ({ value: p.id, label: p.name }));
  const resourceTypeOptions = repo.data.resourceTypes.map((t) => ({ value: t.id, label: t.name }));
  // `product.addOnIds` holds the attachment, so the reverse lookup is built once.
  const attachedByAddOn = new Map<string, string[]>();
  for (const product of repo.data.products) {
    for (const addOnId of product.addOnIds) {
      attachedByAddOn.set(addOnId, [...(attachedByAddOn.get(addOnId) ?? []), product.id]);
    }
  }

  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const recent = repo.data.bookings.filter((b) => b.createdAt >= since && b.status !== 'cancelled');

  const stats = new Map<string, { units: number; revenue: number; bookings: number; upsell: number }>();
  for (const booking of recent) {
    for (const item of booking.items) {
      for (const addOn of item.addOns) {
        const current = stats.get(addOn.addOnId) ?? { units: 0, revenue: 0, bookings: 0, upsell: 0 };
        current.units += addOn.quantity;
        current.revenue += addOn.total;
        current.bookings += 1;
        if (addOn.addedAfterBooking) current.upsell += 1;
        stats.set(addOn.addOnId, current);
      }
    }
  }

  const totalRevenue = [...stats.values()].reduce((sum, s) => sum + s.revenue, 0);

  return (
    <>
      <PageHeader
        title="Add-ons"
        description="Extras sold alongside the main product, at checkout or after booking."
        actions={
          canEdit ? (
            <AddOnEditorButton products={productOptions} resourceTypes={resourceTypeOptions} />
          ) : undefined
        }
      />
      <ModuleChrome moduleKey="catalog" />

      <StatGrid columns={3} className="mb-4">
        <StatCard label="Active add-ons" value={count(repo.data.addOns.filter((a) => a.active).length)} />
        <StatCard label="Add-on revenue · 30 days" value={money(totalRevenue, { compactWhole: true })} />
        <StatCard
          label="Attach rate"
          value={recent.length > 0 ? `${Math.round(([...stats.values()].reduce((s, v) => s + v.bookings, 0) / recent.length) * 100)}%` : '—'}
          hint="Bookings with at least one add-on"
        />
      </StatGrid>

      <Card flush>
        <CardHeader title="All add-ons" description="Ordered by revenue over the last 30 days" />
        <ul className="divide-y divide-line">
          {[...repo.data.addOns]
            .sort((a, b) => (stats.get(b.id)?.revenue ?? 0) - (stats.get(a.id)?.revenue ?? 0))
            .map((addOn) => {
              const stat = stats.get(addOn.id);
              const products = repo.data.products.filter((p) => p.addOnIds.includes(addOn.id));

              return (
                <li key={addOn.id} className="px-4 py-3 sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-ink">{addOn.name}</p>
                        <Badge tone="neutral" size="sm" variant="outline">
                          {humanize(addOn.pricingBasis)}
                        </Badge>
                        {addOn.upsellAfterBooking && (
                          <Badge tone="brand" size="sm">Post-booking upsell</Badge>
                        )}
                        {!addOn.active && <Badge tone="neutral" size="sm">Inactive</Badge>}
                      </div>
                      <p className="mt-0.5 text-xs text-ink-muted">{addOn.description}</p>
                      <p className="mt-1 text-xs text-ink-subtle">
                        Offered on{' '}
                        {products.length === 0
                          ? 'no products'
                          : products.length <= 3
                            ? products.map((p) => p.name).join(', ')
                            : `${products.length} products`}
                        {addOn.inventoryPerSession != null && ` · ${addOn.inventoryPerSession} per session`}
                      </p>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="tnum text-sm font-semibold text-ink">{money(addOn.price)}</p>
                      {stat ? (
                        <p className="tnum text-xs text-ink-subtle">
                          {count(stat.units)} sold · {money(stat.revenue, { compactWhole: true })}
                        </p>
                      ) : (
                        <p className="text-xs text-ink-subtle">No sales in 30 days</p>
                      )}
                      {stat && stat.upsell > 0 && (
                        <p className="text-[11px] text-positive">
                          {Math.round((stat.upsell / stat.bookings) * 100)}% added after booking
                        </p>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
        </ul>
      </Card>
    </>
  );
}
