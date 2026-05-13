/**
 * Canonical permission catalog (task 9.1 / 3.8 seed).
 *
 * Design refs: §1.9, §2.4, §3.4.
 *
 * Every permission the platform understands is enumerated here. The seed
 * script in `prisma/seed.ts` inserts these rows into the `permission` table
 * on first boot; controllers reference the same constants through
 * `@RequirePermission(code)` so the compile-time name and the DB row stay
 * in lockstep.
 *
 * Naming: flat dotted strings in a stable namespace. Read design §2.4 for
 * the policy; the short version is: `<module>.<resource>.<action>`.
 *
 * Scope: `defaultDataScope` is the scope applied when a role grants the
 * permission without specifying its own. Task 9.2's resolver narrows
 * with any explicit override; it never widens.
 *
 * Dangerous: the admin UI renders an extra confirmation gate for every
 * permission with `isDangerous = true`.
 */

/**
 * Narrow enum mirror so this module does not depend on Prisma's generated
 * enum. The seed script imports the Prisma value directly; controllers
 * and the resolver can rely on this literal union instead.
 */
export type DataScope = 'OWN' | 'ACCOUNT' | 'SUBTREE' | 'GLOBAL';

/**
 * Permission catalog entry. `code` is the primary key in the DB; every
 * other field is metadata consumed by the seed script + admin UI.
 */
export interface PermissionCatalogEntry {
  readonly code: string;
  readonly label: string;
  readonly category: string;
  readonly defaultDataScope: DataScope;
  readonly isDangerous: boolean;
}

/**
 * The catalog itself. Keep entries grouped by category so the seed script
 * produces deterministic inserts and code review is straightforward.
 *
 * When adding a new permission:
 *   1. Add the entry here.
 *   2. Use `ErrorCodes.*` already established in `errors/error-codes.ts`
 *      for the denial path when relevant.
 *   3. The seed script is idempotent; re-running `pnpm prisma db seed`
 *      upserts any new entry without touching the existing rows.
 */
