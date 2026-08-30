# Data model

Full DDL: [`packages/data/src/schema.sql`](../packages/data/src/schema.sql).
TypeScript mirrors: `packages/core/src/domain/`.

Every business table carries `org_id` and is protected by row-level security.
Money is `bigint` minor units. Instants are `timestamptz`.

---

## Map

```
organizations
├── locations ──────────── location_closures
├── roles ──────────────── users
├── tax_rates
├── fees
├── policies
│
├── product_categories
│   └── products ────┬──── rate_plans
│                    ├──── product_add_ons ──── add_ons
│                    ├──── availability_rules ── sessions
│                    ├──── dynamic_pricing_configs ── price_recommendations
│                    ├──── waitlist_configs ──── waitlist_entries
│                    └──── channel_listings
│   pricing_schedules (many-to-many with products via product_ids[])
│
├── resource_types ─────── resources ──┬── resource_assignments
│                                      ├── maintenance_windows
│                                      └── damage_reports
│
├── customers ──────┬──── bookings
│                   ├──── store_credits ─┐
│                   ├──── gift_cards ────┼── credit_redemptions
│                   ├──── memberships    │
│                   ├──── reviews        │
│                   ├──── threads ─────── messages
│                   └──── saved_payment_methods
│   segments (declarative filters, no membership table)
│
├── bookings ───────┬──── booking_items ──┬── booking_lines
│                   │                     └── booking_add_ons
│                   ├──── participants ──── waiver_signatures
│                   ├──── booking_notes
│                   ├──── payments ───────┬── refunds
│                   │                     └── disputes
│                   └──── tips
│   carts (pre-booking; converts into a booking)
│
├── staff_members ──┬──── shifts
│                   └──── time_off_requests
│
├── waiver_templates ───── waiver_signatures
├── payouts
├── promo_codes, flash_sales, recovery_campaigns, affiliates, membership_plans
├── channels ───────┬──── channel_listings
│                   └──── sync_events
├── app_installs, api_keys, webhook_endpoints ── webhook_deliveries
├── agents ─────────┬──── agent_runs ──── agent_tasks
│                   └──── workflows ───── workflow_runs
├── message_templates ──── automations
├── notifications
└── audit_events
```

---

## Tenancy and configuration

### `organizations`
The tenant. Everything hangs off `org_id`.

Two columns do real work:
- `vertical` — `rentals`, `tours`, `activities`… Gates which modules are
  relevant (a Resources module makes no sense for a webinar business).
- `features` (jsonb) — per-tenant switches read directly by the module registry.
  `{"digital_workforce": true, "waitlists": true, …}`

### `locations`
Where gear lives and departures leave from. Resources, staff and availability
rules are all scoped to one, so archiving a location quietly removes sellable
capacity. `hours` is jsonb (weekday → open/close); `location_closures` handles
one-off and partial closures.

### `roles` / `users`
`roles.permissions` is a `text[]` of `module:action` strings. `*` and `module:*`
are wildcards. The registry checks membership — permissions are **data**, not
code branches.

### `tax_rates`
`rate_bps` (basis points, so 925 = 9.25%), `inclusive` (baked into the displayed
price, common in the EU/AU) and `applies_to` (`base`, `addons`, `fees`,
`deposits`). Inclusive rates are *reported* but not added again.

### `fees`
Four calculation modes: `flat`, `percent` (of the post-discount amount),
`per_participant`, `per_unit_per_day`. `payer` distinguishes fees the guest
sees added from ones the operator absorbs.

### `policies`
`cancellation_windows` and `reschedule_windows` are ordered jsonb arrays of
`{hours_before, refund_percent, fee, label}`. Evaluated **largest first** — the
first window you are still inside wins. `prefer_store_credit` flips refunds to
credit, which measurably improves retention.

---

## Catalog

### `products`
The single most important column is `booking_model`, because it branches every
downstream behaviour:

| Model | Sold as | Priced by | Example |
| --- | --- | --- | --- |
| `timeslot` | Fixed departures, shared capacity | Per head | Sunset Kayak Tour |
| `duration` | Guest picks start + length | Duration ladder | Beach Cruiser Bike |
| `open_checkin` | Any time within opening hours | Flat per unit | Beach Gear Day Pass |
| `multi_day` | Out one day, back another | Per day with discount | Weekly Surfboard Hire |

