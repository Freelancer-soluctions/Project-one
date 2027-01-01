# Módulo: Products (Productos) — Server + Client

> Documentación técnica **actualizada** del módulo **Products**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/products/` (TypeScript). Client: `apps/client/src/modules/products/`.
> **Estado real**: listado + CRUD + ofertas multíproveedor operativos; endpoints de filtros y ruta `/productsFilters` desalineados (ver §13). Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                         |
| ---------------- | ----------------------------------------------------------------------------- |
| **Módulo**       | `products`                                                                    |
| **Estado real**  | CRUD operativo · Ofertas y atributos operativos · Filtros con ruta rota (H-1) |
| **Path Server**  | `apps/server/src/modules/products/` (`.ts`)                                   |
| **Path Client**  | `apps/client/src/modules/products/` (`.jsx`, `.js`)                           |
| **Base URL API** | `/api/v1/products`                                                            |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:37` → `router.use('/products', products)` |

---

## 2. Introducción y Objetivos

Catálogo de **productos** con SKU único, categoría, proveedor, estado, precio/coste, barcode, atributos dinámicos y **ofertas por proveedor** (`productProviderOffer`, una por proveedor, con oferta primaria). Incluye pistas de reposición (`minOrderQuantity`, `leadTimeDays`) y `taxRate` (informativo, no se aplica a totales).

**Funcionalidades previstas:**

- Listado paginado con filtros (`name`, `statusCode`, `productProviderCode`, `productCategoryCode`).
- CRUD de productos.
- Catálogos de estados, categorías y proveedores.
- Atributos por producto (listar, guardar por transacción, borrar por id).
- Ofertas multíproveedor: listar, crear (409 si existe), borrar, marcar primaria (transacción).
- Búsqueda por SKU/barcode.

**Funcionalidades operativas hoy:** todas, salvo el endpoint de filtros del cliente que apunta a una ruta inexistente (§13 H-1).

---

## 3. Contexto y Alcance

```
[Admin/Manager/User] ──JWT+CSRF──▶ products ──▶ /api/v1/products
                                       ├── N:1 ──▶ productCategories
                                       ├── N:1 ──▶ productProviders (opcional)
                                       ├── N:1 ──▶ productStatus
                                       ├── 1:N ──▶ productAttributes
                                       ├── 1:N ──▶ productProviderOffer (primaryOfferId)
                                       └── 1:N ──▶ stock / inventoryMovement / purchaseDetail / saleDetail / *OrderDetail
```

**In-Scope**: catálogo, CRUD, categorías/estados/proveedores, atributos, ofertas multíproveedor, filtros, paginación, RBAC.
**Out-of-Scope**: stock (módulo `stock`), compras/ventas (descuentan stock), cálculo de impuestos (taxRate solo informativo), gestión de categorías (CRUD en `settingsProductCategories`).

---

## 4. Restricciones

| ID   | Restricción                                                                 |
| ---- | --------------------------------------------------------------------------- |
| C-01 | PostgreSQL + Prisma ORM (listado y count con `$queryRaw`)                   |
| C-02 | Express + React + RTK Query                                                 |
| C-03 | `verifyToken` en todo el router                                             |
| C-04 | Roles permitidos: ADMIN, MANAGER, USER + permisos `can*Product`             |
| C-05 | `sku` UNIQUE (≤16), `barCode` UNIQUE (≤25)                                  |
| C-06 | `price`/`cost` Decimal(10,2) > 0; `taxRate` 0..100 (2 decimales, default 0) |
| C-07 | Al menos `productProviderId` u `offers` en create (`.or(...)`)              |
| C-08 | Oferta única por `(productId, providerId)` (`@@unique`)                     |
| C-09 | Paginación con `getSafePagination` (cap 100)                                |

---

## 5. Stack Tecnológico

Express, Prisma (`$queryRaw`, `$transaction`), PostgreSQL, Joi, React, RTK Query, React Hook Form + Zod, react-i18next, shadcn/ui, `date-fns`.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/products/
├── types.ts                    # ProductRecord/ListItem, filtros, inputs, offers
├── dao.ts                      # listado raw + count, catálogos, create/update/delete, atributos, ofertas
├── service.ts                  # paginación, reglas de ofertas/primaria, atributos, transacciones
├── controller.ts               # ~13 handlers
├── routes.ts                   # 14 rutas + RBAC + Joi
└── schemas/products.joi.ts     # ProductsCreate/Filters/Update, ProductAttributes, ProductOffer(Create|Update)

