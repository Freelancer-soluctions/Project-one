# Módulo: EmployeeCatalogs (Catálogos de Empleados) — Client-only

> Documentación técnica **actualizada** del módulo **EmployeeCatalogs**.
> arc42 / C4 / IEEE 1016 · Frontend (React) sobre API de `positions`/`departments`.
> Backend: **No aplica como módulo propio** (consume `/api/v1/positions` y `/api/v1/departments`). Client: `apps/client/src/modules/employeeCatalogs/`.
> **Estado real**: UI de gestión de puestos y departamentos en pestañas; CRUD operativo vía API de `employees`. Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                 |
| ---------------- | --------------------------------------------------------------------- |
| **Módulo**       | `employeeCatalogs` (client-only)                                      |
| **Estado real**  | Operativo (tabs Puestos/Departamentos con CRUD)                       |
| **Path Server**  | No aplica (API en `apps/server/src/modules/{positions,departments}/`) |
| **Path Client**  | `apps/client/src/modules/employeeCatalogs/` (`.jsx`, `.js`)           |
| **Base URL API** | No aplica (usa `/api/v1/positions` y `/api/v1/departments`)           |
| **Ruta UI**      | `/home/employeeCatalogs` (`App.jsx`)                                  |

---

## 2. Introducción y Objetivos

Pantalla única con dos pestañas para administrar los **catálogos de RRHH** usados por `employees`:

- **Positions** (puestos) → `GET/POST/PATCH/DELETE /positions`.
- **Departments** (departamentos) → `GET/POST/PATCH/DELETE /departments`.

Reutiliza un componente genérico `EmployeeCatalogManager` parametrizado con los hooks RTK Query del endpoint correspondiente, tabla, filtros, diálogo y confirmación de borrado.

**Funcionalidades previstas:**

- Listado paginado con filtros `code`, `name` y estado (`all`/`true`/`false`).
- Alta y edición con `EmployeeCatalogSchema` (`code` ≤20, `name` ≤100, `active`).
- Borrado con diálogo de confirmación.
- Alertas de éxito/error.

**Funcionalidades operativas hoy:** todas las anteriores.

---

## 3. Contexto y Alcance

```
[Admin/Manager] ──▶ EmployeeCatalogs (UI)
                      ├── PositionsManager ──RTK──▶ /api/v1/positions
                      └── DepartmentsManager ─RTK─▶ /api/v1/departments
```

**In-Scope**: UI de catálogos (puestos/departamentos), validación cliente, filtros, paginación, diálogo, confirmación de borrado.
**Out-of-Scope**: backend de catálogos (módulos server-only `positions`/`departments`), asignación de empleados (módulo `employees`), gestión de permisos (server-side).

---

## 4. Restricciones

| ID   | Restricción                                                                              |
| ---- | ---------------------------------------------------------------------------------------- |
| C-01 | React 18 + Vite + Tailwind + shadcn/ui                                                   |
| C-02 | RTK Query (`apps/client/src/modules/employees/api/employeesApi.js`)                      |
| C-03 | React Hook Form + Zod + react-i18next                                                    |
| C-04 | Autorización efectiva en servidor (roles ADMIN/MANAGER + permisos de empleados)          |
| C-05 | `code` ≤20, `name` ≤100, `active` booleano                                               |
| C-06 | Sin gating de permisos en frontend: la UI muestra acciones y el servidor rechaza con 403 |

---

## 5. Stack Tecnológico

React, React Router, RTK Query, React Hook Form, Zod, react-i18next, shadcn/ui (Tabs, Dialog, Table), TanStack Table, PropTypes, `react-icons/lu`, Vitest + Testing Library.

---

## 6. Arquitectura del Módulo

