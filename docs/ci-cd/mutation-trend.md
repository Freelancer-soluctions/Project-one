# Mutation trend — scoreboard, badge y waivers

Change `ci-mutation-trend`. Veredicto **ADVISORY**: informativo, nunca merge
gate. Owner: `platform-team`. Doc relacionada:
`docs/ci-cd/mutation-testing.md`.

## 1. Reporte HTML + JSON + badge (task 1.1)

- `scripts/ci/mutation-trend.mjs record` lee el reporte Stryker
  (`reports/mutation/mutation.json`) y genera bajo `reports/mutation/`:
  - `index.html`: scoreboard HTML local con score actual, historial, umbrales,
    waivers y enlaces a JSON/history/badge;
  - `badge.svg` + `badge.json`: badge local determinista (sin dashboard de
    pago), colores por thresholds `{high: 80, low: 60}` (verde ≥ high, amarillo
    ≥ low, rojo < low, gris sin score);
  - `trend-history.json`: historial append-only de scores;
  - `trend-summary.md`: resumen para `$GITHUB_STEP_SUMMARY`.
- El step `Generate mutation trend report` del workflow
  `.github/workflows/coverage-mutation-nightly.yml` corre con `if: always()`
  después del baseline, también en regresión, para registrar el score. Si el
  reporte Stryker no existe, falla sin inventar un score (no es una regresión).
- El badge se publica como artifact local `mutation-trend`. La opción de Stryker
  dashboard (terceros) queda **pendiente** de decisión/credenciales; no es
  necesaria para el scoreboard local.

## 2. Trend storage y retención / retention (task 1.3)

- El historial `trend-history.json` se restaura con `actions/cache/restore` y se
  guarda con `actions/cache/save` (clave `mutation-trend-<os>-...`) al final del
  job `mutation-merge`; se conserva entre runs sin commitear estado a main.
- `appendTrendEntry()` añade cada corrida y poda entradas más antiguas que la
  retención configurada. La retención es un entero entre **14 y 30 días**
  (default 30); un valor fuera de rango falla cerrado. Un historial corrupto o
  con fechas inválidas falla cerrado (no se sobreescribe en silencio).
- Artifacts: `mutation-report` retiene 14 días; `mutation-trend` retiene **30
  días** (dentro del rango 14-30d y del límite de 500 MB del plan Free). El
  workflow sube el artifact `mutation-trend` solo si el reporte trend se generó
  correctamente.

## 3. Conteo de waivers por release (task 1.2)

- `scripts/ci/mutation-waivers.mjs count` escanea `apps/server/src` y
  `apps/server/tests` y cuenta comentarios `Stryker disable` con motivo
  (`// Stryker disable next-line Mutator: reason`).
- Un `Stryker disable` sin motivo tras `:` es una violación fail-closed: el
  reporte la lista en `violations` y el script sale con código 1. El script
  emite `waivers.json` + `waivers-summary.md`.
- El workflow `.github/workflows/mutation-waivers-release.yml` se dispara con
  `release: types: [published]` (y `workflow_dispatch` para pruebas manuales),
  ejecuta el contador con `--release "$RELEASE_TAG"` y sube el artifact
  `mutation-waivers` con retención de 30 días. Es advisory y no bloquea la
  release, salvo que el script falle cerrado por un disable sin motivo.
- El scoreboard trend incluye además el número de waivers en el historial y en
  el HTML (`waiverCount` / `waiverViolations`) para contexto por corrida.

## 4. Verificación y comandos locales

```bash
node scripts/ci/mutation-waivers.mjs count --release local
node scripts/ci/mutation-trend.mjs record \
  --report reports/mutation/mutation.json \
  --history reports/mutation/trend-history.json \
  --out-dir reports/mutation
node scripts/ci/mutation-trend.mjs verify
```

- Unit tests:
  `scripts/ci/mutation-trend.test.mjs` (badge, historial, retención 14-30d,
  scoreboard HTML, waivers, fail-closed, verify) y
  `scripts/ci/mutation-waivers.test.mjs` (parser de comentarios, conteo por
  release, violaciones sin motivo, CLI).
- **Task 2.3 (validar generación del reporte en staging): pendiente** — requiere
  una corrida real del workflow nightly/release en GitHub Actions; verificado
  offline con fixtures y `verify`.
- Validaciones ejecutadas localmente: `npx openspec validate ci-mutation-trend
--strict`, tests de scripts, `verify`, lint/formato, actionlint, yamllint,
  zizmor y markdownlint.
