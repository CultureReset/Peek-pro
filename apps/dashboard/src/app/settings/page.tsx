import { formatDate } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  DefinitionList,
  PageHeader,
  Progress,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { count, humanize, percent } from '@/lib/format';

export const metadata = { title: 'Company settings' };

/**
 * Company profile and the onboarding checklist.
 *
 * The checklist is not decoration — each step deep-links into the module that
 * completes it, and the registry uses the same hrefs, so a step can never point
 * somewhere that no longer exists.
 */
export default function SettingsPage() {
  const repo = getRepository();
  const org = repo.data.org;

  const steps = org.onboarding.steps;
  const done = steps.filter((s) => s.status === 'done').length;
  const remaining = steps.filter((s) => s.status !== 'done' && s.status !== 'skipped');
  const remainingMinutes = remaining.reduce((sum, s) => sum + s.estimateMinutes, 0);

  return (
    <>
      <PageHeader
        title="Settings"
        description="Company profile, branding and the setup checklist."
      />
      <ModuleChrome moduleKey="settings" />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          <Card flush>
            <CardHeader title="Company" description="Shown on confirmations, receipts and the booking flow" />
            <CardBody>
              <DefinitionList
                columns={2}
                items={[
                  { label: 'Trading name', value: org.name },
                  { label: 'Legal name', value: org.legalName },
                  { label: 'Vertical', value: humanize(org.vertical) },
                  { label: 'Plan', value: <Badge tone="brand">{humanize(org.plan)}</Badge> },
                  { label: 'Currency', value: org.currency },
                  { label: 'Timezone', value: org.timezone },
                  { label: 'Contact email', value: org.contact.email ?? '—' },
                  { label: 'Contact phone', value: org.contact.phone ?? '—' },
                  {
                    label: 'Registered address',
                    value: `${org.address.line1}, ${org.address.city}, ${org.address.region} ${org.address.postalCode}`,
                    span: true,
                  },
                ]}
              />
            </CardBody>
          </Card>

          <Card flush>
            <CardHeader title="Branding" description="Applied across the booking flow, emails and this dashboard" />
            <CardBody className="space-y-4">
              <div className="flex flex-wrap gap-4">
                <div>
                  <p className="mb-1.5 text-xs text-ink-subtle">Primary</p>
                  <div className="flex items-center gap-2">
                    <span
                      className="h-9 w-9 rounded-lg ring-1 ring-inset ring-line"
                      style={{ backgroundColor: org.branding.primaryColor }}
                    />
                    <code className="text-xs text-ink-muted">{org.branding.primaryColor}</code>
                  </div>
                </div>
                <div>
                  <p className="mb-1.5 text-xs text-ink-subtle">Accent</p>
                  <div className="flex items-center gap-2">
                    <span
                      className="h-9 w-9 rounded-lg ring-1 ring-inset ring-line"
                      style={{ backgroundColor: org.branding.accentColor }}
                    />
                    <code className="text-xs text-ink-muted">{org.branding.accentColor}</code>
                  </div>
                </div>
              </div>

              <DefinitionList
                columns={2}
                items={[
                  { label: 'Booking flow theme', value: humanize(org.branding.bookingFlowTheme) },
                  { label: 'Email from name', value: org.branding.emailFromName },
                  { label: 'Reply-to address', value: org.branding.emailReplyTo, span: true },
                ]}
              />
            </CardBody>
          </Card>
        </div>

        <Card flush className="lg:sticky lg:top-[4.5rem] lg:self-start">
          <CardHeader
            title="Setup checklist"
            description={
              remaining.length === 0
                ? `Completed ${org.onboarding.completedAt ? formatDate(org.onboarding.completedAt) : ''}`
                : `${remainingMinutes} minutes of work left`
            }
            action={
              <span className="tnum text-sm font-semibold text-ink">
                {done}/{steps.length}
              </span>
            }
          />
          <div className="px-4 pt-3 sm:px-5">
            <Progress value={done} max={steps.length} tone="positive" />
          </div>
          <ul className="divide-y divide-line">
            {steps.map((step) => (
              <li key={step.key}>
                <a
                  href={step.href}
                  className="flex items-start gap-2.5 px-4 py-2.5 transition-colors hover:bg-surface-sunken/60 sm:px-5"
                >
                  <span
                    className={
                      'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] ' +
                      (step.status === 'done'
                        ? 'bg-positive text-white'
                        : 'ring-1 ring-inset ring-line-strong')
                    }
                  >
                    {step.status === 'done' ? '✓' : ''}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={
                        'block text-[13px] ' +
                        (step.status === 'done' ? 'text-ink-muted line-through' : 'font-medium text-ink')
                      }
                    >
                      {step.label}
                    </span>
                    <span className="block text-[11px] text-ink-subtle">{step.description}</span>
                  </span>
                  {step.status !== 'done' && (
                    <span className="shrink-0 text-[11px] text-ink-subtle">{step.estimateMinutes}m</span>
                  )}
                </a>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
