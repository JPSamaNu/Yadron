/**
 * `StorageService` — the single entry point for object storage across
 * the API (task 5.3).
 *
 * Design refs:
 *   - §4.2 (`infra/storage`) — owns the S3 client lifecycle; feature
 *     modules never instantiate `S3Client` directly. Label PDFs
 *     (`shipments/labels`) and CFDI artifacts (`cfdi/xml`,
 *     `cfdi/pdf`) both flow through this service.
 *
 * Requirement refs:
 *   - 14.6 — label PDFs and CFDI XML/PDF are persisted to object
 *     storage alongside their database rows. The `putObject` / signed
 *     `getSignedUrl` pair is the primitive those flows build on.
 *   - 23.7 — PII + fiscal data must live in an MX-adjacent region. The
 *     bucket's region is config-driven here, not baked into code, so
 *     ops can move the bucket without a code change.
 *
 * Lifecycle contract mirrors `PrismaService` (task 3.1) and
 * `RedisService` (task 5.1):
 *   - Constructor builds the `S3Client` only when every required env
 *     field is present (`S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`,
 *     `S3_SECRET_ACCESS_KEY`). Missing ANY of those keeps the service
 *     in an unconfigured state so `/healthz`, unit tests, and the
 *     OpenAPI doc keep booting.
 *   - Every op calls `assertConfigured()` first, throwing a
 *     deterministic `Error` (`STORAGE_NOT_CONFIGURED_MESSAGE`) when
 *     unconfigured — exactly mirrors the Redis/Prisma pattern. This
 *     lets callers (CFDI issuance, label download) surface a clean
 *     `STORAGE_NOT_CONFIGURED` envelope at their boundary without
 *     pattern-matching on AWS SDK error shapes.
 *   - `onModuleDestroy` calls `client.destroy()` so Nest shutdown
 *     hooks release the HTTP/2 connections cleanly.
 */

import { Readable } from 'node:stream';

import {
  DeleteObjectCommand,
  GetObjectCommand,
  type GetObjectCommandOutput,
  PutObjectCommand,
  type PutObjectCommandInput,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  Injectable,
  Logger,
  type OnModuleDestroy,
} from '@nestjs/common';

import { ConfigService } from '../config/config.service';

import {
  DEFAULT_SIGNED_URL_TTL_SECONDS,
  MAX_SIGNED_URL_TTL_SECONDS,
  STORAGE_NOT_CONFIGURED_MESSAGE,
} from './storage.constants';

/**
 * Input shape for `StorageService#putObject`. Narrower than
 * `PutObjectCommandInput` on purpose — the service owns which fields
 * (bucket, credentials) are applied implicitly, callers only supply
 * the business-level knobs.
 */
export interface PutObjectInput {
  /** Object key (e.g. `shipments/labels/2026-05/<uuid>.pdf`). */
  key: string;
  /**
   * Payload. Accepts a `Buffer`, `Uint8Array`, or `string` — the three
   * shapes the API produces in practice (PDF bytes, CFDI XML string,
   * pre-rendered templates). The AWS SDK accepts a superset but we
   * narrow deliberately so consumers do not smuggle a Node stream and
   * discover at runtime that `Content-Length` ends up missing.
   */
  body: Buffer | Uint8Array | string;
  /** Canonical MIME type. Stored as `Content-Type` on the object. */
  contentType: string;
  /**
   * Optional S3 user-defined metadata. Keys must be ASCII; S3 returns
   * them prefixed with `x-amz-meta-` on GET. We forward as-is so the
   * AWS SDK can apply its own normalization.
   */
  metadata?: Record<string, string>;
}

/** Result of a successful `putObject` call. */
export interface PutObjectResult {
  /** Echoed back so callers can persist the storage key in one line. */
  key: string;
  /** S3 returns the object ETag on success. Undefined on R2 + some MinIO paths. */
  etag?: string;
}

@Injectable()
export class StorageService implements OnModuleDestroy {
  private readonly logger = new Logger(StorageService.name);
  private readonly client: S3Client | null;
  private readonly bucket: string | null;

