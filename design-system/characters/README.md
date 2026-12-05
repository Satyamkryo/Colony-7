# Default colonist
Shown for players who have no snoovatar (Reddit returns no avatar URL for them). Original artwork for Colony 7.

- `colonist-teal.png` — master image, transparent PNG, faces right (mirror for left, like snoovatars).
- Jumpsuit colour per player: pick from the 7 suit colours by hashing the username, so a player always gets the same colour. Recolour the teal jumpsuit AND the grey gloves in code: teal + dark-teal pixels hue-shift to the suit Main (shading preserved), grey glove pixels in the lower band take the suit Shade (luminance preserved); helmet, visor, belt and boots stay unchanged.

| Suit | Main | Shade |
|---|---|---|
| teal | #1fb5a8 | #0b6e68 |
| coral | #ff7a59 | #c9452c |
| sun | #ffc93c | #d99a12 |
| leaf | #4cbf5a | #2e8a45 |
| sky | #5fc9f3 | #2f8fbf |
| rose | #ff6f91 | #c94466 |
| violet | #a78bfa | #6f52c9 |

Rendered like snoovatars: pixelated, cut-out shape, blob shadow, no border.
