# Tasks

## 1. Implementación

- [x] 1.1 Editar `.github/workflows/build.yml`: en el step `Build and push` del job `image`, condicionar `cache-to` a `github.event_name != 'pull_request'` y verificar con `actionlint` que el YAML sigue siendo válido
- [x] 1.2 Actualizar el comentario existente del workflow ("Sin cache npm") para mencionar también la restricción de `cache-to` Docker en PRs

## 2. Verificación

- [x] 2.1 Abrir un PR de prueba y confirmar en los logs de `build-push-action` que no se escribe caché (`cache-to` vacío) mientras `cache-from` sigue activo
- [x] 2.2 Ejecutar `openspec validate ci-build-cache-poisoning` y confirmar que pasa
