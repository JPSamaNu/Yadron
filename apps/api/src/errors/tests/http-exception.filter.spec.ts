/**
 * Unit tests for `HttpExceptionFilter`.
 *
 * Covers the three mandated handling branches (task 2.7):
 *   - `DomainError` → status = `err.httpStatus`, code = `err.code`, message
 *     = `err.message`, optional `details` passthrough.
 *   - Nest `HttpException` → status = `err.getStatus()`, code derived from
 *     status, `details` surfaced when the exception's response object
 *     carries one.
 *   - Unknown throw → status 500, code `INTERNAL_ERROR`, generic message
 *     (raw exception message is NOT leaked — requirement 39.1).
 *
 * Also verifies:
 *   - `ok: false` + `error.traceId` always present on the envelope.
 *   - Logger called with `error` on 5xx (stack carried), `warn` on 4xx
 *     (no stack) — requirement 25.1.
 *   - Filter does not re-throw (Sentry capture happens upstream, task 2.6).
 */

import {
  BadRequestException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ConflictError,
  DomainError,
  ForbiddenError,
  NotFoundError,
  RateLimitedError,
  UnauthenticatedError,
  ValidationError,
} from '../domain-error';
import { ErrorCodes } from '../error-codes';
import { HttpExceptionFilter } from '../http-exception.filter';

/**
 * A domain error mapped to a 5xx-range status. Used to verify the filter
 * picks the `error` branch of the logger even for `DomainError` subclasses
 * that chose a 5xx status (e.g. `AUDIT_WRITE_FAILED` — requirement 17.4
 * is naturally 5xx).
 */
class AuditWriteFailedError extends DomainError {
  readonly code = ErrorCodes.AUDIT_WRITE_FAILED;
  readonly httpStatus = 500;
}

interface MockReply {
  status: ReturnType<typeof vi.fn>;
  send: ReturnType<typeof vi.fn>;
}

interface MockLogger {
  error: ReturnType<typeof vi.fn>;
  warn: ReturnType<typeof vi.fn>;
}

function makeLogger(): MockLogger {
  return {
    error: vi.fn(),
    warn: vi.fn(),
  };
}

function makeReply(): MockReply {
  const reply: MockReply = {
    status: vi.fn(),
    send: vi.fn(),
  };
  // Fastify's `status` is chainable; most mocks still work because the
  // filter calls `.status(...)` and `.send(...)` as separate statements,
  // but returning `this` makes the mock a more faithful stand-in.
  reply.status.mockReturnValue(reply);
  return reply;
}

function makeHttpHost(traceId: string | undefined, reply: MockReply): ArgumentsHost {
  const request = traceId === undefined ? {} : { id: traceId };
  return {
    getType: () => 'http',
    switchToHttp: () => ({
      getRequest: <T>(): T => request as T,
      getResponse: <T>(): T => reply as unknown as T,
      getNext: <T>(): T => ({}) as T,
    }),
    getClass: () => class {},
    getHandler: () => (() => undefined) as unknown as Function,
    getArgs: () => [] as unknown[],
    getArgByIndex: () => undefined,
    switchToRpc: () => ({}) as never,
    switchToWs: () => ({}) as never,
  } as unknown as ArgumentsHost;
}

function makeNonHttpHost(): ArgumentsHost {
  return {
    getType: () => 'rpc',
    switchToHttp: () => {
      throw new Error('not http');
    },
    getClass: () => class {},
    getHandler: () => (() => undefined) as unknown as Function,
    getArgs: () => [] as unknown[],
    getArgByIndex: () => undefined,
    switchToRpc: () => ({}) as never,
    switchToWs: () => ({}) as never,
  } as unknown as ArgumentsHost;
}

function lastBody(reply: MockReply): Record<string, unknown> {
  const call = reply.send.mock.calls.at(-1);
  expect(call).toBeDefined();
  return (call as unknown[])[0] as Record<string, unknown>;
}

