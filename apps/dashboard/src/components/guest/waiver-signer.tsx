'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Check, Eraser, ShieldCheck } from 'lucide-react';
import { Alert, Badge, Button, Checkbox, Input, Select, useToast, cn } from '@peek/ui';

export interface WaiverField {
  id: string;
  label: string;
  kind: string;
  required: boolean;
  options?: string[];
  helpText?: string;
}

export interface WaiverSignerData {
  bookingCode: string;
  productName: string;
  activityDate: string;
  companyName: string;
  template: {
    id: string;
    name: string;
    version: number;
    body: string;
    fields: WaiverField[];
    requiresGuardianForMinors: boolean;
    minorAgeThreshold: number;
  };
  participants: { id: string; name: string; signed: boolean }[];
}

/**
 * Waiver signing.
 *
 * A real signature pad — pointer events on a canvas, exported as an SVG path so
 * the stored record is resolution-independent and tiny. Guests sign one after
 * another on the same device, which is what actually happens at a counter.
 */
export function WaiverSigner({ data }: { data: WaiverSignerData }) {
  const router = useRouter();
  const toast = useToast();

  const remaining = data.participants.filter((participant) => !participant.signed);
  const [index, setIndex] = React.useState(0);
  const [answers, setAnswers] = React.useState<Record<string, string | boolean>>({});
  const [signature, setSignature] = React.useState<string | null>(null);
  const [guardianName, setGuardianName] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const participant = remaining[index];
  const allDone = remaining.length === 0 || index >= remaining.length;

  const requiredMissing = data.template.fields
    .filter((field) => field.required && field.kind !== 'signature')
    .filter((field) => {
      const value = answers[field.id];
      return field.kind === 'checkbox' ? value !== true : !String(value ?? '').trim();
    });

  const canSubmit = Boolean(signature) && requiredMissing.length === 0 && !submitting;

  const submit = async () => {
    if (!participant || !signature) return;
    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch('/api/guest/waivers', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          bookingCode: data.bookingCode,
          participantId: participant.id,
          templateId: data.template.id,
          signerName: participant.name,
          guardianName: guardianName || undefined,
          signatureImageUrl: signature,
          answers,
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        setError(payload.detail ?? 'We could not record that signature.');
        return;
      }

      toast.push({ title: `${participant.name} signed`, tone: 'positive' });
      setSignature(null);
      setAnswers({});
      setGuardianName('');
      setIndex((current) => current + 1);
      router.refresh();
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (allDone) {
    return (
      <div className="mx-auto max-w-lg py-10 text-center">
        <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-positive/10 text-positive">
          <Check className="h-6 w-6" />
        </span>
        <h1 className="text-xl font-semibold text-ink">Everyone has signed</h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          That is the paperwork done. Turn up a few minutes early and we will get you straight out.
        </p>
        <Button
          variant="primary"
          className="mt-5"
          onClick={() => router.push(`/portal/${data.bookingCode}`)}
        >
          Back to my booking
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold tracking-[-0.01em] text-ink">{data.template.name}</h1>
          <Badge tone="neutral" size="sm" variant="outline">
            v{data.template.version}
          </Badge>
        </div>
        <p className="mt-1 text-sm text-ink-muted">
          {data.productName} · {data.activityDate}
        </p>
      </div>

      {remaining.length > 1 && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-line bg-surface px-3.5 py-2.5">
          <span className="text-sm text-ink">
            Signing for <strong>{participant.name}</strong>
          </span>
          <span className="tnum ml-auto text-xs text-ink-subtle">
            {index + 1} of {remaining.length}
          </span>
        </div>
      )}

      {error && (
        <Alert tone="critical" className="mb-4" title="That did not save">
          {error}
        </Alert>
      )}

      {/* ------------------------- the document ------------------------- */}
      <div className="max-h-72 overflow-y-auto rounded-card border border-line bg-surface p-5">
        {data.template.body.split('\n').map((line, lineIndex) => {
          if (!line.trim()) return <div key={lineIndex} className="h-2" />;
          const isHeading = line.startsWith('#');
          const text = line
            .replace(/^#+\s*/, '')
            .replace(/\{\{participant_name\}\}/g, participant.name)
            .replace(/\{\{product_name\}\}/g, data.productName)
            .replace(/\{\{activity_date\}\}/g, data.activityDate)
            .replace(/\{\{company_name\}\}/g, data.companyName);

          const parts = text.split(/(\*\*[^*]+\*\*)/g);

          return (
            <p
              key={lineIndex}
              className={
                isHeading
                  ? 'mb-2.5 text-sm font-semibold text-ink'
                  : 'mb-2.5 text-[13px] leading-relaxed text-ink-muted'
              }
            >
              {parts.map((part, partIndex) =>
                part.startsWith('**') ? (
                  <strong key={partIndex} className="text-ink">
                    {part.slice(2, -2)}
                  </strong>
                ) : (
                  <span key={partIndex}>{part}</span>
                ),
              )}
            </p>
          );
        })}
      </div>

      {/* ---------------------------- fields ---------------------------- */}
      <div className="mt-4 space-y-3.5 rounded-card border border-line bg-surface p-5">
        {data.template.fields
          .filter((field) => field.kind !== 'signature')
          .map((field) => {
            const value = answers[field.id];

            if (field.kind === 'checkbox') {
              return (
                <Checkbox
                  key={field.id}
                  checked={value === true}
                  onChange={(event) =>
                    setAnswers((current) => ({ ...current, [field.id]: event.target.checked }))
                  }
                  label={
                    <>
                      {field.label}
                      {field.required && <span className="ml-0.5 text-critical">*</span>}
                    </>
                  }
                  description={field.helpText}
                />
              );
            }

            if (field.kind === 'select') {
              return (
                <div key={field.id}>
                  <label className="mb-1.5 block text-xs font-medium text-ink-muted">
                    {field.label}
                    {field.required && <span className="ml-0.5 text-critical">*</span>}
                  </label>
                  <Select
                    value={String(value ?? '')}
                    onChange={(event) =>
                      setAnswers((current) => ({ ...current, [field.id]: event.target.value }))
                    }
                    placeholder="Choose…"
                    options={(field.options ?? []).map((option) => ({
                      value: option,
                      label: option,
                    }))}
                  />
                </div>
              );
            }

            return (
              <div key={field.id}>
                <label className="mb-1.5 block text-xs font-medium text-ink-muted">
                  {field.label}
                  {field.required && <span className="ml-0.5 text-critical">*</span>}
                </label>
                <Input
                  type={field.kind === 'date' ? 'date' : field.kind === 'number' ? 'number' : 'text'}
                  value={String(value ?? '')}
                  onChange={(event) =>
                    setAnswers((current) => ({ ...current, [field.id]: event.target.value }))
                  }
                  placeholder={field.kind === 'initials' ? 'Your initials' : undefined}
                />
                {field.helpText && (
                  <p className="mt-1 text-xs text-ink-subtle">{field.helpText}</p>
                )}
              </div>
            );
          })}

        {data.template.requiresGuardianForMinors && (
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-muted">
              Guardian name (only if this person is under {data.template.minorAgeThreshold})
            </label>
            <Input
              value={guardianName}
              onChange={(event) => setGuardianName(event.target.value)}
              placeholder="Parent or guardian full name"
            />
          </div>
        )}
      </div>

      {/* --------------------------- signature -------------------------- */}
      <div className="mt-4 rounded-card border border-line bg-surface p-5">
        <div className="mb-2 flex items-center justify-between gap-3">
          <label className="text-xs font-medium text-ink-muted">
            Sign here<span className="ml-0.5 text-critical">*</span>
          </label>
          {signature && (
            <button
              type="button"
              onClick={() => setSignature(null)}
              className="inline-flex items-center gap-1 text-xs text-ink-subtle transition-colors hover:text-ink"
            >
              <Eraser className="h-3 w-3" />
              Clear
            </button>
          )}
        </div>

        <SignaturePad key={participant.id} onChange={setSignature} />

        <p className="mt-2 text-[11px] text-ink-subtle">
          By signing you confirm you are {participant.name} (or their guardian) and accept the terms
          above. We record the time and your device for this signature.
        </p>
      </div>

      {requiredMissing.length > 0 && (
        <p className="mt-3 text-xs text-caution">
          Still needed: {requiredMissing.map((field) => field.label).join(', ')}
        </p>
      )}

      <Button
        variant="primary"
        size="lg"
        block
        className="mt-4"
        disabled={!canSubmit}
        loading={submitting}
        onClick={submit}
      >
        <ShieldCheck className="h-4 w-4" />
        {remaining.length > 1 && index < remaining.length - 1
          ? `Sign and continue to ${remaining[index + 1].name}`
          : 'Sign and finish'}
      </Button>
    </div>
  );
}

/**
 * Signature pad.
 *
 * Captures pointer strokes and serialises them to an SVG path rather than a
 * raster snapshot — a signature stays crisp at any size, the payload is a few
 * hundred bytes instead of tens of kilobytes, and it renders anywhere without
 * an image host.
 */
/**
 * A signature pad.
 *
 * Exported because the kiosk signs the same waivers at the counter, and a
 * second implementation would drift — the stored record has to be the same
 * shape whether somebody signed at home or on a tablet by the door.
 *
 * `resetKey` clears the canvas when the caller moves to a different signer;
 * without it the previous guest's strokes stay on screen for the next one.
 */
export function SignaturePad({
  onChange,
  resetKey,
}: {
  onChange: (svg: string | null) => void;
  resetKey?: string | number;
}) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const strokesRef = React.useRef<{ x: number; y: number }[][]>([]);
  const drawingRef = React.useRef(false);
  const [hasInk, setHasInk] = React.useState(false);

  const WIDTH = 600;
  const HEIGHT = 180;

  const redraw = React.useCallback(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    const ratio = window.devicePixelRatio || 1;
    canvas.width = WIDTH * ratio;
    canvas.height = HEIGHT * ratio;
    context.scale(ratio, ratio);

    context.clearRect(0, 0, WIDTH, HEIGHT);
    context.strokeStyle = '#1f2937';
    context.lineWidth = 2;
    context.lineCap = 'round';
    context.lineJoin = 'round';

    for (const stroke of strokesRef.current) {
      if (stroke.length < 2) continue;
      context.beginPath();
      context.moveTo(stroke[0].x, stroke[0].y);
      for (const point of stroke.slice(1)) context.lineTo(point.x, point.y);
      context.stroke();
    }
  }, []);

  React.useEffect(() => {
    redraw();
  }, [redraw]);

  // Wipe the pad when the caller says this is a different signer.
  React.useEffect(() => {
    strokesRef.current = [];
    setHasInk(false);
    redraw();
    onChange(null);
    // `onChange` is intentionally omitted: callers pass an inline setter, and
    // depending on it would clear the pad on every parent render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey, redraw]);

  const pointFrom = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * WIDTH,
      y: ((event.clientY - rect.top) / rect.height) * HEIGHT,
    };
  };

  const emit = () => {
    const strokes = strokesRef.current.filter((stroke) => stroke.length > 1);
    if (strokes.length === 0) {
      onChange(null);
      setHasInk(false);
      return;
    }

    const paths = strokes
      .map(
        (stroke) =>
          `M ${stroke.map((point) => `${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' L ')}`,
      )
      .join(' ');

    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" ` +
      `viewBox="0 0 ${WIDTH} ${HEIGHT}"><path d="${paths}" fill="none" stroke="#1f2937" ` +
      `stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

    onChange(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`);
    setHasInk(true);
  };

  return (
    <div className="relative">
      <canvas
        ref={canvasRef}
        style={{ width: '100%', height: HEIGHT, touchAction: 'none' }}
        className={cn(
          'w-full cursor-crosshair rounded-xl border-2 border-dashed bg-white',
          hasInk ? 'border-line' : 'border-line-strong',
        )}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drawingRef.current = true;
          strokesRef.current.push([pointFrom(event)]);
        }}
        onPointerMove={(event) => {
          if (!drawingRef.current) return;
          strokesRef.current[strokesRef.current.length - 1].push(pointFrom(event));
          redraw();
        }}
        onPointerUp={() => {
          drawingRef.current = false;
          emit();
        }}
        onPointerLeave={() => {
          if (!drawingRef.current) return;
          drawingRef.current = false;
          emit();
        }}
      />

      {!hasInk && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-ink-subtle">
          Draw your signature
        </span>
      )}
    </div>
  );
}
