import Link from 'next/link';
import { formatDate } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Progress,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { money, count, humanize, percent } from '@/lib/format';

export const metadata = { title: 'Gift cards & credit' };

const GIFT_TONES: Record<string, 'positive' | 'caution' | 'neutral' | 'critical'> = {
  issued: 'caution',
  delivered: 'caution',
  active: 'positive',
  depleted: 'neutral',
  expired: 'neutral',
  void: 'critical',
};

/**
 * Gift cards and store credit — the two forms of outstanding liability that are
 * not on the payments ledger.
 *
 * Redemption rate matters both ways: unredeemed value is deferred revenue, but
 * it is also a promise you still owe.
 */
export default function GiftCardsPage() {
  const repo = getRepository();

  const giftCards = [...repo.data.giftCards].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const credits = [...repo.data.storeCredits].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const giftIssued = giftCards.reduce((sum, g) => sum + g.initialAmount, 0);
  const giftOutstanding = giftCards.reduce((sum, g) => sum + g.remainingAmount, 0);
  const creditOutstanding = credits
    .filter((c) => c.status === 'active')
    .reduce((sum, c) => sum + c.remainingAmount, 0);
  const creditIssued = credits.reduce((sum, c) => sum + c.originalAmount, 0);
  const redemptionRate = giftIssued > 0 ? 1 - giftOutstanding / giftIssued : 0;

  return (
    <>
      <PageHeader
        title="Gift cards & store credit"
        description="Outstanding balances you owe, and how much of it comes back through the door."
      />
      <ModuleChrome moduleKey="payments" />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Gift cards issued" value={money(giftIssued, { compactWhole: true })} hint={`${count(giftCards.length)} cards`} />
        <StatCard label="Gift card liability" value={money(giftOutstanding, { compactWhole: true })} />
        <StatCard label="Gift redemption rate" value={percent(redemptionRate)} />
        <StatCard
          label="Store credit outstanding"
          value={money(creditOutstanding, { compactWhole: true })}
          hint={`${money(creditIssued, { compactWhole: true })} issued all time`}
        />
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card flush>
          <CardHeader title="Gift cards" description={`${count(giftCards.length)} issued`} />
          {giftCards.length === 0 ? (
            <EmptyState title="No gift cards" />
          ) : (
            <ul className="divide-y divide-line">
              {giftCards.slice(0, 25).map((card) => {
                const used = card.initialAmount - card.remainingAmount;
                return (
                  <li key={card.id} className="px-4 py-3 sm:px-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <code className="tnum rounded bg-surface-sunken px-1.5 py-0.5 text-xs text-ink">
                            {card.code}
                          </code>
                          <Badge tone={GIFT_TONES[card.status]} size="sm">{humanize(card.status)}</Badge>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-ink-muted">
                          {card.recipientName ?? 'Unassigned'}
                          {card.expiresAt && ` · expires ${formatDate(card.expiresAt)}`}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="tnum text-sm font-medium text-ink">{money(card.remainingAmount)}</p>
                        <p className="tnum text-[11px] text-ink-subtle">of {money(card.initialAmount)}</p>
                      </div>
                    </div>
                    {card.initialAmount > 0 && (
                      <Progress className="mt-2" value={used} max={card.initialAmount} tone="positive" />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card flush>
          <CardHeader
            title="Store credit"
            description="Issued in place of cash refunds — redemption is materially higher"
          />
          {credits.length === 0 ? (
            <EmptyState title="No store credit issued" />
          ) : (
            <ul className="divide-y divide-line">
              {credits.slice(0, 25).map((credit) => {
                const customer = repo.index.customerById.get(credit.customerId);
                return (
                  <li key={credit.id} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
                    <div className="min-w-0">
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
                        {credit.reason}
                        {credit.expiresAt && ` · expires ${formatDate(credit.expiresAt)}`}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="tnum text-sm font-medium text-ink">{money(credit.remainingAmount)}</span>
                      <Badge tone={credit.status === 'active' ? 'positive' : 'neutral'} size="sm">
                        {humanize(credit.status)}
                      </Badge>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
