# Stage 7 — Accessibility Audit (axe-core, roles completos, datos reales)

Cubre el change `ci-stage7-a11y-audit`. Stage 7 es el **único dueño** de la auditoría de accesibilidad
post-deploy; Stage 4 mantiene su gate por PR sobre `client-dist` con datos de prueba
(`docs/quality/a11y-gate.md`) y su baseline-ratchet se reutiliza, no se duplica.

## 1. Job y alcance

- **Job**: `quality-a11y-audit` en `.github/workflows/deploy.yml` (Stage 7), con
  `needs: [stage7-testing-complete]`, timeout 20 min, `permissions: contents: read`.
- **Un solo job**: recorre roles y páginas dentro del mismo job (sin matriz), para evitar el redondeo
  al minuto por job y la repetición de setup/navegadores.
- **Config Playwright**: `e2e/playwright.stage7-a11y.config.js` (`testDir: ./a11y`, corre solo contra
  `STAGING_URL`, sin `webServer` local).
- **Roles**: `admin` (C01), `user` (C02) y `manager` (C03), con cuentas reales de staging:
  - `admin`: `E2E_ADMIN_EMAIL/PASSWORD` (override `A11Y_ADMIN_EMAIL/PASSWORD`).
  - `user`: `E2E_SECURITY_USER_B_EMAIL/PASSWORD` (reutiliza la cuenta C02 de API security; override
    `A11Y_USER_EMAIL/PASSWORD`).
  - `manager`: `E2E_MANAGER_EMAIL/PASSWORD` (override `A11Y_MANAGER_EMAIL/PASSWORD`).
  - Fail-closed: el job falla antes de Playwright si falta `STAGING_URL`, `PROD_URL` coincide con
    staging o falta cualquier credencial de rol.
- **Páginas clave**:
  - Anónimo: `/signIn`, `/signUp`.
  - Autenticado (cada rol): `/home`, `/home/users`, `/home/sales`, `/home/products`, `/home/clients`.
- **Datos reales**: los tests hacen login contra staging y auditan el entorno desplegado; no usan
  `client-dist` ni datos de prueba.

## 2. Piso bloqueante, advisory y baseline-ratchet

| Ámbito                  | Tags / criterios                                                     | Política                                                                                             |
| ----------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Piso bloqueante         | WCAG 2.1 AA: `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`              | Falla si aparece una violación **nueva** (`critical`/`serious` ≥1; `moderate` >5) contra el baseline |
| Advisory WCAG 2.2       | `wcag22aa` (incluye `target-size`, deshabilitada por defecto en axe) | Se reporta en `advisory/` y se adjunta con `testInfo.attach`; **no bloquea**                         |
| Checklist manual 2.2 AA | 2.4.11, 2.5.7, 3.2.6, 3.3.7, 3.3.8                                   | Se reporta como advisory (revisión manual); **no bloquea**                                           |

- **Baseline-ratchet reutilizado**: `scripts/ci/a11y-baseline.mjs` con el **mismo** baseline
  `e2e/a11y-baseline.json` de Stage 4 y las huellas `url::regla::selector`. Los reportes bloqueantes
  se escriben en `e2e/a11y-reports/stage7/violations/`; el paso
  `node scripts/ci/a11y-baseline.mjs --reports-dir=e2e/a11y-reports/stage7/violations --baseline=e2e/a11y-baseline.json`
  emite el veredicto fail-closed (sin reportes o violación nueva → exit 1).
- **Sin exclusiones ni desactivación de reglas**: los scripts de la auditoría no usan `exclude()` ni
  `disableRules()`; el baseline solo tolera huellas conocidas y no oculta violaciones nuevas.
- **Cada violación tolerada**: la entrada del baseline documenta `rule`, `impact`, `url` y
  `fingerprint`; el responsable y la fecha límite de cada excepción se revisan en el PR del baseline
  (política de `ci-a11y-gate`). La graduación (baseline vacío y 0 críticas/serious en ≥5 runs)
  elimina el ratchet.
- **Advisory separado**: los reportes `wcag22aa` y el checklist manual se escriben en
  `e2e/a11y-reports/stage7/advisory/` y `manual-checklist-2.2-aa.json`; no entran al baseline ni al
  veredicto.

## 3. Marco legal y endurecimiento

- **Hoy**: EN 301 549 V3.2.1 (WCAG 2.1 AA). Colombia: Res. MinTIC 1519/2020 (WCAG 2.1, entidades
  públicas y sujetos obligados).
- **EN 301 549 V4.1.1 (WCAG 2.2)**: publicada el 2-sep-2026, aún **no citada**; objetivo de citación
  22-ene-2027. Hasta entonces WCAG 2.2 es advisory.
- **Endurecer**: si un cliente es ente público o está en la UE, pasar `wcag22aa` al piso bloqueante y
  exigir el checklist manual completado. Accessibility Insights for Web cubre WCAG 2.1 AA; el
  checklist 2.2 es propio.

## 4. Evidencia y agregadores

- **Evidencia**: artifact `evidence-quality-a11y-audit-<run_id>` con
  `e2e/a11y-reports/stage7/` (reportes JSON de violaciones bloqueantes, advisory, checklist manual,
  JSON de Playwright, JUnit `junit-a11y-audit.xml` y summary del ratchet), `if: always()`, retención
  30 días. Los resultados también se adjuntan con `testInfo.attach` por página.
- **Agregador `stage7-quality-complete`**: estricto (sin skips autorizados), modo `stage7-quality` en
  `scripts/ci/stage-aggregator-verdict.mjs`, `needs: [quality-a11y-audit]`. `quality-visual-regression`
  se añade a sus `needs` cuando se implemente el change `ci-stage7-visual-regression` (aún no existe
  en `deploy.yml`; añadirlo ahora invalidaría el workflow).
- `stage7-complete` incluye `stage7-quality-complete` (además de testing, acceptance y security).
- **Pruebas**: `scripts/ci/a11y-stage7-audit.test.mjs` (`npm run test:scripts`).

## 5. Límites

- axe-core detecta automáticamente ~57% de los problemas WCAG (Deque); el checklist manual 2.2 y la
  revisión de navegación/foco siguen siendo obligatorios.
- La ejecución real contra staging no forma parte de este entorno (sin `STAGING_URL` ni cuentas de
  los tres roles); la verificación es estática (tests de scripts + `actionlint`).
