import Link from 'next/link';
import { ArrowRight, Check, GitBranch, Radio, ShieldCheck, TrendingUp, Users } from 'lucide-react';
import { AGENT_TOOLS, MODULES, NODE_OPERATIONS, WORKFLOW_EVENTS } from '@peek/core';

export const metadata = {
  title: 'Version 9',
  description: 'Revenue growth, universal connectivity, and a digital workforce.',
};

/**
 * The version 9 release page.
 *
 * Three claims, each linked to the screen that proves it. That constraint is
 * the point of the page: a release page that cannot link to a working screen is
 * describing a roadmap, and the numbers on this one are read from the same
 * registries the product uses rather than typed into the copy.
 */

const REVENUE_FEATURES = [
  {
    title: 'Dynamic pricing with guard rails',
    body:
      'Prices move on demand signals inside a floor, a list price and a ceiling the operator sets. Every recommendation carries a per-signal breakdown, so "why this price?" has an answer rather than a shrug.',
    href: '/pricing/dynamic',
    hrefLabel: 'See the guard rails',
  },
  {
    title: 'Abandoned checkout recovery',
    body:
      'A three-step ladder where the incentive comes last. Steps one and two carry no discount, so guests who would have finished anyway are never handed a reason not to pay full price.',
    href: '/marketing/abandoned',
    hrefLabel: 'See the funnel',
  },
  {
    title: 'Waitlists that resell cancellations',
    body:
      'Queues on sold-out departures, worked in waves, first to claim wins, rolling to the next on expiry. A cancellation becomes resold revenue instead of an empty seat.',
    href: '/waitlists',
    hrefLabel: 'See the queues',
  },
  {
    title: 'Post-booking upsells',
    body:
      'Extras offered again in the confirmation and the portal, which is where a meaningful share of add-on revenue actually lands — long after the guest has stopped thinking about price.',
    href: '/catalog/add-ons',
    hrefLabel: 'See the add-ons',
  },
  {
    title: 'Reschedule fees and store-credit-first refunds',
    body:
      'Policies can charge for a self-service move and offer credit before cash. Both keep revenue that a rigid policy simply loses.',
    href: '/settings/policies',
    hrefLabel: 'See the policies',
  },
  {
    title: 'Pacing against the comparable period',
    body:
      'Revenue on the books at the same days-out, which is the only honest way to answer "are we ahead?" A raw year-on-year total compares a finished season to an unfinished one.',
    href: '/reports/pacing',
    hrefLabel: 'See pacing',
  },
];

