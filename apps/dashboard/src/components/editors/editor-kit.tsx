'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { Alert, Button, Field, Input, useToast } from '@peek/ui';

/**
 * Shared machinery for every configuration editor.
 *
 * The editors differ enormously in shape — a duration ladder looks nothing like
 * a tax rate — but they all have the same *lifecycle*: hold a draft, submit it,
 * surface field errors, refresh the server components underneath, close. That
 * lifecycle is what lives here, so an editor file contains only the fields that
 * make it different.
 */

export interface EditorSubmitState {
  pending: boolean;
  error?: string;
  fieldErrors: Record<string, string>;
}

export interface SaveResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  fieldErrors?: Record<string, string>;
}

/**
 * Wraps a server action call.
 *
 * `router.refresh()` rather than local state patching: the pages under an
 * editor are server components reading the repository, and a config change
 * ripples further than the editor can know — repricing a rate plan moves
 * revenue on the dashboard. Re-rendering from the source is both simpler and
 * the only version that stays correct.
 */
export function useEditorSubmit<TDraft, TResult>(
  action: (draft: TDraft) => Promise<SaveResult<TResult>>,
  options: { onSuccess?: (data: TResult) => void; successMessage?: string } = {},
) {
  const router = useRouter();
  const toast = useToast();
  const [state, setState] = React.useState<EditorSubmitState>({
    pending: false,
    fieldErrors: {},
  });

  const submit = React.useCallback(
    async (draft: TDraft) => {
      setState({ pending: true, fieldErrors: {} });
      try {
        const result = await action(draft);
        if (!result.ok) {
          setState({
            pending: false,
            error: result.error,
            fieldErrors: result.fieldErrors ?? {},
          });
          return false;
        }
        setState({ pending: false, fieldErrors: {} });
        if (options.successMessage) toast.push({ tone: 'positive', title: options.successMessage });
        options.onSuccess?.(result.data as TResult);
        router.refresh();
        return true;
      } catch {
        // A thrown action means the transport failed, not that the input was
        // wrong — say so rather than blaming a field.
        setState({
          pending: false,
          error: 'Could not reach the server. Your changes were not saved.',
          fieldErrors: {},
        });
        return false;
      }
    },
    [action, options, router, toast],
  );

  const clearError = React.useCallback(
    (field: string) =>
      setState((current) => {
        if (!current.fieldErrors[field]) return current;
        const { [field]: _removed, ...rest } = current.fieldErrors;
        return { ...current, fieldErrors: rest };
      }),
    [],
  );

  return { ...state, submit, clearError };
}

/** The banner an editor shows for a whole-form failure. */
export function EditorError({ error }: { error?: string }) {
  if (!error) return null;
  return (
    <Alert tone="critical" title="Not saved">
      {error}
    </Alert>
  );
}

/* ------------------------------------------------------------------ *
 * Money input
 * ------------------------------------------------------------------ */

/**
 * Edits cents while showing currency.
 *
 * The draft holds the raw string, not the parsed number, so a half-typed
 * "12." does not round-trip to "12" under the cursor. Parsing happens on
 * change for the caller and on blur for the display.
 */
export function MoneyInput({
  value,
  onChange,
  invalid,
  id,
  disabled,
}: {
  value: number;
  onChange: (cents: number) => void;
  invalid?: boolean;
  id?: string;
  disabled?: boolean;
}) {
  const [text, setText] = React.useState(() => (value / 100).toFixed(2));

  // Re-sync when the parent replaces the draft (switching which row is open).
  React.useEffect(() => {
    setText((current) => {
      const parsed = Math.round(Number.parseFloat(current) * 100);
      return Number.isFinite(parsed) && parsed === value ? current : (value / 100).toFixed(2);
    });
  }, [value]);

  return (
    <Input
      id={id}
      inputMode="decimal"
      leading="$"
      value={text}
      invalid={invalid}
      disabled={disabled}
      onChange={(event) => {
        const next = event.target.value;
        if (!/^\d*\.?\d{0,2}$/.test(next)) return;
        setText(next);
        const parsed = Math.round(Number.parseFloat(next) * 100);
        onChange(Number.isFinite(parsed) ? parsed : 0);
      }}
      onBlur={() => setText((value / 100).toFixed(2))}
    />
  );
}

/** Percentages are stored in basis points; operators think in percent. */
export function PercentInput({
  valueBps,
  onChange,
  invalid,
  id,
  max = 100,
}: {
  valueBps: number;
  onChange: (bps: number) => void;
  invalid?: boolean;
  id?: string;
  max?: number;
}) {
  const [text, setText] = React.useState(() => String(valueBps / 100));

  React.useEffect(() => {
    setText((current) => (Math.round(Number.parseFloat(current) * 100) === valueBps ? current : String(valueBps / 100)));
  }, [valueBps]);

  return (
    <Input
      id={id}
      inputMode="decimal"
      trailing="%"
      value={text}
      invalid={invalid}
      onChange={(event) => {
        const next = event.target.value;
        if (!/^\d*\.?\d{0,2}$/.test(next)) return;
        setText(next);
        const parsed = Math.round(Number.parseFloat(next) * 100);
        onChange(Number.isFinite(parsed) ? Math.min(parsed, max * 100) : 0);
      }}
      onBlur={() => setText(String(valueBps / 100))}
    />
  );
}

