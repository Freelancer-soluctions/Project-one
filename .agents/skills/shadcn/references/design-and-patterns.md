# Design Direction, Patterns, Registry, and Gotchas

## Design Direction for shadcn on Vercel

shadcn/ui is not only a component source generator. In the Vercel stack it is the default interface language. Do not stop at "the component works." Compose pages that feel deliberate, high-signal, and consistent.

### Default aesthetic for product UI

- Prefer style: `new-york` for product, dashboard, AI, and admin surfaces.
- Default to dark mode for dashboards, AI apps, internal tools, settings, and developer-facing products. Use light mode only when the product is clearly content-first or editorial.
- Use Geist Sans for interface text and Geist Mono for code, metrics, IDs, timestamps, commands.
- Prefer zinc, neutral, or slate as the base palette. Use one accent color through `--color-primary`.
- Build core surfaces from tokens: `bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, `ring-ring`. Avoid ad-hoc hex values.
- Keep radius consistent. The default `--radius: 0.625rem` is a strong baseline.
- Use one density system per page: comfortable (`gap-6` / `p-6` / `text-sm`) or compact (`gap-4` / `p-4` / `text-sm`).
- Keep icons quiet and consistent. Lucide icons at `h-4 w-4` or `h-5 w-5`.

### Reach for this first

| Use case                   | Reach for this first                               | Why                                                                            |
| -------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------ |
| Settings page              | `Tabs` + `Card` + `Form`                           | Clear information grouping with predictable save flows                         |
| Data dashboard             | `Card` + `Badge` + `Table` + `DropdownMenu`        | Covers summary, status, dense data, and row actions without custom shells      |
| CRUD table                 | `Table` + `DropdownMenu` + `Sheet` + `AlertDialog` | Supports browse, act, edit, and destructive confirmation in a standard pattern |
| Auth screen                | `Card` + `Label` + `Input` + `Button` + `Alert`    | Keeps entry flows focused and gives errors a proper treatment                  |
| Global search              | `Command` + `Dialog`                               | Fast keyboard-first discovery with an established interaction model            |
| Mobile nav                 | `Sheet` + `Button` + `Separator`                   | Provides a compact navigation shell that adapts cleanly to small screens       |
| Detail page                | header + `Badge` + `Separator` + `Card`            | Balances hierarchy, metadata, and supporting content without over-nesting      |
| Filters                    | `Card` sidebar + `Sheet` + `Select`                | Works for persistent desktop filters and collapsible mobile controls           |
| Empty/loading/error states | `Card` + `Skeleton` + `Alert`                      | Gives non-happy paths a designed surface instead of placeholder text           |

### Composition recipes

- Settings page: `Tabs` + `Card` per group + `Separator` + save action
- Admin dashboard: summary `Card`s + filter bar + `Table`
- Entity detail: header + status `Badge` + main `Card` + side `Card` + `AlertDialog` for destructive
- Search-heavy: `Command` for quick find, `Popover` for pickers, `Sheet` for mobile filters
- Auth/onboarding: centered `Card` + social `Separator` + inline `Alert` for errors
- Destructive flows: `AlertDialog` (not `Dialog`) for confirmation

### Anti-patterns to avoid

- Raw `button` / `input` / `select` / `div` when shadcn primitives exist
- Repeated `div rounded-xl border p-6` instead of `Tabs` / `Table` / `Sheet` / `Dialog`
- Multiple accent colors fighting each other
- Nested cards inside cards inside cards
- Large gradient backgrounds and glassmorphism on every surface
- Mixing arbitrary spacing and radius values
- Using `Dialog` for destructive confirmation instead of `AlertDialog`
- Shipping empty/loading/error states without design treatment
- Using ad-hoc Tailwind palette classes for foundational surfaces instead of theme tokens

## Building a Custom Registry

Create your own component registry to share across projects.

### Registry Types (CLI v4)

| Type            | Purpose                                                                |
| --------------- | ---------------------------------------------------------------------- |
| `registry:ui`   | Individual UI components                                               |
| `registry:base` | Full design system payload — components, deps, CSS vars, fonts, config |
| `registry:font` | Font configuration as a first-class registry item                      |

### 1. Define registry.json

```json
[
  {
    "name": "my-component",
    "type": "registry:ui",
    "title": "My Component",
    "description": "A custom component",
    "files": [
      {
        "path": "components/my-component.tsx",
        "type": "registry:ui"
      }
    ],
    "dependencies": ["lucide-react"]
  }
]
```

### 2. Build

```bash
npx shadcn@latest build
# Outputs to public/r/my-component.json
```

### 3. Consume

```bash
npx shadcn@latest add https://your-domain.com/r/my-component.json
```

## Component Gotchas

### `shadcn init` Breaks Geist Font in Next.js (Tailwind v4)

`shadcn init` rewrites `globals.css` and may introduce `--font-sans: var(--font-sans)` — a circular self-reference that breaks font loading. Tailwind v4's `@theme inline` resolves CSS custom properties at **parse time**, not runtime — so even `var(--font-geist-sans)` won't work because Next.js injects that variable via className at runtime.

**The fix**: Use literal font family names in `@theme inline`:

```css
/* In @theme inline — CORRECT (literal names) */
--font-sans: 'Geist', 'Geist Fallback', ui-sans-serif, system-ui, sans-serif;
--font-mono: 'Geist Mono', 'Geist Mono Fallback', ui-monospace, monospace;

/* WRONG — circular, resolves to nothing */
--font-sans: var(--font-sans);

/* ALSO WRONG — @theme inline can't resolve runtime CSS variables */
--font-sans: var(--font-geist-sans);
```

**After running `shadcn init`**, always:

1. Replace font declarations in `@theme inline` with literal Geist font names (as shown above)
2. Move the font variable classNames from `<body>` to `<html>` in `layout.tsx`:

```tsx
// layout.tsx — font variables on <html>, not <body>
<html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
  <body className="antialiased">
```

### Avatar Has No `size` Prop

The shadcn Avatar component does **not** accept a `size` variant prop. Control size with Tailwind classes:

```tsx
// WRONG — no size variant exists
<Avatar size="lg" />  // ❌ TypeScript error / silently ignored

// CORRECT — use Tailwind
<Avatar className="h-12 w-12">
  <AvatarImage src={user.image} />
  <AvatarFallback>JD</AvatarFallback>
</Avatar>

// Small avatar
<Avatar className="h-6 w-6"> ... </Avatar>
```

This applies to most shadcn components — they use Tailwind classes for sizing, not variant props. If you need reusable size variants, add them yourself via `cva` in the component source.

## Common Patterns

### cn() Utility

All shadcn components use the `cn()` utility for conditional class merging:

```ts
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
```

### Extending Components

Since you own the source code, extend components directly:

```tsx
// components/ui/button.tsx — add your custom variant
const buttonVariants = cva('...', {
  variants: {
    variant: {
      default: '...',
      destructive: '...',
      // Add custom variants
      success: 'bg-green-600 text-white hover:bg-green-700',
      premium: 'bg-gradient-to-r from-purple-500 to-pink-500 text-white',
    },
  },
});
```

### Wrapping with TooltipProvider

Many components require `TooltipProvider` at the root:

```tsx
// app/layout.tsx
import { TooltipProvider } from '@/components/ui/tooltip';

export default function RootLayout({ children }) {
  return (
    <html lang="en" className="dark">
      <body>
        <TooltipProvider>{children}</TooltipProvider>
      </body>
    </html>
  );
}
```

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
