import Link from 'next/link';
import { formatDateTime, formatRelative } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Alert,
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { money, count } from '@/lib/format';

export const metadata = { title: 'Deposits & holds' };

/**
 * Security deposits.
 *
 * These are authorizations, not charges: the money never leaves the guest's
 * account unless something comes back broken. Holds that should have been
 * released and have not are surfaced first, because a stale hold on someone's
 * card is a support ticket waiting to happen.
 */
export default function DepositsPage() {
  const repo = getRepository();
  const now = new Date().toISOString();

  const holds = repo.data.payments
    .filter((p) => p.intent === 'deposit_hold')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const open = holds.filter((h) => !h.releasedAt);
  const overdue = open.filter((h) => h.releasesAt && h.releasesAt < now);
  const openValue = open.reduce((sum, h) => sum + h.amount, 0);
  const captured = repo.data.damageReports
    .filter((d) => d.chargedToDeposit)
    .reduce((sum, d) => sum + d.chargedAmount, 0);

  return (
    <>
      <PageHeader
        title="Deposits & holds"
        description="Refundable authorizations placed against rental gear — never counted as revenue."
      />
      <ModuleChrome moduleKey="payments" badges={{ deposits: open.length }} />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Open holds" value={count(open.length)} />
        <StatCard label="Value authorized" value={money(openValue, { compactWhole: true })} />
        <StatCard
          label="Past release time"
          value={count(overdue.length)}
          changeTone={overdue.length > 0 ? 'critical' : 'positive'}
        />
        <StatCard label="Captured for damage" value={money(captured, { compactWhole: true })} />
      </StatGrid>

      {overdue.length > 0 && (
        <Alert tone="critical" className="mb-4" title={`${overdue.length} holds are past their release time`}>
          These should have been voided automatically. Release them manually — an authorization sitting on a card
          after the gear is back is the most common source of billing complaints.
        </Alert>
      )}

      <Card flush>
        <CardHeader title="All holds" description="Newest first" />
        {holds.length === 0 ? (
          <EmptyState title="No deposits taken" description="No product on your catalog requires a hold." />
        ) : (
          <ul className="divide-y divide-line">
            {holds.slice(0, 50).map((hold) => {
              const booking = hold.bookingId ? repo.getBooking(hold.bookingId) : undefined;
              const customer = hold.customerId ? repo.index.customerById.get(hold.customerId) : undefined;
              const isOverdue = !hold.releasedAt && hold.releasesAt && hold.releasesAt < now;

              return (
                <li key={hold.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="tnum text-sm font-medium text-ink">{money(hold.amount)}</span>
                      {hold.releasedAt ? (
                        <Badge tone="positive" size="sm">
                          Released {formatRelative(hold.releasedAt, now)}
                        </Badge>
                      ) : isOverdue ? (
                        <Badge tone="critical" size="sm">Overdue release</Badge>
                      ) : (
                        <Badge tone="info" size="sm" dot>Authorized</Badge>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-ink-muted">
                      {customer ? `${customer.firstName} ${customer.lastName}` : 'Guest'} ·{' '}
                      {booking?.items[0]?.productName} · placed {formatDateTime(hold.createdAt)}
                    </p>
                    {!hold.releasedAt && hold.releasesAt && (
                      <p className="mt-0.5 text-xs text-ink-subtle">
                        Auto-releases {formatRelative(hold.releasesAt, now)}
                      </p>
                    )}
                  </div>
                  {booking && (
                    <Link
                      href={`/bookings/${booking.id}`}
                      className="tnum shrink-0 text-xs font-medium text-brand-700 hover:underline dark:text-brand-300"
                    >
                      {booking.code}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
