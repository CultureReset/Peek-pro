import { getRepository } from '@peek/data';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { count, humanize, percent } from '@/lib/format';

export const metadata = { title: 'Message templates' };

const CHANNEL_TONES = { email: 'brand', sms: 'info', whatsapp: 'positive', push: 'purple', in_app: 'neutral' } as const;

/**
 * Message templates.
 *
 * Bodies are rendered with merge tags highlighted so it is obvious at a glance
 * what gets substituted. Sent messages snapshot their rendered body, so editing
 * a template never rewrites what a guest actually received.
 */
export default function TemplatesPage() {
  const repo = getRepository();

  const templates = repo.data.messageTemplates;
  const totalSent = templates.reduce((sum, t) => sum + (t.stats?.sent ?? 0), 0);
  const totalOpened = templates.reduce((sum, t) => sum + (t.stats?.opened ?? 0), 0);
  const totalClicked = templates.reduce((sum, t) => sum + (t.stats?.clicked ?? 0), 0);

  const byKind = new Map<string, typeof templates>();
  for (const template of templates) {
    const list = byKind.get(template.kind) ?? [];
    list.push(template);
    byKind.set(template.kind, list);
  }

  return (
    <>
      <PageHeader
        title="Message templates"
        description="Reusable bodies for every lifecycle moment, with merge tags filled in at send time."
      />
      <ModuleChrome moduleKey="communications" />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Templates" value={count(templates.length)} />
        <StatCard label="Messages sent" value={count(totalSent)} />
        <StatCard label="Open rate" value={totalSent > 0 ? percent(totalOpened / totalSent) : '—'} />
        <StatCard label="Click rate" value={totalOpened > 0 ? percent(totalClicked / totalOpened) : '—'} />
      </StatGrid>

      <div className="space-y-5">
        {[...byKind.entries()].map(([kind, items]) => (
          <section key={kind}>
            <h2 className="mb-2 text-sm font-semibold text-ink">{humanize(kind)}</h2>
            <div className="grid gap-3 lg:grid-cols-2">
              {items.map((template) => (
                <Card key={template.id} flush>
                  <CardHeader
                    title={template.name}
                    description={template.subject}
                    action={
                      <div className="flex items-center gap-1.5">
                        <Badge tone={CHANNEL_TONES[template.channel]} size="sm">
                          {humanize(template.channel)}
                        </Badge>
                        {template.system && (
                          <Badge tone="neutral" size="sm" variant="outline">System</Badge>
                        )}
                      </div>
                    }
                  />
                  <CardBody className="space-y-3">
                    <div className="max-h-40 overflow-y-auto rounded-lg bg-surface-sunken p-3">
                      {template.body.split('\n').map((line, index) => {
                        if (!line.trim()) return <div key={index} className="h-1.5" />;
                        const parts = line.split(/(\{\{[^}]+\}\}|\*\*[^*]+\*\*)/g);
                        return (
                          <p key={index} className="mb-1 text-xs leading-relaxed text-ink-muted">
                            {parts.map((part, partIndex) => {
                              if (part.startsWith('{{')) {
                                return (
                                  <code
                                    key={partIndex}
                                    className="rounded bg-brand-100 px-1 text-[11px] text-brand-800 dark:bg-brand-900/50 dark:text-brand-200"
                                  >
                                    {part}
                                  </code>
                                );
                              }
                              if (part.startsWith('**')) {
                                return (
                                  <strong key={partIndex} className="text-ink">
                                    {part.slice(2, -2)}
                                  </strong>
                                );
                              }
                              return <span key={partIndex}>{part}</span>;
                            })}
                          </p>
                        );
                      })}
                    </div>

                    {template.stats && (
                      <dl className="grid grid-cols-4 gap-2 text-center">
                        <div>
                          <dt className="text-[10px] text-ink-subtle">Sent</dt>
                          <dd className="tnum text-[13px] font-semibold text-ink">{count(template.stats.sent)}</dd>
                        </div>
                        <div>
                          <dt className="text-[10px] text-ink-subtle">Delivered</dt>
                          <dd className="tnum text-[13px] font-semibold text-ink">
                            {count(template.stats.delivered)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] text-ink-subtle">Open</dt>
                          <dd className="tnum text-[13px] font-semibold text-ink">
                            {percent(template.stats.opened / Math.max(1, template.stats.delivered))}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] text-ink-subtle">Click</dt>
                          <dd className="tnum text-[13px] font-semibold text-ink">
                            {percent(template.stats.clicked / Math.max(1, template.stats.opened))}
                          </dd>
                        </div>
                      </dl>
                    )}
                  </CardBody>
                </Card>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
