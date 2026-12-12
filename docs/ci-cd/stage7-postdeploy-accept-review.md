# Revisión Stage 7 — POST-DEPLOY — ACCEPT (con fuentes de internet)

> **Fecha de revisión:** diciembre 2026
> **Fuente revisada:** `docs/ci-cd/ci-cd-pipeline-empresarial.md` — bloque ASCII "STAGE 7: POST-DEPLOY — ACCEPT (app desplegada corriendo)" (líneas ~3868–3912)
> **Contexto:** Stage 6 (DEPLOY) ya ajustado. Esta revisión verifica herramientas, costos, solapamientos y viabilidad en plan gratuito.

---

## 1. Resumen ejecutivo

- Stage 7 tiene 4 sub-cajas (TESTING, SECURITY, QUALITY, GOVERNANCE) que corren sobre la app desplegada en staging.
- **Hallazgo principal #1 (CRITICAL):** "Todos PARALELOS" es inseguro. DAST activo (OWASP ZAP active scan) muta datos y carga el entorno; ejecutarlo en paralelo con E2E regression, Lighthouse y synthetic monitoring sobre la misma instancia de staging provoca flakiness y datos corruptos. Requiere secuenciación o entornos aislados.
- **Hallazgo principal #2 (HIGH):** Accesibilidad inconsistente entre sub-cajas: TESTING dice "WCAG 2.2 nuevos", QUALITY dice "WCAG 2.1 AA". Decisión: unificar a **WCAG 2.2 Level AA como build target** (superset de 2.1 AA), reportando contra WCAG 2.1 AA donde la ley lo exija (ADA Title II, EAA vía EN 301 549 v3.2.1). axe-core 4.13.0 solo automatiza 1 regla WCAG 2.2 (`target-size`), deshabilitada por defecto — el resto es manual.
- **Hallazgo principal #3 (HIGH):** Varias herramientas de SECURITY no tienen plan gratuito viable para staging comercial: Nessus Essentials (non-commercial, 5 IPs, 30 días), Prisma Cloud/Wiz (enterprise, sin free tier), Burp Suite DAST (enterprise). 42Crunch no tiene free tier permanente (solo 14 días) y su integración CI/CD es solo Enterprise.
- **Hallazgo principal #4 (MEDIUM):** Synthetic Monitoring (Checkly/Datadog Synthetics) en Stage 7 se solapa conceptualmente con Stage 11 (MONITOR & CLEANUP), pero los roles difieren: Stage 7 = gate one-time post-deploy; Stage 11 = monitoreo continuo en producción. Clarificar la distinción.
- **Hallazgo principal #5 (MEDIUM):** Memory Leak Detection (clinic.js) no es un gate de CI; añade 15–20% de overhead de CPU. Mover a nightly/soak (Stage 8) o marcar advisory.

---

## 2. Verificación por sub-caja

### 2.1 TESTING

| Item                                                                                       | Verificación                                                                                                                                                                                                      | Estado                       |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Full E2E Regression (Playwright/Cypress) — Fowler "2nd line"                               | Playwright es OSS/free. La regresión completa post-deploy es el patrón recomendado (Fowler: "2nd line"). Distinto del E2E efímero de Stage 4 (critical journeys).                                                 | ✅ Viable                    |
| Smoke Suite critical journeys (Playwright/Checkly)                                         | Distinto del Deployment Smoke Test de Stage 6 (health/digest/migraciones). Aquí son flujos de usuario críticos. Playwright free. Checkly Hobby free (1k browser runs/mes).                                        | ✅ Viable                    |
| Synthetic Monitoring scripts (Checkly/Datadog Synthetics)                                  | Checkly Hobby free (10 monitors, 1k browser runs, 10k API runs/mes). Datadog Synthetics sin free tier permanente (solo 14-day trial); $5/10k API runs, $12/1k browser runs. Solapamiento con Stage 11 (ver §3.4). | ⚠️ Parcial (Datadog de pago) |
| UAT / Acceptance validation (manual + automated)                                           | Manual (sin costo) + automated (Playwright). Viable.                                                                                                                                                              | ✅ Viable                    |
| Accesibilidad manual + WCAG 2.2 nuevos (axe cubre 1 regla auto, deshabilitada por defecto) | axe-core 4.13.0: 1 regla WCAG 2.2 (`target-size`), deshabilitada por defecto. 36 de 55 criterios AA no tienen regla automatizada. Manual obligatorio. Inconsistente con QUALITY (WCAG 2.1 AA).                    | ⚠️ Inconsistente             |
| Memory Leak Detection (clinic.js / heap snapshots)                                         | clinic.js es diagnóstico local, +15–20% CPU overhead. No diseñado como gate de CI. Heap snapshots con `v8.writeHeapSnapshot()` viables en job dedicado bajo carga controlada.                                     | ⚠️ Advisory, no gate         |

