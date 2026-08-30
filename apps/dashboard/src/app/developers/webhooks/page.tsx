import { formatRelative } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Alert,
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
import { ModuleChrome } from '@/components/common/module-chrome';
import { count, percent } from '@/lib/format';

export const metadata = { title: 'Webhooks' };

const STATUS_TONES = { active: 'positive', paused: 'neutral', failing: 'critical' } as const;

/**
 * Webhook endpoints and their delivery health.
 *
 * A failing endpoint is a silent data-loss bug in someone else's system, so
 * failure counts and the last error are given as much room as the URL.
 */
export default function WebhooksPage() {
  const repo = getRepository();
  const now = new Date().toISOString();

  const webhooks = repo.data.webhooks;
  const failing = webhooks.filter((w) => w.status === 'failing');
  const deliveries24h = webhooks.reduce((sum, w) => sum + w.successCount24h + w.failureCount24h, 0);
  const failures24h = webhooks.reduce((sum, w) => sum + w.failureCount24h, 0);

  return (
    <>
      <PageHeader
        title="Webhooks"
        description="Push events into your own systems, with delivery health per endpoint."
      />
      <ModuleChrome moduleKey="developers" badges={{ webhooks: failing.length }} />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Endpoints" value={count(webhooks.length)} />
        <StatCard label="Deliveries · 24h" value={count(deliveries24h)} />
        <StatCard
          label="Failures · 24h"
          value={count(failures24h)}
          changeTone={failures24h > 0 ? 'critical' : 'positive'}
        />
        <StatCard
          label="Delivery rate"
          value={deliveries24h > 0 ? percent((deliveries24h - failures24h) / deliveries24h, 2) : '—'}
        />
      </StatGrid>

      {failing.length > 0 && (
        <Alert tone="critical" className="mb-4" title={`${failing.length} endpoint is failing`}>
          Events are being retried with backoff and dropped after the retry budget is exhausted. Whatever depends
          on this endpoint is quietly falling out of sync.
        </Alert>
      )}

      {webhooks.length === 0 ? (
        <Card flush>
          <EmptyState title="No webhook endpoints" description="Add one to receive events in your own system." />
        </Card>
      ) : (
        <div className="space-y-3">
          {webhooks.map((webhook) => {
            const total = webhook.successCount24h + webhook.failureCount24h;
            const successRate = total > 0 ? webhook.successCount24h / total : 1;

            return (
              <Card key={webhook.id} flush>
                <CardHeader
                  title={<code className="text-[13px] font-normal">{webhook.url}</code>}
                  description={webhook.description}
                  action={
                    <Badge tone={STATUS_TONES[webhook.status]} dot>
                      {webhook.status}
                    </Badge>
                  }
                />
                <CardBody className="space-y-3">
                  <div>
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                      Subscribed events
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {webhook.events.map((event) => (
                        <code
                          key={event}
                          className="rounded bg-surface-sunken px-1.5 py-0.5 text-[11px] text-ink-muted"
                        >
                          {event}
                        </code>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 flex items-baseline justify-between text-xs">
                      <span className="text-ink-muted">Delivery success · 24h</span>
                      <span className="tnum text-ink">{percent(successRate, 1)}</span>
                    </div>
                    <Progress
                      value={successRate}
                      tone={successRate > 0.99 ? 'positive' : successRate > 0.9 ? 'caution' : 'critical'}
                    />
                    <p className="tnum mt-1 text-[11px] text-ink-subtle">
                      {count(webhook.successCount24h)} delivered · {count(webhook.failureCount24h)} failed
                      {webhook.lastDeliveryAt && ` · last ${formatRelative(webhook.lastDeliveryAt, now)}`}
                    </p>
                  </div>

                  {webhook.lastFailureReason && (
                    <p className="rounded-lg bg-critical/10 px-2.5 py-2 text-xs text-critical">
                      Last failure: {webhook.lastFailureReason}
                    </p>
                  )}

                  <p className="text-[11px] text-ink-subtle">
                    Signed with <code className="text-ink-muted">{webhook.secretPrefix}···</code> — verify the
                    signature header before trusting a payload.
                  </p>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
