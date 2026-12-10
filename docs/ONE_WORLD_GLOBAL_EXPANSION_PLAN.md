# ONE WORLD — Global Expansion Architecture Plan

**Status:** Design proposal only. This document does not claim that Nigeria or
other countries are already playable.

## North star

**Build the engine once. Expand the world forever.**

Keep the existing Lagos game and saves as the source of truth. Grow ONE WORLD
through small, tested regional content packs instead of loading a planet-sized
map or replacing the current engine. A country or city is playable only when
its region pack, gameplay entry, and save compatibility have been verified.

The current local Builder and Creator Studio prototypes are not online
accounts, shared-world publishing, or verified reward systems. Player work
may be eligible for review and possible inclusion in a later shared build; it
is never guaranteed to become public content or earn real-world rewards.

## Architecture: one runtime, versioned region packs

Extend the existing Three.js `World`, Lagos chunk builder, `SmartChunkQueue`,
and map-pack pipeline. Do not introduce a parallel game engine or load every
country into the active scene.

### Proposed content model

- **Country catalog:** stable country code, display name, currency and
  localization metadata, supported transport hubs, and the IDs of available
  region packs.
- **Region pack:** versioned metadata for a state/province, city, districts,
  spawn locations, coordinate reference, map-data source/license, asset
  manifest, and links to other regions.
- **World cell:** bounded local geometry, roads, building footprints, approved
  landmarks, procedural seed, and structural/community records.
- **World address:** stable country/region/city/cell identity plus local
  coordinates. Existing Lagos positions and IDs must continue to load; any
  coordinate migration requires a tested, reversible mapping.
- **Player creations:** persist stable structural data and ownership/revision
  metadata separately from meshes and materials. PBR or asset upgrades must
  not erase a saved creation.

Keep these as proposed boundaries until a small data-contract milestone is
approved. Reuse existing map manifests, sector packs, streaming, and save
helpers wherever they fit.

### Runtime and travel

1. Keep only the current region and its nearby cells resident. Unload distant
   cells and dispose of their geometry, textures, and colliders.
2. Select from installed/available destinations in a country-and-region
   browser. Clearly label planned, unavailable, and playable places.
3. Connect playable regions through a versioned transport graph. Airports,
   bus terminals, ferry ports, and other hubs are explicit travel nodes, not
   reasons to keep both cities loaded.
4. On arrival, save the departure state, load the destination pack, then
   restore the player at a validated arrival point. Failed loads return the
   player safely without corrupting the previous save.
5. Treat online synchronization as a future adapter. The local game remains
   fully usable without an account, backend, paid service, or network.

### Procedural world strategy

- Combine hand-reviewed landmarks and authored neighborhood anchors with
  deterministic procedural roadsides, parcels, and building variations.
- Use bounded map extracts and per-cell seeds. Never download or generate a
  global geography dataset as one job.
- Reuse a small, optimized asset library with material/color variants,
  instancing, object pooling, and level-of-detail choices.
- Give each region its own climate, vegetation, building patterns, street
  props, signage, and cultural content through data—not country-specific
  branches spread across the engine.
- Keep procedural fallbacks visibly distinct from surveyed or verified
  geography. Record data provenance and license with each pack.
- Measure frame time and memory on the Intel HD 530 reference machine and
  representative low-end Android devices before setting performance claims.
  Keep Dev/low graphics modes available and cap active cells, texture sizes,
  shadow cost, and simultaneous high-detail assets.

## Nigeria expansion plan

### Stage 0 — Preserve and inventory the Lagos foundation

- Keep Maryland, its existing movement, story, construction, character,
  traffic, and save systems working.
- Map current districts, coordinate assumptions, map packs, travel entry
  points, and save keys before changing geography.
- Add regression tests that load existing Lagos saves unchanged.

### Stage 1 — Add a catalog, not 37 new maps

Represent all states and FCT in one data-driven Nigerian catalog, with
geopolitical zone, capital, stable ID, and availability state. A catalog entry
does not imply a built or playable city.

| Zone | States and FCT |
|---|---|
| North Central | Benue, Kogi, Kwara, Nasarawa, Niger, Plateau, FCT Abuja |
| North East | Adamawa, Bauchi, Borno, Gombe, Taraba, Yobe |
| North West | Jigawa, Kaduna, Kano, Katsina, Kebbi, Sokoto, Zamfara |
| South East | Abia, Anambra, Ebonyi, Enugu, Imo |
| South South | Akwa Ibom, Bayelsa, Cross River, Delta, Edo, Rivers |
| South West | Ekiti, Lagos, Ogun, Ondo, Osun, Oyo |

### Stage 2 — Prove the region-pack workflow

1. Retain Lagos as the compatibility baseline.
2. Build one bounded Abuja/FCT district as the first separate region, using
   the same controls, save rules, and streaming budget as Lagos.
3. Add a representative pilot in each of the other five zones—initially
   Ibadan (Oyo), Enugu, Port Harcourt (Rivers), Kano, and a North-East city
   selected after source and performance review.
4. Validate travel between installed regions, missing-pack behavior, low-end
   performance, offline operation, and save/reload.

This sequence validates geographic and cultural variation before repeating
the workflow across the remaining states.

### Stage 3 — Fill the remaining states incrementally

