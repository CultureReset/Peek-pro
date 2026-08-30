import type { ID, ISODateTime, Workflow, WorkflowNode, WorkflowRun } from '@peek/core';
import {
  addDays,
  autoLayout,
  canActivate,
  executeWorkflow,
  validateWorkflow,
} from '@peek/core';
import type { Repository } from './repository';
import { audit, fail, nextId, ok } from './mutations';
import type { MutationContext, MutationResult } from './mutations';
import { runAgent } from './agent-executor';

/**
 * Workflow execution against the repository.
 *
 * `@peek/core` walks the graph and decides which branch to take; this supplies
 * the function that makes each node actually do something.
 *
 * The split between `peek.*` operations and third-party ones is real here in a
 * way it is not in the builder: Peek operations read and write this database,
 * while an app node describes a call this replica does not make. Both record
 * what they did, and an app node says plainly that it was simulated rather than
 * reporting a success it did not have.
 */

/* ------------------------------------------------------------------ *
 * Node execution
 * ------------------------------------------------------------------ */

function runPeekNode(
  repo: Repository,
  node: WorkflowNode,
  context: Record<string, unknown>,
  ctx: MutationContext,
  now: ISODateTime,
): { ok: boolean; output?: string; produced?: Record<string, unknown> } {
  switch (node.operation) {
    case 'find_bookings': {
      const withinHours = Number(node.config.withinHours ?? 24);
      const until = new Date(new Date(now).getTime() + withinHours * 3_600_000).toISOString();
      const productIds = (node.config.productIds as ID[] | undefined) ?? [];
      const waiverStatus = node.config.waiverStatus as string | undefined;

      const matched = repo.data.bookings.filter((booking) => {
        if (booking.status !== 'confirmed' && booking.status !== 'pending') return false;
        if (booking.startAt < now || booking.startAt > until) return false;
        if (productIds.length > 0 && !booking.items.some((item) => productIds.includes(item.productId))) {
          return false;
        }
        if (waiverStatus && booking.waiverStatus !== waiverStatus) return false;
        return true;
      });

      return {
        ok: true,
        output: `${matched.length} bookings in the next ${withinHours}h`,
        produced: {
          bookingIds: matched.map((booking) => booking.id),
          bookingCount: matched.length,
          // Later nodes branch on this, so expose it as a plain number too.
          customerIds: [...new Set(matched.map((booking) => booking.customerId))],
        },
      };
    }

    case 'find_sessions': {
      const withinHours = Number(node.config.withinHours ?? 24);
      const until = new Date(new Date(now).getTime() + withinHours * 3_600_000).toISOString();
      const productIds = (node.config.productIds as ID[] | undefined) ?? [];

      const matched = repo.data.sessions.filter(
        (session) =>
          session.status === 'scheduled' &&
          session.startAt >= now &&
          session.startAt <= until &&
          (productIds.length === 0 || productIds.includes(session.productId)),
      );

      return {
        ok: true,
        output: `${matched.length} departures in the next ${withinHours}h`,
        produced: {
          sessionIds: matched.map((session) => session.id),
          sessionCount: matched.length,
        },
      };
    }

    case 'get_utilization': {
      const days = Number(node.config.days ?? 14);
      const until = addDays(now, days);
      const sessions = repo.data.sessions.filter(
        (session) => session.startAt >= now && session.startAt <= until,
      );
      const capacity = sessions.reduce((sum, session) => sum + session.capacity, 0);
      const booked = sessions.reduce((sum, session) => sum + session.booked, 0);
      const rate = capacity > 0 ? booked / capacity : 0;

      return {
        ok: true,
        output: `${Math.round(rate * 100)}% over ${days} days`,
        produced: { utilization: Math.round(rate * 100), capacity, booked },
      };
    }

    case 'send_message': {
      const templateId = String(node.config.templateId ?? '');
      const template = repo.data.messageTemplates.find((entry) => entry.id === templateId);
      if (!template) return { ok: false, output: `Template ${templateId} no longer exists.` };

      // Prefer whatever the flow actually selected; fall back to the trigger's
      // own booking so a single-booking event workflow needs no find step.
      const bookingIds =
        (context.bookingIds as ID[] | undefined) ??
        (context.bookingId ? [context.bookingId as ID] : []);
      if (bookingIds.length === 0) {
        return { ok: false, output: 'No bookings in context to message.' };
      }

      repo.data.notifications.unshift({
        id: nextId('ntf'),
        orgId: repo.orgId,
        at: now,
        read: false,
        kind: 'system',
        severity: 'info',
        title: `${template.name} queued for ${bookingIds.length} ${bookingIds.length === 1 ? 'guest' : 'guests'}`,
        body: `Sent by the “${node.label}” step.`,
      });

      return {
        ok: true,
        output: `Queued “${template.name}” to ${bookingIds.length} guests`,
        produced: { messagesSent: bookingIds.length },
      };
    }

    case 'cancel_sessions': {
      const sessionIds = (context.sessionIds as ID[] | undefined) ?? [];
      if (sessionIds.length === 0) {
        return { ok: false, output: 'No departures in context to cancel.' };
      }

      let cancelled = 0;
      for (const sessionId of sessionIds) {
        const session = repo.data.sessions.find((entry) => entry.id === sessionId);
        if (!session || session.status === 'cancelled') continue;
        session.status = 'cancelled';
        session.updatedAt = now;
        cancelled += 1;
      }

      audit(repo, ctx, {
        action: 'workflow.sessions_cancelled',
        entityType: 'session',
        entityId: sessionIds[0]!,
        summary: `“${node.label}” cancelled ${cancelled} departures`,
        metadata: { sessionIds },
      });

      return {
        ok: true,
        output: `Cancelled ${cancelled} departures`,
        produced: { sessionsCancelled: cancelled },
      };
    }

    case 'tag_customer': {
      const tag = String(node.config.tag ?? '');
      const customerIds =
        (context.customerIds as ID[] | undefined) ??
        (context.customerId ? [context.customerId as ID] : []);
      if (customerIds.length === 0) return { ok: false, output: 'No guests in context to tag.' };

      let tagged = 0;
      for (const customerId of customerIds) {
        const customer = repo.index.customerById.get(customerId);
        if (!customer || customer.tags.includes(tag)) continue;
        customer.tags = [...customer.tags, tag];
        customer.updatedAt = now;
        tagged += 1;
      }

      return { ok: true, output: `Tagged ${tagged} guests “${tag}”`, produced: { customersTagged: tagged } };
    }

    case 'apply_discount': {
      const promoCodeId = String(node.config.promoCodeId ?? '');
      const promo = repo.data.promoCodes.find((entry) => entry.id === promoCodeId);
      if (!promo) return { ok: false, output: `Promo code ${promoCodeId} no longer exists.` };

      const bookingIds = (context.bookingIds as ID[] | undefined) ?? [];
      return {
        ok: true,
        output: `Offered ${promo.code} to ${bookingIds.length} bookings`,
        produced: { discountApplied: promo.code },
      };
    }

    case 'run_agent': {
      const agentId = String(node.config.agentId ?? '');
      const agent = repo.index.agentById.get(agentId);
      if (!agent) return { ok: false, output: `Agent ${agentId} no longer exists.` };

      const result = runAgent(repo, agentId, {
        ...ctx,
        actorId: agent.id,
        actorName: agent.name,
        actorType: 'agent',
        now,
      });
      if (!result.ok) return { ok: false, output: result.error };

      return {
        ok: true,
        output: `${agent.name}: ${result.data!.run.summary}`,
        produced: {
          agentActions: result.data!.executed + result.data!.awaitingApproval,
          agentRunId: result.data!.run.id,
        },
      };
    }

    case 'wait': {
      // Nothing sleeps: a delay in a replica that resumes the flow later would
      // need a scheduler. Recording it keeps the trace honest about the gap.
      const minutes = Number(node.config.minutes ?? 0);
      return {
        ok: true,
        output: `Would wait ${minutes} minutes before continuing`,
        produced: { waitedMinutes: minutes },
      };
    }

    default:
      return { ok: false, output: `No implementation for peek.${node.operation}.` };
  }
}

