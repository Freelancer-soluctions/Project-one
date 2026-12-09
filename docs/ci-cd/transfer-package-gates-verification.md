# Verificación end-to-end: paquete de traspaso y gates de digest

Runbook para cerrar las tasks 2.5 y 4.2 del change `ci-build-transfer-package` (Stage 3 → Stage 5) y
dejar evidencia en el change. Contexto y diseño: `docs/CONTEXT-CICD.md` §29.9.

## Alcance y disparadores

| Stage | Workflow     | Evento en el que se verifica                                      |
| ----- | ------------ | ----------------------------------------------------------------- |
| 3     | `build.yml`  | `push` a `main` (y `merge_group`)                                 |
| 4     | `ci.yml`     | `merge_group` (o `workflow_dispatch`) — `ci.yml` NO corre en push |
| 5     | `deploy.yml` | `push` a `main` (o `workflow_dispatch` sobre ese SHA)             |

Stage 4 se valida en el run de `ci.yml` del merge queue; Stage 3 y 5, en el run de `main` con el mismo commit
que aterrizó. Los gates son **fail-closed**: cualquier paso de esta lista que no se cumpla es un fallo, no un
"warning a revisar".

## 0. Preparación

```bash
SHA="$(git rev-parse HEAD)"
gh auth status
docker buildx version   # solo para la prueba negativa local
```

## 1. Stage 3 — Build y paquete

```bash
gh run list --workflow=build.yml --commit "$SHA" \
  --json databaseId,status,conclusion,url
```

Esperado: un run `completed/success` (puede haber runs cancelados por `concurrency`; ignorarlos).

```bash
BUILD_ID=<databaseId>
gh run view "$BUILD_ID" --json jobs \
  --jq '.jobs[] | select(.name=="Build: Transfer Package") | {name,conclusion}'
```

Esperado: `conclusion: success`.

Descarga y valida el paquete:

```bash
mkdir -p /tmp/tp && cd /tmp/tp
gh run download "$BUILD_ID" --name transfer-package
ls -1   # exactamente 5 ficheros
```

Ficheros esperados: `server-image.tar`, `digest-manifest.json`, `sbom.cdx.json`, `trivy-vuln.json`,
`trivy-image-blocking.sarif`.

```bash
export SHA
jq -e '
  .schemaVersion == 1 and
  .partial == false and
  .event == "push" and
  (.commitSha == env.SHA) and
  (.indexDigest     | test("^sha256:[0-9a-f]{64}$")) and
  (.platformDigest  | test("^sha256:[0-9a-f]{64}$")) and
  (.tarConfigDigest | test("^sha256:[0-9a-f]{64}$")) and
  (.sbom.sha256     | test("^[0-9a-f]{64}$")) and
  (.scanReport.sha256 | test("^[0-9a-f]{64}$"))
' digest-manifest.json
```

Integridad de los insumos y del tar (ejecutar desde la raíz del repo, con el paquete descargado):

```bash
test "$(sha256sum /tmp/tp/sbom.cdx.json | cut -d' ' -f1)" = "$(jq -r '.sbom.sha256' /tmp/tp/digest-manifest.json)"
test "$(sha256sum /tmp/tp/trivy-vuln.json | cut -d' ' -f1)" = "$(jq -r '.scanReport.sha256' /tmp/tp/digest-manifest.json)"
test "$(node scripts/ci/tar-config-digest.mjs --tar /tmp/tp/server-image.tar)" = "$(jq -r '.tarConfigDigest' /tmp/tp/digest-manifest.json)"
```

Gate de determinismo en el log:

```bash
gh run view "$BUILD_ID" --log | grep -E "tar config digest|Gate de digest OK"
```

Esperado: el digest impreso y `✅ Gate de digest OK: platformDigest=sha256:...`. Si el gate falla, el log
dice `el tar transportado NO es la imagen publicada` (ver §"Diagnóstico" abajo).

## 2. Stage 4 — Boot smoke desde el paquete

```bash
gh run list --workflow=ci.yml --event merge_group --limit 5 \
  --json databaseId,headSha,status,conclusion,url
CI_ID=<databaseId del run cuyo headSha es el merge commit>
gh run view "$CI_ID" --json jobs \
  --jq '.jobs[] | select(.name=="Postbuild Tests: Image Boot Smoke (transfer package)") | {name,conclusion}'
gh run view "$CI_ID" --log | grep -E "Build run exitoso|Loaded image|health"
```

Esperado: job `success`; el log muestra `Build run exitoso: <id>`, `Loaded image ID:` (o `Loaded image:`),
el `docker tag` por SHA y el `/health` 200 o 503 aceptado.

## 3. Stage 5 — Deploy y binding tar → digest atestado

