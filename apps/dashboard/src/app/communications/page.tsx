import { getRepository } from '@peek/data';
import { PageHeader, StatCard, StatGrid } from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { Inbox, type InboxThread } from '@/components/communications/inbox';
import { getSession } from '@/lib/session';
import { count, percent } from '@/lib/format';

export const metadata = { title: 'Inbox' };

/**
 * Guest conversations across email, SMS and WhatsApp in one thread list.
 *
 * Threads carry the triage agent's summary where it has run, which is what
 * makes a 40-thread backlog survivable on a Saturday morning.
 */
export default async function CommunicationsPage() {
  const repo = getRepository();
  const session = await getSession();

  const threads: InboxThread[] = [...repo.data.threads]
    .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
    .map((thread) => {
      const customer = repo.index.customerById.get(thread.customerId);
      const booking = thread.bookingId ? repo.getBooking(thread.bookingId) : undefined;
      const assignedUser = thread.assignedUserId
        ? repo.data.users.find((u) => u.id === thread.assignedUserId)
        : undefined;

      return {
        id: thread.id,
        customerId: thread.customerId,
        customerName: customer ? `${customer.firstName} ${customer.lastName}` : 'Guest',
        customerAvatar: customer?.avatarUrl,
        bookingId: booking?.id,
        bookingCode: booking?.code,
        channel: thread.channel,
        subject: thread.subject,
        lastMessageAt: thread.lastMessageAt,
        preview: thread.lastMessagePreview,
        unreadCount: thread.unreadCount,
        status: thread.status,
        assignedUserName: assignedUser?.name,
        agentSummary: thread.agentSummary,
        tags: thread.tags,
        messages: repo.data.messages
          .filter((m) => m.threadId === thread.id)
          .sort((a, b) => a.queuedAt.localeCompare(b.queuedAt))
          .map((message) => ({
            id: message.id,
            direction: message.direction,
            body: message.body,
            at: message.queuedAt,
            status: message.status,
            sentBy: message.sentBy,
          })),
      };
    });

  const unread = threads.reduce((sum, t) => sum + t.unreadCount, 0);
  const open = threads.filter((t) => t.status === 'open').length;
  const agentHandled = repo.data.messages.filter((m) => m.sentBy === 'agent').length;
  const outbound = repo.data.messages.filter((m) => m.direction === 'outbound').length;

  return (
    <>
      <PageHeader
        title="Inbox"
        description="Every guest conversation, whichever channel it arrived on."
      />
      <ModuleChrome moduleKey="communications" badges={{ inbox: unread }} />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Open threads" value={count(open)} />
        <StatCard
          label="Unread messages"
          value={count(unread)}
          changeTone={unread > 0 ? 'caution' : 'positive'}
        />
        <StatCard
          label="Handled by the agent"
          value={outbound > 0 ? percent(agentHandled / outbound) : '—'}
          hint={`${count(agentHandled)} of ${count(outbound)} replies`}
        />
        <StatCard label="Conversations" value={count(threads.length)} />
      </StatGrid>

      <Inbox threads={threads} currentUserName={session.user.name} />
    </>
  );
}
