import { formatRelative } from '@peek/core';
import { findApp, getRepository } from '@peek/data';
import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  DataRow,
  EmptyState,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { count, humanize } from '@/lib/format';

export const metadata = { title: 'Installed apps' };

const STATUS_TONES = { installed: 'positive', needs_auth: 'caution', error: 'critical', paused: 'neutral' } as const;

/**
 * Installed integrations and their health.
 *
 * Run and error counts are the useful signal — an app that installed cleanly
 * six months ago and has been failing silently since is worse than one that was
 * never connected.
 */
export default function InstalledAppsPage() {
  const repo = getRepository();
  const now = new Date().toISOString();

  const installs = [...repo.data.appInstalls].sort((a, b) => b.runCount - a.runCount);
  const healthy = installs.filter((i) => i.status === 'installed');
  const needsAttention = installs.filter((i) => i.status === 'error' || i.status === 'needs_auth');
  const totalRuns = installs.reduce((sum, i) => sum + i.runCount, 0);

  return (
    <>
      <PageHeader
        title="Installed apps"
        description="What is connected, how much it is doing, and what is failing."
      />
      <ModuleChrome
        moduleKey="apps"
        badges={{ installed: installs.length, workflows: repo.data.workflows.length }}
      />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Installed" value={count(installs.length)} />
        <StatCard label="Healthy" value={count(healthy.length)} />
        <StatCard
          label="Needs attention"
          value={count(needsAttention.length)}
          changeTone={needsAttention.length > 0 ? 'critical' : 'positive'}
        />
        <StatCard label="Total runs" value={count(totalRuns)} />
      </StatGrid>

      {needsAttention.length > 0 && (
        <Alert tone="caution" className="mb-4" title={`${needsAttention.length} apps need attention`}>
          {needsAttention.map((i) => findApp(i.appKey)?.name ?? i.appKey).join(', ')} — reauthorize or check the
          error below. A silently failing integration is worse than none at all.
        </Alert>
      )}

      {installs.length === 0 ? (
        <Card flush>
          <EmptyState title="Nothing installed" description="Browse the App Store to connect your first tool." />
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {installs.map((install) => {
            const app = findApp(install.appKey);
            const user = repo.data.users.find((u) => u.id === install.installedByUserId);
            const errorRate = install.runCount > 0 ? install.errorCount / install.runCount : 0;

            return (
              <Card key={install.id} flush>
                <CardHeader
                  title={app?.name ?? install.appKey}
                  description={app?.publisher}
                  action={
                    <Badge tone={STATUS_TONES[install.status]} dot>
                      {humanize(install.status)}
                    </Badge>
                  }
                />
                <CardBody className="space-y-3">
                  <p className="text-xs text-ink-muted">{app?.tagline}</p>

                  <dl>
                    <DataRow label="Runs" value={count(install.runCount)} mono />
                    <DataRow
                      label="Errors"
                      value={
                        <span className={install.errorCount > 0 ? 'text-critical' : undefined}>
                          {count(install.errorCount)}
                          {install.runCount > 0 && ` (${(errorRate * 100).toFixed(2)}%)`}
                        </span>
                      }
                      mono
                    />
                    <DataRow
                      label="Last run"
                      value={install.lastRunAt ? formatRelative(install.lastRunAt, now) : 'Never'}
                    />
                    <DataRow label="Installed by" value={user?.name ?? '—'} />
                  </dl>

                  {install.lastError && (
                    <p className="rounded-lg bg-critical/10 px-2.5 py-2 text-xs text-critical">
                      {install.lastError}
                    </p>
                  )}

                  {app && (
                    <div className="flex flex-wrap gap-1">
                      {app.dataObjects.slice(0, 4).map((object) => (
                        <Badge key={object} tone="neutral" size="sm" variant="outline">{object}</Badge>
                      ))}
                    </div>
                  )}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
