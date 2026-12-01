# Tasks

## 1. Schema & Migration

- [x] 1.1 Add `payrollStatus` enum + `paymentStatus`/`paymentDate` + `bonuses`/`imss`/`isr`/`infonavit`/`otherDeductions` columns; verify `prisma validate`
- [x] 1.2 Create migration (backfill existing rows) and apply locally; verify
- [x] 1.3 Regenerate Prisma client; verify

## 2. Backend

- [x] 2.1 Update types (replace phantom status/period with paymentStatus/paymentDate + new monetary fields); verify
- [x] 2.2 Update dao (create/update/getAll) for new fields; verify
- [x] 2.3 Update service (String() normalization); verify
- [x] 2.4 Update Joi payroll.joi.ts: new fields + cross-field refine (deductions === sum of breakdown) returning 400 + payrollStatusSchema for status endpoint; verify
- [x] 2.5 Update controller JSDoc + routes swagger + openapi + schemas-shift-left; verify
- [x] 2.6 Add status-transition endpoint (PATCH /payroll/:id/status) + util at src/utils/lifecycle/payroll.ts with transition map DRAFT→PAID, DRAFT→CANCELLED; verify

## 3. Encryption wiring

- [x] 3.1 Register new monetary fields in ENCRYPTED_FIELDS (both casings) and SENSITIVE_FIELDS; verify

## 4. Frontend

- [x] 4.1 Zod schema: add bonuses/imss/isr/infonavit/otherDeductions/paymentStatus/paymentDate + cross-field refine (deductions === sum breakdown); verify
- [x] 4.2 payrollApi: add updatePayrollStatus mutation + useUpdatePayrollStatusMutation (mirror salesAPI) + tag invalidation; verify
- [x] 4.3 PayrollDialog: mapRowToFormValues + EMPTY_FORM_VALUES + toSubmissionValues + buildPayrollFields for new monetary fields; verify
- [x] 4.4 PayrollDialog: make totalPayment read-only/display-only (server computed); add paymentStatus display; verify
- [x] 4.5 PayrollDatatable: paymentStatus column (StatusBadge) + paymentDate column + monetary columns; verify
- [x] 4.6 fieldLimits.payroll: add bonuses/imss/isr/infonavit/otherDeductions (128); verify
- [x] 4.7 i18n (en.json + es.json): zod.payroll keys (totalPayment, bonuses, imss, isr, infonavit, otherDeductions) + status_draft + payroll status labels; verify
- [x] 4.8 PayrollFiltersForm: optional filter by paymentStatus (or mark out of scope); verify
- [x] 4.9 UI test fixtures + regenerate snapshots (PayrollDatatable.ui.test.jsx); verify

## 5. Tests

- [x] 5.1 Unit tests for service/dao; verify pass
- [x] 5.2 Integration tests; verify pass

## 6. Verification

- [x] 6.1 Run `openspec validate payroll-payment-tracking-and-deductions`; verify no errors
- [x] 6.2 Run full test suite; verify green
