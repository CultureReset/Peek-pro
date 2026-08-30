import type { ID } from '../primitives';
import type { OrgVertical, PlanTier } from '../domain/org';

/**
 * The module registry is the backbone of the dashboard's modularity.
 *
 * Nothing about navigation, permissions or feature availability is hardcoded in
 * a component. Every module declares itself here; the shell renders nav from
 * this list, route guards check it, the command palette indexes it, and the
 * onboarding checklist deep-links into it. Adding a module to the product is a
 * matter of appending one descriptor and dropping in a route.
 */
export interface ModuleDescriptor {
  key: ModuleKey;
  label: string;
  /** Short label used by the mobile bottom bar where space is tight. */
  shortLabel?: string;
  description: string;
  href: string;
  /** Icon name resolved against lucide-react by the UI layer. */
  icon: string;
  group: ModuleGroup;
  order: number;
  /** Permission required to see the module at all. */
  permission: string;
  /** Org feature flags that must all be on. Empty means always available. */
  requiredFeatures: string[];
  /** Minimum plan tier. */
  minPlan: PlanTier;
  /** Verticals this module is relevant to. Empty means all. */
  verticals: OrgVertical[];
  /** Sub-navigation rendered as tabs inside the module. */
  tabs?: ModuleTab[];
  /** Show in the mobile bottom navigation. At most five should set this. */
  mobilePrimary?: boolean;
  /** Marks modules shipped in the current release for the "New" pip. */
  isNew?: boolean;
  /** Keywords that make the module findable in the command palette. */
  keywords: string[];
}

export interface ModuleTab {
  key: string;
  label: string;
  href: string;
  permission?: string;
  requiredFeatures?: string[];
  isNew?: boolean;
}

export type ModuleGroup = 'operate' | 'sell' | 'grow' | 'connect' | 'analyze' | 'configure';

export type ModuleKey =
  | 'home'
  | 'bookings'
  | 'calendar'
  | 'manifest'
  | 'pos'
  | 'resources'
  | 'staff'
  | 'catalog'
  | 'pricing'
  | 'availability'
  | 'customers'
  | 'waivers'
  | 'payments'
  | 'reports'
  | 'marketing'
  | 'waitlists'
  | 'affiliates'
  | 'memberships'
  | 'communications'
  | 'channels'
  | 'apps'
  | 'workforce'
  | 'developers'
  | 'settings';

export const MODULE_GROUPS: { key: ModuleGroup; label: string; order: number }[] = [
  { key: 'operate', label: 'Operate', order: 1 },
  { key: 'sell', label: 'Sell', order: 2 },
  { key: 'grow', label: 'Grow', order: 3 },
  { key: 'connect', label: 'Connect', order: 4 },
  { key: 'analyze', label: 'Analyze', order: 5 },
  { key: 'configure', label: 'Configure', order: 6 },
];

