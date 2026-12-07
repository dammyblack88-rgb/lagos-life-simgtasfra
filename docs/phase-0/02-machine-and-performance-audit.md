# Phase 0 — Machine and Performance Audit

**Audit date:** 2026-12-07
**Inspection target:** Machine exposed to this workspace, not the user's
physical Acer/Windows computer.

## Visible Codespace environment

| Resource | Observation |
|---|---|
| OS | Debian GNU/Linux 12, x86-64, running in a Microsoft Azure-hosted Codespace environment. |
| CPU | Two visible vCPUs; Intel Xeon Platinum 8573C is reported by the virtualized environment. |
| Memory | 7.8 GiB visible; approximately 3.7 GiB available at inspection time. |
| Workspace volume | 32 GiB total; approximately 28 GiB available. |
| Graphics device | No `/dev/dri`; `nvidia-smi`, `lspci`, `glxinfo`, and `vulkaninfo` are unavailable. No GPU is exposed to this container. |
| Blender | No `blender` executable is installed or on `PATH`. |
| Windows download | `/mnt/c/Users/acer/Downloads/SimeonJr-World-Factory-Starter` is absent. The tagged `C:/Users/...` attachment path also reported `ENOENT`. |

## Interpretation

These are container/host observations, not measurements of the user's local
computer. The project direction documents an Intel Core i7-6700, 12 GB RAM, and
Intel HD Graphics 530 target; none of those physical-device specifications
could be verified here. The Codespace has a faster Xeon-class CPU but less
visible memory, and it does not expose a rendering GPU.

Three.js draw performance depends on the client browser/device, so Codespace
CPU or memory results cannot establish Intel HD 530 FPS. Existing visual
documentation also states that no target-device FPS has been measured.

## Performance constraints to carry forward

- Keep the current chunk streaming, procedural fallbacks, and Dev Mode.
- Treat Ultra PBR as optional high-cost rendering rather than a low-end
  performance guarantee.
- Profile GLB triangle counts, texture dimensions, material count, and draw
  calls before adding a factory batch.
- Measure frame time and memory on the actual target device before claiming
  performance acceptance.
- Do not install Blender or add cloud/GPU dependencies as part of this audit.
