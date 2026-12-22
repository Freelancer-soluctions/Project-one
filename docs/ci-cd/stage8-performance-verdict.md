# Stage 8 — Performance Verdict (post-proceso determinista)

> **Consumidor downstream (Stage 10 DEPLOY box):** los umbrales de este baseline
> alimentan el análisis canary de Argo Rollouts (Prometheus) del DEPLOY box
> (§14.9 del pipeline empresarial). Toda `successCondition` exige `len(result) > 0`.

Change `ci-stage8-performance-verdict`. **Bloqueante**. El veredicto de
performance se calcula fuera de k6 (los thresholds de k6 son expresiones
estáticas y no comparan fases ni contra `baseline.json`).

## 1. Script

`scripts/ci/perf-verdict.mjs` (solo Node; reutiliza `evaluateLoadGate`,
`evaluateSpike` y `buildRunRecord`):

- Entradas: `--summary <summary.json>` (obligatoria), `--thresholds` (JSON o
  archivo; fallback `baseline.thresholds`), `--baseline <baseline.json>`
  (default versionado `e2e/performance/baseline.json`), `--spike-summary`,
  `--lighthouse-verdict`, `--autoscaling-verdict`, `--mode
auto|warn-only|blocking` (default `auto`), `--prior-runs` (default 0),
  `--k6-cpu-pct`, `--rate-limit-active`, `--out <perf-verdict.json>`,
  `--run-record <perf-run-record.json>`, `--type`, `--digest`, `--commit`,
  `--version-line`, `--environment`, `--runner`, `--date`, `--files`.
- `--out` emite `perf-verdict.json` (`kind: stage8-perf-verdict`).
- Secciones: `load`, `spike`, `unexpected429`, `lighthouse`, `autoscaling` →
  `PASS | FAIL | WARN-ONLY | N/A`.
  - `load`: p95, error rate, `dropped_iterations` y 429 contra thresholds /
    baseline. `dropped_iterations > 0` (corrida INVÁLIDA) → `FAIL` fail-closed.
  - `unexpected429`: `http_429` con rate-limit inactivo, o
    `rate_limit_unexpected_429` / `rate_limit_unexpected_503` con rate-limit
    activo → `FAIL`.
  - `spike`: fases `base`/`burst`/`recovery`, comparación post-run `recovery`
    dentro de `base ±10%` (p95 y error rate).
  - `lighthouse`: consume `lighthouse-verdict.json` (`PASS | FAIL | WARN-ONLY`);
    ausente → `N/A`.
  - `autoscaling`: consume `autoscaling-validation.json`; ausente → `N/A`.
- **Warn-only ≤3 corridas**: `--mode warn-only` o `--mode auto` con
  `--prior-runs < 3` convierte fallos (load/spike/lighthouse/autoscaling) en
  `WARN-ONLY` (exit 0). `--mode blocking` fuerza bloqueo.
- **Fail-closed**: `summary.json` ausente/inválido o corrida abortada → `FAIL`
  (exit 1), incluso en warn-only.
- Exit: 0 PASS/WARN-ONLY, 1 FAIL bloqueante, 2 error de uso.

## 2. Run record

`perf-run-record.json` (`kind: perf-run-record`, uno por corrida, incluido
soak/stress) contiene: `type`, `digest`, `commit`, `versionLine`,
`environment`, `runner`, `date`, `verdict`, `files` (SHA-256 por archivo),
`baselineSha256`, `cpu` (`generatorCpuPct` y `droppedIterations` como proxy de
validez) y `perfVerdict` (veredicto y estado por sección). Lo consume Stage 9
(`cd-stage9-performance-verification`).

## 3. Spike

`e2e/performance/spike-test.js` etiqueta los escenarios por fase
(`base`/`burst`/`recovery`) y `scripts/ci/spike-verdict.mjs` calcula la
comparación post-run con banda `±10%` (`DEFAULT_BAND_PCT = 10`). `perf-verdict`
integra ese veredicto en la sección `spike`.

## 4. CPU del generador

El job de load (`deploy.yml`) muestrea CPU del proceso k6 en segundo plano
(`ps -p … -o %cpu=` cada 5 s → `k6-cpu-pct.txt`) y `perf-verdict` lo registra
en el run record (`cpu.generatorCpuPct`). `dropped_iterations` queda como proxy
de validez (`cpu.droppedIterations`).

## 5. baseline.json + CODEOWNERS

`e2e/performance/baseline.json` está versionado en el repo (`kind:
stage8-performance-baseline`, thresholds p95 500 ms / error rate 0.05). Se
añadió una entrada al final de `.github/CODEOWNERS`:
`/e2e/performance/baseline.json @Freelancer-soluctions/devops-team`
(last-match-wins) para que cualquier cambio del baseline pase por PR con review
de devops.

## 6. k6-action

No se usa `grafana/k6-action` (archivado) en ningún workflow: los jobs de
Stage 8 instalan k6 con `mise install --locked "aqua:grafana/k6@2.4.0"` y
ejecutan `mise exec -- k6 run`. Se actualizaron los ejemplos del pipeline
(`docs/ci-cd/ci-cd-pipeline-empresarial.md`) que aún citaban
`grafana/k6-action@v0.3.1`.

## 7. Pruebas

`scripts/ci/perf-verdict.test.mjs`: todas las secciones PASS, baseline como
fallback de thresholds, secciones opcionales N/A, fail-closed por summary
ausente/abortado, `dropped_iterations > 0` → FAIL, 429 inesperados
(activo/inactivo), spike ±10% post-run, Lighthouse/autoscaling, ratchet
warn-only ≤3 corridas y modo explícito, run record con SHA-256 de archivos y
`baselineSha256`, CLI PASS/FAIL, `baseline.json` versionado + CODEOWNERS,
migración k6-action (mise locked) y fases del spike etiquetadas.
