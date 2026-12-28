import base64
import copy
import io
import json
import struct
import unittest
import uuid
import zipfile
import zlib

import slidestudio_sdk as sdk


PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YA"
    "AAAASUVORK5CYII="
)
JPEG = base64.b64decode(
    "/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYyLjI4LjEwMQD/2wBDAAgEBAQEBAUFBQUFBQYG"
    "BgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABMAAEB"
    "AAAAAAAAAAAAAAAAAAAABwEBAQAAAAAAAAAAAAAAAAAABAUQAQAAAAAAAAAAAAAAAAAAAAARAQAA"
    "AAAAAAAAAAAAAAAAAAD/wAARCAAGAAgDASIAAhEAAxEA/9oADAMBAAIRAxEAPwCegFpr/9k="
)


def png_chunk(tag, payload):
    return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", zlib.crc32(tag + payload))


def png_size(width, height):
    header = struct.pack(">II", width, height) + PNG[24:29]
    return PNG[:8] + png_chunk(b"IHDR", header) + PNG[33:]


def jpeg_size(width, height):
    data = bytearray(JPEG)
    struct.pack_into(">HH", data, data.index(b"\xff\xc0") + 5, height, width)
    return bytes(data)


class ImageTests(unittest.TestCase):
    def setUp(self):
        self.deck = sdk.create_deck("Images")
        self.slide = self.deck["slides"][0]
        self.slide_id = self.slide["id"]

    def test_png_jpeg_round_trip_in_document_only(self):
        first = sdk.add_image(self.deck, self.slide_id, PNG, name="小图.png")
        second = sdk.add_image(self.deck, self.slide_id, memoryview(JPEG), name="Preview", x=10, y=80, width=64, height=48)
        self.assertEqual(self.slide["mediaItems"], [first, second])
        self.assertEqual(set(first), {"id", "matchID", "assetID", "x", "y", "width", "height"})
        self.assertEqual([first[key] for key in ("x", "y", "width", "height")], [120, 120, 720, 405])
        self.assertNotIn("layerOrder", self.slide)
        for item, asset, kind, raw in zip((first, second), self.deck["mediaAssets"], ("png", "jpeg"), (PNG, JPEG)):
            self.assertEqual(set(asset), {"id", "name", "kind", "bytes"})
            self.assertEqual(asset["id"], item["assetID"])
            self.assertEqual(asset["kind"], kind)
            self.assertEqual(asset["bytes"], base64.b64encode(raw).decode("ascii"))
        package = sdk.pack_sld(self.deck)
        with zipfile.ZipFile(io.BytesIO(package)) as reader:
            self.assertEqual(reader.namelist(), ["manifest.json", "document.json"])
        manifest, restored = sdk.unpack_sld(package)
        self.assertEqual(manifest["formatVersion"], 2)
        self.assertEqual(restored, self.deck)
        self.assertEqual(sdk.pack_sld(restored), package)

    def test_reuse_and_cross_page_morph(self):
        first = sdk.add_image(self.deck, self.slide_id, PNG, name="Image")
        other = sdk.add_slide(self.deck, "Next")
        second = sdk.add_image(self.deck, other["id"], bytearray(PNG), name="Image", match_id=first["matchID"])
        self.assertNotEqual(first["id"], second["id"])
        self.assertEqual(first["matchID"], second["matchID"])
        self.assertEqual(first["assetID"], second["assetID"])
        self.assertEqual(len(self.deck["mediaAssets"]), 1)
        second["assetID"] = first["assetID"].lower()
        sdk.validate_document(self.deck)
        sdk.add_image(self.deck, other["id"], PNG, name="Another")
        sdk.add_image(self.deck, other["id"], JPEG, name="Image")
        self.assertEqual(len(self.deck["mediaAssets"]), 3)
        self.assertEqual(sdk.resolve_format_version(self.deck), 2)

    def test_paint_order_and_format_gates(self):
        text = sdk.add_text(self.deck, self.slide_id, "Top")
        shape = sdk.add_shape(self.deck, self.slide_id)
        image = sdk.add_image(self.deck, self.slide_id, JPEG, name="Photo")
        self.assertEqual(self.slide["layerOrder"], [text["id"], shape["id"], image["id"]])
        sdk.set_slide_paint_order(self.deck, self.slide_id, None)
        self.assertNotIn("layerOrder", self.slide)
        self.assertEqual(sdk.get_slide_paint_order(self.slide), [image["id"], shape["id"], text["id"]])
        self.assertEqual(sdk.resolve_format_version(self.deck), 6)
        for order in ([text["id"], shape["id"]], [text["id"], image["id"], image["id"].lower()],
                      [image["assetID"], shape["id"], text["id"]]):
            with self.assertRaises(ValueError):
                sdk.set_slide_paint_order(self.deck, self.slide_id, order)
        self.assertNotIn("layerOrder", self.slide)

    def test_images_default_below_existing_shapes_and_text(self):
        shape = sdk.add_shape(self.deck, self.slide_id)
        text = sdk.add_text(self.deck, self.slide_id, "Caption")
        image = sdk.add_image(self.deck, self.slide_id, PNG, name="Photo")
        self.assertNotIn("layerOrder", self.slide)
        self.assertEqual(sdk.get_slide_paint_order(self.slide), [image["id"], shape["id"], text["id"]])

    def test_rotated_and_reordered_images_require_version_five(self):
        first = sdk.add_image(self.deck, self.slide_id, PNG, name="Left", rotation_degrees=-180)
        second = sdk.add_image(self.deck, self.slide_id, JPEG, name="Right")
        self.assertEqual(sdk.resolve_format_version(self.deck), 5)
        del first["rotationDegrees"]
        self.assertEqual(sdk.resolve_format_version(self.deck), 2)
        sdk.set_slide_paint_order(self.deck, self.slide_id, [second["id"], first["id"]])
        self.assertEqual(sdk.resolve_format_version(self.deck), 5)
        with zipfile.ZipFile(io.BytesIO(sdk.pack_sld(self.deck))) as source:
            manifest = json.loads(source.read("manifest.json"))
            manifest["formatVersion"] = 2
            output = io.BytesIO()
            with zipfile.ZipFile(output, "w") as target:
                target.writestr("manifest.json", json.dumps(manifest))
                target.writestr("document.json", source.read("document.json"))
        with self.assertRaises(ValueError):
            sdk.unpack_sld(output.getvalue())

    def test_invalid_insertions_are_atomic(self):
        shape = sdk.add_shape(self.deck, self.slide_id)
        text = sdk.add_text(self.deck, self.slide_id, "Text")
        before = copy.deepcopy(self.deck)
        for options in ({"match_id": shape["matchID"].lower()}, {"match_id": text["id"]}, {"match_id": "bad"},
                        {"rotation_degrees": 180}, {"rotation_degrees": False}, {"height": 23}, {"width": True},
                        {"x": -1}, {"y": 900}, {"x": float("nan")}, {"height": float("inf")}):
            with self.subTest(options=options), self.assertRaises(ValueError):
                sdk.add_image(self.deck, self.slide_id, PNG, name="PNG", **options)
            self.assertEqual(self.deck, before)
        for name in ("", " ", ".", "..", "a/b", "a\\b", "file:test", "https://host", "a\tb", "a\nb",
                     "a\u2028b", "a\u200bb", "字" * 41, None):
            with self.subTest(name=name), self.assertRaises(ValueError):
                sdk.add_image(self.deck, self.slide_id, PNG, name=name)
            self.assertEqual(self.deck, before)
        sdk.add_image(self.deck, self.slide_id, PNG, name="字" * 40)

    def test_invalid_references_ids_and_private_fields(self):
        image = sdk.add_image(self.deck, self.slide_id, PNG, name="Icon")
        asset = self.deck["mediaAssets"][0]
        for changes in ({"assetID": str(uuid.uuid4())}, {"id": asset["id"].lower()}, {"id": self.slide_id},
                        {"pictureStyle": {}}, {"matchID": "bad"}, {"assetID": None}):
            slide = {**self.slide, "mediaItems": [{**image, **changes}]}
            with self.assertRaises(ValueError):
                sdk.pack_sld({**self.deck, "slides": [slide]})
        for extra in ({"id": asset["id"].lower()}, {"id": str(uuid.uuid4())}, {"id": self.slide_id}):
            with self.assertRaises(ValueError):
                sdk.pack_sld({**self.deck, "mediaAssets": [asset, {**asset, **extra}]})
        for changes in ({"mediaFile": {}}, {"kind": "mp4"}, {"kind": "jpeg"}, {"credit": {}}, {"name": "../bad"}):
            with self.assertRaises(ValueError):
                sdk.pack_sld({**self.deck, "mediaAssets": [{**asset, **changes}]})
        with self.assertRaises(ValueError):
            sdk.validate_document({"slides": [self.slide]})
        with self.assertRaises(ValueError):
            sdk.validate_document({**self.deck, "slides": [{**self.slide, "mediaItems": []}]})

    def test_base64_must_be_standard_canonical_and_padded(self):
        sdk.add_image(self.deck, self.slide_id, PNG, name="Icon")
        asset = self.deck["mediaAssets"][0]
        encoded = asset["bytes"]
        noncanonical = encoded[:-2] + "J="
        self.assertEqual(base64.b64decode(noncanonical), PNG)
        for invalid in (noncanonical, encoded.rstrip("="), encoded + "=", encoded + "\n", encoded.replace("+", "-"),
                        "data:image/png;base64," + encoded, PNG, "é", None):
            asset["bytes"] = invalid
            with self.assertRaises(ValueError):
                sdk.pack_sld(self.deck)

    def test_invalid_containers_and_dimensions(self):
        for data in ("file.png", "https://host/photo", b"", b"GIF89a", PNG[:8], PNG[:-1], PNG + PNG,
                     PNG[:44] + b"\x00" + PNG[45:], PNG[:33] + PNG[-12:],
                     PNG[:33] + png_chunk(b"acTL", struct.pack(">II", 2, 0)) + PNG[33:],
                     JPEG[:-1], JPEG + JPEG, JPEG[:20] + b"\xff\xd9", JPEG[:2] + b"\xff\xe2\x00\x06MPF\x00" + JPEG[2:]):
            with self.assertRaises(ValueError):
                sdk.add_image(self.deck, self.slide_id, data, name="Invalid")
        for resize in (png_size, jpeg_size):
            for width, height in ((0, 1), (1, 0), (8193, 1), (1, 8193), (6000, 4001), (8000, 4000)):
                with self.subTest(width=width, height=height), self.assertRaises(ValueError):
                    sdk.add_image(self.deck, self.slide_id, resize(width, height), name="Invalid")
        self.assertNotIn("mediaAssets", self.deck)
        self.assertNotIn("mediaItems", self.slide)

    def test_per_file_and_document_byte_limits(self):
        padding = bytes(2 * 1024 * 1024 - len(PNG) - 12)
        large = PNG[:-12] + png_chunk(b"ruSt", padding) + PNG[-12:]
        self.assertEqual(len(large), 2 * 1024 * 1024)
        sdk.add_image(self.deck, self.slide_id, large, name="One")
        sdk.add_image(self.deck, self.slide_id, large, name="Two")
        sdk.add_image(self.deck, self.slide_id, large, name="One")
        before = sdk.pack_sld(self.deck)
        for data in (large + b"x", large):
            with self.assertRaises(ValueError):
                sdk.add_image(self.deck, self.slide_id, data, name="Three")
            self.assertEqual(sdk.pack_sld(self.deck), before)
        self.deck["mediaAssets"][0]["bytes"] = base64.b64encode(large + b"x").decode("ascii")
        with self.assertRaises(ValueError):
            sdk.validate_document(self.deck)

    def test_segment_headers_and_split_png_payload(self):
        payload = PNG[41:52]
        split = PNG[:33] + png_chunk(b"IDAT", payload[:1]) + png_chunk(b"IDAT", payload[1:]) + PNG[-12:]
        sdk.add_image(self.deck, self.slide_id, split, name="Split")
        bad_header = PNG[:33] + png_chunk(b"IDAT", bytes(len(payload))) + PNG[-12:]
        frame = JPEG.index(b"\xff\xc0")
        tables = JPEG.index(b"\xff\xdb")
        huffman = JPEG.index(b"\xff\xc4")
        scan = JPEG.index(b"\xff\xda")
        for invalid in (bad_header, JPEG[:tables] + JPEG[huffman:], JPEG[:huffman] + JPEG[frame:],
                        JPEG[:frame + 11] + b"\x00" + JPEG[frame + 12:],
                        JPEG[:scan + 5] + b"\xfe" + JPEG[scan + 6:],
                        JPEG[:scan + 14] + b"\xff\xd0\xff\xd9"):
            with self.assertRaises(ValueError):
                sdk.add_image(self.deck, self.slide_id, invalid, name="Invalid")
