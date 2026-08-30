import Link from 'next/link';
import { Clock, ShieldCheck, Sparkles, Wrench } from 'lucide-react';
import { formatRelative, hasPermission } from '@peek/core';
import { getRepository } from '@peek/data';
import { AgentControls } from '@/components/workforce/agent-controls';
import { getSession } from '@/lib/session';
import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  DataRow,
  PageHeader,
  Progress,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { money, count, humanize, percent } from '@/lib/format';

export const metadata = { title: 'Digital Workforce' };

const AUTONOMY_COPY = {
  suggest: 'Drafts an action; a human clicks apply',
  approve: 'Executes after one-click approval',
  auto: 'Executes immediately inside its guard rails',
} as const;

const AUTONOMY_TONES = { suggest: 'neutral', approve: 'caution', auto: 'positive' } as const;

/**
 * Digital Workforce — AI agents with bounded authority.
 *
 * Autonomy and guard rails are shown on every card because they are the whole
 * product: an agent you cannot constrain is not something a small business will
 * ever let near their bookings.
 */
export default async function WorkforcePage() {
  const repo = getRepository();
  const now = new Date().toISOString();
  const session = await getSession();
  const canRun = hasPermission(session.permissions, 'workforce:run');
  const canEdit = hasPermission(session.permissions, 'workforce:edit');

  const agents = repo.data.agents;
  const active = agents.filter((a) => a.status === 'active');
  const pending = repo.data.agentTasks.filter((t) => t.status === 'proposed');
  const minutesSaved = agents.reduce((sum, a) => sum + a.stats.minutesSaved, 0);
  const revenueInfluenced = agents.reduce((sum, a) => sum + a.stats.revenueInfluenced, 0);
  const tasksCompleted = agents.reduce((sum, a) => sum + a.stats.tasksCompleted, 0);

  return (
    <>
      <PageHeader
        title="Digital Workforce"
        description="Agents that do operational work on your behalf — within limits you set and can audit."
      />
      <ModuleChrome
        moduleKey="workforce"
        badges={{ approvals: pending.length, runs: repo.data.agentRuns.length }}
      />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Active agents" value={count(active.length)} icon={<Sparkles className="h-4 w-4" />} />
        <StatCard
          label="Hours saved"
          value={`${Math.round(minutesSaved / 60).toLocaleString()}h`}
          hint={`${count(tasksCompleted)} tasks completed`}
          icon={<Clock className="h-4 w-4" />}
        />
        <StatCard label="Revenue influenced" value={money(revenueInfluenced, { compactWhole: true })} />
        <StatCard
          label="Awaiting approval"
          value={count(pending.length)}
          changeTone={pending.length > 0 ? 'caution' : 'positive'}
        />
      </StatGrid>

      {pending.length > 0 && (
        <Alert
          tone="caution"
          className="mb-4"
          title={`${pending.length} actions need your decision`}
          action={
            <Link
              href="/workforce/approvals"
              className="inline-flex h-8 items-center rounded-lg bg-ink px-3 text-xs font-medium text-surface"
            >
              Review
            </Link>
          }
        >
          Approving one runs it immediately, re-checked against current state.
        </Alert>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        {agents.map((agent) => {
          const runs = repo.data.agentRuns.filter((r) => r.agentId === agent.id);
          const lastRun = runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
          const agentPending = pending.filter((t) => t.agentId === agent.id).length;

          return (
            <Card key={agent.id} flush>
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    <span className="text-lg leading-none">{agent.avatarEmoji}</span>
                    {agent.name}
                  </span>
                }
                description={agent.description}
                action={
                  <div className="flex items-center gap-1.5">
                    {agentPending > 0 && <Badge tone="caution">{agentPending} pending</Badge>}
                    <Badge tone={agent.status === 'active' ? 'positive' : 'neutral'} dot>
                      {humanize(agent.status)}
                    </Badge>
                  </div>
                }
              />
              <CardBody className="space-y-3.5">
                {(canRun || canEdit) && (
                  <AgentControls
                    agentId={agent.id}
                    agentName={agent.name}
                    status={agent.status}
                    autonomy={agent.autonomy}
                    canRun={canRun}
                    canEdit={canEdit}
                  />
                )}

                <div className="flex items-start gap-2.5 rounded-lg bg-surface-sunken p-2.5">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge tone={AUTONOMY_TONES[agent.autonomy]} size="sm">
                        {humanize(agent.autonomy)}
                      </Badge>
                      <span className="text-[11px] text-ink-muted">{AUTONOMY_COPY[agent.autonomy]}</span>
                    </div>
                    <ul className="mt-1.5 space-y-0.5 text-[11px] text-ink-subtle">
                      {agent.guardrails.maxMonetaryImpact > 0 && (
                        <li>
                          Cannot move more than {money(agent.guardrails.maxMonetaryImpact)} without approval
                        </li>
                      )}
                      <li>Max {agent.guardrails.maxActionsPerRun} actions per run</li>
                      {agent.guardrails.deniedEntities.length > 0 && (
                        <li>Never touches {agent.guardrails.deniedEntities.join(', ')}</li>
                      )}
                      <li>
                        Approval required above {agent.guardrails.approvalThresholdRecords} affected records
                      </li>
                      {agent.guardrails.activeHours && (
                        <li>
                          Only runs {agent.guardrails.activeHours.start}–{agent.guardrails.activeHours.end}
                        </li>
                      )}
                    </ul>
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                    Triggers
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {agent.triggers.map((trigger) => (
                      <Badge
                        key={trigger.id}
                        tone={trigger.enabled ? 'brand' : 'neutral'}
                        size="sm"
                        variant="outline"
                      >
                        {trigger.description}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                    Tools it may call
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {agent.allowedTools.map((tool) => (
                      <code
                        key={tool}
                        className="rounded bg-surface-sunken px-1.5 py-0.5 text-[10px] text-ink-muted"
                      >
                        {tool}
                      </code>
                    ))}
                  </div>
                </div>

                <dl className="grid grid-cols-4 gap-2 border-t border-line pt-3 text-center">
                  <div>
                    <dt className="text-[10px] text-ink-subtle">Runs</dt>
                    <dd className="tnum text-sm font-semibold text-ink">{count(agent.stats.runs)}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-ink-subtle">Tasks</dt>
                    <dd className="tnum text-sm font-semibold text-ink">{count(agent.stats.tasksCompleted)}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-ink-subtle">Success</dt>
                    <dd className="tnum text-sm font-semibold text-positive">
                      {percent(agent.stats.successRate)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-ink-subtle">Saved</dt>
                    <dd className="tnum text-sm font-semibold text-ink">
                      {Math.round(agent.stats.minutesSaved / 60)}h
                    </dd>
                  </div>
                </dl>

                {lastRun?.summary && (
                  <div className="rounded-lg border-l-2 border-brand-400 bg-surface-sunken px-3 py-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                      Last run · {formatRelative(lastRun.startedAt, now)}
                    </p>
                    <p className="mt-0.5 text-[13px] text-ink-muted">{lastRun.summary}</p>
                  </div>
                )}
              </CardBody>
            </Card>
          );
        })}
      </div>
    </>
  );
}
