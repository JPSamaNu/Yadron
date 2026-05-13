/**
 * Prisma seed — task 3.8.
 *
 * Seeds the minimum reference data required for the API to boot against
 * a fresh database:
 *   - Country `MX` with its tax-profile JSON Schema (requirement 27.4).
 *   - Currency `MXN` (requirement 27.4).
 *   - Locale `es-MX` (requirement 27.4).
 *   - Every permission in `PERMISSION_CATALOG` (requirement 5.1, 5.2).
 *   - System roles (`owner`, `admin`, `operator`, `read_only`) with
 *     their RolePermission rows (design §2.4).
 *
 * Idempotent: every insert is an upsert keyed on the natural primary
 * key so re-running the seed is safe. RolePermission rows are
 * reconciled against the canonical catalog on each run so removing
 * a permission in code also removes the grant in the DB.
 */

import type { DataScope as PrismaDataScope } from '@prisma/client';
import { PrismaClient } from '@prisma/client';

import {
  ES_MX_LOCALE,
  MXN_CURRENCY,
  MX_COUNTRY,
  PERMISSION_CATALOG,
  SYSTEM_ROLES,
  type DataScope,
} from '../src/modules/permissions/domain/permission-catalog';

const prisma = new PrismaClient();

function toPrismaScope(scope: DataScope): PrismaDataScope {
  return scope as PrismaDataScope;
}

async function seedI18nCatalog(): Promise<void> {
  // Locale must come before Country because Country FKs into Locale.
  await prisma.locale.upsert({
    where: { code: ES_MX_LOCALE.code },
    update: {
      label: ES_MX_LOCALE.label,
      fallback: ES_MX_LOCALE.fallback,
      isActive: true,
    },
    create: {
      code: ES_MX_LOCALE.code,
      label: ES_MX_LOCALE.label,
      fallback: ES_MX_LOCALE.fallback,
      isActive: true,
    },
  });

  await prisma.currency.upsert({
    where: { code: MXN_CURRENCY.code },
    update: {
      name: MXN_CURRENCY.name,
      symbol: MXN_CURRENCY.symbol,
      minorUnitsScale: MXN_CURRENCY.minorUnitsScale,
      isActive: true,
    },
    create: {
      code: MXN_CURRENCY.code,
      name: MXN_CURRENCY.name,
      symbol: MXN_CURRENCY.symbol,
      minorUnitsScale: MXN_CURRENCY.minorUnitsScale,
      isActive: true,
    },
  });

  await prisma.country.upsert({
    where: { code: MX_COUNTRY.code },
    update: {
      name: MX_COUNTRY.name,
      defaultCurrencyCode: MX_COUNTRY.defaultCurrencyCode,
      defaultLocale: MX_COUNTRY.defaultLocale,
      taxProfileSchema: MX_COUNTRY.taxProfileSchema,
      phonePrefix: MX_COUNTRY.phonePrefix,
      isActive: true,
    },
    create: {
      code: MX_COUNTRY.code,
      name: MX_COUNTRY.name,
      defaultCurrencyCode: MX_COUNTRY.defaultCurrencyCode,
      defaultLocale: MX_COUNTRY.defaultLocale,
      taxProfileSchema: MX_COUNTRY.taxProfileSchema,
      phonePrefix: MX_COUNTRY.phonePrefix,
      isActive: true,
    },
  });
}

async function seedPermissions(): Promise<void> {
  for (const entry of PERMISSION_CATALOG) {
    await prisma.permission.upsert({
      where: { code: entry.code },
      update: {
        label: entry.label,
        category: entry.category,
        defaultDataScope: toPrismaScope(entry.defaultDataScope),
        isDangerous: entry.isDangerous,
      },
      create: {
        code: entry.code,
        label: entry.label,
        category: entry.category,
        defaultDataScope: toPrismaScope(entry.defaultDataScope),
        isDangerous: entry.isDangerous,
      },
    });
  }
}

async function seedSystemRoles(): Promise<void> {
  for (const seed of SYSTEM_ROLES) {
    // Partial unique index `role_system_code_key` enforces uniqueness
    // when `account_id IS NULL`, so findFirst + create/update is the
    // idempotent path (Prisma's upsert can't target partial uniques).
    const existing = await prisma.role.findFirst({
      where: { code: seed.code, accountId: null, isSystem: true },
    });

    const role = existing
      ? await prisma.role.update({
          where: { id: existing.id },
          data: { label: seed.label },
        })
      : await prisma.role.create({
          data: {
            code: seed.code,
            label: seed.label,
            isSystem: true,
            accountId: null,
          },
        });

    // Reconcile RolePermission rows against the seed's declared set.
    // Anything declared but missing is inserted; anything present but
    // no longer declared is deleted so the catalog is the single
    // source of truth.
    const declared = new Set(seed.permissions as readonly string[]);
    const current = await prisma.rolePermission.findMany({
      where: { roleId: role.id },
      select: { permissionCode: true },
    });
    const currentCodes = new Set(current.map((r) => r.permissionCode));

    const toInsert: string[] = [];
    for (const code of declared) {
      if (!currentCodes.has(code)) toInsert.push(code);
    }
    const toDelete: string[] = [];
    for (const code of currentCodes) {
      if (!declared.has(code)) toDelete.push(code);
    }

    if (toInsert.length > 0) {
      await prisma.rolePermission.createMany({
        data: toInsert.map((code) => ({
          roleId: role.id,
          permissionCode: code,
        })),
        skipDuplicates: true,
      });
    }
    if (toDelete.length > 0) {
      await prisma.rolePermission.deleteMany({
        where: {
          roleId: role.id,
          permissionCode: { in: toDelete },
        },
      });
    }
  }
}

