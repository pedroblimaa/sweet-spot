import { Inject, Injectable } from '@nestjs/common';
import type { InStatement, Row } from '@libsql/client/web';
import {
  TURSO_CLIENT,
  type SqlClient,
} from '../../persistence/turso.provider.js';
import { sqlText } from '../../persistence/sqlite-values.js';
import { MIGRATIONS_TABLE, pendingMigrations } from './ps5-schema.js';
import { readHistoricalMinima } from './ps5-history.js';
import type {
  ExternalMapping,
  HistoricalMinimum,
  PriceKind,
  Ps5Job,
  PsPrice,
  PsProduct,
  StoredProduct,
} from '../ps5.types.js';

/** A concept whose page fails this many runs in a row leaves the ranking. */
export const CONCEPT_FAILURE_LIMIT = 3;
/** Critic scores change rarely; refreshing them weekly keeps Metacritic traffic low. */
const METADATA_REFRESH_MS = 7 * 24 * 3600_000;
const LOCK_MS = 300_000;
const PRICE_KINDS: readonly PriceKind[] = ['regular', 'ps-plus'];

export interface JobState {
  cursor: number;
  lastSuccess: string | null;
  error: string | null;
}

@Injectable()
export class Ps5Repository {
  constructor(
    @Inject(TURSO_CLIENT) private readonly client: SqlClient | null,
  ) {}

  get configured(): boolean {
    return this.client !== null;
  }

  async migrate(): Promise<void> {
    await this.db.execute(MIGRATIONS_TABLE);
    const result = await this.db.execute(
      'SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations',
    );
    for (const batch of pendingMigrations(Number(result.rows[0].version)))
      await this.db.batch(batch, 'write');
  }

  async saveProduct(product: PsProduct, at: string): Promise<void> {
    const priceStatements = PRICE_KINDS.flatMap((kind) => {
      const price = product.prices.find((entry) => entry.kind === kind);
      return price
        ? changedPriceStatements(product.id, price, at)
        : removedPriceStatements(product.id, kind, at);
    });
    await this.db.batch(
      [upsertProductStatement(product, at), ...priceStatements],
      'write',
    );
  }

  async queueConcepts(
    concepts: { id: string; priority: number }[],
  ): Promise<void> {
    if (!concepts.length) return;
    await this.db.batch(
      concepts.map((c) => ({
        sql: `INSERT INTO ps5_concepts(id,priority) VALUES(?,?)
      ON CONFLICT(id) DO UPDATE SET priority=excluded.priority`,
        args: [c.id, c.priority],
      })),
      'write',
    );
  }

  /** Alternates never-collected concepts with refreshes; discounted concepts go first in both. */
  async pendingConcepts(limit: number): Promise<string[]> {
    const [uncollected, outdated] = await Promise.all([
      this.db.execute({
        sql: `SELECT id FROM ps5_concepts WHERE attempted_at IS NULL
        ORDER BY priority DESC,id LIMIT ?`,
        args: [limit],
      }),
      this.db.execute({
        sql: `SELECT id FROM ps5_concepts WHERE attempted_at<?
        ORDER BY priority DESC,attempted_at,id LIMIT ?`,
        args: [dailyRoundStart(), limit],
      }),
    ]);
    return interleave(uncollected.rows, outdated.rows)
      .slice(0, limit)
      .map((row) => sqlText(row.id));
  }

  /** Saves a successful collection: its products, and which of them left the concept. */
  async markConceptCollected(
    id: string,
    productIds: string[],
    at: string,
  ): Promise<void> {
    await this.db.batch(
      [
        unavailableStatement(id, productIds),
        {
          sql: 'UPDATE ps5_concepts SET attempted_at=?,checked_at=?,failures=0 WHERE id=?',
          args: [at, at, id],
        },
      ],
      'write',
    );
  }

  /** The store says the concept no longer exists: its products leave the ranking, history stays. */
  async retireConcept(id: string, at: string): Promise<void> {
    await this.markConceptCollected(id, [], at);
  }

