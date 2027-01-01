# Proposal: Refactor React Modules

## Why

El frontend de Project One (apps/client) acumula módulos React que incumplen las buenas prácticas documentadas en `docs/Guia-de-orden-y-organización-de-código-React.md` y `docs/quality/code-style.md`: componentes grandes, lógica de negocio en vistas, hooks mal nombrados, efectos innecesarios, imports desordenados y límites entre features rotos. Esto dificulta el mantenimiento, las pruebas y la incorporación de nuevos desarrolladores. Ahora que existe una guía definitiva y una skill de estilo, es el momento de refactorizar de forma incremental y verificable.

## What Changes

- Refactorizar módulos de `apps/client/src` para cumplir la guía de orden y organización de código React.
- Extraer lógica pura a `utils/`, estado/efectos a custom hooks y reglas de negocio a módulos de dominio.
- Reorganizar carpetas por feature (Bulletproof React) y eliminar barrel files / cross-feature imports.
- Aplicar `import/order`, `no-restricted-paths` y límites de features vía ESLint.
- Sin cambios de comportamiento (refactor puro): `skip_specs: true`.

## Capabilities

Ninguna nueva ni modificada: refactor puro sin cambios de comportamiento.

## Impact

- Código: `apps/client/src/**` (componentes, hooks, utils, features). Módulos cubiertos (todos los existentes): attendance, auth, clientOrder, clients, employeeCatalogs, employees, events, expenses, home, inventoryMovement, news, notes, payroll, performanceEvaluation, permission, products, providerOrder, providers, purchase, sales, settings, settingsProductCategories, stock, users, vacation, warehouse.
- Tooling: ESLint config, tsconfig, CI gates.
- Riesgo: regresiones visuales/funcionales si no hay tests; mitigado con tests de caracterización y PRs pequeños.
