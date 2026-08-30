import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createBooking, dispatchEvent, getRepository } from '@peek/data';
import { badRequest, problem } from '@/lib/api';

/**
 * POST /api/guest/bookings
 *
 * The guest checkout. The client has already priced the booking locally for
 * responsiveness, but this endpoint re-prices and re-checks capacity from
 * scratch — the browser is fast, not trusted. If someone took the last two
 * seats while the guest was typing their email, this is where that is caught.
 */
const BookingSchema = z.object({
  productId: z.string(),
  startAt: z.string().datetime(),
  durationMinutes: z.number().int().positive().max(60 * 24 * 30).optional(),
  lines: z
    .array(z.object({ ratePlanId: z.string(), quantity: z.number().int().positive().max(50) }))
    .min(1),
  addOns: z
    .array(z.object({ addOnId: z.string(), quantity: z.number().int().positive().max(50) }))
    .optional(),
  customer: z.object({
    firstName: z.string().min(1, 'Enter your first name'),
    lastName: z.string().min(1, 'Enter your last name'),
    email: z.string().email('Enter a valid email address'),
    phone: z.string().optional(),
    marketingOptIn: z.boolean().optional(),
  }),
  protection: z.boolean().optional(),
  promoCode: z.string().optional(),
  giftCardCode: z.string().optional(),
  attribution: z
    .object({
      source: z.string().optional(),
      medium: z.string().optional(),
      campaign: z.string().optional(),
    })
    .optional(),
});

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return badRequest('Body must be valid JSON.');
  }

  const parsed = BookingSchema.safeParse(payload);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      // Strip the `customer.` prefix so the form can key on plain field names.
      const path = issue.path.join('.').replace(/^customer\./, '');
      errors[path || 'body'] = issue.message;
    }
    return badRequest('Please check the highlighted fields.', errors);
  }

  const input = parsed.data;
  const repo = getRepository();

  const result = createBooking(
    repo,
    {
      ...input,
      source: 'online',
      attribution: input.attribution
        ? { ...input.attribution, deviceType: 'mobile' }
        : undefined,
    },
    { actorName: `${input.customer.firstName} ${input.customer.lastName}`, actorType: 'guest' },
  );

  if (!result.ok) {
    // 409 rather than 400: the request was well-formed, the world moved.
    const isConflict = /sold out|left|available|equipment/i.test(result.error ?? '');
    return problem(
      isConflict ? 409 : 422,
      isConflict ? 'No longer available' : 'Could not book',
      result.error,
      result.fieldErrors,
    );
  }

  const booking = result.data!;

  // Fire the workflows listening for this. Dispatching from the route rather
  // than from inside `createBooking` keeps the mutation a mutation: the write
  // is what must succeed, and a Slack post failing afterwards must not roll
  // back a booking the guest has already been charged for.
  dispatchEvent(
    repo,
    'booking.created',
    {
      bookingId: booking.id,
      customerId: booking.customerId,
      productId: booking.items[0]?.productId,
      grandTotal: booking.totals.grandTotal,
      partySize: booking.participants.length,
      source: booking.source,
    },
    { actorId: 'system', actorName: 'Workflow dispatcher', actorType: 'system' },
  );

  return NextResponse.json(
    {
      data: {
        id: booking.id,
        code: booking.code,
        startAt: booking.startAt,
        endAt: booking.endAt,
        totals: booking.totals,
        waiverStatus: booking.waiverStatus,
      },
    },
    { status: 201 },
  );
}

export const dynamic = 'force-dynamic';
