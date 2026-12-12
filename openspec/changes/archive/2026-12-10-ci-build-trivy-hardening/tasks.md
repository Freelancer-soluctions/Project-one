# Tasks

## 1. Implementación

- [x] 1.0 Añadir `actions/checkout` al job `trivy` de `build.yml` (el job no lo tenía: los steps nuevos leen `scripts/ci/**` y `security/exceptions.yml`) y `env: TRIVY_CACHE_DIR=${{ github.workspace }}/.cache/trivy` a nivel de job (design D4)
- [x] 1.1 Añadir pre-step de descarga de BD con retry en `build.yml` job `trivy`: `aquasecurity/setup-trivy` pineado a SHA 40-char (`3fb12ec1…`, v0.2.6) con `version: v0.70.0` (la de `trivy-action` por default), luego `trivy image --download-db-only --no-progress` con retry (3 intentos, 10s/20s) y fail-closed si se agota; `cache: 'false'` en los dos `trivy-action` para que su cache no pise la BD recién descargada (design D1)
- [x] 1.2 Añadir step "Trivy scan (JSON — inventario sin filtro de fix)" (`trivy image --format json --scanners vuln --severity CRITICAL,HIGH --skip-db-update`, `$IMAGE_REF` por `env`, `if: always()`) + step "Verify will_not_fix / EOL findings" que ejecuta `node scripts/ci/validate-trivy-unfixed.mjs trivy-image-unfixed.json`
- [x] 1.3 Crear `scripts/ci/validate-trivy-unfixed.mjs` + `scripts/ci/validate-trivy-unfixed.test.mjs` (23 tests, `npm run test:scripts`). Filtra CRITICAL/HIGH con status en {will_not_fix, fix_deferred, end_of_life}, excluye CVEs con excepción activa en `security/exceptions.yml` (tool: trivy, finding: CVE-xxxx, expires ≥ hoy) y falla (exit 1) si queda alguno. Fail-closed: JSON inexistente/vacío/sin `Results`/no parseable → exit 1; YAML de excepciones inválido → exit 1
- [x] 1.4 Documentar en `docs/CONTEXT-CICD.md` §29.1 la vinculación `.trivyignore` → `security/exceptions.yml` (máx 90 días), el gate nuevo, el retry y el hecho verificado de que los estados `will_not_fix`/`fix_deferred`/`end_of_life` no aparecen en Alpine (design D5). Corregir el ref de líneas del job: `build.yml:767-1038`
- [x] 1.5 Ejecutar `actionlint` sobre `build.yml` y confirmar que pasa

## 2. Verificación

- [x] 2.1 Ejecutar el job `trivy` en un PR de prueba y confirmar que los steps pasan (requiere push + run; no ejecutable en local) (deferred to ci-build-runtime-verification task 1.1)
- [x] 2.2 Ejecutar `openspec validate ci-build-trivy-hardening` y confirmar que pasa
