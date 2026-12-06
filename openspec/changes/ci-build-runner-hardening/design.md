# Design

## Context

El pipeline de build (`build.yml`) ya publica imágenes en GHCR con `provenance: mode=max` y `sbom: true`, y el job `image` tiene `contents: read` + `packages: write`. Sin embargo, no hay separación explícita de permisos: `id-token: write` y `attestations: write` no están confinados a un job dedicado. El runner es GitHub-hosted (efímero por defecto) pero no hay policy documentada. Nota: zizmor ya existe y bloquea (job `zizmor-advisory` en `ci.yml` con gate de zero findings, policy en `.github/zizmor.yml`). Este change no añade un job nuevo de zizmor; solo verifica que los workflows de build/firma pasen el gate existente.

Ver `proposal.md` para la motivación completa.

## Goals / Non-Goals

**Goals:**

- Confinar `id-token: write` y `attestations: write` exclusivamente en un job `attest` separado que consume el digest del build.
- Añadir job zizmor en `ci.yml` que audite permisos, pinning y `persist-credentials` en todos los workflows.
- Documentar la policy de runner efímero y permisos mínimos en `docs/CONTEXT-CICD.md` §29.

**Non-Goals:**

- No cambiar la herramienta de build (BuildKit se mantiene).
- No añadir Harden-Runner (change separado).
- No migrar la herramienta de provenance (change separado).
- No modificar escaneo de imagen ni SBOM (changes existentes).

## Decisions

### D1: Job `attest` separado con `needs: [image]`

- **Decisión:** Crear un job `attest` que dependa de `image` y consuma `steps.push.outputs.digest` para firmar y generar provenance.
- **Rationale:** SLSA L3 requiere builds aislados (unforgeable provenance). Si el build job tiene `id-token: write`, un build comprometido puede solicitar attestations arbitrarias. Separar el job garantiza que solo el job de firma (con OIDC) pueda generar provenance, y el digest viene del build (evita TOCTOU).
- **Alternativa considerada:** Mantener todo en el job `image` con `id-token: write`. Rechazada: no cumple SLSA L3 y expone el token OIDC al build completo.

### D2: zizmor ya existe y bloquea — este change solo verifica

- **Decisión:** No añadir un job nuevo de zizmor. El job `zizmor-advisory` ya existe en `ci.yml` (con gate de zero findings, bloqueante, FASE 2 activa desde 2026-11-10) y policy en `.github/zizmor.yml`. Este change solo verifica que los workflows de build/firma pasen el gate existente (persist-credentials, SHA-pinning, permisos mínimos).
- **Rationale:** Añadir un job duplicado sería redundante. El gate existente ya cubre los audits necesarios.
- **Alternativa considerada:** Añadir un job zizmor dedicado a build.yml. Rechazada: duplicación innecesaria.

### D3: Runner efímero como policy documentada, no enforcement automatizado

- **Decisión:** Documentar la policy (GitHub-hosted por defecto; self-hosted solo con `--ephemeral`) en `docs/CONTEXT-CICD.md` §29. No añadir enforcement automatizado en este change.
- **Rationale:** El enforcement de runner efímero requiere configuración de org-level (self-hosted runner groups), fuera del scope de un change de workflow. La documentación es el primer paso.
- **Alternativa considerada:** Añadir un check en zizmor para runner type. Rechazada: zizmor no verifica runner efímero.

## Risks / Trade-offs

- [zizmor genera hallazgos iniciales en workflows existentes] → Mitigación: modo advisory 2-4 semanas, luego blocking.
- [Restructurar permisos puede romper el push a GHCR si falta `packages: write`] → Mitigación: verificar con un run en PR antes de mergear.
- [El job `attest` añade latencia (~30s) al pipeline] → Aceptable: es el costo del aislamiento SLSA L3.

## Migration Plan

1. Restructurar `build.yml`: job `image` conserva `contents: read` + `packages: write` (push a GHCR requiere packages:write); nuevo job `attest` con `needs: [image]`, `id-token: write` + `attestations: write`, consume `steps.push.outputs.digest`.
2. Verificar que `build.yml` y el workflow de Stage 5 pasan el gate zizmor existente (zero findings).
3. Actualizar `docs/CONTEXT-CICD.md` §29 con la policy de permisos y aislamiento.
4. Documentar que `packages:write` se retiene en el job de build porque Stage 3 publica en GHCR y los jobs downstream consumen por digest (deviation from box item 2 "SIN packages:write", documented for auditability).

## Rollback

- Revertir el commit que añade el job `attest` y restaurar `id-token: write` en el job `image` si el aislamiento rompe el pipeline.
- zizmor en modo advisory no bloquea, así que su rollback es trivial (eliminar el job).

## Open Questions

(none — todas las decisiones están resueltas)
