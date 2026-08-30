import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { formatDate } from '@peek/core';
import { getRepository } from '@peek/data';
import { Alert } from '@peek/ui';
import { WaiverSigner, type WaiverSignerData } from '@/components/guest/waiver-signer';

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return { title: `Sign waiver · ${code.toUpperCase()}` };
}

/**
 * Waiver signing for a booking.
 *
 * The template is resolved from the product, and the version is captured on
 * every signature — so a document edited next season never rewrites what
 * somebody signed today.
 */
export default async function SignWaiverPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const repo = getRepository();

  const booking = repo.getBookingByCode(code);
  if (!booking) notFound();

  const product = repo.index.productById.get(booking.items[0]?.productId ?? '');
  const template = product?.waiverTemplateId
    ? repo.data.waiverTemplates.find((entry) => entry.id === product.waiverTemplateId)
    : undefined;

  if (!template) {
    return (
      <div className="mx-auto max-w-lg py-10">
        <Alert tone="positive" title="No waiver needed">
          This booking does not require a signed waiver. Nothing to do — see you on the day.
        </Alert>
        <Link
          href={`/portal/${booking.code}`}
          className="mt-4 inline-flex items-center gap-1 text-sm text-brand-700 hover:underline dark:text-brand-300"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to my booking
        </Link>
      </div>
    );
  }

  const data: WaiverSignerData = {
    bookingCode: booking.code,
    productName: booking.items[0]?.productName ?? '',
    activityDate: formatDate(booking.startAt),
    companyName: repo.data.org.name,
    template: {
      id: template.id,
      name: template.name,
      version: template.version,
      body: template.body,
      fields: template.fields.map((field) => ({
        id: field.id,
        label: field.label,
        kind: field.kind,
        required: field.required,
        options: field.options,
        helpText: field.helpText,
      })),
      requiresGuardianForMinors: template.requiresGuardianForMinors,
      minorAgeThreshold: template.minorAgeThreshold,
    },
    participants: booking.participants.map((participant) => ({
      id: participant.id,
      name: `${participant.firstName} ${participant.lastName}`,
      signed: Boolean(participant.waiverSignatureId),
    })),
  };

  return (
    <>
      <Link
        href={`/portal/${booking.code}`}
        className="mb-4 inline-flex items-center gap-1 text-xs text-ink-muted transition-colors hover:text-ink"
      >
        <ArrowLeft className="h-3 w-3" />
        Back to my booking
      </Link>
      <WaiverSigner data={data} />
    </>
  );
}