export const MODULES: ModuleDescriptor[] = [
  {
    key: 'home',
    label: 'Dashboard',
    shortLabel: 'Home',
    description: 'Today at a glance: revenue, departures, alerts and what needs a decision.',
    href: '/',
    icon: 'LayoutDashboard',
    group: 'operate',
    order: 1,
    permission: 'home:view',
    requiredFeatures: [],
    minPlan: 'starter',
    verticals: [],
    mobilePrimary: true,
    keywords: ['overview', 'today', 'kpi', 'summary', 'start'],
  },
  {
    key: 'bookings',
    label: 'Bookings',
    description: 'Every reservation, with search, bulk actions, refunds and rescheduling.',
    href: '/bookings',
    icon: 'Ticket',
    group: 'operate',
    order: 2,
    permission: 'bookings:view',
    requiredFeatures: [],
    minPlan: 'starter',
    verticals: [],
    mobilePrimary: true,
    tabs: [
      { key: 'all', label: 'All bookings', href: '/bookings' },
      { key: 'today', label: 'Today', href: '/bookings?range=today' },
      { key: 'upcoming', label: 'Upcoming', href: '/bookings?range=upcoming' },
      { key: 'unpaid', label: 'Balance due', href: '/bookings?payment=unpaid' },
      { key: 'cancelled', label: 'Cancelled', href: '/bookings?status=cancelled' },
      { key: 'carts', label: 'Abandoned carts', href: '/bookings/carts' },
    ],
    keywords: ['reservations', 'orders', 'guests', 'refund', 'reschedule'],
  },
  {
    key: 'calendar',
    label: 'Calendar',
    description: 'Day, week and month views of departures, capacity and blocks.',
    href: '/calendar',
    icon: 'CalendarDays',
    group: 'operate',
    order: 3,
    permission: 'calendar:view',
    requiredFeatures: [],
    minPlan: 'starter',
    verticals: [],
    mobilePrimary: true,
    keywords: ['schedule', 'availability', 'departures', 'sessions'],
  },
  {
    key: 'manifest',
    label: 'Manifest',
    description: 'Run-sheet for the day with check-in, waivers and resource handover.',
    href: '/manifest',
    icon: 'ClipboardCheck',
    group: 'operate',
    order: 4,
    permission: 'manifest:view',
    requiredFeatures: [],
    minPlan: 'starter',
    verticals: [],
    mobilePrimary: true,
    keywords: ['check in', 'roster', 'run sheet', 'arrivals', 'qr'],
  },
  {
    key: 'pos',
    label: 'Point of Sale',
    shortLabel: 'POS',
    description: 'Walk-up sales, gear handover and tap-to-pay in one flow.',
    href: '/pos',
    icon: 'ScanLine',
    group: 'operate',
    order: 5,
    permission: 'pos:view',
    requiredFeatures: ['pos'],
    minPlan: 'growth',
    verticals: [],
    keywords: ['walk up', 'register', 'terminal', 'tap to pay', 'counter'],
  },
  {
    key: 'resources',
    label: 'Resources',
    description: 'Fleet and equipment inventory, assignment, maintenance and damage.',
    href: '/resources',
    icon: 'Package',
    group: 'operate',
    order: 6,
    permission: 'resources:view',
    requiredFeatures: [],
    minPlan: 'starter',
    verticals: ['rentals', 'tours', 'activities', 'transportation'],
    tabs: [
      { key: 'inventory', label: 'Inventory', href: '/resources' },
      { key: 'assignments', label: 'Assignments', href: '/resources/assignments' },
      { key: 'maintenance', label: 'Maintenance', href: '/resources/maintenance' },
      { key: 'damage', label: 'Damage reports', href: '/resources/damage' },
    ],
    keywords: ['equipment', 'fleet', 'gear', 'inventory', 'bikes', 'kayaks', 'assignment'],
  },
  {
    key: 'staff',
    label: 'Staff',
    description: 'Guides, shifts, qualifications and automated scheduling.',
    href: '/staff',
    icon: 'Users',
    group: 'operate',
    order: 7,
    permission: 'staff:view',
    requiredFeatures: [],
    minPlan: 'growth',
    verticals: [],
    tabs: [
      { key: 'roster', label: 'Roster', href: '/staff' },
      { key: 'schedule', label: 'Schedule', href: '/staff/schedule' },
      { key: 'timeoff', label: 'Time off', href: '/staff/time-off' },
    ],
    keywords: ['guides', 'shifts', 'scheduling', 'team', 'employees'],
  },

  {
    key: 'catalog',
    label: 'Products',
    description: 'Rentals, tours and activities with rates, add-ons and policies.',
    href: '/catalog',
    icon: 'Boxes',
    group: 'sell',
    order: 1,
    permission: 'catalog:view',
    requiredFeatures: [],
    minPlan: 'starter',
    verticals: [],
    tabs: [
      { key: 'products', label: 'Products', href: '/catalog' },
      { key: 'addons', label: 'Add-ons', href: '/catalog/add-ons' },
      { key: 'categories', label: 'Categories', href: '/catalog/categories' },
    ],
    keywords: ['products', 'activities', 'rentals', 'tours', 'rates', 'add-ons'],
  },
  {
    key: 'availability',
    label: 'Availability',
    description: 'Recurring schedules, seasons, capacity overrides and blocks.',
    href: '/availability',
    icon: 'CalendarClock',
    group: 'sell',
    order: 2,
    permission: 'availability:view',
    requiredFeatures: [],
    minPlan: 'starter',
    verticals: [],
    keywords: ['schedules', 'seasons', 'capacity', 'blocks', 'hours'],
  },
  {
    key: 'pricing',
    label: 'Pricing',
    description: 'Pricing schedules, seasonal rules and AI dynamic pricing.',
    href: '/pricing',
    icon: 'TrendingUp',
    group: 'sell',
    order: 3,
    permission: 'pricing:view',
    requiredFeatures: [],
    minPlan: 'growth',
    verticals: [],
    isNew: true,
    tabs: [
      { key: 'schedules', label: 'Pricing schedules', href: '/pricing' },
      { key: 'dynamic', label: 'Dynamic pricing', href: '/pricing/dynamic', isNew: true },
      { key: 'recommendations', label: 'Recommendations', href: '/pricing/recommendations' },
    ],
    keywords: ['rates', 'dynamic', 'seasonal', 'yield', 'revenue management'],
  },
  {
    key: 'pos',
    label: 'Point of Sale',
    shortLabel: 'POS',
    description: 'Walk-up sales and gear handover.',
    href: '/pos',
    icon: 'ScanLine',
    group: 'sell',
    order: 4,
    permission: 'pos:view',
    requiredFeatures: ['pos'],
    minPlan: 'growth',
    verticals: [],
    keywords: ['walk up', 'register'],
  },
  {
    key: 'customers',
    label: 'Customers',
    description: 'Guest profiles, history, lifetime value and segments.',
    href: '/customers',
    icon: 'Contact',
    group: 'sell',
    order: 5,
    permission: 'customers:view',
    requiredFeatures: [],
    minPlan: 'starter',
    verticals: [],
    tabs: [
      { key: 'all', label: 'All customers', href: '/customers' },
      { key: 'segments', label: 'Segments', href: '/customers/segments' },
      { key: 'reviews', label: 'Reviews', href: '/customers/reviews' },
    ],
    keywords: ['guests', 'crm', 'contacts', 'ltv', 'segments'],
  },
  {
    key: 'waivers',
    label: 'Waivers',
    description: 'Digital liability templates and every signed document.',
    href: '/waivers',
    icon: 'FileSignature',
    group: 'sell',
    order: 6,
    permission: 'waivers:view',
    requiredFeatures: ['waivers'],
    minPlan: 'starter',
    verticals: [],
    tabs: [
      { key: 'signed', label: 'Signed', href: '/waivers' },
      { key: 'templates', label: 'Templates', href: '/waivers/templates' },
    ],
    keywords: ['liability', 'signatures', 'release', 'legal', 'esign'],
  },
  {
    key: 'payments',
    label: 'Payments',
    description: 'Transactions, deposits, refunds, disputes, tips and payouts.',
    href: '/payments',
    icon: 'CreditCard',
    group: 'sell',
    order: 7,
    permission: 'payments:view',
    requiredFeatures: [],
    minPlan: 'starter',
    verticals: [],
    tabs: [
      { key: 'transactions', label: 'Transactions', href: '/payments' },
      { key: 'deposits', label: 'Deposits & holds', href: '/payments/deposits' },
      { key: 'payouts', label: 'Payouts', href: '/payments/payouts' },
      { key: 'tips', label: 'Tips', href: '/payments/tips' },
      { key: 'disputes', label: 'Disputes', href: '/payments/disputes' },
      { key: 'giftcards', label: 'Gift cards & credit', href: '/payments/gift-cards' },
    ],
    keywords: ['transactions', 'refunds', 'payouts', 'deposits', 'tips', 'stripe', 'disputes'],
  },

  {
    key: 'marketing',
    label: 'Marketing',
    description: 'Abandoned booking recovery, promo codes, flash sales and gift cards.',
    href: '/marketing',
    icon: 'Megaphone',
    group: 'grow',
    order: 1,
    permission: 'marketing:view',
    requiredFeatures: [],
    minPlan: 'growth',
    verticals: [],
    isNew: true,
    tabs: [
      { key: 'overview', label: 'Overview', href: '/marketing' },
      { key: 'abandoned', label: 'Abandoned bookings', href: '/marketing/abandoned', isNew: true },
      { key: 'promos', label: 'Promo codes', href: '/marketing/promo-codes' },
      { key: 'flash', label: 'Flash sales', href: '/marketing/flash-sales' },
    ],
    keywords: ['promotions', 'discounts', 'campaigns', 'abandoned cart', 'recovery', 'flash sale'],
  },
  {
    key: 'waitlists',
    label: 'Waitlists',
    description: 'Automated waitlists that refill every cancellation.',
    href: '/waitlists',
    icon: 'ListOrdered',
    group: 'grow',
    order: 2,
    permission: 'waitlists:view',
    requiredFeatures: ['waitlists'],
    minPlan: 'growth',
    verticals: [],
    isNew: true,
    keywords: ['waitlist', 'sold out', 'queue', 'standby'],
  },
  {
    key: 'affiliates',
    label: 'Affiliate Hub',
    shortLabel: 'Affiliates',
    description: 'Referral partners, commissions and payouts.',
    href: '/affiliates',
    icon: 'Handshake',
    group: 'grow',
    order: 3,
    permission: 'affiliates:view',
    requiredFeatures: ['affiliates'],
    minPlan: 'pro',
    verticals: [],
    isNew: true,
    keywords: ['partners', 'referrals', 'commission', 'hotels', 'concierge'],
  },
  {
    key: 'memberships',
    label: 'Memberships',
    description: 'Recurring passes with benefits, allowances and MRR.',
    href: '/memberships',
    icon: 'BadgeCheck',
    group: 'grow',
    order: 4,
    permission: 'memberships:view',
    requiredFeatures: ['memberships'],
    minPlan: 'pro',
    verticals: [],
    keywords: ['passes', 'subscription', 'recurring', 'mrr', 'loyalty'],
  },
  {
    key: 'communications',
    label: 'Communications',
    shortLabel: 'Inbox',
    description: 'Guest messaging, templates and lifecycle automations.',
    href: '/communications',
    icon: 'MessagesSquare',
    group: 'grow',
    order: 5,
    permission: 'communications:view',
    requiredFeatures: [],
    minPlan: 'starter',
    verticals: [],
    tabs: [
      { key: 'inbox', label: 'Inbox', href: '/communications' },
      { key: 'templates', label: 'Templates', href: '/communications/templates' },
      { key: 'automations', label: 'Automations', href: '/communications/automations' },
    ],
    keywords: ['email', 'sms', 'whatsapp', 'messages', 'inbox', 'templates', 'reminders'],
  },

  {
    key: 'channels',
    label: 'Channels',
    description: 'OTA distribution over OCTO with live availability and rate sync.',
    href: '/channels',
    icon: 'Share2',
    group: 'connect',
    order: 1,
    permission: 'channels:view',
    requiredFeatures: ['channels'],
    minPlan: 'growth',
    verticals: [],
    tabs: [
      { key: 'connections', label: 'Connections', href: '/channels' },
      { key: 'listings', label: 'Listings', href: '/channels/listings' },
      { key: 'sync', label: 'Sync log', href: '/channels/sync' },
    ],
    keywords: ['ota', 'viator', 'getyourguide', 'expedia', 'octo', 'distribution', 'resellers'],
  },
  {
    key: 'apps',
    label: 'App Store',
    shortLabel: 'Apps',
    description: 'Universal connectivity: install integrations in a few clicks.',
    href: '/apps',
    icon: 'Grid3x3',
    group: 'connect',
    order: 2,
    permission: 'apps:view',
    requiredFeatures: [],
    minPlan: 'starter',
    verticals: [],
    isNew: true,
    tabs: [
      { key: 'browse', label: 'Browse', href: '/apps' },
      { key: 'installed', label: 'Installed', href: '/apps/installed' },
      { key: 'workflows', label: 'Workflows', href: '/apps/workflows', isNew: true },
    ],
    keywords: ['integrations', 'mailchimp', 'quickbooks', 'klaviyo', 'zapier', 'n8n', 'connect'],
  },
  {
    key: 'workforce',
    label: 'Digital Workforce',
    shortLabel: 'Agents',
    description: 'AI agents that execute operational work with guard rails.',
    href: '/workforce',
    icon: 'Bot',
    group: 'connect',
    order: 3,
    permission: 'workforce:view',
    requiredFeatures: ['digital_workforce'],
    minPlan: 'pro',
    verticals: [],
    isNew: true,
    tabs: [
      { key: 'agents', label: 'Agents', href: '/workforce' },
      { key: 'approvals', label: 'Approvals', href: '/workforce/approvals' },
      { key: 'runs', label: 'Run history', href: '/workforce/runs' },
    ],
    keywords: ['ai', 'agents', 'automation', 'digital workforce', 'tasks', 'copilot'],
  },
  {
    key: 'developers',
    label: 'Developer Hub',
    shortLabel: 'Developers',
    description: 'API keys, webhooks, OCTO endpoints and data exports.',
    href: '/developers',
    icon: 'Code2',
    group: 'connect',
    order: 4,
    permission: 'developers:view',
    requiredFeatures: [],
    minPlan: 'pro',
    verticals: [],
    tabs: [
      { key: 'keys', label: 'API keys', href: '/developers' },
      { key: 'webhooks', label: 'Webhooks', href: '/developers/webhooks' },
      { key: 'reference', label: 'API reference', href: '/developers/reference' },
    ],
    keywords: ['api', 'webhooks', 'keys', 'octo', 'export', 'data warehouse', 'developers'],
  },

  {
    key: 'reports',
    label: 'Reports',
    description: 'Revenue, channel mix, utilization, pacing and staff performance.',
    href: '/reports',
    icon: 'BarChart3',
    group: 'analyze',
    order: 1,
    permission: 'reports:view',
    requiredFeatures: [],
    minPlan: 'starter',
    verticals: [],
    mobilePrimary: true,
    tabs: [
      { key: 'overview', label: 'Overview', href: '/reports' },
      { key: 'revenue', label: 'Revenue', href: '/reports/revenue' },
      { key: 'products', label: 'Products', href: '/reports/products' },
      { key: 'channels', label: 'Channels', href: '/reports/channels' },
      { key: 'utilization', label: 'Utilization', href: '/reports/utilization' },
      { key: 'pacing', label: 'Pacing', href: '/reports/pacing' },
    ],
    keywords: ['analytics', 'revenue', 'insights', 'export', 'charts', 'performance'],
  },

  {
    key: 'settings',
    label: 'Settings',
    description: 'Company, locations, users, taxes, fees, policies and booking flow.',
    href: '/settings',
    icon: 'Settings',
    group: 'configure',
    order: 1,
    permission: 'settings:view',
    requiredFeatures: [],
    minPlan: 'starter',
    verticals: [],
    tabs: [
      { key: 'company', label: 'Company', href: '/settings' },
      { key: 'locations', label: 'Locations', href: '/settings/locations' },
      { key: 'users', label: 'Users & roles', href: '/settings/users' },
      { key: 'taxes', label: 'Taxes & fees', href: '/settings/taxes-fees' },
      { key: 'policies', label: 'Policies', href: '/settings/policies' },
      { key: 'bookingflow', label: 'Booking flow', href: '/settings/booking-flow' },
      { key: 'modules', label: 'Modules', href: '/settings/modules' },
    ],
    keywords: ['configuration', 'company', 'users', 'roles', 'taxes', 'fees', 'policies', 'brand'],
  },
];

