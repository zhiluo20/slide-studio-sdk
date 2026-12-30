from __future__ import annotations

import math
import re
import unicodedata
from typing import Any

from . import _images
from ._archive import DOCUMENT_LIMIT

CANVAS = {"width": 1920, "height": 1080}
SCHEMA_VERSION = "0.3"
ASSET_SCHEMA_VERSION = "0.3"
DASHED_TEXT_FORMAT_VERSION = 177
HEX_COLOR = re.compile(r"#[0-9A-Fa-f]{6}")
_UUID = re.compile(r"[0-9A-Fa-f]{8}-(?:[0-9A-Fa-f]{4}-){3}[0-9A-Fa-f]{12}")
_LINE_BREAK = re.compile(r"[\r\n\v\f\x85\u2028\u2029]")
_TYPEFACES = (
    "system", "serif", "monospaced", "sourceHanSansCN", "inter",
    "helveticaNeue", "arial", "avenirNext", "georgia", "menlo",
)
SHAPE_KINDS = {
    "rectangle", "roundedRectangle", "ellipse", "capsule",
    "triangle", "diamond", "hexagon", "pentagon", "blob", "arrow",
}
MESH_PRESET_COLORS = {
    "sunrise": ("#4CA0D2", "#F7BE7C", "#D94B2B"),
    "forest": ("#82C23E", "#24B395", "#EEF3EB"),
    "ocean": ("#0B61F4", "#35B6E9", "#202C68"),
    "sunset": ("#FF7A18", "#FF1E7A", "#360B22"),
    "aurora": ("#0E334A", "#1DE9B6", "#7C4DFF"),
    "lavender": ("#2C2268", "#C7A6E2", "#FF92A8"),
    "amber": ("#2B1910", "#F4A236", "#FFF1D4"),
    "obsidian": ("#0B101D", "#3B4F6B", "#C7D5E8"),
}


class AssetImportRequired(ValueError):
    def __init__(self, field: str, message: str):
        super().__init__(message)
        self.field = field


def fields(value: dict, path: str, required: str, optional: str = "") -> None:
    if not isinstance(value, dict):
        raise ValueError(f"{path}: expected an object")
    required_keys = set(required.split())
    missing = required_keys - value.keys()
    if missing:
        raise ValueError(f"{path}: missing {min(missing)}")
    extra = value.keys() - required_keys - set(optional.split())
    if extra:
        raise ValueError(f"{path}: unsupported field {next(iter(extra))!r}")


def array(value: list, path: str, minimum: int, maximum: int) -> None:
    if not isinstance(value, list) or not minimum <= len(value) <= maximum:
        raise ValueError(f"{path}: expected an array of {minimum}–{maximum} entries")


def number(value: Any, path: str, minimum: float, maximum: float, *, integer: bool = False) -> None:
    if type(value) not in (float, int) or not minimum <= value <= maximum:
        raise ValueError(f"{path}: expected a number in [{minimum}, {maximum}]")
    if integer and int(value) != value:
        raise ValueError(f"{path}: expected an integer")


def bounded_fields(value: dict, bounds: dict) -> None:
    for key, (minimum, maximum) in bounds.items():
        if key in value:
            number(value[key], key, minimum, maximum)


def choices(value: dict, options: dict) -> None:
    for key, allowed in options.items():
        if key in value and value[key] not in allowed:
            raise ValueError(f"Invalid {key}")


def boolean(value: bool, path: str) -> None:
    if not isinstance(value, bool):
        raise ValueError(f"{path}: expected a boolean")


def string(value: str, path: str, limit: int, *, line: bool = False, empty: bool = False) -> None:
    if (not isinstance(value, str) or "\0" in value or (not value and not empty)
            or re.search(r"[\uD800-\uDFFF]", value) or len(value.encode()) > limit):
        raise ValueError(f"{path}: invalid string or exceeds {limit} UTF-8 bytes")
    if line and (value.strip() != value or _LINE_BREAK.search(value)):
        raise ValueError(f"{path}: expected a trimmed single line")


def native_name(value: str, path: str, limit: int, *, optional: bool = False, line: bool = False) -> None:
    string(value, path, limit, empty=optional, line=line)
    if not optional and not value.strip():
        raise ValueError(f"{path} cannot be blank")
    if any(unicodedata.category(character) in ("Cc", "Cf") for character in value):
        raise ValueError(f"{path} contains control characters")


