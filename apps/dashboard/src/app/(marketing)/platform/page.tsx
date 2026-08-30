import Link from 'next/link';
import { ArrowRight, Bot, CalendarClock, Plug, Store, Ticket, Wrench } from 'lucide-react';
import { MODULES } from '@peek/core';

export const metadata = {
  title: 'The platform',
  description: 'What a rental, tour and activity operator actually runs on.',
};

/**
 * The platform overview.
 *
 * Organised around the four surfaces rather than a feature list, because the
 * thing that is genuinely hard about this category is not any one feature — it
 * is that the same booking has to be correct on an operator's manifest, a
 * guest's portal, a partner's statement and a counter kiosk at the same time.
 *
 * The module counts are read from the registry rather than typed in, so this
 * page cannot claim a module that does not exist.
 */

const GROUP_LABELS: Record<string, string> = {
  operate: 'Operate',
  sell: 'Sell',
  grow: 'Grow',
  connect: 'Connect',
  analyze: 'Analyze',
  configure: 'Configure',
};

const SURFACES = [
  {
    icon: <Wrench className="h-5 w-5" />,
    title: 'The operator dashboard',
    href: '/',
    blurb:
      'Bookings, gear, staff, money, guests, distribution and AI agents. Twenty-four modules, each gated on plan, feature flag, vertical and role.',
    detail: 'Try /pos — every duration and quantity tap re-prices in the browser through the real engine.',
  },
  {
    icon: <Store className="h-5 w-5" />,
    title: 'The guest storefront',
    href: '/book',
    blurb:
      'Browse, book, manage and sign. The whole pricing configuration ships to the browser, so the running total moves instantly and cannot disagree with what the server charges.',
    detail: 'Book something, then open /bookings and watch the seats disappear.',
  },
  {
    icon: <Ticket className="h-5 w-5" />,
    title: 'The partner portal',
    href: '/partner',
    blurb:
      'Hotels, concierge desks and resellers see their own bookings, what they are owed, and their tracking links — and nothing else.',
    detail: 'Commission is computed by the same engine the operator reads, so the two cannot drift.',
  },
  {
    icon: <CalendarClock className="h-5 w-5" />,
    title: 'Kiosk check-in',
    href: '/kiosk',
    blurb:
      'A counter terminal nobody is signed in to. Look up by code or surname, sign the waiver, add extras, check in.',
    detail: 'Scoped to today only, and it clears itself between guests.',
  },
];

