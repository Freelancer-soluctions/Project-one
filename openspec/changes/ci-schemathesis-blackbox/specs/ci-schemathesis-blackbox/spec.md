## Purpose

Capa negra sobre la imagen del Stage 3 que valida el contrato OpenAPI dinámicamente con Schemathasis, de forma
fail-closed y reproducible, aportando evidencia (JUnit) como insumo de Stage 9.

## ADDED Requirements

### Requirement: Wiring al agregador postbuild-security

El job `schemathesis-blackbox` SHALL entrar en `needs` de `postbuild-security-complete` y autorizar su path-scope en `scripts/ci/stage-aggregator-verdict.mjs` (modo `postbuild-security`), con tests `npm run test:scripts`.

#### Scenario: Wiring

- **WHEN** se añade el job al Stage 4
- **THEN** entra en `needs` de `postbuild-security-complete`
- **AND** su path-scope se autoriza en `stage-aggregator-verdict.mjs` (modo `postbuild-security`)
- **AND** los tests `npm run test:scripts` pasan

### Requirement: Ejecución de Schemathasis contra la imagen del Stage 3

El pipeline SHALL ejecutar Schemathasis contra la imagen construida en el Stage 3 (mismo digest, sin rebuild) en el Stage 4
(POST-BUILD).

#### Scenario: Imagen del Stage 3

- **WHEN** el Stage 4 se ejecuta
- **THEN** levanta la imagen del Stage 3 vía transfer-package (tar → `docker load`, no rebuild)
- **AND** ejecuta `schemathesis run` contra ella

### Requirement: Fail-closed (exit 1 y 2)

El job SHALL fallar si Schemathasis retorna exit 1 (check falló o bug reportado) o exit 2 (no pudo ejecutar nada).

#### Scenario: Exit 1

- **WHEN** Schemathasis retorna exit 1
- **THEN** el job falla

#### Scenario: Exit 2

- **WHEN** Schemathasis retorna exit 2 (config/schema inválido)
- **THEN** el job falla (fail-closed)

### Requirement: Reproducibilidad

La ejecución SHALL usar `--seed` o `--generation-deterministic` para runs idénticos entre corridas.

#### Scenario: Seed fijo

- **WHEN** se ejecuta Schemathesis en CI
- **THEN** se pasa `--seed` (o `--generation-deterministic`) para reproducibilidad

### Requirement: Reporte JUnit y evidencia

La ejecución SHALL generar reporte JUnit (`--report junit`) y subirlo como artifact con `if: always()`.

#### Scenario: Artifact JUnit

- **WHEN** el job finaliza (éxito o fallo)
- **THEN** el reporte JUnit se sube como artifact

### Requirement: Fail-on warnings

El job SHALL listar en `fail-on` los warnings `missing_auth`, `rate_limited`, `missing_test_data`,
`validation_mismatch` para evitar falsos verdes con 401/403/429/404.

#### Scenario: Warnings listados

- **WHEN** Schemathasis detecta respuestas mayoritarias 401/403/429/404 (umbral `missing_test_data` = ≥10% de 404)
- **THEN** el job falla (no pasa silenciosamente)
- **AND** el entorno efímero DEBE tener datos de prueba sembrados ANTES del run; sin ellos `missing_test_data` hace fallar el gate

### Requirement: Demarcación recíproca authz/contrato

Schemathasis SHALL cubrir contrato/shape (401/403 como respuestas posibles) y security-functional SHALL cubrir la lógica de permisos (403 con sesión válida sin permiso).

#### Scenario: Demarcación

- **WHEN** se evalúa authz
- **THEN** Schemathasis cubre contrato/shape
- **AND** security-functional cubre lógica de permisos

### Requirement: Evidencia de seguridad (PW.8.2)

El resultado de Schemathasis SHALL contar como evidencia de seguridad (NIST SSDF PW.8.2) además de evidencia de testing.

#### Scenario: Evidencia PW.8.2

- **WHEN** Schemathasis finaliza
- **THEN** su JUnit se vincula como evidencia de seguridad PW.8.2

### Requirement: Resumen de cobertura en el PR

La Action oficial SHALL publicar el schema coverage summary como comentario de PR (requiere `pull-requests: write`).

#### Scenario: Comentario en PR

- **WHEN** el job corre en un PR
- **THEN** se publica el resumen de cobertura del schema como comentario en el PR

### Requirement: Convención de evidencia

El job SHALL adoptar la convención `evidence-<job>-<run_id>` (naming, retención ≤400 días en GH + export externo 7 años,
contenido mínimo JUnit, `if: always()`), definida en `ci-test-evidence`.

#### Scenario: Evidencia

- **WHEN** el job finaliza (éxito o fallo)
- **THEN** se sube un artifact con naming `evidence-schemathesis-<run_id>`
- **AND** se aplica la retención definida en ci-test-evidence
