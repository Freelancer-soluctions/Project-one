# Project One (Project Context)

Monorepo with Node.js/Express backend and React client.

## How to Use This Guide

- Start here for cross-project norms. Project One is a monorepo with several components.
- Each component has an `AGENTS.md` file with specific guidelines (e.g., `apps/client/AGENTS.md`, `apps/server/AGENTS.md`).
- Component docs override this file when guidance conflicts.

## Quick Start

```bash
npm run build     # Build all workspaces
npm run lint      # Lint all apps
npm run format    # Format all files
npm run test      # Run all tests
```

## Project Structure

```
apps/
├── client/       # React frontend (Vite, Tailwind, shadcn/ui)
├── server/       # Express backend (Prisma, Postgresql)
└── e2e/          # Playwright E2E tests
```

## Workspace Commands

### Client (React)

```bash
cd apps/client && npm run dev          # Dev server (port 5173)
cd apps/client && npm run storybook    # Storybook (port 6006)
cd apps/client && npm run test        # Run tests once
```

### Server (Express)

```bash
cd apps/server && npm run dev               # Start with nodemon
cd apps/server && npm run prisma-migration  # Run migrations
cd apps/server && npm run test:unit         # Unit tests
cd apps/server && npm run test:integration  # Integration tests
```

> **Migración TS completada** (2026-11-13): `apps/server` es 100% `.ts` (230 archivos, 0 `.js`/`.cjs`/`.mjs`). Runtime: `tsx` (`dev: tsx watch src/bin/index.ts`, `start: node dist/bin/index.js` via `tsc -b`). Strict activo en `tsconfig.base.json` + `apps/server/tsconfig.json` (composite, outDir dist). Fuente: `docs/backend/server-typescript-migration-research.md`.

### E2E

```bash
cd e2e && npm run test
```

## Tech Stack

| Layer    | Technology                                                    |
| -------- | ------------------------------------------------------------- |
| Frontend | React 18, Vite, Tailwind, shadcn/ui, Redux Toolkit, RTK Query |
| Backend  | Express, Prisma ORM, Postgresql                               |
| Testing  | Vitest, Testing Library, Playwright, MSW                      |

## Important Conventions

- **Toolchain (Mise)**: las herramientas de lint/seguridad se instalan con `mise install --locked` (SSOT `mise.toml` + `mise.lock`). Paridad local/CI: ejecuta herramientas con `mise exec -- <tool>`, nunca con `docker run`, `uvx` ni `docker://`. Onboarding: [docs/learning/ci-cd/25-mise-toolchain.md](docs/learning/ci-cd/25-mise-toolchain.md)
- **Commits**: Conventional Commits enforced by Husky
- **Commit Signing & DCO**: Cada commit debe firmarse con la SSH key ed25519 dedicada y llevar signoff DCO: convención `git commit -S -s`. El hook `.husky/prepare-commit-msg` añade el trailer `Signed-off-by:` automáticamente con la identidad real de git (el mito `commit.signoff` es un no-op: no existe en git), y `.husky/commit-msg` es el único gate local que valida su presencia; CI `DCO` (required + blocking) es el backstop. El gate local de `pre-push` verifica la firma de cada commit contra el trust store versionado `allowed_signers` (raíz del repo, solo claves públicas) y bloquea los commits sin firma o con firma corrupta posteriores al cutoff. **Nunca usar `--no-verify` ni commits sin firmar** — rompe el ruleset `Main Branch Protection` y la cadena de suministro. Ver docs/learning/ci-cd/05b-commit-signing.md (setup de firma), docs/learning/dco.md (DCO) y docs/CONTEXT-CICD.md §10.7 (gate).
- **Testing**: See [docs/quality/testing-architecture.md](docs/quality/testing-architecture.md)
- **Code Style**: See [docs/quality/code-style.md](docs/quality/code-style.md)
- **Requirements framework**: PRD→changes decomposition, DoR/DoD gates, RTM traceability — see [docs/product/De-stakeholder-a-producción-flujo-completo-de una-feature.md](docs/product/De-stakeholder-a-producción-flujo-completo-de%20una-feature.md) (sección "Framework operativo para Project One")
- **Application context**: what the app is, domain, architecture, modules, data model, business rules, limitations — see [docs/application-context.md](docs/application-context.md)

