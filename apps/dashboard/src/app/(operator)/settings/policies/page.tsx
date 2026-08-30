import { hasPermission } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  PageHeader,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { PolicyEditorButton } from '@/components/editors/policy-editor';
import { getSession } from '@/lib/session';
import { money, count } from '@/lib/format';

export const metadata = { title: 'Policies' };

/**
 * Cancellation and reschedule policies.
 *
 * Windows are evaluated largest-first: the first one you are still inside
 * wins. Rendering them as a timeline makes that ordering obvious, which matters
 * because getting it backwards silently refunds everyone in full.
 */
export default async function PoliciesPage() {
  const repo = getRepository();
  const session = await getSession();
  const canEdit = hasPermission(session.permissions, 'settings:edit');

  return (
    <>
      <PageHeader
        title="Policies"
        description="What a guest gets back when plans change, and what it costs them to move."
        actions={canEdit ? <PolicyEditorButton /> : undefined}
      />
      <ModuleChrome moduleKey="settings" />

      <Alert tone="info" className="mb-4" title="How windows are evaluated">
        Windows are checked from the largest `hours before` down, and the first one you are still inside applies.
        Operator-initiated cancellations — weather, equipment, too few participants — always refund in full
        regardless of the policy, and a booking with Peek Protect refunds the guest without costing you the
        revenue.
      </Alert>

      <div className="grid gap-4 lg:grid-cols-2">
        {repo.data.policies.map((policy) => {
          const products = repo.data.products.filter((p) => p.policyId === policy.id);

          return (
            <Card key={policy.id} flush>
              <CardHeader
                title={policy.name}
                description={policy.description}
                action={
                  <div className="flex items-center gap-2">
                    {policy.isDefault && <Badge tone="brand">Default</Badge>}
                    {canEdit && <PolicyEditorButton existing={policy} />}
                  </div>
                }
              />
              <CardBody className="space-y-4">
                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                    Cancellation
                  </p>
                  {policy.cancellationWindows.length === 0 ? (
                    <p className="rounded-lg bg-critical/10 px-2.5 py-2 text-[13px] text-critical">
                      Non-refundable — reschedule only.
                    </p>
                  ) : (
                    <ol className="space-y-1.5">
                      {policy.cancellationWindows.map((window) => (
                        <li
                          key={window.label}
                          className="flex items-center justify-between gap-3 rounded-lg bg-surface-sunken px-2.5 py-2"
                        >
                          <span className="min-w-0 text-[13px] text-ink">{window.label}</span>
                          <span className="flex shrink-0 items-center gap-2">
                            <Badge
                              tone={
                                window.refundPercent === 100
                                  ? 'positive'
                                  : window.refundPercent > 0
                                    ? 'caution'
                                    : 'critical'
                              }
                              size="sm"
                            >
                              {window.refundPercent}% refund
                            </Badge>
                            {window.fee > 0 && (
                              <span className="tnum text-[11px] text-ink-subtle">
                                less {money(window.fee)}
                              </span>
                            )}
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>

                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                    Reschedule
                  </p>
                  <ol className="space-y-1.5">
                    {policy.rescheduleWindows.map((window) => (
                      <li
                        key={window.label}
                        className="flex items-center justify-between gap-3 rounded-lg bg-surface-sunken px-2.5 py-2"
                      >
                        <span className="text-[13px] text-ink">{window.label}</span>
                        <span className="tnum text-[13px] text-ink-muted">
                          {window.fee > 0 ? `${money(window.fee)} fee` : 'Free'}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <Badge tone={policy.allowSelfReschedule ? 'positive' : 'neutral'} size="sm" variant="outline">
                    {policy.allowSelfReschedule ? 'Guests can self-reschedule' : 'Staff reschedule only'}
                  </Badge>
                  {policy.rescheduleFee > 0 && (
                    <Badge tone="neutral" size="sm" variant="outline">
                      {money(policy.rescheduleFee)} self-reschedule fee
                    </Badge>
                  )}
                  {policy.preferStoreCredit && (
                    <Badge tone="brand" size="sm" variant="outline">
                      Store credit first ({policy.storeCreditExpiryDays}d expiry)
                    </Badge>
                  )}
                </div>

                <div>
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                    Used by {count(products.length)} products
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {products.map((product) => (
                      <Badge key={product.id} tone="neutral" size="sm">{product.name}</Badge>
                    ))}
                  </div>
                </div>
              </CardBody>
            </Card>
          );
        })}
      </div>
    </>
  );
}