```
apps/client/src/modules/employeeCatalogs/
├── pages/EmployeeCatalogs.jsx              # Tabs Posiciones / Departamentos
├── components/
│   ├── EmployeeCatalogManager.jsx (+ .ui.test.jsx)  # componente genérico CRUD
│   ├── EmployeeCatalogDatatable.jsx
│   ├── EmployeeCatalogDialog.jsx
│   ├── EmployeeCatalogFiltersForm.jsx
│   └── index.jsx                           # PositionsManager / DepartmentsManager
└── utils/{schema.js, index.js}
```

Dependencias: `employees/api/employeesApi.js` (endpoints `/positions*`, `/departments*`), `AlertDialog`, `Spinner`, `BackDashBoard`.

---

## 7. Building Blocks — Server

**No aplica.** El módulo es solo cliente. El backend que consume está documentado en:

- [`positions.md`](positions.md) — `apps/server/src/modules/positions/`
- [`departments.md`](departments.md) — `apps/server/src/modules/departments/`

---

## 8. Building Blocks — Client

### Página (`pages/EmployeeCatalogs.jsx`)

`BackDashBoard` + `Tabs` con `TabsTrigger positions` → `<PositionsManager />` y `TabsTrigger departments` → `<DepartmentsManager />` (iconos `LuBriefcase`/`LuBuilding2`).

### `EmployeeCatalogManager.jsx`

Componente genérico (props `createRecord`, `updateRecord`, `deleteRecord`, `getRecords`, etc.) que provee:

- Estado de listado/paginación/filtros y diálogo/alerta.
- `buildSaveHandler`: si `result.id` existe → `updateRecord({ id, data })`; si no → `createRecord(result)`; alertas de éxito (`updated_successfully`/`added_successfully`).
- `buildDeleteHandler`: alerta destructiva de confirmación; al confirmar llama `deleteRecord(id)` y muestra `deleted_successfully`.
- Errores capturados con `console.error` (sin alerta de error específica de API).
- Test UI `EmployeeCatalogManager.ui.test.jsx` cubre flujos de guardar/borrar.

### Componentes de UI

- **EmployeeCatalogDatatable.jsx**: tabla paginada de registros (`code`, `name`, `active`, acciones editar/eliminar).
- **EmployeeCatalogDialog.jsx**: formulario de alta/edición con `EmployeeCatalogSchema`.
- **EmployeeCatalogFiltersForm.jsx**: filtros `code`, `name`, `active` (`all`/`true`/`false`).

### Validación cliente (`utils/schema.js`)

- `EmployeeCatalogSchema` Zod: `code` min1 max20, `name` min1 max100, `active` booleano, `.passthrough()`.
- `EmployeeCatalogFiltersSchema`: `code?`, `name?`, `active?` enum `['all','true','false']`.

### Integración RTK Query

Los managers usan los hooks de `employeesApi.js`:
`useGetAllPositionsQuery`/`useGetPositionsOptionsQuery`/`useCreatePositionMutation`/`useUpdatePositionMutation`/`useDeletePositionMutation` y los equivalentes de `/departments`. El filtro `active` debe convertirse de `all`/`true`/`false` a booleano/omitido antes de llamar a la API.

---

## 9. Modelo de Datos

**No aplica** (sin persistencia propia). Los modelos `positions` y `departments` viven en el backend (ver `docs/modules/positions.md` §9 y `docs/modules/departments.md` §9).

---

## 10. Contratos de API

**No aplica** como contrato propio. Consume los contratos documentados en:

- `positions.md` §10: `GET/POST/PATCH/DELETE /api/v1/positions`, `GET /api/v1/positions/options`.
- `departments.md` §10: `GET/POST/PATCH/DELETE /api/v1/departments`, `GET /api/v1/departments/options`.

---

## 11. Validación

**No aplica en servidor** (propia del módulo). La validación cliente está descrita en §8 (`utils/schema.js`). La validación autoritativa es la Joi de `positions`/`departments` en el servidor.

---

## 12. Seguridad

**Cliente:**

