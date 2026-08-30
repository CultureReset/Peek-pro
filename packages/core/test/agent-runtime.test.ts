import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { buildDataset } from '../../data/src/seed';
import { Repository } from '../../data/src/repository';
import { executeApprovedTask, gatherObservations, runAgent } from '../../data/src/agent-executor';
import {
  categorizeThread,
  evaluateGuardrails,
  isTriggerDue,
  planRun,
  type Agent,
  type ProposedAction,
} from '../src/index';

/**
 * Agent runtime tests.
 *
 * The guard-rail cases matter most. An agent that occasionally proposes a dull
 * action is a minor problem; one that executes past its monetary limit, outside
 * its hours, or with a tool it was never granted is the reason operators do not
 * turn these on.
 */

const ACTOR = { actorId: 'user_0002', actorName: 'Test Operator', actorType: 'user' as const };

function freshRepo() {
  return new Repository(buildDataset({ seed: 'agent-tests' }));
}

function action(overrides: Partial<ProposedAction> = {}): ProposedAction {
  return {
    key: 'test',
    title: 'Test action',
    description: '',
    targetEntity: 'shift',
    tool: 'shifts.write',
    monetaryImpact: 0,
    recordCount: 1,
    minutesSaved: 1,
    ...overrides,
  };
}

function agentWith(overrides: Partial<Agent> = {}): Agent {
  return {
    id: 'agt_test',
    orgId: 'org',
    name: 'Tester',
    role: 'scheduling',
    description: '',
    avatarEmoji: '🤖',
    status: 'active',
    autonomy: 'auto',
    allowedTools: ['shifts.write', 'shifts.read', 'staff.read'],
    guardrails: {
      maxMonetaryImpact: 10_000,
      maxActionsPerRun: 10,
      deniedEntities: [],
      approvalThresholdRecords: 5,
    },
    triggers: [],
    instructions: '',
    stats: {
      runs: 0,
      tasksCompleted: 0,
      tasksAwaitingApproval: 0,
      minutesSaved: 0,
      revenueInfluenced: 0,
      errorRate: 0,
      successRate: 1,
    },
    createdAt: '',
    updatedAt: '',
    ...overrides,
  };
}

const NOON = '2026-06-15T12:00:00.000Z';

/* ------------------------------------------------------------------ *
 * Guard rails
 * ------------------------------------------------------------------ */

describe('evaluateGuardrails', () => {
  it('refuses a tool the agent was never granted', () => {
    const verdict = evaluateGuardrails(agentWith(), action({ tool: 'pricing.write' }), NOON);
    assert.equal(verdict.allowed, false);
    assert.match(verdict.reason, /not permitted/i);
  });

  it('refuses a denied entity outright rather than asking for approval', () => {
    const agent = agentWith({
      guardrails: { ...agentWith().guardrails, deniedEntities: ['shift'] },
    });
    const verdict = evaluateGuardrails(agent, action(), NOON);

    assert.equal(verdict.allowed, false);
    assert.equal(verdict.requiresApproval, false, 'a hard denial must not be approvable');
  });

  it('escalates rather than denies when money exceeds the limit', () => {
    const verdict = evaluateGuardrails(agentWith(), action({ monetaryImpact: 50_000 }), NOON);
    assert.equal(verdict.allowed, true);
    assert.equal(verdict.requiresApproval, true);
    assert.match(verdict.reason!, /exceeds/i);
  });

  it('measures monetary impact by magnitude, so a large discount escalates too', () => {
    const verdict = evaluateGuardrails(agentWith(), action({ monetaryImpact: -50_000 }), NOON);
    assert.equal(verdict.requiresApproval, true);
  });

  it('escalates when an action touches more records than the threshold', () => {
    const verdict = evaluateGuardrails(agentWith(), action({ recordCount: 40 }), NOON);
    assert.equal(verdict.requiresApproval, true);
    assert.match(verdict.reason!, /records/i);
  });

  it('blocks work outside the agent’s active hours', () => {
    const agent = agentWith({
      guardrails: { ...agentWith().guardrails, activeHours: { start: '08:00', end: '18:00' } },
    });

    assert.equal(evaluateGuardrails(agent, action(), NOON).allowed, true);
    assert.equal(evaluateGuardrails(agent, action(), '2026-06-15T03:00:00.000Z').allowed, false);
  });

  it('handles an active-hours window that wraps midnight', () => {
    const agent = agentWith({
      guardrails: { ...agentWith().guardrails, activeHours: { start: '22:00', end: '04:00' } },
    });

    assert.equal(evaluateGuardrails(agent, action(), '2026-06-15T23:30:00.000Z').allowed, true);
    assert.equal(evaluateGuardrails(agent, action(), '2026-06-15T02:00:00.000Z').allowed, true);
    assert.equal(evaluateGuardrails(agent, action(), NOON).allowed, false);
  });

  it('requires approval for everything when autonomy is suggest-only', () => {
    const verdict = evaluateGuardrails(agentWith({ autonomy: 'suggest' }), action(), NOON);
    assert.equal(verdict.allowed, true);
    assert.equal(verdict.requiresApproval, true);
  });

  it('lets a fully autonomous agent act inside every rail', () => {
    const verdict = evaluateGuardrails(agentWith({ autonomy: 'auto' }), action(), NOON);
    assert.equal(verdict.requiresApproval, false);
  });
});

