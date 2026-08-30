'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { CornerDownLeft, Search } from 'lucide-react';
import type { CommandEntry } from '@peek/core';
import { cn } from '@peek/ui';
import { ModuleIcon } from '@/lib/icons';

interface SearchHit {
  id: string;
  label: string;
  section: string;
  href: string;
  icon: string;
  sublabel?: string;
}

/**
 * Command palette (⌘K).
 *
 * Navigation entries come from the module registry — already filtered by the
 * viewer's permissions — and record search hits the API, so the palette can
 * find a booking by code or a guest by email without leaving the keyboard.
 */
export function CommandPalette({
  open,
  onClose,
  entries,
}: {
  open: boolean;
  onClose: () => void;
  entries: CommandEntry[];
}) {
  const router = useRouter();
  const [query, setQuery] = React.useState('');
  const [cursor, setCursor] = React.useState(0);
  const [remote, setRemote] = React.useState<SearchHit[]>([]);
  const [searching, setSearching] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setQuery('');
      setCursor(0);
      setRemote([]);
    }
  }, [open]);

  // Debounced record search. Navigation results stay instant and local.
  React.useEffect(() => {
    if (!open || query.trim().length < 2) {
      setRemote([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
        });
        if (response.ok) setRemote((await response.json()).results ?? []);
      } catch {
        // Aborted or offline — the local results still stand.
      } finally {
        setSearching(false);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, open]);

  const local = React.useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return entries.slice(0, 8);
    return entries
      .map((entry) => {
        const label = entry.label.toLowerCase();
        let score = 0;
        if (label.startsWith(q)) score = 100;
        else if (label.includes(q)) score = 60;
        else if (entry.keywords.some((k) => k.includes(q))) score = 30;
        return { entry, score };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map((r) => r.entry);
  }, [entries, query]);

  const results: SearchHit[] = React.useMemo(
    () => [
      ...local.map((e) => ({ id: e.id, label: e.label, section: e.section, href: e.href, icon: e.icon })),
      ...remote,
    ],
    [local, remote],
  );

  React.useEffect(() => {
    setCursor(0);
  }, [results.length]);

  if (!open) return null;

  const go = (hit: SearchHit) => {
    onClose();
    router.push(hit.href);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setCursor((c) => Math.min(results.length - 1, c + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setCursor((c) => Math.max(0, c - 1));
    } else if (event.key === 'Enter' && results[cursor]) {
      event.preventDefault();
      go(results[cursor]);
    } else if (event.key === 'Escape') {
      onClose();
    }
  };

  // Group consecutive results so section headers render once each.
  const grouped: { section: string; hits: SearchHit[] }[] = [];
  for (const hit of results) {
    const last = grouped[grouped.length - 1];
    if (last && last.section === hit.section) last.hits.push(hit);
    else grouped.push({ section: hit.section, hits: [hit] });
  }

  let flatIndex = -1;

  return (
    <>
      <div className="fixed inset-0 z-[60] bg-ink/40 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
      <div className="fixed inset-x-0 top-0 z-[70] flex justify-center p-3 sm:p-6 sm:pt-[12vh]">
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
          className="w-full max-w-xl animate-slide-up overflow-hidden rounded-2xl border border-line bg-surface shadow-overlay"
        >
          <div className="flex items-center gap-2.5 border-b border-line px-4">
            <Search className="h-4 w-4 shrink-0 text-ink-subtle" />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Search bookings, guests, products — or jump to a module"
              className="h-12 min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-ink-subtle focus:outline-none"
            />
            {searching && <span className="shrink-0 text-[11px] text-ink-subtle">Searching…</span>}
          </div>

          <div className="max-h-[60vh] overflow-y-auto p-2">
            {results.length === 0 ? (
              <p className="px-3 py-8 text-center text-sm text-ink-muted">
                {query.trim().length < 2 ? 'Type at least two characters to search records.' : 'No matches.'}
              </p>
            ) : (
              grouped.map((group) => (
                <div key={group.section} className="mb-1.5 last:mb-0">
                  <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">
                    {group.section}
                  </p>
                  <ul>
                    {group.hits.map((hit) => {
                      flatIndex += 1;
                      const index = flatIndex;
                      return (
                        <li key={hit.id}>
                          <button
                            type="button"
                            onMouseEnter={() => setCursor(index)}
                            onClick={() => go(hit)}
                            className={cn(
                              'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors',
                              index === cursor ? 'bg-surface-sunken' : 'hover:bg-surface-sunken/60',
                            )}
                          >
                            <ModuleIcon name={hit.icon} className="h-4 w-4 shrink-0 text-ink-subtle" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm text-ink">{hit.label}</span>
                              {hit.sublabel && (
                                <span className="block truncate text-xs text-ink-subtle">{hit.sublabel}</span>
                              )}
                            </span>
                            {index === cursor && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </>
  );
}
