# ONE WORLD — Game Design & Feature Blueprint

This document describes the existing Three.js game, the new loyalty and
billboard prototypes, and the work still required to reach the ONE WORLD
vision. It is an implementation blueprint, not a claim that Lagos is already
a complete or survey-accurate digital twin. Existing story, cutscenes, traffic,
offline map packs, PBR rendering, and the clean gameplay HUD remain the
authoritative systems.

## Status key

- **COMPLETE** — the described behavior is implemented and connected to the
  existing game.
- **PARTIALLY IMPLEMENTED** — a working slice exists, but important requested
  behavior or geographic coverage is missing.
- **PLANNED ONLY** — represented here as a design target; no working game
  feature was found.
- **BROKEN** — present but known not to work. No new BROKEN classification is
  inferred from an unverified feature.
- **NOT FOUND** — no corresponding system was found in the inspected source.

## 1. Product direction

ONE WORLD is a browser-first, mobile-conscious 3D Lagos life simulation. The
player explores a ground-level city, follows story and dynamic street events,
builds a livelihood, uses local services, and expands into new districts and
destinations. Visual identity, names, dialogue, music, and campaigns must be
original. No paid API, subscription, or required online account is part of the
current build.

Ultra PBR is now the launch default; Dev Mode remains available for modest
hardware. Keep the current chunk streaming and procedural asset approach,
bound texture sizes and scene complexity, and measure device performance before
making FPS claims. A mobile-friendly control layer exists, but device
performance targets still require measurement.

## 2. Current implementation map

