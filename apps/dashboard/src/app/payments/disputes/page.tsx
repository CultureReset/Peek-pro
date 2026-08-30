import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { formatDate, formatRelative } from '@peek/core';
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
import { money, count, humanize } from '@/lib/format';

export const metadata = { title: 'Disputes' };

/**
 * Chargebacks.
 *
 * Every dispute has a hard evidence deadline, so time remaining is the primary
 * sort — an unanswered dispute is an automatic loss regardless of merit.
 */
export default function DisputesPage() {
  const repo = getRepository();
  const now = new Date().toISOString();

  const disputed = repo.data.payments
    .filter((p) => p.dispute || p.state === 'disputed')
    .sort((a, b) => (a.dispute?.dueBy ?? '').localeCompare(b.dispute?.dueBy ?? ''));

  const open = disputed.filter((p) => p.dispute && ['needs_response', 'under_review'].includes(p.dispute.status));
  const atRisk = open.reduce((sum, p) => sum + (p.dispute?.amount ?? p.amount), 0);
  const won = disputed.filter((p) => p.dispute?.status === 'won').length;
  const lost = disputed.filter((p) => p.dispute?.status === 'lost').length;

  return (
    <>
      <PageHeader
        title="Disputes"
        description="Chargebacks, their deadlines, and the evidence you have submitted."
      />
      <ModuleChrome moduleKey="payments" badges={{ disputes: open.length }} />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Open disputes" value={count(open.length)} icon={<ShieldAlert className="h-4 w-4" />} />
        <StatCard label="Amount at risk" value={money(atRisk, { compactWhole: true })} />
        <StatCard label="Won" value={count(won)} />
        <StatCard label="Lost" value={count(lost)} />
      </StatGrid>

      {open.length > 0 && (
        <Alert tone="critical" className="mb-4" title="Deadlines are hard">
          A dispute with no evidence submitted by its deadline is lost automatically, whatever the merits. Attach
          the booking record, the signed waiver and the check-in timestamp — that combination wins most
          &ldquo;service not provided&rdquo; claims.
        </Alert>
      )}

      <Card flush>
        <CardHeader title="All disputes" description="Soonest deadline first" />
        {disputed.length === 0 ? (
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" />}
            title="No disputes"
            description="Nothing has been charged back."
          />
        ) : (
          <ul className="divide-y divide-line">
            {disputed.map((payment) => {
              const dispute = payment.dispute;
              const booking = payment.bookingId ? repo.getBooking(payment.bookingId) : undefined;
              const customer = payment.customerId ? repo.index.customerById.get(payment.customerId) : undefined;
              const urgent = dispute?.status === 'needs_response';

              return (
                <li key={payment.id} className="px-4 py-3 sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="tnum text-sm font-medium text-ink">
                          {money(dispute?.amount ?? payment.amount)}
                        </span>
                        <Badge
                          tone={
                            dispute?.status === 'won'
                              ? 'positive'
                              : dispute?.status === 'lost'
                                ? 'critical'
                                : urgent
                                  ? 'critical'
                                  : 'caution'
                          }
                        >
                          {humanize(dispute?.status ?? 'disputed')}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-sm text-ink-muted">
                        {dispute?.reason ?? 'Reason not supplied by the processor'}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-subtle">
                        {customer ? `${customer.firstName} ${customer.lastName}` : 'Guest'}
                        {dispute && ` · opened ${formatDate(dispute.openedAt)}`}
                        {booking && (
                          <>
                            {' · '}
                            <Link href={`/bookings/${booking.id}`} className="hover:underline">
                              {booking.code}
                            </Link>
                          </>
                        )}
                      </p>
                    </div>

                    {dispute && (
                      <div className="shrink-0 text-right">
                        <p className={urgent ? 'text-xs font-medium text-critical' : 'text-xs text-ink-muted'}>
                          Evidence due {formatRelative(dispute.dueBy, now)}
                        </p>
                        <p className="text-[11px] text-ink-subtle">
                          {dispute.evidenceSubmittedAt
                            ? `Submitted ${formatDate(dispute.evidenceSubmittedAt)}`
                            : 'Not submitted'}
                        </p>
                      </div>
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
