import { overlaps } from '@peek/core';
import { getRepository } from '@peek/data';
import { PageHeader } from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { PoolSummary, ResourcesExplorer, type ResourceRow } from '@/components/resources/resources-explorer';

export const metadata = { title: 'Resources' };

/**
 * Fleet inventory across every pool.
 *
 * "Out now" is computed from live assignments rather than the stored status,
 * because a unit's row says `available` right up until the moment it is handed
 * over — the assignment is the truth.
 */
export default function ResourcesPage() {
  const repo = getRepository();
  const now = new Date().toISOString();

  const assignmentsByResource = new Map<string, typeof repo.data.resourceAssignments>();
  for (const assignment of repo.data.resourceAssignments) {
    const list = assignmentsByResource.get(assignment.resourceId) ?? [];
    list.push(assignment);
    assignmentsByResource.set(assignment.resourceId, list);
  }

  const rows: ResourceRow[] = repo.data.resources.map((resource) => {
    const assignments = assignmentsByResource.get(resource.id) ?? [];
    const outNow = assignments.some(
      (a) => a.status !== 'released' && overlaps(now, now, a.startAt, a.endAt),
    );
    const next = assignments
      .filter((a) => a.startAt > now && a.status !== 'released')
      .sort((a, b) => a.startAt.localeCompare(b.startAt))[0];

    return {
      ...resource,
      typeName: repo.index.resourceTypeById.get(resource.resourceTypeId)?.name ?? '—',
      locationName: repo.index.locationById.get(resource.locationId)?.name ?? '—',
      outNow,
      nextAssignmentAt: next?.startAt,
    };
  });

  const pools = repo.resourcePoolSummary(now).map((pool) => ({
    id: pool.type.id,
    name: pool.type.name,
    total: pool.total,
    available: Math.max(0, pool.available),
    outNow: pool.outNow,
    inService: pool.inService,
  }));

  const openDamage = repo.data.damageReports.filter((d) => d.status === 'open').length;
  const openMaintenance = repo.data.maintenance.filter((m) => !m.completedAt).length;

  return (
    <>
      <PageHeader
        title="Resources"
        description="Every bike, board, kayak and wetsuit — where it is, what condition it is in, and when it is next out."
      />
      <ModuleChrome
        moduleKey="resources"
        badges={{ maintenance: openMaintenance, damage: openDamage }}
      />
      <PoolSummary pools={pools} />
      <ResourcesExplorer
        rows={rows}
        types={repo.data.resourceTypes.map((t) => ({ id: t.id, name: t.name, totalUnits: t.totalUnits }))}
        locations={repo.data.locations.map((l) => ({ id: l.id, name: l.name }))}
      />
    </>
  );
}
