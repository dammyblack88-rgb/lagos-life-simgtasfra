# ONE WORLD — AAA-Style Upgrade Handoff

You are working on the existing **ONE WORLD** game in this archive. Upgrade
its visual quality toward a polished, cinematic, AAA-inspired presentation
without restarting the project, switching engines, or replacing working
systems. Create an original visual identity; do not copy another game's art,
branding, characters, or interface.

## Read before editing

- `README.md`
- `docs/ONE_WORLD_FEATURES.md`
- `docs/VISUAL_LOCK.md`
- `src/ts/world/World.ts`
- `src/ts/lagos/RealLagosChunkBuilder.ts`
- `src/ts/lagos/LagosSurfaceTextures.ts`
- `src/ts/world/GraphicsTierManager.ts`
- `src/ts/world/LagosContactShadows.ts`

Treat the current source, offline map packs, story, and saved gameplay systems
as authoritative. Inspect existing code and keep changes focused and modular.
Do not delete, rename, replace, or silently disable existing systems.

## Protected gameplay and data

Preserve the current Three.js/Cannon.js browser game, including:

- Story chapters, opening sequences, cutscenes, dialogue, and save data.
- OSM map packs and runtime district selection for Oshodi, Maryland, Surulere,
  and Third Mainland Bridge.
- Traffic, pedestrians, vehicles, robbery/police interactions, HUD, phone,
  building, homes, business systems, and mobile touch controls.
- Existing chunk streaming, geometry/material lifetime, input, and physics.

The map packs are bounded OSM-derived samples, not a complete or surveyed
digital twin of Lagos. Do not claim exact citywide coverage.

This handoff originated from an upgrade archive, so its asset inventory may
not match the current checkout. Inspect the actual workspace before assuming
that `.git`, `node_modules`, map data, caches, or source models are present.
Treat the current files as authoritative; do not recreate or replace missing
assets based only on archive notes.

## Visual objective

Improve the existing Lagos world with carefully art-directed lighting,
atmosphere, reflections, surface detail, building variation, and camera
presentation. Use original/procedural assets or assets with clear licenses.
Keep materials coherent across districts and preserve recognizable Lagos
street character, signage, roads, vegetation, and architecture.

## Hardware and cost limits

- Target hardware: Intel Core i7-6700, 12 GB RAM, Intel HD Graphics 530 with
  128 MB VRAM; mobile devices also matter.
- Keep a lightweight Dev Mode and preserve the optional higher-quality tier.
  Treat 60 FPS as a target to profile, not a result to claim without testing.
- Prefer shared materials, procedural geometry, bounded texture sizes, chunk
  streaming, and inexpensive shadows. Avoid per-frame allocations and costly
  full-scene effects.
- Do not add paid APIs, subscriptions, required cloud services, or bloated
  dependencies. No required online map access.

## Implementation and verification

Make changes directly in this project's existing files and patterns. Do not
replace the repository with a demo or make a separate game. Keep changes
compatible with the existing TypeScript/Three.js versions. Run `npm run build`
after editing; fix errors caused by your changes. Report the exact files
changed, build/test results, any remaining limitations, and any assets whose
licenses need review. Do not claim browser/device performance or visual
verification unless you actually tested it.
