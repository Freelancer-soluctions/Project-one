# Design

## Context

El repo tiene `tsconfig.base.json` en la raíz (base compartida), `apps/server/tsconfig.build.json` (compilación de producción, consumida por `npx tsc -p apps/server/tsconfig.build.json` en el job de imagen) y `apps/server/Dockerfile` multi-stage. CODEOWNERS asigna estos archivos a equipos de aplicación o core, no a devops. No hay verificación automatizada de que no se desvíen de la configuración aprobada. Fuente de requisito: PW.6.2 (`docs/ci-cd/ci-cd-pipeline-empresarial.md`).

## Goals / Non-Goals

**Goals:**

- Asignar la propiedad de los tres archivos a devops en CODEOWNERS.
- Añadir un gate CI que falle si el contenido de esos archivos difiere del baseline aprobado, y que bloquee merges vía el agregador de gobernanza.

**Non-Goals:**

- No introducir policy-as-code completo (OPA/Conftest).
- No cambiar el proceso de review.
- No detectar drift post-merge (requiere ejecución programada; fuera de alcance).

## Decisions

**D1: Baseline basado en SHA256 versionado en `.github/config-baseline.json`**

- Alternativa considerada: comparar contra `git show HEAD:file` del PR base. Rechazada: solo detecta cambios respecto a la rama base, no respecto a una configuración aprobada, y un PR que cambia el archivo sin tocar el baseline pasaría si la comparación es contra la base del mismo PR.
- Formato: `{ "<ruta>": "<sha256 hex>" }` para las tres rutas. Regeneración: `git cat-file blob HEAD:<ruta> | sha256sum` (las rutas están normalizadas a LF por `.gitattributes`, así que el hash es idéntico en Windows y en CI Linux).
- Rationale: un baseline versionado es auditable, y su actualización pasa por PR revisado por devops.

**D2: Job nuevo `config-drift` en `ci.yml` (con alternativas evaluadas)**

- Alternativa A: añadir un step a `root-manifest-guard` (ya en `prebuild-quality-complete`). Rechazada: mezcla un control de gobernanza (propiedad devops) con un guard de calidad y arrastra el veredicto estricto de `quality-aggregator-verdict.mjs`.
- Alternativa B: job en `prebuild-quality-complete`. Rechazada: el agregador es estricto (fail-closed para jobs desconocidos saltados) y requeriría tocar `quality-aggregator-verdict.mjs`.
- Elegida: job nuevo sin `if:` de paths (siempre corre en `pull_request`), cableado a `prebuild-governance-complete`. Ese agregador ya es required check del ruleset y solo falla con `failure`/`cancelled`, así que no requiere cambios en scripts.
- Invariantes del job: `timeout-minutes: 5`; `permissions: contents: read`; checkout con SHA pineado y `persist-credentials: false`; sin `needs` interpolados en `run:` (PRD regla #5); sin dependencias externas (solo `sha256sum` y `node`, preinstalados en `ubuntu-latest`).

**D3: Placement y wiring**

- `config-drift` se añade a `prebuild-governance-complete.needs`. Si no estuviera ahí, el job no bloquearía ningún merge (`CI Complete` solo agrega transitivamente vía los `prebuild-*-complete`).
- Verificación de camino verde: un PR no relacionado debe dejar `Prebuild Governance Complete` en éxito con `config-drift` en éxito.

**D4: Modelo de amenaza del baseline**

- Un PR puede modificar config y baseline en el mismo commit. El job por sí solo no lo impide.
- La garantía real es que `.github/**` (donde vive el baseline) está cubierto por `@Freelancer-soluctions/devops-team` (`.github/CODEOWNERS:11`) con `require_code_owner_review`. Por tanto, cualquier cambio de config aprobada exige que devops apruebe el baseline actualizado.
- Por eso el baseline vive bajo `.github/` y no en la raíz: el precedente `.coverage-baseline.json` necesitó una entrada explícita en CODEOWNERS; aquí la cobertura se hereda.

## Risks / Trade-offs

- [Riesgo] El baseline queda obsoleto si se actualiza la config sin actualizar el baseline. → Mitigación: el job falla y fuerza la actualización del baseline en el mismo PR.
- [Riesgo] Hash theater: el control vale lo que vale la revisión de devops (ver D4).
- [Trade-off] Sin cobertura post-merge. → Change futuro con ejecución programada.

## Migration Plan

1. Añadir entradas al FINAL de `.github/CODEOWNERS` para las tres rutas.
2. Crear `.github/config-baseline.json` con los hashes de HEAD.
3. Añadir job `config-drift` en `ci.yml` y `config-drift` en `prebuild-governance-complete.needs`.
4. Documentar el procedimiento de actualización del baseline en `docs/CONTEXT-CICD.md` (no en un README del change).

## Rollback

Revertir el commit. Sin efectos secundarios: no hay datos, migraciones ni acoplamiento con la aplicación.
