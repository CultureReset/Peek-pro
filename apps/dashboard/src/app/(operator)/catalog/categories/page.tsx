import Link from 'next/link';
import { getRepository } from '@peek/data';
import { Badge, Card, CardHeader, PageHeader } from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { money, count } from '@/lib/format';

export const metadata = { title: 'Categories' };

/**
 * Categories group products in the booking flow. Ordering here is what the
 * guest sees, so the sort weight is surfaced rather than hidden in a form.
 */
export default function CategoriesPage() {
  const repo = getRepository();

  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const revenueByProduct = new Map<string, number>();
  for (const booking of repo.data.bookings) {
    if (booking.createdAt < since || booking.status === 'cancelled') continue;
    for (const item of booking.items) {
      revenueByProduct.set(item.productId, (revenueByProduct.get(item.productId) ?? 0) + item.subtotal);
    }
  }

  const categories = [...repo.data.categories].sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <>
      <PageHeader
        title="Categories"
        description="How products are grouped and ordered in your booking flow."
      />
      <ModuleChrome moduleKey="catalog" />

      <div className="space-y-3">
        {categories.map((category) => {
          const products = repo.data.products.filter((p) => p.categoryId === category.id);
          const revenue = products.reduce((sum, p) => sum + (revenueByProduct.get(p.id) ?? 0), 0);

          return (
            <Card key={category.id} flush>
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    <span className="tnum flex h-5 w-5 items-center justify-center rounded bg-surface-sunken text-[11px] text-ink-subtle">
                      {category.sortOrder}
                    </span>
                    {category.name}
                  </span>
                }
                description={category.description}
                action={
                  <span className="flex items-center gap-2">
                    <Badge tone="neutral">{count(products.length)} products</Badge>
                    <span className="tnum text-sm font-medium text-ink">
                      {money(revenue, { compactWhole: true })}
                    </span>
                  </span>
                }
              />
              <ul className="divide-y divide-line">
                {products.map((product) => (
                  <li key={product.id}>
                    <Link
                      href={`/catalog/${product.id}`}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-surface-sunken/60 sm:px-5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm text-ink">{product.name}</p>
                        <p className="truncate text-xs text-ink-subtle">{product.headline}</p>
                      </div>
                      <span className="tnum shrink-0 text-sm text-ink-muted">
                        {money(revenueByProduct.get(product.id) ?? 0, { compactWhole: true })}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
      </div>
    </>
  );
}
