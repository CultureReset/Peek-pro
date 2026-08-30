import type {
  Workflow,
  WorkflowEdge,
  WorkflowFilter,
  WorkflowNode,
  WorkflowTrigger,
} from '../domain/workforce';
import type { ID } from '../primitives';

/**
 * The workflow engine.
 *
 * A workflow is a directed graph: a trigger, then nodes joined by edges, with
 * conditions splitting into `true` and `false` branches. This module knows how
 * to validate one and how to walk one. It performs no side effects — the caller
 * supplies a function that actually carries out each node, which is what lets
 * the same graph be dry-run against a sample payload in the builder and
 * executed for real by the server.
 *
 * Validation is the more interesting half. A visual builder makes it very easy
 * to produce a graph that looks fine and cannot run: a node nothing points at,
 * a condition with only one branch wired, a cycle two screens wide. None of
 * those fail at build time, and at run time they fail as a silent no-op or a
 * hang. Catching them at save is the only place it is cheap.
 */

/* ------------------------------------------------------------------ *
 * The operation catalogue
 * ------------------------------------------------------------------ */

export interface NodeOperation {
  app: string;
  operation: string;
  label: string;
  kind: WorkflowNode['kind'];
  description: string;
  /** Config keys the node needs before it can run. */
  requiredConfig: string[];
  /** Fields this operation adds to the running context for later nodes. */
  outputs: string[];
}

/**
 * What a node can be.
 *
 * `peek` operations touch this platform; everything else is an installed app.
 * Keeping them in one list rather than splitting by vendor is deliberate — from
 * the builder's point of view "cancel a departure" and "post to Slack" are the
 * same kind of thing, and the moment they are not, somebody has to learn which
 * menu each lives in.
 */
