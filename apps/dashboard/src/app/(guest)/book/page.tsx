import Link from 'next/link';
import { ArrowRight, Clock, MapPin, Users } from 'lucide-react';
import { addDays, dateKey, describeRatePlanPrice, formatDuration } from '@peek/core';
import { getRepository } from '@peek/data';
import { Badge } from '@peek/ui';
import { money, count } from '@/lib/format';

export const metadata = { title: 'Book' };

const BOOKING_MODEL_COPY: Record<string, string> = {
  timeslot: 'Fixed departure times',
  duration: 'Pick your own hours',
  open_checkin: 'Come any time we are open',
  multi_day: 'Keep it for days',
};

/**
 * The storefront.
 *
 * Availability over the next fortnight is computed up front so each card can
 * say something honest — "12 slots today", "next available Thursday" — rather
 * than making the guest click through to find out.
 */
export default function BookPage() {
  const repo = getRepository();
  const now = new Date().toISOString();
  const today = dateKey(now);
  const horizon = dateKey(addDays(now, 14));

  const products = repo.data.products
    .filter((product) => product.status === 'active')
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const slots = repo.listAvailability({ from: today, to: horizon, now, includeSoldOut: false });

  const availabilityByProduct = new Map<string, { today: number; nextDate?: string }>();
  for (const slot of slots) {
    const entry = availabilityByProduct.get(slot.productId) ?? { today: 0 };
    const day = dateKey(slot.startAt);
    if (day === today) entry.today += slot.remaining;
    if (!entry.nextDate || day < entry.nextDate) entry.nextDate = day;
    availabilityByProduct.set(slot.productId, entry);
  }

  const categories = repo.data.categories.sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <>
      <div className="mb-7">
        <h1 className="text-2xl font-semibold tracking-[-0.01em] text-ink sm:text-3xl">
          Get out on the water
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
          Bikes, boards, kayaks and guided trips along the Santa Cruz coast. Book in about a minute —
          most rentals are free to cancel up to 24 hours before.
        </p>
      </div>

      <div className="space-y-8">
        {categories.map((category) => {
          const items = products.filter((product) => product.categoryId === category.id);
          if (items.length === 0) return null;

          return (
            <section key={category.id}>
              <div className="mb-3">
                <h2 className="text-base font-semibold text-ink">{category.name}</h2>
                {category.description && (
                  <p className="mt-0.5 text-sm text-ink-muted">{category.description}</p>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((product) => {
                  const plans = repo.data.ratePlans.filter(
                    (plan) => plan.productId === product.id && plan.active,
                  );
                  const fromPrice = plans.length > 0 ? Math.min(...plans.map((p) => p.basePrice)) : 0;
                  const availability = availabilityByProduct.get(product.id);
                  const location = repo.index.locationById.get(product.locationIds[0] ?? '');

                  return (
                    <Link
                      key={product.id}
                      href={`/book/${product.slug}`}
                      className="group flex flex-col overflow-hidden rounded-card border border-line bg-surface shadow-card transition-shadow hover:shadow-raised"
                    >
                      {/* A generated gradient stands in for photography. */}
                      <div
                        className="relative h-32 shrink-0"
                        style={{
                          background: `linear-gradient(135deg, ${repo.data.org.branding.primaryColor}22, ${repo.data.org.branding.accentColor}33)`,
                        }}
                      >
                        <div className="absolute inset-x-0 bottom-0 flex flex-wrap gap-1 p-2.5">
                          <Badge tone="neutral" size="sm">
                            {BOOKING_MODEL_COPY[product.bookingModel]}
                          </Badge>
                          {availability && availability.today > 0 && (
                            <Badge tone="positive" size="sm">
                              {count(availability.today)} left today
                            </Badge>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-1 flex-col gap-2 p-4">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-ink">{product.name}</h3>
                          <p className="mt-0.5 line-clamp-2 text-xs text-ink-muted">
                            {product.headline}
                          </p>
                        </div>

                        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-subtle">
                          <li className="flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {formatDuration(product.durationMinutes)}
                          </li>
                          {location && (
                            <li className="flex items-center gap-1">
                              <MapPin className="h-3 w-3" />
                              {location.name}
                            </li>
                          )}
                          {product.capacityModel === 'per_participant' && (
                            <li className="flex items-center gap-1">
                              <Users className="h-3 w-3" />
                              max {product.maxParticipants}
                            </li>
                          )}
                        </ul>

                        <div className="mt-auto flex items-end justify-between gap-2 pt-1">
                          <div>
                            <p className="text-[11px] text-ink-subtle">from</p>
                            <p className="tnum text-lg font-semibold text-ink">
                              {money(fromPrice, { compactWhole: true })}
                              {plans[0]?.durationPricing && (
                                <span className="text-xs font-normal text-ink-subtle"> / hour</span>
                              )}
                              {plans[0]?.unitType === 'person' && (
                                <span className="text-xs font-normal text-ink-subtle"> / person</span>
                              )}
                            </p>
                          </div>
                          <span className="flex items-center gap-1 text-xs font-medium text-brand-700 dark:text-brand-300">
                            Check dates
                            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                          </span>
                        </div>

                        {availability?.nextDate && availability.today === 0 && (
                          <p className="text-[11px] text-ink-subtle">
                            Next available {availability.nextDate}
                          </p>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
