# Design: ci-build-docker-cache-and-vuln-fix

## Context

Durante la validación de los 6 changes SECURITY (build-time), el job `trivy` (Security: Image Scan) falló porque la imagen Docker contiene vulnerabilidades CRITICAL/HIGH con fix disponible. Se aplicaron fixes parciales (npm overrides, apk upgrade) en la rama `ci-improvement-v18`, pero el scan bloqueante sigue fallando.

## Hallazgos de investigación (researcher, 2026-12-07)

### Hallazgo 1: El root cause documentado es incorrecto (CRITICAL)

La hipótesis original ("Docker layer cache reutiliza la capa de npm ci cuando el lockfile cambió") contradice la documentación oficial de Docker/BuildKit:

> "Docker's official cache-invalidation docs state COPY layers are keyed by a checksum of the copied file metadata, so changing package.json/package-lock.json MUST invalidate the COPY layer and every layer after it (including the npm ci RUN)."

BuildKit no puede servir una capa stale de npm ci para un lockfile cambiado. La hipótesis necesita **verificación**, no implementación.

**Adicionalmente**: El workflow pasa `GITHUB_SHA` y `SOURCE_DATE_EPOCH` como build-args que se hornean en `dist/version.json`. Dos commits diferentes DEBEN producir digests diferentes. El método de comparación (digests idénticos) fue incorrecto o los archivos no llegaron al build context.

### Hallazgo 2: El problema REAL es `RUN apk upgrade --no-cache` (HIGH)

Las capas RUN se keyean solo por el string del comando + cadena padre. NUNCA se re-ejecutan automáticamente:

> "Rebuilding the image one week later will still get you the same packages as before."

Combinado con el FROM pineado por digest (`node:22-alpine@sha256:...`), el base nunca cambia. **Este es el verdadero problema de cache.**

### Hallazgo 3: Las opciones propuestas son incorrectas o insuficientes

| Opción original           | Veredicto           | Razón                                                                                                                                                                                                                      |
| ------------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A: ARG CACHE_BUST global  | ❌ Blunt instrument | Equivalente a `--no-cache` para todo downstream. Destruye todo caching. Si se necesita, usar `--no-cache-filter=base` (targeted).                                                                                          |
| B: mode=min               | ❌ No resuelve      | mode=min exporta solo capas de la imagen final. Las capas intermedias de deps/build se rebuildarían en cada build (costo CI alto), mientras que la capa de apk-upgrade SÍ es parte de la imagen final y seguiría cacheada. |
| C: --no-cache             | ⚠️ Parcial          | Fija el staleness pero es la opción más lenta y solo para esa ejecución. El siguiente build cacheado vuelve a estar stale.                                                                                                 |
| D: Registry cache con SHA | ❌ Siempre fría     | Cada SHA escribe un tag que ningún build futuro lee. El patrón correcto es un tag mutable rolling.                                                                                                                         |

### Hallazgo 4: Estrategia enterprise recomendada

1. **Verificar primero** — Ejecutar `docker buildx build --progress=plain` en dos commits que difieran solo en el lockfile. Capturar si npm ci y apk upgrade reportan CACHED o RUN. Esto separa:
   - H1: Los archivos no llegaron al build context
   - H2: Los overrides son inefectivos (copies vendored/bundled)
   - H3: Cache stale real (menos probable, contradice docs)

2. **Fixear el verdadero stale (OS packages)** — Rebuild semanal programado usando `--no-cache-filter=base` (input `no-cache-filters` de build-push-action). Merge los PRs de Dependabot para digest bumps dentro del SLA HIGH (30 días).

3. **Exception para busybox** — Solo si el digest bump no puede aterrizar dentro del SLA. Expiración ≤30 días, controles compensatorios, ticket vinculado al PR de digest bump. NO exceptuar las findings npm (tienen fix).

4. **Fix npm, no exceptuar** — Los overrides ya están en v18. Solo necesitan que el cache se invalide (o que se verifique que ya se invalidan).

5. **Mantener mode=max** — Es correcto para multi-stage. mode=min no resuelve y agrega costo.

### Hallazgo 5: Excepciones OWASP

El repo ya tiene la infraestructura de excepciones alineada con OWASP:

- Max 90 días, blocking expiry check, CODEOWNERS review, ticket
- OWASP DevSecOps Guideline: documented, time-boxed risk acceptance with owner and hard expiry
- OWASP OVMG: expiry + compensating controls

**Recomendación**: Exception para busybox HIGH solo si el digest bump no aterriza en 30 días. Reason debe nombrar controles compensatorios (non-root USER app, dumb-init PID1, minimal runtime, Trivy gate) y el ticket del digest-bump PR.

### Hallazgo 6: Problemas adicionales identificados

- **GHA cache throttling**: `type=gha` está sujeto a throttling de API durante import/export. Docker docs recomiendan un token.
- **Cache mount persistence**: `--mount=type=cache` (Dockerfile:54) no se persiste entre runners CI. El cache de npm está frío en cada run CI. Nota de performance, no de correctness.
- **No hay rebuild semanal**: El repo tiene scans semanales (scheduled-security.yml, scheduled-quality.yml) pero no un rebuild programado de imágenes.

## Decisiones (resueltas)

- [x] Verificar root cause con build local (`--progress=plain`) — H1/H2/H3
- [x] Decidido: scheduled rebuild con `no-cache-filters: base` (implementado en build.yml con `schedule: cron`).
- [x] Decidido: exception para busybox N/A (N/A documentado; digest bump dentro del SLA HIGH 30 días).
- [x] No se necesita change separado: el rebuild semanal vive en `build.yml` (`schedule` trigger).

## Threat model (N/A — build/infra)

- Secretos: `GITHUB_TOKEN` con permisos mínimos (`contents: read`, `packages: write`, `id-token: write`).
- PRs de fork: `schedule` solo corre en el repo default branch; forks no ejecutan schedule.
- Attestation: `attest` ahora corre en push + schedule (no merge_group).

## Migración / Rollback

- Revertir el commit restaura el workflow anterior (sin schedule ni no-cache-filters).
- Rollback parcial: eliminar el trigger `schedule` sin tocar el resto.

## Investigación adicional necesaria

- Ejecutar `docker buildx build --progress=plain` en dos commits que difieran solo en el lockfile
- Verificar `npm ls cross-spawn brace-expansion` dentro del deps stage
- Comparar digest de imagen antes y después
- Revisar si hay una versión más reciente de `node:22-alpine` que resuelva CVE-2026-140044

## Fuentes

- Docker official docs: cache invalidation, gha/registry backends, best practices
- OWASP DevSecOps Guideline, OWASP OVMG
- UK MoJ hmpps-base-container-images (patrón de scheduled rebuild)
- Repositorio: Dockerfile, build.yml, dependabot.yml, security/exceptions.yml, security/SLA.md