const PLAN_RANK: Record<PlanTier, number> = {
  starter: 0,
  growth: 1,
  pro: 2,
  enterprise: 3,
};

export interface ModuleAccessContext {
  vertical: OrgVertical;
  plan: PlanTier;
  features: Record<string, boolean>;
  permissions: string[];
}

/** `*`, `module:*` and exact matches all grant access. */
export function hasPermission(permissions: string[], required: string): boolean {
  if (permissions.includes('*')) return true;
  if (permissions.includes(required)) return true;
  const [moduleKey] = required.split(':');
  return permissions.includes(`${moduleKey}:*`);
}

export function isModuleAvailable(
  module: ModuleDescriptor,
  ctx: ModuleAccessContext,
): boolean {
  if (PLAN_RANK[ctx.plan] < PLAN_RANK[module.minPlan]) return false;
  if (module.verticals.length > 0 && !module.verticals.includes(ctx.vertical)) return false;
  if (module.requiredFeatures.some((f) => ctx.features[f] !== true)) return false;
  return hasPermission(ctx.permissions, module.permission);
}

/** Reason a module is locked, used to render the upsell state rather than hiding it. */
export function moduleLockReason(
  module: ModuleDescriptor,
  ctx: ModuleAccessContext,
): 'plan' | 'feature' | 'permission' | 'vertical' | null {
  if (PLAN_RANK[ctx.plan] < PLAN_RANK[module.minPlan]) return 'plan';
  if (module.verticals.length > 0 && !module.verticals.includes(ctx.vertical)) return 'vertical';
  if (module.requiredFeatures.some((f) => ctx.features[f] !== true)) return 'feature';
  if (!hasPermission(ctx.permissions, module.permission)) return 'permission';
  return null;
}

