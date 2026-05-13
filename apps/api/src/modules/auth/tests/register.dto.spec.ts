/**
 * Unit tests for {@link RegisterDto} (task 8.6).
 *
 * Schema coverage (every branch has a test), plus the lower-case
 * email + upper-case countryCode transforms that the service layer
 * relies on.
 */

import { describe, expect, it } from 'vitest';

import { ValidationError } from '../../../errors/domain-error';
import { RegisterDto } from '../dto/register.dto';

describe('RegisterDto.parse', () => {
  it('accepts a valid payload and normalizes email + countryCode', () => {
    const result = RegisterDto.parse({
      email: '  Owner@Example.MX  ',
      password: 'correct horse battery staple',
      displayName: '  Logística Norte  ',
      countryCode: 'mx',
    });
    expect(result.email).toBe('owner@example.mx');
    expect(result.displayName).toBe('Logística Norte');
    expect(result.countryCode).toBe('MX');
    expect(result.password).toBe('correct horse battery staple');
  });

  it('defaults countryCode to MX when omitted', () => {
    const result = RegisterDto.parse({
      email: 'user@example.mx',
      password: 'passwordgood',
      displayName: 'User',
    });
    expect(result.countryCode).toBe('MX');
  });

  it('rejects a password below 8 characters', () => {
    const err = (() => {
      try {
        RegisterDto.parse({
          email: 'user@example.mx',
          password: 'short1',
          displayName: 'User',
        });
        return undefined;
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(ValidationError);
  });

  it('rejects a malformed email', () => {
    expect(() =>
      RegisterDto.parse({
        email: 'not-an-email',
        password: 'passwordgood',
        displayName: 'User',
      }),
    ).toThrow(ValidationError);
  });

  it('rejects a displayName that is empty after trim', () => {
    expect(() =>
      RegisterDto.parse({
        email: 'user@example.mx',
        password: 'passwordgood',
        displayName: '   ',
      }),
    ).toThrow(ValidationError);
  });

  it('rejects a countryCode of wrong length', () => {
    expect(() =>
      RegisterDto.parse({
        email: 'user@example.mx',
        password: 'passwordgood',
        displayName: 'User',
        countryCode: 'MEX',
      }),
    ).toThrow(ValidationError);
  });
});
