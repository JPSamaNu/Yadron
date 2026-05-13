# Internationalization & Money

Rules for handling locales, translations, and monetary values in the Yadron platform.

## Locales

| Locale | Role | Status |
|---|---|---|
| `es-MX` | Primary | Active from Phase 0 |
| `en-US` | Secondary | Data-only addition (Phase 2+) |

- Adding a new locale is a **data-only change** — no code modifications required.
- Backend never speaks the user's language directly. Error codes are enums; the frontend i18n layer maps `error.code → localized message`.

## vue-i18n Configuration

- Library: **vue-i18n v9** with ICU MessageFormat support
- Message files: `apps/web/src/locales/<locale>.json`
- Composition API: use `useI18n()` in `<script setup>`
- ICU features used: plurals, select, number formatting
- ESLint rule `no-hardcoded-strings` fails on literal strings in Vue templates

### Message Format Examples

```json
{
  "shipments.count": "{count, plural, one {# envío} other {# envíos}}",
  "balance.amount": "{amount, number, ::currency/MXN}",
  "greeting": "Hola, {name}"
}
```

## Money Value Object

**Rule: Never use `number` (floating point) for monetary values.**

### Structure

```typescript
interface Money {
  amount: bigint;   // Minor units (centavos for MXN, cents for USD)
  currency: string; // ISO 4217 code (e.g., 'MXN', 'USD')
}
```

### Arithmetic Rules

1. **Addition/subtraction**: only between same-currency values. Mixed-currency throws unless an explicit FX record is provided.
2. **Multiplication**: `Money × integer` or `Money × bigint` for quantity scaling. Result stays in same currency.
3. **Division**: returns `{ quotient: Money, remainder: Money }` — never loses centavos.
4. **Comparison**: same-currency only. Use `Money.compare(a, b)`.
5. **No negative amounts** where business rules disallow (balance, label cost). Enforced at domain layer.
6. **Associativity**: `(a + b) + c === a + (b + c)` — guaranteed by bigint arithmetic.

### Serialization

| Context | Format |
|---|---|
| TypeScript runtime | `{ amount: bigint, currency: string }` |
| JSON over the wire | `{ amount: "12345", currency: "MXN" }` (string, not number) |
| PostgreSQL storage | `NUMERIC(18, 4)` column |
| Display to user | `Intl.NumberFormat` with locale and currency |

### Display Formatting

```typescript
// Always use Intl.NumberFormat for user-facing money
const formatter = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
});
// Input: Money { amount: 15099n, currency: 'MXN' }
// Convert: 15099 / 100 = 150.99
// Output: "$150.99" (or "MX$150.99" depending on context)
```

- Default currency: **MXN**
- Display conversion: divide `amount` by `10^minorUnitDigits` only at the presentation layer
- Never store the display string — always recompute from `Money`

### Foreign Exchange (FX)

- Exchange rates are **explicit events** with a timestamp — never implicit
- FX conversion produces a new `Money` in the target currency
- The original amount and the FX rate used are stored for audit
- Rate source and timestamp are recorded on every conversion

## Currency Registry

- `Currency` table holds ISO 4217 code, name, `minorUnitDigits` (2 for MXN/USD)
- Phase 1: only `MXN` populated
- Adding USD/EUR is a seed-data change, not a code change

## Per-Country Configuration

- `Country` table has a `taxProfileSchema: JSONB` column defining required fiscal fields per country
- Mexico: RFC, razón social, régimen fiscal, código postal fiscal
- Date/number formatting derived from locale, not hardcoded

## Rules Summary

1. **Never use `number` for money** — always `bigint` minor units
2. **Never do arithmetic on display strings** — always on `Money` objects
3. **Currency is always explicit** — no implicit "default" in calculations
4. **FX is an event, not a cast** — always auditable
5. **Intl.NumberFormat for display** — never manual string formatting
6. **es-MX is primary locale** — all UI strings must exist in es-MX before any other locale
7. **Backend is locale-agnostic** — returns codes/enums, frontend translates
