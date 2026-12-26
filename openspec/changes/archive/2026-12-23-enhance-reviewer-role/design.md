# Design

## Context

The reviewer agent (`docs/opencode/prompts/reviewer.md`) is the subagent invoked for code and spec reviews. It already has strong operational rules (evidence-based, risk-ranked, calibrated, OpenSpec-aware). The change adds the **principle layer** and **output enrichment** defined in `docs/research/code-reviewer-role.md`, without duplicating the checklists that live in the review skills (`review-code`, `review-security`, etc.). See `proposal.md` for motivation and scope.

## Goals / Non-Goals

**Goals:**

- Align `reviewer.md` with the code-review principles from the research report (code health, bar-vs-fix, tone, anti-patterns, PR size, every line, qualified reviewer, Nit, category tags, scope, specialized domains).
- Align the four reviewer skills (`review-code`, `review-security`, `review-react`, `review-express`) on severity (add Nit) and finding format (category tag + scope).
- Validate that `opencode.jsonc` reviewer permissions already include `context7_*`/`webfetch`/`websearch` (already applied; no further change).
- Keep the prompt compact and delegate checklists to skills (existing policy preserved).

**Non-Goals:**

- No output-contracts re-enablement (stays disabled).
- No changes to other agent prompts.
- No new skills created (specialized domains reuse triggers pointing to existing skills).
- No metrics/observability for review quality.

## Decisions

### D1 — Where to put role principles: POSITIVE CONSTRAINTS + dedicated sections

- **Decision**: Add governing principle + operational rules to POSITIVE CONSTRAINTS; add two new compact sections ("Communication & Tone", "Anti-Patterns") rather than a single monolithic "Role" section.
- **Rationale**: Mirrors the structure already used in `main.md`/`researcher.md`/`project-manager.md` (IDENTITY → POSITIVE CONSTRAINTS → SKILLS → mode sections). Keeps principles scannable and avoids duplicating skill checklists.
- **Alternative**: A single "Role Principles" section. Rejected: less scannable, harder to maintain.

### D2 — Nit as a 5th severity level (not redefining LOW)

- **Decision**: Keep CRITICAL/HIGH/MEDIUM/LOW and add Nit (non-blocking) as a fifth level. Label convention: `Nit:` prefix for minor/style items; `Optional`/`Consider` for suggestions; `FYI` for informational; unlabelled = required.
- **Rationale**: Matches Google's standard ("Don't block CLs based only on personal style preferences") and the research report. LOW remains for minor improvements that are still worth flagging as findings; Nit is for non-blocking nitpicks.
- **Alternative**: Collapse Nit into LOW. Rejected: loses the blocking/non-blocking distinction that drives the verdict.

### D3 — Specialized domains as skill triggers, not inline checks

- **Decision**: Add rows to the reviewer's "Auto-invoke" skill table for specialized domains, pointing to real installed skill ids: a11y → `accessibility-review` (Anthropic), DB/migration → `postgresql-table-design` + `prisma-postgres` (already installed), IaC → `iac-security-review` (OWASP) + `cicd-context` (already installed), security (deep) → `review-security` + `owasp-security-check` + `code-review-security` (OWASP). All already installed; no placeholder ids.
- **Rationale**: Consistent with the existing pattern (review-security, review-react, review-express, erp-domain-invariants). Keeps the prompt modular and lets skills carry the detailed checklists.
- **Alternative**: Inline checks in POSITIVE CONSTRAINTS. Rejected: bloats the prompt and duplicates skill content.

### D4 — Finding format enrichment (category tag + scope)

- **Decision**: Findings use a category tag from the fixed set `[correctness] [security:OWASP Axx] [perf] [design] [test] [docs] [style]` and a `scope` field (`blocking` | `follow-up`). Output template updated accordingly. Nit findings are emitted only when explicitly requested (consistent with existing medium/low suppression rule).
- **Rationale**: Makes findings machine-filterable and triageable; aligns with the research report's evidence requirements.

### D5 — Communication & Tone as a compact section (not a skill)

- **Decision**: Add a short "Communication & Tone" section directly in the prompt (comments about code not person, explain why, telling vs asking, explanations in code, praise, disagreement escalation, psychological safety). Not a skill, because it governs how the reviewer writes, not what it checks.
- **Rationale**: Tone is a cross-cutting behavioral rule, not a domain checklist. Keeping it in the prompt ensures it applies to every review.

### D6 — Anti-patterns as a compact table

- **Decision**: Add a compact anti-pattern table (bikeshedding, rubber-stamping, rewriting author's code, blocking on preference, reviewing without context, oversized PRs, latency, late security review) with antidote.
- **Rationale**: Negative examples sharpen judgment; compact form avoids bloat.

### D7 — No new skills created in this change (installed externally)

- **Decision**: Specialized-domain triggers reference already-installed skill ids: `accessibility-review`, `iac-security-review`, `code-review-security` (installed via skills.sh), plus existing `postgresql-table-design`, `prisma-postgres`, `cicd-context`, `review-security`, `owasp-security-check`. No placeholder ids; all triggers resolve. Skill creation is not needed.
- **Rationale**: Keeps the change scoped to prompt/skill alignment. Skills were searched and installed from the skills index before referencing them.

## Risks / Trade-offs

- [Prompt bloat] → Mitigated by compact additions and skill delegation; target ≤ +80 lines net in reviewer.md.
- [Severity drift between prompt and skills] → Mitigated by updating both in the same change (tasks.md orders prompt first, then skills).
- [Over-prescription of tone] → Phrased as principles ("favor", "prefer"), mandates only for safety.
- [Trigger rows pointing to non-existent skills] → Resolved: all trigger skill ids now reference installed skills (accessibility-review, iac-security-review, code-review-security, postgresql-table-design, prisma-postgres, cicd-context, review-security, owasp-security-check). Verified present.

## Migration Plan

**Commit hygiene**: this change must be committed atomically and separately from the pending working-tree edits to `reviewer.md` and `opencode.jsonc` (from a prior partial enhancement). Land those edits first, or commit this change on a clean tree.

1. Update `reviewer.md` (IDENTITY, POSITIVE CONSTRAINTS, SKILLS table, output format, severity guidelines, new sections).
2. Update the four reviewer skills for severity + finding format alignment.
3. Validate `opencode.jsonc` reviewer permissions (already applied).
4. Run markdownlint + prettier on changed files.
5. Spec review (Phase 3) via @reviewer with `review-spec`.
6. Archive after verification.

Rollback: revert the single commit; no runtime impact (docs/prompts/skills only).

## Open Questions

- (none) — all scope decisions resolved during the analysis phase (scope: reviewer.md + skills + opencode.jsonc; domains as triggers; Nit as 5th level).
