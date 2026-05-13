/**
 * Unit tests for {@link UpdateAddressDto.parse} (task 17.1).
 *
 * PATCH semantics: every field is optional, but the payload must
 * include at least one field — we'd rather 400 than silently
 * accept an empty patch and write a no-op audit entry.
 */

import { describe, expect, it } from 'vitest';

import { ValidationError } from '../../../../errors/domain-error';

import { UpdateAddressDto } from '../../dto/update-address.dto';

describe('UpdateAddressDto.parse', () => {
  it('accepts a single-field patch', () => {
    const parsed = UpdateAddressDto.parse({ name: 'Nuevo nombre' });
    expect(parsed.name).toBe('Nuevo nombre');
  });

  it('accepts multi-field patches', () => {
    const parsed = UpdateAddressDto.parse({
      street: 'Nueva Calle',
      numExt: '45',
      postalCode: '03100',
    });
    expect(parsed.street).toBe('Nueva Calle');
    expect(parsed.numExt).toBe('45');
    expect(parsed.postalCode).toBe('03100');
  });

  it('uppercases countryCode when present', () => {
    const parsed = UpdateAddressDto.parse({ countryCode: 'mx' });
    expect(parsed.countryCode).toBe('MX');
  });

  it('accepts explicit nulls on nullable fields (clearing semantics)', () => {
    const parsed = UpdateAddressDto.parse({
      companyName: null,
      email: null,
      notes: null,
      numInt: null,
    });
    expect(parsed.companyName).toBeNull();
    expect(parsed.email).toBeNull();
    expect(parsed.notes).toBeNull();
    expect(parsed.numInt).toBeNull();
  });

  it('rejects an empty body', () => {
    expect(() => UpdateAddressDto.parse({})).toThrow(ValidationError);
  });

  it('rejects an invalid postal code on patch', () => {
    expect(() => UpdateAddressDto.parse({ postalCode: 'X' })).toThrow(
      ValidationError,
    );
  });

  it('rejects invalid phone formats on patch', () => {
    expect(() => UpdateAddressDto.parse({ phone: 'abc' })).toThrow(
      ValidationError,
    );
  });
});
