# ONE WORLD upgrade pass (extract over the project root)

Verified: `npm run build` passes and `tsc --noEmit` is clean. The built game boots in headless
Chromium (SwiftShader) and plays the opening cutscene with no game errors. Walking and camera feel
were NOT driven in a live free-roam session, and no Intel HD 530 FPS was measured.

## Changed source files
- src/ts/world/World.ts            frame delta clamped: Math.min(rawDelta, 0.05); camera Y sensitivity 0.7
- src/ts/characters/Character.ts   grounded start/pivot/stop is now snappy (exponential approach, capped turn); air physics unchanged
- src/ts/world/LagosGameplayManager.ts  speed penalty only at critical zero hunger/energy, gentle (0.88/0.9), eased
- src/ts/core/CameraOperator.ts    shoulder-side wall clearance + swap, smoothed collision recovery, 0.3 m padding, street-level pitch limits (-14..70), frame-rate independent zoom damping
- src/ts/world/GraphicsTierManager.ts  readable per-district golden-hour haze, lamp glow by mood
- src/ts/lagos/RealLagosChunkBuilder.ts  additive warm light pools under street lamps (1 draw call / chunk)
- src/ts/world/LagosContactShadows.ts    shadows follow every frame, face vehicle heading, footprint from collision shape
- src/ts/world/Sky.ts, src/lib/shaders/SkyShader.js  sky horizon blends into the fog colour (no seam)
- build/ regenerated.

LagosSurfaceTextures.ts already had weathered asphalt/concrete/facade textures, so it was left as is.
Character.ts tuning knobs: groundAccelerationRate, groundDecelerationRate, groundTurnRate, maxGroundTurnSpeed.
