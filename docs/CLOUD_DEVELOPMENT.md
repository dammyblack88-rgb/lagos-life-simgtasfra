# Private, low-cost cloud workflow

## What this repository runs

This is the existing browser game: TypeScript, Three.js 0.113, Cannon.js, and
Webpack 4. It remains a browser-rendered game; Codespaces builds and serves it,
while the device opening the preview performs the Three.js rendering. No
Unreal/Unity migration or hosted GPU is part of this setup.

## Free-tier limits and cost controls

- The Codespaces configuration requests a 2-core machine and installs only
  Node.js 22, Git LFS, and the locked npm dependencies. GitHub Free personal
  accounts currently include 120 compute hours and 15 GB-month of storage.
  A 2-core codespace consumes two compute hours per wall-clock hour, or about
  60 active hours per billing month. Organization-owned accounts do not get
  that personal-account Codespaces allowance.
- Private-repository Actions runs use the account's included compute allowance.
  CI only builds changed pull requests; when Cloudflare is explicitly enabled,
  the deployment workflow runs on every push to `main`, including docs-only
  changes.
- `.gitignore` excludes `node_modules/`, `build/`, `dist/`, `.cache/`, generated
  map tiles, local environments, and local ZIP archives. `.gitattributes`
  excludes build/deploy outputs from LFS. Raw models, Blender scenes, source
  audio, and source textures outside those outputs are LFS-managed.
- Cloudflare Pages Free currently allows 500 builds per month, 20,000 files,
  and 25 MiB per individual file. The deploy packager omits the 26 MB legacy
  Sketchbook `world.glb` from the public site and fails if another published
  file exceeds the per-file limit. The source copy remains private in Git LFS.
- Free GPU notebook availability and time limits change. Kaggle and Colab do
  not guarantee a particular GPU model, weekly quota, or uninterrupted session.
  This pipeline is manual and never starts paid GitHub GPU runners.

No repository configuration can guarantee zero billing if account-level
overages are enabled. Before use, set GitHub Actions and Codespaces budgets to
stop usage at $0 beyond included allowances (or disable paid overages), monitor
Git LFS bandwidth/storage, and keep Cloudflare on its Free plan without adding
paid Workers or R2 products.

## Codespaces

Create a Codespace on the repository's `main` branch. The first creation pulls
the tracked LFS assets and runs `npm ci`; later starts do not reinstall
dependencies. The container requests two CPUs and automatically opens port 8080
as a browser preview.

```sh
npm run dev -- --host 0.0.0.0
```

Open `/lagos.html` on the forwarded port. Blender is intentionally not installed
at container creation. When CPU-side Blender tooling is needed in a Linux
Codespace, install it manually:

```sh
bash scripts/setup-blender.sh
```

This installs Blender from the base image's Debian repositories and does not
provide a GPU.

## Optional Kaggle or Colab Blender processing

Use a free notebook with a GPU enabled, place the source asset in its input
filesystem, install a Blender build with Cycles support, and upload this
repository's `scripts/render_colab_kaggle.py`. The script can be run with normal
Python; it launches Blender headlessly. It imports `.blend`, `.glb`, `.gltf`,
or `.fbx`, downsizes large image textures to the selected maximum, optionally
bakes diffuse color maps and renders a preview, then exports a packed GLB.
Diffuse baking requires active UV maps. `--device gpu` fails clearly when
Blender cannot detect a supported GPU.

In a Linux notebook, install the notebook's available Blender package if one
isn't already present:

```sh
apt-get update -qq
apt-get install -y --no-install-recommends blender
blender --version
```

Confirm the selected Blender build can see its GPU backend before starting a
long bake. A successful export without `--render-output` or
`--bake-diffuse` does not use the GPU.

Example notebook command:

```sh
python scripts/render_colab_kaggle.py \
  --input /kaggle/input/lagos-assets/danfo.blend \
  --output /kaggle/working/danfo.glb \
  --device gpu \
  --bake-diffuse \
  --texture-size 1024 \
  --render-output /kaggle/working/danfo-preview.png
```