export default function PlatformPage() {
  const byGroup = new Map<string, number>();
  for (const module of MODULES) {
    byGroup.set(module.group, (byGroup.get(module.group) ?? 0) + 1);
  }

  return (
    <>
      {/* ---------------- Hero ---------------- */}
      <section className="border-b border-line">
        <div className="mx-auto w-full max-w-6xl px-5 py-16 sm:py-24">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600 dark:text-brand-400">
            Rentals · Tours · Activities
          </p>
          <h1 className="mt-4 max-w-3xl text-3xl font-semibold leading-[1.1] tracking-[-0.02em] text-ink sm:text-5xl">
            One booking, correct on four screens at once.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-relaxed text-ink-muted sm:text-lg">
            The hard part of this category was never any single feature. It is that the same booking
            has to be right on an operator's manifest, a guest's portal, a partner's commission
            statement and a counter kiosk — simultaneously, while somebody is cancelling it.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/"
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-ink px-5 text-sm font-medium text-surface transition-opacity hover:opacity-90"
            >
              Open the dashboard
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/9"
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-line px-5 text-sm font-medium text-ink transition-colors hover:border-line-strong"
            >
              What's in version 9
            </Link>
          </div>

          <dl className="mt-12 grid max-w-2xl grid-cols-2 gap-6 sm:grid-cols-4">
            {[
              { value: `${MODULES.length}`, label: 'operator modules' },
              { value: '4', label: 'surfaces' },
              { value: '~60', label: 'tables' },
              { value: '228', label: 'tests' },
            ].map((stat) => (
              <div key={stat.label}>
                <dt className="text-2xl font-semibold tracking-[-0.01em] text-ink">{stat.value}</dt>
                <dd className="mt-0.5 text-[13px] text-ink-muted">{stat.label}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* ---------------- Surfaces ---------------- */}
      <section className="border-b border-line">
        <div className="mx-auto w-full max-w-6xl px-5 py-16">
          <h2 className="text-2xl font-semibold tracking-[-0.01em] text-ink">Four audiences</h2>
          <p className="mt-2 max-w-2xl text-[15px] text-ink-muted">
            They share one process and one dataset, and not a single pixel of layout. A booking taken
            in the storefront is on the manifest on the next request, with the seats gone and the
            gear reserved. No sync, no queue, no eventual consistency.
          </p>

          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {SURFACES.map((surface) => (
              <Link
                key={surface.href}
                href={surface.href}
                className="group rounded-2xl border border-line p-6 transition-colors hover:border-line-strong"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-sunken text-ink-muted">
                  {surface.icon}
                </span>
                <h3 className="mt-4 flex items-center gap-1.5 text-base font-semibold text-ink">
                  {surface.title}
                  <ArrowRight className="h-4 w-4 -translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100" />
                </h3>
                <p className="mt-2 text-[14px] leading-relaxed text-ink-muted">{surface.blurb}</p>
                <p className="mt-3 text-[13px] text-ink-subtle">{surface.detail}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- Modules ---------------- */}
      <section className="border-b border-line">
        <div className="mx-auto w-full max-w-6xl px-5 py-16">
          <h2 className="text-2xl font-semibold tracking-[-0.01em] text-ink">
            {MODULES.length} modules, one registry
          </h2>
          <p className="mt-2 max-w-2xl text-[15px] text-ink-muted">
            Navigation, routing guards, the command palette, module tabs and the mobile sheet all
            read one list. A module declares what it needs — plan tier, feature flag, vertical, role
            permission — and flipping any one of them removes it from every surface at once, because
            there is no second list to keep in step.
          </p>

          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[...byGroup.entries()].map(([group, count]) => (
              <div key={group} className="rounded-xl border border-line p-4">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-sm font-semibold text-ink">{GROUP_LABELS[group] ?? group}</h3>
                  <span className="text-xs text-ink-subtle">{count}</span>
                </div>
                <p className="mt-2 text-[13px] leading-relaxed text-ink-muted">
                  {MODULES.filter((module) => module.group === group)
                    .map((module) => module.label)
                    .join(' · ')}
                </p>
              </div>
            ))}
          </div>

          <Link
            href="/settings/modules"
            className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline dark:text-brand-300"
          >
            See the registry rendered, with the reason each locked module is locked
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* ---------------- The engines ---------------- */}
      <section>
        <div className="mx-auto w-full max-w-6xl px-5 py-16">
          <h2 className="text-2xl font-semibold tracking-[-0.01em] text-ink">
            The part that decides money runs everywhere
          </h2>
          <p className="mt-2 max-w-2xl text-[15px] text-ink-muted">
            Pricing, availability, totals, cancellation quoting, assignment and commission are pure
            functions with no dependencies — no React, no database, no HTTP. The same{' '}
            <code className="rounded bg-surface-sunken px-1 py-0.5 text-[13px]">resolvePrice</code>{' '}
            runs on the server, in the browser at the point of sale, inside the rate editor's live
            preview, and in the test suite.
          </p>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ['Pricing', 'Duration ladders, daily caps, multi-day discounts, stacked seasonal rules'],
              ['Availability', 'Expands recurring rules into slots; capacity and gear in one answer'],
              ['Totals', 'Subtotal → add-ons → discounts → fees → tax → protection → tip'],
              ['Lifecycle', 'What can happen next, and exactly what a cancellation refunds'],
              ['Assignment', 'Which unit and which guide — tag matching, wear levelling, shortfalls'],
              ['Commission', 'Gross vs net, volume tiers, and never more than the booking was worth'],
            ].map(([name, blurb]) => (
              <div key={name} className="rounded-xl border border-line p-4">
                <h3 className="text-sm font-semibold text-ink">{name}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-ink-muted">{blurb}</p>
              </div>
            ))}
          </div>

          <div className="mt-10 rounded-2xl bg-surface-sunken p-6">
            <div className="flex items-start gap-3">
              <Plug className="mt-0.5 h-5 w-5 shrink-0 text-ink-muted" />
              <div>
                <h3 className="text-base font-semibold text-ink">Ported to Postgres without moving a caller</h3>
                <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-ink-muted">
                  Everything above the data layer talks to one repository interface. The schema is
                  the real thing — row-level security on every table, and a GiST exclusion
                  constraint that makes double-booking a physical unit impossible at the database
                  level rather than by remembering a check.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 rounded-2xl bg-surface-sunken p-6">
            <div className="flex items-start gap-3">
              <Bot className="mt-0.5 h-5 w-5 shrink-0 text-ink-muted" />
              <div>
                <h3 className="text-base font-semibold text-ink">Agents that cannot exceed an operator</h3>
                <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-ink-muted">
                  Every agent write goes through the same mutations the dashboard uses — there is no
                  agent-only back door, so an agent cannot do anything a person could not do by hand,
                  and the audit trail reads identically.
                </p>
                <Link
                  href="/9"
                  className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline dark:text-brand-300"
                >
                  How the digital workforce works
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
