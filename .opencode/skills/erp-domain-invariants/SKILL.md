---
name: erp-domain-invariants
description: >
  Domain invariants for Project One ERP: business rules for inventory/stock, sales/purchases,
  HR (vacations, permits, payroll, attendance), collaboration (news, notes, events), expenses,
  auth, RBAC, soft delete, and audit. Load when reviewing code that touches money, stock,
  orders, invoices, accounting, roles, permissions, or audit trails. Extracted from
  docs/application-context.md §8 and module docs.
license: MIT
metadata:
  author: project-one
  version: '1.0'
---

# ERP Domain Invariants — Conditional Checklist

Load this in addition to `review-code` when the review touches business-critical logic.
It deepens only the domain-invariant dimension; the base checklist still applies.

## Load triggers

Load when any of these is true for the changed files:

- Money or amounts (prices, totals, discounts, payroll amounts, expense amounts).
- Stock or inventory (quantities, movements, alerts, batches, warehouses).
- Orders (client orders, provider orders, purchase records).
- Invoices or billing (note: invoice module does NOT exist — flag if someone claims it does).
- Accounting or financial calculations.
- Roles, permissions, or RBAC (role codes C01/C02/C03, permission codes, userPermits).
- Audit trail or audit logging.
- Vacations, work permits, attendance, payroll.
- News lifecycle, notes/Kanban, events.

**When uncertain on any of the above, load it.** Missing a domain invariant costs more than the extra tokens.

## Invariants by domain

### Inventory & Stock

- **Stock valuation is `quantity × price`** — there is NO FIFO/LIFO/weighted average valuation despite README claims. Flag any code that assumes otherwise.
- **Multi-warehouse**: stock is tracked per warehouse. Transfers between warehouses must update both.
- **Batches with expiration**: lot tracking with expiry dates. Alert on low stock and expired lots.
- **Movement types**: entry, exit, transfer, adjustment. Each must update stock atomically.
- **Auto-update on sales/purchases**: stock must auto-adjust when sales or purchase orders are created/modified.
- **Soft delete**: deleted inventory items are logically deleted, not physically removed.

### Sales & Purchases

- **Client orders** and **provider orders** are separate domains with separate flows.
- **Registered purchases** track what was bought from providers.
- **No invoice module exists** — if code references "invoice" or "facturación", flag it as out of scope (see AGENTS.md no-goals).
- **No multi-currency** — single currency only. Flag any multi-currency logic.
- **No multi-tenant** — single company. Flag any tenant isolation logic.

### HR (Human Resources)

- **Employees** have encrypted sensitive fields (AES-GCM). Never log plaintext; expose decrypted fields only through authenticated, permission-gated endpoints.
- **Payroll** amounts are encrypted. Never log plaintext; expose decrypted amounts only through authenticated, permission-gated endpoints.
- **Vacations**: states are PENDING → APPROVED → REJECTED. Approval flow must be enforced. Flag state transitions that skip approval.
- **Work permits**: licenses, illness, maternity, personal affairs — independent domain from RBAC. Do not conflate with role permissions.
- **Attendance/hours**: tracked per employee. Flag negative hours or impossible values.
- **Performance evaluations**: separate module with its own lifecycle.

### Collaboration

- **News**: lifecycle ACTIVE → PENDING → CLOSED. Flag transitions that skip states.
- **Notes**: Kanban with columns, hashtags, mentions, favorites. Flag data loss on column moves.
- **Events**: types and dates, attendees and registration. Flag double-registration or missing capacity checks.

### Expenses

- **Categorized** with native Prisma enum. Flag hardcoded category strings.
- **Amounts** must be non-negative. Flag negative expense amounts.

### Auth & Security

- **Password strength**: enforced on creation/change.
- **JWT + refresh token rotation**: refresh tokens rotate on use. Flag reuse of old refresh tokens (should detect and revoke).
- **CSRF**: protected endpoints must have CSRF tokens.
- **RBAC**: ADMIN (C01) bypasses all permission checks. USER (C02) and MANAGER (C03) are permission-gated.
- **Fail-closed**: no permission → 403. Never default to allow.
- **Per-user permissions**: `userPermits` table. No role→permission inheritance (`rolePermits` is commented out). Flag code that assumes role-based inheritance.
- **82 active permission codes** (90 seeded in DB). New permission codes must be added to seed and enums.
- **Sensitive data**: employee and payroll fields encrypted with AES-GCM. Never log decrypted values.

### Soft Delete & Audit

- **Soft delete**: several modules use logical deletion (`deletedAt` or similar). Flag hard deletes on soft-deletable entities.
- **Audit logging**: claimed in README but verify in code. Flag sensitive operations without audit trail.
- **Audit fields**: `createdBy`/`updatedBy` on several models. Verify they are populated.

## Severity mapping

| Severity | Use for                                                           | Blocking?                    |
| -------- | ----------------------------------------------------------------- | ---------------------------- |
| CRITICAL | Security vulnerabilities, data loss risks, crashes                | Yes                          |
| HIGH     | Bugs, performance issues, missing error handling                  | Yes                          |
| MEDIUM   | Code quality, maintainability, minor bugs                         | Yes (by default, negotiable) |
| LOW      | Style preferences, micro-optimizations                            | No (`Optional`)              |
| NIT      | Style/preference not mandated by the style guide; typo in comment | No                           |

## Finding format

Each finding MUST include:

- **Category tag**: `[correctness]` `[security:OWASP Axx]` `[perf]` `[design]` `[test]` `[docs]` `[style]` `[domain:invariant]`
- **Scope**: `blocking` (must fix before merge) or `follow-up` (can be a separate issue)
- **Anchor**: `file:line` (or diff anchor) — never "in the auth module"
- **Why it matters**: concrete failure scenario or principle (cite the rule: style guide §, OWASP category, ADR #, or invariant name)
- **Suggested direction** (not a mandated rewrite): "consider X because Y"
