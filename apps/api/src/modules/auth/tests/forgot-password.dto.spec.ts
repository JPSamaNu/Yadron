/**
 * Unit tests for {@link ForgotPasswordDto} (task 8.7).
 *
 * Covers the three branches the service relies on:
 *   - Email is trimmed + lower-cased on successful parse.
 *   - Malformed email surfaces as ValidationError.
 *   - Missing email field surfaces as ValidationError.
 */

import { describe, expect, it } from 'vitest';

import { ValidationError } from '../../../errors/domain-error';
import { ForgotPasswordDto } from '../dto/forgot-password.dto';

describe('ForgotPasswordDto.parse', () => {
  it('accepts a valid payload and normalizes the email', () => {
    const result = ForgotPasswordDto.parse({
      email: '  Owner@Example.MX  ',
    });
    expect(result.email).toBe('owner@example.mx');
  });

  it('rejects a malformed email with ValidationError', () => {
    const err = (() => {
      try {
        ForgotPasswordDto.parse({ email: 'not-an-email' });
        return undefined;
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(ValidationError);
  });

  it('rejects a missing email field with ValidationError', () => {
    expect(() => ForgotPasswordDto.parse({})).toThrow(ValidationError);
  });
});
