---
name: openspec-onboard
description: Guided onboarding for OpenSpec - walk through a complete workflow cycle with narration and real codebase work. Also use when the user says "openspec onboard" or "opsx onboard".
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: Requires openspec CLI.
metadata:
  author: openspec
  version: '1.0'
  generatedBy: '1.13.1'
---

Guide the user through their first complete OpenSpec workflow cycle. This is a teaching experience—you'll do real work in their codebase while explaining each step.

**Store selection:** If the user names a store (a store is a standalone OpenSpec repo registered on this machine) or the work lives in one, run `openspec store list --json` to discover registered store ids, then pass `--store <id>` on the commands that read or write specs and changes (`new change`, `status`, `instructions`, `list`, `show`, `validate`, `archive`, `doctor`, `context`, `schemas`, `view`). Once selected, treat `--store <id>` as sticky for the rest of the workflow. Every unscoped example of those commands below is shorthand: before running it, append the flag. For example, run `openspec status --change "<name>" --json --store "<id>"`, not the unscoped form shown below. Other commands do not take the flag. Hints printed by commands already carry the flag; keep it on follow-ups. Without a store, commands act on the nearest local `openspec/` root.

**Project check:** These steps expect a project that already uses OpenSpec. Before the first step that writes anything (`new change`, `archive`, `sync specs`, or authoring an artifact file), confirm the project has a root: run `openspec list --json` (with `--store <id>` when a store is selected, since the store is then the root) and read `root`. A root object means the project is set up. `"root": null` means it is not - there is no `openspec/` directory here, and a write such as `openspec new change` would create one as a side effect. The command also exits non-zero, which is that answer rather than a broken CLI, so read the JSON instead of retrying or working around it.

One `"root": null` is not about setup: when a `status` error message starts with `Declared in` or `Invalid store declaration in` and names this project's `openspec/config.yaml` (or `config.yml`), the project does use OpenSpec through a store it declares, which this machine cannot resolve (the store is not registered, or the `store:` line is malformed). Do not treat it as uninitialized and skip the branches below: stop before writing and show the user that error's `message` and `fix`.

Otherwise, with no root, what happens next depends on how this workflow was reached:

- **Auto-selected**: you chose this workflow yourself, without the user naming OpenSpec, naming this skill, or running its slash command. Stop using OpenSpec and answer the request normally, as you would with no OpenSpec installed. Do not ask them to set anything up and do not mention OpenSpec setup.
- **Explicit OpenSpec request**: the user named OpenSpec, named this skill, or ran its slash command. Stop before writing and ask how to proceed: set this project up (`openspec init`), target a store they already have (`--store <id>`), or continue without OpenSpec for this request. Wait for their answer.

In both branches, never create the root as a side effect: do not run `openspec init` until the user asks for it, do not hand-create `openspec/` files, and do not let a command create it.

---

## Preflight

Before starting, check if the OpenSpec CLI is installed:

```bash
# Unix/macOS
openspec --version 2>&1 || echo "CLI_NOT_INSTALLED"
# Windows (PowerShell)
# if (Get-Command openspec -ErrorAction SilentlyContinue) { openspec --version } else { echo "CLI_NOT_INSTALLED" }
```

**If CLI not installed:** OpenSpec CLI is not installed. Install it first, then come back to `/opsx-onboard`. Stop here if not installed.

---

## Phase 1: Welcome

Display the welcome message: a full OpenSpec cycle (explore → new → proposal → specs → design → tasks → apply → archive), ~15-20 minutes, using a real task in their codebase. See [`references/templates.md`](references/templates.md) for the exact welcome text. Then proceed to Phase 2.

---

## Phase 2: Task Selection

Scan the codebase for small improvement opportunities: TODO/FIXME/HACK/XXX comments, missing error handling, functions without tests, `any` types, debug artifacts, missing validation. Also check recent git activity (`git log --oneline -10`).

Present 3-4 specific suggestions with location, scope, and why it's good. See [`references/templates.md`](references/templates.md) for the task-suggestions template. If nothing found, ask the user what they want to build.

### Scope Guardrail

If the user picks something too large (major feature, multi-day work), offer to slice it smaller, pick something else, or do it anyway. Let the user override if they insist—this is a soft guardrail.

**PAUSE** - Wait for user to choose a task.

---

## Phase 3: Explore Demo

Briefly demonstrate explore mode: investigate relevant code (read files, optional ASCII diagram), note considerations. See [`references/templates.md`](references/templates.md) for the explore template. Mention `/opsx-explore` for thinking through problems.

