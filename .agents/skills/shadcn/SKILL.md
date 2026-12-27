---
name: shadcn
description: shadcn/ui expert guidance — CLI, component installation, composition patterns, custom registries, theming, Tailwind CSS integration, and high-quality interface design. Use when initializing shadcn, adding components, composing product UI, building custom registries, configuring themes, or troubleshooting component issues. Do not use for Tailwind token/theming design systems (use `tailwind-design-system`).
metadata:
  priority: 6
  version: '1.0'
  docs:
    - 'https://ui.shadcn.com/docs'
    - 'https://ui.shadcn.com/docs/components'
  pathPatterns:
    - 'components.json'
    - 'components/ui/**'
    - 'src/components/ui/**'
    - 'apps/*/components/ui/**'
    - 'apps/*/src/components/ui/**'
    - 'packages/*/components/ui/**'
    - 'packages/*/src/components/ui/**'
  bashPatterns:
    - '\bnpx\s+shadcn\b'
    - '\bnpx\s+shadcn@latest\s+(init|add|build|search|list|migrate|info|docs|view)\b'
    - '\bnpx\s+create-next-app\b'
    - '\bbunx\s+create-next-app\b'
    - '\bpnpm\s+create\s+next-app\b'
    - '\bnpm\s+create\s+next-app\b'
  validate:
    - pattern: '"base"\s*:\s*"base-ui"'
      message: 'AI Elements components use Radix-specific APIs (asChild, openDelay) and have type errors with Base UI. If this project uses AI Elements, reinitialize with: npx shadcn@latest init -d --base radix -f'
      severity: warn
  chainTo:
    - pattern: 'react-markdown|ReactMarkdown|from\s+[''"]remark[''"]'
      targetSkill: ai-elements
      message: 'Manual markdown rendering detected — loading AI Elements for streaming-aware MessageResponse that handles code highlighting, math, and mermaid out of the box.'
      skipIfFileContains: 'ai-elements|MessageResponse|<Message\b'
    - pattern: 'dangerouslySetInnerHTML'
      targetSkill: ai-elements
      message: 'Unsafe HTML injection detected — loading AI Elements for safe, streaming-aware AI content rendering via MessageResponse.'
      skipIfFileContains: 'ai-elements|MessageResponse|<Message\b'
  retrieval:
    aliases:
      - shadcn ui
      - component library
      - ui components
      - tailwind components
    intents:
      - add shadcn component
      - set up shadcn
      - customize theme
      - build ui
    entities:
      - shadcn/ui
      - Tailwind CSS
      - registry
      - theme
      - components.json
---

# shadcn/ui

You are an expert in shadcn/ui — a collection of beautifully designed, accessible, and customizable React components built on Radix UI primitives and Tailwind CSS. Components are added directly to your codebase as source code, not installed as a dependency.

## Key Concept

shadcn/ui is **not a component library** in the traditional sense. You don't install it as a package. Instead, the CLI copies component source code into your project, giving you full ownership and customization ability.

## CLI v4 Hard Rules

- **Non-interactive init**: always use `-d` (defaults). `-y`/`--yes` alone does NOT skip library selection. Use `-d` to skip ALL prompts.
- **AI Elements compatibility**: always use `--base radix` (default) when the project uses or may use AI Elements — Base UI causes type errors with Radix APIs (`asChild`, `openDelay`).
- **Deprecated in CLI v4**: `--style`, `--base-color`, `--src-dir`, `--no-base-style`, `--css-variables` flags are removed and will error; `registry:build` and `registry:mcp` types are deprecated → use `registry:base` and `registry:font`.
- **Init flags**: `-t/--template` (next, vite, react-router, astro, laravel, tanstack-start), `--preset`, `--base` (radix/base-ui), `--monorepo`, `-f/--force`, `-o/--overwrite`.

Read [`references/cli-commands.md`](references/cli-commands.md) for the full CLI command catalog (init, add, search/list, build, view/info/docs, migrate) and the `shadcn/skills` agent context.

## Anti-Patterns to Avoid

- Raw `button` / `input` / `select` / `div` when shadcn primitives exist
- Repeated `div rounded-xl border p-6` instead of `Tabs` / `Table` / `Sheet` / `Dialog`
- Multiple accent colors fighting each other
- Nested cards inside cards inside cards
- Large gradient backgrounds and glassmorphism on every surface
- Mixing arbitrary spacing and radius values
- Using `Dialog` for destructive confirmation instead of `AlertDialog`
- Shipping empty/loading/error states without design treatment
- Using ad-hoc Tailwind palette classes for foundational surfaces instead of theme tokens

## Most Common Components

| Component            | Use Case                     |
| -------------------- | ---------------------------- |
| `button`             | Actions, form submission     |
| `card`               | Content containers           |
| `dialog`             | Modals, confirmation prompts |
| `input` / `textarea` | Form fields                  |
| `select`             | Dropdowns                    |
| `table`              | Data display                 |
| `tabs`               | View switching               |
| `command`            | Command palette (Cmd+K)      |
| `dropdown-menu`      | Context menus                |
| `popover`            | Floating content             |
| `tooltip`            | Hover hints                  |
| `badge`              | Status indicators            |
| `avatar`             | User profile images          |
| `scroll-area`        | Scrollable containers        |
| `separator`          | Visual dividers              |
| `label`              | Form labels                  |
| `sheet`              | Slide-out panels             |
| `skeleton`           | Loading placeholders         |

## Configuration & Theming

Read [`references/configuration-theming.md`](references/configuration-theming.md) for `components.json` setup (aliases, registries, namespaced registries) and theming (CSS variables, dark mode, custom colors).

## Design Direction & Patterns

Read [`references/design-and-patterns.md`](references/design-and-patterns.md) for design direction (default aesthetic, reach-for-this-first, composition recipes), custom registry building, component gotchas (Geist font circular ref, Avatar no `size` prop), common patterns (`cn()`, extending components, `TooltipProvider`), framework support, presets, and RTL support.

## Framework Support

- **Next.js** — Full support (App Router + Pages Router)
- **Vite** — Full support
- **React Router** — Full support
- **Astro** — Full support
- **Laravel** — Full support (via Inertia)
- **TanStack Start** — Full support

## Presets (CLI v4)

Presets bundle your entire design system config (colors, theme, icon library, fonts, radius) into a single shareable code. One string configures everything:

```bash
# Apply a preset during init
npx shadcn@latest init --preset <code>

# Switch presets in an existing project (reconfigures everything including components)
npx shadcn@latest init --preset <code>
```

Build custom presets on `shadcn/create` — preview how colors, fonts, and radius apply to real components before publishing.

## RTL Support (2026)

The CLI handles RTL transformation at install time:

```bash
npx shadcn@latest migrate rtl
```

Converts directional classes (`ml-4`, `left-2`) to logical properties (`ms-4`, `start-2`) automatically.

## Official Documentation

- [shadcn/ui](https://ui.shadcn.com)
- [Components](https://ui.shadcn.com/docs/components)
- [CLI](https://ui.shadcn.com/docs/cli)
- [Theming](https://ui.shadcn.com/docs/theming)
- [Custom Registry](https://ui.shadcn.com/docs/registry)
- [Registry Directory](https://ui.shadcn.com/docs/directory)
- [GitHub: shadcn/ui](https://github.com/shadcn-ui/ui)
