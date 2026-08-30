'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Bell,
  ChevronDown,
  Menu,
  MoreHorizontal,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type { CommandEntry, NavGroup, ModuleDescriptor } from '@peek/core';
import { Avatar, Badge, Button, cn } from '@peek/ui';
import { ModuleIcon } from '@/lib/icons';
import { CommandPalette } from './command-palette';

export interface ShellUser {
  name: string;
  email: string;
  avatarUrl?: string;
  roleName: string;
}

export interface ShellOrg {
  name: string;
  plan: string;
  locations: { id: string; name: string }[];
  activeLocationId?: string;
}

export interface ShellProps {
  nav: NavGroup[];
  mobileNav: ModuleDescriptor[];
  overflowNav: ModuleDescriptor[];
  commands: CommandEntry[];
  user: ShellUser;
  org: ShellOrg;
  unreadNotifications: number;
  pendingApprovals: number;
  children: React.ReactNode;
}

/**
 * The application shell.
 *
 * Desktop: a persistent grouped sidebar plus a top bar.
 * Mobile: a bottom tab bar with the four primary modules and a "More" sheet
 * holding everything else, which is how a phone-sized operator app has to work
 * once there are twenty modules.
 *
 * Nothing in here enumerates modules — it renders whatever the registry has
 * already filtered by plan, feature flags and permissions.
 */
