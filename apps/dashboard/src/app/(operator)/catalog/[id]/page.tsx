import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import {
  hasPermission,
  describeRatePlanPrice,
  formatDate,
  formatDuration,
  WEEKDAY_LABELS,
} from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  DataRow,
  DefinitionList,
  PageHeader,
  Progress,
  SplitLayout,
} from '@peek/ui';
import { money, count, humanize, percent } from '@/lib/format';
import { getSession } from '@/lib/session';
import { ProductEditorButton } from '@/components/editors/product-editor';
import { RatePlanEditorButton } from '@/components/editors/rate-plan-editor';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = getRepository().index.productById.get(id);
  return { title: product?.name ?? 'Product' };
}

const BOOKING_MODEL_COPY: Record<string, string> = {
  timeslot: 'Guests pick from fixed departure times. Capacity is shared across the whole departure.',
  duration: 'Guests pick a start time and how long they want it. Priced on a duration ladder with a daily cap.',
  open_checkin: 'Valid any time within opening hours. No fixed slot, capacity is per day.',
  multi_day: 'Checked out on one day and returned on another. Priced per day with a multi-day discount.',
};

/**
 * A single product's full configuration — everything that decides how it is
 * priced, scheduled, staffed and equipped.
 */
export default async function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const repo = getRepository();
  const product = repo.index.productById.get(id);
  if (!product) notFound();

  const session = await getSession();
  const canEdit = hasPermission(session.permissions, 'catalog:edit');

  // The editors need the same option lists the product references by id.
  const editorOptions = {
    categories: repo.data.categories.map((c) => ({ value: c.id, label: c.name })),
    locations: repo.data.locations.map((l) => ({ value: l.id, label: l.name })),
    policies: repo.data.policies.map((p) => ({ value: p.id, label: p.name })),
    waivers: repo.data.waiverTemplates.map((w) => ({ value: w.id, label: w.name })),
    fees: repo.data.fees.filter((f) => f.active).map((f) => ({ value: f.id, label: f.name })),
  };

  const plans = repo.data.ratePlans.filter((p) => p.productId === product.id);
  const addOns = repo.data.addOns.filter((a) => product.addOnIds.includes(a.id));
  const policy = repo.index.policyById.get(product.policyId);
  const rules = repo.data.availabilityRules.filter((r) => r.productId === product.id);
  const waiver = repo.data.waiverTemplates.find((t) => t.id === product.waiverTemplateId);
  const dynamicConfig = repo.data.dynamicPricingConfigs.find((c) => c.productId === product.id);
  const schedules = repo.data.pricingSchedules.filter(
    (s) => s.productIds.length === 0 || s.productIds.includes(product.id),
  );

  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const recentItems = repo.data.bookings
    .filter((b) => b.createdAt >= since && b.status !== 'cancelled')
    .flatMap((b) => b.items.filter((i) => i.productId === product.id));
  const revenue30d = recentItems.reduce((sum, i) => sum + i.subtotal, 0);

  const slots = repo.listAvailability({
    from: new Date().toISOString().slice(0, 10),
    to: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
    productIds: [product.id],
  });
  const capacity = slots.reduce((sum, s) => sum + s.capacity, 0);
  const booked = slots.reduce((sum, s) => sum + s.booked, 0);

  return (
    <>
      <PageHeader
        breadcrumb={
          <Link href="/catalog" className="inline-flex items-center gap-1 hover:text-ink">
            <ArrowLeft className="h-3 w-3" />
            Products
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-2.5">
            {product.name}
            <Badge tone={product.status === 'active' ? 'positive' : 'neutral'} dot>
              {humanize(product.status)}
            </Badge>
          </span>
        }
        description={product.headline}
        actions={canEdit ? <ProductEditorButton product={product} options={editorOptions} label="Edit product" /> : undefined}
      />

      <SplitLayout
        aside={
          <>
            <Card flush>
              <CardHeader title="Performance" description="Last 30 days" />
              <CardBody>
                <dl>
                  <DataRow label="Revenue" value={money(revenue30d)} mono />
                  <DataRow label="Bookings" value={count(recentItems.length)} mono />
                  <DataRow
                    label="Forward utilization"
                    value={capacity > 0 ? percent(booked / capacity) : '—'}
                    mono
                  />
                </dl>
                {capacity > 0 && <Progress className="mt-2" value={booked / capacity} showLabel />}
              </CardBody>
            </Card>

            <Card flush>
              <CardHeader title="How it sells" />
              <CardBody className="space-y-3">
                <Badge tone="brand">{humanize(product.bookingModel)}</Badge>
                <p className="text-xs text-ink-muted">{BOOKING_MODEL_COPY[product.bookingModel]}</p>
                <dl>
                  <DataRow label="Duration" value={formatDuration(product.durationMinutes)} />
                  <DataRow label="Turnaround" value={formatDuration(product.turnaroundMinutes)} />
                  <DataRow label="Booking cutoff" value={formatDuration(product.cutoffMinutes)} />
                  <DataRow label="Book ahead" value={`${count(product.bookingWindowDays)} days`} />
                  <DataRow label="Default capacity" value={count(product.defaultCapacity)} mono />
                  <DataRow label="Capacity counted" value={humanize(product.capacityModel)} />
                </dl>
              </CardBody>
            </Card>

            <Card flush>
              <CardHeader title="Toggles" />
              <CardBody>
                <dl>
                  <DataRow
                    label="Sold on channels"
                    value={<Badge tone={product.channelsEnabled ? 'positive' : 'neutral'}>{product.channelsEnabled ? 'Yes' : 'No'}</Badge>}
                  />
                  <DataRow
                    label="Dynamic pricing"
                    value={<Badge tone={product.dynamicPricingEnabled ? 'purple' : 'neutral'}>{product.dynamicPricingEnabled ? 'On' : 'Off'}</Badge>}
                  />
                  <DataRow
                    label="Waitlist"
                    value={<Badge tone={product.waitlistEnabled ? 'positive' : 'neutral'}>{product.waitlistEnabled ? 'On' : 'Off'}</Badge>}
                  />
                  <DataRow
                    label="Tipping"
                    value={<Badge tone={product.tippingEnabled ? 'positive' : 'neutral'}>{product.tippingEnabled ? 'On' : 'Off'}</Badge>}
                  />
                </dl>
              </CardBody>
            </Card>
          </>
        }
        main={
          <div className="space-y-4">
            {product.securityDeposit && (
              <Alert tone="info" title={`${money(product.securityDeposit.amount)} security ${product.securityDeposit.method}`}>
                {product.securityDeposit.description} Released automatically{' '}
                {product.securityDeposit.autoReleaseHours} hours after the scheduled return.
              </Alert>
            )}

            <Card flush>
              <CardHeader
                title="Rate plans"
                description={`${count(plans.length)} sellable price lines`}
                action={
                  canEdit ? (
                    <RatePlanEditorButton
                      productId={product.id}
                      productName={product.name}
                      bookingModel={product.bookingModel}
                    />
                  ) : undefined
                }
              />
              <ul className="divide-y divide-line">
                {plans.map((plan) => (
                  <li key={plan.id} className="px-4 py-3 sm:px-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-ink">{plan.name}</p>
                          <Badge tone="neutral" size="sm" variant="outline">
                            per {plan.unitType}
                          </Badge>
                          {!plan.active && <Badge tone="neutral" size="sm">Inactive</Badge>}
                          {plan.minAge != null && (
                            <Badge tone="neutral" size="sm" variant="outline">
                              {plan.maxAge != null ? `${plan.minAge}–${plan.maxAge}` : `${plan.minAge}+`} years
                            </Badge>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-ink-muted">{describeRatePlanPrice(plan)}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <p className="tnum text-sm font-semibold text-ink">{money(plan.basePrice)}</p>
                        {canEdit && (
                          <RatePlanEditorButton
                            productId={product.id}
                            productName={product.name}
                            bookingModel={product.bookingModel}
                            existing={plan}
                          />
                        )}
                      </div>
                    </div>

                    {plan.durationPricing && (
                      <div className="mt-2 rounded-lg bg-surface-sunken p-3">
                        <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-subtle">
                          Duration ladder
                        </p>
                        <div className="flex flex-wrap gap-x-4 gap-y-1">
                          {plan.durationPricing.tiers.map((tier) => (
                            <span key={tier.minutes} className="text-xs text-ink">
                              {tier.label} <span className="tnum font-medium">{money(tier.price)}</span>
                            </span>
                          ))}
                          <span className="text-xs text-ink-muted">
                            then {money(plan.durationPricing.overagePrice)} per{' '}
                            {plan.durationPricing.overageIncrementMinutes} min
                          </span>
                          {plan.durationPricing.dailyCap != null && (
                            <span className="text-xs text-ink-muted">
                              capped at {money(plan.durationPricing.dailyCap)} / day
                            </span>
                          )}
                          {plan.durationPricing.multiDayDiscountBps != null && (
                            <span className="text-xs text-positive">
                              −{(plan.durationPricing.multiDayDiscountBps / 100).toFixed(0)}% from day{' '}
                              {plan.durationPricing.multiDayDiscountFromDay}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </Card>

            {addOns.length > 0 && (
              <Card flush>
                <CardHeader title="Add-ons" description="Offered at checkout and in the post-booking upsell" />
                <ul className="divide-y divide-line">
                  {addOns.map((addOn) => (
                    <li key={addOn.id} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
                      <div className="min-w-0">
                        <p className="text-sm text-ink">{addOn.name}</p>
                        <p className="truncate text-xs text-ink-muted">{addOn.description}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge tone="neutral" size="sm" variant="outline">
                          {humanize(addOn.pricingBasis)}
                        </Badge>
                        <span className="tnum text-sm font-medium text-ink">{money(addOn.price)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            <Card flush>
              <CardHeader title="Availability" description={`${count(rules.length)} recurring rules`} />
              <ul className="divide-y divide-line">
                {rules.map((rule) => (
                  <li key={rule.id} className="px-4 py-3 sm:px-5">
                    <p className="text-sm font-medium text-ink">{rule.name}</p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {formatDate(rule.startDate)} → {formatDate(rule.endDate)} ·{' '}
                      {rule.weekdays.map((d) => WEEKDAY_LABELS[d]).join(', ')}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-subtle">
                      {rule.startTimes.length > 0
                        ? `Departures at ${rule.startTimes.join(', ')}`
                        : `Bookable ${rule.windowStart}–${rule.windowEnd} every ${rule.intervalMinutes} min`}
                      {rule.capacity != null && ` · capacity ${rule.capacity}`}
                    </p>
                  </li>
                ))}
              </ul>
            </Card>

            {product.resourceRequirements.length > 0 && (
              <Card flush>
                <CardHeader
                  title="Resource requirements"
                  description="What comes off the racks when this is booked"
                />
                <ul className="divide-y divide-line">
                  {product.resourceRequirements.map((requirement) => {
                    const type = repo.index.resourceTypeById.get(requirement.resourceTypeId);
                    const pool = repo.data.resources.filter(
                      (r) => r.resourceTypeId === requirement.resourceTypeId && r.status === 'available',
                    ).length;
                    return (
                      <li
                        key={requirement.resourceTypeId}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
                      >
                        <div>
                          <p className="text-sm text-ink">{type?.name ?? requirement.resourceTypeId}</p>
                          <p className="text-xs text-ink-muted">
                            {requirement.quantityPer} {humanize(requirement.basis)}
                            {requirement.required ? ' · required' : ' · optional'}
                          </p>
                        </div>
                        <span className="tnum shrink-0 text-sm text-ink-muted">{count(pool)} free</span>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            )}

            <Card flush>
              <CardHeader title="Policy, pricing rules and waiver" />
              <CardBody className="space-y-4">
                {policy && (
                  <div>
                    <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                      Cancellation policy — {policy.name}
                    </p>
                    <ul className="space-y-1">
                      {policy.cancellationWindows.map((window) => (
                        <li key={window.label} className="flex justify-between text-sm">
                          <span className="text-ink-muted">{window.label}</span>
                          <span className="tnum font-medium text-ink">{window.refundPercent}% refund</span>
                        </li>
                      ))}
                      {policy.cancellationWindows.length === 0 && (
                        <li className="text-sm text-ink-muted">Non-refundable — reschedule only.</li>
                      )}
                    </ul>
                    {policy.rescheduleFee > 0 && (
                      <p className="mt-1.5 text-xs text-ink-subtle">
                        Self-reschedule fee {money(policy.rescheduleFee)}
                        {policy.preferStoreCredit && ' · refunds default to store credit'}
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                    Pricing schedules that touch this product
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {schedules.map((schedule) => (
                      <Badge key={schedule.id} tone={schedule.active ? 'brand' : 'neutral'}>
                        {schedule.name}
                      </Badge>
                    ))}
                  </div>
                  {dynamicConfig?.enabled && (
                    <p className="mt-2 text-xs text-ink-muted">
                      Dynamic pricing is on, bounded to {dynamicConfig.floorBps / 100}%–
                      {dynamicConfig.ceilingBps / 100}% of list, frozen inside{' '}
                      {dynamicConfig.freezeWithinHours}h of departure.
                    </p>
                  )}
                </div>

                {waiver && (
                  <div>
                    <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-subtle">Waiver</p>
                    <p className="text-sm text-ink">
                      {waiver.name} <span className="text-ink-subtle">v{waiver.version}</span>
                    </p>
                    <p className="text-xs text-ink-muted">
                      Signed {humanize(waiver.signatureScope)}
                      {waiver.requiresGuardianForMinors && `, guardian required under ${waiver.minorAgeThreshold}`}
                    </p>
                  </div>
                )}
              </CardBody>
            </Card>

            <Card flush>
              <CardHeader title="Guest-facing detail" />
              <CardBody>
                <p className="mb-4 text-sm text-ink-muted">{product.description}</p>
                <DefinitionList
                  columns={3}
                  items={[
                    {
                      label: "What's included",
                      value: product.whatsIncluded.length > 0 ? product.whatsIncluded.join(', ') : '—',
                    },
                    {
                      label: 'What to bring',
                      value: product.whatToBring.length > 0 ? product.whatToBring.join(', ') : '—',
                    },
                    {
                      label: 'Requirements',
                      value: product.requirements.length > 0 ? product.requirements.join(', ') : '—',
                    },
                    ...(product.meetingPoint
                      ? [{ label: 'Meeting point', value: product.meetingPoint, span: true }]
                      : []),
                  ]}
                />
              </CardBody>
            </Card>
          </div>
        }
      />
    </>
  );
}
