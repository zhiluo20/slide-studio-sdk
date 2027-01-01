# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Zhi Luo
"""Zero-dependency builders, validators and packagers for Slide Studio documents and assets."""

from __future__ import annotations

import uuid
from copy import deepcopy
from typing import Any, Dict, List, Optional, Sequence, Tuple, Union

from . import _animation_source, _archive, _assets, _chart, _images, _profile
from ._asset_contract import CHART_LAYOUT_BOUNDS, DETAILED_CHART_VERSION, NATIVE_ASSET_SIZES, NATIVE_OMITTED_FIELDS
from ._assets import SCENE_3D_PRIMITIVES
from ._chart import effective_glass_finish, set_element_style
from ._profile import ASSET_SCHEMA_VERSION, CANVAS, MESH_PRESET_COLORS, SCHEMA_VERSION, SHAPE_KINDS

_UNSET: Any = object()
_MAX_LEGACY_FORMAT_VERSION = 173


def _new_id() -> str:
    return str(uuid.uuid4()).upper()


def color(hex_rgb: str, opacity: float = 1.0) -> Dict[str, float]:
    if not isinstance(hex_rgb, str) or not _profile.HEX_COLOR.fullmatch(hex_rgb):
        raise ValueError("color: expected #RRGGBB")
    _profile.number(opacity, "opacity", 0, 1)
    return {
        "red": int(hex_rgb[1:3], 16) / 255.0,
        "green": int(hex_rgb[3:5], 16) / 255.0,
        "blue": int(hex_rgb[5:7], 16) / 255.0,
        "opacity": float(opacity),
    }


def _as_color(value: Union[str, dict], opacity: Optional[float] = None) -> dict:
    base = color(value) if isinstance(value, str) else value
    _profile.rgba(base, "color")
    return base.copy() if opacity is None else {**base, "opacity": opacity}


def mesh_gradient(
    preset_or_colors: Union[str, Sequence[Union[str, Dict[str, float]]]] = "ocean",
    *,
    kind: str = "mesh",
    angle: Optional[float] = None,
    center_x: float = 0.5,
    center_y: float = 0.5,
    radius_x: float = 0.7071067812,
    radius_y: float = 0.7071067812,
    axis: Optional[Dict[str, float]] = None,
    mesh_preset: Optional[str] = None,
    grain: Optional[float] = _UNSET,
    animated: Optional[bool] = None,
    flow_speed: Optional[float] = None,
) -> Dict[str, Any]:
    if isinstance(preset_or_colors, str):
        if mesh_preset is not None and mesh_preset != preset_or_colors:
            raise ValueError("Conflicting mesh presets")
        if preset_or_colors not in MESH_PRESET_COLORS:
            raise ValueError(f"Unknown mesh preset: {preset_or_colors}")
        preset = preset_or_colors
        raw_stops: Sequence[Union[str, Dict[str, float]]] = MESH_PRESET_COLORS[preset]
    else:
        if not isinstance(preset_or_colors, Sequence):
            raise ValueError("Expected a preset or a sequence of colors")
        raw_stops = list(preset_or_colors)
        if not (2 <= len(raw_stops) <= 8):
            raise ValueError("mesh_gradient requires 2–8 color stops")
        preset = "ocean" if mesh_preset is None else mesh_preset

    stops = [
        {
            "offset": index / (len(raw_stops) - 1),
            "color": _as_color(stop),
        }
        for index, stop in enumerate(raw_stops)
    ]
    gradient: Dict[str, Any] = {
        "kind": kind,
        "angle": angle if angle is not None else (0 if kind == "mesh" else 90),
        "centerX": center_x,
        "centerY": center_y,
        "radiusX": radius_x,
        "radiusY": radius_y,
        "stops": stops,
    }
    if kind == "mesh":
        gradient["meshPreset"] = preset
        if grain is _UNSET:
            gradient["grain"] = 0.08
    elif mesh_preset is not None:
        raise ValueError("mesh_preset requires a mesh gradient")
    if axis is not None:
        gradient["axis"] = axis
    if grain is not _UNSET and grain is not None:
        gradient["grain"] = grain
    if animated is not None:
        gradient["animated"] = animated
    if flow_speed is not None:
        gradient["flowSpeed"] = flow_speed
    _profile.gradient(gradient)
    return gradient


