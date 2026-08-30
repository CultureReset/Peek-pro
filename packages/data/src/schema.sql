-- =====================================================================
-- Peek-style operator platform — relational schema (PostgreSQL 15+)
--
-- Design rules that hold throughout:
--   * every business table carries org_id and is protected by RLS, so the
--     platform is multi-tenant by construction rather than by convention
--   * money is bigint minor units (cents); never numeric, never float
--   * instants are timestamptz; calendar dates are date; wall-clock is time
--   * JSONB is used only for genuinely open-ended shapes (config, answers,
--     attribution), never to avoid modelling a relationship
--   * anything an operator can reorder gets an explicit sort_order
-- =====================================================================

create extension if not exists "pgcrypto";
create extension if not exists "btree_gist";

-- ---------------------------------------------------------------------
-- Tenancy, identity and configuration
-- ---------------------------------------------------------------------

create type org_vertical as enum
  ('rentals','tours','activities','attractions','lessons','events','transportation');
create type plan_tier as enum ('starter','growth','pro','enterprise');

create table organizations (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  legal_name      text not null,
  slug            text not null unique,
  vertical        org_vertical not null default 'rentals',
  currency        char(3) not null default 'USD',
  timezone        text not null default 'UTC',
  locale          text not null default 'en-US',
  plan            plan_tier not null default 'starter',
  contact         jsonb not null default '{}'::jsonb,
  address         jsonb not null default '{}'::jsonb,
  branding        jsonb not null default '{}'::jsonb,
  -- Per-tenant switches read by the module registry.
  features        jsonb not null default '{}'::jsonb,
  onboarding      jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table locations (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null references organizations(id) on delete cascade,
  name                 text not null,
  code                 text not null,
  address              jsonb not null default '{}'::jsonb,
  timezone             text not null,
  phone                text,
  status               text not null default 'active'
                         check (status in ('active','seasonal_closed','archived')),
  hours                jsonb not null default '[]'::jsonb,
  pos_enabled          boolean not null default true,
  meeting_instructions text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (org_id, code)
);

create table location_closures (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references organizations(id) on delete cascade,
  location_id uuid not null references locations(id) on delete cascade,
  date        date not null,
  reason      text not null,
  opens_at    time,
  closes_at   time,
  unique (location_id, date)
);

create table roles (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references organizations(id) on delete cascade,
  name        text not null,
  description text not null default '',
  -- 'module:action' strings; '*' and 'module:*' are wildcards.
  permissions text[] not null default '{}',
  is_system   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, name)
);

create table users (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references organizations(id) on delete cascade,
  role_id        uuid not null references roles(id),
  name           text not null,
  email          citext not null,
  phone          text,
  avatar_url     text,
  status         text not null default 'active'
                   check (status in ('active','invited','suspended')),
  -- Empty array means every location.
  location_ids   uuid[] not null default '{}',
  last_active_at timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (org_id, email)
);

