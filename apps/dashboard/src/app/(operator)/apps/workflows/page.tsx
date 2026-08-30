import { ArrowRight, Clock, GitBranch, Webhook, Zap } from 'lucide-react';
import { formatRelative, hasPermission } from '@peek/core';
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
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { WorkflowBuilderButton } from '@/components/apps/workflow-builder';
import { getSession } from '@/lib/session';
import { count, humanize, percent } from '@/lib/format';

export const metadata = { title: 'Workflows' };

const TRIGGER_ICONS = {
  event: <Zap className="h-3.5 w-3.5" />,
  schedule: <Clock className="h-3.5 w-3.5" />,
  webhook: <Webhook className="h-3.5 w-3.5" />,
  manual: <GitBranch className="h-3.5 w-3.5" />,
};

const NODE_TONES = {
  action: 'brand',
  condition: 'caution',
  delay: 'neutral',
  branch: 'info',
  agent: 'purple',
} as const;

/**
 * The no-code workflow builder.
 *
 * Each workflow is a trigger plus a small DAG of actions that can reach into
 * any installed app. Rendering the node chain inline makes the shape obvious
 * without opening an editor.
 */
export default async function WorkflowsPage() {
  const repo = getRepository();
  const now = new Date().toISOString();
  const session = await getSession();
  const canEdit = hasPermission(session.permissions, 'apps:edit');

  // Config pickers need real vocabularies — a workflow that points at a
  // template id nobody can select is how a builder produces a broken graph.
  const builderOptions = {
    templates: repo.data.messageTemplates.map((t) => ({ value: t.id, label: t.name })),
    agents: repo.data.agents.map((a) => ({ value: a.id, label: a.name })),
    products: repo.data.products.map((p) => ({ value: p.id, label: p.name })),
    promoCodes: repo.data.promoCodes.map((p) => ({ value: p.id, label: p.code })),
    locations: repo.data.locations.map((l) => ({ value: l.id, label: l.name })),
  };

  const workflows = repo.data.workflows;
  const active = workflows.filter((w) => w.status === 'active');
  const totalRuns = workflows.reduce((sum, w) => sum + w.stats.runs, 0);
  const totalFailures = workflows.reduce((sum, w) => sum + w.stats.failures, 0);

  return (
    <>
      <PageHeader
        title="Workflows"
        description="Trigger, filter, act — across every installed app, with no code."
        actions={
          canEdit ? <WorkflowBuilderButton options={builderOptions} canEdit /> : undefined
        }
      />
      <ModuleChrome
        moduleKey="apps"
        badges={{ installed: repo.data.appInstalls.length, workflows: workflows.length }}
      />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Workflows" value={count(workflows.length)} hint={`${count(active.length)} active`} />
        <StatCard label="Runs all time" value={count(totalRuns)} />
        <StatCard
          label="Success rate"
          value={totalRuns > 0 ? percent((totalRuns - totalFailures) / totalRuns, 2) : '—'}
        />
        <StatCard
          label="Failures"
          value={count(totalFailures)}
          changeTone={totalFailures > 0 ? 'caution' : 'positive'}
        />
      </StatGrid>

      {workflows.length === 0 ? (
        <Card flush>
          <EmptyState title="No workflows yet" description="Build one from a template or start from scratch." />
        </Card>
      ) : (
        <div className="space-y-3">
          {workflows.map((workflow) => {
            const runs = repo.data.workflowRuns.filter((r) => r.workflowId === workflow.id);
            const lastRun = runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];

            return (
              <Card key={workflow.id} flush>
                <CardHeader
                  title={workflow.name}
                  description={workflow.description}
                  action={
                    <div className="flex items-center gap-1.5">
                      {workflow.templateKey && (
                        <Badge tone="neutral" size="sm" variant="outline">From template</Badge>
                      )}
                      <Badge
                        tone={workflow.status === 'active' ? 'positive' : workflow.status === 'paused' ? 'neutral' : 'caution'}
                        dot
                      >
                        {humanize(workflow.status)}
                      </Badge>
                      <WorkflowBuilderButton
                        existing={workflow}
                        options={builderOptions}
                        canEdit={canEdit}
                      />
                    </div>
                  }
                />
                <CardBody className="space-y-3">
                  {/* Trigger → nodes, rendered as a scrollable chain. */}
                  <div className="scroll-x -mx-1 px-1">
                    <div className="flex min-w-max items-center gap-1.5">
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium text-surface">
                        {TRIGGER_ICONS[workflow.trigger.kind]}
                        <code>{workflow.trigger.spec}</code>
                      </span>

                      {workflow.trigger.filters.length > 0 && (
                        <>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
                          <span className="inline-flex items-center gap-1 rounded-lg bg-caution/10 px-2.5 py-1.5 text-xs text-caution">
                            filter: {workflow.trigger.filters.map((f) => `${f.field} ${f.operator} ${f.value}`).join(', ')}
                          </span>
                        </>
                      )}

                      {workflow.nodes.map((node) => (
                        <span key={node.id} className="flex items-center gap-1.5">
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
                          <span
                            className={
                              'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs ' +
                              (node.kind === 'condition'
                                ? 'bg-caution/10 text-caution'
                                : node.kind === 'delay'
                                  ? 'bg-surface-sunken text-ink-muted'
                                  : 'bg-brand-50 text-brand-800 dark:bg-brand-900/40 dark:text-brand-200')
                            }
                          >
                            <Badge tone={NODE_TONES[node.kind]} size="sm" variant="outline">
                              {node.app}
                            </Badge>
                            {node.label}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>

                  <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div>
                      <dt className="text-[10px] text-ink-subtle">Runs</dt>
                      <dd className="tnum text-sm font-semibold text-ink">{count(workflow.stats.runs)}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] text-ink-subtle">Successes</dt>
                      <dd className="tnum text-sm font-semibold text-positive">
                        {count(workflow.stats.successes)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] text-ink-subtle">Failures</dt>
                      <dd className="tnum text-sm font-semibold text-ink">
                        {count(workflow.stats.failures)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] text-ink-subtle">Last run</dt>
                      <dd className="text-sm text-ink">
                        {workflow.stats.lastRunAt ? formatRelative(workflow.stats.lastRunAt, now) : 'Never'}
                      </dd>
                    </div>
                  </dl>

                  {lastRun?.error && (
                    <p className="rounded-lg bg-critical/10 px-2.5 py-2 text-xs text-critical">
                      Last failure: {lastRun.error}
                    </p>
                  )}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
