# Peek-pro

**What it is.** A from-scratch, modular replica of the Peek Pro operator platform for rental, tour and activity businesses (workspace name `peek-replica`, version 9.0.0): an operator dashboard, a guest storefront, a partner portal, a kiosk mode and a marketing site, all in one Next.js 15 app over a shared TypeScript core. **What it does.** Runs a complete demo tenant ("Bayside Board & Bike", about 1,400 generated bookings over 225 days) entirely in memory, so a booking made in the storefront appears at once on the operator's manifest, calendar and gear assignments. **Status: finished demo / reference prototype.** 245 unit tests pass; there is no database, auth provider or real payment connection.

## Where it fits

Standalone. The repo does not mention Ghost, NODE, GCR or CyberCheck. It is a study of what an activity-booking back office looks like (the README says it was built from public product descriptions, not from vendor source). Its engines (pricing, availability, capacity, booking lifecycle) are the parts that could be compared with the availability model in A NEXT GENT, but nothing here links them. It is the same kind of artefact as the `Fareharbor` repo, for a different vendor.

## How it works

1. `packages/data/src/seed/*` builds a deterministic dataset at boot from a seeded PRNG (`rng.ts`, `dataset.ts`). `store.ts` keeps it as a process-wide singleton `Repository` (`repository.ts`).
2. Pages in `apps/dashboard/src/app` are server components that read the repository; client components handle interaction (booking flow, POS, kiosk, workflow canvas).
3. Money and capacity decisions come only from pure functions in `packages/core/src/engines` (pricing, availability, totals, booking lifecycle, assignment, dynamic pricing, commission, analytics, workflow engine, agent runtime), so the same code prices a basket in the browser and re-checks it on the server.
4. All changes go through `packages/data/src/mutations.ts` (`createBooking`, `cancelBooking`, `rescheduleBooking`, `checkInBooking`, `signWaiver`, `purchaseGiftCard`, `runAgent`, `runWorkflow`, and so on). Each returns a `MutationResult` with field-level errors; capacity is re-checked server-side (409 if gone).
5. Navigation, route guards, the command palette and mobile tabs all read one module registry (`packages/core/src/modules/registry.ts`). Four gates decide visibility: plan tier, feature flag, vertical, role permission.
6. There is no real sign-in: `apps/dashboard/src/lib/session.ts` reads the active user from the cookie `peek_active_user` (default: the owner) and the Settings user switcher changes it.

## What's inside

| Path | Contents |
|---|---|
| `packages/core/` | domain types (`domain/*`: booking, catalog, comms, customer, marketing, payments, resources, staff, waivers, workforce, org, connectivity), `engines/*`, `modules/registry.ts`, money and text helpers; 8 test files |
| `packages/data/` | `schema.sql` (75 `create table` statements; the earlier README says it has row-level security and a double-booking exclusion constraint, and it is not applied anywhere in the code), `seed/*` generators, `repository.ts`, `mutations.ts`, `config-mutations.ts`, `gift-cards.ts`, `agent-executor.ts`, `workflow-executor.ts`, `apps-catalog.ts` |
| `packages/ui/` | design system: primitives, data table, forms, overlays, layout, SVG charts |
| `apps/dashboard/` | the Next.js app. Route groups: `(operator)` (about 70 pages: bookings, calendar, manifest, POS, resources, staff, catalog, availability, pricing, customers, waivers, payments, marketing, waitlists, affiliates, memberships, communications, channels, apps and workflows, workforce, developers, reports, settings), `(guest)` (book, booked, portal, sign, gift-cards), `(partner)`, `(kiosk)`, `(marketing)` (`/platform`, `/platform/pricing`, `/9`); `api/` with 16 route handlers; `components/` by feature; `lib/` (session, actions, api, format) |
| `docs/` | `ARCHITECTURE.md`, `DATA-MODEL.md`, `MODULES.md`, `FLOWS.md` (about 1,600 lines) |
| Root | `package.json` (npm workspaces `packages/*`, `apps/*`), `tsconfig.base.json`, `package-lock.json` |

## Run / deploy

```bash
npm install
npm run dev          # http://localhost:3000 (next dev -p 3000)
npm test             # tsx --test packages/core/test/*.test.ts
npm run typecheck
npm run build        # next build (the earlier README says 76 routes)
```
Node 20 or newer. No env vars are read by the code (a search of `apps/` and `packages/` found no `process.env`), no Docker, no CI. I ran `npm ci` and `npm test`: 245 of 245 tests pass. I did not run `build` or `typecheck`.

## Last month

No commits since 2026-11-07. All 9 commits on the default branch are dated 2026-08-30 (platform build in one day: modular operator platform, guest storefront and write path, editable configuration, digital workforce that executes, workflow builder, partner portal and commission engine, kiosk mode, gift cards, marketing site and v9 release page). One further branch commit, a README, is dated 2026-09-30.

## Gaps and risks

- In-memory only: every restart regenerates the demo data; `schema.sql` and the `Repository` swap to Postgres are described but not implemented.
- No authentication (cookie-selected user), so the operator pages and `/api` are open to anyone who can reach the server.
- Payments and OTA channel sync are modelled through interfaces only; nothing is charged or pushed anywhere.
- No committed secrets found.

---

# Reference: what the app contains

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

---

## Swapping the in-memory store for Postgres

`packages/data/src/schema.sql` holds the SQL schema. Everything above the data layer talks to the `Repository` class, so porting means implementing the same methods against SQL. This was not done.


## Documentation

- `docs/ARCHITECTURE.md`: layers, dependency rules, rendering strategy
- `docs/DATA-MODEL.md`: every table and how they relate
- `docs/MODULES.md`: what each module does and which routes it owns
- `docs/FLOWS.md`: end-to-end flows (booking, check-in, cancellation, sync, agents)

## Scope

Built independently from public product descriptions. Not affiliated with,
endorsed by, or derived from any vendor's source code, and it uses no
third-party branding.

Payment processing and OTA connections are modelled through their interfaces
rather than implemented against live providers: no card is charged, and nothing
is pushed to a real channel. Everything else — pricing, availability, capacity,
assignment, policy enforcement, the write path — is real code doing real work
against a real dataset.
