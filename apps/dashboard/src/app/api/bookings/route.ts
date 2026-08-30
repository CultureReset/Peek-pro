import type { BookingStatus, PaymentStatus } from '@peek/core';
import { getRepository } from '@peek/data';
import { csvParam, dateParam, paged, pageParams } from '@/lib/api';

/**
 * GET /api/bookings
 *
 * The same filter shape the dashboard's booking list uses, so an integrator
 * and the UI cannot disagree about what "upcoming" or "balance due" means.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const repo = getRepository();
  const params = pageParams(url);

  const page = repo.listBookings({
    offset: params.offset,
    limit: params.limit,
    search: url.searchParams.get('q') ?? undefined,
    status: csvParam(url, 'status') as BookingStatus[] | undefined,
    paymentStatus: csvParam(url, 'paymentStatus') as PaymentStatus[] | undefined,
    productIds: csvParam(url, 'productId'),
    locationIds: csvParam(url, 'locationId'),
    sources: csvParam(url, 'source'),
    channelIds: csvParam(url, 'channelId'),
    customerId: url.searchParams.get('customerId') ?? undefined,
    from: dateParam(url, 'from'),
    to: dateParam(url, 'to'),
    range: (url.searchParams.get('range') as 'today' | 'upcoming' | 'past' | undefined) ?? undefined,
    hasBalance: url.searchParams.get('hasBalance') === 'true' ? true : undefined,
  });

  const items = page.items.map((booking) => {
    const customer = repo.index.customerById.get(booking.customerId);
    return {
      id: booking.id,
      code: booking.code,
      status: booking.status,
      paymentStatus: booking.paymentStatus,
      source: booking.source,
      startAt: booking.startAt,
      endAt: booking.endAt,
      createdAt: booking.createdAt,
      currency: booking.currency,
      totals: booking.totals,
      waiverStatus: booking.waiverStatus,
      customer: customer
        ? {
            id: customer.id,
            firstName: customer.firstName,
            lastName: customer.lastName,
            email: customer.email,
            phone: customer.phone ?? null,
          }
        : null,
      items: booking.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        productName: item.productName,
        startAt: item.startAt,
        endAt: item.endAt,
        durationMinutes: item.durationMinutes,
        lines: item.lines,
        addOns: item.addOns,
        subtotal: item.subtotal,
      })),
      participantCount: booking.participants.length,
    };
  });

  return paged(items, page.total, params);
}

export const dynamic = 'force-dynamic';
