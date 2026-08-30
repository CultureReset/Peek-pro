import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildDataset } from '../../data/src/seed';
import { Repository } from '../../data/src/repository';
import { dispatchEvent, runWorkflow, upsertWorkflow } from '../../data/src/workflow-executor';
import {
  autoLayout,
  canActivate,
  evaluateFilter,
  executeWorkflow,
  validateWorkflow,
  type WorkflowEdge,
  type WorkflowNode,
  type WorkflowTrigger,
} from '../src/index';

/**
 * Workflow engine tests.
 *
 * The validation cases carry the weight. A visual builder makes it trivial to
 * produce a graph that looks correct and cannot run — a half-wired condition, a
 * node nothing points at, a two-screen-wide cycle — and none of those fail
 * loudly at run time. They fail as silence.
 */

const ACTOR = { actorId: 'user_0002', actorName: 'Test Operator', actorType: 'user' as const };

function freshRepo() {
  return new Repository(buildDataset({ seed: 'workflow-tests' }));
}

const EVENT_TRIGGER: WorkflowTrigger = { kind: 'event', spec: 'booking.created', filters: [] };

function node(id: string, overrides: Partial<WorkflowNode> = {}): WorkflowNode {
  return {
    id,
    kind: 'action',
    app: 'peek',
    operation: 'find_bookings',
    label: `Step ${id}`,
    config: { withinHours: 24 },
    position: { x: 0, y: 0 },
    ...overrides,
  };
}

const condition = (id: string, overrides: Partial<WorkflowNode> = {}) =>
  node(id, {
    kind: 'condition',
    operation: 'compare',
    label: `Check ${id}`,
    config: { field: 'bookingCount', op: 'gt', value: 0 },
    ...overrides,
  });

/* ------------------------------------------------------------------ *
 * Validation
 * ------------------------------------------------------------------ */

describe('validateWorkflow', () => {
  it('accepts a straight two-step flow', () => {
    const problems = validateWorkflow({
      trigger: EVENT_TRIGGER,
      nodes: [node('a'), node('b', { operation: 'tag_customer', config: { tag: 'vip' } })],
      edges: [{ from: 'a', to: 'b' }],
    });

    assert.equal(canActivate(problems), true, problems.map((p) => p.message).join('; '));
  });

  it('rejects a condition with nothing on its yes branch', () => {
    const problems = validateWorkflow({
      trigger: EVENT_TRIGGER,
      nodes: [node('a'), condition('c'), node('b', { operation: 'tag_customer', config: { tag: 'x' } })],
      edges: [
        { from: 'a', to: 'c' },
        { from: 'c', to: 'b', branch: 'false' },
      ],
    });

    assert.equal(canActivate(problems), false);
    assert.ok(problems.some((problem) => /"yes" branch/.test(problem.message)));
  });

  it('warns but does not block when only the no branch is empty', () => {
    const problems = validateWorkflow({
      trigger: EVENT_TRIGGER,
      nodes: [node('a'), condition('c'), node('b', { operation: 'tag_customer', config: { tag: 'x' } })],
      edges: [
        { from: 'a', to: 'c' },
        { from: 'c', to: 'b', branch: 'true' },
      ],
    });

    assert.equal(canActivate(problems), true, 'doing nothing on "no" is a legitimate design');
    assert.ok(problems.some((problem) => problem.severity === 'warning'));
  });

  it('rejects a node nothing leads to', () => {
    const problems = validateWorkflow({
      trigger: EVENT_TRIGGER,
      nodes: [node('a'), node('orphan', { operation: 'tag_customer', config: { tag: 'x' } })],
      edges: [],
    });

    // Both are entry nodes, so neither is unreachable — but two entries is
    // itself worth flagging.
    assert.ok(problems.some((problem) => /nothing pointing at them/.test(problem.message)));
  });

  it('rejects a cycle', () => {
    const problems = validateWorkflow({
      trigger: EVENT_TRIGGER,
      nodes: [node('a'), node('b'), node('c')],
      edges: [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' },
        { from: 'c', to: 'a' },
      ],
    });

    assert.equal(canActivate(problems), false);
    assert.ok(
      problems.some((problem) => /loop back|no first step/i.test(problem.message)),
      'a cycle must be caught',
    );
  });

  it('rejects a node missing required config', () => {
    const problems = validateWorkflow({
      trigger: EVENT_TRIGGER,
      nodes: [node('a', { operation: 'send_message', config: {} })],
      edges: [],
    });

    assert.equal(canActivate(problems), false);
    assert.ok(problems.some((problem) => /still needs templateId/.test(problem.message)));
  });

  it('rejects an unknown operation', () => {
    const problems = validateWorkflow({
      trigger: EVENT_TRIGGER,
      nodes: [node('a', { app: 'peek', operation: 'delete_everything' })],
      edges: [],
    });

    assert.equal(canActivate(problems), false);
    assert.ok(problems.some((problem) => /not an operation/.test(problem.message)));
  });

  it('rejects an event the platform does not emit', () => {
    const problems = validateWorkflow({
      trigger: { kind: 'event', spec: 'booking.teleported', filters: [] },
      nodes: [node('a')],
      edges: [],
    });

    assert.equal(canActivate(problems), false);
  });

  it('rejects an edge pointing at a deleted node', () => {
    const problems = validateWorkflow({
      trigger: EVENT_TRIGGER,
      nodes: [node('a')],
      edges: [{ from: 'a', to: 'gone' }],
    });

    assert.equal(canActivate(problems), false);
    assert.ok(problems.some((problem) => /no longer exists/.test(problem.message)));
  });
});

