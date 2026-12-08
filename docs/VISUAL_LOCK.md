# Visual Upgrade Lock

This note records the current procedural visual pass so later edits can extend
it without replacing existing ONE WORLD gameplay or offline map systems.

## Updated systems

- `src/ts/world/GraphicsTierManager.ts` provides four switchable atmosphere
  moods: golden hour, daylight, dusk, and neon night. Golden hour uses dusty
  amber `FogExp2`, a warm `#ffdfa8` directional sun, and a cool `#87a8d0`
  hemisphere sky fill. It builds a local equirectangular sky/reflection source,
  converts it to a PMREM only for Ultra PBR, and adjusts ACES exposure,
  district haze, sky lighting, and night lamps. The Lagos launcher now starts
  in Ultra PBR; Dev Mode remains available and keeps shadow maps off.
- `src/ts/lagos/LagosSurfaceTextures.ts` generates weathered asphalt, concrete,
  facade, terracotta-roof, and corrugated-metal-roof textures. Road detail
  includes cracks, aggregate, stains, and tire-wear bands. Shared facade
  albedo is plain weathered plaster, leaving windows and shopfronts to the
  existing instanced geometry. Five shared facade materials provide subtle
  per-building tint variation. Dev Mode stays at 512 px texture resolution;
  Ultra PBR uses up to 1024 px for albedo and 512 px for detail maps.
- `src/ts/lagos/RealLagosChunkBuilder.ts` extends the existing chunk queue with
  OSM-tagged named-place plaques and bus-stop headers, green highway boards,
  batched dusty black-and-white curbs on wider Maryland roads, and a shared
  steel gantry with a three-panel direction atlas beside a mapped bus stop,
  periodic police/LASTMA booths and shared procedural roadside ads for an
  energy drink, mobile service, cement supplier, and local shops, plus
  lightweight high-voltage pylon/wire geometry. Commercial footprints receive
  shared instanced shop signs; balcony slabs now have instanced metal grilles.
  Low-rise residential footprints now get
  shared, instanced rooftop water tanks with deterministic placement, giving
  compounds a familiar Lagos rooftop silhouette without per-building draw
  calls. Road median paint remains visible when an imported median model
  replaces the procedural curb; lane paint is muted and intermittently worn.
  Utility poles, market umbrellas, and billboard supports use shared geometry
  and instancing where practical; street-sign planes reuse geometry while
  keeping their individual text canvases. New roadside assets use bounded
  per-chunk placement and remain on the existing background-prop queue.
- `src/ts/world/World.ts` caps renderer and post-processing pixel ratio at
  1.25, including later graphics-tier changes, to bound integrated-GPU fill
  cost.
- `src/ts/lagos/ProceduralHuman.ts` adds restrained gait counter-rotation,
  changing elbow flex, and foot roll to the existing walk/run/sprint clips.
  These improve the existing procedural rig's motion but do not replace
  authored animation clips or make the characters photoreal.
- `public/models/` contains six Draco-compressed starter GLBs. The
  `public/MANIFEST/world_manifest.json` catalog also includes these and
  published factory assets. `AssetLoader` fetches and polls the manifest,
  preloads the starter models through Three.js GLTF/Draco loaders, and
  deduplicates streamed model loads. Danfo traffic, streamed road medians and
  NEPA poles, construction supplies, and selected manifest-tagged street
  assets use the models with procedural fallbacks. The Workshop and game
  resolve loaders and renderers against one Three.js module instance to keep
  decoded geometry renderable. Build scripts stage the Draco decoder files in
  `public/vendor/draco/`, with their Apache 2.0 license, so compressed GLBs
  work in development and static builds. Start
  `tools/asset_factory/watch_factory.ps1` to publish new local Blender GLBs
  from the factory input folders.
- `public/models/sedan_taxi.glb` is a supplied taxi-sedan visual, decimated to
  about 22,359 triangles and Draco-compressed. `AssetLoader` preloads it for
  ordinary civilian traffic; police and owned cars retain their existing
  visuals, while procedural vehicle physics, collision, and seat markers stay
  in place. The loader also preserves GLTF animation clips and uses
  `SkeletonUtils` when cloning models with skinned meshes.
