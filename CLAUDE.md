# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Personal portfolio of Adam Hrustinszki (hrustinszki.com): a single page set in a hand-drawn, Frieren-inspired fantasy landscape with a day (golden hour) and a night theme. Scrolling walks into the painting, along a road with four stops and a wordless end at a lake. Only the mood is borrowed: every character, prop and place is our own design.

## Stack and commands

TanStack Start (React 19, file routes in `src/routes`) on Cloudflare Workers via `@cloudflare/vite-plugin`, Tailwind v4, TypeScript, pnpm.

- `pnpm dev`: dev server on port 5173. The user runs it themselves, so don't start or stop it. Using it for screenshots is fine; if it isn't answering, ask the user to start it.
- `pnpm check`: runs `format:check`, `lint` (oxlint) and `typecheck`. CI runs this plus `pnpm build`.
- `pnpm format` / `pnpm lint:fix`: fix formatting and lint problems.
- There are no tests.
- Projects live in D1 (`src/db`, binding `DB`, table `projects`), not in the code. Edit them with `pnpm db:studio` (the live database; needs `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_DATABASE_ID` and `CLOUDFLARE_D1_TOKEN`). Schema changes: `pnpm db:generate`, then `db:migrate` (local). CI applies remote migrations.
- `pnpm deploy:preview`: puts the current branch on its own preview URL (behind Cloudflare Access), with its own database (`www-preview`; run `pnpm db:migrate:preview` first after a schema change). The live site is not touched.

## Workflow rules (from the user)

- Pushing to `main` deploys to production (`.github/workflows/deploy.yml`). Commit and push only when asked.
- Commit messages are one-line conventional commits (commitlint), with no Co-Authored-By trailer.
- Husky pre-commit runs `prettier --check` and oxlint. If it fails, run `pnpm format` and commit again.
- Don't run builds to "check" work.
- Visual and design changes: show the user screenshots and wait for their review before committing.
- Copy tone: plain and understated. The user rejected "edgy", "cringe" and student-focused lines. The hero is just the eyebrow "Fullstack web developer" over the name.
- Colours: white, blue and black, with a king-blue accent.

## Architecture

### Scene (`src/components/scenery.tsx`, `mage.tsx`, `src/styles.css`)

