# Tasks

## 1. Investigación

- [ ] 1.1 Verificar si `apk upgrade --no-cache` resuelve CVE-2026-140044 (busybox) en la versión actual de Alpine
- [ ] 1.2 Comparar el digest de la imagen antes y después de agregar cache-bust ARG
- [ ] 1.3 Evaluar si cambiar `cache-to: type=gha,mode=max` a `mode=min` es suficiente para invalidar la capa de npm ci
- [ ] 1.4 Revisar si hay una versión más reciente de `node:22-alpine` que resuelva los CVEs OS-level
- [ ] 1.5 Decidir estrategia: cache-bust vs base image update vs exceptions (o combinación)

## 2. Implementación (depende de 1.5)

- [ ] 2.1 Implementar la estrategia elegida para invalidar el cache Docker
- [ ] 2.2 Implementar la solución para vulnerabilidades OS-level (apk upgrade o base image update o exception)
- [ ] 2.3 Verificar que los overrides npm toman efecto en el build Docker
- [ ] 2.4 Actualizar `security/exceptions.yml` si se decide exceptuar alguna vulnerabilidad

## 3. Validación

- [ ] 3.1 Push a main y verificar que el scan bloqueante (CRITICAL+HIGH) pase
- [ ] 3.2 Verificar que los steps de #3 (cosign attest) y #5 (ClamAV) se ejecuten
- [ ] 3.3 Ejecutar `openspec validate ci-build-docker-cache-and-vuln-fix`

## 4. Documentación

- [ ] 4.1 Actualizar `docs/CONTEXT-CICD.md` §29 con los hallazgos
- [ ] 4.2 Documentar la estrategia elegida y su justificación

## Notas

Este change es de **investigación + implementación**. Las tareas de investigación (1.x) deben completarse antes de las de implementación (2.x). La decisión de estrategia (1.5) es el gate principal.

Las vulnerabilidades actuales en la imagen son:

- busybox CVE-2026-140044 (HIGH) — OS-level
- cross-spawn CVE-2026-137199 (CRITICAL) + CVE-2026-137197 (HIGH) — npm
- brace-expansion CVE-2026-102276 (HIGH) — npm

Los overrides de npm ya están en `package.json` (v18) pero no toman efecto por el cache Docker.
