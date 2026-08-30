import { Badge, Card, CardBody, CardHeader, PageHeader } from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';

export const metadata = { title: 'API reference' };

interface Endpoint {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  summary: string;
  scope: string;
}

/**
 * API reference.
 *
 * These are the routes this replica actually implements or models, grouped the
 * way an integrator thinks: read the catalog, check availability, create a
 * booking, then subscribe to what happens next.
 */
const GROUPS: { name: string; description: string; endpoints: Endpoint[] }[] = [
  {
    name: 'Catalog',
    description: 'Products, rate plans and add-ons. Cache these — they change rarely.',
    endpoints: [
      { method: 'GET', path: '/v1/products', summary: 'List sellable products', scope: 'products:read' },
      { method: 'GET', path: '/v1/products/{id}', summary: 'Fetch one product with rate plans and add-ons', scope: 'products:read' },
      { method: 'GET', path: '/v1/rate-plans', summary: 'List rate plans, including duration ladders', scope: 'products:read' },
      { method: 'GET', path: '/v1/add-ons', summary: 'List add-ons and their pricing basis', scope: 'products:read' },
    ],
  },
  {
    name: 'Availability',
    description: 'Expanded from recurring rules on demand. Never cache for longer than a minute.',
    endpoints: [
      { method: 'GET', path: '/v1/availability', summary: 'Bookable slots for a product and date range', scope: 'availability:read' },
      { method: 'GET', path: '/v1/availability/calendar', summary: 'Day-level capacity summary', scope: 'availability:read' },
      { method: 'POST', path: '/v1/availability/blocks', summary: 'Block capacity without a booking', scope: 'availability:write' },
    ],
  },
  {
    name: 'Pricing',
    description: 'Resolve a price the way the booking flow would, including every rule that fired.',
    endpoints: [
      { method: 'POST', path: '/v1/pricing/quote', summary: 'Price a prospective booking with a full breakdown', scope: 'pricing:read' },
      { method: 'GET', path: '/v1/pricing/recommendations', summary: 'Current dynamic pricing recommendations', scope: 'pricing:read' },
      { method: 'POST', path: '/v1/pricing/recommendations/{id}/apply', summary: 'Apply a recommendation', scope: 'pricing:write' },
    ],
  },
  {
    name: 'Bookings',
    description: 'The transactional core. Every mutation is idempotent on the Idempotency-Key header.',
    endpoints: [
      { method: 'GET', path: '/v1/bookings', summary: 'List bookings with filters', scope: 'bookings:read' },
      { method: 'GET', path: '/v1/bookings/{id}', summary: 'Fetch a booking with items, participants and totals', scope: 'bookings:read' },
      { method: 'POST', path: '/v1/bookings', summary: 'Create a booking', scope: 'bookings:write' },
      { method: 'PATCH', path: '/v1/bookings/{id}', summary: 'Update guest details or custom fields', scope: 'bookings:write' },
      { method: 'GET', path: '/v1/bookings/{id}/cancellation-quote', summary: 'What a cancellation would refund', scope: 'bookings:read' },
      { method: 'POST', path: '/v1/bookings/{id}/cancel', summary: 'Cancel and apply the policy', scope: 'bookings:write' },
      { method: 'POST', path: '/v1/bookings/{id}/reschedule', summary: 'Move to a new slot', scope: 'bookings:write' },
      { method: 'POST', path: '/v1/bookings/{id}/check-in', summary: 'Check the party in', scope: 'bookings:write' },
    ],
  },
  {
    name: 'Resources',
    description: 'Physical inventory and its assignments.',
    endpoints: [
      { method: 'GET', path: '/v1/resources', summary: 'List units with status and condition', scope: 'resources:read' },
      { method: 'GET', path: '/v1/resources/availability', summary: 'Free units for a time window', scope: 'resources:read' },
      { method: 'POST', path: '/v1/bookings/{id}/assignments', summary: 'Assign or override resources', scope: 'resources:write' },
    ],
  },
  {
    name: 'Payments',
    description: 'Charges, refunds and deposit holds. Amounts are integer minor units.',
    endpoints: [
      { method: 'GET', path: '/v1/payments', summary: 'List payments', scope: 'payments:read' },
      { method: 'POST', path: '/v1/payments', summary: 'Take a payment against a booking', scope: 'payments:write' },
      { method: 'POST', path: '/v1/payments/{id}/refund', summary: 'Refund in cash or store credit', scope: 'payments:write' },
      { method: 'POST', path: '/v1/payments/{id}/release-hold', summary: 'Void a deposit authorization', scope: 'payments:write' },
      { method: 'GET', path: '/v1/payouts', summary: 'List settlements with reconciliation', scope: 'payments:read' },
    ],
  },
  {
    name: 'Customers & waivers',
    description: 'Guest records and executed liability documents.',
    endpoints: [
      { method: 'GET', path: '/v1/customers', summary: 'List or search guests', scope: 'customers:read' },
      { method: 'POST', path: '/v1/customers', summary: 'Create a guest', scope: 'customers:write' },
      { method: 'GET', path: '/v1/segments/{id}/members', summary: 'Evaluate a segment', scope: 'customers:read' },
      { method: 'GET', path: '/v1/waivers/signatures', summary: 'List signatures', scope: 'waivers:read' },
      { method: 'POST', path: '/v1/waivers/signatures', summary: 'Record a signature', scope: 'waivers:write' },
    ],
  },
  {
    name: 'OCTO',
    description: 'The Open Connectivity for Tours & Activities supplier endpoints, for OTA partners.',
    endpoints: [
      { method: 'GET', path: '/octo/products', summary: 'OCTO product catalog', scope: 'octo:read' },
      { method: 'POST', path: '/octo/availability', summary: 'OCTO availability check', scope: 'octo:read' },
      { method: 'POST', path: '/octo/bookings', summary: 'Reserve (hold) a booking', scope: 'octo:write' },
      { method: 'POST', path: '/octo/bookings/{uuid}/confirm', summary: 'Confirm a held booking', scope: 'octo:write' },
      { method: 'DELETE', path: '/octo/bookings/{uuid}', summary: 'Cancel a booking', scope: 'octo:write' },
    ],
  },
  {
    name: 'Exports',
    description: 'Bulk extraction for a data warehouse. Paginated and cursor-stable.',
    endpoints: [
      { method: 'POST', path: '/v1/exports', summary: 'Start an export job', scope: 'reports:read' },
      { method: 'GET', path: '/v1/exports/{id}', summary: 'Poll job status and download URL', scope: 'reports:read' },
    ],
  },
];

