'use client';

import * as React from 'react';
import { Eye } from 'lucide-react';
import { Alert, Button, Select } from '@peek/ui';

/**
 * Role preview.
 *
 * Switching the acting user re-renders the entire shell from the module
 * registry — navigation, the command palette and every route guard — which is
 * the fastest way to show that access is genuinely data-driven rather than
 * cosmetic.
 */
export function UserSwitcher({
  users,
  activeUserId,
}: {
  users: { id: string; name: string; roleName: string; status: string }[];
  activeUserId: string;
}) {
  const [pending, setPending] = React.useState(activeUserId);

  const apply = () => {
    document.cookie = `peek_active_user=${pending}; path=/; max-age=${60 * 60 * 24 * 30}`;
    window.location.href = '/';
  };

  const active = users.find((u) => u.id === activeUserId);

  return (
    <Alert
      tone="brand"
      title="Preview the dashboard as another role"
      action={
        <Button size="sm" variant="primary" onClick={apply} disabled={pending === activeUserId}>
          <Eye className="h-3.5 w-3.5" />
          Switch
        </Button>
      }
    >
      <p className="mb-2">
        You are currently viewing as <strong>{active?.name}</strong> ({active?.roleName}). A Guide sees four
        modules; an Owner sees all of them — the difference comes entirely from the role&apos;s permission list.
      </p>
      <Select
        aria-label="Acting user"
        value={pending}
        onChange={(event) => setPending(event.target.value)}
        options={users
          .filter((u) => u.status === 'active')
          .map((user) => ({ value: user.id, label: `${user.name} — ${user.roleName}` }))}
        className="max-w-sm"
      />
    </Alert>
  );
}
