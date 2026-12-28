from __future__ import annotations

import hashlib
import io
import json
import math
import stat
import struct
import zipfile
import zlib
from typing import Any

MANIFEST_LIMIT = 16 * 1024
DOCUMENT_LIMIT = 6 * 1024 * 1024
ASSET_LIMIT = 2 * 1024 * 1024
_ARCHIVE_LIMITS = {"document": 8 * 1024 * 1024, "asset": 4 * 1024 * 1024}
_MANIFEST_NAMES = {"document": "manifest.json", "asset": "asset-manifest.json"}


def encode_json(value: dict, limit: int) -> bytes:
    encoder = json.JSONEncoder(ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    buffer = io.BytesIO()
    try:
        for part in encoder.iterencode(value):
            buffer.write(part.encode("utf-8"))
            if buffer.tell() > limit:
                raise ValueError(f"JSON exceeds {limit} UTF-8 bytes")
    except (TypeError, RecursionError) as error:
        raise ValueError("Expected a JSON object") from error
    return buffer.getvalue()


def _unique_object(pairs: list[tuple[str, Any]]) -> dict:
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"Duplicate JSON key: {key}")
        result[key] = value
    return result


def _finite_number(token: str) -> float:
    number = float(token)
    if not math.isfinite(number):
        raise ValueError("Expected a finite JSON number")
    return number


def _decode_json(data: bytes) -> dict:
    try:
        value = json.loads(data.decode("utf-8"), object_pairs_hook=_unique_object,
                           parse_constant=_finite_number, parse_float=_finite_number)
    except RecursionError as error:
        raise ValueError("JSON nesting too deep") from error
    if not isinstance(value, dict):
        raise ValueError("Expected a JSON object")
    return value


def pack(profile: str, payload: bytes, **metadata: Any) -> bytes:
    filename = f"{profile}.json"
    manifest = {
        "format": f"studio.slide.{profile}",
        **metadata,
        profile: filename,
        f"{profile}SHA256": hashlib.sha256(payload).hexdigest(),
    }
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_STORED) as archive:
        for name, data in [(_MANIFEST_NAMES[profile], encode_json(manifest, MANIFEST_LIMIT)), (filename, payload)]:
            entry = zipfile.ZipInfo(name, date_time=(2001, 1, 1, 0, 0, 0))
            archive.writestr(entry, data)
    if buffer.tell() > _ARCHIVE_LIMITS[profile]:
        raise ValueError("Archive size limit exceeded")
    return buffer.getvalue()


def _directory_start(data: bytes) -> int:
    trailer = struct.unpack_from("<4s4H2IH", data, len(data) - 22)
    signature, disk, first_disk, count, total, length, start, comment = trailer
    if (signature, disk, first_disk, count, total, comment) != (b"PK\x05\x06", 0, 0, 2, 2, 0):
        raise ValueError("Invalid ZIP directory")
    if start + length != len(data) - 22 or length > 2 * (46 + 3 * 65535):
        raise ValueError("Invalid ZIP directory length")
    return start


def _read_entries(data: bytes, archive: zipfile.ZipFile, limits: dict[str, int], start: int) -> dict[str, bytes]:
    entries = archive.infolist()
    if len(entries) != 2 or {entry.orig_filename for entry in entries} != limits.keys():
        raise ValueError("Expected exactly one manifest and one payload")
    contents = {}
    offset = 0
    for entry in sorted(entries, key=lambda item: item.header_offset):
        if entry.filename != entry.orig_filename:
            raise ValueError("Ambiguous ZIP filename")
        if entry.header_offset != offset or entry.flag_bits & ~0x806:
            raise ValueError("Expected an unencrypted exchange ZIP")
        if entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
            raise ValueError("Unsupported ZIP compression")
        if stat.S_IFMT(entry.external_attr >> 16) not in (0, stat.S_IFREG) or entry.external_attr & 0x10:
            raise ValueError("Expected regular ZIP files")
        if entry.file_size > limits[entry.filename]:
            raise ValueError(f"Invalid size for {entry.filename}")
        signature, flags, method, crc, size, raw_size, name_length, extra_length = struct.unpack_from(
            "<4s2xHH4xIIIHH", data, offset
        )
        if (signature, flags, method, crc, size, raw_size) != (
            b"PK\x03\x04", entry.flag_bits, entry.compress_type, entry.CRC, entry.compress_size, entry.file_size
        ):
            raise ValueError("Inconsistent local ZIP header")
        offset += 30
        if data[offset:offset + name_length] != entry.filename.encode():
            raise ValueError("Inconsistent local ZIP filename")
        offset += name_length + extra_length
        if offset + size > start:
            raise ValueError("Overlapping ZIP data")
        if method == zipfile.ZIP_STORED:
            if size != raw_size:
                raise ValueError("Invalid stored entry length")
            content = archive.read(entry)
        else:
            inflater = zlib.decompressobj(-zlib.MAX_WBITS)
            content = inflater.decompress(data[offset:offset + size], raw_size + 1)
            if not inflater.eof or inflater.unused_data or len(content) != raw_size or zlib.crc32(content) != crc:
                raise ValueError("Invalid or oversized compressed ZIP entry")
        contents[entry.filename] = content
        offset += size
    if offset != start:
        raise ValueError("Unexpected data before ZIP directory")
    return contents


def unpack(profile: str, data: bytes) -> tuple[dict, dict]:
    if not isinstance(data, (bytes, bytearray)) or not 22 <= len(data) <= _ARCHIVE_LIMITS[profile]:
        raise ValueError("Invalid archive size")
    manifest_name = _MANIFEST_NAMES[profile]
    filename = f"{profile}.json"
    limits = {manifest_name: MANIFEST_LIMIT, filename: ASSET_LIMIT if profile == "asset" else DOCUMENT_LIMIT}
    try:
        start = _directory_start(data)
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            contents = _read_entries(data, archive, limits, start)
    except (zipfile.BadZipFile, NotImplementedError, struct.error, zlib.error, EOFError) as error:
        raise ValueError("Invalid ZIP archive") from error
    manifest = _decode_json(contents[manifest_name])
    extra_keys = {"kind", "schemaVersion"} if profile == "asset" else {"formatVersion"}
    digest_key = f"{profile}SHA256"
    if (manifest.keys() != {"format", profile, digest_key} | extra_keys
            or manifest["format"] != f"studio.slide.{profile}" or manifest[profile] != filename):
        raise ValueError("Invalid manifest")
    payload = contents[filename]
    if hashlib.sha256(payload).hexdigest() != manifest[digest_key]:
        raise ValueError(f"{digest_key} checksum mismatch")
    return manifest, _decode_json(payload)
