import { WEEKDAY_LABELS } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  PageHeader,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { count, humanize } from '@/lib/format';

export const metadata = { title: 'Locations' };

const STATUS_TONES = { active: 'positive', seasonal_closed: 'caution', archived: 'neutral' } as const;

/**
 * Locations.
 *
 * Resources, staff and availability rules are all scoped to a location, so
 * closing one here quietly removes a chunk of sellable capacity — which is why
 * the counts are shown alongside the status.
 */
export default function LocationsPage() {
  const repo = getRepository();

  return (
    <>
      <PageHeader
        title="Locations"
        description="Where gear is stored, guests check in and departures leave from."
      />
      <ModuleChrome moduleKey="settings" />

      <div className="grid gap-3 lg:grid-cols-2">
        {repo.data.locations.map((location) => {
          const resources = repo.data.resources.filter((r) => r.locationId === location.id);
          const staff = repo.data.staff.filter((s) => s.locationIds.includes(location.id));
          const products = repo.data.products.filter((p) => p.locationIds.includes(location.id));
          const terminals = repo.data.terminals.filter((t) => t.locationId === location.id);

          return (
            <Card key={location.id} flush>
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    {location.name}
                    <code className="rounded bg-surface-sunken px-1.5 py-0.5 text-[11px] text-ink-subtle">
                      {location.code}
                    </code>
                  </span>
                }
                description={`${location.address.line1}, ${location.address.city}, ${location.address.region} ${location.address.postalCode}`}
                action={
                  <Badge tone={STATUS_TONES[location.status]} dot>
                    {humanize(location.status)}
                  </Badge>
                }
              />
              <CardBody className="space-y-4">
                <dl className="grid grid-cols-4 gap-2 rounded-lg bg-surface-sunken p-2.5 text-center">
                  <div>
                    <dt className="text-[10px] text-ink-subtle">Products</dt>
                    <dd className="tnum text-sm font-semibold text-ink">{count(products.length)}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-ink-subtle">Units</dt>
                    <dd className="tnum text-sm font-semibold text-ink">{count(resources.length)}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-ink-subtle">Staff</dt>
                    <dd className="tnum text-sm font-semibold text-ink">{count(staff.length)}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-ink-subtle">Terminals</dt>
                    <dd className="tnum text-sm font-semibold text-ink">{count(terminals.length)}</dd>
                  </div>
                </dl>

                <div>
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                    Opening hours
                  </p>
                  <ul className="grid grid-cols-2 gap-x-4 gap-y-0.5">
                    {location.hours.map((hours) => (
                      <li key={hours.weekday} className="flex justify-between text-xs">
                        <span className="text-ink-muted">{WEEKDAY_LABELS[hours.weekday]}</span>
                        <span className="tnum text-ink">
                          {hours.closed ? 'Closed' : `${hours.opensAt} – ${hours.closesAt}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <Badge tone={location.posEnabled ? 'positive' : 'neutral'} size="sm" variant="outline">
                    {location.posEnabled ? 'POS enabled' : 'No POS'}
                  </Badge>
                  <Badge tone="neutral" size="sm" variant="outline">{location.timezone}</Badge>
                  {location.phone && (
                    <Badge tone="neutral" size="sm" variant="outline">{location.phone}</Badge>
                  )}
                </div>

                {location.meetingInstructions && (
                  <div>
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                      Meeting instructions
                    </p>
                    <p className="text-xs text-ink-muted">{location.meetingInstructions}</p>
                  </div>
                )}
              </CardBody>
            </Card>
          );
        })}
      </div>
    </>
  );
}