export const NODE_OPERATIONS: NodeOperation[] = [
  // Peek — reads
  {
    app: 'peek',
    operation: 'find_bookings',
    label: 'Find bookings',
    kind: 'action',
    description: 'Select bookings matching a window and status.',
    requiredConfig: ['withinHours'],
    outputs: ['bookingIds', 'bookingCount'],
  },
  {
    app: 'peek',
    operation: 'find_sessions',
    label: 'Find departures',
    kind: 'action',
    description: 'Select departures in a window, optionally by product.',
    requiredConfig: ['withinHours'],
    outputs: ['sessionIds', 'sessionCount'],
  },
  {
    app: 'peek',
    operation: 'get_utilization',
    label: 'Read utilization',
    kind: 'action',
    description: 'Compute fill rate over a window.',
    requiredConfig: [],
    outputs: ['utilization', 'capacity', 'booked'],
  },
  // Peek — writes
  {
    app: 'peek',
    operation: 'send_message',
    label: 'Message guests',
    kind: 'action',
    description: 'Send a template to the guests selected earlier in the flow.',
    requiredConfig: ['templateId'],
    outputs: ['messagesSent'],
  },
  {
    app: 'peek',
    operation: 'cancel_sessions',
    label: 'Cancel departures',
    kind: 'action',
    description: 'Cancel the selected departures and trigger refunds by policy.',
    requiredConfig: [],
    outputs: ['sessionsCancelled'],
  },
  {
    app: 'peek',
    operation: 'apply_discount',
    label: 'Apply a discount',
    kind: 'action',
    description: 'Attach a promo code to the selected bookings.',
    requiredConfig: ['promoCodeId'],
    outputs: ['discountApplied'],
  },
  {
    app: 'peek',
    operation: 'tag_customer',
    label: 'Tag guests',
    kind: 'action',
    description: 'Add a segment tag to the guests in context.',
    requiredConfig: ['tag'],
    outputs: ['customersTagged'],
  },
  {
    app: 'peek',
    operation: 'compare',
    label: 'If / else',
    kind: 'condition',
    description: 'Branch on a value produced earlier in the flow.',
    requiredConfig: ['field', 'op', 'value'],
    outputs: [],
  },
  {
    app: 'peek',
    operation: 'wait',
    label: 'Wait',
    kind: 'delay',
    description: 'Pause before continuing.',
    requiredConfig: ['minutes'],
    outputs: [],
  },
  {
    app: 'peek',
    operation: 'run_agent',
    label: 'Run an agent',
    kind: 'agent',
    description: 'Hand off to a digital workforce agent and continue when it finishes.',
    requiredConfig: ['agentId'],
    outputs: ['agentActions'],
  },
  // Installed apps
  {
    app: 'slack',
    operation: 'post_message',
    label: 'Post to Slack',
    kind: 'action',
    description: 'Post into a channel.',
    requiredConfig: ['channel'],
    outputs: ['slackTs'],
  },
  {
    app: 'klaviyo',
    operation: 'upsert_profile',
    label: 'Upsert Klaviyo profile',
    kind: 'action',
    description: 'Create or update the guest in Klaviyo.',
    requiredConfig: [],
    outputs: ['profileId'],
  },
  {
    app: 'twilio',
    operation: 'send_sms',
    label: 'Send an SMS',
    kind: 'action',
    description: 'Text the guests in context.',
    requiredConfig: [],
    outputs: ['smsSent'],
  },
  {
    app: 'whatsapp',
    operation: 'send_template',
    label: 'Send a WhatsApp template',
    kind: 'action',
    description: 'Send an approved template message.',
    requiredConfig: ['templateId'],
    outputs: ['delivered'],
  },
  {
    app: 'quickbooks',
    operation: 'create_expense',
    label: 'Create an expense',
    kind: 'action',
    description: 'Book an expense against the ledger.',
    requiredConfig: [],
    outputs: ['expenseId'],
  },
  {
    app: 'podium',
    operation: 'send_invite',
    label: 'Request a review',
    kind: 'action',
    description: 'Send a review invitation.',
    requiredConfig: [],
    outputs: ['inviteSent'],
  },
  {
    app: 'weather_signal',
    operation: 'get_forecast',
    label: 'Fetch the forecast',
    kind: 'action',
    description: 'Read the marine or land forecast for a location.',
    requiredConfig: ['locationId'],
    outputs: ['windKt', 'swellM', 'precipMm', 'tempC'],
  },
];

const OPERATION_KEY = (app: string, operation: string) => `${app}:${operation}`;
const OPERATIONS_BY_KEY = new Map(
  NODE_OPERATIONS.map((operation) => [OPERATION_KEY(operation.app, operation.operation), operation]),
);

export function findOperation(app: string, operation: string): NodeOperation | undefined {
  return OPERATIONS_BY_KEY.get(OPERATION_KEY(app, operation));
}

/** Events a workflow can be triggered by. */
export const WORKFLOW_EVENTS = [
  'booking.created',
  'booking.cancelled',
  'booking.rescheduled',
  'booking.completed',
  'booking.checked_in',
  'payment.succeeded',
  'payment.failed',
  'waiver.signed',
  'review.created',
  'damage_report.charged',
  'waitlist.joined',
  'session.sold_out',
  'cart.abandoned',
] as const;

/* ------------------------------------------------------------------ *
 * Validation
 * ------------------------------------------------------------------ */

export interface WorkflowProblem {
  severity: 'error' | 'warning';
  /** Set when the problem belongs to one node, so the canvas can mark it. */
  nodeId?: ID;
  message: string;
}

/**
 * Everything wrong with a graph.
 *
 * Errors stop a workflow being activated; warnings are shapes that will run but
 * probably do not do what was meant. Both are returned together so the builder
 * can show them in one panel rather than surfacing the next one only after the
 * previous is fixed.
 */
