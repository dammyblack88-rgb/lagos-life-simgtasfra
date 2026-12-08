<p align="center">
	<a href="https://jblaha.art/sketchbook/latest"><img src="./src/img/thumbnail.png"></a>
	<br>
	<a href="https://jblaha.art/sketchbook/latest">Live demo</a>
	<br>
</p>

# Final update (20. Feb 2023)

As I have no more interest in developing this project, it comes to a conclusion. In order to remain honest about the true state of the project, I am archiving this repository.

- If you wish to modify Sketchbook feel free to fork it.
- To see if someone is currently maintaining a fork, check out the [Network Graph](https://github.com/swift502/Sketchbook/network).

# 📒 Sketchbook

Simple web based game engine built on [three.js](https://github.com/mrdoob/three.js) and [cannon.js](https://github.com/schteppe/cannon.js) focused on third-person character controls and related gameplay mechanics.

Mostly a playground for exploring how conventional third person gameplay mechanics found in modern games work and recreating them in a general way.

## Features

* World
	* Three.js scene
	* Cannon.js physics
	* Variable timescale
	* Frame skipping
	* FXAA anti-aliasing
* Characters
	* Third-person camera
	* Raycast character controller with capsule collisions
	* General state system
	* Character AI
* Vehicles
	* Cars
	* Airplanes
	* Helicopters

## Lagos prototype

Run `npm run dev` or `npm start` and open `http://localhost:8080`. Oshodi Lagos
starts by default in Balanced mode with automatic quality adjustment enabled.
The game lowers rendering cost when frame times are slow; choose Ultra PBR in
the launcher or pause-menu settings to opt into the highest-cost visuals. The
page launcher switches between
Oshodi, Maryland, Surulere, the Third Mainland Bridge, graphics tiers, and the
original Sketchbook `world.glb`; Dev Mode remains available for modest
hardware. Paradise Heat is a separate project and is not included in this
repository. Both npm server commands set the Webpack 4 OpenSSL compatibility
option through a local Node wrapper.

### Develop in GitHub Codespaces

This repository includes a lightweight two-core Codespaces configuration with
Node.js 22 and Git LFS. Blender is optional and is not installed during
Codespace creation. The archived upstream remains unchanged; the active source
repository is private. In the terminal, start the Lagos preview:

```sh
npm run dev -- --host 0.0.0.0
```

Open the automatically forwarded port 8080 and visit `/lagos.html`. Codespaces
runs the editor and Webpack remotely; the browser still renders Three.js on the
device displaying the preview. To install Blender manually in a Linux
Codespace, run `bash scripts/setup-blender.sh`. For private-source deployment,
free notebook rendering, LFS, cost controls, and safe push commands, see
[Private, low-cost cloud workflow](./docs/CLOUD_DEVELOPMENT.md).

The optional deploy workflow publishes a browser build to Cloudflare Pages
Free when its repository variable and secrets are configured. The source stays
private; the deployed game itself is public.

Create a local Python environment and install the map importer dependencies
once while connected:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-map.txt
```

Then run `npm run map:install`. The OSMnx importer uses
`https://overpass-api.de` with bounded retries, falling back to the OpenStreetMap
map API if Overpass is unavailable. It fetches Oshodi, Maryland, Surulere, and a
2,500 m Third Mainland Bridge area centered at `6.4955, 3.3985`. Each completed
district is saved immediately, including its feature GeoJSON, road-graph node
and edge JSON, and game-ready map and road-graph JSON under
`build/assets/map-data/<district>/`. Existing verified packs are skipped; run
`npm run map:install -- --force` to refresh them. The manifest marks verified
OSM data, recording attribution, license, bounds, and feature counts. Runtime
packs retain `highway=bus_stop` node coordinates for offline BRT shelter placement.

The project uses Three.js, so GeoJSON is the direct format for road/building
vectors and offline rendering, and the accompanying JSON graph is suitable for
traffic/navigation waypoints. Use glTF/GLB for any separately authored static
3D assets; the importer does not synthesize city meshes.

OSM is community-surveyed data, not a complete digital twin: coverage,
building footprints, names, and heights vary by area, so these packs cannot
guarantee every Lagos street, house, or building. At startup, placeholder
features are excluded rather than presented as real map data. OSM attribution
and its ODbL license are included with downloaded map data and shown in the
launcher.

Lagos chunks stream in a 3x3 grid through the cooperative 3 ms asset queue.
road and structure colliders are prioritized before road meshes, buildings, and
street props. Dev Mode caps pixel ratio and disables FXAA and real-time shadows;
Balanced Mode uses soft shadows and PMREM reflections, while Ultra PBR Mode
adds FXAA and subtle bloom. OSM roads, sidewalks, and buildings already use
procedural albedo, normal, and roughness textures. The renderer uses ACES
tonemapping and sRGB output; Three.js r113 predates `SRGBColorSpace` and
`OutputPass`, so its compatible `sRGBEncoding` and gamma-correction pass are
used. The original Sketchbook `world.glb` remains available from the launcher.

Chunk contents are queued per mesh/entity with a 3 ms per-frame creation budget;
road and flyover colliders are prioritized ahead of structures and background
props. Unloading a chunk disposes its unshared geometry, materials, and textures.
Resources intentionally shared across chunks are registered as persistent so
streaming cannot dispose assets still used by later chunks.

The spawned Danfo supports `F` for the driver seat, `G` for the paid bench,
`E` near its side step or rear bumper, and `B` while facing a nearby NPC or
passenger to body-swap. The bench fare is ₦400. The HUD sits at the upper-left
and shows campaign CTAs, story objectives/dialogue, Naira, wanted level, and
hitch grip. Story data includes six chapters, including a fictional evidence
planting and phone tip-off casework sequence; tip-offs raise the player's wanted
level and send response units after the marked resident. Press `C` near a
resident to plant a marker, then open `P` → `Phone Tip-Off` to report it.
Campaigns and casework are fictional gameplay simulations; campaign rewards
are one-time per browser profile.

`ads-config.json` and `lagos-story.json` are loaded from the workspace root.
The six fictional campaign examples can be edited without changing TypeScript.

Procedural human-proportioned characters are used when no custom models are
available. Drop character `.glb` files (each at or below 8,000 triangles) in
`public/models/characters/`; place vehicles and props in
`public/models/vehicles/` and `public/models/props/`. `build/` is generated
output and is intentionally ignored by Git. `npm run dev`, `npm start`, and
`npm run build` regenerate the manifests automatically.
See [ASSET_MANIFEST.md](./ASSET_MANIFEST.md) for supported names and tags.
Draco decoding uses the local Three.js decoder files under
`public/vendor/draco/`; npm commands copy them from the installed Three.js
package. The Apache 2.0 license is included beside the decoder files. An
optional Blender map can still be loaded with
`world.lagosRegion01.loadMapGLB('build/assets/map_dev.glb')`.

For world props and vehicles made in Blender, copy `.glb` files into
`C:\Users\acer\Desktop\ONE_WORLD_ASSET_FACTORY\RAW_ASSETS\` or a categorized
folder under `V2_GLOBAL_EDITION\`, then run
`tools\asset_factory\watch_factory.ps1` in PowerShell. The watcher waits for a
file to finish copying, asks the installed Blender executable to normalize it,
and updates `public\MANIFEST\world_manifest.json` plus
`public\world-assets\`. The game polls that manifest while running. Set
`ONE_WORLD_GAME_ROOT` before starting the watcher if this checkout is in a
different folder. Region/category tags are inferred from the source folders;
review them before relying on an asset in a particular district. This workflow
uses local Blender and does not require a paid API or cloud service.

The launcher selects a country/region identity and starting life path. After
the world boots, the launcher collapses to a small Change button. Press `P` to
open the smartphone for jobs, currency exchange, property/material orders,
rent, flights, the local rich-list prototype, and the Business Empire, Radio,
and Elections apps. The Business Empire manages a staffed Danfo fleet (buses
follow the installed OSM road graph), tech hub, record label, and real-estate
portfolio; hourly income advances only with game time and is saved locally.
The radio generates original instrumental loops in-browser without a streaming
service; label releases are listed on Eko Pulse. Election candidates, campaign
funding, and map polling-unit markers are fictional gameplay simulation data,
not official or live polling. Press `V` in a vehicle to toggle the radio.

Press `B` inside a finished home to arrange, move, or store furniture. Home
expansions add separate interior spaces, a bathroom annex, and a small pool
compound; stored furniture and upgrades persist locally. Street Cred is earned
from label releases and Life Crossroads choices, which also unlock optional
opportunities in the pause-menu journal.

The world includes purchasable
plots, four construction stages, a reusable Caterpillar vehicle, an airport
flight desk (`E`), golden-hour lighting, shared road textures, sidewalks,
street furniture, and district landmarks. Only Lagos has a playable map pack;
other states and international destinations are listed as pending until their
map packs exist.

All planned features can be found in the [GitHub Projects](https://github.com/swift502/Sketchbook/projects).

## Usage

You can define your own scenes in Blender, and then read them with Sketchbook. Sketchbook needs to run on a local server such as [http-server](https://www.npmjs.com/package/http-server) or [webpack-dev-server](https://github.com/webpack/webpack-dev-server) to be able to load external assets.

<!-- #### Script tag -->

1. Import:

```html
<script src="sketchbook.min.js"></script>
```

2. Load a glb scene defined in Blender:

```javascript
const world = new Sketchbook.World('scene.glb');
```

<!--

#### NPM

1. Install:

```
npm i sketchbook
```

2. Import:

```javascript
import { World } from 'sketchbook';
```

3. Load a glb scene defined in Blender:

```javascript
const world = new World('scene.glb');
```

-->

## Contributing

1. Get the LTS version of [Node.js](https://nodejs.org/en/) 16
2. [Fork this repository](https://help.github.com/en/github/getting-started-with-github/fork-a-repo)
3. Run `npm install`
4. Run `npm run dev`
5. Make changes and test them out at http://localhost:8080
6. Commit and [make a pull request](https://help.github.com/en/github/collaborating-with-issues-and-pull-requests/creating-a-pull-request-from-a-fork)!

## Credits

Big thank you to each of the following github users for contributing to Sketchbook:

- [aleqsunder](https://github.com/aleqsunder)
- [barhatsor](https://github.com/barhatsor)
- [danshuri](https://github.com/danshuri)
