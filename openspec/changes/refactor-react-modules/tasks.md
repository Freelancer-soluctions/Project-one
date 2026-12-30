# Tasks: Refactor React Modules

Orden aprobado (opción A). Ejecución estrictamente en orden, batches de 3-5 tareas.

## Criterios comunes (aplican a cada tarea de módulo)

Como el change usa `skip_specs: true`, no hay escenarios WHEN/THEN. Cada test RED se deriva de estos criterios de aceptación:

- **Sin cambio de comportamiento**: los tests de caracterización del módulo pasan antes y después.
- **Test RED primero**: si el módulo no tiene cobertura, se escribe un test de caracterización que falla por la razón esperada antes de refactorizar (o se documenta por qué no aplica).
- **Estructura**: componentes delgados en `components/`, lógica pura en `utils/`, estado/efectos en `hooks/`, datos en `api/`, sin barrel files, `import/order` correcto, sin `export default` en utils/hooks.
- **Reglas de la guía**: orden de hooks/estado/derivados/efectos/handlers/JSX; sin efectos innecesarios; keys estables; sin refs en render; sin `any`/`!`/`@ts-ignore`.
- **Gates**: `lint` (max-warnings 0 sobre el baseline del módulo), `typecheck`, tests del módulo y del cliente en verde.
- **Commit**: un commit firmado por tarea (`git commit -S -s`), Conventional Commits.

## Tareas

- [x] 1. Línea base de caracterización: inventariar tests existentes por módulo y añadir tests de caracterización para `vacation` (piloto) antes de tocarlo. Criterio: inventario registrado y tests de `vacation` en verde sin cambios de código de producción.
  - Evidencia: `baseline.md` (inventario por módulo); `pages/Vacation.unit.test.jsx` (2 tests, verdes; mutación `pageSize` detectada y revertida).
- [x] 2. Enforcement: `--max-warnings 0` en lint del cliente y ratchet (baseline de violaciones preexistentes por regla, que no pueden subir). Criterio: `npm run lint` en `apps/client` pasa con el baseline; cualquier aumento de violaciones falla CI.
  - Evidencia: `npm run lint` exit 0; 549 archivos, 0 violaciones; job `Lint` de CI bloqueante. Ratchet no necesario (baseline cero).
- [x] 3. Piloto `vacation`: aplicar criterios comunes (mover archivos, utils, hooks, vistas delgadas, boundaries). Criterio: todos los criterios comunes cumplidos en `apps/client/src/modules/vacation`.
  - Cierre (tarea 29): barrels `components/index.js` y `utils/index.js` eliminados; imports directos. El efecto de `useLazy` se conserva (sin cambio de comportamiento); el import cross-feature se resolvió moviendo `employeesApi` a `src/api/`; `import/order` activo y en verde.
  - Hecho: builders de alertas en `utils/alertProps.js` (5 tests); fábricas de handlers en `utils/vacationHandlers.js` (4 tests); estado en `hooks/useVacationPage.js`; `pages/Vacation.jsx` solo layout y composición. Vacation: 22/22 tests verdes, lint exit 0, prettier OK.
  - Pendiente (requiere decisión del usuario): (a) fetch dentro de `useEffect` con `useLazyGetAllVacationsQuery`; la guía prefiere RTK Query directo, y cambiarlo altera el disparo de la consulta; (b) import cross-feature de `employees/api` en `hooks/useVacationPage.js` (boundary, tarea 29); (c) `import/order` no está verificado por ESLint porque la regla no está activa.
- [x] 4. Módulo `attendance`.
  - Hecho: test de caracterización `pages/Attendance.unit.test.jsx` (2 tests; mutación `pageSize` 20→21 detectada y revertida); test RED→GREEN `utils/attendanceHandlers.unit.test.js` (4 tests, RED por módulo inexistente); `utils/alertProps.js`; `utils/attendanceHandlers.js`; estado en `hooks/useAttendancePage.js`; página solo layout; barrels `components/index.js` y `utils/index.js` eliminados. 9/9 tests, lint y prettier OK.
  - Nota: `useQueryData` y `useLoadingState` se importan de `@/hooks/<archivo>` y no del barrel global `@/hooks` (el barrel arrastra `useUserSettings` → capa de API y rompía el test). El barrel global sigue en uso por 11 archivos: se trata en tarea 29.
  - Pendiente (tarea 29): import cross-feature de `employees/api` en `hooks/useAttendancePage.js`.
