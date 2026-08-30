'use client';

import * as React from 'react';
import { Bot, Send } from 'lucide-react';
import { formatRelative, formatDateTime } from '@peek/core';
import {
  Avatar,
  Badge,
  Button,
  Card,
  ChipFilter,
  EmptyState,
  SearchInput,
  Textarea,
  useToast,
  cn,
} from '@peek/ui';
import { humanize } from '@/lib/format';

export interface InboxMessage {
  id: string;
  direction: 'inbound' | 'outbound';
  body: string;
  at: string;
  status: string;
  sentBy: string;
}

export interface InboxThread {
  id: string;
  customerId: string;
  customerName: string;
  customerAvatar?: string;
  bookingId?: string;
  bookingCode?: string;
  channel: string;
  subject?: string;
  lastMessageAt: string;
  preview: string;
  unreadCount: number;
  status: string;
  assignedUserName?: string;
  agentSummary?: string;
  tags: string[];
  messages: InboxMessage[];
}

type FilterKey = 'all' | 'unread' | 'open' | 'assigned' | 'closed';

/**
 * Guest inbox.
 *
 * Two panes on desktop, one at a time on mobile — the list pushes the
 * conversation into view rather than trying to fit both on a phone. Agent
 * summaries sit above the thread so a manager can triage without reading every
 * message.
 */
