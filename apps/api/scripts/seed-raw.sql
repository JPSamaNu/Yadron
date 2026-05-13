-- Raw-SQL fallback seed (idempotent).
--
-- Mirrors `prisma/seed.ts` but bypasses Prisma entirely so we can boot
-- the dev database from `psql` while Prisma's Windows URL parser is
-- misbehaving. Re-runnable — every statement is a conflict-tolerant
-- upsert.
--
-- Sections:
--   1. i18n catalog (locale, currency, country) — requirement 27.4.
--   2. Permission catalog — requirement 5.1/5.2.
--   3. System roles + role_permission reconciliation — design §2.4.
--
-- Schema mapping notes:
--   * Prisma model `RolePermission` → table `role_permission`.
--   * `data_scope` is a Postgres enum named `DataScope`.
--   * `role.code` is unique only when `account_id IS NULL` (partial
--     index `role_system_code_key`) — we SELECT-then-INSERT for roles.

BEGIN;

-- Need gen_random_uuid() from pgcrypto (no-op if already installed).
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ---------------------------------------------------------------------
-- 1. i18n catalog
-- ---------------------------------------------------------------------

INSERT INTO locale (code, label, fallback, is_active, created_at, updated_at)
VALUES ('es-MX', 'Español (México)', NULL, true, now(), now())
ON CONFLICT (code) DO UPDATE SET
  label = EXCLUDED.label,
  fallback = EXCLUDED.fallback,
  is_active = true,
  updated_at = now();

INSERT INTO currency (code, name, symbol, minor_units_scale, is_active, created_at, updated_at)
VALUES ('MXN', 'Peso mexicano', '$', 2, true, now(), now())
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  symbol = EXCLUDED.symbol,
  minor_units_scale = EXCLUDED.minor_units_scale,
  is_active = true,
  updated_at = now();

INSERT INTO country (
  code, name, default_currency_code, default_locale, tax_profile_schema,
  phone_prefix, is_active, created_at, updated_at
)
VALUES (
  'MX',
  'Mexico',
  'MXN',
  'es-MX',
  '{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object","required":["rfc","razonSocial","regimenFiscal","codigoPostal"],"properties":{"rfc":{"type":"string","description":"Registro Federal de Contribuyentes — 12/13 chars.","minLength":12,"maxLength":13},"razonSocial":{"type":"string","description":"Razón social (legal name) as registered with SAT.","minLength":1,"maxLength":255},"regimenFiscal":{"type":"string","description":"SAT-catalog regimen code (e.g. 612, 626).","minLength":3,"maxLength":3},"codigoPostal":{"type":"string","description":"Postal code of the fiscal address (5 digits).","minLength":5,"maxLength":5}},"additionalProperties":false}'::jsonb,
  '+52',
  true,
  now(),
  now()
)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  default_currency_code = EXCLUDED.default_currency_code,
  default_locale = EXCLUDED.default_locale,
  tax_profile_schema = EXCLUDED.tax_profile_schema,
  phone_prefix = EXCLUDED.phone_prefix,
  is_active = true,
  updated_at = now();

-- ---------------------------------------------------------------------
-- 2. Permission catalog
-- ---------------------------------------------------------------------

INSERT INTO permission (code, label, category, default_data_scope, is_dangerous, created_at, updated_at) VALUES
  -- shipment
  ('shipment.quote.create',       'Cotizar envíos',                'shipment',   'OWN',     false, now(), now()),
  ('shipment.label.purchase',     'Contratar guías',               'shipment',   'OWN',     false, now(), now()),
  ('shipment.label.cancel',       'Cancelar guías',                'shipment',   'OWN',     true,  now(), now()),
  ('shipment.label.read',         'Ver guías',                     'shipment',   'OWN',     false, now(), now()),
  ('shipment.tracking.read',      'Ver seguimiento',               'shipment',   'OWN',     false, now(), now()),
  -- account hierarchy
  ('account.hierarchy.manage',    'Administrar sub-cuentas',       'account',    'SUBTREE', true,  now(), now()),
  ('account.settings.edit',       'Editar configuración de cuenta','account',    'ACCOUNT', false, now(), now()),
  -- addresses (address book)
  ('address.read',                'Ver direcciones',               'address',    'ACCOUNT', false, now(), now()),
  ('address.create',              'Crear direcciones',             'address',    'ACCOUNT', false, now(), now()),
  ('address.update',              'Editar direcciones',            'address',    'ACCOUNT', false, now(), now()),
  ('address.delete',              'Eliminar direcciones',          'address',    'ACCOUNT', true,  now(), now()),
  -- users + roles
  ('user.invite',                 'Invitar usuarios',              'user',       'SUBTREE', false, now(), now()),
  ('user.disable',                'Deshabilitar usuarios',         'user',       'SUBTREE', true,  now(), now()),
  ('user.group.manage',           'Administrar grupos de usuarios','user',       'ACCOUNT', false, now(), now()),
  ('backoffice.roles.edit',       'Administrar roles',             'backoffice', 'ACCOUNT', true,  now(), now()),
  ('permission.override.edit',    'Editar overrides por usuario',  'backoffice', 'SUBTREE', true,  now(), now()),
  -- backoffice rates
  ('backoffice.rates.read',           'Ver tarifas',               'backoffice', 'GLOBAL',  false, now(), now()),
  ('backoffice.rates.edit',           'Editar tarifas',            'backoffice', 'GLOBAL',  true,  now(), now()),
  ('backoffice.rates.override.edit',  'Editar overrides de tarifa','backoffice', 'GLOBAL',  true,  now(), now()),
  -- balance + payments
  ('balance.read',                'Ver saldo',                     'billing',    'ACCOUNT', false, now(), now()),
  ('balance.topup',               'Recargar saldo',                'billing',    'ACCOUNT', false, now(), now()),
  ('balance.adjustment',          'Ajustes manuales de saldo',     'billing',    'GLOBAL',  true,  now(), now()),
  -- CFDI
  ('cfdi.invoice.read',           'Ver CFDI',                      'cfdi',       'ACCOUNT', false, now(), now()),
  ('cfdi.invoice.cancel',         'Cancelar CFDI',                 'cfdi',       'ACCOUNT', true,  now(), now()),
  ('tax_profile.edit',            'Editar datos fiscales',         'cfdi',       'ACCOUNT', true,  now(), now()),
  -- audit
  ('audit.log.read',              'Ver bitácora de auditoría',     'audit',      'SUBTREE', false, now(), now()),
  -- reports
  ('reports.read',                'Ver reportes',                  'reports',    'SUBTREE', false, now(), now()),
  ('reports.export',              'Exportar reportes',             'reports',    'SUBTREE', false, now(), now())