/**
 * Mexican postal-code cache (task 17.2, requirement 6.2 / 6.3).
 *
 * Ten representative codes covering CDMX, Guadalajara, Monterrey,
 * San Pedro Garza García, San Miguel de Allende, and Cancún —
 * enough to exercise the auto-population path end-to-end in P1.
 * The full sepomex dataset lands with the real geocoding provider
 * (Phase 3). Rows are keyed on `(code, colonia, countryCode)` so
 * re-running the seed is idempotent.
 */
const POSTAL_CODE_SEED = [
  { code: '01000', colonia: 'San Ángel',              municipality: 'Álvaro Obregón',         state: 'CDMX' },
  { code: '03100', colonia: 'Del Valle Centro',       municipality: 'Benito Juárez',          state: 'CDMX' },
  { code: '06600', colonia: 'Juárez',                 municipality: 'Cuauhtémoc',             state: 'CDMX' },
  { code: '11550', colonia: 'Polanco V Sección',      municipality: 'Miguel Hidalgo',         state: 'CDMX' },
  { code: '44100', colonia: 'Americana',              municipality: 'Guadalajara',            state: 'JAL'  },
  { code: '45010', colonia: 'Ciudad Granja',          municipality: 'Zapopan',                state: 'JAL'  },
  { code: '64000', colonia: 'Centro',                 municipality: 'Monterrey',              state: 'NL'   },
  { code: '66240', colonia: 'Del Valle',              municipality: 'San Pedro Garza García', state: 'NL'   },
  { code: '37700', colonia: 'Centro',                 municipality: 'San Miguel de Allende',  state: 'GTO'  },
  { code: '77500', colonia: 'Supermanzana 22 Centro', municipality: 'Benito Juárez',          state: 'QROO' },
] as const;

async function seedPostalCodes(): Promise<void> {
  for (const row of POSTAL_CODE_SEED) {
    await prisma.postalCode.upsert({
      where: {
        code_colonia_countryCode: {
          code: row.code,
          colonia: row.colonia,
          countryCode: 'MX',
        },
      },
      update: {
        municipality: row.municipality,
        state: row.state,
      },
      create: {
        code: row.code,
        countryCode: 'MX',
        colonia: row.colonia,
        municipality: row.municipality,
        state: row.state,
      },
    });
  }
}

/**
 * Yadron-internal manual carrier (task 18.8, requirements 7.4 /
 * 15.1 / 15.2).
 *
 * Seeds one `carrier_catalog` row, one `carrier_rate_card` (valid
 * from 2026-01-01, open-ended, MXN), and a matrix of rate rows at
 * 0.1 / 1 / 5 / 10 / 25 kg brackets across a handful of common MX
 * lanes. Enough to exercise the quote fan-out + manual label
 * purchase path end-to-end without external integrations.
 *
 * Idempotent: the catalog row is keyed on `carrier_code`, the rate
 * card is reconciled on `(carrierCatalogId, name)`, and the rows
 * are regenerated each run so re-seeding does not pile on
 * duplicates.
 */
const YADRON_INTERNAL_CARRIER_CODE = 'yadron-internal';
const YADRON_INTERNAL_RATE_CARD_NAME = '2026 MX estándar';
const YADRON_INTERNAL_VALID_FROM = new Date('2026-01-01T00:00:00.000Z');

/**
 * Weight brackets (inclusive) in kg. Matches the bracket set
 * requested for MVP testing: 0.1, 1, 5, 10, 25.
 */
const WEIGHT_BRACKETS: ReadonlyArray<{
  min: string;
  max: string;
  label: string;
}> = [
  { min: '0.000', max: '0.100', label: '0.1kg' },
  { min: '0.101', max: '1.000', label: '1kg' },
  { min: '1.001', max: '5.000', label: '5kg' },
  { min: '5.001', max: '10.000', label: '10kg' },
  { min: '10.001', max: '25.000', label: '25kg' },
];

/**
 * Lane pricing matrix. Columns = weight brackets above; values are
 * in MXN major units. The simplest shape that surfaces realistic
 * quotes: same-state ships cheapest, MX-N ↔ MX-C is the baseline,
 * cross-region (CDMX ↔ NL) is ~50% more expensive.
 */
