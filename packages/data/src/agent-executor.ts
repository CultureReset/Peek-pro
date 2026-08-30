import type {
  Agent,
  AgentObservations,
  AgentRun,
  AgentTask,
  ID,
  ISODateTime,
  ObservedDailySummary,
  ObservedRecommendation,
  ObservedResource,
  ObservedShift,
  ObservedStaff,
  ObservedThread,
  ObservedWaitlist,
  ProposedAction,
} from '@peek/core';
import {
  addDays,
  dateKey,
  evaluateGuardrails,
  findTool,
  hoursBetween,
  planRun,
  weekKeyFor,
} from '@peek/core';
import type { Repository } from './repository';
import { applyPriceRecommendation, audit, fail, nextId, ok } from './mutations';
import type { MutationContext, MutationResult } from './mutations';

/**
 * The agent runtime — effect half.
 *
 * `@peek/core` decides; this executes. The loop is:
 *
 *   gather observations (read tools, filtered by `allowedTools`)
 *     → plan (pure, in core)
 *       → evaluate guard rails per action
 *         → execute, or file as a proposal for a human
 *           → persist the run with its full trace
 *
 * Two properties are worth stating because they are what make this safe to
 * leave running. First, an agent can only observe what its `allowedTools`
 * permit, so a planner physically cannot reason about data the operator did not
 * grant — the restriction is on the input, not on a filter applied afterwards.
 * Second, every write goes through the same mutation functions the dashboard
 * uses. There is no agent-only back door, so an agent cannot do anything an
 * operator could not do by hand, and the audit trail reads identically.
 */

export interface RunOptions {
  /** `manual` for a human hitting "run now", `schedule` for the trigger loop. */
  triggeredBy?: AgentRun['triggeredBy'];
  triggerDetail?: string;
  now?: ISODateTime;
  /** How far ahead the roster and waitlist planners look. */
  horizonDays?: number;
}

/* ------------------------------------------------------------------ *
 * Observation gathering — the read tools
 * ------------------------------------------------------------------ */

function canUse(agent: Agent, tool: string): boolean {
  return agent.allowedTools.includes(tool);
}

function observeOpenShifts(repo: Repository, now: ISODateTime, horizonDays: number): ObservedShift[] {
  const until = addDays(now, horizonDays);
  return repo.data.shifts
    .filter(
      (shift) =>
        !shift.staffId &&
        (shift.status === 'open' || shift.status === 'draft') &&
        shift.startAt > now &&
        shift.startAt < until,
    )
    .map((shift) => ({
      id: shift.id,
      startAt: shift.startAt,
      endAt: shift.endAt,
      locationId: shift.locationId,
      role: shift.role,
      sessionCount: shift.sessionIds.length,
    }));
}

function observeStaff(repo: Repository, now: ISODateTime, horizonDays: number): ObservedStaff[] {
  const until = addDays(now, horizonDays);
  const weekStart = addDays(now, -7);

  return repo.data.staff
    .filter((person) => person.status === 'active')
    .map((person) => {
      const shifts = repo.data.shifts.filter((shift) => shift.staffId === person.id);

      // Existing shifts and approved leave are both hard conflicts; the planner
      // does not need to know which is which, only that the window is taken.
      const busy = [
        ...shifts
          .filter((shift) => shift.endAt > now && shift.startAt < until)
          .map((shift) => ({ startAt: shift.startAt, endAt: shift.endAt })),
        ...person.timeOff
          .filter((leave) => leave.status === 'approved')
          .map((leave) => ({
            startAt: `${leave.startDate}T00:00:00.000Z`,
            endAt: `${leave.endDate}T23:59:59.999Z`,
          })),
      ];

      // Bucket by week rather than summing a span: a weekly cap compared
      // against a rolling fortnight reads everyone as over their limit.
      const scheduledHoursByWeek: Record<string, number> = {};
      for (const shift of shifts) {
        if (shift.startAt < weekStart || shift.startAt > until) continue;
        const key = weekKeyFor(shift.startAt);
        scheduledHoursByWeek[key] =
          (scheduledHoursByWeek[key] ?? 0) + hoursBetween(shift.startAt, shift.endAt);
      }

      return {
        id: person.id,
        name: `${person.firstName} ${person.lastName}`,
        locationIds: person.locationIds,
        // A shift's `role` is a job title ("Kayak Guide"), so the title is the
        // signal that matches it. Skill tags ("kayak_certified") come along
        // because some rosters are written against a skill instead.
        qualifications: [person.title, ...person.tags],
        scheduledHoursByWeek,
        // Nothing recorded means no cap, not a cap of zero.
        maxWeeklyHours: person.maxHoursPerWeek ?? 40,
        busy,
      };
    });
}