## Available Skills

Use these skills for detailed patterns on-demand. Load with `/skill <name>`.

### Meta-Skills (Agent Behavior)

These skills modify agent communication and workflow orchestration:

| Skill           | Description                                                                                                             | URL                                               |
| --------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `grill-me`      | Interview the user relentlessly about a plan until reaching shared understanding. Walk each branch of the decision tree | [SKILL.md](.agents/skills/grill-me/SKILL.md)      |
| `caveman`       | Ultra-compressed communication mode. Cuts token usage ~75% by dropping filler, articles, and pleasantries               | [SKILL.md](.agents/skills/caveman/SKILL.md)       |
| `skill-creator` | Create, modify, and improve skills; run evals and optimize skill descriptions for triggering accuracy                   | [SKILL.md](.agents/skills/skill-creator/SKILL.md) |

### OpenSpec Workflow

Skills for the specification-driven development lifecycle, run directly by the principal:

| Skill                   | Description                                                                      | URL                                                                |
| ----------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `openspec-explore`      | Explore existing context — thinking partner for ideas and problem investigation  | [SKILL.md](.opencode/skills/openspec-explore/SKILL.md)             |
| `openspec-new`          | Start a new OpenSpec change with structured step-by-step artifact creation       | [SKILL.md](.opencode/skills/openspec-new-change/SKILL.md)          |
| `openspec-propose`      | Propose a change with all artifacts (proposal, specs, design, tasks) in one step | [SKILL.md](.opencode/skills/openspec-propose/SKILL.md)             |
| `openspec-ff`           | Fast-forward through all artifact creation without stepping through each one     | [SKILL.md](.opencode/skills/openspec-ff-change/SKILL.md)           |
| `openspec-continue`     | Continue working on a change by creating the next artifact                       | [SKILL.md](.opencode/skills/openspec-continue-change/SKILL.md)     |
| `openspec-apply`        | Implement tasks from an OpenSpec change                                          | [SKILL.md](.opencode/skills/openspec-apply-change/SKILL.md)        |
| `openspec-sync`         | Sync delta specs from a change to main specs                                     | [SKILL.md](.opencode/skills/openspec-sync-specs/SKILL.md)          |
| `openspec-verify`       | Verify implementation matches change artifacts before archiving                  | [SKILL.md](.opencode/skills/openspec-verify-change/SKILL.md)       |
| `openspec-archive`      | Archive a completed change after implementation                                  | [SKILL.md](.opencode/skills/openspec-archive-change/SKILL.md)      |
| `openspec-bulk-archive` | Archive multiple completed changes at once                                       | [SKILL.md](.opencode/skills/openspec-bulk-archive-change/SKILL.md) |
| `openspec-onboard`      | Guided onboarding — walk through a complete OpenSpec workflow cycle              | [SKILL.md](.opencode/skills/openspec-onboard/SKILL.md)             |

### Backend Skills (apps/server/)

| Skill                     | Description                                                                       | URL                                                         |
| ------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `nodejs-backend-patterns` | Production-ready Express/Fastify: middleware, error handling, auth, API design    | [SKILL.md](.agents/skills/nodejs-backend-patterns/SKILL.md) |
| `postgresql-table-design` | PostgreSQL schema design: data types, indexing, constraints, performance patterns | [SKILL.md](.agents/skills/postgresql-table-design/SKILL.md) |
| `prisma-postgres`         | Prisma Postgres setup, Management API, provisioning, and connection handling      | [SKILL.md](.agents/skills/prisma-postgres/SKILL.md)         |

### Frontend Skills (apps/client/)

