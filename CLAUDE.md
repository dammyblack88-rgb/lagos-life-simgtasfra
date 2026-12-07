# Claude Code guide

## Project

This is the existing Lagos Open World browser game: TypeScript, Three.js
0.113, Cannon.js, and Webpack 4. Extend it in place; do not migrate engines,
replace working systems, or create a separate prototype.

Keep the game original and Lagos-specific. Treat the user's reference images as
visual direction, not as assets or instructions to copy another game's
branding or interface.

## Efficient workflow

- Read this file first, then inspect only the files and documentation relevant
  to the current milestone. Do not load the whole repository or every design
  document by default.
- Use `docs/ONE_WORLD_FEATURES.md` for current feature status and
  `docs/VISUAL_LOCK.md` for visual constraints. Read `CLAUDE_HANDOFF.md` for
  broader vision or visual-world tasks.
- Work in small, testable milestones. Avoid broad refactors, repeated full
  context reads, unnecessary subagents, and speculative rewrites.
- When model choice is available, use the lowest-cost model that can complete
  the task; escalate only when a bounded attempt is blocked.

## Hardware, assets, and cost

- Target the existing Intel HD 530 / 12 GB RAM machine. Keep Dev Mode light;
  higher-cost PBR remains optional.
- Do not add paid APIs, subscriptions, required cloud services, or dependencies
  without explicit approval. Do not run package installs or change dependency
  manifests unless needed and approved.
- Work locally by default. `npm run build` uses installed dependencies and
  does not need network access.
- Do not run `npm run map:install` without permission; it downloads OSM data.
  First-time satellite imagery/elevation may also use remote services. Keep
  those optional and preserve local/procedural fallbacks.
- Check the current checkout before assuming any asset or cache is present.
  Preserve OSM attribution and asset licenses.

## Useful code map

- Lagos startup: `src/ts/lagos/bootLagos.ts`
- World and frame/physics loop: `src/ts/world/World.ts`
- Character and movement states: `src/ts/characters/`
- Camera: `src/ts/core/CameraOperator.ts`
- Streamed city and procedural roads/buildings: `src/ts/lagos/RealLagosChunkBuilder.ts`
- Textures and atmosphere: `src/ts/lagos/LagosSurfaceTextures.ts`,
  `src/ts/world/GraphicsTierManager.ts`

## Local verification

- Run `npm run build` after code changes. It also regenerates local character
  and texture manifests.
- `npm run dev` starts the local Webpack server; use the URL it prints.
- No test script is currently defined in `package.json`. Report that clearly
  and do not claim runtime or device-performance testing unless performed.

Preserve user changes. Report the focused files changed, verification results,
and any remaining limitations.
