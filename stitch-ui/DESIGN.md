---
name: Atmospheric Tactical Minimal
colors:
  surface: '#121318'
  surface-dim: '#121318'
  surface-bright: '#38393f'
  surface-container-lowest: '#0d0e13'
  surface-container-low: '#1a1b21'
  surface-container: '#1e1f25'
  surface-container-high: '#292a2f'
  surface-container-highest: '#34343a'
  on-surface: '#e3e1e9'
  on-surface-variant: '#e6bdb8'
  inverse-surface: '#e3e1e9'
  inverse-on-surface: '#2f3036'
  outline: '#ac8884'
  outline-variant: '#5c403c'
  surface-tint: '#ffb4ab'
  primary: '#ffb4ab'
  on-primary: '#690005'
  primary-container: '#dc2626'
  on-primary-container: '#fff6f5'
  inverse-primary: '#bf0715'
  secondary: '#ffb95f'
  on-secondary: '#472a00'
  secondary-container: '#ee9800'
  on-secondary-container: '#5b3800'
  tertiary: '#b9c8de'
  on-tertiary: '#233143'
  tertiary-container: '#647387'
  on-tertiary-container: '#f6f8ff'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#ffdad6'
  primary-fixed-dim: '#ffb4ab'
  on-primary-fixed: '#410002'
  on-primary-fixed-variant: '#93000b'
  secondary-fixed: '#ffddb8'
  secondary-fixed-dim: '#ffb95f'
  on-secondary-fixed: '#2a1700'
  on-secondary-fixed-variant: '#653e00'
  tertiary-fixed: '#d4e4fa'
  tertiary-fixed-dim: '#b9c8de'
  on-tertiary-fixed: '#0d1c2d'
  on-tertiary-fixed-variant: '#39485a'
  background: '#121318'
  on-background: '#e3e1e9'
  surface-variant: '#34343a'
typography:
  headline-xl:
    fontFamily: Space Grotesk
    fontSize: 40px
    fontWeight: '700'
    lineHeight: 48px
    letterSpacing: 0.08em
  headline-xl-mobile:
    fontFamily: Space Grotesk
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 36px
    letterSpacing: 0.06em
  headline-lg:
    fontFamily: Space Grotesk
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: 0.04em
  headline-md:
    fontFamily: Space Grotesk
    fontSize: 20px
    fontWeight: '500'
    lineHeight: 28px
    letterSpacing: 0.02em
  body-lg:
    fontFamily: Geist
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
    letterSpacing: 0em
  body-md:
    fontFamily: Geist
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
    letterSpacing: 0.01em
  body-sm:
    fontFamily: Geist
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 18px
    letterSpacing: 0.01em
  label-lg:
    fontFamily: JetBrains Mono
    fontSize: 13px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: 0.12em
  label-md:
    fontFamily: JetBrains Mono
    fontSize: 11px
    fontWeight: '500'
    lineHeight: 14px
    letterSpacing: 0.16em
  label-sm:
    fontFamily: JetBrains Mono
    fontSize: 9px
    fontWeight: '600'
    lineHeight: 12px
    letterSpacing: 0.2em
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  gutter: 1rem
  margin: 1.25rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 0.75rem
  space-lg: 1.25rem
  space-xl: 2rem
---

## Brand & Style

This design system delivers an evocative, cinematic AAA interface calibrated for portrait-first mobile exploration. The visual tone is grounded, mysterious, and tense—inspired by volumetric night environments, wet asphalt reflecting amber navigation beacons, and restrained ember telemetry. Interface chrome is stripped to vital operational data to maximize the sense of world immersion and environmental scale.

Tactical minimalism anchors the layout: visual layers suggest depth through atmospheric optical blurs, faint hairline reticles, vignette framing, and selective luminous accents. The emotional response is one of solitary discovery, precision control, and heightened suspense.

## Colors

The palette operates in subterranean darkness, utilizing abyssal blacks and charcoal midnight shades to build low-luminance canvas planes.

- **Primary (`#DC2626`)**: Ember crimson reserved exclusively for threat warnings, key directional waypoints, active tactical states, and critical mission triggers. It must never dominate neutral surfaces.
- **Secondary (`#F59E0B`)**: Low-intensity sodium-vapor amber, simulating distant streetlamps and low-voltage field power indicators. Used for active discoveries, objective progress, and warm focal pings.
- **Tertiary (`#94A3B8`)**: Cool slate mist used for atmospheric hairline geometry, passive reticle ticks, and subdued contextual readouts.
- **Neutral (`#090A0F`)**: Deep cosmic asphalt base. Surfaces shift subtly between `#060709`, `#0D0F14`, and `#161922` to establish depth without relying on colored fills.

