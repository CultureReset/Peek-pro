import { Code2, Monitor, Smartphone } from 'lucide-react';
import { getRepository } from '@peek/data';
import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  DefinitionList,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { count, humanize, percent } from '@/lib/format';

export const metadata = { title: 'Booking flow' };

/**
 * The guest-facing booking flow.
 *
 * Configuration here decides what a guest sees on your website. Device mix is
 * shown alongside it because the answer is almost always "mostly phones", and
 * that should drive every layout decision on the widget.
 */
export default function BookingFlowPage() {
  const repo = getRepository();
  const org = repo.data.org;

  const online = repo.data.bookings.filter((b) => b.source === 'online' && b.attribution?.deviceType);
  const deviceMix = online.reduce<Record<string, number>>((acc, booking) => {
    const device = booking.attribution!.deviceType!;
    acc[device] = (acc[device] ?? 0) + 1;
    return acc;
  }, {});
  const mobileShare = online.length > 0 ? (deviceMix.mobile ?? 0) / online.length : 0;

  const carts = repo.data.carts.length;
  const converted = repo.data.carts.filter((c) => c.status === 'converted').length;

  const embedSnippet = `<!-- Paste before </body> on any page -->
<div
  data-peek-booking
  data-org="${org.slug}"
  data-theme="${org.branding.bookingFlowTheme}"
></div>
<script async src="https://book.example.com/embed.js"></script>`;

  const linkSnippet = `https://book.example.com/${org.slug}?product=beach-cruiser-bike&date=2026-07-04&utm_source=instagram`;

  return (
    <>
      <PageHeader
        title="Booking flow"
        description="What guests see when they book on your site, and how to put it there."
      />
      <ModuleChrome moduleKey="settings" />

      <StatGrid columns={4} className="mb-4">
        <StatCard
          label="Mobile share"
          value={percent(mobileShare)}
          hint={`${count(online.length)} online bookings analysed`}
          icon={<Smartphone className="h-4 w-4" />}
        />
        <StatCard label="Carts started" value={count(carts)} />
        <StatCard
          label="Cart conversion"
          value={carts > 0 ? percent(converted / carts) : '—'}
        />
        <StatCard label="Theme" value={humanize(org.branding.bookingFlowTheme)} icon={<Monitor className="h-4 w-4" />} />
      </StatGrid>

      <Alert tone="info" className="mb-4" title={`${percent(mobileShare)} of direct bookings come from a phone`}>
        Test every change on a 375px viewport before you ship it. A layout that only works on a laptop is a
        layout that only works for a fifth of your guests.
      </Alert>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card flush>
          <CardHeader title="Appearance" description="Applied to the widget and hosted booking page" />
          <CardBody>
            <DefinitionList
              columns={2}
              items={[
                { label: 'Theme', value: humanize(org.branding.bookingFlowTheme) },
                { label: 'Primary colour', value: org.branding.primaryColor },
                { label: 'Accent colour', value: org.branding.accentColor },
                { label: 'Locale', value: org.locale },
                { label: 'Currency', value: org.currency },
                { label: 'Timezone', value: org.timezone },
              ]}
            />
          </CardBody>
        </Card>

        <Card flush>
          <CardHeader title="Device mix" description="Direct online bookings" />
          <CardBody className="space-y-2.5">
            {Object.entries(deviceMix)
              .sort((a, b) => b[1] - a[1])
              .map(([device, n]) => (
                <div key={device}>
                  <div className="mb-1 flex items-baseline justify-between text-[13px]">
                    <span className="capitalize text-ink">{device}</span>
                    <span className="tnum text-ink-muted">
                      {count(n)}
                      <span className="ml-1.5 text-[11px] text-ink-subtle">
                        {percent(n / Math.max(1, online.length))}
                      </span>
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface-sunken ring-1 ring-inset ring-line">
                    <div
                      className="h-full rounded-full bg-brand-500"
                      style={{ width: `${(n / Math.max(1, online.length)) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
          </CardBody>
        </Card>

        <Card flush className="lg:col-span-2">
          <CardHeader
            title="Embed"
            description="Two ways to put the booking flow in front of a guest"
          />
          <CardBody className="space-y-4">
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                <Code2 className="h-3.5 w-3.5" />
                Inline widget
              </p>
              <pre className="scroll-x rounded-lg bg-surface-sunken p-3 text-[11px] leading-relaxed text-ink-muted">
                <code>{embedSnippet}</code>
              </pre>
              <p className="mt-1.5 text-xs text-ink-subtle">
                Renders in place, inherits your page width, and never redirects the guest away from your site.
              </p>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                Direct link
              </p>
              <pre className="scroll-x rounded-lg bg-surface-sunken p-3 text-[11px] leading-relaxed text-ink-muted">
                <code>{linkSnippet}</code>
              </pre>
              <p className="mt-1.5 text-xs text-ink-subtle">
                Deep-links straight to a product and date. UTM parameters are captured onto the cart and carried
                through to the booking, which is what makes the attribution report meaningful.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {['Apple Pay', 'Google Pay', 'Abandoned cart capture', 'Waitlist signup', 'Gift cards', 'Promo codes'].map(
                (feature) => (
                  <Badge key={feature} tone="positive" size="sm" variant="outline">{feature}</Badge>
                ),
              )}
            </div>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
