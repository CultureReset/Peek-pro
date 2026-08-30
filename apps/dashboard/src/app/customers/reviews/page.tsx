import Link from 'next/link';
import { formatDate } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  PageHeader,
  Progress,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { count, humanize, percent } from '@/lib/format';

export const metadata = { title: 'Reviews' };

/**
 * Guest reviews.
 *
 * Unanswered low ratings lead, because a 2-star review with no reply is the
 * single most damaging artefact a small operator can leave sitting in public.
 */
export default function ReviewsPage() {
  const repo = getRepository();

  const reviews = [...repo.data.reviews].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const average = reviews.length > 0 ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;
  const needsReply = reviews.filter((r) => r.rating <= 3 && !r.respondedAt);
  const published = reviews.filter((r) => r.published);

  const distribution = [5, 4, 3, 2, 1].map((rating) => ({
    rating,
    n: reviews.filter((r) => r.rating === rating).length,
  }));

  return (
    <>
      <PageHeader
        title="Reviews"
        description="What guests said afterwards, and which ones still need a reply."
      />
      <ModuleChrome moduleKey="customers" badges={{ reviews: needsReply.length }} />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Average rating" value={average.toFixed(2)} hint={`${count(reviews.length)} reviews`} />
        <StatCard
          label="Needs a reply"
          value={count(needsReply.length)}
          changeTone={needsReply.length > 0 ? 'critical' : 'positive'}
        />
        <StatCard label="Published" value={count(published.length)} />
        <StatCard
          label="Five star"
          value={reviews.length > 0 ? percent(distribution[0].n / reviews.length) : '—'}
        />
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <Card flush className="lg:sticky lg:top-[4.5rem] lg:self-start">
          <CardHeader title="Distribution" />
          <CardBody className="space-y-2">
            {distribution.map((row) => (
              <div key={row.rating}>
                <div className="mb-1 flex items-baseline justify-between text-xs">
                  <span className="text-ink-muted">{row.rating} star</span>
                  <span className="tnum text-ink">{count(row.n)}</span>
                </div>
                <Progress
                  value={row.n}
                  max={Math.max(...distribution.map((d) => d.n), 1)}
                  tone={row.rating >= 4 ? 'positive' : row.rating === 3 ? 'caution' : 'critical'}
                />
              </div>
            ))}
          </CardBody>
        </Card>

        <Card flush>
          <CardHeader title="All reviews" description="Newest first" />
          {reviews.length === 0 ? (
            <EmptyState title="No reviews yet" description="Review requests go out three hours after each trip." />
          ) : (
            <ul className="divide-y divide-line">
              {reviews.map((review) => {
                const customer = repo.index.customerById.get(review.customerId);
                const product = repo.index.productById.get(review.productId);
                const staff = review.staffMentioned
                  .map((id) => repo.index.staffById.get(id))
                  .filter(Boolean);

                return (
                  <li key={review.id} className="px-4 py-3.5 sm:px-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm text-caution">
                            {'★'.repeat(review.rating)}
                            <span className="text-ink-subtle">{'★'.repeat(5 - review.rating)}</span>
                          </span>
                          {review.title && <span className="text-sm font-medium text-ink">{review.title}</span>}
                          <Badge tone="neutral" size="sm" variant="outline">
                            {humanize(review.destination)}
                          </Badge>
                          {!review.published && <Badge tone="neutral" size="sm">Unpublished</Badge>}
                          {review.rating <= 3 && !review.respondedAt && (
                            <Badge tone="critical" size="sm">Needs reply</Badge>
                          )}
                        </div>
                        {review.body && <p className="mt-1.5 text-sm text-ink-muted">{review.body}</p>}
                        <p className="mt-1 text-xs text-ink-subtle">
                          {customer ? (
                            <Link href={`/customers/${customer.id}`} className="hover:underline">
                              {customer.firstName} {customer.lastName}
                            </Link>
                          ) : (
                            'Guest'
                          )}{' '}
                          · {product?.name} · {formatDate(review.createdAt)}
                          {staff.length > 0 && ` · guide ${staff.map((s) => s!.firstName).join(', ')}`}
                        </p>
                      </div>
                    </div>

                    {review.response && (
                      <div className="mt-2.5 rounded-lg border-l-2 border-brand-400 bg-surface-sunken px-3 py-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                          Your reply
                        </p>
                        <p className="mt-0.5 text-sm text-ink-muted">{review.response}</p>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
