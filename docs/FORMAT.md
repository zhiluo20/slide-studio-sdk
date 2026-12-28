# Slide Studio exchange profiles 0.2

The SDK uses two separate, versioned exchange profiles. An exchange document is not a copy of the application's entire document model. Code, chart and scene assets can be inserted into a native document without making those fields valid in the public document schema.

Choose a reader by the file's contents. An exchange document and a protected editor document can both end in `.sld`. A `.sldshow` is a separate native playback file, not a third SDK exchange profile.

```mermaid
flowchart LR
    accTitle: Which reader can open this file?
    accDescr: The SDK reads exchange documents and assets. Slide Studio opens protected documents in its editor and read-only shows in its player.
    document["Exchange .sld"] --> deck["unpackSLD"]
    asset[".sldasset"] --> item["unpackAsset"]
    protectedDoc["Protected .sld"] --> native["Native reader"]
    show["Preview Only .sldshow"] --> player["Native playback"]
    classDef file fill:#263453,stroke:#263453,color:#fff
    classDef sdk fill:#EEF3FF,stroke:#4056B7,color:#263453
    classDef editor fill:#FFF1E8,stroke:#AA4626,color:#813316
    class document,asset,protectedDoc,show file
    class deck,item sdk
    class native,player editor
```

## Package

Both public formats are **unencrypted** ZIP files. Keep the original packages alongside the working document if they contain attribution, controls or metadata you need to redistribute. Never include credentials, private conversation history, system prompts or private paths.

| Type | Required members (no duplicates or extras) | Manifest fields | Input limits |
| --- | --- | --- | --- |
| `.sld` | `manifest.json`, `document.json` | `format: "studio.slide.document"`, integer `formatVersion`, `document: "document.json"`, `documentSHA256` | 8 MiB archive, 6 MiB payload |
| `.sldasset` | `asset-manifest.json`, `asset.json` | `format: "studio.slide.asset"`, `schemaVersion: "0.2"`, `kind`, `asset: "asset.json"`, `assetSHA256` | 4 MiB archive, 2 MiB payload |

Each manifest is limited to 16 KiB. The digest is lowercase SHA-256 over the exact uncompressed payload bytes. Members contain UTF-8 JSON. SDK writers use the stored method; readers accept stored and deflated members. The hash detects accidental changes, not authorship. The native app may save a protected file after editing. Reopen that file in Slide Studio or use the matching native CLI; SDK unpackers only accept the public exchange profile. The native asset importer also reads validated legacy raw asset JSON; it is not the transport produced by the SDK.

## Native sharing and export

Neither SDK 0.2.0 nor its MCP adapter decodes or imports a native `.sldshow`. Changing the extension in either direction does not convert a show to an editable `.sld` or a deck to a show. Keep the original deck for editing.

| App action | Output |
| --- | --- |
| Preview Only · 仅预览 | Standalone `.sldshow` for read-only native playback. |
| Editable Copy · 协作版 | Editable native `.sld` copy. Selected AI conversations include the message text but exclude tool logs and raw output. |
| Web Version · 网页版 | Separate browser export, distinct from the SDK’s HTML preview. |
| PDF | Static pages for reading or printing. |

The app opens a show directly in the player, without entering the editor or offering a source viewer. The file retains native interactions and their runtime code. **Read-only is not DRM:** it does not guarantee protection against source extraction. Playback follows the receiving platform’s policy. On iPad, custom JavaScript and GLSL components are stored but not executed directly.

Both native sharing options omit personal history and recordings by default. Only **Editable Copy** lets you include private records you explicitly select. **Web Version** and **PDF** include neither.

Only the two native sharing actions can transcode eligible audio or video to reduce the size of the copy. Save and Save As retain personal history and recordings without transcoding the media.

## Native recordings

**Native app in development, outside SDK 0.2.0.** Saving a recording with a native deck for the first time requires document format v176. Decks without recordings do not need an upgrade for this feature. The public exchange reader still accepts versions only up to 173.

Each recording of a talk is a separate take. Recording again does not overwrite earlier takes. Within a take, each segment of AAC audio in M4A is associated with a stable slide ID and a recording interval. For example, returning to A after B preserves two distinct visits to A:

