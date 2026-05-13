# Domain Glossary

Canonical Mexican-Spanish domain terms used throughout the Yadron platform. Code identifiers remain in English per design conventions.

## Shipping & Logistics

| Term (es-MX) | Definition | Code Equivalent |
|---|---|---|
| **Guía** | Shipping label / airway bill (AWB). The physical/printable artifact. | `Label` (record: `Shipment` + `Label`) |
| **Paquetería** | Carrier / shipping company (FedEx, Estafeta, DHL, Redpack). | `Carrier` |
| **Tarifa** | Shipping rate. The tarifa a client sees is the effective rate (`baseRate + margin`), never the raw carrier cost. | `CarrierRateCard`, `CarrierRateRow`, `EffectiveRate` |
| **Remitente** | The sender of a shipment. | `Shipment.fromAddress` |
| **Destinatario** | The recipient of a shipment. | `Shipment.toAddress` |
| **Zona** | Shipping zone (e.g., `MX-N`, `MX-C`). Used in rate tables. | `CarrierRateRow.fromZone` / `toZone` |
| **Cobertura** | Service coverage: the set of `(from_country, from_zone, to_country, to_zone)` combinations a carrier service supports. | `CarrierService.coverage` |

## Accounts & Users

| Term (es-MX) | Definition | Code Equivalent |
|---|---|---|
| **Sub-usuario** | A sub-user: a `User` belonging to a non-root `Account` in the hierarchy. | `User` (with non-root `accountId`) |
| **Sub-cuenta** | A sub-account in the hierarchy. Used when the hierarchy level itself is the point of discussion. | `Account` (with `parentAccountId`) |

## Fiscal & Invoicing (SAT / Mexico)

| Term (es-MX) | Definition | Code Equivalent |
|---|---|---|
| **Timbrado** | The act of issuing (stamping) a CFDI by calling the PAC. | `CfdiService.issueForShipment` / `issueConsolidated` |
| **CFDI** | *Comprobante Fiscal Digital por Internet*. Mexican SAT-mandated digital tax invoice. | `CfdiInvoice` |
| **PAC** | *Proveedor Autorizado de Certificación*. SAT-authorized CFDI stamping provider. Primary: Finkok. Fallback: SW Sapien. | `IPacAdapter` |
| **RFC** | *Registro Federal de Contribuyentes*. Mexican taxpayer identifier. Required in a Mexican `TaxProfile`. | `TaxProfile.rfc` |
| **Razón social** | Legal business name as registered with SAT. Required in a Mexican `TaxProfile`. | `TaxProfile.legalName` |
| **Régimen fiscal** | Tax regime code from SAT catalog. Required in a Mexican `TaxProfile`. | `TaxProfile.taxRegimeCode` |
| **Uso CFDI** | Usage code for a CFDI (e.g., `G03 Gastos en general`). Required at issuance time. | `CfdiInvoice.usoCfdi` |
| **Clave ProdServ** | SAT product/service code used on each invoice line. | `CfdiLine.claveProdServ` |
| **Forma de pago** | Payment form code (e.g., `99 Por definir` for consolidated invoices). | `CfdiInvoice.formaPago` |
| **Acuse** | Acknowledgement document returned by SAT upon CFDI stamping or cancellation. | `CfdiInvoice.acuseXml` |

## Geography (Mexico)

| Term (es-MX) | Definition | Code Equivalent |
|---|---|---|
| **Código postal** | Postal code (5 digits in Mexico). | `Address.postalCode` |
| **Colonia** | Neighborhood / subdivision within a municipality. | `Address.colonia` |
| **Municipio** | Municipality / city. | `Address.municipality` |
| **Entidad federativa** | State / federal entity (e.g., Jalisco, CDMX). | `Address.state` |

## Naming Rules

1. **UI labels and user-facing text** use the Mexican-Spanish term (guía, tarifa, paquetería).
2. **Code identifiers** (classes, variables, DB columns) use the English equivalent listed above.
3. **API responses** use English field names; the frontend i18n layer translates for display.
4. When a new domain term enters the product vocabulary, add it here before using it in code or specs.
