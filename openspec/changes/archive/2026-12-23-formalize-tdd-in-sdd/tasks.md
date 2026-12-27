# Tasks

## 1. Core Prompt & Workflow Skills

- [x] 1.1 Update `docs/opencode/prompts/main.md` — add SDD↔TDD integration note in `## IMPLEMENTATION` section (main.md:156) (tests derive from spec scenarios, RED obligatorio, evidencia por batch) and verify markdownlint passes
- [x] 1.2 Update `.opencode/skills/sdd-workflow/SKILL.md` — Phase 2: each scenario declares `Test:` type with pos/neg pair; Phase 4: RED-GREEN-REFACTOR per task with RED evidence in batch report
- [x] 1.3 Update `.opencode/skills/implementation-protocol/SKILL.md` — add RED step to batch protocol: write failing test derived from scenario → verify failure reason → implement → refactor with tests locked

## 2. Review Skills

- [x] 2.1 Update `.opencode/skills/review-spec/SKILL.md` — add verification: each scenario declares `Test:` type, has pos/neg pair, type coherent with risk; add as blocking feasibility flag
- [x] 2.2 Update `.opencode/skills/review-code/SKILL.md` — Section 5 (Testing): verify 1:1 scenario↔test traceability, not just "are tests present"

## 3. Domain & Testing Skills

- [x] 3.1 Update `.agents/skills/test-driven-development/SKILL.md` — add SDD integration section: in SDD mode, tests derive from spec scenarios (WHEN/THEN + Test: type)
- [x] 3.2 Update `.opencode/skills/erp-domain-invariants/SKILL.md` — add "Testing invariants" section: domain pure → unit; transaction/atomicity → narrow integration (Testcontainers); concurrency → integration with concurrent calls; contract → Pact

## 4. RE Templates

- [x] 4.1 Update `docs/requirements-engineering/user-story-bdd/TEMPLATE.md` — add `Test:` field to Gherkin scenarios
- [x] 4.2 Update `docs/requirements-engineering/business-rules/TEMPLATE.md` — add test type to RN-xxx rules

## 5. Verification

- [x] 5.1 Run markdownlint + prettier on all modified files — verify 0 errors (all 9 project-owned files: 0 errors; test-driven-development SKILL.md also 0 errors after fixing fence/indent regression from this change)
- [x] 5.2 Verify AGENTS.md auto-invoke tables are consistent (AGENTS.md is not edited by this change; verify-only) — no new skills added, existing references sufficient
- [x] 5.3 Run `openspec validate formalize-tdd-in-sdd` — verify change passes validation ✅
- [x] 5.4 Grep each modified file for its new section heading to confirm content landed — all 9 files verified ✅
