# PBT Candidate Analysis (2026-11-06)

Análisis del repositorio para identificar candidatos a Property-Based Testing (fast-check).
Estado de implementación actualizado al 2026-12-30 (change `pbt-candidate-locations`).

## Infraestructura PBT existente

- fast-check instalado en `apps/server` y `apps/client` (devDeps).
- Setup global: `numRuns: CI ? 1000 : 100`, `seed: 42` (solo CI).
- Property tests existentes (`*.properties.unit.test.*`):
  - `apps/server/tests/unit/properties/schemas.properties.unit.test.ts`
  - `apps/server/tests/unit/properties/domain.properties.unit.test.ts`
  - `apps/server/tests/unit/properties/logic.properties.unit.test.ts`
  - `apps/server/tests/unit/properties/money.properties.unit.test.ts`
  - `apps/server/tests/unit/properties/parser.properties.unit.test.ts`
  - `apps/server/tests/unit/properties/jwt.properties.unit.test.ts`
  - `apps/server/tests/unit/properties/rsvp-model.properties.unit.test.ts`
  - `apps/server/tests/unit/properties/events-time.properties.unit.test.ts`
  - `apps/server/tests/unit/properties/settings-patch.properties.unit.test.ts`
  - `apps/server/tests/unit/properties/schemas-all.properties.unit.test.ts`
  - `apps/client/src/properties/schemas.properties.unit.test.js`
  - `apps/client/src/properties/schemas-all.properties.unit.test.js`
  - `apps/client/src/properties/money.properties.unit.test.js`
  - `apps/client/src/properties/utils.properties.unit.test.js`
  - `apps/client/src/properties/store.properties.unit.test.js`
- Gate blocking en `property-tests` job (ci.yml), en `prebuild-tests-complete.needs`.

## Candidatos por capa

### Alta prioridad — Utils (server + client)

| #   | Archivo                                                    | Función / símbolo                                                      | Invariante                                                              |
| --- | ---------------------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| 1   | `apps/server/src/utils/pagination/pagination.ts`           | `getSafePagination` ✅ (cubierto por `ci-pbt-gaps-implementation`)     | `1 ≤ take ≤ 100`, `skip ≥ 0`, entero, page=1 ⇒ skip=0                   |
| 2   | `apps/server/src/utils/prisma/sanitizePrismaMessage.ts`    | `sanitizePrismaMessage` ✅ (cubierto por `ci-pbt-gaps-implementation`) | idempotencia, unknown ⇒ DEFAULT_SAFE, código conocido ⇒ mensaje mapeado |
| 3   | `apps/client/src/utils/pickDirty.js`                       | `pickDirty` ✅ (`pbt-candidate-locations`)                             | solo claves dirty, recursión, array ⇒ data[key], inválido ⇒ `{}`        |
| 4   | `apps/client/src/lib/utils.js`                             | `cn` ✅ (`pbt-candidate-locations`)                                    | determinismo, twMerge idempotencia                                      |
| 5   | `apps/client/src/modules/products/utils/barcode.js`        | `generateRandomBarcode` ✅ (`pbt-candidate-locations`)                 | longitud exacta, solo dígitos, padding                                  |
| 6   | `apps/client/src/modules/products/utils/currencyFormat.js` | `currencyFormatter` ✅ (`pbt-candidate-locations`)                     | 2 decimales MXN (semi-puro, Intl)                                       |

### Alta prioridad — Parsers

| #   | Archivo                                                | Función / símbolo                                                  | Invariante                                                          |
| --- | ------------------------------------------------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------- |
| 7   | `apps/server/src/modules/notes/utils/mentionParser.ts` | `parseMentions` ✅ (cubierto por `ci-pbt-gaps-implementation`)     | posiciones coherentes, sin solapamiento, `null/undefined/''` ⇒ `[]` |
| 8   | `apps/server/src/modules/notes/utils/mentionParser.ts` | `extractMentionIds` ✅ (cubierto por `ci-pbt-gaps-implementation`) | IDs únicos, `null` ⇒ `[]`, dedup, orden estable (async, semi-puro)  |
| 9   | `apps/client/src/utils/jwt-decode.js`                  | `getUserFromToken` ✅ (`pbt-candidate-locations`)                  | token inválido ⇒ error object (no null)                             |

