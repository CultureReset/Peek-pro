# Architecture

## The four layers

```
┌──────────────────────────────────────────────────────────────┐
│  apps/dashboard          Next.js 15 App Router                │
│  ├─ app/(operator)/      the dashboard — 24 modules           │
│  ├─ app/(guest)/         the storefront — book, portal, sign  │
│  ├─ app/(partner)/       what a hotel or concierge desk sees  │
│  ├─ app/(kiosk)/         unattended counter check-in          │
│  ├─ app/(marketing)/     the public front door                │
│  ├─ app/api/             shared route handlers                │
│  ├─ components/          module-specific client components    │
│  └─ lib/                 session, actions, formatting          │
└──────────────────────────────────────────────────────────────┘
        │                    │                    │
        ▼                    ▼                    ▼
┌────────────────┐  ┌──────────────────┐  ┌──────────────────┐
│  @peek/ui      │  │  @peek/data      │  │  @peek/core      │
│  design system │  │  schema + seed   │  │  domain + engines │
│                │  │  repo + writes   │  │                   │
└────────────────┘  └──────────────────┘  └──────────────────┘
        │                    │                    ▲
        └────────────────────┴────────────────────┘
```

**The rule that holds the whole thing together:** `@peek/core` imports nothing.
No React, no Next, no database driver, no HTTP client. It is plain TypeScript
that describes how a rental business works.

That constraint is what buys everything else:

- The **point of sale** re-prices in the browser on every tap, because
  `resolvePrice` and `computeTotals` run client-side without a round trip.
- The **API** returns the same totals as the UI, because both call the same
  function rather than reimplementing the arithmetic.
- The **tests** exercise real business logic without mounting a component or
  standing up a database.

---

## `@peek/core` — the domain

```
src/
├── primitives.ts          ID, Cents, ISODateTime, Money, Page, TenantScoped
├── money.ts               arithmetic, formatting, cent-safe allocation
├── domain/                entity definitions, one file per bounded area
│   ├── org.ts             Organization, Location, User, Role, Tax, Fee, Policy
│   ├── catalog.ts         Product, RatePlan, AddOn, PricingSchedule, Session
│   ├── resources.ts       ResourceType, Resource, Assignment, Maintenance, Damage
│   ├── booking.ts         Booking, BookingItem, BookingLine, Participant, Cart
│   ├── customer.ts        Customer, Segment, Review
│   ├── payments.ts        Payment, Refund, Payout, Tip, StoreCredit, GiftCard
│   ├── waivers.ts         WaiverTemplate, WaiverSignature
│   ├── staff.ts           StaffMember, Shift, TimeOff
│   ├── marketing.ts       Promo, FlashSale, Waitlist, Affiliate, Membership, DynamicPricing
│   ├── connectivity.ts    Channel, ChannelListing, AppInstall, ApiKey, Webhook
│   ├── workforce.ts       Agent, AgentRun, AgentTask, Workflow
│   └── comms.ts           MessageTemplate, Automation, Message, Thread, Notification
├── text.ts                slugify, humanize, initials, truncate
├── modules/registry.ts    the module registry (see below)
└── engines/               pure business logic
    ├── time.ts            dependency-free date arithmetic + formatting
    ├── pricing.ts         rate resolution, duration ladders, rule stacking
    ├── availability.ts    rule expansion, capacity, resource availability
    ├── totals.ts          the money breakdown
    ├── booking-lifecycle.ts   state machine, cancellation/reschedule quoting
    ├── dynamic-pricing.ts     bounded demand pricing with attribution
    ├── assignment.ts      resource + staff matching
    ├── commission.ts      partner commission: gross/net, tiers, caps
    ├── agent-runtime.ts   agent planners + guard rails (decides, never acts)
    ├── workflow-engine.ts graph validation, execution, auto-layout
    └── analytics.ts       reporting reducers
```

### Money

Every amount is an **integer number of cents**. There is no float anywhere in
the money path. `allocate()` distributes an amount across weights without
losing or inventing a cent — used when a booking-level discount has to be
attributed back to individual product lines for reporting.

### Time

`engines/time.ts` is deliberately dependency-free. Everything the engines do is
UTC-instant arithmetic plus calendar-date string manipulation, which keeps the
domain portable between server, browser and test runner.

---

## `@peek/data` — persistence

```
src/
├── schema.sql            ~60 tables, RLS, exclusion constraints, reporting views
├── rng.ts                deterministic PRNG (mulberry32)
├── dataset.ts            the in-memory shape + O(1) lookup index
├── repository.ts         the interface everything above reads through
├── mutations.ts          the booking write path
├── config-mutations.ts   the configuration write path, with its own validation
├── gift-cards.ts         issue, quote, redeem, deliver, and the liability figure
├── agent-executor.ts     observation gathering + effects for the agent runtime
├── workflow-executor.ts  node implementations + event dispatch
├── store.ts              process-wide singleton, survives hot reload
├── apps-catalog.ts       App Store listings (platform data, not tenant data)
└── seed/                 six-stage generation pipeline
```

