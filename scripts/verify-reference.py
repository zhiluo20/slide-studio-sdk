"""Exercise the local Python SDK using only synthetic exchange bytes on stdin."""

import base64
import json
from pathlib import Path
import sys
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "python"))
import slidestudio_sdk as sdk


def build_document():
    deck = sdk.create_deck("Python 0.3")
    slide = deck["slides"][0]
    for index, pattern in enumerate(("shortDash", "longDash", "dotted", "dashDot", None)):
        style = {"border_width": 2, "border": "#336699", "alignment": "center"}
        if pattern:
            style["border_dash"] = pattern
        sdk.add_text(deck, slide["id"], pattern or "solid", x=140, y=80 + 165 * index,
                     width=750, height=120, font_size=32, morph_id=str(uuid.uuid4()).upper(), **style)
    sdk.add_slide(deck, "Gallery")
    return sdk.pack_sld(deck)


def exchange(mode, payload):
    if mode == "asset":
        manifest, asset = sdk.unpack_asset(payload)
        encoded = sdk.pack_asset(asset)
        if sdk.unpack_asset(encoded)[1] != asset:
            raise ValueError("Python changed asset fields when repacking")
        return {"manifest": manifest, "asset": asset, "archive": base64.b64encode(encoded).decode("ascii"),
                "projection": sdk.native_operation_report(asset, "page")}
    if mode == "reject-native":
        try:
            sdk.unpack_sld(payload)
        except ValueError as error:
            if "formatVersion" not in str(error):
                raise
            return {"rejectedVersion": True}
        raise ValueError("Python accepted a native-only document")
    if mode not in ("document", "build", "reopened"):
        raise ValueError("Unknown verification mode")
    if mode == "build":
        payload = build_document()
    elif mode == "reopened":
        payload = sdk.pack_sld(json.loads(payload))
    manifest, document = sdk.unpack_sld(payload)
    if manifest["formatVersion"] != 177 or sdk.resolve_format_version(document) != 177:
        raise ValueError("Expected a version 177 exchange document")
    encoded = sdk.pack_sld(document)
    repacked = sdk.unpack_sld(encoded)[1]
    if repacked != document:
        raise ValueError("Python changed document fields when repacking")
    result = {"manifest": manifest, "document": document, "archive": base64.b64encode(encoded).decode("ascii")}
    if mode == "reopened":
        slide = repacked["slides"][0]
        for item in slide["items"]:
            sdk.set_text_box_layout(repacked, slide["id"], item["id"], border_dash=None)
        result["solidArchive"] = base64.b64encode(sdk.pack_sld(repacked)).decode("ascii")
    return result


if __name__ == "__main__":
    if (sdk.SCHEMA_VERSION, sdk.ASSET_SCHEMA_VERSION) != ("0.3", "0.3"):
        raise ValueError("Expected the local 0.3 SDK")
    print(json.dumps(exchange(sys.argv[1], sys.stdin.buffer.read()), ensure_ascii=False, allow_nan=False))