export function validateWorkflow(workflow: {
  trigger: WorkflowTrigger;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}): WorkflowProblem[] {
  const problems: WorkflowProblem[] = [];
  const { trigger, nodes, edges } = workflow;
  const nodeIds = new Set(nodes.map((node) => node.id));

  if (nodes.length === 0) {
    problems.push({ severity: 'error', message: 'A workflow needs at least one step.' });
    return problems;
  }

  // --- trigger ---
  if (trigger.kind === 'event' && !WORKFLOW_EVENTS.includes(trigger.spec as never)) {
    problems.push({ severity: 'error', message: `“${trigger.spec}” is not an event this platform emits.` });
  }
  if (trigger.kind === 'schedule' && trigger.spec.split(/\s+/).length < 5) {
    problems.push({ severity: 'error', message: 'The schedule needs five cron fields.' });
  }

  // --- edges point somewhere real ---
  for (const edge of edges) {
    if (!nodeIds.has(edge.from)) {
      problems.push({ severity: 'error', message: `An edge starts from a step that no longer exists.` });
    }
    if (!nodeIds.has(edge.to)) {
      problems.push({
        severity: 'error',
        nodeId: edge.from,
        message: `A connection from this step points at a step that no longer exists.`,
      });
    }
  }

  // --- per-node checks ---
  const incoming = new Map<ID, WorkflowEdge[]>();
  const outgoing = new Map<ID, WorkflowEdge[]>();
  for (const edge of edges) {
    incoming.set(edge.to, [...(incoming.get(edge.to) ?? []), edge]);
    outgoing.set(edge.from, [...(outgoing.get(edge.from) ?? []), edge]);
  }

  for (const node of nodes) {
    const operation = findOperation(node.app, node.operation);
    if (!operation) {
      problems.push({
        severity: 'error',
        nodeId: node.id,
        message: `“${node.app}.${node.operation}” is not an operation this platform offers.`,
      });
      continue;
    }

    const missing = operation.requiredConfig.filter(
      (key) => node.config[key] === undefined || node.config[key] === '',
    );
    if (missing.length > 0) {
      problems.push({
        severity: 'error',
        nodeId: node.id,
        message: `“${node.label}” still needs ${missing.join(', ')}.`,
      });
    }

    // A condition with one branch wired is the classic silent failure: half the
    // traffic reaches the end of the flow and nothing happens to it.
    if (node.kind === 'condition') {
      const branches = new Set((outgoing.get(node.id) ?? []).map((edge) => edge.branch));
      if (!branches.has('true')) {
        problems.push({
          severity: 'error',
          nodeId: node.id,
          message: `“${node.label}” has nothing wired to its "yes" branch.`,
        });
      }
      if (!branches.has('false')) {
        problems.push({
          severity: 'warning',
          nodeId: node.id,
          message: `“${node.label}” does nothing when the answer is no. That may be intended.`,
        });
      }
    }
  }

  // --- reachability ---
  const entryNodes = nodes.filter((node) => (incoming.get(node.id) ?? []).length === 0);
  if (entryNodes.length === 0) {
    problems.push({
      severity: 'error',
      message: 'Every step has something pointing at it, so there is no first step. Check for a loop.',
    });
  } else if (entryNodes.length > 1) {
    problems.push({
      severity: 'warning',
      message: `${entryNodes.length} steps have nothing pointing at them; the trigger will start all of them.`,
    });
  }

  const reachable = new Set<ID>();
  const queue = entryNodes.map((node) => node.id);
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (reachable.has(current)) continue;
    reachable.add(current);
    for (const edge of outgoing.get(current) ?? []) queue.push(edge.to);
  }

  for (const node of nodes) {
    if (!reachable.has(node.id)) {
      problems.push({
        severity: 'error',
        nodeId: node.id,
        message: `“${node.label}” can never run — nothing leads to it.`,
      });
    }
  }

  // --- cycles ---
  const cycle = findCycle(nodes, outgoing);
  if (cycle) {
    problems.push({
      severity: 'error',
      nodeId: cycle,
      message: 'These steps loop back on themselves, so the workflow would never finish.',
    });
  }

  return problems;
}

