import { NextResponse } from 'next/server';
import { getRepository } from '@peek/data';

/**
 * GET /octo/products (mounted at /api/octo/products)
 *
 * The OCTO supplier endpoint — Open Connectivity for Tours & Activities, the
 * standard Viator, GetYourGuide and Klook all speak. Shapes are deliberately
 * OCTO's, not ours: `options` rather than sessions, `units` rather than rate
 * plans, and durations as ISO-8601 periods.
 *
 * Only products with `channelsEnabled` are exposed, which is what stops a
 * private or retail-only product leaking onto an OTA.
 */
export async function GET() {
  const repo = getRepository();

  const products = repo.data.products.filter(
    (product) => product.channelsEnabled && product.status === 'active',
  );

  return NextResponse.json(
    products.map((product) => {
      const plans = repo.data.ratePlans.filter((plan) => plan.productId === product.id && plan.active);
      const location = repo.index.locationById.get(product.locationIds[0] ?? '');

      return {
        id: product.id,
        internalName: product.name,
        reference: product.slug,
        locale: repo.data.org.locale,
        timeZone: location?.timezone ?? repo.data.org.timezone,
        // OCTO models a hold-then-confirm flow; we support both.
        allowFreesale: false,
        instantConfirmation: true,
        instantDelivery: true,
        availabilityRequired: true,
        availabilityType: product.bookingModel === 'timeslot' ? 'START_TIME' : 'OPENING_HOURS',
        deliveryFormats: ['QRCODE', 'PDF_URL'],
        deliveryMethods: ['TICKET', 'VOUCHER'],
        redemptionMethod: 'DIGITAL',
        options: [
          {
            id: 'DEFAULT',
            default: true,
            internalName: product.name,
            reference: product.slug,
            // ISO-8601 duration, as the standard requires.
            duration: `PT${product.durationMinutes}M`,
            durationAmount: String(product.durationMinutes),
            durationUnit: 'minute',
            cancellationCutoff: `${product.cutoffMinutes} minutes`,
            cancellationCutoffAmount: product.cutoffMinutes,
            cancellationCutoffUnit: 'minute',
            requiredContactFields: ['firstName', 'lastName', 'emailAddress'],
            restrictions: {
              minUnits: product.minParticipants,
              maxUnits: product.maxParticipants,
            },
            units: plans.map((plan) => ({
              id: plan.id,
              internalName: plan.name,
              reference: plan.name.toLowerCase().replace(/\s+/g, '-'),
              type: plan.participantType === 'child' ? 'CHILD' : plan.participantType === 'senior' ? 'SENIOR' : 'ADULT',
              requiredContactFields: [],
              restrictions: {
                minAge: plan.minAge ?? 0,
                maxAge: plan.maxAge ?? 99,
                minQuantity: plan.minQuantity || null,
                maxQuantity: plan.maxQuantity,
                paxCount: plan.groupSize ?? 1,
              },
              pricingFrom: [
                {
                  original: plan.basePrice,
                  retail: plan.basePrice,
                  currency: repo.data.org.currency,
                  currencyPrecision: 2,
                  includedTaxes: [],
                },
              ],
            })),
          },
        ],
        title: product.name,
        country: location?.address.country ?? 'US',
        shortDescription: product.headline,
        description: product.description,
        inclusions: product.whatsIncluded,
        exclusions: [],
        requirements: product.requirements,
        meetingPoint: product.meetingPoint ?? null,
        pricingPer: product.capacityModel === 'per_unit' ? 'BOOKING' : 'UNIT',
        defaultCurrency: repo.data.org.currency,
        availableCurrencies: [repo.data.org.currency],
      };
    }),
  );
}

export const dynamic = 'force-dynamic';
