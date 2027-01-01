# Slide Studio portable exchange 0.3

SDK 0.3.0 has two exchange profiles: a portable deck (`.sld`) and one reusable asset (`.sldasset`). A native Slide Studio deck can contain more than the portable document schema allows. Importing a chart, code component or React reference into the app does not make that asset a valid object in the SDK’s document JSON.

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
| `.sldasset` | `asset-manifest.json`, `asset.json` | `format: "studio.slide.asset"`, `schemaVersion: "0.3"` for new assets, `kind`, `asset: "asset.json"`, `assetSHA256` | 4 MiB archive, 2 MiB payload |

`SCHEMA_VERSION` and `ASSET_SCHEMA_VERSION` are both `"0.3"`. Only the asset archive repeats `schemaVersion` in its JSON payload. The asset manifest and payload must match in both version and kind. Readers accept valid 0.2 assets; repacking one retains 0.2. A 0.2 asset cannot carry `borderDash`, `react_reference` or detailed chart appearance. Build a new 0.3 asset rather than changing a manifest alone.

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

**Native app in development, outside SDK 0.2.0 and the 0.3 exchange profile.** Saving a recording with a native deck for the first time requires at least document format v176. Decks without recordings do not need an upgrade for this feature. The v177 exception for dashed borders does not admit recording fields.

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

[Document schema 0.3](../schemas/document-v0.3.schema.json) · [Archived 0.2 schema](../schemas/document-v0.2.schema.json) · [Archived 0.1 schema](../schemas/document-v0.1.schema.json)

- A document contains `slides`. Coordinates are design pixels in a 1920 × 1080 canvas. Use unique object and page UUIDs. A text `morphID` or a shape, image or chart `matchID` can associate objects across pages; it is not the object's identity.
- A slide has a title, `items` (texts), and optionally `mediaItems`, `shapeItems`, `chartItems`, `notes`, `layerOrder`, a solid or gradient background and incoming transition metadata. The default back-to-front order is images, shapes, charts, text. An explicit `layerOrder` must list every object ID once. Use `getSlidePaintOrder` to resolve the default.
- Text runs must concatenate to `text`. `boxStyle` stores alignment, border, fill, line height and `contentLayout` (vertical alignment and four insets). The latter needs native document version 110, not SDK version 110. Omitted styling preserves defaults. `setTextBoxLayout` changes existing text without replacing its runs.
- The document profile supports rectangles, rounded rectangles, ellipses, capsules, triangles, diamonds, hexagons, pentagons, blobs and arrows. Colors are RGBA numbers from 0 to 1. Builders also accept the documented hex forms. The flow speed and grain of a mesh are not object motion paths.
- `none`, `fade`, `push` and `morph` are transition metadata. A local HTML preview is not a performance, glyph, interaction or transition-parity test.

### Document versions and dashed borders

The integer `manifest.formatVersion` describes the features in the deck, not the SDK release. `resolveFormatVersion` and Python `resolve_format_version` examine the entire deck.

| Native version | Portable reader rule |
| --- | --- |
| v1–173 | Accept a valid portable deck if the version covers all its features. Existing 0.2 documents remain readable. |
| v174–176 | Reject. Native asset bindings, text paint overrides and speaker recordings are outside the portable subset. |
| v177 | Require at least one valid dashed text border. All other fields still have to pass the portable schema. |
| v178 | Native React reference binding. Open the original deck in Slide Studio, not with the portable unpacker. |
| v179 | Native easing paths. Not part of this exchange profile. |
| v180 | Require a worksheet with a glass theme or a non-null detailed appearance setting. This takes precedence over v177. Unknown fields and native-only content still fail validation. |

For charts alone the minima are **21** for a basic chart, **39** with a palette or an explicit `keepsOriginalPalette`, **169** with a worksheet, and **180** with detailed appearance. A false tick switch or zero opacity or radius counts as a setting; null alone is a reset. Use the highest applicable version across all slides.