| Feature | Status | Current implementation and limits |
|---|---|---|
| Roadside vehicle repair | **PARTIALLY IMPLEMENTED** | AI traffic Danfos and Kekes that spawn with a breakdown/highway-incident state can be repaired on foot: hold `J` within 4.5 m for 4 game seconds to restart them and earn ₦850. Other vehicle types and player-owned/controlled vehicles are not included; unassisted traffic incidents still clear on their existing timer. |
| Street-fight controls | **PARTIALLY IMPLEMENTED** | Selecting Combat in the action wheel enables a short punch/kick combo on mouse click or the touch HUD, and Q/DEFEND blocks while held or dodges on a brief tap. Nearby hits can raise wanted stars and panic nearby pedestrians. This is a starter procedural animation/contact loop: it has no opponent health/knockdown system, and custom GLB rigs need matching combat animation tracks. |
| Third-person 3D exploration and physics | **COMPLETE** | Existing Three.js/Cannon.js world, player controller, physics, camera, vehicles, and streaming remain in the original engine. See `src/ts/world/World.ts`, `src/ts/characters/Character.ts`, and `src/ts/core/CameraOperator.ts`. |
| Character appearance and locomotion | **PARTIALLY IMPLEMENTED** | `src/ts/lagos/ProceduralHuman.ts` creates original low-cost human figures with more natural proportions, facial details, a subtle procedural cloth surface, polo-and-trouser player outfit, and clothing/headwear and skin variation for pedestrians. Named joint groups drive idle breathing and walk/run/sprint cycles, plus starter punch/kick, block, dodge, and hit-reaction clips for the procedural rig. The player’s walking, sprinting, and jumping use the existing capsule/state-machine controller; jump requests are applied only while the ground probe has a valid contact, preventing stale airborne requests from interrupting physics. These are still procedural models, not photoreal or Lagos-surveyed assets; no custom human GLB is currently bundled, and vehicle/interaction animation clips remain placeholders. |
| AI-assisted asset workshop | **PARTIALLY IMPLEMENTED** | `asset-workshop.html` and `src/ts/LagosAssetWorkshop.ts` prepare Lagos-specific prompts for characters, Danfo buses, and props, link to an external text-to-3D generator and the Hunyuan3D Google Colab notebook, and preview/import/export GLB files locally. The Colab notebook is image-to-3D: users must first create and upload a concept image; Colab GPU access and quotas are not guaranteed. The workshop does not provide a local AI model; review third-party notebook code, check asset licenses, and copy accepted files to the displayed destination. The built-in Lagos starter models are integrated separately. |
| Start territory and life origin | **PARTIALLY IMPLEMENTED** | The start frame selects Mainland/Island territory and one of four life origins, with origin-specific starting balances and needs. See `lagos.html`, `src/ts/lagos/bootLagos.ts`, and `src/ts/lagos/GlobalLifeSystem.ts`. Starting packages are local game state, not backend accounts. |
| Smart Objects and Nigerian needs | **PARTIALLY IMPLEMENTED** | `src/ts/lagos/simulation/SmartObject.ts` defines interaction offers, animation keys, cooldowns, and need effects; `NigerianNeedsSystem.ts` applies effects to wallet, Health, Hunger, Energy, Mood, and respect through the existing `GlobalLifeSystem`, while exposing Traffic Patience and NEPA Stress inputs. The starter-apartment meal table and roadside kiosk purchases route through these components. The kiosk adds Akara & Agege bread, Moi-Moi & beans, and generic water/road snacks, with bounded Health, Hunger, Energy, and Mood restoration; offers are reachable from a vehicle window when stopped nearby. The home generator consumes a persisted 3-minute fuel reserve. Deterministic grid cycles now notify on outages/returns and toggle the starter home's grid-window light; a nearby fuel stop sells a jerrycan into that reserve, with a timed scarcity price/queue state. Four nearby pedestrians use Yuka 0.7.8 path-following and local separation behaviors on short sidewalk routes. These remain session prototypes: street/shop lighting, generator audio/vibration/exhaust, fuel for vehicles, broader station coverage, traffic-jam pressure, NEPA persistence, general needs HUD integration, and NPC utility AI beyond this bounded pedestrian steering are not implemented. |
| Real Lagos road/building foundation | **PARTIALLY IMPLEMENTED** | OSM-derived road graphs and building footprints are packaged for Oshodi, Maryland, Surulere, and Third Mainland Bridge. `map_packs/manifest.json` identifies the source/license and records the pack counts. `bootLagos` loads and validates the checked-in OSM/ODbL GeoJSON and drive graph first, then falls back to generated map files; the offline map UI also reads the verified packs. Runtime projection, road geometry, footprints, and procedural fallbacks are in `src/ts/lagos/RealLagosChunkBuilder.ts`. The packs are bounded samples, not all Lagos streets or all buildings. |
| Mainland–Island bridge corridor streaming | **PARTIALLY IMPLEMENTED** | `SmartChunkQueue` retains a 3×3 window of 128 m chunks while walking or controlling a vehicle, tags each with its Mainland/Island sector, and unloads chunk geometry, textures, and colliders outside that window. `LagosSectorStreamingManager` classifies the existing Third Mainland Bridge corridor; its OSM elevated roadway has animated lagoon water and lightweight moving boat models. Starting in that map pack places the player at the Mainland end and aligns the auto-spawned Danfo with the bridge route. `npm run map:build-sectors` reproducibly derives a corridor-only OSM pack from the full checked-in source to avoid downloading/indexing unrelated buildings. This is a streamed bridge corridor, not two complete city-sector map packs: Island neighborhoods, the full named neighborhood list, and OSM-backed Eko/Carter bridges are not installed. |
| User GLB factory sync and runtime manifest | **PARTIALLY IMPLEMENTED** | `tools/asset_factory/auto_pipeline.py` normalizes GLBs from the factory `RAW_ASSETS` and `V2_GLOBAL_EDITION` folders, tags region/category metadata, hashes and publishes them to `public/world-assets/`, then writes `public/MANIFEST/world_manifest.json`. Run `tools/asset_factory/watch_factory.ps1` to keep the watcher active. `AssetLoader` polls the manifest and streams selected vehicles, road props, market/incident/water assets, sparse building models, and district-chunk records through the existing chunk queue. Runtime placement is intentionally bounded; a manifest record is not an installed explorable district, and arbitrary building/chunk GLBs still need placement review. |
| Satellite imagery and elevation | **PARTIALLY IMPLEMENTED** | `src/ts/lagos/LagosMapTiles.ts` loads Esri World Imagery and AWS Terrarium elevation tiles, caches available responses, and reports/falls back when requests fail. `RealLagosChunkBuilder` applies the resulting imagery/elevation to chunk ground. First-time coverage still needs internet; cache and procedural ground fallback do not make every global region preinstalled offline. |
| Lagos visual treatment | **PARTIALLY IMPLEMENTED** | `GraphicsTierManager`, `LagosSurfaceTextures`, `RealLagosChunkBuilder`, and `LagosRegion01` provide PBR/weathering, named OSM signage, procedural roadside assets, and lighting moods. Ultra PBR is the launcher default; Dev Mode remains available and caps render pixel ratio with shadow maps off. Residential low-rise buildings now receive instanced rooftop water tanks; buildings also retain procedural facades, balconies, roofs, and compounds. Golden hour uses warm exponential haze, a warm directional sun, and cool sky fill. Chunk assets include faded road paint, painted medians, instanced utility poles and market umbrellas, and shared billboard framing. The six low-poly Draco GLBs (`danfo_bus`, `nepa_pole`, `block_wall`, `sand_pile`, `cement_stack`, `road_median`) and supplied taxi sedan are catalogued in the runtime manifest; Danfo traffic, ordinary civilian cars, streamed poles/medians, and construction supplies select models from manifest tags, with procedural fallbacks. Vehicle physics/seat markers remain unchanged. The models are starter-quality, not photoreal assets or surveyed placements. Procedural signs/props and extruded footprints are approximations, not verified building facades or exact surveyed placements. See `docs/VISUAL_LOCK.md`. |
| Story, openings, cutscenes, dynamic events | **PARTIALLY IMPLEMENTED** | Five chapters and four opening definitions are loaded by `LagosStoryController` from `lagos-story.json`; `CutsceneDirector` and `DynamicEventDirector` supply cinematic and street-event behavior. On Mainland districts, a lightweight timed rainstorm adds a local flood patch, slows AI traffic, pedestrians, and on-foot movement, then clears after 42 seconds. A market Task Force event makes nearby pedestrians scatter. These are bounded visual/gameplay events, not hydrology, vehicle-splash physics, or fully simulated enforcement raids. Chapter completion now also awards a one-time loyalty milestone. Keep these systems and their save keys intact. |
| Clean HUD, phone, map and pause | **PARTIALLY IMPLEMENTED** | `LagosHUD`, `LagosSmartphone`, `LagosMapFrame`, and `LagosPauseMenu` provide gameplay status, phone tabs, district map/vector-satellite views, GPS waypoints, pause/settings, and an auto-detected/toggleable `MobileTouchControls` overlay. The HUD shows Health, Hunger, Energy, Mood (the existing Fun value), Hygiene, five Heat markers, Lagos clock/weather, the active neighborhood, and waypoint distance. Its eight-action wheel opens the phone and gives contextual guidance; Combat activates the basic melee controls, while Inventory and Weapons remain visual-only/not implemented. `E` body-swaps with a targeted resident; `[B]` is a quick body-swap only within 3.2m and otherwise keeps its existing build behavior. `E` returns to Dare while possessed. The phone uses a compact bottom-right dark-glass layout; pause settings expose low/balanced/high graphics tiers and music/ambience sliders. The map can select a district for map display and set a waypoint; it does not yet book a five-mode ride or reliably transfer the player into another district. |
| Manual vehicle interaction | **PARTIALLY IMPLEMENTED** | Existing `Car`/`Vehicle` controls provide manual driving; `DanfoBus` adds fares, passenger seats, driver/passenger camera anchors, hitch interaction, fictional 3D cement ad panels on both sides and the rear window, and a cached procedural faded-paint texture with rusted wheel-arch trim, primer patches, dusty sills, a crooked mirror, roof rack, and tail lights. `KekeNapep` supplies a procedural fallback or binds a loaded Keke GLB, raycast wheel handling, driver and two passenger seats, interior cockpit details, seat-specific first-person cameras, and ₦300 passenger fares. Road traffic now includes an NPC-driven Keke with a fellow passenger; the traffic route continues while the player rides in a passenger seat. `V` toggles between the current seat's interior and chase views. Root-level `public/models/keke_napep.glb` and `danfo_weathered.glb` are discovered on the next manifest build; absent models retain procedural/bundled fallbacks. Owning a Danfo fleet adds ₦2,500 per bus per simulated hour from local fictional ad wraps; staffing still adds its existing fare-income simulation. The wraps are fixed local fictional art, not player-authored campaigns or live ads. `Car` attaches textured 3D Nigerian registration plates at front and rear; private vehicles use blue registration text and Danfos/police vehicles use red, with a default LAGOS state header or a GLB-provided `plateState`. The vehicle spawn loader still does not provide complete Keke/okada/cab ride services, and imported GLB scale/fit requires asset-specific validation. |
| Local fuel stop and generator jerrycans | **PARTIALLY IMPLEMENTED** | Maryland, Oshodi, and Surulere receive one procedural fictional Eko Road Fuel Stop with PBR pumps, price board, attendant, and a nearby interaction available on foot or while driving. `[E]` opens a local purchase panel; buying a jerrycan for the safehouse generator costs ₦650 normally or ₦1,000 during a deterministic scarcity interval, when a small static vehicle/jerrycan queue appears. Fuel fills the existing persisted 3-minute generator reserve. This is not a nationwide or real-brand station network, a live fuel market, or a vehicle fuel/queue simulation. |
| Mapped robbery and police response | **PARTIALLY IMPLEMENTED** | `RealLagosChunkBuilder` indexes OSM banks, ATMs, shops, named bank buildings, and retail/commercial footprints for a proximity `E` cash-grab interaction. When a loaded area lacks a business kind, it can add visibly labeled procedural POS, ATM, bank, and corner-shop targets along non-elevated drive-graph roads; procedural corner shops reuse the food/drink menu with `G`. These are gameplay fallbacks, not OSM-verified businesses, and require available road geometry. Robberies and abstract proximity pickpocket/bag-snatch interactions alert nearby pedestrians, add Pepper wanted stars (0–5), and use a two-minute business-site cooldown; bag-snatching has no separate physical bag prop. Occupied traffic-vehicle theft also raises wanted stars. `LagosTrafficManager` spawns at most three procedural police vehicles, routes them over the loaded OSM drive graph, and places one physical roadblock at 3+ stars. Mainland market raids now place two procedural task-force officers among scattering pedestrians. Hiding inside an entered home suppresses response and clears one star every 20 seconds. Outside the home, nearby walking or vehicle units reset contact; otherwise a five-level search cooldown removes one heat star after a bounded unseen interval and walking officers switch to the last-seen Lagos position. A nearby pursuing officer can trigger a court-choice panel with contest, bribe, jury-tampering, and guilty-plea outcomes; prison is currently an abstract timed holding state with bail and a stat-gated escape attempt, not a physical prison district. OSM commercial tags remain sparse in the installed packs. Tier-five units are procedural armored-looking vehicles, not authored SWAT assets. Real LOS occlusion, widening search rings, and multiple coordinated roadblocks are not implemented. |
| Injury, chemist, clinic and medical debt | **PARTIALLY IMPLEMENTED** | Danfo hitch falls, sufficiently hard vehicle collisions, and the existing street-conflict choice reduce persisted Health. A roadside chemist offers ₦800 first aid; the procedural Public Clinic restores full health for ₦2,500 or records medical debt when the wallet is short. Reaching zero health wakes the player with clinic debt, and an unpaid balance spawns a procedural collector who follows and confronts the active player until the bill is settled; periodic reminders continue. Crash detection is impact-thresholded and debounced, and collector navigation follows a direct path rather than routing around obstacles. |
| Landmark ride menu and five transport modes | **PLANNED ONLY** | The requested Trek / Keke / Danfo / Okada / Cab fare selector, landmark-to-landmark trip completion, and arrival at an enterable real 3D building have no complete integrated implementation. Keke traffic and seat-based fares are a limited street-ride slice, not that complete service. |
| Homes and build mode | **PARTIALLY IMPLEMENTED** | `ConstructionManager` supports plots, materials, staged buildings, home expansions, furniture placement/storage, and interactions such as rest, bathroom, pool table, generator, and NaijaDesk. The home generator consumes a saved fuel reserve, shuts down when empty, and can be refilled for ₦500; the NEPA outage/stress loop is deterministic session gameplay, not a real power schedule. The starter apartment has a Garri Ijebu meal table, water supplies, and a jerrycan GLB with a procedural fallback; using it plays a short focused cutscene and restores Hunger, Energy, Mood, and a small amount of Health. Hygiene decays gradually and is restored in the bathroom. Health includes fall, street-conflict, and hard vehicle-impact injuries plus clinic recovery; NPC health, knockdowns, and full combat/vehicle damage remain unimplemented. Multi-room luxury progression is present in a limited procedural form. Private/public access, invite links, remote social visits, and complete authored room activities are not implemented. |
| Business empire and passive income | **PARTIALLY IMPLEMENTED** | `EmpireManager` supports Danfo fleet ownership/upgrades, a Tech Hub, record label, real-estate portfolio, staff, game-time income, contracts, releases, and concerts. Owned Danfos are reconciled with the traffic manager. This is a local gameplay simulation, not a connected business service. Business expansions award loyalty points once per acquired level. |
| Careers and computer frame | **PARTIALLY IMPLEMENTED** | `NaijaDesk` and the phone support local job/remote-task and portfolio flows. They are gameplay prototypes; no employer, payroll, or application service is connected. |
| Flight seat and route sequence | **PARTIALLY IMPLEMENTED** | `LagosSmartphone` and `LagosFlightExperience` provide seat/cabin selection and a local flight sequence for available configured destinations. Only destinations backed by installed assets can become an explorable destination; the complete national/international map library is absent. |
| Street radio | **PARTIALLY IMPLEMENTED** | `LagosRadio` creates original instrumental audio and synthesized ambience locally with Web Audio. Hold `R` while driving to open the station wheel; the phone also exposes the stations and volume controls. It does not stream licensed commercial songs; record-label releases are local metadata and generated instrumental variations. The horn/ambience synth is a lightweight approximation, not recorded Lagos field audio. |
| Launch and one-click start | **PARTIALLY IMPLEMENTED** | `lagos.html` provides a cinematic-styled CSS title frame, controls overlay, settings, and low/medium/high launch choices; Ultra PBR is the default when no graphics mode is specified. `START_ONE_WORLD.bat` starts the local Webpack development server and opens the Lagos page after it responds. The title background is an animated CSS illustration, not a live 3D camera sequence. |
| Elections | **PARTIALLY IMPLEMENTED** | `LagosElectionSystem` supplies fictional candidates, campaign funding, standings, and simulated polling units; `LagosMapFrame` can display the markers. It is not live election data, an official ballot, or a government service. |
| Mobile touch controls | **PARTIALLY IMPLEMENTED** | `LagosTouchControls` supplies a touch input layer. Full mobile-device usability, performance, and every phone/modal interaction still need device testing. |
| Gameplay clip recording | **PARTIALLY IMPLEMENTED** | The HUD can capture up to 30 seconds of the rendered game canvas with browser `MediaRecorder` and download it locally as WebM or MP4 when supported. It records video only; it does not upload or track clips. Browser/phone codec support and target-device encoding performance still require testing. |
| Loyalty and daily rewards | **PARTIALLY IMPLEMENTED** | `GlobalLifeSystem` stores LP, milestone records, check-in streak, and daily briefcase date. The phone's Rewards tab keeps these points virtual and does not request payout contact or account details. Client-side progress is not anti-bot proof; no real prize pool exists. Pending payout records from older saves remain local for compatibility and are not submitted. |
| Interactive billboards | **PARTIALLY IMPLEMENTED** | `BillboardAdManager` registers roadside Black Stallion boards generated by `RealLagosChunkBuilder` and configured campaign billboards created by `LagosRegion01`. Near-screen `[E]` prompts open an uploader; a JPG/PNG, owner and headline are rendered to a canvas texture, saved locally, and expires after 24 hours. This does not yet represent every OSM billboard or every requested named location. |
| Real advertiser checkout / payouts | **NOT FOUND** | There is no backend, payment checkout, webhook verification, moderation queue, or prize-pool operator. The sponsor button is intentionally disabled and no real payment or payout is attempted. |
| All 36 states, FCT, and global destination worlds | **PLANNED ONLY** | The identity/flight manifest can list regions and destinations, but the installed OSM packs cover only the four Lagos districts in `map_packs/manifest.json`. A listed/preview destination is not proof of an installed explorable world. |

