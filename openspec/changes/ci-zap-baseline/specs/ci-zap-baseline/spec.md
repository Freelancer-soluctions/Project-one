## Purpose

Light DAST / ZAP baseline (passive) contra el contenedor efímero del Stage 4, blocking desde día 1.

## ADDED Requirements

### Requirement: ZAP baseline blocking desde día 1

El job `zap-baseline` SHALL ejecutar `zaproxy/action-baseline` (passive only) contra el contenedor efímero y ser bloqueante desde el día 1, con `rules.tsv` completo y supresiones solo vía `security/exceptions.yml`.

#### Scenario: Baseline blocking

- **WHEN** el scan detecta alertas no suprimidas
- **THEN** el job falla (blocking)

### Requirement: Reutilización del contenedor efímero

El job SHALL reutilizar el contenedor efímero (PG + Floci) del patrón `image-boot-smoke` (transfer-package → docker load).

#### Scenario: Reutilización

- **WHEN** se ejecuta el scan
- **THEN** usa el contenedor efímero ya levantado, sin rebuild
