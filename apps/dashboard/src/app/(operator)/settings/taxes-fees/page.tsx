import { hasPermission } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Alert,
  Badge,
  Card,
  CardHeader,
  PageHeader,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { FeeEditorButton, TaxEditorButton } from '@/components/editors/tax-fee-editor';
import { getSession } from '@/lib/session';
import { money, count, humanize } from '@/lib/format';

export const metadata = { title: 'Taxes & fees' };

/**
 * Tax rates and booking fees.
 *
 * Order of operations matters and is stated explicitly, because a percentage
 * fee applied before versus after a discount produces different money — and
 * that difference is the single most common source of "the total looks wrong".
 */
export default async function TaxesFeesPage() {
  const repo = getRepository();
  const session = await getSession();
  const canEdit = hasPermission(session.permissions, 'settings:edit');

  const locationOptions = repo.data.locations.map((l) => ({ value: l.id, label: l.name }));
  const productOptions = repo.data.products.map((p) => ({ value: p.id, label: p.name }));

  const describeFee = (calculation: string, value: number) => {
    switch (calculation) {
      case 'flat': return money(value);
      case 'percent': return `${(value / 100).toFixed(2)}%`;
      case 'per_participant': return `${money(value)} per guest`;
      case 'per_unit_per_day': return `${money(value)} per unit, per day`;
      default: return '—';
    }
  };

  return (
    <>
      <PageHeader
        title="Taxes & fees"
        description="What gets added on top of the price, in what order, and who pays it."
      />
      <ModuleChrome moduleKey="settings" />

      <Alert tone="info" className="mb-4" title="How a total is built">
        Subtotal → add-ons → discounts → fees → tax → protection → tip. Fees calculated as a percentage use the
        post-discount amount; tax uses whichever components each rate is configured to apply to. Security deposits
        sit outside the total entirely — they are authorizations, not charges.
      </Alert>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card flush>
          <CardHeader
            title="Tax rates"
            description={`${count(repo.data.taxRates.length)} configured`}
            action={canEdit ? <TaxEditorButton locations={locationOptions} /> : undefined}
          />
          <ul className="divide-y divide-line">
            {repo.data.taxRates.map((rate) => {
              const locations =
                rate.locationIds.length === 0
                  ? 'All locations'
                  : rate.locationIds
                      .map((id) => repo.index.locationById.get(id)?.name)
                      .filter(Boolean)
                      .join(', ');

              return (
                <li key={rate.id} className="px-4 py-3 sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-ink">{rate.name}</p>
                        <Badge tone={rate.inclusive ? 'caution' : 'neutral'} size="sm" variant="outline">
                          {rate.inclusive ? 'Inclusive' : 'Added on top'}
                        </Badge>
                        <Badge tone={rate.active ? 'positive' : 'neutral'} size="sm" dot>
                          {rate.active ? 'Active' : 'Off'}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        Applies to {rate.appliesTo.map(humanize).join(', ').toLowerCase()} · {locations}
                      </p>
                    </div>
                    <p className="tnum shrink-0 text-sm font-semibold text-ink">
                      {(rate.rateBps / 100).toFixed(2)}%
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card flush>
          <CardHeader
            title="Fees"
            description={`${count(repo.data.fees.length)} configured`}
            action={canEdit ? <FeeEditorButton products={productOptions} /> : undefined}
          />
          <ul className="divide-y divide-line">
            {repo.data.fees.map((fee) => {
              const products =
                fee.productIds.length === 0
                  ? 'All products'
                  : fee.productIds
                      .map((id) => repo.index.productById.get(id)?.name)
                      .filter(Boolean)
                      .join(', ');

              return (
                <li key={fee.id} className="px-4 py-3 sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-ink">{fee.name}</p>
                        <Badge tone="neutral" size="sm" variant="outline">{humanize(fee.kind)}</Badge>
                        {fee.optional && (
                          <Badge tone="caution" size="sm" variant="outline">Optional</Badge>
                        )}
                        {fee.payer === 'operator' && (
                          <Badge tone="info" size="sm" variant="outline">You absorb it</Badge>
                        )}
                        <Badge tone={fee.active ? 'positive' : 'neutral'} size="sm" dot>
                          {fee.active ? 'Active' : 'Off'}
                        </Badge>
                      </div>
                      {fee.description && <p className="mt-0.5 text-xs text-ink-muted">{fee.description}</p>}
                      <p className="mt-0.5 text-[11px] text-ink-subtle">
                        {products}
                        {fee.taxable ? ' · taxable' : ' · not taxable'}
                      </p>
                    </div>
                    <p className="tnum shrink-0 whitespace-nowrap text-sm font-semibold text-ink">
                      {describeFee(fee.calculation, fee.value)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
    </>
  );
}
