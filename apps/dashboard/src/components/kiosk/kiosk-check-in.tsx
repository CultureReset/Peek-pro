'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Check, CreditCard, PenLine, Plus, Ticket } from 'lucide-react';
import type { WaiverField } from '@peek/core';
import { money } from '@/lib/format';
import { SignaturePad } from '@/components/guest/waiver-signer';

/**
 * Kiosk check-in.
 *
 * A checklist rather than a wizard. A wizard is right when every step is
 * required and ordered; here a party may already have signed online, may owe
 * nothing, and may not want extras — and forcing them through four screens to
 * discover that is exactly the friction the kiosk exists to remove.
 *
 * So: the outstanding items are listed, each opens in place, and the check-in
 * button stays visible the whole time. Nothing is required except the waiver,
 * because a waiver is the one thing that cannot be sorted out afterwards.
 */

export interface KioskBooking {
  code: string;
  status: string;
  guestFirstName: string;
  productName: string;
  startAt: string;
  startLabel: string;
  locationName: string;
  meetingPoint?: string;
  whatToBring: string[];
  isToday: boolean;
  balanceDue: number;
  waiverStatus: string;
  participants: { id: string; name: string; signed: boolean }[];
  template?: {
    id: string;
    name: string;
    version: number;
    body: string;
    fields: WaiverField[];
    requiresGuardianForMinors: boolean;
    minorAgeThreshold: number;
  };
  upsells: {
    id: string;
    name: string;
    description: string;
    price: number;
    pricingBasis: string;
    maxQuantity: number;
  }[];
  companyName: string;
}

type Panel = 'none' | 'waiver' | 'pay' | 'extras';

