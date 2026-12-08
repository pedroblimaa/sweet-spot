import type { InStatement } from '@libsql/client/web';

export interface Migration {
  version: number;
  statements: InStatement[];
}

/** Created first so the applied version can be read before any migration runs. */
export const MIGRATIONS_TABLE = `CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)`;

/**
 * Ordered SQLite migrations. Each one runs once, in its own write batch together
 * with its version marker; no schema work is performed on page reads.
 */
export const PS5_MIGRATIONS: Migration[] = [
  {
    version: 1,
    statements: [
      `CREATE TABLE IF NOT EXISTS ps5_products (
        id TEXT PRIMARY KEY, concept_id TEXT NOT NULL, title TEXT NOT NULL, invariant_title TEXT NOT NULL,
        edition TEXT NOT NULL, cover_url TEXT NOT NULL, release_year INTEGER, genres TEXT NOT NULL,
        players TEXT, metacritic INTEGER CHECK(metacritic BETWEEN 0 AND 100), metacritic_url TEXT,
        history_url TEXT, checked_at TEXT NOT NULL, metadata_at TEXT, available INTEGER NOT NULL DEFAULT 1
      )`,
      `CREATE INDEX IF NOT EXISTS ps5_products_concept ON ps5_products(concept_id, id)`,
      `CREATE INDEX IF NOT EXISTS ps5_products_metadata ON ps5_products(available, metadata_at, id)`,
      `CREATE INDEX IF NOT EXISTS ps5_products_checked ON ps5_products(checked_at DESC)`,
      `CREATE TABLE IF NOT EXISTS ps5_concepts (id TEXT PRIMARY KEY, priority INTEGER NOT NULL DEFAULT 0, checked_at TEXT, attempted_at TEXT)`,
      `CREATE INDEX IF NOT EXISTS ps5_concepts_pending ON ps5_concepts(priority DESC, attempted_at, id)`,
      `CREATE INDEX IF NOT EXISTS ps5_concepts_refresh ON ps5_concepts(attempted_at, priority DESC, id)`,
      `CREATE INDEX IF NOT EXISTS ps5_concepts_uncollected ON ps5_concepts(priority DESC, id) WHERE attempted_at IS NULL`,
      `CREATE TABLE IF NOT EXISTS ps5_prices (
        product_id TEXT NOT NULL REFERENCES ps5_products(id), kind TEXT NOT NULL CHECK(kind IN ('regular','ps-plus')),
        cents INTEGER NOT NULL CHECK(cents >= 0), regular_cents INTEGER NOT NULL CHECK(regular_cents >= 0),
        discount INTEGER NOT NULL CHECK(discount BETWEEN 0 AND 100), ends_at TEXT, checked_at TEXT NOT NULL,
        PRIMARY KEY(product_id, kind)
      )`,
      `CREATE INDEX IF NOT EXISTS ps5_prices_filter ON ps5_prices(kind, discount, product_id)`,
      `CREATE INDEX IF NOT EXISTS ps5_prices_expiration ON ps5_prices(ends_at) WHERE ends_at IS NOT NULL`,
      `CREATE TABLE IF NOT EXISTS ps5_observations (
        product_id TEXT NOT NULL REFERENCES ps5_products(id), kind TEXT NOT NULL,
        observed_at TEXT NOT NULL, cents INTEGER CHECK(cents >= 0),
        PRIMARY KEY(product_id, kind, observed_at)
      )`,
      `CREATE INDEX IF NOT EXISTS ps5_observations_minimum ON ps5_observations(product_id, kind, cents, observed_at) WHERE cents IS NOT NULL`,
      `CREATE TABLE IF NOT EXISTS ps5_imported_minima (
        product_id TEXT NOT NULL REFERENCES ps5_products(id), kind TEXT NOT NULL,
        cents INTEGER NOT NULL CHECK(cents >= 0), lowest_at TEXT NOT NULL, source_url TEXT NOT NULL,
        imported_at TEXT NOT NULL, PRIMARY KEY(product_id, kind)
      )`,
      `CREATE TABLE IF NOT EXISTS ps5_jobs (
        name TEXT PRIMARY KEY, cursor INTEGER NOT NULL DEFAULT 0, last_success TEXT,
        locked_until TEXT, owner TEXT, error TEXT, updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS ps5_runs (
        id TEXT PRIMARY KEY, job TEXT NOT NULL, started_at TEXT NOT NULL, finished_at TEXT,
        processed INTEGER NOT NULL DEFAULT 0, failures INTEGER NOT NULL DEFAULT 0, error TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS ps5_runs_recent ON ps5_runs(job, started_at DESC)`,
    ],
  },
  {
    version: 2,
    statements: [
      `CREATE TABLE IF NOT EXISTS ps5_observed_minima (
        product_id TEXT NOT NULL REFERENCES ps5_products(id), kind TEXT NOT NULL,
        cents INTEGER NOT NULL CHECK(cents >= 0), lowest_at TEXT NOT NULL, since TEXT NOT NULL,
        observations INTEGER NOT NULL CHECK(observations > 0), PRIMARY KEY(product_id, kind)
      )`,
      `INSERT INTO ps5_observed_minima(product_id,kind,cents,lowest_at,since,observations)
        SELECT o.product_id,o.kind,MIN(o.cents),
          (SELECT MIN(m.observed_at) FROM ps5_observations m
            WHERE m.product_id=o.product_id AND m.kind=o.kind
            AND m.cents=(SELECT MIN(n.cents) FROM ps5_observations n
              WHERE n.product_id=o.product_id AND n.kind=o.kind AND n.cents IS NOT NULL)),
          MIN(o.observed_at),COUNT(*)
        FROM ps5_observations o WHERE o.cents IS NOT NULL
        GROUP BY o.product_id,o.kind`,
      // Only inserted non-null events affect the summary; ignored duplicates never fire this trigger.
      `CREATE TRIGGER IF NOT EXISTS ps5_observation_minimum
        AFTER INSERT ON ps5_observations WHEN NEW.cents IS NOT NULL
        BEGIN
          INSERT INTO ps5_observed_minima(product_id,kind,cents,lowest_at,since,observations)
          VALUES(NEW.product_id,NEW.kind,NEW.cents,NEW.observed_at,NEW.observed_at,1)
          ON CONFLICT(product_id,kind) DO UPDATE SET
            cents=MIN(ps5_observed_minima.cents,excluded.cents),
            lowest_at=CASE
              WHEN excluded.cents<ps5_observed_minima.cents THEN excluded.lowest_at
              WHEN excluded.cents=ps5_observed_minima.cents
                THEN MIN(ps5_observed_minima.lowest_at,excluded.lowest_at)
              ELSE ps5_observed_minima.lowest_at END,
            since=MIN(ps5_observed_minima.since,excluded.since),
            observations=ps5_observed_minima.observations+1;
        END`,
    ],
  },
  {
    version: 3,
    statements: [
      // Consecutive failed page loads; a concept that keeps failing is retired from the ranking.
      `ALTER TABLE ps5_concepts ADD COLUMN failures INTEGER NOT NULL DEFAULT 0`,
      // Refresh discounted concepts first; age only orders concepts of equal priority.
      `CREATE INDEX IF NOT EXISTS ps5_concepts_priority_refresh ON ps5_concepts(priority DESC, attempted_at, id)`,
    ],
  },
];

/** The migrations newer than the database's version, each with its version marker appended. */
export function pendingMigrations(
  appliedVersion: number,
  migrations: readonly Migration[] = PS5_MIGRATIONS,
): InStatement[][] {
  return migrations
    .filter((migration) => migration.version > appliedVersion)
    .map((migration) => [
      ...migration.statements,
      {
        sql: `INSERT INTO schema_migrations(version, applied_at) VALUES(?, datetime('now'))`,
        args: [migration.version],
      },
    ]);
}
