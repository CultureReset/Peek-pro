import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getRepository, purchaseGiftCard, quoteGiftCard } from '@peek/data';
import { badRequest, problem } from '@/lib/api';

/**
 * Gift cards, guest-facing.
 *
 * GET quotes a code against a basket; POST buys one. The quote is a separate
 * call because a guest needs to know what a card is worth *before* committing —
 * a card restricted to two products is worth nothing against a third, and a
 * card larger than the basket only spends what the basket costs.
 */
const PurchaseSchema = z.object({
  amount: z.number().int().positive(),
  purchaserName: z.string().min(2, 'Enter your name'),
  purchaserEmail: z.string().email('Enter a valid email'),
  recipientName: z.string().min(2, 'Who is it for?'),
  recipientEmail: z.string().email('Enter their email'),
  message: z.string().max(500).optional(),
  deliverAt: z.string().datetime().optional(),
});

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return badRequest('Body must be valid JSON.');
  }

  const parsed = PurchaseSchema.safeParse(payload);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      errors[issue.path.join('.') || 'body'] = issue.message;
    }
    return badRequest('Please check the highlighted fields.', errors);
  }

  const result = purchaseGiftCard(getRepository(), parsed.data, {
    actorName: parsed.data.purchaserName,
    actorType: 'guest',
  });

  if (!result.ok) {
    return problem(422, 'Could not buy that gift card', result.error, result.fieldErrors);
  }

  const card = result.data!;
  return NextResponse.json(
    {
      data: {
        // The purchaser gets the code only when they are sending it themselves;
        // a scheduled card belongs to the recipient's surprise, not the
        // confirmation page the purchaser leaves open on a shared laptop.
        code: card.status === 'delivered' ? card.code : undefined,
        amount: card.initialAmount,
        recipientName: card.recipientName,
        deliverAt: card.deliverAt,
        expiresAt: card.expiresAt,
        scheduled: card.status === 'issued',
      },
    },
    { status: 201 },
  );
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  if (!code) return badRequest('A gift card code is required.');

  const total = Number(url.searchParams.get('total') ?? '0');
  const productIds = (url.searchParams.get('productIds') ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

  const result = quoteGiftCard(getRepository(), code, { total, productIds });
  if (!result.ok) return problem(404, 'Gift card not usable', result.error);

  return NextResponse.json({ data: result.data });
}

export const dynamic = 'force-dynamic';
