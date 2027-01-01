# Guía de orden y organización de código React

Dec 28, 2026 · @Johan

> Guía definitiva para el equipo. Combina reglas oficiales de React, guías de empresa publicadas, patrones de arquitectura de la industria y convenciones acordadas. Cada regla indica su fuente: **[Oficial]**, **[Empresa]** o **[Convención]**.

---

## 1. Qué es oficial y qué es convención

No existe una guía oficial que fije el orden interno de un componente funcional de React. Un equipo profesional combina reglas oficiales, guías de empresa publicadas y acuerdos propios verificados con lint.

| Fuente                                                                                                              | Qué cubre                                     | Peso                                                   |
| ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------ |
| [Rules of React](https://react.dev/reference/rules)                                                                 | Pureza, hooks y llamada de componentes        | **[Oficial]** Obligatorio                              |
| [Google TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html)                                   | Orden del archivo, imports y exports          | **[Empresa]** TypeScript                               |
| [Google JavaScript Style Guide](https://google.github.io/styleguide/jsguide.html)                                   | Orden del archivo en JS                       | **[Empresa]** Ya no se actualiza; Google recomienda TS |
| [Airbnb React/JSX](https://javascript.airbnb.tech/react/)                                                           | Estilo y JSX                                  | **[Empresa]**                                          |
| [react/sort-comp](https://github.com/jsx-eslint/eslint-plugin-react/blob/HEAD/docs/rules/sort-comp.md)              | Orden de métodos en componentes de clase      | **[Empresa]** No sirve para funciones                  |
| [Think Company](https://standards.thinkcompany.dev/javascript/react-best-practices/)                                | Orden de componentes funcionales              | **[Empresa]**                                          |
| [Mozilla (Firefox Accounts)](https://mozilla.github.io/ecosystem-platform/reference/style-guides/react-style-guide) | Estado, efectos, render                       | **[Empresa]**                                          |
| [Bulletproof React](https://github.com/alan2207/bulletproof-react)                                                  | Estructura por features, boundaries           | **[Empresa/Comunidad]**                                |
| [Martin Fowler — Modularizing React Apps](https://www.martinfowler.com/articles/modularizing-react-apps.html)       | Capas view/hooks/domain/data                  | **[Empresa]**                                          |
| [Redux Toolkit Style Guide](https://redux.js.org/style-guide)                                                       | Carpetas por feature, RTK Query, estado local | **[Empresa]**                                          |
| [OWASP React Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/React_Security_Cheat_Sheet.html)  | Seguridad en React                            | **[Empresa]**                                          |

Google escribe para TypeScript y GitLab trabaja con Vue: sus reglas de módulos sirven como referencia, no son reglas de React. Consultado el Dec 28, 2026.

---

## 2. Reglas publicadas, fuente por fuente

Esta sección recoge solo lo que dicen las fuentes enlazadas. El orden interno del componente, los criterios de extracción y la lista de revisión son convenciones para acordar en equipo, salvo donde citan una fuente.

| Tema                             | Regla publicada                                                                                       | Fuente                                                                       |
| -------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Orden del archivo                | Copyright, `@fileoverview`, imports e implementación, separados por una línea en blanco               | [Google TS](https://google.github.io/styleguide/tsguide.html)                |
| Orden de funciones en el archivo | No fija ninguno en la parte consultada                                                                | [Google TS](https://google.github.io/styleguide/tsguide.html)                |
| Helpers                          | Acepta funciones no exportadas en el mismo archivo                                                    | [Google TS](https://google.github.io/styleguide/tsguide.html)                |
| Exports                          | Solo exports con nombre; prohíbe `export default`; exportar únicamente lo que otros módulos usan      | [Google TS](https://google.github.io/styleguide/tsguide.html)                |
| Exports                          | Prefiere exports con nombre; permite default en componentes Vue y archivos de mutaciones Vuex         | [GitLab](https://docs.gitlab.com/development/fe_guide/style/javascript)      |
| Imports                          | Rutas relativas a menos de dos niveles; alias absoluto desde dos niveles                              | [GitLab](https://docs.gitlab.com/development/fe_guide/style/javascript)      |
| Efectos al cargar                | Prohibidos en archivos que tienen `export`                                                            | [GitLab](https://docs.gitlab.com/development/fe_guide/style/javascript)      |
| Parámetros                       | Con más de 3, pasar un objeto                                                                         | [GitLab](https://docs.gitlab.com/development/fe_guide/style/javascript)      |
| Componentes por archivo          | Uno; se permiten varios si son puros y sin estado                                                     | [Airbnb React](https://javascript.airbnb.tech/react/)                        |
| Llamada de componentes           | Solo como JSX, nunca como función                                                                     | [React](https://react.dev/reference/rules/react-calls-components-and-hooks)  |
| Nombre de hooks                  | Sin hooks dentro, no se usa el prefijo `use`                                                          | [React](https://react.dev/learn/reusing-logic-with-custom-hooks)             |
| Pureza                           | Componentes y hooks deben ser puros; idempotentes; sin side effects en render; props/state inmutables | [React](https://react.dev/reference/rules/components-and-hooks-must-be-pure) |
| Rules of Hooks                   | Solo en nivel superior, antes de returns tempranos; solo desde funciones React                        | [React](https://react.dev/reference/rules/rules-of-hooks)                    |

---

## 3. Orden de un archivo

Un archivo se lee de arriba abajo en bloques, con una línea en blanco entre ellos. Google define el orden como copyright, descripción del archivo (`@fileoverview`), imports e implementación. El detalle dentro de la implementación es la convención que propone esta guía.

```js
/** @fileoverview Página de listado y gestión de eventos. */

// 1. Librerías externas
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

// 2. Alias internos (@/)
import { Spinner } from '@/components/loader/Spinner';

// 3. Rutas relativas (mismo feature o cercanas)
import { EventList } from '../components';
import { useEventsList } from '../hooks/useEventsList';

// 4. Constantes del archivo

// 5. Helpers privados (solo si cumplen los criterios de extracción)

// 6. Export principal (named export)
export function Events() {}
```

Reglas adicionales [Google TS]:

- **Solo exports con nombre** (`export function`, `export const`). Prohibido `export default` salvo excepciones explícitas del equipo.
- Exportar **únicamente lo que otros módulos usan**. Lo demás queda privado.
- **Imports de tipo** con `import type` (o `verbatimModuleSyntax`).
- **Sin efectos al cargar** en archivos con `export` (no ejecutar código al importar).
- **Parámetros > 3 → objeto**.

---

## 4. Estructura de carpetas y arquitectura

### 4.1 Feature-based (Bulletproof React)

Organizar por **feature**, no por tipo técnico. Cada feature es autocontenida.

```
src
├── app               # rutas, providers, router
├── assets            # estáticos globales
├── components        # componentes compartidos de toda la app
├── config            # configuración global, env
├── features          # módulos por feature
│   └── events
│       ├── api       # requests y hooks de datos del feature
│       ├── assets
│       ├── components
│       ├── hooks
│       ├── stores
│       ├── types
│       └── utils
├── hooks             # hooks compartidos
├── lib               # librerías preconfiguradas
├── stores            # estado global
├── testing           # utilidades y mocks de test
├── types             # tipos compartidos
└── utils             # utilidades compartidas
```

Reglas:

- **No todos los folders para cada feature**; solo los necesarios.
- **No importar entre features** (cross-feature imports). Componer features en el nivel de `app`.
- **Sin barrel files** (`index.ts` re-exportando todo): rompen tree-shaking en Vite y generan ciclos. Importar archivos directamente.
- **Unidireccional**: shared → features → app. El código fluye en una sola dirección.

### 4.2 Boundaries con ESLint

```js
'import/no-restricted-paths': ['error', {
  zones: [
    // sin cross-feature imports
    { target: './src/features/events', from: './src/features', except: ['./events'] },
    // compartido no depende de features
    { target: ['./src/components', './src/hooks', './src/utils'], from: './src/features' },
    // unidireccional
    { target: './src/features', from: './src/app' },
    {
      target: ['./src/components', './src/hooks', './src/lib', './src/types', './src/utils'],
      from: ['./src/features', './src/app'],
    },
  ],
}],
```

Alternativa: `eslint-plugin-boundaries`.

### 4.3 Capas (arquitectura limpia — Martin Fowler)

- **Vista:** componentes delgados y en su mayoría puros.
- **Hooks:** estado y coordinación de efectos.
- **Dominio:** reglas de negocio en JS/TS sin conocimiento de la interfaz.
- **Acceso a datos:** llamadas de red y transformación de respuestas en un módulo aparte.

Patrón **Strategy** cuando las mismas condiciones se repiten en muchos archivos.

### 4.4 Redux Toolkit (si aplica)

- Carpetas por feature.
- RTK Query para pedir datos.
- Estado local en el componente; **no guardar estado de formularios en Redux**.

---

## 5. Orden dentro de un componente

Convención propuesta: primero lo que el componente necesita, después lo que calcula y al final lo que muestra. Lo único obligatorio es que los hooks vayan en el nivel superior y antes de cualquier `return` temprano ([Rules of Hooks](https://react.dev/reference/rules/rules-of-hooks)).

```jsx
export function Events() {
  // 1. Hooks de librerías y contexto
  const { t } = useTranslation();
  const canViewAttendees = useIsAdminOrManager();

  // 2. Hooks de datos y acciones
  const query = useEventsQueryState();
  const list = useEventsList({ ...query, pageSize: DEFAULT_PAGE_SIZE });
  const actions = useEventActions();

  // 3. Estado local de la interfaz
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  // 4. Valores derivados (sin estado ni efectos)
  const isBusy = list.isFetching || actions.isMutating;

  // 5. Efectos (solo para sincronizar con algo externo)

  // 6. Handlers
  const handleSubmit = async (result) => {
    if (await actions.saveEvent(result)) setIsDialogOpen(false);
  };

  // 7. Returns tempranos

  // 8. JSX
  return <>{/* ... */}</>;
}
```

Hay dos criterios posibles y el equipo debe elegir uno y aplicarlo siempre:

- **Por tipo** (el de arriba): hooks → estado → derivados → efectos → handlers → JSX.
- **Por funcionalidad** (Think Company): agrupar estado + su efecto + handler juntos, por feature del componente.

### 5.1 Orden según Think Company

Tipos de props, contexto, estado, refs y memos, efectos, handlers y derivados, JSX.

---

## 6. Qué se queda y qué se extrae

Un helper se queda en el archivo solo si lo usa ese archivo, es corto, no necesita pruebas propias y trata del mismo tema.

| Código de la página de eventos                    | Destino                                 |
| ------------------------------------------------- | --------------------------------------- |
| `buildEventsRequestArgs`                          | `utils/buildEventsRequestArgs.js`       |
| `buildSaveAlertProps`, `buildDeleteAlertProps`    | `utils/alertProps.js`                   |
| `runDeleteFlow`, `makeSaveHandler`                | `hooks/useEventActions.js`              |
| `useEventsData`, `useEventsQueryState`            | `hooks/`, un archivo por hook           |
| `buildEventsLayout`                               | El `return` de `Events`                 |
| `isAnyLoading`, `pickEventList`, `pickEventTotal` | Se eliminan y se escriben donde se usan |

Un hook lleva `use` **solo si llama otros hooks**; una función sin hooks es una función normal ([react.dev](https://react.dev/learn/reusing-logic-with-custom-hooks)).

### 6.1 Criterios de extracción

- **Componente > ~200 líneas** → dividir (rtCamp).
- **Lógica reutilizable o con condiciones** → `utils/` o `hooks/`.
- **Lógica con efectos/estado** → custom hook.
- **Reglas de negocio** → módulo de dominio, sin dependencia de React.
- **Acceso a datos** → módulo `api/` del feature.

### 6.2 Composición de componentes

- Preferir **composición** (`children`, slots) sobre prop drilling.
- **Compound components** para componentes con sub-partes relacionadas.
- **Render props / context** solo cuando la composición no baste.
- Evitar prop drilling profundo: usar Context para datos transversales (tema, auth, i18n).
- Separación de concerns: un componente idealmente hace una cosa; si crece, descomponer.

---

## 7. Principios de diseño aplicados a React

SOLID nació para OOP y no es una norma de React. Sirve como criterio de revisión, no como algo que cumplir a toda costa.

| Principio                     | En la página de eventos                                      | Cautela                                                               |
| ----------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------- |
| Responsabilidad única (S)     | Sacar mutaciones y alertas a `useEventActions`               | Los componentes coordinadores suelen tener más de una responsabilidad |
| Abierto/cerrado (O)           | Ampliar con `children` o props en vez de añadir condiciones  | Extender de más agranda archivos y puede ser contraproducente         |
| Sustitución de Liskov (L)     | Un botón propio respeta lo que acepta el botón que reemplaza | Solo aplica si pretende sustituir a otro                              |
| Segregación de interfaces (I) | Pasar a cada hijo solo los datos que usa                     | El más fiable según el autor                                          |
| Inversión de dependencias (D) | La página pasa `onDelete`; la lista no conoce la API         | Siempre queda al menos un coordinador                                 |

---

## 8. Antipatrones que se deben evitar

Regla común sobre efectos: si no hay un sistema externo que sincronizar, normalmente no hace falta un `useEffect` ([You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect)).

### 8.1 Efectos

| Antipatrón                                                          | Alternativa                                                                            |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Guardar en estado un valor calculable y sincronizarlo con un efecto | Calcularlo en el render; `useMemo` si es costoso                                       |
| Reiniciar estado con un efecto cuando cambia una prop               | Usar `key`, o guardar el id y derivar el resto                                         |
| Poner en un efecto lo que provoca un clic o un envío                | Hacerlo en el handler                                                                  |
| Encadenar efectos que se disparan entre sí                          | Calcular el siguiente estado en el handler                                             |
| Avisar al padre desde un efecto                                     | Llamar al callback en el mismo handler, o subir el estado                              |
| Pedir datos en un efecto sin limpieza                               | RTK Query / hook de datos; como mínimo, ignorar respuestas obsoletas (AbortController) |
| Efectos que mutan estado en cascada                                 | Calcular en render                                                                     |

### 8.2 Estado

| Antipatrón                                    | Alternativa                                |
| --------------------------------------------- | ------------------------------------------ |
| Guardar valores derivados en estado           | Derivar en render                          |
| Estado redundante / duplicado                 | Fuente única de verdad                     |
| Mutar estado directamente                     | Inmutabilidad (nuevo objeto/array)         |
| Stale closures en handlers/efectos            | Dependencias correctas; functional updates |
| Guardar estado de formularios en store global | Estado local del componente                |
| Boolean explosion (muchos booleans)           | Máquina de estados / unión discriminada    |

### 8.3 Componentes

| Antipatrón                                                             | Alternativa                               |
| ---------------------------------------------------------------------- | ----------------------------------------- |
| Definir un componente dentro de otro (se pierde estado en cada render) | Declararlo a nivel de módulo              |
| `Math.random()` como `key`, o índice en listas que cambian             | Id estable de los datos                   |
| Leer/escribir un ref durante el render                                 | Usar estado si afecta a lo que se muestra |
| Componente dios (>200 líneas, muchas responsabilidades)                | Descomponer                               |
| Prop drilling profundo                                                 | Context / composición                     |
| Demasiadas props                                                       | Agrupar en objeto o componer              |
| Llamar componente como función                                         | Usar JSX                                  |

### 8.4 Rendimiento

| Antipatrón                                             | Alternativa                                     |
| ------------------------------------------------------ | ----------------------------------------------- |
| Memoización prematura sin medir                        | Medir primero (Profiler)                        |
| Objetos/arrays inline como props causando re-render    | Extraer constantes / useMemo (sin compiler)     |
| Funciones creadas en render pasadas a hijos memoizados | useCallback o compiler                          |
| No code-splitting en rutas grandes                     | `lazy` + `Suspense`                             |
| Memory leaks por falta de cleanup                      | Cleanup en efectos (listeners, timers, abort)   |
| Waterfall de requests                                  | Paralelizar; RTK Query                          |
| Re-render de toda la lista por un item                 | Virtualización (react-window) cuando >100 items |

### 8.5 Arquitectura / módulos

| Antipatrón                                    | Alternativa                    |
| --------------------------------------------- | ------------------------------ |
| Barrel files con ciclos                       | Importar archivos directamente |
| Cross-feature imports                         | Componer en app                |
| Side effects al cargar en archivos exportados | Inicializar en bootstrap/app   |
| Singletons mutables compartidos               | Inyección / context            |
| Lógica de negocio en componentes              | Módulo de dominio              |

### 8.6 Seguridad

Ver sección 11.

---

## 9. Pureza, hooks y llamada de componentes (Rules of React)

**[Oficial]** [Rules of React](https://react.dev/reference/rules).

- **Componentes y hooks puros:** idempotentes; side effects fuera del render; props/state inmutables; valores inmutables tras pasarse a hooks/JSX.
- **React llama a componentes y hooks:** nunca llamar componente como función; nunca pasar hooks como valores.
- **Rules of Hooks:** solo en nivel superior, antes de returns tempranos; solo desde funciones React.

ESLint recomendado (`eslint-plugin-react-hooks`): `rules-of-hooks`, `exhaustive-deps`, y (experimental/recommended): `purity`, `refs`, `static-components`, `set-state-in-effect`.

---

## 10. Estado y datos

### 10.1 Principios de estado

- **Estado mínimo:** no duplicar lo que se puede derivar.
- **Derivar en render** (o `useMemo` si costoso).
- **Colocar estado lo más abajo posible** (state colocation).
- **Subir estado** solo cuando varios componentes lo necesiten.
- **Un estado = un concepto**; evitar sincronizar dos estados con efectos.
- **State as snapshot:** cada render ve una foto; no mutar.

### 10.2 Cuándo usar qué

| Necesidad                       | Solución                       |
| ------------------------------- | ------------------------------ |
| UI local (modales, inputs)      | `useState` / `useReducer`      |
| Datos compartidos entre subtree | Context                        |
| Datos de servidor               | RTK Query / TanStack Query     |
| Estado global de app            | Redux Toolkit / Zustand        |
| Formularios                     | React Hook Form / estado local |
| URL state                       | Search params                  |

### 10.3 Context

- Usar para datos transversales (tema, auth, i18n, idioma).
- Evitar context para datos de alta frecuencia (causa re-render de todo el subtree). Usar selectores o splitting.
- Crear context con valor por defecto tipado; proveedor en el nivel adecuado.

### 10.4 Data fetching

- Preferir RTK Query / TanStack Query sobre `useEffect` + fetch.
- Si se usa efecto: cleanup con `AbortController`, ignorar respuestas obsoletas, manejar race conditions.
- Evitar waterfalls: paralelizar requests independientes.
- Cachear y deduplicar.

---

## 11. Errores y seguridad

### 11.1 Error boundaries

Un Error Boundary **no** captura errores de handlers ni código asíncrono posterior al render. Las mutaciones necesitan su propio `try/catch` y mensaje al usuario; la app necesita un Error Boundary para fallos de render. Usar `react-error-boundary`.

### 11.2 Seguridad (OWASP React)

- React escapa texto en JSX, pero HTML crudo y URL necesitan controles adicionales.
- Evitar `dangerouslySetInnerHTML`; si es imprescindible, sanear (DOMPurify).
- Validar URL que vengan de usuarios o API (evitar `javascript:`).
- Ocultar un botón por rol **no** es control de acceso: el backend debe autorizar cada petición.
- No guardar secretos en el cliente.
- Sanitizar inputs que se rendericen como HTML.
- Usar `rel="noopener noreferrer"` en links externos con `target="_blank"`.

---

## 12. Rendimiento

- **Con React Compiler:** para código nuevo, dejarle la memoización; usar `useMemo`/`useCallback` solo cuando se necesite control preciso. En código existente, no quitar memoización sin probar.
- **Sin compilador:** optimizar después de medir (React Profiler).
- **Code splitting:** `React.lazy` + `Suspense` para rutas y componentes pesados.
- **Transiciones:** `useTransition` / `useDeferredValue` para mantener UI responsiva.
- **Virtualización:** para listas largas.
- **Evitar re-renders:** colocation, memo donde mida, keys estables.

---

## 13. Accesibilidad

- Cada campo con su etiqueta; `useId` para generar ids y relacionarlos.
- `eslint-plugin-jsx-a11y` revisa reglas sobre JSX. No sustituye probar con teclado y lector de pantalla.
- Roles ARIA correctos; navegación por teclado; foco visible.
- Contraste suficiente (WCAG 2.1 AA).
- Touch targets ≥ 44px.
- Anunciar cambios dinámicos (live regions).

---

## 14. TypeScript y tipado

- `strict: true`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`.
- Evitar `any`; usar `unknown` y narrowing.
- Props: interfaces explícitas; discriminated unions para variantes.
- `import type` para tipos.
- No usar non-null assertions (`!`) sin justificación.
- Evitar optional props en exceso; preferir composición.

---

## 15. Pruebas

Una prueba debe parecerse a cómo se usa la aplicación. Testing Library recomienda orden de prioridad para buscar elementos: primero por rol y nombre accesible, `data-testid` como último recurso.

| Pieza         | Qué probar                                                    |
| ------------- | ------------------------------------------------------------- |
| `utils` puros | Filtros, edge cases, valores vacíos, tipos no numéricos       |
| Custom hooks  | Estados, transiciones, cleanup, errores                       |
| Componentes   | Flujos visibles: filtrar, confirmar borrado, mensaje de error |
| Integración   | Flujos end-to-end con MSW                                     |

Buenas prácticas:

- Usar `userEvent` sobre `fireEvent`.
- Probar comportamiento, no implementación.
- MSW para mockear red.
- Evitar tests flaky por async: `findBy*`, `waitFor`.
- Coverage como guía, no objetivo.

---

## 16. Tooling y enforcement

### 16.1 ESLint (base)

```js
import importPlugin from 'eslint-plugin-import';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import boundaries from 'eslint-plugin-boundaries';
import tseslint from 'typescript-eslint';

export default [
  ...tseslint.configs.strict,
  reactHooks.configs.flat.recommended,
  jsxA11y.flatConfigs.recommended,
  reactRefresh.configs.vite,
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { import: importPlugin, boundaries },
    rules: {
      'import/order': [
        'error',
        {
          groups: [
            'builtin',
            'external',
            'internal',
            'parent',
            'sibling',
            'index',
          ],
          pathGroups: [{ pattern: '@/**', group: 'internal' }],
          'newlines-between': 'always',
        },
      ],
      'import/no-restricted-paths': [
        'error',
        {
          zones: [
            /* ver 4.2 */
          ],
        },
      ],
      'max-lines-per-function': [
        'warn',
        { max: 80, skipBlankLines: true, skipComments: true },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
];
```

### 16.2 TypeScript config (extracto)

```json
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true
  }
}
```

### 16.3 Hooks y CI

- Husky + lint-staged para lint/format en pre-commit.
- CI: lint, typecheck, tests, build. Gates bloqueantes.
- Prettier para formato; no mezclar con ESLint reglas de estilo.
- Storybook para documentar y testear componentes.
- Bundle analysis y performance budgets en CI.

---

## 17. Revisión de código y límites entre módulos

Criterio de Google: aprobar un cambio cuando mejora claramente la salud del código, aunque no sea perfecto. Cambios pequeños; revisar diseño y evitar sobreingeniería.

Para esta página: refactorizar en varios PRs: primero `utils`, luego hooks y al final la página.

Los límites entre features se verifican con `import/no-restricted-paths` o `eslint-plugin-boundaries`. Si trabajas solo, la CI cumple el papel de segundo revisor para lo automatizable.

---

## 18. Lista de revisión para cada pull request

- [ ] El archivo tiene un export principal y una sola razón para cambiar
- [ ] Los imports van en orden: librerías, alias, relativos; `import type` para tipos
- [ ] Los hooks están en el nivel superior y antes de los returns
- [ ] El componente sigue el orden acordado (datos, estado, derivados, efectos, handlers, JSX)
- [ ] La lógica pura vive en `utils/` y tiene pruebas si tiene condiciones
- [ ] Los errores de las mutaciones se le muestran al usuario; hay Error Boundary
- [ ] ESLint pasa sin desactivar reglas
- [ ] La lógica con condiciones y los flujos de error tienen pruebas
- [ ] No hay HTML crudo sin sanear ni URL sin validar
- [ ] Los campos tienen etiqueta y la pantalla funciona con teclado
- [ ] Sin cross-feature imports ni barrel cycles
- [ ] Sin `any`, sin `export default` (salvo excepción acordada)
- [ ] Sin efectos innecesarios (You Might Not Need an Effect)
- [ ] Keys estables en listas
- [ ] Componentes no definidos dentro de otros

---

## 20. React 19 y patrones modernos

### 20.1 Actions para formularios y mutaciones

- `useActionState`, `useFormStatus`, `useOptimistic`. Preferir sobre `useState` + `useEffect` manual.
- Estado pendiente y UI optimista integrados.
- Validación con Zod en el action.

### 20.2 Hook `use()` para datos async y contexto

- Puede llamarse condicionalmente (excepción a Rules of Hooks).
- Envolver en `Suspense` + Error Boundary.
- No crear la promesa inline en render; cachear/memoizar.
- Manejar rechazo vía Error Boundary.

### 20.3 `ref` como prop (React 19)

- Sin `forwardRef` para componentes nuevos; mantenerlo solo por compatibilidad con React 18.
- Callbacks de ref con cleanup return para observers/widgets.
- Tipar con `React.Ref<HTML...>`.

### 20.4 Metadata del documento

- `<title>`, `<meta>`, `<link>` en cualquier parte del árbol suben al `<head>`.
- Colocar metadata en el componente de página/ruta; evitar `document.title` imperativo.

### 20.5 Suspense y Error Boundaries

- Boundaries de `Suspense` a nivel de ruta/feature, no uno global; skeletons.
- Aislar subtrees lentos; evitar waterfalls.
- Error Boundaries: raíz + por ruta + por widget, con `resetKeys`, fallback UI y reporte (Sentry).
- `defaultProps` en componentes función deprecado → parámetros por defecto.
- Evitar APIs legacy (class components, `findDOMNode`, string refs, legacy context).

### 20.6 Transiciones

- `useTransition`, `useDeferredValue`, `startTransition` para updates no urgentes.
- Envolver updates pesados; diferir render derivado costoso.

### 20.7 Optimistic updates

- `useOptimistic` con rollback ante error.

### 20.8 Hidratación (SSR)

- Anti-patrón: `Date.now()`, `Math.random()` o APIs de navegador durante SSR → mover a `useEffect`.

### 20.9 Forms

- Controlados vs no controlados: decisión explícita. Controlados para validación/UI condicional; no controlados para forms simples/perf.
- React Hook Form + Zod para forms complejos; validación schema-first; `z.infer`.
- Máquinas de estado (XState) para flujos multi-paso.

### 20.10 Estado avanzado

- `useSyncExternalStore` para stores mutables externos (APIs de navegador, localStorage).
- URL como estado (search params) para filtros/paginación/estado compartible.
- Inicialización lazy `useState(() => ...)`.
- Updates funcionales `setState(prev => ...)`.
- Separación server state vs client state; invalidación de caché (RTK Query/TanStack).
- Optimistic updates con rollback.

---

## 21. Composición avanzada

- Compound components con context (Tabs/Accordion/Menu).
- Patrón de slots (`children` + slots nombrados vía props).
- Componentes polimórficos (`as` prop) con generics TS.
- Patrón `asChild` (Radix) para fusionar props en el hijo (shadcn/ui).
- Render props (legacy) vs hooks: preferir hooks.
- HOCs desaconsejados; usar hooks/composición.
- Children como función para virtualización.
- Dividir context para evitar re-render (valor + dispatch separados); `useMemo` del valor.
- Inversión de control: el padre pasa comportamiento vía props.

---

## 22. TypeScript avanzado

- Evitar `React.FC`; declarar interfaz de props y firma de función.
- Discriminated unions para estado de UI (loading/success/error) y props de variantes; `switch` exhaustivo con `never`.
- Componentes polimórficos `as` con generics.
- Operador `satisfies` para validar configs/props.
- `const` type parameters (TS 5.0) para inferencia.
- Branded types para IDs.
- Inferencia de Zod (`z.infer<typeof schema>`) como única fuente de verdad.
- Utilidades de tipos: `ComponentProps`, `ComponentPropsWithoutRef`, `ElementRef`.
- Tipado de handlers: `React.MouseEvent<HTMLButtonElement>`.
- `children`: `ReactNode` vs `PropsWithChildren`; preferir explícito.
- `as const` para unions literales.
- Switch exhaustivo con `never`.

---

## 23. Rendimiento avanzado

- Core Web Vitals como budgets (LCP <2.5s, INP <200ms, CLS <0.1) en CI.
- Optimización de imágenes: lazy loading, `decoding="async"`, `fetchpriority`, `srcset`/`sizes`, AVIF/WebP, placeholders blur.
- Optimización de fuentes: `font-display: swap`, preload, subsetting, variables.
- Prefetching/preloading de rutas y datos.
- Análisis de bundle en CI (rollup-plugin-visualizer).
- `React.memo` con comparador custom con cautela; medir.
- Memoizar valor de context; dividir contextos.
- Patrón `children` para evitar re-render.
- `content-visibility: auto` para listas largas.
- Web Workers para cómputo pesado.
- Evitar layout thrash; batch de lecturas/escrituras DOM.
- React DevTools Profiler.
- Code splitting con exports nombrados: `lazy(() => import(...).then(m => ({ default: m.X })))`.

---

## 24. Accesibilidad avanzada

- Gestión de foco en modales: trap, restaurar al cerrar, `inert` en fondo.
- Roving tabindex para widgets compuestos.
- Skip link al contenido principal.
- Live regions (`aria-live`) para anuncios dinámicos.
- HTML semántico primero; evitar divs como botones.
- Errores de form: `aria-invalid`, `aria-describedby`.
- Estilos de foco visibles (`:focus-visible`).
- Jerarquía de headings y landmarks.
- Reduced motion (`prefers-reduced-motion`).
- Texto alternativo en imágenes (`alt`).
- Testing automatizado con axe-core en CI (jest-axe, Playwright axe).
- Testing manual con lector de pantalla.
- Color no como único indicador.
- Descubribilidad de atajos de teclado.

---

## 25. Seguridad moderna

- Headers CSP, Trusted Types y security headers (HSTS, X-Frame-Options/frame-ancestors, X-Content-Type-Options, Referrer-Policy, Permissions-Policy).
- CVE-2025-55182 (React2Shell) en RSC: prototype pollution; parchear React/Next; auditar versiones.
- Prototype pollution vía `__proto__` en merges/deep-clone.
- Variables de entorno: solo prefijo `VITE_` se expone; nunca secretos en cliente.
- Supply chain: lockfile commiteado, `npm audit` en CI, Dependabot/Renovate, SBOM.
- Protección contra clickjacking (frame-ancestors).
- CSRF para auth basada en cookies (SameSite, tokens CSRF).
- Validación de open redirects.
- SRI para scripts CDN.
- Sin stack traces en producción.
- Flags seguros en cookies (HttpOnly, Secure, SameSite).
- Reportar errores a Sentry sin filtrar PII.

---

## 26. Testing avanzado

- Playwright component testing en navegador real.
- Visual regression testing (screenshots, `toHaveScreenshot`, thresholds).
- Mutation testing (Stryker).
- Contract testing (Pact) para boundaries de API.
- Testing de accesibilidad en tests (jest-axe, Playwright axe).
- `renderHook` para testear hooks.
- Testing de Suspense/loading y Error Boundaries.
- Factories/builders de datos de test.
- Precaución con snapshot testing (evitar abuso).
- Umbrales de coverage (no solo cobertura alta).
- Page Object Model en E2E.
- Aislamiento y cleanup de tests (reset MSW).
- Política de tests flaky (retry, cuarentena).
- Tests paralelos/sharded en CI.
- Testing de forms (validación + envío).

---

## 27. Tooling y monorepo

- Convención de nombres de archivos: PascalCase componentes, camelCase hooks/utils; tests co-ubicados.
- Monorepo con workspaces (pnpm + Turborepo), `packages/` para design system/tipos/utils, catalog de deps.
- Feature-Sliced Design (FSD) como alternativa a Bulletproof React.
- Capa de API contract-first (OpenAPI/Orval o tRPC/Zod).
- Design tokens y theming (`tokens/`, variables CSS), dark mode.
- Boundaries de packages en monorepo; flujo unidireccional.
- Stories co-ubicadas (`*.stories.tsx`) con CSF3.
- Organización de assets (`public/` vs `assets/`), optimización de imágenes.
- Carpetas por ruta para code splitting.
- Configuración de Vite (`optimizeDeps`, build target, sourcemaps, chunk splitting).
- Bundle analyzer en CI.
- Automatización de actualización de deps (Renovate/Dependabot).
- Secret scanning (gitleaks) en CI/pre-commit.
- CODEOWNERS para routing de reviews.
- commitlint para Conventional Commits.
- `.editorconfig`.
- Path aliases (tsconfig + vite).
- TypeScript project references / composite para monorepo.
- React DevTools Profiler.
- Storybook test runner en CI.
- ESLint flat config + reglas experimentales de react-hooks.

---

## 28. Revisión de código (ampliada)

- Límite de tamaño de PR (<400 líneas) y PRs pequeños.
- CODEOWNERS y reviewers requeridos.
- Bots de review automatizado (opcional).
- Design review / RFC para cambios grandes.
- Dependency review en PRs.
- Integración de checklist de seguridad.
- Check de regresión de performance en review.
- Review de accesibilidad en PR.
- Review de calidad de tests, no solo presencia.

---

## Anexo A — Auditoría de items faltantes (investigación completa)

> Contenido íntegro de `docs/react-guide-missing-items-audit.md`, incorporado para que esta guía sea el documento definitivo. Cada item incluye fuente y adición recomendada.

### 1. Organización de componentes

- **React 19 Actions para formularios/mutaciones** (`useActionState`, `useFormStatus`, `useOptimistic`). Fuente: https://react.dev/blog/2024/12/05/react-19. Adición: nueva subsección con patrones de forms con Actions, estado pendiente y UI optimista; preferir sobre `useState`+`useEffect` manual.
- **Hook `use()` para datos async y contexto** (puede llamarse condicionalmente; requiere `Suspense` + Error Boundary). Fuente: https://react.dev/reference/react/use. Adición: regla "envolver `use(promise)` en Suspense y ErrorBoundary; no crear la promesa inline en render (cachear/memoizar); manejar rechazo vía error boundary".
- **`ref` como prop en React 19** (sin `forwardRef` para componentes nuevos; callbacks de ref con cleanup). Fuente: https://react.dev/blog/2024/12/05/react-19. Adición: tipar `ref` como prop normal; usar cleanup return para observers/widgets; mantener `forwardRef` solo por compatibilidad con React 18.
- **Hoisting de metadata del documento** (`<title>`, `<meta>`, `<link>` en cualquier parte del árbol suben al `<head>`). Fuente: https://react.dev/blog/2024/12/05/react-19. Adición: colocar metadata en el componente de página/ruta; evitar `document.title` imperativo.
- **`useId` para IDs accesibles** estables en SSR. Fuente: https://react.dev/reference/react/useId. Adición: usar para asociar etiquetas; no usar como `key`.
- **Componentes controlados vs no controlados** (decisión explícita). Fuente: https://react.dev/learn/sharing-state-between-components. Adición: controlados para validación/UI condicional; no controlados para forms simples/perf; React Hook Form es no controlado por defecto.
- **Estrategia de boundaries de `Suspense`** (a nivel de ruta/feature, no uno global; skeletons). Fuente: https://react.dev/reference/react/Suspense. Adición: aislar subtrees lentos; evitar waterfalls.
- **Colocación de Error Boundaries** (raíz + por ruta + por widget) con reset/retry y reporte. Fuente: https://github.com/bvaughn/react-error-boundary. Adición: usar `react-error-boundary` con `resetKeys`; fallback UI; reportar a Sentry.
- **`defaultProps` en componentes función deprecado** en React 19 → usar parámetros por defecto. Fuente: https://react.dev/blog/2024/12/05/react-19. Adición: migrar.
- **Evitar APIs legacy** (class components, `findDOMNode`, string refs, legacy context). Fuente: https://react.dev. Adición: auditoría/lint.
- **Prevención de hydration mismatch (SSR)**: no `Date.now()`, `Math.random()` ni APIs de navegador durante SSR; mover a `useEffect`. Fuente: https://react.dev. Adición: añadir a anti-patrones.
- **`useTransition` / `useDeferredValue` / `startTransition`** para updates no urgentes. Fuente: https://react.dev/reference/react/useTransition. Adición: envolver updates pesados; diferir render derivado costoso.
- **Patrón de optimistic updates** con `useOptimistic`. Fuente: https://react.dev/reference/react/useOptimistic. Adición: documentar.

### 2. Arquitectura de archivos y carpetas

- **Convención de nombres de archivos**: PascalCase para componentes, camelCase para hooks/utils; alternativa kebab-case (elegir uno en equipo). Tests co-ubicados (`Button.tsx` + `Button.test.tsx`). Fuente: https://developer.dynatrace.com/develop/reference/react-style-guide/. Adición: regla explícita de naming + co-locación.
- **Monorepo con workspaces** (pnpm + Turborepo), `packages/` para design system/tipos/utils, `catalog` de deps. Fuente: https://turbo.build/repo/docs. Adición: documentar si aplica monorepo.
- **Feature-Sliced Design (FSD)** como alternativa a Bulletproof React. Fuente: https://feature-sliced.design. Adición: mencionar como opción; mantener Bulletproof como default.
- **Capa de API contract-first** (OpenAPI/Orval o tRPC/Zod) para clientes tipados. Fuente: https://orval.dev. Adición: `api/` con clientes generados; evitar fetch tipado a mano.
- **Design tokens y theming** (`tokens/`, variables CSS), estrategia de dark mode. Fuente: https://tailwindcss.com/docs. Adición: centralizar tokens; evitar colores hardcodeados.
- **Boundaries de packages en monorepo** (`packages/ui`, `packages/config`, `packages/tsconfig`), flujo unidireccional hacia apps. Fuente: https://turbo.build/repo/docs. Adición: documentar.
- **Stories co-ubicadas** (`*.stories.tsx`) con CSF3. Fuente: https://storybook.js.org/docs/writing-stories. Adición: co-ubicar stories con componentes.
- **Organización de assets** (`public/` vs `assets/`), pipeline de optimización de imágenes. Fuente: https://vite.dev/guide/assets. Adición: usar manejo de assets de Vite; optimizar en build.
- **Carpetas por ruta** para code splitting (`routes/`, boundaries lazy). Fuente: https://reactrouter.com. Adición: alinear estructura de carpetas con rutas.

### 3. Estado

- **React 19 Actions** para forms/mutaciones (`useActionState`, `useFormStatus`, `useOptimistic`). Fuente: https://react.dev/blog/2024/12/05/react-19. Adición: ver sección 1.
- **React Hook Form + Zod** para forms complejos; validación schema-first; `z.infer`. Fuente: https://react-hook-form.com/integrations/zod. Adición: preferir RHF+Zod sobre `useState` controlado en forms grandes.
- **Máquinas de estado (XState)** para flujos multi-paso. Fuente: https://xstate.js.org. Adición: usar cuando hay >3 booleans interactuando / estados inválidos posibles.
- **`useSyncExternalStore`** para stores mutables externos. Fuente: https://react.dev/reference/react/useSyncExternalStore. Adición: usar para APIs de navegador/localStorage.
- **URL como estado** (search params) para filtros/paginación/estado compartible. Fuente: https://reactrouter.com. Adición: elevar estado de filtros a la URL.
- **Inicialización lazy de estado** `useState(() => ...)`. Fuente: https://react.dev/reference/react/useState. Adición: evitar recalcular estado inicial.
- **Updates funcionales** para evitar stale closures. Fuente: https://react.dev/reference/react/useState. Adición: usar `setState(prev => ...)`.
- **Separación server state vs client state** e invalidación de caché. Fuente: https://tanstack.com/query. Adición: reglas de invalidación/refetch.
- **Optimistic updates con rollback**. Fuente: https://react.dev/reference/react/useOptimistic. Adición: documentar.

### 4. Hooks

- **`use()` puede llamarse condicionalmente** (excepción a Rules of Hooks). Fuente: https://react.dev/reference/react/use. Adición: documentar la excepción.
- **Arrays de dependencias**: `exhaustive-deps`; evitar omisiones; usar updates funcionales para quitar deps. Fuente: https://react.dev/reference/eslint-plugin-react-hooks. Adición: añadir regla.
- **`useMemo`/`useCallback` con React Compiler**: dejar que el compiler maneje; manual solo para control preciso/libs externas. Fuente: https://react.dev/learn/react-compiler. Adición: estrategia de migración (no quitar memo sin probar).
- **`useLayoutEffect`** solo para mediciones DOM antes de paint. Fuente: https://react.dev/reference/react/useLayoutEffect. Adición: preferir `useEffect`; `useLayoutEffect` bloquea.
- **`useImperativeHandle`** para exponer APIs imperativas (raro). Fuente: https://react.dev/reference/react/useImperativeHandle. Adición: evitar; preferir props.
- **Cleanup en efectos y ref callbacks**. Fuente: https://react.dev. Adición: siempre limpiar listeners/timers/observers.
- **`useInsertionEffect`** para CSS-in-JS (solo autores de librerías). Fuente: https://react.dev/reference/react/useInsertionEffect. Adición: solo autores de librerías.
- **No crear hooks dinámicamente ni llamadas condicionales** (excepto `use()`). Fuente: https://react.dev/reference/rules/rules-of-hooks. Adición: regla.

### 5. Composición

- **Compound components con context** (proveedor interno, subcomponentes consumen). Fuente: https://react.dev/learn/passing-data-deeply-with-context. Adición: usar para Tabs/Accordion/Menu.
- **Patrón de slots** (`children` + slots nombrados vía props) para layouts flexibles. Fuente: https://react.dev/learn/passing-props-to-a-component. Adición: documentar.
- **Componentes polimórficos** (`as` prop) con generics TS correctos. Fuente: https://react.dev. Adición: para primitivas de design system.
- **Patrón `asChild` (Radix)** para fusionar props en el hijo. Fuente: https://www.radix-ui.com/primitives/docs/utilities/slot. Adición: para componentes shadcn/ui.
- **Render props** (legacy) vs hooks: preferir hooks; render props solo para inyección transversal. Fuente: https://react.dev. Adición: documentar.
- **HOCs desaconsejados** (legacy); usar hooks/composición. Fuente: https://react.dev. Adición: documentar.
- **Children como función** (render prop) para virtualización, etc. Fuente: https://react.dev. Adición: documentar.
- **Dividir context** para evitar re-render (valor + dispatch contextos separados). Fuente: https://react.dev/learn/passing-data-deeply-with-context. Adición: `useMemo` del valor; separar estado/dispatch.
- **Inversión de control**: el padre pasa comportamiento vía props en vez de que el hijo conozca detalles. Fuente: https://kentcdodds.com/blog/inversion-of-control. Adición: documentar.

### 6. TypeScript

- **React 19: `ref` como prop normal**, sin `forwardRef`; tipar con `React.Ref<HTML...>`. Fuente: https://react.dev/blog/2024/12/05/react-19. Adición: ver sección 1.
- **Evitar `React.FC`**; declarar interfaz de props y firma de función. Fuente: https://react-typescript-cheatsheet.netlify.app. Adición: regla.
- **Discriminated unions para estado de UI** (loading/success/error) y props de variantes; `switch` exhaustivo con `never`. Fuente: https://www.typescriptlang.org/docs/handbook/unions-and-intersections.html. Adición: regla.
- **Componentes polimórficos `as`** con generics. Fuente: https://react-typescript-cheatsheet.netlify.app. Adición: documentar.
- **Operador `satisfies`** para validar configs/props. Fuente: https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-9.html. Adición: documentar.
- **`const` type parameters (TS 5.0)** para inferencia. Fuente: https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-0.html. Adición: documentar.
- **Branded types para IDs** para evitar mezclar. Fuente: https://egghead.io/blog/using-branded-types-in-typescript. Adición: documentar.
- **Inferencia de Zod** (`z.infer<typeof schema>`) como única fuente de verdad. Fuente: https://zod.dev. Adición: documentar.
- **Utilidades de tipos de React**: `ComponentProps`, `ComponentPropsWithoutRef`, `ElementRef`. Fuente: https://react-typescript-cheatsheet.netlify.app. Adición: documentar.
- **Tipado de handlers de eventos**: `React.MouseEvent<HTMLButtonElement>`. Fuente: https://react-typescript-cheatsheet.netlify.app. Adición: documentar.
- **`children`**: `ReactNode` vs `PropsWithChildren`; preferir explícito. Fuente: https://react-typescript-cheatsheet.netlify.app. Adición: documentar.
- **`as const` para unions literales**. Fuente: https://www.typescriptlang.org. Adición: documentar.
- **Switch exhaustivo con `never`** para garantizar cobertura. Fuente: https://www.typescriptlang.org. Adición: documentar.

### 7. Rendimiento

- **Core Web Vitals como budgets** (LCP <2.5s, INP <200ms, CLS <0.1). Fuente: https://web.dev/vitals. Adición: añadir a CI/perf budget.
- **Optimización de imágenes**: lazy loading, `decoding="async"`, `fetchpriority`, `srcset`/`sizes`, formatos modernos (AVIF/WebP), placeholders blur. Fuente: https://web.dev/fast. Adición: documentar.
- **Optimización de fuentes**: `font-display: swap`, preload, subsetting, fuentes variables. Fuente: https://web.dev/font-best-practices. Adición: documentar.
- **Prefetching/preloading** de rutas y datos (React Router prefetch, `rel="prefetch"`). Fuente: https://reactrouter.com. Adición: documentar.
- **Análisis de bundle en CI** (rollup-plugin-visualizer). Fuente: https://github.com/btd/rollup-plugin-visualizer. Adición: documentar.
- **`React.memo` con comparador custom** con cautela; medir. Fuente: https://react.dev/reference/react/memo. Adición: documentar.
- **Memoizar valor de context**; dividir contextos estado/dispatch. Fuente: https://react.dev. Adición: documentar.
- **Patrón `children` para evitar re-render**. Fuente: https://react.dev/learn/passing-props-to-a-component. Adición: documentar.
- **`content-visibility: auto`** para listas largas. Fuente: https://web.dev/content-visibility. Adición: documentar.
- **Web Workers** para cómputo pesado. Fuente: https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API. Adición: documentar.
- **`startTransition`** para updates no urgentes. Fuente: https://react.dev/reference/react/startTransition. Adición: documentar.
- **Evitar layout thrash**; batch de lecturas/escrituras DOM. Fuente: https://web.dev/avoid-large-complex-layouts-and-layout-thrashing. Adición: documentar.
- **React DevTools Profiler**. Fuente: https://react.dev/learn/react-developer-tools. Adición: documentar.
- **Code splitting con exports nombrados**: `lazy(() => import(...).then(m => ({ default: m.X })))`. Fuente: https://react.dev/reference/react/lazy. Adición: documentar.

### 8. Accesibilidad

- **Gestión de foco en modales**: trap, restaurar al cerrar, `inert` en fondo. Fuente: https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal. Adición: documentar.
- **Roving tabindex** para widgets compuestos. Fuente: https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface. Adición: documentar.
- **Skip link** al contenido principal. Fuente: https://www.w3.org/WAI/WCAG21/Understanding/bypass-blocks.html. Adición: documentar.
- **Live regions** para anuncios dinámicos (`aria-live`). Fuente: https://www.w3.org/WAI/ARIA/apg/practices/live-regions. Adición: documentar (parcialmente cubierto).
- **HTML semántico primero**; evitar divs como botones. Fuente: https://www.w3.org/WAI/WCAG21/quickref. Adición: documentar.
- **Errores de form**: `aria-invalid`, `aria-describedby`. Fuente: https://www.w3.org/WAI/WCAG21/Understanding/error-identification.html. Adición: documentar.
- **Estilos de foco visibles** (`:focus-visible`). Fuente: https://developer.mozilla.org/en-US/docs/Web/CSS/:focus-visible. Adición: documentar.
- **Jerarquía de headings y landmarks**. Fuente: https://www.w3.org/WAI/WCAG21/quickref. Adición: documentar.
- **Reduced motion** (`prefers-reduced-motion`). Fuente: https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion. Adición: documentar.
- **Texto alternativo en imágenes** (`alt`). Fuente: https://www.w3.org/WAI/WCAG21/Understanding/non-text-content.html. Adición: documentar.
- **Testing automatizado con axe-core** en CI (jest-axe, Playwright axe). Fuente: https://github.com/dequelabs/axe-core. Adición: documentar.
- **Testing manual con lector de pantalla**. Fuente: https://www.w3.org/WAI/test-evaluate. Adición: documentar.
- **Color no como único indicador**. Fuente: https://www.w3.org/WAI/WCAG21/Understanding/use-of-color.html. Adición: documentar.
- **Descubribilidad de atajos de teclado**. Fuente: https://www.w3.org/WAI/WCAG21/quickref. Adición: documentar.

### 9. Seguridad

- **Headers CSP, Trusted Types y security headers** (HSTS, X-Frame-Options/frame-ancestors, X-Content-Type-Options, Referrer-Policy, Permissions-Policy). Fuente: https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html. Adición: documentar.
- **CVE-2025-55182 (React2Shell)** en RSC: prototype pollution; parchear React/Next; auditar versiones. Fuente: https://www.microsoft.com/en-us/security/blog/2025/12/15/defending-against-the-cve-2025-55182-react2shell-vulnerability-in-react-server-components/. Adición: fijar versiones parcheadas; monitorear advisories.
- **Prototype pollution** vía `__proto__` en merges/deep-clone. Fuente: https://owasp.org/www-community/vulnerabilities/Prototype_Pollution. Adición: evitar merges inseguros; usar `Object.create(null)` o claves validadas.
- **Variables de entorno**: solo prefijo `VITE_` se expone; nunca secretos en cliente. Fuente: https://vite.dev/guide/env-and-mode. Adición: añadir check/lint.
- **Supply chain de dependencias**: lockfile commiteado, `npm audit` en CI, Dependabot/Renovate, SBOM. Fuente: https://owasp.org/www-project-dependency-check. Adición: documentar.
- **Protección contra clickjacking** (frame-ancestors). Fuente: https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html. Adición: documentar.
- **CSRF para auth basada en cookies** (SameSite, tokens CSRF). Fuente: https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html. Adición: documentar.
- **Validación de open redirects**. Fuente: https://cheatsheetseries.owasp.org/cheatsheets/Unvalidated_Redirects_and_Forwards_Cheat_Sheet.html. Adición: documentar.
- **SRI para scripts CDN**. Fuente: https://developer.mozilla.org/en-US/docs/Web/Security/Subresource_Integrity. Adición: documentar.
- **Sin stack traces en producción**; mensajes genéricos. Fuente: https://cheatsheetseries.owasp.org/cheatsheets/Error_Handling_Cheat_Sheet.html. Adición: documentar.
- **Flags seguros en cookies** (HttpOnly, Secure, SameSite). Fuente: https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html. Adición: documentar.
- **Reportar errores a Sentry sin filtrar PII**. Fuente: https://docs.sentry.io. Adición: documentar.

### 10. Pruebas

- **Playwright component testing** en navegador real. Fuente: https://playwright.dev/docs/test-components. Adición: documentar.
- **Visual regression testing** (screenshots, `toHaveScreenshot`, thresholds). Fuente: https://playwright.dev/docs/test-snapshots. Adición: documentar.
- **Mutation testing** (Stryker) para calidad de tests. Fuente: https://stryker-mutator.io. Adición: documentar.
- **Contract testing** (Pact) para boundaries de API. Fuente: https://docs.pact.io. Adición: documentar.
- **Testing de accesibilidad en tests** (jest-axe, Playwright axe). Fuente: https://github.com/nickcolley/jest-axe. Adición: documentar.
- **`renderHook`** para testear hooks. Fuente: https://testing-library.com/docs/react-testing-library/api#renderhook. Adición: documentar.
- **Testing de Suspense/loading y Error Boundaries**. Fuente: https://testing-library.com. Adición: documentar.
- **Factories/builders de datos de test**. Fuente: https://martinfowler.com/bliki/ObjectMother.html. Adición: documentar.
- **Precaución con snapshot testing** (evitar abuso). Fuente: https://kentcdodds.com/blog/effective-snapshot-testing. Adición: documentar.
- **Umbrales de coverage** (no solo cobertura alta). Fuente: https://vitest.dev/guide/coverage. Adición: documentar.
- **Page Object Model en E2E**. Fuente: https://playwright.dev/docs/pom. Adición: documentar.
- **Aislamiento y cleanup de tests** (reset MSW). Fuente: https://mswjs.io/docs. Adición: documentar.
- **Política de tests flaky** (retry, cuarentena). Fuente: https://playwright.dev/docs/test-retries. Adición: documentar.
- **Tests paralelos/sharded en CI**. Fuente: https://playwright.dev/docs/test-sharding. Adición: documentar.
- **Testing de forms** (validación + envío). Fuente: https://testing-library.com. Adición: documentar.

### 11. Tooling

- **Configuración de Vite** (`optimizeDeps`, build target, sourcemaps, chunk splitting). Fuente: https://vite.dev/config. Adición: documentar.
- **Bundle analyzer en CI** (rollup-plugin-visualizer). Fuente: https://github.com/btd/rollup-plugin-visualizer. Adición: documentar.
- **Automatización de actualización de deps** (Renovate/Dependabot). Fuente: https://docs.renovatebot.com. Adición: documentar.
- **Secret scanning** (gitleaks) en CI/pre-commit. Fuente: https://github.com/gitleaks/gitleaks. Adición: documentar.
- **CODEOWNERS** para routing de reviews. Fuente: https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners. Adición: documentar.
- **commitlint** para Conventional Commits. Fuente: https://commitlint.js.org. Adición: documentar.
- **`.editorconfig`** para formato consistente. Fuente: https://editorconfig.org. Adición: documentar.
- **Path aliases** (tsconfig + vite). Fuente: https://vite.dev/config/shared-options.html#resolve-alias. Adición: documentar.
- **TypeScript project references / composite** para monorepo. Fuente: https://www.typescriptlang.org/docs/handbook/project-references.html. Adición: documentar.
- **React DevTools Profiler**. Fuente: https://react.dev/learn/react-developer-tools. Adición: documentar.
- **Storybook test runner en CI**. Fuente: https://storybook.js.org/docs/writing-tests/test-runner. Adición: documentar.
- **ESLint flat config + reglas experimentales de react-hooks** (`purity`, `refs`, `static-components`, `set-state-in-effect`). Fuente: https://react.dev/reference/eslint-plugin-react-hooks. Adición: documentar (parcialmente cubierto).

### 12. Revisión de código

- **Límite de tamaño de PR** (<400 líneas) y PRs pequeños. Fuente: https://google.github.io/eng-practices/review/reviewer/looking-for.html. Adición: dividir PRs.
- **CODEOWNERS y reviewers requeridos**. Fuente: https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners. Adición: documentar.
- **Bots de review automatizado** (opcional). Fuente: industria. Adición: documentar.
- **Design review / RFC** para cambios grandes. Fuente: industria. Adición: documentar.
- **Dependency review en PRs**. Fuente: https://docs.github.com/en/code-security/supply-chain-security/understanding-your-software-supply-chain/about-dependency-review. Adición: documentar.
- **Integración de checklist de seguridad** (skill `review-security`). Fuente: proyecto. Adición: documentar.
- **Check de regresión de performance** en review. Fuente: industria. Adición: documentar.
- **Review de accesibilidad en PR** (checklist a11y). Fuente: https://www.w3.org/WAI/WCAG21/quickref. Adición: documentar.
- **Review de calidad de tests**, no solo presencia. Fuente: industria. Adición: documentar.

### Resumen de prioridades

1. React 19 (Actions, `use()`, ref as prop, metadata, ref cleanup) — alto impacto, afecta patrones base.
2. Seguridad moderna (CSP, Trusted Types, React2Shell, supply chain, env) — crítico.
3. Accesibilidad avanzada (foco, roving tabindex, axe en CI) — compliance.
4. Rendimiento (Core Web Vitals, imágenes, fuentes, bundle) — UX/SEO.
5. Testing avanzado (Playwright CT, visual regression, a11y tests) — calidad.
6. TypeScript avanzado (discriminated unions, polimórficos, Zod inference) — seguridad de tipos.
7. Tooling/monorepo (Vite, Turborepo, secret scanning, CODEOWNERS) — gobernanza.

---

## 19. Fuentes

- React: https://react.dev/reference/rules, https://react.dev/learn/you-might-not-need-an-effect, https://react.dev/learn/react-compiler/introduction, https://react.dev/learn/reusing-logic-with-custom-hooks, https://react.dev/learn/rendering-lists, https://react.dev/learn/thinking-in-react, https://react.dev/learn/passing-data-deeply-with-context
- Google TS: https://google.github.io/styleguide/tsguide.html
- Bulletproof React: https://github.com/alan2207/bulletproof-react
- OWASP React: https://cheatsheetseries.owasp.org/cheatsheets/React_Security_Cheat_Sheet.html
- Martin Fowler: https://www.martinfowler.com/articles/modularizing-react-apps.html
- Redux: https://redux.js.org/style-guide
- Think Company: https://standards.thinkcompany.dev/javascript/react-best-practices/
- Mozilla: https://mozilla.github.io/ecosystem-platform/reference/style-guides/react-style-guide
- GitLab: https://docs.gitlab.com/development/fe_guide/style/javascript
- Airbnb: https://javascript.airbnb.tech/react/
- Testing Library: https://testing-library.com/docs/api-queries
- React Compiler WG: https://github.com/reactwg/react-compiler
