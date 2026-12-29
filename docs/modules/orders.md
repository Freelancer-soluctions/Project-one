# Módulo: Orders (Helpers de pedidos) — Server-only

> Documentación técnica **actualizada** del módulo **Orders**.
> arc42 / C4 / IEEE 1016 · Backend-only (módulo de utilidades compartidas).
> Backend: `apps/server/src/modules/orders/` (TypeScript). Client: **no existe** (`No aplica`).
> **Estado real**: módulo helper sin rutas; reglas y validadores compartidos por `clientOrder` y `providerOrder`. Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                             |
| ---------------- | ----------------------------------------------------------------- |
| **Módulo**       | `orders` (helpers compartidos; no es un módulo HTTP)              |
| **Estado real**  | Operativo como librería interna; sin controller/service/dao/rutas |
| **Path Server**  | `apps/server/src/modules/orders/` (`.ts`)                         |
| **Path Client**  | No aplica (no existe módulo cliente `orders`)                     |
| **Base URL API** | No aplica (no monta rutas)                                        |
| **Mounted at**   | No aplica (importado por `clientOrder` y `providerOrder`)         |

---

## 2. Introducción y Objetivos

Centraliza las **reglas de dominio compartidas** entre los pedidos de cliente (`clientOrder`) y pedidos a proveedor (`providerOrder`):

- **Ciclo de vida forward-only** de pedidos (`PENDING → PROCESSING → SHIPPED → RECEIVED → COMPLETED`, con `CANCELLED` desde cualquier estado no terminal) — RN-ORD-002/003/010/011.
- **Cálculo exacto de totales** con `Prisma.Decimal` (`computeDetailsTotal`) — RN-ORD-002.
- **Validador de dinero** Joi (`money`): ≥ 0 y máximo 2 decimales, sin redondeo silencioso — RN-ORD-001.
- **Estados que fijan `deliveredOn`**: `RECEIVED`, `COMPLETED` — RN-ORD-005.

**Funcionalidades operativas hoy:** las tres utilidades (`orderLifecycle`, `money.joi`) con test unitario del lifecycle.

---

## 3. Contexto y Alcance

```
clientOrder/schemas ──▶ orders/money.joi
clientOrder/service+dao ──▶ orders/orderLifecycle (assertValidStatusTransition, computeDetailsTotal, DELIVERED_STATUSES)
providerOrder/schemas+service+dao ──▶ orders/orderLifecycle, orders/money.joi
```

**In-Scope**: transiciones de estado, totales decimales, validación de dinero, constantes de estado.
**Out-of-Scope**: persistencia (vive en `clientOrder`/`providerOrder`), endpoints HTTP, conversión a venta/compra, autorización.

---

## 4. Restricciones

| ID   | Restricción                                                                      |
| ---- | -------------------------------------------------------------------------------- |
| C-01 | TypeScript estricto (`tsconfig` composite)                                       |
| C-02 | Prisma `Decimal` para aritmética monetaria (base-10 exacta)                      |
| C-03 | Joi para validación de dinero (sin `precision()` de Joi por redondeo silencioso) |
| C-04 | Transiciones **forward-only**; `COMPLETED` y `CANCELLED` terminales              |
| C-05 | Reenviar el estado actual es no-op (no transición)                               |

---

## 5. Stack Tecnológico

