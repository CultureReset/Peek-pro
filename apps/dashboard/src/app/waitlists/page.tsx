import { formatDateShort, formatRelative, formatTime } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { money, count, humanize, percent } from '@/lib/format';

export const metadata = { title: 'Waitlists' };

const STATUS_TONES = {
  waiting: 'info',
  offered: 'caution',
  converted: 'positive',
  expired: 'neutral',
  declined: 'neutral',
  cancelled: 'neutral',
} as const;

/**
 * Automated waitlists.
 *
 * When a seat frees up the offer goes out in waves of `batchSize`, first to
 * claim wins, and rolls to the next wave when the window expires. That is what
 * turns a cancellation from lost revenue into resold revenue.
 */
export default function WaitlistsPage() {
  const repo = getRepository();
  const now = new Date().toISOString();

  const entries = [...repo.data.waitlistEntries].sort((a, b) => {
    const sessionA = repo.data.sessions.find((s) => s.id === a.sessionId)?.startAt ?? '';
    const sessionB = repo.data.sessions.find((s) => s.id === b.sessionId)?.startAt ?? '';
    return sessionA.localeCompare(sessionB) || a.position - b.position;
  });

  const waiting = entries.filter((e) => e.status === 'waiting');
  const offered = entries.filter((e) => e.status === 'offered');
  const converted = entries.filter((e) => e.status === 'converted');
  const conversionRate = entries.length > 0 ? converted.length / entries.length : 0;

  // Estimate recovered value using the product's cheapest rate plan.
  const recoveredValue = converted.reduce((sum, entry) => {
    const plan = repo.data.ratePlans.find((p) => p.productId === entry.productId && p.active);
    return sum + (plan?.basePrice ?? 0) * entry.partySize;
  }, 0);

  const bySession = new Map<string, typeof entries>();
  for (const entry of entries) {
    const key = entry.sessionId ?? `flex-${entry.productId}`;
    const list = bySession.get(key) ?? [];
    list.push(entry);
    bySession.set(key, list);
  }

  return (
    <>
      <PageHeader
        title="Waitlists"
        description="Queues on sold-out departures, worked automatically the moment a seat frees up."
      />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Waiting" value={count(waiting.length)} />
        <StatCard
          label="Offers open"
          value={count(offered.length)}
          changeTone={offered.length > 0 ? 'caution' : 'neutral'}
        />
        <StatCard label="Converted" value={count(converted.length)} hint={percent(conversionRate)} />
        <StatCard label="Revenue recovered" value={money(recoveredValue, { compactWhole: true })} />
      </StatGrid>

      {offered.length > 0 && (
        <Alert tone="caution" className="mb-4" title={`${offered.length} offers are live right now`}>
          Each offer holds the seat for the configured window. If nobody claims it, the next wave goes out
          automatically — no one has to watch this page.
        </Alert>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {repo.data.waitlistConfigs.map((config) => {
          const product = repo.index.productById.get(config.productId);
          const productEntries = entries.filter((e) => e.productId === config.productId);
          const productConverted = productEntries.filter((e) => e.status === 'converted').length;

          return (
            <Card key={config.id} flush>
              <CardBody>
                <div className="flex items-start justify-between gap-2">
                  <p className="truncate text-sm font-medium text-ink">{product?.name}</p>
                  <Badge tone={config.enabled ? 'positive' : 'neutral'} dot>
                    {config.enabled ? 'On' : 'Off'}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  Offers {config.batchSize} at a time · {config.offerWindowMinutes} min to claim
                  {config.autoOfferOnCancellation && ' · auto-offers on cancellation'}
                </p>
                <dl className="mt-2.5 grid grid-cols-2 gap-2 rounded-lg bg-surface-sunken p-2.5 text-center">
                  <div>
                    <dt className="text-[10px] text-ink-subtle">On the list</dt>
                    <dd className="tnum text-sm font-semibold text-ink">{count(productEntries.length)}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-ink-subtle">Converted</dt>
                    <dd className="tnum text-sm font-semibold text-positive">{count(productConverted)}</dd>
                  </div>
                </dl>
              </CardBody>
            </Card>
          );
        })}
      </div>

      {entries.length === 0 ? (
        <Card flush>
          <EmptyState
            title="No one is waiting"
            description="Waitlists appear here as soon as a departure sells out."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {[...bySession.entries()].slice(0, 12).map(([sessionKey, sessionEntries]) => {
            const session = repo.data.sessions.find((s) => s.id === sessionKey);
            const product = repo.index.productById.get(sessionEntries[0].productId);

            return (
              <Card key={sessionKey} flush>
                <CardHeader
                  title={product?.name ?? 'Product'}
                  description={
                    session
                      ? `${formatDateShort(session.startAt)} at ${formatTime(session.startAt)} · ${session.booked}/${session.capacity} sold`
                      : 'Flexible dates'
                  }
                  action={<Badge tone="info">{count(sessionEntries.length)} in queue</Badge>}
                />
                <ul className="divide-y divide-line">
                  {sessionEntries.map((entry) => (
                    <li key={entry.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                      <span className="tnum flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-[11px] font-semibold text-ink-muted">
                        {entry.position}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-ink">
                          {entry.firstName} {entry.lastName}
                          <span className="ml-2 text-xs text-ink-subtle">
                            {entry.partySize} {entry.partySize === 1 ? 'guest' : 'guests'}
                          </span>
                        </p>
                        <p className="truncate text-xs text-ink-muted">
                          {entry.email}
                          {entry.notifyBy.length > 0 && ` · notify by ${entry.notifyBy.join(' + ')}`}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <Badge tone={STATUS_TONES[entry.status]} size="sm">
                          {humanize(entry.status)}
                        </Badge>
                        {entry.offerExpiresAt && entry.status === 'offered' && (
                          <p className="mt-0.5 text-[11px] text-caution">
                            expires {formatRelative(entry.offerExpiresAt, now)}
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
