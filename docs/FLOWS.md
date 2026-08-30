# End-to-end flows

How the pieces actually connect, from a guest tapping "book" to money landing in
the bank.

---

## 1. Booking flow (guest, online)

```
Guest lands on the widget
        │
        ▼
GET /api/products                       catalog + rate plans + add-ons
        │
        ▼
GET /api/availability?productId=&from=&to=
        │  expandAvailability() walks availability_rules for the range,
        │  merges persisted sessions over generated slots by deterministic id,
        │  and reports remaining = capacity − booked − held
        ▼
Guest picks a slot, a duration and quantities
        │
        ▼
POST /api/pricing/quote
        │  for each line: resolvePrice(plan, product, schedules, ctx)
        │    1. base price, or priceForDuration() for rentals
        │    2. pricing-schedule rules, ascending priority,
        │       stopping on a non-stackable one
        │    3. dynamic-pricing delta, if any
        │  then computeTotals():
        │    subtotal → add-ons → discounts → fees → tax
        │    → protection → tip
        │  (security deposit reported separately, never in the total)
        ▼
Cart created                            carts row, holdExpiresAt set,
        │                               attribution captured from UTMs
        ▼
Checkout
        ├─ payment intent: sale         payments (intent = 'sale')
        └─ deposit hold, if the product requires one
                                        payments (intent = 'deposit_hold',
                                                  releases_at set)
        ▼
Booking confirmed
        ├─ bookings + booking_items + booking_lines + booking_add_ons
        ├─ participants
        ├─ sessions.booked incremented (row materialized if it did not exist)
        ├─ resource_assignments — planAssignment() picks concrete units
        ├─ cart marked converted
        └─ events: booking.created, payment.succeeded
        ▼
Automations fire
        ├─ confirmation email                       (offset 0)
        ├─ waiver request                           (−36h, if outstanding)
        ├─ pre-arrival details                      (−72h, guided products)
        ├─ reminder email                           (−24h)
        └─ reminder SMS                             (−2h)
```

**Where capacity is actually enforced:** `effectiveCapacity()` takes the lesser
of the declared seat count and what the required resource pools can supply. A
tour with 12 seats but 8 kayaks can only sell 8.

---

## 2. Walk-up sale (POS)

```
Staff taps a product
        │  availability for today is already on the client
        ▼
Taps duration and quantities
        │  resolvePrice() + computeTotals() run IN THE BROWSER
        │  → the total updates on every tap, no round trip
        ▼
Optional add-ons and tip preset
        ▼
Payment: Tap to Pay / reader / manual card / cash
        │  deposit hold authorized on the same card if required
        ▼
Booking created (source = 'pos')
        ├─ gear assigned from the pool
        ├─ receipt emailed
        └─ waiver link texted
```

This is why `@peek/core` has no dependencies: the same functions the server uses
to price a booking run client-side at the counter.

---

## 3. Check-in and handover

```
Guest arrives
        │
        ▼
/manifest — departure expanded
        │  each booking shows the three blockers:
        │    · waiver state
        │    · outstanding balance
        │    · assigned gear codes
        ▼
Staff taps "Check in"          (or scans the QR from the confirmation)
        ├─ booking.status: confirmed → checked_in
        ├─ participants.checked_in = true
        └─ resource_assignments.status: reserved → checked_out
        ▼
Trip runs                       status → in_progress
        ▼
Gear returned
        ├─ resource_assignments.status → returned, return_condition recorded
        ├─ booking.status → completed
        └─ damage_reports created if anything came back broken
        ▼
Post-trip
        ├─ deposit hold auto-voided (or captured against damage)
        ├─ review request           (+3h)
        └─ tip request              (+30m, guided products)
```

---

## 4. Cancellation

```
Cancel requested (guest or staff)
        │
        ▼
GET /api/bookings/{id}/cancellation-quote
        │
        ▼
quoteCancellation(booking, policy, now, { reason })
        │
        ├─ Operator fault?  weather · equipment · too few participants
        │       → 100% refund, no fee, regardless of timing
        │
        ├─ Peek Protect purchased?
        │       → guest refunded in full, operator keeps the revenue
        │
        └─ Otherwise: match the cancellation window
                windows sorted by hours_before DESC,
                first one still inside wins
                → refund = paid × refund_percent − window fee
                → issued as store credit if the policy prefers it
        ▼
Preview shown to the operator, who confirms
        ▼
Executed
        ├─ booking.status → cancelled, cancellation jsonb written
        ├─ refunds row, or a store_credits row
        ├─ sessions.booked decremented → capacity frees up
        ├─ resource_assignments released
        └─ event: booking.cancelled
        ▼
Waitlist agent wakes
        │  entries for that session, status = waiting, ordered by position
        ▼
Offers the first batchSize entries          status → offered
        │  offer window = waitlistConfig.offerWindowMinutes
        ▼
Claimed → converted, or expires → next wave
        │  stops entirely inside 3 hours of departure
```