export function KioskCheckIn({ data }: { data: KioskBooking }) {
  const router = useRouter();
  const [panel, setPanel] = React.useState<Panel>('none');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<{ resourceCodes: string[] } | null>(null);

  const unsigned = data.participants.filter((participant) => !participant.signed);
  const needsWaiver = Boolean(data.template) && unsigned.length > 0;
  const owes = data.balanceDue > 0;
  const alreadyIn = data.status === 'checked_in';

  /**
   * Return to the start after a short pause.
   *
   * The single most important behaviour in the whole surface: a kiosk that
   * stays on a confirmation screen shows the previous guest's name and trip to
   * whoever walks up next.
   */
  React.useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => router.push('/kiosk'), 12_000);
    return () => clearTimeout(timer);
  }, [done, router]);

  const checkIn = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/kiosk/check-in', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: data.code }),
      });
      const body = await response.json();

      if (!response.ok) {
        setError(body.detail ?? body.title ?? 'Something went wrong. Please ask a member of the team.');
        return;
      }
      setDone({ resourceCodes: body.data.assignedResourceCodes ?? [] });
    } catch {
      setError('We could not reach the system. Please ask a member of the team.');
    } finally {
      setBusy(false);
    }
  };

  /* ---------------- Done ---------------- */

  if (done || alreadyIn) {
    const codes = done?.resourceCodes ?? [];
    return (
      <div className="py-6 text-center">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-positive/15">
          <Check className="h-10 w-10 text-positive" />
        </div>
        <h1 className="mt-5 text-2xl font-semibold tracking-[-0.01em] text-ink">
          You're checked in, {data.guestFirstName}
        </h1>
        <p className="mt-2 text-base text-ink-muted">
          {data.productName} · {data.startLabel}
        </p>

        {codes.length > 0 && (
          <div className="mx-auto mt-6 max-w-sm rounded-2xl border border-line bg-surface p-5">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-subtle">
              Your equipment
            </p>
            <p className="mt-2 text-2xl font-semibold tracking-wide text-ink">{codes.join(' · ')}</p>
            <p className="mt-1.5 text-xs text-ink-muted">
              Quote these at the counter and the team will bring them out.
            </p>
          </div>
        )}

        {data.meetingPoint && (
          <div className="mx-auto mt-4 max-w-sm rounded-2xl bg-surface-sunken p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-subtle">
              Where to go
            </p>
            <p className="mt-1 text-sm text-ink">{data.meetingPoint}</p>
          </div>
        )}

        <button
          type="button"
          onClick={() => router.push('/kiosk')}
          className="mt-8 h-14 rounded-2xl border border-line bg-surface px-8 text-base font-medium text-ink"
        >
          Done
        </button>
        <p className="mt-3 text-xs text-ink-subtle">This screen clears itself in a moment.</p>
      </div>
    );
  }

  /* ---------------- Wrong day ---------------- */

  if (!data.isToday) {
    return (
      <div className="py-6 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-caution/15">
          <AlertTriangle className="h-8 w-8 text-caution" />
        </div>
        <h1 className="mt-5 text-xl font-semibold text-ink">This booking is not for today</h1>
        <p className="mt-2 text-base text-ink-muted">
          {data.productName} is booked for {data.startLabel}.
        </p>
        <p className="mt-4 text-sm text-ink-subtle">
          If that is not right, a member of the team can move it for you.
        </p>
        <button
          type="button"
          onClick={() => router.push('/kiosk')}
          className="mt-6 h-14 rounded-2xl border border-line bg-surface px-8 text-base font-medium text-ink"
        >
          Start again
        </button>
      </div>
    );
  }

  /* ---------------- Checklist ---------------- */

  return (
    <div>
      <div className="rounded-2xl border border-line bg-surface p-5">
        <h1 className="text-2xl font-semibold tracking-[-0.01em] text-ink">
          Hello {data.guestFirstName}
        </h1>
        <p className="mt-1 text-base text-ink-muted">
          {data.productName} · {data.startLabel}
        </p>
        {data.locationName && (
          <p className="mt-0.5 text-sm text-ink-subtle">{data.locationName}</p>
        )}
      </div>

      {error && (
        <p className="mt-4 rounded-xl bg-critical/10 px-4 py-3 text-sm text-critical">{error}</p>
      )}

      <div className="mt-4 space-y-3">
        {/* Waiver — the only genuine blocker. */}
        {needsWaiver && (
          <ChecklistItem
            icon={<PenLine className="h-5 w-5" />}
            title={`${unsigned.length} ${unsigned.length === 1 ? 'waiver' : 'waivers'} to sign`}
            detail={unsigned.map((participant) => participant.name).join(', ')}
            required
            open={panel === 'waiver'}
            onToggle={() => setPanel(panel === 'waiver' ? 'none' : 'waiver')}
          >
            <KioskWaiver
              bookingCode={data.code}
              template={data.template!}
              participants={unsigned}
              companyName={data.companyName}
              onAllSigned={() => {
                setPanel('none');
                router.refresh();
              }}
            />
          </ChecklistItem>
        )}

        {/* Balance. Not a blocker — a guest turned away over a card reader is
            worse for everyone than a balance settled at the counter. */}
        {owes && (
          <ChecklistItem
            icon={<CreditCard className="h-5 w-5" />}
            title={`${money(data.balanceDue)} still to pay`}
            detail="You can settle this here or at the counter"
            open={panel === 'pay'}
            onToggle={() => setPanel(panel === 'pay' ? 'none' : 'pay')}
          >
            <div className="rounded-xl bg-surface-sunken p-4 text-center">
              <p className="text-sm text-ink-muted">
                Tap or insert your card on the reader beside this screen.
              </p>
              <p className="mt-2 text-xs text-ink-subtle">
                Card payment is modelled rather than connected in this build, so nothing is charged.
              </p>
            </div>
          </ChecklistItem>
        )}

        {/* Extras. */}
        {data.upsells.length > 0 && (
          <ChecklistItem
            icon={<Plus className="h-5 w-5" />}
            title="Add anything else?"
            detail={data.upsells
              .slice(0, 3)
              .map((upsell) => upsell.name)
              .join(' · ')}
            open={panel === 'extras'}
            onToggle={() => setPanel(panel === 'extras' ? 'none' : 'extras')}
          >
            <KioskExtras bookingCode={data.code} upsells={data.upsells} onAdded={() => router.refresh()} />
          </ChecklistItem>
        )}

        {!needsWaiver && !owes && (
          <div className="flex items-center gap-3 rounded-2xl border border-positive/30 bg-positive/5 p-4">
            <Check className="h-5 w-5 shrink-0 text-positive" />
            <p className="text-sm text-ink">
              Everything is in order — nothing to sign, nothing to pay.
            </p>
          </div>
        )}
      </div>

      {data.whatToBring.length > 0 && (
        <div className="mt-4 rounded-2xl bg-surface-sunken p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-subtle">
            What to bring
          </p>
          <ul className="mt-1.5 space-y-0.5 text-sm text-ink-muted">
            {data.whatToBring.map((item) => (
              <li key={item}>· {item}</li>
            ))}
          </ul>
        </div>
      )}

      <button
        type="button"
        onClick={checkIn}
        disabled={busy || needsWaiver}
        className="mt-5 flex h-16 w-full items-center justify-center gap-2 rounded-2xl bg-brand-600 text-lg font-semibold text-white shadow-sm transition-colors active:bg-brand-700 disabled:cursor-not-allowed disabled:bg-line-strong"
      >
        <Ticket className="h-5 w-5" />
        {busy ? 'Checking you in…' : 'Check in'}
      </button>

      {needsWaiver && (
        <p className="mt-2 text-center text-sm text-ink-subtle">
          Everyone needs to sign the waiver before we can check you in.
        </p>
      )}
    </div>
  );
}

