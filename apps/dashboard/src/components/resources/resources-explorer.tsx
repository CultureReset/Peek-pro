'use client';

import * as React from 'react';
import { Wrench } from 'lucide-react';
import type { Resource, ResourceStatus, ResourceType } from '@peek/core';
import { formatDate, formatRelative } from '@peek/core';
import {
  Badge,
  Button,
  Card,
  ChipFilter,
  DataRow,
  DataTable,
  DefinitionList,
  Drawer,
  Pagination,
  Progress,
  SearchInput,
  Select,
  Toolbar,
  useToast,
  type Column,
} from '@peek/ui';
import { ResourceStatusBadge } from '@/components/common/status';
import { money, count, humanize } from '@/lib/format';

export interface ResourceRow extends Resource {
  typeName: string;
  locationName: string;
  /** Assignments overlapping now, so the grid can show what is actually out. */
  outNow: boolean;
  nextAssignmentAt?: string;
}

const CONDITION_TONES = {
  excellent: 'positive',
  good: 'positive',
  fair: 'caution',
  needs_repair: 'critical',
} as const;

/**
 * Fleet inventory.
 *
 * Rental operators live in this screen during peak season, so the default view
 * is "what is wrong right now" — condition and status lead, and the filters are
 * one tap away rather than behind a panel.
 */