## Typography

Typography bridges stark editorial presence with military sensor instrumentation.

- **Headlines (`Space Grotesk`)**: Wide-tracked, geometric, and authoritative. Display copy must be set in uppercase with deliberate letter spacing to invoke high-budget cinematic title cards.
- **Body (`Geist`)**: Razor-sharp neutral sans-serif delivering effortless legibility against dark, photographic backdrops and low-opacity scrims.
- **Labels & Overlays (`JetBrains Mono`)**: Monospaced tactical readout style. Rendered in small scale with exaggerated tracking to convey telemetry, GPS coordinates, vital status metrics, and equipment indexing.

## Layout & Spacing

Designed primarily for single-handed mobile portrait immersion, the layout utilizes an edge-to-edge fluid viewport wrapped in an optical vignette.

- **Safe Zones & Letterboxing**: Top and bottom edges feature cinematic letterbox bands (48px top status area, 84px bottom thumb-cluster zone) overlaid with radial shadow falls to protect text readability over real-time environments.
- **Thumb-Zone Clustering**: Tactical interaction nodes, weapon selectors, dynamic quick-slots, and map toggles sit within the lower 35% of the display.
- **Grid Structure**: 4-column layout on mobile devices with 1rem gutters. Overlays anchor directly to screen corners using precise, minimal reticle markers rather than boxed containers.

## Elevation & Depth

Visual hierarchy rejects drop shadows in favor of volumetric atmospheric layers and luminance contrasts.

- **Atmospheric Scrims**: Background planes use subtle radial falloffs (`rgba(9, 10, 15, 0.85)`) coupled with 16px to 24px hardware-accelerated backdrop blur to mimic viewing through damp observation glass.
- **Vignette Framing**: The perimeter of the screen is framed by a permanent, non-interactive radial vignette (`radial-gradient(ellipse at center, transparent 60%, rgba(0, 0, 0, 0.75) 100%)`) providing theatrical focus.
- **Hairline Ghost Borders**: Modals, tactical cards, and HUD modules are bounded by 1px semi-transparent borders (`rgba(148, 163, 184, 0.12)`), accented at cardinal corners with small L-shaped reticle marks.
- **Luminance Emission**: Elevated interactive items emit subtle, tight ember glows (`box-shadow: 0 0 12px rgba(220, 38, 38, 0.35)`) rather than traditional drop shadows.

## Shapes

The interface embraces tight, angular geometry with subtle corner dampening (`roundedness: 1`). Radius is kept to a strict 0.25rem (4px) on cards, panels, and indicators to maintain a sharp, military-spec aesthetic while avoiding uncomfortable visual spikes on handheld touch screens. Interactive badges and chip indicators use cut-corner chamfers or minimal 2px radii to reflect hardened tactical field gear.

## Components

### Action Triggers & Tactical Buttons
- **Primary Trigger**: High-contrast, dark-fill button backed by an ember hairline border (`#DC2626`). Label is uppercase `label-md` tracking wide. On active state, the border intensifies and an internal crimson gradient pulse washes horizontally.
- **Subdued Ghost Action**: Transparent base framed with low-opacity slate lines (`rgba(148, 163, 184, 0.2)`). Displays high tactile feedback on press through haptic timing and momentary white flare border shifts.

### Field Chips & Status Badges
- Compact rectangular modules displaying single-row system states (e.g., `FREQ // 94.2`, `RAD: SAFE`).
- Accompanied by a 6px breathing status LED dot (amber or crimson) on the leading edge.

### Environmental Lists & Dossiers
- Borderless list items separated by 1px faint horizontal dividers (`rgba(255, 255, 255, 0.05)`).
- Items reveal an ember highlight notch on the left margin upon drag or active focus.

### Form Inputs & Adjusters
- Darkened monolithic input troughs (`#0D0F14`) featuring monospaced cursor carats and top-aligned micro labels.
- Focus is indicated by corner reticles snapping into high-contrast crimson.

### HUD Observation Cards
- Minimal semi-transparent black surfaces (`rgba(9, 10, 15, 0.75)`) layered over 20px backdrop blur.
- Outer corners feature clipped tactical framing brackets, ensuring high contrast against dynamic open-world lighting conditions.

### Audio/Visual Waveform Indicators
- Real-time segmented bar clusters for audio presence, atmospheric radiation, and stealth posture.
- Bars illuminate sequentially using amber-to-crimson thresholds.