# Slide Studio SDK

**Make ideas move.** An open developer SDK for creating editable, portable presentations for Slide Studio (意映工坊).

[中文](README.zh-CN.md) · [Format reference](docs/FORMAT.md) · [Acknowledgements](ACKNOWLEDGEMENTS.md) · [Slide Studio](https://www.mecury.co.uk/slide-studio/)

The SDK is independently developed and licensed under Apache-2.0. The native Slide Studio app remains proprietary. The goal is a presentation ecosystem where developers, researchers, educators, AI agents and creative tools can generate and exchange structured decks without embedding the editor.

## Quick start

Requires Node.js 20 or later. No dependencies to install.

```sh
git clone https://github.com/zhiluo20/slide-studio-sdk.git
cd slide-studio-sdk
npm test
node bin/slide-studio-sdk.mjs demo sample.json
node bin/slide-studio-sdk.mjs validate sample.json
node bin/slide-studio-sdk.mjs pack sample.json sample.sld
node bin/slide-studio-sdk.mjs html sample.json preview.html
```

Open `preview.html` locally in your browser; use arrow keys or the navigation buttons. `sample.sld` is an editable unencrypted exchange package compatible with the tested Slide Studio development reader. CLI output files are never overwritten. The npm registry package is not yet published.

### JavaScript API

```js
import { createDeck, addText, addSlide, packSLD, renderHTML } from './src/index.mjs';
import { writeFile } from 'node:fs/promises';

const deck = createDeck('My first presentation');
addText(deck, deck.slides[0].id, 'Hello, Slide Studio!', {
  x: 120, y: 240, width: 1680, height: 200,
  fontSize: 100, color: '#B95B42', bold: true
});
addSlide(deck, 'Next steps', {
  notes: 'Presenter notes', background: '#F4F0EA',
  transition: { preset: 'fade', direction: 'left', durationMS: 450 }
});
await writeFile('hello.sld', packSLD(deck), { flag: 'wx' });
await writeFile('hello.html', renderHTML(deck), { flag: 'wx' });
```

## Current capabilities

- JSON Schema and strict runtime validation for a versioned text-deck exchange profile.
- JavaScript API, TypeScript declarations and CLI, without third-party dependencies.
- Editable text boxes, uniform text styling, slide backgrounds, speaker notes, and transition metadata.
- Standalone HTML preview (basic static rendering) and SHA-256-checked portable SLD generation.
- A fully original example deck and automated validation; a local native CLI round-trip was verified.

### Roadmap

Additional interchange features (images, shapes, diagrams, charts), React/HTML component adapter contracts, safe plugin integration, AI agent tools, richer playback and versioned interoperability fixtures. These are planned, not shipped. [Contributions](CONTRIBUTING.md) are welcome; avoid adding dependencies or creative resources without verifying rights and preserving notices.

## License and attribution

[Apache-2.0](LICENSE) applies to the SDK's original materials. It does not relicense the separate Slide Studio editor or its assets. See [ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md) for the creators and open projects that helped inspire the broader product, and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the SDK release boundary.
