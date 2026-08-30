import type { Metadata, Viewport } from 'next';
import { ToastProvider } from '@peek/ui';
import './globals.css';

/**
 * Root layout — deliberately minimal.
 *
 * Two very different surfaces live in this app: the operator dashboard under
 * `(operator)` and the guest-facing booking flow, portal and waiver signing
 * under `(guest)`. Each brings its own chrome, so the root does nothing but
 * establish the document, the theme tokens and the toast portal.
 *
 * They share a process, which is the point: a booking taken in the guest flow
 * lands in the same repository the operator's manifest reads, with no sync.
 */
export const metadata: Metadata = {
  title: {
    default: 'Bayside Board & Bike',
    template: '%s · Bayside Board & Bike',
  },
  description:
    'Bookings, rentals, resources, payments and AI agents for tour, activity and rental operators.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#111418' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
