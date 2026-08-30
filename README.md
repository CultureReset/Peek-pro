# Peek-style Operator Platform

A from-scratch, modular replica of the platform a **rental, tour or activity
business** runs on — all four surfaces of it:

- the **operator dashboard** — bookings, gear, staff, money, guests,
  distribution and AI agents
- the **guest storefront** — booking flow, customer portal, waiver signing and
  gift cards
- the **partner portal** — what a hotel or concierge desk sees: their bookings,
  their commission, their links
- **kiosk mode** — unattended self-serve check-in on a counter terminal
- and a **marketing site** describing the platform itself

They share one process and one repository, so a booking taken in the storefront
appears on the operator's manifest immediately, with the seats decremented and
the physical gear reserved. No sync, no queue, no eventual consistency.

It ships with a complete, internally consistent demo tenant: *Bayside Board &
Bike*, a three-location coastal rental company with ~1,400 bookings across a
225-day window, 333 tracked physical units, 220 guests and live pricing
recommendations. Every number on every screen is computed by the same engines
the API uses — nothing is hand-written into a fixture.

---

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000
```

```bash
npm test           # 245 unit tests over the engines, the write path and the registry
npm run build      # production build (76 routes)
npm run typecheck  # all four packages
```

No database, no API keys, no external services. The dataset is generated
deterministically at boot from a seeded PRNG, so every run produces the same
tenant.

---

## What is in here

```
packages/core     Domain layer — types, engines, module registry. No React, no I/O.
packages/data     Postgres schema, deterministic seed generator, repository layer.
packages/ui       Design system — primitives, data table, overlays, SVG charts.
apps/dashboard    Next.js 15: four surfaces — operator, guest, partner, kiosk.
docs/             Architecture, data model, module map, end-to-end flows.
```

The dependency direction is strictly one way:

```
apps/dashboard  →  @peek/ui  →  @peek/core
       │                            ↑
       └────────  @peek/data  ──────┘
