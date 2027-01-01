---
name: slide-studio-assets
description: Create, inspect, validate, and convert Slide Studio reusable structured assets (`.sldasset`) across all 8 asset kinds — `code_animation`, `code_component`, `scene_3d`, `background`, `text`, `shape`, `chart`, and `react_reference`. Use when designing custom CSS/SVG animations, interactive Canvas/WebGL/GLSL shaders, native 3D scenes, or previewing `studio_deck_apply` native operations.
---

# Slide Studio Structured Assets (`.sldasset`)

Slide Studio supports 8 structured asset kinds that remain editable and offline-safe inside presentations.

## Choosing the Right Asset Kind

- **`code_animation`**: Pure closed HTML/SVG markup + CSS `@keyframes`. Zero `<script>`, zero inline event handlers, zero external CDN links.
- **`code_component`**: Interactive JavaScript Canvas 2D, WebGL, or GLSL fragment shaders.
  - JS uses `draw({ canvas, width, height, time, pointer, parameters })`.
  - GLSL uses `u_resolution`, `u_time`, `u_pointer`, and `u_<paramName>`.
  - Always declare 2–6 semantic `parameters` sliders (lowercase letters/digits/underscore; avoid reserved `time`, `resolution`, `pointer`, `tex_*`) so users can tune the effect visually in Slide Studio's Inspector.
  - Set `transparentBackground: true` for foreground overlays.
- **`scene_3d`**: Native 3D primitives (`box`, `sphere`, `cylinder`, `cone`, `torus`, `plane`, `arch`, `roundedBox`), max 16 nodes, monotonically increasing track times from `0` to `1`.
- **`background`**: Solid, gradient, or animated Mesh preset backgrounds.
- **`chart`**: Full v180 glass-styled worksheet chart (`clearGlass`, `frostedGlass`, `glassFinish`, `barCornerRadius`, `elementStyles`).
- **`text` / `shape`**: Reusable styled typography or geometric primitives.
- **`react_reference`**: Component metadata reference (`name`, 40-char lowercase hex `revision`, `variant` in `JS-CSS`/`JS-TW`/`TS-CSS`/`TS-TW`). Must be imported via `.sldasset` (never via `slideIdForOp`).

## Workflow

1. Check asset schema: `sld_get_schemas({ target: "asset" })`
2. Pack asset: `sld_create_asset({ outputPath: "effect.sldasset", kind: "...", title: "...", ... })`
3. Validate: `sld_validate_asset({ path: "effect.sldasset" })`
4. Preview native insertion op (when targeting a live deck): `sld_to_native_operation({ path: "effect.sldasset", slide: "<slideUUID>", report: true })`
