# Guía de Mantenimiento de Workflows

> Documento exhaustivo de mantenimiento para los workflows de GitHub Actions del monorepo **Project One**.
> Última revisión: agosto 2026.
> Audiencia: maintainers del repositorio (ingenieros que revisan, actualizan y depuran CI/CD).

---

## Tabla de contenidos

1. [Filosofía de mantenimiento](#1-filosofía-de-mantenimiento)
2. [Mapa de fuentes de mantenimiento](#2-mapa-de-fuentes-de-mantenimiento)
3. [Casos de ajuste ya resueltos (playbook)](#3-casos-de-ajuste-ya-resueltos-playbook)
4. [Inventario de workflows y composite actions](#4-inventario-de-workflows-y-composite-actions)
5. [Mantenimiento de versiones Node](#5-mantenimiento-de-versiones-node)
6. [Mantenimiento de actions/checkout y fetch-depth](#6-mantenimiento-de-actionscheckout-y-fetch-depth)
7. [Mantenimiento de third-party actions](#7-mantenimiento-de-third-party-actions)
8. [Mantenimiento de pre-commit hooks locales](#8-mantenimiento-de-pre-commit-hooks-locales)
9. [Mantenimiento de Dependabot](#9-mantenimiento-de-dependabot)
10. [Mantenimiento de services containers](#10-mantenimiento-de-services-containers)
11. [Mantenimiento de la composite action setup-monorepo](#11-mantenimiento-de-la-composite-action-setup-monorepo)
12. [Mantenimiento de caching](#12-mantenimiento-de-caching)
13. [Mantenimiento de security workflows](#13-mantenimiento-de-security-workflows)
14. [Mantenimiento de CD/Deploy workflows](#14-mantenimiento-de-cddeploy-workflows)
15. [Mantenimiento de concurrency groups](#15-mantenimiento-de-concurrency-groups)
16. [Mantenimiento de permissions](#16-mantenimiento-de-permissions)
17. [Checklist de mantenimiento trimestral](#17-checklist-de-mantenimiento-trimestral)
18. [Lecciones aprendidas y anti-patrones](#18-lecciones-aprendidas-y-anti-patrones)
19. [Apéndice A — Comandos útiles de mantenimiento](#19-apéndice-a--comandos-útiles-de-mantenimiento)
20. [Referencias](#20-referencias)

---

## 1. Filosofía de mantenimiento

Los workflows de GitHub Actions **son código** y, como todo código, **se pudren** (_rot_) si no se mantienen
activamente. Las dependencias de terceros (`uses: action@version`) publican versiones nuevas con correcciones de
seguridad; GitHub actualiza los runners y depreciona APIs; las versiones de Node.js entran y salen de LTS; los
advisories de seguridad (CVEs) afectan acciones que llevan meses sin actualizarse. El mantenimiento **no es opcional**:
es la diferencia entre una CI que "simplemente funciona" y una que falla misteriosamente cada dos semanas obligando al
equipo a apagar incendios en lugar de entregar valor. Esta guía documenta **qué** vigilar, **cuándo** hacerlo y **cómo**
arreglarlo, basándose en incidentes reales ya sufridos en este repositorio.

---

## 2. Mapa de fuentes de mantenimiento

| Componente              | Archivo(s)                                                  | Tipo de mantenimiento                                                                                   | Frecuencia                                        |
| ----------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| **Node version pin**    | `.nvmrc`                                                    | Bump de versión cuando una dependencia sube su floor `engines.node` o sale release de seguridad de Node | Mensual (coincidir con security releases de Node) |
| **Engines floors**      | `package.json` (raíz, `apps/client`, `apps/server`, `e2e`)  | Revisar que `>=20.0.0` siga siendo correcto al cambiar LTS                                              | Cuando cambia Node LTS (abril/octubre)            |
| **Composite action**    | `.github/actions/setup-monorepo/action.yml`                 | Añadir/quitar pasos de setup compartidos por todos los jobs                                             | Trimestral o al añadir herramienta global         |
| **Workflows (8)**       | `.github/workflows/*.yml`                                   | Cambios por-workflow: triggers, jobs, steps, secrets, permissions                                       | Según necesidad (PR-driven)                       |
| **Pre-commit hooks**    | `.husky/pre-commit`, `.husky/commit-msg`, `.husky/pre-push` | Actualizar cuando se añade/quita linter, scanner, test runner                                           | Al cambiar toolchain local                        |
| **Third-party actions** | Todos los `uses:` en workflows y composite action           | Revisar versiones, CVEs, breaking changes                                                               | **Mensual** (auditoría de seguridad)              |
| **Pre-commit timeouts** | `.husky/pre-commit` (bash default 120s)                     | Aumentar timeout si lint-staged + semgrep + gitleaks superan 120s                                       | Cuando se observe timeout falso positivo          |

---

## 3. Casos de ajuste ya resueltos (playbook)

### Caso 1 — EBADENGINE por requisito de `omniroute@3.8.49`

**Síntoma (verbatim CI error):**

```text
npm error EBADENGINE Unsupported engine {
npm error   package: 'omniroute@3.8.49',
npm error   required: { node: '>=22.22.2 <23 || >=24.0.0 <27' },
npm error   current: { node: 'v22.22.0', npm: '10.9.3' }
npm error }
```

**Causa raíz:** `omniroute@3.8.49` (dependencia transitiva) elevó su floor `engines.node` a `>=22.22.2`. El archivo
`.nvmrc` del repo tenía `22.22.0`, por lo que `actions/setup-node@v4` instalaba Node 22.22.0 y `npm ci` fallaba con
`EBADENGINE`.

**Fix aplicado:**

- **Archivo:** `.nvmrc`
- **Antes:** `22.22.0`
- **Después:** `22.22.2`
- **Commit:** `cf5e1bb` (branch `feature/ai-setup`, 2026-08-05)

**Propagación:** 8 workflows + 1 composite action leen `node-version-file: '.nvmrc'`. Un solo commit actualizó la
versión efectiva en **todos** ellos:

- `ci.yml` (jobs: verify-signatures, commit-lint, dco, sast, dependency-review, zombie-workflow-guard + jobs quality/build/test
  `if: false`; **sin** `pr-title-lint` — ver siguiente punto)
- `pr-metadata.yml` (jobs: `pr-title-lint` → check `PR Title Lint`, y `pr-body-lint` → check
  `Governance: PR Body Lint`; change `pr-metadata-workflow`, 2026-10-20)
- `security.yml` (jobs: dependency-scan, sast, sbom, dependency-review)
- `release.yml`
- `deploy.yml` (job: docker-build)
- `preview.yml`
- `scheduled-security.yml`, `security-digest.yml` (checkout only)
- `.github/actions/setup-monorepo/action.yml` (composite)

**Lección extraída:** **`.nvmrc` es la única fuente de verdad**. Nunca edites `node-version:` workflow por workflow. Un
bump en `.nvmrc` + commit + re-run de CI propaga el cambio atómicamente a toda la flota.

---

### Caso 2 — `dorny/test-reporter@v3` exit 128 por shallow checkout

**Síntoma (verbatim CI error):**

```text
Error: The process '/usr/bin/git' failed with exit code 128
fatal: bad revision '...'
##[error] Process completed with exit code 128
```

Ocurría en el step `Report Client Unit Tests` (y análogos) de `ci.yml`. `dorny/test-reporter@v3` necesita el SHA del
merge commit del PR para adjuntar el check run; con `fetch-depth: 1` (default de `actions/checkout@v5`) el clon es
shallow y ese SHA no existe localmente.

**Causa raíz:** El composite action `.github/actions/setup-monorepo/action.yml` hacía checkout **interno** con
`fetch-depth: 0`, pero los 6 jobs de `ci.yml` invocaban además un `actions/checkout@v5` externo con shallow clone ANTES
de la composite (checkout externo obligatorio para que GitHub resuelva la action local). Resultado: **doble checkout por
job**, y `dorny/test-reporter` fallaba igualmente porque el checkout externo era shallow.

**Fix aplicado (ago 2026):**

- **Archivo:** `.github/workflows/ci.yml` + `.github/actions/setup-monorepo/action.yml`
- **Cambio:** Unificar a **1 solo checkout por job** — el checkout externo de los 6 jobs pasa a `fetch-depth: 0`, y se
  **elimina el checkout interno** de la composite (ahora solo setup-node + npm ci + cache Vitest).
- **Regla nueva:** `setup-monorepo` **NO hace checkout**; exige checkout externo previo con `fetch-depth: 0`
  (documentado en su `description`).

**Antes (doble checkout por job):**

```yaml
# ci.yml (job)                  # setup-monorepo/action.yml
- uses: actions/checkout@v5     #   - name: Checkout
#  (shallow, default)           #     uses: actions/checkout@v5
- uses: ./.github/actions/      #     with:
  setup-monorepo                #       fetch-depth: 0
```

**Después (checkout único por job):**

```yaml
# ci.yml (job)                  # setup-monorepo/action.yml
- uses: actions/checkout@v5     #   (sin checkout interno)
  with:                         #   - name: Setup Node.js
    fetch-depth: 0              #   - name: Install Dependencies
- uses: ./.github/actions/      #   - name: Cache Vitest
  setup-monorepo
```

**Propagación:** Los 6 jobs de `ci.yml` que usan la composite action (`test-unit-client`, `test-unit-server`,
`test-integration`, `test-smoke`, `build`, `e2e`) clonan 1 vez con historial completo. `release.yml` ya tenía su propio
`fetch-depth: 0` explícito. `security.yml` job `secrets` también lo tiene.

**Lección extraída:** **`fetch-depth: 0` es opt-in, no default**. SIEMPRE que un step use `git log`, `git ls-files`,
`git diff` contra un SHA, o un reporter tool como `dorny/test-reporter`, el checkout **debe** traer historial completo.
Y las composite actions que solo hacen setup (node/npm/cache) **no deben** duplicar checkout — el job invocador lo hace
con `fetch-depth: 0`. No pongas `fetch-depth: 0` "por si acaso" en workflows que no lo necesitan (pierde tiempo de CI).

---

## 4. Inventario de workflows y composite actions

| Workflow / Action              | Archivo                                     | Disparador                                                                  | Usa `.nvmrc`                             | Notas                                                                                                                                                                                                                                             |
| ------------------------------ | ------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **CI principal**               | `.github/workflows/ci.yml`                  | `pull_request` → `main`, `merge_group`                                      | ✅ Sí (vía composite)                    | Gate governance: repo-discovery, verify-signatures, commit-lint, dco, sast, dependency-review, zombie-workflow-guard (**sin** `pr-title-lint` — ver fila siguiente); jobs quality/build/test `if: false`; `ci-complete` gated por `CI_MINIMAL`    |
| **PR Metadata Governance**     | `.github/workflows/pr-metadata.yml`         | `pull_request` → `main` (opened/edited/synchronize/reopened), `merge_group` | ✅ Sí (setup-node implícito vía runners) | Jobs `pr-title-lint` (check **PR Title Lint**, requerido) y `pr-body-lint` (check **Governance: PR Body Lint**, gate duro); `concurrency: pr-metadata-<n>` con `cancel-in-progress: false` (change `pr-metadata-workflow`, 2026-10-20)            |
| **Security**                   | `.github/workflows/security.yml`            | `pull_request` → `main`, `push` → `main`, `workflow_call`                   | ✅ Sí                                    | 5 jobs: dependency-scan, sast, secrets, sbom, dependency-review                                                                                                                                                                                   |
| **Release (Changesets)**       | `.github/workflows/release.yml`             | `push` → `main`                                                             | ✅ Sí                                    | `fetch-depth: 0` explícito para Changesets                                                                                                                                                                                                        |
| **CD Deploy Pipeline**         | `.github/workflows/deploy.yml`              | `push` → `main`, `workflow_dispatch`                                        | ✅ Sí (job docker-build)                 | 7 jobs: docker-build, ecr-push, deploy-staging, deploy-production + 3 skipped                                                                                                                                                                     |
| **Preview Environments**       | `.github/workflows/preview.yml`             | `pull_request` (opened/reopened/sync), `workflow_dispatch`                  | ✅ Sí                                    | Valida backend con Floci + Postgres efímera                                                                                                                                                                                                       |
| ~~**CI Enterprise**~~          | — (archivo retirado)                        | —                                                                           | —                                        | **Retirado**: `.github/workflows/ci-enterprise.yml` ya no existe en el repo ni en el registro de workflows (`CONTEXT-CICD.md` §5.9). Era un pipeline heredado con paths `frontend/`/`backend/` inexistentes, así que nunca aplicó a este monorepo |
| **Scheduled Security**         | `.github/workflows/scheduled-security.yml`  | `cron` (Mon 03:00 UTC), `workflow_dispatch`                                 | ✅ Sí (checkout only)                    | Gitleaks full history scan + SARIF upload                                                                                                                                                                                                         |
| **Security Digest**            | `.github/workflows/security-digest.yml`     | `cron` (Mon 03:00 UTC), `workflow_dispatch`                                 | ✅ Sí (checkout only)                    | SBOM + OSV Scanner + digest comment to PR                                                                                                                                                                                                         |
| **Setup Monorepo (composite)** | `.github/actions/setup-monorepo/action.yml` | Invocado por 6 jobs de `ci.yml`                                             | ✅ Sí                                    | **23 líneas**; setup-node, npm ci, cache Vitest (**sin checkout** — el job invocador clona con `fetch-depth: 0`)                                                                                                                                  |

> ⚠️ **Nota sobre `pr-validation.yml`**: Este workflow fue **eliminado** (agosto 2026) como parte de la limpieza de
> workflows zombie (change `ci-cleanup-enterprise`). Era código muerto intencional con matrix hardcoded `[18.x, 20.x]`.
> Ver sección 18.
>
> ⚠️ **Nota sobre `quality.yml`**: **YA NO EXISTE** desde la consolidación — sus chequeos (lint/format/typecheck) fueron
> migrados a jobs `if: false` inline dentro de `ci.yml` (cambio `ci-governance-pre-merge-gates`). Guías de aprendizaje
> 00/06/07 lo referencian con **banner de deprecación** (2026-08-28); guías 02/08/09/10 lo usan como ejemplo didáctico
> del patrón reusable. El estado real está en `CONTEXT-CICD.md` §3.3.

---

## 5. Mantenimiento de versiones Node

### `.nvmrc` = Single Source of Truth

Nueve workflows + la composite action leen la versión de Node desde `.nvmrc` mediante `node-version-file: '.nvmrc'` en
`actions/setup-node@v5`. **Este archivo es la única fuente de verdad**. Cuando necesites cambiar la versión de Node en
CI:

1. Edita **solo** `.nvmrc` (versión actual: `22.23.1` — actualizado ago 2026)
2. Commit atómico: `chore: bump Node to 22.23.1 in .nvmrc`
3. Push y verifica que CI vuelva a pasar (re-run si necesario)

> ❌ **Anti-pattern**: Editar `node-version:` o `node-version-file:` workflow por workflow. Esto crea deriva, olvidos y
> errores sutiles. Un solo archivo, un solo commit.

### ⚠️ Deadline plataforma: runtime Node 20 de las ACTIONS (16-sep-2026) — ✅ **RESUELTO**

> **NO confundir con la versión de Node del proyecto** (`.nvmrc` = 22.23.1). Este aviso es sobre el **runtime interno de
> las GitHub Actions**, verificado en internet (ago 2026):
>
> - GitHub **elimina Node 20 de los runners el 16-sep-2026**. Cualquier action cuyo `action.yml` declare
>   `runs.using: node20` dejará de funcionar esa fecha.
> - ✅ **Resuelto (ago 2026, PR A 7873cc64)**: todas las actions migradas a node24. La lista histórica de actions
>   afectadas era: `setup-node@v4` (6 usos), `checkout@v4` (release.yml:15), `gitleaks-action@v2` (security.yml:83).
>   Requieren verificación de major node24: `paths-filter@v3`, `test-reporter@v3`, `find-comment@v3`,
>   `create-or-update-comment@v4`, `cache@v4`, `github-script@v7`.
> - Fix: migrar a majors con runtime node24 (`setup-node@v5/v7`, `checkout@v6`, `gitleaks@v3`, etc.) — gestionado por el
>   change OpenSpec `ci-security-hardening`.
> - Subir `.nvmrc` **NO** resuelve esto: el runtime de las actions es independiente del Node que instala `setup-node`
>   para el job.

### Cuándo bumpear `.nvmrc`

- Una dependencia (directa o transitiva) sube su `engines.node` floor (como `omniroute@3.8.49` → `>=22.22.2`)
- Sale un **security release** de Node (ej: 22.22.0 → 22.22.2 por CVE)
- Transición de LTS (ej: Node 20 → 22 como LTS activo)

### Relación con `package.json` engines

Todos los `package.json` (raíz, `apps/client`, `apps/server`, `e2e`) declaran `"node": ">=20.0.0"`. **Esto es un floor
(mínimo), no un pin exacto**. No necesitan coincidir con `.nvmrc` milimétricamente. La CI controla la versión real via
`.nvmrc`; `engines` solo advierte a desarrolladores locales si su Node es demasiado viejo.

### `pr-validation.yml` matrix hardcoded

Este workflow deprecado usa:

```yaml
strategy:
  matrix:
    node-version: [18.x, 20.x]
```

**Decisión (jul 2026):** Dejar tal cual. Es código muerto intencional; no vale la pena migrarlo a `.nvmrc` ni borrarlo
(pierde historial de runs).

---

## 6. Mantenimiento de `actions/checkout` y `fetch-depth`

### Default: shallow clone (`fetch-depth: 1`)

`actions/checkout@v5` por defecto clona solo el último commit (`fetch-depth: 1`). Esto acelera el checkout pero **no
trae historial completo**.

### Cuándo NECESITAS `fetch-depth: 0` (historial completo)

| Herramienta / Caso                                            | Por qué necesita historial completo                                        |
| ------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `dorny/test-reporter@v3`                                      | Adjunta check runs al PR merge SHA; sin ese SHA falla con exit 128         |
| `changesets/action@v2`                                        | Calcula diffs entre `main` y la rama para versionar; necesita commits base |
| Cualquier `git log`, `git ls-files`, `git diff` contra un SHA | Operan sobre objetos que no existen en shallow clone                       |
| `gitleaks` full history scan (scheduled-security.yml)         | Escanea `--all` refs; requiere todos los commits                           |

### Dónde está `fetch-depth: 0` configurado HOY

| Archivo / Job                              | Línea                            | Propósito                                                              |
| ------------------------------------------ | -------------------------------- | ---------------------------------------------------------------------- |
| `.github/workflows/ci.yml` (6 jobs)        | Checkout step (`fetch-depth: 0`) | Cubre test-\*, build, e2e (1 checkout único; la composite ya no clona) |
| `.github/workflows/release.yml`            | Checkout step                    | Changesets necesita diffs                                              |
| `.github/workflows/security.yml`           | Job `secrets` checkout           | Gitleaks OSS diff scan (`base.sha..head.sha`)                          |
| `.github/workflows/scheduled-security.yml` | Checkout step                    | Gitleaks full history (`--all`)                                        |

### Workflows que NO lo necesitan (y no lo tienen)

- `security.yml` jobs: `dependency-scan`, `sast`, `sbom`, `dependency-review` (no tocan git history)
- `deploy.yml` job `docker-build` (solo build de imagen)
- `preview.yml` (smoke tests contra stack efímero, sin git history)

> ❌ **Anti-pattern**: Poner `fetch-depth: 0` "por si acaso" en todos los workflows. Gasta minutos de GitHub Actions y
> ancho de banda clonado historial que no se usa. **Opt-in consciente**, no default.

---

## 7. Mantenimiento de third-party actions

| Action                                  | Versión usada | Workflow(s)                                                             | Cadencia de actualización | Riesgo si se queda vieja                        |
| --------------------------------------- | ------------- | ----------------------------------------------------------------------- | ------------------------- | ----------------------------------------------- |
| `actions/checkout`                      | `@v5` / `@v6` | Todos (8 workflows + composite); release.yml usa v6                     | Mensual (Dependabot)      | Breaking changes en API, CVEs en runner         |
| `actions/setup-node`                    | `@v5`         | Todos los que usan Node                                                 | Mensual                   | Node versions deprecadas, cache corruption      |
| `actions/cache`                         | `@v5`         | setup-monorepo (Vitest), ci.yml (Playwright)                            | Mensual                   | Cache poisoning, key mismatches                 |
| `actions/upload-artifact`               | `@v5`         | security.yml (sbom), security-digest.yml                                | Mensual                   | Artifact retention, upload failures             |
| `actions/download-artifact`             | `@v5`         | security-digest.yml                                                     | Mensual                   | Download failures, deprecación v4               |
| `actions/dependency-review-action`      | `@v5`         | security.yml (dependency-review)                                        | Mensual                   | False negatives en vuln detection               |
| `dorny/paths-filter`                    | `@v4`         | ci.yml (changes); `ci-enterprise.yml` **retirado**                      | Trimestral                | Path matching bugs, missed triggers             |
| `dorny/test-reporter`                   | `@v3`         | ci.yml (6 report steps)                                                 | Mensual                   | Exit 128 si fetch-depth mal; format changes     |
| `github/codeql-action/init`             | `@v4`         | security.yml (sast)                                                     | Mensual                   | Query pack updates, language support            |
| `github/codeql-action/analyze`          | `@v4`         | security.yml (sast)                                                     | Mensual                   | SARIF upload failures                           |
| `github/codeql-action/upload-sarif`     | `@v4`         | security.yml (trivy SARIF), scheduled-security.yml, security-digest.yml | Mensual                   | SARIF upload failures                           |
| `aquasecurity/trivy-action`             | `@0.36.0`     | security.yml (dependency-scan)                                          | Mensual                   | DB de vulns desactualizada → false negatives    |
| `anchore/sbom-action`                   | `@v0.24.0`    | security.yml (sbom), security-digest.yml                                | Trimestral                | Formato SBOM roto, CycloneDX incompat           |
| `docker://zricethezav/gitleaks`         | `:v8.22.1`    | security.yml (secrets), scheduled-security.yml                          | Mensual                   | Regex updates, false positives/negatives        |
| `gitleaks/gitleaks-action`              | `@v3`         | security.yml (secrets - licensed)                                       | Mensual                   | Requiere licencia `GIT_LEAKS`; breaking changes |
| `changesets/action`                     | `@v2`         | release.yml                                                             | Trimestral                | Version bump logic, npm publish failures        |
| `aws-actions/configure-aws-credentials` | `@v6`         | deploy.yml (ecr-push, deploy-\*)                                        | Mensual                   | OIDC token changes, region support              |
| `aws-actions/amazon-ecr-login`          | `@v2`         | deploy.yml (ecr-push)                                                   | Trimestral                | ECR API changes, login failures                 |
| `peter-evans/find-comment`              | `@v4`         | preview.yml                                                             | Trimestral                | GraphQL API changes, comment not found          |
| `peter-evans/create-or-update-comment`  | `@v5`         | preview.yml                                                             | Trimestral                | Permissions, rate limiting                      |

> 💡 **Recomendación:** Configura **Dependabot** (ya existe en `.github/dependabot.yml` con ecosystem `github-actions`)
> para PRs semanales automáticos. Alternativa manual mensual:
> `gh api repos/:owner/:repo/actions/workflows --paginate | jq '.workflows[] | .path'` + revisar cada `uses:`.
>
> ⚠️ **Decisión (ago 2026): NO usar SHA pinning.** Los `uses:` se mantienen por tag versionado
> (`@v5`, `@v0.24.0`, ...). Evaluado y rechazado el pin a commit SHA de 40 chars (recomendación
> OWASP/Scorecard): el coste de mantenimiento (resolver SHA por cada major, sync de comentarios)
> supera el beneficio para este repo. Dependabot (`github-actions`, weekly) gestiona los updates
> de versiones. Riesgo residual aceptado: tags móviles (un maintainer comprometido podría
> re-apuntar un tag). Change OpenSpec `ci-security-hardening` D8 (REMOVED).

---

## 8. Mantenimiento de pre-commit hooks locales

### Hooks actuales

| Hook         | Archivo             | Qué hace                                                                                                                                                                            |
| ------------ | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pre-commit` | `.husky/pre-commit` | `lint-staged` (prettier+eslint) → `npm run security:secrets` (Gitleaks staged, salida capturada; **sin SAST** — change `sast-shift-left-hooks-parity`)                              |
| `commit-msg` | `.husky/commit-msg` | DCO presence check + `commitlint --edit $1` (Conventional Commits)                                                                                                                  |
| `pre-push`   | `.husky/pre-push`   | `git fetch origin main --depth=1` → gate de firma de commits → **SAST diff-scoped** (`node scripts/sast-diff.mjs`) → `npm run test:changed --workspace=apps/<ws>` (server + client) |

### ⚠️ TIMEOUT GOTCHA — bash default 120s

> Durante los commits `cf5e1bb` y `32d35a8`, la ejecución paralela de `lint-staged` + `semgrep` + `gitleaks` en
> `.husky/pre-commit` **superó el timeout por defecto de bash (120 segundos)**. El hook fallaba con "exit 128" o
> "timeout" falso positivo, aunque los checks eran correctos.
>
> **Fix:** Reintentar el commit con timeout extendido (ej: `timeout 600 bash -c "git commit ..."` o configurar `husky`
> con timeout mayor). **No entrar en pánico** — los checks pasan, solo necesitan más tiempo en repos grandes.

### Semgrep baseline

`semgrep` reporta **19 findings pre-existentes** en archivos no relacionados con el cambio actual. Estos son
**baseline**, no bloqueadores. **No intentar "arreglar" los 19** a menos que se planifique un sprint dedicado de
remediation. El hook solo debe fallar por _nuevos_ findings en archivos staged.

---

## 9. Mantenimiento de Dependabot

El archivo `.github/dependabot.yml` **existe** (auditado agosto 2026) y cubre tres ecosistemas:

- `npm` (raíz, weekly, lunes 03:00 UTC, grupos dev-deps minor/patch)
- `github-actions` (weekly, mismo schedule, prefix `ci`)
- `docker` (`apps/server`, weekly, prefix `ci`)

### Rutina mensual

1. Revisar el **cluster de PRs** que abre Dependabot los lunes
2. **Batch-merge** los de tipo `patch` y `minor` que pasan CI (especialmente `github-actions` y `docker`)
3. Evaluar **major bumps** por separado (leer changelog, testear localmente)
4. Ignorar majors de `react`/`react-dom` (configurado en `ignore:`)

> ⚠️ Si `.github/dependabot.yml` desaparece: recrear con los tres ecosistemas arriba. Sin Dependabot, la carga de
> actualizar actions manualmente recae 100% en el maintainer.

---

## 10. Mantenimiento de services containers

Tres workflows usan `postgres:16-alpine` como service container:

| Workflow      | Jobs                                    | Database name         |
| ------------- | --------------------------------------- | --------------------- |
| `ci.yml`      | `test-integration`, `test-smoke`, `e2e` | `project_one_test`    |
| `deploy.yml`  | `docker-build`                          | `project_one_cd`      |
| `preview.yml` | `preview`                               | `project_one_preview` |

### Patrón de healthcheck (consistente en los tres)

```yaml
services:
  postgres:
    image: postgres:16-alpine
    ports: ['5432:5432']
    env:
      POSTGRES_USER: test
      POSTGRES_PASSWORD: test
      POSTGRES_DB: <nombre_unico_por_job>
    options: >-
      --health-cmd "pg_isready -U test -d <nombre_unico_por_job>"
      --health-interval 10s
      --health-timeout 5s
      --health-retries 5
```

### Política de versiones

- **Patch releases (16.x.y → 16.x.z):** Bumpear tag en los tres workflows cuando salga patch de seguridad/bugfix. Un
  solo PR, tres archivos.
- **Major version (16 → 17):** **NO bumpear sin antes** verificar compatibilidad con Prisma (`prisma/client` version).
  Prisma puede requerir cambios en `schema.prisma` o en el motor de migraciones. Testear en branch aparte antes de
  mergear.

---

## 11. Mantenimiento de la composite action `setup-monorepo`

**Archivo único:** `.github/actions/setup-monorepo/action.yml` (23 líneas)

### Qué hace (pasos en orden)

1. `actions/setup-node@v5` con `node-version-file: '.nvmrc'` + cache npm
2. `npm ci` (install determinístico)
3. `actions/cache@v5` para `node_modules/.cache/vitest` (key: `vitest-${OS}-${hash(package-lock.json)}`)

### Qué NO hace (desde ago 2026)

- **NO hace checkout.** Los jobs invocadores clonan antes con `actions/checkout@v5` + `fetch-depth: 0`. Si añades
  checkout a la composite, reintroducirás el doble checkout (ver Caso 2, sección 3).

### Usado por

6 jobs de `ci.yml` como **segundo step** (tras el checkout): `test-unit-client`, `test-unit-server`, `test-integration`,
`test-smoke`, `build`, `e2e`.

### Cuándo editar

- Añadir un **nuevo paso de setup que TODOS los 6 jobs necesiten** (ej: instalar Playwright globalmente, setear env vars
  compartidas, configurar git credentials)

### Cuándo NO editar

- Setup **específico de un job** (ej: `e2e` necesita cache de Playwright browsers → eso va en `ci.yml` job `e2e`, no en
  la composite)
- Cambios que solo afectan a `security.yml`, `deploy.yml`, `preview.yml` (no usan esta composite)

> ⚠️ Cualquier cambio aquí **propaga a 6 jobs simultáneamente**. Testear con `act` local o un PR de prueba antes de
> mergear a `main`.

---

## 12. Mantenimiento de caching

### Caches actuales

| Cache                   | Definido en                                                                                   | Key                                                                 | Invalida correctamente            |
| ----------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------- |
| **npm (node_modules)**  | `actions/setup-node@v5` en security.yml, setup-monorepo, release.yml, deploy.yml, preview.yml | `cache-dependency-path: package-lock.json`                          | ✅ Sí (hash de package-lock.json) |
| **Vitest**              | `.github/actions/setup-monorepo/action.yml` (actions/cache@v5)                                | `vitest-${{ runner.os }}-${{ hashFiles('package-lock.json') }}`     | ✅ Sí                             |
| **Playwright browsers** | `ci.yml` job `e2e` (actions/cache@v5)                                                         | `playwright-${{ runner.os }}-${{ hashFiles('package-lock.json') }}` | ✅ Sí                             |

### ⚠️ Known Gap (histórico) — `ci-enterprise.yml` cache miss garantizado

> Desde la retirada del workflow este gap **ya no es accionable**; se conserva como ejemplo de cache miss por
> `cache-dependency-path` ajeno al repo. Ver `docs/CONTEXT-CICD.md` §5.9.
>
> `ci-enterprise.yml` (job `install`) usa:
>
> ```yaml
> cache-dependency-path: |
>   package-lock.json
>   frontend/package-lock.json
>   backend/package-lock.json
> ```
>
> **Esos paths `frontend/` y `backend/` NO EXISTEN en este monorepo** (usamos `apps/client`, `apps/server`). Resultado:
> **cache miss en cada run**. Documentado como gap **A3** en `CONTEXT-CICD.md`. No arreglar (workflow no aplica a este
> repo), pero mantener la nota para no copiar el patrón.

---

## 13. Mantenimiento de security workflows

### `security.yml` — 5 jobs

| Job                 | Herramienta                                                                                       | Qué escanea                                                 | Estado                                                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `dependency-scan`   | Trivy (`aquasecurity/trivy-action@0.36.0`)                                                        | Filesystem, severidad CRITICAL/HIGH                         | ✅ Activo (fail-closed: `exit-code: '1'`, `ignore-unfixed: true`, SARIF upload via `codeql-action/upload-sarif@v4` con `if: always()`) |
| `sast`              | CodeQL (`github/codeql-action/init@v4` + `analyze@v4`)                                            | JavaScript + Actions SAST (`languages: javascript,actions`) | ✅ Activo (autobuild comentado → `npm ci` manual)                                                                                      |
| `secrets`           | Gitleaks OSS (`docker://zricethezav/gitleaks:v8.22.1`) + licensed (`gitleaks/gitleaks-action@v3`) | PR diff + full repo (si licencia)                           | ⚠️ Ver nota abajo                                                                                                                      |
| `sbom`              | `anchore/sbom-action@v0.24.0`                                                                     | CycloneDX JSON → artifact 365 días                          | ✅ Activo                                                                                                                              |
| `dependency-review` | `actions/dependency-review-action@v5`                                                             | PR dependency diff, vuln + license check                    | ✅ Activo                                                                                                                              |

### ⚠️ Known Gap — `GIT_LEAKS` secret no configurado

> En `security.yml` líneas 80-87, el job `secrets` tiene dos steps:
>
> 1. Gitleaks OSS (siempre corre, diff scan)
> 2. Gitleaks licensed (`gitleaks/gitleaks-action@v3`) — **solo si `${{ secrets.GIT_LEAKS }} != ''`**
> 3. Warning step — **si secret vacío, imprime `::warning::` y continua**
>
> **Comportamiento actual:** Si `GIT_LEAKS` no está en Settings → Secrets, el licensed scan se salta silenciosamente con
> warning. **No falla el job**, pero pierdes la detección avanzada. Verificar/rotar este secret trimestralmente.

### `scheduled-security.yml` y `security-digest.yml`

- **`scheduled-security.yml`**: Cron Mon 03:00 UTC. Gitleaks full history (`--all`) → JSON + SARIF → upload artifact +
  Security tab (fail-closed: `continue-on-error` removido, `if: always()` en uploads).
- **`security-digest.yml`**: Mismo cron. SBOM (`anchore/sbom-action@v0.24.0`) + OSV Scanner
  (`google/osv-scanner-action@v2.5.0`) → genera digest markdown → opcional comment en PR (input `pull_request_number`).
  OSV report upload con `if: always()`.

> 🔍 **TODO:** Inspeccionar ambos durante la próxima ventana de mantenimiento trimestral para confirmar que los cron
> schedules se ejecutan y los artifacts se generan correctamente. No han sido auditados en profundidad desde su
> creación.

### CodeQL autobuild comentado

El step `github/codeql-action/autobuild@v4` está comentado en `security.yml` (línea 54-55). El análisis corre tras
`npm ci` manual. **Mantener así** — el autobuild a veces falla en monorepos con workspaces; el `npm ci` explícito es más
fiable.

---

## 14. Mantenimiento de CD/Deploy workflows

### `deploy.yml` — Pipeline completo (Fase 1 + Fase 2)

| Job                         | Fase        | Gating                                                                  | Qué hace                                                                                             |
| --------------------------- | ----------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `docker-build`              | 1 (sin AWS) | Siempre                                                                 | Build imagen Docker → valida boot contra Floci + Postgres efímera → smoke tests                      |
| `ecr-push`                  | 2 (con AWS) | `vars.AWS_ROLE_ARN != ''`                                               | OIDC → ECR login → push imagen taggeada por SHA + latest                                             |
| `deploy-staging`            | 2           | `vars.AWS_ROLE_ARN != ''` + `environment: staging`                      | ECS Fargate task def register → force-new-deployment + circuit breaker → health check → remote smoke |
| `deploy-production`         | 2           | `vars.AWS_ROLE_ARN != ''` + `environment: production` (manual approval) | Idem staging pero cluster prod, CPU/memory mayores, health check 5 min                               |
| `ecr-push-skipped`          | —           | `vars.AWS_ROLE_ARN == ''`                                               | `::notice::` visible en UI — Fase 1 learning path                                                    |
| `deploy-staging-skipped`    | —           | `vars.AWS_ROLE_ARN == ''`                                               | `::notice::` — ECS staging no provisto                                                               |
| `deploy-production-skipped` | —           | `vars.AWS_ROLE_ARN == ''`                                               | `::notice::` — ECS prod no provisto                                                                  |

### `preview.yml` — Preview environments en PR

- Disparador: `pull_request` (opened, reopened, synchronize) + `workflow_dispatch`
- Servicios: `floci/floci:1.5.31` (puerto 4566) + `postgres:16-alpine`
- Build imagen Docker del server → Prisma migrate → start container → health check → smoke tests contra Floci (AWS emulator)
- Captura URL de preview Vercel via commit status API
- Publica/actualiza comentario en PR con marker `<!-- preview-environments -->` combinando Vercel URL + backend status

### Maintenance gates (imágenes base)

| Imagen        | Usada en                                   | Versión actual | Política                                                     |
| ------------- | ------------------------------------------ | -------------- | ------------------------------------------------------------ |
| `floci/floci` | `deploy.yml` (docker-build), `preview.yml` | `1.5.31`       | Bumpear cuando Floci publique release (ver GitHub releases)  |
| `postgres`    | `ci.yml`, `deploy.yml`, `preview.yml`      | `16-alpine`    | Ver sección 10 (patch bumps OK, major solo con Prisma check) |

### Secrets inventory (requeridos para Fase 2)

| Secret / Variable                              | Usado en                                   | Descripción                                                                                                                                                                   |
| ---------------------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vars.AWS_ROLE_ARN`                            | `deploy.yml` (ecr-push, deploy-\*)         | OIDC role ARN para asumir en AWS (gate principal)                                                                                                                             |
| `vars.AWS_ACCOUNT_ID`                          | `deploy.yml` (ecr-push, task defs)         | Account ID para ECR URI                                                                                                                                                       |
| `secrets.STAGING_TASK_EXECUTION_ROLE_ARN`      | `deploy.yml` (deploy-staging)              | ECS task execution role                                                                                                                                                       |
| `secrets.STAGING_TASK_ROLE_ARN`                | `deploy.yml` (deploy-staging)              | ECS task role                                                                                                                                                                 |
| `secrets.STAGING_DATABASE_URL_SECRET_ARN`      | `deploy.yml` (deploy-staging)              | Secrets Manager ARN para DB URL                                                                                                                                               |
| `secrets.STAGING_JWT_SECRET_SECRET_ARN`        | `deploy.yml` (deploy-staging)              | ARN con la SECRETKEY real (env var inyectado: `SECRETKEY` — el ARN conserva el nombre legacy `JWT_SECRET` pero el código lee `SECRETKEY`/`REFRESHSECRETKEY`, NO `JWT_SECRET`) |
| `secrets.STAGING_REFRESH_SECRETKEY_SECRET_ARN` | `deploy.yml` (deploy-staging)              | ARN NUEVO (2026-08-10) con la REFRESHSECRETKEY real                                                                                                                           |
| `secrets.STAGING_AWS_REGION_SECRET_ARN`        | `deploy.yml` (deploy-staging)              | AWS region secret                                                                                                                                                             |
| `secrets.STAGING_URL`                          | `deploy.yml` (deploy-staging health/smoke) | URL pública de staging                                                                                                                                                        |
| `secrets.PROD_*` (equivalentes)                | `deploy.yml` (deploy-production)           | Versiones production de lo anterior                                                                                                                                           |
| `secrets.GITHUB_TOKEN`                         | `preview.yml` (Vercel status, PR comments) | Auto-provisto por GitHub                                                                                                                                                      |
| `secrets.GIT_LEAKS`                            | `security.yml` (secrets job)               | Licencia Gitleaks Pro (opcional)                                                                                                                                              |

> 📝 **Diseño Fase 1:** Cuando `AWS_ROLE_ARN` está vacío (estado actual), los jobs de Fase 2 se saltan con `::notice::`
> annotations visibles en la UI de Actions (líneas 420-462 de `deploy.yml`). **Es intencional** para el learning path
> sin AWS. No "arreglar" hasta que se provea infra AWS.

---

## 15. Mantenimiento de concurrency groups

| Workflow                               | Concurrency group                                                      | cancel-in-progress | Notas                                                       |
| -------------------------------------- | ---------------------------------------------------------------------- | ------------------ | ----------------------------------------------------------- |
| `ci.yml`                               | `pr-${{ github.event.pull_request.number }}`                           | `true`             | Cancela runs previos del mismo PR al pushear nuevos commits |
| `deploy.yml` (job `docker-build`)      | `deploy-staging`                                                       | `false`            | **No cancelar** build en curso                              |
| `deploy.yml` (job `ecr-push`)          | `deploy-staging`                                                       | `false`            | Mismo grupo que docker-build (secuencial)                   |
| `deploy.yml` (job `deploy-staging`)    | `deploy-staging`                                                       | `false`            | No interrumpir deploy mid-flight                            |
| `deploy.yml` (job `deploy-production`) | `deploy-production`                                                    | `false`            | Manual approval + no cancel                                 |
| `preview.yml`                          | `preview-${{ github.event.pull_request.number }}` (o `preview-manual`) | `true`             | Cancela preview anterior del mismo PR                       |

> ⚠️ **Gotcha:** Si dos PRs distintos **comparten accidentalmente el mismo group name** (ej: bug en la expresión), **uno
> cancela al otro**. Verificar que las expresiones generan grupos únicos por PR. `deploy-staging` y `deploy-production`
> son fijos a propósito (solo un deploy a la vez por entorno).

---

## 16. Mantenimiento de permissions

Principio: **mínimo privilegio**. Ningún workflow usa `permissions: write-all`. Cada workflow declara solo los scopes
que necesita.

| Workflow                                        | contents | pull-requests | checks  | security-events | id-token | actions | issues  |
| ----------------------------------------------- | -------- | ------------- | ------- | --------------- | -------- | ------- | ------- |
| `ci.yml`                                        | `read`   | `write`       | `write` | —               | —        | —       | —       |
| `security.yml`                                  | `read`   | —             | —       | `write`         | —        | —       | —       |
| `security.yml` (job `sbom`)                     | `read`   | —             | —       | —               | —        | —       | —       |
| `security.yml` (job `dependency-review`)        | `read`   | `write`       | —       | —               | —        | —       | —       |
| `release.yml`                                   | `write`  | `write`       | —       | —               | —        | —       | —       |
| `deploy.yml` (root)                             | `read`   | —             | —       | —               | —        | —       | —       |
| `deploy.yml` (job `ecr-push`)                   | `read`   | —             | —       | —               | `write`  | —       | —       |
| `deploy.yml` (job `deploy-staging`)             | `read`   | —             | —       | —               | `write`  | —       | —       |
| `deploy.yml` (job `deploy-production`)          | `read`   | —             | —       | —               | `write`  | —       | —       |
| `preview.yml`                                   | `read`   | `write`       | —       | —               | —        | —       | —       |
| `scheduled-security.yml`                        | `read`   | —             | —       | `write`         | —        | —       | `write` |
| `scheduled-security.yml` (job `notify-failure`) | `read`   | —             | —       | —               | —        | —       | `write` |
| `security-digest.yml`                           | `read`   | `write`\*     | —       | —               | —        | `read`  | —       |
| `security-digest.yml` (job `notify-failure`)    | `read`   | —             | —       | —               | —        | —       | `write` |

- `security-digest.yml` job `digest` usa `pull-requests: write` solo cuando se pasa input `pull_request_number` (comment
  en PR).
- Cron jobs `scheduled-security.yml` y `security-digest.yml` tienen job `notify-failure` con `issues: write` para crear
  issues en fallo.

> 📌 **Patrón observado:** `id-token: write` **solo** en jobs que usan OIDC AWS
> (`aws-actions/configure-aws-credentials@v6`). `security-events: write` **solo** en jobs SAST/SCA que suben SARIF.
> `issues: write` **solo** en jobs `notify-failure` de cron. No conceder permisos "por si acaso".

---

## 17. Checklist de mantenimiento trimestral

1. **Auditar versiones de third-party actions** — Revisar PRs de Dependabot (`github-actions` ecosystem) o correr `gh api repos/:owner/:repo/actions/workflows --paginate | jq -r '.workflows[].path' | xargs -I{} gh api repos/:owner/:repo/contents/{} | jq -r '.content' | base64 -d | grep 'uses:'` para inventario manual. <!-- markdownlint-disable-line MD013 -->
2. **Verificar `.nvmrc` vs último Node LTS security release** — `node --version` local vs `.nvmrc` vs [Node.js release schedule](https://nodejs.org/en/about/releases/).
3. **Revisar `package.json` engines.node floors** — Confirmar que `>=20.0.0` sigue siendo correcto (no igualar a
   `.nvmrc` exacto).
4. **Confirmar que `fetch-depth: 0` sigue siendo necesario** — Revisar si `dorny/test-reporter` u otras tools cambiaron
   comportamiento (ej: v4 ya no necesita historial).
5. **Correr `act` localmente con un PR de prueba** — `act -j zombie-workflow-guard -W .github/workflows/ci.yml` (ver
   Apéndice A) para validar cambios sin gastar minutos de GitHub. (Nota: `quality.yml` ya no existe desde la
   consolidación; los checks quality son jobs `if: false` inline en `ci.yml`.)
6. **Inspeccionar `.github/dependabot.yml`** — Verificar que los tres ecosistemas (`npm`, `github-actions`, `docker`)
   siguen configurados y los schedules corren.
7. **Correr `gh run list --limit 50`** — Detectar runs fallidos recurrentes, jobs que flaky, workflows que no se disparan.
8. **Inspeccionar `scheduled-security.yml` y `security-digest.yml`** — Verificar cron schedules (Mon 03:00 UTC),
   artifacts generados, SARIF subidos a Security tab.
9. **Bumpear imágenes Docker si hay releases** — `postgres:16-alpine` (patch), `floci/floci` (ver GitHub releases).
10. **Revisar secrets rotation** — `AWS_ROLE_ARN`, `GIT_LEAKS`, `STAGING_*`, `PROD_*` — rotar si política de empresa lo
    exige (ej: cada 90 días).
11. **Documentar nuevos ajustes en esta guía** — Añadir un nuevo "Caso" en **Sección 3** con el mismo formato (Síntoma,
    Causa, Fix, Propagación, Lección).

---

## 18. Lecciones aprendidas y anti-patrones

- **Editar `.nvmrc` es suficiente; NUNCA editar `node-version:` workflow por workflow** — Un archivo, un commit,
  propagación atómica a 10 consumidores.
- **`package.json` engines son floors, no pins — NUNCA igualarlos a `.nvmrc` exacto** — `>=20.0.0` permite flexibilidad
  local; CI fija la versión real via `.nvmrc`.
- **`fetch-depth: 0` es opt-in: SIEMPRE que un step use `git log`, `git ls-files`, o un reporter tool como
  `dorny/test-reporter`** — No lo pongas "por si acaso"; gasta CI time.
- **Pre-commit hooks pueden superar 120s en bash — esperar 600s antes de asumir failure** — Timeout falso positivo
  observado en commits `cf5e1bb` y `32d35a8`.
- **Silent exit de subagentes NO significa que la edición falló — verificar archivo directamente con `read`** — El
  agente puede haber completado la herramienta `write`/`edit` sin emitir mensaje final.
- **Un commit por fix atómico — NUNCA combinar version bump + workflow change en el mismo commit** — `cf5e1bb` (solo
  `.nvmrc`), `32d35a8` (solo `fetch-depth: 0`). Mezclar oculta causalidad en `git log`.
- **Workflows zombie eliminados (`pr-validation.yml`, `lint.yml`, `formatter.yml`): Borrados en agosto 2026 (change
  `ci-cleanup-enterprise`)** — Eran código muerto re-introducido por merge; ahora eliminados con regression guard en
  `ci.yml` que falla si reaparecen. No agregar fixes a código muerto; borrarlo.
- **Typos en cache keys (`cache-dependecy-path`, `cache-depency-path` en `lint.yml`/`formatter.yml`) no rompen pero
  degradan performance** — Corregir en próximo PR que toque esos archivos.
- **`ci-enterprise.yml` referenciaba paths inexistentes (`frontend/`, `backend/`) — no copiar sus patrones** — Gap A3
  documentado; el workflow ya **no existe** (retirado), así que el riesgo es copiar ese patrón desde la guía, no
  ejecutarlo.
- **`GIT_LEAKS` secret unset → licensed Gitleaks se salta con warning, no error** — Verificar trimestralmente que el
  secret existe y es válido; si no, al menos saber que solo corre OSS scan.
- **SHA pinning evaluado y RECHAZADO (ago 2026) — se mantienen tags versionados con Dependabot** — Decisión consciente:
  coste de mantenimiento > beneficio para este repo. Documentado en Sección 7.

---

## 19. Apéndice A — Comandos útiles de mantenimiento

```bash
# Ver últimos 50 runs con status, conclusion, nombre, rama
gh run list --limit 50 --json status,conclusion,name,headBranch

# Ver permisos de Actions a nivel repo
gh api repos/:owner/:repo/actions/permissions

# Verificar archivos tracked bajo .github/
git ls-files .github/

# Runner local act (requiere Docker) — testear un job de ci.yml sin push
act -j zombie-workflow-guard -W .github/workflows/ci.yml

# Sanity check Node version local vs .nvmrc
cat .nvmrc && node --version

# Inventario de workflows
gh workflow list

# Auditoría de secrets (nombres, no valores)
gh secret list

# Ver runs de un workflow específico
gh run list --workflow=ci.yml --limit 20

# Re-run fallido
gh run rerun <run-id>

# Ver logs de un job
gh run view <run-id> --log
```

---

## 20. Referencias

- **CONTEXT-CICD.md** — **FUENTE CENTRAL de la verdad operativa de CI/CD** (auto-cargado cada sesión). Estado de
  implementación, archivos verificados con `gh api`, reglas de oro para nuevos changes. **Leer antes de
  crear/implementar cualquier change de CI/CD.**
- [Estado actual de CI/CD](CONTEXT-CICD.md) — Documento base de auditoría (histórico, mantener como referencia)
- [Plan de implementación CI/CD](CONTEXT-CICD.md) — Roadmap de sprints (histórico, mantener como referencia)
- [Arquitectura de testing](../../quality/testing-architecture.md) — Pirámide unit/integration/E2E
- [AWS CD Learning Path](../../ci-cd/aws-cd-learning-path.md) — Fases Floci → ECS
- [AWS Learning with Floci](../../ci-cd/aws-learning-with-floci.md) — Emulador local y setup dev
- [GitHub Actions Documentation](https://docs.github.com/en/actions)
- [dorny/test-reporter issue #67](https://github.com/dorny/test-reporter/issues/67) — fetch-depth context
- [actions/checkout fetch-depth docs](https://github.com/actions/checkout#fetch-depth)
- [Conventional Commits](https://www.conventionalcommits.org/)
- [Husky Documentation](https://typicode.github.io/husky/)
- [Gitleaks Documentation](https://github.com/gitleaks/gitleaks)
- [Changesets Documentation](https://github.com/changesets/changesets)

---
