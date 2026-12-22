# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Personal portfolio of Adam Hrustinszki (hrustinszki.com): a single page set in a hand-drawn, Frieren-inspired fantasy landscape with a day (golden hour) and a night theme. Scrolling follows the road out of the landscape, over four hills with a stop on each.

## Stack and commands

TanStack Start (React 19, file routes in `src/routes`) on Cloudflare Workers via `@cloudflare/vite-plugin`, Tailwind v4, TypeScript, pnpm.

- `pnpm dev`: dev server on port 5173. The user runs it themselves, so don't start or stop it. Using it for screenshots is fine; if it isn't answering, ask the user to start it.
- `pnpm check`: runs `format:check`, `lint` (oxlint) and `typecheck`. CI runs this plus `pnpm build`.
- `pnpm format` / `pnpm lint:fix`: fix formatting and lint problems.
- There are no tests.
- D1 + drizzle is wired up (`src/db`, binding `DB`), but there are no tables yet. Use `pnpm db:generate`, then `db:migrate` (local). CI applies remote migrations when `drizzle/*.sql` exists.

## Workflow rules (from the user)

- Pushing to `main` deploys to production (`.github/workflows/deploy.yml`). Commit and push only when asked.
- Commit messages are one-line conventional commits (commitlint), with no Co-Authored-By trailer.
- Husky pre-commit runs `prettier --check` and oxlint. If it fails, run `pnpm format` and commit again.
- Don't run builds to "check" work.
- Visual and design changes: show the user screenshots and wait for their review before committing.
- Copy tone: plain and understated. The user rejected "edgy", "cringe" and student-focused lines. The hero is just the eyebrow "Fullstack web developer" over the name.
- Colours: white, blue and black, with a king-blue accent.

## Architecture

### Scene (`src/components/scenery.tsx`, `mage.tsx`, `relic.tsx`, `src/styles.css`)

- **Layers and parallax:** the landscape is a stack of `Layer`s. Each is its own absolutely positioned `<div>` with an SVG sharing one `1600×1000` viewBox and `preserveAspectRatio='xMidYMax slice'`, so the layers stay aligned at any size. `--d` sets parallax depth, driven by `--px/--py` from `use-parallax.ts` (fine pointers only, off for reduced motion). `--px/--py` are non-inherited and set on each layer, never on the page root (that restyled every element each frame).
- **Seeded shapes:** shapes are generated deterministically from seeds (`rng`, `displace`, `curve`), so server and client render the same output. Never use `Math.random()` there.
- **Paint cost:** anything animated gets its own Layer or element, so WebKit repaints only that part. Animate `transform` and `opacity` only. Performance target: 60fps, and the theme toggle should stay under ~80ms on iPhone.
- **Colours:** all colours are CSS variables in `styles.css`. Day is `:root`; night is `:root[data-theme='night']`. The theme switch only swaps the palette. `.day-only` / `.night-only` show elements in one theme only.
- **Mobile crop:** on portrait screens the `slice` crop shows roughly viewBox x≈570–1030 only. Elements off to the sides (sun, village, mage, sailboat) are hidden or moved in with media queries such as `max-aspect-ratio: 1/1` or `9/16`. Check phone (390×844) and tablet portrait (768×1024) as well as desktop for any visual change.
- **The book (`relic.tsx`):** an antique grimoire floating above a magic circle, seen from the point of view of a character holding it.
  - Its theme colours are `@property`-registered variables with transitions, so they ease during the theme switch.
- **Theme switch (`theme.tsx`):** uses `document.startViewTransition`, a 0.8s root crossfade.
  - The book is excluded from the snapshot with `view-transition-name: relic`, so it stays live during the fade instead of ghosting.
  - The `<html data-theme>` attribute is the single source of truth for the theme.

### The road (`src/components/journey.tsx`, `road.ts`, `walker.tsx`, the end of `styles.css`)

- **Hills:** four `Hill` sections (`#about`, `#projects`, `#tools`, `#contact`), each 1600×1000 units, stacked so each crest hides the foot of the one before. `--u` is one unit in CSS. `road.ts` holds the crests and the road; the road must leave one hill where it enters the next. Shared drawing helpers are in `draw.tsx`.
- **Sprites:** `<Sprite at tall>` stands a prop on its foot at `[x, y, scale]`; `tall` is the spot on portrait screens, which show only x≈580–1020 (`null` leaves it out). Stacking within a hill (`--z` + n): ground 1, sprites 2, mage 3, `front` sprites 4, text 5.
- **The mage** walks the road as the page scrolls (`walker.tsx`): `walk(at)` turns a distance in hills into a place, including climbing up behind each crest. Her sheet has one row per heading and one column per step; it must match `HEADINGS`, `STEPS` and `CELL` in `props.py`. The mage in the landscape fades out once she sets off. Lamps light as she passes. Under reduced motion she stands at the camp.
- **The landscape** pauses its animations while off screen (`use-rest.ts`).
- **Placeholders:** two notices on the project board say "Coming soon" until there are real projects.

### 3D (`blender/`, `grimoire-gl.ts`, `props.json`)

- Models are built by Python scripts run in Blender 5 headless (`/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P blender/<script>.py -- ...`). The scripts are the source; each run also saves the built scene to `models/*.blend` (keep those committed, the user opens them). Look follows the anime cel style: two flat tones, hard terminators, inverted-hull ink lines on foreground things, no PBR.
- **The book** (`blender/grimoire.py` → `src/assets/grimoire.glb`) is the old CSS book made solid: the same planes (covers, gilt page edges, pages, a two-half turning leaf) hinged at the spine at the same angles. `grimoire-gl.ts`, a small dependency-free WebGL2 renderer (no three.js), paints each plane with a canvas texture drawn just as the CSS painted it, and replays the CSS transforms, perspective and keyframes (hover, leaf, bend, shade-back; the ink fade under reduced motion). Colours come from the book's `@property` CSS variables, read only while a theme switch eases. Never read layout or CSS animation state per frame: it forces a full-page restyle.
  - Without WebGL it falls back to `src/assets/book-{day,night}.webp` (screenshots of the canvas at rest).
- **Clouds, peaks, buildings, everything along the road, the walking mage, the rowboat and the old tree** (`blender/props.py`, shared parts in `blender/cel.py`) are pre-rendered sprites per theme in `src/assets/props/`, with colours parsed from `styles.css`; `props.json` places them and lists their lit windows and chimneys. Re-run the script after changing their palette colours. The mage in the landscape stays a 2D SVG drawing (`mage.tsx`). Don't run the script twice at once: both runs write `props.json`.

### Head, meta and assets (`src/routes/__root.tsx`, `src/site.ts`)

- **Fingerprinted images:** images referenced from meta or link tags (OG image, favicon, apple-touch-icon, logo) live in `src/assets`. They're imported via Vite (`?url`, or `?no-inline` for SVGs under 4 KB) so their URLs carry a content hash and link-preview and favicon caches pick up changes.
- **`public/`:** holds only `robots.txt` and `sitemap.xml`. These need fixed URLs.
- **Fonts:** Cormorant Garamond (serif) and Geist Mono come from `@fontsource-variable`. Their woff2 files are preloaded via `?url` imports in `__root.tsx`.
- **`SITE_URL`:** the domain lives only in `src/site.ts`.