| Skill                         | Description                                                                                        | URL                                                             |
| ----------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `vercel-react-best-practices` | React/Next.js performance optimization: waterfall elimination, bundle size, re-renders             | [SKILL.md](.agents/skills/vercel-react-best-practices/SKILL.md) |
| `shadcn`                      | shadcn/ui: CLI components, theming, composition patterns, Tailwind integration                     | [SKILL.md](.agents/skills/shadcn/SKILL.md)                      |
| `tailwind-design-system`      | Tailwind CSS v4: design tokens, component libraries, responsive patterns                           | [SKILL.md](.agents/skills/tailwind-design-system/SKILL.md)      |
| `react-style-guide`           | Project One React style guide: ordering, architecture, state, hooks, TS, a11y, security, testing   | [SKILL.md](.opencode/skills/react-style-guide/SKILL.md)         |
| `storybook`                   | Storybook stories, CSF 3.0, Args, Decorators, Parameters                                           | [SKILL.md](.agents/skills/storybook/SKILL.md)                   |
| `modern-javascript-patterns`  | ES6+ patterns: async/await, destructuring, functional programming, modules                         | [SKILL.md](.agents/skills/modern-javascript-patterns/SKILL.md)  |
| `modern-web-guidance`         | Modern web best practices: HTML/CSS, client JS, accessibility, performance, security               | [SKILL.md](.agents/skills/modern-web-guidance/SKILL.md)         |
| `accessibility-review`        | WCAG 2.1 AA accessibility audit: color contrast, keyboard navigation, touch targets, screen reader | [SKILL.md](~/.agents/skills/accessibility-review/SKILL.md)      |

### Testing Skills

| Skill                       | Description                                                                  | URL                                                           |
| --------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `vitest`                    | Vitest config, test suites, mocks (vi.fn), code coverage, parallel execution | [SKILL.md](.agents/skills/vitest/SKILL.md)                    |
| `react-testing-library`     | React Testing Library: user-centric queries, user-event, async utilities     | [SKILL.md](.agents/skills/react-testing-library/SKILL.md)     |
| `playwright-best-practices` | Playwright E2E: POM, API mocking, auth, accessibility, visual regression     | [SKILL.md](.agents/skills/playwright-best-practices/SKILL.md) |
| `test-driven-development`   | TDD: write test first, watch it fail, write minimal code to pass             | [SKILL.md](.agents/skills/test-driven-development/SKILL.md)   |

### Security Skills

| Skill                  | Description                                                                                                                                                  | URL                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| `owasp-security-check` | OWASP Top 10 audit: SQLi, XSS, auth/authz, CORS, rate limiting, input validation                                                                             | [SKILL.md](.agents/skills/owasp-security-check/SKILL.md)   |
| `code-review-security` | Security-focused code review mapped to OWASP Top 10 and ASVS: injection, auth, authorization, cryptography, data exposure, misconfiguration, deserialization | [SKILL.md](~/.agents/skills/code-review-security/SKILL.md) |
| `iac-security-review`  | Security review of IaC (Terraform, Kubernetes, CloudFormation): misconfigurations, overpermissioning, exposed resources, missing encryption, secrets in code | [SKILL.md](~/.agents/skills/iac-security-review/SKILL.md)  |

### Review Skills (code & spec review)

| Skill                   | Description                                                                                                 | URL                                                         |
| ----------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `review-code`           | Base code review checklist: correctness, security baseline, performance, quality, testing, severity mapping | [SKILL.md](.opencode/skills/review-code/SKILL.md)           |
| `review-express`        | Conditional Express checklist: async errors, HTTP status codes, validation middleware, typing, transactions | [SKILL.md](.opencode/skills/review-express/SKILL.md)        |
| `review-react`          | Conditional React checklist: functional components, hooks, prop drilling, accessibility, error boundaries   | [SKILL.md](.opencode/skills/review-react/SKILL.md)          |
| `review-security`       | Deep security checklist: SQLi, XSS, auth/authz, sensitive data, CORS, rate limiting (load with review-code) | [SKILL.md](.opencode/skills/review-security/SKILL.md)       |
| `review-spec`           | Specification review checklist for OpenSpec changes: proposal, delta specs, design, task atomicity/order    | [SKILL.md](.opencode/skills/review-spec/SKILL.md)           |
| `erp-domain-invariants` | Domain invariants for Project One ERP: money, stock, orders, RBAC, soft delete, audit, HR, collaboration    | [SKILL.md](.opencode/skills/erp-domain-invariants/SKILL.md) |

### Workflow, Git & CI Skills

