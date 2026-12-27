# Proposal

## Why

El Stage 1 (Source / Commit) del pipeline CI/CD de Project One tiene una brecha de defense-in-depth:
ningún hook ni script verifica que `commit.gpgsign=true` esté configurado en el entorno local del desarrollador.
Si un dev clona el repo sin haber configurado git signing (p. ej., en una máquina nueva o CI runner efímero),
produciría commits sin firma que solo serían detectados en el pre-push (L2) o en CI — desperdiciando trabajo
y acumulando commits que deben ser re-firmados.

Además, el config de commitlint es minimal (solo extiende `@commitlint/config-conventional` sin reglas custom
de scopes, longitud de subject, ni body), lo que permite commits con scopes arbitrarios y subjects excesivamente
largos, dificultando el filtrado de changelogs y el análisis de métricas por área.

Este change inicia la cobertura del Stage 1 (Source/Commit) del pipeline, abordando los gaps de gobernanza
local identificados en el análisis shift-left. Se irán agregando más items conforme se validen uno por uno.

## What Changes

- **G-CS-1 (primer punto):** Añadir un check en `prepare-commit-msg` (o `pre-commit`) que verifique
  `git config --get commit.gpgsign` y advierta (fail-open, no bloquea) si no está `true`. Bajo esfuerzo,
  alto valor de prevención.
- **G-CS-2 (pendiente de calibración):** Añadir reglas custom al commitlint config: allowlist de scopes
  (`server`, `client`, `e2e`, `docs`, `ci`, `deps`, `openspec`), `subject-max-length: 72`,
  `body-max-line-length: 100`. Ventana de calibración advisory primero.
- **G-CS-3 (decisión documentada, no implementar):** Firma SSH no verificada en L1 (por diseño, pre-push es safety net).
  No cambiar.
- **G-L1-1 (pendiente):** Resolver inconsistencia Checkov soft-fail (docs dicen advisory, config dice blocking).
- **G-L1-2 (pendiente):** Large-file guard (>500KB) en pre-commit.
- **G-L1-3 (pendiente):** SBOM on-demand advisory en pre-commit.
- **G-L1-4 (pendiente):** GuardDog findings visibles en pre-commit (stderr a consola).
- **G-L1-5 (pendiente):** Medir latencia real del pre-commit.
- **G-L1-6 (pendiente):** Branch naming enforcement.

### Code Review (PR-time) — items adicionales

- **G-CR-1 (pendiente):** Automatizar trigger de `opencode-review.yml` — añadir `on: pull_request: types: [opened, ready_for_review]` con `paths` filter para evitar runs en cambios de docs/config. Mitigación de alto consumo de tokens.
- **G-CR-2 (pendiente):** Mitigaciones de tokens en `opencode-review.yml`: `paths-ignore` (docs, openspec, \*.md), `skip-ai-review` label para opt-out, concurrency `cancel-in-progress: true` (ya implementado).
- **G-CR-3 (verificado):** `required_approving_review_count=1` en ruleset 21227644 — correcto, no requiere cambio.
- **G-CR-4 (documentado):** SonarQube PR analysis inactivo por falta de credenciales (decisión D2). No es gap de código. Se complementa con opencode-review (AI review) que cubre feedback cualitativo, mientras SonarQube cubre métricas deterministas (complejidad, duplicación, cobertura). Ambos son informativos (no gate). Activar SonarQube solo si se decide D2 y se obtienen credenciales.
- **G-CR-5 (nuevo):** Crear agregador `pr-metadata-complete` en `pr-metadata.yml` que necesite `pr-title-lint` + `pr-body-lint`, siguiendo el patrón de `ci-complete`. El usuario bindeará `Governance: PR Metadata Complete` al ruleset 21227644 (reemplazando `Governance: PR Body Lint`) para que ambos checks (título + cuerpo) bloqueen el merge. El agregador debe usar `if: always()` y manejar `failure`/`cancelled`/`skipped`.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `commit-signing-local`: añadir requisito de defense-in-depth — un check local (en `prepare-commit-msg` o
  `pre-commit`) que verifique `commit.gpgsign=true` y advierta (fail-open) si no está configurado, para
  prevenir commits sin firma en clones nuevos sin configuración de signing.
- `ci-opencode-code-review`: añadir requisitos de mitigación de consumo de tokens — `paths` filter para solo
  ejecutar en cambios de código, trigger solo en `opened`/`ready_for_review` (no en cada `synchronize`),
  `paths-ignore` para docs/openspec/markdown, y skip label `skip-ai-review` para opt-out manual.
- `ci-pr-metadata-governance`: añadir requisito de agregador `pr-metadata-complete` que necesite `pr-title-lint` +
  `pr-body-lint` y reporte un único status check `Governance: PR Metadata Complete`, siguiendo el patrón de
  `ci-complete` (agregador estricto con `if: always()`).

## Impact

- **Archivos afectados (G-CS-1):** `.husky/prepare-commit-msg` (añadir check de `commit.gpgsign`).
- **Archivos afectados (G-CS-2, futuro):** `.config/commitlint.config.js` (añadir reglas custom).
- **Archivos afectados (G-CR-1, G-CR-2):** `.github/workflows/opencode-review.yml` (paths filter, trigger, skip label).
- **Dependencias:** ninguna nueva. Reutiliza git config existente.
- **Sistemas:** Solo entorno local del desarrollador. No afecta CI ni producción.
- **Riesgo:** Bajo — el check es advisory (fail-open), no bloquea commits.

## Non-goals

- No se modifica la verificación de firma en L2 (pre-push) ni en CI.
- No se añade Semgrep ni typecheck a L1 (por diseño, mantienen commit <10s).
- No se cambia el modelo DCO (prepare-commit-msg repara, commit-msg verifica).
- No se implementan todos los items de Stage 1 en este change inicial; se irán agregando conforme se validen.

## Riesgos

- El check de `commit.gpgsign` podría generar falsos positivos en entornos donde el signing se hace vía
  `git commit -S` explícito sin `commit.gpgsign=true`. Mitigación: el check es advisory (warning, no bloqueo).
- La ventana de calibración de G-CS-2 (commitlint custom rules) podría bloquear commits existentes si no se
  calibra primero en advisory.

## Dependencias

- Depende de la configuración git existente (`commit.gpgsign`, `gpg.format`, `user.signingkey`).
- Depende de `openspec/specs/commit-signing-local/spec.md` (spec existente a modificar).
