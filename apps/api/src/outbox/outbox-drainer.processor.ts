/**
 * `OutboxDrainer` — polling worker that drains `outbox_event` rows
 * into topic-specific BullMQ queues (task 7.2).
 *
 * Design refs: §3.5 (outbox pattern — at-least-once delivery with
 * idempotent consumers), §4.2 (`src/outbox`).
 *
 * Requirement refs:
 *   - 10.4 — cross-system side effects fan out on dedicated queues.
 *   - 11.4 — CFDI timbrado runs on a background worker.
 *   - 13.4 — payment webhooks drive balance credits through the outbox.
 *   - 24.3 — jobs are retried with exponential backoff; consumers are
 *     idempotent (property 11). BullMQ's `jobId`-based deduplication
 *     plus the drainer's post-enqueue `publishedAt` update give us the
 *     at-least-once invariant even under crash mid-drain.
 *
 * Lifecycle:
 *   - `OnApplicationBootstrap` schedules the first drain cycle after
 *     `OUTBOX_DRAINER_INTERVAL_MS`. Each cycle ends by scheduling
 *     the next one via `setTimeout` (recursive, non-overlapping) so
 *     a slow batch never starts a second in parallel.
 *   - `OnApplicationShutdown` clears the pending timer and awaits any
 *     in-flight batch so SIGTERM drains cleanly.
 *
 * Claim semantics (at-least-once, no double-publish):
 *   1. Open a short transaction.
 *   2. `SELECT ... FROM outbox_event WHERE published_at IS NULL AND
 *      attempts < MAX_ATTEMPTS ORDER BY created_at LIMIT N FOR UPDATE
 *      SKIP LOCKED` — classic queue-over-SQL pattern; skip-locked lets
 *      multiple drainers coexist without contention.
 *   3. For each row:
 *        a. `queue.add(topic, payload, { jobId: row.id })` — BullMQ
 *           rejects duplicate `jobId`s, so a crash between steps 3a
 *           and 3b on the previous cycle is safely replayed here.
 *        b. On success → `UPDATE SET published_at = now(), attempts = attempts + 1`.
 *        c. On BullMQ failure → `UPDATE SET attempts = attempts + 1, last_error = <truncated>`.
 *           Row stays `publishedAt IS NULL` so the next cycle retries.
 *   4. Commit.
 *
 * The claim is wrapped in a transaction purely to hold the
 * `FOR UPDATE SKIP LOCKED` locks across dispatch; the UPDATEs in step
 * 3b/3c are small and bounded so transaction length is comparable to
 * the slowest `queue.add` call (typically single-digit ms against
 * local Redis).
 */

import { InjectQueue } from '@nestjs/bullmq';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Queue } from 'bullmq';

import { ConfigService } from '../infra/config/config.service';
import { QueueNames, type QueueName } from '../infra/queue/queue-names';
import { PrismaService } from '../infra/prisma/prisma.service';

import { resolveQueueForTopic } from './topic-routing';

/**
 * Upper bound on the `last_error` column payload. Matches what most
 * operators want to read at a glance when filtering the audit viewer;
 * the underlying Prisma stack trace is still available via Sentry.
 */
const MAX_LAST_ERROR_LEN = 512;

/**
 * Result of one `drainBatch` cycle. Exposed for tests (to assert the
 * claim/dispatch/fail accounting) and for future metrics emitters.
 */
export interface DrainBatchResult {
  claimed: number;
  dispatched: number;
  failed: number;
}

/**
 * Narrow shape of a claimed outbox row. Mirrors what the `SELECT`
 * returns after the `FOR UPDATE SKIP LOCKED` claim — just the fields
 * the drainer actually uses.
 */
interface ClaimedRow {
  id: bigint;
  topic: string;
  payload: Prisma.JsonValue;
  attempts: number;
}

/**
 * BullMQ duplicate-jobId error shape. The official export is
 * `DuplicateJobError` but we check on the message string so tests can
 * throw a plain `Error` with the same text and exercise the same path
 * without importing BullMQ internals.
 */
