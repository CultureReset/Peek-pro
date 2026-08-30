import { getRepository } from '@peek/data';
import { PageHeader, StatCard, StatGrid } from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { ApprovalsList, type ApprovalRow } from '@/components/workforce/approvals-list';
import { money, count } from '@/lib/format';

export const metadata = { title: 'Approvals' };

/**
 * Actions agents have proposed but not executed.
 *
 * This queue is what makes higher autonomy safe to grant: an agent set to
 * `approve` can draft as much as it likes, and nothing reaches a guest or a
 * card until a person clicks.
 */
export default function ApprovalsPage() {
  const repo = getRepository();

  const runById = new Map(repo.data.agentRuns.map((run) => [run.id, run]));

  const rows: ApprovalRow[] = [...repo.data.agentTasks]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((task) => {
      const agent = repo.index.agentById.get(task.agentId);
      return {
        id: task.id,
        agentId: task.agentId,
        agentName: agent?.name ?? task.agentId,
        agentEmoji: agent?.avatarEmoji ?? '🤖',
        title: task.title,
        description: task.description,
        targetEntity: task.targetEntity,
        monetaryImpact: task.monetaryImpact,
        createdAt: task.createdAt,
        status: task.status,
        proposedChange: task.proposedChange,
        runSummary: runById.get(task.runId)?.summary,
      };
    });

  const pending = rows.filter((r) => r.status === 'proposed');
  const executed = rows.filter((r) => r.status === 'executed');
  const rejected = rows.filter((r) => r.status === 'rejected');
  const pendingImpact = pending.reduce((sum, r) => sum + r.monetaryImpact, 0);

  return (
    <>
      <PageHeader
        title="Approvals"
        description="Everything an agent wants to do but has not done. Nothing here has been executed."
      />
      <ModuleChrome
        moduleKey="workforce"
        badges={{ approvals: pending.length, runs: repo.data.agentRuns.length }}
      />

      <StatGrid columns={4} className="mb-4">
        <StatCard
          label="Awaiting decision"
          value={count(pending.length)}
          changeTone={pending.length > 0 ? 'caution' : 'positive'}
        />
        <StatCard label="Pending impact" value={money(pendingImpact, { compactWhole: true })} />
        <StatCard label="Executed" value={count(executed.length)} />
        <StatCard label="Rejected" value={count(rejected.length)} />
      </StatGrid>

      <ApprovalsList
        rows={rows}
        agents={repo.data.agents.map((agent) => ({ id: agent.id, name: agent.name }))}
      />
    </>
  );
}
