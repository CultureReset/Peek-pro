'use client';

import * as React from 'react';
import { cn } from './utils';

/**
 * Overlays share one behaviour contract: escape closes, the backdrop closes,
 * body scroll locks while open, and focus returns to the trigger on close.
 */
function useDismiss(open: boolean, onClose: () => void) {
  React.useEffect(() => {
    if (!open) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };

    document.addEventListener('keydown', onKeyDown);
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = originalOverflow;
      previouslyFocused?.focus?.();
    };
  }, [open, onClose]);
}

function Backdrop({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-40 animate-fade-in bg-ink/40 backdrop-blur-[2px]"
      onClick={onClose}
      aria-hidden="true"
    />
  );
}

/* ------------------------------------------------------------------ *
 * Drawer — the workhorse for record detail
 * ------------------------------------------------------------------ */

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  /** Rendered in the sticky header, right of the title. */
  headerAction?: React.ReactNode;
  /** Sticky action bar pinned to the bottom. */
  footer?: React.ReactNode;
  width?: 'sm' | 'md' | 'lg' | 'xl';
  children: React.ReactNode;
}

/**
 * Slides in from the right on desktop and up from the bottom on mobile, which
 * is what makes one detail component work on both without a second layout.
 */
export function Drawer({
  open,
  onClose,
  title,
  description,
  headerAction,
  footer,
  width = 'md',
  children,
}: DrawerProps) {
  useDismiss(open, onClose);
  if (!open) return null;

  const widths = {
    sm: 'sm:max-w-md',
    md: 'sm:max-w-xl',
    lg: 'sm:max-w-3xl',
    xl: 'sm:max-w-5xl',
  };

  return (
    <>
      <Backdrop onClose={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : 'Details'}
        className={cn(
          'fixed z-50 flex flex-col bg-surface shadow-overlay',
          // Mobile: bottom sheet at 92% height. Desktop: full-height right rail.
          'inset-x-0 bottom-0 max-h-[92dvh] rounded-t-2xl animate-sheet-up',
          'sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-full sm:rounded-none sm:animate-slide-in-right',
          widths[width],
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-5 sm:py-4">
          <div className="min-w-0">
            {/* Grab handle, mobile only. */}
            <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-line-strong sm:hidden" />
            {title && <h2 className="truncate text-base font-semibold text-ink">{title}</h2>}
            {description && <p className="mt-0.5 truncate text-xs text-ink-muted">{description}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {headerAction}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-2 text-ink-subtle transition-colors hover:bg-surface-sunken hover:text-ink"
              aria-label="Close"
            >
              <svg className="h-4.5 w-4.5" width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">{children}</div>

        {footer && (
          <div className="flex flex-wrap items-center gap-2 border-t border-line bg-surface px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
            {footer}
          </div>
        )}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ *
 * Modal — for focused confirmations and short forms
 * ------------------------------------------------------------------ */

export function Modal({
  open,
  onClose,
  title,
  description,
  footer,
  size = 'md',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
  children?: React.ReactNode;
}) {
  useDismiss(open, onClose);
  if (!open) return null;

  const sizes = { sm: 'sm:max-w-sm', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl' };

  return (
    <>
      <Backdrop onClose={onClose} />
      <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6">
        <div
          role="dialog"
          aria-modal="true"
          className={cn(
            'flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-surface shadow-overlay',
            'animate-sheet-up sm:rounded-2xl sm:animate-slide-up',
            sizes[size],
          )}
        >
          {(title || description) && (
            <div className="border-b border-line px-5 py-4">
              {title && <h2 className="text-base font-semibold text-ink">{title}</h2>}
              {description && <p className="mt-1 text-sm text-ink-muted">{description}</p>}
            </div>
          )}
          <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && (
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface-sunken/60 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3">
              {footer}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ *
 * Dropdown menu
 * ------------------------------------------------------------------ */

export interface MenuItem {
  key: string;
  label: string;
  onSelect?: () => void;
  href?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  /** Tooltip explaining why the item is unavailable. */
  disabledReason?: string;
  destructive?: boolean;
  /** Renders a separator above this item. */
  separated?: boolean;
}

export function DropdownMenu({
  trigger,
  items,
  align = 'end',
  className,
}: {
  trigger: React.ReactNode;
  items: MenuItem[];
  align?: 'start' | 'end';
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={ref} className={cn('relative', className)}>
      <div onClick={() => setOpen((v) => !v)}>{trigger}</div>
      {open && (
        <div
          role="menu"
          className={cn(
            'absolute z-50 mt-1 min-w-[13rem] animate-slide-up overflow-hidden rounded-xl border border-line bg-surface p-1 shadow-overlay',
            align === 'end' ? 'right-0' : 'left-0',
          )}
        >
          {items.map((item) => (
            <React.Fragment key={item.key}>
              {item.separated && <div className="my-1 h-px bg-line" />}
              <button
                type="button"
                role="menuitem"
                disabled={item.disabled}
                title={item.disabled ? item.disabledReason : undefined}
                onClick={() => {
                  if (item.disabled) return;
                  setOpen(false);
                  item.onSelect?.();
                }}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors',
                  item.disabled
                    ? 'cursor-not-allowed text-ink-subtle'
                    : item.destructive
                      ? 'text-critical hover:bg-critical/10'
                      : 'text-ink hover:bg-surface-sunken',
                )}
              >
                {item.icon && <span className="shrink-0 text-ink-subtle">{item.icon}</span>}
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Tooltip — CSS only, no positioning library
 * ------------------------------------------------------------------ */

export function Tooltip({
  content,
  children,
  side = 'top',
}: {
  content: React.ReactNode;
  children: React.ReactNode;
  side?: 'top' | 'bottom';
}) {
  if (!content) return <>{children}</>;
  return (
    <span className="group/tt relative inline-flex">
      {children}
      <span
        role="tooltip"
        className={cn(
          'pointer-events-none absolute left-1/2 z-50 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-[11px] font-medium text-surface shadow-raised',
          'group-hover/tt:block group-focus-within/tt:block',
          side === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
        )}
      >
        {content}
      </span>
    </span>
  );
}

/* ------------------------------------------------------------------ *
 * Toasts
 * ------------------------------------------------------------------ */

export interface Toast {
  id: string;
  title: string;
  description?: string;
  tone?: 'neutral' | 'positive' | 'critical';
}

const ToastContext = React.createContext<{ push: (toast: Omit<Toast, 'id'>) => void } | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<Toast[]>([]);

  const push = React.useCallback((toast: Omit<Toast, 'id'>) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((current) => [...current, { ...toast, id }]);
    setTimeout(() => setToasts((current) => current.filter((t) => t.id !== id)), 4200);
  }, []);

  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:right-6 sm:left-auto sm:items-end">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={cn(
              'pointer-events-auto w-full max-w-sm animate-slide-up rounded-xl border bg-surface px-4 py-3 shadow-overlay',
              toast.tone === 'positive' && 'border-positive/30',
              toast.tone === 'critical' && 'border-critical/30',
              (!toast.tone || toast.tone === 'neutral') && 'border-line',
            )}
          >
            <p className="text-sm font-semibold text-ink">{toast.title}</p>
            {toast.description && <p className="mt-0.5 text-xs text-ink-muted">{toast.description}</p>}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/**
 * Safe outside a provider so components can be rendered in isolation — the
 * fallback is a no-op rather than a crash.
 */
export function useToast() {
  return React.useContext(ToastContext) ?? { push: () => undefined };
}
