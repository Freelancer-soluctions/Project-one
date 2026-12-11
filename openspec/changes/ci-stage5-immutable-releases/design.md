# Design: ci-stage5-immutable-releases

## Context

GitHub lanzó **Immutable Releases** (GA 2025-10-28, disponible en plan Free). Esta feature:

- Bloquea el tag de una release publicada (no se puede mover ni borrar mientras la release exista)
- Auto-genera una attestation Sigstore del release (independiente de `actions/attest`)
- Protege contra resurrection attacks (el nombre del tag nunca se reutiliza, incluso si el repo se recrea)
- Disponible a nivel de repo y org
- Tiene su propia REST API: `GET/PUT/DELETE /repos/{owner}/{repo}/immutable-releases`

**Interacción con el ruleset de tags (Cambio A):**

- El ruleset `target: tag` previene mutación/borrado de tags `v*.*.*` por actores no-bypass
- Immutable Releases previene mutación/borrado del tag **mientras la release exista** (incluso por admins)
- Son complementarios: el ruleset es la primera línea, Immutable Releases es la segunda
- El ruleset `deletion` rule sigue siendo el backstop para `v*.*.*` si alguien borra la release

**Orden de operaciones (semantic-release):**

1. semantic-release pushea el tag (autenticado como App → bypass del ruleset)
2. semantic-release publica la GitHub Release
3. Immutable Releases bloquea el tag (lock activo)
4. El tag no puede moverse ni borrarse mientras la release exista

## Decisions

### D1: Habilitar via REST API (no solo UI toggle)

- **Decisión:** Usar `PUT /repos/{owner}/{repo}/immutable-releases` (o toggle en Settings). Verificar con `GET /repos/{owner}/{repo}/immutable-releases` (404 = off).
- **Rationale:** Scriptable, verificable en CI, auditable. El toggle de Settings es equivalente pero no se puede verificar programáticamente.
- **Alternativa:** Toggle manual en Settings. Viable para day-1, pero no verificable automáticamente.

### D2: Assertion en CI/governance check

- **Decisión:** Añadir un step o check ligero que verifique `GET /repos/{owner}/{repo}/immutable-releases` devuelve 200 (habilitado). Si devuelve 404, emitir `::warning::` o fallar.
- **Rationale:** Detecta opt-out silencioso por un admin. Sin audit log (Free plan), este check es la única defensa.
- **Implementación:** Puede ser un step en un workflow existente (ej: `tag-immutability-drift.yml`) o un nuevo check ligero.

### D3: Corregir mischaracterización en design.md existente

- **Decisión:** En `ci-stage5-tag-immutability/design.md` línea 5, cambiar "solo para git tags vía rulesets" por "feature separada con su propia REST API, complementaria al ruleset".
- **Rationale:** La afirmación actual es incorrecta. Immutable Releases es una feature independiente, no parte de los rulesets.

## Known limitations

- Releases existentes permanecen mutables a menos que se republiquen.
- Deshabilitar Immutable Releases después no desbloquea tags viejos (el lock persiste mientras la release exista).
- Si alguien borra la release, el tag se desbloquea (pero el ruleset `deletion` rule sigue protegiendo `v*.*.*`).
- La attestation auto-generada es independiente de `actions/attest` (no la reemplaza, la complementa).