/**
 * A node that calls an installed app.
 *
 * The call is not made — there is no Slack workspace behind this. What is real
 * is the check that the app is actually installed and that the operation is one
 * the install was granted, because a workflow silently pointing at a
 * disconnected integration is the failure mode that matters.
 */
function runAppNode(
  repo: Repository,
  node: WorkflowNode,
): { ok: boolean; output?: string; produced?: Record<string, unknown> } {
  const install = repo.data.appInstalls.find((entry) => entry.appKey === node.app);
  if (!install) {
    return { ok: false, output: `${node.app} is not installed.` };
  }
  if (install.status !== 'installed') {
    // `needs_auth` is the one worth naming: the integration looks connected in
    // the app list and silently drops every call.
    return {
      ok: false,
      output:
        install.status === 'needs_auth'
          ? `The ${node.app} connection needs re-authorising.`
          : `The ${node.app} connection is ${install.status}.`,
    };
  }

  install.runCount += 1;
  install.lastRunAt = new Date().toISOString();

  return {
    ok: true,
    output: `Called ${node.app}.${node.operation} (simulated — no request left this process)`,
    produced: { [`${node.app}Called`]: true },
  };
}

/* ------------------------------------------------------------------ *
 * Running a workflow
 * ------------------------------------------------------------------ */

