'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Download, Filter, Mail, X } from 'lucide-react';
import type { Booking, BookingStatus, Customer, ID, Product } from '@peek/core';
import { formatDateShort, formatTime, statusLabel } from '@peek/core';
import {
  Badge,
  BulkActionBar,
  Button,
  Card,
  ChipFilter,
  DataTable,
  Pagination,
  SearchInput,
  Select,
  Toolbar,
  useToast,
  type Column,
} from '@peek/ui';
import { BookingStatusBadge, PaymentStatusBadge, SourceBadge, WaiverBadge } from '@/components/common/status';
import { BookingDrawer } from './booking-drawer';
import { money, count } from '@/lib/format';

export interface BookingRow extends Booking {
  /** Denormalized on the server so the table does not need the full customer map. */
  customerName: string;
  customerEmail: string;
}

type RangeKey = 'all' | 'today' | 'tomorrow' | 'next7' | 'upcoming' | 'past';

/**
 * The Bookings module's main surface.
 *
 * Filtering happens on the client over a server-provided window because an
 * operator's working set is a few hundred rows; the same filter shape is
 * accepted by `Repository.listBookings` when the dataset outgrows that.
 */
export function BookingsExplorer({
  rows,
  products,
  initialRange = 'all',
  initialStatus,
  initialPaymentFilter,
}: {
  rows: BookingRow[];
  products: Pick<Product, 'id' | 'name'>[];
  initialRange?: RangeKey;
  initialStatus?: BookingStatus;
  initialPaymentFilter?: 'unpaid';
}) {
  const router = useRouter();
  const toast = useToast();

  const [search, setSearch] = React.useState('');
  const [range, setRange] = React.useState<RangeKey>(initialRange);
  const [status, setStatus] = React.useState<BookingStatus | 'all'>(initialStatus ?? 'all');
  const [productId, setProductId] = React.useState<ID | 'all'>('all');
  const [source, setSource] = React.useState<string>('all');
  const [unpaidOnly, setUnpaidOnly] = React.useState(initialPaymentFilter === 'unpaid');
  const [showFilters, setShowFilters] = React.useState(false);
  const [selected, setSelected] = React.useState<string[]>([]);
  const [offset, setOffset] = React.useState(0);
  const [sort, setSort] = React.useState<{ field: string; direction: 'asc' | 'desc' }>({
    field: 'startAt',
    direction: 'desc',
  });
  const [activeId, setActiveId] = React.useState<ID | null>(null);

  const today = new Date().toISOString().slice(0, 10);

  const filtered = React.useMemo(() => {
    const q = search.toLowerCase().trim();

    const inRange = (booking: BookingRow) => {
      const day = booking.startAt.slice(0, 10);
      switch (range) {
        case 'today': return day === today;
        case 'tomorrow': {
          const t = new Date(`${today}T12:00:00Z`);
          t.setUTCDate(t.getUTCDate() + 1);
          return day === t.toISOString().slice(0, 10);
        }
        case 'next7': {
          const t = new Date(`${today}T12:00:00Z`);
          t.setUTCDate(t.getUTCDate() + 7);
          return day >= today && day <= t.toISOString().slice(0, 10);
        }
        case 'upcoming': return day >= today;
        case 'past': return day < today;
        default: return true;
      }
    };

    const result = rows.filter((booking) => {
      if (!inRange(booking)) return false;
      if (status !== 'all' && booking.status !== status) return false;
      if (productId !== 'all' && !booking.items.some((i) => i.productId === productId)) return false;
      if (source !== 'all' && booking.source !== source) return false;
      if (unpaidOnly && booking.totals.balanceDue <= 0) return false;
      if (q) {
        const haystack = `${booking.code} ${booking.customerName} ${booking.customerEmail} ${booking.items
          .map((i) => i.productName)
          .join(' ')}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const factor = sort.direction === 'asc' ? 1 : -1;
    return result.sort((a, b) => {
      switch (sort.field) {
        case 'total': return (a.totals.grandTotal - b.totals.grandTotal) * factor;
        case 'guest': return a.customerName.localeCompare(b.customerName) * factor;
        case 'code': return a.code.localeCompare(b.code) * factor;
        case 'createdAt': return a.createdAt.localeCompare(b.createdAt) * factor;
        default: return a.startAt.localeCompare(b.startAt) * factor;
      }
    });
  }, [rows, search, range, status, productId, source, unpaidOnly, sort, today]);

  React.useEffect(() => setOffset(0), [search, range, status, productId, source, unpaidOnly]);

  const limit = 25;
  const page = filtered.slice(offset, offset + limit);
  const active = activeId ? rows.find((r) => r.id === activeId) ?? null : null;

  const rangeCounts = React.useMemo(() => {
    const day = (b: BookingRow) => b.startAt.slice(0, 10);
    return {
      all: rows.length,
      today: rows.filter((b) => day(b) === today).length,
      upcoming: rows.filter((b) => day(b) >= today).length,
      past: rows.filter((b) => day(b) < today).length,
    };
  }, [rows, today]);

  const columns: Column<BookingRow>[] = [
    {
      key: 'guest',
      header: 'Guest',
      sortable: true,
      mobile: 'primary',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-ink">{row.customerName}</p>
          <p className="tnum truncate text-xs text-ink-subtle">{row.code}</p>
        </div>
      ),
    },
    {
      key: 'product',
      header: 'Product',
      mobile: 'secondary',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate text-ink">{row.items[0]?.productName}</p>
          {row.items.length > 1 && (
            <p className="text-xs text-ink-subtle">+{row.items.length - 1} more</p>
          )}
        </div>
      ),
    },
    {
      key: 'startAt',
      header: 'When',
      sortable: true,
      mobile: 'meta',
      width: 'w-40',
      render: (row) => (
        <div className="whitespace-nowrap">
          <p className="text-ink">{formatDateShort(row.startAt)}</p>
          <p className="tnum text-xs text-ink-subtle">{formatTime(row.startAt)}</p>
        </div>
      ),
    },
    {
      key: 'party',
      header: 'Party',
      align: 'right',
      width: 'w-16',
      hideBelow: 'lg',
      mobile: 'meta',
      render: (row) => <span className="tnum text-ink">{row.participants.length || 1}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      width: 'w-32',
      mobile: 'meta',
      render: (row) => <BookingStatusBadge status={row.status} />,
    },
    {
      key: 'payment',
      header: 'Payment',
      width: 'w-32',
      hideBelow: 'md',
      render: (row) => <PaymentStatusBadge status={row.paymentStatus} />,
    },
    {
      key: 'waiver',
      header: 'Waiver',
      width: 'w-28',
      hideBelow: 'xl',
      render: (row) => <WaiverBadge status={row.waiverStatus} />,
    },
    {
      key: 'source',
      header: 'Source',
      width: 'w-28',
      hideBelow: 'xl',
      render: (row) => <SourceBadge source={row.source} />,
    },
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      sortable: true,
      width: 'w-28',
      mobile: 'trailing',
      render: (row) => (
        <div>
          <p className="tnum font-medium text-ink">{money(row.totals.grandTotal)}</p>
          {row.totals.balanceDue > 0 && (
            <p className="tnum text-xs text-critical">{money(row.totals.balanceDue)} due</p>
          )}
        </div>
      ),
    },
  ];

  const bulkAction = (label: string) => {
    toast.push({
      title: `${label} queued`,
      description: `${selected.length} bookings will be processed in the background.`,
      tone: 'positive',
    });
    setSelected([]);
  };

  const activeFilterCount =
    (status !== 'all' ? 1 : 0) + (productId !== 'all' ? 1 : 0) + (source !== 'all' ? 1 : 0) + (unpaidOnly ? 1 : 0);

  return (
    <>
      <Toolbar className="mb-3">
        <SearchInput
          value={search}
          onValueChange={setSearch}
          placeholder="Search by guest, email, reference or product…"
          className="sm:w-80"
        />
        <ChipFilter<RangeKey>
          value={range}
          onChange={setRange}
          options={[
            { value: 'all', label: 'All', count: rangeCounts.all },
            { value: 'today', label: 'Today', count: rangeCounts.today },
            { value: 'tomorrow', label: 'Tomorrow' },
            { value: 'next7', label: 'Next 7 days' },
            { value: 'upcoming', label: 'Upcoming', count: rangeCounts.upcoming },
            { value: 'past', label: 'Past', count: rangeCounts.past },
          ]}
          className="sm:flex-1"
        />
        <Button
          size="md"
          variant={activeFilterCount > 0 ? 'primary' : 'secondary'}
          onClick={() => setShowFilters((v) => !v)}
          className="shrink-0"
        >
          <Filter className="h-4 w-4" />
          Filters
          {activeFilterCount > 0 && (
            <span className="tnum ml-0.5 rounded-full bg-white/25 px-1.5 text-[11px]">{activeFilterCount}</span>
          )}
        </Button>
      </Toolbar>

      {showFilters && (
        <Card className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select
            aria-label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value as BookingStatus | 'all')}
            options={[
              { value: 'all', label: 'Any status' },
              ...(['confirmed', 'checked_in', 'in_progress', 'completed', 'no_show', 'cancelled', 'hold', 'pending'] as BookingStatus[]).map(
                (s) => ({ value: s, label: statusLabel(s) }),
              ),
            ]}
          />
          <Select
            aria-label="Product"
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            options={[
              { value: 'all', label: 'Any product' },
              ...products.map((p) => ({ value: p.id, label: p.name })),
            ]}
          />
          <Select
            aria-label="Source"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            options={[
              { value: 'all', label: 'Any source' },
              { value: 'online', label: 'Direct online' },
              { value: 'pos', label: 'Point of sale' },
              { value: 'ota', label: 'OTA / reseller' },
              { value: 'affiliate', label: 'Affiliate' },
              { value: 'phone', label: 'Phone' },
              { value: 'back_office', label: 'Back office' },
              { value: 'kiosk', label: 'Kiosk' },
            ]}
          />
          <div className="flex items-center gap-2">
            <Button
              variant={unpaidOnly ? 'primary' : 'secondary'}
              onClick={() => setUnpaidOnly((v) => !v)}
              className="flex-1"
            >
              Balance due only
            </Button>
            {activeFilterCount > 0 && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  setStatus('all');
                  setProductId('all');
                  setSource('all');
                  setUnpaidOnly(false);
                }}
                aria-label="Clear filters"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
        </Card>
      )}

      <Card flush>
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <p className="tnum text-xs text-ink-muted">
            {count(filtered.length)} {filtered.length === 1 ? 'booking' : 'bookings'}
            {filtered.length !== rows.length && ` of ${count(rows.length)}`}
          </p>
          <Button size="sm" variant="ghost" onClick={() => bulkAction('Export')}>
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
        </div>

        <DataTable
          rows={page}
          columns={columns}
          rowKey={(row) => row.id}
          onRowClick={(row) => setActiveId(row.id)}
          selectable
          selectedKeys={selected}
          onSelectionChange={setSelected}
          sort={sort}
          onSortChange={setSort}
          emptyTitle="No bookings match these filters"
          emptyDescription="Try widening the date range or clearing a filter."
        />

        <Pagination offset={offset} limit={limit} total={filtered.length} onChange={setOffset} />
      </Card>

      <BulkActionBar count={selected.length} onClear={() => setSelected([])}>
        <Button size="sm" variant="ghost" onClick={() => bulkAction('Message')}>
          <Mail className="h-3.5 w-3.5" />
          Message
        </Button>
        <Button size="sm" variant="ghost" onClick={() => bulkAction('Resource assignment')}>
          Assign resources
        </Button>
        <Button size="sm" variant="ghost" onClick={() => bulkAction('Export')}>
          Export
        </Button>
        <Button size="sm" variant="ghost" className="text-critical" onClick={() => bulkAction('Cancellation')}>
          Cancel
        </Button>
      </BulkActionBar>

      <BookingDrawer
        booking={active}
        onClose={() => setActiveId(null)}
        onOpenFull={(id) => router.push(`/bookings/${id}`)}
      />
    </>
  );
}
