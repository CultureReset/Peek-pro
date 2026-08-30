import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import { formatRelative, SIGNAL_DESCRIPTIONS, SIGNAL_LABELS } from '@peek/core';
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
import { money, count, percent } from '@/lib/format';

export const metadata = { title: 'Dynamic pricing' };

/**
 * AI Dynamic Pricing configuration.
 *
 * The guard rails are the headline, not the model: an operator needs to see
 * immediately that prices cannot leave the band they set, and that anything
 * inside the freeze window is untouchable.
 */
export default function DynamicPricingPage() {
  const repo = getRepository();
  const now = new Date().toISOString();

  const configs = repo.data.dynamicPricingConfigs;
  const recommendations = repo.data.priceRecommendations;
  const pending = recommendations.filter((r) => r.status === 'pending');
  const applied = recommendations.filter((r) => r.status === 'applied' || r.status === 'auto_applied');
  const projectedLift = pending.reduce((sum, r) => sum + r.projectedRevenueLift, 0);
  const capturedLift = applied.reduce((sum, r) => sum + r.projectedRevenueLift, 0);

  return (
    <>
      <PageHeader
        title="Dynamic pricing"
        description="Prices that move with demand, weather and lead time — inside the limits you set."
      />
      <ModuleChrome moduleKey="pricing" badges={{ recommendations: pending.length }} />

      <StatGrid columns={4} className="mb-4">
        <StatCard
          label="Products enabled"
          value={count(configs.filter((c) => c.enabled).length)}
          icon={<Sparkles className="h-4 w-4" />}
        />
        <StatCard label="Recommendations pending" value={count(pending.length)} />
        <StatCard label="Projected uplift" value={money(projectedLift, { compactWhole: true })} />
        <StatCard label="Captured uplift" value={money(capturedLift, { compactWhole: true })} />
      </StatGrid>

      <Alert tone="info" className="mb-4" title="How the guard rails work">
        Every recommendation is clamped to the floor and ceiling you set as a percentage of list price, rounded to
        your chosen increment, and never applied inside the freeze window before departure. Nothing the model
        suggests can escape that band.
      </Alert>

      {configs.length === 0 ? (
        <Card flush>
          <EmptyState
            title="Dynamic pricing is not enabled on any product"
            description="Turn it on from a product's settings to start receiving recommendations."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {configs.map((config) => {
            const product = repo.index.productById.get(config.productId);
            const productRecs = recommendations.filter((r) => r.productId === config.productId);
            const enabledSignals = config.signals.filter((s) => s.enabled);
            const weightSum = enabledSignals.reduce((sum, s) => sum + s.weight, 0);

            return (
              <Card key={config.id} flush>
                <CardHeader
                  title={
                    <Link href={`/catalog/${config.productId}`} className="hover:underline">
                      {product?.name ?? config.productId}
                    </Link>
                  }
                  description={`Last run ${config.lastRunAt ? formatRelative(config.lastRunAt, now) : 'never'} · ${count(productRecs.length)} recommendations`}
                  action={
                    <div className="flex items-center gap-1.5">
                      {config.autoApply && <Badge tone="purple">Auto-applies</Badge>}
                      <Badge tone={config.enabled ? 'positive' : 'neutral'} dot>
                        {config.enabled ? 'Enabled' : 'Off'}
                      </Badge>
                    </div>
                  }
                />
                <CardBody className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                      Guard rails
                    </p>

                    {/* Visual band: floor → list → ceiling. */}
                    <div className="relative mb-3 h-9 rounded-lg bg-surface-sunken ring-1 ring-inset ring-line">
                      <div
                        className="absolute inset-y-0 rounded-lg bg-brand-500/15"
                        style={{
                          left: `${((config.floorBps - 5000) / 10000) * 100}%`,
                          right: `${100 - ((config.ceilingBps - 5000) / 10000) * 100}%`,
                        }}
                      />
                      <div
                        className="absolute inset-y-1 w-0.5 rounded bg-ink"
                        style={{ left: `${((10000 - 5000) / 10000) * 100}%` }}
                        title="List price"
                      />
                      <div className="absolute inset-0 flex items-center justify-between px-2 text-[10px] font-medium text-ink-muted">
                        <span>{config.floorBps / 100}%</span>
                        <span className="text-ink">list</span>
                        <span>{config.ceilingBps / 100}%</span>
                      </div>
                    </div>

                    <dl className="space-y-1.5 text-xs">
                      <div className="flex justify-between">
                        <dt className="text-ink-muted">Aggressiveness</dt>
                        <dd className="tnum font-medium text-ink">{percent(config.aggressiveness)}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-ink-muted">Freeze window</dt>
                        <dd className="tnum font-medium text-ink">{config.freezeWithinHours}h before start</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-ink-muted">Rounding</dt>
                        <dd className="tnum font-medium text-ink">
                          nearest {money(config.roundToCents, { compactWhole: true })}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-ink-muted">Application</dt>
                        <dd className="font-medium text-ink">
                          {config.autoApply ? 'Automatic' : 'Requires approval'}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                      Signals and their influence
                    </p>
                    <ul className="space-y-2">
                      {config.signals.map((signal) => (
                        <li key={signal.kind}>
                          <div className="flex items-baseline justify-between gap-3">
                            <span
                              className={
                                'text-[13px] ' + (signal.enabled ? 'text-ink' : 'text-ink-subtle line-through')
                              }
                            >
                              {SIGNAL_LABELS[signal.kind]}
                            </span>
                            <span className="tnum shrink-0 text-[11px] text-ink-subtle">
                              {signal.enabled && weightSum > 0
                                ? percent(signal.weight / weightSum)
                                : 'off'}
                            </span>
                          </div>
                          {signal.enabled && (
                            <>
                              <Progress
                                className="mt-1"
                                value={weightSum > 0 ? signal.weight / weightSum : 0}
                              />
                              <p className="mt-0.5 text-[11px] text-ink-subtle">
                                {SIGNAL_DESCRIPTIONS[signal.kind]}
                              </p>
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