apps/client/src/modules/products/
├── api/productsAPI.js          # endpoints productos + atributos (tag Products/ProductAttributes)
├── pages/Products.jsx, ProductsForms.jsx
├── components/ProductsDatatable.jsx, ProductsFiltersForm.jsx,
│              ProductBasicInfo.jsx (631 LOC), ProductAttributes.jsx
├── hooks/useProductsFilterData.js
└── utils/schema.js, barcode.js, currencyFormat.js
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`. Todos los endpoints exigen roles `ADMIN`/`MANAGER`/`USER` + permiso correspondiente.

| Método | Ruta                           | Middlewares                                                                        | Handler                                |
| ------ | ------------------------------ | ---------------------------------------------------------------------------------- | -------------------------------------- |
| GET    | `/`                            | RBAC `canViewProduct` → `validateQueryParams(ProductsFilters)`                     | `getAllProducts`                       |
| GET    | `/` (duplicado)                | RBAC `canViewProduct`                                                              | `getAllProductsFilters` (inalcanzable) |
| GET    | `/status`                      | RBAC `canViewProduct`                                                              | `getAllProductStatus`                  |
| GET    | `/category`                    | RBAC `canViewProduct`                                                              | `getAllProductCategories`              |
| POST   | `/`                            | RBAC `canCreateProduct` → `validateSchema(ProductsCreate)`                         | `createOne`                            |
| PATCH  | `/:id`                         | RBAC `canEditProduct` → `validatePathParam` → `validateSchema(ProductsUpdate)`     | `patchById`                            |
| DELETE | `/:id`                         | RBAC `canDeleteProduct` → `validatePathParam`                                      | `deleteById`                           |
| GET    | `/attributes/:id`              | RBAC `canViewProduct` → `validatePathParam`                                        | `getProductAttributes`                 |
| POST   | `/attributes/`                 | RBAC `canEditProduct` (o create) → `validateSchema(ProductAttributes)`             | `saveProductAttributes`                |
| DELETE | `/attributes/:id`              | RBAC `canEditProduct` → `validatePathParam`                                        | `deleteProductAttributeById`           |
| GET    | `/:id/offers`                  | RBAC `canViewProduct` → `validatePathParam`                                        | `getProductOffers`                     |
| POST   | `/:id/offers`                  | RBAC `canEditProduct` → `validatePathParam` → `validateSchema(ProductOfferCreate)` | `createProductOffer`                   |
| DELETE | `/:id/offers/:offerId`         | RBAC `canEditProduct` → `validatePathParam`                                        | `deleteProductOffer`                   |
| POST   | `/:id/offers/:offerId/primary` | RBAC `canEditProduct` → `validatePathParam`                                        | `setPrimaryProductOffer`               |

### Controller (controller.ts)

- `getAllProducts(req.safeQuery)` → `200 { dataList, total }`.
- `createOne(req.userId, req.body)` → `201` producto creado.
- `updateById` / `patchById` (`req.userId`, `req.params.id`, body) → `200`.
- `deleteById(id)` → `200`.
- Catálogos: `getAllProductStatus`, `getAllProductCategories`, `getAllProductProviders` → `200`.
- Atributos: `getAllProductAttributesByProductId`, `saveProductAttributes`, `deleteProductsAttributeById`.
- Ofertas: `getProductOffers`, `createProductOffer`, `deleteProductOffer`, `setPrimaryProductOffer`.

### Service (service.ts)

- `getAllProducts({ name, statusCode, productProviderCode, productCategoryCode, page, limit })`: `getSafePagination`, DAO con `take/skip`.
- `createOne(userId, data)`: elige oferta primaria (`offers.find(isPrimary) ?? offers[0]`); arma `ProductCreateData` con `createdOn = new Date()`, `createdBy = userId`, `taxRate` default 0; crea producto y luego ofertas (`createProductOffers`); `productProviderId` se deriva de la oferta primaria.
- `updateById` / `patchById`: añade `updatedOn`, `updatedBy`; patch parcial; delega a `dao.updateRow`.
- `deleteById`: borrado físico.
- `saveProductAttributes(data)`: transacción (update si trae `id`, create si no).
- `createProductOffer`: crea oferta; catch P2002 → `ClientError 409 'Offer already exists for this provider'`.
- `deleteProductOffer(id, productId)`: `deleteMany({ id, productId })`; si count 0 → `404`.
- `setPrimaryProductOffer(productId, offerId, userId)`: transacción (desmarca anterior, marca nueva, actualiza `products.primaryOfferId`).

### DAO (dao.ts)

- `getAllProducts`: `$queryRaw` con joins (categoría, proveedor, estado, primaria) + `count` separado con los mismos filtros; ambos parametrizados.
- `getAllProductsFilters`: `prisma.products.findMany()` (lista completa sin proyección).
- Catálogos: `productStatus`, `productCategories`, `productProviders` (`findMany`).
- `createRow`: `products.create` con `connect` a categoría, proveedor, estado y usuario creador.
- `updateRow`: construcción dinámica de campos + relaciones.
- `deleteRow`: `products.delete`.
- Atributos: `findMany` por `productId`, transacción `update`/`create`.
- Ofertas: `productProviderOffer.findMany`, `create`, `deleteMany`, `$transaction` para primaria.
- `ProductListItem` derivado de Prisma payload con includes.

### Tipos (types.ts)

`ProductRecord`, `ProductCategoryRecord`, `ProductProviderRecord`, `ProductStatusRecord`, `ProductAttributeRecord`, `ProductListItem`, `ProductsListFilters`, `ProductsQuery`, `ProductsPage`, `ProductCreateData`, `ProductUpdateData`, `ProductInput`, `ProductAttributeInput`.

### Validación Joi (schemas/products.joi.ts)

```ts
ProductsCreate: sku (≤16 req), name (≤80 req), productCategoryId (req), productProviderId (opt),
                price/cost (positive 2 dec req), description (≤2000), productStatusId (req),
                barCode (≤25), offers (ProductOfferCreate[]), minOrderQuantity/leadTimeDays (≥0),
                taxRate (0..100, 2 dec)  — .or('productProviderId', 'offers')