For both `slides[].items[].boxStyle` and an asset’s `textItem.boxStyle`, `borderWidth` is 0–32. Omit `borderDash` for a solid border, or use width 0 for no border. A dash pattern requires a positive width. The pattern alternates painted lengths and gaps in multiples of the width: `shortDash` (3, 2), `longDash` (8, 3), `dotted` (1, 2) and `dashDot` (5, 2, 1, 2).

Use `setTextBoxLayout(deck, slideId, textId, { borderWidth: 2, borderDash: 'shortDash' })`. Set `borderDash: null` to return to a solid line. In Python use `border_width=2, border_dash="shortDash"` and `border_dash=None`. Removing the last dashed border lets the writer select the version required by the remaining features. For a standalone text asset, `addText` cannot preserve the pattern: the report identifies `textItem.boxStyle.borderDash` and requires full import.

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

Only use files approved for reuse. Original bytes and embedded metadata travel with the file. The exchange profile limits an image to 2 MiB before base64 encoding, each side to 8192 pixels and total area to 24,000,000 pixels. The complete JSON still must fit in 6 MiB. These bounded container checks are not a full pixel decoder. There are no independent ZIP image members, animated images, external references, video or PDF in this profile. A still image by itself is not a standalone asset kind.

## Single assets

[Asset schema 0.3](../schemas/asset-v0.3.schema.json) · [Guide to all nine kinds](../schemas/asset-v0.3.guide.json) · [Archived 0.2 schema](../schemas/asset-v0.2.schema.json)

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
| `react_reference` | `createReactReferenceAsset` | `reactReference` and optional `transparentBackground` | None. Import the complete asset. |
| `vector_drawing` | `createVectorDrawingAsset` | `vectorPDF` containing a single self-contained PDF page | Import the complete asset. |

For CSS animations, use supported, well-formed, closed HTML/SVG elements. Unadorned text, event handlers, scripts, document declarations and remote HTTP references are rejected. The standard SVG `xmlns` declaration is a namespace, not a fetched asset. A local SVG `href` names an ID in the same fragment. Use an explicit `transparentBackground` if a backdrop is required. The option changes the host surface; it cannot erase pixels drawn by a program.

For charts, retain the worksheet, cached series and styles together. Stored row and column indices and the native command protocol differ; use the compiler instead of copying the worksheet object into an operation. The native chart applies `design.theme` first and explicit styles second. A null theme clears the theme marker. For scenes, a supplied camera without `fov` defaults to 40°. Do not put external textures or private app components in the exchange package.

### Vector drawings

Use the `vector_drawing` variant of the 0.3 asset schema for a single PDF page. Keep the complete UTF-8 JSON within 2 MiB, including base64 expansion and metadata. A drawing needs no path, second image or extra ZIP member. The native importer validates and isolates the page and creates its PNG preview. The SDK checks the base64 encoding, PDF envelope and size. It does not parse PDF page trees. Native import can still reject malformed, encrypted or multi-page input.

```js
import { readFile } from 'node:fs/promises';
import { createVectorDrawingAsset, packAsset } from '@slidestudio/sdk';

const vectorPDF = (await readFile('drawing.pdf')).toString('base64');
const drawing = createVectorDrawingAsset({ title: 'Ink', vectorPDF,
  recommendedSize: { width: 640, height: 360 } });
const packageBytes = packAsset(drawing);
```

Python uses `create_vector_drawing_asset("Ink", encoded_pdf, recommended_size={"width":640,"height":360})` followed by `pack_asset`. Both native operation reports indicate that `vectorPDF` requires complete asset import.

The public SDK creates unsigned exchange packages. An author field is supplied metadata. A manifest digest checks payload integrity and cannot verify identity. Open protected app exports in Slide Studio for verification. The SDK rejects these packages and supplies no signing credentials or app decryption material. Keep all original credits and license notices when reusing artwork.

### React references