/** Depth-first search with a recursion stack; returns a node on the cycle. */
function findCycle(nodes: WorkflowNode[], outgoing: Map<ID, WorkflowEdge[]>): ID | null {
  const state = new Map<ID, 'visiting' | 'done'>();

  const visit = (id: ID): ID | null => {
    const current = state.get(id);
    if (current === 'done') return null;
    if (current === 'visiting') return id;

    state.set(id, 'visiting');
    for (const edge of outgoing.get(id) ?? []) {
      const found = visit(edge.to);
      if (found) return found;
    }
    state.set(id, 'done');
    return null;
  };

  for (const node of nodes) {
    const found = visit(node.id);
    if (found) return found;
  }
  return null;
}

/* ------------------------------------------------------------------ *
 * Filters and conditions
 * ------------------------------------------------------------------ */

/**
 * Evaluate one comparison against the running context.
 *
 * Deliberately forgiving about types: a config value typed into a form arrives
 * as a string, and comparing `"25"` to a number with `>` would be false for
 * every value. Coercing at the comparison rather than at save keeps the stored
 * config exactly as the operator typed it.
 */
export function evaluateFilter(filter: WorkflowFilter, context: Record<string, unknown>): boolean {
  const left = context[filter.field];
  const right = filter.value;

  const numeric = (value: unknown): number | null => {
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
      return Number(value);
    }
    return null;
  };

  switch (filter.operator) {
    case 'eq':
      return String(left) === String(right);
    case 'neq':
      return String(left) !== String(right);
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte': {
      const a = numeric(left);
      const b = numeric(right);
      // A comparison against something non-numeric is not "false", it is
      // meaningless — and treating it as false silently drops every event.
      if (a === null || b === null) return false;
      if (filter.operator === 'gt') return a > b;
      if (filter.operator === 'gte') return a >= b;
      if (filter.operator === 'lt') return a < b;
      return a <= b;
    }
    case 'in':
      return String(right)
        .split(',')
        .map((entry) => entry.trim())
        .includes(String(left));
    case 'not_in':
      return !String(right)
        .split(',')
        .map((entry) => entry.trim())
        .includes(String(left));
    case 'contains':
      return String(left ?? '')
        .toLowerCase()
        .includes(String(right).toLowerCase());
    case 'is_set':
      return left !== undefined && left !== null && left !== '';
    case 'is_empty':
      return left === undefined || left === null || left === '';
    default:
      return false;
  }
}

export const FILTER_OPERATORS = [
  { value: 'eq', label: 'is' },
  { value: 'neq', label: 'is not' },
  { value: 'gt', label: 'is more than' },
  { value: 'gte', label: 'is at least' },
  { value: 'lt', label: 'is less than' },
  { value: 'lte', label: 'is at most' },
  { value: 'in', label: 'is one of' },
  { value: 'not_in', label: 'is none of' },
  { value: 'contains', label: 'contains' },
  { value: 'is_set', label: 'has a value' },
  { value: 'is_empty', label: 'is empty' },
] as const;

/* ------------------------------------------------------------------ *
 * Execution
 * ------------------------------------------------------------------ */

export interface NodeExecution {
  nodeId: ID;
  status: 'succeeded' | 'failed' | 'skipped';
  durationMs: number;
  output?: string;
  /** Fields this node contributed to the running context. */
  produced?: Record<string, unknown>;
}

export interface WorkflowExecution {
  status: 'succeeded' | 'failed' | 'filtered';
  nodeResults: NodeExecution[];
  context: Record<string, unknown>;
  error?: string;
}

/**
 * What the caller supplies to actually do something.
 *
 * Returning `produced` rather than mutating a shared object keeps every node's
 * contribution to the context attributable, which is what makes a failed run
 * debuggable: you can see which step introduced the value the condition
 * branched on.
 */
export type NodeRunner = (
  node: WorkflowNode,
  context: Record<string, unknown>,
) => { ok: boolean; output?: string; produced?: Record<string, unknown> };