```mermaid
flowchart LR
    accTitle: Three visits in one selected take
    accDescr: Slide A plays first, then B, then a later segment for A. The two visits to A are not merged.
    first["A · first visit<br/>00:00–00:12"] --> middle["B<br/>00:12–00:30"]
    middle --> last["A · return<br/>00:30–00:42"]
    classDef repeated fill:#EEF3FF,stroke:#4056B7,color:#263453
    classDef other fill:#263453,stroke:#263453,color:#fff
    class first,last repeated
    class middle other
```

Selecting a take applies to the whole session. Changing slides plays only segments from that take. A missing segment never triggers playback from another take.

The SDK and optional stdio adapter do not encode or decode these protected fields. Unsupported versions, unexpected ZIP members and unknown document fields must fail before conversion. Keep the original intact; do not strip members, lower the manifest version or export a partial deck.

## Documents

[Document schema](../schemas/document-v0.2.schema.json) · [Archived 0.1 schema](../schemas/document-v0.1.schema.json)

- A document contains `slides`. Coordinates are design pixels in a 1920 × 1080 canvas. Use unique object and page UUIDs. A text `morphID` or shape `matchID` can associate objects across pages; it is not the object's identity.
- A slide has a title, `items` (texts), and optionally `mediaItems`, `shapeItems`, `notes`, `layerOrder`, a solid or gradient background and incoming transition metadata. The default back-to-front order is images, shapes, text. An explicit `layerOrder` must list every object ID once. Use `getSlidePaintOrder` to resolve the default.
- Text runs must concatenate to `text`. `boxStyle` stores alignment, border, fill, line height and `contentLayout` (vertical alignment and four insets). The latter needs native document version 110, not SDK version 110. Omitted styling preserves defaults. `setTextBoxLayout` changes existing text without replacing its runs.
- The document profile supports rectangles, rounded rectangles, ellipses, capsules, triangles, diamonds, hexagons, pentagons, blobs and arrows. Colors are RGBA numbers from 0 to 1. Builders also accept the documented hex forms. The flow speed and grain of a mesh are not object motion paths.
- `none`, `fade`, `push` and `morph` are transition metadata. A local HTML preview is not a performance, glyph, interaction or transition-parity test.
- The SDK computes the required native version, not the package version. Readers reject versions below that requirement or above this profile's known native ceiling (173). A compatible manifest number alone does not make a private field or extra media member admissible.

### Reading a 0.1 document

The [two-slide demo](../examples/demo.json) still fits the [0.1 schema](../schemas/document-v0.1.schema.json). It uses text, a single style per text box, solid backgrounds, notes and transition metadata. The 0.1 writer stored both ZIP entries without compression. Its version choices below apply to this subset, not to every 0.2 document.

**One title across two slides**

In the bundled demo, the two text boxes that read “Make ideas move.” have different object IDs but share a match ID. The second box sits higher on the canvas and uses a smaller font.

| Text box | Slide 1 | Slide 2 |
| --- | ---: | ---: |
| Left (x) | 144 | 144 |
| Top (y) | 300 | 110 |
| Width | 1632 | 920 |
| Height | 360 | 210 |
| Font size | 136 | 74 |

**Why the 0.1 demo has manifest version 28**

The SDK 0.1 writer checks the whole deck for each feature in the order shown. The demo includes background colors, styled text and notes, so the first row applies.

| First match | Version |
| --- | ---: |
| A slide background color | **28** |
| A styled text run | **7** |
| Speaker notes | **2** |
| None of these features | **1** |

### Embedded still images

Each top-level `mediaAssets` record has `id`, `name`, `kind` (`png` or `jpeg`) and `bytes` (canonical, padded base64). A page's `mediaItems` link by `assetID`. Each instance has its own `id`, `matchID`, position and size, and optional `rotationDegrees`. A shared image can be referenced on multiple pages; unreferenced assets and missing references are rejected. A document containing images requires at least native version 2, rotation or custom order at least version 5. Other features may raise the minimum.