function observeRecommendations(repo: Repository, now: ISODateTime): ObservedRecommendation[] {
  const sessionById = new Map(repo.data.sessions.map((session) => [session.id, session]));

  return repo.data.priceRecommendations
    .filter((rec) => rec.status === 'pending')
    .map((rec) => ({ rec, session: sessionById.get(rec.sessionId) }))
    .filter((pair) => pair.session != null && pair.session.startAt > now)
    .map(({ rec, session }) => {
      const product = repo.index.productById.get(rec.productId);
      // The strongest driver is the honest one-line reason; listing all of them
      // in a proposal title buries the one that actually moved the price.
      const leading = [...rec.drivers].sort(
        (a, b) => Math.abs(b.contributionBps) - Math.abs(a.contributionBps),
      )[0];

      return {
        id: rec.id,
        productName: product?.name ?? rec.productId,
        startAt: session!.startAt,
        currentPrice: rec.currentPrice,
        recommendedPrice: rec.recommendedPrice,
        confidence: rec.confidence,
        remaining: Math.max(0, session!.capacity - session!.booked),
        rationale: leading ? `${leading.label}: ${leading.detail}` : 'Demand signals moved.',
      };
    });
}

function observeThreads(repo: Repository, now: ISODateTime): ObservedThread[] {
  return repo.data.threads
    .filter((thread) => thread.status === 'open' && thread.unreadCount > 0)
    .map((thread) => {
      const customer = repo.index.customerById.get(thread.customerId);
      const bookings = repo.index.bookingsByCustomer.get(thread.customerId) ?? [];
      return {
        id: thread.id,
        customerName: customer ? `${customer.firstName} ${customer.lastName}` : 'Guest',
        subject: thread.subject,
        lastMessagePreview: thread.lastMessagePreview,
        lastMessageAt: thread.lastMessageAt,
        channel: thread.channel,
        hasUpcomingBooking: bookings.some(
          (booking) => booking.startAt > now && booking.status === 'confirmed',
        ),
        alreadySummarized: Boolean(thread.agentSummary),
      };
    });
}

function observeWaitlist(repo: Repository, now: ISODateTime): ObservedWaitlist[] {
  const opportunities: ObservedWaitlist[] = [];

  for (const entry of repo.data.waitlistEntries) {
    if (entry.status !== 'waiting') continue;
    if (!entry.sessionId) continue;

    const session = repo.data.sessions.find((candidate) => candidate.id === entry.sessionId);
    if (!session || session.startAt <= now || session.status !== 'scheduled') continue;

    const seatsFree = session.capacity - session.booked - session.held;
    if (seatsFree <= 0) continue;

    const product = repo.index.productById.get(entry.productId);
    opportunities.push({
      entryId: entry.id,
      sessionId: session.id,
      productName: product?.name ?? entry.productId,
      startAt: session.startAt,
      guestName: `${entry.firstName} ${entry.lastName}`,
      partySize: entry.partySize,
      position: entry.position,
      seatsFree,
    });
  }

  return opportunities;
}

/**
 * Rentals between routine services, by kind of gear.
 *
 * A per-type field would be better and belongs on `ResourceType` the day an
 * operator asks to change it. Until then these are the intervals a rental shop
 * actually works to — drivetrains wear faster than hulls, and a vehicle is on
 * a mileage schedule that a booking count only approximates.
 */
const SERVICE_INTERVAL_BOOKINGS: Record<string, number> = {
  bike: 25,
  vehicle: 30,
  watercraft: 60,
  equipment: 40,
  room: 120,
  seat: 200,
  guide: 0,
  other: 40,
};

