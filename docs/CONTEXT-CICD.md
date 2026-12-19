# CONTEXT CI/CD — Documento Central (auto-cargable)

> **Única fuente de verdad operativa del CI/CD de Project One.** Auto-cargado cada sesión (`opencode.jsonc` L49).
> Verificado 2026-08-28; re-verificación de config GitHub por API 2026-08-30 (ver §3.4/§3.5/§5.9); verificación merge
> queue + pr-title-lint 2026-08-31 (ver §3.3/§5.3/§9.3.3); capa local DCO + PR-title wrapper 2026-09-02 (ver
> §10.3/§10.4/§11.1); convención de trazabilidad DCO auto-signoff global 2026-09-02 (ver §10.5); corrección DCO del
> slash command `/commit-all` 2026-09-02 (ver §10.4); fix input `model` en opencode-review 2026-09-03 (ver §9.3.8);
> fix env `GITHUB_TOKEN` en opencode-review 2026-09-04 (ver §9.3.8); fix modelID `openai/gpt-oss-120b` en
> opencode-review 2026-09-04 (ver §9.3.8); switch to `groq/compound-mini` model 2026-09-04 (ver §9.3.8); switch a
> `google/gemini-2.5-flash` + fix env `GOOGLE_GENERATIVE_AI_API_KEY` + pin `small_model` en opencode-review 2026-09-04
> (ver §9.3.8); switch a `google/gemini-3.6-flash` (2.5-flash 404 para nuevas keys) en opencode-review 2026-09-05 (ver
> §9.3.8); fix 400 thinkingBudget-vs-thinkingLevel (eliminar thinkingConfig, opencode inyecta thinkingLevel para
> gemini-3) en opencode-review 2026-09-05 (ver §9.3.8); fix rate-limit opencode-review 2026-09-14: reemplazo de
> composite action `anomalyco/opencode/github` por steps inline (install binario pineado v1.18.31 + `opencode github
run`) + workflow `opencode-review.yml` auditado ACTIVE por API (ver §9.3.8); flip CI_MINIMAL=false + archivo
> ci-prebuild-quality-lint 2026-09-17 (ver §3.1/§5.5/§9.1); consolidación knip a config raíz única `/knip.jsonc` +
> jobs `*-dead-code` desde la raíz (change `knip-consolidation`) y complejidad ESLint fuente única sin `--rule` +
> globals backend Node-only (change `eslint-configuration`), ambos archivados 2026-09-23 (ver
> §3.1/§3.3/§9.1/§12.2/§12.3); **ola de capas de seguridad 2026-09-25→28** (ver §3.3/§9.1/§9.2/§10.2/§12.1/§13.5):
> archivados `quality-gates`, `import-boundaries`, `license-compliance` y `sca-lockfile-compliance`; implementadas
> 4 capas nuevas con taxonomía advisory → blocking y política como código — Containerfile lint (Hadolint,
> `.hadolint.yaml`), pipeline config scan (actionlint advisory + zizmor, `.github/zizmor.yml` + plantilla
> `.github/actionlint-sarif.tmpl`), typosquatting (GuardDog v3.2.0 vía wrapper `scripts/guarddog-verify.sh`) — y
> re-escopo de `iac-scanning` a capa de evolución (baseline fail-on-new + FASE 2). Bloque advisory del pre-commit
> creció a 6 pasos (audit/checkov/hadolint/actionlint/zizmor/guarddog). 12 categorías SARIF únicas en el repo.
> **Antes de crear un change nuevo de CI/CD: LEER este documento** (sección 7) para no asumir cambios erróneos.
>
> **Auditoría API + gate local de firma — 2026-10-18** (ver §3.5/§5.1/§10.7/§11.1/§12): el ruleset 21227644 se llama
> hoy **`Main Branch Protection`** (rename `updated_at=2026-09-02`), con `bypass_actors` = `RepositoryRole actor_id 5`
> en modo `pull_request` y `current_user_can_bypass: pull_requests_only`; inventario de workflows = **8 activos + 4
> `disabled_manually`**, sin `ci-enterprise.yml` en el registro (snapshot fechado **NO normativo**). Nuevo gate L2 de
> firma en `pre-push` con trust store versionado `allowed_signers` en la raíz del repo.
>
> **DCO local — 2026-10-19** (ver §10.1/§10.3/§10.5/§11.1): nuevo hook `.husky/prepare-commit-msg` (auto-signoff
> idempotente, no suprimible por `--no-verify`), `commit-msg` como **único gate local** de validación, eliminación
> del re-check DCO de `pre-push` (conserva `git fetch origin main`, el guard de `origin/main`, los tests scoped y el
> gate de firma) y corrección del mito `commit.signoff`. Doc canónico: `docs/learning/dco.md`.

---

## 1. Estado de implementación (seguimiento)

| Estado                            | Significado                                      |
| --------------------------------- | ------------------------------------------------ |
| ✅ **Implementado y activo**      | Funciona hoy en GitHub, bloquea o reporta        |
| ⏸️ **Implementado pero inactivo** | Existe en workflow pero deshabilitado por diseño |
| 🔴 **Deuda conocida**             | Roto/duplicado/pendiente verificado              |
| 📋 **Pendiente/Futuro**           | No implementado, requiere change                 |

> **⚠️ DOS NIVELES DE DESACTIVACIÓN (distinción crítica, verificada por API 2026-08-30):**
> GitHub tiene **dos mecanismos independientes** para que un workflow no corra, y este doc los distingue porque tienen
> causas, remediación y semántica MUY diferentes:
>
> 1. **Gate a nivel de código YAML** (`if: false` / `if: CI_MINIMAL != 'true'` / `if: vars.AWS_ROLE_ARN != ''`):
>    condición **dentro** del archivo `.yml` que hace saltar **jobs individuales** (o el workflow completo) en tiempo de
>    ejecución. El workflow sigue **habilitado** en GitHub, pero sus jobs evalúan `false` y se marcan `SKIPPED`. Es
>    diseño incremental intencional (ver §3.1).
> 2. **Toggle a nivel de GitHub (`disabled_manually`)**: interruptor **fuera** del código, en la UI/API de GitHub
>    (Settings → Actions → General, o por workflow). Deshabilita el workflow **entero**: NO corre NINGÚN trigger
>    (push/PR/cron/workflow_dispatch), independientemente de lo que diga el YAML. El archivo sigue en el repo pero GitHub
>    lo ignora.
>
> **Resultado de la auditoría real (API, 2026-08-30):** de los 8 workflows .yml en scope entonces (excluía
> `opencode-review.yml`, aún `disabled_manually`; hoy son 9 .yml + config dinámica `dependabot-updates`), **SOLO
> `ci.yml` está habilitado**. Los otros **7 están `disabled_manually`** en GitHub (no corren en absoluto):
> `security.yml`, `security-digest.yml`, `scheduled-security.yml`, `deploy.yml`, `preview.yml`, `release.yml`,
> `ci-enterprise.yml`. Esto se suma a los gates YAML internos. Ver estados exactos en §3.4/§3.5 y el inventario
> completo en §5.9.
>
> **Actualización (API, 2026-09-14):** `opencode-review.yml` está **ACTIVE** → ahora hay **3 activos**: `ci.yml` +
> `opencode-review.yml` + config dinámica `dependabot-updates`. Los 7 restantes (`security.yml`,
> `security-digest.yml`, `scheduled-security.yml`, `deploy.yml`, `preview.yml`, `release.yml`, `ci-enterprise.yml`)
> siguen `disabled_manually`.
>
> **Actualización (API, 2026-09-25, change `secret-scanning`):** `security.yml` y `scheduled-security.yml`
> re-habilitados con `gh workflow enable` → **5 activos**: los 3 anteriores + estos 2. Siguen `disabled_manually`:
> `security-digest.yml`, `deploy.yml`, `preview.yml`, `release.yml`, `ci-enterprise.yml`.
>
> **Actualización (API, 2026-11-10):** `security-digest.yml` re-habilitado con `gh workflow enable` (su step OSV
> apuntaba a un `action.yml` stub y el job `Vulnerability & License Review` fallaba en `Set up job`). Inventario real:
> **13 activos** (12 `.yml` + `dependabot-updates`) y **3 `disabled_manually`**: `deploy.yml`, `preview.yml`,
> `release.yml`.

| Área                                                                                               | Estado                          | Detalle                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ruleset 21227644 "Main Branch Protection"                                                          | ✅ Activo                       | Enforcer real de gobernanza (~DEFAULT_BRANCH; rename 2026-09-02, §3.5)                                                                                                                                                                                                                                                                                                                |
| `verify-signatures` (firmas)                                                                       | ✅ Activo                       | Required status check en ruleset                                                                                                                                                                                                                                                                                                                                                      |
| `commit-lint` (Conventional Commits)                                                               | ✅ Activo                       | Required status check en ruleset                                                                                                                                                                                                                                                                                                                                                      |
| `pr-title-lint` (en `pr-metadata.yml` desde 2026-10-20)                                            | ✅ Activo                       | Required + **BLOCKING** (continue-on-error removido 2026-08-31); emigró de `ci.yml` a `.github/workflows/pr-metadata.yml` (change `pr-metadata-workflow`); `subjectPattern: ^(?![A-Z]).+$`, types añade `ops`                                                                                                                                                                         |
| `dco`                                                                                              | ✅ Activo                       | Required + **BLOCKING** (continue-on-error removido 2026-08-31)                                                                                                                                                                                                                                                                                                                       |
| `dependency-review`                                                                                | ✅ Activo                       | En `ci.yml` (inline, job `Security: Dependency Review`); NO requerido por ruleset; corre en PRs (`if: pull_request`), bloquea vulns `>= moderate`                                                                                                                                                                                                                                     |
| `zombie-workflow-guard`                                                                            | ✅ Activo                       | Guard de regression                                                                                                                                                                                                                                                                                                                                                                   |
| `test-unit-client` / `test-unit-server` / `client-coverage` / `server-coverage` / `property-tests` | ✅ FASE 2 blocking (2026-10-29) | Change `ci-testing-gate-promotion`: retirado el job-level `continue-on-error` de los 5 en un único PR, con la evidencia de integration/smoke verde en GitHub (task 0bis.6); un rojo tiñe `prebuild-tests-complete` → `ci-complete`                                                                                                                                                    |
| `test-integration` / `test-smoke`                                                                  | ✅ Activo (verificado en CI)    | `if:` sobre repo-discovery, sin `continue-on-error`; verdes en los runs 40263036010 y 40263939374 (2026-10-26) → prerrequisito de la ventana satisfecho                                                                                                                                                                                                                               |
| `*-build`, `e2e`, `server-format-check`                                                            | ⏸️ Inactivo                     | `if: false` — **diseño incremental intencional**                                                                                                                                                                                                                                                                                                                                      |
| `client-sonarqube` / `server-sonarqube`                                                            | ⏳ Flip `SONAR_ENABLED`         | Change `ci-stage4-sonar-quality-gate`: scan único con `wait=true` (300 s), lcov unit+integración; skip autorizado en fork-PRs y con el flip apagado                                                                                                                                                                                                                                   |
| `client-dead-code` / `server-dead-code` (knip)                                                     | ✅ Activo                       | Path-scoped PRs; corren desde la RAÍZ contra `/knip.jsonc` única (`--workspace=apps/*`); `continue-on-error: true` (fase 1, `knip-consolidation` 2026-09-23)                                                                                                                                                                                                                          |
| `server-typecheck` (TS migration Fase 0)                                                           | ✅ Activo                       | Bloqueante (change `quality-gates` 2026-09-26: sin `if: false` ni `\|\| echo`); baseline verde Fase 1 (2026-10-15): `checkJs: false`, 200 JS / 36 TS en `apps/server`                                                                                                                                                                                                                 |
| `client-complexity`                                                                                | ✅ Activo                       | Path-scoped PRs; threshold 20 heredado de `eslint.config.js` — sin `--rule` desde `eslint-configuration` 2026-09-23                                                                                                                                                                                                                                                                   |
| `server-complexity`                                                                                | ⏸️ Inactivo                     | `if: false`; contenido ya corregido (sin `--rule`, hereda 20) — activación requiere change futuro                                                                                                                                                                                                                                                                                     |
| `ci-complete` ("CI Complete")                                                                      | ✅ Activo                       | `if: CI_MINIMAL != 'true'` → CORRE (CI_MINIMAL=false desde 2026-09-17, change `ci-prebuild-quality-lint` task 8); aún NO es status check del ruleset                                                                                                                                                                                                                                  |
| Deploy Phase 2 (ecr-push, staging, production)                                                     | ⏸️ Inactivo                     | Gated por `vars.AWS_ROLE_ARN != ''` → 3 jobs "Skipped - No AWS Config" exit 0                                                                                                                                                                                                                                                                                                         |
| Overlap classic branch protection + ruleset                                                        | 🔴 Deuda                        | Consolidar a ruleset-only a futuro                                                                                                                                                                                                                                                                                                                                                    |
| `ci-enterprise.yml` (retirado)                                                                     | ✅ Cerrada                      | Ya no existe en el repo ni en el registro de workflows (snapshot 2026-10-18, §5.9)                                                                                                                                                                                                                                                                                                    |
| `quality.yml`                                                                                      | 🔴 Deuda (docs)                 | **YA NO EXISTE** — migrado a jobs `if:false` inline en ci.yml                                                                                                                                                                                                                                                                                                                         |
| `dependency-review`, `secrets`, `scancode-license-pr-diff` (+ los 6 condicionales de 2C)           | ✅ Activo                       | Los 9 jobs wireados a `prebuild-security-complete.needs`; agregador ESTRICTO desde Phase 0 (change `prebuild-security-aggregator-strict`, 2026-11-10): falla ante `failure`/`cancelled`/`skipped` no autorizado por evento/diff; 3 jobs ya **blocking** (2026-11-10): `lockfile-audit`, `actionlint-advisory`, `zizmor-advisory`; el resto sigue advisory (job-COE) hasta su Fase 1-5 |
| `lockfile-audit` (npm audit CVE lockfile)                                                          | ✅ Activo (re-scoped)           | **blocking** en PRs con cambios de manifest/lockfile; `if: github.event_name == pull_request && (manifests                                                                                                                                                                                                                                                                            |     | lockfile)`(change`ci-aggregator-skip-authorization`2026-12-08); skip autorizado en el security aggregator; artifact 14d, EN`prebuild-security-complete.needs` |
| `checkov-iac` / `checkov-iac-weekly` (IaC)                                                         | ✅ Activo                       | FASE 1 advisory soft-fail; política `.checkov.yml`; SARIF `category: checkov-iac[-weekly]` (mismo change)                                                                                                                                                                                                                                                                             |
| `containerfile-lint` / `-weekly` (Hadolint)                                                        | ✅ Activo                       | FASE 1 advisory; política `.hadolint.yaml`; SARIF `category: hadolint[-weekly]`; pre-commit advisory (change `containerfile-lint`, 19/21 tasks)                                                                                                                                                                                                                                       |
| `actionlint-advisory` + `zizmor-advisory`/`-weekly`                                                | ✅ Activo                       | **blocking desde 2026-11-10** (sin job-COE; uploads step-COE): actionlint bloquea con cualquier hallazgo del SARIF y zizmor solo con `unpinned-uses` (resto de reglas advisory hasta triar deuda); zizmor cubre `unpinned-uses`; política `.github/zizmor.yml` + plantilla `.github/actionlint-sarif.tmpl` versionada (change `pipeline-config-scan`)                                 |
| `typosquat-guarddog` / `guarddog-weekly` (GuardDog v3.2.0)                                         | ✅ Activo                       | FASE 1 advisory; política única en wrapper `scripts/guarddog-verify.sh`; SARIF `category: guarddog[-weekly]` (change `typosquatting-detection`, complete)                                                                                                                                                                                                                             |
| Capa IaC evolución (baseline fail-on-new FASE 2)                                                   | 📋 Pendiente                    | Change `iac-scanning` re-escopado (5/14): baseline `.checkov.baseline` + transición blocking gated (Docker/CI-pending)                                                                                                                                                                                                                                                                |
| GHAS / secret scanning / dependabot security                                                       | ✅ Parcial                      | `secret_scanning` + `secret_scanning_push_protection` ENABLED (2026-11-08, gratis en público); GHAS/CodeQL y dependabot security updates siguen DISABLED. Si repo → privado, `dependency-review@v5` requiere GHAS                                                                                                                                                                     |
| AWS (environments, ECR, ECS)                                                                       | 📋 Pendiente                    | 0 environments, 0 secrets AWS; provisión futura                                                                                                                                                                                                                                                                                                                                       |
| "CI Complete" añadido al ruleset                                                                   | 📋 Pendiente                    | Solo tras reportarse ≥1 vez (CI_MINIMAL=false desde 2026-09-17)                                                                                                                                                                                                                                                                                                                       |
| Dependabot firma commits?                                                                          | 🔴 Dudosa                       | Verificar; si no firma, `verify-signatures` los falla                                                                                                                                                                                                                                                                                                                                 |

> **Métrica TS-migration (Fase 2 — módulos, 2026-10-16):** `apps/server` = **63 JS / 164 TS** (Fase 0b: 236 JS / 0 TS;
> Fase 1: 200 JS / 36 TS; Fase 2 convirtió 128 archivos y eliminó 9 de código muerto → 227 totales),
> imports relativos con sufijo `.js` 309/309 en `src/**/*.ts` sin churn (389/389 en el workspace completo, medido al
> cierre de Fase 1),
> `server-typecheck` verde con
> `checkJs: false` (baseline `checkJs: true` temporal = 639 errores > umbral ~200 → diferido a Fase 4; sin
> `Cannot find module` de `@types/*` runtime — los 3 TS2307 son imports muertos de ficheros inexistentes).
> Restan Fase 3 (55 archivos) y Fase configs (8) para el cierre a 0 `.js`/`.cjs`/`.mjs`.
> Actualizar este contador al cierre de cada fase de `server-typescript-migration`.

## 2. Cómo verificar el estado (no asumir)

Comandos read-only para re-validar hechos antes de crear/implementar un change:

```bash
gh api repos/Freelancer-soluctions/Project-one/rulesets                                    # rulesets activos
gh api repos/Freelancer-soluctions/Project-one/branches/main/protection                   # classic protection
gh api repos/Freelancer-soluctions/Project-one/actions/workflows                          # inventario real de workflows (+ .state: active|disabled_manually, §5.9)
gh workflow enable <file> / gh workflow disable <file>                                      # toggle del workflow (admin; NO read-only)
gh api repos/Freelancer-soluctions/Project-one/actions/variables                          # repo variables (CI_MINIMAL)
gh api repos/Freelancer-soluctions/Project-one/actions/secrets                            # secret names (nunca valores)
gh api repos/Freelancer-soluctions/Project-one --jq '.visibility'                         # público/privado
gh api repos/Freelancer-soluctions/Project-one/actions/permissions                        # actions permissions
gh api repos/Freelancer-soluctions/Project-one/branches/main/protection/required_status_checks
```

> ⚠️ Sin `admin:org` scope: secrets/vars a nivel **org** dan 403 (no verificables). Solo repo-level son auditables.

## 3. Contexto actual del sistema

### 3.1 CI Incremental — por diseño

- `vars.CI_MINIMAL=false` desde 2026-09-17 (flip por change `ci-prebuild-quality-lint`, task 8; antes `true` = modo
  mínimo/incremental INTENCIONAL).
- Jobs `if: false` (disabled a propósito): \*-build, e2e, format-check (server). NO son bugs; **no activarlos**
  "para que funcione". Los jobs Sonar se activan con `vars.SONAR_ENABLED=true` + `SONAR_TOKEN`/`SONAR_HOST_URL`
  (change `ci-stage4-sonar-quality-gate`), no con `if: false`.
- **FASE 2 blocking ACTIVADO (2026-10-29)** (change `ci-testing-gate-promotion`, PR atómico de task 3.1):
  `test-unit-client`, `test-unit-server`, `client-coverage`, `server-coverage` y `property-tests` ya **no** llevan
  `continue-on-error`, así que un rojo de cualquiera falla `prebuild-tests-complete` y, transitivamente,
  `ci-complete`. Prerrequisitos cerrados: mocks aislados (grupo 0), coverage strict fresca verde en ambos
  workspaces (0ter) e `integration`/`smoke` verdes en CI (0bis.6, runs 40263036010 y 40263939374). La ventana de
  calibración (grupo 1) sigue abierta y su rollback es reponer el flag **por job** con causa registrada (design D9).
- **Activo (no advisory)**: `test-integration`, `test-smoke` — `if:` sobre repo-discovery, pero **sin** `continue-on-error`
  (NO son FASE 1 advisory; su fallo propaga a `postbuild-tests-complete` desde `ci-stage-aggregator-topology`). (Desde
  2026-09-23: `client-dead-code`/`server-dead-code` corren knip no-bloqueante y
  `client-complexity` corre sin `--rule` — changes `knip-consolidation`/`eslint-configuration`; quedan activos aunque
  NO required por el ruleset. Desde 2026-09-25: `client-import-bounds`/`server-import-bounds` están **activados** por
  change `import-boundaries` — corren desde la raíz con config raíz `.dependency-cruiser.cjs` + baseline
  `--ignore-known`, gate `--output-type err` + report `err-html` no-bloqueante con artefacto. Desde 2026-09-26, change
  `quality-gates`: `client-typecheck`/`server-typecheck` **activados y bloqueantes** (tsconfigs mínimos
  `allowJs`/`checkJs: false` + script `type-check`, sin `\|\| echo`), `server-complexity` **activado** sin `--rule`, y
  `docs-validation` existe como **advisory** (`continue-on-error: true`, reporte en step summary, fuera de `needs`).)
- `ci-complete` corre SOLO si `CI_MINIMAL != 'true'`. Como CI_MINIMAL=false desde 2026-09-17, **corre en el próximo
  PR** → "CI Complete" se reportará y será añadible al ruleset tras ≥1 run (§5.5). Apunte: si a futuro se re-activa
  minimal mode, revertir el flip (`CI_MINIMAL=true`) y `ci-complete` volverá a SKIPPED.
- **El job `sast` (SAST Semgrep) NO está gated por `CI_MINIMAL`**: corre en todos los PRs a `main` independientemente
  de este valor, como capa de governance standalone (precedente §9.3.5 dependency-review).
