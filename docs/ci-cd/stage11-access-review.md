# Stage 11 — Periodic Access Review

Change `cd-stage11-access-review`. **BLOCKING** (higiene de accesos), gobierno.
No tiene gate de merge ni job en el workflow: se valida con la checklist de
release-readiness y el gate manual. Queda fuera de `stage11-monitoring` /
`stage11-complete` (cohorte de agregadores: post-CD / governance). Ver
`docs/security/access-review-policy.md`.

## 1. Reglas

- **Alcance** (task 1.1): approvers (Stage 9), ruleset bypass, environment
  reviewers, OIDC roles, service accounts y cuentas de emergencia.
- **Inventario** (task 1.2): service accounts, OIDC roles y cuentas de
  emergencia con `owner`, `purpose`, `permissions` y `tier` en
  `config/access-review.inventory.json`.
- **Frecuencia** (task 1.3): política en el inventario — privilegiado
  trimestral (máximo 90 días), estándar anual (máximo 365 días). SOC 2 no
  fija cadencia universal; ISO 27001:2022 privilegiado ≥ 6 meses (fuente
  secundaria).
- **Evidencia** (task 1.4): cada revisión con `completedAt`, `environment`,
  `reviewer`, `covers` y `changesApplied`. Primera revisión: `AR-2026-12`
  (producción, 2026-12-20) y `AR-2026-12-staging` (staging, 2026-12-18).

## 2. Script

`scripts/ci/access-review-check.mjs`:

- `--inventory` (default `config/access-review.inventory.json`), `--now`
  (ISO), `--environment` (`all` default, `staging`, `production`), `--out`
  (default `access-review/access-review-report.json`; escribe también `.md`).
- Valida alcance (6 categorías), inventario (owner/purpose/permissions/tier),
  política (`privilegedMaxDays <= 90`, `standardMaxDays <= 365`), evidencia
  fechada y no futura, frecuencia por tier y revisión completada en el
  entorno pedido.
- Salida JSON: `kind: stage11-access-review`, `verdict` (`PASS|FAIL`),
  `checks` (`scope`, `inventory`, `policy`, `evidence`, `frequency`,
  `environment`), `inventoryCounts`, `reviews`, `errors`.
- Exit: 0 `PASS`; 1 `FAIL`; 2 uso, lectura o escritura.

Funciones exportadas: `evaluateAccessReview`, constantes `REPORT_KIND`,
`DEFAULT_INVENTORY_PATH`, `DEFAULT_OUT_PATH`, `REQUIRED_SCOPE_CATEGORIES`,
`REQUIRED_INVENTORY_SECTIONS`, `MAX_DAYS`, `REVIEW_ENVIRONMENTS`.

## 3. Staging (task 2.3)

`node scripts/ci/access-review-check.mjs --environment staging` valida que
exista una revisión fechada y completada en staging (`AR-2026-12-staging`).
El script no consulta GitHub ni la nube en vivo; la evidencia se mantiene en
el inventario versionado.

## 4. Pruebas

`scripts/ci/access-review-check.test.mjs`: inventario real pasa (producción y
staging); falta de categoría de alcance; entradas sin owner/purpose/permisos o
tier inválido; secciones vacías; política > 90/365 días; revisión vencida por
tier; límite exacto; evidencia sin fecha/reviewer/entorno/covers/cambios;
revisión futura; entorno desconocido o sin revisión; CLI PASS/FAIL/errores;
doc de política y pipeline `§23.3` marcado `(exists)`.
