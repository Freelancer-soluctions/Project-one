# Modules Index

Índice de módulos del sistema. Cada documento consolida frontend (React) y backend (Express) en un único SDD (Software Design Description) con la plantilla canónica de 17 secciones (arc42 / C4 / IEEE 1016, referencia `news.md`).

> **30 módulos documentados** (29 regenerados/creados + `news` como referencia). Última revisión: **2026-12-28**.

## Inventario consolidado

| Módulo                    | Tipo        | Server                                                | Client                                               | Mount API                        | Doc                                                          |
| ------------------------- | ----------- | ----------------------------------------------------- | ---------------------------------------------------- | -------------------------------- | ------------------------------------------------------------ |
| auth                      | Full-stack  | `apps/server/src/modules/auth/`                       | `apps/client/src/modules/auth/`                      | `/api/v1/auth`                   | [auth.md](auth.md)                                           |
| permission                | Full-stack  | `apps/server/src/modules/permission/`                 | `apps/client/src/modules/permission/`                | `/api/v1/permission`             | [permission.md](permission.md)                               |
| security                  | Server-only | `apps/server/src/modules/security/`                   | —                                                    | `/api/v1/security`               | [security.md](security.md)                                   |
| users                     | Full-stack  | `apps/server/src/modules/users/`                      | `apps/client/src/modules/users/`                     | `/api/v1/users`                  | [users.md](users.md)                                         |
| products                  | Full-stack  | `apps/server/src/modules/products/`                   | `apps/client/src/modules/products/`                  | `/api/v1/products`               | [products.md](products.md)                                   |
| stock                     | Full-stack  | `apps/server/src/modules/stock/`                      | `apps/client/src/modules/stock/`                     | `/api/v1/stock`                  | [stock.md](stock.md)                                         |
| warehouse                 | Full-stack  | `apps/server/src/modules/warehouse/`                  | `apps/client/src/modules/warehouse/`                 | `/api/v1/warehouse`              | [warehouse.md](warehouse.md)                                 |
| inventoryMovement         | Full-stack  | `apps/server/src/modules/inventoryMovement/`          | `apps/client/src/modules/inventoryMovement/`         | `/api/v1/inventory-movement`     | [inventoryMovement.md](inventoryMovement.md)                 |
| sales                     | Full-stack  | `apps/server/src/modules/sales/`                      | `apps/client/src/modules/sales/`                     | `/api/v1/sales`                  | [sales.md](sales.md)                                         |
| orders                    | Server-only | `apps/server/src/modules/orders/`                     | —                                                    | (helper interno)                 | [orders.md](orders.md)                                       |
| clientOrder               | Full-stack  | `apps/server/src/modules/clientOrder/`                | `apps/client/src/modules/clientOrder/`               | `/api/v1/clientOrder`            | [clientOrder.md](clientOrder.md)                             |
| clients                   | Full-stack  | `apps/server/src/modules/clients/`                    | `apps/client/src/modules/clients/`                   | `/api/v1/clients`                | [clients.md](clients.md)                                     |
| purchase                  | Full-stack  | `apps/server/src/modules/purchase/`                   | `apps/client/src/modules/purchase/`                  | `/api/v1/purchases`              | [purchase.md](purchase.md)                                   |
| providerOrder             | Full-stack  | `apps/server/src/modules/providerOrder/`              | `apps/client/src/modules/providerOrder/`             | `/api/v1/providerOrder`          | [providerOrder.md](providerOrder.md)                         |
| providers                 | Full-stack  | `apps/server/src/modules/providers/`                  | `apps/client/src/modules/providers/`                 | `/api/v1/providers`              | [providers.md](providers.md)                                 |
| employees                 | Full-stack  | `apps/server/src/modules/employees/`                  | `apps/client/src/modules/employees/`                 | `/api/v1/employees`              | [employees.md](employees.md)                                 |
| payroll                   | Full-stack  | `apps/server/src/modules/payroll/`                    | `apps/client/src/modules/payroll/`                   | `/api/v1/payroll`                | [payroll.md](payroll.md)                                     |
| attendance                | Full-stack  | `apps/server/src/modules/attendance/`                 | `apps/client/src/modules/attendance/`                | `/api/v1/attendance`             | [attendance.md](attendance.md)                               |
| vacation                  | Full-stack  | `apps/server/src/modules/vacation/`                   | `apps/client/src/modules/vacation/`                  | `/api/v1/vacation`               | [vacation.md](vacation.md)                                   |
| departments               | Server-only | `apps/server/src/modules/departments/`                | UI en `employeeCatalogs`                             | `/api/v1/departments`            | [departments.md](departments.md)                             |
| positions                 | Server-only | `apps/server/src/modules/positions/`                  | UI en `employeeCatalogs`                             | `/api/v1/positions`              | [positions.md](positions.md)                                 |
| performanceEvaluation     | Full-stack  | `apps/server/src/modules/performanceEvaluation/`      | `apps/client/src/modules/performanceEvaluation/`     | `/api/v1/performance-evaluation` | [performanceEvaluation.md](performanceEvaluation.md)         |
| events                    | Full-stack  | `apps/server/src/modules/events/` (incl. `attendee/`) | `apps/client/src/modules/events/`                    | `/api/v1/events`                 | [events.md](events.md)                                       |
| notes                     | Full-stack  | `apps/server/src/modules/notes/`                      | `apps/client/src/modules/notes/`                     | `/api/v1/notes`                  | [notes.md](notes.md)                                         |
| expenses                  | Full-stack  | `apps/server/src/modules/expenses/`                   | `apps/client/src/modules/expenses/`                  | `/api/v1/expenses`               | [expenses.md](expenses.md)                                   |
| settings                  | Full-stack  | `apps/server/src/modules/settings/`                   | `apps/client/src/modules/settings/`                  | `/api/v1/settings`               | [settings.md](settings.md)                                   |
| employeeCatalogs          | Client-only | — (usa `/positions`, `/departments`)                  | `apps/client/src/modules/employeeCatalogs/`          | —                                | [employeeCatalogs.md](employeeCatalogs.md)                   |
| settingsProductCategories | Client-only | — (usa `/settings/product/categories`)                | `apps/client/src/modules/settingsProductCategories/` | —                                | [settingsProductCategories.md](settingsProductCategories.md) |
| home                      | Client-only | —                                                     | `apps/client/src/modules/home/`                      | —                                | [home.md](home.md)                                           |
| news                      | Full-stack  | `apps/server/src/modules/news/`                       | `apps/client/src/modules/news/`                      | `/api/v1/news`                   | [news.md](news.md)                                           |

