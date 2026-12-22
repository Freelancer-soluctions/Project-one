---
name: tailwind-design-system
description: Build scalable design systems with Tailwind CSS v4, design tokens, component libraries, and responsive patterns. Use when creating component libraries, implementing design systems, or standardizing UI patterns. Do not use for shadcn component installation or registry building (use `shadcn`).
metadata:
  version: '1.0'
---

# Tailwind Design System (v4)

Build production-ready design systems with Tailwind CSS v4, including CSS-first configuration, design tokens, component variants, responsive patterns, and accessibility.

> **Note**: This skill targets Tailwind CSS v4 (2024+). For v3 projects, refer to the [upgrade guide](https://tailwindcss.com/docs/upgrade-guide).

## When to Use This Skill

- Creating a component library with Tailwind v4
- Implementing design tokens and theming with CSS-first configuration
- Building responsive and accessible components
- Standardizing UI patterns across a codebase
- Migrating from Tailwind v3 to v4
- Setting up dark mode with native CSS features

## Key v4 Changes

| v3 Pattern                            | v4 Pattern                                                            |
| ------------------------------------- | --------------------------------------------------------------------- |
| `tailwind.config.ts`                  | `@theme` in CSS                                                       |
| `@tailwind base/components/utilities` | `@import "tailwindcss"`                                               |
| `darkMode: "class"`                   | `@custom-variant dark (&:where(.dark, .dark *))`                      |
| `theme.extend.colors`                 | `@theme { --color-*: value }`                                         |
| `require("tailwindcss-animate")`      | CSS `@keyframes` in `@theme` + `@starting-style` for entry animations |

Hard rules: v4 is CSS-first — configure via `@theme` in CSS, not `tailwind.config.ts`. Import with `@import "tailwindcss"`. Dark mode uses `@custom-variant dark`. React 19: `ref` is a regular prop, no `forwardRef` needed.

## Core Concepts

### 1. Design Token Hierarchy

```
Brand Tokens (abstract)
    └── Semantic Tokens (purpose)
        └── Component Tokens (specific)

Example:
    oklch(45% 0.2 260) → --color-primary → bg-primary
```

### 2. Component Architecture

```
Base styles → Variants → Sizes → States → Overrides
```

## Patterns

Four component patterns are available. Read the reference that matches the task:

- **CVA (Class Variance Authority) components** (button with variants/sizes) and **compound components** (card with sub-parts): read [`references/patterns-components.md`](references/patterns-components.md). React 19: `ref` is a regular prop, no `forwardRef`.
- **Form components** (input with error state, label, React Hook Form + Zod usage): read [`references/patterns-forms-grid.md`](references/patterns-forms-grid.md).
- **Responsive grid + container** (cols/gap variants, container sizes): read [`references/patterns-forms-grid.md`](references/patterns-forms-grid.md).
- **Utility functions** (`cn()`, `focusRing`, `disabled`): read [`references/patterns-forms-grid.md`](references/patterns-forms-grid.md).

## Setup (CSS-first configuration)

Read [`references/quick-start.md`](references/quick-start.md) for the full `@theme` setup with semantic color tokens (OKLCH), radius and animation keyframes, dark mode variant, and base styles.

## Advanced Patterns

For custom `@utility`, theme modifiers (`@theme inline`/`static`), namespace overrides, semi-transparent variants, container queries, the v3→v4 migration checklist, and the full Do's/Don'ts list, read [`references/advanced-patterns.md`](references/advanced-patterns.md).

- Pattern 5: Native CSS Animations — dialog `@keyframes`, native popover API with `@starting-style`, `allow-discrete` transitions, full `DialogContent`/`DialogOverlay` with Radix UI.
- Pattern 6: Dark Mode — `ThemeProvider` context with `localStorage` persistence, `prefers-color-scheme` detection, meta `theme-color` update, `ThemeToggle` button.
