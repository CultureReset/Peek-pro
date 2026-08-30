import { getRepository } from '@peek/data';
import { csvParam, paged, pageParams } from '@/lib/api';

/**
 * GET /api/customers
 *
 * Guest records with their rolled-up stats. Marketing tools sync against this
 * endpoint, so consent flags are always included — pushing a profile without
 * them is how an operator ends up sending SMS to someone who opted out.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const repo = getRepository();
  const params = pageParams(url);

  const page = repo.listCustomers({
    offset: params.offset,
    limit: params.limit,
    search: url.searchParams.get('q') ?? undefined,
    tags: csvParam(url, 'tag'),
    minLifetimeValue: Number(url.searchParams.get('minLifetimeValue')) || undefined,
    hasMembership:
      url.searchParams.get('hasMembership') === 'true'
        ? true
        : url.searchParams.get('hasMembership') === 'false'
          ? false
          : undefined,
    marketingOptIn: (url.searchParams.get('optedInTo') as 'email' | 'sms' | 'whatsapp') ?? undefined,
  });

  const items = page.items.map((customer) => ({
    id: customer.id,
    firstName: customer.firstName,
    lastName: customer.lastName,
    email: customer.email,
    phone: customer.phone ?? null,
    locale: customer.locale,
    tags: customer.tags,
    marketingOptIn: customer.marketingOptIn,
    storeCreditBalance: customer.storeCreditBalance,
    stats: customer.stats,
    firstBookedAt: customer.firstBookedAt ?? null,
    lastBookedAt: customer.lastBookedAt ?? null,
    blocked: customer.blocked,
    createdAt: customer.createdAt,
  }));

  return paged(items, page.total, params);
}

export const dynamic = 'force-dynamic';
