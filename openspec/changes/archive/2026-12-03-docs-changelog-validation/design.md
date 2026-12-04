# Design

## Context

La motivación y el inventario de investigación están en `docs/learning/docs-changelog-validation.md` (ver proposal.md - Why). Estado relevante:

- `docs/product/changelog.md` (129 líneas, Keep-a-Changelog, tablas con pipes) existe; **no hay `CHANGELOG.md` en la raíz** — cualquier glob `'CHANGELOG.md'` en scripts o CI fallaría o pass over el archivo real.
- `package.json`: `lint-staged` = `prettier --write` sobre `*.{...,md}` + `eslint --fix` sobre JS; sin scripts `docs:*`; sin `markdownlint-cli`.
- `ci.yml`: substage 2B (línea ~421) con jobs `needs: repo-discovery`; agregador `prebuild-quality-complete` con lista `needs` explícita (14 jobs); `zombie-workflow-guard` prohíbe workflows sueltos.
- Prettier ya formatea `.md` con `proseWrap: preserve` → no choca con `MD013` (que pasa a ser la única validación de longitud de párrafos).

## Goals / Non-Goals

**Goals:**

- Una sola fuente de verdad por herramienta: `.markdownlint.json` (estructura) y `.vale.ini` (prosa), usada igual en local, pre-commit y CI.
- Shifting-left: `lint-staged` valida Markdown staged antes del push; CI puerta en PR.
- Zero workflow suelto: todo dentro de `ci.yml`.

**Non-Goals:**

- Reformatear docs existentes (solo se corrige lo que el gate exija).
- Validar código fuente (ya cubierto por ESLint/Prettier) ni prose en inglés con paquetes `Google`/`Microsoft` (anglocéntricos).
- Publicar vale como devDep npm (paquete huérfano desde 2023).

## Decisions

### D1 — Config en un solo archivo: `.markdownlint.json` + `.vale.ini` en raíz

`.markdownlint.json` con `default: true` y overrides de reglas (MD013 `line_length: 120`, `heading_line_length: 120`, `code_block_line_length: 120`, `tables: false`; MD033 `allowed_elements: [br, img, div, span, sub, sup]`; MD049/MD014/MD024/MD036/MD044/MD052 en `false`) + `.markdownlintignore` para artefactos generados.

`.vale.ini` con `StylesPath = .github/styles`, `MinAlertLevel = warning`, secciones `[*]`, `[*.{md,mdx}]`, `[docs/learning/*.md]`, `[docs/product/changelog.md]` y `[*.*.md]`, con `BasedOnStyles = Vale, MiEstiloES` para prosa española (`MiEstiloES` definido en `.github/styles/MiEstiloES/` + vocabulario `config/vocabularies/Base/`).

- **Alternativa A**: `markdownlint-cli2` + `.markdownlint-cli2.jsonc` → descartada: no soporta `.markdownlintignore` (habría que duplicar ignores en `ignores: [...]`).
- **Alternativa B**: configs por workspace → descartada: el docs es de repo completo, duplicaría la fuente de verdad.
- Local y CI leen el MISMO archivo → paridad de umbrales (mismo principio que `eslint.config.js` como single source of truth).

### D2 — Overrides del changelog: `docs/product/changelog.md` (no `CHANGELOG.md`)

El archivo real es `docs/product/changelog.md`. Sus tablas Keep-a-Changelog exceden 120 chars → `overrides` en `.markdownlint.json` (`"files": ["docs/product/changelog.md"], "MD013": { "tables": false }`, refuerzo de reglas de tabla MD055/MD056/MD058/MD059/MD060 y `MD047` fin de archivo) y sección `[docs/product/changelog.md]` en `.vale.ini` con `BasedOnStyles = Vale` (solo ortografía/consistencia; el changelog es estructura, no prosa).

- **Corrección respecto de la research**: `docs/learning/docs-changelog-validation.md` cita `CHANGELOG.md` en scripts/globs — inexistente en raíz. Los scripts, el glob de lint-staged y el job CI apuntan a `docs/product/changelog.md` + `docs/**/*.md` + `*.md` raíz; el task 4 actualiza esa cita.
- **Alternativa**: crear `CHANGELOG.md` raíz que enlace a `docs/product/changelog.md` → descartada: introduce un segundo changelog (drift garantizado).

