---
name: slide-studio-live
description: Control the running Slide Studio Mac app in real time via its opt-in loopback Live MCP Bridge (`sld_live_*` or `studio_*` tools). Use when the user asks to inspect, edit, add animations/charts/3D scenes, capture WYSIWYG previews, or start playback on the presentation currently open in Slide Studio.
---

# Slide Studio Live Editor Bridge

When the user enables **External Tools → 对外实时 MCP 桥接 (Live MCP Bridge)** in Slide Studio for macOS (`v1.0.2+`), you can inspect and atomically edit the currently open presentation with full `⌘Z` Undo support.

## Connecting

- Via `@slidestudio/mcp --live`: tools are named `sld_live_status`, `sld_live_get_app_state`, `sld_live_deck_read`, `sld_live_deck_capabilities`, `sld_live_deck_apply`, `sld_live_manage_slides`, `sld_live_edit_slide_content`, `sld_live_run_command`, `sld_live_capture_preview`, `sld_live_creative_search`, `sld_live_creative_apply`.
- Via direct Streamable HTTP (`http://127.0.0.1:<port>/mcp` with Bearer token from Slide Studio): tools are exposed directly as `studio_get_app_state`, `studio_deck_read`, `studio_deck_capabilities`, `studio_deck_apply`, `studio_manage_slides`, `studio_edit_slide_content`, `studio_run_command`, `studio_capture_slide_preview`, `studio_creative_search`, `studio_creative_apply`.

## Safe Live-Editing Workflow

1. **Check connection & state**: Call `sld_live_status` (if using proxy) and `studio_deck_read` to obtain the pinned `documentId`, current slide IDs, and the full composite `baseRevision` (`<64-hex-visual>.<16-hex-notes>`).
2. **Inspect schemas when needed**: Call `studio_deck_capabilities({ operations: [...] })` before constructing complex native operations.
3. **Apply atomic edits**: Every write call (`studio_deck_apply`, `studio_manage_slides`, `studio_edit_slide_content`, `studio_creative_apply`, `studio_run_command`) **requires** `documentId`, and all deck-mutating writes **require** the full composite `baseRevision` (legacy visual-only hashes are rejected). Pass a unique `idempotencyKey` (1–128 chars) when retrying after network disconnects so writes execute strictly once. Every commit automatically registers a single macOS Undo step.
4. **Verify visually**: Call `studio_capture_slide_preview({ slide_index: 1 })` to inspect the rendered PNG including live WebKit/GLSL layers.
5. **Never attempt blocked commands**: Website/HTML export (`exportHTML`, `exportWebsite`) and arbitrary local filesystem access are intentionally disabled on the Live Bridge.
