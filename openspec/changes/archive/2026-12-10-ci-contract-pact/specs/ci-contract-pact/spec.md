## Purpose

Consumer-driven contracts (Pact) intra-workspace en Stage 4 (POST-BUILD): consumer tests en `apps/client` + verificación
del proveedor en PR. Sin can-i-deploy/record-deployment (movidos a change dedicado).

## ADDED Requirements

### Requirement: Consumer tests en apps/client

El monorepo SHALL incluir consumer tests en `apps/client` que generen los pacts (consumer side).

#### Scenario: Generación de pacts

- **WHEN** se ejecutan los consumer tests en `apps/client`
- **THEN** se generan los pacts del consumidor
- **AND** los pacts se publican como artefactos versionados (o pasados por artifact al job del proveedor)

### Requirement: Verificación del proveedor en PR

El pipeline SHALL verificar que el proveedor (server) cumple los contratos publicados por el consumidor (client) en el
Stage 4 (POST-BUILD), contra el artefacto del Stage 3 (transfer-package, sin rebuild).

#### Scenario: Verificación

- **WHEN** el Stage 4 se ejecuta en un PR
- **THEN** se ejecuta la verificación del proveedor (Pact) contra los pacts generados por el consumidor
- **AND** si falla, el job falla

### Requirement: Monorepo intra-workspace (Pact)

Para monorepo, los contratos intra-workspace (server ↔ client) SHALL usar Pact (pacts versionados en `contracts/pacts/`).
MSW queda como opción alternativa (§36.3.6), pero el mecanismo elegido es Pact.

#### Scenario: Intra-workspace

- **WHEN** no hay consumidor externo
- **THEN** se usan pacts Pact versionados dentro del monorepo
- **AND** Pact Broker solo si hay consumidor externo

### Requirement: Convención de evidencia

El job SHALL adoptar la convención `evidence-<job>-<run_id>` (naming, retención ≤400 días en GH + export externo 7 años,
JUnit, `if: always()`), definida en `ci-test-evidence`.

#### Scenario: Evidencia

- **WHEN** el job finaliza (éxito o fallo)
- **THEN** se sube un artifact con naming `evidence-contract-pact-<run_id>`
- **AND** se aplica la retención definida en ci-test-evidence

### Requirement: Flaky protected paths

Los contract tests SHALL NO cuarentenarse (§23.3, protected paths).

#### Scenario: Protected paths

- **WHEN** un contract test es flaky
- **THEN** NO se cuarentena (protected path)

## OUT OF SCOPE (movidos a change dedicado `ci-contract-pact-broker`)

- `can-i-deploy` (PR y por entorno) → change dedicado, condicionado a existir Pact Broker + consumidor externo.
- `record-deployment` (post-deploy) → Stage 6/10, fuera de Stage 4.
