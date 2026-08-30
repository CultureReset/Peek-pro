import { NextResponse } from 'next/server';
import { getRepository } from '@peek/data';
import { notFound } from '@/lib/api';

/**
 * GET /api/guest/promo?code=
 *
 * Validates a promo code before checkout so the guest gets an answer as they
 * type rather than a rejection after they have entered their card.
 *
 * Deliberately does not reveal *why* an unknown code failed — a code enumerated
 * this way would let anyone find hidden partner codes.
 */
export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get('code')?.trim();
  if (!code) return notFound('promo code');

  const repo = getRepository();
  const now = new Date().toISOString();

  const promo = repo.data.promoCodes.find(
    (entry) => entry.code.toLowerCase() === code.toLowerCase() && entry.active,
  );

  if (!promo) return notFound('promo code');
  if (promo.redeemEnd && promo.redeemEnd < now) return notFound('promo code');
  if (promo.maxRedemptions && promo.redemptionCount >= promo.maxRedemptions) {
    return notFound('promo code');
  }

  return NextResponse.json({
    data: {
      code: promo.code,
      name: promo.name,
      discount: promo.discount,
      minPartySize: promo.minPartySize ?? null,
      productIds: promo.productIds,
    },
  });
}

export const dynamic = 'force-dynamic';
