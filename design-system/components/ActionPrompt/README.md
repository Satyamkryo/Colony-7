# ActionPrompt
The bubble that appears over a building, robot or crate when the player walks close.

- Cream pill, `radius-pill`, 3px `ink-900` border, pointer at the bottom aimed at the object.
- Content: one `icon-lg` icon, one line in `body-l` ("Power Station is failing"), one small line with severity and the verb.
- At the same time the round action button (Button `--round`) appears bottom-right; tapping either starts the job.
- Only one prompt at a time: the nearest object wins. Fade in over 150ms, out when the player walks away.
- Never put instructions here; the job screen explains itself.