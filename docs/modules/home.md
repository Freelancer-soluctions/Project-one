# Módulo: Home (Dashboard & Layout) — Client-only

> Documentación técnica **actualizada** del módulo **Home**.
> arc42 / C4 / IEEE 1016 · Frontend (React) layout principal y dashboard.
> Backend: **No aplica como módulo propio** (consume endpoints de `events`, `notes`, `stock` vía RTK Query). Client: `apps/client/src/modules/home/`.
> **Estado real**: layout autenticado (navbar + sidebar) con dashboard de acceso a módulos, calendario de eventos, resumen de notas y alertas de stock. Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                         |
| ---------------- | ----------------------------------------------------------------------------- |
| **Módulo**       | `home` (client-only)                                                          |
| **Estado real**  | Operativo (layout + accesos + widgets)                                        |
| **Path Server**  | No aplica                                                                     |
| **Path Client**  | `apps/client/src/modules/home/` (`.jsx`, `.js`)                               |
| **Base URL API** | No aplica (usa `/api/v1/events`, `/api/v1/notes/notesCount`, `/api/v1/stock`) |
| **Ruta UI**      | `/home` (layout) + `/home` index → `AccessCardModules`                        |

---

## 2. Introducción y Objetivos

**Shell autenticado** de la aplicación:

- **Home.jsx**: layout con `Navbar` (header), `SideBar` (navegación, solo desktop `lg:flex`) y `<Outlet />` con `Suspense`/`Spinner` para las rutas hijas.
- **AccessCardModules**: cuadrícula de tarjetas de acceso a los módulos (filas 1..3) con enlaces.
- **Widgets**: `EventCalendar`/`EventCalendarWidget` (calendario de eventos con colores), `NotesSummary` (conteo de notas), `StockSummary` (alertas de stock).
- **Navbar / SideBar**: marca, menú móvil, enlaces filtrados por `settings.display*` del usuario y logout.

**Funcionalidades previstas:**

- Layout responsive (sidebar oculto en móvil).
- Dashboard con tarjetas de todos los módulos.
- Resumen de notas, calendario de eventos y alertas de stock.
- Navegación condicionada por preferencias de visualización (`displayNews`, `displayNotes`, `displayStock`, ...).
- Cierre de sesión desde SideBar.

**Funcionalidades operativas hoy:** todas las anteriores.

---

## 3. Contexto y Alcance

```
[Usuario autenticado] ──▶ /home (Home layout)
                             ├── Navbar / SideBar ──▶ links a módulos + logout
                             ├── Access (AccessCardModules) ──▶ cards a módulos
                             ├── EventCalendar/Widget ──RTK──▶ GET /events
                             ├── NotesSummary ──RTK──▶ GET /notes/notesCount
                             └── StockSummary / Home ──RTK──▶ GET /stock/alerts
```

**In-Scope**: layout autenticado, navegación, dashboard de accesos, widgets resumen, filtrado visual por preferencias del usuario, logout.
**Out-of-Scope**: backend propio (sin módulo server), lógica de negocio de los widgets (pertenece a `events`/`notes`/`stock`), gestión de sesión/tokens (módulo `auth`).

---

## 4. Restricciones

| ID   | Restricción                                                                                                   |
| ---- | ------------------------------------------------------------------------------------------------------------- |
| C-01 | React 18 + React Router + Vite + Tailwind + shadcn/ui                                                         |
| C-02 | Rutas hijas bajo `/home` protegidas con `ProtectedRoutes`                                                     |
| C-03 | Preferencias del usuario vía `useUserSettings()` (settingsSlice/API)                                          |
| C-04 | `homeAPI.js` vacío (solo reducer; los widgets usan las APIs de cada módulo)                                   |
| C-05 | Sin gating de permisos por módulo en las tarjetas/sidebar: visibilidad por `display*`                         |
| C-06 | Datos de widgets con RTK Query (`useGetAllEventsQuery`, `useGetAllCountNotesQuery`, `useGetStockAlertsQuery`) |

---

## 5. Stack Tecnológico

