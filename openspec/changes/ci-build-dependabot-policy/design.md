# Design

## Context

El repositorio ya tiene `.github/dependabot.yml` con 3 ecosistemas (npm, github-actions, docker) y los workflows usan SHA-pinning parcial. Sin embargo, no hay una policy documentada ni verificación automatizada de que todos los workflows cumplan SHA-pinning de 40 caracteres con comentario de versión. Dependabot genera PRs pero no hay grouping ni cooldown configurado de forma consistente. La rutina mensual de revisión no está documentada.

Ver `proposal.md` para la motivación completa.

## Goals / Non-Goals

**Goals:**

- Auditar y actualizar `.github/dependabot.yml` con grouping, cooldown y schedule consistente.
- Verificar SHA-pinning de 40 caracteres + comentario `# vX.Y.Z` en todos los workflows.
- Documentar la rutina mensual de revisión de PRs de Dependabot.

**Non-Goals:**

- No migrar a Renovate.
- No modificar el escaneo ni el SBOM (changes existentes).
- No añadir Harden-Runner (change separado).

## Decisions

### D1: Dependabot sobre Renovate

- **Decisión:** Mantener Dependabot como herramienta de actualización automática.
- **Rationale:** Dependabot está integrado nativamente en GitHub, no requiere configuración adicional ni tokens externos. Renovate ofrece más flexibilidad pero añade complejidad operacional innecesaria para este proyecto.
- **Alternativa considerada:** Renovate. Rechazada: complejidad operacional mayor sin beneficio proporcional.

### D2: SHA-pinning de 40 caracteres con comentario de versión

- **Decisión:** Todas las actions en `.github/workflows/` deben estar pineadas a SHA de 40 caracteres con comentario `# vX.Y.Z`. zizmor `unpinned-uses` verifica esto.
- **Rationale:** Los tags mutables son un vector de ataque (compromiso de tj-actions/changed-files, Mar 2025). SHA-pinning inmutable + Dependabot para bumps automáticos es el patrón recomendado por GitHub y OpenSSF.
- **Alternativa considerada:** Pinning por tag con digest. Rechazada: menos seguro que SHA completo.

### D3: Grouping de minor/patch, majors aparte

- **Decisión:** Agrupar actualizaciones minor y patch en un solo PR por ecosistema. Majors se evalúan individualmente.
- **Rationale:** Reduce PR fatigue (menos PRs para revisar) mientras mantiene visibilidad de breaking changes (majors).
- **Alternativa considerada:** Un PR por dependencia. Rechazada: demasiado ruido.

### D4: Cooldown — npm 7 días (existente), 3 días donde no exista

- **Decisión:** Mantener el cooldown de npm en 7 días (ya configurado por change `sca-lockfile-compliance` en `.github/dependabot.yml` con `default-days: 7`). Para github-actions y docker, donde no hay cooldown configurado, añadir 3 días.
- **Rationale:** npm ya tiene 7 días deliberadamente (deja que la comunidad detecte releases comprometidas). Cambiar a 3 días regresaría esa decisión de seguridad. 3 días es suficiente para ecosistemas con menor superficie de ataque (actions, bases Docker).
- **Alternativa considerada:** Cooldown uniforme de 3 días para todos. Rechazada: regresión de la política de seguridad de npm.

## Risks / Trade-offs

- [Dependabot genera muchos PRs si no se agrupan] → Mitigación: grouping de minor/patch.
- [SHA-pinning requiere actualizar todos los workflows existentes] → Mitigación: hacerlo incrementalmente con Dependabot.
- [Majors pueden introducir breaking changes] → Mitigación: evaluar majors individualmente, no auto-merge.

## Migration Plan

1. Auditar `.github/dependabot.yml` y añadir grouping + cooldown donde falte.
2. Verificar SHA-pinning en todos los workflows (zizmor `unpinned-uses`).
3. Documentar la rutina mensual en `docs/CONTEXT-CICD.md` §29.
4. Graduar zizmor `unpinned-uses` a blocking (después de `ci-build-runner-hardening`).

## Rollback

- Revertir cambios en `.github/dependabot.yml` si generan PRs excesivos.
- zizmor en modo advisory no bloquea, rollback trivial.

## Open Questions

(none — todas las decisiones están resueltas)
