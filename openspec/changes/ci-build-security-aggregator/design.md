# Design

## Context

El job `build-complete` (ci.yml:4155, name `Build Complete`, ESTRICTO) es el agregador general del Stage 3 (BUILD). Actualmente agrega `repo-discovery`, `client-build`, `server-build`. No existe un agregador para los controles de seguridad de build (Trivy, SBOM validation, base-image, malware, scan-evidence). Sin `build-security-complete`, un fallo en seguridad de build no bloquea el Stage 4.

Referencia: proposal.md — Why.

## Goals / Non-Goals

**Goals:**

- Crear job `build-security-complete` como agregador estricto de los controles de seguridad de build.
- `build-complete` debe contener `build-security-complete` en sus `needs` (para que un fallo en seguridad de build bloquee el Stage 4).
- Blocking desde día uno.

**Non-Goals:**

- No modificar `prebuild-security-complete` (agregador pre-build en `ci.yml:3986`, Stage 2).
- No añadir nuevos controles de seguridad (solo el agregador).

## Decisions

**D1: Agregador estricto (fail on failure/cancelled/unauthorized skip)**

- Pattern: `ci-gaps-priority-1-2` (G2+G3) — veredicto ESTRICTO en `scripts/ci/stage-aggregator-verdict.mjs`.
- `if: always()`, `needs: [trivy, ...]` (todos los controles de seguridad de build).
- Fail si cualquier need falla o se cancela.

**D2: NO se puede wirear a `build-complete.needs` → required check independiente**

- El design pedía `build-complete.needs += build-security-complete`. Es **imposible**: `needs` solo referencia jobs del MISMO workflow, y `build-complete` está en `ci.yml` mientras los controles de seguridad de build están en `build.yml`.
- Alternativas evaluadas y descartadas:
  - `workflow_run`: no permite expresar un `needs`, se dispara después del workflow y no bloquea el merge por sí mismo.
  - Mover los controles de seguridad de build a `ci.yml`: refactor grande (imagen, trivy, evidencia, malware) fuera de scope; además partiría el build del escaneo del artefacto.
- Sustituto: `Build Security Complete` se bindea como **required check independiente** del ruleset 21227644 (task 1.4), el mismo mecanismo que ya usa `Governance: PR Body Lint` (workflow distinto, check independiente). Enforcement equivalente (merge bloqueado) sin agregación transitiva.
- Consecuencia honesta: mientras el binding no esté hecho, el check se **reporta** pero no bloquea. El change no puede cerrar esa parte sin un run real + confirmación del owner (task 1.4/2.1).

**D3: Distinto de `prebuild-security-complete`**

- `prebuild-security-complete` (ci.yml:3976) es el agregador del Stage 2 (pre-build security).
- `build-security-complete` es el agregador del Stage 3 (build security).
- No confundirlos. Nombres distintos por design.

**D4: Ubicación**

- `build-security-complete` vive en `build.yml` (donde corren los controles de seguridad de build: `image` con validación de SBOM, `trivy` con los gates de vulnerabilidades, evidencia y malware). `build-complete` sigue en `ci.yml`.
- `needs: [image, trivy]`: `image` no tiene skip legítimo; `trivy` sí (ver D5).

**D5: Semántica del skip autorizado: `trivy` solo en `pull_request`**

- `trivy` corre con `if: github.event_name != 'pull_request'` (en PRs no hay imagen publicada). Un agregador estricto sin esa excepción quedaría rojo en **todos** los PRs.
- El modo `build-security` recibe `EVENT_NAME` (por `env`) y autoriza el skip de `trivy` **solo** si el evento es `pull_request`. Si el evento falta (env vacío) no se autoriza nada: fail-closed.
- Un `trivy` skipped en `push`/`merge_group` sí es un fallo: ahí la imagen existe y el escaneo debe haber corrido.
- `image` nunca se autoriza: si el compile falla y `image` se salta, el agregador se pone rojo (duplica señal, coherente con el resto de agregadores estrictos).

**D6: Veredicto en script testeado (no jq inline)**

- Se extiende `scripts/ci/stage-aggregator-verdict.mjs` con el modo `build-security` (+ `EVENT_NAME`) y tests en `stage-aggregator-verdict.test.mjs` (9 casos nuevos: skip autorizado/no autorizado por evento, evento ausente, `image` failure/cancelled/skipped).
- El job hace `actions/checkout` (necesita el repo para el script) y pasa `NEEDS: toJSON(needs)` + `EVENT_NAME` por `env`, nunca interpolados en `run:` (PRD regla #5).

## Risks / Trade-offs

- [Riesgo → materializado] Workflows distintos no pueden tener `needs` directos. Mitigación aplicada: required check independiente (D2). Queda como deuda de gobernanza hasta el binding (task 1.4).
- [Riesgo] El agregador puede bloquear el pipeline si un control falla. Es el comportamiento deseado.
- [Riesgo] Bindear el check antes de que exista un run real deja **todos** los PRs bloqueados. Mitigación: el procedimiento de §29.6 exige confirmar el contexto reportado antes del `PUT`.
- [Trade-off] Un PR con el compile rojo tendrá dos checks rojos (`Build Complete` y `Build Security Complete`): ruido aceptable frente a tolerar skips.

## Migration Plan

1. Extender `scripts/ci/stage-aggregator-verdict.mjs` con el modo `build-security` + `EVENT_NAME` (D5/D6) y sus tests.
2. Crear el job `build-security-complete` en `build.yml` (`if: always()`, `needs: [image, trivy]`, checkout, veredicto por script).
3. ~~Añadir `build-security-complete` a `build-complete.needs`~~ → imposible (D2); se sustituye por el binding al ruleset (task 1.4).
4. Ejecutar `actionlint` sobre `build.yml`.
5. Documentar en `docs/CONTEXT-CICD.md` §29.6 (y §3.2, tabla de jobs y convención de nombres).

## Rollback

Revertir el commit. Sin efectos secundarios.
