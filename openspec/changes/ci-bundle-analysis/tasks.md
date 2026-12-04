# Tasks

## 1. Añadir dependencia y configurar plugin

- [x] 1.1 Añadir `rollup-plugin-visualizer` a `apps/client` devDependencies
      (`npm install --save-dev rollup-plugin-visualizer --workspace=apps/client`) → instalado **7.3.0** (exacto, sin caret);
      solo cambian `apps/client/package.json` y `package-lock.json`
- [x] 1.2 Verificar el impacto en el root-manifest-guard. **No requiere allowlist:** el guard valida solo las
      `dependencies` del `package.json` raíz contra los requisitos directos de los workspaces, y esta es una
      `devDependency` de `apps/client`. `node scripts/check-root-manifest.mjs` → exit 0
- [x] 1.3 Configurar el plugin en `apps/client/vite.config.js` gateado por `ANALYZE=true`, con dos instancias
      (treemap HTML + `raw-data` JSON). **Desviación D6/V1:** se escribe en `reports/bundle/` y no en `dist/` para no
      publicar el grafo de módulos con el artifact desplegable; se añade `open: false`

## 2. Añadir job en ci.yml

- [x] 2.1 Añadir job `bundle-analysis` en Stage 2B (`name: 'Prebuild Quality: Bundle Analysis'`),
      `if: needs.repo-discovery.outputs.client == 'true' && github.event_name == 'pull_request'`,
      `needs: repo-discovery`, `runs-on: ubuntu-latest`, `timeout-minutes: 10`, `continue-on-error: true`,
      `permissions: contents: read`, excluido del agregador `prebuild-quality-complete` (verificado: no figura en sus
      23 `needs`). Añadido también al comentario índice de SUBSTAGE 2B
- [x] 2.2 Build con `ANALYZE=true` (checkout SHA-pinned `fbc6…` + `setup-monorepo`) y upload del artifact
      `bundle-analysis-report` con `apps/client/reports/bundle/stats.html` y `stats.json`, `if: always()`,
      `if-no-files-found: warn`, `retention-days: 14`

## 3. Actualizar documentación

- [x] 3.1 Actualizar `docs/ci-cd/ci-cd-pipeline-empresarial.md`: la caja ASCII de QUALITY (build-time) ya marcaba
      Bundle Analysis como INFORMATIVO y no existe un "Item 2" numerado, así que el estado se registró en la fila
      §23.4 (nota: job `bundle-analysis`, artifact 14 d), en una fila nueva de la tabla §23.5 y en una nota
      "Bundle Analysis — estado implementado". El diagrama ASCII no se toca (`docs/ci-cd/ci-cd-pipeline-empresarial.md`
      mantiene su alineación de 80 columnas)
- [x] 3.2 Añadir la fila de `bundle-analysis` al registro de gates `docs/learning/quality-policy.md` §2 (advisory,
      informativo, sin promoción prevista)

## 4. Verificación

- [x] 4.1 `npx openspec validate ci-bundle-analysis --strict` → _Change is valid_
- [x] 4.2 El build con `ANALYZE=true` genera `reports/bundle/stats.html` (1 738 995 B) y
      `reports/bundle/stats.json` (2 669 160 B), y el build normal no genera nada (gate efectivo). Verificado también
      con `reports/` ausente: el plugin crea los directorios padres
- [x] 4.3 El job no bloquea el pipeline: `continue-on-error: true` en el job y ausencia en
      `prebuild-quality-complete.needs` (verificado parseando `ci.yml`; no se ha ejecutado un run real de Actions)
- [x] 4.4 Gates del repo sobre lo tocado: `actionlint` 0, `yamllint` 0, `eslint vite.config.js` 0,
      `check-root-manifest.mjs` 0, markdownlint 0, vale 0, `prettier --check` limpio
