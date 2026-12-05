# Colony 7

**A cozy Mars colony that could fall apart overnight.**
Tagline: **A cozy little dome. What could go wrong?**

This is the design system for the Colony 7 game UI on Reddit (Devvit Web, three.js): colours, type, spacing, the chunky component kit and the icon set. Build every screen from these tokens and classes so the game feels like one place.

## What Colony 7 should feel like

- **Cozy, not grim.** Mars is dangerous, the colony is home. Warm cream panels, lush greens, golden light, a pink sky.
- **Chunky and touchable.** Thick ink outlines, solid bottom edges, big rounded shapes. Everything looks like you can press it, because on a phone you will.
- **Sci-fi with plants in it.** Teal tech accents sit next to leaves and flowers; neither wins.
- **Readable over a 3D world.** Every UI element sits on a solid panel (cream or navy) with a strong edge. Nothing floats as bare text over the scene.

## Content fundamentals

**Voice.** Short, warm, a little cheeky. The colony talks like a crew that likes each other. Vela (the colony director) carries the personality: dry, sarcastic, secretly caring, never swearing.

- Buttons are verbs, one or two words: *Repair*, *Deliver*, *Buy*, *Next job*.
- Prompts say what's wrong, then the verb: "Power Station is failing · tap to repair".
- Numbers are exact: "Power 22%", "+62 credits", "−12 maintenance tax".
- No walls of text. If an explanation needs more than one sentence, show it instead.
- Never about Reddit itself (no karma, no Snoo jokes). The colony is the subject.

Examples of Vela:
> "Look who's back. The colony survived without you. Barely."
> "Three stars. Don't let it go to your head."
> "Air's getting thick. If you start seeing things, that's the filters, not enlightenment."

## Visual foundations

### Colour
Two surfaces, one accent.

| Role | Token | Use |
|---|---|---|
| Menu surface | `cream-50` (wells `cream-100`, edge `cream-300`) | Shop, result card, Vela's box, settings |
| World surface | `navy-900` (rows `navy-800`, edge `navy-950`) | Town board, system bars, HUD |
| Accent | `teal-500` (edge `teal-700`, tint `teal-100`) | Primary buttons, active states, focus of attention |
| Text | `ink-900`, `ink-600` on cream; `on-navy`, `on-navy-muted` on navy | |
| Mars warmth | `mars-coral`, `mars-sky` | Vela's name plate, title/intro backgrounds, celebrations |
| Reward | `sun-400`, `sun-600` | Credits, stars |
| Life | `leaf-500`, `leaf-700` | Greenery, healthy states |
| Systems | `sys-power`, `sys-oxygen`, `sys-life`, `sys-network` | Each system's icon and identity |
| Faults | `fault-minor` → `fault-major` → `fault-critical` | Severity chips, warning beacons, low bars |

Rules:
- Text on `teal-500`, `sun-400`, `mars-coral`, `fault-minor` and `fault-major` is **`ink-900`**, never white. Only `fault-critical` takes light text (`on-navy`).
- Severity is always written as a word, never colour alone; the three fault colours also step down in lightness.
- `mars-rust` is for the outside ground and dust in the 3D scene, never for UI.
- No purple-blue gradients. The only gradient in the kit is the Holo name tag (a shop cosmetic).

### 3D world palette
The scene uses the same tokens: buildings `cream-50`/`cream-100` with `teal-500` trims, plants `leaf-500`/`leaf-700`, sky `mars-sky` by day, lamps and windows `sun-400` at night. Recolour every downloaded asset pack to this palette so mixed packs look like one colony.

