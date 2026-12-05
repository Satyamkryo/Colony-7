# Button
Chunky, tactile buttons with a solid bottom edge that squash down when pressed.

**Variants**
- `.c7-btn` — primary action, `teal-500` with `ink-900` label (never white text on teal). Edge: `shadow-btn-primary`.
- `.c7-btn--cream` — secondary / cancel, `cream-50` with `shadow-btn-cream`.
- `.c7-btn--danger` — critical repairs only, `fault-critical` with `on-navy` label.
- `.c7-btn--round` — the 72px contextual **action button** bottom-right on mobile; holds one `icon-lg` icon.

**Rules**
- Minimum height `hit-target` (48px). Labels are one or two words, verb first: "Repair", "Deliver", "Buy".
- Pressed: move down 3px and shrink the edge to 2px; use `is-pressed` for touch.
- One primary button per panel. Disabled buttons drop the edge and use `cream-100`.
- Consumer provides: the label, an optional icon from Icons, the click handler.