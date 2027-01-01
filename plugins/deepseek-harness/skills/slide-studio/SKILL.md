---
name: slide-studio
description: Create, validate, unpack, and live-edit Slide Studio (.sld) presentations and reusable structured assets (.sldasset) inside DeepSeek Harness (`dsh`).
---

# Slide Studio for DeepSeek Harness

Use the registered `slide_studio_*` (native Cordis plugin) or `mcp__slide-studio__sld_*` (`dsh-mcp-client`) tools to author presentations:

1. **Offline Deck & Asset Workflow**:
   - Inspect schemas with `slide_studio_get_schemas` / `sld_get_schemas`.
   - Pack editable decks with `slide_studio_create_deck` / `sld_create_deck`.
   - Pack 8 structured asset kinds (including CSS/SVG animations, JS/GLSL shaders with live parameter sliders, native 3D scenes, and v180 glass charts) with `slide_studio_create_asset` / `sld_create_asset`.
2. **Real-Time Live Editor Bridge (macOS)**:
   - Turn on **External Tools → 对外实时 MCP 桥接** in Slide Studio for Mac (`v1.0.2+`).
   - Verify connectivity with `slide_studio_live_status`, inspect the open presentation via `slide_studio_live_deck_read`, apply atomic undoable edits via `slide_studio_live_deck_apply`, and visually verify with `slide_studio_live_capture_preview`.
