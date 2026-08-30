import { formatDate, formatRelative } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Alert,
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { count } from '@/lib/format';

export const metadata = { title: 'API keys' };

/**
 * Developer Hub — API keys.
 *
 * Only the prefix of a secret is ever stored in the clear, so the full value
 * appears exactly once at creation. Everything here reflects that: you can see
 * usage and scopes, never the key itself.
 */
export default function DevelopersPage() {
  const repo = getRepository();
  const now = new Date().toISOString();

  const keys = [...repo.data.apiKeys].sort((a, b) => b.requests24h - a.requests24h);
  const live = keys.filter((k) => k.environment === 'live' && !k.revokedAt);
  const revoked = keys.filter((k) => k.revokedAt);
  const requests24h = keys.reduce((sum, k) => sum + k.requests24h, 0);

  const wildcardKeys = keys.filter((k) => !k.revokedAt && k.scopes.includes('*'));

  return (
    <>
      <PageHeader
        title="Developer Hub"
        description="API keys, webhooks and the endpoints behind every integration."
      />
      <ModuleChrome
        moduleKey="developers"
        badges={{ webhooks: repo.data.webhooks.filter((w) => w.status === 'failing').length }}
      />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Live keys" value={count(live.length)} hint={`${count(keys.length)} total`} />
        <StatCard label="Requests · 24h" value={count(requests24h)} />
        <StatCard label="Webhook endpoints" value={count(repo.data.webhooks.length)} />
        <StatCard label="Revoked" value={count(revoked.length)} />
      </StatGrid>

      {wildcardKeys.length > 0 && (
        <Alert tone="caution" className="mb-4" title="A key has wildcard scope">
          {wildcardKeys.map((k) => k.label).join(', ')} can read and write everything. Narrow the scopes to only
          what the integration actually needs.
        </Alert>
      )}

      <Card flush>
        <CardHeader title="API keys" description="Sorted by traffic over the last 24 hours" />
        {keys.length === 0 ? (
          <EmptyState title="No API keys" description="Create one to start building against the API." />
        ) : (
          <ul className="divide-y divide-line">
            {keys.map((key) => {
              const user = repo.data.users.find((u) => u.id === key.createdByUserId);
              return (
                <li key={key.id} className="px-4 py-3.5 sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-ink">{key.label}</p>
                        <Badge tone={key.environment === 'live' ? 'brand' : 'neutral'} size="sm">
                          {key.environment}
                        </Badge>
                        {key.revokedAt && <Badge tone="critical" size="sm">Revoked</Badge>}
                      </div>
                      <code className="tnum mt-1 block text-xs text-ink-subtle">
                        {key.prefix}
                        <span className="text-ink-subtle/50">••••••••••••••••••••••</span>
                      </code>
                      <p className="mt-1 text-xs text-ink-subtle">
                        Created {formatDate(key.createdAt)} by {user?.name ?? 'unknown'}
                        {key.lastUsedAt && ` · last used ${formatRelative(key.lastUsedAt, now)}`}
                        {key.revokedAt && ` · revoked ${formatDate(key.revokedAt)}`}
                      </p>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="tnum text-sm font-semibold text-ink">{count(key.requests24h)}</p>
                      <p className="text-[11px] text-ink-subtle">requests · 24h</p>
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap gap-1">
                    {key.scopes.map((scope) => (
                      <code
                        key={scope}
                        className={
                          'rounded px-1.5 py-0.5 text-[10px] ' +
                          (scope === '*'
                            ? 'bg-caution/15 text-caution'
                            : 'bg-surface-sunken text-ink-muted')
                        }
                      >
                        {scope}
                      </code>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
