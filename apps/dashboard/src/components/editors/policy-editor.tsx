'use client';

import * as React from 'react';
import { Pencil, Plus } from 'lucide-react';
import type { Policy, PolicyWindow } from '@peek/core';
import { quoteCancellation } from '@peek/core';
import { Alert, Button, Card, CardBody, Drawer, Field, Input, Select, Switch, Textarea } from '@peek/ui';
import { savePolicyAction } from '@/lib/actions';
import { money } from '@/lib/format';
import {
  EditorError,
  EditorFooter,
  MoneyInput,
  NumberField,
  RepeatableRows,
  useEditorSubmit,
} from './editor-kit';

/**
 * Cancellation policy editor.
 *
 * Policies are evaluated from the largest `hoursBefore` downwards, and getting
 * that order wrong does not throw — it silently refunds people who cancelled at
 * the last minute. Nobody notices until the month closes.
 *
 * The defence is the ladder preview: quote a real cancellation through the real
 * lifecycle engine at seven points on the timeline and show the refund at each.
 * A policy that pays better the later you cancel becomes obvious in the column.
 */

type Draft = {
  id?: string;
  name: string;
  description: string;
  cancellationWindows: PolicyWindow[];
  rescheduleWindows: PolicyWindow[];
  allowSelfReschedule: boolean;
  rescheduleFee: number;
  preferStoreCredit: boolean;
  storeCreditExpiryDays: number;
  isDefault: boolean;
};

function emptyDraft(): Draft {
  return {
    name: '',
    description: '',
    cancellationWindows: [
      { hoursBefore: 48, refundPercent: 100, fee: 0, label: 'More than 48 hours' },
      { hoursBefore: 24, refundPercent: 50, fee: 0, label: '24–48 hours' },
      { hoursBefore: 0, refundPercent: 0, fee: 0, label: 'Under 24 hours' },
    ],
    rescheduleWindows: [
      { hoursBefore: 24, refundPercent: 100, fee: 0, label: 'More than 24 hours' },
      { hoursBefore: 0, refundPercent: 0, fee: 0, label: 'Under 24 hours' },
    ],
    allowSelfReschedule: true,
    rescheduleFee: 0,
    preferStoreCredit: false,
    storeCreditExpiryDays: 365,
    isDefault: false,
  };
}

function toDraft(policy: Policy): Draft {
  return {
    id: policy.id,
    name: policy.name,
    description: policy.description,
    cancellationWindows: policy.cancellationWindows.map((window) => ({ ...window })),
    rescheduleWindows: policy.rescheduleWindows.map((window) => ({ ...window })),
    allowSelfReschedule: policy.allowSelfReschedule,
    rescheduleFee: policy.rescheduleFee,
    preferStoreCredit: policy.preferStoreCredit,
    storeCreditExpiryDays: policy.storeCreditExpiryDays,
    isDefault: policy.isDefault,
  };
}

/** Points on the timeline an operator actually gets asked about. */
const PREVIEW_HOURS = [168, 72, 48, 26, 12, 3, 0];

/** A representative booking to quote against — $240 paid, nothing refunded yet. */
const SAMPLE_PAID = 24_000;

function WindowRows({
  rows,
  onChange,
  error,
  label,
}: {
  rows: PolicyWindow[];
  onChange: (next: PolicyWindow[]) => void;
  error?: string;
  label: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-semibold text-ink">{label}</h3>
        <span className="text-xs text-ink-subtle">Widest window first</span>
      </div>

      {error && (
        <p className="rounded-lg border border-critical/40 bg-critical/10 px-3 py-2 text-xs text-critical">
          {error}
        </p>
      )}

      <RepeatableRows
        rows={rows}
        minRows={1}
        addLabel="Add a window"
        onChange={onChange}
        makeEmpty={() => ({ hoursBefore: 0, refundPercent: 0, fee: 0, label: 'New window' })}
        renderRow={(window, update) => (
          <div className="grid gap-2 sm:grid-cols-4">
            <Field label="Shown as">
              <Input value={window.label} onChange={(event) => update({ label: event.target.value })} />
            </Field>
            <Field label="From (hours before)">
              <Input
                type="number"
                min={0}
                value={String(window.hoursBefore)}
                onChange={(event) =>
                  update({ hoursBefore: Number.parseInt(event.target.value, 10) || 0 })
                }
              />
            </Field>
            <Field label="Refund">
              <Input
                type="number"
                min={0}
                max={100}
                trailing="%"
                value={String(window.refundPercent)}
                onChange={(event) =>
                  update({ refundPercent: Number.parseInt(event.target.value, 10) || 0 })
                }
              />
            </Field>
            <Field label="Fee retained">
              <MoneyInput value={window.fee} onChange={(fee) => update({ fee })} />
            </Field>
          </div>
        )}
      />
    </div>
  );
}

