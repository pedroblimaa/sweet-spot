import { createClient, type Client, type InStatement } from '@libsql/client';
import { vi } from 'vitest';
import { Ps5Repository } from '../src/ps5/persistence/ps5.repository.js';
import { PS_ID, psProduct } from './support/ps5-fixtures.js';

let db: Client;
let repository: Ps5Repository;

beforeEach(async () => {
  db = createClient({ url: 'file::memory:' });
  repository = new Ps5Repository(db);
  await repository.migrate();
});

afterEach(() => db.close());

describe('incremental PS5 historical minima', () => {
  it('serves minima without reading the growing observation log', async () => {
    await repository.saveProduct(psProduct(), '2026-12-01T12:00:00Z');
    const execute = vi.spyOn(db, 'execute');
    const minima = await repository.minima();

    expect(minima).toHaveLength(2);
    const reads = execute.mock.calls.map(([statement]) =>
      statementSql(statement),
    );
    expect(reads.join('\n')).not.toMatch(/\bps5_observations\b/);
  });

  it('preserves first dates and counts only new non-null price events', async () => {
    const first = psProduct();
    await repository.saveProduct(first, '2026-12-01T12:00:00Z');
    await repository.saveProduct(first, '2026-12-02T12:00:00Z');
    await repository.saveProduct(
      psProduct({ prices: [] }),
      '2026-12-03T12:00:00Z',
    );
    await repository.saveProduct(first, '2026-12-04T12:00:00Z');
    const lower = psProduct({
      prices: [{ ...first.prices[0], cents: 9000, discount: 74 }],
    });
    await repository.saveProduct(lower, '2026-12-05T12:00:00Z');
    await repository.saveProduct(lower, '2026-12-05T12:00:00Z');

    const normal = (await repository.minima()).find(
      (m) => m.kind === 'regular',
    );
    expect(normal).toMatchObject({
      cents: 9000,
      since: '2026-12-01T12:00:00Z',
      lowestAt: '2026-12-05T12:00:00Z',
      observations: 3,
    });
    const plus = (await repository.minima()).find((m) => m.kind === 'ps-plus');
    expect(plus).toMatchObject({ cents: 9990, observations: 2 });
  });

  it('backfills version-one history once and maintains it after migration', async () => {
    await repository.saveProduct(psProduct(), '2026-12-01T12:00:00Z');
    await db.execute('DROP TRIGGER IF EXISTS ps5_observation_minimum');
    await db.execute('DROP TABLE IF EXISTS ps5_observed_minima');
    // Roll the database back to version 1 so migrations 2 and 3 run again.
    await db.execute('DROP INDEX IF EXISTS ps5_concepts_priority_refresh');
    await db.execute('ALTER TABLE ps5_concepts DROP COLUMN failures');
    await db.execute('DELETE FROM schema_migrations WHERE version>=2');
    await db.execute({
      sql: 'INSERT INTO ps5_observations VALUES(?,?,?,?)',
      args: [PS_ID, 'regular', '2026-12-02T12:00:00Z', 9000],
    });

    await repository.migrate();
    await repository.migrate();
    expect(
      (await repository.minima()).find((m) => m.kind === 'regular'),
    ).toMatchObject({
      cents: 9000,
      observations: 2,
      lowestAt: '2026-12-02T12:00:00Z',
    });

    await repository.saveProduct(
      psProduct({
        prices: [{ ...psProduct().prices[0], cents: 8000, discount: 77 }],
      }),
      '2026-12-03T12:00:00Z',
    );
    expect(
      (await repository.minima()).find((m) => m.kind === 'regular'),
    ).toMatchObject({ cents: 8000, observations: 3 });
  });

  it('applies only migrations newer than the database and records each version', async () => {
    await db.execute('DROP INDEX IF EXISTS ps5_concepts_priority_refresh');
    await db.execute('ALTER TABLE ps5_concepts DROP COLUMN failures');
    await db.execute('DELETE FROM schema_migrations WHERE version=3');
    await repository.queueConcepts([{ id: '235227', priority: 1 }]);

    await repository.migrate();
    await repository.migrate();
    const versions = await db.execute(
      'SELECT version FROM schema_migrations ORDER BY version',
    );
    expect(versions.rows.map((row) => Number(row.version))).toEqual([1, 2, 3]);
    const concept = await db.execute('SELECT failures FROM ps5_concepts');
    expect(Number(concept.rows[0].failures)).toBe(0);
  });

  it('keeps imported minima separate and uses the lower source', async () => {
    await repository.saveProduct(psProduct(), '2026-12-01T12:00:00Z');
    await repository.importMinimum(
      {
        productId: PS_ID,
        kind: 'regular',
        cents: 10000,
        lowestAt: '2022-01-01T12:00:00Z',
        sourceUrl: 'https://psprices.com/example',
      },
      '2026-12-01T12:00:00Z',
    );
    expect(
      (await repository.minima()).find((m) => m.kind === 'regular'),
    ).toMatchObject({ cents: 10000, source: 'psprices' });

    await repository.saveProduct(
      psProduct({
        prices: [{ ...psProduct().prices[0], cents: 9000, discount: 74 }],
      }),
      '2026-12-02T12:00:00Z',
    );
    expect(
      (await repository.minima()).find((m) => m.kind === 'regular'),
    ).toMatchObject({ cents: 9000, source: 'observed', observations: 2 });
    expect(
      (await db.execute('SELECT * FROM ps5_imported_minima')).rows,
    ).toHaveLength(1);
  });

  it('reads only requested candidates through the summary primary-key index', async () => {
    await repository.saveProduct(psProduct(), '2026-12-01T12:00:00Z');
    await repository.saveProduct(
      psProduct({ id: 'OTHER', conceptId: '2' }),
      '2026-12-01T12:00:00Z',
    );
    expect((await repository.minima([PS_ID])).map((m) => m.productId)).toEqual([
      PS_ID,
      PS_ID,
    ]);
    expect(await repository.minima([])).toEqual([]);
    const plan = await db.execute({
      sql: 'EXPLAIN QUERY PLAN SELECT * FROM ps5_observed_minima WHERE product_id IN (?)',
      args: [PS_ID],
    });
    expect(JSON.stringify(plan.rows)).toContain(
      'sqlite_autoindex_ps5_observed_minima',
    );
  });

  it('rolls the summary back if saving the current price fails', async () => {
    await repository.saveProduct(psProduct(), '2026-12-01T12:00:00Z');
    const invalid = psProduct({
      prices: [{ ...psProduct().prices[0], cents: 9000, discount: 101 }],
    });
    await expect(
      repository.saveProduct(invalid, '2026-12-02T12:00:00Z'),
    ).rejects.toThrow();
    expect(
      (await repository.minima()).find((m) => m.kind === 'regular'),
    ).toMatchObject({ cents: 14695, observations: 1 });
    expect(
      (await repository.products())[0].prices.find((p) => p.kind === 'regular')
        ?.cents,
    ).toBe(14695);
  });

  it('keeps the earliest occurrence when equal lows arrive out of order', async () => {
    await repository.saveProduct(psProduct(), '2026-12-03T12:00:00Z');
    await db.execute({
      sql: 'INSERT INTO ps5_observations VALUES(?,?,?,?)',
      args: [PS_ID, 'regular', '2026-12-01T12:00:00Z', 14695],
    });
    await db.execute({
      sql: 'INSERT INTO ps5_observations VALUES(?,?,?,?)',
      args: [PS_ID, 'regular', '2026-12-02T12:00:00Z', 20000],
    });
    expect(
      (await repository.minima()).find((m) => m.kind === 'regular'),
    ).toMatchObject({
      cents: 14695,
      lowestAt: '2026-12-01T12:00:00Z',
      since: '2026-12-01T12:00:00Z',
      observations: 3,
    });
  });
});

function statementSql(statement: InStatement): string {
  return typeof statement === 'string' ? statement : statement.sql;
}
