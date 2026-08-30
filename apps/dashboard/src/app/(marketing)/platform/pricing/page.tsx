import Link from 'next/link';
import { ArrowRight, Check, Minus } from 'lucide-react';
import type { PlanTier } from '@peek/core';
import { MODULES } from '@peek/core';

export const metadata = {
  title: 'Plans',
  description: 'What each tier unlocks, read from the module registry.',
};

/**
 * Plans.
 *
 * The comparison table is generated from `MODULES` rather than written by hand,
 * so it cannot promise a module the registry does not actually unlock at that
 * tier. Marketing copy drifting from what the product gates is the ordinary
 * failure here, and deriving the table is the only fix that stays fixed.
 */

const TIERS: { key: PlanTier; name: string; price: string; cadence: string; blurb: string }[] = [
  {
    key: 'starter',
    name: 'Starter',
    price: '$0',
    cadence: 'plus 6% per booking',
    blurb: 'One location finding its feet. Everything needed to take and run a booking.',
  },
  {
    key: 'growth',
    name: 'Growth',
    price: '$99',
    cadence: 'a month, plus 3%',
    blurb: 'A real season. Adds the resource, staffing and distribution work a second location creates.',
  },
  {
    key: 'pro',
    name: 'Pro',
    price: '$299',
    cadence: 'a month, plus 1.5%',
    blurb: 'Multi-location. Adds dynamic pricing, the digital workforce and the developer surface.',
  },
  {
    key: 'enterprise',
    name: 'Enterprise',
    price: 'Talk to us',
    cadence: 'annual',
    blurb: 'Many locations or many brands. Everything, with the commercials rewritten.',
  },
];

const TIER_ORDER: PlanTier[] = ['starter', 'growth', 'pro', 'enterprise'];

function includedAt(minPlan: PlanTier, tier: PlanTier): boolean {
  return TIER_ORDER.indexOf(tier) >= TIER_ORDER.indexOf(minPlan);
}

const GROUP_LABELS: Record<string, string> = {
  operate: 'Operate',
  sell: 'Sell',
  grow: 'Grow',
  connect: 'Connect',
  analyze: 'Analyze',
  configure: 'Configure',
};

export default function PricingPage() {
  const groups = [...new Set(MODULES.map((module) => module.group))];

  return (
    <>
      <section className="border-b border-line">
        <div className="mx-auto w-full max-w-6xl px-5 py-16">
          <h1 className="text-3xl font-semibold leading-[1.1] tracking-[-0.02em] text-ink sm:text-4xl">
            Plans
          </h1>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-ink-muted">
            The table below is generated from the module registry, not written by hand — so it
            cannot promise something the product does not actually unlock at that tier.
          </p>

          <div className="mt-10 grid gap-4 lg:grid-cols-4">
            {TIERS.map((tier) => {
              const count = MODULES.filter((module) => includedAt(module.minPlan, tier.key)).length;
              const highlighted = tier.key === 'pro';

              return (
                <div
                  key={tier.key}
                  className={
                    highlighted
                      ? 'rounded-2xl border-2 border-ink p-6'
                      : 'rounded-2xl border border-line p-6'
                  }
                >
                  {highlighted && (
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                      Most operators
                    </p>
                  )}
                  <h2 className="text-lg font-semibold text-ink">{tier.name}</h2>
                  <p className="mt-2 text-2xl font-semibold tracking-[-0.01em] text-ink">
                    {tier.price}
                  </p>
                  <p className="text-[13px] text-ink-subtle">{tier.cadence}</p>
                  <p className="mt-3 text-[13px] leading-relaxed text-ink-muted">{tier.blurb}</p>
                  <p className="mt-4 border-t border-line pt-4 text-sm font-medium text-ink">
                    {count} of {MODULES.length} modules
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section>
        <div className="mx-auto w-full max-w-6xl px-5 py-16">
          <h2 className="text-2xl font-semibold tracking-[-0.01em] text-ink">What is in each</h2>

          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-line">
                  <th className="py-3 pr-4 text-left font-medium text-ink-muted">Module</th>
                  {TIERS.map((tier) => (
                    <th key={tier.key} className="w-24 py-3 text-center font-medium text-ink-muted">
                      {tier.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.map((group) => (
                  <>
                    <tr key={group} className="bg-surface-sunken">
                      <td
                        colSpan={TIERS.length + 1}
                        className="px-0 py-2 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle"
                      >
                        {GROUP_LABELS[group] ?? group}
                      </td>
                    </tr>
                    {MODULES.filter((module) => module.group === group).map((module) => (
                      <tr key={module.key} className="border-b border-line">
                        <td className="py-2.5 pr-4">
                          <span className="text-ink">{module.label}</span>
                          {module.requiredFeatures.length > 0 && (
                            <span className="ml-2 text-[11px] text-ink-subtle">
                              feature flag
                            </span>
                          )}
                        </td>
                        {TIERS.map((tier) => (
                          <td key={tier.key} className="py-2.5 text-center">
                            {includedAt(module.minPlan, tier.key) ? (
                              <Check className="mx-auto h-4 w-4 text-positive" aria-label="Included" />
                            ) : (
                              <Minus
                                className="mx-auto h-4 w-4 text-ink-subtle/40"
                                aria-label="Not included"
                              />
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mt-6 max-w-2xl text-[13px] leading-relaxed text-ink-subtle">
            Plan tier is only one of four gates. A module also needs its feature flag on, has to
            apply to your vertical, and the person looking has to hold the permission — which is why
            switching to a Guide role in the dashboard collapses the sidebar from {MODULES.length}{' '}
            modules to four.
          </p>

          <Link
            href="/settings/modules"
            className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline dark:text-brand-300"
          >
            See all four gates rendered live
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </>
  );
}
