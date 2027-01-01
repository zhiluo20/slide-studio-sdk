# dsh-plugin-slide-studio

Official DeepSeek Harness (`dsh` / Cordis) plugin for [Slide Studio](https://github.com/zhiluo20/slide-studio-sdk).

## Install

### Option A: Native Cordis Plugin
```bash
dsh plugin --profile web add dsh-plugin-slide-studio
```

### Option B: Via `@deepseek-ai/dsh-mcp-client` / `dsh-mcp-market`
See [`cordis.patch.example.yml`](./cordis.patch.example.yml) and [`dsh-mcp-market.entry.json`](./dsh-mcp-market.entry.json).

## Capabilities

- **9 Offline Workspace Tools**: `slide_studio_get_schemas`, `slide_studio_inspect`, `slide_studio_inspect_asset`, `slide_studio_validate_document`, `slide_studio_create_deck`, `slide_studio_create_asset`, `slide_studio_unpack_deck`, `slide_studio_unpack_asset`, `slide_studio_to_native_operation`.
- **11 Live Editor Bridge Tools** (opt-in on Slide Studio Mac `v1.0.2+`): `slide_studio_live_status`, `slide_studio_live_get_app_state`, `slide_studio_live_deck_read`, `slide_studio_live_deck_capabilities`, `slide_studio_live_deck_apply`, `slide_studio_live_manage_slides`, `slide_studio_live_edit_slide_content`, `slide_studio_live_run_command`, `slide_studio_live_capture_preview`, `slide_studio_live_creative_search`, `slide_studio_live_creative_apply`.