## 3. Main system wiring

`World.ts` constructs and coordinates the existing Three.js systems. The
current core flow is:

1. `bootLagos.ts` selects the start configuration and loads the locally
   available map/road data.
2. `RealLagosChunkBuilder` projects OSM data into streamed chunks; the existing
   queue and `LagosRegion01` add the Lagos-specific roads, buildings, and
   roadside props.
3. `LagosGameplayManager` owns the HUD, player state, vehicle interaction,
   mapped robbery interactions, wanted escalation, and proximity prompts.
   `LagosTrafficManager` shares its loaded OSM drive graph with pursuit vehicles.
   `LagosStoryController` and `DynamicEventDirector` remain separate gameplay
   directors connected through `World`.
4. The `P` phone exposes the business, radio, election, and rewards views.
   `GlobalLifeSystem` remains the local save owner for wallet, needs, Street
   Cred, LP, and reward-request state.
5. Billboard screens are registered when their streamed chunk assets are
   created. `LagosGameplayManager` forwards nearby `E` input to the billboard
   manager; active ads replace the screen material and restore the original
   material after expiry or chunk unload.

## 4. Loyalty points and virtual-only rewards

### Earned milestones

LP is granted only through explicit game-system hooks:

| Milestone | Award |
|---|---:|
| First arrival in each supported district | 30 LP once per district ID |
| Story chapter completion | `100 + (20 × chapter number)` LP, once per chapter |
| Business acquisition or upgrade to a new level | 40 LP per business level |
| Seven consecutive daily check-ins | 50 LP at each seven-day streak milestone |
| Daily landmark briefcase | 75 LP, at most once per UTC date |

