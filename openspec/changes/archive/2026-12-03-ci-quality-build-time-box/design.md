# Design

## Context

Este change es puramente de documentación. No modifica código, workflows, ni comportamiento del sistema. El trabajo consiste en actualizar `docs/ci-cd/ci-cd-pipeline-empresarial.md` (caja QUALITY build-time, diagrama 23.3, matriz §23.3.2, línea 3374) y documentar que `docs/CONTEXT-CICD.md` no requiere cambios ahora. La motivación completa está en `proposal.md`.

La caja QUALITY (build-time) actual del doc (líneas 3399–3416) contiene 3 líneas genéricas que no reflejan los hallazgos verificados por el researcher. El diagrama 23.3 tiene el mismo bloque desactualizado. La matriz §23.3.2 tiene filas QUALITY pre-build/post-build que deben reconciliarse.

## Goals / Non-Goals

**Goals:**

- Reemplazar la caja QUALITY (build-time) del doc y del diagrama 23.3 con el bloque de 6 items verificados.
- Documentar las decisiones de diseño (Dockle no añadir, CST modo mantenimiento, dive exit 1 confirmado, Trivy non-root flag deshabilitado por defecto, Hadolint DL3057 Ignore default, ZAP Low, NIST SSDF sin tarea de inspección).
- Registrar el movimiento a Stage 2 de Spectral/oasdiff/tsconfig-Dockerfile y reconciliar la matriz.
- Mantener la alineación ASCII del diagrama (~86 chars/línea).
- Preservar las convenciones del doc (marcadores BLOQUEANTE/INFORMATIVO, tags [SL]/[F1]/[DD]).

**Non-Goals:**

- No implementar los jobs de calidad en GitHub Actions (solo documentar).
- No añadir Dockle (decisión tomada: solape con Trivy/Hadolint).
- No modificar `docs/CONTEXT-CICD.md` (sin cambios necesarios ahora).
- No crear nuevos workflows ni modificar código de aplicación.

## Decisions

### D1: Caja QUALITY con 6 items, marcando bloqueante vs informativo

**Decisión:** Cada item de la caja lleva marcador explícito de severidad (BLOQUEANTE/INFORMATIVO) y fuente.

- Bundle Size Budget (size-limit) — BLOQUEANTE · solo frontend
- Bundle Analysis (informe del analizador, importación parcial) — INFORMATIVO · solo frontend
- Source maps: ocultos + subidos al sistema de errores + fuera de lo publicado — INFORMATIVO/higiene (ZAP = Low)
- Artifact Content Validation (container-structure-test) — archivos esperados (`version.json`) y ausentes (`.git`, `.env`, tests) + metadatos; driver `tar`
- Etiquetas OCI + `version.json` coherentes con el commit (`created`, `revision`, `source`, `version`) — aserción de diseño propio (la OCI spec solo define las claves)
- Image layer efficiency (dive CI, `.dive-ci` con `lowestEfficiency`/`highestWastedBytes`/`highestUserWastedPercent`)

**Rationale:** El doc ya usa este patrón en la caja SECURITY (líneas 2904–2917) con sub-líneas `│`. La coherencia visual facilita la lectura. Los marcadores de severidad evitan que source maps (ZAP Low) se traten como gate bloqueante.

**Alternativas consideradas:** (a) Mantener la caja de 3 líneas genéricas — rechazado porque no refleja los hallazgos verificados. (b) Añadir Dockle como 7º item — rechazado por solape con Trivy/Hadolint (ver D2).

### D2: Dockle NO se añade (solape con Trivy + Hadolint)

**Decisión:** Dockle no se añade a la caja QUALITY ni a SECURITY.

**Rationale:** Trivy (Stage 3 SECURITY) ya cubre no-root (DS002) y secretos (activado por defecto). Hadolint (Stage 2 pre-build) cubre DL3002 (last user not root), DL3007 (no `:latest`), DL3020 (COPY vs ADD), DL3012 (multiple HEALTHCHECK). El solape es real para no-root/secretos/latest/COPY-ADD.

**Matiz documentado:** Trivy non-root requiere `--image-config-scanners misconfig` o `--compliance docker-cis-1.6.0` (deshabilitado por defecto). Hadolint DL3057 (HEALTHCHECK missing) tiene severidad default `Ignore`. El hueco residual (HEALTHCHECK, `.git`/`.cache`) queda cubierto por container-structure-test (ausencia de archivos) y, si se quiere, por `--compliance docker-cis-1.6.0`.

**Alternativas consideradas:** (a) Añadir Dockle como complemento — rechazado por redundancia. (b) Usar `--compliance docker-cis-1.6.0` en Trivy — documentado como opción, no obligatorio.

### D3: container-structure-test como gate de contenido del artifact

**Decisión:** Usar CST para validar archivos esperados (`version.json`) y ausentes (`.git`, `.env`, tests) + metadatos. Driver `tar` para CI sin daemon Docker.

**Rationale:** CST es la única herramienta verificada que valida contenido/estructura de contenedores con driver tar (sin daemon). Google Open Source Blog confirma "Dockerless Test Runs… tar-based test driver… all file-related tests… without a working Docker daemon".

**Limitaciones documentadas:**

- CST está en modo mantenimiento (README: "not an officially supported Google project, and currently in maintainence mode"; "Container builds are currently not updated with new releases").
- `commandTests` NO soportan driver tar (solo file/metadata).
- Exit codes del binario no documentados → probar empíricamente antes de usar como gate.
- YAML de tests debe generarse en el pipeline con `${{ github.sha }}` (un YAML estático no puede llevar el commit).

