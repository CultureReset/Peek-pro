import { Search } from 'lucide-react';
import { redirect } from 'next/navigation';
import { getRepository } from '@peek/data';

export const metadata = { title: 'Find my booking' };

/**
 * Booking lookup.
 *
 * A server action rather than client state: the whole page is a single form,
 * and it works with JavaScript disabled.
 */
async function findBooking(formData: FormData) {
  'use server';

  const code = String(formData.get('code') ?? '').trim().toUpperCase();
  if (!code) redirect('/portal?error=missing');

  const booking = getRepository().getBookingByCode(code);
  if (!booking) redirect(`/portal?error=notfound&code=${encodeURIComponent(code)}`);

  redirect(`/portal/${booking.code}`);
}

export default async function PortalLookupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; code?: string }>;
}) {
  const params = await searchParams;

  return (
    <div className="mx-auto max-w-md py-6">
      <h1 className="text-xl font-semibold tracking-[-0.01em] text-ink">Find your booking</h1>
      <p className="mt-1.5 text-sm text-ink-muted">
        Enter the reference from your confirmation email — it looks like{' '}
        <span className="tnum font-medium text-ink">BK-XXXXXX</span>.
      </p>

      <form action={findBooking} className="mt-5">
        <div className="flex gap-2">
          <input
            name="code"
            defaultValue={params.code ?? ''}
            placeholder="BK-XXXXXX"
            autoFocus
            autoCapitalize="characters"
            className="tnum h-11 flex-1 rounded-lg border border-line bg-surface px-3 text-sm uppercase tracking-wide text-ink placeholder:normal-case placeholder:tracking-normal placeholder:text-ink-subtle focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
          />
          <button
            type="submit"
            className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-700"
          >
            <Search className="h-4 w-4" />
            Find
          </button>
        </div>

        {params.error === 'notfound' && (
          <p className="mt-2 text-xs text-critical">
            We could not find a booking with that reference. Check the email we sent you, or give us
            a call.
          </p>
        )}
        {params.error === 'missing' && (
          <p className="mt-2 text-xs text-critical">Enter your booking reference.</p>
        )}
      </form>

      <div className="mt-8 rounded-card border border-line bg-surface p-5">
        <p className="text-sm font-medium text-ink">What you can do here</p>
        <ul className="mt-2 space-y-1.5 text-sm text-ink-muted">
          <li>· Change your time, subject to the booking policy</li>
          <li>· Cancel and see exactly what comes back before you confirm</li>
          <li>· Sign the waiver so you can skip the queue</li>
          <li>· Add extras like a wetsuit or a GoPro</li>
          <li>· Tip your guide after the trip</li>
        </ul>
      </div>
    </div>
  );
}
