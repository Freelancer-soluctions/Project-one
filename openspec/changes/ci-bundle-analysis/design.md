# Design

## Context

El pipeline no generaba informe de análisis de bundle. El job `frontend-budgets` ya mide size-limit y Lighthouse,
pero no muestra **qué** infla el bundle. Este change añade un job informativo que compila con
`rollup-plugin-visualizer` y publica el treemap HTML + el JSON `raw-data` como artifact.

## Goals / Non-Goals

**Goals:**

- Generar informe de bundle (HTML treemap + JSON) en CI.
- Publicar como artifact para revisión manual.
- No bloquear el pipeline (informativo) y no afectar builds normales.

**Non-Goals:**

- No establecer thresholds (los cubre `frontend-budgets`).
- No publicar en GitHub Pages ni PR comment (fase 2).
- No añadir gate bloqueante.

## Decisions

### D1: rollup-plugin-visualizer (no webpack-bundle-analyzer)

**Decisión:** `rollup-plugin-visualizer` (compatible con Vite/Rollup). Instalado **7.3.0**.

**Rationale:** El proyecto usa Vite (Rollup 4), no webpack. Genera HTML interactivo y JSON `raw-data`, con tamaños
gzip y brotli. Versión: 7.3.0 exige **Node ≥ 22**; el repo corre 22.23.1 (`.nvmrc`, `mise.toml`) y la CI usa
`node-version-file: '.nvmrc'`, así que cumple. Peer `rollup` 2|3|4 y `rolldown` (opcional) satisfechos.

### D2: Gated por env var `ANALYZE=true`

**Decisión:** el plugin solo se activa con `ANALYZE=true`; el job de CI la setea explícitamente.

**Rationale:** Cero coste en builds normales, en `frontend-budgets` (que también compila) y en Storybook.

### D3: Informativo (excluido del agregador)

**Decisión:** `continue-on-error: true` y **fuera** de `prebuild-quality-complete.needs`. Patrón:
`eslint-v10-advisory`.

**Rationale:** El informe es para visibilidad, no para gate. Verificado: el job no aparece en los 23 `needs` del
agregador, así que no puede teñir `Prebuild Quality Complete` ni `CI Complete`.

### D4: Sin cambios en la allowlist del root-manifest-guard

**Decisión:** **no** se toca `manifest-allowlist.json`. La task 1.2 original preveía actualizarla; la verificación
demuestra que no hace falta.

**Rationale:** `scripts/check-root-manifest.mjs` valida únicamente el bloque `dependencies` del `package.json`
**raíz** contra "requisitos directos de los workspaces + `devDependencies` del raíz + allowlist".
`rollup-plugin-visualizer` es una `devDependency` de `apps/client`, es decir, requisito directo de un workspace.
`node scripts/check-root-manifest.mjs` → exit 0 ("dependencies raíz: 1 · requisitos directos: 166 · allowlist: 0").

### D5: Detalles enterprise del job

**Decisión:** `name: 'Prebuild Quality: Bundle Analysis'`, `if:` path-scoped (`client == 'true' && pull_request`),
`needs: repo-discovery`, `runs-on: ubuntu-latest`, `timeout-minutes: 10`, `continue-on-error: true`,
`permissions: { contents: read }`, checkout y upload-artifact SHA-pinned (`fbc6…` v5, `cf43…` v7),
`persist-credentials: false`.

**Rationale:** Consistencia con zizmor / SHA-pinning / permisos mínimos del resto de jobs 2B.

### D6: Informe en `reports/bundle/`, no en `dist/`

**Decisión:** `filename: 'reports/bundle/stats.html'` y `'reports/bundle/stats.json'`.

**Rationale:** `dist/` es el artifact que se despliega y se sirve públicamente; un treemap de 1.7 MB con el grafo de
módulos no debe publicarse, y meterlo en `dist/` también lo haría candidato a los globs de size-limit/Lighthouse.
`apps/client/reports/` ya está gitignored (`**/reports/*`) y es donde ya escribe Lighthouse. El plugin crea los
directorios padres (verificado con `reports/` ausente).

