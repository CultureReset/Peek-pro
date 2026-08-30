'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Pause, Play, Zap } from 'lucide-react';
import { Alert, Badge, Button, Select, useToast } from '@peek/ui';
import { runAgentAction, updateAgentAction } from '@/lib/actions';

/**
 * Run-now and autonomy controls.
 *
 * The run happens synchronously and reports exactly what came of it —
 * how many actions executed, how many are waiting on a human, how many the
 * guard rails refused. That last number is the one worth surfacing: an agent
 * quietly blocked on every action looks identical to an agent with nothing to
 * do unless you say so.
 */
export function AgentControls({
  agentId,
  agentName,
  status,
  autonomy,
  canRun,
  canEdit,
}: {
  agentId: string;
  agentName: string;
  status: string;
  autonomy: 'suggest' | 'approve' | 'auto';
  canRun: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [running, setRunning] = React.useState(false);
  const [lastRun, setLastRun] = React.useState<{
    executed: number;
    awaitingApproval: number;
    blocked: number;
    summary: string;
  } | null>(null);

  const run = async () => {
    setRunning(true);
    setLastRun(null);

    const result = await runAgentAction(agentId);
    setRunning(false);

    if (!result.ok) {
      toast.push({ title: `${agentName} could not run`, description: result.error, tone: 'critical' });
      return;
    }

    setLastRun(result.data!);
    toast.push({
      title: `${agentName} finished`,
      description: result.data!.summary,
      tone: 'positive',
    });
    router.refresh();
  };

  const update = async (patch: { status?: 'active' | 'paused'; autonomy?: typeof autonomy }) => {
    const result = await updateAgentAction(agentId, patch);
    if (!result.ok) {
      toast.push({ title: 'Not changed', description: result.error, tone: 'critical' });
      return;
    }
    router.refresh();
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {canRun && (
          <Button size="sm" variant="primary" disabled={running || status === 'paused'} onClick={run}>
            <Zap className="h-3.5 w-3.5" />
            {running ? 'Running…' : 'Run now'}
          </Button>
        )}

        {canEdit && (
          <>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => update({ status: status === 'paused' ? 'active' : 'paused' })}
            >
              {status === 'paused' ? (
                <>
                  <Play className="h-3.5 w-3.5" />
                  Resume
                </>
              ) : (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  Pause
                </>
              )}
            </Button>

            <Select
              className="h-8 w-auto text-xs"
              value={autonomy}
              options={[
                { value: 'suggest', label: 'Suggest only' },
                { value: 'approve', label: 'Approve each' },
                { value: 'auto', label: 'Fully autonomous' },
              ]}
              onChange={(event) => update({ autonomy: event.target.value as typeof autonomy })}
            />
          </>
        )}
      </div>

      {lastRun && (
        <Alert
          tone={lastRun.blocked > 0 ? 'caution' : 'info'}
          title={
            lastRun.executed === 0 && lastRun.awaitingApproval === 0
              ? 'Nothing to do'
              : `${lastRun.executed} executed · ${lastRun.awaitingApproval} awaiting approval`
          }
        >
          {lastRun.summary}
          {lastRun.blocked > 0 && (
            <>
              {' '}
              <Badge tone="caution">{lastRun.blocked} blocked by guard rails</Badge> — open the run
              trace to see which rail and why.
            </>
          )}
        </Alert>
      )}
    </div>
  );
}