The same function produces the preview and performs the cancellation, which is
what keeps the quote honest.

---

## 5. Abandoned booking recovery

```
Cart goes quiet for abandonAfterMinutes (default 30)
        │
        ▼
cart.status → abandoned, abandoned_at set
        │
        ▼
Recovery ladder, matched by product
        │
        ├─ Touch 1  +1h    email   no incentive
        ├─ Touch 2  +24h   SMS     no incentive
        └─ Touch 3  +72h   email   15% off, capped
        │
        │  each touch records sent/opened/clicked on the cart
        │  ladder stops stopWithinHoursOfStart before departure
        ▼
Guest returns → cart converts
        └─ cart.converted_booking_id set, campaign stats updated
```

**The incentive is deliberately last.** Steps one and two carry no discount, so
guests who would have converted anyway are never handed a reason to pay less.

---

## 6. Dynamic pricing

```
Schedule fires (every 4 hours)
        │
        ▼
For each upcoming session on a dynamic-pricing product:
        │
        ├─ Freeze check      inside freezeWithinHours? → skip entirely
        │
        ├─ Score each enabled signal to −1…1
        │     remaining_capacity   scarcity as the session fills
        │     demand_pace          vs the historical booking curve
        │     lead_time            discounts perishable last-minute inventory
        │     weather              bluebird up, washout down
        │     local_events         concerts, conferences, holidays
        │     historical_demand    your own seasonality
        │     day_of_week          weekend premium, midweek softness
        │     competitor_rate      keeps you in a sensible band
        │
        ├─ contribution = score × signalMax × normalizedWeight × aggressiveness
        │
        ├─ raw = listPrice × (1 + Σcontributions / 10000)
        ├─ CLAMP to [floor_bps, ceiling_bps] × listPrice      ← hard invariant
        └─ round to roundToCents
        ▼
Recommendation written with per-driver attribution
        │
        ├─ autoApply = true  → applied immediately
        └─ autoApply = false → queued for /pricing/recommendations
```

Two invariants, both covered by tests: the output never leaves the operator's
band however extreme the signals, and every basis point of movement is
attributed to a named driver with human-readable detail.

---

## 7. Channel sync (OCTO)

```
Availability changes — a booking, a cancellation, a block
        │
        ▼
For each connected channel with the product listed:
        │
        ├─ Compute the channel's slice
        │     capacity × allocationPercent
        │     price × (1 + rateUpliftBps / 10000)
        │     hide anything inside cutoffHours
        │
        └─ Push (realtime for OCTO, on the interval otherwise)
        ▼
sync_events row written: direction, kind, records, duration, status

OTA books:
        │
        ▼
POST /octo/bookings                 → hold created
POST /octo/bookings/{uuid}/confirm  → booking confirmed
        │
        ├─ booking.source = 'ota', channel_id set, external_ref stored
        ├─ commission accrued at channels.commission_bps
        └─ appears on the manifest exactly like a direct booking
```

The sync log leads with failures because a stalled availability push means you
are still selling inventory you no longer have.

---

## 8. Digital workforce

```
Trigger fires — schedule, event, threshold or manual
        │
        ▼
Agent run starts                    agent_runs row, status = running
        │
        ├─ Every step recorded: thought · tool_call · tool_result
        │                       · decision · error
        │
        ├─ Tool calls checked against allowedTools — anything else is refused
        │
        └─ Guard rails checked before each action:
              maxMonetaryImpact         → over? hold for approval
              maxActionsPerRun          → stop
              deniedEntities            → refuse
              approvalThresholdRecords  → hold for approval
              activeHours               → defer
        ▼
Actions produced                    agent_tasks rows
        │
        ├─ autonomy = 'auto'     → executed (inside guard rails)
        ├─ autonomy = 'approve'  → status 'proposed', queued
        └─ autonomy = 'suggest'  → status 'proposed', queued
        ▼
/workforce/approvals
        │  each proposal shows the exact diff it would apply
        ▼
Human approves or rejects           decided_by_user_id + decided_at recorded
        ▼
Executed, and written to audit_events with actor_type = 'agent'
```

Guard rails bind **regardless of autonomy level**. An agent set to `auto` still
cannot exceed its monetary cap or touch a denied entity.

---

## 9. Settlement

```
Payments accumulate through the week
        │
        ▼
Payout period closes
        │
        ├─ gross_sales      sum of captured sales
        ├─ − refunds
        ├─ − processor_fees
        ├─ − chargebacks
        ├─ tips             tracked separately, passes through to staff
        └─ = net
        ▼
payouts row: pending → in_transit → paid
        │
        ▼
QuickBooks/Xero integration posts a daily summarized sales receipt
and reconciles each payout against the bank deposit
```

Deposit authorizations never appear in a payout, because they were never
captured.
