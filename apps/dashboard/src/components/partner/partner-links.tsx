'use client';

import * as React from 'react';
import { Check, Copy, QrCode } from 'lucide-react';
import qrcode from 'qrcode-generator';
import { Card, CardBody, CardHeader, Select } from '@peek/ui';

/**
 * Tracking links.
 *
 * The thing a partner comes here for after the money. Two details matter:
 *
 * A link to a *specific* experience converts far better than one to the general
 * page, so the picker leads with the products and the general link is the
 * fallback rather than the default.
 *
 * The QR is generated inline as an SVG rather than fetched from a chart API.
 * A concierge desk prints these, and a printed QR that stops resolving because
 * a third-party service changed its URL scheme is worse than no QR at all.
 */
export function PartnerLinks({
  refCode,
  products,
  generalLink,
}: {
  refCode: string;
  products: { slug: string; name: string; link: string }[];
  generalLink: string;
}) {
  const [selected, setSelected] = React.useState<string>(products[0]?.slug ?? '');
  const [copied, setCopied] = React.useState(false);
  const [showQr, setShowQr] = React.useState(false);

  const link = products.find((product) => product.slug === selected)?.link ?? generalLink;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard is blocked in some embedded browsers; the input is selectable.
      setCopied(false);
    }
  };

  return (
    <Card flush>
      <CardHeader title="Your links" description={`Referral code ${refCode}`} />
      <CardBody className="space-y-3">
        <Select
          value={selected}
          options={[
            ...products.map((product) => ({ value: product.slug, label: product.name })),
            { value: '', label: 'All experiences' },
          ]}
          onChange={(event) => setSelected(event.target.value)}
        />

        <div className="flex gap-1.5">
          <input
            readOnly
            value={link}
            onFocus={(event) => event.currentTarget.select()}
            className="min-w-0 flex-1 rounded-lg border border-line bg-surface-sunken px-2.5 py-2 text-[11px] text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-500/25"
          />
          <button
            type="button"
            onClick={copy}
            aria-label="Copy link"
            className="shrink-0 rounded-lg border border-line px-2.5 text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
          >
            {copied ? <Check className="h-4 w-4 text-positive" /> : <Copy className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setShowQr((current) => !current)}
            aria-label="Show QR code"
            aria-pressed={showQr}
            className="shrink-0 rounded-lg border border-line px-2.5 text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
          >
            <QrCode className="h-4 w-4" />
          </button>
        </div>

        {showQr && (
          <div className="flex flex-col items-center gap-2 rounded-lg bg-white p-4">
            <QrSvg text={link} />
            <p className="text-[11px] text-neutral-500">Print this for the desk</p>
          </div>
        )}

        <p className="text-[11px] text-ink-subtle">
          Your code is part of the path, so the link keeps working when it is pasted into a booking
          widget, a CMS or a printed QR — all three routinely strip query strings.
        </p>
      </CardBody>
    </Card>
  );
}

/* ------------------------------------------------------------------ *
 * QR
 * ------------------------------------------------------------------ */

/**
 * A QR code for the tracking link.
 *
 * Rendered as inline SVG from a real encoder rather than hand-rolled or fetched
 * from a chart API. Hand-rolling it means shipping a mask-selection and
 * Reed–Solomon implementation that cannot be verified without a scanner, and a
 * printed code that does not scan is worse than no code at all. Fetching one
 * means a printed QR that stops resolving when somebody else changes a URL
 * scheme — which is exactly the thing a concierge desk cannot notice.
 */
function QrSvg({ text, size = 168 }: { text: string; size?: number }) {
  const matrix = React.useMemo(() => {
    // Level M is the standard trade-off for a printed URL: ~15% recovery,
    // enough to survive a thumbprint without inflating the module count.
    const qr = qrcode(0, 'M');
    qr.addData(text, 'Byte');
    qr.make();

    const modules = qr.getModuleCount();
    return Array.from({ length: modules }, (_, row) =>
      Array.from({ length: modules }, (_, col) => qr.isDark(row, col)),
    );
  }, [text]);

  const modules = matrix.length;
  const quiet = 4; // The spec's quiet zone; without it many scanners fail.
  const total = modules + quiet * 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${total} ${total}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="QR code for your tracking link"
    >
      <rect width={total} height={total} fill="#fff" />
      {matrix.map((row, y) =>
        row.map((filled, x) =>
          filled ? (
            <rect key={`${x}-${y}`} x={x + quiet} y={y + quiet} width={1} height={1} fill="#000" />
          ) : null,
        ),
      )}
    </svg>
  );
}
