import {
  MODULES,
  MODULE_GROUPS,
  isModuleAvailable,
  moduleLockReason,
  visibleTabs,
} from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { ModuleIcon } from '@/lib/icons';
import { getSession } from '@/lib/session';
import { count, humanize } from '@/lib/format';

export const metadata = { title: 'Modules' };

const LOCK_COPY = {
  plan: 'Requires a higher plan',
  feature: 'Feature switch is off for this tenant',
  permission: 'Your role does not have the permission',
  vertical: 'Not relevant to this vertical',
} as const;

/**
 * The module registry, made visible.
 *
 * This page is the clearest statement of how the dashboard is put together:
 * every module declares its permission, feature flags, minimum plan and
 * relevant verticals, and the shell renders navigation from exactly this list.
 * Nothing about the nav is written by hand anywhere.
 */
export default async function ModulesSettingsPage() {
  const repo = getRepository();
  const session = await getSession();
  const ctx = session.moduleContext;
  const org = repo.data.org;

  // A module can appear in more than one group in the source list; the first
  // occurrence wins, matching how the navigation resolves it.
  const seen = new Set<string>();
  const unique = MODULES.filter((module) => {
    if (seen.has(module.key)) return false;
    seen.add(module.key);
    return true;
  });

  const available = unique.filter((module) => isModuleAvailable(module, ctx));
  const featureFlags = Object.entries(org.features).sort((a, b) => a[0].localeCompare(b[0]));

  return (
    <>
      <PageHeader
        title="Modules"
        description="Every module in the platform, and exactly what decides whether you can see it."
      />
      <ModuleChrome moduleKey="settings" />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Modules in the platform" value={count(unique.length)} />
        <StatCard label="Available to you" value={count(available.length)} />
        <StatCard label="Feature flags on" value={count(featureFlags.filter(([, on]) => on).length)} />
        <StatCard label="Your plan" value={humanize(org.plan)} hint={`Acting as ${session.role.name}`} />
      </StatGrid>

      <Alert tone="info" className="mb-4" title="How this works">
        The shell, the command palette, every module&apos;s tabs and every route guard read this one registry.
        A module is visible when your plan is high enough, every required feature flag is on, the vertical
        matches, and your role holds the permission. Change any of those four and the navigation changes with it —
        there is no second list to keep in sync.
      </Alert>

      <Card flush className="mb-4">
        <CardHeader title="Feature flags" description={`Per-tenant switches on ${org.name}`} />
        <CardBody>
          <div className="flex flex-wrap gap-1.5">
            {featureFlags.map(([flag, enabled]) => (
              <Badge key={flag} tone={enabled ? 'positive' : 'neutral'} variant={enabled ? 'soft' : 'outline'} dot>
                {flag}
              </Badge>
            ))}
          </div>
        </CardBody>
      </Card>

      <div className="space-y-5">
        {MODULE_GROUPS.sort((a, b) => a.order - b.order).map((group) => {
          const modules = unique.filter((m) => m.group === group.key);
          if (modules.length === 0) return null;

          return (
            <section key={group.key}>
              <h2 className="mb-2.5 text-sm font-semibold text-ink">{group.label}</h2>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {modules
                  .sort((a, b) => a.order - b.order)
                  .map((module) => {
                    const lock = moduleLockReason(module, ctx);
                    const tabs = visibleTabs(module, ctx);

                    return (
                      <Card key={module.key} flush className={lock ? 'opacity-70' : undefined}>
                        <CardBody className="space-y-3">
                          <div className="flex items-start gap-2.5">
                            <span
                              className={
                                'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ' +
                                (lock
                                  ? 'bg-surface-sunken text-ink-subtle'
                                  : 'bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300')
                              }
                            >
                              <ModuleIcon name={module.icon} className="h-4.5 w-4.5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <p className="truncate text-sm font-semibold text-ink">{module.label}</p>
                                {module.isNew && <Badge tone="brand" size="sm">New</Badge>}
                              </div>
                              <code className="text-[10px] text-ink-subtle">{module.href}</code>
                            </div>
                            <Badge tone={lock ? 'neutral' : 'positive'} size="sm" dot>
                              {lock ? 'Locked' : 'Available'}
                            </Badge>
                          </div>

                          <p className="text-xs text-ink-muted">{module.description}</p>

                          {lock && (
                            <p className="rounded-lg bg-surface-sunken px-2.5 py-1.5 text-[11px] text-ink-muted">
                              {LOCK_COPY[lock]}
                            </p>
                          )}

                          <dl className="space-y-1 text-[11px]">
                            <div className="flex items-baseline justify-between gap-2">
                              <dt className="text-ink-subtle">Permission</dt>
                              <dd>
                                <code className="rounded bg-surface-sunken px-1.5 py-0.5 text-ink-muted">
                                  {module.permission}
                                </code>
                              </dd>
                            </div>
                            <div className="flex items-baseline justify-between gap-2">
                              <dt className="text-ink-subtle">Minimum plan</dt>
                              <dd className="text-ink">{humanize(module.minPlan)}</dd>
                            </div>
                            {module.requiredFeatures.length > 0 && (
                              <div className="flex items-baseline justify-between gap-2">
                                <dt className="text-ink-subtle">Feature flags</dt>
                                <dd className="text-right">
                                  {module.requiredFeatures.map((flag) => (
                                    <code
                                      key={flag}
                                      className={
                                        'ml-1 rounded px-1.5 py-0.5 ' +
                                        (org.features[flag]
                                          ? 'bg-positive/10 text-positive'
                                          : 'bg-critical/10 text-critical')
                                      }
                                    >
                                      {flag}
                                    </code>
                                  ))}
                                </dd>
                              </div>
                            )}
                            {module.verticals.length > 0 && (
                              <div className="flex items-baseline justify-between gap-2">
                                <dt className="text-ink-subtle">Verticals</dt>
                                <dd className="text-right text-ink">{module.verticals.join(', ')}</dd>
                              </div>
                            )}
                            {module.mobilePrimary && (
                              <div className="flex items-baseline justify-between gap-2">
                                <dt className="text-ink-subtle">Mobile</dt>
                                <dd className="text-ink">In the bottom bar</dd>
                              </div>
                            )}
                          </dl>

                          {tabs.length > 0 && (
                            <div className="flex flex-wrap gap-1 border-t border-line pt-2.5">
                              {tabs.map((tab) => (
                                <Badge key={tab.key} tone="neutral" size="sm" variant="outline">
                                  {tab.label}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </CardBody>
                      </Card>
                    );
                  })}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