const LANE_PRICES: ReadonlyArray<{
  fromZone: string;
  toZone: string;
  prices: readonly string[]; // one per bracket, MXN
  minCharge: string;
}> = [
  // CDMX local
  { fromZone: 'CDMX', toZone: 'CDMX', prices: ['80.00', '95.00', '145.00', '210.00', '380.00'], minCharge: '100.00' },
  // Guadalajara local
  { fromZone: 'JAL',  toZone: 'JAL',  prices: ['80.00', '95.00', '150.00', '225.00', '410.00'], minCharge: '100.00' },
  // Monterrey local
  { fromZone: 'NL',   toZone: 'NL',   prices: ['80.00', '95.00', '150.00', '225.00', '410.00'], minCharge: '100.00' },
  // CDMX ↔ GDL
  { fromZone: 'CDMX', toZone: 'JAL',  prices: ['115.00', '140.00', '220.00', '340.00', '620.00'], minCharge: '140.00' },
  { fromZone: 'JAL',  toZone: 'CDMX', prices: ['115.00', '140.00', '220.00', '340.00', '620.00'], minCharge: '140.00' },
  // CDMX ↔ MTY
  { fromZone: 'CDMX', toZone: 'NL',   prices: ['140.00', '170.00', '275.00', '420.00', '760.00'], minCharge: '160.00' },
  { fromZone: 'NL',   toZone: 'CDMX', prices: ['140.00', '170.00', '275.00', '420.00', '760.00'], minCharge: '160.00' },
  // GDL ↔ MTY
  { fromZone: 'JAL',  toZone: 'NL',   prices: ['130.00', '160.00', '260.00', '400.00', '720.00'], minCharge: '150.00' },
  { fromZone: 'NL',   toZone: 'JAL',  prices: ['130.00', '160.00', '260.00', '400.00', '720.00'], minCharge: '150.00' },
];

async function seedYadronInternalCarrier(): Promise<void> {
  // 1. Catalog row.
  const catalog = await prisma.carrierCatalog.upsert({
    where: { carrierCode: YADRON_INTERNAL_CARRIER_CODE },
    update: {
      displayName: 'Yadron Interno',
      countryCodes: { set: ['MX'] },
      capabilities: { set: ['QUOTE', 'PURCHASE_LABEL'] },
      active: true,
    },
    create: {
      carrierCode: YADRON_INTERNAL_CARRIER_CODE,
      displayName: 'Yadron Interno',
      countryCodes: ['MX'],
      capabilities: ['QUOTE', 'PURCHASE_LABEL'],
      active: true,
    },
  });

  // 2. Active rate card. Reconciled on (catalog, name) — there is
  // no natural unique key so we use findFirst + create/update.
  const existingCard = await prisma.carrierRateCard.findFirst({
    where: {
      carrierCatalogId: catalog.id,
      name: YADRON_INTERNAL_RATE_CARD_NAME,
    },
  });
  const card = existingCard
    ? await prisma.carrierRateCard.update({
        where: { id: existingCard.id },
        data: {
          currency: 'MXN',
          validFrom: YADRON_INTERNAL_VALID_FROM,
          validTo: null,
          active: true,
        },
      })
    : await prisma.carrierRateCard.create({
        data: {
          carrierCatalogId: catalog.id,
          name: YADRON_INTERNAL_RATE_CARD_NAME,
          currency: 'MXN',
          validFrom: YADRON_INTERNAL_VALID_FROM,
          validTo: null,
          active: true,
        },
      });

  // 3. Rate rows. Blow away the existing set so re-running the seed
  // does not accumulate duplicates when the matrix changes.
  await prisma.carrierRateRow.deleteMany({ where: { rateCardId: card.id } });

  const rows: Array<{
    rateCardId: string;
    fromCountry: string;
    fromZone: string;
    toCountry: string;
    toZone: string;
    weightMin: string;
    weightMax: string;
    price: string;
    minCharge: string;
  }> = [];
  for (const lane of LANE_PRICES) {
    for (let i = 0; i < WEIGHT_BRACKETS.length; i += 1) {
      const bracket = WEIGHT_BRACKETS[i];
      const price = lane.prices[i];
      if (bracket === undefined || price === undefined) continue;
      rows.push({
        rateCardId: card.id,
        fromCountry: 'MX',
        fromZone: lane.fromZone,
        toCountry: 'MX',
        toZone: lane.toZone,
        weightMin: bracket.min,
        weightMax: bracket.max,
        price,
        minCharge: lane.minCharge,
      });
    }
  }

  if (rows.length > 0) {
    await prisma.carrierRateRow.createMany({
      data: rows,
      skipDuplicates: false,
    });
  }
}

async function main(): Promise<void> {
  console.log('[seed] i18n catalog (locale, currency, country)…');
  await seedI18nCatalog();

  console.log('[seed] permission catalog…');
  await seedPermissions();

  console.log('[seed] system roles…');
  await seedSystemRoles();

  console.log('[seed] postal-code cache (MX)…');
  await seedPostalCodes();

  console.log('[seed] carriers — yadron-internal manual carrier…');
  await seedYadronInternalCarrier();

  console.log('[seed] done');
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => {
    void prisma.$disconnect();
  });
