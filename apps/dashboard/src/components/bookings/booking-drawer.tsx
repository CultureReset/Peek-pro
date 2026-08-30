'use client';

import * as React from 'react';
import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import type { Booking, BookingAction, ID } from '@peek/core';
import {
  availableActions,
  formatDateTime,
  formatDuration,
} from '@peek/core';
import {
  Alert,
  Badge,
  Button,
  DataRow,
  DefinitionList,
  Drawer,
  Modal,
  Textarea,
  useToast,
} from '@peek/ui';
import { BookingStatusBadge, PaymentStatusBadge, SourceBadge, WaiverBadge } from '@/components/common/status';
import { money, humanize } from '@/lib/format';

const PRIMARY_ACTIONS: BookingAction[] = ['check_in', 'complete', 'charge_balance', 'message_guest'];

const ACTION_LABELS: Record<BookingAction, string> = {
  check_in: 'Check in',
  undo_check_in: 'Undo check-in',
  start: 'Mark as out',
  complete: 'Complete',
  cancel: 'Cancel booking',
  reschedule: 'Reschedule',
  mark_no_show: 'Mark no-show',
  refund: 'Refund',
  charge_balance: 'Charge balance',
  issue_store_credit: 'Issue store credit',
  resend_confirmation: 'Resend confirmation',
  request_waiver: 'Request waiver',
  assign_resources: 'Assign resources',
  release_deposit: 'Release deposit',
  charge_deposit: 'Charge deposit',
  add_note: 'Add note',
  message_guest: 'Message guest',
  request_tip: 'Request a tip',
};

interface CancellationQuoteResponse {
  refundAmount: number;
  storeCreditAmount: number;
  feeRetained: number;
  nonRefundable: number;
  coveredByProtection: boolean;
  explanation: string;
  hoursUntilStart: number;
}

/**
 * Quick-look panel for a booking.
 *
 * Actions are not hardcoded here — they come from the lifecycle engine, which
 * also supplies the reason an action is unavailable so the button can explain
 * itself rather than silently vanishing.
 */
