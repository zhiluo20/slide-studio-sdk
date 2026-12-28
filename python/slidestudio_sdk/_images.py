from __future__ import annotations

import base64
import binascii
import struct
import zlib
from typing import Union

_MAX_BYTES = 2 * 1024 * 1024
_MAX_BASE64 = 4 * ((_MAX_BYTES + 2) // 3)
_PNG = b"\x89PNG\r\n\x1a\n"
_PNG_DEPTHS = {0: (1, 2, 4, 8, 16), 2: (8, 16), 3: (1, 2, 4, 8), 4: (8, 16), 6: (8, 16)}


def _dimensions(width: int, height: int) -> None:
    if not (1 <= width <= 8192 and 1 <= height <= 8192 and width * height <= 24_000_000):
        raise ValueError("Image dimensions exceed 8192 per side or 24,000,000 pixels")


def _png(data: bytes) -> None:
    offset = len(_PNG)
    palette = False
    has_data = False
    compression_header = b""
    image_bytes = 0
    image_ended = False
    while offset + 12 <= len(data):
        length, tag = struct.unpack_from(">I4s", data, offset)
        start = offset + 8
        end = start + length
        if end + 4 > len(data) or not tag.isalpha() or not tag[2:3].isupper():
            raise ValueError("Invalid PNG chunk")
        if zlib.crc32(data[offset + 4:end]) != struct.unpack_from(">I", data, end)[0]:
            raise ValueError("Invalid PNG chunk checksum")
        if offset == len(_PNG):
            if tag != b"IHDR" or length != 13:
                raise ValueError("Expected a PNG IHDR header")
            width, height, depth, color, compression, filtering, interlace = struct.unpack_from(">IIBBBBB", data, start)
            _dimensions(width, height)
            if depth not in _PNG_DEPTHS.get(color, ()) or compression or filtering or interlace > 1:
                raise ValueError("Invalid PNG header")
        elif tag in (b"acTL", b"fcTL", b"fdAT"):
            raise ValueError("Animated PNG is not supported")
        elif tag == b"PLTE":
            if palette or has_data or color in (0, 4) or not 3 <= length <= 768 or length % 3:
                raise ValueError("Invalid PNG palette")
            if color == 3 and length // 3 > 2 ** depth:
                raise ValueError("PNG palette exceeds bit depth")
            palette = True
        elif tag == b"IDAT":
            if image_ended or (color == 3 and not palette):
                raise ValueError("Invalid PNG image data order")
            has_data = True
            if image_bytes < 2:
                compression_header += data[start:min(end, start + 2 - image_bytes)]
            image_bytes += length
        elif tag == b"IEND":
            if length or end + 4 != len(data) or image_bytes <= 8:
                raise ValueError("Invalid PNG image data or ending")
            method, flags = compression_header
            if method & 15 != 8 or method >> 4 > 7 or flags & 32 or int.from_bytes(compression_header, "big") % 31:
                raise ValueError("Invalid PNG compression header")
            return
        elif tag[:1].isupper():
            raise ValueError("Unexpected critical PNG chunk")
        elif has_data:
            image_ended = True
        offset = end + 4
    raise ValueError("Truncated PNG")


def _scan_end(data: bytes, start: int) -> int:
    offset = start
    has_payload = False
    while offset < len(data):
        marker = data.find(b"\xff", offset)
        if marker < 0:
            break
        has_payload = has_payload or marker > offset
        offset = marker + 1
        while offset < len(data) and data[offset] == 0xFF:
            offset += 1
        if offset == len(data):
            break
        code = data[offset]
        offset += 1
        if code == 0:
            has_payload = True
        elif 0xD0 <= code <= 0xD7:
            continue
        elif has_payload:
            return marker
        else:
            raise ValueError("Empty JPEG scan")
    raise ValueError("Truncated JPEG scan")


def _jpeg_tables(data: bytes, start: int, end: int, *, huffman: bool) -> None:
    if start == end:
        raise ValueError("Empty JPEG table segment")
    position = start
    while position < end:
        descriptor = data[position]
        position += 1
        if descriptor >> 4 > 1 or descriptor & 15 > 3:
            raise ValueError("Invalid JPEG table selector")
        if huffman:
            if position + 16 > end:
                raise ValueError("Truncated JPEG Huffman table")
            symbols = sum(data[position:position + 16])
            if not 1 <= symbols <= 256:
                raise ValueError("Invalid JPEG Huffman symbol count")
            position += 16 + symbols
        else:
            position += 64 * (1 + (descriptor >> 4))
    if position != end:
        raise ValueError("Truncated JPEG table")


def _jpeg(data: bytes) -> None:
    offset = 2
    components = set()
    scanned = set()
    tables = set()
    while offset < len(data):
        if data[offset] != 0xFF:
            raise ValueError("Invalid JPEG marker")
        while offset < len(data) and data[offset] == 0xFF:
            offset += 1
        if offset == len(data):
            break
        marker = data[offset]
        offset += 1
        if marker == 0xD9:
            if not scanned or scanned != components or offset != len(data):
                raise ValueError("Incomplete or multi-image JPEG")
            return
        if marker < 0xC0 or 0xD0 <= marker <= 0xD8 or offset + 2 > len(data):
            raise ValueError("Unexpected JPEG marker")
        length = struct.unpack_from(">H", data, offset)[0]
        end = offset + length
        if length < 2 or end > len(data):
            raise ValueError("Invalid JPEG segment length")
        start = offset + 2
        if marker in (0xC0, 0xC1, 0xC2):
            if components or length < 11:
                raise ValueError("Invalid or repeated JPEG frame")
            precision, height, width, count = struct.unpack_from(">BHHB", data, start)
            _dimensions(width, height)
            if precision != 8 or not 1 <= count <= 4 or length != 8 + 3 * count:
                raise ValueError("Invalid JPEG frame header")
            for position in range(start + 6, end, 3):
                component, sampling, table = data[position:position + 3]
                if not 1 <= sampling >> 4 <= 4 or not 1 <= sampling & 15 <= 4:
                    raise ValueError("Invalid JPEG sampling factor")
                if component in components or table > 3:
                    raise ValueError("Invalid JPEG component or table")
                components.add(component)
        elif marker in (0xDB, 0xC4):
            _jpeg_tables(data, start, end, huffman=marker == 0xC4)
            tables.add(marker)
        elif marker == 0xDA:
            if not components or len(tables) != 2 or length < 8:
                raise ValueError("Invalid JPEG scan header")
            count = data[start]
            if not 1 <= count <= len(components) or length != 6 + 2 * count:
                raise ValueError("Invalid JPEG scan components")
            selectors = set()
            for position in range(start + 1, end - 3, 2):
                component, table = data[position:position + 2]
                if component not in components or component in selectors or table >> 4 > 3 or table & 15 > 3:
                    raise ValueError("Invalid JPEG scan selector")
                selectors.add(component)
            if not data[end - 3] <= data[end - 2] <= 63:
                raise ValueError("Invalid JPEG spectral selection")
            scanned.update(selectors)
            end = _scan_end(data, end)
        elif marker == 0xDD:
            if length != 4:
                raise ValueError("Invalid JPEG restart interval")
        elif marker == 0xE2 and data[start:start + 4] == b"MPF\x00":
            raise ValueError("Multi-picture JPEG is not supported")
        elif marker != 0xFE and not 0xE0 <= marker <= 0xEF:
            raise ValueError("Unsupported JPEG segment")
        offset = end
    raise ValueError("Truncated JPEG")


def _kind(data: bytes) -> str:
    if not 0 < len(data) <= _MAX_BYTES:
        raise ValueError("Expected 1 byte to 2 MiB of image data")
    if data.startswith(_PNG):
        return "png"
    if data.startswith(b"\xff\xd8"):
        return "jpeg"
    raise ValueError("Expected PNG or JPEG bytes")


def encode(data: Union[bytes, bytearray, memoryview]) -> tuple[str, str]:
    if not isinstance(data, (bytes, bytearray, memoryview)):
        raise ValueError("Expected image bytes, not a path or URL")
    if memoryview(data).nbytes > _MAX_BYTES:
        raise ValueError("Image exceeds 2 MiB")
    raw = bytes(data)
    return _kind(raw), base64.b64encode(raw).decode("ascii")


def validate(kind: str, encoded: str) -> None:
    if kind not in ("png", "jpeg") or not isinstance(encoded, str) or len(encoded) > _MAX_BASE64:
        raise ValueError("Invalid image kind or Base64 length")
    try:
        raw = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error) as error:
        raise ValueError("Invalid image Base64") from error
    if _kind(raw) != kind or base64.b64encode(raw).decode("ascii") != encoded:
        raise ValueError("Image kind mismatch or noncanonical Base64")
    if kind == "png":
        _png(raw)
    else:
        _jpeg(raw)
