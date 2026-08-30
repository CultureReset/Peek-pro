import { APP_CATALOG, getRepository } from '@peek/data';
import { PageHeader, StatCard, StatGrid } from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { AppBrowser } from '@/components/apps/app-browser';
import { count } from '@/lib/format';

export const metadata = { title: 'App Store' };

/**
 * Universal Connectivity — the app store.
 *
 * The catalog is platform data (every tenant sees the same listings); only the
 * install rows are per-tenant, which is why the two live in different places.
 */
export default function AppsPage() {
  const repo = getRepository();
  const installs = repo.data.appInstalls;

  return (
    <>
      <PageHeader
        title="App Store"
        description="Connect the rest of your stack in a few clicks — or build anything else in the workflow builder."
      />
      <ModuleChrome
        moduleKey="apps"
        badges={{ installed: installs.length, workflows: repo.data.workflows.length }}
      />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Apps available" value={count(APP_CATALOG.length)} />
        <StatCard label="Installed" value={count(installs.length)} />
        <StatCard label="New this release" value={count(APP_CATALOG.filter((a) => a.new).length)} />
        <StatCard
          label="Workflows built"
          value={count(repo.data.workflows.length)}
          hint="0 lines of code"
        />
      </StatGrid>

      <AppBrowser apps={APP_CATALOG} installedKeys={installs.map((i) => i.appKey)} />
    </>
  );
}
