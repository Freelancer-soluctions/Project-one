# Tasks

## 1. reviewer.md — IDENTITY and POSITIVE CONSTRAINTS

- [x] 1.1 Update IDENTITY (Role) to add "code health improving over time" as governing principle and formalize "owns the bar, not the fix"; verify the paragraph mentions both principles
- [x] 1.2 Add governing principle + PR size/chunking rule (200–400 LOC, ask to split) to POSITIVE CONSTRAINTS; verify the rule is present
- [x] 1.3 Add "every line" obligation + qualified-reviewer escalation to POSITIVE CONSTRAINTS; verify present
- [x] 1.4 Add Nit level definition and label convention (`Nit:`/`Optional`/`Consider`/`FYI`/unlabelled=required) + "LGTM with comments" pattern to POSITIVE CONSTRAINTS; verify present
- [x] 1.5 Add re-review rules (delta + verify resolution) to POSITIVE CONSTRAINTS; verify present
- [x] 1.6 Cite Google Engineering Practices as primary standard alongside OWASP in the "Anchor findings" constraint; verify present
- [x] 1.7 Add timeliness/SLA rule (first response ≤1 business day; respond at next break point; reply before author's next working day across time zones) to POSITIVE CONSTRAINTS; verify present

## 2. reviewer.md — New sections

- [x] 2.1 Add "Communication & Tone" section (comments about code not person, explain why, telling vs asking, explanations in code, praise, disagreement escalation ladder, psychological safety & power dynamics); verify section exists with all sub-points
- [x] 2.2 Add "Anti-Patterns" compact table (bikeshedding, rubber-stamping, rewriting author's code, blocking on preference, reviewing without context, oversized PRs, latency, late security review) with antidotes; verify table present
- [x] 2.3 Add "Communication & Tone" and "Anti-Patterns" sections positioned after POSITIVE CONSTRAINTS and before SKILLS, matching the section order of main.md; verify order

## 3. reviewer.md — SKILLS table and specialized domains

- [x] 3.1 Add trigger rows to the Auto-invoke table for specialized domains with real skill ids: a11y → `accessibility-review`, DB/migration → `postgresql-table-design` + `prisma-postgres`, IaC → `iac-security-review` + `cicd-context`, security (deep) → `review-security` + `owasp-security-check` + `code-review-security`; verify rows present with skill ids
- [x] 3.2 Verify all referenced skill ids exist in the installed skill inventory (accessibility-review, iac-security-review, code-review-security, postgresql-table-design, prisma-postgres, cicd-context, review-security, owasp-security-check); verify all present

## 4. reviewer.md — Output format and severity

- [x] 4.1 Standardize category tags in the Findings format (`[correctness] [security:OWASP Axx] [perf] [design] [test] [docs] [style]`); verify template updated
- [x] 4.2 Add `scope` field (`blocking` | `follow-up`) to each finding in the output template; verify present
- [x] 4.3 Add Nit as a 5th severity level in SEVERITY GUIDELINES with definition; verify present
- [x] 4.4 Update Verdict rule to account for Nit (non-blocking, does not change verdict); verify present
- [x] 4.5 Update the Findings suppression rule (reviewer.md, "Medium and low: one line with the count...") to include Nit in the suppressed levels; verify present

## 5. Reviewer skills alignment

- [x] 5.1 Update `review-code` SKILL.md to add Nit severity level, category-tag convention, and `scope` (blocking | follow-up) field; verify changes
- [x] 5.2 Update `review-security` SKILL.md to add Nit severity level, category-tag convention, and `scope` (blocking | follow-up) field; verify changes
- [x] 5.3 Update `review-react` SKILL.md to add Nit severity level, category-tag convention, and `scope` (blocking | follow-up) field; verify changes
- [x] 5.4 Update `review-express` SKILL.md to add Nit severity level, category-tag convention, and `scope` (blocking | follow-up) field; verify changes

## 6. opencode.jsonc validation

- [x] 6.1 Verify reviewer agent permissions include `context7_*`, `webfetch`, `websearch` (allow); confirm no further changes needed; verify by reading the config

## 7. Verification

- [x] 7.1 Run markdownlint + prettier on `reviewer.md` and the four skill files; verify zero errors
- [x] 7.2 Run `openspec validate enhance-reviewer-role`; verify validation passes
- [x] 7.3 Confirm final line count of reviewer.md is within +80 lines of pre-change snapshot (394 lines); target <=474; verify (439 lines, +45)
- [x] 7.4 Delegate spec review to @reviewer with `review-spec`; verify no critical issues (APPROVED, 0 critical/high)
- [x] 7.5 Grep all five files (reviewer.md + 4 skills) for `Nit`, the label set (`Nit:`/`Optional`/`Consider`/`FYI`), and `scope` to prove prompt↔skills lockstep; verify consistent

## 8. Archive

- [x] 8.1 Run `/opsx-archive enhance-reviewer-role` after verification passes; verify change is archived