export interface WorkflowRunOptions {
  triggerPayload?: Record<string, unknown>;
  now?: ISODateTime;
  /** Dry runs execute nothing and are not recorded — for the builder's test button. */
  dryRun?: boolean;
}

export function runWorkflow(
  repo: Repository,
  workflowId: ID,
  ctx: MutationContext,
  options: WorkflowRunOptions = {},
): MutationResult<WorkflowRun> {
  const workflow = repo.data.workflows.find((entry) => entry.id === workflowId);
  if (!workflow) return fail('That workflow no longer exists.');
  if (workflow.status === 'paused' && !options.dryRun) return fail(`“${workflow.name}” is paused.`);

  const problems = validateWorkflow(workflow);
  if (!canActivate(problems)) {
    const first = problems.find((problem) => problem.severity === 'error');
    return fail(`This workflow cannot run: ${first?.message}`);
  }

  const now = options.now ?? ctx.now ?? new Date().toISOString();
  const startedAt = Date.now();

  const execution = executeWorkflow(
    workflow,
    { ...(options.triggerPayload ?? {}), now, orgId: repo.orgId },
    (node, context) => {
      if (options.dryRun) {
        // A dry run still walks the real graph and evaluates real conditions —
        // it just refuses to write. That is what makes it worth running.
        return {
          ok: true,
          output: `Would run ${node.app}.${node.operation}`,
          produced: dryRunOutputs(node),
        };
      }
      return node.app === 'peek'
        ? runPeekNode(repo, node, context, ctx, now)
        : runAppNode(repo, node);
    },
  );

  const run: WorkflowRun = {
    id: nextId('wfr'),
    orgId: repo.orgId,
    workflowId: workflow.id,
    startedAt: now,
    finishedAt: new Date(new Date(now).getTime() + (Date.now() - startedAt)).toISOString(),
    status: execution.status,
    triggerPayload: options.triggerPayload ?? {},
    nodeResults: execution.nodeResults.map((result) => ({
      nodeId: result.nodeId,
      status: result.status,
      durationMs: result.durationMs,
      output: result.output,
    })),
    error: execution.error,
  };

  if (options.dryRun) return ok(run);

  repo.data.workflowRuns.unshift(run);
  workflow.stats.runs += 1;
  workflow.stats.lastRunAt = now;
  if (execution.status === 'succeeded') workflow.stats.successes += 1;
  if (execution.status === 'failed') workflow.stats.failures += 1;
  workflow.updatedAt = now;

  audit(repo, ctx, {
    action: 'workflow.ran',
    entityType: 'workflow',
    entityId: workflow.id,
    summary: `“${workflow.name}” ${execution.status}${execution.error ? `: ${execution.error}` : ''}`,
    metadata: { runId: run.id, steps: execution.nodeResults.length },
  });

  if (execution.status === 'failed') {
    repo.data.notifications.unshift({
      id: nextId('ntf'),
      orgId: repo.orgId,
      at: now,
      read: false,
      kind: 'system',
      severity: 'warning',
      title: `“${workflow.name}” failed`,
      body: execution.error ?? 'A step did not complete.',
      href: '/apps/workflows',
      entityType: 'workflow',
      entityId: workflow.id,
    });
  }

  return ok(run);
}

/**
 * Plausible outputs for a dry run.
 *
 * Real enough that a downstream condition branches the way it would in
 * production — a dry run where every condition takes the same path would not
 * test the graph at all.
 */
function dryRunOutputs(node: WorkflowNode): Record<string, unknown> {
  const operation = node.operation;
  if (operation === 'find_bookings') return { bookingIds: ['bkg_sample'], bookingCount: 3 };
  if (operation === 'find_sessions') return { sessionIds: ['ses_sample'], sessionCount: 2 };
  if (operation === 'get_utilization') return { utilization: 62, capacity: 100, booked: 62 };
  if (operation === 'get_forecast') return { windKt: 28, swellM: 1.4, precipMm: 0, tempC: 19 };
  return {};
}