def create_deck(title: str = "Untitled", **options: Any) -> Dict[str, Any]:
    deck = {"slides": []}
    add_slide(deck, title, **options)
    return deck


def add_slide(
    deck: Dict[str, Any],
    title: str,
    *,
    notes: Optional[str] = None,
    background: Optional[Union[str, Dict[str, float]]] = None,
    background_gradient: Optional[Dict[str, Any]] = None,
    transition: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    if background is not None and background_gradient is not None:
        raise ValueError("Specify a solid or gradient background, not both")
    slide: Dict[str, Any] = {"id": _new_id(), "title": title, "items": []}
    if notes is not None:
        slide["notes"] = notes
    if background is not None:
        slide["backgroundColor"] = _as_color(background)
    if background_gradient is not None:
        slide["backgroundGradient"] = deepcopy(background_gradient)
    if transition is not None:
        slide["incomingTransition"] = deepcopy(transition)
    validate_document({**deck, "slides": [*deck["slides"], slide]})
    deck["slides"].append(slide)
    return slide


def _slide(deck: dict, slide_id: str) -> dict:
    target = _profile.identifier(slide_id, "slide_id")
    for page in deck["slides"]:
        if page["id"].lower() == target:
            return page
    raise ValueError(f"Unknown slide_id: {slide_id}")


def _update_slide(deck: dict, slide: dict, updated: dict) -> None:
    pages = [updated if page is slide else page for page in deck["slides"]]
    validate_document({**deck, "slides": pages})
    for key in slide.keys() - updated.keys():
        del slide[key]
    slide.update(updated)


def _default_paint_order(slide: dict) -> list[str]:
    return [item["id"] for key in ("mediaItems", "shapeItems", "chartItems", "items") for item in slide.get(key, [])]


def get_slide_paint_order(slide: dict) -> list[str]:
    return list(slide["layerOrder"]) if "layerOrder" in slide else _default_paint_order(slide)


def set_slide_paint_order(deck: dict, slide_id: str, order: Optional[list[str]]) -> dict:
    slide = _slide(deck, slide_id)
    updated = slide.copy()
    updated.pop("layerOrder", None)
    if order is not None:
        _profile.array(order, "layerOrder", 0, 10000)
        requested = [_profile.identifier(entry, "layerOrder") for entry in order]
        if requested != [entry.lower() for entry in _default_paint_order(slide)]:
            updated["layerOrder"] = list(order)
    _update_slide(deck, slide, updated)
    return slide


def _append_item(deck: dict, slide: dict, key: str, item: dict) -> None:
    updated = {**slide, key: [*slide.get(key, []), item]}
    if ("layerOrder" in slide or (key in ("shapeItems", "chartItems") and slide["items"])
            or (key == "shapeItems" and slide.get("chartItems"))):
        updated["layerOrder"] = [*get_slide_paint_order(slide), item["id"]]
    _update_slide(deck, slide, updated)


def _flowing_mesh(base: dict) -> dict:
    def blend(target: tuple, fraction: float) -> dict:
        return {
            channel: base[channel] + (amount - base[channel]) * fraction
            for channel, amount in zip(("red", "green", "blue", "opacity"), target)
        }

    return mesh_gradient([base, blend((0.21, 0.71, 0.91, 1), 0.45), blend((0.04, 0.06, 0.14, 1), 0.35)])


def set_slide_background(
    deck: Dict[str, Any],
    slide_id: str,
    *,
    hex_color: Optional[Union[str, dict]] = _UNSET,
    gradient: Optional[Dict[str, Any]] = _UNSET,
    mesh_preset: Optional[str] = None,
    angle: Optional[float] = None,
    animated: Optional[bool] = None,
    flow_speed: Optional[float] = None,
    grain: Optional[float] = None,
) -> Dict[str, Any]:
    slide = _slide(deck, slide_id)
    updated = slide.copy()
    options = {"angle": angle, "animated": animated, "flowSpeed": flow_speed, "grain": grain}
    changes = {key: value for key, value in options.items() if value is not None}
    if gradient is not _UNSET and mesh_preset is not None:
        raise ValueError("Specify gradient or mesh_preset, not both")
    if gradient is None and changes:
        raise ValueError("Cannot adjust a cleared gradient")
    fill = _as_color(hex_color) if hex_color is not _UNSET and hex_color is not None else None
    if mesh_preset is not None or changes or (gradient is not _UNSET and gradient is not None):
        existing = slide.get("backgroundGradient", {})
        if mesh_preset is not None:
            base = mesh_gradient(mesh_preset)
            for key in ("grain", "animated", "flowSpeed"):
                if key in existing:
                    base[key] = existing[key]
        elif gradient is not _UNSET:
            _profile.gradient(gradient)
            base = deepcopy(gradient)
        elif existing:
            base = existing.copy()
        else:
            default = {"red": 0.04, "green": 0.06, "blue": 0.13, "opacity": 1}
            base = _flowing_mesh(fill or slide.get("backgroundColor", default))
        base.update(changes)
        if animated is False:
            base.pop("animated", None)
        if animated is True:
            base.setdefault("flowSpeed", 1)
        updated.pop("backgroundColor", None)
        updated["backgroundGradient"] = base
    elif hex_color is not _UNSET:
        updated.pop("backgroundGradient", None)
        if fill is None:
            updated.pop("backgroundColor", None)
        else:
            updated["backgroundColor"] = fill
    elif gradient is None:
        updated.pop("backgroundGradient", None)
    _update_slide(deck, slide, updated)
    return slide


def _edited_box(original: dict, changes: dict, *, creating: bool = False) -> Optional[dict]:
    style = {"alignment": "left", "borderWidth": 0, **original}
    _profile.fields(changes, "boxStyle", "", """
        alignment contentLayout padding verticalAlignment lineHeight balancedWrap background border borderWidth borderDash typingStyle
    """)
    if "contentLayout" in changes and ("padding" in changes or "verticalAlignment" in changes):
        raise ValueError("Use contentLayout or padding and verticalAlignment, not both")
    if changes.get("contentLayout", _UNSET) is None:
        style.pop("contentLayout", None)
    elif changes.keys() & {"contentLayout", "padding", "verticalAlignment"}:
        edges = ("top", "right", "bottom", "left")
        insets = changes.get("contentLayout", changes.get("padding", {}))
        if "padding" in changes and type(insets) in (int, float):
            insets = dict.fromkeys(edges, insets)
        allowed = "top right bottom left"
        if "contentLayout" in changes:
            allowed += " verticalAlignment"
        _profile.fields(insets, "insets", "", allowed)
        if not insets and "verticalAlignment" not in changes:
            raise ValueError("Empty contentLayout or padding")
        layout = {"verticalAlignment": "center", **dict.fromkeys(edges, 0), **style.get("contentLayout", {}), **insets}
        if "verticalAlignment" in changes:
            layout["verticalAlignment"] = changes["verticalAlignment"]
        style["contentLayout"] = layout
    for key in ("alignment", "typingStyle", "lineHeight", "balancedWrap", "background", "border"):
        if key not in changes:
            continue
        value = changes[key]
        if value is None and key in ("lineHeight", "balancedWrap", "background", "border"):
            style.pop(key, None)
            if key == "border":
                style["borderWidth"] = 0
        elif key in ("background", "border"):
            style[key] = _as_color(value)
            if key == "border" and style["borderWidth"] == 0:
                style["borderWidth"] = 2
        else:
            style[key] = value
    if "borderWidth" in changes:
        style["borderWidth"] = changes["borderWidth"]
    if "borderDash" in changes:
        if changes["borderDash"] is None and not creating:
            style.pop("borderDash", None)
        else:
            style["borderDash"] = changes["borderDash"]
    elif style["borderWidth"] == 0 and ("borderWidth" in changes or "border" in changes):
        style.pop("borderDash", None)
    _profile.box_style(style)
    if style["borderWidth"] == 0:
        style.pop("border", None)
    if style.get("balancedWrap") is False:
        style.pop("balancedWrap")
    if style.get("contentLayout") == {"verticalAlignment": "center", "top": 0, "right": 0, "bottom": 0, "left": 0}:
        style.pop("contentLayout")
    if style == {"alignment": "left", "borderWidth": 0}:
        return None
    return deepcopy(style)


def _layout_options(options: dict) -> dict:
    names = {
        "alignment": "alignment", "content_layout": "contentLayout", "padding": "padding",
        "vertical_alignment": "verticalAlignment", "line_height": "lineHeight", "balanced_wrap": "balancedWrap",
        "background": "background", "border": "border", "border_width": "borderWidth", "border_dash": "borderDash",
    }
    _profile.fields(options, "layout", "", " ".join(names))
    return {names[key]: value for key, value in options.items()}


def set_text_box_layout(deck: dict, slide_id: str, text_id: str, **changes: Any) -> dict:
    slide = _slide(deck, slide_id)
    target = _profile.identifier(text_id, "text_id")
    item = next((entry for entry in slide["items"] if entry["id"].lower() == target), None)
    if item is None or not changes:
        raise ValueError("Expected an existing text item and at least one layout change")
    style = _edited_box(item.get("boxStyle", {}), _layout_options(changes))
    updated = item.copy()
    if style is None:
        updated.pop("boxStyle", None)
    else:
        updated["boxStyle"] = style
    items = [updated if entry is item else entry for entry in slide["items"]]
    pages = [{**page, "items": items} if page is slide else page for page in deck["slides"]]
    validate_document({**deck, "slides": pages})
    if style is None:
        item.pop("boxStyle", None)
    else:
        item["boxStyle"] = style
    return item


def add_text(
    deck: Dict[str, Any],
    slide_id: str,
    text: str,
    *,
    x: float = 120,
    y: float = 120,
    width: float = 1680,
    height: float = 200,
    font_size: float = 64,
    hex_color: Optional[Union[str, dict]] = None,
    bold: bool = _UNSET,
    italic: bool = _UNSET,
    underline: bool = _UNSET,
    typeface: str = _UNSET,
    point_size: Optional[float] = None,
    font_weight: Optional[int] = None,
    letter_spacing: Optional[float] = None,
    rotation_degrees: Optional[float] = None,
    box_style: Optional[Dict[str, Any]] = None,
    morph_id: Optional[str] = None,
    text_runs: Optional[List[Dict[str, Any]]] = None,
    **layout: Any,
) -> Dict[str, Any]:
    slide = _slide(deck, slide_id)
    if box_style is not None and layout:
        raise ValueError("Use box_style or individual layout options, not both")
    item: Dict[str, Any] = {
        "id": _new_id(),
        "text": text,
        "x": x,
        "y": y,
        "width": width,
        "height": height,
        "fontSize": font_size,
    }
    if morph_id is not None:
        item["morphID"] = morph_id
    if rotation_degrees is not None:
        _profile.number(rotation_degrees, "rotationDegrees", -180, 180)
        if rotation_degrees:
            item["rotationDegrees"] = rotation_degrees
    if box_style is not None or layout:
        box = _edited_box({}, box_style if box_style is not None else _layout_options(layout), creating=True)
        if box is not None:
            item["boxStyle"] = box
    attributes = {"pointSize": point_size, "fontWeight": font_weight, "letterSpacing": letter_spacing}
    formatting = {key: value for key, value in attributes.items() if value is not None}
    flags = {"bold": bold, "italic": italic, "underline": underline}
    for key, flag in flags.items():
        if flag is not _UNSET:
            _profile.boolean(flag, key)
            formatting[key] = flag
    if typeface is not _UNSET:
        formatting["typeface"] = typeface
    if hex_color is not None:
        formatting["foreground"] = _as_color(hex_color)
    if text_runs is not None:
        if formatting:
            raise ValueError("Use text_runs or individual text styles, not both")
        item["textRuns"] = deepcopy(text_runs)
    elif formatting.keys() - flags.keys() or any(value is True for value in flags.values()):
        style: Dict[str, Any] = {
            "typeface": "system",
            "bold": False,
            "italic": False,
            "underline": False,
            **formatting,
        }
        item["textRuns"] = [{"text": text, "style": style}]
    _append_item(deck, slide, "items", item)
    return item


def add_shape(
    deck: Dict[str, Any],
    slide_id: str,
    kind: str = "roundedRectangle",
    *,
    x: float = 160,
    y: float = 160,
    width: float = 420,
    height: float = 240,
    fill: Union[str, dict] = "#17ADA0",
    fill_opacity: Optional[float] = None,
    stroke: Union[str, dict] = "#BAFAF0",
    stroke_opacity: Optional[float] = None,
    stroke_width: float = 0.0,
    gradient: Optional[Dict[str, Any]] = None,
    corner_radius: Optional[float] = None,
    rotation_degrees: Optional[float] = None,
    match_id: Optional[str] = None,
) -> Dict[str, Any]:
    slide = _slide(deck, slide_id)
    style: Dict[str, Any] = {
        "fill": _as_color(fill, fill_opacity),
        "stroke": _as_color(stroke, stroke_opacity),
        "strokeWidth": stroke_width,
    }
    if gradient is not None:
        style["gradient"] = deepcopy(gradient)
    shape: Dict[str, Any] = {
        "id": _new_id(),
        "matchID": _new_id() if match_id is None else match_id,
        "kind": kind,
        "style": style,
        "x": x,
        "y": y,
        "width": width,
        "height": height,
    }
    if corner_radius is not None:
        shape["cornerRadius"] = corner_radius
    if rotation_degrees is not None:
        _profile.number(rotation_degrees, "rotationDegrees", -180, 180)
        if rotation_degrees:
            shape["rotationDegrees"] = rotation_degrees
    _append_item(deck, slide, "shapeItems", shape)
    return shape


def add_chart(
    deck: dict,
    slide_id: str,
    data: dict,
    *,
    x: float = 410,
    y: float = 200,
    width: float = 1100,
    height: float = 650,
    match_id: Optional[str] = None,
    rotation_degrees: Optional[float] = None,
    keeps_original_palette: Optional[bool] = None,
) -> dict:
    slide = _slide(deck, slide_id)
    item = {
        "id": _new_id(), "matchID": _new_id() if match_id is None else match_id,
        "data": deepcopy(_chart.normalize(data)), "x": x, "y": y, "width": width, "height": height,
    }
    if rotation_degrees is not None:
        _profile.number(rotation_degrees, "rotationDegrees", -180, 180)
        if rotation_degrees:
            item["rotationDegrees"] = rotation_degrees
    if keeps_original_palette is not None:
        item["keepsOriginalPalette"] = keeps_original_palette
    _append_item(deck, slide, "chartItems", item)
    return item


def add_image(
    deck: dict,
    slide_id: str,
    data: Union[bytes, bytearray, memoryview],
    *,
    name: str,
    x: float = 120,
    y: float = 120,
    width: float = 720,
    height: float = 405,
    match_id: Optional[str] = None,
    rotation_degrees: Optional[float] = None,
) -> dict:
    slide = _slide(deck, slide_id)
    kind, encoded = _images.encode(data)
    assets = deck.get("mediaAssets", [])
    _profile.array(assets, "mediaAssets", 0, 10000)
    for asset in assets:
        if isinstance(asset, dict) and asset.get("name") == name and asset.get("bytes") == encoded:
            asset_id = asset.get("id")
            break
    else:
        asset_id = _new_id()
        assets = [*assets, {"id": asset_id, "name": name, "kind": kind, "bytes": encoded}]
    item = {
        "id": _new_id(),
        "matchID": _new_id() if match_id is None else match_id,
        "assetID": asset_id,
        "x": x,
        "y": y,
        "width": width,
        "height": height,
    }
    if rotation_degrees is not None:
        _profile.number(rotation_degrees, "rotationDegrees", -180, 180)
        if rotation_degrees:
            item["rotationDegrees"] = rotation_degrees
    _append_item({**deck, "mediaAssets": assets}, slide, "mediaItems", item)
    deck["mediaAssets"] = assets
    return item


def _document_data(deck: dict) -> tuple[int, bytes]:
    version = _profile.document_version(deck)
    return version, _archive.encode_json(deck, _archive.DOCUMENT_LIMIT)


def validate_document(deck: Dict[str, Any]) -> Dict[str, Any]:
    _document_data(deck)
    return deck


def resolve_format_version(deck: Dict[str, Any]) -> int:
    return _document_data(deck)[0]


def pack_sld(deck: Dict[str, Any]) -> bytes:
    version, payload = _document_data(deck)
    return _archive.pack("document", payload, formatVersion=version)


def unpack_sld(archive_bytes: bytes) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    manifest, deck = _archive.unpack("document", archive_bytes)
    version = manifest["formatVersion"]
    if type(version) is not int or not (
        1 <= version <= _MAX_LEGACY_FORMAT_VERSION or version in (_profile.DASHED_TEXT_FORMAT_VERSION, DETAILED_CHART_VERSION)
    ):
        raise ValueError("Unsupported manifest formatVersion")
    required = resolve_format_version(deck)
    if version < required or (version > _MAX_LEGACY_FORMAT_VERSION and version != required):
        raise ValueError("Manifest formatVersion does not match the document")
    return manifest, deck


# === Layer 2: Structured AI Asset / Component Contract (.sldasset) ===


def _new_asset(
    kind: str,
    title: str,
    payload: dict,
    *,
    description: Optional[str] = None,
    tags: Optional[list[str]] = None,
    author: Optional[str] = None,
    license: Optional[str] = None,
    recommended_size: Optional[dict] = None,
) -> dict:
    metadata = {
        "description": description, "tags": tags, "author": author, "license": license,
        "recommendedSize": recommended_size,
    }
    return validate_asset({
        "schemaVersion": ASSET_SCHEMA_VERSION, "id": _new_id(), "kind": kind, "title": title,
        **payload, **{key: value for key, value in metadata.items() if value is not None},
    })


def create_code_component_asset(
    title: str,
    source: str,
    *,
    language: str = "javascript",
    transparent_background: bool = True,
    parameters: Optional[List[Dict[str, Any]]] = None,
    **metadata: Any,
) -> Dict[str, Any]:
    return _new_asset("code_component", title, {
        "language": language,
        "source": source,
        "transparentBackground": transparent_background,
        "parameters": [] if parameters is None else parameters,
    }, **metadata)


def create_code_animation_asset(
    title: str,
    markup: str,
    stylesheet: str = "",
    *,
    preserve_credit_position: bool = False,
    transparent_background: bool = True,
    editable_text_slots: Optional[List[Dict[str, Any]]] = None,
    **metadata: Any,
) -> Dict[str, Any]:
    fields = _animation_source.prepare_animation({
        "markup": markup, "stylesheet": stylesheet,
        **{key: value for key, value in metadata.items() if key not in ("author", "license", "description") or value is not None},
    }, preserve_credit_position)
    return _new_asset("code_animation", title, {
        "markup": fields.pop("markup"),
        "stylesheet": fields.pop("stylesheet"),
        "transparentBackground": transparent_background,
        "editableTextSlots": [] if editable_text_slots is None else editable_text_slots,
    }, **fields)


def create_scene_3d_asset(
    title: str,
    nodes: List[Dict[str, Any]],
    *,
    background: Optional[str] = None,
    camera: Optional[Dict[str, Any]] = None,
    lighting: Optional[Dict[str, Any]] = None,
    timeline: Optional[Dict[str, Any]] = None,
    allows_orbit: bool = True,
    **metadata: Any,
) -> Dict[str, Any]:
    asset: Dict[str, Any] = {
        "nodes": nodes,
        "allowsOrbit": allows_orbit,
    }
    if background is not None:
        asset["background"] = background
    if camera is not None:
        if not isinstance(camera, dict):
            raise ValueError("Expected a camera object")
        asset["camera"] = {"fov": 40, **camera}
    if lighting is not None:
        asset["lighting"] = lighting
    if timeline is not None:
        asset["timeline"] = timeline
    return _new_asset("scene_3d", title, asset, **metadata)


def create_flowing_background_asset(title: str, gradient: Dict[str, Any], **metadata: Any) -> Dict[str, Any]:
    return _new_asset("flowing_background", title, {"gradient": gradient}, **metadata)


def create_text_asset(title: str, text_item: dict, **metadata: Any) -> dict:
    return _new_asset("text", title, {"textItem": text_item}, **metadata)


def create_vector_drawing_asset(title: str, vector_pdf: str, **metadata: Any) -> dict:
    """Package one base64 PDF page. Native import validates the page and creates a preview."""
    return _new_asset("vector_drawing", title, {"vectorPDF": vector_pdf}, **metadata)


def create_react_reference_asset(
    title: str, react_reference: dict, *, transparent_background: bool = _UNSET, **metadata: Any,
) -> dict:
    payload: dict[str, Any] = {"reactReference": react_reference}
    if transparent_background is not _UNSET:
        payload["transparentBackground"] = transparent_background
    return _new_asset("react_reference", title, payload, **metadata)


def create_shape_asset(title: str, shape_item: dict, **metadata: Any) -> dict:
    return _new_asset("shape", title, {"shapeItem": shape_item}, **metadata)


def create_chart_asset(title: str, chart_data: dict, **metadata: Any) -> dict:
    return _new_asset("chart", title, {"chartData": chart_data}, **metadata)


def _editable_chart(asset: dict) -> dict:
    updated = validate_asset(asset)
    if updated["kind"] != "chart" or "worksheet" not in updated["chartData"]:
        raise ValueError("Expected a chart asset with a worksheet")
    return updated


def set_chart_cells(asset: dict, changes: list[dict]) -> dict:
    updated = _editable_chart(asset)
    _chart.set_cells(updated["chartData"], changes)
    valid = _asset_data(updated)[0]
    asset["chartData"] = valid["chartData"]
    return asset


def to_native_chart_edit(
    asset: dict, slide_id: str, object_id: str, *, cells: list[dict] = _UNSET, offsets: dict = _UNSET,
    design: dict = _UNSET,
) -> dict:
    updated = _editable_chart(asset)
    _profile.string(slide_id, "slide_id", 512, line=True)
    _profile.string(object_id, "object_id", 512, line=True)
    changes = {}
    if cells is not _UNSET:
        _profile.array(cells, "cells", 1, 128)
        _chart.set_cells(updated["chartData"], cells)
        changes["grid"] = [
            {"action": "setCell", "row": int(cell["row"]) + 1, "column": int(cell["column"]) + 1, "value": cell["value"]}
            for cell in cells
        ]
    for key, patch, allowed in (("offsets", offsets, CHART_LAYOUT_BOUNDS),
                                ("design", design, ("theme", *_chart.APPEARANCE_FIELDS))):
        if patch is _UNSET:
            continue
        _profile.fields(patch, key, "", " ".join(allowed))
        if not patch:
            raise ValueError(f"Expected at least one chart change in {key}")
        changes.setdefault("design", {}).update(deepcopy(patch))
        updated["chartData"]["worksheet"]["design"].update(patch)
    if not changes:
        raise ValueError("Expected chart cells, offsets or design changes")
    _asset_data(updated)
    operation = {"op": "setChartData", "slide": slide_id, "object": object_id, "changes": changes}
    _archive.encode_json(operation, 1024 * 1024)
    return operation


def _asset_data(asset: dict) -> tuple[dict, bytes]:
    valid = _assets.normalize(asset)
    return valid, _archive.encode_json(valid, _archive.ASSET_LIMIT)


def validate_asset(asset: dict) -> dict:
    return deepcopy(_asset_data(asset)[0])


def pack_asset(asset: Dict[str, Any]) -> bytes:
    valid, payload = _asset_data(asset)
    return _archive.pack("asset", payload, schemaVersion=valid["schemaVersion"], kind=valid["kind"])


def unpack_asset(archive_bytes: bytes) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    if isinstance(archive_bytes, (bytes, bytearray)) and archive_bytes.startswith(b"SLAENC01"):
        raise ValueError("Protected asset. Open the original in Slide Studio to verify it.")
    manifest, asset = _archive.unpack("asset", archive_bytes)
    if manifest["schemaVersion"] != asset.get("schemaVersion") or manifest["kind"] != asset.get("kind"):
        raise ValueError("Invalid asset manifest schemaVersion or kind")
    return manifest, validate_asset(asset)


def compare_assets(original: dict, returned: dict) -> dict:
    before, after = validate_asset(original), validate_asset(returned)
    if before["kind"] != after["kind"]:
        raise ValueError("kind: expected the same asset kind")
    diff = {"missing": [], "changed": [], "added": []}

    def compare(left: Any, right: Any, path: str) -> None:
        if left is _UNSET:
            diff["added"].append(path)
        elif right is _UNSET:
            diff["missing"].append(path)
        elif isinstance(left, list) and isinstance(right, list):
            for index in range(max(len(left), len(right))):
                compare(left[index] if index < len(left) else _UNSET,
                        right[index] if index < len(right) else _UNSET, f"{path}[{index}]")
        elif isinstance(left, dict) and isinstance(right, dict):
            for key in sorted(left.keys() | right.keys()):
                compare(left.get(key, _UNSET), right.get(key, _UNSET), f"{path}.{key}" if path else key)
        elif left != right:
            diff["changed"].append(path)

    compare(before, after, "")
    return diff


def native_operation_report(asset: dict, slide_id: str, **frame: float) -> dict:
    try:
        operation = to_native_operation(asset, slide_id, **frame)
        blocked = None
    except _profile.AssetImportRequired as error:
        operation = None
        blocked = error.field
    omitted = []
    for path in NATIVE_OMITTED_FIELDS[asset["kind"]]:
        if path == "parameters[].label":
            for index, parameter in enumerate(asset.get("parameters", [])):
                if "label" in parameter:
                    omitted.append(f"parameters[{index}].label")
        elif path == "editableTextSlots":
            if asset.get(path):
                omitted.append(path)
        else:
            value = asset
            for key in path.split("."):
                value = value.get(key, _UNSET)
            if value is not _UNSET:
                omitted.append(path)
    return {
        "operation": operation, "omittedFields": omitted,
        "requiresImport": blocked is not None, "blockedField": blocked,
    }


def to_native_operation(
    asset: Dict[str, Any],
    slide_id: str,
    *,
    x: Optional[float] = None,
    y: Optional[float] = None,
    width: Optional[float] = None,
    height: Optional[float] = None,
) -> Dict[str, Any]:
    asset = validate_asset(asset)
    _profile.string(slide_id, "slide_id", 512, line=True)
    kind = asset["kind"]
    if kind == "vector_drawing":
        raise _profile.AssetImportRequired("vectorPDF", "vectorPDF requires import-asset with the .sldasset file")
    if kind == "react_reference":
        raise _profile.AssetImportRequired("reactReference", "reactReference requires import-asset with the .sldasset file")
    if kind == "flowing_background":
        if any(value is not None for value in (x, y, width, height)):
            raise ValueError("A background applies to the entire slide; omit frame coordinates")
        gradient = asset["gradient"]
        op = {"op": "setSlideBackground", "slide": slide_id, "gradient": gradient}
        for key in ("animated", "flowSpeed"):
            if key in gradient:
                op[key] = gradient[key]
        return op
    item = asset.get("textItem", asset.get("shapeItem", {}))
    size = asset.get("recommendedSize") or item or NATIVE_ASSET_SIZES[kind]
    frame = {
        "x": item.get("x", 0) if x is None else x,
        "y": item.get("y", 0) if y is None else y,
        "width": width if width is not None else size["width"],
        "height": height if height is not None else size["height"],
    }
    try:
        _profile.frame(frame, minimum=(320, 220) if kind == "chart" else (24, 24))
    except ValueError as error:
        raise ValueError(f"Invalid frame: {error}; specify a valid frame or import the .sldasset") from error
    if not item and x is None:
        frame["x"] = (CANVAS["width"] - frame["width"]) / 2
    if not item and y is None:
        frame["y"] = (CANVAS["height"] - frame["height"]) / 2
    if kind == "text":
        op = {"op": "addText", "slide": slide_id, "text": item["text"], "fontSize": item["fontSize"], **frame}
        style = _assets.native_text_style(item)
        if style:
            op["textStyle"] = style
        return op
    if kind == "shape":
        return {
            "op": "addShape", "slide": slide_id, "kind": item["kind"],
            "fill": _assets.native_shape_fill(item), **frame,
        }
    if kind == "chart":
        return {"op": "addChart", "slide": slide_id, "data": _chart.native_data(asset["chartData"]), **frame}
    if kind == "code_component":
        return {
            "op": "addCodeComponent",
            "slide": slide_id,
            "title": asset["title"],
            "language": asset["language"],
            "source": asset["source"],
            "transparentBackground": asset.get("transparentBackground", True),
            "parameters": [
                {key: parameter[key] for key in ("name", "minimum", "maximum", "value")}
                for parameter in asset["parameters"]
            ],
            **frame,
        }
    if kind == "code_animation":
        return {
            "op": "addCodeAnimation",
            "slide": slide_id,
            "title": asset["title"],
            "markup": asset["markup"],
            "stylesheet": asset.get("stylesheet", ""),
            "transparentBackground": asset.get("transparentBackground", True),
            **frame,
        }
    if kind == "scene_3d":
        op = {
            "op": "addScene3D",
            "slide": slide_id,
            "title": asset["title"],
            "nodes": asset["nodes"],
            "allowsOrbit": asset.get("allowsOrbit", True),
            **frame,
        }
        if "background" in asset:
            op["background"] = asset["background"]
        if "camera" in asset:
            op["camera"] = {"fov": 40, **asset["camera"]}
        for key in ("lighting", "timeline"):
            if key in asset:
                op[key] = asset[key]
        return op
    raise ValueError(f"Unsupported asset kind: {kind}")