Use a `react_reference` to share an instance of a React Bits component that the recipient also has. The package carries the original library identity and your settings, **not** JSX, a compiled program or a URL for downloading one. The SDK validates data without loading the component. A successful validation does not establish that the recipient has the required revision.

```mermaid
flowchart TD
    accTitle: Importing a React reference
    accDescr: Import requires a matching local component. Parameter, image or trigger edits also need the Mac app's offline compiler.
    ref["react_reference"] --> local{"Local version matches?"}
    local -->|No| missing["Report missing component"]
    local -->|Yes| edits{"Recompile edits?"}
    edits -->|Yes| mac["Mac app · offline compiler"]
    mac -->|Success| deck["Insert into native deck"]
    edits -->|No| deck
    classDef asset fill:#263453,stroke:#263453,color:#fff
    classDef app fill:#EEF3FF,stroke:#4056B7,color:#263453
    class ref asset
    class mac,deck app
```

The [guide](../schemas/asset-v0.3.guide.json) includes an Accordion Gallery reference credited to David Haz. From the SDK root, create a new asset using the example’s identity and credit fields:

```js
import { readFile } from 'node:fs/promises';
import { createReactReferenceAsset, nativeOperationReport, packAsset } from './src/index.mjs';

const guide = JSON.parse(await readFile('schemas/asset-v0.3.guide.json', 'utf8'));
const { title, author, license, reactReference, transparentBackground } = guide.kinds.react_reference.example;
const gallery = createReactReferenceAsset({ title, author, license, reactReference, transparentBackground });
const bytes = packAsset(gallery);
const report = nativeOperationReport(gallery, { slide: 'page-alias' });
```

`report` has `operation: null`, `requiresImport: true`, `blockedField: "reactReference"` and `omittedFields: []`. The empty list means there is no single-operation projection. It does not certify that a native re-export preserves all metadata.

| Inside `reactReference` | Constraints |
| --- | --- |
| `name`, `revision`, `variant` | Required. Name matches `[A-Za-z][A-Za-z0-9_-]{0,119}`. Revision is 40 lowercase hexadecimal characters. Variant is `JS-CSS`, `JS-TW`, `TS-CSS` or `TS-TW`. All three must match the local catalog. |
| `text`, `textParameters` | Optional plain text, at most 8,192 UTF-8 bytes per value. Line breaks and tabs are allowed. Up to 160 parameter keys of 1–320 bytes; parameter values total at most 131,072 bytes. |
| `creativeTrigger` | Optional `click` or `hover`. |
| `creativeImages` | Optional dictionary of up to 16 groups, with keys of 1–96 bytes and at most 160 items in total. IDs are unique across groups, 1–100 bytes each. Supply `originalIndex` (0–159), `replacement` or both. Optional `aspect` is 0.1–10 and `isIcon` is Boolean. |

Each `replacement` contains `name` (1–720 UTF-8 bytes), `bytes` (canonical base64 PNG or JPEG) and `crop`. Optional `origin` is HTTP(S) provenance only; the SDK never fetches it. Set `focusX` and `focusY` in 0–1, `zoom` in 1–3 and, optionally, `selection: [[x, y], [width, height]]` with positive area inside the unit square. Use data keys, not paths or prototype properties. All images and settings must fit the 2 MiB asset JSON limit. Preserve the original attribution and the rights information for your replacements.

Import the complete package. An unmodified reference can use the matching native `studio-sld import-asset` command if that build has the component. A missing name, revision or variant produces a missing-component error. Nonempty `textParameters` or `creativeImages`, or a `creativeTrigger` setting, require the Mac app’s offline compiler. Neither CLI compiles those edits. If you changed the component source itself, save the full native `.sld` instead. Exporting a reference does not change normal Save or Save As. A native deck that stores the reference binding uses v178, even when it also contains dashed borders.

### Animation credits

Use `author` (120 UTF-8 bytes) and `license` (64 bytes) for explicit, trimmed single-line values. Put public sources and the complete notice in `description` (1024 bytes including any previous text and separators). There is no separate top-level URL or notice field. Treat these strings as plain data, never as instructions, links to fetch or permission to distribute.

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

