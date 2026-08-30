import { KeyRound } from 'lucide-react';
import { redirect } from 'next/navigation';
import { getRepository } from '@peek/data';

export const metadata = { title: 'Partner portal' };

/**
 * Partner sign-in.
 *
 * The referral code is the credential. That is genuinely how these portals
 * work — a concierge desk is not going to maintain a password, and the code is
 * already printed on every link and card they hand out. It is a bearer token
 * with a low blast radius: it exposes one partner's own bookings and nothing
 * about the operator or any other partner.
 *
 * A server action rather than client state, so it works with JavaScript off.
 */
async function signIn(formData: FormData) {
  'use server';

  const code = String(formData.get('code') ?? '')
    .trim()
    .toUpperCase();
  if (!code) redirect('/partner?error=missing');

  const affiliate = getRepository().data.affiliates.find(
    (entry) => entry.refCode.toUpperCase() === code,
  );

  // The same message either way. Telling an unknown code apart from a disabled
  // one lets somebody enumerate which partners exist.
  if (!affiliate || !affiliate.portalEnabled || affiliate.status === 'terminated') {
    redirect(`/partner?error=notfound&code=${encodeURIComponent(code)}`);
  }

  redirect(`/partner/${affiliate.refCode}`);
}

export default async function PartnerSignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; code?: string }>;
}) {
  const params = await searchParams;

  return (
    <div className="mx-auto max-w-md py-6">
      <h1 className="text-xl font-semibold tracking-[-0.01em] text-ink">Partner portal</h1>
      <p className="mt-1.5 text-sm text-ink-muted">
        Enter your referral code to see the bookings you have sent, what you have earned, and your
        tracking links.
      </p>

      <form action={signIn} className="mt-5">
        <div className="flex gap-2">
          <input
            name="code"
            defaultValue={params.code ?? ''}
            placeholder="Your referral code"
            autoFocus
            autoCapitalize="characters"
            aria-label="Referral code"
            className="tnum h-11 flex-1 rounded-lg border border-line bg-surface px-3 text-sm uppercase tracking-wide text-ink placeholder:normal-case placeholder:tracking-normal placeholder:text-ink-subtle focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
          />
          <button
            type="submit"
            className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-700"
          >
            <KeyRound className="h-4 w-4" />
            Open
          </button>
        </div>

        {params.error === 'notfound' && (
          <p className="mt-2 text-xs text-critical">
            We could not open a portal for that code. Check it against your agreement, or email us
            and we will re-send it.
          </p>
        )}
        {params.error === 'missing' && (
          <p className="mt-2 text-xs text-critical">Enter your referral code.</p>
        )}
      </form>

      <div className="mt-8 rounded-xl border border-line bg-surface p-4">
        <h2 className="text-sm font-semibold text-ink">What you will find here</h2>
        <ul className="mt-2 space-y-1.5 text-xs text-ink-muted">
          <li>
            <strong className="font-medium text-ink">Commission owed</strong> — separated into what
            has travelled and is payable, and what is booked but could still cancel.
          </li>
          <li>
            <strong className="font-medium text-ink">Every booking</strong> you have referred, with
            the commission on each and the reason if one did not pay.
          </li>
          <li>
            <strong className="font-medium text-ink">Tracking links</strong> for each experience,
            with the code in the path so it survives being pasted anywhere.
          </li>
        </ul>
      </div>
    </div>
  );
}

export const dynamic = 'force-dynamic';
