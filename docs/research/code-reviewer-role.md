# The Code Reviewer Role: A Comprehensive Report

_Research synthesis from industry standards, peer-reviewed studies, and official engineering guides (Google, Microsoft, IEEE, OWASP, SmartBear, Linux/Rust/Chromium governance)._

---

## 1. Definition and Scope

**Definition.** Google's _Engineering Practices_ guide defines it precisely: _"A code review is a process where someone other than the author(s) of a piece of code examines that code"_ ([google.github.io/eng-practices/review](https://google.github.io/eng-practices/review/)). The purpose is stated as a single governing principle: _"the primary purpose of code review is to make sure that the overall code health of [the] code base is improving over time"_ ([Standard of Code Review](https://google.github.io/eng-practices/review/reviewer/standard.html)).

**Taxonomy of review types (IEEE 1028-2008).** The IEEE standard for _Software Reviews and Audits_ defines five distinct activities ([IEEE 1028-2008](https://standards.ieee.org/standard/1028-2008.html)):

| Type              | Leader            | Purpose                                  | Formality                                   |
| ----------------- | ----------------- | ---------------------------------------- | ------------------------------------------- |
| Management review | Manager           | Status, strategic decisions              | High                                        |
| Technical review  | Trained lead      | Evaluate technical content against specs | High (multi-reviewer)                       |
| Inspection        | Trained moderator | Find defects (Fagan method, IBM 1976)    | Highest: roles, checklists, data collection |
| Walk-through      | Author/programmer | Education; participants ask questions    | Low, author-led                             |
| Audit             | Independent       | Compliance assessment                    | High                                        |

**Peer review vs. modern PR review.** Sadowski et al. (_Modern Code Review: A Case Study at Google_, ICSE-SEIP 2018, [ACM](https://dl.acm.org/doi/10.1145/3183519.3183525)) characterize "modern code review" (MCR) as **(1) informal** (vs. Fagan-style), **(2) tool-based**, **(3) asynchronous**, and **(4) focused on reviewing code changes** (diffs, not whole artifacts). This is what happens in GitHub/GitLab pull requests today and is the default interpretation of the role. Formal inspections remain reserved for safety-critical, medical, and avionics contexts (IEC 62304, DO-178C).

**Role boundaries.**

| Role           | Owns                                                                                                                                                                                                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Author**     | Correctness of the change, tests, responding to every comment, splitting large changes, preparing a reviewable CL                                                                                                                                                                                                         |
| **Reviewer**   | The _decision_ to approve; ensuring the change improves code health; flagging defects, risks, design problems; timely response; mentoring via comments                                                                                                                                                                    |
| **Approver**   | The formal gate — in GitHub branch protection, the required number of approvals ([GitHub: about pull request reviews](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/reviewing-changes-in-pull-requests/about-pull-request-reviews)); often equals reviewer but is a distinct permission state |
| **Maintainer** | Merge rights, branch protection, release decisions, resolving escalated disagreements                                                                                                                                                                                                                                     |
| **Architect**  | Cross-cutting design, system boundaries, ADRs — consulted on reviews that alter architectural invariants                                                                                                                                                                                                                  |

Google draws the line explicitly: _"In general it is the developer's responsibility to fix a CL, not the reviewer's. You are not required to do detailed design of a solution or write code for the developer"_ ([How to write code review comments](https://google.github.io/eng-practices/review/reviewer/comments.html)). The reviewer **owns the bar, not the fix**.

---

## 2. Core Functions and Obligations

Google's canonical checklist ("What to look for in a code review", [Google: What to look for in a code review](https://google.github.io/eng-practices/review/reviewer/looking-for.html)) organizes obligations into:

1. **Design** — _"The most important thing to cover in a review is the overall design of the CL."_ Does the change belong in this codebase or a library? Does it integrate well?
2. **Functionality** — Does it do what the author intended, and is that good for users? Reviewers must specifically hunt **edge cases, concurrency problems (deadlocks/race conditions are "very hard to detect by just running the code")**, and think like a user for UI changes.
3. **Complexity** — _"Too complex" usually means "can't be understood quickly by code readers."_ Flag **over-engineering** especially: _"Encourage developers to solve the problem they know needs to be solved now, not the problem the developer speculates might need to be solved in the future."_
4. **Tests** — Must be _correct, sensible, and useful_: _"Will the tests actually fail when the code is broken?"_ Tests ship in the same CL as production code; _"tests are also code that has to be maintained."_
5. **Naming** — long enough to communicate fully, short enough to read.
6. **Comments** — explain **why**, not what; _"If the code isn't clear enough to explain itself, then the code should be made simpler."_
7. **Style** — the style guide is _"the absolute authority"_; anything not in it is personal preference and must be prefixed `Nit:`.
8. **Consistency** — follow local conventions; file TODOs for pre-existing inconsistencies.
9. **Documentation** — if the CL changes how users build/test/use/release, docs must change with it.
10. **Every line** — _"look at every line of code that you have been assigned to review... you should at least be sure that you understand what all the code is doing."_ If you can't understand it, ask for clarification — you're helping future readers too. If not qualified (privacy, security, concurrency, accessibility, i18n), ensure a qualified reviewer is on the CL.
11. **Context / code health** — _"Don't accept CLs that degrade the code health of the system."_ Systems rot through individually small, seemingly harmless changes.
12. **Good things** — praise explicitly; _"it's sometimes even more valuable, in terms of mentoring, to tell a developer what they did right."_

**Additional obligations by domain:**

- **Security.** The [OWASP Code Review Guide v2](https://owasp.org/www-project-code-review-guide/assets/OWASP_Code_Review_Guide_v2.pdf) frames review as **taint analysis by hand**: for every _entry point_ (user input, file upload, deserialization, API param), verify the data flow to a _sink_ is guarded — SQL/NoSQL injection (parameterization/ORM), command injection, XSS (context-aware output encoding), path traversal, SSRF, XXE, insecure deserialization, CSRF. Verify authentication/session handling and, per the [OWASP Secure Code Review Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Secure_Code_Review_Cheat_Sheet.html): authorization enforced **after** authentication, centralized access-control decisions, no horizontal/vertical privilege escalation, and least-privilege DB accounts. Also scan for **secrets** (API keys, tokens, .env committed) and unsafe crypto (MD5/SHA1 for passwords, static IVs, `Math.random()` for tokens). Anchor to [OWASP Top 10](https://owasp.org/www-project-top-ten/).
- **Performance/scalability** — N+1 queries, missing indexes on new query paths, unbounded queries/pagination, O(n²) inside loops, memory leaks in hot paths, missing caching invalidation, unbounded concurrency. The reviewer validates _complexity_, not micro-optimizations: challenge premature optimization as much as missed bottlenecks.
- **Backward compatibility & migration safety** — schema changes must follow **expand/contract (parallel change)** ([Martin Fowler, Parallel Change](https://martinfowler.com/bliki/ParallelChange.html)): additive first, migrate data, then contract. Never ship a migration and the code that drops the old column in one release; check rollback paths, default values for NOT NULL columns on large tables (Postgres lock implications), and API versioning/deprecation of fields.
- **Documentation & comments** — docstrings/API docs for changed public interfaces; changelog entries for user-facing changes.

---

## 3. Review Process and Mechanics

**Workflow.** Author prepares CL → self-review → assigns reviewers → reviewers comment/approve (GitHub: _Comment_, _Approve_, _Request changes_) → author addresses feedback (should reply to **every** comment) → re-review → approval + green status checks → merge. Google's author guide requires CLs be **small and self-contained**; the reviewer's standard response to an oversized CL is to _"ask the developer to split the CL into several smaller CLs"_ ([Speed of Code Reviews](https://google.github.io/eng-practices/review/reviewer/speed.html)).

**Size limits and chunking.** SmartBear's _Best Practices for Peer Code Review_ (summarizing a Cisco team study) reports developers should review **200–400 LOC at a time**; beyond ~400 lines defect detection collapses ([SmartBear](https://smartbear.com/learn/code-review/best-practices-for-peer-code-review/)). At Google, the median reviewed change is **24 lines** across ~9M changes from 25k+ developers (Sadowski et al. 2018).

**Turnaround / SLAs.** Google: _"One business day is the maximum time it should take to respond to a code review request"_ — with multiple rounds ideally within a single day; **fast individual responses matter more than fast total cycle time**; don't interrupt a focused coding task to review, but respond at the next break point; across time zones, reply before the author's next working day. Chromium's guidance: _"provide some kind of actionable response within 24 hours of receipt (not counting weekends and holidays)"_ (quoted in [B. et al., arXiv:2203.05048](https://arxiv.org/html/2203.05048v1)). Research confirms speed matters: waiting increases anxiety and context-switching cost, and slow reviews pressure teams into merging worse code ([EMSE 2023, "Does code review speed matter?"](https://link.springer.com/article/10.1007/s10664-023-10401-z)).

**Reviewer assignment strategies.**

- **CODEOWNERS** — file-path → owner/team mapping; GitHub uses it for required review requests ([docs](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-codeowners)).
- **Expertise-based** — recommended by research on reviewer recommendation (file-history + text similarity, e.g. Zanjani et al., _IEEE TSE_ 2016, "Automatically recommending peer reviewers in modern code review").
- **Round-robin / load-balanced** — spreads load, builds bus-factor; pair with a domain expert for unfamiliar areas.
- **Google practice**: pick reviewers who respond fast and know the area; Sadowski et al.'s CP4: **"Two reviewers find an optimal number of defects"** (beyond two, diminishing returns — most changes get one reviewer, ~14% get multiple).

**Blocking vs non-blocking; severity labels.** Google mandates explicit labels so _"authors may [not] interpret all comments as mandatory"_: `Nit:` (minor, non-blocking), `Optional`/`Consider`, `FYI`, and unlabelled comments treated as **required**. The **"LGTM with comments"** pattern approves while leaving non-blocking follow-ups, when the author will clearly address them or they're trivial (sort imports, nearby typo). Principle: _"Don't block CLs from being submitted based only on personal style preferences."_

**Re-review.** Respond to updates quickly (a day's latency per round kills velocity); re-review the _delta_ plus enough surrounding context; confirm each previously blocking comment was actually resolved (rubber-stamp re-reviews are a failure mode).

**Merge criteria (typical):** required approvals from CODEOWNERS + ≥1 approval, all required status checks green (lint, typecheck, tests, SAST, coverage), no unresolved _Request changes_, branch up-to-date, conventional-commit/DCO gates, signed commits where required.

---

## 4. Communication and Human Factors

Google's comments guide is the most-cited source here:

- **Comments about code, never the person.** _"Bad: 'Why did **you** use threads here when there's obviously no benefit…' Good: 'The concurrency model here is adding complexity to the system without any actual performance benefit…'"_
- **Explain why.** Tie the comment to intent, a best practice, or code health.
- **Balance telling and asking.** _"Pointing out problems and letting the developer make a decision often helps the developer learn... sometimes direct instructions, suggestions, or even code are more helpful."_ Direct code in comments is appropriate only for small, unambiguous fixes; don't hand over a rewrite.
- **Explanations belong in the code.** _"Explanations written only in the code review tool are not helpful to future code readers"_ — a request to explain should usually result in **clearer code**, not a paragraph in the tool.
- **Positive reinforcement.** Explicitly praise; it's a mentoring tool.

**Handling disagreement.** Google's escalation ladder ([Standard](https://google.github.io/eng-practices/review/reviewer/standard.html)): (1) seek consensus grounded in _"technical facts and data overrule opinions and personal preferences"_; (2) move to a face-to-face/video call **and record the outcome as a comment**; (3) escalate to tech lead / codeowner / eng manager. _"Don't let a CL sit around because the author and the reviewer can't come to an agreement."_ The [reviewer pushback guide](https://google.github.io/eng-practices/review/reviewer/pushback.html) obliges reviewers to be receptive when authors push back with evidence.

**Psychological safety, inclusivity, power dynamics.** Review must feel safe enough for juniors to say "I don't understand" and for reviewers to challenge seniors — a function of Amy Edmondson's psychological-safety research (Google's Project Aristotle found it the top factor in effective teams, [re:Work](https://rework.withgoogle.com/blog/five-keys-to-a-successful-team/)). Concretely: avoid jargon gatekeeping; never treat questions as incompetence; when a junior reviews a senior, ground objections in the standard (style guide, OWASP, design principles) rather than authority; when a senior reviews a junior, prefer teaching comments and mark educational ones `Nit:` so they don't block. Chromium's [cr-respect](https://chromium.googlesource.com/chromium/src/+/master/docs/cr_respect.md) document codifies respectful review culture for one of the world's largest codebases.

---

## 5. Anti-Patterns (What NOT to Do)

| Anti-pattern                                                                                                            | Why it's harmful                                                                                                                                                                          | Antidote                                                          |
| ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| **Bikeshedding** (Parkinson's _law of triviality_ — debating the bicycle shed while the reactor design goes unexamined) | Consumes review budget on whitespace/naming; drowns real issues                                                                                                                           | `Nit:` label; style guide is authority; cap style comments        |
| **Rubber-stamping** ("LGTM" without reading)                                                                            | Google: _"reviewers spend enough time on review that they are certain their LGTM means 'this code meets our standards'"_ — fake approvals destroy the gate and inflate defect escape rate | Time-box but read every line; decline if context is missing       |
| **Rewriting the author's code in comments**                                                                             | Demoralizes, displaces author ownership; reviewer's version may be worse (less context)                                                                                                   | Describe the problem + constraints; let the author design the fix |
| **Blocking on personal preference**                                                                                     | Explicitly prohibited by Google when the style guide doesn't mandate it                                                                                                                   | Label preferences `Optional`                                      |
| **Reviewing without context**                                                                                           | Approving/rejecting on a fragment of the diff                                                                                                                                             | Open the whole file, check callers, run the code for UI changes   |
| **Reviewing oversized PRs**                                                                                             | Defect yield per line collapses >400 LOC                                                                                                                                                  | Ask for a split; review design first as a stopgap                 |
| **Latency / queueing**                                                                                                  | Slow review is the #1 complaint; _"most complaints about the code review process are actually resolved by making the process faster"_                                                     | 1-business-day response rule                                      |
| **Late-stage (only at PR) security review**                                                                             | OWASP: secure review belongs throughout the shift-left SDLC                                                                                                                               | Add SAST pre-repair; security reviewer on sensitive paths         |
| **Author ignoring feedback / reviewer ghosting**                                                                        | Cycle-time blowup                                                                                                                                                                         | Author replies to every comment; reviewer responds within a day   |
| **Review-by-CLI-diff-only without running tests**                                                                       | Misses behavioral breakage                                                                                                                                                                | Require green CI; run locally for risky changes                   |

---

## 6. Tools and Automation

**Division of labor:** machines do _mechanical_ checks; humans do _judgment_ checks.

| Automated (blocking status checks)                                                                   | Human-only (reviewer judgment)                            |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Lint / format (ESLint, Prettier, golangci-lint)                                                      | Design fit, architecture conformance                      |
| Typecheck (tsc, mypy)                                                                                | Intent vs. implementation, edge-case reasoning            |
| Unit/integration tests + coverage gates (Vitest, Jest)                                               | Are the _right_ things tested? Test meaningfulness        |
| SAST (CodeQL, Semgrep, Bandit), secret scanning (gitleaks), dependency audit (npm audit, Dependabot) | Taint-flow reasoning across trust boundaries, authz logic |
| Build, type, license, conventional-commit, DCO checks                                                | Product/user empathy, naming, readability, mentoring      |

SAST catches _patterns_; it cannot prove authorization logic is correct — OWASP's guide exists precisely because static tools drown in false positives on taint problems ([OWASP Code Review Guide v2](https://owasp.org/www-project-code-review-guide/assets/OWASP_Code_Review_Guide_v2.pdf)).

**AI-assisted review.** GitHub Copilot code review, CodeRabbit, Qodo, Greptile, and similar LLM-based reviewers post automated PR comments. A 2024–2025 empirical study, _Automated Code Review In Practice_ ([arXiv:2412.18531](https://arxiv.org/abs/2412.18531)), finds they accelerate first feedback but introduce **noise, hallucinated issues, and stylistic nitpick flooding**, requiring tuning of instructions/ignore rules; a 2026 ESEM study of AI-to-AI reviews ([LIPIcs ESEM 2026](https://drops.dagstuhl.de/storage/00lipics/lipics-vol394-esem2026/LIPIcs.ESEM.2026.75/LIPIcs.ESEM.2026.75.pdf)) shows reviewer bots produce high comment volumes with heavy refactor-suggestion bias. **Limits to state explicitly:** AI reviewers lack full repo/infra/user context, cannot own an approval decision, may leak code to third-party APIs (data-governance risk — check whether the tool processes code with your provider's no-training guarantees), and their confidence is uncorrelated with correctness. Treat them as _pre-review triage_, never as the required approval.

**Bots & required checks:** review-assignment bots, stale-PR bots, coverage bots; branch protection makes specific checks _required_, so automation gates the merge while humans gate the design.

---

## 7. Metrics and Effectiveness

**Commonly tracked:**

- **Review coverage** — % of merged PRs that received ≥1 human review (target: 100%).
- **Defect escape rate** — defects found in production with an identified root-cause PR ÷ PRs merged (trailing 90-day window to smooth noise). The most outcome-aligned metric ([Codemouse framework](https://codemouse.ai/blog/code-review-metrics-that-matter)).
- **Time to first response / review cycle time** — the operational SLA metric; median < 1 business day.
- **Round-trip cycles** — PRs needing >3 review rounds signal author education or oversized PRs.
- **Comment density & classification** — Bacchelli & Bird found **"defect" comments were only the 4th most frequent category (14%)** at Microsoft, with knowledge-transfer/minor/evolution comments dominating — evidence that review outcomes are broader than bug-finding ([ICSE 2013, PDF](https://sback.it/publications/icse2013.pdf)).
- **Rubber-stamp rate** — approvals within seconds of PR open or after viewing <50% of the diff.
- **Post-merge rework / rollback rate** tied to reviewed changes.

**Quality ≠ quantity.** Sadowski et al.'s CP5: _"Review has changed from a defect-finding activity to a group problem solving activity"_ — so counting comments rewards noise. Prefer sampling: periodically audit merged PRs against a checklist (defects that _should_ have been caught), plus author surveys.

**Goodhart's law** — _"when a measure becomes a target, it ceases to be a good measure."_ Known gaming: comment-count inflation, coverage-padding tests with trivial assertions, splitting PRs into incoherent fragments to hit size targets, approving fast to improve cycle time. **Mitigations:** never tie individual compensation to a single review metric; pair metrics (speed _and_ escape rate _and_ rubber-stamp rate); use metrics as conversation starters, not scores; measure outcomes (escapes, rework) over activity (comments, approvals).

---

## 8. Specialized Review Domains

- **Security (deep).** Dedicated pass beyond the standard review: threat-model delta (STRIDE per new entry point), OWASP Top 10 taint paths, authn/authz/IDOR, secrets, supply chain (lockfile changes, new dependencies), crypto misuse. Evidence: file:line of the taint path, OWASP category, exploit scenario. Often required as a separate CODEOWNERS approval on `auth/`, `payments/`, `crypto/` paths.
- **Performance.** Profile-driven where possible: query plans for new SQL, complexity of new hot-path code, benchmark deltas for perf-critical changes; flag unbounded work, chattiness, and cache stampede risks. Require data, not vibes ("technical facts and data overrule opinions").
- **Architecture/design.** Cross-cutting review _before_ implementation (ADR/RFC stage): module boundaries, dependency direction, data ownership, idempotency/consistency model, failure modes. The reviewer checks conformance to the spec/ADR, not re-litigates it post-hoc.
- **Accessibility.** WCAG 2.2 conformance ([W3C](https://www.w3.org/TR/WCAG22/)): semantic landmarks, keyboard operability, focus management in dialogs, ARIA correctness, contrast, labels/error association; automate with axe-core, verify manually with screen reader/keyboard for interactive components.
- **Database/schema/migration.** Expand/contract ordering; lock duration on large tables; reversible migrations; indexes matching new query patterns; no destructive ops in the deploy that ships dependent code; data backfill scripts reviewed for batching/rate limits; seed/PII handling.
- **Infrastructure/IaC.** Terraform plan review as the diff of record: least-privilege IAM, no public exposure, encryption at rest/in transit, state-backend changes, drift between code and config. Tools: Checkov/tfsec/Trivy (SAST for IaC), OPA/Sentinel policy-as-code; require plan output as PR evidence.
- **Documentation.** Accuracy, completeness for changed interfaces, versioned examples that actually run, deprecation notes; docs reviewed by someone who didn't write them (fresh-eyes test).

---

## 9. Standards and References (Authoritative Sources)

1. **Google Engineering Practices — Code Review Developer Guide** — the most influential practitioner standard: [index](https://google.github.io/eng-practices/review/), [standard](https://google.github.io/eng-practices/review/reviewer/standard.html), [what to look for](https://google.github.io/eng-practices/review/reviewer/looking-for.html), [writing comments](https://google.github.io/eng-practices/review/reviewer/comments.html), [speed](https://google.github.io/eng-practices/review/reviewer/speed.html), [pushback](https://google.github.io/eng-practices/review/reviewer/pushback.html), [small CLs](https://google.github.io/eng-practices/review/developer/small-cls.html).
2. **Sadowski, Söderberg, Church, Sipko, Bacchelli — "Modern Code Review: A Case Study at Google," ICSE-SEIP 2018** ([ACM](https://dl.acm.org/doi/10.1145/3183519.3183525)). Convergent practices: CP1 lightweight flexible process; CP2 early, quick, frequent reviews; CP3 small changes; CP4 two reviewers find an optimal number of defects; CP5 group problem-solving.
3. **Bacchelli & Bird — "Expectations, Outcomes, and Challenges of Modern Code Review," ICSE 2013 (Microsoft Research)** ([ACM](https://dl.acm.org/doi/10.5555/2486788.2486882), [PDF](https://sback.it/publications/icse2013.pdf)). Microsoft-observed findings: defect comments only 14% of comments; knowledge transfer is the dominant realized benefit; main challenge is time pressure and finding defects in large changes.
4. **SmartBear — "Best Practices for Peer Code Review"** ([SmartBear Best Practices for Peer Code Review](https://smartbear.com/learn/code-review/best-practices-for-peer-code-review/)): 200–400 LOC per review; author preparation (5–10 min walk-through of the change); checklists measurably improve defect discovery.
5. **IEEE Std 1028-2008, _Software Reviews and Audits_** ([IEEE](https://standards.ieee.org/standard/1028-2008.html)) — formal definitions of management reviews, technical reviews, inspections, walk-throughs, audits.
6. **Fagan, M. (1976), "Design and Code Inspections to Reduce Errors in Program Development," _IBM Systems Journal_** ([DOI](https://doi.org/10.1147/sj.153.0182)) — origin of the formal inspection (roles: moderator, author, reviewer; checklist-driven; entry/exit criteria).
7. **OWASP Code Review Guide v2** ([PDF](https://owasp.org/www-project-code-review-guide/assets/OWASP_Code_Review_Guide_v2.pdf)) and **Secure Code Review Cheat Sheet** ([OWASP Secure Code Review Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Secure_Code_Review_Cheat_Sheet.html)).
8. **Linux kernel — _Submitting patches_** ([kernel.org](https://www.kernel.org/doc/html/latest/process/submitting-patches.html)): `Reviewed-by` means _"I have reviewed this code to the best of my ability"_ rather than _"I can attest this code is correct"_ ([netdev maintainer doc](https://docs.kernel.org/process/maintainer-netdev.html)) — a deliberately calibrated statement of reviewer liability. DCO sign-off required for merge.
9. **Chromium** — [cr-respect](https://chromium.googlesource.com/chromium/src/+/master/docs/cr_respect.md) (culture) and 24-hour actionable-response norm; **Rust** — [RFC/FCP process](https://forge.rust-lang.org/compiler/proposals-and-stabilization.html) for high-stakes changes, lightweight review otherwise.
10. **Books:** Karl Wiegers, _Peer Reviews in Software: A Practical Guide_ (2001) — the definitive treatment of lightweight vs. formal peer review roles and checklists; Steve McConnell, _Code Complete_ (2nd ed., 2004) — chapter on peer review mechanics and defect rates; Robert C. Martin, _Clean Code_ (2008) and Boswell & Foucher, _The Art of Readable Code_ (2011) — the readability/naming substance reviewers enforce.
11. **Recent surveys:** _Modern Code Reviews — A Survey of Literature and Practice_ ([arXiv:2403.00088](https://arxiv.org/abs/2403.00088), 2024) — taxonomy of MCR research (process, human factors, tools, quality impact).

---

## 10. Actionable Checklist (Reusable)

### Severity classification

| Label        | Definition                                                                                                                                    | Blocking?                  | Example                                                                 |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ----------------------------------------------------------------------- |
| **Critical** | Security vulnerability, data loss, corruption, outage, legal/compliance breach, silent behavior break                                         | Yes — _Request changes_    | SQLi sink with unsanitized input; secrets in diff; migration drops data |
| **High**     | Functional bug, missing/incorrect test of core path, broken backward compat, unhandled edge case causing wrong results                        | Yes                        | Race condition; API contract change without versioning                  |
| **Medium**   | Design/maintainability issue that will likely cause future bugs; performance problem with plausible impact; missing docs for changed behavior | Yes by default, negotiable | N+1 query; 120-line function doing 4 things                             |
| **Low**      | Improvement opportunity, clearer naming, minor duplication                                                                                    | No — `Optional`            | Extract helper; rename misleading variable                              |
| **Nit**      | Style/preference not mandated by the style guide; typo in comment                                                                             | No                         | Import order; comment phrasing                                          |

### Evidence requirements per comment

- **Anchor**: `file:line` (or diff anchor) — never "in the auth module".
- **Category tag**: `[correctness] [security:OWASP A01] [perf] [design] [test] [docs] [style]`.
- **Why it matters**: concrete failure scenario or principle (cite the rule: style guide §, OWASP category, ADR #).
- **Suggested direction** (not a mandated rewrite): "consider X because Y" — for Critical/High, a minimal repro or exploit sketch where feasible.
- **Scope**: state whether it must block this PR or can be a follow-up issue.

### Standard review pass (apply in order)

1. **Context**: read the PR description/ticket/ADR; open surrounding files, not just the diff; understand intent before judging code.
2. **Design first**: does this change belong here? Does it fit the architecture? Would you accept it as-is conceptually?
3. **Correctness**: every line read; edge cases (empty, null, 0, max, unicode, concurrent); error paths; resource cleanup; backward compatibility.
4. **Security**: entry points → sinks (injection, XSS, path, SSRF); authn/authz on every new endpoint; secrets/crypto; dependency diffs.
5. **Tests**: present in same PR; would they fail on the bug? Assertions meaningful, not tautological; mocking not hiding integration behavior; coverage of new branches.
6. **Performance**: query patterns and indexes; unbounded growth; hot-path complexity.
7. **Readability/maintainability**: naming, function size, complexity, no over-engineering ("solve today's problem").
8. **Conventions/style**: style guide first, local consistency second; everything else → `Nit:`.
9. **Docs**: README/API docs/changelog updated with behavior changes.
10. **Verdict**: approve if the change _definitely improves code health_ (Google's bar — better, not perfect); otherwise request changes with a prioritized list (Critical → High → Medium; Lows/Nits clearly labeled).
11. **Tone check**: comments about the code, not the person; explain why; include at least one genuine positive when warranted; mark educational comments non-blocking.
12. **Timeliness**: first response ≤ 1 business day; if impossible, reply with an ETA or delegate to a faster reviewer.

---

**Bottom line.** The code reviewer is the guardian of _code health_, not the author's substitute: verify correctness, security, design, and tests line-by-line; keep changes small and reviews fast (1 business day, 200–400 LOC, ~two reviewers); label severity honestly; argue from technical facts with respect; automate the mechanical and reserve human judgment for the consequential; and measure outcomes (defect escape, rework) rather than vanity counts, watching for Goodhart traps. As Google's guide puts it: _"reviewers should favor approving a CL once it is in a state where it definitely improves the overall code health of the system... even if the CL isn't perfect."_
