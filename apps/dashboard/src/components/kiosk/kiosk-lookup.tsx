'use client';

import * as React from 'react';
import { Delete, Search } from 'lucide-react';

/**
 * Kiosk lookup.
 *
 * An on-screen keypad alongside the field, because a counter kiosk is often a
 * tablet in a stand with no keyboard, and the OS keyboard covers half the
 * screen when it appears. Typing is still allowed — the two stay in sync — so
 * this works on a laptop during setup and on a tablet in service.
 *
 * The form is a server action, so it also works if the JavaScript has not
 * loaded yet. A kiosk boots once and runs all day; the first guest of the
 * morning should not be the one who finds out it was still hydrating.
 */
export function KioskLookup({
  action,
  error,
  query,
  todayCount,
}: {
  action: (formData: FormData) => Promise<void>;
  error?: string;
  query?: string;
  todayCount: number;
}) {
  const [value, setValue] = React.useState(query ?? '');
  const inputRef = React.useRef<HTMLInputElement>(null);

  const press = (key: string) => {
    setValue((current) => (current + key).slice(0, 24));
    inputRef.current?.focus();
  };

  const KEYS = [
    ['1', '2', '3'],
    ['4', '5', '6'],
    ['7', '8', '9'],
    ['-', '0', 'B'],
  ];

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-center text-2xl font-semibold tracking-[-0.01em] text-ink">
        Welcome — let's get you checked in
      </h1>
      <p className="mt-2 text-center text-base text-ink-muted">
        Enter your booking reference, or just your surname.
      </p>

      <form action={action} className="mt-7">
        <input
          ref={inputRef}
          name="query"
          value={value}
          onChange={(event) => setValue(event.target.value.toUpperCase())}
          placeholder="BK-XXXXXX or SURNAME"
          autoFocus
          autoComplete="off"
          autoCapitalize="characters"
          aria-label="Booking reference or surname"
          className="h-16 w-full rounded-2xl border-2 border-line bg-surface px-5 text-center text-2xl font-medium uppercase tracking-wide text-ink placeholder:text-lg placeholder:font-normal placeholder:tracking-normal placeholder:text-ink-subtle focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/20"
        />

        {error && (
          <p className="mt-3 rounded-xl bg-critical/10 px-4 py-3 text-center text-sm text-critical">
            {error === 'notfound' &&
              `We could not find a booking for “${query}” today. Check the reference, or ask a member of the team.`}
            {error === 'ambiguous' &&
              `More than one booking today is under “${query}”. Please enter your booking reference instead — it is in your confirmation email.`}
            {error === 'missing' && 'Enter your reference or surname to continue.'}
          </p>
        )}

        {/* Keypad. Letters come from the device keyboard; this covers the
            reference format, which is digits and a hyphen. */}
        <div className="mt-5 grid grid-cols-3 gap-2.5">
          {KEYS.flat().map((key) =>
            key === 'B' ? (
              <button
                key={key}
                type="button"
                aria-label="Delete"
                onClick={() => setValue((current) => current.slice(0, -1))}
                className="flex h-16 items-center justify-center rounded-xl border border-line bg-surface text-ink-muted transition-colors active:bg-surface-sunken"
              >
                <Delete className="h-6 w-6" />
              </button>
            ) : (
              <button
                key={key}
                type="button"
                onClick={() => press(key)}
                className="h-16 rounded-xl border border-line bg-surface text-2xl font-medium text-ink transition-colors active:bg-surface-sunken"
              >
                {key}
              </button>
            ),
          )}
        </div>

        <button
          type="submit"
          className="mt-4 flex h-16 w-full items-center justify-center gap-2 rounded-2xl bg-brand-600 text-lg font-semibold text-white shadow-sm transition-colors active:bg-brand-700"
        >
          <Search className="h-5 w-5" />
          Find my booking
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-ink-subtle">
        {todayCount === 0
          ? 'Nothing is scheduled today.'
          : `${todayCount} ${todayCount === 1 ? 'booking is' : 'bookings are'} going out today.`}
      </p>
    </div>
  );
}
