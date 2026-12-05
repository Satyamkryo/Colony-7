# SystemBar
One colony system's health on the town board: icon, name, fault chip, value and bar.

- Fill colour by health: `health-good` above 60, `fault-minor` 30–60 (`is-low`), `fault-critical` below 30 (`is-critical`).
- Fault chip (see FaultChip) shows only when the system has a fault; Network shows "View only" in v1.
- Value uses the `number` style with tabular numerals so bars don't jitter while recovering.
- Animate the fill width over ~400ms when it changes; a repair should visibly tick up.
- Consumer provides: system id, health 0–100, fault level.