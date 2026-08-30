import Link from 'next/link';
import { getRepository } from '@peek/data';

/**
 * Partner chrome.
 *
 * The third audience, and the one most easily got wrong. A hotel concierge is
 * not a guest and not an operator: they need their numbers and their links, and
 * nothing else. Giving them a cut-down operator dashboard would expose other
 * partners' performance and the operator's own margins; giving them the guest
 * storefront would leave them no way to see what they have earned.
 *
 * So: its own layout, its own header, and a footer that names the operator
 * rather than the platform — a partner's relationship is with the business
 * whose trips they sell.
 */
export default function PartnerLayout({ children }: { children: React.ReactNode }) {
  const org = getRepository().data.org;

  return (
    <div className="flex min-h-dvh flex-col bg-surface-sunken">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-3 px-4">
          <Link href="/partner" className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[13px] font-bold text-white"
              style={{ backgroundColor: org.branding.primaryColor }}
            >
              {org.name.slice(0, 1)}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold leading-tight text-ink">
                {org.name}
              </span>
              <span className="block text-[11px] leading-tight text-ink-subtle">Partner portal</span>
            </span>
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:py-8">{children}</main>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto w-full max-w-5xl px-4 py-6 text-xs text-ink-subtle">
          <p>
            Questions about a commission statement? Email{' '}
            <a className="text-brand-700 hover:underline dark:text-brand-300" href={`mailto:${org.contact.email}`}>
              {org.contact.email}
            </a>
            .
          </p>
          <p className="mt-1">
            Commission on a booking is confirmed once the trip has taken place. Cancelled bookings
            are shown on your statement rather than removed, so nothing disappears without a reason.
          </p>
        </div>
      </footer>
    </div>
  );
}
