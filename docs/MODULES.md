# Modules

Five surfaces: the operator dashboard, the guest storefront, the partner portal,
kiosk mode and the marketing site. Each has its own route group and its own
layout, because each has a different audience with different things it must not
be able to see.

---

## Guest surfaces

Under `app/(guest)/` with their own layout — no sidebar, no command palette, no
module navigation.

### Book — `/book`, `/book/[slug]`
The storefront and the five-step flow: **day → time → guests → extras → pay**.

The whole pricing configuration for one product — rate plans, duration ladders,
add-ons, fees, taxes, pricing schedules — plus a fortnight of availability is
sent in the initial payload. Every tap re-prices locally through the same
engine the operator's POS uses, so the running total moves instantly and cannot
disagree with what the server will charge. The only call before checkout is the
final create, which re-prices and re-checks capacity authoritatively.

Below `sm` the whole thing is one column with 40px steppers and a summary that
collapses to a sticky total — a phone is where most of these get booked.

### Confirmation — `/booked/[code]`
Reference, meeting point, what to bring, and the one thing still outstanding:
the waiver.

### Portal — `/portal`, `/portal/[code]`
Self-service. Reschedule against the policy (with alternatives loaded and the
change fee stated), cancel with the **exact refund shown before committing**,
buy the extras flagged as post-booking upsells, and tip the guide after the
trip. Every action re-quotes on the server; the portal never computes an
entitlement locally.

Lookup is a server action, so it works with JavaScript disabled.

### Gift cards — `/gift-cards`
Deliberately outside the booking flow: everything there assumes the buyer knows
a date, a party size and a duration, and a gift card is bought precisely because
none of that is known.

Preset amounts are anchored to real trips — "$85, a sunset kayak tour for two"
is a decision somebody can make, where "enter an amount" is a maths problem
about a business they have never used. Scheduled delivery is the headline
option, not an advanced one, because most of these are bought weeks before the
occasion and a card that arrives when it is paid for ruins the surprise.

### Waiver signing — `/sign/[code]`
A real signature pad — pointer strokes on a canvas, serialised to an **SVG path**
rather than a raster snapshot, so the stored record is a few hundred bytes,
stays crisp at any size and renders with no asset host. Guests sign one after
another on the same device, which is what actually happens at a counter. Each
signature captures the template version, IP and user agent from the connection.

---

## Partner portal — `app/(partner)/`

### `/partner`, `/partner/[code]`
What a hotel, concierge desk or reseller sees. The referral code is the
credential — a desk will not maintain a password, and the code is already
printed on everything they hand out. Unknown and disabled codes give the same
message, so the form cannot be used to enumerate partners.

Commission owed leads, split into **payable** (trips that have happened) and
**still to travel** (bookings a cancellation could erase). Those are kept apart
rather than summed because a single "earned" figure is the number that starts
the argument.

Cancelled bookings appear with the reason rather than being removed, so a
partner sees the booking they remember making instead of concluding the tracking
lost it. Conversion rate is shown too: 4,000 clicks and 12 bookings is a
link-placement problem, not a demand problem.

Every figure comes from `buildStatement` — the same engine the operator's
Affiliate Hub reads.

---

## Kiosk — `app/(kiosk)/`

### `/kiosk`, `/kiosk/[code]`
An unattended counter terminal, and the only surface nobody is signed in to.

Lookup takes a booking code or a surname, because half the queue has not opened
the email. Surname search is scoped to **today's departures**, never the customer
table — a kiosk is physically public, and a name search across the full guest
list would be a directory anyone could walk up and read. Two matching surnames
asks for the code rather than showing both names.

Then a checklist, not a wizard: outstanding waivers, an outstanding balance,
extras. Only the waiver blocks — a guest turned away over a card reader is worse
for everyone than one who settles at the counter.

Both restrictions live in the API rather than the component: today only, and
waivers signed. The waiver rule is deliberately *stricter* than the operator's
own check-in, which allows an outstanding waiver because a guide may have taken
a paper one at the dock.

