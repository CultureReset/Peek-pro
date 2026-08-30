import Link from 'next/link';
import { describeRatePlanPrice, formatDuration, hasPermission } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Badge,
  Card,
  CardBody,
  PageHeader,
  Progress,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { ProductEditorButton } from '@/components/editors/product-editor';
import { getSession } from '@/lib/session';
import { money, count, humanize } from '@/lib/format';

export const metadata = { title: 'Products' };

const STATUS_TONES = { draft: 'neutral', active: 'positive', paused: 'caution', archived: 'neutral' } as const;

const BOOKING_MODEL_LABELS: Record<string, string> = {
  timeslot: 'Fixed departures',
  duration: 'Hourly rental',
  open_checkin: 'Open check-in',
  multi_day: 'Multi-day hire',
};

/**
 * The catalog.
 *
 * Products are grouped by category with their booking model called out, because
 * "how is this sold" is the thing that changes every downstream behaviour —
 * pricing, availability, capacity and assignment all branch on it.
 */
export default async function CatalogPage() {
  const repo = getRepository();
  const session = await getSession();
  const canEdit = hasPermission(session.permissions, 'catalog:edit');

  const editorOptions = {
    categories: repo.data.categories.map((c) => ({ value: c.id, label: c.name })),
    locations: repo.data.locations.map((l) => ({ value: l.id, label: l.name })),
    policies: repo.data.policies.map((p) => ({ value: p.id, label: p.name })),
    waivers: repo.data.waiverTemplates.map((w) => ({ value: w.id, label: w.name })),
    fees: repo.data.fees.filter((f) => f.active).map((f) => ({ value: f.id, label: f.name })),
  };

  const products = [...repo.data.products].sort((a, b) => a.sortOrder - b.sortOrder);
  const active = products.filter((p) => p.status === 'active');

  const byCategory = new Map<string, typeof products>();
  for (const product of products) {
    const key = product.categoryId ?? 'uncategorized';
    const list = byCategory.get(key) ?? [];
    list.push(product);
    byCategory.set(key, list);
  }

  // Trailing-30-day revenue per product, so the catalog doubles as a scoreboard.
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const revenueByProduct = new Map<string, number>();
  for (const booking of repo.data.bookings) {
    if (booking.createdAt < since || booking.status === 'cancelled') continue;
    for (const item of booking.items) {
      revenueByProduct.set(item.productId, (revenueByProduct.get(item.productId) ?? 0) + item.subtotal);
    }
  }
  const topRevenue = Math.max(...revenueByProduct.values(), 1);

  return (
    <>
      <PageHeader
        title="Products"
        description="Everything you sell — rentals, guided departures, lessons and passes."
        actions={
          canEdit ? (
            <ProductEditorButton options={editorOptions} variant="primary" label="New product" />
          ) : undefined
        }
      />
      <ModuleChrome moduleKey="catalog" />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Active products" value={count(active.length)} hint={`${count(products.length)} total`} />
        <StatCard label="Rate plans" value={count(repo.data.ratePlans.filter((p) => p.active).length)} />
        <StatCard label="Add-ons" value={count(repo.data.addOns.filter((a) => a.active).length)} />
        <StatCard
          label="Distributed to channels"
          value={count(active.filter((p) => p.channelsEnabled).length)}
        />
      </StatGrid>

      <div className="space-y-6">
        {[...byCategory.entries()].map(([categoryId, items]) => {
          const category = repo.data.categories.find((c) => c.id === categoryId);
          return (
            <section key={categoryId}>
              <div className="mb-2.5">
                <h2 className="text-sm font-semibold text-ink">{category?.name ?? 'Uncategorized'}</h2>
                {category?.description && (
                  <p className="mt-0.5 text-xs text-ink-muted">{category.description}</p>
                )}
              </div>

              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {items.map((product) => {
                  const plans = repo.data.ratePlans.filter((p) => p.productId === product.id && p.active);
                  const revenue = revenueByProduct.get(product.id) ?? 0;

                  return (
                    <Link key={product.id} href={`/catalog/${product.id}`}>
                      <Card flush interactive className="h-full">
                        <CardBody className="flex h-full flex-col gap-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-ink">{product.name}</p>
                              <p className="mt-0.5 line-clamp-2 text-xs text-ink-muted">{product.headline}</p>
                            </div>
                            <Badge tone={STATUS_TONES[product.status]} dot>
                              {humanize(product.status)}
                            </Badge>
                          </div>

                          <div className="flex flex-wrap gap-1">
                            <Badge tone="brand" size="sm" variant="outline">
                              {BOOKING_MODEL_LABELS[product.bookingModel]}
                            </Badge>
                            <Badge tone="neutral" size="sm" variant="outline">
                              {formatDuration(product.durationMinutes)}
                            </Badge>
                            {product.securityDeposit && (
                              <Badge tone="info" size="sm" variant="outline">
                                {money(product.securityDeposit.amount, { compactWhole: true })} hold
                              </Badge>
                            )}
                            {product.dynamicPricingEnabled && (
                              <Badge tone="purple" size="sm" variant="outline">
                                Dynamic pricing
                              </Badge>
                            )}
                          </div>

                          <dl className="grid grid-cols-3 gap-2 rounded-lg bg-surface-sunken p-2.5 text-center">
                            <div>
                              <dt className="text-[10px] text-ink-subtle">From</dt>
                              <dd className="tnum text-sm font-semibold text-ink">
                                {plans.length > 0
                                  ? money(Math.min(...plans.map((p) => p.basePrice)), { compactWhole: true })
                                  : '—'}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-[10px] text-ink-subtle">Capacity</dt>
                              <dd className="tnum text-sm font-semibold text-ink">{count(product.defaultCapacity)}</dd>
                            </div>
                            <div>
                              <dt className="text-[10px] text-ink-subtle">Rate plans</dt>
                              <dd className="tnum text-sm font-semibold text-ink">{count(plans.length)}</dd>
                            </div>
                          </dl>

                          <div className="mt-auto">
                            <div className="mb-1 flex items-baseline justify-between">
                              <span className="text-[11px] text-ink-subtle">Revenue · 30 days</span>
                              <span className="tnum text-xs font-medium text-ink">
                                {money(revenue, { compactWhole: true })}
                              </span>
                            </div>
                            <Progress value={revenue} max={topRevenue} />
                          </div>

                          {plans.length > 0 && (
                            <p className="text-[11px] text-ink-subtle">{describeRatePlanPrice(plans[0])}</p>
                          )}
                        </CardBody>
                      </Card>
                    </Link>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
