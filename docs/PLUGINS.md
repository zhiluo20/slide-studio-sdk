# Slide Studio Plugins — OpenAI Codex & DeepSeek Harness

Slide Studio provides plugin packages for **OpenAI Codex** and **DeepSeek Harness (`dsh`)**, plus an opt-in **Live Editor MCP Bridge** inside Slide Studio for macOS (`v1.0.2+`).

> **Publication Note**: `@slidestudio/sdk`, `@slidestudio/mcp`, and `dsh-plugin-slide-studio` remain `"private": true` in source until explicitly published to public npm. Before npm publication, use the self-contained offline archives built by `node scripts/pack-codex-plugin.mjs` (verified in clean `/tmp` directories via `node scripts/verify-plugins-clean.mjs`).

## 1. Build & Clean-Directory Verify

```bash
node scripts/pack-codex-plugin.mjs
node scripts/verify-plugins-clean.mjs
```

Outputs under `release/`:
- `slide-studio-codex-desktop-0.3.0.zip` — Self-contained desktop Codex plugin bundling `./mcp/bin/slide-studio-mcp.mjs` and its locked `node_modules` (works offline in clean directories with zero npm lookups).
- `slide-studio-codex-curated-0.3.0.zip` — OpenAI Universal Plugin Directory package (Skills + CLI, no local stdio `.mcp.json` allowlist blocker; requires `@slidestudio/sdk` published on npm for `npx @slidestudio/sdk`).
- `dsh-plugin-slide-studio-0.3.0.zip` — Self-contained DeepSeek Harness (Cordis) plugin with vendored `@slidestudio/sdk` and `lib/live-bridge.mjs`.

## 2. Live Editor MCP Bridge (Slide Studio Mac `v1.0.2+`)

1. Open **Slide Studio** on macOS → **External Tools (外部工具)** → enable **对外实时 MCP 桥接**.
2. Explicitly verify the pinned target document (**绑定目标文稿**). The bridge defaults to **read-only**; writes require either approving each request in the isolated external approval HUD (unaffected by global Bypass) or explicitly toggling direct edits for the pinned document.
3. All `studio_deck_apply` writes require an explicit `baseRevision`, execute as all-or-nothing atomic transactions with `⌘Z` Undo, and support `documentId` + `idempotencyKey`.
4. Supports both `2026-07-28` (`server/discover`, `MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name`, `_meta`) and `2025-11-25` (`initialize`, `Mcp-Session-Id`, `DELETE /mcp` → `404`).
