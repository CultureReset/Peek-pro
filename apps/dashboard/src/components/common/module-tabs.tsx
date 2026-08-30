'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { TabBar } from '@peek/ui';

export interface ModuleTabItem {
  key: string;
  label: string;
  href: string;
  badge?: number;
  isNew?: boolean;
}

/**
 * Sub-navigation for a module. Tabs come from the registry, so a module's
 * shape is declared in one place rather than re-typed into every page.
 *
 * Matching handles both path tabs (`/payments/payouts`) and query tabs
 * (`/bookings?range=today`), which the registry mixes freely.
 */
export function ModuleTabs({ tabs }: { tabs: ModuleTabItem[] }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const current = searchParams.toString();
  const currentUrl = current ? `${pathname}?${current}` : pathname;

  const activeKey = [...tabs]
    .sort((a, b) => b.href.length - a.href.length)
    .find((tab) => (tab.href.includes('?') ? currentUrl === tab.href : pathname === tab.href))?.key
    // Fall back to the longest path prefix so nested routes keep their tab lit.
    ?? [...tabs]
      .filter((tab) => !tab.href.includes('?'))
      .sort((a, b) => b.href.length - a.href.length)
      .find((tab) => pathname.startsWith(`${tab.href}/`))?.key;

  return (
    <TabBar
      tabs={tabs}
      activeKey={activeKey}
      renderLink={({ href, className, children, key }) => (
        <Link key={key} href={href} className={className}>
          {children}
        </Link>
      )}
    />
  );
}
