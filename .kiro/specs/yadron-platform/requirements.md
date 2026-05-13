# Requirements Document

## Introduction

### Purpose

This document specifies the requirements for **Yadron**, a multi-carrier shipping platform for Mexico designed for international scale. It is derived from and must remain consistent with the authoritative design document located at `.kiro/specs/yadron-platform/design.md`. Where this document and the design document disagree, the design document is authoritative and this file is updated to match.

Yadron provides an end-user-facing shipping application (quoting, label purchase, tracking, prepaid balance, CFDI invoicing) and a backoffice (carrier rate cards, margin policies, per-user/group/account overrides, reports, audit). It is built and maintained by a solo developer in permanent collaboration with an AI coding agent; therefore, every requirement is written to be testable, traceable, and low-ambiguity so that an AI agent can plan and implement features by loading a minimal context slice.

### Scope Summary

The platform covers:

1. **End-user module** — registration, authentication, account management, multi-carrier quoting, label purchase, shipment tracking, prepaid balance top-up, flexible CFDI invoicing, tax data management, dashboard, and reports.
2. **Account hierarchy** — unbounded tree of accounts (PostgreSQL `ltree`), sub-users, tax-data inheritance with `SHARE_DOWN` / `ISOLATE` policies, invoice frequency per account with inheritance.
3. **Backoffice** — carrier catalog, rate cards with validity windows, margin policies, per-user/group/account overrides, credit vs prepaid modality, reports, audit trail.
4. **Integrations** — pluggable carrier adapter abstraction (API-based and manual-rate carriers alike), Shopify (Phase 7), CFDI PAC (Finkok primary, SW Sapien fallback), payment gateways (Stripe for cards, Mercado Pago for OXXO / SPEI).
5. **Permission system** — permission-based source of truth with roles as presets; explicit resolution order `USER DENY > USER ALLOW > ROLE UNION > DEFAULT DENY`; data scopes `OWN` / `ACCOUNT` / `SUBTREE` / `GLOBAL`; `permVersion`-based cache/JWT invalidation; frontend and backend enforcement.
6. **Security** — refresh token rotation, short-lived JWT, Argon2id password hashing, rate limiting, input validation, audit trail on critical actions, OWASP Top 10 coverage, PII/fiscal data residency in Mexico-adjacent region, CSRF double-submit protection on mutating endpoints.
7. **Internationalization & multi-currency** — `es-MX` + `MXN` at Phase 1; country / currency / locale tables and money type designed for additive expansion.
8. **Design system and UX** — key screens (onboarding, quoting, dashboard, label purchase confirmation, tracking, backoffice rates), <5 s quoting fanout, ≤3-click label purchase from quote, token-only styling, WCAG AA accessibility.
9. **Kiro agent context architecture** — Steering, Skills, Powers, and Hooks configured for minimum-viable Phase-1 operation.

### Links

- Authoritative design: [`.kiro/specs/yadron-platform/design.md`](./design.md)
- Open questions and assumptions: design.md Section 0
- Technical decision log: design.md Section 1
- Data architecture: design.md Section 2
- System modules: design.md Section 3
- Folder structure and code conventions: design.md Sections 4–5
- Design system: design.md Section 6
- Development roadmap by phase: design.md Section 7
- Kiro agent context architecture: design.md Section 8

### How to Read This Document

- Requirements are numbered hierarchically (e.g., `3.1.2` = Requirement 3, User Story 1, Acceptance Criterion 2).
- Every acceptance criterion uses exactly one EARS pattern: **Ubiquitous** (`THE …`), **Event-driven** (`WHEN …`), **State-driven** (`WHILE …`), **Unwanted event** (`IF … THEN …`), **Optional feature** (`WHERE …`), or **Complex** (combinations in order `WHERE → WHILE → WHEN/IF → THE`).
- Every requirement block is tagged `[Phases: …]` to indicate the earliest phase in which the requirement must be satisfied. A phase tag `P1` implies the requirement also holds for all subsequent phases unless explicitly superseded.
- System names used in SHALL statements match the modules and services defined in the design document (e.g., `Auth_Service`, `Permission_Resolver`, `Quoting_Service`, `Carrier_Registry`, `CFDI_Service`, `Balance_Service`, `Payment_Service`, `Rate_Resolver`).

---

## Glossary

Canonical Mexican-Spanish domain terms used throughout this specification. Where an English equivalent is used in code or API, it is listed for reference.

- **Guía** — A shipping label / airway bill (AWB). In code: `Label`. A guía is the physical/printable artifact; the underlying record is `Shipment + Label`.
- **Paquetería** — A carrier / shipping company. In code: `Carrier`. Examples: FedEx, Estafeta, DHL, Redpack.
- **Tarifa** — A shipping rate. In code: `CarrierRateCard`, `CarrierRateRow`, `EffectiveRate`. The tarifa a client sees is the effective rate (`baseRate + margin`), never the raw carrier cost.
- **Sub-usuario** — A sub-user: a `User` belonging to a non-root `Account` in the hierarchy. Also referred to as "sub-cuenta" when the hierarchy level itself is the point of discussion.
- **Timbrado** — The act of issuing (stamping) a CFDI by calling the PAC. In code: `CFDI_Service.issueForShipment` / `issueConsolidated`.
- **CFDI** — *Comprobante Fiscal Digital por Internet*. The Mexican SAT-mandated digital tax invoice. In code: `CfdiInvoice`.
- **PAC** — *Proveedor Autorizado de Certificación*. A SAT-authorized CFDI stamping provider. Primary: Finkok. Fallback: SW Sapien. Abstracted behind `IPacAdapter`.
- **RFC** — *Registro Federal de Contribuyentes*. The Mexican taxpayer identifier. Required field in a Mexican `TaxProfile`.
- **Remitente** — The sender. In code: `Shipment.fromAddress`.
- **Destinatario** — The recipient. In code: `Shipment.toAddress`.
- **Zona** — A shipping zone (e.g., `MX-N`, `MX-C`). In code: `CarrierRateRow.fromZone` / `toZone`.
- **Cobertura** — Service coverage: the set of `(from_country, from_zone, to_country, to_zone)` combinations a carrier service supports.
- **Acuse** — The acknowledgement document returned by SAT upon CFDI stamping or cancellation.
- **Régimen fiscal** — Tax regime code from SAT catalog, a required field in a Mexican `TaxProfile`.
- **Uso CFDI** — Usage code for a CFDI (e.g., `G03 Gastos en general`). Required at issuance time.
- **Clave ProdServ** — SAT product/service code used on each `CfdiLine`.
- **Forma de pago** — Payment form code (e.g., `99 Por definir` for consolidated invoices).

### System Names (for EARS clauses)

- `Auth_Service`, `User_Service`, `Account_Service`, `Permission_Resolver`, `Permission_Guard`, `Tenant_Scoped_Repository`
- `Carrier_Registry`, `Carrier_Adapter`, `Api_Carrier_Adapter`, `Manual_Rate_Carrier_Adapter`
- `Quoting_Service`, `Rate_Resolver`, `Margin_Policy_Engine`
- `Shipment_Service`, `Label_Service`, `Tracking_Service`
- `Balance_Service`, `Payment_Service`, `Stripe_Gateway`, `Mercado_Pago_Gateway`, `Payment_Gateway_Webhook_Handler`
- `CFDI_Service`, `PAC_Adapter`, `Finkok_Adapter`, `SW_Sapien_Adapter`, `Tax_Profile_Resolver`
- `Report_Service`, `Audit_Logger`, `Outbox_Publisher`, `Outbox_Drainer`
- `Shopify_Integration_Service`
- `Dashboard_View`, `Backoffice_Rate_Management_UI`, `Admin_Roles_UI`, `Onboarding_UI`
- `I18n_Service`, `Money_Type`, `Country_Registry`, `Currency_Registry`
- `Kiro_Steering_Registry`, `Kiro_Skills_Registry`, `Kiro_Powers_Registry`, `Kiro_Hooks_Registry`

---

## Requirements

### Requirement 1: Authentication

**User Story:** As an end user, I want to register for and authenticate into Yadron securely, so that I can access my shipping data without exposing my credentials.

[Phases: P0]

#### Acceptance Criteria

1. WHEN a prospective user submits a valid registration form with email, password, display name, and country, THE Auth_Service SHALL create a new root `Account` and a `User` bound to that account and send an email verification message.
2. WHEN a user clicks the email verification link within its validity window, THE Auth_Service SHALL mark the user as verified and grant the default `owner` role for the account.
3. IF a registration request contains an email already present for the same root account, THEN THE Auth_Service SHALL reject the request with error code `AUTH_EMAIL_ALREADY_REGISTERED` and SHALL NOT create a new user.
4. WHEN a user submits valid credentials, THE Auth_Service SHALL issue an access JWT signed with Ed25519 having a 15-minute expiry and a rotated opaque refresh token having a 30-day expiry, both set as `HttpOnly`, `Secure`, `SameSite=Lax` cookies scoped to `/api`.
5. THE Auth_Service SHALL hash every stored password using Argon2id with parameters meeting OWASP 2023 recommendations.
6. WHEN a refresh token is presented, THE Auth_Service SHALL rotate it by marking the presented token as used, issuing a new refresh token from the same token family, and persisting the rotation to the `refresh_tokens` table.
7. IF a refresh token that has already been marked `used` is presented to the refresh endpoint, THEN THE Auth_Service SHALL revoke every token in that family and force reauthentication.
8. WHEN a user requests a password reset and provides a registered email, THE Auth_Service SHALL send a single-use reset token with a 60-minute expiry.
9. WHEN a password reset token is successfully used, THE Auth_Service SHALL revoke all refresh tokens for that user.
10. WHERE MFA is enabled for the user, THE Auth_Service SHALL require a valid TOTP code in addition to the password before issuing tokens. *(MFA scaffolded in P0; TOTP delivery P2+.)*
11. THE Auth_Service SHALL validate every `POST`, `PUT`, `PATCH`, and `DELETE` request with a double-submit CSRF token (`X-CSRF-Token` header echoing the `csrf` cookie value) and SHALL reject mismatches with error code `AUTH_CSRF_MISMATCH`.

