# Slide Studio SDK for Python

Python 3.9+ · No runtime dependencies. Create and validate editable Slide Studio v0.2 exchange documents and structured assets offline.

## Save a slide and reuse its heading

Run the example in an empty directory with `slidestudio_sdk` installed. It writes two independent files. Reopen the deck to edit the slide, or unpack the text asset to propose inserting another heading.

```mermaid
flowchart TD
    accTitle: One heading, two independent files
    accDescr: The Launch slide is saved in launch.sld. A copy of the heading is saved in heading.sldasset. Only the second file is needed for the insertion proposal.
    text["add_text"] --> deck["pack_sld"]
    text --> asset["create_text_asset"]
    deck --> slides["launch.sld"]
    asset --> pack["pack_asset"]
    pack --> item["heading.sldasset"]
    classDef start fill:#263453,stroke:#263453,color:#fff
    classDef document fill:#EEF3FF,stroke:#4056B7,color:#263453
    classDef single fill:#FFF1E8,stroke:#AA4626,color:#813316
    class text start
    class deck,slides document
    class asset,pack,item single
```

```python
from pathlib import Path
import slidestudio_sdk as sdk

deck = sdk.create_deck("Launch", background="#102030")
slide = deck["slides"][0]
heading = sdk.add_text(deck, slide["id"], "Launch", bold=True, hex_color="#FFFFFF")
asset = sdk.create_text_asset("Heading", heading, tags=["title"])
Path("launch.sld").write_bytes(sdk.pack_sld(deck))
Path("heading.sldasset").write_bytes(sdk.pack_asset(asset))

manifest, restored = sdk.unpack_sld(Path("launch.sld").read_bytes())
asset_manifest, restored_asset = sdk.unpack_asset(Path("heading.sldasset").read_bytes())
operation = sdk.to_native_operation(restored_asset, slide["id"])
```

## Validate and unpack

Use `validate_document(deck)` or `validate_asset(asset)` to check dictionaries before packaging. Builders take snake_case arguments. Dictionaries use the native JSON keys, including `layerOrder`, `boxStyle`, `textRuns`, `lighting`, and `timeline`. The seven asset builders are `create_text_asset`, `create_shape_asset`, `create_chart_asset`, `create_code_component_asset`, `create_code_animation_asset`, `create_scene_3d_asset`, and `create_flowing_background_asset`. Each accepts optional `description`, `tags`, `author`, `license`, and `recommended_size`.

`to_native_operation(asset, slide_id, ...)` returns one operation dictionary, without running it. Import the original `.sldasset` when the operation cannot represent the styling or chart settings. Parameter labels, editable text slot descriptions and catalog metadata belong to the asset, not the operation. Validation does not execute or sandbox user code.

Both packers return unencrypted, store-only ZIP bytes. Unpackers accept stored or deflated entries, verify SHA-256 and return a `(manifest, payload)` tuple. Archive/payload limits are 8/6 MiB for documents and 4/2 MiB for assets. Manifests are limited to 16 KiB. A document manifest may declare a higher native format version than its content needs, up to 173. These files may contain your notes, text or source code; checksums do not protect confidentiality.

A text or shape asset may retain native pasteboard coordinates. To insert one with an operation, supply a frame inside the 1920 × 1080 canvas.

## Preserve animation credits

Animation markup must be a well-formed static HTML/SVG fragment with at least one supported element.

`create_code_animation_asset` separates explicit leading HTML credits and attributed HTTP(S) comments in CSS. It appends the original comments to `description`, without truncating or changing existing credit fields. Set `preserve_credit_position=True` if relocation is forbidden; the builder will refuse a required move. Validation and archive reads never perform this conversion.

```python
import slidestudio_sdk as sdk

badge = sdk.create_code_animation_asset(
    "Badge", "<!-- Author: Lee --><p>Live</p>", "p{color:navy}", license="Test only"
)
report = sdk.native_operation_report(badge, "page")
assert "author" in report["omittedFields"]
assert report["operation"] == sdk.to_native_operation(badge, "page")
_, restored = sdk.unpack_asset(sdk.pack_asset(badge))
assert sdk.compare_assets(badge, restored) == {"missing": [], "changed": [], "added": []}
```

Only `operation` is a proposal. If `requiresImport` is true, `blockedField` identifies the first unsupported property and `operation` is `None`. Invalid input still raises an error. Compare the actual exported asset, not just two proposal dictionaries. The public reader does not decode private v174 binding records.

## Edit a worksheet

For a chart exported with a worksheet, use zero-based cell coordinates including headers. The next example needs a separate input, `ports.sldasset`. To prepare it, run `node bin/slide-studio-sdk.mjs create-asset examples/chart-layout.json ports.sldasset` from the SDK root and put the result in your working directory. The Python wheel does not include the CLI or sample worksheet.

```python
from pathlib import Path
import slidestudio_sdk as sdk

manifest, chart = sdk.unpack_asset(Path("ports.sldasset").read_bytes())
sdk.set_chart_cells(chart, [
    {"row": 1, "column": 1, "value": "31"},
    {"row": 3, "column": 2, "value": "—"},
])
assert chart["chartData"]["series"][1]["missing"] == [2]
with Path("ports-python.sldasset").open("xb") as output:
    output.write(sdk.pack_asset(chart))
```

`set_chart_cells` validates the whole batch before replacing `chartData` on the original dictionary. Cell values are strings; each cell may appear once. A missing reading is different from a measured zero.

For an existing native worksheet chart, `sdk.to_native_chart_edit(chart, slide_id, object_id, offsets={"titleOffsetX": None, "legendOffsetY": 0})` returns a `setChartData` proposal. This clears the title's horizontal offset and explicitly places the legend at zero vertical offset. Omitted axes are unchanged. Pass `cells=[{"row": 1, "column": 1, "value": "31"}]` to include cell changes. The function does not modify the input dictionary or apply the operation.

For charts, code animations, code components and scenes, omitted operation coordinates now center the final size rather than anchoring it at the top left.

## Embed a still image

For a single-frame PNG or JPEG, pass already approved image bytes, not a path, to `sdk.add_image(deck, slide["id"], data, name="harbor.jpg", width=720, height=540)`. The original bytes, including metadata, are embedded in the exchange document. Each image is limited to 2 MiB, each side to 8192 pixels, and total area to 24 million pixels; the 6 MiB serialized document limit still applies. These are structural checks, not full pixel decoding. The default order is images, shapes, text. Preserve the item's `matchID` across pages if you want a Morph pair.

## Test and build from source

From the source checkout's `python/` directory, run `python -m unittest discover -s tests`. With setuptools ≥68 and wheel available, build offline with `python -m pip wheel --no-index --no-deps --no-build-isolation .`.
