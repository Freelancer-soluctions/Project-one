# Design: ci-build-docker-cache-and-vuln-fix

## Context

Durante la validación de los 6 changes SECURITY (build-time), el job `trivy` (Security: Image Scan) falló porque la imagen Docker contiene vulnerabilidades CRITICAL/HIGH con fix disponible. Se aplicaron fixes parciales (npm overrides, apk upgrade) en la rama `ci-improvement-v18`, pero el scan bloqueante sigue fallando.

## Problemas identificados

### 1. Docker layer cache no invalida

**Síntoma**: El build de Docker produce la misma imagen digest (`sha256:272675f6...`) antes y después de cambiar `package.json` y `package-lock.json`.

**Causa probable**: GitHub Actions usa `cache-from: type=gha` y `cache-to: type=gha,mode=max`. El cache de layers reutiliza la capa de `npm ci` aunque el lockfile cambió.

**Opciones**:

- **A)** Agregar `ARG CACHE_BUST` al Dockerfile que cambie en cada build → fuerza rebuild de todas las capas
- **B)** Cambiar `cache-to` a `mode=min` → solo cachea capas finales, no intermedias
- **C)** Agregar `--no-cache` al build → más lento pero siempre fresco
- **D)** Usar `cache-from: type=registry` con un tag que incluya el commit SHA

**Recomendación**: Opción A (cache-bust ARG) — mínimo impacto, controlado, reversible.

### 2. Vulnerabilidades OS-level (Alpine)

**Síntoma**: `busybox CVE-2026-140044 (HIGH)` en la imagen. El `apk upgrade --no-cache` se agregó al Dockerfile pero puede no resolver si la versión fijada del base image no tiene el fix.

**Opciones**:

- **A)** Actualizar el digest del base image (`node:22-alpine`) a una versión más reciente
- **B)** Agregar busybox a `security/exceptions.yml` con justificación y expiración
- **C)** Usar una imagen base diferente (ej. `node:22-slim` basada en Debian)

**Recomendación**: Investigar primero si `apk upgrade` resuelve el CVE. Si no, opción B (exception) como medida temporal mientras se actualiza el base image.

### 3. Vulnerabilidades npm residuales

**Síntoma**: `cross-spawn CVE-2026-137199 (CRITICAL)` y `brace-expansion CVE-2026-102276 (HIGH)` siguen presentes en la imagen a pesar de los overrides.

**Causa**: El cache Docker reutiliza la capa de `npm ci` con las versiones antiguas.

**Opciones**:

- **A)** Resolver #1 (cache-bust) → los overrides tomarán efecto automáticamente
- **B)** Agregar a `security/exceptions.yml` como medida temporal

**Recomendación**: Opción A (resolver #1 primero). Si #1 no resuelve, opción B.

### 4. Estrategia general

**Pregunta abierta**: ¿Deberíamos:

- Fixear todas las vulnerabilidades (más trabajo, más seguro)
- Exceptuar las que no tienen fix fácil (más rápido, menos seguro)
- Una combinación (fixear lo fácil, exceptuar lo difícil)

**Recomendación**: Combinación — fixear las npm (overrides + cache-bust) y exceptuar las OS-level (base image pinned) hasta que se actualice el digest.

## Decisiones pendientes

- [ ] ¿Cache-bust ARG o cambiar cache-to?
- [ ] ¿Actualizar digest del base image o exceptuar busybox?
- [ ] ¿Cuánto tiempo de expiración para las exceptions? (máx 90 días según policy)
- [ ] ¿Se necesita un change separado para actualizar el base image digest?

## Investigación adicional necesaria

- Verificar si `apk upgrade` resuelve CVE-2026-140044 en la versión actual de Alpine
- Verificar si el cache-bust invalida efectivamente la capa de npm ci
- Comparar el tamaño/tiempo de build con y sin cache
- Revisar si hay una versión más reciente de `node:22-alpine` que resuelva los CVEs OS-level