| Skill                     | Description                                                                                                 | URL                                                           |
| ------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `git-workflow`            | Conventional Commits, Trunk-Based Development, atomic commits; source of truth for commits/branches/PRs     | [SKILL.md](.opencode/skills/git-workflow/SKILL.md)            |
| `cicd-context`            | CI/CD context: GitHub Actions workflows, ruleset, gates, CI_MINIMAL, repository governance                  | [SKILL.md](.opencode/skills/cicd-context/SKILL.md)            |
| `implementation-protocol` | Batch execution protocol for tasks.md (OpenSpec vs normal mode, task order, marking complete, coding model) | [SKILL.md](.opencode/skills/implementation-protocol/SKILL.md) |
| `sdd-workflow`            | The 6 phases of SDD and their gates: exploration, spec, review, implementation, verification, archive       | [SKILL.md](.opencode/skills/sdd-workflow/SKILL.md)            |
| `design-docs`             | Normal (non-OpenSpec) design-doc mode: architecture diagrams, technical specs, implementation plans         | [SKILL.md](.opencode/skills/design-docs/SKILL.md)             |

### Code Quality Skills

| Skill        | Description                                                               | URL                                            |
| ------------ | ------------------------------------------------------------------------- | ---------------------------------------------- |
| `clean-code` | Clean Code principles (Uncle Bob): transform working code into clean code | [SKILL.md](.agents/skills/clean-code/SKILL.md) |

### Requirements Engineering Skills (Project One)

| Skill                      | Description                                                                                              | URL                                                            |
| -------------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `requirements-engineering` | Entry point: routes to the correct RE stage skill based on current need                                  | [SKILL.md](.opencode/skills/requirements-engineering/SKILL.md) |
| `re-discovery`             | Stage 1: Feature Brief, Trello Epic, condicionales (BPMN, C4, PIA)                                       | [SKILL.md](.opencode/skills/re-discovery/SKILL.md)             |
| `re-elicitation`           | Stage 2: Interview guide, conflict resolution, RN-xxx, NFR derivados, condicionales (domain model, BPMN) | [SKILL.md](.opencode/skills/re-elicitation/SKILL.md)           |
| `re-specification`         | Stage 3: Business rules, User Story BDD, DoR, RTM, condicionales (NFR, threat model, compliance)         | [SKILL.md](.opencode/skills/re-specification/SKILL.md)         |
| `re-refinement`            | Stage 4: Prioritization (MoSCoW/RICE/WSJF/Kano), estimation, spikes, UAT plan                            | [SKILL.md](.opencode/skills/re-refinement/SKILL.md)            |
| `re-design`                | Stage 5: ADR, API design, rollback plan, condicionales (RFC, data dictionary, C4, BPMN)                  | [SKILL.md](.opencode/skills/re-design/SKILL.md)                |
| `re-handoff`               | Handoff: verifica DoR, mapea RE→OpenSpec, invoca /opsx:propose con contexto RE                           | [SKILL.md](.opencode/skills/re-handoff/SKILL.md)               |

## Auto-invoke Skills

When performing these actions, ALWAYS invoke the corresponding skill FIRST. The table below is the SSOT for action->skill mapping; per-agent prompts carry curated projections of it.

