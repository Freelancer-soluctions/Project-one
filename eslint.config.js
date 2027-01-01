// =============================================================================
// Configuración ESLint del monorepo (Flat Config, ESLint 9+).
// Archivo único que cubre backend (apps/server), frontend (apps/client) y
// Storybook. Cada bloque está comentado en español para explicar QUÉ hace
// y POR QUÉ se decidió así. El código existente no debe alterarse: solo se
// añaden/clarifican comentarios.
// =============================================================================

// Importa la configuración base oficial de ESLint para JavaScript.
// @eslint/js expone las reglas recomendadas mantenidas por el core team de ESLint.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import js from '@eslint/js';

// Plugin oficial de ESLint para React.
// Proporciona reglas específicas para JSX, componentes, props, etc.
import react from 'eslint-plugin-react';

// Plugin oficial para validar las reglas de React Hooks.
// Previene errores como dependencias mal definidas en useEffect.
import reactHooks from 'eslint-plugin-react-hooks';

// Configuración que desactiva todas las reglas de ESLint
// que entran en conflicto con Prettier.
// Debe aplicarse SIEMPRE al final.
import prettier from 'eslint-config-prettier';

// Importa las variables globales predefinidas para diferentes entornos
// (browser: window/document; node: process/__dirname; etc.).
import globals from 'globals';

// Plugin de Vitest: reglas de calidad para describes/its/expects
// (p. ej. no-focused-tests, valid-expect). Se reutilizan sus globals
// (describe, it, expect, vi) vía vitest.environments.env.globals.
import vitest from '@vitest/eslint-plugin';

// Paquete único `typescript-eslint` (Fase 0, task 1.9): parser + reglas
// `recommended` para los futuros `.ts` del servidor. Sin typed-linting
// (sin `projectService`/`parserOptions.project`) en Fase 0: solo parser y
// reglas sintácticas, para no ralentizar el lint ni acoplar el hot path.
import tseslint from 'typescript-eslint';

// Helper `defineConfig` (ESLint 9+): identidad con tipos + soporte de
// `extends` con `files` para acotar presets a un subconjunto de ficheros.
import { defineConfig } from 'eslint/config';

// Plugin oficial de Storybook: valida CSF (Component Story Format),
// default-exports, nombres de stories, jerarquía, etc.
import storybook from 'eslint-plugin-storybook';

// Plugin de seguridad para Node (change `ci-shifting-left`, capability
// `shift-left-lint-extensions`): SAST básico en el editor/pre-commit
// (`eval`, regex insegura, path traversal, object injection...). Se aplica SOLO
// al backend (bloque 3) y hereda su preset `recommended`.
import security from 'eslint-plugin-security';

// Plugin de accesibilidad para JSX (mismo change): detecta `alt` ausente,
// inputs sin label, elementos no interactivos con handlers... Se aplica SOLO al
// frontend (bloque 4) con su preset `recommended`.
import jsxA11y from 'eslint-plugin-jsx-a11y';

