# Tasks: ci-stage5-publish-gate

## 1. Eliminar push de Stage 3

- [x] 1.1 En `build.yml`, job `image`: quitar `packages: write` de permissions (o mantener solo para candidate tag `sha-<short>` si se implementa Cambio 4)

  > **Resuelto por la rama "candidate"**: `packages: write` se CONSERVA, pero Stage 3 ya no crea tags estables —
  > se eliminaron `type=semver` y `type=ref,event=branch` y solo queda `type=sha,format=long` (`sha-<commit>`,
  > inmutable por convención). Quitar el push por completo rompería `trivy`, `validate` y el gate de determinismo del
  > `transfer-package`, que operan por digest contra el registry (no hay tar escaneable sin imagen publicada).
  > El candidate formal (`sha-<short>`) es el change `ci-stage5-candidate-registry`.

- [x] 1.2 Verificar que el build sigue funcionando sin push (solo export de tar)

  > Verificado por inspección: el push se mantiene para el candidate, así que todos los consumidores por digest
  > (`trivy`, `oci-labels-version-coherence`, `validate`, `transfer-package`) siguen teniendo sujeto. El export de tar
  > (`artifact-content-validation`) no cambia. La verificación en CI requiere un push a `main` real (ver 7.3).

- [x] 1.3 Actualizar comentarios en `build.yml` que referencian el push a GHCR

## 2. Habilitar workflow de Stage 5

- [x] 2.1 Re-habilitar `deploy.yml` (quitar `disabled_manually`) o crear `stage5-packaging.yml` nuevo

  > Se eligió la variante "workflow nuevo": `.github/workflows/stage5-packaging.yml` (activo, `push: [main]` +
  > `workflow_dispatch`). `deploy.yml` queda intacto como Stage 6: no se puede habilitar desde el repo (el toggle
  > `disabled_manually` es estado de GitHub, no de YAML).

- [x] 2.2 Extraer `transfer-gate` a workflow activo si se crea workflow nuevo

  > `stage5-packaging.yml` tiene su propio `transfer-gate` (misma lógica, `scripts/ci/` compartidos). El de `deploy.yml`
  > se conserva como verificación PRE-DEPLOY de Stage 6 (defensa en profundidad del tar que se despliega).

- [ ] 2.3 Verificar que el gate corre en PRs a main

  > **No ejecutado / decisión pendiente**: Stage 5 publica (`packages: write`), así que no corre en `pull_request` —
  > en PR no hay push de Stage 3 y el manifiesto es parcial. Habilitar un modo PR (gate sin publicación) es trabajo
  > nuevo, no cubierto por este change. Ver 6.1: es el prerequisito para poder exigir `artifact-complete` en PRs.

## 3. Añadir job `publish`

- [x] 3.1 Crear job `publish` con `needs: [transfer-gate]` (o `stage5-security-complete`)
- [x] 3.2 Usar `crane push dist/app-image.tar ghcr.io/${{ github.repository }}@<digest>` o `docker load` + push

  > Se usa `docker load` + `docker push` (rama admitida por la task). `crane` no está en `mise.toml` y añadirlo exige
  > regenerar `mise.lock` con checksums (fuera del alcance); el push de una imagen cargada conserva el `config.digest`.

- [x] 3.3 Añadir verificación post-push: `crane digest` == `indexDigest` del transfer-package

  > Implementado como `scripts/ci/published-digest-verify.mjs` (testeado): consulta el manifiesto del TAG publicado
  > (`docker buildx imagetools inspect`) y exige `config.digest` == `tarConfigDigest` del paquete. No se compara contra
  > `indexDigest`: el publish de una sola plataforma no publica un índice, y `image@<digest>` sería tautológico.
  > Fail-closed ante índice inesperado, config ausente o mismatch.

- [x] 3.4 Permissions: `packages: write`, `contents: read` (sin `id-token` en publish)

## 4. Añadir jobs SECURITY

- [x] 4.1 Crear job `digest-gate` (ya existe como `transfer-gate`, renombrar o referenciar)

  > `transfer-gate` (pre-publish) + `digest-gate` (post-publish, bloqueante): el segundo re-verifica el tag publicado y
  > exige además el mismo digest que produjo `publish` (detecta sobrescritura del tag entre jobs).

- [x] 4.2 Crear job `attest` (reusable workflow, `id-token:write` + `attestations:write` + `artifact-metadata:write` + `packages:write`)

  > Se implementa como job `publish-attest` (no reusable: no hay job reutilizable que llamar; las actions de attestation
  > se invocan directamente). `artifact-metadata:write` no es un scope de `permissions` de GitHub Actions.

- [x] 4.3 Crear job `self-check` (`gh attestation verify` con `--signer-workflow`, `--predicate-type`, `--deny-self-hosted-runners`)

## 5. Añadir agregadores

- [x] 5.1 Crear `stage5-packaging-complete` (needs: `publish`, `version`) con `stage-aggregator-verdict.mjs stage5-packaging`

  > `needs: [publish, version]`: `version` se implementó en el mismo workflow con el change `ci-stage5-versioning`
  > (§29.12). Un `needs` no puede cruzar workflows, así que vive junto a `stage5-security-complete`.

