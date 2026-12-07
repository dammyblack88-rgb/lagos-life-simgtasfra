# LAGOS OPEN-WORLD — MASTER STUDIO BIBLE

## 1. VISION & AUTHENTICITY (GTA-LEVEL LAGOS LIFE SIM)
We are building a realistic 3D open-world Lagos, Nigeria life-simulation and crime/career sandbox. Every system must capture authentic Lagos street energy:
- **Transport & Danfo Culture:** Yellow-and-black VW T3 Danfo buses with wooden interior benches, conductors hanging off the open sliding door calling routes ("Oshodi! Ikeja!"), Keke Napeps, and broke players pressing `E` to hitch a free, risky ride clinging to the back bumper (draining grip stamina and risking LASTMA/Police attention).
- **Lagos Archetypes:** Street hawkers weaving through slow flyover traffic selling herbal drinks/water, corporate workers rushing to offices, LASTMA traffic officers, Police checkpoints, and area boys.
- **Core Player Loops:**
  1. **Character & Housing:** Custom character creator + buying/furnishing Lagos apartments and Lekki houses.
  2. **Dual Career Path:** Corporate life (sending CVs, working timed office shifts, earning Naira) vs. Gangster/Rogue life (planting evidence on NPCs, hustling, 1-to-5 star Police Wanted chases).
  3. **Signature Mechanic — Universal Body-Swapping:** Every NPC has a `Possessable` controller. Players can teleport onto a moving bus or swap bodies with passengers/citizens mid-chase to evade Police.
  4. **Cinematic Storytelling:** Scripted camera cutscenes and authentic Nigerian Pidgin, Yoruba, Igbo, and English banter.

## 2. HARDWARE & BUDGET CONSTRAINTS (CRITICAL)
- **Dev Machine:** Intel Core i7-6700, 12 GB RAM, Intel HD Graphics 530 (128 MB VRAM).
- **Zero-Cost Rule:** Never introduce paid APIs, paid asset dependencies, or bloated packages. Use procedural geometry, free Mixamo animations, and pre-baked offline dialogue.
- **Non-Destructive Rule:** Always extend the existing repository modularly. Never break `npm run dev` / `npm start` or core physics.
- **Scalable Tiers:** Maintain `Dev Mode` (60 FPS on Intel HD 530, low-res shadows, 3x3 chunk queue, 1 asset/frame streaming) alongside `Ultra PBR Mode` (wet Lagos asphalt reflections, warm orange streetlights, atmospheric evening haze) for gaming PCs, trailers, and future AWS cloud builds.

## 3. FIVE-PHASE PRODUCT VISION

This repository is the existing TypeScript, Three.js, Cannon.js, and Webpack
browser game. Extend it in place. Do not migrate engines, replace working
systems, or run heavy local rendering. Use Codespaces for builds and free
Kaggle/Colab notebook sessions for optional Blender work; free GPU availability
is variable and must never be treated as guaranteed.

1. **Phase 1 — Lagos vertical slice:** Make one streamed district (Maryland,
   Oshodi, or Surulere) cohesive and playable. Prioritize a stable start-to-play
   flow, walking and transport, a safehouse, Smart Objects, Nigerian needs, and
   low-end performance before adding map area.
2. **Phase 2 — Photorealistic art pipeline:** Progress toward original
   GTA-quality Lagos presentation through authored PBR materials, cinematic
   lighting, weather, and believable streets. Keep a scalable high-quality
   tier and a measured Intel HD 530 Dev Mode. Use free/CC0 assets only after
   checking provenance and licenses; generate and optimize models in optional
   Kaggle/Colab Blender sessions. Do not add paid APIs, assets, or required
   cloud GPUs.
3. **Phase 3 — Modular homes and people:** Create reusable Lagos compound
   kits, including the Face-Me-I-Face-You courtyard housing pattern, and
   character templates with replaceable clothing, body features, and animation
   hooks. Keep authored pieces data-driven and compatible with the existing
   asset loader and procedural fallbacks.
4. **Phase 4 — Life, culture, and wealth:** Expand the needs-and-hustle loop
   across jobs, transport, homes, and Smart Objects. Support progression from
   ₦0 to very large, uncapped fortunes through understandable careers and
   hustles. Add a daily Lagos culture pulse (traffic, weather, events, and
   dialogue) using local, cached, or pre-baked data so play does not depend on
   paid APIs or an always-online service.
5. **Phase 5 — In-world studio and billboard economy:** Offer clearly
   identifiable, optional, fictional or licensed billboard sponsorships and
   studio-made content within the world. Keep gameplay complete without
   advertising, avoid intrusive tracking, and never ship unlicensed real
   brands or real-person likenesses.

## 4. DELIVERY GUARDRAILS

- Read `ROADMAP_AUTOPILOT.md` before starting a milestone and work only on its
  current phase unless the user asks to change scope.
- Prefer small vertical slices, existing systems, procedural fallbacks, and
  focused validation. Do not invent completion claims for untested rendering,
  device performance, GPU processing, or cloud services.
- Keep generated `build/`, `dist/`, caches, and map tiles out of source control.
  Keep raw approved source models in Git LFS and preserve the private
  repository.
- Explain cost, privacy, licensing, and performance tradeoffs before any
  change that could expose source/assets, require payment, or add an external
  service.
