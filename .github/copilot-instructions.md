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
