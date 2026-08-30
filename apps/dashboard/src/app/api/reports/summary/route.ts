import { NextResponse } from 'next/server';
import {
  addDays,
  dateKey,
  delta,
  filterByRange,
  priorPeriod,
  revenueByProduct,
  revenueBySource,
  revenueSeries,
  summarizeRevenue,
  utilizationByProduct,
} from '@peek/core';
import { getRepository } from '@peek/data';
import { badRequest, dateParam } from '@/lib/api';

/**
 * GET /api/reports/summary?from=&to=&basis=
 *
 * Everything the Reports overview renders, as JSON. Backed by the same pure
 * reducers, so a warehouse export and the dashboard can never drift.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const repo = getRepository();
  const now = new Date().toISOString();

  const from = dateParam(url, 'from') ?? dateKey(addDays(now, -29));
  const to = dateParam(url, 'to') ?? dateKey(now);
  if (to < from) return badRequest('`to` must not be earlier than `from`.');

  const basis = url.searchParams.get('basis') === 'travel' ? 'travel' : 'booked';
  const range = { from, to };
  const prior = priorPeriod(range);

  const current = filterByRange(repo.data.bookings, range, basis);
  const previous = filterByRange(repo.data.bookings, prior, basis);

  const summary = summarizeRevenue(current);
  const priorSummary = summarizeRevenue(previous);

  const slots = repo.listAvailability({ from, to });
  const capacity = slots.reduce((sum, slot) => sum + slot.capacity, 0);
  const booked = slots.reduce((sum, slot) => sum + slot.booked, 0);

  return NextResponse.json({
    data: {
      range,
      priorRange: prior,
      basis,
      currency: repo.data.org.currency,
      summary,
      comparison: {
        netRevenue: delta(summary.net, priorSummary.net),
        bookings: delta(summary.bookings, priorSummary.bookings),
        participants: delta(summary.participants, priorSummary.participants),
        averageOrderValue: delta(summary.averageOrderValue, priorSummary.averageOrderValue),
      },
      series: revenueSeries(current, range, basis),
      byProduct: revenueByProduct(current, repo.index.productById),
      bySource: revenueBySource(current),
      utilization: {
        capacity,
        booked,
        ratio: capacity > 0 ? booked / capacity : 0,
        byProduct: utilizationByProduct(slots, repo.index.productById),
      },
    },
  });
}

export const dynamic = 'force-dynamic';
