# Design - cd-stage10-cdn-invalidation

## Decisiones

- D1: Solo paths NO versionados (sin hash en el nombre) se invalidan.
- D2: La invalidacion corre despues de llegar al 100% del rollout.
- D3: Assets con hash en el nombre NO se invalidan.
- D4: Contar paths contra los 1.000 gratis/mes de toda la cuenta AWS (un comodin cuenta como 1).
- D5: Si no usan CloudFront -> N/A (exit 0), no bloquea el release (advisory/no-bloqueante).
- D6: Falla de invalidacion no bloquea el release; se registra como advisory con exit 0 + warning (alineado con §14.9 nota 2396). El agregador estricto cuenta el job como success (no skip). Esto permite que el gate smoke (if: always() con precondicion explicita) no se salte ni se bloquee falsamente.

## ADR/RFC

- ADR: cd-stage10-cdn-invalidation implementa item de la caja DEPLOY Stage 10 (§14.9).

## Threat model

- Fail-closed en precondiciones; sin bypass; gates de produccion no se saltan.

## Agregador

- Registrado en stage10-deploy-\* aggregator (dueño: cd-stage10-deploy-aggregator-topology). Membership declarada aqui; el registro (needs) solo lo escribe el owner.

## Archivos afectados

- .github/workflows/deploy.yml
- scripts/ci/ (nuevo script del change)
- docs/ci-cd/ci-cd-pipeline-empresarial.md
- docs/traceability/cd-stage10-cdn-invalidation.md

## Review findings

- Review findings (2026-12-19, reviewer): semantica advisory definida como exit-0-with-warning para coherencia con agregador estricto; verdict de dos ejes (ejecucion obligatoria vs fallo no bloqueante).

## Veredicto

- **Bloqueante si CloudFront en uso; no bloquea el release (advisory post-100%)**.
