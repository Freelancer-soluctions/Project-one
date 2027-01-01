# Baseline: refactor-react-modules

Fecha: 2026-12-29. Medido sobre la rama `ci-improvement-v26` con los cambios de trabajo existentes (no commiteados).

## Lint (tarea 2)

- `npm run lint` en `apps/client`: exit 0.
- ESLint sobre `src/**/*.{js,jsx}`: 549 archivos analizados, 0 errores, 0 warnings.
- Script con `--max-warnings 0`; el job `Lint` de `.github/workflows/ci.yml` propaga el exit code (gate bloqueante).
- Reglas activas en nivel error relevantes: `react-hooks/*`, `jsx-a11y/*`, `max-lines-per-function` (80).
- No activas: `import/order` y `import/no-restricted-paths` (pendiente, tarea 29).
- Ratchet: no necesario, el baseline es cero. Cualquier violación nueva falla el gate.

## Inventario de tests por módulo (tarea 1)

| Módulo                    | Tests                         | Archivos fuente (sin tests/stories) |
| ------------------------- | ----------------------------- | ----------------------------------- |
| attendance                | 2                             | 8                                   |
| auth                      | 2                             | 10                                  |
| clientOrder               | 4                             | 8                                   |
| clients                   | 2                             | 8                                   |
| employeeCatalogs          | 1                             | 8                                   |
| employees                 | 5                             | 9                                   |
| events                    | 17                            | 15                                  |
| expenses                  | 4                             | 9                                   |
| home                      | 8                             | 9                                   |
| inventoryMovement         | 2                             | 9                                   |
| news                      | 2                             | 10                                  |
| notes                     | 4                             | 19                                  |
| payroll                   | 4                             | 9                                   |
| performanceEvaluation     | 2                             | 9                                   |
| permission                | 4                             | 9                                   |
| products                  | 2                             | 14                                  |
| providerOrder             | 3                             | 8                                   |
| providers                 | 2                             | 9                                   |
| purchase                  | 2                             | 8                                   |
| sales                     | 2                             | 8                                   |
| settings                  | 4                             | 14                                  |
| settingsProductCategories | 2                             | 10                                  |
| stock                     | 2                             | 9                                   |
| users                     | 2                             | 11                                  |
| vacation                  | 4 (+2 caracterización nuevos) | 9                                   |
| warehouse                 | 2                             | 9                                   |

Nota: `vacation/pages/Vacation.jsx` no tenía tests; se añadieron 2 tests de caracterización en `pages/Vacation.unit.test.jsx`.

## Baseline de tests del piloto (vacation)

- Antes: 3 archivos, 11 tests en verde (`schema.unit`, `VacationDatatable.ui`, `VacationDialog.ui`).
- Después de la caracterización: 4 archivos, 13 tests en verde.
- Verificación de sensibilidad: mutación `pageSize 20 → 21` hace fallar el test de consulta inicial; revertida, sin diff en producción.
