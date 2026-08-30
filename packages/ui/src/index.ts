/**
 * @peek/ui — the design system.
 *
 * Framework-agnostic React with Tailwind classes bound to the token set in the
 * app's `globals.css`. Nothing here imports a router or the domain layer, so
 * every component can be reused by a second surface (a guest portal, a partner
 * portal) without dragging the dashboard along.
 */

export * from './utils';
export * from './primitives';
export * from './forms';
export * from './overlays';
export * from './data-table';
export * from './layout';
export * from './charts';