// Plugin de importaciones: orden de imports y límites entre features
// (change `refactor-react-modules`, tarea 29).
import importPlugin from 'eslint-plugin-import';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Exporta la configuración usando Flat Config (formato recomendado por ESLint 9+)
// envuelta en `defineConfig` para tipado y `extends` acotado por `files`.
export default defineConfig([
  // ---------------------------------------------------------------------------
  // (1) Ignores — qué se excluye del lint y por qué.
  // ---------------------------------------------------------------------------
  // Estos patrones nunca se analizan porque son artefactos generados,
  // dependencias o tooling que no aportan señal de calidad y ralentizan el lint:
  {
    ignores: [
      // Salida compilada de Vite (frontend) y tsc (backend): código generado,
      // ya minificado/transpilado; lintarlo daría falsos positivos.
      '**/dist/**',
      // Dependencias instaladas: miles de ficheros de terceros, fuera de
      // nuestro control; lintarlos es ruido y coste de CI.
      '**/node_modules/**',
      // Build estático publicado por Storybook (`npm run build-storybook`):
      // HTML/JS empaquetado, no fuente.
      '**/storybook-static/**',
      // Salida genérica de builds alternativos (p. ej. bundles locales).
      '**/build/**',
      // Configuración local del editor VS Code (.vscode/settings.json, etc.):
      // JSON de preferencias, no código lintable.
      '.vscode/**',
      // Informes de cobertura de Vitest/Istanbul: HTML/JSON generados
      // en cada `npm run test -- --coverage`.
      '**/coverage/**',
      // Fixtures de reglas Semgrep de ejemplo: se prueban con semgrep,
      // no con ESLint; además contienen intencionalmente código vulnerable.
      '.semgrep/rules/tests/**',
      '.config/semgrep/rules/tests/**',
    ],
  },

  // ---------------------------------------------------------------------------
  // (1b) Supresiones sin costo prohibido (change `ci-quality-gates-blocking-hardening`).
  // ---------------------------------------------------------------------------
  // Un `eslint-disable` que ya no suprime ninguna violación es deuda invisible:
  // `reportUnusedDisableDirectives: 'error'` la convierte en un fallo de lint
  // (y `--max-warnings 0` en CI no la deja escapar como warning). Default de
  // ESLint 9 es `'warn'`.
  {
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
    },
  },

  // ---------------------------------------------------------------------------
  // (2) Base JavaScript oficial (@eslint/js recommended).
  // ---------------------------------------------------------------------------
  // Punto de partida común a todos los workspaces. Aporta las reglas
  // "recommended" del core team (no-unused-vars, no-undef, eqeqeq,
  // no-debugger, etc.) para que backend, frontend y Storybook compartan
  // el mismo suelo mínimo de calidad antes de sus reglas específicas.
  //
  // Gradación de reglas (estrategia del repo):
  // - Core recommended: 'error' por defecto (bloqueante en lint/CI).
  // - Reglas de plugins con subjetividad alta (p. ej. storybook/* de
  //   jerarquía/nombres): 'warn' + `--max-warnings 0` en CI para hacerlas
  //   visibles sin bloquear la iteración, con camino a 'error' cuando el
  //   baseline llegue a cero (ver doc canónica §4.1).
  // - Ninguna regla de estilo: el formato lo gobierna Prettier (bloque 7).

  // Aplica las reglas recomendadas por ESLint para JavaScript puro.
  // Incluye reglas como:
  // - no-unused-vars
  // - no-undef
  // - eqeqeq
  // - no-debugger
  js.configs.recommended,

  // ---------------------------------------------------------------------------
  // (2b) CommonJS de configuración (dependency-cruiser, webpack resolve-only,
  // hooks): archivos .cjs que Node ejecuta con require — necesitan globals.node
  // (module, require, __dirname, process...). La extensión .cjs ya activa
  // sourceType 'commonjs'; se declara explícito y se dan los globals para que
  // `no-undef` no falle en configs legítimos de Node (change import-boundaries).
  // ---------------------------------------------------------------------------

  {
    files: ['**/*.cjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'commonjs',
      globals: {
        ...globals.node,
      },
    },
  },

  // ---------------------------------------------------------------------------
  // (3) Backend Node.js (apps/server).
  // ---------------------------------------------------------------------------

  {
    // `files`: limita este bloque SOLO a fuentes del backend dentro del
    // monorepo, para no contaminar al frontend con globals/reglas de Node.
    // Cubre `.js` (espree, parser por defecto) y `.ts` (parser TS del
    // bloque 3a, que va DESPUÉS para ganar el merge en `languageOptions`).
    files: ['apps/server/**/*.{js,ts}'],

    // `plugins`: registra el plugin de Vitest porque los tests del servidor
    // (unitarios/integración con `*.test.js`) viven bajo apps/server/ y usan
    // describe/it/expect/vi que requieren sus reglas y sus globals.
    plugins: {
      vitest,
      // Plugin de seguridad (preset `recommended` en `rules`, abajo).
      security,
    },

    // Define opciones del lenguaje para Node.js moderno.
    languageOptions: {
      // `ecmaVersion: 'latest'`: permite la sintaxis ECMAScript más reciente
      // soportada por ESLint (top-level await, import attributes, etc.) sin
      // tener que subir el número de versión cada año.
      ecmaVersion: 'latest',

      // `sourceType: 'module'`: el backend usa módulos ES (import/export)
      // en lugar de CommonJS (require/module.exports), acorde a "type": "module".
      sourceType: 'module',

      globals: {
        // Sin globals.browser: el backend corre en Node (window/document no
        // deben existir aquí) — change eslint-configuration; `no-undef` vuelve
        // a detectar globals de navegador en server. Se exponen
        // `...globals.node` (process, Buffer, __dirname...) más los globals
        // de Vitest (`...vitest.environments.env.globals`: describe, it,
        // expect, vi, beforeEach...) para que `no-undef` no falle ni en
        // fuente ni en tests. Intencionadamente NO se incluye
        // `globals.browser` para que cualquier uso accidental de
        // window/document en server falle.
        ...globals.node,
        ...vitest.environments.env.globals,
      },
    },

    rules: {
      // Hereda las reglas recomendadas de Vitest (no-focused-tests, etc.).
      ...vitest.configs.recommended.rules,
      // Preset de seguridad de eslint-plugin-security (change `ci-shifting-left`).
      // Corre bajo el MISMO gate existente (`--max-warnings 0` en lint-staged
      // y en `server-lint`): no se añade un job nuevo ni se relaja el umbral.
      ...security.configs.recommended.rules,
      // Excepción documentada (única regla del preset desactivada):
      // `detect-object-injection` marca TODO `obj[clave]` sin distinguir un
      // índice no validado de una clave estática. En este backend los 47
      // hallazgos son accesos a mapas internos cerrados: campos de Prisma
      // resueltos por nombre (`prisma-query`), claves de `process.env`
      // restringidas al union `EnvKey` y mapas de labels/colores. Se mantiene
      // activo el resto del preset (eval, regex no literal, path traversal,
      // non-literal-fs, child_process...), que sí tiene FPs despreciables.
      'security/detect-object-injection': 'off',
      // Permite el uso de console.log en backend,
      // ya que es común para logging en servidores.
      // Decisión consciente: en server el console es el logger por defecto
      // (luego se centraliza con pino/winston); prohibirlo aquí solo añadiría
      // fricción sin ganancia. En frontend se mantiene el aviso por defecto.
      'no-console': 'off',
      // NOTA: la regla `complexity` de este workspace vive en los bloques
      // "Umbrales de complejidad por capa" de abajo (core 15 / utils 10 /
      // tests off; fuente única: los jobs CI `*-complexity` no pasan `--rule`).
    },
  },

  // ---------------------------------------------------------------------------
  // (3a) TypeScript del servidor (Fase 0, task 1.9).
  // ---------------------------------------------------------------------------
  // Parser + preset `recommended` de `typescript-eslint`, ACOTADO a los
  // `.ts` del backend (`files` + `extends` de `defineConfig`). Va DESPUÉS
  // del bloque (3) para que su `parser` gane el merge sobre espree en los
  // `.ts`; los `.js` del server siguen con espree (bloque 3, sin cambios).
  // SIN typed-linting en Fase 0: `recommended` a secas, nunca
  // `recommendedTypeChecked` ni `parserOptions.project`/`projectService`
  // (el typecheck completo vive en `npm run type-check` y en CI).
  {
    files: ['apps/server/**/*.{ts,cts,mts}'],
    extends: [tseslint.configs.recommended],
    rules: {
      // `@ts-ignore` prohibido; `@ts-expect-error` solo con descripción
      // (>=3 caracteres) para que la supresión documente POR QUÉ existe.
      // `ts-nocheck`/`ts-check` también quedan bajo el gate: un fichero entero
      // fuera del compilador exige la misma justificación visible.
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {
          'ts-expect-error': 'allow-with-description',
          'ts-ignore': true,
          'ts-nocheck': true,
          'ts-check': false,
          minimumDescriptionLength: 3,
        },
      ],
      // Workaround for @typescript-eslint/no-unused-expressions crash on eslint 9.x
      // (rule options default to undefined). See: typescript-eslint issue.
      '@typescript-eslint/no-unused-expressions': [
        'error',
        {
          allowShortCircuit: true,
          allowTernary: true,
          allowTaggedTemplates: true,
        },
      ],
    },
  },

  // ---------------------------------------------------------------------------
  // (3b) Backend Node.js ESM scripts and shared configs (check-coverage,
  // coverage-ratchet): these are ES modules whose globals (URL, etc.) must be
  // declared explicitly for ESLint's no-undef.
  {
    files: ['**/*.mjs', '**/*.cjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.node,
        ...globals.es2021,
        ...vitest.environments.env.globals,
      },
    },
  },

  // ---------------------------------------------------------------------------
  // (3c) Configs de Vitest en la raíz del monorepo (ESM que corre en Node y lee
  // `process.env`): sin este bloque caen fuera de todo `files` y `no-undef`
  // marca `process`/`console` como indefinidos (los lint-staged los analizan al
  // commitear). Change `smart-test-ordering` (sequencer fail-first).
  // ---------------------------------------------------------------------------
  {
    files: [
      'config/vitest/vitest.shared.js',
      'config/vitest/vitest.sequencer.js',
      'config/vitest/vitest.scripts.config.js',
    ],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.node,
      },
    },
  },

  // ---------------------------------------------------------------------------
  // (4) Frontend React + JSX (apps/client).
  // ---------------------------------------------------------------------------

  {
    // `files`: aplica esta configuración solo al frontend
    // y únicamente a archivos JavaScript y JSX. Así los .ts/.tsx (si se
    // añaden en el futuro) no caen accidentalmente bajo este parser.
    files: ['apps/client/**/*.{js,jsx}'],

    // Registra los plugins que se usarán en esta sección.
    plugins: {
      // Plugin de React para validaciones de JSX y componentes.
      react,

      // Plugin para reglas de React Hooks.
      'react-hooks': reactHooks,
      // Plugin de Vitest: también el frontend testea con Vitest + RTL,
      // así que necesita las mismas reglas/globals de test que el backend.
      vitest,
      // Plugin de accesibilidad (preset `recommended` en `rules`, abajo).
      'jsx-a11y': jsxA11y,
      // Plugin de imports (orden + boundaries entre features).
      import: importPlugin,
    },

    // Opciones del lenguaje para frontend.
    languageOptions: {
      // Permite sintaxis moderna de JavaScript.
      // `ecmaVersion: 'latest'`: igual que en server, evita fijar un año.
      ecmaVersion: 'latest',

      // Usa módulos ES en el frontend.
      // `sourceType: 'module'`: Vite exige ESM (import/export).
      sourceType: 'module',

      // Define las variables globales del navegador usando el preset
      globals: {
        // `...globals.browser` (window, document, fetch, localStorage...):
        // el cliente corre en el navegador.
        ...globals.browser,
        // `...globals.node` (process, etc.): Vite expone process.env y los
        // configs/scripts del frontend corren en Node, así que se permiten.
        ...globals.node,
        // `...vitest.environments.env.globals` (describe/it/expect/vi):
        // los tests colocalizados (*.test.jsx) necesitan estos globals.
        ...vitest.environments.env.globals,
      },

      // Habilita explícitamente JSX.
      parserOptions: {
        ecmaFeatures: {
          // `jsx: true`: sin esto el parser falla ante `<App />`. No usamos
          // parser TypeScript aquí porque el cliente actual es JS puro.
          jsx: true,
        },
      },
    },

    // Configuración específica del plugin de React.
    settings: {
      react: {
        // Detecta automáticamente la versión de React instalada.
        // Evita configurarla manualmente.
        // `version: 'detect'`: lee la versión desde package.json para aplicar
        // las reglas correctas según la major (p. ej. nuevo JSX transform).
        version: 'detect',
      },
    },

    // Reglas aplicadas al frontend.
    rules: {
      // Aplica las reglas recomendadas oficiales del plugin de React.
      // Cubre validación de JSX, prop-types, keys en listas, etc.
      ...react.configs.recommended.rules,

      // Aplica las reglas recomendadas oficiales para React Hooks.
      // Cubre rules-of-hooks y exhaustive-deps (useEffect/useMemo/useCallback).
      ...reactHooks.configs.recommended.rules,

      // Reglas recomendadas de Vitest (igual que en server).
      ...vitest.configs.recommended.rules,

      // Preset de accesibilidad de eslint-plugin-jsx-a11y (change
      // `ci-shifting-left`): a11y detectada en commit/PR, no en auditoría.
      ...jsxA11y.configs.recommended.rules,

      // Desactiva la regla que exige importar React en JSX.
      // A partir de React 17+, esto ya no es necesario.
      // Con el nuevo JSX transform (Vite + React 18) el import React es
      // innecesario; exigirlo añadiría imports muertos en cada fichero.
      'react/react-in-jsx-scope': 'off',

      // Orden de imports (guía React §4): builtin -> external -> internal
      // (`@/`) -> parent -> sibling -> index, con línea en blanco entre
      // grupos. `import/no-restricted-paths` impone los límites: ninguna
      // feature importa otra y la capa compartida no depende de features;
      // la composición entre features vive en `app/` (`src/App.jsx`).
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
          pathGroupsExcludedImportTypes: ['builtin'],
          'newlines-between': 'always',
        },
      ],
      // Detecta importaciones circulares estáticas en el editor y en CI.
      // Complementa la regla `no-circular` de dependency-cruiser (CI).
      'import/no-cycle': ['error', { maxDepth: 10, ignoreExternal: true }],

      'import/no-restricted-paths': [
        'error',
        {
          basePath: path.join(__dirname, 'apps/client'),
          zones: [
            {
              target: './src/modules/attendance',
              from: './src/modules',
              except: ['./attendance'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/auth',
              from: './src/modules',
              except: ['./auth'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/clientOrder',
              from: './src/modules',
              except: ['./clientOrder'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/clients',
              from: './src/modules',
              except: ['./clients'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/employeeCatalogs',
              from: './src/modules',
              except: ['./employeeCatalogs'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/employees',
              from: './src/modules',
              except: ['./employees'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/events',
              from: './src/modules',
              except: ['./events'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/expenses',
              from: './src/modules',
              except: ['./expenses'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/home',
              from: './src/modules',
              except: ['./home'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/inventoryMovement',
              from: './src/modules',
              except: ['./inventoryMovement'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/news',
              from: './src/modules',
              except: ['./news'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/notes',
              from: './src/modules',
              except: ['./notes'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/payroll',
              from: './src/modules',
              except: ['./payroll'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/performanceEvaluation',
              from: './src/modules',
              except: ['./performanceEvaluation'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/permission',
              from: './src/modules',
              except: ['./permission'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/products',
              from: './src/modules',
              except: ['./products'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/providerOrder',
              from: './src/modules',
              except: ['./providerOrder'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/providers',
              from: './src/modules',
              except: ['./providers'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/purchase',
              from: './src/modules',
              except: ['./purchase'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/sales',
              from: './src/modules',
              except: ['./sales'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/settings',
              from: './src/modules',
              except: ['./settings'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/settingsProductCategories',
              from: './src/modules',
              except: ['./settingsProductCategories'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/stock',
              from: './src/modules',
              except: ['./stock'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/users',
              from: './src/modules',
              except: ['./users'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/vacation',
              from: './src/modules',
              except: ['./vacation'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: './src/modules/warehouse',
              from: './src/modules',
              except: ['./warehouse'],
              message:
                'No importes otra feature: mueve lo compartido a la capa compartida o compón en app/.',
            },
            {
              target: [
                './src/components',
                './src/hooks',
                './src/lib',
                './src/utils',
                './src/api',
                './src/constants',
              ],
              from: './src/modules',
              message:
                'La capa compartida no puede depender de features (shared -> features -> app).',
            },
          ],
        },
      ],
    },
  },

  // ---------------------------------------------------------------------------
  // (4b) Snapshots serializados (G4 del change `snapshot-gates`).
  // ---------------------------------------------------------------------------
  // Regla `vitest/no-large-snapshots` scoped a los `.snap` serializados de
  // apps/client. Promovida a blocking: job `client-snapshot-size` sin
  // `continue-on-error` y en `prebuild-tests-complete.needs`. La extensión
  // inline (`*.ui.test.jsx`) vive en el bloque 4c como `error`. NO tocar el
  // bloque client de arriba: su glob
  // `**/*.{js,jsx}` no matchea `.snap`, así que `client-lint` no cambia.
  {
    files: ['apps/client/**/__snapshots__/*.snap'],

    plugins: {
      vitest,
    },

    rules: {
      // Regla G4 (blocking via snapshot:size-check --max-warnings 0): límite de tamaño de snapshots serializados.
      'vitest/no-large-snapshots': ['warn', { maxSize: 50, inlineMaxSize: 50 }],
      // Los `.snap` son artefactos serializados por Vitest ( CommonJS `exports[...]`),
      // no código fuente: silencian las reglas base que no aplican a artefactos.
      'no-undef': 'off',
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
      'unused-imports/no-unused-vars': 'off',
      // Los snapshots serializados contienen whitespace irregular legítimo
      // (el contenido renderizado del UI se serializa tal cual).
      'no-irregular-whitespace': 'off',
    },
  },

  // ---------------------------------------------------------------------------
  // (4c) Snapshots inline en tests de cliente (G4 promovido, blocking).
  // ---------------------------------------------------------------------------
  // Extensión de `vitest/no-large-snapshots` a los bloques inline
  // (`toMatchInlineSnapshot`) de `*.ui.test.jsx`. Promovido a `error`
  // (definitivo): `client-lint` (`--max-warnings 0`) lo hace bloqueante.
  // El tamaño de los `.snap` serializados sigue gobernado por el bloque (4b)
  // y el job `client-snapshot-size`.
  {
    files: ['apps/client/src/**/*.ui.test.jsx'],

    plugins: {
      vitest,
    },

    rules: {
      'vitest/no-large-snapshots': [
        'error',
        { maxSize: 50, inlineMaxSize: 50 },
      ],
    },
  },

  // ---------------------------------------------------------------------------
  // (5) Storybook (dentro de client).
  // ---------------------------------------------------------------------------
  // Las stories son un dialecto propio (CSF) con default-export obligatorio
  // y play functions que rompen intencionadamente rules-of-hooks, por eso
  // tienen bloque dedicado con reglas más permisivas/precisas.

  {
    // `files`: solo archivos .stories dentro de apps/client y la config
    // `.storybook/main.js|preview.js`, para no relajar las reglas del resto
    // de la app cliente.
    files: [
      'apps/client/**/*.stories.{js,jsx}',
      'apps/client/.storybook/**/*.{js,jsx}',
    ],

    plugins: {
      // Plugin de Storybook: aporta storybook/default-exports, etc.
      storybook,
      react, // También necesita React plugin para JSX
    },

    languageOptions: {
      // Misma base moderna ESM que el cliente...
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.browser, // Storybook corre en el navegador
        // Solo browser a propósito: las stories se renderizan aisladas en el
        // canvas del navegador; no necesitan globals de Node ni de Vitest.
      },
      parserOptions: {
        ecmaFeatures: {
          // JSX necesario porque las stories retornan elementos React.
          jsx: true,
        },
      },
    },

    settings: {
      react: {
        // Igual que en cliente: autodetectar versión de React.
        version: 'detect',
      },
    },

    rules: {
      // Reglas recomendadas de Storybook
      ...storybook.configs.recommended.rules,

      // Reglas adicionales útiles
      // Separador de jerarquía en el panel lateral (mantiene árbol ordenado).
      'storybook/hierarchy-separator': 'warn',
      // Obliga al default-export con `title` + `component`: sin él la story
      // no aparece en el catálogo, por eso es 'error' (bloqueante).
      'storybook/default-exports': 'error',
      // Avisar si el nombre de la story repite el del componente/título
      // (p. ej. Button/Button): ruido en la sidebar, por eso 'warn'.
      'storybook/no-redundant-story-name': 'warn',

      // Desactiva reglas que pueden causar conflictos en stories
      // Stories pueden usar hooks en play functions: las `play` son funciones
      // async de testing-interacción (user-event) que llaman hooks fuera del
      // render de React, lo que dispara falsos positivos de rules-of-hooks.
      'react-hooks/rules-of-hooks': 'off', // Stories pueden usar hooks en play functions
      // No requerir prop-types en stories: los args/controls de Storybook ya
      // documentan y validan las props mejor que propTypes en este contexto.
      'react/prop-types': 'off', // No requerir prop-types en stories
    },
  },

  // ---------------------------------------------------------------------------
  // (6) Umbrales de complejidad por capa (core 15 / utils 10 / tests off).
  // ---------------------------------------------------------------------------
  // La complejidad ciclomática mide ramas por función (if/else, loops,
  // case, &&/||, catch...). Un max bajo obliga a extraer helpers y mantiene
  // el código testeable. EL ORDEN IMPORTA: el ÚLTIMO bloque que define la
  // regla gana en el merge, por eso los bloques se declaran
  // core → utils → tests (change eslint-complexity-rules). Cambia el umbral
  // aquí, nunca desde la CLI de CI ni por fichero.

  // CAPA CORE: TODO el código de producción bajo src de server y client
  // (módulos, rutas, middleware, socket, componentes, hooks, servicios...).
  // Max 15 porque es la lógica de dominio: demasiadas ramas ocultan bugs y
  // dificultan testear. Sustituye a los dos bloques legacy "max 20 por
  // workspace": cualquier resto de esos bloques pisaría 15/10 (último gana).
  // Cobertura `.ts`/`.tsx` (Fase 0, task 1.9): hoy 0 archivos TS, sin findings nuevos.
  {
    files: ['apps/*/src/**/*.{js,jsx,ts,tsx}'],
    rules: {
      complexity: ['error', { max: 15 }],

      // max-lines-per-function: techo de tamaño por función en el core.
      // max 80 = calibración inicial generosa (el default de ESLint es 50);
      // se ajusta SOLO aquí, nunca por fichero. skipBlankLines/skipComments
      // miden lógica efectiva, no documentación. Sin opción de exención por
      // patrón interno: las exenciones se declaran con bloques
      // files/ignores o con eslint-disable documentado (visibles en
      // --print-config y grep-eables).
      'max-lines-per-function': [
        'error',
        { max: 80, skipBlankLines: true, skipComments: true },
      ],
    },
  },

  // CAPA UTILS: utilidades compartidas (apps/**/src/utils/**). Max 10, más
  // estricto que core: una utilidad con muchas ramas es señal de que debería
  // ser varias funciones o una tabla de decisiones. Va DESPUÉS del bloque
  // core para ganar el merge sobre el 15.
  {
    files: ['apps/**/src/utils/**'],
    rules: {
      complexity: ['error', { max: 10 }],
    },
  },

  // CAPA TESTS: *.test.* / *.spec.* (incluye e2e/tests/**). La complejidad
  // y el tamaño por función quedan OFF: los tests son declarativos (muchos
  // casos por función es normal) y la señal útil está en código de
  // producción. Es el ÚLTIMO de los tres bloques a propósito: hay
  // .unit.test.js dentro de src/utils/ y el test-off debe ganar sobre
  // core (15) y utils (10). Cobertura `.ts`/`.tsx` (Fase 0, task 1.9).
  {
    files: [
      '**/*.test.{js,jsx,ts,tsx}',
      '**/*.spec.{js,jsx,ts,tsx}',
      'e2e/tests/**',
    ],
    rules: {
      complexity: 'off',
      // Espeja complexity: 'off' como defensa en profundidad: aunque el
      // glob core se ampliara algún día, los tests siguen exentos.
      'max-lines-per-function': 'off',
    },
  },

  // ---------------------------------------------------------------------------
  // (6c) PUREZA de las pruebas de propiedades (change `pbt-hardening`, tarea 6.2 / G4).
  // ---------------------------------------------------------------------------
  // Una propiedad debe ser determinista: sólo pueden entrar inputs que vengan
  // del generador de fast-check. `Math.random` rompe la semilla reproducible del
  // fallo (no se puede re-correr el mismo caso), `Date.now` introduce el reloj
  // real en el SUT y las llamadas de red vuelven el test dependiente del entorno.
  // El caso legítimo de fecha ("un instante concreto") se escribe con
  // `new Date(valor)`, que esta regla NO prohíbe.
  {
    files: ['**/*.properties.unit.test.{js,jsx,ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "MemberExpression[object.name='Math'][property.name='random']",
          message:
            'Propiedades: genera las entradas con fast-check, no con Math.random (el fallo deja de ser reproducible desde la semilla).',
        },
        {
          selector: "MemberExpression[object.name='Date'][property.name='now']",
          message:
            'Propiedades: no leas el reloj real con Date.now; deriva la fecha del input generado.',
        },
      ],
      'no-restricted-globals': [
        'error',
        {
          name: 'fetch',
          message:
            'Propiedades: sin red. Prueba la lógica pura o inyecta el cliente como dependencia.',
        },
        {
          name: 'XMLHttpRequest',
          message:
            'Propiedades: sin red. Prueba la lógica pura o inyecta el cliente como dependencia.',
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'axios',
              message:
                'Propiedades: sin red. Prueba la lógica pura o inyecta el cliente como dependencia.',
            },
          ],
        },
      ],
    },
  },

  // ---------------------------------------------------------------------------
  // (7) E2E (Playwright) — workspace e2e.
  // ---------------------------------------------------------------------------
  // Sin este bloque, los ficheros de e2e caerían fuera de todo `files`
  // ("... ignored due to missing configuration") y el script lint del
  // workspace no tendría reglas que aplicar. Los specs y la config de
  // Playwright corren en Node (globals.node), PERO los callbacks de
  // page.evaluate() se ejecutan EN EL NAVEGADOR: ahí window/document sí
  // existen y no-undef los necesita (globals.browser). Incluir ambos
  // refleja la doble naturaleza de un spec de Playwright.
  {
    files: ['e2e/**/*.js', 'e2e/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.node,
        ...globals.browser,
        __ENV: 'readonly',
        __ITER: 'readonly',
        __VU: 'readonly',
      },
    },
  },

  // ---------------------------------------------------------------------------
  // (7b) Tests del cliente: los límites entre features y el orden de imports
  // quedan exentos en tests (fixtures/properties pueden leer cualquier schema).
  // ---------------------------------------------------------------------------
  {
    files: ['apps/client/**/*.test.{js,jsx}'],
    rules: {
      'import/no-restricted-paths': 'off',
    },
  },

  // ---------------------------------------------------------------------------
  // (8) Prettier (siempre al final).
  // ---------------------------------------------------------------------------
  // `eslint-config-prettier` NO formatea: solo DESACTIVA las reglas de estilo
  // de ESLint (indent, quotes, semi, coma...) que chocarían con Prettier.
  // Debe ir SIEMPRE al final del array para que su "off" gane a cualquier
  // bloque anterior. El formato real lo aplica `npm run format` / el hook.

  // Desactiva todas las reglas de ESLint relacionadas con formato
  // para evitar conflictos con Prettier.
  // Debe ir siempre al final del array.
  prettier,
]);
