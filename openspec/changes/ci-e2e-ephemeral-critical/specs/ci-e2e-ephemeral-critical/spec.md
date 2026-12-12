## Purpose

E2E efímero de recorridos críticos en Stage 4 (POST-BUILD), complementario a `ci-e2e` (job completo, deshabilitado) y a
la regresión completa del Stage 7.

## ADDED Requirements

### Requirement: Subset crítico de E2E en Stage 4

El pipeline SHALL ejecutar, en el Stage 4 (POST-BUILD), un subset de E2E con solo los recorridos críticos (happy paths),
sobre un entorno efímero, contra el artefacto del Stage 3 (transfer-package, sin rebuild).

#### Scenario: Subset crítico

- **WHEN** el Stage 4 se ejecuta en un PR
- **THEN** se levanta un entorno efímero (servicios postgres/floci + docker load del transfer-package)
- **AND** se ejecutan solo los recorridos críticos de Playwright (tag `@critical`)
- **AND** la regresión completa sigue en Stage 7 (no se duplica)

#### Scenario: Journeys críticos (subset)

- **WHEN** se define el subset crítico
- **THEN** incluye solo happy paths críticos (ej. login, CRUD core de módulos principales)
- **AND** NO duplica los recorridos de la regresión completa del Stage 7

| Journey `@critical`                    | Spec                        |
| -------------------------------------- | --------------------------- |
| Login válido + sesión persistida       | `tests/login.spec.js`       |
| Listado de usuarios                    | `tests/users-crud.spec.js`  |
| Listado de ventas                      | `tests/sales-view.spec.js`  |
| Pedidos de cliente + editor de detalle | `tests/orders-view.spec.js` |

### Requirement: Consumo del transfer-package y client-dist

El subset SHALL correr contra el artefacto del Stage 3 (transfer-package, tar → docker load), sin rebuild, y consumir `client-dist` para el frontend.

#### Scenario: client-dist

- **WHEN** el subset se ejecuta
- **THEN** consume `client-dist` (build del frontend) además del transfer-package

#### Scenario: Transfer-package

- **WHEN** el subset se ejecuta
- **THEN** consume el transfer-package del Stage 3 (tar → docker load)
- **AND** no hace rebuild de la imagen

### Requirement: Trace on-first-retry y artifact

La ejecución SHALL usar `trace: 'on-first-retry'` y subir los traces como artifact en fallo.

#### Scenario: Artifact de traces

- **WHEN** el subset crítico falla
- **THEN** los traces se suben como artifact para debugging

### Requirement: No duplicación con Stage 7

El subset crítico SHALL NO duplicar los recorridos de la regresión completa del Stage 7.

#### Scenario: Sin duplicación

- **WHEN** se define el subset crítico
- **THEN** solo incluye happy paths críticos; la regresión completa permanece en Stage 7

### Requirement: Modo de activación blocking desde día 1

El gate SHALL ser blocking desde el día 1 (sin advisory ciego ni ratchet sin criterio de graduación).

#### Scenario: Blocking desde día 1

- **WHEN** el gate se activa
- **THEN** falla el job ante cualquier fallo (blocking)

### Requirement: Convención de evidencia

El job SHALL adoptar la convención `evidence-<job>-<run_id>` (naming, retención ≤400 días en GH + export externo 7 años,
traces, `if: always()`), definida en `ci-test-evidence`.

#### Scenario: Evidencia

- **WHEN** el job finaliza (éxito o fallo)
- **THEN** se sube un artifact con naming `evidence-e2e-critical-<run_id>` (job id `e2e-critical`)
- **AND** se aplica la retención definida en ci-test-evidence
