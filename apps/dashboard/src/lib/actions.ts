'use server';

import { revalidatePath } from 'next/cache';
import { hasPermission } from '@peek/core';
import {
  archiveProduct,
  decideAgentTask,
  executeApprovedTask,
  runAgent,
  runWorkflow,
  upsertWorkflow,
  deleteWorkflow,
  createAvailabilityBlock,
  createProduct,
  deactivateRatePlan,
  deleteAvailabilityBlock,
  deleteAvailabilityRule,
  getRepository,
  upsertAddOn,
  upsertAvailabilityRule,
  upsertCategory,
  upsertFee,
  upsertPolicy,
  updateProduct,
  upsertPricingSchedule,
  upsertRatePlan,
  upsertTaxRate,
} from '@peek/data';
import type {
  AddOnDraft,
  AvailabilityRuleDraft,
  MutationContext,
  MutationResult,
  PolicyDraft,
  ProductDraft,
  RatePlanDraft,
  WorkflowDraft,
} from '@peek/data';
import { getSession } from './session';

/**
 * Configuration server actions.
 *
 * Every one follows the same three steps: resolve who is acting, check they are
 * allowed to, then hand the validated shape to the mutation layer. The
 * permission check lives here rather than in the mutation because the mutation
 * layer is also driven by the agent runtime and by API keys, which carry their
 * own authorization — pushing the check down would either duplicate it or make
 * the mutation refuse the very callers it exists for.
 *
 * Actions return `MutationResult` rather than throwing so a form can render a
 * field-level error without an error boundary swallowing the page.
 */

async function actorContext(required: string): Promise<
  { ok: true; ctx: MutationContext } | { ok: false; result: MutationResult<never> }
> {
  const session = await getSession();
  if (!hasPermission(session.permissions, required)) {
    return {
      ok: false,
      result: {
        ok: false,
        error: `Your role (${session.role.name}) cannot change this. Ask an administrator.`,
      },
    };
  }
  return {
    ok: true,
    ctx: {
      actorId: session.user.id,
      actorName: session.user.name,
      actorType: 'user',
      now: new Date().toISOString(),
    },
  };
}

/**
 * Configuration touches more screens than it lives on: a renamed product shows
 * on the calendar, the manifest and the storefront. Rather than enumerate that
 * per action — and get it wrong the first time somebody adds a screen — revalidate
 * the layout root and let Next re-render what is actually cached.
 */
function revalidateAll(): void {
  revalidatePath('/', 'layout');
}

/* ------------------------------------------------------------------ *
 * Products
 * ------------------------------------------------------------------ */

export async function saveProductAction(
  productId: string | null,
  draft: ProductDraft,
): Promise<MutationResult<{ id: string; slug: string }>> {
  const actor = await actorContext('catalog:edit');
  if (!actor.ok) return actor.result;

  const repo = getRepository();
  const result = productId
    ? updateProduct(repo, productId, draft, actor.ctx)
    : createProduct(repo, draft, actor.ctx);

  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id, slug: result.data!.slug } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