const EVENTS = [
  'booking.created', 'booking.updated', 'booking.cancelled', 'booking.rescheduled',
  'booking.checked_in', 'booking.completed', 'booking.no_show',
  'payment.succeeded', 'payment.failed', 'payment.refunded', 'payment.disputed',
  'deposit.authorized', 'deposit.released', 'deposit.captured',
  'waiver.signed', 'waitlist.spot_offered', 'waitlist.converted',
  'cart.abandoned', 'cart.recovered',
  'resource.assigned', 'resource.returned', 'damage_report.created',
  'review.created', 'shift.unfilled', 'agent.task_proposed', 'price.recommendation_created',
];

const METHOD_TONES = { GET: 'positive', POST: 'brand', PATCH: 'caution', DELETE: 'critical' } as const;

export default function ApiReferencePage() {
  return (
    <>
      <PageHeader
        title="API reference"
        description="Purpose-built endpoints for two-way syncs, dynamic pricing, warehouse exports and OCTO."
      />
      <ModuleChrome moduleKey="developers" />

      <Card flush className="mb-4">
        <CardHeader title="Conventions" />
        <CardBody>
          <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {[
              { label: 'Base URL', value: 'https://api.example.com' },
              { label: 'Auth', value: 'Authorization: Bearer sk_live_…' },
              { label: 'Money', value: 'Integer minor units (cents), never floats' },
              { label: 'Dates', value: 'ISO-8601 with an explicit offset' },
              { label: 'Pagination', value: 'Cursor-based: ?limit=&after=' },
              { label: 'Idempotency', value: 'Idempotency-Key header on every POST' },
              { label: 'Rate limit', value: '600 requests/minute per key' },
              { label: 'Errors', value: 'RFC 7807 problem+json' },
            ].map((row) => (
              <div key={row.label}>
                <dt className="text-xs text-ink-subtle">{row.label}</dt>
                <dd className="mt-0.5 font-mono text-[13px] text-ink">{row.value}</dd>
              </div>
            ))}
          </dl>
        </CardBody>
      </Card>

      <div className="space-y-4">
        {GROUPS.map((group) => (
          <Card key={group.name} flush>
            <CardHeader title={group.name} description={group.description} />
            <ul className="divide-y divide-line">
              {group.endpoints.map((endpoint) => (
                <li
                  key={`${endpoint.method}-${endpoint.path}`}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 sm:px-5"
                >
                  <Badge tone={METHOD_TONES[endpoint.method]} size="sm" className="w-16 justify-center">
                    {endpoint.method}
                  </Badge>
                  <code className="min-w-0 flex-1 truncate font-mono text-[13px] text-ink">{endpoint.path}</code>
                  <span className="text-xs text-ink-muted">{endpoint.summary}</span>
                  <code className="rounded bg-surface-sunken px-1.5 py-0.5 text-[10px] text-ink-subtle">
                    {endpoint.scope}
                  </code>
                </li>
              ))}
            </ul>
          </Card>
        ))}

        <Card flush>
          <CardHeader
            title="Webhook events"
            description="Subscribe from the Webhooks tab. Every payload includes the full object."
          />
          <CardBody>
            <div className="flex flex-wrap gap-1.5">
              {EVENTS.map((event) => (
                <code
                  key={event}
                  className="rounded bg-surface-sunken px-2 py-1 text-[11px] text-ink-muted"
                >
                  {event}
                </code>
              ))}
            </div>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
