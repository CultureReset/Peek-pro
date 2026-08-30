'use client';

import * as React from 'react';
import { cn } from './utils';
import { EmptyState, Skeleton } from './primitives';

/**
 * One table definition, two renderings.
 *
 * Desktop gets a real `<table>`; below `sm` the same column definitions are
 * re-projected into a stacked card list. Columns declare their own priority so
 * a screen never has to maintain two parallel layouts that drift apart.
 */
export interface Column<T> {
  key: string;
  header: React.ReactNode;
  /** Cell renderer. Receives the row and its index. */
  render: (row: T, index: number) => React.ReactNode;
  /** Column width class, e.g. `w-32`. */
  width?: string;
  align?: 'left' | 'right' | 'center';
  sortable?: boolean;
  /**
   * How the column behaves on small screens:
   * - `primary`   the card's title line
   * - `secondary` the card's subtitle line
   * - `meta`      a label/value row inside the card
   * - `trailing`  right-aligned on the card's title line (usually money)
   * - `hidden`    dropped entirely on mobile
   */
  mobile?: 'primary' | 'secondary' | 'meta' | 'trailing' | 'hidden';
  /** Hide below this breakpoint on desktop tables. */
  hideBelow?: 'md' | 'lg' | 'xl';
}

export interface DataTableProps<T> {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  /** Renders a checkbox column and drives bulk actions. */
  selectable?: boolean;
  selectedKeys?: string[];
  onSelectionChange?: (keys: string[]) => void;
  loading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  sort?: { field: string; direction: 'asc' | 'desc' };
  onSortChange?: (sort: { field: string; direction: 'asc' | 'desc' }) => void;
  className?: string;
  /** Sticky header — on by default for long lists. */
  stickyHeader?: boolean;
}

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  onRowClick,
  selectable,
  selectedKeys = [],
  onSelectionChange,
  loading,
  emptyTitle = 'Nothing here yet',
  emptyDescription,
  emptyAction,
  sort,
  onSortChange,
  className,
  stickyHeader = true,
}: DataTableProps<T>) {
  const selected = React.useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const allSelected = rows.length > 0 && rows.every((row) => selected.has(rowKey(row)));

  const toggleAll = () => {
    onSelectionChange?.(allSelected ? [] : rows.map(rowKey));
  };

  const toggleOne = (key: string) => {
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onSelectionChange?.([...next]);
  };

  const handleSort = (column: Column<T>) => {
    if (!column.sortable || !onSortChange) return;
    const direction = sort?.field === column.key && sort.direction === 'asc' ? 'desc' : 'asc';
    onSortChange({ field: column.key, direction });
  };

  if (loading) return <TableSkeleton columns={columns.length} />;

  if (rows.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />;
  }

  const desktopColumns = columns.filter((c) => c.mobile !== 'hidden' || true);
  const primary = columns.find((c) => c.mobile === 'primary') ?? columns[0];
  const secondary = columns.find((c) => c.mobile === 'secondary');
  const trailing = columns.find((c) => c.mobile === 'trailing');
  const meta = columns.filter((c) => c.mobile === 'meta');

  return (
    <div className={className}>
      {/* ---------------------- desktop table ---------------------- */}
      <div className="scroll-x hidden sm:block">
        <table className="w-full min-w-full border-collapse text-sm">
          <thead className={cn(stickyHeader && 'sticky top-0 z-10')}>
            <tr className="border-b border-line bg-surface-sunken/80 backdrop-blur">
              {selectable && (
                <th scope="col" className="w-10 px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleAll}
                    aria-label="Select all rows"
                    className="h-4 w-4 rounded border-line-strong text-brand-600 focus:ring-brand-500"
                  />
                </th>
              )}
              {desktopColumns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={cn(
                    'whitespace-nowrap px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle',
                    column.align === 'right' && 'text-right',
                    column.align === 'center' && 'text-center',
                    column.align !== 'right' && column.align !== 'center' && 'text-left',
                    column.width,
                    column.hideBelow === 'md' && 'hidden md:table-cell',
                    column.hideBelow === 'lg' && 'hidden lg:table-cell',
                    column.hideBelow === 'xl' && 'hidden xl:table-cell',
                  )}
                >
                  {column.sortable ? (
                    <button
                      type="button"
                      onClick={() => handleSort(column)}
                      className="inline-flex items-center gap-1 uppercase tracking-wide transition-colors hover:text-ink"
                    >
                      {column.header}
                      <SortIcon active={sort?.field === column.key} direction={sort?.direction} />
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const key = rowKey(row);
              const isSelected = selected.has(key);
              return (
                <tr
                  key={key}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cn(
                    'border-b border-line/70 last:border-0 transition-colors',
                    onRowClick && 'cursor-pointer hover:bg-surface-sunken/70',
                    isSelected && 'bg-brand-50/60 dark:bg-brand-900/20',
                  )}
                >
                  {selectable && (
                    <td className="px-3 py-2.5" onClick={(event) => event.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleOne(key)}
                        aria-label="Select row"
                        className="h-4 w-4 rounded border-line-strong text-brand-600 focus:ring-brand-500"
                      />
                    </td>
                  )}
                  {desktopColumns.map((column) => (
                    <td
                      key={column.key}
                      className={cn(
                        'px-3 py-2.5 align-middle text-ink',
                        column.align === 'right' && 'text-right',
                        column.align === 'center' && 'text-center',
                        column.hideBelow === 'md' && 'hidden md:table-cell',
                        column.hideBelow === 'lg' && 'hidden lg:table-cell',
                        column.hideBelow === 'xl' && 'hidden xl:table-cell',
                      )}
                    >
                      {column.render(row, index)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* ----------------------- mobile cards ----------------------- */}
      <ul className="divide-y divide-line sm:hidden">
        {rows.map((row, index) => {
          const key = rowKey(row);
          const isSelected = selected.has(key);
          return (
            <li key={key}>
              <div
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  'flex items-start gap-3 px-4 py-3',
                  onRowClick && 'cursor-pointer active:bg-surface-sunken',
                  isSelected && 'bg-brand-50/60 dark:bg-brand-900/20',
                )}
              >
                {selectable && (
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onClick={(event) => event.stopPropagation()}
                    onChange={() => toggleOne(key)}
                    aria-label="Select row"
                    className="mt-1 h-4 w-4 shrink-0 rounded border-line-strong text-brand-600 focus:ring-brand-500"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 text-sm font-medium text-ink">
                      {primary.render(row, index)}
                    </div>
                    {trailing && <div className="shrink-0 text-sm">{trailing.render(row, index)}</div>}
                  </div>
                  {secondary && (
                    <div className="mt-0.5 truncate text-xs text-ink-muted">{secondary.render(row, index)}</div>
                  )}
                  {meta.length > 0 && (
                    <dl className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                      {meta.map((column) => (
                        <div key={column.key} className="flex items-center gap-1.5 text-xs">
                          <dt className="text-ink-subtle">{column.header}</dt>
                          <dd className="text-ink">{column.render(row, index)}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SortIcon({ active, direction }: { active?: boolean; direction?: 'asc' | 'desc' }) {
  return (
    <svg
      className={cn('h-3 w-3 transition-opacity', active ? 'opacity-100' : 'opacity-30')}
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M6 2.5 3.5 5.5h5L6 2.5Z"
        fill="currentColor"
        opacity={active && direction === 'desc' ? 0.25 : 1}
      />
      <path
        d="M6 9.5 3.5 6.5h5L6 9.5Z"
        fill="currentColor"
        opacity={active && direction === 'asc' ? 0.25 : 1}
      />
    </svg>
  );
}

function TableSkeleton({ columns }: { columns: number }) {
  return (
    <div className="space-y-2 p-4">
      {Array.from({ length: 8 }).map((_, row) => (
        <div key={row} className="flex gap-3">
          {Array.from({ length: columns }).map((__, col) => (
            <Skeleton key={col} className={cn('h-8 flex-1', col === 0 && 'max-w-[18rem]')} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Bulk-action bar that appears once rows are selected. */
export function BulkActionBar({
  count,
  onClear,
  children,
}: {
  count: number;
  onClear: () => void;
  children: React.ReactNode;
}) {
  if (count === 0) return null;
  return (
    <div className="sticky bottom-[max(4.5rem,env(safe-area-inset-bottom))] z-30 mx-auto flex w-fit max-w-full items-center gap-3 rounded-full border border-line bg-surface px-4 py-2 shadow-overlay sm:bottom-6">
      <span className="tnum whitespace-nowrap text-sm font-medium text-ink">{count} selected</span>
      <div className="h-4 w-px bg-line" />
      <div className="flex items-center gap-1.5">{children}</div>
      <button
        type="button"
        onClick={onClear}
        className="ml-1 rounded-full p-1 text-ink-subtle transition-colors hover:bg-surface-sunken hover:text-ink"
        aria-label="Clear selection"
      >
        <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="m6 6 8 8M14 6l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}

export function Pagination({
  offset,
  limit,
  total,
  onChange,
}: {
  offset: number;
  limit: number;
  total: number;
  onChange: (nextOffset: number) => void;
}) {
  if (total <= limit) return null;
  const page = Math.floor(offset / limit) + 1;
  const pages = Math.ceil(total / limit);

  return (
    <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm">
      <p className="tnum text-xs text-ink-muted">
        {offset + 1}–{Math.min(offset + limit, total)} of {total.toLocaleString()}
      </p>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page === 1}
          onClick={() => onChange(Math.max(0, offset - limit))}
          className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink disabled:opacity-40 disabled:hover:bg-transparent"
        >
          Previous
        </button>
        <span className="tnum px-1 text-xs text-ink-muted">
          {page} / {pages}
        </span>
        <button
          type="button"
          disabled={page >= pages}
          onClick={() => onChange(offset + limit)}
          className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-sunken hover:text-ink disabled:opacity-40 disabled:hover:bg-transparent"
        >
          Next
        </button>
      </div>
    </div>
  );
}
