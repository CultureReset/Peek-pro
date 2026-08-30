import { formatRelative } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  DataRow,
  PageHeader,
  Progress,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { money, count, humanize, percent } from '@/lib/format';

export const metadata = { title: 'Channels' };

const STATUS_TONES = {
  not_connected: 'neutral',
  pending_review: 'caution',
  connected: 'positive',
  paused: 'neutral',
  error: 'critical',
  disconnected: 'neutral',
} as const;

/**
 * Distribution connections.
 *
 * Most modern OTAs speak OCTO, so the protocol is called out on every card —
 * an OCTO channel supports real-time availability, an iCal one does not, and
 * that difference decides how much you can safely allocate to it.
 */
export default function ChannelsPage() {
  const repo = getRepository();
  const now = new Date().toISOString();

  const channels = [...repo.data.channels].sort((a, b) => b.stats.revenue30d - a.stats.revenue30d);
  const connected = channels.filter((c) => c.status === 'connected');
  const failing = channels.filter((c) => c.status === 'error');
  const revenue30d = channels.reduce((sum, c) => sum + c.stats.revenue30d, 0);
  const commission30d = channels.reduce((sum, c) => sum + c.stats.commission30d, 0);

  return (
    <>
      <PageHeader
        title="Channels"
        description="OTAs and marketplaces you distribute to, with live availability and rate sync."
      />
      <ModuleChrome
        moduleKey="channels"
        badges={{
          listings: repo.data.channelListings.length,
          sync: failing.length,
        }}
      />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Connected" value={count(connected.length)} hint={`${count(channels.length)} available`} />
        <StatCard label="Channel revenue · 30 days" value={money(revenue30d, { compactWhole: true })} />
        <StatCard label="Commission · 30 days" value={money(commission30d, { compactWhole: true })} changeTone="caution" />
        <StatCard
          label="Sync errors"
          value={count(failing.reduce((sum, c) => sum + c.syncErrors, 0))}
          changeTone={failing.length > 0 ? 'critical' : 'positive'}
        />
      </StatGrid>

      {failing.length > 0 && (
        <Alert tone="critical" className="mb-4" title={`${failing.length} connection is failing`}>
          {failing.map((c) => c.name).join(', ')} — availability is not being pushed, so you are at risk of
          selling a spot you no longer have. Reconnect to refresh the credentials.
        </Alert>
      )}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {channels.map((channel) => {
          const listings = repo.data.channelListings.filter((l) => l.channelId === channel.id);
          const liveListings = listings.filter((l) => l.status === 'live').length;

          return (
            <Card key={channel.id} flush>
              <CardHeader
                title={channel.name}
                description={
                  channel.status === 'connected'
                    ? `Synced ${channel.lastSyncAt ? formatRelative(channel.lastSyncAt, now) : 'never'}`
                    : humanize(channel.status)
                }
                action={
                  <Badge tone={STATUS_TONES[channel.status]} dot>
                    {humanize(channel.status)}
                  </Badge>
                }
              />
              <CardBody className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone={channel.protocol === 'octo' ? 'brand' : 'neutral'} size="sm" variant="outline">
                    {channel.protocol === 'octo' ? 'OCTO' : humanize(channel.protocol)}
                  </Badge>
                  {channel.commissionBps > 0 && (
                    <Badge tone="caution" size="sm" variant="outline">
                      {(channel.commissionBps / 100).toFixed(0)}% commission
                    </Badge>
                  )}
                  <Badge tone="neutral" size="sm" variant="outline">
                    {humanize(channel.paymentModel)}
                  </Badge>
                  {channel.settings.realtimeAvailability && (
                    <Badge tone="positive" size="sm" variant="outline">Real-time</Badge>
                  )}
                </div>

                {channel.status === 'connected' || channel.status === 'error' ? (
                  <>
                    <dl>
                      <DataRow label="Bookings · 30d" value={count(channel.stats.bookings30d)} mono />
                      <DataRow label="Revenue · 30d" value={money(channel.stats.revenue30d)} mono />
                      <DataRow label="Commission · 30d" value={money(channel.stats.commission30d)} mono />
                      <DataRow
                        label="Net to you"
                        value={money(channel.stats.revenue30d - channel.stats.commission30d)}
                        mono
                      />
                      <DataRow label="Cancellation rate" value={percent(channel.stats.cancellationRate, 1)} mono />
                      <DataRow
                        label="Avg lead time"
                        value={`${channel.stats.averageLeadTimeDays.toFixed(0)} days`}
                        mono
                      />
                    </dl>

                    <div>
                      <div className="mb-1 flex items-baseline justify-between text-xs">
                        <span className="text-ink-muted">Capacity allocated</span>
                        <span className="tnum text-ink">{channel.settings.allocationPercent}%</span>
                      </div>
                      <Progress value={channel.settings.allocationPercent / 100} />
                      <p className="mt-1 text-[11px] text-ink-subtle">
                        {count(liveListings)} of {count(listings.length)} listings live · rate uplift{' '}
                        {(channel.settings.rateUpliftBps / 100).toFixed(0)}% · cutoff{' '}
                        {channel.settings.cutoffHours}h
                      </p>
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-ink-muted">
                    Not connected. Connecting publishes your channel-enabled products and keeps availability in
                    step automatically.
                  </p>
                )}
              </CardBody>
            </Card>
          );
        })}
      </div>
    </>
  );
}