ProductsFilters: name (1..80), statusCode (3), productProviderCode (3), productCategoryCode (3),
                 limit (1..100), page (1..1000)
ProductsUpdate: todos opcionales (mín. 1 implícito), offers: ProductOfferUpdate[]
ProductAttributes: array de { id?, name (≤50 req), description (≤50 req), createdOn (date req), productId (req) }
ProductOfferCreate: providerId req, price/cost req, minOrderQuantity/leadTimeDays (≥0/null),
                    isPrimary/active bool — .unknown(false)
ProductOfferUpdate: parcial, .min(1).unknown(false)
```

---

## 8. Building Blocks — Client

### RTK Query (api/productsAPI.js)

Tags `Products`, `ProductAttributes`. Endpoints:
`getAllProducts` (`GET /products` params), `getAllProductsFilters` (`GET /products/productsFilters` **ruta inexistente**), `getAllProductsStatus` (`GET /products/status`), `getAllProductCategories` (`GET /products/category`), `updateProductById` (`PATCH /products/:id`), `createProduct` (`POST /products/`), `deleteProductById` (`DELETE /products/:id`), `getAllProductAttributes` (`GET /products/attributes/:id`), `deleteProductAttributeById` (`DELETE /products/attributes/:id`), `saveProductAttributes` (`POST /products/attributes/`).

### Páginas y componentes

- **pages/Products.jsx**: listado paginado, filtros y apertura de diálogo.
- **pages/ProductsForms.jsx** (416 LOC): alta/edición, atributos y ofertas; handlers de create/update/delete; mapea el formulario al payload de la API (patrón de adaptador de referencia §11).
- **ProductsDatatable.jsx**: tabla de productos.
- **ProductsFiltersForm.jsx**: filtros `name`, estado, proveedor, categoría.
- **ProductBasicInfo.jsx** (631 LOC): formulario base (selects de categoría/estado/proveedor, precio, coste, SKU, barcode, taxRate, reorder).
- **ProductAttributes.jsx**: CRUD de atributos por producto.
- **hooks/useProductsFilterData.js**: carga catálogos para filtros.
- **utils/schema.js** (166 LOC): `ProductsSchema` Zod (sku, name, category/status/provider como objetos `{id}`, price/cost transform string→number `.multipleOf(0.01)`, `minOrderQuantity` int ≥0, etc.).
- **utils/barcode.js**, **utils/currencyFormat.js**: helpers.

---

## 9. Modelo de Datos

### `products` (schema.prisma:354-388)

| Columna             | Tipo      | Constraints / default                         |
| ------------------- | --------- | --------------------------------------------- |
| `id`                | Int       | PK autoincrement                              |
| `sku`               | String    | UNIQUE VarChar(16)                            |
| `name`              | String    | VarChar(80)                                   |
| `productCategoryId` | Int       | FK → productCategories.id                     |
| `productProviderId` | Int?      | FK → productProviders.id                      |
| `primaryOfferId`    | Int?      | UNIQUE FK → productProviderOffer.id (SetNull) |
| `price`             | Decimal   | Decimal(10,2)                                 |
| `cost`              | Decimal   | Decimal(10,2)                                 |
| `description`       | String?   | VarChar(2000)                                 |
| `productStatusId`   | Int       | FK → productStatus.id                         |
| `barCode`           | String?   | UNIQUE VarChar(25)                            |
| `minOrderQuantity`  | Int?      |                                               |
| `leadTimeDays`      | Int?      |                                               |
| `taxRate`           | Decimal?  | default 0, Decimal(5,2)                       |
| `createdBy`         | Int       | FK → users.id                                 |
| `createdOn`         | DateTime  | Timestamp(3)                                  |
| `updatedBy`         | Int?      | FK → users.id                                 |
| `updatedOn`         | DateTime? | Timestamp(3)                                  |

### `productProviderOffer` (389-410)

`id`, `productId` FK (Cascade), `providerId` FK, `price`, `cost`, `minOrderQuantity?`, `leadTimeDays?`, `isPrimary` (default false), `active` (default true), `createdBy/On`, `updatedBy/On`. `@@unique([productId, providerId])`, `@@index([productId, isPrimary])`.

### Catálogos

`productCategories` (411-419): `id`, `code` UNIQUE VarChar(3), `description` UNIQUE VarChar(50), `createdOn/updatedOn`.
`productProviders` (420-441): `id`, `code` UNIQUE, `name` UNIQUE, `status` bool, contactos/address, `createdBy/updatedBy`.
`productStatus` (442-448): `id`, `code` UNIQUE, `description` UNIQUE.
`productAttributes` (449-457): `id`, `name` VarChar(50), `description` VarChar(100), `createdOn`, `productId` FK (Cascade).

### Relaciones

`products` 1:N `stock`, `inventoryMovement`, `purchaseDetail`, `saleDetail`, `clientOrderDetail`, `providerOrderDetail`, `productAttributes`, `offers` (productProviderOffer); N:1 `productCategories`, `productProviders`, `productStatus`; 1:1 opcional `primaryOffer`.

---

## 10. Contratos de API

Base: `/api/v1` · Auth Bearer · CSRF en mutaciones.

### `GET /products`

Query: `name?`, `statusCode?` (3), `productProviderCode?` (3), `productCategoryCode?` (3), `limit?` 1..100 (default 20), `page?` 1..1000.
`200` → `{ dataList: [ProductListItem], total }` · `400` · `401` · `403`.

### `GET /products/status` · `GET /products/category`

`200` → catálogos completos.

### `POST /products`

Body `ProductsCreate` (ver §7). `201` → producto · `400` (Joi o `.or` sin proveedor/ofertas) · `401` · `403` · `409` (SKU/barcode/oferta duplicados).

### `PATCH /products/:id`

Path numérico. Body `ProductsUpdate` (parcial). `200` → producto actualizado · `400` · `401` · `403` · `404` (P2025 según `errorHandler`).

### `DELETE /products/:id`

`200` → eliminado · `401` · `403` · `404` · error de FK si tiene referencias (stock/ventas/compras).

### `GET /products/attributes/:id` · `POST /products/attributes/` · `DELETE /products/attributes/:id`

GET: atributos del `productId`. POST: array de atributos (`ProductAttributes`). DELETE: id de atributo. `200`/`201`.

### `GET /products/:id/offers` · `POST /products/:id/offers` · `DELETE /products/:id/offers/:offerId` · `POST /products/:id/offers/:offerId/primary`

CRUD de ofertas; `POST` oferta duplicada → `409`; borrar inexistente → `404`; primaria en transacción.

---

## 11. Validación

### Joi (Server) — `schemas/products.joi.ts`

Como en §7; `allowUnknown:false` estricto en create/update/ofertas. `ProductsCreate` exige proveedor directo u `offers`.

### Zod (Client) — `utils/schema.js`

`ProductsSchema`: SKU 1..16, name 1..80, `category`/`status`/`provider` como objetos `{ id }` (custom), `price`/`cost` string→number > 0 y múltiplo de 0.01, `minOrderQuantity` int ≥0.

**Mismatch conocido (H-2):** el cliente usa objetos `category`/`status`/`provider`; el API espera `productCategoryId`, `productStatusId`, `productProviderId`. El formulario debe adaptar el payload (patrón en `ProductsForms.jsx`).

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)`.
- Authz: RBAC por endpoint (`canViewProduct`, `canCreateProduct`, `canEditProduct`, `canDeleteProduct`) con ADMIN bypass; fail-closed.
- SQL: `$queryRaw` parametrizado en listado y count; filtros acotados por Joi.
- Path param validado (`validatePathParam`).
- Escritura: `createdBy`/`updatedBy` desde JWT (`req.userId`).
- Paginación acotada.
- Ofertas/atributos en transacciones cuando corresponde.

