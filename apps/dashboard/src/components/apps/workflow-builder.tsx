'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { FlaskConical, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import type { Workflow } from '@peek/core';
import { canActivate, validateWorkflow } from '@peek/core';
import { Alert, Badge, Button, Drawer, Field, Input, Select, Textarea, useToast } from '@peek/ui';
import { deleteWorkflowAction, runWorkflowAction, saveWorkflowAction } from '@/lib/actions';
import { EditorError, EditorFooter, useEditorSubmit } from '@/components/editors/editor-kit';
import { WorkflowCanvas, type WorkflowDraft } from './workflow-canvas';

/**
 * The workflow builder drawer.
 *
 * The test button matters more than it looks. A workflow is the one thing in
 * the platform an operator builds and then cannot observe until something
 * real happens — sometimes weeks later, usually at the worst moment. A dry run
 * walks the actual graph and evaluates the actual conditions against plausible
 * values, so the branch that would never have been taken shows up now.
 */

export interface WorkflowBuilderOptions {
  templates: { value: string; label: string }[];
  agents: { value: string; label: string }[];
  products: { value: string; label: string }[];
  promoCodes: { value: string; label: string }[];
  locations: { value: string; label: string }[];
}

function emptyDraft(): WorkflowDraft {
  return {
    name: '',
    description: '',
    status: 'draft',
    trigger: { kind: 'event', spec: 'booking.created', filters: [] },
    nodes: [],
    edges: [],
  };
}

function toDraft(workflow: Workflow): WorkflowDraft {
  return {
    id: workflow.id,
    name: workflow.name,
    description: workflow.description,
    status: workflow.status,
    trigger: {
      ...workflow.trigger,
      filters: workflow.trigger.filters.map((filter) => ({ ...filter })),
    },
    nodes: workflow.nodes.map((node) => ({ ...node, config: { ...node.config } })),
    edges: workflow.edges.map((edge) => ({ ...edge })),
  };
}

