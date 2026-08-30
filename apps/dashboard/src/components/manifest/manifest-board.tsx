'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, ChevronLeft, ChevronRight, Package, QrCode, Users } from 'lucide-react';
import { formatDate, formatTime } from '@peek/core';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  ChipFilter,
  EmptyState,
  Modal,
  Progress,
  SearchInput,
  useToast,
  cn,
} from '@peek/ui';
import { utilizationTone } from '@/components/common/status';
import { count, money } from '@/lib/format';

export interface ManifestParticipant {
  id: string;
  name: string;
  type: string;
  checkedIn: boolean;
  waiverSigned: boolean;
}

export interface ManifestBooking {
  id: string;
  code: string;
  customerName: string;
  customerPhone?: string;
  status: string;
  partySize: number;
  balanceDue: number;
  waiverStatus: string;
  notes: string[];
  resourceCodes: string[];
  participants: ManifestParticipant[];
}

export interface ManifestDeparture {
  key: string;
  productName: string;
  startAt: string;
  endAt: string;
  locationName: string;
  capacity: number;
  participants: number;
  checkedIn: number;
  waiversOutstanding: number;
  staffNames: string[];
  bookings: ManifestBooking[];
}

type FilterKey = 'all' | 'not_checked_in' | 'waivers_due' | 'balance_due';

/**
 * The run-sheet.
 *
 * This is the screen a guide holds on a phone at the meeting point, so it is
 * designed mobile-first: big touch targets, one departure expanded at a time,
 * and the three things that block a handover (waiver, balance, gear) visible
 * without opening anything.
 */
