# Tasks: pbt-candidate-locations

## 0. Catálogo (artefacto)

- [x] 0.1 Verificar que el catálogo en `docs/backend/pbt-candidate-analysis.md` está actualizado con el estado de implementación (marcar candidatos cubiertos por `ci-pbt-gaps-implementation`).
- [x] 0.2 Verificar que cada entrada del catálogo corresponde a un símbolo exportado real del repo.

## 1. Alta prioridad — Utils restantes (client)

> Candidatos NO cubiertos por `ci-pbt-gaps-implementation`: getSafePagination y sanitizePrismaMessage ya implementados.

- [x] 1.1 (client) `pickDirty` (pickDirty.js): solo claves dirty, recursión, array ⇒ data[key], inválido ⇒ `{}`. Verificar con `npm run test:pbt` (client).
- [x] 1.2 (client) `cn` (lib/utils.js): determinismo, twMerge idempotencia. Verificar con `npm run test:pbt` (client).
- [x] 1.3 (client) `generateRandomBarcode` (barcode.js): longitud exacta, solo dígitos, padding. Verificar con `npm run test:pbt` (client).
- [x] 1.4 (client) `currencyFormat` MXN (currencyFormat.js): 2 decimales (semi-puro, Intl). Verificar con `npm run test:pbt` (client).

## 2. Alta prioridad — Parsers restantes (client)

> parseMentions y extractMentionIds ya cubiertos por `ci-pbt-gaps-implementation`.

- [x] 2.1 (client) `getUserFromToken` (jwt-decode.js): token inválido ⇒ error object (comportamiento actual). Verificar con `npm run test:pbt` (client).

## 3. Media prioridad — Schemas (Joi + Zod)

> Stock y attendance ya cubiertos por `ci-pbt-gaps-implementation`.

- [x] 3.1 (server) Todos los `*.joi.ts` en `modules/*/schemas/` (excluyendo stock y attendance) + `utils/joiSchemas/joi.ts`: valid ⇒ no error; inválido ⇒ error. Verificar con `npm run test:pbt` (server).
- [x] 3.2 (client) Todos los `modules/*/utils/schema.js`: safeParse válido ⇒ success; inválido ⇒ failure. Verificar con `npm run test:pbt` (client).

## 4. Media prioridad — Services / State machines

> canTransition model-based ya cubierto por `ci-pbt-gaps-implementation` (RSVP). timeStrToDate/formatTime/validateEventModality pendientes.

- [x] 4.1 (server) `timeStrToDate`, `formatTime`, `validateEventModality` (events service.ts): round-trip `formatTime(timeStrToDate(x)) === x`. Verificar con `npm run test:pbt` (server).
- [x] 4.2 (server) Settings patch-display: merge/patch properties. Verificar con `npm run test:pbt` (server).

## 5. Baja prioridad — Store / Reducers

- [x] 5.1 (client) `authSlice` reducer `updateAuthData`, `logout`: `logout` ⇒ `user=null`, `isAuth=false`, `isError=false`, `errorMessage=''`. Verificar con `npm run test:pbt` (client).
- [x] 5.2 (client) `settingsSlice`: setters de carga/error. Verificar con `npm run test:pbt` (client).

## 6. Cierre

- [x] 6.1 `npm run test:pbt` verde tras implementar.
- [x] 6.2 `openspec validate pbt-candidate-locations --strict` exit 0.
- [ ] 6.3 Archivar el change cuando todas las propiedades estén implementadas (solo cuando se pida).

## Notas de implementación (2026-12-30)

- **0.x:** `docs/backend/pbt-candidate-analysis.md` actualizado con el estado de cada candidato y la verificación de símbolos exportados reales (se corrigieron rutas/formatos de `sanitizePrismaMessage`, `currencyFormatter`, settings patch-display, `authSlice` y `settingsSlice`).
- **1.x / 2.x:** ampliados `apps/client/src/properties/utils.properties.unit.test.js` (pickDirty, cn, generateRandomBarcode, currencyFormatter MXN y getUserFromToken) con propiedades positivas/negativas y padding determinista.
- **3.1:** `apps/server/tests/unit/properties/schemas-all.properties.unit.test.ts` cubre los 23 `.joi.ts` de módulos (sin stock/attendance), `utils/joiSchemas/joi.ts` y `orders/money.joi.ts`: valida muestras válidas generadas desde `describe()`, rechaza payloads inválidos (incluyendo mutaciones de campos requeridos) y mantiene el never-throw con `fc.anything()`.
- **3.2:** `apps/client/src/properties/schemas-all.properties.unit.test.js` cubre los 24 `modules/*/utils/schema.js` con fixtures válidos y candidatos inválidos por schema (mutaciones, borrado de requeridos y casos explícitos de filtros), además del never-throw.
- **4.1:** `apps/server/tests/unit/properties/events-time.properties.unit.test.ts` cubre round-trip, formatTime y reglas ONLINE/IN_PERSON/HYBRID/desconocida/fallback de `validateEventModality`; se mockean DB/attendee/notificationBus para evitar el leak de Prisma.
- **4.2:** `apps/server/tests/unit/properties/settings-patch.properties.unit.test.ts` verifica con propiedades el aplanado de `displayOptions`, la preservación de `language`/`remindersEnabled` y la ausencia de la clave `displayOptions`.
- **5.1 / 5.2:** `apps/client/src/properties/store.properties.unit.test.js` cubre `authSlice` (`updateAuthData`, `logout` + limpieza de token) y `settingsSlice` (`pending`/`rejected`/`fulfilled` de los tres thunks de carga/error).
- **6.1 / 6.2:** `npm run test:pbt` verde en client (46 tests) y server (48 tests); `openspec validate pbt-candidate-locations --strict` OK.
- **6.3:** queda pendiente de solicitud explícita del usuario; el change no se archiva en esta tarea.
