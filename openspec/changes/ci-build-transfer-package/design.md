# Design

## Context

Stage 3 construye la imagen, la escanea con Trivy y genera el SBOM, pero no existe un mecanismo para **transportar** esa imagen (y sus metadatos) hasta Stage 4 (tests que necesitan la imagen corriendo) ni hasta Stage 5 (que la publica y firma). El digest del build se reporta en `steps.push.outputs.digest` pero no se persiste como parte de un artifact inmutable. Sin el paquete de traspaso, Stage 4 tendría que reconstruir (rompe trazabilidad) y Stage 5 no podría verificar la igualdad de digests.

El tar ya existe: el job `artifact-content-validation` de `build.yml` exporta la imagen en formato `docker save` (`provenance: false`, `sbom: false`) en un build separado (líneas 440-451). Este change lo reutiliza en vez de duplicar el export (buildx no puede pushear y exportar un tar en la misma invocación, `build.yml:409-412`).

Ver `proposal.md` para la motivación completa.

## Goals / Non-Goals

**Goals:**

- Reutilizar el tar existente de `artifact-content-validation` como base del paquete de traspaso (no duplicar export).
- Calcular el digest de plataforma del tar en Stage 3 (load + inspect) y compararlo con el digest del push (fail-fast en Stage 3).
- Generar un manifiesto de digest (JSON) que registre `indexDigest`, `platformDigest`, `commitSha`, `timestamp`, `trivyVersion`, `syftVersion`, y hashes de SBOM y scan report.
- Subir el tar, el manifiesto y los metadatos como artifact inmutable `transfer-package` con retención ≥ 90 días (multi-artifact scheme: un artifact por componente vinculados por run ID + commit SHA, o un collector job que descarga y re-sube).
- Añadir gate en Stage 5 que compare `platformDigest` (del Stage 3 manifest) con el digest de plataforma del push al registry (obtenido con `crane digest --platform linux/amd64`), fail-closed.
- Verificar en el gate que Stage 5 pushea la imagen cargada del tar del artifact (no re-pull de GHCR), para que la comparación sea significativa.
- Documentar la alternativa de registry de candidatos.
- Documentar las tres decisiones resueltas.

**Non-Goals:**

- No migrar a registry de candidatos (solo documentar como alternativa).
- No añadir Harden-Runner (change separado `ci-build-harden-runner`).
- No modificar el escaneo ni el SBOM (changes existentes).
- Stage 4 wiring (consumo del tar en ci.yml) se documenta como objetivo en el proposal y tasks, pero su implementación completa (wiring en ci.yml) se deja para un change separado. No se implementa en este change.

## Decisions

### D1: Reutilizar tar de `artifact-content-validation` (no duplicar export)

- **Decisión:** Reutilizar el tar ya exportado por el job `artifact-content-validation` (`build.yml:440-451`, formato `docker save`, `provenance: false`, `sbom: false`) en vez de crear un export duplicado en el job `image`.
- **Rationale:** buildx no puede pushear y exportar un tar en la misma invocación (`build.yml:409-412`). El job `artifact-content-validation` ya hace el export con los mismos build-args. Reutilizarlo evita un tercer build de la imagen.
- **Riesgo:** El tar de ACV es un build separado del job `image` (cache read, sin attestations). Si la serialización de capas difiere entre builds, el digest del tar ≠ digest del push, y el gate falla permanentemente. Mitigación: gate de determinismo en Stage 3 (comparar tar digest vs push digest antes de llegar a Stage 5).
- **Alternativa considerada:** Exportar en el job `image` con un segundo buildx invocation. Rechazada: duplica el build y no resuelve el constraint de buildx.

### D2: Manifiesto de digest como archivo JSON separado

- **Decisión:** Generar un archivo `digest-manifest.json` en el job `image` que registre `indexDigest` (de `steps.push.outputs.digest`), `platformDigest` (del tar, calculado en el collector), `commitSha`, `timestamp`, `trivyVersion`, `syftVersion`, y hashes de SBOM y scan report. El manifiesto se sube como parte del artifact `transfer-package`.
- **Rationale:** El manifiesto es el "contrato" entre Stage 3 y Stage 5. Registra explícitamente qué digest se escaneó y qué digest se publicó. Los hashes de SBOM y scan report detectan tampering del artifact.
- **TOCTOU mitigation:** El `indexDigest` se genera en el job `image` (mismo job que el push), usando `steps.push.outputs.digest` (no re-derivado). El `platformDigest` se calcula en el job collector (load + inspect del tar). Ambos se ensamblan en el artifact `transfer-package` antes de que Stage 5 lo consuma. El manifiesto es JSON sin firma; la verificación de attestation (`gh attestation verify`) en Stage 5 vincula el digest al commit (defense in depth).
- **Alternativa considerada:** Usar solo el digest reportado por `upload-artifact` (que es del tar, no de la imagen). Rechazada: no es el digest de la imagen.

### D3: Gate en Stage 5 como comparación plataforma-a-plataforma

- **Decisión:** El gate descarga el artifact `transfer-package`, lee `digest-manifest.json`, y compara el `platformDigest` registrado con el digest de plataforma reportado por el push al registry (obtenido con `crane digest --platform linux/amd64` o `docker buildx imagetools inspect --format '{{.Manifest.Digest}}' --platform linux/amd64`). Si no coinciden → exit 1 (fail-closed).
- **Rationale:** La igualdad tar→load→push no está contractualmente garantizada (re-serialización del manifiesto, re-compresión de capas). El gate verifica en runtime. La comparación debe ser plataforma-a-plataforma: el digest del index publicado con attestations ≠ digest del manifiesto de plataforma del tar.
- **Pre-requisito:** Stage 5 DEBE pushear la imagen cargada del tar del artifact (no re-pull de GHCR). Si Stage 5 re-pull de GHCR, la comparación es trivialmente igual y el gate no verifica nada.
- **Alternativa considerada:** Asumir que la igualdad se cumple. Rechazada: no está garantizada por la spec.

