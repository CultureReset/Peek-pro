import Link from 'next/link';
import { addDays, dateKey, formatDateTime } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { money, count, humanize } from '@/lib/format';

export const metadata = { title: 'Payments' };

const STATE_TONES: Record<string, 'positive' | 'caution' | 'critical' | 'neutral' | 'info'> = {
  succeeded: 'positive',
  authorized: 'info',
  processing: 'caution',
  requires_payment: 'caution',
  failed: 'critical',
  refunded: 'neutral',
  partially_refunded: 'caution',
  disputed: 'critical',
  voided: 'neutral',
};

/**
 * Transaction ledger.
 *
 * Deposit authorizations are excluded here and given their own tab — mixing a
 * $150 hold into the revenue list is the fastest way to make an operator
 * distrust every number on the page.
 */
export default function PaymentsPage() {
  const repo = getRepository();
  const now = new Date().toISOString();
  const since = dateKey(addDays(now, -30));

  const sales = repo.data.payments
    .filter((p) => p.intent === 'sale')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const recent = sales.filter((p) => dateKey(p.createdAt) >= since);
  const gross = recent.reduce((sum, p) => sum + p.amount, 0);
  const fees = recent.reduce((sum, p) => sum + p.processorFee, 0);
  const refunded = recent.reduce(
    (sum, p) => sum + p.refunds.reduce((s, r) => s + r.amount, 0),
    0,
  );
  const failed = sales.filter((p) => p.state === 'failed').length;

  const byMethod = recent.reduce<Record<string, { n: number; amount: number }>>((acc, payment) => {
    const entry = acc[payment.method] ?? { n: 0, amount: 0 };
    entry.n += 1;
    entry.amount += payment.amount;
    acc[payment.method] = entry;
    return acc;
  }, {});

  return (
    <>
      <PageHeader
        title="Payments"
        description="Every charge, refund and processor fee — the money that actually moved."
      />
      <ModuleChrome
        moduleKey="payments"
        badges={{
          disputes: repo.data.payments.filter((p) => p.state === 'disputed').length,
          deposits: repo.data.payments.filter((p) => p.intent === 'deposit_hold' && !p.releasedAt).length,
        }}
      />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Gross · 30 days" value={money(gross, { compactWhole: true })} />
        <StatCard label="Refunded · 30 days" value={money(refunded, { compactWhole: true })} />
        <StatCard label="Processor fees" value={money(fees, { compactWhole: true })} hint={`${((fees / Math.max(1, gross)) * 100).toFixed(2)}% of gross`} />
        <StatCard label="Net · 30 days" value={money(gross - refunded - fees, { compactWhole: true })} />
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <Card flush>
          <CardHeader
            title="Transactions"
            description={`${count(sales.length)} charges, newest first`}
            action={failed > 0 ? <Badge tone="critical">{count(failed)} failed</Badge> : undefined}
          />
          {sales.length === 0 ? (
            <EmptyState title="No payments yet" />
          ) : (
            <ul className="divide-y divide-line">
              {sales.slice(0, 40).map((payment) => {
                const booking = payment.bookingId ? repo.getBooking(payment.bookingId) : undefined;
                const customer = payment.customerId ? repo.index.customerById.get(payment.customerId) : undefined;
                const refundTotal = payment.refunds.reduce((s, r) => s + r.amount, 0);

                return (
                  <li key={payment.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="tnum text-sm font-medium text-ink">{money(payment.amount)}</span>
                        <Badge tone={STATE_TONES[payment.state] ?? 'neutral'} size="sm">
                          {humanize(payment.state)}
                        </Badge>
                        {payment.tipAmount > 0 && (
                          <Badge tone="positive" size="sm" variant="outline">
                            +{money(payment.tipAmount)} tip
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-ink-muted">
                        {customer ? (
                          <Link href={`/customers/${customer.id}`} className="hover:underline">
                            {customer.firstName} {customer.lastName}
                          </Link>
                        ) : (
                          'Guest'
                        )}
                        {' · '}
                        {humanize(payment.method)}
                        {payment.card && ` ···· ${payment.card.last4}`}
                        {' · '}
                        {formatDateTime(payment.createdAt)}
                      </p>
                      {refundTotal > 0 && (
                        <p className="tnum mt-0.5 text-xs text-critical">
                          {money(refundTotal)} refunded — {payment.refunds[0]?.reason}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      {booking && (
                        <Link
                          href={`/bookings/${booking.id}`}
                          className="tnum text-xs font-medium text-brand-700 hover:underline dark:text-brand-300"
                        >
                          {booking.code}
                        </Link>
                      )}
                      <p className="tnum text-[11px] text-ink-subtle">
                        net {money(payment.netAmount)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card flush className="lg:sticky lg:top-[4.5rem] lg:self-start">
          <CardHeader title="By method" description="Last 30 days" />
          <ul className="divide-y divide-line">
            {Object.entries(byMethod)
              .sort((a, b) => b[1].amount - a[1].amount)
              .map(([method, stat]) => (
                <li key={method} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-ink">{humanize(method)}</p>
                    <p className="tnum text-xs text-ink-subtle">{count(stat.n)} charges</p>
                  </div>
                  <span className="tnum shrink-0 text-sm font-medium text-ink">
                    {money(stat.amount, { compactWhole: true })}
                  </span>
                </li>
              ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
