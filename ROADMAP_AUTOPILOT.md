# Lagos Open-World: Phase 1–5 Roadmap

This roadmap is the long-term product vision for the existing Three.js /
TypeScript browser game. It is intentionally milestone-based: finish and
validate a small slice before expanding the world. The repository and raw
assets stay private. Use the existing lightweight Codespace for builds and
optional free Kaggle/Colab sessions for Blender processing; never assume a GPU,
quota, or cloud runtime is guaranteed.

## Phase 1 — Playable Lagos vertical slice

**Goal:** Deliver one cohesive, streamed Lagos district that is fun and stable
before increasing world size.

- Establish a reliable launch flow and one polished district, beginning with
  the existing Maryland, Oshodi, or Surulere content.
- Connect walking, camera, transport, interaction prompts, and safehouse
  behavior into a complete short play session.
- Build the Smart Object foundation for props such as danfo buses, suya grills,
  POS kiosks, generators, and church/community spaces.
- Drive player and nearby NPC behavior with readable needs: Hunger, Energy /
  NEPA stress, Social Clout, Hustle / Cashflow, and Traffic Patience.
- Measure load time, frame time, and memory on the lowest supported hardware.
  Keep Dev Mode streaming bounded and retain procedural fallbacks.

**Exit check:** A new player can start, explore the district, use at least one
transport interaction and one need-fulfilling Smart Object, and return to a
stable state without loading unrelated districts.

## Phase 2 — Photorealistic art and asset factory

**Goal:** Progress toward original AAA-quality presentation while protecting
the low-end rendering tier.

- Develop coherent Lagos PBR materials, weathered architecture, wet asphalt,
  vegetation, warm dusk lighting, haze, and authored street props.
- Keep high-quality rendering optional; profile each visual feature and offer a
  tuned Dev Mode for integrated graphics.
- Use only original, public-domain, or appropriately licensed CC0 assets.
  Record provenance and license with each imported asset.
- Use Blender headlessly in an optional free Kaggle or Colab GPU notebook for
  texture baking, model optimization, and GLB export. Download results and
  review them before adding them to `public/`.
- Keep asset sizes practical, use Git LFS only for raw source assets, and keep
  generated builds, map tiles, renders, and caches out of Git.

**Exit check:** A representative district block and street prop set look
visibly richer at the high tier, remain usable at the low tier, and have
documented provenance and reproducible export settings.

## Phase 3 — Modular compounds and character templates

**Goal:** Make recognizable homes and people from reusable, data-driven kits.

- Create a modular Face-Me-I-Face-You compound kit: facing room fronts around
  a shared courtyard, with configurable entrances, roofs, paint, doors, and
  shared utilities.
- Build character templates with swappable body proportions, face features,
  hair, clothing, accessories, and animation hooks.
- Keep collisions, interaction anchors, LODs, and material budgets consistent
  so modules stream and combine safely.
- Integrate through the existing asset loader; procedural geometry remains the
  fallback when an authored GLB is unavailable.
- Avoid cloning real people or using unlicensed likenesses.

**Exit check:** Several distinct compounds and NPC archetypes can be assembled
from the same small kit without bespoke gameplay code or performance spikes.

## Phase 4 — Daily culture pulse and wealth progression

**Goal:** Make the world feel responsive to Lagos life and support progression
from ₦0 to very large, uncapped fortunes.

- Tie work, transport, housing, hustles, and social activity to the needs and
  Smart Object systems.
- Support legitimate careers and risk/reward hustles; show costs, earnings,
  consequences, and player choices clearly.
- Add daily culture variations such as traffic conditions, weather, local
  events, market activity, and pre-baked multilingual dialogue.
- Prefer local schedules, cached content, and deterministic simulation. Do not
  make core play depend on paid APIs or always-on networking.
- Keep wealth uncapped in the simulation data model while preserving legible
  UI, economy tuning, save compatibility, and meaningful early-game progress.

**Exit check:** The player can experience a full in-game day with distinct
opportunities and consequences, and progression remains understandable from
the first naira to high wealth.

## Phase 5 — In-world studio and billboard economy

**Goal:** Create sustainable, player-respecting ways to support the project.

- Support optional, clearly labeled fictional or licensed billboard campaigns
  and studio-created in-world content.
- Keep sponsored content separate from critical navigation and gameplay
  objectives; never require viewing an ad to progress.
- Do not add intrusive tracking, hidden profiling, paid APIs, or mandatory
  subscriptions. Provide an ad-free baseline experience.
- Preserve brand, image, music, and location rights. Do not imply endorsement
  by real businesses without permission.
- Measure performance and content safety before enabling any live campaign
  integration.

**Exit check:** Sponsorship can be enabled or disabled without breaking the
world, controls, progression, privacy, or performance.

## Autopilot working agreement

For each milestone, first inspect existing code and reuse its patterns. Make
one bounded change, add focused validation, run the smallest relevant checks,
and report what was actually tested. Do not start a later phase implicitly.
Keep the game original and Lagos-specific; visual references are direction,
not assets to copy. Never claim an external GPU render, real-device frame rate,
or cloud deployment succeeded unless it was directly verified.
