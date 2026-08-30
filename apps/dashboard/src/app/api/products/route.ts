import { NextResponse } from 'next/server';
import { getRepository } from '@peek/data';
import { csvParam, paged, pageParams } from '@/lib/api';

/**
 * GET /api/products
 *
 * The catalog as an integrator sees it: products with their rate plans and
 * add-ons resolved, so a booking widget can render a product page from one
 * call rather than three.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const repo = getRepository();
  const params = pageParams(url);

  const statuses = csvParam(url, 'status') ?? ['active'];
  const locationIds = csvParam(url, 'locationId');

  let products = repo.data.products.filter((product) => statuses.includes(product.status));
  if (locationIds) {
    products = products.filter((product) => product.locationIds.some((id) => locationIds.includes(id)));
  }

  const items = products
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .slice(params.offset, params.offset + params.limit)
    .map((product) => ({
      id: product.id,
      name: product.name,
      slug: product.slug,
      headline: product.headline,
      description: product.description,
      status: product.status,
      bookingModel: product.bookingModel,
      capacityModel: product.capacityModel,
      durationMinutes: product.durationMinutes,
      cutoffMinutes: product.cutoffMinutes,
      bookingWindowDays: product.bookingWindowDays,
      capacity: product.defaultCapacity,
      locationIds: product.locationIds,
      securityDeposit: product.securityDeposit ?? null,
      ratePlans: repo.data.ratePlans
        .filter((plan) => plan.productId === product.id && plan.active)
        .map((plan) => ({
          id: plan.id,
          name: plan.name,
          unitType: plan.unitType,
          participantType: plan.participantType ?? null,
          basePrice: plan.basePrice,
          minAge: plan.minAge ?? null,
          maxAge: plan.maxAge ?? null,
          durationPricing: plan.durationPricing ?? null,
        })),
      addOns: repo.data.addOns
        .filter((addOn) => product.addOnIds.includes(addOn.id) && addOn.active)
        .map((addOn) => ({
          id: addOn.id,
          name: addOn.name,
          description: addOn.description,
          price: addOn.price,
          pricingBasis: addOn.pricingBasis,
        })),
      whatsIncluded: product.whatsIncluded,
      whatToBring: product.whatToBring,
      requirements: product.requirements,
      meetingPoint: product.meetingPoint ?? null,
    }));

  return paged(items, products.length, params);
}

export const dynamic = 'force-dynamic';