### D4: Candidate registry como alternativa documentada

- **Decisión:** Documentar la alternativa de registry de candidatos (`crane copy @digest`) en el proposal y design, pero no implementarla en este change.
- **Rationale:** El candidate registry resuelve la duda del digest (promoción por digest preserva bytes), pero mueve el push fuera de la "frontera" del pipeline actual. Es una decisión de arquitectura que merece su propio change si se adopta.

### D5: Decisión resuelta (multi-arch, env vars, manifiesto de entradas)

- **Decisión:** Tres decisiones ya resueltas en la conversación de diseño:
  - **Multi-arch:** solo `linux/amd64`. No se construye `arm64` hasta que exista un destino ARM real.
  - **Env vars:** nunca se bakean en el artifact. Stage 6 (deploy) las inyecta en runtime desde el secret store (Vault/GitHub Secrets por environment). El artifact es inmutable y no contiene configuración de entorno.
  - **Manifiesto de entradas del build:** eliminado como línea propia. Es redundante: `version.json` + etiquetas OCI (`revision`, `created`, `source`, `version`) + provenance `mode=max` (que incluye `invocation`) ya cubren los inputs. Confirmar que `mode=max` no filtra build-args (warning de Docker Docs: los build-args se incluyen en el provenance de nivel max).
- **Rationale:** Estas decisiones se tomaron durante el análisis del substage y se documentan aquí para trazabilidad. No requieren implementación adicional más allá de lo ya existente.

### D6: Verificación de attestation en Stage 5 (defense in depth)

- **Decisión:** Además del gate de digest, Stage 5 ejecuta `gh attestation verify <digest> --owner <owner>` para vincular el digest con el commit (la attestation ya está publicada por el job `attest` de `ci-build-runner-hardening`). El SBOM y el scan report viajan en artifacts separados; sus hashes se registran en `digest-manifest.json` para detectar tampering.
- **Rationale:** El manifiesto de digest es JSON sin firma. Sin verificación de attestation, un atacante con acceso a los artifacts del run podría sustituir el manifiesto. `gh attestation verify` vincula el digest al commit SHA y al workflow de build.
- **Alternativa considerada:** Firmar el manifiesto con cosign. Rechazada: overkill; la attestation del job `attest` ya cubre el digest, y el gate de digest detecta inconsistencias.

### D7: Stage 4 wiring (documentado, no implementado)

- **Decisión:** El consumo del tar por Stage 4 (Testcontainers/E2E) se documenta como objetivo en el proposal y tasks, pero su implementación (wiring en `ci.yml`) se deja para un change separado o se añade como task en este change si el scope lo permite.
- **Rationale:** Stage 4 (ci.yml) no tiene consumer de imagen today (Testcontainers usa `postgres:16-alpine`). Añadir el wiring completo aumenta el scope significativamente. Se documenta como non-goal con task de verificación.

## Risks / Trade-offs

- [Igualdad de digest tar→push no garantizada] → Mitigación: gate de determinismo en Stage 3 (comparar tar digest vs push digest antes de llegar a Stage 5) + gate fail-closed en Stage 5 + documentar candidate registry.
- [Artifact de tar puede ser grande] → Mitigación: retención configurable; `upload-artifact` v4/v7 comprime.
- [Manifiesto de digest sin firma] → Mitigación: `gh attestation verify` en Stage 5 vincula digest→commit; hashes de SBOM/scan en el manifiesto detectan tampering.
- [Stage 5 workflow no existe] → Mitigación: crear workflow mínimo de gate en este change o documentar dependencia (decidir antes de implementar).
- [Determinismo cross-build: ACV tar vs image push] → Mitigación: gate de determinismo en Stage 3 falla rápido si los digests no coinciden, localizando el problema.
- [PR path: no hay push ni scan report en PR] → Mitigación: en PR, generar manifiesto parcial (solo `indexDigest` del tar, sin `platformDigest` ni scan report); el gate de Stage 5 solo aplica en push/merge-queue.

## Migration Plan

1. Verificar que el tar existente de `artifact-content-validation` (`build.yml:440-451`) se genera correctamente y reutilizarlo.
2. Añadir gate de determinismo en Stage 3: calcular digest de plataforma del tar (load + inspect), comparar con `steps.push.outputs.digest`, fail si no coinciden.
3. Generar `digest-manifest.json` en el job `image` con `indexDigest`, `platformDigest` (del tar), `commitSha`, `timestamp`, `trivyVersion`, `syftVersion`, hashes de SBOM y scan report.
4. Crear job collector (o multi-artifact scheme) que ensamble el tar + manifiesto + metadatos en artifact `transfer-package` con retención ≥ 90 días.
5. Crear/verificar workflow de Stage 5 con gate de digest (platform-to-platform, fail-closed) + `gh attestation verify`.
6. Actualizar `docs/CONTEXT-CICD.md` §29 con la policy de traspaso, gate de digest, candidate registry, y las tres decisiones resueltas.

## Rollback

- Revertir el commit que añade el collector job y el gate de digest si el tamaño del artifact o el tiempo de upload rompen el pipeline.
- El gate de digest en Stage 5 es fail-closed (BLOQUEANTE); si da falsos positivos, verificar el gate de determinismo en Stage 3 primero (localiza el problema). Cambiar a advisory solo con aprobación explícita y auditoría (no silenciosamente).

## Open Questions

(none — todas las decisiones están resueltas)