TypeScript, Prisma (`Prisma.Decimal`, `Prisma.sql` en helpers), Joi, `ClientError` (respuestas HTTP 400).

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/orders/
├── orderLifecycle.ts             # ORDER_STATUSES, DELIVERED_STATUSES, assertValidStatusTransition, computeDetailsTotal, PricedDetailLine
├── orderLifecycle.unit.test.ts   # 83 LOC pruebas unitarias
└── money.joi.ts                  # money (Joi validator compartido)
```

No es un módulo de capas: no tiene `routes.ts`, `controller.ts`, `service.ts`, `dao.ts`, `types.ts` ni `schemas/` propias.

---

## 7. Building Blocks — Server

### `orderLifecycle.ts`

- `ORDER_STATUSES = ['PENDING','PROCESSING','SHIPPED','RECEIVED','COMPLETED','CANCELLED']`.
- `OrderStatusValue` (unión literal).
- `ALLOWED_TRANSITIONS` (privado):
  - `PENDING → [PROCESSING, CANCELLED]`
  - `PROCESSING → [SHIPPED, CANCELLED]`
  - `SHIPPED → [RECEIVED, CANCELLED]`
  - `RECEIVED → [COMPLETED, CANCELLED]`
  - `COMPLETED → []`, `CANCELLED → []`
- `DELIVERED_STATUSES = ['RECEIVED','COMPLETED']`.
- `assertValidStatusTransition(from, to)`: no-op si `from === to`; si no está permitida lanza `ClientError 400 'Invalid status transition from X to Y'`.
- `computeDetailsTotal(details)`: reduce con `new Prisma.Decimal(price).mul(quantity)` iniciando en `Decimal(0)`; **sin redondeo** y exacto para `Decimal(18,2)`.
- `PricedDetailLine`: `{ quantity: number|string; price: number|string }`.

### `money.joi.ts`

- `money = Joi.number().min(0).custom(...)`: comprueba `|round(v*100) - v*100| < 1e-9`; si no, `helpers.error('any.invalid')` (en vez de redondear).
- Usado por `clientOrder.joi.ts` y `providerOrder.joi.ts` para `unitPrice`.

### Tests

- `orderLifecycle.unit.test.ts` (83 LOC): cubre transiciones válidas/inválidas, no-op y cálculo de totales.

---

## 8. Building Blocks — Client

**No aplica** (no existe módulo cliente `orders`). Las reglas equivalentes en cliente viven duplicadas en `clientOrder/utils/schema.js` (`ORDER_STATUSES`, `hasAtMostTwoDecimals`).

---

## 9. Modelo de Datos

**No aplica** — sin modelos Prisma propios. Los modelos `clientOrder`, `clientOrderDetail`, `providerOrder`, `providerOrderDetail` pertenecen a sus módulos; `orders` solo opera sobre valores.

---

## 10. Contratos de API

**No aplica** — sin endpoints. Sus validadores se aplican dentro de los contratos de `clientOrder` y `providerOrder`.

---

## 11. Validación

### Joi — `money.joi.ts`

`money`: número ≥ 0 con máximo 2 decimales exactos (falla con `any.invalid` si más decimales). Consumido por los schemas de detalle de `clientOrder` y `providerOrder`.

### Reglas — `orderLifecycle.ts`

`assertValidStatusTransition`: valida transición; lanza 400.

**Mismatch conocido (duplicación):** el cliente `clientOrder/utils/schema.js` redeclara `ORDER_STATUSES` y la precisión de 2 decimales; `providerOrder` también. Cualquier cambio debe replicarse manualmente (riesgo de drift).

---

## 12. Seguridad

**Limpio (verificado):**

- Módulo puro de dominio: sin I/O, sin acceso a BD, sin superficie HTTP.
- Uso de `Prisma.Decimal` evita errores de coma flotante en dinero.
- `ClientError 400` para transiciones inválidas (rechazo explícito, fail-closed).

**Hallazgos:**

- Sin hallazgos de seguridad propios (no expone endpoints ni datos).
- **[LOW] A04** — Sin validación de estado `CANCELLED` en create (lo controla cada módulo consumidor).

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL / HIGH

Ninguno identificado.

### MEDIUM

- **M-1** `[design]` — Reglas de lifecycle y dinero **duplicadas** en el cliente (`clientOrder/utils/schema.js`) y en `providerOrder` cliente/server schemas; riesgo de divergencia entre UI y API. Fix: documentar como contrato compartido y cubrir con test de contrato.

### LOW / NIT

- **LOW** — `computeDetailsTotal` usa `Number(line.quantity)` (los quantities son enteros por Joi; aceptable) pero no valida enteros si se llama fuera de Joi.
- **LOW** — `money` no comprueba rango superior (p. ej. `Decimal(18,2)`); un valor enorme pasa Joi y falla en BD.
- **NIT** — `orderLifecycle.ts` importa `Prisma` solo para `Decimal`; acopla el helper al ORM.
- **NIT** — `money.joi.ts` no exporta constante `MAX_DECIMALS`.

### Reglas de negocio (invariantes)

| #   | Regla                                              | Cumple?                                             |
| --- | -------------------------------------------------- | --------------------------------------------------- |
| R1  | `total = sum(price × quantity)` con Decimal exacto | ✅ `computeDetailsTotal`                            |
| R2  | Dinero ≥ 0 y ≤ 2 decimales, sin redondeo           | ✅ `money`                                          |
| R3  | Transiciones forward-only                          | ✅ `ALLOWED_TRANSITIONS`                            |
| R4  | `COMPLETED`/`CANCELLED` terminales                 | ✅                                                  |
| R5  | Reenviar mismo estado = no-op                      | ✅                                                  |
| R6  | `RECEIVED`/`COMPLETED` fijan `deliveredOn`         | ✅ `DELIVERED_STATUSES` (aplicado por consumidores) |
| R7  | Transición inválida responde 400                   | ✅ `ClientError(..., 400)`                          |

---

## 14. Cobertura y Tests

- **Server**: `orderLifecycle.unit.test.ts` (83 LOC). Cobertura indirecta vía `tests/integration/orders/orders-endpoints.integration.test.ts`, `orders-validation.integration.test.ts`, `src/modules/clientOrder/clientOrder-service.unit.test.ts`, `src/modules/providerOrder/providerOrder-service.unit.test.ts`.
- **Client / E2E**: no aplica al módulo; los consumidores tienen sus propias pruebas.

---

## 15. Seguridad y Permisos (detalle)

**No aplica** — el módulo no define rutas ni RBAC. La autorización de operaciones sobre pedidos vive en `clientOrder/routes.ts` y `providerOrder/routes.ts` (`ADMIN`/`MANAGER` + permisos `can*ClientOrder`/`can*ProviderOrder`).

---

## 16. Glosario

| Término                | Definición                                           |
| ---------------------- | ---------------------------------------------------- |
| **orderStatus**        | Enum compartido de estado de pedidos                 |
| **Forward-only**       | Solo se avanza en la secuencia; no se retrocede      |
| **DELIVERED_STATUSES** | Estados que marcan entrega (`RECEIVED`, `COMPLETED`) |
| **money (Joi)**        | Validador de importe ≥ 0, ≤ 2 decimales exactos      |
| **Decimal**            | Tipo Prisma para aritmética monetaria exacta         |

---

## 17. Apéndices

### Archivos (LOC)

```
SERVER: orderLifecycle.ts (86), money.joi.ts (16), orderLifecycle.unit.test.ts (83)
CLIENT: no aplica
```

### Middleware Stack (global, app.ts)

No aplica al módulo. Sus helpers se ejecutan dentro de las request de `clientOrder`/`providerOrder` (bajo `verifyToken`, RBAC y Joi de esos routers).

### Referencias

- `apps/server/src/modules/clientOrder/` (consumidor)
- `apps/server/src/modules/providerOrder/` (consumidor)
- `docs/application-context.md` §8
- `openspec/changes/` relacionado con `client-order`/`provider-order` lifecycle
