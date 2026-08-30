import { NextResponse } from 'next/server';
import { formatDateShort } from '@peek/core';
import { getRepository } from '@peek/data';

/**
 * Cross-record search behind the command palette.
 *
 * Deliberately narrow: bookings, guests, products and resources are the four
 * things an operator looks up by name mid-conversation. Everything else is
 * reachable through its module.
 */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get('q')?.trim() ?? '';
  if (query.length < 2) return NextResponse.json({ results: [] });

  const repo = getRepository();
  const q = query.toLowerCase();
  const results: {
    id: string;
    label: string;
    sublabel?: string;
    section: string;
    href: string;
    icon: string;
  }[] = [];

  const bookings = repo.data.bookings
    .filter((booking) => {
      const customer = repo.index.customerById.get(booking.customerId);
      return (
        booking.code.toLowerCase().includes(q) ||
        (customer && `${customer.firstName} ${customer.lastName}`.toLowerCase().includes(q)) ||
        (customer?.email.toLowerCase().includes(q) ?? false)
      );
    })
    .slice(0, 5);

  for (const booking of bookings) {
    const customer = repo.index.customerById.get(booking.customerId);
    results.push({
      id: booking.id,
      label: `${booking.code} — ${customer ? `${customer.firstName} ${customer.lastName}` : 'Guest'}`,
      sublabel: `${booking.items[0]?.productName ?? ''} · ${formatDateShort(booking.startAt)}`,
      section: 'Bookings',
      href: `/bookings/${booking.id}`,
      icon: 'Ticket',
    });
  }

  const customers = repo.data.customers
    .filter(
      (customer) =>
        `${customer.firstName} ${customer.lastName}`.toLowerCase().includes(q) ||
        customer.email.toLowerCase().includes(q) ||
        (customer.phone ?? '').includes(q),
    )
    .slice(0, 5);

  for (const customer of customers) {
    results.push({
      id: customer.id,
      label: `${customer.firstName} ${customer.lastName}`,
      sublabel: `${customer.email} · ${customer.stats.bookingCount} bookings`,
      section: 'Guests',
      href: `/customers/${customer.id}`,
      icon: 'Contact',
    });
  }

  const products = repo.data.products
    .filter((product) => product.name.toLowerCase().includes(q))
    .slice(0, 4);

  for (const product of products) {
    results.push({
      id: product.id,
      label: product.name,
      sublabel: product.headline,
      section: 'Products',
      href: `/catalog/${product.id}`,
      icon: 'Boxes',
    });
  }

  const resources = repo.data.resources
    .filter((resource) => resource.code.toLowerCase().includes(q) || resource.name.toLowerCase().includes(q))
    .slice(0, 4);

  for (const resource of resources) {
    results.push({
      id: resource.id,
      label: `${resource.code} — ${resource.name}`,
      sublabel: resource.status.replace('_', ' '),
      section: 'Resources',
      href: '/resources',
      icon: 'Package',
    });
  }

  return NextResponse.json({ results });
}