  /** Counts a failed load; after CONCEPT_FAILURE_LIMIT in a row the concept's prices stop ranking. */
  async markConceptFailed(id: string, at: string): Promise<void> {
    await this.db.batch(
      [
        {
          sql: 'UPDATE ps5_concepts SET attempted_at=?,failures=failures+1 WHERE id=?',
          args: [at, id],
        },
        {
          sql: `UPDATE ps5_products SET available=0 WHERE concept_id=?
          AND (SELECT failures FROM ps5_concepts WHERE id=?)>=?`,
          args: [id, id, CONCEPT_FAILURE_LIMIT],
        },
      ],
      'write',
    );
  }

  async latestCheck(): Promise<string | null> {
    const result = await this.db.execute(
      'SELECT checked_at FROM ps5_products ORDER BY checked_at DESC LIMIT 1',
    );
    return (result.rows[0]?.checked_at as string | null) ?? null;
  }

  /** Available products with at least one live, discounted price of an allowed kind. */
  async products(
    minDiscount = 0,
    includePsPlus = true,
  ): Promise<StoredProduct[]> {
    const kinds = allowedKinds(includePsPlus);
    const eligible = `SELECT DISTINCT o.product_id FROM ps5_prices o
      JOIN ps5_products p ON p.id=o.product_id
      WHERE p.available=1 AND o.discount>=? AND o.kind IN (${kinds.map(() => '?').join(',')})
      AND (o.ends_at IS NULL OR o.ends_at>?)`;
    const args = [minDiscount, ...kinds, new Date().toISOString()];
    const [products, prices] = await Promise.all([
      this.db.execute({
        sql: `SELECT * FROM ps5_products WHERE id IN (${eligible}) ORDER BY id`,
        args,
      }),
      this.db.execute({
        sql: `SELECT * FROM ps5_prices WHERE product_id IN (${eligible})`,
        args,
      }),
    ]);
    const pricesByProduct = groupBy(prices.rows, (row) =>
      sqlText(row.product_id),
    );
    return products.rows.map((row) =>
      toProduct(row, pricesByProduct.get(sqlText(row.id)) ?? []),
    );
  }

  /** Discounted products whose critic score is missing or older than a week. */
  async metadataBatch(
    limit: number,
  ): Promise<(StoredProduct & { historyUrl: string | null })[]> {
    const result = await this.db.execute({
      sql: `SELECT * FROM ps5_products p WHERE available=1
      AND (metadata_at IS NULL OR metadata_at<?)
      AND EXISTS(SELECT 1 FROM ps5_prices o WHERE o.product_id=p.id AND o.discount>0)
      ORDER BY metadata_at IS NOT NULL,metadata_at,id LIMIT ?`,
      args: [new Date(Date.now() - METADATA_REFRESH_MS).toISOString(), limit],
    });
    return result.rows.map((row) => ({
      ...toProduct(row, []),
      historyUrl: row.history_url as string | null,
    }));
  }

  async markMetadata(
    id: string,
    score: number | null,
    url: string | null,
    at: string,
  ): Promise<void> {
    await this.db.execute({
      sql: 'UPDATE ps5_products SET metacritic=?,metacritic_url=?,metadata_at=? WHERE id=?',
      args: [score, url, at, id],
    });
  }

  async setMapping(mapping: ExternalMapping): Promise<void> {
    const result = await this.db.execute({
      sql: `UPDATE ps5_products SET
      metacritic_url=COALESCE(?,metacritic_url),history_url=COALESCE(?,history_url),metadata_at=NULL WHERE id=?`,
      args: [
        mapping.metacriticUrl ?? null,
        mapping.historyUrl ?? null,
        mapping.productId,
      ],
    });
    if (!result.rowsAffected)
      throw new Error('PS Store product not collected yet');
  }