def identifier(value: str, path: str) -> str:
    if not isinstance(value, str) or not _UUID.fullmatch(value):
        raise ValueError(f"{path}: expected a UUID")
    return value.lower()


def rgba(value: dict, path: str) -> None:
    fields(value, path, "red green blue opacity")
    for channel, amount in value.items():
        number(amount, f"{path}.{channel}", 0, 1)


def gradient(value: dict) -> None:
    fields(value, "gradient", "kind angle centerX centerY radiusX radiusY stops",
           "axis meshPreset grain animated flowSpeed")
    if value["kind"] not in ("linear", "radial", "mesh"):
        raise ValueError("gradient.kind: unsupported kind")
    if "meshPreset" in value and (not isinstance(value["meshPreset"], str) or value["meshPreset"] not in MESH_PRESET_COLORS):
        raise ValueError("gradient.meshPreset: unsupported preset")
    number(value["angle"], "angle", 0, 360)
    for suffix in ("X", "Y"):
        number(value["center" + suffix], "center" + suffix, 0, 1)
        number(value["radius" + suffix], "radius" + suffix, 0.02, 2)
    number(value.get("grain", 0), "grain", 0, 0.25)
    number(value.get("flowSpeed", 1), "flowSpeed", 0.1, 5)
    boolean(value.get("animated", False), "animated")
    array(value["stops"], "stops", 2, 8)
    previous = -1
    for stop in value["stops"]:
        fields(stop, "stop", "offset color")
        rgba(stop["color"], "stop.color")
        number(stop["offset"], "offset", 0, 1)
        if stop["offset"] <= previous:
            raise ValueError("Gradient offsets must be strictly increasing")
        previous = stop["offset"]
    if "axis" in value:
        axis = value["axis"]
        fields(axis, "axis", "fromX fromY toX toY")
        for key, coordinate in axis.items():
            number(coordinate, key, -8, 8)
        length = math.hypot(axis["toX"] - axis["fromX"], axis["toY"] - axis["fromY"])
        if value["kind"] != "linear" or length <= 1e-6:
            raise ValueError("Only linear gradients support a nonzero axis")


def frame(value: dict, *, minimum: tuple[int, int] = (24, 24), pasteboard: bool = False) -> None:
    right = 5760 if pasteboard else CANVAS["width"]
    bottom = 3240 if pasteboard else CANVAS["height"]
    number(value["width"], "width", minimum[0], right)
    number(value["height"], "height", minimum[1], bottom)
    number(value["x"], "x", -3840 if pasteboard else 0, right)
    number(value["y"], "y", -2160 if pasteboard else 0, bottom)
    if value["x"] + value["width"] > right or value["y"] + value["height"] > bottom:
        raise ValueError("Item exceeds native pasteboard" if pasteboard else "Item exceeds 1920x1080 canvas")
    rotation = value.get("rotationDegrees", 0)
    number(rotation, "rotationDegrees", -180, 180)
    if rotation == 180:
        raise ValueError("rotationDegrees must be less than 180")


def _text_style(style: dict, *, asset: bool) -> int:
    optional = "foreground pointSize letterSpacing fontWeight"
    if asset:
        optional += " referenceFontID installedFontPostScriptName"
    fields(style, "text style", "typeface bold italic underline", optional)
    if "referenceFontID" in style:
        string(style["referenceFontID"], "referenceFontID", 64)
        if not re.fullmatch(r"[0-9a-f]{64}", style["referenceFontID"]) or "installedFontPostScriptName" in style:
            raise ValueError("Invalid or conflicting referenceFontID")
    if "installedFontPostScriptName" in style:
        name = style["installedFontPostScriptName"]
        string(name, "installedFontPostScriptName", 127)
        if not re.fullmatch(r"(?!\.)[A-Za-z0-9_.+-]+", name):
            raise ValueError("Invalid installedFontPostScriptName")
    if style["typeface"] not in _TYPEFACES:
        raise ValueError("Invalid typeface")
    for key in ("bold", "italic", "underline"):
        boolean(style[key], key)
    if "foreground" in style:
        rgba(style["foreground"], "foreground")
    number(style.get("pointSize", 10), "pointSize", 2, 240)
    number(style.get("fontWeight", 600), "fontWeight", 1, 1000, integer=True)
    number(style.get("letterSpacing", 0), "letterSpacing", -0.25, 1)
    if style.get("pointSize", 10) < 10:
        return 117
    if style["typeface"] == "arial":
        return 115
    if "fontWeight" in style:
        return 103
    if "letterSpacing" in style:
        return 97
    return 7 if style["typeface"] in ("system", "serif", "monospaced") else 28


