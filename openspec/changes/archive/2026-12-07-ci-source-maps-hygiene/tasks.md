# Tasks

## 1. Añadir job en ci.yml

- [x] 1.1 Job `frontend-sourcemaps-hygiene` añadido en Stage 2B (`name: 'Prebuild Quality: Source Maps Hygiene'`),
      `if: needs.repo-discovery.outputs.client == 'true' && github.event_name == 'pull_request'`,
      `needs: repo-discovery`, `runs-on: ubuntu-latest`, `timeout-minutes: 10`, `continue-on-error: true`,
      `permissions: contents: read`, `persist-credentials: false` en checkout. Excluido del agregador (verificado: no
      figura en los 23 `needs` de `prebuild-quality-complete`). Añadido también al comentario índice de SUBSTAGE 2B
- [x] 1.2 Build (`npm run build --workspace=apps/client`) + verificación: (a) `find dist -name '*.map'` ≥ 1,
      (b) `grep -rl sourceMappingURL dist --include='*.js'` = 0. Checkout SHA-pinned `fbc6…` y upload-artifact
      `cf43…`. El script declara `set -uo pipefail`, pero `shell: bash` inyecta `bash --noprofile --norc -eo pipefail
{0}` (el `-e` está activo aunque no se declare). El guard `|| true` en las dos command substitutions es
      **load-bearing**: neutraliza el exit 1 de `grep -rl` en el caso bueno (sin coincidencias, que es el resultado
      esperado) para que el step no aborte antes de escribir el reporte; se añade también el guard
      `[ ! -d "$DIST" ]` para el caso de build sin output. El veredicto se decide explícitamente al final.
- [x] 1.3 Reporte `apps/client/reports/sourcemaps-hygiene.txt` (conteo de `.map`, `.js` con `sourceMappingURL` y estado
      OK/FAIL) + copia en `$GITHUB_STEP_SUMMARY`; artifact `sourcemaps-hygiene-pr`, `if: always()`,
      `if-no-files-found: warn`, `retention-days: 14`

## 2. Actualizar documentación

- [x] 2.1 Actualizar `docs/ci-cd/ci-cd-pipeline-empresarial.md`. **La premisa "Item 3" es falsa** (no hay items
      numerados) y la caja ASCII afirmaba "subidos al sistema de errores", algo que no ocurre: se reescribieron las dos
      líneas del diagrama (88 columnas intactas) indicando "generados y ocultos (sin sourceMappingURL)" y "Subida a
      error tracker PENDIENTE", y se ajustaron la fila §23.4, una fila nueva en §23.5 y una nota de estado
      (implementado, verificación en CI, subida pendiente de proveedor)
- [x] 2.2 Añadida la fila de `frontend-sourcemaps-hygiene` al registro de gates `docs/learning/quality-policy.md` §2
      (advisory, informativo, sin promoción prevista)

## 3. Verificación final

- [x] 3.1 `npx openspec validate ci-source-maps-hygiene --strict` → _Change is valid_
- [x] 3.2 Build local: **71** `.map` generados y **0** archivos `.js` con `sourceMappingURL`. La lógica del step sale
      0 con ese `dist` y sale 1 contra un `dist` sintético sin mapas y con referencia (test negativo)
- [x] 3.3 `ci.yml` válido para actionlint y yamllint (0 hallazgos); docs con markdownlint 0, vale 0 y
      `prettier --check` limpio
