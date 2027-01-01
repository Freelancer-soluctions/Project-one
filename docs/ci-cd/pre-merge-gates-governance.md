# Pre-merge gates: cómo implementamos governance distribuida en nuestro pipeline

> Artículo técnico basado en la implementación real de governance pre-build/pre-merge de project-one:
> `.github/workflows/ci.yml` (1049 líneas), ruleset `21227644`, hooks de Husky (`.husky/`), configs locales
> (`.gitleaks.toml`, `.semgrep/`, `commitlint.config.js`, `scripts/hooks/`) y su contraste con la propuesta enterprise
> de `docs/ci-cd/ci-cd-pipeline-empresarial.md` §23.3 (STAGE 2 PRE-BUILD — VALIDATE) y el `Governance Lifecycle` de 7
> pasos.
>
> **Nota de trazabilidad:** todo lo afirmado aquí fue verificado contra el árbol de trabajo en la rama
> `ci/governance-gates` (HEAD `3b54db7`). Cuando algo está diseñado pero aún no activo, se dice explícitamente. No
> asumimos nada.
>
> ⚠️ **NOTA DE ACTUALIZACIÓN (2026-10-20, change `pr-metadata-workflow`):** el job `pr-title-lint` (check
> `PR Title Lint`) ya **NO vive en `ci.yml`** — emigró a `.github/workflows/pr-metadata.yml` junto al nuevo gate
> `Governance: PR Body Lint` (PR body policy). Las referencias de este artículo a `ci.yml:pr-title-lint` describen el
> estado **previo** al cambio (HEAD `3b54db7`). Estado real: [`CONTEXT-CICD.md`](../CONTEXT-CICD.md) §3.3/§9.3.3-9.3.4.

---

## 1. El problema: la governance como idea de último momento

Cuando un pipeline crece por capas (build → test → deploy), la governance suele llegar al final: un ruleset aquí, un
hook allá, un check manual más allá. El resultado es una colección de controles aislados que **no forman un sistema**:
cada uno valida una cosa distinta, en un momento distinto, con criterios que nadie documentó como conjunto.

Nosotros llegamos a ese punto en project-one. Teníamos firma de commits, Conventional Commits, DCO y validación de
título de PR — pero cada pieza vivía en un workflow, un hook o una config distinta, y no existía una visión única de
_qué se valida antes de que el código pueda entrar a `main`_.

Este artículo documenta la decisión que tomamos: **reorganizar la governance pre-merge como una capa distribuida de 4
checks requeridos**, soportada por una capa local (hooks) y complementada por gates no-bloqueantes, y contrastarla con
la propuesta enterprise de nuestra documentación de referencia (§23.3).

---

## 2. Terminología: por qué decimos "pre-merge gates"

Antes de diseñar, investigamos la nomenclatura de la industria. No existe un término único consolidado; cada plataforma
nombra el mismo concepto con su vocabulario:

| Fuente                       | Término                                                                   | Alcance                                                   |
| ---------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------- |
| Universal (literatura CI/CD) | **Pre-merge gates**                                                       | Umbrella: cualquier validación previa al merge            |
| Google SRE                   | **Pre-submit checks**                                                     | Validaciones que corren antes del submit/merge            |
| GitHub                       | **Required status checks** + branch protection / rulesets                 | Checks que el ruleset exige en verde para habilitar merge |
| GitLab                       | **Merge request pipeline**                                                | Pipelines atadas al lifecycle del MR (no solo al commit)  |
| AWS CodePipeline             | **Stage-level conditions**                                                | Gates de aprobación y condiciones entre stages            |
| IBM / Gartner                | **Pipeline gates / quality gates**                                        | Puntos de entrada controlada entre fases                  |
| Complementarios              | **Policy-as-code**, **shift-left governance**, **governance transversal** | Formas de _hacer cumplir_ y de _posicionar_ los gates     |

**Por qué elegimos "pre-merge gates":** es el término más inclusivo (qualquier validación previa al merge) y el que
mejor encaja con la metáfora física — una compuerta que solo abre cuando las condiciones se cumplen, con mecanismos de
fallo explícitos. Los demás términos describen _dónde_ o _cómo corren_ los gates; este describe _qué son_.

---

## 3. La arquitectura: governance distribuida en 4 capas

La governance no vive en un solo lugar. La distribuimos en 4 capas, cada una con un costo distinto y un punto de
ejecución distinto. Esta distribución es la pieza clave del diseño: **cada validación corre en la capa más barata que
pueda detectar su fallo**.

```mermaid
flowchart LR
    subgraph L1[L1 - Pre-commit · en el dev]
        A1[lint-staged: prettier + eslint]
        A2[SAST Semgrep staged]
        A3[Gitleaks secret scan staged]
        A4[commit-msg: commitlint]
    end

    subgraph L2[L2 - Pre-push · en el dev]
        B1[Tests scoped: vitest --changed origin/main]
    end

    subgraph L2_5[L2.5 - PR title · en el dev]
        C1[pr-title-check.js antes de gh pr create]
    end

    subgraph L3[L3 - CI · GitHub · pull_request a main]
        D1[verify-signatures - firma verificada]
        D2[commit-lint - Conventional Commits]
        D3[pr-title-lint - titulo del PR]
        D4[dco - Signed-off-by]
        D5[dependency-review - supply chain]
        D6[zombie-workflow-guard - anti-regresion]
        D7[repo-discovery - path scoping]
    end

    L1 --> L2 --> L2_5 --> L3
```

| Capa     | Punto de ejecución                     | Costo                         | Qué valida                                                                    | Bloqueo                     |
| -------- | -------------------------------------- | ----------------------------- | ----------------------------------------------------------------------------- | --------------------------- |
| **L1**   | Hook `pre-commit` + `commit-msg`       | Muy bajo (segundos, local)    | Formato, lint, SAST staged, secretos staged, mensaje de commit                | Sí (local)                  |
| **L2**   | Hook `pre-push`                        | Bajo-medio (regresión scoped) | Tests scoped de los workspaces cambiados (`vitest run --changed origin/main`) | Sí (local)                  |
| **L2.5** | Script npm `pr:create`                 | Muy bajo                      | Título del PR antes de abrirlo                                                | Warn (wrapper, no hook)     |
| **L3**   | GitHub Actions, `pull_request -> main` | Alto (minutos, remoto)        | Firma, mensajes, título, DCO, dependencias, anti-regresión                    | Sí (ruleset, no-bypassable) |

**Por qué importa la distribución:** si todo estuviera en CI (capa L3), un fallo trivial de formato costaría 2-5 minutos
de feedback loop y bloquearía el merge de todo un equipo. Si todo estuviera en L1, el ciclo de commit sería lentísimo y
la gente buscaría bypases. La regla que aplicamos: _valida lo más temprano posible, con la cobertura mínima suficiente,
y deja la red de seguridad infalible (ruleset) al final_.

---

## 4. Catálogo detallado de validaciones y herramientas

Esta es la sección central del artículo. Para **cada validación** explicamos: qué herramienta usamos y qué es, qué
valida exactamente, por qué existe (qué riesgo mitiga y qué pasaría sin ella), su importancia, un ejemplo concreto, y
dónde está implementada.

---

### 4.1 Firma de commits verificada — job `verify-signatures`

**Capa:** L1 (firma local) + L3 (verificación CI) · **Check requerido:** `Verify Commit Signatures`

#### Qué es y qué herramienta usamos

GitHub firma commits con claves SSH/PGP/GPG y expone el resultado de verificación en su REST API bajo
`.commit.verification.verified`. Nosotros firmamos localmente con una **clave SSH ed25519 dedicada** (`git commit -S`)
por dos razones: es la cadena de confianza de nuestra infra (misma infraestructura que `git push`), y ed25519 es el
algoritmo moderno recomendado (curva elíptica de 256 bits, firma y verificación rápidas, sin los problemas de tamaño de
claves RSA).

El job `verify-signatures` del CI **no verifica que el commit esté firmado** (eso ya lo garantiza el ruleset con
`required_signatures`); verifica que **GitHub haya verificado la firma** — que la clave es legítima y el commit no fue
alterado después de firmar.

#### Qué valida exactamente

Para cada commit **nuevo** del PR (no los históricos de main), consulta la REST API y exige:

```text
.commit.verification.verified == true
```

Escalamos el consumo de API con el endpoint `compare/base.sha...head.sha` (máx. 250 commits por llamada) en lugar de
paginar `GET /pulls/{n}/commits` — así evaluamos **solo** el rango de commits que el PR añade sobre su base, sin tocar
la historia de `main`.

#### Por qué existe / qué riesgo mitiga

- **Cadena de suministro:** un commit firmado por la clave correcta prueba que el autor tenía acceso a la clave privada;
  un commit no verificado puede ser inyectado por un tercero, un token comprometido o un actor automático sin identidad.
- **Auditabilidad:** si `main` debe ser reproducible y auditable, cada commit en su historial debe tener autoría
  verificable. Sin este gate, el merge de un commit con firma rota o sin firma _por accidente_ era posible (un squash
  imperfecto, un coauthor mal configurado, un bot).
- **Guardian del historial:** combinado con `required_linear_history`, impide que el historial lineal de `main` se
  contamine con commits sin identidad verificable.

#### Importancia

Es el check de **mayor severidad** del lote: si este falla, no hay discusión posible — el commit no tiene autoría
verificable y no debe entrar. Por eso es el primero de los 4 requeridos y tiene `continue-on-error: false` (eliminado
explícitamente con el comentario _"signature verification failures must propagate to ruleset 21227644"_).

#### Problema real que resolvimos: retraso de propagación de GitHub

Detectamos un **falso negativo**: tras un push, GitHub tarda ~30 segundos en marcar un commit como `verified` (búsqueda
con `jq` sobre `.commit.verification`). Si el job evaluaba un SHA en ese instante, lo marcaba como no verificado y
bloqueaba un PR legítimo (bug ref: run `32661559666`, SHAs `4d1953c7/890cdc2a/110292707b/7ec00546`).

Solución de tres partes, hoy en el código (líneas 166-215 de `ci.yml`):

```bash
# 1) Tolerancia: dar tiempo a la propagación (~30s post-push)
sleep 30

# 2) Anti-stale retry: cada SHA no verificado se re-chequea individualmente
#    (máx. 5 reintentos por run)
for SHA in $FAILED_SHAS; do
  INDIVIDUAL=$(curl -s ... "https://api.github.com/repos/${{ github.repository }}/commits/$SHA")
  # Null tolerance: si '.verification' no existe, tratar como false (no crashear)
  VERIFIED=$(echo "$INDIVIDUAL" | jq -r '.commit.verification.verified // .verification.verified // false')
  ...
done

# 3) Grandfathering: commits con fecha anterior al rollout
#    (repo variable vars.SIGNING_ROLLOUT_DATE, fallback inline "2026-08-01")
#    se exoneran para no exigir firma retroactiva
if [[ -n "$AUTHOR_DATE" && "$AUTHOR_DATE" < "$ROLLOUT_DATE" ]]; then
  echo "SKIP (grandfathered via anti-stale, $AUTHOR_DATE): $SHA"
fi
```

#### Dónde está implementada

- Local: hook `.husky/prepare-commit-msg` (auto-signoff) + convención `git commit -S -s` (firma + signoff) obligatoria
  (ver §4.3).
- CI: job `verify-signatures` en `.github/workflows/ci.yml` (check name exacto: **Verify Commit Signatures**).
- Ruleset `21227644` → regla `required_signatures` + status check requerido (¡renombrar el nombre del job rompe el
  binding del ruleset!).
- El job forma parte de `ci-complete.needs` (ci.yml L796) — el agregador solo reporta cuando `CI_MINIMAL != 'true'`.

---

### 4.2 Conventional Commits — job `commit-lint`

**Capa:** L1 (hook `commit-msg`) + L3 · **Check requerido:** `Commit Lint (Conventional Commits)`