React, React Router (`Outlet`, `Link`, `useNavigate`), RTK Query, Redux Toolkit (`settingsSlice`, `authSlice`), react-i18next, shadcn/ui, TanStack Table, date-fns, FullCalendar (o librería de calendario equivalente usada en `EventCalendar.jsx`), Vitest + Testing Library.

---

## 6. Arquitectura del Módulo

```
apps/client/src/modules/home/
├── pages/Home.jsx                    # layout Navbar + SideBar + Outlet
├── api/homeAPI.js                    # API vacía (reducer)
└── components/
    ├── Navbar.jsx (+ .ui.test)
    ├── SideBar.jsx (+ .ui.test)
    ├── AccessCardModules.jsx (+ .ui.test)
    ├── EventCalendar.jsx (+ .ui.test, .color.unit.test)
    ├── EventCalendarWidget.jsx (+ .ui.test)
    ├── NotesSummary.jsx (+ .ui.test)
    └── StockSummary.jsx (+ .ui.test)
```

Rutas hijas montadas en `apps/client/src/App.jsx` bajo `/home` (index → `Access`, luego `news`, `notes`, `settings`, `events`, `products`, ..., `employeeCatalogs`, `attendance`, `payroll`, `performanceEvaluation`, `vacations`, `permission`, `clientOrder`, `providerOrder`).

---

## 7. Building Blocks — Server

**No aplica.** Módulo solo cliente. Datos consumidos desde endpoints de otros módulos (ver docs de `events`, `notes`, `stock`).

---

## 8. Building Blocks — Client

### `pages/Home.jsx`

- `useUserSettings()` → `settings` (banderas display).
- `useGetStockAlertsQuery()` → `dataCountStock` para el badge de alertas en SideBar.
- Estructura: `header` con `<NavBar />`; contenedor flex con `nav` (sidebar `hidden lg:flex`) y `main` con `<Suspense fallback={<Spinner />}><Outlet /></Suspense>`.

### `SideBar.jsx`

- Enlace `/home`.
- Enlaces condicionales: `settings.displayNews` → `news`, `settings.displayNotes` → `notes`; bloque de stock (`displayStock`) con indicador de alertas; enlace `settings`.
- Enlace de logout usando `dispatch(logout())` de `authSlice`.
- `SideBarLink` reutilizable; testeado en `SideBar.ui.test.jsx`.

### `Navbar.jsx`

Header con botón de menú móvil (`AiOutlineMenu`), marca (`SiAnalogue`), enlaces; `Navbar.ui.test.jsx`.

### `AccessCardModules.jsx`

Constantes `MODULES_ROW_1..3` con `{to, titleKey, msgKey, Icon}` (usuarios, gastos, reportes, noticias, notas, eventos, productos, proveedores, almacenes, stock, ventas, clientes, compras, movimientos, órdenes de compra/venta, empleados, asistencia, nómina, evaluación, vacaciones, permisos laborales, catálogos de empleados). Renderiza `ModuleCardGrid` (3 filas) con `Link`. Comportamiento verificado en `AccessCardModules.ui.test.jsx`.

### Widgets

- **EventCalendar.jsx / EventCalendarWidget.jsx**: obtiene eventos (`useGetAllEventsQuery` con filtros, p.ej. próximos/próximos días) y los muestra en calendario; colores por tipo/estado (`EventCalendar.color.unit.test.js`), tests UI.
- **NotesSummary.jsx**: `useGetAllCountNotesQuery({ scope })` y muestra conteos por columna; test UI.
- **StockSummary.jsx**: resumen de alertas de stock (`useGetStockAlertsQuery`); test UI.

### `api/homeAPI.js`

`createApi` sin endpoints (solo `reducerPath: 'homeApi'`); comentario indica que `getAllCountNotes` se movió a `notesAPI`.

---

## 9. Modelo de Datos

**No aplica** (sin persistencia propia). Preferencias del usuario: `settings` (ver `docs/modules/settings.md` §9).

---

## 10. Contratos de API

**No aplica** como contrato propio. Consume:

- `GET /api/v1/events` (`events.md` §10).
- `GET /api/v1/notes/notesCount` (`notes.md` §10).
- `GET /api/v1/stock/...` (`stock.md` §10).

---

## 11. Validación