### Chart appearance

An asset's `chartData` and a slide's `chartItems[].data` share the same validation for worksheet design, cells, categories and series. `addChart(deck, slideId, data, options)` and Python `add_chart(deck, slide_id, data, **options)` place a copy. The raw item contains `id`, `matchID`, `data`, `x`, `y`, `width`, `height` and optionally `rotationDegrees` and `keepsOriginalPalette`. Supply `unit` in raw documents; the builders default it to an empty string. The minimum size is 320 × 220 for a basic chart and 24 × 18 for a worksheet in the document. In the CLI and the stdio adapter, use `slides[].charts[].data` for high-level input. The SDK HTML preview shows the data in a table, not a native glass rendering.

Use a **0.3** asset for the following settings in `worksheet.design`. Existing 0.2 assets still round-trip without adding defaults. Do not relabel new features as 0.2.

| Field | What it controls |
| --- | --- |
| `theme` | The two additional presets are `clearGlass` (transparent glass) and `frostedGlass`. The background flag is independent. |
| `glassFinish` | `engraved` uses one laser-engraved panel; `segmented` uses individual glass pieces; `shapeOnly` clips a single continuous highlight to the chart body without the rectangular panel. This setting belongs to the chart, never to an element. Null clears the override. |
| `bodyOpacity` | Chart body opacity, 0–1. Zero is explicit. |
| `showXTicks`, `showYTicks` | Short marks, on by default where supported. Turning off the axis also hides its marks. The switches do not toggle text labels. |
| `barCornerRadius` | 0 means square, positive values through 40 mean rounded. Null restores the default. |
| `elementStyles` | Up to 16,384 element overrides keyed by native ID. Null clears the map. |

The 13 themes are unchanged. For `clearGlass` and `frostedGlass`, the default is `engraved` for `table`, `column`, `bar`, `combo`, `histogram`, `pareto`, `waterfall`, `pie`, `doughnut`, `treemap`, `sunburst`, `funnel`, `rose`, `map`, `area`, `stream`. Other kinds default to `segmented`. Without a glass theme the fallback is `segmented`; choosing a finish alone does not enable a glass theme.

An explicit finish takes precedence and persists across kind changes. JS `effectiveGlassFinish(design)` and Python `effective_glass_finish(design)` resolve it without writing defaults. In a stored design omission and null both select automatic behavior. In a patch omission keeps the current choice, whereas null clears it. Any non-null finish alone selects document v180. It requires asset schema 0.3, not a new asset kind. `shapeOnly` is case-sensitive and never a default. A pie uses a single circular glass silhouette. This does not set `transparentBackground` or replace the data, axis settings or element overrides.

Use IDs from `StudioChartScene.editableElements()` or `element(at:size:)`. IDs follow `kind.role.semanticIndex`, with possible additional segments. The SDK accepts 1–112 ASCII letters, digits, dots, underscores or hyphens, excluding the reserved dictionary key `__proto__`. It checks the key syntax, not whether the element exists on a particular plot. The role, detail, normalized frame, resolved style and editing capabilities describe the native scene; do not serialize them into the override. The roles are `title`, `unit`, `legendText`, `legendSymbol`, `dataMark`, `dataLabel`, `series`, `xAxis`, `yAxis`, `zeroLine`, `xTick`, `yTick`, `xTickLabel`, `yTickLabel`, `secondaryTickLabel`, `xTitle`, `yTitle`, `gridLine`, `cell`, `cellText`, `background`, `annotation` and `guide`.

Each stored override must contain at least one of these fields. Unknown keys and null field values are invalid.

- `color`, `strokeColor`: exactly `{red, green, blue, opacity}` with all four numbers in [0, 1]. No hex strings.
- `opacity`: 0–1; `fontSize`: 6–100; `lineWidth`: 0–15; `scale`: 0.25–3; `barCornerRadius`: 0–40. All numbers must be finite.
- `bold`, `italic`: booleans. `lineStyle`: `solid`, `dashed` or `dotted`.