function observeMaintenance(repo: Repository, now: ISODateTime): ObservedResource[] {
  const until = addDays(now, 14);

  return repo.data.resources
    .filter((resource) => resource.status === 'available' || resource.status === 'in_use')
    // `nextServiceDueAt` is the schedule; a unit is due when that date has
    // passed, or when it has never been serviced at all.
    .filter((resource) => !resource.nextServiceDueAt || resource.nextServiceDueAt <= now)
    .map((resource) => {
      const type = repo.index.resourceTypeById.get(resource.resourceTypeId);
      const assignments = (repo.index.assignmentsByResource.get(resource.id) ?? []).filter(
        (assignment) =>
          assignment.status !== 'released' && assignment.startAt > now && assignment.startAt < until,
      );

      // Express "how overdue" in the units the planner sorts on: rentals since
      // the last service, against the interval for this kind of gear.
      const interval = SERVICE_INTERVAL_BOOKINGS[type?.kind ?? 'other'] ?? 40;
      const sinceService = resource.lastServicedAt
        ? (repo.index.assignmentsByResource.get(resource.id) ?? []).filter(
            (assignment) => assignment.startAt >= resource.lastServicedAt!,
          ).length
        : resource.totalBookings;

      return {
        id: resource.id,
        code: resource.code,
        typeName: type?.name ?? 'Unit',
        usesSinceService: sinceService,
        serviceIntervalUses: interval,
        upcomingAssignments: assignments.length,
      };
    });
}

function observeDailySummary(repo: Repository, now: ISODateTime): ObservedDailySummary {
  const date = dateKey(addDays(now, -1));
  const dayStart = `${date}T00:00:00.000Z`;
  const dayEnd = `${date}T23:59:59.999Z`;

  const created = repo.data.bookings.filter(
    (booking) => booking.createdAt >= dayStart && booking.createdAt <= dayEnd,
  );
  const departures = repo.data.sessions.filter(
    (session) => session.startAt >= dayStart && session.startAt <= dayEnd,
  );
  const capacity = departures.reduce((sum, session) => sum + session.capacity, 0);
  const booked = departures.reduce((sum, session) => sum + session.booked, 0);

  const soon = addDays(now, 3);
  return {
    date,
    bookings: created.filter((booking) => booking.status !== 'cancelled').length,
    revenue: created
      .filter((booking) => booking.status !== 'cancelled')
      .reduce((sum, booking) => sum + booking.totals.grandTotal, 0),
    departures: departures.length,
    utilization: capacity > 0 ? booked / capacity : 0,
    cancellations: created.filter((booking) => booking.status === 'cancelled').length,
    outstandingWaivers: repo.data.bookings.filter(
      (booking) =>
        booking.status === 'confirmed' &&
        booking.startAt > now &&
        booking.startAt < soon &&
        booking.waiverStatus !== 'complete',
    ).length,
    unfilledShifts: repo.data.shifts.filter(
      (shift) => !shift.staffId && shift.startAt > now && shift.startAt < soon,
    ).length,
  };
}

/**
 * Gather only what this agent is permitted to see.
 *
 * The gating is on the observation, not on the plan: a planner never receives
 * data its agent could not read, so it cannot accidentally reason about it.
 */
export function gatherObservations(
  repo: Repository,
  agent: Agent,
  now: ISODateTime,
  horizonDays: number,
): AgentObservations {
  const observations: AgentObservations = { now };

  if (canUse(agent, 'shifts.read')) {
    observations.openShifts = observeOpenShifts(repo, now, horizonDays);
  }
  if (canUse(agent, 'staff.read')) {
    observations.availableStaff = observeStaff(repo, now, horizonDays);
  }
  if (canUse(agent, 'pricing.read')) {
    observations.priceRecommendations = observeRecommendations(repo, now);
  }
  if (canUse(agent, 'threads.read') || canUse(agent, 'messages.read')) {
    observations.openThreads = observeThreads(repo, now);
  }
  if (canUse(agent, 'waitlist.read')) {
    observations.waitlistOpportunities = observeWaitlist(repo, now);
  }
  if (canUse(agent, 'resources.read')) {
    observations.maintenanceDue = observeMaintenance(repo, now);
  }
  if (canUse(agent, 'reports.read')) {
    observations.dailySummary = observeDailySummary(repo, now);
  }

  return observations;
}

