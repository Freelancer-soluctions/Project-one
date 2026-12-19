# Checklist manual UAT (Stage 7 — Acceptance record)

El UAT automatizado se ejecuta una sola vez en Stage 7 (`testing-e2e-regression`).
Los tests Playwright llevan tags `@RN-xxx` que mapean a `e2e/uat/uat-requirements.json`
(RTM). El checklist manual complementa lo automatizado (usabilidad y negocio) y
alimenta el `acceptance-record.json` que consume Stage 9 sin repetir UAT.

## 1. Requisitos automatizados (RTM)

| ID            | Descripción                                            | Test Playwright (tag)                 |
| ------------- | ------------------------------------------------------ | ------------------------------------- |
| `RN-AUTH-001` | Login válido redirige a dashboard y persiste sesión    | `login.spec.js` (`@RN-AUTH-001`)      |
| `RN-AUTH-002` | Logout redirige a login y limpia sesión                | `logout.spec.js` (`@RN-AUTH-002`)     |
| `RN-AUTH-003` | Ruta protegida sin sesión redirige a login             | `login.spec.js` (`@RN-AUTH-003`)      |
| `RN-DASH-001` | Dashboard renderiza info del usuario autenticado       | `dashboard.spec.js` (`@RN-DASH-001`)  |
| `RN-USR-001`  | Listado de usuarios carga para admin                   | `users-crud.spec.js` (`@RN-USR-001`)  |
| `RN-ORD-001`  | Pedido cliente: editor de detalle con precio unitario  | `orders-view.spec.js` (`@RN-ORD-001`) |
| `RN-ORD-004`  | Pedido cliente: campo `expectedDeliveryDate` en editor | `orders-view.spec.js` (`@RN-ORD-004`) |
| `RN-ORD-009`  | Pedidos requieren sesión (auth fail-closed)            | `orders-view.spec.js` (`@RN-ORD-009`) |
| `RN-SP-008`   | Listado de ventas con filtros y orden                  | `sales-view.spec.js` (`@RN-SP-008`)   |

`scripts/ci/acceptance-record.mjs` falla en cerrado si un requisito no tiene
test etiquetado, si algún test etiquetado falló/se skipeó, o si el manifiesto está
vacío. Ver `docs/quality/test-evidence-convention.md` §5.1.

## 2. Checklist manual y firma

1. Ejecutar el checklist manual contra staging (ítems en `docs/quality/uat-signoff.json`).
2. El stakeholder completa:
   - `approvedBy`: identidad del aprobador.
   - `approvedAt`: timestamp ISO-8601 (ej. `2026-12-15T10:00:00.000Z`).
   - `checked: true` en cada ítem de `checklist`.
3. Commitear el JSON firmado a `main` (o al SHA que se acepta) antes de la aprobación
   del entorno `staging-acceptance`.
4. El job `governance-acceptance-record` usa el Environment `staging-acceptance`
   (configurar **required reviewers** en GitHub → Settings → Environments) para
   registrar quién aprueba y cuándo. Si el archivo sigue sin firmar o el checklist
   está incompleto, el job falla (fail-closed) y `stage7-acceptance-complete` queda rojo.

## 3. Evidencia

- Artifact `acceptance-record-<run_id>` (retención 90 días): `acceptance-record.json`,
  `uat-signoff.json` firmado y `uat-requirements.json`.
- `acceptance-record.json` incluye: `complete`, `automated.requirements[]` (covered/passed/tests),
  `manual` (approvedBy/approvedAt/checklist/approver/approver_actor/timestamp), `author`,
  `sodException` (o `null`), `missing[]` y `generatedAt`.
- **SoD**: si el aprobador coincide con el autor del cambio, el record registra
  `sodException` con `owner`, `deadline` (aprobación + 90 días), `reason` (AC-5) y
  `created`, en formato de waiver register. Solo es obligatoria si un cliente o auditor
  exige AC-5 o equivalente (`vars.SOD_AC5_REQUIRED=true` la marca `mandatory: true`).
- Stage 9 (`deploy-production`) descarga `acceptance-record-<run_id>` y ejecuta
  `node scripts/ci/acceptance-record.mjs --verify <record>` antes de desplegar; no
  re-ejecuta UAT. La verificación falla cerrado si aprobador = autor y falta la
  excepción SoD, o si falta `owner`/`deadline`/`reason`.
