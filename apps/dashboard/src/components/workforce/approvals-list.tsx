'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Check, ChevronDown, X } from 'lucide-react';
import { formatRelative } from '@peek/core';
import {
  Alert,
  Badge,
  Button,
  Card,
  ChipFilter,
  EmptyState,
  useToast,
  cn,
} from '@peek/ui';
import { money, count, humanize } from '@/lib/format';
import { decideAgentTaskAction } from '@/lib/actions';

export interface ApprovalRow {
  id: string;
  agentId: string;
  agentName: string;
  agentEmoji: string;
  title: string;
  description: string;
  targetEntity: string;
  monetaryImpact: number;
  createdAt: string;
  status: string;
  proposedChange?: Record<string, unknown>;
  runSummary?: string;
}

type FilterKey = 'pending' | 'money' | 'decided' | 'all';

/**
 * The approval queue.
 *
 * Every proposal shows the exact change it would make, so approving is a
 * decision about a diff rather than an act of faith in a summary.
 */
export function ApprovalsList({ rows, agents }: { rows: ApprovalRow[]; agents: { id: string; name: string }[] }) {
  const router = useRouter();
  const toast = useToast();
  const [filter, setFilter] = React.useState<FilterKey>('pending');
  const [agentFilter, setAgentFilter] = React.useState<string>('all');
  const [decided, setDecided] = React.useState<Record<string, 'approved' | 'rejected'>>({});
  const [pending, setPending] = React.useState<Set<string>>(new Set());
  const [expanded, setExpanded] = React.useState<string | null>(null);

  const now = React.useMemo(() => new Date().toISOString(), []);
  const statusOf = (row: ApprovalRow): string => decided[row.id] ?? row.status;

  const visible = rows.filter((row) => {
    if (agentFilter !== 'all' && row.agentId !== agentFilter) return false;
    const status = statusOf(row);
    switch (filter) {
      case 'pending': return status === 'proposed';
      case 'money': return status === 'proposed' && row.monetaryImpact > 0;
      case 'decided': return status !== 'proposed';
      default: return true;
    }
  });

  const pendingCount = rows.filter((r) => statusOf(r) === 'proposed').length;
  const pendingImpact = rows
    .filter((r) => statusOf(r) === 'proposed')
    .reduce((sum, r) => sum + r.monetaryImpact, 0);

  /**
   * Approving runs the action for real, and the action re-validates against
   * current state — a proposal made this morning to fill a shift that has since
   * been covered fails here rather than quietly overwriting somebody's work.
   * So the optimistic tick is rolled back when that happens.
   */
  const decide = async (row: ApprovalRow, decision: 'approved' | 'rejected') => {
    setPending((current) => new Set(current).add(row.id));
    setDecided((current) => ({ ...current, [row.id]: decision }));

    const result = await decideAgentTaskAction(row.id, decision);

    setPending((current) => {
      const next = new Set(current);
      next.delete(row.id);
      return next;
    });

    if (!result.ok) {
      setDecided((current) => {
        const { [row.id]: _rolledBack, ...rest } = current;
        return rest;
      });
      toast.push({ title: 'Could not apply', description: result.error, tone: 'critical' });
      return;
    }

    toast.push({
      title: decision === 'approved' ? 'Approved and executed' : 'Rejected',
      description: decision === 'approved' ? (result.data?.result ?? row.title) : undefined,
      tone: decision === 'approved' ? 'positive' : 'neutral',
    });
    router.refresh();
  };

  const approveAll = async () => {
    const targets = visible.filter((row) => statusOf(row) === 'proposed');
    // Sequential rather than parallel: several of these compete for the same
    // seats and shifts, and firing them at once would let two proposals both
    // pass a capacity check that only one can satisfy.
    let applied = 0;
    let failed = 0;
    for (const row of targets) {
      const result = await decideAgentTaskAction(row.id, 'approved');
      if (result.ok) {
        applied += 1;
        setDecided((current) => ({ ...current, [row.id]: 'approved' }));
      } else {
        failed += 1;
      }
    }

    toast.push({
      title: `${applied} of ${targets.length} applied`,
      description: failed > 0 ? `${failed} could not be applied — the world moved on since they were proposed.` : undefined,
      tone: failed > 0 ? 'neutral' : 'positive',
    });
    router.refresh();
  };

  return (
    <>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <ChipFilter<FilterKey>
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'pending', label: 'Pending', count: pendingCount },
            { value: 'money', label: 'Moves money' },
            { value: 'decided', label: 'Decided' },
            { value: 'all', label: 'All', count: rows.length },
          ]}
        />
        <ChipFilter
          value={agentFilter}
          onChange={setAgentFilter}
          options={[
            { value: 'all', label: 'All agents' },
            ...agents.map((agent) => ({ value: agent.id, label: agent.name })),
          ]}
          className="sm:flex-1"
        />
        {filter === 'pending' && visible.length > 0 && (
          <Button variant="primary" onClick={approveAll} className="shrink-0">
            Approve all {visible.length}
          </Button>
        )}
      </div>

      {pendingImpact > 0 && filter === 'pending' && (
        <Alert tone="caution" className="mb-3" title={`${money(pendingImpact)} of pending monetary impact`}>
          Agents held these back because they exceed their guard rails. Nothing has been executed.
        </Alert>
      )}

      {visible.length === 0 ? (
        <Card flush>
          <EmptyState
            title="Nothing waiting on you"
            description="Every agent action is either executed or within its guard rails."
          />
        </Card>
      ) : (
        <div className="space-y-2.5">
          {visible.map((row) => {
            const status = statusOf(row);
            const settled = status !== 'proposed';
            const open = expanded === row.id;

            return (
              <Card key={row.id} flush>
                <div className="flex flex-wrap items-start gap-3 p-4 sm:p-5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-sunken text-lg">
                    {row.agentEmoji}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-ink">{row.title}</p>
                      <Badge tone="neutral" size="sm" variant="outline">{row.agentName}</Badge>
                      {row.monetaryImpact > 0 && (
                        <Badge tone="caution" size="sm">{money(row.monetaryImpact)} impact</Badge>
                      )}
                      {settled && (
                        <Badge tone={status === 'rejected' ? 'neutral' : 'positive'} size="sm">
                          {humanize(status)}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-ink-muted">{row.description}</p>
                    <p className="mt-0.5 text-xs text-ink-subtle">
                      Proposed {formatRelative(row.createdAt, now)} · affects {humanize(row.targetEntity)}
                    </p>
                  </div>

                  {!settled && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={pending.has(row.id)}
                        onClick={() => decide(row, 'approved')}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={pending.has(row.id)}
                        onClick={() => decide(row, 'rejected')}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </div>

                {(row.proposedChange || row.runSummary) && (
                  <>
                    <button
                      type="button"
                      onClick={() => setExpanded(open ? null : row.id)}
                      className="flex w-full items-center gap-1.5 border-t border-line px-4 py-2 text-left text-xs font-medium text-brand-700 transition-colors hover:bg-surface-sunken dark:text-brand-300 sm:px-5"
                    >
                      <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
                      {open ? 'Hide the change' : 'Show exactly what changes'}
                    </button>

                    {open && (
                      <div className="space-y-3 border-t border-line bg-surface-sunken/50 p-4 sm:p-5">
                        {row.runSummary && (
                          <div>
                            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                              Why the agent proposed this
                            </p>
                            <p className="text-[13px] text-ink-muted">{row.runSummary}</p>
                          </div>
                        )}
                        {row.proposedChange && (
                          <div>
                            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                              Proposed change
                            </p>
                            <dl className="space-y-1">
                              {Object.entries(row.proposedChange).map(([field, value]) => (
                                <div key={field} className="flex items-baseline justify-between gap-3 text-[13px]">
                                  <dt className="text-ink-muted">{humanize(field)}</dt>
                                  <dd className="tnum font-medium text-ink">
                                    {typeof value === 'number' && field.match(/price|amount|total|from|to/i)
                                      ? money(value)
                                      : String(value)}
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
