## 1. Agregador

- [x] 1.1 Añadir `postbuild-security-complete` en `ci.yml` con los gates de seguridad y veredicto estricto (4 inicialmente; `zap-baseline` se sumó en `ci-zap-baseline`).
- [x] 1.2 Quitar los gates de seguridad de `postbuild-tests-complete.needs`.
- [x] 1.3 Añadir `postbuild-security-complete` a `ci-complete.needs`.

## 2. Veredicto

- [x] 2.1 Añadir el modo `postbuild-security` y el scope `server` en `stage-aggregator-verdict.mjs`.
- [x] 2.2 Cubrir success, skip autorizado, skip no autorizado, failure y CLI en `stage-aggregator-verdict.test.mjs`.

## 3. Documentación

- [x] 3.1 Actualizar `docs/ci-cd/stage4-wiring-conventions.md` (§1) para seguridad post-build.
- [x] 3.2 Actualizar `docs/ci-cd/image-security-stage4.md` §6.

## 4. Verificación

- [x] 4.1 `npm run test:scripts`.
- [x] 4.2 `actionlint` sobre `ci.yml`.
- [x] 4.3 `openspec validate postbuild-security-aggregator --strict`.
