import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Ps5Repository } from './persistence/ps5.repository.js';
import {
  CATALOG_PAGE_SIZE,
  ConceptGoneError,
  PlaystationClient,
} from '../sources/playstation/playstation.client.js';
import { MetacriticClient } from '../sources/metacritic/metacritic.client.js';
import { PspricesClient } from '../sources/psprices/psprices.client.js';
import type { Ps5Job, StoredProduct } from './ps5.types.js';

export interface SyncResult {
  configured: boolean;
  locked: boolean;
  processed: number;
  failures: number;
  complete: boolean;
}

/** Leaves time to save the run before the 300 s function limit. */
const DEFAULT_BUDGET_MS = 240_000;
const FINISH_MARGIN_MS = 15_000;
const METADATA_MARGIN_MS = 25_000;
/** Catalog discovery gets at most this long per run; the rest goes to refreshing prices. */
const DISCOVERY_MS = 45_000;
/** Concepts loaded at once; the client's limiter still caps concurrent requests. */
const CONCEPT_BATCH = 4;

interface StepOutcome {
  processed: number;
  failures: number;
  complete: boolean;
}

@Injectable()
export class Ps5SyncService {
  private readonly logger = new Logger(Ps5SyncService.name);

  constructor(
    @Inject(Ps5Repository) private readonly repository: Ps5Repository,
    @Inject(PlaystationClient) private readonly store: PlaystationClient,
    @Inject(MetacriticClient) private readonly critics: MetacriticClient,
    @Inject(PspricesClient) private readonly history: PspricesClient,
  ) {}

  /**
   * Runs one job under a database lease. Item failures are counted in the run
   * log; only a failure of the job itself is saved as the job's error.
   */
  async run(job: Ps5Job, budgetMs = DEFAULT_BUDGET_MS): Promise<SyncResult> {
    const idle: SyncResult = {
      configured: this.repository.configured,
      locked: false,
      processed: 0,
      failures: 0,
      complete: false,
    };
    if (!idle.configured) return idle;
    await this.repository.migrate();
    const owner = randomUUID();
    const started = new Date().toISOString();
    const deadline = Date.now() + budgetMs;
    if (!(await this.repository.lock(job, owner, started)))
      return { ...idle, locked: true };

    let outcome: StepOutcome = { processed: 0, failures: 0, complete: false };
    let error: string | null = null;
    try {
      outcome =
        job === 'prices'
          ? await this.prices(owner, deadline)
          : await this.metadata(deadline);
    } catch (cause) {
      error = (cause as Error).message;
      this.logger.warn(`${job}: ${error}`);
    }
    const result: SyncResult = {
      ...idle,
      ...outcome,
      failures: outcome.failures + (error ? 1 : 0),
      complete: outcome.complete && !error,
    };
    await this.finishRun(job, owner, started, result, error);
    return result;
  }

  /** Releases the lease even when saving the run log fails. */
  private async finishRun(
    job: Ps5Job,
    owner: string,
    started: string,
    result: SyncResult,
    error: string | null,
  ): Promise<void> {
    try {
      await this.repository.finish(job, owner, result.complete, error);
    } catch (cause) {
      this.logger.warn(`${job} lock release: ${(cause as Error).message}`);
    }
    try {
      await this.repository.recordRun({
        id: owner,
        job,
        started,
        processed: result.processed,
        failures: result.failures,
        error,
      });
    } catch (cause) {
      this.logger.warn(`${job} run log: ${(cause as Error).message}`);
    }
  }

  private async prices(owner: string, deadline: number): Promise<StepOutcome> {
    let catalogComplete = false;
    let catalogFailures = 0;
    try {
      catalogComplete = await this.discoverCatalog(owner, deadline);
    } catch (error) {
      catalogFailures = 1;
      this.logger.warn(`PS Store catalog: ${(error as Error).message}`);
    }
    const refresh = await this.refreshQueuedConcepts(deadline);
    return {
      processed: refresh.processed,
      failures: refresh.failures + catalogFailures,
      complete: catalogComplete && refresh.complete,
    };
  }