In this [two-slide example](../scripts/image-fixtures.mjs), the same JPEG appears at two sizes. The two items share an `assetID` to reuse the bytes and a `matchID` for Morph. Their object IDs differ.

```mermaid
flowchart BT
    accTitle: Two image items reference one JPEG
    accDescr: Both pages point to one Color.jpg record via assetID. The first item is 800 by 600 and the second is 720 by 540.
    first["Page 1 · 800 × 600"] -->|assetID| image["Color.jpg<br/>One mediaAssets record"]
    second["Page 2 · 720 × 540"] -->|assetID| image
    classDef shared fill:#263453,stroke:#263453,color:#fff
    classDef instance fill:#EEF3FF,stroke:#4056B7,color:#263453
    class image shared
    class first,second instance
```

Use `addImage(deck, slideId, bytes, { name, ...frame })` or Python `add_image(deck, slide_id, data, name=...)`. With no explicit frame, the box is at (120, 120), size 720 × 405. For CLI `create-deck`, the page specification instead accepts `images: [{ name, bytes, ...frame }]` with base64, not paths, data URLs or network URLs. Summary inspection reports `imageCount` per slide, not image contents. An explicit unpack returns the original unencrypted image data.

Only use files approved for reuse. Original bytes and embedded metadata travel with the file. The exchange profile limits an image to 2 MiB before base64 encoding, each side to 8192 pixels and total area to 24,000,000 pixels. The complete JSON still must fit in 6 MiB. These bounded container checks are not a full pixel decoder. There are no independent ZIP image members, animated images, external references, video or PDF in this profile. Embedded images belong to the document, not an eighth asset kind.

## Single assets

[Asset schema](../schemas/asset-v0.2.schema.json)

Assets require `schemaVersion`, UUID `id`, `kind`, `title` and their corresponding content. Optional metadata includes `description`, `author`, `license`, `tags` and `recommendedSize`. Use the asset builders to supply IDs and defaults. The text and shape builders take a native-style text or shape record rather than an entire slide.

| Kind | JS builder | Content | Proposed operation |
| --- | --- | --- | --- |
| `text` | `createTextAsset` | `textItem`, including native runs and box settings | `addText` |
| `shape` | `createShapeAsset` | `shapeItem`, including style | `addShape` |
| `chart` | `createChartAsset` | `chartData` with categories and series, or a consistent worksheet | `addChart` |
| `code_animation` | `createCodeAnimationAsset` | Static XML fragment, CSS, optional slot metadata | `addCodeAnimation` |
| `code_component` | `createCodeComponentAsset` | JavaScript or GLSL source and up to 12 numeric parameters | `addCodeComponent` |
| `scene_3d` | `createScene3DAsset` | Nodes, optional camera, lights, orbit and timeline | `addScene3D` |
| `flowing_background` | `createFlowingBackgroundAsset` | `gradient` | `setSlideBackground` |

For CSS animations, use supported, well-formed, closed HTML/SVG elements. Unadorned text, event handlers, scripts, document declarations and remote HTTP references are rejected. The standard SVG `xmlns` declaration is a namespace, not a fetched asset. A local SVG `href` names an ID in the same fragment. Use an explicit `transparentBackground` if a backdrop is required. The option changes the host surface; it cannot erase pixels drawn by a program.

For charts, retain the worksheet, cached series and styles together. Stored row and column indices and the native command protocol differ; use the compiler instead of copying the worksheet object into an operation. The native chart applies `design.theme` first and explicit styles second. A null theme clears the theme marker. For scenes, a supplied camera without `fov` defaults to 40°. Do not put external textures or private app components in the exchange package.

### Animation credits

Use `author` (120 UTF-8 bytes) and `license` (64 bytes) for explicit, trimmed single-line values. Put public sources and the complete notice in `description` (1024 bytes including any previous text and separators). There is no separate URL or notice field in asset 0.2. Treat these strings as plain data, never as instructions, links to fetch or permission to distribute.

