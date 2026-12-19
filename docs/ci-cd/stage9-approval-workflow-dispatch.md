# Stage 9 — Approval Gate via workflow_dispatch

Change `cd-stage9-approval-workflow-dispatch`. Gate humano de Stage 9 para
repos privados en plan Free, donde `environment: production` y required
reviewers no son exigibles. **Bloqueante** (compliance / SoD).

## 1. Workflow

`.github/workflows/stage9-approval-gate.yml`:

- Trigger `workflow_dispatch` con inputs `approver` (obligatorio) y
  `change_record` (opcional, ticket linkage Stage 9/10).
- Job `stage9-approval` (`Stage 9: human approval (workflow_dispatch)`),
  sin `environment:`.
- Step `Validate approver allowlist (fail-closed) and record approval`:
  ejecuta `scripts/ci/stage9-approval.mjs` con
  `ALLOWLIST: ${{ vars.STAGE9_APPROVER_ALLOWLIST }}` y registra el veredicto.
- Sube `evidence-stage9-approval-<run_id>` (`if: always()`, retención 90 d)
  con `stage9-approval/approval-record.json`.

`deploy.yml` conserva `# environment: production` comentado en
`deploy-production` (no hay `environment:` activo).

## 2. Script

`scripts/ci/stage9-approval.mjs`:

```bash
node scripts/ci/stage9-approval.mjs \
  --approver "<usuario>" \
  --allowlist "<a,b>" \
  [--change-record "<ticket>"] \
  --out stage9-approval/approval-record.json
```

- `parseAllowlist`: lista separada por comas, punto y coma o saltos de línea;
  trim, sin `@`, minúsculas, deduplicada.
- `evaluateApproval`: PASS solo si el aprobador normalizado está en la
  allowlist. Allowlist vacía/ausente o aprobador vacío/ajeno → FAIL
  (fail-closed).
- Salida: `approval-record.json` (`kind: stage9-approval-record`) con
  `verdict`, `status` (`approved`/`rejected`), `approver`, `approved`,
  `changeRecord`, `actor`, `repository`, `runId`, `ref`, `allowlistSize`,
  `source: workflow_dispatch`, `generatedAt`, `errors`. Exit 0 PASS, 1 FAIL.
- El record se escribe también en FAIL (auditoría).

## 3. Configuración operativa

`vars.STAGE9_APPROVER_ALLOWLIST` se configura en GitHub (Settings → Secrets
and variables → Actions → Variables) con la lista de aprobadores autorizados.
Sin esta variable el gate falla cerrado.

## 4. Pruebas

`scripts/ci/stage9-approval.test.mjs`: parseo de allowlist, aprobador
permitido (case-insensitive/`@`), aprobador ajeno, allowlist vacía, approver
vacío, change_record opcional, CLI PASS/FAIL (archivo escrito + exit), wiring
del workflow (`workflow_dispatch`, script, `vars.STAGE9_APPROVER_ALLOWLIST`,
artifact 90 d) y `environment: production` comentado en `deploy.yml`.
