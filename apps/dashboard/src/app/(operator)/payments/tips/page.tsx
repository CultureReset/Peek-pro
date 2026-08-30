import Link from 'next/link';
import { formatDate } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Alert,
  Avatar,
  Badge,
  BarList,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { money, moneyCompact, count, humanize, percent } from '@/lib/format';

export const metadata = { title: 'Tips' };

/**
 * Gratuities, and who they belong to.
 *
 * Tips are tracked separately from revenue because they are not the operator's
 * money — they pass through to staff. The distribution state is therefore the
 * important column, not the total.
 */
export default function TipsPage() {
  const repo = getRepository();

  const tips = [...repo.data.tips].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const total = tips.reduce((sum, t) => sum + t.amount, 0);
  const undistributed = tips.filter((t) => !t.distributed);
  const undistributedValue = undistributed.reduce((sum, t) => sum + t.amount, 0);

  const eligible = repo.data.bookings.filter(
    (b) => b.status === 'completed' && repo.index.productById.get(b.items[0]?.productId ?? '')?.tippingEnabled,
  );
  const tipRate = eligible.length > 0 ? tips.length / eligible.length : 0;

  // Attribution: a tip split across N guides gives each an equal share.
  const byStaff = new Map<string, number>();
  for (const tip of tips) {
    if (tip.staffIds.length === 0) continue;
    const share = Math.round(tip.amount / tip.staffIds.length);
    for (const staffId of tip.staffIds) {
      byStaff.set(staffId, (byStaff.get(staffId) ?? 0) + share);
    }
  }
  const staffRows = [...byStaff.entries()]
    .map(([staffId, amount]) => {
      const member = repo.index.staffById.get(staffId);
      return {
        key: staffId,
        label: member ? `${member.firstName} ${member.lastName}` : staffId,
        value: amount,
        share: amount / Math.max(1, total),
      };
    })
    .sort((a, b) => b.value - a.value);

  const byContext = tips.reduce<Record<string, number>>((acc, tip) => {
    acc[tip.context] = (acc[tip.context] ?? 0) + tip.amount;
    return acc;
  }, {});

  return (
    <>
      <PageHeader
        title="Tips"
        description="Gratuities collected at checkout, in the portal and after the experience."
      />
      <ModuleChrome moduleKey="payments" />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Tips collected" value={money(total, { compactWhole: true })} />
        <StatCard label="Tip rate" value={percent(tipRate)} hint="Of eligible completed bookings" />
        <StatCard
          label="Average tip"
          value={tips.length > 0 ? money(Math.round(total / tips.length)) : '—'}
        />
        <StatCard
          label="Awaiting distribution"
          value={money(undistributedValue, { compactWhole: true })}
          changeTone={undistributedValue > 0 ? 'caution' : 'positive'}
        />
      </StatGrid>

      {undistributed.length > 0 && (
        <Alert tone="caution" className="mb-4" title={`${undistributed.length} tips not yet paid out`}>
          {money(undistributedValue)} is held on behalf of staff. Distribute with the next payroll run.
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card flush>
          <CardHeader title="By staff member" description="Split evenly where several guides ran a trip" />
          <CardBody>
            {staffRows.length === 0 ? (
              <EmptyState title="No attributed tips yet" />
            ) : (
              <BarList items={staffRows} formatValue={(v) => moneyCompact(v)} />
            )}
          </CardBody>
        </Card>

        <Card flush>
          <CardHeader title="Where guests tip" description="By prompt location" />
          <CardBody>
            <BarList
              items={Object.entries(byContext)
                .map(([context, amount]) => ({
                  key: context,
                  label: humanize(context),
                  value: amount,
                  share: amount / Math.max(1, total),
                }))
                .sort((a, b) => b.value - a.value)}
              formatValue={(v) => moneyCompact(v)}
            />
            <p className="mt-3 text-xs text-ink-muted">
              Post-activity prompts consistently outperform checkout — guests tip after they have had the
              experience, not before.
            </p>
          </CardBody>
        </Card>
      </div>

      <Card flush className="mt-4">
        <CardHeader title="Recent tips" description="Newest first" />
        {tips.length === 0 ? (
          <EmptyState title="No tips yet" />
        ) : (
          <ul className="divide-y divide-line">
            {tips.slice(0, 30).map((tip) => {
              const booking = repo.getBooking(tip.bookingId);
              const staff = tip.staffIds.map((id) => repo.index.staffById.get(id)).filter(Boolean);

              return (
                <li key={tip.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="tnum text-sm font-medium text-positive">{money(tip.amount)}</span>
                      {tip.presetPercent && (
                        <Badge tone="neutral" size="sm" variant="outline">{tip.presetPercent}%</Badge>
                      )}
                      <Badge tone="neutral" size="sm">{humanize(tip.context)}</Badge>
                      {!tip.distributed && <Badge tone="caution" size="sm">Not distributed</Badge>}
                    </div>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {booking?.items[0]?.productName} · {formatDate(tip.createdAt)}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {staff.slice(0, 3).map((member) => (
                      <Avatar
                        key={member!.id}
                        name={`${member!.firstName} ${member!.lastName}`}
                        src={member!.avatarUrl}
                        size="xs"
                      />
                    ))}
                    {booking && (
                      <Link
                        href={`/bookings/${booking.id}`}
                        className="tnum ml-1 text-xs font-medium text-brand-700 hover:underline dark:text-brand-300"
                      >
                        {booking.code}
                      </Link>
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
