# Stage 11 — Blameless Postmortem Process

Change `cd-stage11-postmortem-process`. **ADVISORY**: artefacto de proceso y
gobierno, no es gate de merge ni bloquea Stage 11. No tiene job en `deploy.yml`
ni miembro del agregador `stage11-monitoring`.

## 1. Triggers y umbrales por servicio (task 1.1; ADR-001)

Config: `config/postmortem-process.json`.

Se definen los 5 triggers SRE con umbrales por servicio (`api`, `web`,
`database`):

| Trigger                | `api`                                         | `web`                                         | `database`                             |
| ---------------------- | --------------------------------------------- | --------------------------------------------- | -------------------------------------- |
| `downtime-degradation` | error rate > 5%, p95 > 500 ms, ventana 15 min | error rate > 5%, p95 > 500 ms, ventana 15 min | disponibilidad < 99.9%, ventana 15 min |
| `data-loss`            | max 0 registros perdidos                      | max 0 registros perdidos                      | max 0 registros perdidos               |
| `on-call-intervention` | >= 1 intervencion on-call                     | >= 1 intervencion on-call                     | >= 1 intervencion on-call              |
| `resolution-time`      | > 60 min                                      | > 60 min                                      | > 120 min                              |
| `monitoring-failure`   | hueco de metricas > 10 min                    | hueco de metricas > 10 min                    | hueco de metricas > 15 min             |

Los umbrales de `api` (`p95 500 ms`, `errorRate 5%`) coinciden con el baseline
de Stage 8 (`e2e/performance/baseline.json`).

## 2. Plantilla y sin PII (task 1.2; ADR-002)

Plantilla obligatoria: `docs/postmortems/TEMPLATE.md`. Incluye:

- **Impacto** (`## Impacto`)
- **Línea de tiempo** (`## Línea de tiempo`)
- **Causa raíz** (`## Causa raíz`)
- **5 porqués** (`## 5 porqués`)
- **Qué retrasó la detección y la recuperación**
  (`## Qué retrasó la detección y la recuperación`)
- Acciones correctivas y revisión/cierre.

**ADR-002 — sin PII**: no se incluyen nombres, emails, teléfonos, direcciones
ni IDs de usuario. Se usan IDs de incidente y roles. El script rechaza
`personalData` no vacío, el patrón de email en cualquier campo y claves de
datos personales (chequeo heurístico). El revisor debe confirmar manualmente que
no haya PII en texto libre.

## 3. Cualquiera puede solicitar un postmortem (task 1.3)

`config/postmortem-process.json` (`anyoneCanRequest`) declara `allowed: true` y
`justificationRequired: false`: cualquier persona, interna o externa al equipo,
puede solicitar un postmortem sin justificación obligatoria. El postmortem
registra `requestedBy` y el script falla si falta.

## 4. Review gate (task 1.4)

`reviewGate` en la config:

- **Owner**: `engineering-manager`.
- **Obligatorio antes de cerrar** (`requiredBeforeClose: true`): no se cierra
  sin revisión.
- **Timeline**: revisión en <= **5 días** desde `openedAt`; cierre en <= **10
  días** desde `openedAt`; no se puede cerrar antes de la revisión.

## 5. Acciones correctivas (task 1.5)

`actionItems.requiredFields`: `owner`, `dueDate`, `measurableCriteria`. Cada
acción tiene ID, descripción, owner, fecha límite (dentro de 30 días desde la
revisión/cierre y no anterior a `openedAt`) y criterio medible.

## 6. Script y validación del incidente de ejemplo (task 2.3)

`scripts/ci/postmortem-process.mjs`:

- `verify [--config ...] [--now ISO] [--out]`: valida la config (triggers,
  umbrales por servicio, plantilla, cualquiera-puede-pedir, review gate,
  acciones, sin PII), la plantilla real, el incidente de ejemplo (JSON + MD),
  la documentación, la trazabilidad, la ausencia en `deploy.yml` y la marca
  `cd-stage11-postmortem-process [ADVISORY] (exists)` en §23.3. Salida
  `kind: stage11-postmortem-process`, `verdict`, `checks`, `errors`. Exit 0
  `PASS`, 1 `FAIL`, 2 uso/lectura/escritura.
- `validate --incident <json> [--config ...] [--now ISO] [--out]`: valida un
  postmortem completo contra el proceso y escribe
  `kind: stage11-postmortem-process-validation`. Exit 0 `PASS`, 1 `FAIL`, 2
  uso/lectura/escritura.

Incidente de ejemplo (task 2.3): `config/postmortem-process.sample-incident.json`
y `docs/postmortems/sample-incident.md`, con impacto, timeline, causa, 5
porqués, retrasos, 2 acciones con owner/fecha/criterio medible, review del
engineering-manager en plazo y sin PII. `validate` sobre el ejemplo devuelve
`PASS`; el ejemplo es un fixture, no un incidente real.

## 7. Pruebas

`scripts/ci/postmortem-process.test.mjs`: triggers y umbrales por servicio y
rechazos; plantilla y no-PII; cualquiera-puede-pedir; review gate (owner,
plazo, cierre, orden); acciones con owner/fecha/criterio medible y fechas
fuera de rango; incidente de ejemplo PASS y fallos por campos, servicios,
triggers, secciones, 5 porqués, retrasos, review y PII; `verify` sobre el repo
real y fallos cerrados; CLI (`verify`/`validate`, exit 0/1/2); doc y marca
`(exists)` en §23.3.
