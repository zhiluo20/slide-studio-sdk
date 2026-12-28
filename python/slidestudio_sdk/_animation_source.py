from __future__ import annotations

import re

from ._asset_contract import ANIMATION_DIAGNOSTICS, ANIMATION_LIMITS, ANIMATION_PATTERNS

_PATTERNS = {
    name: re.compile(pattern, re.ASCII if name == "cssToken" else re.ASCII | re.IGNORECASE)
    for name, pattern in ANIMATION_PATTERNS.items()
}


def _css_token(match: re.Match) -> str:
    token = match.group()
    if token.startswith("/*"):
        return ""
    if not token.startswith("\\"):
        return "#" if token.startswith(("'#", '"#')) else '"'
    value = token[1:]
    if not re.match("[0-9a-fA-F]", value):
        return value.strip("\r\n\f")
    code = int(value, 16)
    return chr(code) if 0 < code <= 0x7f else "\uFFFD"


def _css_view(css: str) -> str:
    local = _PATTERNS["raster"].sub("url(#local)", css)
    return _PATTERNS["cssToken"].sub(_css_token, local)


def offline_css(css: str) -> bool:
    return not _PATTERNS["web"].search(css) and not _PATTERNS["resource"].search(_css_view(css))


def _fail(field: str, code: str, detail: str = "") -> None:
    raise ValueError(f"{field}: [{code}] {ANIMATION_DIAGNOSTICS[code]}{detail}")


def _add_credit(asset: dict, field: str, raw: str, body: str, preserve_position: bool) -> None:
    if preserve_position or _PATTERNS["pinned"].search(body):
        _fail(field, "pinned")
    if re.search(r"[<\0\uD800-\uDFFF]", body):
        _fail(field, "ambiguous")
    description = asset.get("description", "")
    if not isinstance(description, str) or re.search(r"[\uD800-\uDFFF]", description):
        raise ValueError("description: expected a UTF-8 string")
    description = description + "\n" + raw if description else raw
    size = len(description.encode())
    limit = ANIMATION_LIMITS["description"]
    if size > limit:
        _fail("description", "overflow", f" ({field}, {size}/{limit} UTF-8 bytes)")
    identified = False
    for line in re.split(r"\r\n?|\n", body):
        text = re.sub(r"^[*!][ \t]*", "", line.strip())
        if _PATTERNS["source"].search(text):
            identified = True
        label = _PATTERNS["linkSuffix"].sub("", text).strip()
        for key in ("author", "license"):
            match = _PATTERNS[key].match(label)
            value = match.group(1) if match else None
            if key == "license" and _PATTERNS["mitLicense"].fullmatch(label):
                value = "MIT"
            if not value or _PATTERNS["web"].search(value):
                continue
            identified = True
            if len(value.encode()) > ANIMATION_LIMITS[key]:
                _fail(key, "overflow", f" ({field}, {ANIMATION_LIMITS[key]} UTF-8 bytes)")
            if key in asset and asset[key] != value:
                _fail(key, "conflict", f" ({field})")
            asset[key] = value
    if not identified:
        _fail(field, "ambiguous")
    asset["description"] = description


def prepare_animation(input_asset: dict, preserve_position: bool) -> dict:
    if not isinstance(preserve_position, bool):
        raise ValueError("preserveCreditPosition: expected a boolean")
    asset = input_asset.copy()
    markup, stylesheet = asset["markup"], asset["stylesheet"]
    if isinstance(markup, str) and "<!--" in markup:
        start = 0
        result = []
        while start < len(markup):
            whitespace = re.match(r"[ \t\r\n]*", markup[start:]).group()
            start += len(whitespace)
            result.append(whitespace)
            if not markup.startswith("<!--", start):
                break
            end = markup.find("-->", start + 4)
            if end < 0:
                _fail("markup", "ambiguous")
            body = markup[start + 4:end]
            if "--" in body or body.endswith("-"):
                _fail("markup", "ambiguous")
            _add_credit(asset, "markup", markup[start:end + 3], body, preserve_position)
            start = end + 3
        asset["markup"] = "".join(result) + markup[start:]
    if isinstance(stylesheet, str) and _PATTERNS["web"].search(stylesheet):
        def separate(match: re.Match) -> str:
            token = match.group()
            if not token.startswith("/*") or not _PATTERNS["web"].search(token):
                return token
            if not token.endswith("*/") or _PATTERNS["inURL"].search(_css_view(stylesheet[:match.start()])):
                _fail("stylesheet", "ambiguous")
            _add_credit(asset, "stylesheet", token, token[2:-2], preserve_position)
            start, end = match.span()
            if start and end < len(stylesheet) and not re.search(r"[ \t\r\n\f]", stylesheet[start - 1] + stylesheet[end]):
                return "/**/"
            return ""

        asset["stylesheet"] = _PATTERNS["cssToken"].sub(separate, stylesheet)
    return asset
