from __future__ import annotations

import base64
import math
import re
import unicodedata
from urllib.parse import urlsplit
from xml.parsers import expat

from . import _chart, _images
from ._animation_source import offline_css
from ._archive import ASSET_LIMIT
from ._asset_contract import ANIMATION_DIAGNOSTICS, ANIMATION_LIMITS
from ._profile import (
    ASSET_SCHEMA_VERSION, CANVAS, HEX_COLOR, AssetImportRequired,
    array, boolean, fields, gradient, identifier, native_name, number, shape_item, string, text_item,
)

SCENE_3D_PRIMITIVES = {
    "box", "sphere", "cylinder", "cone", "torus", "plane", "arch", "roundedBox",
}
_KINDS = {
    "code_component": ("language source", "parameters transparentBackground"),
    "code_animation": ("markup", "stylesheet editableTextSlots transparentBackground"),
    "react_reference": ("reactReference", "transparentBackground"),
    "vector_drawing": ("vectorPDF", ""),
    "scene_3d": ("nodes", "background camera lighting timeline allowsOrbit"),
    "flowing_background": ("gradient", ""),
    "text": ("textItem", ""),
    "shape": ("shapeItem", ""),
    "chart": ("chartData", ""),
}
_EXTERNAL = re.compile(r"https?://", re.IGNORECASE)
_TAGS = set("""
    div section main article span p h1 h2 h3 strong em b i ul ol li br svg g defs symbol use path
    rect circle ellipse polyline polygon line text tspan linearGradient radialGradient stop clipPath
    mask pattern filter feGaussianBlur feOffset feFlood feColorMatrix feMerge feMergeNode feBlend
    feComposite feTurbulence feDisplacementMap
""".split())
_ATTRIBUTES = set("""
    id class style role aria-hidden aria-label xmlns href viewBox preserveAspectRatio width height x y cx cy r rx ry
    d points x1 x2 y1 y2 fx fy fr transform fill fill-opacity fill-rule stroke stroke-width stroke-linecap
    stroke-linejoin stroke-dasharray stroke-dashoffset stroke-opacity opacity clip-path clip-rule mask filter
    gradientUnits gradientTransform patternUnits patternTransform offset stop-color stop-opacity filterUnits
    primitiveUnits in in2 result stdDeviation dx dy flood-color flood-opacity mode type values operator
    k1 k2 k3 k4 baseFrequency numOctaves seed scale xChannelSelector yChannelSelector font-size font-weight
    text-anchor dominant-baseline pathLength
""".split())


def _component(asset: dict) -> None:
    if asset["language"] not in ("javascript", "glsl"):
        raise ValueError("Unsupported component language")
    source = asset["source"]
    string(source, "source", 65536)
    if not source.strip() or _EXTERNAL.search(source):
        raise ValueError("Expected non-blank offline source")
    parameters = asset.setdefault("parameters", [])
    array(parameters, "parameters", 0, 12)
    names = {"time", "resolution", "pointer"}
    for parameter in parameters:
        fields(parameter, "parameter", "name minimum maximum value", "label")
        name = parameter["name"]
        string(name, "parameter.name", 24)
        if name in names or name.startswith("tex_") or not re.fullmatch(r"[a-z][a-z0-9_]*", name):
            raise ValueError("Invalid or duplicate parameter name")
        names.add(name)
        if "label" in parameter:
            string(parameter["label"], "parameter.label", 80, line=True)
        for key in ("minimum", "maximum"):
            number(parameter[key], key, -10000, 10000)
        if parameter["minimum"] >= parameter["maximum"]:
            raise ValueError("Parameter minimum must be less than maximum")
        number(parameter["value"], "value", parameter["minimum"], parameter["maximum"])