ON CONFLICT (code) DO UPDATE SET
  label = EXCLUDED.label,
  category = EXCLUDED.category,
  default_data_scope = EXCLUDED.default_data_scope,
  is_dangerous = EXCLUDED.is_dangerous,
  updated_at = now();

COMMIT;

-- ---------------------------------------------------------------------
-- 3. System roles + role_permission reconciliation
--
-- Run in a second transaction so we can reference the newly-upserted
-- permission rows when building the RolePermission set.
-- ---------------------------------------------------------------------

BEGIN;

-- Helper: upsert-or-reuse a system role by (code, account_id IS NULL,
-- is_system = true). Returns its id into a temp table so the
-- role_permission rebuild can reference it.
CREATE TEMP TABLE _system_role (code TEXT PRIMARY KEY, id UUID NOT NULL)
  ON COMMIT DROP;

-- owner
DO $$
DECLARE v_id UUID;
BEGIN
  SELECT id INTO v_id FROM role WHERE code = 'owner' AND account_id IS NULL AND is_system = true LIMIT 1;
  IF v_id IS NULL THEN
    v_id := gen_random_uuid();
    INSERT INTO role (id, code, label, is_system, account_id, created_at, updated_at)
    VALUES (v_id, 'owner', 'Propietario', true, NULL, now(), now());
  ELSE
    UPDATE role SET label = 'Propietario', updated_at = now() WHERE id = v_id;
  END IF;
  INSERT INTO _system_role(code, id) VALUES ('owner', v_id);
END$$;

-- admin
DO $$
DECLARE v_id UUID;
BEGIN
  SELECT id INTO v_id FROM role WHERE code = 'admin' AND account_id IS NULL AND is_system = true LIMIT 1;
  IF v_id IS NULL THEN
    v_id := gen_random_uuid();
    INSERT INTO role (id, code, label, is_system, account_id, created_at, updated_at)
    VALUES (v_id, 'admin', 'Administrador', true, NULL, now(), now());
  ELSE
    UPDATE role SET label = 'Administrador', updated_at = now() WHERE id = v_id;
  END IF;
  INSERT INTO _system_role(code, id) VALUES ('admin', v_id);
END$$;

-- operator
DO $$
DECLARE v_id UUID;
BEGIN
  SELECT id INTO v_id FROM role WHERE code = 'operator' AND account_id IS NULL AND is_system = true LIMIT 1;
  IF v_id IS NULL THEN
    v_id := gen_random_uuid();
    INSERT INTO role (id, code, label, is_system, account_id, created_at, updated_at)
    VALUES (v_id, 'operator', 'Operador', true, NULL, now(), now());
  ELSE
    UPDATE role SET label = 'Operador', updated_at = now() WHERE id = v_id;
  END IF;
  INSERT INTO _system_role(code, id) VALUES ('operator', v_id);
END$$;

-- read_only
DO $$
DECLARE v_id UUID;
BEGIN
  SELECT id INTO v_id FROM role WHERE code = 'read_only' AND account_id IS NULL AND is_system = true LIMIT 1;
  IF v_id IS NULL THEN
    v_id := gen_random_uuid();
    INSERT INTO role (id, code, label, is_system, account_id, created_at, updated_at)
    VALUES (v_id, 'read_only', 'Solo lectura', true, NULL, now(), now());
  ELSE
    UPDATE role SET label = 'Solo lectura', updated_at = now() WHERE id = v_id;
  END IF;
  INSERT INTO _system_role(code, id) VALUES ('read_only', v_id);
