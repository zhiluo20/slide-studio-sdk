import json
import unittest
from copy import deepcopy
from pathlib import Path

import slidestudio_sdk as sdk


ROOT = Path(__file__).resolve().parents[2]
CASES = json.loads((ROOT / "tests" / "animation-credits.json").read_text(encoding="utf-8"))
EMPTY_DIFF = {"missing": [], "changed": [], "added": []}


def load_guide():
    return json.loads((ROOT / "schemas" / "asset-v0.3.guide.json").read_text(encoding="utf-8"))


class DeliveryTests(unittest.TestCase):
    def test_shared_credit_cases(self):
        base = sdk.create_code_animation_asset("Test", "<p/>")
        for sample in CASES:
            with self.subTest(name=sample["name"]):
                original = deepcopy(sample["input"])
                raw = {**base, **sample["input"]}
                if sample["strictValid"]:
                    self.assertEqual(sdk.validate_asset(raw), raw)
                else:
                    for check in (sdk.pack_asset, lambda asset: sdk.native_operation_report(asset, "page")):
                        with self.assertRaisesRegex(ValueError, "markup|stylesheet"):
                            check(raw)
                fields = sample["input"].copy()
                if "editableTextSlots" in fields:
                    fields["editable_text_slots"] = fields.pop("editableTextSlots")
                fields["preserve_credit_position"] = sample.get("preserveCreditPosition", False)
                if "errorField" in sample:
                    with self.assertRaisesRegex(ValueError, "^" + sample["errorField"] + r"[\.:]"):
                        sdk.create_code_animation_asset("Test", **fields)
                else:
                    asset = sdk.create_code_animation_asset("Test", **fields)
                    self.assertEqual(asset, {**base, "id": asset["id"], **sample["expected"]})
                    self.assertEqual(sdk.unpack_asset(sdk.pack_asset(asset))[1], asset)
                    operation = sdk.to_native_operation(asset, "page")
                    self.assertEqual(operation["markup"], asset["markup"])
                    self.assertEqual(operation["stylesheet"], asset["stylesheet"])
                    self.assertNotIn("description", operation)
                self.assertEqual(original, sample["input"])

    def test_utf8_and_conflicts(self):
        raw = "<!-- Author: " + "舟" * 40 + " -->"
        description = "a" * (1024 - len(raw.encode()) - 1)
        asset = sdk.create_code_animation_asset("Test", raw + "<p/>", description=description)
        self.assertEqual(asset["description"], description + "\n" + raw)
        self.assertEqual(len(asset["author"].encode()), 120)
        with self.assertRaisesRegex(ValueError, "description: .*1025/1024"):
            sdk.create_code_animation_asset("Test", raw + "<p/>", description=description + "x")
        with self.assertRaisesRegex(ValueError, "author: .*120"):
            sdk.create_code_animation_asset("Test", raw.replace("舟", "舟x", 1) + "<p/>")
        with self.assertRaisesRegex(ValueError, "license: .*64"):
            sdk.create_code_animation_asset("Test", "<!-- License: " + "x" * 65 + " --><p/>")
        with self.assertRaisesRegex(ValueError, "author: .*conflict"):
            sdk.create_code_animation_asset("Test", "<!-- Author: A --><!-- Author: B --><p/>")
        with self.assertRaisesRegex(ValueError, "author:"):
            sdk.validate_asset({**asset, "author": "A\vB"})
        with self.assertRaisesRegex(ValueError, "description:"):
            sdk.validate_asset({**asset, "description": "\udfff"})

    def test_all_guide_examples(self):
        guide = load_guide()
        self.assertEqual(guide["schemaVersion"], sdk.ASSET_SCHEMA_VERSION)
        self.assertEqual(set(guide["kinds"]), {
            "text", "code_component", "code_animation", "scene_3d", "flowing_background",
            "chart", "shape", "react_reference", "vector_drawing",
        })
        self.assertEqual(guide["kinds"]["react_reference"]["native"], {
            "operation": None, "defaultSize": None, "placement": "center", "omittedFields": [], "requiresImport": True,
        })
        for kind, entry in guide["kinds"].items():
            with self.subTest(kind=kind):
                asset = entry["example"]
                self.assertEqual(asset["schemaVersion"], sdk.ASSET_SCHEMA_VERSION)
                self.assertEqual(asset, sdk.validate_asset(asset))
                returned = sdk.unpack_asset(sdk.pack_asset(asset))[1]
                self.assertEqual(sdk.compare_assets(asset, returned), EMPTY_DIFF)
                report = sdk.native_operation_report(returned, "page")
                if kind in {"react_reference", "vector_drawing"}:
                    self.assertTrue(entry["native"]["requiresImport"])
                    self.assertEqual(report, {
                        "operation": None, "omittedFields": [], "requiresImport": True,
                        "blockedField": "vectorPDF" if kind == "vector_drawing" else "reactReference",
                    })
                    with self.assertRaisesRegex(ValueError, "import-asset"):
                        sdk.to_native_operation(returned, "page")
                    continue
                self.assertFalse(report["requiresImport"])
                self.assertIsNone(report["blockedField"])
                self.assertEqual(report["operation"], sdk.to_native_operation(asset, "page"))
                self.assertEqual(report["operation"]["op"], entry["native"]["operation"])
                self.assertIn("id", report["omittedFields"])

    def test_reports_no_values_and_distinguishes_missing_slots_labels_and_changed_source(self):
        fields = next(case["input"] for case in CASES if case["name"] == "neutral-with-slot")
        asset = sdk.create_code_animation_asset("Test", "<p/>")
        asset.update(fields, transparentBackground=False, recommendedSize={"width": 400, "height": 300})
        initial = deepcopy(asset)
        report = sdk.native_operation_report(asset, "page")
        self.assertEqual(report["omittedFields"], [
            "id", "author", "license", "description", "tags", "recommendedSize", "editableTextSlots",
        ])
        self.assertEqual(report["operation"], sdk.to_native_operation(asset, "page"))
        self.assertFalse(report["operation"]["transparentBackground"])
        for field in report["omittedFields"]:
            self.assertNotIn(field, report["operation"])
        self.assertEqual(initial, asset)
        returned = {**asset, "markup": "<p>New</p>"}
        for key in ("author", "license", "description", "tags", "editableTextSlots"):
            returned.pop(key)
        self.assertEqual(sdk.compare_assets(asset, returned), {
            "changed": ["markup"], "added": [],
            "missing": ["author", "description", "editableTextSlots[0]", "license", "tags"],
        })
        component = sdk.create_code_component_asset("Test", "function draw() {}", parameters=[
            {"name": "speed", "minimum": 0, "maximum": 1, "value": 0},
            {"name": "scale", "label": "Size", "minimum": 0, "maximum": 2, "value": 1},
        ])
        report = sdk.native_operation_report(component, "page")
        self.assertEqual(report["omittedFields"], ["id", "parameters[1].label"])
        self.assertEqual(report["operation"]["parameters"][0]["value"], 0)
        returned = {**component, "parameters": report["operation"]["parameters"]}
        self.assertEqual(sdk.compare_assets(component, returned), {**EMPTY_DIFF, "missing": ["parameters[1].label"]})

    def test_reports_require_full_import_only_for_valid_packages(self):
        guide = load_guide()
        text = deepcopy(guide["kinds"]["text"]["example"])
        shape = deepcopy(guide["kinds"]["shape"]["example"])
        shape["shapeItem"]["rotationDegrees"] = 30
        text["textItem"]["boxStyle"] = {
            "alignment": "left", "borderWidth": 0,
            "contentLayout": {"verticalAlignment": "bottom", "top": 6, "right": 24, "bottom": 10, "left": 18},
        }
        for asset, field in ((shape, "shapeItem.rotationDegrees"), (text, "textItem.boxStyle.contentLayout")):
            with self.assertRaisesRegex(ValueError, "import-asset"):
                sdk.to_native_operation(asset, "page")
            report = sdk.native_operation_report(asset, "page")
            self.assertIsNone(report["operation"])
            self.assertTrue(report["requiresImport"])
            self.assertEqual(report["blockedField"], field)
        with self.assertRaisesRegex(ValueError, "frame"):
            sdk.native_operation_report(shape, "page", width=0)
        with self.assertRaisesRegex(ValueError, "kind"):
            sdk.compare_assets(shape, text)