```

`@peek/core` knows nothing about React, the database or the network, which is
what lets the *same* pricing and availability code run in the server component,
in the browser at the point of sale, and in the test suite.

---

## The guest storefront

| Route | What it does |
| --- | --- |
| `/book` | Browse what is for sale, with honest live availability per card |
| `/book/[slug]` | Five-step flow: day → time → guests → extras → pay, **re-pricing in the browser on every tap** through the same engine the server uses |
| `/booked/[code]` | Confirmation, meeting point, what to bring, waiver prompt |
| `/portal` · `/portal/[code]` | Self-service: reschedule against the policy, cancel with the refund shown *before* committing, buy extras, tip the guide |
| `/sign/[code]` | Waiver signing with a real signature pad — pointer strokes serialised to SVG, one guest after another on the same device |
| `/gift-cards` | Buy a gift card, with scheduled delivery so it arrives on the day it should |

Try it end to end: book something at `/book`, then open `/bookings` in the
operator dashboard and watch it appear — with the seats gone from `/calendar`
and specific bikes reserved on `/resources/assignments`.

## The partner portal

| Route | What it does |
| --- | --- |
| `/partner` | Sign in with a referral code — the credential a concierge desk will actually keep |
| `/partner/[code]` | Their bookings, commission split into payable and still-to-travel, tracking links and a printable QR |

Commission is computed by the same engine the operator's Affiliate Hub reads, so
the two screens cannot drift. When they disagree, the partner is the one who
notices.

## Kiosk mode

| Route | What it does |
| --- | --- |
| `/kiosk` | Look up by booking code or surname, scoped to today's departures only |
| `/kiosk/[code]` | Sign outstanding waivers, settle a balance, add extras, check in |

Nobody is signed in and it is physically public, so it shows one booking at a
time, only for today, and clears itself between guests. The waiver rule is
deliberately stricter than the operator's own check-in, and both guards live in
the API rather than the UI.

## The marketing site

`/platform`, `/platform/pricing` and `/9` — the public front door, including the
version 9 release page. The module counts and the plan comparison table are read
from the registry rather than written by hand, so the copy cannot promise
something the product does not actually unlock.

## The 24 operator modules

| Group | Modules |
| --- | --- |
| **Operate** | Dashboard · Bookings · Calendar · Manifest · Point of Sale · Resources · Staff |
| **Sell** | Products · Availability · Pricing · Customers · Waivers · Payments |
| **Grow** | Marketing · Waitlists · Affiliate Hub · Memberships · Communications |
| **Connect** | Channels · App Store · Digital Workforce · Developer Hub |
| **Analyze** | Reports |
| **Configure** | Settings |

Each has its own sub-navigation, and several have detail routes
(`/bookings/[id]`, `/customers/[id]`, `/catalog/[id]`).

---

## Why it is modular

Navigation, routing guards, the command palette, module tabs and the mobile
overflow sheet all read one list: the **module registry** in
`packages/core/src/modules/registry.ts`.

A module declares what it needs:

```ts
{
  key: 'workforce',
  label: 'Digital Workforce',
  href: '/workforce',
  group: 'connect',
  permission: 'workforce:view',
  requiredFeatures: ['digital_workforce'],
  minPlan: 'pro',
  verticals: [],           // empty = every vertical
  tabs: [ /* … */ ],
}
```

Four independent gates decide whether anyone sees it — **plan tier**, **feature
flag**, **vertical** and **role permission**. Flip any one and the module
disappears from the sidebar, the palette, the mobile sheet and the tab bar at
once, because there is no second list to keep in sync.

You can watch this happen: **Settings → Users & roles** has a role switcher.
Switch to *Guide* and the sidebar collapses from 24 modules to 4.
**Settings → Modules** shows the whole registry with the exact reason each
locked module is locked.

---

## Things worth opening first

| Screen | Why |
| --- | --- |
| `/` | KPI deltas, "needs a decision" queue, today's departures |
| `/pos` | Live re-pricing — every duration and quantity tap runs the real pricing engine in the browser |
| `/manifest` | The mobile-first run-sheet a guide holds at the meeting point |
| `/pricing/recommendations` | AI price suggestions with a per-signal "why this price?" breakdown |
| `/workforce/approvals` | Agent proposals with the exact diff they would apply |
| `/settings/modules` | The registry itself, rendered |
| `/reports/pacing` | Booking-curve pacing against the comparable period |

On a phone the shell switches to a bottom tab bar plus a "More" sheet, tables
re-project into stacked cards, and drawers slide up from the bottom instead of
in from the right — same components, one set of column definitions.

---

## The engines

Everything that decides money or capacity lives in `packages/core/src/engines`
as pure functions:

| Engine | Answers |
| --- | --- |
| `pricing.ts` | What does this cost? Duration ladders, daily caps, multi-day discounts, stacked seasonal rules |
| `availability.ts` | What can be sold, when, and how much is left? Expands recurring rules into slots |
| `totals.ts` | What does the guest owe? Subtotal → add-ons → discounts → fees → tax → protection → tip |
| `booking-lifecycle.ts` | What can happen next? State machine, cancellation and reschedule quoting |
| `assignment.ts` | Which physical unit and which guide? Tag matching, wear levelling, shortfall reporting |
| `dynamic-pricing.ts` | What should this cost? Bounded, explainable demand pricing |
| `analytics.ts` | How are we doing? Revenue, mix, utilization, pacing, funnels |

They are covered by 245 tests (`npm test`) — including the guard-rail invariants
that dynamic pricing can never leave its band and a deposit can never leak into
revenue.

## The write path

`packages/data/src/mutations.ts` is where the system changes. Each mutation runs
the same engines the read path does, then keeps every derived thing consistent:

| Mutation | Also updates |
| --- | --- |
| `createBooking` | session counts, resource assignments, customer roll-up, payments, deposit hold, promo redemptions, audit, notification |
| `cancelBooking` | refund *or* store credit per policy, released seats, released gear, payment state, waitlist signal |
| `rescheduleBooking` | re-runs assignment against the new window, moves seats, records history, charges the policy's fee |
| `checkInBooking` / `completeBooking` | participant state, gear checked out → returned, deposit hold released (or retained on damage) |
| `addAddOnToBooking` | re-prices the whole booking, charges the difference, flags the line as an upsell |
| `signWaiver` | advances the booking's waiver status, captures template version, IP and user agent |
| `purchaseGiftCard` / `redeemGiftCard` | issues a card as a liability rather than revenue, and debits it only after the booking exists |
| `runAgent` / `executeApprovedTask` | observes, plans, checks guard rails, then executes or files a proposal |
| `runWorkflow` / `dispatchEvent` | walks the graph, follows the branch a condition took, records the trace |
| the config editors | products, rate plans, add-ons, availability, policies, taxes, fees, pricing schedules |
| `addTip` · `joinWaitlist` · `releaseDepositHold` · `applyPriceRecommendation` · `decideAgentTask` | the obvious derived state, plus the audit trail |

Every one returns a `MutationResult` with field-level errors rather than
throwing, so a form can render exactly what went wrong.

Capacity is checked **server-side on every write**. The browser prices fast; it
is never trusted. If someone takes the last two seats while a guest is typing
their email, the checkout returns `409 No longer available` and the flow sends
them back to pick another time.

---

## API

Route handlers under `apps/dashboard/src/app/api` expose the same repository the
UI reads:

```
GET  /api/products                            catalog with rate plans and add-ons
GET  /api/availability?from=&to=&productId=   expanded bookable slots
POST /api/pricing/quote                       full price breakdown, per-rule
GET  /api/bookings                            filtered booking list
GET  /api/bookings/{id}                       full record + currently legal actions
GET  /api/bookings/{id}/cancellation-quote    refund preview before committing
GET  /api/customers                           guests with consent flags
GET  /api/reports/summary                     everything the Reports overview renders
GET  /api/octo/products                       OCTO supplier endpoint for OTAs
GET  /api/search?q=                           cross-record search

