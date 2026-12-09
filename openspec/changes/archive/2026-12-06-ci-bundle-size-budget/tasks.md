# Tasks

## 1. Verificar implementación existente

- [x] 1.1 Verificar que el job `frontend-budgets` cumple estándares: SHA-pinned actions, timeout-minutes, permissions
      mínimas, path-scoped (`client == 'true' && pull_request`), wired al agregador `prebuild-quality-complete`.
      Verificado: `actions/checkout@fbc6…` + `actions/upload-artifact@cf43…`, `timeout-minutes: 15`,
      `permissions: contents: read`, `if: needs.repo-discovery.outputs.client == 'true' && github.event_name ==
    'pull_request'`, y `frontend-budgets` en `prebuild-quality-complete.needs` (línea 4128)
- [x] 1.2 Verificar que `.size-limit.json` tiene 3 budgets calibrados (240 kB entry, 200 kB `Notes`, 700 kB total JS) y
      que `npm run size` pasa localmente. Verificado: exit 0 → 218.84 kB / 240 kB, 166.65 kB / 200 kB,
      648.15 kB / 700 kB (gzip)
- [x] 1.3 Verificar que `.lighthouserc.json` tiene 3 assertions (LCP ≤ 2500, TBT ≤ 200, `total-byte-weight` ≤ 230 400) y
      que `npm run lighthouse` pasa localmente. Verificado: exit 0, 1 run, assertions en verde, reporte en
      `apps/client/reports/lighthouse`
- [x] 1.4 Verificar que `budget.json` existe en `apps/client/` con budget `total: 225` (KB) y que `budgetsPath` en
      `.lighthouserc.json` resuelve a `./budget.json`. Verificado

## 2. Documentar estado y pendientes

- [x] 2.1 Documentar el estado real del binding en el ruleset 21227644. **La premisa original ("binding pendiente")
      fue invertida y luego corregida de nuevo:** la verificación por API (2026-12-06) demostró que NI `CI Complete`
      NI `Prebuild Quality Complete` son required checks del ruleset 21227644. Los required checks actuales son solo 3:
      `Governance: PR Body Lint`, `Prebuild Governance Complete`, `Prebuild Security Complete`. Branch protection
      clásica de `main` tiene `required_status_checks` vacío. Por tanto, el gate de `frontend-budgets` NO bloquea el
      merge hoy. Acción pendiente (manual, owner, out-of-repo): bindear `CI Complete` al ruleset 21227644. Documentado
      en `design.md` (D1/D2, V1) y en `docs/ci-cd/ci-cd-pipeline-empresarial.md` §23.5
- [x] 2.2 Documentar mejora opcional: añadir `--json` output de size-limit para trend tracking (fase 2). Documentado en
      `design.md` D3/V5 como no implementado: no hay consumidor de la serie temporal
- [x] 2.3 Documentar mejora opcional: aumentar `numberOfRuns` de 1 a 3 después de recolectar datos de flakiness.
      Documentado en `design.md` D3/V5: no hay runs rojos por ruido registrados que lo justifiquen todavía

## 3. Actualizar documentación

- [x] 3.1 Actualizar `docs/ci-cd/ci-cd-pipeline-empresarial.md`: añadida la fila **QUALITY → Bundle Size Budget
      (size-limit)** en la tabla §23.5 ("Implicación para project-one") con fase Build (quality), CI (PR) y estado
      ⚠ (job implementado y wired, binding pendiente manual del owner). Añadida nota "Bundle Size Budget — estado
      verificado" con la cadena de agregadores, la evidencia local y el estado real del ruleset (binding pendiente).
      La caja ASCII de QUALITY (build-time) ya marcaba size-limit como BLOQUEANTE: no requería cambio
- [x] 3.2 Actualizar `docs/CONTEXT-CICD.md` si se añade nueva información sobre el job. **Sin cambios de contenido:**
      §3.2 contiene una contradicción interna (L201 afirma "`CI Complete` — único required check" vs L206/L899/L1141
      que coinciden con la API real: 3 required checks, `CI Complete` advisory). Se registra como deuda documental a
      resolver en un change CI/CD posterior; una sección nueva duplicaría información y la tabla de jobs de §3.3 tiene
      inconsistencias preexistentes (`ci-complete` figura "no bound") fuera de este scope

## 4. Verificación final

- [x] 4.1 Ejecutar `openspec validate ci-bundle-size-budget --strict` y verificar que pasa (verificado: válido, skip_specs)
- [x] 4.2 Verificar con evidencia: `npm run size` y `npm run lighthouse` locales con exit code 0 confirmado, y el gate
      fallando (exit 1) al exceder un budget con config temporal de 1 kB ("Package size limit has exceeded by
      217.84 kB"). El config temporal se eliminó tras el test
- [x] 4.3 Verificar por API el estado del ruleset 21227644: required checks = `Governance: PR Body Lint`,
      `Prebuild Governance Complete`, `Prebuild Security Complete`. Ni `CI Complete` ni `Prebuild Quality Complete`
      son required. Branch protection clásica de `main`: `required_status_checks` vacío. Evidencia registrada en
      `design.md` (Verification evidence) y en esta task.

## 5. Cierre

- [x] 5.1 Corregir el comentario obsoleto del job en `ci.yml` ("el último paso pendiente es marcarlo como required
      status check"), que contradecía §3.2. Solo comentario: `if`, `needs`, `steps` y `permissions` intactos. El
      comentario ahora documenta la cadena real y el estado pendiente del binding (acción manual del owner)
- [x] 5.2 Re-verificar el archivo tocado con markdownlint, vale y prettier (los tres gates de documentación)
