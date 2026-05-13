/**
 * Unit tests for {@link ResetPasswordDto} (task 8.7).
 *
 * Covers the four branches the service relies on:
 *   - Valid payload passes through untouched.
 *   - Empty token rejected.
 *   - Password below 8 chars rejected.
 *   - Password above 128 chars rejected.
 */

import { describe, expect, it } from 'vitest';

import { ValidationError } from '../../../errors/domain-error';
import { ResetPasswordDto } from '../dto/reset-password.dto';

describe('ResetPasswordDto.parse', () => {
  it('accepts a valid payload unchanged', () => {
    const result = ResetPasswordDto.parse({
      token: 'some-opaque-token',
      newPassword: 'correct horse battery staple',
    });
    expect(result.token).toBe('some-opaque-token');
    expect(result.newPassword).toBe('correct horse battery staple');
  });

  it('rejects an empty token with ValidationError', () => {
    expect(() =>
      ResetPasswordDto.parse({ token: '', newPassword: 'passwordgood' }),
    ).toThrow(ValidationError);
  });

  it('rejects a new password below 8 characters', () => {
    expect(() =>
      ResetPasswordDto.parse({ token: 'tok', newPassword: 'short1' }),
    ).toThrow(ValidationError);
  });

  it('rejects a new password above 128 characters', () => {
    expect(() =>
      ResetPasswordDto.parse({
        token: 'tok',
        newPassword: 'x'.repeat(129),
      }),
    ).toThrow(ValidationError);
  });
});