> Nota de montaje: `apps/server/src/routes/v1/index.ts` monta `clientOrder` (`/clientOrder`) y `providerOrder` (`/providerOrder`); ambos tienen backend completo. La afirmación previa de este índice ("no backend en absoluto") era **falsa** y queda corregida.

## Por área

### Dashboard & Layout

- [Home](home.md) — Layout principal con sidebar, navbar, tarjetas de acceso y widgets de resumen (client-only)

### Core System

- [Auth](auth.md) — Autenticación JWT, login/register, refresh token
- [Permission](permission.md) — Permisos laborales de empleados (licencias, enfermedad, maternidad, asuntos personales)
- [Users](users.md) — Gestión de usuarios con roles RBAC y permisos granulares
- [Security](security.md) — Endpoint de reportes CSP (server-only)
- [Settings](settings.md) — Configuración de visualización, idioma y recordatorios + categorías de producto
- [Settings Product Categories](settingsProductCategories.md) — UI de categorías de producto (client-only, embebida en Settings)

### Inventory & Products

- [Products](products.md) — CRUD de productos con SKU, categorías, proveedores y atributos dinámicos
- [Stock](stock.md) — Control de stock por producto/almacén/lote con alertas
- [Inventory Movement](inventoryMovement.md) — Movimientos de inventario (entrada/salida/transferencia/ajuste)
- [Warehouse](warehouse.md) — Almacenes con CRUD y estados operativos

### Sales & Purchases

- [Sales](sales.md) — Ventas con items y totales
- [Orders](orders.md) — Helper server-only de órdenes
- [Client Orders](clientOrder.md) — Pedidos de clientes (backend montado en `/api/v1/clientOrder`)
- [Provider Orders](providerOrder.md) — Órdenes de compra a proveedores (backend montado en `/api/v1/providerOrder`)
- [Purchase](purchase.md) — Compras registradas
- [Clients](clients.md) — Catálogo de clientes
- [Providers](providers.md) — Catálogo de proveedores

### RRHH

- [Employees](employees.md) — Empleados con datos sensibles cifrados y vinculación con usuarios
- [Employee Catalogs](employeeCatalogs.md) — UI de catálogos de puestos y departamentos (client-only)
- [Departments](departments.md) — Catálogo de departamentos (server-only)
- [Positions](positions.md) — Catálogo de puestos (server-only)
- [Attendance](attendance.md) — Asistencia y horas trabajadas
- [Payroll](payroll.md) — Nóminas con cálculo de neto server-side e importes cifrados
- [Vacation](vacation.md) — Vacaciones con saldo anual, aprobación trazable y devengo
- [Performance Evaluation](performanceEvaluation.md) — Evaluaciones de desempeño

### Content & Communication

- [Events](events.md) — Eventos con RSVP, cupo/waitlist, soft delete/restore, iCal y recordatorios
- [Notes](notes.md) — Notas Kanban con columnas, hashtags, menciones y favoritos
- [News](news.md) — Noticias con ciclo de vida ACTIVE→PENDING→CLOSED

### Finance

- [Expenses](expenses.md) — Gastos empresariales categorizados (`expenseCategory` enum de Prisma)

---

## Convenciones transversales

