import type { Row } from '@libsql/client/web';
import type { HistoricalMinimum, PriceKind } from '../ps5.types.js';
import type { SqlClient } from '../../persistence/turso.provider.js';
import { sqlText } from '../../persistence/sqlite-values.js';

/** Ranking reads bounded summaries instead of aggregating the observation log. */
export async function readHistoricalMinima(
  db: SqlClient,
  productIds?: string[],
): Promise<HistoricalMinimum[]> {
  if (productIds?.length === 0) return [];
  const where = productIds
    ? ` WHERE product_id IN (${productIds.map(() => '?').join(',')})`
    : '';
  const [observed, imported] = await Promise.all([
    db.execute({
      sql: `SELECT * FROM ps5_observed_minima${where}`,
      args: productIds ?? [],
    }),
    db.execute({
      sql: `SELECT * FROM ps5_imported_minima${where}`,
      args: productIds ?? [],
    }),
  ]);
  return mergeMinima(
    observed.rows.map(observedMinimum),
    imported.rows.map(importedMinimum),
  );
}

/**
 * One minimum per product and price kind. An imported minimum wins unless our
 * own collections saw a lower price; on a tie the import wins, since it has the
 * longer history. The imported record keeps our observation count.
 */
export function mergeMinima(
  observed: readonly HistoricalMinimum[],
  imported: readonly HistoricalMinimum[],
): HistoricalMinimum[] {
  const minima = new Map(observed.map((m) => [minimumKey(m), m]));
  for (const minimum of imported) {
    const previous = minima.get(minimumKey(minimum));
    if (previous && previous.cents < minimum.cents) continue;
    minima.set(minimumKey(minimum), {
      ...minimum,
      observations: previous?.observations ?? 0,
    });
  }
  return [...minima.values()];
}

function observedMinimum(row: Row): HistoricalMinimum {
  return {
    productId: sqlText(row.product_id),
    kind: row.kind as PriceKind,
    cents: Number(row.cents),
    since: sqlText(row.since),
    lowestAt: sqlText(row.lowest_at),
    source: 'observed',
    sourceUrl: null,
    observations: Number(row.observations),
  };
}

function importedMinimum(row: Row): HistoricalMinimum {
  return {
    productId: sqlText(row.product_id),
    kind: row.kind as PriceKind,
    cents: Number(row.cents),
    since: sqlText(row.lowest_at),
    lowestAt: sqlText(row.lowest_at),
    source: 'psprices',
    sourceUrl: sqlText(row.source_url),
    observations: 0,
  };
}

function minimumKey(minimum: HistoricalMinimum): string {
  return `${minimum.productId}:${minimum.kind}`;
}