### Media prioridad — Schemas (Joi + Zod)

- Server: todos los `*.joi.ts` en `apps/server/src/modules/*/schemas/` (23 archivos,
  excluyendo `stock` y `attendance`) + `apps/server/src/utils/joiSchemas/joi.ts` ✅
  (`pbt-candidate-locations`): payload válido ⇒ sin error; payload inválido ⇒ error.
  Los schemas de `stock` y `attendance` ya estaban cubiertos en
  `schemas.properties.unit.test.ts` y `domain.properties.unit.test.ts`.
- Client: todos los `apps/client/src/modules/*/utils/schema.js` (24 archivos) ✅
  (`pbt-candidate-locations`): `safeParse` válido ⇒ `success: true`; inválido ⇒
  `success: false`.
- Patrón: valid ⇒ no error; inválido ⇒ error.

### Media prioridad — Services / State machines

| #   | Archivo / símbolo                                | Función / símbolo                                                                      | Invariante                                                                                                |
| --- | ------------------------------------------------ | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 10  | `apps/server/src/modules/events/stateMachine.ts` | `canTransition`, `getAllowedNextStates` ✅ (cubierto por `ci-pbt-gaps-implementation`) | solo transiciones en `validTransitions`, unknown ⇒ false/[]                                               |
| 11  | `apps/server/src/modules/events/service.ts`      | `timeStrToDate`, `formatTime`, `validateEventModality` ✅ (`pbt-candidate-locations`)  | round-trip `formatTime(timeStrToDate(x)) === x`; reglas de modalidad                                      |
| 12  | `apps/server/src/modules/settings/service.ts`    | `patchSettingsById` ✅ (`pbt-candidate-locations`)                                     | aplana `displayOptions` a columnas planas, preserva `language` y `remindersEnabled`, sin `displayOptions` |

### Baja prioridad — Store / Reducers

| #   | Archivo / símbolo                        | Función / símbolo                                                                                                | Invariante                                                                                                                                                                               |
| --- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 13  | `apps/client/src/redux/authSlice.js`     | `updateAuthData`, `logout` ✅ (`pbt-candidate-locations`)                                                        | `logout` ⇒ `user=null`, `isAuth=false`, `isError=false`, `errorMessage=''` y limpia `accessToken`                                                                                        |
| 14  | `apps/client/src/redux/settingsSlice.js` | `getSettingsByUserIdFetch`, `saveSettingLanguageFetch`, `saveSettingDisplayFetch` ✅ (`pbt-candidate-locations`) | `pending` ⇒ `isLoading=true`, `isError=false`; `rejected` ⇒ `isError=true`, `isLoading=false`, `errorMessage`; `fulfilled` ⇒ limpia carga/error y actualiza `userSettings` cuando existe |

### Criterio de testabilidad

- **Pura**: sin side effects, sin I/O, sin DB → candidata directa.
- **Semi-pura**: depende de entorno inyectable/mokeable (sessionStorage, cheerio, Intl) → candidata con mocks.
- **Async-DB dependiente**: excluida del PBT directo (DAOs, servicios con Prisma).

### Estrategia

- Archivos: `*.properties.unit.test.*` (server: `tests/unit/properties/`, client: `src/properties/` o colocado).
- `numRuns`: 100 local / 1000 CI, `seed: 42` en CI.
- Gate: blocking (ya implementado en `property-tests` job).
- Seeds reproducibles en CI; local sin seed para exploración.

### Verificación de símbolos (2026-12-30)

- Todos los símbolos del catálogo existen como exports reales en los archivos listados:
  `getSafePagination`, `sanitizePrismaMessage`, `pickDirty`, `cn`,
  `generateRandomBarcode`, `currencyFormatter`, `parseMentions`,
  `extractMentionIds`, `getUserFromToken`, `canTransition`,
  `getAllowedNextStates`, `timeStrToDate`, `formatTime`,
  `validateEventModality`, `patchSettingsById`, `updateAuthData`, `logout`,
  `getSettingsByUserIdFetch`, `saveSettingLanguageFetch`,
  `saveSettingDisplayFetch`.
- Schemas verificados: 23 archivos Joi de módulos (sin stock/attendance),
  `utils/joiSchemas/joi.ts`, y 24 archivos Zod de cliente.
