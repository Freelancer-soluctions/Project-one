# Proposal

## Why

The reviewer agent prompt (`docs/opencode/prompts/reviewer.md`) is operationally solid (evidence-based review, risk ranking, calibración, OpenSpec mode), but it lacks the **principles of the reviewer role** documented in the deep research at `docs/research/code-reviewer-role.md` (Google Engineering Practices, Sadowski et al., Bacchelli & Bird, SmartBear, OWASP, IEEE 1028). Concretely: no governing "code health" principle, no bar-vs-fix boundary, no non-blocking severity (Nit), no communication/tone guidance, no anti-patterns, no PR size/chunking rule, no "every line" obligation, no qualified-reviewer escalation, no category tags or scope in findings, and no triggers for specialized domains (a11y, DB/migration, IaC). The result is a reviewer that can execute checklists but lacks the judgment framework that distinguishes a good review from a checklist exercise.

This change aligns the reviewer prompt (and the reviewer skills + agent config) with those principles so reviews are consistent, calibrated, and actionable.

## What Changes

### `docs/opencode/prompts/reviewer.md` (primary)

- **IDENTITY**: add "code health improving over time" as governing principle; formalize "owns the bar, not the fix".
- **POSITIVE CONSTRAINTS**: add governing principle, PR size/chunking rule (200–400 LOC, ask to split), "every line" obligation + qualified-reviewer escalation, Nit level + label convention (`Nit:`/`Optional`/`Consider`/`FYI`/unlabelled = required), "LGTM with comments" pattern, re-review rules (delta + verify resolution), timeliness/SLA (first response ≤1 business day).
- **New section "Communication & Tone"**: comments about code not person, explain why, balance telling/asking, explanations in code, positive reinforcement, disagreement/escalation ladder, psychological safety & power dynamics.
- **New section "Anti-Patterns"** (compact list): bikeshedding, rubber-stamping, rewriting author's code, blocking on preference, reviewing without context, oversized PRs, latency, late security review.
- **SKILLS table**: add triggers for specialized domains pointing to real skill ids: a11y → `accessibility-review` (Anthropic, installed), DB/migration → `postgresql-table-design` + `prisma-postgres` (already installed), IaC → `iac-security-review` (OWASP, installed) + `cicd-context` (already installed), security (deep) → `review-security` + `owasp-security-check` + `code-review-security` (OWASP, installed) (triggers only, per design D3/D7).
- **Output format (Findings)**: standardize category tags `[correctness] [security:OWASP Axx] [perf] [design] [test] [docs] [style]` and add `scope` (blocking vs follow-up) to each finding; add Nit as a 5th severity level.
- **SEVERITY GUIDELINES**: add Nit level definition.
- Cite Google Engineering Practices as the primary standard (alongside OWASP).

### Reviewer skills (`review-code`, `review-security`, `review-react`, `review-express`)

- Align severity definitions to include Nit (non-blocking).
- Add category-tag convention and `scope` (blocking vs follow-up) to findings. Specialized-domain triggers live in the prompt SKILLS table (design D3/D7) and reference real installed skill ids.

### `opencode.jsonc`

- Already updated: reviewer agent now has `context7_*`, `webfetch`, `websearch` permissions (allow). No further config changes required by this change; the change documents/validates that permission set.

### `docs/research/code-reviewer-role.md`

- Already persisted (reference). No changes; consumed as the source of truth for this change.

## Capabilities

### New Capabilities

- (none)

### Modified Capabilities

- (none — this is a docs/prompts/skills/config change; no spec-level behavior changes)

This change sets `skip_specs: true` in `.openspec.yaml`.

## Impact

- **Affected files**: `docs/opencode/prompts/reviewer.md`, `review-code`/`review-security`/`review-react`/`review-express` SKILL.md files, `opencode.jsonc` (already applied), `docs/research/code-reviewer-role.md` (reference, unchanged).
- **No runtime/API/DB changes**: purely documentation, prompt, skill, and config.
- **No breaking changes.**
- **Dependencies**: none external. Depends on the persisted research report `docs/research/code-reviewer-role.md`.
- **Risk**: low. Main risk is over-lengthening the prompt beyond the tool-output budget; mitigated by keeping additions compact and delegating checklists to skills (existing policy).

## Non-goals

- No changes to reviewer's output-contracts (disabled by prior decision; stays disabled).
- No changes to other agent prompts (main, researcher, project-manager) — only reviewer.
- No new metrics/observability for review quality (manager-level concern, out of scope).
- No AI-reviewer tooling integration (GitHub Copilot review, CodeRabbit, etc.).
- No changes to branch protection, CI gates, or Trello workflows.

## Riesgos

- **Prompt bloat**: additions could exceed practical context budget. Mitigation: keep each addition compact; delegate checklists to skills; measure final line count.
- **Inconsistency with skills**: if skills aren't updated in lockstep, severity labels (Nit) diverge between prompt and skills. Mitigation: update skills in the same change.
- **Over-prescription**: tone/anti-pattern sections could be read as rigid rules rather than guidance. Mitigation: phrase as principles ("favor", "prefer"), not mandates, except where safety is involved.

## Dependencias

- `docs/research/code-reviewer-role.md` (source of truth for the role principles).
- Existing reviewer skills under `.opencode/skills/` (`review-code`, `review-security`, `review-react`, `review-express`).
- `opencode.jsonc` (reviewer agent permissions — context7/web already granted).