**Hallazgos:**

- **[LOW] A01** — `verifyRole.ts`: bypass ADMIN por `isAdmin`, `roleId===1`, `jwtId===1`.
- **[MEDIUM] A04** — rate limiter general no registrado.
- **[LOW] A03** — `ProductAttributes` Joi exige `createdOn` del cliente (el servidor debería fijarlo); `productId` puede no coincidir con el `:id` de ruta en POST (no hay ruta con `:id` para atributos → el cuerpo manda; validar pertenencia).
- **[LOW] A01** — Borrado físico de producto sin auditoría; dependencias FK pueden bloquear o fallar de forma poco clara.

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL

Ninguno identificado.

### HIGH

**H-1 — `GET /products/productsFilters` no existe en el servidor** `[correctness]`
`productsAPI.js:20` llama `GET /products/productsFilters`, pero `routes.ts` registra dos `GET /` (el segundo, `getAllProductFilters`, queda inalcanzable) y no define `/productsFilters`. Resultado: `getAllProductsFilters` → 404 si el cliente lo usa para filtros.
**Fix:** exponer `GET /products/productsFilters` (o `/filters`) y eliminar el duplicado `GET /`; en el cliente, consumir ese endpoint o los catálogos `/status`, `/category` (proveedores no tiene endpoint de catálogo en products; se usa otro módulo).