/* ------------------------------------------------------------------ *
 * Filters
 * ------------------------------------------------------------------ */

describe('evaluateFilter', () => {
  const context = { count: 5, name: 'Sunset Tour', empty: '', windKt: '28' };

  it('compares numbers written as strings, because form values arrive as strings', () => {
    assert.equal(evaluateFilter({ field: 'windKt', operator: 'gt', value: 25 }, context), true);
    assert.equal(evaluateFilter({ field: 'count', operator: 'gt', value: '3' }, context), true);
  });

  it('returns false rather than guessing when a comparison is meaningless', () => {
    assert.equal(evaluateFilter({ field: 'name', operator: 'gt', value: 3 }, context), false);
  });

  it('handles membership, containment and presence', () => {
    assert.equal(evaluateFilter({ field: 'count', operator: 'in', value: '3,5,7' }, context), true);
    assert.equal(evaluateFilter({ field: 'count', operator: 'not_in', value: '3,7' }, context), true);
    assert.equal(evaluateFilter({ field: 'name', operator: 'contains', value: 'sunset' }, context), true);
    assert.equal(evaluateFilter({ field: 'empty', operator: 'is_empty', value: '' }, context), true);
    assert.equal(evaluateFilter({ field: 'name', operator: 'is_set', value: '' }, context), true);
    assert.equal(evaluateFilter({ field: 'missing', operator: 'is_set', value: '' }, context), false);
  });
});

/* ------------------------------------------------------------------ *
 * Execution
 * ------------------------------------------------------------------ */

