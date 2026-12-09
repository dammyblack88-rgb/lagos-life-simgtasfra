# ONE WORLD Integration Plan

**Master repository:** `dammyblack88-rgb/lagos-life-simgtasfra`  
**Protected baseline:** `main`  
**Integration branch:** `one-world-integration`  
**Reusable kit:** `dammyblack88-rgb/ONE-WORLD-REUSABLE-GAME-KIT`

## Decision

The existing Lagos game is the authoritative ONE WORLD project. The reusable kit is a source of optional tools and experiments, not a replacement game. All integration work must preserve existing gameplay, maps, assets, saves, launch flow, and mobile controls.

## Compatibility guardrails

- The game currently uses Three.js `0.113.0`, Cannon.js, TypeScript `3.9.9`, and Webpack 4.
- The kit's `playable/index.html` uses a separate Three.js `0.180.0` browser scene. Do not copy that scene or its dependency into the game runtime.
- Adapt useful ideas to the existing engine and APIs. Avoid introducing a second renderer, second input loop, or parallel asset loader.
- Keep the existing `AssetLoader`, `LagosGLBLoader`, `RealLagosChunkBuilder`, `LagosSurfaceTextures`, `GraphicsTierManager`, character controller, vehicle seats, and procedural fallbacks as the source of truth.
- Preserve the offline map packs and their attribution/licensing. Do not claim they are a complete or survey-accurate digital twin of Lagos.
- Do not remove or silently disable any existing feature, save data, story content, or controls.

## Repository inspection baseline

The inspected default branch contains:
- Offline district packs for Maryland, Oshodi, Surulere, and Third Mainland Bridge.
- Existing streamed Lagos world construction and road graph support.
- Existing Three.js/Cannon.js character physics, animation mixer, vehicle entry and seat systems.
- Existing Danfo, Keke, taxi, Nigerian character, building, road, and street-prop GLB assets.
- Existing PBR-capable surface textures and graphics tiers.
- Existing story, save, HUD, mobile touch, traffic, pedestrian, smart-object, and world systems.

These are repository-level observations. Runtime behavior, build health, and performance on the target Intel HD 530 computer have not yet been verified in this integration pass.

## Integration sequence

### Gate 1 — Protect and baseline
- Work only on `one-world-integration` until changes are reviewed.
- Keep `main` unchanged.
- On the target workstation, install from the existing lockfile and run the current build and asset verification before changing gameplay.
- Record any pre-existing build failures separately from new failures.

### Gate 2 — Select one focused improvement
- Choose a specific existing system after inspecting its full implementation and callers.
- Prefer completing an existing partial feature over adding a duplicate system.
- Make the smallest modular change compatible with the current TypeScript and Three.js versions.
- Keep procedural fallbacks and low-end graphics settings.

### Gate 3 — Verify
- Run `npm run build` and relevant existing tests.
- Run `npm run verify:assets` when asset manifests or models change.
- Perform a browser smoke test for the affected flow.
- Measure performance on the actual target hardware before making FPS claims.
- Report changed files, commands, results, and remaining limitations.

### Gate 4 — Review before merge
- Review the diff against the protected baseline.
- Do not merge to `main` until the user approves and the build and smoke checks pass.

## Cost and asset rules

- No paid APIs, subscriptions, cloud services, token top-ups, or new spending without explicit approval.
- Prefer existing assets and original procedural work.
- Record source and license for every newly imported model, texture, sound, or other distributable asset. Quarantine assets with unclear rights.
- Keep generated builds, caches, and temporary map downloads out of source control.

## Immediate next engineering target

After the baseline build is run locally, inspect the current character and vehicle interaction flow end-to-end. Identify the highest-impact incomplete player experience in the existing Maryland slice, then implement one focused improvement without replacing the established controller, animation, physics, or vehicle systems.