---

### Requirement 2: Account Hierarchy

**User Story:** As an account owner, I want to create and manage a hierarchy of sub-accounts, so that I can model subsidiaries, departments, or resellers under one parent organization.

[Phases: P1]

#### Acceptance Criteria

1. THE Account_Service SHALL model account hierarchy using a PostgreSQL `ltree` `path` column plus a nullable `parent_account_id` foreign key.
2. THE Account_Service SHALL enforce that for every account, `depth = nlevel(path)` and that a non-root account's path equals its parent's path concatenated with its own id segment.
3. THE Account_Service SHALL allow arbitrary hierarchy depth at the data layer and SHALL NOT impose a hard numeric cap on `nlevel(path)`.
4. WHEN a user attempts to create a sub-account that would exceed the tenant's configured soft depth limit (default 6), THE Account_Service SHALL return a non-blocking warning with code `HIERARCHY_SOFT_DEPTH_WARNING` and SHALL still create the account unless the tenant has converted the soft limit to a hard limit.
5. WHEN an account is moved under a new parent within the same tenant, THE Account_Service SHALL execute the move in a single transaction, recomputing `path` for the moved node and every descendant using `subpath` operations.
6. IF a user attempts to move an account under one of its own descendants, THEN THE Account_Service SHALL reject the operation with error code `HIERARCHY_CYCLE_FORBIDDEN`.
7. IF a user attempts to move an account into a different tenant root, THEN THE Account_Service SHALL reject the operation with error code `HIERARCHY_CROSS_TENANT_MOVE_FORBIDDEN`.
8. THE Account_Service SHALL expose `ancestorsOf(accountId)` returning ancestors from self to root ordered by decreasing `nlevel(path)`.
9. THE Account_Service SHALL expose `subtreeOf(accountId)` returning every descendant including self using the `ltree @>` ancestor operator.
10. THE Account_Service SHALL persist per-account settings `taxDataSharingPolicy ∈ {SHARE_DOWN, ISOLATE}`, `billingModality ∈ {PREPAID, CREDIT}`, `creditLimit`, `defaultCurrencyCode`, `countryCode`, and `invoiceFrequency ∈ {PER_SHIPMENT, DAILY, WEEKLY, MONTHLY, OFF}`.
11. THE Account_Service SHALL enforce via database check constraint that every account's `path` begins with its `tenantRootId` segment.

---

### Requirement 3: Tax Profile Management and Inheritance

**User Story:** As an account owner, I want to manage my tax profile (RFC, razón social, régimen fiscal, código postal) and optionally let my sub-accounts inherit it, so that I can control who bills under which legal entity.

[Phases: P4]

#### Acceptance Criteria

1. THE Tax_Profile_Resolver SHALL validate every `TaxProfile.data` payload against the JSON Schema declared by the profile's `countryCode` in the `country.taxProfileSchema` column.
2. WHEN a Mexican (`MX`) tax profile is created or updated, THE Tax_Profile_Resolver SHALL require the fields `rfc`, `razonSocial`, `regimenFiscal`, and `codigoPostal`.
3. WHEN a CFDI is to be issued for a given `accountId`, THE Tax_Profile_Resolver SHALL resolve the applicable tax profile by walking the hierarchy from self upward and returning the first ancestor (including self) that has `taxDataSharingPolicy = 'SHARE_DOWN'` and a complete `TaxProfile` for the account's `countryCode`.
4. IF no ancestor in the walk satisfies the resolution conditions, THEN THE Tax_Profile_Resolver SHALL return error code `TAX_PROFILE_UNAVAILABLE` and THE CFDI_Service SHALL block the issuance.
5. WHEN a CFDI is issued, THE CFDI_Service SHALL snapshot the resolved `TaxProfile` into `CfdiInvoice.taxProfileSnapshot` and THE CFDI_Service SHALL treat every issued invoice as immutable with respect to that snapshot.
6. WHEN a user toggles `taxDataSharingPolicy` on an ancestor account, THE Account_Service SHALL affect only future CFDI issuances and SHALL NOT rewrite snapshots on already-issued invoices.
7. THE Tax_Profile_Resolver SHALL allow an account to keep multiple non-default archived tax profiles for historical CFDI audit purposes.

---

### Requirement 4: User Management and Sub-Users

**User Story:** As an account owner, I want to invite and manage sub-users within my account or sub-accounts, so that my team can operate the platform with scoped access.

[Phases: P1]

#### Acceptance Criteria

1. WHEN an authorized user invites a new sub-user by email to an `Account` within their subtree, THE User_Service SHALL create a pending invitation, send an invitation email with a single-use acceptance token, and SHALL NOT create the `User` row until the invitation is accepted.
2. WHEN an invited user accepts their invitation and sets a password, THE User_Service SHALL create the `User` bound to the invited `accountId` and assign any roles specified in the invitation.
3. WHEN an authorized user disables another user in their subtree, THE User_Service SHALL set `disabledAt` and SHALL cause any subsequent permission resolution for that user to return `DENY` with reason `USER_DISABLED`.
4. WHEN an authorized user re-enables a user, THE User_Service SHALL clear `disabledAt`, increment the user's `permVersion`, and invalidate all refresh tokens belonging to that user.
5. THE User_Service SHALL enforce email uniqueness within the tenant root of each `User`.
6. THE User_Service SHALL expose `UserGroup` CRUD scoped to an account, used as a rate-override target and bulk-permission grouping.

---

### Requirement 5: Permission System

**User Story:** As an administrator, I want a permission-based access control system where roles are convenience presets and per-user overrides are the escape hatch, so that I can grant least-privilege access without rigidity.

[Phases: P0]

#### Acceptance Criteria

1. THE Permission_Resolver SHALL treat the `Permission` table as the source of truth and SHALL treat roles as presets that reference permissions.
2. THE Permission_Resolver SHALL store every permission code as a flat dotted string in a stable namespace (examples: `shipment.quote.create`, `shipment.label.purchase`, `backoffice.rates.edit`, `audit.log.read`).
3. THE Permission_Resolver SHALL resolve the decision for a given `(userId, permissionCode, now)` in the following total order and return the first match:
   1. IF the `User` is disabled, THEN return `{ effect: DENY, reason: USER_DISABLED }`.
   2. IF a non-expired `UserPermission` row exists with `effect = DENY` for that code, THEN return `{ effect: DENY, reason: USER_OVERRIDE }`.
   3. IF a non-expired `UserPermission` row exists with `effect = ALLOW` for that code, THEN return `{ effect: ALLOW, scope: that row's scope, reason: USER_OVERRIDE }`.
   4. WHEN the union of `RolePermission` rows across all roles assigned to the user contains the code, THE Permission_Resolver SHALL return `{ effect: ALLOW, scope: widest granted scope capped by any USER_OVERRIDE narrowing, reason: ROLE }`.
   5. Default SHALL be `{ effect: DENY, reason: NO_GRANT }`.
4. THE Permission_Resolver SHALL be a pure function of its inputs plus database state at `now`, deterministic, and total (never `undefined`).
5. THE Permission_Resolver SHALL attach a `dataScope ∈ {OWN, ACCOUNT, SUBTREE, GLOBAL}` to every `ALLOW` decision.
6. WHEN any `RolePermission`, `UserPermission`, `UserRole`, or role membership change affects a user, THE Permission_Resolver SHALL increment that user's `permVersion` in the same transaction.
7. WHEN a request arrives carrying a JWT whose `permVersion` is less than the user's current `permVersion`, THE Auth_Service SHALL require the client to refresh the access token before completing the request.
8. THE Permission_Guard SHALL fail the NestJS application boot process if any `@Controller` route handler is missing a `@RequirePermission(code)` decorator.
9. THE Tenant_Scoped_Repository SHALL inject an `accountId IN (…)` filter on every tenant-scoped query using the resolved `dataScope`: `OWN` → caller's own account only, `ACCOUNT` → caller's containing account, `SUBTREE` → caller's account subtree ids, `GLOBAL` → no filter.
10. IF application code bypasses the `Tenant_Scoped_Repository` base class to access a tenant-scoped table directly, THEN the lint rule SHALL fail the build.
11. THE Permission_Resolver SHALL cache decisions in Redis under the key `perm:<userId>:v<permVersion>:<code>` with a TTL of at most one hour.

---

### Requirement 6: Address Book

**User Story:** As an end user, I want to save, reuse, and validate shipping addresses, so that I can quote and purchase labels quickly without retyping data.

[Phases: P1]

#### Acceptance Criteria

1. THE Address_Service SHALL allow an account to store an arbitrary number of named addresses scoped to the account.
2. WHEN a Mexican address is entered with a valid 5-digit postal code, THE Address_Service SHALL auto-populate city and state fields from the postal-code dataset.
3. IF a postal code is not found in the dataset, THEN THE Address_Service SHALL accept the address without auto-population and flag it `needsManualReview`.
4. THE Address_Service SHALL validate every address against the minimum shape required by `ICarrierAdapter.QuoteInput` (country, zip, state, city, street, contact name, contact phone).
5. WHERE the platform is configured with a geocoding provider, THE Address_Service SHALL attach latitude/longitude to each persisted address. *(Stub in P1; real provider P3.)*

