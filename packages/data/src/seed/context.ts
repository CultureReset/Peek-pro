import type { ISODate, ISODateTime } from '@peek/core';
import { dateKey } from '@peek/core';
import { Rng } from '../rng';

/**
 * Shared state threaded through every seed stage.
 *
 * `now` is pinned rather than read from the clock so the whole dataset (past
 * bookings, today's manifest, future departures) stays internally consistent
 * for a given seed, and so server and client renders agree.
 */
export interface SeedContext {
  rng: Rng;
  orgId: string;
  now: ISODateTime;
  today: ISODate;
  currency: 'USD';
  timezone: string;
}

export function createContext(options: {
  seed?: number | string;
  now?: ISODateTime;
  orgId?: string;
} = {}): SeedContext {
  // Anchor to midday UTC so "today" is unambiguous regardless of the viewer.
  const now = options.now ?? `${dateKey(new Date())}T12:00:00.000Z`;
  return {
    rng: new Rng(options.seed ?? 'peek-replica-v9'),
    orgId: options.orgId ?? 'org_0001',
    now,
    today: dateKey(now),
    currency: 'USD',
    timezone: 'America/Los_Angeles',
  };
}

/** Every seeded row gets the same timestamps unless it needs its own. */
export function stamps(at: ISODateTime) {
  return { createdAt: at, updatedAt: at };
}

export const FIRST_NAMES = [
  'Ava', 'Liam', 'Maya', 'Noah', 'Sofia', 'Ethan', 'Isla', 'Mateo', 'Chloe', 'Owen',
  'Priya', 'Diego', 'Nina', 'Kai', 'Elena', 'Jonah', 'Zara', 'Felix', 'Ruby', 'Andre',
  'Hana', 'Marcus', 'Leila', 'Theo', 'Camila', 'Wyatt', 'Anya', 'Jasper', 'Nora', 'Emil',
  'Tessa', 'Rohan', 'Freya', 'Caleb', 'Imani', 'Luca', 'Sadie', 'Omar', 'Greta', 'Beau',
];

export const LAST_NAMES = [
  'Nakamura', 'Alvarez', 'Okafor', 'Bennett', 'Kowalski', 'Ferreira', 'Lindqvist',
  'Delacroix', 'Ramachandran', 'Whitfield', 'Moreau', 'Castellano', 'Byrne', 'Ashford',
  'Petrov', 'Haddad', 'Sorensen', 'Vasquez', 'Mbeki', 'Kirby', 'Tanaka', 'Rosales',
  'Duarte', 'Halvorsen', 'Ibrahim', 'Novak', 'Fontaine', 'Sandoval', 'Kirkland', 'Mercer',
];

export const EMAIL_DOMAINS = ['gmail.com', 'outlook.com', 'icloud.com', 'proton.me', 'yahoo.com'];

export function personName(rng: Rng): { firstName: string; lastName: string } {
  return { firstName: rng.pick(FIRST_NAMES), lastName: rng.pick(LAST_NAMES) };
}

export function emailFor(firstName: string, lastName: string, rng: Rng, salt: number): string {
  const domain = rng.pick(EMAIL_DOMAINS);
  return `${firstName.toLowerCase()}.${lastName.toLowerCase()}${salt % 97}@${domain}`;
}

export function phoneFor(rng: Rng): string {
  return `+1 (831) ${rng.int(200, 999)}-${String(rng.int(0, 9999)).padStart(4, '0')}`;
}

/** Deterministic avatar that renders offline — initials on a stable hue. */
export function avatarFor(firstName: string, lastName: string): string {
  const initials = `${firstName[0] ?? ''}${lastName[0] ?? ''}`.toUpperCase();
  let hash = 0;
  for (const ch of `${firstName}${lastName}`) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80">` +
    `<rect width="80" height="80" rx="40" fill="hsl(${hash} 62% 88%)"/>` +
    `<text x="40" y="52" font-family="system-ui,sans-serif" font-size="30" font-weight="600" ` +
    `text-anchor="middle" fill="hsl(${hash} 55% 32%)">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Seasonality multiplier for a date — a Northern-hemisphere coastal rental
 * business peaks hard in July/August and goes quiet in January.
 */
export function seasonality(date: ISODate): number {
  const month = Number(date.slice(5, 7));
  const curve = [0.32, 0.36, 0.5, 0.68, 0.85, 1.0, 1.25, 1.22, 0.95, 0.7, 0.45, 0.4];
  return curve[month - 1] ?? 1;
}

/** Weekends carry roughly twice the volume of a midweek day. */
export function weekdayWeight(date: ISODate): number {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return [1.7, 0.6, 0.6, 0.7, 0.85, 1.25, 1.9][day];
}