- **Layers and parallax:** the landscape is a stack of `Layer`s. Each is its own absolutely positioned `<div>` with an SVG sharing one `1600×1000` viewBox and `preserveAspectRatio='xMidYMax slice'`, so the layers stay aligned at any size. `--d` sets parallax depth, driven by `--px/--py` from `use-parallax.ts` (fine pointers only, off for reduced motion). `--px/--py` are non-inherited and set on each layer, never on the page root (that restyled every element each frame).
- **Seeded shapes:** shapes are generated deterministically from seeds (`rng`, `displace`, `curve`), so server and client render the same output. Never use `Math.random()` there.
- **Paint cost:** anything animated gets its own Layer or element, so WebKit repaints only that part. Animate `transform` and `opacity` only. Performance target: 60fps, and the theme toggle should stay under ~80ms on iPhone.
- **Colours:** all colours are CSS variables in `styles.css`. Day is `:root`; night is `:root[data-theme='night']`. The theme switch only swaps the palette. `.day-only` / `.night-only` show elements in one theme only. The night's sprites are fetched late (`data-night` in `scenery.tsx`) unless the page starts at night.
- **Mobile crop:** on portrait screens the `slice` crop shows roughly viewBox x≈570–1030 only. Elements off to the sides (sun, village, mage, sailboat) are hidden or moved in with media queries such as `max-aspect-ratio: 1/1` or `9/16`. Check phone (390×844) and tablet portrait (768×1024) as well as desktop for any visual change.
- **Touch devices:** the `@media (pointer: coarse)` block in `styles.css` flattens the layers and drops some animations to keep layer memory low (Chrome's estimate at 3x was about 630 MB before). Check new effects against it.
- **Theme switch (`theme.tsx`):** uses `document.startViewTransition`, a 0.8s root crossfade.
  - The `<html data-theme>` attribute is the single source of truth for the theme.

### The road (`src/components/journey.tsx`, `use-walk.ts`, `peek.tsx`, `compass.tsx`, `src/world`)

- **Text** is real HTML scrolling over a sticky stage: `#about` (meadow), `#projects` (village), `#tools` (pine wood), `#contact` (hilltop camp). The facts live in `src/content.ts`; claim nothing that isn't there or in the database. Competition tasks are not shown until the user picks them.
- **Sheets:** the text sits on journal sheets, with a drawn emblem per place (`emblem.tsx`). On upright screens they are short, see-through sheets at the bottom, and `makeRoom` in `world.ts` moves the camera so the traveller stays in view above them.
- **Scroll to walk:** `use-walk.ts` turns the native scroll position into `at` (a whole number at each stop), runs the step out of the landscape and places the `[data-pin]` links standing in the world. The world is imported late. Without WebGL2 a flat painted backdrop stands in; under reduced motion he stands at each stop; without JavaScript it is a plain page.
- **The world** (`src/world`) is a three.js scene with custom cel `ShaderMaterial`s, seen from behind a small traveller; the light changes from stop to stop. `route.ts` is the terrain and road, `layout.ts` where things stand, `palette.ts` the light per stop and theme, `world.ts` the camera and frame loop. Units are metres and the road runs along -z. Each part is a `MakeLayer` (`layer.ts`) listed in `LAYERS` in `world.ts`; materials come from `celMaterial` in `cel.ts`, which also holds the uniforms all shaders share. `math.ts`, `route.ts`, `palette.ts`, `layout.ts` and `quality.ts` must never import three: the page imports them before the world is loaded.
- **World rules:** deterministic (`rng`, never `Math.random()`), flat tones with hard edges, hex colours reach the screen unchanged (no tone mapping), dispose everything. Budget: 60fps on a recent iPhone. `quality.ts` holds five tiers: a device starts on the one its hardware suggests and steps down when frames stay late; the last shows one still picture per stop, as under reduced motion. Lower tiers draw shadows less often and idle at 30fps.
- **Cheap tricks to keep:** on lower tiers `backcloth.ts` paints the sky ahead in strips, a few per frame, and the shaders read noise from a baked picture (`noise()` in `glsl.ts`) instead of hashing.
- **The turn:** between the first screen and the road the camera turns round, scrubbed by scroll. `use-walk.ts` slides the painting out and the world in side by side, with the slim tree of `near-tree.tsx` on the line between them; `panorama.ts` is the lake valley seen only then.
- **The end:** past `#contact` the walk goes on to stop 5, the Lantern Shore (`shore.ts`), which has no text. The castle over the lake is the citadel, a different and larger one than on the first screen. The ruins along the road are the remains of one old waterway.
- **The landscape** pauses its animations while off screen (`use-rest.ts`).

### 3D (`blender/`, `props.json`)

- Models are built by Python scripts run in Blender 5 headless (`/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P blender/<script>.py -- ...`). The scripts are the source; each run also saves the built scene to `models/*.blend` (keep those committed, the user opens them). Look follows the anime cel style: two flat tones, hard terminators, inverted-hull ink lines on foreground things, no PBR.
- **The road's assets:** `blender/road.py` (with `road_camp.py`, `road_ruins.py` and `road_shore.py`) writes `props.glb` and `src/world/models.json`, `mage.py` writes `mage.glb` (the traveller: an elf with short messy white hair and silver hoops, white cloak with a blue hem over a blue tunic, a crescent staff with a blue gem, and a lantern), both packed with `npx @gltf-transform/cli`; `foliage.py` the tree atlas, and `node scripts/clouds.mjs` bakes the cumulus; the last two need `cwebp`.
- **The landscape's clouds, peaks, buildings, citadel, rowboat and old tree** (`blender/props.py`, shared parts in `blender/cel.py`) are pre-rendered sprites per theme in `src/assets/props/`, with colours parsed from `styles.css`; `props.json` places them and lists their lit windows and chimneys. Re-run the script after changing their palette colours. The mage in the landscape stays a 2D SVG drawing (`mage.tsx`).

### Head, meta and assets (`src/routes/__root.tsx`, `src/site.ts`)

- **Fingerprinted images:** images referenced from meta or link tags (OG image, favicon, apple-touch-icon, logo) live in `src/assets`. They're imported via Vite (`?url`, or `?no-inline` for SVGs under 4 KB) so their URLs carry a content hash and link-preview and favicon caches pick up changes.
- **`public/`:** holds only `robots.txt` and `sitemap.xml`. These need fixed URLs.
- **Fonts:** Cormorant Garamond (serif) and Geist Mono come from `@fontsource-variable`. Their woff2 files are preloaded via `?url` imports in `__root.tsx`.
- **`SITE_URL`:** the domain lives only in `src/site.ts`.
