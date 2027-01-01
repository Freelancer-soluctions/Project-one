---
name: React Style Guide Conventions
description: >
  Enforce Project One React style guide rules when writing, editing, or reviewing
  client code under apps/client/src. Use whenever touching .jsx/.tsx files, creating
  components, hooks, or utils, or reviewing PRs that touch apps/client. Triggers on
  files under apps/client/src/**/*.{jsx,tsx,js,ts}, imports of react, and mentions of
  component organization, hooks, state, or styling.
metadata:
  author: project-one
  version: '1.0'
---

# React Style Guide Conventions (Project One)

Single source of truth: `docs/Guia-de-orden-y-organización-de-código-React.md` and `docs/quality/code-style.md`. This skill operationalizes those rules for the agent.

## When to load

- Editing/creating files under `apps/client/src/**/*.{js,jsx,ts,tsx}`.
- Reviewing PRs touching `apps/client`.
- User mentions component organization, hooks, state, imports, a11y, perf.

## Severity mapping

| Severity | Meaning                                   | Blocking? |
| -------- | ----------------------------------------- | --------- |
| CRITICAL | Security, data loss, crash                | Yes       |
| HIGH     | Correctness, broken a11y, perf regression | Yes       |
| MEDIUM   | Maintainability, convention violation     | Usually   |
| LOW      | Style, naming                             | No        |
| NIT      | Preference                                | No        |

## Finding format

`[SEVERITY] [CATEGORY] description — file:line — why it matters — suggested direction`

## Rules

### Imports & file order

- Order: builtin → external → internal (`@/`) → parent → sibling → index; blank line between groups.
- Named exports only for utils/hooks; default export allowed for page/feature entry components if team agrees.
- No side effects at module load in exported files.
- Params > 3 → pass an object.
- No barrel files (`index.ts` re-exporting all); import files directly.

### Component structure

- One component per file unless pure/stateless helpers.
- Components called only as JSX, never as functions.
- Hooks only at top level, before early returns.
- Order: library/context hooks → data/action hooks → local state → derived values → effects → handlers → early returns → JSX.
- No component defined inside another component.
- Stable keys for lists (data id), never `Math.random()` or index on dynamic lists.
- No ref read/write during render (use state if it affects output).

### State

- Minimal state; derive in render; `useMemo` only if costly.
- No storing derived values in state + effect sync.
- Reset state on prop change via `key` or derive from id.
- Event logic in handlers, not effects.
- No chained effects; compute next state in handler.
- Notify parent in handler, not effect.
- Data fetching via RTK Query/TanStack Query; if effect, cleanup with AbortController.
- Boolean explosion → discriminated union / state machine.

### Hooks

- `use` prefix only if calling other hooks.
- Custom hooks for reusable logic with effects/state.
- `useMemo`/`useCallback`: rely on React Compiler for new code; keep existing memoization unless tested.
- Cleanup in effects (listeners, timers, observers).
- `useLayoutEffect` only for DOM measurements before paint.

### Composition & architecture

- Prefer composition (`children`, slots) over prop drilling.
- Feature-based folders; no cross-feature imports; compose in `app/`.
- Unidirectional: shared → features → app.
- Business logic in domain modules, not components.
- Data access in `api/` module of the feature.

### TypeScript

- `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`.
- No `any`, `!`, `@ts-ignore`, `@ts-nocheck` without justification.
- Props as explicit interfaces; discriminated unions for variants; exhaustive `switch` with `never`.
- `import type` for types.

### Performance

- React Compiler handles memoization for new code.
- Code-split routes/components with `lazy` + `Suspense`.
- Virtualize long lists.
- Measure before optimizing (Profiler).

### Accessibility

- Every field has a label; use `useId`.
- `eslint-plugin-jsx-a11y` passes.
- Keyboard navigable; visible focus; ARIA roles.
- WCAG 2.1 AA contrast; touch targets ≥ 44px.

### Security

- No `dangerouslySetInnerHTML` without sanitization (DOMPurify).
- Validate URLs from users/API (no `javascript:`).
- Backend authorizes every request; hiding buttons is not access control.
- No secrets in client; only `VITE_` env exposed.
- `rel="noopener noreferrer"` on external links with `target="_blank"`.

### Testing

- RTL query priority: role/name first, `data-testid` last.
- `userEvent` over `fireEvent`; test behavior, not implementation.
- MSW for network; `findBy*`/`waitFor` for async.
- Coverage as guide, not goal.

## Enforcement

- ESLint: `react-hooks`, `jsx-a11y`, `import/order`, `no-restricted-paths`, `@typescript-eslint` strict.
- `--max-warnings 0` in CI.
- Husky + lint-staged pre-commit.
- CI gates: format → lint → typecheck → test → build.

## Limitations

- Does not replace code review or tests.
- Rules are conventions; team may adjust. Document deviations.
