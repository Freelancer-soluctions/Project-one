## Contexto

Visual regression del frontend en Stage 4 (POST-BUILD), complementario a Lighthouse/quality. Playwright `test-snapshots`
exige entorno fijo y baseline versionada (Playwright docs).

## Decisiones

### D1 — Playwright toHaveScreenshot (no Percy/Chromatic por ahora)

- Usar Playwright snapshots para evitar dependencia de servicio externo; Percy/Chromatic quedan como opción futura.

### D2 — Entorno fijo (runner ubuntu-24.04 pineado, no latest)

- Mismo OS/navegador que la baseline para consistencia; `ubuntu-latest` es un tag móvil, usar `ubuntu-24.04` (o imagen SHA-pinned).

### D3 — Baseline en git + revisión en PR

- Directorio de snapshots commiteado; cambios revisados en el PR.

### D4 — Threshold anti-aliasing

- Tolerancia configurada para evitar falsos positivos; target FP < 2%.

## Threat model (N/A — documentación CI)

- Artifacts del mismo run (client-dist): sin entrada no confiable.
- PRs de fork: sin secretos del repo; permisos mínimos (`contents: read`).
- Baseline en git: cambios revisados en PR (no auto-merge).

## Migración / Rollback

- Sin cambios de app. Rollback = revertir el commit (incluye baseline si se regeneró).
