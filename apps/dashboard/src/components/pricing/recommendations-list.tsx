'use client';

import * as React from 'react';
import { ArrowDown, ArrowUp, Check, X } from 'lucide-react';
import { SIGNAL_LABELS } from '@peek/core';
import type { PriceDriver } from '@peek/core';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ChipFilter,
  EmptyState,
  Progress,
  useToast,
  cn,
} from '@peek/ui';
import { money, percent } from '@/lib/format';

export interface RecommendationRow {
  id: string;
  productName: string;
  sessionLabel: string;
  ratePlanName: string;
  currentPrice: number;
  recommendedPrice: number;
  deltaBps: number;
  confidence: number;
  projectedRevenueLift: number;
  status: string;
  drivers: PriceDriver[];
  soldRatio: number;
}

type FilterKey = 'pending' | 'increases' | 'decreases' | 'applied' | 'all';

/**
 * Price recommendations with their explanation.
 *
 * Each row shows *why* — the signed contribution of every driver — because an
 * operator will not hand pricing to a model they cannot interrogate. Bulk apply
 * is available, but only over the currently filtered set.
 */
export function RecommendationsList({ rows }: { rows: RecommendationRow[] }) {
  const toast = useToast();
  const [filter, setFilter] = React.useState<FilterKey>('pending');
  const [decided, setDecided] = React.useState<Record<string, 'applied' | 'dismissed'>>({});
  const [expanded, setExpanded] = React.useState<string | null>(null);

  // Local decisions win over the server status until the page is refetched.
  const statusOf = (row: RecommendationRow): string => decided[row.id] ?? row.status;

  const visible = rows.filter((row) => {
    const status = statusOf(row);
    switch (filter) {
      case 'pending': return status === 'pending';
      case 'increases': return row.deltaBps > 0 && status === 'pending';
      case 'decreases': return row.deltaBps < 0 && status === 'pending';
      case 'applied': return status === 'applied' || status === 'auto_applied';
      default: return true;
    }
  });

  const pendingCount = rows.filter((r) => statusOf(r) === 'pending').length;
  const filteredLift = visible.reduce((sum, r) => sum + r.projectedRevenueLift, 0);

  const decide = (row: RecommendationRow, decision: 'applied' | 'dismissed') => {
    setDecided((current) => ({ ...current, [row.id]: decision }));
    toast.push({
      title: decision === 'applied' ? 'Price applied' : 'Recommendation dismissed',
      description:
        decision === 'applied'
          ? `${row.productName} moved to ${money(row.recommendedPrice)}.`
          : undefined,
      tone: decision === 'applied' ? 'positive' : 'neutral',
    });
  };

  const applyAll = () => {
    const next = { ...decided };
    for (const row of visible) next[row.id] = 'applied';
    setDecided(next);
    toast.push({
      title: `${visible.length} prices applied`,
      description: `${money(filteredLift)} of projected uplift committed.`,
      tone: 'positive',
    });
  };

  return (
    <>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <ChipFilter<FilterKey>
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'pending', label: 'Pending', count: pendingCount },
            { value: 'increases', label: 'Increases' },
            { value: 'decreases', label: 'Decreases' },
            { value: 'applied', label: 'Applied' },
            { value: 'all', label: 'All', count: rows.length },
          ]}
          className="sm:flex-1"
        />
        {filter !== 'applied' && visible.length > 0 && (
          <Button variant="primary" onClick={applyAll} className="shrink-0">
            Apply {visible.length} · {money(filteredLift, { compactWhole: true })} uplift
          </Button>
        )}
      </div>

      {visible.length === 0 ? (
        <Card flush>
          <EmptyState
            title="Nothing to review"
            description="The engine has no recommendations that match this filter right now."
          />
        </Card>
      ) : (
        <div className="space-y-2.5">
          {visible.map((row) => {
            const status = statusOf(row);
            const up = row.deltaBps > 0;
            const open = expanded === row.id;
            const settled = status !== 'pending';

            return (
              <Card key={row.id} flush>
                <div className="flex flex-wrap items-start gap-3 p-4 sm:p-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-ink">{row.productName}</p>
                      <Badge tone="neutral" size="sm" variant="outline">{row.ratePlanName}</Badge>
                      {settled && (
                        <Badge tone={status === 'dismissed' ? 'neutral' : 'positive'} size="sm">
                          {status === 'auto_applied' ? 'Auto-applied' : status}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {row.sessionLabel} · {percent(row.soldRatio)} sold
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <span className="flex items-baseline gap-2">
                        <span className="tnum text-sm text-ink-subtle line-through">
                          {money(row.currentPrice)}
                        </span>
                        <span
                          className={cn(
                            'tnum inline-flex items-center gap-0.5 text-lg font-semibold',
                            up ? 'text-positive' : 'text-info',
                          )}
                        >
                          {up ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}
                          {money(row.recommendedPrice)}
                        </span>
                      </span>
                      <span className="tnum text-xs text-ink-muted">
                        {up ? '+' : ''}
                        {(row.deltaBps / 100).toFixed(1)}%
                      </span>
                      <span className="text-xs text-ink-muted">
                        {money(row.projectedRevenueLift)} projected
                      </span>
                    </div>

                    <div className="mt-2 flex items-center gap-2">
                      <span className="text-[11px] text-ink-subtle">Confidence</span>
                      <Progress
                        className="max-w-[7rem]"
                        value={row.confidence}
                        tone={row.confidence > 0.75 ? 'positive' : 'caution'}
                      />
                      <span className="tnum text-[11px] text-ink-muted">{percent(row.confidence)}</span>
                    </div>
                  </div>

                  {!settled && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button size="sm" variant="primary" onClick={() => decide(row, 'applied')}>
                        <Check className="h-3.5 w-3.5" />
                        Apply
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => decide(row, 'dismissed')}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setExpanded(open ? null : row.id)}
                  className="w-full border-t border-line px-4 py-2 text-left text-xs font-medium text-brand-700 transition-colors hover:bg-surface-sunken dark:text-brand-300 sm:px-5"
                >
                  {open ? 'Hide' : 'Why this price?'}
                </button>

                {open && (
                  <ul className="space-y-2 border-t border-line bg-surface-sunken/50 p-4 sm:p-5">
                    {row.drivers.map((driver) => {
                      const positive = driver.contributionBps > 0;
                      const magnitude = Math.min(
                        1,
                        Math.abs(driver.contributionBps) /
                          Math.max(...row.drivers.map((d) => Math.abs(d.contributionBps)), 1),
                      );
                      return (
                        <li key={driver.kind}>
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="text-[13px] text-ink">
                              {SIGNAL_LABELS[driver.kind]}
                              <span className="ml-1.5 text-ink-subtle">— {driver.label}</span>
                            </span>
                            <span
                              className={cn(
                                'tnum shrink-0 text-xs font-medium',
                                positive ? 'text-positive' : 'text-info',
                              )}
                            >
                              {positive ? '+' : ''}
                              {(driver.contributionBps / 100).toFixed(2)}%
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-2">
                            {/* Bars grow from the centre so direction reads instantly. */}
                            <div className="relative h-1.5 flex-1 rounded-full bg-surface ring-1 ring-inset ring-line">
                              <div
                                className={cn(
                                  'absolute inset-y-0 rounded-full',
                                  positive ? 'left-1/2 bg-positive' : 'right-1/2 bg-info',
                                )}
                                style={{ width: `${magnitude * 50}%` }}
                              />
                              <div className="absolute inset-y-0 left-1/2 w-px bg-line-strong" />
                            </div>
                          </div>
                          <p className="mt-0.5 text-[11px] text-ink-subtle">{driver.detail}</p>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
