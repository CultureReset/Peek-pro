import { findModule, visibleTabs, type ModuleKey } from '@peek/core';
import { getSession } from '@/lib/session';
import { ModuleTabs } from './module-tabs';

/**
 * Renders a module's sub-navigation straight from the registry, filtered by the
 * viewer's permissions and the tenant's feature flags.
 *
 * Pages call `<ModuleChrome moduleKey="payments" />` and never enumerate their
 * own tabs, so adding a tab to the registry lights it up everywhere at once.
 */
export async function ModuleChrome({
  moduleKey,
  badges,
}: {
  moduleKey: ModuleKey;
  /** Optional counts keyed by tab key, e.g. `{ approvals: 4 }`. */
  badges?: Record<string, number | undefined>;
}) {
  const session = await getSession();
  const module = findModule(moduleKey);
  if (!module) return null;

  const tabs = visibleTabs(module, session.moduleContext);
  if (tabs.length < 2) return null;

  return (
    <ModuleTabs
      tabs={tabs.map((tab) => ({
        key: tab.key,
        label: tab.label,
        href: tab.href,
        badge: badges?.[tab.key],
        isNew: tab.isNew,
      }))}
    />
  );
}
