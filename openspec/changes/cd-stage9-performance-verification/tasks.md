# Tasks - cd-stage9-performance-verification

## 1. Script

- [ ] 1.1 Crear `scripts/ci/stage9-performance-verification.mjs`.
- [ ] 1.2 Implementar descarga por artifact ID (run-id + token actions:read) con fallback CLI.
- [ ] 1.3 Implementar verificación de integridad (SHA-256 vs run record).
- [ ] 1.4 Implementar fail-closed por artifact/run expirado (disponibilidad).
- [ ] 1.5 Implementar enlace exacto (digest + commit vs candidato).
- [ ] 1.6 Implementar verificación de soak reciente (última corrida exitosa, token actions:read).
- [ ] 1.7 Implementar verificación de baseline no aflojado vs main.
- [ ] 1.8 Implementar verificación del veredicto (perf-verdict.json: load/spike/429 → FAIL).
- [ ] 1.9 Emitir veredicto PASS/FAIL + referencia al record.

## 2. Tests

- [ ] 2.1 Unit tests: hash OK → pass; hash distinto → fail; archivo ausente → fail.
- [ ] 2.2 Unit tests: artifact expirado → fail (fail-closed).
- [ ] 2.3 Unit tests: digest/commit distinto → fail.
- [ ] 2.4 Unit tests: soak vencido → fail.
- [ ] 2.5 Unit tests: baseline aflojado → fail.
- [ ] 2.6 Unit tests: perf verdict FAIL → fail.

## 3. Workflow

- [ ] 3.1 Añadir job `cd-stage9-performance-verification` en `.github/workflows/deploy.yml` (Stage 9 PERFORMANCE).
- [ ] 3.2 Enganchar al agregador `stage9-performance`.
- [ ] 3.3 Verificar con `actionlint`.

## 4. Verificación

- [ ] 4.1 Smoke test del script con record válido → PASS.
- [ ] 4.2 Smoke test con record manipulado → FAIL.
- [ ] 4.3 `openspec validate cd-stage9-performance-verification --strict`.
- [ ] 4.4 Actualizar `docs/traceability/cd-stage9-performance-verification.md`.

## 5. Documentación

- [ ] 5.1 Confirmar caja PERFORMANCE de Stage 9 en §23.3 (ya actualizada).
- [ ] 5.2 Actualizar §71.3 (mapeo OpenSpec) con el nuevo change.
