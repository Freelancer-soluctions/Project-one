# Proposal

## Why

El repo tiene 40+ documentos Markdown en español (`docs/learning/`, `docs/*.md`) y `docs/product/changelog.md` (Keep-a-Changelog, 129 líneas), pero nada valida su estructura ni su prosa: no existe `.markdownlint.json`, `.vale.ini`, scripts `docs:*` en `package.json` ni job de CI de docs. `lint-staged` solo hace `prettier --write` sobre `*.md` (formato visual, no estructura/prosa) y el substage 2B de `ci.yml` no incluye ninguna validación documental — un `docs/product/changelog.md` con tabla rota o prosa inconsistente puede mergear sin que nadie lo detecte. La investigación ya está hecha y documentada en `docs/learning/docs-changelog-validation.md` (markdownlint-cli v0.49.1 + vale v3.22.0); falta implementarla.

## What Changes

- **CREAR** `.config/.markdownlint.json` (convención del repo: la config de tooling vive en `.config/`): `default: true` + reglas afinadas según el corpus real (MD013 `line_length: 120` con `tables`/`code_blocks` exentos; MD033, MD041 y MD036 desactivadas; MD024 `siblings_only`; MD052 **activa**).
- **CREAR** `.config/.markdownlintignore` (compatible solo con `markdownlint-cli`, no `cli2`): artefactos (`node_modules/`, `dist/`, `build/`, `coverage/`, `storybook-static/`, `reports/`, lockfiles, Prisma generado) + grandfathering del inventario legacy con política de retirada.
- **CREAR** `.config/.vale.ini` (`StylesPath = ../.github/styles`, `MinAlertLevel = error`, `Vocab = ProjectOne`, sección `[*.{md,mdx}]`) y `.github/styles/` (vocabulario `accept.txt`/`reject.txt`). Fase 1: `Vale.Spelling` y `Vale.Terms` desactivadas con motivo medido (sin diccionario es; casing mixto) — ver design D7.
- **CREAR/ACTUALIZAR** `docs/learning/docs-changelog-validation.md` como referencia canónica en español de lo implementado (configs reales, scripts reales, hooks, job CI, limitaciones de fase 1 y deuda).
- **EXTENDER** `package.json` con scripts `docs:lint` (con `--fix`), `docs:check` (gate) y `docs:vale` + devDep `markdownlint-cli` (vale se instala vía `mise` en local y release pineada en CI, no desde npm — el paquete está huérfano).
- **EXTENDER** `lint-staged`: entrada `*.{md,mdx}` con `prettier --write` + `markdownlint --fix` + `mise exec -- vale` (shift-left pre-commit).
- **EXTENDER** `.github/workflows/ci.yml` con job `docs-validation` dentro de SUBSTAGE 2B (tras `actionlint`), `needs: repo-discovery`, y añadirlo al `needs` del agregador `prebuild-quality-complete` — sin workflow suelto (lo prohíbe `zombie-workflow-guard`).
- **ACTUALIZAR** `docs/CONTEXT-CICD.md` (§13.4 tabla de jobs de calidad) y docs existentes que referencian la validación de docs.

## Capabilities

### New Capabilities

<!-- Ninguna: la validación de docs/CHANGELOG se agrega a la capacidad existente de corrección de configuración del tooling. -->

### Modified Capabilities

- `config-correctness`: se ADDED 4 requirements — (1) validación `markdownlint` de `docs/` + `docs/product/changelog.md` con config en un solo origen; (2) validación `vale` de prosa con `.vale.ini` y estilos en `.github/styles/`; (3) job `docs-validation` en el substage 2B de `ci.yml` agregado a `prebuild-quality-complete`; (4) doc profesional `docs/learning/docs-changelog-validation.md` en español que documenta la configuración implementada.

## Impact

- **Archivos nuevos**: `.config/.markdownlint.json`, `.config/.markdownlintignore`, `.config/.vale.ini`, `.github/styles/config/vocabularies/ProjectOne/{accept,reject}.txt`.
- **Archivos modificados**: `package.json` (scripts `docs:*`, devDep `markdownlint-cli`, `lint-staged`), `.github/workflows/ci.yml` (job `docs-validation` + `needs` de `prebuild-quality-complete`), `.husky/pre-commit` y `.husky/pre-push`, `docs/learning/docs-changelog-validation.md`, `docs/CONTEXT-CICD.md` §12.2.
- **Estado (2026-12-03)**: implementado y verificado salvo el verde de `docs:check`, que depende de la normalización del inventario legacy (change `docs-normalize`, 604 hallazgos en HEAD). Ver design Deviations D5–D11.
- **Sin cambios de runtime**: apps/server, apps/client, APIs ni esquemas intactos.
- **Dependencias**: `markdownlint-cli` 0.50.0 (devDep, npm); `vale` 3.22.0 vía `mise` (`aqua:vale-cli/vale`) en local y release pineada en CI (no npm).
- **Riesgo de gate**: el job es bloqueante por markdownlint y hoy está en rojo por la deuda legacy; el verde depende tanto de la normalización (`docs-normalize`) como de esta config — ver design D10/D11.
