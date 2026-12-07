# Proposal

## Why

El substage SUPPLY CHAIN (build-time) requiere que las dependencias (actions de GitHub y imágenes Docker base) se actualicen de forma automática y controlada: Dependabot semanal para los ecosistemas `github-actions` y `docker`, con grouping de PRs, cooldown y SHA-pinning de actions con comentario de versión para que Dependabot bumpee los SHAs. Sin esta policy, las actions se quedan stale (drift) y las bases Docker no se actualizan, acumulando CVEs y aumentando la superficie de ataque del pipeline de supply chain.

Nota: el repositorio ya tiene SHA-pinning completo (315 refs, 0 tags mutables, change `sha-pinning-remaining-actions` archivado 2026-11-11) y zizmor `unpinned-uses` bloquea (FASE 2, desde 2026-11-10). Este change audita y documenta la policy, no crea el pinning desde cero.

## What Changes

- Auditar y actualizar `.github/dependabot.yml` para los ecosistemas `github-actions` (raíz, weekly, prefix `ci`) y `docker` (`apps/server`, weekly, prefix `ci`), añadiendo grouping (`minor-and-patch`) y cooldown (3 días) donde falten.
- Auditar `npm` ecosystem (raíz, weekly, lunes 03:00 UTC) — ya existente con cooldown 7 días (change `sca-lockfile-compliance`) y grouping de dev-dependencies; añadir grouping de dev-deps minor/patch si falta. Respetar el orden de grupos (security-patches primero, luego dev-dependencies) por la regla de primer-match de Dependabot.
- Verificar que todas las actions en `.github/workflows/` están pineadas a SHA de 40 caracteres con comentario de versión (`# vX` o `# vX.Y.Z`), verificado por zizmor `unpinned-uses` (hash-pin policy). Normalizar comentarios a `# vX` si se encuentran `# vX.Y.Z` (el estándar del repo, establecido por `sha-pinning-remaining-actions`).
- Documentar la interacción con el gate de base-image allowlist (`validate-base-image.mjs`, change `ci-build-base-image-allowlist`): los PRs de Dependabot para docker fallarán el required check `config-drift` porque el digest de la base cambia y `approved-base-images.json` + `config-baseline.json` (hash del Dockerfile) deben actualizarse en el mismo PR. Documentar el flujo de trabajo para PRs de docker.
- Documentar la rutina mensual de revisión: batch-merge patch+minor, evaluar majors aparte, ignore de majors react/react-dom. Precondición: verificar que los gates DCO/verify-signatures pasan en PRs de Dependabot.
- Actualizar `docs/CONTEXT-CICD.md` §5.7/§5.8 (o §9) con la policy de Dependabot (no §29, que cubre escaneo de imagen).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

(none)

## Impact

- Affected code: `.github/dependabot.yml`, `.github/workflows/*.yml` (verificación de SHA-pinning), `docs/CONTEXT-CICD.md` (policy de Dependabot).
- No API, schema ni código de aplicación. Cambio de CI/CD puramente.

## Non-goals

- No se añade Renovate (Dependabot es la herramienta elegida).
- No se modifica el escaneo ni el SBOM (changes existentes).
- No se añade Harden-Runner (change separado `ci-build-harden-runner`).
- Nota: las extensiones del ecosistema npm (grouping, cooldown, rutina mensual, ignore de majors react/react-dom) van más allá de los items de la caja SUPPLY CHAIN (que solo menciona docker + github-actions), pero son coherentes con la policy de Dependabot del repositorio y se incluyen por completitud.

## Riesgos

- Bajo: Dependabot puede generar muchos PRs si no se agrupan. Mitigación: grouping de minor/patch.
- Bajo: los PRs de Dependabot para docker fallarán el gate `config-drift` hasta que se actualicen `approved-base-images.json` y `config-baseline.json`. Mitigación: documentar el flujo de trabajo y añadir tarea de verificación.
- Bajo: los gates DCO/verify-signatures pueden fallar en PRs de Dependabot. Mitigación: verificar y documentar la excepción si aplica.

## Dependencias

- Independiente. No depende de `ci-build-runner-hardening` (zizmor ya bloquea y SHA-pinning ya está completo).