```bash
gh run list --workflow=deploy.yml --commit "$SHA" --json databaseId,status,conclusion,url
DEPLOY_ID=<databaseId>
gh run view "$DEPLOY_ID" --json jobs \
  --jq '.jobs[] | select(.name=="Transfer Package Digest Gate" or .name=="Build & Validate Image (Emulated Stack)") | {name,conclusion}'
gh run view "$DEPLOY_ID" --log | grep -E "tar config digest|Gate de digest OK|Verification succeeded"
```

Esperado: `transfer-gate` y `docker-build` en `success`; el log del gate muestra el config digest del tar,
`✅ Gate de digest OK`, y `gh attestation verify` con `Verification succeeded` (exit 0).

## 4. Prueba negativa (sin tocar `main`)

Los artifacts de Actions son inmutables, así que la ruta negativa se prueba localmente con el MISMO script
que ejecutan ambos gates. Requiere un digest ya publicado (del paquete descargado en el paso 1).

```bash
IMAGE=$(jq -r .image /tmp/tp/digest-manifest.json)
INDEX=$(jq -r .indexDigest /tmp/tp/digest-manifest.json)
PLATFORM=$(jq -r .platformDigest /tmp/tp/digest-manifest.json)

docker buildx imagetools inspect "$IMAGE@$INDEX"    --format '{{json .Manifest}}' > /tmp/tp/index.json
docker buildx imagetools inspect "$IMAGE@$PLATFORM" --format '{{json .Manifest}}' > /tmp/tp/platform.json
```

Tar sustituido (debe fallar con "NO es la imagen atestada"):

```bash
node scripts/ci/verify-transfer-digest.mjs \
  --package-manifest /tmp/tp/digest-manifest.json \
  --index-json /tmp/tp/index.json \
  --platform-json /tmp/tp/platform.json \
  --tar-config-digest "sha256:$(printf '0%.0s' {1..64})" \
  --platform linux/amd64; echo "exit=$?"
```

Índice que no coincide con el push (debe fallar con "no es el digest del push"):

```bash
node scripts/ci/verify-transfer-digest.mjs \
  --index-json /tmp/tp/index.json \
  --platform-json /tmp/tp/platform.json \
  --tar-config-digest "$(jq -r .tarConfigDigest /tmp/tp/digest-manifest.json)" \
  --index-digest "sha256:$(printf '0%.0s' {1..64})" \
  --platform linux/amd64; echo "exit=$?"
```

Índice sin `.digest` (fail-closed, "no expone un digest válido"):

```bash
jq 'del(.digest)' /tmp/tp/index.json > /tmp/tp/index-nodigest.json
node scripts/ci/verify-transfer-digest.mjs \
  --index-json /tmp/tp/index-nodigest.json \
  --platform-json /tmp/tp/platform.json \
  --tar-config-digest "$(jq -r .tarConfigDigest /tmp/tp/digest-manifest.json)" \
  --index-digest "$INDEX" --platform linux/amd64; echo "exit=$?"
```

Los tres comandos deben salir con `exit=1` y el mensaje indicado.

## Diagnóstico si un gate falla

| Error en el log                                                    | Causa probable                                                                        |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `el tar transportado NO es la imagen publicada`                    | Divergencia de config: labels (output `labels` del job `image`), build-args o caché   |
| `el manifiesto de plataforma del registry no expone config.digest` | Formato de `imagetools inspect` distinto al esperado                                  |
| `el registry devolvió un manifiesto único, no un índice`           | `provenance`/`sbom` desactivados en el push                                           |
| `no expone un digest válido`                                       | El JSON inspeccionado no trae `.digest` (drift de buildx); fail-closed por diseño     |
| `No hay run de Build exitoso ...`                                  | Build rojo o lento más allá de `BUILD_POLL_MINUTES=110`                               |
| `gh attestation verify` falla                                      | Job `attest` no corrió (solo publica en push) o repo privado sin `attestations: read` |

## Registro de evidencia

Rellenar y pegar en `openspec/changes/ci-build-transfer-package/tasks.md` (tasks 2.5 y 4.2):

```text
Fecha: <YYYY-MM-DD>
SHA (main): <sha>
Build run: <url> — transfer-package: 5 ficheros, determinism gate OK
CI run (merge queue): <url> — image-boot-smoke OK
Deploy run: <url> — transfer-gate OK (tar↔registry config digest), attestation OK
Prueba negativa local: tar sustituido / índice distinto / índice sin .digest → exit 1
```

Después de registrar la evidencia, marcar 2.5 y 4.2 y anotar la fecha en §29.9. Rollback documentado en
`docs/CONTEXT-CICD.md` §29.9 (revertir el collector, `transfer-gate` y uploads intermedios; el gate no se
degrada a advisory sin aprobación explícita).