**Correcciones sugeridas (TESTING):**

- Marcar Memory Leak Detection como **advisory/non-blocking** o mover a Stage 8 (Soak/Stress) / nightly.
- Unificar accesibilidad a "WCAG 2.2 Level AA (build target)" (ver §3.3).
- Clarificar que Synthetic Monitoring en Stage 7 = ejecución one-time como gate; activación continua en Stage 11.

### 2.2 SECURITY

| Item                                                            | Verificación                                                                                                                                                                                                                                                           | Estado                                                    |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| DAST Active Scan auth-aware (OWASP ZAP/Burp/Nuclei)             | ZAP: free/OSS (Apache 2.0), active scan real. Burp Suite Community: sin scanner (solo proxy/Repeater); Burp Pro $499/yr, DAST enterprise. Nuclei: free/OSS CLI; ProjectDiscovery Neo free tier limited.                                                                | ✅ ZAP/Nuclei free; Burp de pago                          |
| API Security Testing BOLA/rate-limit (42Crunch, identity tests) | 42Crunch: sin free tier permanente (solo 14-day trial). Individual $9/mo (1k tokens). CI/CD integration solo Enterprise (custom). Identity tests (BOLA/BFLA) son Scan v2 only, requieren config manual (source/target credentials). Rate-limit coverage no verificada. | ❌ No viable gratuito                                     |
| Infrastructure Vuln Scan (Nessus/Trivy infra/AWS Inspector)     | Nessus Essentials: non-commercial, 5 IPs, 30-day license, sin reportes/exports. Professional $4,790/yr. Trivy: free/OSS (container + fs + IaC). AWS Inspector: 15-day free trial, luego pay-per-use (~$0.04/instance-assessment, $0.215/image on-demand).              | ⚠️ Trivy free; Nessus no comercial; Inspector pay-per-use |
| CNAPP Runtime Posture (Prisma Cloud/Wiz/Falco)                  | Prisma Cloud / Wiz: sin free tier, pricing enterprise via sales (quote). Falco: free/OSS (runtime threat detection, kernel-level), no posture management.                                                                                                              | ❌ Prisma/Wiz de pago; Falco free (solo runtime)          |
| Misconfiguration scan deployed (ScoutSuite/Prowler)             | ScoutSuite: OSS pero stale (último release mayo 2024, ~580 reglas, CIS antiguos). Prowler: OSS activo (1,630 checks, releases semanales, 100+ frameworks).                                                                                                             | ⚠️ Usar Prowler, no ScoutSuite                            |

**Correcciones sugeridas (SECURITY):**

- Reemplazar Nessus por **Trivy** (free) para infra/container scan; OpenVAS/Greenbone (free) si se necesita host OS scan.
- Reemplazar Prisma Cloud/Wiz por **Falco** (free, runtime) + **Prowler** (free, posture) + **Kubescape** (free, K8s posture). Prisma/Wiz solo si hay presupuesto enterprise.
- Reemplazar ScoutSuite por **Prowler** (activo).
- Para BOLA dinámico: 42Crunch requiere pago y CI/CD Enterprise. Alternativas gratuitas: OWASP ZAP (free) con Access Control add-on (alpha, manual) como apoyo; o APIsec ($0 para APIs públicas). Si el proyecto es OSS/público, evaluar 42Crunch trial (14 días) o Individual ($9/mo) solo para scans manuales.
- Burp Suite DAST requiere servidor DAST (enterprise). Usar ZAP (free) como DAST principal; Burp Pro solo con presupuesto.
- Nuclei (free) puede complementar con templates específicos, pero no reemplaza DAST completo (ZAP).

