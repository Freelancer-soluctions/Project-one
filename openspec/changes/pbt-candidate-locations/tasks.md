# Tasks: pbt-candidate-locations

## 0. Catálogo (artefacto)

- [ ] 0.1 Verificar que el catálogo en `docs/backend/pbt-candidate-analysis.md` está actualizado con el estado de implementación (marcar candidatos cubiertos por `ci-pbt-gaps-implementation`).
- [ ] 0.2 Verificar que cada entrada del catálogo corresponde a un símbolo exportado real del repo.

## 1. Alta prioridad — Utils restantes (client)

> Candidatos NO cubiertos por `ci-pbt-gaps-implementation`: getSafePagination y sanitizePrismaMessage ya implementados.

- [ ] 1.1 (client) `pickDirty` (pickDirty.js): solo claves dirty, recursión, array ⇒ data[key], inválido ⇒ `{}`. Verificar con `npm run test:pbt` (client).
- [ ] 1.2 (client) `cn` (lib/utils.js): determinismo, twMerge idempotencia. Verificar con `npm run test:pbt` (client).
- [ ] 1.3 (client) `generateRandomBarcode` (barcode.js): longitud exacta, solo dígitos, padding. Verificar con `npm run test:pbt` (client).
- [ ] 1.4 (client) `currencyFormat` MXN (currencyFormat.js): 2 decimales (semi-puro, Intl). Verificar con `npm run test:pbt` (client).

## 2. Alta prioridad — Parsers restantes (client)

> parseMentions y extractMentionIds ya cubiertos por `ci-pbt-gaps-implementation`.

- [ ] 2.1 (client) `getUserFromToken` (jwt-decode.js): token inválido ⇒ error object (comportamiento actual). Verificar con `npm run test:pbt` (client).

## 3. Media prioridad — Schemas (Joi + Zod)

> Stock y attendance ya cubiertos por `ci-pbt-gaps-implementation`.

- [ ] 3.1 (server) Todos los `*.joi.ts` en `modules/*/schemas/` (excluyendo stock y attendance) + `utils/joiSchemas/joi.ts`: valid ⇒ no error; inválido ⇒ error. Verificar con `npm run test:pbt` (server).
- [ ] 3.2 (client) Todos los `modules/*/utils/schema.js`: safeParse válido ⇒ success; inválido ⇒ failure. Verificar con `npm run test:pbt` (client).

## 4. Media prioridad — Services / State machines

> canTransition model-based ya cubierto por `ci-pbt-gaps-implementation` (RSVP). timeStrToDate/formatTime/validateEventModality pendientes.

- [ ] 4.1 (server) `timeStrToDate`, `formatTime`, `validateEventModality` (events service.ts): round-trip `formatTime(timeStrToDate(x)) === x`. Verificar con `npm run test:pbt` (server).
- [ ] 4.2 (server) Settings patch-display: merge/patch properties. Verificar con `npm run test:pbt` (server).

## 5. Baja prioridad — Store / Reducers

- [ ] 5.1 (client) `authSlice` reducer `updateAuthData`, `logout`: `logout` ⇒ `user=null`, `isAuth=false`, `isError=false`, `errorMessage=''`. Verificar con `npm run test:pbt` (client).
- [ ] 5.2 (client) `settingsSlice`: setters de carga/error. Verificar con `npm run test:pbt` (client).

## 6. Cierre

- [ ] 6.1 `npm run test:pbt` verde tras implementar.
- [ ] 6.2 `openspec validate pbt-candidate-locations --strict` exit 0.
- [ ] 6.3 Archivar el change cuando todas las propiedades estén implementadas (solo cuando se pida).
