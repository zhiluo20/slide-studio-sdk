import copy
import hashlib
import io
import json
import struct
import unittest
import uuid
import warnings
import zipfile
import zlib

import slidestudio_sdk as sdk


def archive(entries, compression=zipfile.ZIP_STORED):
    buffer = io.BytesIO()
    with warnings.catch_warnings(), zipfile.ZipFile(buffer, "w", compression=compression) as package:
        warnings.simplefilter("ignore", UserWarning)
        for name, raw in entries:
            package.writestr(name, raw)
    return buffer.getvalue()


def entries_for(profile, payload, *, version=1, kind="text", updates=None):
    filename = profile + ".json"
    manifest = {
        "format": "studio.slide." + profile,
        profile: filename,
        profile + "SHA256": hashlib.sha256(payload).hexdigest(),
    }
    if profile == "document":
        manifest_name = "manifest.json"
        manifest["formatVersion"] = version
    else:
        manifest_name = "asset-manifest.json"
        manifest.update(kind=kind, schemaVersion="0.3")
    manifest.update(updates or {})
    return [(manifest_name, json.dumps(manifest).encode()), (filename, payload)]


class ExchangeTests(unittest.TestCase):
    def setUp(self):
        self.deck = sdk.create_deck("演示")
        self.slide = self.deck["slides"][0]
        self.text = sdk.add_text(self.deck, self.slide["id"], "Hello")
        self.asset = sdk.create_text_asset("Title", self.text)
        self.profiles = (
            ("document", self.deck, sdk.pack_sld, sdk.unpack_sld, 6, 8),
            ("asset", self.asset, sdk.pack_asset, sdk.unpack_asset, 2, 4),
        )

    def test_output_is_deterministic_store_only_with_two_exact_entries(self):
        for profile, value, pack, unpack, _, _ in self.profiles:
            raw = pack(value)
            self.assertEqual(raw, pack(value))
            with zipfile.ZipFile(io.BytesIO(raw)) as package:
                names = [entry[0] for entry in entries_for(profile, b"")]
                self.assertEqual(package.namelist(), names)
                self.assertTrue(all(entry.compress_type == zipfile.ZIP_STORED for entry in package.infolist()))
                manifest, restored = unpack(raw)
                self.assertEqual(value, restored)
                self.assertEqual(manifest[profile + "SHA256"], hashlib.sha256(package.read(names[1])).hexdigest())

    def test_version_bounds_and_compatible_higher_manifest(self):
        self.text["fontSize"] = 9
        payload = json.dumps(self.deck).encode()
        for version in (117, 118, 173):
            manifest, restored = sdk.unpack_sld(archive(entries_for("document", payload, version=version)))
            self.assertEqual(manifest["formatVersion"], version)
            self.assertEqual(restored, self.deck)
        for version in (None, True, 0, 116, 117.5, "117", 174, 175, 176, 177, 178):
            with self.subTest(version=version), self.assertRaises(ValueError):
                sdk.unpack_sld(archive(entries_for("document", payload, version=version)))
        for change in ({"kind": "chart"}, {"schemaVersion": "0.1"}, {"kind": None}):
            with self.assertRaises(ValueError):
                sdk.unpack_asset(archive(entries_for("asset", json.dumps(self.asset).encode(), updates=change)))

    def test_asset_schema_must_match_payload_and_features_even_with_a_valid_digest(self):
        style = {"alignment": "left", "borderWidth": 2, "borderDash": "dashDot"}
        dashed = sdk.create_text_asset("Title", {**self.text, "boxStyle": style})
        reference = sdk.create_react_reference_asset("Gallery", {
            "name": "Gallery", "revision": "a" * 40, "variant": "JS-CSS",
        })
        for asset, allowed in ((self.asset, ("0.2", "0.3")), (dashed, ("0.3",)), (reference, ("0.3",))):
            for declared in ("0.2", "0.3", "0.4", None, 0.3):
                payload = {**asset, "schemaVersion": declared}
                raw = json.dumps(payload).encode()
                for version in ("0.2", "0.3", "0.4", None, 0.3):
                    with self.subTest(kind=asset["kind"], allowed=allowed, payload=declared, manifest=version):
                        entries = entries_for("asset", raw, kind=asset["kind"], updates={"schemaVersion": version})
                        package = archive(entries, zipfile.ZIP_DEFLATED)
                        if version == declared and declared in allowed:
                            manifest, restored = sdk.unpack_asset(package)
                            self.assertEqual(manifest["schemaVersion"], declared)
                            self.assertEqual(restored, payload)
                        else:
                            with self.assertRaises(ValueError):
                                sdk.unpack_asset(package)

    def test_document_dash_selects_177_and_clearing_it_restores_the_legacy_version(self):
        self.assertEqual(sdk.SCHEMA_VERSION, "0.3")
        slide_id = self.slide["id"]
        item = sdk.add_text(self.deck, slide_id, "Border", border="#102030", border_dash="shortDash")
        for pattern in ("shortDash", "longDash", "dotted", "dashDot"):
            sdk.set_text_box_layout(self.deck, slide_id, item["id"], border_dash=pattern)
            self.assertEqual(item["boxStyle"]["borderDash"], pattern)
            self.assertEqual(sdk.resolve_format_version(self.deck), 177)
            manifest, restored = sdk.unpack_sld(sdk.pack_sld(self.deck))
            self.assertEqual(manifest["formatVersion"], 177)
            self.assertEqual(restored, self.deck)
        for version in (1, 173, 174, 175, 176, 177.0, "177", 178):
            with self.assertRaises(ValueError):
                sdk.unpack_sld(archive(entries_for("document", json.dumps(self.deck).encode(), version=version)))
        sdk.set_text_box_layout(self.deck, slide_id, item["id"], border_dash=None)
        self.assertEqual(item["boxStyle"]["borderWidth"], 2)
        self.assertEqual(sdk.resolve_format_version(self.deck), 28)
        sdk.set_text_box_layout(self.deck, slide_id, item["id"], border_dash="dotted", border_width=32)
        sdk.set_text_box_layout(self.deck, slide_id, item["id"], border_width=0)
        self.assertNotIn("boxStyle", item)
        self.assertEqual(sdk.resolve_format_version(self.deck), 1)

    def test_document_177_does_not_admit_unimplemented_features_or_invalid_dashes(self):
        style = {"alignment": "center", "borderWidth": 0.5, "borderDash": "longDash"}
        self.text["boxStyle"] = style
        paint = {"typeface": "system", "bold": False, "italic": False, "underline": False, "overridesTextPaint": True}
        painted = {**self.text, "textRuns": [{"text": "Hello", "style": paint}]}
        unsupported = [
            {**self.deck, "presenterRecordings": []},
            {"slides": [{**self.slide, "assetBindings": {}}]},
            {"slides": [{**self.slide, "items": [painted]}]},
        ]
        for change in ({"borderWidth": 0}, {"borderWidth": 32.1}, {"borderWidth": True}, {"borderDash": None},
                       {"borderDash": "solid"}, {"extra": 1}):
            unsupported.append({"slides": [{**self.slide, "items": [{**self.text, "boxStyle": {**style, **change}}]}]})
        for deck in unsupported:
            with self.subTest(deck=deck):
                with self.assertRaises(ValueError):
                    sdk.pack_sld(deck)
                with self.assertRaises(ValueError):
                    sdk.unpack_sld(archive(entries_for("document", json.dumps(deck).encode(), version=177)))
        before = copy.deepcopy(self.deck)
        with self.assertRaises(ValueError):
            sdk.set_text_box_layout(self.deck, self.slide["id"], self.text["id"], border_width=0, border_dash="dotted")
        with self.assertRaises(ValueError):
            sdk.add_text(self.deck, self.slide["id"], "Invalid", border_dash="shortDash")
        with self.assertRaises(ValueError):
            sdk.add_text(self.deck, self.slide["id"], "Invalid", box_style={"borderWidth": 2, "borderDash": None})
        self.assertEqual(self.deck, before)

    def test_deflate_input_is_bounded_even_when_declared_length_is_forged(self):
        for profile, value, _, unpack, _, _ in self.profiles:
            raw = json.dumps(value).encode()
            entries = entries_for(profile, raw)
            self.assertEqual(unpack(archive(entries, zipfile.ZIP_DEFLATED))[1], value)
            entries[1] = (entries[1][0], raw + b" " * 100000)
            package = bytearray(archive(entries, zipfile.ZIP_DEFLATED))
            with zipfile.ZipFile(io.BytesIO(package)) as compressed:
                local = compressed.infolist()[1].header_offset
            central = package.rindex(b"PK\x01\x02")
            for offset in (local + 14, central + 16):
                struct.pack_into("<I", package, offset, zlib.crc32(raw))
                struct.pack_into("<I", package, offset + 8, len(raw))
            with self.assertRaises(ValueError):
                unpack(package)

    def test_rejects_foreign_missing_duplicate_and_malformed_entries(self):
        for profile, value, _, unpack, _, _ in self.profiles:
            payload = json.dumps(value).encode()
            entries = entries_for(profile, payload)
            for changes in ({profile: "../other.json"}, {"format": "wrong"}, {"notes": "private"},
                            {profile + "SHA256": "0" * 64}):
                with self.assertRaises(ValueError):
                    unpack(archive(entries_for(profile, payload, updates=changes)))
            for changed in (entries[:1], entries[1:], entries + [entries[0]], entries + [entries[1]],
                            entries + [("extra", b"")], entries + [("../hidden", b"")]):
                with self.assertRaises(ValueError):
                    unpack(archive(changed))
            raw = archive(entries)
            for invalid in (b"", raw[:-1], raw + b"trailing", raw + raw, b"Not a valid ZIP"):
                with self.assertRaises(ValueError):
                    unpack(invalid)
            for offset, replacement in ((6, 1), (8, 8), (18, 2)):
                invalid = bytearray(raw)
                struct.pack_into("<H", invalid, offset, replacement)
                with self.assertRaises(ValueError):
                    unpack(invalid)

    def test_rejects_duplicate_json_keys_and_invalid_json_even_with_correct_digest(self):
        for profile, value, _, unpack, _, _ in self.profiles:
            payload = json.dumps(value).encode()
            entries = entries_for(profile, payload)
            filename, manifest = entries[0]
            duplicate = b'{"format":"wrong",' + manifest[1:]
            with self.assertRaises(ValueError):
                unpack(archive([(filename, duplicate), entries[1]]))
            for invalid in (b"[]", b"\xff", b"null", b'{"n":NaN}', b'{"n":1e999}',
                            payload.replace(b'"text":', b'"text":"ignored","text":')):
                with self.assertRaises(ValueError):
                    unpack(archive(entries_for(profile, invalid)))

    def test_limits_count_raw_bytes_before_parsing(self):
        for profile, value, _, unpack, payload_mib, archive_mib in self.profiles:
            raw = json.dumps(value).encode().ljust(payload_mib * 1024 * 1024)
            entries = entries_for(profile, raw)
            filename, manifest = entries[0]
            entries[0] = (filename, manifest.ljust(16384))
            self.assertEqual(unpack(archive(entries))[1], value)
            entries[0] = (filename, manifest.ljust(16385))
            with self.assertRaises(ValueError):
                unpack(archive(entries))
            oversized = entries_for(profile, raw + b" ")
            for compression in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
                with self.assertRaises(ValueError):
                    unpack(archive(oversized, compression))
            with self.assertRaises(ValueError):
                unpack(bytes(archive_mib * 1024 * 1024 + 1))

    def test_private_fields_and_unknown_nested_keys_do_not_escape(self):
        for profile, value, pack, unpack, _, _ in self.profiles:
            for field in ("referenceTemplate", "assets", "agentHistory", "slidesPrivate", "script"):
                invalid = {**value, field: []}
                with self.assertRaises(ValueError):
                    pack(invalid)
                with self.assertRaises(ValueError):
                    unpack(archive(entries_for(profile, json.dumps(invalid).encode())))
        self.text["privateNotes"] = "not exchange content"
        self.assertNotIn("privateNotes", self.asset["textItem"])
        self.asset["textItem"]["privateNotes"] = "not exchange content"
        for operation, value in ((sdk.pack_sld, self.deck), (sdk.pack_asset, self.asset)):
            with self.assertRaises(ValueError):
                operation(value)

    def test_packing_checks_total_utf8_bytes_and_counts(self):
        long_text = "字" * 43690
        items = [{**self.text, "id": str(uuid.UUID(int=index)), "text": long_text} for index in range(48)]
        with self.assertRaisesRegex(ValueError, "6291456"):
            sdk.pack_sld({"slides": [{**self.slide, "items": items}]})
        with self.assertRaises(ValueError):
            sdk.pack_sld({"slides": [self.slide] * 501})
        with self.assertRaises(ValueError):
            sdk.pack_sld({"slides": [{**self.slide, "items": [self.text] * 10001}]})

    def test_background_updates_retain_flow_and_color_without_aliasing(self):
        slide_id = self.slide["id"]
        sdk.set_slide_background(self.deck, slide_id, hex_color="#123456")
        sdk.set_slide_background(self.deck, slide_id, animated=True, grain=0.2)
        self.assertNotIn("backgroundColor", self.slide)
        self.assertEqual(self.slide["backgroundGradient"]["stops"][0]["color"], sdk.color("#123456"))
        self.assertEqual(self.slide["backgroundGradient"]["flowSpeed"], 1)
        sdk.set_slide_background(self.deck, slide_id, mesh_preset="forest", angle=135)
        self.assertTrue(self.slide["backgroundGradient"]["animated"])
        self.assertEqual(self.slide["backgroundGradient"]["grain"], 0.2)
        sdk.set_slide_background(self.deck, slide_id, animated=False)
        self.assertNotIn("animated", self.slide["backgroundGradient"])
        supplied = sdk.mesh_gradient("sunrise")
        sdk.set_slide_background(self.deck, slide_id, gradient=supplied)
        supplied["stops"][0]["offset"] = 1
        self.assertEqual(self.slide["backgroundGradient"], sdk.mesh_gradient("sunrise"))
        with self.assertRaises(ValueError):
            sdk.set_slide_background(self.deck, slide_id, gradient=supplied)
        sdk.set_slide_background(self.deck, slide_id, gradient=None)
        self.assertNotIn("backgroundGradient", self.slide)

    def test_layout_defaults_clearing_and_run_ownership(self):
        slide_id = self.slide["id"]
        item = sdk.add_text(self.deck, slide_id, "Default", padding=0, vertical_alignment="center", alignment="left")
        self.assertNotIn("boxStyle", item)
        sdk.set_text_box_layout(self.deck, slide_id, item["id"], padding=18, balanced_wrap=True, border="#000000")
        self.assertEqual(item["boxStyle"]["borderWidth"], 2)
        sdk.set_text_box_layout(self.deck, slide_id, item["id"], content_layout=None, balanced_wrap=False, border=None)
        self.assertNotIn("boxStyle", item)
        self.assertEqual(sdk.resolve_format_version(self.deck), 1)
        style = {"typeface": "system", "bold": False, "italic": False, "underline": False}
        runs = [{"text": "字", "style": style} for _ in range(2048)]
        rich = sdk.add_text(self.deck, slide_id, "字" * len(runs), text_runs=runs)
        runs.append(runs[0])
        self.assertEqual(len(rich["textRuns"]), 2048)
        with self.assertRaises(ValueError):
            sdk.add_text(self.deck, slide_id, "字" * len(runs), text_runs=runs)
        with self.assertRaises(ValueError):
            sdk.add_text(self.deck, slide_id, "字", text_runs=[{"text": "other", "style": style}])

    def test_layout_order_morph_and_builder_atomicity(self):
        slide_id = self.slide["id"].lower()
        shape = sdk.add_shape(self.deck, slide_id)
        self.assertEqual(self.slide["layerOrder"], [self.text["id"], shape["id"]])
        sdk.set_slide_paint_order(self.deck, slide_id, [shape["id"].lower(), self.text["id"]])
        self.assertNotIn("layerOrder", self.slide)
        self.assertEqual(sdk.get_slide_paint_order(self.slide), [shape["id"], self.text["id"]])
        sdk.set_slide_paint_order(self.deck, slide_id, [self.text["id"], shape["id"]])
        label = sdk.add_text(self.deck, slide_id, "Caption", padding=4, vertical_alignment="bottom")
        self.assertEqual(self.slide["layerOrder"][-1], label["id"])
        sdk.set_text_box_layout(self.deck, slide_id, label["id"], padding={"top": 8}, alignment="right")
        self.assertEqual(label["boxStyle"]["contentLayout"], {
            "top": 8, "left": 4, "right": 4, "bottom": 4, "verticalAlignment": "bottom",
        })
        self.assertEqual(sdk.unpack_sld(sdk.pack_sld(self.deck))[1], self.deck)
        before = copy.deepcopy(self.deck)
        invalid_edits = (
            lambda: sdk.add_shape(self.deck, slide_id, match_id=self.text["id"].lower()),
            lambda: sdk.add_text(self.deck, slide_id, "dup", morph_id=shape["matchID"]),
            lambda: sdk.add_text(self.deck, slide_id, "bad", text_runs=[], bold=True),
            lambda: sdk.add_text(self.deck, slide_id, "bad", letter_spacing=False),
            lambda: sdk.add_text(self.deck, slide_id, "bad", font_weight=False),
            lambda: sdk.add_shape(self.deck, slide_id, width=1920),
            lambda: sdk.add_slide(self.deck, " Bad"),
            lambda: sdk.set_slide_paint_order(self.deck, slide_id, [shape["id"]] * 3),
            lambda: sdk.set_slide_paint_order(self.deck, slide_id, [shape["id"]]),
            lambda: sdk.set_text_box_layout(self.deck, slide_id, label["id"], padding=257),
            lambda: sdk.set_slide_background(self.deck, slide_id, flow_speed=9),
        )
        for edit in invalid_edits:
            with self.assertRaises(ValueError):
                edit()
            self.assertEqual(self.deck, before)
        next_slide = sdk.add_slide(self.deck, "Next", transition={"preset": "morph", "direction": "left", "durationMS": 800})
        sdk.add_shape(self.deck, next_slide["id"], match_id=shape["matchID"])
        sdk.add_text(self.deck, next_slide["id"], "Persist", morph_id=self.text["id"])
        sdk.validate_document(self.deck)

    def test_native_format_thresholds(self):
        for version, options in (
            (1, {}), (5, {"rotation_degrees": 1}), (7, {"bold": True}), (7, {"typeface": "system"}),
            (28, {"typeface": "inter"}),
            (97, {"letter_spacing": 0}), (101, {"line_height": {"unit": "points", "value": 16}}),
            (103, {"font_weight": 450}), (105, {"balanced_wrap": True}), (110, {"padding": 10}),
            (115, {"typeface": "arial"}), (116, {"alignment": "justify"}), (117, {"point_size": 8}),
        ):
            with self.subTest(version=version):
                deck = sdk.create_deck(background_gradient=sdk.mesh_gradient())
                sdk.add_text(deck, deck["slides"][0]["id"], "A", **options)
                self.assertEqual(sdk.resolve_format_version(deck), version)
        axis = {"fromX": 0, "fromY": 0, "toX": 1, "toY": 1}
        shape = sdk.add_shape(self.deck, self.slide["id"], gradient=sdk.mesh_gradient())
        self.assertEqual(sdk.resolve_format_version(self.deck), 85)
        shape["style"]["gradient"] = sdk.mesh_gradient(kind="linear", axis=axis)
        self.assertEqual(sdk.resolve_format_version(self.deck), 87)

    def test_strict_document_values(self):
        for key, value in (("id", "invalid"), ("id", self.slide["id"].lower()), ("fontSize", True),
                           ("fontSize", 241), ("rotationDegrees", 180), ("width", float("nan")),
                           ("x", float("inf")), ("y", -1), ("text", "汉" * 43691), ("text", "\0"), ("text", "\ud800"),
                           ("textRuns", []), ("boxStyle", {"alignment": "right"})):
            with self.subTest(field=key), self.assertRaises(ValueError):
                sdk.pack_sld({"slides": [{**self.slide, "items": [{**self.text, key: value}]}]})
        for preset, duration in (("none", 100), ("fade", 0), ("morph", 100.5), ("push", 10001)):
            with self.assertRaises(ValueError):
                sdk.add_slide(self.deck, "Next", transition={"preset": preset, "direction": "left", "durationMS": duration})
        for key, value in (("notes", "汉" * 5462), ("title", "汉" * 171), ("title", "A\nB"),
                           ("incomingTransition", {"preset": "fade", "durationMS": 300, "direction": "left"})):
            with self.assertRaises(ValueError):
                sdk.pack_sld({"slides": [{**self.slide, key: value}]})