**H-2 — Ruta duplicada `GET /` en products** `[correctness]`
Dos handlers en el mismo path: el segundo (`getAllProductsFilters`) nunca se ejecuta. Fix: unificar rutas.

### MEDIUM

- **M-1** `[correctness]` — `ProductsUpdate` no tiene `.min(1)`: un PATCH `{}` pasa validación y llega a Prisma (update vacío). Fix: `.min(1)`.
- **M-2** `[domain:invariant]` — `primaryOfferId`/ofertas: `createOne` elige `offers.find(isPrimary) ?? offers[0]` pero no valida que haya una sola `isPrimary`; `offer` duplicada por proveedor devuelve `409` solo en `createProductOffer`, no en el flujo de creación del producto (podría fallar con P2002 no mapeado).
- **M-3** `[correctness]` — `getAllProductsFilters` devuelve `products.findMany()` completo (potencialmente pesado) en vez de catálogos/proyección.
- **M-4** `[correctness]` — `updateById` y `patchById` son idénticos en service; `updatedBy` correcto, pero `ProductsUpdate` no permite actualizar ofertas en transacción con el producto (las `offers` del PATCH son ignoradas por el service/dao si no se procesan; verificar `patchById` → `updateRow`).
- **M-5** `[domain:audit]` — borrado físico sin log; SKU/barcode únicos devuelven error Prisma sin mapear a 409 en create/update (solo la oferta lo mapea).
- **M-6** `[perf]` — listado raw con joins + count separado fuera de transacción (total puede desfasar).

### LOW / NIT