export default function ReleasePage() {
  const writeTools = AGENT_TOOLS.filter((tool) => tool.kind === 'write').length;
  const apps = new Set(NODE_OPERATIONS.map((operation) => operation.app));

  return (
    <>
      {/* ---------------- Hero ---------------- */}
      <section className="border-b border-line bg-surface-sunken">
        <div className="mx-auto w-full max-w-6xl px-5 py-16 sm:py-24">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600 dark:text-brand-400">
            Version 9
          </p>
          <h1 className="mt-4 max-w-3xl text-3xl font-semibold leading-[1.1] tracking-[-0.02em] text-ink sm:text-5xl">
            Grow revenue. Sell everywhere. Stop doing the admin.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-relaxed text-ink-muted sm:text-lg">
            Three things, and every claim on this page links to the screen that does it. Nothing
            here is a roadmap.
          </p>

          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            {[
              {
                icon: <TrendingUp className="h-5 w-5" />,
                label: 'Revenue growth',
                value: `${REVENUE_FEATURES.length} ways`,
                blurb: 'to earn more from demand you already have',
              },
              {
                icon: <Radio className="h-5 w-5" />,
                label: 'Universal connectivity',
                value: `${WORKFLOW_EVENTS.length} events`,
                blurb: `across ${apps.size} apps, OTAs and a public API`,
              },
              {
                icon: <Users className="h-5 w-5" />,
                label: 'Digital workforce',
                value: '7 agents',
                blurb: `with ${AGENT_TOOLS.length} tools and hard guard rails`,
              },
            ].map((pillar) => (
              <div key={pillar.label} className="rounded-2xl border border-line bg-surface p-5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-sunken text-ink-muted">
                  {pillar.icon}
                </span>
                <p className="mt-3 text-xs font-medium uppercase tracking-wide text-ink-subtle">
                  {pillar.label}
                </p>
                <p className="mt-1 text-xl font-semibold tracking-[-0.01em] text-ink">{pillar.value}</p>
                <p className="mt-0.5 text-[13px] text-ink-muted">{pillar.blurb}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- Revenue ---------------- */}
      <section className="border-b border-line">
        <div className="mx-auto w-full max-w-6xl px-5 py-16">
          <div className="flex items-center gap-2.5">
            <TrendingUp className="h-5 w-5 text-brand-600 dark:text-brand-400" />
            <h2 className="text-2xl font-semibold tracking-[-0.01em] text-ink">Revenue growth</h2>
          </div>
          <p className="mt-2 max-w-2xl text-[15px] text-ink-muted">
            All six work on demand the business already has. None of them require more traffic,
            which is the expensive way to grow and the one every operator has already tried.
          </p>

          <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {REVENUE_FEATURES.map((feature) => (
              <div key={feature.title} className="flex flex-col rounded-2xl border border-line p-5">
                <h3 className="text-base font-semibold text-ink">{feature.title}</h3>
                <p className="mt-2 flex-1 text-[14px] leading-relaxed text-ink-muted">{feature.body}</p>
                <Link
                  href={feature.href}
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline dark:text-brand-300"
                >
                  {feature.hrefLabel}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- Connectivity ---------------- */}
      <section className="border-b border-line bg-surface-sunken">
        <div className="mx-auto w-full max-w-6xl px-5 py-16">
          <div className="flex items-center gap-2.5">
            <Radio className="h-5 w-5 text-brand-600 dark:text-brand-400" />
            <h2 className="text-2xl font-semibold tracking-[-0.01em] text-ink">
              Universal connectivity
            </h2>
          </div>
          <p className="mt-2 max-w-2xl text-[15px] text-ink-muted">
            Connectivity is not a list of logos. It is one availability number that stays true
            everywhere it is read — your storefront, an OTA, a hotel's concierge desk, a partner's
            widget — while somebody is booking against it.
          </p>

          <div className="mt-8 grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-line bg-surface p-5">
              <h3 className="text-base font-semibold text-ink">Channels</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-ink-muted">
                OTA connections with the protocol named on every card, listings that bridge your
                product ids to theirs, and a sync log that leads with failures — because if
                availability pushes stop, you keep selling inventory you no longer have.
              </p>
              <Link
                href="/channels"
                className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline dark:text-brand-300"
              >
                See the connections
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-5">
              <h3 className="text-base font-semibold text-ink">Workflows, no code</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-ink-muted">
                {WORKFLOW_EVENTS.length} triggers, {NODE_OPERATIONS.length} operations across{' '}
                {apps.size} apps, conditions with real branches. The builder validates the graph as
                you draw it, so a half-wired condition is caught while you are building rather than
                after a week of quietly dropped traffic.
              </p>
              <Link
                href="/apps/workflows"
                className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline dark:text-brand-300"
              >
                Open the builder
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-5">
              <h3 className="text-base font-semibold text-ink">An API you would actually use</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-ink-muted">
                Around 35 endpoints, 26 webhook events, and the OCTO supplier surface so an OTA can
                connect without bespoke work. Money is integer minor units everywhere; errors are
                RFC 7807.
              </p>
              <Link
                href="/developers/reference"
                className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline dark:text-brand-300"
              >
                Read the reference
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-1.5">
            {WORKFLOW_EVENTS.map((event) => (
              <code
                key={event}
                className="rounded-md border border-line bg-surface px-2 py-1 text-[11px] text-ink-muted"
              >
                {event}
              </code>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- Digital workforce ---------------- */}
      <section className="border-b border-line">
        <div className="mx-auto w-full max-w-6xl px-5 py-16">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-brand-600 dark:text-brand-400" />
            <h2 className="text-2xl font-semibold tracking-[-0.01em] text-ink">
              A digital workforce
            </h2>
          </div>
          <p className="mt-2 max-w-2xl text-[15px] text-ink-muted">
            Seven narrow agents that do the operational work nobody has time for — filling rotas,
            triaging the inbox, offering released seats, scheduling service, moving prices, writing
            the daily brief. The value is not that any one is clever. It is that each can be read in
            a minute and disagreed with.
          </p>

          <div className="mt-8 grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-line p-6">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-positive" />
                <h3 className="text-base font-semibold text-ink">Why it is safe to leave running</h3>
              </div>
              <ul className="mt-4 space-y-3">
                {[
                  [
                    'It can only see what you granted',
                    'Tool permissions gate the observations, not a filter applied afterwards — a planner physically cannot reason about data it was not given.',
                  ],
                  [
                    'It cannot exceed a person',
                    `Every one of the ${writeTools} write tools goes through the same mutations the dashboard uses. No agent-only back door, and the audit trail reads identically.`,
                  ],
                  [
                    '"No" and "ask a human" are different',
                    'A forbidden tool, a denied entity and out-of-hours are absolute. Money and blast radius escalate instead — so nobody can approve their way past a hard limit.',
                  ],
                  [
                    'Approving is a decision about a diff',
                    'Each proposal shows the exact change and the observations behind it, and re-validates against current state when approved. A stale proposal fails loudly instead of overwriting somebody’s work.',
                  ],
                ].map(([title, body]) => (
                  <li key={title} className="flex gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-positive" />
                    <div>
                      <p className="text-sm font-medium text-ink">{title}</p>
                      <p className="mt-0.5 text-[13px] leading-relaxed text-ink-muted">{body}</p>
                    </div>
                  </li>
                ))}
              </ul>

              <Link
                href="/workforce"
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline dark:text-brand-300"
              >
                Run an agent and read its trace
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="rounded-2xl border border-line p-6">
              <div className="flex items-center gap-2">
                <GitBranch className="h-5 w-5 text-ink-muted" />
                <h3 className="text-base font-semibold text-ink">What each one does</h3>
              </div>
              <dl className="mt-4 space-y-2.5">
                {[
                  ['Rosters', 'Fills unfilled shifts from qualified, free, under-loaded staff — levelling load rather than piling onto whoever sorts first.'],
                  ['Concierge', 'Drafts replies to waiting guests, and escalates complaints, cancellations and money to a person.'],
                  ['Yield', 'Applies price recommendations that clear a confidence bar and are large enough for a guest to notice.'],
                  ['Triage', 'Classifies and prioritises the inbox — a guest with an imminent trip outranks one asking a general question.'],
                  ['Standby', 'Offers released seats down the waitlist, never the same seats twice.'],
                  ['Fleet', 'Schedules service before a unit fails on a guest, deferring behind bookings already on it.'],
                  ['Daily Brief', 'One message with what happened and what needs a decision — and nothing else, so the line that matters is not skimmed past.'],
                ].map(([name, blurb]) => (
                  <div key={name}>
                    <dt className="text-sm font-medium text-ink">{name}</dt>
                    <dd className="text-[13px] leading-relaxed text-ink-muted">{blurb}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- Close ---------------- */}
      <section>
        <div className="mx-auto w-full max-w-6xl px-5 py-16">
          <h2 className="text-2xl font-semibold tracking-[-0.01em] text-ink">
            Everything above is a link
          </h2>
          <p className="mt-2 max-w-2xl text-[15px] text-ink-muted">
            {MODULES.length} modules, four surfaces, and a dataset where every figure is computed by
            the same engines the API uses. Nothing on any screen is written into a fixture.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/"
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-ink px-5 text-sm font-medium text-surface transition-opacity hover:opacity-90"
            >
              Open the dashboard
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/platform/pricing"
              className="inline-flex h-11 items-center rounded-xl border border-line px-5 text-sm font-medium text-ink transition-colors hover:border-line-strong"
            >
              What is on each plan
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