describe('HttpExceptionFilter', () => {
  let logger: MockLogger;
  let filter: HttpExceptionFilter;

  beforeEach(() => {
    logger = makeLogger();
    // The filter only depends on the logger's `error` and `warn` methods;
    // casting lets us avoid constructing a full pino/Nest Logger instance
    // inside the unit suite.
    filter = new HttpExceptionFilter(logger as unknown as never);
  });

  describe('DomainError branch', () => {
    it('maps status, code, message, and details from a 4xx DomainError and logs at warn', () => {
      const reply = makeReply();
      const host = makeHttpHost('trace-x', reply);
      const err = new NotFoundError('shipment not found', {
        resource: 'Shipment',
        id: 'sh-123',
      });

      expect(() => filter.catch(err, host)).not.toThrow();

      expect(reply.status).toHaveBeenCalledWith(404);
      expect(reply.send).toHaveBeenCalledTimes(1);

      const body = lastBody(reply);
      expect(body).toEqual({
        ok: false,
        error: {
          code: ErrorCodes.NOT_FOUND,
          message: 'shipment not found',
          details: { resource: 'Shipment', id: 'sh-123' },
          traceId: 'trace-x',
        },
      });

      expect(logger.warn).toHaveBeenCalledTimes(1);
      expect(logger.warn).toHaveBeenCalledWith(
        { code: ErrorCodes.NOT_FOUND, traceId: 'trace-x' },
        'handled exception',
      );
      expect(logger.error).not.toHaveBeenCalled();
    });

    it('omits details from the envelope when the DomainError carries none', () => {
      const reply = makeReply();
      const host = makeHttpHost('trace-y', reply);
      const err = new ValidationError('bad payload');

      filter.catch(err, host);

      const body = lastBody(reply);
      const envelope = body['error'] as Record<string, unknown>;
      expect(envelope).not.toHaveProperty('details');
      expect(envelope['code']).toBe(ErrorCodes.VALIDATION_FAILED);
      expect(envelope['message']).toBe('bad payload');
      expect(envelope['traceId']).toBe('trace-y');
      expect(reply.status).toHaveBeenCalledWith(400);
    });

    it('routes a DomainError with 5xx status to the error logger with stack context', () => {
      const reply = makeReply();
      const host = makeHttpHost('trace-5xx', reply);
      const err = new AuditWriteFailedError('audit insert failed');

      filter.catch(err, host);

      expect(reply.status).toHaveBeenCalledWith(500);
      const body = lastBody(reply);
      const envelope = body['error'] as Record<string, unknown>;
      expect(envelope['code']).toBe(ErrorCodes.AUDIT_WRITE_FAILED);
      expect(envelope['message']).toBe('audit insert failed');

      expect(logger.error).toHaveBeenCalledTimes(1);
      expect(logger.error).toHaveBeenCalledWith(
        { err, traceId: 'trace-5xx' },
        'unhandled exception',
      );
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('covers the rest of the generic DomainError subclasses', () => {
      // Exercises each 4xx mapping so a future change to the base class
      // (e.g. wrong status on a subclass) fails the suite.
      const reply = makeReply();
      const host = makeHttpHost('t', reply);

      filter.catch(new UnauthenticatedError('u'), host);
      filter.catch(new ForbiddenError('f'), host);
      filter.catch(new ConflictError('c'), host);
      filter.catch(new RateLimitedError('r'), host);

      const statuses = reply.status.mock.calls.map((call) => call[0]);
      expect(statuses).toEqual([401, 403, 409, 429]);

      const bodies = reply.send.mock.calls.map(
        (call) => (call[0] as { error: { code: string } }).error.code,
      );
      expect(bodies).toEqual([
        ErrorCodes.UNAUTHENTICATED,
        ErrorCodes.FORBIDDEN,
        ErrorCodes.CONFLICT,
        ErrorCodes.RATE_LIMITED,
      ]);
    });
  });

  describe('HttpException branch', () => {
    it('maps status to the canonical error code and preserves the message', () => {
      const reply = makeReply();
      const host = makeHttpHost('trace-h', reply);
      const err = new BadRequestException('invalid body');

      filter.catch(err, host);

      expect(reply.status).toHaveBeenCalledWith(400);
      const body = lastBody(reply);
      expect(body['ok']).toBe(false);
      expect(body['error']).toMatchObject({
        code: ErrorCodes.VALIDATION_FAILED,
        message: 'invalid body',
        traceId: 'trace-h',
      });
      expect(logger.warn).toHaveBeenCalledTimes(1);
      expect(logger.error).not.toHaveBeenCalled();
    });

    it('surfaces a structured `details` payload when the HttpException response carries one', () => {
      const reply = makeReply();
      const host = makeHttpHost('trace-d', reply);
      const err = new HttpException(
        {
          message: 'validation failed',
          details: { field: 'email', reason: 'format' },
        },
        HttpStatus.UNPROCESSABLE_ENTITY,
      );

      filter.catch(err, host);

      // 422 is not in our curated map → collapses to INTERNAL_ERROR, which
      // is expected (the status stays 422 on the response).
      expect(reply.status).toHaveBeenCalledWith(422);
      const body = lastBody(reply);
      expect(body['error']).toMatchObject({
        code: ErrorCodes.INTERNAL_ERROR,
        details: { field: 'email', reason: 'format' },
      });
    });

    it('uses the error logger for 5xx HttpException subclasses', () => {
      const reply = makeReply();
      const host = makeHttpHost('trace-500', reply);
      const err = new HttpException('boom', HttpStatus.BAD_GATEWAY);

      filter.catch(err, host);

      expect(reply.status).toHaveBeenCalledWith(502);
      const body = lastBody(reply);
      expect(body['error']).toMatchObject({
        code: ErrorCodes.INTERNAL_ERROR,
        message: 'boom',
      });
      expect(logger.error).toHaveBeenCalledTimes(1);
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('maps 404 NotFoundException to NOT_FOUND without inventing details', () => {
      const reply = makeReply();
      const host = makeHttpHost('trace-nf', reply);
      const err = new NotFoundException('missing');

      filter.catch(err, host);

      expect(reply.status).toHaveBeenCalledWith(404);
      const body = lastBody(reply);
      const envelope = body['error'] as Record<string, unknown>;
      expect(envelope['code']).toBe(ErrorCodes.NOT_FOUND);
      expect(envelope).not.toHaveProperty('details');
    });
  });

  describe('unknown exception branch', () => {
    it('masks the raw message and returns a generic 500 envelope', () => {
      const reply = makeReply();
      const host = makeHttpHost('trace-u', reply);
      const err = new Error('sensitive stacktrace or pii');

      filter.catch(err, host);

      expect(reply.status).toHaveBeenCalledWith(500);
      const body = lastBody(reply);
      expect(body).toEqual({
        ok: false,
        error: {
          code: ErrorCodes.INTERNAL_ERROR,
          message: 'Internal server error',
          traceId: 'trace-u',
        },
      });
      // The log line still carries the raw error so operators can debug
      // from structured logs — requirement 25.1.
      expect(logger.error).toHaveBeenCalledTimes(1);
      expect(logger.error).toHaveBeenCalledWith(
        { err, traceId: 'trace-u' },
        'unhandled exception',
      );
    });

    it('handles non-Error throws (string, object) without crashing', () => {
      const reply = makeReply();
      const host = makeHttpHost('trace-weird', reply);

      filter.catch('just a string', host);
      filter.catch({ boom: true }, host);

      expect(reply.status).toHaveBeenCalledTimes(2);
      for (const call of reply.status.mock.calls) {
        expect(call[0]).toBe(500);
      }
      for (const call of reply.send.mock.calls) {
        const body = call[0] as { error: { code: string; message: string } };
        expect(body.error.code).toBe(ErrorCodes.INTERNAL_ERROR);
        expect(body.error.message).toBe('Internal server error');
      }
    });
  });

  describe('envelope invariants', () => {
    it('omits traceId when the request carries no id', () => {
      const reply = makeReply();
      const host = makeHttpHost(undefined, reply);
      const err = new ValidationError('bad');

      filter.catch(err, host);

      const body = lastBody(reply);
      const envelope = body['error'] as Record<string, unknown>;
      expect(envelope).not.toHaveProperty('traceId');
      expect(body['ok']).toBe(false);
    });

    it('does not re-throw (Sentry capture happens upstream in task 2.6)', () => {
      const reply = makeReply();
      const host = makeHttpHost('trace-r', reply);
      const err = new Error('should be swallowed');

      expect(() => filter.catch(err, host)).not.toThrow();
      expect(reply.send).toHaveBeenCalledTimes(1);
    });
  });

  describe('non-http context', () => {
    it('logs and does not attempt to reply when the host is not HTTP', () => {
      const host = makeNonHttpHost();
      const err = new Error('rpc failure');

      expect(() => filter.catch(err, host)).not.toThrow();
      expect(logger.error).toHaveBeenCalledTimes(1);
      expect(logger.error).toHaveBeenCalledWith(
        { err },
        'unhandled exception in non-http context',
      );
    });
  });
});
