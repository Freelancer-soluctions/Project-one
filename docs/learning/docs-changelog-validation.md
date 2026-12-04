# Validación de documentación y CHANGELOG (markdownlint / vale)

Referencia canónica del gate de documentación del repo (change `docs-changelog-validation`). Describe **lo
implementado**, no una propuesta: cada archivo, script y job citado aquí existe y se comporta como se indica.
Verificado el 2026-12-03.

## 1. Estado implementado

| Capa         | Artefacto                                                               | Estado                                                                                     |
| ------------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Config lint  | `.config/.markdownlint.json` + `.config/.markdownlintignore`            | Activa. Fuente única para local, hooks y CI                                                |
| Config prosa | `.config/.vale.ini` + `.github/styles/config/vocabularies/ProjectOne/`  | Activa en fase 1 (integridad de parseo + repeticiones; ver §5)                             |
| Scripts      | `docs:lint`, `docs:check`, `docs:vale` (`package.json`)                 | Activos                                                                                    |
| Pre-commit   | `.husky/pre-commit` → `npm run docs:lint` (auto-fix, **advisory**)      | Activo                                                                                     |
| Pre-commit   | `lint-staged` `*.{md,mdx}`: prettier → markdownlint --fix → vale        | Activo                                                                                     |
| Pre-push     | `.husky/pre-push` → `docs:check` y `mise exec -- npm run docs:vale`     | **Bloqueante**                                                                             |
| CI           | job `docs-validation` en `ci.yml` (substage 2B) + `needs` del agregador | markdownlint bloqueante; vale `continue-on-error: true` (advisory)                         |
| Deuda        | `docs-normalize` (change aparte)                                        | Normalización del inventario legacy: `docs:check` sigue en rojo hasta que se complete (§7) |

**Paths**: toda la configuración de tooling vive en `.config/` (convención del repo: `eslint.config.js` en raíz,
pero JSON/INI de herramientas en `.config/`), no en la raíz como planteaba la investigación inicial.

**No existe `CHANGELOG.md` en la raíz.** El changelog real es `docs/product/changelog.md` (Keep-a-Changelog); los
globs de `docs:*`, `lint-staged` y el job apuntan a `docs/**/*.md` + `docs/*.md`.

## 2. Por qué markdownlint + vale

`markdownlint-cli` valida **estructura y formato** del Markdown (reglas MD001–MD062): encabezados, listas, tablas,
lenguaje obligatorio en bloques de código, longitud de línea, espacios en tablas. No analiza prosa.

`vale` valida **prosa y escritura**: ortografía, repeticiones, capitalización, terminología. No valida estructura de
Markdown.

Son complementarios: markdownlint garantiza que un doc se renderiza igual en GitHub y en un PR; vale apunta a la
calidad del texto. Prettier no cubre ninguno de los dos (solo formatea y con `proseWrap: preserve` no reescribe
líneas).