def _fluid_typography(value: dict) -> None:
    fields(value, "fluidTypography", "standard", "portrait shortLandscape")
    for name, rule in value.items():
        if name == "shortLandscape":
            fields(rule, name, "maximumHeight rule")
            number(rule["maximumHeight"], "maximumHeight", 240, 1200, integer=True)
            rule = rule["rule"]
        fields(rule, name, "minimum percent maximum axis")
        number(rule["minimum"], "minimum", 4, 480)
        number(rule["maximum"], "maximum", rule["minimum"], 480)
        number(rule["percent"], "percent", 0.1, 100)
        if rule["axis"] not in ("vw", "vh"):
            raise ValueError("Invalid fluid typography axis")


def box_style(style: dict, *, asset: bool = False) -> int:
    optional = "background border borderDash typingStyle lineHeight balancedWrap contentLayout"
    fields(style, "boxStyle", "alignment borderWidth", optional + (" fluidTypography" if asset else ""))
    if "fluidTypography" in style:
        _fluid_typography(style["fluidTypography"])
    if style["alignment"] not in ("left", "center", "right", "justify"):
        raise ValueError("Invalid text alignment")
    version = 116 if style["alignment"] == "justify" else 28
    number(style["borderWidth"], "borderWidth", 0, 32)
    if "borderDash" in style:
        if style["borderDash"] not in ("shortDash", "longDash", "dotted", "dashDot"):
            raise ValueError("textItem.boxStyle.borderDash: unsupported dash pattern")
        if style["borderWidth"] == 0:
            raise ValueError("textItem.boxStyle.borderDash requires a positive borderWidth")
        version = DASHED_TEXT_FORMAT_VERSION
    for key in ("border", "background"):
        if key in style:
            rgba(style[key], key)
    if "typingStyle" in style:
        version = max(version, _text_style(style["typingStyle"], asset=asset))
    if "lineHeight" in style:
        leading = style["lineHeight"]
        fields(leading, "lineHeight", "unit value")
        if leading["unit"] == "multiple":
            number(leading["value"], "lineHeight.value", 0.6, 3)
        elif leading["unit"] == "points":
            number(leading["value"], "lineHeight.value", 6, 720)
        else:
            raise ValueError("Invalid lineHeight unit")
        version = max(version, 101)
    boolean(style.get("balancedWrap", False), "balancedWrap")
    if style.get("balancedWrap"):
        version = max(version, 105)
    if "contentLayout" in style:
        layout = style["contentLayout"]
        fields(layout, "contentLayout", "top right bottom left verticalAlignment")
        if layout["verticalAlignment"] not in ("top", "center", "bottom"):
            raise ValueError("Invalid verticalAlignment")
        for edge in ("top", "right", "bottom", "left"):
            number(layout[edge], edge, 0, 256)
        version = max(version, 110)
    return version


def text_item(item: dict, *, asset: bool = False) -> int:
    optional = "morphID rotationDegrees textRuns boxStyle"
    fields(item, "textItem", "id text x y width height fontSize", optional + (" themeInk" if asset else ""))
    identifier(item["id"], "textItem.id")
    if "morphID" in item:
        identifier(item["morphID"], "morphID")
    if "themeInk" in item and item["themeInk"] not in ("foreground", "secondary", "link", "accent", "accentSecondary"):
        raise ValueError("Invalid themeInk")
    frame(item, pasteboard=asset)
    string(item["text"], "text", 131072, empty=asset)
    number(item["fontSize"], "fontSize", 2, 240)
    version = 5 if item.get("rotationDegrees") else 1
    if item["fontSize"] < 10:
        version = 117
    if "boxStyle" in item:
        version = max(version, box_style(item["boxStyle"], asset=asset))
    if "textRuns" in item:
        runs = item["textRuns"]
        array(runs, "textRuns", 1, 2048)
        offset = 0
        for run in runs:
            fields(run, "textRun", "text style")
            string(run["text"], "textRun.text", 131072)
            if not item["text"].startswith(run["text"], offset):
                raise ValueError("Concatenated textRuns text must match item text")
            offset += len(run["text"])
            version = max(version, _text_style(run["style"], asset=asset))
        if offset != len(item["text"]):
            raise ValueError("Concatenated textRuns text must match item text")
    return version