export function PolicyEditorButton({ existing }: { existing?: Policy }) {
  const [draft, setDraft] = React.useState<Draft | null>(null);

  const submit = useEditorSubmit((payload: Draft) => savePolicyAction(payload as never), {
    successMessage: 'Policy saved',
    onSuccess: () => setDraft(null),
  });

  const update = (patch: Partial<Draft>) =>
    setDraft((current) => (current ? { ...current, ...patch } : current));

  /**
   * Quote the unsaved policy through the same engine the portal and the
   * bookings drawer use, so what an operator previews is exactly what a guest
   * would be told.
   */
  const preview = React.useMemo(() => {
    if (!draft) return null;

    const policy = {
      ...draft,
      id: draft.id ?? 'preview',
      orgId: 'preview',
      createdAt: '',
      updatedAt: '',
    } as unknown as Policy;

    const now = new Date();
    return PREVIEW_HOURS.map((hours) => {
      const startAt = new Date(now.getTime() + hours * 3_600_000).toISOString();
      const quote = quoteCancellation(
        {
          startAt,
          totals: { grandTotal: SAMPLE_PAID, paidTotal: SAMPLE_PAID, refundedTotal: 0 },
        } as never,
        policy,
        now.toISOString(),
      );
      return {
        hours,
        refund: quote.refundAmount,
        credit: quote.storeCreditAmount,
        window: quote.window?.label,
      };
    });
  }, [draft]);

  // The failure this preview exists to catch.
  const inversion = React.useMemo(() => {
    if (!preview) return null;
    for (let i = 1; i < preview.length; i += 1) {
      const later = preview[i]!;
      const earlier = preview[i - 1]!;
      if (later.refund + later.credit > earlier.refund + earlier.credit) {
        return `Cancelling ${later.hours}h out pays more than cancelling ${earlier.hours}h out.`;
      }
    }
    return null;
  }, [preview]);

  return (
    <>
      <Button
        variant={existing ? 'ghost' : 'secondary'}
        size="sm"
        onClick={() => setDraft(existing ? toDraft(existing) : emptyDraft())}
      >
        {existing ? (
          <>
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </>
        ) : (
          <>
            <Plus className="h-3.5 w-3.5" />
            New policy
          </>
        )}
      </Button>

      <Drawer
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={draft?.id ? `Edit ${draft.name}` : 'New cancellation policy'}
        width="xl"
        footer={
          draft && (
            <EditorFooter
              onCancel={() => setDraft(null)}
              onSave={() => submit.submit(draft)}
              pending={submit.pending}
            />
          )
        }
      >
        {draft && (
          <div className="space-y-6">
            <EditorError error={submit.error} />

            <div className="space-y-3">
              <Field label="Name" required error={submit.fieldErrors.name}>
                <Input
                  value={draft.name}
                  placeholder="Standard 48-hour"
                  invalid={Boolean(submit.fieldErrors.name)}
                  onChange={(event) => update({ name: event.target.value })}
                />
              </Field>
              <Field label="Shown to guests as" hint="Appears at checkout and in the portal.">
                <Textarea
                  rows={2}
                  value={draft.description}
                  onChange={(event) => update({ description: event.target.value })}
                />
              </Field>
            </div>

            <WindowRows
              label="Cancellation"
              rows={draft.cancellationWindows}
              error={submit.fieldErrors.cancellationWindows}
              onChange={(cancellationWindows) => update({ cancellationWindows })}
            />

            <WindowRows
              label="Reschedule"
              rows={draft.rescheduleWindows}
              error={submit.fieldErrors.rescheduleWindows}
              onChange={(rescheduleWindows) => update({ rescheduleWindows })}
            />

            <Card>
              <CardBody className="space-y-4">
                <Switch
                  checked={draft.allowSelfReschedule}
                  onChange={(allowSelfReschedule) => update({ allowSelfReschedule })}
                  label="Guests can reschedule themselves"
                  description="From the portal, without emailing you. Cuts inbound volume sharply."
                />

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Reschedule fee" error={submit.fieldErrors.rescheduleFee}>
                    <MoneyInput
                      value={draft.rescheduleFee}
                      onChange={(rescheduleFee) => update({ rescheduleFee })}
                    />
                  </Field>
                  <NumberField
                    label="Store credit expires after"
                    suffix="days"
                    hint="0 means it never expires."
                    value={draft.storeCreditExpiryDays}
                    min={0}
                    error={submit.fieldErrors.storeCreditExpiryDays}
                    onChange={(storeCreditExpiryDays) => update({ storeCreditExpiryDays })}
                  />
                </div>

                <Switch
                  checked={draft.preferStoreCredit}
                  onChange={(preferStoreCredit) => update({ preferStoreCredit })}
                  label="Offer store credit before a cash refund"
                  description="Keeps the revenue and usually the guest. They can still ask for cash."
                />

                <Switch
                  checked={draft.isDefault}
                  onChange={(isDefault) => update({ isDefault })}
                  label="Use for new products"
                  description="Exactly one policy is the default; setting this clears the others."
                />
              </CardBody>
            </Card>

            {/* What a guest is actually told, at each point on the clock. */}
            {preview && (
              <Card>
                <CardBody className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      Refund on a {money(SAMPLE_PAID)} booking
                    </h4>
                    <span className="text-[11px] text-ink-subtle">Quoted by the lifecycle engine</span>
                  </div>

                  {inversion && (
                    <Alert tone="critical" title="Cancelling later pays better">
                      {inversion} Check the window order — the widest `hours before` has to come first.
                    </Alert>
                  )}

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-ink-subtle">
                          <th className="py-1 pr-3 font-medium">Cancelled</th>
                          <th className="py-1 pr-3 font-medium">Window</th>
                          <th className="py-1 pr-3 font-medium">Cash back</th>
                          {draft.preferStoreCredit && (
                            <th className="py-1 font-medium">Store credit</th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {preview.map((row) => (
                          <tr key={row.hours} className="border-t border-line">
                            <td className="py-1.5 pr-3 text-ink-muted">
                              {row.hours === 0 ? 'At start time' : `${row.hours}h before`}
                            </td>
                            <td className="py-1.5 pr-3 text-ink-subtle">{row.window ?? '—'}</td>
                            <td className="py-1.5 pr-3 font-medium tabular-nums text-ink">
                              {money(row.refund)}
                            </td>
                            {draft.preferStoreCredit && (
                              <td className="py-1.5 tabular-nums text-ink">{money(row.credit)}</td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardBody>
              </Card>
            )}
          </div>
        )}
      </Drawer>
    </>
  );
}