- `src/ts/vehicles/NigerianLicensePlate.ts` creates front/rear 3D plate
  assemblies with canvas-rendered state headers and unique registrations.
  Private cars use blue lettering; Danfos and police vehicles use red. This is
  original procedural lettering/geometry, not a photograph or flat sprite.
- `src/ts/vehicles/DanfoBus.ts` keeps the supplied Danfo GLBs and their UVs
  intact, then adds cached weathered-yellow albedo, subtle normal, and
  roughness maps to UV-mapped yellow paint materials at runtime. Existing
  authored maps are preserved; models without a recognized yellow paint
  material or UV channel keep their original material. Procedural fallback
  paint uses the same detail maps.
- `src/ts/lagos/RealLagosChunkBuilder.ts` adds small, animated procedural boats
  to the OSM-tagged Third Mainland Bridge lagoon-water chunks. Boat geometry
  and materials are shared and persistent while their owning chunks are loaded;
  the existing 3×3 chunk queue disposes them with distant bridge chunks.
- `src/ts/world/GraphicsTierManager.ts` uses ACES filmic tone mapping with
  1.15 exposure for the default golden-hour mood. Dev Mode continues to disable
  real-time shadow maps and cap pixel ratio; the added facade details and signs
  use shared materials and instanced geometry.
- `src/ts/world/LagosStreetLifeAndStory.ts` adds Black Stallion Energy Drink to
  the roadside kiosk menu. Buying it deducts ₦450, restores 28 Energy, persists
  the life state, and refreshes the existing identity/HUD.
- `src/ts/world/LagosPauseMenu.ts` and `src/ts/world/World.ts` expose atmosphere
  selection in the existing pause-menu graphics/audio settings.
- The pause menu can enable an optional adaptive graphics scaler. It samples
  recent unscaled frame cadence, waits through warm-up/cooldown windows, then
  moves one tier at a time: below 30 FPS it steps down and above 50 FPS it can
  step up. Manual tier selection disables adaptation; Ultra PBR is the
  launcher and world startup default. This is a frame-cadence heuristic, not a
  GPU timer or a guarantee of smooth performance on every device.

## Constraints and truthfulness

- Keep the story controller, cutscenes, dynamic events, traffic, HUD, save
  state, and `map_packs/` intact. These visuals are extensions, not replacements.
- Runtime map geometry is supplied by the offline OSM packs. Named signs are
  shown only when the local OSM feature has a usable name and relevant tag.
- Maryland gantry placement follows the local OSM one-way main road near its
  mapped bus stop; its destination labels are procedural set dressing, not
  official traffic guidance.
- Generic directional boards, police/LASTMA booth placements, pylon geometry,
  and billboard placements are procedural set dressing; they are not claims of
  surveyed real-world positions or official traffic guidance.
- The six GLBs are deliberately low-poly starter assets. They are not
  photoreal, manufacturer-accurate, or evidence of surveyed object locations.
- The supplied taxi sedan is a visual upgrade, not a fully animated vehicle:
  its wheels are static, and no target-device performance measurement has been
  made for it.
- The new roadside ads and shop signs are fictional procedural set dressing;
  they do not represent real advertisers, surveyed businesses, or official
  branding.
- OSM coverage and building attributes vary. This visual pass does not make the
  map a complete or survey-accurate digital twin, and does not add paid APIs,
  subscriptions, network map requests, or asset dependencies.
- The Third Mainland Bridge map pack is a bounded OSM corridor. The boats are
  original low-poly set dressing; Eko Bridge, Carter Bridge, and complete
  Mainland/Island neighborhood sectors still require verified map coverage.
- Ultra PBR is now the startup default at the user's request. It costs more GPU
  memory and rendering time; switch to Dev Mode in settings on modest hardware.
  No target-device FPS has been measured for this change. The optional scaler
  uses browser frame cadence, not GPU timing, and does not replace profiling on
  target hardware. Balanced and Ultra may still enable their existing shadow
  maps; this pass adds no new real-time shadow casters.

## Verification

The production bundle is generated with `npm run build`. Source files remain
the editable authority; `build/` is generated output and should be regenerated
after visual-source changes.
