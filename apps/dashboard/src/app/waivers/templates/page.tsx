import { formatDate } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  PageHeader,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { count, humanize } from '@/lib/format';

export const metadata = { title: 'Waiver templates' };

const STATUS_TONES = { draft: 'caution', active: 'positive', retired: 'neutral' } as const;

/**
 * Waiver templates.
 *
 * Templates are versioned, and every signature records the version it was
 * shown. Editing a live template therefore never rewrites history — it creates
 * the next version for future signers.
 */
export default function WaiverTemplatesPage() {
  const repo = getRepository();

  const signatureCounts = repo.data.waiverSignatures.reduce<Record<string, number>>((acc, signature) => {
    acc[signature.templateId] = (acc[signature.templateId] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <>
      <PageHeader
        title="Waiver templates"
        description="Versioned liability documents, with the questions asked alongside the signature."
      />
      <ModuleChrome moduleKey="waivers" />

      <div className="space-y-4">
        {repo.data.waiverTemplates.map((template) => {
          const products = template.productIds
            .map((id) => repo.index.productById.get(id)?.name)
            .filter(Boolean);

          return (
            <Card key={template.id} flush>
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    {template.name}
                    <span className="tnum rounded bg-surface-sunken px-1.5 py-0.5 text-[11px] text-ink-subtle">
                      v{template.version}
                    </span>
                  </span>
                }
                description={
                  template.publishedAt
                    ? `Published ${formatDate(template.publishedAt)} · ${count(signatureCounts[template.id] ?? 0)} signatures`
                    : 'Not published'
                }
                action={
                  <Badge tone={STATUS_TONES[template.status]} dot>
                    {humanize(template.status)}
                  </Badge>
                }
              />
              <CardBody className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                    Document body
                  </p>
                  {/* Merge tags are highlighted so it is obvious what gets substituted. */}
                  <div className="max-h-64 overflow-y-auto rounded-xl border border-line bg-surface-sunken p-3">
                    {template.body.split('\n').map((line, index) => {
                      if (!line.trim()) return <div key={index} className="h-2" />;
                      const isHeading = line.startsWith('#');
                      const text = line.replace(/^#+\s*/, '');
                      const parts = text.split(/(\{\{[^}]+\}\}|\*\*[^*]+\*\*)/g);

                      return (
                        <p
                          key={index}
                          className={
                            isHeading
                              ? 'mb-2 text-sm font-semibold text-ink'
                              : 'mb-1.5 text-xs leading-relaxed text-ink-muted'
                          }
                        >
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
                </div>

                <div className="space-y-4">
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                      Fields collected
                    </p>
                    <ul className="space-y-1.5">
                      {template.fields.map((field) => (
                        <li key={field.id} className="flex items-center justify-between gap-3 text-[13px]">
                          <span className="min-w-0 truncate text-ink">
                            {field.label}
                            {field.required && <span className="ml-0.5 text-critical">*</span>}
                          </span>
                          <Badge tone="neutral" size="sm" variant="outline">
                            {humanize(field.kind)}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">Rules</p>
                    <ul className="space-y-1 text-xs text-ink-muted">
                      <li>Signed {humanize(template.signatureScope)}</li>
                      {template.requiresGuardianForMinors && (
                        <li>Guardian signature required under {template.minorAgeThreshold}</li>
                      )}
                      {template.validityDays && <li>Valid for {template.validityDays} days before re-signing</li>}
                    </ul>
                  </div>

                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                      Attached products
                    </p>
                    {products.length === 0 ? (
                      <p className="text-xs text-ink-subtle">Not attached to any product yet</p>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {products.map((name) => (
                          <Badge key={name} tone="brand" size="sm">{name}</Badge>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </CardBody>
            </Card>
          );
        })}
      </div>
    </>
  );
}
