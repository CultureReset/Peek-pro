/**
 * @peek/data — persistence and fixtures.
 *
 * Holds the relational schema (`schema.sql`), a deterministic seed generator
 * that produces a complete tenant, and the repository interface every module
 * reads through.
 */

export * from './dataset';
export * from './repository';
export * from './mutations';
export * from './config-mutations';
export * from './agent-executor';
export * from './workflow-executor';
export * from './gift-cards';
export * from './store';
export * from './rng';
export * from './apps-catalog';
export { buildDataset, createContext } from './seed';
export type { SeedContext } from './seed';
