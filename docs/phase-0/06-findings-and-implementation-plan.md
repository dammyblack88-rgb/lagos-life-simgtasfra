# Phase 0 — Findings and Gated Implementation Plan

**Audit date:** 2026-12-07
**Decision:** Stop after Phase 0. No application implementation is authorized
by this document.

## Executive findings

1. **The requested starter archive is unavailable.** The tagged Windows path
   returned `ENOENT`, and this Codespace has no matching `/mnt/c` mount. The
   archive cannot be audited until it is uploaded or mounted into this
   workspace.
2. **The visible computer is a remote Codespace, not the physical target.**
   It exposes two Xeon vCPUs, 7.8 GiB RAM, and no GPU device. The project's
   i7-6700 / 12 GB / Intel HD 530 target remains unverified.
3. **The existing app and factory are present, but not a fresh starter.** The
   game already uses Three.js 0.113, vendored Cannon.js, Webpack 4, Yuka, and a
   manifest-driven GLB path with procedural fallbacks.
4. **The factory is not ready to run in this Codespace as-is.** Its defaults
   are Windows paths, expected raw/output folders are absent, and Blender is
   not installed. No watcher or processing command was run.
5. **Asset provenance is incomplete.** The runtime manifest has 33 entries
   and no explicit license field or recorded source file. Do not treat
   manifest presence as redistribution permission.
6. **Performance acceptance remains open.** No target-hardware benchmark was
   run, and the available container has no GPU device.
7. **The initial request did not list the six expected document filenames.**
   These six Phase 0 files use clearly named audit categories; reattach the
   starter pack if it defines a different required set.

## Proposed implementation plan (for approval after the missing inputs arrive)

### Gate A — Provide audit inputs

- Upload the starter archive into the workspace or supply a valid mounted path.
- Confirm which physical device is the performance target and provide its OS,
  CPU, RAM, GPU, and available storage, or arrange a local browser test.
- Supply any exact six-document checklist/filenames if they were inside the
  missing starter pack.

### Gate B — Asset intake, read-only first

- Inventory archive files and compare against the existing runtime catalog.
- Record per-asset source, license/permission, hash, dimensions, scale,
  triangle count, UV channels, texture dimensions, material slots, and
  compression.
- Reject or quarantine assets with unknown rights or malformed/unsupported
  content; do not publish them automatically.

### Gate C — Factory portability and provenance

- Propose a separate, minimal factory configuration change for explicit
  cross-platform paths and a non-destructive dry-run mode.
- Add provenance/license fields to the asset manifest only after agreeing on
  the metadata source and required review gates.
- Preserve the current runtime loader and procedural fallbacks; do not add
  paid services or dependencies without approval.

### Gate D — Small in-game pilot

- Select one licensed, optimized asset for one district.
- Validate scale, UV/material appearance, Draco load, interaction anchors,
  fallback behavior, and scene draw/texture budget.
- Run the existing build and port-8080 browser smoke checks after the pilot.
- Measure performance on the real target device; do not infer FPS from this
  Codespace.

### Gate E — Expand only after acceptance

- Batch additional assets only after the pilot passes licensing, visual,
  compatibility, deployment-size, and low-end performance checks.
- Keep generated outputs out of source control and retain LFS/provenance
  records for approved source assets.

## Stop condition

This task stops here as requested. The six audit documents are the only
deliverables from this Phase 0 pass; no dependencies were installed and no
application code or runtime configuration was modified.
