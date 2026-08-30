'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  CalendarClock,
  Check,
  FileSignature,
  Heart,
  MapPin,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  formatDate,
  formatDateShort,
  formatDateTime,
  formatDuration,
  formatTime,
} from '@peek/core';
import {
  Alert,
  Badge,
  Button,
  Modal,
  Textarea,
  useToast,
  cn,
} from '@peek/ui';
import { money, count } from '@/lib/format';

export interface PortalBooking {
  code: string;
  status: string;
  startAt: string;
  endAt: string;
  waiverStatus: string;
  productName: string;
  durationMinutes: number;
  totals: {
    subtotal: number;
    addOnsTotal: number;
    feesTotal: number;
    taxTotal: number;
    tipTotal: number;
    protectionTotal: number;
    depositTotal: number;
    grandTotal: number;
    paidTotal: number;
    balanceDue: number;
    feeBreakdown: { id: string; label: string; amount: number }[];
    taxBreakdown: { id: string; label: string; amount: number }[];
  };
  protection: { purchased: boolean } | null;
  guest: { firstName: string; lastName: string; email: string } | null;
  participants: { id: string; firstName: string; lastName: string; waiverSigned: boolean }[];
  lines: { id: string; ratePlanName: string; quantity: number; total: number }[];
  addOns: { id: string; name: string; quantity: number; total: number }[];
  upsellAddOns: { id: string; name: string; description: string; price: number }[];
  policy: {
    name: string;
    allowSelfReschedule: boolean;
    rescheduleFee: number;
    windows: { label: string; refundPercent: number }[];
  } | null;
  cancellationQuote: {
    refundAmount: number;
    storeCreditAmount: number;
    feeRetained: number;
    coveredByProtection: boolean;
    explanation: string;
    hoursUntilStart: number;
  } | null;
  rescheduleQuote: { allowed: boolean; fee: number; reason: string | null } | null;
  alternatives: { id: string; startAt: string; remaining: number }[];
  tippingEnabled: boolean;
  meetingPoint: string | null;
  whatToBring: string[];
}

const TIP_PRESETS = [15, 18, 20, 25];

/**
 * The customer portal.
 *
 * Everything a guest can do to their own booking without phoning: reschedule
 * against the policy, cancel with the refund shown *before* they commit, add
 * extras, tip the guide and sign the waiver.
 *
 * Every action re-quotes on the server. The portal shows a guest what they will
 * get, then asks the server for it — it never computes an entitlement locally.
 */