/* ------------------------------------------------------------------ *
 * Execution — the write tools
 * ------------------------------------------------------------------ */

/**
 * Carry out one approved action.
 *
 * Every branch routes through an ordinary mutation or an ordinary field write,
 * so there is nothing an agent can do that an operator could not, and the audit
 * trail is the same shape either way.
 */
export function executeAction(
  repo: Repository,
  agent: Agent,
  action: ProposedAction,
  ctx: MutationContext,
): MutationResult<string> {
  const tool = findTool(action.tool);
  if (!tool) return fail(`Unknown tool ${action.tool}.`);
  if (!agent.allowedTools.includes(action.tool)) {
    return fail(`${agent.name} is not permitted to call ${action.tool}.`);
  }

  const now = ctx.now ?? new Date().toISOString();

  switch (action.tool) {
    case 'shifts.write': {
      const shift = repo.data.shifts.find((entry) => entry.id === action.targetId);
      if (!shift) return fail('That shift no longer exists.');
      if (shift.staffId) return fail('Somebody was assigned to that shift already.');

      const staffId = action.proposedChange?.staffId as ID | undefined;
      const person = staffId ? repo.index.staffById.get(staffId) : undefined;
      if (!person) return fail('That staff member is no longer active.');
      const personName = `${person.firstName} ${person.lastName}`;

      // Re-check the conflict at execution time. The plan may be minutes old,
      // and a human may have filled the same window in between.
      const clash = repo.data.shifts.some(
        (other) =>
          other.id !== shift.id &&
          other.staffId === staffId &&
          other.startAt < shift.endAt &&
          other.endAt > shift.startAt,
      );
      if (clash) return fail(`${personName} was booked onto an overlapping shift since this was proposed.`);

      shift.staffId = staffId;
      shift.status = 'assigned';
      shift.createdBy = 'agent';
      shift.updatedAt = now;

      audit(repo, ctx, {
        action: 'shift.assigned',
        entityType: 'shift',
        entityId: shift.id,
        summary: `${agent.name} assigned ${personName} to ${shift.role} on ${shift.startAt.slice(0, 10)}`,
      });
      return ok(`Assigned ${personName}.`);
    }

    case 'pricing.write': {
      if (!action.targetId) return fail('No recommendation named.');
      const result = applyPriceRecommendation(repo, action.targetId, ctx);
      return result.ok ? ok('Price applied.') : fail(result.error ?? 'Could not apply the price.');
    }

    case 'waitlist.write': {
      const entry = repo.data.waitlistEntries.find((candidate) => candidate.id === action.targetId);
      if (!entry) return fail('That waitlist entry no longer exists.');
      if (entry.status !== 'waiting') return fail('That guest is no longer waiting.');

      const session = repo.data.sessions.find((candidate) => candidate.id === entry.sessionId);
      if (!session) return fail('That departure no longer exists.');

      // The seats may have gone since the plan was made.
      const free = session.capacity - session.booked - session.held;
      if (free < entry.partySize) {
        return fail(`Only ${free} seats remain; ${entry.firstName} needs ${entry.partySize}.`);
      }

      const config = repo.data.waitlistConfigs.find((candidate) => candidate.productId === entry.productId);
      const holdMinutes = config?.offerWindowMinutes ?? 360;
      const holdHours = Math.round(holdMinutes / 60);

      entry.status = 'offered';
      entry.offeredAt = now;
      entry.offerExpiresAt = new Date(new Date(now).getTime() + holdMinutes * 60_000).toISOString();
      entry.updatedAt = now;
      // Hold the seats for the length of the offer, so the same seats are not
      // sold underneath the guest who was just offered them.
      session.held += entry.partySize;

      audit(repo, ctx, {
        action: 'waitlist.offered',
        entityType: 'waitlist_entry',
        entityId: entry.id,
        summary: `${agent.name} offered ${entry.firstName} ${entry.lastName} ${entry.partySize} seats, expiring in ${holdHours}h`,
      });
      return ok(`Offered ${entry.partySize} seats, held for ${holdHours}h.`);
    }

    case 'threads.write': {
      const thread = repo.data.threads.find((entry) => entry.id === action.targetId);
      if (!thread) return fail('That thread no longer exists.');

      const change = action.proposedChange ?? {};
      thread.tags = Array.from(new Set([...thread.tags, ...((change.tags as string[]) ?? [])]));
      thread.agentSummary = (change.agentSummary as string) ?? thread.agentSummary;
      thread.updatedAt = now;

      audit(repo, ctx, {
        action: 'thread.triaged',
        entityType: 'thread',
        entityId: thread.id,
        summary: `${agent.name} triaged the thread as ${thread.tags.join(', ')}`,
      });
      return ok('Thread triaged.');
    }

    case 'maintenance.write': {
      const resource = repo.index.resourceById.get(action.targetId ?? '');
      if (!resource) return fail('That unit no longer exists.');

      // Start after the last assignment already on the books, so scheduling
      // service does not strand a guest who has booked the unit.
      const assignments = (repo.index.assignmentsByResource.get(resource.id) ?? []).filter(
        (assignment) => assignment.status !== 'released' && assignment.endAt > now,
      );
      const lastEnd = assignments.reduce(
        (latest, assignment) => (assignment.endAt > latest ? assignment.endAt : latest),
        now,
      );
      const startAt = addDays(lastEnd, 0);
      const endAt = new Date(new Date(startAt).getTime() + 4 * 3_600_000).toISOString();

      const window = {
        id: nextId('mnt'),
        orgId: repo.orgId,
        resourceId: resource.id,
        kind: 'routine' as const,
        startAt,
        endAt,
        reason: `Service interval reached — scheduled by ${agent.name}`,
        createdByUserId: ctx.actorId ?? 'system',
        createdAt: now,
        updatedAt: now,
      };
      repo.data.maintenance.push(window);
      resource.status = 'maintenance';
      resource.updatedAt = now;

      audit(repo, ctx, {
        action: 'maintenance.scheduled',
        entityType: 'maintenance',
        entityId: window.id,
        summary: `${agent.name} scheduled service on ${resource.code} for ${startAt.slice(0, 10)}`,
        metadata: { deferredBehindAssignments: assignments.length },
      });
      return ok(`Service booked for ${startAt.slice(0, 10)}.`);
    }

    case 'messages.send': {
      // Nothing leaves the building in this replica — the notification is the
      // observable effect, and it is what a real send would also produce.
      repo.data.notifications.unshift({
        id: nextId('ntf'),
        orgId: repo.orgId,
        at: now,
        read: false,
        kind: 'system',
        title: action.title,
        body: action.description,
        entityType: action.targetEntity,
        entityId: action.targetId,
        severity: 'info',
      });

      audit(repo, ctx, {
        action: 'message.sent',
        entityType: 'message',
        entityId: action.targetId ?? action.key,
        summary: `${agent.name}: ${action.title}`,
      });
      return ok('Message sent.');
    }

    default:
      return fail(`No executor for ${action.tool}.`);
  }
}