def _animation(asset: dict) -> None:
    markup, stylesheet = asset["markup"], asset.setdefault("stylesheet", "")
    string(markup, "markup", ANIMATION_LIMITS["markup"])
    string(stylesheet, "stylesheet", ANIMATION_LIMITS["stylesheet"], empty=True)
    if "<!" in markup or "<?" in markup:
        raise ValueError("markup: " + ANIMATION_DIAGNOSTICS["markup"])
    if "<" in stylesheet:
        raise ValueError("stylesheet: expected pure CSS without HTML tags")
    if not offline_css(stylesheet):
        raise ValueError("stylesheet: " + ANIMATION_DIAGNOSTICS["stylesheet"])
    count = 0
    depth = 0
    light_count = 0
    pending_light_span = False

    def offline(value: str) -> None:
        if _EXTERNAL.search(value):
            raise ValueError("markup: external animation reference")

    def start(tag: str, attributes: dict) -> None:
        nonlocal count, depth, pending_light_span
        count += 1
        depth += 1
        if count == 1:
            return
        if count > 2048 or depth > 24 or len(attributes) > 40:
            raise ValueError("markup: animation exceeds native limits")
        if tag not in _TAGS or attributes.keys() - _ATTRIBUTES:
            raise ValueError("markup: unsupported animation element or attribute")
        for key, value in attributes.items():
            string(value, f"markup.{key}", 8192, empty=True)
            if key == "xmlns":
                if tag != "svg" or value != "http://www.w3.org/2000/svg":
                    raise ValueError("markup.xmlns: invalid SVG namespace")
            elif key in ("style", "fill", "stroke", "clip-path", "mask", "filter"):
                if not offline_css(value):
                    raise ValueError(f"markup.{key}: external CSS reference")
            else:
                offline(value)
        if "href" in attributes:
            if (tag not in ("use", "linearGradient", "radialGradient", "pattern")
                    or not re.fullmatch(r"#[a-zA-Z_][a-zA-Z0-9_.-]{0,63}", attributes["href"])):
                raise ValueError("markup.href: only local SVG references are supported")
        if "pathLength" in attributes:
            length = attributes["pathLength"]
            geometry = ("path", "rect", "circle", "ellipse", "line", "polyline", "polygon")
            if (tag not in geometry or not re.fullmatch(r"\+?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]+)?", length)
                    or not 0 < float(length) < math.inf):
                raise ValueError("markup.pathLength: invalid SVG path length")
        pending_light_span = tag == "span" and not attributes and depth <= 4

    def end(tag: str) -> None:
        nonlocal depth, light_count, pending_light_span
        if pending_light_span:
            light_count += 1
        pending_light_span = False
        depth -= 1

    parser = expat.ParserCreate()
    parser.buffer_text = True
    parser.StartElementHandler = start
    parser.EndElementHandler = end
    parser.CharacterDataHandler = offline
    try:
        parser.Parse("<fragment>" + markup + "</fragment>", True)
    except expat.ExpatError as error:
        raise ValueError("markup: invalid XML fragment") from error
    if count < 2:
        raise ValueError("markup: must contain an element")
    if count - light_count + math.ceil(light_count / 6) > 384:
        raise ValueError("markup: animation exceeds native limits")
    slots = asset.setdefault("editableTextSlots", [])
    array(slots, "editableTextSlots", 0, 16)
    for slot in slots:
        fields(slot, "editableTextSlot", "selector label defaultText")
        string(slot["selector"], "selector", 120, line=True)
        string(slot["label"], "label", 80, line=True)
        string(slot["defaultText"], "defaultText", 2048)


def _vector(value: dict, path: str, minimum: float, maximum: float) -> None:
    fields(value, path, "x y z")
    for axis, coordinate in value.items():
        number(coordinate, f"{path}.{axis}", minimum, maximum)


def _pose(value: dict) -> None:
    fields(value, "pose", "position rotation scale")
    _vector(value["position"], "position", -30, 30)
    _vector(value["rotation"], "rotation", -7200, 7200)
    _vector(value["scale"], "scale", 0.05, 12)