/* ------------------------------------------------------------------ *
 * Saving
 * ------------------------------------------------------------------ */

export interface WorkflowDraft {
  name: string;
  description?: string;
  status: Workflow['status'];
  trigger: Workflow['trigger'];
  nodes: Workflow['nodes'];
  edges: Workflow['edges'];
}

export function upsertWorkflow(
  repo: Repository,
  draft: WorkflowDraft & { id?: ID },
  ctx: MutationContext,
): MutationResult<Workflow> {
  if (draft.name.trim().length < 1) {
    return fail('Please fix the highlighted fields.', { name: 'Name the workflow.' });
  }

  const problems = validateWorkflow(draft);
  // A draft may be saved broken — that is what draft means. Activating one that
  // cannot run is the thing to refuse.
  if (draft.status === 'active' && !canActivate(problems)) {
    const errors = problems.filter((problem) => problem.severity === 'error');
    return fail(
      `Fix ${errors.length} ${errors.length === 1 ? 'problem' : 'problems'} before turning this on.`,
      { graph: errors.map((problem) => problem.message).join(' ') },
    );
  }

  const now = ctx.now ?? new Date().toISOString();
  const existing = draft.id ? repo.data.workflows.find((entry) => entry.id === draft.id) : undefined;

  // Any node still at the origin has never been placed; lay the graph out
  // rather than stacking new steps on top of each other.
  const needsLayout = draft.nodes.some(
    (node) => !node.position || (node.position.x === 0 && node.position.y === 0),
  );
  const positions = needsLayout ? autoLayout(draft.nodes, draft.edges) : {};
  const nodes = draft.nodes.map((node) => ({
    ...node,
    position: positions[node.id] ?? node.position ?? { x: 0, y: 0 },
  }));

  if (existing) {
    Object.assign(existing, { ...draft, nodes, updatedAt: now });
    audit(repo, ctx, {
      action: 'workflow.updated',
      entityType: 'workflow',
      entityId: existing.id,
      summary: `Updated “${existing.name}” — ${nodes.length} steps, ${existing.status}`,
    });
    return ok(existing);
  }

  const workflow: Workflow = {
    id: nextId('wfl'),
    orgId: repo.orgId,
    createdByUserId: ctx.actorId ?? 'system',
    stats: { runs: 0, successes: 0, failures: 0 },
    createdAt: now,
    updatedAt: now,
    ...draft,
    nodes,
  };
  repo.data.workflows.push(workflow);

  audit(repo, ctx, {
    action: 'workflow.created',
    entityType: 'workflow',
    entityId: workflow.id,
    summary: `Created “${workflow.name}” with ${nodes.length} steps`,
  });

  return ok(workflow);
}

export function deleteWorkflow(
  repo: Repository,
  workflowId: ID,
  ctx: MutationContext,
): MutationResult<{ id: ID }> {
  const index = repo.data.workflows.findIndex((entry) => entry.id === workflowId);
  if (index === -1) return fail('That workflow no longer exists.');

  const workflow = repo.data.workflows[index]!;
  repo.data.workflows.splice(index, 1);

  audit(repo, ctx, {
    action: 'workflow.deleted',
    entityType: 'workflow',
    entityId: workflowId,
    summary: `Deleted “${workflow.name}” after ${workflow.stats.runs} runs`,
  });

  return ok({ id: workflowId });
}

/**
 * Fire every workflow listening for an event.
 *
 * This is what makes workflows part of the platform rather than a screen: the
 * write path calls it, so taking a booking really does post to Slack — or would,
 * if a Slack workspace were behind the app node.
 */
export function dispatchEvent(
  repo: Repository,
  event: string,
  payload: Record<string, unknown>,
  ctx: MutationContext,
): WorkflowRun[] {
  const listening = repo.data.workflows.filter(
    (workflow) =>
      workflow.status === 'active' &&
      workflow.trigger.kind === 'event' &&
      workflow.trigger.spec === event,
  );

  const runs: WorkflowRun[] = [];
  for (const workflow of listening) {
    const result = runWorkflow(repo, workflow.id, ctx, { triggerPayload: { ...payload, event } });
    if (result.ok) runs.push(result.data!);
  }
  return runs;
}