export function AppShell({
  nav,
  mobileNav,
  overflowNav,
  commands,
  user,
  org,
  unreadNotifications,
  pendingApprovals,
  children,
}: ShellProps) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = React.useState(false);
  const [moreOpen, setMoreOpen] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);

  // Close every transient surface on navigation.
  React.useEffect(() => {
    setSidebarOpen(false);
    setMoreOpen(false);
    setPaletteOpen(false);
  }, [pathname]);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      {/* ------------------------- sidebar ------------------------- */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-[17rem] transform border-r border-line bg-surface transition-transform duration-200 lg:sticky lg:top-0 lg:z-auto lg:h-dvh lg:w-auto lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-full flex-col">
          <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-line px-4">
            <Link href="/" className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-[13px] font-bold text-white">
                {org.name.slice(0, 1)}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-semibold leading-tight text-ink">{org.name}</span>
                <span className="block text-[10px] uppercase tracking-wide text-ink-subtle">{org.plan} plan</span>
              </span>
            </Link>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="rounded-lg p-1.5 text-ink-subtle hover:bg-surface-sunken lg:hidden"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 py-3">
            {nav.map((group) => (
              <div key={group.key} className="mb-4 last:mb-0">
                <p className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-subtle">
                  {group.label}
                </p>
                <ul className="space-y-0.5">
                  {group.modules.map((module) => {
                    const active = isActive(module.href);
                    const badge =
                      module.key === 'workforce' && pendingApprovals > 0 ? pendingApprovals : undefined;
                    return (
                      <li key={module.key}>
                        <Link
                          href={module.href}
                          className={cn(
                            'group flex items-center gap-2.5 rounded-lg px-2 py-[7px] text-[13px] font-medium transition-colors',
                            active
                              ? 'bg-brand-50 text-brand-800 dark:bg-brand-900/40 dark:text-brand-100'
                              : 'text-ink-muted hover:bg-surface-sunken hover:text-ink',
                          )}
                        >
                          <ModuleIcon
                            name={module.icon}
                            className={cn('h-[17px] w-[17px] shrink-0', active ? 'text-brand-600 dark:text-brand-300' : '')}
                          />
                          <span className="min-w-0 flex-1 truncate">{module.label}</span>
                          {badge != null && (
                            <span className="tnum rounded-full bg-critical px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              {badge}
                            </span>
                          )}
                          {module.isNew && badge == null && (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" aria-label="New" />
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>

          <div className="shrink-0 border-t border-line p-3">
            <Link
              href="/settings/users"
              className="flex items-center gap-2.5 rounded-lg p-1.5 transition-colors hover:bg-surface-sunken"
            >
              <Avatar name={user.name} src={user.avatarUrl} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium text-ink">{user.name}</span>
                <span className="block truncate text-[11px] text-ink-subtle">{user.roleName}</span>
              </span>
            </Link>
          </div>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-ink/40 backdrop-blur-[2px] lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* -------------------------- main --------------------------- */}
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface/85 px-3 backdrop-blur sm:px-4">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="rounded-lg p-2 text-ink-muted transition-colors hover:bg-surface-sunken lg:hidden"
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex h-9 flex-1 items-center gap-2 rounded-lg border border-line bg-surface-sunken px-3 text-left text-sm text-ink-subtle transition-colors hover:border-line-strong sm:max-w-sm"
          >
            <Search className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate">Search or jump to…</span>
            <span className="hidden shrink-0 items-center gap-0.5 text-[10px] sm:flex">
              <kbd className="rounded border border-line bg-surface px-1 py-0.5">⌘</kbd>
              <kbd className="rounded border border-line bg-surface px-1 py-0.5">K</kbd>
            </span>
          </button>

          <div className="ml-auto flex items-center gap-1.5">
            <LocationSwitcher org={org} />

            <Link
              href="/notifications"
              className="relative rounded-lg p-2 text-ink-muted transition-colors hover:bg-surface-sunken"
              aria-label={`Notifications${unreadNotifications ? `, ${unreadNotifications} unread` : ''}`}
            >
              <Bell className="h-[18px] w-[18px]" />
              {unreadNotifications > 0 && (
                <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-critical px-1 text-[9px] font-bold text-white">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </Link>

            <Link
              href="/pos"
              className="hidden h-9 items-center gap-1.5 rounded-lg bg-brand-600 px-3 text-[13px] font-medium text-white shadow-sm transition-colors hover:bg-brand-700 sm:inline-flex"
            >
              <Plus className="h-4 w-4" />
              New booking
            </Link>
          </div>
        </header>

        <main className="min-w-0 flex-1 px-3 pb-24 pt-4 sm:px-5 sm:pb-10 lg:px-7">{children}</main>
      </div>

      {/* ----------------------- mobile tabs ----------------------- */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        aria-label="Primary"
      >
        <ul className="grid grid-cols-5">
          {mobileNav.map((module) => {
            const active = isActive(module.href);
            return (
              <li key={module.key}>
                <Link
                  href={module.href}
                  className={cn(
                    'flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium transition-colors',
                    active ? 'text-brand-600 dark:text-brand-300' : 'text-ink-subtle',
                  )}
                >
                  <ModuleIcon name={module.icon} className="h-5 w-5" />
                  {module.shortLabel ?? module.label}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className="flex w-full flex-col items-center gap-0.5 py-2 text-[10px] font-medium text-ink-subtle"
            >
              <MoreHorizontal className="h-5 w-5" />
              More
            </button>
          </li>
        </ul>
      </nav>

      {moreOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-ink/40 backdrop-blur-[2px] lg:hidden"
            onClick={() => setMoreOpen(false)}
            aria-hidden="true"
          />
          <div className="fixed inset-x-0 bottom-0 z-50 max-h-[80dvh] animate-sheet-up overflow-y-auto rounded-t-2xl bg-surface pb-[max(1rem,env(safe-area-inset-bottom))] shadow-overlay lg:hidden">
            <div className="sticky top-0 flex items-center justify-between border-b border-line bg-surface px-4 py-3">
              <div>
                <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-line-strong" />
                <p className="text-sm font-semibold text-ink">All modules</p>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="rounded-lg p-1.5 text-ink-subtle hover:bg-surface-sunken"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ul className="grid grid-cols-3 gap-1 p-3">
              {overflowNav.map((module) => (
                <li key={module.key}>
                  <Link
                    href={module.href}
                    className="flex flex-col items-center gap-1.5 rounded-xl p-3 text-center transition-colors hover:bg-surface-sunken"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-sunken text-ink-muted">
                      <ModuleIcon name={module.icon} className="h-5 w-5" />
                    </span>
                    <span className="text-[11px] font-medium leading-tight text-ink">
                      {module.shortLabel ?? module.label}
                    </span>
                    {module.isNew && (
                      <Badge tone="brand" size="sm">
                        New
                      </Badge>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} entries={commands} />
    </div>
  );
}

function LocationSwitcher({ org }: { org: ShellOrg }) {
  const [open, setOpen] = React.useState(false);
  const active = org.locations.find((l) => l.id === org.activeLocationId);

  const select = (id: string | undefined) => {
    // Persisted as a cookie so server components can scope their queries.
    document.cookie = `peek_active_location=${id ?? ''}; path=/; max-age=${id ? 60 * 60 * 24 * 30 : 0}`;
    setOpen(false);
    window.location.reload();
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-ink-muted transition-colors hover:bg-surface-sunken sm:inline-flex"
      >
        <span className="max-w-[10rem] truncate">{active?.name ?? 'All locations'}</span>
        <ChevronDown className="h-3.5 w-3.5" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden="true" />
          <div className="absolute right-0 z-50 mt-1 min-w-[14rem] rounded-xl border border-line bg-surface p-1 shadow-overlay">
            <button
              type="button"
              onClick={() => select(undefined)}
              className={cn(
                'w-full rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-surface-sunken',
                !org.activeLocationId && 'font-medium text-brand-700 dark:text-brand-300',
              )}
            >
              All locations
            </button>
            {org.locations.map((location) => (
              <button
                key={location.id}
                type="button"
                onClick={() => select(location.id)}
                className={cn(
                  'w-full rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-surface-sunken',
                  org.activeLocationId === location.id && 'font-medium text-brand-700 dark:text-brand-300',
                )}
              >
                {location.name}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