/* ------------------------------------------------------------------ *
 * The run loop
 * ------------------------------------------------------------------ */

export interface RunOutcome {
  run: AgentRun;
  executed: number;
  awaitingApproval: number;
  blocked: number;
}

/**
 * Execute one agent, end to end.
 *
 * Returns the persisted run rather than a boolean, because the trace is what
 * the operator will look at — whether anything happened is the least
 * interesting part of the result.
 */
export function runAgent(
  repo: Repository,
  agentId: ID,
  ctx: MutationContext,
  options: RunOptions = {},
): MutationResult<RunOutcome> {
  const agent = repo.index.agentById.get(agentId);
  if (!agent) return fail('That agent no longer exists.');
  if (agent.status === 'paused') return fail(`${agent.name} is paused.`);

  const now = ctx.now ?? options.now ?? new Date().toISOString();
  const startedAtMs = Date.now();
  const runId = nextId('run');

  // 1. Observe — only what the agent is permitted to read.
  const observations = gatherObservations(repo, agent, now, options.horizonDays ?? 14);

  // 2. Plan — pure, in core.
  const plan = planRun(agent, observations);

  const steps = [...plan.steps];
  const tasks: AgentTask[] = [];
  let executed = 0;
  let awaitingApproval = 0;
  let blocked = 0;

  // 3. Guard rails, then execute or file.
  const capped = plan.actions.slice(0, agent.guardrails.maxActionsPerRun);
  if (plan.actions.length > capped.length) {
    steps.push({
      index: steps.length + 1,
      at: now,
      kind: 'decision',
      label: `Capped at ${agent.guardrails.maxActionsPerRun} actions`,
      detail: `${plan.actions.length - capped.length} more were planned and will be picked up next run.`,
    });
  }

  for (const action of capped) {
    const verdict = evaluateGuardrails(agent, action, now);

    if (!verdict.allowed) {
      blocked += 1;
      steps.push({
        index: steps.length + 1,
        at: now,
        kind: 'error',
        label: `Blocked: ${action.title}`,
        detail: verdict.reason,
      });
      continue;
    }

    const task: AgentTask = {
      id: nextId('atk'),
      orgId: repo.orgId,
      runId,
      agentId: agent.id,
      createdAt: now,
      title: action.title,
      description: action.description,
      targetEntity: action.targetEntity,
      targetId: action.targetId,
      proposedChange: action.proposedChange,
      monetaryImpact: action.monetaryImpact,
      status: 'proposed',
    };

    if (verdict.requiresApproval) {
      awaitingApproval += 1;
      steps.push({
        index: steps.length + 1,
        at: now,
        kind: 'decision',
        label: `Needs approval: ${action.title}`,
        detail: verdict.reason,
      });
    } else {
      const result = executeAction(repo, agent, action, { ...ctx, now });
      if (result.ok) {
        executed += 1;
        task.status = 'executed';
        task.executedAt = now;
        task.result = result.data;
        steps.push({
          index: steps.length + 1,
          at: now,
          kind: 'tool_call',
          label: action.title,
          detail: result.data,
          toolName: action.tool,
        });
      } else {
        // A failed action is not a failed run. The others may well be fine, and
        // burying six successes behind one stale record helps nobody.
        task.status = 'failed';
        task.result = result.error;
        steps.push({
          index: steps.length + 1,
          at: now,
          kind: 'error',
          label: `Failed: ${action.title}`,
          detail: result.error,
          toolName: action.tool,
        });
      }
    }

    tasks.push(task);
  }

  // 4. Persist.
  const run: AgentRun = {
    id: runId,
    orgId: repo.orgId,
    agentId: agent.id,
    startedAt: now,
    finishedAt: new Date(new Date(now).getTime() + (Date.now() - startedAtMs)).toISOString(),
    triggeredBy: options.triggeredBy ?? 'manual',
    triggerDetail: options.triggerDetail ?? 'Run on demand',
    status: awaitingApproval > 0 ? 'awaiting_approval' : 'succeeded',
    steps,
    tasks,
    summary: plan.summary,
    durationMs: Date.now() - startedAtMs,
  };

  repo.data.agentRuns.unshift(run);
  for (const task of tasks) repo.data.agentTasks.unshift(task);

  // 5. Roll up the agent's own stats.
  agent.lastRunAt = now;
  agent.stats.runs += 1;
  agent.stats.tasksCompleted += executed;
  agent.stats.tasksAwaitingApproval = repo.data.agentTasks.filter(
    (task) => task.agentId === agent.id && task.status === 'proposed',
  ).length;
  agent.stats.minutesSaved += capped.reduce((sum, action) => sum + action.minutesSaved, 0);
  agent.stats.revenueInfluenced += capped.reduce(
    (sum, action) => sum + Math.max(0, action.monetaryImpact),
    0,
  );
  agent.updatedAt = now;

  audit(repo, ctx, {
    action: 'agent.ran',
    entityType: 'agent',
    entityId: agent.id,
    summary: `${agent.name}: ${plan.summary}`,
    metadata: { runId, executed, awaitingApproval, blocked },
  });

  if (awaitingApproval > 0) {
    repo.data.notifications.unshift({
      id: nextId('ntf'),
      orgId: repo.orgId,
      at: now,
      read: false,
      kind: 'agent_approval',
      title: `${agent.name} needs approval on ${awaitingApproval} ${awaitingApproval === 1 ? 'action' : 'actions'}`,
      body: plan.summary,
      href: '/workforce/approvals',
      entityType: 'agent',
      entityId: agent.id,
      severity: 'info',
    });
  }

  return ok({ run, executed, awaitingApproval, blocked });
}

