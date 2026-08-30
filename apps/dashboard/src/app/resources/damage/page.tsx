import Link from 'next/link';
import { formatDateShort } from '@peek/core';
import { getRepository } from '@peek/data';
import { Alert, Badge, Card, CardHeader, EmptyState, PageHeader, StatCard, StatGrid } from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { money, count, humanize, percent } from '@/lib/format';

export const metadata = { title: 'Damage reports' };

const SEVERITY_TONES = { minor: 'caution', moderate: 'critical', severe: 'critical' } as const;
const STATUS_TONES = { open: 'caution', charged: 'positive', waived: 'neutral', resolved: 'positive' } as const;

/**
 * Damage recorded against rentals, and what was recovered from the deposit.
 *
 * The recovery rate is the number that matters: it tells an operator whether
 * their deposit policy is actually doing its job or just annoying guests.
 */
export default function DamagePage() {
  const repo = getRepository();

  const reports = [...repo.data.damageReports].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const open = reports.filter((r) => r.status === 'open');
  const estimated = reports.reduce((sum, r) => sum + r.estimatedCost, 0);
  const charged = reports.reduce((sum, r) => sum + r.chargedAmount, 0);
  const recoveryRate = estimated > 0 ? charged / estimated : 0;

  return (
    <>
      <PageHeader
        title="Damage reports"
        description="What came back broken, what it cost, and how much you recovered."
      />
      <ModuleChrome moduleKey="resources" badges={{ damage: open.length }} />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Open reports" value={count(open.length)} />
        <StatCard label="Estimated cost" value={money(estimated, { compactWhole: true })} />
        <StatCard label="Recovered from deposits" value={money(charged, { compactWhole: true })} />
        <StatCard
          label="Recovery rate"
          value={percent(recoveryRate)}
          hint={recoveryRate < 0.5 ? 'Below half — worth reviewing deposit amounts' : 'Deposits are covering damage'}
        />
      </StatGrid>

      {recoveryRate < 0.5 && reports.length > 5 && (
        <Alert tone="caution" className="mb-4" title="Deposits are not covering damage">
          You are recovering {percent(recoveryRate)} of estimated damage cost. Raising holds on the highest-risk
          products, or charging the damage waiver by default, would close the gap.
        </Alert>
      )}

      <Card flush>
        <CardHeader title="All reports" description="Newest first" />
        {reports.length === 0 ? (
          <EmptyState title="No damage reported" description="Everything has come back in one piece." />
        ) : (
          <ul className="divide-y divide-line">
            {reports.map((report) => {
              const resource = repo.index.resourceById.get(report.resourceId);
              const booking = repo.getBooking(report.bookingId);
              return (
                <li key={report.id} className="px-4 py-3 sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="tnum text-sm font-medium text-ink">{resource?.code}</span>
                        <Badge tone={SEVERITY_TONES[report.severity]} size="sm">{humanize(report.severity)}</Badge>
                        <Badge tone={STATUS_TONES[report.status]} size="sm">{humanize(report.status)}</Badge>
                        {report.chargedToDeposit && <Badge tone="info" size="sm">From deposit</Badge>}
                      </div>
                      <p className="mt-1 text-sm text-ink-muted">{report.description}</p>
                      <p className="mt-0.5 text-xs text-ink-subtle">
                        {formatDateShort(report.createdAt)}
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
                    <div className="shrink-0 text-right">
                      <p className="tnum text-sm font-medium text-ink">{money(report.estimatedCost)}</p>
                      <p className="tnum text-xs text-ink-subtle">
                        {report.chargedAmount > 0 ? `${money(report.chargedAmount)} charged` : 'Not charged'}
                      </p>
                    </div>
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
