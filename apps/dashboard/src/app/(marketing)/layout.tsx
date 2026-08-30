import Link from 'next/link';

/**
 * Marketing chrome.
 *
 * The public front door — the only surface that does not belong to a specific
 * operator. Everything else in this app is scoped to a tenant; these pages
 * describe the platform itself, so they carry no org branding and read no
 * tenant data.
 *
 * Deliberately its own layout rather than a variant of the guest one: a
 * storefront belongs to a business, and wearing that business's colours while
 * pitching the software would be a category error.
 */
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/85 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-4 px-5">
          <Link href="/platform" className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-ink text-[13px] font-bold text-surface">
              P
            </span>
            <span className="text-sm font-semibold tracking-[-0.01em] text-ink">Peek-style</span>
          </Link>

          <nav className="ml-auto flex items-center gap-1">
            <Link
              href="/platform"
              className="hidden rounded-lg px-3 py-1.5 text-[13px] font-medium text-ink-muted transition-colors hover:text-ink sm:block"
            >
              Platform
            </Link>
            <Link
              href="/9"
              className="hidden rounded-lg px-3 py-1.5 text-[13px] font-medium text-ink-muted transition-colors hover:text-ink sm:block"
            >
              Version 9
            </Link>
            <Link
              href="/platform/pricing"
              className="hidden rounded-lg px-3 py-1.5 text-[13px] font-medium text-ink-muted transition-colors hover:text-ink sm:block"
            >
              Pricing
            </Link>
            <Link
              href="/"
              className="ml-1 rounded-lg bg-ink px-3.5 py-2 text-[13px] font-medium text-surface transition-opacity hover:opacity-90"
            >
              Open the dashboard
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-line bg-surface-sunken">
        <div className="mx-auto w-full max-w-6xl px-5 py-10">
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-sm font-semibold text-ink">Explore the build</p>
              <ul className="mt-2 space-y-1.5 text-[13px] text-ink-muted">
                <li><Link href="/" className="hover:text-ink">Operator dashboard</Link></li>
                <li><Link href="/book" className="hover:text-ink">Guest storefront</Link></li>
                <li><Link href="/partner" className="hover:text-ink">Partner portal</Link></li>
                <li><Link href="/kiosk" className="hover:text-ink">Kiosk check-in</Link></li>
              </ul>
            </div>
            <div>
              <p className="text-sm font-semibold text-ink">Read about it</p>
              <ul className="mt-2 space-y-1.5 text-[13px] text-ink-muted">
                <li><Link href="/platform" className="hover:text-ink">What it does</Link></li>
                <li><Link href="/9" className="hover:text-ink">Version 9</Link></li>
                <li><Link href="/platform/pricing" className="hover:text-ink">Plans</Link></li>
                <li><Link href="/developers/reference" className="hover:text-ink">API reference</Link></li>
              </ul>
            </div>
            <div className="sm:col-span-2">
              <p className="text-sm font-semibold text-ink">About this build</p>
              <p className="mt-2 max-w-md text-[13px] leading-relaxed text-ink-muted">
                An independent, from-scratch implementation of the kind of platform a rental, tour
                or activity business runs on. Built from public product descriptions — not
                affiliated with, endorsed by, or derived from any vendor's source code, and it uses
                no third-party branding.
              </p>
            </div>
          </div>

          <p className="mt-8 border-t border-line pt-6 text-xs text-ink-subtle">
            Payments and OTA connections are modelled through their interfaces rather than
            implemented against live providers. Everything else — pricing, availability, capacity,
            assignment, policy enforcement, the write path — is real code doing real work against a
            real dataset.
          </p>
        </div>
      </footer>
    </div>
  );
}