def _camera(camera: dict, previous: tuple = ()) -> tuple:
    fields(camera, "camera", "eye target", "fov")
    _vector(camera["eye"], "eye", -60, 60)
    _vector(camera["target"], "target", -30, 30)
    number(camera.get("fov", 40), "fov", 18, 90)
    direction = tuple(camera["target"][axis] - camera["eye"][axis] for axis in ("x", "y", "z"))
    if math.hypot(*direction) < 0.25:
        raise ValueError("Camera eye and target must be at least 0.25 units apart")
    if previous and previous != direction:
        delta = [end - start for start, end in zip(previous, direction)]
        length_squared = sum(component ** 2 for component in delta)
        if length_squared:
            projection = sum(start * step for start, step in zip(previous, delta))
            closest = min(1, max(0, -projection / length_squared))
            if math.hypot(*(start + step * closest for start, step in zip(previous, delta))) < 0.25:
                raise ValueError("Camera path passes too close to target")
    return direction


def _keyframes(keys: list, *, camera: bool = False) -> list:
    if camera and keys == []:
        return []
    array(keys, "keyframes", 2, 12)
    previous_time = -1
    direction = ()
    result = []
    for key in keys:
        fields(key, "keyframe", "at value")
        number(key["at"], "keyframe.at", 0, 1)
        if key["at"] <= previous_time:
            raise ValueError("Keyframe times must be strictly increasing")
        previous_time = key["at"]
        value = key["value"]
        if camera:
            direction = _camera(value, direction)
            value = {"fov": 40, **value}
        else:
            _pose(value)
        result.append({"at": previous_time, "value": value})
    if keys[0]["at"] != 0 or keys[-1]["at"] != 1:
        raise ValueError("Keyframe times must start at 0 and end at 1")
    return result


def _timeline(value: dict, node_ids: set[str]) -> dict:
    fields(value, "timeline", "durationMS mode smooth camera nodes")
    number(value["durationMS"], "durationMS", 500, 60000, integer=True)
    if value["mode"] not in ("once", "loop", "pingPong"):
        raise ValueError("Invalid timeline mode")
    boolean(value["smooth"], "smooth")
    array(value["nodes"], "timeline.nodes", 0, 16)
    remaining = node_ids.copy()
    for track in value["nodes"]:
        fields(track, "node track", "node keys")
        node = track["node"]
        if not isinstance(node, str) or node not in remaining:
            raise ValueError("Unknown or duplicate node track")
        remaining.remove(node)
        _keyframes(track["keys"])
    return {**value, "camera": _keyframes(value["camera"], camera=True)}


def _hex(value: str) -> None:
    if not isinstance(value, str) or not HEX_COLOR.fullmatch(value):
        raise ValueError("Expected #RRGGBB")


def _scene(asset: dict) -> None:
    boolean(asset.setdefault("allowsOrbit", True), "allowsOrbit")
    array(asset["nodes"], "nodes", 1, 16)
    ids = set()
    nodes = []
    for node in asset["nodes"]:
        fields(node, "node", "id name primitive pose material")
        node_id = node["id"]
        string(node_id, "node.id", 32)
        if not re.fullmatch(r"[a-z][a-z0-9-]*", node_id) or node_id in ids:
            raise ValueError("Invalid or duplicate node ID")
        ids.add(node_id)
        native_name(node["name"], "node.name", 120)
        if not isinstance(node["primitive"], str) or node["primitive"] not in SCENE_3D_PRIMITIVES:
            raise ValueError("Unknown primitive")
        _pose(node["pose"])
        fields(node["material"], "material", "color", "metallic roughness")
        material = {"metallic": 0.2, "roughness": 0.45, **node["material"]}
        _hex(material["color"])
        number(material["metallic"], "metallic", 0, 1)
        number(material["roughness"], "roughness", 0, 1)
        nodes.append({**node, "material": material})
    asset["nodes"] = nodes
    if "background" in asset:
        _hex(asset["background"])
    if "camera" in asset:
        _camera(asset["camera"])
        asset["camera"] = {"fov": 40, **asset["camera"]}
    if "lighting" in asset:
        light = asset["lighting"]
        fields(light, "lighting", "direction color intensity ambient")
        _vector(light["direction"], "direction", -10, 10)
        if sum(component ** 2 for component in light["direction"].values()) <= 0.0001:
            raise ValueError("Invalid light direction")
        _hex(light["color"])
        number(light["intensity"], "intensity", 0, 3)
        number(light["ambient"], "ambient", 0, 1)
    if "timeline" in asset:
        asset["timeline"] = _timeline(asset["timeline"], ids)