The confirmation clears itself and returns to the start, because a kiosk parked
on a confirmation shows the previous party's name to whoever walks up next.

---

## Marketing — `app/(marketing)/`

### `/platform`, `/platform/pricing`, `/9`
The platform's own front door — the only surface not scoped to a tenant, and so
the only one that carries no operator branding.

`/9` is the release page for the three headline claims: revenue growth,
universal connectivity and the digital workforce. Every claim links to the
screen that does it, which is the constraint the page is built around: a release
page that cannot link to a working screen is describing a roadmap.

`/platform/pricing` generates its comparison table from the module registry, so
the copy cannot promise something the product does not actually unlock at that
tier.

---

# Operator modules

24 modules. Every one is declared in
[`packages/core/src/modules/registry.ts`](../packages/core/src/modules/registry.ts)
and gated on four independent axes: **plan tier**, **feature flag**,
**vertical** and **role permission**.

`/settings/modules` renders this table live, including the reason each locked
module is locked.

---

## Operate

### Dashboard — `/`
The four questions an owner asks, in order: how are we doing, what is happening
today, what needs a decision, where is the money coming from.

30-day KPIs with period-over-period deltas · a "needs a decision" queue that
aggregates unsigned waivers, agent approvals, price recommendations, failing
channels, outstanding balances, unfilled shifts, low stock and disputes · a
revenue line chart against the prior period · today's remaining departures with
fill bars · latest bookings · revenue by product and channel · 14-day
utilization.

### Bookings — `/bookings`
`all` · `today` · `upcoming` · `unpaid` · `cancelled` · `carts`

Client-side filtering over a server-provided working set, so search and sort are
instant. Selectable rows drive bulk actions. A row opens a **quick-look drawer**
whose action buttons come from `availableActions()` — disabled ones carry the
engine's own reason as a tooltip. "Cancel" fetches a live refund quote before
you commit.

`/bookings/[id]` is the full record: line-item breakdown with per-rule price
adjustments, participants and waiver state, an activity timeline assembled from
payments, waivers, reschedules, tips and damage, message history, and the policy
with a live "cancelling now would refund X".

`/bookings/carts` shows abandoned checkouts and how far each has travelled down
the recovery ladder.

### Calendar — `/calendar`
One slot list projected three ways — day timeline, seven-column week grid,
month density grid. Below `sm` the week and month views collapse to a scrollable
agenda, because a 7×24 grid is unusable on a phone. Colour is utilization, not
decoration. The anchor date lives in the URL, so a calendar position is
shareable.

### Manifest — `/manifest`
The mobile-first run-sheet a guide holds at the meeting point. Departures
expand one at a time; each booking shows the three things that block a handover
— waiver state, outstanding balance and assigned gear codes — without opening
anything. Check-in is a single large tap. QR scanning is modelled; the native
apps also scan offline and sync later.

### Point of Sale — `/pos`
Walk-up sales. The catalog, rate plans, fees, taxes and pricing schedules are
shipped to the client, so **every duration and quantity tap re-prices locally**
through the real engine — taxes, fees and the security hold included, with no
round trip. Payment methods cover Tap to Pay, card reader, manual card and cash.

### Resources — `/resources`
`inventory` · `assignments` · `maintenance` · `damage`

Pool summary strip, then the unit grid. "Out now" is computed from live
assignments rather than the stored status, because a unit reads `available`
right up until the moment it is handed over. Assignments show the week ahead
with overdue returns pulled to the top. Damage tracks estimated versus recovered
cost — the recovery rate tells you whether your deposit policy is working.

### Staff — `/staff`
`roster` · `schedule` · `time off`

Qualifications and tags are shown prominently because they are what the
assignment engine reads: a guide with no qualified products will never be
auto-rostered. The schedule marks shifts the AI built, and unfilled shifts lead.
Approved leave is a hard constraint on rostering.