`capacity_model` (`per_participant` vs `per_unit`) decides whether capacity
counts heads or things off the rack.

`resource_requirements` (jsonb) declares what physically leaves the shop:

```json
[{ "resource_type_id": "rt_0005", "quantity_per": 1,
   "basis": "per_participant", "required": true }]
```

`security_deposit` (jsonb) carries `{amount, method, auto_release_hours}` —
`hold` authorizes without capturing.

### `rate_plans`
One sellable price line: "Adult", "Child", "Single Kayak", "Full Day".
`unit_type` is `person`, `unit` or `group`.

`duration_pricing` (jsonb) is the heart of rental economics:

```json
{
  "tiers": [
    { "minutes": 60,  "price": 1500, "label": "1 hour"  },
    { "minutes": 120, "price": 2500, "label": "2 hours" },
    { "minutes": 240, "price": 3500, "label": "4 hours" }
  ],
  "overage_increment_minutes": 30,
  "overage_price": 800,
  "daily_cap": 4500,
  "multi_day_discount_bps": 2000,
  "multi_day_discount_from_day": 3
}
```

Read as: first hour $15, two hours $25, four hours $35, then $8 per further half
hour, but never more than $45 in a day, and from day three of a multi-day hire
each day is 20% off. Implemented in `priceForDuration()`, covered by tests.

### `pricing_schedules`
Reusable rule templates attached to many products. Each rule constrains on date
range, weekday, time of day, lead time, remaining capacity and party size, then
applies an adjustment. Rules run in ascending `priority` and **stack** unless one
is `stackable: false`, which stops evaluation.

### `availability_rules` / `sessions`
Rules are the source of truth. `sessions` rows are materialized **lazily** —
only once a slot is booked, blocked, or has a capacity/price override. A season
of daily departures therefore costs nothing to store, and
`expandAvailability()` merges persisted rows over generated ones by
deterministic id.

`availability_blocks` removes capacity without a booking (dredging, a road
closure, a private hire).

---

## Resources

### `resource_types` / `resources`
A type is a pool of interchangeable things ("E-Bikes"); a resource is one
physical unit with its own code, condition and service history.
`turnaround_minutes` on the type is added to the end of every assignment so gear
gets its cleaning gap.

`tags` drive smart assignment — a booking needing `large_frame` will only ever
be offered units carrying that tag.

### `resource_assignments`
Binds a unit to a booking for a window. The `end_at` **already includes** the
turnaround buffer. The table carries a GiST exclusion constraint:

```sql
exclude using gist (
  resource_id with =,
  tstzrange(start_at, end_at) with &&
) where (status <> 'released')
```

The database itself refuses to double-book a physical unit. Application bugs
cannot cause an overbooking of gear.

---

## Bookings

### `bookings`
The transactional core. One booking can span several products and dates, so
scheduling lives on `booking_items`, not on the booking. `start_at` / `end_at`
are denormalized from the earliest and latest item for list and calendar queries.

`totals` is jsonb, recomputed by `computeTotals()` and never hand-edited:

```
listSubtotal → subtotal → addOnsTotal → discountTotal
→ feesTotal + feeBreakdown[] → taxTotal + taxBreakdown[]
→ tipTotal → protectionTotal → depositTotal
→ grandTotal → paidTotal → refundedTotal → balanceDue
```

`depositTotal` is reported but **excluded from `grandTotal`** — it is an
authorization, not a charge, and must never appear as revenue.

### `booking_items` → `booking_lines` / `booking_add_ons`
A line records both `list_unit_price` and `unit_price`, plus a
`price_adjustments` array naming every rule that moved it. That is what makes
the discount column in reports meaningful and lets the booking detail screen
explain a price months later.

### `participants`
Named people. Manifests, waivers and check-in key off these, not off the
booking.

### `carts`
In-flight checkouts. Once stale they become the input to abandoned-booking
recovery, which is why `recovery_touches` lives on the row.

---

## Waivers