---

### Requirement 7: Carrier Abstraction

**User Story:** As a platform maintainer, I want every carrier — API-based or manual-rate — to plug in through a uniform adapter contract, so that I can add carriers without touching core code.

[Phases: P1]

#### Acceptance Criteria

1. THE Carrier_Adapter interface SHALL expose the methods `quote`, `purchaseLabel`, `cancelLabel`, `fetchTracking`, and `parseWebhook`, plus the properties `carrierCode` and `capabilities`.
2. WHEN a `Carrier_Adapter` is registered with the `Carrier_Registry`, THE Carrier_Registry SHALL reject the registration with a fatal error if another adapter is already registered under the same `carrierCode`.
3. THE Api_Carrier_Adapter base class SHALL be used for carriers with real APIs and THE Manual_Rate_Carrier_Adapter base class SHALL be used for carriers without APIs.
4. THE Manual_Rate_Carrier_Adapter SHALL implement `quote` by reading the matching row from `carrier_rate_card` / `carrier_rate_row` and SHALL implement `purchaseLabel` by enqueueing the intent into `IManualLabelQueue` and returning a placeholder label with tracking number `MANUAL-<shipmentId>`.
5. THE Carrier_Adapter SHALL map every external SDK error into a `CarrierError` whose `code` is a member of `CarrierErrorCode` and SHALL NOT leak raw SDK exceptions to callers.
6. THE Carrier_Adapter.quote method SHALL return 0 or more `CarrierQuote` records on valid input and SHALL treat zero results as "no service on this lane" rather than an error.
7. THE Carrier_Adapter SHALL express every monetary amount as `{ amount: bigint, currency: ISO-4217 }` and SHALL NOT use floating-point numbers for money.
8. THE Carrier_Adapter.quote method SHALL guarantee `estimatedTransitDays.min ≤ estimatedTransitDays.max` for every returned quote.
9. WHEN adding a new carrier adapter, THE carrier-interface-compliance hook SHALL verify that only files under `modules/carriers/adapters/<carrierCode>/` are modified and two catalog rows (`carrier`, `carrier_service`) are inserted.

---

### Requirement 8: Multi-Carrier Quoting

**User Story:** As an end user, I want a single quoting screen to compare rates across all eligible carriers within 5 seconds, so that I can pick the best option in one glance.

[Phases: P1]

#### Acceptance Criteria

1. WHEN the Quoting_Service receives a `quote` request with valid `from`, `to`, `packages`, and `declaredValue`, THE Quoting_Service SHALL determine the set of eligible carriers using `carrierCatalog.findEligible(from.country, to.country)`.
2. THE Quoting_Service SHALL invoke `Carrier_Adapter.quote` on every eligible carrier in parallel.
3. THE Quoting_Service SHALL enforce a 5-second hard timeout per carrier and SHALL aggregate the successful responses using `Promise.allSettled`.
4. IF a carrier adapter fails or times out, THEN THE Quoting_Service SHALL log the failure and SHALL exclude that carrier's options from the response without failing the overall request.
5. WHEN the Quoting_Service aggregates carrier quotes, THE Quoting_Service SHALL apply `Rate_Resolver.resolveEffectiveRate` to every quote to produce `priceCharged` and SHALL persist the result as a `Quote` with `QuoteOption` rows.
6. THE Quoting_Service SHALL set every `Quote.expiresAt` to 15 minutes after creation.
7. WHEN a client requests purchase against a `QuoteOption` whose parent `Quote` has expired, THE Shipment_Service SHALL reject the purchase with error code `QUOTE_EXPIRED`.
8. THE Quoting_Service SHALL complete the overall multi-carrier quote response in under 5 seconds measured from request receipt to first byte of response, for the 95th percentile of requests with up to 6 eligible carriers.

---

### Requirement 9: Rate Resolution and Overrides

**User Story:** As a backoffice operator, I want rate overrides resolved deterministically from user-specific down to default, so that I can predict exactly what price any user sees.

[Phases: P1]

#### Acceptance Criteria

1. THE Rate_Resolver.resolveEffectiveRate method SHALL resolve the effective rate using the following total order and return the first match:
   1. Direct `UserRateOverride` active at `ctx.at` for the given `userId` and `carrierServiceId`.
   2. `GroupRateOverride` active at `ctx.at` for any `UserGroup` the user belongs to (most recent wins when multiple match).
   3. `AccountRateOverride` walking the `ltree` ancestors of `ctx.accountId` from nearest to root, returning the first ancestor with an active override.
   4. The tenant's default `MarginPolicy` applied to the `CarrierRateCard` base rate.
2. THE Rate_Resolver SHALL be deterministic: identical inputs with identical database state and `now` SHALL produce identical `EffectiveRate` outputs.
3. THE Rate_Resolver SHALL guarantee `EffectiveRate.finalPrice.amount > 0` for every resolved rate.
4. THE Rate_Resolver SHALL guarantee `EffectiveRate.finalPrice = EffectiveRate.baseRate + EffectiveRate.marginAmount` in a single currency.
5. WHERE a `MarginPolicy` has `percent ≥ 0` and `flatAmount ≥ 0`, THE Rate_Resolver SHALL return a `marginAmount ≥ 0` and therefore `finalPrice ≥ baseRate`.
6. THE Rate_Resolver SHALL walk ancestors in strictly decreasing `nlevel(path)` order and SHALL NOT revisit an ancestor.
7. WHEN a `CarrierRateCard`, `MarginPolicy`, `UserRateOverride`, `GroupRateOverride`, or `AccountRateOverride` is edited, THE Rate_Resolver SHALL invalidate cached resolution keys for affected users on the next request.
8. THE Rate_Resolver SHALL use `Money_Type` (`bigint` minor units + ISO-4217 currency) for all rate arithmetic and SHALL reject operations that would mix currencies.

---

### Requirement 10: Shipment Lifecycle and Label Purchase

**User Story:** As an end user, I want to purchase a shipping label from a selected quote option in no more than three clicks, so that I can dispatch shipments quickly and reliably.

[Phases: P1 scaffold, P2 live with FedEx, P3 with real money]

#### Acceptance Criteria

1. THE Shipment_Service SHALL model shipment state with the finite-state machine `DRAFT → QUOTED → PURCHASED → IN_TRANSIT → DELIVERED`, plus terminal transitions `EXCEPTION` and `CANCELLED`.
2. WHEN a user confirms label purchase for a `QuoteOption`, THE Shipment_Service SHALL execute the following operations inside a single database transaction: (a) lock and validate the `QuoteOption` has not expired and has not been materialized, (b) call `Balance_Service.debitInTx` with `idempotencyKey = "label-<quoteOptionId>"`, (c) insert the `Shipment` row, (d) set `QuoteOption.materializedShipmentId`, (e) insert an `OutboxEvent` with topic `shipment.requested_label`, (f) insert an audit log entry with action `shipment.label.purchase`.
3. IF the transaction in AC10.2 fails at any step, THEN THE Shipment_Service SHALL roll back the entire transaction and SHALL NOT debit the balance.
4. WHEN the `shipment.requested_label` outbox event is drained, THE Outbox_Drainer SHALL invoke the resolved `Carrier_Adapter.purchaseLabel` and SHALL persist the returned tracking number, carrier reference, and label storage key onto the `Shipment` and `Label` rows.
5. IF `Carrier_Adapter.purchaseLabel` fails permanently, THEN THE Shipment_Service SHALL execute the compensating transaction: refund the debited amount via `Balance_Service.credit` with the same `idempotencyKey` prefix, set the shipment status to `EXCEPTION`, and notify the caller asynchronously.
6. THE Shipment_Service SHALL expose `cancel(shipmentId)` which SHALL invoke the carrier's `cancelLabel` if supported and SHALL transition the shipment to `CANCELLED`.
7. THE Shipment_Service SHALL enforce that the label purchase flow from quote selection to confirmation takes no more than three user-initiated clicks on the primary path.

---

### Requirement 11: Shipment Tracking

**User Story:** As an end user, I want live tracking updates for my shipments without having to refresh the page, so that I can react to exceptions in real time.

[Phases: P2]

#### Acceptance Criteria

1. THE Tracking_Service SHALL record every `TrackingEvent` with both `occurredAt` (carrier-reported) and `receivedAt` (when Yadron ingested it).
2. WHERE a carrier supports webhooks, THE Tracking_Service SHALL ingest tracking updates via the carrier's webhook handler and SHALL NOT poll that carrier.
3. WHERE a carrier does not support webhooks, THE Tracking_Service SHALL poll the carrier at a configured interval using a BullMQ job.
4. WHEN a new `TrackingEvent` is persisted, THE Tracking_Service SHALL emit an `OutboxEvent` of topic `tracking.updated` that the WebSocket gateway SHALL deliver to every subscribed client for that shipment's account.
5. WHERE a client's browser does not support WebSocket, THE frontend SHALL fall back to polling the tracking endpoint every 30 seconds.
6. THE Tracking_Service SHALL normalize carrier raw statuses into a canonical `TrackingStatus` enum and SHALL retain the original string in `carrierRawStatus` for debugging.

---

### Requirement 12: Balance Service and Billing Modality

**User Story:** As a backoffice operator, I want account balances enforced differently for prepaid versus credit customers, so that I can support both payment models without customizing business rules per tenant.

[Phases: P3]

#### Acceptance Criteria

