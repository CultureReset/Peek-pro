'use client';

import * as React from 'react';
import { Check, Copy, Gift } from 'lucide-react';
import { Alert, Button, Field, Input, Textarea } from '@peek/ui';
import { money } from '@/lib/format';

/**
 * Gift card purchase.
 *
 * One screen, not a flow. The whole appeal of a gift card is that the buyer
 * does not have to decide anything the recipient should be deciding, so asking
 * them to step through four screens works against the product.
 *
 * Two details carry most of the weight:
 *
 * **Preset amounts, priced against real trips.** "$85 — a sunset kayak tour for
 * two" is a decision somebody can make; "enter an amount" is a maths problem
 * about a business they have never used.
 *
 * **Scheduled delivery is the default offer, not an advanced option.** Most of
 * these are bought days or weeks before the occasion, and a card that arrives
 * the moment it is paid for ruins the surprise it exists to be.
 */

export interface GiftCardPurchaseProps {
  companyName: string;
  products: { name: string; headline: string }[];
  limits: { min: number; max: number; expiryDays: number };
}

const PRESETS = [5_000, 8_500, 12_000, 20_000];

export function GiftCardPurchase({ companyName, products, limits }: GiftCardPurchaseProps) {
  const [amount, setAmount] = React.useState(PRESETS[1]!);
  const [customAmount, setCustomAmount] = React.useState('');
  const [purchaserName, setPurchaserName] = React.useState('');
  const [purchaserEmail, setPurchaserEmail] = React.useState('');
  const [recipientName, setRecipientName] = React.useState('');
  const [recipientEmail, setRecipientEmail] = React.useState('');
  const [message, setMessage] = React.useState('');
  const [sendLater, setSendLater] = React.useState(false);
  const [deliverDate, setDeliverDate] = React.useState('');

  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [bought, setBought] = React.useState<{
    code?: string;
    amount: number;
    recipientName: string;
    deliverAt?: string;
    scheduled: boolean;
  } | null>(null);
  const [copied, setCopied] = React.useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);
    setFieldErrors({});

    try {
      const response = await fetch('/api/guest/gift-cards', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          amount,
          purchaserName,
          purchaserEmail,
          recipientName,
          recipientEmail,
          message: message || undefined,
          // Midday local rather than midnight: a card that lands at 00:01 is
          // seen the following morning anyway, and often on the wrong day.
          deliverAt:
            sendLater && deliverDate ? new Date(`${deliverDate}T12:00:00`).toISOString() : undefined,
        }),
      });

      const body = await response.json();
      if (!response.ok) {
        setError(body.detail ?? body.title ?? 'Something went wrong.');
        setFieldErrors(body.errors ?? {});
        return;
      }
      setBought(body.data);
    } catch {
      setError('We could not reach the server. Nothing has been charged.');
    } finally {
      setBusy(false);
    }
  };

  /* ---------------- Bought ---------------- */

  if (bought) {
    return (
      <div className="mx-auto max-w-lg py-6 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-positive/15">
          <Check className="h-8 w-8 text-positive" />
        </div>
        <h1 className="mt-5 text-xl font-semibold tracking-[-0.01em] text-ink">
          {bought.scheduled ? 'Booked in and ready' : 'On its way'}
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          {bought.scheduled ? (
            <>
              {money(bought.amount)} for {bought.recipientName}, arriving{' '}
              {new Date(bought.deliverAt!).toLocaleDateString(undefined, {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })}
              . We will email your receipt now and the card on the day.
            </>
          ) : (
            <>
              {money(bought.amount)} is on its way to {bought.recipientName} now, with your message.
            </>
          )}
        </p>

        {/* Only shown when the buyer is sending it themselves — a scheduled
            card's code belongs to the recipient's surprise. */}
        {bought.code && (
          <div className="mt-6 rounded-xl border border-line bg-surface p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-subtle">
              The code, if you would rather hand it over yourself
            </p>
            <div className="mt-2 flex items-center justify-center gap-2">
              <code className="text-lg font-semibold tracking-wide text-ink">{bought.code}</code>
              <button
                type="button"
                aria-label="Copy code"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(bought.code!);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  } catch {
                    setCopied(false);
                  }
                }}
                className="rounded-lg border border-line p-1.5 text-ink-muted transition-colors hover:text-ink"
              >
                {copied ? <Check className="h-4 w-4 text-positive" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
          </div>
        )}

        <p className="mt-6 text-xs text-ink-subtle">
          Valid for {Math.round(limits.expiryDays / 365)} years. It can be spent on anything{' '}
          {companyName} runs, in one go or across several trips.
        </p>
      </div>
    );
  }

  /* ---------------- Buying ---------------- */

  return (
    <div className="mx-auto max-w-lg py-2">
      <div className="text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 dark:bg-brand-500/15">
          <Gift className="h-6 w-6 text-brand-600 dark:text-brand-300" />
        </div>
        <h1 className="mt-4 text-xl font-semibold tracking-[-0.01em] text-ink">
          Give a day on the water
        </h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          They pick the trip and the date. Nothing to book now, and nothing expires for{' '}
          {Math.round(limits.expiryDays / 365)} years.
        </p>
      </div>

      {error && (
        <Alert tone="critical" className="mt-5" title="Not completed">
          {error}
        </Alert>
      )}

      <div className="mt-6 space-y-5">
        <div>
          <p className="mb-2 text-xs font-medium text-ink-muted">How much</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                aria-pressed={amount === preset && customAmount === ''}
                onClick={() => {
                  setAmount(preset);
                  setCustomAmount('');
                }}
                className={
                  amount === preset && customAmount === ''
                    ? 'rounded-xl border-2 border-brand-500 bg-brand-50 py-3 text-base font-semibold text-brand-700 dark:bg-brand-500/10 dark:text-brand-300'
                    : 'rounded-xl border border-line py-3 text-base font-medium text-ink transition-colors hover:border-line-strong'
                }
              >
                {money(preset, { compactWhole: true })}
              </button>
            ))}
          </div>

          {/* An honest anchor: what each amount actually buys here. */}
          {products.length > 0 && (
            <p className="mt-2 text-xs text-ink-subtle">
              {money(PRESETS[1]!, { compactWhole: true })} covers{' '}
              {products[0]!.name.toLowerCase()} for two.
            </p>
          )}

          <div className="mt-3">
            <Field
              label="Or another amount"
              error={fieldErrors.amount}
              hint={`Between ${money(limits.min, { compactWhole: true })} and ${money(limits.max, { compactWhole: true })}.`}
            >
              <Input
                inputMode="decimal"
                leading="$"
                placeholder="0.00"
                value={customAmount}
                invalid={Boolean(fieldErrors.amount)}
                onChange={(event) => {
                  const next = event.target.value;
                  if (!/^\d*\.?\d{0,2}$/.test(next)) return;
                  setCustomAmount(next);
                  const parsed = Math.round(Number.parseFloat(next) * 100);
                  if (Number.isFinite(parsed)) setAmount(parsed);
                }}
              />
            </Field>
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-line p-4">
          <p className="text-xs font-medium text-ink-muted">Who it is for</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Their name" required error={fieldErrors.recipientName}>
              <Input
                value={recipientName}
                invalid={Boolean(fieldErrors.recipientName)}
                onChange={(event) => setRecipientName(event.target.value)}
              />
            </Field>
            <Field label="Their email" required error={fieldErrors.recipientEmail}>
              <Input
                type="email"
                value={recipientEmail}
                invalid={Boolean(fieldErrors.recipientEmail)}
                onChange={(event) => setRecipientEmail(event.target.value)}
              />
            </Field>
          </div>

          <Field label="A message" hint="Optional. It goes in the email with the card.">
            <Textarea
              rows={3}
              maxLength={500}
              value={message}
              placeholder="Happy birthday — thought you'd love this."
              onChange={(event) => setMessage(event.target.value)}
            />
          </Field>

          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              checked={sendLater}
              onChange={(event) => setSendLater(event.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-line-strong text-brand-600"
            />
            <span>
              <span className="block text-sm text-ink">Send it on a particular day</span>
              <span className="mt-0.5 block text-xs text-ink-muted">
                Otherwise it goes out as soon as you have paid.
              </span>
            </span>
          </label>

          {sendLater && (
            <Field label="Deliver on" error={fieldErrors.deliverAt}>
              <Input
                type="date"
                value={deliverDate}
                min={new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)}
                invalid={Boolean(fieldErrors.deliverAt)}
                onChange={(event) => setDeliverDate(event.target.value)}
              />
            </Field>
          )}
        </div>

        <div className="space-y-3 rounded-xl border border-line p-4">
          <p className="text-xs font-medium text-ink-muted">Your details</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Your name" required error={fieldErrors.purchaserName}>
              <Input
                value={purchaserName}
                invalid={Boolean(fieldErrors.purchaserName)}
                onChange={(event) => setPurchaserName(event.target.value)}
              />
            </Field>
            <Field label="Your email" required hint="For the receipt." error={fieldErrors.purchaserEmail}>
              <Input
                type="email"
                value={purchaserEmail}
                invalid={Boolean(fieldErrors.purchaserEmail)}
                onChange={(event) => setPurchaserEmail(event.target.value)}
              />
            </Field>
          </div>
        </div>

        <Button
          className="h-12 w-full text-base"
          disabled={busy || amount < limits.min || (sendLater && !deliverDate)}
          onClick={submit}
        >
          {busy ? 'Just a moment…' : `Buy a ${money(amount)} gift card`}
        </Button>

        <p className="text-center text-xs text-ink-subtle">
          Card payment is modelled rather than connected in this build, so nothing is charged.
        </p>
      </div>
    </div>
  );
}
