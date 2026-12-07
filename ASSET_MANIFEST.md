# ONE WORLD asset manifest

The project already has two GLB loading paths. Keep the existing procedural
fallbacks and use the matching manifest rather than adding a second loader.

## Public starter models

`public/MANIFEST/world_manifest.json` is the runtime catalog consumed by
`AssetLoader`. The currently bundled starter models are:

| File | Manifest ID | Category / use |
|---|---|---|
| `public/models/block_wall.glb` | `block_wall` | `street_props`; construction wall |
| `public/models/cement_stack.glb` | `cement_stack` | `street_props`; construction material |
| `public/models/danfo_bus.glb` | `danfo_bus` | `vehicles`; Danfo visual |
| `public/models/nepa_pole.glb` | `nepa_pole` | `street_props`; roadside pole |
| `public/models/road_median.glb` | `road_median` | `roads`; median visual |
| `public/models/sand_pile.glb` | `sand_pile` | `street_props`; construction material |
| `public/models/sedan_taxi.glb` | `sedan_taxi` | `vehicles`; civilian taxi visual |
| `public/models/props/lagos_water_jerrycan.glb` | `aaa_custom_models_props_lagos_water_jerrycan` | `props`; safehouse water table |

Vehicle physics, seats, collision, and interaction points remain procedural.
When a matching model is unavailable, the vehicle or prop keeps its existing
procedural visual. The loader uses Draco from `/public/vendor/draco/`,
deduplicates loads, and clones skinned scenes with `SkeletonUtils`;
`cloneAnimatedModel()` also returns the GLTF animation clips. `npm run dev`,
`npm start`, and `npm run build` copy the needed decoder files from the
installed Three.js package. The Apache 2.0 license is included beside them.

## Drop-in model folders

The prestart, predev, and prebuild scripts scan these folders and generate a
local model manifest:

| Folder | Intended content | Runtime selection |
|---|---|---|
| `public/models/characters/` | Pedestrians and other rigged characters | Added to the existing character pool |
| `public/models/vehicles/` | `danfo.glb`, `keke.glb`, cars | Vehicle category; tags come from the filename |
| `public/models/props/` | `market_stall.glb`, poles, medians, buildings, construction props | Category inferred from filename; tags come from the filename |

No separate asset manager is needed: the existing `AssetLoader` combines the
generated catalog with `world_manifest.json`, loads Draco GLBs, and preserves
procedural fallbacks. Up to four models in each drop-in folder are marked for
preload. Keep files optimized for the target device. Characters use the
existing 8,000-triangle validation limit.

Filename tokens determine automatic tags. Names containing `market` or
`stall` are categorized as markets; `road` or `median` as roads; `building` or
`bungalow` as buildings; `pole` or `streetlight` as street props. Models without
one of those tokens remain generic props. Vehicle models are categorized as
vehicles.

## Custom character models

Character GLBs can also be placed in `build/assets/characters/`. The prestart,
predev, and prebuild scripts regenerate
`build/assets/characters/manifest.json` from the files in that directory and
include models from `public/models/characters/`. The first valid model is used
for Dare, and the same pool can supply NPCs; missing or invalid models retain
the procedural human fallback.

Use original or appropriately licensed models. Include a rig and useful
locomotion clips (`idle`, `walk`, `run`, and `sprint`) for animation. The
character controller fills in missing gameplay clip names, but those generated
fallback clips cannot replace authored reactions or vehicle animations.

## Factory assets

Additional vehicles, buildings, and street props are published to
`public/world-assets/` and indexed in `public/MANIFEST/world_manifest.json` by
`tools/asset_factory/auto_pipeline.py` / `watch_factory.ps1`. Runtime selection
uses the manifest category and tags, not a filename-only directory scan. For
example, the catalog already contains Danfo, Keke, motorcycle, and market-stall
records. A new model must be published with the appropriate category and tags
to replace the corresponding procedural fallback.

The suggested names `pedestrian_01.glb`, `danfo.glb`, `keke.glb`, and
`market_stall.glb` are examples; the filename supplies category tags, so use
descriptive tokens for reliable selection. No code change is needed when
adding a model to one of the drop-in folders; the next npm start/dev/build
regenerates the local model catalog.

The supplied jerrycan GLB has no license metadata in the local bundle. Confirm
redistribution rights before publishing the asset outside this project.