1. THE Balance_Service SHALL maintain exactly one `Balance` row per account with an optimistic concurrency `version` column.
2. WHEN `Balance_Service.debit` is called with an `idempotencyKey`, THE Balance_Service SHALL insert a `BalanceMovement` with that key and SHALL reject duplicate keys with error code `BALANCE_DUPLICATE_IDEMPOTENCY_KEY` without re-debiting.
3. WHEN `Balance_Service.debit` is invoked for an account with `billingModality = 'PREPAID'`, IF `balance.amount - debit.amount < 0`, THEN THE Balance_Service SHALL reject the debit with error code `BALANCE_INSUFFICIENT_PREPAID`.
4. WHEN `Balance_Service.debit` is invoked for an account with `billingModality = 'CREDIT'`, IF `balance.amount - debit.amount < -account.creditLimit`, THEN THE Balance_Service SHALL reject the debit with error code `BALANCE_CREDIT_LIMIT_EXCEEDED`.
5. THE Balance_Service SHALL persist `balanceAfter` on every `BalanceMovement` for audit traceability.
6. THE Balance_Service SHALL write every balance movement to the `audit_log` with action `balance.<kind>`.
7. THE Balance_Service SHALL be invoked only inside a database transaction for writes, via `debitInTx(tx, …)` / `creditInTx(tx, …)` to preserve atomicity with the caller's state change.

---

### Requirement 13: Payments and Top-Up

**User Story:** As an end user, I want to top up my prepaid balance by card, OXXO, or SPEI, so that I can purchase labels in my preferred payment rail.

[Phases: P3]

#### Acceptance Criteria

1. THE Payment_Service SHALL expose a uniform `IPaymentGateway` abstraction implemented by `Stripe_Gateway` (cards, international) and `Mercado_Pago_Gateway` (OXXO, SPEI, cash vouchers).
2. WHEN a user initiates a top-up, THE Payment_Service SHALL route the intent creation to the gateway matching the selected method and return a gateway-provided client token.
3. THE Payment_Gateway_Webhook_Handler SHALL validate every incoming webhook signature using the gateway's signing secret and SHALL reject invalid signatures with HTTP 400.
4. WHEN a `payment.succeeded` event is received and has not been processed before (de-duplicated by `gatewayReference`), THE Payment_Gateway_Webhook_Handler SHALL emit an outbox event that credits the balance with `kind = 'TOP_UP'` and `idempotencyKey = "payment-<paymentId>"`.
5. THE Payment_Service SHALL guarantee the invariant that for every `Payment` with `status = 'SUCCEEDED'` there is exactly one `BalanceMovement` with `kind = 'TOP_UP'` and `relatedId = payment.id`.
6. THE Payment_Service SHALL NOT store raw card numbers (PAN). All card data collection SHALL use Stripe Elements or Mercado Pago Checkout iframes.

---

### Requirement 14: CFDI Invoicing

**User Story:** As a Mexican business customer, I want Yadron to issue CFDI invoices per-shipment or consolidated daily, weekly, or monthly, so that I meet SAT fiscal requirements without manual work.

[Phases: P4]

#### Acceptance Criteria

1. THE CFDI_Service SHALL support invoice frequencies `PER_SHIPMENT`, `DAILY`, `WEEKLY`, `MONTHLY`, and `OFF`, configured per account with inheritance from ancestors where unset.
2. WHEN an account's `invoiceFrequency = 'PER_SHIPMENT'` and a shipment transitions from `PURCHASED` to the post-purchase stable state, THE CFDI_Service SHALL schedule a per-shipment CFDI issuance asynchronously.
3. WHEN an account's `invoiceFrequency ∈ {DAILY, WEEKLY, MONTHLY}`, THE CFDI_Service SHALL generate one consolidated CFDI per period containing one `CfdiLine` per shipment purchased in that period, with `usoCfdi = 'G03'` and `formaPago = '99'`.
4. THE CFDI_Service SHALL use the `PAC_Adapter` bound to `Finkok_Adapter` as primary and `SW_Sapien_Adapter` as fallback.
5. IF the primary `PAC_Adapter` fails with a retryable error or rate-limits the request, THEN THE CFDI_Service SHALL attempt the same issuance against the fallback adapter within the same job.
6. WHEN a CFDI is successfully stamped, THE CFDI_Service SHALL persist the returned `pacReference`, upload the XML and PDF to object storage, and update `CfdiInvoice.status` to `ISSUED`.
7. IF both PAC adapters fail permanently for an issuance, THEN THE CFDI_Service SHALL transition `CfdiInvoice.status` to `FAILED` with a `failureCode` and alert the operator.
8. WHEN a CFDI is cancelled via SAT's cancellation flow, THE CFDI_Service SHALL transition `CfdiInvoice.status` to `CANCELLED` and persist the cancellation `acuse`.
9. WHERE a consolidated CFDI spans shipments from multiple accounts in an `ISOLATE` subtree, THE CFDI_Service SHALL issue separate consolidated invoices — one per account whose `TaxProfile` was resolved as owner.
10. IF the `Tax_Profile_Resolver` returns `TAX_PROFILE_UNAVAILABLE` for a scheduled issuance, THEN THE CFDI_Service SHALL mark the invoice `PENDING` and re-attempt up to a configured retry limit before transitioning to `FAILED`.

---

### Requirement 15: Backoffice — Carrier Rate Cards and Margin Policies

**User Story:** As a backoffice operator, I want to manage carrier rate cards with validity windows, margin policies, and per-user/group/account overrides inline, so that I can price accurately without leaving the grid.

[Phases: P1]

#### Acceptance Criteria

1. THE Backoffice_Rate_Management_UI SHALL allow the creation and editing of `CarrierRateCard` with `name`, `carrierServiceId`, `validityRange` (`tstzrange`), `currencyCode`, and `isActive`.
2. THE Backoffice_Rate_Management_UI SHALL allow bulk import of `CarrierRateRow` via CSV with columns `fromZone`, `toZone`, `weightFromKg`, `weightToKg`, `baseRate`, `currency`.
3. WHEN two `CarrierRateCard` rows for the same `carrierServiceId` have overlapping `validityRange`, THE Backoffice_Rate_Management_UI SHALL surface a warning and require explicit operator confirmation before saving.
4. THE Backoffice_Rate_Management_UI SHALL expose inline cell editing (double-click to edit, Enter to save, Escape to cancel) on `CarrierRateRow` without opening a modal.
5. WHEN any rate-card or override row is created, edited, or deleted, THE Audit_Logger SHALL record a before-and-after snapshot keyed by the acting user.
6. THE Backoffice_Rate_Management_UI SHALL present `MarginPolicy` formulas `PERCENT`, `FLAT`, and `TIERED` and SHALL validate that `tiers` JSON conforms to the tiered schema before saving.
7. THE Backoffice_Rate_Management_UI SHALL present three tabs for override management: "Tarifa base", "Overrides por cuenta", and "Overrides por usuario/grupo", mirroring the resolution layers.

---

### Requirement 16: Reports

**User Story:** As a backoffice operator, I want cost, billing, and movement reports with date-range filters and export, so that I can reconcile with accounting.

[Phases: P6]

#### Acceptance Criteria

1. THE Report_Service SHALL generate a cost report, a billing report, and a movements report with filters `dateRangeFrom`, `dateRangeTo`, `accountId` (optionally `SUBTREE` scoped), and `carrierServiceId`.
2. THE Report_Service SHALL support CSV and XLSX export for every report.
3. THE Report_Service SHALL read from the materialized view `v_monthly_shipment_rollup` for dashboard KPIs and SHALL refresh that view on a nightly schedule.
4. WHERE the caller's permission for the report has `dataScope = 'SUBTREE'`, THE Report_Service SHALL aggregate only shipments belonging to accounts in the caller's subtree.

---

### Requirement 17: Audit Trail

**User Story:** As a compliance officer, I want every critical action captured in an append-only audit log, so that I can reconstruct the history of any sensitive operation.

[Phases: P0]

#### Acceptance Criteria

1. THE Audit_Logger SHALL record every action whose permission code is marked `isDangerous`, every balance movement, every CFDI issuance or cancellation, every permission change, and every successful authentication.
2. THE Audit_Logger SHALL capture `accountId`, `actorUserId`, `action`, `targetType`, `targetId`, `before`, `after`, `ipAddress`, `userAgent`, `traceId`, and `occurredAt` on every entry.
3. THE database role used by the application SHALL have `INSERT`-only permissions on the `audit_log` table; `UPDATE` and `DELETE` SHALL be revoked.
4. IF an audit log entry cannot be written, THEN THE Audit_Logger SHALL fail the request with error code `AUDIT_WRITE_FAILED` and SHALL NOT silently drop the entry.

---

### Requirement 18: Dashboard

**User Story:** As an end user, I want a dashboard whose layout adapts to my shipment volume, so that I see "Getting Started" when I'm new and a data-dense grid when I'm operating at scale.

[Phases: P1]

#### Acceptance Criteria

1. WHEN the user's `shipmentCountLast30d` is strictly less than the configured threshold (default 10), THE Dashboard_View SHALL render the "Bienvenido" empty-state card with a prominent "Crea tu primera guía" call-to-action and an expanded list of the most recent five shipments.
2. WHEN the user's `shipmentCountLast30d` is greater than or equal to the threshold, THE Dashboard_View SHALL render 4 KPI cards (`shipmentsTotal`, `inTransit`, `delivered`, `monthlyCost`) above a virtualized `DataGrid` with sticky header and filter chips for date range, carrier, and status.
3. THE Dashboard_View SHALL switch between low-volume and high-volume layouts purely by configuration, without requiring code changes to lift the threshold.

---

### Requirement 19: Shopify Integration

