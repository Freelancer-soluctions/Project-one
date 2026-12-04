# Tasks

> Actualizado para reflejar el estado real del proyecto (2026-12). Configs viven en `.config/`, no en la raíz. Vale se
> gestiona vía mise (aqua:vale-cli/vale). Validación: markdownlint bloqueante, vale advisory en CI.

## 1. Toolchain (mise)

- [x] 1.1 Añadir `vale` a `mise.toml` (`"aqua:vale-cli/vale" = "3.22.0"`) y regenerar `mise.lock` — verificado: `mise exec -- vale --version` → `vale version 3.22.0`.
- [x] 1.2 Documentar la instalación local de vale (mise) en `docs/learning/docs-changelog-validation.md` — verificado: el doc §3 cita `mise install --locked` y `mise exec -- vale`.

## 2. Config markdownlint

- [x] 2.1 Config en `.config/.markdownlint.json` (MD013=120 con `tables`/`code_blocks` off, MD033/MD041/MD036 off, MD024 `siblings_only`) — verificado: `node -e "JSON.parse(...)"` y `npx markdownlint --config …` corren sin error de config.
- [x] 2.2 Ignore en `.config/.markdownlintignore` (artefactos + grandfathering legacy) — verificado con `--ignore-path`.

## 3. Config vale

- [x] 3.1 Config en `.config/.vale.ini` (`StylesPath = ../.github/styles`, `MinAlertLevel = error`, `Vocab = ProjectOne`, `BlockIgnores` para `---` inicial) — verificado.
- [x] 3.2 Fijar el alcance real de fase 1 (hallazgo nuevo, 2026-12-03): con `Vale.Spelling` activo el corpus producía **132.749** errores (Vale core no trae diccionario es) y con `Vale.Terms` **4.946** (casing del vocabulario vs prosa). Ambas reglas quedan `NO` con el motivo documentado; `docs:vale` pasa a 0 hallazgos y queda como deuda el diccionario `es_ES` + política de casing.

## 4. Scripts npm

- [x] 4.1 `docs:lint` con `--fix` + `--config`/`--ignore-path` — **bug corregido**: estaba idéntico a `docs:check` (sin `--fix`) mientras el hook indicaba «run `npm run docs:lint` to auto-fix». Verificado: el script lleva `--fix` y el flag se comprobó sobre un `.md` de prueba (colapsa líneas en blanco y arregla el espaciado de listas); no se ejecutó sobre el árbol completo para no reescribir las ediciones en curso de `docs-normalize`.
- [x] 4.2 `docs:check` (sin `--fix`) — verificado: ejecuta y devuelve el conteo de hallazgos.
- [x] 4.3 `docs:vale` operativo — verificado: `mise exec -- npm run docs:vale` → `0 errors` en 181 archivos, exit 0 (antes abortaba con `E201` en `docs/backend/api-rest-design-analysis.md`).

## 5. Shifting-left

- [x] 5.1 `lint-staged`: `*.{md,mdx}` → prettier --write, `markdownlint --fix`, `mise exec -- vale` — verificado en `package.json`.
- [x] 5.2 `.husky/pre-commit`: `npm run docs:lint` advisory visible — verificado en el hook.
- [x] 5.3 `.husky/pre-push`: `docs:check` y `mise exec -- npm run docs:vale` bloqueantes — verificado en el hook; el segundo ahora puede pasar (§3.2/§4.3).

## 6. CI job docs-validation

- [x] 6.1 Job con `npm run docs:check` sin `continue-on-error` — verificado: `grep -n "docs:check" .github/workflows/ci.yml`.
- [x] 6.2 Resumen publicado con config+ignore — verificado: el step de summary usa `--ignore-path .config/.markdownlintignore`.
- [x] 6.3 Job en `needs` de `prebuild-quality-complete` — verificado: `- docs-validation` en la lista.
- [x] 6.4 Normalizar el inventario legacy para que `docs:check` pase limpio — **completado 2026-12-03**: 0 hallazgos (`npm run docs:check` exit 0). Trabajo ejecutado en el change `docs-normalize` (auto-fix + lotes).

## 7. Documentación

- [x] 7.1 Reescrito `docs/learning/docs-changelog-validation.md` como referencia de lo implementado (configs reales, scripts reales, hooks, job, fase 1 de vale, deuda) y añadidas las filas `markdownlint`/`vale` a `docs/CONTEXT-CICD.md` §12.2 (no §13.4: esa tabla es de artefactos de app). Verificado: `grep -rn "docs-validation" docs/CONTEXT-CICD.md` y `grep -n markdownlint docs/learning/docs-changelog-validation.md`. Además se retiró `docs/learning/docs-changelog-validation.md` de `.config/.markdownlintignore`: el doc reescrito pasa `markdownlint` con 0 hallazgos, así que deja de estar grandfathered y el gate lo valida (primera entrada de la lista retirada según la política del §4.2 del propio doc).

## 8. Validación final

- [x] 8.1a `mise exec -- npm run docs:vale` → exit 0 (0 hallazgos, 181 archivos).
- [x] 8.1b `npm run docs:check` → 0. **Cumplido 2026-12-03**: 0 hallazgos (178 archivos limpios).
- [x] 8.2 `openspec validate docs-changelog-validation --strict` en verde; `actionlint` de `ci.yml` sin cambios en este turno; Prettier limpio en todos los archivos tocados.