### 2.3 QUALITY

| Item                                                                                                                      | Verificación                                                                                                                                                                                      | Estado                                                 |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Lighthouse CI (Performance ≥ 90, LCP < 2.5s, CLS < 0.1)                                                                   | Lighthouse CI free (Apache 2.0). Costo solo CI minutes (GitHub Actions free en repos públicos/self-hosted). Lab data (single run). Umbrales razonables (Performance ≥ 90, LCP < 2.5s, CLS < 0.1). | ✅ Viable                                              |
| Visual Regression full (Chromatic/Percy/Playwright) — post-deploy, distinto del snapshot Playwright de Stage 4 (PR-level) | Chromatic free: 5k snapshots, Chrome only. Starter $179/mo. Percy free: 5k screenshots. Desktop $199/mo (billed annually). Playwright `toHaveScreenshot` (free) viable para post-deploy.          | ✅ Playwright free; Chromatic/Percy free tier limitado |
| Accessibility Audit axe-core + manual (WCAG 2.1 AA)                                                                       | Inconsistente con TESTING (WCAG 2.2 nuevos). axe-core 4.13.0: 89 reglas on by default, 1 WCAG 2.2 (`target-size`, off by default). 36/55 criterios AA sin regla automatizada. Manual esencial.    | ⚠️ Inconsistente (ver §3.3)                            |
| Content/brand review gate (manual)                                                                                        | Manual, sin costo. Viable.                                                                                                                                                                        | ✅ Viable                                              |

**Correcciones sugeridas (QUALITY):**

- Unificar accesibilidad (ver §3.3).
- Para visual regression post-deploy con presupuesto $0: usar Playwright `toHaveScreenshot` (free) en lugar de Chromatic/Percy (free tier limitado a 5k snapshots/mes).
- Lighthouse CI es lab data; si se necesita field data, añadir CrUX API (free, 150 queries/min por proyecto).

### 2.4 GOVERNANCE

| Item                                                    | Verificación                                                                                                                                                          | Estado                  |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Release readiness dashboard + sign-off evidence         | Requiere tooling de dashboard (GitHub Actions summary, o herramienta externa). No especificado en el doc. Viable con GitHub Environments + required reviewers (free). | ✅ Viable (GitHub free) |
| Acceptance record (who approved what, evidence archive) | GitHub Environments con required reviewers + artifact retention. Viable. JUnit/traces como artifacts.                                                                 | ✅ Viable               |

**Correcciones sugeridas (GOVERNANCE):**

- Especificar implementación: GitHub Environments con required reviewers + artifact upload (JUnit, traces, screenshots, Lighthouse report, DAST report) como evidencia. Retention policy (ej. 90 días).
- Vincular acceptance record con change record/ticket (ServiceNow/Jira) si aplica (ya en Stage 6 GOVERNANCE).

---

## 3. Correcciones sugeridas (priorizadas)

### 3.1 CRITICAL — "Todos PARALELOS" es inseguro

**Problema:** DAST activo (ZAP active scan) muta datos y carga el entorno. Ejecutarlo en paralelo con E2E regression, Lighthouse y synthetic monitoring sobre la misma instancia de staging provoca flakiness y datos corruptos.

**Corrección sugerida:** Reestructurar en grupos de ejecución:

- **Grupo A (read-only/perf, paralelo):** Lighthouse CI, Synthetic Monitoring (checks read-only de uptime/journeys).
- **Grupo B (data-mutating, secuencial o entorno aislado):** DAST active scan, API Security Testing (BOLA/rate-limit), Full E2E Regression, Accesibilidad manual.

Alternativa: ejecutar Grupo B sobre un entorno clonado/efímero de staging. Al menos, DAST activo no debe correr en paralelo con E2E regression sobre el mismo staging.

### 3.2 HIGH — Accesibilidad inconsistente (WCAG 2.1 AA vs 2.2)

**Problema:** TESTING dice "WCAG 2.2 nuevos", QUALITY dice "WCAG 2.1 AA".