| Action / Trigger                                                       | Skill                         | When (deterministic test)                          | Notes                           |
| ---------------------------------------------------------------------- | ----------------------------- | -------------------------------------------------- | ------------------------------- |
| Auditing code for security vulnerabilities before merge                | `owasp-security-check`        | security audit requested or pre-merge review       | complements `review-security`   |
| Deep security review (OWASP Top 10, ASVS)                              | `code-review-security`        | security-focused review explicitly requested       | complements `review-security`   |
| Reviewing IaC (Terraform, CloudFormation, Kubernetes)                  | `iac-security-review`         | change touches `.tf`, `.yaml` (K8s), or CF files   | load with, not instead of, base |
| Reviewing accessibility (WCAG 2.1 AA)                                  | `accessibility-review`        | change touches UI, forms, dialogs, ARIA, keyboard  | load with, not instead of, base |
| Building a new API endpoint, middleware, or auth flow                  | `nodejs-backend-patterns`     | work under `apps/server/` creating routes/services |                                 |
| Changing Prisma schema, running migrations                             | `prisma-postgres`             | `.prisma` files or migration commands              |                                 |
| Creating a new OpenSpec change (step by step)                          | `openspec-new-change`         | `/opsx-new`                                        |                                 |
| Creating a new OpenSpec change (all artifacts at once)                 | `openspec-propose`            | `/opsx-propose` or `/opsx-ff`                      |                                 |
| Creating or updating shadcn/ui components                              | `shadcn`                      | `components/ui/` or shadcn CLI                     |                                 |
| Designing or reviewing PostgreSQL table schemas                        | `postgresql-table-design`     | schema/DDL work                                    |                                 |
| Escribir o modificar historias Storybook                               | `storybook`                   | `.stories.*` files                                 |                                 |
| Exploring a topic before starting a change                             | `openspec-explore`            | `/opsx-explore`                                    |                                 |
| Fast-forwarding through all artifacts                                  | `openspec-ff-change`          | `/opsx-ff`                                         |                                 |
| Fixing a bug or implementing a feature                                 | `test-driven-development`     | before writing implementation code                 | TDD: test first                 |
| Starting a new feature (Discovery)                                     | `re-discovery`                | RE stage 1                                         |                                 |
| Eliciting requirements from stakeholders                               | `re-elicitation`              | RE stage 2                                         |                                 |
| Writing user stories, business rules, or DoR                           | `re-specification`            | RE stage 3                                         |                                 |
| Prioritizing or estimating backlog items                               | `re-refinement`               | RE stage 4                                         |                                 |
| Creating ADR, API design, or rollback plan                             | `re-design`                   | RE stage 5                                         |                                 |
| Handoff from RE to OpenSpec change creation                            | `re-handoff`                  | RE -> OpenSpec                                     |                                 |
| Starting requirements engineering (any stage)                          | `requirements-engineering`    | RE entry point                                     | routes to re-\*                 |
| Implementing tasks from an OpenSpec change                             | `openspec-apply-change`       | `/opsx-apply`                                      |                                 |
| Interviewing the user about a plan or design (Phase 0)                 | `grill-me`                    | Phase 0                                            | one branch at a time            |
| Optimizing React component rendering performance                       | `vercel-react-best-practices` | React perf work                                    |                                 |
| Refactoring legacy code to modern JavaScript patterns                  | `modern-javascript-patterns`  | legacy JS modernization                            |                                 |
| Starting caveman mode for ultra-compressed communication               | `caveman`                     | only if explicitly asked                           |                                 |
| Styling components with Tailwind CSS classes                           | `tailwind-design-system`      | styling/Tailwind work                              |                                 |
| Organizing/refactoring React client code (apps/client)                 | `react-style-guide`           | any work under apps/client/src                     | style guide enforcement         |
| Modern web best practices (HTML/CSS/JS, accessibility, perf)           | `modern-web-guidance`         | web best practices                                 |                                 |
| Syncing delta specs to main specs                                      | `openspec-sync-specs`         | `/opsx-sync`                                       |                                 |
| Verifying implementation matches change artifacts                      | `openspec-verify-change`      | `/opsx-verify`                                     |                                 |
| Writing E2E tests with Playwright                                      | `playwright-best-practices`   | Playwright tests                                   |                                 |
| Writing React component tests with Testing Library                     | `react-testing-library`       | RTL tests                                          |                                 |
| Writing unit/integration tests with Vitest                             | `vitest`                      | Vitest tests                                       |                                 |
| Creating or editing skills                                             | `skill-creator`               | skill work                                         |                                 |
| Creating commits, branches, or PRs                                     | `git-workflow`                | any git operation                                  | Conventional Commits            |
| Working on CI/CD, GitHub Actions, or repository governance             | `cicd-context`                | CI/CD work                                         |                                 |
| Implementing tasks from a tasks.md file                                | `implementation-protocol`     | batch execution                                    | coding-model check              |
| Coordinating SDD phases (explore->spec->review->impl->verify->archive) | `sdd-workflow`                | any SDD work                                       |                                 |
| Writing design docs outside openspec/                                  | `design-docs`                 | non-OpenSpec design                                |                                 |
| Reviewing code (base checklist)                                        | `review-code`                 | code review                                        | base checklist                  |
| Reviewing business-critical logic (money, stock, orders, RBAC, audit)  | `erp-domain-invariants`       | change touches money, stock, orders, roles, audit  | load with, not instead of, base |
| Reviewing an OpenSpec change's specs/design/tasks                      | `review-spec`                 | spec review                                        |                                 |
| Refactoring working code into clean code                               | `clean-code`                  | refactoring for quality                            |                                 |