| Aspecto      | Patrón                                                                                   |
| ------------ | ---------------------------------------------------------------------------------------- |
| Arquitectura | `routes → controller → service → dao`                                                    |
| ORM          | Prisma ORM + `$queryRaw` (listados paginados; descifrado con `decryptResults`)           |
| Auth         | `verifyToken` global + `checkRoleAuthOrPermisssion` por endpoint                         |
| User ID      | `req.userId` en controller/middleware                                                    |
| Pagination   | `getSafePagination({page, limit})` (cap 100)                                             |
| Validation   | Joi (server) + Zod (client)                                                              |
| State mgmt   | Redux Toolkit + RTK Query                                                                |
| Cifrado      | AES-GCM a nivel de campo vía middleware Prisma (`encription-prisma-middleware.ts`)       |
| Date format  | `date-fns`                                                                               |
| i18n         | `react-i18next` (cliente)                                                                |
| Plantilla    | 17 secciones canónicas por módulo (referencia `news.md`), fecha de revisión en metadatos |

## Módulos con bugs conocidos

Estado verificado contra código **2026-12-28**. Detalle completo por módulo en §13 de cada doc.

| Módulo                | Bug / hallazgo                                                                                                        | Severidad | Estado    |
| --------------------- | --------------------------------------------------------------------------------------------------------------------- | --------- | --------- |
| Auth                  | Signup roto (falta `await encryptPassword` + mismatch schema/modelo); sin ruta de logout                              | HIGH      | Abierto   |
| Users                 | Alta sin password/hash y `lastUpdatedBy` mal referenciado                                                             | HIGH      | Abierto   |
| Expenses              | Enum de categoría espacio vs guion (`BANK FEES` vs `BANK_FEES`) → **resuelto**: Joi usa `BANK_FEES`, igual que Prisma | —         | Resuelto  |
| Expenses              | Filtros de fecha/importe: verificar mapeo `fromDate/toDate`/`minTotal/maxTotal` → DAO (posible ignorados)             | MEDIUM    | Abierto   |
| Vacation              | `createdBy`/`updatedBy` nunca seteados → **resuelto**: controller/service fijan `req.userId`                          | —         | Resuelto  |
| Vacation              | Borrar vacación APPROVED no restaura saldo; sin anti-solapamiento                                                     | MEDIUM    | Abierto   |
| Payroll               | `ILIKE` en columnas Int (month, year) → **resuelto** (igualdad en `payroll/dao.ts`)                                   | —         | Resuelto  |
| Payroll               | Sin UNIQUE `(employeeId, month, year)`; nómina `PAID` editable/borrable                                               | MEDIUM    | Abierto   |
| PerformanceEvaluation | URL mismatch cliente/servidor → **resuelto** (montado `/performance-evaluation`)                                      | —         | Resuelto  |
| PerformanceEvaluation | Filtros `fromDate`/`toDate` ignorados (DAO espera `startDate`/`endDate`)                                              | HIGH      | Abierto   |
| Attendance            | `workedHours` `.int()` en cliente vs Decimal(18,2) en servidor; sin UNIQUE `(employeeId, date)`                       | HIGH/MED  | Abierto   |
| Notes                 | IDOR: `PATCH/DELETE /notes/:id` y `PATCH /noteColumn` sin ownership                                                   | HIGH      | Abierto   |
| Settings              | IDOR: `GET /settings/:id` sin ownership; upserts `/language/` y `/display/` aceptan `id` ajeno                        | HIGH      | Abierto   |
| Events                | `updateEventById` no actualiza FK `type` → **resuelto** (`events-model-hardening`)                                    | —         | Resuelto  |
| Events                | Validación `HYBRID` divergente cliente/servidor en edición; UI sin restore/iCal                                       | MEDIUM    | Abierto   |
| Notes                 | `updateNoteById` recursiva para `hasMentions: true` → **resuelto** (llama a `notesDao.updateNoteById`)                | —         | Resuelto  |
| ProviderOrder         | "No hay backend" → **falso**: módulo backend montado en `/api/v1/providerOrder`                                       | —         | Corregido |
| ClientOrder           | "No hay backend" → **falso**: módulo backend montado en `/api/v1/clientOrder`                                         | —         | Corregido |
| Products              | `/products/productsFilters` 404 y GET `/` duplicado                                                                   | MEDIUM    | Abierto   |
| Stock                 | GET `/` duplicado; filtros sin paginación en Joi                                                                      | MEDIUM    | Abierto   |
| InventoryMovement     | Cliente `/inventory-movements` vs servidor `/inventory-movement`; create sin `createdBy/createdOn`                    | HIGH/MED  | Abierto   |
| Sales / Purchase      | `total` confiado del cliente; `.int()` rechaza decimales; sin movimientos de inventario al crear                      | HIGH/MED  | Abierto   |
| Clients               | Búsqueda `ILIKE` sin `%` (no filtra como se espera)                                                                   | LOW/MED   | Abierto   |
| Home                  | Enlace `reports` sin ruta ni backend (404)                                                                            | MEDIUM    | Abierto   |
| Transversal           | Bypass ADMIN en `verifyRole.ts` (`isAdmin`/`roleId===1`/`jwtId===1`)                                                  | LOW       | Abierto   |
| Transversal           | Rate limiter general no registrado                                                                                    | MEDIUM    | Abierto   |

## Documentos relacionados

- [Application Context](../application-context.md)
- [Testing Architecture](../quality/testing-architecture.md)
- [Code Style](../quality/code-style.md)
- [SSE Notification Guide](../architecture/sse-notification-guide.md)
