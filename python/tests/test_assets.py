import copy
import json
import unittest

import slidestudio_sdk as sdk

if __package__:
    from .test_exchange import archive, entries_for
else:
    from test_exchange import archive, entries_for


ORIGIN = {"x": 0, "y": 0, "z": 0}
POSE = {"position": ORIGIN, "rotation": ORIGIN, "scale": {"x": 1, "y": 1, "z": 1}}
NODE = {"id": "orb", "name": "Sphere", "primitive": "sphere", "pose": POSE, "material": {"color": "#123456"}}
CAMERA = {"eye": {"x": 0, "y": 0, "z": 5}, "target": ORIGIN}
LIGHT = {"direction": {"x": 1, "y": 2, "z": 1}, "color": "#FFAA00", "intensity": 1.2, "ambient": 0.2}
TIMELINE = {
    "durationMS": 4000, "mode": "pingPong", "smooth": True,
    "camera": [
        {"at": 0, "value": CAMERA},
        {"at": 1, "value": {**CAMERA, "eye": {"x": 5, "y": 0, "z": 0}, "fov": 55}},
    ],
    "nodes": [{
        "node": "orb", "keys": [
            {"at": 0, "value": POSE},
            {"at": 1, "value": {**POSE, "rotation": {**ORIGIN, "y": 360}}},
        ],
    }],
}
CHART = {"title": "Units", "categories": ["A", "B"], "series": [{"name": "Sales", "values": [4, 8]}]}
STYLE = {"typeface": "system", "bold": False, "italic": False, "underline": False}


def worksheet_chart():
    return {
        "title": "Growth", "unit": "%", "categories": ["A,1", "B", "C"],
        "series": [{"name": "Change", "column": 1, "values": [0.25, 0, -1234], "missing": [1]}],
        "worksheet": {
            "cells": [["Region", "Change"], ["A,1", "25%"], ["B", "—"], ["C", "(1,234)"]],
            "styles": {"65": {"bold": True, "ink": sdk.color("#00FFAA")}},
            "spans": [], "columnWidths": {"1": 160}, "rowHeights": {"2": 42},
            "categoryColumn": 0, "plottedColumns": [1],
            "design": {
                "kind": "column", "theme": "obsidianGlow", "stack": "grouped", "motion": "grow", "duration": 0.8,
                "interactive": True, "showTitle": True, "showLegend": True, "showLabels": False, "grid": True,
                "showAxis": True, "points": True, "curve": "straight", "fillRadar": False, "depth": False,
                "wireframe": False, "contour": False, "explode": False, "pieSplit": "none", "hole": 0.55,
                "lineWidth": 3.5, "gap": 0.27, "bins": 0, "showTotal": True, "volume": False,
                "xTitle": "", "yTitle": "", "format": "general", "decimals": 1, "fontSize": 17, "fontName": "",
                "colors": [sdk.color("#ABCDEF")], "background": sdk.color("#222222"), "transparentBackground": True,
                "fillHeader": True, "plots": {"0": "column"}, "secondary": [0], "firstRowHeader": True,
                "firstColumnHeader": False, "banded": True, "borders": True, "alignment": "leading",
                "borderWidth": 1, "selectedSeries": 0, "pairedX": False,
            },
        },
    }


def asset_examples():
    deck = sdk.create_deck("SDK")
    slide_id = deck["slides"][0]["id"]
    text = sdk.add_text(deck, slide_id, "样本", width=600, bold=True, typeface="inter",
                        hex_color="#0044AA", alignment="center", letter_spacing=0.05)
    shape = sdk.add_shape(deck, slide_id, "ellipse", fill="#123456")
    metadata = {
        "description": "Offline demo", "tags": ["test", "示例"], "author": "Studio", "license": "CC0",
        "recommended_size": {"width": 640, "height": 320},
    }
    parameter = {"name": "speed", "minimum": 0, "maximum": 4, "value": 2, "label": "速度"}
    slot = {"selector": "p", "label": "Heading", "defaultText": "Hello"}
    return {
        "addText": sdk.create_text_asset("Heading", text, **metadata),
        "addShape": sdk.create_shape_asset("Oval", shape, **metadata),
        "addChart": sdk.create_chart_asset("Counts", CHART, **metadata),
        "addCodeComponent": sdk.create_code_component_asset(
            "Demo", "function draw() {}", parameters=[parameter], transparent_background=False, **metadata,
        ),
        "addCodeAnimation": sdk.create_code_animation_asset(
            "Badge", "<p>Hello</p>", "p{color:red}", editable_text_slots=[slot], transparent_background=False, **metadata,
        ),
        "addScene3D": sdk.create_scene_3d_asset(
            "Orbit", [NODE], camera=CAMERA, lighting=LIGHT, timeline=TIMELINE, allows_orbit=False, **metadata,
        ),
        "setSlideBackground": sdk.create_flowing_background_asset(
            "Sea", sdk.mesh_gradient(animated=True, flow_speed=1.2), **metadata,
        ),
    }