- [x] 5. Módulo `auth`.
  - Hecho: test de caracterización `pages/SignIn.unit.test.jsx`; barrel `components/index.js` eliminado (imports directos). 3/3 tests, lint y prettier OK.
  - Nota: ejecutado antes que 4 (fuera de orden), por ser independiente; ver nota de orden abajo.
- [x] 6. Módulo `clientOrder`.
  - Hecho: test de caracterización `pages/ClientOrder.unit.test.jsx` (2 tests; mutación `pageSize` detectada y revertida); test RED→GREEN `utils/clientOrderHandlers.unit.test.js` (RED por módulo inexistente); `utils/alertProps.js`; `utils/clientOrderHandlers.js`; estado en `hooks/useClientOrderPage.js`; página solo layout; barrels `components/index.js` y `utils/index.js` eliminados. 24/24 tests (incluye schemas-all), lint y prettier OK.
  - Hallazgo preexistente (no corregido, fuera de alcance de refactor): la clave `add_clientOrder` no existe en `locale/en.json`.
  - Pendiente (tarea 29): test `utils/clientOrder-schema.unit.test.js` importa `@/modules/providerOrder/utils` (barrel cross-feature).
- [x] 7. Módulo `clients`.
  - Hecho: test de caracterización `pages/Clients.unit.test.jsx` (2 tests; mutación detectada y revertida; mock de `@/hooks` que reexporta `useQueryData`/`useLoadingState` desde sus archivos); test RED→GREEN `utils/clientsHandlers.unit.test.js` (4 tests); `utils/alertProps.js`; `utils/clientsHandlers.js`; estado en `hooks/useClientsPage.js`; página solo layout; barrels `components/index.js` y `utils/index.js` eliminados. 11/11 tests, lint y prettier OK. Sin cross-feature.
- [x] 8. Módulo `employeeCatalogs`.
  - Hecho: test de caracterización `pages/EmployeeCatalogs.unit.test.jsx`; barrel `components/index.jsx` separado en `components/EmployeeCatalogManagers.jsx`; barrel `utils/index.js` eliminado. 4/4 tests, lint OK.
  - Pendiente (decisión): import cross-feature de `employees/api` en `EmployeeCatalogManagers.jsx`; se resuelve con la decisión de dueño del API (tarea 29).
- [x] 9. Módulo `employees`.
  - Hecho: test de caracterización `pages/Employees.unit.test.jsx` (2 tests; mock completo de `employeesApi` con todos los hooks que leen página y diálogo; mock de `@/hooks` como en `clients`; mutación detectada y revertida); test RED→GREEN `utils/employeesHandlers.unit.test.js` (4 tests); `utils/alertProps.js`; `utils/employeesHandlers.js`; estado en `hooks/useEmployeesPage.js`; página solo layout; barrels `components/index.js` y `utils/index.js` eliminados. 24/24 tests (incluye schemas-all), lint y prettier OK.
  - Nota cross-feature (tarea 29): `employees/api` es importada por attendance, employeeCatalogs, payroll, performanceEvaluation, permission y vacation. Se decide con el dueño del API.
- [x] 10. Módulo `events`.
  - Cobertura previa: 4 suites de página (`pages/Events.*.ui.test.jsx`: actions, attend, attendees, filters); no se añadió caracterización nueva.
  - Hecho: RED→GREEN en `utils/eventsHandlers.unit.test.js` (6 tests: save create/update/error, runDeleteFlow ok/fail) y `utils/requestArgs.unit.test.js` (4 tests); utils nuevos `requestArgs.js`, `selectors.js`, `alertProps.js`, `eventsHandlers.js`; hooks `useEventsQueryState.js`, `useEventsData.js`, `useEventsPage.js`; página `Events.jsx` solo render. Barrels `components/index.js` y `utils/index.js` eliminados; `home/EventCalendarWidget.jsx` importa `sortedEvents` desde `utils/helpers` (consumidor externo del barrel). Eliminado el `eslint-disable max-lines-per-function` de la página (ya cumple el límite de 80).
  - Resultado: 121/121 tests (events + home + schemas-all), lint y prettier OK.
  - Nota: `EMPTY_EVENT_FILTERS` vive en `components/EventFiltersForm.jsx` y lo importa un hook; mover a `constants.js` queda para la revisión de boundaries (tarea 29).