  constructor(private readonly configService: ConfigService) {
    if (!configService.isS3Configured) {
      this.client = null;
      this.bucket = null;
      this.logger.warn(
        'S3 is not fully configured — StorageService will refuse ops until all of S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY are set.',
      );
      return;
    }

    // All four are guaranteed present by `isS3Configured`. Resolve them
    // locally so TypeScript narrows them to `string` without a
    // non-null assertion (rule 29.6).
    const region = configService.s3Region;
    const bucket = configService.s3Bucket;
    const accessKeyId = configService.s3AccessKeyId;
    const secretAccessKey = configService.s3SecretAccessKey;
    if (
      region === undefined ||
      bucket === undefined ||
      accessKeyId === undefined ||
      secretAccessKey === undefined
    ) {
      // Unreachable — `isS3Configured` already checked. Keeps the type
      // narrower happy and documents the invariant.
      this.client = null;
      this.bucket = null;
      return;
    }

    this.bucket = bucket;
    this.client = new S3Client({
      region,
      credentials: { accessKeyId, secretAccessKey },
      // Force path-style for MinIO + R2 compatibility (see
      // `ConfigService#s3ForcePathStyle`). Operators on real AWS can
      // flip this off explicitly.
      forcePathStyle: configService.s3ForcePathStyle,
      // Custom endpoint: unset = real AWS (SDK infers from region);
      // set = MinIO / R2 / any S3-compatible gateway.
      ...(configService.s3Endpoint !== undefined
        ? { endpoint: configService.s3Endpoint }
        : {}),
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client === null) return;
    this.client.destroy();
  }

  /**
   * `true` when every required S3 env was set at boot. `/healthz/storage`
   * (not wired in this task) and feature code that needs to degrade
   * gracefully (e.g. skip CFDI PDF upload when storage is offline)
   * branch on this.
   */
  get isConfigured(): boolean {
    return this.client !== null && this.bucket !== null;
  }

  /**
   * Upload an object to the configured bucket. Returns the echoed key
   * and (when the backend supplies it) the ETag so callers can persist
   * both in one transaction.
   */
  async putObject(input: PutObjectInput): Promise<PutObjectResult> {
    this.assertConfigured();
    const client = this.requireClient();
    const bucket = this.requireBucket();

    const commandInput: PutObjectCommandInput = {
      Bucket: bucket,
      Key: input.key,
      Body: input.body,
      ContentType: input.contentType,
      ...(input.metadata !== undefined ? { Metadata: input.metadata } : {}),
    };
    const response = await client.send(new PutObjectCommand(commandInput));

    const result: PutObjectResult = { key: input.key };
    if (response.ETag !== undefined) {
      result.etag = response.ETag;
    }
    return result;
  }

  /**
   * Return a presigned GET URL for `key`. The URL embeds temporary
   * credentials so callers can hand it to a browser (label download,
   * CFDI XML/PDF download, operator investigation) without proxying
   * the bytes through the API.
   *
   * `expiresInSeconds` is clamped to `[1, MAX_SIGNED_URL_TTL_SECONDS]`.
   * Values outside that range throw a deterministic error rather than
   * silently clipping — SigV4's 7-day cap is easy to miss, and a URL
   * that expires in "0 seconds" is almost always a bug at the caller.
   */
  async getSignedUrl(
    key: string,
    expiresInSeconds: number = DEFAULT_SIGNED_URL_TTL_SECONDS,
  ): Promise<string> {
    this.assertConfigured();
    if (!Number.isInteger(expiresInSeconds) || expiresInSeconds <= 0) {
      throw new Error(
        `expiresInSeconds must be a positive integer, got ${String(expiresInSeconds)}.`,
      );
    }
    if (expiresInSeconds > MAX_SIGNED_URL_TTL_SECONDS) {
      throw new Error(
        `expiresInSeconds must not exceed ${MAX_SIGNED_URL_TTL_SECONDS} seconds (AWS SigV4 limit).`,
      );
    }

    const client = this.requireClient();
    const bucket = this.requireBucket();
    const command = new GetObjectCommand({ Bucket: bucket, Key: key });
    return getSignedUrl(client, command, { expiresIn: expiresInSeconds });
  }

  /**
   * Stream the object at `key` and collect it into a `Buffer`.
   *
   * Label PDFs and CFDI documents are both small (≤ a few MB) in
   * practice, so materializing in memory is fine and keeps the return
   * type easy to pass to callers that need `Buffer` (email
   * attachments, HTTP response body). Any future large-object flow
   * should add a streaming variant rather than widening this signature.
   */
  async getObject(key: string): Promise<Buffer> {
    this.assertConfigured();
    const client = this.requireClient();
    const bucket = this.requireBucket();
    const response: GetObjectCommandOutput = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: key }),
    );
    return streamToBuffer(response.Body);
  }

  /**
   * Delete the object at `key`. Idempotent at the S3 level — deleting
   * a non-existent key succeeds, which matches the semantics we want
   * for retention cleanups.
   */
  async deleteObject(key: string): Promise<void> {
    this.assertConfigured();
    const client = this.requireClient();
    const bucket = this.requireBucket();
    await client.send(
      new DeleteObjectCommand({ Bucket: bucket, Key: key }),
    );
  }

  /**
   * Guard shared by every public op. Throws a deterministic error when
   * the service was constructed without a full S3 env. Kept as a public
   * method so feature code can use it at its own boundary (e.g. before
   * scheduling a CFDI issuance job).
   */
  assertConfigured(): void {
    if (this.client === null || this.bucket === null) {
      throw new Error(STORAGE_NOT_CONFIGURED_MESSAGE);
    }
  }

  /**
   * Internal narrower for `client`. Every public method calls
   * `assertConfigured()` first so this simply re-narrows the field
   * from `S3Client | null` to `S3Client` for TypeScript without a
   * non-null assertion (rule 29.6).
   */
  private requireClient(): S3Client {
    if (this.client === null) {
      // Unreachable in practice — `assertConfigured` ran first.
      throw new Error(STORAGE_NOT_CONFIGURED_MESSAGE);
    }
    return this.client;
  }

  /** Matching narrower for the bucket name. */
  private requireBucket(): string {
    if (this.bucket === null) {
      throw new Error(STORAGE_NOT_CONFIGURED_MESSAGE);
    }
    return this.bucket;
  }
}

/**
 * Collect the body of an `S3Client.send(GetObjectCommand)` response
 * into a single `Buffer`. The SDK's body type is the union
 * `Readable | ReadableStream | Blob | undefined` because Node and
 * browser builds share the shape; in Node we always land on `Readable`.
 */
async function streamToBuffer(
  body: GetObjectCommandOutput['Body'],
): Promise<Buffer> {
  if (body === undefined) {
    return Buffer.alloc(0);
  }
  if (body instanceof Readable) {
    const chunks: Buffer[] = [];
    for await (const chunk of body) {
      chunks.push(
        Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array),
      );
    }
    return Buffer.concat(chunks);
  }

  // `Blob` and Web-stream `ReadableStream` paths are only reachable
  // from a browser build of the SDK. In Node we always get `Readable`
  // above, but the runtime check below keeps the function total if a
  // future SDK bump changes shape.
  if (typeof (body as { arrayBuffer?: () => Promise<ArrayBuffer> }).arrayBuffer === 'function') {
    const arrayBuffer = await (body as { arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  throw new Error('Unsupported S3 GetObject body shape.');
}