class AssetTests(unittest.TestCase):
    def setUp(self):
        self.examples = asset_examples()

    def assert_invalid(self, asset):
        with self.assertRaises(ValueError):
            sdk.pack_asset(asset)
        with self.assertRaises(ValueError):
            sdk.to_native_operation(asset, "first")
        raw = json.dumps(asset).encode()
        with self.assertRaises(ValueError):
            sdk.unpack_asset(archive(entries_for("asset", raw, kind=asset["kind"])))

    def assert_requires_import(self, asset):
        restored = sdk.unpack_asset(sdk.pack_asset(asset))[1]
        self.assertEqual(restored, asset)
        with self.assertRaisesRegex(ValueError, r"\.sldasset"):
            sdk.to_native_operation(restored, "first")

    def test_all_seven_builders_preserve_metadata_and_compile(self):
        self.assertEqual(len({value["id"] for value in self.examples.values()}), 7)
        for operation, asset in self.examples.items():
            with self.subTest(operation=operation):
                manifest, restored = sdk.unpack_asset(sdk.pack_asset(asset))
                self.assertEqual(restored, asset)
                self.assertEqual(manifest["kind"], asset["kind"])
                self.assertEqual(restored["author"], "Studio")
                self.assertEqual(restored["tags"], ["test", "示例"])
                compiled = sdk.to_native_operation(restored, "first")
                self.assertEqual(compiled["op"], operation)
                self.assertEqual(compiled["slide"], "first")
                self.assertNotIn("license", compiled)
                if operation == "setSlideBackground":
                    self.assertNotIn("width", compiled)
                    self.assertEqual(compiled["flowSpeed"], 1.2)
                else:
                    self.assertEqual(compiled["width"], 640)
                    self.assertEqual(compiled["height"], 320)
                self.assert_invalid({**asset, "title": "汉" * 41})
                self.assert_invalid({**asset, "tags": ["tag"] * 17})
                self.assert_invalid({**asset, "recommendedSize": {"width": 200, "height": False}})
                with self.assertRaises(ValueError):
                    sdk.to_native_operation(restored, " ")

    def test_native_frames_and_styles(self):
        text = self.examples["addText"]
        operation = sdk.to_native_operation(text, "first", x=0, height=95)
        self.assertEqual(operation["x"], 0)
        self.assertEqual(operation["y"], text["textItem"]["y"])
        self.assertEqual(operation["height"], 95)
        self.assertEqual(operation["textStyle"], {
            "typeface": "inter", "color": "#0044AA", "weight": 700, "alignment": "center", "letterSpacing": 0.05,
        })
        self.assertEqual(sdk.to_native_operation(self.examples["addShape"], "first")["fill"], "#123456")
        chart = self.examples["addChart"]
        self.assertEqual(sdk.to_native_operation(chart, "first")["data"], {**CHART, "unit": ""})
        for options in ({"x": -1}, {"y": 900}, {"width": 319}, {"height": 219}, {"x": True}, {"y": float("inf")}):
            with self.assertRaises(ValueError):
                sdk.to_native_operation(chart, "first", **options)

    def test_pasteboard_is_only_available_for_assets_not_operations_or_documents(self):
        deck = sdk.create_deck()
        slide = deck["slides"][0]
        text = sdk.add_text(deck, slide["id"], "Title", width=300)
        shape = sdk.add_shape(deck, slide["id"])
        text["x"] = -60
        shape["x"] = 1870
        for asset in (sdk.create_text_asset("Text", text), sdk.create_shape_asset("Shape", shape)):
            self.assert_requires_import(asset)
            self.assertEqual(sdk.to_native_operation(asset, "first", x=0)["x"], 0)
        with self.assertRaises(ValueError):
            sdk.pack_sld(deck)
        with self.assertRaises(ValueError):
            sdk.create_shape_asset("Outside", {**shape, "x": 5700})
        self.assert_requires_import(sdk.create_text_asset("Blank", {**text, "x": 0, "text": ""}))
        with self.assertRaises(ValueError):
            sdk.to_native_operation(self.examples["setSlideBackground"], "first", x=0)

    def test_only_lossless_single_operations(self):
        text = self.examples["addText"]["textItem"]
        runs = [
            {"text": "样", "style": {**STYLE, "fontWeight": 650, "installedFontPostScriptName": "Georgia"}},
            {"text": "本", "style": {**STYLE, "foreground": sdk.color("#F0F0FF", 0.7), "referenceFontID": "a" * 64}},
        ]
        box = {
            "alignment": "right", "borderWidth": 1, "lineHeight": {"unit": "multiple", "value": 1.4},
            "fluidTypography": {"standard": {"minimum": 12, "percent": 4, "maximum": 44, "axis": "vw"}},
        }
        for change in ({"textRuns": runs}, {"rotationDegrees": -10}, {"themeInk": "link"}, {"boxStyle": box}):
            self.assert_requires_import(sdk.create_text_asset("Rich", {**text, **change}))
        for change in ({"italic": True}, {"underline": True}, {"pointSize": 22}, {"fontWeight": 480}):
            run = {"text": text["text"], "style": {**STYLE, **change}}
            self.assert_requires_import(sdk.create_text_asset("Run", {**text, "textRuns": [run]}))
        shape = self.examples["addShape"]["shapeItem"]
        shadow = {"color": sdk.color("#000000"), "x": 1, "y": 3, "blur": 6, "spread": 0}
        for change in ({"strokeWidth": 1}, {"fill": sdk.color("#FFEEDD", 0.5)}, {"outerShadows": [shadow]},
                       {"gradient": sdk.mesh_gradient()}, {"backdropGlass": {"blur": 4, "saturation": 2}}):
            styled = {**shape, "style": {**shape["style"], **change}}
            self.assert_requires_import(sdk.create_shape_asset("Styled", styled))
        contour = {"segments": [{"command": "M", "values": [0, 0]}, {"command": "L", "values": [500, 400]}]}
        self.assert_requires_import(sdk.create_shape_asset("Path", {**shape, "contour": contour}))
        self.assert_invalid({**self.examples["addShape"], "shapeItem": {**shape, "contour": {"segments": []}}})
        opaque = sdk.color("#FFFFFF")
        palette = {"surface": opaque, "foreground": opaque, "series": [opaque] * 4}
        self.assert_requires_import(sdk.create_chart_asset("Palette", {**CHART, "palette": palette}))

    def test_transparency_defaults_and_offline_code_guards(self):
        for operation in ("addCodeComponent", "addCodeAnimation"):
            asset = self.examples[operation]
            self.assertIs(sdk.to_native_operation(asset, "first")["transparentBackground"], False)
            del asset["transparentBackground"]
            self.assertIs(sdk.to_native_operation(asset, "first")["transparentBackground"], True)
            self.assertNotIn("transparentBackground", asset)
            self.assert_invalid({**asset, "transparentBackground": "false"})
        component = self.examples["addCodeComponent"]
        compiled = sdk.to_native_operation(component, "first")
        self.assertNotIn("label", compiled["parameters"][0])
        self.assertEqual(component["parameters"][0]["label"], "速度")
        parameter = component["parameters"][0]
        for change in ({"name": "time"}, {"name": "tex_1"}, {"minimum": 4}, {"value": False}, {"maximum": 10001}):
            self.assert_invalid({**component, "parameters": [{**parameter, **change}]})
        self.assert_invalid({**component, "parameters": [parameter, parameter]})
        for source in (" ", "https://example.invalid", "a" * 65537):
            self.assert_invalid({**component, "source": source})
        animation = self.examples["addCodeAnimation"]
        del animation["stylesheet"]
        self.assertEqual(sdk.to_native_operation(animation, "first")["stylesheet"], "")
        for markup in ("text only", "<script/>", '<div onclick="bad"/>', "<div>", "<iframe/>", "<p>https://example.invalid</p>"):
            self.assert_invalid({**animation, "markup": markup})
        self.assert_invalid({**animation, "stylesheet": "<p/>"})
        self.assert_invalid({**animation, "editableTextSlots": [{"selector": "p"}]})

    def test_local_svg_is_not_an_external_resource(self):
        markup = '<svg xmlns="http://www.w3.org/2000/svg"><defs><path id="arc" pathLength="20" d="M0 0L10 10"/></defs><use href="#arc"/></svg>'
        asset = sdk.create_code_animation_asset("Path", markup)
        self.assertEqual(sdk.unpack_asset(sdk.pack_asset(asset))[1]["markup"], markup)
        self.assert_invalid({**asset, "markup": markup.replace("#arc", "../art.svg#arc")})
        self.assert_invalid({**asset, "markup": markup.replace("www.w3.org", "example.invalid")})
        self.assert_invalid({**asset, "markup": '<p xmlns="http://www.w3.org/2000/svg"/>'})
        self.assert_invalid({**asset, "markup": '<div>' * 24 + '</div>' * 24})

    def test_animation_groups_shallow_plain_span_leaves_across_the_fragment(self):
        glyph = "<span>字</span>"

        def field(size):
            return "<div>" + glyph * size + "</div>"

        mixed = "<p/>" * 380 + "<div><span/><span/><span/></div>" + field(3)
        for markup in (
            field(1260), field(2046), "<p/>" * 383, mixed,
            "<p/>" * 50 + glyph * 1997,
            "<div>" + field(384) + "</div>", "<span><span/></span>" * 328,
        ):
            with self.subTest(accepted=markup[:40], size=len(markup)):
                asset = sdk.create_code_animation_asset("Glyph grid", markup)
                restored = sdk.unpack_asset(sdk.pack_asset(asset))[1]
                self.assertEqual(restored, asset)
                self.assertEqual(restored["markup"], markup)
                self.assertEqual(sdk.to_native_operation(restored, "first")["markup"], markup)
        for markup in (
            field(2047), "<p/>" * 384, mixed + "<span/>",
            "<p/>" * 51 + glyph * 1996,
            '<span class="cell"/>' * 384, "<span><span/></span>" * 384,
            "<span><i/></span>" * 192, "<div><div>" + field(384) + "</div></div>",
            field(1260) + '<span onclick="bad"/>', field(1260) + "<SPAN/>",
            field(1260) + '<span style="background:url(https://example.invalid/)"/>',
            field(1260) + "<span>https&#58;//example.invalid</span>", field(1260) + "<script/>",
        ):
            with self.subTest(rejected=markup[-60:], size=len(markup)):
                with self.assertRaisesRegex(ValueError, "markup"):
                    sdk.create_code_animation_asset("Glyph grid", markup)
                self.assert_invalid({**self.examples["addCodeAnimation"], "markup": markup})

    def test_dense_spans_preserve_animation_utf8_limits(self):
        grid = "<span>字</span>" * 1260
        markup = grid + " " * (50000 - len(grid.encode()))
        stylesheet = " " * 30000
        asset = sdk.create_code_animation_asset("Glyph grid", markup, stylesheet)
        restored = sdk.unpack_asset(sdk.pack_asset(asset))[1]
        self.assertEqual(restored["markup"], markup)
        self.assertEqual(restored["stylesheet"], stylesheet)
        self.assert_invalid({**asset, "markup": markup + " "})
        self.assert_invalid({**asset, "stylesheet": stylesheet + " "})

    def test_legacy_scene_and_camera_defaults(self):
        legacy = sdk.create_scene_3d_asset("Still", [{**NODE, "name": " Sphere "}])
        compiled = sdk.to_native_operation(legacy, "first")
        self.assertEqual(compiled["nodes"][0]["material"]["metallic"], 0.2)
        self.assertTrue(compiled["allowsOrbit"])
        for key in ("lighting", "timeline", "camera"):
            self.assertNotIn(key, compiled)
        orbit = self.examples["addScene3D"]
        compiled = sdk.to_native_operation(orbit, "first")
        self.assertEqual(compiled["lighting"], LIGHT)
        self.assertFalse(compiled["allowsOrbit"])
        self.assertEqual(compiled["camera"]["fov"], 40)
        self.assertEqual(compiled["timeline"]["camera"][0]["value"]["fov"], 40)
        self.assertEqual(compiled["timeline"]["camera"][1]["value"]["fov"], 55)
        self.assertEqual(compiled["timeline"]["nodes"], TIMELINE["nodes"])
        self.assertNotIn("fov", CAMERA)
        self.assertNotIn("metallic", NODE["material"])
        static = {**TIMELINE, "camera": [], "nodes": []}
        self.assertEqual(sdk.validate_asset({**orbit, "timeline": static})["timeline"], static)

    def test_invalid_node_light_camera_or_track(self):
        scene = self.examples["addScene3D"]
        for changes in (
            {"nodes": [NODE, NODE]}, {"lighting": {**LIGHT, "direction": ORIGIN}},
            {"nodes": [{**NODE, "name": "hidden\u200b"}]},
            {"lighting": {**LIGHT, "ambient": 2}}, {"camera": {**CAMERA, "fov": 17}},
            {"camera": {**CAMERA, "eye": ORIGIN}}, {"textures": []}, {"productStage": {}},
            {"nodes": [{**NODE, "pose": {**POSE, "scale": ORIGIN}}]},
        ):
            self.assert_invalid({**scene, **changes})
        track = TIMELINE["nodes"][0]
        reverse = {**CAMERA, "eye": {**ORIGIN, "z": -5}}
        for changes in (
            {"durationMS": 499}, {"durationMS": 60001}, {"mode": "reverse"}, {"smooth": 1},
            {"nodes": [track, track]}, {"nodes": [{**track, "node": "missing"}]},
            {"camera": [{"at": 0, "value": CAMERA}, {"at": 1, "value": reverse}]},
        ):
            self.assert_invalid({**scene, "timeline": {**TIMELINE, **changes}})
        for times in ([], [0], [0.1, 1], [0, 0.9], [0, 0.5, 0.5, 1], [index / 12 for index in range(13)]):
            keys = [{"at": timestamp, "value": POSE} for timestamp in times]
            self.assert_invalid({**scene, "timeline": {**TIMELINE, "nodes": [{"node": "orb", "keys": keys}]}})

    def test_legacy_chart_numbers_and_normalized_label_uniqueness(self):
        for change in (
            {"categories": ["é", "e\u0301"]}, {"title": " "}, {"unit": "年" * 9},
            {"series": [{"name": "Units", "values": [1]}]}, {"series": [{"name": "Units", "values": [True, 0]}]},
            {"series": [{"name": "Units", "values": [-1, 2]}]}, {"worksheet": {}}, {"metadata": {}},
        ):
            self.assert_invalid({**self.examples["addChart"], "chartData": {**CHART, **change}})

    def test_native_centering_uses_final_size_and_preserves_explicit_placement(self):
        for operation in ("addCodeAnimation", "addCodeComponent", "addScene3D", "addChart"):
            asset = self.examples[operation].copy()
            del asset["recommendedSize"]
            original = copy.deepcopy(asset)
            compiled = sdk.to_native_operation(sdk.unpack_asset(sdk.pack_asset(asset))[1], "first")
            expected = (480, 270, 960, 540) if operation == "addCodeAnimation" else (320, 180, 1280, 720)
            keys = ("x", "y", "width", "height")
            self.assertEqual(tuple(compiled[key] for key in keys), expected)
            if "transparentBackground" in asset:
                self.assertIs(compiled["transparentBackground"], False)
            sized = {**asset, "recommendedSize": {"width": 701, "height": 451}}
            centered = sdk.to_native_operation(sized, "first")
            self.assertEqual((centered["x"], centered["y"]), (609.5, 314.5))
            partial = sdk.to_native_operation(sized, "first", width=840, y=0)
            self.assertEqual(tuple(partial[key] for key in keys), (540, 0, 840, 451))
            full = sdk.to_native_operation(sized, "first", x=0, width=1920, height=1080)
            self.assertEqual(tuple(full[key] for key in keys), (0, 0, 1920, 1080))
            with self.assertRaisesRegex(ValueError, "frame"):
                sdk.to_native_operation(asset, "first", width="960")
            self.assertEqual(asset, original)

    def test_chart_offsets_preserve_omission_zero_and_reset(self):
        chart = worksheet_chart()
        design = chart["worksheet"]["design"]
        for field in ("titleOffsetX", "titleOffsetY", "legendOffsetX", "legendOffsetY"):
            for value in (-1.5, 0, 1.5, None):
                design[field] = value
                asset = sdk.create_chart_asset("Layout", chart)
                restored = sdk.unpack_asset(sdk.pack_asset(asset))[1]
                self.assertEqual(restored["chartData"], chart)
                compiled = sdk.to_native_operation(restored, "first")["data"]["design"]
                self.assertEqual(compiled[field], value)
                self.assertEqual([key for key in compiled if "Offset" in key], [field])
            del design[field]
        plain = sdk.create_chart_asset("Auto", chart)
        operation = sdk.to_native_operation(plain, "first")
        self.assertEqual(operation["op"], "addChart")
        self.assertFalse(any("Offset" in key for key in operation["data"]["design"]))

    def test_invalid_chart_offsets_and_unknown_axes_are_rejected(self):
        chart = worksheet_chart()
        design = chart["worksheet"]["design"]
        for field in ("titleOffsetX", "titleOffsetY", "legendOffsetX", "legendOffsetY"):
            for value in (-1.5001, 1.5001, float("nan"), float("inf"), False, "0"):
                design[field] = value
                with self.assertRaisesRegex(ValueError, field):
                    sdk.create_chart_asset("Layout", chart)
            del design[field]
        design["titleOffsetZ"] = 0
        with self.assertRaisesRegex(ValueError, "titleOffsetZ"):
            sdk.create_chart_asset("Layout", chart)

    def test_native_chart_edit_preserves_unspecified_axes_and_source(self):
        chart = worksheet_chart()
        chart["worksheet"]["design"].update(legendOffsetX=0.375, titleOffsetX=-1.5)
        asset = sdk.create_chart_asset("Growth", chart)
        before = copy.deepcopy(asset)
        offsets = {"titleOffsetX": None, "titleOffsetY": 0, "legendOffsetY": 1.5}
        cells = [{"row": 1, "column": 1, "value": "45%"}]
        grid = [{"action": "setCell", "row": 2, "column": 2, "value": "45%"}]
        operation = sdk.to_native_chart_edit(asset, "first", "sales", cells=cells, offsets=offsets)
        self.assertEqual(operation, {
            "op": "setChartData", "slide": "first", "object": "sales",
            "changes": {"design": offsets, "grid": grid},
        })
        self.assertEqual(sdk.to_native_chart_edit(asset, "first", "sales", offsets=offsets)["changes"], {"design": offsets})
        self.assertEqual(sdk.to_native_chart_edit(asset, "first", "sales", cells=cells)["changes"], {"grid": grid})
        for invalid in (
            {}, {"cells": []}, {"cells": cells * 2}, {"cells": [{**cells[0], "value": "bad"}]},
            {"offsets": {}}, {"offsets": {"theme": None}}, {"offsets": {"titleOffsetX": True}},
            {"offsets": {"legendOffsetY": -1.501}},
        ):
            with self.assertRaises(ValueError):
                sdk.to_native_chart_edit(asset, "first", "sales", **invalid)
        with self.assertRaises(ValueError):
            sdk.to_native_chart_edit(asset, "first", "", offsets=offsets)
        self.assertEqual(asset, before)

    def test_native_grid_limits_are_separate_from_local_batches(self):
        chart = worksheet_chart()
        chart.update(categories=[], series=[])
        sheet = chart["worksheet"]
        sheet["design"]["kind"] = "table"
        sheet["cells"] = [["", ""] for row in range(129)]
        asset = sdk.create_chart_asset("Table", chart)
        changes = [{"row": row, "column": 1, "value": str(row)} for row in range(129)]
        proposal = sdk.to_native_chart_edit(asset, "page", "table", cells=changes[:128])
        self.assertEqual(len(proposal["changes"]["grid"]), 128)
        with self.assertRaisesRegex(ValueError, "128"):
            sdk.to_native_chart_edit(asset, "page", "table", cells=changes)
        oversized = [{**entry, "value": "x" * 8192} for entry in changes[:128]]
        with self.assertRaisesRegex(ValueError, "1048576"):
            sdk.to_native_chart_edit(asset, "page", "table", cells=oversized)
        self.assertEqual(asset["chartData"], chart)
        sdk.set_chart_cells(asset, changes)
        restored = sdk.unpack_asset(sdk.pack_asset(asset))[1]
        self.assertEqual(restored["chartData"]["worksheet"]["cells"][128][1], "128")

    def test_worksheet_edits_rebuild_caches_and_preserve_layout(self):
        chart = worksheet_chart()
        chart["worksheet"]["design"]["legendOffsetX"] = 0
        asset = sdk.create_chart_asset("Growth", chart, tags=["sample"])
        before = copy.deepcopy(asset)
        changes = [
            {"row": 0, "column": 1, "value": " 对照 "},
            {"row": 1, "column": 0, "value": "东,区"},
            {"row": 1, "column": 1, "value": "—"},
            {"row": 2, "column": 1, "value": "37.5％"},
        ]
        self.assertIs(sdk.set_chart_cells(asset, changes), asset)
        restored = sdk.unpack_asset(sdk.pack_asset(asset))[1]
        self.assertEqual(restored["id"], before["id"])
        self.assertEqual(restored["tags"], before["tags"])
        self.assertEqual(restored["chartData"]["categories"], ["东,区", "B", "C"])
        self.assertEqual(restored["chartData"]["series"], [
            {"name": "对照", "column": 1, "values": [0, 0.375, -1234], "missing": [0]},
        ])
        expected = copy.deepcopy(before["chartData"]["worksheet"])
        for change in changes:
            expected["cells"][change["row"]][change["column"]] = change["value"]
        self.assertEqual(restored["chartData"]["worksheet"], expected)
        self.assertEqual(chart, before["chartData"])

    def test_invalid_cell_batches_and_stale_caches_are_atomic(self):
        asset = sdk.create_chart_asset("Values", worksheet_chart())
        before = copy.deepcopy(asset)
        first = {"row": 1, "column": 1, "value": "8"}
        for changes in (
            [], [first, first], [first, {**first, "row": 4}], [first, {**first, "column": 2}],
            [first, {**first, "row": 2, "value": "bad"}], [{**first, "row": False}], [{**first, "column": 1.5}],
            [{**first, "value": 8}], [{**first, "value": "港" * 2731}], [{**first, "value": "\0"}],
            [{**first, "extra": True}], [{"row": row, "column": 1, "value": ""} for row in (1, 2, 3)],
        ):
            with self.assertRaises(ValueError):
                sdk.set_chart_cells(asset, changes)
            self.assertEqual(asset, before)
        asset["chartData"]["series"][0]["values"][0] = 99
        with self.assertRaisesRegex(ValueError, "worksheet"):
            sdk.set_chart_cells(asset, [first])
        self.assertEqual(asset["chartData"]["series"][0]["values"][0], 99)
        for kind in ("addChart", "addText"):
            with self.assertRaisesRegex(ValueError, "worksheet"):
                sdk.set_chart_cells(self.examples[kind], [first])

    def test_table_edits_check_encoded_asset_limit_and_keep_spans(self):
        chart = worksheet_chart()
        chart.update(categories=[], series=[])
        sheet = chart["worksheet"]
        sheet["design"]["kind"] = "table"
        sheet["spans"] = [{"row": 0, "column": 0, "rows": 1, "columns": 2}]
        sheet["cells"] = [["a" * 8192, "b" * 8192] for row in range(128)]
        sheet["cells"][127][1] = ""
        asset = sdk.create_chart_asset("Table", chart)
        edit = {"row": 127, "column": 1, "value": "末行"}
        sdk.set_chart_cells(asset, [edit])
        self.assertEqual(asset["chartData"]["categories"], [])
        self.assertEqual(asset["chartData"]["series"], [])
        self.assertEqual(asset["chartData"]["worksheet"]["spans"], sheet["spans"])
        with self.assertRaisesRegex(ValueError, "2097152"):
            sdk.set_chart_cells(asset, [{**edit, "value": "z" * 8192}])
        restored = sdk.unpack_asset(sdk.pack_asset(asset))[1]
        self.assertEqual(restored["chartData"]["worksheet"]["cells"][127][1], "末行")

    def test_worksheet_rebuilds_series_and_converts_grid_indices(self):
        chart = worksheet_chart()
        asset = sdk.create_chart_asset("Growth", chart)
        restored = sdk.unpack_asset(sdk.pack_asset(asset))[1]
        self.assertEqual(restored["chartData"], chart)
        data = sdk.to_native_operation(restored, "first")["data"]
        self.assertEqual(data["table"], 'Region,Change\n"A,1",25%\nB,—\nC,"(1,234)"')
        self.assertEqual(data["design"]["categoryColumn"], 1)
        self.assertEqual(data["design"]["plottedColumns"], [2])
        self.assertEqual(data["design"]["plots"], ["column"])
        self.assertEqual(data["design"]["theme"], "obsidianGlow")
        self.assertIsNone(data["design"]["foreground"])
        self.assertEqual(data["grid"][2]["row"], 2)
        self.assertEqual(data["grid"][2]["column"], 2)
        self.assertNotIn("worksheet", data)
        chart["series"][0]["values"][0] = 25
        self.assert_invalid({**asset, "chartData": chart})
        for change in ({"styles": {"67": {}}}, {"plottedColumns": [0]}, {"rowHeights": {"0": 1}},
                       {"spans": [{"row": 0, "column": 0, "rows": 1, "columns": 2}] * 2}):
            invalid = copy.deepcopy(asset)
            invalid["chartData"]["worksheet"].update(change)
            self.assert_invalid(invalid)
        chart = worksheet_chart()
        chart.update(series=[], categories=[])
        sheet = chart["worksheet"]
        sheet["design"]["kind"] = "table"
        del sheet["design"]["theme"]
        sheet["spans"] = [{"row": 1, "column": 0, "rows": 2, "columns": 1}]
        table = sdk.to_native_operation(sdk.create_chart_asset("Table", chart), "first")
        self.assertEqual(table["data"]["grid"][-1]["action"], "merge")
        self.assertIsNone(table["data"]["design"]["theme"])
        for theme in ("cyberRose", "arcticVoxel", None):
            sheet["design"]["theme"] = theme
            custom = sdk.create_chart_asset("Custom", chart)
            self.assertEqual(sdk.to_native_operation(custom, "first")["data"]["design"]["theme"], theme)
        sheet["design"]["previousChart"] = "column"
        self.assert_requires_import(sdk.create_chart_asset("History", chart))

    def test_asset_json_limit_includes_keys_and_escaping(self):
        chart = worksheet_chart()
        chart.update(categories=[], series=[])
        sheet = chart["worksheet"]
        sheet["design"]["kind"] = "table"
        sheet["cells"] = [["汉" * 2730, "汉" * 2730] for _ in range(128)]
        asset = {**self.examples["addChart"], "chartData": chart}
        with self.assertRaisesRegex(ValueError, "2097152"):
            sdk.pack_asset(asset)
        sheet["cells"].pop()
        self.assertEqual(sdk.unpack_asset(sdk.pack_asset(asset))[1], asset)

    def test_paired_bubble_worksheet_requires_matching_coordinates_and_sizes(self):
        chart = worksheet_chart()
        sheet = chart["worksheet"]
        sheet["design"].update(kind="bubble", pairedX=True)
        sheet["cells"] = [["X", "Y", "Size"], ["10", "7", "4"], ["15", "8", "5"]]
        chart["categories"] = ["10", "15"]
        chart["series"] = [{"name": "Y", "column": 1, "values": [7, 8], "x": [10, 15], "sizes": [4, 5]}]
        asset = sdk.create_chart_asset("Bubble", chart)
        self.assertEqual(sdk.unpack_asset(sdk.pack_asset(asset))[1], asset)
        sdk.set_chart_cells(asset, [{"row": 2, "column": 2, "value": ""}, {"row": 1, "column": 0, "value": "9"}])
        self.assertEqual(sdk.unpack_asset(sdk.pack_asset(asset))[1]["chartData"]["series"], [
            {"name": "Y", "column": 1, "x": [9, 15], "values": [7, 8], "sizes": [4, 0], "missing": [1]},
        ])
        chart["series"][0]["x"][0] = 11
        self.assert_invalid({**asset, "chartData": chart})