export function Inbox({ threads, currentUserName }: { threads: InboxThread[]; currentUserName: string }) {
  const toast = useToast();
  const [search, setSearch] = React.useState('');
  const [filter, setFilter] = React.useState<FilterKey>('all');
  const [activeId, setActiveId] = React.useState<string | null>(threads[0]?.id ?? null);
  const [reply, setReply] = React.useState('');

  const now = React.useMemo(() => new Date().toISOString(), []);

  const visible = threads.filter((thread) => {
    const q = search.toLowerCase().trim();
    if (q && !`${thread.customerName} ${thread.preview} ${thread.subject ?? ''}`.toLowerCase().includes(q)) {
      return false;
    }
    switch (filter) {
      case 'unread': return thread.unreadCount > 0;
      case 'open': return thread.status === 'open';
      case 'assigned': return Boolean(thread.assignedUserName);
      case 'closed': return thread.status === 'closed';
      default: return true;
    }
  });

  const active = threads.find((t) => t.id === activeId) ?? null;

  const send = () => {
    if (!reply.trim()) return;
    toast.push({ title: 'Reply sent', description: `To ${active?.customerName}.`, tone: 'positive' });
    setReply('');
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
      {/* ------------------------ thread list ------------------------ */}
      <div className={cn('space-y-3', active && 'hidden lg:block')}>
        <SearchInput value={search} onValueChange={setSearch} placeholder="Search conversations…" />
        <ChipFilter<FilterKey>
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All', count: threads.length },
            { value: 'unread', label: 'Unread', count: threads.filter((t) => t.unreadCount > 0).length },
            { value: 'open', label: 'Open' },
            { value: 'assigned', label: 'Assigned' },
            { value: 'closed', label: 'Closed' },
          ]}
        />

        <Card flush className="overflow-hidden">
          {visible.length === 0 ? (
            <EmptyState title="No conversations" description="Nothing matches this filter." />
          ) : (
            <ul className="max-h-[calc(100dvh-18rem)] divide-y divide-line overflow-y-auto">
              {visible.map((thread) => (
                <li key={thread.id}>
                  <button
                    type="button"
                    onClick={() => setActiveId(thread.id)}
                    className={cn(
                      'w-full px-3.5 py-3 text-left transition-colors',
                      thread.id === activeId ? 'bg-brand-50 dark:bg-brand-900/25' : 'hover:bg-surface-sunken/60',
                    )}
                  >
                    <div className="flex items-start gap-2.5">
                      <Avatar name={thread.customerName} src={thread.customerAvatar} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="truncate text-[13px] font-medium text-ink">{thread.customerName}</p>
                          <span className="shrink-0 text-[11px] text-ink-subtle">
                            {formatRelative(thread.lastMessageAt, now)}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-xs text-ink-muted">{thread.preview}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1">
                          <Badge tone="neutral" size="sm" variant="outline">
                            {humanize(thread.channel)}
                          </Badge>
                          {thread.unreadCount > 0 && (
                            <Badge tone="brand" size="sm">{thread.unreadCount} new</Badge>
                          )}
                          {thread.tags.slice(0, 1).map((tag) => (
                            <Badge key={tag} tone="neutral" size="sm">{tag.replace(/_/g, ' ')}</Badge>
                          ))}
                        </div>
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* ------------------------ conversation ----------------------- */}
      {active ? (
        <Card flush className="flex min-h-[30rem] flex-col">
          <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setActiveId(null)}
                className="rounded-lg p-1.5 text-ink-subtle hover:bg-surface-sunken lg:hidden"
                aria-label="Back to list"
              >
                ←
              </button>
              <Avatar name={active.customerName} src={active.customerAvatar} size="sm" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">{active.customerName}</p>
                <p className="truncate text-xs text-ink-muted">
                  {active.subject ?? humanize(active.channel)}
                  {active.bookingCode && ` · ${active.bookingCode}`}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {active.assignedUserName && (
                <Badge tone="info" size="sm">{active.assignedUserName}</Badge>
              )}
              <Badge tone={active.status === 'open' ? 'positive' : 'neutral'} size="sm">
                {active.status}
              </Badge>
            </div>
          </div>

          {active.agentSummary && (
            <div className="flex items-start gap-2.5 border-b border-line bg-brand-50/60 px-4 py-2.5 dark:bg-brand-900/20 sm:px-5">
              <Bot className="mt-0.5 h-4 w-4 shrink-0 text-brand-600 dark:text-brand-300" />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-700 dark:text-brand-300">
                  Triage summary
                </p>
                <p className="mt-0.5 text-[13px] text-ink">{active.agentSummary}</p>
              </div>
            </div>
          )}

          <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
            {active.messages.map((message) => {
              const outbound = message.direction === 'outbound';
              return (
                <div key={message.id} className={cn('flex', outbound ? 'justify-end' : 'justify-start')}>
                  <div className={cn('max-w-[85%] sm:max-w-[70%]')}>
                    <div
                      className={cn(
                        'rounded-2xl px-3.5 py-2.5 text-sm',
                        outbound
                          ? 'rounded-br-sm bg-brand-600 text-white'
                          : 'rounded-bl-sm bg-surface-sunken text-ink',
                      )}
                    >
                      {message.body}
                    </div>
                    <p
                      className={cn(
                        'mt-1 flex items-center gap-1.5 text-[11px] text-ink-subtle',
                        outbound && 'justify-end',
                      )}
                    >
                      {formatDateTime(message.at)}
                      {outbound && (
                        <>
                          <span>·</span>
                          <span>{humanize(message.status)}</span>
                          {message.sentBy === 'agent' && (
                            <Badge tone="brand" size="sm" variant="outline">
                              <Bot className="h-2.5 w-2.5" />
                              Agent
                            </Badge>
                          )}
                          {message.sentBy === 'automation' && (
                            <Badge tone="neutral" size="sm" variant="outline">Automation</Badge>
                          )}
                        </>
                      )}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="border-t border-line p-3 sm:p-4">
            <Textarea
              rows={3}
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              placeholder={`Reply to ${active.customerName} on ${humanize(active.channel)}…`}
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button variant="primary" onClick={send} disabled={!reply.trim()}>
                <Send className="h-4 w-4" />
                Send as {currentUserName.split(' ')[0]}
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  setReply(
                    `Hi ${active.customerName.split(' ')[0]}, thanks for getting in touch — happy to help with that.`,
                  )
                }
              >
                Insert template
              </Button>
              <Button
                variant="ghost"
                className="ml-auto"
                onClick={() => toast.push({ title: 'Thread closed', tone: 'positive' })}
              >
                Close thread
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <Card flush className="hidden lg:block">
          <EmptyState title="Pick a conversation" description="Select a thread on the left to read and reply." />
        </Card>
      )}
    </div>
  );
}