- La ruta `/home/employeeCatalogs` está bajo `ProtectedRoutes` (sesión autenticada).
- No hay gating por rol/permiso en la UI: los botones se muestran a cualquier usuario autenticado; el servidor aplica RBAC (ADMIN/MANAGER + permisos de empleados) y devuelve 403.
- Sin lógica sensible propia (solo catálogos).

**Dependencias de seguridad (ver docs de servidor):** `positions.md` §12, `departments.md` §12 (bypass admin en `verifyRole`, rate limiter general no registrado, errores Prisma sin mapear).

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL / HIGH

Ninguno identificado.

### MEDIUM

- **M-1** `[design]` — Sin gating de permisos/rol en UI: un usuario USER ve la pantalla y los botones CRUD aunque el servidor los rechace con 403 (UX confusa).
- **M-2** `[correctness]` — `EmployeeCatalogManager` captura errores de API solo con `console.error`, sin mostrar alerta al usuario (fallos de validación/409/500 silenciosos).
- **M-3** `[correctness]` — Filtro `active` en cliente es enum `'all'|'true'|'false'`; la conversión a booleano/omitido debe hacerse en el manager. Si se envía `'false'` como string, el servidor Joi (`active: Joi.boolean()`) lo rechaza.

### LOW / NIT

- **LOW** — La API de catálogos vive dentro de `employeesApi.js` en lugar de un API propio del módulo.
- **LOW** — `EmployeeCatalogManager` usa `console.error` en producción.
- **LOW** — Sin test del diálogo ni de `schema.js` (solo test UI del manager).
- **NIT** — `components/index.jsx` (extensión `.jsx` para barrel) y `utils/index.js` sin tipos.

### Reglas de negocio (invariantes)

| #   | Regla                                                              | Cumple?                       |
| --- | ------------------------------------------------------------------ | ----------------------------- |
| R1  | `code` ≤20, `name` ≤100, `active` bool                             | ✅ Zod + Joi servidor         |
| R2  | Crear/editar/borrar catálogo llama a `/positions` o `/departments` | ✅ vía managers               |
| R3  | Confirmación antes de borrar                                       | ✅ diálogo destructivo        |
| R4  | Errores de API visibles al usuario                                 | ❌ solo `console.error` (M-2) |
| R5  | Acciones ocultas sin permiso                                       | ❌ sin gating cliente (M-1)   |

---

## 14. Cobertura y Tests

- **Client**: `EmployeeCatalogManager.ui.test.jsx`. Sin tests de `EmployeeCatalogDialog`, `EmployeeCatalogFiltersForm`, `EmployeeCatalogDatatable`, `schema.js`.
- **Server**: cubierto por tests de `positions`/`departments`.
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

**Cliente:** ruta protegida por sesión (`ProtectedRoutes`); sin verificación de permisos en componentes. **Servidor:** la autorización real está en `positions` y `departments` (roles ADMIN/MANAGER + permisos `canViewEmployee`/`canCreateEmployee`/`canEditEmployee`/`canDeleteEmployee`).

---

## 16. Glosario

| Término                    | Definición                                                |
| -------------------------- | --------------------------------------------------------- |
| **catálogo**               | Conjunto de puestos o departamentos                       |
| **EmployeeCatalogManager** | Componente genérico CRUD reutilizado para ambos catálogos |
| **active**                 | Bandera de vigencia del registro                          |

---

## 17. Apéndices

### Archivos

```
CLIENT: pages/EmployeeCatalogs.jsx,
        components/{EmployeeCatalogManager,EmployeeCatalogDatatable,EmployeeCatalogDialog,EmployeeCatalogFiltersForm}.jsx,
        components/index.jsx, utils/{schema.js,index.js},
        components/EmployeeCatalogManager.ui.test.jsx
```

### Referencias

- `apps/client/src/App.jsx` (ruta `/home/employeeCatalogs`)
- `apps/client/src/modules/employees/api/employeesApi.js`
- `docs/modules/positions.md`, `docs/modules/departments.md`, `docs/modules/employees.md`
