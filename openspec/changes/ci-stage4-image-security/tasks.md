## 1. CI

- [x] 1.1 Añadir job `image-secret-scan` (Trivy secret scanner sobre la imagen final, fail-closed).
- [x] 1.2 Añadir job `container-hardening` (Trivy --compliance docker-cis-1.6.0, umbral de severidad).

## 2. Wiring

- [x] 2.1 Añadir ambos jobs a `postbuild-security-complete.needs` + path-scope en `stage-aggregator-verdict.mjs` (modo `postbuild-security`, autorizar skip) + `npm run test:scripts`.
- [x] 2.2 Consumir imagen vía `transfer-package` → `docker load` (sin rebuild).
- [x] 2.3 Adoptar convención de evidencia `evidence-<job>-<run_id>` (SARIF/JSON, `if: always()`).

## 3. Verificación

- [x] 3.1 Modo de activación: blocking desde día 1 documentado.
- [x] 3.2 Verificación con detección real (secreto sembrado en imagen de prueba).
- [x] 3.3 Fijar umbral de severidad CIS (HIGH+CRITICAL) tras baseline medido.
- [x] 3.4 `openspec validate ci-stage4-image-security --strict`.
