import type { Metadata, Viewport } from 'next';
import {
  buildCommandIndex,
  getMobileNavigation,
  getNavigation,
  isModuleAvailable,
  MODULES,
} from '@peek/core';
import { getRepository } from '@peek/data';
import { ToastProvider } from '@peek/ui';
import { AppShell } from '@/components/shell/app-shell';
import { getSession } from '@/lib/session';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'Operator Dashboard',
    template: '%s · Operator Dashboard',
  },
  description:
    'Bookings, rentals, resources, payments and AI agents for tour, activity and rental operators.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // The shell is a full-height app surface; zooming past 5× breaks the layout
  // but is left available for accessibility.
  maximumScale: 5,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#111418' },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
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
    <html lang="en" suppressHydrationWarning>
      <body>
        <ToastProvider>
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
        </ToastProvider>
      </body>
    </html>
  );
}
