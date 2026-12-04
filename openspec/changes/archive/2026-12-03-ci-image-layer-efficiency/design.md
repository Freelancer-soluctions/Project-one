# Design

## Context

Este change implementa el job `image-layer-efficiency` en build.yml usando dive con `.dive-ci` config. dive es "beta quality" y el README no documenta el código de salida (verificado empíricamente con 0.13.1: exit 0 pass / exit 1 fail). El job construye la imagen localmente y ejecuta dive con `--ci`.

## Goals / Non-Goals

**Goals:**

- Implementar dive como gate bloqueante (exit code 1 si falla).
- Crear `.dive-ci` con reglas conservadoras (0.9 / 50 MiB / 0.2).
- Construir imagen localmente en el job (PR coverage).
- Cablear al agregador `build-quality-complete`.
- Documentar rollback path (2 líneas).

**Non-Goals:**

- No modificar el Dockerfile.
- No calibrar thresholds (fase 2, después de 2-4 semanas de datos).

## Decisions

### D1: Build local en el job (PR coverage)

**Decisión:** Construir la imagen localmente en el job —con buildx y `outputs: type=docker,dest=<tar>`, no con
`docker build`— y analizar ese tar con `dive --source docker-archive`.

**Rationale:** Permite cobertura de PRs (el gate se ejecuta antes del push). La imagen publicada solo existe después
del push. El export a tar evita depender del daemon Docker (el entorno de desarrollo no tiene uno) y es el mismo
patrón que `artifact-content-validation`: `--source docker-archive` lee el tar sin engine.

**Mitigación:** Cache de BuildKit layers (`cache-from: type=gha,scope=server-image`, el mismo scope que `image`).

**Coste:** es el **tercer** build de la imagen en el workflow; la caché amortigua pero el coste real se mide en el
primer run.

### D2: Reglas conservadoras iniciales

**Decisión:** `lowestEfficiency: 0.9`, `highestWastedBytes: 50MiB`, `highestUserWastedPercent: 0.2`.

**Rationale:** Evita falsos positivos iniciales. Calibrar a 0.95 / 20 MiB / 0.1 después de 2-4 semanas de datos.

### D3: Gate bloqueante con rollback documentado

**Decisión:** Job sin `continue-on-error`, cableado al agregador. Rollback: cambiar a `continue-on-error: true` y quitar del agregador (2 líneas).

**Rationale:** Gate bloqueante desde el día 1, pero con rollback rápido si dive es flaky.

### D4: Pin de versión de dive

**Decisión:** Pin dive **0.13.1** en `mise.toml` (`"aqua:wagoodman/dive"`) + `mise.lock` con checksums por
plataforma, instalado en el job con `mise install --locked`.

**Rationale:** Seguridad de supply chain y SSOT único del toolchain (`AGENTS.md`). El design original proponía
descarga directa desde GitHub releases como "excepción a Mise", pero aqua publica dive con checksums para
linux/macos/windows — igual que se hizo con container-structure-test — así que la excepción no hace falta.

### D5: `.dive-ci` en la raíz

**Decisión:** Archivo `.dive-ci` versionado en la raíz del repo.

**Rationale:** Consistencia entre local y CI. El desarrollador puede ejecutar `dive --ci` localmente.

### D6: Gate e informe en steps separados

**Decisión:** ejecutar dive **dos veces**: `--ci --ci-config .dive-ci` (gate, exit 1 si falla) y `--json`
(diagnóstico, `continue-on-error: true`), sobre el mismo tar.

**Rationale:** premisa falsa del plan original: `--ci` **+** `--json` en una sola invocación escribe el informe y
devuelve **0 sin evaluar reglas** (verificado con 0.13.1). Un solo step habría dejado el gate permanentemente verde.
También se verificó que sin el wrapper `rules:` dive ignora los umbrales.

## Risks / Trade-offs

- [Riesgo] dive es "beta quality" → puede ser flaky. → Mitigación: calibrar thresholds, rollback path de 2 líneas.
- [Riesgo] Build local es pesado (~10-20 min). → Mitigación: cache de BuildKit layers.
- [Riesgo] README no documenta exit code (verificado empíricamente con 0.13.1). → Mitigación: documentar en el job.

## Migration Plan

1. Crear `.dive-ci` en la raíz.
2. Añadir job `image-layer-efficiency` en build.yml.
3. Cablear al agregador `build-quality-complete`.
4. Actualizar doc.

## Open Questions

- ¿Se debe añadir dive a Mise toolchain? **Resuelto: sí** — `aqua:wagoodman/dive` en `mise.toml` + `mise.lock`
  (D4). El plan original lo aparcaba a fase 2 con descarga manual y `sha256sum -c`; comprobado que aqua publica dive
  con checksums por plataforma, la excepción al SSOT no hacía falta.

## Verification Evidence (2026-12-03)

Sin daemon Docker en el entorno de desarrollo, así que la verificación usó tars en formato `docker save`
sintetizados a mano (`.tmp/`):

- imagen sana (una capa, 1 MiB que permanece) → **exit 0**, `Result:PASS [3/3]`;
- imagen con 3 MiB escritos y borrados en la capa siguiente → **exit 1**, `lowestEfficiency=0 < 0.9` y
  `highestUserWastedPercent=+Inf > 0.2`;
- tar ilegible → **exit 1** (fail-closed);
- `highestWastedBytes: 100000` falla y `1MiB` se parsea como 1 048 576 bytes (misma semántica);
- comparaciones **estrictas**: con `highestWastedBytes: 3145728` (exactamente los bytes desperdiciados medidos) y
  `lowestEfficiency: 0` (exactamente la eficiencia medida) dive da **PASS**; el comentario del README ("at least")
  sugiere lo contrario, así que los comentarios de `.dive-ci` siguen al binario, no al README;
- `--ci --json report.json` sobre la imagen mala → **exit 0** (motivo de D6).

## Rollback Path (documentado)

Si dive resulta flaky o inestable:

1. Cambiar `continue-on-error: true` en el job `image-layer-efficiency` (1 línea).
2. Quitar `- image-layer-efficiency` de `needs` de `build-quality-complete` (1 línea).
   Total: 2 líneas. El gate deja de bloquear; el job sigue reportando como standalone check.
