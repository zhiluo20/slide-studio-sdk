# Slide Studio SDK for Python

Python 3.9+ · No runtime dependencies. SDK 0.3.0 creates and validates portable Slide Studio exchange documents and eight kinds of reusable asset offline. Both `SCHEMA_VERSION` and `ASSET_SCHEMA_VERSION` are `"0.3"`.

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

Use `validate_document(deck)` or `validate_asset(asset)` to check dictionaries before packaging. Builders take snake_case arguments. Dictionaries use the native JSON keys, including `layerOrder`, `boxStyle`, `textRuns`, `lighting`, and `timeline`.

The eight builders are `create_text_asset`, `create_shape_asset`, `create_chart_asset`, `create_code_component_asset`, `create_code_animation_asset`, `create_scene_3d_asset`, `create_flowing_background_asset` and `create_react_reference_asset`. Each accepts optional `description`, `tags`, `author`, `license` and `recommended_size`. All new assets use `0.3`. You can unpack and repack valid `0.2` assets without changing their version. The manifest and payload must agree on both version and kind. Neither dashed borders nor React references are valid in `0.2` assets.

`to_native_operation(asset, slide_id, ...)` returns one operation dictionary, without running it. Import the original `.sldasset` when the operation cannot represent the styling or chart settings. Parameter labels, editable text slot descriptions and catalog metadata belong to the asset, not the operation. Validation does not execute or sandbox user code.

Both packers return unencrypted, store-only ZIP bytes. Unpackers accept stored or deflated entries, verify SHA-256 and return a `(manifest, payload)` tuple. Archive/payload limits are 8/6 MiB for documents and 4/2 MiB for assets. Manifests are limited to 16 KiB. These files may contain your notes, text or source code; checksums do not protect confidentiality.

A text or shape asset may retain native pasteboard coordinates. To insert one with an operation, supply a frame inside the 1920 × 1080 canvas.

## Dashed text borders in a portable deck

The SDK reads a subset of `.sld`, not every native file with that extension. A portable manifest can declare a compatible version through v173. Versions 174–176 are not portable. **v177 requires a dashed text border** and still excludes other native-only fields. Native React bindings (v178) and easing paths (v179) are outside the subset. Detailed chart appearance uses v180, even on a page that also has dashed text borders.

Continue with the in-memory heading from the first example. This changes neither file already written:

```python
sdk.set_text_box_layout(deck, slide["id"], heading["id"], border_width=2, border_dash="dashDot")
assert sdk.resolve_format_version(deck) == 177
dashed = sdk.create_text_asset("Heading", heading, tags=["title"])
report = sdk.native_operation_report(dashed, slide["id"])
assert report["requiresImport"] and report["blockedField"] == "textItem.boxStyle.borderDash"
sdk.set_text_box_layout(deck, slide["id"], heading["id"], border_dash=None)
```

Choose `shortDash`, `longDash`, `dotted` or `dashDot` with a positive `border_width` up to 32. Clearing `border_dash` leaves the solid line. Setting `border_width=0` removes the border. The writer recalculates the document version from the remaining features.

## Reuse a local React Bits component

The `react_reference` package identifies a component by name, revision and variant. It carries no program, source files or script URL. This example preserves the Accordion Gallery credit and license from the SDK guide:

```python
import slidestudio_sdk as sdk

gallery = sdk.create_react_reference_asset(
    "Accordion Gallery",
    {
        "name": "AccordionGallery",
        "revision": "f6ca0448b525380bf8ee724df0dbe368cf3aaaac",
        "variant": "JS-CSS",
    },
    author="David Haz",
    license="MIT + Commons Clause License Condition v1.0",
    transparent_background=True,
)
manifest, restored = sdk.unpack_asset(sdk.pack_asset(gallery))
assert manifest["schemaVersion"] == "0.3"
report = sdk.native_operation_report(restored, "page")
assert report["operation"] is None and report["requiresImport"]
assert report["blockedField"] == "reactReference"
```

