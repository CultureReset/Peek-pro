import { formatDateTime, formatRelative } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  PageHeader,
  StatCard,
  StatGrid,
  Timeline,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { count, humanize, percent } from '@/lib/format';

export const metadata = { title: 'Agent runs' };

const STATUS_TONES = {
  running: 'info',
  succeeded: 'positive',
  failed: 'critical',
  awaiting_approval: 'caution',
  cancelled: 'neutral',
} as const;

const STEP_TONES = {
  thought: 'neutral',
  tool_call: 'brand',
  tool_result: 'info',
  decision: 'positive',
  error: 'critical',
} as const;

/**
 * Run history with the full reasoning trace.
 *
 * Every tool call an agent made is recorded, which is what makes the system
 * auditable — "why did it do that" always has an answer that does not require
 * trusting a summary.
 */
export default function AgentRunsPage() {
  const repo = getRepository();
  const now = new Date().toISOString();

  const runs = [...repo.data.agentRuns].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const succeeded = runs.filter((r) => r.status === 'succeeded').length;
  const failed = runs.filter((r) => r.status === 'failed').length;
  const totalTokens = runs.reduce((sum, r) => sum + (r.tokensUsed ?? 0), 0);
  const averageDuration =
    runs.length > 0 ? Math.round(runs.reduce((sum, r) => sum + (r.durationMs ?? 0), 0) / runs.length) : 0;

  return (
    <>
      <PageHeader
        title="Run history"
        description="Every agent execution, with the tool calls and decisions that produced it."
      />
      <ModuleChrome
        moduleKey="workforce"
        badges={{
          approvals: repo.data.agentTasks.filter((t) => t.status === 'proposed').length,
          runs: runs.length,
        }}
      />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Runs recorded" value={count(runs.length)} />
        <StatCard label="Success rate" value={runs.length > 0 ? percent(succeeded / runs.length, 1) : '—'} />
        <StatCard
          label="Failed"
          value={count(failed)}
          changeTone={failed > 0 ? 'caution' : 'positive'}
        />
        <StatCard
          label="Average duration"
          value={`${(averageDuration / 1000).toFixed(1)}s`}
          hint={`${count(totalTokens)} tokens used`}
        />
      </StatGrid>

      {runs.length === 0 ? (
        <Card flush>
          <EmptyState title="No runs yet" description="Agents will appear here once they execute." />
        </Card>
      ) : (
        <div className="space-y-3">
          {runs.slice(0, 25).map((run) => {
            const agent = repo.index.agentById.get(run.agentId);
            const tasks = repo.data.agentTasks.filter((t) => t.runId === run.id);

            return (
              <Card key={run.id} flush>
                <CardHeader
                  title={
                    <span className="flex items-center gap-2">
                      <span className="text-base leading-none">{agent?.avatarEmoji ?? '🤖'}</span>
                      {agent?.name ?? run.agentId}
                    </span>
                  }
                  description={`${run.triggerDetail} · ${formatDateTime(run.startedAt)}`}
                  action={
                    <div className="flex items-center gap-1.5">
                      {run.durationMs != null && (
                        <span className="tnum text-xs text-ink-subtle">
                          {(run.durationMs / 1000).toFixed(1)}s
                        </span>
                      )}
                      <Badge tone={STATUS_TONES[run.status]} dot>
                        {humanize(run.status)}
                      </Badge>
                    </div>
                  }
                />
                <CardBody className="space-y-4">
                  {run.summary && (
                    <div className="rounded-lg border-l-2 border-brand-400 bg-surface-sunken px-3 py-2">
                      <p className="text-[13px] text-ink">{run.summary}</p>
                    </div>
                  )}

                  {run.error && (
                    <p className="rounded-lg bg-critical/10 px-3 py-2 text-[13px] text-critical">{run.error}</p>
                  )}

                  <div>
                    <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                      Execution trace
                    </p>
                    <Timeline
                      items={run.steps.map((step) => ({
                        id: `${run.id}-${step.index}`,
                        title: (
                          <span className="flex flex-wrap items-center gap-2">
                            <Badge tone={STEP_TONES[step.kind]} size="sm" variant="outline">
                              {humanize(step.kind)}
                            </Badge>
                            <span className={step.kind === 'tool_call' ? 'font-mono text-[13px]' : undefined}>
                              {step.label}
                            </span>
                          </span>
                        ),
                        description: step.detail,
                        timestamp: step.durationMs != null ? `${step.durationMs}ms` : undefined,
                        tone: STEP_TONES[step.kind],
                      }))}
                    />
                  </div>

                  {tasks.length > 0 && (
                    <div>
                      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                        Actions produced ({count(tasks.length)})
                      </p>
                      <ul className="space-y-1">
                        {tasks.map((task) => (
                          <li
                            key={task.id}
                            className="flex items-center justify-between gap-3 rounded-lg bg-surface-sunken px-2.5 py-1.5"
                          >
                            <span className="min-w-0 truncate text-[13px] text-ink">{task.title}</span>
                            <Badge
                              tone={
                                task.status === 'executed'
                                  ? 'positive'
                                  : task.status === 'proposed'
                                    ? 'caution'
                                    : 'neutral'
                              }
                              size="sm"
                            >
                              {humanize(task.status)}
                            </Badge>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <p className="text-[11px] text-ink-subtle">
                    Started {formatRelative(run.startedAt, now)}
                    {run.tokensUsed && ` · ${count(run.tokensUsed)} tokens`}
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