- **Jobs lint activos path-scoped (change `ci-prebuild-quality-lint`, MERGED 2026-09-17 vía PRs #127/#128/#129):**
  `client-lint` y `server-lint` corren standalone en PRs a `main` (`if:
needs.repo-discovery.outputs.<client|server|shared> == 'true' && github.event_name == 'pull_request'`), SIN gate de
  `CI_MINIMAL` — mismo patrón standalone que `sast`/`dependency-review`. Supresiones intencionales en
  `.github/actionlint.yaml` (restos `if: false` + `secrets` en `security.yml` deshabilitado). Threshold complexity
  ESLint 15→20 en `eslint.config.js` (baseline c16-c18; el override `--rule` 15 de CI fue eliminado en
  `eslint-configuration`, 2026-09-23 — ver bullets siguientes).
- **Jobs dead-code knip activos (change `knip-consolidation`, 2026-09-23):** `client-dead-code` (`npx knip
--workspace=apps/client --no-progress --reporter json`) y `server-dead-code` (`npx knip --workspace=apps/server
--no-progress`) corren desde la RAÍZ del repo (sin `working-directory`), path-scoped en PRs a `main`,
  `continue-on-error: true` (fase 1 no bloqueante). Config knip ÚNICA `/knip.jsonc` (eliminados el `knip.json` raíz
  antiguo y los anidados `apps/*/knip.json`); knip NO sube directorios desde un workspace (`configFilePath:
undefined`, verificado con `--debug`) — usar siempre los scripts raíz `npm run knip` / `knip:client` / `knip:server`
  / `knip:ci`.
- **Complejidad ESLint fuente única (change `eslint-configuration`, 2026-09-23):**
  `client-complexity`/`server-complexity` ya NO pasan `--rule '{"complexity": ...}'` — heredan el umbral 20 de
  `eslint.config.js` (antes: server CI=15 vía CLI vs local=20). Además `globals.browser` eliminado del bloque backend
  (globals Node+Vitest only) y `eslint-plugin-import` desinstalado (los límites de import los aplica
  `dependency-cruiser` vía jobs `*-import-bounds`).
- NUNCA interpretar un job skipped/disabled por CI_MINIMAL como algo roto. Es diseño incremental.
- Status checks selectables: GitHub solo deja elegir un check si se reportó ≥1 vez. Un job que nunca corrió NO aparece
  en búsqueda del ruleset.

### 3.2 Los status checks del ruleset (nombres EXACTOS)

**1 vinculado hoy (API re-verificada 2026-11-17, change `ci-build-gates`):**

1. `CI Complete` (agregador raíz en `ci.yml`) — único required check del ruleset 21227644.

- `CI Complete` depende transitivamente de TODOS los sub-agregadores (`Prebuild Governance Complete`,
  `Prebuild Quality Complete`, `Prebuild Security Complete`, `Prebuild Tests Complete`, `Build Complete`,
  `Postbuild Tests Complete`, `Postbuild Analysis Complete`, `zombie-workflow-guard`, `repo-discovery`).
  Si cualquiera falla, `CI Complete` falla (job-level). Merge-level: `CI Complete` está vinculado al ruleset 21227644 desde
  2026-11-17 (required check); `Build Complete` sigue advisory a nivel de merge hasta vinculación (G4, change
  `ci-build-gates`). Los sub-agregadores individuales NO están vinculados al ruleset: su enforcement llega transitivamente
  a través de `CI Complete`.
- **Excepción estructural** (change `ci-build-security-aggregator`): `Build Security Complete` (job
  `build-security-complete` en `build.yml`) agrega los controles de seguridad de STAGE 3 (`image`, `trivy`) y
  **no puede** llegar a `CI Complete` (en `ci.yml`) — `needs` no cruza workflows. Sin embargo, SÍ está contenido
  en `build-complete` (L735 en `build.yml`), que agrega los substages de seguridad/calidad/compilación.
  Su enforcement a nivel de merge exige un binding **independiente** al ruleset 21227644 (task 1.4 del change,
  pendiente de un run real + confirmación del owner); hasta entonces se reporta y no bloquea. Ver §29.6.
- `Governance: PR Body Lint` (emitido por `pr-metadata.yml`) se mantiene como required check independiente
  (no está en `ci.yml`, por lo que no puede agregarse a `CI Complete`).
- Integration ID: `15368` (origen: config del ruleset vía API).
- Los nombres DEBEN coincidir EXACTO con el `name:` del job (renombrar rompe el binding del ruleset).
- Integration ID para los 2 checks: `15368` (origen: config del ruleset vía API; no derivable de los workflows).
- Los nombres DEBEN coincidir EXACTO con el `name:` del job (renombrar rompe el binding del ruleset).

> **DEBT NOTE (API re-verificada 2026-10-23, change `ci-stage-aggregator-topology`):** el ruleset 21227644 exige
> **dos** contextos, no cinco. Consecuencias:
>
> - `Governance: PR Title Lint` (emitido por `pr-metadata.yml`) **no lo exige nada**: se reporta, pero un título
>   inválido no bloquea el merge por sí mismo.
> - `Verify Commit Signatures`, `Commit Lint (Conventional Commits)` y `DCO` tampoco son required individualmente: su
>   fuerza bloqueante llega SOLO a través de `Prebuild Governance Complete`, que los agrega en 2A.
> - `Prebuild Governance Complete` es por tanto el **único** camino de enforcement de gobernanza del repo: si deja de
>   reportar, la gobernanza deja de aplicarse en cualquier sitio.
>
> Corregir esto es una decisión de gobernanza sobre el ruleset, fuera del alcance de este change (no se ejecutó ningún
> `gh api PUT`).
>
> **Los 4 checks de gobernanza sin prefijo son la excepción documentada a la convención de prefijos por substage**
> (`Verify Commit Signatures`, `Commit Lint (Conventional Commits)`, `PR Title Lint`, `DCO`). Todos los demás jobs de
> `ci.yml` llevan el prefijo de su bloque (`Governance:`, `Quality:`, `Security:`, `Tests:`, `Build:`, `Prebuild … Complete`);
> esos 4 no lo llevan y **no deben añadírselo** (`Governance: PR Body Lint` sí lleva prefijo de bloque y también está
> exento de renombrar, porque está ligado al ruleset). El ruleset hace match por cadena exacta contra el `name:`: si el
> job se renombra y el
> ruleset no, el
> check requerido nunca se emite y el PR queda bloqueado indefinidamente con `Expected — Waiting for status to be
reported`, un mensaje que no sugiere en absoluto que la causa sea un nombre. Prefijarlos daría `Governance: DCO` en la
> UI —ganancia estética— a cambio de arriesgar el merge de todo el equipo, porque el ruleset protege `main`.
>
> Consecuencia práctica: un PR que renombre cualquiera de estos 4 debe actualizar el ruleset **en la misma operación**,
> y no puede quedar un commit donde el YAML y el ruleset discrepen. La protección clásica de `main` tiene
> `required_status_checks.contexts: []`, así que **no existe ningún otro binding**: fuera de estos 4, renombrar es
> seguro. Verificado contra la API del ruleset el 2026-10-03 (change `ci-job-naming-normalization`, archivado).

### 3.3 CI gate (ci.yml) — jobs habilitados hoy

**Triggers:** `pull_request` main + `merge_group`

> **✅ Merge queue ACTIVA (API re-verificada 2026-11-06):** el ruleset 21227644 incorpora la regla `merge_queue`, así
> que `merge_group` **sí se dispara** al encolar un PR (ver §5.3). Los required checks se evalúan contra el commit
> sintético de la cola, y ambos productores los reportan ahí: `Prebuild Governance Complete` corre en `merge_group`
> (tolera el skip de `sast`, que sigue siendo PR-only) y `pr-metadata.yml` emite `Governance: PR Body Lint` con el
> no-op explícito de su rama `merge_group`. Consecuencia operativa: **todo required check debe seguir reportando en
> `merge_group`** — uno que no lo haga deja la entrada encolada hasta el timeout.

| Job                                                                                      | name (exacto)                                                                         | Required?                                                             | continue-on-error?                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| repo-discovery                                                                           | Detect Changes                                                                        | N/A (no check)                                                        | -                                                                                                                                                                                                                                                                                                                                                                                                                            |
| verify-signatures                                                                        | **Verify Commit Signatures**                                                          | ❌ (no bound; bloquea vía `Prebuild Governance Complete`)             | ❌                                                                                                                                                                                                                                                                                                                                                                                                                           |
| toolchain-verify                                                                         | **Toolchain Verify**                                                                  | ❌ (bloquea vía `Prebuild Governance Complete`)                       | ❌ (`toolchain-audit.mjs`: invocaciones fuera de Mise + `npm install` / `mise install` sin `--locked`)                                                                                                                                                                                                                                                                                                                       |
| commit-lint                                                                              | **Commit Lint (Conventional Commits)**                                                | ❌ (no bound; bloquea vía `Prebuild Governance Complete`)             | ❌                                                                                                                                                                                                                                                                                                                                                                                                                           |
| pr-title-lint (en `pr-metadata.yml`)                                                     | **PR Title Lint**                                                                     | ❌ (**no lo exige nada** — DEBT NOTE §3.2)                            | ❌ (bloqueante desde 2026-08-31; emigrado de `ci.yml` 2026-10-20)                                                                                                                                                                                                                                                                                                                                                            |
| pr-body-lint (en `pr-metadata.yml`)                                                      | **Governance: PR Body Lint**                                                          | ✅ ruleset (FASE 3, 2026-10-22)                                       | ❌ (blocking desde su 1er commit)                                                                                                                                                                                                                                                                                                                                                                                            |
| dco                                                                                      | **DCO**                                                                               | ❌ (no bound; bloquea vía `Prebuild Governance Complete`)             | ❌ (bloqueante desde 2026-08-31)                                                                                                                                                                                                                                                                                                                                                                                             |
| prebuild-governance-complete                                                             | Prebuild Governance Complete                                                          | ✅ ruleset                                                            | ❌ (agrega `verify-signatures`, `commit-lint`, `dco`, `sast`; `if: always()` — SIN gate `CI_MINIMAL` desde `ci-gaps-priority-1-2`, task 2.4)                                                                                                                                                                                                                                                                                 |
| dependency-review                                                                        | Security: Dependency Review                                                           | ❌                                                                    | ❌                                                                                                                                                                                                                                                                                                                                                                                                                           |
| sast                                                                                     | **Governance: SAST (Semgrep)**                                                        | ❌                                                                    | ❌ (FASE 2 blocking desde 2026-10-20; 5ª entrada de `prebuild-governance-complete.needs`)                                                                                                                                                                                                                                                                                                                                    |
| zombie-workflow-guard                                                                    | Zombie Workflow Guard                                                                 | ❌                                                                    | ❌                                                                                                                                                                                                                                                                                                                                                                                                                           |
| client-lint                                                                              | Quality: Client Lint                                                                  | ❌                                                                    | ❌                                                                                                                                                                                                                                                                                                                                                                                                                           |
| server-lint                                                                              | Quality: Server Lint                                                                  | ❌                                                                    | ❌                                                                                                                                                                                                                                                                                                                                                                                                                           |
| client-format-check                                                                      | Quality: Client Format                                                                | ❌                                                                    | ✅ (bloquea; server-format-check sigue `if: false`)                                                                                                                                                                                                                                                                                                                                                                          |
| client/server-typecheck                                                                  | Quality: Client/Server TypeCheck                                                      | ❌                                                                    | ✅ activos y bloqueantes (change `quality-gates`, 2026-09-26: tsconfigs mínimos, sin `\|\| echo`)                                                                                                                                                                                                                                                                                                                            |
| server-complexity                                                                        | Quality: Server Complexity                                                            | ❌                                                                    | ✅ activo y bloqueante sin `--rule` (change `quality-gates`, 2026-09-26)                                                                                                                                                                                                                                                                                                                                                     |
| docs-validation                                                                          | Quality: Docs Validation (advisory)                                                   | ❌                                                                    | ✅ advisory (`continue-on-error: true` + reporte; NO en `needs` del agregador — fase 1)                                                                                                                                                                                                                                                                                                                                      |
| test-unit-client / test-unit-server / client-coverage / server-coverage / property-tests | Tests: Unit - Client/Server · Quality: Client/Server Coverage · Tests: Property Tests | ❌ (no bound; bloquean vía `prebuild-tests-complete` → `ci-complete`) | ❌ (FASE 2 blocking desde 2026-10-29, change `ci-testing-gate-promotion`: retirado el job-COE de los 5)                                                                                                                                                                                                                                                                                                                      |
| client-build / server-build                                                              | Build: Client / Build: Server                                                         | ❌                                                                    | N/A (`if: false && <predicado>`; `needs` = los 4 agregadores prebuild, no jobs individuales — `ci-stage-aggregator-topology`)                                                                                                                                                                                                                                                                                                |
| sonarqube, e2e, server-format-check                                                      | Quality/Tests                                                                         | ❌                                                                    | Sonar: skip por `SONAR_ENABLED`/fork autorizado; e2e y server-format-check `if: false` (ver agregadores abajo)                                                                                                                                                                                                                                                                                                               |
| client-import-bounds                                                                     | Quality: Client Import Bounds                                                         | ❌                                                                    | ✅ activo (change `import-boundaries`, 2026-09-25): gate `depcruise:client --output-type err --ignore-known` + report `err-html` con artefacto                                                                                                                                                                                                                                                                               |
| server-import-bounds                                                                     | Quality: Server Import Bounds                                                         | ❌                                                                    | ✅ activo (change `import-boundaries`, 2026-09-25): gate `depcruise:server --output-type err --ignore-known` + report `err-html` con artefacto                                                                                                                                                                                                                                                                               |
| client-complexity                                                                        | Quality: Client Complexity                                                            | ❌                                                                    | ❌ — sin `--rule`; threshold 20 heredado de `eslint.config.js` (2026-09-23)                                                                                                                                                                                                                                                                                                                                                  |
| server-complexity                                                                        | Quality: Server Complexity                                                            | ❌                                                                    | N/A (`if: false`); contenido corregido sin `--rule` (2026-09-23)                                                                                                                                                                                                                                                                                                                                                             |
| client-dead-code                                                                         | Quality: Client Dead Code                                                             | ❌                                                                    | ✅ `continue-on-error: true`; `knip --workspace=apps/client` desde la raíz (2026-09-23)                                                                                                                                                                                                                                                                                                                                      |
| server-dead-code                                                                         | Quality: Server Dead Code                                                             | ❌                                                                    | ✅ `continue-on-error: true`; `knip --workspace=apps/server` desde la raíz (2026-09-23)                                                                                                                                                                                                                                                                                                                                      |
| snapshot-update-gate (G2 snapshot-gates, blocking a nivel job)                           | Prebuild: Snapshot Update Gate                                                        | ❌                                                                    | ❌ (sin COE; en `prebuild-tests-complete.needs` desde 2026-10-30; corre en TODOS los PRs — higiene de repo)                                                                                                                                                                                                                                                                                                                  |
| client-snapshot-size (G4+G5 snapshot-gates, PROMOVIDO a blocking)                        | Prebuild: Client Snapshot Size                                                        | ❌                                                                    | ✅ sin COE; `snapshot:size-check` (eslint `vitest/no-large-snapshots` scoped `.snap`, `--max-warnings 0` → exit 1 en findings) + `snapshot:orphan-check`; EN `prebuild-tests-complete.needs` (promoción definitiva, sin ventana advisory). Inline (`*.ui.test.jsx`) bloqueado vía `client-lint` (regla en `error`) (change `snapshot-gates`, 2026-10-30)                                                                     |
| lockfile-audit (SCA lockfile CVE, FASE 2 blocking)                                       | Security: Lockfile Audit                                                              | ❌                                                                    | ✅ sin COE (FASE 2 blocking activa 2026-11-10); artifact 14d; EN `prebuild-security-complete.needs` desde Phase 0 (change `prebuild-security-aggregator-strict`; origin `sca-lockfile-compliance`)                                                                                                                                                                                                                           |
| checkov-iac (IaC policy, advisory FASE 1)                                                | Security: Checkov IaC (advisory, FASE 1)                                              | ❌                                                                    | ✅ job-COE + `soft_fail`; política `.checkov.yml`; artifact 14d; EN el agregador desde Phase 0 (`prebuild-security-aggregator-strict`)                                                                                                                                                                                                                                                                                       |
| containerfile-lint (Hadolint, advisory FASE 1)                                           | Security: Containerfile Lint (advisory, FASE 1)                                       | ❌                                                                    | ✅ job-COE; política `.hadolint.yaml`; SARIF `category: hadolint` + artifact 14d (change `containerfile-lint`, 2026-09-28)                                                                                                                                                                                                                                                                                                   |
| actionlint-advisory (SARIF, FASE 2 blocking)                                             | Security: ActionLint (SARIF)                                                          | ❌                                                                    | ✅ sin COE (FASE 2 blocking 2026-11-10; uploads step-COE); plantilla versionada `.github/actionlint-sarif.tmpl` como `-format`; ÚNICA capa de lint de workflows — no existe job `actionlint` bloqueante (corregido 2026-10-23, `ci-stage-aggregator-topology`)                                                                                                                                                               |
| zizmor-advisory (unpinned-uses, FASE 2 blocking)                                         | Security: Zizmor (unpinned-uses)                                                      | ❌                                                                    | ✅ sin COE (FASE 2 blocking 2026-11-10; gate scopeado a `unpinned-uses`); `setup-uv` SHA-pinned + `uvx zizmor@1.30.1` + version check; política `.github/zizmor.yml` incondicional (mismo change)                                                                                                                                                                                                                            |
| typosquat-guarddog (GuardDog v3.2.0, advisory FASE 1)                                    | Security: Typosquat GuardDog (advisory, FASE 1)                                       | ❌                                                                    | ✅ job-COE; wrapper único `scripts/guarddog-verify.sh` (pin + devDeps + sandbox); SARIF `category: guarddog` + artifact 14d (change `typosquatting-detection`)                                                                                                                                                                                                                                                               |
| build-security-complete (build.yml)                                                      | Build Security Complete                                                               | ❌                                                                    | N/A (`if: always()`) — agregador de seguridad de STAGE 3; `needs: [image, attest, trivy]`; veredicto ESTRICTO en `scripts/ci/stage-aggregator-verdict.mjs` (modo `build-security`); skips autorizados: `trivy` en `pull_request` y `attest` en `pull_request`/`merge_group`; enforcement vía required check independiente (§29.6)                                                                                            |
| artifact-content-validation (build.yml)                                                  | Build: Artifact Content Validation                                                    | ❌                                                                    | ✅ sin COE — contenido/estructura de la imagen con container-structure-test 1.22.1 (`--driver tar`, sin daemon Docker); config `apps/server/cst-config.yaml` + glob sweep; artifact 7d (change `ci-artifact-content-validation`, 2026-12-03)                                                                                                                                                                                 |
| build-quality-complete (build.yml)                                                       | Build Quality Complete                                                                | ❌ (no bound)                                                         | N/A (`if: always()`) — agregador de CALIDAD de STAGE 2; `needs: [image, artifact-content-validation, oci-labels-version-coherence, image-layer-efficiency]`; veredicto ESTRICTO en `scripts/ci/stage-aggregator-verdict.mjs` (modo `build-quality`): ningún skip autorizado; enforcement pendiente de required check (§29.7)                                                                                                 |
| oci-labels-version-coherence (build.yml)                                                 | Build: OCI Labels & Version Coherence                                                 | ❌                                                                    | ✅ sin COE — `scripts/ci/verify-image-metadata.mjs`: version.json vs commit en todos los eventos; labels OCI vs commit/version.json/tag con imagen publicada (pull por digest; en PRs solo version.json) (change `ci-oci-labels-coherence`, 2026-12-03)                                                                                                                                                                      |
| image-layer-efficiency (build.yml)                                                       | Build: Image Layer Efficiency (dive)                                                  | ❌                                                                    | ✅ sin COE — eficiencia de capas con dive 0.13.1 (`aqua:wagoodman/dive` en `mise.toml`/`mise.lock`); reglas en `.dive-ci` (0.9 / 50MiB / 0.2); `--source docker-archive` sobre el tar de buildx del job (sin daemon Docker); gate `--ci` + informe `--json` aparte (`--ci --json` sale 0 sin evaluar reglas); artifacts 7d; umbrales sin calibrar (change `ci-image-layer-efficiency`, 2026-12-03)                           |
| build-complete                                                                           | Build Complete                                                                        | ❌                                                                    | N/A (`if: always()`) — agregador de STAGE 3; `needs: [client-build, server-build]`                                                                                                                                                                                                                                                                                                                                           |
| postbuild-tests-complete                                                                 | Postbuild Tests Complete                                                              | ❌                                                                    | N/A (`if: always()`) — agregador STAGE 4 (testing); `needs: [repo-discovery, build-complete, test-integration, test-smoke, e2e]`; veredicto ESTRICTO desde `ci-gaps-priority-1-2` (G2+G3) en `scripts/ci/stage-aggregator-verdict.mjs` (testeado por `npm run test:scripts`): falla `failure`/`cancelled`/`skipped` no autorizado (solo `test-integration`/`test-smoke` fuera de `server`/`shared`, y `e2e` por `if: false`) |
| postbuild-security-complete                                                              | Postbuild Security Complete                                                           | ❌                                                                    | N/A (`if: always()`) — agregador STAGE 4 (security, change `postbuild-security-aggregator`); `needs: [repo-discovery, build-complete, security-functional, schemathesis-blackbox, zap-baseline, image-secret-scan, container-hardening]`; veredicto ESTRICTO (modo `postbuild-security`) con skip autorizado solo si no cambió `server`/`shared`                                                                             |
| postbuild-analysis-complete                                                              | Postbuild Analysis Complete                                                           | ❌                                                                    | N/A (`if: always()`) — agregador STAGE 4 (analysis); `needs: [repo-discovery, build-complete, client-sonarqube, server-sonarqube]`; veredicto ESTRICTO con skip autorizado solo si el área no cambió, `SONAR_ENABLED != 'true'` o el PR viene de un fork (change `ci-stage4-sonar-quality-gate`)                                                                                                                             |
| ci-complete                                                                              | CI Complete                                                                           | ❌ (no bound)                                                         | N/A (`if: CI_MINIMAL != 'true'`); 10 `needs`: 4 subtage + 4 stage aggregators + zombie-guard + repo-discovery. Veredicto ESTRICTO desde `ci-gaps-priority-1-2` (G2+G3): `failure`/`cancelled`/`skipped` fallan                                                                                                                                                                                                               |

> **Colocación física del bloque security 2C (change `ci-security-substage-alignment`, 2026-09-30):** los 9 jobs de
> security (`dependency-review`, `secrets`, `scancode-license-pr-diff`, `lockfile-audit`, `checkov-iac`,
> `containerfile-lint`, `actionlint-advisory`, `zizmor-advisory`, `typosquat-guarddog`) están definidos consecutivamente
> en `ci.yml` entre el header `# SUBSTAGE 2C: SECURITY` y `docs-validation`, en el orden del diagrama §23.3. Esta tabla
> es semántica (por categoría), no de orden físico. Desviación documentada: el lint de workflows vive SOLO en 2C security
> (`actionlint-advisory`, blocking desde 2026-11-10); no existe job `actionlint` bloqueante separado en 2B (fila
> fantasma eliminada 2026-10-23).
> La capa de pipeline config complementaria es `zizmor-advisory` (unpinned-uses). Los 3 jobs
> advisory fueron reubicados desde la zona quality (movimiento puro, sin cambios de semántica; evidencia byte-a-byte en
> el change). En la misma pasada (D8) `docs-validation` — job quality advisory preexistente que había quedado
> físicamente al cierre del stage 2 — se reubicó a 2B quality (tras `openspec-validate`), de modo que los 9 jobs de
> security quedan consecutivos (dependency-review … typosquat-guarddog) sin jobs quality intercalados en el bloque
> original del change; cambios posteriores (ci-shifting-left) insertaron el bloque 2B completo entre el header 2C y
> el banner STAGE 3, por lo que la afirmación "exactamente los 9 jobs entre header 2C y banner STAGE 3" ya no es
> válida en el layout actual.
>
> **Path-scoping de los 2 lint activos (change `ci-prebuild-quality-lint`, MERGED 2026-09-17 vía PRs
> #127/#128/#129):** `client-lint` → `if: needs.repo-discovery.outputs.client == 'true' && github.event_name ==
'pull_request'`; `server-lint` → idem con `outputs.server`. Standalone (sin gate `CI_MINIMAL`), NO required por el
> ruleset. El `outputs.shared` que la nota original atribuía a `actionlint` hoy no gatea ningún job de lint de
> workflows.

**Agregadores de Stage 9 (`deploy.yml`, change `cd-stage9-aggregator-topology`):** región `STAGE 9 AGGREGATORS`;
modos en `scripts/ci/stage-aggregator-verdict.mjs` con skip set vacío (ningún skip autorizado: Stage 9 es el gate
final antes de producción). `if: always()`, `timeout-minutes: 5`.

| Job (`deploy.yml`)   | name (exacto)                | needs                                                                                       | Modo                 | Estado actual                                                                                                                                                            |
| -------------------- | ---------------------------- | ------------------------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `stage9-testing`     | Stage 9 Testing Complete     | `cd-stage9-acceptance-verification`                                                         | `stage9-testing`     | Activo (`cd-stage9-acceptance-verification`); `cd-stage9-evidence-archive` vive en `stage9-governance` cuando aterrice (sin duplicar el archive)                         |
| `stage9-performance` | Stage 9 Performance Complete | `cd-stage9-performance-verification`                                                        | `stage9-performance` | Activo: verificación del record de performance de Stage 8 (`cd-stage9-performance-verification`, fail-closed: integridad, enlace, soak, baseline, veredicto)             |
| `stage9-governance`  | Stage 9 Governance Complete  | `cd-stage9-evidence-archive`, `cd-stage9-governance-gate`                                   | `stage9-governance`  | Activo: archive + governance gate A→B→C fail-closed (`cd-stage9-governance-gate`); el approval humano (`stage9-approval-gate.yml`, workflow_dispatch) alimenta la fase B |
| `stage9-security`    | Stage 9 Security Complete    | `cd-stage9-policy-waf-ingress`, `cd-stage9-security-gate`, `cd-stage9-pentest-verification` | `stage9-security`    | Activo: policy WAF Ingress + security gate (DAST + Prowler) + pentest evidence verification (condicional, fail-closed)                                                   |
| `stage9-complete`    | Stage 9 Complete             | `stage9-testing`, `stage9-performance`, `stage9-governance`, `stage9-security`              | `stage9-complete`    | Enganchado a `deploy-production.needs` (el deploy a producción no procede si un agregador de Stage 9 falla)                                                              |

### 3.3.1 Convención de nombres de job por bloque (change `ci-job-naming-normalization`, archivado 2026-10-03)

El `name:` de un job es su interfaz humana: es lo que se lee en la pestaña Checks del PR. La convención del repo es
que ese nombre **empiece por el prefijo del bloque al que pertenece el job**, para que un lector sepa a qué capa
pertenece un check sin abrir el YAML.

| Bloque físico en `ci.yml` | Prefijo               | Jobs                                                                                                       | Incumplen |
| ------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------- | --------- |
| ENTRY                     | (ninguno)             | `repo-discovery`                                                                                           | n/a\*     |
| SUBSTAGE 2A GOVERNANCE    | `Governance:`         | `sast`                                                                                                     | 0         |
| SUBSTAGE 2B CODE QUALITY  | `Quality:`            | 16 jobs                                                                                                    | 0         |
| SUBSTAGE 2D UNIT TESTING  | `Tests:`              | `test-unit-client`, `test-unit-server`, `client-coverage`, `server-coverage`, `property-tests`             | 0         |
| SUBSTAGE 2C SECURITY      | `Security:`           | 9 jobs                                                                                                     | 0         |
| STAGE 3 BUILD             | `Build:`              | `client-build`, `server-build`                                                                             | 0         |
| STAGE 4 POST-BUILD        | `Quality:`            | sonarqube (2), coverage (2)                                                                                | 0         |
| TESTS post-build          | `Tests:`              | `e2e`, `test-integration`, `test-smoke`                                                                    | 0         |
| SUBSTAGE AGGREGATORS      | `Prebuild … Complete` | `prebuild-{governance,quality,security,tests}-complete`                                                    | 0         |
| STAGE AGGREGATORS         | `<Stage> Complete`    | `build-complete`, `postbuild-tests-complete`, `postbuild-security-complete`, `postbuild-analysis-complete` | 0         |
| STAGE 3 SECURITY AGG.     | `Build … Complete`    | `build-security-complete` (`build.yml`)                                                                    | 0         |

\* **Excepciones por rol, no por descuido.** Hay cuatro categorías de jobs que legítimamente no llevan prefijo de bloque:

1. **Los atados al ruleset 21227644** (`Verify Commit Signatures`, `Commit Lint (Conventional Commits)`,
   `PR Title Lint`, `DCO` y `Governance: PR Body Lint` — FASE 3 completada el 2026-10-22). Intocables mientras el
   ruleset los liga — ver §3.2.
2. **ENTRY** (`repo-discovery` → `Detect Changes`): es el path-filter que decide qué corre; es anterior a todos los
   substage, no pertenece a ninguno.
3. **GUARDS** (`zombie-workflow-guard` → `Zombie Workflow Guard`): aserción transversal sobre el propio repo, no
   pertenece a ningún substage.
4. **El agregador raíz** (`ci-complete` → `CI Complete`): por definición no pertenece a un substage. Los agregadores
   de substage sí llevan el patrón `Prebuild <Substage> Complete`.
5. **El agregador de seguridad de STAGE 3** (change `ci-build-security-aggregator`): `build-security-complete` →
   `Build Security Complete` en `build.yml`. Sigue la misma familia que los de stage (`<Stage> … Complete`) pero
   agrega **solo** los controles de seguridad del stage, no el stage entero; detalle y limitación cross-workflow en
   §29.6.
6. **Los 3 agregadores de stage** (change `ci-stage-aggregator-topology`): `build-complete` → `Build Complete`
   (STAGE 3), `postbuild-tests-complete` → `Postbuild Tests Complete` y `postbuild-analysis-complete` →
   `Postbuild Analysis Complete` (las dos ramas de STAGE 4). **Son hermanos de STAGE, no de substage:** el prefijo
   `Prebuild` nombra un substage de STAGE 2, y anteponerlo a un veredicto de STAGE 3/4 lo metería en la familia
   a la que no pertenece. Sus ids **no** se renombran por esta convención.

Los ids (`test-unit-client`, `client-build`, …) **no** se renombran: son el contrato que referencian los `needs:` del
agregador y los informes de fallo. El `name:` es lo que ve el humano; el `id:` es lo que consume la máquina.

> **Gotcha YAML:** un valor con `:` sin comillas rompe el mapeo (`actionlint` lo reporta como `Nested mappings are not
allowed in compact mappings`). Todos los nombres con prefijo llevan comillas simples: `name: 'Tests: Unit - Client'`.

### 3.4 Pipelines

> **Estado real del toggle GitHub — snapshot 2026-10-18, NO normativo** (un `gh workflow enable`/`disable` posterior no
> invalida esta tabla; re-auditar con §2): **8 workflows activos** (`ci`, `security`, `scheduled-security`,
> `dependabot-updates`, `opencode-review`, `flaky-weekly`, `nightly-full-suite`, `order-dependence-audit`) y **4
> `disabled_manually`** (`release`, `preview`, `deploy`, `security-digest`). **+1 activo desde 2026-10-20:
> `pr-metadata`** (change `pr-metadata-workflow`) → **9 activos / 13 totales** — el snapshot fechado de arriba no se
> re-auditó vía API tras ese cambio. **+1 desde 2026-11-07: `pbt-nightly`** (change `pbt-hardening`) → **14 totales**
> cuando se mergee; todavía no aparece en el registro de GitHub porque el archivo vive sólo en la rama del change.
> **+2 desde 2026-12-10 (changes `ci-stage5-publish-gate` / `ci-stage5-tag-immutability`): `stage5-packaging`**
> (`push` a main, activo al mergear) y **`tag-immutability-drift`** (cron diario). Un
> workflow `disabled_manually` es un
> interruptor a nivel de GitHub (Settings/Actions o API) que deshabilita el workflow **completo**: NO corre en ningún
> trigger (push/PR/cron/workflow_dispatch), aunque el archivo exista y su YAML tenga `on:` válido. Esto es
> **independiente** de los gates `if:` internos (§3.1). En la siguiente lista, cada pipeline indica su `on:` de fuente
> de verdad y su **estado toggle real**:

| Workflow                       | Triggers (`on:`)                            | Estado toggle GitHub                                   | Detalle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------ | ------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ci.yml**                     | `pull_request` main + `merge_group`         | ✅ **HABILITADO**                                      | Gate de gobernanza vivo. Emite `Prebuild Governance Complete`, que agrega los 3 checks de gobernanza de `ci.yml` (`Verify Commit Signatures`, `Commit Lint`, `DCO`) y es uno de los 2 required; el otro (`Governance: PR Body Lint`) lo emite `pr-metadata.yml`. + dependency-review + zombie-guard. Ver §3.3/§9.3                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **opencode-review.yml**        | PR main (`opened/synchronize/reopened`)     | ✅ **HABILITADO** (desde 2026-09-14)                   | Review IA advisory (NO required, `continue-on-error: true`). Steps inline (install binario v1.18.31 + `opencode github run`); composite action eliminada por bug rate-limit. Ver §9.3.8                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **security.yml**               | `workflow_call` + PR main + push main       | ✅ `active` (API 2026-09-25, change `secret-scanning`) | Dependency Scan SCA (Trivy), SAST (CodeQL), SBOM (Anchore). **Job `sbom`** (change `sbom-dependency-snapshot`, 2026-11-10): `anchore/sbom-action` con `dependency-snapshot: true` + `permissions: contents: write` (job-level) → sube el SBOM CycloneDX al **GitHub Dependency submission API** para que Dependabot vea transitivas (mejora de cobertura SCA sin coste). En PRs de **forks** el token es read-only → la submission degrada a `core.warning` (catch interno del action, el step NO falla; el artifact SBOM sí se genera). **El job `secrets` (Security: Secret Detection) migró a `ci.yml` substage 2C** (wireado a `prebuild-security-complete.needs`) — R1 operativo a nivel check (el check corre en PR y falla en rojo); el binding al ruleset (`required_status_checks`) está **pendiente** (task 6.2 declinada por el owner, 2026-11-08) → hoy el gate corre pero no bloquea merges por ruleset. `dependency-review` también vive en `ci.yml` (inline). Re-habilitado con `gh workflow enable` |
| **scheduled-security.yml**     | cron Mon 03:00 UTC                          | ✅ `active` (API 2026-09-25, change `secret-scanning`) | Gitleaks full-history JSON/SARIF + upload a Security tab (audit mode: hallazgos NO fallan el run, `continue-on-error: true`, pins `v8.30.1`). Job `notify-failure` arreglado: `if: always()` + condición sobre `needs.gitleaks-full-scan.outputs.*-outcome == 'failure'` (el `if: failure()` anterior era dead path porque los steps con `continue-on-error` dejan el job en success) — R2 operativo. **SBOM fuera de scope** de `sbom-dependency-snapshot`: este workflow usa `npm sbom` (sin capability de snapshot). Re-habilitado con `gh workflow enable`                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **security-digest.yml**        | cron Mon 03:00 UTC + `workflow_dispatch`    | ✅ `active` (API 2026-11-10; re-habilitado)            | SBOM (Anchore) + OSV Scanner + digest; cross-downloads Gitleaks artifact. **Job `sbom`** (change `sbom-dependency-snapshot`, 2026-11-10): `dependency-snapshot: true` + `permissions: contents: write` (job-level; corre solo en schedule/dispatch → nunca forks, token siempre write-capable) → alimenta el Dependency Graph semanal. El step OSV instala el **binario v2.5.0 con checksum SHA-256** (antes `google/osv-scanner-action@v2.5.0`, un `action.yml` raíz sin `runs:`) y `generate-security-digest.mjs` entiende la severidad de OSV v2; sin esos dos fixes el run programado fallaba en `Set up job`/`Generate Security Digest`. **Requiere merge a `main`** (el cron corre el YAML del default branch). Contiene job `notify-failure` (crea un GitHub Issue si falla).                                                                                                                                                                                                                                |
| **preview.yml**                | PR main + `workflow_dispatch`               | ⛔ `disabled_manually`                                 | Floci + Postgres emulación backend validation + PR comment (Vercel URL + backend status). NO required status check                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **deploy.yml**                 | push main                                   | ⛔ `disabled_manually`                                 | Phase 1 `docker-build` siempre (Floci + Postgres, prisma migrate, health 200/503, smoke). Phase 2 `ecr-push` + `deploy-staging` + `deploy-production` gated por `vars.AWS_ROLE_ARN != ''` (si no, 3 jobs "skipped" explícitos `ecr-push-skipped`, `deploy-staging-skipped`, `deploy-production-skipped` que reportan notice visible, exit 0 — no "silent failure"). Targets ECR + ECS Fargate. **0 environments definidos en GitHub**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **release.yml**                | push main                                   | ⛔ `disabled_manually`                                 | `changesets/action@v2.1.2` (pin exacto, 2026-09-22) + `@changesets/cli` v3, modo API (`push-with-git-cli: false`, auto-firma web-flow) + GitHub App token vía input `github-token` (`secrets.APP_ID`, `APP_PRIVATE_KEY`) + re-verifica firma del tip de main. **Historial:** pin `@v2` roto 2026-08-12→2026-09-21 (action v2 exige CLI v3; repo usaba v2 — runs `32609462623`/`32609700337` fallidos) → reparado con pin `@v1.9.0` (`ci-release-action-v2-fix`) → migrado a la pareja soportada v2↔CLI v3 (`ci-changesets-cli-v3-upgrade`: `privatePackages: true` por #2186, `changeset git-tag` por #2128, exit-1 no-op aceptado por #1860). **SUPERADO por `ci-stage5-versioning`**: el versionado real es el job `version` de `stage5-packaging.yml` (§29.12); NO habilitarlo (doble release). Se conserva por las specs que lo gobiernan y por su escaneo full-history pre-release                                                                                                                             |
| **stage5-packaging.yml**       | push main + `workflow_dispatch`             | ✅ `active` al mergear (nuevo)                         | Stage 5 PACKAGING activo (change `ci-stage5-publish-gate`): `transfer-gate` → `publish` (promoción por digest del candidato `candidate-sha-<short>` al tag inmutable `sha-<short>`; fallback tar) → `digest-gate` → `publish-attest` → `self-check` → `version` (semantic-release + alias en GHCR), con agregadores `stage5-packaging-complete`, `stage5-security-complete` y `artifact-complete`. Detalle: §29.11/§29.12/§29.14                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **tag-immutability-drift.yml** | cron diario 04:00 UTC + `workflow_dispatch` | ✅ `active` al mergear (nuevo)                         | Detección de mutación de tags de release (change `ci-stage5-tag-immutability`): compara cada `vX.Y.Z` con el tag inmutable `sha-<short>` del mismo commit y los alias `X.Y` con el último patch estable. Solo emite `::warning::` (no bloquea). Además verifica GitHub Immutable Releases (change `ci-stage5-immutable-releases`, fail-closed en 404; 401/403 = unknown warning) y el job `ruleset-config-drift` (change `ci-ruleset-config-drift-guard`, gated por `vars.RULESET_GUARD_ENABLED`) aserta que el ruleset de tags ≡ `buildTagRuleset()` y abre/cierra un issue `ruleset-drift`. Detalle: §29.13                                                                                                                                                                                                                                                                                                                                                                                                       |

> **Implicación operativa (actualizado 2026-11-10):** mientras `deploy`, `release` y `preview` sigan
> `disabled_manually`, un push a `main` **solo** dispara `ci.yml` (gobernanza) en push; en PR a `main` disparan
> `ci.yml` + `opencode-review.yml` (advisory, NO required). No corren deploy/release/preview ni en push ni en cron;
> `security-digest` corre solo por cron/dispatch (nunca en push/PR).
> Para activar cualquiera de los 3 restantes: GitHub UI → Actions → workflow → Enable, o `gh workflow enable <file>`.
> Esta es la causa **adicional** a los gates `if:` internos por la que hoy "no pasa nada" más allá del gate de
> gobernanza (+ review IA advisory en PRs). `ci-enterprise.yml` ya no aparece en el registro (retirado).

### 3.5 GitHub config actual

> **Auditoría API 2026-10-18** (read-only `gh api`, 0 modificaciones): hechos **estables** de configuración +
> **snapshot fechado NO normativo** del bypass y del inventario de workflows. Un `gh workflow enable`/`disable`
> posterior no invalida este bloque; re-auditar con §2. La inexistencia de `ISSUE_TEMPLATE/` sigue vigente.

**Repo:** PUBLIC · **Default branch:** `main` · **Webhooks:** 0 · **Environments:** 0

**Inventario de workflows — snapshot 2026-10-18, NO normativo (8 activos / 4 `disabled_manually`):**

- ✅ **Activos (8 en el snapshot 2026-10-18):** `ci`, `security`, `scheduled-security`, `dependabot-updates`,
  `opencode-review`, `flaky-weekly`, `nightly-full-suite`, `order-dependence-audit`
- ✅ **+1 activo desde 2026-10-20:** `pr-metadata` (`.github/workflows/pr-metadata.yml`, change
  `pr-metadata-workflow`) → **9 activos / 13 totales**
- ⛔ **`disabled_manually` (3, API 2026-11-10):** `release`, `preview`, `deploy` — `security-digest` re-habilitado
  ese día (el snapshot del 2026-10-18 lo listaba como deshabilitado).
- `ci-enterprise.yml` **ya no aparece en el registro** (ni existe en el repo); su inventario previo queda como
  histórico y no se mantiene en este documento.

**Ruleset 21227644 `Main Branch Protection`** (active, enforcement, ~DEFAULT_BRANCH; nombre actual desde
`updated_at=2026-09-02`, antes `Pre-Merge Governance Gate`):

- **6 reglas** (ID 21227644). Bypass **snapshot 2026-10-18, NO normativo**: `bypass_actors` = un actor
  `RepositoryRole` con `actor_id 5` en modo `pull_request` y `current_user_can_bypass: pull_requests_only` (el bypass
  opera **solo vía PR**, nunca como push directo sin firma). La existencia, el modo y el actor se re-auditan con §2.
  Las reglas estables son:
  - `deletion` + `non_fast_forward` + `required_signatures`
  - `required_status_checks`: strict=true, **2 checks** (los 2 de §3.2), ambos con `integration_id=15368`
  - `pull_request`: `required_approving_review_count=1`, `dismiss_stale_reviews_on_push`, `require_code_owner_review`,
    `require_last_push_approval`, `required_review_thread_resolution`,
    `required_extra_approval_for_unattributed_changes`, `allowed_merge_methods: merge/squash/rebase`
  - `required_linear_history`

**Classic branch protection (overlap heredado en main):** checks vacíos, 0 reviews,
`required_signatures.enabled=false`, `linear_history=true`, `block_creations=true`,
`required_conversation_resolution=true`, `enforce_admins=false`.
**Ruleset es el enforcer real**; classic es legacy overlap → deuda.

**Merge settings:**

- `squash_merge_commit_title=PR_TITLE`, `squash_merge_commit_message=COMMIT_MESSAGES` (preserva DCO trailers en PRs 1
  commit; gotcha multi-commit: subjects list puede omitir bodies)
- `merge_commit_title=MERGE_MESSAGE`, `merge_commit_message=PR_TITLE`
- `allow_squash=merge/rebase=true`, `allow_auto_merge=false`, `delete_branch_on_merge=false`, `allow_forking=true`

**Actions permissions:** default=read, `can_approve_pull_request_reviews=false`, `allowed_actions=all`,
`sha_pinning_required=false` (el pinning por SHA ya se aplica por convención en todo el repo; faltan allow-list y el
setting de enforcement — ver §5.4).

**Secrets (5):** `APP_ID`, `APP_PRIVATE_KEY`, `APP_SSH_KEY`, `APP_SSH_PUB`, `GIT_LEAKS`
**Vars (1):** `CI_MINIMAL=false` (flip desde `true` el 2026-09-17 por change `ci-prebuild-quality-lint`, task 8;
verificado vía `gh api` mismo día — ver §5.5)

**GHAS/secret scanning/dependabot security updates:** secret scanning + push protection **ENABLED** (2026-11-08,
repo público, gratis). GHAS (CodeQL) y dependabot security updates siguen DISABLED. dependency-review@v5 funciona
hoy; si repo → privado requiere GHAS.

**CODEOWNERS:** core-team default + frontend/backend/devops/qa/architects por path → ruleset
`require_code_owner_review=true`.

**dependabot.yml:** 3 ecosistemas (npm, github-actions, docker), schedule weekly Mon 03:00 UTC, prefixes `fix`/`ci`,
grouping minor+patch, cooldown (7 días npm, 3 días el resto), limit 10. Detalle y rutina mensual en §5.8.

## 4. Arquitectura — flujo por trigger

```mermaid
flowchart TD
    PR[("pull_request → main")] --> CI_GATE[ci.yml: Gate Governance]
    PR --> PREVIEW[preview.yml: Backend Validation]
    PR --> SECURITY_PR[security.yml: Security Pipeline]

    PUSH[("push → main")] --> DEPLOY[deploy.yml: CD Pipeline]
    PUSH --> RELEASE[release.yml: Release]

    CRON[("cron Mon 03:00 UTC")] --> SCHED_SEC[scheduled-security.yml]
    CRON --> SEC_DIGEST[security-digest.yml]

    subgraph CI_GATE [ci.yml — Gate Governance]
        RD[repo-discovery: Detect Changes]
        VS[verify-signatures: Verify Commit Signatures ⭐]
        CL[commit-lint: Commit Lint (Conventional Commits) ⭐]
        DCO[dco: DCO ⭐]
        DR[dependency-review: Security: Dependency Review]
        ZWG[zombie-workflow-guard: Zombie Workflow Guard]
        Q_DISABLED["⚠️ Quality/Build/Tests (if: false)"]
        CC[ci-complete: CI Complete ⏸️]
    end

    subgraph PR_METADATA_GOV [pr-metadata.yml — PR Metadata Governance (change pr-metadata-workflow)]
        PTL["pr-title-lint: PR Title Lint ⭐"]
        PBL["pr-body-lint: Governance: PR Body Lint ⭐"]
    end

    subgraph PREVIEW [preview.yml — Preview Validation]
        PV[preview: Preview Validation]
        FL[Floci + Postgres (ephemeral)]
        SMOKE[Smoke Tests vs AWS Emulated]
        COMMENT[PR Comment: Vercel URL + Backend Status]
    end

    subgraph SECURITY_PR [security.yml — Security Pipeline]
        DS[dependency-scan: Trivy SCA]
        SAST[SAST: CodeQL]
        SEC[secrets: Gitleaks OSS + Licensed]
        SBOM[SBOM: Anchore]
    end

    subgraph DEPLOY [deploy.yml — CD Pipeline]
        DB[docker-build: Build & Validate Image ✅]
        FL2[Floci + Postgres (ephemeral)]
        MIG[Prisma Migrate Deploy]
        HC[Health Check 200/503]
        SMK[Smoke Tests]
        ECR[ecr-push: Push to ECR ⏸️]
        STG[deploy-staging: ECS Fargate Staging ⏸️]
        PRD[deploy-production: ECS Fargate Production ⏸️]
        SKIP["⏸️ Skipped - No AWS Config (3 jobs)"]
    end

    subgraph RELEASE [release.yml — Release]
        CHG[changesets/action: Version Packages]
        GHAPP[GitHub App Token: APP_ID + APP_PRIVATE_KEY]
        VERIFY[Verify Commit Signature (main tip)]
    end

    subgraph SCHED_SEC [scheduled-security.yml]
        GL[Gitleaks Full History Scan]
        SARIF[Upload SARIF → Security Tab]
    end

    subgraph SEC_DIGEST [security-digest.yml]
        SBOM2[SBOM: Anchore]
        OSV[OSV Scanner]
        DG[Digest Generator]
        DL[Download Gitleaks from sibling run]
        PR_COMMENT[PR Comment if Critical/High]
    end

    classDef required fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px;
    classDef nonblocking fill:#fff3e0,stroke:#ef6c00,stroke-width:2px;
    classDef skipped fill:#f5f5f5,stroke:#9e9e9e,stroke-width:1px,stroke-dasharray: 5 5;
    classDef always fill:#e3f2fd,stroke:#1565c0,stroke-width:2px;

    class VS,CL,PTL,DCO,PBL required;
    class DR,ZWG always;
    class Q_DISABLED,CC skipped;
    class DB,FL2,MIG,HC,SMK always;
    class ECR,STG,PRD,SKIP skipped;
```

**Leyenda:** ⭐ = Required status check (ruleset, todos **BLOCKING** desde 2026-08-31; `Governance: PR Body Lint`
se sumó el 2026-10-22) · ✅ = Siempre se ejecuta (Phase 1 deploy) · ⏸️ = Gated/Skipped (esperan `AWS_ROLE_ARN`
o `CI_MINIMAL != 'true'`)

> **⚠️ Lectura del diagrama (importante, verificado por API 2026-08-30; actualización `opencode-review.yml` → ACTIVE
> 2026-09-14):** el diagrama describe la **arquitectura por diseño** (cómo respondería cada pipeline a su trigger una
> vez habilitado). **En GitHub, 7 de los 9 workflows están `disabled_manually`** (§3.4/§3.5) — `ci.yml` (Gate
> Governance) está habilitado y responde a PR/push, y `opencode-review.yml` (review IA advisory) responde a PRs a
> `main` desde 2026-09-14. Los subgrafos `PREVIEW`, `SECURITY_PR`, `DEPLOY`, `RELEASE`, `SCHED_SEC`, `SEC_DIGEST` **no
> corren en la práctica** hasta que se re-habilite su workflow (UI → Actions → Enable o `gh workflow enable`). Esto es
> independiente de los gates `if:` internos (jobs Quality/Build/Test `if:false`, Phase 2 `AWS_ROLE_ARN`, `ci-complete`
> `CI_MINIMAL`).

### 4.1 Flujo de trabajo del equipo (hoy en adelante)

```mermaid
flowchart TD
    FB[Feature Branch] --> COMMITS[Commits firmados git commit -S ED25519]
    COMMITS --> CC[Conventional Commits commitlint]
    CC --> PR[Pull Request → main]
    PR --> GATE[2 checks requeridos + Review 1 aprobación]
    GATE --> CODEOWNERS[CODEOWNERS review por path]
    CODEOWNERS --> LAST_PUSH[Last-push approval requerido]
    LAST_PUSH --> THREADS[Thread resolution requerido]
    THREADS --> EXTRA[Extra approval si unattributed]
    EXTRA --> SQUASH[Squash Merge PR_TITLE + COMMIT_MESSAGES]
    SQUASH --> MAIN[(main)]
    MAIN --> DEPLOY[deploy.yml: docker-build siempre]
    MAIN --> RELEASE[release.yml: Changesets + verifica firma]
    DEPLOY --> PHASE2[Phase 2 ECR+ECS si AWS_ROLE_ARN]
```

## 5. Configuraciones de GitHub explicadas

### 5.1 Ruleset "Main Branch Protection" (ID 21227644; rename 2026-09-02)

| Regla                                              | Qué hace                                                              | Relación con workflows/jobs                                                                                                                          |
| -------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deletion`                                         | Bloquea eliminación de la rama                                        | Protección nativa                                                                                                                                    |
| `non_fast_forward`                                 | Bloquea force-push                                                    | Protección nativa                                                                                                                                    |
| `required_signatures`                              | Exige commits firmados y verificados                                  | `verify-signatures` valida `.commit.verification.verified == true`                                                                                   |
| `required_status_checks` (strict, 2)               | Exige 2 status checks exactos                                         | Jobs de `ci.yml` (`Prebuild Governance Complete`) y `pr-metadata.yml` (`Governance: PR Body Lint`) con names EXACTOS (§3.2). Renombrar rompe binding |
| `required_approving_review_count=1`                | Mínimo 1 aprobación                                                   | UI PR                                                                                                                                                |
| `dismiss_stale_reviews_on_push`                    | Push invalida reviews previas                                         | Nativo                                                                                                                                               |
| `require_code_owner_review=true`                   | Review de CODEOWNERS por path                                         | `CODEOWNERS` → teams                                                                                                                                 |
| `require_last_push_approval=true`                  | Push final debe aprobarse                                             | Previene merge sin último push visto                                                                                                                 |
| `required_review_thread_resolution=true`           | Hilos deben resolverse                                                | UI PR                                                                                                                                                |
| `required_extra_approval_for_unattributed_changes` | Commits sin autor → aprobación extra                                  | Edge case bots                                                                                                                                       |
| `allowed_merge_methods: merge/squash/rebase`       | Solo 3 métodos                                                        | Botones merge                                                                                                                                        |
| `required_linear_history`                          | Historial lineal                                                      | Impide merge commits no squash/rebase                                                                                                                |
| `bypass_actors` (snapshot 2026-10-18)              | Un actor `RepositoryRole` (`actor_id 5`), `bypass_mode: pull_request` | Bypass solo vía PR; nunca push directo sin firma. Re-auditar con §2                                                                                  |
| `current_user_can_bypass` (snapshot 2026-10-18)    | `pull_requests_only` para el usuario actual                           | No permite saltarse `required_signatures` por push directo                                                                                           |

> **DEBT NOTE (§5.1, API re-verificada 2026-10-23):** el ruleset exige **2** contextos
> (`Governance: PR Body Lint`, `Prebuild Governance Complete`), no 5. `Governance: PR Title Lint` no lo exige nada y
> los checks de firma/commit-lint/DCO solo bloquean a través de `Prebuild Governance Complete`. Detalle y consecuencias
> en el DEBT NOTE de §3.2. Ningún cambio de ruleset en `ci-stage-aggregator-topology`.
>
> **Rollback del binding de `Governance: PR Body Lint` (FASE 3, change `pr-metadata-workflow`) — procedimiento en
> papel, sin tocar workflows:** ese required check se revierte SOLO en el ruleset, vía **GET → modificar → PUT**
> (nunca `PATCH`: reemplaza el array `rules` completo y descarta silenciosamente el resto). Con esto los PRs exigirían
> únicamente `Prebuild Governance Complete`; `pr-metadata.yml` sigue emitiendo ambos contextos (emisión ≠ exigencia)
> y no requiere ningún cambio (rollback verificado en papel — task 4.6):
>
> ```bash
> gh api repos/{owner}/{repo}/rulesets/21227644 > ruleset.json
> # editar ruleset.json → required_status_checks.contexts: quitar "Governance: PR Body Lint" (queda 1 contexto)
> gh api -X PUT repos/{owner}/{repo}/rulesets/21227644 --input ruleset.json
> ```

### 5.2 Classic Branch Protection (overlap)

Legacy que coexiste: `linear_history=true`, `block_creations=true`, `required_conversation_resolution=true`,
`required_signatures.enabled=false`, `enforce_admins=false`, `required_status_checks: []`. **Recomendación:**
consolidar a ruleset-only a futuro.

### 5.3 Merge Settings

`PR_TITLE` + `COMMIT_MESSAGES` en squash (gotcha: PRs multi-commit pueden perder trailers DCO — release.yml
re-verifica firma del tip post-merge) · merge commit `MERGE_MESSAGE` + `PR_TITLE` · squash/merge/rebase habilitados ·
auto-merge off · no borrar rama · forks permitidos.

> **Merge queue (ACTIVA desde 2026-11-06; API re-verificada):** el ruleset 21227644 declara la regla `merge_queue` con
> `merge_method: SQUASH` (coherente con `required_linear_history` y con el squash-merge del repo), `grouping_strategy:
ALLGREEN`, `max_entries_to_build=5`, `max_entries_to_merge=5`, `min_entries_to_merge=1`,
> `min_entries_to_merge_wait_minutes=5` y `check_response_timeout_minutes=60`. Se aplicó vía **GET → modificar → PUT**
> (nunca `PATCH`: descartaría el resto de `rules`) y los **2 required checks siguen intactos**.
>
> `allow_auto_merge` sigue en `false`: el encolado es manual (`gh pr merge --merge-queue` o el botón de la UI);
> auto-merge solo automatizaría ese encolado, no es requisito para que la cola funcione.
>
> Con la regla activa, el trigger `merge_group` de `ci.yml` deja de ser código muerto: el change `tia-enterprise-gaps`
> retiró la cláusula `pull_request` de los jobs de test (los 6 corren en la cola) y `repo-discovery` fuerza
> `client/server/e2e/shared=true` en eventos sin diff de PR (§3.3). La validación de PR title en `merge_group` sigue
> resuelta: `pr-title-lint` no-opa y el título del squash ya lo valida `commit-lint` (§3.3).

### 5.4 Actions Permissions

default=read · workflows no aprueban reviews · `allowed_actions=all` (🔴 riesgo supply chain: sin allow-list) ·
`sha_pinning_required=false` (enforcement manual pendiente — abajo).

> **SHA pinning de actions (change `sha-pinning-remaining-actions`, 2026-11-10):** todas las referencias `uses:` de
> `.github/workflows/**` y del composite `./.github/actions/setup-monorepo` están fijadas a un SHA de commit completo
> con comentario de versión (`uses: owner/action@<sha40> # vX`): **204 referencias, 31 refs únicos, 17 workflows**.
> Quedan fuera, por diseño: `docker://zricethezav/gitleaks:v8.30.1` (imagen por tag, no action) y las acciones locales
> `./.github/actions/*`. Dependabot mantiene los SHAs al día (`.github/dependabot.yml`, `package-ecosystem:
github-actions`, `directory: /`, semanal lunes 03:00 UTC, `open-pull-requests-limit: 10`).
>
> **Enforcement (manual, owner):** Settings → Actions → General → Allowed actions → marcar **"Require actions to be
> pinned to a full-length commit SHA"** (API: `sha_pinning_required=true`), idealmente acompañado de una allow-list en
> lugar de `allowed_actions=all`. Con el setting apagado, el pinning es una convención del repo y no una garantía de
> plataforma: lo vigila el gate bloqueante `Security: Zizmor (unpinned-uses)` con política `"*": hash-pin` en
> `.github/zizmor.yml` (endurecida el 2026-11-10: un `uses: owner/action@vX` ya rompe CI). Requiere permisos de owner
> sobre el repo: no se aplica desde este change.
>
> **Inconsistencia de versiones de actions (deuda observada, no bloqueante):** las versiones de GitHub Actions **no
> son uniformes** entre workflows — `actions/checkout@v6` (release.yml) vs `@v5` (ci.yml, deploy.yml, preview.yml,
> security.yml); `actions/setup-node@v4` en ci.yml vs `@v5` en el resto; `download-artifact@v5` (security-digest.yml)
> vs `@v4`/`@v7` en otros. Esto no rompe nada hoy, pero amplía la superficie de supply chain (§5.4) y complica la
> consistencia de los pins
> (todos SHA-pinned desde 2026-11-10, pero cada workflow fija una versión distinta). Desde la retirada de
> `ci-enterprise.yml` (§5.9) ya no hay drift de `paths-filter` ni de
> `codeql-action` (§13.5). Ver §6 deuda.

### 5.5 Variable CI_MINIMAL=false (flip 2026-09-17)

`CI_MINIMAL=false` desde 2026-09-17 (flip ejecutado como task 8 del change `ci-prebuild-quality-lint`, verificado vía
`gh api actions/variables` mismo día; antes `true` = modo mínimo/incremental intencional). Con `false`, `ci-complete`
(`if: CI_MINIMAL != 'true'`) **corre** y se reportará en el próximo PR → añadible al ruleset tras ≥1 run. Los jobs
quality/build/test restantes siguen `if: false` (diseño incremental, §3.1). Apunte: si a futuro se re-activa minimal
mode, revertir el flip (`CI_MINIMAL=true`) y `ci-complete` volverá a SKIPPED. Gate completo = change OpenSpec que
justifique costo.

> **`client-lint` y `server-lint` YA NO están gated por `CI_MINIMAL`** (change `ci-prebuild-quality-lint`, MERGED
> 2026-09-17 vía PRs #127/#128/#129): son standalone path-scoped en PRs a `main`, mismo patrón que
> `sast`/`dependency-review` (§3.1/§3.3).
>
> **`Prebuild Governance Complete` YA NO está gated por `CI_MINIMAL`** (change `ci-gaps-priority-1-2`, G4, task 2.4):
> es un **required check** del ruleset 21227644 y el único camino de enforcement de gobernanza del repo. Con la cláusula
> anterior, poner `CI_MINIMAL=true` saltaba ese check y GitHub lo habría reportado como skipped (= verde para el
> ruleset), bypassando la gobernanza. Los jobs que agrega no están gated por `CI_MINIMAL`, así que el modo minimal no
> cambia de coste. Si se re-activa minimal mode, el agregador sigue corriendo y reportando su veredicto; `ci-complete`
> (no required) vuelve a SKIPPED.

### 5.6 Secrets

| Secret            | Usado en                                  | Propósito                                                                            |
| ----------------- | ----------------------------------------- | ------------------------------------------------------------------------------------ |
| `APP_ID`          | release.yml                               | GitHub App ID                                                                        |
| `APP_PRIVATE_KEY` | release.yml                               | Private key App (PEM)                                                                |
| `APP_SSH_KEY`     | — (no usado)                              | SSH key git push — NO referenciado en ningún workflow (verificado grep ago 2026)     |
| `APP_SSH_PUB`     | — (no usado)                              | Public key correspondiente — NO referenciado en ningún workflow                      |
| `GIT_LEAKS`       | ci.yml job `secrets` (licensed, opcional) | Licencia Gitleaks (opcional; sin ella solo OSS + `::warning::` — nunca falla el job) |

> **Secrets AWS de Phase 2 (deploy.yml) — NO PROVISIONADOS:** el workflow `deploy.yml` referencia 16+ secrets que **no
> existen** en GitHub (0 environments, 0 secrets AWS): `STAGING_TASK_EXECUTION_ROLE_ARN`, `STAGING_TASK_ROLE_ARN`,
> `STAGING_DATABASE_URL_SECRET_ARN`, `STAGING_JWT_SECRET_SECRET_ARN`, `STAGING_REFRESH_SECRETKEY_SECRET_ARN`,
> `STAGING_AES_GCM_KEY_SECRET_ARN`, `STAGING_AWS_REGION_SECRET_ARN`, `PROD_TASK_EXECUTION_ROLE_ARN`,
> `PROD_TASK_ROLE_ARN`, `PROD_DATABASE_URL_SECRET_ARN`, `PROD_JWT_SECRET_SECRET_ARN`,
> `PROD_REFRESH_SECRETKEY_SECRET_ARN`, `PROD_AES_GCM_KEY_SECRET_ARN`, `PROD_AWS_REGION_SECRET_ARN`, `STAGING_URL`,
> `PROD_URL`. Hasta que se provisione AWS, la Phase 2 queda SKIPPED (jobs `*-skipped`, `vars.AWS_ROLE_ARN == ''`).
> Relacionado: §6 deuda "0 environments / vars AWS".

### 5.7 GHAS / Secret Scanning / Dependabot

**Estado verificado 2026-11-08 vía API** (`gh api repos/... --jq .security_and_analysis`), repo **público**:

| Capa                                    | Estado         | Nota                                                                      |
| --------------------------------------- | -------------- | ------------------------------------------------------------------------- |
| `secret_scanning`                       | ✅ **enabled** | Gratis en repo público; alerts en Security → Secret scanning              |
| `secret_scanning_push_protection`       | ✅ **enabled** | Un push con secreto reconocido se bloquea con guía de rotación            |
| `secret_scanning_validity_checks`       | ❌ disabled    | Solo aporta "verified/unverified" en patrones soportados; opcional        |
| `secret_scanning_non_provider_patterns` | ❌ disabled    | Patrones custom (GHAS pago); las reglas propias viven en `.gitleaks.toml` |
| `dependabot_security_updates`           | ❌ disabled    | Deuda separada; no afecta a la detección de secretos                      |
| GHAS / CodeQL                           | ❌ disabled    | Sin GHAS no hay CodeQL; el SAST propio corre en `ci.yml`                  |

Habilitación (idempotente; gratis en público, **GHAS de pago si el repo pasa a privado**):

```bash
gh api -X PATCH repos/OWNER/REPO \
  -f 'security_and_analysis[secret_scanning][status]=enabled' \
  -f 'security_and_analysis[secret_scanning_push_protection][status]=enabled'
```

> **Gobernanza (change `secret-scanning-history-governance`):** el baseline (`.gitleaksignore`) y las allowlists
> (`.gitleaks.toml`) están cubiertos por `.github/CODEOWNERS` (equipo devops) → cualquier excepción exige revisión
> por code owner (`require_code_owner_review=true` en el ruleset). La respuesta ante un hallazgo se documenta en
> `docs/security/secret-incident-response.md` (RR-1..RR-6, plazo de rotación D3 = 24 h). El gate Gitleaks de
> `ci.yml` (job `secrets`) NO depende de esta capa: son capas independientes.

### 5.8 CODEOWNERS y Dependabot

CODEOWNERS: core-team default; frontend/backend/devops/qa/architects por path; `require_code_owner_review=true`.

**Policy de Dependabot** (change `ci-build-dependabot-policy`; SSOT `.github/dependabot.yml`):

| Ecosistema     | Directorio     | Schedule              | Prefix | Cooldown | Grupos                                                                                                                  |
| -------------- | -------------- | --------------------- | ------ | -------- | ----------------------------------------------------------------------------------------------------------------------- |
| npm            | `/`            | weekly, lun 03:00 UTC | `fix`  | 7 días   | `security-patches` (solo security, patch; primero por el first-match) + `dev-dependencies` (minor/patch, solo dev-deps) |
| github-actions | `/`            | weekly, lun 03:00 UTC | `ci`   | 3 días   | `minor-and-patch`                                                                                                       |
| docker         | `/apps/server` | weekly, lun 03:00 UTC | `ci`   | 3 días   | `minor-and-patch`                                                                                                       |

- El cooldown aplica solo a version updates; los security updates abren sin esperar. Desde jul-2026 GitHub ya aplica 3
  días por defecto, pero se declara explícito para no depender del default (ni de GHES).
- npm no agrupa prod-deps: solo dev-deps, para que `security-patches` siga siendo el primer match.
- Los majors nunca se agrupan: PR individual con changelog y suite completa. Los majors de `react`/`react-dom` están
  ignorados a propósito.
- SHA-pinning: cada `uses:` va a SHA de 40 hex + `# vX`; zizmor `unpinned-uses` es blocking (FASE 2) y Dependabot
  actualiza el SHA junto con el comentario.

**PRs de Dependabot y gates:**

- `DCO`: exento por política de bots. El job `dco` usa `bot.policy = "well-known"` con
  `categories = ["dependency-updaters"]` (ver `docs/learning/dco.md` §5).
- `Verify Commit Signatures`: pasa sin excepción; Dependabot firma sus propios commits (GitHub los reporta como
  `verification.verified = true` vía `web-flow`).
- Docker (base image): el PR falla el required check `config-drift` porque cambia el digest de la base. Hay que
  actualizar `.github/approved-base-images.json` y `.github/config-baseline.json` (hash del Dockerfile) **en el mismo
  PR**, con revisión de devops; procedimiento en §29.3. No desactivar el gate para Dependabot.

**Rutina mensual** (primer día hábil):

1. Batch-merge de los PRs agrupados (`minor-and-patch`, `dev-dependencies`) que estén verdes.
2. Revisar los majors uno a uno (changelog, breaking changes, migración) y mergear o cerrar con nota.
3. Mantener ignorados los majors de `react`/`react-dom` hasta una migración planificada.
4. Revisar alertas de Dependabot/CVEs abiertos; si toca una base Docker, aplicar el flujo de allowlist.

### 5.9 GitHub-level workflow toggle (`disabled_manually`) — inventario y operación

> Hasta aquí el doc explicaba los gates **dentro** del YAML. Pero hay una segunda capa de control, a nivel de GitHub,
> que decide si un workflow corre **o no** (independiente del YAML). Esta subsección la documenta en profundidad
> porque es la causa real de que hoy "no pase nada" salvo el gate de gobernanza.

**¿Qué es `disabled_manually`?** Estado del workflow en el registro de GitHub (`GH Actions`, do `actions/workflows`
API). Cuando un workflow está así, GitHub **no ejecuta ninguno de sus triggers**
(push/PR/cron/workflow*dispatch/merge_group), aunque el `.yml` exista y tenga `on:` perfectamente válido. El YAML no
se evalúa: GitHub lo ignora por completo. Los archivos siguen en el repo (controlados por git), pero el \_toggle* está
apagado.

**Diferencia con los gates `if:` del YAML (§3.1):**

| Dimensión   | Gate `if:` (código YAML)                                                                   | Toggle `disabled_manually` (GitHub)                                 |
| ----------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| Dónde vive  | Dentro del archivo `.yml`                                                                  | Fuera del código (Settings/UI/API)                                  |
| Alcance     | Jobs individuales (o workflow entero via `if` en evento)                                   | Workflow **entero**, todos sus triggers                             |
| Estado      | Job/evaluación `false` → SKIPPED en runtime                                                | Workflow ausente del registro de runs                               |
| Causa       | Diseño incremental (CI_MINIMAL, AWS_ROLE_ARN)                                              | Interruptor manual (UI/API)                                         |
| Remediar    | Editar YAML `if:`                                                                          | `gh workflow enable <file>` o UI → Enable                           |
| Impacto hoy | Jobs quality/build/test/Phase2 (`ci-complete` corre desde 2026-09-17 con CI_MINIMAL=false) | Los 4 workflows `disabled_manually` no corren (snapshot 2026-10-18) |

**Cómo auditar (read-only, §2):**

```bash
gh api repos/Freelancer-soluctions/Project-one/actions/workflows \
  --jq '.workflows[] | {name, path, state}'
```

Devuelve `state` = `active` o `disabled_manually`.

**Cómo habilitar/deshabilitar (requiere admin):**

```bash
gh workflow enable  .github/workflows/deploy.yml   # o: gh workflow disable ...
```

O via UI: repo → Actions → <workflow> → ⋯ → Enable workflow.

**Inventario real — snapshot 2026-10-18 (fila `pbt-nightly.yml` añadida 2026-11-07), NO normativo (8 activos / 4
`disabled_manually`):**

| Workflow                     | Estado               | Qué esperaría dispararse hoy si NO estuviera deshabilitado                                                                  |
| ---------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`                     | ✅ active            | PR/push → `Prebuild Governance Complete` (1 de los 2 checks required) + dependency-review + zombie-guard                    |
| `opencode-review.yml`        | ✅ active            | PR main → comentario informativo de code review IA (check NO-required, GOVERNANCE; steps inline tras fix rate-limit §9.3.8) |
| `security.yml`               | ✅ active            | PR/push main → SCA/SAST/SBOM (el gate de secretos vive en `ci.yml` job `secrets` substage 2C)                               |
| `scheduled-security.yml`     | ✅ active            | cron Lun 03:00 → Gitleaks full-history JSON/SARIF (advisory) + notify-failure por step-outcome                              |
| `flaky-weekly.yml`           | ✅ active            | cron semanal → suite de detección de tests flaky                                                                            |
| `nightly-full-suite.yml`     | ✅ active            | cron nocturno → suite completa                                                                                              |
| `pbt-nightly.yml`            | ✅ active al mergear | cron Mar 04:50 → `test:pbt` con semilla aleatoria y `PBT_NUMRUNS=5000` (advisory: abre/comenta issue con la semilla)        |
| `order-dependence-audit.yml` | ✅ active            | auditoría de dependencia de orden entre tests                                                                               |
| (dependabot-updates config)  | ✅ active            | config dinámica de dependabot                                                                                               |
| `security-digest.yml`        | ⛔ disabled          | cron Lun 03:00 → SBOM/OSV/digest                                                                                            |
| `preview.yml`                | ⛔ disabled          | PR main → backend validation + PR comment                                                                                   |
| `deploy.yml`                 | ⛔ disabled          | push main → docker-build (+ Phase 2 si AWS)                                                                                 |
| `release.yml`                | ⛔ disabled          | push main → changesets + verifica firma                                                                                     |

> `ci-enterprise.yml` **ya no aparece en el registro** ni existe en el repo (snapshot 2026-10-18): su entrada previa se
> retiró como hecho histórico, no como cambio de estado de un workflow vivo.
>
> **Regla práctica:** un archive de change (evidence §9) prueba que el **código** del workflow existe y fue
> implementado; pero **NO prueba que el workflow esté habilitado** en GitHub. Para saber si algo corre hoy, consultar
> siempre la API de `actions/workflows` (§3.4/§3.5) — no asumir "activo" solo porque el archivo existe.

### 5.10 Snapshot granular — seguridad avanzada, protección y config fina del repo

> Verificado por API 2026-08-30 (12 consultas read-only: `security_and_analysis`, `dependabot/secrets`,
> `actions/permissions/workflow`, `keys`, `rules/branches/main`, `automated-security-fixes`, `community/profile`,
> `topics`, flags finos del repo). **Resultado: 0 errores 403 (acceso de lectura completo confirmado).** Un único 404
> esperado: `/dependabot/alert_rules` (feature enterprise, no aplica). Los siguientes bloques complementan §3.5/§5 con
> los campos que aquella auditoría no cubría.

**Advanced Security / Secret Scanning (`security_and_analysis`) — snapshot 2026-08-30, filas de secret scanning
actualizadas 2026-11-08:**

| Feature                           | Estado      | Implicación                                                                                      |
| --------------------------------- | ----------- | ------------------------------------------------------------------------------------------------ |
| `advanced_security`               | ❌ disabled | Sin GHAS: no CodeQL ni patrones custom (non-provider) de secret scanning                         |
| `secret_scanning`                 | ✅ enabled  | Escaneo nativo activo desde 2026-11-08 (alertas en Security → Secret scanning)                   |
| `secret_scanning_push_protection` | ✅ enabled  | Push con secreto reconocido bloqueado desde 2026-11-08                                           |
| `dependabot_security_updates`     | ❌ disabled | Dependabot solo abre version bumps (via config), no fix de seguridad                             |
| `code_scanning`                   | ❌ disabled | No CodeQL push alerts; el SAST (CodeQL) de `security.yml` está además `disabled_manually` (§3.4) |

> **Relación con §5.7:** el repo es PÚBLICO. `secret_scanning` y `secret_scanning_push_protection` se habilitaron
> el 2026-11-08 (change `secret-scanning-history-governance`) porque son gratis en público. `advanced_security` y
> `code_scanning` siguen desactivados: `dependency-review@v5` y Gitleaks/CodeQL corren fuera de GHAS. Si el repo
> pasa a privado, secret scanning + push protection requieren GHAS de pago.

**Deploy keys:** **0** (`[ ]`) — sin llaves de deploy; el acceso a deploy de GitHub Actions usa
`APP_SSH_KEY`/`APP_SSH_PUB` (secretos, no deploy keys; y esos 2 NI SIQUIERA se referencian en workflows, §5.6).

**Dependabot secrets:** **0** — no hay secrets separados para dependabot (solo los 5 repo-level de §5.6).

**Topics:** vacío (`[]`) — el repo no tiene topics publicados.

**Automated security fixes:** **disabled** (consistente con `security_and_analysis`).

**Community profile:** **health 62%** — gaps confirmados por API: **no** Code of Conduct, **no** `ISSUE_TEMPLATE/` (ya
en §6), **no** `LICENSE`. Files presentes: `README`, `CONTRIBUTING`, `PULL_REQUEST_TEMPLATE`. Coherente con repo
público pero sin pulido community.

**Action workflow-level (granular):**

| Campo                              | Valor   | Implicación                                                                                          |
| ---------------------------------- | ------- | ---------------------------------------------------------------------------------------------------- |
| `allowed_actions`                  | `all`   | Cualquier action de terceros permitida (riesgo supply chain, §5.4)                                   |
| `sha_pinning_required`             | `false` | No exige SHA pinning: el pinning del repo es convención, no enforcement (ideal: `true` + allow-list) |
| `can_approve_pull_request_reviews` | `false` | Los workflows/github-token NO pueden aprobar reviews (bien, previene auto-aprobación)                |
| `default workflow permissions`     | `read`  | El `GITHUB_TOKEN` por defecto es read-only                                                           |

**Branch protection clásica (raw, cross-check §5.2):** `required_signatures=false`, `enforce_admins=false`,
`restrictions` vacío (sin users/teams/apps), `required_status_checks` con arrays vacíos,
`required_conversation_resolution=true`, `block_creations=true`, `allow_force_pushes=false`, `allow_deletions=false`,
`required_linear_history=true`. **Vestigial — el ruleset 21227644 es el enforcer real.** No hay `rules/branches/main`
v2 adicionales (el control vive en el ruleset v2, §3.5).

**Flags finos del repo:**

| Flag                                                         | Valor                                           |
| ------------------------------------------------------------ | ----------------------------------------------- |
| `has_issues` / `has_wiki` / `has_projects` / `has_downloads` | false (usados como código, no tracker/wiki)     |
| `has_pages`                                                  | false                                           |
| `is_template` / `archived` / `disabled`                      | false (no template, activo)                     |
| `allow_update_branch`                                        | false                                           |
| `stargazers_count` / `subscribers_count`                     | bajos (repo público joven)                      |
| `open_issues_count`                                          | bajo                                            |
| `license`                                                    | ninguno (sin LICENSE, contribuye al health 62%) |
| `homepage`                                                   | vacío                                           |

> **Observación de auditoría:** el snapshot confirma que **toda la capa de seguridad avanzada está apagada** y el
> repo, pese a ser público, no tiene pulido community (sin LICENSE ni CoC ni issue template). Ninguno de estos gaps
> rompe el CI/CD de gobernanza hoy, pero son los candidatos a change OpenSpec si se quiere endurecer el repo (→ §7
> regla 4: SECURITY/GOVERNANCE sin mezclar stages).

## 6. Deudas / Observaciones (verified 2026-08-28; re-verificación granular 2026-08-30 §5.10)

| Deuda                                                                                           | Descripción                                                                                                                                                                                                                                                                                                                             | Impacto                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `quality.yml` ya no existe                                                                      | Migrado a jobs `if:false` inline en ci.yml; guías 00/06/07 (learning) lo referencian con **banner de deprecación** (2026-08-28); guías 02/08/09/10 lo usan como ejemplo didáctico del patrón reusable (sin banner)                                                                                                                      | Confusión al leer docs viejas; el baner previene asumir que existe                                                                                                            |
| `ci-enterprise.yml` retirado                                                                    | Ya no existe en el repo ni en el registro de workflows (snapshot 2026-10-18, §3.5/§5.9); sus paths `frontend/`/`backend/` nunca existieron                                                                                                                                                                                              | Cerrada; se conserva solo como hecho histórico                                                                                                                                |
| Overlap classic + ruleset                                                                       | Ambos activos en main                                                                                                                                                                                                                                                                                                                   | Consolidar a ruleset-only                                                                                                                                                     |
| `CI Complete` fuera del ruleset                                                                 | No es required check; el ruleset exige 2 contextos (`Governance: PR Body Lint`, `Prebuild Governance Complete`). Corría SKIPPED con CI_MINIMAL=true, CORRE desde 2026-09-17 (CI_MINIMAL=false)                                                                                                                                          | Añadible al ruleset tras ≥1 run (decisión de gobernanza separada)                                                                                                             |
| GHAS absent                                                                                     | OK público; falla si privado                                                                                                                                                                                                                                                                                                            | Planear si cambia visibilidad                                                                                                                                                 |
| 0 environments / vars AWS                                                                       | Phase 2 siempre skipped (AWS_ROLE_ARN vacío)                                                                                                                                                                                                                                                                                            | Deploy bloqueado hasta provisión AWS                                                                                                                                          |
| Org-level secrets/vars                                                                          | Sin `admin:org` → 403                                                                                                                                                                                                                                                                                                                   | Solo repo-level auditables                                                                                                                                                    |
| 4 workflows `disabled_manually` (snapshot 2026-10-18)                                           | `release`/`preview`/`deploy`/`security-digest` existen pero NO corren (toggle GitHub apagado). Activos: 8 (§3.4/§5.9).                                                                                                                                                                                                                  | Un push a main solo dispara gobernanza (+ review IA advisory en PRs); nada de deploy/release/preview                                                                          |
| Divergencia `ruleset-expansion` vs API 2026-10-18                                               | La spec `openspec/specs/ruleset-expansion/spec.md` («Bypass actors preserved as NONE») contradice la API: el ruleset 21227644 tiene un actor `RepositoryRole` (`actor_id 5`) en modo `pull_request` (snapshot 2026-10-18, §5.1)                                                                                                         | Su corrección exige una **decisión de gobernanza** (¿se mantiene o se retira el bypass?) fuera del scope del change `local-commit-signature-gate`                             |
| `ISSUE_TEMPLATE/` inexistente                                                                   | Verificado 2026-08-30: no existe directorio de plantillas de issue (solo `PULL_REQUEST_TEMPLATE.md`)                                                                                                                                                                                                                                    | Baja prioridad; el PR template sí existe                                                                                                                                      |
| Dependabot firma commits                                                                        | ¿Dependabot firma?                                                                                                                                                                                                                                                                                                                      | Si no, `verify-signatures` falla sus PRs                                                                                                                                      |
| `cicd-estado-actual.md` + `cicd-plan-implementacion.md` NO existen                              | Referenciados por ~31 + ~14 docs (enlaces rotos pre-existentes, verificados 2026-08-29 con `git ls-tree -r HEAD`). Su contenido sobrevive SOLO en `docs/cicd-plantilla-completa.md` (Parte I = estado, Parte II = plan)                                                                                                                 | Documentar; reparar enlaces en change futuro                                                                                                                                  |
| Plantilla RETENIDA (decisión 2026-08-29)                                                        | `docs/cicd-plantilla-completa.md` NO se elimina: Parte II (plan: sprints 8 sem/48 SP, AWS+Floci, rollback, DORA, catálogo enterprise, brechas) + Parte III (índice D1-D10) son ÚNICOS — no están en este doc                                                                                                                            | ~1.200+ líneas únicas preservadas como doc vivo                                                                                                                               |
| **P3-1** Semántica de `cancelled` — **CERRADA 2026-11-20** (`ci-gaps-priority-1-2`, G2+G3)      | Los 4 agregadores (`prebuild-*-complete`, `build-complete`, `postbuild-tests-complete`, `postbuild-analysis-complete`) y el raíz `ci-complete` tratan `cancelled` y `skipped` no autorizado como **fallo**. El verde vacío que toleraba `skipped` en postbuild y en `ci-complete` ya no existe                                          |                                                                                                                                                                               |
| **P2-1** Landmine `server-format-check` (RE-RUTEADO, no retirado)                               | `server-build` ya no lista `server-format-check` en `needs`, así que el job permanente `if: false` deja de hacer inalcanzable al build (change `ci-stage-aggregator-topology`). Pero el job sigue en `prebuild-quality-complete.needs`, así que su skip se absorbe en un veredicto verde: la clase P3-4 no se cierra                    | Ninguno detectable a nivel de job; el hueco solo se ve como un agregador que toleró un skip                                                                                   |
| **P2-3** `CI_MINIMAL` en los agregadores — **RESUELTA 2026-11-20** (`ci-gaps-priority-1-2`, G4) | `build-complete` ahora autoriza el skip de `client-build`/`server-build` cuando `CI_MINIMAL=true` (change `ci-aggregator-skip-authorization` 2026-12-08): el jq inline verifica `ci_minimal` y autoriza el skip de ambos jobs. `postbuild-tests-complete` y `postbuild-analysis-complete` siguen SIN cláusula `CI_MINIMAL` a propósito. | Si ese agregador dejara de reportar, la gobernanza dejaba de aplicarse en cualquier sitio. `CI_MINIMAL` es `false` desde 2026-09-17 y ya no puede silenciar el check required |
| FASE 3 del body gate completada (2026-10-22)                                                    | `Governance: PR Body Lint` **añadido** al ruleset 21227644 (`integration_id=15368`) vía GET → modify → PUT (nunca `PATCH`: descartaría el resto de `rules`). API re-verificada 2026-10-23: el ruleset exige **2** contextos, este y `Prebuild Governance Complete`                                                                      |                                                                                                                                                                               |
| `merge_group` trigger = dead code — **RESUELTO 2026-11-06**                                     | Merge queue ACTIVA: regla `merge_queue` añadida al ruleset 21227644 vía GET → PUT, con los 2 required checks intactos. Los steps `if: merge_group` de `ci.yml`/`pr-metadata.yml` ya corren de verdad (los jobs de test dejaron de estar gated por `pull_request` en `tia-enterprise-gaps`)                                              | Rollback: GET → quitar la regla `merge_queue` → PUT (§5.3); ninguna corrida de PR necesita cambios para volver atrás                                                          |

## 7. Reglas de oro para nuevos changes de CI/CD (LEER ANTES DE CREAR)

1. **Leer este documento completo** antes de crear/implementar un change de CI/CD.
2. **Verificar con `gh api` (§2)** antes de asumir estado — no confiar en docs viejas ni en memoria.
3. **NO activar jobs `if: false` ni `CI_MINIMAL`** — son diseño incremental intencional, no bugs. Cualquier activación
   requiere change OpenSpec que justifique costo.
4. **Clasificar la spec en un solo dominio**: GOVERNANCE (PRE-PR/merge) · SECURITY (SCA/SBOM/SAST/secrets/GHAS) ·
   DEPLOY (POST-merge gating) · AUDIT (POST-merge logs/evidencia). **Regla de oro: un change NO mezcla stages** (un
   change de governance NO contiene items de otro stage).
5. **Commits SIEMPRE firmados** (`git commit -S`, ED25519 dedicada). **NUNCA `--no-verify`** (rompe ruleset
   `required_signatures` y supply chain). Conventional Commits obligatorio.
6. **dependency-review es SECURITY, no governance**: vive en `ci.yml` (inline, job `Security: Dependency Review`), NO en
   `security.yml`; el change `ci-governance-pre-merge-gates` NO lo reclama como entregable (spec en archive del
   change, no en `openspec/specs/`).
7. **"CI Complete" aún NO es status check del ruleset** (CI_MINIMAL=false desde 2026-09-17 → corre desde entonces) —
   no asumirlo como gate; para añadirlo, primero debe reportarse ≥1 vez.
8. **Cambiar el `name:` de un job del ruleset rompe el binding** de los 2 status checks. Nombres EXACTOS en §3.2.
9. **Ver el historial**: change `ci-governance-pre-merge-gates` ARCHIVADO (2026-08-28) →
   `openspec/changes/archive/2026-08-28-ci-governance-pre-merge-gates/`. Sus specs OUT-OF-SCOPE (deploy-gating,
   rollback-strategy, audit-streaming, dependency-review) viven SOLO en el archive — los changes futuros de post-merge
   derivan de ahí (deferred).
10. **`.nvmrc` es la única fuente de verdad de Node** — nunca editar `node-version:` workflow por workflow.

## 8. Referencias

- `.github/workflows/` — implementación real (fuente de verdad)
- `.github/actions/setup-monorepo/action.yml` — composite action (setup-node con `node-version-file: .nvmrc`, npm ci,
  `actions/cache@v5` para Vitest; **NO hace checkout**)
- `.github/CODEOWNERS`, `.github/dependabot.yml` — configs declarativas
- `docs/learning/ci-cd/workflows-mantenimiento-guia.md` — runbook de mantenimiento (playbooks, checklist trimestral,
  inventario de actions)
- `openspec/changes/archive/2026-08-28-ci-governance-pre-merge-gates/` — change archivado (proposal/design/tasks/specs
  - OUT-OF-SCOPE)
- `openspec/specs/ruleset-expansion/spec.md` — spec main sincronizada (7 requirements)
- `docs/learning/eslint-configuration.md` — doc canónica ESLint flat config (capability `documentation-canónica-es`;
  sincronizada con `eslint.config.js` y jobs `*-complexity`)
- `docs/learning/knip-configuration.md` — doc canónica knip (config única `/knip.jsonc`, descubrimiento CWD, semántica
  de merging)
- `docs/learning/ci-cd/` — curso de aprendizaje (00-20 + READMEs nivel)
- `docs/ci-cd/ci-cd-pipeline-empresarial.md` — fuente conceptual del curso (NO modificar)
- `docs/cicd-plantilla-completa.md` — doc vivo RETENIDO (estado actual + plan de implementación + índice cruzado;
  única copia de cicd-estado-actual.md y cicd-plan-implementacion.md)
- `docs/archive/governance-roadmap.md` — matriz de cobertura governance (archivada)

---

## 9. Implementaciones — changes que ya están vivos

> Catálogo de los changes OpenSpec **implementados** en el CI/CD de Project One, con el artefacto vivo que produjo
> cada uno. Verificado contra `.github/workflows/` y `openspec/changes/archive/` (2026-08-29). El change archivado en
> el que nace cada pieza es la trazabilidad; la implementación real (fuente de verdad) está en `.github/workflows/`.
>
> **⚠️ "Implementado" ≠ "corriendo hoy":** este catálogo prueba que el **código** de cada pieza existe y fue
> implementado. Pero el **estado runtime** en GitHub es distinto: los workflows habilitados son **`ci.yml` y
> `opencode-review.yml`** (+ config dinámica `dependabot-updates`); los 7 restantes (`security.yml`,
> `security-digest.yml`, `scheduled-security.yml`, `deploy.yml`, `release.yml`, `preview.yml`, `ci-enterprise.yml`)
> están **`disabled_manually`** y NO corren en ningún trigger (§3.4/§3.5/§5.9). Es decir: las implementaciones de
> gobernanza (2 checks: `Prebuild Governance Complete` en `ci.yml` + `Governance: PR Body Lint` en `pr-metadata.yml`) +
> review IA advisory están **vivas**; las implementaciones de
> security/deploy/release/preview **existen en el código pero su workflow está apagado en GitHub**.

### 9.1 Mapa changes implementados → artefactos vivos

| Change archivado (fecha) | Change                          | Qué implementa (artefacto vivo)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------ | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-10-03               | `ci-job-naming-normalization`   | 11 jobs de `ci.yml` renombrados al prefijo de su bloque (`Governance:`, `Quality:`, `Security:`, `Tests:`, `Build:`, `Prebuild … Complete`); convención + excepciones por rol documentadas en §3.3.1; 4 requirements en `ci-prebuild-substage-structure` (los 4 del ruleset quedan exentos); specs `sast-governance-gate`/`ruleset-expansion`/`ci-runtime-config-hygiene` sincronizadas por el renombrado de `sast`                                                                                            |
| 2026-10-03               | `coverage-tripwire-stage-2d`    | 6 jobs de testing reactivados en FASE 1 advisory (`continue-on-error: true`); scripts `*:ci` con JUnit+JSON+flaky-reporter; TIA (`test:changed:ci` + guard de cero tests) con guard D18; `nightly-full-suite.yml`; `.github/flaky-quarantine.yml` + `quarantine-exclude.mjs` + `flaky-weekly.yml` + `flaky-metric.mjs`; absorption de `ci-test-integration`; 10 capabilities sincronizadas a `openspec/specs/`. **Lo que NO incluye**: la promoción a blocking, que vive en `ci-testing-gate-promotion` (§9.2) |
| 2026-09-23               | `knip-consolidation`            | Config knip ÚNICA en raíz (`/knip.jsonc`; eliminados `knip.json` raíz + `apps/client/knip.json` + `apps/server/knip.json`), globs `project` ampliados (tests/`.storybook`/prisma/configs), npm scripts `knip`/`knip:client`/`knip:server`/`knip:ci`, jobs `*-dead-code` desde la raíz con `--workspace` (`continue-on-error: true` fase 1)                                                                                                                                                                     |
| 2026-09-23               | `eslint-configuration`          | Jobs `*-complexity` sin `--rule` (threshold 20 único en `eslint.config.js`), `globals.browser` fuera del bloque backend, `eslint-plugin-import` desinstalado, doc canónica `docs/learning/eslint-configuration.md`                                                                                                                                                                                                                                                                                             |
| 2026-08-28               | `ci-governance-pre-merge-gates` | 4 status checks requeridos + ruleset 21227644 (`Verify Commit Signatures`, `Commit Lint`, `PR Title Lint`, `DCO`) sobre main                                                                                                                                                                                                                                                                                                                                                                                   |
| 2026-08-26               | `ci-commit-signing`             | Firma de commits SSH ed25519 + job `verify-signatures` en `ci.yml` (Required)                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 2026-08-24               | `ci-commit-lint-governance`     | Job `commit-lint` (Conventional Commits / commitlint) en `ci.yml` (Required)                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 2026-08-25               | `ci-pr-metadata-governance`     | Jobs `pr-title-lint` + `dco` en `ci.yml` (Required non-blocking, fase 1)                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2026-08-07               | `ci-secret-scanning`            | Secret Detection (Gitleaks OSS + licencia opcional) en `security.yml`                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 2026-08-07               | `ci-scheduled-security`         | `scheduled-security.yml` (cron Mon 03:00 UTC, Gitleaks full-history + SARIF)                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 2026-08-06               | `ci-security-enhance`           | Supply chain: `dependency-review`, SBOM (Anchore) en `security.yml`                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 2026-08-06               | `ci-quality-gates`              | Gates de calidad (lint-staged, ESLint, coverage) — diseño de gates pre-commit                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 2026-08-15               | `learning-cicd-avanzado`        | Guías 11-17 + `avanzado-README.md` (docs/learning/ci-cd/)                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 2026-08-14               | `learning-cicd-intermedio`      | Guías 05-10 + `intermedio-README.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 2026-08-13               | `learning-cicd-fundamentos`     | Guías 00-04 + `fundamentos-README.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 2026-09-17 17            | `ci-prebuild-quality-lint`      | Reactiva `client-lint`/`server-lint` path-scoped standalone en `ci.yml` (y el entonces job `actionlint`, hoy inexistente: solo queda `actionlint-advisory`) + complexity ESLint 15→20 + `.github/actionlint.yaml`                                                                                                                                                                                                                                                                                              |
| 2026-09-25               | `quality-gates`                 | markdownlint 0.45→0.49 + `.markdownlint.json` + job advisory `docs-validation`; filas taxonomía en `quality-gates.md` §2/§4.4 (registro único advisory/blocking)                                                                                                                                                                                                                                                                                                                                               |
| 2026-09-25               | `import-boundaries`             | Jobs bloqueantes `client/server-import-bounds` (dependency-cruiser + baseline) — tabla en §3.3                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 2026-09-25               | `secret-scanning` (fase 2)      | Re-habilita `security.yml` + `scheduled-security.yml` en GitHub (API); gitleaks migrado a `git --pre-commit --staged`                                                                                                                                                                                                                                                                                                                                                                                          |
| 2026-09-26               | `license-compliance`            | Job `scancode-license-pr-diff` (diff ACMR, deny-list leída de `deny-licenses` de dependency-review, artifact 14d) + `scancode-license-audit` semanal 90d                                                                                                                                                                                                                                                                                                                                                       |
| 2026-09-27               | `sca-lockfile-compliance`       | Jobs `lockfile-audit` (CVE lockfile, artifact 14d) + `lockfile-audit-weekly` (90d + SBOM) + capa IaC Checkov (`checkov-iac`/`-weekly`, `.checkov.yml`, pre-commit advisory) + dependabot `security-patches`+cooldown                                                                                                                                                                                                                                                                                           |
| 2026-09-21               | `ci-release-action-v2-fix`      | Repara `release.yml`: pin `changesets/action@v1.9.0` (compatible con `@changesets/cli` v2), inputs v1 (`version`/`title`/`commit`), `commitMode: github-api`, token vía input `github-token` (v2 #674 eliminó `env: GITHUB_TOKEN`)                                                                                                                                                                                                                                                                             |
| 2026-09-22               | `ci-changesets-cli-v3-upgrade`  | Pareja soportada: `@changesets/cli` ^3.0.3 + `changesets/action@v2.1.2` (pin exacto), inputs v2, `push-with-git-cli: false`, `privatePackages: true` (#2186), `release` → `changeset git-tag` (#2128), engines node `>=22.11`                                                                                                                                                                                                                                                                                  |
| 2026-09-21 (archivado)   | `ci-release-workflow-signing`   | Corrección de mecanismo: la config SSH en `release.yml` era dead code (API mode auto-firma web-flow); D7 corregida (App token opcional); spec delta `commit-signing-release-migration` sincronizada al spec main                                                                                                                                                                                                                                                                                               |

### 9.2 Changes en curso (activos, no archivados)

Estos cambios existen en `openspec/changes/` pero **aún no están archivados**; su estado de implementación varía y NO
deben darse por cerrados:

| Change                                       | Estado probable              | Nota                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`containerfile-lint`** (2026-09-28)        | ✅ Implementado              | 19/21 tasks; Hadolint: `.hadolint.yaml` + jobs PR/weekly + pre-commit; pendiente = run real (Docker) + commit de prueba                                                                                                                                                                                                                                                                                                 |
| **`pipeline-config-scan`** (2026-09-28)      | ✅ Implementado              | 28/31 tasks; actionlint-advisory + zizmor (`.github/zizmor.yml`, SHA-pinned setup-uv) + plantilla `.github/actionlint-sarif.tmpl` + pre-commit; primer run real zizmor: 90 hallazgos; FASE 2 gating activo (2026-11-10: actionlint blocking + zizmor scopeado a `unpinned-uses`); pendiente = commit prueba                                                                                                             |
| **`typosquatting-detection`** (2026-09-28)   | ✅ Complete                  | GuardDog v3.2.0 vía wrapper `scripts/guarddog-verify.sh` (no soporta config files) + jobs PR/weekly + pre-commit; PyPI-verificado (nono-py manylinux wheels)                                                                                                                                                                                                                                                            |
| **`iac-scanning`** (re-escopado 2026-09-27)  | ⏸️ Evolución                 | Capa base = `sca-lockfile-compliance` (archivado); este change = baseline fail-on-new + FASE 2 gated (bloqueado Docker/CI)                                                                                                                                                                                                                                                                                              |
| `dependency-review`                          | ⏸️ Casi completo             | 13/15 tasks; job activo y blocking en ci.yml                                                                                                                                                                                                                                                                                                                                                                            |
| `ci-scheduled-trivy`                         | ⏸️ Parcial                   | Trivy SCA interactúa con `security.yml` / scheduled                                                                                                                                                                                                                                                                                                                                                                     |
| **`snapshot-gates`** (2026-10-30)            | ✅ Implementado (definitivo) | G2 blocking (`snapshot-update-gate`); G3 checklist PR; G4/G5 PROMOVIDOS a blocking (`client-snapshot-size` sin COE, en `needs`; inline `*.ui.test.jsx` en `error` vía `client-lint`); G6 drift probe nocturno; remediación de tamaño CERRADA: 74 entradas `.snap` >50 → 0, 30 inline >50 → 0 y `snapshotFormat.maxOutputLength` 100000 → 25000 sin truncamiento. Promoción atómica ejecutada hoy (sin ventana advisory) |
| `learning-cicd-profesional`                  | 📋 Pendiente                 | Índice + guía profesional (18+), 🔜                                                                                                                                                                                                                                                                                                                                                                                     |
| `ci-preview-environments`                    | ⏸️ Parcial                   | `preview.yml` existe y corre; change no archivado                                                                                                                                                                                                                                                                                                                                                                       |
| `ci-floci-migration` / `ci-testcontainers`   | ⏸️ Parcial                   | Emulación Floci/testcontainers en CI                                                                                                                                                                                                                                                                                                                                                                                    |
| **`ci-testing-gate-promotion`** (2026-10-03) | 🔧 En implementación         | Guard local cero-tests y reparación strict de coverage implementados; FASE 2 activa desde 2026-10-29 (0bis.6 cerrado con runs 40263036010/40263939374 y task 3.1); pendiente ventana de calibración (grupo 1) y verificaciones 3.V/4.V/5.V.                                                                                                                                                                             |
| `ci-shifting-left` / `ci-quality-dag`        | 📋 Pendiente/Parcial         | Jobs `if:false` deshabilitados (diseño incremental, §3.1)                                                                                                                                                                                                                                                                                                                                                               |
| `secret-scanning` / `sast-weekly-scan`       | ⏸️ Casi completo             | L3 semanal activo; tareas de triaje menores                                                                                                                                                                                                                                                                                                                                                                             |

### 9.3 Cómo funciona cada implementación del gate (detalle verificado en `ci.yml`)

Esta subsección explica el **mecanismo real** de las implementaciones que protegen el merge a `main` (los 2 checks
vinculados al ruleset 21227644, más los jobs no-required). Todo verificado contra `.github/workflows/ci.yml` (1189
líneas tras `knip-consolidation`/`eslint-configuration`, 2026-09-23).

**Contexto de triggers y scoping:** `ci.yml` corre en `pull_request → main` y `merge_group`. Usa `dorny/paths-filter`
para detectar qué workspace cambió (`client`/`server`/`e2e`/`shared`) — los jobs quality/build dependen de ese filtro
(hoy `if: false`, excepto `client-lint`/`server-lint`, path-scoped activos desde
`ci-prebuild-quality-lint`, §9.1). El `concurrency` cancela runs previos del mismo PR (`pr-<n>`) o merge queue
(`merge-group-<ref>`).

#### 9.3.1 `verify-signatures` → check "Verify Commit Signatures" (NO bound; bloquea vía `Prebuild Governance Complete`)

- **Qué hace:** valida que cada commit NUEVO del PR esté firmado **y verificado** por GitHub
  (`.commit.verification.verified == true`), consultando la REST API.
- **Cómo lo logra:** usa el endpoint `compare/base.sha...head.sha` (límite 250 commits/llamada) en lugar de paginar
  `GET /pulls/{n}/commits` — así solo evalúa los commits nuevos del PR, no los históricos de main.
- **Grandfathering (corte):** commits con `author.date < ROLLOUT_DATE` se consideran exonerados
  (`grandfathered`) y NO fallan — evita exigir firma retroactiva a commits previos al rollout de _ci-commit-signing_.
  El corte vive en la repo variable `vars.SIGNING_ROLLOUT_DATE` (fallback inline `2026-08-01` mientras no esté definida
  en
  Settings → Secrets and variables → Actions → Variables).
  El lote contaminado de PR #99 nunca entró a main (squash).
- **Anti-stale retry:** tolera el retraso de propagación de verificación de firma (~30s post-push). Con hasta 5
  reintentos individuales por run, recupera SHAs que GitHub aún no marcó verified (bug ref: run 32661559666). El fallo
  solo cuenta si el check individual TAMBIÉN da no-verificado y NO es grandfathered.
- **Null tolerance:** `jq ... // false` para que `verification: null` no crashee y no se pase como verified.
- **Merge group:** evalúa un solo SHA (`github.sha`) vía `GET /commits/{sha}`.
- **Si falla:** `exit 1` → propaga al ruleset (bloquea merge).

#### 9.3.2 `commit-lint` → check "Commit Lint (Conventional Commits)" (NO bound; bloquea vía `Prebuild Governance Complete`)

- **Qué hace:** valida que los mensajes de commit del PR sigan **Conventional Commits** con `commitlint --verbose`.
- **PR:** `npx commitlint --from BASE_SHA --to HEAD_SHA --verbose` (con guard que falla si el rango base..head está
  vacío).
- **Merge group:** `npx commitlint --last --verbose` (valida el título del squash commit).

#### 9.3.3 `pr-title-lint` → check "PR Title Lint" (NO lo exige nada — DEBT NOTE §3.2; en `pr-metadata.yml` desde 2026-10-20)

- **Ubicación (2026-10-20, change `pr-metadata-workflow`):** el job vive en `.github/workflows/pr-metadata.yml`,
  NO en `ci.yml`. Se movió en un commit ATÓMICO (el mismo lo borró de `ci.yml` y de
  `prebuild-governance-complete.needs`) porque el contexto requerido debe tener **un solo emisor**: dos workflows
  emitiendo `PR Title Lint` producen dos check runs con el mismo nombre y el ruleset resuelve por el más reciente,
  con lo que un rojo puede quedar enmascarado por un verde. El `name:` es byte-idéntico, así que el binding del
  ruleset no se toca.
- **Nuevo trigger `edited` (2026-10-20):** el workflow dispara en `opened, edited, synchronize, reopened` +
  `merge_group`, con `concurrency: pr-metadata-<n>` y `cancel-in-progress: false`. Un título malo arreglado **sin
  push** vuelve a validarse, y esa edición **no** cancela ni re-ejecuta el pipeline de `ci.yml` (razón estructural
  de separar el workflow: `on:` y `concurrency` son workflow-scoped).
- **Qué hace:** valida el **título del PR** contra Conventional Commits usando
  `amannn/action-semantic-pull-request@v6` (must/standard: Vite, Electron, PostHog).
- **Tipos permitidos:** feat/fix/docs/style/refactor/perf/test/build/ci/chore/revert/**ops** (ops añadido 2026-08-31
  para infra); `requireScope: false`; subject sin mayúscula inicial (`^(?![A-Z]).+$` — permite acrónimos internos como
  "AWS"; cambiado desde `^[a-z]` 2026-08-31); `ignoreLabels: bot`, `ignore-semantic-pull-request`.
- **Merge group:** skip (el título del squash ya lo valida commitlint). **Merge queue NO está activo** → step `if:
merge_group` es dead code (ver §3.3/§5.3).
- **`continue-on-error`:** **removido** 2026-08-31 → **BLOCKING**. Nota: el análisis @researcher señaló que un check
  "required pero `continue-on-error: true`" es anti-patrón de gobernanza ("required pero non-blocking" erosiona
  confianza).

#### 9.3.4 `pr-body-lint` → check "Governance: PR Body Lint" (REQUIRED, uno de los 2 contextos; nuevo 2026-10-20)

- **Qué hace:** valida la **descripción del PR** contra `.github/PULL_REQUEST_TEMPLATE.md` con la política versionada
  en `scripts/ci/pr-body-lint.mjs` (change `simplify-pr-body-lint-template`, 2026-10-23: `EMPTY_BODY` · R2a `Summary`
  con contenido · R2b `Related Issue` con contenido · R2c sección de tests con contenido o casilla marcada · R3
  `Closes #` sin número → **fallan**; no hay reglas de advertencia y **no hay mínimos de longitud**). Casillas sin
  marcar, comentarios HTML y encabezados no cuentan como contenido (strip en 6 pasos); las secciones se localizan con
  un único escaneo de encabezados `##`, sin máscara de bloques de código (regresión aceptada: un `##` dentro de un
  fence también corta la sección).
- **Emisor:** job `pr-body-lint` de `.github/workflows/pr-metadata.yml`, re-valida en `edited` como el título. La
  política se lee del **base ref** (sparse-checkout de `scripts/ci` con `ref: base.sha`): un PR no puede reescribir
  el módulo que lo juzga y volver verde su propio veredicto (D9b). El módulo está en `.github/CODEOWNERS` bajo
  `devops-team`.
- **Exención por AUTOR bot** (nunca por `github.actor`): `if: github.event_name == 'merge_group' ||
github.event.pull_request.user.type != 'Bot'` — un maintainer editando un PR de Dependabot sigue exento porque el
  autor es estable y el actor no. Los bots NO se eximen del título (§9.3.3).
- **Sin bypass por label** (D9): no existe `skip-pr-body-lint`. El único override humano es el bypass actor del
  ruleset (`RepositoryRole id 5`, modo `pull_request`).
- **Evidencia:** el **Step Summary** del job (veredicto + cada fallo con su regla y su sección). El `report.json` y el
  artefacto de 14 días se retiraron con la política reducida (change `simplify-pr-body-lint-template`, D2), así que no
  hay nada que descargar. Un fallo al publicar el summary se reporta como **error de tooling**, no como violación de
  política.
- **Blast radius medido (2026-10-20, `gh pr list --state all --limit 100`):** de 100 PRs históricos, 28 son de bots
  (exentos) y **los 72 humanos fallarían el gate hoy** — 49 con cuerpo vacío, 52 sin encabezados de plantilla, 18
  con `Related Issue` presente y **0** de esos 18 fallando R2b (la política no rechaza contenido sancionado por la
  plantilla). Es el coste aceptado de omitir la ventana de calibración (D8, decisión del usuario).
- **Estado:** el workflow y la política están en `main` y el contexto está **unido al ruleset 21227644 desde el
  2026-10-22** (uno de los 2 required checks, `integration_id=15368`), aplicado DESPUÉS de al menos un reporte real —
  ver tasks
  4.1-4.5.

#### 9.3.5 `dco` → check "DCO" (NO bound; bloquea vía `Prebuild Governance Complete`)

- **Qué hace:** exige `Signed-off-by` en cada commit del PR vía `KineticCafe/actions-dco@v3.2.0`.
- **Bot policy:** `[bot] policy="well-known"` con categoría `dependency-updaters` (bots conocidos como Dependabot no
  fallan).
- **Merge group:** skip (DCO es a nivel PR; el squash no lleva trailers individuales).
- **`continue-on-error`:** **removido** 2026-08-31 → **BLOCKING** (mismo criterio que pr-title-lint §9.3.3).

#### 9.3.5 `dependency-review` → check "Security: Dependency Review" (NO REQUIRED)

- **Qué hace:** `actions/dependency-review-action@v5` en PR; bloquea dependencias con vulnerabilidades `>= moderate`
  (`fail-on-severity: moderate`) + checks de licencia. Política de licencias: `deny-licenses` (lista negra alineada
  con `LICENSE_DENY_LIST`) + `comment-summary-in-pr: on-failure` (change `dependency-review`, 2026-09-25 — ver
  `docs/learning/dependency-review.md` §4.2 y la tabla canónica de `quality-gates.md` §2).
- **No está en el ruleset** (no es status check; es gate de seguridad, NO governance — ver §7 regla 6). Vive inline en
  `ci.yml` (no en `security.yml`) para que `ci-complete.needs` resuelva.

#### 9.3.6 `zombie-workflow-guard` → check "Zombie Workflow Guard" (NO REQUIRED)

- **Qué hace:** faila el build si reaparece un workflow que debía estar eliminado (`pr-validation.yml`, `lint.yml`,
  `formatter.yml`, `quality.yml`). Previene regresiones de archivos borrados.
- `needs: repo-discovery`; timeout 2 min.

#### 9.3.7 `ci-complete` → check "CI Complete" (NO REQUIRED, agregador raíz)

- **Qué hace:** veredicto raíz sobre los veredictos de stage y los jobs transversales. Pasa si TODOS los `needs`
  pasan o se saltan.
- **`needs` (9 entradas, verbatim):**

  ```yaml
  - prebuild-governance-complete
  - prebuild-quality-complete
  - prebuild-security-complete
  - prebuild-tests-complete
  - build-complete
  - postbuild-tests-complete
  - postbuild-security-complete
  - postbuild-analysis-complete
  - zombie-workflow-guard
  - repo-discovery
  ```

- **Cadena de dependencia:** `prebuild-*` → `build-complete` → {`postbuild-tests-complete`,
  `postbuild-security-complete`, `postbuild-analysis-complete`} → `ci-complete`. `build-complete` consume los cuatro veredictos prebuild a través
  de los build jobs; los dos agregadores post-build consumen `build-complete` más los jobs de su propio tier; y
  `ci-complete` consume cada veredicto de stage. Sin los tres agregadores de stage, STAGE 3 y STAGE 4 no tenían
  **ningún** camino hacia el veredicto raíz (change `ci-stage-aggregator-topology`).
- **`if: ${{ vars.CI_MINIMAL != 'true' && always() }}`** → con `CI_MINIMAL=false` (desde 2026-09-17, change
  `ci-prebuild-quality-lint` task 8) CORRE y se reporta. Por eso "CI Complete" aún NO es status check del ruleset
  (debe reportarse ≥1 vez para vincularlo).
- **Divergencia de `cancelled`:** `ci-complete` lo trata como **éxito** (exit 0), mientras los cuatro agregadores
  prebuild y los tres de stage lo tratan como **fallo** (exit 1). Deuda pre-existente, registrada en §6 (P3-1).

#### 9.3.8 `opencode-review` → check "OpenCode AI Code Review" (NO REQUIRED, informativo)

> Workflow aparte `opencode-review.yml` (change `ci-opencode-code-review`, 2026-09-02). NO forma parte de `ci.yml`; es
> un workflow independiente, **ACTIVE desde 2026-09-14** (antes `disabled_manually` por defecto, §5.9; fix rate-limit
> `ci-opencode-review-fix`) y **NO está vinculado al ruleset** (no es status check requerido).

- **Qué hace:** dispara un **comentario informativo de code review IA** en el PR (al abrirlo y en cada
  `synchronize`/`reopened`) hacia `main`. Es feedback temprano de **calidad/bugs/seguridad/rendimiento/convenciones**
  del diff, en bullets, con "LGTM" si no hay issues.
- **GOVERNANCE informativo (§7 regla 6):** `continue-on-error: true` y **NO es status check del ruleset** → **NO
  bloquea el merge ni sustituye la aprobación humana** (`required_approving_review_count` sigue exigiendo review
  humano/CODEOWNERS). Es una capa de feedback, no un gate.
- **Modelo (config):** steps inline (`Install opencode` + `opencode github run`, desde fix 2026-09-14; antes composite
  action `anomalyco/opencode/github`) usando Google Gemini `google/gemini-3.6-flash` (free, ~10 RPM, 250K TPM, 1M
  context, thinking soportado) vía **dos mecanismos complementarios**: (1) la env var
  **`MODEL=google/gemini-3.6-flash`** (antes input `model:` de la action, que lo seteaba internamente; opencode lo
  consume al ejecutar `opencode github run`; **sin esta var, el job falla con `Environment variable "MODEL" is not
set`** — bug detectado en el primer run real 2026-09-03) y (2) el env **`OPENCODE_CONFIG_CONTENT`** que define el
  provider Google. Google Gemini es **built-in** en opencode → no requiere npm custom ni configuración compleja.
  Requiere el secret **`GEMINI_API_KEY`** (obtenible en <https://aistudio.google.com/apikey>; **debe ser auth key**, las
  standard keys se rechazan desde sep 2026). **API key env (fix 2026-09-04):** el primer run real con Gemini falló con
  `AI_LoadAPIKeyError: Google Generative AI API key is missing. Pass it using the 'apiKey' parameter or the
GOOGLE_GENERATIVE_AI_API_KEY environment variable` → **`@ai-sdk/google` espera `GOOGLE_GENERATIVE_AI_API_KEY`** (no
  `GEMINI_API_KEY`). Se configuran las **3 variantes** (`GEMINI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`,
  `GOOGLE_API_KEY`) apuntando al mismo secret para compatibilidad. **Modelo deprecado (fix 2026-09-05):**
  `google/gemini-2.5-flash` devolvió 404 `no longer available to new users` en el primer run con API key válida →
  migrado a `google/gemini-3.6-flash` (GA julio 2026; endpoint legacy `generateContent` sigue soportado, la mención a
  Interactions API es recomendación no requisito). **Small model (fix 2026-09-04):** el agente `title` resolvía
  `gemini-3.8-flash` del catálogo models.dev (modelo más barato/rápido auto-seleccionado); se fija `small_model:
google/gemini-3.6-flash` en el config para determinismo. **Thinking mode (fix 2026-09-05):** se intentó habilitar
  con `thinkingConfig: { thinkingBudget: 8192 }` pero dio 400 `You can only set only one of thinking budget and
thinking level` — Google exige **mutua exclusividad**; `thinkingBudget` es param de Gemini 2.5 y opencode ya
  **inyecta internamente** `thinkingLevel: 'high'` para modelos gemini-3 (`options()` en transform.ts). Fix:
  **eliminar `thinkingConfig` por completo** del config; opencode maneja el thinking correctamente (orchestrator →
  `high`, title/small → `minimal`). **Nota (2026-09-02-04):** el workflow pasó por varios modelos de Groq que
  fallaron: `groq/llama-3.3-70b-versatile` (deprecado), `gpt-oss-120b` (404 + reasoning_content),
  `openai/gpt-oss-120b` (413 TPM + 400 reasoning_content), `groq/compound-mini` (404). Decisión final: migrar a Google
  Gemini que es built-in, tiene ~15 RPM free tier, 1M context, y no tiene issues de reasoning_content.
- **Rate-limit / fallback (2.3):** Groq free-tier puede agotarse (~30 RPM). Fallback previsto a `opencode/free`
  (modelo del `opencode.jsonc` vía `omniroute`/`oc/free`); si ambos se agotan, postear advisory de rate-limit y salir
  de forma limpia (el job NO debe fallar el build por esto — `continue-on-error: true`).
- **Prompt-injection (4.2):** la revisión es **advisory-only**. El código revisado podría contener instrucciones
  maliciosas dirigidas al modelo; el comentario NO debe tratarse como gate ni como aprobación, y un humano decide el
  merge.
- **Supply chain (4.3):** steps inline descargan el binario pineado **v1.18.31** desde
  `https://github.com/anomalyco/opencode/releases/download/v1.18.31/opencode-linux-x64.tar.gz` (releases inmutables;
  URL hardcodeada, sin lookup dinámico; Linux usa `.tar.gz` extraído con `tar xzf`, macOS/Windows usan `.zip`). Antes:
  `anomalyco/opencode/github@5d5c35ee71c095464b9eb3c3e991df906f12a152` (SHA-pinned 2026-09-04, verificado GPG-signed).
  **Corrección 2026-09-17:** el fix 2026-09-14 asumió `.zip` en Linux, pero el asset `opencode-linux-x64.zip` NO
  existe en v1.18.31 (verificado vía GitHub Releases API; sha256
  `e9312be75ed803b7415fc2aeabda1f4fe938912a39673762dc0c38c0e11ebde4`). **Caveat (issue #39163, aplica al diseño
  anterior):** SHA-pinning protegía contra tampering de action.yml/scripts pero NO contra binary supply chain — el
  binario opencode se resolvía desde GitHub releases API en runtime, no desde el SHA fijado. El diseño inline elimina
  la action intermedia (menor superficie) pero mantiene la misma dependencia del release upstream; si la URL cambia,
  actualizar el step `Install opencode`.
- **Toggle / enablement (3.1/4.4):** el workflow nació `disabled_manually`. Para activarlo: (1) provisionar secret
  `GEMINI_API_KEY` (<https://aistudio.google.com/apikey>), (2) `gh workflow enable
.github/workflows/opencode-review.yml` (o UI → Actions → Enable), (3) verificar en un PR de prueba que comenta y NO
  bloquea. **Estado 2026-09-14: ACTIVE (auditado por API).**
- **Causa raíz + fix aplicado (2026-09-14, change `ci-opencode-review-fix`):** el step interno `Get opencode version`
  de la composite action fallaba con exit 1 — `curl -sf` sin auth contra la API de releases sufre rate-limit (403/429
  en runners compartidos) y con `bash -e -o pipefail` el script muere antes de alcanzar el fallback
  `${VERSION:-latest}` (dead code). Upstream `not_planned` (#32635/#35120/#31387), sin input para overriding de
  versión. **Fix:** eliminar la composite action; dos steps inline — (1) `Install opencode`: descarga tar.gz v1.18.31,
  `tar xzf` a `$HOME/.opencode/bin` (Linux usa `.tar.gz`; macOS/Windows usan `.zip`), `chmod +x`, añade a
  `GITHUB_PATH`, verifica con `opencode --version` (**corrección 2026-09-17:** el diseño 2026-09-14 asumió `.zip` +
  `unzip`, pero ese asset no existe en v1.18.31); (2) `Run OpenCode AI review`: `opencode github run` con env `MODEL`,
  `USE_GITHUB_TOKEN=true`, `GITHUB_TOKEN`, `PROMPT` (mismo texto del antiguo `with: prompt:` — el CLI NO acepta flag
  `--prompt`; la action lo pasaba vía env `PROMPT`, `github/action.yml` L62), `OPENCODE_CONFIG_CONTENT` + las 3
  variantes de API key. Comportamiento externo idéntico: trigger, permisos, concurrencia, timeout 10,
  `continue-on-error: true`, exclusiones fork/dependabot/draft.

> **Conclusión de contexto:** hoy, los ÚNICOS checks que bloquean el merge a `main` son los **2** del ruleset
> (`Governance: PR Body Lint`, `Prebuild Governance Complete`). `Verify Commit Signatures`, `Commit Lint` y `DCO`
> bloquean SOLO a través de `Prebuild Governance Complete`, y `PR Title Lint` no lo exige nada (DEBT NOTE §3.2).
> Jobs de calidad activos hoy (path-scoped, NO required):
> `client-lint`/`server-lint` (desde 2026-09-17), `client-dead-code`/`server-dead-code` (knip,
> `continue-on-error: true`), `client-complexity` (desde 2026-09-23), `client/server-typecheck` + +
> `server-complexity` + `docs-validation` (desde `quality-gates`, 2026-09-26) y `client/server-import-bounds` (desde
> `import-boundaries`, 2026-09-25). El resto (server-format-check, \*-build, e2e) sigue `if: false` por
> diseño de CI incremental (§3.1), NO por fallo. Taxonomía blocking/advisory canónica:
> `docs/learning/quality-gates.md` §2. `CI_MINIMAL=false` desde 2026-09-17 (change `ci-prebuild-quality-lint`, task 8)
> → `ci-complete` corre desde entonces.

#### 9.3.9 `sast` → job "Governance: SAST (Semgrep)" en `ci.yml` (SAST Governance Layer)

**Descripción del job:** job `sast` en `.github/workflows/ci.yml` corriendo **`SAST_MODE=ci node
scripts/sast-diff.mjs`** (change `sast-shift-left-hooks-parity`, 2026-10-19): el job **delega en el script
compartido** — el mismo que ejecuta el hook `pre-push` — en lugar de un `docker run` inline. Paridad local/CI
por construcción: mismo script, misma versión, mismos packs, mismas exclusiones. Configuración clave (toda
ella vive en `scripts/sast-diff.mjs`, única fuente):

- **Imagen:** `semgrep/semgrep:<SEMGREP_VERSION>` con la versión pinneada como constante única del repo
  (hoy `1.176.1`; el full scan `semgrep.ps1` la lee en runtime — nunca tag flotante, RNF-02).
- **Packs (9):** `p/owasp-top-ten`, `p/security-audit`, `p/secrets`, `p/nodejs`, `p/expressjs`,
  `p/sql-injection`, `p/command-injection`, `p/react`, `p/xss`.
- **Reglas custom (`--config .semgrep/rules`):** cargadas **antes** que los packs `p/...`. El directorio
  `.semgrep/rules/` está versionado en el repo y contiene reglas YAML custom. En Semgrep, las reglas local tienen
  prioridad sobre los packs remotos si cubren el mismo CWE.
- **8 excludes:** `node_modules`, `dist`, `build`, `coverage`, `.env`, `* .min.js`, `prisma/generated`, `e2` (patrones
  de directorio simple, paridad con `.semgrepignore`; FIX-1: `prisma/generated` usa forma simple sin glob `**`).
- **Severidad y fail-on:** `--severity ERROR --error` — solo reporta reglas ERROR y sale con exit 1 si hay findings;
  los warnings no bloquean. (Antes `semgrep ci --severity ERROR --fail-on error`, roto: `ci` no soporta `--severity` —
  issue #5075 wontfix — ni `--fail-on`; `scan` sí soporta ambos vía `--error`.)
- **Telemetría:** `--metrics off` — desactiva el envío de métricas en CI (con `--config p/...` del registry el default
  `auto` las enviaría).
- **Baseline con `--baseline-commit`:** en CI usa `SAST_BASELINE_COMMIT=${{
github.event.pull_request.base.sha }}` (commit base del PR, diff-scoped); el hook local usa `git merge-base
  origin/main HEAD`. Bases distintas declaradas por cada lado — el contrato es mismo diff → mismo veredicto.
- **Modo blocking (F2, graduado el 2026-10-20):** el job **no** lleva `continue-on-error` y es la 4ª entrada de
  `prebuild-governance-complete.needs`, así que un hallazgo ERROR **hace fallar el agregador de governance** (y, por
  propagación, `CI Complete`). **Alcance real:** `Prebuild Governance Complete` **sí** es status check del ruleset
  21227644 (uno de los 2 de §3.2), de modo que el fallo del agregador **bloquea el merge** por sí mismo — no hace
  falta bindear ningún check nuevo. `CI Complete` no es status check del ruleset, y bindear
  `Governance: SAST (Semgrep)` directamente sigue fuera de scope (change `sast-shift-left-hooks-parity`) y es
  innecesario para el efecto bloqueante. La ventana de calibración
  cerró con un único hallazgo, triado como falso positivo y remediado con `nosemgrep: prototype-pollution` +
  justificación en `apps/server/src/middleware/validatePathParam.ts:67` (clave literal `id` + valor numérico ya
  validado → `__proto__`/`constructor` inalcanzables); verificado con `semgrep scan --config .semgrep/rules` sobre
  ese archivo → 0 findings. El resultado se retiene como **artifact `sast-report`**
  (`.tmp/sast-report.json` con findings/modo/baseline, `retention-days: 14`, `if: always()`,
  `if-no-files-found: warn`) como evidencia. Criterio y registro del triaje: `docs/learning/quality-gates.md` §7.2,
  en lockstep (RF-CI-03). **Fallo de herramienta en CI = fail-closed**: el step falla con un mensaje distinguible de
  un hallazgo. Rollback de F2: reponer `continue-on-error: true` y quitar `sast` del `needs` del agregador.

**Caveat — Regla 8 (name exacto para future binding ruleset):** El nombre del job `Governance: SAST (Semgrep)` DEBE
coincidir EXACTAMENTE con el nombre del status check en el ruleset 21227644 para que el binding F2 funcione. **El
contexto a añadir en F2 es `Governance: SAST (Semgrep)`**, no `SAST (Semgrep)`: el nombre se renombró el 2026-10-03
(change `ci-job-naming-normalization`, §3.2) al adoptarse el prefijo de bloque, y las specs `sast-governance-gate` y
`ruleset-expansion` se actualizaron en lockstep. `sast` **no** está en el ruleset hoy (`enforcement: active` exige
solo los 2 de §3.2), así que el renombrado no rompió ningún binding; si se renombra en el futuro, el binding se rompe
en silencio y el check deja de aplicarse. Este precedente viene de `pr-title-lint`/`dco` donde el nombre exacto es
crítico (§3.2, §3.3).

**Independencia respecto a `ci-complete.needs`:** El job `sast` **NO está en** `ci-complete.needs` array. Es un job
standalone, independiente del pipeline completo. No está acoplado a `CI_MINIMAL` — corre siempre que hay un
`pull_request` a `main`, independientemente del valor de `CI_MINIMAL`. Este precedente viene de `dependency-review`
(§9.3.5): jobs de seguridad governance pueden ser standalone sin necesidad de reportarse en el agregador
`ci-complete`.

---

### 9.4 Bugs latentes del server corregidos (2026-10-20) — `server-ts-latent-defects`

La migración a TypeScript no cambió comportamiento (regla zero-behavior-change), así que los defectos de runtime que
destapó quedaron **registrados, no arreglados**. El change `server-ts-latent-defects` los corrige con tests de
regresión. Ninguno de los tres toca CI/CD: el detalle que importa aquí es que **ninguno está cubierto por un gate de
compilación**, y por eso el mecanismo de detección fue una suite unitaria, no `type-check`.

| Defecto                                                                                                            | Fix                                                                                                                                                  | Por qué ningún gate lo detectaba                                                                                       |
| ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `req.userRole` se leía pero nadie lo asignaba → `showDeleted` no filtraba por rol                                  | setter en los **4 caminos de éxito** de `checkRoleAuth` (1) y `checkRoleAuthOrPermisssion` (3) + guard comparado contra `ROLESCODES.ADMIN` (`'C01'`) | `req.userRole` es `string \| undefined`: leerlo es válido para `tsc`; el literal `'ADMIN'` tampoco es un error de tipo |
| `PATCH /settings/:id` pasaba `displayOptions` anidado a Prisma (columna inexistente)                               | aplanado a las 8 columnas planas en el **service**, preservando `language`                                                                           | `updateData` es una variable → el excess-property check no aplica; solo el mock del dao ve el payload final            |
| `dotenv(key): string` devolvía `''` para keys críticas ausentes (firma JWT vacía, descifrado con clave de 0 bytes) | nuevo `requireEnv(key: CriticalEnvKey)` con throw perezoso `❌ Missing required env var: <key>` en los ~10 call-sites críticos                       | la firma `string` **oculta** el `undefined` de `process.env[key]`: el tipo miente, el compilador no                    |

**Consecuencia para los gates:** `npm run test:unit` pasó de 175 a **197 tests** (3 suites nuevas:
`middleware/verifyRole`, `config/dotenv`, `modules/settings/settings-patch-display`). Los cuatro gates del change
(`type-check`, `eslint --max-warnings 0`, `test:unit`, `depcruise:server`) siguen en verde; el `pre-push` scoped y el
job `test-unit-server` ejecutan las suites nuevas por el patrón `.unit.test`.

**Follow-up 4.3 (autorización por permisos) — `server-fix-role-permits-authorization` (2026-10-20).** El camino 3 de
`checkRoleAuthOrPermisssion` leía `user.rolePermits`, pero el DAO devuelve `permits` (`userPermits → permissions`):
`rolePermissions` era siempre `[]` y **todo no-ADMIN recibía 403** en las 102 rutas con `permissions` no vacío
(inventario en `openspec/changes/server-fix-role-permits-authorization/tasks.md`, 21 archivos de rutas / 103 montajes /
20 módulos).

El fix es de una expresión (`user.permits?.map((permit) => permit.permissions.code) ?? []`, sin el cast `as unknown as`)
más 4 tests del camino 3: `test:unit` pasa a **201 tests**. Queda **fail-closed** por diseño: sin `permits` o sin el
permiso exigido, 403 (el bug era fail-closed por accidente; el fix abre solo el camino de concesión).

**Smoke real (task 3.1):** `tests/integration/authorization/permission-grant-path.integration.test.ts` ejecuta la cadena
completa contra la BD de test, sin mocks (JWT real → `checkRoleAuthOrPermisssion` → DAO Prisma real → `GET
/api/v1/events`): USER con `canViewEvents` → 200; sin el permiso → 403; ADMIN → 200. Con el acceso pre-fix restaurado
el test de concesión falla con `expected 403 to be 200`, así que el smoke reproduce el defecto y no solo el contrato.

**Barrido del inventario (task 3.2, mitad "nada se abre"):** `tests/integration/authorization/permission-guard-inventory.integration.test.ts`
descubre las rutas con `permissions` en el código de rutas y verifica que un USER sin `userPermits` recibe 403 en las
**98** distintas (102 montajes − 4 handlers duplicados); las 2 `detail/:id` que Express no registra responden 404. Es
mutation-checked: quitando el 403 del middleware fallan **44 rutas abiertas**. Queda pendiente el otro lado del cruce
(que cada ruta conceda exactamente lo que declara la matriz de producción), bloqueado por 1.1.

**Gate de producto:** este fix cambia autorización en runtime (403 → acceso para quien ya tiene el permiso asignado),
así que `tasks.md` 1.1 (matriz `userPermits`×`permissions`×`users` de producción) y el cruce ruta-por-ruta de 3.2 son
**bloqueantes de merge**: sin ese sign-off el change queda implementado-en-rama con los gates en verde y **no se
mergea**. Es el caso donde la verificación técnica no puede cerrar el change sola.

---

---

## 10. Git hooks — capa local de gobernanza (shifting-left)

> La **capa local** del CI/CD: hooks de Git (Husky v9) que ejecutan checks **antes** de que el código llegue al
> remoto. Implementan la estrategia **shifting-left** (ver §11): validar temprano, rápido y barato en el dev, y dejar
> la regresión completa para pre-push + CI. Esta capa NO está en GitHub — vive en `.husky/` y se activa vía `prepare:
husky` en el package.json raíz (Husky v9, `^9.1.7`).

### 10.1 Los 4 hooks activos

| Hook                     | Cuándo corre             | Qué ejecuta (verificado)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Bloquea                                                  |
| ------------------------ | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| **`prepare-commit-msg`** | Antes del editor         | **Auto-signoff DCO**: inyecta idempotentemente `Signed-off-by: Name <email>` con la identidad real de git (committer → author); source `merge` exento; **no suprimible por `--no-verify`**; siempre `exit 0` (solo repara, nunca bloquea)                                                                                                                                                                                                                                                                                                                                                                                                                                        | ❌ NO (nunca bloquea)                                    |
| **`pre-commit`**         | Antes de crear el commit | 1) `lint-staged` → 2) `security:secrets` (Gitleaks staged-only, salida capturada y mostrada SOLO si falla; hallazgo bloquea, herramienta rota falla-open con aviso visible). **Sin SAST** (RF-PC-01): SAST necesita `--baseline-commit` y vive en `pre-push` + CI                                                                                                                                                                                                                                                                                                                                                                                                                | ✅ SÍ (solo checks rápidos; SAST movido a pre-push + CI) |
| **`commit-msg`**         | Al redactar el mensaje   | 1) **DCO presence check** (grep case-sensitive de `Signed-off-by:`, skip de merge commits `^Merge`) → 2) `npx --no -- commitlint --edit "$1"` (Conventional Commits; flag `--no` añadido por Husky v9). DCO corre ANTES de commitlint (fail fast); **único gate local de DCO**                                                                                                                                                                                                                                                                                                                                                                                                   | ✅ SÍ                                                    |
| **`pre-push`**           | Antes de `git push`      | 1) `git fetch origin main --depth=1` + guard de `origin/main` → 2) **Gate de firma de commits** (`%G?` contra el trust store versionado `allowed_signers`; §10.7) → 3) **SAST diff-scoped** (`node scripts/sast-diff.mjs`, modo local: hallazgo ERROR nuevo **bloquea**; herramienta rota — Docker apagado/timeout/sin red — fail-open con aviso; skips visibles por tree sucio o diff sin `.js/.jsx/.cjs/.mjs/.ts/.tsx`) → 4) Regresión scoped vía `npm run test:changed --workspace=apps/<ws>` en server + client (**mismo contrato de selección que CI**, §10.6). **No valida DCO** (`commit-msg` es el único gate local). Si firma o SAST bloquean, los tests NO se ejecutan | ✅ SÍ                                                    |

### 10.2 Mecanismo del pre-commit (`.husky/pre-commit`)

1. **`lint-staged` primero** — aplica format/lint solo a archivos **staged** (config en `package.json` raíz):
   `prettier --write` sobre `*.{js,jsx,ts,tsx,cjs,mjs,json,jsonc,md}` y `eslint --fix --max-warnings 0` sobre
   `*.{js,jsx,cjs,mjs}`. Si falla o modifica → `exit 1` (bloquea).
2. **Secret detection staged-only, endurecido** (change `sast-shift-left-hooks-parity`): el bloque SAST fue
   **retirado** de este hook (RF-PC-01/RF-CLN-02; SAST vive en `pre-push` + CI, donde existe baseline con
   `--baseline-commit`) y quedó un único scan bloqueante de esa clase, con salida **capturada** y mostrada
   solo si falla (RF-SEC-05):
   - Pre-flight `command -v gitleaks`: binario ausente → aviso visible + el commit **pasa** (fail-open,
     RF-SEC-03; gitleaks devuelve 1 tanto para hallazgos como para errores de arranque, por eso la
     disponibilidad se resuelve explícitamente y un hallazgo jamás se confunde con un fallo de herramienta).
   - `npm run security:secrets` → `gitleaks git --pre-commit --staged --verbose --redact --config .gitleaks.toml`
     (solo staged; migrado desde `gitleaks protect` deprecado — change `secret-scanning`, 2026-09-25).
     exit `1` = hallazgo → **bloquea** (RF-SEC-01) con la salida detallada; el valor del secreto viene
     **redactado** por `--redact` (RF-SEC-02). Cualquier otro código ≠ herramienta rota → aviso + commit pasa.
3. El gate bloqueante completo es `lint-staged` + secret scan staged (ambos con `exit 1` = bloquea).
4. **Bloque advisory (tras el gate, NUNCA bloquea; 6 pasos, protected con `||`, reportes en `.tmp/`):**
   1. `npm audit --audit-level=moderate` → `.tmp/audit-local.json` (change `sca-lockfile-compliance`)
   2. `checkov -d . --soft-fail --config-file .checkov.yml` (IaC — requiere Docker o pip local)
   3. `hadolint -c .hadolint.yaml --failure-threshold warning apps/server/Dockerfile` (change `containerfile-lint`)
   4. `actionlint -config-file .github/actionlint.yaml` (auto-discovery; stub npm WASM ≠ binario real — change `pipeline-config-scan`)
   5. `zizmor -c .github/zizmor.yml .github/workflows/` (change `pipeline-config-scan`)
   6. `bash scripts/guarddog-verify.sh > .tmp/guarddog.sarif` (typosquat; requiere red + uvx; **Windows: degrada
      silencioso** — GuardDog v3.2.0 solo soporta Windows vía Docker — change `typosquatting-detection`)
      El resumen final imprime: "Advisory layers completed (lockfile + IaC + Containerfile + pipeline config + typosquat)".

> **Notas de operación:** Husky v9 tiene scripts `husky:disable` / `husky:enable` (`ren .husky .husky.disabled`) para
> desactivar/activar los hooks puntualmente. **NUNCA** usar `git commit --no-verify` salvo emergencia extrema (rompe
> la cadena). Con `prepare-commit-msg`, `--no-verify` **no** suprime el auto-signoff (el trailer se inyecta igual);
> sí se saltan `pre-commit` y `commit-msg`, así que la validación local de DCO y los checks rápidos no se ejecutan.
> El pre-commit ejecuta SOLO checks rápidos (lint/format/SAST/secrets-staged); la **regresión completa**
> (tests) se movió a `pre-push` + CI por diseño (velocidad del ciclo de commit). Los pasos advisory son best-effort:
> tool ausente o hallazgos = warning, exit 0.

### 10.3 Mecanismo DCO local (prepare-commit-msg + commit-msg)

El DCO local se compone de **auto-signoff** (`.husky/prepare-commit-msg`, capa L1) + **validación de presencia**
(`.husky/commit-msg`, capa L2, único gate local). El enforcer autoritativo es el check CI `DCO` (KineticCafe, L3 —
required + blocking). `pre-push` **no participa** en DCO. Doc canónico: `docs/learning/dco.md`.

- **`prepare-commit-msg` (L1, antes del editor):** recibe `$1` (fichero de mensaje) y `$2` (source). Solo el source
  `merge` está exento. Resuelve la identidad con `git var GIT_COMMITTER_IDENT` (equivalente a `git commit -s`, que
  firma como committer) y cae a `git var GIT_AUTHOR_IDENT` si el committer no es resoluble; si ninguna resuelve, sale
  sin editar. Inyecta de forma **idempotente** (`grep` case-sensitive previo del trailer) con
  `git interpret-trailers --in-place`; nunca duplica el `-s` explícito. **Siempre `exit 0`**: solo repara, nunca
  bloquea; bajo el `sh -e` de Husky todos los comandos con estatus no-cero posible van guardados.
- **`commit-msg` (L2, antes de commitlint):** lee el mensaje desde `$1`. Si la primera línea coincide con `^Merge`
  (merge commit) **salta** el check. Si no, hace `grep` case-sensitive de la cadena literal `Signed-off-by:` sobre el
  mensaje completo (presence-only: NO valida posición ni sección de trailers — eso lo hace CI). Si falta, imprime un
  error accionable (`git commit -s` / `git commit --amend -s` + nota del auto-signoff) y sale con `exit 1`. Si pasa (o
  es merge), corre `commitlint` como paso final. Es el **único** gate local de DCO y no se suprime por `--no-verify`.
- **`pre-push` sin rol DCO (D1'):** el antiguo re-check por commit del rango pusheado duplicaba la validación de
  presencia de `commit-msg` y añadía un `git log` por commit en **cada** push sin cobertura nueva, así que se eliminó
  por completo. El hook conserva `git fetch origin main --depth=1`, el guard de `origin/main` (los tests scoped usan
  `--changed origin/main`) y los tests scoped byte-idénticos (§10.6 intacto); además tiene el gate de firma de §10.7,
  ajeno a DCO.
- **Riesgo residual aceptado:** los commits que entran al historial local sin pasar por los hooks (cherry-pick de una
  rama ajena, `HUSKY=0`/hooks desactivados, commits anteriores a este change, tooling GUI que salta hooks,
  `--no-verify` con identidad irresoluble) ya no se detectan en el dev: no reciben auto-signoff ni rechazo local.
  **Control compensador:** el check `DCO` de CI los rechaza en el PR (required + blocking; snapshot 2026-10-19 del
  bypass: un actor `RepositoryRole` en modo `pull_request`, nunca un push directo sin check). Ver `docs/learning/dco.md`
  §5.8.

### 10.4 Ajuste DCO de `/commit-all` (git-manager prompt + slash command)

> **[HISTÓRICO 2026-11-03]** El agente `git-manager` fue **retirado** (change `retire-command-wrapper-agents`); su
> prompt (`docs/opencode/prompts/git-manager.md`) fue borrado. La regla `-S -s` hoy se materializa en
> `.opencode/command/commit-all.md` (regla de seguridad) + el prompt `main.md` + el hook `prepare-commit-msg`. El
> contenido siguiente se conserva como registro del diseño original.

El comando `/commit-all` exige DCO en **dos puntos de materialización** (defense-in-depth, ambos aplicados):

1. **System prompt del agente git-manager** (`docs/opencode/prompts/git-manager.md`) — vía regla de comportamiento nº
   10: que **todo** commit use `git commit -S -s` (firma SSH + signoff), de modo que cada commit no-merge incluya el
   trailer `Signed-off-by: Name <email>` en el formato KineticCafe DCO que exige el check CI `DCO`. `-s` es
   **no-opcional** siempre: `commit.signoff` no existe en git (no-op, nunca produjo el trailer) y el hook
   `prepare-commit-msg` es una capa adicional, no un sustituto de la regla `-S -s`. Es una regla a nivel de prompt
   (sin script wrapper); sigue prohibido `--no-verify`.

2. **Slash command `/commit-all`** (`.opencode/command/commit-all.md`) — el comando invocable directamente (no solo
   vía agente) exige ahora `git commit -S -s` para TODOS los commits (regla añadida 2026-09-02). Antes solo exigía
   `-S` (firma SSH) sin el trailer DCO; se alineó con el prompt del agente para evitar commits sin `Signed-off-by:`
   cuando `/commit-all` se ejecuta sin pasar por @git-manager. Los usos de ejemplo del flujo usan `git commit -S -s -m
"type(scope): description"`.

> ⚠️ **Nota de trazabilidad:** el change archivado `2026-09-02-ci-shifting-left-dco-pr-lint` afirmaba (design.md §7)
> que "no existe `.opencode/command/commit-all.md` (glob found no such file)". Esa verificación fue un **falso
> negativo** del glob en paths ocultos de Windows — el archivo SÍ existía. El hueco real (comando sin DCO) se corrigió
> aquí el 2026-09-02. El prompt del agente (punto 1) ya cubría DCO desde aquel change; el comando (punto 2) no, y es
> lo que faltaba ajustar.

### 10.5 Trazabilidad DCO — mecanismo real y mito corregido

> **Corrección 2026-10-19:** la convención histórica `git config --global commit.signoff true` **no inyecta ningún
> trailer**. `commit.signoff` no es una variable de git (`git help --config` no la lista y `git commit` la ignora);
> upstream la rechaza deliberadamente para preservar el valor legal de un signoff intencionado. Se conserva aquí como
> **mito corregido/en desuso**, nunca como mecanismo funcional. El mecanismo real es `git commit -S -s` + el hook
> `.husky/prepare-commit-msg` + el check CI `DCO` (KineticCafe, L3). Doc canónico: `docs/learning/dco.md`.

**Mecanismo real (defense-in-depth, §11):**

| Capa                                                | Rol frente a la trazabilidad DCO                                                                               |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Hook `prepare-commit-msg` (L1, §10.3)               | **Inyección**: añade el trailer idempotentemente con la identidad real de git; no suprimible por `--no-verify` |
| Regla 10 de `/commit-all` (`git-manager.md`, §10.4) | `-s` explícito en todo commit, para contextos donde el hook no corre (tooling externo, `HUSKY=0`, web-flow)    |
| Hook `commit-msg` (L2, §10.3)                       | **Validación**: presencia case-sensitive del trailer antes de commitlint; único gate local de DCO              |
| Check CI `DCO` (L3, §3.2/§9.3.4)                    | Enforcer final (required + blocking): valida posición/formato/identidad; backstop del riesgo residual          |

**Qué hacer en una máquina nueva:** no hay ninguna config que activar salvo instalar Husky (`npm run prepare`). El
hook añade el trailer en los commits nuevos; la convención `git commit -S -s` se mantiene para los casos en que el
hook no corre (tooling que salta hooks, `HUSKY=0`, commits web-flow). El trailer hace trazable quién autoriza cada
cambio frente al check CI `DCO`.

### 10.6 Contrato de selección del `pre-push` — por qué NO usa la config completa (corregido 2026-10-03)

El `pre-push` ejecuta la **regresión scoped** de los dos workspaces. La definición de _qué tests corren_ vive en los
scripts `test:changed` de cada workspace — el hook los invoca, no monta su propia línea de vitest:

| Workspace | Script                                             | Selección                                                                                  |
| --------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| server    | `vitest run ".unit.test.js" --changed origin/main` | **Solo unit.** `tests/integration/**` queda fuera (necesita PostgreSQL)                    |
| client    | `vitest run --changed origin/main`                 | Unit + "integration" de componente (jsdom). No toca base de datos → corre también en local |

Son los mismos scripts que consumen los jobs de CI `test-unit-client` / `test-unit-server` (allí con `--coverage` y
reporters). Que el hook reutilice los scripts no es cosmético: evita que local y CI definan "affected tests" por
separado y divergan sin que se note.

**Qué pasaba antes (2026-10-03).** El hook llamaba a vitest con la config **completa** de cada workspace
(`vitest run --changed origin/main --config apps/server/vitest.config.js`). Conviene ser precisos sobre qué
cambió, porque la diferencia NO fue "el hook dejó de ser diff-scoped":

- El hook **siempre** fue diff-scoped. `--changed origin/main` estaba ahí desde el principio.
- Lo que no tenía era el **filtro `.unit.test.js`**. Sin él, la selección diff-scoped también arrastraba los tests de
  integración **relacionados** con el diff. Verificado sobre un diff de un único archivo
  (`src/modules/events/service.js`):

| Invocación              | Ficheros de test | Integración ejecutada                |
| ----------------------- | ---------------- | ------------------------------------ |
| config completa (antes) | **6**            | **3** (`tests/integration/events/*`) |
| `test:changed` (ahora)  | **3**            | 0                                    |

- Con un diff estrecho y sin `package.json`, el viejo hook corría 6 ficheros; el nuevo corre 3. Sobre una rama que
  además toca `apps/server/package.json`, el viejo llegaba a los 20 ficheros (suite entera), porque Vitest trata un
  `package.json` del workspace como relacionado con todos sus tests.

**Por qué importa.** Los tests de integración del server necesitan PostgreSQL. Exigirlos en el gate local dejaba el
gate local **más estricto que el de CI**: sin DB en la máquina no se podía pushear, mientras que en CI esos tests no se
ejecutan. Eso contradice el sentido de §11 (CI como red de seguridad del dev, no como obstáculo adicional) y se
manifestó en la práctica: un push falló con 14 tests de integración en rojo por `ECONNREFUSED`. La integración se
cubre en el job `test-integration` de `ci.yml`, que sí levanta el service container (`postgres:16-alpine` + `pg_isready`

- `prisma migrate deploy`, contrato `ci-e2e`/§8.5 del change `coverage-tripwire-stage-2d`).

> **Guard local implementado (change `ci-testing-gate-promotion`, task 2):** `.husky/pre-push` invoca
> `scripts/ci/pre-push-tests.mjs`, que usa el reporter JSON y `numTotalTests`. Una selección vacía o un reporte
> ausente/inválido cae a la suite unitaria completa; una suite scoped/full roja sigue bloqueando. Tests de contrato
> en `scripts/ci/pre-push-tests.test.mjs`; falta validar el hook en un push real con diff sin tests relacionados.

### 10.7 Gate de firma de commits en `pre-push` (L2)

El hook `pre-push` clasifica **cada commit del rango de push** con `%G?` contra el **trust store versionado**
`allowed_signers` (raíz del repo), con un preflight **no bloqueante** y una política híbrida. Es la capa local
**temprana**: el enforcer autoritativo sigue siendo el check CI `Verify Commit Signatures` + ruleset (§9.3), y el
local no lo sustituye.

| Clasificación `%G?` | Significado                                | Acción                                                  |
| ------------------- | ------------------------------------------ | ------------------------------------------------------- |
| `G`                 | firma válida contra el trust store         | pasa                                                    |
| `N`                 | sin firma                                  | 🛑 **bloquea** (si el commit es posterior al cutoff)    |
| `B`                 | firma corrupta                             | 🛑 **bloquea**                                          |
| `E`                 | firma no comprobable localmente (web-flow) | ⚠️ warning con motivo, **no bloquea**                   |
| `U`                 | clave ausente del trust store local        | ⚠️ warning («No principal matched»), **no bloquea**     |
| `X`/`Y`/`R`         | clave expirada / revocada / no confiable   | ⚠️ warning con motivo, **no bloquea**                   |
| otra letra          | estado futuro de git                       | ⚠️ **fail-open** con warning (nunca bloqueo silencioso) |

- **Preflight:** si `allowed_signers` no existe o no es legible en la raíz del worktree, o si falta `ssh-keygen` en el
  `PATH`, el hook emite un warning con el motivo y **continúa sin bloquear por firma** (clon fresco / máquina nueva).
  El trust store se pasa explícitamente con `-c gpg.ssh.allowedSignersFile=<ruta absoluta>`: el gate **no depende**
  del `git config` global de la máquina.
- **Enumeración:** contrato STDIN de `pre-push` (`<local-ref> <local-sha> <remote-ref> <remote-sha>`), rango **por
  SHAs** `$REMOTE_SHA..$LOCAL_SHA --no-merges`; primer push `origin/main..$LOCAL_SHA`; tags y borrados se omiten.
- **Cutoff:** `SIGNING_ROLLOUT_DATE` (default `2026-08-01`, paridad con `ci.yml`) exime los commits anteriores;
  los grandfathered se reportan como exentos y nunca bloquean (ventana ±TZ declarada en el change de origen).
- **Orden:** fetch → guard de `origin/main` → **firma** → tests scoped. Si el gate bloquea, los tests **no** se pagan.
- **Sin `git verify-commit` en runtime:** la clasificación usa solo `%G?`; `verify-commit` es evidencia de diagnóstico.
- **Remediación al bloquear:** `git commit --amend -S` (commit más reciente) o
  `git rebase origin/main --exec 'git commit --amend --no-edit -S'` (commits anteriores). Un `rebase` destruye las
  firmas existentes y `--signoff` no re-firma, así que no se recomienda como remediación.
- **Escape honesto:** los únicos escapes son los explícitos del propio comando — `HUSKY=0 git push …` y
  `git push --no-verify` — visibles en el comando, nunca un estado normal. No existe otra salida condicional.
- **Nota de capas:** el gate local aplica a **todas** las ramas (`refs/heads/*`), mientras que el ruleset solo protege
  `~DEFAULT_BRANCH`. Alcance distinto y autoridad distinta: no se contradicen.

> Setup, sintaxis del trust store, alta/baja de claves y troubleshooting: `docs/learning/ci-cd/05b-commit-signing.md`
> (§F1.1 sintaxis, §F2 por qué NO `%G?` en CI sin trust store, §8.1 troubleshooting).

---

## 11. Estrategia shifting-left (capa local → CI)

> La estrategia **shifting-left** mueve la validación lo más temprano posible en el ciclo de vida del desarrollo:
> valida en el dev (barato y rápido) antes de llegar al remoto (caro y lento). Se compone de **3 capas espaciadas**
> que aumentan en costo y cobertura.

### 11.1 Las 3 capas de validación

| Capa                | Punto de ejecución                                                  | Qué valida                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Costo      | Bloqueo               |
| ------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | --------------------- |
| **L1 — Pre-commit** | En el dev (hooks `prepare-commit-msg`, `pre-commit` + `commit-msg`) | Format (prettier), lint (eslint), secrets (Gitleaks staged-only, fail-open solo ante herramienta rota), **DCO**: auto-signoff (`prepare-commit-msg`, inyección) + presencia (`Signed-off-by:` en `commit-msg`, validación y único gate local). Defense-in-depth: regla `/commit-all` del git-manager prompt (`-S -s` obligatorio, §10.4). **Sin SAST** — SAST diff-scoped vive en L2 + CI                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Muy bajo   | ✅                    |
| **L2 — Pre-push**   | En el dev (hook `pre-push`)                                         | `git fetch origin main --depth=1` + guard de `origin/main` + **verificación de firma** de commits con `%G?` contra `allowed_signers` (bloquea `N`/`B`; advierte `E`/`U`/`X`/`Y`/`R`) + **SAST diff-scoped** (`scripts/sast-diff.mjs`, modo local — mismo script/versión/packs que el CI: hallazgo ERROR nuevo bloquea, herramienta rota fail-open, skips visibles por tree sucio o diff sin JS/TS; presupuesto propio: objetivo < 60 s (RF-PP-06) **no alcanzado en Windows con Docker Desktop** — re-medido 2026-10-20: **135 s** con imagen cacheada sobre 385 archivos / 81 reglas (149 s en linked worktree), 22.7 s en `ubuntu-latest`; por eso el timeout del script es una **red de seguridad de 300 s**, no el enforcement del objetivo — con 60 s un scan correcto se degradaba a `tool-broken` → fail-open, y el corte por timeout degrada a fail-open con aviso) + regresión scoped vía `npm run test:changed --workspace=apps/<ws>` (server: solo `*.unit.test.js`; client: unit + integración de componente). **No valida DCO** (`commit-msg` es el único gate local). Mismo contrato de selección que CI — §10.6; detalle de firma en §10.7 y `docs/learning/ci-cd/05b-commit-signing.md` | Bajo-medio | ✅                    |
| **L2.5 — PR title** | En el dev (wrapper npm)                                             | Validación del título de PR contra Conventional Commits vía `npm run pr:create` (script `scripts/hooks/pr-title-check.js`) ANTES de `gh pr create`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Muy bajo   | ⚠️ (wrapper, no hook) |
| **L3 — CI**         | En GitHub (PR → main)                                               | Gates de gobernanza: firma de commits, Conventional Commits, DCO, dependency-review (ver §9). Gates de calidad pre-build: lint, typecheck, complejidad, dead-code, import-bounds, **Property-Based Testing (fast-check)** — job `property-tests` en STAGE 2 PRE-BUILD (SUBSTAGE 2D), blocking, sin `continue-on-error`, en `prebuild-tests-complete.needs` (change `property-based-testing-adoption`, promovido 2026-10-29). Suites unit/integración shardeadas por TIA.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Alto       | ✅ (2 checks ruleset) |

> **Dos taxonomías — no confundirlas.** Esta tabla usa **tiempos de ejecución** (L1 pre-commit, L2 pre-push, L2.5 PR
> title, L3 CI). `docs/learning/dco.md` usa el **modelo de capas DCO** (L0 identidad, L1 `prepare-commit-msg`, L2
> `commit-msg`, L3 CI). Mapeo: este tier L1 contiene las capas DCO L1 y L2; este tier L2 (pre-push) **no es capa
> DCO**; L2.5 es ajeno al DCO; y este tier L3 **es** la capa DCO L3. Los tiers de tiempo no se renumeran como capas
> DCO ni viceversa.

### 11.2 Por qué está espaciada así (por diseño)

- **Loop interno (L1)**: checks rápidos se ejecutan en cada `git commit` — segundos, sin infra. Fallan temprano y
  evitan contaminar el historial.
- **Loop intermedio (L2)**: la regresión de tests vive en `pre-push` (no en pre-commit) para mantener el ciclo de
  commit veloz; corre justo antes de que el código salga del dev.
- **Loop externo (L3)**: el CI en GitHub es el enforcer final de gobernanza e integridad (firma, calidad de mensajes,
  supply chain). El ruleset lo hace **obligatorio**, no opcional.

> **Regla de oro shifting-left:** la validación temprana (L1/L2) previene el _wasted feedback loop_ de esperar al CI
> para descubrir un error trivial de lint/format/secreto. La capa GitHub (L3) es la red de seguridad autoritativa
> (`required_signatures` + bypass **solo vía PR**, nunca push directo sin firma; §5.1).

---

## 12. Tooling local de seguridad y calidad (raíz del repo)

> Herramientas y configs que viven en la **raíz** del monorepo y soportan la capa local (pre-commit/pre-push) y los
> workflows de CI. Verificadas contra los archivos del repo.

### 12.1 Seguridad local

**Gobernanza de excepciones (change `security-exceptions-policy`):**
`security/exceptions.yml` es la única fuente de riesgos aceptados (schema
`id/tool/finding/scope/reason/owner/created/expires/ticket`, caducidad máxima
90 días); lo valida el job `security-exceptions-check` de `ci.yml` (2C,
blocking desde día uno, cableado a `prebuild-security-complete.needs`) vía `scripts/ci/security-exceptions.mjs`. `security/SLA.md`
fija los deadlines 7/30/90/best-effort y las reglas de reloj; el workflow
`.github/workflows/security-metrics.yml` publica las 7 métricas mensuales en el
issue `[monthly-security-metrics]` y en `security/metrics/YYYY-MM.md`. Runbooks:
`docs/runbooks/security/` (excepción vencida, CVE/KEV, fallo de herramienta,
licencia denegada, fix urgente bloqueado, PR rojo, escaneo sin reporte, secreto).

| Herramienta                               | Script npm / comando                                                                                                                            | Config                                                                                                                                                                                                               | Para qué                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Semgrep (SAST)**                        | `node scripts/sast-diff.mjs` (etapa SAST del hook `pre-push`; en CI: `SAST_MODE=ci`) / `sast:semgrep:full` (`semgrep.ps1`, full scan on-demand) | `scripts/sast-diff.mjs` (única fuente: versión + packs + exclusiones); `.semgrep/rules/` (reglas custom versionadas con fixtures); `.semgrep/.semgrep.yml` es LEGACY (packs comentados, los gates no lo referencian) | Análisis estático diff-scoped vía Docker (`semgrep/semgrep:<pinned>`) en `pre-push` + job `sast` del CI: packs `p/...` + `.semgrep/rules` con prioridad, `--severity ERROR --error --metrics off`, `--baseline-commit` (merge-base local / PR base en CI). El full scan on-demand (`sast:semgrep:full`) conserva sus 93 reglas `r/...` deduplicadas — excepción documentada (`docs/security/semgrep-rules.md`) |
| **Gitleaks (secrets)**                    | `security:secrets` (staged, `git --pre-commit --staged`) / `security:secrets:full` (`git` full history)                                         | `.gitleaks.toml` + `.gitleaksignore`                                                                                                                                                                                 | Detección de secretos; `useDefault=true` + `disabledRules=["generic-api-key"]` + 5 reglas custom con `keywords`/`entropy` (custom-api-key, jwt-secret, generic-secret, password, database-url) + allowlists ancladas + baseline histórico en `.gitleaksignore` (change `secret-scanning`)                                                                                                                      |
| **Trivy (SCA)**                           | `security:trivy:deps`                                                                                                                           | `scripts/security/dependency-scan.ps1`                                                                                                                                                                               | Escaneo de vulnerabilidades de dependencias (software composition analysis) local                                                                                                                                                                                                                                                                                                                              |
| **Checkov (IaC)**                         | `checkov -d . --soft-fail --config-file .checkov.yml` (paso advisory pre-commit)                                                                | `.checkov.yml` + baseline `.checkov.baseline`                                                                                                                                                                        | Higiene IaC (Dockerfile/terraform/kubernetes, reglas CKV\_\*): baseline fail-on-new (change `iac-scanning`); binario no en PATH local → degrada a advisory silencioso. CI: `checkov-iac` (PR) + `checkov-iac-weekly`                                                                                                                                                                                           |
| **Hadolint (Containerfile)**              | `hadolint -c .hadolint.yaml --failure-threshold warning apps/server/Dockerfile` (paso advisory pre-commit)                                      | `.hadolint.yaml` (failure-threshold info; trustedRegistries docker.io/ghcr.io)                                                                                                                                       | Calidad del Containerfile del server (ShellCheck sobre RUN, pin de versiones, registry allowlist). Capa separada de Checkov (`quality-gates.md` §2). CI: `containerfile-lint` (PR) + `containerfile-lint-weekly`                                                                                                                                                                                               |
| **Actionlint + Zizmor (pipeline config)** | `actionlint -config-file .github/actionlint.yaml` / `zizmor -c .github/zizmor.yml .github/workflows/` (pasos advisory pre-commit)               | `.github/actionlint.yaml` / `.github/zizmor.yml` (+ plantilla SARIF versionada)                                                                                                                                      | Workflows de GitHub Actions: actionlint (sintaxis/expresiones; binario real v1.7.12 — el stub npm WASM degrada) + zizmor via `uvx zizmor@1.30.1` (unpinned-uses, política `hash-pin` desde 2026-11-10). CI: `actionlint-advisory` + `zizmor-advisory` + `zizmor-weekly`                                                                                                                                        |
| **GuardDog (typosquatting)**              | `bash scripts/guarddog-verify.sh` → reporte `.tmp/guarddog.sarif` (paso advisory pre-commit)                                                    | `scripts/guarddog-verify.sh` (política única: GuardDog NO soporta config files)                                                                                                                                      | Typosquatting/dependency confusion en `package.json` via `uvx guarddog==3.2.0 npm verify` (pin + guard de versión, devDeps excluidas, sandbox obligatorio; Windows: Docker-only). CI: `typosquat-guarddog` + `guarddog-weekly`                                                                                                                                                                                 |

> Los 6 pasos advisory del pre-commit (npm-audit → checkov → hadolint → actionlint → zizmor → guarddog) corren tras el
> gate `set -e`, cada uno con `command -v` + `||`: no bloquean y degradan silenciosos si la herramienta no está
> disponible. Reportes en `.tmp/` (gitignored). Orden y detalle: §10.2.

### 12.2 Calidad y formato

| Herramienta       | Config                                                             | Para qué                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **lint-staged**   | `package.json` (`lint-staged` key)                                 | Aplica prettier + eslint solo a archivos staged en pre-commit                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **prettier**      | `.prettierrc.yaml` + `.prettierignore`                             | Formato (printWidth 80, singleQuote, semi, eol lf)                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **eslint**        | `eslint.config.js`                                                 | Lint (JS/JSX; `--fix --max-warnings 0`); complejidad max 20 fuente única + backend globals Node+Vitest sin browser (changes 2026-09-23; doc canónica `docs/learning/eslint-configuration.md`). Bloque `(6c)` de **pureza de propiedades** (change `pbt-hardening`, 2026-11-07): en `**/*.properties.unit.test.*` falla `Math.random`, `Date.now`, `fetch`/`XMLHttpRequest` y el import de `axios` — sin reloj ni red, un fallo de fast-check sigue siendo reproducible desde la semilla |
| **commitlint**    | `commitlint.config.js` (extends `@commitlint/config-conventional`) | Valida mensajes de commit (hook commit-msg + CI)                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **editorconfig**  | `.editorconfig`                                                    | Normas de edición (utf-8, eol lf, indent 2)                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **gitattributes** | `.gitattributes`                                                   | Normaliza eol=lf en todo el repo; crlf solo para `.bat/.cmd/.ps1`; binarios marcados binary                                                                                                                                                                                                                                                                                                                                                                                             |
| **markdownlint**  | `.config/.markdownlint.{json,ignore}`                              | Estructura Markdown (MD001–MD062) con MD013 a 120 y tablas/snippets exentos; `docs:lint` arregla y `docs:check` es el gate (job `docs-validation` de `ci.yml`, bloqueante). `.markdownlintignore` excluye solo artefactos no-doc (node_modules, dist, .github/styles, etc.); el inventario legacy ya fue normalizado (change `docs-normalize`), sin grandfathering. Doc: `docs/learning/docs-changelog-validation.md`                                                                   |
| **vale**          | `.config/.vale.ini` + `.github/styles/`                            | Prosa: repeticiones y parseo de front-matter (E201 aborta el run si el bloque `---` no es YAML válido). `Vale.Spelling`/`Vale.Terms` desactivadas en fase 1 (Vale no trae diccionario español; el vocabulario fuerza un casing que el corpus mezcla). Binario por `mise` (`aqua:vale-cli/vale` 3.22.0); en CI advisory                                                                                                                                                                  |

> **Migración TypeScript de `apps/server` — change activo `server-typescript-migration` (2026-09-23, en curso, no
> archivado):** su Fase 0 ampliará el tooling de esta sección a `.ts` ANTES de convertir el primer archivo — globs
> backend/complexity de `eslint.config.js` (fila eslint), scripts `lint`/`format` de `apps/server/package.json`,
> sección `apps/server` de `/knip.jsonc` (fila knip §12.3), regexes de `apps/server/.dependency-cruiser.cjs` (§13.4),
> `include` de `apps/server/vitest.config.js` y glob eslint de `lint-staged`. El `apps/server/tsconfig.json`
> (`allowJs`+`noEmit`+`nodenext`, sin build step — strangler fig) **ya existe** y el job `server-typecheck` de `ci.yml`
> **ya está activo y bloqueante** desde el change `quality-gates` (2026-09-26, ver §1 — la frase "hoy `if: false`" ya no
> aplica). Investigación canónica (2026-10-14): `docs/backend/server-typescript-migration-research.md`. Estado detallado:
> `openspec/changes/server-typescript-migration/`.
> **Contratos de dominio por módulo: `23/23 módulos con contratos de dominio (types.ts — 22 dirs + events/attendee)`**
> (change activo `server-ts-domain-interfaces`, 2026-10-18): cada módulo bajo `src/modules/` posee un `types.ts`
> autocontenido (entidad derivada de `Prisma.*GetPayload`, inputs `Create`/`Update`, `Filters` y tipo de resultado de
> servicio espejo de la respuesta real) cuyas firmas de dao/service/controller consumen — **cero cambio de
> comportamiento**, sin imports de tipos entre módulos (allowlist `@prisma/client`/`joi`/`src/utils/constants`).
> Verificado con `find apps/server/src/modules -name types.ts | wc -l` → 23. Gates: type-check ✓ · lint ✓ · test:unit
> 175/175 ✓ · depcruise 0 errores · `openspec validate --strict` PASS.
>
> **Contador de progreso: `235/236` convertidos + FASE 4 STRICT COMPLETA (2026-10-20) — `strict: true` activo con 0
> errores** (10/10 flags: noImplicitAny, noImplicitReturns, noFallthroughCasesInSwitch, strictNullChecks,
> strictBindCallApply, strictFunctionTypes, strictPropertyInitialization, useUnknownInCatchVariables,
> noUncheckedIndexedAccess, strict). Cambio `server-typescript-migration` — Fase 4 cerrada.
> Estado final: `apps/server` con **0 archivos `.js`/`.cjs`/`.mjs` ejecutables** — única excepción documentada: `.dependency-cruiser.cjs`
> (dependency-cruiser 18.2 no soporta config `.ts`, task 5.6). Los 9 de Fase configs → 5 convertidos a `.ts` (`vitest.config.ts`,
> `vitest.smoke.config.ts`, `vitest.scoped.config.ts` [añadido post-baseline TIA], `prisma/seed.ts`, `scripts/preview-smoke.ts`),
> 1 a JSON (`ecosystem.config.json` — PM2 no parsea `.ts`; cluster real verificado con `node_args: --import tsx`, 4 workers),
> 2 eliminados (`test-sanitize.js/.mjs` — huérfanos rotos), 1 excepción. `tests/` = 20/20 `.ts`.
> Gates de cierre: type-check ✓ · lint ✓ · depcruise 0 errores (7 warnings baseline) · test:unit 175/175 ✓ · test:smoke
> 16 ✓ ·
> seed `tsx` exit 0 ✓ · arranque PM2 cluster+tsx real ✓.
> Deuda registrada: integration tests `events-*` cuelgan bajo entorno vitest local (query idéntica responde en 53 ms
> fuera de
> vitest — diagnóstico 2026-10-18; CI es el gate de integration, design F2 §6).
> Convertidos: `config/{dotenv,cors,db}.ts`,
> `config/aws/{secret-manager.client,secrets}.ts`, `common/crypto/{hashValue,index}.ts`, `logger/{dev,uat,production,index}.ts`,
> `utils/constants/enums.ts`, `utils/joiSchemas/joi.ts` y 23 schemas de módulos (`*.joi.ts` +
> `events/schemas/event-rsvp.ts`), `settings/`,
> `attendance/`, `news/`, `users/`, `auth/`, `events/`, `clients/`, `employees/`, `expenses/`, `inventoryMovement/`,
> `notes/`, `payroll/`, `performanceEvaluation/`, `permission/`, `products/`, `providers/`, `purchase/`, `sales/`,
> `stock/`, `warehouse/`,
> `routes/v1/index.ts`, `tests/setupTest.ts`, `tests/setupGlobal.ts`, `tests/smoke/*.ts`, `tests/orphans/*.ts`,
> `tests/unit/properties/*.ts`, `tests/orphans/manual-test.ts`,
> `tests/integration/events/*.ts`, `tests/integration/notes/*.ts`,
> Gates verdes por lote: `type-check` exit 0, `lint --workspace=server-express` exit 0, `test:unit` (175/175 +
> intermitente A1 seed DB), `depcruise:server` (0 errores, 7 warnings baseline), `knip:server` exit 0.
> Detalle: `openspec/changes/archive/2026-10-15-server-ts-phase1-leaves/` (archivado el 2026-10-15 con sus specs
> sincronizadas en `openspec/specs/server-ts-leaf-conversion/`);
> `openspec/changes/archive/2026-10-16-server-ts-phase2-modules/` (completado y archivado el 2026-10-16, specs
> sincronizadas en `openspec/specs/server-ts-module-conversion/`: 24 módulos + `routes/v1` + `tests/` = 128 archivos
> convertidos, 9 de código muerto eliminados, `openspec validate --specs --strict` → 134 specs válidos, 3 bugs
> pre-existentes corregidos — H1-H3 en las tasks de ese change).

### 12.3 Herramientas de análisis (devDependencies raíz)

| Herramienta                       | Uso                                                                                                                                                                                                                                                                 |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **knip** (`6.32.2`)               | Detección de deps/archivos/exports muertos — config ÚNICA raíz `/knip.jsonc` (workspaces `.`/`apps/client`/`apps/server`/`e2e`; anidados eliminados 2026-09-23) + scripts `knip`/`knip:client`/`knip:server`/`knip:ci` (doc: `docs/learning/knip-configuration.md`) |
| ~~**depcheck**~~ (retirado)       | Retirado por `ci-stage4-sonar-quality-gate`: Stage 2 cubre deps usadas/no usadas con knip                                                                                                                                                                           |
| **dependency-cruiser** (`18.2.0`) | Valida arquitectura y dependencias entre módulos                                                                                                                                                                                                                    |
| **actionlint** (`2.0.6`)          | Lint de workflows GitHub Actions                                                                                                                                                                                                                                    |
| **omniroute** (`3.8.49`)          | Meta-herramienta (presente en el toolchain)                                                                                                                                                                                                                         |

> **OJO `actionlint`:** el paquete npm (`2.0.6`) es un stub WASM que NO equivale al binario real `v1.7.12` usado en
> CI/pre-commit (en CI corre en la imagen docker `rhysd/actionlint:1.7.12` y en local vía pre-commit, §13.5). El guard
> de versión del
> pre-commit degrada a advisory silencioso si solo existe el stub.

### 12.4 Configuración raíz del entorno

| Archivo                     | Contenido verificado                                                                                                              | Impacto                                                                                                           |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **`.nvmrc`**                | `22.23.1`                                                                                                                         | ÚNICA fuente de verdad de Node (rule 10 del §7); usado por `setup-monorepo` (`node-version-file`) y CI            |
| **`.npmrc`**                | `save-exact=true`, `engine-strict=true`, `legacy-peer-deps=false`, `workspaces-update=true`, `audit-level=moderate`, `fund=false` | Instala versiones exactas, falla con Node incompatible, audita dependencias `>= moderate`, sin telemetría de fund |
| **`.changeset/`**           | Config de Changesets                                                                                                              | Release versioning (ver §13)                                                                                      |
| **`.env` / `.env.example`** | Por componente (`apps/client`, `apps/server`)                                                                                     | Variables de entorno; nunca commiteadas (`.gitignore`)                                                            |
| **`allowed_signers`**       | Trust store SSH versionado en la raíz del repo (formato OpenSSH, **solo claves públicas**, namespace `git`)                       | Verificación local de firmas (gate L2 de `pre-push`, §10.7); alta/baja de claves vía PR + Signing Key en GitHub   |

> **Trust store de firmas (`allowed_signers`):** versionado en la raíz y consumido por el gate de `pre-push` (§10.7).
> La sintaxis exacta del fichero vive en `docs/learning/ci-cd/05b-commit-signing.md` §F1.1; el motivo por el que CI
> NO usa `%G?` sin trust store, en §F2; el troubleshooting, en §8.1. No se duplica aquí.
>
> **Políticas de seguridad como código (capas 2026-09-25→28, raíz):** `.checkov.yml` (+ baseline
> `.checkov.baseline`, IaC), `.hadolint.yaml` (Containerfile), `.github/zizmor.yml` y `.github/actionlint.yaml`
> (pipeline config), `.github/actionlint-sarif.tmpl` (plantilla SARIF versionada de actionlint v1.7.12 — la flag
> nativa `-format '{{template "sarif" .}}'` produce 0 bytes con exit 0) y `scripts/guarddog-verify.sh` (política única
> GuardDog). Todas versionadas y referenciadas incondicionalmente por pre-commit y CI.

---

## 13. Scripts de CI/CD locales y release (Changesets)

> Scripts ejecutables en la raíz (`scripts/`) y comandos npm (`package.json`) que materializan las operaciones de
> CI/CD local y de release. Verificados contra el repo.

### 13.1 Scripts de seguridad (`scripts/security/`)

| Script                                | Función                                                                                                                                                                                                                                                                                            | Usado en                                                            |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| **`sast-diff.mjs`** (raíz `scripts/`) | SAST diff-scoped compartido por el hook `pre-push` (modo local) y el job `sast` del CI (modo `ci`): versión/packs/exclusiones única fuente, baseline `--baseline-commit`, contrato de exit codes 0/1/otro, fail-open local / fail-closed CI, skips visibles, reporte `.tmp/sast-report.json` en CI | `.husky/pre-push` / `ci.yml` job `sast`                             |
| **`semgrep.ps1`**                     | SAST Semgrep full on-demand (excepción documentada: conserva sus 93 reglas `r/...` deduplicadas; lee la versión de `SEMGREP_VERSION` en `scripts/sast-diff.mjs` en runtime)                                                                                                                        | `sast:semgrep:full`                                                 |
| **`dependency-scan.ps1`**             | SCA Trivy sobre dependencias                                                                                                                                                                                                                                                                       | `security:trivy:deps`                                               |
| **`generate-security-digest.mjs`**    | Genera `security-digest.md` desde SBOM (CycloneDX) + OSV report + Gitleaks report                                                                                                                                                                                                                  | `security-digest.yml` (workflow semanal)                            |
| **`guarddog-verify.sh`**              | Política única GuardDog: pin `guarddog==3.2.0` con guard de versión (mismatch → exit 1), devDeps excluidas, sandbox obligatorio; `exec uvx guarddog==3.2.0 npm verify package.json "$@"`                                                                                                           | pre-commit (advisory), `typosquat-guarddog` (PR), `guarddog-weekly` |

### 13.2 Script de CI (`scripts/ci/check-coverage.mjs`)

Valida umbrales de cobertura de tests — insumo de los jobs de coverage (hoy `if: false` por CI incremental, §3.1).

### 13.3 Operaciones de release (Changesets)

| Comando npm            | Equivale a                                                    | Para qué                                       |
| ---------------------- | ------------------------------------------------------------- | ---------------------------------------------- |
| **`changeset`**        | `changeset`                                                   | Crear un changeset (bump + release notes)      |
| **`version:packages`** | `changeset version && npm install --ignore-scripts`           | Aplicar bumps de versión y actualizar lockfile |
| **`release`**          | `changeset git-tag` (CLI v3 renombró `changeset tag` — #2128) | Crear tags de release tras publicar            |

> Estos comandos locales alimentan el workflow **`release.yml`** (GitHub, push → main): `changesets/action` versiona
> paquetes con GitHub App token y re-verifica la firma del tip de main (ver §3.4).

### 13.4 Artefactos CI a nivel de app (referenciados por workflows)

Archivos que los workflows y hooks referencian pero residen en `apps/*`, no en la raíz. Verificados contra los
workflows.

| Archivo                                                                               | Función                                                                                                                                                                                             | Referenciado en                                                                                                                 |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| **`apps/server/scripts/preview-smoke.mjs`**                                           | Smoke test del backend en el entorno preview (valida health + rutas críticas tras Floci/Postgres emulado)                                                                                           | `preview.yml` (step 8)                                                                                                          |
| **`apps/server/vitest.config.js`** + **`apps/client/vitest.config.js`**               | Config de Vitest por workspace (usada por tests scoped y `check-coverage.mjs`)                                                                                                                      | `.husky/pre-push`, `scripts/ci/check-coverage.mjs`                                                                              |
| **`.dependency-cruiser.cjs` (raíz)**                                                  | Única fuente de verdad de los import boundaries del monorepo (change `import-boundaries`); los configs por workspace solo hacen `extends` + baseline en `.dependency-cruiser-known-violations.json` | `ci.yml` (jobs `client-import-bounds`, `server-import-bounds` — activos desde 2026-09-25), scripts `depcruise:*`, `lint-staged` |
| **`apps/client/.dependency-cruiser.cjs`** + **`apps/server/.dependency-cruiser.cjs`** | Capa fina de workspace: `extends` del config raíz (sin reglas duplicadas)                                                                                                                           | Scripts `depcruise:*` (siempre desde la raíz)                                                                                   |
| **`apps/client/webpack.depcruise.config.cjs`**                                        | Resolve-only: da a dependency-cruiser el alias `@` del client (no es un build config; Vite no lo lee)                                                                                               | `.dependency-cruiser.cjs` (`options.webpackConfig`)                                                                             |
| **`apps/server/Dockerfile`**                                                          | Build de la imagen del server (Phase 1 `docker-build` de deploy.yml)                                                                                                                                | `deploy.yml`                                                                                                                    |
| **`apps/server/ecosystem.config.js`**                                                 | Config PM2 del server (referenciada en allowlist de `.gitleaks.toml`)                                                                                                                               | `.gitleaks.toml` (allowlist)                                                                                                    |

> **Observación:** `preview-smoke.mjs` no está bajo el directorio raíz `scripts/` (convención §13.1/§13.2), sino en
> `apps/server/scripts/`. Cambiarlo de ubicación alinearía la convención, pero requiere actualizar la referencia en
> `preview.yml`.

### 13.5 Inventario de acciones y versiones de tooling

Versiones EXACTAS de GitHub Actions de terceros y del tooling de test, verificadas contra `.github/workflows/*.yml` y
los `package.json` (2026-08-30; ampliado 2026-09-28 con la ola de capas 2026-09-25→28). Útiles para auditoría de supply
chain y permiten fijar SHA-pinning de forma uniforme
(hoy `allowed_actions=all`, §5.4).

> **Nota (2026-11):** con la retirada de `ci-enterprise.yml` (§5.9) el drift de pins se reduce a las filas de
> `checkout`, `setup-node` y `download-artifact`: `dorny/paths-filter` y `github/codeql-action/*` quedaron en versión
> única al desaparecer el workflow que arrastraba `@v3`. Esas dos filas se conservan como historial de la
> consolidación (era el motivo de los Gaps de drift), no como drift vigente.

**Actions oficiales de GitHub (`actions/*`) — versiones inconsistentes entre workflows:**

| Action                            | Versiones usadas                                     | Workflows                                                                                                                                 |
| --------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `actions/checkout`                | **@v6** vs **@v5** vs **@v5.0.0**                    | @v6 → release.yml; @v5 → ci.yml/deploy.yml/preview.yml/security.yml/scheduled-security.yml; @v5.0.0 (pin) → security-digest.yml           |
| `actions/setup-node`              | **@v5** vs **@v4**                                   | @v5 → deploy.yml/preview.yml/release.yml/security.yml/flaky-weekly.yml; @v4 → solo ci.yml (L393, L2213). `ci-enterprise.yml` ya no existe |
| `actions/upload-artifact`         | **@v7**                                              | ci.yml, security.yml, security-digest.yml, scheduled-security.yml                                                                         |
| `actions/download-artifact`       | **@v4** vs **@v5**                                   | @v4 → ci.yml; @v5 → security-digest.yml                                                                                                   |
| `actions/github-script`           | **@v8**                                              | scheduled-security.yml, security-digest.yml                                                                                               |
| `actions/create-github-app-token` | **@v2**                                              | release.yml                                                                                                                               |
| `anomalyco/opencode/github`       | **ELIMINADO 2026-09-14** (era `@5d5c35ee…`, SHA-pin) | ~~opencode-review.yml~~ → steps inline: install binario pineado v1.18.31 + `opencode github run` (fix rate-limit, §9.3.8)                 |

**Actions de terceros:**

| Action                                  | Versión                                       | Workflow / uso                                                                                                                                                                                                                        |
| --------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `changesets/action`                     | **@v2.1.2** (pin exacto, 2026-09-22)          | release.yml (versionado de paquetes, modo API) con `@changesets/cli` ^3.0.3. Historial: @v2 roto 08→09/2026 → pin @v1.9.0 → pareja soportada v2↔CLI v3. Regla: action v1.x ↔ CLI v2; action v2.x ↔ CLI v3 (subir ambos en un solo PR) |
| `amannn/action-semantic-pull-request`   | @v6                                           | pr-metadata.yml (PR Title Lint, antes ci.yml)                                                                                                                                                                                         |
| `KineticCafe/actions-dco`               | @v3.2.0                                       | ci.yml (DCO)                                                                                                                                                                                                                          |
| `dorny/paths-filter`                    | **@v4** (uniforme tras la retirada)           | @v4 → ci.yml (único consumidor vivo); el `@v3` vivía solo en `ci-enterprise.yml`, retirado en 2026-11 (§5.9) → drift cerrado                                                                                                          |
| `dorny/test-reporter`                   | @v3                                           | ci.yml (×5: unit/integration/smoke/e2e)                                                                                                                                                                                               |
| `rhysd/actionlint` (imagen docker)      | v1.7.12 (pinned)                              | ci.yml (`actionlint-advisory`: `docker run … rhysd/actionlint:1.7.12`, blocking desde 2026-11-10) + pre-commit local. NO existe job bloqueante ni download-script en CI                                                               |
| `SonarSource/sonarqube-scan-action`     | @v8.5.1                                       | ci.yml (`client-sonarqube`/`server-sonarqube`, flip `SONAR_ENABLED`)                                                                                                                                                                  |
| `github/codeql-action/*`                | **@v4** (uniforme tras la retirada)           | @v4 → security.yml (`init`/`analyze`; `autobuild` comentado) y scheduled-security.yml; el `@v3` + autobuild duplicado desapareció con `ci-enterprise.yml` (§5.9) → drift y doble definición cerrados                                  |
| `gitleaks/gitleaks-action`              | @v3                                           | security.yml (licensed)                                                                                                                                                                                                               |
| `anchore/sbom-action`                   | @v0.24.0                                      | security.yml, security-digest.yml (SBOM)                                                                                                                                                                                              |
| `google/osv-scanner-action`             | @v2.5.0                                       | security-digest.yml (OSV)                                                                                                                                                                                                             |
| `peter-evans/find-comment`              | @v4                                           | preview.yml                                                                                                                                                                                                                           |
| `peter-evans/create-or-update-comment`  | @v5                                           | preview.yml (PR comment)                                                                                                                                                                                                              |
| `step-security/harden-runner`           | @v2                                           | deploy.yml (Phase 2, ×3 jobs)                                                                                                                                                                                                         |
| `aws-actions/configure-aws-credentials` | @v6                                           | deploy.yml (Phase 2 — SKIPPED sin AWS)                                                                                                                                                                                                |
| `aws-actions/amazon-ecr-login`          | @v2                                           | deploy.yml (Phase 2 — SKIPPED sin AWS)                                                                                                                                                                                                |
| `bridgecrewio/checkov-action`           | @v12                                          | ci.yml (checkov-iac — artifact-only en PR; Code Scanning solo en weekly, categoría `checkov-iac`)                                                                                                                                     |
| `hadolint/hadolint-action`              | @v3.1.0                                       | ci.yml (containerfile-lint — SARIF, categoría `hadolint`)                                                                                                                                                                             |
| `astral-sh/setup-uv`                    | @b75a909f… (SHA-pin del tag v6.7.0, regla A4) | ci.yml (zizmor-advisory, typosquat-guarddog) + scheduled-security.yml (zizmor-weekly, guarddog-weekly)                                                                                                                                |
| `oasdiff/oasdiff-action/breaking`       | **@v0.2.3** (pin SHA-40, 2026-12-02)          | ci.yml (`api-breaking-changes` — gate de breaking changes del contrato OpenAPI, `fail-on: ERR`; política en `.oasdiff.yaml`)                                                                                                          |

**Imágenes Docker de terceros (`docker://` / `docker run`):**

| Imagen                       | Tag       | Workflow / uso                                                         |
| ---------------------------- | --------- | ---------------------------------------------------------------------- |
| `semgrep/semgrep`            | `1.176.1` | ci.yml (sast-semgrep, baseline contra base sha del PR)                 |
| `zricethezav/gitleaks`       | `v8.30.1` | ci.yml (secrets staged) + scheduled-security.yml (full history)        |
| `aboutcode/scancode-toolkit` | `32.5.0`  | ci.yml (license-pr-diff) + scheduled-security.yml (license audit)      |
| `bridgecrew/checkov`         | `3`       | scheduled-security.yml (checkov-iac-weekly, política `.checkov.yml`)   |
| `hadolint/hadolint`          | `v2.15.1` | scheduled-security.yml (containerfile-lint-weekly, montaje `$PWD:/io`) |

**Tooling de test (devDependencies):**

| Tool                              | Versión                                               | Donde                                                  |
| --------------------------------- | ----------------------------------------------------- | ------------------------------------------------------ |
| `vitest`                          | `4.0.18` (raíz + server `^4.0.18`), `^4.1.0` (client) | tests unit/integration, `check-coverage.mjs`, pre-push |
| `@playwright/test` / `playwright` | `1.58.2`                                              | e2e/ (Playwright E2E)                                  |

**Tooling de seguridad (uvx / scripts — NO devDependencies):**

| Tool         | Versión                                                         | Donde                                                                                        |
| ------------ | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `uv` / `uvx` | local `0.11.16` (anaconda); runners via setup-uv SHA-pin v6.7.0 | instala zizmor/guarddog pineados; Windows: guarddog requiere Docker (uvx no compila nono-py) |
| `zizmor`     | `1.30.1` (uvx, versión exacta + guard de versión)               | `zizmor-advisory` (PR), `zizmor-weekly`, pre-commit (política `.github/zizmor.yml`)          |
| `guarddog`   | `3.2.0` (pin + guard en `scripts/guarddog-verify.sh`)           | `typosquat-guarddog` (PR), `guarddog-weekly`, pre-commit (wrapper)                           |

> **Lectura:** la columna "versiones usadas" evidencia la falta de uniformidad (checkout v6/v5/v5.0.0, setup-node
> v5/v4, paths-filter v4/v3, download-artifact v4/v5, codeql v4/v3). Esto NO rompe nada hoy, pero amplía la superficie
> de supply chain y dificulta un `allow-list`/SHA-pinning coherente (§5.4, §6).

---

> **Regla:** un change **archivado** (con fecha en `openspec/changes/archive/`) es evidencia de implementación
> completada. Un change que sigue en `openspec/changes/` es trabajo abierto — verificar con `gh api` (§3) antes de
> asumir que algo está vivo.

---

## Coverage Baselines (Jul 2026) — Integración ci-quality-gates

Medidos `npm run test:coverage`; alimentan thresholds `ci-test-integration`.

- Client (`apps/client`): statements 84%, branches 49%, functions 63%, lines 85% (Jul 2026)
- Server (`apps/server`): statements 39%, branches 18%, functions 7%, lines 39% (Jul 2026)
- Nota: thresholds configurados en cambio `ci-test-integration`; deben ser ≤ baselines.

## 15. Compresión (gzip/brotli) — delegación al CDN (change `ci-build-compression-verify`)

- **nginx no comprime**: `apps/server/nginx.conf` no declara `gzip`; la imagen base `nginx:alpine` sirve los assets sin
  `Content-Encoding`. La compresión se delega al CDN (CloudFront).
- **Smoke test (`frontend-headers-smoke`)**: verifica que nginx sirve los assets **sin** `Content-Encoding` incluso con
  `Accept-Encoding: gzip`, confirmando que nginx no comprime.
- **Configuración requerida en CloudFront** (manual/periódica hasta tener IaC):
  - Habilitar compresión automática (gzip + brotli) en la distribución.
  - Comportamiento por defecto: `Compress objects automatically` = Yes.
  - `Accept-Encoding` debe estar en la cache policy (o forwarded) para que el CDN sirva la variante correcta.
- **Checklist de verificación manual del CDN**:
  - [ ] `curl -sI -H "Accept-Encoding: gzip,br" https://<cdn-host>/assets/<asset>.js` devuelve `Content-Encoding: gzip`
        (o `br`).
  - [ ] Sin `Accept-Encoding`, la respuesta no incluye `Content-Encoding`.
  - [ ] `Vary: Accept-Encoding` presente en la respuesta.
  - [ ] Tamaño transferido < tamaño del asset sin comprimir.
- **No-goals**: no se precomprime en el build; no se cambia `nginx.conf`.

## 16. Integridad del registry en el lockfile (change `ci-build-registry-integrity`)

- **`.npmrc` raíz** declara `registry=https://registry.npmjs.org/` explícito (defensa en profundidad; no pinea scopes).
- **Gate CI** (`lockfile-audit` job, step "Verify registry integrity of resolved URLs"): falla si algún `resolved` del
  `package-lock.json` es una URL absoluta distinta de `https://registry.npmjs.org/`. Se excluyen `git+`, `file:` y paths
  de workspace (`apps/*`, `e2e`).
- **No-goals**: no registro privado, no scopes, no cambio de gestor de paquetes, no toca pipeline de imagen.
- **Falsos negativos**: el gate detecta drift de fuente, no sustituye a `npm audit`/OSV ni valida `integrity`.

## 17. Drift de configuración de build (change `ci-build-config-drift`, PW.6.2)

- **Rutas vigiladas** (`.github/config-baseline.json`): `apps/server/Dockerfile`, `apps/server/tsconfig.build.json`, `tsconfig.base.json`.
- **Propiedad**: `@Freelancer-soluctions/devops-team` en `.github/CODEOWNERS` (al final del archivo, last-match-wins).
- **Gate**: job `config-drift` en `ci.yml`, cableado a `prebuild-governance-complete` (required check del ruleset).
  Falla si el SHA256 de alguna ruta difiere del baseline o si la ruta falta.
- **Base image allowlist** (change `ci-build-base-image-allowlist`): el mismo job ejecuta
  `node scripts/ci/validate-base-image.mjs`, que compara la primera `FROM` de `apps/server/Dockerfile` (imagen + digest)
  contra `.github/approved-base-images.json`. Detalle en §29.3.
- **Alcance**: solo PR/merge queue. No detecta drift post-merge (no hay ejecución programada).
- **Modelo de amenaza**: un PR puede cambiar config y baseline juntos. La garantía real es que `.github/**` exige
  revisión de devops; el job por sí solo no lo impide.
- **Actualizar el baseline (cambio intencional de config)**:
  1. Modificar el archivo y regenerar el hash: `git cat-file blob HEAD:<ruta>` no sirve para el cambio local; usa
     `sha256sum <ruta>` sobre el worktree (los archivos están normalizados a LF por `.gitattributes`).
  2. Actualizar la entrada en `.github/config-baseline.json` en el mismo PR.
  3. Solicitar review de `@Freelancer-soluctions/devops-team`.
- **Regenerar desde HEAD** (verificación): `git cat-file blob HEAD:<ruta> | sha256sum`.

## 18. Integridad de herramientas de build (change `ci-build-tool-integrity`, PW.6.1)

**Política de instalación en CI (obligatoria):**

- `mise install --locked` (o `jdx/mise-action` con `install_args: --locked`; `MISE_LOCKED=1` ya está en `ci.yml`). Nunca
  `mise install` sin `--locked` en un `run:`.
- `npm ci` (no `npm install`). `npm ci` valida el sha512 de cada entrada de `package-lock.json`. Aplica a los jobs que
  instalan dependencias (vía `.github/actions/setup-monorepo` o `npm ci` directo); no todos los workflows instalan
  dependencias.
- Actualizar el lockfile de Mise o de npm es un cambio intencional en PR: `mise lock` /
  `npm install --package-lock-only`, con el lockfile commiteado.

**Gates vigentes que cubren esta política:**

| Gate                                       | Dónde                                                            | Qué bloquea                                                                                                                                                                       |
| ------------------------------------------ | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `toolchain-verify` (`ci.yml`)              | `mise lock --check`, paridad de versiones, `toolchain-audit.mjs` | Drift de `mise.lock`; herramientas fuera de Mise; `npm install` / `mise install` sin `--locked` (regla `npm-install` / `mise-install-unlocked`, change `ci-build-tool-integrity`) |
| `MISE_LOCKED=1` + `install_args: --locked` | `ci.yml` (todos los usos de `jdx/mise-action`)                   | Instalación de herramientas distinta del lock                                                                                                                                     |
| zizmor `unpinned-uses: hash-pin`           | `.github/zizmor.yml`                                             | Acciones sin SHA                                                                                                                                                                  |
| `permissions: {}` global                   | `ci.yml`                                                         | Permisos implícitos del `GITHUB_TOKEN`                                                                                                                                            |

**Cómo se verifica localmente:** `npm run test:scripts -- scripts/ci/toolchain-audit.test.mjs` y `node scripts/ci/toolchain-audit.mjs`.

**Excepción:** si un workflow necesita legítimamente `npm install`, no se desactiva la regla: se documenta la excepción
en este apartado y se revisa con devops.

**Fuera de alcance:** verificación de hash por binario individual (mise y npm ya cubren la cadena).

## 19. SLSA target: L2 (push a main) — change `ci-build-slsa-declaration`

**Criterio de aceptación:** los artefactos publicados en `push` a `main` cumplen SLSA L2:

- Build en plataforma alojada: los jobs de `build.yml` usan `runs-on: ubuntu-latest`; no hay self-hosted runners.
- Provenance firmada por la plataforma: `actions/attest-build-provenance` (SHA-pineado, `build.yml`) con
  `subject-digest` del push. Firma keyless vía OIDC; no hay secreto de firma.
- Permisos mínimos: `permissions: {}` global (`build.yml:40`, `ci.yml:3`).

**Alcance y excepciones:**

- `push` a `main`: attestation SLSA (`if: github.event_name == 'push'`).
- `merge_group`: la imagen se publica en GHCR (`build.yml` push y login) pero **sin attestation SLSA**. Motivo
  (`build.yml:340-343`): el commit de la merge queue es efímero y puede ser eyectado; la attestation vincularía un
  commit que no aterrizó en main.
- `pull_request`: no se publica, no se attesta.

**Por qué L3 queda fuera:** L3 exige aislar la generación de provenance de los pasos de build. Hoy `id-token: write` y
`attestations: write` están a nivel de job en `image` (`build.yml:243-244`), así que cualquier step del job puede
solicitar tokens OIDC, incluidos `run:` de usuario y acciones de terceros. No hay secreto de firma que aislar: el
problema es la identidad OIDC compartida, no una clave. Referencia: G5 en `docs/learning/build-gap-analysis.md:88-96`.

**Condiciones para reconsiderar L3:**

- Distribución externa de artefactos (o requisito contractual de L3).
- Mover la attestation a un job o reusable workflow separado, sin `id-token` en el job de build.

**Entorno de build:** GitHub-hosted efímero. No se introducirán self-hosted runners sin hardening previo: OIDC,
aislamiento y runners efímeros.

**Verificación de la declaración:** attestation creada en CI run 46743391639 (push a `main`, commit a2d934a6...): step
"Attest build provenance" = success, subject-digest
sha256:f2ad4a4c9891c6124086cd8e551dcb8936f1ccf6087fe645242650a7dafd7bbb, attestation 74853404. Verificación vía API
pública de attestations confirma subject, workflow (`build.yml`), repo, evento `push` y runner `github-hosted`. El
comando `gh attestation verify` contra GHCR no se pudo ejecutar porque el manifest ya fue recolectado
(MANIFEST_UNKNOWN); para una verificación literal futura sobre una imagen vigente:
`gh attestation verify oci://ghcr.io/freelancer-soluciones/project-one:<tag> --repo Freelancer-soluciones/Project-one`.

## 20. Instalación reproducible (change `ci-build-workflow`)

- **`npm ci --ignore-scripts`** en todos los jobs que instalan dependencias (`build.yml:74,114,164,678`;
  `setup-monorepo/action.yml:24`; `Dockerfile:54`). `--ignore-scripts` evita ejecutar lifecycle scripts de dependencias
  en el runner (superficie de ataque).
- **Lockfile gate** (`ci.yml:2004-2014`, job `lockfile-audit`): falla si un `package.json` cambió sin actualizar
  `package-lock.json`. `npm ci` valida sha512 contra el lockfile.
- **Prisma generate explícito** (reemplaza el `postinstall` omitido por `--ignore-scripts`): `npx prisma generate` en
  `build.yml:80,682` y `Dockerfile:54`.

## 21. Codegen artifacts (OpenAPI) + gates de drift y de compatibilidad (changes `ci-shifting-left` / `ci-oasdiff-breaking-gate`)

- **Artefacto versionado**: `apps/server/openapi.yaml` commiteado en el repo (fuente de verdad del contrato).
- **Gate pre-build de drift** (`ci.yml:2958-2986`, job `api-contract`): ejecuta `npm run openapi:generate` y falla si
  `git diff --exit-code apps/server/openapi.yaml` detecta drift (el YAML regenerado no coincide con el commiteado).
- **No hay codegen GraphQL** en el repo (GraphQL solo aparece como dependencia transitiva).
- Cableado a `prebuild-quality-complete` (change `ci-shifting-left`).

### 21.1 Gate de breaking changes (oasdiff) — change `ci-oasdiff-breaking-gate`

Spectral valida la **calidad** del spec nuevo; no ve el delta. El gate de compatibilidad compara la base del PR contra
`HEAD` y falla cuando el cambio rompe consumidores (`fail-on: ERR`).

- **Job** (`ci.yml:2988-3062`, job `api-breaking-changes`, `name: 'Prebuild Quality: API Breaking Changes'`):
  path-scoped a `server` + `pull_request` (misma condición que `api-contract`), `timeout-minutes: 5`,
  `permissions: contents: read` + `pull-requests: write` (comentario con el enlace al review side-by-side; en PRs desde
  forks el token es de solo lectura y el enlace cae al job summary).
- **Política** (`.oasdiff.yaml`, raíz): `fail-on: ERR`. Es el mismo archivo que usa un dev en local, así que el
  veredicto es reproducible sin flags extra:
  `oasdiff breaking origin/main:apps/server/openapi.yaml HEAD:apps/server/openapi.yaml`.
- **Precedencia y anti-tamper**: input `with:` > `.oasdiff.yaml` > defaults. El job declara además `fail-on: ERR` en el
  input para que un PR no pueda rebajar el gate editando el YAML de política en el mismo diff que introduce el breaking
  change; los dos valores se cambian juntos.
- **Base en el clon**: `checkout` con `fetch-depth: 0` (oasdiff resuelve `origin/<base_ref>:…` con `git show`). Sin la
  base, el guard daría `exists=false` y el gate quedaría inerte en silencio.
- **Guard** (`Resolve base spec availability`): distingue rama base ausente (falla: error de configuración, un verde
  sería falso) de spec ausente en la base (primera publicación del contrato → `exists=false`, skip autorizado con
  `::notice::`).
- **Action**: `oasdiff/oasdiff-action/breaking` pinneada por SHA-40 (`v0.2.3`). La raíz del repo no tiene `action.yml`:
  la acción es la sub-ruta `/breaking`.
- **Evidencia**: `output-to-file: oasdiff-report.txt` + `upload-artifact` (`oasdiff-breaking-report`, 30 días) con
  `if: always() && hashFiles(...) != ''`. El entrypoint de la action tolera el exit 1 y escribe el archivo **solo cuando
  hay breaking changes** (el caso que necesita auditoría); en un pass limpio no existe archivo y el guard `hashFiles`
  evita que el upload falle — el veredicto verde lo deja el propio step.
- **Cableado**: `api-breaking-changes` está en `prebuild-quality-complete.needs` y en `SERVER_JOBS` de
  `scripts/ci/quality-aggregator-verdict.mjs` (skip autorizado si el área `server` no cambió O si el base spec tiene refs inválidos para oasdiff — change `ci-aggregator-skip-authorization` 2026-12-08; un
  `failure`/`cancelled` o un skip no autorizado tiran el agregador). Tests en `quality-aggregator-verdict.test.mjs`
  (verbatim, `npm run test:scripts`).
- **Excepciones**: `.oasdiff.yaml` documenta `err-ignore` (regex por línea; oasdiff no soporta fechas de expiración) y
  `severity-levels` (`<check-id> none`) como alternativa. Hoy no hay ninguna. Sin gate de `MISSING-VERSION-BUMP` (fase
  2).

## 22. Compilación (change `ci-build-workflow` / `ci-typescript-strict-config`)

- **Backend**: `npx tsc -p apps/server/tsconfig.build.json` (`build.yml:88`; `Dockerfile:81`). `noEmitOnError` heredado
  de `tsconfig.base.json:32`. El script npm `build` de `apps/server` usa `tsc -b` (project references), pero el CI usa
  `-p` para paridad con el Dockerfile.
- **Frontend**: `npm run build --workspace=apps/client` (`vite build`, `build.yml:117,126,167`).
- **Determinismo**: job `frontend-determinism` (`build.yml:95-139`) ejecuta dos builds seguidos y compara SHA256 de los
  assets; falla si difieren.

## 23. Bundling + minificación (change `ci-build-workflow`)

- **Solo frontend**: minificación dentro de `vite build` (esbuild default, `apps/client/vite.config.js:14-20` solo
  configura `sourcemap: 'hidden'`; no deshabilita `build.minify`).
- **Backend**: no hay bundler; `tsc` emite JS a `dist/`. No se minifica.
- **Source maps**: `sourcemap: 'hidden'` genera `.map` pero no los referencia en el JS (verificado por
  `frontend-headers-smoke`: los `.map` devuelven 404 en nginx).

## 24. Docker image build (change `ci-build-workflow`)

- **Multi-stage Dockerfile** (`apps/server/Dockerfile`): etapa `base` (23), `deps` (27), `build` (59), `runtime` (87).
- **Buildx + BuildKit**: `docker/setup-buildx-action` (`build.yml:272`) + `docker/build-push-action` (`build.yml:306-325`).
- **Base por digest**: `FROM node:22-alpine@sha256:1314fb30...` (`Dockerfile:23`) — digest pineado, no tag mutable.
- **Publicación**: solo en `push` a `main`/tags y `merge_group` (`push: ${{ github.event_name != 'pull_request' }}`,
  `build.yml:315`). PRs construyen pero no publican.

## 25. Multi-arch (decisión documentada)

- **Solo `linux/amd64`**: no hay clave `platforms:` en `build-push-action` (`build.yml:306-325`), así que buildx usa el
  host (ubuntu-latest = amd64). No hay target ARM en ningún workflow.
- **Justificación**: no existe destino ARM en producción hoy. Documentado en el diagrama §23.3 ("Multi-arch: solo
  linux/amd64 hasta existir destino ARM").
- **Reconsiderar cuando** exista un destino ARM (ECS Graviton, etc.).

## 26. Hermetic build pragmático (change `ci-build-workflow`)

- **Lockfile**: `npm ci` valida sha512 contra `package-lock.json` (no `npm install`).
- **Base por digest**: imagen base pineada por SHA256 (`Dockerfile:23`).
- **Versiones fijas**: actions pineadas por SHA completo con comentario de versión (`build.yml:59,65,272,290,307`);
  `.nvmrc` = única fuente de verdad de Node (§7 regla 10); `mise.lock` para herramientas.
- **Reproducibilidad**: `SOURCE_DATE_EPOCH` = fecha del commit (`build.yml:264-270`); `version.json` usa commit + fecha
  del commit, nunca `Date.now()` (`scripts/write-version.mjs:43-65` aborta si no hay SHA/epoch válido).
- **Pragmático**: no es hermético al 100% (no se fijan todas las dependencias transitivas por hash, ni se usa un
  registry privado). Suficiente para detectar drift de fuente.

## 27. Build caching (change `ci-build-cache-poisoning`)

- **`cache-from: type=gha,scope=server-image`** incondicional (`build.yml:324`): los PRs (incluidos forks) leen caché →
  builds rápidos.
- **`cache-to` condicionado** (`build.yml:325`):
  `${{ github.event_name != 'pull_request' && 'type=gha,mode=max,scope=server-image' || '' }}` — solo `push` a main/tags
  y `merge_group` escriben caché. Los PRs nunca escriben capas que luego consuma un run de `main`.
- **Cache npm deshabilitado** en todo el workflow (`package-manager-cache: false`, `build.yml:68,111,161,672`) por el
  mismo motivo (anti cache-poisoning).
- **Verificado**: PR de prueba confirmó `cache-from` activo y `cache-to` vacío en los logs de `build-push-action` (run
  46562231902, job `Build: Server Image`).

## 28. Metadatos de build (changes `ci-write-version-metadatos` / `ci-image-oci-labels`)

- **`version.json`** generado en build con `GITHUB_SHA` (commit) y `SOURCE_DATE_EPOCH` (fecha del commit) como
  build-args (`build.yml:313-315`); escrito en el Dockerfile (`Dockerfile:82-83`) vía `scripts/write-version.mjs`.
- **Etiquetas OCI** (`build.yml:298-304`): `org.opencontainers.image.revision` (= commit), `created` (= fecha del
  commit), `version` (= package.json version), `source`, `title`, `description`.
- **Tags de imagen**: `type=sha,format=long` (`sha-<commit>`) y `type=sha,format=short,prefix=candidate-sha-`
  (`candidate-sha-<short>`, change `ci-stage5-candidate-registry`) desde Stage 3; los tags estables
  (`sha-<short>`, `vX.Y.Z`) los crea Stage 5 tras el digest-gate (§29.11/§29.14). Los despliegues usan el **digest**,
  no los tags mutables.
- **Gate de coherencia** (change `ci-oci-labels-coherence`, 2026-12-03): job `oci-labels-version-coherence` de
  `build.yml` que coteja ambos artefactos con el commit vía `scripts/ci/verify-image-metadata.mjs` (testeado en
  `npm run test:scripts`). En todos los eventos valida `version.json`; con imagen publicada valida además las cuatro
  labels OCI contra el commit, `version.json` y el tag. Detalle y limitaciones en §29.7.

## 29. Escaneo de imagen de contenedor (Trivy) + SBOM + paquete de traspaso (changes `ci-build-workflow` / `ci-slsa-declaration` / `ci-build-sbom-validation` / `ci-build-trivy-hardening` / `ci-build-scan-evidence` / `ci-build-malware-scan` / `ci-build-security-aggregator` / `ci-build-runner-hardening` / `ci-build-transfer-package` / `ci-stage5-publish-gate` / `ci-stage5-versioning` / `ci-stage5-tag-immutability` / `ci-stage5-candidate-registry`) <!-- markdownlint-disable-line MD013 -->

### 29.1 Escaneo de imagen (Trivy)

- **Job `trivy`** en `build.yml:767-1038`, corre después de `image`, solo en `push` a `main`/tags y `merge_group`
  (`if: github.event_name != 'pull_request'`).
- **Blocking**: `scan-type: image`, `severity: CRITICAL,HIGH`, `ignore-unfixed: 'true'`, `exit-code: '1'`, formato SARIF
  → `trivy-image-blocking.sarif`. Sube a Security tab.
- **Advisory**: `if: always()`, `continue-on-error: true`, todas las severidades, `exit-code: '0'` → `trivy-image-advisory.sarif`.
- **Autenticación**: `TRIVY_USERNAME/TRIVY_PASSWORD` con `GITHUB_TOKEN` para pull de GHCR.
- **Ajustes verificados** (researcher, 2026-12-01):
  - `--ignore-unfixed` es shorthand de `--ignore-status affected,will_not_fix,fix_deferred,end_of_life`, así que ese
    grupo **no llega al gate bloqueante**.
- **Cierre del hueco `will_not_fix`/EOL** (change `ci-build-trivy-hardening`): dos steps nuevos en el job `trivy`,
  después del scan bloqueante y con `if: always()` (el job ya es rojo si el bloqueante falla; estos steps añaden el
  diagnóstico del grupo sin-fix).
  - `Trivy scan (JSON — inventario sin filtro de fix)`:
    `trivy image --format json --severity CRITICAL,HIGH --skip-db-update` sobre el mismo digest (`$IMAGE_REF` por `env`,
    nunca interpolado en `run:`), con la BD ya descargada.
  - `Verify will_not_fix / EOL findings`: `node scripts/ci/validate-trivy-unfixed.mjs trivy-image-unfixed.json`
    (blocking, fail-closed). Filtra `Severity ∈ {CRITICAL, HIGH}` y
    `Status ∈ {will_not_fix, fix_deferred, end_of_life}`; cada hallazgo debe estar cubierto por una excepción **activa**
    en `security/exceptions.yml` (`tool: trivy`, `finding: <CVE>`, `expires ≥ hoy`). Sin excepción → exit 1 con la lista
    de CVEs. Si el JSON no existe, está vacío o no parsea → exit 1.
  - **Excepción válida** (el schema completo — `id`, `scope`, `reason`, `owner`, `created`, `expires` ≤ 90 días,
    `ticket` — lo valida `security-exceptions-check`, que corre en `ci.yml` job `config-drift`): el `finding` es el id
    de la vulnerabilidad (`CVE-…` o `GHSA-…`) tal cual lo emite Trivy, y `scope` documenta dónde aplica (informativo
    para este gate).
  - **Realidad verificada (Trivy 0.77, 2026-12-02)**: `will_not_fix` y `fix_deferred` solo los emiten Debian y RHEL;
    Alpine (base actual, `node:22-alpine`) produce `fixed`/`affected`, y `end_of_life` tampoco aparece. Con la base
    actual el step pasa con 0 hallazgos en el grupo (verificado con BD del 2026-12-02:
    `trivy image --skip-db-update --severity CRITICAL,HIGH node:22-alpine` → 35 hallazgos, todos `fixed`). El gate es
    fail-closed para el día en que la base cambie a una distro que sí emite esos estados; no sustituye al scan
    bloqueante.
  - **Descarga de la BD con retry**: `aquasecurity/setup-trivy` (pineado a SHA, v0.2.6) instala Trivy **v0.70.0** — la
    misma versión que usa `trivy-action` por default — y `trivy image --download-db-only` se reintenta 3 veces (10s/20s
    de espera); si se agota → exit 1 (`FATAL failed to download vulnerability DB` deja de ser un fallo intermitente).
    `TRIVY_CACHE_DIR=$GITHUB_WORKSPACE/.cache/trivy` (mismo default que `trivy-action`) y `cache: 'false'` en ambos
    `trivy-action` para que ningún snapshot restaurado sobrescriba la BD recién descargada.
  - **El job necesita `actions/checkout`** (antes solo usaba `trivy-action` + `upload-sarif`): los steps nuevos leen
    `scripts/ci/validate-trivy-unfixed.mjs` y `security/exceptions.yml`.
  - **No hay `.trivyignore`** en el repo y este gate no lo lee. Si se añade uno, debe vincularse a
    `security/exceptions.yml` (máx 90 días, `security-exceptions-check`) y documentarse aquí; si no, `.trivyignore`
    sería una supresión invisible para el gate.
- **Evidencia de escaneo atestable** (change `ci-build-scan-evidence`, NIST 800-204D DEPLOY-REQ-4): ver §29.4.
- **Secretos**: Trivy intenta detectar la imagen base y **omite esas capas** durante el secret scan. Cubre las capas
  propias del Dockerfile, no la base.
- **SLA de remediación**: la política del repo (`security/SLA.md`) establece CRITICAL 7d / HIGH 30d / MEDIUM 90d
  (+24-72h explotación activa). El reporte de investigación recomendaba 24h/7d/30d; la discrepancia se trackea como
  deuda de política (fuera de scope de estos changes). Los gates de seguridad de build (Trivy, SBOM, etc.) siguen la
  política del repo.
- **Registros (registries)**: el allowlist de registros está cubierto por `trustedRegistries: [docker.io, ghcr.io]` en
  `.hadolint.yaml` (DL3026, change `containerfile-lint`). El change `ci-build-base-image-allowlist` cubre la lista de
  imágenes base (digest + owner + fecha). Ambos son complementarios.
- **Malware embebido**: escaneo ClamAV implementado en este job (change `ci-build-malware-scan`); ver §29.5. GuardDog
  (typosquat-guarddog) sigue cubriendo metadatos de paquetes npm, no las capas de la imagen.

### 29.2 SBOM (Software Bill of Materials)

- **`sbom: true`** en `docker/build-push-action` (`build.yml:319`) + `provenance: mode=max`. Genera SBOM y provenance
  firmados por la plataforma.
- **Jobs SBOM en `security.yml`**: `sbom` y `security-digest.yml` `sbom` usan `anchore/sbom-action` → CycloneDX JSON,
  `dependency-snapshot: true` (GitHub Dependency Submission API).
- **Validación implementada** (change `ci-build-sbom-validation`): `scripts/ci/validate-sbom.mjs` verifica los elementos
  mínimos CISA 2026: `serialNumber`, `version`, `components` (non-empty; cada componente con `name` non-empty;
  `version`/`purl` non-empty en componentes de dependencia), `metadata.timestamp`, `metadata.tools` (array legacy o
  `{ components: [] }` de CycloneDX ≥1.5, con al menos una tool con `name` non-empty). Fail-closed: si el SBOM no
  existe, no parsea o falta un campo → exit 1. El step corre en el job `image` de `build.yml` después de
  `Build and push`, antes de que el job `attest` genere la atestación (blocking, sin `continue-on-error`).
- **Formato real verificado con Trivy 0.77 + CycloneDX 1.7**: `metadata.tools` es un objeto `{ components: [...] }` (no
  array); Trivy añade entradas tipo `application`/`container` para el sujeto del BOM (p.ej. el `package-lock.json`
  escaneado) sin `version`/`purl` → se validan solo por `name`. `supplier` no se exige (ver deviation D6 en el design
  del change): Trivy no lo emite y la lista CISA 2026 versionada aquí (§29.10) no lo incluye; el autor/supplier se cubre
  vía attestation SLSA L2.
- **Validación previa (legacy)**: `generate-security-digest.mjs` solo verificaba que `sbom.components` existe y contaba
  componentes/licencias. Ahora complementada por `validate-sbom.mjs`.
- **Firma digital (ADR)**: la validación es presence-only sobre el SBOM generado por `trivy sbom` (fs scan). La firma se
  verifica por separado vía attestation SLSA L2 (`actions/attest-build-provenance`). Si en el futuro se requiere
  validación de firma del SBOM standalone, se añadirá un step `cosign verify-attestation`.
- **Deviation documentada (D5)**: el SBOM validado es el fs-scan SBOM (Trivy `scan-type: fs`), NO el SBOM de la imagen
  construida (que se genera con `sbom: true` en build-push-action y se pusha como attestation). El fs-scan SBOM no
  incluye paquetes del OS base (Alpine). La validación del SBOM de la imagen se hace indirectamente vía la attestation
  SLSA L2.
- **EO 14028**: SBOM requerido para transparencia de componentes. El repo genera SBOM por imagen pero no valida su completitud.

### 29.3 Base-image hardening

- **Digest pin**: `FROM node:22-alpine@sha256:1314fb30...` (`Dockerfile:23`) — pineado por SHA256, no tag mutable.
  Dependabot bumps it.
- **Non-root**: `USER app` (UID/GID 1001) en la etapa `runtime` (`Dockerfile:87+`).
- **Sin SSH**: no se instala SSH en la imagen. `ENTRYPOINT dumb-init` (PID 1 correcto).
- **Alpine, no distroless**: imagen base `node:22-alpine`. Aceptable por el diagrama ("distroless/alpine").
- **Lista aprobada de bases/registros**: implementada en dos capas complementarias. (1) Registros:
  `trustedRegistries: [docker.io, ghcr.io]` en `.hadolint.yaml` (DL3026). (2) Imágenes base:
  `.github/approved-base-images.json` (change `ci-build-base-image-allowlist`) lista imagen + digest + owner + fecha de
  aprobación; el step "Verify base image is in the approved allowlist" del job `config-drift` (`ci.yml`) valida la
  PRIMERA `FROM` del Dockerfile con `scripts/ci/validate-base-image.mjs` (blocking, fail-closed: lista ausente/no
  parseable, base no listada o digest cambiado → exit 1). Propiedad de la lista: `@Freelancer-soluctions/devops-team`
  (§17).
- **Aprobar una base nueva o un bump de digest**: actualizar `.github/approved-base-images.json` (imagen, digest, owner,
  fecha) y `.github/config-baseline.json` (hash del Dockerfile) en el MISMO PR, con review devops. Solo se verifica el
  stage `base`: las etapas internas (`FROM base AS deps|runtime`) heredan la base ya validada.
- **Límite**: la lista dice qué base está aprobada, no que el digest sea el último publicado; el bump lo propone
  Dependabot (§26).
- **Single variant**: solo `linux/amd64` (sin `platforms:` en build-push-action).

### 29.4 Evidencia de escaneo atestable + verificación

- **Implementado** (change `ci-build-scan-evidence`): dos steps en el job `trivy` de `build.yml`, después de los gates y
  antes del SARIF advisory.
  - `Generate scan evidence (cosign-vuln)`:
    `trivy image --format cosign-vuln --output trivy-vuln.json --scanners vuln --skip-db-update` sobre el mismo digest
    (`$IMAGE_REF` por `env`), reusando la BD descargada con retry. Guarda fail-closed: `test -s` + `node -e` que exige
    `scanner.result` (un fichero vacío o corrupto no llega a cosign, que aceptaría cualquier JSON). Sin
    `continue-on-error`.
  - `Attest scan evidence`: `cosign attest --yes --type vuln --predicate trivy-vuln.json "$IMAGE_REF"`, **solo en
    `push`** (no `merge_group`): igual que `Attest build provenance` en el job `image`, la atestación vincula el escaneo
    al commit que aterrizó en main, no al commit sintético de la merge queue.
- **Formato real verificado** (Trivy 0.77, 2026-12-02): `--format cosign-vuln` emite **solo el predicate** in-toto —
  claves `invocation`, `scanner`, `metadata`, con los resultados de Trivy dentro de `scanner.result` (no es el JSON de
  `trivy image -f json`: no tiene `Results` en la raíz ni `predicateType`). `cosign attest --type vuln` añade el
  `predicateType` `https://cosign.sigstore.dev/attestation/vuln/v1`.
- **Cosign**: `sigstore/cosign-installer@881c63b…` (v4.1.4) con `cosign-release: v3.1.6` fijado. Cosign v3 publica la
  atestación como referrer OCI 1.1; GHCR **no** expone la Referrers API, así que cosign mantiene automáticamente el tag
  índice `sha256-<digest>` como fallback (no hay `.att`). El job necesita `id-token: write` (keyless Fulcio/Rekor),
  `packages: write` (publicar en GHCR) y un `docker/login-action` previo; `--yes` porque el runner no tiene TTY.
- **Verificar una atestación de escaneo** (keyless, requiere `--certificate-identity-regexp` y `--certificate-oidc-issuer`):

  ```bash
  cosign verify-attestation \
    --type vuln \
    --certificate-oidc-issuer https://token.actions.githubusercontent.com \
    --certificate-identity-regexp '^https://github.com/Freelancer-soluctions/Project-one/.github/workflows/build.yml@refs/heads/main$' \
    ghcr.io/freelancer-soluctions/project-one@sha256:<digest>
  ```

- **Límite**: la atestación existe y es descubrible solo en imágenes publicadas en `push` (main/tags). En `merge_group`
  el escaneo corre y genera la evidencia local, pero no se atesta.
- **`gh attestation verify`**: pendiente de ejecutar contra una imagen vigente en GHCR (el manifest del digest anterior
  fue recolectado). Ver procedimiento en `tasks.md` del change `ci-build-slsa-declaration` (archivado 2026-12-01).

### 29.5 Escaneo de malware embebido (ClamAV)

- **Implementado** (change `ci-build-malware-scan`, NIST 800-190 3.1.3/4.1.3): cuatro steps en el job `trivy`
  (push/merge_group), después de la atestación de evidencia y antes del SARIF advisory. Blocking desde el primer día;
  sin `continue-on-error`.
- **Por qué en `trivy` y no en el job `image`** (deviation del design): la imagen se construye con buildx (driver
  `docker-container`) y `push: true`, así que **nunca entra en el daemon del job `image`**; aquí se pulea por
  `$IMAGE_REF` (digest), que es exactamente el artefacto publicado. Evita un segundo build solo para escanear.
- **Pipeline**: `docker pull` → `docker create` + `docker export | tar -xf` a `$RUNNER_TEMP/malware-scan-rootfs`
  (filesystem aplanado: los tar de capa no son legibles por un scanner de firmas) → `freshclam` (3 intentos,
  fail-closed) → `clamscan -r --infected --no-summary /scan` con `--user root` (si no, `/etc/shadow` y similares quedan
  sin leer).
- **Veredicto**: `scripts/ci/validate-clamav-scan.mjs` parsea las líneas `... FOUND`, quita el prefijo `/scan` y exige
  una excepción **activa** en `security/exceptions.yml` (`tool: clamav`, `finding` = nombre de la firma,
  `expires ≥ hoy`) por cada detección; sin excepción → exit 1. Fail-closed: reporte inexistente, línea inesperada, YAML
  inválido, o `clamscan` con exit ≥ 2 → exit 1 (un error del motor nunca se interpreta como "limpio").
- **Medido localmente** (ClamAV 1.5.5, imagen de `apps/server` extraída, ~580 MB): `freshclam` ~6 s con BD del día
  (~40-60 s con volumen vacío), `clamscan` **2 min 34 s**, 0 detecciones. Coste añadido al job: ~3-4 min →
  `timeout-minutes: 25`.
- **Firmas vs motor**: el motor va pineado por digest (`clamav/clamav@sha256:5d5e5c41…`, 1.5.5 debian13-slim); la BD se
  actualiza en cada run y **no** se cachea entre runs (firmas viejas + cache poisoning): si `freshclam` falla, el gate
  falla en vez de escanear con firmas caducadas.
- **Límite**: detección por firmas sobre el filesystem aplanado; no cubre análisis en memoria ni ejecución, ni reglas
  YARA custom. No corre en PRs (el job `trivy` tampoco).

### 29.6 Agregador de seguridad de BUILD (`Build Security Complete`)

- **Qué es** (change `ci-build-security-aggregator`): job `build-security-complete` en `build.yml`, `if: always()`,
  `needs: [image, attest, trivy, transfer-package]` (`attest` añadido por `ci-build-runner-hardening`;
  `transfer-package` por `ci-build-transfer-package`), veredicto ESTRICTO en
  `scripts/ci/stage-aggregator-verdict.mjs` (modo `build-security`, testeado con `npm run test:scripts`). Falla ante
  `failure`, `cancelled` o `skipped` no autorizado.
- **Skips autorizados** (event-scoped):
  - `trivy` **solo** en `pull_request` (su `if` es `github.event_name != 'pull_request'`: en PRs no se publica imagen
    que escanear).
  - `attest` en `pull_request` y `merge_group` (su `if` es `github.event_name == 'push'`: la atestación vincula el
    commit que aterrizó en main, no el efímero de la merge queue).
    El modo recibe `EVENT_NAME` por `env`; si el evento falta, los skips NO se autorizan (fail-closed). `image` nunca tiene
    skip autorizado: si el build falla, este agregador también se pone rojo. `transfer-package` tampoco: corre en todos
    los eventos (en PR emite un manifiesto parcial), así que un skip solo puede venir de un fallo de `image` o de
    `artifact-content-validation` y debe teñir el agregador (test dedicado en `stage-aggregator-verdict.test.mjs`).
- **Relacion con `build-complete`**: `build-complete` **SÍ** existe en `build.yml` (L735) y **contiene** `build-security-complete` en sus `needs` (L736-739: `build-substage-complete`, `build-security-complete`, `build-quality-complete`). No hay cross-workflow `needs`: ambos estan en el mismo workflow (`build.yml`). El comentario anterior ("needs no cruza workflows") era incorrecto: `build-complete` en `ci.yml` (L4145) es un agregador distinto (compile jobs: `client-build`, `server-build`). El de `build.yml` es el que agrega los substages de seguridad/calidad. Ambos se llaman `Build Complete` (nombre congelado) — ver nota de nombre duplicado en §3.2.
- **Enforcement real**: required check **independiente** del ruleset 21227644 (task 1.4 del change), mismo mecanismo que
  `Governance: PR Body Lint` (§3.2). Mientras no se bindee, el check se reporta pero **no** bloquea.
- **Procedimiento de binding** (exige ≥1 run real del job y confirmación del owner):
  1. Confirmar que el contexto ya se reportó:
     `gh api repos/{owner}/{repo}/commits/<sha>/check-runs --jq '.check_runs[].name' | grep 'Build Security Complete'`.
  2. `GET /repos/{owner}/{repo}/rulesets/21227644` y añadir `Build Security Complete` a
     `required_status_checks[].parameters.required_status_checks[]` (context + `integration_id: 15368`).
  3. `PUT /repos/{owner}/{repo}/rulesets/21227644` con el cuerpo completo del ruleset.
  4. Verificar con el PR de prueba (task 2.1): un `trivy` rojo debe dejar el merge bloqueado.
- **Riesgo de binding prematuro**: un contexto required que nunca se reporta deja **todos** los PRs bloqueados. Por eso
  el binding va después de un run real, y el `name:` (`Build Security Complete`) es intocable una vez bindeado.

### 29.7 Agregador de calidad de BUILD (`Build Quality Complete`) — change `ci-artifact-content-validation`

- **Qué es**: dos jobs nuevos en `build.yml`.
  - `artifact-content-validation` (`Build: Artifact Content Validation`): `needs: image`, exporta la imagen a un tar en
    formato `docker save` con buildx (`outputs: type=docker`, sin push, `cache-from` del scope `server-image`) y la
    valida con `container-structure-test` **1.22.1** (pineado en `mise.toml` + `mise.lock`, instalado con
    `mise install --locked`) usando `--driver tar`: sin daemon Docker y **sin `commandTests`** (el driver tar solo
    soporta _file existence_ + _metadata_). Config estática versionada: `apps/server/cst-config.yaml`.
  - `oci-labels-version-coherence` (`Build: OCI Labels & Version Coherence`, change `ci-oci-labels-coherence`):
    `needs: [image, artifact-content-validation]`, `scripts/ci/verify-image-metadata.mjs`. Sin daemon propio: consume el
    `version.json` extraído del tar del job anterior (artifact `image-version-json`, 1 día) y, **solo con imagen
    publicada** (push/merge queue), hace `docker pull` por digest y lee las labels con `docker inspect`. En PRs la
    imagen no se publica: el step de labels se salta y el job valida solo `version.json` (no hay skip de job).
  - `image-layer-efficiency` (`Build: Image Layer Efficiency (dive)`, change `ci-image-layer-efficiency`):
    `needs: image`. Exporta la imagen a un tar con buildx (`outputs: type=docker`, `cache-from` del scope
    `server-image`) y la analiza con dive **0.13.1** (`aqua:wagoodman/dive` pineado en `mise.toml` + `mise.lock`,
    instalado con `mise install --locked`) usando `--source docker-archive`: sin daemon Docker, mismo análisis en PR y
    en push. Reglas versionadas en `.dive-ci` (0.9 / 50MiB / 0.2, conservadoras porque la métrica de dive es
    experimental). **Dos trampas verificadas empíricamente con 0.13.1 a vigilar**: `--ci` + `--json` en la misma
    invocación escribe el informe y devuelve **0 sin evaluar reglas** (por eso el gate y el informe son steps
    separados), y sin el wrapper `rules:` el YAML se ignora (falso verde).
  - `build-quality-complete` (`Build Quality Complete`): `if: always()`,
    `needs: [image, artifact-content-validation, oci-labels-version-coherence, image-layer-efficiency]`, veredicto
    ESTRICTO vía `scripts/ci/stage-aggregator-verdict.mjs` (modo `build-quality`, testeado con `npm run test:scripts`).
    Ningún skip se autoriza: si `image` o alguno de los gates de calidad fallan, el agregador se pone rojo.
- **Por qué el job reconstruye la imagen en vez de reutilizarla**: `docker/build-push-action` no puede pushear y
  exportar un tar en la misma invocación (`outputs` sustituye a `push`/`load`), y en PRs la imagen no se publica. La
  reconstrucción reutiliza la caché GHA del scope `server-image`, así que reutiliza capas; el coste real se mide en el
  primer run.
- **Patrones glob**: CST solo acepta rutas literales, así que `.env.*`, `*.test.*` y `*.spec.*` los recorre un step
  aparte sobre las capas del mismo tar (streams, sin extraer a disco).
- **Tercer build de la imagen**: con `image-layer-efficiency` el workflow construye la imagen tres veces (`image`,
  `artifact-content-validation`, `image-layer-efficiency`). La caché GHA del scope `server-image` hace que solo se
  reconstruyan las capas propias, pero el coste no es cero: medirlo en el primer run antes de dar el job por barato.
- **Umbrales de dive sin calibrar**: los valores de `.dive-ci` son una elección conservadora, no una medición; la
  verificación empírica (exit 0/1) se hizo con tars `docker save` sintéticos porque el entorno de desarrollo no tiene
  daemon Docker. Calibrar (0.95 / 20 MiB / 0.1) después de observar varios runs.
- **Limitación estructural (por qué NO está en `build-complete.needs`)**: idéntica a §29.6 — `needs` no cruza
  workflows; `build-complete` vive en `ci.yml` y este agregador en `build.yml`.
- **Enforcement real**: **PENDIENTE**. El agregador se reporta como check propio, pero el ruleset 21227644 todavía no lo
  exige, así que hoy **no** bloquea el merge.
- **Procedimiento de binding** (exige ≥1 run real del job y confirmación del owner):
  1. Confirmar que el contexto ya se reportó:
     `gh api repos/{owner}/{repo}/commits/<sha>/check-runs --jq '.check_runs[].name' | grep 'Build Quality Complete'`.
  2. `GET /repos/{owner}/{repo}/rulesets/21227644` y añadir `Build Quality Complete` a
     `required_status_checks[].parameters.required_status_checks[]` (context + `integration_id: 15368`).
  3. `PUT /repos/{owner}/{repo}/rulesets/21227644` con el cuerpo completo del ruleset.
  4. Verificar con un PR de prueba: un `artifact-content-validation` rojo debe dejar el merge bloqueado.
- **Riesgo de binding prematuro**: un contexto required que nunca se reporta deja **todos** los PRs bloqueados. El
  `name:` (`Build Quality Complete`) queda congelado en cuanto se bindee.
- **Estado de container-structure-test** (verificado 2026-12-03): el repo NO está archivado y publicó v1.21.1,
  v1.22.0 y v1.22.1 entre octubre y diciembre de 2025, así que la premisa de "herramienta en modo mantenimiento /
  congelada" no se sostiene; lo que sí sigue vigente es la limitación del driver `tar` (sin `commandTests`).

### 29.8 Aislamiento de jobs de build, policy de runner y atestación — change `ci-build-runner-hardening`

- **Policy de runner** (documentada aquí, sin enforcement automatizado en este change — requeriría runner groups de
  org): todos los jobs de build corren en **GitHub-hosted runners** (efímeros por defecto: un runner limpio por job).
  Self-hosted solo se admite con `--ephemeral`, y su registro se gestiona fuera del repo (org-level runner group).
  zizmor no verifica el tipo de runner, por lo que la policy es normativa + revisión de PR, no un check.
- **Permisos mínimos por job**: `permissions: {}` a nivel de workflow en `build.yml` y cada job declara solo lo que usa.
  - `image` (`Build: Server Image`): `contents: read` + `packages: write` y **nada más**. Ya **no** tiene
    `id-token: write` ni `attestations: write`: un build comprometido no puede solicitar attestations arbitrarias
    (eje _unforgeable provenance_ de SLSA L3).
  - `attest` (`Build: Attest Provenance`): `needs: [image]`, `if: github.event_name == 'push'`, permisos
    `id-token: write` + `attestations: write` + `contents: read` + `packages: write` (el último por
    `push-to-registry: true`, que escribe la atestación en GHCR). Ejecuta `actions/attest-build-provenance` y **consume
    el digest del build**: `subject-name: ${{ needs.image.outputs.image }}` y
    `subject-digest: ${{ needs.image.outputs.digest }}` (job outputs). El digest **nunca se re-deriva** en el job de
    firma: es la salida de `steps.push.outputs.digest` del job `image`, así que se atesta el artefacto exacto que se
    publicó (sin ventana TOCTOU).
- **Desviación documentada (auditoría)**: `packages: write` se **retiene** en el job `image` — el box del change pedía
  eliminarlo, pero Stage 3 publica en GHCR y los jobs downstream (`trivy`, `validate`, `oci-labels-version-coherence`)
  consumen la imagen por digest. Retirarlo rompería el push. La capacidad sensible (`id-token`/`attestations`) sí está
  confinada a `attest`.
- **Residual aceptado**: un job `image` comprometido puede publicar una imagen maliciosa y entregar su digest al job
  `attest`, que la atestará igualmente. Es inherente al trusted-builder pattern; no se cubre hermeticidad de red ni
  two-party review (otros ejes de L3, fuera de este change).
- **`persist-credentials: false` en todo checkout** de `build.yml` y `ci.yml` (verificado 2026-12-07: 14/14 y 62/62
  checkouts). zizmor lo enforza vía el audit `artipacked`; una regresión rompe el gate descrito en el punto siguiente.
- **Gate zizmor existente** (no se añade job nuevo): `zizmor-advisory` de `ci.yml` escanea **todo**
  `.github/workflows/` (`zizmor --format=sarif -c .github/zizmor.yml .github/workflows/`) y bloquea ante cualquier
  hallazgo (FASE 2, zero findings, todas las reglas). El resultado se publica como **SARIF en Code Scanning** y como
  **artifact** del run (alcance, política y tabla regla/fichero). `build.yml` pasa el gate sin hallazgos
  tras el aislamiento.
- **Verificación manual tras merge** (los runs no se pueden simular localmente):
  1. En un PR: `attest` aparece como **skipped** y `image` muestra solo `contents: read` + `packages: write` en la UI
     de Actions.
  2. En un push a `main`: `attest` corre después del push de la imagen y
     `gh attestation verify oci://ghcr.io/<owner>/<repo>@<digest> --owner <owner>` devuelve `PASSED`.
     Rollback: revertir el commit y devolver `id-token: write` + `attestations: write` al job `image`.

### 29.9 Paquete de traspaso inmutable y gate de digest — change `ci-build-transfer-package`

- **Problema**: Stage 3 construye/escanea/publica la imagen, pero no existía un artefacto que **transportara** esa
  imagen y sus metadatos hasta Stage 4 (tests que necesitan la imagen corriendo) ni hasta Stage 5 (que la promueve). Sin
  paquete, Stage 4 reconstruiría (rompe trazabilidad) y Stage 5 no tendría el digest escaneado para detectar una
  sustitución de imagen entre stages (TOCTOU).
- **Insumos** (artifacts intermedios, retención 1 día): `server-image-tar` (el tar `docker save` que ya exporta
  `artifact-content-validation`; no se duplica el export porque buildx no puede pushear y exportar un tar en la misma
  invocación), `image-sbom` (`sbom.cdx.json` del job `image`) e `image-scan-report` (`trivy-vuln.json` +
  `trivy-image-blocking.sarif` del job `trivy`, solo push/merge queue).
- **Job `transfer-package`** (`Build: Transfer Package`): `needs: [image, artifact-content-validation, trivy]`,
  `if: always() && needs.artifact-content-validation.result == 'success'`. Descarga los tres insumos y los re-sube como
  **un único artifact inmutable `transfer-package`** con `retention-days: 90` (SLA mínimo del pipeline). \[upload-artifact
  v4+ no permite añadir ficheros a un artifact ya subido: por eso hay collector y doble upload].
- **`digest-manifest.json`** (contrato Stage 3 → Stage 5, generado por `scripts/ci/transfer-package-manifest.mjs`,
  testeado en `npm run test:scripts`):
  - `indexDigest`: `steps.push.outputs.digest`. Con `provenance`/`sbom` activos buildx publica un **índice**, así que
    este digest **no** es el de plataforma.
  - `platformDigest`: digest del manifiesto `linux/amd64` **dentro del índice publicado** (seleccionado con
    `scripts/ci/verify-transfer-digest.mjs`). Obligatorio en push/merge queue; `null` en PR.
  - `tarConfigDigest`: digest `sha256` del blob de configuración del tar (`manifest.json[0].Config` de `docker save`).
  - `commitSha`, `timestamp`, `image`, `platform`, `tools.trivy` (detectado del propio SBOM) y
    `tools.syft` (`embedded-in-buildx`: el SBOM lo genera el syft embebido de buildx, que no expone su versión).
  - `sbom` y `scanReport`: `{ file, sha256 }` de cada insumo (o `null` si no viaja, p.ej. scan en PR), para detectar
    tampering del paquete.
  - `partial: true` en PR (sin push no hay digests de registry ni scan report).
- **Gate de determinismo (Stage 3, fail-closed)** — `Determinism gate (tar content == published image)`:
  - Compara el **contenido** del tar con lo publicado: `config.digest` del manifiesto `linux/amd64` del registry vs
    `tarConfigDigest`. El config digest cubre `rootfs.diff_ids` (cadena de capas) + config, es decir, la imagen
    construida.
  - `tarConfigDigest` se lee con `scripts/ci/tar-config-digest.mjs` (mismo script en Stage 3 y Stage 5), que normaliza
    las variantes de `manifest.json[0].Config` (`blobs/sha256/<hex>` en Docker ≥25, `<hex>.json` y `sha256:<hex>.json`)
    y falla si no hay un `sha256` de 64 hex.
  - **Paridad de labels obligatoria**: las labels OCI viven en `config.Labels`, así que el job `artifact-content-validation`
    consume las labels desde el output `labels` del job `image` (fuente única; no se duplica el bloque `Docker metadata`).
    Añadir o quitar una label, o no pasarlas al export, cambia el config digest y hace fallar el gate con un falso
    positivo de "el tar NO es la imagen publicada".
  - **Desviación documentada** del enunciado de la task 1.2 ("comparar con `steps.push.outputs.digest`"): el digest del
    push es un **índice** y el del tar no existe como digest de manifiesto (un `docker save` no contiene el manifiesto
    OCI). Comparar índice contra plataforma fallaría siempre. Se compara plataforma-a-plataforma y contenido-a-contenido;
    el índice sí se verifica por igualdad con `steps.push.outputs.digest` antes de usarlo, y si el JSON inspeccionado no
    expone su `.digest` el gate **falla** (no se omite la comprobación en silencio).
  - Si difiere → exit 1 antes de entregar el paquete. Es el fail-fast que localiza la regresión en Stage 3.
- **Gate de Stage 5** (job `transfer-gate` de `deploy.yml`, `Transfer Package Digest Gate`; desde el change
  `ci-stage5-publish-gate` el gate ACTIVO equivalente vive en `stage5-packaging.yml` — ver §29.11): Build y Deploy disparan en
  paralelo con el mismo SHA, así que el job hace **polling acotado** (`BUILD_POLL_MINUTES=110`, 1 intento / 20 s) del run
  de Build de **ese commit**. El presupuesto cubre el peor caso de `build.yml` (build 15 + image 30 + ACV 20 +
  transfer-package 25 + build-security-complete 5 + build-complete 5 = 105 min) con margen; el `timeout-minutes` del
  job (120) queda por encima. El test `scripts/ci/workflow-polling-budget.test.mjs` recalcula ese peor caso desde
  `build.yml` y falla si el presupuesto se queda corto. Sin run exitoso → fail-closed. Luego descarga
  `transfer-package` y:
  1. `scripts/ci/verify-transfer-digest.mjs --package-manifest ... --index-json ... --platform-json ...` compara
     `platformDigest` (Stage 3) con el manifiesto `linux/amd64` que GHCR reporta **ahora** para el `indexDigest`
     registrado. Plataforma-a-plataforma; mismatch → exit 1.
  2. **Binding tar → digest atestado**: el mismo script compara el config digest del tar que se va a desplegar con el
     `config.digest` del manifiesto de plataforma. Sin este chequeo el gate atestiguaba el registry pero el deploy carga
     el tar, así que un manifiesto/tar sustituido podía pasar la atestación con otra imagen; ahora el gate falla con
     "el tar del paquete NO es la imagen atestada".
  3. `gh attestation verify oci://<image>@<indexDigest> --owner <owner>` vincula el digest al commit y al workflow
     (attestation del job `attest`); defense in depth para el manifiesto JSON sin firma.
  - `docker-build` pasa a `needs: transfer-gate`: Stage 5 solo despliega artefactos que pasaron el gate.
- **Stage 5 consume el tar (implementado)**: para que la comparación platform-to-platform sea significativa,
  `docker-build` y `ecr-push` de `deploy.yml` ya **no reconstruyen ni re-pullean**: descargan `transfer-package` del run
  de Build de ese commit (`needs.transfer-gate.outputs.build-run-id`), hacen `docker load` del tar y etiquetan/pushean
  esa imagen (a ECR en fase 2). El export `type=docker` no fija tags, así que el step cubre los dos formatos de salida
  de `docker load` (`Loaded image:` y `Loaded image ID:`) y etiqueta por SHA.
- **Alternativa de transporte: registry de candidatos** (documentada, NO implementada): publicar en un registry de
  candidatos y promover con `crane copy @digest` (o `docker buildx imagetools create`). La promoción por digest preserva
  los bytes, así que elimina la duda tar→push; el coste es mover el push fuera de la frontera actual del pipeline y
  gestionar credenciales/cuarentena del registry de candidatos (merece su propio change).
- **`provenance: mode=max` y build-args** (investigación 2026-12-07): **sí** incluye los valores de los build-args (y la
  identidad de secretos/SSH mounts, no sus valores), a diferencia de `mode=min`. En este repo los build-args son
  `GITHUB_SHA` y `SOURCE_DATE_EPOCH` (públicos, no secretos), así que no hay fuga; la regla queda documentada: **nunca**
  pasar credenciales por `--build-arg`; usar `RUN --mount=type=secret`, que el provenance no registra.
- **Tres decisiones resueltas**:
  - **Multi-arch: solo `linux/amd64`**. No se construye `arm64` hasta que exista un destino ARM real; el gate y el
    manifiesto fijan `platform: linux/amd64`.
  - **Env vars: nunca en el artifact.** El paquete es inmutable y no contiene configuración de entorno; Stage 6
    (deploy) inyecta secretos/config en runtime desde el secret store del environment (NIST SP 800-190 §4.1.4).
  - **Manifiesto de entradas del build: eliminado** como artefacto propio. Es redundante: `dist/version.json` +
    etiquetas OCI (`revision`, `created`, `source`, `version`) + provenance `mode=max` (que incluye `invocation` y el
    Dockerfile) ya cubren los inputs. Confirmado que `mode=max` no recibe secretos en este repo (ver arriba).
- **Stage 4 consume el tar (implementado)**: job `image-boot-smoke` (`Postbuild Tests: Image Boot Smoke (transfer package)`)
  en `ci.yml`, path-scoped a `server`/`shared` como `test-smoke`. **Activación (actual, 2026-12-08)**: dual gate — change
  detection (repo-discovery: server/shared) como filtro de costo + polling fail-closed por Build success (330×20s,
  budget-locked por workflow-polling-budget.test.mjs). El polling es un anti-patrón reconocido (rob-knight.com), pero es
  defensible aquí porque Build y CI deben dispararse en paralelo sobre el mismo push/merge-queue event.
  **Intento de Opción B (reusable workflow) revertido**: se intentó convertir build.yml en reusable workflow
  (`workflow_call`) para eliminar el polling, pero Opcion B IMPLEMENTADA: el startup_failure fue por permisos insuficientes (attestations: write, security-events: write) y GITHUB_TOKEN como secret reservado, ambos corregidos. GitHub
  default (main) antes de poder llamarlo desde una PR — causó `startup_failure` (0 jobs ejecutados). La solución
  requiere que build.yml con `workflow_call` se mergee a main primero. **Fix de trigger-divergence vigente**: build.yml
  tiene `workflow_dispatch` para paridad con ci.yml, cerrando el edge case de timeout garantizado en ejecuciones manuales.
  Descarga `transfer-package`, hace `docker load` y arranca el contenedor contra Postgres/Floci con los mismos env que el
  job `validate`; acepta `/health` 200 o 503 (el `curl` tolera conexión rechazada para reintentar bajo `bash -e`). Sin
  run de Build exitoso → fail-closed. Su skip path-scoped está autorizado en `scripts/ci/stage-aggregator-verdict.mjs`
  (modo `postbuild-tests`, con test) y reporta en `postbuild-tests-complete`. Los smoke tests in-process (`test-smoke`)
  no tocan la imagen.
- **Rollback**: revertir el job `transfer-package`, el `transfer-gate` de `deploy.yml` y los uploads intermedios. El gate
  es BLOQUEANTE (fail-closed): si da falsos positivos, revisar primero el gate de determinismo de Stage 3; degradarlo a
  advisory exige aprobación explícita y auditoría, nunca un cambio silencioso.
- **Verificación runtime pendiente** (no simulable en local): un push a `main` debe publicar `transfer-package` con los
  cinco ficheros, el gate de determinismo debe pasar, y `deploy.yml` debe mostrar `Transfer Package Digest Gate` en verde
  con `gh attestation verify` PASSED. Un digest manipulado debe bloquear ambos gates. Runbook con comandos, valores
  esperados, prueba negativa local y plantilla de evidencia: [`docs/ci-cd/transfer-package-gates-verification.md`](ci-cd/transfer-package-gates-verification.md).

### 29.10 Cache Docker y staleness de paquetes OS — change `ci-build-docker-cache-and-vuln-fix`

**Hallazgo verificado (build local con `--progress=plain`):**

- Un cambio de lockfile invalida la capa `deps` (`npm ci` se re-ejecuta). El cache
  de npm **no** era la causa de las vulnerabilidades residuales.
- `RUN apk upgrade --no-cache` sale **CACHED** en cada build mientras el `FROM`
  siga pinneado por digest: esa capa solo se re-ejecuta si cambia la cadena padre.
  Ese es el staleness real de paquetes OS.
- Con el lockfile/overrides actuales (`cross-spawn` 7.1.2, `brace-expansion`
  5.0.13, `engine.io` 6.6.13) el scan local no reporta HIGH/CRITICAL; no se añade
  excepción para busybox.

**Estrategia:** rebuild semanal programado (`schedule` lunes 03:30 UTC) en
`build.yml` con `no-cache-filters: base`. Refresca `apk upgrade` sin destruir el
cache de deps/build, y vuelve a ejecutar trivy bloqueante, attest y ClamAV. Los
bumps de digest base siguen llegando por Dependabot dentro del SLA HIGH (30 días).

### 29.11 Publicación de Stage 5 gated por digest — change `ci-stage5-publish-gate`

**Problema**: Stage 3 (`build.yml`) publicaba la imagen en GHCR con tags estables (`type=semver`, `type=ref,event=branch`)
ANTES de que ningún gate de Stage 5 la verificara. El `transfer-gate` existía en `deploy.yml`, pero ese workflow está
`disabled_manually` en GitHub y no era required check: el gate era advisory, no bloqueante.

**Implementación** — workflow propio y ACTIVO `.github/workflows/stage5-packaging.yml` (no acopla Stage 5 a Stage 6):

| Job ID                      | Nombre humano                    | `needs`                                                 | Permisos clave                                           |
| --------------------------- | -------------------------------- | ------------------------------------------------------- | -------------------------------------------------------- |
| `transfer-gate`             | `Stage 5 Transfer Gate`          | — (polling del run de Build de este commit)             | `contents:read`, `actions:read`, `packages:read`         |
| `publish`                   | `Stage 5 Publish`                | `transfer-gate`                                         | `packages:write` (sin `id-token`)                        |
| `digest-gate`               | `Stage 5 Digest Gate`            | `transfer-gate`, `publish`                              | `contents:read`, `packages:read`                         |
| `publish-attest`            | `Stage 5 Publish Attest`         | `transfer-gate`, `publish`, `digest-gate`               | `id-token:write`, `attestations:write`, `packages:write` |
| `self-check`                | `Stage 5 Attestation Self Check` | `transfer-gate`, `publish`, `publish-attest`            | `contents:read`, `packages:read`                         |
| `stage5-packaging-complete` | `Stage 5 Packaging Complete`     | `publish`                                               | `contents:read`                                          |
| `stage5-security-complete`  | `Stage 5 Security Complete`      | `digest-gate`, `publish-attest`, `self-check`           | `contents:read`                                          |
| `version`                   | `Stage 5 Version`                | `transfer-gate`, `publish`, `stage5-security-complete`  | `contents:read`, `packages:write` (§29.12)               |
| `artifact-complete`         | `Artifact Complete`              | `stage5-packaging-complete`, `stage5-security-complete` | `contents:read`                                          |

- **`transfer-gate` (pre-publish)**: mismo contrato que el de `deploy.yml` (§29.9): polling acotado del run de Build de
  este commit (`BUILD_POLL_MINUTES=110`, 1 intento / 20 s), verificación platform-to-platform con
  `scripts/ci/verify-transfer-digest.mjs --package-manifest`, binding tar ↔ manifiesto de plataforma y
  `gh attestation verify` del `indexDigest` de Stage 3. Sin run de Build exitoso no hay descarga → no hay `publish`.
- **`publish`**: verifica el tag de candidato `candidate-sha-<short>` contra el `indexDigest` escaneado
  (`scripts/ci/candidate-promotion.mjs`) y promueve **por digest** al tag inmutable `sha-<short>` (7 caracteres del
  commit) con `docker buildx imagetools create` (registry-side, sin pull ni reconstrucción). Fallback: solo si el tag
  de candidato NO existe, descarga `transfer-package` y publica el tar (`docker load` + `docker push`); un candidato
  con otro digest es fail-closed (no cae al fallback). Después, **verificación post-push por TAG** (no por
  `image@<digest>`, que es tautológico): `docker buildx imagetools inspect <image>:<tag>` →
  `scripts/ci/published-digest-verify.mjs` exige `config.digest` publicado == `tarConfigDigest` del paquete. Mismatch
  → exit 1, sin atestación y sin alias. Expone `outputs.digest` (manifiesto publicado), `outputs.tag` y
  `outputs.source` (`candidate`/`tar`). Detalle del candidate-registry: §29.14.
- **`digest-gate`**: repite la verificación de forma independiente y añade `--expected-digest` (el digest que produjo
  `publish`) — detecta una sobrescritura del tag entre jobs o la publicación de un ÍNDICE multi-plataforma donde se
  espera un manifiesto único. Es el eslabón BLOQUEANTE del SECURITY de Stage 5.
- **`publish-attest`**: provenance SLSA **L2** con `actions/attest-build-provenance@v4` (sujeto = digest publicado) y
  SBOM CycloneDX con `actions/attest-sbom@v4` (`sbom-path`, el mismo `sbom.cdx.json` validado en Stage 3); ambas con
  `push-to-registry: true`. Nombre `publish-attest` (no `attest`) para no colisionar el check-run con el `attest` de
  Stage 3: dos check-runs homónimos son indistinguibles para un ruleset.
- **`self-check`**: `gh attestation verify oci://<image>@<digest> --repo ... --signer-workflow .../stage5-packaging.yml
--predicate-type https://slsa.dev/provenance/v1 --deny-self-hosted-runners`. Un pipeline que emite atestaciones que no
  puede verificar está roto: el check es fail-closed.
- **Agregadores**: `scripts/ci/stage-aggregator-verdict.mjs` con modos nuevos `stage5-packaging`, `stage5-security` y
  `artifact` (testeados en `npm run test:scripts`). Ningún skip está autorizado en Stage 5: un skip solo puede venir de
  un `needs` fallido y debe teñir el agregador hasta `artifact-complete`.

**Desviaciones y límites (deliberados)**:

- **Stage 3 conserva `packages: write`**, pero solo publica el candidate inmutable `sha-<commit>` y el tag de
  candidate-registry `candidate-sha-<short>` (§29.14): se eliminaron `type=semver` y `type=ref,event=branch`. Sin
  imagen en el registry, `trivy`, `validate` y el gate de determinismo del `transfer-package` no pueden operar por
  digest (task 1.1, rama "mantener solo para candidate").
- **Sin `crane`**: no está en el toolchain de `mise.toml`, así que `publish` usa `docker load` + `docker push` (task 3.2
  admite ambas vías) y la verificación compara `config.digest`, que el push conserva. Añadir crane implica regenerar
  `mise.lock` (checksums) — fuera del alcance de este change.
- **`version`**: implementado en el mismo workflow (change `ci-stage5-versioning`, §29.12); `stage5-packaging-complete`
  espera `publish` + `version`.
- **`artifact-complete` NO está aún en el ruleset de `main`**: un required check debe poder pasar en el head del PR;
  hoy Stage 5 solo corre en `push` a `main` (en PR no hay push de Stage 3, el manifiesto es parcial y no se publica).
  Añadirlo antes de tener un modo PR del gate bloquearía TODOS los merges. El binding queda como paso manual:
  `gh api repos/<owner>/<repo>/rulesets` → `node scripts/ci/ruleset-add-check.mjs <live.json> <out.json> "Artifact Complete"`
  → `PUT`, después de validar al menos un run verde en `main`.
- **`deploy.yml` (Stage 6) conserva su `transfer-gate`** como verificación PRE-DEPLOY del tar que despliega: es defensa en
  profundidad, no una copia redundante a eliminar hasta que Stage 6 consuma el workflow de Stage 5.

**Rollback**: borrar `.github/workflows/stage5-packaging.yml`, revertir los modos nuevos del agregador y restaurar
`type=semver`/`type=ref,event=branch` en `build.yml`. Nada de esto toca la aplicación.

**Verificación runtime pendiente** (no simulable en local): un push a `main` debe (1) ver el run de Build del mismo SHA,
(2) publicar `sha-<short>` con `config.digest` == `tarConfigDigest`, (3) atestar y auto-verificar, y (4) dejar
`Artifact Complete` en verde. Un tar alterado debe romper `transfer-gate`; un tag sobrescrito, `digest-gate`.

### 29.12 Versionado de releases — change `ci-stage5-versioning`

**Problema**: Stage 5 publicaba la imagen por digest (§29.11) pero no creaba versiones semánticas ni tags de git; el
`release.yml` de changesets estaba `disabled_manually` y no estaba acoplado a ningún gate.

**Implementación** — job `version` (`Stage 5 Version`) en `.github/workflows/stage5-packaging.yml`:

- **`needs: [transfer-gate, publish, stage5-security-complete]`** + `if: success()`: el versionado es el ÚLTIMO paso y
  solo corre con el SECURITY de Stage 5 verde (digest-gate + provenance + self-check). No puede ser un `needs` del
  workflow de release (los `needs` no cruzan workflows), por eso vive en Stage 5.
- **semantic-release 25.0.9** (devDependency, compatible con Node 22.23.1 del `.nvmrc`; v26 exige Node ≥26.13). Config
  en `release.config.mjs`: `branches: ['main']`, `tagFormat: 'v${version}'` y plugins `commit-analyzer`,
  `release-notes-generator` y `github`.
- **Verify-then-release**: `npx semantic-release --dry-run` antes del release real (falla cerrado ante token/config
  rota). Si no hay commits liberables, semantic-release termina en 0 sin tag y el job emite un `::notice::` y omite los
  alias (no es un fallo).
- **Token**: GitHub App (`secrets.APP_ID` + `secrets.APP_PRIVATE_KEY`, los mismos que usaba changesets) vía
  `actions/create-github-app-token` con `permission-contents: write` únicamente (`GITHUB_TOKEN` no puede crear
  releases ni pushear tags de release).
- **Tag de git**: lo crea el core de semantic-release (sin `@semantic-release/git`), así que NO se crea ningún commit en
  `main` — no hay commit sin firma SSH ni sin `Signed-off-by`, y el ruleset `Main Branch Protection` no se toca. Por eso
  tampoco se instalan `@semantic-release/changelog` ni `@semantic-release/git`: el changelog vive en las release notes de
  GitHub. Añadir el commit de CHANGELOG exigiría: App en el bypass del ruleset + firma SSH + signoff DCO.
- **Alias de versión en GHCR** (`scripts/ci/release-version-alias.mjs`, testeado): `docker buildx imagetools create -t
<image>:<tag> <image>@<digest>` — promoción registry-side POR DIGEST (sin pull ni reconstrucción) del digest que
  publicó `publish`. Crea `X.Y.Z` y `X.Y` para releases estables; un pre-release solo recibe `X.Y.Z-pre`. Cada alias se
  verifica después (digest del tag == digest publicado; fail-closed). **No se usa `crane`** (no está en `mise.toml`; el
  equivalente buildx preserva el digest igualmente).
- **Riesgo residual aceptado**: si el job falla entre el tag de git y el alias, el tag existe sin alias; la detección de
  drift del change `ci-stage5-tag-immutability` lo detecta.
- **`release.yml` (changesets) queda SUPERADO y sigue `disabled_manually`**: no se borra en este change porque las specs
  `release-workflow` / `commit-signing-release-migration` lo gobiernan y porque su job `secrets-full-history` es el único
  escaneo de secretos full-history PRE-release (el semanal vive en `scheduled-security.yml`). **No habilitarlo**:
  publicaría una segunda versión en paralelo. La retirada de changesets (`.changeset/`, `@changesets/cli`) queda para un
  change de limpieza con su propio análisis de firma/DCO.

**Rollback**: quitar el job `version` y volver a `needs: [publish]` en `stage5-packaging-complete`; borrar
`release.config.mjs` y la devDependency `semantic-release` (con `npm install` para regenerar el lockfile). Los tags de
imagen ya creados no se borran (inmutabilidad, change 3).

**Verificación runtime pendiente**: un push a `main` con commits convencionales debe crear `vX.Y.Z`, la GitHub Release y
los alias `X.Y.Z`/`X.Y` apuntando al digest publicado. No ejecutado en local (requiere token de App y registry).

### 29.13 Inmutabilidad de tags de release — change `ci-stage5-tag-immutability`

**Problema**: GHCR no ofrece inmutabilidad de tags (feature request abierto, sin respuesta). El digest-gate garantiza que
lo publicado es lo escaneado, pero nada impide que `v1.2.3` mute a otro digest después.

**Defensa en cinco capas:**

1. **Prevención — ruleset de tags** (`scripts/ci/tag-ruleset.mjs`, testeado): genera el payload de un ruleset
   `target: tag` con `ref_name.include = ['refs/tags/v*.*.*']`, reglas `creation` + `update` + `deletion` y
   `bypass_actors` con **solo** la GitHub App release (`actor_type: Integration`, `bypass_mode: always`). El script
   **se niega** a generar el payload sin `--app-integration-id` (un ruleset sin bypass rompería el release; un bypass a
   `RepositoryRole` anularía la protección).
   - **Estado: NO aplicado** — es una mutación de gobernanza que necesita el integration id de la App (no está en el
     repo). Aplicar con:
     `node scripts/ci/tag-ruleset.mjs --app-integration-id <ID> --out tag-ruleset.json` y
     `gh api -X POST repos/<owner>/<repo>/rulesets --input tag-ruleset.json` (para actualizar: `GET`, después `PUT`).
   - Nota: los tags de imagen (`sha-<short>`, `X.Y.Z`, `X.Y`) NO son tags de git y GHCR no los puede restringir; esta
     capa protege el grafo de git que sirve de ledger en la capa 3.
2. **Verificación — post-push** (ya implementada por `ci-stage5-publish-gate`, §29.11): `publish` inspecciona el tag
   recién publicado y exige `config.digest == tarConfigDigest` (`scripts/ci/published-digest-verify.mjs`), y
   `digest-gate` repite la comprobación exigiendo además el mismo manifiesto que produjo `publish`. Un mismatch es
   `exit 1` → sin atestación, sin tag de versión y sin alias. **No se compara contra `indexDigest`**: el push de Stage 5
   es de una sola plataforma, así que no existe índice que comparar (comparar `image@digest` consigo mismo sería
   tautológico); la igualdad se comprueba sobre el contenido (config digest) y sobre el manifiesto publicado.
3. **Detección — drift programado** (`.github/workflows/tag-immutability-drift.yml`, cron diario 04:00 UTC +
   `workflow_dispatch`; script `scripts/ci/drift-detection.mjs`, testeado):
   - No necesita fichero de estado: el **ledger es el grafo de git**. Para cada tag `vX.Y.Z` se resuelve su commit, se
     deriva `sha-<short>` (mismo formato que publica Stage 5) y se comparan los digests actuales en el registry.
   - Un `vX.Y.Z` cuyo digest no coincida con el de `sha-<short>` del mismo commit es **TAG MUTADO**.
   - Los alias `X.Y` se comparan con el **último patch estable** de esa minor (lo que promovió `version`); pre-releases
     nunca generan alias `X.Y`.
   - Salida: `::warning::[tag-immutability] ...` por hallazgo y exit 0 (solo detecta). `--fail-on-drift` lo convierte en
     exit 1 para poder promoverlo a required check.
   - Modo offline/post-mortem: `--releases-json` + `--digests-json` (sin git ni registry).
4. **Bloqueo — GitHub Immutable Releases** (change `ci-stage5-immutable-releases`; API
   `GET/PUT/DELETE /repos/{owner}/{repo}/immutable-releases`): una vez publicada la release, GitHub bloquea su tag
   (no se puede mover ni borrar mientras la release exista, **incluidos admins**), auto-genera una attestation
   Sigstore y evita la reutilización del nombre del tag incluso si la release o el repo se recrean (resurrection
   protection). **Estado: habilitado vía `PUT` el 2026-12-11** (`{"enabled":true,"enforced_by_owner":false}`).
   - Script `scripts/ci/immutable-releases.mjs` (testeado): `--check` clasifica 200 = habilitado, 404 =
     deshabilitado, 401/403 = "unknown" (el token no puede leer administración) y cualquier otro status = error;
     `--enable` hace el `PUT` idempotente (409 = ya habilitado por la organización); `--fail-on-disabled` lo vuelve
     fail-closed.
   - El cron `tag-immutability-drift.yml` ejecuta `--check --fail-on-disabled`: un 404 real pone el job en rojo. Un
     401/403 solo emite `::warning::` (no confunde un problema de permisos con un opt-out).
   - **Token**: `GITHUB_TOKEN` **no** puede recibir `administration` (no es una clave válida de `permissions:` en
     Actions). El step usa el secret `IMMUTABLE_RELEASES_TOKEN` (fine-grained PAT o token de App con Administration:
     read); sin él, `GITHUB_TOKEN` devuelve 403 y el chequeo queda en "unknown".
   - En un check PR-blocking se llama sin `--fail-on-disabled`: un 404 emite warning y no bloquea el PR por
     gobernanza.
5. **Vigilancia de configuración — guard de config-drift** (change `ci-ruleset-config-drift-guard`; job
   `ruleset-config-drift` de este mismo workflow, script `scripts/ci/tag-ruleset-verify.mjs`, testeado): aserta que el
   ruleset live ≡ la salida de `buildTagRuleset()` en `name`, `target`, `enforcement`, `conditions.ref_name`, `rules` y
   `bypass_actors`, ignorando los campos que añade el servidor (`id`, `node_id`, `_links`, `source`, `created_at`,
   `current_user_can_bypass`). Dos pasos: LIST `?targets=tag` (existencia) y GET by-id (la LIST omite
   conditions/rules/bypass_actors).
   - **Por qué:** en plan Free no hay audit log streaming ni Rule Insights; un admin podría desactivar `enforcement`,
     ampliar el bypass a `RepositoryRole` o borrar el ruleset sin dejar traza. El guard compensa esa brecha, no la
     elimina: solo **detecta** (no previene y no es un required check).
   - **Alerting:** cualquier veredicto distinto de `ok` (`drift`, `absent`, `unknown`, `error`) abre o comenta un único
     issue con label `ruleset-drift` (dedup: mientras exista se comenta, no se duplica); cuando el verifier pasa, el
     issue se comenta y se cierra. El cron corre con `--fail-on-absent --fail-on-unknown`: un ruleset borrado o un token
     sin permiso ponen el job en rojo además del issue (un guard roto no puede quedarse en verde). `drift` sigue siendo
     solo warning (exit 0); `--fail-on-drift` lo promueve a gate si se quiere máxima seguridad. Un error de
     infraestructura (HTTP inesperado, red) sale con `::error::`, deja `verdict=error` y también abre issue.
   - **Actor esperado:** el `actor_id` del bypass es `secrets.APP_ID` (la misma GitHub App que crea el tag `vX.Y.Z` en
     Stage 5, §29.12), pasado al script como `--app-integration-id`; sin él el verifier no puede comparar el bypass.
   - **Bypass no verificable:** `bypass_actors` solo se devuelve a un token admin-capable. Si el campo se omite se
     reporta `unknown` (warning), **no** drift (distinto de una lista vacía). Token `RULESET_ADMIN_TOKEN` (cae a
     `IMMUTABLE_RELEASES_TOKEN`, que ya tiene Administration: read) porque `administration` no es una clave válida de
     `permissions:` en Actions.
   - **Estado: gated** por la variable `RULESET_GUARD_ENABLED`: el ruleset todavía no está aplicado, así que encender el
     cron antes solo produciría `absent` a diario. Activar con `gh variable set RULESET_GUARD_ENABLED --body true`
     cuando el ruleset exista. `workflow_dispatch` corre siempre para hacer un dry-run manual; si el ruleset aún no
     existe, ese run reporta `absent` (rojo + issue) y el issue se cierra con el primer run verde tras aplicarlo.

**Limitaciones conocidas:**

- El ruleset solo cubre `refs/tags/v*.*.*`; tags de git fuera del patrón (p. ej. `latest`) no están protegidos.
- El bypass del release actor permite mutar el tag por diseño; lo detectan la capa 2 (si ocurre antes del release) y la
  capa 3 (siempre, al día siguiente).
- GHCR no tiene inmutabilidad nativa: la capa 3 es detección, no prevención. Migrar a un registry con inmutabilidad
  nativa queda fuera de alcance.
- La tarea 5 del change (bypass de la App en el ruleset de **rama** `main` para el commit de CHANGELOG) **no aplica**:
  el `version` de §29.12 no crea commits en `main` (sin `@semantic-release/git`).
- Immutable Releases tiene una ventana TOCTOU entre el push del tag y la creación de la release (normalmente < 5 s):
  durante ese intervalo solo protege el ruleset. Es un riesgo residual aceptado; el drift diario detecta cualquier
  mutación.
- Las releases **existentes** siguen siendo mutables hasta que se republiquen. Borrar la release desbloquea su tag,
  pero la regla `deletion` del ruleset sigue protegiendo `v*.*.*`.
- La attestation Sigstore de Immutable Releases es independiente de `actions/attest`: complementa, no sustituye, la
  atestación de `publish-attest`.
- El guard de config-drift detecta pero no previene; y un admin puede desactivar o borrar el workflow
  `tag-immutability-drift.yml` por API (no auditado en Free), dejando el guard silenciosamente apagado. Los cambios al
  YAML sí son auditables por git/PR firmado, las mutaciones de API no.
- El guard asume que la API **omite** `bypass_actors` (en vez de devolver `[]`) cuando el token no puede escribir el
  ruleset; si devolviera `[]`, un token sin permisos se reportaría como drift. A validar en la task 7.3 con el ruleset
  real y un token admin.

**Verificación runtime pendiente**: crear el ruleset con el integration id real y comprobar (a) que el release crea el
`tag` correctamente, (b) que un push manual de un tag `v*` no autorizado es rechazado, y (c) que el run manual del
drift workflow sale verde con los releases actuales. Para Immutable Releases: publicar una release de prueba y
comprobar que el tag no se puede mover/borrar ni reutilizar tras borrar la release (tasks 4.1-4.3 del change); el tag
de prueba queda reservado permanentemente. No ejecutado en local.

### 29.14 Candidate registry — promoción por digest (change `ci-stage5-candidate-registry`)

**Problema**: el `transfer-package` (tar multi-GB + SBOM + scan report) era la única vía de trazabilidad y caducaba a
los 90 días (máximo de artifacts de GitHub Actions); además el plan Free comparte 500 MB entre GHCR y artifacts. Si el
gate no corría en esa ventana, la imagen escaneada se perdía para Stage 5.

**Implementación** — la imagen vive en GHCR desde Stage 3 y Stage 5 la promueve por digest:

- **Stage 3 (`build.yml`, job `image`)** publica dos tags: `sha-<commit>` (referencia por digest para
  `trivy`/`validate`) y `candidate-sha-<short>` (`type=sha,format=short,prefix=candidate-sha-`). El candidato NO usa
  el tag `sha-<short>`: ese namespace se reserva a producción y solo lo escribe Stage 5 tras el digest-gate. Respecto
  al proposal (que asumía `sha-<short>` como tag de candidato y a la vez destino), el prefijo `candidate-` evita que
  una imagen no verificada sea confundible con una publicada; es la única desviación de nombres del change.
- **`digest-manifest.json`** gana `candidateTag` (`candidate-sha-<short>`, derivado de `commitSha` por
  `scripts/ci/candidate-promotion.mjs`): el contrato Stage 3→5 ya no depende de reconstruir el nombre del tag.
- **`transfer-manifest` (artifact nuevo, 30 días)**: solo el `digest-manifest.json` (KB). Stage 5 lo descarga en el
  camino feliz, sin bajar el tar. **`transfer-package` baja a 30 días** y queda como backup de auditoría/fallback.
- **Stage 5 `transfer-gate`** descarga solo `transfer-manifest` y verifica platform-to-platform + binding del
  `tarConfigDigest` registrado contra el config digest del registry. Ya no descarga ni inspecciona el tar.
- **Stage 5 `publish`**: (1) inspecciona `image:candidate-sha-<short>`; si existe, `scripts/ci/candidate-promotion.mjs`
  exige que su digest == `indexDigest` (mismatch → fail-closed, sin fallback); (2) promueve
  `image@<platformDigest>` → `image:sha-<short>` con `docker buildx imagetools create -t` (registry-side, preserva el
  digest exacto, cero reconstrucción); (3) si el tag de candidato no existe, cae al `transfer-package` (tar) y publica
  con `docker load` + `docker push`. La verificación post-push (`published-digest-verify.mjs`) no cambia.
- **Sin `crane`**: sigue sin estar en `mise.toml` (añadirlo exige regenerar `mise.lock`); `buildx imagetools create`
  es la vía equivalente y ya está disponible en los runners.
- **Tests** (`npm run test:scripts`): `candidate-promotion.test.mjs` cubre derivación del tag, candidato correcto,
  mismatch, manifiesto sin digest y CLI; `transfer-package-manifest.test.mjs` cubre `candidateTag` automático y
  explícito.

**Rollback**: quitar el tag `candidate-sha-<short>` de `build.yml`, volver a descargar `transfer-package` en
`transfer-gate`/`publish` y al `docker load` + `docker push`; borrar `scripts/ci/candidate-promotion.mjs` y su test.

**Verificación runtime pendiente**: un push a `main` debe publicar ambos tags en Stage 3, promover `sha-<short>` desde
el candidato (log `docker buildx imagetools create`) y dejar `Artifact Complete` verde sin descargar el tar. Un
candidato borrado debe activar el fallback; uno sobrescrito con otro digest, fallar cerrado.

### 29.15 Fuentes (investigación 2026-12-01)

- [NIST SP 800-204D](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-204D.pdf) — DEPLOY-REQ-3
  (desplegar solo artefactos del build seguro), DEPLOY-REQ-4 (evidencia de escaneo utilizable en el despliegue),
  DEPLOY-REQ-5 (escanear imágenes tan pronto como se construyen, antes de subirlas a un registro)
- [NIST SP 800-190](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-190.pdf) — §4.1.1 (gestión de
  vulnerabilidades, todas las capas, bloqueo por umbral), §4.1.2 (bases mínimas y de confianza, usuario sin privilegios,
  sin SSH, bloquear imágenes no conformes), §4.1.4 (secretos no en imágenes, se inyectan en ejecución), §4.1.5 (listas
  aprobadas de imágenes y registros), §3.1.3 y §4.1.3 (malware embebido, monitorización con firmas)
- [NSA/CISA, Defending CI/CD
  Environments](https://media.defense.gov/2023/Jun/28/2003249466/-1/-1/0/CSI_DEFENDING_CI_CD_ENVIRONMENTS.PDF) —
  escanear cada imagen; SBOM junto con SCA; bases y registros permitidos
- [Help Net Security, CISA SBOM guidance
  updated](https://www.helpnetsecurity.com/2026/07/30/cisa-sbom-guidance-updated/) — guía CISA 2026 de elementos mínimos
  de SBOM (hashes, licencias, herramienta generadora, contexto de generación, firma digital)
- [Trivy, filtrado e ignorados](https://trivy.dev/docs/dev/configuration/filtering/) — `--ignore-unfixed` = shorthand de
  `--ignore-status affected,will_not_fix,fix_deferred,end_of_life`
- [Trivy, escaneo de secretos](https://trivy.dev/docs/latest/scanner/secret/) — intenta detectar la imagen base y omite
  esas capas durante el secret scan
- [Trivy, resolución de problemas](https://trivy.dev/docs/latest/references/troubleshooting/) —
  `FATAL failed to download vulnerability DB`
- [Trivy, `trivy image`](https://trivy.dev/docs/dev/references/configuration/cli/trivy_image/) — formato `cosign-vuln`
  para evidencia atestable
- [aquasecurity/trivy-action@v0.36.0](https://github.com/aquasecurity/trivy-action) — input `scanners`, default `''`
  (empty → effective default `vuln,secret` via Trivy CLI v0.70.0)
- [ClamAV, `clamscan(1)`](https://manpages.ubuntu.com/manpages/resolute/man1/clamscan.1.html) — return codes: `0` sin
  virus, `1` virus encontrado, `2` error(es) (base del gate fail-closed de §29.5)
- [clamav/clamav (Docker Hub)](https://hub.docker.com/r/clamav/clamav) — entrypoint `clamd`; el escaneo one-shot se hace
  con `--entrypoint clamscan` / `--entrypoint freshclam`
- [NIST SSDF (PW.6.1)](https://csrc.nist.gov/pubs/sp/800/218/final) — usar solo herramientas y artefactos de fuentes de
  confianza (según resumen de Anchore)

## 30. Egress policy de los jobs de build (change `ci-build-harden-runner`)

### 30.1 Estado actual: `audit`

`step-security/harden-runner` (SHA `1d88384fd173af6ecb012dfd0264a306b711241a`, v2 — el mismo pin que
`deploy.yml`) corre como **primer step** de:

| Workflow     | Job                                               | Por qué                                                   |
| ------------ | ------------------------------------------------- | --------------------------------------------------------- |
| `build.yml`  | `image`                                           | buildx + push a GHCR, base images, npm                    |
| `build.yml`  | `attest`                                          | firma keyless: Fulcio, Rekor, API de attestations         |
| `deploy.yml` | `transfer-gate`                                   | `gh attestation verify` + `imagetools inspect` (GHCR)     |
| `deploy.yml` | `ecr-push`, `deploy-staging`, `deploy-production` | ya existían (archived `2026-11-17-ci-security-hardening`) |

`egress-policy: audit` solo escribe telemetría de egress en el Step Summary: **no bloquea** tráfico, así que un
falso positivo no rompe el pipeline. Su coste es latencia de unos pocos segundos por job.

### 30.2 Seed allowlist (punto de partida, no lista completa a priori)

| Destino                 | Dominios                                                                                                                                                          |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GHCR                    | `ghcr.io`, `*.pkg.github.com`                                                                                                                                     |
| GitHub API / transport  | `github.com`, `api.github.com`, `objects.githubusercontent.com`, `codeload.github.com`, `release-assets.githubusercontent.com`, `*.actions.githubusercontent.com` |
| Sigstore                | `rekor.sigstore.dev`, `fulcio.sigstore.dev`, `tuf-repo-cdn.sigstore.dev`, `token.actions.githubusercontent.com`                                                   |
| Docker Hub (base image) | `registry-1.docker.io`, `auth.docker.io`, `index.docker.io`, `production.cloudflare.docker.com`                                                                   |
| npm                     | `registry.npmjs.org`                                                                                                                                              |
| StepSecurity            | `*.stepsecurity.io` (confirmar si Harden-Runner se auto-permite en block mode)                                                                                    |

La allowlist definitiva **no** se escribe a priori: sale del diff entre 2-4 semanas de telemetría y esta tabla.

### 30.3 Graduación `audit` → `block`

1. Acumular 2-4 semanas de telemetría de `image`, `attest` y `transfer-gate` (los runs de push; los PR no
   publican ni firman).
2. Diff dominios observados vs §30.2; añadir los que falten y justificar cada uno en el PR de graduación.
3. Cambiar `egress-policy: audit` por `block` + `allowed-endpoints` con la lista completa.
4. Rollback: volver a `audit` (trivial, sin cambios de código).

Solo graduar si el diff queda vacío en ≥2 semanas consecutivas. En `block`, una allowlist incompleta hace fallar
el job (fail-closed del build, no del supply chain).

### 30.4 Firewall de egress nativo de GitHub — spike (2026-12-07)

Resultado: **disponible, pero en Technical Preview** (no GA). Datos verificados en la documentación del programa y
en el roadmap público:

| Dimensión                | Estado                                                                                                                                          |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Estado                   | Technical Preview (early access); roadmap mar-2026: public preview 3-6 meses, GA 6-9 meses — a dic-2026 sigue en preview                        |
| Plan / tier              | No exige plan de pago: runners estándar con `runs-on: ubuntu-24.04-firewall`; los larger runners se piden aparte (`Ubuntu 24.04 with Firewall`) |
| Plataformas              | Solo Linux                                                                                                                                      |
| Modos                    | `log` (no bloquea) y `enforce` (allowlist); policy file `.github/egress-firewall.yaml`, requiere `contents: read` en el job                     |
| Defaults permitidos      | `github.com`, `*blob.core.windows.net`, `codeload.github.com`, `*actions.githubusercontent.com`; `no-default-urls: true` los desactiva          |
| Enforcement              | L7 (DNS + HTTP/HTTPS) fuera de la VM: root dentro del runner no lo evade                                                                        |
| Paridad vs Harden-Runner | No cubre eventos de proceso/ficheros, detección de C2, ni tampering del agente (comparativa del vendor StepSecurity, oct-2026)                  |
| Gestión org/enterprise   | Fuera del alcance del preview                                                                                                                   |
| Coste oculto             | +15-20 % de wall-time del workflow con el firewall activo (dato del programa)                                                                   |

**Conclusión:** no se adopta hoy. Mantiene `audit` con Harden-Runner porque cubre los jobs que ya lo usan y da
telemetría sin cambiar `runs-on`. Reevaluar el firewall nativo cuando pase a public preview/GA o cuando el diff de
telemetría (§30.3) esté listo; migrar implicaría cambiar el runner label de cada job y añadir
`.github/egress-firewall.yaml` + `contents: read`, así que no es un cambio de una línea.

Fuentes: [roadmap de seguridad de GitHub Actions (mar-2026)](https://github.blog/news-insights/product-news/whats-coming-to-our-github-actions-2026-security-roadmap),
[early access del firewall nativo](https://github.com/github-early-access/actions-native-egress-firewall),
[comparativa de StepSecurity (oct-2026)](https://www.stepsecurity.io/blog/github-actions-native-egress-firewall-vs-harden-runner-five-differences-that-matter).