export function WorkflowBuilderButton({
  existing,
  options,
  canEdit,
}: {
  existing?: Workflow;
  options: WorkflowBuilderOptions;
  canEdit: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [draft, setDraft] = React.useState<WorkflowDraft | null>(null);
  const [testResult, setTestResult] = React.useState<{
    status: string;
    error?: string;
    steps: { nodeId: string; status: string; output?: string }[];
  } | null>(null);
  const [testing, setTesting] = React.useState(false);

  const submit = useEditorSubmit((payload: WorkflowDraft) => saveWorkflowAction(payload), {
    successMessage: 'Workflow saved',
    onSuccess: () => setDraft(null),
  });

  const remove = useEditorSubmit((id: string) => deleteWorkflowAction(id), {
    successMessage: 'Workflow deleted',
    onSuccess: () => setDraft(null),
  });

  const problems = React.useMemo(
    () => (draft ? validateWorkflow(draft) : []),
    [draft],
  );
  const runnable = draft !== null && draft.nodes.length > 0 && canActivate(problems);

  const test = async () => {
    if (!draft?.id) {
      toast.push({ title: 'Save it first', description: 'A dry run needs a saved workflow.', tone: 'neutral' });
      return;
    }
    setTesting(true);
    setTestResult(null);
    const result = await runWorkflowAction(draft.id, true);
    setTesting(false);

    if (!result.ok) {
      toast.push({ title: 'Could not test', description: result.error, tone: 'critical' });
      return;
    }
    setTestResult(result.data!);
  };

  const runForReal = async () => {
    if (!existing) return;
    const result = await runWorkflowAction(existing.id, false);
    if (!result.ok) {
      toast.push({ title: 'Run failed', description: result.error, tone: 'critical' });
      return;
    }
    toast.push({
      title: `Run ${result.data!.status}`,
      description: result.data!.error ?? `${result.data!.steps.length} steps`,
      tone: result.data!.status === 'failed' ? 'critical' : 'positive',
    });
    router.refresh();
  };

  const labelFor = (nodeId: string) =>
    draft?.nodes.find((node) => node.id === nodeId)?.label ?? nodeId;

  return (
    <>
      <div className="flex items-center gap-1.5">
        {existing && canEdit && existing.status === 'active' && (
          <Button variant="ghost" size="sm" onClick={runForReal} title="Run this workflow now">
            <Play className="h-3.5 w-3.5" />
            Run
          </Button>
        )}
        <Button
          variant={existing ? 'ghost' : 'secondary'}
          size="sm"
          onClick={() => {
            setTestResult(null);
            setDraft(existing ? toDraft(existing) : emptyDraft());
          }}
        >
          {existing ? (
            <>
              <Pencil className="h-3.5 w-3.5" />
              {canEdit ? 'Edit' : 'View'}
            </>
          ) : (
            <>
              <Plus className="h-3.5 w-3.5" />
              New workflow
            </>
          )}
        </Button>
      </div>

      <Drawer
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={draft?.id ? draft.name || 'Workflow' : 'New workflow'}
        description={draft?.description}
        width="xl"
        footer={
          draft &&
          canEdit && (
            <EditorFooter
              onCancel={() => setDraft(null)}
              onSave={() => submit.submit(draft)}
              pending={submit.pending}
              saveLabel={draft.status === 'active' ? 'Save and activate' : 'Save'}
              destructive={
                draft.id ? (
                  <div className="flex gap-2">
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={remove.pending}
                      onClick={() => remove.submit(draft.id!)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </Button>
                    <Button variant="secondary" size="sm" disabled={testing || !runnable} onClick={test}>
                      <FlaskConical className="h-3.5 w-3.5" />
                      {testing ? 'Testing…' : 'Test run'}
                    </Button>
                  </div>
                ) : undefined
              }
            />
          )
        }
      >
        {draft && (
          <div className="space-y-4">
            <EditorError error={submit.error ?? remove.error} />

            {submit.fieldErrors.graph && (
              <Alert tone="critical" title="Cannot be turned on yet">
                {submit.fieldErrors.graph}
              </Alert>
            )}

            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <Field label="Name" required error={submit.fieldErrors.name}>
                <Input
                  value={draft.name}
                  placeholder="New booking → Slack"
                  disabled={!canEdit}
                  invalid={Boolean(submit.fieldErrors.name)}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                />
              </Field>
              <Field label="Status">
                <Select
                  value={draft.status}
                  disabled={!canEdit}
                  options={[
                    { value: 'draft', label: 'Draft' },
                    { value: 'active', label: 'Active' },
                    { value: 'paused', label: 'Paused' },
                  ]}
                  onChange={(event) =>
                    setDraft({ ...draft, status: event.target.value as WorkflowDraft['status'] })
                  }
                />
              </Field>
            </div>

            <Field label="Description">
              <Textarea
                rows={2}
                value={draft.description ?? ''}
                disabled={!canEdit}
                onChange={(event) => setDraft({ ...draft, description: event.target.value })}
              />
            </Field>

            {/* A draft may be saved broken; only activation is gated. */}
            {draft.status === 'active' && !canActivate(problems) && (
              <Alert tone="caution" title="This will not save as active">
                Fix the errors below, or set it back to draft to keep working on it.
              </Alert>
            )}

            <WorkflowCanvas
              draft={draft}
              onChange={setDraft}
              options={options}
              readOnly={!canEdit}
            />

            {testResult && (
              <div className="rounded-xl border border-line bg-surface p-3">
                <div className="mb-2 flex items-center gap-2">
                  <FlaskConical className="h-4 w-4 text-ink-muted" />
                  <h3 className="text-sm font-semibold text-ink">
                    Dry run {testResult.status}
                  </h3>
                  <Badge tone="neutral" size="sm">
                    nothing was written
                  </Badge>
                </div>

                {testResult.error && (
                  <p className="mb-2 rounded-lg bg-critical/10 px-2.5 py-1.5 text-xs text-critical">
                    {testResult.error}
                  </p>
                )}

                <ol className="space-y-1">
                  {testResult.steps.map((step, index) => (
                    <li key={index} className="flex items-start gap-2 text-xs">
                      <Badge
                        tone={
                          step.status === 'succeeded'
                            ? 'positive'
                            : step.status === 'skipped'
                              ? 'neutral'
                              : 'critical'
                        }
                        size="sm"
                      >
                        {step.status}
                      </Badge>
                      <span className="font-medium text-ink">{labelFor(step.nodeId)}</span>
                      {step.output && <span className="text-ink-muted">— {step.output}</span>}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </>
  );
}
