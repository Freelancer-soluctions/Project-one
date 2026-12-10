## Why

La caja SECURITY del Stage 4 lista "(Opcional) Light DAST / ZAP baseline contra el contenedor efímero" (3–5 min, bajo costo). Hoy no hay ningún scan DAST en CI. Un baseline pasivo (ZAP) detecta headers ausentes, cookies sin Secure, métodos expuestos — cosas que la matriz funcional no ve. Blocking desde el día 1 (sin advisory ciego), con `rules.tsv` naciendo completo.

## What Changes

- Añadir job `zap-baseline` en Stage 4 (POST-BUILD) que corre `zaproxy/action-baseline` contra el contenedor efímero (passive only, ~3-5 min).
- `rules.tsv` completo desde el día 1; supresiones solo vía `security/exceptions.yml` (expiración ≤90d).
- Bloqueante desde el día 1 (sin advisory ciego ni ratchet sin criterio de graduación).

## Capabilities

### New Capabilities

- `ci-zap-baseline`: Light DAST / ZAP baseline (blocking desde día 1).

## Impact

- Nuevo job en Stage 4 (SECURITY).
- No afecta producción.
