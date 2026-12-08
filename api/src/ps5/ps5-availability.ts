import type { DealsResponse } from '../deals/deal.contract.js';
import type { JobState } from './persistence/ps5.repository.js';

export type Availability = DealsResponse['availability'];

/** The daily collection may slip a few hours; two days without one means the data is old. */
export const STALE_AFTER_MS = 48 * 3600_000;

/**
 * What the PS5 ranking can promise: collecting until the first price is saved,
 * stale when a job failed outright or nothing was collected in STALE_AFTER_MS.
 * Single concepts or scores that fail are expected and do not make it stale.
 */
export function ps5Availability(state: {
  jobs: JobState[];
  latestCheck: string | null;
  now: number;
}): Availability {
  if (state.jobs.some((job) => job.error)) return 'stale';
  if (!state.latestCheck) return 'collecting';
  return state.now - Date.parse(state.latestCheck) > STALE_AFTER_MS
    ? 'stale'
    : 'ready';
}