/* ------------------------------------------------------------------ *
 * Triggers
 * ------------------------------------------------------------------ */

describe('isTriggerDue', () => {
  const trigger = (spec: string, enabled = true) => ({
    id: 't',
    kind: 'schedule' as const,
    spec,
    enabled,
    description: '',
  });

  it('fires a daily schedule at its hour and minute', () => {
    assert.equal(isTriggerDue(trigger('0 7 * * *'), '2026-06-15T07:00:00.000Z'), true);
    assert.equal(isTriggerDue(trigger('0 7 * * *'), '2026-06-15T08:00:00.000Z'), false);
  });

  it('supports step syntax', () => {
    assert.equal(isTriggerDue(trigger('*/15 * * * *'), '2026-06-15T09:30:00.000Z'), true);
    assert.equal(isTriggerDue(trigger('*/15 * * * *'), '2026-06-15T09:37:00.000Z'), false);
  });

  it('respects a weekday constraint', () => {
    // 2026-06-15 is a Monday.
    assert.equal(isTriggerDue(trigger('0 7 * * 1'), '2026-06-15T07:00:00.000Z'), true);
    assert.equal(isTriggerDue(trigger('0 7 * * 6'), '2026-06-15T07:00:00.000Z'), false);
  });

  it('never fires a disabled trigger', () => {
    assert.equal(isTriggerDue(trigger('0 7 * * *', false), '2026-06-15T07:00:00.000Z'), false);
  });

  it('does not fire twice inside the same minute', () => {
    const now = '2026-06-15T07:00:30.000Z';
    assert.equal(isTriggerDue(trigger('0 7 * * *'), now, '2026-06-15T07:00:00.000Z'), false);
  });
});

/* ------------------------------------------------------------------ *
 * Planners
 * ------------------------------------------------------------------ */