create table tax_rates (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references organizations(id) on delete cascade,
  name         text not null,
  rate_bps     integer not null check (rate_bps >= 0),
  inclusive    boolean not null default false,
  applies_to   text[] not null default '{base}',
  location_ids uuid[] not null default '{}',
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table fees (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references organizations(id) on delete cascade,
  name        text not null,
  description text,
  kind        text not null,
  calculation text not null
                check (calculation in ('flat','percent','per_participant','per_unit_per_day')),
  -- Cents for flat calculations, basis points for percent.
  value       bigint not null,
  payer       text not null default 'guest' check (payer in ('guest','operator')),
  taxable     boolean not null default true,
  product_ids uuid[] not null default '{}',
  optional    boolean not null default false,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table policies (
  id                       uuid primary key default gen_random_uuid(),
  org_id                   uuid not null references organizations(id) on delete cascade,
  name                     text not null,
  description              text not null default '',
  -- Ordered windows: [{hours_before, refund_percent, fee, label}]
  cancellation_windows     jsonb not null default '[]'::jsonb,
  reschedule_windows       jsonb not null default '[]'::jsonb,
  allow_self_reschedule    boolean not null default true,
  reschedule_fee           bigint not null default 0,
  prefer_store_credit      boolean not null default false,
  store_credit_expiry_days integer not null default 365,
  is_default               boolean not null default false,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Catalog
-- ---------------------------------------------------------------------

create type booking_model as enum ('timeslot','duration','open_checkin','multi_day');
create type capacity_model as enum ('per_participant','per_unit');
create type product_status as enum ('draft','active','paused','archived');

create table product_categories (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references organizations(id) on delete cascade,
  name        text not null,
  slug        text not null,
  description text,
  sort_order  integer not null default 0,
  unique (org_id, slug)
);

create table products (
  id                     uuid primary key default gen_random_uuid(),
  org_id                 uuid not null references organizations(id) on delete cascade,
  category_id            uuid references product_categories(id) on delete set null,
  policy_id              uuid references policies(id),
  waiver_template_id     uuid,
  name                   text not null,
  slug                   text not null,
  headline               text not null default '',
  description            text not null default '',
  status                 product_status not null default 'draft',
  booking_model          booking_model not null,
  capacity_model         capacity_model not null default 'per_participant',
  location_ids           uuid[] not null default '{}',
  images                 jsonb not null default '[]'::jsonb,

  default_capacity       integer not null default 0,
  min_participants       integer not null default 1,
  max_participants       integer not null default 99,
  min_units              integer not null default 1,
  max_units              integer not null default 99,

  duration_minutes       integer not null default 60,
  turnaround_minutes     integer not null default 0,
  cutoff_minutes         integer not null default 0,
  booking_window_days    integer not null default 365,

  fee_ids                uuid[] not null default '{}',
  -- [{resource_type_id, quantity_per, basis, required}]
  resource_requirements  jsonb not null default '[]'::jsonb,
  -- {amount, method, auto_release_hours, description}
  security_deposit       jsonb,

  whats_included         text[] not null default '{}',
  what_to_bring          text[] not null default '{}',
  requirements           text[] not null default '{}',
  meeting_point          text,

  channels_enabled       boolean not null default false,
  dynamic_pricing_enabled boolean not null default false,
  waitlist_enabled       boolean not null default false,
  tipping_enabled        boolean not null default true,
  sort_order             integer not null default 0,
  tags                   text[] not null default '{}',
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (org_id, slug)
);
create index products_org_status_idx on products (org_id, status);

create table rate_plans (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references organizations(id) on delete cascade,
  product_id        uuid not null references products(id) on delete cascade,
  name              text not null,
  unit_type         text not null check (unit_type in ('person','unit','group')),
  participant_type  text,
  base_price        bigint not null default 0,
  cost              bigint,
  -- {tiers:[{minutes,price,label}], overage_increment_minutes, overage_price,
  --  daily_cap, multi_day_discount_bps, multi_day_discount_from_day}
  duration_pricing  jsonb,
  min_age           integer,
  max_age           integer,
  min_quantity      integer not null default 0,
  max_quantity      integer not null default 99,
  consumes_capacity boolean not null default true,
  group_size        integer,
  sort_order        integer not null default 0,
  active            boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index rate_plans_product_idx on rate_plans (product_id) where active;

create table add_ons (
  id                    uuid primary key default gen_random_uuid(),
  org_id                uuid not null references organizations(id) on delete cascade,
  resource_type_id      uuid,
  name                  text not null,
  description           text not null default '',
  price                 bigint not null default 0,
  pricing_basis         text not null default 'per_booking'
                          check (pricing_basis in ('per_booking','per_participant','per_unit','per_day')),
  inventory_per_session integer,
  image_url             text,
  taxable               boolean not null default true,
  upsell_after_booking  boolean not null default false,
  required              boolean not null default false,
  max_quantity          integer not null default 10,
  sort_order            integer not null default 0,
  active                boolean not null default true,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create table product_add_ons (
  product_id uuid not null references products(id) on delete cascade,
  add_on_id  uuid not null references add_ons(id) on delete cascade,
  primary key (product_id, add_on_id)
);

create table pricing_schedules (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references organizations(id) on delete cascade,
  name        text not null,
  description text,
  product_ids uuid[] not null default '{}',
  -- Ordered rule list; see PricingRule in @peek/core.
  rules       jsonb not null default '[]'::jsonb,
  priority    integer not null default 100,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Availability
-- ---------------------------------------------------------------------

create table availability_rules (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references organizations(id) on delete cascade,
  product_id       uuid not null references products(id) on delete cascade,
  location_id      uuid not null references locations(id) on delete cascade,
  name             text not null,
  start_date       date not null,
  end_date         date not null,
  weekdays         smallint[] not null default '{0,1,2,3,4,5,6}',
  start_times      time[] not null default '{}',
  window_start     time,
  window_end       time,
  interval_minutes integer,
  capacity         integer,
  priority         integer not null default 100,
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (end_date >= start_date)
);

-- Sessions are materialized lazily: a row exists only once the slot is booked,
-- blocked, or has a capacity/price override. Everything else is generated by
-- the availability engine from availability_rules.
create table sessions (
  id                 text primary key,
  org_id             uuid not null references organizations(id) on delete cascade,
  product_id         uuid not null references products(id) on delete cascade,
  location_id        uuid not null references locations(id),
  rule_id            uuid references availability_rules(id) on delete set null,
  start_at           timestamptz not null,
  end_at             timestamptz not null,
  capacity           integer not null default 0,
  booked             integer not null default 0,
  held               integer not null default 0,
  status             text not null default 'scheduled'
                       check (status in ('scheduled','cancelled','sold_out','completed','blocked')),
  assigned_staff_ids uuid[] not null default '{}',
  assigned_resource_ids uuid[] not null default '{}',
  price_overrides    jsonb,
  notes              text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (end_at > start_at),
  check (booked + held <= capacity or status = 'blocked')
);
create index sessions_product_start_idx on sessions (org_id, product_id, start_at);
create index sessions_start_idx on sessions (org_id, start_at);

create table availability_blocks (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references organizations(id) on delete cascade,
  product_id         uuid references products(id) on delete cascade,
  location_id        uuid references locations(id) on delete cascade,
  resource_ids       uuid[] not null default '{}',
  start_at           timestamptz not null,
  end_at             timestamptz not null,
  reason             text not null,
  created_by_user_id uuid references users(id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Resources (fleet / equipment)
-- ---------------------------------------------------------------------

create table resource_types (
  id                    uuid primary key default gen_random_uuid(),
  org_id                uuid not null references organizations(id) on delete cascade,
  name                  text not null,
  kind                  text not null,
  description           text,
  location_ids          uuid[] not null default '{}',
  total_units           integer not null default 0,
  turnaround_minutes    integer not null default 0,
  track_individual_units boolean not null default true,
  tags                  text[] not null default '{}',
  active                boolean not null default true,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create table resources (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references organizations(id) on delete cascade,
  resource_type_id    uuid not null references resource_types(id) on delete cascade,
  location_id         uuid not null references locations(id),
  name                text not null,
  code                text not null,
  status              text not null default 'available'
                        check (status in ('available','in_use','maintenance','damaged','lost','retired')),
  condition           text not null default 'good'
                        check (condition in ('excellent','good','fair','needs_repair')),
  tags                text[] not null default '{}',
  attributes          jsonb not null default '{}'::jsonb,
  purchase_date       date,
  purchase_price      bigint,
  total_bookings      integer not null default 0,
  last_serviced_at    timestamptz,
  next_service_due_at timestamptz,
  notes               text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (org_id, code)
);
create index resources_type_status_idx on resources (resource_type_id, status);

create table resource_assignments (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references organizations(id) on delete cascade,
  resource_id        uuid not null references resources(id) on delete cascade,
  resource_type_id   uuid not null references resource_types(id),
  booking_id         uuid,
  booking_item_id    uuid,
  session_id         text references sessions(id) on delete set null,
  start_at           timestamptz not null,
  -- Includes the resource type's turnaround buffer.
  end_at             timestamptz not null,
  source             text not null default 'auto' check (source in ('auto','manual','bulk')),
  status             text not null default 'reserved'
                       check (status in ('reserved','checked_out','returned','released')),
  checked_out_at     timestamptz,
  returned_at        timestamptz,
  return_condition   text,
  assigned_by_user_id uuid references users(id),
  notes              text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  -- The database itself refuses to double-book a physical unit.
  exclude using gist (
    resource_id with =,
    tstzrange(start_at, end_at) with &&
  ) where (status <> 'released')
);
create index resource_assignments_booking_idx on resource_assignments (booking_id);

create table maintenance_windows (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references organizations(id) on delete cascade,
  resource_id        uuid not null references resources(id) on delete cascade,
  start_at           timestamptz not null,
  end_at             timestamptz not null,
  reason             text not null,
  kind               text not null check (kind in ('routine','repair','inspection','cleaning')),
  cost               bigint,
  completed_at       timestamptz,
  created_by_user_id uuid references users(id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table damage_reports (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null references organizations(id) on delete cascade,
  resource_id          uuid not null references resources(id),
  booking_id           uuid not null,
  reported_by_user_id  uuid references users(id),
  description          text not null,
  severity             text not null check (severity in ('minor','moderate','severe')),
  estimated_cost       bigint not null default 0,
  charged_amount       bigint not null default 0,
  charged_to_deposit   boolean not null default false,
  photos               text[] not null default '{}',
  status               text not null default 'open'
                         check (status in ('open','charged','waived','resolved')),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Customers
-- ---------------------------------------------------------------------

create table customers (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references organizations(id) on delete cascade,
  first_name          text not null,
  last_name           text not null,
  email               citext not null,
  phone               text,
  date_of_birth       date,
  address             jsonb,
  avatar_url          text,
  locale              text not null default 'en-US',
  -- Rolled up on booking close; see refresh_customer_stats().
  stats               jsonb not null default '{}'::jsonb,
  tags                text[] not null default '{}',
  marketing_opt_in    jsonb not null default '{"email":false,"sms":false,"whatsapp":false}'::jsonb,
  store_credit_balance bigint not null default 0,
  membership_id       uuid,
  notes               text,
  blocked             boolean not null default false,
  blocked_reason      text,
  source              text not null default 'online',
  first_booked_at     timestamptz,
  last_booked_at      timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (org_id, email)
);
create index customers_org_last_booked_idx on customers (org_id, last_booked_at desc nulls last);

create table segments (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references organizations(id) on delete cascade,
  name              text not null,
  description       text,
  filters           jsonb not null default '[]'::jsonb,
  member_count      integer not null default 0,
  last_evaluated_at timestamptz,
  sync_targets      uuid[] not null default '{}',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table reviews (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references organizations(id) on delete cascade,
  booking_id   uuid not null,
  customer_id  uuid not null references customers(id) on delete cascade,
  product_id   uuid not null references products(id),
  rating       smallint not null check (rating between 1 and 5),
  title        text,
  body         text,
  destination  text not null default 'internal',
  published    boolean not null default false,
  responded_at timestamptz,
  response     text,
  staff_mentioned uuid[] not null default '{}',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------

create type booking_status as enum
  ('pending','hold','confirmed','checked_in','in_progress','completed','no_show','cancelled');
create type payment_status as enum
  ('unpaid','deposit_paid','partially_paid','paid','refunded','partially_refunded','disputed');
create type booking_source as enum
  ('online','pos','back_office','phone','ota','affiliate','api','kiosk','agent');

create table bookings (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references organizations(id) on delete cascade,
  code                text not null,
  customer_id         uuid not null references customers(id),
  location_id         uuid not null references locations(id),
  status              booking_status not null default 'pending',
  payment_status      payment_status not null default 'unpaid',
  source              booking_source not null default 'online',
  channel_id          uuid,
  affiliate_id        uuid,
  external_ref        text,

  -- Denormalized from the earliest/latest item for list and calendar queries.
  start_at            timestamptz not null,
  end_at              timestamptz not null,

  currency            char(3) not null default 'USD',
  -- Full money breakdown; recomputed by the totals engine, never hand-edited.
  totals              jsonb not null default '{}'::jsonb,
  promo_code_id       uuid,
  gift_card_ids       uuid[] not null default '{}',
  store_credit_applied bigint not null default 0,
  protection          jsonb,

  custom_fields       jsonb not null default '{}'::jsonb,
  waiver_status       text not null default 'not_required'
                        check (waiver_status in ('not_required','pending','partial','complete')),
  check_in_at         timestamptz,
  checked_in_by_user_id uuid references users(id),
  completed_at        timestamptz,
  cancellation        jsonb,
  reschedule_history  jsonb not null default '[]'::jsonb,
  created_by_user_id  uuid references users(id),
  attribution         jsonb,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (org_id, code)
);
create index bookings_org_start_idx on bookings (org_id, start_at);
create index bookings_org_status_idx on bookings (org_id, status);
create index bookings_customer_idx on bookings (customer_id, start_at desc);
create index bookings_created_idx on bookings (org_id, created_at desc);

create table booking_items (
  id                    uuid primary key default gen_random_uuid(),
  org_id                uuid not null references organizations(id) on delete cascade,
  booking_id            uuid not null references bookings(id) on delete cascade,
  product_id            uuid not null references products(id),
  product_name          text not null,
  session_id            text references sessions(id),
  start_at              timestamptz not null,
  end_at                timestamptz not null,
  duration_minutes      integer not null,
  assigned_resource_ids uuid[] not null default '{}',
  assigned_staff_ids    uuid[] not null default '{}',
  subtotal              bigint not null default 0,
  status                text not null default 'active' check (status in ('active','cancelled')),
  notes                 text,
  sort_order            integer not null default 0
);
create index booking_items_booking_idx on booking_items (booking_id);
create index booking_items_session_idx on booking_items (session_id);

create table booking_lines (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references organizations(id) on delete cascade,
  booking_item_id   uuid not null references booking_items(id) on delete cascade,
  rate_plan_id      uuid not null references rate_plans(id),
  rate_plan_name    text not null,
  unit_type         text not null,
  participant_type  text,
  quantity          integer not null check (quantity > 0),
  -- Catalogue price before rules ran, kept so discounting can be reported.
  list_unit_price   bigint not null,
  unit_price        bigint not null,
  -- [{source, source_id, label, delta_per_unit}]
  price_adjustments jsonb not null default '[]'::jsonb,
  total             bigint not null
);

create table booking_add_ons (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references organizations(id) on delete cascade,
  booking_item_id     uuid not null references booking_items(id) on delete cascade,
  add_on_id           uuid not null references add_ons(id),
  name                text not null,
  quantity            integer not null check (quantity > 0),
  unit_price          bigint not null,
  total               bigint not null,
  added_after_booking boolean not null default false
);

create table participants (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references organizations(id) on delete cascade,
  booking_id         uuid not null references bookings(id) on delete cascade,
  booking_item_id    uuid not null references booking_items(id) on delete cascade,
  first_name         text not null,
  last_name          text not null,
  type               text not null default 'adult',
  email              citext,
  phone              text,
  date_of_birth      date,
  weight_kg          numeric(5,2),
  height_cm          numeric(5,2),
  custom_fields      jsonb not null default '{}'::jsonb,
  waiver_signature_id uuid,
  checked_in         boolean not null default false,
  checked_in_at      timestamptz
);
create index participants_booking_idx on participants (booking_id);

create table booking_notes (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references organizations(id) on delete cascade,
  booking_id  uuid not null references bookings(id) on delete cascade,
  author_id   uuid,
  author_name text not null,
  body        text not null,
  visibility  text not null default 'internal' check (visibility in ('internal','guest_visible')),
  pinned      boolean not null default false,
  created_at  timestamptz not null default now()
);

-- In-flight carts. Once stale these become the input to abandoned-booking
-- recovery, which is why the recovery touches live on the row.
create table carts (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references organizations(id) on delete cascade,
  status              text not null default 'active'
                        check (status in ('active','abandoned','converted','expired')),
  customer_id         uuid references customers(id),
  email               citext,
  phone               text,
  first_name          text,
  items               jsonb not null default '[]'::jsonb,
  estimated_total     bigint not null default 0,
  hold_expires_at     timestamptz,
  last_activity_at    timestamptz not null default now(),
  abandoned_at        timestamptz,
  converted_booking_id uuid references bookings(id),
  recovery_touches    jsonb not null default '[]'::jsonb,
  attribution         jsonb,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index carts_abandoned_idx on carts (org_id, status, abandoned_at);

-- ---------------------------------------------------------------------
-- Waivers
-- ---------------------------------------------------------------------

create table waiver_templates (
  id                          uuid primary key default gen_random_uuid(),
  org_id                      uuid not null references organizations(id) on delete cascade,
  name                        text not null,
  version                     integer not null default 1,
  body                        text not null,
  fields                      jsonb not null default '[]'::jsonb,
  requires_guardian_for_minors boolean not null default true,
  minor_age_threshold         integer not null default 18,
  signature_scope             text not null default 'per_participant'
                                check (signature_scope in ('per_participant','per_booking')),
  validity_days               integer,
  product_ids                 uuid[] not null default '{}',
  status                      text not null default 'draft'
                                check (status in ('draft','active','retired')),
  published_at                timestamptz,
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now()
);

-- Signatures are append-only: they are legal records and are never updated.
create table waiver_signatures (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references organizations(id) on delete cascade,
  template_id         uuid not null references waiver_templates(id),
  template_version    integer not null,
  booking_id          uuid references bookings(id) on delete set null,
  participant_id      uuid references participants(id) on delete set null,
  customer_id         uuid references customers(id) on delete set null,
  signer_name         text not null,
  signer_email        citext,
  signer_date_of_birth date,
  guardian_name       text,
  signature_image_url text not null,
  answers             jsonb not null default '{}'::jsonb,
  signed_at           timestamptz not null default now(),
  ip_address          inet not null,
  user_agent          text not null,
  channel             text not null,
  expires_at          timestamptz,
  voided_at           timestamptz,
  created_at          timestamptz not null default now()
);
create index waiver_signatures_booking_idx on waiver_signatures (booking_id);

-- ---------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------

create table payments (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references organizations(id) on delete cascade,
  booking_id      uuid references bookings(id) on delete set null,
  customer_id     uuid references customers(id),
  location_id     uuid not null references locations(id),
  amount          bigint not null,
  currency        char(3) not null default 'USD',
  method          text not null,
  state           text not null default 'requires_payment',
  -- 'deposit_hold' authorizations are excluded from revenue reporting.
  intent          text not null default 'sale'
                    check (intent in ('sale','authorization','capture','deposit_hold')),
  releases_at     timestamptz,
  released_at     timestamptz,
  processor_ref   text,
  processor_fee   bigint not null default 0,
  net_amount      bigint not null default 0,
  card            jsonb,
  taken_by_user_id uuid references users(id),
  terminal_id     uuid,
  failure_reason  text,
  receipt_url     text,
  tip_amount      bigint not null default 0,
  payout_id       uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index payments_booking_idx on payments (booking_id);
create index payments_org_created_idx on payments (org_id, created_at desc);
create index payments_deposit_release_idx on payments (releases_at)
  where intent = 'deposit_hold' and released_at is null;

create table refunds (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references organizations(id) on delete cascade,
  payment_id      uuid not null references payments(id) on delete cascade,
  amount          bigint not null check (amount > 0),
  reason          text not null,
  by_user_id      uuid references users(id),
  processor_ref   text,
  state           text not null default 'pending' check (state in ('pending','succeeded','failed')),
  as_store_credit boolean not null default false,
  created_at      timestamptz not null default now()
);

create table disputes (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null references organizations(id) on delete cascade,
  payment_id           uuid not null references payments(id) on delete cascade,
  amount               bigint not null,
  reason               text not null,
  opened_at            timestamptz not null default now(),
  due_by               timestamptz not null,
  status               text not null default 'needs_response',
  evidence_submitted_at timestamptz
);

create table payouts (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references organizations(id) on delete cascade,
  amount         bigint not null,
  currency       char(3) not null default 'USD',
  status         text not null default 'pending',
  period_start   date not null,
  period_end     date not null,
  arrival_date   date not null,
  gross_sales    bigint not null default 0,
  refunds        bigint not null default 0,
  processor_fees bigint not null default 0,
  chargebacks    bigint not null default 0,
  tips           bigint not null default 0,
  adjustments    bigint not null default 0,
  net            bigint not null default 0,
  bank_last4     text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table tips (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references organizations(id) on delete cascade,
  booking_id      uuid not null references bookings(id) on delete cascade,
  payment_id      uuid not null references payments(id) on delete cascade,
  amount          bigint not null check (amount > 0),
  context         text not null
                    check (context in ('checkout','post_activity','pos','portal','qr')),
  preset_percent  numeric(5,2),
  staff_ids       uuid[] not null default '{}',
  distributed     boolean not null default false,
  distributed_at  timestamptz,
  created_at      timestamptz not null default now()
);

create table store_credits (
  id                    uuid primary key default gen_random_uuid(),
  org_id                uuid not null references organizations(id) on delete cascade,
  customer_id           uuid not null references customers(id) on delete cascade,
  original_amount       bigint not null,
  remaining_amount      bigint not null,
  issued_from_booking_id uuid references bookings(id),
  reason                text not null,
  expires_at            timestamptz,
  status                text not null default 'active',
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create table gift_cards (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null references organizations(id) on delete cascade,
  code                 text not null,
  initial_amount       bigint not null,
  remaining_amount     bigint not null,
  purchaser_customer_id uuid references customers(id),
  recipient_name       text,
  recipient_email      citext,
  message              text,
  deliver_at           timestamptz,
  delivered_at         timestamptz,
  expires_at           timestamptz,
  status               text not null default 'issued',
  product_ids          uuid[] not null default '{}',
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (org_id, code)
);

create table credit_redemptions (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references organizations(id) on delete cascade,
  store_credit_id uuid references store_credits(id) on delete cascade,
  gift_card_id   uuid references gift_cards(id) on delete cascade,
  booking_id     uuid not null references bookings(id) on delete cascade,
  amount         bigint not null check (amount > 0),
  created_at     timestamptz not null default now(),
  check (num_nonnulls(store_credit_id, gift_card_id) = 1)
);

create table saved_payment_methods (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references organizations(id) on delete cascade,
  customer_id      uuid not null references customers(id) on delete cascade,
  card             jsonb not null,
  processor_ref    text not null,
  is_default       boolean not null default false,
  expired_notified boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table terminals (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references organizations(id) on delete cascade,
  location_id  uuid not null references locations(id) on delete cascade,
  label        text not null,
  kind         text not null,
  serial       text,
  status       text not null default 'offline',
  last_seen_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Staff & scheduling
-- ---------------------------------------------------------------------

create table staff_members (
  id                    uuid primary key default gen_random_uuid(),
  org_id                uuid not null references organizations(id) on delete cascade,
  user_id               uuid references users(id) on delete set null,
  first_name            text not null,
  last_name             text not null,
  email                 citext,
  phone                 text,
  avatar_url            text,
  title                 text not null default '',
  location_ids          uuid[] not null default '{}',
  qualified_product_ids uuid[] not null default '{}',
  tags                  text[] not null default '{}',
  certifications        jsonb not null default '[]'::jsonb,
  employment_type       text not null default 'seasonal',
  pay_rate              bigint,
  pay_basis             text not null default 'hourly',
  weekly_availability   jsonb not null default '[]'::jsonb,
  max_hours_per_week    integer,
  status                text not null default 'active',
  tips_ytd              bigint not null default 0,
  rating                numeric(3,2),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create table time_off_requests (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references organizations(id) on delete cascade,
  staff_id        uuid not null references staff_members(id) on delete cascade,
  start_date      date not null,
  end_date        date not null,
  reason          text not null,
  status          text not null default 'pending' check (status in ('pending','approved','denied')),
  requested_at    timestamptz not null default now(),
  decided_by_user_id uuid references users(id)
);

create table shifts (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references organizations(id) on delete cascade,
  staff_id          uuid references staff_members(id) on delete set null,
  location_id       uuid not null references locations(id),
  start_at          timestamptz not null,
  end_at            timestamptz not null,
  role              text not null default '',
  session_ids       text[] not null default '{}',
  status            text not null default 'draft',
  open_to_staff_ids uuid[] not null default '{}',
  clock_in_at       timestamptz,
  clock_out_at      timestamptz,
  break_minutes     integer not null default 0,
  notes             text,
  created_by        text not null default 'manual' check (created_by in ('manual','agent','template')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index shifts_staff_start_idx on shifts (staff_id, start_at);

-- ---------------------------------------------------------------------
-- Marketing & growth
-- ---------------------------------------------------------------------

create table promo_codes (
  id                          uuid primary key default gen_random_uuid(),
  org_id                      uuid not null references organizations(id) on delete cascade,
  code                        citext not null,
  name                        text not null,
  discount                    jsonb not null,
  product_ids                 uuid[] not null default '{}',
  travel_start                date,
  travel_end                  date,
  redeem_start                timestamptz,
  redeem_end                  timestamptz,
  max_redemptions             integer,
  max_redemptions_per_customer integer,
  redemption_count            integer not null default 0,
  min_party_size              integer,
  min_order_value             bigint,
  sources                     text[] not null default '{}',
  visibility                  text not null default 'public',
  stackable                   boolean not null default false,
  active                      boolean not null default true,
  revenue_generated           bigint not null default 0,
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now(),
  unique (org_id, code)
);

create table flash_sales (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references organizations(id) on delete cascade,
  name              text not null,
  product_ids       uuid[] not null default '{}',
  discount          jsonb not null,
  starts_at         timestamptz not null,
  ends_at           timestamptz not null,
  travel_start      date,
  travel_end        date,
  inventory_cap     integer,
  sold_count        integer not null default 0,
  show_countdown    boolean not null default true,
  status            text not null default 'scheduled',
  revenue_generated bigint not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table recovery_campaigns (
  id                       uuid primary key default gen_random_uuid(),
  org_id                   uuid not null references organizations(id) on delete cascade,
  name                     text not null,
  product_ids              uuid[] not null default '{}',
  -- Ordered ladder: [{step, channel, delay_minutes, template_id, incentive}]
  touches                  jsonb not null default '[]'::jsonb,
  abandon_after_minutes    integer not null default 30,
  stop_within_hours_of_start integer not null default 24,
  active                   boolean not null default true,
  stats                    jsonb not null default '{}'::jsonb,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create table waitlist_configs (
  id                        uuid primary key default gen_random_uuid(),
  org_id                    uuid not null references organizations(id) on delete cascade,
  product_id                uuid not null references products(id) on delete cascade,
  enabled                   boolean not null default true,
  offer_window_minutes      integer not null default 60,
  batch_size                integer not null default 3,
  auto_offer_on_cancellation boolean not null default true,
  max_entries_per_session   integer,
  unique (product_id)
);

create table waitlist_entries (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references organizations(id) on delete cascade,
  product_id          uuid not null references products(id) on delete cascade,
  session_id          text references sessions(id) on delete cascade,
  desired_date        date,
  desired_time_of_day time,
  customer_id         uuid references customers(id),
  first_name          text not null,
  last_name           text not null,
  email               citext not null,
  phone               text,
  party_size          integer not null default 1,
  status              text not null default 'waiting'
                        check (status in ('waiting','offered','converted','expired','declined','cancelled')),
  notify_by           text[] not null default '{email}',
  position            integer not null default 0,
  offered_at          timestamptz,
  offer_expires_at    timestamptz,
  converted_booking_id uuid references bookings(id),
  notes               text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index waitlist_session_position_idx on waitlist_entries (session_id, position)
  where status = 'waiting';

create table affiliates (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references organizations(id) on delete cascade,
  name               text not null,
  company_name       text,
  email              citext not null,
  phone              text,
  kind               text not null default 'other',
  status             text not null default 'pending',
  ref_code           citext not null,
  commission         jsonb not null,
  product_ids        uuid[] not null default '{}',
  portal_enabled     boolean not null default false,
  payout_method      text not null default 'invoice',
  stats              jsonb not null default '{}'::jsonb,
  agreement_signed_at timestamptz,
  notes              text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (org_id, ref_code)
);

create table membership_plans (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references organizations(id) on delete cascade,
  name           text not null,
  description    text not null default '',
  price          bigint not null,
  billing_period text not null check (billing_period in ('monthly','quarterly','annual','one_time')),
  benefits       jsonb not null default '[]'::jsonb,
  product_ids    uuid[] not null default '{}',
  trial_days     integer,
  active         boolean not null default true,
  member_count   integer not null default 0,
  mrr            bigint not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table memberships (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references organizations(id) on delete cascade,
  plan_id        uuid not null references membership_plans(id),
  customer_id    uuid not null references customers(id) on delete cascade,
  status         text not null default 'active',
  started_at     timestamptz not null default now(),
  renews_at      timestamptz,
  cancelled_at   timestamptz,
  benefit_usage  jsonb not null default '{}'::jsonb,
  lifetime_value bigint not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Dynamic pricing
-- ---------------------------------------------------------------------

create table dynamic_pricing_configs (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references organizations(id) on delete cascade,
  product_id         uuid not null references products(id) on delete cascade,
  enabled            boolean not null default false,
  -- Hard guard rails as a percentage of list price; the engine never exits these.
  floor_bps          integer not null default 8000,
  ceiling_bps        integer not null default 13000,
  aggressiveness     numeric(3,2) not null default 0.5,
  signals            jsonb not null default '[]'::jsonb,
  freeze_within_hours integer not null default 6,
  round_to_cents     integer not null default 100,
  auto_apply         boolean not null default false,
  last_run_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (product_id),
  check (ceiling_bps > floor_bps)
);

create table price_recommendations (
  id                     text primary key,
  org_id                 uuid not null references organizations(id) on delete cascade,
  product_id             uuid not null references products(id) on delete cascade,
  session_id             text not null,
  rate_plan_id           uuid not null references rate_plans(id) on delete cascade,
  generated_at           timestamptz not null default now(),
  current_price          bigint not null,
  recommended_price      bigint not null,
  delta_bps              integer not null,
  confidence             numeric(4,3) not null,
  -- [{kind, label, contribution_bps, detail}] — the explainable "why".
  drivers                jsonb not null default '[]'::jsonb,
  projected_revenue_lift bigint not null default 0,
  status                 text not null default 'pending',
  applied_at             timestamptz,
  applied_by_user_id     uuid references users(id)
);
create index price_recs_pending_idx on price_recommendations (org_id, status, generated_at desc);

-- ---------------------------------------------------------------------
-- Connectivity: channels, apps, developer hub
-- ---------------------------------------------------------------------

create table channels (
  id                    uuid primary key default gen_random_uuid(),
  org_id                uuid not null references organizations(id) on delete cascade,
  key                   text not null,
  name                  text not null,
  logo_url              text,
  protocol              text not null default 'octo'
                          check (protocol in ('octo','native_api','ical','csv','manual')),
  status                text not null default 'not_connected',
  commission_bps        integer not null default 0,
  payment_model         text not null default 'ota_collects',
  connected_at          timestamptz,
  last_sync_at          timestamptz,
  sync_errors           integer not null default 0,
  sync_interval_minutes integer not null default 15,
  -- Encrypted at rest by the application layer; never returned to clients.
  credentials           jsonb,
  settings              jsonb not null default '{}'::jsonb,
  stats                 jsonb not null default '{}'::jsonb,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (org_id, key)
);

create table channel_listings (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references organizations(id) on delete cascade,
  channel_id          uuid not null references channels(id) on delete cascade,
  product_id          uuid not null references products(id) on delete cascade,
  external_product_id text,
  external_option_ids jsonb not null default '{}'::jsonb,
  status              text not null default 'draft',
  rejection_reason    text,
  last_pushed_at      timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (channel_id, product_id)
);

create table sync_events (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references organizations(id) on delete cascade,
  channel_id   uuid not null references channels(id) on delete cascade,
  at           timestamptz not null default now(),
  direction    text not null check (direction in ('push','pull')),
  kind         text not null,
  status       text not null check (status in ('success','partial','failed')),
  record_count integer not null default 0,
  duration_ms  integer not null default 0,
  message      text
);
create index sync_events_channel_at_idx on sync_events (channel_id, at desc);

create table app_installs (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references organizations(id) on delete cascade,
  app_key            text not null,
  status             text not null default 'installed',
  installed_by_user_id uuid references users(id),
  config             jsonb not null default '{}'::jsonb,
  credential_ref     text,
  last_run_at        timestamptz,
  run_count          integer not null default 0,
  error_count        integer not null default 0,
  last_error         text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (org_id, app_key)
);

create table api_keys (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references organizations(id) on delete cascade,
  label              text not null,
  -- Only the prefix is stored in the clear; the secret is hashed.
  prefix             text not null,
  secret_hash        text not null,
  scopes             text[] not null default '{}',
  environment        text not null default 'sandbox' check (environment in ('live','sandbox')),
  last_used_at       timestamptz,
  expires_at         timestamptz,
  created_by_user_id uuid references users(id),
  revoked_at         timestamptz,
  requests_24h       integer not null default 0,
  created_at         timestamptz not null default now()
);

create table webhook_endpoints (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references organizations(id) on delete cascade,
  url                 text not null,
  description         text,
  events              text[] not null default '{}',
  status              text not null default 'active',
  secret_prefix       text not null,
  secret_hash         text not null,
  success_count_24h   integer not null default 0,
  failure_count_24h   integer not null default 0,
  last_delivery_at    timestamptz,
  last_failure_reason text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create table webhook_deliveries (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references organizations(id) on delete cascade,
  endpoint_id   uuid not null references webhook_endpoints(id) on delete cascade,
  event         text not null,
  at            timestamptz not null default now(),
  status_code   integer,
  duration_ms   integer not null default 0,
  attempt       integer not null default 1,
  success       boolean not null default false,
  response_body text
);

-- ---------------------------------------------------------------------
-- Digital workforce
-- ---------------------------------------------------------------------

create table agents (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references organizations(id) on delete cascade,
  name          text not null,
  role          text not null,
  description   text not null default '',
  avatar_emoji  text not null default '🤖',
  status        text not null default 'draft',
  -- 'suggest' drafts, 'approve' executes on one click, 'auto' runs unattended.
  autonomy      text not null default 'suggest' check (autonomy in ('suggest','approve','auto')),
  allowed_tools text[] not null default '{}',
  -- Hard limits the agent cannot exceed regardless of autonomy.
  guardrails    jsonb not null default '{}'::jsonb,
  triggers      jsonb not null default '[]'::jsonb,
  instructions  text not null default '',
  stats         jsonb not null default '{}'::jsonb,
  last_run_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table agent_runs (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references organizations(id) on delete cascade,
  agent_id       uuid not null references agents(id) on delete cascade,
  started_at     timestamptz not null default now(),
  finished_at    timestamptz,
  triggered_by   text not null,
  trigger_detail text not null default '',
  status         text not null default 'running',
  -- Full reasoning + tool-call trace, rendered as the run timeline.
  steps          jsonb not null default '[]'::jsonb,
  summary        text,
  error          text,
  duration_ms    integer,
  tokens_used    integer
);
create index agent_runs_agent_started_idx on agent_runs (agent_id, started_at desc);

create table agent_tasks (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references organizations(id) on delete cascade,
  run_id           uuid not null references agent_runs(id) on delete cascade,
  agent_id         uuid not null references agents(id) on delete cascade,
  title            text not null,
  description      text not null default '',
  target_entity    text not null,
  target_id        text,
  proposed_change  jsonb,
  monetary_impact  bigint not null default 0,
  status           text not null default 'proposed'
                     check (status in ('proposed','approved','rejected','executed','failed','expired')),
  decided_by_user_id uuid references users(id),
  decided_at       timestamptz,
  executed_at      timestamptz,
  result           text,
  created_at       timestamptz not null default now()
);
create index agent_tasks_pending_idx on agent_tasks (org_id, status, created_at desc);

create table workflows (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references organizations(id) on delete cascade,
  name               text not null,
  description        text,
  status             text not null default 'draft',
  trigger            jsonb not null,
  nodes              jsonb not null default '[]'::jsonb,
  edges              jsonb not null default '[]'::jsonb,
  stats              jsonb not null default '{}'::jsonb,
  template_key       text,
  created_by_user_id uuid references users(id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table workflow_runs (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references organizations(id) on delete cascade,
  workflow_id     uuid not null references workflows(id) on delete cascade,
  started_at      timestamptz not null default now(),
  finished_at     timestamptz,
  status          text not null default 'running',
  trigger_payload jsonb not null default '{}'::jsonb,
  node_results    jsonb not null default '[]'::jsonb,
  error           text
);

-- ---------------------------------------------------------------------
-- Communications
-- ---------------------------------------------------------------------

create table message_templates (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null references organizations(id) on delete cascade,
  name                 text not null,
  channel              text not null check (channel in ('email','sms','whatsapp','push','in_app')),
  kind                 text not null,
  subject              text,
  body                 text not null,
  available_merge_tags text[] not null default '{}',
  product_ids          uuid[] not null default '{}',
  is_system            boolean not null default false,
  active               boolean not null default true,
  stats                jsonb not null default '{}'::jsonb,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create table automations (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references organizations(id) on delete cascade,
  template_id    uuid not null references message_templates(id) on delete cascade,
  name           text not null,
  channel        text not null,
  trigger        text not null,
  -- Negative fires before the anchor, positive after.
  offset_minutes integer not null default 0,
  product_ids    uuid[] not null default '{}',
  active         boolean not null default true,
  stats          jsonb not null default '{}'::jsonb,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table threads (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null references organizations(id) on delete cascade,
  customer_id          uuid not null references customers(id) on delete cascade,
  booking_id           uuid references bookings(id) on delete set null,
  channel              text not null,
  subject              text,
  last_message_at      timestamptz not null default now(),
  last_message_preview text not null default '',
  unread_count         integer not null default 0,
  status               text not null default 'open',
  assigned_user_id     uuid references users(id),
  agent_summary        text,
  tags                 text[] not null default '{}',
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index threads_org_last_message_idx on threads (org_id, last_message_at desc);

create table messages (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references organizations(id) on delete cascade,
  thread_id      uuid references threads(id) on delete cascade,
  channel        text not null,
  direction      text not null check (direction in ('outbound','inbound')),
  booking_id     uuid references bookings(id) on delete set null,
  customer_id    uuid references customers(id) on delete set null,
  template_id    uuid references message_templates(id),
  automation_id  uuid references automations(id),
  to_address     text not null,
  from_address   text not null,
  subject        text,
  -- Rendered body as actually sent; templates may change afterwards.
  body           text not null,
  status         text not null default 'queued',
  queued_at      timestamptz not null default now(),
  sent_at        timestamptz,
  delivered_at   timestamptz,
  opened_at      timestamptz,
  clicked_at     timestamptz,
  failed_at      timestamptz,
  failure_reason text,
  sent_by        text not null default 'system'
                   check (sent_by in ('system','automation','user','agent')),
  sent_by_user_id uuid references users(id)
);
create index messages_thread_idx on messages (thread_id, queued_at);
create index messages_booking_idx on messages (booking_id);

create table notifications (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references organizations(id) on delete cascade,
  user_id     uuid references users(id) on delete cascade,
  at          timestamptz not null default now(),
  kind        text not null,
  severity    text not null default 'info',
  title       text not null,
  body        text not null default '',
  href        text,
  read        boolean not null default false,
  entity_type text,
  entity_id   text
);
create index notifications_unread_idx on notifications (org_id, read, at desc);

-- ---------------------------------------------------------------------
-- Audit
-- ---------------------------------------------------------------------

create table audit_events (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references organizations(id) on delete cascade,
  at          timestamptz not null default now(),
  actor_id    text,
  actor_name  text not null,
  actor_type  text not null check (actor_type in ('user','guest','system','agent','channel')),
  action      text not null,
  entity_type text not null,
  entity_id   text not null,
  summary     text not null,
  metadata    jsonb
);
create index audit_events_entity_idx on audit_events (org_id, entity_type, entity_id, at desc);

-- ---------------------------------------------------------------------
-- Row level security
--
-- Every table is locked to the org in the request's JWT claim. The application
-- never has to remember a WHERE clause for tenancy.
-- ---------------------------------------------------------------------

create or replace function current_org_id() returns uuid
language sql stable as $$
  select nullif(current_setting('app.current_org_id', true), '')::uuid
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'locations','location_closures','roles','users','tax_rates','fees','policies',
    'product_categories','products','rate_plans','add_ons','pricing_schedules',
    'availability_rules','sessions','availability_blocks',
    'resource_types','resources','resource_assignments','maintenance_windows','damage_reports',
    'customers','segments','reviews',
    'bookings','booking_items','booking_lines','booking_add_ons','participants',
    'booking_notes','carts',
    'waiver_templates','waiver_signatures',
    'payments','refunds','disputes','payouts','tips','store_credits','gift_cards',
    'credit_redemptions','saved_payment_methods','terminals',
    'staff_members','time_off_requests','shifts',
    'promo_codes','flash_sales','recovery_campaigns','waitlist_configs','waitlist_entries',
    'affiliates','membership_plans','memberships',
    'dynamic_pricing_configs','price_recommendations',
    'channels','channel_listings','sync_events','app_installs',
    'api_keys','webhook_endpoints','webhook_deliveries',
    'agents','agent_runs','agent_tasks','workflows','workflow_runs',
    'message_templates','automations','threads','messages','notifications','audit_events'
  ]
  loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy tenant_isolation on %I using (org_id = current_org_id()) with check (org_id = current_org_id())',
      t
    );
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Reporting views
-- ---------------------------------------------------------------------

-- Revenue excludes deposit authorizations and pass-through tax, which is the
-- number operators actually recognise as theirs.
create view v_booking_revenue as
select
  b.org_id,
  b.id                                          as booking_id,
  b.created_at::date                            as booked_date,
  b.start_at::date                              as travel_date,
  b.source,
  b.channel_id,
  b.status,
  (b.totals->>'subtotal')::bigint               as subtotal,
  (b.totals->>'addOnsTotal')::bigint            as addons,
  (b.totals->>'discountTotal')::bigint          as discounts,
  (b.totals->>'feesTotal')::bigint              as fees,
  (b.totals->>'taxTotal')::bigint               as taxes,
  (b.totals->>'tipTotal')::bigint               as tips,
  (b.totals->>'refundedTotal')::bigint          as refunds,
    (b.totals->>'subtotal')::bigint
  + (b.totals->>'addOnsTotal')::bigint
  - (b.totals->>'discountTotal')::bigint
  - (b.totals->>'refundedTotal')::bigint        as net_revenue
from bookings b
where b.status not in ('pending','hold');

create view v_session_utilization as
select
  s.org_id,
  s.product_id,
  s.start_at::date as travel_date,
  count(*)                                        as sessions,
  sum(s.capacity)                                 as capacity,
  sum(s.booked)                                   as booked,
  case when sum(s.capacity) > 0
       then sum(s.booked)::numeric / sum(s.capacity)
       else 0 end                                 as utilization
from sessions s
where s.status in ('scheduled','sold_out','completed')
group by s.org_id, s.product_id, s.start_at::date;

create view v_resource_utilization as
select
  r.org_id,
  r.resource_type_id,
  r.id                as resource_id,
  r.name,
  r.status,
  count(ra.id)        as assignments,
  coalesce(sum(extract(epoch from (ra.end_at - ra.start_at)) / 3600), 0) as hours_out
from resources r
left join resource_assignments ra
  on ra.resource_id = r.id and ra.status <> 'released'
group by r.org_id, r.resource_type_id, r.id, r.name, r.status;