/** Deduplicated, access-filtered, sorted navigation for the shell. */
export function getNavigation(ctx: ModuleAccessContext): NavGroup[] {
  const seen = new Set<string>();
  const groups: NavGroup[] = MODULE_GROUPS.slice()
    .sort((a, b) => a.order - b.order)
    .map((g) => ({ ...g, modules: [] as ModuleDescriptor[] }));

  const byKey = new Map(groups.map((g) => [g.key, g]));

  for (const module of [...MODULES].sort((a, b) => a.order - b.order)) {
    // A module may appear in several groups in the source list (POS is both an
    // Operate and a Sell concern); the first group wins in the nav.
    if (seen.has(module.key)) continue;
    if (!isModuleAvailable(module, ctx)) continue;
    seen.add(module.key);
    byKey.get(module.group)?.modules.push(module);
  }

  return groups.filter((g) => g.modules.length > 0);
}

export interface NavGroup {
  key: ModuleGroup;
  label: string;
  order: number;
  modules: ModuleDescriptor[];
}

export function getMobileNavigation(ctx: ModuleAccessContext): ModuleDescriptor[] {
  const seen = new Set<string>();
  return MODULES.filter((m) => {
    if (seen.has(m.key) || !m.mobilePrimary) return false;
    if (!isModuleAvailable(m, ctx)) return false;
    seen.add(m.key);
    return true;
  })
    .sort((a, b) => a.order - b.order)
    .slice(0, 4);
}

