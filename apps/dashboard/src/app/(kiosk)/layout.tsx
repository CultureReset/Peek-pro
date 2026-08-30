import { getRepository } from '@peek/data';

/**
 * Kiosk chrome.
 *
 * The fourth surface, and the only one nobody is signed in to. A kiosk sits on
 * a counter, unattended, in front of a queue — which changes almost every
 * assumption the other layouts make:
 *
 * - **No navigation at all.** Not a reduced sidebar, none. Every link is a way
 *   for a guest to end up somewhere the next guest inherits.
 * - **Nothing persists between guests.** The flow always ends by returning to
 *   the start, so one party's name and email are never on screen for the next.
 * - **Large targets, high contrast.** It is used standing up, often in daylight,
 *   frequently by someone holding a wetsuit.
 *
 * It deliberately does not render the operator's staff-facing data. A kiosk is
 * physically accessible to the public, so it can only ever show one booking at
 * a time and only after that booking's own code has been entered.
 */
export default function KioskLayout({ children }: { children: React.ReactNode }) {
  const org = getRepository().data.org;

  return (
    <div className="flex min-h-dvh flex-col bg-surface-sunken">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center gap-3 px-5">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-base font-bold text-white"
            style={{ backgroundColor: org.branding.primaryColor }}
          >
            {org.name.slice(0, 1)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-base font-semibold leading-tight text-ink">{org.name}</p>
            <p className="text-xs leading-tight text-ink-subtle">Check in here</p>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-8">{children}</main>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto w-full max-w-3xl px-5 py-4 text-center text-xs text-ink-subtle">
          Need a hand? Any of our team can help.
        </div>
      </footer>
    </div>
  );
}
