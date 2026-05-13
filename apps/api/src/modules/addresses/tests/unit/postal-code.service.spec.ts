/**
 * Unit tests for {@link PostalCodeService} (task 17.2).
 *
 * Requirement refs:
 *   - 6.2 — a valid 5-digit Mexican postal code resolves to city +
 *     state via the cache; multi-colonia codes return the full list.
 *   - 6.3 — an unknown code returns `needsManualReview: true` with
 *     empty colonias so the caller keeps user-supplied values.
 *
 * The service is stateless so we drive an in-memory repo stub — no
 * Postgres needed.
 */

import { describe, expect, it } from 'vitest';

import type {
  PostalCodeRepository,
  PostalCodeRow,
} from '../../repositories/postal-code.repository';
import { PostalCodeService } from '../../services/postal-code.service';

class FakePostalCodeRepo {
  readonly rows: PostalCodeRow[] = [];

  seed(rows: readonly PostalCodeRow[]): void {
    this.rows.push(...rows);
  }

  async findByCode(
    code: string,
    countryCode: string,
  ): Promise<readonly PostalCodeRow[]> {
    return this.rows
      .filter((r) => r.code === code && r.countryCode === countryCode)
      .sort((a, b) => a.colonia.localeCompare(b.colonia));
  }
}

function makeService(): {
  service: PostalCodeService;
  repo: FakePostalCodeRepo;
} {
  const repo = new FakePostalCodeRepo();
  const service = new PostalCodeService(
    repo as unknown as PostalCodeRepository,
  );
  return { service, repo };
}

describe('PostalCodeService.lookup', () => {
  it('resolves a single-colonia code to municipality + state', async () => {
    const { service, repo } = makeService();
    repo.seed([
      {
        code: '64000',
        countryCode: 'MX',
        colonia: 'Centro',
        municipality: 'Monterrey',
        state: 'NL',
      },
    ]);

    const result = await service.lookup('64000', 'MX');

    expect(result.needsManualReview).toBe(false);
    expect(result.municipality).toBe('Monterrey');
    expect(result.state).toBe('NL');
    expect(result.colonias).toEqual(['Centro']);
  });

  it('returns every colonia when the code spans multiple', async () => {
    const { service, repo } = makeService();
    repo.seed([
      {
        code: '11550',
        countryCode: 'MX',
        colonia: 'Polanco I Sección',
        municipality: 'Miguel Hidalgo',
        state: 'CDMX',
      },
      {
        code: '11550',
        countryCode: 'MX',
        colonia: 'Polanco V Sección',
        municipality: 'Miguel Hidalgo',
        state: 'CDMX',
      },
    ]);

    const result = await service.lookup('11550', 'MX');

    expect(result.needsManualReview).toBe(false);
    expect(result.municipality).toBe('Miguel Hidalgo');
    expect(result.state).toBe('CDMX');
    expect(result.colonias).toHaveLength(2);
    expect(result.colonias).toContain('Polanco I Sección');
    expect(result.colonias).toContain('Polanco V Sección');
  });

  it('flags needsManualReview for an unknown code (requirement 6.3)', async () => {
    const { service } = makeService();

    const result = await service.lookup('99999', 'MX');

    expect(result.needsManualReview).toBe(true);
    expect(result.colonias).toEqual([]);
    expect(result.municipality).toBeNull();
    expect(result.state).toBeNull();
  });

  it('flags needsManualReview when rows disagree on municipality', async () => {
    const { service, repo } = makeService();
    // Contrived: cache poisoning scenario. The service refuses to
    // pick one municipality arbitrarily and surfaces the manual
    // review flag instead.
    repo.seed([
      {
        code: '10000',
        countryCode: 'MX',
        colonia: 'A',
        municipality: 'City A',
        state: 'ST',
      },
      {
        code: '10000',
        countryCode: 'MX',
        colonia: 'B',
        municipality: 'City B',
        state: 'ST',
      },
    ]);

    const result = await service.lookup('10000', 'MX');

    expect(result.needsManualReview).toBe(true);
    expect(result.municipality).toBeNull();
    expect(result.state).toBeNull();
  });

  it('uppercases the country code and trims the postal code', async () => {
    const { service, repo } = makeService();
    repo.seed([
      {
        code: '01000',
        countryCode: 'MX',
        colonia: 'San Ángel',
        municipality: 'Álvaro Obregón',
        state: 'CDMX',
      },
    ]);

    const result = await service.lookup(' 01000 ', 'mx');

    expect(result.needsManualReview).toBe(false);
    expect(result.municipality).toBe('Álvaro Obregón');
  });
});
