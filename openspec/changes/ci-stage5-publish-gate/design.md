# Design: ci-stage5-publish-gate

## Context

Stage 3 (`build.yml`) construye la imagen, la escanea con Trivy, genera el SBOM, y **publica directamente en GHCR** (job `image`, `packages: write`). El digest-gate (`transfer-gate` en `deploy.yml`) ya verifica que el digest publicado == digest escaneado, pero el workflow está `disabled_manually` y el gate no es required check.

El patrón de agregadores (Opción B — agregador de agregadores) ya está establecido en Stage 3:

- `build-substage-complete`, `build-security-complete`, `build-quality-complete` → `build-complete` (global)
- Cada agregador usa `if: ${{ always() }}` + `scripts/ci/stage-aggregator-verdict.mjs {mode}`

Stage 5 debe seguir el mismo patrón con sus propios agregadores.

## Goals / Non-Goals

**Goals:**

- Mover la publicación de GHCR de Stage 3 a Stage 5 (gated por digest-gate).
- Publicar por digest (no por tag de versión — eso es Cambio 2).
- Verificar post-push que el digest publicado == digest escaneado.
- Habilitar el workflow de Stage 5 (no `disabled_manually`).
- Añadir `stage5-complete` como required check en ruleset.
- Seguir la convención de nombres de jobs y agregadores del repo.

**Non-Goals:**

- No se implementa versionado (Cambio 2: `ci-stage5-versioning`).
- No se implementa inmutabilidad de tags (Cambio 3: `ci-stage5-tag-immutability`).
- No se implementa candidate-registry (Cambio 4: `ci-stage5-candidate-registry`).
- No se cambia el escaneo ni el SBOM (changes existentes).

## Decisions

### D1: Mover push de Stage 3 a Stage 5

- **Decisión:** El job `image` en `build.yml` pierde `packages: write`. El push a GHCR se mueve al job `publish` en Stage 5, que corre `needs: [transfer-gate]`.
- **Rationale:** "Build-once, promote-by-digest" — la imagen se construye una vez en Stage 3, se verifica en el gate, y solo entonces se publica. Sin esto, la imagen se publica antes de verificar.
- **Riesgo:** Stage 3 ya no publica, por lo que cualquier consumidor que dependa del push de Stage 3 (ej: `build.yml` trigger `on.push.tags`) deja de funcionar. Mitigación: el job `publish` de Stage 5 publica por digest y (en Cambio 2) crea el alias de tag.
- **Alternativa considerada:** Mantener el push en Stage 3 y añadir un gate post-push. Rechazada: el gate post-push es advisory, no bloqueante; el push ya ocurrió.

### D2: Publicación con `crane push` (no `docker load` + push)

- **Decisión:** Usar `crane push dist/app-image.tar ghcr.io/...@<digest>` en vez de `docker load` + `docker push`.
- **Rationale:** `crane push` preserva el digest nativamente (sin daemon, sin re-serialización). `docker load` + push puede regenerar el config digest si el tar no incluye el config (aunque los negative cases del repo ya lo testean, crane es más robusto).
- **Alternativa considerada:** `skopeo copy --preserve-digests`. Viable si skopeo ya está en el toolchain. Crane es preferido por su integración con `crane tag` (Cambio 2).

### D3: Convención de nombres de jobs y agregadores

- **Decisión:** Seguir el patrón de Stage 3: `{stage}-{aspect}-complete` para agregadores, con nombres humanos `{Stage} {Aspect} Complete`.
- **Jobs individuales:** `publish`, `digest-gate`, `attest`, `self-check` (kebab-case, sin sufijo).
- **Sub-agregadores:** `stage5-packaging-complete`, `stage5-security-complete`.
- **Agregador global:** `artifact-complete` (nombre del stage es "ARTIFACT & SIGN", por lo que `artifact` es el prefijo natural, consistente con `build-complete` para Stage 3).
- **Rationale:** Consistencia con el repo. El agregador global es el único required check en el ruleset.

### D4: Re-habilitar workflow de Stage 5

- **Decisión:** Extraer `transfer-gate` y los nuevos jobs de `deploy.yml` (que está `disabled_manually`) a un workflow activo `stage5-packaging.yml` (o re-habilitar `deploy.yml`).
- **Rationale:** Un workflow `disabled_manually` no ejecuta nada. Para que el gate sea bloqueante, el workflow debe estar activo.
- **Alternativa considerada:** Mantener en `deploy.yml` y quitar `disabled_manually`. Viable pero acopla Stage 5 con Stage 6.

### D5: Agregador con `stage-aggregator-verdict.mjs`

- **Decisión:** Reutilizar `scripts/ci/stage-aggregator-verdict.mjs` con nuevos modos `stage5-packaging`, `stage5-security`, `stage5` (o `artifact`).
- **Rationale:** El script ya implementa la lógica de fail-closed (failure, cancelled, unauthorized skip). Reutilizarlo evita duplicar lógica.

## Estructura de jobs y agregadores

```
transfer-gate (ya existe)
    │
    ├── publish (PACKAGING) ──→ version (PACKAGING, Cambio 2)
    │       │
    │       └── stage5-packaging-complete (needs: publish, version)
    │
    ├── digest-gate (SECURITY)
    ├── attest (SECURITY)
    ├── self-check (SECURITY)
    │       │
    │       └── stage5-security-complete (needs: digest-gate, attest, self-check)
    │
    └── artifact-complete (global, needs: stage5-packaging-complete, stage5-security-complete)
        └── required check en ruleset
```

## Agregadores

| Job ID                      | Nombre humano              | needs                                                   | Mode del script    |
| --------------------------- | -------------------------- | ------------------------------------------------------- | ------------------ |
| `stage5-packaging-complete` | Stage 5 Packaging Complete | `publish`, `version`                                    | `stage5-packaging` |
| `stage5-security-complete`  | Stage 5 Security Complete  | `digest-gate`, `attest`, `self-check`                   | `stage5-security`  |
| `artifact-complete`         | Artifact Complete          | `stage5-packaging-complete`, `stage5-security-complete` | `artifact`         |

## Verificación post-push

```yaml
- name: Verify published digest
  run: |
    published=$(crane digest "ghcr.io/${{ github.repository }}@${{ needs.transfer-gate.outputs.digest }}")
    [ "$published" = "${{ needs.transfer-gate.outputs.digest }}" ] || { echo "::error::DIGEST MISMATCH"; exit 1; }
```

## Tests

- Negative case: gate falla → `publish` no corre → no hay push → no hay tag.
- Negative case: digest mismatch post-push → job falla → no alias de tag.
- Positive case: gate pasa → publish → digest verificado → agregadores verdes.
