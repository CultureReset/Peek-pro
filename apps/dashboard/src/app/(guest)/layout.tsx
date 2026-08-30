import Link from 'next/link';
import { LifeBuoy, ShieldCheck } from 'lucide-react';
import { getRepository } from '@peek/data';

/**
 * Guest chrome.
 *
 * Deliberately nothing like the operator shell: no sidebar, no command
 * palette, no module navigation. A guest sees the operator's brand and three
 * links. The two surfaces share a process and a repository, but not a single
 * pixel of layout.
 */
export default function GuestLayout({ children }: { children: React.ReactNode }) {
  const org = getRepository().data.org;

  return (
    <div className="flex min-h-dvh flex-col bg-surface-sunken">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-3 px-4">
          <Link href="/book" className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[13px] font-bold text-white"
              style={{ backgroundColor: org.branding.primaryColor }}
            >
              {org.name.slice(0, 1)}
            </span>
            <span className="truncate text-sm font-semibold text-ink">{org.name}</span>
          </Link>

          <nav className="ml-auto flex items-center gap-1">
            <Link
              href="/book"
              className="rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink"
            >
              Book
            </Link>
            <Link
              href="/gift-cards"
              className="rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink"
            >
              Gift cards
            </Link>
            <Link
              href="/portal"
              className="rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink"
            >
              My booking
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:py-8">{children}</main>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto w-full max-w-5xl px-4 py-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">{org.name}</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                {org.address.line1}, {org.address.city}, {org.address.region} {org.address.postalCode}
              </p>
              <p className="mt-0.5 text-xs text-ink-muted">
                {org.contact.phone} · {org.contact.email}
              </p>
            </div>

            <ul className="flex flex-col gap-1.5 text-xs text-ink-muted">
              <li className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-positive" />
                Secure checkout · card details never touch our servers
              </li>
              <li className="flex items-center gap-1.5">
                <LifeBuoy className="h-3.5 w-3.5 text-ink-subtle" />
                Free cancellation on most rentals up to 24 hours before
              </li>
            </ul>
          </div>

          <p className="mt-5 border-t border-line pt-4 text-[11px] text-ink-subtle">
            This is a demonstration storefront. No real payment is taken and no card is charged.
          </p>
        </div>
      </footer>
    </div>
  );
}
