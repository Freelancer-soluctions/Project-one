# ci-zap-baseline Specification

## Purpose

Light DAST / ZAP baseline (passive) contra el contenedor efímero del Stage 4, blocking desde día 1.

## Requirements

### Requirement: ZAP baseline blocking desde día 1

El job `zap-baseline` SHALL ejecutar `zaproxy/action-baseline` (passive only) contra el contenedor efímero y ser bloqueante desde el día 1, con `rules.tsv` completo y supresiones solo vía `security/exceptions.yml`.

#### Scenario: Baseline blocking

- **WHEN** el scan detecta alertas no suprimidas
- **THEN** el job falla (blocking)

### Requirement: Reutilización del contenedor efímero

El job SHALL levantar su propio contenedor efímero (PG + Floci) siguiendo el patrón `image-boot-smoke` (transfer-package → docker load), sin rebuild.

#### Scenario: Reutilización

- **WHEN** se ejecuta el scan
- **THEN** usa el contenedor efímero ya levantado, sin rebuild

### Requirement: Wiring al agregador de seguridad

El job SHALL entrar en `needs` de `postbuild-security-complete` y su skip path-scoped
(`server`/`shared`) SHALL estar autorizado en `scripts/ci/stage-aggregator-verdict.mjs`
(modo `postbuild-security`, `SCOPED_SECURITY_JOBS`), con tests en `npm run test:scripts`.

#### Scenario: Gate agregado

- **WHEN** `zap-baseline` falla
- **THEN** `postbuild-security-complete` falla y bloquea el merge

#### Scenario: Skip autorizado

- **WHEN** no cambiaron `server` ni `shared` y `zap-baseline` queda `skipped`
- **THEN** el veredicto autoriza el skip

### Requirement: Evidencia del scan

El job SHALL publicar la evidencia del scan con la convención
`evidence-zap-baseline-<run_id>` (HTML/Markdown/JSON), con `if: always()` y retención
≤ 400 días.

#### Scenario: Evidencia en éxito y en fallo

- **WHEN** el job termina, con éxito o con alertas
- **THEN** se sube el artifact `evidence-zap-baseline-<run_id>` con los informes del scan
