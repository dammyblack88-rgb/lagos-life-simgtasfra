# Open-source pursuit pattern review

**Status:** Reviewed before implementation. Temporary source checkouts were
removed after the review.

This project keeps its existing MIT-licensed Sketchbook engine and Cannon.js
physics. The reviewed repositories informed design patterns only; no city,
model, character, texture, interface, or complete code module was copied into
ONE WORLD.

## Reviewed sources

| Repository | License checked | Pattern reviewed | ONE WORLD reuse |
|---|---|---|---|
| `joaonetovhc/grand-theg-auto-i` | MIT | 1–5 star heat timer, police car pursuit, on-foot pursuit, simple chase state | Existing 1–5 heat remains; modular pursuit behavior and bounded police cooldown were retained in Lagos-specific classes. |
| `pranshuparmar/neon-mayhem` | Apache-2.0 | Witnessed alarms, heat thresholds, line-of-sight search, last-known-position hunting | Adapted conceptually as distance/contact cooldown and last-seen position for walking officers; no Apache-licensed source was copied. |
| `preetanshmgohil-sketch/open-world-3d` | MIT code; third-party asset licenses remain separate | Escalating vehicle/police response and roadblocks | Existing procedural OSM route and vehicle tiers remain; no third-party models or names were imported. |
| `swift502/Sketchbook` | MIT | Character AI, vehicle controls, Cannon.js world loop | Already the current engine and remained authoritative. |

## Pattern integrated

`LagosGameplayManager` now distinguishes sustained police contact from the
time spent without a nearby pursuit unit. After the player leaves that
contact, the heat cooldown advances and one wanted star clears at its
bounded interval. `LagosPolicePursuit` accepts a last-seen search position;
when sight is lost, walking police switch to that position instead of
continuously steering at the live target.

This is not a full verified LOS system. It uses configured pursuit distances
and current character/vehicle positions. It does not raycast buildings or
weather occlusion, widen search rings over time, or make the vehicle-police
fleet search a separate last-seen position.

## Attribution and integration constraints

- Keep MIT notice and Sketchbook attribution in redistributed source.
- Apache-2.0 notice requirements apply only if Apache-licensed code or assets
  are copied; no such source was copied in this integration.
- Keep the current OSM/ODbL data licensing and attribution.
- Do not import GTA/VICE CITY names, assets, likenesses, music, or branding.
- Keep the existing procedural Lagos police, vehicles, court, and prison
  implementations rather than replacing the game with a reference clone.
