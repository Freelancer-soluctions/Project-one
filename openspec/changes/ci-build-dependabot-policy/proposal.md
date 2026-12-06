# Proposal

## Why

El substage SUPPLY CHAIN (build-time) requiere que las dependencias (actions de GitHub y imágenes Docker base) se actualicen de forma automática y controlada: Dependabot semanal para los ecosistemas `github-actions` y `docker`, con grouping de PRs, cooldown (3 días por defecto para version updates) y SHA-pinning de actions con comentario `# vX` para que Dependabot bumpee los SHAs. Sin esta policy, las actions se quedan stale (drift) y las bases Docker no se actualizan, acumulando CVEs y aumentando la superficie de ataque del pipeline de supply chain.

## What Changes

- Auditar y actualizar `.github/dependabot.yml` para los ecosistemas `github-actions` (raíz, weekly, prefix `ci`) y `docker` (`apps/server`, weekly, prefix `ci`), con grouping (`minor-and-patch` para dev-deps) y cooldown.
- Añadir regla de SHA-pinning: todas las actions en `.github/workflows/` deben estar pineadas a SHA de 40 caracteres con comentario de versión (`# vX.Y.Z`), verificado por zizmor `unpinned-uses`.
- Auditar `npm` ecosystem (raíz, weekly, lunes 03:00 UTC) — ya existente con cooldown 7 días; añadir grouping de dev-deps minor/patch si falta.
- Documentar la rutina mensual de revisión: batch-merge patch+minor, evaluar majors aparte, ignore de majors react/react-dom.
- Actualizar `docs/CONTEXT-CICD.md` §29 con la policy de Dependabot.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

(none)

## Impact

- Affected code: `.github/dependabot.yml`, `.github/workflows/*.yml` (SHA-pinning), `docs/CONTEXT-CICD.md` §29.
- No API, schema ni código de aplicación. Cambio de CI/CD puramente.

## Non-goals

- No se añade Renovate (Dependabot es la herramienta elegida).
- No se modifica el escaneo ni el SBOM (changes existentes).
- No se añade Harden-Runner (change separado `ci-build-harden-runner`).
- Nota: las extensiones del ecosistema npm (grouping, cooldown, rutina mensual, ignore de majors react/react-dom) van más allá de los items de la caja SUPPLY CHAIN (que solo menciona docker + github-actions), pero son coherentes con la policy de Dependabot del repositorio y se incluyen por completitud.

## Riesgos

- Bajo: Dependabot puede generar muchos PRs si no se agrupan. Mitigación: grouping de minor/patch.
- Bajo: SHA-pinning requiere actualizar todos los workflows existentes. Mitigación: hacerlo incrementalmente con Dependabot.

## Dependencias

- Independiente. Puede ejecutarse en paralelo con `ci-build-runner-hardening`.
- Recomendado ejecutar después de `ci-build-runner-hardening` para que zizmor verifique el SHA-pinning.