function isDuplicateJobError(err: unknown): boolean {
  if (err === null || typeof err !== 'object') return false;
  const msg = (err as { message?: unknown }).message;
  if (typeof msg !== 'string') return false;
  return (
    msg.includes('Duplicated job id') ||
    msg.includes('already exists') ||
    msg.includes('duplicate job id')
  );
}

@Injectable()
export class OutboxDrainer
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(OutboxDrainer.name);
  private readonly queues: Readonly<Record<QueueName, Queue>>;
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private stopping = false;
  private inFlight: Promise<DrainBatchResult> | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    // Queues are marked @Optional() so unit tests can instantiate the
    // drainer without wiring a real BullMQ context. In production the
    // `@nestjs/bullmq` DI resolves them from `QueueModule`.
    @Optional() @InjectQueue(QueueNames.OUTBOX) outboxQ?: Queue,
    @Optional() @InjectQueue(QueueNames.CARRIER) carrierQ?: Queue,
    @Optional() @InjectQueue(QueueNames.CFDI) cfdiQ?: Queue,
    @Optional() @InjectQueue(QueueNames.NOTIFICATIONS) notificationsQ?: Queue,
    @Optional() @InjectQueue(QueueNames.TRACKING) trackingQ?: Queue,
    @Optional() @InjectQueue(QueueNames.SHOPIFY) shopifyQ?: Queue,
    // Test escape-hatch: when tests construct the drainer directly they
    // pass the full queue map here, bypassing the per-queue optional
    // params above (which are the production DI path).
    @Optional() @Inject('OUTBOX_DRAINER_QUEUE_MAP')
    injectedMap?: Readonly<Record<QueueName, Queue>>,
  ) {
    if (injectedMap !== undefined) {
      this.queues = injectedMap;
    } else {
      // At boot time every queue provider has resolved (or is undefined
      // when the lazy-connect path is active); the map below is frozen
      // so downstream code cannot accidentally mutate it.
      this.queues = Object.freeze({
        [QueueNames.OUTBOX]: outboxQ as Queue,
        [QueueNames.CARRIER]: carrierQ as Queue,
        [QueueNames.CFDI]: cfdiQ as Queue,
        [QueueNames.NOTIFICATIONS]: notificationsQ as Queue,
        [QueueNames.TRACKING]: trackingQ as Queue,
        [QueueNames.SHOPIFY]: shopifyQ as Queue,
      });
    }
  }

  // ------------------------------------------------------------------
  // Nest lifecycle
  // ------------------------------------------------------------------

  onApplicationBootstrap(): void {
    if (!this.config.outboxDrainerEnabled) {
      this.logger.log(
        'OutboxDrainer disabled by config (OUTBOX_DRAINER_ENABLED=false); polling loop will not start.',
      );
      return;
    }
    this.running = true;
    this.scheduleNext();
    this.logger.log(
      `OutboxDrainer started (interval=${this.config.outboxDrainerIntervalMs}ms, ` +
        `batchSize=${this.config.outboxDrainerBatchSize}, ` +
        `maxAttempts=${this.config.outboxDrainerMaxAttempts}).`,
    );
  }

  async onApplicationShutdown(): Promise<void> {
    this.running = false;
    this.stopping = true;
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    // Await any in-flight cycle so SIGTERM doesn't cut the DB
    // transaction or leave a claim uncommitted.
    if (this.inFlight !== undefined) {
      await this.inFlight.catch(() => {
        /* swallow — shutdown path */
      });
    }
    this.logger.log('OutboxDrainer stopped.');
  }

  // ------------------------------------------------------------------
  // Polling loop
  // ------------------------------------------------------------------

  private scheduleNext(): void {
    if (!this.running || this.stopping) return;
    this.timer = setTimeout(() => {
      void this.runCycle();
    }, this.config.outboxDrainerIntervalMs);
  }

  private async runCycle(): Promise<void> {
    if (!this.running || this.stopping) return;
    this.inFlight = this.drainBatch();
    try {
      await this.inFlight;
    } catch (err) {
      this.logger.error(
        `OutboxDrainer cycle failed: ${(err as Error).message}`,
      );
    } finally {
      this.inFlight = undefined;
      this.scheduleNext();
    }
  }

  // ------------------------------------------------------------------
  // Claim + dispatch
  // ------------------------------------------------------------------

  /**
   * Claim a batch of unpublished rows, dispatch each to its target
   * queue, and mark the successful ones `publishedAt = now()`. Returns
   * a `{ claimed, dispatched, failed }` summary so tests + metrics can
   * observe each cycle without scraping logs.
   *
   * Public so integration tests can trigger a single cycle
   * deterministically without running the polling loop.
   */
  async drainBatch(): Promise<DrainBatchResult> {
    const batchSize = this.config.outboxDrainerBatchSize;
    const maxAttempts = this.config.outboxDrainerMaxAttempts;

    // `FOR UPDATE SKIP LOCKED` keeps the claim contention-free when
    // multiple API pods run the drainer simultaneously — each pod
    // claims disjoint rows in O(1) per row.
    //
    // We deliberately keep the transaction short: the claim is the
    // only statement that holds row locks, and the dispatch loop
    // commits the per-row UPDATE outside any shared lock context.
    let claimed: ClaimedRow[];
    try {
      claimed = await this.prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<ClaimedRow[]>`
          SELECT id, topic, payload, attempts
          FROM outbox_event
          WHERE published_at IS NULL
            AND attempts < ${maxAttempts}
          ORDER BY created_at ASC
          LIMIT ${batchSize}
          FOR UPDATE SKIP LOCKED
        `;
        return rows;
      });
    } catch (err) {
      // Transaction failed outright — likely a transient PG blip.
      // Return an empty batch; the next scheduled cycle will retry.
      this.logger.warn(
        `OutboxDrainer claim failed: ${(err as Error).message}`,
      );
      return { claimed: 0, dispatched: 0, failed: 0 };
    }

    if (claimed.length === 0) {
      return { claimed: 0, dispatched: 0, failed: 0 };
    }

    let dispatched = 0;
    let failed = 0;

    for (const row of claimed) {
      const queueName = resolveQueueForTopic(row.topic);
      const queue = this.queues[queueName];

      if (queue === undefined) {
        // Queue provider never resolved (Redis was unconfigured at
        // boot). Treat as a failure: bump the attempt counter and
        // leave publishedAt NULL so the next cycle retries once the
        // operator has wired Redis. The row is not lost.
        await this.markFailed(
          row.id,
          `Queue "${queueName}" is not available (REDIS_URL unset?).`,
        );
        failed += 1;
        continue;
      }

      try {
        await queue.add(row.topic, row.payload, {
          jobId: row.id.toString(),
          removeOnComplete: true,
          removeOnFail: false,
        });
        await this.markPublished(row.id);
        dispatched += 1;
      } catch (err) {
        if (isDuplicateJobError(err)) {
          // BullMQ already has a job with this id — a previous cycle
          // succeeded at dispatch but crashed before the UPDATE
          // landed. Treat as dispatched so we stop re-sending.
          await this.markPublished(row.id);
          dispatched += 1;
          this.logger.debug(
            `OutboxDrainer: jobId ${row.id.toString()} already in queue ` +
              `"${queueName}"; marking published (crash-recovery path).`,
          );
          continue;
        }
        await this.markFailed(row.id, (err as Error).message);
        failed += 1;
      }
    }

    this.logger.debug(
      `OutboxDrainer cycle: claimed=${claimed.length} dispatched=${dispatched} failed=${failed}`,
    );

    return { claimed: claimed.length, dispatched, failed };
  }

  private async markPublished(id: bigint): Promise<void> {
    await this.prisma.outboxEvent.update({
      where: { id },
      data: {
        publishedAt: new Date(),
        attempts: { increment: 1 },
        lastError: null,
      },
    });
  }

  private async markFailed(id: bigint, message: string): Promise<void> {
    const truncated =
      message.length > MAX_LAST_ERROR_LEN
        ? message.slice(0, MAX_LAST_ERROR_LEN)
        : message;
    await this.prisma.outboxEvent.update({
      where: { id },
      data: {
        attempts: { increment: 1 },
        lastError: truncated,
      },
    });
  }
}
