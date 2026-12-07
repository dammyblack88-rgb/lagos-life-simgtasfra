# Phase 0 — Licensing, Privacy, and Deployment Audit

**Audit date:** 2026-12-07
**Scope:** Configuration and repository documentation only; no remote account,
secret, or service inspection was performed.

## Licensing and provenance

- The root `LICENSE` is MIT, with the original 2020 Sketchbook copyright
  notice. Preserve required notices when distributing derived code.
- The project documents OpenStreetMap data attribution and ODbL licensing in
  map-pack metadata and the game UI.
- The local Draco decoder is documented as Apache 2.0 and includes its
  license notice.
- `.gitattributes` tracks GLB/GLTF/FBX and source art/audio formats with Git
  LFS. Build, deploy, and generated map outputs are excluded from LFS.
- The runtime manifest records hashes and sizes but has no license fields;
  all 33 current entries have `source_file: null`. This is a material
  provenance gap, not evidence that any individual model is unlicensed.
- `ASSET_MANIFEST.md` calls out the jerrycan's missing license metadata.
  The unavailable starter archive cannot be cleared for redistribution from
  this inspection.

## Privacy and external services

- The documented game is browser-first and keeps gameplay profiles/rewards
  local; no account or payout backend was verified in this checkout.
- Optional satellite/elevation imagery can require first-time network access;
  local map data and procedural fallbacks remain available.
- The deployment workflow publishes the packaged site publicly while the
  source repository is described as private. This audit did not verify GitHub
  or Cloudflare account settings.
- Cloudflare deployment is gated by `ENABLE_CF_PAGES` and uses
  `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` repository secrets. Keep
  those credentials out of client code and public configuration.

## CI/deployment

- Pull-request validation builds the application and checks whitespace.
- The `main` deployment workflow is conditional, downloads selected public
  LFS assets, runs the build and deploy packager, then invokes Wrangler.
- The static deploy is a public website; keeping the Git repository private
  does not make deployed assets private.
- Deployment should remain disabled until asset provenance, public payload,
  costs, and account-level overages have been reviewed.