The current supported district-arrival hook can only record districts that the
player actually spawns into; selecting a different district in the map frame
is not treated as travel or a discovery. Future route travel should add a
verified arrival callback before granting further district milestones.

The briefcase is a generated in-world event beacon near the player, with a
visible 3D case and `E` interaction. It is not yet a fixed, surveyed landmark
hunt. The check-in and daily limit use the device UTC clock. Both rules can be
tampered with in a client, so they are suitable only for local play/testing.

The phone's Rewards tab exposes Loyalty Points, daily check-in, and the daily
briefcase as virtual progression only. It does not collect payout contact or
bank details and does not offer cash, airtime, or data redemption. The save
schema still reads legacy pending payout records for compatibility with older
local saves; they are not sent to a service or eligible for real payment.

## 5. Billboard rental prototype

- Nearby registered boards show `[E] Rent & Upload Billboard Ad` within a
  three-metre interaction range. Both configured campaign billboards and
  procedural roadside billboards are registered as their chunks load.
- The modal displays the slot ID, traffic tier, daily in-game Naira price,
  active owner and expiry, and accepts an owner label, headline, and JPG/PNG
  poster up to 1.5 MB.
- The poster is center-cropped to a 768 × 384 canvas and applied as a
  `THREE.CanvasTexture`. The active ad is stored in
  `localStorage` (`oneworld-billboard-ads-v1`) with a 24-hour expiry. The
  current model is one local active ad per registered slot.
