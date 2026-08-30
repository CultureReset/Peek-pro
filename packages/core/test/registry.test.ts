import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  MODULES,
  buildCommandIndex,
  findModule,
  getMobileNavigation,
  getNavigation,
  hasPermission,
  isModuleAvailable,
  moduleForPath,
  moduleLockReason,
  visibleTabs,
  type ModuleAccessContext,
} from '../src/index';

/**
 * Module registry tests.
 *
 * The registry is the one list the sidebar, the command palette, the mobile
 * sheet, the tab bar and every routing guard all read. That is what makes it
 * worth testing structurally: a malformed entry does not throw, it quietly
 * makes a module unreachable, or reachable by someone who should not see it,
 * on every surface at once.
 *
 * These exist because a duplicate `pos` entry sat in two groups undetected —
 * it took the marketing page counting `MODULES.length` to surface it.
 */

const OWNER: ModuleAccessContext = {
  vertical: 'rentals',
  plan: 'enterprise',
  features: Object.fromEntries(
    MODULES.flatMap((module) => module.requiredFeatures).map((feature) => [feature, true]),
  ),
  permissions: ['*'],
};

describe('registry structure', () => {
  it('has no duplicate keys', () => {
    const keys = MODULES.map((module) => module.key);
    const duplicates = keys.filter((key, index) => keys.indexOf(key) !== index);
    assert.deepEqual(
      duplicates,
      [],
      `a duplicate key makes findModule and moduleForPath ambiguous: ${duplicates.join(', ')}`,
    );
  });

  it('has no duplicate hrefs', () => {
    const hrefs = MODULES.map((module) => module.href);
    const duplicates = hrefs.filter((href, index) => hrefs.indexOf(href) !== index);
    assert.deepEqual(duplicates, [], `two modules claiming one route: ${duplicates.join(', ')}`);
  });

  it('gives every module the four things the gates need', () => {
    for (const module of MODULES) {
      assert.ok(module.label, `${module.key} has no label`);
      assert.ok(module.href.startsWith('/'), `${module.key} has a relative href`);
      assert.ok(module.permission.includes(':'), `${module.key} has a malformed permission`);
      assert.ok(module.minPlan, `${module.key} has no plan gate`);
      assert.ok(Array.isArray(module.verticals), `${module.key} has no vertical list`);
    }
  });

  it('gives every tab a unique href within its module', () => {
    for (const module of MODULES) {
      const hrefs = (module.tabs ?? []).map((tab) => tab.href);
      assert.equal(new Set(hrefs).size, hrefs.length, `${module.key} has duplicate tab routes`);
    }
  });

  it('orders modules uniquely within each group, so the sidebar is deterministic', () => {
    const groups = new Set(MODULES.map((module) => module.group));
    for (const group of groups) {
      const orders = MODULES.filter((module) => module.group === group).map((module) => module.order);
      assert.equal(
        new Set(orders).size,
        orders.length,
        `${group} has two modules at the same order, so their sequence is arbitrary`,
      );
    }
  });
});

describe('access gates', () => {
  it('shows an owner every module', () => {
    for (const module of MODULES) {
      assert.equal(isModuleAvailable(module, OWNER), true, `${module.key} hidden from an owner`);
    }
  });

  it('names the reason a module is locked', () => {
    const gated = MODULES.find((module) => module.minPlan === 'pro')!;
    const starter: ModuleAccessContext = { ...OWNER, plan: 'starter' };
    assert.equal(moduleLockReason(gated, starter), 'plan');

    const noPermission: ModuleAccessContext = { ...OWNER, permissions: [] };
    assert.equal(moduleLockReason(MODULES[0]!, noPermission), 'permission');
  });

  it('collapses the sidebar for a narrow role', () => {
    const guide: ModuleAccessContext = {
      ...OWNER,
      permissions: ['home:view', 'manifest:view', 'calendar:view', 'bookings:view'],
    };

    const visible = getNavigation(guide).flatMap((group) => group.modules);
    assert.ok(visible.length <= 4, `a guide should see at most 4 modules, saw ${visible.length}`);
    assert.ok(visible.every((module) => hasPermission(guide.permissions, module.permission)));
  });

  it('never returns more than four modules for the mobile bar', () => {
    assert.ok(getMobileNavigation(OWNER).length <= 4);
  });

  it('filters tabs by permission independently of the module', () => {
    const module = MODULES.find((entry) => (entry.tabs?.length ?? 0) > 0)!;
    const all = visibleTabs(module, OWNER);
    const none = visibleTabs(module, { ...OWNER, permissions: [module.permission] });
    assert.ok(none.length <= all.length);
  });
});

describe('routing', () => {
  it('resolves every module href back to that module', () => {
    for (const module of MODULES) {
      assert.equal(
        moduleForPath(module.href)?.key,
        module.key,
        `${module.href} did not resolve back to ${module.key}`,
      );
    }
  });

  it('resolves a detail route to its owning module by longest prefix', () => {
    assert.equal(moduleForPath('/bookings/bkg_123')?.key, 'bookings');
    assert.equal(moduleForPath('/settings/policies')?.key, 'settings');
  });

  it('resolves every tab href to its own module', () => {
    for (const module of MODULES) {
      for (const tab of module.tabs ?? []) {
        assert.equal(
          moduleForPath(tab.href)?.key,
          module.key,
          `${tab.href} resolved away from ${module.key}`,
        );
      }
    }
  });

  it('returns nothing for a path no module owns', () => {
    assert.equal(moduleForPath('/nonsense'), undefined);
  });
});

describe('command palette', () => {
  it('indexes every module an owner can see', () => {
    const index = buildCommandIndex(OWNER);
    for (const module of MODULES) {
      assert.ok(
        index.some((entry) => entry.href === module.href),
        `${module.key} is missing from the palette`,
      );
    }
  });

  it('excludes what a narrow role cannot reach', () => {
    const guide: ModuleAccessContext = { ...OWNER, permissions: ['home:view'] };
    const index = buildCommandIndex(guide);
    assert.ok(!index.some((entry) => entry.href === '/payments'));
  });
});

describe('findModule', () => {
  it('finds every key', () => {
    for (const module of MODULES) {
      assert.equal(findModule(module.key)?.key, module.key);
    }
  });
});