POST /api/guest/bookings                      guest checkout (re-prices + re-checks capacity)
GET  /api/guest/bookings/{code}               portal view with live refund and reschedule quotes
POST /api/guest/bookings/{code}               cancel · reschedule · add_on · tip
POST /api/guest/waivers                       record a signature
GET  /api/guest/promo?code=                   validate a code before checkout
POST /api/guest/gift-cards                    buy a gift card
GET  /api/guest/gift-cards?code=&total=       what a card is worth against this basket
POST /api/kiosk/check-in                      counter check-in (today only, waivers signed)
```

Errors are RFC 7807 `application/problem+json`; money is always integer minor
units. The full surface is documented in-app at `/developers/reference`.

---

## Swapping the in-memory store for Postgres

`packages/data/src/schema.sql` is the real thing: ~60 tables, row-level security
on every one, a GiST exclusion constraint that makes double-booking a physical
unit impossible at the database level, and reporting views.

Everything above the data layer talks to the `Repository` class, never to the
arrays behind it. Porting means implementing the same methods against SQL —
no calling code moves.

---

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — layers, dependency rules, rendering strategy
- [`docs/DATA-MODEL.md`](docs/DATA-MODEL.md) — every table, why it exists, how they relate
- [`docs/MODULES.md`](docs/MODULES.md) — what each module does and which routes it owns
- [`docs/FLOWS.md`](docs/FLOWS.md) — end-to-end flows: booking, check-in, cancellation, sync, agents

---

## Scope

Built independently from public product descriptions. Not affiliated with,
endorsed by, or derived from any vendor's source code, and it uses no
third-party branding.

Payment processing and OTA connections are modelled through their interfaces
rather than implemented against live providers: no card is charged, and nothing
is pushed to a real channel. Everything else — pricing, availability, capacity,
assignment, policy enforcement, the write path — is real code doing real work
against a real dataset.
