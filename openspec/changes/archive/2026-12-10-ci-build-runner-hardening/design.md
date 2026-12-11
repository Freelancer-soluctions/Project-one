# Design

## Context

El pipeline de build (`build.yml`) ya publica imágenes en GHCR con `provenance: mode=max` y `sbom: true`, y el job `image` tiene `contents: read` + `packages: write`. Sin embargo, no hay separación explícita de permisos: `id-token: write` y `attestations: write` no están confinados a un job dedicado. El runner es GitHub-hosted (efímero por defecto) pero no hay policy documentada. Nota: zizmor ya existe y bloquea (job `zizmor-advisory` en `ci.yml` con gate de zero findings, policy en `.github/zizmor.yml`). Este change no añade un job nuevo de zizmor; solo verifica que los workflows de build/firma pasen el gate existente.

Ver `proposal.md` para la motivación completa.

## Goals / Non-Goals

**Goals:**

- Confinar `id-token: write` y `attestations: write` exclusivamente en un job `attest` separado que consume el digest del build.
- Verificar que los workflows de build/firma pasan el gate zizmor existente (persist-credentials, SHA-pinning, permisos mínimos).
- Documentar la policy de runner efímero y permisos mínimos en `docs/CONTEXT-CICD.md` §29.

**Non-Goals:**

- No cambiar la herramienta de build (BuildKit se mantiene).
- No añadir Harden-Runner (change separado).
- No migrar la herramienta de provenance (futuro change, no creado aún).
- No modificar escaneo de imagen ni SBOM (changes existentes).
- No añadir un job nuevo de zizmor (ya existe y bloquea).

## Decisions

### D1: Job `attest` separado con `needs: [image]`

- **Decisión:** Crear un job `attest` que dependa de `image` y consuma `needs.image.outputs.digest` (job output, no step context) para firmar y generar provenance.
- **Rationale:** SLSA L3 (eje de unforgeable provenance) requiere builds aislados. Si el build job tiene `id-token: write`, un build comprometido puede solicitar attestations arbitrarias. Separar el job garantiza que solo el job de firma (con OIDC) pueda generar provenance, y el digest viene del build (evita TOCTOU). Nota: esto cubre el eje de unforgeable provenance (trusted-builder pattern), que es el prerrequisito para reclamar L3 en ese eje. No cubre hermeticidad de red ni two-party review, que son otros ejes de L3 y quedan fuera de este change. Residual aceptado: un build `image` comprometido puede publicar una imagen maliciosa y entregar su digest al job `attest`, que la atestará (inherente al trusted-builder pattern).
- **Alternativa considerada:** Mantener todo en el job `image` con `id-token: write`. Rechazada: no cumple el eje de unforgeable provenance de SLSA L3 y expone el token OIDC al build completo.

Nota: el job `trivy` retiene `id-token: write` (build.yml:873) para la atestación de vulnerabilidades con cosign (`cosign attest --type vuln`). Esto es intencional y fuera del scope de este change: `trivy` firma sus propios findings, no la provenance de la imagen. Solo `attestations: write` está confinado exclusivamente al job `attest`.

### D2: zizmor ya existe y bloquea — este change solo verifica

- **Decisión:** No añadir un job nuevo de zizmor. El job `zizmor-advisory` ya existe en `ci.yml` (con gate de zero findings, bloqueante, FASE 2 activa desde 2026-11-10) y policy en `.github/zizmor.yml`. Este change solo verifica que los workflows de build/firma pasen el gate existente (persist-credentials, SHA-pinning, permisos mínimos).
- **Rationale:** Añadir un job duplicado sería redundante. El gate existente ya cubre los audits necesarios.
- **Alternativa considerada:** Añadir un job zizmor dedicado a build.yml. Rechazada: duplicación innecesaria.

### D3: Runner efímero como policy documentada, no enforcement automatizado

- **Decisión:** Documentar la policy (GitHub-hosted por defecto; self-hosted solo con `--ephemeral`) en `docs/CONTEXT-CICD.md` §29. No añadir enforcement automatizado en este change.
- **Rationale:** El enforcement de runner efímero requiere configuración de org-level (self-hosted runner groups), fuera del scope de un change de workflow. La documentación es el primer paso.
- **Alternativa considerada:** Añadir un check en zizmor para runner type. Rechazada: zizmor no verifica runner efímero.

## Risks / Trade-offs

- [Restructurar permisos puede romper el push a GHCR si falta `packages: write`] → Mitigación: verificar con un run en PR antes de mergear (el job `image` ya tiene `packages: write`; el nuevo job `attest` también lo necesita para `push-to-registry: true`).
- [El job `attest` añade latencia (~30s) al pipeline] → Aceptable: es el costo del aislamiento SLSA L3.
- [La restructuración puede introducir regresiones en zizmor (nuevos hallazgos por permisos o pinning)] → Mitigación: ejecutar el gate zizmor existente en el PR antes de mergear.

## Migration Plan

1. Restructurar `build.yml`: job `image` conserva `contents: read` + `packages: write` (push a GHCR requiere packages:write); nuevo job `attest` con `needs: [image]`, `if: github.event_name == 'push'`, `id-token: write` + `attestations: write` + `packages: write`, consume `needs.image.outputs.digest`.
2. Añadir step en job `attest` con `subject-name: ${{ needs.image.outputs.image }}`, `subject-digest: ${{ needs.image.outputs.digest }}`, `push-to-registry: true`.
3. Verificar que `build.yml` pasa el gate zizmor existente (zero findings) — no se añade job nuevo.
4. Wire `attest` into an aggregator `needs` and register its PR skip as authorized in `scripts/ci/stage-aggregator-verdict.mjs`.
5. Actualizar `docs/CONTEXT-CICD.md` §29 con la policy de permisos y aislamiento.
6. Documentar que `packages:write` se retiene en el job de build porque Stage 3 publica en GHCR y los jobs downstream consumen por digest (desviación documentada para auditoría).

## Rollback

- Revertir el commit que añade el job `attest` y restaurar `id-token: write` en el job `image` si el aislamiento rompe el pipeline.

## Open Questions

(none — todas las decisiones están resueltas)
