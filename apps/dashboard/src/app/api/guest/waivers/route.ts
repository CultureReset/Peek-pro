import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getRepository, signWaiver } from '@peek/data';
import { badRequest, notFound, problem } from '@/lib/api';

/**
 * POST /api/guest/waivers
 *
 * Records one executed signature. The IP address and user agent come from the
 * request rather than the body — a client that could set its own would make the
 * record worthless as evidence.
 */
const SignSchema = z.object({
  bookingCode: z.string().min(1),
  participantId: z.string().min(1),
  templateId: z.string().min(1),
  signerName: z.string().min(1, 'Enter the signer’s name'),
  signerEmail: z.string().email().optional(),
  guardianName: z.string().optional(),
  signatureImageUrl: z.string().min(1, 'A signature is required'),
  answers: z.record(z.union([z.string(), z.number(), z.boolean()])).default({}),
});

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return badRequest('Body must be valid JSON.');
  }

  const parsed = SignSchema.safeParse(payload);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      errors[issue.path.join('.') || 'body'] = issue.message;
    }
    return badRequest('Please check the highlighted fields.', errors);
  }

  const input = parsed.data;
  const repo = getRepository();

  const booking = repo.getBookingByCode(input.bookingCode);
  if (!booking) return notFound('booking');

  const result = signWaiver(
    repo,
    {
      bookingId: booking.id,
      participantId: input.participantId,
      templateId: input.templateId,
      signerName: input.signerName,
      signerEmail: input.signerEmail,
      guardianName: input.guardianName,
      signatureImageUrl: input.signatureImageUrl,
      answers: input.answers,
      channel: 'portal',
      // Taken from the connection, never from the payload.
      ipAddress:
        request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
        request.headers.get('x-real-ip') ??
        '0.0.0.0',
      userAgent: request.headers.get('user-agent') ?? 'unknown',
    },
    { actorName: input.signerName, actorType: 'guest' },
  );

  if (!result.ok) {
    return problem(422, 'Could not record the signature', result.error, result.fieldErrors);
  }

  return NextResponse.json(
    {
      data: {
        id: result.data!.id,
        signedAt: result.data!.signedAt,
        waiverStatus: repo.getBooking(booking.id)?.waiverStatus,
      },
    },
    { status: 201 },
  );
}

export const dynamic = 'force-dynamic';
