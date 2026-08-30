import type { Metadata } from 'next';
import {
  buildCommandIndex,
  getMobileNavigation,
  getNavigation,
  isModuleAvailable,
  MODULES,
} from '@peek/core';
import { getRepository } from '@peek/data';
import { AppShell } from '@/components/shell/app-shell';
import { getSession } from '@/lib/session';

export const metadata: Metadata = {
  title: {
    default: 'Operator Dashboard',
    template: '%s · Operator Dashboard',
  },
};

/**
 * The operator shell.
 *
 * Nothing here enumerates modules — navigation, the mobile overflow sheet and
 * the command palette are all derived from the module registry, filtered by the
 * viewer's plan, feature flags, vertical and role permissions.
 */
export default async function OperatorLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  const repo = getRepository();
  const ctx = session.moduleContext;

  const nav = getNavigation(ctx);
  const mobileNav = getMobileNavigation(ctx);
  const mobileKeys = new Set(mobileNav.map((m) => m.key));

  // Everything the bottom bar could not fit goes into the "More" sheet, so no
  // module is ever unreachable on a phone.
  const seen = new Set<string>();
  const overflowNav = MODULES.filter((module) => {
    if (seen.has(module.key) || mobileKeys.has(module.key)) return false;
    if (!isModuleAvailable(module, ctx)) return false;
    seen.add(module.key);
    return true;
  });

  const unreadNotifications = repo.data.notifications.filter((n) => !n.read).length;
  const pendingApprovals = repo.data.agentTasks.filter((t) => t.status === 'proposed').length;

  return (
    <AppShell
      nav={nav}
      mobileNav={mobileNav}
      overflowNav={overflowNav}
      commands={buildCommandIndex(ctx)}
      user={{
        name: session.user.name,
        email: session.user.email,
        avatarUrl: session.user.avatarUrl,
        roleName: session.role.name,
      }}
      org={{
        name: session.org.name,
        plan: session.org.plan,
        locations: repo.data.locations.map((l) => ({ id: l.id, name: l.name })),
        activeLocationId: session.activeLocationId,
      }}
      unreadNotifications={unreadNotifications}
      pendingApprovals={pendingApprovals}
    >
      {children}
    </AppShell>
  );
}