Referencias: [markdownlint-cli](https://github.com/DavidAnson/markdownlint-cli) ·
[vale](https://vale.sh/docs/) · [estilos y vocabularios](https://vale.sh/docs/topics/styles/).

`markdownlint-cli2` se descartó: no soporta `.markdownlintignore` (habría que duplicar la lista de exclusiones en
`ignores` del JSONC).

## 3. Herramientas: versión e instalación

| Herramienta           | Versión                  | Instalación                                                              | Notas                                                                                                       |
| --------------------- | ------------------------ | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `markdownlint-cli`    | `0.50.0` (devDependency) | `npm ci` (viene del lockfile)                                            | Soporta `.markdownlintignore` y `--fix` en las reglas arreglables (MD004, MD007, MD009, MD012, MD030, …)    |
| `vale`                | `3.22.0`                 | `mise install --locked` (`mise.toml`: `"aqua:vale-cli/vale" = "3.22.0"`) | NO es devDependency: el paquete npm `vale` está huérfano desde 2023. En CI se instala desde GitHub Releases |
| `prettier`            | (devDependency)          | `npm ci`                                                                 | Formatea Markdown; `proseWrap: preserve` evita el choque con MD013                                          |
| `@stoplight/spectral` | —                        | —                                                                        | No aplica: Spectral valida OpenAPI, no prosa                                                                |

Instalación local de vale (task 1.2):

```bash
mise install --locked          # instala vale 3.22.0 (+ resto del toolchain pineado)
mise exec -- vale --version    # vale version 3.22.0
mise exec -- npm run docs:vale # mismo comando que el hook pre-push
```

`mise.lock` garantiza el checksum de la release: si `vale` no está instalado, `mise exec -- vale` falla con un
mensaje explícito en vez de ejecutar una versión distinta.

## 4. Configuración de markdownlint

### 4.1 `.config/.markdownlint.json` (real)

```json
{
  "default": true,
  "MD013": {
    "line_length": 120,
    "tables": false,
    "code_blocks": false
  },
  "MD033": false,
  "MD041": false,
  "MD024": {
    "siblings_only": true
  },
  "MD036": false
}
```

Decisiones (y por qué se separan de la investigación inicial):

- **JSON estricto**: markdownlint-cli **ignora en silencio** un JSON inválido y cae a los defaults (MD013 a 80
  columnas). Un JSON con comentarios produjo ~5.9k violaciones fantasma en el PR #133; el archivo no lleva
  comentarios y el gate corre con `--config` explícito.
- **MD013 a 120, con `tables: false` y `code_blocks: false`**: las tablas de referencia y los snippets de los cursos
  superan 120 sin ser prosa. Prettier con `proseWrap: preserve` no reescribe párrafos, así que MD013 es la única
  validación de longitud real.
- **MD033 (`inline HTML`) desactivado** en lugar de `allowed_elements`: el corpus usa `<br>`, `<img>`, `<details>`,
  `<sub>` y badges en una decena de formatos; una allowlist generaría mantenimiento sin señal.
- **MD041 (`first-line-heading`) desactivado**: varios docs heredados empiezan con un bloque de cita o una tabla.
- **MD024 `siblings_only`**: los currículos de `docs/learning/` repiten títulos ("Objetivo") bajo secciones
  distintas, lo cual es legítimo.
- **MD036 (`emphasis-used-instead-of-heading`) desactivado**: los docs usan `**Concepto:**` como etiqueta de lista,
  no como heading.
- **MD052 se mantiene activo**: detecta referencias `[1][2]` sin definición, un defecto real de render que el
  inventario legacy tiene en los templates de `docs/requirements-engineering/`.

### 4.2 `.config/.markdownlintignore` (real)

Exclusiones legítimas (nunca código fuente ni docs de producto):

```gitignore
node_modules/
dist/
build/
coverage/
storybook-static/
.github/styles/           # estilos de vale, no son docs
reports/
package-lock.json
apps/server/prisma/generated/
```

Históricamente hubo además un bloque de **grandfathering** (67 entradas bajo `docs/`) que documentaba la estrategia de
adopción: el gate nace exigente sobre un corpus legacy con ~6k violaciones, así que cada archivo entraba en la lista al
adoptar el gate y salía **cuando se normalizaba** con `npm run docs:lint` + revisión manual. El change `docs-normalize`
normalizó el inventario completo y lo retiró: el `.markdownlintignore` ya solo contiene exclusiones que no son
documentación fuente, así que cualquier `.md` de `docs/` con hallazgos es un fallo real (§7).

### 4.3 Lección de upgrade `markdownlint-cli` 0.45.0 → 0.49.1: MD060 y tablas rotas

Durante el bump (triage de `npm audit`, change `sca-lockfile-compliance`) apareció la regla nueva MD060 y un pico de
violaciones:

| Métrica                                  | 0.45.0 | 0.49.1 sin remediar | 0.49.1 tras remediación |
| ---------------------------------------- | ------ | ------------------- | ----------------------- |
| Total violaciones                        | 6557   | 8106                | 5643                    |
| MD060 `table-column-style` (regla nueva) | n/a    | 1500 (36 archivos)  | 0                       |
| MD013                                    | 3887   | 3936                | 3891                    |
| Resto (MD034/040/032/031/022/…)          | —      | idénticas           | idénticas               |

MD060 no era ruido: ~18 tablas interrumpían un párrafo sin línea en blanco y **GFM no permite esa interrupción**, así
que se renderizaban rotas en GitHub. El tokenizador de markdownlint las detectaba, prettier no las normalizaba.

Lecciones accionables:

- Comparar **por regla** (`grep -oE 'MD[0-9]+' | sort | uniq -c`), no solo el total: el delta mezcla reglas nuevas con
  churn del tokenizador.
- Esperar churn de MD013 aunque ninguna línea cambie (depende del contexto de tabla/cita que decide el tokenizador).
- Antes de desactivar una regla nueva, auditar una muestra: en este caso las violaciones eran defectos reales de
  render y no hizo falta ninguna excepción.

## 5. Configuración de vale

### 5.1 `.config/.vale.ini` (real)

```ini
StylesPath = ../.github/styles
MinAlertLevel = error
Vocab = ProjectOne

[*.{md,mdx}]
BasedOnStyles = Vale
Vale.Spelling = NO
Vale.Terms = NO
BlockIgnores = (?s)\A---\n.*?\n---\n
```

`StylesPath` es relativo al `.ini` (de ahí `../.github/styles`). No se usan `Packages` remotos: los estilos son
locales y deterministas, así que **`vale sync` no hace falta** en local ni en CI (y de ahí que `docs:sync` no exista).

### 5.2 Qué valida hoy y qué está desactivado (y por qué)

- **`Vale.Spelling = NO`**: Vale core no incluye diccionario español. Activado, marcaba **132.749 errores en 181
  archivos** — todas las palabras del corpus, incluidas «de», «la», «que». Un gate así no puede pasar nunca. Para
  activarlo hace falta un diccionario Hunspell `es_ES` (`config/dictionaries/`) y un `Vocab` enorme de términos
  técnicos.
- **`Vale.Terms = NO`**: el vocabulario (`accept.txt`) fuerza la forma canónica, pero el corpus usa **las dos**: prosa
  con nombre propio (`GitHub`, `PostgreSQL`, `OpenSpec`) y código/URL en minúsculas (`github.com`, `json`, `ci.yml`).
  Con el vocabulario actual son **4.946 hallazgos de capitalización** (`Use 'github' instead of 'GitHub'`), no de
  contenido. Se activa cuando exista política de casing (accept con la forma canónica + reject de variantes) y la
  deuda esté normalizada; el `Vocab` queda declarado para cuando `Spelling` tenga diccionario.
- **Lo que sí queda activo**: `Vale.Repetition` (detecta «the the», `output output`) y el **parseo del front-matter**,
  que es lo que abortaba el run con `E201` (§5.3). `docs:vale` recorre 181 archivos y sale en 0 con este alcance.

### 5.3 E201: el front-matter malformado abortaba todo el run

Síntoma: `vale --minAlertLevel=error docs/` moría en el primer archivo con

```text
E201 Invalid value [docs/backend/api-rest-design-analysis.md:1:1]
   1* ---
yaml: line 7: mapping values are not allowed in this context
```

Vale interpreta un `---` inicial como front-matter YAML; si el bloque no parsea, **aborta la ejecución completa**
(no es un hallazgo de prosa, es un error de herramienta) y ningún otro archivo se valida. `BlockIgnores` no lo evita:
el parseo ocurre antes. Dos archivos tenían el delimitador abierto sin cierre válido
(`docs/backend/api-rest-design-analysis.md`, `docs/opencode/agent-architecture-analysis.md`); se eliminó la línea
`---` inicial y el run volvió a completar.

Regla: un `---` en la primera línea de un `.md` **es** front-matter para vale. Si se quiere una regla horizontal,
usar `***` o dejarla una línea más abajo.

### 5.4 Por qué no `vale-action`

Añade una capa de anotación de PR con su propia política de severidades y un `onlyAnnotateModifiedLines` que oculta
deuda; el script (`npm run docs:vale`) es reproducible en local, en los hooks y en CI con la misma config. La release
se instala pineada desde GitHub (`v3.22.0`) en el job y vía `mise` en local.

## 6. Shifting-left: hooks y `lint-staged`

### 6.1 `lint-staged` (`package.json`)

```json
"*.{md,mdx}": [
  "prettier --write",
  "markdownlint --fix --config .config/.markdownlint.json --ignore-path .config/.markdownlintignore",
  "mise exec -- vale --config .config/.vale.ini --minAlertLevel=error"
]
```

Orden: prettier formatea → markdownlint repara lo arreglable → vale reporta (vale no tiene `--fix`). El hook no se
queda con archivos sin stagear porque cada paso reescribe el archivo staged.

### 6.2 `pre-commit` (advisory) y `pre-push` (bloqueante)

- `pre-commit`: `npm run docs:lint` (con `--fix`) e imprime el resultado; un fallo **no** aborta el commit — la
  intención es que el árbol se vaya autocorrigiendo, no bloquear commits por deuda legacy.
- `pre-push`: `npm run docs:check` (sin `--fix`) y `mise exec -- npm run docs:vale`, ambos **bloqueantes**. Es la
  misma puerta que CI: lo que pasa aquí pasa el job.

## 7. CI: job `docs-validation`

`.github/workflows/ci.yml`, substage 2B (junto a `api-contract`/`validate-pipeline`), listado en `needs` de
`prebuild-quality-complete`:

```yaml
docs-validation:
  if: github.event_name == 'pull_request'
  name: 'Quality: Docs Validation'
  needs: repo-discovery
  runs-on: ubuntu-latest
  timeout-minutes: 5
  permissions:
    contents: read
  steps:
    - uses: actions/checkout@<sha> # v5
      with:
        persist-credentials: false
    - uses: ./.github/actions/setup-monorepo
    - name: Lint markdown structure (markdownlint)
      run: npm run docs:check
    - name: Install Vale (pinned)
      continue-on-error: true
      run: |
        curl -fsSL -o "$RUNNER_TEMP/vale.tar.gz" \
          https://github.com/errata-ai/vale/releases/download/v3.22.0/vale_3.22.0_Linux_x86_64.tar.gz
        tar -xzf "$RUNNER_TEMP/vale.tar.gz" -C "$RUNNER_TEMP" vale
        echo "$RUNNER_TEMP" >> "$GITHUB_PATH"
    - name: Lint prose (vale, advisory)
      continue-on-error: true
      run: npm run docs:vale
      env:
        VALE_CONFIG_PATH: .
    - name: Publish docs lint summary
      if: always()
      run: ... # publica el conteo de markdownlint en el job summary
```

- **markdownlint es bloqueante**: no hay `continue-on-error`, y el job está en `needs` del agregador, así que un
  hallazgo tumba `Prebuild Quality Complete` y con él el merge.
- **vale es advisory** (`continue-on-error: true` en instalación y ejecución): un fallo de descarga o un hallazgo no
  bloquean; el objetivo es visibilizar la deuda mientras el alcance de §5.2 esté en fase 1.
- **Sin workflow suelto**: `docs-validation.yml` está prohibido por `zombie-workflow-guard`; todo vive en `ci.yml`.

**Estado medido (2026-12-03)**: normalización completada por el change `docs-normalize` — `npm run docs:check` reporta
**0 hallazgos** (178 `.md`) y `npm run docs:vale` reporta **0 errores** (181 archivos). El job `docs-validation` está
verde y el gate es bloqueante. El `.markdownlintignore` ya no mantiene grandfathering del inventario legacy.

## 8. Scripts `npm`

```json
"docs:lint":  "markdownlint --fix --config .config/.markdownlint.json --ignore-path .config/.markdownlintignore \"docs/**/*.md\" \"docs/*.md\"",
"docs:check": "markdownlint --config .config/.markdownlint.json --ignore-path .config/.markdownlintignore \"docs/**/*.md\" \"docs/*.md\"",
"docs:vale":  "vale --config .config/.vale.ini --minAlertLevel=error docs/"
```

- `docs:lint` es el único con `--fix`: en CI se usa `docs:check` para que un `--fix` no enmascare el veredicto.
- No existen `docs:sync` (no hay `Packages` remotos que sincronizar) ni `docs:report` (el resumen va al job summary
  de CI; un HTML local no lo consume nadie).
- `vale` se resuelve por `mise` en local y por `GITHUB_PATH` en CI; ningún script lo instala desde npm.

## 9. Relación con el resto del tooling

- **prettier**: formato visual (80 columnas, `proseWrap: preserve`). No valida estructura ni prosa. MD013 y prettier
  conviven porque prettier no reescribe párrafos.
- **eslint**: código JS/TS; no toca Markdown.
- **knip**: detecta archivos sin usar; `docs/` no se evalúa como código.
- **Spectral** (`api-contract`): valida el contrato OpenAPI, no prosa.
- **CONTEXT-CICD**: `docs/CONTEXT-CICD.md` §12.2 registra `markdownlint` y `vale` en la tabla de calidad y formato, y
  §9.2 el estado del change. (La referencia antigua a "§13.4" apuntaba a la tabla de artefactos de app; la tabla de
  herramientas de calidad es §12.2.)

## 10. Deuda y próximos pasos

1. ~~**Normalizar el inventario legacy**~~ — cerrado por el change `docs-normalize`: 0 hallazgos de markdownlint en los
   178 `.md` de `docs/` con el `.markdownlintignore` ya sin grandfathering, y `npm run docs:vale` en 0.
2. **Diccionario español para vale**: añadir `es_ES.{dic,aff}` en `.github/styles/config/dictionaries/`, reactivar
   `Vale.Spelling` y re-medir antes de decidir el umbral.
3. **Política de casing** para `Vale.Terms`: `accept.txt` con la forma canónica de cada término y `reject.txt` con las
   variantes; reactivar solo cuando el corpus esté normalizado.
4. **Promover vale a bloqueante** en el job cuando 2 y 3 estén cerrados (hoy es advisory por diseño).

## 11. Referencias

- [markdownlint-cli](https://github.com/DavidAnson/markdownlint-cli) · [reglas MD001–MD062](https://github.com/DavidAnson/markdownlint/blob/main/doc/Rules.md)
- [vale](https://vale.sh/docs/) · [estilos y vocabularios](https://vale.sh/docs/topics/styles/) · [config](https://vale.sh/docs/topics/config/)
- `.config/.markdownlint.json`, `.config/.markdownlintignore`, `.config/.vale.ini`
- `.github/workflows/ci.yml` (substage 2B y agregador `prebuild-quality-complete`)
- `.husky/pre-commit`, `.husky/pre-push`, `package.json` (`lint-staged`, `docs:*`)
- `openspec/changes/docs-changelog-validation/`, `openspec/changes/docs-normalize/`
