import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  addAddOnToBooking,
  addTip,
  cancelBooking,
  getRepository,
  rescheduleBooking,
} from '@peek/data';
import { badRequest, notFound, problem } from '@/lib/api';
import { buildPortalBooking } from '@/lib/portal';

/**
 * The customer portal's read and write endpoint.
 *
 * A booking code is the only credential. That is how self-service portals in
 * this industry actually work — codes are high-entropy, single-purpose and
 * expire with the booking — but it means this endpoint deliberately returns
 * only what the guest already knows, never the operator's cost, margin or
 * internal notes.
 */

function loadBooking(code: string) {
  const repo = getRepository();
  const booking = repo.getBookingByCode(code);
  return booking ? { repo, booking } : null;
}

export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const found = loadBooking(code);
  if (!found) return notFound('booking');

  return NextResponse.json({ data: buildPortalBooking(found.repo, found.booking) });
}

/* ------------------------------------------------------------------ *
 * Guest-initiated changes
 * ------------------------------------------------------------------ */

const ActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('cancel'), reason: z.string().optional() }),
  z.object({ action: z.literal('reschedule'), startAt: z.string().datetime() }),
  z.object({
    action: z.literal('add_on'),
    addOnId: z.string(),
    quantity: z.number().int().positive().max(20),
  }),
  z.object({ action: z.literal('tip'), amount: z.number().int().positive().max(100_000) }),
]);

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const found = loadBooking(code);
  if (!found) return notFound('booking');

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return badRequest('Body must be valid JSON.');
  }

  const parsed = ActionSchema.safeParse(payload);
  if (!parsed.success) return badRequest('Unrecognised action.');

  const { repo, booking } = found;
  const input = parsed.data;
  const guest = repo.index.customerById.get(booking.customerId);
  const ctx = {
    actorName: guest ? `${guest.firstName} ${guest.lastName}` : 'Guest',
    actorType: 'guest' as const,
  };

  switch (input.action) {
    case 'cancel': {
      const result = cancelBooking(
        repo,
        booking.id,
        { reason: 'guest_request', note: input.reason, byGuest: true },
        ctx,
      );
      if (!result.ok) return problem(422, 'Could not cancel', result.error);
      return NextResponse.json({
        data: {
          status: result.data!.status,
          refundAmount: result.data!.cancellation?.refundAmount ?? 0,
          storeCreditAmount: result.data!.cancellation?.storeCreditAmount ?? 0,
        },
      });
    }

    case 'reschedule': {
      const result = rescheduleBooking(repo, booking.id, input.startAt, { ...ctx, byGuest: true });
      if (!result.ok) return problem(422, 'Could not reschedule', result.error, result.fieldErrors);
      return NextResponse.json({ data: { startAt: result.data!.startAt } });
    }

    case 'add_on': {
      const result = addAddOnToBooking(repo, booking.id, input.addOnId, input.quantity, ctx);
      if (!result.ok) return problem(422, 'Could not add that', result.error, result.fieldErrors);
      return NextResponse.json({ data: { totals: result.data!.totals } });
    }

    case 'tip': {
      const result = addTip(repo, booking.id, input.amount, 'portal', ctx);
      if (!result.ok) return problem(422, 'Could not add the tip', result.error);
      return NextResponse.json({ data: { amount: result.data!.amount } });
    }
  }
}

export const dynamic = 'force-dynamic';
