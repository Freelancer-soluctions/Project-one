# Design: pbt-candidate-locations

## Context

Análisis del researcher (2026-11-06) identificó ~25 candidatos para PBT distribuidos en 5 capas. La infraestructura PBT ya existe (fast-check, setup global, gate blocking, numRuns/seeds). El change `ci-pbt-gaps-implementation` ya cubre los P1 (sanitizePrismaMessage, parseMentions, extractMentionIds, getSafePagination, RSVP model-based, JWT round-trip/tamper/expiry, mutation coordination, generator health). Este change implementa los candidatos restantes de prioridad media y baja.

## Goals / Non-Goals

**Goals:**

- Catalogar candidatos por capa y prioridad.
- Definir invariantes propuestas por candidato.
- Establecer estrategia (numRuns, seeds, gate, archivos).

**Non-Goals:**

- No reimplementar candidatos ya cubiertos por `ci-pbt-gaps-implementation` (sanitizePrismaMessage, parseMentions, extractMentionIds, getSafePagination, RSVP model-based, JWT round-trip/tamper/expiry, mutation coordination, generator health).
- No implementar candidatos que requieran DB real (Prisma DB invariants) — esos van en un change separado.
- No migrar a `@fast-check/vitest` ni fast-check 5.0 — esos son P2/P3.

## Decisions

- **D1 — Priorización**: alta (utils, parsers), media (schemas, services), baja (store).
- **D2 — Testabilidad**: solo funciones puras/semi-puras; async-DB dependientes excluidas.
- **D3 — Naming**: `*.properties.unit.test.*` (server: `tests/unit/properties/`, client: `src/properties/` o colocado), coherente con los scripts `test:unit`/`test:pbt` y los archivos existentes.
- **D4 — Semi-pura**: una función es semi-pura si no accede a DB/IO y sus dependencias de entorno (sessionStorage, cheerio, Intl) son inyectables o mockeables en el test. Funciones async con I/O real se excluyen.
- **D4 — Gate**: blocking (ya implementado en `property-tests` job).
