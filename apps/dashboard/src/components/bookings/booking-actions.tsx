'use client';

import * as React from 'react';
import { ChevronDown } from 'lucide-react';
import type { ActionAvailability, BookingAction } from '@peek/core';
import { Button, DropdownMenu, useToast } from '@peek/ui';

const LABELS: Record<BookingAction, string> = {
  check_in: 'Check in',
  undo_check_in: 'Undo check-in',
  start: 'Mark as out',
  complete: 'Complete',
  cancel: 'Cancel booking',
  reschedule: 'Reschedule',
  mark_no_show: 'Mark no-show',
  refund: 'Refund',
  charge_balance: 'Charge balance',
  issue_store_credit: 'Issue store credit',
  resend_confirmation: 'Resend confirmation',
  request_waiver: 'Request waiver',
  assign_resources: 'Assign resources',
  release_deposit: 'Release deposit',
  charge_deposit: 'Charge deposit',
  add_note: 'Add note',
  message_guest: 'Message guest',
  request_tip: 'Request a tip',
};

/** Actions that get their own button rather than hiding in the overflow menu. */
const PROMOTED: BookingAction[] = ['check_in', 'complete', 'charge_balance'];

/**
 * Action bar for the booking detail page.
 *
 * The set and the enabled/disabled state come from the lifecycle engine, so
 * this component never has to know what a "no-show" is allowed to do next.
 */
export function BookingActions({
  bookingId,
  bookingCode,
  actions,
}: {
  bookingId: string;
  bookingCode: string;
  actions: ActionAvailability[];
}) {
  const toast = useToast();

  const run = (action: BookingAction) => {
    toast.push({
      title: LABELS[action],
      description: `Applied to ${bookingCode}.`,
      tone: action === 'cancel' ? 'critical' : 'positive',
    });
  };

  const promoted = actions.filter((a) => PROMOTED.includes(a.action) && a.enabled).slice(0, 2);
  const rest = actions.filter((a) => !promoted.some((p) => p.action === a.action));

  return (
    <>
      <Button variant="secondary" onClick={() => run('message_guest')}>
        Message guest
      </Button>
      {promoted.map((action) => (
        <Button key={action.action} variant="primary" onClick={() => run(action.action)}>
          {LABELS[action.action]}
        </Button>
      ))}
      <DropdownMenu
        trigger={
          <Button variant="secondary">
            More
            <ChevronDown className="h-4 w-4" />
          </Button>
        }
        items={rest.map((action) => ({
          key: action.action,
          label: LABELS[action.action],
          disabled: !action.enabled,
          disabledReason: action.reason,
          destructive: action.destructive,
          onSelect: () => run(action.action),
        }))}
      />
    </>
  );
}
