# Design

## Context

El job `build-complete` (build.yml:735, name `Build Complete`, ESTRICTO) es el agregador general del Stage 3 (BUILD) en `build.yml`. Agrega `build-substage-complete`, `build-security-complete`, `build-quality-complete`. El job `build-security-complete` (build.yml:1200) agrega los controles de seguridad de build (`image`, `trivy`). Sin `build-security-complete`, un fallo en seguridad de build no bloquea el Stage 4.

Nota: existe un `build-complete` distinto en `ci.yml:4145` (name `Build Complete`) que agrega compile jobs (`repo-discovery`, `client-build`, `server-build`). Ambos se llaman `Build Complete` (nombre congelado) pero son agregadores de workflows distintos. Ver nota de nombre duplicado en §3.2 de CONTEXT-CICD.md.

Referencia: proposal.md — Why.

## Goals / Non-Goals

**Goals:**

- Crear job `build-security-complete` como agregador estricto de los controles de seguridad de build.
- `build-complete` (build.yml) contiene `build-security-complete` en sus `needs` (ya implementado en build.yml:736-739).
- Blocking desde día uno a nivel de job; merge-level via required check independiente.

**Non-Goals:**

- No modificar `prebuild-security-complete` (agregador pre-build en `ci.yml:4169`, Stage 2).
- No añadir nuevos controles de seguridad (solo el agregador).

## Decisions

**D1: Agregador estricto (fail on failure/cancelled/unauthorized skip)**

- Pattern: `ci-gaps-priority-1-2` (G2+G3) — veredicto ESTRICTO en `scripts/ci/stage-aggregator-verdict.mjs`.
- `if: always()`, `needs: [image, trivy]` (todos los controles de seguridad de build).
- Fail si cualquier need falla o se cancela.

**D2: `build-complete` (build.yml) contiene `build-security-complete`**

- `build-complete.needs` incluye `build-security-complete` (build.yml:736-739: `build-substage-complete`, `build-security-complete`, `build-quality-complete`).
- Si `build-security-complete` falla → `build-complete` falla → Stage 4 bloqueado.
- `build-security-complete` es un sub-agregador del Stage 3, no un peer de `build-complete`.

**D3: Distinto de `prebuild-security-complete`**

- `prebuild-security-complete` (ci.yml:4169) es el agregador del Stage 2 (pre-build security).
- `build-security-complete` es el agregador del Stage 3 (build security).
- No confundirlos. Nombres distintos por design.

**D4: Enforcement a nivel de merge**

- `build-complete` (build.yml) es un agregador interno del workflow. No está vinculado al ruleset 21227644 directamente.
- `build-security-complete` se vincula como required check independiente al ruleset 21227644 (task 1.4), mismo mecanismo que `Governance: PR Body Lint` (§3.2).
- Mientras no se bindee, el check se reporta pero **no** bloquea el merge.
- `build-complete` (ci.yml:4145) es el que está (o estará) vinculado al ruleset como `Build Complete`.

## Risks / Trade-offs

- [Riesgo] Nombre duplicado `Build Complete`: dos jobs con el mismo `name` en workflows distintos (`ci.yml:4145` y `build.yml:737`). Al vincular al ruleset, puede haber ambigüedad. Mitigación: renombrar el de `build.yml` a `Build Complete (build.yml)` (ya aplicado).
- [Riesgo] El agregador puede bloquear el pipeline si un control falla. Es el comportamiento deseado.

## Migration Plan

1. Crear job `build-security-complete` en `build.yml` como agregador estricto. ✅ (implementado)
2. `build-complete` (build.yml) contiene `build-security-complete` en `needs`. ✅ (ya en build.yml:736-739)
3. Extender `scripts/ci/stage-aggregator-verdict.mjs` con modo `build-security` + tests. ✅ (implementado)
4. Vincular `Build Security Complete` como required check independiente en ruleset 21227644. ⏳ (pendiente de confirmación del owner)
5. Ejecutar `actionlint` sobre `build.yml`. ✅
6. Actualizar `docs/CONTEXT-CICD.md` §29. ✅ (pendiente de actualizar §29.6)

## Rollback

Revertir el commit. Sin efectos secundarios.
