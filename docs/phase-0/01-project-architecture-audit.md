# Phase 0 — Project and Architecture Audit

**Audit date:** 2026-12-07
**Scope:** Read-only inspection of the current checkout; no application-code
changes or dependency installation.

## Summary

This checkout is an existing browser-rendered Lagos game built on the
Sketchbook Three.js/Cannon.js engine. It is not a blank world-factory starter
and does not need an engine migration for the requested asset work. The
repository already has a game runtime, streamed Lagos districts, an asset
manifest, a local asset-factory pipeline, and procedural fallbacks.

The supplied `SimeonJr-World-Factory-Starter` attachment could not be inspected:
the provided Windows download path reported `ENOENT`, and the corresponding
`/mnt/c` path is not mounted in this Codespace. The prompt did not enumerate
the expected six document filenames, so this audit set uses six explicit
project, machine, toolchain, asset, licensing/operations, and planning
categories.

## Architecture observed

| Area | Finding |
|---|---|
| Runtime | TypeScript browser game, Three.js 0.113.0, Cannon.js source vendored at `src/lib/cannon/cannon.js`, and Webpack 4.46.0. Webpack aliases the `cannon` import to the local source. |
| World | Lagos OSM-derived data exists for Oshodi, Maryland, Surulere, and a bounded Third Mainland Bridge corridor. The world uses a 3×3 streamed chunk window; this is not a complete Lagos, Nigeria, or global map. |
| Rendering | Ultra PBR is the launch default; Dev Mode remains available. The browser device performs the actual WebGL rendering when using a forwarded Codespaces preview. |
| Assets | Runtime GLBs are indexed through `public/MANIFEST/world_manifest.json`; procedural visuals and physics remain fallback/authority for multiple systems. |
| Factory | `tools/asset_factory/auto_pipeline.py` and `watch_factory.ps1` provide a GLB processing/publishing path, but the expected raw input folders and Blender executable are absent in this checkout/environment. |
| Feature status | `docs/ONE_WORLD_FEATURES.md` is the current feature-status reference; it explicitly marks geographic breadth and several major systems as partial or planned. |

## Repository state

The worktree was already dirty before this Phase 0 task, including application,
documentation, launcher, and Draco-decoder files from earlier work. Those
changes were preserved. This task adds audit documentation only.

## Phase 0 boundary

No source/application code, configuration, model, or dependency was changed.
This audit makes no claim that the unavailable starter archive has been
reviewed or that target-device performance has been measured.