### Why a seed pipeline rather than fixtures

The stages run in dependency order, because you cannot price a booking before
the catalog exists, and you cannot recommend a price before there are sessions
to recommend against:

```
1. foundation   org, locations, roles, users, taxes, fees, policies
2. catalog      products, rate plans, add-ons, pricing schedules, availability rules
3. operations   resource types + units, maintenance, staff, waiver templates
4. bookings     ← runs the real pricing and totals engines
5. growth       promos, waitlists, affiliates, memberships, shifts, payouts
                ← runs the real dynamic-pricing engine over stage-4 sessions
6. connect      channels, apps, API keys, agents, workflows, messages, audit
```

Because stage 4 calls `resolvePrice` and `computeTotals`, and stage 5 calls
`recommendPrice`, every total and every recommendation in the demo tenant is
arithmetically correct rather than plausible-looking. The revenue on the
dashboard genuinely is the sum of the line items.

### Determinism

`Rng` is a seeded mulberry32. `Math.random()` would produce a different dataset
on the server and the client, breaking hydration, and a different one on every
run, breaking screenshots and tests. The seed is fixed and `now` is pinned at
generation time so past bookings, today's manifest and future departures stay
mutually consistent.

### The repository boundary

Nothing above `@peek/data` touches the arrays. Pages and route handlers call
`repo.listBookings(filters)`, `repo.listAvailability(query)`,
`repo.getBookingDetail(id)`. Swapping in Postgres means implementing the same
methods against SQL.

### The write path

`mutations.ts` holds every operation that changes the world. They are free
functions taking the repository rather than methods on it, for two reasons: the
boundary between "reads" and "writes" stays visible at the call site, and
porting to SQL means wrapping each function in a transaction rather than
untangling a class.

Each one is responsible for the *whole* consequence of a change, not just the
row that obviously moved. `cancelBooking` does not only set a status — it
quotes the policy, issues a refund or a store credit, returns the seats to the
session, releases the physical units, updates the payment state, refreshes the
customer's lifetime value, writes the audit event and flags the waitlist. That
is the difference between a mutation layer and a setter.

Two invariants hold across all of them:

- **Capacity is checked server-side on every write.** The browser prices fast
  and optimistically; it is never trusted. A checkout that loses the race gets
  `409 No longer available`.
- **Failures are values, not exceptions.** Every mutation returns
  `MutationResult<T>` with `ok`, an `error` a human can read, and optional
  `fieldErrors` a form can render inline.

`Repository.reindex()` rebuilds the lookup maps after any write that adds or
removes a row. Skipping it would leave the next read looking at a stale index —
the freshly created booking would exist in the array and be invisible to
`getBooking`.

### Configuration is a different kind of write

`config-mutations.ts` is separate from `mutations.ts` because the two ask
different questions. A booking mutation mostly asks "is this still available?".
A configuration mutation has to ask "can this shape produce nonsense
downstream?" — because nothing throws when it does.

An inverted duration ladder does not error; the business quietly undercharges
until somebody reads a report closely. A policy whose windows are out of order
silently refunds people who cancelled late. So the configuration layer refuses
a ladder where a longer rental costs cheaper, a policy that pays better the
later you cancel, a tax on refundable deposits, two stackable pricing rules at
the same priority, and publishing a product with nothing priced or scheduled.

### Two runtimes, both split decide-from-act

The agent runtime and the workflow engine follow the same shape: the decision
half is pure and lives in `@peek/core`, the effect half lives in `@peek/data`.

That split is what makes them testable in the way that matters — you can ask
"what would this agent do to these twelve departures?" without letting it
reprice them, and dry-run a workflow through its real conditions without letting
it write.

Every agent write goes through the same mutations the dashboard uses. There is
no agent-only back door, so an agent cannot do anything an operator could not do
by hand, and the audit trail reads identically.

---

## `@peek/ui` — the design system

Tailwind classes bound to CSS custom properties, so an operator's brand colour
can be injected at runtime without recompiling.

The component worth understanding is **`DataTable`**. It takes one set of column
definitions and renders two layouts:

```ts
{
  key: 'guest',
  header: 'Guest',
  render: (row) => …,
  mobile: 'primary',   // primary | secondary | meta | trailing | hidden
  hideBelow: 'lg',     // desktop breakpoint
}
```

Above `sm` you get a real `<table>`. Below it, the same columns re-project into
a stacked card list — `primary` becomes the title, `trailing` sits right-aligned
next to it, `meta` becomes label/value chips. There is never a second mobile
table to drift out of sync.

Charts are hand-rolled SVG rather than a charting library: they render on the
server with no hydration cost, inherit theme tokens so dark mode is automatic,
and scale to a 360px phone without a resize observer.

---

## `apps/dashboard` — the application

### Two surfaces, one process

The app serves two audiences from two route groups:

```
src/app/
├── layout.tsx          minimal: document, theme tokens, toast portal
├── (operator)/         the dashboard — AppShell, 24 modules
│   └── layout.tsx      sidebar, command palette, mobile tab bar
├── (guest)/            the storefront — no sidebar, no palette, no modules
│   ├── book/           browse and the five-step booking flow
│   ├── booked/[code]/  confirmation
│   ├── portal/         lookup and self-service management
│   ├── gift-cards/     buy a card, with scheduled delivery
│   └── sign/[code]/    waiver signing
├── (partner)/          one partner's own numbers, and nothing else
├── (kiosk)/            unattended counter check-in
├── (marketing)/        the platform's own front door, no tenant data
└── api/                shared route handlers
```

Route groups do not appear in the URL, so `(operator)/bookings/page.tsx` still
serves `/bookings`. What they buy is a **layout boundary**: a guest never
inherits the operator chrome, and the surfaces can diverge visually without any
of them growing conditionals.

Each boundary encodes something real about its audience:

- **Guest** — the operator's branding, three links, no operator data.
- **Partner** — their own commission and links. A cut-down operator dashboard
  would expose other partners' performance and the operator's margins.
- **Kiosk** — no navigation at all, and nothing persists between guests. Every
  link is a way for one guest to leave something on screen for the next.
- **Marketing** — no org branding at all, because these pages describe the
  platform rather than any tenant.

They share a process, and therefore the repository singleton. A booking taken
at `/book` is in the same array `/bookings` reads on the next request — the
seats are gone from `/calendar` and the physical bikes are reserved on
`/resources/assignments` with no synchronisation step at all. That is not a
shortcut; it is what a single-writer system genuinely looks like before you
shard it.

### Rendering strategy

Pages are **async server components** that read the repository directly. No
client-side data fetching, no loading spinners, no waterfall. Client components
are used only where interactivity genuinely requires them:

- filter and sort state that should feel instant (`BookingsExplorer`)
- the POS, which re-prices locally on every keystroke
- overlays, the command palette and the calendar's view switching

The split is visible in the bundle: most routes ship ~200 bytes of page-specific
JavaScript on top of the shared shell.

### The shell

`AppShell` is one component with two presentations:

| | Desktop | Mobile |
| --- | --- | --- |
| Navigation | Persistent grouped sidebar | Bottom tab bar (4 modules) + "More" sheet |
| Detail | Right-hand drawer | Bottom sheet at 92dvh |
| Tables | `<table>` | Stacked cards |
| Search | ⌘K palette | Same palette, full-width |

It never enumerates modules — it renders whatever `getNavigation(ctx)` returns.

### Session and access

`lib/session.ts` resolves the acting user from a cookie (falling back to the
owner) and builds one `ModuleAccessContext`:

```ts
{ vertical, plan, features, permissions }
```

That single object drives the sidebar, the palette, module tabs and the mobile
sheet. Wiring a real identity provider means changing this one file.

---

## The module registry

`packages/core/src/modules/registry.ts` is the backbone.

```ts
isModuleAvailable(module, ctx)   // boolean
moduleLockReason(module, ctx)    // 'plan' | 'feature' | 'permission' | 'vertical' | null
getNavigation(ctx)               // grouped, sorted, deduplicated sidebar
getMobileNavigation(ctx)         // the four bottom-bar modules
visibleTabs(module, ctx)         // sub-navigation, permission-filtered
buildCommandIndex(ctx)           // flattened ⌘K index
moduleForPath(pathname)          // longest-prefix route → module
```

`moduleLockReason` is why locked modules can be *shown as locked* with the
actual reason, rather than silently vanishing — which is what an operator needs
when they are deciding whether to upgrade.

Adding a module to the platform is:

1. Append a descriptor to `MODULES`
2. Create the route

The sidebar, palette, mobile sheet, tabs and access checks pick it up
automatically.

---

## Multi-tenancy

Every domain entity extends `TenantScoped` (`{ orgId: string }`), and every
table in `schema.sql` carries `org_id` with a row-level-security policy:

```sql
create policy tenant_isolation on bookings
  using (org_id = current_org_id())
  with check (org_id = current_org_id());
```

`current_org_id()` reads a session variable set from the request's JWT claim, so
tenant isolation is enforced by the database rather than by remembering a
`WHERE` clause.

---

## Conventions

- **Money**: integer cents, `bigint` in SQL. Never numeric, never float.
- **Time**: `timestamptz` for instants, `date` for calendar dates, `time` for
  wall clock. ISO-8601 with an explicit offset on the wire.
- **IDs**: prefixed and readable in the demo (`bkg_00123`), `uuid` in SQL.
- **Enums**: TypeScript string unions, Postgres enums or `check` constraints.
- **JSONB**: only for genuinely open-ended shapes (config, custom fields,
  attribution) — never to avoid modelling a relationship.
- **Errors**: RFC 7807 `application/problem+json`.
- **Sorting**: anything an operator can reorder has an explicit `sort_order`.