**Decisión recomendada:** Unificar a **"WCAG 2.2 Level AA (build target)"** en todas las sub-cajas, con nota: "Reportable como WCAG 2.1 AA donde la ley lo exija (ADA Title II → WCAG 2.1 AA; EAA → EN 301 549 v3.2.1 basado en WCAG 2.1 AA hasta que v4.1.1 sea citado en el Diario Oficial)."

Justificación: WCAG 2.2 es superset de 2.1 (excepto 4.1.1 Parsing, removido). Construir a 2.2 cubre 2.1 automáticamente. EN 301 549 v4.1.1 (Sep 2026) ya adopta WCAG 2.2, aunque no está aún citado legalmente.

**Nota axe-core:** axe-core 4.13.0 automatiza solo 1 regla WCAG 2.2 (`target-size`), deshabilitada por defecto. 36 de 55 criterios AA no tienen regla automatizada. El audit manual es obligatorio independientemente de la versión.

### 3.3 HIGH — Herramientas de SECURITY no viables en plan gratuito

**Problema:** Nessus (non-commercial), Prisma Cloud/Wiz (enterprise, sin free tier), Burp DAST (enterprise), 42Crunch (sin free tier permanente, CI/CD solo Enterprise).

**Corrección sugerida:** Adoptar stack gratuito equivalente:

- DAST: OWASP ZAP (free) como principal; Nuclei (free) como complemento.
- API Security (BOLA/rate-limit): 42Crunch solo si hay presupuesto (Individual $9/mo para scans manuales; Enterprise para CI/CD). Alternativa gratuita: ZAP Access Control add-on (alpha, manual) + tests funcionales con 2 cuentas A/B (ya en Stage 4).
- Infra Vuln Scan: Trivy (free) + OpenVAS/Greenbone (free) para host OS.
- CNAPP Runtime Posture: Falco (free, runtime) + Prowler (free, posture) + Kubescape (free, K8s).
- Misconfig scan: Prowler (free, activo) en lugar de ScoutSuite (stale).

### 3.4 MEDIUM — Synthetic Monitoring solapamiento con Stage 11

**Problema:** Checkly/Datadog Synthetics aparece en Stage 7 y Stage 11 (MONITOR & CLEANUP) podría incluirlo.

**Corrección sugerida:** Clarificar roles:

- Stage 7: "Synthetic check execution (one-time gate)" — ejecutar scripts de journeys críticos una vez post-deploy como gate de aceptación (usando Checkly CLI en CI).
- Stage 11: "Synthetic monitoring activation (continuous)" — activar el mismo monitor de forma continua en producción (alerting, uptime).

El doc ya tiene en Stage 10 (Approval & Governance, línea ~3986) "Synthetic Monitoring activation (Checkly/Datadog)" — eso es donde se activa el monitoreo continuo. Stage 7 es la ejecución de scripts como gate. Documentar la distinción para evitar duplicación.

### 3.5 MEDIUM — Memory Leak Detection no es gate de CI

**Problema:** clinic.js añade 15–20% de overhead de CPU y es herramienta de diagnóstico, no de gating.

**Corrección sugerida:** Marcar como **advisory/non-blocking** o mover a Stage 8 (Soak/Stress) / nightly. Alternativa: heap snapshots con `v8.writeHeapSnapshot()` en un job dedicado bajo carga controlada (autocannon), comparando 3 snapshots (baseline, mid-run, post-GC). No bloqueante.

### 3.6 LOW — Herramientas de pago opcionales

- Burp Suite DAST: requiere servidor DAST (enterprise). Usar ZAP (free) como DAST principal.
- Nessus Professional: $4,790/yr. Usar Trivy + OpenVAS (free).
- Prisma Cloud/Wiz: enterprise pricing. Usar Falco + Prowler + Kubescape (free).
- Chromatic/Percy: free tier 5k snapshots/screenshots. Para presupuesto $0, usar Playwright `toHaveScreenshot` (free).

---

## 4. Costos