`waiver_templates` are **versioned**; `waiver_signatures` record
`template_version`, `ip_address`, `user_agent` and `signed_at`. Signatures are
append-only — they are legal records. Editing a live template creates the next
version for future signers rather than rewriting what someone already signed.

---

## Payments

### `payments`
Both charges and authorizations. `intent` distinguishes them:

| intent | Meaning | Counts as revenue |
| --- | --- | --- |
| `sale` | Captured immediately | Yes |
| `authorization` | Held, not captured | No |
| `deposit_hold` | Refundable security hold | **No** |
| `capture` | Later capture of an authorization | Yes |

A partial index finds holds due for release:

```sql
create index payments_deposit_release_idx on payments (releases_at)
  where intent = 'deposit_hold' and released_at is null;
```

### `payouts`
Settlement with a full reconciliation: gross − refunds − processor fees −
chargebacks = net. Tips are called out separately because they pass through to
staff and are not the operator's money.

### `store_credits` / `gift_cards` / `credit_redemptions`
Outstanding liability. A `check (num_nonnulls(store_credit_id, gift_card_id) = 1)`
constraint keeps a redemption attached to exactly one instrument.

---

## Growth

- **`promo_codes`** — code-gated discounts with travel/redeem windows, caps and
  source restrictions.
- **`flash_sales`** — no code required; the price is simply lower for the
  window, with an `inventory_cap` that stops the sale price when hit.
- **`recovery_campaigns`** — the abandoned-booking ladder. `touches` is an
  ordered jsonb array; the incentive is held until the last step so guests who
  would have converted anyway are never discounted.
- **`waitlist_entries`** — a partial index on `(session_id, position) where
  status = 'waiting'` makes "who is next" a single index scan.
- **`affiliates`** — referral partners with commission specs and a `ref_code`.
- **`membership_plans` / `memberships`** — recurring passes; `benefit_usage`
  jsonb tracks allowance consumption per period.

---

## Dynamic pricing

`dynamic_pricing_configs` stores the **guard rails**, not a model:

```
floor_bps / ceiling_bps    hard band as a % of list price
aggressiveness             0–1, how far inside the band to move
signals                    per-signal enable + weight
freeze_within_hours        no changes this close to departure
round_to_cents             output rounding
auto_apply                 execute, or require a human click
check (ceiling_bps > floor_bps)
```

`price_recommendations.drivers` is the explanation: each entry is
`{kind, label, contribution_bps, detail}`, and the contributions sum to the
movement. Two invariants are enforced in code and covered by tests: the
recommendation never leaves the band, and every basis point is attributed.

---

## Connectivity

- **`channels`** — one row per OTA. `protocol` (`octo` / `native_api` / `ical`)
  matters: OCTO supports real-time availability, iCal does not, which limits how
  much capacity you can safely allocate.
- **`channel_listings`** — the bridge between your product id and the OTA's.
  Getting this wrong is the most common cause of a connected-channel
  overbooking.
- **`sync_events`** — the heartbeat. If availability pushes stop, you keep
  selling inventory you no longer have.
- **`api_keys`** — `prefix` in the clear, `secret_hash` hashed. The full value
  is shown exactly once.
- **`webhook_endpoints` / `webhook_deliveries`** — health per endpoint.

---

## Digital workforce

`agents` carry `autonomy` (`suggest` / `approve` / `auto`) and `guardrails`
jsonb:

```json
{
  "max_monetary_impact": 50000,
  "max_actions_per_run": 30,
  "denied_entities": ["bookings", "refunds"],
  "approval_threshold_records": 10,
  "active_hours": { "start": "06:00", "end": "22:00" }
}
```

`agent_runs.steps` stores the full reasoning and tool-call trace; `agent_tasks`
are individually approvable proposals carrying `proposed_change` jsonb — the
exact diff a human approves. Guard rails bind regardless of autonomy level.

---

## Reporting views

```sql
v_booking_revenue      per booking, both booked and travel date, net of refunds
v_session_utilization  capacity vs booked per product per day
v_resource_utilization assignments and hours-out per physical unit
```

`v_booking_revenue` deliberately excludes `pending` and `hold` bookings and
computes net as `subtotal + addons − discounts − refunds`, matching
`summarizeRevenue()` in `@peek/core` exactly.