export function ManifestBoard({
  date,
  departures,
}: {
  date: string;
  departures: ManifestDeparture[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [search, setSearch] = React.useState('');
  const [filter, setFilter] = React.useState<FilterKey>('all');
  const [expanded, setExpanded] = React.useState<string[]>(departures.slice(0, 2).map((d) => d.key));
  const [checkedIn, setCheckedIn] = React.useState<Record<string, boolean>>({});
  const [scanOpen, setScanOpen] = React.useState(false);

  const today = new Date().toISOString().slice(0, 10);

  const isCheckedIn = (booking: ManifestBooking) =>
    checkedIn[booking.id] ?? ['checked_in', 'in_progress', 'completed'].includes(booking.status);

  const matches = (booking: ManifestBooking) => {
    const q = search.toLowerCase().trim();
    if (q && !`${booking.customerName} ${booking.code}`.toLowerCase().includes(q)) return false;
    switch (filter) {
      case 'not_checked_in': return !isCheckedIn(booking);
      case 'waivers_due': return booking.waiverStatus === 'pending' || booking.waiverStatus === 'partial';
      case 'balance_due': return booking.balanceDue > 0;
      default: return true;
    }
  };

  const visible = departures
    .map((departure) => ({ ...departure, bookings: departure.bookings.filter(matches) }))
    .filter((departure) => departure.bookings.length > 0 || (!search && filter === 'all'));

  const totals = departures.reduce(
    (acc, departure) => {
      acc.guests += departure.participants;
      acc.checkedIn += departure.bookings.filter(isCheckedIn).reduce((s, b) => s + b.partySize, 0);
      acc.waivers += departure.waiversOutstanding;
      acc.balance += departure.bookings.reduce((s, b) => s + b.balanceDue, 0);
      return acc;
    },
    { guests: 0, checkedIn: 0, waivers: 0, balance: 0 },
  );

  const shiftDate = (direction: -1 | 1) => {
    const d = new Date(`${date}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + direction);
    router.push(`/manifest?date=${d.toISOString().slice(0, 10)}`);
  };

  const toggleCheckIn = (booking: ManifestBooking) => {
    const next = !isCheckedIn(booking);
    setCheckedIn((current) => ({ ...current, [booking.id]: next }));
    toast.push({
      title: next ? `${booking.customerName} checked in` : 'Check-in undone',
      description: next && booking.balanceDue > 0 ? `${money(booking.balanceDue)} still outstanding.` : undefined,
      tone: next && booking.balanceDue > 0 ? 'critical' : 'positive',
    });
  };

  return (
    <>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex items-center gap-1.5">
          <Button size="icon" variant="secondary" onClick={() => shiftDate(-1)} aria-label="Previous day">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button size="icon" variant="secondary" onClick={() => shiftDate(1)} aria-label="Next day">
            <ChevronRight className="h-4 w-4" />
          </Button>
          {date !== today && (
            <Button variant="secondary" onClick={() => router.push('/manifest')}>
              Today
            </Button>
          )}
          <p className="ml-2 text-sm font-semibold text-ink">{formatDate(date)}</p>
        </div>

        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
          <SearchInput value={search} onValueChange={setSearch} placeholder="Find a guest…" className="sm:w-64" />
          <Button variant="primary" onClick={() => setScanOpen(true)}>
            <QrCode className="h-4 w-4" />
            Scan
          </Button>
        </div>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <SummaryTile label="Guests" value={count(totals.guests)} />
        <SummaryTile label="Checked in" value={`${count(totals.checkedIn)} / ${count(totals.guests)}`} />
        <SummaryTile label="Waivers due" value={count(totals.waivers)} tone={totals.waivers > 0 ? 'caution' : undefined} />
        <SummaryTile label="Balance due" value={money(totals.balance, { compactWhole: true })} tone={totals.balance > 0 ? 'critical' : undefined} />
      </div>

      <ChipFilter<FilterKey>
        value={filter}
        onChange={setFilter}
        className="mb-3"
        options={[
          { value: 'all', label: 'All' },
          { value: 'not_checked_in', label: 'Not checked in' },
          { value: 'waivers_due', label: 'Waivers due', count: totals.waivers },
          { value: 'balance_due', label: 'Balance due' },
        ]}
      />

      {visible.length === 0 ? (
        <Card flush>
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="Nothing on the sheet"
            description="No departures match this day and filter."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {visible.map((departure) => {
            const open = expanded.includes(departure.key);
            const fill = departure.capacity > 0 ? departure.participants / departure.capacity : 0;
            const departureCheckedIn = departure.bookings.filter(isCheckedIn).length;

            return (
              <Card key={departure.key} flush>
                <button
                  type="button"
                  onClick={() =>
                    setExpanded((current) =>
                      current.includes(departure.key)
                        ? current.filter((k) => k !== departure.key)
                        : [...current, departure.key],
                    )
                  }
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-sunken/50 sm:px-5"
                >
                  <div className="tnum w-16 shrink-0">
                    <p className="text-base font-semibold text-ink">{formatTime(departure.startAt)}</p>
                    <p className="text-[11px] text-ink-subtle">{formatTime(departure.endAt)}</p>
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">{departure.productName}</p>
                    <p className="truncate text-xs text-ink-muted">
                      {departure.locationName}
                      {departure.staffNames.length > 0 && ` · ${departure.staffNames.join(', ')}`}
                    </p>
                  </div>

                  <div className="hidden w-28 shrink-0 sm:block">
                    <Progress value={fill} tone={utilizationTone(fill)} />
                    <p className="tnum mt-1 text-right text-[10px] text-ink-subtle">
                      {departure.participants}/{departure.capacity} guests
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Badge tone={departureCheckedIn === departure.bookings.length ? 'positive' : 'neutral'}>
                      {departureCheckedIn}/{departure.bookings.length} in
                    </Badge>
                    <ChevronDown className={cn('h-4 w-4 text-ink-subtle transition-transform', open && 'rotate-180')} />
                  </div>
                </button>

                {open && (
                  <div className="border-t border-line">
                    {departure.waiversOutstanding > 0 && (
                      <div className="px-4 pt-3 sm:px-5">
                        <Alert tone="caution" title={`${departure.waiversOutstanding} waivers still unsigned`}>
                          Send the signing link before handover, or have them sign on a staff device.
                        </Alert>
                      </div>
                    )}

                    <ul className="divide-y divide-line">
                      {departure.bookings.map((booking) => {
                        const inNow = isCheckedIn(booking);
                        return (
                          <li key={booking.id} className="px-4 py-3 sm:px-5">
                            <div className="flex items-start gap-3">
                              <Avatar name={booking.customerName} size="sm" />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => router.push(`/bookings/${booking.id}`)}
                                    className="truncate text-sm font-medium text-ink hover:underline"
                                  >
                                    {booking.customerName}
                                  </button>
                                  <span className="tnum text-xs text-ink-subtle">{booking.code}</span>
                                  <Badge tone="neutral" size="sm">
                                    {booking.partySize} {booking.partySize === 1 ? 'guest' : 'guests'}
                                  </Badge>
                                  {booking.waiverStatus !== 'complete' && booking.waiverStatus !== 'not_required' && (
                                    <Badge tone="critical" size="sm">Waiver due</Badge>
                                  )}
                                  {booking.balanceDue > 0 && (
                                    <Badge tone="critical" size="sm">{money(booking.balanceDue)} due</Badge>
                                  )}
                                </div>

                                {booking.resourceCodes.length > 0 && (
                                  <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
                                    <Package className="h-3 w-3" />
                                    {booking.resourceCodes.join(', ')}
                                  </p>
                                )}

                                {booking.notes.map((note, index) => (
                                  <p key={index} className="mt-1 rounded-md bg-caution/10 px-2 py-1 text-xs text-caution">
                                    {note}
                                  </p>
                                ))}
                              </div>

                              <Button
                                size="sm"
                                variant={inNow ? 'secondary' : 'primary'}
                                onClick={() => toggleCheckIn(booking)}
                                className="shrink-0"
                              >
                                {inNow ? 'Checked in' : 'Check in'}
                              </Button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        title="Scan a booking QR code"
        description="Point the camera at the code in the guest's confirmation email or wallet pass."
        footer={<Button variant="secondary" onClick={() => setScanOpen(false)}>Close</Button>}
      >
        <div className="flex aspect-square w-full items-center justify-center rounded-xl border-2 border-dashed border-line-strong bg-surface-sunken">
          <div className="text-center">
            <QrCode className="mx-auto mb-2 h-10 w-10 text-ink-subtle" />
            <p className="text-sm text-ink-muted">Camera preview</p>
            <p className="mt-1 text-xs text-ink-subtle">
              The iOS and Android apps also scan offline and sync when back in range.
            </p>
          </div>
        </div>
      </Modal>
    </>
  );
}

function SummaryTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'caution' | 'critical';
}) {
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2.5">
      <p className="text-[11px] text-ink-muted">{label}</p>
      <p
        className={cn(
          'tnum mt-0.5 text-lg font-semibold',
          tone === 'critical' ? 'text-critical' : tone === 'caution' ? 'text-caution' : 'text-ink',
        )}
      >
        {value}
      </p>
    </div>
  );
}
