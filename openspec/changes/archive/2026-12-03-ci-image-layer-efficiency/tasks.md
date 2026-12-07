# Tasks

## 1. Config y toolchain

- [x] 1.1 Añadir dive al SSOT de Mise (no descarga manual): `"aqua:wagoodman/dive" = "0.13.1"` en `mise.toml` y
      regenerar `mise.lock` (checksums linux/macos/windows). `mise install --locked` verificado: `dive 0.13.1`.
- [x] 1.2 Crear `.dive-ci` en la raíz **con el wrapper `rules:`** (sin él dive ignora los umbrales → gate
      inefectivo): `rules: { lowestEfficiency: 0.9, highestWastedBytes: 50MiB, highestUserWastedPercent: 0.2 }`
      (en el archivo, en formato de bloque, una clave por línea).
- [x] 1.3 Verificar empíricamente que `dive --ci --ci-config .dive-ci` lee el archivo y devuelve 0/1 (ver Deviations).

## 2. Job en build.yml

- [x] 2.1 Añadir job `image-layer-efficiency` (`Build: Image Layer Efficiency (dive)`), `needs: image`,
      `timeout-minutes: 25`, `permissions: { contents: read }`, checkout SHA-pinned `fbc6f399… # v5` con
      `persist-credentials: false`. Sin `if`: corre en PR, push y merge queue.
- [x] 2.2 Exportar la imagen con buildx a `${{ runner.temp }}/server-image.tar`
      (`outputs: type=docker`, `cache-from: type=gha,scope=server-image`, mismos build-args `GITHUB_SHA` +
      `SOURCE_DATE_EPOCH` que los jobs `image` y `artifact-content-validation`).
- [x] 2.3 Instalar dive con `jdx/mise-action` (`install: false`) + `mise install --locked "aqua:wagoodman/dive"`.
- [x] 2.4 Gate: `dive --source docker-archive <tar> --ci --ci-config .dive-ci` con `set -o pipefail` y `tee` a
      `reports/dive-ci.txt` (exit 1 del job si una regla falla o el tar no se puede leer).
- [x] 2.5 Informe: `dive --source docker-archive <tar> --json reports/dive-report.json` en **step aparte**
      (`if: always()`, `continue-on-error: true`).
- [x] 2.6 Subir artifact `dive-report` (`dive-ci.txt` + `dive-report.json`, `if: always()`, `retention-days: 7`).

## 3. Cablear al agregador

- [x] 3.1 Añadir `- image-layer-efficiency` a `needs` de `build-quality-complete` y actualizar el comentario del
      script (`scripts/ci/stage-aggregator-verdict.mjs`, modo `build-quality` sin skips autorizados).

## 4. Documentación

- [x] 4.1 `docs/ci-cd/ci-cd-pipeline-empresarial.md`: línea de la caja QUALITY, nota de límites de dive (exit codes,
      `--json` + `--ci`, `rules:`), fila de §23.4, fila de §23.5 y bloque "estado implementado".
- [x] 4.2 `docs/CONTEXT-CICD.md`: fila `image-layer-efficiency` en el registro de jobs, `needs` del agregador y
      detalle en §29.7 (incluye rollback y umbrales sin calibrar).
- [x] 4.3 `docs/learning/quality-policy.md`: fila del gate en §2.

## 5. Verificación

- [x] 5.1 `openspec validate ci-image-layer-efficiency --strict` (pre-archivado; post-archivado usar
      `openspec validate --archived --strict`).
- [x] 5.2 Probar dive y verificar exit codes 0/1 (imagen sana vs imagen con bytes desperdiciados, y tar ilegible → 1).
- [x] 5.3 Confirmar que el agregador falla cuando el job falla: modo `build-quality` sin skips autorizados y job sin
      `if` ⇒ un `failure` tiñe `Build Quality Complete` de rojo.
- [x] 5.4 `actionlint` sobre `build.yml`.
- [x] 5.5 `npm run test:scripts`.
- [x] 5.6 Rollback documentado (2 líneas): `continue-on-error: true` + quitarlo del `needs` del agregador.

## Deviations (plan original → realidad)

1. **`dive` por descarga directa con `sha256sum -c` → `aqua:wagoodman/dive` en Mise.** El design lo declaraba
   "excepción al SSOT de Mise" y lo difería a fase 2. La convención del repo (`AGENTS.md`) es instalar herramientas con
   `mise install --locked`, y el change predecesor ya metió CST por aqua. El registry de aqua publica dive para
   linux/macos/windows con checksums, así que la excepción no hacía falta: menos YAML, misma garantía de integridad y
   `mise.lock` como fuente de verdad.
2. **Versión 0.12.0 → 0.13.1.** 0.12.0 se eligió sin comprobar releases; 0.13.1 es la última estable y la que resuelve
   aqua con checksums.
3. **`docker build` → `buildx` con `outputs: type=docker`.** Mismo patrón que `artifact-content-validation`: no hay
   daemon Docker en el entorno de desarrollo y `dive --source docker-archive` lee el tar directamente, así que el
   análisis es daemonless y el step no depende de que el runner tenga el engine levantado.
4. **`dive --ci --json dive-report.json` (un solo step, "gate: exit 1") → dos steps.** Premisa falsa: con `--json`
   dive **escribe el informe y devuelve 0 sin evaluar reglas** (verificado con 0.13.1: `.dive-ci` con reglas
   incumplidas, `--ci --json` → exit 0). Un solo step habría sido un gate permanentemente verde. El gate usa `--ci`;
   el JSON va aparte como diagnóstico.
5. **`highestWastedBytes: 52428800` → `50MiB`.** Mismo valor, unidad explícita; verificado que dive 0.13.1 parsea
   `1MiB` como 1 048 576 bytes (y los bytes crudos también funcionan). Se prefiere la forma legible.
6. **"Item 6" de la caja QUALITY.** La caja no numera los ítems; la tarea se satisface actualizando la línea de
   `Image layer efficiency` y la nota de límites.
7. **Calibración de umbrales.** No se puede medir la imagen real en este entorno (sin daemon Docker): los valores
   siguen siendo conservadores por diseño y la calibración (0.95 / 20 MiB / 0.1) queda para después de observar runs
   reales.
