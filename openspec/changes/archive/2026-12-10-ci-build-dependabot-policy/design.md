# Design

## Context

El repositorio ya tiene `.github/dependabot.yml` con 3 ecosistemas (npm, github-actions, docker), todos con schedule weekly (lunes 03:00 UTC) y prefix `ci`/`fix`. El ecosistema npm ya tiene cooldown 7 días (change `sca-lockfile-compliance`) y grouping (security-patches + dev-dependencies). Los ecosistemas github-actions y docker NO tienen grouping ni cooldown. Los workflows usan SHA-pinning completo (315 refs, 0 tags mutables, change `sha-pinning-remaining-actions` archivado 2026-11-11). zizmor `unpinned-uses` es policy `* : hash-pin` y el gate de `ci.yml` es FASE 2 BLOCKING sobre todas las reglas (desde 2026-11-10).

El gate de base-image allowlist (`validate-base-image.mjs`, change `ci-build-base-image-allowlist`, archivado 2026-12-05) falla CLOSED cuando el digest de la base cambia, a menos que `.github/approved-base-images.json` y `.github/config-baseline.json` se actualicen en el mismo PR. Dependabot no tocará esos archivos automáticamente.

Ver `proposal.md` para la motivación completa.

## Goals / Non-Goals

**Goals:**

- Auditar y actualizar `.github/dependabot.yml` con grouping y cooldown para github-actions y docker (npm ya tiene ambos).
- Verificar SHA-pinning de 40 caracteres + comentario de versión (`# vX` o `# vX.Y.Z`) en todos los workflows (ya completo, re-verificar).
- Documentar la interacción con el gate de base-image allowlist (PRs de docker fallarán `config-drift` hasta que se actualicen los JSON).
- Documentar la rutina mensual de revisión de PRs de Dependabot.
- Verificar que los gates DCO/verify-signatures pasan en PRs de Dependabot.

**Non-Goals:**

- No migrar a Renovate.
- No modificar el escaneo ni el SBOM (changes existentes).
- No añadir Harden-Runner (change separado `ci-build-harden-runner`).
- Nota: las extensiones del ecosistema npm (grouping, cooldown, rutina mensual, ignore de majors react/react-dom) van más allá de los items de la caja SUPPLY CHAIN (que solo menciona docker + github-actions), pero son coherentes con la policy de Dependabot del repositorio y se incluyen por completitud.

## Decisions

### D1: Dependabot sobre Renovate

- **Decisión:** Mantener Dependabot como herramienta de actualización automática.
- **Rationale:** Dependabot está integrado nativamente en GitHub, no requiere configuración adicional ni tokens externos. Renovate ofrece más flexibilidad pero añade complejidad operacional innecesaria para este proyecto.
- **Alternativa considerada:** Renovate. Rechazada: complejidad operacional mayor sin beneficio proporcional.

### D2: SHA-pinning de 40 caracteres con comentario de versión

- **Decisión:** Todas las actions en `.github/workflows/` deben estar pineadas a SHA de 40 caracteres con comentario de versión (`# vX` o `# vX.Y.Z`). zizmor `unpinned-uses` verifica el hash-pin (los comentarios son invisibles para zizmor, pero el estándar del repo usa `# vX`).
- **Rationale:** Los tags mutables son un vector de ataque (compromiso de tj-actions/changed-files, Mar 2025). SHA-pinning inmutable + Dependabot para bumps automáticos es el patrón recomendado por GitHub y OpenSSF. El estándar del repo (establecido por `sha-pinning-remaining-actions`) usa `# vX` (major-only), no `# vX.Y.Z`.
- **Alternativa considerada:** Pinning por tag con digest. Rechazada: menos seguro que SHA completo; los digests no aplican a refs de GitHub Actions.

### D3: Grouping de minor/patch, majors aparte

- **Decisión:** Agrupar actualizaciones minor y patch en un solo PR por ecosistema. Majors se evalúan individualmente.
- **Rationale:** Reduce PR fatigue (menos PRs para revisar) mientras mantiene visibilidad de breaking changes (majors). Nota: la regla de primer-match de Dependabot asigna cada paquete al primer grupo que matchea; `security-patches` debe quedar primero. El grouping de npm se aplica solo a dev-deps (no a prod-deps, que ya tienen `security-patches`).
- **Alternativa considerada:** Un PR por dependencia. Rechazada: demasiado ruido.

### D4: Cooldown — npm 7 días (existente), 3 días donde no exista

- **Decisión:** Mantener el cooldown de npm en 7 días (ya configurado por change `sca-lockfile-compliance` en `.github/dependabot.yml` con `default-days: 7`). Para github-actions y docker, donde no hay cooldown configurado, añadir 3 días.
- **Rationale:** npm ya tiene 7 días deliberadamente (deja que la comunidad detecte releases comprometidas). Cambiar a 3 días regresaría esa decisión de seguridad. 3 días es suficiente para ecosistemas con menor superficie de ataque (actions, bases Docker). Nota: el cooldown NO retrasa las actualizaciones de seguridad (Dependabot las envía inmediatamente independientemente del cooldown).
- **Alternativa considerada:** Cooldown uniforme de 3 días para todos. Rechazada: regresión de la política de seguridad de npm.

### D5: Interacción con el gate de base-image allowlist

- **Decisión:** Los PRs de Dependabot para docker fallarán el required check `config-drift` porque el digest de la base cambia. Documentar el flujo de trabajo: el PR de Dependabot debe incluir la actualización de `.github/approved-base-images.json` y `.github/config-baseline.json` (hash del Dockerfile) en el mismo PR, con revisión del equipo de devops.
- **Rationale:** `validate-base-image.mjs` falla CLOSED cuando el digest cambia (change `ci-build-base-image-allowlist`, archivado 2026-12-05). Dependabot no tocará esos archivos automáticamente. El flujo requiere intervención humana para aprobar el nuevo digest.
- **Alternativa considerada:** Desactivar el gate para PRs de Dependabot. Rechazada: rompe la seguridad del gate.

## Risks / Trade-offs

- [Dependabot genera muchos PRs si no se agrupan] → Mitigación: grouping de minor/patch.
- [Los PRs de Dependabot para docker fallarán `config-drift` hasta que se actualicen los JSON] → Mitigación: documentar el flujo de trabajo y añadir tarea de verificación.
- [Los gates DCO/verify-signatures pueden fallar en PRs de Dependabot] → Mitigación: verificar y documentar la excepción si aplica.
- [SHA-pinning requiere actualizar todos los workflows existentes] → Mitigación: ya completo (change `sha-pinning-remaining-actions`, archivado 2026-11-11). Este change solo re-verifica.

## Migration Plan

1. Auditar `.github/dependabot.yml` y añadir grouping + cooldown donde falten (github-actions y docker).
2. Verificar SHA-pinning en todos los workflows (zizmor `unpinned-uses`, ya bloqueante).
3. Verificar que los gates DCO/verify-signatures pasan en PRs de Dependabot.
4. Documentar la policy y la rutina mensual en `docs/CONTEXT-CICD.md` (§5.7/§5.8 o §9).
5. Documentar la interacción con el gate de base-image allowlist.

## Rollback

- Revertir cambios en `.github/dependabot.yml` si generan PRs excesivos.
- zizmor ya bloquea (FASE 2 activa desde 2026-11-10), rollback no aplica para el gate.

## Open Questions

(none — todas las decisiones están resueltas)