**User Story:** As a merchant using Shopify, I want Yadron to sync orders, auto-quote, and auto-fulfill, so that my store dispatches shipments without manual intervention.

[Phases: P7]

#### Acceptance Criteria

1. THE Shopify_Integration_Service SHALL support Shopify app installation via OAuth and SHALL persist the returned access token per account.
2. WHEN a `orders/create` webhook is received from Shopify, THE Shopify_Integration_Service SHALL validate the HMAC signature and SHALL enqueue an order-sync job.
3. WHEN an order-sync job runs, THE Shopify_Integration_Service SHALL run a multi-carrier quote using the merchant's configured carrier selection rule engine and SHALL materialize a `Shipment` when a rule matches.
4. WHEN a shipment transitions to `IN_TRANSIT`, THE Shopify_Integration_Service SHALL push a fulfillment update back to Shopify with the tracking number and carrier.

---

### Requirement 20: Admin Roles UI

**User Story:** As an administrator, I want to edit roles and per-user permission overrides through a UI that presents roles as the primary affordance and per-user overrides as a clearly separated escape hatch, so that day-to-day work stays simple while fine-grained control remains available.

[Phases: P1]

#### Acceptance Criteria

1. THE Admin_Roles_UI SHALL present a "Roles" CRUD as the primary affordance, with a permission checklist grouped by `Permission.category`.
2. THE Admin_Roles_UI SHALL present per-user overrides in a separately-tabbed "Advanced" panel, clearly labeled as the escape hatch for exceptions.
3. WHEN an administrator edits a role's permission set, THE Admin_Roles_UI SHALL preview the effective permissions for a representative user of that role before saving.
4. WHEN a destructive permission is about to be granted (i.e., `permission.isDangerous = true`), THE Admin_Roles_UI SHALL display a warning dialog and require explicit confirmation.

---

### Requirement 21: Onboarding

**User Story:** As a new user, I want a guided 5-step onboarding that lands me on my first quote within five minutes, so that I perceive immediate value.

[Phases: P1]

#### Acceptance Criteria

1. THE Onboarding_UI SHALL present onboarding as a 5-step horizontal stepper with a single primary input per step.
2. WHERE the user's browser reports a timezone, THE Onboarding_UI SHALL prefill the timezone field from the browser.
3. WHEN the user completes the final onboarding step, THE Onboarding_UI SHALL land the user on a "Primera cotización en 2 minutos" screen with a pre-filled demo quote form.
4. THE Onboarding_UI SHALL NOT allow skipping ahead: the stepper indicator SHALL be non-interactive.

---

## Non-Functional Requirements

### Requirement 22: Performance

**User Story:** As an end user, I want the platform to respond quickly in the primary flows, so that quoting, purchasing, and tracking feel instantaneous.

[Phases: P1]

#### Acceptance Criteria

1. THE Quoting_Service SHALL return a multi-carrier quote response in under 5 seconds at the 95th percentile for requests against up to 6 eligible carriers.
2. THE Shipment_Service SHALL complete the `purchaseLabel` transaction (debit + shipment insert + outbox write) in under 500 milliseconds at the 95th percentile, excluding carrier round-trip which is asynchronous.
3. THE Dashboard_View SHALL render the first meaningful paint in under 1.5 seconds on a 3G-fast connection for accounts with 10 or fewer shipments.
4. WHEN the Dashboard_View uses the high-volume `DataGrid` rendering mode, THE DataGrid SHALL virtualize rows to maintain responsive scroll at 10,000 rows.
5. THE backend SHALL sustain at least 50 requests per second per API pod at the 95th percentile under expected Phase-1 load.

---

### Requirement 23: Security and OWASP Coverage

**User Story:** As a security-conscious stakeholder, I want the platform to adhere to OWASP Top 10 baselines, so that the application is not trivially exploitable.

[Phases: P0]

#### Acceptance Criteria

1. THE backend SHALL validate every request body, query parameter, and path parameter using `class-validator` DTOs or `zod` schemas before domain logic executes.
2. THE backend SHALL apply rate limiting per IP and per authenticated user on authentication endpoints, password-reset endpoints, and webhook endpoints.
3. THE backend SHALL require a valid CSRF double-submit token on every mutating (non-GET) request.
4. THE backend SHALL store passwords hashed with Argon2id and SHALL NOT store passwords in any form other than an Argon2id hash.
5. THE backend SHALL sign access tokens with Ed25519 and SHALL reject unsigned or wrong-algorithm tokens.
6. THE backend SHALL never read `process.env` directly outside of `infra/config/env.ts`; the ESLint rule `no-direct-env` SHALL enforce this.
7. THE backend SHALL persist PII and fiscal data (tax profiles, RFC, razón social, addresses) in a database hosted in a Mexico-adjacent region (Fly.io `qro` / `gdl` / `mia` fallback initially; AWS `us-east-1` as acceptable migration target).
8. THE backend SHALL NOT transmit PII or fiscal data to third-party telemetry endpoints; only non-PII traces, metrics, and error fingerprints may leave the application region.
9. THE backend SHALL enforce content security and response hardening headers (`Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Content-Security-Policy`) on every response.
10. THE application SHALL apply repository-layer tenant scoping (Requirement 5.9) and SHALL add PostgreSQL row-level security as a Phase-9 defense-in-depth layer without replacing the repository guard.
11. THE application SHALL audit every action whose permission is marked dangerous (Requirement 17.1).

---

### Requirement 24: Availability and Reliability

**User Story:** As an end user, I want the platform to stay available even when individual carriers or PACs fail, so that I can always at least see my data.

[Phases: P2]

#### Acceptance Criteria

1. IF a single `Carrier_Adapter` fails during quoting, THEN THE Quoting_Service SHALL exclude that carrier's results and SHALL still return successful carriers' quotes (graceful degradation).
2. IF the primary PAC is unreachable, THEN THE CFDI_Service SHALL automatically fall over to the secondary PAC within the same issuance job.
3. THE Outbox_Publisher SHALL guarantee at-least-once delivery of every state change that produces an external side effect, paired with idempotent workers.
4. THE application SHALL restore service from a daily logical PostgreSQL backup in under 4 hours (RTO), losing at most 15 minutes of data (RPO).

---

### Requirement 25: Observability

**User Story:** As the operator, I want structured logs, distributed traces, and metrics across every service, so that I can investigate incidents without SSH access.

[Phases: P0]

#### Acceptance Criteria

1. THE backend SHALL emit structured JSON logs via `pino` on every request with the fields `traceId`, `spanId`, `userId` (when available), `accountId` (when available), `method`, `path`, `statusCode`, and `durationMs`.
2. THE backend SHALL export OpenTelemetry traces for every HTTP request and every BullMQ job to the configured OTLP endpoint (Grafana Cloud in P0).
3. THE backend SHALL expose a liveness endpoint `GET /healthz` and a readiness endpoint `GET /readyz` that exercises PostgreSQL and Redis reachability.
4. THE backend SHALL send uncaught exceptions to Sentry with `accountId` and `userId` attached as tags.
5. THE backend SHALL emit a counter metric and a histogram metric per carrier adapter per operation (`quote`, `purchaseLabel`, `fetchTracking`, `cancelLabel`) for monitoring p95 latency and error rate.

---

### Requirement 26: Accessibility

**User Story:** As a user with assistive technology, I want the application to meet WCAG 2.1 Level AA, so that I can operate every flow with screen reader or keyboard only.

[Phases: P0]

#### Acceptance Criteria

1. THE frontend SHALL meet WCAG 2.1 Level AA contrast ratios on every text/background combination in the design tokens.
2. THE frontend SHALL render every interactive element as a native semantic HTML element (`<button>`, `<input>`, `<a>`) or with the equivalent ARIA role when semantic HTML is not feasible.
3. THE frontend SHALL render every form field as a `FormField` composition wrapping a `<label>` associated to its input via `for`/`id` or nested element association.
4. THE frontend SHALL provide a visible focus indicator on every focusable element using the design-system `outline` token (not `box-shadow`-only, which fails high-contrast-mode users).
5. WHERE the user has `prefers-reduced-motion: reduce` set, THE frontend SHALL disable all non-essential motion.
6. THE frontend SHALL provide keyboard navigation for every primary user flow (quoting, label purchase, tracking, balance top-up, invoices) without requiring mouse input.
7. THE frontend SHALL set `aria-invalid="true"` on every input with an active validation error and SHALL associate the error text via `aria-describedby`.

---

### Requirement 27: Internationalization and Multi-Currency

**User Story:** As a future international customer, I want Yadron's architecture to accept additional countries, currencies, and locales without foundational rewrites, so that expansion is data-only.

[Phases: P1 infra, P8 data expansion]

#### Acceptance Criteria

1. THE I18n_Service SHALL load every user-facing string from `vue-i18n` message catalogs in `src/locales/<locale>.json` and SHALL use ICU message syntax for plurals and gender.
2. THE frontend ESLint configuration SHALL forbid hardcoded literal user-facing strings in Vue templates via a `no-hardcoded-strings` rule.
3. THE backend SHALL express every user-facing error as a stable enum `ApiError.code` and SHALL NOT translate strings on the server.
4. THE Country_Registry SHALL be populated with `MX` and THE Currency_Registry SHALL be populated with `MXN` at Phase 1, with the country table carrying a `taxProfileSchema` JSON Schema for MX.
5. WHERE an additional country is to be supported, THE platform SHALL require only inserting rows into `country`, `currency`, `locale`, and the `taxProfileSchema` JSON Schema — not a code migration.
6. THE Money_Type SHALL be represented as `{ amount: bigint (minor units), currency: ISO-4217 string }` across every layer (domain, DTO, database, wire).
7. THE Money_Type SHALL NOT permit arithmetic between amounts of different currencies without an explicit FX event record.
8. WHEN Money values are serialized to JSON over HTTP, THE backend SHALL serialize `amount` as a decimal string and THE frontend SHALL parse that string into `bigint` on receipt.