def _contour(contour: dict) -> None:
    fields(contour, "contour", "segments")
    array(contour["segments"], "segments", 2, 384)
    arity = {"M": 2, "L": 2, "Q": 4, "C": 6, "Z": 0}
    started = False
    draws = False
    for segment in contour["segments"]:
        fields(segment, "segment", "command values")
        command = segment["command"]
        if not isinstance(command, str) or command not in arity:
            raise ValueError("Unsupported contour command")
        array(segment["values"], "coordinates", arity[command], arity[command])
        for coordinate in segment["values"]:
            number(coordinate, "coordinate", 0, 1000)
        if command == "M":
            if started and not draws:
                raise ValueError("Empty contour subpath")
            started = True
            draws = False
        elif not started or (command == "Z" and not draws):
            raise ValueError("Invalid contour subpath")
        elif command == "Z":
            started = False
        else:
            draws = True
    if not draws:
        raise ValueError("Empty contour")


def _shape_material(style: dict) -> None:
    if "svgAppearance" in style:
        appearance = style["svgAppearance"]
        fields(appearance, "svgAppearance", "rule cap join miterLimit")
        choices(appearance, {"rule": ("nonzero", "evenodd"), "cap": ("butt", "round", "square"),
                             "join": ("miter", "round", "bevel")})
        number(appearance["miterLimit"], "miterLimit", 1, 32)
    for key in ("insetShadows", "outerShadows"):
        if key in style:
            array(style[key], key, 1, 3)
            for shadow in style[key]:
                fields(shadow, "shadow", "color x y blur spread")
                rgba(shadow["color"], "shadow.color")
                bounded_fields(shadow, {"x": (-128, 128), "y": (-128, 128), "blur": (0, 128), "spread": (-64, 64)})
    if "backdropGlass" in style:
        glass = style["backdropGlass"]
        fields(glass, "backdropGlass", "blur saturation")
        bounded_fields(glass, {"blur": (0, 64), "saturation": (0, 3)})
    if "rimLight" in style:
        light = style["rimLight"]
        fields(light, "rimLight", "softSideAngle lineWidth blur tint halo grain movement haloColor lineColor",
               "topColor bottomColor")
        bounded_fields(light, {
            "softSideAngle": (0, 360), "lineWidth": (1, 40), "blur": (4, 160), "tint": (0, 1),
            "halo": (0, 1), "grain": (0, 0.25), "movement": (0, 100),
        })
        for key in ("haloColor", "lineColor", "topColor", "bottomColor"):
            if key in light:
                rgba(light[key], key)


def shape_item(item: dict, *, asset: bool = False) -> int:
    optional = "cornerRadius rotationDegrees"
    fields(item, "shapeItem", "id matchID kind style x y width height", optional + (" followsTheme contour" if asset else ""))
    identifier(item["id"], "shapeItem.id")
    identifier(item["matchID"], "matchID")
    frame(item, pasteboard=asset)
    if not isinstance(item["kind"], str) or item["kind"] not in SHAPE_KINDS:
        raise ValueError("Unsupported shape kind")
    boolean(item.get("followsTheme", False), "followsTheme")
    style = item["style"]
    materials = " svgAppearance insetShadows outerShadows backdropGlass rimLight" if asset else ""
    fields(style, "shape style", "fill stroke strokeWidth", "gradient" + materials)
    if "contour" in item:
        _contour(item["contour"])
    if asset:
        _shape_material(style)
    rgba(style["fill"], "fill")
    rgba(style["stroke"], "stroke")
    number(style["strokeWidth"], "strokeWidth", 0, 96)
    if "cornerRadius" in item:
        if item["kind"] != "roundedRectangle":
            raise ValueError("cornerRadius is only valid for roundedRectangle")
        number(item["cornerRadius"], "cornerRadius", 0, 540)
    if "gradient" in style:
        gradient(style["gradient"])
        return 87 if "axis" in style["gradient"] else 85
    return 75 if "cornerRadius" in item else 6