END$$;

-- Build authoritative role->permission mappings. Everything declared is
-- kept; everything current-but-not-declared is dropped, matching the
-- `SystemRoleSeed` reconciliation logic in seed.ts.
CREATE TEMP TABLE _desired_role_permission (role_code TEXT NOT NULL, permission_code TEXT NOT NULL, PRIMARY KEY (role_code, permission_code))
  ON COMMIT DROP;

-- owner: every permission
INSERT INTO _desired_role_permission (role_code, permission_code)
SELECT 'owner', code FROM permission;

-- admin: all minus the three dangerous-platform ones
INSERT INTO _desired_role_permission (role_code, permission_code)
SELECT 'admin', code FROM permission
WHERE code NOT IN ('backoffice.rates.edit', 'backoffice.rates.override.edit', 'balance.adjustment');

-- operator
INSERT INTO _desired_role_permission (role_code, permission_code) VALUES
  ('operator', 'shipment.quote.create'),
  ('operator', 'shipment.label.purchase'),
  ('operator', 'shipment.label.cancel'),
  ('operator', 'shipment.label.read'),
  ('operator', 'shipment.tracking.read'),
  ('operator', 'address.read'),
  ('operator', 'address.create'),
  ('operator', 'address.update'),
  ('operator', 'address.delete'),
  ('operator', 'balance.read'),
  ('operator', 'cfdi.invoice.read'),
  ('operator', 'reports.read');

-- read_only
INSERT INTO _desired_role_permission (role_code, permission_code) VALUES
  ('read_only', 'shipment.label.read'),
  ('read_only', 'shipment.tracking.read'),
  ('read_only', 'address.read'),
  ('read_only', 'balance.read'),
  ('read_only', 'cfdi.invoice.read'),
  ('read_only', 'audit.log.read'),
  ('read_only', 'reports.read');

-- Insert missing rows.
INSERT INTO role_permission (role_id, permission_code)
SELECT sr.id, d.permission_code
FROM _desired_role_permission d
JOIN _system_role sr ON sr.code = d.role_code
LEFT JOIN role_permission rp ON rp.role_id = sr.id AND rp.permission_code = d.permission_code
WHERE rp.role_id IS NULL;

-- Remove stale rows: anything current-but-not-declared.
DELETE FROM role_permission rp
USING _system_role sr
WHERE rp.role_id = sr.id
  AND NOT EXISTS (
    SELECT 1
    FROM _desired_role_permission d
    WHERE d.role_code = sr.code AND d.permission_code = rp.permission_code
  );

COMMIT;

-- Quick summary for visual verification.
SELECT 'locales' AS kind, count(*)::text AS n FROM locale
UNION ALL SELECT 'currencies', count(*)::text FROM currency
UNION ALL SELECT 'countries', count(*)::text FROM country
UNION ALL SELECT 'permissions', count(*)::text FROM permission
UNION ALL SELECT 'system_roles', count(*)::text FROM role WHERE account_id IS NULL AND is_system
UNION ALL SELECT 'role_permissions', count(*)::text FROM role_permission
ORDER BY 1;


-- ---------------------------------------------------------------------
-- 4. Postal-code seed (Mexican cache for task 17.2)
--
-- Small representative dataset (10 codes). Requirement 6.2 — a valid
-- 5-digit code auto-populates city/state; requirement 6.3 — a code
-- not in this table is flagged `needsManualReview` at the service
-- layer. The full sepomex dataset lands with the geocoding
-- provider in Phase 3.
-- ---------------------------------------------------------------------

BEGIN;

INSERT INTO postal_code (code, country_code, colonia, municipality, state, created_at) VALUES
  ('01000', 'MX', 'San Ángel',               'Álvaro Obregón',          'CDMX',  now()),
  ('03100', 'MX', 'Del Valle Centro',        'Benito Juárez',           'CDMX',  now()),
  ('06600', 'MX', 'Juárez',                  'Cuauhtémoc',              'CDMX',  now()),
  ('11550', 'MX', 'Polanco V Sección',       'Miguel Hidalgo',          'CDMX',  now()),
  ('44100', 'MX', 'Americana',               'Guadalajara',             'JAL',   now()),
  ('45010', 'MX', 'Ciudad Granja',           'Zapopan',                 'JAL',   now()),
  ('64000', 'MX', 'Centro',                  'Monterrey',               'NL',    now()),
  ('66240', 'MX', 'Del Valle',               'San Pedro Garza García',  'NL',    now()),
  ('37700', 'MX', 'Centro',                  'San Miguel de Allende',   'GTO',   now()),
  ('77500', 'MX', 'Supermanzana 22 Centro',  'Benito Juárez',           'QROO',  now())
ON CONFLICT (code, colonia, country_code) DO UPDATE SET
  municipality = EXCLUDED.municipality,
  state        = EXCLUDED.state;

COMMIT;
