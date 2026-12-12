# Proposal

## Why

El job `trivy` de `build.yml` (L363-484 tras este change; antes L360-416) ya bloquea CRITICAL+HIGH con fix (`exit-code: '1'`), pero tiene tres huecos: (1) `--ignore-unfixed` oculta vulnerabilidades en paquetes EOL/no corregibles, que nunca bloquean; (2) no hay retry si la BD de Trivy no se descarga (`FATAL failed to download vulnerability DB`), lo que hace el gate frágil; (3) no existe `.trivyignore`, y si se crea, no está vinculado a `security/exceptions.yml` (máx 90 días, validado por `security-exceptions-check`).

## What Changes

- Añadir retry (3 intentos) en la descarga de la BD de Trivy (`setup-trivy` v0.70.0 + `trivy image --download-db-only`); fail-closed si se agota, y `cache: 'false'` en los `trivy-action` para que ningún snapshot pise la BD recién descargada.
- Añadir step que falle si hay hallazgos en el grupo `will_not_fix`/`fix_deferred`/`end_of_life` sin excepción documentada en `security/exceptions.yml` con `expires`.
- Documentar en `docs/CONTEXT-CICD.md` §29 que `.trivyignore` (si se crea) debe vincularse a `security/exceptions.yml`.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

(none)

## Impact

- Affected code: `.github/workflows/build.yml` (job `trivy`; se añade `actions/checkout`, que el job no tenía), `scripts/ci/validate-trivy-unfixed.mjs` (nuevo), `scripts/ci/validate-trivy-unfixed.test.mjs` (nuevo), `docs/CONTEXT-CICD.md` §29.1.
- No API, schema ni código de aplicación. Cambio de CI/CD puramente.

## Non-goals

- No se cambia la severidad del escaneo (CRITICAL+HIGH blocking se mantiene).
- No se añade un job nuevo (steps dentro del job `trivy` existente).

## Riesgos

- Bajo: el retry añade ~30s al job si la BD falla. Aceptable.
- Bajo: el grupo `will_not_fix`/EOL puede tener falsos positivos. Mitigación: excepción documentada en `security/exceptions.yml`.
- Conocido (verificado 2026-12-02): con la base Alpine actual ese grupo está vacío (Alpine no emite `will_not_fix`/`fix_deferred`/`end_of_life`), así que el gate no produce rojo hoy; cierra el hueco para cuando cambie la base. No se presenta como cobertura activa.

## Dependencias

- Ninguna. Change independiente. Requiere que `security/exceptions.yml` y `security-exceptions-check` ya existan (implementados).
- Nota: merge-level blocking depende de que `ci-build-gates` vincule `build-complete` al ruleset 21227644 (fuera de scope de este change).

## Gate (blocking desde día uno, sin fase advisory)

- Retry pre-step: 3 intentos de descarga de BD. Si se agotan → exit 1 (fail-closed).
- Step blocking (CRITICAL+HIGH con fix): ya implementado, `exit-code: '1'`.
- Step will_not_fix/EOL: falla si hay hallazgos en ese grupo sin excepción activa en `security/exceptions.yml`. Fail-closed si el JSON no existe, no parsea o no tiene `Results`, o si el YAML de excepciones es inválido.