| Herramienta          | Plan gratuito                                               | Plan de pago                                     | Viable staging (presupuesto $0) |
| -------------------- | ----------------------------------------------------------- | ------------------------------------------------ | ------------------------------- |
| OWASP ZAP            | Free (OSS, Apache 2.0)                                      | —                                                | ✅ Sí                           |
| Nuclei               | Free (OSS CLI)                                              | ProjectDiscovery Neo: $100/seat/mo               | ✅ Sí (CLI)                     |
| Burp Suite Community | Free (sin scanner)                                          | Pro $499/yr; DAST enterprise                     | ⚠️ Sin scanner                  |
| Burp Suite DAST      | No                                                          | Enterprise (quote)                               | ❌ No                           |
| 42Crunch             | 14-day trial only                                           | Individual $9/mo (1k tokens); Enterprise (CI/CD) | ⚠️ Trial/Individual sin CI/CD   |
| Nessus Essentials    | Free (non-commercial, 5 IPs, 30 días)                       | Professional $4,790/yr                           | ❌ No comercial                 |
| Trivy                | Free (OSS)                                                  | —                                                | ✅ Sí                           |
| AWS Inspector        | 15-day free trial                                           | Pay-per-use (~$0.04/instance-assessment)         | ⚠️ Pay-per-use                  |
| Prisma Cloud         | No (enterprise)                                             | Credit-based (quote)                             | ❌ No                           |
| Wiz                  | No (enterprise)                                             | Custom quote                                     | ❌ No                           |
| Falco                | Free (OSS)                                                  | —                                                | ✅ Sí                           |
| ScoutSuite           | Free (OSS)                                                  | —                                                | ⚠️ Stale (May 2024)             |
| Prowler              | Free (OSS)                                                  | Prowler Cloud (paid)                             | ✅ Sí                           |
| Checkly              | Hobby free (10 monitors, 1k browser runs, 10k API runs/mes) | Starter $29/mo                                   | ✅ Sí (Hobby)                   |
| Datadog Synthetics   | 14-day trial only                                           | $5/10k API runs, $12/1k browser runs             | ❌ Sin free tier                |
| Lighthouse CI        | Free (OSS, Apache 2.0)                                      | —                                                | ✅ Sí                           |
| Chromatic            | Free (5k snapshots, Chrome only)                            | Starter $179/mo                                  | ✅ Sí (limitado)                |
| Percy                | Free (5k screenshots/mes)                                   | Desktop $199/mo (billed annually)                | ✅ Sí (limitado)                |
| clinic.js            | Free (OSS)                                                  | —                                                | ✅ Sí (advisory)                |
| axe-core             | Free (OSS)                                                  | —                                                | ✅ Sí                           |

---

## 5. Herramientas recomendadas (por sub-caja)

### TESTING

- **Full E2E Regression:** Playwright (free) — regresión completa post-deploy.
- **Smoke Suite critical journeys:** Playwright (free) + Checkly Hobby (free) para checks externos.
- **Synthetic Monitoring (gate one-time):** Checkly CLI en CI (free Hobby) — ejecutar scripts una vez post-deploy.
- **UAT/Acceptance:** Playwright (automated) + manual.
- **Accesibilidad:** axe-core 4.13.0 (free) + manual (WCAG 2.2 AA). Habilitar `target-size` rule.
- **Memory Leak Detection:** clinic.js (free) — advisory/nightly, no gate.

### SECURITY

- **DAST Active Scan:** OWASP ZAP (free) — active scan auth-aware.
- **API Security (BOLA/rate-limit):** 42Crunch si hay presupuesto (Individual $9/mo para scans manuales); alternativa gratuita: tests funcionales con 2 cuentas A/B (Stage 4) + ZAP Access Control add-on (alpha).
- **Infra Vuln Scan:** Trivy (free) + OpenVAS/Greenbone (free) para host OS.
- **CNAPP Runtime Posture:** Falco (free, runtime) + Prowler (free, posture) + Kubescape (free, K8s).
- **Misconfig scan deployed:** Prowler (free, activo).

### QUALITY

- **Lighthouse CI:** free — Performance ≥ 90, LCP < 2.5s, CLS < 0.1.
- **Visual Regression full:** Playwright `toHaveScreenshot` (free) para post-deploy; Chromatic/Percy free tier para Storybook components.
- **Accessibility Audit:** axe-core (free) + manual (WCAG 2.2 AA).
- **Content/brand review gate:** manual.

### GOVERNANCE

