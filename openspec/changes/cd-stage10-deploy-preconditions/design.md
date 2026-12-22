# Design - cd-stage10-deploy-preconditions

## Decisiones

- D1: El digest del candidato se compara byte-a-byte contra el digest registrado en el Record PASS de Stage 9 y contra el desplegado en staging; cualquier diferencia falla cerrado antes de aplicar.
- D2: gh attestation verify se ejecuta contra el digest y falla si la identidad/issuer no coincide con el workflow de build.
- D3: El Record PASS de Stage 9 debe estar vigente (commit SHA + digest + edad maxima); reutiliza cd-stage9-acceptance-verification como productor.
- D4: El rol OIDC de produccion se crea solo tras un job de prueba que captura el sub real (incluye repository_owner_id/repository_id para repos creados despues de 2026-07-15); aud=sts.amazonaws.com.
- D5: Credenciales de plan (read-only) y apply (mutacion) son roles distintos; el apply role solo se asume tras gate de Stage 9.
- D6: Concurrencia: group deploy-production, cancel-in-progress:false. queue:single por defecto; queue:max solo si se quiere preservar pendientes (cada run trae su propio record).
- D7: Reconciliacion con deploy-production existente: las verificaciones de acceptance record y release readiness (deploy.yml:1124-1151) y el pin de digest ya existen; este change las endurece y añade attestation verify + OIDC probe + separacion de creds, evitando duplicacion.

## ADR/RFC

- ADR: cd-stage10-deploy-preconditions implementa item de la caja DEPLOY Stage 10 (§14.9).

## Threat model

- Fail-closed en precondiciones; sin bypass; gates de produccion no se saltan.

## Agregador

- Registrado en stage10-deploy-\* aggregator (dueño: cd-stage10-deploy-aggregator-topology). Membership declarada aqui; el registro (needs) solo lo escribe el owner.

## Archivos afectados

- .github/workflows/deploy.yml
- scripts/ci/ (nuevo script del change)
- docs/ci-cd/ci-cd-pipeline-empresarial.md
- docs/traceability/cd-stage10-deploy-preconditions.md

## Review findings

- Review findings (2026-12-19, reviewer): reconciliacion con checks existentes de deploy-production (acceptance record, release readiness, digest pin) y concurrency group.

## Veredicto

- **Bloqueante**.