def _media_ids(assets: list) -> set[str]:
    array(assets, "mediaAssets", 0, 10000)
    asset_ids = set()
    encoded_bytes = 0
    for asset in assets:
        fields(asset, "mediaAsset", "id name kind bytes")
        asset_id = identifier(asset["id"], "mediaAsset.id")
        if asset_id in asset_ids:
            raise ValueError("Duplicate media asset ID")
        asset_ids.add(asset_id)
        name = asset["name"]
        native_name(name, "mediaAsset.name", 120, line=True)
        if name in (".", "..") or any(separator in name for separator in ("/", "\\", ":")):
            raise ValueError("Expected a local display name, not a path")
        encoded = asset["bytes"]
        if not isinstance(encoded, str):
            raise ValueError("Expected Base64 mediaAsset.bytes")
        encoded_bytes += len(encoded)
        if encoded_bytes > DOCUMENT_LIMIT:
            raise ValueError("Embedded images exceed the 6 MiB document limit")
        _images.validate(asset["kind"], encoded)
    return asset_ids


def _media_item(item: dict) -> int:
    fields(item, "mediaItem", "id matchID assetID x y width height", "rotationDegrees")
    identifier(item["id"], "mediaItem.id")
    identifier(item["matchID"], "mediaItem.matchID")
    identifier(item["assetID"], "mediaItem.assetID")
    frame(item)
    return 5 if item.get("rotationDegrees") else 2


def _transition(value: dict) -> None:
    fields(value, "incomingTransition", "preset direction durationMS")
    if value["preset"] not in ("none", "fade", "morph", "push") or value["direction"] not in ("left", "right", "up", "down"):
        raise ValueError("Invalid transition preset or direction")
    if value["preset"] == "none":
        number(value["durationMS"], "durationMS", 0, 0, integer=True)
    else:
        number(value["durationMS"], "durationMS", 100, 10000, integer=True)


def document_version(deck: dict) -> int:
    from ._chart import chart_item

    fields(deck, "document", "slides", "mediaAssets")
    array(deck["slides"], "slides", 1, 500)
    version = 1
    object_count = 0
    asset_ids = _media_ids(deck.get("mediaAssets", []))
    instances = asset_ids.copy()
    referenced = set()
    collections = (("items", text_item, "morphID"), ("shapeItems", shape_item, "matchID"),
                   ("chartItems", chart_item, "matchID"), ("mediaItems", _media_item, "matchID"))
    for index, slide in enumerate(deck["slides"]):
        fields(slide, f"slides[{index}]", "id title items",
               "shapeItems chartItems mediaItems notes backgroundColor backgroundGradient incomingTransition layerOrder")
        slide_id = identifier(slide["id"], "slide.id")
        if slide_id in instances:
            raise ValueError("Duplicate instance ID")
        instances.add(slide_id)
        string(slide["title"], "slide.title", 512, line=True)
        if "incomingTransition" in slide:
            if index == 0:
                raise ValueError("First slide cannot have an incoming transition")
            _transition(slide["incomingTransition"])
        if "notes" in slide:
            string(slide["notes"], "notes", 16384, empty=True)
            version = max(version, 2)
        if "backgroundColor" in slide:
            rgba(slide["backgroundColor"], "backgroundColor")
            version = max(version, 28)
        if "backgroundGradient" in slide:
            gradient(slide["backgroundGradient"])
        objects = set()
        matches = set()
        for key, check, match_key in collections:
            items = slide.get(key, [])
            array(items, key, 0, 10000)
            object_count += len(items)
            if object_count > 10000:
                raise ValueError("Deck exceeds 10000 objects")
            for item in items:
                version = max(version, check(item))
                if key == "mediaItems":
                    asset_id = item["assetID"].lower()
                    if asset_id not in asset_ids:
                        raise ValueError("Unknown mediaItem.assetID")
                    referenced.add(asset_id)
                item_id = item["id"].lower()
                match = item.get(match_key, item_id).lower()
                if item_id in instances:
                    raise ValueError("Duplicate instance ID")
                if match in matches:
                    raise ValueError("Duplicate morph match in slide")
                instances.add(item_id)
                objects.add(item_id)
                matches.add(match)
        if "layerOrder" in slide:
            order = slide["layerOrder"]
            array(order, "layerOrder", len(objects), len(objects))
            if {identifier(entry, "layerOrder") for entry in order} != objects:
                raise ValueError("layerOrder must contain every object exactly once")
            version = max(version, 5)
    if referenced != asset_ids:
        raise ValueError("Unreferenced media asset")
    return version
