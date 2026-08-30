import { MODULES, isModuleAvailable } from '@peek/core';
import { formatRelative } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Avatar,
  Badge,
  Card,
  CardBody,
  CardHeader,
  PageHeader,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { UserSwitcher } from '@/components/settings/user-switcher';
import { getSession } from '@/lib/session';
import { count, humanize } from '@/lib/format';

export const metadata = { title: 'Users & roles' };

const STATUS_TONES = { active: 'positive', invited: 'caution', suspended: 'critical' } as const;

/**
 * Users and roles.
 *
 * Each role card shows how many modules it can actually reach, computed by
 * running the registry's own access check — so the number is the truth rather
 * than a maintained description.
 */
export default async function UsersPage() {
  const repo = getRepository();
  const session = await getSession();
  const now = new Date().toISOString();

  const org = repo.data.org;
  const uniqueModuleKeys = [...new Set(MODULES.map((m) => m.key))];

  return (
    <>
      <PageHeader
        title="Users & roles"
        description="Who can get in, and exactly what they can see once they do."
      />
      <ModuleChrome moduleKey="settings" />

      <div className="mb-4">
        <UserSwitcher
          activeUserId={session.user.id}
          users={repo.data.users.map((user) => ({
            id: user.id,
            name: user.name,
            roleName: repo.data.roles.find((r) => r.id === user.roleId)?.name ?? '—',
            status: user.status,
          }))}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card flush>
          <CardHeader title="Users" description={`${count(repo.data.users.length)} accounts`} />
          <ul className="divide-y divide-line">
            {repo.data.users.map((user) => {
              const role = repo.data.roles.find((r) => r.id === user.roleId);
              const locations =
                user.locationIds.length === 0
                  ? 'All locations'
                  : user.locationIds
                      .map((id) => repo.index.locationById.get(id)?.name)
                      .filter(Boolean)
                      .join(', ');

              return (
                <li key={user.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                  <Avatar name={user.name} src={user.avatarUrl} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">
                      {user.name}
                      {user.id === session.user.id && (
                        <span className="ml-2 text-xs font-normal text-brand-700 dark:text-brand-300">you</span>
                      )}
                    </p>
                    <p className="truncate text-xs text-ink-muted">{user.email}</p>
                    <p className="truncate text-[11px] text-ink-subtle">
                      {locations}
                      {user.lastActiveAt && ` · active ${formatRelative(user.lastActiveAt, now)}`}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <Badge tone="brand" size="sm">{role?.name}</Badge>
                    <Badge tone={STATUS_TONES[user.status]} size="sm" variant="outline">
                      {humanize(user.status)}
                    </Badge>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card flush>
          <CardHeader
            title="Roles"
            description="Permissions are `module:action` strings — the registry checks them"
          />
          <div className="divide-y divide-line">
            {repo.data.roles.map((role) => {
              const ctx = {
                vertical: org.vertical,
                plan: org.plan,
                features: org.features,
                permissions: role.permissions,
              };
              const reachable = uniqueModuleKeys.filter((key) => {
                const module = MODULES.find((m) => m.key === key)!;
                return isModuleAvailable(module, ctx);
              }).length;
              const members = repo.data.users.filter((u) => u.roleId === role.id).length;

              return (
                <div key={role.id} className="px-4 py-3.5 sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-ink">{role.name}</p>
                        {role.system && (
                          <Badge tone="neutral" size="sm" variant="outline">System</Badge>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-ink-muted">{role.description}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="tnum text-sm font-semibold text-ink">
                        {reachable}/{uniqueModuleKeys.length}
                      </p>
                      <p className="text-[11px] text-ink-subtle">modules · {count(members)} members</p>
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap gap-1">
                    {role.permissions.slice(0, 10).map((permission) => (
                      <code
                        key={permission}
                        className={
                          'rounded px-1.5 py-0.5 text-[10px] ' +
                          (permission === '*'
                            ? 'bg-brand-100 text-brand-800 dark:bg-brand-900/50 dark:text-brand-200'
                            : 'bg-surface-sunken text-ink-muted')
                        }
                      >
                        {permission}
                      </code>
                    ))}
                    {role.permissions.length > 10 && (
                      <span className="text-[10px] text-ink-subtle">
                        +{role.permissions.length - 10} more
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </>
  );
}