def _reference_text(value: str, path: str) -> None:
    string(value, path, 8192, empty=True)
    if any(unicodedata.category(char) in ("Cc", "Cf") and char not in "\r\n\t" for char in value):
        raise ValueError(f"{path}: expected plain text")


def _reference_key(key: str, path: str, limit: int) -> None:
    string(key, path, limit)
    parts = re.split(r"[.:\[\]]", key)
    if (key in (".", "..") or "/" in key or "\\" in key
            or any(part in ("__proto__", "prototype", "constructor") for part in parts)
            or any(unicodedata.category(char) == "Cc" for char in key)):
        raise ValueError(f"{path}: unsafe key or path")


def _reference_replacement(image: dict, path: str) -> None:
    fields(image, path, "name bytes crop", "origin")
    string(image["name"], f"{path}.name", 720)
    if "origin" in image:
        origin = image["origin"]
        native_name(origin, f"{path}.origin", ASSET_LIMIT, line=True)
        try:
            url = urlsplit(origin)
            _ = url.port
        except ValueError as error:
            raise ValueError(f"{path}.origin: invalid URL") from error
        if not re.fullmatch(r"https?://[^\s\\/][^\s\\]*", origin) or not url.hostname:
            raise ValueError(f"{path}.origin: expected an HTTP or HTTPS URL")
    encoded = image["bytes"]
    if not isinstance(encoded, str) or len(encoded) > ASSET_LIMIT:
        raise ValueError(f"{path}.bytes: expected Base64 image data within the asset limit")
    try:
        _images.validate("png" if encoded.startswith("iVBORw0KGgo") else "jpeg", encoded)
    except ValueError as error:
        raise ValueError(f"{path}.bytes: {error}") from error
    crop = image["crop"]
    fields(crop, f"{path}.crop", "focusX focusY zoom", "selection")
    for key in ("focusX", "focusY"):
        number(crop[key], f"{path}.crop.{key}", 0, 1)
    number(crop["zoom"], f"{path}.crop.zoom", 1, 3)
    if "selection" in crop:
        selection = crop["selection"]
        field = f"{path}.crop.selection"
        array(selection, field, 2, 2)
        for pair in selection:
            array(pair, field, 2, 2)
            for value in pair:
                number(value, field, 0, 1)
        for start, length in zip(*selection):
            if length <= 0 or start + length > 1:
                raise ValueError(f"{field}: expected a positive rectangle inside the image")


def _reference_images(groups: dict) -> None:
    if not isinstance(groups, dict) or len(groups) > 16:
        raise ValueError("reactReference.creativeImages: expected at most 16 groups")
    identifiers = set()
    for group, items in groups.items():
        _reference_key(group, "reactReference.creativeImages key", 96)
        path = f"reactReference.creativeImages.{group}"
        array(items, path, 0, 160 - len(identifiers))
        for index, item in enumerate(items):
            field = f"{path}[{index}]"
            fields(item, field, "id", "originalIndex replacement aspect isIcon")
            _reference_key(item["id"], f"{field}.id", 100)
            identity = unicodedata.normalize("NFC", item["id"])
            if identity in identifiers:
                raise ValueError(f"{field}.id: duplicate image ID")
            identifiers.add(identity)
            if "originalIndex" not in item and "replacement" not in item:
                raise ValueError(f"{field}: expected originalIndex or replacement")
            if "originalIndex" in item:
                number(item["originalIndex"], f"{field}.originalIndex", 0, 159, integer=True)
            if "aspect" in item:
                number(item["aspect"], f"{field}.aspect", 0.1, 10)
            if "isIcon" in item:
                boolean(item["isIcon"], f"{field}.isIcon")
            if "replacement" in item:
                _reference_replacement(item["replacement"], f"{field}.replacement")