export const PERMISSION_CATALOG = [
  // ---- shipment ----------------------------------------------------------
  {
    code: 'shipment.quote.create',
    label: 'Cotizar envíos',
    category: 'shipment',
    defaultDataScope: 'OWN',
    isDangerous: false,
  },
  {
    code: 'shipment.label.purchase',
    label: 'Contratar guías',
    category: 'shipment',
    defaultDataScope: 'OWN',
    isDangerous: false,
  },
  {
    code: 'shipment.label.cancel',
    label: 'Cancelar guías',
    category: 'shipment',
    defaultDataScope: 'OWN',
    isDangerous: true,
  },
  {
    code: 'shipment.label.read',
    label: 'Ver guías',
    category: 'shipment',
    defaultDataScope: 'OWN',
    isDangerous: false,
  },
  {
    code: 'shipment.tracking.read',
    label: 'Ver seguimiento',
    category: 'shipment',
    defaultDataScope: 'OWN',
    isDangerous: false,
  },

  // ---- account hierarchy --------------------------------------------------
  {
    code: 'account.hierarchy.manage',
    label: 'Administrar sub-cuentas',
    category: 'account',
    defaultDataScope: 'SUBTREE',
    isDangerous: true,
  },
  {
    code: 'account.settings.edit',
    label: 'Editar configuración de cuenta',
    category: 'account',
    defaultDataScope: 'ACCOUNT',
    isDangerous: false,
  },

  // ---- addresses (address book) ------------------------------------------
  {
    code: 'address.read',
    label: 'Ver direcciones',
    category: 'address',
    defaultDataScope: 'ACCOUNT',
    isDangerous: false,
  },
  {
    code: 'address.create',
    label: 'Crear direcciones',
    category: 'address',
    defaultDataScope: 'ACCOUNT',
    isDangerous: false,
  },
  {
    code: 'address.update',
    label: 'Editar direcciones',
    category: 'address',
    defaultDataScope: 'ACCOUNT',
    isDangerous: false,
  },
  {
    code: 'address.delete',
    label: 'Eliminar direcciones',
    category: 'address',
    defaultDataScope: 'ACCOUNT',
    isDangerous: true,
  },

  // ---- users + roles ------------------------------------------------------
  {
    code: 'user.invite',
    label: 'Invitar usuarios',
    category: 'user',
    defaultDataScope: 'SUBTREE',
    isDangerous: false,
  },
  {
    code: 'user.disable',
    label: 'Deshabilitar usuarios',
    category: 'user',
    defaultDataScope: 'SUBTREE',
    isDangerous: true,
  },
  {
    code: 'user.group.manage',
    label: 'Administrar grupos de usuarios',
    category: 'user',
    defaultDataScope: 'ACCOUNT',
    isDangerous: false,
  },
  {
    code: 'backoffice.roles.edit',
    label: 'Administrar roles',
    category: 'backoffice',
    defaultDataScope: 'ACCOUNT',
    isDangerous: true,
  },
  {
    code: 'permission.override.edit',
    label: 'Editar overrides por usuario',
    category: 'backoffice',
    defaultDataScope: 'SUBTREE',
    isDangerous: true,
  },

  // ---- backoffice rates ---------------------------------------------------
  {
    code: 'backoffice.rates.read',
    label: 'Ver tarifas',
    category: 'backoffice',
    defaultDataScope: 'GLOBAL',
    isDangerous: false,
  },
  {
    code: 'backoffice.rates.edit',
    label: 'Editar tarifas',
    category: 'backoffice',
    defaultDataScope: 'GLOBAL',
    isDangerous: true,
  },
  {
    code: 'backoffice.rates.override.edit',
    label: 'Editar overrides de tarifa',
    category: 'backoffice',
    defaultDataScope: 'GLOBAL',
    isDangerous: true,
  },

  // ---- balance + payments ------------------------------------------------
  {
    code: 'balance.read',
    label: 'Ver saldo',
    category: 'billing',
    defaultDataScope: 'ACCOUNT',
    isDangerous: false,
  },
  {
    code: 'balance.topup',
    label: 'Recargar saldo',
    category: 'billing',
    defaultDataScope: 'ACCOUNT',
    isDangerous: false,
  },
  {
    code: 'balance.adjustment',
    label: 'Ajustes manuales de saldo',
    category: 'billing',
    defaultDataScope: 'GLOBAL',
    isDangerous: true,
  },

  // ---- CFDI / invoicing ---------------------------------------------------
  {
    code: 'cfdi.invoice.read',
    label: 'Ver CFDI',
    category: 'cfdi',
    defaultDataScope: 'ACCOUNT',
    isDangerous: false,
  },
  {
    code: 'cfdi.invoice.cancel',
    label: 'Cancelar CFDI',
    category: 'cfdi',
    defaultDataScope: 'ACCOUNT',
    isDangerous: true,
  },
  {
    code: 'tax_profile.edit',
    label: 'Editar datos fiscales',
    category: 'cfdi',
    defaultDataScope: 'ACCOUNT',
    isDangerous: true,
  },

  // ---- audit --------------------------------------------------------------
  {
    code: 'audit.log.read',
    label: 'Ver bitácora de auditoría',
    category: 'audit',
    defaultDataScope: 'SUBTREE',
    isDangerous: false,
  },

  // ---- reports ------------------------------------------------------------
  {
    code: 'reports.read',
    label: 'Ver reportes',
    category: 'reports',
    defaultDataScope: 'SUBTREE',
    isDangerous: false,
  },
  {
    code: 'reports.export',
    label: 'Exportar reportes',
    category: 'reports',
    defaultDataScope: 'SUBTREE',
    isDangerous: false,
  },
] as const satisfies readonly PermissionCatalogEntry[];

/** Union of every known permission code. Used by `@RequirePermission`. */
export type PermissionCode = (typeof PERMISSION_CATALOG)[number]['code'];

/**
 * System roles seeded at bootstrap (design §2.4). These are created with
 * `accountId = NULL` + `isSystem = true`; tenants can clone them via the
 * Roles UI (task 22.1).
 *
 * `owner` intentionally carries every permission — a tenant's owner is
 * trusted with full access to their tenant. `admin` excludes the
 * dangerous backoffice rate edits, which stay on `owner` only by default.
 */