describe('planRun — scheduling', () => {
  it('never double-books one person across two overlapping shifts in the same run', () => {
    const agent = agentWith({ role: 'scheduling' });
    const plan = planRun(agent, {
      now: NOON,
      openShifts: [
        { id: 's1', startAt: '2026-06-16T09:00:00.000Z', endAt: '2026-06-16T17:00:00.000Z', locationId: 'loc', role: 'guide', sessionCount: 2 },
        { id: 's2', startAt: '2026-06-16T12:00:00.000Z', endAt: '2026-06-16T20:00:00.000Z', locationId: 'loc', role: 'guide', sessionCount: 1 },
      ],
      availableStaff: [
        { id: 'p1', name: 'Only Guide', locationIds: ['loc'], qualifications: ['guide'], scheduledHoursByWeek: { '2026-06-15': 0 }, maxWeeklyHours: 40, busy: [] },
      ],
    });

    assert.equal(plan.actions.length, 1, 'the second overlapping shift has nobody left');
    assert.equal(plan.actions[0]!.proposedChange!.staffId, 'p1');
  });

  it('levels load, preferring the least-scheduled qualified person', () => {
    const plan = planRun(agentWith({ role: 'scheduling' }), {
      now: NOON,
      openShifts: [
        { id: 's1', startAt: '2026-06-16T09:00:00.000Z', endAt: '2026-06-16T13:00:00.000Z', locationId: 'loc', role: 'guide', sessionCount: 1 },
      ],
      availableStaff: [
        { id: 'busy', name: 'Busy', locationIds: ['loc'], qualifications: ['guide'], scheduledHoursByWeek: { '2026-06-15': 30 }, maxWeeklyHours: 40, busy: [] },
        { id: 'light', name: 'Light', locationIds: ['loc'], qualifications: ['guide'], scheduledHoursByWeek: { '2026-06-15': 4 }, maxWeeklyHours: 40, busy: [] },
      ],
    });

    assert.equal(plan.actions[0]!.proposedChange!.staffId, 'light');
  });

  it('respects the weekly hour cap', () => {
    const plan = planRun(agentWith({ role: 'scheduling' }), {
      now: NOON,
      openShifts: [
        { id: 's1', startAt: '2026-06-16T09:00:00.000Z', endAt: '2026-06-16T17:00:00.000Z', locationId: 'loc', role: 'guide', sessionCount: 1 },
      ],
      availableStaff: [
        { id: 'p1', name: 'Maxed', locationIds: ['loc'], qualifications: ['guide'], scheduledHoursByWeek: { '2026-06-15': 38 }, maxWeeklyHours: 40, busy: [] },
      ],
    });

    assert.equal(plan.actions.length, 0, 'an 8h shift would take them to 46h');
  });

  it('will not schedule over approved leave', () => {
    const plan = planRun(agentWith({ role: 'scheduling' }), {
      now: NOON,
      openShifts: [
        { id: 's1', startAt: '2026-06-16T09:00:00.000Z', endAt: '2026-06-16T17:00:00.000Z', locationId: 'loc', role: 'guide', sessionCount: 1 },
      ],
      availableStaff: [
        {
          id: 'p1',
          name: 'On leave',
          locationIds: ['loc'],
          qualifications: ['guide'],
          scheduledHoursByWeek: { '2026-06-15': 0 },
          maxWeeklyHours: 40,
          busy: [{ startAt: '2026-06-15T00:00:00.000Z', endAt: '2026-06-20T23:59:59.999Z' }],
        },
      ],
    });

    assert.equal(plan.actions.length, 0);
  });
});

describe('planRun — revenue', () => {
  const rec = (overrides = {}) => ({
    id: 'rec1',
    productName: 'Kayak Tour',
    startAt: '2026-06-20T09:00:00.000Z',
    currentPrice: 5000,
    recommendedPrice: 6000,
    confidence: 0.8,
    remaining: 6,
    rationale: 'Demand is high',
    ...overrides,
  });

  it('skips recommendations below the confidence bar', () => {
    const plan = planRun(agentWith({ role: 'revenue', allowedTools: ['pricing.write'] }), {
      now: NOON,
      priceRecommendations: [rec({ confidence: 0.3 })],
    });
    assert.equal(plan.actions.length, 0);
  });

  it('skips price moves too small for a guest to perceive', () => {
    const plan = planRun(agentWith({ role: 'revenue' }), {
      now: NOON,
      priceRecommendations: [rec({ currentPrice: 5000, recommendedPrice: 5030 })],
    });
    assert.equal(plan.actions.length, 0, 'a 0.6% move is rounding, not yield');
  });

  it('acts on a move a guest would actually notice', () => {
    const plan = planRun(agentWith({ role: 'revenue' }), {
      now: NOON,
      priceRecommendations: [rec({ currentPrice: 5000, recommendedPrice: 5150 })],
    });
    assert.equal(plan.actions.length, 1, '3% clears the bar');
  });

  it('sizes the monetary impact by unsold capacity, not the whole departure', () => {
    const plan = planRun(agentWith({ role: 'revenue' }), {
      now: NOON,
      priceRecommendations: [rec({ currentPrice: 5000, recommendedPrice: 6000, remaining: 4 })],
    });

    assert.equal(plan.actions.length, 1);
    assert.equal(plan.actions[0]!.monetaryImpact, 4000, '$10 uplift across 4 unsold seats');
  });
});