def _react_reference(reference: dict) -> None:
    fields(reference, "reactReference", "name revision variant", "text textParameters creativeTrigger creativeImages")
    name, revision = reference["name"], reference["revision"]
    if not isinstance(name, str) or not re.fullmatch(r"[A-Za-z][A-Za-z0-9_-]{0,119}", name):
        raise ValueError("Invalid reactReference.name")
    if not isinstance(revision, str) or not re.fullmatch(r"[0-9a-f]{40}", revision):
        raise ValueError("Invalid reactReference.revision")
    if reference["variant"] not in ("JS-CSS", "JS-TW", "TS-CSS", "TS-TW"):
        raise ValueError("Invalid reactReference.variant")
    if "creativeTrigger" in reference and reference["creativeTrigger"] not in ("click", "hover"):
        raise ValueError("Invalid reactReference.creativeTrigger")
    if "text" in reference:
        _reference_text(reference["text"], "reactReference.text")
    if "textParameters" in reference:
        values = reference["textParameters"]
        if not isinstance(values, dict) or len(values) > 160:
            raise ValueError("reactReference.textParameters: expected at most 160 entries")
        total = 0
        for key, value in values.items():
            _reference_key(key, "reactReference.textParameters key", 320)
            _reference_text(value, f"reactReference.textParameters.{key}")
            total += len(value.encode("utf-8"))
            if total > 131072:
                raise ValueError("reactReference.textParameters: values exceed 131072 UTF-8 bytes")
    if "creativeImages" in reference:
        _reference_images(reference["creativeImages"])


def normalize(asset: dict) -> dict:
    if not isinstance(asset, dict):
        raise ValueError("Expected an asset object")
    kind = asset.get("kind")
    if not isinstance(kind, str) or kind not in _KINDS:
        raise ValueError("Unsupported asset kind")
    required, optional = _KINDS[kind]
    fields(asset, kind, "schemaVersion id title kind " + required, "description tags author license recommendedSize " + optional)
    if asset["schemaVersion"] not in ("0.2", ASSET_SCHEMA_VERSION):
        raise ValueError("Unsupported asset schemaVersion")
    identifier(asset["id"], "asset.id")
    native_name(asset["title"], "title", 120, line=True)
    for key in ("description", "author", "license"):
        if key in asset:
            string(asset[key], key, ANIMATION_LIMITS[key], line=key != "description", empty=key == "description")
    if "tags" in asset:
        array(asset["tags"], "tags", 0, 16)
        for tag in asset["tags"]:
            string(tag, "tag", 48, line=True)
    if "recommendedSize" in asset:
        size = asset["recommendedSize"]
        fields(size, "recommendedSize", "width height")
        for dimension in ("width", "height"):
            number(size[dimension], dimension, 24, CANVAS[dimension])
    valid = asset.copy()
    if kind in ("code_component", "code_animation"):
        boolean(valid.setdefault("transparentBackground", True), "transparentBackground")
    if kind == "code_component":
        _component(valid)
    elif kind == "code_animation":
        _animation(valid)
    elif kind == "vector_drawing":
        value = valid["vectorPDF"]
        if valid["schemaVersion"] != ASSET_SCHEMA_VERSION:
            raise ValueError("vector_drawing requires schemaVersion 0.3")
        if not isinstance(value, str) or not 16 <= len(value) <= ASSET_LIMIT or not value.startswith("JVBERi0"):
            raise ValueError("vectorPDF: expected base64 PDF data")
        pdf = base64.b64decode(value, validate=True)
        if base64.b64encode(pdf).decode("ascii") != value or not pdf[-1024:].rstrip().endswith(b"%%EOF"):
            raise ValueError("vectorPDF: expected canonical base64 PDF data")
    elif kind == "react_reference":
        if valid["schemaVersion"] != ASSET_SCHEMA_VERSION:
            raise ValueError("react_reference requires schemaVersion 0.3")
        if "transparentBackground" in valid:
            boolean(valid["transparentBackground"], "transparentBackground")
        _react_reference(valid["reactReference"])
    elif kind == "scene_3d":
        _scene(valid)
    elif kind == "flowing_background":
        gradient(valid["gradient"])
    elif kind == "text":
        text_item(valid["textItem"], asset=True)
        if valid["schemaVersion"] == "0.2" and "borderDash" in valid["textItem"].get("boxStyle", {}):
            raise ValueError("textItem.boxStyle.borderDash requires schemaVersion 0.3")
    elif kind == "shape":
        shape_item(valid["shapeItem"], asset=True)
    elif kind == "chart":
        valid["chartData"] = _chart.normalize(valid["chartData"], legacy=valid["schemaVersion"] == "0.2")
    return valid


