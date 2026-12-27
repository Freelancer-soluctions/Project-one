# Proposal

## Why

Property-Based Testing en Project One tiene infraestructura sólida (fast-check 4.10.2, gate blocking, nightly exploration, lint purity, failure summary) pero la **cobertura es parcial**: solo 5 archivos de propiedades (2 client, 3 server) con 34 propiedades sobre money, schemas, pagination y domain invariants. La investigación contra el estado del arte (fast-check docs v4/v5, Zod differential tests, Stryker) identificó 5 gaps P1 que son accionables y de alto impacto: (1) la coordinación mutation×PBT no está wired (runtime tax oculto o kill-rate bajo), (2) no hay guardia contra collapse silencioso de generadores, (3) parsers críticos (mentions, JWT, sanitizePrismaMessage) no tienen PBT aunque son superficie de inyección, (4) JWT no tiene round-trip/tamper/expiry properties, (5) el state machine de RSVP solo se testea pairwise, nunca como secuencias de comandos.

## What Changes

- **Wire `PBT_NUMRUNS` en mutation workflow**: auditar runtime actual y setear valor explícito (100) en jobs de Stryker, con documentación del trade-off.
- **Generator health properties**: agregar `fc.statistics`/`fc.sample` assertions para cada generador de dominio, guardando contra collapse silencioso de valores.
- **Parser PBT**: propiedades sobre `parseMentions`, `extractMentionIds`, `sanitizePrismaMessage` — never-throws, id-subset, pattern-absence for injection, con generador `fc.letrec` para HTML anidado.
- **JWT PBT**: round-trip sign↔verify, bit-flip rejection, expiry boundary con clock inyectado, alg-confusion rejection.
- **Model-based testing para RSVP state machine**: `fc.commands` + `fc.asyncModelRun` con secuencias de register/confirm/waitlist/cancel y consistencia de transiciones entre SUT y modelo de referencia.

## Capabilities

### New Capabilities

- `pbt-mutation-coordination`: política explícita de `PBT_NUMRUNS` en jobs de Stryker con auditoría de runtime y documentación del trade-off.
- `pbt-generator-health`: guardia contra collapse de generadores usando `fc.statistics`/`fc.sample` en CI.
- `pbt-parser-invariants`: propiedades sobre parsers de menciones y sanitizer (never-throws, id-subset, pattern-absence for injection).
- `pbt-jwt-roundtrip`: round-trip sign↔verify, tamper rejection, expiry boundary, alg-confusion.
- `pbt-model-based-rsvp`: model-based testing del state machine RSVP con `fc.commands` y `fc.asyncModelRun`.

### Modified Capabilities

_(ninguna — los P1 son capabilities nuevas; los P2/P3 quedan para changes futuros)_

## Impact

- `.github/workflows/coverage-mutation-nightly.yml` — agregar `PBT_NUMRUNS` env
- `apps/server/tests/unit/properties/` — 3 archivos nuevos (parser, JWT, model-based)
- `apps/server/src/modules/events/stateMachine.ts` — SUT para model-based
- `apps/server/src/modules/notes/utils/mentionParser.ts` — SUT para parser PBT
- `apps/server/src/utils/prisma/sanitizePrismaMessage.ts` — SUT para sanitizer PBT
- `apps/server/src/utils/jwt/createToken.ts` + `apps/server/src/middleware/verifyToken.ts` — SUT para JWT PBT
- `apps/server/tests/setupTest.ts` — sin cambios (config global ya correcta)

## Non-goals

- NO implementar gaps P2/P3 (connector `@fast-check/vitest`, Redux reducers, date/time, OpenAPI-driven, Express middleware, Prisma DB invariants, race conditions, fast-check 5.0 migration).
- NO cambiar la config global de fast-check (numRuns, seed, maxSkipsPerRun ya están correctos).
- NO implementar model-based para stock/attendance (solo RSVP en este change; stock/attendance model-based queda para P2).
- NO migrar a `@fast-check/vitest` (requiere fast-check ≥4.10.3; bump queda para P2).

## Riesgos

- Model-based testing con `fc.asyncModelRun` requiere async SUT seams; si `rsvpService` no expone métodos testeables sin DB, el scope se reduce a state machine puro.
- Parser PBT con HTML puede generar strings muy largos; usar `maxLength` en generadores para evitar timeouts.
- Mutation workflow runtime: si `PBT_NUMRUNS: 100` no reduce suficiente, documentar y ajustar.

## Dependencias

- `pbt-hardening` (archivado) — infraestructura base (setupTest, lint purity, nightly, failure summary).
- `pbt-candidate-locations` (activo) — catálogo de candidatos; este change implementa los P1 de ese catálogo.
- Stryker config existente (`apps/server/vitest.mutation.config.ts`, `.config/stryker.config.mjs`).
