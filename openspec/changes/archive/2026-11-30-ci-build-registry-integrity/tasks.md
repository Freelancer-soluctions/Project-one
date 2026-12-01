# Tasks

## 1. Implementación

- [x] 1.1 Añadir `registry=https://registry.npmjs.org/` a `.npmrc` raíz y verificar con `npm config get registry` que resuelve correctamente
- [x] 1.2 Añadir un step al job `lockfile-audit` en `.github/workflows/ci.yml` que falle si algún `resolved` del `package-lock.json` es una URL absoluta distinta de `https://registry.npmjs.org/` (excluyendo `git+`, `file:` y paths de workspace)
- [x] 1.3 Documentar la decisión en `docs/CONTEXT-CICD.md` (sección supply chain)

## 2. Verificación

- [x] 2.1 Ejecutar el job en un PR de prueba y confirmar que pasa con el lockfile actual
- [x] 2.2 Ejecutar `openspec validate ci-build-registry-integrity` y confirmar que pasa
