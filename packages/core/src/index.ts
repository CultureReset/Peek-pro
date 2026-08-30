/**
 * @peek/core — the domain layer.
 *
 * Pure TypeScript: no React, no database, no network. Everything the dashboard
 * knows about how a rental business works lives here, which is what lets the
 * same rules run in the API, the UI and the tests.
 */

export * from './primitives';
export * from './money';
export * from './text';

export * from './domain/org';
export * from './domain/catalog';
export * from './domain/resources';
export * from './domain/booking';
export * from './domain/customer';
export * from './domain/payments';
export * from './domain/waivers';
export * from './domain/staff';
export * from './domain/marketing';
export * from './domain/connectivity';
export * from './domain/workforce';
export * from './domain/comms';

export * from './modules/registry';

export * from './engines/time';
export * from './engines/pricing';
export * from './engines/availability';
export * from './engines/totals';
export * from './engines/booking-lifecycle';
export * from './engines/dynamic-pricing';
export * from './engines/assignment';
export * from './engines/analytics';
export * from './engines/agent-runtime';
export * from './engines/workflow-engine';
export * from './engines/commission';