Download the exported GLB from the notebook and place approved runtime models
in `public/models/` before committing. Do not put notebook credentials or
service tokens in the repository. GPU processing and asset review are manual;
the notebook does not push files to GitHub.

### MakeHuman / Blender character assets

Export the rigged MakeHuman character from Blender as an FBX (or save it as a
`.blend`) with its actions and active UV maps. Run the existing processing
script in the GPU notebook to bake the character's color texture and package
its animations:

```sh
python scripts/render_colab_kaggle.py \
  --input /kaggle/input/lagos-assets/player.blend \
  --output /kaggle/working/player_lagos.glb \
  --device gpu \
  --bake-diffuse \
  --texture-size 1024
```

Download the GLB to `public/models/characters/` and run `npm run build`.
Runtime animation matching recognizes common idle, walk, run, and sprint
labels, including namespaced Blender action names. Keep the rig compatible with
the clips; matching a clip name does not retarget a different skeleton. The
asset-manifest build skips files that are still Git LFS pointer stubs. Restore
tracked model content with `git lfs pull` or replace it with the reviewed GLB
before expecting that character to load.

## Private live deployment

GitHub Pages on the Free plan is not compatible with this private source
repository. The selected alternative is Cloudflare Pages Free using a direct
upload from GitHub Actions. The deployed game site is public, but its source
repository remains private.

1. On Cloudflare Free, create a Pages project named
   `lagos-life-simgtasfra` with production branch `main`.
2. Create a Cloudflare API token limited to that account's Pages edit
   permission. In the private GitHub repository, add Actions secrets
   `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
3. Add the Actions repository variable `ENABLE_CF_PAGES` with value `true`.
   Without this explicit flag the deploy job is skipped.
4. Push any commit to `main`. The workflow runs `npm ci`, builds the existing
   Webpack app, packages only its web entry points/runtime assets, and deploys
   to `https://lagos-life-simgtasfra.pages.dev`.

The Cloudflare account ID is visible in the account dashboard. Keep the token
only in GitHub Actions secrets. `npm run prepare:deploy` writes only to the
ignored `dist/site/` directory; it does not copy map tiles or the whole source
tree into the public site.

## Git LFS and safe initial push

Git is already initialized in this checkout, Git LFS is installed, and the
destination repository `dammyblack88-rgb/lagos-life-simgtasfra` is private.
The `origin` remote points to this private destination; the archived project
remote is retained separately as `upstream-archive`.

```sh
git init
git lfs install
git lfs track "*.blend" "*.glb" "*.gltf" "*.fbx" "*.wav" "*.mp3" "*.png" "*.jpg" "*.jpeg" "*.webp" "*.exr" "*.hdr" "*.tif" "*.tiff" "*.ktx2"
git config lfs.locksverify true

git check-ignore -v node_modules build build/assets/map-data/example.png dist
git check-attr filter lockable -- src/blend/world.blend public/models/legacy/world.glb public/data/lagos/osm/oshodi.json map_packs/oshodi.geojson build/assets/map-data/oshodi/ground/0_0.png
git lfs status
```

Map-pack JSON/GeoJSON files stay text in Git and are marked `lockable`;
`.blend` files are LFS-managed and lockable. Enable Git LFS locking in the
repository settings if the team will use locks.

The destination was verified empty before the initial push. The local `main`
branch contains a clean root commit rather than the archived upstream history.
Review the staged list before committing; the ignore rules keep `build/`,
`dist/`, `node_modules/`, map tiles, `.venv/`, and ZIP archives out.

```sh
gh auth setup-git
gh repo view dammyblack88-rgb/lagos-life-simgtasfra --json visibility,isPrivate
git add .
git status --short
git diff --cached --stat
git diff --cached --check
git lfs status
git lfs ls-files

git commit -m "Document five-phase Lagos game roadmap"
git push -u origin main
```

Do not use `git push --force`. If the remote is no longer empty, stop and inspect
its history rather than overwriting it.