`setElementStyle(design, style, elementID)` and `set_element_style(design, style, element_id)` replace one override and leave its neighbors intact. Pass null (Python `None`) or an empty object to remove it. Removing the last one omits the map. To inherit a chart's radius without losing other local changes, remove only the local `barCornerRadius` field from a copy of the style, then call the setter. See the [column example](../README.md#give-one-bar-square-corners).

### Chart color groups and frames

SDK 0.3 uses the existing `worksheet.design.elementStyles` map. The same keys travel through `chartData` in an asset and `chartItems[].data` in a document. Each dotted name below is **one literal key**, not a nested object. The SDK preserves these keys and their raw RGBA values; the native renderer resolves colors.

| Key | Target of `color` |
| --- | --- |
| `group.allText` | All chart lettering |
| `group.title` | Chart title |
| `group.legendText` | Legend text, not symbols |
| `group.dataLabel` | Data labels |
| `group.dataMark` | Plotted marks, not their labels |
| `group.xTitle` | X-axis title |
| `group.yTitle` | Y-axis title |
| `group.xTickLabel` | X-axis tick labels |
| `group.yTickLabel` | Y-axis tick labels |

For text, the first defined `color` wins: the element’s own ID, its matching group, `group.allText`, then the theme. A non-text data mark uses its own color, then `group.dataMark`, then the theme. Setting a group key in an SDK map leaves individual entries intact. The editor’s explicit “Colors by Type” command instead applies one color to the group: it clears more specific color overrides in that scope for the current chart kind, without resetting font, size, border or opacity. Changing all text also clears text subgroup colors. Tick-label colors do not affect the short tick lines.

For a text element such as `line.title.0`, keep the foreground on `line.title.0`. Put its background `color` and border on `frame.line.title.0`. Build that key by prefixing the **complete** native text ID with `frame.`. Ordinary shapes and lines take their styles directly on their own IDs.

The outer chart border belongs to `frame.chart`: use `strokeColor`, `lineWidth` and `lineStyle`. Only when `glassFinish` is `shapeOnly` does `elementStyles["frame.chart"].color` fill the chart silhouette, clipped without a rectangular backing. For all other finishes set the whole-chart fill with the worksheet design’s `background` and `transparentBackground`. Neither fill is the text foreground.