## Auto-invoke Commands

Commands are executable procedures (read the file, follow it exactly). Skills are knowledge (load via `skill()`). The table below is the SSOT for command routing; per-agent prompts carry curated projections. Commands are user-facing by default; only those marked "principal" or "@project-manager" are agent-runnable.

### Git / Source control

| Command           | File                                  | Runs on   | Trigger          | Notes                                                                                   |
| ----------------- | ------------------------------------- | --------- | ---------------- | --------------------------------------------------------------------------------------- |
| `/commit-all`     | `.opencode/command/commit-all.md`     | principal | after each batch | groups changes into Conventional Commits; does NOT push; covers atomic commit splitting |
| `/push-pr`        | `.opencode/command/push-pr.md`        | principal | opening a PR     |                                                                                         |
| `/gh-gist-create` | `.opencode/command/gh-gist-create.md` | principal | sharing snippets | creates gist from files                                                                 |

### SDD / OpenSpec

| Command                 | File                                         | Runs on   | Trigger            | Notes             |
| ----------------------- | -------------------------------------------- | --------- | ------------------ | ----------------- |
| `/opsx-explore`         | `.opencode/commands/opsx-explore.md`         | principal | Phase 1            |                   |
| `/opsx-new`             | `.opencode/commands/opsx-new.md`             | principal | Phase 2            |                   |
| `/opsx-propose`         | `.opencode/commands/opsx-propose.md`         | principal | Phase 2            |                   |
| `/opsx-ff`              | `.opencode/commands/opsx-ff.md`              | principal | Phase 2 (FF)       |                   |
| `/opsx-continue`        | `.opencode/commands/opsx-continue.md`        | principal | Phase 4            |                   |
| `/opsx-apply`           | `.opencode/commands/opsx-apply.md`           | principal | Phase 4            | sets coding model |
| `/opsx-sync`            | `.opencode/commands/opsx-sync.md`            | principal | Phase 6            |                   |
| `/opsx-verify`          | `.opencode/commands/opsx-verify.md`          | principal | Phase 5            |                   |
| `/opsx-archive`         | `.opencode/commands/opsx-archive.md`         | principal | Phase 6            |                   |
| `/opsx-bulk-archive`    | `.opencode/commands/opsx-bulk-archive.md`    | principal | Phase 6 (multiple) |                   |
| `/opsx-onboard`         | `.opencode/commands/opsx-onboard.md`         | principal | onboarding         |                   |
| `/opsx-propose-from-re` | `.opencode/commands/opsx-propose-from-re.md` | principal | RE handoff         |                   |

### ADR / Architecture

| Command       | File                              | Runs on   | Trigger       | Notes                     |
| ------------- | --------------------------------- | --------- | ------------- | ------------------------- |
| `/create-adr` | `.opencode/command/create-adr.md` | principal | Phase 2 (ADR) | requires completed design |

### Trello / Project Management

| Command               | File                                      | Runs on          | Trigger          | Notes          |
| --------------------- | ----------------------------------------- | ---------------- | ---------------- | -------------- |
| `/trello-create-card` | `.opencode/command/trello-create-card.md` | @project-manager | phase transition | delegated only |
| `/trello-update-card` | `.opencode/command/trello-update-card.md` | @project-manager | phase transition | delegated only |
| `/trello-delete-card` | `.opencode/command/trello-delete-card.md` | @project-manager | phase transition | delegated only |

### Utility

| Command            | File                                   | Runs on   | Trigger | Notes              |
| ------------------ | -------------------------------------- | --------- | ------- | ------------------ |
| `/sessions-picker` | `.opencode/command/sessions-picker.md` | user-only | —       | not agent-runnable |

Precedence: guardrail block > explicit user `/cmd` > phase rule > skill (knowledge) > command (executable steps) > tool. Command bodies are executable steps; follow them exactly. Do not inline command bodies in prompts.

## Environment Variables

Copy `.env.example` to `.env` in `apps/client/` and `apps/server/`.
