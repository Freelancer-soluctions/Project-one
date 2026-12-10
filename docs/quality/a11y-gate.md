# Gate de accesibilidad (WCAG 2.1 AA) — Stage 4

> Gate de UI del Stage 4 (POST-BUILD INTEGRATE) definido por el change `ci-a11y-gate`. Escanea el frontend
> **construido** con axe-core y bloquea el merge ante violaciones **nuevas** por encima del umbral. Los criterios que
> axe no cubre (y WCAG 2.2) se validan manualmente en Stage 7.

## 1. Alcance

- **Herramienta**: `@axe-core/playwright` (vive en el workspace `e2e`, no en `apps/client`).
- **Tags**: `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` — WCAG 2.1 niveles A y AA.
- **Artefacto**: se sirve `client-dist` (artifact de `client-build`) con `vite preview`, sin rebuild.
- **Páginas**: `/signIn` y `/signUp` (formularios públicos). `/home` se añade cuando se configure la fixture de auth
  compartida (`A11Y_AUTH_EMAIL` + `A11Y_AUTH_PASSWORD`); esa fixture depende de `ci-security-functional`, aún no
  implementado, por lo que la cobertura autenticada queda pendiente de ese change.

## 2. Umbral y baseline-ratchet

El test de Playwright solo recoge datos: escribe `e2e/a11y-reports/violations/<página>.json`. El veredicto lo emite
`scripts/ci/a11y-baseline.mjs`, versionado y cubierto por `npm run test:scripts`:

| Condición                                         | Resultado           |
| ------------------------------------------------- | ------------------- |
| Violación `critical` o `serious` **nueva** (≥1)   | Falla               |
| Más de 5 violaciones `moderate` **nuevas**        | Falla               |
| `minor` nueva                                     | Solo reporta        |
| Violación ya presente en `e2e/a11y-baseline.json` | No falla            |
| Report ausente o ilegible                         | Falla (fail-closed) |

- **Modo de activación**: blocking desde el día 1 con ratchet (convención §5 de `stage4-wiring-conventions`).
- **Baseline inicial**: 4 violaciones `color-contrast` (`serious`) conocidas en `/signIn` y `/signUp`, sin ningún
  `critical`. Corregirlas es deuda de UI: mientras el baseline las contenga, el ratchet no las bloquea pero tampoco
  las oculta (el summary del job las cuenta).
- **Graduación**: baseline vacío y 0 violaciones `critical`/`serious` durante ≥5 runs consecutivos → se elimina el
  baseline y el gate queda blocking puro.
- **Actualización del baseline**: solo una persona, con `npm run a11y:baseline:update`, y el diff se revisa en el PR.
  Ningún workflow modifica `e2e/a11y-baseline.json`.

## 3. Exclusiones de reglas

`e2e/a11y-exclusions.json` permite deshabilitar una regla axe con justificación y caducidad. Cada entrada exige:

```json
{
  "id": "color-contrast",
  "reason": "Contraste pendiente de rediseño del design system",
  "owner": "frontend-team",
  "expires": "2027-03-31"
}
```

- Una exclusión **expirada** se re-habilita automáticamente y emite un warning en el run; renovarla es un PR humano.
- Una entrada sin `id`, `reason`, `owner` o `expires` hace fallar el scan (no se aceptan exclusiones anónimas).
- Preferir corregir la violación antes que excluir la regla.

## 4. Ejecución local

```bash
npm run build --workspace=apps/client           # o descargar el artifact client-dist
npm --prefix e2e run test:a11y                  # escribe e2e/a11y-reports/violations/
npm run a11y:check                              # aplica el baseline-ratchet
npm run a11y:baseline:update                    # solo tras revisar las violaciones (PR humano)
```

## 5. Evidencia

El job sube `evidence-a11y-gate-<run_id>` con `if: always()` y retención de 30 días (≤400), incluyendo las violaciones
axe y el summary del ratchet. Convención completa en
[`test-evidence-convention.md`](./test-evidence-convention.md).

## 6. Límites y Stage 7

- axe-core detecta automáticamente ~57% de los problemas WCAG (Deque). Navegación por teclado, foco, orden de lectura,
  autenticación accesible y demás criterios que requieren interacción se auditan manualmente en Stage 7.
- **WCAG 2.2** no se automatiza: axe solo aporta `target-size` (2.5.8), deshabilitada por defecto. Los criterios nuevos
  de 2.2 quedan 100% en la revisión manual de Stage 7 (relevante si se apunta a EN 301 549 v4.1.1).
- Lighthouse (Stage 8) es complementario y no sustituye este gate.