---

### Requirement 28: Scalability

**User Story:** As the operator preparing for growth, I want the platform to scale horizontally without refactoring core modules, so that scaling is an infrastructure decision rather than a codebase rewrite.

[Phases: P9]

#### Acceptance Criteria

1. THE application SHALL be stateless at the API tier; any session-like data SHALL live in Redis or the database.
2. THE application SHALL allow running multiple API instances behind a load balancer without sticky sessions.
3. WHEN database load demands, THE application SHALL support read replicas via PostgreSQL logical replication without changing application code.
4. THE `shipment` and `tracking_event` tables SHALL be partitionable by `createdAt` / `receivedAt` month at Phase 9 without application code change beyond migration scripts.
5. THE application SHALL be deployable on Fly.io (P0–P2) and migratable to AWS Fargate + RDS (P3+) without changing business code.

---

### Requirement 29: Maintainability and AI-Friendliness

**User Story:** As a solo developer working with an AI agent, I want every architectural decision to minimize the number of files an agent must load to work on a feature, so that we can sustain velocity and quality.

[Phases: P0]

#### Acceptance Criteria

1. THE codebase SHALL be a modular monolith with one NestJS module per feature under `apps/api/src/modules/<name>/` and one feature slice per feature under `apps/web/src/features/<name>/`.
2. WHERE a file outside `modules/<name>/` imports from `modules/<name>/`, THE import SHALL target `modules/<name>/index.ts` and SHALL NOT reach into internal paths; the `eslint-plugin-boundaries` rule SHALL enforce this.
3. THE backend SHALL use named exports only; default exports SHALL be forbidden by ESLint with the exception of `.vue` SFCs where the compiler requires it.
4. THE backend SHALL compile with `strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`, `noPropertyAccessFromIndexSignature: true`, `exactOptionalPropertyTypes: true`, `useUnknownInCatchVariables: true`, and `verbatimModuleSyntax: true`.
5. THE backend SHALL forbid `any` via `@typescript-eslint/no-explicit-any` as an error, with the understanding that `unknown` is used at boundaries.
6. THE backend SHALL forbid non-null assertions (`!`) via `@typescript-eslint/no-non-null-assertion`.
7. THE codebase SHALL enforce Conventional Commits via `commitlint` on every commit.
8. EVERY module SHALL maintain a `CONTRACT.md` that records breaking changes to its public API surface.
9. EVERY module SHALL maintain a `README.md` describing responsibility, public API surface, known invariants, and open questions.

---

## Design and UX Requirements

### Requirement 30: Design Tokens and Styling

**User Story:** As a designer/developer pair, I want every visual property to reference a design token, so that the system stays consistent and dark mode is a token swap.

[Phases: P0 light mode, P3 dark mode]

#### Acceptance Criteria

1. THE design system SHALL expose three token layers: global (raw values), alias (semantic roles), and component (per-component overrides).
2. THE frontend SHALL NOT use raw hex colors or raw pixel values inside component `<style>` blocks or CSS files; every value SHALL reference a CSS custom property.
3. THE design-token-compliance hook SHALL run `pnpm lint:tokens` on every edit to `**/*.vue`, `**/*.css`, and `packages/ui/**` files and SHALL fail on raw hex or raw px.
4. THE design system SHALL ship light-mode tokens at Phase 0 and SHALL defer dark-mode token activation to Phase 3, while the dark-mode token structure SHALL be present from Phase 0.
5. THE primary brand color SHALL be "Yadron Persimmon" `#F25A1C` (token `--color-primary-500`), tested against WCAG AA on white and dark backgrounds.
6. THE design system SHALL use `Inter` for display/UI and `JetBrains Mono` for data and tracking-number rendering, self-hosted via Fontsource to preserve PII residency.

---

### Requirement 31: Component Vocabulary

**User Story:** As a frontend developer, I want a fixed MVP component vocabulary, so that feature screens compose known primitives rather than custom one-offs.

[Phases: P0 core + P1 expanded]

#### Acceptance Criteria

1. THE design system SHALL ship the following MVP components with the behavior defined in design.md §6.7: `Button`, `Input`, `Select`, `Checkbox`, `Radio`, `Switch`, `Table`, `DataGrid`, `Badge`, `Chip`, `Tag`, `Alert`, `Toast`, `Modal`, `Drawer`, `Tabs`, `Breadcrumb`, `Pagination`, `Tooltip`, `Popover`, `Card`, `Skeleton`, `Progress`, `Avatar`, `EmptyState`, `Stepper`, `FormField`, `DatePicker`.
2. WHERE a feature needs a domain-aware UI element (e.g., `QuoteCard`, `ShipmentStatusTimeline`), THE component SHALL live under `apps/web/src/features/<name>/components/` and SHALL compose primitives from `packages/ui`.
3. A component SHALL be promoted from feature-specific to shared (`packages/ui`) only when it is consumed by at least two features and its props contain no domain vocabulary.
4. THE frontend SHALL use Reka-UI as the headless primitive library wrapped behind Yadron's own component API, so that a future replacement is a refactor of component internals and not of feature code.
5. THE design system SHALL provide icons exclusively via the `Icon.vue` wrapper over `lucide-vue-next`, and features SHALL NOT import Lucide icons directly.

---

### Requirement 32: Key Screen Specifications

**User Story:** As an end user, I want the key screens (onboarding, quoting, dashboard, purchase confirmation, tracking, backoffice rates) to follow the design.md layout intents, so that the product feels cohesive and purposeful.

[Phases: P1 MVP screens, later phases per screen]

#### Acceptance Criteria

1. THE Onboarding_UI SHALL present onboarding as a 560-pixel-wide centered card on a neutral-50 background with a non-interactive horizontal Stepper and a single primary input per step (see Requirement 21).
2. THE Quoting screen SHALL keep the quote-request form visible at the top of the viewport while results render below as per-carrier `QuoteCard` items.
3. THE Quoting screen SHALL highlight the cheapest option with the label "Más económico" and the fastest option with the label "Más rápido" via `Badge.success` chips.
4. THE Quoting screen SHALL complete a ≤3-click flow from "carrier selected in quote list" to "purchase confirmed" on the primary path.
5. THE Label Purchase Confirmation screen SHALL be a full-page two-column layout (summary on left, cost breakdown + CTA on right) — not a modal.
6. WHERE the total amount exceeds the configurable threshold (default MXN 5,000), THE Label Purchase Confirmation screen SHALL require a typed acknowledgement before enabling the "Confirmar y contratar" button.
7. THE Tracking screen SHALL render a vertical timeline on the left and an MX-focused map on the right, with live updates via WebSocket and 30-second polling as fallback.
8. THE Backoffice Rate Management screen SHALL present a two-pane layout: left hierarchy tree of rate cards, right `DataGrid` of rate rows with inline edit and three override tabs above.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees. Yadron's properties below are drawn directly from design.md §1.19 and the formal specifications of `resolvePermission` (§2.4), `resolveEffectiveRate` (§3.3), Money arithmetic (§1.18), and account-hierarchy walks (§2.3).*

*These properties MUST be tested with `fast-check` at a minimum of 100 iterations per property. Each property test MUST be tagged `Feature: yadron-platform, Property {number}: {property_text}` for traceability.*

### Property 1: Permission Resolver Determinism and Totality

*For any* `(userId, permissionCode, now)` triple where the user and permission code exist in the catalog, calling `Permission_Resolver.resolve` twice against identical database state SHALL produce identical `PermissionDecision` outputs, and the return SHALL always be a defined `PermissionDecision` (never `undefined` or a thrown exception for valid inputs).

**Validates: Requirements 5.3, 5.4**

---

### Property 2: Permission Resolver DENY Dominance

*For any* user, permission code, and `now` where a non-expired `UserPermission` row exists with `effect = DENY`, `Permission_Resolver.resolve` SHALL return `{ effect: DENY, reason: USER_OVERRIDE }` regardless of what roles the user has or what the role permission mappings contain.

**Validates: Requirements 5.3, 5.3.2**

---

### Property 3: Rate Resolver Determinism

*For any* `RateResolutionContext` where the user, account, and carrier service exist, calling `Rate_Resolver.resolveEffectiveRate` twice against identical database state SHALL produce identical `EffectiveRate` outputs.

**Validates: Requirements 9.1, 9.2**

---

### Property 4: Rate Resolver User-Override Dominance

*For any* resolution context where an active `UserRateOverride` exists for the given `(userId, carrierServiceId, ctx.at)`, `Rate_Resolver.resolveEffectiveRate` SHALL return an `EffectiveRate` whose `basis = 'USER_OVERRIDE'` regardless of what group, account, or default overrides exist.

**Validates: Requirements 9.1.1, 9.1**

---

### Property 5: Rate Resolver Non-Negative Margin Implies Non-Decreasing Price

*For any* resolution context whose resolved `MarginPolicy` has `percent ≥ 0` and `flatAmount ≥ 0` (or is null), `Rate_Resolver.resolveEffectiveRate` SHALL return an `EffectiveRate` with `marginAmount ≥ 0` and `finalPrice ≥ baseRate` in the same currency.

**Validates: Requirement 9.5**

---

### Property 6: Money Arithmetic Associativity (Same Currency)

*For any* three `Money` values `a`, `b`, `c` of the same currency, `Money.add(Money.add(a, b), c)` SHALL equal `Money.add(a, Money.add(b, c))`.

