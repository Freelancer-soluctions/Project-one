## Why

Los gates de seguridad de Stage 4 (`security-functional`, `schemathesis-blackbox`, `image-secret-scan`,
`container-hardening`) se agregan hoy dentro de `postbuild-tests-complete`, un agregador cuyo nombre y
contrato son de testing. La seguridad post-build no tiene veredicto propio: un fallo de seguridad tiñe el
mismo check que los tests y no existe un `Postbuild Security Complete` equivalente a
`prebuild-security-complete`/`build-security-complete`.

## What Changes

- Crear el agregador `postbuild-security-complete` con los gates de seguridad de Stage 4 (inicialmente cuatro; `zap-baseline` se sumó en `ci-zap-baseline`).
- Quitarlos de `needs` de `postbuild-tests-complete`.
- Añadir el nuevo agregador a `ci-complete` (veredicto raíz).
- Añadir el modo `postbuild-security` a `scripts/ci/stage-aggregator-verdict.mjs` con autorización de
  skip path-scoped `server/shared`, y tests en `npm run test:scripts`.
- Actualizar la convención de wiring de Stage 4 y la documentación de seguridad de imagen.

## Capabilities

### New Capabilities

- `postbuild-security-aggregator`: veredicto propio de la seguridad post-build de Stage 4.

## Impact

- `.github/workflows/ci.yml`: un agregador nuevo y `needs` reorganizados.
- `scripts/ci/stage-aggregator-verdict.mjs` + test.
- Docs de wiring/seguridad.
- No cambia los jobs de seguridad ni sus comandos; solo su agregación.

## Non-goals

- No crea gates de seguridad nuevos.
- No mueve `contract-pact` (contract testing) ni jobs de testing.
- No toca `prebuild-security-complete` ni `build-security-complete`.