describe('executeWorkflow', () => {
  const runAll = () => ({ ok: true, output: 'done' });

  it('follows only the branch the condition took, and records the other as skipped', () => {
    const result = executeWorkflow(
      {
        trigger: EVENT_TRIGGER,
        nodes: [
          node('a'),
          condition('c', { config: { field: 'score', op: 'gt', value: 10 } }),
          node('yes', { operation: 'tag_customer', config: { tag: 'high' } }),
          node('no', { operation: 'tag_customer', config: { tag: 'low' } }),
        ],
        edges: [
          { from: 'a', to: 'c' },
          { from: 'c', to: 'yes', branch: 'true' },
          { from: 'c', to: 'no', branch: 'false' },
        ],
      },
      { score: 42 },
      runAll,
    );

    assert.equal(result.status, 'succeeded');
    const byId = new Map(result.nodeResults.map((entry) => [entry.nodeId, entry.status]));
    assert.equal(byId.get('yes'), 'succeeded');
    assert.equal(byId.get('no'), 'skipped', 'the untaken branch is recorded, not omitted');
  });

  it('stops the flow when a step fails rather than running later steps on a broken context', () => {
    const result = executeWorkflow(
      {
        trigger: EVENT_TRIGGER,
        nodes: [node('a'), node('b'), node('c')],
        edges: [
          { from: 'a', to: 'b' },
          { from: 'b', to: 'c' },
        ],
      },
      {},
      (workflowNode) =>
        workflowNode.id === 'b'
          ? { ok: false, output: 'the API was down' }
          : { ok: true, output: 'done' },
    );

    assert.equal(result.status, 'failed');
    assert.match(result.error!, /the API was down/);
    assert.ok(
      !result.nodeResults.some((entry) => entry.nodeId === 'c'),
      'nothing downstream of the failure ran',
    );
  });

  it('reports a filtered run as filtered, not failed', () => {
    const result = executeWorkflow(
      {
        trigger: {
          kind: 'event',
          spec: 'review.created',
          filters: [{ field: 'rating', operator: 'gte', value: 5 }],
        },
        nodes: [node('a')],
        edges: [],
      },
      { rating: 3 },
      runAll,
    );

    assert.equal(result.status, 'filtered');
    assert.equal(result.nodeResults.length, 0);
  });

  it('threads one step’s output into a later condition', () => {
    const result = executeWorkflow(
      {
        trigger: EVENT_TRIGGER,
        nodes: [
          node('find'),
          condition('c', { config: { field: 'bookingCount', op: 'gte', value: 2 } }),
          node('act', { operation: 'tag_customer', config: { tag: 'busy' } }),
        ],
        edges: [
          { from: 'find', to: 'c' },
          { from: 'c', to: 'act', branch: 'true' },
        ],
      },
      {},
      (workflowNode) =>
        workflowNode.id === 'find'
          ? { ok: true, output: 'found 3', produced: { bookingCount: 3 } }
          : { ok: true, output: 'done' },
    );

    assert.equal(result.context.bookingCount, 3);
    assert.ok(result.nodeResults.some((entry) => entry.nodeId === 'act' && entry.status === 'succeeded'));
  });

  it('stops rather than hanging if a graph loops past the step cap', () => {
    const result = executeWorkflow(
      {
        trigger: EVENT_TRIGGER,
        nodes: [node('a'), node('b')],
        edges: [
          { from: 'a', to: 'b' },
          { from: 'b', to: 'a' },
        ],
      },
      {},
      runAll,
      { maxNodes: 5 },
    );

    // The visited set already prevents the loop; the cap is the backstop.
    assert.ok(result.nodeResults.length <= 5);
  });
});

/* ------------------------------------------------------------------ *
 * Layout
 * ------------------------------------------------------------------ */

describe('autoLayout', () => {
  it('places each node right of everything feeding it', () => {
    const nodes = [node('a'), node('b'), node('c')];
    const edges: WorkflowEdge[] = [
      { from: 'a', to: 'b' },
      { from: 'a', to: 'c' },
      { from: 'b', to: 'c' },
    ];
    const positions = autoLayout(nodes, edges);

    assert.ok(positions.b!.x > positions.a!.x);
    assert.ok(positions.c!.x > positions.b!.x, 'c waits for its deepest parent, not its first');
  });

  it('separates the two arms of a branch vertically', () => {
    const nodes = [node('a'), node('yes'), node('no')];
    const positions = autoLayout(nodes, [
      { from: 'a', to: 'yes', branch: 'true' },
      { from: 'a', to: 'no', branch: 'false' },
    ]);

    assert.equal(positions.yes!.x, positions.no!.x, 'same column');
    assert.notEqual(positions.yes!.y, positions.no!.y, 'different rows');
  });

  it('still places nodes caught in a cycle rather than dropping them', () => {
    const nodes = [node('a'), node('b')];
    const positions = autoLayout(nodes, [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'a' },
    ]);

    assert.ok(positions.a, 'a is placed');
    assert.ok(positions.b, 'b is placed');
  });
});

/* ------------------------------------------------------------------ *
 * Against the repository
 * ------------------------------------------------------------------ */