**Validates: Requirement 27.6**

---

### Property 7: Money Non-Negativity Where Required

*For any* operation on `Money` that is constrained to be non-negative (e.g., `finalPrice`, balance top-up amount, margin amount when `percent ≥ 0`), the result SHALL satisfy `amount ≥ 0n`.

**Validates: Requirements 9.3, 9.5, 27.6**

---

### Property 8: Account Hierarchy Ancestor-Prefix Invariant

*For any* node `n` in an account hierarchy, `Account_Service.ancestorsOf(n)` SHALL return a sequence whose paths are a prefix chain of `n.path` — that is, each returned ancestor's `path` SHALL be a strict prefix of every later ancestor in the sequence (self first, root last) and the final ancestor SHALL be the tenant root.

**Validates: Requirements 2.2, 2.8**

---

### Property 9: Cross-Tenant Isolation

*For any* request authenticated as user `u` in tenant `T1`, no query executed through the `Tenant_Scoped_Repository` SHALL return a row whose effective `accountId` belongs to a different tenant `T2 ≠ T1`, regardless of the query filters supplied.

**Validates: Requirements 5.9, 5.10, 23.10**

---

### Property 10: Balance Movement Idempotency

*For any* `(accountId, amount, idempotencyKey)` tuple, calling `Balance_Service.debit` twice with the same idempotency key SHALL result in at most one `BalanceMovement` row and SHALL NOT double-debit the balance.

**Validates: Requirement 12.2**

---

### Property 11: Outbox At-Least-Once Delivery Without Duplication of Effect

*For any* state change that inserts an `OutboxEvent` in the same transaction as a domain write, the `Outbox_Drainer` SHALL publish the event at least once, and the subscribing worker SHALL be idempotent on the event's business key so that duplicate deliveries produce the same persisted state.

**Validates: Requirements 10.2, 10.5, 13.4, 24.3**

---

### Property 12: CFDI Tax Profile Snapshot Immutability

*For any* `CfdiInvoice` with `status ∈ {ISSUED, CANCELLED}`, mutating the referenced `TaxProfile` or its `account`'s `taxDataSharingPolicy` SHALL NOT mutate `CfdiInvoice.taxProfileSnapshot`.

**Validates: Requirements 3.5, 3.6, 14.6**

---

### Property 13: Quote Option Single Materialization

*For any* `QuoteOption`, there SHALL exist at most one `Shipment` with `quoteOptionId` pointing to it, enforced by unique constraint; attempts to purchase twice against the same option SHALL fail the second attempt with a deterministic error.

**Validates: Requirements 8.7, 10.2**

---

## Agent Context Requirements

*The Kiro agent context architecture (design.md §8) is treated with the same rigor as the code architecture. It is organized in four layers — Steering, Skills, Powers, Hooks — each with defined scope and lifecycle.*

### Requirement 33: Steering (Always-Active)

**User Story:** As a solo developer paired with an AI agent, I want a minimal, always-loaded set of steering files that encode project common sense, so that the agent makes consistent decisions without requiring repeated clarifications.

[Phases: P0]

#### Acceptance Criteria

1. THE Kiro_Steering_Registry SHALL include, from the first commit, the following always-active steering files under `.kiro/steering/`:
   - `project-overview.md`
   - `code-conventions.md`
   - `nestjs-standards.md`
   - `frontend-conventions.md`
   - `permission-system-primer.md`
   - `domain-glossary.md`
   - `security-baseline.md`
   - `testing-standards.md`
   - `i18n-and-money.md`
   - `git-and-commit-flow.md`
2. EACH steering file SHALL be at most a few hundred lines, so that the aggregate always-loaded context remains within the agent's effective working-memory budget.
3. THE `domain-glossary.md` SHALL include every Mexican-Spanish term listed in this document's Glossary section plus any additions that enter the product vocabulary over time.
4. THE `security-baseline.md` SHALL document OWASP Top 10 adherence, PII/fiscal residency policy, token lifecycle, secret handling, rate limiting, and the catalog of audit-worthy actions.
5. WHERE a cross-cutting rule is deep enough to warrant its own file but not needed every session (e.g., carrier-integration details, CFDI flow details), THE rule SHALL live in a Skill rather than a Steering file.

---

### Requirement 34: Skills (On-Demand)

**User Story:** As an AI agent, I want deep expertise packs loaded only when the task triggers them, so that I can reason about specialized subjects without polluting every session's context.

[Phases: P1 core Skills; additional Skills as phases unlock]

#### Acceptance Criteria

1. THE Kiro_Skills_Registry SHALL include, scaffolded by Phase 1, the following Skills under `.kiro/skills/`:
   - `permission-system-implementation.md`
   - `account-hierarchy-logic.md`
   - `carrier-rate-calculation.md`
   - `onboarding-and-auth-flows.md`
   - `design-system-usage.md`
   - `db-migration-workflow.md`
   - `pbt-testing-patterns.md`
2. EACH Skill SHALL declare explicit trigger keywords, so that the agent's activation logic is predictable and testable.
3. WHEN a phase unlocks a new integration, THE corresponding Skill SHALL be added before the integration work begins (examples: `carrier-integration-pattern.md` at P2, `payment-gateway-integration.md` at P3, `cfdi-invoicing-flow.md` at P4, `shopify-integration.md` at P7).
4. IF a Skill file exceeds approximately 200 lines of core instructions, THEN it SHALL be split into narrower Skills to preserve clarity.

---

### Requirement 35: Powers (MCP + Workflows)

**User Story:** As an AI agent, I want access to MCP-backed external tools (database inspectors, carrier sandboxes, PAC sandboxes, API clients), so that I can verify work in a tight loop without a human relay.

[Phases: P0 core Powers; additional Powers as phases unlock]

#### Acceptance Criteria

1. THE Kiro_Powers_Registry SHALL include the following Powers active by Phase 1:
   - `database-schema-inspector` (active from day 1).
   - `postman-or-api-client` (active once the Phase-0 API is deployed).
   - `openapi-client-regenerator`-style Power (active by Phase 1).
2. WHEN Phase 2 begins, THE `carrier-api-sandbox` Power SHALL be enabled to exercise the first real carrier integration.
3. WHEN Phase 3 begins, THE `payment-gateway-sandbox` and `stripe-event-replayer` Powers SHALL be enabled.
4. WHEN Phase 4 begins, THE `cfdi-pac-integration` Power SHALL be enabled.
5. EACH Power SHALL document its required context (which Steering files and which Skills must be loaded alongside it) so that activation is self-contained.

---

### Requirement 36: Hooks (IDE Triggers)

**User Story:** As a solo developer paired with an AI agent, I want proactive IDE hooks that enforce structural and security rules at edit time, so that drift is caught before it lands in CI.

[Phases: P0 minimum viable set; expanded over later phases]

#### Acceptance Criteria

1. THE Kiro_Hooks_Registry SHALL include the following hooks enabled from the first commit:
   - `enforce-module-structure` (fileCreated under `apps/api/src/modules/**` and `apps/web/src/features/**`).
   - `permission-guard-check` (fileEdited under `apps/api/src/modules/**/controllers/*.ts`).
   - `design-token-compliance` (fileEdited under `**/*.vue`, `**/*.css`, `apps/web/**`, `packages/ui/**`).
   - `migration-model-sync` (fileEdited under `apps/api/prisma/schema.prisma`).
   - `forbidden-import-check` (fileEdited under `apps/api/src/**`).
   - `dto-validation-presence-check` (fileEdited on `*.dto.ts`).
2. WHEN Phase 1 begins, THE hooks `missing-index-on-foreign-key`, `openapi-contract-sync`, `i18n-key-extraction`, `test-coverage-reminder`, and `commit-message-lint` SHALL be enabled.
3. WHEN Phase 2 begins, THE hooks `carrier-interface-compliance` and `audit-log-on-sensitive-actions` SHALL be enabled.
4. EACH hook's scope SHALL be as narrow as feasible to minimize noise; hooks SHALL NOT be configured with `*` wildcards unless the rule genuinely applies to every file.
5. WHEN a hook fires in `askAgent` mode, THE hook prompt SHALL reference the specific Steering file or Skill the agent should consult, so that the agent's response is grounded.

---

## Constraints and Assumptions

*The following constraints and assumptions are drawn directly from design.md §0. They are requirements on the platform as a whole and SHALL be honored by every functional and non-functional requirement in this document.*

### Requirement 37: Non-Negotiable Architectural Constraints

**User Story:** As the project maintainer, I want the non-negotiable constraints from design.md §0.2 encoded as requirements, so that they survive changes to any individual module.

[Phases: P0]

#### Acceptance Criteria

1. THE permission system SHALL be the source of truth for authorization, and roles SHALL be treated as convenience presets that reference permissions (design.md §0.2).
2. THE architecture SHALL accept the full product scope — CFDI, hierarchy, carriers, payments, Shopify, i18n — without foundational rewrites, even though the MVP ships only (a) user + hierarchy, (b) quoting, (c) rate admin.
3. THE team composition SHALL be assumed permanent as "one human developer plus one AI agent"; every structural decision SHALL be evaluated against the heuristic "can the agent work on this feature by loading fewer than `N` files into context?" with `N` bounded by the always-active Steering budget.
4. THE platform SHALL be Mexico-first and multi-country-ready.
5. THE platform SHALL adhere to OWASP Top 10 coverage and SHALL maintain a critical-action audit trail with least-privilege enforcement throughout.

---

### Requirement 38: Assumptions from Open Questions (Q1–Q13)

