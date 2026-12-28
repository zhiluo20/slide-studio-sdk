# Contributing

Welcome. Slide Studio SDK is a deliberately small public exchange layer, separate from the proprietary native editor. Please open an issue describing the intended interchange behavior and a minimal reproduction before broad changes.

Pull requests should include tests, keep the versioned JSON profile explicit, preserve unsupported-field rejection, and document any compatibility changes. Use original minimal examples. Do not upload private documents, access tokens, proprietary code, unlicensed fonts, copyrighted assets, or bundled application components. If a contribution incorporates third-party work, include its exact source, revision, creator, license and any modifications; preserve upstream notices. Contributions are licensed under the repository's Apache-2.0 license unless explicitly agreed otherwise.

## Check a profile change

For example, a new chart field can affect both the generated contract and the code that edits a worksheet. Test both paths with the same example.

```mermaid
flowchart TD
    accTitle: Two checks for a profile change
    accDescr: Regenerate schemas and bindings, update the runtime validators separately, then compare JavaScript and Python results.
    field["Profile change"] --> build["npm run build:schema"]
    field --> code["Update JS and Python"]
    build --> generated["npm run check:schema"]
    code --> cases["Run both test suites"]
    generated --> exchange["npm run test:exchange"]
    cases --> exchange
    classDef shared fill:#263453,stroke:#263453,color:#fff
    classDef generatedFiles fill:#EEF3FF,stroke:#4056B7,color:#263453
    classDef manual fill:#FFF1E8,stroke:#AA4626,color:#813316
    class field,exchange shared
    class build,generated generatedFiles
    class code,cases manual
```

When editing a profile, update the validators, declarations and Python bindings together. Run `npm run build:schema` to refresh the two v0.2 schemas, `schemas/asset-v0.2.guide.json`, `src/chart-contract.d.ts` and `python/slidestudio_sdk/_asset_contract.py`. Update the shared `tests/animation-credits.json` cases when changing credit handling. Leave the archived v0.1 schema unchanged.

## Before opening a pull request

Run these checks from a fresh source checkout:

```sh
npm ci --ignore-scripts
npm run check:schema
npm run check:types
npm test
npm run check:package
(cd python && python3 -B -m unittest discover -s tests)
npm run test:exchange
node bin/slide-studio-sdk.mjs validate examples/demo.json
```

| Scope | What the checks cover |
| :---: | --- |
| <img src="docs/brand/sdk.png" width="40" alt="Slide Studio SDK"> | **SDK 0.2** · The tests check that rejected edits leave the deck unchanged. The CLI validates the two-slide demo. The exchange tests compare JavaScript and Python results. |
| <img src="docs/brand/slide-studio.png" width="40" alt="Slide Studio"> | **Native editor** · None of these checks tests import or playback in the app. |

The core and optional adapter use separate manifests, lock files and test suites. Keep the core independent of client and protocol packages. For changes to CLI helpers or the adapter, use Node.js 22.12+ in a fresh checkout and also run:

```sh
(cd adapters/mcp && npm ci --ignore-scripts && npm test && npm run verify)
```

The adapter installs a snapshot of the local SDK, so install again in a fresh copy after changing the core. See `docs/RELEASE.md` in the source checkout for offline attachment checks. Neither package should be published to a registry.

For changes to native operations or archives, run [the native conformance tests](docs/FORMAT.md#verification) if the private development CLI is available; otherwise state that this was not verified.
