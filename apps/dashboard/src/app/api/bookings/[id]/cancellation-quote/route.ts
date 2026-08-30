import { NextResponse } from 'next/server';
import { quoteCancellation } from '@peek/core';
import { getRepository } from '@peek/data';

/**
 * What a cancellation would cost, without performing it.
 *
 * The UI shows this before the operator confirms so nobody discovers the refund
 * amount after the fact. The same function runs when the cancellation is
 * actually executed, which is what keeps the preview honest.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const repo = getRepository();

  const booking = repo.getBooking(id);
  if (!booking) {
    return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
  }

  const product = repo.index.productById.get(booking.items[0]?.productId ?? '');
  const policy =
    (product && repo.index.policyById.get(product.policyId)) ??
    repo.data.policies.find((p) => p.isDefault);

  if (!policy) {
    return NextResponse.json({ error: 'No policy attached to this product' }, { status: 422 });
  }

  return NextResponse.json(quoteCancellation(booking, policy, new Date().toISOString()));
}
