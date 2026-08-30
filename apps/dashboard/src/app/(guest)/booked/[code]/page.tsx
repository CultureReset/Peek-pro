import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CalendarPlus, Check, FileSignature, MapPin, ShieldCheck } from 'lucide-react';
import { formatDate, formatDateTime, formatDuration, formatTime } from '@peek/core';
import { getRepository } from '@peek/data';
import { Alert, Badge } from '@peek/ui';
import { money, count } from '@/lib/format';

export const metadata = { title: 'Booking confirmed' };

/**
 * Confirmation.
 *
 * Everything a guest needs in the next 24 hours: the reference, where to go,
 * what still needs doing (the waiver), and one link that gets them back here.
 */
export default async function BookedPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const repo = getRepository();

  const booking = repo.getBookingByCode(code);
  if (!booking) notFound();

  const detail = repo.getBookingDetail(booking.id)!;
  const item = booking.items[0];
  const product = repo.index.productById.get(item?.productId ?? '');
  const location = repo.index.locationById.get(booking.locationId);
  const customer = detail.customer;

  const waiverOutstanding =
    booking.waiverStatus === 'pending' || booking.waiverStatus === 'partial';

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6 text-center">
        <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-positive/10 text-positive">
          <Check className="h-6 w-6" />
        </span>
        <h1 className="text-2xl font-semibold tracking-[-0.01em] text-ink">You are booked in</h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          We have emailed the details to {customer?.email}. Your reference is{' '}
          <span className="tnum font-semibold text-ink">{booking.code}</span>.
        </p>
      </div>

      {waiverOutstanding && (
        <Alert
          tone="caution"
          className="mb-4"
          title="One thing left — sign the waiver"
          action={
            <Link
              href={`/sign/${booking.code}`}
              className="inline-flex h-8 shrink-0 items-center rounded-lg bg-ink px-3 text-xs font-medium text-surface"
            >
              Sign now
            </Link>
          }
        >
          It takes about 90 seconds and saves queueing when you arrive.
        </Alert>
      )}

      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        <div className="border-b border-line p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-ink">{item?.productName}</h2>
              <p className="mt-0.5 text-sm text-ink-muted">
                {formatDate(booking.startAt)} at {formatTime(booking.startAt)}
              </p>
              <p className="mt-0.5 text-xs text-ink-subtle">
                {formatDuration(item?.durationMinutes ?? 0)} ·{' '}
                {count(booking.participants.length || 1)}{' '}
                {booking.participants.length === 1 ? 'guest' : 'guests'}
              </p>
            </div>
            {booking.protection?.purchased && (
              <Badge tone="purple">
                <ShieldCheck className="h-3 w-3" />
                Protected
              </Badge>
            )}
          </div>

          {(location || product?.meetingPoint) && (
            <div className="mt-4 rounded-xl bg-surface-sunken p-3">
              <p className="flex items-center gap-1.5 text-xs font-medium text-ink">
                <MapPin className="h-3.5 w-3.5" />
                {product?.meetingPoint ?? location?.name}
              </p>
              {location?.meetingInstructions && (
                <p className="mt-1 text-xs text-ink-muted">{location.meetingInstructions}</p>
              )}
            </div>
          )}
        </div>

        <dl className="space-y-1.5 p-5 text-sm">
          {item?.lines.map((line) => (
            <div key={line.id} className="flex justify-between gap-3">
              <dt className="text-ink-muted">
                {line.quantity} × {line.ratePlanName}
              </dt>
              <dd className="tnum text-ink">{money(line.total)}</dd>
            </div>
          ))}
          {item?.addOns.map((addOn) => (
            <div key={addOn.id} className="flex justify-between gap-3">
              <dt className="text-ink-muted">
                {addOn.quantity} × {addOn.name}
              </dt>
              <dd className="tnum text-ink">{money(addOn.total)}</dd>
            </div>
          ))}

          <div className="space-y-1.5 border-t border-line pt-1.5">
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
          </div>

          <div className="flex items-baseline justify-between gap-3 border-t border-line pt-2">
            <dt className="font-semibold text-ink">Paid today</dt>
            <dd className="tnum text-lg font-semibold text-ink">{money(booking.totals.paidTotal)}</dd>
          </div>

          {booking.totals.depositTotal > 0 && (
            <p className="rounded-lg bg-surface-sunken px-3 py-2 text-xs text-ink-muted">
              A {money(booking.totals.depositTotal)} refundable hold is authorized on your card for
              the equipment. It is not a charge, and it releases automatically once the gear is back.
            </p>
          )}
        </dl>

        <div className="flex flex-wrap gap-2 border-t border-line bg-surface-sunken/60 p-4">
          <Link
            href={`/portal/${booking.code}`}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-brand-600 px-3.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-700"
          >
            Manage this booking
          </Link>
          {waiverOutstanding && (
            <Link
              href={`/sign/${booking.code}`}
              className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 text-sm font-medium text-ink shadow-sm transition-colors hover:bg-surface-sunken"
            >
              <FileSignature className="h-4 w-4" />
              Sign waiver
            </Link>
          )}
        </div>
      </div>

      {product && product.whatToBring.length > 0 && (
        <div className="mt-4 rounded-card border border-line bg-surface p-5">
          <p className="mb-2 text-sm font-semibold text-ink">What to bring</p>
          <ul className="space-y-1">
            {product.whatToBring.map((entry) => (
              <li key={entry} className="flex items-start gap-1.5 text-sm text-ink-muted">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-positive" />
                {entry}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-ink-subtle">
        <CalendarPlus className="h-3.5 w-3.5" />
        Booked {formatDateTime(booking.createdAt)}
      </p>
    </div>
  );
}
