# Phase 0 — Toolchain, Dependency, and Build Audit

**Audit date:** 2026-12-07

## Installed toolchain observed

| Tool/package | Observed version or status |
|---|---|
| Node.js | 22.16.0 |
| npm | 10.9.2 |
| TypeScript | 3.9.10 |
| Three.js | 0.113.0 |
| Webpack | 4.46.0 |
| Yuka | 0.7.8 |
| Cannon.js | Vendored at `src/lib/cannon/cannon.js`; not installed as an npm package. |
| Dependencies | `node_modules/` already exists. No install or restore was run. |

The repository includes `package-lock.json` (lockfile version 2). The active
dependency set is deliberately based on the existing Three.js/Sketchbook
runtime; Phase 0 does not recommend replacing that engine or adding packages.

## Available scripts

- `npm run dev` / `npm start`: Webpack development server; README documents
  port 8080.
- `npm run build`: regenerates character/model manifests and builds the game
  bundle and Asset Workshop bundle.
- `npm run assets:build`: builds the Asset Workshop.
- `npm run prepare:deploy`: packages the static deployment under ignored
  `dist/site/`.
- `npm run map:build-sectors`: derives bounded sector packs from local map
  sources.
- `npm run map:install`: downloads map data and is outside this audit.

There is no `test` script in `package.json`. Pull-request CI runs `npm ci`,
`npm run build`, and `git diff --check`; this Phase 0 did not run builds or
tests.

## Compatibility and operational notes

- Webpack 4 is used with a local OpenSSL compatibility wrapper under Node 22.
  Avoid upgrading the toolchain until a separate, tested migration is approved.
- Webpack and TypeScript resolve Cannon.js through a local alias, which is why
  `require('cannon')` is not expected to resolve as an npm dependency.
- The deploy workflow fetches `wrangler@4` through `npx --yes` when deployment
  is enabled; this is a CI-time network dependency, not an audit-time install.
- npm scripts regenerate manifests and copy Draco decoder files. They were not
  invoked for this read-only audit.
