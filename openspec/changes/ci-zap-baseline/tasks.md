## 1. CI

- [ ] 1.1 Añadir job `zap-baseline` en Stage 4 (POST-BUILD) de `ci.yml`, con `needs: [build]` (o agregador post-build).
- [ ] 1.2 Reutilizar el contenedor efímero (PG + Floci) del patrón `image-boot-smoke` (transfer-package → docker load).
- [ ] 1.3 Ejecutar `zaproxy/action-baseline` (passive only) con `rules_file_name: .zap/rules.tsv`.
- [ ] 1.4 Crear `.zap/rules.tsv` completo (FAIL/IGNORE justificado) desde el día 1.

## 2. Wiring

- [ ] 2.1 Añadir el job a `postbuild-security-complete.needs` + path-scope en `stage-aggregator-verdict.mjs` (modo `postbuild-security`, añadir a `SCOPED_SECURITY_JOBS`) + `npm run test:scripts`.
- [ ] 2.2 Adoptar convención de evidencia `evidence-zap-baseline-<run_id>` (HTML/XML/JSON), `if: always()`.

## 3. Verificación

- [ ] 3.1 Verificar que el scan corre en < 5 min.
- [ ] 3.2 Verificar blocking desde día 1 (sin advisory ciego).
- [ ] 3.3 `openspec validate ci-zap-baseline --strict`.
