import { ShoppingCart } from 'lucide-react';
import { formatDateShort, formatRelative } from '@peek/core';
import { getRepository } from '@peek/data';
import { Badge, Card, CardBody, CardHeader, EmptyState, PageHeader, StatCard, StatGrid } from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { money, count, percent } from '@/lib/format';

export const metadata = { title: 'Abandoned carts' };

/**
 * Carts that never became bookings — the raw material Abandoned Bookings 2.0
 * works on. Each row shows how far down the recovery ladder it has travelled.
 */
export default function CartsPage() {
  const repo = getRepository();
  const now = new Date().toISOString();

  const carts = [...repo.data.carts].sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
  const abandoned = carts.filter((c) => c.status === 'abandoned');
  const converted = carts.filter((c) => c.status === 'converted');
  const abandonedValue = abandoned.reduce((sum, c) => sum + c.estimatedTotal, 0);
  const recoveredValue = converted.reduce((sum, c) => sum + c.estimatedTotal, 0);
  const recoveryRate = carts.length > 0 ? converted.length / carts.length : 0;

  return (
    <>
      <PageHeader
        title="Abandoned carts"
        description="Checkouts that stalled, and where each one sits in the recovery ladder."
      />
      <ModuleChrome moduleKey="bookings" badges={{ carts: abandoned.length }} />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Open carts" value={count(abandoned.length)} icon={<ShoppingCart className="h-4 w-4" />} />
        <StatCard label="Value at risk" value={money(abandonedValue, { compactWhole: true })} />
        <StatCard label="Recovered" value={money(recoveredValue, { compactWhole: true })} />
        <StatCard label="Recovery rate" value={percent(recoveryRate, 1)} />
      </StatGrid>

      <Card flush>
        <CardHeader title="Carts" description="Newest activity first" />
        {carts.length === 0 ? (
          <EmptyState title="No carts yet" description="Abandoned checkouts will appear here." />
        ) : (
          <ul className="divide-y divide-line">
            {carts.map((cart) => {
              const item = cart.items[0];
              const lastTouch = cart.recoveryTouches[cart.recoveryTouches.length - 1];
              return (
                <li key={cart.id} className="px-4 py-3 sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">
                        {cart.firstName ?? 'Anonymous'}{' '}
                        <span className="font-normal text-ink-muted">{cart.email ?? 'no email captured'}</span>
                      </p>
                      <p className="mt-0.5 truncate text-xs text-ink-muted">
                        {item?.productName} · {item ? formatDateShort(item.startAt) : '—'} ·{' '}
                        {formatRelative(cart.lastActivityAt, now)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="tnum text-sm font-medium text-ink">{money(cart.estimatedTotal)}</span>
                      <Badge
                        tone={
                          cart.status === 'converted'
                            ? 'positive'
                            : cart.status === 'active'
                              ? 'info'
                              : 'caution'
                        }
                      >
                        {cart.status}
                      </Badge>
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {cart.recoveryTouches.length === 0 ? (
                      <span className="text-xs text-ink-subtle">No recovery touches sent yet</span>
                    ) : (
                      cart.recoveryTouches.map((touch) => (
                        <Badge
                          key={touch.step}
                          tone={touch.clickedAt ? 'positive' : touch.openedAt ? 'info' : 'neutral'}
                          size="sm"
                        >
                          {touch.channel} #{touch.step}
                          {touch.clickedAt ? ' · clicked' : touch.openedAt ? ' · opened' : ' · sent'}
                        </Badge>
                      ))
                    )}
                    {lastTouch && !cart.convertedBookingId && cart.status === 'abandoned' && (
                      <span className="text-xs text-ink-subtle">
                        last touch {formatRelative(lastTouch.sentAt, now)}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