  async importMinimum(
    minimum: Omit<HistoricalMinimum, 'since' | 'observations' | 'source'>,
    at: string,
  ): Promise<void> {
    await this.db.execute({
      sql: `INSERT INTO ps5_imported_minima VALUES(?,?,?,?,?,?)
      ON CONFLICT(product_id,kind) DO UPDATE SET cents=excluded.cents,lowest_at=excluded.lowest_at,
      source_url=excluded.source_url,imported_at=excluded.imported_at WHERE excluded.cents<ps5_imported_minima.cents`,
      args: [
        minimum.productId,
        minimum.kind,
        minimum.cents,
        minimum.lowestAt,
        minimum.sourceUrl,
        at,
      ],
    });
  }

  minima(productIds?: string[]): Promise<HistoricalMinimum[]> {
    return readHistoricalMinima(this.db, productIds);
  }

  async job(name: Ps5Job): Promise<JobState> {
    const result = await this.db.execute({
      sql: 'SELECT * FROM ps5_jobs WHERE name=?',
      args: [name],
    });
    const row = result.rows[0];
    return {
      cursor: Number(row?.cursor ?? 0),
      lastSuccess: (row?.last_success as string | null) ?? null,
      error: (row?.error as string | null) ?? null,
    };
  }

  async lock(name: Ps5Job, owner: string, at: string): Promise<boolean> {
    const result = await this.db.execute({
      sql: `INSERT INTO ps5_jobs(name,locked_until,owner,updated_at) VALUES(?,?,?,?)
      ON CONFLICT(name) DO UPDATE SET locked_until=excluded.locked_until,owner=excluded.owner,updated_at=excluded.updated_at
      WHERE ps5_jobs.locked_until IS NULL OR ps5_jobs.locked_until<?`,
      args: [
        name,
        new Date(Date.parse(at) + LOCK_MS).toISOString(),
        owner,
        at,
        at,
      ],
    });
    return result.rowsAffected > 0;
  }

  async checkpoint(name: Ps5Job, owner: string, cursor: number): Promise<void> {
    await this.db.execute({
      sql: 'UPDATE ps5_jobs SET cursor=? WHERE name=? AND owner=?',
      args: [cursor, name, owner],
    });
  }

  async finish(
    name: Ps5Job,
    owner: string,
    complete: boolean,
    error: string | null,
  ): Promise<void> {
    const now = new Date().toISOString();
    await this.db.execute({
      sql: `UPDATE ps5_jobs SET locked_until=NULL,owner=NULL,error=?,updated_at=?,
      last_success=CASE WHEN ? THEN ? ELSE last_success END WHERE name=? AND owner=?`,
      args: [error, now, complete ? 1 : 0, now, name, owner],
    });
  }

  async recordRun(run: {
    id: string;
    job: Ps5Job;
    started: string;
    processed: number;
    failures: number;
    error: string | null;
  }): Promise<void> {
    await this.db.batch(
      [
        {
          sql: 'INSERT INTO ps5_runs VALUES(?,?,?,?,?,?,?)',
          args: [
            run.id,
            run.job,
            run.started,
            new Date().toISOString(),
            run.processed,
            run.failures,
            run.error,
          ],
        },
        {
          sql: "DELETE FROM ps5_runs WHERE started_at < datetime('now','-30 days')",
          args: [],
        },
      ],
      'write',
    );
  }

  private get db(): SqlClient {
    if (!this.client) throw new Error('Turso is not configured');
    return this.client;
  }
}

export function allowedKinds(includePsPlus: boolean): PriceKind[] {
  return includePsPlus ? ['regular', 'ps-plus'] : ['regular'];
}

function upsertProductStatement(product: PsProduct, at: string): InStatement {
  return {
    sql: `INSERT INTO ps5_products(id,concept_id,title,invariant_title,edition,cover_url,release_year,genres,players,checked_at,available)
    VALUES(?,?,?,?,?,?,?,?,?,?,1) ON CONFLICT(id) DO UPDATE SET
    concept_id=excluded.concept_id,title=excluded.title,invariant_title=excluded.invariant_title,
    edition=excluded.edition,cover_url=excluded.cover_url,release_year=excluded.release_year,
    genres=excluded.genres,players=excluded.players,checked_at=excluded.checked_at,available=1`,
    args: [
      product.id,
      product.conceptId,
      product.title,
      product.invariantTitle,
      product.edition,
      product.coverUrl,
      product.releaseYear,
      JSON.stringify(product.genres),
      JSON.stringify(product.players),
      at,
    ],
  };
}

