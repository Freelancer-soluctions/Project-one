## Contexto

Light DAST / ZAP baseline contra el contenedor efímero del Stage 4. Passive only, bajo costo, blocking desde día 1.

## Decisiones

- `zaproxy/action-baseline` + `zap-baseline.py` (solo passive: spider 1 min + passive scan).
- `rules.tsv` nace completo (todas las reglas FAIL o IGNORE justificado vía `security/exceptions.yml`).
- Modo de activación: **blocking desde día 1** (sin advisory ciego).
- Consumo de imagen: `transfer-package` → `docker load` (digest igual, no rebuild), reutiliza el contenedor efímero de `image-boot-smoke`.
- Supresiones: `.zap/rules.tsv` con IGNORE apuntando a `security/exceptions.yml` (expiración ≤90d).

## Migración / Rollback

- Nuevo job; rollback = revertir.