export async function archiveProductAction(
  productId: string,
): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('catalog:edit');
  if (!actor.ok) return actor.result;

  const result = archiveProduct(getRepository(), productId, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

/* ------------------------------------------------------------------ *
 * Rate plans
 * ------------------------------------------------------------------ */

export async function saveRatePlanAction(
  productId: string,
  draft: RatePlanDraft & { id?: string },
  confirmed = false,
): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('catalog:edit');
  if (!actor.ok) return actor.result;

  const result = upsertRatePlan(getRepository(), productId, draft, actor.ctx, { confirmed });
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

export async function deactivateRatePlanAction(
  ratePlanId: string,
): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('catalog:edit');
  if (!actor.ok) return actor.result;

  const result = deactivateRatePlan(getRepository(), ratePlanId, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

/* ------------------------------------------------------------------ *
 * Add-ons and categories
 * ------------------------------------------------------------------ */

export async function saveAddOnAction(
  draft: AddOnDraft & { id?: string },
): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('catalog:edit');
  if (!actor.ok) return actor.result;

  const result = upsertAddOn(getRepository(), draft, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

export async function saveCategoryAction(draft: {
  id?: string;
  name: string;
  description?: string;
}): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('catalog:edit');
  if (!actor.ok) return actor.result;

  const result = upsertCategory(getRepository(), draft, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

/* ------------------------------------------------------------------ *
 * Availability
 * ------------------------------------------------------------------ */

export async function saveAvailabilityRuleAction(
  draft: AvailabilityRuleDraft & { id?: string },
): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('availability:edit');
  if (!actor.ok) return actor.result;

  const result = upsertAvailabilityRule(getRepository(), draft, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

export async function deleteAvailabilityRuleAction(
  ruleId: string,
): Promise<MutationResult<{ id: string; keptSessions: number }>> {
  const actor = await actorContext('availability:edit');
  if (!actor.ok) return actor.result;

  const result = deleteAvailabilityRule(getRepository(), ruleId, actor.ctx);
  if (result.ok) revalidateAll();
  return result;
}

export async function saveAvailabilityBlockAction(draft: {
  productId?: string;
  locationId?: string;
  resourceIds: string[];
  startAt: string;
  endAt: string;
  reason: string;
}): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('availability:edit');
  if (!actor.ok) return actor.result;

  const result = createAvailabilityBlock(getRepository(), draft, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

export async function deleteAvailabilityBlockAction(
  blockId: string,
): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('availability:edit');
  if (!actor.ok) return actor.result;

  const result = deleteAvailabilityBlock(getRepository(), blockId, actor.ctx);
  if (result.ok) revalidateAll();
  return result;
}

/* ------------------------------------------------------------------ *
 * Policies, taxes, fees
 * ------------------------------------------------------------------ */

export async function savePolicyAction(
  draft: PolicyDraft & { id?: string },
): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('settings:edit');
  if (!actor.ok) return actor.result;

  const result = upsertPolicy(getRepository(), draft, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

export async function saveTaxAction(draft: {
  id?: string;
  name: string;
  rateBps: number;
  inclusive: boolean;
  appliesTo: ('base' | 'addons' | 'fees' | 'deposits')[];
  locationIds: string[];
  active: boolean;
}): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('settings:edit');
  if (!actor.ok) return actor.result;

  const result = upsertTaxRate(getRepository(), draft, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

export async function saveFeeAction(draft: {
  id?: string;
  name: string;
  description?: string;
  kind:
    | 'service'
    | 'damage_waiver'
    | 'cleaning'
    | 'delivery'
    | 'late_return'
    | 'fuel'
    | 'processing'
    | 'custom';
  calculation: 'flat' | 'percent' | 'per_participant' | 'per_unit_per_day';
  value: number;
  payer: 'guest' | 'operator';
  taxable: boolean;
  productIds: string[];
  optional: boolean;
  active: boolean;
}): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('settings:edit');
  if (!actor.ok) return actor.result;

  const result = upsertFee(getRepository(), draft, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

/* ------------------------------------------------------------------ *
 * Pricing schedules
 * ------------------------------------------------------------------ */

export async function savePricingScheduleAction(draft: {
  id?: string;
  name: string;
  description?: string;
  productIds: string[];
  rules: Parameters<typeof upsertPricingSchedule>[1]['rules'];
  priority: number;
  active: boolean;
}): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('pricing:edit');
  if (!actor.ok) return actor.result;

  const result = upsertPricingSchedule(getRepository(), draft, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

/* ------------------------------------------------------------------ *
 * Digital workforce
 * ------------------------------------------------------------------ */

/**
 * Run an agent now.
 *
 * The whole run happens inside this request — observe, plan, check guard rails,
 * execute or file. That is honest for a single-process replica; a real
 * deployment would enqueue it and stream the trace back, but the loop itself
 * would be the same function.
 */
export async function runAgentAction(
  agentId: string,
): Promise<MutationResult<{ runId: string; executed: number; awaitingApproval: number; blocked: number; summary: string }>> {
  const actor = await actorContext('workforce:run');
  if (!actor.ok) return actor.result;

  const repo = getRepository();
  const agent = repo.index.agentById.get(agentId);
  if (!agent) return { ok: false, error: 'That agent no longer exists.' };

  // The agent is the actor in the audit trail, not the person who pressed run —
  // that distinction is the point of an audit trail that includes agents.
  const result = runAgent(
    repo,
    agentId,
    { ...actor.ctx, actorId: agent.id, actorName: agent.name, actorType: 'agent' },
    { triggeredBy: 'manual', triggerDetail: `Run on demand by ${actor.ctx.actorName}` },
  );

  if (!result.ok) return { ok: false, error: result.error };
  revalidateAll();

  return {
    ok: true,
    data: {
      runId: result.data!.run.id,
      executed: result.data!.executed,
      awaitingApproval: result.data!.awaitingApproval,
      blocked: result.data!.blocked,
      summary: result.data!.run.summary ?? '',
    },
  };
}

/**
 * Decide one proposal.
 *
 * Approving executes it immediately, because an approval that leaves the action
 * sitting in a queue is indistinguishable from doing nothing. Execution
 * re-validates against current state, so a stale proposal fails loudly rather
 * than applying to a world that has moved on.
 */
export async function decideAgentTaskAction(
  taskId: string,
  decision: 'approved' | 'rejected',
): Promise<MutationResult<{ status: string; result?: string }>> {
  const actor = await actorContext('workforce:approve');
  if (!actor.ok) return actor.result;

  const repo = getRepository();
  const decided = decideAgentTask(repo, taskId, decision, actor.ctx);
  if (!decided.ok) return { ok: false, error: decided.error };

  if (decision === 'rejected') {
    revalidateAll();
    return { ok: true, data: { status: 'rejected' } };
  }

  const executed = executeApprovedTask(repo, taskId, actor.ctx);
  revalidateAll();

  return executed.ok
    ? { ok: true, data: { status: 'executed', result: executed.data!.result } }
    : { ok: false, error: executed.error };
}

/** Pause, resume, or change how much an agent may do unsupervised. */
export async function updateAgentAction(
  agentId: string,
  patch: { status?: 'active' | 'paused'; autonomy?: 'suggest' | 'approve' | 'auto' },
): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('workforce:edit');
  if (!actor.ok) return actor.result;

  const repo = getRepository();
  const agent = repo.index.agentById.get(agentId);
  if (!agent) return { ok: false, error: 'That agent no longer exists.' };

  const before = { status: agent.status, autonomy: agent.autonomy };
  if (patch.status) agent.status = patch.status;
  if (patch.autonomy) agent.autonomy = patch.autonomy;
  agent.updatedAt = actor.ctx.now!;

  repo.data.auditEvents.unshift({
    id: `aud_${Date.now().toString(36)}`,
    orgId: repo.orgId,
    at: actor.ctx.now!,
    actorId: actor.ctx.actorId ?? 'system',
    actorName: actor.ctx.actorName,
    actorType: 'user',
    action: 'agent.updated',
    entityType: 'agent',
    entityId: agent.id,
    summary:
      patch.autonomy && patch.autonomy !== before.autonomy
        ? `Changed ${agent.name}'s autonomy from ${before.autonomy} to ${patch.autonomy}`
        : `${agent.status === 'paused' ? 'Paused' : 'Resumed'} ${agent.name}`,
  });

  revalidateAll();
  return { ok: true, data: { id: agent.id } };
}

/* ------------------------------------------------------------------ *
 * Workflows
 * ------------------------------------------------------------------ */

export async function saveWorkflowAction(
  draft: WorkflowDraft & { id?: string },
): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('apps:edit');
  if (!actor.ok) return actor.result;

  const result = upsertWorkflow(getRepository(), draft, actor.ctx);
  if (result.ok) revalidateAll();
  return result.ok
    ? { ok: true, data: { id: result.data!.id } }
    : { ok: false, error: result.error, fieldErrors: result.fieldErrors };
}

export async function deleteWorkflowAction(
  workflowId: string,
): Promise<MutationResult<{ id: string }>> {
  const actor = await actorContext('apps:edit');
  if (!actor.ok) return actor.result;

  const result = deleteWorkflow(getRepository(), workflowId, actor.ctx);
  if (result.ok) revalidateAll();
  return result;
}

/**
 * Run a workflow, for real or as a dry run.
 *
 * A dry run walks the same graph and evaluates the same conditions — it just
 * refuses to write. That is what makes it worth having: it exercises the
 * branching, which is where workflows actually go wrong.
 */
export async function runWorkflowAction(
  workflowId: string,
  dryRun: boolean,
): Promise<
  MutationResult<{
    status: string;
    error?: string;
    steps: { nodeId: string; status: string; output?: string }[];
  }>
> {
  const actor = await actorContext(dryRun ? 'apps:view' : 'apps:edit');
  if (!actor.ok) return actor.result;

  const result = runWorkflow(getRepository(), workflowId, actor.ctx, { dryRun });
  if (!result.ok) return { ok: false, error: result.error };
  if (!dryRun) revalidateAll();

  return {
    ok: true,
    data: {
      status: result.data!.status,
      error: result.data!.error,
      steps: result.data!.nodeResults.map((node) => ({
        nodeId: node.nodeId,
        status: node.status,
        output: node.output,
      })),
    },
  };
}
