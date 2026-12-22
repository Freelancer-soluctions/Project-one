# Tasks - ci-stage8-performance-verdict

## 1. Script

- [x] 1.1 Crear `scripts/ci/perf-verdict.mjs` (CLI: `--summary`, `--thresholds`, `--baseline`, `--mode`).
- [x] 1.2 Implementar lectura de summary.json + thresholds + baseline.json.
- [x] 1.3 Implementar secciones: load, spike, unexpected-429, Lighthouse*, autoscaling* → PASS|FAIL|WARN-ONLY|N/A.
- [x] 1.4 Implementar fail-closed: corrida abortada o sin summary → FAIL.
- [x] 1.5 Implementar modo warn-only (≤3 corridas).
- [x] 1.6 Emitir perf-verdict.json.

## 2. Run record

- [x] 2.1 Definir esquema de perf-run-record.json.
- [x] 2.2 Generar run record por corrida (incl. soak/stress): tipo, digest, commit, línea de versión, entorno, runner, fecha, veredicto, SHA-256 de cada archivo, SHA-256 de baseline.json.

## 3. Spike

- [x] 3.1 Etiquetar escenarios del spike por fase (base/burst/recovery).
- [x] 3.2 Comparación post-run (banda base ±10%) en perf-verdict.mjs.

## 4. CPU generador

- [x] 4.1 Muestreo pidstat en segundo plano (o proxy dropped_iterations), registrado en el run record.

## 5. baseline.json + CODEOWNERS

- [x] 5.1 Versionar baseline.json en el repo.
- [x] 5.2 Añadir entrada en .github/CODEOWNERS (al final, last-match-wins).

## 6. k6-action

- [x] 6.1 Migrar grafana/k6-action@v0.3.1 → grafana/setup-k6-action + grafana/run-k6-action.

## 7. Verificación

- [x] 7.1 Pruebas unitarias de perf-verdict.mjs.
- [x] 7.2 Smoke test: summary válido → PASS; summary ausente → FAIL.
- [x] 7.3 openspec validate ci-stage8-performance-verdict --strict.
