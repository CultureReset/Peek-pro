import { formatDate } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Badge,
  BarChart,
  Card,
  CardBody,
  CardHeader,
  DataRow,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { money, moneyCompact, count } from '@/lib/format';

export const metadata = { title: 'Payouts' };

const STATUS_TONES = { pending: 'caution', in_transit: 'info', paid: 'positive', failed: 'critical' } as const;

/**
 * Settlements to the operator's bank account.
 *
 * The reconciliation breakdown is the whole point: gross, less refunds, less
 * processor fees, less chargebacks, equals what actually lands. Tips are called
 * out separately because they pass through to staff.
 */
export default function PayoutsPage() {
  const repo = getRepository();

  const payouts = [...repo.data.payouts].sort((a, b) => b.periodEnd.localeCompare(a.periodEnd));
  const paid = payouts.filter((p) => p.status === 'paid');
  const inFlight = payouts.filter((p) => p.status !== 'paid');
  const inFlightValue = inFlight.reduce((sum, p) => sum + p.amount, 0);
  const paid90d = paid.slice(0, 12).reduce((sum, p) => sum + p.net, 0);
  const totalFees = payouts.reduce((sum, p) => sum + p.processorFees, 0);
  const totalGross = payouts.reduce((sum, p) => sum + p.grossSales, 0);

  const chartData = [...payouts]
    .reverse()
    .map((payout) => ({ label: payout.periodEnd.slice(5), value: payout.net }));

  return (
    <>
      <PageHeader
        title="Payouts"
        description="What settles into your bank account, and exactly how it was calculated."
      />
      <ModuleChrome moduleKey="payments" />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="In transit" value={money(inFlightValue, { compactWhole: true })} hint={`${count(inFlight.length)} payouts`} />
        <StatCard label="Settled · 12 weeks" value={money(paid90d, { compactWhole: true })} />
        <StatCard
          label="Effective fee rate"
          value={totalGross > 0 ? `${((totalFees / totalGross) * 100).toFixed(2)}%` : '—'}
        />
        <StatCard label="Next arrival" value={payouts[0] ? formatDate(payouts[0].arrivalDate) : '—'} />
      </StatGrid>

      <Card flush className="mb-4">
        <CardHeader title="Weekly net settlement" description="Last twelve trading weeks" />
        <CardBody>
          <BarChart data={chartData} height={180} formatValue={(v) => moneyCompact(v)} />
        </CardBody>
      </Card>

      <div className="space-y-3">
        {payouts.map((payout) => (
          <Card key={payout.id} flush>
            <CardHeader
              title={`${formatDate(payout.periodStart)} – ${formatDate(payout.periodEnd)}`}
              description={`Arrives ${formatDate(payout.arrivalDate)}${payout.bankLast4 ? ` · account ···· ${payout.bankLast4}` : ''}`}
              action={
                <div className="flex items-center gap-2">
                  <span className="tnum text-base font-semibold text-ink">{money(payout.net)}</span>
                  <Badge tone={STATUS_TONES[payout.status]} dot>
                    {payout.status.replace('_', ' ')}
                  </Badge>
                </div>
              }
            />
            <CardBody>
              <dl className="grid gap-x-8 sm:grid-cols-2">
                <div>
                  <DataRow label="Gross sales" value={money(payout.grossSales)} mono />
                  <DataRow label="Refunds" value={`−${money(payout.refunds)}`} mono />
                  <DataRow label="Processor fees" value={`−${money(payout.processorFees)}`} mono />
                </div>
                <div>
                  <DataRow label="Chargebacks" value={payout.chargebacks > 0 ? `−${money(payout.chargebacks)}` : '—'} mono />
                  <DataRow label="Tips (passed to staff)" value={money(payout.tips)} mono />
                  <div className="mt-1 border-t border-line pt-1.5">
                    <DataRow
                      label={<span className="font-medium text-ink">Net settlement</span>}
                      value={<span className="font-semibold">{money(payout.net)}</span>}
                      mono
                    />
                  </div>
                </div>
              </dl>
            </CardBody>
          </Card>
        ))}
      </div>
    </>
  );
}
