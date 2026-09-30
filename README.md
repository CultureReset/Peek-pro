# Peek-pro

A demo booking and operations platform for rental and tour businesses, modelled on the commercial Peek Pro product and running on generated data.

## What it is

A Next.js monorepo that shows what a rental or tour company would use day to day: an operator dashboard, guest booking and portal pages, a partner portal, a kiosk mode and a marketing site. Everything runs on one fake tenant, "Bayside Board & Bike", generated at boot from a seeded random generator. It is a self-contained prototype and is not connected to the Gulf Coast Radar / CyberCheck code.

## How it works

- npm workspaces (`package.json`, name `peek-replica`): `packages/core` (types, pricing, commission, workflow and agent engines, module registry; no React or I/O), `packages/data` (seed generator in `src/seed/`, `rng.ts`, in-memory `store.ts`, `repository.ts`, and a Postgres design in `src/schema.sql` with 75 `create table` statements), `packages/ui` (design system), `apps/dashboard` (Next.js 15).
- `apps/dashboard/src/app` has route groups `(operator)`, `(guest)`, `(partner)`, `(kiosk)` and `(marketing)`: 84 `page.tsx` screens (for example `book/[slug]`, `portal`, `sign/[code]`, `gift-cards`, `kiosk`) and 16 `route.ts` API handlers under `api/` (availability, bookings, customers, guest, kiosk, octo, pricing, products, reports, search).
- Data is held in memory by a singleton, so nothing persists between restarts. No code path connects to a database, and the code reads no environment variables.
- `docs/` has `ARCHITECTURE.md`, `DATA-MODEL.md`, `FLOWS.md` and `MODULES.md`.
- `packages/core/test/` holds the unit tests.

## Run it

```sh
npm install
npm run dev         # http://localhost:3000
npm test            # 245 tests, all passed when run here
npm run build
npm run typecheck
```

No environment variables, database or API keys are needed. Node 20+ is expected.

## Status

Stalled: a large, well-structured prototype with no live data, no deployment link and no connection to the rest of the account.

## Where it fits

```mermaid
flowchart LR
  G[Guests: /book, /portal, /sign] --> D[apps/dashboard Next.js]
  O[Operator, partner, kiosk] --> D
  D --> C[packages/core engines]
  D --> S[packages/data in-memory store]
  S --> R[Seeded generator, Bayside Board and Bike]
  S -.-> Q[schema.sql, design only]
```

## Related repos

None. It shares no code, URLs or database with the other CultureReset repos. Conceptually it parallels the booking, waiver and gift-card features in `live-gcr-` and `cybercheck-links-`.