- **LOW** — `ProductAttributes` Joi exige `createdOn` desde el cliente.
- **LOW** — `taxRate` se guarda pero no se aplica en ventas/compras (documentado como no facturación).
- **LOW** — `productsAPI.js`: comentarios "tag 'Notes'".
- **NIT** — `service.ts`: JSDoc de `createOne`/`updateById` describe `statusCode` en payload y no aplica.
- **NIT** — `types.ts`: `ProductInput` mezcla tipos UI/API (`category`, `status`, `provider`)? Revisar si el service consume `data.offers` no tipado (casts `as Record<string, unknown>`).

### Reglas de negocio (invariantes)

| #   | Regla                                                               | Cumple?                                                                              |
| --- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| R1  | SKU único                                                           | ✅ UNIQUE BD (error no mapeado)                                                      |
| R2  | barCode único si presente                                           | ✅ UNIQUE BD                                                                         |
| R3  | price/cost > 0, 2 decimales                                         | ✅ Joi + Zod                                                                         |
| R4  | Producto con proveedor directo u oferta                             | ✅ `.or('productProviderId','offers')`                                               |
| R5  | Una oferta por proveedor                                            | ✅ `@@unique([productId, providerId])`                                               |
| R6  | Una sola oferta primaria sincronizada con `products.primaryOfferId` | ✅ transacción `setPrimaryProductOffer`; ⚠️ create no valida unicidad de `isPrimary` |
| R7  | `createdBy` del token en creación                                   | ✅ service                                                                           |
| R8  | `updatedBy` del token en edición                                    | ✅ service                                                                           |
| R9  | `taxRate` no afecta totales                                         | ✅ (informativo)                                                                     |
| R10 | Borrado con trazabilidad                                            | ❌ delete físico                                                                     |

---

## 14. Cobertura y Tests

- **Server**: `products.joi.unit.test.ts` (schemas), `tests/integration/products/product-multi-provider-offers.integration.test.ts`, `tests/integration/products/product-reorder-and-tax-fields.integration.test.ts`, `tests/integration/authorization/permission-guard-inventory.integration.test.ts`. Sin tests unitarios de `service.ts`/`dao.ts` propios.
- **Client**: `ProductsDatatable.ui.test.jsx` (+ snapshot). Sin tests de `ProductsForms`, `ProductBasicInfo`, `ProductsFiltersForm`, `schema`.
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

Permisos seedeados: `canViewProduct`, `canCreateProduct`, `canEditProduct`, `canDeleteProduct`. Roles admitidos: `ADMIN`, `MANAGER`, `USER`. Endpoints de atributos/ofreces reutilizan permisos de producto (`canViewProduct`/`canEditProduct`). `verifyRole`: ADMIN bypass; no-admin requiere rol permitido Y permiso (fail-closed). El frontend no gatea permisos (solo `isAuth`).

---

## 16. Glosario

| Término             | Definición                                                             |
| ------------------- | ---------------------------------------------------------------------- |
| **Oferta**          | Precio/coste de un proveedor para un producto (`productProviderOffer`) |
| **Oferta primaria** | Oferta por defecto del producto (`products.primaryOfferId`)            |
| **Atributo**        | Propiedad dinámica del producto (`productAttributes`)                  |
| **SKU**             | Código único de producto (≤16)                                         |
| **taxRate**         | Tasa de impuesto informativa (%) sin impacto en totales                |
| **Reorder hints**   | `minOrderQuantity` y `leadTimeDays`                                    |

---

## 17. Apéndices

### Archivos (LOC)

```
SERVER: types.ts, dao.ts, service.ts, controller.ts, routes.ts,
        schemas/products.joi.ts (+ unit test)
CLIENT: api/productsAPI.js (142), pages/Products.jsx (115), ProductsForms.jsx (416),
        ProductsDatatable.jsx (116), ProductsFiltersForm.jsx (239),
        ProductBasicInfo.jsx (631), ProductAttributes.jsx (209),
        hooks/useProductsFilterData.js (30), utils/schema.js (166),
        utils/barcode.js (5), utils/currencyFormat.js (6)
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de products: `verifyToken` global + RBAC/Joi por ruta.

### Referencias

- `docs/application-context.md` §4, §8, §12
- `apps/server/prisma/schema.prisma:354-457`
- `apps/server/src/modules/settingsProductCategories/` (categorías)
- `openspec/changes/` relacionado con ofertas multíproveedor, reorder+tax, `adjust-global-rate-limit`