export function findModule(key: ModuleKey): ModuleDescriptor | undefined {
  return MODULES.find((m) => m.key === key);
}

/** Resolve the active module from a pathname, longest-prefix wins. */
export function moduleForPath(pathname: string): ModuleDescriptor | undefined {
  const candidates = MODULES.filter(
    (m) => pathname === m.href || (m.href !== '/' && pathname.startsWith(`${m.href}/`)),
  );
  if (candidates.length === 0) {
    return pathname === '/' ? findModule('home') : undefined;
  }
  return candidates.sort((a, b) => b.href.length - a.href.length)[0];
}

export function visibleTabs(module: ModuleDescriptor, ctx: ModuleAccessContext): ModuleTab[] {
  return (module.tabs ?? []).filter((tab) => {
    if (tab.permission && !hasPermission(ctx.permissions, tab.permission)) return false;
    if (tab.requiredFeatures?.some((f) => ctx.features[f] !== true)) return false;
    return true;
  });
}

/** Flattened index for the command palette. */
export interface CommandEntry {
  id: ID;
  label: string;
  section: string;
  href: string;
  icon: string;
  keywords: string[];
}

export function buildCommandIndex(ctx: ModuleAccessContext): CommandEntry[] {
  const entries: CommandEntry[] = [];
  const seen = new Set<string>();

  for (const module of MODULES) {
    if (seen.has(module.key) || !isModuleAvailable(module, ctx)) continue;
    seen.add(module.key);

    entries.push({
      id: module.key,
      label: module.label,
      section: 'Go to',
      href: module.href,
      icon: module.icon,
      keywords: module.keywords,
    });

    for (const tab of visibleTabs(module, ctx)) {
      if (tab.href === module.href) continue;
      entries.push({
        id: `${module.key}:${tab.key}`,
        label: `${module.label} → ${tab.label}`,
        section: 'Go to',
        href: tab.href,
        icon: module.icon,
        keywords: [...module.keywords, tab.label.toLowerCase()],
      });
    }
  }

  return entries;
}
