# Contributing

Welcome. Slide Studio SDK is a deliberately small public exchange layer, separate from the proprietary native editor. Please open an issue describing the intended interchange behavior and a minimal reproduction before broad changes. Pull requests should include tests, keep the versioned JSON profile explicit, preserve unsupported-field rejection, and document any compatibility changes. Use original minimal examples. Do not upload private documents, access tokens, proprietary code, unlicensed fonts, copyrighted assets, or bundled application components. If a contribution incorporates third-party work, include its exact source, revision, creator, license and any modifications; preserve upstream notices. Contributions are licensed under the repository's Apache-2.0 license unless explicitly agreed otherwise. Please run:

```sh
npm test
node bin/slide-studio-sdk.mjs validate examples/demo.json
```

| Scope | What the two commands check |
| :---: | --- |
| <img src="docs/brand/sdk.png" width="40" alt="Slide Studio SDK"> | **SDK 0.1** · The tests check that rejected edits leave the deck unchanged. The CLI validates the two-slide demo. |
| <img src="docs/brand/slide-studio.png" width="40" alt="Slide Studio"> | **Native editor** · Neither command tests import or playback in the app. |
