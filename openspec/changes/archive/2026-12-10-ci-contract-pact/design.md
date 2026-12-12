## Contexto

Consumer-driven contracts (Pact) intra-workspace en Stage 4 (POST-BUILD): consumer tests en `apps/client` + verificación
del proveedor en PR. Sin can-i-deploy/record-deployment (movidos a change dedicado).

## Decisiones

### D1 — MSW/Pact intra-workspace (resuelta, definitiva)

- Este change NO usa Pact Broker. Intra-workspace: MSW/Pact handlers compartidos (§36.3.6).
- Pacts se guardan como artefactos versionados o se pasan por artifact entre job client y server.
- Pact Broker + can-i-deploy + record-deployment quedan en `ci-contract-pact-broker` (change dedicado, condicionado).

### D2 — Verificación del proveedor en PR (Stage 4)

- El server verifica los contratos publicados por el client en CI, contra el transfer-package (sin rebuild).

### D3 — can-i-deploy/record-deployment → change dedicado

- Movidos a `ci-contract-pact-broker` (condicionado a broker + consumidor externo) y Stage 6/10.

### D4 — Puede dividirse en 2 changes

- "consumer tests" y "provider verification" si el alcance es grande.

## Threat model (N/A — documentación CI)

- Secretos JWT y BD sembrada: credenciales de test hardcodeadas, no secretos del repo.
- PRs de fork: sin secretos del repo; el job falla si faltan credenciales.
- `pull-requests: write` no expone secrets.
- Contract tests fuera de cuarentena (protected path).

## Migración / Rollback

- Sin cambios de app. Rollback = revertir el commit. Pact Broker es infra externa (fuera de este change).
