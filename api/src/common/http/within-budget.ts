import { sleep } from './fetch-json.js';

export interface BudgetedResult<V> {
  values: Map<string, V>;
  /** False when some load was still running at the deadline or failed. */
  complete: boolean;
}

/**
 * Merges several keyed loads, but waits at most `budgetMs` for them. Loads
 * still running at the deadline keep going (and fill their caches); their
 * results are just left out of this answer, which is marked incomplete.
 */
export async function collectWithin<V>(loads: readonly Promise<Map<string, V>>[], budgetMs: number): Promise<BudgetedResult<V>> {
  const values = new Map<string, V>();
  let failed = false;

  const all = Promise.all(
    loads.map((load) =>
      load.then(
        (found) => found.forEach((value, key) => values.set(key, value)),
        () => {
          failed = true;
        },
      ),
    ),
  ).then(() => true);

  const finished = await Promise.race([all, sleep(budgetMs).then(() => false)]);
  return { values: new Map(values), complete: finished && !failed };
}