/**
 * Walk the graph.
 *
 * Depth-first from the entry nodes, following only the branch a condition
 * actually took. Nodes on the untaken branch are recorded as `skipped` rather
 * than omitted — a run where a step is simply absent from the trace is
 * indistinguishable from one where it was never wired up.
 */
export function executeWorkflow(
  workflow: { trigger: WorkflowTrigger; nodes: WorkflowNode[]; edges: WorkflowEdge[] },
  triggerPayload: Record<string, unknown>,
  run: NodeRunner,
  options: { maxNodes?: number } = {},
): WorkflowExecution {
  const { trigger, nodes, edges } = workflow;
  const context: Record<string, unknown> = { ...triggerPayload };
  const nodeResults: NodeExecution[] = [];

  // Trigger filters decide whether the workflow runs at all. A filtered run is
  // a success, not a failure — it is the filter doing its job.
  for (const filter of trigger.filters) {
    if (!evaluateFilter(filter, context)) {
      return {
        status: 'filtered',
        nodeResults: [],
        context,
        error: `Filtered out: ${filter.field} ${filter.operator} ${filter.value} did not match.`,
      };
    }
  }

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const outgoing = new Map<ID, WorkflowEdge[]>();
  const incoming = new Map<ID, WorkflowEdge[]>();
  for (const edge of edges) {
    outgoing.set(edge.from, [...(outgoing.get(edge.from) ?? []), edge]);
    incoming.set(edge.to, [...(incoming.get(edge.to) ?? []), edge]);
  }

  const executed = new Set<ID>();
  const maxNodes = options.maxNodes ?? 50;
  let failure: string | undefined;

  const walk = (nodeId: ID): void => {
    if (failure) return;
    if (executed.has(nodeId)) return;
    if (nodeResults.length >= maxNodes) {
      failure = `Stopped after ${maxNodes} steps — the workflow may loop.`;
      return;
    }

    const node = byId.get(nodeId);
    if (!node) return;
    executed.add(nodeId);

    const startedAt = Date.now();
    let taken: string | undefined;

    if (node.kind === 'condition') {
      // The condition's own config is the comparison.
      const passed = evaluateFilter(
        {
          field: String(node.config.field ?? ''),
          operator: String(node.config.op ?? 'eq'),
          value: node.config.value as string | number | boolean,
        },
        context,
      );
      taken = passed ? 'true' : 'false';
      nodeResults.push({
        nodeId,
        status: 'succeeded',
        durationMs: Date.now() - startedAt,
        output: `${node.config.field} ${node.config.op} ${node.config.value} → ${passed ? 'yes' : 'no'}`,
      });
    } else {
      const result = run(node, context);
      if (result.produced) Object.assign(context, result.produced);

      nodeResults.push({
        nodeId,
        status: result.ok ? 'succeeded' : 'failed',
        durationMs: Date.now() - startedAt,
        output: result.output,
        produced: result.produced,
      });

      if (!result.ok) {
        // One failed step stops the flow. Continuing would run later steps
        // against a context missing what this one was supposed to produce.
        failure = `“${node.label}” failed: ${result.output ?? 'no reason given'}`;
        return;
      }
    }

    for (const edge of outgoing.get(nodeId) ?? []) {
      // On a condition, follow only the branch that was taken. An unlabelled
      // edge out of a condition is treated as the "yes" path, which is what a
      // builder produces before anyone touches the branch labels.
      if (taken !== undefined && (edge.branch ?? 'true') !== taken) {
        markSkipped(edge.to);
        continue;
      }
      walk(edge.to);
    }
  };

  /** Record an untaken subtree so the trace shows it was considered. */
  const markSkipped = (nodeId: ID): void => {
    if (executed.has(nodeId)) return;
    executed.add(nodeId);
    const node = byId.get(nodeId);
    if (!node) return;

    nodeResults.push({ nodeId, status: 'skipped', durationMs: 0, output: 'Branch not taken' });
    for (const edge of outgoing.get(nodeId) ?? []) markSkipped(edge.to);
  };

  const entryNodes = nodes.filter((node) => (incoming.get(node.id) ?? []).length === 0);
  for (const node of entryNodes) walk(node.id);

  return {
    status: failure ? 'failed' : 'succeeded',
    nodeResults,
    context,
    error: failure,
  };
}

