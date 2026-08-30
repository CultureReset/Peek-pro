import type {
  Cents,
  ID,
  ISODateTime,
  TenantScoped,
  Timestamped,
} from '../primitives';

/**
 * Digital Workforce — configurable AI agents that execute operational tasks on
 * the operator's behalf. Each agent is a bounded role with explicit tool
 * permissions, an autonomy level, and a full run history.
 */
export interface Agent extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  role: AgentRole;
  description: string;
  avatarEmoji: string;
  status: 'active' | 'paused' | 'draft' | 'error';
  /**
   * How much the agent can do unsupervised:
   * - `suggest`  drafts an action, a human clicks apply
   * - `approve`  executes after one-click approval
   * - `auto`     executes immediately inside its guard rails
   */
  autonomy: 'suggest' | 'approve' | 'auto';
  /** Tool ids the agent may call; anything else is refused at run time. */
  allowedTools: string[];
  /** Hard limits the agent cannot exceed regardless of autonomy. */
  guardrails: AgentGuardrails;
  triggers: AgentTrigger[];
  /** Operator-authored instructions layered on the role's base prompt. */
  instructions: string;
  stats: AgentStats;
  lastRunAt?: ISODateTime;
}

export type AgentRole =
  | 'scheduling'
  | 'guest_messaging'
  | 'revenue'
  | 'reviews'
  | 'inbox_triage'
  | 'reporting'
  | 'inventory'
  | 'waitlist'
  | 'custom';

export interface AgentGuardrails {
  /** Largest refund/discount the agent may issue without a human. */
  maxMonetaryImpact: Cents;
  /** Max actions per run, stops runaway loops. */
  maxActionsPerRun: number;
  /** Agent may never touch these entity types. */
  deniedEntities: string[];
  /** Require approval when the action affects more than N bookings. */
  approvalThresholdRecords: number;
  /** Only operate inside these hours (org timezone). */
  activeHours?: { start: string; end: string };
}

export interface AgentTrigger {
  id: ID;
  kind: 'schedule' | 'event' | 'manual' | 'threshold';
  /** Cron for `schedule`, event name for `event`. */
  spec: string;
  enabled: boolean;
  description: string;
}

export interface AgentStats {
  runs: number;
  tasksCompleted: number;
  tasksAwaitingApproval: number;
  /** Estimated operator minutes saved, shown on the Digital Workforce home. */
  minutesSaved: number;
  revenueInfluenced: Cents;
  errorRate: number;
  successRate: number;
}

/** One execution of an agent, with every step it took. */
export interface AgentRun extends TenantScoped {
  id: ID;
  agentId: ID;
  startedAt: ISODateTime;
  finishedAt?: ISODateTime;
  triggeredBy: 'schedule' | 'event' | 'manual' | 'threshold';
  triggerDetail: string;
  status: 'running' | 'succeeded' | 'failed' | 'awaiting_approval' | 'cancelled';
  steps: AgentStep[];
  /** Actions the run produced, each independently approvable. */
  tasks: AgentTask[];
  summary?: string;
  error?: string;
  durationMs?: number;
  tokensUsed?: number;
}

export interface AgentStep {
  index: number;
  at: ISODateTime;
  kind: 'thought' | 'tool_call' | 'tool_result' | 'decision' | 'error';
  label: string;
  detail?: string;
  toolName?: string;
  durationMs?: number;
}

/** A concrete proposed or executed action. */
export interface AgentTask extends TenantScoped {
  id: ID;
  runId: ID;
  agentId: ID;
  createdAt: ISODateTime;
  title: string;
  description: string;
  /** What the action would change, rendered as a diff in the approval card. */
  targetEntity: string;
  targetId?: ID;
  proposedChange?: Record<string, unknown>;
  monetaryImpact: Cents;
  status: 'proposed' | 'approved' | 'rejected' | 'executed' | 'failed' | 'expired';
  decidedByUserId?: ID;
  decidedAt?: ISODateTime;
  executedAt?: ISODateTime;
  result?: string;
}

/* ------------------------------------------------------------------ *
 * No-code workflow builder
 * ------------------------------------------------------------------ */

/**
 * Visual automation: a trigger, optional filters, and an ordered list of
 * actions that can reach into installed apps. This is the "0 lines of code"
 * builder that backs custom integrations.
 */
export interface Workflow extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  description?: string;
  status: 'active' | 'paused' | 'draft';
  trigger: WorkflowTrigger;
  nodes: WorkflowNode[];
  /** Ordered edges; a simple DAG keyed by node id. */
  edges: WorkflowEdge[];
  stats: { runs: number; successes: number; failures: number; lastRunAt?: ISODateTime };
  createdByUserId: ID;
  /** Set when the workflow was created from a gallery template. */
  templateKey?: string;
}

export interface WorkflowTrigger {
  kind: 'event' | 'schedule' | 'webhook' | 'manual';
  /** e.g. `booking.created`, `0 8 * * *`. */
  spec: string;
  filters: WorkflowFilter[];
}

export interface WorkflowFilter {
  field: string;
  operator: string;
  value: string | number | boolean;
}

export interface WorkflowNode {
  id: ID;
  kind: 'action' | 'condition' | 'delay' | 'branch' | 'agent';
  /** App this node talks to, e.g. `slack`, `klaviyo`, `peek`. */
  app: string;
  operation: string;
  label: string;
  config: Record<string, unknown>;
  position: { x: number; y: number };
}

export interface WorkflowEdge {
  from: ID;
  to: ID;
  /** Label on conditional branches, e.g. `true` / `false`. */
  branch?: string;
}

export interface WorkflowRun extends TenantScoped {
  id: ID;
  workflowId: ID;
  startedAt: ISODateTime;
  finishedAt?: ISODateTime;
  status: 'running' | 'succeeded' | 'failed' | 'filtered';
  triggerPayload: Record<string, unknown>;
  nodeResults: { nodeId: ID; status: string; durationMs: number; output?: string }[];
  error?: string;
}