- **Release readiness dashboard + sign-off:** GitHub Environments con required reviewers (free) + artifact upload (JUnit, traces, screenshots, Lighthouse report, DAST report).
- **Acceptance record:** GitHub Environments + artifact retention (90 días) + vinculación con change record/ticket.

---

## 6. Fuentes

### DAST / ZAP

- https://owasp.org/www-community/Free_for_Open_Source_Application_Security_Tools
- https://owasp.github.io/DevSecOpsGuideline/2-Process/2-4-Test/2-4-2-Dynamic-Application-Security-Testing/
- https://www.zaproxy.org/getting-started
- https://www.devstudioonline.com/articles/security/testing-your-own-app-with-owasp-zap-a-practical-dast-guide/

### 42Crunch

- https://42crunch.com/pricing
- https://www.stackhawk.com/blog/api-security-testing-tools

### Checkly

- https://www.checklyhq.com/pricing
- https://bootstrap.build/articles/checkly-review/

### Datadog Synthetics

- https://webdesignerhut.com/datadog-synthetics-review/
- https://bootstrap.build/articles/datadog-synthetics-review/

### Nessus

- https://www.tenable.com/products/nessus/nessus-essentials
- https://shadowsecurityscanner.com/nessus-alternative
- https://cipherssecurity.com/tenable-nessus-pricing-2026-editions-costs

### AWS Inspector

- https://aws.amazon.com/inspector/pricing
- https://docs.aws.amazon.com/inspector/latest/user/usage.html

### Prisma Cloud / Wiz / Falco

- https://goodlisticle.com/blog/sysdig-alternatives
- https://goodlisticle.com/blog/kubernetes-security-platforms-for-cloud
- https://cloudsecuritycompare.com/matrix

### ScoutSuite / Prowler

- https://github.com/nccgroup/ScoutSuite
- https://kevra.io/resources/security/prowler-vs-scoutsuite
- https://playciso.com/open-source-cspm
- https://securityvault.io/blog/open-source-cspm-tools

### Burp Suite

- https://codeant.ai/blogs/burp-suite-features-to-look-for
- https://portswigger.net/burp/documentation/dast/user-guide/ci-cd

### Nuclei

- https://projectdiscovery.io/pricing

### axe-core / WCAG

- https://www.adacompliancepros.com/blog/axe-core-rule-taxonomy
- https://www.accessibleresources.com/post/which-wcag-version-does-each-law-require-in-2026
- https://webaccessiq.com/blog/wcag-2-2-vs-2-1
- https://accessible-eu-centre.ec.europa.eu/content-corner/news/european-accessibility-standard-en-301-549-has-been-updated-2026-09-07_en
- https://www.w3.org/WAI/standards-guidelines/wcag/

### Lighthouse CI

- https://github.com/GoogleChrome/lighthouse-ci
- http://www.16idc.com/en-us/provider-detail/google-lighthouse

### Chromatic / Percy

- https://www.chromatic.com/pricing
- https://argos-ci.com/blog/percy-vs-chromatic-vs-argos
- https://devfab.ai/compare/percy-vs-chromatic

### clinic.js / heap snapshots

- https://cd-linux.club/2026/10/23/hunting-nodejs-memory-leaks-heap-snapshots-clinic-js
- https://nodejs.org/learn/diagnostics/memory/using-heap-snapshot

### Playwright parallel

- https://playwright.dev/docs/test-parallel
- http://www.browserstack.com/guide/playwright-parallel-test

---

## 7. Notas finales

- **No se modificó el doc original** (`ci-cd-pipeline-empresarial.md`). Este reporte es una revisión independiente con recomendaciones.
- Las correcciones sugeridas deben aplicarse al bloque ASCII de Stage 7 y a las secciones relacionadas (Stage 4 accesibilidad, Stage 6 BOLA, Stage 10 Synthetic Monitoring activation, Stage 11 monitoring).
- Para el stack de project-one (Node/Express/React, GitHub Actions, presupuesto $0), el stack recomendado es: ZAP + Trivy + Falco + Prowler + Kubescape + Playwright + Lighthouse CI + axe-core + Checkly Hobby + clinic.js (advisory). Herramientas de pago (42Crunch, Nessus, Prisma Cloud/Wiz, Burp DAST, Datadog Synthetics, Chromatic/Percy paid) solo si hay presupuesto.