Import the complete `.sldasset`. The receiving app reports a missing component if its local library lacks the exact version. The reference can also contain `text`, `textParameters`, `creativeTrigger` and `creativeImages`. Embed replacement PNG/JPEG bytes as base64 with their crop settings. An optional HTTP(S) `origin` records provenance; the SDK does not fetch it.

Use the Mac app to compile parameter, trigger or image changes offline. A matching native CLI can import an unchanged reference but cannot compile those changes. If you edited the component source, keep the full native `.sld`. Exporting a reference does not change how Slide Studio normally saves the deck.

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

To place a chart in a deck, pass its `chartData` to `add_chart`. The following example continues with the worksheet above. Use the native element ID for the bar you want to change.

```python
design = chart["chartData"]["worksheet"]["design"]
design.update(kind="column", theme="clearGlass", glassFinish="shapeOnly", bodyOpacity=0.65,
              showXTicks=False, showYTicks=True, barCornerRadius=12)
sdk.set_element_style(design, {"barCornerRadius": 0, "strokeColor": sdk.color("#2468AE")},
                      "column.dataMark.0.0")
deck = sdk.create_deck("Ports")
page = deck["slides"][0]
placed = sdk.add_chart(deck, page["id"], chart["chartData"], x=0, y=0)
assert sdk.resolve_format_version(deck) == 180
assert sdk.unpack_sld(sdk.pack_sld(deck))[1]["slides"][0]["chartItems"][0]["data"] == chart["chartData"]
```

Read `sdk.effective_glass_finish(design)` without changing the stored fields. The `clearGlass` and `frostedGlass` themes support a laser-engraved panel (`"engraved"`), separate pieces (`"segmented"`) or one glass silhouette (`"shapeOnly"`). The last option removes the rectangular backing and shares a single highlight across the chart body, for example a circular glass disk for a pie. It is never inferred from the kind. An explicit selection survives chart kind changes. To restore the kind default on an existing chart, pass `design={"glassFinish": None}` to `sdk.to_native_chart_edit`. Omitting a setting from an edit preserves it. Never put `glassFinish` inside `elementStyles`.

Use `frostedGlass` for frosted glass. Body opacity ranges from 0 to 1. The tick flags control short marks rather than labels. A radius from 0 to 40 controls the corners; 0 is square. Reset the chart with `design={"barCornerRadius": None}` in `to_native_chart_edit`. Local style fields cannot be `None`. Omit the radius to inherit it, or call `set_element_style(design, None, element_id)` to remove the override. Use raw RGBA objects such as the result of `sdk.color`, not strings. See [all fields and limits](../docs/FORMAT.md#chart-appearance).

For an existing native worksheet chart, `sdk.to_native_chart_edit(chart, slide_id, object_id, offsets={"titleOffsetX": None, "legendOffsetY": 0})` returns a `setChartData` proposal. This clears the title's horizontal offset and explicitly places the legend at zero vertical offset. Omitted axes are unchanged. Pass `cells=[{"row": 1, "column": 1, "value": "31"}]` to include cell changes. The function does not modify the input dictionary or apply the operation.

For charts, code animations, code components and scenes, omitted operation coordinates now center the final size rather than anchoring it at the top left.

## Embed a still image

For a single-frame PNG or JPEG, pass already approved image bytes, not a path, to `sdk.add_image(deck, slide["id"], data, name="harbor.jpg", width=720, height=540)`. The original bytes, including metadata, are embedded in the exchange document. Each image is limited to 2 MiB, each side to 8192 pixels, and total area to 24 million pixels; the 6 MiB serialized document limit still applies. These are structural checks, not full pixel decoding. The default order is images, shapes, charts, text. Preserve the item's `matchID` across pages if you want a Morph pair.

## Test and build from source

From the source checkout's `python/` directory, run `python -m unittest discover -s tests`. With setuptools ≥68 and wheel available, build offline with `python -m pip wheel --no-index --no-deps --no-build-isolation .`.
