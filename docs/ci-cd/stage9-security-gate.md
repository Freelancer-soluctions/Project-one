# Stage 9 — Security Gate (DAST + Prowler)

Change `cd-stage9-security-gate`. **Bloqueante**. Consume los artifacts de
Stage 7 SECURITY y emite un veredicto fail-closed por severidad.

## 1. Regla

- Descarga el artifact DAST (`evidence-security-dast-active-scan-<run_id>`,
  `zap-af-report.json`) y el artifact Prowler
  (`evidence-security-cloud-posture-prowler-*`, CSV).
- Cuenta hallazgos `critical` y `high` de cada fuente.
- Threshold configurable, default **0 critical / 0 high**:
  - `vars.STAGE9_SECURITY_MAX_CRITICAL` (`--max-critical`)
  - `vars.STAGE9_SECURITY_MAX_HIGH` (`--max-high`)
- FAIL (fail-closed) si:
  - falta el artifact DAST (`zap-af-report.json` ausente o inválido);
  - falta el artifact Prowler (CSV ausente, vacío, sin columnas
    `SEVERITY`/`STATUS` o inválido);
  - el threshold es inválido (no entero >= 0);
  - los hallazgos `critical` o `high` superan su threshold.

## 2. Script

`scripts/ci/stage9-security-gate.mjs` (solo Node):

- `--dast-dir` (default `stage9-evidence/dast`), busca
  `zap-af-report.json` recursivamente.
- `--prowler-dir` (default `stage9-evidence/prowler`), busca `*.csv`
  recursivamente. Solo cuentan filas `STATUS=FAIL` por `SEVERITY`.
- `--max-critical`, `--max-high`, `--out`
  (default `stage9-reports/security-gate.json`).
- Reporte JSON (`kind: stage9-security-gate`) con `verdict`, `thresholds`,
  `dast` (conteos, findings, `present`), `prowler` (archivos, conteos,
  findings, `present`) y `errors`.
- Exit 0 PASS, 1 FAIL.

## 3. Workflow

Job `cd-stage9-security-gate` en `.github/workflows/deploy.yml`:

- `needs: [security-dast-active-scan]`, `if: always()`,
  `timeout-minutes: 5`, `permissions: contents: read, actions: read`.
- Descarga DAST del run actual y Prowler del run actual (o de
  `vars.STAGE9_PROWLER_RUN_ID` si está definido, p. ej. el run de
  `scheduled-security.yml`). Cada descarga tiene `continue-on-error: true`
  para que el script emita el FAIL fail-closed.
- Ejecuta el script con los thresholds de `vars`.
- Sube `evidence-stage9-security-gate-<run_id>` (`if: always()`, retención
  90 d).
- Registrado en `stage9-security.needs`.

## 4. Pruebas

`scripts/ci/stage9-security-gate.test.mjs`: DAST/Prowler ausentes → FAIL;
severidad sobre threshold → FAIL; threshold configurable permite el paso;
CSV Prowler solo cuenta `FAIL`; JSON inválido y CSV sin columnas → FAIL;
threshold inválido → FAIL; CLI PASS/FAIL (exit 0/1); wiring del job y del
agregador `stage9-security`.

## 5. Notas

- Prowler se ejecuta en `scheduled-security.yml` (otro run). Sin
  `vars.STAGE9_PROWLER_RUN_ID` ni artifact en el run de deploy, el gate
  falla cerrado por diseño.
- El DAST se salta si falta `vars.AWS_PENTEST_APPROVAL_REF`; en ese caso
  tampoco existe el artifact y el gate falla cerrado.