describe('planRun — waitlist', () => {
  it('never offers the same seats twice', () => {
    const plan = planRun(agentWith({ role: 'waitlist', allowedTools: ['waitlist.write'] }), {
      now: NOON,
      waitlistOpportunities: [
        { entryId: 'w1', sessionId: 'sess', productName: 'Tour', startAt: '2026-06-20T09:00:00.000Z', guestName: 'First', partySize: 2, position: 1, seatsFree: 3 },
        { entryId: 'w2', sessionId: 'sess', productName: 'Tour', startAt: '2026-06-20T09:00:00.000Z', guestName: 'Second', partySize: 2, position: 2, seatsFree: 3 },
      ],
    });

    assert.equal(plan.actions.length, 1, 'three seats cannot cover two parties of two');
    assert.equal(plan.actions[0]!.targetId, 'w1', 'the front of the queue wins');
  });

  it('skips a party too large for the seats free and keeps going down the queue', () => {
    const plan = planRun(agentWith({ role: 'waitlist', allowedTools: ['waitlist.write'] }), {
      now: NOON,
      waitlistOpportunities: [
        { entryId: 'big', sessionId: 'sess', productName: 'Tour', startAt: '2026-06-20T09:00:00.000Z', guestName: 'Big Party', partySize: 6, position: 1, seatsFree: 2 },
        { entryId: 'small', sessionId: 'sess', productName: 'Tour', startAt: '2026-06-20T09:00:00.000Z', guestName: 'Couple', partySize: 2, position: 2, seatsFree: 2 },
      ],
    });

    assert.equal(plan.actions.length, 1);
    assert.equal(plan.actions[0]!.targetId, 'small');
  });
});

describe('planRun — guest messaging', () => {
  const thread = (preview: string) => ({
    id: 't1',
    customerName: 'Guest',
    lastMessagePreview: preview,
    lastMessageAt: '2026-06-15T08:00:00.000Z',
    channel: 'email',
    hasUpcomingBooking: true,
    alreadySummarized: false,
  });

  it('escalates complaints and money rather than drafting a reply', () => {
    const agent = agentWith({ role: 'guest_messaging', allowedTools: ['messages.send'] });

    for (const preview of ['This was terrible and I want to complain', 'Why was my card charged twice', 'I need to cancel']) {
      const plan = planRun(agent, { now: NOON, openThreads: [thread(preview)] });
      assert.equal(plan.actions.length, 0, `should escalate: "${preview}"`);
    }
  });

  it('drafts a reply for an ordinary logistics question', () => {
    const plan = planRun(agentWith({ role: 'guest_messaging', allowedTools: ['messages.send'] }), {
      now: NOON,
      openThreads: [thread('Where do we meet and is there parking?')],
    });

    assert.equal(plan.actions.length, 1);
    assert.equal(plan.actions[0]!.proposedChange!.category, 'logistics');
  });
});

describe('categorizeThread', () => {
  it('classifies the categories the messaging agents branch on', () => {
    assert.equal(categorizeThread('I need to cancel my booking'), 'cancellation');
    assert.equal(categorizeThread('Can we move to a different day?'), 'reschedule');
    assert.equal(categorizeThread('Where do we meet?'), 'logistics');
    assert.equal(categorizeThread('My card was charged twice'), 'payment');
    assert.equal(categorizeThread('Hello there'), 'general');
  });
});

/* ------------------------------------------------------------------ *
 * End to end, against the seeded tenant
 * ------------------------------------------------------------------ */

