## Contexto

Convención y estándar de producción de evidencia (JUnit + traces/capturas) como artifact en Stage 4, consumido por
Stage 9 (Compliance evidence archive). Transversal a todos los jobs de test del Stage 4.

## Decisiones

### D1 — Convención publicada primero (doc-only)

- Publicar naming/retención/contenido mínimo como docs antes de implementar los jobs.

### D2 — Retención diferenciada (corregida)

- Debugging ≤400 días en artifacts de GitHub; compliance 7 años vía export a almacén inmutable externo (S3 Object Lock /
  OCI registry). No `retention-days: 2555` en GH.

### D3 — `if: always()`

- Subir evidencia incluso en fallo.

### D4 — Contenido mínimo por tipo de job

- JUnit para tests, PNGs para visual, JSON de violaciones para a11y, JUnit para Schemathesis.

### D5 — Alineación con `ci-build-scan-evidence`

- Compartir la misma convención para no crear dos estándares.

### D6 — Consumo en Stage 9 (condicionado)

- Bloqueado hasta que Stage 9 exista o se defina un contrato/interface documentado.

## Threat model (N/A — documentación CI)

- Tampering: mitigado por retención ≤400 días + export externo (7 años) para inmutabilidad.
- Acceso no autorizado: mitigado por permisos mínimos (`contents: read`) y `if: always()` (no expone secretos).
- Retención gaps: export externo (S3 Object Lock / OCI registry) es responsabilidad de infra/Stage 9; tracked como tarea pendiente.
- `if-no-files-found: warn` permite artifact vacío; considerar `error` para evidencia requerida.

## Migración / Rollback

- Sin cambios de app. Rollback = revertir el commit. Almacén externo es infra fuera de este change.
