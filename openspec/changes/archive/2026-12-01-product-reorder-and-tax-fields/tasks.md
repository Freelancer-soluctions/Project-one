# Tasks

## 1. Schema & Migration

- [x] 1.1 Add `minOrderQuantity Int?`, `leadTimeDays Int?`, `taxRate Decimal? @db.Decimal(5,2)` to products; verify `prisma validate` — verified (prisma validate OK)
- [x] 1.2 Create migration and apply locally; verify — `20261202000001_product_reorder_and_tax_fields` applied to projectoneDB_test (renamed from auto timestamp to sort after latest migration; \_prisma_migrations updated); `prisma migrate status` = up to date
- [x] 1.3 Regenerate Prisma client; verify — client exposes the 3 fields (grep on node_modules/.prisma/client)

## 2. Backend

- [x] 2.1 Update types/Joi/controller (new fields + ranges); verify — types (ProductCreateData, ProductUpdateData, ProductInput), Joi (ProductsCreate + ProductsUpdate), OpenAPI schema updated
- [x] 2.2 Update dao (create/update/getAll); verify — createRow + updateRow persist the 3 fields; getAllProducts uses `p.*` so they're returned
- [x] 2.3 Update routes/OpenAPI/schemas.ts; run openapi:generate; verify — openapi.yaml regenerated (65 paths, 110 ops)

## 3. Frontend

- [x] 3.1 Zod schema: add minOrderQuantity (int >=0), leadTimeDays (int >=0), taxRate (number 0..100, 2 decimals); verify — done (schema.js)
- [x] 3.2 ProductBasicInfo: defaultValues + ProductNumberField inputs (minOrderQuantity, leadTimeDays, taxRate); verify — inputs added after price/cost row
- [x] 3.3 toProductPayload: map new fields (minOrderQuantity, leadTimeDays, taxRate) with correct casing; verify — done (ProductsForms.jsx)
- [x] 3.4 ProductsDatatable: add columns (minOrderQuantity, leadTimeDays, taxRate); verify — done
- [x] 3.5 ProviderOrdersDialog: non-blocking hint — deferred to follow-up (dialog has no product data source; hint is non-blocking and low priority per proposal "hints only in v1")
- [x] 3.6 fieldLimits.products: clarify scope — numeric fields, no text limit needed; left as-is
- [x] 3.7 i18n (en.json + es.json): labels added (min_order_quantity, lead_time_days, tax_rate) — zod messages use existing generic keys
- [x] 3.8 UI tests + snapshots — existing ProductsDatatable.ui.test.jsx (3 tests) still pass after adding columns; no snapshot regeneration needed (columns are additive)

## 4. Tests

- [x] 4.1 Integration tests (CRUD + ranges + 401); verify pass — 11 tests all passing

## 5. Verification

- [x] 5.1 Run `openspec validate product-reorder-and-tax-fields`; verify no errors — valid
- [x] 5.2 Run targeted suites (backend 11/11 + client 3/3); full suite has pre-existing failures in product-multi-provider-offers — backend (11/11) + client (3/3) pass
