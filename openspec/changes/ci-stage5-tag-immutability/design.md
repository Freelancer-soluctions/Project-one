# Design: ci-stage5-tag-immutability

## Context

GHCR no soporta inmutabilidad de tags. El feature request oficial (discussion #181783) está abierto desde 2025-06-01 sin respuesta de GitHub. NOTA: GitHub SI tiene "Immutable Releases" (GA 2025-10-28, Free SKU) que bloquea el tag de una release publicada — es una feature SEPARADA con su propia REST API (PUT/GET/DELETE /repos/{o}/{r}/immutable-releases), complementaria al ruleset. Ver change ci-stage5-immutable-releases.

**Defensa en profundidad (3 capas):**

1. **Prevención:** Ruleset `target: tag` restringe creación/actualización/borrado de tags `v*.*.*`. Solo el release actor (GitHub App bot) tiene bypass.
2. **Verificación:** Step post-push compara `crane digest` del tag vs `indexDigest` esperado. Si difiere → fail-closed.
3. **Detección:** Script programado (cron) itera todos los tags y alerta si hay drift.

## Decisions

### D1: Ruleset target: tag

- **Decisión:** Crear ruleset con `target: "tag"`, patrón `v*.*.*`, con `restrict_creations`, `restrict_updates`, `restrict_deletions`. Bypass = solo el release actor.
- **Rationale:** Es el mecanismo nativo de GitHub para proteger tags. Aunque no es inmutabilidad real (el bypass puede mutar), reduce la superficie de ataque a un solo actor.
- **Riesgo:** El bypass permite mutación por el release actor. Mitigación: el release actor es un GitHub App con permisos mínimos, y el step post-push detecta drift.

### D2: Verificación post-push

- **Decisión:** En el job `publish`, después del push, ejecutar `crane digest` del tag publicado y compararlo con `indexDigest` del transfer-package. Si difiere → `exit 1`.
- **Rationale:** Fail-closed: si el tag mutó (por cualquier razón), el job falla y no se crea el alias de versión.

### D3: Drift detection programado

- **Decisión:** Script `scripts/ci/drift-detection.mjs` que itera todos los tags `v*.*.*`, obtiene el digest actual con `crane digest`, lo compara con el digest registrado en el transfer-package (o en un archivo de registro), y emite `::warning::` si hay drift.
- **Rationale:** Detección temprana de mutación. Se ejecuta como cron diario o post-merge.
- **Limitación:** Solo detecta, no previene. La prevención es el ruleset (D1).

## Known limitations

- GHCR no tiene inmutabilidad nativa → la detección de drift es la defensa secundaria.
- El ruleset solo protege tags que coinciden con el patrón `v*.*.*` → tags sin patrón (ej: `latest`, `main`) no están protegidos.
- El bypass del release actor permite mutación → mitigado por el step post-push y el drift detection.
