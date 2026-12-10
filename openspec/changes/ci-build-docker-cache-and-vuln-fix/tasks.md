# Tasks

## 1. Verificación del root cause (GATE PRINCIPAL)

- [x] 1.1 Ejecutar `docker buildx build --progress=plain` en dos commits que difieran solo en el lockfile. Capturar si npm ci y apk upgrade reportan CACHED o RUN.
- [x] 1.2 Verificar `npm ls cross-spawn brace-expansion` dentro del deps stage para descartar H2 (overrides inefectivos)
- [x] 1.3 Comparar digest de imagen antes y después del cambio de lockfile
- [x] 1.4 Documentar hallazgos y determinar cuál de H1/H2/H3 es la causa real

## 2. Investigación de estrategia (depende de 1.4)

- [x] 2.1 Evaluar si `--no-cache-filter=base` (targeted) es suficiente para resolver el staleness de apk upgrade
- [x] 2.2 Revisar si hay una versión más reciente de `node:22-alpine` que resuelva CVE-2026-140044 (busybox)
- [x] 2.3 Verificar si el cache-bust scoped a deps (`--no-cache-filter=deps`) es necesario además del base
- [x] 2.4 Decidir estrategia final: cache-bust scoped vs base image update vs exception (o combinación)
- [x] 2.5 Decidir si se necesita un change separado para el rebuild semanal

## 3. Implementación (depende de 2.4)

- [x] 3.1 Implementar la estrategia elegida para invalidar el cache Docker
- [x] 3.2 Implementar la solución para vulnerabilidades OS-level (apk upgrade mejorado, base image update, o exception)
- [x] 3.3 Verificar que los overrides npm toman efecto en el build Docker (o exceptuar si no)
- [x] 3.4 (N/A: scan local sin HIGH/CRITICAL; no se añade excepción) Agregar exception a `security/exceptions.yml` para busybox (si se decide) con expiración ≤30 días, controles compensatorios, y ticket vinculado

## 4. Validación

- [ ] 4.1 Push a main y verificar que el scan bloqueante (CRITICAL+HIGH) pase
- [ ] 4.2 Verificar que los steps de #3 (cosign attest) y #5 (ClamAV) se ejecuten
- [x] 4.3 Ejecutar `openspec validate ci-build-docker-cache-and-vuln-fix`

## 5. Documentación

- [x] 5.1 Actualizar `docs/CONTEXT-CICD.md` §29 con los hallazgos
- [x] 5.2 Documentar la estrategia elegida y su justificación
- [x] 5.3 (N/A: Dockerfile sin cambios) Actualizar `docs/learning/containerfile-lint.md` si aplica

## Notas

### Vulnerabilidades actuales en la imagen (identificadas por scan local)

- busybox CVE-2026-140044 (HIGH) — OS-level, Alpine
- cross-spawn CVE-2026-137199 (CRITICAL) + CVE-2026-137197 (HIGH) — npm
- brace-expansion CVE-2026-102276 (HIGH) — npm

### Fixes ya aplicados (v18, no efectivos por cache)

- npm overrides: ws ^8.23.0, cross-spawn ^7.0.7, engine.io ^6.6.13, brace-expansion ^2.1.5
- apk upgrade --no-cache en Dockerfile
- package-lock.json actualizado

### Hallazgos de investigación (researcher)

- El cache de npm ci NO puede estar stale (BuildKit invalida COPY por checksum)
- El verdadero stale es `RUN apk upgrade --no-cache` bajo FROM pineado
- mode=min no resuelve y agrega costo
- CACHE_BUST global es blunt instrument
- Registry cache con SHA es siempre fría
- La estrategia enterprise es: rebuild semanal con `--no-cache-filter=base` + merge Dependabot PRs + exception temporal para busybox

### Gate principal

La tarea 1.4 (verificación del root cause) es el gate. Las tareas de implementación (3.x) dependen de la decisión de estrategia (2.4), que depende de la verificación (1.4).
