'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import type { Customer } from '@peek/core';
import { formatDate, formatRelative } from '@peek/core';
import {
  Avatar,
  Badge,
  Card,
  ChipFilter,
  DataTable,
  Pagination,
  SearchInput,
  Select,
  Toolbar,
  type Column,
} from '@peek/ui';
import { money, count } from '@/lib/format';

export interface CustomerRow extends Customer {
  membershipPlanName?: string;
}

type FilterKey = 'all' | 'repeat' | 'members' | 'lapsed' | 'high_value' | 'blocked';

/**
 * Guest list.
 *
 * The filters are the segments an operator actually thinks in — repeat guests,
 * members, lapsed, high value — rather than a generic query builder. The
 * Segments tab is where arbitrary conditions live.
 */
export function CustomersExplorer({ rows }: { rows: CustomerRow[] }) {
  const router = useRouter();
  const [search, setSearch] = React.useState('');
  const [filter, setFilter] = React.useState<FilterKey>('all');
  const [sort, setSort] = React.useState<{ field: string; direction: 'asc' | 'desc' }>({
    field: 'lifetimeValue',
    direction: 'desc',
  });
  const [offset, setOffset] = React.useState(0);

  const now = React.useMemo(() => new Date().toISOString(), []);
  const yearAgo = React.useMemo(
    () => new Date(Date.now() - 365 * 86_400_000).toISOString(),
    [],
  );

  const filtered = React.useMemo(() => {
    const q = search.toLowerCase().trim();

    const result = rows.filter((row) => {
      switch (filter) {
        case 'repeat': if (row.stats.bookingCount < 2) return false; break;
        case 'members': if (!row.membershipId) return false; break;
        case 'lapsed': if (!row.lastBookedAt || row.lastBookedAt > yearAgo) return false; break;
        case 'high_value': if (row.stats.lifetimeValue < 40000) return false; break;
        case 'blocked': if (!row.blocked) return false; break;
        default: break;
      }
      if (q && !`${row.firstName} ${row.lastName} ${row.email} ${row.phone ?? ''}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    const factor = sort.direction === 'asc' ? 1 : -1;
    return result.sort((a, b) => {
      switch (sort.field) {
        case 'name': return `${a.lastName}${a.firstName}`.localeCompare(`${b.lastName}${b.firstName}`) * factor;
        case 'bookings': return (a.stats.bookingCount - b.stats.bookingCount) * factor;
        case 'lastBooked': return (a.lastBookedAt ?? '').localeCompare(b.lastBookedAt ?? '') * factor;
        default: return (a.stats.lifetimeValue - b.stats.lifetimeValue) * factor;
      }
    });
  }, [rows, search, filter, sort, yearAgo]);

  React.useEffect(() => setOffset(0), [search, filter]);

  const limit = 25;
  const page = filtered.slice(offset, offset + limit);

  const columns: Column<CustomerRow>[] = [
    {
      key: 'name',
      header: 'Guest',
      sortable: true,
      mobile: 'primary',
      render: (row) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar name={`${row.firstName} ${row.lastName}`} src={row.avatarUrl} size="sm" />
          <div className="min-w-0">
            <p className="truncate font-medium text-ink">
              {row.firstName} {row.lastName}
            </p>
            <p className="truncate text-xs text-ink-subtle">{row.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'tags',
      header: 'Tags',
      hideBelow: 'lg',
      mobile: 'secondary',
      render: (row) => (
        <span className="flex flex-wrap gap-1">
          {row.blocked && <Badge tone="critical" size="sm">Blocked</Badge>}
          {row.membershipPlanName && <Badge tone="purple" size="sm">{row.membershipPlanName}</Badge>}
          {row.tags.map((tag) => (
            <Badge key={tag} tone="brand" size="sm">{tag}</Badge>
          ))}
        </span>
      ),
    },
    {
      key: 'bookings',
      header: 'Bookings',
      align: 'right',
      sortable: true,
      width: 'w-24',
      mobile: 'meta',
      render: (row) => <span className="tnum text-ink">{count(row.stats.bookingCount)}</span>,
    },
    {
      key: 'noShows',
      header: 'No-shows',
      align: 'right',
      width: 'w-24',
      hideBelow: 'xl',
      render: (row) => (
        <span className={row.stats.noShowCount > 0 ? 'tnum text-critical' : 'tnum text-ink-subtle'}>
          {count(row.stats.noShowCount)}
        </span>
      ),
    },
    {
      key: 'lastBooked',
      header: 'Last booked',
      sortable: true,
      hideBelow: 'md',
      mobile: 'meta',
      render: (row) => (
        <span className="whitespace-nowrap text-ink-muted">
          {row.lastBookedAt ? formatRelative(row.lastBookedAt, now) : 'Never'}
        </span>
      ),
    },
    {
      key: 'lifetimeValue',
      header: 'Lifetime value',
      align: 'right',
      sortable: true,
      width: 'w-32',
      mobile: 'trailing',
      render: (row) => (
        <div>
          <p className="tnum font-medium text-ink">{money(row.stats.lifetimeValue)}</p>
          {row.storeCreditBalance > 0 && (
            <p className="tnum text-xs text-positive">{money(row.storeCreditBalance)} credit</p>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <Toolbar className="mb-3">
        <SearchInput
          value={search}
          onValueChange={setSearch}
          placeholder="Search by name, email or phone…"
          className="sm:w-80"
        />
        <ChipFilter<FilterKey>
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All', count: rows.length },
            { value: 'repeat', label: 'Repeat', count: rows.filter((r) => r.stats.bookingCount >= 2).length },
            { value: 'high_value', label: 'High value' },
            { value: 'members', label: 'Members', count: rows.filter((r) => r.membershipId).length },
            { value: 'lapsed', label: 'Lapsed' },
            { value: 'blocked', label: 'Blocked', count: rows.filter((r) => r.blocked).length },
          ]}
          className="sm:flex-1"
        />
        <Select
          aria-label="Sort"
          value={`${sort.field}:${sort.direction}`}
          onChange={(e) => {
            const [field, direction] = e.target.value.split(':');
            setSort({ field, direction: direction as 'asc' | 'desc' });
          }}
          options={[
            { value: 'lifetimeValue:desc', label: 'Highest value' },
            { value: 'bookings:desc', label: 'Most bookings' },
            { value: 'lastBooked:desc', label: 'Booked most recently' },
            { value: 'name:asc', label: 'Name A–Z' },
          ]}
          className="sm:w-48"
        />
      </Toolbar>

      <Card flush>
        <div className="border-b border-line px-4 py-2.5">
          <p className="tnum text-xs text-ink-muted">
            {count(filtered.length)} of {count(rows.length)} guests
          </p>
        </div>
        <DataTable
          rows={page}
          columns={columns}
          rowKey={(row) => row.id}
          onRowClick={(row) => router.push(`/customers/${row.id}`)}
          sort={sort}
          onSortChange={setSort}
          emptyTitle="No guests match"
          emptyDescription="Try a different filter or search term."
        />
        <Pagination offset={offset} limit={limit} total={filtered.length} onChange={setOffset} />
      </Card>
    </>
  );
}
