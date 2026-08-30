import Link from 'next/link';
import { formatRelative } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { count, humanize } from '@/lib/format';

export const metadata = { title: 'Channel listings' };

const STATUS_TONES = {
  draft: 'neutral',
  submitted: 'caution',
  live: 'positive',
  rejected: 'critical',
  paused: 'neutral',
} as const;

/**
 * Product-to-channel mappings.
 *
 * Each row is the bridge between your catalog id and the OTA's — get this
 * wrong and availability pushes land on the wrong product, which is the single
 * most common cause of an overbooking on a connected channel.
 */
export default function ChannelListingsPage() {
  const repo = getRepository();
  const now = new Date().toISOString();

  const listings = repo.data.channelListings;
  const live = listings.filter((l) => l.status === 'live');

  const byChannel = new Map<string, typeof listings>();
  for (const listing of listings) {
    const list = byChannel.get(listing.channelId) ?? [];
    list.push(listing);
    byChannel.set(listing.channelId, list);
  }

  const distributable = repo.data.products.filter((p) => p.channelsEnabled && p.status === 'active');

  return (
    <>
      <PageHeader
        title="Listings"
        description="How each product maps onto each channel, and whether it is actually live."
      />
      <ModuleChrome moduleKey="channels" badges={{ listings: listings.length }} />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Total listings" value={count(listings.length)} />
        <StatCard label="Live" value={count(live.length)} />
        <StatCard label="Distributable products" value={count(distributable.length)} />
        <StatCard
          label="Not yet live"
          value={count(listings.length - live.length)}
          changeTone={listings.length - live.length > 0 ? 'caution' : 'positive'}
        />
      </StatGrid>

      {listings.length === 0 ? (
        <Card flush>
          <EmptyState
            title="No listings"
            description="Connect a channel to publish your channel-enabled products."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {[...byChannel.entries()].map(([channelId, channelListings]) => {
            const channel = repo.index.channelById.get(channelId);
            const channelLive = channelListings.filter((l) => l.status === 'live').length;

            return (
              <Card key={channelId} flush>
                <CardHeader
                  title={channel?.name ?? channelId}
                  description={`${count(channelLive)} of ${count(channelListings.length)} listings live`}
                  action={
                    <Badge tone={channel?.protocol === 'octo' ? 'brand' : 'neutral'} size="sm" variant="outline">
                      {channel?.protocol === 'octo' ? 'OCTO' : humanize(channel?.protocol ?? '')}
                    </Badge>
                  }
                />
                <ul className="divide-y divide-line">
                  {channelListings.map((listing) => {
                    const product = repo.index.productById.get(listing.productId);
                    return (
                      <li
                        key={listing.id}
                        className="flex flex-wrap items-center gap-3 px-4 py-2.5 sm:px-5"
                      >
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/catalog/${listing.productId}`}
                            className="truncate text-sm text-ink hover:underline"
                          >
                            {product?.name ?? listing.productId}
                          </Link>
                          <p className="tnum truncate text-xs text-ink-subtle">
                            {listing.externalProductId ?? 'No external id assigned'}
                            {listing.lastPushedAt && ` · pushed ${formatRelative(listing.lastPushedAt, now)}`}
                          </p>
                          {listing.rejectionReason && (
                            <p className="mt-0.5 text-xs text-critical">{listing.rejectionReason}</p>
                          )}
                        </div>
                        <Badge tone={STATUS_TONES[listing.status]} size="sm">
                          {humanize(listing.status)}
                        </Badge>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
