import { NextResponse } from 'next/server';
import { dateKey, addDays } from '@peek/core';
import { getRepository } from '@peek/data';
import { badRequest, csvParam, dateParam } from '@/lib/api';

/**
 * GET /api/availability?productId=&from=&to=&includeSoldOut=
 *
 * Expands recurring rules into concrete bookable slots. This is the endpoint a
 * booking widget polls, so it never caches for long and always reports the
 * remaining count rather than a boolean.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const repo = getRepository();

  const now = new Date().toISOString();
  const from = dateParam(url, 'from') ?? dateKey(now);
  const to = dateParam(url, 'to') ?? dateKey(addDays(now, 30));

  if (to < from) {
    return badRequest('`to` must not be earlier than `from`.', { to: 'must be >= from' });
  }

  // A 180-day ceiling keeps a careless client from expanding a decade of rules.
  const spanDays = (new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86_400_000;
  if (spanDays > 180) {
    return badRequest('Range must be 180 days or fewer.', { to: 'range too wide' });
  }

  const slots = repo.listAvailability({
    from,
    to,
    productIds: csvParam(url, 'productId'),
    locationIds: csvParam(url, 'locationId'),
    includeSoldOut: url.searchParams.get('includeSoldOut') !== 'false',
    now: url.searchParams.get('respectCutoff') === 'true' ? now : undefined,
  });

  return NextResponse.json({
    data: slots.map((slot) => ({
      id: slot.id,
      productId: slot.productId,
      locationId: slot.locationId,
      startAt: slot.startAt,
      endAt: slot.endAt,
      capacity: slot.capacity,
      booked: slot.booked,
      held: slot.held,
      remaining: slot.remaining,
      status: slot.status,
    })),
    meta: { from, to, count: slots.length },
  });
}

export const dynamic = 'force-dynamic';
