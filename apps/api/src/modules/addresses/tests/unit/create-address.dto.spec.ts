/**
 * Unit tests for {@link CreateAddressDto.parse} (task 17.1).
 *
 * Requirement refs:
 *   - 6.1 — `name` is required.
 *   - 6.4 — required fields for carrier quoting are enforced.
 *
 * Ensures the zod schema rejects malformed payloads with
 * `ValidationError` (HTTP 400) before they reach the service.
 */

import { describe, expect, it } from 'vitest';

import { ValidationError } from '../../../../errors/domain-error';

import { CreateAddressDto } from '../../dto/create-address.dto';

function baseBody(): Record<string, unknown> {
  return {
    name: 'Bodega',
    recipientName: 'Juan Pérez',
    phone: '+525512345678',
    street: 'Av. Reforma',
    numExt: '123',
    postalCode: '11550',
    countryCode: 'MX',
  };
}

describe('CreateAddressDto.parse', () => {
  it('accepts a minimal valid payload', () => {
    const parsed = CreateAddressDto.parse(baseBody());
    expect(parsed.name).toBe('Bodega');
    expect(parsed.countryCode).toBe('MX');
  });

  it('uppercases the country code', () => {
    const parsed = CreateAddressDto.parse({ ...baseBody(), countryCode: 'mx' });
    expect(parsed.countryCode).toBe('MX');
  });

  it('defaults countryCode to MX when omitted', () => {
    const { countryCode: _omit, ...rest } = baseBody();
    const parsed = CreateAddressDto.parse(rest);
    expect(parsed.countryCode).toBe('MX');
  });

  it('trims string fields', () => {
    const parsed = CreateAddressDto.parse({
      ...baseBody(),
      name: '  Bodega  ',
      recipientName: '  Juan  ',
    });
    expect(parsed.name).toBe('Bodega');
    expect(parsed.recipientName).toBe('Juan');
  });

  it('rejects a missing name', () => {
    const { name: _n, ...rest } = baseBody();
    expect(() => CreateAddressDto.parse(rest)).toThrow(ValidationError);
  });

  it('rejects an empty phone', () => {
    expect(() =>
      CreateAddressDto.parse({ ...baseBody(), phone: '' }),
    ).toThrow(ValidationError);
  });

  it('rejects an invalid phone format', () => {
    expect(() =>
      CreateAddressDto.parse({ ...baseBody(), phone: 'abc' }),
    ).toThrow(ValidationError);
  });

  it('rejects malformed postal codes', () => {
    expect(() =>
      CreateAddressDto.parse({ ...baseBody(), postalCode: '1' }),
    ).toThrow(ValidationError);
  });

  it('rejects a 3-letter country code', () => {
    expect(() =>
      CreateAddressDto.parse({ ...baseBody(), countryCode: 'MXN' }),
    ).toThrow(ValidationError);
  });

  it('accepts optional email when valid and rejects when invalid', () => {
    const parsed = CreateAddressDto.parse({
      ...baseBody(),
      email: 'x@example.mx',
    });
    expect(parsed.email).toBe('x@example.mx');
    expect(() =>
      CreateAddressDto.parse({ ...baseBody(), email: 'not-an-email' }),
    ).toThrow(ValidationError);
  });

  it('accepts optional isDefault as boolean', () => {
    const parsed = CreateAddressDto.parse({
      ...baseBody(),
      isDefault: true,
    });
    expect(parsed.isDefault).toBe(true);
  });

  it('rejects a name longer than 255 characters', () => {
    expect(() =>
      CreateAddressDto.parse({ ...baseBody(), name: 'x'.repeat(256) }),
    ).toThrow(ValidationError);
  });
});