describe('runWorkflow', () => {
  it('runs every seeded workflow without a validation error', () => {
    const repo = freshRepo();
    for (const workflow of repo.data.workflows) {
      const problems = validateWorkflow(workflow);
      assert.equal(
        canActivate(problems),
        true,
        `${workflow.name}: ${problems.map((problem) => problem.message).join('; ')}`,
      );
    }
  });

  it('refuses to run a paused workflow', () => {
    const repo = freshRepo();
    const workflow = repo.data.workflows.find((entry) => entry.status === 'paused');
    if (!workflow) return;

    const result = runWorkflow(repo, workflow.id, ACTOR);
    assert.equal(result.ok, false);
    assert.match(result.error!, /paused/i);
  });

  it('writes nothing on a dry run', () => {
    const repo = freshRepo();
    const workflow = repo.data.workflows.find((entry) => entry.status === 'active')!;
    const runsBefore = repo.data.workflowRuns.length;

    const result = runWorkflow(repo, workflow.id, ACTOR, { dryRun: true });
    assert.equal(result.ok, true, result.error);
    assert.equal(repo.data.workflowRuns.length, runsBefore, 'a dry run is not recorded');
    assert.ok(result.data!.nodeResults.length > 0, 'but it still walked the graph');
  });

  it('records a real run and moves the workflow’s stats', () => {
    const repo = freshRepo();
    const workflow = repo.data.workflows.find(
      (entry) => entry.status === 'active' && entry.trigger.kind === 'event',
    )!;
    const runsBefore = workflow.stats.runs;

    const result = runWorkflow(repo, workflow.id, ACTOR, {
      triggerPayload: { bookingId: repo.data.bookings[0]!.id, customerId: repo.data.bookings[0]!.customerId },
    });

    assert.equal(result.ok, true, result.error);
    assert.equal(workflow.stats.runs, runsBefore + 1);
    assert.equal(repo.data.workflowRuns[0]!.workflowId, workflow.id);
  });

  it('fails a step that points at a disconnected integration', () => {
    const repo = freshRepo();
    const install = repo.data.appInstalls.find((entry) => entry.appKey === 'slack');
    if (!install) return;
    install.status = 'needs_auth';

    const workflow = repo.data.workflows.find((entry) =>
      entry.nodes.some((workflowNode) => workflowNode.app === 'slack'),
    )!;
    workflow.status = 'active';

    const result = runWorkflow(repo, workflow.id, ACTOR, { triggerPayload: {} });
    assert.equal(result.ok, true, 'the run is recorded even though it failed');
    assert.equal(result.data!.status, 'failed');
    assert.match(result.data!.error!, /re-authoris/i);
  });
});

describe('upsertWorkflow', () => {
  it('refuses to activate a workflow that cannot run', () => {
    const repo = freshRepo();
    const result = upsertWorkflow(
      repo,
      {
        name: 'Broken',
        status: 'active',
        trigger: EVENT_TRIGGER,
        nodes: [node('a', { operation: 'send_message', config: {} })],
        edges: [],
      },
      ACTOR,
    );

    assert.equal(result.ok, false);
    assert.match(result.error!, /before turning this on/i);
  });

  it('saves the same broken graph as a draft', () => {
    const repo = freshRepo();
    const result = upsertWorkflow(
      repo,
      {
        name: 'Work in progress',
        status: 'draft',
        trigger: EVENT_TRIGGER,
        nodes: [node('a', { operation: 'send_message', config: {} })],
        edges: [],
      },
      ACTOR,
    );

    assert.equal(result.ok, true, result.error);
    assert.equal(result.data!.status, 'draft');
  });

  it('lays out nodes that have never been positioned', () => {
    const repo = freshRepo();
    const result = upsertWorkflow(
      repo,
      {
        name: 'Chained',
        status: 'draft',
        trigger: EVENT_TRIGGER,
        nodes: [node('a'), node('b'), node('c')],
        edges: [
          { from: 'a', to: 'b' },
          { from: 'b', to: 'c' },
        ],
      },
      ACTOR,
    );

    assert.equal(result.ok, true, result.error);
    const xs = result.data!.nodes.map((workflowNode) => workflowNode.position.x);
    assert.equal(new Set(xs).size, 3, 'three steps in three columns, not stacked');
  });
});

describe('dispatchEvent', () => {
  it('runs only the active workflows listening for that event', () => {
    const repo = freshRepo();
    const listening = repo.data.workflows.filter(
      (workflow) =>
        workflow.status === 'active' &&
        workflow.trigger.kind === 'event' &&
        workflow.trigger.spec === 'booking.created',
    );

    const runs = dispatchEvent(
      repo,
      'booking.created',
      { bookingId: repo.data.bookings[0]!.id },
      ACTOR,
    );

    assert.equal(runs.length, listening.length);
    for (const run of runs) {
      assert.ok(listening.some((workflow) => workflow.id === run.workflowId));
    }
  });

  it('runs nothing for an event nobody listens for', () => {
    const repo = freshRepo();
    assert.equal(dispatchEvent(repo, 'session.sold_out', {}, ACTOR).length, 0);
  });
});