/**
 * Lay out a graph left to right by depth.
 *
 * The builder writes explicit positions once a node is dragged, but a workflow
 * created from a template or by adding steps in sequence has none worth
 * keeping. Deriving them from the graph means "add a step" never drops a node
 * on top of another one.
 */
export function autoLayout(
  nodes: WorkflowNode[],
  edges: WorkflowEdge[],
): Record<ID, { x: number; y: number }> {
  const incoming = new Map<ID, number>();
  const outgoing = new Map<ID, WorkflowEdge[]>();
  for (const node of nodes) incoming.set(node.id, 0);
  for (const edge of edges) {
    incoming.set(edge.to, (incoming.get(edge.to) ?? 0) + 1);
    outgoing.set(edge.from, [...(outgoing.get(edge.from) ?? []), edge]);
  }

  const depth = new Map<ID, number>();
  const queue: ID[] = nodes.filter((node) => (incoming.get(node.id) ?? 0) === 0).map((node) => node.id);
  for (const id of queue) depth.set(id, 0);

  const remaining = new Map(incoming);
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const edge of outgoing.get(current) ?? []) {
      // A node sits one column right of its deepest parent, so an edge that
      // skips a column still lands to the right of everything feeding it.
      depth.set(edge.to, Math.max(depth.get(edge.to) ?? 0, (depth.get(current) ?? 0) + 1));
      const left = (remaining.get(edge.to) ?? 1) - 1;
      remaining.set(edge.to, left);
      if (left === 0) queue.push(edge.to);
    }
  }

  // Anything still unplaced is in a cycle; park it in a final column rather
  // than dropping it, so the canvas can render the problem the validator names.
  const maxDepth = Math.max(0, ...[...depth.values()]);
  for (const node of nodes) {
    if (!depth.has(node.id)) depth.set(node.id, maxDepth + 1);
  }

  const byColumn = new Map<number, ID[]>();
  for (const node of nodes) {
    const column = depth.get(node.id)!;
    byColumn.set(column, [...(byColumn.get(column) ?? []), node.id]);
  }

  const positions: Record<ID, { x: number; y: number }> = {};
  for (const [column, ids] of byColumn) {
    ids.forEach((id, row) => {
      positions[id] = {
        x: column * 260,
        // Centre each column vertically around zero so a branch reads as a fork
        // rather than everything hanging below the first row.
        y: (row - (ids.length - 1) / 2) * 130,
      };
    });
  }

  return positions;
}

/** A workflow is safe to activate when nothing is an error. */
export function canActivate(problems: WorkflowProblem[]): boolean {
  return !problems.some((problem) => problem.severity === 'error');
}

/** Summarise a graph in one line, for list views. */
export function describeWorkflow(workflow: Pick<Workflow, 'trigger' | 'nodes'>): string {
  const trigger =
    workflow.trigger.kind === 'event'
      ? `When ${workflow.trigger.spec.replace(/[._]/g, ' ')}`
      : workflow.trigger.kind === 'schedule'
        ? `On a schedule (${workflow.trigger.spec})`
        : workflow.trigger.kind === 'webhook'
          ? 'On an inbound webhook'
          : 'Run manually';

  const apps = [...new Set(workflow.nodes.map((node) => node.app))].filter((app) => app !== 'peek');
  const steps = `${workflow.nodes.length} ${workflow.nodes.length === 1 ? 'step' : 'steps'}`;

  return apps.length > 0 ? `${trigger} · ${steps} · ${apps.join(', ')}` : `${trigger} · ${steps}`;
}
