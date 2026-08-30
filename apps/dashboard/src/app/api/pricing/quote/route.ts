import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { BookingItem } from '@peek/core';
import { addMinutes, computeTotals, resolvePrice } from '@peek/core';
import { getRepository } from '@peek/data';
import { badRequest, notFound } from '@/lib/api';

/**
 * POST /api/pricing/quote
 *
 * Prices a prospective booking exactly the way the booking flow and the POS
 * would, and returns the full breakdown — including which pricing rule moved
 * each line. Integrators use this so their own checkout never disagrees with
 * ours about the total.
 */
const QuoteSchema = z.object({
  productId: z.string(),
  startAt: z.string().datetime(),
  durationMinutes: z.number().int().positive().max(60 * 24 * 30).optional(),
  lines: z
    .array(
      z.object({
        ratePlanId: z.string(),
        quantity: z.number().int().positive().max(100),
      }),
    )
    .min(1),
  addOns: z
    .array(z.object({ addOnId: z.string(), quantity: z.number().int().positive().max(100) }))
    .optional(),
  promoCode: z.string().optional(),
  protection: z.boolean().optional(),
  tipAmount: z.number().int().nonnegative().optional(),
});

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return badRequest('Body must be valid JSON.');
  }

  const parsed = QuoteSchema.safeParse(payload);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      errors[issue.path.join('.') || 'body'] = issue.message;
    }
    return badRequest('Request body failed validation.', errors);
  }

  const input = parsed.data;
  const repo = getRepository();
  const product = repo.index.productById.get(input.productId);
  if (!product) return notFound('product');

  const startAt = input.startAt;
  const durationMinutes = input.durationMinutes ?? product.durationMinutes;
  const endAt = addMinutes(startAt, durationMinutes);
  const now = new Date().toISOString();

  const partySize = input.lines.reduce((sum, line) => sum + line.quantity, 0);

  const resolvedLines = [];
  for (const [index, line] of input.lines.entries()) {
    const plan = repo.index.ratePlanById.get(line.ratePlanId);
    if (!plan || plan.productId !== product.id) {
      return badRequest(`Rate plan ${line.ratePlanId} does not belong to ${product.id}.`);
    }

    const resolved = resolvePrice(plan, product, repo.data.pricingSchedules, {
      now,
      startAt,
      endAt,
      partySize,
    });

    resolvedLines.push({
      id: `quote_line_${index}`,
      ratePlanId: plan.id,
      ratePlanName: plan.name,
      unitType: plan.unitType,
      participantType: plan.participantType,
      quantity: line.quantity,
      listUnitPrice: resolved.listUnitPrice,
      unitPrice: resolved.unitPrice,
      priceAdjustments: resolved.adjustments,
      total: resolved.unitPrice * line.quantity,
    });
  }

  const resolvedAddOns = (input.addOns ?? []).map((entry, index) => {
    const addOn = repo.index.addOnById.get(entry.addOnId);
    return {
      id: `quote_addon_${index}`,
      addOnId: entry.addOnId,
      name: addOn?.name ?? entry.addOnId,
      quantity: entry.quantity,
      unitPrice: addOn?.price ?? 0,
      total: (addOn?.price ?? 0) * entry.quantity,
      addedAfterBooking: false,
    };
  });

  const item: BookingItem = {
    id: 'quote_item',
    productId: product.id,
    productName: product.name,
    startAt,
    endAt,
    durationMinutes,
    lines: resolvedLines,
    addOns: resolvedAddOns,
    assignedResourceIds: [],
    assignedStaffIds: [],
    subtotal: resolvedLines.reduce((sum, line) => sum + line.total, 0),
    status: 'active',
  };

  const promo = input.promoCode
    ? repo.data.promoCodes.find(
        (code) => code.code.toLowerCase() === input.promoCode!.toLowerCase() && code.active,
      ) ?? null
    : null;

  if (input.promoCode && !promo) {
    return badRequest(`Promo code ${input.promoCode} is not valid.`, { promoCode: 'unknown or inactive' });
  }

  const totals = computeTotals({
    items: [item],
    products: new Map([[product.id, product]]),
    fees: repo.data.fees,
    taxRates: repo.data.taxRates,
    promo,
    tipAmount: input.tipAmount ?? 0,
    protectionPurchased: input.protection ?? false,
    protectionRateBps: 800,
  });

  return NextResponse.json({
    data: {
      productId: product.id,
      startAt,
      endAt,
      durationMinutes,
      lines: item.lines,
      addOns: item.addOns,
      totals,
      promoApplied: promo ? { id: promo.id, code: promo.code, name: promo.name } : null,
      currency: repo.data.org.currency,
    },
  });
}

export const dynamic = 'force-dynamic';
