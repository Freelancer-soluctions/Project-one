# Design

## Context

El job `config-drift` de `ci.yml` ya verifica SHA256 de `apps/server/Dockerfile`, `apps/server/tsconfig.build.json` y `tsconfig.base.json` contra `.github/config-baseline.json`. Pero la imagen base (`FROM node:22-alpine@sha256:...`) no tiene una lista aprobada independiente — solo se detecta el cambio del hash completo del Dockerfile.

Referencia: proposal.md — Why.

## Goals / Non-Goals

**Goals:**

- Crear `.github/approved-base-images.json` con imagen, digest, owner, fecha de aprobación.
- Añadir step en `config-drift` que verifique que la base image está en la lista.
- Fail-closed: si la lista falta o la base no está → fail.

**Non-Goals:**

- No cambiar el Dockerfile.
- No introducir registro privado.

## Decisions

**D1: Formato de la lista aprobada**

- JSON: `{ "images": [ { "image": "node:22-alpine", "digest": "sha256:...", "owner": "@Freelancer-soluciones/devops-team", "approved": "2026-12-01" } ] }`.
- Pattern: sigue el patrón de `.github/config-baseline.json` (versionado, auditado).

**D2: Step en `config-drift` (no job nuevo)**

- El step extrae el primer `FROM` del Dockerfile (stage `base`, `apps/server/Dockerfile:23`) con regex `^FROM\s+(\S+)` y verifica que la imagen+digest está en la lista.
- El Dockerfile tiene 4 FROM lines (L23 base, L27 deps, L59 build, L87 runtime); solo el primero (stage `base`) se verifica.
- Error message: si la base no está en la lista o el digest cambió, indicar que se debe actualizar AMBOS `.github/config-baseline.json` y `.github/approved-base-images.json` en el mismo PR.
- Alternativa: job nuevo. Rechazada por duplicación de checkout/permissions.

**D3: Fail-closed**

- Si `.github/approved-base-images.json` no existe → fail.
- Si la base image no está en la lista → fail.
- Si el digest cambió sin actualizar la lista → fail.

**D4: Lógica en `scripts/ci/validate-base-image.mjs`, no inline en el YAML**

- El step es `run: node scripts/ci/validate-base-image.mjs` (defaults: `apps/server/Dockerfile` y `.github/approved-base-images.json`).
- Motivo: el JS inline del step de baseline no es testeable ni lo valida `actionlint`; la lógica fail-closed (parseo del `FROM`, forma de la lista) sí necesita tests. Sigue el patrón de `scripts/ci/**` (cubierto por `npm run test:scripts`, CODEOWNERS devops).
- Añadido respecto al design original: se exige `@sha256:` en la primera `FROM` (la convención del repo es base por digest) y que cada entrada de la lista tenga `image`, `digest` (`sha256:<64 hex>`), `owner` y `approved` (`YYYY-MM-DD`); una entrada incompleta invalida la lista entera.
- Solo se valida el primer `FROM` (stage `base`); `FROM base AS deps|runtime` no se verifica (hereda la base validada).

## Risks / Trade-offs

- [Riesgo] Falsos positivos si se añade una nueva base sin actualizar la lista. Mitigación: el error es accionable (indica cómo actualizar).

## Migration Plan

1. Crear `.github/approved-base-images.json` con la base actual.
2. Crear `scripts/ci/validate-base-image.mjs` + tests.
3. Añadir step en `config-drift` de `ci.yml`.
4. Ejecutar `actionlint` sobre `ci.yml`.
5. Actualizar `docs/CONTEXT-CICD.md` §17 y §29.

## Rollback

Revertir el commit. Sin efectos secundarios.
