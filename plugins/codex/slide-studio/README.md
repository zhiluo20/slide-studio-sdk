# Slide Studio — OpenAI Codex Plugin

Official OpenAI Codex plugin for [Slide Studio](https://github.com/zhiluo20/slide-studio-sdk) — create, validate, unpack, and live-edit portable `.sld` presentations and 8 structured `.sldasset` visual asset kinds.

## Included Skills

- **slide-studio-deck** — Create, inspect, validate, and unpack editable `.sld` presentations via CLI or MCP.
- **slide-studio-assets** — Author offline-safe CSS/SVG animations, interactive JS/WebGL/GLSL components with live parameter sliders, native 3D scenes, glass charts (v180), and `react_reference` packages.
- **slide-studio-live** — Connect to the running Slide Studio Mac app over its opt-in loopback Live MCP Bridge for atomic undoable (⌘Z) edits and WYSIWYG previews.

## Installation via Codex Marketplace

```bash
codex plugin marketplace add zhiluo20/slide-studio-sdk
codex plugin add slide-studio@slide-studio-sdk
```

## Requirements

- Node.js >= 22.12
- Optional: Slide Studio for macOS (`v1.0.2+`) with **External Tools → 对外实时 MCP 桥接** enabled for real-time editor control.