/** A price that is gone is logged as a NULL observation, then dropped from the current prices. */
function removedPriceStatements(
  productId: string,
  kind: PriceKind,
  at: string,
): InStatement[] {
  return [
    {
      sql: `INSERT OR IGNORE INTO ps5_observations(product_id,kind,observed_at,cents)
      SELECT product_id,kind,?,NULL FROM ps5_prices WHERE product_id=? AND kind=?`,
      args: [at, productId, kind],
    },
    {
      sql: 'DELETE FROM ps5_prices WHERE product_id=? AND kind=?',
      args: [productId, kind],
    },
  ];
}

/** Observations are written only when the amount changes; the current price is always refreshed. */
function changedPriceStatements(
  productId: string,
  price: PsPrice,
  at: string,
): InStatement[] {
  return [
    {
      sql: `INSERT OR IGNORE INTO ps5_observations(product_id,kind,observed_at,cents)
      SELECT :id,:kind,:at,:cents WHERE NOT EXISTS(
        SELECT 1 FROM ps5_prices WHERE product_id=:id AND kind=:kind AND cents=:cents)`,
      args: { id: productId, kind: price.kind, at, cents: price.cents },
    },
    {
      sql: `INSERT INTO ps5_prices VALUES(?,?,?,?,?,?,?) ON CONFLICT(product_id,kind)
      DO UPDATE SET cents=excluded.cents,regular_cents=excluded.regular_cents,discount=excluded.discount,
      ends_at=excluded.ends_at,checked_at=excluded.checked_at`,
      args: [
        productId,
        price.kind,
        price.cents,
        price.regularCents,
        price.discount,
        price.endsAt,
        at,
      ],
    },
  ];
}

/** Products of the concept that the latest collection did not return leave the ranking. */
function unavailableStatement(
  conceptId: string,
  keptIds: string[],
): InStatement {
  const kept = keptIds.length
    ? ` AND id NOT IN (${keptIds.map(() => '?').join(',')})`
    : '';
  return {
    sql: `UPDATE ps5_products SET available=0 WHERE concept_id=?${kept}`,
    args: [conceptId, ...keptIds],
  };
}

function interleave<T>(first: readonly T[], second: readonly T[]): T[] {
  const merged: T[] = [];
  for (let i = 0; i < Math.max(first.length, second.length); i++) {
    if (i < first.length) merged.push(first[i]);
    if (i < second.length) merged.push(second[i]);
  }
  return merged;
}

function groupBy<T>(items: readonly T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(item);
    else groups.set(key(item), [item]);
  }
  return groups;
}

function toProduct(row: Row, prices: Row[]): StoredProduct {
  return {
    id: sqlText(row.id),
    conceptId: sqlText(row.concept_id),
    title: sqlText(row.title),
    invariantTitle: sqlText(row.invariant_title),
    edition: sqlText(row.edition),
    coverUrl: sqlText(row.cover_url),
    releaseYear: row.release_year === null ? null : Number(row.release_year),
    genres: JSON.parse(sqlText(row.genres)),
    players: JSON.parse(sqlText(row.players)),
    checkedAt: sqlText(row.checked_at),
    metacritic: row.metacritic === null ? null : Number(row.metacritic),
    metacriticUrl: row.metacritic_url as string | null,
    metadataAt: row.metadata_at as string | null,
    prices: prices.map((p) => ({
      kind: p.kind as PriceKind,
      cents: Number(p.cents),
      regularCents: Number(p.regular_cents),
      discount: Number(p.discount),
      endsAt: p.ends_at as string | null,
    })),
  };
}

/** Daily UTC rounds match the cron schedule without requiring a full 24-hour gap. */
function dailyRoundStart(): string {
  return `${new Date(Date.now()).toISOString().slice(0, 10)}T00:00:00.000Z`;
}
