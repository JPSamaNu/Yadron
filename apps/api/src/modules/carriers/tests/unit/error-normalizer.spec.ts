/**
 * Unit tests for {@link normalizeCarrierError} (task 18.3).
 *
 * Requirement refs:
 *   - 7.5 — adapter errors are normalised so the quoting /
 *     purchase / tracking surfaces never see a raw SDK exception.
 */

import { describe, expect, it } from 'vitest';

import {
  CarrierError,
  CarrierErrorCode,
  CarrierRateNotFoundError,
  CarrierUnavailableError,
  normalizeCarrierError,
} from '../../domain/errors';

describe('normalizeCarrierError', () => {
  it('passes a CarrierError through unchanged (preserving identity)', () => {
    const original = new CarrierRateNotFoundError('yadron-internal', {
      weightKg: 1.5,
    });
    const normalised = normalizeCarrierError('yadron-internal', original);

    expect(normalised).toBe(original);
  });

  it('maps network-level ECONNRESET to CARRIER_UNREACHABLE', () => {
    const networkErr = Object.assign(new Error('socket hang up'), {
      code: 'ECONNRESET',
    });
    const normalised = normalizeCarrierError('fedex', networkErr);

    expect(normalised).toBeInstanceOf(CarrierUnavailableError);
    expect(normalised.carrierErrorCode).toBe(
      CarrierErrorCode.CARRIER_UNREACHABLE,
    );
    expect(normalised.details?.['carrierCode']).toBe('fedex');
    expect(normalised.cause).toBe(networkErr);
  });

  it('maps ETIMEDOUT to CARRIER_UNREACHABLE', () => {
    const networkErr = Object.assign(new Error('request timed out'), {
      code: 'ETIMEDOUT',
    });
    const normalised = normalizeCarrierError('estafeta', networkErr);

    expect(normalised.carrierErrorCode).toBe(
      CarrierErrorCode.CARRIER_UNREACHABLE,
    );
  });

  it('unwraps undici-style nested causes', () => {
    const nested = Object.assign(new Error('headers timeout'), {
      code: 'UND_ERR_HEADERS_TIMEOUT',
    });
    const outer = Object.assign(new Error('fetch failed'), { cause: nested });
    const normalised = normalizeCarrierError('fedex', outer);

    expect(normalised.carrierErrorCode).toBe(
      CarrierErrorCode.CARRIER_UNREACHABLE,
    );
  });

  it('maps CIRCUIT_BREAKER_OPEN to CARRIER_UNREACHABLE', () => {
    const breakerErr = Object.assign(new Error('circuit breaker open'), {
      code: 'CIRCUIT_BREAKER_OPEN',
    });
    const normalised = normalizeCarrierError('fedex', breakerErr);

    expect(normalised.carrierErrorCode).toBe(
      CarrierErrorCode.CARRIER_UNREACHABLE,
    );
  });

  it('falls back to CARRIER_UNKNOWN for a non-network Error', () => {
    const genericErr = new Error('Something broke in the SDK');
    const normalised = normalizeCarrierError('fedex', genericErr);

    expect(normalised).toBeInstanceOf(CarrierError);
    expect(normalised.carrierErrorCode).toBe(CarrierErrorCode.CARRIER_UNKNOWN);
    expect(normalised.message).toBe('Something broke in the SDK');
    expect(normalised.cause).toBe(genericErr);
    expect(normalised.details?.['carrierCode']).toBe('fedex');
  });

  it('falls back to CARRIER_UNKNOWN for a non-Error throw (string, object)', () => {
    const normalisedFromString = normalizeCarrierError('x', 'boom');
    expect(normalisedFromString.carrierErrorCode).toBe(
      CarrierErrorCode.CARRIER_UNKNOWN,
    );

    const normalisedFromObject = normalizeCarrierError('x', { weird: true });
    expect(normalisedFromObject.carrierErrorCode).toBe(
      CarrierErrorCode.CARRIER_UNKNOWN,
    );
  });

  it('uses the fallbackMessage when provided', () => {
    const normalised = normalizeCarrierError(
      'fedex',
      new Error('raw sdk text'),
      'Carrier "fedex" quote failed.',
    );
    expect(normalised.message).toBe('Carrier "fedex" quote failed.');
  });

  it('CarrierError always carries carrierErrorCode in details', () => {
    const err = new CarrierError(
      CarrierErrorCode.CARRIER_AUTH_FAILED,
      'auth bad',
      { carrierCode: 'fedex' },
    );
    expect(err.details?.['carrierErrorCode']).toBe(
      CarrierErrorCode.CARRIER_AUTH_FAILED,
    );
  });

  it('CarrierError maps to the correct HTTP status per code', () => {
    const authErr = new CarrierError(
      CarrierErrorCode.CARRIER_AUTH_FAILED,
      'x',
    );
    const rateErr = new CarrierError(
      CarrierErrorCode.CARRIER_RATE_NOT_FOUND,
      'y',
    );
    const quoteErr = new CarrierError(
      CarrierErrorCode.CARRIER_QUOTE_EXPIRED,
      'z',
    );

    expect(authErr.httpStatus).toBe(502);
    expect(rateErr.httpStatus).toBe(404);
    expect(quoteErr.httpStatus).toBe(410);
  });
});