/* ------------------------------------------------------------------ *
 * Multi-select and repeatable rows
 * ------------------------------------------------------------------ */

/** Toggle chips. Used wherever the domain stores an array of ids. */
export function MultiSelect<T extends string>({
  options,
  selected,
  onChange,
  emptyMeansAll,
}: {
  options: { value: T; label: string }[];
  selected: T[];
  onChange: (next: T[]) => void;
  /** Renders the "no selection = everything" hint some fields genuinely mean. */
  emptyMeansAll?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((option) => {
        const active = selected.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() =>
              onChange(
                active ? selected.filter((entry) => entry !== option.value) : [...selected, option.value],
              )
            }
            className={
              active
                ? 'rounded-full border border-brand-500 bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700 dark:bg-brand-500/15 dark:text-brand-300'
                : 'rounded-full border border-line px-2.5 py-1 text-xs text-ink-muted transition-colors hover:border-line-strong hover:text-ink'
            }
          >
            {option.label}
          </button>
        );
      })}
      {emptyMeansAll && selected.length === 0 && (
        <span className="self-center text-xs text-ink-subtle">None selected — applies to all</span>
      )}
    </div>
  );
}

/**
 * A list of repeating sub-records: duration tiers, policy windows, pricing
 * rules. Every one of these needs add, remove and a stable key, and getting
 * the key wrong (index, typically) makes React reuse the wrong input's state
 * the moment a row is deleted from the middle.
 */
export function RepeatableRows<T>({
  rows,
  onChange,
  makeEmpty,
  renderRow,
  addLabel,
  emptyLabel,
  minRows = 0,
}: {
  rows: T[];
  onChange: (next: T[]) => void;
  makeEmpty: () => T;
  renderRow: (row: T, update: (patch: Partial<T>) => void, index: number) => React.ReactNode;
  addLabel: string;
  emptyLabel?: string;
  minRows?: number;
}) {
  // Identity is tracked outside the row objects so the caller's shape stays a
  // plain domain type it can send straight to the server.
  const keys = React.useRef<WeakMap<object, string>>(new WeakMap());
  const keyFor = (row: T, index: number) => {
    if (typeof row !== 'object' || row === null) return String(index);
    const existing = keys.current.get(row as object);
    if (existing) return existing;
    const key = `row-${Math.random().toString(36).slice(2)}`;
    keys.current.set(row as object, key);
    return key;
  };

  return (
    <div className="space-y-2">
      {rows.length === 0 && emptyLabel && (
        <p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-xs text-ink-subtle">
          {emptyLabel}
        </p>
      )}

      {rows.map((row, index) => (
        <div
          key={keyFor(row, index)}
          className="flex items-start gap-2 rounded-lg border border-line bg-surface-sunken/50 p-2.5"
        >
          <div className="min-w-0 flex-1">
            {renderRow(
              row,
              (patch) =>
                onChange(rows.map((entry, i) => (i === index ? { ...entry, ...patch } : entry))),
              index,
            )}
          </div>
          <button
            type="button"
            disabled={rows.length <= minRows}
            onClick={() => onChange(rows.filter((_, i) => i !== index))}
            className="mt-0.5 shrink-0 rounded-md p-1.5 text-ink-subtle transition-colors hover:bg-critical/10 hover:text-critical disabled:cursor-not-allowed disabled:opacity-30"
            aria-label="Remove row"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}

      <Button type="button" variant="secondary" size="sm" onClick={() => onChange([...rows, makeEmpty()])}>
        <Plus className="h-3.5 w-3.5" />
        {addLabel}
      </Button>
    </div>
  );
}

/** A labelled numeric field that keeps its own text state, like MoneyInput. */
export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  hint,
  error,
  suffix,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  hint?: string;
  error?: string;
  suffix?: string;
}) {
  return (
    <Field label={label} hint={hint} error={error}>
      <Input
        type="number"
        inputMode="numeric"
        value={String(value)}
        min={min}
        max={max}
        trailing={suffix}
        invalid={Boolean(error)}
        onChange={(event) => {
          const parsed = Number.parseInt(event.target.value, 10);
          onChange(Number.isFinite(parsed) ? parsed : 0);
        }}
      />
    </Field>
  );
}

/** Standard footer: cancel on the left of the primary, destructive far left. */
export function EditorFooter({
  onCancel,
  onSave,
  pending,
  saveLabel = 'Save',
  destructive,
}: {
  onCancel: () => void;
  onSave: () => void;
  pending: boolean;
  saveLabel?: string;
  destructive?: React.ReactNode;
}) {
  return (
    <>
      {destructive && <div className="mr-auto">{destructive}</div>}
      <Button variant="ghost" onClick={onCancel} disabled={pending}>
        Cancel
      </Button>
      <Button onClick={onSave} disabled={pending}>
        {pending ? 'Saving…' : saveLabel}
      </Button>
    </>
  );
}