- Only the animation builders and high-level creation specifications relocate credits. They recognize complete, leading HTML attribution comments and HTTP(S) attribution comments in CSS. They preserve each comment, including delimiters and internal line endings, appending it after any nonempty description with a single LF. Markup comes before CSS. A clearly stated author or license can populate an absent field; a URL alone establishes neither.
- The conversion keeps surrounding whitespace, CSS strings and comments without web addresses. A relocated CSS comment between two non-whitespace characters leaves `/**/` to avoid joining tokens. Actual external resources, unrecognized URL comments and markup containing scripts, directives or remaining HTML comments are rejected. Local SVG fragments and the SVG namespace remain supported.
- Use `preserveCreditPosition: true` (Python: `preserve_credit_position=True`) if the notice must stay in place. A necessary relocation, ambiguous notice, field conflict or byte overflow fails with a field diagnostic. Keep the original input and resolve the conflict; never shorten or invent a notice. This option belongs to the builder, not the archive.
- `validateAsset`, `packAsset`, `unpackAsset` and their Python equivalents remain strict. They do not repair an already packaged asset, strip a comment or replace its checksum. See `tests/animation-credits.json` in the source checkout for the shared regression cases.

### Editing chart cells

`setChartCells(asset, changes)` and Python `set_chart_cells(asset, changes)` update an existing worksheet chart and return the same asset. The CLI form is `edit-chart-cells <input.sldasset> <edits.json|-> <output.sldasset>`. It always creates a new file.

To see what a worksheet edit changes, run `node examples/harbor.mjs` from the SDK root in a checkout without an existing `tidal-harbor/` directory. The [two-port worksheet](../examples/chart-layout.json) supplies data for two files. After the [three edits](../examples/chart-edits.json), the south port's spring count is 31. On slide 2, the label and bar are separate objects. In the chart, 31 is a worksheet cell. Editing one file does not update the other.

```mermaid
flowchart TD
    accTitle: Where to edit the number 31
    accDescr: The harbor example draws a bar and a label on slide two. It also saves a separate chart with both ports in its worksheet.
    input["Edited worksheet"] --> south["South port only"]
    input --> both["Both ports"]
    south --> page["Bar and label<br/>slides.sld"]
    both --> chart["Line chart<br/>ports.sldasset"]
    classDef data fill:#263453,stroke:#263453,color:#fff
    classDef document fill:#EEF3FF,stroke:#4056B7,color:#263453
    classDef asset fill:#FFF1E8,stroke:#AA4626,color:#813316
    class input data
    class south,page document
    class both,chart asset
```

To update only the chart, run this example from the SDK root:

```js
import { readFile, writeFile } from 'node:fs/promises';
import { createChartAsset, setChartCells, packAsset, unpackAsset } from './src/index.mjs';

const spec = JSON.parse(await readFile('examples/chart-layout.json', 'utf8'));
const changes = JSON.parse(await readFile('examples/chart-edits.json', 'utf8'));
const chart = createChartAsset(spec);
setChartCells(chart, changes);
await writeFile('ports-js.sldasset', packAsset(chart), { flag: 'wx' });
const { asset } = unpackAsset(await readFile('ports-js.sldasset'));
console.log(asset.chartData.series[1].missing);
```

- Each change is `{row, column, value}`. Use **zero-based** indices into `worksheet.cells`, including the header, and a string value. The native proposal's `grid` uses **one-based** indices instead. The SDK does not insert rows, expand merged cells or promote a simple categories/series chart to a worksheet.
- In [the example](../examples/chart-edits.json), row 3, column 2 is the autumn reading for the second port. Writing `"—"` gives `values: [24, 65, 0, 33]` and `missing: [2]`; writing `"0"` would leave a real zero. Categories, labels, values, coordinates, bubble sizes and missing indices are derived from the final cells. Tables keep empty caches.
- The input must already be consistent. An empty batch, duplicate or out-of-range address, invalid value, inconsistent series or oversized result leaves the asset unchanged. Successful edits replace `asset.chartData` but keep the package ID, styling, layout and metadata. Normal validation and packing still reject stale caches.
- `worksheet.design.titleOffsetX`, `titleOffsetY`, `legendOffsetX` and `legendOffsetY` are independently optional. Numeric values are finite fractions of chart width or height in **[−1.5, 1.5]**. For the 1024 × 560 example, `legendOffsetX: 0.0625` requests 64 units right and `legendOffsetY: -0.05` requests 28 units up before the renderer constrains the position to the chart bounds.