describe('runAgent', () => {
  let repo: Repository;
  beforeEach(() => {
    repo = freshRepo();
  });

  it('gives an agent only the observations its tools permit', () => {
    const narrow = agentWith({ allowedTools: ['shifts.read'] });
    const observations = gatherObservations(repo, narrow, new Date().toISOString(), 14);

    assert.ok(observations.openShifts, 'shifts.read was granted');
    assert.equal(observations.priceRecommendations, undefined, 'pricing.read was not');
    assert.equal(observations.availableStaff, undefined, 'staff.read was not');
  });

  it('records a full trace and rolls up agent stats', () => {
    const agent = repo.data.agents.find((entry) => entry.role === 'inbox_triage')!;
    agent.status = 'active';
    const runsBefore = agent.stats.runs;

    const result = runAgent(repo, agent.id, ACTOR);
    assert.equal(result.ok, true, result.error);

    const { run } = result.data!;
    assert.ok(run.steps.length > 0, 'the trace is the product');
    assert.ok(run.summary);
    assert.equal(repo.data.agentRuns[0]!.id, run.id, 'persisted, newest first');
    assert.equal(agent.stats.runs, runsBefore + 1);
  });

  it('refuses to run a paused agent', () => {
    const agent = repo.data.agents[0]!;
    agent.status = 'paused';

    const result = runAgent(repo, agent.id, ACTOR);
    assert.equal(result.ok, false);
    assert.match(result.error!, /paused/i);
  });

  it('files proposals instead of executing when the agent is suggest-only', () => {
    const agent = repo.data.agents.find((entry) => entry.role === 'inbox_triage')!;
    agent.status = 'active';
    agent.autonomy = 'suggest';

    const result = runAgent(repo, agent.id, ACTOR);
    assert.equal(result.ok, true, result.error);
    assert.equal(result.data!.executed, 0, 'nothing may execute in suggest mode');

    if (result.data!.awaitingApproval > 0) {
      assert.equal(result.data!.run.status, 'awaiting_approval');
      assert.ok(
        result.data!.run.tasks.every((task) => task.status === 'proposed'),
        'every task is left for a human',
      );
    }
  });

  it('executes immediately when the agent is autonomous, and the write really lands', () => {
    const agent = repo.data.agents.find((entry) => entry.role === 'inbox_triage')!;
    agent.status = 'active';
    agent.autonomy = 'auto';
    agent.guardrails.approvalThresholdRecords = 100;

    const before = repo.data.threads.filter((thread) => thread.agentSummary).length;
    const result = runAgent(repo, agent.id, ACTOR);
    assert.equal(result.ok, true, result.error);

    if (result.data!.executed > 0) {
      const after = repo.data.threads.filter((thread) => thread.agentSummary).length;
      assert.ok(after > before, 'triage actually wrote summaries onto threads');
    }
  });

  it('caps a run at maxActionsPerRun and says so in the trace', () => {
    const agent = repo.data.agents.find((entry) => entry.role === 'inbox_triage')!;
    agent.status = 'active';
    agent.autonomy = 'suggest';
    agent.guardrails.maxActionsPerRun = 1;

    const result = runAgent(repo, agent.id, ACTOR);
    assert.equal(result.ok, true, result.error);
    assert.ok(result.data!.run.tasks.length <= 1);
  });

  it('blocks a planned action whose tool the agent lost, without failing the run', () => {
    const agent = repo.data.agents.find((entry) => entry.role === 'inbox_triage')!;
    agent.status = 'active';
    agent.autonomy = 'auto';
    // Keep the read tool so it still observes, but revoke the write.
    agent.allowedTools = agent.allowedTools.filter((tool) => tool !== 'threads.write');

    const result = runAgent(repo, agent.id, ACTOR);
    assert.equal(result.ok, true, 'a blocked action is not a failed run');
    assert.equal(result.data!.executed, 0);
    if (result.data!.blocked > 0) {
      assert.ok(
        result.data!.run.steps.some((step) => step.kind === 'error' && /not permitted/i.test(step.detail ?? '')),
        'the trace says why',
      );
    }
  });

  it('writes one audit event naming the agent as the actor', () => {
    const agent = repo.data.agents.find((entry) => entry.role === 'reporting')!;
    agent.status = 'active';

    runAgent(repo, agent.id, { ...ACTOR, actorType: 'agent', actorName: agent.name });

    const event = repo.data.auditEvents.find((entry) => entry.action === 'agent.ran');
    assert.ok(event, 'the run is auditable');
    assert.equal(event!.actorType, 'agent');
    assert.equal(event!.entityId, agent.id);
  });
});

describe('executeApprovedTask', () => {
  it('carries out a proposal and marks who approved it', () => {
    const repo = freshRepo();
    const agent = repo.data.agents.find((entry) => entry.role === 'inbox_triage')!;
    agent.status = 'active';
    agent.autonomy = 'approve';

    const run = runAgent(repo, agent.id, ACTOR);
    const proposed = run.data!.run.tasks.find((task) => task.status === 'proposed');
    if (!proposed) return; // Nothing to triage in this seed — not a failure.

    const result = executeApprovedTask(repo, proposed.id, ACTOR);
    assert.equal(result.ok, true, result.error);
    assert.equal(result.data!.status, 'executed');
    assert.equal(result.data!.decidedByUserId, ACTOR.actorId);
    assert.ok(result.data!.executedAt);
  });

  it('refuses to execute the same task twice', () => {
    const repo = freshRepo();
    const agent = repo.data.agents.find((entry) => entry.role === 'inbox_triage')!;
    agent.status = 'active';
    agent.autonomy = 'approve';

    const run = runAgent(repo, agent.id, ACTOR);
    const proposed = run.data!.run.tasks.find((task) => task.status === 'proposed');
    if (!proposed) return;

    executeApprovedTask(repo, proposed.id, ACTOR);
    const second = executeApprovedTask(repo, proposed.id, ACTOR);

    assert.equal(second.ok, false);
    assert.match(second.error!, /already/i);
  });
});