- Rental charges are gameplay Naira only. Local storage failure rolls back the
  charge and reports the failure. Old campaign bonus claims remain available
  from configured billboard slots.
- A sponsor real-brand/music option is displayed but disabled. Before enabling
  checkout, add a server-owned booking endpoint, authentication, payment
  provider verification, webhook signature verification, idempotency, refund
  handling, upload scanning, content moderation, and a server-authoritative
  expiry/placement record. Never accept a client callback as proof of payment.

## 6. Performance, offline behavior, and licensing

- Do not replace the existing engine or remove the offline map packs.
- Dev Mode and the 3×3 chunk-oriented streaming path remain the low-cost
  default. Keep billboard canvases bounded, reject oversized uploads, dispose
  replaced textures, and avoid loading all city geometry at once.
- Satellite and elevation requests use public endpoints without an API key,
  but they are network-dependent. Cached tiles and procedural fallback improve
  resilience; only content included in the repository/build is guaranteed to
  be available fully offline.
- OSM data is attributed to OpenStreetMap contributors and carries ODbL terms;
  observe attribution and database/share-alike obligations for distributed
  derivatives. Do not describe the current packs as complete or exact.
- Ultra PBR, image uploads, Web Audio, and large maps should be tested on the
  target Intel HD 530 laptop and representative phones before performance
  claims are made. No 60 FPS guarantee is asserted by this document.

## 7. Recommended next milestones

1. Add district-route travel that changes the active world/map origin and
   records an actual destination arrival; only then award route/district LP.
2. Implement and profile Keke, Okada, and Cab transport alongside the existing
   car/Danfo systems, including fares, spawn/boarding, touch controls, and
   building entry validation.
3. Expand offline coverage incrementally with attributable source data,
   verified map packs, storage budgets, and precise per-region availability.
4. Add private/public/invite home access and social visits only with an
   appropriate multiplayer/backend design.
5. Keep loyalty prizes and real sponsor advertising disabled until secure
   server-side verification, moderation, data retention, and payment-provider
   integration are designed and tested.
6. Add focused automated/runtime checks for reward idempotency, daily rollover,
   malformed local saves, billboard upload size/type, expiry, chunk streaming,
   and mobile UI behavior.