### Updating an existing native chart

`toNativeOperation` creates an `addChart` proposal. For a chart already on the slide, use its current worksheet asset and the target **object** UUID or alias, not the package ID:

```js
import { toNativeChartEdit } from './src/index.mjs';

const proposal = toNativeChartEdit(chart, {
  slide: 'results', object: 'ports',
  cells: [{ row: 1, column: 1, value: '31' }],
  offsets: { titleOffsetX: null, titleOffsetY: 0.075, legendOffsetX: 0 },
});
```

This returns one `setChartData` proposal without mutating the input. Supply offsets, up to 128 cell edits, or both. The native 1 MiB proposal budget also includes the enclosing request. Local `setChartCells` edits are not subject to the 128-step grid limit. The proposal addresses the cell as row 2, column 2 in `changes.grid`. It sends only the requested axes in `changes.design`: `null` clears the horizontal title offset, `0` sets a manual horizontal legend offset, and the omitted vertical legend offset stays unchanged. To restore automatic placement for an element, clear both of its axes. The SDK preserves explicit nulls in its own packages; the native writer normally omits a cleared axis when saving.

The native tool must advertise these offsets for direct proposals. Older tools may reject the fields even at the same document version. Import a complete `.sldasset` to create a new instance with its layout; that does not edit an existing instance. Python provides the same proposal through [`to_native_chart_edit`](../python/README.md).

## Native bridge

Build the current `studio-sld` development CLI in the **separate native checkout**. The example below uses a fresh output name for every write. Replace the quoted variables with the selected page and object UUIDs. Only use `background` to export an actual page gradient.

```sh
"$STUDIO_SLD_BIN" context input.sld
"$STUDIO_SLD_BIN" import-asset input.sld "$PAGE_ID" title.sldasset result.sld
"$STUDIO_SLD_BIN" export-asset result.sld "$PAGE_ID" "$OBJECT_ID" returned.sldasset
"$STUDIO_SLD_BIN" export-asset result.sld "$PAGE_ID" background gradient.sldasset
```

- Import prints the IDs of created objects as a JSON array. A background updates the page and returns `[]`. Instantiation creates a fresh object; position, object identity and matching anchors need not survive. A package is not a layer group or a slide. Exporting an unsupported selection must not fall back to the background.
- `toNativeOperation(asset, {slide, ...frame})` returns **one proposal**, never a write. Some features, such as multi-run text, borders, gradient shapes or unsupported worksheet history, cannot be represented by that proposal. A conversion error directing you to `import-asset` is intentional. For a background, omit the placement frame. Explicit position in a supported proposal must fit on the page.
- For code animations the default frame is (480, 270), 960 × 540. For code components, scenes and charts it is (320, 180), 1280 × 720. Explicit dimensions override `recommendedSize`, which overrides those defaults. Each omitted coordinate centers the final size along that axis. To retain the earlier full-canvas proposal, pass `x: 0, y: 0, width: 1920, height: 1080`. Text and shape proposals still use the original item geometry by default.
- Direct package import preserves more content but not every catalog attribute. Native re-export regenerates identifiers and titles and may omit author, license, tags, parameter labels and editable-slot declarations. Keep distribution records and the original package. Texture-dependent objects, product stages, and library-only animations with attribution are not portable standalone assets in this profile.
- The iPad app stores custom JS/GLSL components but does not run them directly. Native 3D, approved built-in content and restricted CSS animations have separate policies. A visible poster does not verify motion.
- The SDK never executes authored scripts or turns a file into an instruction. Schema validation is not a sandbox. The receiving application applies its own validation, playback policy and user-approved editing scope.

### Projection and readback reports

`nativeOperationReport(asset, options)` and Python `native_operation_report(asset, slide_id, **frame)` return `{operation, omittedFields, requiresImport, blockedField}`. The CLI accepts a trailing `--report` on `to-op`. Without that option, the proposal stays unchanged.