#### Qué herramienta usamos y qué es

**[commitlint](https://commitlint.js.org)** con la config `@commitlint/config-conventional`. Nuestra config completa es:

```js
// commitlint.config.js
const config = {
  extends: ['@commitlint/config-conventional'],
};

export default config;
```

Conventional Commits es el estándar que define mensajes con estructura `type(scope): description`:

```text
feat(server): add refresh token rotation
fix(client): correct pagination offset under load
docs(readme): document local dev setup
ci(github): enable PR governance gates
ops(infra): rotate staging database credentials
```

#### Qué valida

En CI (job `commit-lint`):

```bash
npx commitlint --from $BASE_SHA --to $HEAD_SHA --verbose
```

con un **guard anti-vacío** que falla si el rango `base..head` contiene 0 commits (así un PR sin commits no pasa el
check por silencio). En `merge_group` usa `commitlint --last` para validar el título del squash. En local, el hook
`commit-msg` corre lo mismo sobre el mensaje que se está escribiendo:

```bash
npx --no -- commitlint --edit "$1"
```

#### Por qué existe / qué riesgo mitiga

- **Historial legible y machine-readable:** `git log --oneline` deja de ser ruido y pasa a ser un changelog: cada commit
  dice qué cambió y (con scope) dónde.
- **Release automático:** Changesets y semantic-release derivan versiones (major/minor/patch) de los tipos — sin
  Conventional Commits, el bump es manual y propenso a error.
- **Navegación y blame:** un `git bisect` sobre `fix(...)` vs `feat(...)` es directo; un mensaje libre
  (`"update stuff"`) no permite filtrar.
- **Gate de calidad cultural:** fuerza a cada persona a pensar _qué_ cambia antes de commitear.

#### Importancia

Es el check **más barato de satisfacer** y el que más frecuencia de violación tiene (la gente escribe "cambios varios").
Por eso corre dos veces: una en L1 (feedback en segundos, en el mismo editor) y otra en L3 (red de seguridad
obligatoria). El mensaje es claro: _el historial de main es un artefacto de software, no un registro de intenciones_.

#### Ejemplo de fallo y mensaje

```bash
$ git commit -m "fix login bug"
⧗   input: fix login bug
✖   subject may not be empty [subject-empty]
✖   type may not be empty [type-empty]

✖   found 2 problems, 1 warning
ⓘ   Get help: https://github.com/conventional-changelog/commitlint/#what-is-commitlint
```

El commit correcto sería `fix(auth): correct login validation for empty credentials`.

#### Dónde está implementada

- Local: `.husky/commit-msg` → `commitlint --edit "$1"`, config `commitlint.config.js` (trackeada).
- CI: job `commit-lint` en `ci.yml` (name exacto: **Commit Lint (Conventional Commits)**), requerido por ruleset.

---

### 4.3 Developer Certificate of Origin (DCO) — job `dco`

**Capa:** L1 (auto-signoff + commit-msg) + L3 · **Check requerido:** `DCO`

#### Qué es

El DCO es un certificado legal ligero (creado por el kernel de Linux) que declara: _"el autor certifica que escribió
este código o tiene derecho a enviarlo bajo la licencia del proyecto"_. Se materializa como un trailer en el mensaje del
commit:

```text
feat(auth): add refresh token rotation

Signed-off-by: Ana García <ana.garcia@example.com>
```

#### Qué herramientas usamos

- **GitHub Action `KineticCafe/actions-dco@v3.2.0`** en CI — valida que cada commit del PR tenga su trailer `Signed-off-by`.
- **Hook `.husky/prepare-commit-msg`** — añade el trailer automáticamente a cada commit nuevo (`-s` explícito sigue
  siendo la convención).
- **Convención del equipo**: `git commit -S -s` es la forma canónica (firma + sign-off) en los flujos de commit asistidos.

#### Qué valida exactamente

```yaml
# ci.yml — job dco
- uses: KineticCafe/actions-dco@v3.2.0
  with:
    bot_policy: well-known # bots conocidos NO fallan
    bot_category: dependency-updaters # categoría Dependabot y similares
  continue-on-error: false # BLOQUEANTE desde 2026-08-31
```

**Bot policy:** los commits firmados por bots _well-known_ (como Dependabot) no fallan el check — de lo contrario, cada
update automático de dependencias rompería el pipeline. Los seres humanos sí deben firmar.

**Defensa local del trailer:** el hook `pre-push` **no** valida DCO — solo corre el fetch + guard y los tests scoped
(ver §4.8). La defensa local se apoya en el hook `.husky/prepare-commit-msg` — que añade el trailer automáticamente en
cada commit nuevo — y en la regla de flujo asistido (git-manager exige `git commit -S -s`; hoy en
`.opencode/command/commit-all.md`, agente git-manager retirado); el gate local único de validación es `commit-msg`. El
enforcement real del trailer es el check bloqueante de CI (L3).

> **Nota de auditoría:** CONTEXT-CICD §11.1 afirmaba un re-check de DCO en pre-push que el código no implementa (misma
> clase de discrepancia docs-código que el job SAST del §4.6). Este artículo refleja el código real.

#### Por qué existe / qué riesgo mitiga

- **Proveniencia legal:** sin él, cualquier commit podría alegar desconocimiento sobre el origen del código; con él,
  cada commit lleva una declaración explícita de que quien lo envió tenía derecho a enviarlo.
- **Auditoría de autoría:** el trailer permite rastrear _quién certificó_ cada línea, independientemente del autor del commit.
- **Cada merge conserva la cadena:** con squash merge que usa `COMMIT_MESSAGES`, los trailers de los commits del PR se
  conservan en el commit final.

#### Importancia

Es el gate que **más fricción cultural** generó al inicio (la gente olvidaba el `-s` en `--amend`, en squashes manuales,
en coautores), y por eso lo atacamos en dos capas: auto-signoff global + flujo asistido (L1), y check bloqueante en CI
(L3). Hoy la tasa de violación es ~0.

#### Dónde está implementada

- L1/L2: hook `prepare-commit-msg` (auto-signoff) + hook `commit-msg` (valida DCO antes de commitlint; único gate local)
  - regla `-S -s` (originada en git-manager, hoy en `.opencode/command/commit-all.md` — agente retirado).
- L3: job `dco` en `ci.yml` (name exacto: **DCO**), BLOQUEANTE.

---

### 4.4 Título del PR — job `pr-title-lint` + script local

**Capa:** L2.5 (local, wrapper npm) + L3 · **Check requerido:** `PR Title Lint`

#### Qué herramientas usamos

- **CI:** `amannn/action-semantic-pull-request@v6` — la action estándar del ecosistema GitHub para validar títulos de PR
  (misma familia de config que Vite, Electron, PostHog).
- **Local:** `scripts/hooks/pr-title-check.js` — nuestro validador espejo, invocado por `npm run pr:create` **antes** de
  ejecutar `gh pr create`.

#### Qué valida (los dos válidan lo mismo)

```js
// scripts/hooks/pr-title-check.js — espejo exacto del CI
const TYPES = [
  'feat',
  'fix',
  'docs',
  'style',
  'refactor',
  'perf',
  'test',
  'build',
  'ci',
  'chore',
  'revert',
  'ops',
];
const SUBJECT_PATTERN = /^(?![A-Z]).+$/; // el subject NO empieza con mayúscula
```

Y en CI, con la action:

```yaml
- uses: amannn/action-semantic-pull-request@v6
  with:
    types:
      [
        feat,
        fix,
        docs,
        style,
        refactor,
        perf,
        test,
        build,
        ci,
        chore,
        revert,
        ops,
      ]
    requireScope: false
    subjectPattern: '^(?![A-Z]).+$' # permite acrónimos internos tipo "AWS"
    ignoreLabels: ['bot', 'ignore-semantic-pull-request']
  continue-on-error: false # BLOQUEANTE desde 2026-08-31
```

> **Nota `ops`:** el tipo `ops` lo añadimos para cambios de operaciones/plataforma (secrets, rotación de credenciales,
> provisionamiento de infraestructura) que no son `ci` ni `chore`. Es el mismo patrón que usa Kubernetes.

#### Por qué existe / qué riesgo mitiga

- **El squash merge titula con `PR_TITLE`** (`squash_merge_commit_title=PR_TITLE`). Si el título no es un Conventional
  Commit válido, **cada merge generaría un commit que fallaría el check de commit-lint** del siguiente análisis. Validar
  el título es validar _el commit que el squash va a crear_.
- **Discusión y navegación:** un PR con título semántico (`feat(client): ...`) se filtra y se discute mejor que uno
  genérico (`Update files`).
- **Consistencia con el release:** el release automation lee el título del commit squash para el changelog.

#### Importancia

Es el único de los 4 checks que mira un artefacto que **aún no existe como commit** (el título del PR). Su fallo cuesta
segundos de arreglar y ahorra contaminar el historial — es el caso canónico de _shifting-left_: validar antes de que el
dato se materialice.

#### Ejemplo

```bash
# Mal: subject con mayúscula inicial o sin tipo
$ node scripts/hooks/pr-title-check.js "Fix login bug"
Invalid PR title: "Fix login bug"
   Reason: does not match Conventional Commits format "type(scope): description"
   Allowed types: feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert, ops
   Example: feat(server): add DCO check to commit-msg hook

# Bien
$ node scripts/hooks/pr-title-check.js "feat(auth): add refresh token rotation"
PR title is valid: "feat(auth): add refresh token rotation"
```

#### Dónde está implementada

- L2.5: `scripts/hooks/pr-title-check.js` + `scripts/hooks/pr-create.js` (wrapper de `gh pr create`).
- L3: job `pr-title-lint` en `.github/workflows/pr-metadata.yml` (name exacto: **PR Title Lint**), BLOQUEANTE
  (emigró de `ci.yml` en el change `pr-metadata-workflow`, 2026-10-20; el wrapper local es el espejo de esa config).

---

### 4.5 Formato y lint — `lint-staged` (prettier + eslint)

**Capa:** L1 (solo) · **No es check del ruleset** (vive en el dev)

#### Qué herramientas usamos y qué son

- **[lint-staged](https://github.com/lint-staged/lint-staged)** (raíz, `package.json`): corre comandos solo sobre los
  archivos **staged**, no sobre todo el repo — ahí está su valor: el feedback es inmediato y el costo es proporcional al
  cambio.
- **[prettier](https://prettier.io)** (`.prettierrc.yaml` + `.prettierignore`): formateador opinado (printWidth 80,
  singleQuote, semi, eol lf).
- **[eslint](https://eslint.org)** (`eslint.config.js`): lint de JS/JSX.

#### Qué valida

```jsonc
// package.json — lint-staged
"lint-staged": {
  "*.{js,jsx,ts,tsx,cjs,mjs,json,jsonc,md}": ["prettier --write"],
  "*.{js,jsx,cjs,mjs}": ["eslint --fix --max-warnings 0"]
}
```

```bash
# .husky/pre-commit — primer paso, antes de SAST/secrets
lint-staged   # si falla o modifica archivos -> exit 1 (bloquea el commit)
```

#### Por qué existe / qué riesgo mitiga

- **Ruido de diff:** sin formateador, cada PR mezcla cambios funcionales con reformateos accidentales — el reviewer no
  puede distinguir qué cambió realmente.
- **Deuda acumulativa:** el lint relajado ("lo arreglo luego") produce un backlog eterno; `--max-warnings 0` convierte
  cualquier warning en error _de una vez_.
- **Costo de CI:** un lint en CI de todo el repo cuesta minutos; hacerlo staged cuesta milisegundos y falla **antes** de
  que el código salga del dev.

#### Importancia

Es la validación de _menor severidad técnica y mayor impacto cultural_: es la primera que todo el mundo experimenta al
commitear, y marca el estándar de trabajo. Un pre-commit que falla rápido y dice _exactamente qué archivo y qué línea_
ahorra decenas de iteraciones de CI.

#### Dónde está implementada

- Solo L1: `.husky/pre-commit` + config de `lint-staged` en `package.json` raíz.

---

### 4.6 SAST — Semgrep (capa local diff-scoped + CI governance)

**Capa:** L2 pre-push (hallazgo ERROR nuevo bloquea el push; herramienta rota fail-open) · L3 CI (job `sast`, FASE 1
advisory con artifact de 14 días → FASE 2 bloqueante tras la calibración)

> **Actualización (change `sast-shift-left-hooks-parity`, 2026-10-19):** este artículo describía la
> implementación anterior (fast scan en `pre-commit` con ocho fallos de diseño). El cambio la **reemplazó
> por completo**: un único script Node (`scripts/sast-diff.mjs`) compartido por el hook `pre-push` y el
> job `sast` del CI; el `pre-commit` quedó sin SAST; el PowerShell de staged fue eliminado; el full scan
> on-demand (`sast:semgrep:full`) se conserva deduplicado y pineado. La descripción siguiente es la
> realidad vigente.

#### Qué herramienta usamos y qué es

**[Semgrep](https://semgrep.dev)**, motor de SAST (Static Application Security Testing) que analiza código fuente **sin
ejecutarlo**. Se distribuye como imagen Docker (`semgrep/semgrep:<versión pineada>`), lo que lo hace portable: el mismo
binario corre en Windows, Linux y CI sin instalar nada en el host — invocado desde el script Node, sin dependencia de
PowerShell.

Dos cosas de nuestra implementación:

1. **Los gates (hook `pre-push` + job `sast` del CI) usan REGISTRY PACKS** desde `scripts/sast-diff.mjs` (fuente única):
   `p/owasp-top-ten`, `p/security-audit`, `p/secrets`, `p/nodejs`, `p/expressjs`, `p/sql-injection`,
   `p/command-injection`, `p/react`, `p/xss`, con `--severity ERROR --error --metrics off` y 8 exclusiones inline.
   Incluyen detecciones como `express-jwt-hardcoded-secret`, `jwt-none-alg` (¡algoritmo `none` = token sin verificar!),
   `tainted-sql-string`, `detect-child-process`, `react-dangerouslysetinnerhtml`, `gcm-no-tag-length`, `aead-no-final`,
   etc.
2. **Reglas custom propias** en `.semgrep/`:
   - `.semgrep/.semgrep.yml` (trackeada): regla local `no-console-log` (severity WARNING) — LEGACY: los gates no la
     referencian (los packs p/ están comentados a propósito).
   - `.semgrep/rules/` (5 reglas custom **versionadas con fixtures**: `prisma-raw-sqli`, `prototype-pollution`, `ssrf`,
     `unsafe-deserialization`, `xss-dom-intermediate`), cargadas ANTES que los packs para que las reglas locales tengan
     prioridad.
3. **Excepción documentada — el full scan on-demand** (`npm run sast:semgrep:full`, `scripts/security/semgrep.ps1`):
   conserva su lista individual de **93 reglas `r/...`** (deduplicada de 98 entradas) seleccionadas para nuestro stack
   (Express + React + JWT + Playwright), con la versión leída en runtime de la constante del script compartido. 93
   peticiones al registro son inviables en un hook pero aceptables en un escaneo completo manual. Auditoría de cobertura
   packs vs `r/...` (93/93 clasificadas): `docs/security/semgrep-rules.md` §Coverage audit.

```bash
# .husky/pre-push — la etapa SAST diff-scoped (entre el gate de firma y los tests scoped)
node scripts/sast-diff.mjs   # modo local por default (SAST_MODE)
#   - hallazgo ERROR nuevo en el diff  -> BLOQUEA el push
#   - herramienta rota (Docker/timeout/red) -> fail-open con aviso visible
#   - skips visibles: working tree sucio / diff sin .js/.jsx/.cjs/.mjs/.ts/.tsx
```

```bash
# .github/workflows/ci.yml — job `sast` (el MISMO script, modo enforcement)
- name: Run diff-scoped Semgrep scan (shared script)
  env:
    SAST_BASELINE_COMMIT: ${{ github.event.pull_request.base.sha }}
  run: SAST_MODE=ci node scripts/sast-diff.mjs
```

El comando efectivo (una sola fuente en `scripts/sast-diff.mjs`): `docker run --rm -v <repo>:/src -w /src semgrep/semgrep:<pinned> semgrep scan --baseline-commit <sha> --config .semgrep/rules --config p/owasp-top-ten ... --config p/xss --exclude node_modules ... --exclude e2e --severity ERROR --error --metrics off --json`. <!-- markdownlint-disable-line MD013 -->

#### Qué valida

Solo lo que el cambio **introduce** (`--baseline-commit` contra el merge base con `origin/main` en local, o el base del
PR en CI) — no todo el repo. Los hallazgos preexistentes en el baseline no se reportan (RF-PP-02). El análisis es
**proporcional al cambio** y detecta la vulnerabilidad _antes_ de que el código salga del equipo.

#### Por qué existe / qué riesgo mitiga

- **Las vulnerabilidades que el lint no ve:** ESLint detecta bugs y estilo; no detecta `res.send(datosSinSanitizar)`
  (XSS de respuesta directa), `jwt.decode(token, { algorithms: ['none'] })` o un `exec(cmd)` con input del usuario.
  Semgrep cubre esa capa.
- **Costo del hallazgo tardío:** encontrar un SQLi en CI cuesta un ciclo de PR; encontrarlo en producción es un
  incidente de seguridad (CWE-89, OWASP Top 10 A03). Detectarlo en el commit cuesta segundos.
- **Stack-aware:** al revés de los scanners genéricos, las reglas `r/typescript.react...` y `r/javascript.express...`
  entienden _nuestro_ framework, no solo patrones abstractos.

#### Importancia

Es la validación más **nueva y en evolución** de nuestro stack. Su severidad hoy es WARNING en local custom
(`no-console-log`) y las reglas del registry son el verdadero filtro de seguridad. La evolución planificada (change
`ci-sast-governance`) es un job CI F1 no-bloqueante con `--baseline-commit` (solo diff del PR) que posteriormente
migraría a F2 bloqueante — el mismo camino que recorrieron `pr-title-lint` y `dco` (primero informativos, luego
BLOQUEANTES).

#### Nota de estado (honestidad del artículo — corregida 2026-10-19)

La versión anterior de este artículo afirmaba que "el job CI de Semgrep **no está en `ci.yml`**". Era **drift
verificado contra el código**: el job `sast` (Semgrep diff-scoped, `name: 'Governance: SAST (Semgrep)'`)
sí vive en `ci.yml` — existía desde antes y desde el change `sast-shift-left-hooks-parity` además
delega en `scripts/sast-diff.mjs` con artifact de 14 días. El job `sast` de `security.yml` es **CodeQL**
(`name: "SAST - CodeQL"`), workflow `disabled_manually` en GitHub (ver §10) — no confundir los dos.
Este artículo describe **lo implementado y verificado**, no lo asumido; por eso la discrepancia se
corrigió aquí en lugar de dejarse anotada.

#### Dónde está implementada

- L2: `.husky/pre-push` → etapa SAST diff-scoped `node scripts/sast-diff.mjs` (modo local) — misma fuente de
  reglas/version que CI.
- L3: job `sast` en `.github/workflows/ci.yml` → `SAST_MODE=ci node scripts/sast-diff.mjs` (FASE 1 advisory + artifact
  `sast-report` 14d; FASE 2: `prebuild-governance-complete.needs`).
- Política de reglas y de fallos + auditoría de cobertura: `docs/security/semgrep-rules.md`.
- Referencia enterprise: §23.3 + diagrama con "SAST 3 capas" (local/CI/scheduled).

---

### 4.8 SAST vs Secret Detection: taxonomía y separación

**Veredicto taxonomico:** _secret scanning_ es categoria propia separada de SAST (industria 2026). Ambos analizan código
sin ejecutarlo, pero abordan problemas distintos: SAST busca patrones de vulnerabilidad y bugs estructurales (CWE,
inyección, cripto Weakness), mientras que _secret scanning_ detecta credenciales hardcodeadas que ya son mecanismos de
autenticación funcionales. Esta separación es coherente con la clasificación industrial actual y evita confusiones en la
configuración de gates.

**Evidencia con fuentes:**

- **GitHub Docs:** "Code Security" (SAST) vs "Secret Protection" (secret scanning) son dos productos independientes —
  `docs.github.com/en/code-security/concepts/secret-security/secret-scanning` define el escaneo de secretos como
  categoría distinta al análisis estático de código.
- **GitLab:** desde v13.1 (2020) separa _Secret Detection_ de SAST en su documentación de Application Security; hoy
  enumera 4 categorías independientes — `docs.gitlab.com/user/application_security/detect/` (SAST, Secret Detection,
  Container Scanning, Dependency Scanning).
- **NIST IR 8397 §2.3 vs §2.4:** _"static code scanning"_ (SAST, definición de patrones de vulnerabilidad en código
  fuente) vs _"heuristic tools for hardcoded secrets"_ — el estándar de EE.UU. distingue explícitamente el escaneo de
  código fuente de las heurísticas para credenciales filtradas.
- **GitGuardian 2026:** _"a valid leaked secret requires no exploit — it is an authentication mechanism that already
  works"_ — subraya que un secreto filtrado no requiere cadena de explotación; ya es un vector de acceso activo.

**Por qué `p/secrets` (Semgrep registry) está comentado en `.semgrep/.semgrep.yml`:**

- _Precision menor:_ Semgrep OSS carece de validators propietarios para categorizar qué secretos son "válidos" vs
  ruidosos; la docs reconoce que no es adecuado como criterio para bloquear un PR
  (`not suitable as criteria to block a PR`).
- _Ruido masivo conocido:_ en `package-lock.json` y archivos de configuración genera falsos positivos que saturan el
  feedback loop (returntocorp/semgrep issue #5728).
- _Gitleaks ya cubre el caso:_ en el benchmark Safeguard.sh 2026, Gitleaks open source acertó 81/87 secretos vs Semgrep
  Secrets commercial 84/93 — la diferencia no justifica la dependencia comercial para un repo público.

**Patrón 2026 recomendado:** _Gitleaks pre-commit + Semgrep CI + full-history_. Project-one ya lo sigue: el pre-commit
ejecuta ambos en paralelo (SAST + Gitleaks staged), y el workflow `scheduled-security.yml` (hoy `disabled_manualmente`)
corre Gitleaks full-history + SARIF a la Security tab. Esta combinación cubre ambos dominios sin depender de validators
comerciales.

**Divergencia única:** _sin validación de secretos activos (validators)_ — hoy no bloqueamos un PR por un secreto nuevo
detectado por Semgrep OSS, porque los validators que distinguen "credencial reales" de "falso positivo" requieren
Semgrep Secrets commercial o TruffleHog. Esto es **aceptable para un repositorio público** donde el costo de los falsos
positivos supera el beneficio de bloqueo; pero **hay re-evaluar si el equipo adopta Semgrep Secrets commercial** o se
integra TruffleHog en el pipeline local, que elevan la precisión y habilitan gates F2 bloqueantes en el ruleset.

---

### 4.9 Detección de secretos — Gitleaks

**Capa:** L1 (staged) + PR gate (`ci.yml` job `secrets` substage 2C, check `Security: Secret Detection`, wireado a
`prebuild-security-complete.needs`; change `secret-scanning`) + scheduled full-history (`scheduled-security.yml`,
`active` desde 2026-09-25, advisory/audit) · **NO es check del ruleset** — verificado contra la API del ruleset 21227644
el 2026-10-03: exige solo los 4 contexts de `CONTEXT-CICD.md` §3.2 (`Verify Commit Signatures`,
`Commit Lint (Conventional Commits)`, `PR Title Lint`, `DCO`). El texto anterior de esta línea afirmaba que
`Secret Detection` era check del ruleset en modo strict; es incorrecto.

#### Qué herramienta usamos y qué es

**[Gitleaks](https://gitleaks.io)**, scanner de secretos open source que detecta credenciales hardcodeadas en el código
(API keys, tokens, passwords, connection strings) usando un motor de reglas basado en regex + entropía. Corremos
gitleaks **solo sobre lo staged** (comando vigente `git --pre-commit --staged`; el patrón `protect` fue deprecado en
gitleaks v8.19.0) en el pre-commit:

```bash
npx gitleaks git --pre-commit --staged --verbose --redact --config .gitleaks.toml
```

#### Qué valida — nuestra config (`.gitleaks.toml`, trackeada)

```toml
# Extiende las reglas oficiales mantenidas por Gitleaks (AWS, GitHub,
# Slack, Stripe, Google API keys, private keys, ...)
[extend]
useDefault = true

# Reglas custom para nuestros patrones de Node (change secret-scanning:
# disabledRules=["generic-api-key"] + renombrada custom-api-key;
# keywords/entropy/secretGroup en todas; allowlists de tests ancladas)
[[rules]]
id = "custom-api-key"
regex = '''(?i)api[_-]?key['"]?\s*[:=]\s*['"][A-Za-z0-9_\-]{16,}['"]'''
keywords = ["api_key", "api-key", "apikey"]
entropy = 3.0

[[rules]]
id = "jwt-secret-variable"
regex = '''(?i)(jwt[_-]?secret)['"]?\s*[:=]\s*['\"]([^'"\n]{10,})['\"]'''
keywords = ["jwt_secret", "jwt-secret", "jwtsecret"]
entropy = 3.5
secretGroup = 2

[[rules]]
id = "generic-secret-variable"
regex = '''(?i)secret['"]?\s*[:=]\s*['"].{10,}['"]'''

[[rules]]
id = "password-assignment"
regex = '''(?i)password['"]?\s*[:=]\s*['"].{8,}['"]'''

[[rules]]
id = "database-url"
regex = '''(?i)(postgres|mysql|mongodb|redis):\/\/[^ \n]+'''
```

Y allowlists por directorio para no escanear dependencias/builds ni fixtures de test:

```toml
[[allowlists]]
description = "Ignore dependency and build directories"
paths = ['node_modules', 'dist', 'build', 'coverage', 'package-lock.json', ...]

[[allowlists]]
description = "Ignore test fixtures and mocks"
paths = ['__tests__', 'tests', 'fixtures', 'mocks', 'apps/client/tests', 'apps/server/tests']

[[allowlists]]
description = "Ignore placeholder REDIS_URL in PM2 ecosystem config"
paths = ['apps/server/ecosystem.config.js']
```

#### Por qué existe / qué riesgo mitiga

- **El escenario canónico:** un `.env` commiteado o un JWT secret hardcodeado en el código termina en el historial de
  main y en el fork de cualquier colaborador. Git guarda todo; los secretos no "desaparecen" al borrar el archivo — hay
  que rotarlos.
- **Coste de rotación:** detectar el secreto en el commit (L1) costó 1 segundo y `git reset`; detectarlo en producción
  cuesta rotar credenciales en todos los entornos, invalidar sesiones y emitir un postmortem.
- **Cadena de suministro:** los secretos de staging/test suelen reutilizarse en entornos reales; una connection string
  de Postgres filtrada es acceso a datos.

#### Importancia

Junto con la firma de commits, es el gate de **mayor impacto si falla silenciosamente** — un secreto filtrado no rompe
el build, se descubre días después. Por eso la detección es **proactiva** (staged) y también existe un workflow semanal
`scheduled-security.yml` (Gitleaks full-history + SARIF a Security tab) que hoy está `disabled_manually` (ver §10). Los
allowlists de test fixtures existen porque el _objetivo_ es detectar secretos reales, no generar ruido con mocks.

#### Dónde está implementada

- L1: `.husky/pre-commit` → `npm run security:secrets` → `gitleaks protect --staged`.
- Schedulada: `.github/workflows/scheduled-security.yml` (hoy `disabled_manually`), job Gitleaks full-history.
- Config: `.gitleaks.toml` + `.gitleaksignore` (trackeadas) — verificado 139 líneas.

---

### 4.10 Tests scoped — `vitest run --changed` en pre-push

**Capa:** L2 (solo) · **No es check del ruleset** (vive en el dev)

#### Qué herramienta usamos y qué es

**[Vitest](https://vitest.dev)** (`4.x`, config en `apps/server/vitest.config.js` y `apps/client/vitest.config.js`),
runner de tests con watch mode y modo CI. La feature clave que usamos es `--changed`:

```bash
# .husky/pre-push — regresión rápida solo de lo que cambió
git fetch origin main --depth=1
git rev-parse --verify origin/main > /dev/null 2>&1 || exit 1   # safety net

vitest run --changed origin/main --config apps/server/vitest.config.js
vitest run --changed origin/main --config apps/client/vitest.config.js
```

#### Qué valida

Detecta los archivos de test que dependen de los archivos modificados (grafo de imports) y ejecuta **solo esos** — no la
suite completa. Un cambio en `auth.service.ts` corre los tests de auth, no los de facturación.

#### Por qué existe / qué riesgo mitiga

- **Feedback loop:** correr la suite completa (server + client) en cada `git push` cuesta minutos; con `--changed` la
  regresión relevante corre en segundos. El ciclo rápido hace que la gente **use** el hook; el ciclo lento hace que lo
  bypaseen.
- **Regresión silenciosa:** un cambio que rompe 3 tests que "no tienen que ver con mi cambio" es exactamente lo que este
  hook detecta antes de que un CI de 5-10 minutos lo descubra.
- **Complementariedad con L3:** el CI (cuando esté completo, hoy `CI_MINIMAL=true` desactiva los jobs de test) corre la
  suite completa; el hook corre la _parte probablemente afectada_. Son dos vistas, no dos copias.

#### Dónde está implementada

- Solo L2: `.husky/pre-push` (verificado: `fetch origin/main --depth=1` + `vitest run --changed origin/main` en server y
  client).

---

### 4.11 Path scoping — job `repo-discovery` (Detect Changes)

**Capa:** L3 (infraestructura de otros jobs) · **No es check de governance por sí mismo**

#### Qué herramienta usamos y qué es

**[dorny/paths-filter](https://github.com/dorny/paths-filter)** — analiza el diff del PR y emite outputs booleanos por
path (`client`, `server`, `e2e`, `shared`). Es el _detector de cambios_ que permite a otros jobs decidir si corren o se
saltan:

```yaml
# ci.yml — job repo-discovery (name: "Detect Changes")
- uses: dorny/paths-filter@v4
  with:
    filters: |
      client:   apps/client/**
      server:   apps/server/**
      e2e:      e2e/**
      shared:   package.json, package-lock.json, .github/workflows/**
```

#### Qué valida / por qué existe

No valida calidad; **optimiza el costo** del pipeline: un PR que toca solo `apps/client` no debería disparar tests de
server. Permite construir el DAG condicional (jobs `if: steps...outputs.server == 'true'`) y alimenta a `ci-complete`
con la lista de qué "debería haber corrido".

#### Importancia

Sin path-scoping, un cambio trivial de README dispararía todo el pipeline de calidad. Con él, el feedback es rápido y el
costo marginal de cada PR es proporcional a su tamaño real — condición necesaria para que el "CI incremental" (ver §10)
sea económicamente viable.

#### Dónde está implementada

- L3: job `repo-discovery` en `ci.yml` (needs de `ci-complete`, `zombie-workflow-guard`, jobs de calidad). Nota: agregar
  `repo-discovery` a `ci-complete.needs` fue parte del change `ci-prebuild-substage-structure` (activo en la rama).

---

### 4.12 Supply chain — job `dependency-review` (dependency-review-action@v5)

**Capa:** L3 (corre en PRs a main) · **NO es check del ruleset** — es SECURITY, no governance (regla 6 de nuestra guía CI/CD)

#### Qué herramienta usamos y qué es

**[actions/dependency-review-action@v5](https://github.com/actions/dependency-review-action)**: diff de dependencias del
PR vs la rama base, consulta el GitHub Advisory Database y bloquea si introduce vulnerabilidades conocidas o licencias
incompatibles.

```yaml
# ci.yml — job 'Security: Dependency Review' (inline, no en security.yml)
- uses: actions/dependency-review-action@v5
  with:
    fail-on-severity: moderate # bloquea desde severidad "moderate"
    vulnerability-check: true
    license-check: true
```

#### Qué valida

- **Vulnerabilidades** introducidas por el PR (`package.json` + lockfile): si una nueva dependencia (o una versión nueva
  de una existente) tiene un advisory `>= moderate`, el job falla.
- **Licencias** incompatibles con nuestra política.
- Se evalúa el **delta**: solo lo que el PR añade/actualiza, no todo el árbol ya aprobado.

#### Por qué existe / qué riesgo mitiga

- **El riesgo de la dependencia nueva no es el código, es el árbol:** `npm audit` solo ve el árbol actual; este check ve
  _lo que el PR está a punto de meter_. Un `lodash@4.17.20` (CVE por prototype pollution) no se detecta "al importar",
  se detecta _al querer entrar_.
- **Cadena de suministro (OWASP A06):** sin él, la única defensa contra un paquete malicioso/carente de mantenimiento es
  la revisión humana del `package.json` — que casi nunca ocurre en el diff.

#### Importancia

Es un gate **no-bloqueante a nivel ruleset pero bloqueante a nivel PR**: si falla, el PR se marca en rojo pero no es uno
de los 4 checks requeridos — porque es una capa de _seguridad_, no de _gobernanza del historial_. Configuramos
`fail-on-severity: moderate`. **Nota (change `dependency-review`, 2026-09-25):** el default de
`actions/dependency-review-action` es `low` (no `high`, como afirmaba esta sección antes de corregirse — verificado en
`src/schemas.ts` de la acción); `moderate` es más estricto que ese default y coherente con la política enterprise del
repo.

#### Dónde está implementada

- L3: job **`Security: Dependency Review`** (`dependency-review`, inline en `ci.yml`, no requiere workflow aparte). Runs
  solo en `pull_request`. Su historial: nació en `security.yml` y se movió inline a `ci.yml` para que
  `ci-complete.needs` pudiera agregarlo — un detalle de arquitectura del change `ci-governance-pre-merge-gates`.

---

### 4.13 Anti-regresión de workflows — job `zombie-workflow-guard`

**Capa:** L3 · **No es check del ruleset** (pero es implacable)

#### Qué herramienta usamos y qué es

Un job propio (bash) que falla el build si **reaparece un workflow que debió ser eliminado**:

```bash
# ci.yml — job zombie-workflow-guard (esquema conceptual verificado)
ZOMBIES=("pr-validation.yml" "lint.yml" "formatter.yml" "quality.yml")
for f in "${ZOMBIES[@]}"; do
  [ -f ".github/workflows/$f" ] && echo "ZOMBIE DETECTED: $f" && exit 1
done
```

`quality.yml` fue migrado a jobs `if:false` inline en `ci.yml`; los otros tres fueron eliminados por los changes de
governance. Este guard garantiza que **no vuelvan** (por ejemplo, vía un cherry-pick mal hecho o una branch antigua
mergeada).

#### Qué valida / por qué existe

- **No es sobre calidad:** es sobre _estado del sistema_. Un workflow zombie puede correr sin que nadie lo sepa,
  duplicar jobs, o (peor) **introducir un gate que la gente no conoce**.
- **El coste de un duplicado es doble:** (1) tiempo de CI doble, (2) confusión: dos jobs con nombres similares, dos
  fuentes de verdad.

#### Importancia

Es el gate de **higiene de configuración**: el único que no valida código _de producto_ sino _configuración del pipeline
en sí_. El precedente: el incidente `quality.yml` (que "ya no existía" en docs pero seguía referenciada) casi
reintroduce el archivo; el guard lo impide para siempre.

#### Dónde está implementada

- L3: job **Zombie Workflow Guard** en `ci.yml` (needs `repo-discovery`, timeout 2 min).

---

### 4.14 Dead code — knip (change activo `ci-prebuild-substage-structure`)

**Capa:** L3 (job, diseñado; hoy `if:false` por CI incremental) · **No es check del ruleset**

#### Qué herramienta usamos y qué es

**[knip](https://knip.dev)** (`6.32.2`, devDependency root): detecta dependencias, exports y archivos no usados — _dead
code_ que el compilador no detecta (JavaScript es tolerante con lo no usado).

#### Qué valida / por qué existe

- **Coste de mantenimiento:** una dependencia no usada es superficie de ataque (nunca se actualiza, nunca se audita) y
  confusión (¿se usa? ¿dónde?).
- **Tamaño de bundle:** en el client, módulos no usados pueden entrar en el bundle si el tree-shaking falla.
- **Deuda de limpieza:** sin una herramienta, "borrar lo que no se usa" es una tarea manual que se pospone indefinidamente.

En el change activo se activa knip (dead-code) como uno de los substages de calidad del PRE-BUILD, junto con
format-check, typecheck, complexity e import-bounds.

**Gates de calidad reales (change `quality-gates` — 2026-09-26):** la taxonomía `blocking`/`advisory` de todos los jobs
del substage 2B es contrato y su tabla canónica vive en `docs/learning/quality-gates.md` §2 (este doc la referencia, NO
la duplica). Estado resultante: `client/server-typecheck` activos y bloqueantes (tsconfigs mínimos
`allowJs`/`checkJs: false` + script `type-check`; el `|| echo "no-op"` que simulaba pasar fue eliminado),
`server-complexity` activo sin `--rule` (umbrales desde `eslint.config.js`), `docs-validation` nuevo como advisory
(`continue-on-error: true` + reporte en step summary, fuera de `needs` del agregador en fase 1) y `sonarqube`
documentado como inactivo por falta de credenciales (`SONAR_TOKEN` no existe en el repo). Los 4 agregadores
`prebuild-*-complete` evalúan `failure` **y** `cancelled` bajo `if: always()` — un run cancelado a medias ya no pasa en
verde.

**Import boundaries (`dependency-cruiser`, change `import-boundaries` — 2026-09-25; gobernanza
`ci-import-boundaries-enforcement` — 2026-11-12):** la propiedad de los límites de import es exclusiva de
dependency-cruiser (config raíz `.dependency-cruiser.cjs` como única fuente de verdad; `eslint-plugin-import` permanece
desinstalado — ver `docs/learning/import-boundaries.md`). Desde 2026-09-25 los dos jobs están activos y son bloqueantes
vía el agregador `prebuild-quality-complete`: `client-import-bounds` y `server-import-bounds` corren
`depcruise:client`/`depcruise:server` con `--output-type err --ignore-known` desde la RAÍZ (los regex `^apps/...` del
config raíz nunca matchearían con `working-directory` por workspace — esa era la dead-rule histórica), más un report
`err-html` no-bloqueante (`continue-on-error: true`, `if: always()`) que sube el grafo como artefacto. **Exit code
real:** el CLI principal `depcruise` no tiene `--exit-code`/`-e` (solo `depcruise-fmt`); el bloqueo fiable lo da el
reporter `err`, cuyo exit code es el nº de violaciones `error` (`advisedExitCode`) — las `warn` no bloquean por diseño.
Fase 1: baseline `.dependency-cruiser-known-violations.json` (dependency-cruiser **18.7.2**; 59 entradas: ciclos y
cross-module del client, orphans de código muerto del server, 1 `not-to-unresolvable` stale) respeta la deuda existente
sin bloquearla; nuevas violaciones `error` (cross-workspace) sí bloquean. **Ratchet mecánico:** `depcruise:baseline` usa
`depcruise --baseline --baseline-mode shrink-only` (no el deprecado `depcruise-baseline`): solo poda violaciones
corregidas, nunca añade nuevas. El baseline está bajo CODEOWNERS (`.github/CODEOWNERS:59`) y solo se regenera en un PR
dedicado. Fase 2 (post-limpieza): quitar `--ignore-known` del script `depcruise:ci`. Gobernanza completa en
`docs/learning/quality-policy.md` §3.2.

#### Importancia

Complementa a los gates de lint/tests: esos dicen _"lo que hay, funciona"_; knip dice _"lo que no se usa, no debería
estar"_. Es una pieza de la governance de calidad — no de identidad — por eso no está en el ruleset.

#### Dónde está implementada

- L3: job `client-dead-code` / `server-dead-code` en `ci.yml` (hoy `if:false` — CI incremental, ver §10), alimentando `ci-complete.needs`.

---

## 5. El ruleset: el pegamento que convierte lo voluntario en obligatorio

Sin un enforcer, todos los jobs anteriores son _reportes_: pueden fallar y el merge seguir ocurriendo. El **ruleset
`21227644` "Pre-Merge Governance Gate"** (branch `main`, `enforcement`) es el que hace que 4 de ellos **bloqueen el
merge físicamente**:

| Regla del ruleset                                      | Qué bloquea                                          |
| ------------------------------------------------------ | ---------------------------------------------------- |
| `deletion` + `non_fast_forward`                        | Eliminar main / force-push                           |
| `required_signatures`                                  | Commits sin firma verificada por GitHub              |
| `required_status_checks` (4, strict)                   | Merge si los 4 checks no están en verde              |
| `required_approving_review_count=1`                    | Merge sin al menos 1 aprobación                      |
| `require_code_owner_review`                            | Merge sin review del CODEOWNERS del path             |
| `require_last_push_approval`                           | Merge de un push que nadie re-aprobó                 |
| `required_review_thread_resolution`                    | Merge con hilos de discusión abiertos                |
| `required_extra_approval_for_unattributed_changes`     | Aprobación extra si hay commits sin autor atribuible |
| `required_linear_history`                              | Merge no squash/rebase (historial lineal)            |
| `bypass_actors: []` + `current_user_can_bypass: never` | **Nadie, ni admins, puede saltarse el ruleset**      |

### Los 4 checks requeridos (nombres EXACTOS — renombrar rompe el binding)

1. `Verify Commit Signatures` → job `verify-signatures`
2. `Commit Lint (Conventional Commits)` → job `commit-lint`
3. `PR Title Lint` → job `pr-title-lint`
4. `DCO` → job `dco`

> **Regla 8 de nuestra guía CI/CD:** el ruleset vincula por el campo `name:` del job. Si renombras un job, el binding se
> rompe _en silencio_: el check sale del ruleset y el merge vuelve a estar desprotegido sin ningún error. Por eso los
> nombres están documentados y congelados.

### Por qué importa la combinación ruleset + checks

El patrón completo es **defense-in-depth**:

- Los hooks (L1/L2) **previenen** que el código malo exista.
- Los jobs de CI (L3) **detectan** el código malo que llegó.
- El ruleset **obliga** a que la detección sea condición de merge.

Cada capa falla sola por una razón distinta (olvido, bypaseo, rama forkeada), y las tres juntas cubren el espectro:
_prevenir, detectar, hacer cumplir_.

---

## 6. Herramientas transversales del stack (y por qué elegimos cada una)

| Herramienta            | Versión/fuente                                                                                                                     | Por qué esa                                                                                                |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Husky** (v9)         | `.husky/` + `prepare: husky`                                                                                                       | Gestiona los hook scripts versionados; `npx --no` evita resolver de la red en hooks                        |
| **commitlint**         | `@commitlint/config-conventional`                                                                                                  | Estándar de facto de Conventional Commits; CI y hook comparten config                                      |
| **GitHub Actions**     | `amannn/action-semantic-pull-request@v6`, `KineticCafe/actions-dco@v3.2.0`, `dependency-review-action@v5`, `dorny/paths-filter@v4` | Ecosistema mantenido, inputs declarativos, SHA-pinnable                                                    |
| **Docker (Semgrep)**   | `semgrep/semgrep`                                                                                                                  | Mismo motor en dev y CI; cero instalaciones nativas; versiones pinneables                                  |
| **curl + jq**          | build-in del runner + jq                                                                                                           | Consultar la REST API de GitHub para verificación de firma con parsing robusto (`// false` null tolerance) |
| **Gitleaks**           | v8 (CLI) + `.gitleaks.toml`                                                                                                        | Open source, uso de reglas default + custom, soporte `--staged` nativo                                     |
| **Vitest `--changed`** | 4.x                                                                                                                                | Grafo de dependencias real (no diff de archivos) para tests scoped                                         |
| **knip**               | 6.32.2                                                                                                                             | Detección estructurada de dead code en monorepos npm workspaces                                            |
| **PowerShell (ps1)**   | `scripts/security/*.ps1`                                                                                                           | La caja de CI/CD del equipo es Windows; `pwsh` portable a Linux CI                                         |

**Por qué scripts PowerShell para los scans:** son compatibles entre la máquina local (Windows) y el runner de GitHub
Actions (ubuntu, con `pwsh` instalado), manteniendo una única implementación del scan — ni duplicación bash/ps1 ni
deriva de config.

---

## 7. Propuesto (§23.3) vs implementado: qué cambió y por qué

La propuesta enterprise (`docs/ci-cd/ci-cd-pipeline-empresarial.md` §23.3, STAGE 2 PRE-BUILD — VALIDATE, Governance
Lifecycle de 7 pasos) define un ideal; nuestra implementación lo ajustó a la realidad del monorepo. Contraste punto por
punto:

| Punto propuesto (§23.3)                                                    | Lo que implementamos                                                                                                    | Delta y por qué                                                                                                                                   |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Governance Lifecycle: 7 pasos (definición → difusión → enforcement → ...)  | Los 7 pasos existen, pero **no como workflow secuencial único**: viven en capas                                         | El lifecycle enterprise asume un equipo grande; aquí el enforcement se descentraliza en capas (hooks + CI + ruleset)                              |
| CODE REVIEW como paso explícito entre PR GATE y BRANCH PROTECTION          | `require_code_owner_review` + `required_approving_review_count=1` en el ruleset                                         | Implementado como política del ruleset, no como job: es una capacidad nativa de GitHub                                                            |
| Checks de calidad (lint, typecheck, tests, coverage, sonarqube) en el gate | Jobs **`if:false`** en `ci.yml` (diseño incremental, `CI_MINIMAL=true`)                                                 | **Desviación intencional:** arrancamos con gobernanza de identidad (firma/CC/DCO/título) y luego añadiremos calidad cuando se justifique el costo |
| SAST como capa del gate                                                    | SAST local staged (activo) + evolución CI diseñada (F1 no-bloqueante)                                                   | La capa CI aún no está en el árbol; la local ya produce resultados                                                                                |
| "CI Complete" como check agregador                                         | `ci-complete` existe pero se SKIPPA con `CI_MINIMAL=true`                                                               | No se vincula al ruleset hasta reportarse ≥1 vez (GitHub solo permite elegir checks que hayan corrido)                                            |
| Governance sobre _todo_ el pipeline                                        | Governance distribuida que hoy cubre el **pre-merge**; el post-merge (deploy/release) tiene workflows con gates propios | Expansión planificada por changes separados (regla 4: un change NO mezcla stages)                                                                 |
| Política de dependencias                                                   | `dependency-review` con `fail-on-severity: moderate`                                                                    | Más estricto que el default (low) — política en `docs/learning/license-policy.md`                                                                 |

**Por qué estas desviaciones son diseño, no deuda:** nuestro contexto es un monorepo pequeño-medio con 1 develop, no una
enterprise. Correr los 25+ jobs de calidad en cada PR costaría minutos y bloquearía la iteración sin beneficio
proporcional. El diseño incremental (gobernanza primero, calidad después, cada pieza con change propio) es lo que hizo
el sistema sostenible.

---

## 8. Las 5 estrategias de governance (y cómo se ven en nuestro código)

1. **Shift-left (validar antes):** cada validación corre en la capa más barata — `pr-title-check.js` local (L2.5) antes
   que `pr-title-lint` CI (L3); SAST diff-scoped en `pre-push` (L2) antes que el job `sast` de CI (mismo script, dos
   invocadores); `vitest --changed` (L2) antes que la suite completa.
2. **Policy-as-code (la política es código):** ruleset 21227644 versionado por API; `commitlint.config.js`,
   `.gitleaks.toml`, `.semgrep/`, `.husky/` — todo trackeado y revisable con git blame.
3. **Enforcement no-bypassable:** `bypass_actors: []` + `current_user_can_bypass: never` — ni admins pueden saltarse el
   ruleset. Las herramientas locales pueden desactivarse (husky disable), por eso la red de seguridad vive en CI, donde
   no se puede.
4. **Gates escalonados severity-first:** primero los checks de _identidad/autenticidad_ (firma, CC, DCO, título), luego
   los de _seguridad_ (dependency-review, secretos, SAST), luego los de _calidad_ (lint/tests/dead-code, hoy
   `if:false`). Cada cambio documenta su justificación de costo.
5. **Incrementalismo con trazabilidad:** cada pieza nace de un change OpenSpec archivado
   (`ci-governance-pre-merge-gates`, `ci-commit-signing`, `ci-commit-lint-governance`, `ci-pr-metadata-governance`), con
   su spec en WHEN/THEN, evidencia de implementación y lecciones. Un change NO mezcla stages de governance.

---

## 9. El journey de un commit / un PR (flujo completo)

```mermaid
flowchart TD
    A[git commit -S -s] --> B[Hook pre-commit]
    B --> B1[lint-staged: prettier + eslint]
    B --> B2[Paralelo: Semgrep staged + Gitleaks staged]
    B2 -->|algun falla| X1[exit 1 - commit bloqueado]
    B1 -->|ok| C[Hook commit-msg: commitlint]
    C -->|ok| D[git push]
    D --> E[Hook pre-push: vitest --changed]
    E -->|ok| F[gh pr create]
    F --> F1[pr-title-check.js local: titulo valido]
    F1 -->|ok| G[pull_request -> main]
    G --> H[repo-discovery: Detect Changes]
    G --> I[verify-signatures: firma verificada]
    G --> J[commit-lint: Conventional Commits]
    G --> K[pr-title-lint: titulo del PR]
    G --> L[dco: Signed-off-by]
    G --> M[dependency-review: supply chain]
    G --> N[zombie-workflow-guard: anti-regresion]
    I & J & K & L -->|4 verdes| O[Ruleset 21227644: merge habilitado]
    M & N -->|pueden fallar sin bloquear ruleset| P[PR comentado / rojo informativo]
    O -->|squash PR_TITLE + COMMIT_MESSAGES| Q[main: historial lineal y firmado]
    Q --> R[deploy.yml + release.yml - post-merge, hoy disabled_manually]
```

Cada flecha es un punto donde el sistema puede decir **NO** — y cuando lo dice, dice _qué_ y _por qué_.

---

## 10. Estado real del sistema y deudas conocidas (verificado en rama `ci/governance-gates`)

Para que este artículo no sea un ejercicio de deseos, el estado **verificado** (git-manager audit, read-only):

| Pieza                                                                                      | Estado real                                                                                                                                                         |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4 checks governance (firma/CC/título/DCO)                                                  | Activos en `ci.yml`, BLOQUEANTES vía ruleset `21227644`                                                                                                             |
| dependency-review, zombie-workflow-guard, repo-discovery                                   | Activos en `ci.yml`, visibles en PRs                                                                                                                                |
| Hooks L1/L2/L2.5                                                                           | Activos localmente (files verificados)                                                                                                                              |
| `.gitleaks.toml`, `.gitleaksignore`, `.semgrep/.semgrep.yml`, `commitlint.config.js`       | Trackeados en HEAD                                                                                                                                                  |
| `.semgrep/rules/` (5 reglas custom)                                                        | **Untracked** — creadas en la rama, pendientes de commit                                                                                                            |
| Job CI Semgrep (F1)                                                                        | **No existe en `ci.yml`** — documentado en CONTEXT-CICD §9.3.9 pero ausente del código (discrepancia registrada; la capa activa hoy es la local)                    |
| `security.yml`, `scheduled-security.yml`, `deploy.yml`, `release.yml`, `preview.yml`, etc. | **`disabled_manually`** en GitHub — existen pero no corren                                                                                                          |
| `opencode-review.yml` (AI code review, §9.3.8 CONTEXT-CICD)                                | ✅ **ACTIVE** desde 2026-09-14 (auditado por API; steps inline tras fix rate-limit `ci-opencode-review-fix`) — capa advisory NO bloqueante, no vinculada al ruleset |
| `CI_MINIMAL=true`, jobs quality/build `if:false`                                           | Diseño incremental intencional (§3.1 CONTEXT-CICD), no bug                                                                                                          |
| `docs/ci-cd/pre-merge-gates-governance.md`                                                 | Untracked (este documento, pending de commit)                                                                                                                       |

**Implicación práctica:** "implementado" no significa "corriendo hoy". Siempre verificamos con
`gh api repos/.../actions/workflows` (§2 CONTEXT-CICD) antes de asumir que un workflow está vivo.

---

## 11. Conclusiones y aprendizajes

1. **La governance pre-merge es un sistema, no una colección de checks.** Las capas (local/CI/ruleset) se potencian: la
   local da feedback barato, la CI da la red infalible, el ruleset la hace obligatoria.
2. **El orden importa.** Gobernanza de identidad (quién dice qué) antes que calidad (qué tan bien está hecho). Es más
   barato y más crítico.
3. **El shifting-left funciona cuando el costo es asimétrico:** lo que cuesta milisegundos en el dev cuesta minutos en
   CI — distribuir las validaciones por costo es la optimización dominante.
4. **Los nombres son contrato.** El binding del ruleset a los job names es silencioso al romperse: documentar y congelar
   esos nombres es tan importante como los checks mismos.
5. **La honestidad sobre el estado es parte del diseño.** Este artículo distingue explícitamente lo activo de lo
   diseñado, porque la deuda (`.semgrep/rules/` sin trackear, job Semgrep ausente, workflows `disabled_manually`) es
   trabajo futuro con nombre, no vergüenza oculta.

---

## Referencias

- `.github/workflows/ci.yml` — implementación real (1049 líneas): jobs `repo-discovery` (L20), `verify-signatures`
  (+L239 merge_group fallback, +L252 check results, +L275 reporte), `commit-lint`, `pr-title-lint`, `dco`,
  `dependency-review` (L733), `ci-complete` (L760, `needs` completo), `zombie-workflow-guard` (L1024)
- `.husky/pre-commit`, `.husky/commit-msg`, `.husky/pre-push` — capa local L1/L2
- `.gitleaks.toml` (139 líneas) + `.gitleaksignore` — política de secretos
- `.semgrep/.semgrep.yml` + `.semgrep/rules/` (5 reglas custom con fixtures) + `scripts/sast-diff.mjs` (SAST diff-scoped
  del hook `pre-push` y del job `sast` de CI) + `scripts/security/semgrep.ps1` (full scan on-demand, 93 reglas `r/...`
  pineadas)
- `scripts/hooks/pr-title-check.js` + `scripts/hooks/pr-create.js` — L2.5
- `commitlint.config.js` — config Conventional Commits
- `docs/ci-cd/ci-cd-pipeline-empresarial.md` §23.3 — propuesta enterprise (Governance Lifecycle 7 pasos, GOVERNANCE
  TRANSVERSAL) y §13.10
- `docs/CONTEXT-CICD.md` — doc central CI/CD auto-cargable (§3.3, §5.3, §9.3.8, §9.3.9, §10-§13)
- `openspec/changes/` — changes: `ci-governance-pre-merge-gates` (archivado), `ci-commit-signing` (archivado),
  `ci-commit-lint-governance` (archivado), `ci-pr-metadata-governance` (archivado), `ci-prebuild-substage-structure` +
  `ci-sast-governance` (activos en la rama)
- Ruleset `21227644` — verificado por API (read-only): 4 status checks con `integration_id=15368`, `bypass_actors: []`
- `ci-dag-gaps-implementation` — implementado (cancel-semantics en 10 aggregators, test-discovery matrix fan-out, DAG structural test en `tests/ci/dag-structural.test.mjs`, observability step en ci-complete). Ver `openspec/changes/ci-dag-gaps-implementation/`.

### 4.16 Unit Tests (Vitest) — capacidades implementadas y gaps identificados (research 2026-12-26)

**Capa:** L3 (infraestructura del pipeline) · **No es check de governance por sí mismo**

#### Capacidades Unit Tests ya implementadas

Nuestro pipeline de unit tests (Vitest v4.1.12, client jsdom + server node) implementa capacidades avanzadas:

| Capacidad                  | Implementación                                                                             | Referencia                           |
| -------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------ |
| Unit Tests (Vitest)        | vitest run (client) / vitest run ".unit.test" (server)                                     | apps/\*/package.json                 |
| Coverage (v8)              | @vitest/coverage-v8, reporters junit/json/blob                                             | vitest.config.\*                     |
| Per-file thresholds        | Glob thresholds con perFile: true (100% schemas/constants) + ratchet floor 60%             | vitest.config.ts:72-92               |
| TIA (Test Impact Analysis) | Diff-scoped vs full suite, fallback a suite completa si 0 tests matched                    | ci.yml test-unit-client/server       |
| Flaky quarantine           | .github/flaky-quarantine.yml + quarantine-exclude.mjs                                      | ci.yml test-unit-\*                  |
| Smart test ordering        | Fail-first sequencer (vitest.sequencer.js), TTFF/first-fail metric, order-dependence audit | docs/learning/smart-test-ordering.md |
| Test sharding              | Vitest --shard, matrix fan-out (ci-dag-gaps-implementation)                                | ci.yml test-unit-\*                  |
| Coverage merge gate        | vitest merge-reports para sharding                                                         | ci.yml                               |
| Property-Based Testing     | fast-check, .properties.unit.test pattern                                                  | apps/\*/package.json                 |
| Contract testing           | Pact consumer/provider + vitest.pact.config.js                                             | apps/\*/package.json                 |
| Mutation testing (PR)      | Stryker --incremental --mutate file:lines, PR comment                                      | mutation-pr.yml                      |
| Snapshot testing           | test:snapshot/test:snapshot:refresh + nightly drift detection                              | nightly-full-suite.yml               |
| Test retry                 | retry: 2 + vitest-flaky-reporter.mjs                                                       | vitest.config.\*                     |
| Per-test timeout           | testTimeout: 30000, hookTimeout, teardownTimeout                                           | vitest.config.\*                     |
| Async leak detection       | detectAsyncLeaks: true, logHeapUsage: true (parcial)                                       | vitest.config.\*                     |
| MSW for API mocking        | Mock Service Worker para tests de integración                                              | apps/client                          |

#### Distinción: Testing Library vs Vitest Snapshot

Testing Library (@testing-library/react, @testing-library/user-event, @testing-library/jest-dom) y Vitest snapshot son complementarios pero tienen roles distintos:

| Herramienta                                   | Que hace                                                                                  | API de snapshot                            |
| --------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------ |
| Testing Library (@testing-library/react)      | Renderiza componentes React y produce el DOM (render, screen, fireEvent, waitFor, within) | No tiene API de snapshot                   |
| Testing Library (@testing-library/user-event) | Simula interacciones de usuario (click, type, select)                                     | No tiene API de snapshot                   |
| Testing Library (@testing-library/jest-dom)   | Matchers adicionales (toBeInTheDocument, toHaveClass, toBeVisible)                        | No tiene API de snapshot                   |
| Vitest                                        | Ejecuta tests y captura snapshots del DOM renderizado                                     | toMatchSnapshot(), toMatchInlineSnapshot() |

Un test tipico combina ambos:

```jsx
import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';

describe('MyComponent', () => {
  it('renders correctly', () => {
    const { container } = render(<MyComponent />);
    expect(container).toMatchSnapshot();
  });
});
```

En el diagrama 23.3:

- Linea 3577 (caja TESTING, Stage 2): Snapshot Tests (Vitest) - los snapshots son de Vitest
- Linea 3782 (caja TESTING, Stage 4): Component Tests (Testing Library/Vitest) - Testing Library renderiza + Vitest ejecuta

#### Traps de Vitest que evitamos correctamente

1. Results cache en CI: No cacheamos results cache (reordena tests, señal no-determinista)
2. vi.mock cache poisoning: Documentado incidente 2026-10-03; isolate: true por defecto
3. Empty matrix en GHA: Fallback empty-diff en test-discovery para evitar matrix vacío
4. Flaky test auto-restore: Quarantine requiere verificación humana (no auto-restore a 7 días)

---

#### Gaps identificados (research 2026-12-26)

##### P0 — CI runs serializados: maxWorkers: 1 (IMPLEMENTADO)

**Qué es:** Ambos configs fuerzan maxWorkers: 1 en CI, serializando toda la ejecución. Vitest 5 (v5.0.0 Sep 2026) entrega paralelización mejorada (pool: threads más rápido que forks, shared Vite server para inline projects, fewer worker round-trips).

**Por qué no lo tenemos:** Configuración legacy de maxWorkers: 1, probablemente para evitar race conditions en tests con estado compartido.

**Qué se implementaría:**

- Actualizar Vitest a v5.1.2+ (prerequisito: Node >=22.12, Vite >=6.4, 65 breaking changes)
- Cambiar maxWorkers: 1 a pool: 'threads' con workers múltiples
- Gated por vitest doctor y métricas de duración antes de activar
- Mantener isolate: true por defecto

**Por qué implementarlo:** Single-worker CI es el costo dominante de wall-clock. La paralelización es el lever de mayor ROI. Vitest 5 existe precisamente para esto.

**Estado de implementación:** `pool: 'threads'`, `maxWorkers: 2` en CI y `isolate: true` en ambos configs; `vitest doctor` ejecutado (task 2.1). Nota local: en la máquina de desarrollo `threads` midió más lento que `forks` y `vitest bench` se cuelga con `threads`, por lo que la comparación definitiva de duración queda pendiente en CI (task 2.5).

**Prioridad:** P0 — alto valor, medio riesgo (65 breaking changes).

---

##### P0 — Vitest 4 a 5 upgrade (IMPLEMENTADO)

**Qué es:** Actualizar de Vitest v4.1.12 a v5.1.2+. v5 tiene 65 breaking changes pero entrega paralelización mejorada, fsModuleCache estable, --last-failed, bench rewrite y vitest doctor.

**Por qué no lo tenemos:** No se ha priorizado el upgrade. v4 sigue funcionando.

**Qué se implementaría:**

- Actualizar vitest a v5.1.2+ en package.json (root, client, server)
- Verificar compatibilidad con Node >=22.12 y Vite >=6.4
- Corregir 65 breaking changes
- Validar suite completa

**Por qué implementarlo:** Prerequisito para la paralelización (P0) y para fsModuleCache, --last-failed, bench rewrite.

**Prioridad:** P0 — prerequisito.

---

##### P1 — Transform-cache CI caching (IMPLEMENTADO)

**Qué es:** Cachear node_modules/.vite (Vite transform cache) keyed on hashFiles('package-lock.json') con restore-keys. La línea exclude: node_modules/.cache/vitest en setup-monorepo es no-op (actions/cache no soporta exclude).

**Por qué no lo tenemos:** La configuración actual cachea node_modules pero no el cache de Vite transforms. La línea de exclude es un no-op que da falsa sensación de caching.

**Qué se implementaría:**

- Eliminar la línea exclude: node_modules/.cache/vitest (no-op)
- Agregar step de cache de node_modules/.vite keyed on hashFiles('\*\*/package-lock.json') con restore-keys
- NO cachear results cache (reordena tests, señal no-determinista)

**Por qué implementarlo:** Bajo costo, win comprobado (BuildPulse Vitest cache guide 2026-06). El cache de transforms es determinista (keyed on lockfile).

**Prioridad:** P1 — bajo costo, win comprobado.

---

##### P1 — Flaky auto-detection cross-run (IMPLEMENTADO — detección + propuesta por PR bot, merge humano)

**Qué es:** Detección cross-run de tests flaky (mismo SHA, outcomes flippantes) con auto-quarantine por failure-rate policy. La industry baseline (BuildPulse, Trunk, Datadog Test Optimization) es detección cross-run con auto-quarantine.

**Por qué no lo tenemos:** La quarantine es YAML manual (.github/flaky-quarantine.yml). No hay detección cross-run ni auto-quarantine.

**Qué se implementaría:**

- Extender flaky-metric.mjs para comparar outcomes del mismo test en múltiples runs del mismo commit SHA
- Auto-quarantine: agregar a quarantine.yml si failure-rate >=3 en 5 runs
- Auto-move to Fixed: remover de quarantine si pasa en N runs consecutivos
- Generar reporte de tests flaky en cada run (artifact)

**Por qué implementarlo:** La quarantine manual no escala. La industry baseline es auto-detection con JUnit XML (que ya emitimos). BuildPulse/Trunk/Datadog soportan GitHub Actions + JUnit.

**Prioridad:** P1 — industry baseline; ya emitimos JUnit.

---

##### P1 — Async leak detection (IMPLEMENTADO)

**Qué es:** Activar detectAsyncLeaks: true y logHeapUsage: true en configs de CI. Agregar heap-based retention assertions con @memlab/core (tagObject + hasObjectWithTag).

**Por qué no lo tenemos:** Los flags existen en config pero solo why-is-node-running es un script manual de debug.

**Qué se implementaría:**

- Activar detectAsyncLeaks: true y logHeapUsage: true en configs de CI
- Instalar @memlab/core como devDependency
- Crear tests de retención con tagObject + hasObjectWithTag para componentes críticos

**Por qué implementarlo:** Config-only, bajo riesgo. Detecta bug class que el reporter solo insinúa. @memlab/core proporciona assertions de retención.

**Estado de implementación:** `detectAsyncLeaks: true` y `logHeapUsage: true` activos en ambos configs; `@memlab/core` instalado y test de retención en `use-toast.unit.test.js`. Nota: `detectAsyncLeaks` reporta leaks de handles Prisma en 8 ficheros unit del server (advisory, exit 0).

**Prioridad:** P1 — config-only, bajo riesgo.

---

##### P2 — Benchmark regression gate (IMPLEMENTADO — FASE 1 advisory)

**Qué es:** Crear .bench.\* files con baselines commiteadas. Gate nightly non-blocking a blocking tras calibración. Vitest 5 reescribió benchmarking (bench fixture, writeResult, bench.compare).

**Por qué no lo tenemos:** No hay archivos .bench.\* en el repositorio.

**Qué se implementaría:**

- Crear archivos .bench.ts para componentes críticos de performance
- Commitear baselines con writeResult/bench.from()
- Crear job de benchmark en ci.yml (nightly, non-blocking)
- Calibrar threshold y cambiar a blocking tras validación

**Por qué implementarlo:** Solo si performance importa al dominio. Vitest 5 bench baseline pattern está listo.

**Prioridad:** P2 — solo si performance importa.

---

##### P2 — Vitest Browser Mode (IMPLEMENTADO — advisory)

**Qué es:** Configurar Vitest Browser Mode con @vitest/browser-playwright para componentes DOM-heavy que jsdom sub-testea (focus, overlays, eventos reales).

**Por qué no lo teníamos:** Client era jsdom-only. No había configuración de Browser Mode.

**Qué se implementó (change `ci-unit-test-optimization`):**

- `@vitest/browser-playwright` instalado como devDependency
- `apps/client/vitest.browser.config.js` selectivo: solo `src/**/*.browser.test.{js,jsx}` en Chromium; el resto sigue en jsdom (`vitest.config.js`)
- Job `browser-mode-tests` en `ci.yml`, advisory (`continue-on-error: true`) hasta calibración
- Primer test: `src/components/ui/dialog.browser.test.jsx`

**Estado:** implementado en FASE advisory. Los items restantes del change están en `openspec/changes/ci-unit-test-optimization/tasks.md`.

### 4.17 Snapshot Tests (Vitest) — capacidades implementadas y gaps identificados (research 2026-12-26)

**Capa:** L3 (infraestructura del pipeline) · **No es check de governance por sí mismo**

#### Capacidades Snapshot Tests ya implementadas

Nuestro pipeline de snapshot testing (Vitest v5.1.2, 87 componentes snapshotted: 37 inline F1 + 20 externo F2 + 26 inline F3 + 4 gap candidates) implementa una política formalizada y auditable:

| Capacidad               | Implementación                                                                                                                                           | Referencia                                     |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Snapshot configuration  | test.snapshotFormat (maxOutputLength: 25000), test.update: 'none' en CI / 'new' local, custom serializers de campos volátiles                            | apps/client/vitest.config.js                   |
| Snapshot update scripts | test:snapshot (--update=new), test:snapshot:refresh (-u)                                                                                                 | apps/client/package.json:30-31                 |
| CI gates                | snapshot-update-gate (BLOCKING) + client-snapshot-size (BLOCKING) + snapshot-pr-diff (sticky comment) + snapshot-coverage (ratchet)                      | ci.yml (PREBUILD snapshot hygiene)             |
| Nightly drift           | nightly-snapshot-drift (refresca en checkout disposable, falla si drift)                                                                                 | nightly-full-suite.yml:229                     |
| Determinism             | CI: pool 'threads' + maxWorkers 2, isolate: true; custom serializers para volátiles; frozen fixtures, vi.setSystemTime, i18n fixed to 'en', MSW per-test | vitest.config.js                               |
| Spec formalizada        | client-snapshot-testing (16 requirements)                                                                                                                | openspec/specs/client-snapshot-testing/spec.md |
| Matcher                 | toMatchSnapshot() (externo .snap) + toMatchInlineSnapshot() (inline) + toMatchTableSnapshot() (subtree F2)                                               | apps/client/src/test/matchers                  |
| Rendering               | @testing-library/react para render, Vitest para snapshot capture                                                                                         | apps/client/src                                |

#### Distinción: Testing Library vs Vitest Snapshot

Testing Library (@testing-library/react, @testing-library/user-event, @testing-library/jest-dom) y Vitest snapshot son complementarios pero tienen roles distintos:

| Herramienta                                   | Qué hace                                                                                  | API de snapshot                            |
| --------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------ |
| Testing Library (@testing-library/react)      | Renderiza componentes React y produce el DOM (render, screen, fireEvent, waitFor, within) | No tiene API de snapshot                   |
| Testing Library (@testing-library/user-event) | Simula interacciones de usuario (click, type, select)                                     | No tiene API de snapshot                   |
| Testing Library (@testing-library/jest-dom)   | Matchers adicionales (toBeInTheDocument, toHaveClass, toBeVisible)                        | No tiene API de snapshot                   |
| Vitest                                        | Ejecuta tests y captura snapshots del DOM renderizado                                     | toMatchSnapshot(), toMatchInlineSnapshot() |

Un test típico combina ambos: Testing Library renderiza el componente, Vitest captura el snapshot.

En el diagrama 23.3:

- Línea 3577 (caja TESTING, Stage 2): Snapshot Tests (Vitest) — los snapshots son de Vitest
- Línea 3782 (caja TESTING, Stage 4): Component Tests (Testing Library/Vitest) — Testing Library renderiza + Vitest ejecuta

---

#### Gaps identificados (research 2026-12-26)

##### P1 — PR snapshot-diff comment (implementado en `ci-snapshot-test-optimization`)

**Qué es:** Sticky PR comment con el diff de snapshots (.snap + inline) vs merge-base, listando entries added/modified/removed por componente. No existe herramienta off-the-shelf para Vitest inline snapshots (qain/emdash/agentsnap solo cubren .snap externos).

**Qué se implementaría:**

- Script `scripts/ci/snapshot-pr-diff.mjs` que diffee .snap files e inline snapshots vs merge-base
- Publicación/actualización de sticky PR comment (actions/github-script o gh)
- Job en ci.yml para PRs de cliente

**Por qué implementarlo:** Bajo esfuerzo (script propio, matches existing gate culture), cierra el mayor gap de review-visibility. No requiere nuevas dependencias ni conflictos con gates existentes.

**Prioridad:** P1 — bajo esfuerzo, alto valor.

---

##### P1 — Snapshot coverage metric + ratchet gate (implementado en `ci-snapshot-test-optimization`)

**Qué es:** Métrica de % componentes snapshotted con ratchet gate. Enumera componentes → grep snapshot assertions → emite % + ratchet gate. No existe herramienta estándar.

**Qué se implementaría:**

- Script `scripts/ci/snapshot-coverage.mjs` que enumere componentes y detecte snapshot assertions
- Gate que falla si % < ratchet floor (versionado, no puede decrecer sin aprobación)
- Reutiliza template de `client-snapshot-size`

**Por qué implementarlo:** Da al spec un target medible. Respaldado por estudio empírico 2026 (arXiv 2610.29549): suites con snapshots detectan >1.3x más mutants.

**Prioridad:** P1 — da target medible al spec.

---

##### P1 — ARIA snapshots (implementado advisory en `ci-snapshot-test-optimization`)

**Qué es:** Playwright `toMatchAriaSnapshot()` (v1.60+) para a11y regression protection. Asserta el accessibility tree (YAML) en lugar de raw HTML. Determinístico (texto, no pixels).

**Qué se implementaría:**

- Tests ARIA en apps/e2e con toMatchAriaSnapshot() para componentes críticos
- Advisory (non-blocking) inicialmente, blocking tras calibración

**Por qué implementarlo:** Closes a11y + snapshot gaps en un solo patrón. Complementa accessibility-review skill. Playwright ya instalado.

**Prioridad:** P1 — a11y regression protection determinística.

---

##### P1 — Vitest 5 upgrade (implementado en `ci-unit-test-optimization`)

**Qué es:** Actualizar a Vitest v5.1.2+ como prerequisito para VRT built-in (toMatchScreenshot) y custom matchers API.

**Qué se implementaría:**

- Actualizar vitest a v5.1.2+
- Auditar snapshot churn (pretty-format replaces loupe → snapshots pueden cambiar)
- Verificar unawaited toMatchFileSnapshot/resolves ahora fallan
- Verificar .vitest/ artifact paths

**Por qué implementarlo:** Prerequisito para VRT built-in y custom serializers. v5 tiene breaking changes que afectan snapshots.

**Prioridad:** P1 — prerequisito para P2.

---

##### P2 — Visual Regression Testing (VRT) pilot (reutiliza la infraestructura VRT existente)

**Qué es:** Playwright `toHaveScreenshot()` para un subset de componentes críticos, advisory primero.

**Qué se implementaría:**

- Tests VRT en apps/e2e para componentes críticos
- Baselines en Docker (determinism)
- Threshold tolerante inicialmente, tightening tras calibración

**Por qué implementarlo:** Cheapest VRT path (Playwright ya instalado). Patrón advisory→blocking calibración ya establecido.

**Prioridad:** P2 — requiere Vitest 5 upgrade (P1) primero.

---

##### P2 — Custom serializers (implementado en `ci-snapshot-test-optimization`)

**Qué es:** `expect.addSnapshotSerializer()` para strip volatile fields (ids, timestamps, random keys) en serialization time.

**Qué se implementaría:**

- Serializers en apps/client/src/test/serializers/ para campos comunes
- Configurar en vitest.config.js via snapshotSerializers

**Por qué implementarlo:** Ataca la causa raíz de las constraints de determinism (fixture freezing). Habilita paralelismo futuro.

**Prioridad:** P2 — reduce fixture-freezing burden.

---

##### P2 — Subtree custom matchers (implementado en `ci-snapshot-test-optimization`)

**Qué es:** `Snapshots` composable para matchers de dominio que capturen solo subárboles (e.g., `<table>`).

**Qué se implementaría:**

- Matcher `toMatchTableSnapshot()` que captura solo el subtree de `<table>`
- Aplicar a datatables (F2 set) para reducir tamaño de snapshots

**Por qué implementarlo:** Alimenta la deuda de remediation (19 inline >50 líneas, 74 .snap entries). Snapshots más pequeños son más revisables.

**Prioridad:** P2 — alimenta deuda de remediation.

---

##### P3 — No se implementan ahora (y por qué)

- **"Unexplained snapshot update" check (P3):** Se solapa con review humano una vez que P1 (PR diff comment) esté. Gate barato, pero bajo valor marginal.
- **Locale/viewport snapshot matrix (P3):** Riesgo real (expansión de texto) pero valor limitado sin VRT. Hacer después de P2 (VRT pilot).
- **Snapshot update bot (P3):** Conflicto deliberado con `snapshot-update-gate` (el gate prohíbe exemptions por label/env-var). Requiere amendment del spec. Chromatic (SaaS) es la alternativa.
- **Global parallelism (P3):** Win de performance pero riesgo de determinism. Medir primero (ya documentado en ci-unit-test-optimization).
- **Monorepo shared snapshots (Low):** Solo hay un client app que snapshotea. Acoplamiento prematuro.
- **RSC snapshot testing (Non-goal):** No aplicable — Vite SPA, no Server Components.

#### Comparación con otras herramientas

| Herramienta | Capacidad distintiva que no tenemos                                                 | Vale la pena?         |
| ----------- | ----------------------------------------------------------------------------------- | --------------------- |
| Vitest 5    | toMatchScreenshot, custom matchers API, fsModuleCache, --last-failed, vitest doctor | Si (P1, prerequisito) |

---

#### Referencias

1. https://vitest.dev/guide/snapshot
2. https://vitest.dev/guide/migration
3. https://vitest.dev/guide/browser/visual-regression-testing
4. https://vitest.dev/guide/browser/aria-snapshots
5. https://playwright.dev/docs/test-snapshots (toHaveScreenshot)
6. https://playwright.dev/docs/api/class-pageassertions (toMatchAriaSnapshot, v1.60)
7. https://shinyaigeek.github.io/qain/docs/github-action.html
8. https://arxiv.org/pdf/2610.29549 (On the Effectiveness of Snapshot Testing, 2026)
9. https://raw.githubusercontent.com/primer/react/main/contributor-docs/adrs/adr-011-snapshot-tests.md

#### Decisiones de implementacion (2026-12-26)

Se decidio implementar los siguientes gaps en el change ci-snapshot-test-optimization (OpenSpec):

| Orden | Gap                      | Prioridad | Que se implementa                               | Por que                                     |
| ----- | ------------------------ | --------- | ----------------------------------------------- | ------------------------------------------- |
| 1     | Vitest 5 upgrade         | P1        | Actualizar a v5.1.2+, auditar snapshot churn    | Prerequisito para VRT y custom matchers     |
| 2     | PR snapshot-diff comment | P1        | Script snapshot-pr-diff.mjs + sticky PR comment | Bajo esfuerzo, alto valor review-visibility |
| 3     | Snapshot coverage metric | P1        | Script snapshot-coverage.mjs + ratchet gate     | Da target medible al spec                   |
| 4     | ARIA snapshots           | P1        | Playwright toMatchAriaSnapshot en e2e           | a11y regression protection deterministica   |
| 5     | Custom serializers       | P2        | Serializers para volatile fields                | Reduce fixture-freezing burden              |
| 6     | Subtree custom matchers  | P2        | Snapshots composable para oversized snapshots   | Alimenta deuda de remediation               |
| 7     | VRT pilot                | P2        | Playwright toHaveScreenshot advisory a blocking | Cheapest VRT path                           |

**No se implementan ahora (y por que):**

- **Unexplained snapshot update check (P3):** Se solapa con review humano una vez que P1 (PR diff comment) este. Gate barato, bajo valor marginal.
- **Locale/viewport snapshot matrix (P3):** Riesgo real (expansion de texto) pero valor limitado sin VRT. Hacer despues de P2 (VRT pilot).
- **Snapshot update bot (P3):** Conflicto deliberado con snapshot-update-gate. Requiere amendment del spec. Chromatic (SaaS) es la alternativa.
- **Global parallelism (P3):** Win de performance pero riesgo de determinism. Medir primero.
- **Monorepo shared snapshots (Low):** Solo hay un client app que snapshotea. Acoplamiento prematuro.
- **RSC snapshot testing (Non-goal):** No aplicable — Vite SPA, no Server Components.
  | Playwright toHaveScreenshot | VRT con maxDiffPixelRatio, mask, baseline-in-Docker | Si (P2, cheapest VRT path) |
  | Playwright toMatchAriaSnapshot | ARIA tree snapshots (YAML), deterministico a11y regression | Si (P1) |
  | qain / emdash / agentsnap | Sticky PR comment diffing snapshot baselines vs merge-base | Si (P1, build our own) |
  | Chromatic | Side-by-side diff, accept/reject per snapshot, review gate on PR | Alternativa SaaS (P3) |
  | Custom serializers | Strip volatile fields at serialization time | Si (P2) |

#### Implementación 2026-12-26 (`ci-snapshot-test-optimization`)

| Gap                | Implementación                                                                                                                      | Verificación                                                     |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Vitest 5 upgrade   | `vitest@5.1.2` ya activo; auditoría de churn sin cambios en snapshots existentes                                                    | suite client 148 files / 361 tests PASS; sin `.snap` modificados |
| PR snapshot-diff   | `scripts/ci/snapshot-pr-diff.mjs` + job `snapshot-pr-diff` (sticky comment, actualiza sin duplicar, omite si no hay cambios)        | unit tests `snapshot-pr-diff.test.mjs`                           |
| Snapshot coverage  | `scripts/ci/snapshot-coverage.mjs`, ratchet floor 93.5%, job `snapshot-coverage`                                                    | 88/94 = 93.62% PASS; unit tests                                  |
| ARIA snapshots     | `e2e/tests/aria/aria.spec.js`, config `playwright.aria.config.js`, job `aria-snapshots` advisory                                    | 2 ARIA snapshots generados y PASS locales                        |
| Custom serializers | `apps/client/src/test/serializers/volatileFields.js` vía `snapshotSerializers`                                                      | 4 unit tests; snapshots existentes sin cambios                   |
| Subtree matcher    | `toMatchTableSnapshot` en `apps/client/src/test/matchers/tableSnapshot.js`, aplicado a los 20 Datatables F2                         | 148 files PASS; entradas F2 ≤40 líneas                           |
| VRT pilot          | Reutiliza `playwright.visual.config.js` / `e2e/tests/visual/visual.spec.js` (baselines Linux en Docker); no se crea config paralela | Job `visual-regression` existente (blocking calibrado)           |
| `maxOutputLength`  | Reconciliado a 25000 en config y spec `client-snapshot-testing`                                                                     | `openspec validate`                                              |

**Verificación CI-only pendiente:** comentario real en un PR de prueba (task 2.5), ARIA en PR (4.3), VRT en PR (7.4) y pipeline completo en PR (9.5).