**User Story:** As the project maintainer, I want the resolutions of the open questions from design.md §0.1 encoded as constraints, so that drift against those assumptions is detected and resolved explicitly rather than silently.

[Phases: P0]

#### Acceptance Criteria

1. (**Q1 — unbounded hierarchy with soft UI cap**) THE Account_Service SHALL enforce unbounded depth at the data layer, and the UI SHALL present a soft 6-level warning that is configurable per tenant — see Requirement 2.3, 2.4.
2. (**Q2 — tax-data walks ancestors**) THE Tax_Profile_Resolver SHALL walk the hierarchy upward at CFDI issuance time until a `SHARE_DOWN` ancestor with a complete `TaxProfile` is found, otherwise returning `TAX_PROFILE_UNAVAILABLE` — see Requirement 3.3, 3.4.
3. (**Q3 — permission resolution order**) THE Permission_Resolver SHALL use resolution order `USER DENY > USER ALLOW > ROLE UNION > DEFAULT DENY` — see Requirement 5.3.
4. (**Q4 — credit vs prepaid**) THE Balance_Service SHALL enforce `PREPAID` as a hard-stop at zero and `CREDIT` as a hard-stop at `-creditLimit` — see Requirement 12.3, 12.4.
5. (**Q5 — per-shipment vs consolidated CFDI**) THE CFDI_Service SHALL issue one CFDI per label when `invoiceFrequency = 'PER_SHIPMENT'` and one consolidated CFDI per period with `usoCfdi = 'G03'` and `formaPago = '99'` for `DAILY / WEEKLY / MONTHLY` — see Requirement 14.1–14.3.
6. (**Q6 — rate override resolution order**) THE Rate_Resolver SHALL apply override resolution order `USER → GROUP → ACCOUNT (walking ancestors) → DEFAULT` — see Requirement 9.1.
7. (**Q7 — i18n from commit 1**) THE i18n infrastructure (translation keys, locale table, currency-aware money type, country table) SHALL be present from the first commit even though only `es-MX` / `MXN` is populated at Phase 1 — see Requirement 27.4, 27.5.
8. (**Q8 — carrier adapter uniformity**) THE Carrier_Adapter contract SHALL be satisfied identically by API carriers and manual-rate carriers, so that the consumer cannot distinguish them — see Requirement 7.1, 7.3, 7.4.
9. (**Q9 — permission-first UI with roles/overrides surface**) THE Admin_Roles_UI SHALL expose a primary "Roles" CRUD and a separate "Advanced → per-user overrides" escape-hatch panel — see Requirement 20.1, 20.2.
10. (**Q10 — dashboard adaptive density**) THE Dashboard_View SHALL switch between low-volume empty state and high-volume data grid automatically based on `shipmentCountLast30d` crossing a configurable threshold (default 10) — see Requirement 18.
11. (**Q11 — MX-adjacent deployment region**) THE platform SHALL host application compute and the database in a Mexico-adjacent region (Fly.io `qro` / `gdl` / `mia` fallback; AWS `us-east-1` as the migration target), and only non-PII telemetry SHALL leave that region — see Requirement 23.7, 23.8.
12. (**Q12 — dark mode deferred to Phase 3**) THE design system SHALL ship light-mode only at MVP; dark-mode activation SHALL be delivered at Phase 3; dark-mode token structure SHALL exist from Phase 0 — see Requirement 30.4.
13. (**Q13 — measurable "generational leap" criteria**) THE platform SHALL satisfy the measurable acceptance hooks: (a) quoting result visible in under 5 seconds including carrier round-trips (Requirement 8.8, 22.1), (b) label purchase confirmation completable in no more than 3 clicks from quote (Requirement 10.7, 32.4), (c) tracking status updates pushed via WebSocket rather than polling (Requirement 11.2, 11.4), (d) backoffice rate editing is inline with no modal (Requirement 15.4), (e) every error state has a next action and never a dead-end (Requirement 39.1).

---

### Requirement 39: UX Safety Net

**User Story:** As an end user encountering an error, I want every error state to offer a clear next action, so that I'm never stuck at a dead-end.

[Phases: P1]

#### Acceptance Criteria

1. WHEN the frontend receives an API `ApiError` envelope, THE frontend SHALL map the `error.code` to a localized message and SHALL present at least one next-action affordance (retry, contact support, go back, edit input).
2. WHERE an action produces an empty list, THE frontend SHALL render an `EmptyState` component with an icon, title, description, and optional primary action, rather than a silent blank area.
3. WHERE a quoting fanout returns zero carrier options, THE Quoting screen SHALL explain the likely cause (lane not covered) and SHALL provide a CTA to request enabling a carrier.

---

### Requirement 40: Out-of-Scope Declarations

**User Story:** As the project maintainer, I want scope exclusions from design.md §0.3 encoded as constraints, so that feature creep is recognized explicitly.

[Phases: P0]

#### Acceptance Criteria

1. THE platform SHALL NOT include a marketing site or public landing page; those SHALL live in a separate repository.
2. THE platform SHALL NOT ship a native mobile application within the first 18 months; responsive web SHALL be the mobile story.
3. THE platform SHALL NOT include warehouse / fulfillment / WMS features.
4. THE platform SHALL NOT include customs brokerage functionality beyond what a carrier adapter offers natively.
5. THE platform SHALL NOT support real-time multi-user collaboration (no nothing-in-the-flows dictates this).

---

## Phase Tagging Index

*Every requirement in this document carries a phase tag. The table below cross-references requirements to phases. A phase-N tag means the requirement must be satisfied by the close of phase N; earlier phases may partially satisfy it (as noted per requirement).*

| Phase | Goal (design.md §7) | Requirements |
|-------|---------------------|--------------|
| **Phase 0 — Foundation** | Deployable hello-world with login, permission guard, observability, Steering/Hooks baseline. | 1 (Authentication), 5 (Permissions), 17 (Audit), 23 (Security & OWASP), 25 (Observability), 26 (Accessibility), 29 (Maintainability & AI-Friendliness), 30 (Design Tokens, light-mode), 31 (core Components), 33 (Steering), 35 (core Powers), 36 (baseline Hooks), 37 (Non-Negotiable Constraints), 38 (Assumptions Q1–Q13 structurally encoded), 40 (Out-of-Scope). |
| **Phase 1 — MVP (hierarchy + quoting + rate admin)** | Sub-accounts, multi-carrier quoting (manual carriers), backoffice rate admin, dashboard. | 2 (Hierarchy), 4 (Users & Sub-Users), 6 (Addresses), 7 (Carrier Abstraction), 8 (Quoting), 9 (Rate Resolution), 10 (Shipments scaffold with manual carriers), 15 (Backoffice Rates), 18 (Dashboard), 20 (Admin Roles UI), 21 (Onboarding), 22 (Performance), 27 (i18n infra), 31 (expanded component vocabulary), 32 (key screens MVP), 34 (core Skills), 36 (expanded Hooks), 39 (UX Safety Net). |
| **Phase 2 — First real carrier + tracking** | FedEx adapter, live tracking, WebSocket push. | 10 (Shipments with live FedEx), 11 (Tracking), 24 (Availability — carrier fallback), 34 (Skill: `carrier-integration-pattern`), 35 (Power: `carrier-api-sandbox`), 36 (Hook: `carrier-interface-compliance`). |
| **Phase 3 — Payments + prepaid balance** | Real money path, Stripe + Mercado Pago, label purchase against real balance, dark mode polish. | 10 (Shipments with real money), 12 (Balance & Modality), 13 (Payments), 30 (dark-mode activation), 34 (Skill: `payment-gateway-integration`), 35 (Powers: `payment-gateway-sandbox`, `stripe-event-replayer`). |
| **Phase 4 — CFDI invoicing** | Finkok + SW fallback, per-shipment and consolidated CFDI, tax-data inheritance. | 3 (Tax Profiles), 14 (CFDI), 24 (PAC fallback), 34 (Skill: `cfdi-invoicing-flow`), 35 (Power: `cfdi-pac-integration`). |
| **Phase 5 — Additional carriers** | Estafeta, DHL, Redpack adapters — pattern validation. | 7 (adapter pattern holds), 10 (shipments across more carriers). |
| **Phase 6 — Reports + audit viewer** | Cost / billing / movements reports with CSV/XLSX export, audit log viewer. | 16 (Reports), 17 (Audit viewer UI). |
| **Phase 7 — Shopify integration** | OAuth install, order sync, auto-fulfillment, status sync. | 19 (Shopify), 34 (Skill: `shopify-integration`), 35 (Power: `shopify-dev-store`). |
| **Phase 8 — i18n data expansion** | Add US + Colombia + Brazil country rows, `en-US` locale, cross-currency FX. | 27 (i18n data expansion). |
| **Phase 9 — Scale hardening** | Partition `shipment` / `tracking_event` monthly, PostgreSQL RLS, migration to AWS Fargate + RDS. | 23.10 (RLS defense-in-depth), 28 (Scalability). |

---

## Document Governance

- This requirements document is derived from and kept consistent with `.kiro/specs/yadron-platform/design.md`. When the design document changes, this document SHALL be reviewed and updated in the same pull request.
- Property-based tests referenced in the Correctness Properties section SHALL live under `apps/api/src/modules/**/tests/property/` and `packages/testing/src/generators/`, with at least 100 iterations per property.
- Any new requirement added outside a numbered section in this document is invalid until renumbered; ad-hoc "Additional" requirements are not accepted.
- Any ambiguity detected during implementation SHALL be resolved by either (a) clarifying this document and the design document together, or (b) opening a new open-question entry in design.md §0.1 and explicitly deciding it before coding against the ambiguity.