### D3 — CI: job `docs-validation` dentro de substage 2B + `needs` del agregador

Job en `.github/workflows/ci.yml`, sección SUBSTAGE 2B (junto a `actionlint`):

```yaml
docs-validation:
  name: 'Quality: Docs Validation'
  needs: repo-discovery
  if: github.event_name == 'pull_request'
  runs-on: ubuntu-latest
  timeout-minutes: 5
  steps:
    - uses: actions/checkout@v5
      with: { fetch-depth: 0 }
    - uses: ./.github/actions/setup-monorepo
    - name: markdownlint
      run: npm run docs:check
    - name: vale
      run: npm run docs:vale
```

y `- docs-validation` añadido al `needs` de `prebuild-quality-complete` (agregador existente, `if: ${{ vars.CI_MINIMAL != 'true' && always() }}` que ya propaga `failure`), de modo que `ci-complete` (que necesita al agregador) queda bloqueado por docs rotos.

- **Por qué 2B y no substage propio**: es "code quality" documental; un substage nuevo requeriría otro agregador + `ci-complete.needs` → más superficie para el mismo efecto.
- **Por qué NO workflow suelto `docs-validation.yml`**: `zombie-workflow-guard` lo rechaza.
- **Por qué no `vale-action`**: añade dependencia de anotación de PR; el script `npm run docs:vale` es reproducible en local y CI. `vale sync` solo si se usan `Packages` externos (con `BasedOnStyles = Vale, MiEstiloES` locales no hace falta en CI).
- **Adopción incremental**: Fase 0 configs locales → Fase 1 `docs:check` sin `needs` (reporte) → Fase 2 gate con todo el árbol limpio. Este change habilita Fase 2 (gate real en `needs`) solo si `npm run docs:check` pasa en limpio; si no, el job nace con `continue-on-error: true` y la task 8 deja la remoción pendiente. Decisión verificable en tasks.

### D4 — Shifting-left: `lint-staged` + doc como referencia

`lint-staged` gana la entrada:

```json
"*.{md,mdx}": ["prettier --write", "markdownlint --fix", "vale --minAlertLevel=warning --output=line"]
```

(orden: prettier formatea → markdownlint repara reglas fixables → vale solo reporta, no tiene `--fix`). El `*.md` actual con solo prettier se reemplaza por esta entrada (mantiene `prettier --write`, no lo elimina).

`docs/learning/docs-changelog-validation.md` pasa a ser la referencia canónica: task 4 lo actualiza para que documente EXACTAMENTE lo implementado (paths, scripts, job real, fases) — el doc no puede quedar describiendo `CHANGELOG.md` ni fases que ya no aplican.

## Risks / Trade-offs

- [Docs actuales incumplen MD013/MD047/etc. → el gate nuevo rompe PRs] → corregir el árbol antes de añadir `- docs-validation` al `needs` (orden en tasks: config → lint fix → gate), o nacer con `continue-on-error: true` y promover a gate en task 8.
- [vale sin binario en CI → job falla por "vale: command not found"] → instalar vale desde GitHub Releases (o `vale-action` como fallback) en el paso de setup; documentar en el doc (task 4).
- [Prettier vs markdownlint chocan en `.md`] → `proseWrap: preserve` + `MD013.tables: false` evita el clásico loop de fix/undo; verificado con `npm run format:check` tras la task 1.
- [`--fix` en CI enmascara errores] → CI corre `docs:check` (sin `--fix`); `--fix` vive solo en `docs:lint` local y en lint-staged.
- [MD033 `allowed_elements` amplio] → se limita a elementos usados en docs; sin `raw HTML` arbitrario en prosa.

## Migration Plan

1. Configs locales (tasks 1–3) + scripts (task 5) → `npm run docs:lint` repara lo fixable.
2. Limpiar resto del árbol y `docs/product/changelog.md` (task 4/8) hasta `npm run docs:check` en verde.
3. Activar lint-staged (task 6) → validación en cada commit.
4. Añadir job CI + `needs` (task 7) → gate en PR.
5. Rollback: quitar `- docs-validation` del agregador (un línea) desacopla el gate sin borrar configs.

## Open Questions

- Ninguno bloqueante. La promoción a gate (Fase 2 vs Fase 1 con `continue-on-error`) se resuelve en la task 7 con el resultado de `npm run docs:check` sobre el árbol limpio.