- [x] 11. Módulo `expenses`.
  - Hecho: caracterización `pages/Expenses.unit.test.jsx` (2 tests, sin cobertura previa de página; mock de `providersAPI` y de `@/hooks`; mutación detectada y revertida); RED→GREEN `utils/expensesHandlers.unit.test.js` (5 tests, incluye alertas de error de alta y borrado); `utils/alertProps.js`; `utils/expensesHandlers.js`; `hooks/useExpensesPage.js`; página solo layout; barrels `components/index.js` y `utils/index.js` eliminados (imports de `ExpensesDialog`/`ExpensesFiltersForm` separados en `schema` y `enums`).
  - Resultado: 14/14 tests (incluye schemas-all), lint y prettier OK.
  - Pendiente (tarea 29): cross-feature `@/modules/providers/api/providersAPI` en `hooks/useExpensesPage.js`.
- [x] 12. Módulo `home`.
  - Hecho: caracterización `pages/Home.unit.test.jsx` (2 tests: Outlet dentro de main y consulta de stock; mutación en `Outlet` detectada y revertida); datos a `hooks/useHomeData.js`; import de `useUserSettings` desde `@/hooks/useUserSettings` (sin barrel); línea comentada muerta eliminada. 15/15 tests del módulo, lint y prettier OK.
  - Pendiente (tarea 29): cross-feature en `hooks/useHomeData.js` (`stock/api`) y en componentes del módulo (`events`, `notes`, `auth/slice`). Los componentes NO se tocan en esta tarea.
- [x] 13. Módulo `inventoryMovement`.
  - Cobertura previa: `pages/InventoryMovement.unit.test.jsx` (2 tests de caracterización, ya existentes).
  - Hecho: `utils/inventoryMovementHandlers.js` y `utils/alertProps.js` aparecieron en disco durante la sesión sin que yo los creara; los revisé línea a línea contra la lógica original y los acepto como punto de partida. Por eso el paso RED de `utils/inventoryMovementHandlers.unit.test.js` (4 tests) NO se observó en rojo: pasa en verde contra esos archivos. Queda anotado como excepción de trazabilidad.
  - Hecho: hook `hooks/useInventoryMovementPage.js`; página solo layout; barrels `components/index.js` y `utils/index.js` eliminados (imports separados en `schema` y `enums`).
  - Resultado: 11/11 tests (incluye schemas-all), lint y prettier OK; mutación `pageSize` detectada y revertida.
  - Pendiente (tarea 29): cross-feature `products/api` y `warehouse/api` en `hooks/useInventoryMovementPage.js`.
- [x] 14. Módulo `news`.
  - Hecho: `utils/alertProps.js`, `utils/newsHandlers.js`, `hooks/useNewsPage.js`; página delgada; test de caracterización `pages/News.unit.test.jsx` y `utils/newsHandlers.unit.test.js`; barrels eliminados e imports directos en componentes.
- [x] 15. Módulo `notes`.
  - Hecho: `utils/alertProps.js`, `utils/notesHandlers.js`, `hooks/useNotesPage.js`; página delgada; barrels eliminados; mocks de `NotesCard`/`NotesColumn`/`NotesFilters` actualizados a hooks directos.
- [x] 16. Módulo `payroll`.
  - Hecho: `utils/alertProps.js`, `utils/payrollHandlers.js`, `hooks/usePayrollPage.js`; página delgada; tests de caracterización y handlers (4 tests); barrels eliminados.
- [x] 17. Módulo `performanceEvaluation`.
  - Hecho: `utils/alertProps.js`, `utils/performanceEvaluationHandlers.js`, `hooks/usePerformanceEvaluationPage.js`; página delgada; tests nuevos; barrels eliminados.
