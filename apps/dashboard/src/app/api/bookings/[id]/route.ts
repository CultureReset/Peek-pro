import { NextResponse } from 'next/server';
import { availableActions } from '@peek/core';
import { getRepository } from '@peek/data';
import { notFound } from '@/lib/api';

/**
 * GET /api/bookings/{id}
 *
 * The complete booking record, including the actions currently legal on it —
 * so a client can render the same enabled/disabled button set the dashboard
 * does without reimplementing the state machine.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const repo = getRepository();

  const detail = repo.getBookingDetail(id) ?? (() => {
    const byCode = repo.getBookingByCode(id);
    return byCode ? repo.getBookingDetail(byCode.id) : undefined;
  })();

  if (!detail) return notFound('booking');

  const now = new Date().toISOString();

  return NextResponse.json({
    data: {
      ...detail.booking,
      customer: detail.customer ?? null,
      location: detail.location ?? null,
      payments: detail.payments.map((payment) => ({
        id: payment.id,
        amount: payment.amount,
        method: payment.method,
        state: payment.state,
        intent: payment.intent,
        processorFee: payment.processorFee,
        netAmount: payment.netAmount,
        tipAmount: payment.tipAmount,
        card: payment.card ? { brand: payment.card.brand, last4: payment.card.last4 } : null,
        refunds: payment.refunds,
        createdAt: payment.createdAt,
        releasedAt: payment.releasedAt ?? null,
      })),
      waivers: detail.waivers.map((waiver) => ({
        id: waiver.id,
        templateId: waiver.templateId,
        templateVersion: waiver.templateVersion,
        signerName: waiver.signerName,
        signedAt: waiver.signedAt,
        channel: waiver.channel,
      })),
      assignedResources: detail.resources.map((resource) => ({
        id: resource.id,
        code: resource.code,
        name: resource.name,
        resourceTypeId: resource.resourceTypeId,
      })),
      policy: detail.policy ?? null,
      availableActions: availableActions(detail.booking, now)
        .filter((action) => action.enabled)
        .map((action) => action.action),
    },
  });
}

export const dynamic = 'force-dynamic';
