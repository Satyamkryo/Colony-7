# Panel
The two surfaces of the game UI: cream for menus you open, navy for screens that live in the colony.

- `.c7-panel` — `cream-50`, 3px `ink-900` border, `radius-lg`, `shadow-panel`. Shop, result card, settings, Vela's box.
- `.c7-panel--hud` — `navy-900`, `navy-950` border, `shadow-hud`. Town board, system bars, forecast, Crew of the Day.
- Title: `.c7-panel__title` in the `title` style with an `icon-md` icon.
- Padding `space-4` on phones, `space-5` on desktop. Never nest a panel in a panel; use `cream-100` / `navy-800` rows instead.
- Consumer provides: the content and close control.