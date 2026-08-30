import { redirect } from 'next/navigation';
import { getRepository } from '@peek/data';
import { dateKey } from '@peek/core';
import { KioskLookup } from '@/components/kiosk/kiosk-lookup';

export const metadata = { title: 'Check in' };

/**
 * Kiosk home.
 *
 * Lookup by booking code or by surname. Surname matters more than it looks:
 * half the queue has not opened the email, and asking someone to find a
 * reference while six people wait behind them is how a kiosk gets abandoned in
 * favour of the counter it was meant to relieve.
 *
 * Surname search is scoped to **today's departures at this location** — not the
 * whole customer table. A kiosk is physically accessible to the public, so a
 * name search that reached the full guest list would be a directory anyone
 * could walk up and read.
 */
async function lookUp(formData: FormData) {
  'use server';

  const query = String(formData.get('query') ?? '')
    .trim()
    .toUpperCase();
  if (!query) redirect('/kiosk?error=missing');

  const repo = getRepository();
  const today = dateKey(new Date().toISOString());

  const byCode = repo.getBookingByCode(query);
  if (byCode) redirect(`/kiosk/${byCode.code}`);

  // Only today's bookings are searchable by name.
  const todays = repo.data.bookings.filter(
    (booking) =>
      dateKey(booking.startAt) === today &&
      (booking.status === 'confirmed' || booking.status === 'checked_in'),
  );

  const matches = todays.filter((booking) => {
    const customer = repo.index.customerById.get(booking.customerId);
    if (!customer) return false;
    return customer.lastName.toUpperCase() === query;
  });

  if (matches.length === 1) redirect(`/kiosk/${matches[0]!.code}`);
  if (matches.length > 1) {
    // Two Smiths on the same morning is common. Disambiguating by asking for
    // the code is safer than showing both names to whoever is standing there.
    redirect(`/kiosk?error=ambiguous&q=${encodeURIComponent(query)}`);
  }

  redirect(`/kiosk?error=notfound&q=${encodeURIComponent(query)}`);
}

export default async function KioskHomePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; q?: string }>;
}) {
  const params = await searchParams;
  const repo = getRepository();
  const today = dateKey(new Date().toISOString());

  // A count, never a list. It tells a guest they are in the right place
  // without putting other people's plans on a public screen.
  const todayCount = repo.data.bookings.filter(
    (booking) => dateKey(booking.startAt) === today && booking.status === 'confirmed',
  ).length;

  return <KioskLookup action={lookUp} error={params.error} query={params.q} todayCount={todayCount} />;
}

export const dynamic = 'force-dynamic';
