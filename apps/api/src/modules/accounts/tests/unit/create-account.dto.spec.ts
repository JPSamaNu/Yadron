/**
 * Unit tests for {@link CreateAccountDto} (task 15.1).
 *
 * Validates the zod schema's key guarantees:
 *   - `parentAccountId: null` yields a root-account payload.
 *   - `parentAccountId` must be a UUID.
 *   - `countryCode` and `defaultCurrencyCode` normalize to uppercase.
 *   - `creditLimit` accepts a decimal string with ≤ 4 fraction digits.
 *   - Invalid payloads throw a `ValidationError` carrying per-field errors.
 */

import { describe, expect, it } from 'vitest';

import { ValidationError } from '../../../../errors/domain-error';
import { CreateAccountDto } from '../../dto/create-account.dto';

describe('CreateAccountDto.parse', () => {
  it('accepts a minimal root-account payload with defaults', () => {
    const out = CreateAccountDto.parse({
      parentAccountId: null,
      name: 'Root Tenant',
    });
    expect(out).toEqual({
      parentAccountId: null,
      name: 'Root Tenant',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });
  });

  it('uppercases country + currency codes', () => {
    const out = CreateAccountDto.parse({
      parentAccountId: null,
      name: 'x',
      countryCode: 'mx',
      defaultCurrencyCode: 'mxn',
    });
    expect(out.countryCode).toBe('MX');
    expect(out.defaultCurrencyCode).toBe('MXN');
  });

  it('rejects a non-UUID parentAccountId', () => {
    expect(() =>
      CreateAccountDto.parse({ parentAccountId: 'not-a-uuid', name: 'x' }),
    ).toThrow(ValidationError);
  });

  it('rejects an empty name', () => {
    expect(() =>
      CreateAccountDto.parse({ parentAccountId: null, name: '   ' }),
    ).toThrow(ValidationError);
  });

  it('rejects a creditLimit with too many fraction digits', () => {
    expect(() =>
      CreateAccountDto.parse({
        parentAccountId: null,
        name: 'x',
        creditLimit: '1000.12345',
      }),
    ).toThrow(ValidationError);
  });

  it('accepts a valid decimal creditLimit', () => {
    const out = CreateAccountDto.parse({
      parentAccountId: null,
      name: 'x',
      creditLimit: '1000.5000',
    });
    expect(out.creditLimit).toBe('1000.5000');
  });

  it('accepts a valid child parent uuid', () => {
    const uuid = '11111111-1111-4111-8111-111111111111';
    const out = CreateAccountDto.parse({ parentAccountId: uuid, name: 'x' });
    expect(out.parentAccountId).toBe(uuid);
  });
});
