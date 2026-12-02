# Design System: CerebroNexus

## 0. Scope & Guardrails

This is a visual refresh of an existing, working single-cell and spatial omics explorer, not a redesign. Every screen keeps its current information architecture: the left sidebar (logo, dataset selector, page list, preferences toggles), the page header (title + one-line description), the control strip (dropdowns such as Projection / Colour by / Group by), and the main plot or table area. Do not add, remove, rename, or reorder pages, controls, plots, or table columns. Do not invent data, metrics, gene names, or cell counts; reuse the exact labels and numbers already on the source screen. The refresh may only change color, typography, spacing, borders, radii, shadows, and the visual grouping of existing elements.

Taste dials: Creativity 6, Variance 4 (structure is fixed), Motion 3, Density 7.

## 1. Visual Theme & Atmosphere

A restrained research instrument. The data is the protagonist: plots, scatter clouds, and tables get the largest, calmest area, while chrome recedes into hairlines and quiet neutrals. The mood is a well-run lab notebook rendered by a precise tool, in the spirit of Linear and Observable: confident, quiet, dense without being cramped. Density is "Daily App Balanced, leaning dense" (7): compact control rows, tight table rows, minimal decorative padding, but never cramped touch targets. Motion is "Static Restrained" (3): state changes are short opacity/transform fades; nothing loops, nothing bounces.

## 2. Color Palette & Roles

One neutral family (warm zinc), one brand accent (the existing CerebroNexus orange). Plot categorical palettes are data colors and are out of scope: never recolor scatter points, bars, or legends.

- **Paper Canvas** (#F7F7F8) — App background behind all panels
- **Pure Surface** (#FFFFFF) — Panels, plot frames, tables, inputs
- **Inset Fill** (#F4F4F5) — Hover rows, inset wells, inactive segmented options
- **Pressed Fill** (#ECEBEB) — Pressed / selected neutral states
- **Hairline** (#ECECEC) — 1px structural dividers and panel borders
- **Control Stroke** (#E0E0E0) — Input, select, and button borders
- **Charcoal Ink** (#1C1C1E) — Primary text, headings, numbers
- **Muted Steel** (#6B6B70) — Secondary text, descriptions, axis labels
- **Faint Steel** (#8A8F98) — Tertiary metadata, placeholders (only on white)
- **Signal Orange** (#F97316) — The single accent: active sidebar item marker, primary button, focus ring, toggles "on", selected segment
- **Orange Wash** (#FFF4EC) — Background of the active sidebar item and selected chips
- **Deep Orange Text** (#A74308) — Orange text on light fills (AA contrast)
- **Error Red** (#DC2626), **Success Green** (#16A34A), **Warning Amber** (#D97706) — Status only, never decorative

The previous structural blue (#2F6FD6) is demoted to text links only. No second accent, no gradients on chrome, no purple, no neon.

## 3. Typography Rules

- **UI Sans:** Geist (fallback: -apple-system, "Segoe UI", sans-serif) — all labels, headings, body
- **Mono:** Geist Mono (fallback: "SF Mono", ui-monospace, Menlo) — every number in stat cards, table numeric columns, cell counts, percentages, gene IDs
- **Scale:** Page title 18px / 600 / -0.01em tracking; section title 13px / 600; body and controls 13px / 400 / 1.45 line height; metadata and axis labels 11.5px / 500 in Muted Steel; stat-card value 24px / 600 mono with tabular figures
- **Section labels:** sentence case, 11px / 600, Muted Steel, 0.02em tracking. No all-caps shouting labels except tiny legend keys.
- **Banned:** Inter, any serif, display sizes above 24px, gradient text.

## 4. Component Stylings

- **Sidebar:** Paper Canvas background with a single right hairline. Page items are 30px tall, 13px text, icon in Muted Steel. Active item: Orange Wash fill, Charcoal text, 2px Signal Orange bar on the left edge, 6px radius. Preferences sit at the bottom under a hairline with compact toggles.
- **Panels / Cards:** White, 1px Hairline border, 10px radius, no shadow (or the faintest 0 1px 2px rgba(17,17,26,0.04) when floating). Panel headers are a 36px row with section title left and actions right, separated from content by a hairline, not by extra padding.
- **Stat Cards (Data info):** Flat white tiles in one row, value in mono, label beneath in Muted Steel. No icons, no colored backgrounds.
- **Buttons:** 30px tall, 6px radius. Primary: Signal Orange fill, white text. Secondary: white fill, Control Stroke border. Ghost: text only. Active state translates 1px down. No glow.
- **Selects / Inputs:** 30px tall, label above in 11.5px Muted Steel, white fill, Control Stroke border, Signal Orange 2px focus ring at 30% opacity.
- **Segmented controls (Wide / Square, Panel shape):** Inset Fill track, white selected thumb with hairline border.
- **Tables:** 28px rows, zebra-free, hairline row dividers, sticky header in Inset Fill with 11.5px / 600 labels, numeric columns right-aligned mono. Inline bar cells keep data colors.
- **Legends / chips:** 22px pills, dot + label + mono count in Muted Steel.
- **Loaders:** Skeleton blocks in Inset Fill matching the plot frame. No spinners.
- **Empty states:** One sentence in Muted Steel plus the control that fills it.

## 5. Layout Principles

- Fixed left sidebar (~232px), fluid main column. Main content uses a 12-column grid with 16px gutters and 16px outer padding.
- Page header and control strip share one compact band at the top; controls align on a single baseline row.
- Plots take the largest panel and stretch to the available height. Secondary panels (composition, annotations) sit in an asymmetric split (8/4 or 7/5), never three equal cards.
- Spacing scale: 4, 8, 12, 16, 24. Prefer hairline dividers over extra whitespace to separate groups.
- Below 768px the sidebar collapses to a top drawer and panels stack in a single column; no horizontal scroll except inside wide tables.

## 6. Motion & Interaction

- Durations 120–200ms, ease-out. Only opacity and transform.
- Hover: background shifts to Inset Fill. Focus: orange ring. No perpetual animations, no staggered reveals, no parallax.

## 7. Anti-Patterns (Banned)

- Changing layout structure, adding new pages, panels, KPIs, or navigation
- Fabricated metrics, invented gene names, placeholder people, "Acme"/"John Doe"
- Recoloring data (scatter points, bars, legends)
- Emojis, Inter, serif fonts, pure black (#000000)
- Neon or outer-glow shadows, gradient headers, glassmorphism
- Heavy drop shadows or large (>14px) radii on dense panels
- All-caps "LABEL // YEAR" decoration, AI copy clichés ("Elevate", "Seamless", "Unleash")
- Three equal cards in a row as a layout device