export interface SystemRoleSeed {
  readonly code: string;
  readonly label: string;
  readonly permissions: readonly PermissionCode[];
}

const ALL_PERMISSION_CODES: readonly PermissionCode[] = PERMISSION_CATALOG.map(
  (p) => p.code,
);

export const SYSTEM_ROLES: readonly SystemRoleSeed[] = [
  {
    code: 'owner',
    label: 'Propietario',
    permissions: ALL_PERMISSION_CODES,
  },
  {
    code: 'admin',
    label: 'Administrador',
    permissions: ALL_PERMISSION_CODES.filter(
      (c) =>
        // Backoffice rate editing + platform-level balance adjustments stay
        // on `owner` only by default; tenants can grant them by creating a
        // derived role.
        c !== 'backoffice.rates.edit' &&
        c !== 'backoffice.rates.override.edit' &&
        c !== 'balance.adjustment',
    ),
  },
  {
    code: 'operator',
    label: 'Operador',
    permissions: [
      'shipment.quote.create',
      'shipment.label.purchase',
      'shipment.label.cancel',
      'shipment.label.read',
      'shipment.tracking.read',
      'address.read',
      'address.create',
      'address.update',
      'address.delete',
      'balance.read',
      'cfdi.invoice.read',
      'reports.read',
    ] satisfies readonly PermissionCode[],
  },
  {
    code: 'read_only',
    label: 'Solo lectura',
    permissions: [
      'shipment.label.read',
      'shipment.tracking.read',
      'address.read',
      'balance.read',
      'cfdi.invoice.read',
      'audit.log.read',
      'reports.read',
    ] satisfies readonly PermissionCode[],
  },
];

/** Country seed data for the Phase 1 market (MX). */
export interface CountrySeed {
  readonly code: string;
  readonly name: string;
  readonly defaultCurrencyCode: string;
  readonly defaultLocale: string;
  /** JSON Schema describing the fiscal profile required in this country. */
  readonly taxProfileSchema: Record<string, unknown>;
  readonly phonePrefix: string;
}

export const MX_COUNTRY: CountrySeed = {
  code: 'MX',
  name: 'Mexico',
  defaultCurrencyCode: 'MXN',
  defaultLocale: 'es-MX',
  phonePrefix: '+52',
  // Schema intentionally left loose at this phase — strict SAT-format
  // validation lands with task 47.1 (tax profile CRUD). The fields
  // listed here are what requirement 3.2 names as required for MX.
  taxProfileSchema: {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    required: ['rfc', 'razonSocial', 'regimenFiscal', 'codigoPostal'],
    properties: {
      rfc: {
        type: 'string',
        description: 'Registro Federal de Contribuyentes — 12/13 chars.',
        minLength: 12,
        maxLength: 13,
      },
      razonSocial: {
        type: 'string',
        description: 'Razón social (legal name) as registered with SAT.',
        minLength: 1,
        maxLength: 255,
      },
      regimenFiscal: {
        type: 'string',
        description: 'SAT-catalog regimen code (e.g. 612, 626).',
        minLength: 3,
        maxLength: 3,
      },
      codigoPostal: {
        type: 'string',
        description: 'Postal code of the fiscal address (5 digits).',
        minLength: 5,
        maxLength: 5,
      },
    },
    additionalProperties: false,
  },
};

/** Currency seed data. */
export interface CurrencySeed {
  readonly code: string;
  readonly name: string;
  readonly symbol: string;
  readonly minorUnitsScale: number;
}

export const MXN_CURRENCY: CurrencySeed = {
  code: 'MXN',
  name: 'Peso mexicano',
  symbol: '$',
  minorUnitsScale: 2,
};

/** Locale seed data. */
export interface LocaleSeed {
  readonly code: string;
  readonly label: string;
  readonly fallback: string | null;
}

export const ES_MX_LOCALE: LocaleSeed = {
  code: 'es-MX',
  label: 'Español (México)',
  fallback: null,
};
