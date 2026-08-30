import Link from 'next/link';
import { formatDate } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  PageHeader,
  Progress,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { money, count, humanize, percent } from '@/lib/format';

export const metadata = { title: 'Memberships' };

const STATUS_TONES = {
  trialing: 'info',
  active: 'positive',
  past_due: 'caution',
  cancelled: 'neutral',
  expired: 'neutral',
} as const;

/**
 * Recurring passes.
 *
 * For a seasonal rental business, memberships are the one revenue line that
 * does not go quiet in January — so churn and MRR lead, not member count.
 */
export default function MembershipsPage() {
  const repo = getRepository();

  const plans = repo.data.membershipPlans;
  const memberships = repo.data.memberships;
  const active = memberships.filter((m) => m.status === 'active' || m.status === 'trialing');
  const pastDue = memberships.filter((m) => m.status === 'past_due');
  const cancelled = memberships.filter((m) => m.status === 'cancelled');
  const mrr = plans.reduce((sum, p) => sum + p.mrr, 0);
  const ltv = memberships.reduce((sum, m) => sum + m.lifetimeValue, 0);
  const churnRate = memberships.length > 0 ? cancelled.length / memberships.length : 0;

  return (
    <>
      <PageHeader
        title="Memberships"
        description="Recurring passes — the revenue line that keeps paying through the off-season."
      />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Active members" value={count(active.length)} />
        <StatCard label="Monthly recurring revenue" value={money(mrr, { compactWhole: true })} />
        <StatCard
          label="Past due"
          value={count(pastDue.length)}
          changeTone={pastDue.length > 0 ? 'critical' : 'positive'}
        />
        <StatCard label="Lifetime member value" value={money(ltv, { compactWhole: true })} hint={`${percent(churnRate)} churned`} />
      </StatGrid>

      <div className="mb-4 grid gap-3 lg:grid-cols-3">
        {plans.map((plan) => {
          const planMembers = memberships.filter((m) => m.planId === plan.id);
          const planActive = planMembers.filter((m) => m.status === 'active' || m.status === 'trialing');

          return (
            <Card key={plan.id} flush>
              <CardHeader
                title={plan.name}
                description={plan.description}
                action={
                  <Badge tone={plan.active ? 'positive' : 'neutral'} dot>
                    {plan.active ? 'Selling' : 'Retired'}
                  </Badge>
                }
              />
              <CardBody className="space-y-3">
                <div className="flex items-baseline gap-1.5">
                  <span className="tnum text-2xl font-semibold text-ink">{money(plan.price, { compactWhole: true })}</span>
                  <span className="text-xs text-ink-muted">
                    /{plan.billingPeriod === 'one_time' ? 'once' : plan.billingPeriod.replace('ly', '')}
                  </span>
                </div>

                <ul className="space-y-1.5">
                  {plan.benefits.map((benefit) => (
                    <li key={benefit.id} className="flex items-start gap-2 text-[13px] text-ink-muted">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-brand-500" />
                      {benefit.label}
                    </li>
                  ))}
                </ul>

                <dl className="grid grid-cols-2 gap-2 rounded-lg bg-surface-sunken p-2.5 text-center">
                  <div>
                    <dt className="text-[10px] text-ink-subtle">Members</dt>
                    <dd className="tnum text-sm font-semibold text-ink">{count(planActive.length)}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-ink-subtle">MRR</dt>
                    <dd className="tnum text-sm font-semibold text-ink">
                      {money(plan.mrr, { compactWhole: true })}
                    </dd>
                  </div>
                </dl>

                {plan.trialDays && (
                  <p className="text-xs text-ink-subtle">{plan.trialDays}-day free trial</p>
                )}
              </CardBody>
            </Card>
          );
        })}
      </div>

      <Card flush>
        <CardHeader title="Members" description={`${count(memberships.length)} all time`} />
        {memberships.length === 0 ? (
          <EmptyState title="No members yet" description="Publish a plan to start selling passes." />
        ) : (
          <ul className="divide-y divide-line">
            {[...memberships]
              .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
              .slice(0, 30)
              .map((membership) => {
                const customer = repo.index.customerById.get(membership.customerId);
                const plan = plans.find((p) => p.id === membership.planId);
                const usage = Object.entries(membership.benefitUsage);

                return (
                  <li key={membership.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 sm:px-5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-ink">
                        {customer ? (
                          <Link href={`/customers/${customer.id}`} className="hover:underline">
                            {customer.firstName} {customer.lastName}
                          </Link>
                        ) : (
                          'Guest'
                        )}
                      </p>
                      <p className="truncate text-xs text-ink-muted">
                        {plan?.name} · started {formatDate(membership.startedAt)}
                        {membership.renewsAt && ` · renews ${formatDate(membership.renewsAt)}`}
                      </p>
                    </div>

                    {usage.length > 0 && (
                      <div className="w-28 shrink-0">
                        {usage.slice(0, 1).map(([benefitId, u]) => (
                          <div key={benefitId}>
                            <Progress value={u.used} max={u.limit} />
                            <p className="tnum mt-0.5 text-right text-[10px] text-ink-subtle">
                              {u.used}/{u.limit} used
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="tnum text-sm text-ink-muted">{money(membership.lifetimeValue)}</span>
                      <Badge tone={STATUS_TONES[membership.status]} size="sm">
                        {humanize(membership.status)}
                      </Badge>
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
