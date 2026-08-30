import { cookies } from 'next/headers';
import type { ModuleAccessContext, Organization, Role, User } from '@peek/core';
import { getRepository } from '@peek/data';

/**
 * Session resolution.
 *
 * There is no auth provider wired up in this replica, so the "signed-in user"
 * is read from a cookie and falls back to the owner. That is deliberate: the
 * point is to show that *every* access decision flows through one
 * `ModuleAccessContext`, so swapping in a real identity provider means changing
 * this file and nothing else.
 */
export const ACTIVE_USER_COOKIE = 'peek_active_user';
export const ACTIVE_LOCATION_COOKIE = 'peek_active_location';

export interface Session {
  org: Organization;
  user: User;
  role: Role;
  permissions: string[];
  moduleContext: ModuleAccessContext;
  /** Empty means "all locations". */
  activeLocationId?: string;
}

export async function getSession(): Promise<Session> {
  const repo = getRepository();
  const store = await cookies();

  const requestedUserId = store.get(ACTIVE_USER_COOKIE)?.value;
  const user =
    repo.data.users.find((u) => u.id === requestedUserId && u.status === 'active') ??
    repo.data.users.find((u) => u.roleId === 'role_0001') ??
    repo.data.users[0];

  const role = repo.data.roles.find((r) => r.id === user.roleId) ?? repo.data.roles[0];
  const org = repo.data.org;

  const requestedLocation = store.get(ACTIVE_LOCATION_COOKIE)?.value;
  const activeLocationId =
    requestedLocation && repo.data.locations.some((l) => l.id === requestedLocation)
      ? requestedLocation
      : undefined;

  return {
    org,
    user,
    role,
    permissions: role.permissions,
    moduleContext: {
      vertical: org.vertical,
      plan: org.plan,
      features: org.features,
      permissions: role.permissions,
    },
    activeLocationId,
  };
}

/** Locations the session may act on — empty `locationIds` means all of them. */
export function visibleLocationIds(session: Session): string[] {
  const repo = getRepository();
  if (session.user.locationIds.length > 0) return session.user.locationIds;
  return repo.data.locations.map((l) => l.id);
}