## Verification evidence (2026-12-03, local)

- `npm install --save-dev rollup-plugin-visualizer --workspace=apps/client` → 7.3.0; solo cambian
  `apps/client/package.json` y `package-lock.json` (+7 paquetes anidados: `cliui`, `open`, `yargs`, …). El
  `package.json` raíz **no** cambia por la instalación (su diff en el worktree es de `docs-normalize`).
- `ANALYZE=true npm run build` (workspace client) → exit 0; genera `reports/bundle/stats.html` (1 738 995 B) y
  `reports/bundle/stats.json` (2 669 160 B). `dist/` queda sin `stats.*`.
- `npm run build` sin la variable → exit 0 y **sin** `reports/bundle/` (gate efectivo).
- Con `reports/` eliminado por completo, `ANALYZE=true vite build` → exit 0 y crea `reports/bundle/` (los padres no
  necesitan existir en el runner).
- `ci.yml` parseado: el job existe con `continue-on-error: true`, `timeout-minutes: 10`, 4 steps, `if` path-scoped y
  **no** está en `prebuild-quality-complete.needs`.
- Gates: `actionlint` 0 · `yamllint -c .config/.yamllint.yml` 0 · `eslint vite.config.js` 0 ·
  `node scripts/check-root-manifest.mjs` 0 · markdownlint 0 · vale 0 · `prettier --check` limpio.

## Deviations

- **V1 — ruta del informe.** Las tasks pedían `dist/stats.html` y `dist/stats.json`; se escriben en
  `reports/bundle/` para no publicar el grafo de módulos con el artifact desplegable (D6).
- **V2 — allowlist innecesaria.** Task 1.2 se resuelve como "no cambió el manifest raíz": el guard pasa sin tocar
  `manifest-allowlist.json` (D4).
- **V3 — versión del plugin.** Se instaló la última (7.3.0, exacto sin caret), que exige Node ≥ 22; el repo y la CI ya usan
  22.23.1 por `.nvmrc`. No se hace downgrade.
- **V4 — "Item 2" no existe.** La caja ASCII de QUALITY (build-time) ya listaba "Bundle Analysis" como INFORMATIVO y
  no hay items numerados. El estado se documentó en `docs/ci-cd/ci-cd-pipeline-empresarial.md` (fila §23.4 + fila y
  nota §23.5) y en el registro `docs/learning/quality-policy.md` §2 (task 3.2), sin reescribir el diagrama para no
  romper su alineación de 80 columnas.
- **V5 — `open: false`.** Añadido a las dos instancias para que el plugin no intente abrir un navegador (por defecto
  abre solo en local, pero en CI es ruido innecesario).
- **V6 — dos instancias.** Se mantienen las dos del enunciado: `template: 'treemap'` para el HTML y
  `template: 'raw-data'` para el JSON; una sola instancia solo emite uno de los dos formatos.

## Risks / Trade-offs

- [Riesgo] El artifact pesa ~4.4 MB (HTML + JSON). → Retención de 14 días; `raw-data` es el que habilita análisis
  posterior (fase 2) y el HTML el que se revisa a mano.
- [Riesgo] Nueva devDep en el árbol. → Es dev-only, no entra en el bundle, y el guard del manifest raíz sigue verde.
- [Riesgo] `continue-on-error` oculta un fallo del job. → Es el comportamiento buscado (informativo); el informe
  ausente se detecta por `if-no-files-found: warn` en el upload, no por el check.

## Migration Plan

1. Añadir devDep (hecho) y configurar el plugin gateado (hecho).
2. Añadir el job `bundle-analysis` en `ci.yml` (hecho).
3. Actualizar docs (hecho).

## Open Questions

- ¿Publicar el informe en GitHub Pages o como PR comment? (Fase 2; requiere permisos de escritura o Pages, que este
  job evita a propósito manteniendo `contents: read`.)