export function PortalManager({ booking: initial }: { booking: PortalBooking }) {
  const router = useRouter();
  const toast = useToast();

  const [booking, setBooking] = React.useState(initial);
  const [rescheduleOpen, setRescheduleOpen] = React.useState(false);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [tipOpen, setTipOpen] = React.useState(false);
  const [selectedSlot, setSelectedSlot] = React.useState<string | null>(null);
  const [cancelReason, setCancelReason] = React.useState('');
  const [tipPercent, setTipPercent] = React.useState(18);
  const [busy, setBusy] = React.useState(false);

  const terminal = booking.status === 'cancelled' || booking.status === 'completed';
  const waiverOutstanding =
    booking.waiverStatus === 'pending' || booking.waiverStatus === 'partial';
  const unsigned = booking.participants.filter((p) => !p.waiverSigned).length;

  const act = async (body: Record<string, unknown>, success: string) => {
    setBusy(true);
    try {
      const response = await fetch(`/api/guest/bookings/${booking.code}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const payload = await response.json();

      if (!response.ok) {
        toast.push({ title: payload.detail ?? 'That did not work', tone: 'critical' });
        return false;
      }

      toast.push({ title: success, tone: 'positive' });
      // Re-fetch rather than patching locally — quotes and totals all move.
      const refreshed = await fetch(`/api/guest/bookings/${booking.code}`);
      if (refreshed.ok) setBooking((await refreshed.json()).data);
      router.refresh();
      return true;
    } catch {
      toast.push({ title: 'Could not reach the server', tone: 'critical' });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const tipAmount = Math.round((booking.totals.subtotal * tipPercent) / 100 / 100) * 100;

  const byDay = React.useMemo(() => {
    const map = new Map<string, typeof booking.alternatives>();
    for (const slot of booking.alternatives) {
      const day = slot.startAt.slice(0, 10);
      const list = map.get(day) ?? [];
      list.push(slot);
      map.set(day, list);
    }
    return [...map.entries()];
  }, [booking.alternatives]);

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold tracking-[-0.01em] text-ink">
            {booking.productName}
          </h1>
          <Badge
            tone={
              booking.status === 'cancelled'
                ? 'neutral'
                : booking.status === 'completed'
                  ? 'positive'
                  : 'brand'
            }
            dot
          >
            {booking.status.replace(/_/g, ' ')}
          </Badge>
        </div>
        <p className="tnum mt-1 text-sm text-ink-muted">
          {booking.code} · {formatDateTime(booking.startAt)} ·{' '}
          {formatDuration(booking.durationMinutes)}
        </p>
      </div>

      {booking.status === 'cancelled' && (
        <Alert tone="neutral" className="mb-4" title="This booking is cancelled">
          If a refund was due it is on its way back to your original payment method.
        </Alert>
      )}

      {waiverOutstanding && !terminal && (
        <Alert
          tone="caution"
          className="mb-4"
          title={`${unsigned} ${unsigned === 1 ? 'waiver' : 'waivers'} still to sign`}
          action={
            <Link
              href={`/sign/${booking.code}`}
              className="inline-flex h-8 shrink-0 items-center rounded-lg bg-ink px-3 text-xs font-medium text-surface"
            >
              Sign
            </Link>
          }
        >
          Signing ahead saves queueing at the counter.
        </Alert>
      )}

      {booking.totals.balanceDue > 0 && (
        <Alert tone="critical" className="mb-4" title={`${money(booking.totals.balanceDue)} still to pay`}>
          Settle this before you arrive, or we will take it at the counter.
        </Alert>
      )}

      {/* ---------------------------- summary --------------------------- */}
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        <dl className="space-y-1.5 p-5 text-sm">
          {booking.lines.map((line) => (
            <div key={line.id} className="flex justify-between gap-3">
              <dt className="text-ink-muted">
                {line.quantity} × {line.ratePlanName}
              </dt>
              <dd className="tnum text-ink">{money(line.total)}</dd>
            </div>
          ))}
          {booking.addOns.map((addOn) => (
            <div key={addOn.id} className="flex justify-between gap-3">
              <dt className="text-ink-muted">
                {addOn.quantity} × {addOn.name}
              </dt>
              <dd className="tnum text-ink">{money(addOn.total)}</dd>
            </div>
          ))}

          <div className="space-y-1 border-t border-line pt-1.5">
            {booking.totals.feeBreakdown.map((fee) => (
              <div key={fee.id} className="flex justify-between gap-3 text-xs">
                <dt className="text-ink-muted">{fee.label}</dt>
                <dd className="tnum text-ink-muted">{money(fee.amount)}</dd>
              </div>
            ))}
            {booking.totals.taxBreakdown.map((tax) => (
              <div key={tax.id} className="flex justify-between gap-3 text-xs">
                <dt className="text-ink-muted">{tax.label}</dt>
                <dd className="tnum text-ink-muted">{money(tax.amount)}</dd>
              </div>
            ))}
            {booking.totals.protectionTotal > 0 && (
              <div className="flex justify-between gap-3 text-xs">
                <dt className="text-ink-muted">Booking protection</dt>
                <dd className="tnum text-ink-muted">{money(booking.totals.protectionTotal)}</dd>
              </div>
            )}
            {booking.totals.tipTotal > 0 && (
              <div className="flex justify-between gap-3 text-xs">
                <dt className="text-ink-muted">Tip</dt>
                <dd className="tnum text-positive">{money(booking.totals.tipTotal)}</dd>
              </div>
            )}
          </div>

          <div className="flex items-baseline justify-between gap-3 border-t border-line pt-2">
            <dt className="font-semibold text-ink">Paid</dt>
            <dd className="tnum text-lg font-semibold text-ink">{money(booking.totals.paidTotal)}</dd>
          </div>

          {booking.totals.depositTotal > 0 && (
            <p className="rounded-lg bg-surface-sunken px-3 py-2 text-xs text-ink-muted">
              {money(booking.totals.depositTotal)} is held on your card for the equipment. It is an
              authorization, not a charge, and releases once the gear is back.
            </p>
          )}
        </dl>

        {!terminal && (
          <div className="flex flex-wrap gap-2 border-t border-line bg-surface-sunken/60 p-4">
            {booking.policy?.allowSelfReschedule && booking.rescheduleQuote?.allowed && (
              <Button variant="secondary" onClick={() => setRescheduleOpen(true)}>
                <CalendarClock className="h-4 w-4" />
                Change time
              </Button>
            )}
            {waiverOutstanding && (
              <Link
                href={`/sign/${booking.code}`}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 text-sm font-medium text-ink shadow-sm transition-colors hover:bg-surface-sunken"
              >
                <FileSignature className="h-4 w-4" />
                Sign waiver
              </Link>
            )}
            <Button
              variant="ghost"
              className="ml-auto text-critical"
              onClick={() => setCancelOpen(true)}
            >
              Cancel booking
            </Button>
          </div>
        )}
      </div>

      {/* ----------------------------- tip ------------------------------ */}
      {booking.status === 'completed' && booking.tippingEnabled && booking.totals.tipTotal === 0 && (
        <div className="mt-4 rounded-card border border-line bg-surface p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-positive/10 text-positive">
              <Heart className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">Had a good time?</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                Tips go straight to the guide who ran your trip.
              </p>
              <Button variant="primary" size="sm" className="mt-3" onClick={() => setTipOpen(true)}>
                Leave a tip
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------- upsells --------------------------- */}
      {!terminal && booking.upsellAddOns.length > 0 && (
        <div className="mt-4 rounded-card border border-line bg-surface p-5">
          <p className="mb-3 text-sm font-semibold text-ink">Add something to your trip</p>
          <ul className="space-y-2">
            {booking.upsellAddOns.map((addOn) => (
              <li
                key={addOn.id}
                className="flex items-center gap-3 rounded-xl border border-line p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink">{addOn.name}</p>
                  <p className="text-xs text-ink-muted">{addOn.description}</p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() =>
                    act(
                      { action: 'add_on', addOnId: addOn.id, quantity: 1 },
                      `${addOn.name} added — charged to your card on file.`,
                    )
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  {money(addOn.price)}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* --------------------------- logistics -------------------------- */}
      {(booking.meetingPoint || booking.whatToBring.length > 0) && (
        <div className="mt-4 rounded-card border border-line bg-surface p-5">
          {booking.meetingPoint && (
            <p className="flex items-start gap-1.5 text-sm text-ink">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-ink-subtle" />
              {booking.meetingPoint}
            </p>
          )}
          {booking.whatToBring.length > 0 && (
            <>
              <p className="mb-1.5 mt-4 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                Bring with you
              </p>
              <ul className="space-y-1">
                {booking.whatToBring.map((entry) => (
                  <li key={entry} className="flex items-start gap-1.5 text-sm text-ink-muted">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-positive" />
                    {entry}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      {/* -------------------------- reschedule -------------------------- */}
      <Modal
        open={rescheduleOpen}
        onClose={() => setRescheduleOpen(false)}
        title="Pick a new time"
        description={
          booking.rescheduleQuote && booking.rescheduleQuote.fee > 0
            ? `A ${money(booking.rescheduleQuote.fee)} change fee applies.`
            : 'No charge for changing this booking.'
        }
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRescheduleOpen(false)}>
              Keep my time
            </Button>
            <Button
              variant="primary"
              disabled={!selectedSlot || busy}
              loading={busy}
              onClick={async () => {
                const done = await act(
                  { action: 'reschedule', startAt: selectedSlot },
                  'Your booking has been moved.',
                );
                if (done) {
                  setRescheduleOpen(false);
                  setSelectedSlot(null);
                }
              }}
            >
              Move my booking
            </Button>
          </>
        }
      >
        {byDay.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink-muted">
            Nothing else is available in the next fortnight. Give us a call and we will find
            something.
          </p>
        ) : (
          <div className="space-y-4">
            {byDay.map(([day, slots]) => (
              <div key={day}>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                  {formatDateShort(day)}
                </p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {slots.map((slot) => (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => setSelectedSlot(slot.startAt)}
                      className={cn(
                        'flex flex-col items-center gap-0.5 rounded-xl border px-2 py-2.5 transition-colors',
                        selectedSlot === slot.startAt
                          ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30'
                          : 'border-line hover:border-line-strong',
                      )}
                    >
                      <span className="tnum text-sm font-medium text-ink">
                        {formatTime(slot.startAt)}
                      </span>
                      <span className="text-[10px] text-ink-subtle">{slot.remaining} left</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* ---------------------------- cancel ---------------------------- */}
      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Cancel this booking?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelOpen(false)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              loading={busy}
              disabled={busy}
              onClick={async () => {
                const done = await act(
                  { action: 'cancel', reason: cancelReason || undefined },
                  'Your booking has been cancelled.',
                );
                if (done) setCancelOpen(false);
              }}
            >
              Cancel booking
            </Button>
          </>
        }
      >
        {booking.cancellationQuote ? (
          <div className="space-y-3">
            <Alert
              tone={booking.cancellationQuote.coveredByProtection ? 'positive' : 'info'}
              title={
                booking.cancellationQuote.coveredByProtection
                  ? 'You are covered'
                  : 'Here is what you get back'
              }
            >
              {booking.cancellationQuote.explanation}
            </Alert>

            <dl className="rounded-xl border border-line p-3 text-sm">
              <div className="flex justify-between gap-3 py-1">
                <dt className="text-ink-muted">You paid</dt>
                <dd className="tnum text-ink">{money(booking.totals.paidTotal)}</dd>
              </div>
              {booking.cancellationQuote.refundAmount > 0 && (
                <div className="flex justify-between gap-3 py-1">
                  <dt className="text-ink-muted">Refund to your card</dt>
                  <dd className="tnum font-medium text-positive">
                    {money(booking.cancellationQuote.refundAmount)}
                  </dd>
                </div>
              )}
              {booking.cancellationQuote.storeCreditAmount > 0 && (
                <div className="flex justify-between gap-3 py-1">
                  <dt className="text-ink-muted">Store credit</dt>
                  <dd className="tnum font-medium text-positive">
                    {money(booking.cancellationQuote.storeCreditAmount)}
                  </dd>
                </div>
              )}
              {booking.cancellationQuote.feeRetained > 0 && (
                <div className="flex justify-between gap-3 border-t border-line py-1 pt-1.5">
                  <dt className="text-ink-muted">Not refundable</dt>
                  <dd className="tnum text-ink">{money(booking.cancellationQuote.feeRetained)}</dd>
                </div>
              )}
            </dl>

            {booking.policy && booking.policy.allowSelfReschedule && (
              <p className="text-xs text-ink-muted">
                You could{' '}
                <button
                  type="button"
                  className="font-medium text-brand-700 underline underline-offset-2 dark:text-brand-300"
                  onClick={() => {
                    setCancelOpen(false);
                    setRescheduleOpen(true);
                  }}
                >
                  change the time instead
                </button>{' '}
                and keep what you paid.
              </p>
            )}

            <Textarea
              rows={2}
              placeholder="Anything we should know? (optional)"
              value={cancelReason}
              onChange={(event) => setCancelReason(event.target.value)}
            />
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-ink-muted">
            We could not work out your refund. Please call us.
          </p>
        )}
      </Modal>

      {/* ------------------------------ tip ----------------------------- */}
      <Modal
        open={tipOpen}
        onClose={() => setTipOpen(false)}
        title="Leave a tip"
        description="100% goes to the guide."
        footer={
          <>
            <Button variant="secondary" onClick={() => setTipOpen(false)}>
              Not now
            </Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={busy}
              onClick={async () => {
                const done = await act(
                  { action: 'tip', amount: tipAmount },
                  'Thank you — your guide will see this.',
                );
                if (done) setTipOpen(false);
              }}
            >
              Tip {money(tipAmount)}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-4 gap-2">
          {TIP_PRESETS.map((percent) => (
            <button
              key={percent}
              type="button"
              onClick={() => setTipPercent(percent)}
              className={cn(
                'flex flex-col items-center gap-0.5 rounded-xl border px-2 py-3 transition-colors',
                tipPercent === percent
                  ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30'
                  : 'border-line hover:border-line-strong',
              )}
            >
              <span className="text-base font-semibold text-ink">{percent}%</span>
              <span className="tnum text-[11px] text-ink-subtle">
                {money(Math.round((booking.totals.subtotal * percent) / 100 / 100) * 100, {
                  compactWhole: true,
                })}
              </span>
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