- [x] 5.2 Crear `stage5-security-complete` (needs: `digest-gate`, `attest`, `self-check`) con `stage-aggregator-verdict.mjs stage5-security`
- [x] 5.3 Crear `artifact-complete` (needs: `stage5-packaging-complete`, `stage5-security-complete`) con `stage-aggregator-verdict.mjs artifact`
- [x] 5.4 Añadir modo `stage5-packaging`, `stage5-security`, `artifact` a `stage-aggregator-verdict.mjs`

## 6. Required check en ruleset

- [ ] 6.1 Añadir `Artifact Complete` como required check en ruleset de main (vía `scripts/ci/ruleset-add-check.mjs`)

  > **No aplicado a propósito**: los required checks se evalúan en el head del PR; hoy Stage 5 solo corre en push a
  > `main` (no hay publicación en PR), así que exigirlo bloquearía TODOS los merges. Comando preparado, a ejecutar
  > después de un run verde en `main` y de tener un modo PR del gate:
  > `gh api repos/<owner>/<repo>/rulesets > live.json` →
  > `node scripts/ci/ruleset-add-check.mjs live.json out.json "Artifact Complete"` → `PUT`.

- [ ] 6.2 Verificar que el check aparece en el ruleset (API check)

## 7. Tests

- [x] 7.1 Negative case: gate falla → `publish` no corre → no hay push

  > Cubierto a nivel de contrato: el agregador (test nuevo) trata `skipped`/`failure`/`cancelled` como rojo, y el job
  > `publish` solo existe con `needs: transfer-gate` (sin `if: always()`, no corre si el gate falla).

- [x] 7.2 Negative case: digest mismatch post-push → job falla

  > `scripts/ci/published-digest-verify.test.mjs`: mismatch → exit 1; índice en el tag → exit 1; config ausente →
  > exit 1; tag sobrescrito entre jobs → exit 1.

- [ ] 7.3 Positive case: gate pasa → publish → digest verificado → agregadores verdes

  > Cubierto solo a nivel unitario (script + agregadores). El recorrido completo necesita un push real a `main`
  > (registry, attestations y OIDC no son simulables en local).

- [x] 7.4 Verificar que `artifact-complete` falla si algún sub-agregador falla

  > Test nuevo en `stage-aggregator-verdict.test.mjs` (modo `artifact`).

## 8. Documentación

- [x] 8.1 Actualizar `docs/CONTEXT-CICD.md` §29 con la nueva estructura de Stage 5

  > Nueva subsección §29.11 (la de Fuentes pasa a §29.12), más §28 (tags de imagen).

- [x] 8.2 Actualizar `docs/ci-cd/ci-cd-pipeline-empresarial.md` Stage 5 con nombres de jobs y agregadores

## 9. Tareas faltantes de SECURITY (añadir a sección 4)

- [x] 9.1 Implementar Provenance SLSA via `actions/attest` en el job `attest` (no solo listar permisos) — añadir step `uses: actions/attest@v4` con `subject-name`, `subject-digest`, `push-to-registry: true`

  > Implementado con `actions/attest-build-provenance@v4` (SHA-pinned, el que ya usa el repo), que es la acción
  > dedicada a provenance. El sujeto es el digest PUBLICADO por Stage 5, no el de Stage 3.

- [x] 9.2 Añadir SBOM firmado con `sbom-path` (SPDX o CycloneDX) al step de `actions/attest`

  > `actions/attest-sbom@v4` con `sbom-path: sbom.cdx.json` (el SBOM validado en Stage 3, descargado del run de Build).

- [x] 9.3 Documentar decisión de nivel SLSA: L2 por defecto, L3 solo tras revisar requisitos (hermeticity, network isolation, two-party review)

  > Documentado en el comentario del job `publish-attest` y en `docs/CONTEXT-CICD.md` §29.11.

- [x] 9.4 Decidir retiro de cosign sign: el repo usa `cosign attest` en Stage 3 (`build.yml:920`) — eliminar o mantener como redundante con `actions/attest`

  > **Se mantiene**: `cosign attest --type vuln` emite la evidencia de escaneo del digest de Stage 3; Stage 5 atesta la
  > provenance/SBOM del digest PUBLICADO. Son sujetos distintos y cubren requisitos distintos (NIST 800-204D
  > DEPLOY-REQ-4). Retirarlo es trabajo del change que unifique la evidencia de escaneo, no de este.

- [x] 9.5 Precondición rama B: verificar que el repo es público o tiene plan de pago; si es privado + Free, aplicar rama B (cosign keyless o con clave propia)

  > Repo público (`repository_visibility: public`): rama A (keyless + `push-to-registry`) aplica.

- [x] 9.6 Añadir `outputs.digest` al job `publish` para que downstream (version, self-check) lo consuman
- [x] 9.7 Añadir instalación de `crane` en el runner (vía mise backend `aqua:`) para los jobs que lo usan (publish, version, self-check)

  > **No aplica**: ningún job usa `crane` (ver 3.2). Añadirlo a `mise.toml` obliga a regenerar `mise.lock` con
  > checksums; se deja para el change del candidate-registry, que sí puede necesitar `crane copy`.

## 10. Evitar colisión de nombres de check-run

- [x] 10.1 Renombrar el job `attest` de Stage 5 a `publish-attest` (o `stage5-attest`) para evitar colisión con el job `attest` existente en Stage 3 (`build.yml:436`) — los check-run names duplicados son indistinguibles para rulesets
- [x] 10.2 Actualizar referencias en agregadores y needs
