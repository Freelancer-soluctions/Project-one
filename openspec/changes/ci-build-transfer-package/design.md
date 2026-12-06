# Design

## Context

Stage 3 construye la imagen, la escanea con Trivy y genera el SBOM, pero no existe un mecanismo para **transportar** esa imagen (y sus metadatos) hasta Stage 4 (tests que necesitan la imagen corriendo) ni hasta Stage 5 (publicación y firma). El digest del build se reporta en `steps.push.outputs.digest` pero no se persiste como parte de un artifact inmutable. Sin el paquete de traspaso, Stage 4 tendría que reconstruir (rompe trazabilidad) y Stage 5 no podría verificar la igualdad de digests.

Ver `proposal.md` para la motivación completa.

## Goals / Non-Goals

**Goals:**

- Exportar la imagen construida a un tar en formato `docker save` y subirlo como artifact inmutable.
- Generar un manifiesto de digest (JSON) que registre el digest del manifiesto de plataforma, el digest del index (si hay attestations), el SHA del commit, timestamp y versiones de herramientas.
- Subir SBOM e informe de scan como parte del mismo artifact (o vinculados por run ID).
- Añadir gate en Stage 5 que compare digest publicado vs digest escaneado (fail-closed).
- Documentar la alternativa de registry de candidatos.

**Non-Goals:**

- No migrar a registry de candidatos (solo documentar como alternativa).
- No añadir Harden-Runner (change separado).
- No modificar el escaneo ni el SBOM (changes existentes).

## Decisions

### D1: Formato tar `docker save` (no `docker export`)

- **Decisión:** Usar `outputs: type=docker` de buildx (formato `docker save`) para exportar la imagen.
- **Rationale:** `docker save` preserva el manifiesto, la config y las capas con sus digests. `docker export` aplana a un filesystem y pierde los metadatos de imagen.
- **Alternativa considerada:** Exportar con `docker buildx build --output type=oci`. Rechazada: el formato OCI tar requiere `skopeo`/`crane` para cargar; `docker load` entiende `docker save` nativamente.

### D2: Manifiesto de digest como archivo JSON separado

- **Decisión:** Generar un archivo `digest-manifest.json` en el mismo job que el build, con el digest de `steps.push.outputs.digest`, SHA del commit, timestamp y versiones de herramientas.
- **Rationale:** El manifiesto es el "contrato" entre Stage 3 y Stage 5. Si solo se confía en el digest reportado por el artifact de upload (que puede ser el digest del tar, no de la imagen), la comparación falla. El manifiesto registra explícitamente qué digest se escaneó.
- **Alternativa considerada:** Usar el digest reportado por `upload-artifact` (que es del tar, no de la imagen). Rechazada: no es el digest de la imagen.

### D3: Gate en Stage 5 como comparación manifiesto-con-manifiesto

- **Decisión:** El gate descarga el artifact, lee `digest-manifest.json`, y compara el digest registrado con el digest reportado por el push al registry. Si no coinciden → exit 1 (fail-closed).
- **Rationale:** La igualdad tar→load→push no está contractualmente garantizada (re-serialización del manifiesto, re-compresión de capas). El gate verifica en runtime.
- **Trampa de media:** Si el push incluye attestations (provenance + SBOM), el digest publicado es el **digest del index** (OCI image index), no el **digest del manifiesto de plataforma**. El gate debe comparar el digest del manifiesto de plataforma del tar con el digest del manifiesto de plataforma del push, no el digest del index.
- **Alternativa considerada:** Asumir que la igualdad se cumple. Rechazada: no está garantizada por la spec.

### D4: Candidate registry como alternativa documentada

- **Decisión:** Documentar la alternativa de registry de candidatos (`crane copy @digest`) en el proposal y design, pero no implementarla en este change.
- **Rationale:** El candidate registry resuelve la duda del digest (promoción por digest preserva bytes), pero mueve el push fuera de la "frontera" del pipeline actual. Es una decisión de arquitectura que merece su propio change si se adopta.

### D5: Decisión resuelta (multi-arch, env vars, manifiesto de entradas)

- **Decisión:** Tres decisiones ya resueltas en la conversación de diseño:
  - **Multi-arch:** solo `linux/amd64`. No se construye `arm64` hasta que exista un destino ARM real (costo de buildx multi-arch sin consumidor).
  - **Env vars:** nunca se bakean en el artifact. Stage 6 (deploy) las inyecta en runtime desde el secret store (Vault/GitHub Secrets por environment). El artifact es inmutable y no contiene configuración de entorno.
  - **Manifiesto de entradas del build:** eliminado como línea propia. Es redundante: `version.json` + etiquetas OCI (`revision`, `created`, `source`, `version`) + provenance `mode=max` (que incluye `invocation`) ya cubren los inputs. Confirmar que `mode=max` no filtra build-args (warning de Docker Docs: los build-args se incluyen en el provenance de nivel max).
- **Rationale:** Estas decisiones se tomaron durante el análisis del substage y se documentan aquí para trazabilidad. No requieren implementación adicional más allá de lo ya existente (version.json, etiquetas OCI, provenance mode=max).
- **Alternativa considerada:** Mantener manifiesto de entradas separado. Rechazada: redundante con version.json/OCI/provenance.

## Risks / Trade-offs

- [Igualdad de digest tar→push no garantizada] → Mitigación: gate fail-closed + documentar candidate registry.
- [Artifact de tar puede ser grande] → Mitigación: retención configurable; `upload-artifact` v4 comprime.
- [TOCTOU en el manifiesto de digest] → Mitigación: generar en el mismo job que el build.
- [El gate puede dar falsos positivos por digest de index vs manifiesto] → Mitigación: comparar manifiesto-con-manifiesto.

## Migration Plan

1. Añadir export tar + upload artifact + manifiesto de digest al job `image` de `build.yml`.
2. Añadir gate de digest en el workflow de Stage 5 (job de deploy/promoción).
3. Verificar con un run en PR que el artifact se genera y el gate pasa.
4. Documentar la alternativa de candidate registry en `docs/CONTEXT-CICD.md` §29.

## Rollback

- Revertir el commit que añade el export tar + upload artifact si el tamaño del artifact o el tiempo de upload rompen el pipeline.
- El gate de digest en Stage 5 es fail-closed; si da falsos positivos, cambiar a advisory temporalmente.

## Open Questions

(none — todas las decisiones están resueltas)