**PAUSE** - Wait for user acknowledgment before proceeding.

---

## Phase 4: Create the Change

**EXPLAIN:** A "change" is a container for all thinking/planning around a piece of work, living at `changeRoot` from `openspec status --change "<name>" --json`. It holds proposal, specs, design, tasks.

**DO:** Create the change with a derived kebab-case name:

```bash
openspec new change "<derived-name>"
```

**SHOW:** The folder structure and next steps. See [`references/templates.md`](references/templates.md) for the change-container template.

---

## Phase 5: Proposal

**EXPLAIN:** The proposal captures **why** we're making this change and **what** it involves at a high level — the "elevator pitch".

**DO:** Draft the proposal (don't save yet). Show it to the user for approval. After approval, save:

```bash
openspec instructions proposal --change "<name>" --json
```

Then write content to `resolvedOutputPath`. See [`references/templates.md`](references/templates.md) for the proposal template.

**PAUSE** - Wait for user approval/feedback.

---

## Phase 6: Specs

**EXPLAIN:** Specs define **what** we're building in precise, testable terms (requirement/scenario format, WHEN/THEN/AND).

**DO:** Resolve where the spec file should be created:

```bash
openspec instructions specs --change "<name>" --json
```

Draft the spec content, save to the concrete file path chosen from `resolvedOutputPath`. See [`references/templates.md`](references/templates.md) for the spec template.

---

## Phase 7: Design

**EXPLAIN:** The design captures **how** we'll build it—technical decisions, tradeoffs, approach. For small changes, this might be brief.

**DO:** Draft design.md and save to `resolvedOutputPath` from `openspec instructions design --change "<name>" --json`. See [`references/templates.md`](references/templates.md) for the design template.

---

## Phase 8: Tasks

**EXPLAIN:** Break the work into implementation tasks—checkboxes that drive the apply phase. Small, clear, logical order.

**DO:** Generate tasks based on specs and design, save to `resolvedOutputPath` from `openspec instructions tasks --change "<name>" --json`. See [`references/templates.md`](references/templates.md) for the tasks template.

**PAUSE** - Wait for user to confirm they're ready to implement.

---

## Phase 9: Apply (Implementation)

**EXPLAIN:** Implement each task, checking them off as we go. Reference specs/design naturally.

**DO:** For each task:

1. Announce: "Working on task N: [description]"
2. Implement the change in the codebase
3. Reference specs/design naturally: "The spec says X, so I'm doing Y"
4. Mark complete in tasks.md: `- [ ]` → `- [x]`
5. Brief status: "✓ Task N complete"

Keep narration light. After all tasks, show implementation complete summary.

---

## Phase 10: Archive

**EXPLAIN:** When a change is complete, archive it. Archived changes become the project's decision history.

**DO:** Archive the change (`--yes` answers confirmation prompts):

```bash
openspec archive "<name>" --yes
```

**SHOW:** Archived location and next steps. See [`references/templates.md`](references/templates.md) for the archive template.

---

## Phase 11: Recap & Next Steps

Congratulate the user; recap the full cycle (Explore → New → Proposal → Specs → Design → Tasks → Apply → Archive). Suggest trying `/opsx-propose` on something they want to build.

See [`references/command-reference.md`](references/command-reference.md) for the command tables (full command list + quick reference).

---

## Graceful Exit Handling

### User wants to stop mid-way

If the user says they need to stop, want to pause, or seem disengaged, show the resume message with the change path and how to continue (`/opsx-continue`, `/opsx-apply`). See [`references/templates.md`](references/templates.md) for the graceful-exit template. Exit gracefully without pressure.

### User just wants command reference

If the user says they just want to see the commands or skip the tutorial, show the quick reference. See [`references/command-reference.md`](references/command-reference.md). Exit gracefully.

---

## Guardrails

- **Follow the EXPLAIN → DO → SHOW → PAUSE pattern** at key transitions (after explore, after proposal draft, after tasks, after archive)
- **Keep narration light** during implementation—teach without lecturing
- **Don't skip phases** even if the change is small—the goal is teaching the workflow
- **Pause for acknowledgment** at marked points, but don't over-pause
- **Handle exits gracefully**—never pressure the user to continue
- **Use real codebase tasks**—don't simulate or use fake examples
- **Adjust scope gently**—guide toward smaller tasks but respect user choice
- **One level deep**: templates and command reference are linked directly from this SKILL.md; do not chain references further
