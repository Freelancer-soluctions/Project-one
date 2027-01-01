# Tasks

> Nota: `news` ya está documentado (2026-12-28) con la plantilla canónica de 17 secciones y se usa como referencia; no se re-documenta. Los 7 módulos ya documentados por el change superseded `2026-04-19-document-system-modules` (auth, permission, users, products, stock, inventoryMovement, sales) se regeneran con la plantilla de 17 secciones.

## Batch 1 — Core de acceso y usuarios

- [x] 1.1 Analizar y documentar `auth` (server + client) → `docs/modules/auth.md`
- [x] 1.2 Analizar y documentar `permission` (server + client) → `docs/modules/permission.md`
- [x] 1.3 Analizar y documentar `security` (server-only) → `docs/modules/security.md`
- [x] 1.4 Analizar y documentar `users` (server + client) → `docs/modules/users.md`

## Batch 2 — Inventario y stock

- [x] 2.1 Analizar y documentar `products` (server + client) → `docs/modules/products.md`
- [x] 2.2 Analizar y documentar `stock` (server + client) → `docs/modules/stock.md`
- [x] 2.3 Analizar y documentar `warehouse` (server + client) → `docs/modules/warehouse.md`
- [x] 2.4 Analizar y documentar `inventoryMovement` (server + client) → `docs/modules/inventoryMovement.md`

## Batch 3a — Comercial (parte 1)

- [x] 3.1 Analizar y documentar `sales` (server + client) → `docs/modules/sales.md`
- [x] 3.2 Analizar y documentar `orders` (server-only) → `docs/modules/orders.md`
- [x] 3.3 Analizar y documentar `clientOrder` (server + client) → `docs/modules/clientOrder.md` — verificar mount en routes/v1/index.ts (INDEX.md afirma "no backend")
- [x] 3.4 Analizar y documentar `clients` (server + client) → `docs/modules/clients.md`

## Batch 3b — Comercial (parte 2)

- [x] 3.5 Analizar y documentar `purchase` (server + client) → `docs/modules/purchase.md`
- [x] 3.6 Analizar y documentar `providerOrder` (server + client) → `docs/modules/providerOrder.md` — verificar mount en routes/v1/index.ts (INDEX.md afirma "no backend")
- [x] 3.7 Analizar y documentar `providers` (server + client) → `docs/modules/providers.md`

## Batch 4a — RRHH (parte 1)

- [x] 4.1 Analizar y documentar `employees` (server + client) → `docs/modules/employees.md`
- [x] 4.2 Analizar y documentar `payroll` (server + client) → `docs/modules/payroll.md`
- [x] 4.3 Analizar y documentar `attendance` (server + client) → `docs/modules/attendance.md`
- [x] 4.4 Analizar y documentar `vacation` (server + client) → `docs/modules/vacation.md`

## Batch 4b — RRHH (parte 2)

- [x] 4.5 Analizar y documentar `departments` (server-only) → `docs/modules/departments.md`
- [x] 4.6 Analizar y documentar `positions` (server-only) → `docs/modules/positions.md`
- [x] 4.7 Analizar y documentar `performanceEvaluation` (server + client) → `docs/modules/performanceEvaluation.md`

## Batch 5a — Colaboración y configuración (parte 1)

- [x] 5.1 Analizar y documentar `events` (server + client) → `docs/modules/events.md`
- [x] 5.2 Analizar y documentar `notes` (server + client) → `docs/modules/notes.md`
- [x] 5.3 Analizar y documentar `expenses` (server + client) → `docs/modules/expenses.md`
- [x] 5.4 Analizar y documentar `settings` (server + client) → `docs/modules/settings.md`

## Batch 5b — Client-only y misceláneos

- [x] 5.5 Analizar y documentar `employeeCatalogs` (client-only) → `docs/modules/employeeCatalogs.md`
- [x] 5.6 Analizar y documentar `settingsProductCategories` (client-only) → `docs/modules/settingsProductCategories.md`
- [x] 5.7 Analizar y documentar `home` (client-only) → `docs/modules/home.md`

## Batch 6 — Cierre

- [x] 6.1 Actualizar `docs/modules/INDEX.md` con inventario consolidado full-stack, links válidos, corrección del claim "no backend" para clientOrder/providerOrder, y fecha de revisión
- [x] 6.2 Verificar que todos los `docs/modules/*.md` existen, siguen la plantilla de 17 secciones (o marcan `No aplica`), tienen fecha de revisión, y que los links del INDEX son válidos
- [x] 6.3 Commit firmado y con signoff DCO (`git commit -S -s`) — nunca `--no-verify`; (opcional) PR con `gh`
