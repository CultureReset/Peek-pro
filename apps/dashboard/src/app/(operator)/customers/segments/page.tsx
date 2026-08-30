import { Users } from 'lucide-react';
import { formatRelative } from '@peek/core';
import { getRepository, findApp } from '@peek/data';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  PageHeader,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { count, humanize } from '@/lib/format';

export const metadata = { title: 'Segments' };

const OPERATOR_LABELS: Record<string, string> = {
  eq: 'is',
  neq: 'is not',
  gt: 'is more than',
  gte: 'is at least',
  lt: 'is less than',
  lte: 'is at most',
  contains: 'contains',
  in: 'is one of',
  not_in: 'is not one of',
  between: 'is between',
  is_set: 'is set',
  is_not_set: 'is not set',
};

/**
 * Saved audiences.
 *
 * Filters are stored declaratively rather than as a materialized member list,
 * so the same definition can be evaluated in-app for a list view and pushed to
 * Klaviyo or Mailchimp by the integrations module without drifting.
 */
export default function SegmentsPage() {
  const repo = getRepository();
  const now = new Date().toISOString();

  const formatValue = (value: unknown): string => {
    if (Array.isArray(value)) return value.join(', ');
    if (typeof value === 'boolean') return value ? 'true' : 'false';
    if (typeof value === 'number' && value > 1000) return `$${(value / 100).toFixed(0)}`;
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
      return formatRelative(value, now);
    }
    return String(value);
  };

  return (
    <>
      <PageHeader
        title="Segments"
        description="Audience definitions that stay live — and sync to your marketing tools."
      />
      <ModuleChrome moduleKey="customers" badges={{ segments: repo.data.segments.length }} />

      {repo.data.segments.length === 0 ? (
        <Card flush>
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="No segments yet"
            description="Build one to target a campaign or sync an audience to Klaviyo."
          />
        </Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {repo.data.segments.map((segment) => {
            const targets = segment.syncTargets
              .map((installId) => repo.data.appInstalls.find((a) => a.id === installId))
              .filter(Boolean)
              .map((install) => findApp(install!.appKey)?.name ?? install!.appKey);

            return (
              <Card key={segment.id} flush>
                <CardHeader
                  title={segment.name}
                  description={segment.description}
                  action={
                    <span className="tnum rounded-full bg-brand-50 px-2.5 py-1 text-sm font-semibold text-brand-700 dark:bg-brand-900/40 dark:text-brand-200">
                      {count(segment.memberCount)}
                    </span>
                  }
                />
                <CardBody className="space-y-3">
                  <ul className="space-y-1.5">
                    {segment.filters.map((filter, index) => (
                      <li key={index} className="flex flex-wrap items-center gap-1.5 text-[13px]">
                        {index > 0 && (
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">
                            and
                          </span>
                        )}
                        <code className="rounded bg-surface-sunken px-1.5 py-0.5 text-xs text-ink">
                          {filter.field}
                        </code>
                        <span className="text-ink-muted">{OPERATOR_LABELS[filter.operator] ?? filter.operator}</span>
                        <span className="font-medium text-ink">{formatValue(filter.value)}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                    <p className="text-xs text-ink-subtle">
                      {segment.lastEvaluatedAt
                        ? `Recalculated ${formatRelative(segment.lastEvaluatedAt, now)}`
                        : 'Never evaluated'}
                    </p>
                    {targets.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {targets.map((name) => (
                          <Badge key={name} tone="brand" size="sm">Syncs to {name}</Badge>
                        ))}
                      </div>
                    ) : (
                      <Badge tone="neutral" size="sm" variant="outline">Not synced</Badge>
                    )}
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