function ChecklistItem({
  icon,
  title,
  detail,
  required,
  open,
  onToggle,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  detail?: string;
  required?: boolean;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-4 p-4 text-left"
      >
        <span
          className={
            required
              ? 'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-caution/15 text-caution'
              : 'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-sunken text-ink-muted'
          }
        >
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-medium text-ink">{title}</span>
          {detail && <span className="mt-0.5 block truncate text-sm text-ink-muted">{detail}</span>}
        </span>
        <span className="shrink-0 text-sm font-medium text-brand-700 dark:text-brand-300">
          {open ? 'Close' : required ? 'Sign' : 'Open'}
        </span>
      </button>

      {open && <div className="border-t border-line p-4">{children}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Waiver
 * ------------------------------------------------------------------ */

/**
 * Waiver signing at the counter.
 *
 * Reuses the same `SignaturePad` and the same API as the guest portal, so a
 * signature captured here is indistinguishable from one signed at home — same
 * SVG path, same template version, same evidence.
 *
 * The one difference is the flow: at a counter people sign one after another on
 * the same device, so it advances automatically to the next unsigned person
 * rather than returning to a list.
 */
function KioskWaiver({
  bookingCode,
  template,
  participants,
  companyName,
  onAllSigned,
}: {
  bookingCode: string;
  template: NonNullable<KioskBooking['template']>;
  participants: { id: string; name: string }[];
  companyName: string;
  onAllSigned: () => void;
}) {
  const [index, setIndex] = React.useState(0);
  const [signature, setSignature] = React.useState<string | null>(null);
  const [answers, setAnswers] = React.useState<Record<string, string | boolean>>({});
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const current = participants[index];
  if (!current) return null;

  const missingRequired = template.fields.filter(
    (field) => field.required && field.kind !== 'signature' && !answers[field.id],
  );

  const submit = async () => {
    if (!signature) {
      setError('Please sign in the box above.');
      return;
    }
    setBusy(true);
    setError(null);

    try {
      const response = await fetch('/api/guest/waivers', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          bookingCode,
          participantId: current.id,
          templateId: template.id,
          signerName: current.name,
          signatureImageUrl: signature,
          answers,
        }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        setError(body.detail ?? 'That did not save. Please try again.');
        return;
      }

      // Clear everything before the next person touches the screen.
      setSignature(null);
      setAnswers({});

      if (index + 1 < participants.length) {
        setIndex(index + 1);
      } else {
        onAllSigned();
      }
    } catch {
      setError('We could not reach the system. Please ask a member of the team.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <p className="text-base font-medium text-ink">{current.name}</p>
        {participants.length > 1 && (
          <p className="text-sm text-ink-subtle">
            {index + 1} of {participants.length}
          </p>
        )}
      </div>

      <div className="max-h-40 overflow-y-auto rounded-xl bg-surface-sunken p-3 text-xs leading-relaxed text-ink-muted">
        {template.body.split('\n').map((line, lineIndex) => (
          <p key={lineIndex} className={line.trim() === '' ? 'h-2' : 'mb-1.5'}>
            {line.replace(/\{\{company\}\}/g, companyName).replace(/\{\{name\}\}/g, current.name)}
          </p>
        ))}
      </div>

      {template.fields
        .filter((field) => field.kind !== 'signature')
        .map((field) => (
          <div key={field.id}>
            {field.kind === 'checkbox' ? (
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={Boolean(answers[field.id])}
                  onChange={(event) =>
                    setAnswers({ ...answers, [field.id]: event.target.checked })
                  }
                  className="mt-0.5 h-6 w-6 rounded border-line-strong text-brand-600"
                />
                <span className="text-sm text-ink">
                  {field.label}
                  {field.required && <span className="ml-0.5 text-critical">*</span>}
                </span>
              </label>
            ) : (
              <label className="block">
                <span className="mb-1 block text-sm text-ink-muted">
                  {field.label}
                  {field.required && <span className="ml-0.5 text-critical">*</span>}
                </span>
                <input
                  type={field.kind === 'date' ? 'date' : field.kind === 'number' ? 'number' : 'text'}
                  value={String(answers[field.id] ?? '')}
                  onChange={(event) => setAnswers({ ...answers, [field.id]: event.target.value })}
                  className="h-12 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
                />
              </label>
            )}
          </div>
        ))}

      <div>
        <p className="mb-1.5 text-sm text-ink-muted">Sign here</p>
        <SignaturePad onChange={setSignature} resetKey={current.id} />
      </div>

      {error && <p className="text-sm text-critical">{error}</p>}
      {missingRequired.length > 0 && (
        <p className="text-sm text-ink-subtle">
          Still needed: {missingRequired.map((field) => field.label).join(', ')}
        </p>
      )}

      <button
        type="button"
        onClick={submit}
        disabled={busy || !signature || missingRequired.length > 0}
        className="h-14 w-full rounded-2xl bg-brand-600 text-base font-semibold text-white transition-colors active:bg-brand-700 disabled:cursor-not-allowed disabled:bg-line-strong"
      >
        {busy
          ? 'Saving…'
          : index + 1 < participants.length
            ? `Sign and pass to ${participants[index + 1]!.name}`
            : 'Sign'}
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Extras
 * ------------------------------------------------------------------ */

function KioskExtras({
  bookingCode,
  upsells,
  onAdded,
}: {
  bookingCode: string;
  upsells: KioskBooking['upsells'];
  onAdded: () => void;
}) {
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [added, setAdded] = React.useState<Set<string>>(new Set());
  const [error, setError] = React.useState<string | null>(null);

  const add = async (addOnId: string) => {
    setBusyId(addOnId);
    setError(null);
    try {
      // The same endpoint the customer portal uses — an extra bought at the
      // counter is the same transaction as one bought from the sofa.
      const response = await fetch(`/api/guest/bookings/${bookingCode}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'add_on', addOnId, quantity: 1 }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        setError(body.detail ?? 'We could not add that. Please ask at the counter.');
        return;
      }

      setAdded((current) => new Set(current).add(addOnId));
      onAdded();
    } catch {
      setError('We could not reach the system. Please ask at the counter.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-2">
      {error && <p className="text-sm text-critical">{error}</p>}

      {upsells.map((upsell) => (
        <div
          key={upsell.id}
          className="flex items-center gap-3 rounded-xl border border-line p-3"
        >
          <div className="min-w-0 flex-1">
            <p className="text-base font-medium text-ink">{upsell.name}</p>
            {upsell.description && (
              <p className="mt-0.5 text-sm text-ink-muted">{upsell.description}</p>
            )}
            <p className="mt-0.5 text-sm font-medium text-ink">
              {money(upsell.price)}
              {upsell.pricingBasis === 'per_participant' && ' per person'}
              {upsell.pricingBasis === 'per_day' && ' per day'}
            </p>
          </div>

          <button
            type="button"
            disabled={busyId === upsell.id || added.has(upsell.id)}
            onClick={() => add(upsell.id)}
            className="h-12 shrink-0 rounded-xl bg-brand-600 px-5 text-sm font-semibold text-white transition-colors active:bg-brand-700 disabled:bg-positive"
          >
            {added.has(upsell.id) ? 'Added' : busyId === upsell.id ? '…' : 'Add'}
          </button>
        </div>
      ))}
    </div>
  );
}
