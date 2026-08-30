import { WEEKDAY_LABELS, formatDate } from '@peek/core';
import { getRepository } from '@peek/data';
import {
  Avatar,
  Badge,
  Card,
  CardBody,
  CardHeader,
  PageHeader,
  StatCard,
  StatGrid,
} from '@peek/ui';
import { ModuleChrome } from '@/components/common/module-chrome';
import { money, count, humanize } from '@/lib/format';

export const metadata = { title: 'Staff' };

const STATUS_TONES = { active: 'positive', inactive: 'neutral', on_leave: 'caution' } as const;

/**
 * The roster.
 *
 * Qualifications and tags are shown prominently because they are what the
 * assignment engine actually reads — a guide with no qualified products will
 * never be auto-rostered, and that should be visible at a glance.
 */
export default function StaffPage() {
  const repo = getRepository();
  const today = new Date().toISOString().slice(0, 10);

  const staff = [...repo.data.staff].sort((a, b) => a.lastName.localeCompare(b.lastName));
  const active = staff.filter((s) => s.status === 'active');
  const totalTips = staff.reduce((sum, s) => sum + s.tipsYtd, 0);
  const expiringCerts = staff.filter((s) =>
    s.certifications.some((c) => c.expiresAt && c.expiresAt < today),
  );

  return (
    <>
      <PageHeader
        title="Staff"
        description="Guides, instructors and front desk — who they are, what they can run, and when they work."
      />
      <ModuleChrome moduleKey="staff" />

      <StatGrid columns={4} className="mb-4">
        <StatCard label="Active team" value={count(active.length)} hint={`${count(staff.length)} total`} />
        <StatCard label="Tips year to date" value={money(totalTips, { compactWhole: true })} />
        <StatCard
          label="Expired certifications"
          value={count(expiringCerts.length)}
          changeTone={expiringCerts.length > 0 ? 'critical' : 'neutral'}
        />
        <StatCard
          label="Average rating"
          value={
            active.length > 0
              ? (active.reduce((sum, s) => sum + (s.rating ?? 0), 0) / active.length).toFixed(2)
              : '—'
          }
        />
      </StatGrid>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {staff.map((member) => {
          const products = member.qualifiedProductIds
            .map((id) => repo.index.productById.get(id)?.name)
            .filter(Boolean);
          const expired = member.certifications.filter((c) => c.expiresAt && c.expiresAt < today);
          const workingDays = [...new Set(member.weeklyAvailability.map((w) => w.weekday))].sort();

          return (
            <Card key={member.id} flush>
              <CardBody className="space-y-3">
                <div className="flex items-start gap-3">
                  <Avatar name={`${member.firstName} ${member.lastName}`} src={member.avatarUrl} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">
                      {member.firstName} {member.lastName}
                    </p>
                    <p className="truncate text-xs text-ink-muted">{member.title}</p>
                  </div>
                  <Badge tone={STATUS_TONES[member.status]} dot>
                    {humanize(member.status)}
                  </Badge>
                </div>

                <dl className="grid grid-cols-3 gap-2 rounded-lg bg-surface-sunken p-2.5 text-center">
                  <div>
                    <dt className="text-[10px] text-ink-subtle">Rating</dt>
                    <dd className="tnum text-sm font-semibold text-ink">{member.rating?.toFixed(1) ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-ink-subtle">Tips YTD</dt>
                    <dd className="tnum text-sm font-semibold text-ink">
                      {money(member.tipsYtd, { compactWhole: true })}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-ink-subtle">Type</dt>
                    <dd className="text-sm font-semibold capitalize text-ink">
                      {member.employmentType.replace('_', ' ')}
                    </dd>
                  </div>
                </dl>

                <div>
                  <p className="mb-1 text-[11px] font-medium text-ink-muted">Qualified to run</p>
                  {products.length === 0 ? (
                    <p className="text-xs text-ink-subtle">Not signed off on any product yet</p>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {products.map((name) => (
                        <Badge key={name} tone="brand" size="sm">{name}</Badge>
                      ))}
                    </div>
                  )}
                </div>

                {member.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {member.tags.map((tag) => (
                      <Badge key={tag} tone="neutral" size="sm" variant="outline">
                        {tag.replace(/_/g, ' ')}
                      </Badge>
                    ))}
                  </div>
                )}

                <div>
                  <p className="mb-1 text-[11px] font-medium text-ink-muted">Usually works</p>
                  <div className="flex gap-1">
                    {([0, 1, 2, 3, 4, 5, 6] as const).map((day) => (
                      <span
                        key={day}
                        className={
                          'flex h-6 w-7 items-center justify-center rounded text-[10px] font-medium ' +
                          (workingDays.includes(day)
                            ? 'bg-brand-100 text-brand-800 dark:bg-brand-900/50 dark:text-brand-200'
                            : 'bg-surface-sunken text-ink-subtle')
                        }
                      >
                        {WEEKDAY_LABELS[day].slice(0, 1)}
                      </span>
                    ))}
                  </div>
                </div>

                {expired.length > 0 && (
                  <p className="rounded-lg bg-critical/10 px-2.5 py-1.5 text-xs text-critical">
                    {expired[0].name} expired {formatDate(expired[0].expiresAt!)}
                  </p>
                )}
              </CardBody>
            </Card>
          );
        })}
      </div>
    </>
  );
}
