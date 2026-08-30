import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, MapPin } from 'lucide-react';
import { addDays, dateKey } from '@peek/core';
import { getRepository } from '@peek/data';
import { BookingFlow, type BookingFlowData } from '@/components/guest/booking-flow';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = getRepository().data.products.find((p) => p.slug === slug);
  return { title: product?.name ?? 'Book' };
}

/**
 * Product page and booking flow.
 *
 * Availability for the next fortnight and the full pricing configuration are
 * sent to the client in one payload, so the guest can change day, time,
 * duration and party size without a single further request — and still see the
 * exact total the server will charge.
 */
export default async function BookProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const repo = getRepository();

  const product = repo.data.products.find((p) => p.slug === slug && p.status === 'active');
  if (!product) notFound();

  const now = new Date().toISOString();
  const from = dateKey(now);
  const to = dateKey(addDays(now, 14));

  const slots = repo
    .listAvailability({ from, to, productIds: [product.id], now, includeSoldOut: false })
    .slice(0, 400)
    .map((slot) => ({
      id: slot.id,
      startAt: slot.startAt,
      endAt: slot.endAt,
      remaining: slot.remaining,
      capacity: slot.capacity,
    }));

  const policy = repo.index.policyById.get(product.policyId);
  const location = repo.index.locationById.get(product.locationIds[0] ?? '');

  const data: BookingFlowData = {
    product,
    ratePlans: repo.data.ratePlans.filter((plan) => plan.productId === product.id && plan.active),
    addOns: repo.data.addOns.filter((addOn) => product.addOnIds.includes(addOn.id) && addOn.active),
    fees: repo.data.fees,
    taxRates: repo.data.taxRates,
    pricingSchedules: repo.data.pricingSchedules,
    slots,
    policy: policy
      ? {
          name: policy.name,
          windows: policy.cancellationWindows.map((window) => ({
            label: window.label,
            refundPercent: window.refundPercent,
          })),
          allowSelfReschedule: policy.allowSelfReschedule,
        }
      : null,
    locationName: location?.name ?? '',
    waitlistEnabled: product.waitlistEnabled,
  };

  return (
    <>
      <Link
        href="/book"
        className="mb-4 inline-flex items-center gap-1 text-xs text-ink-muted transition-colors hover:text-ink"
      >
        <ArrowLeft className="h-3 w-3" />
        All experiences
      </Link>

      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-[-0.01em] text-ink">{product.name}</h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-muted">{product.description}</p>
        {product.meetingPoint && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-subtle">
            <MapPin className="h-3.5 w-3.5" />
            {product.meetingPoint}
          </p>
        )}
      </div>

      <BookingFlow data={data} />
    </>
  );
}
