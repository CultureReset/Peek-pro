'use client';

import * as React from 'react';
import { Check, ExternalLink, Puzzle } from 'lucide-react';
import type { AppCategory, AppListing } from '@peek/core';
import {
  Badge,
  Button,
  Card,
  CardBody,
  ChipFilter,
  Drawer,
  EmptyState,
  SearchInput,
  Toolbar,
  useToast,
} from '@peek/ui';
import { humanize } from '@/lib/format';

const CATEGORY_ORDER: (AppCategory | 'all' | 'installed')[] = [
  'all',
  'installed',
  'distribution',
  'marketing',
  'automation',
  'accounting',
  'communication',
  'payments',
  'operations',
  'analytics',
  'crm',
  'reviews',
];

/**
 * App Store — "Universal Connectivity".
 *
 * The install sheet leads with what the app can read and write, because that
 * is the decision an operator is actually making when they click connect.
 */
export function AppBrowser({
  apps,
  installedKeys,
}: {
  apps: AppListing[];
  installedKeys: string[];
}) {
  const toast = useToast();
  const [search, setSearch] = React.useState('');
  const [category, setCategory] = React.useState<(typeof CATEGORY_ORDER)[number]>('all');
  const [active, setActive] = React.useState<AppListing | null>(null);

  const installed = new Set(installedKeys);

  const visible = apps.filter((app) => {
    const q = search.toLowerCase().trim();
    if (q && !`${app.name} ${app.tagline} ${app.publisher}`.toLowerCase().includes(q)) return false;
    if (category === 'installed') return installed.has(app.key);
    if (category !== 'all' && app.category !== category) return false;
    return true;
  });

  const featured = visible.filter((app) => app.popular || app.new);
  const rest = visible.filter((app) => !app.popular && !app.new);

  const renderCard = (app: AppListing) => (
    <button
      key={app.key}
      type="button"
      onClick={() => setActive(app)}
      className="flex h-full flex-col gap-2.5 rounded-card border border-line bg-surface p-4 text-left shadow-card transition-shadow hover:shadow-raised"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-sunken text-sm font-bold text-ink-muted">
          {app.name.slice(0, 2)}
        </span>
        <div className="flex flex-wrap justify-end gap-1">
          {installed.has(app.key) && (
            <Badge tone="positive" size="sm">
              <Check className="h-2.5 w-2.5" />
              Installed
            </Badge>
          )}
          {app.new && !installed.has(app.key) && <Badge tone="brand" size="sm">New</Badge>}
        </div>
      </div>

      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-ink">{app.name}</p>
        <p className="truncate text-[11px] text-ink-subtle">{app.publisher}</p>
      </div>

      <p className="line-clamp-2 flex-1 text-xs text-ink-muted">{app.tagline}</p>

      <div className="flex flex-wrap gap-1">
        <Badge tone="neutral" size="sm" variant="outline">{humanize(app.category)}</Badge>
        <Badge tone={app.pricing === 'free' || app.pricing === 'included' ? 'positive' : 'neutral'} size="sm" variant="outline">
          {humanize(app.pricing)}
        </Badge>
      </div>
    </button>
  );

  return (
    <>
      <Toolbar className="mb-3">
        <SearchInput
          value={search}
          onValueChange={setSearch}
          placeholder="Search apps and integrations…"
          className="sm:w-80"
        />
        <ChipFilter
          value={category}
          onChange={setCategory}
          options={CATEGORY_ORDER.map((key) => ({
            value: key,
            label: key === 'all' ? 'All' : key === 'installed' ? 'Installed' : humanize(key),
            count: key === 'installed' ? installedKeys.length : undefined,
          }))}
          className="sm:flex-1"
        />
      </Toolbar>

      {visible.length === 0 ? (
        <Card flush>
          <EmptyState
            icon={<Puzzle className="h-5 w-5" />}
            title="No apps match"
            description="Try a different category or search term."
          />
        </Card>
      ) : (
        <div className="space-y-6">
          {featured.length > 0 && (
            <section>
              <h2 className="mb-2.5 text-sm font-semibold text-ink">Popular and new</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {featured.map(renderCard)}
              </div>
            </section>
          )}

          {rest.length > 0 && (
            <section>
              <h2 className="mb-2.5 text-sm font-semibold text-ink">
                {featured.length > 0 ? 'Everything else' : 'Apps'}
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {rest.map(renderCard)}
              </div>
            </section>
          )}
        </div>
      )}

      <Drawer
        open={Boolean(active)}
        onClose={() => setActive(null)}
        title={active?.name}
        description={active ? `by ${active.publisher}` : undefined}
        footer={
          active && (
            <>
              {installed.has(active.key) ? (
                <>
                  <Button variant="secondary" onClick={() => toast.push({ title: 'Settings opened', tone: 'neutral' })}>
                    Configure
                  </Button>
                  <Button
                    variant="ghost"
                    className="ml-auto text-critical"
                    onClick={() => {
                      toast.push({ title: `${active.name} uninstalled`, tone: 'critical' });
                      setActive(null);
                    }}
                  >
                    Uninstall
                  </Button>
                </>
              ) : (
                <Button
                  variant="primary"
                  onClick={() => {
                    toast.push({
                      title: `${active.name} connected`,
                      description: 'Data will start syncing within a few minutes.',
                      tone: 'positive',
                    });
                    setActive(null);
                  }}
                >
                  Connect {active.name}
                </Button>
              )}
            </>
          )
        }
      >
        {active && (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-1.5">
              <Badge tone="neutral" variant="outline">{humanize(active.category)}</Badge>
              <Badge tone={active.pricing === 'free' || active.pricing === 'included' ? 'positive' : 'neutral'}>
                {humanize(active.pricing)}
              </Badge>
              <Badge tone="neutral" variant="outline">{humanize(active.setupKind)} setup</Badge>
              {installed.has(active.key) && <Badge tone="positive">Installed</Badge>}
            </div>

            <p className="text-sm text-ink-muted">{active.description}</p>

            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                What it can access
              </h3>
              <ul className="space-y-1.5">
                {active.dataObjects.map((object) => (
                  <li key={object} className="flex items-center gap-2 text-sm text-ink">
                    <Check className="h-3.5 w-3.5 shrink-0 text-positive" />
                    {object}
                  </li>
                ))}
              </ul>
            </section>

            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                Permission scopes
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {active.scopes.map((scope) => (
                  <code
                    key={scope}
                    className="rounded bg-surface-sunken px-1.5 py-0.5 text-[11px] text-ink-muted"
                  >
                    {scope}
                  </code>
                ))}
              </div>
              <p className="mt-2 text-xs text-ink-subtle">
                Scopes are enforced at the API layer. An app cannot read or write anything outside the list above,
                even if it asks.
              </p>
            </section>

            {active.setupKind === 'workflow' && (
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                  How this one works
                </h3>
                <p className="text-sm text-ink-muted">
                  This app is configured entirely through the visual workflow builder — pick a trigger, chain the
                  actions, no code.
                </p>
              </section>
            )}

            {active.docsUrl && (
              <a
                href={active.docsUrl}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline dark:text-brand-300"
              >
                Documentation
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        )}
      </Drawer>
    </>
  );
}
