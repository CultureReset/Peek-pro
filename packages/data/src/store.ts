import { buildDataset } from './seed';
import { Repository } from './repository';

/**
 * Process-wide singleton.
 *
 * Building the dataset walks ~225 days of bookings, so it is cached across
 * requests and across hot reloads in development (Next.js re-evaluates modules
 * on every change, which would otherwise regenerate it constantly).
 */
declare global {
  // eslint-disable-next-line no-var
  var __peekRepository: Repository | undefined;
}

export function getRepository(): Repository {
  if (!globalThis.__peekRepository) {
    globalThis.__peekRepository = new Repository(buildDataset());
  }
  return globalThis.__peekRepository;
}

/** Rebuild from a different seed — used by tests and the demo data reset. */
export function resetRepository(options: { seed?: number | string; now?: string } = {}): Repository {
  globalThis.__peekRepository = new Repository(buildDataset(options));
  return globalThis.__peekRepository;
}
