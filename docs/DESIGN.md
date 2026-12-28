# Design system

Dark first, with a light theme derived from the same roles. Tokens live in [src/ui/theme.css](../src/ui/theme.css), and components use tokens only.

## Colour

| Role | Dark | Light | Use |
| --- | --- | --- | --- |
| Background | `#0B0C10` | `#F5F6FA` | Page |
| Secondary background | `#111217` | `#ECEEF4` | Side panels, wells |
| Surface | `#16181F` | `#FFFFFF` | Cards |
| Elevated | `#1E2029` | `#FFFFFF` with shadow | Keys, menus, dialogs |
| Primary accent | `#5B9CF6` | `#1F5FD0` | Interactive elements |
| Secondary accent | `#A78BFA` | `#6B4BD6` | Secondary emphasis |
| Positive | `#34D399` | `#0A7A53` | Verified, success |
| Text | `#E8EAF0` | `#14161D` | |
| Secondary text | `#8B90A0` | `#555B6E` | Labels, metadata |
| Muted | `#4A4F63` | `#A3A9BA` | Decoration and disabled states only |
| Border | `rgba(255,255,255,.07)` | `rgba(15,18,30,.10)` | |

Two adjustments to the brief:

- **The light accents are darker, not the same hex values.** `#5B9CF6` on white has a contrast ratio below 3:1, which is too low for text and controls.
- **Muted text is not used for anything that must be read.** `#4A4F63` on `#0B0C10` is about 2.4:1. Readable labels use secondary text.

An error colour (`#F87171` dark, `#C02B2B` light) is added because the brief had none.

## Charts

Charts use two series colours: `--c1` (`#4A8AE8` dark, `#1F5FD0` light) for the data and `--c2` (`#D9569B` dark, `#C0267E` light) for a fitted curve or a second thing. Both pairs were checked for colour blindness and for contrast on the card surface. Text in a chart never takes a series colour. Each chart has one axis per direction, a tooltip, a legend when there are two series, and its numbers in a table on the same page.

## Feature boxes

The boxes on Home take one palette colour for each group: `--p0` to calculate and solve, `--p2` to draw, `--p5` for data and chance, `--p4` for advanced mathematics and programs. Only the icon and its tint are coloured. The name and the short description use text colours, so nothing depends on colour alone.

## Type

Syne for headings and workspace names, DM Sans for everything else, with tabular figures for numbers. Mathematics uses KaTeX's own fonts, because textbook notation depends on their metrics. Fonts are bundled, so the app works offline.

## Shape and motion

Cards have a 16px radius and controls 8px. Transitions take 200 to 300ms. The 1100px content width in the brief suits reading pages, such as Home; the graph and matrix workspaces use the full window, because their content is the canvas.

The gradient orbs and grid overlay sit behind the app shell at low opacity and never behind a graph or a matrix, where they would read as data. `prefers-reduced-motion` turns off motion.

## Layout

The app opens on Home, which shows real results from the engine and never a mock-up. A slim rail switches between the main workspaces, and people choose which ones it shows. The rest is on the All features page and in the menu bar, so that new features do not crowd the screen. A bar at the top accepts words anywhere. Under it, at the left, a title names the open feature, with the same name and icon as the menu. The title comes from `SPACES` in [src/state/pages.ts](../src/state/pages.ts), so a new feature gets one without more work. Home and All features have a headline of their own instead. Under 980px the menus are behind one Menu button. Under 1100px side panels stack, and in Statistics the data table comes first. Under 820px the rail moves to the bottom of the screen.

## Mathematics on screen

- Input is echoed in textbook notation, so the user sees how it was read.
- Exact and decimal forms appear together, with a label that says which is which.
- An error says what went wrong and, where possible, how to fix it.
