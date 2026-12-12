## Why

La caja SECURITY del Stage 4 lista "(Opcional) Light DAST / ZAP baseline contra el contenedor efímero" (3–5 min, bajo costo). Hoy no hay ningún scan DAST en CI. Un baseline pasivo (ZAP) detecta headers ausentes, cookies sin Secure, métodos expuestos — cosas que la matriz funcional no ve. Blocking desde el día 1 (sin advisory ciego), con `rules.tsv` naciendo completo.

## What Changes

- Añadir job `zap-baseline` en Stage 4 (POST-BUILD) que corre `zaproxy/action-baseline` contra el contenedor efímero (passive only, ~3-5 min).
- `rules.tsv` completo desde el día 1; supresiones solo vía `security/exceptions.yml` (expiración ≤90d).
- Bloqueante desde el día 1 (sin advisory ciego ni ratchet sin criterio de graduación).

## Systemic wiring (Stage 4 conventions)

> Convención centralizada: [`docs/ci-cd/stage4-wiring-conventions.md`](../../../docs/ci-cd/stage4-wiring-conventions.md) (change `ci-stage4-wiring-conventions`).

- **Agregador**: el job SHALL entrar en `needs` de `postbuild-security-complete` y autorizar su path-scope en
  `scripts/ci/stage-aggregator-verdict.mjs` (modo `postbuild-security`), con tests `npm run test:scripts`.
- **Path-scoping**: `repo-discovery.outputs.server`.
- **Evidencia**: SHALL adoptar la convención `evidence-<job>-<run_id>` de `ci-test-evidence`.
- **Consumo del artefacto**: SHALL consumir `transfer-package` (tar → `docker load`), sin rebuild.
- **Modo de activación**: blocking desde día 1 (sin advisory ciego).

## Capabilities

### New Capabilities

- `ci-zap-baseline`: Light DAST / ZAP baseline (blocking desde día 1).

## Impact

- Nuevo job en Stage 4 (SECURITY).
- No afecta producción.
