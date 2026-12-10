## 1. Spec update

- [x] 1.1 Actualizar `openspec/specs/ci-flaky-quarantine/spec.md`: umbral 95% pass-rate o justificación de desviación.
- [x] 1.2 Añadir protected paths (auth, pagos, migraciones DB, contract tests, security gates).
- [x] 1.3 Añadir caducidad ≤3 meses y criterios de salida (fix/remove/bajar de nivel).
- [x] 1.4 Eliminar auto-restore a los 7 días; restauración con verificación humana.

## 2. ci-flaky-retry

- [x] 2.1 Alinear retries Playwright (estado flaky) y `--fail-on-flaky-tests` opcional.

## 3. Verificación

- [x] 3.1 `openspec validate ci-flaky-policy-update --strict`.
- [x] 3.2 Revisar que el main spec resultante no rompe los tests existentes de flaky.
