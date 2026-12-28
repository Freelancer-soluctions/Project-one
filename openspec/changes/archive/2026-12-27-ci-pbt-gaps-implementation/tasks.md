# Tasks

## 1. Mutation workflow — wire PBT_NUMRUNS

- [x] 1.1 Audit current mutation nightly runtime and document baseline in a comment in `coverage-mutation-nightly.yml`
- [x] 1.2 Add `PBT_NUMRUNS: '100'` env var to the Stryker shard job in `coverage-mutation-nightly.yml` with a comment explaining the trade-off (mutant kill-rate vs runtime)
- [x] 1.3 Verify mutation workflow YAML is valid (run `actionlint` for YAML validation)
- [x] 1.4 Add `PBT_NUMRUNS: '100'` env var to the Stryker shard job in `mutation-pr.yml` with the same trade-off comment

## 2. Generator health — fc.statistics guards

- [x] 2.1 Add `fc.statistics` companion property to `apps/client/src/properties/money.properties.unit.test.js` asserting accepted/rejected split for `sumLineItems` inputs
- [x] 2.2 Add `fc.statistics` companion property to `apps/client/src/properties/schemas.properties.unit.test.js` asserting accepted/rejected split for EmployeeSchema
- [x] 2.3 Add `fc.statistics` companion property to `apps/server/tests/unit/properties/domain.properties.unit.test.ts` asserting accepted/rejected split for stock/attendance schemas
- [x] 2.4 Add `fc.statistics` companion property to `apps/server/tests/unit/properties/schemas.properties.unit.test.ts` asserting accepted/rejected split
- [x] 2.5 Add `fc.statistics` companion property to `apps/server/tests/unit/properties/logic.properties.unit.test.ts` (pagination generator)
- [x] 2.6 Add custom logger/reporter to capture `fc.statistics` output to `$GITHUB_STEP_SUMMARY` in CI
- [x] 2.7 Verify all PBT tests still pass with `npm run test:pbt` (client + server)

## 3. Parser PBT — mentions and sanitizer

- [x] 3.1 Locate `parseMentions` (sync) and `extractMentionIds` (async) in `apps/server/src/modules/notes/utils/mentionParser.ts` and verify purity; use `fc.asyncProperty` for the async one
- [x] 3.2 Create `apps/server/tests/unit/properties/parser.properties.unit.test.ts` with never-throws property for `parseMentions` using `fc.string({ unit: 'binary' })`
- [x] 3.3 Add id-subset property for `extractMentionIds` (every returned ID present in input, no duplicates)
- [x] 3.4 Add `fc.letrec` nested HTML generator and verify parser handles deep nesting without throwing
- [x] 3.5 Locate `sanitizePrismaMessage` in `apps/server/src/utils/prisma/sanitizePrismaMessage.ts` and verify it is pure
- [x] 3.6 Add sanitizer differential property: output contains no `<script`, `onerror=`, `onload=`, or SQL injection patterns for any binary string input
- [x] 3.7 Verify parser PBT tests pass with `npm run test:pbt` (server)

## 4. JWT PBT — round-trip, tamper, expiry, alg-confusion

- [x] 4.1 Locate JWT sign/verify functions (search `createToken`, `verifyToken`, `jwt.sign`, `jwt.verify` in apps/server/src)
- [x] 4.2 Create `apps/server/tests/unit/properties/jwt.properties.unit.test.ts` with round-trip property (sign then verify preserves payload)
- [x] 4.3 Add bit-flip rejection property (modify any char of JWT → verification fails)
- [x] 4.4 Add expiry boundary property (valid at exp-1s, rejected at exp+1s with manual exp manipulation)
- [x] 4.5 Add alg-confusion property (tokens with `alg: none` or mismatched algorithm are rejected)
- [x] 4.6 Verify JWT PBT tests pass with `npm run test:pbt` (server)

## 5. Model-based RSVP — fc.commands + fc.asyncModelRun

- [x] 5.1 Read `apps/server/src/modules/events/stateMachine.ts` and document the state transitions (null→CONFIRMED/WAITLIST, WAITLIST→CONFIRMED/CANCELLED, etc.)
- [x] 5.2 Determined that `attendee/service.ts` exposes no DB-free seam (capacity/confirmedCount live inside Prisma transactions); model-based scope reduced to `stateMachine.ts` pure functions
- [x] 5.3 Create `apps/server/tests/unit/properties/rsvp-model.properties.unit.test.ts` with `fc.commands` and a simplified reference model
- [x] 5.4 Capacity invariant deferred to a future change (task 5.2 found no DB-free seam; spec scenario "Capacity invariant deferred"); transition consistency and reversibility properties implemented instead
- [x] 5.5 Add reversibility property: register then cancel returns the user to the re-registerable `CANCELLED` state (spec scenario aligned with `stateMachine.ts`)
- [x] 5.6 Verify model-based PBT tests pass with `npm run test:pbt` (server)

## 6. Verification

- [x] 6.1 Run `npm run test:pbt` (client + server) — all tests pass
- [x] 6.2 Run `openspec validate ci-pbt-gaps-implementation --strict` — passes
- [x] 6.3 Run `npm run docs:check` — no findings
- [x] 6.4 Run `npm run lint` on modified/created test files — no errors

## Notas de implementación (2026-12-27)

- **1.1/1.2/1.4:** `PBT_NUMRUNS: '100'` en `mutation-shard` (y en el step de unit suite del dry-run) de `coverage-mutation-nightly.yml`, y a nivel job en `mutation-pr.yml`. El baseline de runtime queda documentado en comentario: antes no había `PBT_NUMRUNS` → 1000 runs por propiedad por mutante; el runtime medido real no está disponible en local, revisar la primera corrida nightly.
- **2.x:** helper `assertBalancedGenerator` en cliente (`src/properties/generatorHealth.js`) y servidor (`tests/unit/properties/generatorHealth.ts`) ejecuta `fc.statistics`, imprime la tabla, la agrega a `$GITHUB_STEP_SUMMARY` si existe y falla si una categoría queda fuera de [15%, 85%] (mensaje con la distribución real). Test unitario del helper en servidor. Propiedades companion añadidas a los 5 archivos PBT existentes.
- **3.x:** `parser.properties.unit.test.ts` cubre never-throws (`fc.string({ unit: 'binary' })`), subset/unicidad de IDs, nested HTML con `fc.letrec` + `depthSize: 'small'`, y sanitizer default sin patrones de inyección. La propiedad del sanitizer encontró un bug real: `code: 'valueOf'` resolvía a `Object.prototype.valueOf` y devolvía una función; corregido con `hasOwnProperty` + test de regresión en `sanitizePrismaMessage.unit.test.ts`.
- **4.x:** `jwt.properties.unit.test.ts` prueba `createToken` + middleware `verifyToken` real: round-trip de claims, tamper (se excluye el char final de padding base64url), expiración con `Date` congelada a `exp-1s`/`exp+1s`, y confusión de algoritmo (`none`, HS512, HS384, secreto distinto). `logger` mockeado para silenciar warnings esperados.
- **5.x:** state machine puro con modelo de referencia independiente, `fc.commands` (1-50 comandos) + `fc.asyncModelRun`, test de transiciones inválidas y reversibilidad. Capacidad diferida: no hay seam puro sin Prisma; `attendee/service.ts` requiere transacción/DB.
- **Specs:** ajustados dos escenarios a la semántica real del SUT: `extractMentionIds` identifica IDs en HTML anidado (no `parseMentions`), y cancel devuelve a `CANCELLED` re-registrable (no a `null`).
