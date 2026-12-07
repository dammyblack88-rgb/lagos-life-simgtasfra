# Phase 0 — Asset Inventory and Factory Audit

**Audit date:** 2026-12-07

## Local inventory

Read-only inventory found 39 `.glb` files across `public/models/` and
`public/world-assets/`. The `public/MANIFEST/world_manifest.json` catalog has 33
entries, of which 8 are marked for preload. Approximate directory sizes at
inspection time:

| Location | Size | Notes |
|---|---:|---|
| `public/models/` | 30 MiB | Includes the 26 MiB legacy `world.glb`; deployment documentation says this legacy model is excluded from the public site. |
| `public/world-assets/` | 788 KiB | Factory-style vehicles, buildings, roads, infrastructure, markets, and props. |

The inventory includes a starter Danfo, Danfo variants, Keke variants,
motorcycle, sedan taxi, bridge/building/road/market props, and legacy Sketchbook
models. `ASSET_MANIFEST.md` documents the manifest, drop-in folders, Draco
loading, and procedural fallback behavior.

## Factory pipeline findings

- `tools/asset_factory/` currently contains the Python pipeline and PowerShell
  watcher, but no `RAW_ASSETS/`, `V2_GLOBAL_EDITION/`, or `OUTPUT/` input/output
  folders were found.
- The pipeline defaults `ONE_WORLD_GAME_ROOT` to a Windows path and defaults
  Blender to a Windows installation path. The current checkout is
  `/workspaces/lagos-life-simgtasfra` on Linux.
- The PowerShell watcher is Windows-specific. The current environment has no
  Blender executable.
- On this Codespace, factory work would require a separately approved setup
  with `ONE_WORLD_GAME_ROOT` and `BLENDER_EXE` set to valid local paths; no such
  setup was attempted.
- The pipeline hashes GLBs and writes category/region/tag records, but the
  current world manifest has no explicit license field and no populated
  `source_file` values (33 entries inspected).
- The attached `SimeonJr-World-Factory-Starter` archive was not available, so
  its contents, structure, and compatibility remain unknown.

## Asset acceptance gaps

The repository inventory does not establish a model's redistribution rights,
real-world accuracy, clean topology, UV quality, or material quality. These
require asset-by-asset inspection of the actual source files. Before publishing
an external pack, capture at least source and license, dimensions/scale,
triangle count, UV channels/seams, texture sizes, material slots, compression,
and in-game fallback behavior.

`ASSET_MANIFEST.md` specifically notes missing license metadata for the bundled
jerrycan. The broader runtime manifest also needs reliable provenance metadata
before the asset library can be treated as cleared for public deployment.