### Type
- **Logo / big title moments: Pingsan** (`fonts/Pingsan/`, free for commercial use) — logo, splash, and rare headline moments like "Dome held!" or "Storm incoming". Capitals only, never for UI text or buttons. Use the logo files for the logo itself; don't retype it.
- **Display: Fredoka** (Google Fonts) for titles, buttons and numbers: `display-xl`, `display-l`, `title`, `button`, `number`.
- **Text: Nunito** (Google Fonts) for everything you read: `body-l` (Vela, prompts), `body`, `label` (uppercase), `caption`.
- Numbers always use tabular figures so counters don't jitter.
- Minimum on-screen text 12px; anything a player must act on is 15px or bigger.

### Shape and depth
- Borders are 3px `ink-900` on cream things, `navy-950` on navy things.
- Radius: `radius-sm` chips and bars, `radius-md` buttons and rows, `radius-lg` panels, `radius-pill` HUD counters, prompts, name tags.
- Depth is a **solid bottom edge**, not blur: `shadow-btn-primary`, `shadow-btn-cream`, `shadow-btn-danger`, `shadow-panel`, `shadow-hud`. Pressing removes 3px of edge and moves the button down 3px.

### Spacing and sizing
`space-1` 4 · `space-2` 8 · `space-3` 12 · `space-4` 16 · `space-5` 24 · `space-6` 32. Panels pad `space-4` on phones, `space-5` on desktop. Every tappable thing is at least `hit-target` (48px). Icons: `icon-sm` 20, `icon-md` 28, `icon-lg` 44. Joystick base `joystick` 132.

### Motion
Short and bouncy: 80ms press, 150ms prompt fade, 300–400ms bar fills, a little overshoot on panels sliding in. Nothing loops in the UI except warning beacons. Respect reduced-motion: drop bounces, keep fades.

## Logo
Files in `logo/` (see `logo/README.md`): a flat Mars with **COLONY 7** across it, thick ink outlines, Pingsan letters with a custom 7.
- `colony7-icon` — subreddit icon and app listing (name readable from ~128px)
- `colony7-mark` — Mars + 7 only, for anything under ~96px
- `colony7-wordmark` — transparent; splash and title screen
- `colony7-cover` — Devpost cover and video end card, with the tagline
Don't redraw, recolour, stretch or add effects. The template's Snoo splash art must be replaced by the wordmark.

## Iconography
16 chunky filled icons in **Icons**: thick `ink-900` outline (3px at 48px), rounded joins, flat fills from the palette, one small highlight. Drawn on a 48×48 grid; use at `icon-sm`, `icon-md`, `icon-lg`. They are full-colour SVGs, so don't recolour them in CSS; ask for a new variant instead. New icons follow the same recipe: one silhouette, one or two fills, one highlight, no text inside.

Set: power, oxygen, life-support, network, robot, crate, credits, streak, star, storm, alert, shop, comments, emote, sound, repair.

## Components
Plain HTML + CSS (`components/bundle.css`, classes prefixed `c7-`), no framework, so the game client can use them directly over the three.js canvas.

- Actions: **Button**
- Surfaces: **Panel**
- Colony: **SystemBar**, **FaultChip**, **ActionPrompt**, **ResultCard**
- Characters: **VelaDialog**
- Navigation: **HudBar**, **Joystick**
- Shop: **NameTag**

## How to use this in the game
1. Load the fonts (the `@import` at the top of `bundle.css`) and copy the token values into the client as CSS custom properties with the same names.
2. Copy `bundle.css` into the client and build UI with its classes.
3. Use the icons from the Icons group as files.
4. When something new is needed, build it from these tokens first; add a component here only once it's used in two places.

## Files in this folder
- `tokens.json` — source of truth for every token
- `tokens.css` — the same tokens as CSS custom properties + one class per text style. Load first.
- `components.css` — the component classes (`c7-*`). Load after tokens.css; it imports Fredoka and Nunito from Google Fonts.
- `components/<Name>/README.md` — guidelines; `preview.html` — reference markup (icons embedded inline)
- `icons/*.svg` — the 16 icons
- `logo/` — logo files (icon, mark, wordmark, cover)
- `fonts/Pingsan/` — logo font + licence