**Alternativas consideradas:** (a) Dockle — rechazado por solape (D2). (b) Trivy config check — cubre parte pero no archivos esperados/ausentes.

### D4: dive como gate de eficiencia de capas

**Decisión:** Usar dive con `.dive-ci` (configuración YAML) con reglas `lowestEfficiency`, `highestWastedBytes`, `highestUserWastedPercent`. Exit code 1 confirmado en código fuente.

**Rationale:** README documenta las reglas y el formato de config. El código fuente (`run.go`, `cli.go`) confirma exit code 1 al incumplir una regla. Las reglas miden capas propias (base image NOT included).

**Limitaciones documentadas:**

- dive es "beta quality" según su README.
- README no documenta el código de salida numérico (confirmado por código fuente, no por docs).
- Requiere probar empíricamente en el repo.

**Alternativas consideradas:** (a) docker history — no tiene reglas ni exit codes. (b) buildkit `--output` con análisis manual — más complejo.

### D5: Source maps como higiene (INFORMATIVO, no bloqueante)

**Decisión:** Source maps se clasifican como INFORMATIVO/higiene, no como gate bloqueante.

**Rationale:** OWASP ZAP alerta 200009 clasifica source maps expuestos como Risk: Low (CWE-200). Sentry recomienda borrarlos tras subir (`sourcemaps.delete: true`). El gate debe reflejar esa proporción: ocultos + subidos al sistema de errores + fuera de lo publicado.

**Alternativas consideradas:** (a) Gate bloqueante — rechazado por ZAP Low. (b) No mencionar — rechazado por ser buena práctica de higiene.

### D6: Etiquetas OCI + version.json como aserción de diseño propio

**Decisión:** Documentar la coherencia de etiquetas OCI y `version.json` con el commit como "aserción de diseño propio sobre claves estándar".

**Rationale:** La especificación OCI define las claves `org.opencontainers.image.created` (RFC 3339), `.revision` (source control revision identifier), `.source` (URL to get source code), `.version`. Google SRE book respalda embeber revisión y fecha de build. Pero ninguna fuente prescribe la comprobación de coherencia — es diseño propio.

**Alternativas consideradas:** (a) Tratar como estándar prescriptivo — rechazado porque la OCI spec solo define las claves. (b) No incluir — rechazado porque es una buena práctica de trazabilidad.

### D7: Movimiento de Spectral/oasdiff/tsconfig-Dockerfile a Stage 2

**Decisión:** Registrar en la caja que Spectral, oasdiff y verificación tsconfig/Dockerfile se movieron al Stage 2 (pre-build quality), y reconciliar la matriz §23.3.2. Hadolint ya vive en Stage 2 (pre-build) y no forma parte del movimiento; la caja solo lo cita como cobertura preexistente (DL3002/DL3007/DL3020/DL3012).

**Rationale:** El reporte original ya los había movido. El doc debe reflejar esto para no dejar contradictoria la matriz.

### D8: CONTEXT-CICD.md sin cambios ahora

**Decisión:** No modificar `docs/CONTEXT-CICD.md` ahora. Documentar el no-cambio.

**Rationale:** Grep (2026-12-03) muestra referencias a CST en §12.2/§29 (líneas ~298, ~2315, ~2346) añadidas por changes hermanos (`ci-build-security-aggregator`, `ci-build-sbom-validation`). No se modifica `CONTEXT-CICD.md` en este change; las referencias existentes bastan para trazabilidad hasta que los jobs se implementen, siguiendo el precedente de la nota D3.

## Risks / Trade-offs

- [Riesgo] La caja QUALITY debe preservar la alineación ASCII del diagrama 23.3 (~86 chars/línea). → Mitigación: verificar ancho de cada línea del bloque antes de escribir.
- [Riesgo] La matriz §23.3.2 tiene filas QUALITY pre-build/post-build que deben reconciliarse. → Mitigación: revisar y actualizar las filas correspondientes para no dejar contradictorias.
- [Riesgo] El doc es extenso (~11,925 líneas); los ajustes deben ser precisos para no romper la estructura. → Mitigación: editar solo las secciones identificadas (caja, diagrama, matriz, línea 3374).
- [Riesgo] container-structure-test está en modo mantenimiento; puede quedar obsoleto. → Mitigación: documentar la limitación y considerar alternativas (Trivy config check) como fallback.

## Migration Plan

1. Editar `docs/ci-cd/ci-cd-pipeline-empresarial.md`:
   a. Línea 3374: enlazar con nuevo item de coherencia.
   b. Líneas 3399–3416: reescribir caja QUALITY con 6 items.
   c. Añadir sección de límites/pruebas pendientes después de la caja.
   d. Diagrama 23.3: sustituir 3 líneas por 6 + pie.
   e. Matriz §23.3.2: reconciliar filas QUALITY.
2. Verificar `openspec list` y `docs/learning/quality-gates.md` para detectar changes activos.
3. Documentar en el change que `CONTEXT-CICD.md` no requiere cambios ahora.

## Open Questions

- ¿Los items "coherencia OCI/version.json" y "source maps" deben entrar como BLOQUEANTE o INFORMATIVO? **Resuelto (2026-12-03)**: OCI/version.json → BLOQUEANTE (aserción de diseño propio, ya marcado así en el doc); source maps → INFORMATIVO/higiene (ZAP Low). Se deja documentado como decisión final.
- ¿El nuevo gate (Artifact Content Validation) debe ser bloqueante del stage o job independiente? (Se documenta como job independiente por defecto, siguiendo el precedente de `build-security-complete`.)
