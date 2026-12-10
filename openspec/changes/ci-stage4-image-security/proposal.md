## Why

La caja SECURITY del Stage 4 marca como GAP el secret scan de imagen (Trivy secret scanner sobre la imagen final, porque Stage 3 solo escanea capas propias) y el container hardening/CIS (Trivy --compliance docker-cis / Dockle). Ningún change los cubre y no hay implementación (Trivy usa `--scanners vuln` sin secrets; sin docker-cis/dockle).

## What Changes

- Añadir secret scan de imagen (Trivy secret scanner sobre la imagen final del Stage 3).
- Añadir container hardening/CIS (Trivy --compliance docker-cis-1.6.0 o Dockle).
- Cablear ambos al agregador `postbuild-security-complete` con path-scope.

## Systemic wiring (Stage 4 conventions)

> Convención centralizada: [`docs/ci-cd/stage4-wiring-conventions.md`](../../../docs/ci-cd/stage4-wiring-conventions.md) (change `ci-stage4-wiring-conventions`).

- **Agregador**: los jobs SHALL entrar en `needs` de `postbuild-security-complete` y autorizar su path-scope en
  `scripts/ci/stage-aggregator-verdict.mjs` (modo `postbuild-security`), con tests `npm run test:scripts`.
- **Consumo del artefacto**: SHALL consumir `transfer-package` (tar → `docker load`), mismo patrón que
  `image-boot-smoke`, sin rebuild y sin "digest publicado" (eso es Stage 5).
- **Evidencia**: SHALL adoptar la convención `evidence-<job>-<run_id>` de `ci-test-evidence` (SARIF/JSON,
  `if: always()`).
- **Modo de activación**: blocking desde día 1 documentado; sin `continue-on-error`.

## Capabilities

### New Capabilities

- `ci-stage4-image-security`: secret scan de imagen + CIS hardening.

## Impact

- Nuevos jobs en Stage 4 (SECURITY).
- No afecta producción.