def _require_import(operation: str, field: str) -> None:
    raise AssetImportRequired(
        field, f"{operation} cannot preserve {field} in one operation; use import-asset with the .sldasset file"
    )


def _native_color(color: dict, operation: str, field: str) -> str:
    channels = [color[channel] for channel in ("red", "green", "blue")]
    values = [round(channel * 255) for channel in channels]
    if color["opacity"] != 1 or any(value / 255 != channel for value, channel in zip(values, channels)):
        _require_import(operation, field)
    return "#" + "".join(f"{value:02X}" for value in values)


def native_text_style(item: dict) -> dict:
    if "borderDash" in item.get("boxStyle", {}):
        _require_import("addText", "textItem.boxStyle.borderDash")
    if not item["text"]:
        _require_import("addText", "textItem.text")
    if item.get("rotationDegrees"):
        _require_import("addText", "textItem.rotationDegrees")
    if item.get("themeInk", "foreground") != "foreground":
        _require_import("addText", "textItem.themeInk")
    runs = item.get("textRuns", [])
    if len(runs) > 1:
        _require_import("addText", "textItem.textRuns")
    style = runs[0]["style"] if runs else {}
    result = {}
    if "boxStyle" in item:
        box = item["boxStyle"]
        for key in ("background", "border", "borderWidth", "lineHeight", "balancedWrap", "fluidTypography", "contentLayout"):
            if box.get(key):
                _require_import("addText", "textItem.boxStyle." + key)
        if box.get("typingStyle", style) != style:
            _require_import("addText", "textItem.boxStyle.typingStyle")
        result["alignment"] = box["alignment"]
    if style:
        if (style["italic"] or style["underline"] or "referenceFontID" in style or "installedFontPostScriptName" in style
                or style.get("pointSize", item["fontSize"]) != item["fontSize"]):
            _require_import("addText", "textItem.textRuns[0].style")
        result["typeface"] = style["typeface"]
        if "foreground" in style:
            result["color"] = _native_color(style["foreground"], "addText", "textItem.textRuns[0].style.foreground")
        if "letterSpacing" in style:
            result["letterSpacing"] = style["letterSpacing"]
        if "fontWeight" in style or style["bold"]:
            weight = style.get("fontWeight", 700)
            if weight % 100 or weight > 900:
                _require_import("addText", "textItem.textRuns[0].style.fontWeight")
            result["weight"] = weight
    return result


def native_shape_fill(item: dict) -> str:
    if item.get("rotationDegrees"):
        _require_import("addShape", "shapeItem.rotationDegrees")
    if "cornerRadius" in item:
        _require_import("addShape", "shapeItem.cornerRadius")
    for key in ("contour", "followsTheme"):
        if item.get(key):
            _require_import("addShape", "shapeItem." + key)
    style = item["style"]
    for key in ("strokeWidth", "gradient", "svgAppearance", "insetShadows", "outerShadows", "backdropGlass", "rimLight"):
        if style.get(key):
            _require_import("addShape", "shapeItem.style." + key)
    return _native_color(style["fill"], "addShape", "shapeItem.style.fill")
