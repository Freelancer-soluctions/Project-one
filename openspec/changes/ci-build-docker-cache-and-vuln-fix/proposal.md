# Proposal: ci-build-docker-cache-and-vuln-fix

## Why

Durante la validación de los changes SECURITY (build-time) (#1-#6) en push a main, el job `trivy` (Security: Image Scan) falló porque la imagen Docker contiene vulnerabilidades CRITICAL/HIGH con fix disponible. Se aplicaron fixes parciales (npm overrides, apk upgrade) en la rama `ci-improvement-v18`, pero el scan bloqueante sigue fallando porque:

1. **Docker layer cache no invalida** — GitHub Actions cache (`cache-from: type=gha`) reutiliza layers antiguos, por lo que los cambios de dependencias no se reflejan en la imagen resultante. El digest de la imagen es idéntico antes y después de los fixes.

2. **Vulnerabilidades OS-level (Alpine)** — `busybox CVE-2026-140044 (HIGH)` proviene del base image `node:22-alpine`. El `apk upgrade` puede no resolverlo si la versión fijada del base image no tiene el fix.

3. **Vulnerabilidades npm residuales** — `cross-spawn CVE-2026-137199 (CRITICAL)` y `brace-expansion CVE-2026-102276 (HIGH)` siguen presentes porque los overrides no toman efecto en el build Docker (cache).

4. **Estrategia no definida** — No está claro si la mejor solución es:
   - Invalidar el cache Docker (cache-bust)
   - Actualizar el digest del base image
   - Agregar las vulnerabilidades a `security/exceptions.yml` como medida temporal
   - Una combinación de las anteriores

## What Changes

- Documentar el problema del cache Docker y las opciones de solución
- Investigar la mejor estrategia (cache-bust vs base image update vs exceptions)
- Implementar la solución elegida
- Validar que el scan bloqueante pase en CI

## Non-goals

- No crea changes nuevos de Stage 4 (SECURITY/TESTING/QUALITY).
- No modifica el agregador `build-complete` (solo añade trigger `schedule`).
- No añade excepción para busybox (digest bump dentro del SLA HIGH 30 días).

## Impact

- Afecta: `.github/workflows/build.yml` (job trivy), `apps/server/Dockerfile`, `package.json` (overrides), `security/exceptions.yml`
- Bloquea: Validación de changes #3 (scan-evidence) y #5 (malware-scan) en CI
- Requiere: Push a main + ejecución del job trivy
