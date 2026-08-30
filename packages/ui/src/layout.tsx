import * as React from 'react';
import { cn, TONE_CLASSES, type Tone } from './utils';

/** Standard page title block. Every module route uses this for consistency. */
export function PageHeader({
  title,
  description,
  actions,
  breadcrumb,
  className,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  breadcrumb?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={cn('mb-4 sm:mb-6', className)}>
      {breadcrumb && <div className="mb-1.5 text-xs text-ink-subtle">{breadcrumb}</div>}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-[-0.01em] text-ink sm:text-2xl">{title}</h1>
          {description && <p className="mt-1 max-w-2xl text-sm text-ink-muted">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

/** Filter/search row above a table. Wraps and scrolls cleanly on mobile. */
export function Toolbar({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn('flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center', className)}>{children}</div>
  );
}

/* ------------------------------------------------------------------ *
 * Stats
 * ------------------------------------------------------------------ */

export interface StatCardProps {
  label: string;
  value: React.ReactNode;
  /** Signed relative change against the prior period, e.g. 0.124 for +12.4%. */
  change?: number | null;
  /** Overrides the automatic colouring — useful when "down" is good. */
  changeTone?: Tone;
  changeLabel?: string;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  href?: string;
  footer?: React.ReactNode;
  className?: string;
}

export function StatCard({
  label,
  value,
  change,
  changeTone,
  changeLabel = 'vs prior period',
  hint,
  icon,
  footer,
  className,
}: StatCardProps) {
  const tone: Tone =
    changeTone ?? (change == null ? 'neutral' : change > 0.0005 ? 'positive' : change < -0.0005 ? 'critical' : 'neutral');

  return (
    <div className={cn('rounded-card border border-line bg-surface p-4 shadow-card', className)}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-ink-muted">{label}</p>
        {icon && <span className="shrink-0 text-ink-subtle">{icon}</span>}
      </div>
      <p className="tnum mt-1.5 text-2xl font-semibold tracking-[-0.02em] text-ink">{value}</p>
      {change != null && (
        <p className="mt-1.5 flex items-center gap-1.5 text-xs">
          <span className={cn('inline-flex items-center gap-0.5 font-medium', TONE_CLASSES[tone].text)}>
            <TrendArrow direction={change > 0 ? 'up' : change < 0 ? 'down' : 'flat'} />
            {change > 0 ? '+' : ''}
            {(change * 100).toFixed(1)}%
          </span>
          <span className="text-ink-subtle">{changeLabel}</span>
        </p>
      )}
      {hint && change == null && <p className="mt-1.5 text-xs text-ink-subtle">{hint}</p>}
      {footer && <div className="mt-3">{footer}</div>}
    </div>
  );
}

function TrendArrow({ direction }: { direction: 'up' | 'down' | 'flat' }) {
  if (direction === 'flat') {
    return (
      <svg className="h-3 w-3" viewBox="0 0 12 12" fill="none" aria-hidden="true">
        <path d="M2 6h8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg
      className={cn('h-3 w-3', direction === 'down' && 'rotate-180')}
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden="true"
    >
      <path d="M6 2.5v7M6 2.5 3 5.5M6 2.5l3 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function StatGrid({
  columns = 4,
  className,
  children,
}: {
  columns?: 2 | 3 | 4 | 5;
  className?: string;
  children: React.ReactNode;
}) {
  const cols = {
    2: 'grid-cols-2',
    3: 'grid-cols-2 lg:grid-cols-3',
    4: 'grid-cols-2 lg:grid-cols-4',
    5: 'grid-cols-2 md:grid-cols-3 xl:grid-cols-5',
  };
  return <div className={cn('grid gap-3', cols[columns], className)}>{children}</div>;
}

/* ------------------------------------------------------------------ *
 * Sections and lists
 * ------------------------------------------------------------------ */

export function SectionHeading({
  title,
  description,
  action,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mb-3 flex items-end justify-between gap-3', className)}>
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        {description && <p className="mt-0.5 text-xs text-ink-muted">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function DefinitionList({
  items,
  columns = 2,
  className,
}: {
  items: { label: React.ReactNode; value: React.ReactNode; span?: boolean }[];
  columns?: 1 | 2 | 3;
  className?: string;
}) {
  const cols = { 1: 'grid-cols-1', 2: 'grid-cols-1 sm:grid-cols-2', 3: 'grid-cols-1 sm:grid-cols-3' };
  return (
    <dl className={cn('grid gap-x-6 gap-y-3', cols[columns], className)}>
      {items.map((item, index) => (
        <div key={index} className={cn(item.span && 'sm:col-span-full')}>
          <dt className="text-xs text-ink-subtle">{item.label}</dt>
          <dd className="mt-0.5 text-sm text-ink">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Vertical activity feed used by audit logs, run histories and booking notes. */
export function Timeline({
  items,
  className,
}: {
  items: {
    id: string;
    title: React.ReactNode;
    description?: React.ReactNode;
    timestamp?: React.ReactNode;
    tone?: Tone;
    icon?: React.ReactNode;
  }[];
  className?: string;
}) {
  return (
    <ol className={cn('relative space-y-4', className)}>
      {items.map((item, index) => (
        <li key={item.id} className="relative flex gap-3 pl-1">
          {index < items.length - 1 && (
            <span className="absolute left-[9px] top-6 h-[calc(100%+0.25rem)] w-px bg-line" aria-hidden="true" />
          )}
          <span
            className={cn(
              'relative z-10 mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full ring-4 ring-surface',
              item.icon ? 'bg-surface-sunken text-ink-muted' : TONE_CLASSES[item.tone ?? 'neutral'].dot,
            )}
          >
            {item.icon}
          </span>
          <div className="min-w-0 flex-1 pb-0.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <p className="text-sm text-ink">{item.title}</p>
              {item.timestamp && <span className="shrink-0 text-xs text-ink-subtle">{item.timestamp}</span>}
            </div>
            {item.description && <div className="mt-0.5 text-xs text-ink-muted">{item.description}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/* ------------------------------------------------------------------ *
 * Tabs and segmented controls
 * ------------------------------------------------------------------ */

export function TabBar({
  tabs,
  activeKey,
  className,
  renderLink,
}: {
  tabs: { key: string; label: string; href: string; badge?: React.ReactNode; isNew?: boolean }[];
  activeKey?: string;
  className?: string;
  /** Injected so the design system stays free of a router dependency. */
  renderLink: (props: { href: string; className: string; children: React.ReactNode; key: string }) => React.ReactNode;
}) {
  return (
    <div className={cn('no-scrollbar -mx-4 mb-4 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0', className)}>
      {tabs.map((tab) =>
        renderLink({
          key: tab.key,
          href: tab.href,
          className: cn(
            'relative shrink-0 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors',
            tab.key === activeKey
              ? 'border-brand-600 text-ink'
              : 'border-transparent text-ink-muted hover:border-line-strong hover:text-ink',
          ),
          children: (
            <span className="inline-flex items-center gap-1.5">
              {tab.label}
              {tab.badge != null && (
                <span className="tnum rounded-full bg-surface-sunken px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                  {tab.badge}
                </span>
              )}
              {tab.isNew && <span className="h-1.5 w-1.5 rounded-full bg-brand-500" aria-label="New" />}
            </span>
          ),
        }),
      )}
    </div>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  className,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  size?: 'sm' | 'md';
  className?: string;
}) {
  return (
    <div
      className={cn(
        'inline-flex shrink-0 rounded-lg bg-surface-sunken p-0.5 ring-1 ring-inset ring-line',
        className,
      )}
      role="radiogroup"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            'rounded-[6px] font-medium transition-colors',
            size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-[13px]',
            option.value === value
              ? 'bg-surface text-ink shadow-card'
              : 'text-ink-muted hover:text-ink',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** Two-column detail layout: content on the left, sidebar on the right. */
export function SplitLayout({
  main,
  aside,
  className,
}: {
  main: React.ReactNode;
  aside: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-6', className)}>
      <div className="min-w-0">{main}</div>
      <div className="min-w-0 space-y-4">{aside}</div>
    </div>
  );
}
