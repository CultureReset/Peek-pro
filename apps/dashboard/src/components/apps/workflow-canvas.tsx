'use client';

import * as React from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  GitBranch,
  Play,
  Plus,
  Timer,
  Trash2,
  Zap,
} from 'lucide-react';
import type { WorkflowEdge, WorkflowNode, WorkflowProblem, WorkflowTrigger } from '@peek/core';
import {
  FILTER_OPERATORS,
  NODE_OPERATIONS,
  WORKFLOW_EVENTS,
  autoLayout,
  findOperation,
  validateWorkflow,
} from '@peek/core';
import { Badge, Button, Field, Input, Select, cn } from '@peek/ui';

/**
 * The workflow canvas.
 *
 * Two things make a node editor usable rather than a demo. First, the layout is
 * derived from the graph rather than from wherever a node was dropped: adding a
 * step can never land it on top of another, and a branch always reads as a
 * fork. Second, validation runs on every edit and marks the offending node, so
 * the half-wired condition that would silently drop traffic is visible while
 * you are building it rather than after a week of runs.
 *
 * Connections are made by clicking a node's output port and then a target,
 * rather than by dragging. On a touch screen a drag-to-connect gesture fights
 * with scrolling the canvas, and this works identically with a mouse.
 */

export interface WorkflowDraft {
  id?: string;
  name: string;
  description?: string;
  status: 'active' | 'paused' | 'draft';
  trigger: WorkflowTrigger;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

const NODE_WIDTH = 200;
const NODE_HEIGHT = 76;
const PADDING = 60;

const KIND_ICONS: Record<WorkflowNode['kind'], React.ReactNode> = {
  action: <Zap className="h-3.5 w-3.5" />,
  condition: <GitBranch className="h-3.5 w-3.5" />,
  delay: <Timer className="h-3.5 w-3.5" />,
  branch: <GitBranch className="h-3.5 w-3.5" />,
  agent: <Zap className="h-3.5 w-3.5" />,
};

export function WorkflowCanvas({
  draft,
  onChange,
  options,
  readOnly,
}: {
  draft: WorkflowDraft;
  onChange: (next: WorkflowDraft) => void;
  options: {
    templates: { value: string; label: string }[];
    agents: { value: string; label: string }[];
    products: { value: string; label: string }[];
    promoCodes: { value: string; label: string }[];
    locations: { value: string; label: string }[];
  };
  readOnly?: boolean;
}) {
  const [selected, setSelected] = React.useState<string | null>(null);
  const [connectingFrom, setConnectingFrom] = React.useState<{ id: string; branch?: string } | null>(
    null,
  );

  const problems = React.useMemo(() => validateWorkflow(draft), [draft]);
  const problemsByNode = React.useMemo(() => {
    const map = new Map<string, WorkflowProblem[]>();
    for (const problem of problems) {
      if (!problem.nodeId) continue;
      map.set(problem.nodeId, [...(map.get(problem.nodeId) ?? []), problem]);
    }
    return map;
  }, [problems]);

  // Layout is always derived. Storing hand-dragged positions would mean a graph
  // whose picture disagrees with its structure the moment an edge changes.
  const positions = React.useMemo(
    () => autoLayout(draft.nodes, draft.edges),
    [draft.nodes, draft.edges],
  );

  const bounds = React.useMemo(() => {
    const values = Object.values(positions);
    if (values.length === 0) return { width: 400, height: 200, offsetX: 0, offsetY: 0 };
    const xs = values.map((position) => position.x);
    const ys = values.map((position) => position.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    return {
      width: Math.max(...xs) - minX + NODE_WIDTH + PADDING * 2,
      height: Math.max(...ys) - minY + NODE_HEIGHT + PADDING * 2,
      offsetX: PADDING - minX,
      offsetY: PADDING - minY,
    };
  }, [positions]);

  const at = (nodeId: string) => {
    const position = positions[nodeId] ?? { x: 0, y: 0 };
    return { x: position.x + bounds.offsetX, y: position.y + bounds.offsetY };
  };

  const update = (patch: Partial<WorkflowDraft>) => onChange({ ...draft, ...patch });

  const addNode = (app: string, operation: string) => {
    const definition = findOperation(app, operation);
    if (!definition) return;

    const id = `n${Date.now().toString(36)}`;
    const node: WorkflowNode = {
      id,
      kind: definition.kind,
      app,
      operation,
      label: definition.label,
      config: {},
      position: { x: 0, y: 0 },
    };

    // Chain onto the current selection, or onto the last leaf, so adding a step
    // in sequence does what it looks like it should.
    const anchor =
      selected ??
      draft.nodes.find((candidate) => !draft.edges.some((edge) => edge.from === candidate.id))?.id;

    update({
      nodes: [...draft.nodes, node],
      edges: anchor ? [...draft.edges, { from: anchor, to: id }] : draft.edges,
    });
    setSelected(id);
  };

  const removeNode = (nodeId: string) => {
    // Bridge across the removed node rather than severing the flow: its parent
    // should reach its child, which is what "delete a step" means.
    const parents = draft.edges.filter((edge) => edge.to === nodeId);
    const children = draft.edges.filter((edge) => edge.from === nodeId);
    const bridged: WorkflowEdge[] = parents.flatMap((parent) =>
      children.map((child) => ({ from: parent.from, to: child.to, branch: parent.branch })),
    );

    update({
      nodes: draft.nodes.filter((node) => node.id !== nodeId),
      edges: [
        ...draft.edges.filter((edge) => edge.from !== nodeId && edge.to !== nodeId),
        ...bridged,
      ],
    });
    setSelected(null);
  };

  const connect = (to: string) => {
    if (!connectingFrom || connectingFrom.id === to) {
      setConnectingFrom(null);
      return;
    }
    const exists = draft.edges.some(
      (edge) =>
        edge.from === connectingFrom.id &&
        edge.to === to &&
        (edge.branch ?? null) === (connectingFrom.branch ?? null),
    );
    if (!exists) {
      update({ edges: [...draft.edges, { from: connectingFrom.id, to, branch: connectingFrom.branch }] });
    }
    setConnectingFrom(null);
  };

  const selectedNode = draft.nodes.find((node) => node.id === selected);

  return (
    <div className="space-y-3">
      {/* ---------------- Trigger ---------------- */}
      <div className="rounded-xl border border-line bg-surface p-3">
        <div className="mb-2 flex items-center gap-2">
          <Play className="h-3.5 w-3.5 text-brand-600" />
          <h3 className="text-sm font-semibold text-ink">When this happens</h3>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Trigger">
            <Select
              value={draft.trigger.kind}
              disabled={readOnly}
              options={[
                { value: 'event', label: 'Something happens' },
                { value: 'schedule', label: 'On a schedule' },
                { value: 'webhook', label: 'An inbound webhook' },
                { value: 'manual', label: 'Only when I run it' },
              ]}
              onChange={(event) =>
                update({
                  trigger: {
                    ...draft.trigger,
                    kind: event.target.value as WorkflowTrigger['kind'],
                    // The spec means something different per kind; carrying the
                    // old one over produces a workflow that validates and never fires.
                    spec: event.target.value === 'schedule' ? '0 8 * * *' : 'booking.created',
                  },
                })
              }
            />
          </Field>

          {draft.trigger.kind === 'event' && (
            <Field label="Event">
              <Select
                value={draft.trigger.spec}
                disabled={readOnly}
                options={WORKFLOW_EVENTS.map((event) => ({
                  value: event,
                  label: event.replace(/[._]/g, ' '),
                }))}
                onChange={(event) => update({ trigger: { ...draft.trigger, spec: event.target.value } })}
              />
            </Field>
          )}

          {draft.trigger.kind === 'schedule' && (
            <Field label="Schedule" hint="Five cron fields, UTC.">
              <Input
                value={draft.trigger.spec}
                disabled={readOnly}
                className="font-mono"
                onChange={(event) => update({ trigger: { ...draft.trigger, spec: event.target.value } })}
              />
            </Field>
          )}
        </div>

        {/* Trigger filters */}
        <div className="mt-2 space-y-1.5">
          {draft.trigger.filters.map((filter, index) => (
            <div key={index} className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-ink-subtle">only if</span>
              <Input
                className="h-8 w-36"
                value={filter.field}
                disabled={readOnly}
                placeholder="field"
                onChange={(event) =>
                  update({
                    trigger: {
                      ...draft.trigger,
                      filters: draft.trigger.filters.map((entry, i) =>
                        i === index ? { ...entry, field: event.target.value } : entry,
                      ),
                    },
                  })
                }
              />
              <Select
                className="h-8 w-auto"
                value={filter.operator}
                disabled={readOnly}
                options={FILTER_OPERATORS.map((operator) => ({ ...operator }))}
                onChange={(event) =>
                  update({
                    trigger: {
                      ...draft.trigger,
                      filters: draft.trigger.filters.map((entry, i) =>
                        i === index ? { ...entry, operator: event.target.value } : entry,
                      ),
                    },
                  })
                }
              />
              <Input
                className="h-8 w-32"
                value={String(filter.value)}
                disabled={readOnly}
                onChange={(event) =>
                  update({
                    trigger: {
                      ...draft.trigger,
                      filters: draft.trigger.filters.map((entry, i) =>
                        i === index ? { ...entry, value: event.target.value } : entry,
                      ),
                    },
                  })
                }
              />
              {!readOnly && (
                <button
                  type="button"
                  className="rounded p-1 text-ink-subtle hover:text-critical"
                  aria-label="Remove filter"
                  onClick={() =>
                    update({
                      trigger: {
                        ...draft.trigger,
                        filters: draft.trigger.filters.filter((_, i) => i !== index),
                      },
                    })
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}

          {!readOnly && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                update({
                  trigger: {
                    ...draft.trigger,
                    filters: [...draft.trigger.filters, { field: '', operator: 'eq', value: '' }],
                  },
                })
              }
            >
              <Plus className="h-3.5 w-3.5" />
              Add a condition on the trigger
            </Button>
          )}
        </div>
      </div>

      {/* ---------------- Canvas ---------------- */}
      <div className="overflow-x-auto rounded-xl border border-line bg-surface-sunken">
        <div
          className="relative"
          style={{ width: bounds.width, height: bounds.height, minWidth: '100%' }}
        >
          {/* Edges sit under the nodes so a line never crosses a label. */}
          <svg
            className="absolute inset-0 h-full w-full"
            aria-hidden="true"
            style={{ pointerEvents: 'none' }}
          >
            <defs>
              <marker
                id="wf-arrow"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
              </marker>
            </defs>

            {draft.edges.map((edge, index) => {
              const from = at(edge.from);
              const to = at(edge.to);
              const x1 = from.x + NODE_WIDTH;
              const y1 = from.y + NODE_HEIGHT / 2;
              const x2 = to.x;
              const y2 = to.y + NODE_HEIGHT / 2;
              // A cubic with horizontal control points reads as a flow rather
              // than a diagram, and keeps the arrow entering the node square-on.
              const dx = Math.max(40, (x2 - x1) / 2);

              return (
                <g
                  key={`${edge.from}-${edge.to}-${edge.branch ?? ''}-${index}`}
                  className={
                    edge.branch === 'false'
                      ? 'text-ink-subtle'
                      : edge.branch === 'true'
                        ? 'text-positive'
                        : 'text-line-strong'
                  }
                >
                  <path
                    d={`M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    markerEnd="url(#wf-arrow)"
                  />
                  {edge.branch && (
                    <text
                      x={(x1 + x2) / 2}
                      y={(y1 + y2) / 2 - 6}
                      textAnchor="middle"
                      className="fill-current text-[10px] font-medium"
                    >
                      {edge.branch === 'true' ? 'yes' : 'no'}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Nodes */}
          {draft.nodes.map((node) => {
            const position = at(node.id);
            const nodeProblems = problemsByNode.get(node.id) ?? [];
            const hasError = nodeProblems.some((problem) => problem.severity === 'error');
            const isTarget = connectingFrom !== null && connectingFrom.id !== node.id;

            return (
              <div
                key={node.id}
                className="absolute"
                style={{ left: position.x, top: position.y, width: NODE_WIDTH }}
              >
                <button
                  type="button"
                  onClick={() => (connectingFrom ? connect(node.id) : setSelected(node.id))}
                  className={cn(
                    'w-full rounded-lg border-2 bg-surface p-2.5 text-left transition-colors',
                    hasError
                      ? 'border-critical'
                      : selected === node.id
                        ? 'border-brand-500'
                        : 'border-line hover:border-line-strong',
                    isTarget && 'ring-2 ring-brand-500/40',
                  )}
                  style={{ height: NODE_HEIGHT }}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        'shrink-0',
                        node.kind === 'condition' ? 'text-caution' : 'text-brand-600',
                      )}
                    >
                      {KIND_ICONS[node.kind]}
                    </span>
                    <span className="truncate text-[11px] font-medium uppercase tracking-wide text-ink-subtle">
                      {node.app}
                    </span>
                    {hasError && <AlertTriangle className="ml-auto h-3.5 w-3.5 shrink-0 text-critical" />}
                  </div>
                  <p className="mt-1 truncate text-[13px] font-medium text-ink">{node.label}</p>
                  {nodeProblems[0] && (
                    <p
                      className={cn(
                        'truncate text-[10px]',
                        hasError ? 'text-critical' : 'text-caution',
                      )}
                    >
                      {nodeProblems[0].message}
                    </p>
                  )}
                </button>

                {/* Output ports. A condition gets two; everything else one. */}
                {!readOnly && (
                  <div className="mt-1 flex gap-1">
                    {node.kind === 'condition' ? (
                      <>
                        <PortButton
                          label="yes →"
                          tone="positive"
                          active={connectingFrom?.id === node.id && connectingFrom.branch === 'true'}
                          onClick={() => setConnectingFrom({ id: node.id, branch: 'true' })}
                        />
                        <PortButton
                          label="no →"
                          tone="neutral"
                          active={connectingFrom?.id === node.id && connectingFrom.branch === 'false'}
                          onClick={() => setConnectingFrom({ id: node.id, branch: 'false' })}
                        />
                      </>
                    ) : (
                      <PortButton
                        label="connect →"
                        tone="neutral"
                        active={connectingFrom?.id === node.id}
                        onClick={() => setConnectingFrom({ id: node.id })}
                      />
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {draft.nodes.length === 0 && (
            <p className="absolute inset-0 flex items-center justify-center text-sm text-ink-subtle">
              Add the first step below.
            </p>
          )}
        </div>
      </div>

      {connectingFrom && (
        <p className="rounded-lg border border-brand-500/40 bg-brand-50 px-3 py-2 text-xs text-brand-800 dark:bg-brand-500/10 dark:text-brand-200">
          Now click the step this{' '}
          {connectingFrom.branch ? `“${connectingFrom.branch === 'true' ? 'yes' : 'no'}” branch` : 'step'}{' '}
          should lead to.{' '}
          <button type="button" className="underline" onClick={() => setConnectingFrom(null)}>
            Cancel
          </button>
        </p>
      )}

      {/* ---------------- Step palette ---------------- */}
      {!readOnly && (
        <div className="rounded-xl border border-line bg-surface p-3">
          <h3 className="mb-2 text-sm font-semibold text-ink">Add a step</h3>
          <div className="flex flex-wrap gap-1.5">
            {NODE_OPERATIONS.map((operation) => (
              <button
                key={`${operation.app}.${operation.operation}`}
                type="button"
                title={operation.description}
                onClick={() => addNode(operation.app, operation.operation)}
                className="rounded-full border border-line px-2.5 py-1 text-xs text-ink-muted transition-colors hover:border-brand-500 hover:text-ink"
              >
                <span className="text-ink-subtle">{operation.app}</span> · {operation.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ---------------- Selected step ---------------- */}
      {selectedNode && !readOnly && (
        <NodeInspector
          node={selectedNode}
          options={options}
          problems={problemsByNode.get(selectedNode.id) ?? []}
          onChange={(patch) =>
            update({
              nodes: draft.nodes.map((node) =>
                node.id === selectedNode.id ? { ...node, ...patch } : node,
              ),
            })
          }
          onRemove={() => removeNode(selectedNode.id)}
        />
      )}

      {/* ---------------- Problems ---------------- */}
      {problems.length > 0 && (
        <div className="rounded-xl border border-line bg-surface p-3">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
            {problems.some((problem) => problem.severity === 'error') ? (
              <>
                <Ban className="h-4 w-4 text-critical" />
                {problems.filter((problem) => problem.severity === 'error').length} things stop this
                running
              </>
            ) : (
              <>
                <AlertTriangle className="h-4 w-4 text-caution" />
                Worth a look
              </>
            )}
          </h3>
          <ul className="space-y-1">
            {problems.map((problem, index) => (
              <li key={index} className="flex items-start gap-2 text-xs">
                <Badge tone={problem.severity === 'error' ? 'critical' : 'caution'} size="sm">
                  {problem.severity}
                </Badge>
                <span className="text-ink-muted">{problem.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {problems.length === 0 && draft.nodes.length > 0 && (
        <p className="flex items-center gap-2 rounded-xl border border-positive/30 bg-positive/5 px-3 py-2 text-xs text-ink-muted">
          <Check className="h-4 w-4 text-positive" />
          This workflow is complete and can be turned on.
        </p>
      )}
    </div>
  );
}

function PortButton({
  label,
  tone,
  active,
  onClick,
}: {
  label: string;
  tone: 'positive' | 'neutral';
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors',
        active
          ? 'border-brand-500 bg-brand-500 text-white'
          : tone === 'positive'
            ? 'border-positive/40 text-positive hover:bg-positive/10'
            : 'border-line text-ink-subtle hover:bg-surface-sunken',
      )}
    >
      {label}
    </button>
  );
}

/**
 * The configuration panel for one step.
 *
 * Config keys come from the operation definition, so a node can never be
 * configured with a field its implementation does not read — and the required
 * ones are marked, because a missing required key is the single most common
 * reason a workflow silently does nothing.
 */
function NodeInspector({
  node,
  options,
  problems,
  onChange,
  onRemove,
}: {
  node: WorkflowNode;
  options: React.ComponentProps<typeof WorkflowCanvas>['options'];
  problems: WorkflowProblem[];
  onChange: (patch: Partial<WorkflowNode>) => void;
  onRemove: () => void;
}) {
  const definition = findOperation(node.app, node.operation);
  const setConfig = (key: string, value: unknown) =>
    onChange({ config: { ...node.config, [key]: value } });

  /** Config keys with a known vocabulary get a picker, not a free-text box. */
  const renderConfigField = (key: string) => {
    const value = node.config[key];
    const required = definition?.requiredConfig.includes(key) ?? false;
    const invalid = required && (value === undefined || value === '');

    const pickers: Record<string, { value: string; label: string }[]> = {
      templateId: options.templates,
      agentId: options.agents,
      promoCodeId: options.promoCodes,
      locationId: options.locations,
    };

    if (pickers[key]) {
      return (
        <Field key={key} label={key} required={required} error={invalid ? 'Required' : undefined}>
          <Select
            value={String(value ?? '')}
            placeholder="Choose one"
            options={pickers[key]!}
            onChange={(event) => setConfig(key, event.target.value)}
          />
        </Field>
      );
    }

    if (key === 'op') {
      return (
        <Field key={key} label="comparison" required={required}>
          <Select
            value={String(value ?? 'eq')}
            options={FILTER_OPERATORS.map((operator) => ({ ...operator }))}
            onChange={(event) => setConfig(key, event.target.value)}
          />
        </Field>
      );
    }

    return (
      <Field key={key} label={key} required={required} error={invalid ? 'Required' : undefined}>
        <Input
          value={String(value ?? '')}
          invalid={invalid}
          onChange={(event) => setConfig(key, event.target.value)}
        />
      </Field>
    );
  };

  // Show every required key plus anything already configured, so a value set by
  // a template is editable even if it is not in the required list.
  const configKeys = [
    ...new Set([...(definition?.requiredConfig ?? []), ...Object.keys(node.config)]),
  ];

  return (
    <div className="rounded-xl border border-brand-500/40 bg-surface p-3">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-ink">{node.label}</h3>
          <p className="text-xs text-ink-muted">{definition?.description}</p>
        </div>
        <Button variant="danger" size="sm" onClick={onRemove}>
          <Trash2 className="h-3.5 w-3.5" />
          Remove
        </Button>
      </div>

      {problems.map((problem, index) => (
        <p
          key={index}
          className={cn(
            'mb-2 rounded-lg px-2.5 py-1.5 text-xs',
            problem.severity === 'error'
              ? 'bg-critical/10 text-critical'
              : 'bg-caution/10 text-ink-muted',
          )}
        >
          {problem.message}
        </p>
      ))}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Label" hint="What this step is called on the canvas.">
          <Input value={node.label} onChange={(event) => onChange({ label: event.target.value })} />
        </Field>
        {configKeys.map(renderConfigField)}
      </div>

      {definition && definition.outputs.length > 0 && (
        <p className="mt-2 text-[11px] text-ink-subtle">
          Makes available to later steps:{' '}
          {definition.outputs.map((output) => (
            <code key={output} className="mr-1 rounded bg-surface-sunken px-1 py-0.5">
              {output}
            </code>
          ))}
        </p>
      )}
    </div>
  );
}
