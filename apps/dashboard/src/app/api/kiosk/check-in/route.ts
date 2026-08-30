import { NextResponse } from 'next/server';
import { z } from 'zod';
import { dateKey } from '@peek/core';
import { checkInBooking, getRepository } from '@peek/data';
import { badRequest, notFound, problem } from '@/lib/api';

/**
 * POST /api/kiosk/check-in
 *
 * Separate from the operator's check-in because the caller is different in a
 * way that matters: a kiosk is unattended and physically public, so it may only
 * act on a booking whose own code was entered, and only on the day of travel.
 * The operator's check-in has neither restriction, and should not.
 *
 * The audit trail records the kiosk as the actor rather than a member of staff,
 * so "who checked this party in" has an honest answer.
 */
const CheckInSchema = z.object({
  code: z.string().min(1),
  /** Which terminal, for the audit trail. */
  terminal: z.string().optional(),
});

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return badRequest('Body must be valid JSON.');
  }

  const parsed = CheckInSchema.safeParse(payload);
  if (!parsed.success) return badRequest('A booking code is required.');

  const repo = getRepository();
  const booking = repo.getBookingByCode(parsed.data.code);
  if (!booking) return notFound('booking');

  // Day-of-travel only. Checking in for next Tuesday is a mistake worth
  // catching here rather than at the dock.
  if (dateKey(booking.startAt) !== dateKey(new Date().toISOString())) {
    return problem(
      409,
      'Not today',
      'This booking is not for today, so it cannot be checked in at the kiosk. A member of the team can help.',
    );
  }

  // Waivers must be signed before a kiosk will check anyone in.
  //
  // The operator's own check-in deliberately allows an outstanding waiver — a
  // guide may have taken a paper one at the dock, and blocking them helps
  // nobody. A kiosk has no such judgement to apply, and enforcing it only in
  // the UI would leave a publicly reachable endpoint that skips it.
  if (booking.waiverStatus === 'pending' || booking.waiverStatus === 'partial') {
    return problem(
      409,
      'Waiver outstanding',
      'Everyone on this booking needs to sign the waiver before checking in here.',
    );
  }

  const result = checkInBooking(repo, booking.id, {
    actorId: parsed.data.terminal ?? 'kiosk',
    actorName: parsed.data.terminal ? `Kiosk ${parsed.data.terminal}` : 'Kiosk',
    actorType: 'system',
  });

  if (!result.ok) {
    return problem(422, 'Could not check in', result.error, result.fieldErrors);
  }

  const updated = result.data!;
  return NextResponse.json({
    data: {
      code: updated.code,
      status: updated.status,
      checkedInAt: updated.checkInAt,
      assignedResourceCodes: repo.data.resourceAssignments
        .filter((assignment) => assignment.bookingId === updated.id && assignment.status !== 'released')
        .map((assignment) => repo.index.resourceById.get(assignment.resourceId)?.code)
        .filter((code): code is string => Boolean(code)),
    },
  });
}

export const dynamic = 'force-dynamic';