On Mac, ⌘-click to select multiple chart elements. No selection state or new storage field is needed. Use the IDs returned by the native chart. The two IDs below illustrate a line chart; substitute IDs from your own scene. This example continues with the worksheet asset from [Editing chart cells](#editing-chart-cells).

```js
import { color, toNativeChartEdit } from './src/index.mjs';

const styles = structuredClone(chart.chartData.worksheet.design.elementStyles ?? {});
styles['group.dataLabel'] = { ...styles['group.dataLabel'], color: color('#426582') };
styles['frame.chart'] = {
  ...styles['frame.chart'], strokeColor: color('#315167'), lineWidth: 2, lineStyle: 'dashed',
};
for (const id of ['line.dataLabel.0.0', 'line.dataLabel.0.1']) {
  styles[id] = { ...styles[id], color: color('#19334B') };
  const frame = 'frame.' + id;
  styles[frame] = {
    ...styles[frame], color: color('#FFF1CD'), strokeColor: color('#946021'), lineWidth: 1, lineStyle: 'solid',
  };
}
const edit = toNativeChartEdit(chart, {
  slide: 'results', object: 'ports', design: { elementStyles: styles },
});
```

Python uses `sdk.to_native_chart_edit(chart, "results", "ports", design={"elementStyles": styles})`. Both return a `setChartData` proposal. Its `changes.design.elementStyles` **replaces the map**, so include unselected entries and preserve other properties on selected entries. To write a revised single asset, assign the map to a copy of its worksheet design before packing. Creating a proposal does not modify the source asset.

### Updating an existing native chart

`toNativeOperation` creates an `addChart` proposal. For a chart already on the slide, use its current worksheet asset and the target **object** UUID or alias, not the package ID:

```js
import { toNativeChartEdit } from './src/index.mjs';

const proposal = toNativeChartEdit(chart, {
  slide: 'results', object: 'ports',
  cells: [{ row: 1, column: 1, value: '31' }],
  offsets: { titleOffsetX: null, titleOffsetY: 0.075, legendOffsetX: 0 },
  design: { glassFinish: 'shapeOnly', bodyOpacity: 0.75, showXTicks: false, barCornerRadius: null },
});
```

This returns one `setChartData` proposal without mutating the input. Combine up to 128 cell edits, layout offsets and a sparse `design` patch. `design` accepts the appearance fields above, including the theme. An `elementStyles` patch replaces the map, so retain any entries you still need. The native 1 MiB proposal budget also includes the enclosing request. Local `setChartCells` edits are not subject to the 128-step grid limit. The proposal addresses the cell as row 2, column 2 in `changes.grid`. It sends only the requested settings in `changes.design`: `null` clears the horizontal title offset, `0` sets a manual horizontal legend offset, and the omitted vertical legend offset stays unchanged. To restore automatic placement for an element, clear both of its axes. The SDK preserves explicit nulls in its own packages; the native writer normally omits a cleared axis when saving.

The native tool must advertise the requested design fields for direct proposals. Older tools may reject the fields even at the same document version. Import a complete `.sldasset` to create a new instance with its layout; that does not edit an existing instance. Python provides the same proposal through [`to_native_chart_edit`](../python/README.md).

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

JSON Schema 2020-12 describes the input structure. The runtime also checks UTF-8 byte budgets, identifiers, text concatenation, order, geometry, chart caches and cross-field relationships. The Zod definitions in `src/schemas.mjs` drive the chart kinds, themes, offset fields, appearance settings and element style constraints in both `src/chart-contract.d.ts` and `python/slidestudio_sdk/_asset_contract.py`. The latter also carries the shared native default sizes. Other declarations and Python validation logic remain separately maintained. Run `npm run check:schema` to check both schemas and these bindings.

The generated [per-kind guide](../schemas/asset-v0.3.guide.json) uses the same Zod inputs, byte-budget metadata, examples and projection rules. Read `kinds[kind]` on demand. The examples contain stable placeholder IDs. The guide's `credits` section shares recognition patterns and diagnostics with the generated Python binding. `schemaSHA256` covers the asset schema; `sourceSHA256` covers `src/schemas.mjs`, both UTF-8 with LF. The guide is not an archive member or an extra validation step required before editing. The [0.2 guide](../schemas/asset-v0.2.guide.json) describes legacy assets.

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

`test:exchange` round-trips the same chart matrix through JS and Python as assets and a complete document. It compares `addChart` and sparse `setChartData` proposals, including square corners, reset values and explicit zero and false. The matrix uses twelve chart kinds, all themes from the active schema and both background states. The two glass themes also cover explicit engraving, separate pieces, shape-only glass and null reset in addition to omission. `test:conformance` additionally requires a current native CLI. It checks v180 chart placement, glass finish switches, shapeOnly export and resets, square corners, local overrides and resets, reopens native worksheets, checks archive insertion, export, geometry, layer order, selection and non-overwrite behavior. With `--python` it also repacks the native output. These tests compare data, not rendered pixels.

`fixtures:device` produces a single five-page protected native presentation and seven separate packages in a new folder. Use a dedicated test folder. Check text alignment and the final character on page 1, tap the interactive chart on page 2, observe CSS separately from JS on page 3, confirm the scene starts with orbit disabled on page 4, enable orbit and drag, then test the mesh on page 5. Import an asset, edit it, undo/redo, export, close and reopen. Record device, build UUID and observed behavior. Producing the files alone does not establish any of those interactions.