---

## Sell

### Products — `/catalog`
`products` · `add-ons` · `categories`

Editable, not just readable. The product editor is organised by the question
each group answers rather than by which table the column lives in, and the
booking model sits at the top because it changes every downstream behaviour.

The **rate plan editor** prices its duration ladder live at seven durations
through the same engine checkout uses, and flags a curve that dips — a ladder
where two hours costs less than one means every guest books the longer slot, and
nothing throws when you save it.

Grouped by category with the booking model called out, because that is what
changes every downstream behaviour. Each card carries a 30-day revenue bar, so
the catalog doubles as a scoreboard.

`/catalog/[id]` is the full configuration: rate plans with their duration
ladders rendered as tiers, add-ons, availability rules with weekday pills,
resource requirements against live pool counts, the policy, every pricing
schedule that touches the product, and the waiver.

### Availability — `/availability`
Rules grouped by product with a six-week density heat grid and the block list.
Edits the generator, not the generated rows.

Because a rule is a generator, nobody can tell at a glance what "weekdays,
30-minute intervals, 08:00–18:00" actually produces — so the editor expands the
draft through the real availability engine and reports how many departures it
would generate over the next fortnight before it is saved.

### Pricing — `/pricing`
`schedules` · `dynamic` · `recommendations`

Schedules show each rule's constraints and priority, because priority is the
difference between a seasonal uplift compounding with a weekend premium and
replacing it.

Dynamic pricing leads with the **guard rails** — a visual floor/list/ceiling band
— and shows each signal's normalized influence.

Recommendations are generated by the real engine over real sessions. Every row
expands into a per-driver breakdown with bars growing from a centre line, so
direction reads instantly. Bulk apply operates on the filtered set.

### Customers — `/customers`
`all` · `segments` · `reviews`

Repeat rate is the headline, not raw count. `/customers/[id]` is the full guest
history: bookings, payments, waivers, reviews and conversations, with store
credit and membership state in the sidebar.

Segments store **declarative filters**, not materialized membership, so the same
definition can be evaluated in-app and pushed to Klaviyo without drifting.

### Waivers — `/waivers`
`signed` · `templates`

Outstanding waivers are scoped to the next 72 hours — the actionable window.
Templates render with merge tags highlighted and show which products they are
attached to. Signature images are inline SVG, so the record renders with no
asset hosting.

### Payments — `/payments`
`transactions` · `deposits` · `payouts` · `tips` · `disputes` · `gift cards`

Deposit authorizations get their **own tab** rather than polluting the
transaction ledger. Gift cards carry an outstanding-liability figure, because a
card is money taken for a service not yet delivered — counting it as revenue on
the day it sells overstates one season and understates the next. Payouts show the full reconciliation. Tips are tracked
separately because they are not the operator's money. Disputes sort by deadline,
since an unanswered dispute is an automatic loss.

---

## Grow

### Marketing — `/marketing`
`overview` · `abandoned` · `promo codes` · `flash sales`

Everything here recovers revenue already within reach, so recovered revenue is
the shared unit of measure.

**Abandoned bookings** shows the recovery funnel, per-step performance, and the
ladder configuration — with a note on *why* the incentive comes last: steps one
and two carry no discount, so guests who would have finished anyway are never
given a reason not to pay full price.

### Waitlists — `/waitlists`
Queues on sold-out departures, worked in waves of `batchSize`, first to claim
wins, rolling to the next wave on expiry. Turns a cancellation from lost revenue
into resold revenue.

### Affiliate Hub — `/affiliates`
Hotels, concierge desks, resellers and creators. Commission owed leads — it is
the number partners care about and operators forget.

Every figure is computed live through the commission engine rather than read
from a stored roll-up, so this screen and the partner's own portal cannot
disagree. Each partner links straight to the portal they see.

### Memberships — `/memberships`
Recurring passes with benefits and allowance tracking. MRR and churn lead,
because for a seasonal business memberships are the one line that does not go
quiet in January.