export function ResourcesExplorer({
  rows,
  types,
  locations,
}: {
  rows: ResourceRow[];
  types: Pick<ResourceType, 'id' | 'name' | 'totalUnits'>[];
  locations: { id: string; name: string }[];
}) {
  const toast = useToast();
  const [search, setSearch] = React.useState('');
  const [typeId, setTypeId] = React.useState('all');
  const [locationId, setLocationId] = React.useState('all');
  const [status, setStatus] = React.useState<ResourceStatus | 'all' | 'attention'>('all');
  const [offset, setOffset] = React.useState(0);
  const [activeId, setActiveId] = React.useState<string | null>(null);

  const filtered = React.useMemo(() => {
    const q = search.toLowerCase().trim();
    return rows.filter((row) => {
      if (typeId !== 'all' && row.resourceTypeId !== typeId) return false;
      if (locationId !== 'all' && row.locationId !== locationId) return false;
      if (status === 'attention') {
        if (!['maintenance', 'damaged', 'lost'].includes(row.status) && row.condition !== 'needs_repair') {
          return false;
        }
      } else if (status !== 'all' && row.status !== status) {
        return false;
      }
      if (q && !`${row.code} ${row.name} ${row.tags.join(' ')}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rows, search, typeId, locationId, status]);

  React.useEffect(() => setOffset(0), [search, typeId, locationId, status]);

  const limit = 25;
  const page = filtered.slice(offset, offset + limit);
  const active = rows.find((r) => r.id === activeId) ?? null;

  const attentionCount = rows.filter(
    (r) => ['maintenance', 'damaged', 'lost'].includes(r.status) || r.condition === 'needs_repair',
  ).length;

  const columns: Column<ResourceRow>[] = [
    {
      key: 'code',
      header: 'Asset',
      sortable: true,
      mobile: 'primary',
      render: (row) => (
        <div className="min-w-0">
          <p className="tnum truncate font-medium text-ink">{row.code}</p>
          <p className="truncate text-xs text-ink-subtle">{row.name}</p>
        </div>
      ),
    },
    { key: 'type', header: 'Pool', mobile: 'secondary', render: (row) => row.typeName },
    {
      key: 'location',
      header: 'Location',
      hideBelow: 'lg',
      render: (row) => <span className="text-ink-muted">{row.locationName}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      width: 'w-32',
      mobile: 'meta',
      render: (row) =>
        row.outNow ? <Badge tone="info" dot>Out now</Badge> : <ResourceStatusBadge status={row.status} />,
    },
    {
      key: 'condition',
      header: 'Condition',
      width: 'w-32',
      mobile: 'meta',
      render: (row) => <Badge tone={CONDITION_TONES[row.condition]}>{humanize(row.condition)}</Badge>,
    },
    {
      key: 'tags',
      header: 'Tags',
      hideBelow: 'xl',
      render: (row) => (
        <span className="flex flex-wrap gap-1">
          {row.tags.slice(0, 2).map((tag) => (
            <Badge key={tag} tone="neutral" size="sm">{tag.replace(/_/g, ' ')}</Badge>
          ))}
        </span>
      ),
    },
    {
      key: 'bookings',
      header: 'Rentals',
      align: 'right',
      sortable: true,
      width: 'w-24',
      mobile: 'trailing',
      render: (row) => <span className="tnum text-ink">{count(row.totalBookings)}</span>,
    },
  ];

  return (
    <>
      <Toolbar className="mb-3">
        <SearchInput value={search} onValueChange={setSearch} placeholder="Search by code, name or tag…" className="sm:w-72" />
        <ChipFilter
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: 'All', count: rows.length },
            { value: 'attention', label: 'Needs attention', count: attentionCount },
            { value: 'available', label: 'Available' },
            { value: 'maintenance', label: 'In service' },
            { value: 'retired', label: 'Retired' },
          ]}
          className="sm:flex-1"
        />
        <Select
          aria-label="Pool"
          value={typeId}
          onChange={(e) => setTypeId(e.target.value)}
          options={[{ value: 'all', label: 'All pools' }, ...types.map((t) => ({ value: t.id, label: t.name }))]}
          className="sm:w-48"
        />
        <Select
          aria-label="Location"
          value={locationId}
          onChange={(e) => setLocationId(e.target.value)}
          options={[{ value: 'all', label: 'All locations' }, ...locations.map((l) => ({ value: l.id, label: l.name }))]}
          className="sm:w-44"
        />
      </Toolbar>

      <Card flush>
        <div className="border-b border-line px-4 py-2.5">
          <p className="tnum text-xs text-ink-muted">
            {count(filtered.length)} of {count(rows.length)} units
          </p>
        </div>
        <DataTable
          rows={page}
          columns={columns}
          rowKey={(row) => row.id}
          onRowClick={(row) => setActiveId(row.id)}
          emptyTitle="No units match"
          emptyDescription="Try clearing a filter or widening the pool."
        />
        <Pagination offset={offset} limit={limit} total={filtered.length} onChange={setOffset} />
      </Card>

      <Drawer
        open={Boolean(active)}
        onClose={() => setActiveId(null)}
        title={active?.code}
        description={active ? `${active.name} · ${active.typeName}` : undefined}
        footer={
          <>
            <Button
              variant="primary"
              onClick={() => {
                toast.push({ title: 'Workshop slot booked', description: `${active?.code} taken out of service.`, tone: 'positive' });
                setActiveId(null);
              }}
            >
              <Wrench className="h-4 w-4" />
              Book service
            </Button>
            <Button variant="secondary" onClick={() => toast.push({ title: 'Condition updated', tone: 'positive' })}>
              Update condition
            </Button>
            <Button
              variant="ghost"
              className="ml-auto text-critical"
              onClick={() => toast.push({ title: 'Unit retired', tone: 'critical' })}
            >
              Retire
            </Button>
          </>
        }
      >
        {active && (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2">
              <ResourceStatusBadge status={active.status} />
              <Badge tone={CONDITION_TONES[active.condition]}>{humanize(active.condition)}</Badge>
              {active.outNow && <Badge tone="info" dot>Out now</Badge>}
            </div>

            <DefinitionList
              columns={2}
              items={[
                { label: 'Pool', value: active.typeName },
                { label: 'Location', value: active.locationName },
                { label: 'Purchased', value: active.purchaseDate ? formatDate(active.purchaseDate) : '—' },
                { label: 'Purchase price', value: active.purchasePrice ? money(active.purchasePrice) : '—' },
                { label: 'Lifetime rentals', value: count(active.totalBookings) },
                {
                  label: 'Revenue per unit cost',
                  value:
                    active.purchasePrice && active.purchasePrice > 0
                      ? `${(active.totalBookings / (active.purchasePrice / 10000)).toFixed(1)}× rentals per $100`
                      : '—',
                },
                { label: 'Last serviced', value: active.lastServicedAt ? formatDate(active.lastServicedAt) : '—' },
                {
                  label: 'Next service due',
                  value: active.nextServiceDueAt ? (
                    <span className={active.nextServiceDueAt < new Date().toISOString() ? 'text-critical' : undefined}>
                      {formatDate(active.nextServiceDueAt)}
                    </span>
                  ) : (
                    '—'
                  ),
                },
              ]}
            />

            {active.tags.length > 0 && (
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">Tags</h3>
                <div className="flex flex-wrap gap-1.5">
                  {active.tags.map((tag) => (
                    <Badge key={tag} tone="brand">{tag.replace(/_/g, ' ')}</Badge>
                  ))}
                </div>
                <p className="mt-2 text-xs text-ink-subtle">
                  Tags drive smart assignment — a booking that needs a large frame will only be given a unit tagged
                  for it.
                </p>
              </section>
            )}

            {active.nextAssignmentAt && (
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">Next out</h3>
                <dl className="rounded-xl border border-line p-3">
                  <DataRow label="Assigned" value={formatRelative(active.nextAssignmentAt)} />
                </dl>
              </section>
            )}

            {active.notes && (
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">Notes</h3>
                <p className="rounded-xl border border-line bg-surface-sunken p-3 text-sm text-ink-muted">
                  {active.notes}
                </p>
              </section>
            )}
          </div>
        )}
      </Drawer>
    </>
  );
}

/** Pool-level summary strip shown above the grid. */
export function PoolSummary({
  pools,
}: {
  pools: { id: string; name: string; total: number; available: number; outNow: number; inService: number }[];
}) {
  return (
    <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      {pools.map((pool) => {
        const utilization = pool.total > 0 ? pool.outNow / pool.total : 0;
        return (
          <div key={pool.id} className="rounded-card border border-line bg-surface p-3 shadow-card">
            <p className="truncate text-[13px] font-medium text-ink">{pool.name}</p>
            <p className="tnum mt-0.5 text-xl font-semibold text-ink">
              {count(pool.available)}
              <span className="text-sm font-normal text-ink-subtle"> / {count(pool.total)} free</span>
            </p>
            <Progress className="mt-2" value={utilization} tone={utilization > 0.85 ? 'critical' : 'brand'} />
            <p className="mt-1 text-[11px] text-ink-subtle">
              {count(pool.outNow)} out · {count(pool.inService)} in service
            </p>
          </div>
        );
      })}
    </div>
  );
}