  /** Walks the catalog from the saved cursor; true when it reached the last page. */
  private async discoverCatalog(
    owner: string,
    deadline: number,
  ): Promise<boolean> {
    let { cursor } = await this.repository.job('prices');
    const stopAt = Math.min(
      deadline - FINISH_MARGIN_MS,
      Date.now() + DISCOVERY_MS,
    );
    while (Date.now() < stopAt) {
      const page = await this.store.catalogPage(cursor);
      await this.repository.queueConcepts(page.concepts);
      cursor = page.last ? 0 : cursor + CATALOG_PAGE_SIZE;
      await this.repository.checkpoint('prices', owner, cursor);
      if (page.last) return true;
    }
    return false;
  }

  /** Complete when the queue for today is empty before the deadline. */
  private async refreshQueuedConcepts(deadline: number): Promise<StepOutcome> {
    const outcome = { processed: 0, failures: 0, complete: false };
    while (Date.now() < deadline - FINISH_MARGIN_MS) {
      const ids = await this.repository.pendingConcepts(CONCEPT_BATCH);
      if (!ids.length) return { ...outcome, complete: true };
      const counts = await Promise.all(
        ids.map((id) => this.collectConcept(id)),
      );
      for (const count of counts) {
        if (count === null) outcome.failures++;
        else outcome.processed += count;
      }
    }
    return outcome;
  }

  /** Number of products saved, or null when the concept failed to load. */
  private async collectConcept(id: string): Promise<number | null> {
    const now = new Date().toISOString();
    try {
      const products = await this.store.products(id);
      for (const product of products)
        await this.repository.saveProduct(product, now);
      await this.repository.markConceptCollected(
        id,
        products.map((p) => p.id),
        now,
      );
      return products.length;
    } catch (error) {
      if (error instanceof ConceptGoneError) {
        await this.repository.retireConcept(id, now);
        return 0;
      }
      await this.repository.markConceptFailed(id, now);
      this.logger.warn(`PS Store concept ${id}: ${(error as Error).message}`);
      return null;
    }
  }

  private async metadata(deadline: number): Promise<StepOutcome> {
    const outcome = { processed: 0, failures: 0, complete: false };
    while (Date.now() < deadline - METADATA_MARGIN_MS) {
      const [product] = await this.repository.metadataBatch(1);
      if (!product) return { ...outcome, complete: true };
      const now = new Date().toISOString();
      const results = [await this.refreshCriticScore(product, now)];
      if (product.historyUrl)
        results.push(
          await this.importHistory(product, product.historyUrl, now),
        );
      outcome.failures += results.filter((ok) => !ok).length;
      outcome.processed++;
    }
    return outcome;
  }

  /**
   * A score that disappears from the same page keeps its last value; a failed
   * request also keeps it, and still marks the product as visited so it is not
   * retried until the next refresh.
   */
  private async refreshCriticScore(
    product: StoredProduct,
    now: string,
  ): Promise<boolean> {
    try {
      const critic = await this.critics.score(
        product.invariantTitle,
        product.metacriticUrl,
      );
      const keepPrevious =
        critic.score === null && critic.url === product.metacriticUrl;
      await this.repository.markMetadata(
        product.id,
        keepPrevious ? product.metacritic : critic.score,
        critic.score === null ? product.metacriticUrl : critic.url,
        now,
      );
      return true;
    } catch (error) {
      await this.repository.markMetadata(
        product.id,
        product.metacritic,
        product.metacriticUrl,
        now,
      );
      this.logger.warn(`Metacritic ${product.id}: ${(error as Error).message}`);
      return false;
    }
  }

  private async importHistory(
    product: StoredProduct,
    historyUrl: string,
    now: string,
  ): Promise<boolean> {
    try {
      const minimum = await this.history.minimum(historyUrl, product.id);
      if (minimum)
        await this.repository.importMinimum(
          { ...minimum, productId: product.id, kind: 'regular' },
          now,
        );
      return true;
    } catch (error) {
      this.logger.warn(`History ${product.id}: ${(error as Error).message}`);
      return false;
    }
  }
}
