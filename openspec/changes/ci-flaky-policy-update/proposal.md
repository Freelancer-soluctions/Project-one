## Why

El main spec `ci-flaky-quarantine` (umbral 70% pass-rate, sin protected paths ni caducidad) diverge de §23.3 de la guía, que exige alinear a 95% pass-rate (≈10% failure-rate, BuildPulse) o justificar desviación con datos propios, protected paths (auth, pagos, migraciones DB, contract tests, security gates NO se cuarentenan), caducidad ≤3 meses, salida = fix/remove/bajar de nivel, sin auto-restore a los 7 días y restauración con verificación humana.

## What Changes

- Actualizar el main spec `ci-flaky-quarantine` al umbral 95% (o documentar justificación de desviación).
- Añadir protected paths y política de caducidad/exit.
- Actualizar `ci-flaky-retry` para alinearse (retries Playwright estado flaky, `--fail-on-flaky-tests` opcional).

## Capabilities

### Modified Capabilities

- `ci-flaky-quarantine`: umbral, protected paths, caducidad, exit criteria.
- `ci-flaky-retry`: alineación con la política.

## Impact

- Docs/specs; sin cambios de código directos (la implementación ya existe).
- No afecta producción.
