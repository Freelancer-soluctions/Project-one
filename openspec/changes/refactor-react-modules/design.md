# Design: Refactor React Modules

## Technical Approach

Adoptar el patrón **Strangler Fig** por pantalla/ruta: nuevas piezas crecen alrededor de la implementación vieja; cada PR extrae un componente/hook/utilidad manteniendo la app funcional. Separar cambios mecánicos (mover archivos) de cambios de lógica (refactor) en PRs distintos.

Capas (Martin Fowler): Vista (componentes delgados/puros) → Hooks (estado/efectos) → Dominio (reglas de negocio sin React) → Acceso a datos (módulo `api/` del feature).

## Migration Plan

1. Establecer línea base: tests de caracterización de los módulos a tocar.
2. Activar enforcement: `--max-warnings 0`, reglas ESLint de la guía, ratchet de violaciones preexistentes.
3. Por módulo: mover archivos → extraer utils → extraer hooks → simplificar componente → actualizar tests.
4. Componer features en `app/`; eliminar barrel files y cross-feature imports.
5. Eliminar código legacy solo cuando el nuevo esté verificado.

## Rollback

- Cada PR es revertible de forma independiente.
- Cambios de estructura de carpetas se hacen en PRs mecánicos separados.
- Feature flags para swaps a nivel de ruta cuando aplique.
- Mantener código viejo hasta verificar el nuevo (expand/contract).

## ADR

Referencia: crear ADR si el refactor introduce decisiones arquitectónicas transversales (nueva estructura de carpetas, boundaries). Usar `/create-adr` cuando se concrete la decisión.

## Threat Model

Sin cambios de seguridad; se mantiene la validación existente. Verificar que no se introduzcan `dangerouslySetInnerHTML` ni URL sin validar (OWASP).