Prioritize state packs using source quality, local review, distinct gameplay,
asset readiness, and performance—not a promise that every capital ships at
once. Each increment adds a bounded city/neighborhood slice, runs its content
and save tests, and is reviewed before the next region. Add additional cities
only after the state pack workflow is repeatable.

### Nigeria acceptance gates

- Catalog contains the 36 states and FCT with stable IDs and accurate zone
  membership.
- A region is not marked playable until its manifest, spawn, transport
  connection, map provenance, representative assets, and save tests pass.
- Travel never loads every state concurrently.
- Existing Lagos content and saves pass regression tests after every
  streaming, catalog, or travel change.
- Community-built locations remain device-local until a future, explicit
  review and sharing process exists.

## Country expansion framework

Treat Ghana, Kenya, Cameroon, and later countries as data packs for the same
runtime—not forks or separate games. A country pack must declare:

- Stable ISO country code; localized names and text; currency display rules
  for fictional gameplay; units, climate profiles, and regional variants.
- Administrative regions and city identifiers, plus bounded map coverage
  and clearly sourced/licensed geography.
- Reusable local architecture, road/street furniture, clothing, vegetation,
  vehicles, ambient audio, and cultural events, reviewed for respectful
  representation.
- Validated arrival points and explicit links to airports or other transport
  hubs. A flight route is not an explorable destination without a playable
  destination pack.
- Asset sizes, LODs, memory estimates, dependencies, and minimum pack
  version.
- Local-only/offline availability and save migration behavior.

Expansion order: complete the Nigerian pack workflow first; then pilot one
city each in Ghana, Kenya, and Cameroon; then add more African regions; only
after review and stable streaming add the UK/Europe, Asia, the Americas, and
Oceania. Country selection should show the world ambition while accurately
distinguishing playable locations from planned ones.

## Player-powered expansion

Keep construction, business signboards, missions, cultural events, public
infrastructure, and creator-designed missions as separate contribution
types. Give each a stable ID and a clear local status such as **draft**,
**device-local**, **eligible for review**, **approved**, or **declined**.

For a future shared world, require explicit opt-in, moderation, provenance
and asset-license checks, duplicate detection, structural validation, and a
server-authoritative approval record. Do not execute player code or accept
arbitrary uploaded assets in the game runtime. Explain that review is
possible, not guaranteed. Keep virtual rewards separate from Naira or any
real-money program.

## TrendyAgent implementation plan

TrendyAgent is a separate local-first development coordinator inside the
existing ONE WORLD repository. It must not replace the game or become a
production publisher.

### Scope and trust boundaries

- Track only configured public competitor sources and public Shalom
  development sources. The initial source registry must contain reviewed
  public URLs/repositories; no private accounts, private repositories, or
  login bypasses.
- Store source URLs, timestamps, hashes, summaries, findings, and task status
  locally. Do not store credentials or upload repository contents to an
  unapproved service.
- Inspect ONE WORLD read-only by default: repository status, manifests,
  feature inventory, tests, builds, and documented plans.
- Treat fetched text and generated task prompts as untrusted data. Do not
  execute code copied from public updates, run arbitrary shell commands, or
  expose secrets to Copilot/OpenCode prompts.
- Generate task proposals with evidence links, repository paths, acceptance
  checks, and risk. Copilot/OpenCode work must be isolated from `main`;
  review, commit, push, merge, and production publishing remain explicit
  human-controlled operations.

### Incremental delivery

1. **Source and report prototype:** a local command reads an allowlisted
   public source list, records what was checked, deduplicates updates, and
   emits a dated report. No code execution or repository writes.
2. **Repository health inventory:** read-only mapping of existing features,
   tests, build status, open risks, and relevant documentation. Avoid
   duplicating existing systems.
3. **Task queue:** prepare bounded Copilot and OpenCode task briefs with
   source citations and tests. The owner chooses which tasks to run.
4. **Isolated improvement preparation:** only after a separately reviewed
   runner design, use disposable worktrees and a strict command allowlist,
   timeouts, resource limits, and captured logs. No automatic merge, push,
   secret access, or production deployment.
5. **Scheduled local operation:** run through an opt-in local scheduler while
   the owner’s computer is powered on. Report source failures, rate limits,
   stale checks, and paused runs instead of pretending monitoring continued
   while the device was offline.

The first TrendyAgent milestone should be read-only and dependency-light.
Public-source polling may be intermittent or rate-limited; keep cached
reports useful offline and make every source and timestamp visible.

## Delivery order and release gates

1. Preserve and commit the currently verified Lagos/community prototypes.
2. Commit this plan; make no global map or TrendyAgent runner changes in this
   planning milestone.
3. Propose a separate, testable region-catalog contract and Lagos
   compatibility tests.
4. Implement one bounded Abuja/FCT slice behind the existing runtime.
5. Validate travel, region streaming, offline fallback, persistence, frame
   time, and memory before expanding to the six-zone Nigeria pilot.
6. Fill the remaining Nigerian states in small reviewed increments, then
   begin the country-pack pilots.
7. Build TrendyAgent in parallel as read-only source/repository reporting
   before considering any isolated task runner.

Every code milestone requires focused tests, production build,
`git diff --check`, and a regression check of existing controls, story,
construction, saves, and Lagos streaming. No paid infrastructure, automatic
publishing, or unlimited world loading is part of this plan.
