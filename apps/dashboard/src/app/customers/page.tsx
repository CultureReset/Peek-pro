import { getRepository } from '@peek/data';
import { PageHeader, StatCard, StatGrid } from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { CustomersExplorer, type CustomerRow } from '@/components/customers/customers-explorer';
import { money, count, percent } from '@/lib/format';

export const metadata = { title: 'Customers' };

/**
 * The guest book.
 *
 * Repeat rate is the headline metric rather than raw count: for a rental
 * business, whether people come back is the difference between paid
 * acquisition being a cost and being an investment.
 */
export default function CustomersPage() {
  const repo = getRepository();

  const planByMembership = new Map(
    repo.data.memberships.map((membership) => [
      membership.id,
      repo.data.membershipPlans.find((p) => p.id === membership.planId)?.name,
    ]),
  );

  const rows: CustomerRow[] = repo.data.customers.map((customer) => ({
    ...customer,
    membershipPlanName: customer.membershipId ? planByMembership.get(customer.membershipId) : undefined,
  }));

  const withBookings = rows.filter((r) => r.stats.bookingCount > 0);
  const repeat = rows.filter((r) => r.stats.bookingCount >= 2);
  const totalLtv = rows.reduce((sum, r) => sum + r.stats.lifetimeValue, 0);
  const averageLtv = withBookings.length > 0 ? Math.round(totalLtv / withBookings.length) : 0;

  return (
    <>
      <PageHeader
        title="Customers"
        description="Everyone who has booked, what they are worth, and how to reach them."
      />
      <ModuleChrome
        moduleKey="customers"
        badges={{
          segments: repo.data.segments.length,
          reviews: repo.data.reviews.filter((r) => !r.respondedAt && r.rating <= 3).length,
        }}
      />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Guests" value={count(rows.length)} />
        <StatCard
          label="Repeat rate"
          value={withBookings.length > 0 ? percent(repeat.length / withBookings.length) : '—'}
          hint={`${count(repeat.length)} have booked more than once`}
        />
        <StatCard label="Average lifetime value" value={money(averageLtv)} />
        <StatCard label="Total lifetime value" value={money(totalLtv, { compactWhole: true })} />
      </StatGrid>

      <CustomersExplorer rows={rows} />
    </>
  );
}