export function BookingDrawer({
  booking,
  onClose,
  onOpenFull,
}: {
  booking: (Booking & { customerName?: string; customerEmail?: string }) | null;
  onClose: () => void;
  onOpenFull?: (id: ID) => void;
}) {
  const toast = useToast();
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [quote, setQuote] = React.useState<CancellationQuoteResponse | null>(null);
  const [quoteLoading, setQuoteLoading] = React.useState(false);
  const [note, setNote] = React.useState('');

  const now = React.useMemo(() => new Date().toISOString(), []);
  const actions = booking ? availableActions(booking, now) : [];

  const openCancel = async () => {
    if (!booking) return;
    setCancelOpen(true);
    setQuoteLoading(true);
    try {
      const response = await fetch(`/api/bookings/${booking.id}/cancellation-quote`);
      if (response.ok) setQuote(await response.json());
    } finally {
      setQuoteLoading(false);
    }
  };

  const run = (action: BookingAction) => {
    if (action === 'cancel') return openCancel();
    toast.push({
      title: ACTION_LABELS[action],
      description: `Applied to ${booking?.code}.`,
      tone: 'positive',
    });
  };

  if (!booking) return null;

  const item = booking.items[0];
  const primary = actions.filter((a) => PRIMARY_ACTIONS.includes(a.action) && a.enabled).slice(0, 2);
  const secondary = actions.filter((a) => !PRIMARY_ACTIONS.includes(a.action));

  return (
    <>
      <Drawer
        open={Boolean(booking)}
        onClose={onClose}
        title={booking.customerName ?? booking.code}
        description={`${booking.code} · ${item?.productName ?? ''}`}
        headerAction={
          onOpenFull && (
            <button
              type="button"
              onClick={() => onOpenFull(booking.id)}
              className="rounded-lg p-2 text-ink-subtle transition-colors hover:bg-surface-sunken hover:text-ink"
              aria-label="Open full booking"
            >
              <ExternalLink className="h-4 w-4" />
            </button>
          )
        }
        footer={
          <>
            {primary.map((action) => (
              <Button key={action.action} variant="primary" onClick={() => run(action.action)}>
                {ACTION_LABELS[action.action]}
              </Button>
            ))}
            <Button variant="secondary" onClick={() => run('reschedule')}>
              Reschedule
            </Button>
            <Button
              variant="ghost"
              className="ml-auto text-critical"
              disabled={!actions.find((a) => a.action === 'cancel')?.enabled}
              onClick={() => run('cancel')}
            >
              Cancel
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <BookingStatusBadge status={booking.status} />
            <PaymentStatusBadge status={booking.paymentStatus} />
            <WaiverBadge status={booking.waiverStatus} />
            <SourceBadge source={booking.source} />
            {booking.protection?.purchased && <Badge tone="purple">Peek Protect</Badge>}
          </div>

          {booking.totals.balanceDue > 0 && (
            <Alert tone="caution" title={`${money(booking.totals.balanceDue)} still outstanding`}>
              Charge the card on file or send a payment link before arrival.
            </Alert>
          )}

          {booking.cancellation && (
            <Alert tone="neutral" title={`Cancelled — ${humanize(booking.cancellation.reason)}`}>
              {booking.cancellation.refundAmount > 0 && `${money(booking.cancellation.refundAmount)} refunded. `}
              {booking.cancellation.storeCreditAmount > 0 &&
                `${money(booking.cancellation.storeCreditAmount)} issued as store credit. `}
              {booking.cancellation.coveredByProtection && 'Covered by Peek Protect.'}
            </Alert>
          )}

          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">Booking</h3>
            <DefinitionList
              columns={2}
              items={[
                { label: 'Starts', value: formatDateTime(booking.startAt) },
                { label: 'Duration', value: formatDuration(item?.durationMinutes ?? 0) },
                { label: 'Party size', value: booking.participants.length || 1 },
                { label: 'Booked', value: formatDateTime(booking.createdAt) },
              ]}
            />
          </section>

          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">Line items</h3>
            <div className="rounded-xl border border-line">
              {booking.items.map((bookingItem) => (
                <div key={bookingItem.id} className="border-b border-line p-3 last:border-0">
                  <p className="text-sm font-medium text-ink">{bookingItem.productName}</p>
                  <dl className="mt-2 space-y-0.5">
                    {bookingItem.lines.map((line) => (
                      <DataRow
                        key={line.id}
                        label={`${line.quantity} × ${line.ratePlanName}`}
                        value={money(line.total)}
                        mono
                      />
                    ))}
                    {bookingItem.addOns.map((addOn) => (
                      <DataRow
                        key={addOn.id}
                        label={`${addOn.quantity} × ${addOn.name}`}
                        value={money(addOn.total)}
                        mono
                      />
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">Totals</h3>
            <dl className="rounded-xl border border-line p-3">
              <DataRow label="Subtotal" value={money(booking.totals.subtotal)} mono />
              {booking.totals.addOnsTotal > 0 && (
                <DataRow label="Add-ons" value={money(booking.totals.addOnsTotal)} mono />
              )}
              {booking.totals.discountTotal > 0 && (
                <DataRow label="Discounts" value={`−${money(booking.totals.discountTotal)}`} mono />
              )}
              {booking.totals.feeBreakdown.map((fee) => (
                <DataRow key={fee.id} label={fee.label} value={money(fee.amount)} mono />
              ))}
              {booking.totals.taxBreakdown.map((tax) => (
                <DataRow key={tax.id} label={tax.label} value={money(tax.amount)} mono />
              ))}
              {booking.totals.protectionTotal > 0 && (
                <DataRow label="Peek Protect" value={money(booking.totals.protectionTotal)} mono />
              )}
              {booking.totals.tipTotal > 0 && <DataRow label="Tip" value={money(booking.totals.tipTotal)} mono />}
              <div className="mt-1 border-t border-line pt-1.5">
                <DataRow
                  label={<span className="font-medium text-ink">Total</span>}
                  value={<span className="text-base font-semibold">{money(booking.totals.grandTotal)}</span>}
                  mono
                />
                <DataRow label="Paid" value={money(booking.totals.paidTotal)} mono />
                {booking.totals.depositTotal > 0 && (
                  <DataRow
                    label="Security hold (refundable)"
                    value={money(booking.totals.depositTotal)}
                    mono
                  />
                )}
              </div>
            </dl>
          </section>

          {booking.participants.length > 0 && (
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                Participants ({booking.participants.length})
              </h3>
              <ul className="divide-y divide-line rounded-xl border border-line">
                {booking.participants.map((participant) => (
                  <li key={participant.id} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-ink">
                        {participant.firstName} {participant.lastName}
                      </span>
                      <span className="text-xs capitalize text-ink-subtle">{participant.type}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {participant.waiverSignatureId ? (
                        <Badge tone="positive" size="sm">Waiver signed</Badge>
                      ) : (
                        <Badge tone="critical" size="sm">No waiver</Badge>
                      )}
                      {participant.checkedIn && <Badge tone="info" size="sm">Checked in</Badge>}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">Add an internal note</h3>
            <Textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Only your team sees this…"
            />
            <Button
              size="sm"
              className="mt-2"
              disabled={!note.trim()}
              onClick={() => {
                toast.push({ title: 'Note added', tone: 'positive' });
                setNote('');
              }}
            >
              Save note
            </Button>
          </section>

          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">More actions</h3>
            <div className="flex flex-wrap gap-1.5">
              {secondary.map((action) => (
                <Button
                  key={action.action}
                  size="sm"
                  variant="secondary"
                  disabled={!action.enabled}
                  title={action.reason}
                  onClick={() => run(action.action)}
                  className={action.destructive ? 'text-critical' : undefined}
                >
                  {ACTION_LABELS[action.action]}
                </Button>
              ))}
            </div>
          </section>

          <Link
            href={`/bookings/${booking.id}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline dark:text-brand-300"
          >
            Open the full booking record
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
      </Drawer>

      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title={`Cancel ${booking.code}?`}
        description="The policy attached to this product decides what the guest gets back."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelOpen(false)}>
              Keep booking
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setCancelOpen(false);
                onClose();
                toast.push({
                  title: 'Booking cancelled',
                  description: quote
                    ? `${money(quote.refundAmount || quote.storeCreditAmount)} returned to the guest.`
                    : undefined,
                  tone: 'positive',
                });
              }}
            >
              Cancel booking
            </Button>
          </>
        }
      >
        {quoteLoading ? (
          <p className="py-6 text-center text-sm text-ink-muted">Calculating refund…</p>
        ) : quote ? (
          <div className="space-y-3">
            <Alert tone={quote.coveredByProtection ? 'positive' : 'info'}>{quote.explanation}</Alert>
            <dl className="rounded-xl border border-line p-3">
              <DataRow label="Paid to date" value={money(booking.totals.paidTotal)} mono />
              <DataRow label="Cash refund" value={money(quote.refundAmount)} mono />
              <DataRow label="Store credit" value={money(quote.storeCreditAmount)} mono />
              <DataRow label="You retain" value={money(quote.feeRetained)} mono />
              <DataRow
                label="Hours until start"
                value={quote.hoursUntilStart.toFixed(1)}
                mono
              />
            </dl>
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-ink-muted">Could not load the refund quote.</p>
        )}
      </Modal>
    </>
  );
}