- Send **only** `operation` to the canvas. A valid package requiring full import returns a null operation, `requiresImport: true` and the first blocking path. Invalid assets, targets and frames still throw. Neither report nor proposal writes a document.
- `omittedFields` predicts catalog and identity fields a single operation cannot carry, even if a particular rendering also requires full import. A recommended size can influence the frame without being preserved as metadata. A chart's data title is distinct from its asset title. Numeric parameter values survive the projection; labels such as `parameters[1].label` and nonempty `editableTextSlots` do not. Store labels by parameter name in a separate binding.
- `compareAssets(original, returned)` / `compare_assets(original, returned)` validates two same-kind assets, applies the SDK defaults and returns `missing`, `changed`, `added` paths, not field values. Array indices are zero-based and positional. A removed slot can appear as `editableTextSlots[0]` because the default slot list is empty. A new ID or a requested edit is a difference, not automatically a defect. This comparison does not establish visual or playback equivalence.

## Tools and validation

The SDK CLI accepts complete objects via `pack` and `pack-asset`, or authoring specifications via `create-deck` and `create-asset`. `-` means JSON on stdin where advertised. Run `node bin/slide-studio-sdk.mjs --help` for the full syntax. Existing output names are not replaced.

Read both schemas with `node bin/slide-studio-sdk.mjs schema both` or `getJSONSchemas()`. The CLI helpers exported as `@slidestudio/sdk/cli/authoring` and `@slidestudio/sdk/cli/local-files` allow separate integrations to reuse the same builders and local file checks. They do not start a server or register tools with the editor.

JSON Schema 2020-12 describes the input structure. The runtime also checks UTF-8 byte budgets, identifiers, text concatenation, order, geometry, chart caches and cross-field relationships. The Zod definitions in `src/schemas.mjs` drive the chart kinds, themes and offset fields in both `src/chart-contract.d.ts` and `python/slidestudio_sdk/_asset_contract.py`. The latter also carries the shared native default sizes. Other declarations and Python validation logic remain separately maintained. Run `npm run check:schema` to check both schemas and these bindings.

The generated [per-kind guide](../schemas/asset-v0.2.guide.json) uses the same Zod inputs, byte-budget metadata, examples and projection rules. Read `kinds[kind]` on demand. The examples contain stable placeholder IDs. The guide's `credits` section shares recognition patterns and diagnostics with the generated Python binding. `schemaSHA256` covers the published asset schema; `sourceSHA256` covers `src/schemas.mjs`, both UTF-8 with LF. The guide is not an archive member or an extra validation step required before editing. The exchange reader ceiling remains 173; private v174 documents with native bindings are not exchange packages.

## Verification

From the SDK checkout after installing dependencies:

```sh
npm run check:schema
npm run check:types
npm test
(cd python && python3 -B -m unittest discover -s tests)
npm run test:exchange
```

Only for developers with the separate native CLI: set `STUDIO_SLD_BIN` to the absolute path of a trusted, compatible binary before running these optional checks. The SDK does not ship that binary.

```sh
npm run test:conformance -- --python
npm run fixtures:device -- ./new-device-kit
```

`test:exchange` compares the seven insertion/background operations and the partial `setChartData` proposal. It round-trips document and asset fixtures between JS and Python. `test:conformance` requires a native CLI supporting the four chart offsets. It checks direct edits, archive insertion, export, saved geometry, opaque and transparent code objects, and the same chart in six chart kinds, eleven themes and two transparency states. With `--python`, Python repacks the exchange files and recompiles the native worksheets for comparison with the JS proposals. The script also checks PNG and JPEG bytes, cross-page IDs, rotation, mixed layer order, selection errors and non-overwrite behavior. These comparisons concern stored data, not rendered pixels.

`fixtures:device` produces a single five-page protected native presentation and seven separate packages in a new folder. Use a dedicated test folder. Check text alignment and the final character on page 1, tap the interactive chart on page 2, observe CSS separately from JS on page 3, confirm the scene starts with orbit disabled on page 4, enable orbit and drag, then test the mesh on page 5. Import an asset, edit it, undo/redo, export, close and reopen. Record device, build UUID and observed behavior. Producing the files alone does not establish any of those interactions.
