# Design

## Context

El entorno local del desarrollador puede no tener `commit.gpgsign=true` configurado (máquina nueva,
CI runner efímero, onboarding incompleto). En ese caso, `git commit` produce commits sin firma que solo
se detectan en pre-push (L2) o en CI — desperdiciando trabajo y acumulando commits a re-firmar.

El hook `prepare-commit-msg` ya es el punto de inyección DCO (auto-signoff) y ya es fail-open por diseño
(repara, no bloquea). Es el lugar natural para añadir un check advisory de signing config.

## Goals / Non-Goals

**Goals:**

- Detectar temprano (en el commit, no en push) si `commit.gpgsign` no está `true`.
- Emitir warning visible con instrucciones de fix y referencia a docs.
- No bloquear el commit (fail-open, advisory).

**Non-Goals:**

- No verificar la firma del commit en L1 (rompería el presupuesto de velocidad <10s).
- No cambiar la configuración git del desarrollador (solo avisar).
- No añadir Semgrep, typecheck ni tests a L1.

## Decisions

### D1: Ubicación del check — `prepare-commit-msg` hook

**Alternativas consideradas:**

- (A) `pre-commit` hook: correría después de lint-staged, añadiendo latencia. Pero el check es una sola
  llamada a `git config` (~1ms), así que el impacto es negligible.
- (B) `prepare-commit-msg` hook: ya corre en cada commit, ya es fail-open, ya tiene acceso a git config.
  Es el punto más temprano (antes de que se cree el commit).

**Decisión:** (B) `prepare-commit-msg`. Es el primer hook que corre (antes de `pre-commit`), ya es fail-open
por diseño, y ya tiene la infraestructura de detección de identidad (GIT_COMMITTER_IDENT). Añadir el check
ahí maximiza la prevención.

### D2: Forma del check — `git config --get commit.gpgsign`

**Alternativas consideradas:**

- (A) `git config --get commit.gpgsign` y comparar con `true` (case-sensitive).
- (B) `git config --get-bool commit.gpgsign` que normaliza valores (`true`, `1`, `yes`, `on`).

**Decisión:** (A) `--get` + comparación con `true`. Más simple y predecible. Git acepta varios valores
para booleanos, pero la convención del repo es `true` (documentado en `commit-signing-local` spec y
`docs/learning/ci-cd/05b-commit-signing.md`). Si un dev usa `1` o `yes`, el warning se emite pero el
commit procede (fail-open). El dev puede ajustar su config.

### D3: Fail-open con `|| true` guard

**Decisión:** El check usa `|| true` para que un fallo de `git config` (exit ≠ 0) no aborte el hook bajo
`set -e`. El warning se emite por stderr y el hook siempre sale 0 (repara, no bloquea).

### D4: Referencia a documentación

**Decisión:** El warning incluye la ruta `docs/learning/ci-cd/05b-commit-signing.md` para que el dev
pueda seguir los pasos de setup sin buscar.

## Risks / Trade-offs

- [Risk] El check podría generar ruido en entornos donde signing se hace vía `git commit -S` explícito
  sin `commit.gpgsign=true`. → Mitigation: el check es advisory (warning, no bloqueo). El dev puede ignorar
  el warning si sabe lo que hace.
- [Risk] Un dev podría acostumbrarse a ignorar el warning. → Mitigation: el pre-push (L2) sigue siendo la
  safety net que bloquea commits sin firma. El warning es prevención, no enforcement.
- [Trade-off] Añadir ~3 líneas al hook `prepare-commit-msg` vs. no hacer nada. El costo es mínimo y el
  valor de prevención es alto para onboarding.

## Migration Plan

1. Añadir el check al hook `prepare-commit-msg` (antes del bloque DCO, o después — orden no importa).
2. Verificar que el hook sigue pasando en un commit de prueba.
3. No se requiere migración de datos ni cambios en CI.

## Open Questions

(none)

## Additional Design: opencode-review.yml Mitigations (G-CR-1, G-CR-2)

### D5: Trigger only on opened/ready_for_review

**Decisión:** Cambiar `on: pull_request: types: [opened, synchronize, reopened]` a `types: [opened, ready_for_review]`.
Esto elimina re-runs en cada push, reduciendo el consumo de tokens drásticamente. La review se hace una vez
al abrir el PR.

### D6: Paths filter

**Decisión:** Añadir `paths` y `paths-ignore` al trigger para solo ejecutar en cambios de código:

- `paths: ['apps/**', 'scripts/**', 'eslint.config.js', '.github/workflows/**']`
- `paths-ignore: ['docs/**', 'openspec/**', '**/*.md']`

### D7: Skip label

**Decisión:** Añadir una condición `if: !contains(github.event.pull_request.labels.*.name, 'skip-ai-review')`
para permitir opt-out manual en PRs triviales.