**No aplica** (módulo de presentación, sin formularios propios).

---

## 12. Seguridad

**Cliente:**

- Todas las rutas hijas bajo `/home` están protegidas con `ProtectedRoutes redirectTo="/signIn"` (`App.jsx`).
- Sin gating de permisos por módulo en las tarjetas/sidebar: se muestran por `display*` (preferencia), no por autorización; los endpoints subyacentes aplican RBAC server-side.
- Logout limpia el estado de `authSlice`.
- `AccessCardModules` incluye enlace a `reports` (módulo sin ruta ni backend implementado) → enlace muerto.

**Dependencias de seguridad:** la seguridad efectiva depende de `auth` (JWT/refresh) y del RBAC de cada módulo.

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL / HIGH

Ninguno identificado.

### MEDIUM

- **M-1** `[correctness]` — Enlace `reports` en `AccessCardModules` sin ruta en `App.jsx` ni backend → navegación a 404 (`NotFound`).
- **M-2** `[design]` — Visibilidad del sidebar/tarjetas por `display*` (preferencia) y no por permisos/rol: un usuario sin permiso ve el módulo y recibe 403/errores al entrar.
- **M-3** `[correctness]` — `Home.jsx` hace `useGetStockAlertsQuery()` para el sidebar aunque `displayStock` esté desactivado (petición innecesaria).
- **M-4** `[correctness]` — Sidebar oculto en móvil (`hidden lg:flex`) sin drawer/alternativa: en pantallas pequeñas no hay navegación lateral (solo botón de menú en Navbar; verificar que abra el menú).

### LOW / NIT

- **LOW** — `homeAPI.js` vacío pero registrado en el store.
- **LOW** — `AccessCardModules` duplica la lista de módulos del `SideBar` y de `App.jsx` (tres fuentes de verdad).
- **LOW** — Sin gating de permisos en tarjetas/widgets.
- **NIT** — `Home.jsx` conserva imports/comentarios sin uso (`// import { NavBar, SideBar }`, bloque `{/* graficos */}`).

### Reglas de negocio (invariantes)

| #   | Regla                                               | Cumple?              |
| --- | --------------------------------------------------- | -------------------- |
| R1  | `/home` y hijas requieren sesión                    | ✅ `ProtectedRoutes` |
| R2  | Sidebar respeta `display*` de settings              | ✅                   |
| R3  | Widgets consumen APIs de sus módulos                | ✅                   |
| R4  | Logout disponible desde SideBar                     | ✅                   |
| R5  | Enlaces de tarjetas corresponden a rutas existentes | ❌ `reports` (M-1)   |
| R6  | Navegación accesible en móvil                       | ⚠️ verificar (M-4)   |

---

## 14. Cobertura y Tests

- **Client**: tests UI de `AccessCardModules`, `EventCalendar` (+ color unit), `EventCalendarWidget`, `Navbar`, `NotesSummary`, `SideBar`, `StockSummary`.
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

**Cliente:** acceso restringido por sesión (`ProtectedRoutes`). Sin comprobación de rol/permiso en el dashboard; la autorización se delega a los endpoints de cada módulo.

---

## 16. Glosario

| Término         | Definición                                                   |
| --------------- | ------------------------------------------------------------ |
| **Access**      | Dashboard de tarjetas de acceso a módulos (`/home` index)    |
| **display\***   | Banderas de preferencia que controlan visibilidad en sidebar |
| **SideBarLink** | Componente de enlace de navegación lateral                   |
| **Widget**      | Tarjeta resumen (notas, stock, calendario de eventos)        |

---

## 17. Apéndices

### Archivos

```
CLIENT: pages/Home.jsx, api/homeAPI.js,
        components/{Navbar,SideBar,AccessCardModules,EventCalendar,EventCalendarWidget,
        NotesSummary,StockSummary}.jsx + 7 tests UI/unit
```

### Referencias

- `apps/client/src/App.jsx` (rutas hijas `/home/*`)
- `apps/client/src/modules/settings/slice/settingsSlice.js`, `hooks/useUserSettings`
- `apps/client/src/modules/auth/slice/authSlice.js`
- `docs/modules/{events,notes,stock,settings,auth}.md`
