---
name: slide-studio-deck
description: Author, inspect, validate, and unpack editable Slide Studio (.sld) presentations using the Slide Studio SDK CLI (`npx @slidestudio/sdk`) or MCP tools (`sld_create_deck`, `sld_inspect`, `sld_validate_document`, `sld_unpack_deck`, `sld_get_schemas`). Use when building presentations, updating exchange `.sld` files, or creating v180 glass charts.
---

# Slide Studio Deck Authoring

Create and validate portable, editable Slide Studio presentations (`.sld`) on the `1920 × 1080` canvas.

## Preferred Tooling Order

1. If MCP tools (`sld_get_schemas`, `sld_create_deck`, `sld_inspect`, `sld_validate_document`, `sld_unpack_deck`) are registered, call them directly inside the configured workspace.
2. Otherwise use the CLI via `npx -y @slidestudio/sdk` (`slide-studio-sdk`).

## Workflow

1. **Fetch schemas first** when authoring complex charts or advanced fields:
   - MCP: `sld_get_schemas({ target: "document" })`
   - CLI: `npx @slidestudio/sdk schemas --target document`
2. **Author slide specs** in paint order (back-to-front: background → images → shapes → charts → text):
   - Canvas coordinate system is `1920 × 1080`.
   - Use RGBA objects `{ red, green, blue, opacity }` (0–1), never hex strings, inside `chartData`.
   - For glass charts (v180), set `worksheet.design.glassFinish` to `"engraved"`, `"segmented"`, or `"shapeOnly"` (never inside `elementStyles`).
   - Only slides after slide 1 may define an incoming `transition`.
3. **Pack & verify**:
   - MCP: `sld_create_deck({ outputPath: "deck.sld", slides: [...] })`
   - Verify with `sld_validate_document({ path: "deck.sld" })` and `sld_inspect({ path: "deck.sld" })`.

## Format Boundaries

- SDK tools work strictly on public exchange `.sld` archives.
- Never rename `.sldshow` to `.sld` or strip unknown native fields when a tool rejects a file.
- Never overwrite existing files without writing to a new `outputPath`.
