# Proposal

## Why

`CODEOWNERS` asigna `apps/server/Dockerfile` y `apps/server/tsconfig.build.json` al equipo de backend (`apps/server/`, línea 8) y `tsconfig.base.json` al equipo core (`*`, línea 2). Ninguno de esos equipos es el responsable de infraestructura de build: backend puede aprobar por sí solo cambios en la imagen de producción. No hay verificación mecánica que ate estos archivos a una configuración aprobada por devops. Esto cubre parcialmente PW.6.2 (verificación de configuraciones aprobadas).

## What Changes

- Añadir `apps/server/Dockerfile`, `apps/server/tsconfig.build.json` y `tsconfig.base.json` a `.github/CODEOWNERS` con owner `@Freelancer-soluctions/devops-team`, al FINAL del archivo (last-match-wins).
- Crear `.github/config-baseline.json` con el SHA256 aprobado de esos tres archivos.
- Añadir un job CI (`config-drift`) en `ci.yml` que compare el SHA256 actual contra el baseline en cada `pull_request`. Se cablea al agregador `prebuild-governance-complete` (required check del ruleset).
- Documentar el procedimiento de actualización del baseline en `docs/CONTEXT-CICD.md` (sección de drift de configuración).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

(none)

## Impact

- Affected code: `.github/CODEOWNERS`, `.github/workflows/ci.yml` (nuevo job + `needs` del agregador de gobernanza), `.github/config-baseline.json` (nuevo), `docs/CONTEXT-CICD.md`.
- No API, schema, ni código de aplicación afectado.

## Non-goals

- No se introduce policy-as-code completo (OPA/Conftest) — fuera de alcance.
- No se cambia el proceso de review existente.
- No se verifica continuidad post-merge: el job solo corre en PR/merge queue (`ci.yml` no tiene `schedule`). Una comprobación programada sobre `main` queda como change futuro.

## Riesgos

- Bajo: el baseline debe actualizarse cuando se cambie la config intencionalmente; el job falla hasta que el PR incluya el baseline actualizado.
- Medio (modelo de amenaza): un PR puede modificar config y baseline juntos. El control real es que cualquier cambio en `.github/**` (incluido el baseline) exige revisión de devops; la garantía se reduce a "devops aprueba la actualización del baseline". Ver design.md D4.

## Dependencias

- Ninguna. Change independiente.