### Communications — `/communications`
`inbox` · `templates` · `automations`

Two panes on desktop, one at a time on mobile. Threads carry the triage agent's
summary above the conversation, which is what makes a 40-thread Saturday
backlog survivable. Automations are deliberately simpler than workflows — one
trigger, one template, one offset — so front-desk staff can safely edit them.

---

## Connect

### Channels — `/channels`
`connections` · `listings` · `sync log`

The protocol is called out on every card. Listings are the bridge between your
product ids and the OTA's. The sync log leads with failures, because if
availability pushes stop you keep selling inventory you no longer have.

### App Store — `/apps`
`browse` · `installed` · `workflows`

The install sheet leads with **what the app can read and write**, because that
is the decision being made. Installed apps show run and error counts — an
integration that has been failing silently for six months is worse than one
never connected.

**Workflows** are built on a real canvas. Layout is derived from the graph
rather than from wherever a node was dropped, so adding a step can never land it
on another and a branch always reads as a fork. Validation runs on every edit
and marks the offending node — a condition with only its "no" branch wired drops
half the traffic silently, and that is the kind of thing a builder should catch
while you are drawing it rather than after a week of runs.

A dry run walks the same graph and evaluates the same conditions against
plausible values; it just refuses to write.

### Digital Workforce — `/workforce`
`agents` · `approvals` · `runs`

Seven agents that actually run. **Run now** executes the whole loop in the
request — observe, plan, check guard rails, execute or file — and reports what
came of it, including how many actions the guard rails refused. That last number
matters: an agent blocked on everything looks identical to one with nothing to
do unless you say so.

Guard rails distinguish "no" from "ask a human". A forbidden tool, a denied
entity and out-of-hours are absolute; money and blast radius escalate instead,
so nobody can approve their way past a hard limit.

Approving a proposal executes it for real and re-validates against current
state — a proposal to fill a shift that has since been covered fails loudly
rather than overwriting somebody's work. Bulk approve runs sequentially, because
several proposals compete for the same seats.

### Developer Hub — `/developers`
`api keys` · `webhooks` · `reference`

Only key prefixes are ever shown. Wildcard scopes are flagged. The reference
documents ~35 endpoints across nine groups plus 26 webhook events and the OCTO
supplier surface.

---

## Analyze

### Reports — `/reports`
`overview` · `revenue` · `products` · `channels` · `utilization` · `pacing`

The period selector writes to the query string, so a window survives navigation
between reports and is shareable.

- **Revenue** shows both bases — booked date (sales performance) and travel date
  (operational load) — because they diverge badly in a seasonal business.
- **Products** puts revenue next to utilization and margin: high revenue with
  low utilization is under-priced capacity; high utilization with low revenue is
  over-discounting.
- **Channels** reports net-of-commission, because a 25%-commission OTA booking is
  not the same revenue as a direct one.
- **Utilization** separates seat utilization from fleet utilization — you can be
  at 90% on one and 40% on the other, and the fix differs.
- **Pacing** compares revenue-on-the-books at the same days-out, the only honest
  way to answer "are we ahead?".

---

## Configure

### Settings — `/settings`
`company` · `locations` · `users & roles` · `taxes & fees` · `policies` ·
`booking flow` · `modules`

**Users & roles** includes a role switcher that re-renders the entire shell —
the fastest way to see that access is genuinely data-driven.

**Taxes & fees** states the order of operations explicitly, because a percentage
fee applied before versus after a discount produces different money.

**Policies** renders windows as an ordered timeline, since evaluating them
backwards silently refunds everyone in full. The editor quotes a real
cancellation at seven points on the clock, so a policy that pays better the
later you cancel is visible in the column rather than discovered at month end.

**Modules** is the registry itself, rendered.

### Notifications — `/notifications`
Operational alerts alongside the audit log, so "what changed and who changed it"
— including agents and channels — is one scroll rather than two screens.