## Deviations (verificadas al implementar, 2026-12-03)

### D5: la configuración vive en `.config/`, no en la raíz

**Decisión:** `.config/.markdownlint.json`, `.config/.markdownlintignore` y `.config/.vale.ini` (con `StylesPath =
../.github/styles`, relativo al `.ini`).

**Rationale:** convención del repo para config de herramientas (`.config/` agrupa commitlint, semgrep, stryker,
dependency-cruiser de lint-staged…). Los scripts pasan `--config` y `--ignore-path` explícitos, así que la ubicación
no cambia el comportamiento y evita ruido en la raíz.

### D6: reglas de markdownlint finalmente activas

**Decisión real:** `default: true`; `MD013` a 120 con `tables: false` y `code_blocks: false`; `MD033`, `MD041` y
`MD036` desactivadas; `MD024` con `siblings_only`; **`MD052` activa**.

**Rationale:** el corpus usa `<details>`/`<sub>`/badges en formatos variados (allowlist de MD033 = mantenimiento sin
señal), varios docs legacy no abren con heading (MD041) y los currículos repiten títulos bajo secciones distintas
(MD024 `siblings_only`). MD052 se conserva porque detecta referencias `[1][2]` sin definición — defecto real de
render presente en `docs/requirements-engineering/**/TEMPLATE.md`. La propuesta inicial desactivaba MD052 y enumeraba
una allowlist de MD033: ambas premisas resultaron falsas sobre el corpus real.

### D7: Vale en fase 1 = parseo + repeticiones (no ortografía)

Medido con el corpus real (181 archivos, vale 3.22.0):

| Config                               | Hallazgos | Diagnóstico                                                             |
| ------------------------------------ | --------- | ----------------------------------------------------------------------- |
| `Vale.Spelling` activo               | 132.749   | Vale core no trae diccionario español: marca todas las palabras         |
| `Vale.Spelling` off, `Vale.Terms` on | 4.946     | El `accept.txt` fuerza casing (`github`) contra prosa con nombre propio |
| ambos off (estado actual)            | 0         | Quedan `Vale.Repetition` y el parseo de front-matter                    |

Además, un `---` inicial no parseable abortaba el run completo con `E201` (no es un hallazgo, es un error de
herramienta) en `docs/backend/api-rest-design-analysis.md` y `docs/opencode/agent-architecture-analysis.md`; se
eliminó el delimitador. Sin ese arreglo `docs:vale` **nunca** podía pasar, ni siquiera con el corpus limpio.

**Consecuencia:** el job mantiene vale como advisory (`continue-on-error`), como ya declaraba su comentario, y queda
como deuda: diccionario Hunspell `es_ES` + política de casing para `Vale.Terms`.

### D8: tres scripts, no cinco — y `docs:lint` sin `--fix` (bug corregido)

Solo existen `docs:lint`, `docs:check` y `docs:vale`. `docs:sync` no aplica (no hay `Packages` remotos que
sincronizar) y `docs:report` no lo consume nadie (el resumen va al job summary). `docs:lint` se había quedado sin
`--fix` (idéntico a `docs:check`), mientras el hook y el mensaje de `pre-push` decían «run `npm run docs:lint` to
auto-fix»; corregido en `package.json`.

### D9: la tabla de calidad es §12.2, no §13.4

`docs/CONTEXT-CICD.md` §13.4 es «artefactos CI a nivel de app»; las herramientas de calidad y formato viven en §12.2.
Las filas `markdownlint` y `vale` se añadieron ahí.

### D10: la normalización del inventario es del change `docs-normalize`

Task 6.4 (normalizar hasta `docs:check` verde) se delega: `docs-normalize` existe precisamente para eso (tasks 2.x–5.x
por lotes + retirada del grandfathering). Medición del 2026-12-03: **604 hallazgos en HEAD**, 343 en el working tree
de ese change. Este change entrega el gate, la config y la documentación; el verde depende de esa normalización.

### D11: `docs:check` bloqueante se mantiene aunque hoy esté en rojo

**Decisión:** no se relaja a advisory. El job ya está en `needs` del agregador y así queda la presión correcta para
cerrar `docs-normalize`; relajarlo ahora dejaría el gate sin efecto justo cuando falta la última milla. La deuda está
cuantificada y fechada en D10.
