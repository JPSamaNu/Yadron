/**
 * Unit tests for {@link UpdateAccountSettingsDto} (task 15.6).
 *
 * Covers:
 *   - PATCH semantics — any single field is enough.
 *   - An entirely empty body is rejected.
 *   - `creditLimit: null` clears the column and passes validation.
 *   - Code case normalization for `countryCode` / `defaultCurrencyCode`.
 */

import { describe, expect, it } from 'vitest';

import { ValidationError } from '../../../../errors/domain-error';
import { UpdateAccountSettingsDto } from '../../dto/update-account-settings.dto';

describe('UpdateAccountSettingsDto.parse', () => {
  it('accepts a single-field patch', () => {
    expect(
      UpdateAccountSettingsDto.parse({ invoiceFrequency: 'WEEKLY' }),
    ).toEqual({ invoiceFrequency: 'WEEKLY' });
  });

  it('accepts an explicit null creditLimit (clear)', () => {
    expect(UpdateAccountSettingsDto.parse({ creditLimit: null })).toEqual({
      creditLimit: null,
    });
  });

  it('uppercases currency + country codes', () => {
    expect(
      UpdateAccountSettingsDto.parse({
        defaultCurrencyCode: 'usd',
        countryCode: 'us',
      }),
    ).toEqual({ defaultCurrencyCode: 'USD', countryCode: 'US' });
  });

  it('rejects an empty payload', () => {
    expect(() => UpdateAccountSettingsDto.parse({})).toThrow(ValidationError);
  });

  it('rejects an unknown billingModality', () => {
    expect(() =>
      UpdateAccountSettingsDto.parse({ billingModality: 'GIFT' }),
    ).toThrow(ValidationError);
  });

  it('rejects a malformed creditLimit string', () => {
    expect(() =>
      UpdateAccountSettingsDto.parse({ creditLimit: '1.234567' }),
    ).toThrow(ValidationError);
  });
});
