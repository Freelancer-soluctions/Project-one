## Contexto

Actualización de la política de flaky tests para alinearla con §23.3 (BuildPulse 95% pass-rate, protected paths, caducidad ≤3 meses).

## Decisiones

- Umbral: 95% pass-rate (≈10% failure-rate) o justificación documentada.
- Protected paths: auth, pagos, migraciones DB, contract tests, security gates (no cuarentenable).
- Caducidad ≤3 meses; salida = fix/remove/bajar de nivel.
- Sin auto-restore; restauración con verificación humana.

## Migración / Rollback

- Specs/docs + actualización de `PASS_RATE_MIN` en `scripts/ci/flaky-metric.mjs`. Rollback = revertir commit.