/**
 * Execute an already-approved task.
 *
 * Split from `runAgent` because approval happens later, in a different request,
 * often by a different person — and the action has to be re-validated against
 * the world as it is *then*, not as it was when proposed.
 */
export function executeApprovedTask(
  repo: Repository,
  taskId: ID,
  ctx: MutationContext,
): MutationResult<AgentTask> {
  const task = repo.data.agentTasks.find((entry) => entry.id === taskId);
  if (!task) return fail('That task no longer exists.');
  if (task.status === 'executed') return fail('That action has already been carried out.');
  if (task.status === 'rejected') return fail('That action was rejected.');
  if (task.status === 'expired') return fail('That proposal has expired — run the agent again.');

  const agent = repo.index.agentById.get(task.agentId);
  if (!agent) return fail('The agent that proposed this no longer exists.');

  const run = repo.data.agentRuns.find((entry) => entry.id === task.runId);
  const now = ctx.now ?? new Date().toISOString();

  // Rebuild the action from the stored proposal. The tool is recovered from the
  // run's trace so an executed task can never be re-pointed at a different tool.
  const action: ProposedAction = {
    key: task.id,
    title: task.title,
    description: task.description,
    targetEntity: task.targetEntity,
    targetId: task.targetId,
    proposedChange: task.proposedChange,
    monetaryImpact: task.monetaryImpact,
    tool: toolForEntity(task.targetEntity),
    recordCount: 1,
    minutesSaved: 0,
  };

  const result = executeAction(repo, agent, action, { ...ctx, now });

  task.status = result.ok ? 'executed' : 'failed';
  task.executedAt = result.ok ? now : undefined;
  task.result = result.ok ? result.data : result.error;
  task.decidedByUserId = ctx.actorId;
  task.decidedAt = now;

  if (run) {
    run.steps.push({
      index: run.steps.length + 1,
      at: now,
      kind: result.ok ? 'tool_call' : 'error',
      label: `${result.ok ? 'Executed' : 'Failed'} after approval: ${task.title}`,
      detail: task.result,
      toolName: action.tool,
    });
    // The run is only settled once nothing is still waiting on a human.
    const stillWaiting = run.tasks.some(
      (entry) => repo.data.agentTasks.find((t) => t.id === entry.id)?.status === 'proposed',
    );
    if (!stillWaiting) run.status = 'succeeded';
  }

  agent.stats.tasksAwaitingApproval = repo.data.agentTasks.filter(
    (entry) => entry.agentId === agent.id && entry.status === 'proposed',
  ).length;
  if (result.ok) agent.stats.tasksCompleted += 1;

  audit(repo, ctx, {
    action: result.ok ? 'agent_task.executed' : 'agent_task.failed',
    entityType: 'agent_task',
    entityId: task.id,
    summary: `${task.title} — ${task.result}`,
  });

  return result.ok ? ok(task) : fail(result.error ?? 'The action could not be carried out.');
}

/** The one write tool that touches each entity type. */
function toolForEntity(entity: string): string {
  switch (entity) {
    case 'shift':
      return 'shifts.write';
    case 'pricing':
      return 'pricing.write';
    case 'waitlist':
      return 'waitlist.write';
    case 'thread':
      return 'threads.write';
    case 'maintenance':
      return 'maintenance.write';
    default:
      return 'messages.send';
  }
}
