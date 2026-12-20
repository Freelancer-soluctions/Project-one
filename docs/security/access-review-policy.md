# Access Review Policy (Stage 11)

Change `cd-stage11-access-review`. Estado: **BLOCKING** (higiene de accesos),
gobierno. No es gate de merge: el veredicto se aplica con la checklist de
release-readiness y el gate manual; queda fuera de `stage11-monitoring` /
`stage11-complete` (ver cohorte de agregadores).

## 1. Alcance (task 1.1)

Toda revisión cubre estas seis categorías (registradas en
`config/access-review.inventory.json` campo `scope`):

1. **Approvers** — revisores requeridos del environment de producción
   (Stage 9, `deploy-production`).
2. **Ruleset bypass** — actores y apps en la lista de bypass del ruleset
   `Main Branch Protection`.
3. **Environment reviewers** — revisores requeridos de los environments
   `staging` y `deploy-production`.
4. **OIDC roles** — roles cloud asumidos con tokens OIDC de GitHub (deploy,
   IaC apply, lectura de evidencia).
5. **Service accounts** — identidades máquina (bots, apps, tokens) con acceso
   al repositorio o a la nube.
6. **Emergency accounts** — cuentas break-glass de uso solo en incidentes,
   con acceso registrado y rotación posterior.

Cada cuenta o rol tiene `owner`, `purpose`, `permissions` y `tier`
(`privileged` o `standard`).

## 2. Frecuencia (task 1.3)

- **Privileged**: trimestral, máximo **90 días**.
- **Standard**: anual, máximo **365 días**.
- Base: SOC 2 no prescribe una cadencia universal; ISO 27001:2022 pide
  privilegiado ≥ 6 meses (fuente secundaria). La cadencia interna es la de
  esta política.

## 3. Evidencia (task 1.4)

Cada revisión deja evidencia **fechada** en `reviews` del inventario:
`id`, `completedAt` (ISO-8601), `environment` (`staging` o `production`),
`reviewer`, `covers` (`privileged`/`standard`) y `changesApplied` (lista de
cambios aplicados; puede decir "No changes applied"). El informe generado por
el script incluye fecha, entorno y errores.

Primera revisión: `AR-2026-12` (producción, 2026-12-20) y
`AR-2026-12-staging` (staging, 2026-12-18).

## 4. Validación

`scripts/ci/access-review-check.mjs`:

- `--inventory` (default `config/access-review.inventory.json`), `--now`
  (ISO), `--environment` (`all` default, `staging`, `production`), `--out`
  (default `access-review/access-review-report.json`; también escribe `.md`).
- Comprueba: alcance completo (6 categorías), inventario con
  owner/purpose/permissions/tier, política (`privilegedMaxDays <= 90`,
  `standardMaxDays <= 365`), evidencia fechada y no futura, frecuencia por
  tier, y revisión completada en el entorno pedido (`--environment staging`
  para la task 2.3).
- Salida JSON: `kind: stage11-access-review`, `verdict`
  (`PASS|FAIL`), `checks` (`scope`, `inventory`, `policy`, `evidence`,
  `frequency`, `environment`), `inventoryCounts`, `reviews`, `errors`.
- Exit: 0 `PASS`; 1 `FAIL`; 2 error de uso, lectura o escritura.

## 5. Pruebas

`scripts/ci/access-review-check.test.mjs`: inventario real PASS en staging y
producción; alcance incompleto; inventario sin owner/purpose/permissions;
service accounts/OIDC roles vacíos; política por encima de 90/365 días;
revisión vencida por tier; evidencia sin fecha/reviewer/cambios; revisión
futura; entorno desconocido; entorno sin revisión; CLI PASS/FAIL y errores de
uso; wiring del doc de pipeline (`§23.3`).