- [x] 18. Módulo `permission`.
  - Hecho: `utils/alertProps.js`, `utils/permissionHandlers.js`, `hooks/usePermissionPage.js`; página delgada; tests nuevos; barrels eliminados.
- [x] 19. Módulo `products`.
  - Hecho: `utils/productsHandlers.js`, `utils/productsAlertProps.js`, `utils/productsFormsHandlers.js`, `hooks/useProductsPage.js`, `hooks/useProductsFormsPage.js`; páginas delgadas; tests nuevos; barrels eliminados.
- [x] 20. Módulo `providerOrder`.
  - Hecho: `utils/alertProps.js`, `utils/providerOrderHandlers.js`, `hooks/useProviderOrdersPage.js`; página delgada; tests nuevos; barrels eliminados.
- [x] 21. Módulo `providers`.
  - Hecho: `utils/alertProps.js`, `utils/providersHandlers.js`, `hooks/useProvidersPage.js`; página delgada; tests nuevos; barrels eliminados.
- [x] 22. Módulo `purchase`.
  - Hecho: `utils/constants.js`, `utils/alertProps.js`, `utils/purchaseHandlers.js`, `hooks/usePurchasePage.js`; página delgada; tests nuevos; barrels eliminados.
- [x] 23. Módulo `sales`.
  - Hecho: `utils/constants.js`, `utils/alertProps.js`, `utils/salesHandlers.js`, `hooks/useSalesPage.js`; página delgada; tests nuevos; barrels eliminados.
- [x] 24. Módulo `settings`.
  - Hecho: imports directos en `Settings.jsx`; barrels `components/index.js` y `hooks/index.js` eliminados; `SettingsProduct` recibe contenido por slot desde `App.jsx` (tarea 29).
- [x] 25. Módulo `settingsProductCategories`.
  - Hecho: `utils/settingsProductCategoriesHandlers.js`, `hooks/useSettingsProductCategoriesPage.js`; página delgada; tests nuevos; barrels eliminados.
- [x] 26. Módulo `stock`.
  - Hecho: `utils/alertProps.js`, `utils/stockHandlers.js`, `hooks/useStockPage.js`; página delgada; tests nuevos; barrels eliminados.
- [x] 27. Módulo `users`.
  - Hecho: `utils/alertProps.js`, `utils/usersHandlers.js`, `hooks/useUsersPage.js`, `hooks/useUsersFormPage.js`; páginas delgadas; tests nuevos; barrels eliminados.
- [x] 28. Módulo `warehouse`.
  - Hecho: `utils/alertProps.js`, `utils/warehouseHandlers.js`, `hooks/useWarehousePage.js`; página delgada; barrels eliminados; tests de caracterización y handlers en verde.
- [x] 29. Componer features en `app/`: eliminar barrel files restantes y cross-feature imports; aplicar `import/no-restricted-paths` como error. Criterio: regla en error y sin violaciones.
  - Hecho: APIs compartidas movidas a `src/api/`; enums/constantes a `src/constants/`; helpers a `src/utils/`; `authSlice`/`settingsSlice` a `src/redux/`; composición Settings→SettingsProductCategories vía `src/App.jsx`; barrels restantes eliminados; `import/order` y `import/no-restricted-paths` en error con `eslint-plugin-import`; tests exentos de boundaries. `npm run lint` exit 0.
- [x] 30. Verificación final: lint, typecheck, tests y build del cliente; actualizar RTM en `docs/traceability/refactor-react-modules.md`. Criterio: todo en verde, sin regresiones.
  - Hecho: RTM en `docs/traceability/refactor-react-modules.md`; `npm run lint` exit 0; `tsc --noEmit -p apps/client` exit 0; 216 archivos / 601 tests en verde; `npm run build` OK.
- [x] 31. Eliminar código legacy reemplazado y verificado. Criterio: ningún import apunta a rutas eliminadas; tests en verde.
  - Hecho: barrels y rutas antiguas eliminadas; sin imports a rutas inexistentes (lint, tests y build en verde).
- [x] 32. Skill `.opencode/skills/react-style-guide/SKILL.md` registrada en AGENTS.md y main.md (completada en fase previa).
